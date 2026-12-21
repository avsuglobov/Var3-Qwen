-- OFQ-1 dedicated runner role bootstrap — cluster-level, one-time DBA action.
--
-- Run once per PostgreSQL cluster as the separately controlled DBA
-- superuser. The role is intentionally created without a password; provision
-- the approved client-certificate/authentication material out-of-band.
-- The role is not a member of aiws_migrator or any functional role.
--
-- This role is cluster-global. Do not share one runner login across multiple
-- environment targets on the same cluster. If multiple OFQ-1 targets share a
-- PostgreSQL cluster, define distinct target-specific role names and grants
-- in a reviewed follow-up before enrolling those targets.

BEGIN;

DO $role_bootstrap$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_roles
        WHERE rolname = session_user AND rolsuper
    ) THEN
        RAISE EXCEPTION 'OFQ1 runner-role bootstrap requires DBA superuser identity';
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'ofq1_runner'
    ) THEN
        RAISE EXCEPTION 'ofq1_runner already exists; refusing to adopt or normalize it';
    END IF;

    EXECUTE 'CREATE ROLE ofq1_runner LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS';
    EXECUTE 'COMMENT ON ROLE ofq1_runner IS ''Var3-Qwen OFQ1 runner role bootstrap v1''';
END
$role_bootstrap$;

DO $role_verify$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_roles
        WHERE rolname = 'ofq1_runner'
          AND rolcanlogin
          AND NOT rolinherit
          AND NOT rolsuper
          AND NOT rolcreatedb
          AND NOT rolcreaterole
          AND NOT rolreplication
          AND NOT rolbypassrls
    ) THEN
        RAISE EXCEPTION 'ofq1_runner attributes do not match the v1 least-privilege contract';
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_catalog.pg_auth_members am
        JOIN pg_catalog.pg_roles member_role ON member_role.oid = am.member
        WHERE member_role.rolname = 'ofq1_runner'
    ) THEN
        RAISE EXCEPTION 'ofq1_runner must have no role memberships';
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_catalog.pg_auth_members am
        JOIN pg_catalog.pg_roles granted_role ON granted_role.oid = am.roleid
        WHERE granted_role.rolname = 'ofq1_runner'
    ) THEN
        RAISE EXCEPTION 'no role may be a member of ofq1_runner';
    END IF;
END
$role_verify$;

COMMIT;
