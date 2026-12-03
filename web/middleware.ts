import { NextResponse, type NextRequest } from "next/server";

/**
 * Middleware (R4B, пункт 1.4): заголовки безопасности для публичных страниц оплаты /pay/*.
 * Страница открывается клиентом из QR-кода без входа в приложение, поэтому она не должна
 * кэшироваться (Cache-Control: no-store — актуальный статус счёта) и не должна попадать
 * в поисковые индексы (X-Robots-Tag: noindex; robots noindex в metadata страницы — дубль).
 */
export function middleware(_req: NextRequest): NextResponse {
  void _req;
  const res = NextResponse.next();
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("X-Robots-Tag", "noindex");
  return res;
}

/** Только публичные страницы оплаты — остальные маршруты не затрагиваются. */
export const config = {
  matcher: ["/pay/:path*"]
};
