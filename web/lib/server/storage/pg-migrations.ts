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
export const PG_SCHEMA_VERSION = 1;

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
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      CHECK (
        (mapping_state = 'pending_review' AND approved_at IS NULL AND approved_by IS NULL)
        OR
        (mapping_state = 'approved' AND approved_at IS NOT NULL AND approved_by IS NOT NULL)
      )
    );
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
