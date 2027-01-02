import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { ApiError } from "@/lib/api/types";
import { STATUS_BY_CODE } from "@/lib/server/store";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";
import type { ApiKeyEntry, AuditEntry } from "@/lib/integrations/types";
import { enterWorkspaceContext, runWithWorkspace } from "@/lib/server/workspaces/context";
import type { TenantRequestContext } from "@/lib/server/tenant-context";

/**
 * Открытый API (этап 28): API-ключи на пользователя, проверка ключа, rate limiting и журнал
 * аудита для /api/v1. Ключи хранятся в блоке auth secrets.json (рядом с пользователями, вне
 * снимка и экспорта) — sha256-хэш вместо ключа; полный ключ показывается один раз при создании
 * (ответ POST /api/api-keys) и нигде не хранится. Права внешнего вызова = роли владельца ключа:
 * admin — всё, manager — чтение+создание, viewer — только чтение (GET).
 *
 * Rate limiting — скользящее окно 60 сек / 60 запросов на ключ; счётчики в памяти процесса
 * (честно: сбрасываются при рестарте сервера, это защита от абьюза, не биллинг). Превышение —
 * 429 c Retry-After. Каждый вызов /api/v1 пишется в аудит (≤200, новые сверху) — и успешные,
 * и отказы (401/403/429); в аудит идёт префикс ключа, не сам ключ.
 */

export const V1_RATE_LIMIT = 60;
export const V1_RATE_WINDOW_MS = 60_000;
export const AUDIT_LIMIT = 200;

const globalRate = globalThis as unknown as { __aiwsV1Rate?: Map<string, number[]> };

/** Ключ префиксуем, чтобы в логах/UI отличать; формат aiws_<32 hex>. */
export function generateApiKey(): string {
  return `aiws_${randomBytes(16).toString("hex")}`;
}

export function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/** Извлечение ключа из запроса: X-API-Key или Authorization: Bearer. */
export function keyFromRequest(req: Request): string | null {
  const header = req.headers.get("x-api-key");
  if (header && header.trim()) return header.trim();
  const auth = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(\S+)$/i.exec(auth);
  return m ? m[1] : null;
}

/** Запись аудита (новые сверху); сбой записи не роняет ответ v1. */
export function auditV1(entry: Omit<AuditEntry, "time">): void {
  try {
    const auth = readAuthBlock();
    if (!auth) return; // открытый режим (демо/e2e без auth-блока): аудит не ведётся
    writeAuthBlock({ ...auth, audit: [{ ...entry, time: Date.now() }, ...auth.audit].slice(0, AUDIT_LIMIT) });
  } catch (e) {
    const message = e instanceof Error ? e.message : "неизвестная ошибка";
    console.warn(`[api-keys] аудит не записан: ${message.slice(0, 200)}`);
  }
}

/** Скользящее окно: число запросов ключа за последние 60 сек и время старейшего запроса (мс) — для Retry-After. */
function rateCount(keyHash: string, now: number): { count: number; oldestMs: number | null } {
  const map: Map<string, number[]> = (globalRate.__aiwsV1Rate ??= new Map<string, number[]>());
  const stamps = (map.get(keyHash) ?? []).filter((t) => now - t < V1_RATE_WINDOW_MS);
  stamps.push(now);
  map.set(keyHash, stamps);
  // чистка чужих ключей, чтобы карта не росла бесконечно
  if (map.size > 100) for (const [k, v] of map) if (v.every((t) => now - t >= V1_RATE_WINDOW_MS)) map.delete(k);
  return { count: stamps.length, oldestMs: stamps.length > 0 ? stamps[0] : null };
}

export interface V1Context {
  key: ApiKeyEntry;
  role: "admin" | "manager" | "viewer";
  userId: string;
  /** Workspace is explicit on the key and authorized through the durable Tenant resolver. */
  workspaceId: string;
  tenantId: string;
  tenantRole: "tenant_admin" | "member";
  /** Exact durable authorization result retained for TC crosswalk re-resolution. */
  tenantContext: TenantRequestContext;
}

/**
 * Проверка вызова /api/v1: ключ → владелец → роль → лимит. Ошибки: 401 (нет/неверный/выключенный
 * ключ), 429 (превышен лимит). Возвращает контекст или Response с ошибкой; все отказы — в аудит.
 */
export async function guardV1(req: Request, route: string): Promise<V1Context | Response> {
  const method = req.method.toUpperCase();
  const fail = (status: number, code: string, message: string, keyPrefix: string): Response => {
    auditV1({ keyPrefix, route, method, status });
    return Response.json({ error: code, message }, { status });
  };
  const key = keyFromRequest(req);
  if (!key) return fail(401, "unauthorized", "Отсутствует API-ключ: передайте X-API-Key или Authorization: Bearer", "no-key");
  const auth = readAuthBlock();
  if (!auth) return fail(401, "unauthorized", "Открытый режим без учётных записей — API-ключи недоступны", "no-auth");
  const keyHash = hashApiKey(key);
  const entry = auth.apiKeys.find((k) => {
    if (k.keyHash.length !== keyHash.length) return false;
    return timingSafeEqual(Buffer.from(k.keyHash), Buffer.from(keyHash));
  });
  if (!entry) return fail(401, "unauthorized", "API-ключ не найден", key.slice(0, 9));
  if (!entry.enabled) return fail(401, "unauthorized", "API-ключ отключён", entry.prefix);
  const now = Date.now();
  const rate = rateCount(keyHash, now);
  if (rate.count > V1_RATE_LIMIT) {
    // Retry-After — время до освобождения старейшего слота окна (запросы хранятся по возрастанию)
    const retryAfterSec = rate.oldestMs !== null ? Math.max(1, Math.ceil((V1_RATE_WINDOW_MS - (now - rate.oldestMs)) / 1000)) : Math.ceil(V1_RATE_WINDOW_MS / 1000);
    auditV1({ keyPrefix: entry.prefix, route, method, status: 429 });
    return new Response(JSON.stringify({ error: "rate_limited", message: `Превышен лимит ${V1_RATE_LIMIT} запросов в минуту` }), {
      status: 429,
      headers: { "content-type": "application/json", "retry-after": String(retryAfterSec) }
    });
  }
  const user = auth.users.find((u) => u.id === entry.userId);
  if (!user) return fail(401, "unauthorized", "Владелец ключа удалён", entry.prefix);
  // An API key must be explicitly bound to a Workspace. Never infer scope from the
  // owner's first Workspace, global account role, or the shared compatibility workspace.
  const wsId = entry.workspaceId;
  if (!wsId || wsId === "default") {
    return fail(403, "forbidden", "API-ключ не привязан к активному Tenant Workspace", entry.prefix);
  }

  let tenantContext: TenantRequestContext | null;
  try {
    const { resolveRuntimeTenantRequestContext } = await import("@/lib/server/tenant-context-store");
    tenantContext = await resolveRuntimeTenantRequestContext(user.id, wsId);
  } catch {
    return fail(503, "authorization_unavailable", "Проверка Tenant-доступа временно недоступна", entry.prefix);
  }
  if (!tenantContext) {
    return fail(403, "forbidden", "Нет активного членства или подтверждённой привязки Workspace к Tenant", entry.prefix);
  }

  const role = tenantContext.workspaceRole;
  enterWorkspaceContext(wsId, {
    userId: user.id,
    role,
    tenantId: tenantContext.tenantId,
    tenantRole: tenantContext.tenantRole
  });

  // lastUsedAt is updated only after the key's durable Tenant authority is confirmed.
  if (!entry.lastUsedAt || now - entry.lastUsedAt > 60_000) {
    writeAuthBlock({
      ...auth,
      apiKeys: auth.apiKeys.map((k) => (k.id === entry.id ? { ...k, lastUsedAt: now } : k))
    });
  }

  // Successful authentication: withV1/finishV1 records the handler's final status.
  return {
    key: entry,
    role,
    userId: user.id,
    workspaceId: wsId,
    tenantId: tenantContext.tenantId,
    tenantRole: tenantContext.tenantRole,
    tenantContext
  };
}

/** Успешное завершение вызова v1: полная запись аудита (статус обработчика). */
export function finishV1(ctx: V1Context, route: string, method: string, status: number): void {
  auditV1({ keyPrefix: ctx.key.prefix, route, method, status });
}

/** Обёртка для обработчиков v1: guard → handler → finish; ApiError → ответ с кодом. */
export function withV1(route: string, allow: ("admin" | "manager" | "viewer")[], handler: (ctx: V1Context, req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    const ctx = await guardV1(req, route);
    if (ctx instanceof Response) return ctx;
    if (!allow.includes(ctx.role)) {
      return Response.json({ error: "forbidden", message: `Роль ${ctx.role} не позволяет ${req.method} ${route}` }, { status: 403 });
    }
    try {
      const res = await runWithWorkspace(ctx.workspaceId, () => handler(ctx, req), {
        userId: ctx.userId,
        role: ctx.role,
        tenantId: ctx.tenantId,
        tenantRole: ctx.tenantRole
      });
      finishV1(ctx, route, req.method.toUpperCase(), res.status);
      return res;
    } catch (e) {
      if (e instanceof ApiError) {
        const status = STATUS_BY_CODE[e.code] ?? 400;
        finishV1(ctx, route, req.method.toUpperCase(), status);
        return Response.json({ error: e.code, message: e.message }, { status });
      }
      const message = e instanceof Error ? e.message : "неизвестная ошибка";
      finishV1(ctx, route, req.method.toUpperCase(), 500);
      return Response.json({ error: "internal", message: message.slice(0, 200) }, { status: 500 });
    }
  };
}
