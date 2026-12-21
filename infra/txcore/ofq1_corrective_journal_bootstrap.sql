-- OFQ-1 B-02/B-03 database bootstrap — separate DBA-only prerequisite.
--
-- Role model: aiws_migrator remains the W-1 NOLOGIN owner of
-- app.actor_context_keys. The eventual allowlisted SECURITY DEFINER routine
-- is owned by aiws_migrator. ofq1_runner is a pre-created cluster-level
-- non-member LOGIN principal with no direct table/journal privileges; routine
-- EXECUTE is granted only by the separately reviewed routine installation.
--
-- Run once per target database, after TC-0101..TC-0108, as a PostgreSQL
-- superuser. The cluster-level role must first be created by
-- ofq1_runner_role_bootstrap.sql. This script does not install the routine,
-- execute corrective DDL, or authorize staging/production. It deliberately
-- refuses to adopt an existing ops schema.
--
-- No password/secret is embedded. Provision client-certificate or other
-- approved authentication out-of-band.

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
        RAISE EXCEPTION 'OFQ1 database bootstrap requires the separately controlled DBA superuser identity';
    END IF;

    SELECT oid INTO v_migrator_oid
    FROM pg_catalog.pg_authid
    WHERE rolname = 'aiws_migrator' AND NOT rolcanlogin;

    IF v_migrator_oid IS NULL THEN
        RAISE EXCEPTION 'expected W-1 role aiws_migrator NOLOGIN is missing or unsafe';
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_catalog.pg_auth_members
        WHERE roleid = v_migrator_oid OR member = v_migrator_oid
    ) THEN
        RAISE EXCEPTION 'aiws_migrator must have no memberships and no members; refusing bootstrap';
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

    IF NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_roles
        WHERE rolname = 'ofq1_runner'
          AND rolcanlogin AND NOT rolinherit
          AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole
          AND NOT rolreplication AND NOT rolbypassrls
    ) THEN
        RAISE EXCEPTION 'ofq1_runner is missing or its role attributes are unsafe';
    END IF;

    IF (SELECT pg_catalog.shobj_description(oid, 'pg_authid')
        FROM pg_catalog.pg_authid WHERE rolname = 'ofq1_runner')
       IS DISTINCT FROM 'Var3-Qwen OFQ1 runner role bootstrap v1' THEN
        RAISE EXCEPTION 'ofq1_runner bootstrap provenance comment mismatch';
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_catalog.pg_auth_members am
        JOIN pg_catalog.pg_authid member_role ON member_role.oid = am.member
        WHERE member_role.rolname = 'ofq1_runner'
    ) OR EXISTS (
        SELECT 1 FROM pg_catalog.pg_auth_members am
        JOIN pg_catalog.pg_authid granted_role ON granted_role.oid = am.roleid
        WHERE granted_role.rolname = 'ofq1_runner'
    ) THEN
        RAISE EXCEPTION 'ofq1_runner must have no memberships and no members';
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname = 'ops'
    ) THEN
        RAISE EXCEPTION 'ops schema already exists; bootstrap will not adopt or repair it';
    END IF;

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

-- Remove any direct application-schema grants to the runner.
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
        JOIN pg_catalog.pg_authid member_role ON member_role.oid = am.member
        WHERE member_role.rolname = 'ofq1_runner'
    ) OR EXISTS (
        SELECT 1 FROM pg_catalog.pg_auth_members am
        JOIN pg_catalog.pg_authid granted_role ON granted_role.oid = am.roleid
        WHERE granted_role.rolname = 'ofq1_runner'
    ) THEN
        RAISE EXCEPTION 'ofq1_runner unexpectedly has role membership';
    END IF;

    IF EXISTS (
        SELECT 1 FROM unnest(ARRAY[
            'SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'
        ]) AS p(privilege_name)
        WHERE pg_catalog.has_table_privilege(
            'ofq1_runner', 'ops.corrective_wave_journal', p.privilege_name
        )
    ) THEN
        RAISE EXCEPTION 'ofq1_runner has direct/effective journal table privileges';
    END IF;

    IF EXISTS (
        SELECT 1 FROM unnest(ARRAY[
            'SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'
        ]) AS p(privilege_name)
        WHERE pg_catalog.has_table_privilege(
            'ofq1_runner', 'app.actor_context_keys', p.privilege_name
        )
    ) THEN
        RAISE EXCEPTION 'ofq1_runner has direct/effective TAC table privileges';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_catalog.pg_class c
        JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        CROSS JOIN LATERAL pg_catalog.aclexplode(
            coalesce(c.relacl, pg_catalog.acldefault('r', c.relowner))
        ) acl
        WHERE n.nspname = 'ops' AND c.relname = 'corrective_wave_journal'
          AND acl.grantee <> c.relowner
    ) THEN
        RAISE EXCEPTION 'corrective journal has unexpected table-level ACL entries';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_catalog.pg_class c
        JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid
        CROSS JOIN LATERAL pg_catalog.aclexplode(a.attacl) acl
        WHERE n.nspname = 'app' AND c.relname = 'actor_context_keys'
          AND a.attnum > 0 AND NOT a.attisdropped
          AND acl.grantee <> c.relowner
    ) THEN
        RAISE EXCEPTION 'TAC table has unexpected column-level ACL entries';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_catalog.pg_attribute a
        JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
        JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        CROSS JOIN LATERAL pg_catalog.aclexplode(a.attacl) acl
        WHERE n.nspname = 'ops' AND c.relname = 'corrective_wave_journal'
          AND a.attnum > 0 AND NOT a.attisdropped
          AND acl.grantee <> c.relowner
    ) THEN
        RAISE EXCEPTION 'corrective journal has unexpected column-level ACL entries';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_catalog.pg_namespace n
        CROSS JOIN LATERAL pg_catalog.aclexplode(
            coalesce(n.nspacl, pg_catalog.acldefault('n', n.nspowner))
        ) acl
        WHERE n.nspname = 'ops'
          AND (
              acl.grantee = 0
              OR (acl.grantee <> n.nspowner AND (
                  acl.grantee <> (SELECT oid FROM pg_catalog.pg_authid WHERE rolname='ofq1_runner')
                  OR acl.privilege_type <> 'USAGE'
              ))
          )
    ) THEN
        RAISE EXCEPTION 'ops schema has unexpected PUBLIC or role ACL entries';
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
