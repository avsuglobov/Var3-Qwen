import { sessionContextOf } from "../auth";
import { workspaceContext } from "../workspaces/context";
import { resolveRuntimeTenantRequestContext } from "../tenant-context-store";
import type { TenantRequestContext } from "../tenant-context";
import type { VerifiedTacContext } from "../tac/issuer";
import { getTransactionPool } from "./pool";
import { releaseTacClient } from "../tac/pool-hygiene";

export interface TransactionContext extends VerifiedTacContext {
  principal: "user";
  /** Source identity is carried only from the re-resolved W-3 authorization, never request data. */
  sourceTenantId?: string;
  sourceWorkspaceId?: string;
  sourceGenerationEpoch?: number;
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

/** Re-resolve a previously authorized W-3 Tenant context and resolve its explicit TC identity crosswalk. */
export async function resolveTransactionContextFromTenantAuthorization(authorized: TenantRequestContext): Promise<TransactionContext> {
  if (!authorized || !authorized.userId || !authorized.workspaceId || !authorized.tenantId) {
    throw new Error("A trusted W-3.1 Tenant authorization result is required");
  }
  const resolved = await resolveRuntimeTenantRequestContext(authorized.userId, authorized.workspaceId);
  if (!resolved || resolved.userId !== authorized.userId || resolved.workspaceId !== authorized.workspaceId ||
      resolved.tenantId !== authorized.tenantId || resolved.scopeGenerationEpoch !== authorized.scopeGenerationEpoch) {
    throw new Error("W-3.1 Tenant authorization changed or its scope generation is stale");
  }
  const pool = await getTransactionPool();
  const client = await pool.connect();
  try {
    const mapped = await client.query(
      "SELECT actor_id, tenant_id, workspace_id FROM app.fn_w3_tc_identity_resolve($1,$2,$3,$4)",
      [resolved.tenantId, resolved.workspaceId, resolved.scopeGenerationEpoch, resolved.userId]
    );
    const row = mapped.rows[0];
    if (!row) throw new Error("W-3 identity has no owner-approved active TC user/Tenant/Workspace mapping and memberships");
    const context: TransactionContext = {
      actorId: String(row.actor_id), tenantId: String(row.tenant_id), workspaceId: String(row.workspace_id),
      scope: "workspace", principal: "user",
      sourceTenantId: resolved.tenantId,
      sourceWorkspaceId: resolved.workspaceId,
      sourceGenerationEpoch: resolved.scopeGenerationEpoch
    };
    assertTransactionContext(context);
    return context;
  } finally {
    await releaseTacClient(client);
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
  return resolveTransactionContextFromTenantAuthorization(resolved);
}


/** Immutable descriptor loaded from trusted server configuration, never request data. */
export interface TrustedWorkerGrant {
  principalId: string;
  tenantId: string;
  workspaceId: string;
  principalType: "worker" | "webhook";
  tacKeyId: string;
  /** Present only when the grant was resolved from an approved W-3 crosswalk. */
  sourceTenantId?: string;
  sourceWorkspaceId?: string;
  sourceGenerationEpoch?: number;
}

export interface WorkerTransactionContext extends VerifiedTacContext {
  principal: "worker" | "webhook";
  tacKeyId: string;
  sourceTenantId: string;
  sourceWorkspaceId: string;
  sourceGenerationEpoch: number;
}

/** Build a worker TAC context from a provisioned grant; PostgreSQL revalidates it on every TX. */
export function workerTransactionContextFromTrustedGrant(grant: TrustedWorkerGrant): WorkerTransactionContext {
  if (!grant || (grant.principalType !== "worker" && grant.principalType !== "webhook")) {
    throw new Error("A provisioned worker or webhook grant is required");
  }
  const sourceTenantId = grant.sourceTenantId;
  const sourceWorkspaceId = grant.sourceWorkspaceId;
  const sourceGenerationEpoch = grant.sourceGenerationEpoch;
  if (typeof sourceTenantId !== "string" || !UUID_RE.test(sourceTenantId)) {
    throw new Error("Trusted service grant sourceTenantId must be a canonical UUID");
  }
  for (const [label, value] of [["principalId", grant.principalId], ["tenantId", grant.tenantId], ["workspaceId", grant.workspaceId]] as const) {
    if (typeof value !== "string" || !UUID_RE.test(value)) throw new Error("Trusted service grant " + label + " must be a canonical UUID");
  }
  if (typeof sourceWorkspaceId !== "string" || !/^[A-Za-z0-9-]{1,64}$/.test(sourceWorkspaceId) ||
      typeof sourceGenerationEpoch !== "number" || !Number.isSafeInteger(sourceGenerationEpoch) || sourceGenerationEpoch < 1) {
    throw new Error("Trusted service grant source Workspace generation is required");
  }
  const keyPattern = grant.principalType === "worker"
    ? /^tac-20[0-9]{4}-(dev|test|staging|production)-2[0-9]{3}$/
    : /^tac-20[0-9]{4}-(dev|test|staging|production)-3[0-9]{3}$/;
  if (typeof grant.tacKeyId !== "string" || !keyPattern.test(grant.tacKeyId)) {
    throw new Error("Trusted service grant tacKeyId is outside its reserved TAC key range");
  }
  return {
    actorId: grant.principalId,tenantId:grant.tenantId,workspaceId:grant.workspaceId,
    scope:"workspace",principal:grant.principalType,tacKeyId:grant.tacKeyId,
    sourceTenantId,sourceWorkspaceId,
    sourceGenerationEpoch
  };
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


interface WorkerGrantDescriptor {
  sourceTenantId: string;
  sourceWorkspaceId: string;
  principalId: string;
  principalType: "worker" | "webhook";
  tacKeyId: string;
}

/** Parse deployment-injected per-Workspace grant descriptors; contains no TAC secrets. */
function workerGrantDescriptors(): WorkerGrantDescriptor[] {
  const raw = process.env.AIWS_WORKER_GRANTS_JSON;
  if (!raw) throw new Error("AIWS_WORKER_GRANTS_JSON is not configured");
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error("AIWS_WORKER_GRANTS_JSON is invalid JSON"); }
  if (!parsed || typeof parsed !== "object" || (parsed as { version?: unknown }).version !== 1 ||
      !Array.isArray((parsed as { grants?: unknown }).grants)) {
    throw new Error("AIWS_WORKER_GRANTS_JSON must use version 1 and a grants array");
  }
  const grants = (parsed as { grants: unknown[] }).grants.map((item, index): WorkerGrantDescriptor => {
    if (!item || typeof item !== "object") throw new Error("Invalid worker grant descriptor " + index);
    const row = item as Record<string, unknown>;
    const principalType = row.principalType;
    if (principalType !== "worker" && principalType !== "webhook") throw new Error("Invalid worker principal type");
    const sourceTenantId = String(row.sourceTenantId ?? "");
    const sourceWorkspaceId = String(row.sourceWorkspaceId ?? "");
    const principalId = String(row.principalId ?? "");
    const tacKeyId = String(row.tacKeyId ?? "");
    if (![sourceTenantId, principalId].every((value) => UUID_RE.test(value)) ||
        !/^[A-Za-z0-9-]{1,64}$/.test(sourceWorkspaceId) ||
        ["default", "default-workspace"].includes(sourceWorkspaceId.trim().toLowerCase())) {
      throw new Error("Invalid source scope or principal UUID in worker grant descriptor");
    }
    const keyPattern = principalType === "worker"
      ? /^tac-20[0-9]{4}-(dev|test|staging|production)-2[0-9]{3}$/
      : /^tac-20[0-9]{4}-(dev|test|staging|production)-3[0-9]{3}$/;
    if (!keyPattern.test(tacKeyId)) throw new Error("Worker grant uses the wrong dedicated TAC key namespace");
    return { sourceTenantId, sourceWorkspaceId, principalId, principalType, tacKeyId };
  });
  const seen = new Set<string>();
  for (const grant of grants) {
    const key = grant.sourceTenantId + ":" + grant.sourceWorkspaceId + ":" + grant.principalType;
    if (seen.has(key)) throw new Error("Duplicate per-Workspace worker grant descriptor");
    seen.add(key);
  }
  return grants;
}

/**
 * Resolve a service grant for one currently-authorized W-3 Workspace. The
 * target TC Tenant/Workspace UUIDs come only from the approved DB crosswalk;
 * deployment configuration supplies only principal UUID/type and TAC key ID.
 */
export async function trustedWorkerGrantForW3Workspace(
  sourceTenantId: string,
  sourceWorkspaceId: string,
  sourceGenerationEpoch: number,
  principalType: "worker" | "webhook"
): Promise<TrustedWorkerGrant> {
  if (!UUID_RE.test(sourceTenantId) || !/^[A-Za-z0-9-]{1,64}$/.test(sourceWorkspaceId) || sourceWorkspaceId === "default" ||
      !Number.isSafeInteger(sourceGenerationEpoch) || sourceGenerationEpoch < 1) {
    throw new Error("A current approved W-3 Tenant/Workspace scope is required");
  }
  const descriptor = workerGrantDescriptors().find((grant) =>
    grant.sourceTenantId === sourceTenantId &&
    grant.sourceWorkspaceId === sourceWorkspaceId &&
    grant.principalType === principalType
  );
  if (!descriptor) throw new Error("No dedicated " + principalType + " grant is configured for this W-3 Workspace");

  const pool = await getTransactionPool();
  const client = await pool.connect();
  try {
    const mapped = await client.query(
      "SELECT tenant_id, workspace_id FROM app.fn_w3_tc_workspace_resolve($1,$2,$3)",
      [sourceTenantId, sourceWorkspaceId, sourceGenerationEpoch]
    );
    const row = mapped.rows[0];
    if (!row) throw new Error("W-3 Workspace has no approved active TC identity mapping");
    const grant: TrustedWorkerGrant = {
      principalId: descriptor.principalId,
      tenantId: String(row.tenant_id),
      workspaceId: String(row.workspace_id),
      principalType: descriptor.principalType,
      tacKeyId: descriptor.tacKeyId,
      sourceTenantId,
      sourceWorkspaceId,
      sourceGenerationEpoch
    };
    workerTransactionContextFromTrustedGrant(grant);
    return grant;
  } finally {
    await releaseTacClient(client);
  }
}
