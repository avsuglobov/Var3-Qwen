import { createHash } from "node:crypto";
import { issueTacAssertion, issueWorkerTacAssertion, type VerifiedTacContext } from "../tac/issuer";
import { releaseTacClient } from "../tac/pool-hygiene";
import { TransactionManagerError, classifyPostgresError } from "./errors";
import type { WorkerTransactionContext } from "./context";

export interface TxQueryResult { rows: Record<string, unknown>[]; rowCount: number | null }
export interface TxClient {
  query(sql: string, values?: unknown[]): Promise<TxQueryResult>;
  release(error?: Error): void;
}
export interface TxPool { connect(): Promise<TxClient> }
export interface TxAuditEvent {
  action: string; entityType?: string; entityId?: string; payload?: Record<string, unknown>;
}
export interface TxOutboxEvent { eventType: string; payload: Record<string, unknown> }
export interface TxHandle {
  client: TxClient;
  operationId: string;
  audit(event: TxAuditEvent): Promise<void>;
  outbox(event: TxOutboxEvent): Promise<void>;
}
export interface CommandSpec<P, R> {
  namespace: string;
  context: VerifiedTacContext;
  keyId: string;
  payload: P;
  idempotencyKey: string;
  expectedTenantGeneration?: number;
  expectedWorkspaceGeneration?: number;
  execute(tx: TxHandle): Promise<R>;
}
export type CommandResult<R> =
  | { kind: "committed"; operationId: string; result: R }
  | { kind: "replay"; operationId: string; result: R }
  | { kind: "conflict"; operationId?: string }
  | { kind: "busy"; operationId: string };

function stable(value: unknown): string {
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Command payload contains a non-finite number");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    return "{" + Object.keys(record).sort().map((key) => JSON.stringify(key) + ":" + stable(record[key])).join(",") + "}";
  }
  throw new Error("Command payload is not canonical JSON");
}
function hashPayload(payload: unknown): Buffer {
  return createHash("sha256").update(stable(payload), "utf8").digest();
}
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validateIdentity(namespace: string, key: string): void {
  if (!/^[a-z][a-z0-9._-]{1,127}$/.test(namespace)) throw new Error("Invalid command namespace");
  if (!/^[A-Za-z0-9._:-]{1,160}$/.test(key)) throw new Error("Invalid Idempotency-Key");
}
async function rollback(client: TxClient): Promise<void> {
  try { await client.query("ROLLBACK"); } catch { /* preserve original failure */ }
}

/** Establish TAC, pin principal class, and lock service grants against revocation. */
async function establishCommandPrincipal(client: TxClient, context: VerifiedTacContext, keyId: string): Promise<void> {
  const assertion = context.principal === "worker" || context.principal === "webhook"
    ? issueWorkerTacAssertion(context, keyId)
    : issueTacAssertion(context, keyId);
  await client.query(
    "SELECT app.fn_actor_establish($1, $2, $3, $4, $5, $6, $7, $8)",
    [assertion.keyId, assertion.nonce, assertion.until, assertion.actorId, assertion.tenantId,
     assertion.workspaceId, assertion.scope, assertion.signature]
  );
  const expected = context.principal ?? "user";
  const resolved = await client.query("SELECT app.fn_session_actor_type() AS actor_type");
  if (resolved.rows[0]?.actor_type !== expected) {
    throw new TransactionManagerError("TAC principal type does not match the provisioned database identity", "security", 403);
  }
  if (expected === "worker" || expected === "webhook") {
    await client.query("SELECT app.fn_worker_assert_active($1, $2, $3)",
      [context.actorId, context.tenantId, context.workspaceId]);
  }
}

/**
 * Executes the approved TX-1/TX-2 protocol against an explicitly supplied application pool.
 * Caller must provide a server-verified Tenant context; no request payload fields are used
 * to derive actor, tenant, or workspace identity.
 */
export async function executeCommand<P, R>(pool: TxPool, spec: CommandSpec<P, R>): Promise<CommandResult<R>> {
  validateIdentity(spec.namespace, spec.idempotencyKey);
  const { tenantId, workspaceId, actorId } = spec.context;
  if (workspaceId === null || spec.context.scope !== "workspace") {
    throw new TransactionManagerError("Workspace-scoped commands require a Workspace TAC context", "security", 403);
  }
  const requestHash = hashPayload(spec.payload);
  const register = await pool.connect();
  let operationId = "";
  try {
    await register.query("BEGIN");
    await register.query("SET LOCAL statement_timeout = '1s'");
    // TX-1 is also RLS-protected, so establish a fresh single-use TAC assertion.
    await establishCommandPrincipal(register, spec.context, spec.keyId);
    const inserted = await register.query(
      `INSERT INTO app.operations
         (tenant_id, workspace_id, command_namespace, idempotency_key, request_hash)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (tenant_id, command_namespace, idempotency_key) WHERE tenant_id IS NOT NULL
       DO NOTHING RETURNING operation_id, status`,
      [tenantId, workspaceId, spec.namespace, spec.idempotencyKey, requestHash]
    );
    let row = inserted.rows[0];
    if (!row) {
      const existing = await register.query(
        `SELECT operation_id, request_hash, status, attempt_count
           FROM app.operations
          WHERE tenant_id = $1 AND command_namespace = $2 AND idempotency_key = $3
          FOR UPDATE`,
        [tenantId, spec.namespace, spec.idempotencyKey]
      );
      row = existing.rows[0];
      if (!row) throw new TransactionManagerError("Idempotency registration could not be resolved", "unavailable", 503);
      operationId = String(row.operation_id);
      if (!Buffer.from(row.request_hash as Buffer).equals(requestHash)) {
        await register.query("COMMIT");
        return { kind: "conflict", operationId };
      }
      if (row.status === "committed") {
        const receipt = await register.query(
          "SELECT result_payload FROM app.operation_receipts WHERE operation_id = $1",
          [operationId]
        );
        await register.query("COMMIT");
        if (!receipt.rows.length) throw new TransactionManagerError("Committed operation has no receipt", "unavailable", 503);
        return { kind: "replay", operationId, result: receipt.rows[0].result_payload as R };
      }
      if (row.status === "executing" || Number(row.attempt_count) >= 10) {
        await register.query("COMMIT");
        return { kind: "busy", operationId };
      }
      if (row.status === "failed" || row.status === "expired") {
        await register.query(
          "UPDATE app.operations SET status = 'registered', resolved_at = NULL WHERE operation_id = $1",
          [operationId]
        );
      }
    } else {
      operationId = String(row.operation_id);
    }
    await register.query("COMMIT");
  } catch (error) {
    await rollback(register);
    const kind = classifyPostgresError(error);
    throw new TransactionManagerError("Transaction registration failed", kind, kind === "security" ? 403 : kind === "conflict" ? 409 : 503, (error as {code?:string})?.code);
  } finally {
    await releaseTacClient(register);
  }

  const client = await pool.connect();
  let commitAttempted = false;
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout = '5s'");
    await client.query("SET LOCAL lock_timeout = '2s'");
    await establishCommandPrincipal(client, spec.context, spec.keyId);
    const tenantFence = await client.query(
      "SELECT generation, status FROM app.tenant_control WHERE tenant_id = $1 FOR SHARE",
      [tenantId]
    );
    if (!tenantFence.rows.length || tenantFence.rows[0].status !== "active" ||
        (spec.expectedTenantGeneration !== undefined && Number(tenantFence.rows[0].generation) !== spec.expectedTenantGeneration)) {
      throw new TransactionManagerError("Tenant is not active or its fencing generation changed", "conflict", 409);
    }
    const workspaceFence = await client.query(
      "SELECT generation, status FROM app.workspace_control WHERE workspace_id = $1 AND tenant_id = $2 FOR SHARE",
      [workspaceId, tenantId]
    );
    if (!workspaceFence.rows.length || workspaceFence.rows[0].status !== "active" ||
        (spec.expectedWorkspaceGeneration !== undefined && Number(workspaceFence.rows[0].generation) !== spec.expectedWorkspaceGeneration)) {
      throw new TransactionManagerError("Workspace is not active or its fencing generation changed", "conflict", 409);
    }
    const claim = await client.query(
      `UPDATE app.operations
          SET status = 'executing', last_attempt_at = now(), attempt_count = attempt_count + 1
        WHERE operation_id = $1 AND status = 'registered'
        RETURNING operation_id`,
      [operationId]
    );
    if (!claim.rows.length) throw new TransactionManagerError("Operation is already being processed", "busy", 409);

    const tx: TxHandle = {
      client,
      operationId,
      audit: async (event) => {
        if (event.entityId !== undefined && !UUID_RE.test(event.entityId)) {
          throw new Error("Audit entityId must be a UUID for app.audit_events.entity_id");
        }
        if (!event.action || event.action.length > 128) {
          throw new Error("Audit action must contain 1..128 characters");
        }
        await client.query(
          `INSERT INTO app.audit_events
             (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
           VALUES ($1, $2, app.fn_session_actor_type(), $3, $4, $5, $6, $7::jsonb)`,
          [tenantId, workspaceId, actorId, event.action, event.entityType ?? null,
           event.entityId ?? null, JSON.stringify(event.payload ?? {})]
        );
      },
      outbox: async (event) => {
        await client.query(
          `INSERT INTO app.transactional_outbox
             (tenant_id, workspace_id, event_type, payload, created_in_operation)
           VALUES ($1, $2, $3, $4::jsonb, $5)`,
          [tenantId, workspaceId, event.eventType, JSON.stringify(event.payload), operationId]
        );
      }
    };
    const result = await spec.execute(tx);
    const json = JSON.stringify(result);
    if (json === undefined) throw new Error("Command result must be JSON-serializable");
    await client.query(
      `INSERT INTO app.operation_receipts
         (operation_id, tenant_id, workspace_id, command_namespace, idempotency_key,
          request_hash, result_code, result_payload, committed_xid)
       VALUES ($1, $2, $3, $4, $5, $6, 'ok', $7::jsonb, pg_current_xact_id())`,
      [operationId, tenantId, workspaceId, spec.namespace, spec.idempotencyKey, requestHash, json]
    );
    await client.query(
      "UPDATE app.operations SET status = 'committed', committed_at = now() WHERE operation_id = $1",
      [operationId]
    );
    commitAttempted = true;
    await client.query("COMMIT");
    return { kind: "committed", operationId, result };
  } catch (error) {
    await rollback(client);
    if (error instanceof TransactionManagerError) throw error;
    const kind = commitAttempted ? "unknown_outcome" : classifyPostgresError(error);
    throw new TransactionManagerError(
      kind === "unknown_outcome" ? "Commit outcome is unknown; retry with the same Idempotency-Key" : "Transaction execution failed",
      kind, kind === "conflict" || kind === "busy" ? 409 : kind === "security" ? 403 : 503,
      (error as {code?:string})?.code,
      error instanceof Error ? error.message : String(error)
    );
  } finally {
    await releaseTacClient(client);
  }
}


/**
 * Executes a read-only transaction under the same signed TAC and service-principal
 * revocation fence as TX2. No idempotency, domain writes, audit or Outbox side effects.
 */
export async function executeReadTransaction<R>(
  pool: TxPool,
  context: WorkerTransactionContext,
  keyId: string,
  read: (client: TxClient) => Promise<R>
): Promise<R> {
  if (!context || context.scope !== "workspace" || !context.actorId ||
      !context.tenantId || !context.workspaceId ||
      !UUID_RE.test(context.actorId) || !UUID_RE.test(context.tenantId) ||
      !UUID_RE.test(context.workspaceId) ||
      (context.principal !== "worker" && context.principal !== "webhook")) {
    throw new TransactionManagerError("Workspace-scoped service TAC is required for a TC read", "security", 403);
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN READ ONLY");
    await establishCommandPrincipal(client,context,keyId);
    const result = await read(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await rollback(client);
    if (error instanceof TransactionManagerError) throw error;
    const kind = classifyPostgresError(error);
    throw new TransactionManagerError(
      "Transaction Core read failed",
      kind,
      kind === "security" ? 403 : 503,
      (error as {code?:string})?.code,
      error instanceof Error ? error.message : String(error)
    );
  } finally {
    await releaseTacClient(client);
  }
}
