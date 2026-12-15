-- ============================================================================
-- Var3-Qwen — Transactional Core Physical Design v1.4
-- DDL contract (verification copy for PostgreSQL 16 / 17)
-- This file is a TEST ARTIFACT in the design sandbox; it is NOT a repository
-- migration. It mirrors the DDL contract in
-- docs/architecture/TRANSACTIONAL_CORE_PHYSICAL_DESIGN.md section 6.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS app;

-- v1.4: pgcrypto provides hmac() used by the Trusted Actor Context (TAC)
-- signature verification (section GROUP J). Idempotent for re-application.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- Conventions
--   * ids: uuid, gen_random_uuid() (built-in since PG13; no extension needed)
--   * timestamps: timestamptz NOT NULL DEFAULT now()
--   * xid8 captured as bigint (pg_current_xact_id() returns xid8)
--   * money: numeric(12,2), CHECK (amount >= 0 or > 0 where applicable)
--   * every tenant-scoped table: tenant_id NOT NULL REFERENCES tenants(id)
--   * every workspace-scoped table: (workspace_id, tenant_id) ->
--         workspaces(id, tenant_id)  [requires UNIQUE (id, tenant_id) on workspaces]
--   * composite FK with ON DELETE SET NULL uses the PostgreSQL column-list
--     form SET NULL (<nullable cols>) so that NOT NULL ownership columns
--     (tenant_id / workspace_id) are never nulled by a parent delete
--   * child -> parent FK always includes ownership columns:
--         (tenant_id, workspace_id, parent_id) -> parent(tenant_id, workspace_id, id)
--     which requires UNIQUE (tenant_id, workspace_id, id) on the parent.
--   * v1.2: system-level operations (tenant_id IS NULL) are supported; every
--     table that may hold a system-level row carries CHECK
--     (tenant_id IS NULL) = (workspace_id IS NULL) and a partial UNIQUE for
--     system-scope dedup.
-- ============================================================================

-- ============================================================================
-- GROUP A. Identity and tenancy
-- ============================================================================

CREATE TABLE app.users (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    login         text NOT NULL,
    login_lower   text GENERATED ALWAYS AS (lower(login)) STORED,
    email         text,
    display_name  text,
    pass_hash     text NOT NULL,
    pass_salt     text NOT NULL,
    status        text NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'disabled')),
    totp_enabled  boolean NOT NULL DEFAULT false,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT users_login_len CHECK (char_length(login) BETWEEN 1 AND 128)
);
CREATE UNIQUE INDEX users_login_lower_uk ON app.users (login_lower);

CREATE TABLE app.tenants (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug        text NOT NULL,
    name        text NOT NULL,
    status      text NOT NULL DEFAULT 'active'
                CHECK (status IN ('active', 'suspended', 'closed')),
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX tenants_slug_uk ON app.tenants (slug);

CREATE TABLE app.tenant_memberships (
    tenant_id    uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    user_id      uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
    role         text NOT NULL CHECK (role IN ('tenant_admin', 'manager', 'viewer')),
    status       text NOT NULL DEFAULT 'active'
                 CHECK (status IN ('invited', 'active', 'suspended')),
    invited_by   uuid REFERENCES app.users(id) ON DELETE SET NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id)
);
CREATE INDEX tenant_memberships_user_idx ON app.tenant_memberships (user_id);

CREATE TABLE app.workspaces (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id   uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    name        text NOT NULL,
    slug        text NOT NULL,
    status      text NOT NULL DEFAULT 'active'
                CHECK (status IN ('active', 'archived')),
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    -- Required as the target of composite FKs (workspace_id, tenant_id).
    CONSTRAINT workspaces_id_tenant_uk UNIQUE (id, tenant_id)
);
CREATE UNIQUE INDEX workspaces_tenant_slug_uk ON app.workspaces (tenant_id, slug);

CREATE TABLE app.workspace_memberships (
    workspace_id  uuid NOT NULL,
    tenant_id     uuid NOT NULL,
    user_id       uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
    role          text NOT NULL CHECK (role IN ('admin', 'manager', 'viewer')),
    status        text NOT NULL DEFAULT 'active'
                  CHECK (status IN ('invited', 'active', 'suspended')),
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (workspace_id, user_id),
    -- workspace must exist AND belong to the same tenant
    CONSTRAINT ws_members_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    -- user must be a member of the same tenant
    CONSTRAINT ws_members_tenant_member_fk FOREIGN KEY (tenant_id, user_id)
        REFERENCES app.tenant_memberships (tenant_id, user_id) ON DELETE CASCADE,
    -- v1.4: composite UNIQUE used as the FK target for workspace-scoped
    -- membership guarantees (notification_recipients, tasks/calendar assignees)
    CONSTRAINT ws_members_scope_uk UNIQUE (workspace_id, tenant_id, user_id)
);
CREATE INDEX workspace_memberships_user_idx ON app.workspace_memberships (user_id);
CREATE INDEX workspace_memberships_tenant_idx ON app.workspace_memberships (tenant_id);

-- Fencing control rows. generation is monotonic; recovery/quarantine bumps it.
CREATE TABLE app.tenant_control (
    tenant_id    uuid PRIMARY KEY REFERENCES app.tenants(id) ON DELETE CASCADE,
    status       text NOT NULL DEFAULT 'active'
                 CHECK (status IN ('active', 'degraded', 'unknown', 'quarantined', 'recovering')),
    generation   bigint NOT NULL DEFAULT 1 CHECK (generation >= 1),
    updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app.workspace_control (
    workspace_id  uuid PRIMARY KEY,
    tenant_id     uuid NOT NULL,
    status        text NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'degraded', 'unknown', 'quarantined', 'recovering')),
    generation    bigint NOT NULL DEFAULT 1 CHECK (generation >= 1),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT workspace_control_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT workspace_control_tenant_fk FOREIGN KEY (tenant_id)
        REFERENCES app.tenant_control (tenant_id) ON DELETE CASCADE
);

-- Operator (SaaS staff) accounts: separate security domain, never mixed with
-- tenant memberships. No tenant_id here by design.
CREATE TABLE app.operator_accounts (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    login         text NOT NULL,
    login_lower   text GENERATED ALWAYS AS (lower(login)) STORED,
    display_name  text NOT NULL,
    pass_hash     text NOT NULL,
    pass_salt     text NOT NULL,
    role          text NOT NULL CHECK (role IN
                  ('saas_owner', 'saas_admin', 'tech_admin', 'support_admin', 'billing_admin')),
    status        text NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'disabled')),
    -- v1.3 (P0-5.3): trusted binding "PostgreSQL authenticated principal ->
    -- operator account". Managed ONLY by aiws_migrator / DB admin (the runtime
    -- roles have no INSERT/UPDATE/DELETE grants on this table). Operator
    -- lifecycle functions resolve the acting operator from session_user via
    -- this column; caller-settable GUCs are never used as proof of identity.
    db_principal  text,
    mfa_enabled   boolean NOT NULL DEFAULT false,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT operator_accounts_principal_shape CHECK (
        db_principal IS NULL OR char_length(db_principal) BETWEEN 1 AND 63
    )
);
CREATE UNIQUE INDEX operator_accounts_login_uk ON app.operator_accounts (login_lower);
-- one DB principal binds at most one operator account (active binding)
CREATE UNIQUE INDEX operator_accounts_principal_uk ON app.operator_accounts (db_principal)
    WHERE db_principal IS NOT NULL;

-- Temporary, durable support access. RLS policies for aiws_operator validate
-- against THIS table, not against a session variable alone.
-- v1.3 (P0-5.2): NULL workspace_id is a TENANT-WIDE grant and matches only
-- tenant-wide rows; a workspace-specific grant matches only rows of its own
-- workspace. Scope check is split into row-ownership (tenant/workspace) and
-- action (read vs read_write) in app.fn_support_grant_allows.
-- v1.2 (P0): workspace_id narrows the grant to ONE workspace (NULL = whole
-- tenant, still an explicit grant row). approved_by/approved_at implement
-- independent confirmation: a grant becomes effective only after approval by
-- another operator (CHECK forbids self-approval).
CREATE TABLE app.support_grants (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id    uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    -- v1.3 (P1-7.1): composite ownership FK — a grant workspace must belong to
    -- the grant tenant (a bare-id FK allowed a foreign tenant's workspace).
    workspace_id uuid,
    operator_id  uuid NOT NULL REFERENCES app.operator_accounts(id) ON DELETE CASCADE,
    scope        text NOT NULL CHECK (scope IN ('read', 'read_write')),
    reason       text NOT NULL CHECK (char_length(reason) BETWEEN 4 AND 1000),
    granted_by   uuid NOT NULL REFERENCES app.operator_accounts(id),
    approved_by  uuid REFERENCES app.operator_accounts(id),
    approved_at  timestamptz,
    granted_at   timestamptz NOT NULL DEFAULT now(),
    expires_at   timestamptz NOT NULL,
    revoked_at   timestamptz,
    CONSTRAINT support_grants_expiry CHECK (expires_at > granted_at),
    CONSTRAINT support_grants_revoked_after CHECK (revoked_at IS NULL OR revoked_at >= granted_at),
    CONSTRAINT support_grants_approved_pair CHECK (
        (approved_by IS NULL) = (approved_at IS NULL)
    ),
    -- independent confirmation: the approver must differ from the issuer
    CONSTRAINT support_grants_no_self_approve CHECK (
        approved_by IS NULL OR approved_by <> granted_by
    ),
    -- v1.3 (P0-5.4): the approver must also differ from the grant beneficiary
    -- (an operator never approves its own access grant)
    CONSTRAINT support_grants_approver_ne_operator CHECK (
        approved_by IS NULL OR approved_by <> operator_id
    ),
    CONSTRAINT support_grants_approved_after_granted CHECK (
        approved_at IS NULL OR approved_at >= granted_at
    ),
    -- v1.3 (P1-7.1): the grant workspace (if set) belongs to the grant tenant.
    CONSTRAINT support_grants_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX support_grants_tenant_idx ON app.support_grants (tenant_id, revoked_at, expires_at);
CREATE INDEX support_grants_operator_idx ON app.support_grants (operator_id, revoked_at, expires_at);

-- v1.2 (P0-2): durable allow-list for BI/analytics principals. A DB login
-- (principal) may call aggregate analytics functions for ONE tenant while its
-- grant is valid. No row-level client data is exposed to aiws_readonly.
CREATE TABLE app.analytics_grants (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id    uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    principal    text NOT NULL,               -- PostgreSQL login role name
    granted_by   uuid NOT NULL REFERENCES app.operator_accounts(id),
    reason       text NOT NULL CHECK (char_length(reason) BETWEEN 4 AND 1000),
    granted_at   timestamptz NOT NULL DEFAULT now(),
    expires_at   timestamptz NOT NULL,
    revoked_at   timestamptz,
    CONSTRAINT analytics_grants_expiry CHECK (expires_at > granted_at),
    CONSTRAINT analytics_grants_revoked_after CHECK (revoked_at IS NULL OR revoked_at >= granted_at),
    CONSTRAINT analytics_grants_uk UNIQUE (tenant_id, principal)
);

-- Durable log of generation changes (quarantine/recovery evidence).
CREATE TABLE app.recovery_log (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id        uuid,
    previous_generation bigint,
    new_generation      bigint NOT NULL,
    reason              text NOT NULL,
    actor_type          text NOT NULL CHECK (actor_type IN ('operator', 'system', 'recovery_job')),
    actor_id            uuid,
    created_at          timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT recovery_log_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX recovery_log_scope_idx ON app.recovery_log (tenant_id, workspace_id, created_at);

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
-- GROUP C. Business domain (workspace-scoped unless noted)
-- ============================================================================

CREATE TABLE app.contacts (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    name          text NOT NULL,
    email         text,
    phone         text,
    telegram_username text,
    data          jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT contacts_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    -- FK target for children
    CONSTRAINT contacts_id_scope_uk UNIQUE (tenant_id, workspace_id, id),
    CONSTRAINT contacts_contact_meaning CHECK (
        email IS NOT NULL OR phone IS NOT NULL OR telegram_username IS NOT NULL
    )
);
CREATE UNIQUE INDEX contacts_email_uk ON app.contacts (workspace_id, lower(email))
    WHERE email IS NOT NULL;
CREATE UNIQUE INDEX contacts_phone_uk ON app.contacts (workspace_id, phone)
    WHERE phone IS NOT NULL;
CREATE INDEX contacts_name_idx ON app.contacts (workspace_id, name);

-- Created BEFORE leads/leads FKs reference it.
CREATE TABLE app.agents (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    name          text NOT NULL,
    role          text NOT NULL CHECK (role IN ('sales', 'support', 'supply', 'hr', 'rop')),
    status        text NOT NULL DEFAULT 'offline'
                  CHECK (status IN ('online', 'idle', 'offline', 'error')),
    instruction   text CHECK (instruction IS NULL OR char_length(instruction) <= 5000),
    config        jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT agents_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT agents_id_scope_uk UNIQUE (tenant_id, workspace_id, id),
    CONSTRAINT agents_name_uk UNIQUE (workspace_id, name)
);

CREATE TABLE app.leads (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    contact_id    uuid,
    name          text NOT NULL,
    channel       text NOT NULL CHECK (channel IN
                  ('manual', 'telegram', 'avito', 'vk', 'email', 'web_widget', 'api', 'messenger')),
    stage         text NOT NULL DEFAULT 'new',
    funnel_id     text,
    value         numeric(12, 2) CHECK (value IS NULL OR value >= 0),
    agent_id      uuid,
    data          jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT leads_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT leads_contact_fk FOREIGN KEY (tenant_id, workspace_id, contact_id)
        REFERENCES app.contacts (tenant_id, workspace_id, id) ON DELETE SET NULL (contact_id),
    CONSTRAINT leads_agent_fk FOREIGN KEY (tenant_id, workspace_id, agent_id)
        REFERENCES app.agents (tenant_id, workspace_id, id) ON DELETE SET NULL (agent_id),
    CONSTRAINT leads_id_scope_uk UNIQUE (tenant_id, workspace_id, id)
);
CREATE INDEX leads_workspace_updated_idx ON app.leads (workspace_id, updated_at);
CREATE INDEX leads_stage_idx ON app.leads (workspace_id, stage);
CREATE UNIQUE INDEX leads_external_uk ON app.leads (workspace_id, channel, ((data->>'external_id')))
    WHERE data->>'external_id' IS NOT NULL;

-- Embedded events[] of the legacy snapshot become an append-only child table.
CREATE TABLE app.lead_events (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL,
    workspace_id  uuid NOT NULL,
    lead_id       uuid NOT NULL,
    event_code    text NOT NULL,
    payload       jsonb,
    occurred_at   timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT lead_events_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT lead_events_lead_fk FOREIGN KEY (tenant_id, workspace_id, lead_id)
        REFERENCES app.leads (tenant_id, workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX lead_events_lead_idx ON app.lead_events (workspace_id, lead_id, occurred_at);

CREATE TABLE app.conversations (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    contact_id    uuid,
    lead_id       uuid,
    agent_id      uuid,
    channel       text NOT NULL CHECK (channel IN
                  ('telegram', 'avito', 'vk', 'email', 'web_widget', 'api', 'messenger')),
    mode          text NOT NULL DEFAULT 'ai' CHECK (mode IN ('ai', 'human', 'reading')),
    status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    external_id   text,
    data          jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT conversations_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT conversations_contact_fk FOREIGN KEY (tenant_id, workspace_id, contact_id)
        REFERENCES app.contacts (tenant_id, workspace_id, id) ON DELETE SET NULL (contact_id),
    CONSTRAINT conversations_lead_fk FOREIGN KEY (tenant_id, workspace_id, lead_id)
        REFERENCES app.leads (tenant_id, workspace_id, id) ON DELETE SET NULL (lead_id),
    CONSTRAINT conversations_agent_fk FOREIGN KEY (tenant_id, workspace_id, agent_id)
        REFERENCES app.agents (tenant_id, workspace_id, id) ON DELETE SET NULL (agent_id),
    -- v1.0 bugfix: UNIQUE required as FK target of messages composite FK
    CONSTRAINT conversations_id_scope_uk UNIQUE (tenant_id, workspace_id, id)
);
-- v1.0 bugfix: dedup of provider conversations is per (workspace, channel, external_id)
CREATE UNIQUE INDEX conversations_external_uk ON app.conversations (workspace_id, channel, external_id)
    WHERE external_id IS NOT NULL;
CREATE INDEX conversations_workspace_updated_idx ON app.conversations (workspace_id, updated_at);
CREATE INDEX conversations_contact_idx ON app.conversations (workspace_id, contact_id);

CREATE TABLE app.messages (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id    uuid NOT NULL,
    conversation_id uuid NOT NULL,
    direction       text NOT NULL CHECK (direction IN ('in', 'out')),
    author_user_id  uuid,
    text            text,
    data            jsonb,
    created_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT messages_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    -- v1.0 bugfix: composite FK includes full ownership triple; target UNIQUE exists.
    CONSTRAINT messages_conversation_fk FOREIGN KEY (tenant_id, workspace_id, conversation_id)
        REFERENCES app.conversations (tenant_id, workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT messages_author_fk FOREIGN KEY (author_user_id)
        REFERENCES app.users (id) ON DELETE SET NULL,
    CONSTRAINT messages_content CHECK (text IS NOT NULL OR data IS NOT NULL),
    -- FK target for message_attachments composite FK
    CONSTRAINT messages_id_scope_uk UNIQUE (tenant_id, workspace_id, id)
);
CREATE INDEX messages_conversation_created_idx ON app.messages (workspace_id, conversation_id, created_at);

CREATE TABLE app.tasks (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id        uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id     uuid NOT NULL,
    lead_id          uuid,
    title            text NOT NULL,
    status           text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'cancelled')),
    priority         text NOT NULL DEFAULT 'med' CHECK (priority IN ('high', 'med', 'low')),
    due_at           timestamptz,
    assignee_user_id uuid,
    tag              text,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT tasks_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT tasks_lead_fk FOREIGN KEY (tenant_id, workspace_id, lead_id)
        REFERENCES app.leads (tenant_id, workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT tasks_assignee_fk FOREIGN KEY (assignee_user_id)
        REFERENCES app.users (id) ON DELETE SET NULL
);
-- v1.4 (OWN-3): the assignee must be an ACTIVE workspace member of the task
-- workspace. Trigger-guarded (membership is a status-qualified relation, so a
-- plain FK cannot express it).
CREATE OR REPLACE FUNCTION app.fn_guard_assignee_workspace()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_temp
AS $$
BEGIN
  IF NEW.assignee_user_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM app.workspace_memberships wm
     WHERE wm.workspace_id = NEW.workspace_id
       AND wm.tenant_id = NEW.tenant_id
       AND wm.user_id = NEW.assignee_user_id
       AND wm.status = 'active'
  ) THEN
    RAISE EXCEPTION 'assignee is not an active member of workspace %', NEW.workspace_id
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tasks_assignee_member_guard ON app.tasks;
CREATE TRIGGER tasks_assignee_member_guard
  BEFORE INSERT OR UPDATE OF assignee_user_id ON app.tasks
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_assignee_workspace();

CREATE INDEX tasks_workspace_status_idx ON app.tasks (workspace_id, status, due_at);
CREATE INDEX tasks_due_idx ON app.tasks (status, due_at)
    WHERE status = 'open' AND due_at IS NOT NULL;

CREATE TABLE app.calendar_events (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    title         text NOT NULL,
    event_type    text,
    starts_at     timestamptz NOT NULL,
    duration_min  integer CHECK (duration_min IS NULL OR duration_min > 0),
    assignee_user_id uuid,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT calendar_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT calendar_assignee_fk FOREIGN KEY (assignee_user_id)
        REFERENCES app.users (id) ON DELETE SET NULL
);
CREATE INDEX calendar_workspace_day_idx ON app.calendar_events (workspace_id, starts_at);
-- v1.4 (OWN-3): calendar assignee membership guard (same rule as tasks).
DROP TRIGGER IF EXISTS calendar_assignee_member_guard ON app.calendar_events;
CREATE TRIGGER calendar_assignee_member_guard
  BEFORE INSERT OR UPDATE OF assignee_user_id ON app.calendar_events
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_assignee_workspace();

CREATE TABLE app.documents (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    lead_id       uuid,
    doc_type      text NOT NULL CHECK (doc_type IN ('invoice', 'offer', 'act')),
    number        text NOT NULL,
    status        text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'approved', 'rejected')),
    client_name   text,
    amount        numeric(12, 2) CHECK (amount IS NULL OR amount >= 0),
    items         jsonb NOT NULL DEFAULT '[]'::jsonb,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT documents_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT documents_lead_fk FOREIGN KEY (tenant_id, workspace_id, lead_id)
        REFERENCES app.leads (tenant_id, workspace_id, id) ON DELETE SET NULL (lead_id),
    CONSTRAINT documents_id_scope_uk UNIQUE (tenant_id, workspace_id, id)
);
CREATE UNIQUE INDEX documents_number_uk ON app.documents (workspace_id, doc_type, number);

CREATE TABLE app.workflows (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    name          text NOT NULL,
    trigger_type  text NOT NULL,
    config        jsonb NOT NULL DEFAULT '{}'::jsonb,
    enabled       boolean NOT NULL DEFAULT true,
    last_run_at   timestamptz,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT workflows_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT workflows_id_scope_uk UNIQUE (tenant_id, workspace_id, id),
    CONSTRAINT workflows_name_uk UNIQUE (workspace_id, name)
);

CREATE TABLE app.workflow_runs (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    workflow_id   uuid NOT NULL,
    status        text NOT NULL DEFAULT 'running'
                  CHECK (status IN ('running', 'succeeded', 'failed', 'skipped')),
    error         text,
    output        jsonb,
    started_at    timestamptz NOT NULL DEFAULT now(),
    finished_at   timestamptz,
    CONSTRAINT workflow_runs_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    -- P1-3: run belongs to the same tenant/workspace as its workflow
    CONSTRAINT workflow_runs_workflow_fk FOREIGN KEY (tenant_id, workspace_id, workflow_id)
        REFERENCES app.workflows (tenant_id, workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT workflow_runs_finished CHECK (
        (status IN ('running')) = (finished_at IS NULL)
    )
);
CREATE INDEX workflow_runs_workflow_idx ON app.workflow_runs (workspace_id, workflow_id, started_at);

CREATE TABLE app.email_messages (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    lead_id       uuid,
    account_id    text NOT NULL,
    folder        text NOT NULL,
    message_id    text NOT NULL,
    uid           bigint NOT NULL,
    from_addr     text,
    to_addr       text,
    subject       text,
    body          text CHECK (body IS NULL OR octet_length(body) <= 100000),
    status        text NOT NULL DEFAULT 'new',
    received_at   timestamptz NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT emails_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT emails_lead_fk FOREIGN KEY (tenant_id, workspace_id, lead_id)
        REFERENCES app.leads (tenant_id, workspace_id, id) ON DELETE SET NULL (lead_id),
    -- provider dedup (v1.0: ring buffer in secrets block; target: durable UK)
    CONSTRAINT emails_dedup_uk UNIQUE (workspace_id, account_id, message_id)
);
CREATE UNIQUE INDEX emails_account_uid_uk ON app.email_messages (workspace_id, account_id, folder, uid);
CREATE INDEX emails_workspace_received_idx ON app.email_messages (workspace_id, received_at);

CREATE TABLE app.channel_messages (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    conversation_id uuid,
    lead_id       uuid,
    channel       text NOT NULL CHECK (channel IN
                  ('telegram', 'avito', 'vk', 'messenger', 'web_widget')),
    account_id    text NOT NULL,          -- bot id / group id / etc.
    external_chat_id text NOT NULL,
    external_message_id text NOT NULL,
    from_user     text,
    text          text CHECK (text IS NULL OR octet_length(text) <= 4096),
    status        text NOT NULL DEFAULT 'new',
    occurred_at   timestamptz NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chmsg_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT chmsg_conversation_fk FOREIGN KEY (tenant_id, workspace_id, conversation_id)
        REFERENCES app.conversations (tenant_id, workspace_id, id) ON DELETE SET NULL (conversation_id),
    CONSTRAINT chmsg_lead_fk FOREIGN KEY (tenant_id, workspace_id, lead_id)
        REFERENCES app.leads (tenant_id, workspace_id, id) ON DELETE SET NULL (lead_id),
    -- v1.0 bugfix: provider dedup uses real columns, not a secrets ring buffer
    CONSTRAINT chmsg_dedup_uk UNIQUE (workspace_id, channel, account_id,
                                      external_chat_id, external_message_id)
);
CREATE INDEX chmsg_workspace_occurred_idx ON app.channel_messages (workspace_id, occurred_at);

CREATE TABLE app.knowledge_sources (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    source_type   text NOT NULL,
    name          text NOT NULL,
    status        text NOT NULL DEFAULT 'ready',
    content       jsonb NOT NULL DEFAULT '[]'::jsonb,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT knowledge_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT knowledge_name_uk UNIQUE (workspace_id, name)
);

CREATE TABLE app.supply_requests (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    item          text NOT NULL,
    status        text NOT NULL DEFAULT 'open',
    data          jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT supply_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    -- FK target for supply_offers composite FK
    CONSTRAINT supply_requests_id_scope_uk UNIQUE (tenant_id, workspace_id, id)
);

CREATE TABLE app.supply_offers (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL,
    workspace_id  uuid NOT NULL,
    request_id    uuid NOT NULL,
    supplier      text NOT NULL,
    price         numeric(12, 2) CHECK (price IS NULL OR price >= 0),
    term          text,
    note          text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT offers_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT offers_request_fk FOREIGN KEY (tenant_id, workspace_id, request_id)
        REFERENCES app.supply_requests (tenant_id, workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE app.notifications (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    event_type    text NOT NULL,
    payload       jsonb,
    min_role      text NOT NULL DEFAULT 'viewer'
                  CHECK (min_role IN ('viewer', 'manager', 'admin')),
    read_at       timestamptz,
    created_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT notifications_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE
);
-- UNIQUE below is required as the FK target of notification_recipients.
ALTER TABLE app.notifications
    ADD CONSTRAINT notifications_id_scope_uk UNIQUE (tenant_id, workspace_id, id);
CREATE INDEX notifications_workspace_idx ON app.notifications (workspace_id, created_at);

CREATE TABLE app.notification_recipients (
    notification_id uuid NOT NULL,
    tenant_id       uuid NOT NULL,
    workspace_id    uuid NOT NULL,
    user_id         uuid NOT NULL REFERENCES app.users (id) ON DELETE CASCADE,
    PRIMARY KEY (notification_id, user_id),
    CONSTRAINT notif_rcpt_fk FOREIGN KEY (notification_id, tenant_id, workspace_id)
        REFERENCES app.notifications (id, tenant_id, workspace_id) ON DELETE CASCADE,
    -- v1.4 (OWN-2): the recipient must be a durable member of the tenant the
    -- notification belongs to (composite membership FK; workspace membership
    -- and its ACTIVE status are enforced by the trigger below).
    CONSTRAINT notif_rcpt_tenant_member_fk FOREIGN KEY (tenant_id, user_id)
        REFERENCES app.tenant_memberships (tenant_id, user_id) ON DELETE CASCADE,
    -- v1.4 (OWN-2): workspace membership must exist (any status; the ACTIVE
    -- status requirement is enforced by the trigger below).
    CONSTRAINT notif_rcpt_ws_member_fk FOREIGN KEY (workspace_id, tenant_id, user_id)
        REFERENCES app.workspace_memberships (workspace_id, tenant_id, user_id) ON DELETE CASCADE
);

-- v1.4 (OWN-2): recipient must have an ACTIVE tenant membership AND an ACTIVE
-- workspace membership at write time. Invited/suspended users must NOT
-- receive notifications.
CREATE OR REPLACE FUNCTION app.fn_guard_notification_recipient()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM app.tenant_memberships tm
     WHERE tm.tenant_id = NEW.tenant_id AND tm.user_id = NEW.user_id
       AND tm.status = 'active'
  ) THEN
    RAISE EXCEPTION 'notification recipient has no active tenant membership'
      USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM app.workspace_memberships wm
     WHERE wm.workspace_id = NEW.workspace_id AND wm.tenant_id = NEW.tenant_id
       AND wm.user_id = NEW.user_id AND wm.status = 'active'
  ) THEN
    RAISE EXCEPTION 'notification recipient has no active workspace membership'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notification_recipients_member_guard ON app.notification_recipients;
CREATE TRIGGER notification_recipients_member_guard
  BEFORE INSERT OR UPDATE ON app.notification_recipients
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_notification_recipient();

CREATE TABLE app.workspace_settings (
    workspace_id  uuid PRIMARY KEY,
    tenant_id     uuid NOT NULL,
    profile       jsonb NOT NULL DEFAULT '{}'::jsonb,
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT wsettings_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE
);

-- ============================================================================
-- GROUP D. Billing and AI usage
-- ============================================================================

CREATE TABLE app.plans (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code        text NOT NULL UNIQUE,
    name        text NOT NULL,
    is_active   boolean NOT NULL DEFAULT true,
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app.plan_versions (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_id        uuid NOT NULL REFERENCES app.plans (id) ON DELETE RESTRICT,
    version        integer NOT NULL CHECK (version >= 1),
    entitlements   jsonb NOT NULL,
    status         text NOT NULL DEFAULT 'draft'
                   CHECK (status IN ('draft', 'published', 'retired')),
    published_at   timestamptz,
    created_at     timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT plan_versions_uk UNIQUE (plan_id, version),
    CONSTRAINT plan_versions_published CHECK (
        (status = 'published') = (published_at IS NOT NULL)
    )
);

CREATE TABLE app.subscriptions (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           uuid NOT NULL REFERENCES app.tenants (id) ON DELETE CASCADE,
    plan_version_id     uuid NOT NULL REFERENCES app.plan_versions (id) ON DELETE RESTRICT,
    status              text NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active', 'pending_change', 'cancelled')),
    period_start        timestamptz NOT NULL,
    period_end          timestamptz NOT NULL,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT subscriptions_period CHECK (period_end > period_start)
);
CREATE UNIQUE INDEX subscriptions_active_uk ON app.subscriptions (tenant_id)
    WHERE status IN ('active', 'pending_change');
CREATE INDEX subscriptions_tenant_idx ON app.subscriptions (tenant_id, status);

CREATE TABLE app.usage_reservations (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id        uuid NOT NULL REFERENCES app.tenants (id) ON DELETE CASCADE,
    workspace_id     uuid,
    user_id          uuid REFERENCES app.users (id) ON DELETE SET NULL,
    ai_operation_id  text NOT NULL,
    tokens_reserved  integer NOT NULL CHECK (tokens_reserved > 0),
    tokens_settled   integer,
    status           text NOT NULL DEFAULT 'reserved'
                     CHECK (status IN ('reserved', 'settled', 'released', 'expired')),
    reserved_at      timestamptz NOT NULL DEFAULT now(),
    expires_at       timestamptz NOT NULL,
    settled_at       timestamptz,
    CONSTRAINT reservations_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT reservations_settle_cols CHECK (
        (status = 'settled') = (tokens_settled IS NOT NULL AND settled_at IS NOT NULL)
    ),
    -- stable unique operation identity for the whole reserve -> call -> settle cycle
    CONSTRAINT reservations_ai_op_uk UNIQUE (ai_operation_id),
    -- v1.2: FK target for ai_usage_ledger composite ownership FK
    CONSTRAINT reservations_tenant_id_uk UNIQUE (tenant_id, id),
    CONSTRAINT reservations_expiry CHECK (expires_at > reserved_at)
);

-- v1.4 (OWN-4): user attribution formalization. user_id IS NULL means
-- tenant-level / system consumption with NO specific human user (a deliberate,
-- contract-defined case); user_id IS NOT NULL means consumption attributable
-- to a person, who MUST be an active member of the SAME tenant.
CREATE OR REPLACE FUNCTION app.fn_guard_usage_user()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_temp
AS $$
BEGIN
  IF NEW.user_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM app.tenant_memberships tm
     WHERE tm.tenant_id = NEW.tenant_id AND tm.user_id = NEW.user_id
       AND tm.status = 'active'
  ) THEN
    RAISE EXCEPTION 'usage row references a user without active tenant membership'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS usage_reservations_user_guard ON app.usage_reservations;
CREATE TRIGGER usage_reservations_user_guard
  BEFORE INSERT OR UPDATE OF user_id ON app.usage_reservations
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_usage_user();
CREATE INDEX reservations_active_idx ON app.usage_reservations (tenant_id, expires_at)
    WHERE status = 'reserved';
CREATE INDEX reservations_workspace_idx ON app.usage_reservations (workspace_id, reserved_at);

-- Append-only. Corrections are new rows with direction='correction', never edits.
CREATE TABLE app.ai_usage_ledger (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id        uuid NOT NULL REFERENCES app.tenants (id) ON DELETE CASCADE,
    workspace_id     uuid,
    user_id          uuid REFERENCES app.users (id) ON DELETE SET NULL,
    reservation_id   uuid,
    ai_operation_id  text NOT NULL,
    model            text NOT NULL,
    operation_type   text NOT NULL,
    direction        text NOT NULL CHECK (direction IN ('charge', 'correction', 'release')),
    tokens_in        integer NOT NULL DEFAULT 0 CHECK (tokens_in >= 0),
    tokens_out       integer NOT NULL DEFAULT 0 CHECK (tokens_out >= 0),
    requests         integer NOT NULL DEFAULT 1 CHECK (requests > 0),
    source_operation_id text NOT NULL,
    period_key       text NOT NULL,   -- e.g. '2026-12'
    occurred_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ledger_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    -- v1.2 (P1-14): the settled reservation must belong to the SAME tenant as
    -- the ledger row (composite ownership FK, replaces bare-id reference).
    -- v1.3 (P1-7.2): the ledger is APPEND-ONLY, so no FK action may mutate it:
    -- SET NULL (even the column-list form) would UPDATE the row; RESTRICT
    -- protects the durable billing history and rejects the parent delete.
    CONSTRAINT ledger_reservation_fk FOREIGN KEY (tenant_id, reservation_id)
        REFERENCES app.usage_reservations (tenant_id, id) ON DELETE RESTRICT,
    -- idempotent settlement/correction: one entry per (op id, kind)
    CONSTRAINT ledger_source_op_uk UNIQUE (ai_operation_id, direction, source_operation_id)
);

-- v1.4 (OWN-4): see fn_guard_usage_user above (user attribution rule).
DROP TRIGGER IF EXISTS ai_usage_ledger_user_guard ON app.ai_usage_ledger;
CREATE TRIGGER ai_usage_ledger_user_guard
  BEFORE INSERT OR UPDATE OF user_id ON app.ai_usage_ledger
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_usage_user();

-- v1.2 (P1-14): reservation scope must match the ledger row scope exactly.
CREATE OR REPLACE FUNCTION app.fn_ledger_reservation_scope()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_temp
AS $$
DECLARE v_ws uuid;
BEGIN
  IF NEW.reservation_id IS NOT NULL THEN
    SELECT workspace_id INTO v_ws FROM app.usage_reservations
     WHERE id = NEW.reservation_id AND tenant_id = NEW.tenant_id;
    IF NOT FOUND OR v_ws IS DISTINCT FROM NEW.workspace_id THEN
      RAISE EXCEPTION 'ledger %: reservation belongs to another tenant/workspace', NEW.id
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER ledger_reservation_scope_guard
  BEFORE INSERT OR UPDATE OF reservation_id ON app.ai_usage_ledger
  FOR EACH ROW EXECUTE FUNCTION app.fn_ledger_reservation_scope();
CREATE INDEX ledger_tenant_period_idx ON app.ai_usage_ledger (tenant_id, period_key, direction);
CREATE INDEX ledger_workspace_idx ON app.ai_usage_ledger (workspace_id, occurred_at);

CREATE TABLE app.invoices (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id        uuid NOT NULL REFERENCES app.tenants (id) ON DELETE CASCADE,
    workspace_id     uuid NOT NULL,
    lead_id          uuid,
    number           text NOT NULL,
    amount           numeric(12, 2) NOT NULL CHECK (amount > 0),
    status           text NOT NULL DEFAULT 'sent'
                     CHECK (status IN ('sent', 'claimed', 'paid', 'cancelled')),
    pay_token        text NOT NULL,
    provider_payment_id text,
    purpose          text,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    paid_at          timestamptz,
    CONSTRAINT invoices_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT invoices_lead_fk FOREIGN KEY (tenant_id, workspace_id, lead_id)
        REFERENCES app.leads (tenant_id, workspace_id, id) ON DELETE SET NULL (lead_id),
    CONSTRAINT invoices_id_scope_uk UNIQUE (tenant_id, workspace_id, id),
    CONSTRAINT invoices_paid_cols CHECK (
        (status = 'paid') = (paid_at IS NOT NULL)
    )
);
CREATE UNIQUE INDEX invoices_number_uk ON app.invoices (workspace_id, number);
CREATE UNIQUE INDEX invoices_pay_token_uk ON app.invoices (pay_token);
CREATE INDEX invoices_provider_payment_idx ON app.invoices (provider_payment_id)
    WHERE provider_payment_id IS NOT NULL;

-- Append-only status history (v1.0: history[] jsonb array; target: table).
CREATE TABLE app.invoice_status_history (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL,
    workspace_id  uuid NOT NULL,
    invoice_id    uuid NOT NULL,
    from_status   text,
    to_status     text NOT NULL,
    reason        text,
    occurred_at   timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT inv_hist_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT inv_hist_invoice_fk FOREIGN KEY (tenant_id, workspace_id, invoice_id)
        REFERENCES app.invoices (tenant_id, workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX inv_hist_invoice_idx ON app.invoice_status_history (workspace_id, invoice_id, occurred_at);

CREATE TABLE app.payment_operations (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           uuid NOT NULL REFERENCES app.tenants (id) ON DELETE CASCADE,
    workspace_id        uuid NOT NULL,
    invoice_id          uuid NOT NULL,
    provider            text NOT NULL CHECK (provider IN ('yookassa', 'manual', 'sbp')),
    provider_payment_id text,
    amount              numeric(12, 2) NOT NULL CHECK (amount > 0),
    currency            char(3) NOT NULL DEFAULT 'RUB',
    status              text NOT NULL DEFAULT 'initiated'
                        CHECK (status IN ('initiated', 'pending', 'succeeded', 'failed', 'cancelled')),
    idempotency_key     text NOT NULL,
    -- v1.2 (P1-14): the settled webhook event must belong to the SAME tenant
    -- as the payment operation (composite ownership FK).
    inbox_event_id      uuid,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT payops_inbox_event_fk FOREIGN KEY (tenant_id, inbox_event_id)
        REFERENCES app.transactional_inbox (tenant_id, id) ON DELETE SET NULL (inbox_event_id),
    -- P1-3: payment belongs to the same tenant/workspace as its invoice
    CONSTRAINT payops_invoice_fk FOREIGN KEY (tenant_id, workspace_id, invoice_id)
        REFERENCES app.invoices (tenant_id, workspace_id, id) ON DELETE RESTRICT,
    CONSTRAINT payops_provider_uk UNIQUE (provider, provider_payment_id),
    CONSTRAINT payops_idem_uk UNIQUE (tenant_id, idempotency_key)
);

-- ============================================================================
-- GROUP E. Integrations and secrets
-- ============================================================================

CREATE TABLE app.integration_catalog (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code        text NOT NULL UNIQUE,
    name        text NOT NULL,
    is_active   boolean NOT NULL DEFAULT true,
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app.integration_versions (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    integration_id  uuid NOT NULL REFERENCES app.integration_catalog (id) ON DELETE CASCADE,
    version         text NOT NULL,
    scopes          jsonb NOT NULL DEFAULT '[]'::jsonb,
    is_active       boolean NOT NULL DEFAULT false,
    created_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT integ_versions_uk UNIQUE (integration_id, version),
    -- v1.4 (OWN-1): FK target proving that a chosen version belongs to the
    -- chosen integration.
    CONSTRAINT integ_versions_id_integ_uk UNIQUE (id, integration_id)
);

CREATE TABLE app.tenant_integrations (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id             uuid NOT NULL REFERENCES app.tenants (id) ON DELETE CASCADE,
    workspace_id          uuid,
    integration_id        uuid NOT NULL REFERENCES app.integration_catalog (id) ON DELETE RESTRICT,
    integration_version_id uuid NOT NULL REFERENCES app.integration_versions (id) ON DELETE RESTRICT,
    status                text NOT NULL DEFAULT 'enabled'
                          CHECK (status IN ('enabled', 'disabled', 'revoked')),
    config                jsonb NOT NULL DEFAULT '{}'::jsonb,  -- non-secret configuration
    enabled_at            timestamptz,
    disabled_at           timestamptz,
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT tenant_integrations_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT tenant_integrations_uk UNIQUE (tenant_id, integration_id),
    -- FK target for secret_references / integration_cursors composite FKs
    CONSTRAINT tenant_integrations_id_tenant_uk UNIQUE (id, tenant_id),
    CONSTRAINT tenant_integrations_status_ts CHECK (
        (status = 'enabled') = (enabled_at IS NOT NULL AND disabled_at IS NULL)
    )
);
CREATE INDEX tenant_integrations_tenant_idx ON app.tenant_integrations (tenant_id, status);

-- v1.4 (OWN-1): the attached version MUST belong to the attached integration.
-- Guarded for idempotent re-application of the script.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tenant_integrations_version_fk') THEN
    ALTER TABLE app.tenant_integrations
      ADD CONSTRAINT tenant_integrations_version_fk
      FOREIGN KEY (integration_version_id, integration_id)
      REFERENCES app.integration_versions (id, integration_id) ON DELETE RESTRICT;
  END IF;
END $$;

-- References into the external secrets subsystem (KMS/encrypted file vault).
-- Plaintext credentials are NEVER stored in business tables.
CREATE TABLE app.secret_references (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id          uuid NOT NULL REFERENCES app.tenants (id) ON DELETE CASCADE,
    tenant_integration_id uuid NOT NULL,
    provider           text NOT NULL,
    external_ref       text NOT NULL,
    key_version        integer NOT NULL DEFAULT 1,
    created_at         timestamptz NOT NULL DEFAULT now(),
    rotated_at         timestamptz,
    CONSTRAINT secrets_tenant_integ_fk FOREIGN KEY (tenant_integration_id, tenant_id)
        REFERENCES app.tenant_integrations (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT secrets_ref_uk UNIQUE (tenant_integration_id, provider, external_ref)
);

-- Replaces kv keys aiws-route:* with a durable global registry.
CREATE TABLE app.public_routes (
    route_kind    text NOT NULL CHECK (route_kind IN ('hook', 'pay', 'apikey', 'widget', 'rate')),
    route_id      text NOT NULL,
    tenant_id     uuid NOT NULL REFERENCES app.tenants (id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (route_kind, route_id),
    CONSTRAINT public_routes_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE
);

-- Replaces integration cursors stored in secrets blocks (tg update_id, mail UID).
CREATE TABLE app.integration_cursors (
    tenant_id       uuid NOT NULL REFERENCES app.tenants (id) ON DELETE CASCADE,
    tenant_integration_id uuid NOT NULL,
    cursor_kind     text NOT NULL,
    cursor_value    text NOT NULL,
    updated_at      timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_integration_id, cursor_kind),
    CONSTRAINT cursors_tenant_integ_fk FOREIGN KEY (tenant_integration_id, tenant_id)
        REFERENCES app.tenant_integrations (id, tenant_id) ON DELETE CASCADE
);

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
