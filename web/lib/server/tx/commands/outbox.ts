import type { CommandSpec, TxHandle } from "../tm";
import type { WorkerTransactionContext } from "../context";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface OutboxDeliveryClaim {
  id: string;
  eventType: string;
  payload: Record<string, unknown>;
  claimToken: string;
  attempts: number;
  maxAttempts: number;
}

function validate(context: WorkerTransactionContext, workerId: string, batchSize: number): void {
  if (context.principal !== "worker" || context.scope !== "workspace" ||
      [context.actorId, context.tenantId, context.workspaceId].some(v => typeof v !== "string" || !UUID_RE.test(v))) {
    throw new Error("Outbox claims require a trusted Workspace worker TAC");
  }
  if (!workerId.trim() || workerId.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(workerId)) {
    throw new Error("Invalid outbox worker identity");
  }
  if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 100) {
    throw new Error("Outbox claim batch must be between 1 and 100");
  }
}

/**
 * Claims only committed Communications delivery intents in the worker's own
 * Tenant/Workspace. The command commits the lease before any provider I/O.
 * It deliberately does not send messages or resolve provider credentials.
 */
export function claimCommunicationsOutboxCommand(
  context: WorkerTransactionContext,
  keyId: string,
  idempotencyKey: string,
  workerId: string,
  batchSize = 10
): CommandSpec<{ workerId: string; batchSize: number }, { claims: OutboxDeliveryClaim[] }> {
  validate(context, workerId, batchSize);
  const payload = { workerId, batchSize };
  return {
    namespace: "communications.outbox.claim",
    context,
    keyId,
    idempotencyKey,
    payload,
    execute: async (tx: TxHandle) => {
      // Expired leases are reclaimable; the old worker is fenced by a new token.
      // Exhausted rows move to dead before selecting the next batch.
      await tx.client.query(
        `UPDATE app.transactional_outbox
            SET status='dead', claim_token=NULL, lease_until=NULL,
                locked_by=NULL, last_error=COALESCE(last_error,'maximum delivery attempts reached')
          WHERE tenant_id=$1 AND workspace_id=$2
            AND event_type='communications.message.delivery.requested'
            AND status IN ('pending','failed','delivering')
            AND attempts >= max_attempts
            AND (status <> 'delivering' OR lease_until < now())`,
        [context.tenantId, context.workspaceId]
      );
      const result = await tx.client.query(
        `WITH picked AS (
           SELECT id
             FROM app.transactional_outbox
            WHERE tenant_id=$1 AND workspace_id=$2
              AND event_type='communications.message.delivery.requested'
              AND attempts < max_attempts
              AND next_attempt_at <= now()
              AND (
                status IN ('pending','failed')
                OR (status='delivering' AND lease_until < now())
              )
            ORDER BY created_at, id
            FOR UPDATE SKIP LOCKED
            LIMIT $4
         )
         UPDATE app.transactional_outbox AS item
            SET status='delivering', locked_by=$3,
                claim_token=gen_random_uuid(),
                lease_until=now() + interval '30 seconds',
                attempts=item.attempts+1
           FROM picked
          WHERE item.id=picked.id
         RETURNING item.id,item.event_type,item.payload,item.claim_token,
                   item.attempts,item.max_attempts`,
        [context.tenantId, context.workspaceId, workerId, batchSize]
      );
      return {
        claims: result.rows.map(row => ({
          id: String(row.id),
          eventType: String(row.event_type),
          payload: row.payload as Record<string, unknown>,
          claimToken: String(row.claim_token),
          attempts: Number(row.attempts),
          maxAttempts: Number(row.max_attempts)
        }))
      };
    }
  };
}


/** Acknowledge a provider delivery only while the worker still owns its lease token. */
export function acknowledgeCommunicationsOutboxCommand(
  context: WorkerTransactionContext,
  keyId: string,
  idempotencyKey: string,
  eventId: string,
  claimToken: string
): CommandSpec<{ eventId: string; claimToken: string }, { delivered: true }> {
  validate(context, "ack-worker", 1);
  if (!UUID_RE.test(eventId) || !UUID_RE.test(claimToken)) {
    throw new Error("Outbox event and claim token must be UUIDs");
  }
  const payload = { eventId, claimToken };
  return {
    namespace: "communications.outbox.ack",
    context,
    keyId,
    idempotencyKey,
    payload,
    execute: async (tx: TxHandle) => {
      const result = await tx.client.query(
        `UPDATE app.transactional_outbox
            SET status='delivered', delivered_at=now(), claim_token=NULL,
                lease_until=NULL, locked_by=NULL, last_error=NULL
          WHERE id=$1 AND tenant_id=$2 AND workspace_id=$3
            AND event_type='communications.message.delivery.requested'
            AND status='delivering' AND claim_token=$4
          RETURNING id`,
        [eventId, context.tenantId, context.workspaceId, claimToken]
      );
      if (!result.rows.length) throw new Error("Outbox lease was lost or superseded; stale acknowledgement rejected");
      await tx.audit({
        action: "communications.outbox.delivered",
        entityType: "outbox_event",
        entityId: eventId,
        payload: {}
      });
      return { delivered: true };
    }
  };
}

/** Persist a bounded failure code and schedule exponential retry or dead-letter. */
export function failCommunicationsOutboxCommand(
  context: WorkerTransactionContext,
  keyId: string,
  idempotencyKey: string,
  eventId: string,
  claimToken: string,
  errorCode: string
): CommandSpec<{ eventId: string; claimToken: string; errorCode: string }, { status: "failed" | "dead" }> {
  validate(context, "ack-worker", 1);
  if (!UUID_RE.test(eventId) || !UUID_RE.test(claimToken)) {
    throw new Error("Outbox event and claim token must be UUIDs");
  }
  if (!/^[A-Z0-9_]{1,64}$/.test(errorCode)) {
    throw new Error("Outbox error code must be a bounded non-secret identifier");
  }
  const payload = { eventId, claimToken, errorCode };
  return {
    namespace: "communications.outbox.fail",
    context,
    keyId,
    idempotencyKey,
    payload,
    execute: async (tx: TxHandle) => {
      const result = await tx.client.query(
        `UPDATE app.transactional_outbox
            SET status=CASE WHEN attempts >= max_attempts THEN 'dead' ELSE 'failed' END,
                next_attempt_at=CASE
                  WHEN attempts >= max_attempts THEN next_attempt_at
                  ELSE now() + make_interval(secs => LEAST(900, 5 * power(2, LEAST(attempts - 1, 8)))::integer)
                END,
                claim_token=NULL, lease_until=NULL, locked_by=NULL, last_error=$5
          WHERE id=$1 AND tenant_id=$2 AND workspace_id=$3
            AND event_type='communications.message.delivery.requested'
            AND status='delivering' AND claim_token=$4
          RETURNING status`,
        [eventId, context.tenantId, context.workspaceId, claimToken, errorCode]
      );
      if (!result.rows.length) throw new Error("Outbox lease was lost or superseded; stale failure rejected");
      const status = String(result.rows[0].status) as "failed" | "dead";
      await tx.audit({
        action: status === "dead" ? "communications.outbox.dead" : "communications.outbox.retry",
        entityType: "outbox_event",
        entityId: eventId,
        payload: { errorCode, status }
      });
      return { status };
    }
  };
}
