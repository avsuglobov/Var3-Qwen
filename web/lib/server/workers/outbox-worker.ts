import { issueTacAssertion, type VerifiedTacContext } from "../tac/issuer";
import { releaseTacClient } from "../tac/pool-hygiene";
import { deliverWithTimeout } from "./outbox-adapter";
import type { TxClient, TxPool } from "../tx/tm";

const OX_MIGRATION_MANIFEST = {
  "OX-0001": "9ba51ac28c1e33f62a1dcabee8b30c6196efc36d67a32655306a98ccb069b3f3",
  "OX-0002": "4202a86b7af5dd10a037f5354e0f6abb1570cbd6653cfc8a0d2f61be160d316e",
  "OX-0003": "010cdd2d8cf859303227aec019ed917253179961f8112faea484585dbbb6d4a0",
  "OX-0004": "a73547188472c36459dc52abe2064dbb81a0aa033733353b8a08f441e417dcfc"
} as const;

export interface OutboxDelivery {
  id: string;
  eventType: string;
  payload: Record<string, unknown>;
  /** Stable receiver-side idempotency key. */
  idempotencyKey: string;
}

export type OutboxDeliveryHandler = (event: OutboxDelivery, signal?: AbortSignal) => Promise<void>;

export interface OutboxWorkerOptions {
  pool: TxPool;
  context: VerifiedTacContext;
  keyId: string;
  workerId: string;
  limit?: number;
  leaseSeconds?: number;
  deliveryTimeoutMs?: number;
  signal?: AbortSignal;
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

function validateOptions(options: OutboxWorkerOptions): Required<Pick<OutboxWorkerOptions, "limit" | "leaseSeconds" | "deliveryTimeoutMs">> {
  if (!options.workerId || options.workerId.length > 128) throw new Error("Invalid outbox worker id");
  if (options.context.scope !== "tenant" || options.context.workspaceId !== null) {
    throw new Error("Outbox worker requires a Tenant-scope TAC with no Workspace");
  }
  if (!options.context.actorId || !options.context.tenantId || !options.keyId) {
    throw new Error("Outbox worker identity is incomplete");
  }
  const limit = options.limit ?? 25;
  const leaseSeconds = options.leaseSeconds ?? 30;
  const deliveryTimeoutMs = options.deliveryTimeoutMs ?? 30_000;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("Outbox batch limit must be 1..100");
  if (!Number.isInteger(leaseSeconds) || leaseSeconds < 5 || leaseSeconds > 300) {
    throw new Error("Outbox lease must be 5..300 seconds");
  }
  if (!Number.isInteger(deliveryTimeoutMs) || deliveryTimeoutMs < 100 || deliveryTimeoutMs > 300_000) {
    throw new Error("Outbox delivery timeout must be 100..300000 ms");
  }
  return { limit, leaseSeconds, deliveryTimeoutMs };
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
 * Verify the separately journaled extension manifest, worker function
 * ownership/EXECUTE grants, non-privileged app role, and exact active
 * service-actor/Tenant TAC binding before any outbox claim is attempted.
 */
export async function assertOutboxWorkerReadiness(options: Pick<OutboxWorkerOptions, "pool" | "context" | "keyId">): Promise<void> {
  const ready = await workerTransaction(options.pool, options.context, options.keyId, async (client) =>
    client.query(
      "SELECT app.fn_outbox_worker_readiness($1,$2,$3::jsonb) AS ready",
      [options.context.tenantId, options.context.actorId, JSON.stringify(OX_MIGRATION_MANIFEST)]
    )
  );
  if (ready.rows[0]?.ready !== true) {
    throw new Error("Outbox worker readiness rejected: OX manifest, role grants, or service actor/Tenant binding is invalid");
  }
}

/**
 * Processes one Tenant's outbox. Claim/ACK/fail transactions each establish a
 * fresh signed TAC. External effects run outside DB transactions. Delivery is
 * at-least-once; handlers MUST deduplicate using event.idempotencyKey.
 */
export async function deliverOutboxBatch(options: OutboxWorkerOptions): Promise<OutboxWorkerResult> {
  const { limit, leaseSeconds, deliveryTimeoutMs } = validateOptions(options);
  const { pool, context, keyId, workerId, deliver, signal } = options;

  await assertOutboxWorkerReadiness({ pool, context, keyId });

  const claimed = await workerTransaction(pool, context, keyId, async (client) => {
    const result = await client.query(
      "SELECT * FROM app.fn_outbox_claim($1,$2,$3,$4)",
      [context.tenantId, workerId, limit, leaseSeconds]
    );
    return result.rows as unknown as ClaimedRow[];
  });

  const result: OutboxWorkerResult = {
    claimed: claimed.length, delivered: 0, failed: 0, dead: 0, stale: 0
  };

  for (const row of claimed) {
    const authorized = await workerTransaction(pool, context, keyId, async (client) =>
      client.query(
        "SELECT app.fn_outbox_authorize_delivery($1,$2,$3) AS authorized",
        [context.tenantId, row.id, row.claim_token]
      )
    );
    if (authorized.rows[0]?.authorized !== true) {
      result.stale += 1;
      continue;
    }
    try {
      if (signal?.aborted) {
        const released = await workerTransaction(pool, context, keyId, async (client) =>
          client.query(
            "SELECT app.fn_outbox_fail($1,$2,$3,$4) AS status",
            [context.tenantId, row.id, row.claim_token, "worker_shutdown"]
          )
        );
        const status = released.rows[0]?.status;
        if (status === "dead") result.dead += 1;
        else if (status === "failed") result.failed += 1;
        else result.stale += 1;
        continue;
      }
      await deliverWithTimeout(deliver, {
        id: row.id,
        eventType: row.event_type,
        payload: row.payload,
        idempotencyKey: row.id
      }, signal, deliveryTimeoutMs);
      const acked = await workerTransaction(pool, context, keyId, async (client) =>
        client.query(
          "SELECT app.fn_outbox_ack($1,$2,$3) AS acked",
          [context.tenantId, row.id, row.claim_token]
        )
      );
      if (acked.rows[0]?.acked !== true) result.stale += 1;
      else result.delivered += 1;
    } catch (error) {
      const failed = await workerTransaction(pool, context, keyId, async (client) =>
        client.query(
          "SELECT app.fn_outbox_fail($1,$2,$3,$4) AS status",
          [context.tenantId, row.id, row.claim_token, safeErrorCode(error)]
        )
      );
      const status = failed.rows[0]?.status;
      if (status !== "dead" && status !== "failed") result.stale += 1;
      else if (status === "dead") result.dead += 1;
      else result.failed += 1;
    }
  }
  return result;
}


export interface OutboxWorkerLoopOptions extends OutboxWorkerOptions {
  signal: AbortSignal;
  idlePollMs?: number;
  errorBackoffMs?: number;
  onError?: (error: unknown) => void;
}

function waitForPoll(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener("abort", finish, { once: true });
    if (signal.aborted) finish();
  });
}

/**
 * Long-running worker loop suitable for a dedicated process/scheduler.
 * Shutdown stops new claims, releases any not-yet-dispatched claim as retryable,
 * and passes the AbortSignal to handlers already being invoked.
 */
export async function runOutboxWorkerLoop(options: OutboxWorkerLoopOptions): Promise<void> {
  const { signal, idlePollMs = 1_000, errorBackoffMs = 5_000, onError, ...workerOptions } = options;
  if (!Number.isInteger(idlePollMs) || idlePollMs < 100 || idlePollMs > 60_000) {
    throw new Error("Outbox idle poll must be 100..60000 ms");
  }
  if (!Number.isInteger(errorBackoffMs) || errorBackoffMs < 100 || errorBackoffMs > 60_000) {
    throw new Error("Outbox error backoff must be 100..60000 ms");
  }

  while (!signal.aborted) {
    try {
      const result = await deliverOutboxBatch({ ...workerOptions, signal });
      if (result.claimed === 0) await waitForPoll(idlePollMs, signal);
    } catch (error) {
      try { onError?.(error); } catch { /* logging must not stop the worker loop */ }
      if (!signal.aborted) await waitForPoll(errorBackoffMs, signal);
    }
  }
}
