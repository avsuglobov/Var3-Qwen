import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Контекст арендатора (Промпт 1.1 — Этап 1, Шаг 1/3): AsyncLocalStorage с workspaceId
 * текущего запроса. Контекст ставится в guardApi (авторизованные маршруты — workspaceId
 * сессии), в маршрутах workspace-переключения и в фоновых планировщиках
 * (runWithWorkspace — обход всех активных workspace). Модуль без зависимостей:
 * его импортируют и storage-драйверы, и store, и secrets — циклов нет.
 *
 * Нет контекста (фоновые задачи вне workspace, открытый режим демо/e2e, юнит-тесты
 * без входа) → хранилище работает с «default»-пространством: данные лежат под теми же
 * ключами, что и раньше — полная обратная совместимость с существующими установками
 * (один инстанс — одна компания, как в README этапов 17–34).
 */

/** Идентификатор workspace по умолчанию (без мультитенантности — как раньше). */
export const DEFAULT_WORKSPACE_ID = "default";

/** Валидный id workspace: латиница, цифры, дефис, 1–64 знака. */
export const WORKSPACE_ID_RE = /^[A-Za-z0-9-]{1,64}$/;

export interface WorkspaceRequestContext {
  /** Активный workspace запроса. */
  workspaceId: string;
  /** Пользователь сессии (null — открытый режим). */
  userId: string | null;
  /** Эффективная роль в workspace (null — открытый режим). */
  role: "admin" | "manager" | "viewer" | null;
  /** Durable Tenant identity resolved by the W-3.1 request guard. */
  tenantId?: string;
  tenantRole?: "tenant_admin" | "member";
  /** Source W-3 mapping generation; present only after an active DB-backed worker check. */
  scopeGenerationEpoch?: number;
  /** Explicit non-human principal for audited service/public operations. */
  actorType?: "member" | "public_widget_anonymous" | "public_route_anonymous" | "system_worker";
}

// Next.js may evaluate server modules in more than one route bundle within the same
// Node process. A module-local ALS instance then splits the request boundary from the
// storage bundle: auth sees the selected Workspace while store/storage silently fall
// back to "default". Keep one process-wide ALS instance so every server bundle shares
// the exact same request context.
const workspaceContextGlobal = globalThis as typeof globalThis & {
  __aiwsWorkspaceAsyncLocalStorage?: AsyncLocalStorage<WorkspaceRequestContext>;
};
const als = workspaceContextGlobal.__aiwsWorkspaceAsyncLocalStorage ??=
  new AsyncLocalStorage<WorkspaceRequestContext>();

/** Контекст текущего запроса; null — вне запроса (планировщики без runWithWorkspace, тесты). */
export function workspaceContext(): WorkspaceRequestContext | null {
  return als.getStore() ?? null;
}

/** WorkspaceId текущего контекста; null — контекста нет (→ default-хранилище). */
export function currentWorkspaceId(): string | null {
  return als.getStore()?.workspaceId ?? null;
}

/** Выполнить fn в контексте workspace (синхронно или асинхронно) — вложенность поддержана. */
export function runWithWorkspace<T>(
  workspaceId: string,
  fn: () => T,
  user?: { userId: string | null; role: WorkspaceRequestContext["role"]; tenantId?: string; tenantRole?: WorkspaceRequestContext["tenantRole"]; scopeGenerationEpoch?: number; actorType?: WorkspaceRequestContext["actorType"] }
): T {
  const parent = als.getStore();
  // Preserve authorization only for a nested operation in the SAME Workspace.
  // Switching Workspace deliberately drops the previous Tenant identity and role.
  const inherited = parent?.workspaceId === workspaceId ? parent : null;
  // A nested operation that changes the principal must not inherit the previous
  // principal's Tenant membership, even when it stays in the same Workspace.
  const inheritedTenant = inherited && (!user || user.userId === inherited.userId) ? inherited : null;
  const context: WorkspaceRequestContext = {
    workspaceId,
    userId: user ? user.userId : inherited?.userId ?? null,
    role: user ? user.role : inherited?.role ?? null,
    ...((user?.tenantId ?? inheritedTenant?.tenantId) ? { tenantId: user?.tenantId ?? inheritedTenant?.tenantId } : {}),
    ...((user?.tenantRole ?? inheritedTenant?.tenantRole) ? { tenantRole: user?.tenantRole ?? inheritedTenant?.tenantRole } : {}),
    ...((user?.scopeGenerationEpoch ?? inheritedTenant?.scopeGenerationEpoch) ? { scopeGenerationEpoch: user?.scopeGenerationEpoch ?? inheritedTenant?.scopeGenerationEpoch } : {}),
    ...((user?.actorType ?? inheritedTenant?.actorType) ? { actorType: user?.actorType ?? inheritedTenant?.actorType } : {})
  };
  return als.run(context, fn);
}

/**
 * Устанавливает контекст для ОСТАЛЬНОЙ части текущего запроса (als.enterWith): guardApi
 * синхронный, а обернуть им обработчик маршрута он не может — enterWith распространяет
 * контекст на все последующие await'ы того же запроса. Вызывается ДО первого await маршрута.
 */
export function enterWorkspaceContext(workspaceId: string, user?: { userId: string | null; role: WorkspaceRequestContext["role"]; tenantId?: string; tenantRole?: WorkspaceRequestContext["tenantRole"]; scopeGenerationEpoch?: number; actorType?: WorkspaceRequestContext["actorType"] }): void {
  als.enterWith({ workspaceId, userId: user?.userId ?? null, role: user?.role ?? null, ...(user?.tenantId ? { tenantId: user.tenantId } : {}), ...(user?.tenantRole ? { tenantRole: user.tenantRole } : {}), ...(user?.scopeGenerationEpoch ? { scopeGenerationEpoch: user.scopeGenerationEpoch } : {}), ...(user?.actorType ? { actorType: user.actorType } : {}) });
}

/** Update the same ALS store after an awaited authorization lookup. */
export function updateWorkspaceContext(patch: Partial<WorkspaceRequestContext>): void {
  const current = als.getStore();
  if (!current) throw new Error("Workspace request context was not initialized");
  Object.assign(current, patch);
}

/** Выполнить fn вне workspace-контекста (глобальные операции: реестр workspace, аудит). */
export function runWithoutWorkspace<T>(fn: () => T): T {
  return als.run(undefined as unknown as WorkspaceRequestContext, fn);
}
