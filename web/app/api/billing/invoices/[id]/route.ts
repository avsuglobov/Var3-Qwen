import { ApiError } from "@/lib/api/types";
import { guardTenantApi } from "@/lib/server/auth";
import { historyEntry } from "@/lib/server/billing";
import { errorResponse, readJsonBody } from "@/lib/server/store";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/billing/invoices/[id] {status: "paid" | "cancelled"} — решение владельца (менеджер и выше).
 * paid — подтверждение оплаты (из sent или claimed); cancelled — отмена (из sent или claimed).
 * Финальные статусы (paid/cancelled) не меняются — история счёта сохраняется.
 */
export async function PATCH(req: Request, ctx: Ctx) {
  const denied = await guardTenantApi(req, "manager");
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    const body = (await readJsonBody(req)) as { status?: unknown };
    const next = body.status === "paid" || body.status === "cancelled" ? body.status : null;
    if (!next) throw new ApiError("validation", "Ожидается status: paid | cancelled");
    const { getServerStore } = await import("@/lib/server/store");
    const store = getServerStore();
    const invoice = (await store.api.invoices.get(id)) ?? null;
    if (!invoice) throw new ApiError("not_found", "Счёт не найден");
    if (invoice.status === "paid" || invoice.status === "cancelled") {
      throw new ApiError("validation", `Счёт уже в финальном статусе «${invoice.status}» — историю не меняем`);
    }
    const now = new Date().toISOString().slice(0, 16).replace("T", " ");
    const updated = await store.api.invoices.update(id, {
      status: next,
      ...(next === "paid" ? { paidAt: now } : {}),
      history: [...invoice.history, historyEntry(now, "owner", next === "paid" ? "Оплата подтверждена владельцем" : "Счёт отменён владельцем")]
    });
    return Response.json(updated);
  } catch (e) {
    return errorResponse(e);
  }
}
