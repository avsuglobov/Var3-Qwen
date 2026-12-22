import { ApiError } from "@/lib/api/types";
import { guardTenantApi } from "@/lib/server/auth";
import { DEFAULT_WORKSPACE_ID, currentWorkspaceId } from "@/lib/server/workspaces/context";
import { maskSecret, readPaymentsBlock, writePaymentsBlock } from "@/lib/server/billing/yookassa";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { logAudit } from "@/lib/server/audit-log";

/**
 * Онлайн-оплата счетов — подключение провайдера ЮKassa (Волна 4, Шаг 15).
 *
 * GET /api/billing/payments — состояние подключения для UI: только маски (shopId виден
 * целиком — это публичный идентификатор магазина, secretKey — только маска), адрес вебхука
 * для кабинета ЮKassa и последняя ошибка провайдера.
 * PUT /api/billing/payments {shopId, secretKey} — сохранение (только админ); ключи пишутся
 * в блок payments файла секретов воркспейса .data/secrets-ws/<workspaceId>.json (шифруется
 * AES-256-GCM целиком), вне снимка, экспорта и клиента. {enabled:false} — временно выключить
 * приём онлайн-платежей, не стирая реквизиты.
 */

/** Честное состояние подключения (без секретного ключа). */
function paymentsView(): Record<string, unknown> {
  const block = readPaymentsBlock();
  return {
    configured: block !== null,
    enabled: block ? block.enabled !== false : false,
    provider: block?.provider ?? null,
    shopId: block?.shopId ?? "",
    secretKeyMask: block ? maskSecret(block.secretKey) : "",
    /** Адрес вебхука для кабинета ЮKassa: POST /api/hook/payments/<workspaceId>. */
    webhookPath: `/api/hook/payments/${currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID}`,
    lastError: block?.lastError ?? null
  };
}

export async function GET(req: Request) {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  try {
    return Response.json(paymentsView());
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PUT(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as { shopId?: unknown; secretKey?: unknown; enabled?: unknown };
    const existing = readPaymentsBlock();

    // Переключатель без новых реквизитов: включить/выключить сохранённое подключение.
    if (body.enabled !== undefined && body.shopId === undefined && body.secretKey === undefined) {
      if (!existing) throw new ApiError("validation", "Сначала сохраните shopId и секретный ключ ЮKassa");
      const block = writePaymentsBlock({ provider: "yookassa", shopId: existing.shopId, secretKey: existing.secretKey, enabled: body.enabled === true });
      logAudit({ action: "billing.provider.update", targetType: "payments", targetId: block.shopId, summary: `Онлайн-оплата ЮKassa ${body.enabled === true ? "включена" : "выключена"} (shopId ${block.shopId})`, req });
      return Response.json({ ok: true, ...paymentsView() });
    }

    const shopId = typeof body.shopId === "string" ? body.shopId.trim().slice(0, 60) : "";
    const secretKey = typeof body.secretKey === "string" ? body.secretKey.trim().slice(0, 200) : "";
    if (!/^\d{3,20}$/.test(shopId)) throw new ApiError("validation", "shopId ЮKassa — числовой идентификатор магазина (обычно 5–7 цифр)");
    if (secretKey.length < 8) throw new ApiError("validation", "Секретный ключ ЮKassa — строка не короче 8 знаков (live или test)");
    if (!existing && typeof body.enabled === "boolean") {
      throw new ApiError("validation", "Новый ключ сохраняется выключенным — включите подключение после «Проверить связь» (честный первый прогон)");
    }
    // Новый ключ сохраняется выключенным (включается отдельным PUT {enabled:true}) —
    // боевой провайдер не активируется «по умолчанию» от одной записи ключей.
    writePaymentsBlock({ provider: "yookassa", shopId, secretKey, enabled: false });
    logAudit({
      action: "billing.provider.update",
      targetType: "payments",
      targetId: shopId,
      // В журнал — только имена полей и маска: значения секретов не попадают.
      summary: `Сохранены реквизиты ЮKassa (shopId ${shopId}, ключ ••••${secretKey.slice(-4)}); подключение выключено до проверки связи`,
      req
    });
    return Response.json({ ok: true, ...paymentsView() });
  } catch (e) {
    return errorResponse(e);
  }
}
