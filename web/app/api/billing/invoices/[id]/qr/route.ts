import { guardTenantApi } from "@/lib/server/auth";
import { payTokenOf, readBillingBlock } from "@/lib/server/billing";
import { qrSvg } from "@/lib/server/billing/qrcode";
import { errorResponse } from "@/lib/server/store";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/billing/invoices/[id]/qr — SVG QR-кода со ссылкой на страницу оплаты /pay/<токен>
 * (R4B: в ссылке токен счёта, а не внутренний id — старые/перебранные идентификаторы на /pay
 * не работают). Базовый адрес: publicBaseUrl из реквизитов, иначе — из заголовков запроса
 * (host + proto). Доступ: просмотр приложения (QR содержит только публичную ссылку на счёт).
 */
export async function GET(req: Request, ctx: Ctx) {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) {
      return new Response("Некорректный идентификатор счёта", { status: 400 });
    }
    const payToken = await payTokenOf(id);
    if (!payToken) return new Response("Счёт не найден", { status: 404 });

    const billing = readBillingBlock();
    const headerHost = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
    const proto = req.headers.get("x-forwarded-proto") ?? (headerHost.startsWith("localhost") || headerHost.startsWith("127.") ? "http" : "https");
    const base = (billing?.publicBaseUrl ?? "").replace(/\/+$/, "") || (headerHost ? `${proto}://${headerHost}` : "");
    if (!base) return new Response("Не удалось определить публичный адрес — укажите его в Настройках → «Счета клиентам»", { status: 400 });
    const svg = qrSvg(`${base}/pay/${encodeURIComponent(payToken)}`);
    return new Response(svg, {
      status: 200,
      headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "no-store" }
    });
  } catch (e) {
    return errorResponse(e);
  }
}
