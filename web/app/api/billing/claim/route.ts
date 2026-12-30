import { ipOf } from "@/lib/server/auth";
import { invoiceByPayToken, PAY_TOKEN_RE } from "@/lib/server/billing";
import { limit } from "@/lib/rate-limit";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { publicRouteTenantIdentity } from "@/lib/server/workspaces";
import { runWithWorkspace } from "@/lib/server/workspaces/context";
import { assertTenantSideEffectAllowed } from "@/lib/server/tenant-side-effect-fence";

/**
 * POST /api/billing/claim {id} — ПУБЛИЧНЫЙ маршрут страницы оплаты /pay/<токен>: клиент
 * отмечает «Я оплатил». R4B (пункт 1.4): id — это токен счёта (32 байта base64url); старые
 * внутренние id инвойсов не принимаются. Счёт переводится из sent в claimed («ожидает
 * подтверждения»); финальное решение — за владельцем (PATCH /api/billing/invoices/[id]).
 * Маршрут не раскрывает данных счёта, только меняет статус; повторное нажатие идемпотентно
 * (claimed остаётся claimed). Защита перебора: скользящее окно 30 запросов в минуту на IP
 * (лимитер per-process, lib/rate-limit.ts), превышение — 429 с заголовком Retry-After;
 * ответы не кэшируются (Cache-Control: no-store).
 */

/** Лимит публичной отметки оплаты: 30 запросов в минуту на адрес клиента (внутренняя константа). */
const CLAIM_RATE_LIMIT = 30;
const CLAIM_RATE_WINDOW_MS = 60_000;

export async function POST(req: Request) {
  // Без guardApi: страница оплаты открывается из QR без входа в приложение.
  try {
    const ip = ipOf(req);
    const quota = limit(`claim:${ip}`, CLAIM_RATE_LIMIT, CLAIM_RATE_WINDOW_MS);
    if (!quota.ok) {
      return Response.json(
        { error: "rate_limit", message: "Слишком много запросов" },
        { status: 429, headers: { "retry-after": String(Math.ceil(quota.retryAfterMs / 1000)), "cache-control": "no-store" } }
      );
    }
    const body = (await readJsonBody(req)) as { id?: unknown };
    const token = typeof body.id === "string" && PAY_TOKEN_RE.test(body.id) ? body.id : "";
    if (!token) return Response.json({ error: "validation", message: "Некорректный идентификатор счёта" }, { status: 400, headers: { "cache-control": "no-store" } });
    const identity = await publicRouteTenantIdentity("pay", token);
    if (!identity) return Response.json({ error: "not_found", message: "Счёт не найден" }, { status: 404, headers: { "cache-control": "no-store" } });
    const claim = async (): Promise<Response> => {
      const invoice = await invoiceByPayToken(token);
      if (!invoice) return Response.json({ error: "not_found", message: "Счёт не найден" }, { status: 404, headers: { "cache-control": "no-store" } });
      if (invoice.status === "claimed") return Response.json({ ok: true, status: "claimed" }, { headers: { "cache-control": "no-store" } });
      if (invoice.status !== "sent") {
        return Response.json({ error: "validation", message: invoice.status === "paid" ? "Счёт уже оплачен" : "Счёт отменён" }, { status: 409, headers: { "cache-control": "no-store" } });
      }
      const now = new Date().toISOString().slice(0, 16).replace("T", " ");
      const { getServerStore } = await import("@/lib/server/store");
      await assertTenantSideEffectAllowed();
      await getServerStore().api.invoices.update(invoice.id, {
        status: "claimed",
        history: [...invoice.history, { t: now, actor: "client", text: "Клиент отметил оплату по QR — ожидает подтверждения" }]
      });
      return Response.json({ ok: true, status: "claimed" }, { headers: { "cache-control": "no-store" } });
    };
    return await runWithWorkspace(identity.workspaceId, claim, {
      userId: null, role: null, tenantId: identity.tenantId, actorType: "public_route_anonymous"
    });
  } catch (e) {
    return errorResponse(e);
  }
}
