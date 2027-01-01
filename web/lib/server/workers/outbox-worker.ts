import { issueTacAssertion, type VerifiedTacContext } from "../tac/issuer";
import { releaseTacClient } from "../tac/pool-hygiene";
import type { TxClient, TxPool } from "../tx/tm";

export interface OutboxDelivery {
  id: string;
  eventType: string;
  payload: Record<string, unknown>;
  /** Stable receiver-side idempotency key. */
  idempotencyKey: string;
}

export type OutboxDeliveryHandler = (event: OutboxDelivery) => Promise<void>;

export interface OutboxWorkerOptions {
  pool: TxPool;
  context: VerifiedTacContext;
  keyId: string;
  workerId: string;
  limit?: number;
  leaseSeconds?: number;
  deliver: OutboxDeliveryHandler;
}

export interface OutboxWorkerResult {
  claimed: number;
  delivered: number;
  failed: number;
  dead: number;
  stale: number;
}

interface ClaimedRow {
  id: string;
  event_type: string;
  payload: Record<string, unknown>;
  claim_token: string;
}

function validateOptions(options: OutboxWorkerOptions): Required<Pick<OutboxWorkerOptions, "limit" | "leaseSeconds">> {
  if (!options.workerId || options.workerId.length > 128) throw new Error("Invalid outbox worker id");
  if (options.context.scope !== "tenant" || options.context.workspaceId !== null) {
    throw new Error("Outbox worker requires a Tenant-scope TAC with no Workspace");
  }
  if (!options.context.actorId || !options.context.tenantId || !options.keyId) {
    throw new Error("Outbox worker identity is incomplete");
  }
  const limit = options.limit ?? 25;
  const leaseSeconds = options.leaseSeconds ?? 30;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("Outbox batch limit must be 1..100");
  if (!Number.isInteger(leaseSeconds) || leaseSeconds < 5 || leaseSeconds > 300) {
    throw new Error("Outbox lease must be 5..300 seconds");
  }
  return { limit, leaseSeconds };
}

async function workerTransaction<T>(
  pool: TxPool,
  context: VerifiedTacContext,
  keyId: string,
  work: (client: TxClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout = '5s'");
    await client.query("SET LOCAL lock_timeout = '2s'");
    const assertion = issueTacAssertion(context, keyId);
    await client.query(
      "SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
      [assertion.keyId, assertion.nonce, assertion.until, assertion.actorId,
       assertion.tenantId, assertion.workspaceId, assertion.scope, assertion.signature]
    );
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch { /* preserve original error */ }
    throw error;
  } finally {
    await releaseTacClient(client);
  }
}

function safeErrorCode(error: unknown): string {
  const name = error instanceof Error ? error.name : "delivery_error";
  return /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(name) ? name : "delivery_error";
}

/**
 * Processes one Tenant's outbox. Claim/ACK/fail transactions each establish a
 * fresh signed TAC. External effects run outside DB transactions. Delivery is
 * at-least-once; handlers MUST deduplicate using event.idempotencyKey.
 */
export async function deliverOutboxBatch(options: OutboxWorkerOptions): Promise<OutboxWorkerResult> {
  const { limit, leaseSeconds } = validateOptions(options);
  const { pool, context, keyId, workerId, deliver } = options;

  const claimed = await workerTransaction(pool, context, keyId, async (client) => {
    // Exhausted deliveries whose final lease expired are durably dead-lettered.
    await client.query(
      `UPDATE app.transactional_outbox
          SET status='dead', locked_by=NULL, claim_token=NULL, lease_until=NULL,
              last_error=COALESCE(last_error,'lease_expired_max_attempts')
        WHERE tenant_id=$1 AND status='delivering'
          AND lease_until <= now() AND attempts >= max_attempts`,
      [context.tenantId]
    );

    const result = await client.query(
      `WITH picked AS (
         SELECT id
           FROM app.transactional_outbox
          WHERE tenant_id=$1
            AND attempts < max_attempts
            AND (
              (status IN ('pending','failed') AND next_attempt_at <= now())
              OR (status='delivering' AND lease_until <= now())
            )
          ORDER BY next_attempt_at, created_at, id
          FOR UPDATE SKIP LOCKED
          LIMIT $2
       )
       UPDATE app.transactional_outbox AS o
          SET status='delivering',
              locked_by=$3,
              claim_token=gen_random_uuid(),
              lease_until=now() + make_interval(secs => $4),
              attempts=o.attempts+1
         FROM picked
        WHERE o.id=picked.id
       RETURNING o.id, o.event_type, o.payload, o.claim_token`,
      [context.tenantId, limit, workerId, leaseSeconds]
    );
    return result.rows as unknown as ClaimedRow[];
  });

  const result: OutboxWorkerResult = {
    claimed: claimed.length, delivered: 0, failed: 0, dead: 0, stale: 0
  };

  for (const row of claimed) {
    try {
      await deliver({
        id: row.id,
        eventType: row.event_type,
        payload: row.payload,
        idempotencyKey: row.id
      });
      const acked = await workerTransaction(pool, context, keyId, async (client) =>
        client.query(
          `UPDATE app.transactional_outbox
              SET status='delivered', delivered_at=now(),
                  locked_by=NULL, claim_token=NULL, lease_until=NULL, last_error=NULL
            WHERE id=$1 AND tenant_id=$2 AND status='delivering' AND claim_token=$3`,
          [row.id, context.tenantId, row.claim_token]
        )
      );
      if (acked.rowCount !== 1) result.stale += 1;
      else result.delivered += 1;
    } catch (error) {
      const failed = await workerTransaction(pool, context, keyId, async (client) =>
        client.query(
          `UPDATE app.transactional_outbox
              SET status=CASE WHEN attempts >= max_attempts THEN 'dead' ELSE 'failed' END,
                  next_attempt_at=CASE
                    WHEN attempts >= max_attempts THEN next_attempt_at
                    ELSE now() + make_interval(secs => LEAST(900, 30 * power(2, GREATEST(0, attempts-1)))::integer)
                  END,
                  last_error=$4,
                  locked_by=NULL, claim_token=NULL, lease_until=NULL
            WHERE id=$1 AND tenant_id=$2 AND status='delivering' AND claim_token=$3
          RETURNING status`,
          [row.id, context.tenantId, row.claim_token, safeErrorCode(error)]
        )
      );
      if (failed.rowCount !== 1) result.stale += 1;
      else if (failed.rows[0]?.status === "dead") result.dead += 1;
      else result.failed += 1;
    }
  }
  return result;
}
