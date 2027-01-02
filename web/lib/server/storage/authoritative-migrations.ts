import type { Pool } from "pg";

/**
 * Additive P0-E storage schema, isolated from the legacy snapshot schema version.
 * The migration lock is database-scoped, so independent application processes serialize DDL.
 */
const LOCK_NAMESPACE = 1095325523; // "AIWS"
const LOCK_ID = 2;
const VERSION = 1;

const statements = [
  "CREATE TABLE IF NOT EXISTS storage_schema_migrations (version INTEGER PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())",
  "CREATE TABLE IF NOT EXISTS storage_operation_receipts (workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, operation_id TEXT NOT NULL CHECK (length(btrim(operation_id)) BETWEEN 1 AND 200), request_hash TEXT NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'), response JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), committed_at TIMESTAMPTZ, PRIMARY KEY (workspace_id, operation_id), CHECK ((response IS NULL AND committed_at IS NULL) OR (response IS NOT NULL AND committed_at IS NOT NULL)))",
  "CREATE TABLE IF NOT EXISTS storage_documents (workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, namespace TEXT NOT NULL CHECK (length(btrim(namespace)) BETWEEN 1 AND 120), document_key TEXT NOT NULL CHECK (length(btrim(document_key)) BETWEEN 1 AND 300), body JSONB NOT NULL, version BIGINT NOT NULL CHECK (version > 0), last_operation_id TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (workspace_id, namespace, document_key))",
  "CREATE INDEX IF NOT EXISTS storage_documents_updated_idx ON storage_documents (workspace_id, namespace, updated_at DESC)",
  "CREATE TABLE IF NOT EXISTS storage_blob_objects (workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, blob_id TEXT NOT NULL CHECK (blob_id ~ '^[a-f0-9]{64}$'), sha256 TEXT NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'), bytes BYTEA NOT NULL, mime TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (workspace_id, blob_id), CHECK (blob_id = sha256))",
  "CREATE TABLE IF NOT EXISTS storage_blob_references (workspace_id TEXT NOT NULL, owner_type TEXT NOT NULL CHECK (length(btrim(owner_type)) BETWEEN 1 AND 100), owner_id TEXT NOT NULL CHECK (length(btrim(owner_id)) BETWEEN 1 AND 300), blob_id TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (workspace_id, owner_type, owner_id, blob_id), FOREIGN KEY (workspace_id, blob_id) REFERENCES storage_blob_objects(workspace_id, blob_id) ON DELETE CASCADE)",
  "CREATE INDEX IF NOT EXISTS storage_blob_references_blob_idx ON storage_blob_references (workspace_id, blob_id)",
  "CREATE TABLE IF NOT EXISTS storage_blob_gc_queue (workspace_id TEXT NOT NULL, blob_id TEXT NOT NULL, gc_after TIMESTAMPTZ NOT NULL, queued_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (workspace_id, blob_id), FOREIGN KEY (workspace_id, blob_id) REFERENCES storage_blob_objects(workspace_id, blob_id) ON DELETE CASCADE)",
  "CREATE INDEX IF NOT EXISTS storage_blob_gc_due_idx ON storage_blob_gc_queue (gc_after, workspace_id, blob_id)",
  "CREATE TABLE IF NOT EXISTS storage_search_outbox (id BIGSERIAL PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, document_key TEXT NOT NULL, operation_id TEXT NOT NULL, action TEXT NOT NULL CHECK (action IN ('upsert','delete')), payload JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), processed_at TIMESTAMPTZ, UNIQUE (workspace_id, document_key, operation_id), CHECK ((action = 'delete' AND payload IS NULL) OR (action = 'upsert' AND payload IS NOT NULL)))",
  "CREATE INDEX IF NOT EXISTS storage_search_outbox_pending_idx ON storage_search_outbox (id) WHERE processed_at IS NULL",
  "CREATE TABLE IF NOT EXISTS storage_search_documents (workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, document_key TEXT NOT NULL, type TEXT NOT NULL, ref_id TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, section TEXT NOT NULL, type_label TEXT NOT NULL, tsv tsvector GENERATED ALWAYS AS (to_tsvector('russian', coalesce(title, '') || ' ' || coalesce(body, ''))) STORED, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (workspace_id, document_key))",
  "CREATE INDEX IF NOT EXISTS storage_search_documents_tsv_idx ON storage_search_documents USING GIN (tsv)",
  "CREATE INDEX IF NOT EXISTS storage_search_documents_type_idx ON storage_search_documents (workspace_id, type)"
];

export async function migrateAuthoritativeStorage(pool: Pool): Promise<void> {
  const client = await pool.connect();
  let open = false;
  try {
    await client.query("BEGIN");
    open = true;
    await client.query("SELECT pg_advisory_xact_lock($1, $2)", [LOCK_NAMESPACE, LOCK_ID]);
    await client.query(statements[0]);
    const applied = await client.query<{ version: number }>(
      "SELECT version FROM storage_schema_migrations WHERE version=$1",
      [VERSION]
    );
    if (applied.rowCount === 0) {
      for (const statement of statements.slice(1)) await client.query(statement);
      await client.query("INSERT INTO storage_schema_migrations(version) VALUES($1)", [VERSION]);
    } else {
      // Reassert idempotent indexes/tables on every startup; this catches accidental drift
      // without changing existing rows or rewriting the legacy snapshot schema version.
      for (const statement of statements.slice(1)) await client.query(statement);
    }
    await client.query("COMMIT");
    open = false;
  } catch (error) {
    if (open) {
      try { await client.query("ROLLBACK"); } catch { /* preserve migration error */ }
    }
    throw error;
  } finally {
    client.release();
  }
}
