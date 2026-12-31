import { randomUUID } from "node:crypto";
import { decryptValue, encryptValue, fingerprintValue } from "@/lib/server/crypto";
import { ApiError } from "@/lib/api/types";
import { getServerStore } from "@/lib/server/store";
import { assertTenantSideEffectAllowed } from "@/lib/server/tenant-side-effect-fence";
import { runWithWorkspace, workspaceContext, DEFAULT_WORKSPACE_ID } from "@/lib/server/workspaces/context";
import { webhookSignatureHeaders } from "@/lib/server/webhook-sign";

const REQUEST_TIMEOUT_MS = 10_000;
const LEASE_SECONDS = 60;
const DEFAULT_BATCH_SIZE = 8;
const DEFAULT_MAX_ATTEMPTS = 12;
const globalOutbox = globalThis as unknown as { __aiwsDurableOutboxTimer?: NodeJS.Timeout };

type OutboxKind = "webhook" | "export";
type OutboxStatus = "pending" | "processing" | "delivered" | "dead" | "cancelled";

type PgOutboxDriver = {
  name: string;
  whenReady(): Promise<void>;
  query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
  transaction<T>(work: (client: { query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }> }) => Promise<T>): Promise<T>;
};

interface ClaimedDelivery {
  id: string;
  tenant_id: string | null;
  workspace_id: string;
  kind: OutboxKind;
  idempotency_key: string;
  destination_hash: string;
  secret_hash: string | null;
  payload_hash: string;
  destination_ciphertext: string;
  secret_ciphertext: string | null;
  payload_ciphertext: string;
  attempts: number;
  max_attempts: number;
  lease_owner: string;
}

export interface EnqueueOutboxDeliveryInput {
  kind: OutboxKind;
  destination: string;
  secret?: string;
  payload: unknown;
  idempotencyKey: string;
}

export interface OutboxDeliveryStatus {
  id: string;
  status: OutboxStatus;
  attempts: number;
  availableAt: string;
  lastError: string | null;
}

function pgDriver(): PgOutboxDriver {
  const driver = getServerStore().driver as unknown as PgOutboxDriver;
  if (driver.name !== "postgres" || typeof driver.query !== "function" || typeof driver.whenReady !== "function") {
    throw new Error("Durable outbound delivery requires PostgreSQL");
  }
  return driver;
}

function destinationHash(destination: string, tenantId: string | null, workspaceId: string): string {
  return fingerprintValue(`${tenantId ?? ""}\\0${workspaceId}\\0${destination}`);
}

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/[\r\n\t]/g, " ").slice(0, 300);
}

function errorCode(error: unknown): string | undefined {
  return error && typeof error === "object" && "code" in error
    ? String((error as { code?: unknown }).code)
    : undefined;
}

class OutboxDeliveryError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message);
    this.name = "OutboxDeliveryError";
  }
}

/**
 * Persist one destination-specific delivery before any network call. Sensitive payload,
 * destination URL and shared secret are AES-256-GCM encrypted with the installation master key.
 * The DB row is bound to the current Workspace and, when present, its exact Tenant mapping.
 */
export async function enqueueOutboxDeliveries(inputs: readonly EnqueueOutboxDeliveryInput[]): Promise<Array<{ id: string; status: OutboxStatus }>> {
  if (inputs.length === 0) return [];
  if (inputs.length > 10) throw new Error("A single outbox transaction may contain at most 10 destinations");
  const normalized = inputs.map((input) => {
    if (!input.idempotencyKey || input.idempotencyKey.length > 200) throw new Error("Invalid outbound idempotency key");
    const url = new URL(input.destination);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
      throw new Error("Outbound destination must be an HTTP(S) URL without embedded credentials");
    }
    return { ...input, destination: url.toString() };
  });
  const context = workspaceContext();
  const workspaceId = context?.workspaceId ?? DEFAULT_WORKSPACE_ID;
  const tenantId = context?.tenantId ?? null;
  if (tenantId && (!context || context.workspaceId !== workspaceId || workspaceId === DEFAULT_WORKSPACE_ID)) {
    throw new Error("Tenant outbound delivery requires its active Workspace context");
  }
  if (tenantId) await assertTenantSideEffectAllowed();

  const driver = pgDriver();
  await driver.whenReady();
  return driver.transaction(async (client) => {
    // Bind the durable row to the authoritative PostgreSQL mapping under row locks. Missing
    // Tenant ALS identity must fail closed instead of creating tenant_id=NULL for a mapped WS.
    const mapping = await client.query(
      `SELECT tw.tenant_id, tw.mapping_state, t.status, t.lifecycle_state
         FROM saas_tenant_workspaces tw
         JOIN saas_tenants t ON t.id=tw.tenant_id
        WHERE tw.workspace_id=$1
        FOR SHARE OF tw, t`,
      [workspaceId]
    );
    const mapped = mapping.rows[0];
    if (mapped) {
      if (!tenantId || String(mapped.tenant_id) !== tenantId ||
          mapped.mapping_state !== "approved" || mapped.status !== "active" ||
          mapped.lifecycle_state !== "active") {
        throw new ApiError("forbidden", "Tenant identity or active Workspace mapping is required to enqueue outbound delivery");
      }
    } else if (tenantId) {
      throw new ApiError("forbidden", "Tenant Workspace mapping is missing; outbound delivery denied");
    }
    const results: Array<{ id: string; status: OutboxStatus }> = [];
    for (const input of normalized) {
      const serializedPayload = JSON.stringify(input.payload);
      if (typeof serializedPayload !== "string") throw new Error("Outbox payload must be JSON serializable");
      const hash = destinationHash(input.destination, tenantId, workspaceId);
      const payloadHash = fingerprintValue(`${tenantId ?? ""}\\0${workspaceId}\\0${serializedPayload}`);
      const secretHash = input.secret ? fingerprintValue(`${tenantId ?? ""}\\0${workspaceId}\\0${input.secret}`) : null;
      const id = randomUUID();
      const inserted = await client.query(
        `INSERT INTO outbound_delivery_outbox
           (id, tenant_id, workspace_id, kind, idempotency_key, destination_hash,
            destination_ciphertext, secret_ciphertext, secret_hash, payload_hash, payload_ciphertext, max_attempts)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT DO NOTHING
         RETURNING id, status`,
        [
          id,
          tenantId,
          workspaceId,
          input.kind,
          input.idempotencyKey,
          hash,
          encryptValue(input.destination),
          input.secret ? encryptValue(input.secret) : null,
          secretHash,
          payloadHash,
          encryptValue(serializedPayload),
          DEFAULT_MAX_ATTEMPTS
        ]
      );
      if (inserted.rows[0]) {
        results.push({ id: String(inserted.rows[0].id), status: String(inserted.rows[0].status) as OutboxStatus });
        continue;
      }
      // Idempotent replay of the same event, or an already-pending export for this Workspace.
      const sameKey = await client.query(
        `SELECT id, status, payload_hash, secret_hash FROM outbound_delivery_outbox
          WHERE workspace_id=$1 AND kind=$2 AND idempotency_key=$3 AND destination_hash=$4
          LIMIT 1`,
        [workspaceId, input.kind, input.idempotencyKey, hash]
      );
      if (sameKey.rows[0]) {
        const storedSecretHash = sameKey.rows[0].secret_hash === null || sameKey.rows[0].secret_hash === undefined ? null : String(sameKey.rows[0].secret_hash);
        if (String(sameKey.rows[0].payload_hash) !== payloadHash || storedSecretHash !== secretHash) {
          throw new Error("Outbox idempotency key was reused with a different payload");
        }
        results.push({ id: String(sameKey.rows[0].id), status: String(sameKey.rows[0].status) as OutboxStatus });
        continue;
      }
      if (input.kind === "export") {
        const pendingExport = await client.query(
          `SELECT id, status FROM outbound_delivery_outbox
            WHERE workspace_id=$1 AND kind='export' AND status IN ('pending','processing')
            ORDER BY created_at LIMIT 1`,
          [workspaceId]
        );
        if (pendingExport.rows[0]) {
          results.push({ id: String(pendingExport.rows[0].id), status: String(pendingExport.rows[0].status) as OutboxStatus });
          continue;
        }
      }
      throw new Error("Outbox insert conflicted but no matching durable delivery exists");
    }
    return results;
  });
}

export async function enqueueOutboxDelivery(input: EnqueueOutboxDeliveryInput): Promise<{ id: string; status: OutboxStatus }> {
  const [result] = await enqueueOutboxDeliveries([input]);
  if (!result) throw new Error("Outbox enqueue returned no delivery");
  return result;
}

async function claimBatch(driver: PgOutboxDriver, limit: number, leaseOwner: string): Promise<ClaimedDelivery[]> {
  await driver.query(
    `UPDATE outbound_delivery_outbox
        SET status='dead', lease_owner=NULL, lease_until=NULL,
            destination_ciphertext='', payload_ciphertext='', secret_ciphertext=NULL,
            last_error=COALESCE(last_error,'lease expired after maximum attempts'),
            updated_at=now()
      WHERE status='processing' AND lease_until <= now() AND attempts >= max_attempts`
  );
  const claimed = await driver.query(
    `WITH candidates AS (
       SELECT id FROM outbound_delivery_outbox
        WHERE attempts < max_attempts
          AND ((status='pending' AND available_at <= now())
            OR (status='processing' AND lease_until <= now()))
        ORDER BY available_at, created_at, id
        FOR UPDATE SKIP LOCKED
        LIMIT $1
     )
     UPDATE outbound_delivery_outbox AS delivery
        SET status='processing', attempts=delivery.attempts+1,
            lease_owner=$2, lease_until=now() + ($3::int * interval '1 second'),
            updated_at=now()
       FROM candidates
      WHERE delivery.id=candidates.id
     RETURNING delivery.id, delivery.tenant_id, delivery.workspace_id, delivery.kind,
               delivery.idempotency_key, delivery.destination_hash, delivery.secret_hash, delivery.payload_hash,
               delivery.destination_ciphertext,
               delivery.secret_ciphertext, delivery.payload_ciphertext,
               delivery.attempts, delivery.max_attempts, delivery.lease_owner`,
    [limit, leaseOwner, LEASE_SECONDS]
  );
  return claimed.rows as unknown as ClaimedDelivery[];
}

async function finishDelivered(driver: PgOutboxDriver, row: ClaimedDelivery): Promise<boolean> {
  const result = await driver.query(
    `UPDATE outbound_delivery_outbox
        SET status='delivered', delivered_at=now(), updated_at=now(),
            lease_owner=NULL, lease_until=NULL, last_error=NULL,
            destination_ciphertext='', payload_ciphertext='', secret_ciphertext=NULL
      WHERE id=$1 AND status='processing' AND lease_owner=$2`,
    [row.id, row.lease_owner]
  );
  // A stale worker may finish HTTP after another process reclaimed the lease. Never overwrite the new owner's DB state.
  return result.rowCount === 1;
}

async function finishCancelled(driver: PgOutboxDriver, row: ClaimedDelivery, reason: string): Promise<boolean> {
  const result = await driver.query(
    `UPDATE outbound_delivery_outbox
        SET status='cancelled', updated_at=now(), lease_owner=NULL, lease_until=NULL,
            last_error=$3, destination_ciphertext='', payload_ciphertext='', secret_ciphertext=NULL
      WHERE id=$1 AND status='processing' AND lease_owner=$2`,
    [row.id, row.lease_owner, safeError(reason)]
  );
  return result.rowCount === 1;
}

async function finishFailed(driver: PgOutboxDriver, row: ClaimedDelivery, error: unknown): Promise<boolean> {
  const retryable = error instanceof OutboxDeliveryError ? error.retryable : true;
  const exhausted = row.attempts >= row.max_attempts;
  const retry = retryable && !exhausted;
  const backoffMs = Math.min(60 * 60_000, 1_000 * (2 ** Math.max(0, row.attempts - 1)));
  const result = await driver.query(
    `UPDATE outbound_delivery_outbox
        SET status=$3, available_at=CASE WHEN $3='pending'
              THEN now() + ($4::int * interval '1 millisecond') ELSE available_at END,
            lease_owner=NULL, lease_until=NULL, updated_at=now(), last_error=$5,
            destination_ciphertext=CASE WHEN $3='dead' THEN '' ELSE destination_ciphertext END,
            payload_ciphertext=CASE WHEN $3='dead' THEN '' ELSE payload_ciphertext END,
            secret_ciphertext=CASE WHEN $3='dead' THEN NULL ELSE secret_ciphertext END
      WHERE id=$1 AND status='processing' AND lease_owner=$2`,
    [row.id, row.lease_owner, retry ? "pending" : "dead", backoffMs, safeError(error)]
  );
  return result.rowCount === 1;
}

async function withTenantDeliveryFence<T>(
  driver: PgOutboxDriver,
  row: ClaimedDelivery,
  sideEffect: () => Promise<T>
): Promise<T> {
  // Resolve the Workspace mapping from PostgreSQL even for legacy/null-tenant rows. A
  // malformed or old row with tenant_id=NULL must never bypass the Tenant fence for a
  // Workspace that is now mapped to a Tenant.
  // Keep the mapping check transaction short. Holding FOR SHARE while awaiting an
  // external HTTP receiver prevents lifecycle revocation from committing between retries.
  // Every attempt re-enters this fence immediately before its network side effect.
  const mapped = await driver.transaction(async (client) => {
    const result = await client.query(
      `SELECT tw.tenant_id, tw.mapping_state, t.status, t.lifecycle_state
         FROM saas_tenant_workspaces tw
         JOIN saas_tenants t ON t.id=tw.tenant_id
        WHERE tw.workspace_id=$1`,
      [row.workspace_id]
    );
    return result.rows[0] ?? null;
  });
  if (row.tenant_id) {
    if (!mapped || String(mapped.tenant_id) !== row.tenant_id ||
        mapped.mapping_state !== "approved" || mapped.status !== "active" ||
        mapped.lifecycle_state !== "active") {
      throw new ApiError("forbidden", "Tenant is inactive or Workspace mapping is not approved; side effect denied");
    }
  } else if (mapped) {
    throw new ApiError("forbidden", "Tenant-bound Workspace has an unbound outbox delivery; side effect denied");
  }
  return sideEffect();
}

async function deliverOne(driver: PgOutboxDriver, row: ClaimedDelivery, fetchImpl: typeof fetch, afterSendBeforeAck?: (row: { id: string; kind: OutboxKind }) => Promise<void>): Promise<boolean> {
  const context = {
    userId: null,
    role: null,
    ...(row.tenant_id ? { tenantId: row.tenant_id } : {}),
    actorType: "system_worker" as const
  };
  await runWithWorkspace(row.workspace_id, async () => {
    await withTenantDeliveryFence(driver, row, async () => {
      let destination: string;
      let rawBody: string;
      let secret: string | undefined;
      try {
        destination = decryptValue(row.destination_ciphertext);
        rawBody = decryptValue(row.payload_ciphertext);
        secret = row.secret_ciphertext ? decryptValue(row.secret_ciphertext) : undefined;
      } catch {
        throw new OutboxDeliveryError("Outbox ciphertext cannot be decrypted with the configured master key", false);
      }
      if (destinationHash(destination, row.tenant_id, row.workspace_id) !== row.destination_hash ||
          fingerprintValue(`${row.tenant_id ?? ""}\\0${row.workspace_id}\\0${rawBody}`) !== row.payload_hash ||
          (secret ? fingerprintValue(`${row.tenant_id ?? ""}\\0${row.workspace_id}\\0${secret}`) : null) !== row.secret_hash) {
        throw new OutboxDeliveryError("Outbox integrity fingerprint mismatch", false);
      }
      try {
        JSON.parse(rawBody);
      } catch {
        throw new OutboxDeliveryError("Outbox payload is not valid JSON", false);
      }
      const signature = webhookSignatureHeaders(secret, rawBody);
      const headers: Record<string, string> = {
        "content-type": "application/json",
        "Idempotency-Key": row.idempotency_key,
        "X-AIWS-Event-Id": row.idempotency_key,
        ...signature
      };
      if (row.kind === "export" && secret) headers["x-export-secret"] = secret;
      let response: Response;
      try {
        response = await fetchImpl(destination, {
          method: "POST",
          headers,
          body: rawBody,
          redirect: "error",
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
        });
      } catch (error) {
        throw new OutboxDeliveryError(safeError(error), true);
      }
      if (!response.ok) {
        const retryable = response.status === 408 || response.status === 425 ||
          response.status === 429 || response.status >= 500;
        await response.body?.cancel().catch(() => undefined);
        throw new OutboxDeliveryError(`Outbound receiver returned HTTP ${response.status}`, retryable);
      }
      await response.body?.cancel().catch(() => undefined);
    });
  }, context);

  // The HTTP receiver may have accepted the request immediately before a process crash.
  // Stable Idempotency-Key is therefore retained on every lease/replay; exactly-once requires
  // receiver cooperation. The lease owner fences stale workers from acknowledging another claim.
  if (afterSendBeforeAck) await afterSendBeforeAck({ id: row.id, kind: row.kind });
  return finishDelivered(driver, row);
}

/** One durable worker batch. Safe for concurrent processes through SKIP LOCKED + expiring leases. */
export async function runOutboxWorkerBatch(options: {
  limit?: number;
  fetchImpl?: typeof fetch;
  /** Test seam for the ambiguous HTTP-success / DB-ack crash window. */
  afterSendBeforeAck?: (row: { id: string; kind: OutboxKind }) => Promise<void>;
} = {}): Promise<{ claimed: number; delivered: number; retried: number; cancelled: number; dead: number }> {
  const driver = pgDriver();
  await driver.whenReady();
  const owner = randomUUID();
  const rows = await claimBatch(driver, Math.max(1, Math.min(32, options.limit ?? DEFAULT_BATCH_SIZE)), owner);
  const counts = { claimed: rows.length, delivered: 0, retried: 0, cancelled: 0, dead: 0 };
  await Promise.all(rows.map(async (row) => {
    try {
      const acknowledged = await deliverOne(driver, row, options.fetchImpl ?? fetch, options.afterSendBeforeAck);
      if (acknowledged) counts.delivered += 1;
    } catch (error) {
      if (errorCode(error) === "forbidden") {
        if (await finishCancelled(driver, row, "Tenant lifecycle or Workspace mapping revoked")) {
          counts.cancelled += 1;
        }
        return;
      }
      const retryable = error instanceof OutboxDeliveryError ? error.retryable : true;
      const willRetry = retryable && row.attempts < row.max_attempts;
      const updated = await finishFailed(driver, row, error);
      if (!updated) return; // A newer lease owner already owns or completed this delivery.
      if (willRetry) counts.retried += 1;
      else counts.dead += 1;
    }
  }));
  return counts;
}

/** Durable schedule cursor: survives a crash after delivery ACK but before secrets.json status update. */
export async function getLastDeliveredExportAt(): Promise<number | null> {
  const driver = pgDriver();
  await driver.whenReady();
  const workspaceId = workspaceContext()?.workspaceId ?? DEFAULT_WORKSPACE_ID;
  const result = await driver.query(
    `SELECT (EXTRACT(EPOCH FROM MAX(delivered_at)) * 1000)::bigint AS last_sent_at
       FROM outbound_delivery_outbox
      WHERE workspace_id=$1 AND kind='export' AND status='delivered'`,
    [workspaceId]
  );
  const value = result.rows[0]?.last_sent_at;
  return value === null || value === undefined ? null : Number(value);
}

export async function getOutboxDeliveryStatus(id: string): Promise<OutboxDeliveryStatus | null> {
  const driver = pgDriver();
  await driver.whenReady();
  const workspaceId = workspaceContext()?.workspaceId ?? DEFAULT_WORKSPACE_ID;
  const result = await driver.query(
    `SELECT id, status, attempts, available_at, last_error
       FROM outbound_delivery_outbox WHERE id=$1 AND workspace_id=$2 LIMIT 1`,
    [id, workspaceId]
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    id: String(row.id),
    status: String(row.status) as OutboxStatus,
    attempts: Number(row.attempts),
    availableAt: row.available_at instanceof Date ? row.available_at.toISOString() : String(row.available_at),
    lastError: row.last_error == null ? null : String(row.last_error)
  };
}

/** Starts a process-local poller; the durable queue itself and all claims live in PostgreSQL. */
export function startOutboxWorker(options: { afterSendBeforeAck?: (row: { id: string; kind: OutboxKind }) => Promise<void> } = {}): void {
  if (globalOutbox.__aiwsDurableOutboxTimer) return;
  if (getServerStore().driver.name !== "postgres") return;
  const tick = () => {
    void runOutboxWorkerBatch(options).catch((error) => {
      console.warn("[outbox] worker batch failed:", safeError(error));
    });
  };
  tick();
  const timer = setInterval(tick, 2_000);
  timer.unref?.();
  globalOutbox.__aiwsDurableOutboxTimer = timer;
}
