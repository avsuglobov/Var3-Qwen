-- OFQ-1 fixed SECURITY DEFINER execution routine (Model B).
--
-- Install only after W-1 migrations and ofq1_corrective_journal_bootstrap.sql,
-- as the separately controlled DBA superuser. This file installs a single
-- allowlisted operation. It does NOT grant EXECUTE to ofq1_runner: that grant
-- is deliberately withheld until an independent approval/audit/hold boundary
-- has been selected, integrated and reviewed.
--
-- The function runs DDL and journal insertion in the caller's transaction.
-- A client disconnect/unknown COMMIT outcome MUST be reconciled externally;
-- callers must not blindly retry. No arbitrary SQL is accepted.

BEGIN;

DO $routine_preflight$
DECLARE
    v_owner text;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_roles
        WHERE rolname = session_user AND rolsuper
    ) THEN
        RAISE EXCEPTION 'OFQ1 routine installation requires separately controlled DBA superuser identity';
    END IF;

    SELECT pg_catalog.pg_get_userbyid(n.nspowner)
    INTO v_owner
    FROM pg_catalog.pg_namespace n
    WHERE n.nspname = 'ops';

    IF v_owner IS DISTINCT FROM 'aiws_migrator' THEN
        RAISE EXCEPTION 'ops schema must be owned by aiws_migrator; observed %', v_owner;
    END IF;

    SELECT pg_catalog.pg_get_userbyid(c.relowner)
    INTO v_owner
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'ops' AND c.relname = 'corrective_wave_journal';

    IF v_owner IS DISTINCT FROM 'aiws_migrator' THEN
        RAISE EXCEPTION 'corrective journal must be owned by aiws_migrator; observed %', v_owner;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_roles
        WHERE rolname = 'aiws_migrator' AND NOT rolcanlogin AND NOT rolsuper
    ) THEN
        RAISE EXCEPTION 'W-1 aiws_migrator NOLOGIN owner is missing or unsafe';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_roles
        WHERE rolname = 'ofq1_runner' AND rolcanlogin AND NOT rolinherit
          AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole
          AND NOT rolreplication AND NOT rolbypassrls
    ) THEN
        RAISE EXCEPTION 'ofq1_runner is missing or unsafe';
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_catalog.pg_auth_members am
        JOIN pg_catalog.pg_roles r ON r.oid = am.member
        WHERE r.rolname = 'ofq1_runner'
    ) OR EXISTS (
        SELECT 1 FROM pg_catalog.pg_auth_members am
        JOIN pg_catalog.pg_roles r ON r.oid = am.roleid
        WHERE r.rolname = 'ofq1_runner'
    ) THEN
        RAISE EXCEPTION 'ofq1_runner must remain outside all role memberships';
    END IF;

    IF pg_catalog.to_regprocedure(
        'ops.apply_ofq1_corrective_wave(text,uuid,text)'
    ) IS NOT NULL THEN
        RAISE EXCEPTION 'OFQ-1 routine already exists; refusing to adopt or replace it';
    END IF;
END
$routine_preflight$;

CREATE FUNCTION ops.apply_ofq1_corrective_wave(
    p_target_identity text,
    p_correlation_id uuid,
    p_evidence_ref text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
    v_db text;
    v_version integer;
    v_owner text;
    v_active_count bigint;
    v_index_exists boolean;
    v_index_valid boolean;
    v_index_unique boolean;
    v_index_ready boolean;
    v_index_live boolean;
    v_index_nkeys smallint;
    v_index_nattrs smallint;
    v_index_key_name text;
    v_index_predicate text;
    v_index_access_method text;
    v_index_opclass text;
    v_prior record;
    v_prior_found boolean;
    v_started timestamptz;
    v_expected_checksum constant text := '7bc86359f1ec96f3dbafa314bde5ea5c09dd43face8d81f4746cfaf911160f61';
    v_routine_owner text;
    v_routine_security_definer boolean;
    v_routine_config text[];
BEGIN
    -- Model B identity: the authenticated login remains visible as
    -- session_user while current_user is the SECURITY DEFINER owner.
    IF session_user <> 'ofq1_runner' OR current_user <> 'aiws_migrator' THEN
        RAISE EXCEPTION 'OFQ-1 routine requires session_user=ofq1_runner and current_user=aiws_migrator'
            USING ERRCODE = '42501';
    END IF;

    -- Revalidate the runner's complete role boundary on every invocation.
    -- Bootstrap-time checks alone cannot detect privilege drift after install.
    IF NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_roles
        WHERE rolname = session_user AND rolcanlogin AND NOT rolinherit
          AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole
          AND NOT rolreplication AND NOT rolbypassrls
    ) OR EXISTS (
        SELECT 1 FROM pg_catalog.pg_auth_members am
        JOIN pg_catalog.pg_roles r ON r.oid = am.member
        WHERE r.rolname = session_user
    ) OR EXISTS (
        SELECT 1 FROM pg_catalog.pg_auth_members am
        JOIN pg_catalog.pg_roles r ON r.oid = am.roleid
        WHERE r.rolname = session_user
    ) THEN
        RAISE EXCEPTION 'OFQ-1 runner role attributes or membership drift detected'
            USING ERRCODE = '42501';
    END IF;

    -- Revalidate this function's own ACL and security attributes on every call.
    -- Installation-time REVOKE is not sufficient: later GRANT/ALTER drift must
    -- fail closed before the privileged body performs any read or mutation.
    SELECT pg_catalog.pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig
    INTO v_routine_owner, v_routine_security_definer, v_routine_config
    FROM pg_catalog.pg_proc p
    WHERE p.oid = pg_catalog.to_regprocedure(
        'ops.apply_ofq1_corrective_wave(text,uuid,text)'
    );

    IF v_routine_owner IS DISTINCT FROM 'aiws_migrator'
       OR v_routine_security_definer IS DISTINCT FROM TRUE
       OR NOT ('search_path=pg_catalog' = ANY(coalesce(v_routine_config, ARRAY[]::text[])))
       OR EXISTS (
           SELECT 1
           FROM pg_catalog.pg_proc p
           CROSS JOIN LATERAL pg_catalog.aclexplode(
               coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))
           ) acl
           WHERE p.oid = pg_catalog.to_regprocedure(
               'ops.apply_ofq1_corrective_wave(text,uuid,text)'
           )
             AND (acl.grantee NOT IN (
                      p.proowner,
                      (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'ofq1_runner')
                  )
                  OR acl.privilege_type <> 'EXECUTE'
                  OR acl.is_grantable)
       ) THEN
        RAISE EXCEPTION 'OFQ-1 routine owner/ACL/SECURITY DEFINER/search_path drift detected'
            USING ERRCODE = '42501';
    END IF;

    IF p_target_identity IS NULL
       OR p_target_identity !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
       OR p_correlation_id IS NULL
       OR p_evidence_ref IS NULL
       OR length(p_evidence_ref) < 1 OR length(p_evidence_ref) > 512 THEN
        RAISE EXCEPTION 'invalid OFQ-1 operation identity/evidence parameters'
            USING ERRCODE = '22023';
    END IF;

    v_db := pg_catalog.current_database();
    v_version := pg_catalog.current_setting('server_version_num')::integer;
    IF v_version / 10000 NOT IN (16, 17) THEN
        RAISE EXCEPTION 'OFQ-1 routine supports PostgreSQL 16/17 only';
    END IF;

    SELECT pg_catalog.pg_get_userbyid(c.relowner)
    INTO v_owner
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'app' AND c.relname = 'actor_context_keys'
      AND c.relkind IN ('r','p');

    IF v_owner IS DISTINCT FROM 'aiws_migrator' THEN
        RAISE EXCEPTION 'app.actor_context_keys owner must remain aiws_migrator';
    END IF;

    -- Column grants are independent of relacl and can expose a blind spot
    -- when only table-level ACLs are inspected.
    IF EXISTS (
        SELECT 1
        FROM pg_catalog.pg_attribute a
        JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
        JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        CROSS JOIN LATERAL pg_catalog.aclexplode(a.attacl) acl
        WHERE n.nspname = 'app' AND c.relname = 'actor_context_keys'
          AND a.attnum > 0 AND NOT a.attisdropped
          AND acl.grantee <> c.relowner
    ) THEN
        RAISE EXCEPTION 'app.actor_context_keys has unexpected column-level ACL entries'
            USING ERRCODE = '42501';
    END IF;

    -- Revalidate relation-level ACLs on every invocation as well. A grant
    -- added after bootstrap must not silently give the runner direct table
    -- access even though the SECURITY DEFINER routine itself is still safe.
    IF EXISTS (
        SELECT 1
        FROM pg_catalog.pg_class c
        JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        CROSS JOIN LATERAL pg_catalog.aclexplode(
            coalesce(c.relacl, pg_catalog.acldefault('r', c.relowner))
        ) acl
        WHERE n.nspname = 'app' AND c.relname = 'actor_context_keys'
          AND c.relkind IN ('r','p')
          AND acl.grantee <> c.relowner
    ) THEN
        RAISE EXCEPTION 'app.actor_context_keys has unexpected table-level ACL entries'
            USING ERRCODE = '42501';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_catalog.pg_class c
        JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        CROSS JOIN LATERAL pg_catalog.aclexplode(
            coalesce(c.relacl, pg_catalog.acldefault('r', c.relowner))
        ) acl
        WHERE n.nspname = 'ops' AND c.relname = 'corrective_wave_journal'
          AND c.relkind = 'r'
          AND acl.grantee <> c.relowner
    ) THEN
        RAISE EXCEPTION 'corrective journal has unexpected table-level ACL entries'
            USING ERRCODE = '42501';
    END IF;

    -- The runner may use the fixed routine's schema but must not create
    -- objects there; PUBLIC and all other non-owner grants are forbidden.
    IF NOT pg_catalog.has_schema_privilege('ofq1_runner', 'ops', 'USAGE')
       OR pg_catalog.has_schema_privilege('ofq1_runner', 'ops', 'CREATE')
       OR EXISTS (
           SELECT 1
           FROM pg_catalog.pg_namespace n
           CROSS JOIN LATERAL pg_catalog.aclexplode(
               coalesce(n.nspacl, pg_catalog.acldefault('n', n.nspowner))
           ) acl
           WHERE n.nspname = 'ops'
             AND acl.grantee <> n.nspowner
             AND NOT (
                 acl.grantee = (
                     SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'ofq1_runner'
                 )
                 AND acl.privilege_type = 'USAGE'
             )
       ) THEN
        RAISE EXCEPTION 'ops schema ACL drift detected'
            USING ERRCODE = '42501';
    END IF;

    SELECT pg_catalog.pg_get_userbyid(n.nspowner)
    INTO v_owner
    FROM pg_catalog.pg_namespace n WHERE n.nspname = 'ops';
    IF v_owner IS DISTINCT FROM 'aiws_migrator' THEN
        RAISE EXCEPTION 'ops schema owner drift detected';
    END IF;

    SELECT pg_catalog.pg_get_userbyid(c.relowner)
    INTO v_owner
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'ops' AND c.relname = 'corrective_wave_journal'
      AND c.relkind = 'r';
    IF v_owner IS DISTINCT FROM 'aiws_migrator' THEN
        RAISE EXCEPTION 'corrective journal owner/object drift detected';
    END IF;

    PERFORM pg_catalog.set_config('lock_timeout', '5000ms', true);
    LOCK TABLE app.actor_context_keys IN SHARE ROW EXCLUSIVE MODE;

    SELECT count(*) INTO v_active_count
    FROM app.actor_context_keys
    WHERE enabled IS TRUE AND retired_at IS NULL;
    IF v_active_count > 1 THEN
        RAISE EXCEPTION 'duplicate active TAC keys detected; refusing corrective DDL';
    END IF;

    SELECT
        count(*) > 0,
        coalesce(bool_and(i.indisvalid), false),
        coalesce(bool_and(i.indisunique), false),
        coalesce(bool_and(i.indisready), false),
        coalesce(bool_and(i.indislive), false),
        coalesce(min(i.indnkeyatts), 0),
        coalesce(min(i.indnatts), 0),
        coalesce(min(a.attname), ''),
        coalesce(min(pg_catalog.regexp_replace(
            pg_catalog.lower(pg_catalog.pg_get_expr(i.indpred, i.indrelid)),
            '[[:space:]()"]', '', 'g'
        )), ''),
        coalesce(min(am.amname::text), ''),
        coalesce(min(opc.opcname::text), '')
    INTO v_index_exists, v_index_valid, v_index_unique, v_index_ready,
         v_index_live, v_index_nkeys, v_index_nattrs, v_index_key_name,
         v_index_predicate, v_index_access_method, v_index_opclass
    FROM pg_catalog.pg_index i
    JOIN pg_catalog.pg_class idx ON idx.oid = i.indexrelid
    JOIN pg_catalog.pg_class tbl ON tbl.oid = i.indrelid
    JOIN pg_catalog.pg_namespace ns ON ns.oid = tbl.relnamespace
    LEFT JOIN pg_catalog.pg_attribute a
      ON a.attrelid = tbl.oid AND a.attnum = i.indkey[0]
    JOIN pg_catalog.pg_am am ON am.oid = idx.relam
    JOIN pg_catalog.pg_opclass opc ON opc.oid = i.indclass[0]
    WHERE ns.nspname = 'app' AND tbl.relname = 'actor_context_keys'
      AND idx.relname = 'uq_actor_context_keys_single_active';

    IF v_index_exists AND NOT (
        v_index_valid AND v_index_unique AND v_index_ready AND v_index_live
        AND v_index_nkeys = 1 AND v_index_nattrs = 1
        AND v_index_key_name = 'enabled'
        AND v_index_predicate = 'enabledandretired_atisnull'
        AND v_index_access_method IS NOT DISTINCT FROM 'btree'
        AND v_index_opclass IS NOT DISTINCT FROM 'bool_ops'
    ) THEN
        RAISE EXCEPTION 'same-name TAC index has an unexpected or unsafe definition';
    END IF;

    SELECT checksum_algorithm, checksum, outcome
    INTO v_prior
    FROM ops.corrective_wave_journal
    WHERE target_identity = p_target_identity
      AND operation_id = 'OFQ1_TAC_SINGLE_ACTIVE_KEY'
      AND operation_version = '1';
    v_prior_found := FOUND;

    IF v_index_exists THEN
        IF NOT v_prior_found
           OR v_prior.checksum_algorithm IS DISTINCT FROM 'sha256'
           OR v_prior.checksum IS DISTINCT FROM v_expected_checksum
           OR v_prior.outcome IS DISTINCT FROM 'SUCCEEDED' THEN
            RAISE EXCEPTION 'index exists without matching journal evidence; manual reconciliation required';
        END IF;
        RETURN pg_catalog.jsonb_build_object(
            'status', 'ALREADY_APPLIED',
            'target', p_target_identity,
            'database', v_db,
            'operation', 'OFQ1_TAC_SINGLE_ACTIVE_KEY',
            'active_key_count', v_active_count,
            'checksum', v_expected_checksum
        );
    END IF;

    IF v_prior_found THEN
        RAISE EXCEPTION 'journal/index state disagreement; manual reconciliation required';
    END IF;

    v_started := pg_catalog.clock_timestamp();

    EXECUTE 'CREATE UNIQUE INDEX uq_actor_context_keys_single_active '
         || 'ON app.actor_context_keys (enabled) '
         || 'WHERE enabled AND retired_at IS NULL';

    INSERT INTO ops.corrective_wave_journal (
        target_identity, operation_id, operation_version,
        checksum_algorithm, checksum, outcome, started_at, completed_at,
        session_user_name, current_user_name, runner_version,
        evidence_ref, correlation_id
    ) VALUES (
        p_target_identity, 'OFQ1_TAC_SINGLE_ACTIVE_KEY', '1',
        'sha256', v_expected_checksum, 'SUCCEEDED', v_started,
        pg_catalog.clock_timestamp(), session_user, current_user,
        '0.2.0', p_evidence_ref, p_correlation_id::text
    );

    RETURN pg_catalog.jsonb_build_object(
        'status', 'APPLIED',
        'target', p_target_identity,
        'database', v_db,
        'operation', 'OFQ1_TAC_SINGLE_ACTIVE_KEY',
        'active_key_count', v_active_count,
        'postgres_major', v_version / 10000,
        'checksum', v_expected_checksum,
        'correlation_id', p_correlation_id
    );
END
$function$;

ALTER FUNCTION ops.apply_ofq1_corrective_wave(text,uuid,text)
    OWNER TO aiws_migrator;

REVOKE ALL ON FUNCTION ops.apply_ofq1_corrective_wave(text,uuid,text)
    FROM PUBLIC, ofq1_runner;

DO $routine_verify$
DECLARE
    v_owner text;
    v_security_definer boolean;
    v_search_path text[];
BEGIN
    SELECT pg_catalog.pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig
    INTO v_owner, v_security_definer, v_search_path
    FROM pg_catalog.pg_proc p
    WHERE p.oid = pg_catalog.to_regprocedure(
        'ops.apply_ofq1_corrective_wave(text,uuid,text)'
    );

    IF v_owner IS DISTINCT FROM 'aiws_migrator'
       OR NOT v_security_definer
       OR NOT ('search_path=pg_catalog' = ANY(v_search_path)) THEN
        RAISE EXCEPTION 'OFQ-1 routine owner/SECURITY DEFINER/search_path verification failed';
    END IF;

    IF pg_catalog.has_function_privilege(
        'ofq1_runner',
        'ops.apply_ofq1_corrective_wave(text,uuid,text)',
        'EXECUTE'
    ) THEN
        RAISE EXCEPTION 'runner EXECUTE must remain withheld until external gates are accepted';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_catalog.aclexplode(
            coalesce(
                (SELECT proacl FROM pg_catalog.pg_proc
                 WHERE oid = pg_catalog.to_regprocedure(
                    'ops.apply_ofq1_corrective_wave(text,uuid,text)'
                 )),
                pg_catalog.acldefault('f', (
                    SELECT proowner FROM pg_catalog.pg_proc
                    WHERE oid = pg_catalog.to_regprocedure(
                        'ops.apply_ofq1_corrective_wave(text,uuid,text)'
                    )
                ))
            )
        ) acl
        WHERE acl.grantee = 0 AND acl.privilege_type = 'EXECUTE'
    ) THEN
        RAISE EXCEPTION 'PUBLIC must not execute OFQ-1 routine';
    END IF;
END
$routine_verify$;

COMMIT;
