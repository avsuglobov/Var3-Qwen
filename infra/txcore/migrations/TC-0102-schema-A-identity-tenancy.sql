-- ============================================================================
-- TC-0102 «schema-A-identity-tenancy» — Var3-Qwen Transactional Core, wave W-1
-- (Database Foundation). POSTGRES_MIGRATION_PLAN v1.0.1, phase 01, step 2/8.
--
-- VERBATIM SLICE of Transactional Core Physical Design v1.5.1 `txcore_schema.sql`
-- (GROUP A of the reference (preceded by the file header that creates schema `app` and extension `pgcrypto`).)
-- Contents: 11 tables: users, tenants, tenant_memberships, workspaces, workspace_memberships, tenant_control, workspace_control, operator_accounts, support_grants, analytics_grants, recovery_log (+ their UNIQUE/CHECK constraints and indexes).
-- The DDL between the slice markers below is byte-identical to the reference
-- artifact (verified by infra/txcore/verify_reference_slices.py against audit
-- branch audit/transactional-core-v1.5.1 @ 7c1d93207b11e5e12555ec23d61a007701f9e8df).
-- ============================================================================

-- ==== VERBATIM v1.5.1 SLICE BEGIN (do not edit) ====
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

-- ==== VERBATIM v1.5.1 SLICE END ====
