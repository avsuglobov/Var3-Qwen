import { guardTenantApi } from "@/lib/server/auth";
import { currentWorkspaceId, DEFAULT_WORKSPACE_ID } from "@/lib/server/workspaces/context";
import { logAudit } from "@/lib/server/audit-log";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { avitoBlockSchema } from "@/lib/integrations/types";
import { maskSecret, readAvitoBlock, writeAvitoBlock } from "@/lib/server/secrets";
import { avitoWebhookUrlOf, ensureAvitoWebhookToken } from "@/lib/server/avito/webhook-token";

/**
 * GET/PUT /api/avito/config (Волна 5, Шаг 21, только admin) — настройки канала Авито
 * Мессенджер: clientId, clientSecret, userId (может быть получен автоматически),
 * флаг активности вебхука. Секреты — в зашифрованных секретах воркспейса
 * secrets-ws/<id>.json (AES-256-GCM); в браузер — только маски; GET отдаёт и полный URL
 * вебхука /api/webhooks/avito/<workspaceId>/<token> для подписки (этап 2: URL содержит
 * обязательный токен; workspaceId и токен — из контекста/блока, не из браузера; полный
 * URL видит только админ воркспейса). Изменение — событие аудита (clientSecret не логируется).
 */

function webhookUrlOf(req: Request): string {
  const ws = currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID;
  const env = (process.env.AIWS_PUBLIC_URL ?? "").trim();
  const base = env || `${(req.headers.get("x-forwarded-proto") ?? "http").split(",")[0]?.trim() || "http"}://${req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "localhost:3000"}`;
  return avitoWebhookUrlOf(base, ws, readAvitoBlock());
}

/** Маскированное представление блока Avito для браузера. */
function avitoView(req: Request) {
  const avito = readAvitoBlock();
  if (!avito) return null;
  return {
    clientId: avito.clientId,
    userId: avito.userId || null,
    webhookEnabled: avito.webhookEnabled === true,
    clientSecretMask: maskSecret(avito.clientSecret),
    webhookUrl: webhookUrlOf(req),
    lastError: avito.lastError ?? null,
    lastOkAt: avito.lastOkAt ?? null
  };
}

export async function GET(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  return Response.json({ avito: avitoView(req) });
}

export async function PUT(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as { avito?: unknown };
    const raw = (body.avito ?? {}) as Record<string, unknown>;
    const previous = readAvitoBlock();
    const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim().slice(0, 300) : undefined);
    const clientId = str(raw["clientId"]) ?? previous?.clientId;
    const clientSecret = str(raw["clientSecret"]) ?? previous?.clientSecret;
    const userId = str(raw["userId"]) ?? previous?.userId ?? "";
    const webhookEnabled = typeof raw["webhookEnabled"] === "boolean" ? raw["webhookEnabled"] : previous?.webhookEnabled ?? false;
    if (!clientId || !clientSecret) {
      return Response.json({ code: "validation", message: "Не заполнены обязательные поля Avito: clientId, clientSecret" }, { status: 400 });
    }
    const parsed = avitoBlockSchema.safeParse({
      clientId,
      clientSecret,
      userId: userId.slice(0, 60),
      webhookEnabled,
      // Этап 2: токен вебхука переносится из прежнего блока (URL стабилен между правками).
      ...(previous?.webhookToken ? { webhookToken: previous.webhookToken } : {}),
      ...(previous?.tokenCache ? { tokenCache: previous.tokenCache } : {}),
      ...(previous?.seenMessages ? { seenMessages: previous.seenMessages } : {})
    });
    if (!parsed.success) {
      return Response.json({ code: "validation", message: "avito: конфигурация не прошла валидацию (clientId/clientSecret/userId)" }, { status: 400 });
    }
    // Токен генерируется один раз при первом сохранении и дальше не меняется
    // (ensureAvitoWebhookToken) — URL, показанный карточкой, совпадает с подписанным.
    writeAvitoBlock(ensureAvitoWebhookToken(parsed.data));
    logAudit({
      action: "integration.keys.update",
      targetType: "avito",
      targetId: parsed.data.clientId,
      summary: `Канал Авито сохранён: clientId ${parsed.data.clientId}, userId ${parsed.data.userId || "не задан"}, вебхук ${parsed.data.webhookEnabled ? "подписан" : "не подписан"}; clientSecret обновлён или подтверждён`,
      req
    });
    return Response.json({ configured: true, avito: avitoView(req) });
  } catch (e) {
    return errorResponse(e);
  }
}
