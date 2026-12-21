import { runWithTenantWorkspace } from "@/lib/server/workspaces/context";

/**
 * Product-side policy contract for Tenant/Workspace membership.
 *
 * This module does not authenticate a user or query PostgreSQL. Its repository
 * must be implemented over the approved Transactional Core path and must invoke
 * the callback inside the SAME TX-2 transaction in which TAC is established and
 * the membership/control rows are checked. Returning a membership snapshot and
 * using it after the transaction closes would create a TOCTOU authorization gap.
 *
 * No route is wired to this module until that provider exists and is accepted.
 * The legacy Workspace registry and write-behind storage are not valid providers.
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

/** Joined TC-0102 identity, membership and control state. */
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
 * No default implementation is provided. Implementations must:
 * 1. establish TAC for the authenticated actor and requested Tenant/Workspace;
 * 2. use TC-0102 + RLS to verify user, both memberships, ownership and controls;
 * 3. run use(record) before the same approved TX-2 transaction is committed;
 * 4. reject/rollback on missing, inactive, ambiguous or mismatched membership.
 */
export interface TenantMembershipRepository {
  withVerifiedMembership<T>(
    input: TenantMembershipLookup,
    use: (record: TenantMembershipRecord | null) => Promise<T>
  ): Promise<T>;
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

function accessFromRecord(
  input: TenantMembershipLookup,
  record: TenantMembershipRecord | null
): VerifiedTenantWorkspaceAccess {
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
      record.workspaceMembershipStatus !== "active" ||
      !["tenant_admin", "manager", "viewer"].includes(record.tenantRole) ||
      !["admin", "manager", "viewer"].includes(record.workspaceRole)) {
    throw new TenantMembershipDeniedError();
  }

  const tenantRole: EffectiveTenantRole = record.tenantRole === "tenant_admin"
    ? "admin"
    : record.tenantRole;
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

/**
 * Run a SaaS operation only while the repository's verified TAC/TX-2 scope is
 * active. Invalid/missing membership denies; provider errors propagate. The
 * AsyncLocalStorage scope is installed only around the supplied operation.
 */
export async function withTenantWorkspaceAccess<T>(
  repository: TenantMembershipRepository,
  input: TenantMembershipLookup,
  operation: (access: VerifiedTenantWorkspaceAccess) => Promise<T>
): Promise<T> {
  if (!UUID_RE.test(input.tenantId) || !UUID_RE.test(input.workspaceId) || !UUID_RE.test(input.userId)) {
    throw new TenantMembershipDeniedError();
  }

  return repository.withVerifiedMembership(input, async (record) => {
    const access = accessFromRecord(input, record);
    return runWithTenantWorkspace(access, () => operation(access));
  });
}
