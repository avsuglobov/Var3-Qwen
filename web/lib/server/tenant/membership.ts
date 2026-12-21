/**
 * Product-side policy contract for resolving Tenant/Workspace membership.
 *
 * IMPORTANT:
 * - This module does not authenticate a user or query PostgreSQL.
 * - A production repository must read the TC-0102 identity/membership and
 *   tenant/workspace control rows through the approved Transactional Core path.
 * - It must be bound to the approved TAC + Transaction Manager transaction;
 *   a preflight SELECT through the legacy write-behind store is not proof.
 * - No route is wired to this module until that provider exists and is accepted.
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type TenantMembershipRole = "tenant_admin" | "manager" | "viewer";
export type WorkspaceMembershipRole = "admin" | "manager" | "viewer";
export type EffectiveTenantRole = "admin" | "manager" | "viewer";

export interface TenantMembershipLookup {
  tenantId: string;
  workspaceId: string;
  userId: string;
}

/**
 * One joined membership snapshot from TC-0102.
 * The repository must join users, tenants, tenant_memberships, workspaces,
 * workspace_memberships, tenant_control and workspace_control in one
 * transactionally consistent read.
 */
export interface TenantMembershipRecord extends TenantMembershipLookup {
  userStatus: "active" | "disabled";
  tenantStatus: "active" | "suspended" | "closed";
  tenantControlStatus: "active" | "degraded" | "unknown" | "quarantined" | "recovering";
  tenantMembershipStatus: "invited" | "active" | "suspended";
  tenantRole: TenantMembershipRole;
  workspaceStatus: "active" | "archived";
  workspaceControlStatus: "active" | "degraded" | "unknown" | "quarantined" | "recovering";
  workspaceMembershipStatus: "invited" | "active" | "suspended";
  workspaceRole: WorkspaceMembershipRole;
}

/**
 * Adapter boundary only. There is deliberately no default implementation:
 * legacy workspace registry/storage is not a valid implementation.
 */
export interface TenantMembershipRepository {
  findMembership(input: TenantMembershipLookup): Promise<TenantMembershipRecord | null>;
}

export interface VerifiedTenantWorkspaceAccess extends TenantMembershipLookup {
  role: EffectiveTenantRole;
  tenantRole: TenantMembershipRole;
  workspaceRole: WorkspaceMembershipRole;
}

export class TenantMembershipDeniedError extends Error {
  constructor() {
    super("Active Tenant and Workspace membership is required (fail-closed)");
    this.name = "TenantMembershipDeniedError";
  }
}

const roleRank: Record<EffectiveTenantRole, number> = {
  viewer: 0,
  manager: 1,
  admin: 2
};

function normalizeTenantRole(role: TenantMembershipRole): EffectiveTenantRole {
  return role === "tenant_admin" ? "admin" : role;
}

/**
 * Resolve the least-privileged role granted by BOTH membership layers.
 * Database/provider errors intentionally propagate; callers must fail the
 * request rather than fall back to a legacy/default Workspace.
 */
export async function resolveTenantWorkspaceAccess(
  repository: TenantMembershipRepository,
  input: TenantMembershipLookup
): Promise<VerifiedTenantWorkspaceAccess> {
  if (!UUID_RE.test(input.tenantId) || !UUID_RE.test(input.workspaceId) || !UUID_RE.test(input.userId)) {
    throw new TenantMembershipDeniedError();
  }

  const record = await repository.findMembership(input);
  if (!record ||
      record.tenantId !== input.tenantId ||
      record.workspaceId !== input.workspaceId ||
      record.userId !== input.userId ||
      record.userStatus !== "active" ||
      record.tenantStatus !== "active" ||
      record.tenantControlStatus !== "active" ||
      record.tenantMembershipStatus !== "active" ||
      record.workspaceStatus !== "active" ||
      record.workspaceControlStatus !== "active" ||
      record.workspaceMembershipStatus !== "active") {
    throw new TenantMembershipDeniedError();
  }

  if (!["tenant_admin", "manager", "viewer"].includes(record.tenantRole) ||
      !["admin", "manager", "viewer"].includes(record.workspaceRole)) {
    throw new TenantMembershipDeniedError();
  }

  const tenantRole = normalizeTenantRole(record.tenantRole);
  const workspaceRole = record.workspaceRole;
  const role = roleRank[tenantRole] <= roleRank[workspaceRole] ? tenantRole : workspaceRole;

  return Object.freeze({
    tenantId: record.tenantId,
    workspaceId: record.workspaceId,
    userId: record.userId,
    role,
    tenantRole: record.tenantRole,
    workspaceRole
  });
}
