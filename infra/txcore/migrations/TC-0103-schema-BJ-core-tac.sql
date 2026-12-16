-- ============================================================================
-- TC-0103 «schema-BJ-core-tac» — Var3-Qwen Transactional Core, wave W-1
-- (Database Foundation). POSTGRES_MIGRATION_PLAN v1.0.1, phase 01, step 3/8.
--
-- VERBATIM SLICE of Transactional Core Physical Design v1.5.1 `txcore_schema.sql`
-- (GROUP B + GROUP J of the reference. GROUP J (TAC storage) is the last section of the reference file; it is independent of groups C…G, so moving it here preserves the resulting schema (POSTGRES_MIGRATION_PLAN v1.0.1, migration TC-0103).)
-- Contents: GROUP B (operations, operation_receipts, transactional_inbox, transactional_outbox, audit_events + guard triggers and indexes) and GROUP J (actor_context_keys, actor_context_nonces, actor_sessions).
-- The DDL between the slice markers below is byte-identical to the reference
-- artifact (verified by infra/txcore/verify_reference_slices.py against audit
-- branch audit/transactional-core-v1.5.1 @ 7c1d93207b11e5e12555ec23d61a007701f9e8df).
-- ============================================================================

-- ==== VERBATIM v1.5.1 SLICE BEGIN (do not edit) ====
-- ============================================================================
-- GROUP B. Transactional core
-- ============================================================================

-- P0-1 fix: durable operation REGISTRATION committed in its own transaction
-- (TX-1) BEFORE the business transaction. Survives business rollback.
CREATE TABLE app.operations (
    operation_id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id          uuid REFERENCES app.tenants(id) ON DELETE RESTRICT,
    workspace_id       uuid,
    command_namespace  text NOT NULL,
    idempotency_key    text NOT NULL,
    request_hash       bytea NOT NULL CHECK (octet_length(request_hash) = 32),
    -- 'executing' is written inside the business transaction (TX-2) and rolls
    -- back together with it; durable states are registered/committed/failed/expired.
    status             text NOT NULL DEFAULT 'registered'
                       CHECK (status IN ('registered', 'executing', 'committed', 'failed', 'expired')),
    attempt_count      integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
    registered_at      timestamptz NOT NULL DEFAULT now(),
    last_attempt_at    timestamptz,
    committed_at       timestamptz,
    resolved_at        timestamptz,
    -- operation must live in a real workspace when workspace-scoped
    CONSTRAINT operations_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE RESTRICT,
    -- v1.2: system-level operation = no tenant AND no workspace; tenant-level
    -- operation always carries both. No mixed NULL/NOT NULL combinations.
    CONSTRAINT operations_scope_pair CHECK (
        (tenant_id IS NULL) = (workspace_id IS NULL)
    ),
    CONSTRAINT operations_committed_ts CHECK (
        (status = 'committed') = (committed_at IS NOT NULL)
    ),
    -- v1.2: FK target for transactional_inbox.applied_by_operation /
    -- transactional_outbox.created_in_operation composite ownership FKs.
    CONSTRAINT operations_tenant_id_uk UNIQUE (tenant_id, operation_id),
    -- v1.2: FK target for the operation_receipts metadata composite FK
    -- (proof that a receipt cannot carry foreign metadata).
    CONSTRAINT operations_receipt_meta_uk UNIQUE (
        operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash
    )
);
-- Idempotency lookup. Partial unique for tenant-scoped commands; a second
-- partial unique covers platform-level commands (tenant_id IS NULL).
CREATE UNIQUE INDEX operations_tenant_idem_uk ON app.operations (tenant_id, command_namespace, idempotency_key)
    WHERE tenant_id IS NOT NULL;
CREATE UNIQUE INDEX operations_system_idem_uk ON app.operations (command_namespace, idempotency_key)
    WHERE tenant_id IS NULL;
CREATE INDEX operations_reconciliation_idx ON app.operations (status, registered_at)
    WHERE status IN ('registered', 'expired', 'failed');
CREATE INDEX operations_workspace_idx ON app.operations (workspace_id, registered_at);

-- v1.2 (P0-11) / v1.4 (SM-2): state machine guard. Durable status transitions
-- are whitelisted at the DB level; `executing` exists only inside a TX-2 (it
-- is written and rolled back with it, never durable). Full transition table:
--   registered -> executing : claim inside TX-2 (conditional UPDATE); the
--                             ONLY statement allowed to raise attempt_count
--                             (exactly +1 per real execution attempt)
--   executing  -> committed : same TX-2, atomic with the receipt insert;
--                             attempt_count unchanged (increment already
--                             happened at claim)
--   executing  -> registered: NOT a real transition (TX-2 rollback restores
--                             the durable value; no UPDATE is involved)
--   registered -> failed    : reconciliation, attempts exhausted / stale;
--                             attempt_count unchanged
--   registered -> expired   : reconciliation, registration aged out;
--                             attempt_count unchanged
--   failed|expired -> registered : bounded re-arm for client retries;
--                             attempt_count unchanged (a fresh attempt will
--                             claim and increment again)
--   failed|expired -> failed      : reconciliation metadata updates;
--                             attempt_count unchanged
--   committed -> *          : FORBIDDEN, committed is immutable and terminal
--                             (see fn_guard_committed_operation below)
-- v1.4: attempt_count may ONLY change inside the claim UPDATE — a transition
-- to 'executing' must increment it by exactly 1, every other transition (and
-- every same-status UPDATE) must keep it unchanged. This kills any double
-- increment within one attempt.
CREATE OR REPLACE FUNCTION app.fn_guard_operation_transition()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_temp
AS $$
BEGIN
  IF OLD.status = NEW.status THEN
    IF NEW.attempt_count <> OLD.attempt_count THEN
      RAISE EXCEPTION 'operations.attempt_count changes only in the claim UPDATE'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF NOT (
       (OLD.status = 'registered' AND NEW.status IN ('executing', 'failed', 'expired')) OR
       (OLD.status = 'executing'  AND NEW.status =  'committed') OR
       (OLD.status IN ('failed', 'expired') AND NEW.status IN ('registered', 'failed'))
  ) THEN
    RAISE EXCEPTION 'illegal operations.status transition % -> %', OLD.status, NEW.status
      USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'executing' THEN
    IF NEW.attempt_count <> OLD.attempt_count + 1 THEN
      RAISE EXCEPTION 'operations.attempt_count must increment by exactly 1 in the claim'
        USING ERRCODE = '23514';
    END IF;
  ELSE
    IF NEW.attempt_count <> OLD.attempt_count THEN
      RAISE EXCEPTION 'operations.attempt_count changes only in the claim UPDATE'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- v1.4 (SM-3): committed operation immutability. After a durable commit, NO
-- field of the operation row may change: tenant_id, workspace_id,
-- command_namespace, idempotency_key and request_hash define the identity,
-- operation_id/registered_at/committed_at define the timeline, status /
-- attempt_count / last_attempt_at / resolved_at are frozen by the terminal
-- state. There are NO allowed technical rewrites of a committed operation;
-- corrections are NEW operations, never edits.
CREATE OR REPLACE FUNCTION app.fn_guard_committed_operation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_temp
AS $$
BEGIN
  IF OLD.status = 'committed' THEN
    IF NEW.operation_id      IS DISTINCT FROM OLD.operation_id
       OR NEW.tenant_id      IS DISTINCT FROM OLD.tenant_id
       OR NEW.workspace_id   IS DISTINCT FROM OLD.workspace_id
       OR NEW.command_namespace IS DISTINCT FROM OLD.command_namespace
       OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
       OR NEW.request_hash   IS DISTINCT FROM OLD.request_hash
       OR NEW.status         IS DISTINCT FROM OLD.status
       OR NEW.attempt_count  IS DISTINCT FROM OLD.attempt_count
       OR NEW.registered_at  IS DISTINCT FROM OLD.registered_at
       OR NEW.last_attempt_at IS DISTINCT FROM OLD.last_attempt_at
       OR NEW.committed_at   IS DISTINCT FROM OLD.committed_at
       OR NEW.resolved_at    IS DISTINCT FROM OLD.resolved_at
    THEN
      RAISE EXCEPTION 'committed operation is immutable'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS operations_committed_immutable ON app.operations;
CREATE TRIGGER operations_committed_immutable
  BEFORE UPDATE ON app.operations
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_committed_operation();

CREATE TRIGGER operations_transition_guard
  BEFORE UPDATE ON app.operations
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_operation_transition();

-- P0-1 fix: COMMITTED RESULTS, written inside the business transaction (TX-2).
-- Existence of a row here PROVES the business transaction committed (MVCC:
-- the row is visible only after TX-2 commit).
CREATE TABLE app.operation_receipts (
    operation_id       uuid PRIMARY KEY
                       REFERENCES app.operations (operation_id) ON DELETE RESTRICT,
    -- v1.2: nullable to mirror operations.tenant_id (system-level receipts);
    -- CHECK below forbids mixed tenant/workspace combinations.
    tenant_id          uuid REFERENCES app.tenants(id) ON DELETE RESTRICT,
    workspace_id       uuid,
    command_namespace  text NOT NULL,
    idempotency_key    text NOT NULL,
    request_hash       bytea NOT NULL CHECK (octet_length(request_hash) = 32),
    result_code        text NOT NULL,
    result_payload     jsonb,
    committed_xid      xid8 NOT NULL,
    committed_at       timestamptz NOT NULL DEFAULT now(),
    -- v1.0 bugfix: this table is the FK target for workspace lookup;
    -- composite ownership FK like everywhere else.
    CONSTRAINT receipts_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE RESTRICT,
    -- v1.2 (P1-16): a receipt cannot belong to a different operation scope.
    -- The composite FK pins tenant/workspace to the referenced operation;
    -- the trigger app.fn_receipt_matches_operation (created below) additionally
    -- pins command_namespace/idempotency_key/request_hash, including the
    -- system-scope (NULL tenant) case that MATCH SIMPLE cannot constrain.
    CONSTRAINT receipts_meta_fk FOREIGN KEY (
        operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash
    ) REFERENCES app.operations (
        operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash
    ) ON DELETE RESTRICT,
    CONSTRAINT receipts_scope_pair CHECK (
        (tenant_id IS NULL) = (workspace_id IS NULL)
    )
);
-- v1.0 bugfix: v1.0 had an index over a non-existent column scope_id.
-- v1.2 bugfix: dedup follows operations exactly: tenant-scoped partial UK +
-- system-scoped partial UK (in v1.1 the single full UK silently allowed
-- duplicate system receipts because NULLs are distinct in UNIQUE).
CREATE UNIQUE INDEX receipts_tenant_idem_uk ON app.operation_receipts
    (tenant_id, command_namespace, idempotency_key) WHERE tenant_id IS NOT NULL;
CREATE UNIQUE INDEX receipts_system_idem_uk ON app.operation_receipts
    (command_namespace, idempotency_key) WHERE tenant_id IS NULL;

-- v1.2 (P1-16): DB-level guarantee that receipt metadata equals operation
-- metadata (covers NULL-tenant system operations). Runs BEFORE INSERT/UPDATE;
-- ON DELETE RESTRICT + composite FK cover the rest.
CREATE OR REPLACE FUNCTION app.fn_receipt_matches_operation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM app.operations o
     WHERE o.operation_id      = NEW.operation_id
       AND o.tenant_id         IS NOT DISTINCT FROM NEW.tenant_id
       AND o.workspace_id      IS NOT DISTINCT FROM NEW.workspace_id
       AND o.command_namespace = NEW.command_namespace
       AND o.idempotency_key   = NEW.idempotency_key
       AND o.request_hash      = NEW.request_hash
  ) THEN
    RAISE EXCEPTION 'receipt metadata mismatch for operation %', NEW.operation_id
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER receipts_match_operation
  BEFORE INSERT OR UPDATE ON app.operation_receipts
  FOR EACH ROW EXECUTE FUNCTION app.fn_receipt_matches_operation();
CREATE INDEX receipts_workspace_idx ON app.operation_receipts (workspace_id, command_namespace, committed_at);
CREATE INDEX receipts_retention_idx ON app.operation_receipts (committed_at);

-- Inbox: durable identity for inbound external events (webhooks, polls).
CREATE TABLE app.transactional_inbox (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id          uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id       uuid,
    source             text NOT NULL,
    external_event_id  text NOT NULL,
    payload            jsonb NOT NULL,
    status             text NOT NULL DEFAULT 'received'
                       CHECK (status IN ('received', 'processing', 'applied', 'failed', 'dead')),
    attempts           integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    last_error         text,
    locked_by          text,
    claim_token        uuid,
    lease_until        timestamptz,
    received_at        timestamptz NOT NULL DEFAULT now(),
    processed_at       timestamptz,
    -- v1.2 (P1-14): the applying operation must belong to the SAME tenant as
    -- the inbox event; composite FK over operations (tenant_id, operation_id).
    applied_by_operation uuid,
    CONSTRAINT inbox_applied_operation_fk FOREIGN KEY (tenant_id, applied_by_operation)
        REFERENCES app.operations (tenant_id, operation_id) ON DELETE SET NULL (applied_by_operation),
    CONSTRAINT inbox_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    -- v1.2: FK target for payment_operations.inbox_event_id composite FK
    CONSTRAINT inbox_tenant_id_uk UNIQUE (tenant_id, id),
    CONSTRAINT inbox_processing_cols CHECK (
        (status = 'processing') = (claim_token IS NOT NULL)
    ),
    CONSTRAINT inbox_applied_cols CHECK (
        (status = 'applied') = (processed_at IS NOT NULL)
    )
);
CREATE UNIQUE INDEX inbox_dedup_uk ON app.transactional_inbox
    (tenant_id, source, external_event_id);

-- v1.2 (P1-14): applying operation must belong to the same tenant AND either
-- be tenant-level (workspace NULL) or target the SAME workspace as the event.
CREATE OR REPLACE FUNCTION app.fn_inbox_operation_scope()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_temp
AS $$
DECLARE v_ws uuid;
BEGIN
  IF NEW.applied_by_operation IS NOT NULL THEN
    SELECT workspace_id INTO v_ws FROM app.operations
     WHERE operation_id = NEW.applied_by_operation AND tenant_id = NEW.tenant_id;
    IF NOT FOUND
       OR NOT (v_ws IS NULL OR v_ws = NEW.workspace_id) THEN
      RAISE EXCEPTION 'inbox %: applied operation belongs to another tenant/workspace', NEW.id
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER inbox_operation_scope_guard
  BEFORE INSERT OR UPDATE OF applied_by_operation ON app.transactional_inbox
  FOR EACH ROW EXECUTE FUNCTION app.fn_inbox_operation_scope();
-- Claim query: FIFO-ish, lease-aware, status-aware.
CREATE INDEX inbox_claim_idx ON app.transactional_inbox (status, lease_until, received_at)
    WHERE status IN ('received', 'failed');
CREATE INDEX inbox_tenant_idx ON app.transactional_inbox (tenant_id, received_at);

-- Outbox: intents for external effects, committed in the business transaction.
CREATE TABLE app.transactional_outbox (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id        uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id     uuid,
    event_type       text NOT NULL,
    payload          jsonb NOT NULL,
    status           text NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'delivering', 'delivered', 'failed', 'dead')),
    attempts         integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts     integer NOT NULL DEFAULT 20 CHECK (max_attempts > 0),
    next_attempt_at  timestamptz NOT NULL DEFAULT now(),
    locked_by        text,
    claim_token      uuid,
    lease_until      timestamptz,
    last_error       text,
    delivered_at     timestamptz,
    -- v1.2 (P1-14): the emitting operation must belong to the SAME tenant as
    -- the outbox event (composite ownership FK).
    created_in_operation uuid,
    created_at       timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT outbox_created_operation_fk FOREIGN KEY (tenant_id, created_in_operation)
        REFERENCES app.operations (tenant_id, operation_id) ON DELETE SET NULL (created_in_operation),
    CONSTRAINT outbox_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT outbox_delivering_cols CHECK (
        (status = 'delivering') = (claim_token IS NOT NULL)
    ),
    CONSTRAINT outbox_delivered_cols CHECK (
        (status = 'delivered') = (delivered_at IS NOT NULL)
    )
);
-- v1.2 (P1-14): emitting operation must belong to the same tenant AND either
-- be tenant-level or target the SAME workspace as the event.
CREATE OR REPLACE FUNCTION app.fn_outbox_operation_scope()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_temp
AS $$
DECLARE v_ws uuid;
BEGIN
  IF NEW.created_in_operation IS NOT NULL THEN
    SELECT workspace_id INTO v_ws FROM app.operations
     WHERE operation_id = NEW.created_in_operation AND tenant_id = NEW.tenant_id;
    IF NOT FOUND
       OR NOT (v_ws IS NULL OR v_ws = NEW.workspace_id) THEN
      RAISE EXCEPTION 'outbox %: emitting operation belongs to another tenant/workspace', NEW.id
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER outbox_operation_scope_guard
  BEFORE INSERT OR UPDATE OF created_in_operation ON app.transactional_outbox
  FOR EACH ROW EXECUTE FUNCTION app.fn_outbox_operation_scope();

CREATE INDEX outbox_claim_idx ON app.transactional_outbox (status, next_attempt_at)
    WHERE status IN ('pending', 'failed');
CREATE INDEX outbox_tenant_idx ON app.transactional_outbox (tenant_id, created_at);

-- Append-only audit journal. UPDATE/DELETE are additionally rejected by
-- trigger (txcore_security.sql) and revoked from aiws_app.
CREATE TABLE app.audit_events (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants (id) ON DELETE CASCADE,
    workspace_id  uuid,
    actor_type    text NOT NULL CHECK (actor_type IN ('user', 'operator', 'system', 'webhook', 'worker')),
    actor_id      uuid,
    action        text NOT NULL,
    entity_type   text,
    entity_id     uuid,
    payload       jsonb,
    occurred_at   timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT audit_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT audit_action_len CHECK (char_length(action) BETWEEN 1 AND 128)
);
CREATE INDEX audit_events_tenant_time_idx ON app.audit_events (tenant_id, occurred_at);
CREATE INDEX audit_events_workspace_time_idx ON app.audit_events (workspace_id, occurred_at);
CREATE INDEX audit_events_entity_idx ON app.audit_events (workspace_id, entity_type, entity_id)
    WHERE entity_id IS NOT NULL;

-- ============================================================================
-- GROUP J. Trusted Actor Context storage (v1.4, P0-ID-1)
-- ----------------------------------------------------------------------------
-- v1.4 removes caller-settable GUCs (app.actor_id / app.tenant_id /
-- app.workspace_id / app.ws_scope) from ALL authorization decisions. The
-- runtime session identity is established ONLY through app.fn_actor_establish
-- (txcore_security.sql), which verifies an HMAC-SHA256 signature computed by
-- the TRUSTED BACKEND over a canonical payload. The signing secret lives in
-- app.actor_context_keys, is generated at provisioning time and is NOT
-- readable by any runtime role (no SELECT grants; only the SECURITY DEFINER
-- functions of aiws_rls_helper touch these tables).
--   actor_context_keys    : signing keys (id, secret, max TTL, rotation state)
--   actor_context_nonces  : single-use nonces (replay protection)
--   actor_sessions        : per-backend-pid context established via TAC
-- No RLS policies exist on these tables (deny-all for runtime roles).
-- ============================================================================

CREATE TABLE IF NOT EXISTS app.actor_context_keys (
    key_id          text PRIMARY KEY,
    secret          bytea NOT NULL CHECK (octet_length(secret) >= 32),
    max_ttl_seconds integer NOT NULL DEFAULT 300
                    CHECK (max_ttl_seconds BETWEEN 5 AND 3600),
    enabled         boolean NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now(),
    retired_at      timestamptz
);

CREATE TABLE IF NOT EXISTS app.actor_context_nonces (
    nonce          text PRIMARY KEY,
    key_id         text NOT NULL REFERENCES app.actor_context_keys (key_id) ON DELETE CASCADE,
    established_at timestamptz NOT NULL DEFAULT now(),
    expires_at     timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS actor_context_nonces_expiry_idx
    ON app.actor_context_nonces (expires_at);

CREATE TABLE IF NOT EXISTS app.actor_sessions (
    backend_pid    integer NOT NULL,
    server_start   timestamptz NOT NULL,
    actor_id       uuid NOT NULL,
    tenant_id      uuid NOT NULL,
    workspace_id   uuid,
    scope          text NOT NULL CHECK (scope IN ('tenant', 'workspace')),
    established_at timestamptz NOT NULL DEFAULT now(),
    expires_at     timestamptz NOT NULL,
    nonce          text NOT NULL,
    PRIMARY KEY (backend_pid)
);
CREATE INDEX IF NOT EXISTS actor_sessions_expiry_idx
    ON app.actor_sessions (expires_at);
-- ==== VERBATIM v1.5.1 SLICE END ====
