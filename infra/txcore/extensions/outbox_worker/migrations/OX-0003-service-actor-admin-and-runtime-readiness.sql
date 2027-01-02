-- OX-0003: narrow administrative API and fail-closed worker readiness.
-- The registry remains inaccessible to application/runtime roles. Only a
-- separately provisioned login that is a member of aiws_service_actor_admin
-- may invoke the audited SECURITY DEFINER registration/revocation API.

CREATE ROLE aiws_service_actor_admin
  NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;

GRANT INSERT ON app.outbox_service_actors TO aiws_rls_helper;
GRANT USAGE ON SCHEMA app TO aiws_service_actor_admin;
GRANT USAGE ON SCHEMA txcore_extension TO aiws_rls_helper;
GRANT SELECT ON txcore_extension.schema_migrations TO aiws_rls_helper;

-- A service identity is bound to exactly one Tenant for its entire lifetime.
CREATE UNIQUE INDEX outbox_service_actors_actor_id_unique
  ON app.outbox_service_actors(actor_id);

CREATE OR REPLACE FUNCTION app.fn_register_outbox_service_actor(
  p_tenant uuid, p_actor uuid, p_created_by text
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, txcore_extension, pg_temp
AS $ox3_register$
DECLARE
  v_tenant uuid;
  v_status text;
BEGIN
  IF NOT pg_has_role(session_user, 'aiws_service_actor_admin', 'member') THEN
    RAISE EXCEPTION 'service actor administrative principal required' USING ERRCODE = '42501';
  END IF;
  IF p_tenant IS NULL OR p_actor IS NULL OR p_created_by IS NULL
     OR length(btrim(p_created_by)) NOT BETWEEN 1 AND 128
     OR length(session_user || ':' || btrim(p_created_by)) > 128 THEN
    RAISE EXCEPTION 'invalid service actor registration parameters' USING ERRCODE = '22023';
  END IF;

  PERFORM app.fn_lock_outbox_service_actor_identity(p_actor);
  SELECT tenant_id,status INTO v_tenant,v_status
    FROM app.outbox_service_actors WHERE actor_id=p_actor;
  IF FOUND THEN
    IF v_tenant=p_tenant AND v_status='active' THEN
      RETURN false;
    END IF;
    RAISE EXCEPTION 'service actor identity is permanently bound to another or revoked Tenant registration'
      USING ERRCODE = '23505';
  END IF;

  INSERT INTO app.outbox_service_actors(tenant_id,actor_id,created_by)
  VALUES (p_tenant,p_actor,session_user || ':' || btrim(p_created_by));
  RETURN true;
END;
$ox3_register$;
ALTER FUNCTION app.fn_register_outbox_service_actor(uuid,uuid,text) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_register_outbox_service_actor(uuid,uuid,text)
  FROM PUBLIC, aiws_app, aiws_operator, aiws_readonly, aiws_grant_admin,
       aiws_migrator, aiws_rls_helper;
GRANT EXECUTE ON FUNCTION app.fn_register_outbox_service_actor(uuid,uuid,text)
  TO aiws_service_actor_admin;

CREATE OR REPLACE FUNCTION app.fn_revoke_outbox_service_actor(
  p_tenant uuid, p_actor uuid, p_revoked_by text
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, txcore_extension, pg_temp
AS $$
BEGIN
  IF NOT pg_has_role(session_user, 'aiws_service_actor_admin', 'member') THEN
    RAISE EXCEPTION 'service actor administrative principal required' USING ERRCODE = '42501';
  END IF;
  IF p_tenant IS NULL OR p_actor IS NULL OR p_revoked_by IS NULL
     OR length(btrim(p_revoked_by)) NOT BETWEEN 1 AND 128
     OR length(session_user || ':' || btrim(p_revoked_by)) > 128 THEN
    RAISE EXCEPTION 'invalid service actor revocation parameters' USING ERRCODE = '22023';
  END IF;
  UPDATE app.outbox_service_actors
     SET status='revoked',
         revoked_at=GREATEST(clock_timestamp(),created_at),
         revoked_by=session_user || ':' || btrim(p_revoked_by)
   WHERE tenant_id=p_tenant AND actor_id=p_actor AND status='active';
  RETURN FOUND;
END;
$$;
ALTER FUNCTION app.fn_revoke_outbox_service_actor(uuid,uuid,text) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_revoke_outbox_service_actor(uuid,uuid,text)
  FROM PUBLIC, aiws_app, aiws_operator, aiws_readonly, aiws_grant_admin,
       aiws_migrator, aiws_rls_helper;
GRANT EXECUTE ON FUNCTION app.fn_revoke_outbox_service_actor(uuid,uuid,text)
  TO aiws_service_actor_admin;

-- Keep the private migration journal behind its owner. The runtime-facing
-- readiness function delegates this exact-manifest comparison to this narrow
-- helper; neither aiws_app nor aiws_rls_helper receives journal/schema access.
CREATE OR REPLACE FUNCTION app.fn_outbox_journal_manifest_matches(p_manifest jsonb)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = app, txcore_extension, pg_temp
AS $ox3_journal$
  SELECT count(*) = 3
     AND bool_and(j.name = CASE j.id
       WHEN 'OX-0001' THEN 'service-actor-outbox-rls'
       WHEN 'OX-0002' THEN 'service-actor-membership-race-serialization'
       WHEN 'OX-0003' THEN 'service-actor-admin-and-runtime-readiness'
       ELSE '' END)
     AND bool_and(j.checksum = (p_manifest->>j.id)::char(64))
     AND (SELECT count(*) = 3 FROM txcore_extension.schema_migrations)
    FROM txcore_extension.schema_migrations j
   WHERE j.id IN ('OX-0001','OX-0002','OX-0003');
$ox3_journal$;
ALTER FUNCTION app.fn_outbox_journal_manifest_matches(jsonb) OWNER TO aiws_migrator;
REVOKE ALL ON FUNCTION app.fn_outbox_journal_manifest_matches(jsonb)
  FROM PUBLIC, aiws_app, aiws_operator, aiws_readonly, aiws_grant_admin,
       aiws_rls_helper;
GRANT EXECUTE ON FUNCTION app.fn_outbox_journal_manifest_matches(jsonb)
  TO aiws_rls_helper;

-- Called only after fn_actor_establish() on the same connection. The supplied
-- manifest is compiled into the worker and compared against the private OX
-- journal by the existing helper role. The app role receives only this boolean
-- result, never journal/table access or registry access.
CREATE OR REPLACE FUNCTION app.fn_outbox_worker_readiness(
  p_tenant uuid, p_actor uuid, p_manifest jsonb
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, txcore_extension, pg_temp
AS $$
DECLARE
  v_manifest jsonb := jsonb_build_object(
    'OX-0001', p_manifest->>'OX-0001',
    'OX-0002', p_manifest->>'OX-0002',
    'OX-0003', p_manifest->>'OX-0003'
  );
  v_journal_ok boolean;
  v_functions_ok boolean;
BEGIN
  IF p_tenant IS NULL OR p_actor IS NULL OR jsonb_typeof(p_manifest) <> 'object'
     OR NOT (p_manifest ?& ARRAY['OX-0001','OX-0002','OX-0003'])
     OR (SELECT count(*) FROM jsonb_object_keys(p_manifest)) <> 3
     OR EXISTS (
       SELECT 1 FROM jsonb_each_text(v_manifest) e
        WHERE e.value !~ '^[0-9a-f]{64}$'
     ) THEN
    RETURN false;
  END IF;

  v_journal_ok := app.fn_outbox_journal_manifest_matches(v_manifest);

  SELECT count(*) = 4
     AND bool_and(pg_get_userbyid(p.proowner) = 'aiws_rls_helper')
     AND bool_and(has_function_privilege(session_user,p.oid,'EXECUTE'))
    INTO v_functions_ok
    FROM pg_proc p
   WHERE p.oid = ANY(ARRAY[
     to_regprocedure('app.fn_outbox_claim(uuid,text,integer,integer)')::oid,
     to_regprocedure('app.fn_outbox_authorize_delivery(uuid,uuid,uuid)')::oid,
     to_regprocedure('app.fn_outbox_ack(uuid,uuid,uuid)')::oid,
     to_regprocedure('app.fn_outbox_fail(uuid,uuid,uuid,text)')::oid
   ]);

  RETURN
    v_journal_ok IS TRUE
    AND v_functions_ok IS TRUE
    AND EXISTS (
      SELECT 1 FROM pg_roles r
       WHERE r.rolname=session_user AND r.rolcanlogin
         AND NOT r.rolsuper AND NOT r.rolbypassrls
    )
    AND pg_has_role(session_user,'aiws_app','member')
    AND NOT pg_has_role(session_user,'aiws_migrator','member')
    AND NOT has_table_privilege(session_user,'app.outbox_service_actors','SELECT')
    AND NOT has_table_privilege(session_user,'app.outbox_service_actors','INSERT')
    AND NOT has_table_privilege(session_user,'app.outbox_service_actors','UPDATE')
    AND NOT has_table_privilege(session_user,'app.outbox_service_actors','DELETE')
    AND EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname='aiws_app'
      AND NOT r.rolsuper AND NOT r.rolbypassrls AND NOT r.rolcanlogin)
    AND app.fn_session_actor_id() = p_actor
    AND app.fn_session_scope() = 'tenant'
    AND app.fn_session_workspace_id() IS NULL
    AND app.fn_outbox_service_actor_allows(p_tenant)
    AND EXISTS (
      SELECT 1 FROM app.outbox_service_actors a
      JOIN app.users u ON u.id=a.actor_id AND u.status='active'
      JOIN app.tenants t ON t.id=a.tenant_id AND t.status='active'
      JOIN app.tenant_control tc ON tc.tenant_id=t.id AND tc.status='active'
      WHERE a.actor_id=p_actor AND a.tenant_id=p_tenant
        AND a.status='active' AND a.revoked_at IS NULL
    );
END;
$$;
ALTER FUNCTION app.fn_outbox_worker_readiness(uuid,uuid,jsonb) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_outbox_worker_readiness(uuid,uuid,jsonb)
  FROM PUBLIC, aiws_operator, aiws_readonly, aiws_grant_admin,
       aiws_migrator, aiws_rls_helper;
GRANT EXECUTE ON FUNCTION app.fn_outbox_worker_readiness(uuid,uuid,jsonb) TO aiws_app;

-- The administrative group has function execution only; no direct registry
-- DML, journal access, membership, or broad application role inheritance.
REVOKE ALL ON app.outbox_service_actors FROM aiws_service_actor_admin;
REVOKE ALL ON SCHEMA txcore_extension FROM aiws_service_actor_admin;
