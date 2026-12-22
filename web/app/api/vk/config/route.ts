import { guardTenantApi } from "@/lib/server/auth";
import { currentWorkspaceId, DEFAULT_WORKSPACE_ID } from "@/lib/server/workspaces/context";
import { logAudit } from "@/lib/server/audit-log";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { vkBlockSchema } from "@/lib/integrations/types";
import { maskSecret, readVkBlock, writeVkBlock } from "@/lib/server/secrets";

/**
 * GET/PUT /api/vk/config (Волна 5, Шаг 20, только admin) — настройки канала ВКонтакте
 * (Callback API сообщества): groupId, accessToken, confirmationCode, secretKey, версия API.
 * Секреты (токен сообщества, секретный ключ) — в зашифрованных секретах воркспейса
 * secrets-ws/<id>.json (AES-256-GCM); в браузер — только маски; GET отдаёт и полный URL
 * вебхука /api/webhooks/vk/<workspaceId> для вставки в настройки сообщества ВК
 * (workspaceId берётся из контекста арендатора, не из браузера). Изменение — событие
 * аудита (значения ключей не логируются).
 */

function webhookUrlOf(req: Request): string {
  const ws = currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID;
  const env = (process.env.AIWS_PUBLIC_URL ?? "").trim();
  const base = env || `${(req.headers.get("x-forwarded-proto") ?? "http").split(",")[0]?.trim() || "http"}://${req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "localhost:3000"}`;
  return `${base.replace(/\/+$/, "")}/api/webhooks/vk/${encodeURIComponent(ws)}`;
}

/** Маскированное представление блока VK для браузера. */
function vkView(req: Request) {
  const vk = readVkBlock();
  if (!vk) return null;
  return {
    groupId: vk.groupId,
    apiVersion: vk.apiVersion,
    accessTokenMask: maskSecret(vk.accessToken),
    confirmationCodeMask: maskSecret(vk.confirmationCode),
    secretKeyMask: maskSecret(vk.secretKey),
    webhookUrl: webhookUrlOf(req),
    lastError: vk.lastError ?? null,
    lastOkAt: vk.lastOkAt ?? null
  };
}

export async function GET(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  return Response.json({ vk: vkView(req) });
}

export async function PUT(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as { vk?: unknown };
    const raw = (body.vk ?? {}) as Record<string, unknown>;
    const previous = readVkBlock();
    const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim().slice(0, 300) : undefined);
    const groupId = str(raw["groupId"]) ?? previous?.groupId;
    const accessToken = str(raw["accessToken"]) ?? previous?.accessToken;
    const confirmationCode = str(raw["confirmationCode"]) ?? previous?.confirmationCode;
    const secretKey = str(raw["secretKey"]) ?? previous?.secretKey;
    const apiVersion = str(raw["apiVersion"]) ?? previous?.apiVersion ?? "5.199";
    if (!groupId || !accessToken || !confirmationCode || !secretKey) {
      const missing = [!groupId && "groupId", !accessToken && "токен сообщества", !confirmationCode && "строка подтверждения", !secretKey && "секретный ключ"].filter(Boolean).join(", ");
      return Response.json({ code: "validation", message: `Не заполнены обязательные поля VK: ${missing}` }, { status: 400 });
    }
    const parsed = vkBlockSchema.safeParse({ groupId, accessToken, confirmationCode, secretKey, apiVersion, ...(previous?.userCache ? { userCache: previous.userCache } : {}), ...(previous?.seenEvents ? { seenEvents: previous.seenEvents } : {}) });
    if (!parsed.success) {
      return Response.json({ code: "validation", message: "vk: конфигурация не прошла валидацию (ID сообщества, токен, строка подтверждения, секрет)" }, { status: 400 });
    }
    writeVkBlock(parsed.data);
    logAudit({
      action: "integration.keys.update",
      targetType: "vk",
      targetId: parsed.data.groupId,
      summary: `Канал ВКонтакте сохранён: сообщество ${parsed.data.groupId}, версия API ${parsed.data.apiVersion}; токен/секрет обновлены или подтверждены`,
      req
    });
    return Response.json({ configured: true, vk: vkView(req) });
  } catch (e) {
    return errorResponse(e);
  }
}
