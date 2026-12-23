import { ApiError } from "@/lib/api/types";
import { guardTenantApi } from "@/lib/server/auth";
import { historyEntry, nextInvoiceNumber, payTokenOf } from "@/lib/server/billing";
import { errorResponse, readJsonBody } from "@/lib/server/store";

/**
 * GET /api/billing/invoices — список счетов (новые сверху). R4B: каждому счёту выдаётся
 * payToken (ленивая миграция — генерируется при отсутствии и сохраняется), он нужен
 * интерфейсу для построения публичной ссылки /pay/<токен> и QR-кода.
 * POST /api/billing/invoices {amountRub, purpose, leadId?} — выставить счёт (менеджер и выше);
 * счёт создаётся сразу в статусе sent «ожидает оплаты», номер — сквозной INV-NNNN,
 * в ответе уже есть payToken для ссылки/QR.
 */
export async function GET(req: Request) {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  try {
    const { getServerStore } = await import("@/lib/server/store");
    const invoices = await getServerStore().api.invoices.list();
    // Ленивая миграция токенов: у каждого счёта в выдаче есть payToken (при отсутствии создаётся и persist-ится).
    const items = await Promise.all(
      [...invoices].reverse().map(async (inv) => ({ ...inv, payToken: await payTokenOf(inv.id) }))
    );
    return Response.json({ items });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  const denied = await guardTenantApi(req, "manager");
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as { amountRub?: unknown; purpose?: unknown; leadId?: unknown };
    const amount = typeof body.amountRub === "number" ? Math.floor(body.amountRub) : Number.NaN;
    if (!Number.isFinite(amount) || amount < 1 || amount > 100_000_000) {
      throw new ApiError("validation", "Сумма должна быть целым числом рублей от 1 до 100 000 000");
    }
    const purpose = typeof body.purpose === "string" ? body.purpose.trim() : "";
    if (!purpose) throw new ApiError("validation", "Укажите назначение платежа — клиент видит его на странице оплаты");
    const leadId = typeof body.leadId === "string" && body.leadId.trim() ? body.leadId.trim() : null;
    const { getServerStore } = await import("@/lib/server/store");
    const store = getServerStore();
    const existing = await store.api.invoices.list();
    const now = new Date().toISOString().slice(0, 16).replace("T", " ");
    const created = await store.api.invoices.create({
      id: `inv-${crypto.randomUUID().slice(0, 8)}`,
      number: nextInvoiceNumber(existing),
      amountRub: amount,
      purpose: purpose.slice(0, 300),
      ...(leadId ? { leadId } : {}),
      status: "sent",
      createdAt: now,
      history: [historyEntry(now, "owner", `Счёт выставлен на ${amount} ₽`)]
    });
    // R4B: токен публичной ссылки выдаётся сразу — QR и ссылка доступны без отдельных миграций.
    const payToken = await payTokenOf(created.id);
    return Response.json({ ...created, payToken }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
