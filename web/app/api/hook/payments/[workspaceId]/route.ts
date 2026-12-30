import { runWithWorkspace } from "@/lib/server/workspaces/context";
import { resolveMappedTenantIdentity } from "@/lib/server/workspaces";
import { errorResponse } from "@/lib/server/store";
import { readPaymentsBlock, yookassaFetchPayment, yookassaSucceeded } from "@/lib/server/billing/yookassa";
import { invoiceByPayToken, PAY_TOKEN_RE, historyEntry } from "@/lib/server/billing";
import { emitEvent } from "@/lib/server/events/bus";
import { logAudit } from "@/lib/server/audit-log";
import { assertTenantSideEffectAllowed } from "@/lib/server/tenant-side-effect-fence";

type Ctx = { params: Promise<{ workspaceId: string }> };

/**
 * Приёмный вебхук онлайн-оплаты (Волна 4, Шаг 15):
 * POST /api/hook/payments/<workspaceId> — адрес для кабинета ЮKassa (Готово к настройке → HTTP).
 *
 * Честная проверка без подписи: у уведомлений ЮKassa нет подписи в теле, поэтому статус
 * принимается ТОЛЬКО после повторного запроса платежа GET /v3/payments/<id> с реквизитами
 * этого воркспейса. Тело используется только как подсказка, какой платёж проверить.
 *
 * Применение: платёж succeeded + paid, amount совпадает со счётом, metadata.invoiceToken
 * указывает на счёт воркспейса, payPaymentId счёта совпадает с payment.id (связка
 * записывается при старте оплаты) — счёт переводится в paid автоматически, пишется история,
 * аудит и событие invoice.paid (колокольчик менеджерам и админу). Повторная доставка
 * идемпотентна: уже оплаченный счёт — 200 {applied:false}, повторных уведомлений ЮKassa
 * не боимся. workspaceId в пути задаёт контекст арендатора (изоляция: реквизиты и счёт
 * читаются строго этого workspace); неизвестный workspace/счёт — честные 404.
 */

const MAX_BODY_BYTES = 512 * 1024;

interface NotificationBody {
  event?: unknown;
  object?: { id?: unknown; status?: unknown; paid?: unknown; metadata?: Record<string, string> };
}

export async function POST(req: Request, ctx: Ctx): Promise<Response> {
  const { workspaceId } = await ctx.params;
  if (!/^(default|[A-Za-z0-9-]{1,64})$/.test(workspaceId)) {
    return Response.json({ code: "not_found", message: "Некорректный workspace в адресе вебхука" }, { status: 404 });
  }
  const identity = await resolveMappedTenantIdentity(workspaceId);
  if (!identity) return Response.json({ code: "not_found", message: "Workspace не привязан к активной Tenant" }, { status: 404 });
  return runWithWorkspace(identity.workspaceId, () => handlePaymentsWebhook(req), { userId: null, role: null, tenantId: identity.tenantId, actorType: "public_route_anonymous" });
}

async function handlePaymentsWebhook(req: Request): Promise<Response> {
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) {
      return Response.json({ code: "too_large", message: "Тело больше 512 КБ" }, { status: 413 });
    }
    let payload: NotificationBody;
    try {
      payload = JSON.parse(raw) as NotificationBody;
    } catch {
      return Response.json({ code: "bad_json", message: "Тело не является корректным JSON" }, { status: 400 });
    }
    const paymentId = typeof payload.object?.id === "string" ? payload.object.id : "";
    const token = typeof payload.object?.metadata?.invoiceToken === "string" ? payload.object.metadata.invoiceToken : "";
    if (!paymentId) return Response.json({ code: "validation", message: "В уведомлении нет id платежа" }, { status: 400 });

    const block = readPaymentsBlock();
    if (!block) {
      return Response.json({ code: "not_found", message: "Онлайн-оплата в этом воркспейсе не подключена" }, { status: 404 });
    }
    if (!PAY_TOKEN_RE.test(token)) {
      return Response.json({ code: "validation", message: "В metadata уведомления нет токена счёта" }, { status: 400 });
    }
    const invoice = await invoiceByPayToken(token);
    if (!invoice) return Response.json({ code: "not_found", message: "Счёт по токену уведомления не найден" }, { status: 404 });

    // Платёж уже оплачен (повторная доставка) — идемпотентный честный ответ.
    if (invoice.status === "paid") return Response.json({ ok: true, applied: false, reason: "Счёт уже оплачен" });

    // Проверка состояния платежа ИЗ API ЮKassa (тело вебхука не подписано — не доверяем).
    let payment;
    try {
      await assertTenantSideEffectAllowed();
      payment = await yookassaFetchPayment(block, paymentId, undefined);
    } catch (e) {
      const message = e instanceof Error ? e.message.slice(0, 300) : "неизвестная ошибка";
      return Response.json({ code: "unavailable", message: `Не удалось проверить платеж в API ЮKassa: ${message}` }, { status: 502 });
    }
    if (payment.id !== paymentId) {
      return Response.json({ code: "validation", message: "API ЮKassa вернул другой платеж — уведомление не применено" }, { status: 400 });
    }
    // Связка со счётом: платёж привязан при старте оплаты (payPaymentId); чужой/перебранный
    // идентификатор не принимается. Если счёт ещё без связи (создан до Шага 15) — связываем
    // только когда metadata.invoiceToken совпадает (проверено выше).
    if (invoice.payPaymentId && invoice.payPaymentId !== paymentId) {
      return Response.json({ code: "validation", message: "Платёж не связан с этим счётом — уведомление не применено" }, { status: 400 });
    }
    const amountOk = Math.round(invoice.amountRub * 100) === Math.round(Number.parseFloat(payment.amount?.value ?? "0") * 100);
    if (!yookassaSucceeded(payment) || !amountOk) {
      return Response.json({ ok: true, applied: false, reason: "Платёж не в статусе оплаченного или сумма не совпадает" });
    }

    // Применение: счёт → paid, история, аудит, колокольчик (invoice.paid).
    const now = new Date().toISOString().slice(0, 16).replace("T", " ");
    const { getServerStore } = await import("@/lib/server/store");
    await assertTenantSideEffectAllowed();
    await getServerStore().api.invoices.update(invoice.id, {
      status: "paid",
      paidAt: now,
      payPaymentId: paymentId,
      history: [...invoice.history, historyEntry(now, "client", "Оплата подтверждена ЮKassa (онлайн: карта/СБП)")]
    });
    logAudit({ action: "billing.payment", targetType: "invoice", targetId: invoice.id, summary: `Счёт ${invoice.number} на ${invoice.amountRub} ₽ оплачен онлайн через ЮKassa (платёж ${paymentId.slice(0, 24)})` });
    await emitEvent("invoice.paid", { text: `Счёт ${invoice.number} оплачен онлайн: ${invoice.amountRub.toLocaleString("ru-RU")} ₽ — «${invoice.purpose.slice(0, 80)}» (ЮKassa, платёж ${paymentId.slice(0, 24)})` });
    return Response.json({ ok: true, applied: true, number: invoice.number });
  } catch (e) {
    return errorResponse(e);
  }
}
