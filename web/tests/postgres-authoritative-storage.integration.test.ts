import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { ensureWorkspaceRow, migratePostgres } from "@/lib/server/storage/pg-migrations";
import { createAuthoritativeStorage, StorageIdempotencyConflictError, StorageVersionConflictError } from "@/lib/server/storage/authoritative";

const URL = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? "";
const REQUIRED = process.env.AIWS_PG_LIVE_REQUIRED === "1";
let pool: Pool | null = null;
let workspaceId = "";
let storage: ReturnType<typeof createAuthoritativeStorage> | null = null;

describe("P0-E authoritative PostgreSQL storage (live PG16/PG17)", () => {
  beforeAll(async () => {
    if (!URL) {
      if (REQUIRED) throw new Error("P0-E requires TEST_DATABASE_URL/DATABASE_URL");
      return;
    }
    pool = new Pool({ connectionString: URL, max: 8 });
    await pool.query("SELECT 1");
    await migratePostgres(pool);
    workspaceId = "p0e-vitest-" + randomUUID();
    await ensureWorkspaceRow(pool, workspaceId);
    storage = createAuthoritativeStorage(pool);
  }, 30000);

  afterAll(async () => {
    if (pool) {
      if (workspaceId) await pool.query("DELETE FROM workspaces WHERE id=$1", [workspaceId]).catch(() => undefined);
      await pool.end();
    }
  });

  it("uses compare-and-swap versions and rejects stale writers", async () => {
    if (!storage) return;
    const hash = createHash("sha256").update("v1").digest("hex");
    const first = await storage.writeDocument({ workspaceId, operationId: randomUUID(), requestHash: hash, namespace: "test", key: "doc", expectedVersion: 0, value: { value: 1 } });
    expect(first.version).toBe(1);
    const [a, b] = await Promise.all([
      storage.writeDocument({ workspaceId, operationId: randomUUID(), requestHash: createHash("sha256").update("a").digest("hex"), namespace: "test", key: "doc", expectedVersion: 1, value: { value: "a" } }),
      storage.writeDocument({ workspaceId, operationId: randomUUID(), requestHash: createHash("sha256").update("b").digest("hex"), namespace: "test", key: "doc", expectedVersion: 1, value: { value: "b" } }).catch(e => e)
    ]);
    expect(a.version).toBe(2);
    expect(b).toBeInstanceOf(StorageVersionConflictError);
    expect(await storage.readDocument(workspaceId, "test", "doc")).toMatchObject({ version: 2 });
  });

  it("replays idempotent operations and rejects request-hash reuse", async () => {
    if (!storage) return;
    const operationId = randomUUID();
    const requestHash = createHash("sha256").update("stable payload").digest("hex");
    let effects = 0;
    const input = { workspaceId, operationId, requestHash };
    const first = await storage.mutate(input, async () => ({ effect: ++effects }));
    const replay = await storage.mutate(input, async () => ({ effect: ++effects }));
    expect(first).toMatchObject({ value: { effect: 1 }, replayed: false });
    expect(replay).toMatchObject({ value: { effect: 1 }, replayed: true });
    expect(effects).toBe(1);
    await expect(storage.mutate({ ...input, requestHash: "b".repeat(64) }, async () => null)).rejects.toBeInstanceOf(StorageIdempotencyConflictError);
  });

  it("stores blobs by content hash, protects references and collects only after grace", async () => {
    if (!storage) return;
    const bytes = Buffer.from("p0e-shared-blob");
    const blobId = createHash("sha256").update(bytes).digest("hex");
    await storage.putBlob({ workspaceId, operationId: randomUUID(), requestHash: createHash("sha256").update("blob-put").digest("hex"), blobId, bytes, mime: "text/plain", ownerType: "test", ownerId: "owner-a" });
    await storage.releaseBlobReference({ workspaceId, operationId: randomUUID(), requestHash: createHash("sha256").update("blob-release").digest("hex"), blobId, ownerType: "test", ownerId: "owner-a", graceSeconds: 60 });
    expect(await storage.sweepBlobGc(workspaceId)).toBe(0);
    expect((await storage.readBlob(workspaceId, blobId))?.bytes.toString()).toBe("p0e-shared-blob");
    await pool!.query("UPDATE storage_blob_gc_queue SET gc_after=now()-interval '1 second' WHERE workspace_id=$1 AND blob_id=$2", [workspaceId, blobId]);
    expect(await storage.sweepBlobGc(workspaceId)).toBe(1);
    expect(await storage.readBlob(workspaceId, blobId)).toBeNull();
  });

  it("projects search through a durable transactional outbox", async () => {
    if (!storage) return;
    const operationId = randomUUID();
    const requestHash = createHash("sha256").update("search-doc").digest("hex");
    const document = { key: "search-1", type: "article", refId: "article-1", title: "Тарифы", body: "Стоимость тарифов и обслуживания", section: "kb", typeLabel: "Статья" };
    await storage.writeDocument({ workspaceId, operationId, requestHash, namespace: "search-source", key: document.key, expectedVersion: 0, value: document, search: document });
    expect(await storage.search(workspaceId, "тарифы")).toHaveLength(0);
    expect(await storage.processSearchOutbox(workspaceId, "vitest-worker")).toBe(1);
    expect(await storage.search(workspaceId, "тарифы")).toHaveLength(1);
    await storage.writeDocument({ workspaceId, operationId: randomUUID(), requestHash: createHash("sha256").update("delete-search-doc").digest("hex"), namespace: "search-source", key: document.key, expectedVersion: 1, value: { deleted: true }, search: null });
    expect(await storage.processSearchOutbox(workspaceId, "vitest-worker")).toBe(1);
    expect(await storage.search(workspaceId, "тарифы")).toHaveLength(0);
  });
});
