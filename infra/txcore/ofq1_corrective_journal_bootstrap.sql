-- OFQ-1 B-02/B-03 bootstrap — separate DBA-only prerequisite.
--
-- Role model: aiws_migrator remains the W-1 NOLOGIN owner of
-- app.actor_context_keys. The eventual allowlisted SECURITY DEFINER routine
-- is owned by aiws_migrator. ofq1_runner is a non-member LOGIN principal with
-- no direct table/journal privileges; routine EXECUTE is granted only by the
-- separately reviewed routine-installation artifact.
--
-- Run once, after TC-0101..TC-0108, as a PostgreSQL superuser on a disposable
-- target for acceptance. This script does not install the routine, execute
-- corrective DDL, or authorize staging/production. It deliberately refuses
-- to adopt an existing ops schema or ofq1_runner role.
--
-- No password/secret is embedded. Provision client-certificate or other
-- approved authentication out-of-band after this bootstrap.

BEGIN;

DO $bootstrap_preflight$
DECLARE
    v_migrator_oid oid;
    v_target_owner text;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_roles
        WHERE rolname = session_user AND rolsuper
    ) THEN
        RAISE EXCEPTION 'OFQ1 bootstrap requires the separately controlled DBA superuser identity';
    END IF;

    SELECT oid INTO v_migrator_oid
    FROM pg_catalog.pg_roles
    WHERE rolname = 'aiws_migrator' AND NOT rolcanlogin;

    IF v_migrator_oid IS NULL THEN
        RAISE EXCEPTION 'expected W-1 role aiws_migrator NOLOGIN is missing or unsafe';
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_catalog.pg_auth_members
        WHERE roleid = v_migrator_oid
    ) THEN
        RAISE EXCEPTION 'aiws_migrator must remain memberless; refusing bootstrap';
    END IF;

    SELECT pg_catalog.pg_get_userbyid(c.relowner)
    INTO v_target_owner
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'app' AND c.relname = 'actor_context_keys'
      AND c.relkind IN ('r', 'p');

    IF v_target_owner IS DISTINCT FROM 'aiws_migrator' THEN
        RAISE EXCEPTION 'app.actor_context_keys owner must be aiws_migrator; observed %', v_target_owner;
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname = 'ops'
    ) THEN
        RAISE EXCEPTION 'ops schema already exists; bootstrap will not adopt or repair it';
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'ofq1_runner'
    ) THEN
        RAISE EXCEPTION 'ofq1_runner role already exists; bootstrap will not adopt it';
    END IF;

    EXECUTE 'CREATE ROLE ofq1_runner LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS';
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO ofq1_runner', current_database());
END
$bootstrap_preflight$;

CREATE SCHEMA ops AUTHORIZATION aiws_migrator;

-- Create all journal objects as the established W-1 owner. The operational
-- LOGIN principal is never made a member of this role.
SET LOCAL ROLE aiws_migrator;

CREATE TABLE ops.corrective_wave_journal (
    target_identity       text        NOT NULL,
    operation_id          text        NOT NULL,
    operation_version     text        NOT NULL,
    checksum_algorithm    text        NOT NULL,
    checksum              text        NOT NULL,
    outcome               text        NOT NULL,
    started_at            timestamptz NOT NULL,
    completed_at          timestamptz NOT NULL,
    session_user_name     text        NOT NULL,
    current_user_name     text        NOT NULL,
    runner_version        text        NOT NULL,
    evidence_ref          text,
    correlation_id        text        NOT NULL,
    CONSTRAINT corrective_wave_journal_pk
        PRIMARY KEY (target_identity, operation_id, operation_version),
    CONSTRAINT corrective_wave_journal_outcome_ck
        CHECK (outcome = 'SUCCEEDED')
);

REVOKE ALL PRIVILEGES ON SCHEMA ops FROM PUBLIC;
REVOKE ALL PRIVILEGES ON TABLE ops.corrective_wave_journal FROM PUBLIC, ofq1_runner;
GRANT USAGE ON SCHEMA ops TO ofq1_runner;

ALTER DEFAULT PRIVILEGES IN SCHEMA ops
    REVOKE ALL PRIVILEGES ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA ops
    REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

RESET ROLE;

-- Remove any direct application-schema grants to the newly created runner.
-- No role memberships are created by this bootstrap.
REVOKE ALL PRIVILEGES ON SCHEMA app FROM ofq1_runner;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA app FROM ofq1_runner;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA app FROM ofq1_runner;
REVOKE ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA app FROM ofq1_runner;

DO $bootstrap_verify$
DECLARE
    v_schema_owner text;
    v_table_owner text;
BEGIN
    SELECT pg_catalog.pg_get_userbyid(n.nspowner)
    INTO v_schema_owner
    FROM pg_catalog.pg_namespace n WHERE n.nspname = 'ops';

    SELECT pg_catalog.pg_get_userbyid(c.relowner)
    INTO v_table_owner
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'ops' AND c.relname = 'corrective_wave_journal';

    IF v_schema_owner IS DISTINCT FROM 'aiws_migrator'
       OR v_table_owner IS DISTINCT FROM 'aiws_migrator' THEN
        RAISE EXCEPTION 'journal schema/table owner verification failed';
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_catalog.pg_auth_members am
        JOIN pg_catalog.pg_roles member_role ON member_role.oid = am.member
        WHERE member_role.rolname = 'ofq1_runner'
    ) THEN
        RAISE EXCEPTION 'ofq1_runner unexpectedly has role membership';
    END IF;

    IF pg_catalog.has_table_privilege(
        'ofq1_runner', 'ops.corrective_wave_journal',
        'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'
    ) THEN
        RAISE EXCEPTION 'ofq1_runner has direct/effective journal table privileges';
    END IF;

    IF pg_catalog.has_table_privilege(
        'ofq1_runner', 'app.actor_context_keys',
        'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'
    ) THEN
        RAISE EXCEPTION 'ofq1_runner has direct/effective TAC table privileges';
    END IF;

    IF pg_catalog.has_schema_privilege('ofq1_runner', 'ops', 'CREATE') THEN
        RAISE EXCEPTION 'ofq1_runner must not CREATE in ops';
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_catalog.pg_roles
        WHERE rolname = 'ofq1_runner'
          AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls
               OR NOT rolcanlogin OR rolinherit)
    ) THEN
        RAISE EXCEPTION 'ofq1_runner role attributes do not match the least-privilege contract';
    END IF;
END
$bootstrap_verify$;

COMMIT;
