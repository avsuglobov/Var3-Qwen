-- ============================================================================
-- Var3-Qwen Transactional Core v1.5 — DB roles, grants, RLS (security layer)
-- Test artifact for PostgreSQL 16 / 17 verification. NOT a repository migration.
-- Run as superuser/admin (bootstrap; aiws_migrator receives ownership).
--
-- v1.2 rework (P0):
--   * single permissive policy per role per table; tenant AND workspace are
--     checked TOGETHER, bound to durable membership rows (a spoofed GUC that
--     does not match a membership/grant row yields nothing);
--   * aiws_readonly has NO row-level access to client tables; analytics goes
--     through a SECURITY DEFINER aggregate function gated by analytics_grants;
--   * operator access is scoped per support grant: tenant/workspace, expiry,
--     revocation, approval, read vs read_write; read-write is a separate
--     FOR UPDATE policy; operators can never INSERT/DELETE business rows;
--   * operators can no longer modify their own grants: support_grants is
--     SELECT-only for aiws_operator; issue/approve/revoke happen via
--     SECURITY DEFINER functions authorized by DB role membership
--     (aiws_grant_admin), audited into audit_events;
--   * caller-settable GUCs are identification only, never authorization;
--     every privileged check is anchored to a durable table row or to DB
--     role membership of session_user (which a client cannot set);
--   * users: self-read / comember-read / self-write are separate policies;
--     security-sensitive columns are not UPDATE-granted to aiws_app;
--   * aiws_migrator gets explicit RLS policies (USING (true)) so FORCE RLS
--     does not block data migrations; no BYPASSRLS for runtime roles;
--   * roles are normalized on re-run (LOGIN/SUPERUSER/CREATEDB/CREATEROLE/
--     REPLICATION/BYPASSRLS/membership hygiene are enforced, not assumed);
--   * v1.3 (P0-5.1): every operator policy references the outer row explicitly
--     via app.fn_support_grant_allows — no correlated subqueries with
--     ambiguous bare tenant_id/id references (v1.2 tm_/subs_/tenants_operator_
--     read resolved sg.tenant_id = tenant_id against the INNER table: always
--     true, a cross-tenant leak);
--   * v1.3 (P0-5.2): app.fn_support_grant_allows splits scope into
--     (a) row ownership — tenant-wide grant (workspace_id IS NULL) for
--     tenant-wide rows; tenant-wide OR same-workspace grant for workspace
--     rows — and (b) action (read vs read_write). A workspace-specific grant
--     NEVER opens tenant-wide (workspace_id IS NULL) rows;
--   * v1.3 (P0-5.3): operator identity = session_user -> operator_accounts.
--     db_principal binding (managed only by aiws_migrator/DB admin), via
--     app.fn_operator_from_session(). Caller-settable app.operator_id is not
--     used as proof of identity anywhere; lifecycle functions refuse when the
--     GUC disagrees with the trusted identity, and refuse without a binding;
--   * v1.3 (P0-6.2): membership hygiene is allowlist-driven — any membership
--     targeting a functional role that is not on SECURITY_ROLE_ALLOWLIST is
--     revoked (including rogue staff logins inside aiws_grant_admin);
--   * v1.5 (P0-LR): full LOGIN-role contract (section 1c) — attributes,
--     memberships (incl. transitive and pg_* pseudo-roles), direct
--     privileges of every allowed LOGIN role are normalized/remediated
--     on every run and verified fail-closed.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Roles: create if absent, then NORMALIZE existing ones.
--    The normalization block is deliberate: a role may already exist from a
--    previous deployment with dangerous attributes; the script refuses to
--    assume they are correct and re-asserts the safe attribute set.
-- ---------------------------------------------------------------------------
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aiws_migrator') THEN
    CREATE ROLE aiws_migrator;                -- owns schema; runs migrations
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aiws_app') THEN
    CREATE ROLE aiws_app;                     -- runtime application role (group)
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aiws_readonly') THEN
    CREATE ROLE aiws_readonly;                -- analytics group; NO table access
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aiws_operator') THEN
    CREATE ROLE aiws_operator;                -- support console role (grant-scoped)
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aiws_rls_helper') THEN
    CREATE ROLE aiws_rls_helper BYPASSRLS;    -- owner of SECURITY DEFINER helpers only
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aiws_grant_admin') THEN
    CREATE ROLE aiws_grant_admin;             -- authorizes grant issue/approve/revoke
  END IF;
END $$;

-- Normalization: NOLOGIN + no dangerous attributes on every functional role.
-- BYPASSRLS is re-asserted ONLY for aiws_rls_helper.
DO $$
DECLARE r text;
BEGIN
  FOR r IN SELECT unnest(ARRAY['aiws_migrator','aiws_app','aiws_readonly',
                                'aiws_operator','aiws_rls_helper','aiws_grant_admin'])
  LOOP
    EXECUTE format(
      'ALTER ROLE %I WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION',
      r);
    IF r = 'aiws_rls_helper' THEN
      EXECUTE 'ALTER ROLE aiws_rls_helper WITH BYPASSRLS';
    ELSE
      EXECUTE format('ALTER ROLE %I WITH NOBYPASSRLS', r);
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 1b. SECURITY ROLE ALLOWLIST (P0-6.2).
--     The (group, member) pairs below are the COMPLETE set of permitted
--     memberships targeting the functional roles of this deployment. The list
--     is a deployment contract: provisioning a new staff/service LOGIN means
--     adding it here (and binding it to an operator account where applicable).
--     aiws_migrator and aiws_rls_helper must have NO members at all — they are
--     entered with SET ROLE from an administrative session, never inherited.
--     On every run the script revokes ANY membership targeting one of the
--     functional roles that is NOT in this allowlist, so a rogue login planted
--     into aiws_grant_admin (or any other functional role) cannot survive a
--     re-run. Idempotency never preserves unknown privileged memberships.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  -- the allowlist: (group_role, member_role); proper 2-D text array literal
  v_allow text[][] := '{{aiws_app,app_login},{aiws_readonly,ro_login},{aiws_readonly,bi_login},{aiws_operator,op_login},{aiws_operator,op2_login},{aiws_operator,op3_login},{aiws_grant_admin,ga_login},{aiws_grant_admin,ga2_login},{aiws_grant_admin,op3_login}}';
  r record;
  i int;
  v_ag text; v_am text;
  v_found bool;
BEGIN
  FOR r IN
    SELECT m.rolname AS member, g.rolname AS grp
    FROM pg_auth_members am
    JOIN pg_roles m ON m.oid = am.member
    JOIN pg_roles g ON g.oid = am.roleid
    WHERE g.rolname IN ('aiws_migrator','aiws_rls_helper','aiws_grant_admin',
                        'aiws_app','aiws_readonly','aiws_operator')
  LOOP
    v_found := false;
    FOR i IN 1..coalesce(array_length(v_allow, 1), 0) LOOP
      v_ag := v_allow[i][1];
      v_am := v_allow[i][2];
      IF v_ag = r.grp AND v_am = r.member THEN
        v_found := true;
      END IF;
    END LOOP;
    IF NOT v_found THEN
      RAISE NOTICE 'allowlist: revoking membership % IN % (not allowlisted)', r.member, r.grp;
      EXECUTE format('REVOKE %I FROM %I', r.grp, r.member);
    END IF;
  END LOOP;
  -- functional roles must never be members of other functional roles
  -- (double-check even the allowlisted set: allowlist contains logins only)
  FOR r IN
    SELECT m.rolname AS member, g.rolname AS grp
    FROM pg_auth_members am
    JOIN pg_roles m ON m.oid = am.member
    JOIN pg_roles g ON g.oid = am.roleid
    WHERE m.rolname IN ('aiws_migrator','aiws_app','aiws_readonly',
                        'aiws_operator','aiws_rls_helper','aiws_grant_admin')
  LOOP
    EXECUTE format('REVOKE %I FROM %I', r.grp, r.member);
    RAISE NOTICE 'allowlist: functional role % cannot be a member of % — revoked', r.member, r.grp;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 1c. LOGIN-ROLE CONTRACT (v1.5, P0-LR).
--     Section 1b governs memberships TARGETING the functional roles. v1.4
--     left the allowed LOGIN roles themselves unchecked: their attributes
--     (SUPERUSER/BYPASSRLS/CREATEROLE/CREATEDB/REPLICATION) were never
--     normalized, memberships OUTSIDE the allowlisted functional groups
--     (including pg_* pseudo-roles and transitive chains) were never
--     revoked, and direct privileges inside schema app were never cleaned.
--     This section is the complete deployment contract for the allowed
--     LOGIN roles:
--       (1) attributes are NORMALIZED on every run (never assumed): LOGIN,
--           INHERIT, NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOREPLICATION,
--           NOBYPASSRLS;
--       (2) membership set is driven to the EXACT contract below: anything
--           not allowlisted is revoked (fail-closed hygiene), allowlisted
--           pairs missing are granted (self-healing provisioning);
--       (3) direct privileges of LOGIN roles inside schema app are drift:
--           logins act ONLY through their functional group roles, so every
--           direct table/sequence/function/schema/column ACL entry is
--           revoked on every run;
--       (4) a fail-closed verification block re-checks the resulting state
--           (attributes, exact membership set, transitive reachability,
--           residual direct ACLs, unknown privileged LOGIN roles) and
--           ABORTS this script if anything unexpected survives — an
--           unknown privileged LOGIN never remains active silently.
--     Contract: role -> the ONLY functional groups it may belong to.
--       app_login  -> aiws_app
--       op_login   -> aiws_operator
--       op2_login  -> aiws_operator
--       op3_login  -> aiws_operator + aiws_grant_admin (dual-role staff)
--       ro_login   -> aiws_readonly
--       bi_login   -> aiws_readonly
--       ga_login   -> aiws_grant_admin
--       ga2_login  -> aiws_grant_admin
-- ---------------------------------------------------------------------------
DO $login_contract$
DECLARE
  v_allowed text[][] := '{{app_login,aiws_app},{op_login,aiws_operator},{op2_login,aiws_operator},{op3_login,aiws_operator},{op3_login,aiws_grant_admin},{ro_login,aiws_readonly},{bi_login,aiws_readonly},{ga_login,aiws_grant_admin},{ga2_login,aiws_grant_admin}}';
  v_logins  text[] := ARRAY['app_login','op_login','op2_login','op3_login',
                            'ro_login','bi_login','ga_login','ga2_login'];
  -- Cluster bootstrap roles allowed to keep privileged attributes. Any OTHER
  -- LOGIN role with SUPERUSER/BYPASSRLS/CREATEROLE/CREATEDB/REPLICATION
  -- aborts this script (human decision required, fail closed). A deployment
  -- that legitimately needs another privileged LOGIN must extend this
  -- contract in both places (v_allowed/v_logins here, SECURITY_CONTRACT.md).
  v_exempt  text[] := ARRAY['postgres'];
  lg text; i int; j int;
  n_allowed int; n_actual int;
  v_found bool; v_bad bool; v_shape bool;
  r record;
BEGIN
  -- (1) existence + attribute normalization on every run
  FOREACH lg IN ARRAY v_logins LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = lg) THEN
      EXECUTE format('CREATE ROLE %I WITH LOGIN INHERIT', lg);
      RAISE NOTICE 'login contract: created missing LOGIN role % (passwordless; production provisioning MUST set credentials)', lg;
    END IF;
    EXECUTE format('ALTER ROLE %I WITH LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS', lg);
  END LOOP;

  -- (2) membership remediation to the exact contract
  FOR r IN
    SELECT m.rolname AS member, g.rolname AS grp
      FROM pg_auth_members am
      JOIN pg_roles m ON m.oid = am.member
      JOIN pg_roles g ON g.oid = am.roleid
     WHERE m.rolname = ANY (v_logins)
  LOOP
    v_found := false;
    FOR i IN 1..coalesce(array_length(v_allowed, 1), 0) LOOP
      IF v_allowed[i][1] = r.member AND v_allowed[i][2] = r.grp THEN
        v_found := true;
      END IF;
    END LOOP;
    IF NOT v_found THEN
      RAISE NOTICE 'login contract: revoking membership of % in % (not in the LOGIN-role contract)', r.member, r.grp;
      EXECUTE format('REVOKE %I FROM %I', r.grp, r.member);
    END IF;
  END LOOP;
  FOR i IN 1..coalesce(array_length(v_allowed, 1), 0) LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_auth_members am
        JOIN pg_roles m ON m.oid = am.member
        JOIN pg_roles g ON g.oid = am.roleid
       WHERE m.rolname = v_allowed[i][1] AND g.rolname = v_allowed[i][2]
    ) THEN
      EXECUTE format('GRANT %I TO %I', v_allowed[i][2], v_allowed[i][1]);
      RAISE NOTICE 'login contract: granted missing allowlisted membership of % in %', v_allowed[i][1], v_allowed[i][2];
    END IF;
  END LOOP;

  -- (3) direct-privilege hygiene inside schema app
  FOREACH lg IN ARRAY v_logins LOOP
    EXECUTE format('REVOKE ALL ON ALL TABLES    IN SCHEMA app FROM %I', lg);
    EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM %I', lg);
    EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM %I', lg);
    EXECUTE format('REVOKE ALL ON SCHEMA app FROM %I', lg);
  END LOOP;

  -- (4) fail-closed verification of the resulting state
  FOREACH lg IN ARRAY v_logins LOOP
    SELECT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls),
           (rolcanlogin AND rolinherit)
      INTO v_bad, v_shape
      FROM pg_roles WHERE rolname = lg;
    IF coalesce(v_bad, true) OR v_shape IS NOT TRUE THEN
      RAISE EXCEPTION 'login contract: role % does not match the attribute contract after remediation (dangerous=%, login+inherit=%)', lg, v_bad, v_shape
        USING ERRCODE = '42501';
    END IF;
    SELECT count(*) INTO n_actual
      FROM pg_auth_members am
      JOIN pg_roles m ON m.oid = am.member
      JOIN pg_roles g ON g.oid = am.roleid
     WHERE m.rolname = lg;
    n_allowed := 0;
    FOR i IN 1..coalesce(array_length(v_allowed, 1), 0) LOOP
      IF v_allowed[i][1] = lg THEN n_allowed := n_allowed + 1; END IF;
    END LOOP;
    IF n_actual <> n_allowed THEN
      RAISE EXCEPTION 'login contract: role % has % memberships, contract requires exactly %', lg, n_actual, n_allowed
        USING ERRCODE = '42501';
    END IF;
    IF EXISTS (
      WITH RECURSIVE reach AS (
        SELECT g.rolname AS role
          FROM pg_auth_members am
          JOIN pg_roles m ON m.oid = am.member
          JOIN pg_roles g ON g.oid = am.roleid
         WHERE m.rolname = lg
        UNION
        SELECT g2.rolname
          FROM reach rc
          JOIN pg_auth_members am2 ON am2.member = rc.role::regrole
          JOIN pg_roles g2 ON g2.oid = am2.roleid
      )
      SELECT 1 FROM reach
       WHERE NOT EXISTS (
         SELECT 1 FROM generate_series(1, coalesce(array_length(v_allowed, 1), 0)) gs(pos)
          WHERE v_allowed[pos][1] = lg AND v_allowed[pos][2] = reach.role)
    ) THEN
      RAISE EXCEPTION 'login contract: role % can transitively reach a role outside the LOGIN-role contract', lg
        USING ERRCODE = '42501';
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
     WHERE ns.nspname = 'app' AND c.relkind IN ('r','S','v','m','f','p')
       AND c.relacl IS NOT NULL
       AND EXISTS (SELECT 1 FROM aclexplode(c.relacl) d
                     JOIN pg_roles rr ON rr.oid = d.grantee
                    WHERE rr.rolname = ANY (v_logins))
  ) OR EXISTS (
    SELECT 1 FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
                   JOIN pg_namespace ns ON ns.oid = c.relnamespace
     WHERE ns.nspname = 'app' AND a.attacl IS NOT NULL
       AND EXISTS (SELECT 1 FROM aclexplode(a.attacl) d
                     JOIN pg_roles rr ON rr.oid = d.grantee
                    WHERE rr.rolname = ANY (v_logins))
  ) OR EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
     WHERE ns.nspname = 'app' AND p.proacl IS NOT NULL
       AND EXISTS (SELECT 1 FROM aclexplode(p.proacl) d
                     JOIN pg_roles rr ON rr.oid = d.grantee
                    WHERE rr.rolname = ANY (v_logins))
  ) OR EXISTS (
    SELECT 1 FROM pg_namespace ns
     WHERE ns.nspname = 'app' AND ns.nspacl IS NOT NULL
       AND EXISTS (SELECT 1 FROM aclexplode(ns.nspacl) d
                     JOIN pg_roles rr ON rr.oid = d.grantee
                    WHERE rr.rolname = ANY (v_logins))
  ) THEN
    RAISE EXCEPTION 'login contract: direct privileges for LOGIN roles remain in schema app after remediation'
      USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_auth_members am
      JOIN pg_roles m ON m.oid = am.member
      JOIN pg_roles g ON g.oid = am.roleid
     WHERE g.rolname IN ('aiws_migrator','aiws_app','aiws_readonly',
                         'aiws_operator','aiws_rls_helper','aiws_grant_admin')
       AND NOT (m.rolname = ANY (v_logins))
  ) THEN
    RAISE EXCEPTION 'login contract: a non-contract role is a member of a functional role after remediation'
      USING ERRCODE = '42501';
  END IF;

  FOR r IN
    SELECT rolname FROM pg_roles
     WHERE rolcanlogin
       AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
       AND NOT (rolname = ANY (v_exempt))
       AND rolname NOT LIKE 'pg\_%'
  LOOP
    RAISE EXCEPTION 'login contract: unknown privileged LOGIN role "%" detected — deployment aborted (fail closed; extend the documented contract or demote the role)', r.rolname
      USING ERRCODE = '42501';
  END LOOP;
END
$login_contract$;

COMMENT ON ROLE aiws_rls_helper IS
  'SECURITY DEFINER helper owner; BYPASSRLS acceptable ONLY because every function owned by this role is reviewed, has SET search_path, contains no dynamic SQL, and the role has explicit minimal table grants only';
COMMENT ON ROLE aiws_grant_admin IS
  'Membership (of a staff LOGIN role) authorizes app.fn_issue/_approve/_revoke_support_grant and analytics grant functions; membership is provisioned by the DB admin, not by operators';

-- ---------------------------------------------------------------------------
-- 2. Schema privileges
-- ---------------------------------------------------------------------------
REVOKE ALL ON SCHEMA app FROM PUBLIC;
GRANT USAGE ON SCHEMA app TO aiws_app, aiws_readonly, aiws_operator, aiws_grant_admin;
GRANT USAGE, CREATE ON SCHEMA app TO aiws_rls_helper;  -- to own helper functions
GRANT USAGE, CREATE ON SCHEMA app TO aiws_migrator;

-- ---------------------------------------------------------------------------
-- 3. Minimal grants for aiws_rls_helper (SECURITY DEFINER owner).
--    BYPASSRLS does NOT imply SQL privileges: every table a helper function
--    reads/writes is granted EXPLICITLY and minimally.
-- ---------------------------------------------------------------------------
GRANT SELECT ON app.tenant_memberships        TO aiws_rls_helper; -- membership checks
GRANT SELECT ON app.workspace_memberships     TO aiws_rls_helper; -- ws membership checks
GRANT SELECT ON app.support_grants            TO aiws_rls_helper; -- grant checks + issue/approve/revoke
GRANT SELECT ON app.analytics_grants          TO aiws_rls_helper; -- analytics gate
GRANT SELECT ON app.ai_usage_ledger           TO aiws_rls_helper; -- aggregate analytics fn
GRANT INSERT, SELECT ON app.audit_events      TO aiws_rls_helper; -- grant audit trail
GRANT SELECT, UPDATE ON app.support_grants    TO aiws_rls_helper; -- approve/revoke writes
GRANT INSERT ON app.support_grants            TO aiws_rls_helper; -- issue (lifecycle fn only)
GRANT INSERT ON app.analytics_grants          TO aiws_rls_helper;
GRANT UPDATE ON app.analytics_grants          TO aiws_rls_helper;
-- password change fn (SECURITY DEFINER) needs exactly these columns
GRANT UPDATE (pass_hash, pass_salt, updated_at) ON app.users TO aiws_rls_helper;
GRANT SELECT (id, pass_hash, status) ON app.users TO aiws_rls_helper;  -- WHERE-clause columns only
-- v1.3 (P0-5.3): trusted operator binding lookup (session_user -> operator id)
GRANT SELECT (id, db_principal, status) ON app.operator_accounts TO aiws_rls_helper;
-- v1.4 (P0-ID-1): Trusted Actor Context — the helper-owned functions are the
-- ONLY code that touches these tables; no runtime role gets any grant.
GRANT SELECT ON app.actor_context_keys           TO aiws_rls_helper; -- TAC signature verify
GRANT SELECT, INSERT ON app.actor_context_nonces TO aiws_rls_helper; -- replay protection
GRANT DELETE ON app.actor_context_nonces         TO aiws_rls_helper; -- expiry housekeeping
GRANT SELECT, INSERT, UPDATE, DELETE ON app.actor_sessions TO aiws_rls_helper; -- establish/clear

-- ---------------------------------------------------------------------------
-- 4. SECURITY DEFINER functions (owner aiws_rls_helper).
--    Rules: fixed search_path = app, pg_temp; no dynamic SQL; EXECUTE granted
--    only to the roles that need them; EXECUTE revoked from PUBLIC.
--    Authorization inside privileged functions is anchored to DB role
--    membership of session_user (a client cannot change session_user without
--    superuser); v1.4: end-user identity comes ONLY from the signed Trusted
--    Actor Context (TAC) — caller-settable GUCs are NOT used anywhere.
-- ---------------------------------------------------------------------------
SET ROLE aiws_rls_helper;

CREATE OR REPLACE FUNCTION app.fn_actor_is_tenant_member(p_user uuid, p_tenant uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT p_user IS NOT NULL AND p_tenant IS NOT NULL AND EXISTS (
    SELECT 1 FROM app.tenant_memberships tm
    WHERE tm.user_id = p_user
      AND tm.tenant_id = p_tenant
      AND tm.status = 'active'
  )
$$;

CREATE OR REPLACE FUNCTION app.fn_actor_is_workspace_member(p_user uuid, p_workspace uuid, p_tenant uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT p_user IS NOT NULL AND p_workspace IS NOT NULL AND p_tenant IS NOT NULL AND EXISTS (
    SELECT 1 FROM app.workspace_memberships wm
    WHERE wm.user_id = p_user
      AND wm.workspace_id = p_workspace
      AND wm.tenant_id = p_tenant
      AND wm.status = 'active'
  )
$$;

CREATE OR REPLACE FUNCTION app.fn_actor_has_tenant_role(p_user uuid, p_tenant uuid, p_min_role text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT p_user IS NOT NULL AND p_tenant IS NOT NULL AND EXISTS (
    SELECT 1 FROM app.tenant_memberships tm
    WHERE tm.user_id = p_user
      AND tm.tenant_id = p_tenant
      AND tm.status = 'active'
      AND (CASE tm.role
             WHEN 'viewer' THEN 0
             WHEN 'manager' THEN 1
             WHEN 'tenant_admin' THEN 2
           END)
        >= (CASE p_min_role
             WHEN 'viewer' THEN 0
             WHEN 'manager' THEN 1
             WHEN 'tenant_admin' THEN 2
             ELSE 99
           END)
  )
$$;

-- v1.3 (P0-5.3): trusted operator identity. Resolves the acting operator from
-- the AUTHENTICATED database principal (session_user, set by the server — a
-- client cannot change it without superuser rights) against the protected
-- binding in operator_accounts.db_principal. No caller-settable GUC involved.
CREATE OR REPLACE FUNCTION app.fn_operator_from_session()
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT id FROM app.operator_accounts
   WHERE db_principal = session_user::text
     AND status = 'active'
$$;

-- ---------------------------------------------------------------------------
-- v1.4 (P0-ID-1): TRUSTED ACTOR CONTEXT (TAC).
--
-- v1.3 gap: RLS read app.actor_id / app.tenant_id / app.workspace_id /
-- app.ws_scope from caller-settable GUCs; any runtime session could
-- set_config() another user's UUID and inherit their memberships (inside the
-- tenant — privilege escalation; across tenants — impersonation of any
-- member). v1.4 closes this:
--   * the TRUSTED BACKEND signs a context payload with HMAC-SHA256 (secret
--     stored in app.actor_context_keys, generated at provisioning, NEVER
--     readable by runtime roles);
--   * app.fn_actor_establish verifies the signature inside PostgreSQL,
--     enforces max TTL and single-use nonce (replay protection), re-checks
--     durable memberships at establishment time, and writes a session row
--     into app.actor_sessions keyed by (backend_pid, backend_start);
--   * RLS policies read the context ONLY through app.fn_session_* functions,
--     which resolve the CURRENT backend's own unexpired row; set_config of
--     any app.* GUC has NO effect on authorization anymore;
--   * binding to (backend_pid, pg_postmaster_start_time()) invalidates every
--     context on a server restart and prevents adoption of a stale row left
--     by a previous occupant of the same pid beyond its TTL;
--   * a pool-returned backend MUST call app.fn_actor_session_clear() (or rely
--     on the TTL); an expired context resolves to NULL = fail closed.
--
-- Residual trust boundary (documented in THREAT_MODEL.md):
--   * the signing secret must live in the backend/KMS, never in SQL reach;
--   * an attacker who fully compromises the backend process can still obtain
--     valid contexts — mitigated by short TTL, single-use nonce, audit;
--   * production target is asymmetric signing (public key in DB, private key
--     in KMS) — tracked in MIGRATION_REQUIREMENTS.md; stock pgcrypto has no
--     asymmetric VERIFY primitive, so v1.4 ships HMAC with a protected key.
-- ---------------------------------------------------------------------------

-- Establish (or replace) the actor context of the CURRENT backend. The
-- session row is anchored to (backend_pid, pg_postmaster_start_time()): a
-- server restart instantly invalidates ALL session rows, and a row left by a
-- previous occupant of the same pid can only be adopted within its TTL (pool
-- discipline requires fn_actor_session_clear on return-to-pool).
CREATE OR REPLACE FUNCTION app.fn_actor_establish(
  p_key_id text, p_nonce text, p_until timestamptz,
  p_actor uuid, p_tenant uuid, p_workspace uuid, p_scope text,
  p_signature text
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  v_secret bytea; v_ttl integer; v_mac bytea; v_canon text;
BEGIN
  SELECT secret, max_ttl_seconds INTO v_secret, v_ttl
    FROM app.actor_context_keys
   WHERE key_id = p_key_id AND enabled AND retired_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'fn_actor_establish: unknown or disabled signing key'
      USING ERRCODE = '42501';
  END IF;
  IF p_until IS NULL OR p_until <= now()
     OR extract(epoch FROM (p_until - now())) > v_ttl THEN
    RAISE EXCEPTION 'fn_actor_establish: context expired or exceeds max TTL'
      USING ERRCODE = '42501';
  END IF;
  IF p_actor IS NULL OR p_tenant IS NULL OR p_scope NOT IN ('tenant', 'workspace')
     OR (p_scope = 'tenant' AND p_workspace IS NOT NULL)
     OR (p_scope = 'workspace' AND p_workspace IS NULL) THEN
    RAISE EXCEPTION 'fn_actor_establish: invalid context payload' USING ERRCODE = '22023';
  END IF;
  -- v1.4: identity sanity re-check at establishment time: the actor must be
  -- an ACTIVE user. Memberships are deliberately NOT re-checked here: a
  -- signed context for a members-less area is legitimate (and harmless —
  -- every RLS policy independently anchors authorization to DURABLE
  -- membership rows, so such a context sees nothing, fail closed). Keeping
  -- establish permissive avoids turning a signed-but-unprivileged context
  -- into a denial-of-service vector.
  IF NOT EXISTS (SELECT 1 FROM app.users u WHERE u.id = p_actor AND u.status = 'active') THEN
    RAISE EXCEPTION 'fn_actor_establish: actor is not an active user'
      USING ERRCODE = '42501';
  END IF;
  -- canonical payload; MUST match the backend byte-for-byte
  v_canon := p_key_id || '|' || p_nonce || '|'
           || floor(extract(epoch FROM p_until))::bigint::text || '|'
           || coalesce(p_actor::text, '-') || '|'
           || coalesce(p_tenant::text, '-') || '|'
           || coalesce(p_workspace::text, '-') || '|'
           || p_scope;
  v_mac := public.hmac(convert_to(v_canon, 'UTF8'), v_secret, 'sha256');
  IF v_mac IS DISTINCT FROM decode(p_signature, 'hex') THEN
    RAISE EXCEPTION 'fn_actor_establish: signature verification failed'
      USING ERRCODE = '42501';
  END IF;
  -- housekeeping: expired nonces and stale sessions
  DELETE FROM app.actor_context_nonces WHERE expires_at < now() - interval '10 minutes';
  DELETE FROM app.actor_sessions        WHERE expires_at < now() - interval '10 minutes';
  -- single-use nonce: a reused (replayed) context is rejected
  BEGIN
    INSERT INTO app.actor_context_nonces (nonce, key_id, expires_at)
    VALUES (p_nonce, p_key_id, p_until);
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'fn_actor_establish: context replay rejected (nonce reuse)'
      USING ERRCODE = '42501';
  END;
  INSERT INTO app.actor_sessions
      (backend_pid, server_start, actor_id, tenant_id, workspace_id,
       scope, established_at, expires_at, nonce)
  VALUES
      (pg_backend_pid(), pg_postmaster_start_time(), p_actor, p_tenant, p_workspace,
       p_scope, now(), p_until, p_nonce)
  ON CONFLICT (backend_pid) DO UPDATE SET
      actor_id       = EXCLUDED.actor_id,
      tenant_id      = EXCLUDED.tenant_id,
      workspace_id   = EXCLUDED.workspace_id,
      scope          = EXCLUDED.scope,
      established_at = now(),
      expires_at     = EXCLUDED.expires_at,
      nonce          = EXCLUDED.nonce;
  RETURN true;
END;
$$;

-- Pool hygiene: drop the context of the CURRENT backend (call on return-to-pool).
CREATE OR REPLACE FUNCTION app.fn_actor_session_clear()
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  DELETE FROM app.actor_sessions WHERE backend_pid = pg_backend_pid()
$$;

-- v1.4: trusted OPERATOR console context. Operator identity is the AUTHENTICATED
-- database principal (operator_accounts.db_principal = session_user — a client
-- cannot change session_user); a tenant/workspace context may be established
-- ONLY where the operator holds an effective (approved, not revoked, not
-- expired) support grant covering the area. No signature needed: the DB
-- principal itself is the trust anchor for operators.
CREATE OR REPLACE FUNCTION app.fn_operator_establish(
  p_tenant uuid, p_workspace uuid, p_scope text
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE v_op uuid;
BEGIN
  v_op := app.fn_assert_trusted_operator();
  IF p_tenant IS NULL OR p_scope NOT IN ('tenant', 'workspace')
     OR (p_scope = 'tenant' AND p_workspace IS NOT NULL)
     OR (p_scope = 'workspace' AND p_workspace IS NULL) THEN
    RAISE EXCEPTION 'fn_operator_establish: invalid context payload' USING ERRCODE = '22023';
  END IF;
  -- v1.4: no grant check here on purpose — an operator context WITHOUT an
  -- effective grant is legitimate and harmless: every operator RLS policy
  -- independently requires fn_support_grant_allows(...) on the row's scope,
  -- so a grant-less context sees nothing (fail closed). Requiring a grant at
  -- establish time would merely leak grant existence through a different
  -- error channel.
  INSERT INTO app.actor_sessions
      (backend_pid, server_start, actor_id, tenant_id, workspace_id,
       scope, established_at, expires_at, nonce)
  VALUES
      (pg_backend_pid(), pg_postmaster_start_time(), v_op, p_tenant, p_workspace,
       p_scope, now(), now() + interval '15 minutes', 'operator:' || v_op::text || ':' || p_tenant::text)
  ON CONFLICT (backend_pid) DO UPDATE SET
      actor_id       = EXCLUDED.actor_id,
      tenant_id      = EXCLUDED.tenant_id,
      workspace_id   = EXCLUDED.workspace_id,
      scope          = EXCLUDED.scope,
      established_at = now(),
      expires_at     = EXCLUDED.expires_at,
      nonce          = EXCLUDED.nonce;
  RETURN true;
END;
$$;

-- Runtime view of the current session context. INVOKER rights: the row is
-- additionally pinned by RLS (actor_sessions_self) and by the triple match
-- (pid, server start, not expired) — a session can never see another
-- session's context, and an expired context resolves to NULL (fail closed).
CREATE OR REPLACE FUNCTION app.fn_session_context()
RETURNS TABLE (actor_id uuid, tenant_id uuid, workspace_id uuid, scope text)
LANGUAGE sql STABLE
SET search_path = app, pg_temp
AS $$
  SELECT s.actor_id, s.tenant_id, s.workspace_id, s.scope
    FROM app.actor_sessions s
   WHERE s.backend_pid = pg_backend_pid()
     AND s.server_start = pg_postmaster_start_time()
     AND s.expires_at > now()
$$;

CREATE OR REPLACE FUNCTION app.fn_session_actor_id() RETURNS uuid
LANGUAGE sql STABLE SET search_path = app, pg_temp
AS $$ SELECT t.actor_id FROM app.fn_session_context() t $$;

CREATE OR REPLACE FUNCTION app.fn_session_tenant_id() RETURNS uuid
LANGUAGE sql STABLE SET search_path = app, pg_temp
AS $$ SELECT t.tenant_id FROM app.fn_session_context() t $$;

CREATE OR REPLACE FUNCTION app.fn_session_workspace_id() RETURNS uuid
LANGUAGE sql STABLE SET search_path = app, pg_temp
AS $$ SELECT t.workspace_id FROM app.fn_session_context() t $$;

CREATE OR REPLACE FUNCTION app.fn_session_scope() RETURNS text
LANGUAGE sql STABLE SET search_path = app, pg_temp
AS $$ SELECT t.scope FROM app.fn_session_context() t $$;

-- Grant validity check used by operator RLS policies (P0-5.1: all row
-- references arrive as typed parameters — no ambiguous correlated names).
-- p_scope_needed: 'read' or 'read_write'. A grant row is effective only when
-- it is approved (by a different operator, DB CHECK), not revoked, not
-- expired, belongs to the operator, to the tenant, and covers the row scope:
--   tenant-wide row (p_workspace IS NULL) requires a TENANT-WIDE grant;
--   workspace row requires a tenant-wide grant OR a grant for THAT workspace.
-- A workspace-specific grant NEVER opens tenant-wide rows (P0-5.2).
CREATE OR REPLACE FUNCTION app.fn_support_grant_allows(
  p_tenant uuid, p_workspace uuid, p_operator uuid, p_scope_needed text
)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT p_operator IS NOT NULL AND p_tenant IS NOT NULL
     AND p_scope_needed IN ('read', 'read_write')
     AND EXISTS (
    SELECT 1 FROM app.support_grants sg
    WHERE sg.tenant_id = p_tenant
      AND sg.operator_id = p_operator
      AND sg.approved_at IS NOT NULL
      AND sg.revoked_at IS NULL
      AND sg.expires_at > now()
      AND (p_scope_needed = 'read' OR sg.scope = 'read_write')
      AND (CASE WHEN p_workspace IS NULL THEN sg.workspace_id IS NULL
                ELSE (sg.workspace_id IS NULL OR sg.workspace_id = p_workspace)
           END)
  )
$$;

-- Protected write: a user changes own password only by proving the old hash.
CREATE OR REPLACE FUNCTION app.fn_user_change_password(
  p_user uuid, p_old_hash text, p_new_hash text, p_new_salt text
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  IF p_user IS NULL OR p_user IS DISTINCT FROM app.fn_session_actor_id() THEN
    RAISE EXCEPTION 'fn_user_change_password: caller is not the target user'
      USING ERRCODE = '42501';
  END IF;
  UPDATE app.users u
     SET pass_hash = p_new_hash, pass_salt = p_new_salt, updated_at = now()
   WHERE u.id = p_user AND u.pass_hash = p_old_hash;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'fn_user_change_password: old credentials do not match'
      USING ERRCODE = '28P01';
  END IF;
  RETURN true;
END;
$$;

-- BI/analytics: aggregates ONLY (no row-level client data), gated by a
-- durable analytics_grants row for the DB login (session_user) and tenant.
CREATE OR REPLACE FUNCTION app.fn_analytics_usage_monthly(p_tenant uuid)
RETURNS TABLE (period_key text, tokens bigint, requests bigint)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT l.period_key,
         sum(l.tokens_in + l.tokens_out)::bigint AS tokens,
         sum(l.requests)::bigint                AS requests
    FROM app.ai_usage_ledger l
   WHERE l.tenant_id = p_tenant
     AND EXISTS (
       SELECT 1 FROM app.analytics_grants ag
        WHERE ag.tenant_id = p_tenant
          AND ag.principal = session_user::text
          AND ag.revoked_at IS NULL
          AND ag.expires_at > now())
   GROUP BY l.period_key
   ORDER BY l.period_key
$$;

-- ---------------------------------------------------------------------------
-- 4b. Grant lifecycle functions (controlled issue/approve/revoke).
--     Authorization: session_user must be a MEMBER of aiws_grant_admin
--     (provisioned by the DB admin, allowlist-enforced). Identity: resolved
--     TRUSTED from session_user via operator_accounts.db_principal; if the
--     caller-settable app.operator_id GUC is set and disagrees with the
--     trusted identity the call is REFUSED (P0-5.3). Operators CANNOT do any
--     of this via plain DML: aiws_operator has no INSERT/UPDATE/DELETE on
--     support_grants. State machine: issued -> approved -> revoked; approve
--     requires approved_at IS NULL AND revoked_at IS NULL AND not expired;
--     revoke is terminal; no state is changed by a second approve/revoke.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app.fn_assert_trusted_operator()
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE v_op uuid;
BEGIN
  v_op := app.fn_operator_from_session();
  IF v_op IS NULL THEN
    RAISE EXCEPTION 'no trusted operator binding for session_user %', session_user
      USING ERRCODE = '42501';
  END IF;
  -- v1.4: the caller-settable app.operator_id GUC is no longer consulted at
  -- all — operator identity is exclusively the trusted session binding.
  RETURN v_op;
END;
$$;
CREATE OR REPLACE FUNCTION app.fn_issue_support_grant(
  p_tenant uuid, p_workspace uuid, p_operator uuid,
  p_scope text, p_reason text, p_expires_at timestamptz
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE v_grant uuid; v_issuer uuid;
BEGIN
  IF NOT pg_has_role(session_user, 'aiws_grant_admin', 'member') THEN
    RAISE EXCEPTION 'fn_issue_support_grant: session_user is not a member of aiws_grant_admin'
      USING ERRCODE = '42501';
  END IF;
  IF p_scope NOT IN ('read','read_write') OR p_expires_at <= now() THEN
    RAISE EXCEPTION 'fn_issue_support_grant: invalid scope or expiry' USING ERRCODE = '22023';
  END IF;
  -- v1.3 (P0-5.3): trusted identity; spoofed GUC refused; no binding refused.
  v_issuer := app.fn_assert_trusted_operator();
  IF p_operator = v_issuer THEN
    -- P0-5.5: an operator (incl. a grant-admin) never issues a grant to self
    RAISE EXCEPTION 'fn_issue_support_grant: self-issue is forbidden' USING ERRCODE = '23514';
  END IF;
  INSERT INTO app.support_grants (tenant_id, workspace_id, operator_id, scope,
                                  reason, granted_by, expires_at)
  VALUES (p_tenant, p_workspace, p_operator, p_scope, p_reason, v_issuer, p_expires_at)
  RETURNING id INTO v_grant;

  INSERT INTO app.audit_events (tenant_id, workspace_id, actor_type, actor_id,
                                action, entity_type, entity_id, payload)
  VALUES (p_tenant, p_workspace, 'operator', v_issuer,
          'support_grant.issued', 'support_grants', v_grant,
          jsonb_build_object('operator', p_operator, 'scope', p_scope,
                             'expires_at', p_expires_at, 'reason', p_reason));
  RETURN v_grant;
END;
$$;

CREATE OR REPLACE FUNCTION app.fn_approve_support_grant(p_grant uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE v_approver uuid; v_granted_by uuid; v_tenant uuid; v_ws uuid; v_operator uuid;
        v_expires timestamptz; v_revoked timestamptz;
BEGIN
  IF NOT pg_has_role(session_user, 'aiws_grant_admin', 'member') THEN
    RAISE EXCEPTION 'fn_approve_support_grant: session_user is not a member of aiws_grant_admin'
      USING ERRCODE = '42501';
  END IF;
  -- v1.3 (P0-5.3): trusted identity; spoofed GUC refused; no binding refused.
  v_approver := app.fn_assert_trusted_operator();
  -- v1.4 (SGR-14): row lock serializes concurrent approve/revoke; the
  -- conditional UPDATE below then makes the outcome deterministic.
  SELECT granted_by, tenant_id, workspace_id, operator_id, expires_at, revoked_at
    INTO v_granted_by, v_tenant, v_ws, v_operator, v_expires, v_revoked
    FROM app.support_grants WHERE id = p_grant FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'fn_approve_support_grant: grant not found' USING ERRCODE = '23503';
  END IF;
  IF v_granted_by = v_approver THEN
    -- defense in depth: DB CHECK support_grants_no_self_approve also fires
    RAISE EXCEPTION 'fn_approve_support_grant: self-approval is forbidden' USING ERRCODE = '23514';
  END IF;
  IF v_operator = v_approver THEN
    -- v1.3 (P0-5.4): the beneficiary never confirms its own access grant
    -- (defense in depth: DB CHECK support_grants_approver_ne_operator)
    RAISE EXCEPTION 'fn_approve_support_grant: beneficiary cannot approve own grant' USING ERRCODE = '23514';
  END IF;
  IF v_revoked IS NOT NULL THEN
    -- revoked is terminal: an unapproved revoked grant cannot be approved
    RAISE EXCEPTION 'fn_approve_support_grant: grant is revoked' USING ERRCODE = '23514';
  END IF;
  IF v_expires <= now() THEN
    RAISE EXCEPTION 'fn_approve_support_grant: grant is expired' USING ERRCODE = '22023';
  END IF;
  UPDATE app.support_grants
     SET approved_by = v_approver, approved_at = now()
   WHERE id = p_grant AND approved_at IS NULL;
  IF NOT FOUND THEN RETURN false; END IF;  -- already approved: no-op

  INSERT INTO app.audit_events (tenant_id, workspace_id, actor_type, actor_id,
                                action, entity_type, entity_id, payload)
  VALUES (v_tenant, v_ws, 'operator', v_approver,
          'support_grant.approved', 'support_grants', p_grant,
          jsonb_build_object('operator', v_operator));
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION app.fn_revoke_support_grant(p_grant uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE v_actor uuid; v_tenant uuid; v_ws uuid;
BEGIN
  IF NOT pg_has_role(session_user, 'aiws_grant_admin', 'member') THEN
    RAISE EXCEPTION 'fn_revoke_support_grant: session_user is not a member of aiws_grant_admin'
      USING ERRCODE = '42501';
  END IF;
  -- v1.3 (P0-5.3): trusted identity; spoofed GUC refused; no binding refused.
  v_actor := app.fn_assert_trusted_operator();
  -- v1.4 (SGR-14): row lock serializes concurrent approve/revoke.
  SELECT tenant_id, workspace_id INTO v_tenant, v_ws
    FROM app.support_grants WHERE id = p_grant FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE app.support_grants
     SET revoked_at = now()
   WHERE id = p_grant AND revoked_at IS NULL;
  IF NOT FOUND THEN RETURN false; END IF;

  INSERT INTO app.audit_events (tenant_id, workspace_id, actor_type, actor_id,
                                action, entity_type, entity_id, payload)
  VALUES (v_tenant, v_ws, 'operator', v_actor,
          'support_grant.revoked', 'support_grants', p_grant, '{}'::jsonb);
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION app.fn_issue_analytics_grant(
  p_tenant uuid, p_principal text, p_reason text, p_expires_at timestamptz
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE v_id uuid; v_actor uuid;
BEGIN
  IF NOT pg_has_role(session_user, 'aiws_grant_admin', 'member') THEN
    RAISE EXCEPTION 'fn_issue_analytics_grant: session_user is not a member of aiws_grant_admin'
      USING ERRCODE = '42501';
  END IF;
  IF p_expires_at <= now() OR p_principal IS NULL OR char_length(p_principal) = 0 THEN
    RAISE EXCEPTION 'fn_issue_analytics_grant: invalid arguments' USING ERRCODE = '22023';
  END IF;
  -- v1.3 (P0-5.3): trusted identity; spoofed GUC refused; no binding refused.
  v_actor := app.fn_assert_trusted_operator();
  INSERT INTO app.analytics_grants (tenant_id, principal, granted_by, reason, expires_at)
  VALUES (p_tenant, p_principal, v_actor, p_reason, p_expires_at)
  ON CONFLICT (tenant_id, principal) DO UPDATE
     SET revoked_at = NULL, expires_at = EXCLUDED.expires_at, granted_by = EXCLUDED.granted_by
  RETURNING id INTO v_id;
  INSERT INTO app.audit_events (tenant_id, actor_type, actor_id, action, entity_type, entity_id, payload)
  VALUES (p_tenant, 'operator', v_actor, 'analytics_grant.issued', 'analytics_grants', v_id,
          jsonb_build_object('principal', p_principal, 'expires_at', p_expires_at));
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION app.fn_revoke_analytics_grant(p_tenant uuid, p_principal text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  IF NOT pg_has_role(session_user, 'aiws_grant_admin', 'member') THEN
    RAISE EXCEPTION 'fn_revoke_analytics_grant: session_user is not a member of aiws_grant_admin'
      USING ERRCODE = '42501';
  END IF;
  UPDATE app.analytics_grants
     SET revoked_at = now()
   WHERE tenant_id = p_tenant AND principal = p_principal AND revoked_at IS NULL;
  RETURN FOUND;
END;
$$;

RESET ROLE;

ALTER FUNCTION app.fn_operator_from_session()                          OWNER TO aiws_rls_helper;
ALTER FUNCTION app.fn_assert_trusted_operator()                        OWNER TO aiws_rls_helper;
ALTER FUNCTION app.fn_actor_is_tenant_member(uuid, uuid)                OWNER TO aiws_rls_helper;
ALTER FUNCTION app.fn_actor_is_workspace_member(uuid, uuid, uuid)       OWNER TO aiws_rls_helper;
ALTER FUNCTION app.fn_actor_has_tenant_role(uuid, uuid, text)           OWNER TO aiws_rls_helper;
ALTER FUNCTION app.fn_support_grant_allows(uuid, uuid, uuid, text)      OWNER TO aiws_rls_helper;
ALTER FUNCTION app.fn_user_change_password(uuid, text, text, text)      OWNER TO aiws_rls_helper;
ALTER FUNCTION app.fn_analytics_usage_monthly(uuid)                     OWNER TO aiws_rls_helper;
ALTER FUNCTION app.fn_issue_support_grant(uuid, uuid, uuid, text, text, timestamptz) OWNER TO aiws_rls_helper;
ALTER FUNCTION app.fn_approve_support_grant(uuid)                       OWNER TO aiws_rls_helper;
ALTER FUNCTION app.fn_revoke_support_grant(uuid)                        OWNER TO aiws_rls_helper;
ALTER FUNCTION app.fn_issue_analytics_grant(uuid, text, text, timestamptz) OWNER TO aiws_rls_helper;
ALTER FUNCTION app.fn_revoke_analytics_grant(uuid, text)                OWNER TO aiws_rls_helper;
-- v1.4 (P0-ID-1): TAC functions. fn_session_context/fn_session_* are
-- deliberately SECURITY INVOKER (execution rights = caller's; the RLS policy
-- actor_sessions_self pins each session to its own row) — ownership here is
-- for lifecycle management only.
ALTER FUNCTION app.fn_actor_establish(text, text, timestamptz, uuid, uuid, uuid, text, text) OWNER TO aiws_rls_helper;
ALTER FUNCTION app.fn_actor_session_clear() OWNER TO aiws_rls_helper;
ALTER FUNCTION app.fn_operator_establish(uuid, uuid, text) OWNER TO aiws_rls_helper;
ALTER FUNCTION app.fn_session_context()     OWNER TO aiws_rls_helper;
ALTER FUNCTION app.fn_session_actor_id()    OWNER TO aiws_rls_helper;
ALTER FUNCTION app.fn_session_tenant_id()   OWNER TO aiws_rls_helper;
ALTER FUNCTION app.fn_session_workspace_id() OWNER TO aiws_rls_helper;
ALTER FUNCTION app.fn_session_scope()       OWNER TO aiws_rls_helper;

-- No function is executable by PUBLIC by default; explicit EXECUTE only.
REVOKE ALL ON FUNCTION app.fn_operator_from_session() FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_assert_trusted_operator() FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_actor_is_tenant_member(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_actor_is_workspace_member(uuid, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_actor_has_tenant_role(uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_support_grant_allows(uuid, uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_user_change_password(uuid, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_analytics_usage_monthly(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_issue_support_grant(uuid, uuid, uuid, text, text, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_approve_support_grant(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_revoke_support_grant(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_issue_analytics_grant(uuid, text, text, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_revoke_analytics_grant(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_actor_establish(text, text, timestamptz, uuid, uuid, uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_actor_session_clear() FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_operator_establish(uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_session_context() FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_session_actor_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_session_tenant_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_session_workspace_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_session_scope() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION app.fn_operator_from_session()                    TO aiws_operator, aiws_grant_admin, aiws_rls_helper;
GRANT EXECUTE ON FUNCTION app.fn_assert_trusted_operator()                  TO aiws_grant_admin;
GRANT EXECUTE ON FUNCTION app.fn_actor_is_tenant_member(uuid, uuid)         TO aiws_app, aiws_operator;
GRANT EXECUTE ON FUNCTION app.fn_actor_is_workspace_member(uuid, uuid, uuid) TO aiws_app, aiws_operator;
GRANT EXECUTE ON FUNCTION app.fn_actor_has_tenant_role(uuid, uuid, text)    TO aiws_app, aiws_operator;
GRANT EXECUTE ON FUNCTION app.fn_support_grant_allows(uuid, uuid, uuid, text) TO aiws_operator;
GRANT EXECUTE ON FUNCTION app.fn_user_change_password(uuid, text, text, text) TO aiws_app;
GRANT EXECUTE ON FUNCTION app.fn_analytics_usage_monthly(uuid)              TO aiws_readonly;
-- Grant lifecycle functions are invoked from grant_admin staff logins.
GRANT EXECUTE ON FUNCTION app.fn_issue_support_grant(uuid, uuid, uuid, text, text, timestamptz) TO aiws_grant_admin;
GRANT EXECUTE ON FUNCTION app.fn_approve_support_grant(uuid) TO aiws_grant_admin;
GRANT EXECUTE ON FUNCTION app.fn_revoke_support_grant(uuid)  TO aiws_grant_admin;
GRANT EXECUTE ON FUNCTION app.fn_issue_analytics_grant(uuid, text, text, timestamptz) TO aiws_grant_admin;
GRANT EXECUTE ON FUNCTION app.fn_revoke_analytics_grant(uuid, text) TO aiws_grant_admin;
-- v1.4 (P0-ID-1): TAC — establish/clear are the ONLY way a runtime session
-- can set its context; session readers are used inside RLS policies.
GRANT EXECUTE ON FUNCTION app.fn_actor_establish(text, text, timestamptz, uuid, uuid, uuid, text, text) TO aiws_app;
GRANT EXECUTE ON FUNCTION app.fn_actor_session_clear() TO aiws_app, aiws_operator, aiws_migrator;
GRANT EXECUTE ON FUNCTION app.fn_operator_establish(uuid, uuid, text) TO aiws_operator;
GRANT EXECUTE ON FUNCTION app.fn_session_context()     TO aiws_app, aiws_operator;
GRANT EXECUTE ON FUNCTION app.fn_session_actor_id()    TO aiws_app, aiws_operator;
GRANT EXECUTE ON FUNCTION app.fn_session_tenant_id()   TO aiws_app, aiws_operator;
GRANT EXECUTE ON FUNCTION app.fn_session_workspace_id() TO aiws_app, aiws_operator;
GRANT EXECUTE ON FUNCTION app.fn_session_scope()       TO aiws_app, aiws_operator;

-- ---------------------------------------------------------------------------
-- 5. Ownership: aiws_migrator owns everything (DDL + data migrations).
-- ---------------------------------------------------------------------------
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT table_name FROM information_schema.tables WHERE table_schema='app' AND table_type='BASE TABLE'
  LOOP
    EXECUTE format('ALTER TABLE app.%I OWNER TO aiws_migrator', r.table_name);
  END LOOP;
  -- schema-owned trigger helper functions belong to the migrator
  EXECUTE 'ALTER FUNCTION app.fn_receipt_matches_operation() OWNER TO aiws_migrator';
  -- v1.4: schema-side guard triggers also belong to the migrator
  EXECUTE 'ALTER FUNCTION app.fn_guard_operation_transition()   OWNER TO aiws_migrator';
  EXECUTE 'ALTER FUNCTION app.fn_guard_committed_operation()    OWNER TO aiws_migrator';
  EXECUTE 'ALTER FUNCTION app.fn_guard_notification_recipient() OWNER TO aiws_migrator';
  EXECUTE 'ALTER FUNCTION app.fn_guard_assignee_workspace()     OWNER TO aiws_migrator';
  EXECUTE 'ALTER FUNCTION app.fn_guard_usage_user()             OWNER TO aiws_migrator';
  EXECUTE 'ALTER FUNCTION app.fn_ledger_reservation_scope()     OWNER TO aiws_migrator';
END $$;
ALTER SCHEMA app OWNER TO aiws_migrator;

-- ---------------------------------------------------------------------------
-- 6. Runtime DML grants.
-- ---------------------------------------------------------------------------
-- aiws_app: full DML baseline, then subtractive restrictions below.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA app TO aiws_app;
-- Append-only surfaces (RLS + triggers also guard):
REVOKE UPDATE, DELETE ON app.audit_events           FROM aiws_app;
REVOKE UPDATE, DELETE ON app.ai_usage_ledger        FROM aiws_app;
REVOKE UPDATE, DELETE ON app.invoice_status_history FROM aiws_app;
REVOKE UPDATE, DELETE ON app.recovery_log           FROM aiws_app;
-- Retention/anti-tamper: registrations and receipts are never deleted by the
-- runtime; operations.status transitions are conditional UPDATEs (TX-2).
REVOKE DELETE ON app.operations, app.operation_receipts FROM aiws_app;
-- v1.4 (SM-3): receipts are APPEND-ONLY — committed results are immutable
-- (a trigger in section 8 enforces this for every role, grants are defense
-- in depth).
REVOKE UPDATE, DELETE ON app.operation_receipts FROM aiws_app;
-- v1.4 (P0-ID-1): TAC storage — NO runtime role may read the signing keys,
-- write nonces or tamper with session rows. aiws_app gets SELECT-only access
-- to actor_sessions (its OWN row via the actor_sessions_self RLS policy),
-- which fn_session_context needs.
REVOKE ALL ON app.actor_context_keys, app.actor_context_nonces,
             app.actor_sessions
  FROM aiws_app, aiws_operator, aiws_grant_admin;
GRANT SELECT ON app.actor_sessions TO aiws_app, aiws_operator;
-- Control-plane data: not accessible/writable by the runtime at all.
REVOKE ALL ON app.support_grants, app.analytics_grants, app.operator_accounts FROM aiws_app;
REVOKE INSERT, UPDATE, DELETE ON app.operator_accounts FROM aiws_app;
REVOKE INSERT, UPDATE, DELETE ON app.tenants FROM aiws_app;
-- Platform-global catalogs / projections: SELECT only for the runtime.
REVOKE INSERT, UPDATE, DELETE ON app.plans, app.plan_versions,
  app.integration_catalog, app.integration_versions, app.projection_checkpoints
  FROM aiws_app;
-- users: security-sensitive columns are NOT updatable by the runtime.
REVOKE UPDATE ON app.users FROM aiws_app;
GRANT UPDATE (login, email, display_name) ON app.users TO aiws_app;
REVOKE DELETE ON app.users FROM aiws_app;
REVOKE DELETE ON app.tenant_memberships FROM aiws_app;  -- removal is a status change (S-10)

-- aiws_readonly: NO row-level access to ANY client table. Only platform
-- catalogs (not tenant data) and aggregate analytics via function.
REVOKE ALL ON ALL TABLES IN SCHEMA app FROM aiws_readonly;
GRANT SELECT ON app.plans, app.plan_versions, app.integration_catalog,
                app.integration_versions TO aiws_readonly;

-- aiws_operator: SELECT on everything (RLS scopes rows to valid grants);
-- UPDATE only on the business surface list (RLS requires read_write scope
-- and gates row scope); NO INSERT/DELETE on business tables (no policies).
GRANT SELECT ON ALL TABLES IN SCHEMA app TO aiws_operator;
GRANT UPDATE ON app.contacts, app.leads, app.tasks, app.calendar_events,
                app.documents, app.workflows, app.invoices, app.notifications,
                app.conversations, app.knowledge_sources, app.supply_requests,
                app.supply_offers TO aiws_operator;
GRANT SELECT ON app.operator_accounts TO aiws_operator;          -- self row only (policy)
REVOKE UPDATE ON app.operator_accounts FROM aiws_operator;       -- P0-5.5: no self-service
REVOKE INSERT, UPDATE, DELETE ON app.support_grants FROM aiws_operator; -- own grants are read-only
REVOKE INSERT, UPDATE, DELETE ON app.analytics_grants FROM aiws_operator;

-- ---------------------------------------------------------------------------
-- 7. RLS: enable + FORCE on every table; policies.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  r record;
BEGIN
  -- 7a. ENABLE + FORCE RLS on ALL base tables in schema app (including those
  --     without tenant_id: users, operator_accounts, plans, ...). FORCE makes
  --     table owners subject to RLS as well (migrator gets USING(true)
  --     policies below, so data migrations keep working).
  FOR r IN
    SELECT c.table_name
    FROM information_schema.tables c
    WHERE c.table_schema = 'app' AND c.table_type = 'BASE TABLE'
  LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', r.table_name);
    EXECUTE format('ALTER TABLE app.%I FORCE  ROW LEVEL SECURITY', r.table_name);
    -- migrator: full access under FORCE RLS (controlled migration context)
    EXECUTE format($f$
      DROP POLICY IF EXISTS migrator_full ON app.%I;
      CREATE POLICY migrator_full ON app.%I FOR ALL TO aiws_migrator
        USING (true) WITH CHECK (true);
    $f$, r.table_name, r.table_name);
  END LOOP;

  -- 7b. aiws_app: ONE permissive policy per workspace-scoped table.
  --     v1.4: the session context comes ONLY from the signed Trusted Actor
  --     Context (fn_session_* — backend-pid-bound, HMAC-verified, expiring).
  --     Caller-settable GUCs are NOT consulted. Tenant AND workspace are
  --     checked TOGETHER and anchored to durable membership rows; a missing
  --     or expired context resolves to NULL => no rows (fail closed).
  FOR r IN
    SELECT c.table_name
    FROM information_schema.columns c
    WHERE c.table_schema='app' AND c.column_name='workspace_id'
      AND EXISTS (SELECT 1 FROM information_schema.columns c2
                   WHERE c2.table_schema='app' AND c2.table_name=c.table_name
                     AND c2.column_name='tenant_id')
      AND c.table_name <> 'actor_sessions'  -- v1.4: TAC storage, own policy below
    GROUP BY c.table_name
  LOOP
    EXECUTE format($f$
      DROP POLICY IF EXISTS tenant_isolation_app ON app.%I;
      DROP POLICY IF EXISTS workspace_scope_app ON app.%I;
      DROP POLICY IF EXISTS tenant_workspace_app ON app.%I;
      CREATE POLICY tenant_workspace_app ON app.%I FOR ALL TO aiws_app
        USING (
          app.fn_actor_is_tenant_member(app.fn_session_actor_id(), %I.tenant_id)
          AND (
            (app.fn_session_scope() = 'tenant'
               AND app.fn_actor_has_tenant_role(
                 app.fn_session_actor_id(), %I.tenant_id, 'manager'))
            OR (%I.workspace_id = app.fn_session_workspace_id()
               AND app.fn_actor_is_workspace_member(
                 app.fn_session_actor_id(),
                 %I.workspace_id, %I.tenant_id))
          )
        )
        WITH CHECK (
          app.fn_actor_is_tenant_member(app.fn_session_actor_id(), %I.tenant_id)
          AND (
            (app.fn_session_scope() = 'tenant'
               AND app.fn_actor_has_tenant_role(
                 app.fn_session_actor_id(), %I.tenant_id, 'manager'))
            OR (%I.workspace_id = app.fn_session_workspace_id()
               AND app.fn_actor_is_workspace_member(
                 app.fn_session_actor_id(),
                 %I.workspace_id, %I.tenant_id))
          )
        );
    $f$, r.table_name, r.table_name, r.table_name, r.table_name,
         r.table_name, r.table_name, r.table_name, r.table_name,
         r.table_name, r.table_name, r.table_name, r.table_name,
         r.table_name, r.table_name);

    -- aiws_operator: READ requires an approved, valid grant covering the row's
    -- tenant AND (if present) workspace.
    EXECUTE format($f$
      DROP POLICY IF EXISTS tenant_support_operator ON app.%I;
      DROP POLICY IF EXISTS operator_grant_read ON app.%I;
      CREATE POLICY operator_grant_read ON app.%I FOR SELECT TO aiws_operator
        USING (
          app.fn_support_grant_allows(
            %I.tenant_id, %I.workspace_id,
            app.fn_operator_from_session(), 'read')
        );
    $f$, r.table_name, r.table_name, r.table_name, r.table_name, r.table_name,
         r.table_name);

    -- aiws_operator: WRITE (UPDATE) additionally requires read_write scope.
    -- No INSERT/DELETE policies exist for aiws_operator: denied by default.
    EXECUTE format($f$
      DROP POLICY IF EXISTS operator_grant_write ON app.%I;
      CREATE POLICY operator_grant_write ON app.%I FOR UPDATE TO aiws_operator
        USING (
          app.fn_support_grant_allows(
            %I.tenant_id, %I.workspace_id,
            app.fn_operator_from_session(), 'read_write')
        )
        WITH CHECK (
          app.fn_support_grant_allows(
            %I.tenant_id, %I.workspace_id,
            app.fn_operator_from_session(), 'read_write')
        );
    $f$, r.table_name, r.table_name, r.table_name, r.table_name, r.table_name,
         r.table_name, r.table_name, r.table_name);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 7c. Tenant-scoped tables WITHOUT workspace_id: individual policies.
-- ---------------------------------------------------------------------------
-- tenant_control: runtime may read the fence for its own active Tenant only.
-- No app-role write policy: lifecycle/fencing state changes remain privileged.
DROP POLICY IF EXISTS tenant_control_read ON app.tenant_control;
CREATE POLICY tenant_control_read ON app.tenant_control FOR SELECT TO aiws_app
  USING (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id));

-- tenants: read for members; no runtime writes (control plane).
DROP POLICY IF EXISTS tenant_workspace_app ON app.tenants;
DROP POLICY IF EXISTS operator_grant_read  ON app.tenants;
DROP POLICY IF EXISTS operator_grant_write ON app.tenants;
DROP POLICY IF EXISTS tenants_read ON app.tenants;
CREATE POLICY tenants_read ON app.tenants FOR SELECT TO aiws_app
  USING (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), id));
-- v1.3 (P0-5.1): the v1.2 EXISTS used `sg.tenant_id = id`, where the bare id
-- resolved to the INNER sg.id (always true) — a cross-tenant leak. v1.3 has
-- no correlated subquery at all: the row tenant comes in as a typed parameter.
DROP POLICY IF EXISTS tenants_operator_read ON app.tenants;
CREATE POLICY tenants_operator_read ON app.tenants FOR SELECT TO aiws_operator
  USING (
    app.fn_support_grant_allows(id, NULL, app.fn_operator_from_session(), 'read')
  );  -- tenants is a tenant-global surface: tenant-wide grant only

-- tenant_memberships: members read; managers insert; self accepts invite.
DROP POLICY IF EXISTS tenant_workspace_app ON app.tenant_memberships;
DROP POLICY IF EXISTS operator_grant_read  ON app.tenant_memberships;
DROP POLICY IF EXISTS operator_grant_write ON app.tenant_memberships;
DROP POLICY IF EXISTS tm_read ON app.tenant_memberships;
CREATE POLICY tm_read ON app.tenant_memberships FOR SELECT TO aiws_app
  USING (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id)
         OR user_id = app.fn_session_actor_id());
DROP POLICY IF EXISTS tm_insert ON app.tenant_memberships;
CREATE POLICY tm_insert ON app.tenant_memberships FOR INSERT TO aiws_app
  WITH CHECK (app.fn_actor_has_tenant_role(
    app.fn_session_actor_id(), tenant_id, 'manager'));
DROP POLICY IF EXISTS tm_update ON app.tenant_memberships;
CREATE POLICY tm_update ON app.tenant_memberships FOR UPDATE TO aiws_app
  USING (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id)
         OR user_id = app.fn_session_actor_id())
  WITH CHECK (
    -- the invited user may only finalize their own invite;
    -- role/tenant/user changes require a manager (also trigger-guarded)
    (user_id = app.fn_session_actor_id() AND status = 'active')
    OR app.fn_actor_has_tenant_role(
      app.fn_session_actor_id(), tenant_id, 'manager'));
-- v1.3 (P0-5.1): v1.2 `sg.tenant_id = tenant_id` resolved both sides to the
-- INNER support_grants row (always true). v1.3 passes the row tenant as a
-- typed parameter; tenant_memberships is tenant-global -> wide grant needed.
DROP POLICY IF EXISTS tm_operator_read ON app.tenant_memberships;
CREATE POLICY tm_operator_read ON app.tenant_memberships FOR SELECT TO aiws_operator
  USING (
    app.fn_support_grant_allows(tenant_id, NULL, app.fn_operator_from_session(), 'read')
  );

-- Guard: role changes / identity moves in memberships require manager context.
CREATE OR REPLACE FUNCTION app.fn_guard_membership_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_temp
AS $$
BEGIN
  IF (NEW.role <> OLD.role)
     OR (NEW.tenant_id IS DISTINCT FROM OLD.tenant_id)
     OR (NEW.user_id IS DISTINCT FROM OLD.user_id) THEN
    IF NOT app.fn_actor_has_tenant_role(
         app.fn_session_actor_id(), OLD.tenant_id, 'manager') THEN
      RAISE EXCEPTION 'membership role/identity change requires tenant manager context'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION app.fn_guard_membership_update() OWNER TO aiws_migrator;
DROP TRIGGER IF EXISTS tenant_memberships_guard ON app.tenant_memberships;
CREATE TRIGGER tenant_memberships_guard
  BEFORE UPDATE ON app.tenant_memberships
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_membership_update();

-- subscriptions (tenant-scoped, no workspace): members read; managers write.
DROP POLICY IF EXISTS tenant_workspace_app ON app.subscriptions;
DROP POLICY IF EXISTS operator_grant_read  ON app.subscriptions;
DROP POLICY IF EXISTS operator_grant_write ON app.subscriptions;
DROP POLICY IF EXISTS subs_read ON app.subscriptions;
CREATE POLICY subs_read ON app.subscriptions FOR SELECT TO aiws_app
  USING (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id));
DROP POLICY IF EXISTS subs_write ON app.subscriptions;
CREATE POLICY subs_write ON app.subscriptions FOR INSERT TO aiws_app
  WITH CHECK (app.fn_actor_has_tenant_role(
    app.fn_session_actor_id(), tenant_id, 'manager'));
DROP POLICY IF EXISTS subs_update ON app.subscriptions;
CREATE POLICY subs_update ON app.subscriptions FOR UPDATE TO aiws_app
  USING (app.fn_actor_has_tenant_role(
    app.fn_session_actor_id(), tenant_id, 'manager'))
  WITH CHECK (app.fn_actor_has_tenant_role(
    app.fn_session_actor_id(), tenant_id, 'manager'));
-- v1.3 (P0-5.1): v1.2 `sg.tenant_id = tenant_id` resolved both sides to the
-- INNER support_grants row (always true). Fixed like tm_operator_read.
DROP POLICY IF EXISTS subs_operator_read ON app.subscriptions;
CREATE POLICY subs_operator_read ON app.subscriptions FOR SELECT TO aiws_operator
  USING (
    app.fn_support_grant_allows(tenant_id, NULL, app.fn_operator_from_session(), 'read')
  );

-- ---------------------------------------------------------------------------
-- 7d. users: self-read / comember-read / self-write are SEPARATE policies.
--     Security-sensitive columns are protected by column grants (no UPDATE
--     grant on pass_hash/pass_salt/status/totp_enabled for aiws_app);
--     password change goes through app.fn_user_change_password (old-hash
--     proof). The caller must itself be a member of the context tenant, so a
--     spoofed app.tenant_id reveals nothing.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS users_self_and_comembers ON app.users;
DROP POLICY IF EXISTS users_support_operator ON app.users;
DROP POLICY IF EXISTS users_read ON app.users;
CREATE POLICY users_read ON app.users FOR SELECT TO aiws_app
  USING (
    id = app.fn_session_actor_id()
    OR (
      app.fn_actor_is_tenant_member(
        app.fn_session_actor_id(), app.fn_session_tenant_id())
      AND app.fn_actor_is_tenant_member(
        id, app.fn_session_tenant_id())
    )
  );
-- Self-signup inserts own row; a tenant manager may provision an invited
-- user row (S-09: invite creates users + tenant_memberships in one TX-2).
DROP POLICY IF EXISTS users_insert ON app.users;
CREATE POLICY users_insert ON app.users FOR INSERT TO aiws_app
  WITH CHECK (
    id = app.fn_session_actor_id()
    OR (
      app.fn_actor_is_tenant_member(
        app.fn_session_actor_id(), app.fn_session_tenant_id())
      AND app.fn_actor_has_tenant_role(
        app.fn_session_actor_id(), app.fn_session_tenant_id(), 'manager')
    )
  );
DROP POLICY IF EXISTS users_update ON app.users;
CREATE POLICY users_update ON app.users FOR UPDATE TO aiws_app
  USING (id = app.fn_session_actor_id())
  WITH CHECK (id = app.fn_session_actor_id());
-- v1.3 (P0-5.1/5.3): operator identity is the TRUSTED session binding. v1.4:
-- the claimed tenant comes from the signed session context (not a GUC), and
-- the grant row must exist for that tenant (durable anchor).
DROP POLICY IF EXISTS users_operator_read ON app.users;
CREATE POLICY users_operator_read ON app.users FOR SELECT TO aiws_operator
  USING (
    app.fn_support_grant_allows(
      app.fn_session_tenant_id(), NULL, app.fn_operator_from_session(), 'read')
    AND app.fn_actor_is_tenant_member(
      id, app.fn_session_tenant_id())
  );

-- ---------------------------------------------------------------------------
-- 7e. operator_accounts: operator sees ONLY its own account row, matched by
--     the TRUSTED session binding (P0-5.3). There is no UPDATE policy: the
--     runtime operator cannot modify ANY operator account (incl. own) —
--     account/bindings are migrator/admin-managed (P0-5.5).
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS operator_self ON app.operator_accounts;
DROP POLICY IF EXISTS operator_self_read ON app.operator_accounts;
CREATE POLICY operator_self_read ON app.operator_accounts FOR SELECT TO aiws_operator
  USING (id = app.fn_operator_from_session());

-- ---------------------------------------------------------------------------
-- 7f. support_grants: operators see their own grant rows (read-only DML is
--     revoked); NOBODY changes grants via plain DML except aiws_migrator
--     (policy) and the SECURITY DEFINER lifecycle functions. An operator can
--     neither create, extend, renew, approve nor revoke its own grants.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS support_grants_own ON app.support_grants;
DROP POLICY IF EXISTS tenant_support_operator ON app.support_grants;
DROP POLICY IF EXISTS tenant_isolation_app ON app.support_grants;
DROP POLICY IF EXISTS tenants_operator_read ON app.support_grants;
DROP POLICY IF EXISTS support_grants_own_read ON app.support_grants;
CREATE POLICY support_grants_own_read ON app.support_grants FOR SELECT TO aiws_operator
  USING (operator_id = app.fn_operator_from_session());

-- analytics_grants: no operator/app policies (managed exclusively through
-- the SECURITY DEFINER lifecycle functions); migrator policy from 7a.

-- v1.4 (P0-ID-1): actor_sessions — each session may read ONLY its own
-- context row (row-scoped by backend pid). The generic 7b loop is excluded
-- for this table (its tenant_id/workspace_id are CONTEXT data, not ownership
-- data; applying tenant_workspace_app here would create a policy/function
-- recursion). No INSERT/UPDATE/DELETE policies: sessions are written
-- exclusively by fn_actor_establish / fn_actor_session_clear (SECURITY
-- DEFINER, aiws_rls_helper). Keys and nonces have NO policies at all:
-- runtime roles see nothing (deny by default under FORCE RLS).
DROP POLICY IF EXISTS tenant_workspace_app ON app.actor_sessions;
DROP POLICY IF EXISTS tenant_isolation_app ON app.actor_sessions;
DROP POLICY IF EXISTS workspace_scope_app  ON app.actor_sessions;
DROP POLICY IF EXISTS operator_grant_read  ON app.actor_sessions;
DROP POLICY IF EXISTS operator_grant_write ON app.actor_sessions;
DROP POLICY IF EXISTS actor_sessions_self ON app.actor_sessions;
CREATE POLICY actor_sessions_self ON app.actor_sessions
  FOR SELECT TO aiws_app, aiws_operator
  USING (backend_pid = pg_backend_pid());

-- ---------------------------------------------------------------------------
-- 7g. aiws_readonly: NO policies at all (and no grants on client tables).
--     Analytics access is only via app.fn_analytics_usage_monthly(), gated by
--     a durable analytics_grants row for the DB login (session_user).
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 8. Append-only enforcement triggers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app.fn_reject_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'append-only table %.%: % is forbidden', TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_OP;
END;
$$;
ALTER FUNCTION app.fn_reject_mutation() OWNER TO aiws_migrator;

DROP TRIGGER IF EXISTS audit_events_append_only ON app.audit_events;
CREATE TRIGGER audit_events_append_only
  BEFORE UPDATE OR DELETE ON app.audit_events
  FOR EACH ROW EXECUTE FUNCTION app.fn_reject_mutation();

DROP TRIGGER IF EXISTS ai_usage_ledger_append_only ON app.ai_usage_ledger;
CREATE TRIGGER ai_usage_ledger_append_only
  BEFORE UPDATE OR DELETE ON app.ai_usage_ledger
  FOR EACH ROW EXECUTE FUNCTION app.fn_reject_mutation();

DROP TRIGGER IF EXISTS invoice_status_history_append_only ON app.invoice_status_history;
CREATE TRIGGER invoice_status_history_append_only
  BEFORE UPDATE OR DELETE ON app.invoice_status_history
  FOR EACH ROW EXECUTE FUNCTION app.fn_reject_mutation();

-- v1.4 (SM-3): committed receipts are immutable for EVERY role, including the
-- table owner (append-only by trigger, not only by grants).
DROP TRIGGER IF EXISTS operation_receipts_append_only ON app.operation_receipts;
CREATE TRIGGER operation_receipts_append_only
  BEFORE UPDATE OR DELETE ON app.operation_receipts
  FOR EACH ROW EXECUTE FUNCTION app.fn_reject_mutation();

-- ---------------------------------------------------------------------------
-- 9. Final PUBLIC hygiene: no implicit EXECUTE/privileges leak to PUBLIC.
-- ---------------------------------------------------------------------------
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC;
