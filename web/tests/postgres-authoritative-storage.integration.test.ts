import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { ensureWorkspaceRow, migratePostgres } from "@/lib/server/storage/pg-migrations";
import { migrateAuthoritativeStorage } from "@/lib/server/storage/authoritative-migrations";
import { createAuthoritativeStorage, StorageIdempotencyConflictError, StorageVersionConflictError } from "@/lib/server/storage/authoritative";

const URL = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? "";
const REQUIRED = process.env.AIWS_PG_LIVE_REQUIRED === "1";
if (REQUIRED && !URL) throw new Error("P0-E requires TEST_DATABASE_URL/DATABASE_URL");
const liveSuite = describe.skipIf(!URL);
let pool: Pool | null = null;
let peerPool: Pool | null = null;
let workspaceId = "";
let storage: ReturnType<typeof createAuthoritativeStorage> | null = null;
let storagePeer: ReturnType<typeof createAuthoritativeStorage> | null = null;

liveSuite("P0-E authoritative PostgreSQL storage (live PG16/PG17)", () => {
  beforeAll(async () => {
    pool = new Pool({ connectionString: URL, max: 8 });
    peerPool = new Pool({ connectionString: URL, max: 4 });
    await pool.query("SELECT 1");
    // Two independent pools race the same additive migration; advisory locking must serialize them.
    await Promise.all([
      (async () => { await migratePostgres(pool!); await migrateAuthoritativeStorage(pool!); })(),
      (async () => { await migratePostgres(peerPool!); await migrateAuthoritativeStorage(peerPool!); })()
    ]);
    const schema = await pool.query("SELECT version FROM storage_schema_migrations WHERE version=1");
    expect(schema.rowCount).toBe(1);
    workspaceId = "p0e-vitest-" + randomUUID();
    await ensureWorkspaceRow(pool, workspaceId);
    storage = createAuthoritativeStorage(pool);
    storagePeer = createAuthoritativeStorage(peerPool);
  }, 30000);

  afterAll(async () => {
    if (pool) {
      if (workspaceId) await pool.query("DELETE FROM workspaces WHERE id=$1", [workspaceId]).catch(() => undefined);
      await pool.end();
      await peerPool?.end();
    }
  });

  it("uses compare-and-swap versions and rejects stale writers", async () => {
    if (!storage || !storagePeer) throw new Error("P0-E live PostgreSQL storage was not initialized");
    const hash = createHash("sha256").update("v1").digest("hex");
    const first = await storage.writeDocument({ workspaceId, operationId: randomUUID(), requestHash: hash, namespace: "test", key: "doc", expectedVersion: 0, value: { value: 1 } });
    expect(first.version).toBe(1);
    const results = await Promise.all([
      storage.writeDocument({ workspaceId, operationId: randomUUID(), requestHash: createHash("sha256").update("a").digest("hex"), namespace: "test", key: "doc", expectedVersion: 1, value: { value: "a" } }).then(value => ({ status: "fulfilled" as const, value }), error => ({ status: "rejected" as const, error })),
      storagePeer!.writeDocument({ workspaceId, operationId: randomUUID(), requestHash: createHash("sha256").update("b").digest("hex"), namespace: "test", key: "doc", expectedVersion: 1, value: { value: "b" } }).then(value => ({ status: "fulfilled" as const, value }), error => ({ status: "rejected" as const, error }))
    ]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find(result => result.status === "rejected");
    expect(rejected?.status === "rejected" ? rejected.error : null).toBeInstanceOf(StorageVersionConflictError);
    expect(await storage.readDocument(workspaceId, "test", "doc")).toMatchObject({ version: 2 });
  });

  it("rejects creation with a non-zero expected version", async () => {
    if (!storage) throw new Error("P0-E live PostgreSQL storage was not initialized");
    const key = "missing-" + randomUUID();
    await expect(storage.writeDocument({
      workspaceId,
      operationId: randomUUID(),
      requestHash: createHash("sha256").update("invalid-create-version").digest("hex"),
      namespace: "test",
      key,
      expectedVersion: 7,
      value: { shouldNotExist: true }
    })).rejects.toBeInstanceOf(StorageVersionConflictError);
    expect(await storage.readDocument(workspaceId, "test", key)).toBeNull();
  });

  it("replays idempotent operations and rejects request-hash reuse", async () => {
    if (!storage) return;
    const operationId = randomUUID();
    const requestHash = createHash("sha256").update("stable payload").digest("hex");
    let effects = 0;
    const input = { workspaceId, operationId, requestHash };
    const first = await storage.mutate(input, async () => ({ effect: ++effects }));
    const replay = await storagePeer!.mutate(input, async () => ({ effect: ++effects }));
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
    await storagePeer!.putBlob({ workspaceId, operationId: randomUUID(), requestHash: createHash("sha256").update("blob-put-peer").digest("hex"), blobId, bytes, mime: "text/plain", ownerType: "test", ownerId: "owner-b" });
    await storage.releaseBlobReference({ workspaceId, operationId: randomUUID(), requestHash: createHash("sha256").update("blob-release-a").digest("hex"), blobId, ownerType: "test", ownerId: "owner-a", graceSeconds: 60 });
    await pool!.query("UPDATE storage_blob_gc_queue SET gc_after=now()-interval '1 second' WHERE workspace_id=$1 AND blob_id=$2", [workspaceId, blobId]);
    expect(await storage.sweepBlobGc(workspaceId)).toBe(0); // peer reference protects the shared object
    expect((await storagePeer!.readBlob(workspaceId, blobId))?.bytes.toString()).toBe("p0e-shared-blob");
    await storagePeer!.releaseBlobReference({ workspaceId, operationId: randomUUID(), requestHash: createHash("sha256").update("blob-release-b").digest("hex"), blobId, ownerType: "test", ownerId: "owner-b", graceSeconds: 60 });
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
    const projected = await Promise.all([storage.processSearchOutbox(workspaceId, "vitest-worker"), storagePeer!.processSearchOutbox(workspaceId, "peer-worker")]);
    expect(projected.reduce((sum, count) => sum + count, 0)).toBe(1);
    expect(await storage.search(workspaceId, "тарифы")).toHaveLength(1);
    await storage.writeDocument({ workspaceId, operationId: randomUUID(), requestHash: createHash("sha256").update("delete-search-doc").digest("hex"), namespace: "search-source", key: document.key, expectedVersion: 1, value: { deleted: true }, search: null });
    expect(await storage.processSearchOutbox(workspaceId, "vitest-worker")).toBe(1);
    expect(await storage.search(workspaceId, "тарифы")).toHaveLength(0);
  });

  it("preserves per-document order when concurrent search workers drain newer events", async () => {
    if (!storage || !storagePeer) throw new Error("P0-E live PostgreSQL storage was not initialized");
    const key = "ordered-search-" + randomUUID();
    const older = { key, type: "article", refId: key, title: "Старая версия", body: "old projection", section: "kb", typeLabel: "Статья" };
    const newer = { ...older, title: "Новая версия", body: "new projection" };
    await storage.enqueueSearch({
      workspaceId, operationId: randomUUID(),
      requestHash: createHash("sha256").update("ordered-old-" + key).digest("hex"),
      documentKey: key, document: older
    });
    await storage.enqueueSearch({
      workspaceId, operationId: randomUUID(),
      requestHash: createHash("sha256").update("ordered-new-" + key).digest("hex"),
      documentKey: key, document: newer
    });
    await Promise.all([
      storage.processSearchOutbox(workspaceId, "ordered-worker-a"),
      storagePeer.processSearchOutbox(workspaceId, "ordered-worker-b")
    ]);
    await storage.processSearchOutbox(workspaceId, "ordered-worker-c");
    const projected = await pool!.query("SELECT title,body FROM storage_search_documents WHERE workspace_id=$1 AND document_key=$2", [workspaceId, key]);
    expect(projected.rows).toEqual([{ title: "Новая версия", body: "new projection" }]);
  });
});
