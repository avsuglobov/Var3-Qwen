-- ============================================================================
-- TC-0105 «schema-D-billing-ai» — Var3-Qwen Transactional Core, wave W-1
-- (Database Foundation). POSTGRES_MIGRATION_PLAN v1.0.1, phase 01, step 5/8.
--
-- VERBATIM SLICE of Transactional Core Physical Design v1.5.1 `txcore_schema.sql`
-- (GROUP D of the reference.)
-- Contents: plans, plan_versions, subscriptions, usage_reservations, ai_usage_ledger, invoices, invoice_status_history, payment_operations (+ usage/ledger guard triggers).
-- The DDL between the slice markers below is byte-identical to the reference
-- artifact (verified by infra/txcore/verify_reference_slices.py against audit
-- branch audit/transactional-core-v1.5.1 @ 7c1d93207b11e5e12555ec23d61a007701f9e8df).
-- ============================================================================

-- ==== VERBATIM v1.5.1 SLICE BEGIN (do not edit) ====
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

-- ==== VERBATIM v1.5.1 SLICE END ====
