import type { Pool } from "pg";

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
export async function ensureWorkspaceRow(pool: Pool, ws: string): Promise<void> {
  const exists = await pool.query("SELECT 1 FROM workspaces WHERE id = $1 LIMIT 1", [ws]);
  if ((exists.rowCount ?? 0) > 0) return;
  for (let attempt = 1; ; attempt += 1) {
    try {
      await pool.query(
        "INSERT INTO workspaces (id, name, slug, plan) VALUES ($1, $1, $2, 'free') ON CONFLICT (id) DO NOTHING",
        [ws, attempt === 1 ? ws : `${ws}-${attempt}`]
      );
      return;
    } catch (e) {
      if ((e as { code?: string }).code !== "23505" || attempt >= 5) throw e;
    }
  }
}

export async function migratePostgres(pool: Pool): Promise<void> {
  await pool.query(`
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

    CREATE TABLE IF NOT EXISTS pg_schema_meta (
      key    TEXT PRIMARY KEY,
      value  TEXT NOT NULL
    );
  `);
  // Default-workspace (режим совместимости) должен существовать как строка: workspace_kv,
  // search_docs и остальные таблицы ссылаются на workspaces внешним ключом — без этой
  // строки любая запись default-контура (снимки, секреты-реестр маршрутов, индекс поиска)
  // отклонялась FK и молча терялась (дефект smoke-теста №1). Идемпотентно.
  await ensureWorkspaceRow(pool, "default");
  await pool.query(
    "INSERT INTO pg_schema_meta (key, value) VALUES ('version', $1) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
    [String(PG_SCHEMA_VERSION)]
  );
}
