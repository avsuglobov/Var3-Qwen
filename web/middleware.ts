import { NextResponse, type NextRequest } from "next/server";

/**
 * Middleware (R4B, пункт 1.4; R5, пункт 1.3; Промпт 1.1 — Шаг 3/3): три обязанности.
 *
 * 1. Заголовки безопасности и ограничение частоты для публичных страниц оплаты /pay/* и её
 *    публичного API (/api/pay/*, /api/billing/claim). Страница открывается клиентом из
 *    QR-кода без входа в приложение, поэтому она не должна кэшироваться (Cache-Control:
 *    no-store — актуальный статус счёта) и не должна попадать в поисковые индексы
 *    (X-Robots-Tag: noindex; robots noindex в metadata страницы — дубль). R5: скользящее
 *    окно 30 запросов в минуту на адрес клиента (lib/rate-limit.ts, per-process) через
 *    middleware — лимит стоит на КАЖДОМ запросе к /pay/* и /api/pay/*; излишек — 429 с
 *    заголовком Retry-After и Cache-Control: no-store. IP определяется по x-forwarded-for /
 *    x-real-ip (логика ipOf продублирована локально: middleware исполняется в edge-рантайме
 *    и не может импортировать lib/server/auth.ts с node:fs).
 *
 * 2. CSRF-защита через проверку Origin (Промпт 1.1, Шаг 3/3 — дополнительный слой поверх
 *    SameSite=Lax сессионной cookie): для state-changing запросов (POST/PUT/PATCH/DELETE)
 *    к /api/* браузер присылает заголовок Origin — он обязан совпадать с Host /
 *    X-Forwarded-Host; чужой Origin → 403. Запросы БЕЗ Origin (curl, серверные
 *    интеграции, e2e-проверки) не блокируются — авторизацию они проходят в маршрутах.
 *    Исключения: /api/hook/* (публичные вебхуки внешних систем) и /api/v1/* (открытый API
 *    с авторизацией по API-ключу, callers вне браузера).
 *
 * 3. Rate limiting публичных эндпоинтов (Волна 6, Шаг 22): скользящее окно lib/rate-limit.ts
 *    (per-process, автоочистка устаревших ключей) на POST /api/auth/login — 10 запросов в
 *    минуту на IP (дополнение к lockout 5 неудач: лимит режет и успешные переборы), и на все
 *    публичные вебхуки /api/hook/* и /api/webhooks/* — 120 запросов в минуту на пару
 *    «IP + workspaceId» (workspaceId берётся из пути вебхука, где он есть; /api/hook/<id>
 *    ключится по id endpoint'а, у которого тоже соответствие 1:1 с воркспейсом). Излишек —
 *    честный 429 с заголовком Retry-After (секунды до освобождения слота) и no-store.
 */
import { limit } from "@/lib/rate-limit";

/** Лимит публичных запросов оплаты: 30 в минуту на адрес клиента. */
const PAY_RATE_LIMIT = 30;
const PAY_RATE_WINDOW_MS = 60_000;

/** Лимит входа (Волна 6, Шаг 22): 10 запросов в минуту на IP. */
const LOGIN_RATE_LIMIT = 10;
/** Лимит публичных вебхуков: 120 запросов в минуту на пару IP + workspaceId. */
const WEBHOOK_RATE_LIMIT = 120;
const LOGIN_WEBHOOK_WINDOW_MS = 60_000;

/**
 * workspaceId публичного вебхука из пути (Волна 6, Шаг 22): /api/webhooks/{vk|avito}/<ws>,
 * /api/hook/{messenger|telegram|payments}/<ws>/…, /api/hook/<id> — id endpoint'а (не ws,
 * но соответствие 1:1 с воркспейсом — ключ лимита честный). null — базовый маршрут без
 * идентификатора в пути (ключится только по IP). Экспортируется для юнит-тестов.
 */
export function webhookWorkspaceSegmentOf(pathname: string): string | null {
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] !== "api") return null;
  if (parts[1] === "webhooks") return parts[3] ?? null; // /api/webhooks/{vk|avito}/<ws>
  if (parts[1] !== "hook") return null;
  // /api/hook/<id> — id endpoint'а; /api/hook/{kind}/<ws>/… — workspaceId после вида канала
  if (parts[2] === "messenger" || parts[2] === "telegram" || parts[2] === "payments") return parts[3] ?? null;
  return parts[2] ?? null;
}

/** Методы, меняющие состояние: для них работает проверка Origin. */
const STATE_CHANGING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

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

/** Ответ 429 с честным Retry-After (секунды до освобождения слота) — общий для всех лимитов. */
function rateLimitedResponse(retryAfterMs: number): NextResponse {
  const secs = Math.max(1, Math.ceil(retryAfterMs / 1000));
  return new NextResponse(
    JSON.stringify({ message: "Слишком много запросов — повторите позже" }),
    { status: 429, headers: { "Content-Type": "application/json; charset=utf-8", "Retry-After": String(secs), "Cache-Control": "no-store" } }
  );
}

/**
 * Origin совпадает с хостом запроса? Origin отсутствует (не браузер) — разрешаем;
 * заголовок битый или хост другой (чужой сайт, CSRF) — запрещаем. Хост берётся из
 * X-Forwarded-Host (за reverse-proxy), иначе Host.
 */
function originAllowed(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // не браузерный клиент (curl, вебхук-драйвер, e2e) — проверка в маршрутах
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").trim();
  if (!host) return false; // Origin есть, а хост определить не удалось — блокируем (fail-closed)
  try {
    return new URL(origin).host === host;
  } catch {
    return false; // синтаксически битый Origin — блокируем
  }
}

export function middleware(req: NextRequest): NextResponse {
  const { pathname } = req.nextUrl;
  const isPaySurface = pathname.startsWith("/pay") || pathname.startsWith("/api/pay") || pathname === "/api/billing/claim";

  // Публичные поверхности оплаты: rate limit (R5) + no-store/noindex.
  if (isPaySurface) {
    const ip = ipOf(req);
    const quota = limit(`pay-rl:${ip}`, PAY_RATE_LIMIT, PAY_RATE_WINDOW_MS);
    if (!quota.ok) return rateLimitedResponse(quota.retryAfterMs);
    const res = NextResponse.next();
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("X-Robots-Tag", "noindex");
    return res;
  }

  // Волна 6 (Шаг 22): rate limit входа (10 в минуту на IP) и публичных вебхуков
  // (120 в минуту на пару IP + workspaceId) — до CSRF-слоя: вебхуки внешних систем
  // и перебор логина не должны проходить мимо лимита ни с каким Origin.
  const isLogin = pathname === "/api/auth/login";
  const isPublicWebhook = pathname.startsWith("/api/hook/") || pathname.startsWith("/api/webhooks/");
  if (isLogin || isPublicWebhook) {
    const ip = ipOf(req);
    const key = isLogin
      ? `login-rl:${ip}`
      : `hook-rl:${ip}:${webhookWorkspaceSegmentOf(pathname) ?? "-"}`;
    const quota = limit(key, isLogin ? LOGIN_RATE_LIMIT : WEBHOOK_RATE_LIMIT, LOGIN_WEBHOOK_WINDOW_MS);
    if (!quota.ok) return rateLimitedResponse(quota.retryAfterMs);
  }

  // CSRF-слой (Шаг 3/3): state-changing запросы к /api/* — только со своим Origin.
  // Вебхуки (/api/hook/*) и открытый API (/api/v1/*) исключены: авторизация там не cookie.
  const isApi = pathname === "/api" || pathname.startsWith("/api/");
  const isExempt = pathname.startsWith("/api/hook/") || pathname.startsWith("/api/v1/");
  if (isApi && !isExempt && STATE_CHANGING.has(req.method) && !originAllowed(req)) {
    return new NextResponse(
      JSON.stringify({ message: "Запрос отклонён: Origin не совпадает с адресом приложения (CSRF-защита)" }),
      { status: 403, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.next();
}

/** Поверхности middleware: страницы оплаты, её API и ВСЕ маршруты /api/* (CSRF-слой Шага 3/3). */
export const config = {
  matcher: ["/pay/:path*", "/api/pay/:path*", "/api/billing/claim", "/api/:path*"]
};
