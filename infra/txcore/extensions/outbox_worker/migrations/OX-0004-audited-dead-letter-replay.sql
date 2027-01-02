-- OX-0004: bounded, operator-authorized replay of terminal dead letters.
-- Replay preserves event identity and receiver idempotency UUID. All state and
-- audit changes are atomic; callers receive no table DML privileges.

CREATE ROLE aiws_outbox_replay_admin
  NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;

ALTER TABLE app.transactional_outbox
  ADD COLUMN replay_count integer NOT NULL DEFAULT 0
  CHECK (replay_count BETWEEN 0 AND 3);

CREATE TABLE app.outbox_replay_audit (
  replay_id uuid PRIMARY KEY,
  -- Retain the immutable event UUID even if the operational outbox row is later purged.
  -- Deliberately no FK: FK checks would require exposing this private audit table
  -- to every role allowed to delete an outbox row.
  event_id uuid NOT NULL,
  tenant_id uuid NOT NULL,
  prior_attempts integer NOT NULL CHECK (prior_attempts >= 0),
  prior_replay_count integer NOT NULL CHECK (prior_replay_count BETWEEN 0 AND 2),
  generation integer NOT NULL CHECK (generation BETWEEN 1 AND 3),
  operator_principal text NOT NULL CHECK (length(operator_principal) BETWEEN 1 AND 128),
  change_ref text NOT NULL CHECK (length(change_ref) BETWEEN 1 AND 128),
  reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 500),
  replayed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (event_id, generation)
);
ALTER TABLE app.outbox_replay_audit OWNER TO aiws_migrator;
ALTER TABLE app.outbox_replay_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.outbox_replay_audit FORCE ROW LEVEL SECURITY;
REVOKE ALL ON app.outbox_replay_audit FROM PUBLIC, aiws_app, aiws_operator,
  aiws_readonly, aiws_grant_admin, aiws_migrator, aiws_rls_helper,
  aiws_outbox_replay_admin, app_login, op_login, op2_login, op3_login,
  ro_login, bi_login, ga_login, ga2_login;
GRANT SELECT, INSERT ON app.outbox_replay_audit TO aiws_rls_helper;
CREATE POLICY outbox_replay_audit_helper_insert
  ON app.outbox_replay_audit FOR INSERT TO aiws_rls_helper
  WITH CHECK (true);
CREATE POLICY outbox_replay_audit_helper_select
  ON app.outbox_replay_audit FOR SELECT TO aiws_rls_helper
  USING (true);
GRANT SELECT (id, tenant_id, status, attempts, replay_count, locked_by,
              claim_token, lease_until, next_attempt_at, last_error)
  ON app.transactional_outbox TO aiws_rls_helper;
GRANT UPDATE (status, attempts, replay_count, next_attempt_at, locked_by,
              claim_token, lease_until, last_error, delivered_at)
  ON app.transactional_outbox TO aiws_rls_helper;
GRANT USAGE ON SCHEMA app TO aiws_outbox_replay_admin;

-- Preserve the terminal-state guard except for the exact audited transition
-- emitted by fn_outbox_replay_dead in this same transaction.
CREATE OR REPLACE FUNCTION app.fn_guard_outbox_event_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_temp
AS $ox4_guard$
DECLARE v_authorized_replay boolean := false;
BEGIN
  IF ROW(NEW.id, NEW.tenant_id, NEW.workspace_id, NEW.event_type, NEW.payload,
         NEW.max_attempts, NEW.created_in_operation, NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.tenant_id, OLD.workspace_id, OLD.event_type, OLD.payload,
         OLD.max_attempts, OLD.created_in_operation, OLD.created_at) THEN
    RAISE EXCEPTION 'outbox event identity and payload are immutable' USING ERRCODE = '55000';
  END IF;

  IF OLD.status='dead' AND NEW.status='pending' THEN
    SELECT EXISTS (
      SELECT 1 FROM app.outbox_replay_audit a
       WHERE a.event_id=OLD.id AND a.tenant_id=OLD.tenant_id
         AND a.prior_replay_count=OLD.replay_count
         AND a.generation=NEW.replay_count
         AND NEW.replay_count=OLD.replay_count+1
         AND a.replayed_at >= transaction_timestamp()
    ) INTO v_authorized_replay;
    IF NOT v_authorized_replay OR NEW.attempts<>0
       OR NEW.claim_token IS NOT NULL OR NEW.locked_by IS NOT NULL
       OR NEW.lease_until IS NOT NULL THEN
      RAISE EXCEPTION 'dead outbox rows require an audited replay transition'
        USING ERRCODE = '55000';
    END IF;
  ELSIF OLD.status IN ('delivered','dead') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'delivered/dead outbox rows are terminal' USING ERRCODE = '55000';
  END IF;
  IF NEW.status NOT IN ('pending','delivering','delivered','failed','dead') THEN
    RAISE EXCEPTION 'invalid outbox delivery state' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$ox4_guard$;
ALTER FUNCTION app.fn_guard_outbox_event_immutable() OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_guard_outbox_event_immutable()
  FROM PUBLIC, aiws_app, aiws_operator, aiws_readonly, aiws_grant_admin;

CREATE OR REPLACE FUNCTION app.fn_outbox_replay_dead(
  p_tenant uuid, p_event uuid, p_replay_id uuid, p_change_ref text, p_reason text
)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $ox4_replay$
DECLARE
  v_existing app.outbox_replay_audit%ROWTYPE;
  v_status text;
  v_attempts integer;
  v_replay_count integer;
  v_locked_by text;
  v_claim_token uuid;
  v_lease_until timestamptz;
  v_operator text;
  v_generation integer;
BEGIN
  IF NOT pg_has_role(session_user, 'aiws_outbox_replay_admin', 'member') THEN
    RAISE EXCEPTION 'outbox replay administrative principal required' USING ERRCODE='42501';
  END IF;
  IF p_tenant IS NULL OR p_event IS NULL OR p_replay_id IS NULL
     OR p_change_ref IS NULL OR p_reason IS NULL
     OR length(btrim(p_change_ref)) NOT BETWEEN 1 AND 128
     OR length(btrim(p_reason)) NOT BETWEEN 1 AND 500
     OR p_change_ref ~ '[[:cntrl:]]' OR p_reason ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'invalid outbox replay parameters' USING ERRCODE='22023';
  END IF;
  v_operator := session_user;
  IF length(v_operator) > 128 THEN
    RAISE EXCEPTION 'operator principal is too long' USING ERRCODE='22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_replay_id::text, 730517342022));
  SELECT * INTO v_existing FROM app.outbox_replay_audit WHERE replay_id=p_replay_id;
  IF FOUND THEN
    IF v_existing.event_id=p_event AND v_existing.tenant_id=p_tenant
       AND v_existing.operator_principal=v_operator
       AND v_existing.change_ref=btrim(p_change_ref)
       AND v_existing.reason=btrim(p_reason) THEN
      RETURN v_existing.generation;
    END IF;
    RAISE EXCEPTION 'replay idempotency key was already used with different arguments'
      USING ERRCODE='23505';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM app.tenants t JOIN app.tenant_control tc ON tc.tenant_id=t.id
     WHERE t.id=p_tenant AND t.status='active' AND tc.status='active'
  ) THEN
    RAISE EXCEPTION 'Tenant or Tenant control is inactive' USING ERRCODE='42501';
  END IF;

  SELECT status,attempts,replay_count,locked_by,claim_token,lease_until
    INTO v_status,v_attempts,v_replay_count,v_locked_by,v_claim_token,v_lease_until
    FROM app.transactional_outbox
   WHERE id=p_event AND tenant_id=p_tenant FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'outbox event not found for Tenant' USING ERRCODE='P0002';
  END IF;
  IF v_status<>'dead' OR v_claim_token IS NOT NULL
     OR v_locked_by IS NOT NULL OR v_lease_until IS NOT NULL THEN
    RAISE EXCEPTION 'only unclaimed dead-letter events may be replayed'
      USING ERRCODE='55000';
  END IF;
  IF v_replay_count>=3 THEN
    RAISE EXCEPTION 'outbox replay limit reached' USING ERRCODE='54000';
  END IF;
  v_generation := v_replay_count+1;

  INSERT INTO app.outbox_replay_audit
    (replay_id,event_id,tenant_id,prior_attempts,prior_replay_count,generation,
     operator_principal,change_ref,reason)
  VALUES
    (p_replay_id,p_event,p_tenant,v_attempts,v_replay_count,v_generation,
     v_operator,btrim(p_change_ref),btrim(p_reason));

  UPDATE app.transactional_outbox
     SET status='pending', attempts=0, replay_count=v_generation,
         next_attempt_at=clock_timestamp(), locked_by=NULL, claim_token=NULL,
         lease_until=NULL, last_error=NULL, delivered_at=NULL
   WHERE id=p_event AND tenant_id=p_tenant AND status='dead';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'outbox replay transition lost its locked row' USING ERRCODE='40001';
  END IF;
  RETURN v_generation;
END;
$ox4_replay$;
ALTER FUNCTION app.fn_outbox_replay_dead(uuid,uuid,uuid,text,text) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_outbox_replay_dead(uuid,uuid,uuid,text,text)
  FROM PUBLIC, aiws_app, aiws_operator, aiws_readonly, aiws_grant_admin,
       aiws_migrator, aiws_rls_helper;
GRANT EXECUTE ON FUNCTION app.fn_outbox_replay_dead(uuid,uuid,uuid,text,text)
  TO aiws_outbox_replay_admin;
REVOKE ALL ON app.outbox_replay_audit FROM aiws_outbox_replay_admin;
REVOKE ALL ON app.transactional_outbox FROM aiws_outbox_replay_admin;
REVOKE ALL ON SCHEMA txcore_extension FROM aiws_outbox_replay_admin;

-- Expand exact runtime readiness atomically with the OX-0004 journal entry.
CREATE OR REPLACE FUNCTION app.fn_outbox_journal_manifest_matches(p_manifest jsonb)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = app, txcore_extension, pg_temp
AS $ox4_journal$
  SELECT count(*)=4
     AND bool_and(j.name=CASE j.id
       WHEN 'OX-0001' THEN 'service-actor-outbox-rls'
       WHEN 'OX-0002' THEN 'service-actor-membership-race-serialization'
       WHEN 'OX-0003' THEN 'service-actor-admin-and-runtime-readiness'
       WHEN 'OX-0004' THEN 'audited-dead-letter-replay'
       ELSE '' END)
     AND bool_and(j.checksum=(p_manifest->>j.id)::char(64))
     AND (SELECT count(*)=4 FROM txcore_extension.schema_migrations)
    FROM txcore_extension.schema_migrations j
   WHERE j.id IN ('OX-0001','OX-0002','OX-0003','OX-0004');
$ox4_journal$;
ALTER FUNCTION app.fn_outbox_journal_manifest_matches(jsonb) OWNER TO aiws_migrator;
REVOKE ALL ON FUNCTION app.fn_outbox_journal_manifest_matches(jsonb)
  FROM PUBLIC, aiws_app, aiws_operator, aiws_readonly, aiws_grant_admin,
       aiws_rls_helper;
GRANT EXECUTE ON FUNCTION app.fn_outbox_journal_manifest_matches(jsonb)
  TO aiws_rls_helper;

-- Keep user-disable fencing explicit at the source trigger. The registry's
-- AFTER UPDATE trigger also fences claims for administrative revocations; this
-- direct call makes the user-disable path self-contained and idempotent.
CREATE OR REPLACE FUNCTION app.fn_invalidate_outbox_claims_on_user_disable()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $ox4_user_disable$
DECLARE v_tenant uuid;
BEGIN
  IF OLD.status = 'active' AND NEW.status = 'disabled' THEN
    UPDATE app.outbox_service_actors
       SET status='revoked',
           revoked_at=GREATEST(clock_timestamp(),created_at),
           revoked_by='user_disabled'
     WHERE actor_id=NEW.id AND status='active'
     RETURNING tenant_id INTO v_tenant;
    IF v_tenant IS NOT NULL THEN
      PERFORM app.fn_invalidate_outbox_tenant_claims(v_tenant,'service_actor_revoked');
    END IF;
  END IF;
  RETURN NEW;
END;
$ox4_user_disable$;
ALTER FUNCTION app.fn_invalidate_outbox_claims_on_user_disable() OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_invalidate_outbox_claims_on_user_disable()
  FROM PUBLIC, aiws_app, aiws_operator, aiws_readonly, aiws_grant_admin;

CREATE OR REPLACE FUNCTION app.fn_outbox_worker_readiness(
  p_tenant uuid, p_actor uuid, p_manifest jsonb
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, txcore_extension, pg_temp
AS $ox4_readiness$
DECLARE
  v_manifest jsonb := jsonb_build_object(
    'OX-0001',p_manifest->>'OX-0001','OX-0002',p_manifest->>'OX-0002',
    'OX-0003',p_manifest->>'OX-0003','OX-0004',p_manifest->>'OX-0004');
  v_journal_ok boolean;
  v_functions_ok boolean;
BEGIN
  IF p_tenant IS NULL OR p_actor IS NULL OR jsonb_typeof(p_manifest)<>'object'
     OR NOT (p_manifest ?& ARRAY['OX-0001','OX-0002','OX-0003','OX-0004'])
     OR (SELECT count(*) FROM jsonb_object_keys(p_manifest))<>4
     OR EXISTS (SELECT 1 FROM jsonb_each_text(v_manifest) e
                 WHERE e.value !~ '^[0-9a-f]{64}$') THEN
    RETURN false;
  END IF;
  v_journal_ok := app.fn_outbox_journal_manifest_matches(v_manifest);
  SELECT count(*)=4
     AND bool_and(pg_get_userbyid(p.proowner)='aiws_rls_helper')
     AND bool_and(has_function_privilege(session_user,p.oid,'EXECUTE'))
    INTO v_functions_ok
    FROM pg_proc p
   WHERE p.oid=ANY(ARRAY[
     to_regprocedure('app.fn_outbox_claim(uuid,text,integer,integer)')::oid,
     to_regprocedure('app.fn_outbox_authorize_delivery(uuid,uuid,uuid)')::oid,
     to_regprocedure('app.fn_outbox_ack(uuid,uuid,uuid)')::oid,
     to_regprocedure('app.fn_outbox_fail(uuid,uuid,uuid,text)')::oid
   ]);
  RETURN v_journal_ok IS TRUE AND v_functions_ok IS TRUE
    AND EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname=session_user
      AND r.rolcanlogin AND NOT r.rolsuper AND NOT r.rolbypassrls)
    AND pg_has_role(session_user,'aiws_app','member')
    AND NOT pg_has_role(session_user,'aiws_migrator','member')
    AND NOT has_table_privilege(session_user,'app.outbox_service_actors','SELECT')
    AND NOT has_table_privilege(session_user,'app.outbox_service_actors','INSERT')
    AND NOT has_table_privilege(session_user,'app.outbox_service_actors','UPDATE')
    AND NOT has_table_privilege(session_user,'app.outbox_service_actors','DELETE')
    AND EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname='aiws_app'
      AND NOT r.rolsuper AND NOT r.rolbypassrls AND NOT r.rolcanlogin)
    AND app.fn_session_actor_id()=p_actor
    AND app.fn_session_scope()='tenant'
    AND app.fn_session_workspace_id() IS NULL
    AND app.fn_outbox_service_actor_allows(p_tenant)
    AND EXISTS (SELECT 1 FROM app.outbox_service_actors a
      JOIN app.users u ON u.id=a.actor_id AND u.status='active'
      JOIN app.tenants t ON t.id=a.tenant_id AND t.status='active'
      JOIN app.tenant_control tc ON tc.tenant_id=t.id AND tc.status='active'
      WHERE a.actor_id=p_actor AND a.tenant_id=p_tenant
        AND a.status='active' AND a.revoked_at IS NULL);
END;
$ox4_readiness$;
ALTER FUNCTION app.fn_outbox_worker_readiness(uuid,uuid,jsonb) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_outbox_worker_readiness(uuid,uuid,jsonb)
  FROM PUBLIC, aiws_operator, aiws_readonly, aiws_grant_admin,
       aiws_migrator, aiws_rls_helper;
GRANT EXECUTE ON FUNCTION app.fn_outbox_worker_readiness(uuid,uuid,jsonb) TO aiws_app;
