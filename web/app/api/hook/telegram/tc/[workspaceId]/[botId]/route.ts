import { runWithWorkspace } from "@/lib/server/workspaces/context";
import { resolveMappedTenantServiceIdentity } from "@/lib/server/workspaces";
import { withCurrentWebhookIntegrationAccount } from "@/lib/server/tx/postgres-integration-secret-repository";
import { getTransactionPool } from "@/lib/server/tx/pool";
import {
  executeInboundTelegramCallbackCommand,
  executeInboundTelegramCommand
} from "@/lib/server/tx/commands/inbound";
import { tgIncomingOfUpdate } from "@/lib/server/telegram/channel";
import { tgAnswerCallbackQuery, type TgUpdate } from "@/lib/server/telegram/api";
import { telegramSecretMatches } from "@/lib/server/telegram/handle";
import { getServerStore } from "@/lib/server/store";
import { resolveRouting } from "@/lib/server/routing";

type Ctx = { params: Promise<{ workspaceId: string; botId: string }> };
const MAX_BODY_BYTES = 512 * 1024;
const SECRET_HEADER = "x-telegram-bot-api-secret-token";

/**
 * Separate TC-native Telegram webhook. The legacy /api/hook/telegram/:workspace/:bot
 * endpoint is intentionally untouched. This route uses a dedicated webhook TAC,
 * resolves the account credential through the TC binding/vault, and ACKs only after
 * the TX-2 inbox/domain command commits. callback_query deliveries are durably staged
 * in transactional_inbox as received for the TC CSAT consumer.
 */
export async function POST(req: Request, ctx: Ctx): Promise<Response> {
  const { workspaceId, botId } = await ctx.params;
  if (!/^[A-Za-z0-9-]{1,64}$/.test(workspaceId) || !/^[A-Za-z0-9-]{1,60}$/.test(botId)) {
    return Response.json({ code:"not_found" },{status:404});
  }
  const identity = await resolveMappedTenantServiceIdentity(workspaceId);
  if (!identity) return Response.json({code:"not_found"},{status:404});

  return runWithWorkspace(identity.workspaceId,() => handleTcTelegramWebhook(req,botId),{
    userId:null,role:null,tenantId:identity.tenantId,
    scopeGenerationEpoch:identity.scopeGenerationEpoch,
    actorType:"public_route_anonymous"
  });
}

async function handleTcTelegramWebhook(req: Request, botId: string): Promise<Response> {
  const raw = await req.text();
  if (Buffer.byteLength(raw,"utf8") > MAX_BODY_BYTES) {
    return Response.json({code:"too_large"},{status:413});
  }
  let update: TgUpdate;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || typeof (value as {update_id?:unknown}).update_id !== "number" ||
        !Number.isSafeInteger((value as {update_id:number}).update_id) || (value as {update_id:number}).update_id < 0) {
      return Response.json({code:"bad_update"},{status:400});
    }
    update = value as TgUpdate;
  } catch {
    return Response.json({code:"bad_json"},{status:400});
  }

  try {
    const pool = await getTransactionPool();
    const store = getServerStore().api;
    const [funnels,agents] = await Promise.all([store.reference.funnels(),store.agents.list()]);
    const funnelId = funnels.find((item)=>item.id==="fn-sales")?.id ?? funnels[0]?.id;
    const stageId = funnels.find((item)=>item.id===funnelId)?.stages[0];
    if (!funnelId || !stageId || agents.length===0) {
      throw new Error("TC Telegram webhook requires an existing funnel, stage and source agent");
    }

    const outcome = await withCurrentWebhookIntegrationAccount(
      "telegram",botId,"telegram-webhook",
      async (credential,scope,grant) => {
        const bot = credential as {id:string;name:string;token:string;webhookSecret?:string};
        const supplied = (req.headers.get(SECRET_HEADER) ?? "").trim();
        if (!bot.webhookSecret || !telegramSecretMatches(supplied,bot.webhookSecret)) {
          return { unauthorized:true as const };
        }

        if (update.callback_query) {
          const callback = update.callback_query;
          if (!callback.id || typeof callback.data !== "string" || !callback.data.trim()) {
            throw new Error("Telegram callback_query has no callback id or callback data");
          }
          const saved = await executeInboundTelegramCallbackCommand(pool,grant,grant.tacKeyId,{
            accountId:botId,
            callbackQueryId:callback.id,
            callbackData:callback.data,
            updateId:update.update_id,
            chatId:callback.message?.chat?.id === undefined ? null : String(callback.message.chat.id),
            messageId:callback.message?.message_id ?? null,
            fromUserId:callback.from?.id === undefined ? null : String(callback.from.id)
          });
          if (saved.kind!=="committed" && saved.kind!=="replay") {
            throw new Error("TC Telegram callback inbox did not commit");
          }
          // The durable callback is already safe. This UX acknowledgement is best-effort;
          // a later CSAT consumer owns rating validation and final message cleanup.
          await tgAnswerCallbackQuery(bot.token,callback.id,"Получено, оценка обрабатывается").catch(()=>undefined);
          return {accepted:true as const,kind:"callback" as const,duplicate:saved.kind==="replay" || saved.result.duplicate};
        }

        const message = await tgIncomingOfUpdate(bot,update);
        if (!message) throw new Error("Unsupported Telegram update type; refusing to acknowledge an unpersisted update");
        if (String(message.meta.isBot ?? "0")==="1") {
          // Bot-authored updates are intentionally ignored; no customer event is lost.
          return {accepted:true as const,kind:"ignored" as const};
        }
        const routed = resolveRouting({
          channel:"telegram",text:message.text ?? "",
          meta:{botId,chatId:message.from}
        },agents);
        if (!routed.agentId) throw new Error("TC Telegram webhook has no resolvable source agent");
        const attachments = message.attachments.map((item)=>({
          name:item.filename,size:item.size ?? item.bytes.length,mime:item.contentType,
          ...(item.bytes.length ? {bytes:item.bytes} : {})
        }));
        const messageId = String(message.meta.messageId ?? "").trim();
        if (!messageId) throw new Error("Telegram message_id is required for TC idempotency");
        const saved = await executeInboundTelegramCommand(pool,grant,grant.tacKeyId,{
          accountId:botId,chatId:message.from,messageId,
          fromUser:message.fromName,
          username:String(message.meta.username ?? "") || null,
          phone:String(message.meta.phone ?? "") || null,
          chatType:String(message.meta.chatType) as "private"|"group"|"supergroup"|"channel",
          text:message.text,
          occurredAt:new Date(message.date).toISOString(),
          ...(attachments.length ? {attachments} : {}),
          legacyProjection:{
            sourceAgentId:routed.agentId,stageId,funnelId,
            contactName:message.fromName?.trim() || String(message.from)
          }
        });
        if (saved.kind!=="committed" && saved.kind!=="replay") {
          throw new Error("TC Telegram webhook inbound command did not commit");
        }
        return {accepted:true as const,kind:"message" as const,duplicate:saved.kind==="replay" || saved.result.duplicate};
      }
    );
    if ("unauthorized" in outcome) return Response.json({code:"unauthorized"},{status:401});
    return Response.json({ok:true,ingested:outcome.kind==="message",kind:outcome.kind,duplicate:"duplicate" in outcome ? outcome.duplicate : false});
  } catch (error) {
    console.warn("[telegram-tc-webhook] update was not acknowledged: "+(error instanceof Error?error.message.slice(0,200):"unknown error"));
    // Telegram retries non-2xx webhook responses. Never 200 an update whose durable
    // inbox/domain transaction failed or whose update type is not yet supported.
    return Response.json({ok:false,code:"retry"},{status:503});
  }
}
