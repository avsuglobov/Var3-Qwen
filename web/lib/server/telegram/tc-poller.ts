import type { TelegramBot } from "@/lib/integrations/types";
import { readTelegramBlock, writeTelegramBlock } from "@/lib/server/secrets";
import { getServerStore } from "@/lib/server/store";
import { resolveRouting } from "@/lib/server/routing";
import { tgErrorText, tgFetchIncoming } from "@/lib/server/telegram/channel";
import { getTransactionPool } from "@/lib/server/tx/pool";
import {
  executeAdvanceIntegrationAccountCursorCommand,
  executeInboundTelegramCommand
} from "@/lib/server/tx/commands/inbound";
import {
  readIntegrationAccountCursor,
  withCurrentWorkerIntegrationAccount
} from "@/lib/server/tx/postgres-integration-secret-repository";
import { TELEGRAM_ACCOUNT_CURSOR_EPOCH, TELEGRAM_ACCOUNT_CURSOR_KIND } from "@/lib/server/tx/integration-account-cursor";
import type { TelegramPollResult } from "@/lib/server/telegram/handle";

/**
 * TC-native Telegram inbound adapter. It is not activated by the poller until
 * the TC CSAT callback writer and transactional Outbox delivery worker are ready.
 * Callback batches fail closed; inbound text/media and cursor writes are TX-2.
 */
export async function telegramPollTickTc(
  deps: { fetchImpl?: Parameters<typeof tgFetchIncoming>[2] } = {}
): Promise<TelegramPollResult> {
  const block = readTelegramBlock();
  const result: TelegramPollResult = {
    bots: block?.bots.length ?? 0, fetched: 0, leadsCreated: 0, errors: {}
  };
  if (!block || block.bots.length === 0) return result;

  const pool = await getTransactionPool();
  const store = getServerStore().api;
  const [funnels, agents] = await Promise.all([
    store.reference.funnels(), store.agents.list()
  ]);
  const funnelId = funnels.find((item) => item.id === "fn-sales")?.id ?? funnels[0]?.id;
  const stageId = funnels.find((item) => item.id === funnelId)?.stages[0];
  if (!funnelId || !stageId || agents.length === 0) {
    throw new Error("TC Telegram poller requires an existing funnel, stage and source agent");
  }

  const lastError = { ...block.lastError };
  const lastOkAt = { ...block.lastOkAt };
  const now = Date.now();

  for (const bot of block.bots) {
    if (bot.webhookUrl) continue;
    try {
      await withCurrentWorkerIntegrationAccount(
        "telegram", bot.id, "telegram-poller",
        async (credential, scope, grant) => {
          const tcBot = credential as TelegramBot;
          const cursor = await readIntegrationAccountCursor(
            scope, "telegram", bot.id, TELEGRAM_ACCOUNT_CURSOR_KIND
          );
          const firstRun = !cursor;
          const offset = cursor ? cursor.cursorOrder + 1 : null;
          const incoming = await tgFetchIncoming(tcBot, offset, deps.fetchImpl);

          // CSAT callbacks must not be silently skipped or advanced past. The TC CSAT
          // projection is a separate planned block; until then the whole batch is retried.
          if (!firstRun && incoming.callbacks.length > 0) {
            throw new Error("TC Telegram CSAT callback projection is not ready; provider cursor was not advanced");
          }

          if (firstRun) {
            const lastUpdateId = incoming.cursor === null ? 0 : Math.max(0,incoming.cursor - 1);
            const initialized = await executeAdvanceIntegrationAccountCursorCommand(
              pool,grant,grant.tacKeyId,{
                provider:"telegram",accountId:bot.id,cursorKind:TELEGRAM_ACCOUNT_CURSOR_KIND,
                cursorEpoch:TELEGRAM_ACCOUNT_CURSOR_EPOCH,cursorOrder:lastUpdateId,
                cursorValue:{offset:incoming.cursor ?? 0,initial:true}
              }
            );
            if (initialized.kind !== "committed" && initialized.kind !== "replay") {
              throw new Error("TC Telegram initial cursor did not commit");
            }
            return; // match legacy policy: do not import historical backlog on first run
          }

          for (const message of incoming.messages) {
            const updateId = Number(message.meta.updateId);
            if (!Number.isSafeInteger(updateId) || updateId < 0) {
              throw new Error("Telegram update has no valid update_id");
            }
            if (String(message.meta.isBot ?? "0") === "1") continue;
            const chatType = String(message.meta.chatType ?? "");
            if (!["private","group","supergroup","channel"].includes(chatType)) {
              throw new Error("Telegram update has an unsupported chat type");
            }
            const routed = resolveRouting({
              channel:"telegram",text:message.text ?? "",
              meta:{botId:bot.id,chatId:message.from}
            },agents);
            if (!routed.agentId) throw new Error("TC Telegram update has no resolvable source agent");
            const attachments = message.attachments.map((item) => {
              const size = item.size ?? item.bytes.length;
              if (!Number.isSafeInteger(size) || size < 1 || size > 10_485_760) {
                throw new Error("Telegram attachment is over the TC 10 MiB limit or has invalid size metadata");
              }
              return {
                name:item.filename,size,mime:item.contentType,
                ...(item.bytes.length ? {bytes:item.bytes} : {})
              };
            });
            const messageId = String(message.meta.messageId ?? "").trim();
            if (!messageId) throw new Error("Telegram message_id is required for TC idempotency");
            const command = await executeInboundTelegramCommand(pool,grant,grant.tacKeyId,{
              accountId:bot.id,chatId:message.from,messageId,updateId,
              fromUser:message.fromName,
              username:String(message.meta.username ?? "") || null,
              phone:String(message.meta.phone ?? "") || null,
              chatType:chatType as "private" | "group" | "supergroup" | "channel",
              text:message.text,
              occurredAt:new Date(message.date).toISOString(),
              ...(attachments.length ? {attachments} : {}),
              legacyProjection:{
                sourceAgentId:routed.agentId,stageId,funnelId,
                contactName:message.fromName?.trim() || String(message.from)
              }
            });
            if (command.kind === "committed") {
              if (!command.result.duplicate) result.fetched += 1;
              if (command.result.leadCreated) result.leadsCreated += 1;
            } else if (command.kind !== "replay") {
              throw new Error("TC Telegram inbound command did not commit: " + command.kind);
            }
          }

          // getUpdates may include edited_message updates that have no inbox representation.
          // Advance over those only after all representable messages in this batch committed.
          if (incoming.cursor !== null) {
            const lastUpdateId = Math.max(0,incoming.cursor - 1);
            const advanced = await executeAdvanceIntegrationAccountCursorCommand(
              pool,grant,grant.tacKeyId,{
                provider:"telegram",accountId:bot.id,cursorKind:TELEGRAM_ACCOUNT_CURSOR_KIND,
                cursorEpoch:TELEGRAM_ACCOUNT_CURSOR_EPOCH,cursorOrder:lastUpdateId,
                cursorValue:{offset:incoming.cursor}
              }
            );
            if (advanced.kind !== "committed" && advanced.kind !== "replay") {
              throw new Error("TC Telegram batch cursor did not commit");
            }
          }
        }
      );
      delete lastError[bot.id];
      lastOkAt[bot.id] = now;
    } catch (error) {
      const message = tgErrorText(error);
      result.errors[bot.name] = message;
      lastError[bot.id] = { message, at: now };
      console.warn(`[telegram-tc] bot ${bot.name}: ${message.slice(0,200)}`);
    }
  }

  // Health metadata only. TC cursor state is never mirrored into the legacy secrets block.
  writeTelegramBlock({ ...block, lastError, lastOkAt });
  return result;
}
