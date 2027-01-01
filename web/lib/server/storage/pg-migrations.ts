import type { Pool, PoolClient } from "pg";

/**
 * Схема PostgreSQL (Промпт 1.1 — Этап 1, Шаг 1/3): таблицы мультитенантности и реляционного
 * хранения. Миграция идемпотентна (CREATE TABLE IF NOT EXISTS + ADD COLUMN IF NOT EXISTS)
 * и выполняется при первом создании postgres-драйвера (см. storage/postgres.ts).
 *
 * Модель изоляции: общая база, каждая строка «тяжёлых» таблиц несёт workspace_id с внешним
 * ключом на workspaces и ON DELETE CASCADE — удаление workspace удаляет все его данные.
 * Составные первичные ключи (workspace_id, id) и индексы (workspace_id, updated_at) — чтобы
 * каждая выборка API шла строго внутри арендатора (WHERE workspace_id = $1) и по индексу.
 *
 * На этом шаге (1/3) движок снимка сохраняется как единая JSON-строка в workspace_kv
 * (value JSONB); реляционные таблицы conversations/messages/leads/events — целевая модель
 * шагов 2/3: схема уже развёрнута, полнотекстовые tsvector-колонки (конфиг 'russian', GIN)
 * готовы; перевод коллекций в строки планируется следующим шагом.
 *
 * Полнотекстовый поиск: runtime-индекс — search_docs (tsvector GENERATED, конфиг 'russian',
 * GIN), область поиска — строго workspace_id текущего контекста.
 */

/** Версия схемы (для будущих пошаговых миграций). */
export const PG_SCHEMA_VERSION = 9;

/**
 * Гарантирует строку workspace в реестре (дефект smoke-теста №1): все «тяжёлые» таблицы
 * несут FK workspace_id → workspaces(id), поэтому запись данных несуществующего
 * workspace (например, default-контура — режима совместимости без реестра) отклоняется
 * внешним ключом. Guard идемпотентен: существующая строка не трогается (имя/план
 * арендатора сохраняются), конфликт slug (23505) добирает суффикс — повторов до 5.
 */
export async function ensureWorkspaceRow(client: Pool | PoolClient, ws: string): Promise<void> {
  const exists = await client.query("SELECT 1 FROM workspaces WHERE id = $1 LIMIT 1", [ws]);
  if ((exists.rowCount ?? 0) > 0) return;
  for (let attempt = 1; ; attempt += 1) {
    try {
      await client.query(
        "INSERT INTO workspaces (id, name, slug, plan) VALUES ($1, $1, $2, 'free') ON CONFLICT (id) DO NOTHING",
        [ws, attempt === 1 ? ws : `${ws}-${attempt}`]
      );
      return;
    } catch (e) {
      if ((e as { code?: string }).code !== "23505" || attempt >= 5) throw e;
    }
  }
}

/**
 * Инициализация схемы сериализована транзакционной advisory-блокировкой.
 *
 * Несколько Node/Vitest процессов могут одновременно создать независимые Pool и вызвать
 * migratePostgres() против одной БД. CREATE TABLE IF NOT EXISTS не сериализует конкурентное
 * создание relation/type в системном каталоге PostgreSQL. Блокировка берётся на выделенном
 * соединении и удерживается до COMMIT/ROLLBACK; DDL, default workspace и schema version
 * выполняются на том же соединении и в одной транзакции.
 *
 * Двухкомпонентный ключ зарезервирован для schema migration lock.
 * PostgreSQL advisory lock действует на уровне базы, поэтому синхронизирует разные процессы
 * и экземпляры приложения, а не только локальный singleton.
 */
const MIGRATION_LOCK_NAMESPACE = 1095325523; // ASCII "AIWS"
const MIGRATION_LOCK_ID = 1;

export async function migratePostgres(pool: Pool): Promise<void> {
  const client = await pool.connect();
  let transactionStarted = false;
  try {
    await client.query("BEGIN");
    transactionStarted = true;
    await client.query("SELECT pg_advisory_xact_lock($1, $2)", [
      MIGRATION_LOCK_NAMESPACE,
      MIGRATION_LOCK_ID
    ]);

    await client.query(`
    CREATE TABLE IF NOT EXISTS workspaces (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      slug        TEXT NOT NULL UNIQUE,
      plan        TEXT NOT NULL DEFAULT 'free',
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS workspace_members (
      workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      user_id       TEXT NOT NULL,
      role          TEXT NOT NULL CHECK (role IN ('admin', 'manager', 'viewer')),
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (workspace_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS workspace_members_user_idx ON workspace_members (user_id);

    CREATE TABLE IF NOT EXISTS conversations (
      workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      id            TEXT NOT NULL,
      contact_name  TEXT,
      data          JSONB NOT NULL,
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      tsv           tsvector GENERATED ALWAYS AS (
                      to_tsvector('russian', coalesce(contact_name, '') || ' ' || coalesce(data::text, ''))
                    ) STORED,
      PRIMARY KEY (workspace_id, id)
    );
    CREATE INDEX IF NOT EXISTS conversations_updated_idx ON conversations (workspace_id, updated_at);
    CREATE INDEX IF NOT EXISTS conversations_tsv_idx ON conversations USING GIN (tsv);

    CREATE TABLE IF NOT EXISTS messages (
      workspace_id     TEXT NOT NULL,
      conversation_id  TEXT NOT NULL,
      id               TEXT NOT NULL,
      direction        TEXT,
      text             TEXT,
      data             JSONB,
      created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
      tsv              tsvector GENERATED ALWAYS AS (to_tsvector('russian', coalesce(text, ''))) STORED,
      PRIMARY KEY (workspace_id, conversation_id, id),
      FOREIGN KEY (workspace_id, conversation_id) REFERENCES conversations (workspace_id, id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS messages_created_idx ON messages (workspace_id, conversation_id, created_at);
    CREATE INDEX IF NOT EXISTS messages_tsv_idx ON messages USING GIN (tsv);

    CREATE TABLE IF NOT EXISTS leads (
      workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      id            TEXT NOT NULL,
      name          TEXT,
      status        TEXT,
      data          JSONB NOT NULL,
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      tsv           tsvector GENERATED ALWAYS AS (
                      to_tsvector('russian', coalesce(name, '') || ' ' || coalesce(data->>'note', ''))
                    ) STORED,
      PRIMARY KEY (workspace_id, id)
    );
    CREATE INDEX IF NOT EXISTS leads_updated_idx ON leads (workspace_id, updated_at);
    CREATE INDEX IF NOT EXISTS leads_tsv_idx ON leads USING GIN (tsv);

    CREATE TABLE IF NOT EXISTS events (
      workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      id            TEXT NOT NULL,
      code          TEXT,
      data          JSONB,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      tsv           tsvector GENERATED ALWAYS AS (to_tsvector('russian', coalesce(data->>'text', ''))) STORED,
      PRIMARY KEY (workspace_id, id)
    );
    CREATE INDEX IF NOT EXISTS events_created_idx ON events (workspace_id, created_at);
    CREATE INDEX IF NOT EXISTS events_tsv_idx ON events USING GIN (tsv);

    CREATE TABLE IF NOT EXISTS blobs (
      workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      id            TEXT NOT NULL,
      bytes         BYTEA NOT NULL,
      mime          TEXT,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (workspace_id, id)
    );

    CREATE TABLE IF NOT EXISTS workspace_kv (
      workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      key           TEXT NOT NULL,
      value         JSONB NOT NULL,
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (workspace_id, key)
    );
    CREATE INDEX IF NOT EXISTS workspace_kv_prefix_idx ON workspace_kv (workspace_id, key text_pattern_ops);

    CREATE TABLE IF NOT EXISTS search_docs (
      workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      key           TEXT NOT NULL,
      type          TEXT NOT NULL,
      ref_id        TEXT NOT NULL,
      title         TEXT NOT NULL,
      body          TEXT NOT NULL,
      section       TEXT NOT NULL,
      type_label    TEXT NOT NULL,
      tsv           tsvector GENERATED ALWAYS AS (
                      to_tsvector('russian', coalesce(title, '') || ' ' || coalesce(body, ''))
                    ) STORED,
      PRIMARY KEY (workspace_id, key)
    );
    CREATE INDEX IF NOT EXISTS search_docs_tsv_idx ON search_docs USING GIN (tsv);
    CREATE INDEX IF NOT EXISTS search_docs_type_idx ON search_docs (workspace_id, type);

    -- W-3.1 additive Tenant control-plane schema. Legacy workspace IDs remain TEXT;
    -- no existing Workspace is assigned to a Tenant by this migration.
    CREATE TABLE IF NOT EXISTS saas_tenants (
      id            UUID PRIMARY KEY,
      name          TEXT NOT NULL,
      status        TEXT NOT NULL CHECK (status IN ('pending', 'active', 'suspended', 'closed')),
      generation_epoch BIGINT NOT NULL DEFAULT 1 CHECK (generation_epoch > 0),
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      closed_at     TIMESTAMPTZ
    );

    CREATE TABLE IF NOT EXISTS saas_tenant_workspaces (
      workspace_id  TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE RESTRICT,
      tenant_id     UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      mapping_state TEXT NOT NULL CHECK (mapping_state IN ('pending_review', 'approved')),
      approved_at   TIMESTAMPTZ,
      approved_by   TEXT,
      scope_generation_epoch BIGINT NOT NULL DEFAULT 1 CHECK (scope_generation_epoch > 0),
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      CHECK (
        (mapping_state = 'pending_review' AND approved_at IS NULL AND approved_by IS NULL)
        OR
        (mapping_state = 'approved' AND approved_at IS NOT NULL AND approved_by IS NOT NULL)
      )
    );
    ALTER TABLE saas_tenant_workspaces
      ADD COLUMN IF NOT EXISTS scope_generation_epoch BIGINT NOT NULL DEFAULT 1;
    DO $w4_workspace_epoch_constraints$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'saas_tenant_workspaces_scope_generation_epoch_positive'
          AND conrelid = 'saas_tenant_workspaces'::regclass
      ) THEN
        ALTER TABLE saas_tenant_workspaces
          ADD CONSTRAINT saas_tenant_workspaces_scope_generation_epoch_positive
          CHECK (scope_generation_epoch > 0) NOT VALID;
      END IF;
    END $w4_workspace_epoch_constraints$;
    ALTER TABLE saas_tenant_workspaces
      VALIDATE CONSTRAINT saas_tenant_workspaces_scope_generation_epoch_positive;

    CREATE UNIQUE INDEX IF NOT EXISTS saas_tenant_workspaces_tenant_workspace_uidx
      ON saas_tenant_workspaces (tenant_id, workspace_id);
    CREATE INDEX IF NOT EXISTS saas_tenant_workspaces_tenant_idx
      ON saas_tenant_workspaces (tenant_id, mapping_state);

    CREATE TABLE IF NOT EXISTS saas_tenant_memberships (
      tenant_id     UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      user_id       TEXT NOT NULL,
      role          TEXT NOT NULL CHECK (role IN ('tenant_admin', 'member')),
      status        TEXT NOT NULL CHECK (status IN ('active', 'suspended', 'revoked')),
      version       BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
      scope_generation_epoch BIGINT NOT NULL DEFAULT 1 CHECK (scope_generation_epoch > 0),
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      revoked_at    TIMESTAMPTZ,
      PRIMARY KEY (tenant_id, user_id),
      CHECK ((status = 'revoked' AND revoked_at IS NOT NULL) OR (status <> 'revoked' AND revoked_at IS NULL))
    );
    -- Additive upgrade for databases that already have the W-3.1 tables.
    ALTER TABLE saas_tenants
      ADD COLUMN IF NOT EXISTS generation_epoch BIGINT NOT NULL DEFAULT 1;
    ALTER TABLE saas_tenant_memberships
      ADD COLUMN IF NOT EXISTS scope_generation_epoch BIGINT NOT NULL DEFAULT 1;
    DO $w4_epoch_constraints$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'saas_tenants_generation_epoch_positive'
          AND conrelid = 'saas_tenants'::regclass
      ) THEN
        ALTER TABLE saas_tenants
          ADD CONSTRAINT saas_tenants_generation_epoch_positive
          CHECK (generation_epoch > 0) NOT VALID;
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'saas_tenant_memberships_scope_generation_epoch_positive'
          AND conrelid = 'saas_tenant_memberships'::regclass
      ) THEN
        ALTER TABLE saas_tenant_memberships
          ADD CONSTRAINT saas_tenant_memberships_scope_generation_epoch_positive
          CHECK (scope_generation_epoch > 0) NOT VALID;
      END IF;
    END $w4_epoch_constraints$;
    ALTER TABLE saas_tenants VALIDATE CONSTRAINT saas_tenants_generation_epoch_positive;
    ALTER TABLE saas_tenant_memberships VALIDATE CONSTRAINT saas_tenant_memberships_scope_generation_epoch_positive;

    CREATE INDEX IF NOT EXISTS saas_tenant_memberships_user_idx
      ON saas_tenant_memberships (user_id, status);

    -- Platform operators are a separate authority; this table is intentionally unseeded.
    CREATE TABLE IF NOT EXISTS saas_platform_operator_grants (
      user_id       TEXT PRIMARY KEY,
      status        TEXT NOT NULL CHECK (status IN ('active', 'revoked')),
      granted_by    TEXT NOT NULL,
      granted_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      revoked_by    TEXT,
      revoked_at    TIMESTAMPTZ,
      CHECK (
        (status = 'active' AND revoked_by IS NULL AND revoked_at IS NULL)
        OR
        (status = 'revoked' AND revoked_by IS NOT NULL AND revoked_at IS NOT NULL)
      )
    );

    CREATE TABLE IF NOT EXISTS saas_control_plane_audit (
      id            UUID PRIMARY KEY,
      actor_user_id TEXT NOT NULL,
      tenant_id     UUID REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      workspace_id  TEXT REFERENCES workspaces(id) ON DELETE RESTRICT,
      action        TEXT NOT NULL,
      target_type   TEXT NOT NULL,
      target_id     TEXT NOT NULL,
      outcome       TEXT NOT NULL CHECK (outcome IN ('success', 'denied', 'failure')),
      metadata      JSONB NOT NULL DEFAULT '{}'::jsonb,
      occurred_at   TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS saas_control_plane_audit_tenant_time_idx
      ON saas_control_plane_audit (tenant_id, occurred_at DESC);
    CREATE INDEX IF NOT EXISTS saas_control_plane_audit_actor_time_idx
      ON saas_control_plane_audit (actor_user_id, occurred_at DESC);


    -- W-4.9 versioned SaaS commercial catalog. No catalog rows or plan values are seeded.
    CREATE TABLE IF NOT EXISTS saas_commercial_owner_approvals (
      id UUID PRIMARY KEY, action_type TEXT NOT NULL CHECK (action_type IN ('plan.publish', 'subscription.activate')),
      target_id TEXT NOT NULL, terms_sha256 CHAR(64) NOT NULL CHECK (terms_sha256 ~ '^[0-9a-f]{64}$'),
      terms_snapshot JSONB NOT NULL CHECK (jsonb_typeof(terms_snapshot) = 'object'),
      approval_ref TEXT NOT NULL UNIQUE CHECK (length(btrim(approval_ref)) BETWEEN 1 AND 500),
      approved_by TEXT NOT NULL, identity_evidence_ref TEXT NOT NULL CHECK (length(btrim(identity_evidence_ref)) BETWEEN 1 AND 1000),
      approved_at TIMESTAMPTZ NOT NULL, issued_by TEXT NOT NULL, issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      expires_at TIMESTAMPTZ NOT NULL, status TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'consumed', 'revoked')),
      consumed_by TEXT, consumed_at TIMESTAMPTZ, revoked_by TEXT, revoked_at TIMESTAMPTZ,
      CHECK (expires_at > approved_at), CHECK (issued_by <> approved_by),
      CHECK (
        (status = 'issued' AND consumed_by IS NULL AND consumed_at IS NULL AND revoked_by IS NULL AND revoked_at IS NULL)
        OR (status = 'consumed' AND consumed_by IS NOT NULL AND consumed_at IS NOT NULL AND revoked_by IS NULL AND revoked_at IS NULL AND consumed_by <> approved_by AND consumed_by <> issued_by)
        OR (status = 'revoked' AND consumed_by IS NULL AND consumed_at IS NULL AND revoked_by IS NOT NULL AND revoked_at IS NOT NULL)
      ),
      UNIQUE (id, action_type, target_id, terms_sha256)
    );
    ALTER TABLE saas_commercial_owner_approvals ADD COLUMN IF NOT EXISTS terms_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb;
    ALTER TABLE saas_commercial_owner_approvals ALTER COLUMN terms_snapshot DROP DEFAULT;
    CREATE INDEX IF NOT EXISTS saas_commercial_owner_approvals_target_idx ON saas_commercial_owner_approvals (action_type, target_id, status, expires_at);
    CREATE OR REPLACE FUNCTION saas_guard_commercial_owner_approval()
    RETURNS trigger LANGUAGE plpgsql AS $w4_owner_approval_guard$
    BEGIN
      IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'issued' OR NEW.consumed_by IS NOT NULL OR NEW.consumed_at IS NOT NULL
           OR NEW.revoked_by IS NOT NULL OR NEW.revoked_at IS NOT NULL
           OR NOT EXISTS (SELECT 1 FROM saas_platform_operator_grants g WHERE g.user_id = NEW.issued_by AND g.status = 'active')
        THEN RAISE EXCEPTION 'commercial owner approval issuance requires an active Platform Operator and a fresh issued record' USING ERRCODE = '42501'; END IF;
        RETURN NEW;
      END IF;
      IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'commercial owner approval evidence is retained' USING ERRCODE = '55000'; END IF;
      IF ROW(NEW.id, NEW.action_type, NEW.target_id, NEW.terms_sha256, NEW.terms_snapshot, NEW.approval_ref,
             NEW.approved_by, NEW.identity_evidence_ref, NEW.approved_at, NEW.issued_by, NEW.issued_at, NEW.expires_at)
         IS DISTINCT FROM
         ROW(OLD.id, OLD.action_type, OLD.target_id, OLD.terms_sha256, OLD.terms_snapshot, OLD.approval_ref,
             OLD.approved_by, OLD.identity_evidence_ref, OLD.approved_at, OLD.issued_by, OLD.issued_at, OLD.expires_at)
      THEN RAISE EXCEPTION 'commercial owner approval evidence is immutable' USING ERRCODE = '55000'; END IF;
      IF OLD.status <> 'issued' OR NEW.status NOT IN ('consumed', 'revoked') THEN
        RAISE EXCEPTION 'commercial owner approval permits only one-way consumption or revocation' USING ERRCODE = '55000';
      END IF;
      RETURN NEW;
    END;
    $w4_owner_approval_guard$;
    DROP TRIGGER IF EXISTS saas_commercial_owner_approval_guard ON saas_commercial_owner_approvals;
    CREATE TRIGGER saas_commercial_owner_approval_guard BEFORE INSERT OR UPDATE OR DELETE ON saas_commercial_owner_approvals
      FOR EACH ROW EXECUTE FUNCTION saas_guard_commercial_owner_approval();

    CREATE TABLE IF NOT EXISTS saas_plan_catalog (
      id UUID PRIMARY KEY,
      code TEXT NOT NULL UNIQUE CHECK (code ~ '^[a-z][a-z0-9_-]{1,63}$'),
      name TEXT NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS saas_plan_versions (
      id UUID PRIMARY KEY,
      plan_id UUID NOT NULL REFERENCES saas_plan_catalog(id) ON DELETE RESTRICT,
      version INTEGER NOT NULL CHECK (version > 0),
      status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'retired')),
      currency CHAR(3),
      amount_minor BIGINT CHECK (amount_minor IS NULL OR amount_minor >= 0),
      billing_interval TEXT CHECK (billing_interval IS NULL OR billing_interval IN ('month', 'year')),
      entitlements JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(entitlements) = 'object'),
      owner_approval_ref TEXT,
      owner_approval_evidence_id UUID REFERENCES saas_commercial_owner_approvals(id) ON DELETE RESTRICT,
      owner_approved_by TEXT,
      published_by TEXT,
      owner_approved_at TIMESTAMPTZ,
      published_at TIMESTAMPTZ,
      retired_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (plan_id, version),
      CHECK (
        status <> 'published'
        OR (
          currency IS NOT NULL
          AND currency ~ '^[A-Z]{3}$'
          AND amount_minor IS NOT NULL
          AND billing_interval IS NOT NULL
          AND billing_interval IN ('month', 'year')
          AND owner_approval_ref IS NOT NULL
          AND owner_approval_evidence_id IS NOT NULL
          AND length(btrim(owner_approval_ref)) > 0
          AND owner_approved_by IS NOT NULL
          AND length(btrim(owner_approved_by)) > 0
          AND published_by IS NOT NULL
          AND length(btrim(published_by)) > 0
          AND owner_approved_by <> published_by
          AND owner_approved_at IS NOT NULL
          AND published_at IS NOT NULL
          AND entitlements ?& ARRAY['ai.period_tokens','workspaces.max','users.active.max','leads.max','integrations.max']
          AND jsonb_typeof(entitlements->'ai.period_tokens') = 'number'
          AND (entitlements->>'ai.period_tokens') ~ '^[0-9]+$'
          AND jsonb_typeof(entitlements->'workspaces.max') = 'number'
          AND (entitlements->>'workspaces.max') ~ '^[0-9]+$'
          AND jsonb_typeof(entitlements->'users.active.max') = 'number'
          AND (entitlements->>'users.active.max') ~ '^[0-9]+$'
          AND jsonb_typeof(entitlements->'leads.max') = 'number'
          AND (entitlements->>'leads.max') ~ '^[0-9]+$'
          AND jsonb_typeof(entitlements->'integrations.max') = 'number'
          AND (entitlements->>'integrations.max') ~ '^[0-9]+$'
          AND (entitlements->>'ai.period_tokens')::numeric <= 9007199254740991
          AND (entitlements->>'workspaces.max')::numeric <= 9007199254740991
          AND (entitlements->>'users.active.max')::numeric <= 9007199254740991
          AND (entitlements->>'leads.max')::numeric <= 9007199254740991
          AND (entitlements->>'integrations.max')::numeric <= 9007199254740991
        )
      ),
      CHECK (status <> 'retired' OR retired_at IS NOT NULL)
    );
    ALTER TABLE saas_plan_versions ADD COLUMN IF NOT EXISTS owner_approval_evidence_id UUID REFERENCES saas_commercial_owner_approvals(id) ON DELETE RESTRICT;
    CREATE INDEX IF NOT EXISTS saas_plan_versions_status_idx
      ON saas_plan_versions (plan_id, status, version DESC);

    CREATE OR REPLACE FUNCTION saas_guard_plan_version_mutation()
    RETURNS trigger LANGUAGE plpgsql AS $w4_plan_guard$
    BEGIN
      IF TG_OP = 'DELETE' AND OLD.status <> 'draft' THEN
        RAISE EXCEPTION 'published and retired plan versions cannot be deleted' USING ERRCODE = '55000';
      END IF;
      IF TG_OP = 'DELETE' THEN
        RETURN OLD;
      END IF;
      IF OLD.status = 'draft' THEN
        IF NEW.status NOT IN ('draft', 'published') THEN RAISE EXCEPTION 'invalid plan version transition' USING ERRCODE = '55000'; END IF;
        IF NEW.status = 'published' AND NOT EXISTS (
          SELECT 1 FROM saas_commercial_owner_approvals a
           WHERE a.id = NEW.owner_approval_evidence_id AND a.action_type = 'plan.publish'
             AND a.target_id = NEW.id::text AND a.status = 'consumed'
             AND a.consumed_by = NEW.published_by AND a.approved_by = NEW.owner_approved_by
             AND a.approval_ref = NEW.owner_approval_ref AND a.approved_at = NEW.owner_approved_at
             AND a.terms_snapshot = jsonb_build_object(
               'planId', NEW.plan_id::text, 'version', NEW.version, 'currency', btrim(NEW.currency),
               'amountMinor', NEW.amount_minor, 'billingInterval', NEW.billing_interval, 'entitlements', NEW.entitlements
             )
        ) THEN RAISE EXCEPTION 'published plan requires matching consumed owner approval evidence' USING ERRCODE = '55000'; END IF;
        RETURN NEW;
      END IF;
      IF OLD.status = 'published'
         AND NEW.status = 'retired'
         AND NEW.retired_at IS NOT NULL
         AND ROW(NEW.id, NEW.plan_id, NEW.version, NEW.currency, NEW.amount_minor,
                 NEW.billing_interval, NEW.entitlements, NEW.owner_approval_ref, NEW.owner_approval_evidence_id,
                 NEW.owner_approved_by, NEW.published_by, NEW.owner_approved_at, NEW.published_at, NEW.created_at)
             IS NOT DISTINCT FROM
             ROW(OLD.id, OLD.plan_id, OLD.version, OLD.currency, OLD.amount_minor,
                 OLD.billing_interval, OLD.entitlements, OLD.owner_approval_ref, OLD.owner_approval_evidence_id,
                 OLD.owner_approved_by, OLD.published_by, OLD.owner_approved_at, OLD.published_at, OLD.created_at)
      THEN
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'published and retired plan versions are immutable' USING ERRCODE = '55000';
    END;
    $w4_plan_guard$;
    DROP TRIGGER IF EXISTS saas_plan_version_immutable ON saas_plan_versions;
    CREATE TRIGGER saas_plan_version_immutable
      BEFORE UPDATE OR DELETE ON saas_plan_versions
      FOR EACH ROW EXECUTE FUNCTION saas_guard_plan_version_mutation();

    CREATE TABLE IF NOT EXISTS saas_tenant_subscriptions (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      plan_version_id UUID NOT NULL REFERENCES saas_plan_versions(id) ON DELETE RESTRICT,
      status TEXT NOT NULL CHECK (status IN ('pending_activation', 'active', 'pending_change', 'cancelled')),
      period_start TIMESTAMPTZ NOT NULL,
      period_end TIMESTAMPTZ NOT NULL CHECK (period_end > period_start),
      idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 160),
      created_by TEXT NOT NULL,
      activation_approval_ref TEXT,
      activation_approval_evidence_id UUID REFERENCES saas_commercial_owner_approvals(id) ON DELETE RESTRICT,
      activation_actor_user_id TEXT,
      activation_approved_by TEXT,
      activation_approved_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (tenant_id, idempotency_key),
      CHECK (status <> 'active' OR (
        activation_approval_ref IS NOT NULL AND activation_approval_evidence_id IS NOT NULL AND length(btrim(activation_approval_ref)) > 0
        AND activation_actor_user_id IS NOT NULL AND length(btrim(activation_actor_user_id)) > 0
        AND activation_approved_by IS NOT NULL AND length(btrim(activation_approved_by)) > 0
        AND activation_approved_at IS NOT NULL AND activation_approved_by <> activation_actor_user_id
      ))
    );
    ALTER TABLE saas_tenant_subscriptions ADD COLUMN IF NOT EXISTS activation_approval_evidence_id UUID REFERENCES saas_commercial_owner_approvals(id) ON DELETE RESTRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS saas_tenant_subscriptions_one_current_idx
      ON saas_tenant_subscriptions (tenant_id)
      WHERE status IN ('pending_activation', 'active', 'pending_change');
    CREATE INDEX IF NOT EXISTS saas_tenant_subscriptions_tenant_time_idx
      ON saas_tenant_subscriptions (tenant_id, created_at DESC);

    CREATE OR REPLACE FUNCTION saas_guard_subscription_mutation()
    RETURNS trigger LANGUAGE plpgsql AS $w4_subscription_guard$
    BEGIN
      IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'subscription records are retained' USING ERRCODE = '55000';
      END IF;
      IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'pending_activation'
           OR NEW.activation_approval_ref IS NOT NULL
           OR NEW.activation_approval_evidence_id IS NOT NULL
           OR NEW.activation_actor_user_id IS NOT NULL
           OR NEW.activation_approved_by IS NOT NULL
           OR NEW.activation_approved_at IS NOT NULL
        THEN
          RAISE EXCEPTION 'subscriptions must be created pending commercial approval' USING ERRCODE = '55000';
        END IF;
        RETURN NEW;
      END IF;
      IF ROW(NEW.id, NEW.tenant_id, NEW.plan_version_id, NEW.period_start,
             NEW.period_end, NEW.idempotency_key, NEW.created_by, NEW.created_at)
         IS DISTINCT FROM
         ROW(OLD.id, OLD.tenant_id, OLD.plan_version_id, OLD.period_start,
             OLD.period_end, OLD.idempotency_key, OLD.created_by, OLD.created_at)
      THEN
        RAISE EXCEPTION 'subscription identity and commercial terms are immutable' USING ERRCODE = '55000';
      END IF;
      IF OLD.status = 'pending_activation' AND NEW.status = 'active' THEN
        IF NEW.activation_approval_ref IS NULL OR length(btrim(NEW.activation_approval_ref)) = 0
           OR NEW.activation_approval_evidence_id IS NULL
           OR NEW.activation_actor_user_id IS NULL OR length(btrim(NEW.activation_actor_user_id)) = 0
           OR NEW.activation_approved_by IS NULL OR length(btrim(NEW.activation_approved_by)) = 0
           OR NEW.activation_approved_at IS NULL OR NEW.activation_approved_by = NEW.activation_actor_user_id
        THEN RAISE EXCEPTION 'active subscription requires separate owner approval evidence' USING ERRCODE = '55000'; END IF;
        IF NOT EXISTS (
          SELECT 1 FROM saas_commercial_owner_approvals a
           WHERE a.id = NEW.activation_approval_evidence_id AND a.action_type = 'subscription.activate'
             AND a.target_id = NEW.id::text AND a.status = 'consumed'
             AND a.consumed_by = NEW.activation_actor_user_id AND a.approved_by = NEW.activation_approved_by
             AND a.approval_ref = NEW.activation_approval_ref AND a.approved_at = NEW.activation_approved_at
             AND a.terms_snapshot = jsonb_build_object(
               'tenantId', NEW.tenant_id::text, 'planVersionId', NEW.plan_version_id::text,
               'periodStart', to_char(NEW.period_start AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
               'periodEnd', to_char(NEW.period_end AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
             )
        ) THEN RAISE EXCEPTION 'active subscription requires matching consumed owner approval evidence' USING ERRCODE = '55000'; END IF;
        RETURN NEW;
      END IF;
      IF ROW(NEW.activation_approval_ref, NEW.activation_approval_evidence_id, NEW.activation_actor_user_id, NEW.activation_approved_by, NEW.activation_approved_at)
         IS DISTINCT FROM
         ROW(OLD.activation_approval_ref, OLD.activation_approval_evidence_id, OLD.activation_actor_user_id, OLD.activation_approved_by, OLD.activation_approved_at)
      THEN
        RAISE EXCEPTION 'subscription approval evidence is immutable' USING ERRCODE = '55000';
      END IF;
      IF NEW.status = OLD.status THEN
        RETURN NEW;
      END IF;
      IF (OLD.status = 'pending_activation' AND NEW.status = 'cancelled')
         OR (OLD.status = 'active' AND NEW.status IN ('pending_change', 'cancelled'))
         OR (OLD.status = 'pending_change' AND NEW.status IN ('active', 'cancelled'))
      THEN
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'invalid subscription status transition' USING ERRCODE = '55000';
    END;
    $w4_subscription_guard$;
    DROP TRIGGER IF EXISTS saas_subscription_immutable ON saas_tenant_subscriptions;
    CREATE TRIGGER saas_subscription_immutable
      BEFORE INSERT OR UPDATE OR DELETE ON saas_tenant_subscriptions
      FOR EACH ROW EXECUTE FUNCTION saas_guard_subscription_mutation();


    -- W-4.11: quota and integration inventory foundation. No numeric overrides are seeded.
    CREATE TABLE IF NOT EXISTS saas_tenant_integrations (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      workspace_id TEXT NOT NULL,
      integration_key TEXT NOT NULL CHECK (length(btrim(integration_key)) BETWEEN 1 AND 120),
      status TEXT NOT NULL CHECK (status IN ('pending', 'active', 'suspended', 'revoked')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (tenant_id, integration_key),
      UNIQUE (workspace_id, integration_key),
      FOREIGN KEY (tenant_id, workspace_id) REFERENCES saas_tenant_workspaces(tenant_id, workspace_id) ON DELETE RESTRICT
    );
    CREATE INDEX IF NOT EXISTS saas_tenant_integrations_usage_idx
      ON saas_tenant_integrations (tenant_id, status);

    -- W-4.12: AI credit lots, append-only ledger, reservations and per-user limits.
    -- Credits are accounting units. No cost-to-credit conversion or paid package is defined here.
    CREATE TABLE IF NOT EXISTS saas_ai_credit_lots (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      lot_kind TEXT NOT NULL CHECK (lot_kind IN ('plan_period', 'purchased', 'correction')),
      issued_credits BIGINT NOT NULL CHECK (issued_credits > 0),
      expires_at TIMESTAMPTZ,
      source_ref TEXT NOT NULL CHECK (length(btrim(source_ref)) BETWEEN 1 AND 240),
      created_by TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (tenant_id, source_ref),
      UNIQUE (tenant_id, id),
      CHECK ((lot_kind = 'purchased' AND expires_at IS NULL) OR (lot_kind <> 'purchased' AND expires_at IS NOT NULL))
    );
    CREATE INDEX IF NOT EXISTS saas_ai_credit_lots_spend_order_idx
      ON saas_ai_credit_lots (tenant_id, expires_at ASC NULLS LAST, created_at ASC);

    CREATE TABLE IF NOT EXISTS saas_ai_usage_reservations (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      user_id TEXT NOT NULL,
      category TEXT NOT NULL CHECK (length(btrim(category)) BETWEEN 2 AND 80),
      operation_id TEXT NOT NULL CHECK (length(btrim(operation_id)) BETWEEN 1 AND 160),
      estimated_credits BIGINT CHECK (estimated_credits IS NULL OR estimated_credits >= 0),
      actual_credits BIGINT CHECK (actual_credits IS NULL OR actual_credits >= 0),
      status TEXT NOT NULL CHECK (status IN ('reserved', 'settled', 'released', 'expired')),
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      settled_at TIMESTAMPTZ,
      UNIQUE (tenant_id, operation_id),
      UNIQUE (tenant_id, id),
      FOREIGN KEY (tenant_id, user_id) REFERENCES saas_tenant_memberships(tenant_id, user_id) ON DELETE RESTRICT,
      CHECK ((status = 'settled' AND actual_credits IS NOT NULL AND settled_at IS NOT NULL)
          OR (status <> 'settled' AND actual_credits IS NULL AND settled_at IS NULL))
    );
    CREATE INDEX IF NOT EXISTS saas_ai_usage_reservations_active_idx
      ON saas_ai_usage_reservations (tenant_id, user_id, category, status, expires_at);

    CREATE TABLE IF NOT EXISTS saas_ai_credit_ledger (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      lot_id UUID,
      reservation_id UUID,
      user_id TEXT,
      category TEXT,
      operation_id TEXT NOT NULL CHECK (length(btrim(operation_id)) BETWEEN 1 AND 160),
      entry_type TEXT NOT NULL CHECK (entry_type IN ('grant', 'consume', 'release', 'expiry', 'correction', 'in_flight_overage')),
      delta_credits BIGINT NOT NULL CHECK (delta_credits <> 0),
      idempotency_key TEXT NOT NULL CHECK (length(btrim(idempotency_key)) BETWEEN 1 AND 160),
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
      occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (tenant_id, idempotency_key),
      FOREIGN KEY (tenant_id, lot_id) REFERENCES saas_ai_credit_lots(tenant_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, reservation_id) REFERENCES saas_ai_usage_reservations(tenant_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, user_id) REFERENCES saas_tenant_memberships(tenant_id, user_id) ON DELETE RESTRICT,
      CHECK (((entry_type IN ('grant', 'release')) AND delta_credits > 0) OR
             ((entry_type IN ('consume', 'expiry', 'in_flight_overage') AND delta_credits < 0)) OR entry_type = 'correction'),
      CHECK (entry_type <> 'grant' OR lot_id IS NOT NULL)
    );
    CREATE INDEX IF NOT EXISTS saas_ai_credit_ledger_tenant_time_idx
      ON saas_ai_credit_ledger (tenant_id, occurred_at DESC);
    CREATE INDEX IF NOT EXISTS saas_ai_credit_ledger_user_period_idx
      ON saas_ai_credit_ledger (tenant_id, user_id, category, occurred_at DESC);

    CREATE TABLE IF NOT EXISTS saas_ai_user_limits (
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      user_id TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT '*' CHECK (category = '*' OR length(btrim(category)) BETWEEN 2 AND 80),
      period_key TEXT NOT NULL CHECK (length(btrim(period_key)) BETWEEN 1 AND 80),
      max_credits BIGINT NOT NULL CHECK (max_credits >= 0),
      delegated_by TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (tenant_id, user_id, category, period_key),
      FOREIGN KEY (tenant_id, user_id) REFERENCES saas_tenant_memberships(tenant_id, user_id) ON DELETE RESTRICT
    );

    CREATE OR REPLACE FUNCTION saas_guard_ai_credit_ledger_append_only()
    RETURNS trigger LANGUAGE plpgsql AS $w4_ai_ledger_guard$
    BEGIN
      RAISE EXCEPTION 'AI credit ledger is append-only' USING ERRCODE = '55000';
    END;
    $w4_ai_ledger_guard$;
    DROP TRIGGER IF EXISTS saas_ai_credit_ledger_append_only ON saas_ai_credit_ledger;
    CREATE TRIGGER saas_ai_credit_ledger_append_only
      BEFORE UPDATE OR DELETE ON saas_ai_credit_ledger
      FOR EACH ROW EXECUTE FUNCTION saas_guard_ai_credit_ledger_append_only();

    CREATE OR REPLACE FUNCTION saas_guard_ai_credit_lot_immutable()
    RETURNS trigger LANGUAGE plpgsql AS $w4_ai_lot_guard$
    BEGIN
      RAISE EXCEPTION 'AI credit lot issuance is immutable' USING ERRCODE = '55000';
    END;
    $w4_ai_lot_guard$;
    DROP TRIGGER IF EXISTS saas_ai_credit_lot_immutable ON saas_ai_credit_lots;
    CREATE TRIGGER saas_ai_credit_lot_immutable
      BEFORE UPDATE OR DELETE ON saas_ai_credit_lots
      FOR EACH ROW EXECUTE FUNCTION saas_guard_ai_credit_lot_immutable();

    CREATE OR REPLACE FUNCTION saas_guard_ai_reservation_transition()
    RETURNS trigger LANGUAGE plpgsql AS $w4_ai_reservation_guard$
    BEGIN
      IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'AI usage reservations are retained' USING ERRCODE = '55000';
      END IF;
      IF ROW(NEW.id, NEW.tenant_id, NEW.user_id, NEW.category, NEW.operation_id, NEW.estimated_credits, NEW.expires_at, NEW.created_at)
         IS DISTINCT FROM
         ROW(OLD.id, OLD.tenant_id, OLD.user_id, OLD.category, OLD.operation_id, OLD.estimated_credits, OLD.expires_at, OLD.created_at)
      THEN
        RAISE EXCEPTION 'AI usage reservation identity is immutable' USING ERRCODE = '55000';
      END IF;
      IF OLD.status <> 'reserved' OR NEW.status NOT IN ('settled', 'released', 'expired') THEN
        RAISE EXCEPTION 'invalid AI usage reservation transition' USING ERRCODE = '55000';
      END IF;
      RETURN NEW;
    END;
    $w4_ai_reservation_guard$;
    DROP TRIGGER IF EXISTS saas_ai_usage_reservation_guard ON saas_ai_usage_reservations;
    CREATE TRIGGER saas_ai_usage_reservation_guard
      BEFORE UPDATE OR DELETE ON saas_ai_usage_reservations
      FOR EACH ROW EXECUTE FUNCTION saas_guard_ai_reservation_transition();

    -- W-4.13: RBAC/ABAC foundation. No role grants or user assignments are seeded.
    CREATE TABLE IF NOT EXISTS saas_permissions (
      code TEXT PRIMARY KEY CHECK (code ~ '^[a-z][a-z0-9_.-]{1,119}$'),
      description TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    INSERT INTO saas_permissions (code, description) VALUES
      ('view', 'View permitted organization records'),
      ('create', 'Create organization records'),
      ('update', 'Update permitted organization records'),
      ('delete', 'Delete permitted organization records'),
      ('export', 'Export organization data'),
      ('import', 'Import organization data'),
      ('reassign', 'Reassign organization records'),
      ('manage_crm', 'Manage CRM configuration and processes'),
      ('manage_members', 'Manage organization members and roles'),
      ('manage_billing', 'Manage commercial settings and subscription'),
      ('manage_quotas', 'Manage organization resource quotas'),
      ('manage_ai_limits', 'Manage delegated personal AI limits')
    ON CONFLICT (code) DO NOTHING;

    CREATE TABLE IF NOT EXISTS saas_tenant_roles (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      role_code TEXT NOT NULL CHECK (role_code ~ '^[a-z][a-z0-9_-]{1,63}$'),
      display_name TEXT NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 120),
      system_role BOOLEAN NOT NULL DEFAULT FALSE,
      created_by TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (tenant_id, role_code),
      UNIQUE (tenant_id, id)
    );
    CREATE TABLE IF NOT EXISTS saas_tenant_role_permissions (
      tenant_id UUID NOT NULL,
      role_id UUID NOT NULL,
      permission_code TEXT NOT NULL REFERENCES saas_permissions(code) ON DELETE RESTRICT,
      PRIMARY KEY (tenant_id, role_id, permission_code),
      FOREIGN KEY (tenant_id, role_id) REFERENCES saas_tenant_roles(tenant_id, id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS saas_tenant_teams (
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      team_id TEXT NOT NULL CHECK (length(btrim(team_id)) BETWEEN 1 AND 120),
      name TEXT NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
      created_by TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (tenant_id, team_id)
    );
    CREATE TABLE IF NOT EXISTS saas_tenant_team_memberships (
      tenant_id UUID NOT NULL,
      team_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      assigned_by TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      revoked_at TIMESTAMPTZ,
      PRIMARY KEY (tenant_id, team_id, user_id),
      FOREIGN KEY (tenant_id, team_id) REFERENCES saas_tenant_teams(tenant_id, team_id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, user_id) REFERENCES saas_tenant_memberships(tenant_id, user_id) ON DELETE RESTRICT
    );
    CREATE TABLE IF NOT EXISTS saas_tenant_role_assignments (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL,
      user_id TEXT NOT NULL,
      role_id UUID NOT NULL,
      scope_type TEXT NOT NULL CHECK (scope_type IN ('own', 'team', 'org')),
      team_id TEXT,
      assigned_by TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      revoked_at TIMESTAMPTZ,
      FOREIGN KEY (tenant_id, role_id) REFERENCES saas_tenant_roles(tenant_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, team_id) REFERENCES saas_tenant_teams(tenant_id, team_id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, user_id) REFERENCES saas_tenant_memberships(tenant_id, user_id) ON DELETE RESTRICT,
      CHECK ((scope_type = 'team' AND team_id IS NOT NULL) OR (scope_type <> 'team' AND team_id IS NULL))
    );
    CREATE INDEX IF NOT EXISTS saas_tenant_role_assignments_user_idx
      ON saas_tenant_role_assignments (tenant_id, user_id) WHERE revoked_at IS NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS saas_tenant_role_assignments_active_unique_idx
      ON saas_tenant_role_assignments (tenant_id, user_id, role_id, scope_type, COALESCE(team_id, ''))
      WHERE revoked_at IS NULL;

    -- W-4.16: durable tenant-scoped raw provider usage. No token-to-credit conversion is assumed.
    CREATE TABLE IF NOT EXISTS saas_ai_provider_usage (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      user_id TEXT,
      actor_type TEXT NOT NULL DEFAULT 'member' CHECK (actor_type IN ('member','public_widget_anonymous','public_route_anonymous','system_worker')),
      operation_id TEXT NOT NULL CHECK (length(btrim(operation_id)) BETWEEN 1 AND 160),
      category TEXT NOT NULL CHECK (length(btrim(category)) BETWEEN 2 AND 80),
      provider TEXT NOT NULL CHECK (length(btrim(provider)) BETWEEN 1 AND 120),
      model TEXT,
      prompt_tokens BIGINT NOT NULL CHECK (prompt_tokens >= 0),
      completion_tokens BIGINT NOT NULL CHECK (completion_tokens >= 0),
      total_tokens BIGINT NOT NULL CHECK (total_tokens >= 0),
      usage_unit TEXT NOT NULL DEFAULT 'tokens' CONSTRAINT saas_ai_provider_usage_unit_check CHECK (usage_unit IN ('tokens', 'characters', 'requests')),
      usage_amount BIGINT NOT NULL DEFAULT 0 CONSTRAINT saas_ai_provider_usage_amount_check CHECK (usage_amount >= 0),
      outcome TEXT NOT NULL DEFAULT 'confirmed' CONSTRAINT saas_ai_provider_usage_outcome_check CHECK (outcome IN ('confirmed', 'unknown')),
      idempotency_key TEXT NOT NULL CHECK (length(btrim(idempotency_key)) BETWEEN 1 AND 200),
      occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
      UNIQUE (tenant_id, idempotency_key),
      FOREIGN KEY (tenant_id, user_id) REFERENCES saas_tenant_memberships(tenant_id, user_id) ON DELETE RESTRICT,
      CONSTRAINT saas_ai_provider_usage_actor_user_check CHECK ((actor_type = 'member' AND user_id IS NOT NULL) OR (actor_type <> 'member' AND user_id IS NULL)),
      CHECK (total_tokens = prompt_tokens + completion_tokens)
    );
    ALTER TABLE saas_ai_provider_usage ADD COLUMN IF NOT EXISTS actor_type TEXT NOT NULL DEFAULT 'member';
    ALTER TABLE saas_ai_provider_usage ALTER COLUMN user_id DROP NOT NULL;
    DO $w4_ai_usage_actor_constraints$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'saas_ai_provider_usage_actor_user_check' AND conrelid = 'saas_ai_provider_usage'::regclass) THEN
        ALTER TABLE saas_ai_provider_usage ADD CONSTRAINT saas_ai_provider_usage_actor_user_check
          CHECK ((actor_type = 'member' AND user_id IS NOT NULL) OR (actor_type IN ('public_widget_anonymous','public_route_anonymous','system_worker') AND user_id IS NULL)) NOT VALID;
      END IF;
    END;
    $w4_ai_usage_actor_constraints$;
    ALTER TABLE saas_ai_provider_usage VALIDATE CONSTRAINT saas_ai_provider_usage_actor_user_check;
    ALTER TABLE saas_ai_provider_usage ADD COLUMN IF NOT EXISTS usage_unit TEXT NOT NULL DEFAULT 'tokens';
    ALTER TABLE saas_ai_provider_usage ADD COLUMN IF NOT EXISTS usage_amount BIGINT NOT NULL DEFAULT 0;
    ALTER TABLE saas_ai_provider_usage ADD COLUMN IF NOT EXISTS outcome TEXT NOT NULL DEFAULT 'confirmed';
    -- Re-running this idempotent migration against an existing v2 table must allow the
    -- one-time additive backfill before the append-only trigger is reinstalled below.
    DROP TRIGGER IF EXISTS saas_ai_provider_usage_append_only ON saas_ai_provider_usage;
    UPDATE saas_ai_provider_usage SET usage_amount = total_tokens
      WHERE usage_unit = 'tokens' AND usage_amount = 0 AND total_tokens > 0;
    DO $w4_ai_usage_constraints$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'saas_ai_provider_usage_unit_check' AND conrelid = 'saas_ai_provider_usage'::regclass) THEN
        ALTER TABLE saas_ai_provider_usage ADD CONSTRAINT saas_ai_provider_usage_unit_check
          CHECK (usage_unit IN ('tokens', 'characters', 'requests'));
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'saas_ai_provider_usage_amount_check' AND conrelid = 'saas_ai_provider_usage'::regclass) THEN
        ALTER TABLE saas_ai_provider_usage ADD CONSTRAINT saas_ai_provider_usage_amount_check CHECK (usage_amount >= 0);
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'saas_ai_provider_usage_outcome_check' AND conrelid = 'saas_ai_provider_usage'::regclass) THEN
        ALTER TABLE saas_ai_provider_usage ADD CONSTRAINT saas_ai_provider_usage_outcome_check
          CHECK (outcome IN ('confirmed', 'unknown'));
      END IF;
    END;
    $w4_ai_usage_constraints$;
    CREATE INDEX IF NOT EXISTS saas_ai_provider_usage_tenant_time_idx
      ON saas_ai_provider_usage (tenant_id, occurred_at DESC);
    CREATE INDEX IF NOT EXISTS saas_ai_provider_usage_user_time_idx
      ON saas_ai_provider_usage (tenant_id, user_id, category, occurred_at DESC);

    CREATE OR REPLACE FUNCTION saas_guard_ai_provider_usage_append_only()
    RETURNS trigger LANGUAGE plpgsql AS $w4_ai_provider_usage_guard$
    BEGIN
      RAISE EXCEPTION 'AI provider usage is append-only' USING ERRCODE = '55000';
    END;
    $w4_ai_provider_usage_guard$;
    DROP TRIGGER IF EXISTS saas_ai_provider_usage_append_only ON saas_ai_provider_usage;
    CREATE TRIGGER saas_ai_provider_usage_append_only
      BEFORE UPDATE OR DELETE ON saas_ai_provider_usage
      FOR EACH ROW EXECUTE FUNCTION saas_guard_ai_provider_usage_append_only();


    -- Product blocks 11-14: additive tenant-scoped foundations. No plans, prices,
    -- model costs, SLA targets, legal wording or payment provider settings are seeded.
    ALTER TABLE saas_tenants
      ADD COLUMN IF NOT EXISTS data_region TEXT NOT NULL DEFAULT 'ru-central',
      ADD COLUMN IF NOT EXISTS lifecycle_state TEXT NOT NULL DEFAULT 'active';
    DO $product_tenant_constraints$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='saas_tenants_lifecycle_state_check' AND conrelid='saas_tenants'::regclass) THEN
        ALTER TABLE saas_tenants ADD CONSTRAINT saas_tenants_lifecycle_state_check
          CHECK (lifecycle_state IN ('active','grace_read_only','export_window','purged')) NOT VALID;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='saas_tenants_data_region_check' AND conrelid='saas_tenants'::regclass) THEN
        ALTER TABLE saas_tenants ADD CONSTRAINT saas_tenants_data_region_check
          CHECK (length(btrim(data_region)) BETWEEN 1 AND 64) NOT VALID;
      END IF;
    END $product_tenant_constraints$;
    ALTER TABLE saas_tenants VALIDATE CONSTRAINT saas_tenants_lifecycle_state_check;
    ALTER TABLE saas_tenants VALIDATE CONSTRAINT saas_tenants_data_region_check;

    CREATE TABLE IF NOT EXISTS saas_assistants (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      owner_user_id TEXT NOT NULL,
      code TEXT NOT NULL CHECK (code ~ '^[a-z][a-z0-9_-]{1,63}$'
),
      display_name TEXT NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 120),
      status TEXT NOT NULL CHECK (status IN ('draft','active','disabled','archived')),
      current_version INTEGER NOT NULL CHECK (current_version > 0),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (tenant_id, code),
      FOREIGN KEY (tenant_id, owner_user_id) REFERENCES saas_tenant_memberships(tenant_id,user_id) ON DELETE RESTRICT
    );
    -- Assistant IDs are globally unique, but version rows use a tenant-scoped
    -- composite FK so PostgreSQL can enforce that the assistant belongs to the same tenant.
    CREATE UNIQUE INDEX IF NOT EXISTS saas_assistants_tenant_id_uidx
      ON saas_assistants (tenant_id, id);
    CREATE TABLE IF NOT EXISTS saas_assistant_versions (
      tenant_id UUID NOT NULL,
      assistant_id UUID NOT NULL,
      version INTEGER NOT NULL CHECK (version > 0),
      model_mode TEXT NOT NULL CHECK (model_mode IN ('auto','manual')),
      manual_provider TEXT,
      manual_model TEXT,
      task_rules JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(task_rules)='array'),
      knowledge_source_ids JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(knowledge_source_ids)='array'),
      crm_permissions JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(crm_permissions)='array'),
      assistant_limits JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(assistant_limits)='object'),
      created_by TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (tenant_id, assistant_id, version),
      FOREIGN KEY (tenant_id, assistant_id) REFERENCES saas_assistants(tenant_id,id) ON DELETE RESTRICT,
      CHECK ((model_mode='manual' AND manual_provider IS NOT NULL AND manual_model IS NOT NULL AND length(btrim(manual_provider))>0 AND length(btrim(manual_model))>0)
          OR (model_mode='auto' AND manual_provider IS NULL AND manual_model IS NULL))
    );
    ALTER TABLE saas_assistant_versions
      ADD COLUMN IF NOT EXISTS system_instruction TEXT NOT NULL DEFAULT '';

    CREATE TABLE IF NOT EXISTS saas_knowledge_sources (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      source_kind TEXT NOT NULL CHECK (source_kind IN ('file','document','url','sync')),
      source_ref TEXT NOT NULL CHECK (length(btrim(source_ref)) BETWEEN 1 AND 2048),
      display_name TEXT NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 240),
      status TEXT NOT NULL CHECK (status IN ('pending','active','disabled','failed')),
      allowed_user_ids JSONB CHECK (allowed_user_ids IS NULL OR jsonb_typeof(allowed_user_ids)='array'),
      allowed_assistant_ids JSONB CHECK (allowed_assistant_ids IS NULL OR jsonb_typeof(allowed_assistant_ids)='array'),
      version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
      last_synced_at TIMESTAMPTZ,
      created_by TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (tenant_id,id)
    );
    CREATE TABLE IF NOT EXISTS saas_knowledge_documents (
      tenant_id UUID NOT NULL,
      source_id UUID NOT NULL,
      document_key TEXT NOT NULL,
      content_sha256 TEXT NOT NULL CHECK (content_sha256 ~ '^[a-f0-9]{64}$'
),
      storage_ref TEXT NOT NULL,
      version INTEGER NOT NULL CHECK (version > 0),
      status TEXT NOT NULL CHECK (status IN ('indexed','pending','failed','deleted')),
      indexed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (tenant_id,source_id,document_key,version),
      FOREIGN KEY (tenant_id,source_id) REFERENCES saas_knowledge_sources(tenant_id,id) ON DELETE RESTRICT
    );

    ALTER TABLE saas_knowledge_documents
      ADD COLUMN IF NOT EXISTS workspace_id TEXT REFERENCES workspaces(id) ON DELETE RESTRICT;

    CREATE TABLE IF NOT EXISTS saas_support_sla_policies (
      id UUID PRIMARY KEY,
      tenant_id UUID REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      plan_code TEXT NOT NULL CHECK (plan_code ~ '^[a-z][a-z0-9_-]{1,63}$'
),
      first_response_minutes INTEGER CHECK (first_response_minutes IS NULL OR first_response_minutes > 0),
      resolution_minutes INTEGER CHECK (resolution_minutes IS NULL OR resolution_minutes > 0),
      business_calendar_id TEXT,
      escalation_rules JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(escalation_rules)='array'),
      version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (tenant_id,plan_code,version)
    );
    CREATE TABLE IF NOT EXISTS saas_support_tickets (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      workspace_id TEXT REFERENCES workspaces(id) ON DELETE RESTRICT,
      requester_user_id TEXT,
      assignee_user_id TEXT,
      subject TEXT NOT NULL CHECK (length(btrim(subject)) BETWEEN 1 AND 240),
      description TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('open','in_progress','waiting_customer','waiting_internal','resolved','closed')),
      priority TEXT NOT NULL CHECK (priority IN ('low','normal','high','critical')),
      category TEXT,
      first_response_at TIMESTAMPTZ,
      resolved_at TIMESTAMPTZ,
      closed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (tenant_id,id),
      FOREIGN KEY (tenant_id,workspace_id) REFERENCES saas_tenant_workspaces(tenant_id,workspace_id) ON DELETE RESTRICT
    );
    CREATE INDEX IF NOT EXISTS saas_support_tickets_queue_idx
      ON saas_support_tickets(tenant_id,status,priority,created_at);
    CREATE TABLE IF NOT EXISTS saas_support_ticket_events (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL,
      ticket_id UUID NOT NULL,
      actor_user_id TEXT,
      event_type TEXT NOT NULL CHECK (length(btrim(event_type)) BETWEEN 1 AND 80),
      payload JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload)='object'),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      FOREIGN KEY (tenant_id,ticket_id) REFERENCES saas_support_tickets(tenant_id,id) ON DELETE RESTRICT
    );
    CREATE TABLE IF NOT EXISTS saas_support_incidents (
      id UUID PRIMARY KEY,
      incident_key TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      severity TEXT NOT NULL CHECK (severity IN ('minor','major','critical')),
      status TEXT NOT NULL CHECK (status IN ('investigating','identified','monitoring','resolved')),
      summary TEXT NOT NULL DEFAULT '',
      started_at TIMESTAMPTZ NOT NULL,
      resolved_at TIMESTAMPTZ,
      public_visible BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      CHECK (resolved_at IS NULL OR resolved_at >= started_at)
    );
    CREATE TABLE IF NOT EXISTS saas_support_notifications (
      id UUID PRIMARY KEY,
      tenant_id UUID REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      incident_id UUID REFERENCES saas_support_incidents(id) ON DELETE RESTRICT,
      channel TEXT NOT NULL CHECK (channel IN ('email','in_app','webhook')),
      recipient_ref TEXT NOT NULL,
      event_type TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending','sent','failed')),
      attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
      next_attempt_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS saas_onboarding_templates (
      id UUID PRIMARY KEY,
      code TEXT NOT NULL,
      version INTEGER NOT NULL CHECK (version > 0),
      industry_code TEXT,
      plan_code TEXT,
      definition JSONB NOT NULL CHECK (jsonb_typeof(definition)='object'),
      status TEXT NOT NULL CHECK (status IN ('draft','published','retired')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (code,version)
    );
    CREATE TABLE IF NOT EXISTS saas_onboarding_runs (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      status TEXT NOT NULL CHECK (status IN ('draft','provisioning','active','failed','cancelled')),
      template_id UUID REFERENCES saas_onboarding_templates(id) ON DELETE RESTRICT,
      template_version INTEGER,
      configuration JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(configuration)='object'),
      failure_code TEXT,
      started_at TIMESTAMPTZ,
      completed_at TIMESTAMPTZ,
      created_by TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (tenant_id,id)
    );
    CREATE TABLE IF NOT EXISTS saas_import_jobs (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      onboarding_run_id UUID,
      source_format TEXT NOT NULL CHECK (source_format IN ('csv','json','xlsx','crm_export')),
      target_workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE RESTRICT,
      status TEXT NOT NULL CHECK (status IN ('pending','validating','ready','running','completed','failed','cancelled')),
      row_count BIGINT NOT NULL DEFAULT 0 CHECK (row_count >= 0),
      accepted_count BIGINT NOT NULL DEFAULT 0 CHECK (accepted_count >= 0),
      rejected_count BIGINT NOT NULL DEFAULT 0 CHECK (rejected_count >= 0),
      mapping JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(mapping)='array'),
      validation_report JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(validation_report)='object'),
      source_digest TEXT NOT NULL CHECK (source_digest ~ '^[a-f0-9]{64}$'
),
      created_by TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      FOREIGN KEY (tenant_id,onboarding_run_id) REFERENCES saas_onboarding_runs(tenant_id,id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id,target_workspace_id) REFERENCES saas_tenant_workspaces(tenant_id,workspace_id) ON DELETE RESTRICT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS saas_import_jobs_tenant_id_uidx ON saas_import_jobs(tenant_id,id);
    CREATE INDEX IF NOT EXISTS saas_import_jobs_tenant_idx ON saas_import_jobs(tenant_id,status,created_at DESC);
    CREATE TABLE IF NOT EXISTS saas_import_job_rows (
      tenant_id UUID NOT NULL,
      import_job_id UUID NOT NULL,
      row_number INTEGER NOT NULL CHECK (row_number > 0),
      source_row_digest TEXT NOT NULL CHECK (source_row_digest ~ '^[a-f0-9]{64}$'),
      status TEXT NOT NULL CHECK (status IN ('processing','created','replayed','rejected','failed')),
      lead_id TEXT,
      error_code TEXT,
      attempt_count INTEGER NOT NULL DEFAULT 1 CHECK (attempt_count > 0),
      first_started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      completed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (tenant_id,import_job_id,row_number),
      UNIQUE (tenant_id,import_job_id,lead_id),
      FOREIGN KEY (tenant_id,import_job_id) REFERENCES saas_import_jobs(tenant_id,id) ON DELETE RESTRICT,
      CHECK (status NOT IN ('created','replayed') OR lead_id IS NOT NULL),
      CHECK (status NOT IN ('rejected','failed') OR error_code IS NOT NULL),
      CHECK ((status IN ('created','replayed','rejected')) = (completed_at IS NOT NULL))
    );
    CREATE INDEX IF NOT EXISTS saas_import_job_rows_status_idx
      ON saas_import_job_rows(tenant_id,import_job_id,status,row_number);
    CREATE INDEX IF NOT EXISTS saas_import_job_rows_lead_idx
      ON saas_import_job_rows(tenant_id,import_job_id,lead_id) WHERE lead_id IS NOT NULL;

    CREATE TABLE IF NOT EXISTS saas_legal_document_versions (
      id UUID PRIMARY KEY,
      kind TEXT NOT NULL CHECK (kind IN ('offer','contract','data_processing','enterprise_addendum','commercial_terms')),
      version INTEGER NOT NULL CHECK (version > 0),
      content_sha256 TEXT NOT NULL CHECK (content_sha256 ~ '^[a-f0-9]{64}$'
),
      storage_ref TEXT NOT NULL,
      effective_at TIMESTAMPTZ NOT NULL,
      published_at TIMESTAMPTZ,
      published_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (kind,version),
      CHECK ((published_at IS NULL AND published_by IS NULL) OR (published_at IS NOT NULL AND published_by IS NOT NULL))
    );
    CREATE TABLE IF NOT EXISTS saas_tenant_legal_acceptances (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      document_version_id UUID NOT NULL REFERENCES saas_legal_document_versions(id) ON DELETE RESTRICT,
      accepted_by TEXT NOT NULL,
      accepted_sha256 TEXT NOT NULL CHECK (accepted_sha256 ~ '^[a-f0-9]{64}$'
),
      accepted_at TIMESTAMPTZ NOT NULL,
      UNIQUE (tenant_id,document_version_id),
      CHECK (accepted_sha256 ~ '^[a-f0-9]{64}$'
)
    );
    CREATE TABLE IF NOT EXISTS saas_commercial_terms_versions (
      id UUID PRIMARY KEY,
      version INTEGER NOT NULL UNIQUE CHECK (version > 0),
      terms_sha256 TEXT NOT NULL CHECK (terms_sha256 ~ '^[a-f0-9]{64}$'
),
      storage_ref TEXT NOT NULL,
      effective_at TIMESTAMPTZ NOT NULL,
      published_at TIMESTAMPTZ,
      published_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      CHECK ((published_at IS NULL AND published_by IS NULL) OR (published_at IS NOT NULL AND published_by IS NOT NULL))
    );
    CREATE TABLE IF NOT EXISTS saas_payment_attempts (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      subscription_id UUID,
      provider TEXT NOT NULL,
      provider_operation_id TEXT,
      idempotency_key TEXT NOT NULL CHECK (length(btrim(idempotency_key)) BETWEEN 1 AND 200),
      status TEXT NOT NULL CHECK (status IN ('pending','succeeded','failed','cancelled')),
      amount_minor BIGINT CHECK (amount_minor IS NULL OR amount_minor >= 0),
      currency TEXT CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'
),
      failure_code TEXT,
      attempted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (tenant_id,id),
      UNIQUE (tenant_id,idempotency_key)
    );
    CREATE TABLE IF NOT EXISTS saas_payment_retry_state (
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      subscription_id UUID NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending','retry_scheduled','grace_period','restricted','paid','cancelled')),
      retry_count INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
      next_retry_at TIMESTAMPTZ,
      grace_period_ends_at TIMESTAMPTZ,
      restricted_at TIMESTAMPTZ,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (tenant_id,subscription_id)
    );
    CREATE TABLE IF NOT EXISTS saas_refund_requests (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      payment_attempt_id UUID NOT NULL,
      customer_type TEXT NOT NULL CHECK (customer_type IN ('individual','sole_proprietor','company')),
      contract_ref TEXT,
      amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
      currency TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'
),
      reason TEXT NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 1000),
      status TEXT NOT NULL CHECK (status IN ('requested','approved','rejected','processing','completed','failed')),
      decided_by TEXT,
      decided_at TIMESTAMPTZ,
      provider_refund_id TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      CHECK (customer_type='individual' OR contract_ref IS NOT NULL),
      UNIQUE (tenant_id,id),
      FOREIGN KEY (tenant_id,payment_attempt_id) REFERENCES saas_payment_attempts(tenant_id,id) ON DELETE RESTRICT
    );
    CREATE TABLE IF NOT EXISTS saas_subscription_cancellations (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      subscription_id UUID NOT NULL,
      requested_by TEXT NOT NULL,
      requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      effective_at TIMESTAMPTZ NOT NULL,
      access_until TIMESTAMPTZ NOT NULL,
      export_window_ends_at TIMESTAMPTZ,
      status TEXT NOT NULL CHECK (status IN ('scheduled','effective','cancelled')),
      CHECK (access_until >= requested_at),
      CHECK (export_window_ends_at IS NULL OR export_window_ends_at >= access_until)
    );


    -- Immutable version snapshots and append-only event records.
    CREATE OR REPLACE FUNCTION saas_guard_product_version_immutable()
    RETURNS trigger LANGUAGE plpgsql AS $product_version_guard$
    BEGIN
      RAISE EXCEPTION 'Product version/event records are immutable' USING ERRCODE = '55000';
    END;
    $product_version_guard$;
    DROP TRIGGER IF EXISTS saas_assistant_versions_immutable ON saas_assistant_versions;
    CREATE TRIGGER saas_assistant_versions_immutable
      BEFORE UPDATE OR DELETE ON saas_assistant_versions
      FOR EACH ROW EXECUTE FUNCTION saas_guard_product_version_immutable();
    DROP TRIGGER IF EXISTS saas_knowledge_documents_immutable ON saas_knowledge_documents;
    CREATE TRIGGER saas_knowledge_documents_immutable
      BEFORE UPDATE OR DELETE ON saas_knowledge_documents
      FOR EACH ROW EXECUTE FUNCTION saas_guard_product_version_immutable();
    DROP TRIGGER IF EXISTS saas_support_ticket_events_append_only ON saas_support_ticket_events;
    CREATE TRIGGER saas_support_ticket_events_append_only
      BEFORE UPDATE OR DELETE ON saas_support_ticket_events
      FOR EACH ROW EXECUTE FUNCTION saas_guard_product_version_immutable();

    CREATE OR REPLACE FUNCTION saas_guard_published_commercial_document()
    RETURNS trigger LANGUAGE plpgsql AS $published_commercial_guard$
    BEGIN
      IF OLD.published_at IS NOT NULL THEN
        RAISE EXCEPTION 'Published commercial document versions are immutable' USING ERRCODE = '55000';
      END IF;
      IF TG_OP = 'DELETE' THEN
        RETURN OLD;
      END IF;
      RETURN NEW;
    END;
    $published_commercial_guard$;
    DROP TRIGGER IF EXISTS saas_legal_document_versions_immutable ON saas_legal_document_versions;
    CREATE TRIGGER saas_legal_document_versions_immutable
      BEFORE UPDATE OR DELETE ON saas_legal_document_versions
      FOR EACH ROW EXECUTE FUNCTION saas_guard_published_commercial_document();
    DROP TRIGGER IF EXISTS saas_commercial_terms_versions_immutable ON saas_commercial_terms_versions;
    CREATE TRIGGER saas_commercial_terms_versions_immutable
      BEFORE UPDATE OR DELETE ON saas_commercial_terms_versions
      FOR EACH ROW EXECUTE FUNCTION saas_guard_published_commercial_document();


    ALTER TABLE saas_tenants
      ADD COLUMN IF NOT EXISTS tenant_kind TEXT NOT NULL DEFAULT 'production',
      ADD COLUMN IF NOT EXISTS demo_expires_at TIMESTAMPTZ;
    DO $product_tenant_kind_constraints$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='saas_tenants_tenant_kind_check' AND conrelid='saas_tenants'::regclass) THEN
        ALTER TABLE saas_tenants ADD CONSTRAINT saas_tenants_tenant_kind_check
          CHECK (tenant_kind IN ('production','demo','internal')) NOT VALID;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='saas_tenants_demo_expiry_check' AND conrelid='saas_tenants'::regclass) THEN
        ALTER TABLE saas_tenants ADD CONSTRAINT saas_tenants_demo_expiry_check
          CHECK (tenant_kind <> 'demo' OR demo_expires_at IS NOT NULL) NOT VALID;
      END IF;
    END $product_tenant_kind_constraints$;
    ALTER TABLE saas_tenants VALIDATE CONSTRAINT saas_tenants_tenant_kind_check;
    ALTER TABLE saas_tenants VALIDATE CONSTRAINT saas_tenants_demo_expiry_check;

    CREATE TABLE IF NOT EXISTS saas_support_status_components (
      id UUID PRIMARY KEY,
      component_key TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('operational','degraded','partial_outage','major_outage','maintenance')),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS saas_support_incident_updates (
      id UUID PRIMARY KEY,
      incident_id UUID NOT NULL REFERENCES saas_support_incidents(id) ON DELETE RESTRICT,
      status TEXT NOT NULL CHECK (status IN ('investigating','identified','monitoring','resolved')),
      message TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS saas_support_notification_subscriptions (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      recipient_ref TEXT NOT NULL,
      channel TEXT NOT NULL CHECK (channel IN ('email','in_app','webhook')),
      event_types JSONB NOT NULL CHECK (jsonb_typeof(event_types)='array'),
      enabled BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (tenant_id,recipient_ref,channel)
    );

    CREATE TABLE IF NOT EXISTS saas_tenant_commercial_terms_acceptances (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      terms_version_id UUID NOT NULL REFERENCES saas_commercial_terms_versions(id) ON DELETE RESTRICT,
      accepted_by TEXT NOT NULL,
      accepted_sha256 TEXT NOT NULL CHECK (accepted_sha256 ~ '^[a-f0-9]{64}$'),
      accepted_at TIMESTAMPTZ NOT NULL,
      UNIQUE (tenant_id,terms_version_id)
    );
    CREATE TABLE IF NOT EXISTS saas_commercial_invoices (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      invoice_number TEXT NOT NULL,
      customer_type TEXT NOT NULL CHECK (customer_type IN ('individual','sole_proprietor','company')),
      customer_reference TEXT,
      amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
      currency TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
      purpose TEXT NOT NULL CHECK (length(btrim(purpose)) BETWEEN 1 AND 500),
      status TEXT NOT NULL CHECK (status IN ('draft','issued','paid','cancelled','refunded')),
      idempotency_key TEXT NOT NULL CHECK (length(btrim(idempotency_key)) BETWEEN 1 AND 200),
      legal_document_version_id UUID REFERENCES saas_legal_document_versions(id) ON DELETE RESTRICT,
      issued_at TIMESTAMPTZ,
      paid_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (tenant_id,invoice_number),
      UNIQUE (tenant_id,id),
      UNIQUE (tenant_id,idempotency_key),
      CHECK ((status <> 'paid') OR paid_at IS NOT NULL),
      CHECK (customer_type='individual' OR customer_reference IS NOT NULL)
    );
    CREATE TABLE IF NOT EXISTS saas_commercial_receipts (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      invoice_id UUID NOT NULL,
      fiscalization_provider TEXT NOT NULL,
      provider_receipt_id TEXT,
      status TEXT NOT NULL CHECK (status IN ('pending','issued','failed','cancelled')),
      receipt_storage_ref TEXT,
      issued_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (tenant_id,invoice_id),
      FOREIGN KEY (tenant_id,invoice_id) REFERENCES saas_commercial_invoices(tenant_id,id) ON DELETE RESTRICT,
      CHECK (status <> 'issued' OR (provider_receipt_id IS NOT NULL AND issued_at IS NOT NULL))
    );
    CREATE TABLE IF NOT EXISTS saas_commercial_document_deliveries (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      document_version_id UUID NOT NULL REFERENCES saas_legal_document_versions(id) ON DELETE RESTRICT,
      recipient_ref TEXT NOT NULL,
      channel TEXT NOT NULL CHECK (channel IN ('email','in_app')),
      status TEXT NOT NULL CHECK (status IN ('pending','sent','failed')),
      attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
      next_attempt_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    -- Transactional inbox for lifecycle consumers. A receipt commits with its DB effects.
    CREATE TABLE IF NOT EXISTS saas_tenant_lifecycle_inbox (
      consumer_name TEXT NOT NULL CHECK (length(btrim(consumer_name)) BETWEEN 1 AND 200),
      event_id TEXT NOT NULL CHECK (length(btrim(event_id)) BETWEEN 1 AND 200),
      event_type TEXT NOT NULL CHECK (length(btrim(event_type)) BETWEEN 1 AND 200),
      tenant_id UUID REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      payload_sha256 TEXT NOT NULL CHECK (payload_sha256 ~ '^[a-f0-9]{64}
      id UUID PRIMARY KEY,
      tenant_id UUID REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE RESTRICT,
      kind TEXT NOT NULL CHECK (kind IN ('webhook','export')),
      idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 200),
      destination_hash TEXT NOT NULL CHECK (length(destination_hash)=64 AND destination_hash !~ '[^a-f0-9]'),
      destination_ciphertext TEXT NOT NULL,
      secret_ciphertext TEXT,
      secret_hash TEXT CHECK (secret_hash IS NULL OR (length(secret_hash)=64 AND secret_hash !~ '[^a-f0-9]')),
      payload_hash TEXT NOT NULL CHECK (length(payload_hash)=64 AND payload_hash !~ '[^a-f0-9]'),
      payload_ciphertext TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','delivered','dead','cancelled')),
      attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
      max_attempts INTEGER NOT NULL DEFAULT 12 CHECK (max_attempts BETWEEN 1 AND 50),
      available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      lease_owner TEXT,
      lease_until TIMESTAMPTZ,
      last_error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      delivered_at TIMESTAMPTZ,
      UNIQUE (workspace_id, kind, idempotency_key, destination_hash),
      FOREIGN KEY (tenant_id, workspace_id) REFERENCES saas_tenant_workspaces (tenant_id, workspace_id) ON DELETE RESTRICT,
      CHECK ((tenant_id IS NULL) OR workspace_id <> 'default'),
      CHECK ((status = 'processing' AND lease_owner IS NOT NULL AND lease_until IS NOT NULL) OR (status <> 'processing' AND lease_owner IS NULL AND lease_until IS NULL))
    );
    CREATE INDEX IF NOT EXISTS outbound_delivery_claim_idx ON outbound_delivery_outbox (available_at, created_at) WHERE status IN ('pending','processing');
    CREATE INDEX IF NOT EXISTS outbound_delivery_tenant_idx ON outbound_delivery_outbox (tenant_id, workspace_id, status, created_at);
    CREATE UNIQUE INDEX IF NOT EXISTS outbound_delivery_single_pending_export_idx ON outbound_delivery_outbox (workspace_id) WHERE kind = 'export' AND status IN ('pending','processing');
    CREATE TABLE IF NOT EXISTS pg_schema_meta (
      key    TEXT PRIMARY KEY,
      value  TEXT NOT NULL
    );
    `);

    // Выполняется на том же соединении и в той же транзакции, что и DDL.
    await ensureWorkspaceRow(client, "default");
    await client.query(
      "INSERT INTO pg_schema_meta (key, value) VALUES ('version', $1) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
      [String(PG_SCHEMA_VERSION)]
    );
    await client.query("COMMIT");
    transactionStarted = false;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Сохраняем исходную ошибку миграции; соединение всё равно будет освобождено.
      }
    }
    throw error;
  } finally {
    client.release();
  }
}),
      processed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (consumer_name, event_id),
      CHECK (processed_at IS NULL OR processed_at >= created_at)
    );
    CREATE INDEX IF NOT EXISTS saas_tenant_lifecycle_inbox_tenant_idx
      ON saas_tenant_lifecycle_inbox (tenant_id, processed_at);

    -- Durable outbound delivery queue. Sensitive fields are AES-GCM ciphertext.
    CREATE TABLE IF NOT EXISTS outbound_delivery_outbox (
      id UUID PRIMARY KEY,
      tenant_id UUID REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE RESTRICT,
      kind TEXT NOT NULL CHECK (kind IN ('webhook','export')),
      idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 200),
      destination_hash TEXT NOT NULL CHECK (length(destination_hash)=64 AND destination_hash !~ '[^a-f0-9]'),
      destination_ciphertext TEXT NOT NULL,
      secret_ciphertext TEXT,
      secret_hash TEXT CHECK (secret_hash IS NULL OR (length(secret_hash)=64 AND secret_hash !~ '[^a-f0-9]')),
      payload_hash TEXT NOT NULL CHECK (length(payload_hash)=64 AND payload_hash !~ '[^a-f0-9]'),
      payload_ciphertext TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','delivered','dead','cancelled')),
      attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
      max_attempts INTEGER NOT NULL DEFAULT 12 CHECK (max_attempts BETWEEN 1 AND 50),
      available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      lease_owner TEXT,
      lease_until TIMESTAMPTZ,
      last_error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      delivered_at TIMESTAMPTZ,
      UNIQUE (workspace_id, kind, idempotency_key, destination_hash),
      FOREIGN KEY (tenant_id, workspace_id) REFERENCES saas_tenant_workspaces (tenant_id, workspace_id) ON DELETE RESTRICT,
      CHECK ((tenant_id IS NULL) OR workspace_id <> 'default'),
      CHECK ((status = 'processing' AND lease_owner IS NOT NULL AND lease_until IS NOT NULL) OR (status <> 'processing' AND lease_owner IS NULL AND lease_until IS NULL))
    );
    CREATE INDEX IF NOT EXISTS outbound_delivery_claim_idx ON outbound_delivery_outbox (available_at, created_at) WHERE status IN ('pending','processing');
    CREATE INDEX IF NOT EXISTS outbound_delivery_tenant_idx ON outbound_delivery_outbox (tenant_id, workspace_id, status, created_at);
    CREATE UNIQUE INDEX IF NOT EXISTS outbound_delivery_single_pending_export_idx ON outbound_delivery_outbox (workspace_id) WHERE kind = 'export' AND status IN ('pending','processing');
    CREATE TABLE IF NOT EXISTS pg_schema_meta (
      key    TEXT PRIMARY KEY,
      value  TEXT NOT NULL
    );
    `);

    // Выполняется на том же соединении и в той же транзакции, что и DDL.
    await ensureWorkspaceRow(client, "default");
    await client.query(
      "INSERT INTO pg_schema_meta (key, value) VALUES ('version', $1) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
      [String(PG_SCHEMA_VERSION)]
    );
    await client.query("COMMIT");
    transactionStarted = false;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Сохраняем исходную ошибку миграции; соединение всё равно будет освобождено.
      }
    }
    throw error;
  } finally {
    client.release();
  }
}),
      processed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (consumer_name, event_id),
      CHECK (processed_at IS NULL OR processed_at >= created_at)
    );
    CREATE INDEX IF NOT EXISTS saas_tenant_lifecycle_inbox_tenant_idx
      ON saas_tenant_lifecycle_inbox (tenant_id, processed_at);

    -- Durable outbound delivery queue. Sensitive fields are AES-GCM ciphertext.
    CREATE TABLE IF NOT EXISTS outbound_delivery_outbox (
      id UUID PRIMARY KEY,
      tenant_id UUID REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE RESTRICT,
      kind TEXT NOT NULL CHECK (kind IN ('webhook','export')),
      idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 200),
      destination_hash TEXT NOT NULL CHECK (length(destination_hash)=64 AND destination_hash !~ '[^a-f0-9]'),
      destination_ciphertext TEXT NOT NULL,
      secret_ciphertext TEXT,
      secret_hash TEXT CHECK (secret_hash IS NULL OR (length(secret_hash)=64 AND secret_hash !~ '[^a-f0-9]')),
      payload_hash TEXT NOT NULL CHECK (length(payload_hash)=64 AND payload_hash !~ '[^a-f0-9]'),
      payload_ciphertext TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','delivered','dead','cancelled')),
      attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
      max_attempts INTEGER NOT NULL DEFAULT 12 CHECK (max_attempts BETWEEN 1 AND 50),
      available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      lease_owner TEXT,
      lease_until TIMESTAMPTZ,
      last_error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      delivered_at TIMESTAMPTZ,
      UNIQUE (workspace_id, kind, idempotency_key, destination_hash),
      FOREIGN KEY (tenant_id, workspace_id) REFERENCES saas_tenant_workspaces (tenant_id, workspace_id) ON DELETE RESTRICT,
      CHECK ((tenant_id IS NULL) OR workspace_id <> 'default'),
      CHECK ((status = 'processing' AND lease_owner IS NOT NULL AND lease_until IS NOT NULL) OR (status <> 'processing' AND lease_owner IS NULL AND lease_until IS NULL))
    );
    CREATE INDEX IF NOT EXISTS outbound_delivery_claim_idx ON outbound_delivery_outbox (available_at, created_at) WHERE status IN ('pending','processing');
    CREATE INDEX IF NOT EXISTS outbound_delivery_tenant_idx ON outbound_delivery_outbox (tenant_id, workspace_id, status, created_at);
    CREATE UNIQUE INDEX IF NOT EXISTS outbound_delivery_single_pending_export_idx ON outbound_delivery_outbox (workspace_id) WHERE kind = 'export' AND status IN ('pending','processing');
    CREATE TABLE IF NOT EXISTS pg_schema_meta (
      key    TEXT PRIMARY KEY,
      value  TEXT NOT NULL
    );
    `);

    // Выполняется на том же соединении и в той же транзакции, что и DDL.
    await ensureWorkspaceRow(client, "default");
    await client.query(
      "INSERT INTO pg_schema_meta (key, value) VALUES ('version', $1) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
      [String(PG_SCHEMA_VERSION)]
    );
    await client.query("COMMIT");
    transactionStarted = false;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Сохраняем исходную ошибку миграции; соединение всё равно будет освобождено.
      }
    }
    throw error;
  } finally {
    client.release();
  }
}),
      processed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (consumer_name, event_id),
      CHECK (processed_at IS NULL OR processed_at >= created_at)
    );
    CREATE INDEX IF NOT EXISTS saas_tenant_lifecycle_inbox_tenant_idx
      ON saas_tenant_lifecycle_inbox (tenant_id, processed_at);

    -- Durable outbound delivery queue. Sensitive fields are AES-GCM ciphertext.
    CREATE TABLE IF NOT EXISTS outbound_delivery_outbox (
      id UUID PRIMARY KEY,
      tenant_id UUID REFERENCES saas_tenants(id) ON DELETE RESTRICT,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE RESTRICT,
      kind TEXT NOT NULL CHECK (kind IN ('webhook','export')),
      idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 200),
      destination_hash TEXT NOT NULL CHECK (length(destination_hash)=64 AND destination_hash !~ '[^a-f0-9]'),
      destination_ciphertext TEXT NOT NULL,
      secret_ciphertext TEXT,
      secret_hash TEXT CHECK (secret_hash IS NULL OR (length(secret_hash)=64 AND secret_hash !~ '[^a-f0-9]')),
      payload_hash TEXT NOT NULL CHECK (length(payload_hash)=64 AND payload_hash !~ '[^a-f0-9]'),
      payload_ciphertext TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','delivered','dead','cancelled')),
      attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
      max_attempts INTEGER NOT NULL DEFAULT 12 CHECK (max_attempts BETWEEN 1 AND 50),
      available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      lease_owner TEXT,
      lease_until TIMESTAMPTZ,
      last_error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      delivered_at TIMESTAMPTZ,
      UNIQUE (workspace_id, kind, idempotency_key, destination_hash),
      FOREIGN KEY (tenant_id, workspace_id) REFERENCES saas_tenant_workspaces (tenant_id, workspace_id) ON DELETE RESTRICT,
      CHECK ((tenant_id IS NULL) OR workspace_id <> 'default'),
      CHECK ((status = 'processing' AND lease_owner IS NOT NULL AND lease_until IS NOT NULL) OR (status <> 'processing' AND lease_owner IS NULL AND lease_until IS NULL))
    );
    CREATE INDEX IF NOT EXISTS outbound_delivery_claim_idx ON outbound_delivery_outbox (available_at, created_at) WHERE status IN ('pending','processing');
    CREATE INDEX IF NOT EXISTS outbound_delivery_tenant_idx ON outbound_delivery_outbox (tenant_id, workspace_id, status, created_at);
    CREATE UNIQUE INDEX IF NOT EXISTS outbound_delivery_single_pending_export_idx ON outbound_delivery_outbox (workspace_id) WHERE kind = 'export' AND status IN ('pending','processing');
    CREATE TABLE IF NOT EXISTS pg_schema_meta (
      key    TEXT PRIMARY KEY,
      value  TEXT NOT NULL
    );
    `);

    // Выполняется на том же соединении и в той же транзакции, что и DDL.
    await ensureWorkspaceRow(client, "default");
    await client.query(
      "INSERT INTO pg_schema_meta (key, value) VALUES ('version', $1) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
      [String(PG_SCHEMA_VERSION)]
    );
    await client.query("COMMIT");
    transactionStarted = false;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Сохраняем исходную ошибку миграции; соединение всё равно будет освобождено.
      }
    }
    throw error;
  } finally {
    client.release();
  }
}