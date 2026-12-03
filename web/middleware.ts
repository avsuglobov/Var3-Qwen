import { NextResponse, type NextRequest } from "next/server";

/**
 * Middleware (R4B, пункт 1.4; R5, пункт 1.3): заголовки безопасности и ограничение частоты
 * для публичных страниц оплаты /pay/* и её публичного API (/api/pay/*, /api/billing/claim).
 * Страница открывается клиентом из QR-кода без входа в приложение, поэтому она не должна
 * кэшироваться (Cache-Control: no-store — актуальный статус счёта) и не должна попадать
 * в поисковые индексы (X-Robots-Tag: noindex; robots noindex в metadata страницы — дубль).
 * R5: скользящее окно 30 запросов в минуту на адрес клиента (lib/rate-limit.ts, per-process)
 * через middleware — лимит теперь стоит на КАЖДОМ запросе к /pay/* и /api/pay/*, а не только
 * на POST /api/billing/claim (свой лимит в маршруте сохранён как защита в глубину); излишек —
 * 429 с заголовком Retry-After и Cache-Control: no-store. IP определяется по x-forwarded-for /
 * x-real-ip (логика ipOf продублирована локально: middleware исполняется в edge-рантайме и
 * не может импортировать lib/server/auth.ts с node:fs).
 */
import { limit } from "@/lib/rate-limit";

/** Лимит публичных запросов оплаты: 30 в минуту на адрес клиента. */
const PAY_RATE_LIMIT = 30;
const PAY_RATE_WINDOW_MS = 60_000;

/** Адрес клиента по заголовкам прокси (дубль ipOf без server-импортов). */
function ipOf(req: NextRequest): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const real = req.headers.get("x-real-ip");
  if (real && real.trim()) return real.trim().slice(0, 64);
  return "-";
}

export function middleware(req: NextRequest): NextResponse {
  const ip = ipOf(req);
  const quota = limit(`pay-rl:${ip}`, PAY_RATE_LIMIT, PAY_RATE_WINDOW_MS);
  if (!quota.ok) {
    const secs = Math.max(1, Math.ceil(quota.retryAfterMs / 1000));
    return new NextResponse(
      JSON.stringify({ message: "Слишком много запросов — повторите позже" }),
      { status: 429, headers: { "Content-Type": "application/json; charset=utf-8", "Retry-After": String(secs), "Cache-Control": "no-store" } }
    );
  }
  const res = NextResponse.next();
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("X-Robots-Tag", "noindex");
  return res;
}

/** Публичные поверхности оплаты: страница /pay/*, её API /api/pay/* и POST /api/billing/claim. */
export const config = {
  matcher: ["/pay/:path*", "/api/pay/:path*", "/api/billing/claim"]
};
