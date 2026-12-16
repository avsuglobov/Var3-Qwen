-- ============================================================================
-- TC-0106 «schema-E-integrations» — Var3-Qwen Transactional Core, wave W-1
-- (Database Foundation). POSTGRES_MIGRATION_PLAN v1.0.1, phase 01, step 6/8.
--
-- VERBATIM SLICE of Transactional Core Physical Design v1.5.1 `txcore_schema.sql`
-- (GROUP E of the reference.)
-- Contents: integration_catalog, integration_versions, tenant_integrations, secret_references, public_routes, integration_cursors.
-- The DDL between the slice markers below is byte-identical to the reference
-- artifact (verified by infra/txcore/verify_reference_slices.py against audit
-- branch audit/transactional-core-v1.5.1 @ 7c1d93207b11e5e12555ec23d61a007701f9e8df).
-- ============================================================================

-- ==== VERBATIM v1.5.1 SLICE BEGIN (do not edit) ====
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

-- ==== VERBATIM v1.5.1 SLICE END ====
