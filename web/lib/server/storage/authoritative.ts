import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { ensureWorkspaceRow } from "./pg-migrations";

export class StorageVersionConflictError extends Error {
  readonly code = "storage_version_conflict";
  constructor(readonly expectedVersion: number, message = "Storage document version changed") {
    super(message);
    this.name = "StorageVersionConflictError";
  }
}
export class StorageIdempotencyConflictError extends Error {
  readonly code = "storage_idempotency_conflict";
  constructor() {
    super("Operation id was already used with a different request hash");
    this.name = "StorageIdempotencyConflictError";
  }
}
export class StorageCommitOutcomeUnknownError extends Error {
  readonly code = "storage_commit_outcome_unknown";
  constructor(readonly operationId: string, cause: unknown) {
    super("PostgreSQL COMMIT outcome is unknown; retry with the same operation id to resolve the receipt", { cause });
    this.name = "StorageCommitOutcomeUnknownError";
  }
}

export interface AuthoritativeMutation {
  workspaceId: string;
  operationId: string;
  requestHash: string;
}
export interface SearchProjection {
  key: string;
  type: string;
  refId: string;
  title: string;
  body: string;
  section: string;
  typeLabel: string;
}
export interface AuthoritativeStorage {
  mutate<T>(input: AuthoritativeMutation, work: (client: PoolClient) => Promise<T>): Promise<{ value: T; replayed: boolean }>;
  readDocument<T>(workspaceId: string, namespace: string, key: string): Promise<{ value: T; version: number } | null>;
  writeDocument<T>(input: AuthoritativeMutation & { namespace: string; key: string; expectedVersion: number; value: T; search?: SearchProjection | null }): Promise<{ version: number; replayed: boolean }>;
  putBlob(input: AuthoritativeMutation & { blobId: string; bytes: Buffer; mime?: string | null; ownerType: string; ownerId: string }): Promise<{ sha256: string; replayed: boolean }>;
  readBlob(workspaceId: string, blobId: string): Promise<{ bytes: Buffer; mime: string | null } | null>;
  releaseBlobReference(input: AuthoritativeMutation & { blobId: string; ownerType: string; ownerId: string; graceSeconds?: number }): Promise<{ queued: boolean; replayed: boolean }>;
  sweepBlobGc(workspaceId: string, limit?: number): Promise<number>;
  enqueueSearch(input: AuthoritativeMutation & { document: SearchProjection | null; documentKey: string }): Promise<{ queued: boolean; replayed: boolean }>;
  processSearchOutbox(workspaceId: string, workerId: string, limit?: number): Promise<number>;
  search(workspaceId: string, query: string, limit?: number): Promise<SearchProjection[]>;
}

const SHA256 = /^[a-f0-9]{64}$/;
const safeLimit = (value: number | undefined, fallback: number, max: number): number =>
  Number.isInteger(value) ? Math.min(Math.max(value as number, 1), max) : fallback;

export function createAuthoritativeStorage(pool: Pool, ensureReady: () => Promise<void> = async () => undefined, assertWorkspace: (workspaceId: string) => void = () => undefined): AuthoritativeStorage {
  const mutate = async <T>(input: AuthoritativeMutation, work: (client: PoolClient) => Promise<T>) => {
    if (!input.workspaceId.trim() || !input.operationId.trim() || !SHA256.test(input.requestHash)) {
      throw new Error("Invalid authoritative mutation identity");
    }
    assertWorkspace(input.workspaceId);
    await ensureReady();
    const client = await pool.connect();
    let transactionOpen = false;
    let commitAttempted = false;
    try {
      await client.query("BEGIN");
      transactionOpen = true;
      await ensureWorkspaceRow(client, input.workspaceId);
      await client.query(
        "INSERT INTO storage_operation_receipts(workspace_id,operation_id,request_hash) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
        [input.workspaceId, input.operationId, input.requestHash]
      );
      const receipt = await client.query<{ request_hash: string; response: { value: T } | null }>(
        "SELECT request_hash,response FROM storage_operation_receipts WHERE workspace_id=$1 AND operation_id=$2 FOR UPDATE",
        [input.workspaceId, input.operationId]
      );
      const row = receipt.rows[0];
      if (!row) throw new Error("Idempotency receipt disappeared inside transaction");
      if (row.request_hash !== input.requestHash) throw new StorageIdempotencyConflictError();
      if (row.response !== null) {
        commitAttempted = true;
        await client.query("COMMIT");
        transactionOpen = false;
        return { value: row.response.value, replayed: true };
      }
      const value = await work(client);
      await client.query(
        "UPDATE storage_operation_receipts SET response=$3::jsonb, committed_at=now() WHERE workspace_id=$1 AND operation_id=$2",
        [input.workspaceId, input.operationId, JSON.stringify({ value })]
      );
      commitAttempted = true;
      await client.query("COMMIT");
      transactionOpen = false;
      return { value, replayed: false };
    } catch (error) {
      if (commitAttempted) throw new StorageCommitOutcomeUnknownError(input.operationId, error);
      if (transactionOpen) {
        try { await client.query("ROLLBACK"); } catch { /* preserve original failure */ }
      }
      throw error;
    } finally {
      client.release();
    }
  };

  return {
    mutate,
    async readDocument<T>(workspaceId: string, namespace: string, key: string) {
      assertWorkspace(workspaceId);
      await ensureReady();
      const result = await pool.query<{ body: T; version: string }>(
        "SELECT body,version FROM storage_documents WHERE workspace_id=$1 AND namespace=$2 AND document_key=$3",
        [workspaceId, namespace, key]
      );
      const row = result.rows[0];
      return row ? { value: row.body, version: Number(row.version) } : null;
    },
    async writeDocument<T>(input: AuthoritativeMutation & { namespace: string; key: string; expectedVersion: number; value: T; search?: SearchProjection | null }) {
      const result = await mutate(input, async (client) => {
        const written = await client.query<{ version: string }>(
          `INSERT INTO storage_documents(workspace_id,namespace,document_key,body,version,last_operation_id)
           SELECT $1,$2,$3,$4::jsonb,1,$5
           WHERE $6=0 OR EXISTS (
             SELECT 1 FROM storage_documents existing
             WHERE existing.workspace_id=$1 AND existing.namespace=$2 AND existing.document_key=$3
           )
           ON CONFLICT(workspace_id,namespace,document_key) DO UPDATE
             SET body=EXCLUDED.body, version=storage_documents.version+1,
                 last_operation_id=EXCLUDED.last_operation_id, updated_at=now()
             WHERE storage_documents.version=$6
           RETURNING version`,
          [input.workspaceId, input.namespace, input.key, JSON.stringify(input.value), input.operationId, input.expectedVersion]
        );
        if (!written.rows[0]) throw new StorageVersionConflictError(input.expectedVersion);
        if (input.search !== undefined) {
          await client.query(
            `INSERT INTO storage_search_outbox(workspace_id,document_key,operation_id,action,payload)
             VALUES($1,$2,$3,$4,$5::jsonb) ON CONFLICT(workspace_id,document_key,operation_id) DO NOTHING`,
            [input.workspaceId, input.search?.key ?? input.key, input.operationId, input.search ? "upsert" : "delete", input.search ? JSON.stringify(input.search) : null]
          );
        }
        return Number(written.rows[0].version);
      });
      return { version: result.value, replayed: result.replayed };
    },
    async putBlob(input: AuthoritativeMutation & { blobId: string; bytes: Buffer; mime?: string | null; ownerType: string; ownerId: string }) {
      const digest = createHash("sha256").update(input.bytes).digest("hex");
      if (digest !== input.blobId || !SHA256.test(input.blobId)) throw new Error("Blob id must equal SHA-256(bytes)");
      const result = await mutate(input, async (client) => {
        await client.query(
          "INSERT INTO storage_blob_objects(workspace_id,blob_id,sha256,bytes,mime) VALUES($1,$2,$2,$3,$4) ON CONFLICT(workspace_id,blob_id) DO NOTHING",
          [input.workspaceId, input.blobId, input.bytes, input.mime ?? null]
        );
        const stored = await client.query<{ sha256: string }>(
          "SELECT sha256 FROM storage_blob_objects WHERE workspace_id=$1 AND blob_id=$2 FOR UPDATE",
          [input.workspaceId, input.blobId]
        );
        if (stored.rows[0]?.sha256 !== digest) throw new Error("Content-addressed blob hash mismatch");
        await client.query(
          "INSERT INTO storage_blob_references(workspace_id,owner_type,owner_id,blob_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
          [input.workspaceId, input.ownerType, input.ownerId, input.blobId]
        );
        await client.query("DELETE FROM storage_blob_gc_queue WHERE workspace_id=$1 AND blob_id=$2", [input.workspaceId, input.blobId]);
        return digest;
      });
      return { sha256: result.value, replayed: result.replayed };
    },
    async readBlob(workspaceId: string, blobId: string) {
      assertWorkspace(workspaceId);
      await ensureReady();
      const result = await pool.query<{ bytes: Buffer; mime: string | null }>(
        "SELECT bytes,mime FROM storage_blob_objects WHERE workspace_id=$1 AND blob_id=$2",
        [workspaceId, blobId]
      );
      return result.rows[0] ?? null;
    },
    async releaseBlobReference(input: AuthoritativeMutation & { blobId: string; ownerType: string; ownerId: string; graceSeconds?: number }) {
      const result = await mutate(input, async (client) => {
        await client.query(
          "DELETE FROM storage_blob_references WHERE workspace_id=$1 AND owner_type=$2 AND owner_id=$3 AND blob_id=$4",
          [input.workspaceId, input.ownerType, input.ownerId, input.blobId]
        );
        const grace = Math.max(60, Math.min(Math.floor(input.graceSeconds ?? 86400), 2592000));
        await client.query(
          `INSERT INTO storage_blob_gc_queue(workspace_id,blob_id,gc_after)
           SELECT $1,$2,now()+($3::int * interval '1 second')
           WHERE EXISTS (SELECT 1 FROM storage_blob_objects WHERE workspace_id=$1 AND blob_id=$2)
           ON CONFLICT(workspace_id,blob_id) DO UPDATE SET gc_after=GREATEST(storage_blob_gc_queue.gc_after,EXCLUDED.gc_after)`,
          [input.workspaceId, input.blobId, grace]
        );
        return true;
      });
      return { queued: result.value, replayed: result.replayed };
    },
    async sweepBlobGc(workspaceId: string, limit = 100) {
      assertWorkspace(workspaceId);
      await ensureReady();
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const due = await client.query<{ blob_id: string }>(
          `SELECT q.blob_id FROM storage_blob_gc_queue q
           WHERE q.workspace_id=$1 AND q.gc_after<=now()
             AND NOT EXISTS (SELECT 1 FROM storage_blob_references r WHERE r.workspace_id=q.workspace_id AND r.blob_id=q.blob_id)
           ORDER BY q.gc_after LIMIT $2 FOR UPDATE SKIP LOCKED`,
          [workspaceId, safeLimit(limit, 100, 1000)]
        );
        for (const row of due.rows) {
          await client.query(
            "DELETE FROM storage_blob_objects o WHERE o.workspace_id=$1 AND o.blob_id=$2 AND NOT EXISTS (SELECT 1 FROM storage_blob_references r WHERE r.workspace_id=o.workspace_id AND r.blob_id=o.blob_id)",
            [workspaceId, row.blob_id]
          );
          await client.query("DELETE FROM storage_blob_gc_queue WHERE workspace_id=$1 AND blob_id=$2", [workspaceId, row.blob_id]);
        }
        await client.query("COMMIT");
        return due.rowCount ?? 0;
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch { /* preserve original */ }
        throw error;
      } finally { client.release(); }
    },
    async enqueueSearch(input: AuthoritativeMutation & { document: SearchProjection | null; documentKey: string }) {
      const result = await mutate(input, async (client) => {
        await client.query(
          `INSERT INTO storage_search_outbox(workspace_id,document_key,operation_id,action,payload)
           VALUES($1,$2,$3,$4,$5::jsonb) ON CONFLICT(workspace_id,document_key,operation_id) DO NOTHING`,
          [input.workspaceId, input.documentKey, input.operationId, input.document ? "upsert" : "delete", input.document ? JSON.stringify(input.document) : null]
        );
        return true;
      });
      return { queued: result.value, replayed: result.replayed };
    },
    async processSearchOutbox(workspaceId: string, workerId: string, limit = 100) {
      assertWorkspace(workspaceId);
      await ensureReady();
      if (!workerId.trim()) throw new Error("Search worker id is required");
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const pending = await client.query<{ id: string; workspace_id: string; document_key: string; action: string; payload: SearchProjection | null }>(
          `SELECT current.id,current.workspace_id,current.document_key,current.action,current.payload
           FROM storage_search_outbox current
           WHERE current.workspace_id=$1 AND current.processed_at IS NULL
             AND NOT EXISTS (
               SELECT 1 FROM storage_search_outbox earlier
               WHERE earlier.workspace_id=current.workspace_id
                 AND earlier.document_key=current.document_key
                 AND earlier.processed_at IS NULL
                 AND earlier.id < current.id
             )
           ORDER BY current.id LIMIT $2 FOR UPDATE SKIP LOCKED`,
          [workspaceId, safeLimit(limit, 100, 1000)]
        );
        for (const row of pending.rows) {
          if (row.action === "delete") {
            await client.query("DELETE FROM storage_search_documents WHERE workspace_id=$1 AND document_key=$2", [row.workspace_id, row.document_key]);
          } else if (row.payload) {
            const d = row.payload;
            await client.query(
              `INSERT INTO storage_search_documents(workspace_id,document_key,type,ref_id,title,body,section,type_label)
               VALUES($1,$2,$3,$4,$5,$6,$7,$8)
               ON CONFLICT(workspace_id,document_key) DO UPDATE SET
                 type=EXCLUDED.type,ref_id=EXCLUDED.ref_id,title=EXCLUDED.title,body=EXCLUDED.body,
                 section=EXCLUDED.section,type_label=EXCLUDED.type_label,updated_at=now()`,
              [row.workspace_id, row.document_key, d.type, d.refId, d.title, d.body, d.section, d.typeLabel]
            );
          }
          await client.query("UPDATE storage_search_outbox SET processed_at=now() WHERE id=$1", [row.id]);
        }
        await client.query("COMMIT");
        return pending.rowCount ?? 0;
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch { /* preserve original */ }
        throw error;
      } finally { client.release(); }
    },
    async search(workspaceId: string, query: string, limit = 20) {
      assertWorkspace(workspaceId);
      await ensureReady();
      const result = await pool.query<SearchProjection>(
        `SELECT document_key AS key,type,ref_id AS "refId",title,body,section,type_label AS "typeLabel"
         FROM storage_search_documents
         WHERE workspace_id=$1 AND tsv @@ plainto_tsquery('russian',$2)
         ORDER BY ts_rank(tsv,plainto_tsquery('russian',$2)) DESC LIMIT $3`,
        [workspaceId, query, safeLimit(limit, 20, 100)]
      );
      return result.rows;
    }
  };
}
