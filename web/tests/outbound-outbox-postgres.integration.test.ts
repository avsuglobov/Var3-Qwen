import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { createServer, type Server } from "node:http";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { migratePostgres } from "@/lib/server/storage/pg-migrations";
import { assertPgSafeHarness } from "@/lib/server/storage/pg-safe-harness";

const adminUrl = process.env.TXCORE_TEST_MIGRATION_URL;
if (process.env.AIWS_PG_LIVE_REQUIRED === "1" && !adminUrl) {
  throw new Error("AIWS_PG_LIVE_REQUIRED=1, but TXCORE_TEST_MIGRATION_URL is missing");
}
const enabled = Boolean(adminUrl);

describe.skipIf(!enabled)("durable outbound delivery outbox — live PostgreSQL", () => {
  let pool: Pool;
  let dataDir = "";
  const originalEnv = {
    AIWS_DB_DRIVER: process.env.AIWS_DB_DRIVER,
    DATABASE_URL: process.env.DATABASE_URL,
    AIWS_PG_SAFE_HARNESS_REQUIRED: process.env.AIWS_PG_SAFE_HARNESS_REQUIRED,
    AIWS_PG_MIGRATION_URL: process.env.AIWS_PG_MIGRATION_URL,
    AIWS_MASTER_KEY: process.env.AIWS_MASTER_KEY,
    AIWS_DATA_DIR: process.env.AIWS_DATA_DIR
  };
  let enqueue: typeof import("@/lib/server/outbox").enqueueOutboxDelivery;
  let workerBatch: typeof import("@/lib/server/outbox").runOutboxWorkerBatch;
  let statusOf: typeof import("@/lib/server/outbox").getOutboxDeliveryStatus;
  let runWithWorkspace: typeof import("@/lib/server/workspaces/context").runWithWorkspace;

  beforeAll(async () => {
    pool = new Pool({ connectionString: adminUrl, max: 8 });
    await assertPgSafeHarness(pool, adminUrl!, "tenant-lifecycle", "migrator");
    await migratePostgres(pool);

    process.env.AIWS_DB_DRIVER = "postgres";
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL!;
    process.env.AIWS_PG_SAFE_HARNESS_REQUIRED = "1";
    process.env.AIWS_PG_MIGRATION_URL = adminUrl!;
    process.env.AIWS_MASTER_KEY = "b".repeat(64);
    dataDir = mkdtempSync(join(tmpdir(), "aiws-outbox-live-"));
    process.env.AIWS_DATA_DIR = dataDir;
    const { resetMasterKeyCache } = await import("@/lib/server/crypto");
    resetMasterKeyCache();
    ({ enqueueOutboxDelivery: enqueue, runOutboxWorkerBatch: workerBatch, getOutboxDeliveryStatus: statusOf } =
      await import("@/lib/server/outbox"));
    ({ runWithWorkspace } = await import("@/lib/server/workspaces/context"));
    const { getServerStore } = await import("@/lib/server/store");
    const driver = getServerStore().driver as unknown as { whenReady(): Promise<void> };
    await driver.whenReady();
  }, 30_000);

  afterAll(async () => {
    try {
      const { getServerStore } = await import("@/lib/server/store");
      const driver = getServerStore().driver as { close?: () => Promise<void> };
      await driver.close?.();
    } finally {
      delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
      delete (globalThis as unknown as { __aiwsPgDriver?: unknown }).__aiwsPgDriver;
      if (pool) await pool.end();
      if (dataDir) rmSync(dataDir, { recursive: true, force: true });
      for (const [key, value] of Object.entries(originalEnv)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      const { resetMasterKeyCache } = await import("@/lib/server/crypto");
      resetMasterKeyCache();
    }
  }, 30_000);

  async function tenantFixture(label: string): Promise<{ tenantId: string; workspaceId: string }> {
    const tenantId = randomUUID();
    const workspaceId = `ws-outbox-${label}-${randomUUID().replaceAll("-", "").slice(0, 12)}`;
    await pool.query(
      "INSERT INTO saas_tenants (id,name,status,lifecycle_state) VALUES ($1,$2,'active','active')",
      [tenantId, `Outbox ${label}`]
    );
    await pool.query(
      "INSERT INTO workspaces (id,name,slug,plan) VALUES ($1,$2,$3,'free')",
      [workspaceId, `Outbox ${label}`, workspaceId]
    );
    await pool.query(
      "INSERT INTO saas_tenant_workspaces (workspace_id,tenant_id,mapping_state,approved_at,approved_by) VALUES ($1,$2,'approved',now(),'outbox-fixture')",
      [workspaceId, tenantId]
    );
    return { tenantId, workspaceId };
  }

  async function enqueueFor(fixture: { tenantId: string; workspaceId: string }, input: {
    kind?: "webhook" | "export";
    destination: string;
    payload: unknown;
    idempotencyKey?: string;
    secret?: string;
  }) {
    return runWithWorkspace(fixture.workspaceId, () => enqueue({
      kind: input.kind ?? "webhook",
      destination: input.destination,
      payload: input.payload,
      idempotencyKey: input.idempotencyKey ?? randomUUID(),
      ...(input.secret ? { secret: input.secret } : {})
    }), { userId: null, role: null, tenantId: fixture.tenantId, actorType: "system_worker" });
  }

  async function withReceiver(handler: (req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) => void) {
    const server: Server = createServer(handler);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("test receiver did not bind TCP port");
    return { server, url: `http://127.0.0.1:${address.port}` };
  }

  function runFreshSender(mode: "normal" | "crash-before-send" | "crash-after-send", fixture: { tenantId: string; workspaceId: string }, deliveryId: string): Promise<void> {
    return new Promise((resolve, reject) => {
      // Keep the parent event loop alive: the local HTTP receiver is hosted by this
      // process and must accept requests while the isolated sender runs.
      execFile(process.execPath, [
        "node_modules/vitest/vitest.mjs",
        "run",
        "--pool=forks",
        "--maxWorkers=1",
        "--no-file-parallelism",
        "tests/outbox-worker-child.integration.test.ts"
      ], {
        cwd: process.cwd(),
        encoding: "utf8",
        timeout: 60_000,
        maxBuffer: 10 * 1024 * 1024,
        env: {
          ...process.env,
          AIWS_OUTBOX_CHILD_PROCESS: "1",
          AIWS_OUTBOX_WORKSPACE: fixture.workspaceId,
          AIWS_OUTBOX_TENANT: fixture.tenantId,
          AIWS_OUTBOX_DELIVERY: deliveryId,
          AIWS_OUTBOX_CRASH_AFTER_SEND: mode === "crash-after-send" ? "1" : "0",
          AIWS_OUTBOX_EXIT_BEFORE_SEND: mode === "crash-before-send" ? "1" : "0"
        }
      }, (error, stdout, stderr) => {
        // execFile captures output (unlike spawn's stdio option); replay it so nested
        // Vitest failures are visible in the hosted acceptance logs.
        if (stdout) process.stdout.write(stdout);
        if (stderr) process.stderr.write(stderr);
        if (!error) {
          resolve();
          return;
        }
        const status = typeof error.code === "number" ? error.code : 1;
        reject(Object.assign(error, { status }));
      });
    });
  }

  it("blocks direct webhook/export HTTP bypasses on PostgreSQL without Tenant ALS identity", async () => {
    const fixture = await tenantFixture("direct-bypass");
    const { deliverWebhooks } = await import("@/lib/server/events/bus");
    const { postOutboundExport } = await import("@/lib/server/outbound");
    let calls = 0;
    const fakeFetch: typeof fetch = async () => {
      calls += 1;
      return new Response("unexpected", { status: 200 });
    };
    try {
      await expect(runWithWorkspace(fixture.workspaceId, () => deliverWebhooks(
        ["https://outbox.example.test/direct-webhook"],
        { eventId: randomUUID(), code: "lead.created", title: "Lead", text: "must use outbox", at: Date.now() },
        fakeFetch
      ), { userId: null, role: null, actorType: "system_worker" }))
        .rejects.toThrow("durable outbox");
      await expect(runWithWorkspace(fixture.workspaceId, () => postOutboundExport(
        "https://outbox.example.test/direct-export",
        "secret",
        { exportId: randomUUID(), count: 0, leads: [] },
        fakeFetch
      ), { userId: null, role: null, actorType: "system_worker" }))
        .rejects.toThrow("durable outbox");
      expect(calls).toBe(0);
      const rows = await pool.query(
        "SELECT id FROM outbound_delivery_outbox WHERE workspace_id=$1",
        [fixture.workspaceId]
      );
      expect(rows.rows).toHaveLength(0);
    } finally {
      await pool.query("DELETE FROM outbound_delivery_outbox WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenants WHERE id=$1", [fixture.tenantId]);
      await pool.query("DELETE FROM workspaces WHERE id=$1", [fixture.workspaceId]);
    }
  });

  it("fails closed when a mapped Tenant Workspace has no Tenant identity in ALS", async () => {
    const fixture = await tenantFixture("missing-als-tenant");
    try {
      await expect(runWithWorkspace(fixture.workspaceId, () => enqueue({
        kind: "webhook",
        destination: "https://outbox.example.test/missing-tenant-context",
        payload: { marker: "must-not-create-unbound-row" },
        idempotencyKey: randomUUID()
      }), { userId: null, role: null, actorType: "system_worker" }))
        .rejects.toThrow("Tenant identity");
      const rows = await pool.query(
        "SELECT id FROM outbound_delivery_outbox WHERE workspace_id=$1",
        [fixture.workspaceId]
      );
      expect(rows.rows).toHaveLength(0);
    } finally {
      await pool.query("DELETE FROM outbound_delivery_outbox WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenants WHERE id=$1", [fixture.tenantId]);
      await pool.query("DELETE FROM workspaces WHERE id=$1", [fixture.workspaceId]);
    }
  });

  it("commits encrypted webhook before HTTP, then a fresh sender reclaims a crashed lease after receiver accepted but before ACK", async () => {
    const fixture = await tenantFixture("restart");
    const keys = new Set<string>();
    const sideEffects = new Set<string>();
    let httpCalls = 0;
    const receiver = await withReceiver((req, res) => {
      const key = String(req.headers["idempotency-key"] ?? "");
      httpCalls += 1;
      keys.add(key);
      if (!sideEffects.has(key)) sideEffects.add(key);
      res.writeHead(200).end("ok");
    });
    try {
      const idempotencyKey = randomUUID();
      const queued = await enqueueFor(fixture, {
        destination: receiver.url + "/webhook",
        payload: { eventId: idempotencyKey, code: "lead.created", text: "persist before send" },
        idempotencyKey,
        secret: "receiver-secret"
      });
      const replayed = await enqueueFor(fixture, {
        destination: receiver.url + "/webhook",
        payload: { eventId: idempotencyKey, code: "lead.created", text: "persist before send" },
        idempotencyKey,
        secret: "receiver-secret"
      });
      expect(replayed.id).toBe(queued.id);
      await expect(enqueueFor(fixture, {
        destination: receiver.url + "/webhook",
        payload: { eventId: idempotencyKey, code: "lead.created", text: "different payload must conflict" },
        idempotencyKey,
        secret: "receiver-secret"
      })).rejects.toThrow("different payload");
      const stored = await pool.query(
        "SELECT status, workspace_id, tenant_id, payload_ciphertext, destination_ciphertext, secret_ciphertext FROM outbound_delivery_outbox WHERE id=$1",
        [queued.id]
      );
      expect(stored.rows[0]).toMatchObject({
        status: "pending",
        workspace_id: fixture.workspaceId,
        tenant_id: fixture.tenantId
      });
      expect(String(stored.rows[0].payload_ciphertext)).not.toContain("persist before send");
      expect(String(stored.rows[0].destination_ciphertext)).not.toContain(receiver.url);
      expect(String(stored.rows[0].secret_ciphertext)).not.toContain("receiver-secret");
      expect(httpCalls).toBe(0);

      // First fresh sender claims the durable row, receiver accepts it, then the sender is killed
      // before its PostgreSQL delivered/ACK update. This is the ambiguous HTTP-success crash window.
      let crashStatus = 0;
      try {
        await runFreshSender("crash-before-send", fixture, queued.id);
      } catch (error) {
        crashStatus = Number((error as { status?: number }).status ?? 0);
      }
      expect(crashStatus).not.toBe(0);
      const beforeSendCrash = await pool.query("SELECT status, attempts FROM outbound_delivery_outbox WHERE id=$1", [queued.id]);
      expect(beforeSendCrash.rows[0]).toMatchObject({ status: "pending", attempts: 0 });
      expect(httpCalls).toBe(0);

      // A new sender claims the same persisted row, sends it, and then dies before DB ACK.
      crashStatus = 0;
      try { await runFreshSender("crash-after-send", fixture, queued.id); }
      catch (error) { crashStatus = Number((error as { status?: number }).status ?? 0); }
      expect(crashStatus).not.toBe(0);
      const crashed = await pool.query(
        "SELECT status, attempts, lease_owner FROM outbound_delivery_outbox WHERE id=$1",
        [queued.id]
      );
      expect(crashed.rows[0]).toMatchObject({ status: "processing", attempts: 1 });
      expect(crashed.rows[0].lease_owner).toBeTruthy();
      expect(httpCalls).toBe(1);

      // Expire the dead sender's lease as time would after a crash; a new OS process reclaims it.
      await pool.query(
        "UPDATE outbound_delivery_outbox SET lease_until=now()-interval '1 second' WHERE id=$1",
        [queued.id]
      );
      await runFreshSender("normal", fixture, queued.id);
      const delivered = await pool.query(
        "SELECT status, attempts, delivered_at, payload_ciphertext, destination_ciphertext, secret_ciphertext FROM outbound_delivery_outbox WHERE id=$1",
        [queued.id]
      );
      expect(delivered.rows[0]).toMatchObject({ status: "delivered", attempts: 2 });
      expect(delivered.rows[0].delivered_at).toBeTruthy();
      expect(delivered.rows[0].payload_ciphertext).toBe("");
      expect(delivered.rows[0].destination_ciphertext).toBe("");
      expect(delivered.rows[0].secret_ciphertext).toBeNull();
      expect(httpCalls).toBe(2);
      expect(keys).toEqual(new Set([idempotencyKey]));
      expect(sideEffects.size).toBe(1);
      expect(await runWithWorkspace(fixture.workspaceId, () => statusOf(queued.id), {
        userId: null, role: null, tenantId: fixture.tenantId, actorType: "system_worker"
      })).toMatchObject({ status: "delivered", attempts: 2 });
    } finally {
      await new Promise<void>((resolve) => receiver.server.close(() => resolve()));
      await pool.query("DELETE FROM outbound_delivery_outbox WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenants WHERE id=$1", [fixture.tenantId]);
      await pool.query("DELETE FROM workspaces WHERE id=$1", [fixture.workspaceId]);
    }
  }, 120000);

  it("retries a temporary HTTP failure from PostgreSQL state with stable idempotency key", async () => {
    const fixture = await tenantFixture("retry");
    const keys: string[] = [];
    let calls = 0;
    const receiver = await withReceiver((req, res) => {
      keys.push(String(req.headers["idempotency-key"] ?? ""));
      calls += 1;
      res.writeHead(calls === 1 ? 503 : 200).end();
    });
    try {
      const key = randomUUID();
      const queued = await enqueueFor(fixture, {
        destination: receiver.url,
        payload: { eventId: key, text: "temporary receiver failure" },
        idempotencyKey: key
      });
      const first = await runWithWorkspace(fixture.workspaceId, () => workerBatch(), {
        userId: null, role: null, tenantId: fixture.tenantId, actorType: "system_worker"
      });
      expect(first.retried).toBe(1);
      const waiting = await pool.query(
        "SELECT status, attempts, available_at > now() AS backoff_active FROM outbound_delivery_outbox WHERE id=$1",
        [queued.id]
      );
      expect(waiting.rows[0]).toMatchObject({ status: "pending", attempts: 1, backoff_active: true });
      await pool.query("UPDATE outbound_delivery_outbox SET available_at=now()-interval '1 second' WHERE id=$1", [queued.id]);
      const second = await runWithWorkspace(fixture.workspaceId, () => workerBatch(), {
        userId: null, role: null, tenantId: fixture.tenantId, actorType: "system_worker"
      });
      expect(second.delivered).toBe(1);
      expect(keys).toEqual([key, key]);
      await expect(pool.query("SELECT status, attempts FROM outbound_delivery_outbox WHERE id=$1", [queued.id]))
        .resolves.toMatchObject({ rows: [{ status: "delivered", attempts: 2 }] });
    } finally {
      await new Promise<void>((resolve) => receiver.server.close(() => resolve()));
      await pool.query("DELETE FROM outbound_delivery_outbox WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenants WHERE id=$1", [fixture.tenantId]);
      await pool.query("DELETE FROM workspaces WHERE id=$1", [fixture.workspaceId]);
    }
  });

  it("retries after a real 10-second network timeout and completes on the next attempt", async () => {
    const fixture = await tenantFixture("timeout");
    let calls = 0;
    const keys: string[] = [];
    const receiver = await withReceiver((req, res) => {
      calls += 1;
      keys.push(String(req.headers["idempotency-key"] ?? ""));
      if (calls === 1) {
        setTimeout(() => { if (!res.destroyed) res.writeHead(200).end("late"); }, 11_000);
        return;
      }
      res.writeHead(200).end("ok");
    });
    try {
      const key = randomUUID();
      const queued = await enqueueFor(fixture, {
        destination: receiver.url,
        payload: { eventId: key, text: "real timeout recovery" },
        idempotencyKey: key
      });
      const startedAt = Date.now();
      const first = await runWithWorkspace(fixture.workspaceId, () => workerBatch(), {
        userId: null, role: null, tenantId: fixture.tenantId, actorType: "system_worker"
      });
      const elapsedMs = Date.now() - startedAt;
      expect(elapsedMs).toBeGreaterThanOrEqual(9_000);
      expect(first.retried).toBe(1);
      const waiting = await pool.query(
        "SELECT status, attempts, available_at > now() AS backoff_active FROM outbound_delivery_outbox WHERE id=$1",
        [queued.id]
      );
      expect(waiting.rows[0]).toMatchObject({ status: "pending", attempts: 1, backoff_active: true });
      await pool.query("UPDATE outbound_delivery_outbox SET available_at=now()-interval '1 second' WHERE id=$1", [queued.id]);
      const second = await runWithWorkspace(fixture.workspaceId, () => workerBatch(), {
        userId: null, role: null, tenantId: fixture.tenantId, actorType: "system_worker"
      });
      expect(second.delivered).toBe(1);
      expect(calls).toBe(2);
      expect(keys).toEqual([key, key]);
    } finally {
      await new Promise<void>((resolve) => receiver.server.close(() => resolve()));
      await pool.query("DELETE FROM outbound_delivery_outbox WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenants WHERE id=$1", [fixture.tenantId]);
      await pool.query("DELETE FROM workspaces WHERE id=$1", [fixture.workspaceId]);
    }
  }, 30000);


  it("delivers parallel active Tenant A/B rows only with their own payload and idempotency identity", async () => {
    const a = await tenantFixture("parallel-active-a");
    const b = await tenantFixture("parallel-active-b");
    const received: Array<{ key: string; body: string }> = [];
    const receiver = await withReceiver((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        received.push({
          key: String(req.headers["idempotency-key"] ?? ""),
          body: Buffer.concat(chunks).toString("utf8")
        });
        res.writeHead(200).end("ok");
      });
    });
    try {
      const aKey = randomUUID();
      const bKey = randomUUID();
      const aRow = await enqueueFor(a, {
        destination: receiver.url + "/tenant-a",
        payload: { tenant: "A", marker: "only-tenant-a", eventId: aKey },
        idempotencyKey: aKey,
        secret: "tenant-a-secret"
      });
      const bRow = await enqueueFor(b, {
        destination: receiver.url + "/tenant-b",
        payload: { tenant: "B", marker: "only-tenant-b", eventId: bKey },
        idempotencyKey: bKey,
        secret: "tenant-b-secret"
      });
      // No request Tenant ALS context: the worker must reconstruct each row's own identity.
      const result = await workerBatch({ limit: 2 });
      expect(result).toMatchObject({ claimed: 2, delivered: 2, cancelled: 0 });
      expect(received).toHaveLength(2);
      const aRequest = received.find(item => item.key === aKey);
      const bRequest = received.find(item => item.key === bKey);
      expect(aRequest?.body).toContain("only-tenant-a");
      expect(aRequest?.body).not.toContain("only-tenant-b");
      expect(bRequest?.body).toContain("only-tenant-b");
      expect(bRequest?.body).not.toContain("only-tenant-a");
      const statuses = await pool.query(
        "SELECT id,status FROM outbound_delivery_outbox WHERE id=ANY($1::uuid[]) ORDER BY id",
        [[aRow.id, bRow.id]]
      );
      expect(statuses.rows).toHaveLength(2);
      expect(statuses.rows.every(row => row.status === "delivered")).toBe(true);
    } finally {
      await new Promise<void>((resolve) => receiver.server.close(() => resolve()));
      for (const fixture of [a, b]) {
        await pool.query("DELETE FROM outbound_delivery_outbox WHERE workspace_id=$1", [fixture.workspaceId]);
        await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id=$1", [fixture.workspaceId]);
        await pool.query("DELETE FROM saas_tenants WHERE id=$1", [fixture.tenantId]);
        await pool.query("DELETE FROM workspaces WHERE id=$1", [fixture.workspaceId]);
      }
    }
  });

  it("processes parallel Tenant A/B rows in their own context and cancels delivery after revocation", async () => {
    const a = await tenantFixture("parallel-a");
    const b = await tenantFixture("parallel-b");
    const received: string[] = [];
    const receiver = await withReceiver((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        received.push(Buffer.concat(chunks).toString("utf8"));
        res.writeHead(200).end("ok");
      });
    });
    try {
      const aKey = randomUUID();
      const bKey = randomUUID();
      const aRow = await enqueueFor(a, {
        destination: receiver.url,
        payload: { eventId: aKey, tenant: "A", marker: "tenant-a-payload" },
        idempotencyKey: aKey
      });
      const bRow = await enqueueFor(b, {
        destination: receiver.url,
        payload: { eventId: bKey, tenant: "B", marker: "tenant-b-must-not-send" },
        idempotencyKey: bKey
      });
      await pool.query(
        "UPDATE saas_tenant_workspaces SET mapping_state='pending_review', approved_at=NULL, approved_by=NULL WHERE workspace_id=$1",
        [b.workspaceId]
      );
      const results = await workerBatch({ limit: 2 });
      expect(results.claimed).toBe(2);
      expect(results.delivered).toBe(1);
      expect(results.cancelled).toBe(1);
      expect(received).toHaveLength(1);
      expect(received[0]).toContain("tenant-a-payload");
      expect(received[0]).not.toContain("tenant-b-must-not-send");
      const statuses = await pool.query(
        "SELECT id,status FROM outbound_delivery_outbox WHERE id=ANY($1::uuid[]) ORDER BY id",
        [[aRow.id, bRow.id]]
      );
      expect(statuses.rows.map(row => row.status).sort()).toEqual(["cancelled", "delivered"]);
    } finally {
      await new Promise<void>((resolve) => receiver.server.close(() => resolve()));
      for (const fixture of [a, b]) {
        await pool.query("DELETE FROM outbound_delivery_outbox WHERE workspace_id=$1", [fixture.workspaceId]);
        await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id=$1", [fixture.workspaceId]);
        await pool.query("DELETE FROM saas_tenants WHERE id=$1", [fixture.tenantId]);
        await pool.query("DELETE FROM workspaces WHERE id=$1", [fixture.workspaceId]);
      }
    }
  });

  it("cancels queued delivery when Tenant is suspended before the next attempt", async () => {
    const fixture = await tenantFixture("suspended");
    let calls = 0;
    try {
      const queued = await enqueueFor(fixture, {
        destination: "https://outbox.example.test/suspended",
        payload: { eventId: randomUUID(), marker: "must-not-send-after-suspension" }
      });
      await pool.query(
        "UPDATE saas_tenants SET status='suspended' WHERE id=$1",
        [fixture.tenantId]
      );
      const result = await workerBatch({
        fetchImpl: async () => {
          calls += 1;
          return new Response("unexpected", { status: 200 });
        }
      });
      expect(result.cancelled).toBe(1);
      expect(calls).toBe(0);
      const row = await pool.query("SELECT status FROM outbound_delivery_outbox WHERE id=$1", [queued.id]);
      expect(row.rows[0].status).toBe("cancelled");
    } finally {
      await pool.query("DELETE FROM outbound_delivery_outbox WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenants WHERE id=$1", [fixture.tenantId]);
      await pool.query("DELETE FROM workspaces WHERE id=$1", [fixture.workspaceId]);
    }
  });


  it("fences a stale lease owner when another PostgreSQL worker reclaims the expired claim", async () => {
    const fixture = await tenantFixture("stale-lease");
    const key = randomUUID();
    let firstStarted!: () => void;
    let releaseFirst!: () => void;
    const started = new Promise<void>((resolve) => { firstStarted = resolve; });
    const blocked = new Promise<void>((resolve) => { releaseFirst = resolve; });
    const keys: string[] = [];
    const receiverEffects = new Set<string>();
    let calls = 0;
    const fetchA: typeof fetch = async (_url, init) => {
      calls += 1;
      const idempotencyKey = String((init?.headers as Record<string, string>)["Idempotency-Key"]);
      keys.push(idempotencyKey);
      receiverEffects.add(idempotencyKey);
      firstStarted();
      await blocked;
      return new Response("ok", { status: 200 });
    };
    const fetchB: typeof fetch = async (_url, init) => {
      calls += 1;
      const idempotencyKey = String((init?.headers as Record<string, string>)["Idempotency-Key"]);
      keys.push(idempotencyKey);
      receiverEffects.add(idempotencyKey);
      return new Response("ok", { status: 200 });
    };
    try {
      const queued = await enqueueFor(fixture, {
        destination: "https://outbox.example.test/stale-lease",
        payload: { eventId: key, marker: "stale-claim-fencing" },
        idempotencyKey: key
      });
      const firstWorker = runWithWorkspace(fixture.workspaceId, () => workerBatch({ fetchImpl: fetchA }), {
        userId: null, role: null, tenantId: fixture.tenantId, actorType: "system_worker"
      });
      await started;
      await pool.query(
        "UPDATE outbound_delivery_outbox SET lease_until=now()-interval '1 second' WHERE id=$1",
        [queued.id]
      );
      const recovered = await runWithWorkspace(fixture.workspaceId, () => workerBatch({ fetchImpl: fetchB }), {
        userId: null, role: null, tenantId: fixture.tenantId, actorType: "system_worker"
      });
      expect(recovered).toMatchObject({ claimed: 1, delivered: 1 });
      releaseFirst();
      const stale = await firstWorker;
      expect(stale).toMatchObject({ claimed: 1, delivered: 0, retried: 0 });
      expect(calls).toBe(2);
      expect(keys).toEqual([key, key]);
      expect(receiverEffects.size).toBe(1);
      const final = await pool.query(
        "SELECT status, attempts, lease_owner FROM outbound_delivery_outbox WHERE id=$1",
        [queued.id]
      );
      expect(final.rows[0]).toMatchObject({ status: "delivered", attempts: 2, lease_owner: null });
    } finally {
      releaseFirst?.();
      await pool.query("DELETE FROM outbound_delivery_outbox WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenants WHERE id=$1", [fixture.tenantId]);
      await pool.query("DELETE FROM workspaces WHERE id=$1", [fixture.workspaceId]);
    }
  }, 15_000);

  it("serializes revocation against an in-flight HTTP attempt using Tenant row locks", async () => {
    const fixture = await tenantFixture("fence-race");
    const key = randomUUID();
    let signalStarted!: () => void;
    let releaseFetch!: () => void;
    const started = new Promise<void>((resolve) => { signalStarted = resolve; });
    const blocked = new Promise<void>((resolve) => { releaseFetch = resolve; });
    try {
      await enqueueFor(fixture, {
        destination: "https://outbox.example.test/fenced",
        payload: { eventId: key, marker: "fenced-side-effect" },
        idempotencyKey: key
      });
      const worker = runWithWorkspace(fixture.workspaceId, () => workerBatch({
        fetchImpl: async () => {
          signalStarted();
          await blocked;
          return new Response("ok", { status: 200 });
        }
      }), { userId: null, role: null, tenantId: fixture.tenantId, actorType: "system_worker" });
      await started;
      let revocationCommitted = false;
      const revocation = pool.query(
        "UPDATE saas_tenant_workspaces SET mapping_state='pending_review', approved_at=NULL, approved_by=NULL WHERE workspace_id=$1",
        [fixture.workspaceId]
      ).then((result) => { revocationCommitted = true; return result; });
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(revocationCommitted).toBe(false);
      releaseFetch();
      const result = await worker;
      await revocation;
      expect(result.delivered).toBe(1);
      expect(revocationCommitted).toBe(true);
      const row = await pool.query(
        "SELECT status FROM outbound_delivery_outbox WHERE workspace_id=$1",
        [fixture.workspaceId]
      );
      expect(row.rows[0]?.status).toBe("delivered");
    } finally {
      releaseFetch?.();
      await pool.query("DELETE FROM outbound_delivery_outbox WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenants WHERE id=$1", [fixture.tenantId]);
      await pool.query("DELETE FROM workspaces WHERE id=$1", [fixture.workspaceId]);
    }
  }, 15_000);

  it("recovers export delivery after startup and after a sender crash before PostgreSQL ACK", async () => {
    const fixture = await tenantFixture("export");
    const keys: string[] = [];
    const sideEffects = new Set<string>();
    let calls = 0;
    const receiver = await withReceiver((req, res) => {
      calls += 1;
      const key = String(req.headers["idempotency-key"] ?? "");
      keys.push(key);
      sideEffects.add(key);
      res.writeHead(200).end();
    });
    try {
      // Case 1: the row is committed by the original process, then a fresh process starts
      // and the startup poller delivers it before any prior sender attempt.
      const firstExportId = randomUUID();
      const first = await enqueueFor(fixture, {
        kind: "export",
        destination: receiver.url,
        secret: "export-secret",
        payload: { exportId: firstExportId, count: 1, leads: [{ id: "synthetic-lead-before-restart" }] },
        idempotencyKey: firstExportId
      });
      expect((await pool.query("SELECT status FROM outbound_delivery_outbox WHERE id=$1", [first.id])).rows[0].status).toBe("pending");
      await runFreshSender("normal", fixture, first.id);
      expect((await pool.query("SELECT status,attempts FROM outbound_delivery_outbox WHERE id=$1", [first.id])).rows[0])
        .toMatchObject({ status: "delivered", attempts: 1 });

      // Case 2: a second fresh sender is killed after receiver acceptance but before its DB ACK.
      const exportId = randomUUID();
      const queued = await enqueueFor(fixture, {
        kind: "export",
        destination: receiver.url,
        secret: "export-secret",
        payload: { exportId, count: 2, leads: [{ id: "synthetic-lead-a" }, { id: "synthetic-lead-b" }] },
        idempotencyKey: exportId
      });
      let crashStatus = 0;
      try {
        await runFreshSender("crash-after-send", fixture, queued.id);
      } catch (error) {
        crashStatus = Number((error as { status?: number }).status ?? 0);
      }
      expect(crashStatus).not.toBe(0);
      const crashed = await pool.query(
        "SELECT status, attempts, lease_owner FROM outbound_delivery_outbox WHERE id=$1",
        [queued.id]
      );
      expect(crashed.rows[0]).toMatchObject({ status: "processing", attempts: 1 });
      expect(crashed.rows[0].lease_owner).toBeTruthy();
      expect(calls).toBe(2);

      await pool.query(
        "UPDATE outbound_delivery_outbox SET lease_until=now()-interval '1 second' WHERE id=$1",
        [queued.id]
      );
      await runFreshSender("normal", fixture, queued.id);
      expect((await pool.query("SELECT status,attempts FROM outbound_delivery_outbox WHERE id=$1", [queued.id])).rows[0])
        .toMatchObject({ status: "delivered", attempts: 2 });
      expect(calls).toBe(3);
      expect(keys).toEqual([firstExportId, exportId, exportId]);
      expect(sideEffects.size).toBe(2);
      const { getLastDeliveredExportAt } = await import("@/lib/server/outbox");
      const durableCursor = await runWithWorkspace(fixture.workspaceId, () => getLastDeliveredExportAt(), {
        userId: null, role: null, tenantId: fixture.tenantId, actorType: "system_worker"
      });
      expect(durableCursor).toBeGreaterThan(0);
    } finally {
      await new Promise<void>((resolve) => receiver.server.close(() => resolve()));
      await pool.query("DELETE FROM outbound_delivery_outbox WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenants WHERE id=$1", [fixture.tenantId]);
      await pool.query("DELETE FROM workspaces WHERE id=$1", [fixture.workspaceId]);
    }
  }, 120_000);


  it("routes Tenant event bus webhooks through a committed outbox row before fetch", async () => {
    const fixture = await tenantFixture("event-bus");
    const { writeEventsBlock } = await import("@/lib/server/secrets");
    const { emitEvent } = await import("@/lib/server/events/bus");
    let sawCommittedRow = false;
    const fakeFetch: typeof fetch = async () => {
      const rows = await pool.query(
        "SELECT status, payload_ciphertext FROM outbound_delivery_outbox WHERE workspace_id=$1 AND kind='webhook'",
        [fixture.workspaceId]
      );
      expect(rows.rows).toHaveLength(1);
      expect(["processing", "delivered"]).toContain(rows.rows[0].status);
      expect(String(rows.rows[0].payload_ciphertext)).not.toContain("event-bus-payload");
      sawCommittedRow = true;
      return new Response("ok", { status: 200 });
    };
    try {
      await runWithWorkspace(fixture.workspaceId, async () => {
        writeEventsBlock({
          toggles: { "lead.created": { bell: false, webhook: true } },
          webhooks: { enabled: true, urls: ["https://outbox.example.test/hook"], secret: "event-secret" }
        });
        await emitEvent("lead.created", { text: "event-bus-payload", fetchImpl: fakeFetch });
      }, { userId: null, role: null, tenantId: fixture.tenantId, actorType: "system_worker" });
      for (let attempt = 0; attempt < 100; attempt += 1) {
        const row = await pool.query(
          "SELECT status FROM outbound_delivery_outbox WHERE workspace_id=$1 AND kind='webhook'",
          [fixture.workspaceId]
        );
        if (row.rows[0]?.status === "delivered") break;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      const row = await pool.query(
        "SELECT status, attempts FROM outbound_delivery_outbox WHERE workspace_id=$1 AND kind='webhook'",
        [fixture.workspaceId]
      );
      expect(sawCommittedRow).toBe(true);
      expect(row.rows).toEqual([{ status: "delivered", attempts: 1 }]);
    } finally {
      await pool.query("DELETE FROM outbound_delivery_outbox WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenants WHERE id=$1", [fixture.tenantId]);
      await pool.query("DELETE FROM workspaces WHERE id=$1", [fixture.workspaceId]);
    }
  });

  it("routes Tenant export settings through the same committed outbox before HTTP", async () => {
    const fixture = await tenantFixture("export-api");
    const { writeOutboundBlock } = await import("@/lib/server/hooks");
    const { sendOutboundExport } = await import("@/lib/server/outbound");
    let sawCommittedRow = false;
    const fakeFetch: typeof fetch = async (_url, init) => {
      const rows = await pool.query(
        "SELECT status, payload_ciphertext, secret_ciphertext FROM outbound_delivery_outbox WHERE workspace_id=$1 AND kind='export'",
        [fixture.workspaceId]
      );
      expect(rows.rows).toHaveLength(1);
      expect(rows.rows[0].status).toBe("processing");
      expect(String(rows.rows[0].payload_ciphertext)).not.toContain("leads");
      expect(String(rows.rows[0].secret_ciphertext)).not.toContain("export-secret");
      expect((init?.headers as Record<string, string>)["Idempotency-Key"]).toBeTruthy();
      sawCommittedRow = true;
      return new Response("ok", { status: 200 });
    };
    try {
      await runWithWorkspace(fixture.workspaceId, async () => {
        writeOutboundBlock({
          url: "https://outbox.example.test/export",
          secret: "export-secret",
          intervalHours: 0,
          updatedAt: Date.now()
        });
        const result = await sendOutboundExport(fakeFetch);
        expect(result.ok).toBe(true);
      }, { userId: null, role: null, tenantId: fixture.tenantId, actorType: "system_worker" });
      expect(sawCommittedRow).toBe(true);
      const row = await pool.query(
        "SELECT status, attempts FROM outbound_delivery_outbox WHERE workspace_id=$1 AND kind='export'",
        [fixture.workspaceId]
      );
      expect(row.rows).toEqual([{ status: "delivered", attempts: 1 }]);
    } finally {
      await pool.query("DELETE FROM outbound_delivery_outbox WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id=$1", [fixture.workspaceId]);
      await pool.query("DELETE FROM saas_tenants WHERE id=$1", [fixture.tenantId]);
      await pool.query("DELETE FROM workspaces WHERE id=$1", [fixture.workspaceId]);
    }
  });

});
