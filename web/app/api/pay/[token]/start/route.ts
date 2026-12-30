import { ipOf } from "@/lib/server/auth";
import { ApiError } from "@/lib/api/types";
import { invoiceByPayToken, PAY_TOKEN_RE } from "@/lib/server/billing";
import { paymentsEnabled, readPaymentsBlock, recordPaymentsError, yookassaCreatePayment } from "@/lib/server/billing/yookassa";
import { limit } from "@/lib/rate-limit";
import { errorResponse } from "@/lib/server/store";
import { publicRouteTenantIdentity } from "@/lib/server/workspaces";
import { runWithWorkspace } from "@/lib/server/workspaces/context";
import { assertTenantSideEffectAllowed } from "@/lib/server/tenant-side-effect-fence";

/**
 * POST /api/pay/<токен>/start — ПУБЛИЧНЫЙ маршрут страницы оплаты /pay/<токен> (Волна 4,
 * Шаг 15): клиент нажимает «Оплатить картой / СБП онлайн» — создаётся платёж ЮKassa
 * (redirect-подтверждение) и клиент уходит на confirmation_url. Возврат — на ту же страницу
 * /pay/<токен> (return_url); финальное подтверждение — вебхук
 * POST /api/hook/payments/<workspaceId> (проверка повторным запросом платежа в API ЮKassa).
 *
 * Защита: маршрут публичный (как «Я оплатил»), лимит 20 запросов в минуту на IP (перебор
 * ссылок), workspace счёта — из отображения токен → workspaceId (registerPublicRoute),
 * обработка в runWithWorkspace — изоляция арендаторов: реквизиты ЮKassa читаются только
 * своего workspace. Ответы не кэшируются (Cache-Control: no-store).
 */

const START_RATE_LIMIT = 20;
const START_RATE_WINDOW_MS = 60_000;

export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const ip = ipOf(req);
    const quota = limit(`pay-start:${ip}`, START_RATE_LIMIT, START_RATE_WINDOW_MS);
    if (!quota.ok) {
      return Response.json({ error: "rate_limit", message: "Слишком много запросов" }, { status: 429, headers: { "retry-after": String(Math.ceil(quota.retryAfterMs / 1000)), "cache-control": "no-store" } });
    }
    const { token } = await ctx.params;
    if (!PAY_TOKEN_RE.test(token)) {
      return Response.json({ error: "not_found", message: "Счёт не найден" }, { status: 404, headers: { "cache-control": "no-store" } });
    }
    const identity = await publicRouteTenantIdentity("pay", token);
    if (!identity) return Response.json({ error: "not_found", message: "Счёт не найден" }, { status: 404, headers: { "cache-control": "no-store" } });
    const start = async (): Promise<Response> => {
      try {
        const invoice = await invoiceByPayToken(token);
        if (!invoice) return Response.json({ error: "not_found", message: "Счёт не найден" }, { status: 404, headers: { "cache-control": "no-store" } });
        if (invoice.status === "paid") return Response.json({ error: "validation", message: "Счёт уже оплачен" }, { status: 409, headers: { "cache-control": "no-store" } });
        if (invoice.status === "cancelled") return Response.json({ error: "validation", message: "Счёт отменён" }, { status: 409, headers: { "cache-control": "no-store" } });
        const block = readPaymentsBlock();
        if (!block || !paymentsEnabled()) {
          return Response.json({ error: "unavailable", message: "Онлайн-оплата не подключена — заплатите переводом по реквизитам на странице счёта" }, { status: 503, headers: { "cache-control": "no-store" } });
        }
        const origin = new URL(req.url).origin;
        const returnUrl = `${origin}/pay/${token}`;
        await assertTenantSideEffectAllowed();
        const payment = await yookassaCreatePayment(
          block,
          {
            amountRub: invoice.amountRub,
            description: `Счёт ${invoice.number}. ${invoice.purpose}`,
            returnUrl,
            metadata: { invoiceToken: token, invoiceNumber: invoice.number }
          },
          undefined
        );
        const confirmationUrl = payment.confirmation?.confirmation_url;
        if (payment.status !== "pending" || !confirmationUrl) {
          throw new ApiError("unavailable", "ЮKassa не вернула адрес подтверждения оплаты");
        }
        await assertTenantSideEffectAllowed();
        const now = new Date().toISOString().slice(0, 16).replace("T", " ");
        await (await import("@/lib/server/store")).getServerStore().api.invoices.update(invoice.id, {
          payPaymentId: payment.id,
          history: [...invoice.history, { t: now, actor: "client", text: "Начата онлайн-оплата (ЮKassa)" }]
        });
        return Response.json({ ok: true, confirmationUrl }, { headers: { "cache-control": "no-store" } });
      } catch (e) {
        const message = e instanceof Error ? e.message.slice(0, 300) : "неизвестная ошибка";
        recordPaymentsError(message);
        return Response.json({ error: "provider", message }, { status: 502, headers: { "cache-control": "no-store" } });
      }
    };
    return runWithWorkspace(identity.workspaceId, start, { userId: null, role: null, tenantId: identity.tenantId, actorType: "public_route_anonymous" });
  } catch (e) {
    return errorResponse(e);
  }
}
