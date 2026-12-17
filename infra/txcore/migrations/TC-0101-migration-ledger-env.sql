-- ============================================================================
-- TC-0101 «migration-ledger+env» — Var3-Qwen Transactional Core, wave W-1
-- (Database Foundation). POSTGRES_MIGRATION_PLAN v1.0.1, phase 01, step 1/8.
--
-- Purpose:
--   * schema `migration` + the migration journal `migration.schema_migrations`;
--   * fail-closed environment verification for the phase-01 contract
--     (PostgreSQL 16/17, pgcrypto availability, max_prepared_transactions = 0,
--     UTF8 encoding, per-role timeouts of SPEC §3.3 when the roles exist).
--
-- The journal row for every migration (including this one) is written by the
-- migration runner inside the SAME transaction as the migration DDL, so the
-- journal can never report success for a partially applied migration.
--
-- This migration NEVER changes server configuration: environment parameters
-- that do not satisfy the contract abort the migration instead (fail-closed;
-- any server change is a separate DBA action, see the W-1 runbook).
--
-- SPEC §3.3 timeouts: on a fresh sequence aiws_app does not exist yet (it is
-- created by TC-0108), so the timeout application is DEFERRED to TC-0108 and
-- the deferral is recorded in the runner output. If aiws_app already exists
-- (pre-provisioned deployment), the timeouts are applied here.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS migration;

-- Journal of applied migrations. One row per successfully applied migration;
-- applied atomically with the migration itself by the runner.
CREATE TABLE IF NOT EXISTS migration.schema_migrations (
    id          text        PRIMARY KEY,
    name        text        NOT NULL,
    checksum    text        NOT NULL CHECK (char_length(checksum) = 64),
    applied_at  timestamptz NOT NULL DEFAULT now(),
    applied_by  text        NOT NULL,
    duration_ms integer     NOT NULL CHECK (duration_ms >= 0)
);

COMMENT ON SCHEMA migration IS
  'Var3-Qwen Transactional Core: migration journal (W-1, TC-0101); administrative surface — no runtime role has USAGE on it';
COMMENT ON TABLE migration.schema_migrations IS
  'Migration ledger: (id, name, sha256 checksum, applied_at, applied_by, duration_ms); written by the migration runner in the same transaction as the migration DDL';

-- The journal is an administrative surface: no access for PUBLIC; runtime
-- roles get no USAGE on the schema (default PUBLIC USAGE is revoked).
REVOKE ALL ON SCHEMA migration FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- Fail-closed environment verification (nothing below modifies the server).
-- ---------------------------------------------------------------------------
DO $tc0101_env$
DECLARE
    v_major       integer;
    v_prepared    integer;
    v_encoding    text;
    v_pgcrypto    boolean;
    v_role_exists boolean;
BEGIN
    -- PostgreSQL 16 or 17 (the v1.5.1 reference matrix targets 16.x / 17.x).
    v_major := current_setting('server_version_num')::integer / 10000;
    IF v_major NOT IN (16, 17) THEN
        RAISE EXCEPTION 'TC-0101: PostgreSQL major version must be 16 or 17 (actual: %)',
            current_setting('server_version')
            USING ERRCODE = '22023';
    END IF;

    -- pgcrypto must be available (txcore_schema.sql GROUP J / TAC uses hmac()).
    SELECT count(*) > 0 INTO v_pgcrypto
      FROM pg_available_extensions WHERE name = 'pgcrypto';
    IF NOT v_pgcrypto THEN
        RAISE EXCEPTION 'TC-0101: extension pgcrypto is not available on this cluster (required by the v1.5.1 contract, GROUP J)'
            USING ERRCODE = '22023';
    END IF;

    -- Two-phase commit is out of the v1.5.1 contract (Unknown COMMIT is
    -- handled by the operation state machine, not by prepared transactions).
    v_prepared := current_setting('max_prepared_transactions')::integer;
    IF v_prepared <> 0 THEN
        RAISE EXCEPTION 'TC-0101: max_prepared_transactions must be 0 (actual: %); prepared transactions are outside the v1.5.1 contract', v_prepared
            USING ERRCODE = '22023';
    END IF;

    -- UTF8: the application stores Cyrillic text; the harness contract and the
    -- reference runs are UTF8-only.
    v_encoding := current_setting('server_encoding');
    IF v_encoding <> 'UTF8' THEN
        RAISE EXCEPTION 'TC-0101: server_encoding must be UTF8 (actual: %)', v_encoding
            USING ERRCODE = '22023';
    END IF;

    -- SPEC §3.3 per-role timeouts for aiws_app (runtime TX-2 role):
    --   statement_timeout = 5s, lock_timeout = 2s,
    --   idle_in_transaction_session_timeout = 30s.
    -- These are restrictions (never privileges) and are re-applied idempotently
    -- by the runner at TC-0108 when the role is created there.
    SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aiws_app')
      INTO v_role_exists;
    IF v_role_exists THEN
        EXECUTE 'ALTER ROLE aiws_app SET statement_timeout = ''5s''';
        EXECUTE 'ALTER ROLE aiws_app SET lock_timeout = ''2s''';
        EXECUTE 'ALTER ROLE aiws_app SET idle_in_transaction_session_timeout = ''30s''';
        RAISE NOTICE 'TC-0101: SPEC §3.3 timeouts applied to the existing role aiws_app';
    ELSE
        RAISE NOTICE 'TC-0101: role aiws_app does not exist yet — SPEC §3.3 timeout checks DEFERRED to TC-0108 (recorded by the migration runner)';
    END IF;
END
$tc0101_env$;
