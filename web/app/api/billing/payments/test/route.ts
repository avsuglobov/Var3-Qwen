import { ApiError } from "@/lib/api/types";
import { guardTenantApi } from "@/lib/server/auth";
import { readPaymentsBlock, recordPaymentsError, yookassaListPayments } from "@/lib/server/billing/yookassa";
import { errorResponse } from "@/lib/server/store";

/**
 * POST /api/billing/payments/test — «Проверить связь» с ЮKassa (только админ): настоящий
 * запрос GET /v3/payments?limit=1 — без побочных эффектов (ничего не создаётся и не
 * списывается), но с честным ответом о реквизитах и сети. Последняя ошибка сохраняется
 * в блоке payments для показа в «Счетах клиентам».
 *
 * Ответ: { ok, shopId, message } — и честная ошибка (сеть, реквизиты, права ключа) без
 * секретов в тексте.
 */
export async function POST(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const block = readPaymentsBlock();
    if (!block) throw new ApiError("validation", "ЮKassa не подключена — сначала сохраните shopId и секретный ключ");
    try {
      await yookassaListPayments(block, undefined);
      return Response.json({ ok: true, shopId: block.shopId, message: "Связь с ЮKassa установлена: API принимает реквизиты магазина" });
    } catch (e) {
      const message = e instanceof Error ? e.message.slice(0, 300) : "неизвестная ошибка";
      recordPaymentsError(message);
      return Response.json({ ok: false, shopId: block.shopId, message }, { status: 502 });
    }
  } catch (e) {
    return errorResponse(e);
  }
}
