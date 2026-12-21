import { AsyncLocalStorage } from "node:async_hooks";

export const DEFAULT_WORKSPACE_ID = "default";
export const WORKSPACE_ID_RE = /^[A-Za-z0-9-]{1,64}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface WorkspaceRequestContext {
  workspaceId: string;
  tenantId: string | null;
  userId: string | null;
  role: "admin" | "manager" | "viewer" | null;
}

export interface TenantWorkspaceContextInput {
  tenantId: string;
  workspaceId: string;
  userId: string;
  role: NonNullable<WorkspaceRequestContext["role"]>;
}

const als = new AsyncLocalStorage<WorkspaceRequestContext>();

export class TenantContextRequiredError extends Error {
  constructor() {
    super("A verified Tenant/Workspace context is required (fail-closed)");
    this.name = "TenantContextRequiredError";
  }
}

function validateTenantWorkspaceContext(input: TenantWorkspaceContextInput): void {
  if (!UUID_RE.test(input.tenantId) || !UUID_RE.test(input.workspaceId) || !UUID_RE.test(input.userId)) {
    throw new TenantContextRequiredError();
  }
  if (!["admin", "manager", "viewer"].includes(input.role)) {
    throw new TenantContextRequiredError();
  }
}

/** Current request context; null outside a scoped request. */
export function workspaceContext(): WorkspaceRequestContext | null {
  return als.getStore() ?? null;
}

/** WorkspaceId; null means no context and legacy storage may select its default namespace. */
export function currentWorkspaceId(): string | null {
  return als.getStore()?.workspaceId ?? null;
}

/** Tenant-scoped context is mandatory for new SaaS-owned operations. */
export function requireTenantContext(): WorkspaceRequestContext & { tenantId: string; userId: string; role: NonNullable<WorkspaceRequestContext["role"]> } {
  const context = als.getStore();
  if (!context?.tenantId || !context.userId || !context.role || context.workspaceId === DEFAULT_WORKSPACE_ID) {
    throw new TenantContextRequiredError();
  }
  return context as WorkspaceRequestContext & { tenantId: string; userId: string; role: NonNullable<WorkspaceRequestContext["role"]> };
}

/**
 * Run a tenant-scoped operation after the caller has authenticated the principal and
 * verified BOTH tenant_memberships and workspace_memberships against the database.
 * This helper only carries that trusted result; it is not an authorization check.
 * Never pass tenant/workspace/user identifiers taken directly from request payloads.
 */
export function runWithTenantWorkspace<T>(input: TenantWorkspaceContextInput, fn: () => T): T {
  validateTenantWorkspaceContext(input);
  return als.run({ ...input }, fn);
}

/**
 * Install a verified tenant scope for the remainder of the current request.
 * Call only after server-side authentication and membership verification.
 */
export function enterTenantWorkspaceContext(input: TenantWorkspaceContextInput): void {
  validateTenantWorkspaceContext(input);
  als.enterWith({ ...input });
}

/** Legacy workspace scope. It deliberately carries no Tenant proof. */
export function runWithWorkspace<T>(
  workspaceId: string,
  fn: () => T,
  user?: { userId: string | null; role: WorkspaceRequestContext["role"] }
): T {
  return als.run({ workspaceId, tenantId: null, userId: user?.userId ?? null, role: user?.role ?? null }, fn);
}

/** Legacy request scope. It deliberately carries no Tenant proof. */
export function enterWorkspaceContext(
  workspaceId: string,
  user?: { userId: string | null; role: WorkspaceRequestContext["role"] }
): void {
  als.enterWith({ workspaceId, tenantId: null, userId: user?.userId ?? null, role: user?.role ?? null });
}

/** Run global registry/audit work outside any workspace or Tenant scope. */
export function runWithoutWorkspace<T>(fn: () => T): T {
  return als.run(undefined as unknown as WorkspaceRequestContext, fn);
}
