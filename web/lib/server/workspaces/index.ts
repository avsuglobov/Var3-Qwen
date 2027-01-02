import { randomUUID } from "node:crypto";
import { ApiError } from "@/lib/api/types";
import { getServerStore } from "@/lib/server/store";
import type { Role } from "@/lib/server/auth";
import { resolveActiveTenantWorkerWorkspace, resolvePublicRouteTenantIdentity, resolvePublicRouteTenantServiceIdentity, resolvePublicRouteTenantWorkspace } from "@/lib/server/tenant-context";
import { DEFAULT_WORKSPACE_ID, WORKSPACE_ID_RE, currentWorkspaceId, runWithoutWorkspace, runWithWorkspace } from "./context";

/**
 * Реестр workspace (Промпт 1.1 — Этап 1, Шаг 1/3): создание, участники с ролями
 * admin/manager/viewer, membership-проверки и разрешение публичных маршрутов.
 *
 * Хранение: postgres-драйвер — таблицы workspaces / workspace_members (схема
 * storage/pg-migrations.ts); file/sqlite-драйверы — ключи реестра в том же kv-хранилище
 * (`aiws-ws:<id>`, `aiws-wsm:<wsId>:<userId>`) — единая механика вне ws-контекста.
 *
 * Публичные маршруты (`/pay/<payToken>`, `/api/hook/<id>`, `/api/v1/*` по API-ключу)
 * разрешают workspace по отображению «идентификатор маршрута → workspaceId», которое
 * пишется в момент создания webhook'а / выдачи токена оплаты / выпуска API-ключа
 * (ключи `aiws-route:<kind>:<id>`, postgres — workspace_kv арендатора default).
 */

export interface WorkspaceInfo {
  id: string;
  name: string;
  slug: string;
  plan: string;
  createdAt: string;
}

export interface MemberInfo {
  workspaceId: string;
  userId: string;
  role: Role;
  createdAt: string;
}

/* ------------------------------------------------------------ драйвер и бэкенды */

type PgDriver = { query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>; whenReady(): Promise<void>; isReady(): boolean; ensureWorkspace?(ws: string): Promise<void> };

/**
 * Драйвер postgres для реестра — с ОЖИДАНИЕМ готовности (найдено при повторном smoke-тесте
 * фиксов дефекта №1): раньше при обращении до завершения init (миграция + загрузка состояния)
 * функция молча возвращала null и запись уходила в kv-фолбэк, а после готовности чтения шли
 * уже из таблиц workspaces/workspace_members — раздвоение реестра (workspace создан, но
 * переключение на него давало 404). Гонка реальна: bootstrap не касается хранилища, поэтому
 * создание первого воркспейса легко обгоняет init драйвера.
 */
async function pgDriver(): Promise<PgDriver | null> {
  const driver = getServerStore().driver;
  if (driver.name !== "postgres") return null;
  const pg = driver as unknown as PgDriver;
  await pg.whenReady();
  return pg;
}

const WS_KEY = "aiws-ws:";
const MEMBER_KEY = "aiws-wsm:";
const ROUTE_KEY = "aiws-route:";

/* Реестр — ГЛОБАЛЬНЫЙ: чтение/запись ключей реестра всегда вне ws-контекста (ALS),
 * иначе createWorkspace внутри контекста арендатора записал бы реестр в его данные. */
const driverItem = (key: string): string | null => runWithoutWorkspace(() => getServerStore().driver.getItem(key));
const driverSetItem = (key: string, value: string): void => runWithoutWorkspace(() => getServerStore().driver.setItem(key, value));
const driverKeys = (prefix: string): string[] => runWithoutWorkspace(() => getServerStore().driver.keys(prefix));

function kvWorkspace(id: string): WorkspaceInfo | null {
  const raw = driverItem(WS_KEY + id);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<WorkspaceInfo>;
    return parsed.id && parsed.name ? ({ ...parsed, id: parsed.id, name: parsed.name } as WorkspaceInfo) : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------ CRUD workspace */

const nowIso = (): string => new Date().toISOString();

function slugify(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return slug || "ws";
}

/** Список всех workspace (реестр глобальный — вне ws-контекста). */
export async function listWorkspaces(): Promise<WorkspaceInfo[]> {
  const pg = await pgDriver();
  if (pg) {
    const rows = await pg.query("SELECT id, name, slug, plan, created_at FROM workspaces ORDER BY created_at");
    return rows.rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      slug: String(r.slug),
      plan: String(r.plan ?? "free"),
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at)
    }));
  }
  const keys = driverKeys(WS_KEY);
  return keys
    .map((k) => kvWorkspace(k.slice(WS_KEY.length)))
    .filter((w): w is WorkspaceInfo => w !== null)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Workspace по id; null — нет такого. */
export async function getWorkspace(id: string): Promise<WorkspaceInfo | null> {
  if (id === DEFAULT_WORKSPACE_ID) return null; // default — не реальный workspace, а режим совместимости
  if (!WORKSPACE_ID_RE.test(id)) return null;
  const pg = await pgDriver();
  if (pg) {
    const rows = await pg.query("SELECT id, name, slug, plan, created_at FROM workspaces WHERE id = $1", [id]);
    const r = rows.rows[0];
    if (!r) return null;
    return {
      id: String(r.id),
      name: String(r.name),
      slug: String(r.slug),
      plan: String(r.plan ?? "free"),
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at)
    };
  }
  return kvWorkspace(id);
}

const existsSlug = async (slug: string): Promise<boolean> => {
  const pg = await pgDriver();
  if (pg) {
    const rows = await pg.query("SELECT 1 FROM workspaces WHERE slug = $1 LIMIT 1", [slug]);
    return rows.rowCount !== 0;
  }
  return listWorkspaces().then((list) => list.some((w) => w.slug === slug));
};

/**
 * Workspace по публичному slug (Волна 2, Шаг 7 — страница онлайн-записи /book/<workspaceSlug>).
 * «default» → null: режим совместимости без реестра (страница работает с общими данными).
 */
export async function workspaceBySlug(slug: string): Promise<WorkspaceInfo | null> {
  if (slug === "default") return null;
  if (!/^[a-z0-9-]{1,40}$/.test(slug)) return null;
  const list = await listWorkspaces();
  return list.find((w) => w.slug === slug) ?? null;
}

/**
 * Создаёт workspace: имя 1–80 знаков, slug из имени (уникален — конфликт добирает суффикс).
 * Создатель (если указан) становится админом workspace.
 */
export async function createWorkspace(name: string, creator?: { userId: string; role?: Role }): Promise<WorkspaceInfo> {
  const trimmed = (name ?? "").trim();
  if (trimmed.length < 1 || trimmed.length > 80) throw new ApiError("validation", "Название workspace: от 1 до 80 знаков");
  const id = `ws-${randomUUID().slice(0, 12)}`;
  let slug = slugify(trimmed);
  for (let i = 2; await existsSlug(slug); i += 1) slug = `${slugify(trimmed).slice(0, 34)}-${i}`;
  const info: WorkspaceInfo = { id, name: trimmed, slug, plan: "free", createdAt: nowIso() };
  const pg = await pgDriver();
  if (pg) {
    await pg.query("INSERT INTO workspaces (id, name, slug, plan, created_at) VALUES ($1, $2, $3, $4, $5)", [
      id,
      info.name,
      info.slug,
      info.plan,
      info.createdAt
    ]);
  } else {
    driverSetItem(WS_KEY + id, JSON.stringify(info));
  }
  if (creator) await addMember(id, creator.userId, creator.role ?? "admin");
  return info;
}

/* ------------------------------------------------------------ участники */

/**
 * Кэш ролей membership (синхронное чтение из guardApi): ключ `${workspaceId}:${userId}` → роль.
 * Наполняется при каждом обращении к реестру (вход, bootstrap, переключение, addMember);
 * инстанс один (как и планировщик) — в пределах процесса кэш консистентен.
 */
const memberCache = new Map<string, Role>();

const cacheKey = (workspaceId: string, userId: string): string => `${workspaceId}:${userId}`;

/** Роль пользователя в workspace из синхронного кэша; null — membership не известен процессу. */
export function membershipRoleCached(workspaceId: string, userId: string): Role | null {
  return memberCache.get(cacheKey(workspaceId, userId)) ?? null;
}

export async function addMember(workspaceId: string, userId: string, role: Role): Promise<void> {
  memberCache.set(cacheKey(workspaceId, userId), role);
  const pg = await pgDriver();
  if (pg) {
    await pg.query(
      "INSERT INTO workspace_members (workspace_id, user_id, role, created_at) VALUES ($1, $2, $3, $4)" +
        " ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = excluded.role",
      [workspaceId, userId, role, nowIso()]
    );
    return;
  }
  driverSetItem(MEMBER_KEY + workspaceId + ":" + userId, JSON.stringify({ workspaceId, userId, role, createdAt: nowIso() } satisfies MemberInfo));
}

export async function memberRole(workspaceId: string, userId: string): Promise<Role | null> {
  const pg = await pgDriver();
  if (pg) {
    const rows = await pg.query("SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2", [workspaceId, userId]);
    const r = rows.rows[0];
    const role = r ? (String(r.role) as Role) : null;
    if (role) memberCache.set(cacheKey(workspaceId, userId), role);
    return role;
  }
  const raw = driverItem(MEMBER_KEY + workspaceId + ":" + userId);
  if (!raw) return null;
  try {
    const role = (JSON.parse(raw) as MemberInfo).role ?? null;
    if (role) memberCache.set(cacheKey(workspaceId, userId), role);
    return role;
  } catch {
    return null;
  }
}

/** Все workspace пользователя (membership); пусто — пользователю назначат default при входе. */
export async function listWorkspacesOfUser(userId: string): Promise<WorkspaceInfo[]> {
  const pg = await pgDriver();
  if (pg) {
    const rows = await pg.query(
      "SELECT w.id, w.name, w.slug, w.plan, w.created_at FROM workspaces w JOIN workspace_members m ON m.workspace_id = w.id" +
        " WHERE m.user_id = $1 ORDER BY w.created_at",
      [userId]
    );
    return rows.rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      slug: String(r.slug),
      plan: String(r.plan ?? "free"),
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at)
    }));
  }
  const keys = driverKeys(MEMBER_KEY);
  const ids = keys.filter((k) => k.endsWith(":" + userId)).map((k) => k.slice(MEMBER_KEY.length, k.length - userId.length - 1));
  const list = await Promise.all(ids.map((id) => getWorkspace(id)));
  return list.filter((w): w is WorkspaceInfo => w !== null);
}

/** Список участников workspace (админ-панель workspace). */
export async function listMembers(workspaceId: string): Promise<MemberInfo[]> {
  const pg = await pgDriver();
  if (pg) {
    const rows = await pg.query("SELECT workspace_id, user_id, role, created_at FROM workspace_members WHERE workspace_id = $1", [workspaceId]);
    return rows.rows.map((r) => ({
      workspaceId: String(r.workspace_id),
      userId: String(r.user_id),
      role: String(r.role) as Role,
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at)
    }));
  }
  return driverKeys(MEMBER_KEY + workspaceId + ":")
    .map((k) => {
      try {
        return JSON.parse(driverItem(k) ?? "") as MemberInfo;
      } catch {
        return null;
      }
    })
    .filter((m): m is MemberInfo => m !== null);
}

/**
 * WorkspaceId пользователя по умолчанию: первый по времени его workspace; нет ни одного —
 * null (вызывающий код решает: создать «Основное» или остаться в default-режиме).
 */
export async function firstWorkspaceOfUser(userId: string): Promise<WorkspaceInfo | null> {
  const list = await listWorkspacesOfUser(userId);
  return list[0] ?? null;
}

/**
 * Гарантирует пользователю workspace-привязку: нет membership → создаётся workspace
 * «Основное» (bootstrap мультитенантности при первом входе) с ролью админ.
 * Возвращает workspaceId активного workspace пользователя.
 */
export async function ensureUserWorkspace(userId: string): Promise<string> {
  const existing = await firstWorkspaceOfUser(userId);
  if (existing) return existing.id;
  const created = await createWorkspace("Основное", { userId, role: "admin" });
  return created.id;
}

/* ------------------------------------------------------------ планировщики */

/**
 * Все активные workspace для обхода планировщиками. Пусто/нет реестра → [default]:
 * планировщик выполняет один тик в режиме совместимости (как до мультитенантности).
 */
export async function activeWorkspaceIds(): Promise<string[]> {
  const pg = await pgDriver();
  if (!pg) {
    // Legacy default-only deployments remain compatible. Named workspaces on
    // file/SQLite cannot establish a durable Tenant lifecycle boundary.
    const list = await listWorkspaces();
    return list.length === 0 ? [DEFAULT_WORKSPACE_ID] : [];
  }
  const result = await pg.query(
    `SELECT tw.workspace_id
       FROM saas_tenant_workspaces tw
       INNER JOIN saas_tenants t ON t.id = tw.tenant_id
      WHERE tw.mapping_state = 'approved'
        AND t.status = 'active'
        AND t.lifecycle_state = 'active'
      ORDER BY tw.workspace_id`
  );
  return [...new Set(result.rows.map((row) => String(row.workspace_id)))];
}

/**
 * Обход планировщика по всем активным workspace (Промпп 1.1): каждый тик выполняется
 * в контексте своего арендатора — чтение secrets/mail/telegram-блоков и записи движка
 * (лиды, письма, события) попадают в данные именно этого workspace. Default-режим
 * (реестр пуст) — одиночный тик вне контекста, поведение прежнее.
 */
export async function runTickAcrossWorkspaces(tick: () => Promise<unknown>): Promise<void> {
  const pg = await pgDriver();
  if (!pg) {
    // Only the unprovisioned legacy single-workspace installation may run default.
    if ((await listWorkspaces()).length === 0) await tick();
    return;
  }
  const wsIds = await activeWorkspaceIds();
  for (const wsId of wsIds) {
    try {
      // Re-check immediately before entering the task. Do not rely on the initial
      // enumeration: suspension, lifecycle transition or mapping revocation may
      // happen while an earlier Workspace task is running.
      const tenant = await resolveActiveTenantWorkerWorkspace(
        { query: (sql, values) => pg.query(sql, values) },
        wsId
      );
      if (!tenant) continue;
      await runWithWorkspace(wsId, tick, {
        userId: null,
        role: null,
        tenantId: tenant.tenantId,
        scopeGenerationEpoch: tenant.scopeGenerationEpoch,
        actorType: "system_worker"
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : "unknown error";
      console.warn(`[scheduler] tick workspace ${wsId} not executed: ${message.slice(0, 200)}`);
    }
  }
}

/* ------------------------------------------------------------ публичные маршруты */

/** Виды публичных маршрутов: вебхук, токен оплаты, API-ключ, токен веб-виджета (Волна 2, Шаг 5), токен оценки CSAT (Волна 3, Шаг 9). */
export type PublicRouteKind = "hook" | "pay" | "apikey" | "widget" | "rate";

/** Пишет отображение «идентификатор публичного маршрута → workspace» (в момент создания). */
export async function registerPublicRoute(kind: PublicRouteKind, routeId: string, workspaceId: string): Promise<void> {
  if (workspaceId === DEFAULT_WORKSPACE_ID) return; // default не требует разрешения
  const key = `${ROUTE_KEY}${kind}:${routeId}`;
  const pg = await pgDriver();
  if (pg) {
    // FK workspace_kv → workspaces: без строки default (дефект smoke-теста №2 — 500 на
    // GET /api/billing/invoices в именованном workspace) запись отображения отклонялась.
    await (pg.ensureWorkspace?.("default") ?? Promise.resolve());
    await pg.query(
      "INSERT INTO workspace_kv (workspace_id, key, value, updated_at) VALUES ('default', $1, to_jsonb($2::text), now())" +
        " ON CONFLICT (workspace_id, key) DO UPDATE SET value = excluded.value, updated_at = now()",
      [key, workspaceId]
    );
    return;
  }
  driverSetItem(key, workspaceId);
}

/**
 * Resolve a path-addressed public Workspace only when its explicit Tenant mapping
 * is approved and the owning Tenant is active. Path IDs are locators, never credentials.
 * The compatibility/default Workspace and non-PostgreSQL drivers fail closed.
 */
export async function resolveMappedTenantWorkspace(workspaceId: string): Promise<string | null> {
  if (!workspaceId || workspaceId === DEFAULT_WORKSPACE_ID || !WORKSPACE_ID_RE.test(workspaceId)) return null;
  const pg = await pgDriver();
  if (!pg) return null;
  return resolvePublicRouteTenantWorkspace(
    { query: (sql, values) => pg.query(sql, values) },
    workspaceId
  );
}

/** Resolve both Workspace and Tenant for slug-addressed public resources. */
export async function resolveMappedTenantIdentity(workspaceId: string): Promise<{ workspaceId: string; tenantId: string } | null> {
  if (!workspaceId || workspaceId === DEFAULT_WORKSPACE_ID || !WORKSPACE_ID_RE.test(workspaceId)) return null;
  const pg = await pgDriver();
  if (!pg) return null;
  return resolvePublicRouteTenantIdentity({ query: (sql, values) => pg.query(sql, values) }, workspaceId);
}

/** Service-only variant: includes the active W-3 generation for webhook TAC resolution. */
export async function resolveMappedTenantServiceIdentity(workspaceId: string): Promise<{ workspaceId:string;tenantId:string;scopeGenerationEpoch:number } | null> {
  if (!workspaceId || workspaceId === DEFAULT_WORKSPACE_ID || !WORKSPACE_ID_RE.test(workspaceId)) return null;
  const pg = await pgDriver();
  if (!pg) return null;
  return resolvePublicRouteTenantServiceIdentity({query:(sql,values)=>pg.query(sql,values)},workspaceId);
}

/**
 * Разрешает публичный ресурс только через явную привязку к Workspace, одобренную
 * Control Plane. default/file/sqlite, отсутствующая или повреждённая привязка,
 * неактивный Tenant и pending_review одинаково закрываются (null).
 * Проверка membership пользователя не требуется: внешний секрет/токен проверяет handler.
 */
export async function publicRouteWorkspace(kind: PublicRouteKind, routeId: string): Promise<string | null> {
  if (!routeId || routeId.length > 256) return null;
  const pg = await pgDriver();
  if (!pg) return null; // file/sqlite do not provide durable Tenant authorization
  const key = `${ROUTE_KEY}${kind}:${routeId}`;
  const rows = await pg.query("SELECT value FROM workspace_kv WHERE workspace_id = 'default' AND key = $1", [key]);
  const raw = rows.rows[0]?.value;
  if (typeof raw !== "string" || !WORKSPACE_ID_RE.test(raw) || raw === DEFAULT_WORKSPACE_ID) return null;

  return resolvePublicRouteTenantWorkspace({ query: (sql, values) => pg.query(sql, values) }, raw);
}

/** Resolve both Workspace and Tenant identity for a token-addressed public route. */
export async function publicRouteTenantIdentity(kind: PublicRouteKind, routeId: string): Promise<{ workspaceId: string; tenantId: string } | null> {
  if (!routeId || routeId.length > 256) return null;
  const pg = await pgDriver();
  if (!pg) return null;
  const key = `${ROUTE_KEY}${kind}:${routeId}`;
  const rows = await pg.query("SELECT value FROM workspace_kv WHERE workspace_id = 'default' AND key = $1", [key]);
  const raw = rows.rows[0]?.value;
  if (typeof raw !== "string" || !WORKSPACE_ID_RE.test(raw) || raw === DEFAULT_WORKSPACE_ID) return null;
  return resolvePublicRouteTenantIdentity({ query: (sql, values) => pg.query(sql, values) }, raw);
}

/** WorkspaceId текущего контекста или default (для записи отображений маршрутов). */
export function currentWorkspaceOrDefault(): string {
  return currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID;
}
