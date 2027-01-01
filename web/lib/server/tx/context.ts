import { sessionContextOf } from "../auth";
import { workspaceContext } from "../workspaces/context";
import { resolveRuntimeTenantRequestContext } from "../tenant-context-store";
import type { TenantRequestContext } from "../tenant-context";
import type { VerifiedTacContext } from "../tac/issuer";
import { getTransactionPool } from "./pool";
import { releaseTacClient } from "../tac/pool-hygiene";

export interface TransactionContext extends VerifiedTacContext {
  principal: "user";
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Convert only a successful W-3.1 durable authorization result into a TC identity.
 * Legacy text identifiers that are not UUIDs are rejected; they require an
 * explicit approved TC mapping and are never guessed or coerced.
 */
export function transactionContextFromTenantAuthorization(
  context: TenantRequestContext
): TransactionContext {
  if (
    !context ||
    context.tenantRole !== "tenant_admin" && context.tenantRole !== "member" ||
    !["admin", "manager", "viewer"].includes(context.workspaceRole)
  ) {
    throw new Error("A successful W-3.1 Tenant and Workspace authorization result is required");
  }
  for (const [label, value] of [
    ["actorId", context.userId],
    ["tenantId", context.tenantId],
    ["workspaceId", context.workspaceId]
  ] as const) {
    if (typeof value !== "string" || !UUID_RE.test(value)) {
      throw new Error(`W-3.1 ${label} is not a TC UUID; an owner-approved identity mapping is required`);
    }
  }
  return {
    actorId: context.userId,
    tenantId: context.tenantId,
    workspaceId: context.workspaceId,
    scope: "workspace",
    principal: "user"
  };
}

export function assertTransactionContext(context: TransactionContext): void {
  if (!context.actorId || !context.tenantId || !context.workspaceId) {
    throw new Error("Complete Tenant and Workspace context is required");
  }
  if (context.scope !== "workspace") {
    throw new Error("Business commands require Workspace scope");
  }
  if (![context.actorId, context.tenantId, context.workspaceId].every((value) => UUID_RE.test(value))) {
    throw new Error("Transaction identity must use canonical UUID-compatible identifiers");
  }
}

/**
 * Resolve TC identity only after the existing W-3 guard has established the
 * AsyncLocalStorage context. Re-resolve durable membership to close the gap
 * between route authorization and command execution; request body is ignored.
 */
export async function resolveTransactionContextFromRequest(req: Request): Promise<TransactionContext> {
  const session = sessionContextOf(req);
  const active = workspaceContext();
  if (!session || !active || !active.workspaceId ||
      active.userId !== session.user.id ||
      active.workspaceId !== session.workspaceId ||
      !active.tenantId) {
    throw new Error("W-3.1 authenticated Tenant request context is required before Transaction Manager execution");
  }
  const resolved = await resolveRuntimeTenantRequestContext(session.user.id, active.workspaceId);
  if (!resolved || resolved.tenantId !== active.tenantId || resolved.userId !== session.user.id) {
    throw new Error("W-3.1 Tenant authorization changed or is no longer valid");
  }
  const pool = await getTransactionPool();
  const client = await pool.connect();
  try {
    const mapped = await client.query(
      "SELECT actor_id, tenant_id, workspace_id FROM app.fn_w3_tc_identity_resolve($1,$2,$3,$4)",
      [resolved.tenantId, resolved.workspaceId, resolved.scopeGenerationEpoch, resolved.userId]
    );
    const row = mapped.rows[0];
    if (!row) {
      throw new Error("W-3 identity has no owner-approved active TC user/Tenant/Workspace mapping and memberships");
    }
    const context: TransactionContext = {
      actorId: String(row.actor_id),
      tenantId: String(row.tenant_id),
      workspaceId: String(row.workspace_id),
      scope: "workspace",
      principal: "user"
    };
    assertTransactionContext(context);
    return context;
  } finally {
    await releaseTacClient(client);
  }
}


/** Immutable descriptor loaded from trusted server configuration, never request data. */
export interface TrustedWorkerGrant {
  principalId: string;
  tenantId: string;
  workspaceId: string;
  principalType: "worker" | "webhook";
  tacKeyId: string;
}

export interface WorkerTransactionContext extends VerifiedTacContext {
  principal: "worker" | "webhook";
  tacKeyId: string;
}

/** Build a worker TAC context from a provisioned grant; PostgreSQL revalidates it on every TX. */
export function workerTransactionContextFromTrustedGrant(grant: TrustedWorkerGrant): WorkerTransactionContext {
  if (!grant || (grant.principalType !== "worker" && grant.principalType !== "webhook")) {
    throw new Error("A provisioned worker or webhook grant is required");
  }
  for (const [label, value] of [["principalId", grant.principalId], ["tenantId", grant.tenantId], ["workspaceId", grant.workspaceId]] as const) {
    if (typeof value !== "string" || !UUID_RE.test(value)) throw new Error("Trusted service grant " + label + " must be a canonical UUID");
  }
  if (typeof grant.tacKeyId !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(grant.tacKeyId)) throw new Error("Trusted service grant tacKeyId is invalid");
  return { actorId: grant.principalId, tenantId: grant.tenantId, workspaceId: grant.workspaceId, scope: "workspace", principal: grant.principalType, tacKeyId: grant.tacKeyId };
}

/** Read one immutable grant injected by the deployment secret/configuration manager. */
export function trustedWorkerGrantFromEnvironment(): TrustedWorkerGrant {
  const principalType = process.env.AIWS_WORKER_PRINCIPAL_TYPE;
  if (principalType !== "worker" && principalType !== "webhook") {
    throw new Error("AIWS_WORKER_PRINCIPAL_TYPE must be worker or webhook");
  }
  const grant: TrustedWorkerGrant = {
    principalId: process.env.AIWS_WORKER_PRINCIPAL_ID ?? "",
    tenantId: process.env.AIWS_WORKER_TENANT_ID ?? "",
    workspaceId: process.env.AIWS_WORKER_WORKSPACE_ID ?? "",
    principalType,
    tacKeyId: process.env.AIWS_WORKER_TAC_KEY_ID ?? ""
  };
  workerTransactionContextFromTrustedGrant(grant);
  return grant;
}
