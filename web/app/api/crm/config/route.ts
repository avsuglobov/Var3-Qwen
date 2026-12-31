import { guardTenantApi } from "@/lib/server/auth";
import { deleteCrmBlock, maskSecret, readCrmBlock, writeCrmBlock } from "@/lib/server/secrets";
import { logAudit } from "@/lib/server/audit-log";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { crmBlockSchema } from "@/lib/integrations/types";
import { readCrmStatus } from "@/lib/crm";

/**
 * PUT /api/crm/config (Волна 5, Шаг 19) — настройка CRM-шлюза воркспейса (только admin):
 * { crm: { provider: "bitrix24"|"amocrm", triggerMode?, webhookUrl? | domain?, accessToken?,
 *          pipelineId?, statusId? } }. Секреты (вебхук Bitrix24 содержит токен, долгосрочный
 * токен amoCRM) — в зашифрованных секретах воркспейса .data/secrets-ws/<workspaceId>.json
 * (AES-256-GCM); в браузер — только маски; пустой accessToken сохраняет прежний (маска +
 * «Заменить»). GET — маскированное представление блока и честный статус последней
 * синхронизации (lastOkAt/lastError). Изменение — событие аудита (значения ключей не логируются).
 */

/** Строка (trim + ограничение длины); undefined — пусто или не строка. */
function str(v: unknown, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  return s ? s.slice(0, max) : undefined;
}

/** Представление блока CRM для браузера: вебхук/токен — только масками. */
function crmView() {
  const crm = readCrmBlock();
  if (!crm) return null;
  const status = readCrmStatus();
  return {
    provider: crm.provider,
    triggerMode: crm.triggerMode,
    webhookUrlMask: crm.webhookUrl ? maskSecret(crm.webhookUrl) : null,
    webhookUrlSet: Boolean(crm.webhookUrl),
    domain: crm.domain ?? null,
    accessTokenMask: crm.accessToken ? maskSecret(crm.accessToken) : null,
    accessTokenSet: Boolean(crm.accessToken),
    oauthTokenAvailable: false,
    pipelineId: crm.pipelineId ?? null,
    statusId: crm.statusId ?? null,
    lastError: crm.lastError ?? status.lastError ?? null,
    lastOkAt: crm.lastOkAt ?? status.lastOkAt ?? null
  };
}

export async function GET(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  return Response.json({ crm: crmView() });
}

export async function DELETE(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const previous = readCrmBlock();
    if (!previous) return Response.json({ configured: false, crm: null });
    deleteCrmBlock();
    logAudit({
      action: "integration.keys.delete",
      targetType: "crm",
      targetId: previous.provider,
      summary: "Конфигурация CRM удалена из активного Workspace",
      req
    });
    return Response.json({ configured: false, crm: null });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PUT(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as { crm?: unknown };
    const raw = (body.crm ?? {}) as Record<string, unknown>;
    const provider = raw["provider"];
    if (provider !== "bitrix24" && provider !== "amocrm") {
      return Response.json({ code: "validation", message: "crm.provider: один из bitrix24 | amocrm" }, { status: 400 });
    }
    const triggerMode = raw["triggerMode"];
    if (triggerMode !== undefined && triggerMode !== "on_lead_or_booking" && triggerMode !== "on_conversation_close" && triggerMode !== "manual") {
      return Response.json({ code: "validation", message: "crm.triggerMode: on_lead_or_booking | on_conversation_close | manual" }, { status: 400 });
    }
    const previous = readCrmBlock();
    const webhookUrl = str(raw["webhookUrl"], 500);
    const domain = str(raw["domain"], 200);
    if (provider === "bitrix24" && !webhookUrl && !previous?.webhookUrl) {
      return Response.json({ code: "validation", message: "Для Bitrix24 нужен URL входящего вебхука (https://<домен>/rest/<user>/<код>)" }, { status: 400 });
    }
    if (provider === "amocrm" && !domain && !previous?.domain) {
      return Response.json({ code: "validation", message: "Для amoCRM нужен домен портала (https://<subdomain>.amocrm.ru)" }, { status: 400 });
    }
    // Пустой accessToken сохраняет прежний токен (маска + «Заменить» в UI), как у шлюза LLM.
    const accessToken = str(raw["accessToken"], 1000) ?? (previous?.provider === provider ? previous.accessToken : undefined);
    const parsed = crmBlockSchema.safeParse({
      provider,
      ...(triggerMode ? { triggerMode } : {}),
      ...(provider === "bitrix24" && (webhookUrl ?? previous?.webhookUrl) ? { webhookUrl: webhookUrl ?? previous?.webhookUrl } : {}),
      ...(provider === "amocrm" && (domain ?? previous?.domain) ? { domain: domain ?? previous?.domain } : {}),
      ...(accessToken ? { accessToken } : {}),
      ...(str(raw["pipelineId"], 60) ? { pipelineId: str(raw["pipelineId"], 60) } : {}),
      ...(str(raw["statusId"], 60) ? { statusId: str(raw["statusId"], 60) } : {})
    });
    if (!parsed.success) {
      return Response.json({ code: "validation", message: "crm: конфигурация не прошла валидацию (вебхук/домен, токен, воронка/стадия)" }, { status: 400 });
    }
    writeCrmBlock(parsed.data);
    logAudit({
      action: "integration.keys.update",
      targetType: "crm",
      targetId: parsed.data.provider,
      summary: `CRM-шлюз сохранён: провайдер ${parsed.data.provider}, режим ${parsed.data.triggerMode}${parsed.data.webhookUrl || parsed.data.accessToken ? "; секрет обновлён/подтверждён" : ""}`,
      req
    });
    return Response.json({ configured: true, crm: crmView() });
  } catch (e) {
    return errorResponse(e);
  }
}
