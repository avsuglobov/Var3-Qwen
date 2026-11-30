import { errorResponse, readJsonBody } from "@/lib/server/store";

/**
 * POST /api/billing/claim {id} — ПУБЛИЧНЫЙ маршрут страницы оплаты /pay/<id>: клиент отмечает
 * «Я оплатил». Счёт переводится из sent в claimed («ожидает подтверждения»); финальное решение —
 * за владельцем (PATCH /api/billing/invoices/[id]). Маршрут не раскрывает данных счёта, только
 * меняет статус; повторное нажатие идемпотентно (claimed остаётся claimed).
 */
export async function POST(req: Request) {
  // Без guardApi: страница оплаты открывается из QR без входа в приложение.
  try {
    const body = (await readJsonBody(req)) as { id?: unknown };
    const id = typeof body.id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(body.id) ? body.id : "";
    if (!id) return Response.json({ error: "validation", message: "Некорректный идентификатор счёта" }, { status: 400 });
    const { getServerStore } = await import("@/lib/server/store");
    const store = getServerStore();
    const invoice = (await store.api.invoices.get(id)) ?? null;
    if (!invoice) return Response.json({ error: "not_found", message: "Счёт не найден" }, { status: 404 });
    if (invoice.status === "claimed") return Response.json({ ok: true, status: "claimed" });
    if (invoice.status !== "sent") {
      return Response.json({ error: "validation", message: invoice.status === "paid" ? "Счёт уже оплачен" : "Счёт отменён" }, { status: 409 });
    }
    const now = new Date().toISOString().slice(0, 16).replace("T", " ");
    await store.api.invoices.update(id, {
      status: "claimed",
      history: [...invoice.history, { t: now, actor: "client", text: "Клиент отметил оплату по QR — ожидает подтверждения" }]
    });
    return Response.json({ ok: true, status: "claimed" });
  } catch (e) {
    return errorResponse(e);
  }
}
