-- ============================================================================
-- TC-0107 «schema-FG-blobs-projections» — Var3-Qwen Transactional Core, wave W-1
-- (Database Foundation). POSTGRES_MIGRATION_PLAN v1.0.1, phase 01, step 7/8.
--
-- VERBATIM SLICE of Transactional Core Physical Design v1.5.1 `txcore_schema.sql`
-- (GROUP F + GROUP G of the reference.)
-- Contents: GROUP F (blobs, message_attachments, document_attachments, workspace_snapshots, snapshot_blob_refs) and GROUP G (search_documents, projection_checkpoints).
-- The DDL between the slice markers below is byte-identical to the reference
-- artifact (verified by infra/txcore/verify_reference_slices.py against audit
-- branch audit/transactional-core-v1.5.1 @ 7c1d93207b11e5e12555ec23d61a007701f9e8df).
-- ============================================================================

-- ==== VERBATIM v1.5.1 SLICE BEGIN (do not edit) ====
-- ============================================================================
-- GROUP F. Blobs and legacy snapshots
-- ============================================================================

CREATE TABLE app.blobs (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants (id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    sha256        bytea NOT NULL CHECK (octet_length(sha256) = 32),
    size_bytes    bigint NOT NULL CHECK (size_bytes >= 0),
    mime          text,
    storage       text NOT NULL DEFAULT 'db_bytea' CHECK (storage IN ('db_bytea', 'object_ref')),
    content       bytea,
    external_ref  text,
    -- GC safety: a blob may be deleted only after gc_after AND with no rows in
    -- any *_attachments link table. No refcount column (dc168b9 bug class).
    gc_after      timestamptz NOT NULL DEFAULT now() + interval '7 days',
    created_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT blobs_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT blobs_storage_cols CHECK (
        (storage = 'db_bytea') = (content IS NOT NULL AND external_ref IS NULL)
        AND (storage = 'object_ref') = (content IS NULL AND external_ref IS NOT NULL)
    ),
    -- FK target for *_attachments composite FKs
    CONSTRAINT blobs_id_scope_uk UNIQUE (tenant_id, workspace_id, id)
);
CREATE UNIQUE INDEX blobs_sha_uk ON app.blobs (workspace_id, sha256);
CREATE INDEX blobs_gc_idx ON app.blobs (gc_after)
    WHERE storage = 'db_bytea';

-- Explicit per-owner reference tables instead of polymorphic owner_table+owner_pk.
CREATE TABLE app.message_attachments (
    message_id    uuid NOT NULL,
    tenant_id     uuid NOT NULL,
    workspace_id  uuid NOT NULL,
    blob_id       uuid NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (message_id, blob_id),
    CONSTRAINT msg_att_msg_fk FOREIGN KEY (tenant_id, workspace_id, message_id)
        REFERENCES app.messages (tenant_id, workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT msg_att_blob_fk FOREIGN KEY (workspace_id, tenant_id, blob_id)
        REFERENCES app.blobs (workspace_id, tenant_id, id) ON DELETE RESTRICT
);

CREATE TABLE app.document_attachments (
    document_id   uuid NOT NULL,
    tenant_id     uuid NOT NULL,
    workspace_id  uuid NOT NULL,
    blob_id       uuid NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (document_id, blob_id),
    CONSTRAINT doc_att_doc_fk FOREIGN KEY (tenant_id, workspace_id, document_id)
        REFERENCES app.documents (tenant_id, workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT doc_att_blob_fk FOREIGN KEY (workspace_id, tenant_id, blob_id)
        REFERENCES app.blobs (workspace_id, tenant_id, id) ON DELETE RESTRICT
);

-- Legacy compatibility only; removed in migration step 9.
CREATE TABLE app.workspace_snapshots (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants (id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    snapshot_key  text NOT NULL,
    version       integer NOT NULL DEFAULT 1,
    snapshot      jsonb NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT snapshots_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT snapshots_uk UNIQUE (workspace_id, snapshot_key),
    -- v1.2: FK target for snapshot_blob_refs composite ownership FK
    CONSTRAINT snapshots_id_scope_uk UNIQUE (tenant_id, workspace_id, id)
);
CREATE TABLE app.snapshot_blob_refs (
    snapshot_id   uuid NOT NULL,
    tenant_id     uuid NOT NULL,
    workspace_id  uuid NOT NULL,
    blob_id       uuid NOT NULL,
    PRIMARY KEY (snapshot_id, blob_id),
    -- v1.2 (P1-14): the referenced snapshot must live in the SAME
    -- tenant/workspace as the ref row (composite ownership FK).
    CONSTRAINT snapref_snapshot_fk FOREIGN KEY (tenant_id, workspace_id, snapshot_id)
        REFERENCES app.workspace_snapshots (tenant_id, workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT snapref_blob_fk FOREIGN KEY (workspace_id, tenant_id, blob_id)
        REFERENCES app.blobs (workspace_id, tenant_id, id) ON DELETE RESTRICT
);

-- ============================================================================
-- GROUP G. Projections (derived, rebuildable)
-- ============================================================================

CREATE TABLE app.search_documents (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants (id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    source_entity text NOT NULL,
    source_id     uuid NOT NULL,
    doc_key       text NOT NULL,
    doc_type      text NOT NULL,
    title         text NOT NULL,
    body          text NOT NULL,
    section       text NOT NULL DEFAULT '',
    type_label    text NOT NULL DEFAULT '',
    updated_at    timestamptz NOT NULL DEFAULT now(),
    tsv           tsvector GENERATED ALWAYS AS (
                      to_tsvector('russian', coalesce(title, '') || ' ' || coalesce(body, ''))
                  ) STORED,
    -- No FK to source entities by design: projections are derived data.
    CONSTRAINT search_docs_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT search_docs_key_uk UNIQUE (workspace_id, doc_key)
);
CREATE INDEX search_docs_tsv_idx ON app.search_documents USING GIN (tsv);
CREATE INDEX search_docs_source_idx ON app.search_documents (workspace_id, source_entity, source_id);

-- P0-3/P0-4 fix: no coalesce() in PK/UK. Single-column surrogate PK plus a
-- plain-column UNIQUE over real columns; global scopes use the sentinel
-- scope_id = '00000000-0000-0000-0000-000000000000'::text form instead of NULL.
CREATE TABLE app.projection_checkpoints (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    projection_name  text NOT NULL,
    scope_type       text NOT NULL CHECK (scope_type IN ('global', 'tenant', 'workspace')),
    scope_id         text NOT NULL,
    last_position    bigint NOT NULL DEFAULT 0,
    last_xid         bigint,
    updated_at       timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT projection_checkpoints_uk UNIQUE (projection_name, scope_type, scope_id)
);

-- ==== VERBATIM v1.5.1 SLICE END ====
