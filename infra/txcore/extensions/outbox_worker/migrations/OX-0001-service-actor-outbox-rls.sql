-- OX-0001: isolated, additive service-actor authorization for the TC outbox.
-- Applied only by infra/txcore/extensions/outbox_worker/migrate.py after the
-- exact TC-0101..TC-0108 baseline. Never edit the v1.5.1 reference artifacts.

CREATE TABLE app.outbox_service_actors (
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL REFERENCES app.users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by text NOT NULL CHECK (length(btrim(created_by)) BETWEEN 1 AND 128),
  revoked_at timestamptz,
  revoked_by text,
  PRIMARY KEY (tenant_id, actor_id),
  CHECK (
    (status = 'active' AND revoked_at IS NULL AND revoked_by IS NULL)
    OR
    (status = 'revoked' AND revoked_at IS NOT NULL AND revoked_by IS NOT NULL
      AND length(btrim(revoked_by)) BETWEEN 1 AND 128
      AND revoked_at >= created_at)
  )
);

ALTER TABLE app.outbox_service_actors OWNER TO aiws_migrator;
ALTER TABLE app.outbox_service_actors ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.outbox_service_actors FORCE ROW LEVEL SECURITY;
CREATE POLICY outbox_service_actors_migrator ON app.outbox_service_actors
  FOR ALL TO aiws_migrator USING (true) WITH CHECK (true);
REVOKE ALL ON app.outbox_service_actors FROM PUBLIC, aiws_app, aiws_operator,
  aiws_readonly, aiws_grant_admin;
GRANT SELECT (tenant_id, actor_id, status, revoked_at)
  ON app.outbox_service_actors TO aiws_rls_helper;
GRANT UPDATE (status, revoked_at, revoked_by)
  ON app.outbox_service_actors TO aiws_rls_helper;

-- Registry entries are permanent identities: revocation does not make an actor
-- eligible for ordinary memberships again. Registration is allowed only for an
-- active user who has never had either membership type.
CREATE OR REPLACE FUNCTION app.fn_guard_outbox_service_actor()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'service actor registry is retained; revoke instead of delete'
      USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
       OR NEW.actor_id IS DISTINCT FROM OLD.actor_id
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.created_by IS DISTINCT FROM OLD.created_by
       OR OLD.status <> 'active'
       OR NEW.status <> 'revoked'
       OR NEW.revoked_at IS NULL
       OR NEW.revoked_by IS NULL
       OR length(btrim(NEW.revoked_by)) NOT BETWEEN 1 AND 128
       OR NEW.revoked_at < NEW.created_at THEN
      RAISE EXCEPTION 'service actor identity is immutable; only active -> revoked is permitted'
        USING ERRCODE = '55000';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status <> 'active' OR NEW.revoked_at IS NOT NULL OR NEW.revoked_by IS NOT NULL THEN
    RAISE EXCEPTION 'new service actors must start active' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app.users u WHERE u.id = NEW.actor_id AND u.status = 'active') THEN
    RAISE EXCEPTION 'service actor must reference an active app user' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM app.tenants t
    JOIN app.tenant_control tc ON tc.tenant_id=t.id
     WHERE t.id=NEW.tenant_id AND t.status='active' AND tc.status='active'
  ) THEN
    RAISE EXCEPTION 'service actor Tenant must be active and control-fenced' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM app.tenant_memberships m WHERE m.user_id = NEW.actor_id)
     OR EXISTS (SELECT 1 FROM app.workspace_memberships m WHERE m.user_id = NEW.actor_id) THEN
    RAISE EXCEPTION 'service actor cannot have ordinary tenant/workspace memberships'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION app.fn_guard_outbox_service_actor() OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_guard_outbox_service_actor() FROM PUBLIC;

CREATE TRIGGER outbox_service_actor_guard
  BEFORE INSERT OR UPDATE OR DELETE ON app.outbox_service_actors
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_outbox_service_actor();

-- Registration and revocation are durably audited in the same transaction.
CREATE OR REPLACE FUNCTION app.fn_audit_outbox_service_actor()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $
BEGIN
  INSERT INTO app.audit_events
    (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
  VALUES (
    NEW.tenant_id, NULL, 'system', NULL,
    CASE WHEN TG_OP = 'INSERT'
      THEN 'outbox_service_actor.registered'
      ELSE 'outbox_service_actor.revoked' END,
    'outbox_service_actor', NEW.actor_id,
    jsonb_build_object(
      'actorId', NEW.actor_id,
      'status', NEW.status,
      'createdBy', NEW.created_by,
      'revokedBy', NEW.revoked_by
    )
  );
  RETURN NEW;
END;
$;
ALTER FUNCTION app.fn_audit_outbox_service_actor() OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_audit_outbox_service_actor() FROM PUBLIC, aiws_app,
  aiws_operator, aiws_readonly, aiws_grant_admin;
CREATE TRIGGER outbox_service_actor_audit
  AFTER INSERT OR UPDATE ON app.outbox_service_actors
  FOR EACH ROW EXECUTE FUNCTION app.fn_audit_outbox_service_actor();

-- Any loss of authorization fences outstanding claims in the same transaction.
-- This is shared by actor revocation, user disable and Tenant/control suspension.
CREATE OR REPLACE FUNCTION app.fn_invalidate_outbox_tenant_claims(
  p_tenant uuid, p_reason text
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  IF p_tenant IS NULL OR p_reason IS NULL OR p_reason !~ '^[a-z][a-z0-9_]{0,63}
    RAISE EXCEPTION 'invalid outbox invalidation parameters' USING ERRCODE = '22023';
  END IF;
  UPDATE app.transactional_outbox
     SET status=CASE WHEN attempts >= max_attempts THEN 'dead' ELSE 'failed' END,
         next_attempt_at=now(),
         locked_by=NULL, claim_token=NULL, lease_until=NULL,
         last_error=p_reason
   WHERE tenant_id=p_tenant AND status='delivering';
END;
$$;
ALTER FUNCTION app.fn_invalidate_outbox_tenant_claims(uuid,text) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_invalidate_outbox_tenant_claims(uuid,text) FROM PUBLIC,
  aiws_app, aiws_operator, aiws_readonly, aiws_grant_admin;

CREATE OR REPLACE FUNCTION app.fn_invalidate_outbox_claims_on_revoke()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  IF OLD.status = 'active' AND NEW.status = 'revoked' THEN
    PERFORM app.fn_invalidate_outbox_tenant_claims(NEW.tenant_id,'service_actor_revoked');
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION app.fn_invalidate_outbox_claims_on_revoke() OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_invalidate_outbox_claims_on_revoke() FROM PUBLIC, aiws_app,
  aiws_operator, aiws_readonly, aiws_grant_admin;
CREATE TRIGGER outbox_service_actor_revoke_claims
  AFTER UPDATE OF status ON app.outbox_service_actors
  FOR EACH ROW EXECUTE FUNCTION app.fn_invalidate_outbox_claims_on_revoke();

CREATE OR REPLACE FUNCTION app.fn_invalidate_outbox_claims_on_user_disable()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  IF OLD.status = 'active' AND NEW.status = 'disabled' THEN
    -- Disabling the identity permanently revokes its service registration;
    -- registry triggers audit the revocation and invalidate all live claims.
    UPDATE app.outbox_service_actors
       SET status='revoked', revoked_at=GREATEST(clock_timestamp(),created_at), revoked_by='user_disabled'
     WHERE actor_id=NEW.id AND status='active';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION app.fn_invalidate_outbox_claims_on_user_disable() OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_invalidate_outbox_claims_on_user_disable() FROM PUBLIC, aiws_app,
  aiws_operator, aiws_readonly, aiws_grant_admin;
CREATE TRIGGER outbox_service_actor_user_disable
  AFTER UPDATE OF status ON app.users
  FOR EACH ROW EXECUTE FUNCTION app.fn_invalidate_outbox_claims_on_user_disable();

CREATE OR REPLACE FUNCTION app.fn_invalidate_outbox_claims_on_tenant_status()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  IF OLD.status = 'active' AND NEW.status <> 'active' THEN
    PERFORM app.fn_invalidate_outbox_tenant_claims(NEW.id,'tenant_status_inactive');
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION app.fn_invalidate_outbox_claims_on_tenant_status() OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_invalidate_outbox_claims_on_tenant_status() FROM PUBLIC, aiws_app,
  aiws_operator, aiws_readonly, aiws_grant_admin;
CREATE TRIGGER outbox_service_actor_tenant_status
  AFTER UPDATE OF status ON app.tenants
  FOR EACH ROW EXECUTE FUNCTION app.fn_invalidate_outbox_claims_on_tenant_status();

CREATE OR REPLACE FUNCTION app.fn_invalidate_outbox_claims_on_tenant_control()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  IF OLD.status = 'active' AND NEW.status <> 'active' THEN
    PERFORM app.fn_invalidate_outbox_tenant_claims(NEW.tenant_id,'tenant_control_inactive');
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION app.fn_invalidate_outbox_claims_on_tenant_control() OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_invalidate_outbox_claims_on_tenant_control() FROM PUBLIC, aiws_app,
  aiws_operator, aiws_readonly, aiws_grant_admin;
CREATE TRIGGER outbox_service_actor_tenant_control_status
  AFTER UPDATE OF status ON app.tenant_control
  FOR EACH ROW EXECUTE FUNCTION app.fn_invalidate_outbox_claims_on_tenant_control();

-- Membership checks are independent of actor status: a revoked service identity
-- remains reserved and can never be converted into a human/member principal.
CREATE OR REPLACE FUNCTION app.fn_reject_service_actor_membership()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM app.outbox_service_actors a WHERE a.actor_id = NEW.user_id) THEN
    RAISE EXCEPTION 'registered outbox service actors cannot receive ordinary memberships'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION app.fn_reject_service_actor_membership() OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_reject_service_actor_membership() FROM PUBLIC;

CREATE TRIGGER tenant_memberships_reject_service_actor
  BEFORE INSERT OR UPDATE OF user_id ON app.tenant_memberships
  FOR EACH ROW EXECUTE FUNCTION app.fn_reject_service_actor_membership();
CREATE TRIGGER workspace_memberships_reject_service_actor
  BEFORE INSERT OR UPDATE OF user_id ON app.workspace_memberships
  FOR EACH ROW EXECUTE FUNCTION app.fn_reject_service_actor_membership();

-- SECURITY DEFINER predicate is the only bridge from a signed, backend-bound
-- Tenant TAC to the service registry. It never trusts caller GUCs or payload IDs.
CREATE OR REPLACE FUNCTION app.fn_outbox_service_actor_allows(p_tenant uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT p_tenant IS NOT NULL AND EXISTS (
    SELECT 1
      FROM app.actor_sessions s
      JOIN app.outbox_service_actors a
        ON a.actor_id = s.actor_id AND a.tenant_id = s.tenant_id
      JOIN app.users u ON u.id = s.actor_id AND u.status = 'active'
      JOIN app.tenants t ON t.id = s.tenant_id AND t.status = 'active'
      JOIN app.tenant_control tc ON tc.tenant_id = s.tenant_id AND tc.status = 'active'
     WHERE s.backend_pid = pg_backend_pid()
       AND s.server_start = pg_postmaster_start_time()
       AND s.expires_at > now()
       AND s.scope = 'tenant'
       AND s.workspace_id IS NULL
       AND s.tenant_id = p_tenant
       AND a.status = 'active'
       AND a.revoked_at IS NULL
  )
$$;
ALTER FUNCTION app.fn_outbox_service_actor_allows(uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_outbox_service_actor_allows(uuid) FROM PUBLIC;
-- Extend the existing helper grants only with columns required by this predicate.
-- In particular, do not broaden the helper's existing column-limited users grant.
GRANT SELECT (id, status) ON app.tenants TO aiws_rls_helper;
GRANT SELECT (tenant_id, status) ON app.tenant_control TO aiws_rls_helper;
GRANT EXECUTE ON FUNCTION app.fn_outbox_service_actor_allows(uuid) TO aiws_app;

-- Replace the generic FOR ALL policy on this one table. Ordinary application
-- actors retain INSERT-only producer authority; only registered service actors
-- receive SELECT/UPDATE. Support operators receive no outbox rows.
DROP POLICY IF EXISTS tenant_workspace_app ON app.transactional_outbox;
DROP POLICY IF EXISTS operator_grant_read ON app.transactional_outbox;
DROP POLICY IF EXISTS operator_grant_write ON app.transactional_outbox;
DROP POLICY IF EXISTS outbox_producer_insert ON app.transactional_outbox;
CREATE POLICY outbox_producer_insert ON app.transactional_outbox
  FOR INSERT TO aiws_app
  WITH CHECK (
    app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id)
    AND (
      (app.fn_session_scope() = 'tenant'
        AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'))
      OR
      (workspace_id = app.fn_session_workspace_id()
        AND app.fn_actor_is_workspace_member(
          app.fn_session_actor_id(), workspace_id, tenant_id))
    )
  );

DROP POLICY IF EXISTS outbox_service_actor_read ON app.transactional_outbox;
CREATE POLICY outbox_service_actor_read ON app.transactional_outbox
  FOR SELECT TO aiws_app
  USING (app.fn_outbox_service_actor_allows(tenant_id));

-- No direct UPDATE policy is granted to the runtime. State transitions are
-- exposed only through token-fenced SECURITY DEFINER functions below.
DROP POLICY IF EXISTS outbox_service_actor_update ON app.transactional_outbox;

-- The helper role is the sole DML principal behind the narrowly checked worker API.
GRANT SELECT (id, tenant_id, event_type, payload, status, attempts,
               max_attempts, next_attempt_at, created_at, lease_until,
               last_error, claim_token)
  ON app.transactional_outbox TO aiws_rls_helper;
GRANT UPDATE (status, attempts, next_attempt_at, locked_by, claim_token,
              lease_until, last_error, delivered_at)
  ON app.transactional_outbox TO aiws_rls_helper;

CREATE OR REPLACE FUNCTION app.fn_outbox_claim(
  p_tenant uuid, p_worker text, p_limit integer, p_lease_seconds integer
)
RETURNS TABLE(id uuid, event_type text, payload jsonb, claim_token uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  IF p_tenant IS NULL OR p_worker IS NULL OR length(btrim(p_worker)) NOT BETWEEN 1 AND 128
     OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
     OR p_lease_seconds IS NULL OR p_lease_seconds NOT BETWEEN 5 AND 300 THEN
    RAISE EXCEPTION 'invalid outbox claim parameters' USING ERRCODE = '22023';
  END IF;
  IF NOT app.fn_outbox_service_actor_allows(p_tenant) THEN
    RAISE EXCEPTION 'outbox service actor is not authorized for Tenant' USING ERRCODE = '42501';
  END IF;

  WITH exhausted AS (
    SELECT id
      FROM app.transactional_outbox
     WHERE tenant_id=p_tenant AND status='delivering'
       AND lease_until <= now() AND attempts >= max_attempts
     ORDER BY lease_until, id
     LIMIT p_limit
     FOR UPDATE SKIP LOCKED
  )
  UPDATE app.transactional_outbox AS o
     SET status='dead', locked_by=NULL, claim_token=NULL, lease_until=NULL,
         last_error=COALESCE(o.last_error,'lease_expired_max_attempts')
    FROM exhausted
   WHERE o.id=exhausted.id;

  RETURN QUERY
    WITH picked AS (
      SELECT o.id
        FROM app.transactional_outbox o
       WHERE o.tenant_id=p_tenant
         AND o.attempts < o.max_attempts
         AND (
           (o.status IN ('pending','failed') AND o.next_attempt_at <= now())
           OR (o.status='delivering' AND o.lease_until <= now())
         )
       ORDER BY o.next_attempt_at, o.created_at, o.id
       LIMIT p_limit
       FOR UPDATE SKIP LOCKED
    )
    UPDATE app.transactional_outbox AS o
       SET status='delivering', locked_by=p_worker,
           claim_token=gen_random_uuid(),
           lease_until=now() + make_interval(secs => p_lease_seconds),
           attempts=o.attempts+1
      FROM picked
     WHERE o.id=picked.id
    RETURNING o.id, o.event_type, o.payload, o.claim_token;
END;
$$;
ALTER FUNCTION app.fn_outbox_claim(uuid,text,integer,integer) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_outbox_claim(uuid,text,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_outbox_claim(uuid,text,integer,integer) TO aiws_app;

CREATE OR REPLACE FUNCTION app.fn_outbox_authorize_delivery(
  p_tenant uuid, p_event uuid, p_token uuid
)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = app, pg_temp
AS $
  SELECT app.fn_outbox_service_actor_allows(p_tenant) AND EXISTS (
    SELECT 1 FROM app.transactional_outbox o
     WHERE o.id=p_event AND o.tenant_id=p_tenant
       AND o.status='delivering' AND o.claim_token=p_token
       AND o.lease_until > statement_timestamp()
  )
$;
ALTER FUNCTION app.fn_outbox_authorize_delivery(uuid,uuid,uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_outbox_authorize_delivery(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_outbox_authorize_delivery(uuid,uuid,uuid) TO aiws_app;

CREATE OR REPLACE FUNCTION app.fn_outbox_ack(p_tenant uuid, p_event uuid, p_token uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  IF NOT app.fn_outbox_service_actor_allows(p_tenant) THEN
    RAISE EXCEPTION 'outbox service actor is not authorized for Tenant' USING ERRCODE = '42501';
  END IF;
  UPDATE app.transactional_outbox
     SET status='delivered', delivered_at=now(),
         locked_by=NULL, claim_token=NULL, lease_until=NULL, last_error=NULL
   WHERE id=p_event AND tenant_id=p_tenant
     AND status='delivering' AND claim_token=p_token
     AND lease_until > statement_timestamp();
  RETURN FOUND;
END;
$$;
ALTER FUNCTION app.fn_outbox_ack(uuid,uuid,uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_outbox_ack(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_outbox_ack(uuid,uuid,uuid) TO aiws_app;

CREATE OR REPLACE FUNCTION app.fn_outbox_fail(
  p_tenant uuid, p_event uuid, p_token uuid, p_error_code text
)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE v_status text;
BEGIN
  IF NOT app.fn_outbox_service_actor_allows(p_tenant) THEN
    RAISE EXCEPTION 'outbox service actor is not authorized for Tenant' USING ERRCODE = '42501';
  END IF;
  UPDATE app.transactional_outbox
     SET status=CASE WHEN attempts >= max_attempts THEN 'dead' ELSE 'failed' END,
         next_attempt_at=CASE
           WHEN attempts >= max_attempts THEN next_attempt_at
           ELSE now() + make_interval(secs => LEAST(900, 30 * power(2, LEAST(5, GREATEST(0, attempts-1))))::integer)
         END,
         last_error=CASE WHEN p_error_code ~ '^[A-Za-z][A-Za-z0-9_]{0,63}$'
                         THEN p_error_code ELSE 'delivery_error' END,
         locked_by=NULL, claim_token=NULL, lease_until=NULL
   WHERE id=p_event AND tenant_id=p_tenant
     AND status='delivering' AND claim_token=p_token
     AND lease_until > statement_timestamp()
  RETURNING status INTO v_status;
  RETURN v_status;
END;
$$;
ALTER FUNCTION app.fn_outbox_fail(uuid,uuid,uuid,text) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_outbox_fail(uuid,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_outbox_fail(uuid,uuid,uuid,text) TO aiws_app;

-- Keep event identity/payload immutable and expose only delivery-state columns
-- for runtime UPDATE. INSERT remains available to TX-2 producers under the
-- pre-existing tenant/workspace RLS policy; DELETE is never a worker operation.
CREATE OR REPLACE FUNCTION app.fn_guard_outbox_event_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_temp
AS $$
BEGIN
  IF ROW(NEW.id, NEW.tenant_id, NEW.workspace_id, NEW.event_type, NEW.payload,
         NEW.max_attempts, NEW.created_in_operation, NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.tenant_id, OLD.workspace_id, OLD.event_type, OLD.payload,
         OLD.max_attempts, OLD.created_in_operation, OLD.created_at) THEN
    RAISE EXCEPTION 'outbox event identity and payload are immutable' USING ERRCODE = '55000';
  END IF;
  IF OLD.status IN ('delivered','dead') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'delivered/dead outbox rows are terminal' USING ERRCODE = '55000';
  END IF;
  IF NEW.status NOT IN ('pending','delivering','delivered','failed','dead') THEN
    RAISE EXCEPTION 'invalid outbox delivery state' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION app.fn_guard_outbox_event_immutable() OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_guard_outbox_event_immutable() FROM PUBLIC, aiws_app,
  aiws_operator, aiws_readonly, aiws_grant_admin;
DROP TRIGGER IF EXISTS outbox_event_immutable ON app.transactional_outbox;
CREATE TRIGGER outbox_event_immutable
  BEFORE UPDATE ON app.transactional_outbox
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_outbox_event_immutable();

GRANT SELECT ON app.transactional_outbox TO aiws_app;
REVOKE DELETE, UPDATE ON app.transactional_outbox FROM aiws_app;

-- Do not expose registry helpers or trigger functions as a general API.
REVOKE ALL ON FUNCTION app.fn_guard_outbox_service_actor() FROM aiws_app, aiws_operator,
  aiws_readonly, aiws_grant_admin;
REVOKE ALL ON FUNCTION app.fn_reject_service_actor_membership() FROM aiws_app, aiws_operator,
  aiws_readonly, aiws_grant_admin;
 THEN
    RAISE EXCEPTION 'invalid outbox invalidation parameters' USING ERRCODE = '22023';
  END IF;
  UPDATE app.transactional_outbox
     SET status=CASE WHEN attempts >= max_attempts THEN 'dead' ELSE 'failed' END,
         next_attempt_at=now(),
         locked_by=NULL, claim_token=NULL, lease_until=NULL,
         last_error=p_reason
   WHERE tenant_id=p_tenant AND status='delivering';
END;
$$;
ALTER FUNCTION app.fn_invalidate_outbox_tenant_claims(uuid,text) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_invalidate_outbox_tenant_claims(uuid,text) FROM PUBLIC,
  aiws_app, aiws_operator, aiws_readonly, aiws_grant_admin;

CREATE OR REPLACE FUNCTION app.fn_invalidate_outbox_claims_on_revoke()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  IF OLD.status = 'active' AND NEW.status = 'revoked' THEN
    PERFORM app.fn_invalidate_outbox_tenant_claims(NEW.tenant_id,'service_actor_revoked');
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION app.fn_invalidate_outbox_claims_on_revoke() OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_invalidate_outbox_claims_on_revoke() FROM PUBLIC, aiws_app,
  aiws_operator, aiws_readonly, aiws_grant_admin;
CREATE TRIGGER outbox_service_actor_revoke_claims
  AFTER UPDATE OF status ON app.outbox_service_actors
  FOR EACH ROW EXECUTE FUNCTION app.fn_invalidate_outbox_claims_on_revoke();

CREATE OR REPLACE FUNCTION app.fn_invalidate_outbox_claims_on_user_disable()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  IF OLD.status = 'active' AND NEW.status = 'disabled' THEN
    -- Disabling the identity permanently revokes its service registration;
    -- registry triggers audit the revocation and invalidate all live claims.
    UPDATE app.outbox_service_actors
       SET status='revoked', revoked_at=statement_timestamp(), revoked_by='user_disabled'
     WHERE actor_id=NEW.id AND status='active';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION app.fn_invalidate_outbox_claims_on_user_disable() OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_invalidate_outbox_claims_on_user_disable() FROM PUBLIC, aiws_app,
  aiws_operator, aiws_readonly, aiws_grant_admin;
CREATE TRIGGER outbox_service_actor_user_disable
  AFTER UPDATE OF status ON app.users
  FOR EACH ROW EXECUTE FUNCTION app.fn_invalidate_outbox_claims_on_user_disable();

CREATE OR REPLACE FUNCTION app.fn_invalidate_outbox_claims_on_tenant_status()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  IF OLD.status = 'active' AND NEW.status <> 'active' THEN
    PERFORM app.fn_invalidate_outbox_tenant_claims(NEW.id,'tenant_status_inactive');
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION app.fn_invalidate_outbox_claims_on_tenant_status() OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_invalidate_outbox_claims_on_tenant_status() FROM PUBLIC, aiws_app,
  aiws_operator, aiws_readonly, aiws_grant_admin;
CREATE TRIGGER outbox_service_actor_tenant_status
  AFTER UPDATE OF status ON app.tenants
  FOR EACH ROW EXECUTE FUNCTION app.fn_invalidate_outbox_claims_on_tenant_status();

CREATE OR REPLACE FUNCTION app.fn_invalidate_outbox_claims_on_tenant_control()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  IF OLD.status = 'active' AND NEW.status <> 'active' THEN
    PERFORM app.fn_invalidate_outbox_tenant_claims(NEW.tenant_id,'tenant_control_inactive');
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION app.fn_invalidate_outbox_claims_on_tenant_control() OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_invalidate_outbox_claims_on_tenant_control() FROM PUBLIC, aiws_app,
  aiws_operator, aiws_readonly, aiws_grant_admin;
CREATE TRIGGER outbox_service_actor_tenant_control_status
  AFTER UPDATE OF status ON app.tenant_control
  FOR EACH ROW EXECUTE FUNCTION app.fn_invalidate_outbox_claims_on_tenant_control();

-- Membership checks are independent of actor status: a revoked service identity
-- remains reserved and can never be converted into a human/member principal.
CREATE OR REPLACE FUNCTION app.fn_reject_service_actor_membership()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM app.outbox_service_actors a WHERE a.actor_id = NEW.user_id) THEN
    RAISE EXCEPTION 'registered outbox service actors cannot receive ordinary memberships'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION app.fn_reject_service_actor_membership() OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_reject_service_actor_membership() FROM PUBLIC;

CREATE TRIGGER tenant_memberships_reject_service_actor
  BEFORE INSERT OR UPDATE OF user_id ON app.tenant_memberships
  FOR EACH ROW EXECUTE FUNCTION app.fn_reject_service_actor_membership();
CREATE TRIGGER workspace_memberships_reject_service_actor
  BEFORE INSERT OR UPDATE OF user_id ON app.workspace_memberships
  FOR EACH ROW EXECUTE FUNCTION app.fn_reject_service_actor_membership();

-- SECURITY DEFINER predicate is the only bridge from a signed, backend-bound
-- Tenant TAC to the service registry. It never trusts caller GUCs or payload IDs.
CREATE OR REPLACE FUNCTION app.fn_outbox_service_actor_allows(p_tenant uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT p_tenant IS NOT NULL AND EXISTS (
    SELECT 1
      FROM app.actor_sessions s
      JOIN app.outbox_service_actors a
        ON a.actor_id = s.actor_id AND a.tenant_id = s.tenant_id
      JOIN app.users u ON u.id = s.actor_id AND u.status = 'active'
      JOIN app.tenants t ON t.id = s.tenant_id AND t.status = 'active'
      JOIN app.tenant_control tc ON tc.tenant_id = s.tenant_id AND tc.status = 'active'
     WHERE s.backend_pid = pg_backend_pid()
       AND s.server_start = pg_postmaster_start_time()
       AND s.expires_at > now()
       AND s.scope = 'tenant'
       AND s.workspace_id IS NULL
       AND s.tenant_id = p_tenant
       AND a.status = 'active'
       AND a.revoked_at IS NULL
  )
$$;
ALTER FUNCTION app.fn_outbox_service_actor_allows(uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_outbox_service_actor_allows(uuid) FROM PUBLIC;
-- Extend the existing helper grants only with columns required by this predicate.
-- In particular, do not broaden the helper's existing column-limited users grant.
GRANT SELECT (id, status) ON app.tenants TO aiws_rls_helper;
GRANT SELECT (tenant_id, status) ON app.tenant_control TO aiws_rls_helper;
GRANT EXECUTE ON FUNCTION app.fn_outbox_service_actor_allows(uuid) TO aiws_app;

-- Replace the generic FOR ALL policy on this one table. Ordinary application
-- actors retain INSERT-only producer authority; only registered service actors
-- receive SELECT/UPDATE. Support operators receive no outbox rows.
DROP POLICY IF EXISTS tenant_workspace_app ON app.transactional_outbox;
DROP POLICY IF EXISTS operator_grant_read ON app.transactional_outbox;
DROP POLICY IF EXISTS operator_grant_write ON app.transactional_outbox;
DROP POLICY IF EXISTS outbox_producer_insert ON app.transactional_outbox;
CREATE POLICY outbox_producer_insert ON app.transactional_outbox
  FOR INSERT TO aiws_app
  WITH CHECK (
    app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id)
    AND (
      (app.fn_session_scope() = 'tenant'
        AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'))
      OR
      (workspace_id = app.fn_session_workspace_id()
        AND app.fn_actor_is_workspace_member(
          app.fn_session_actor_id(), workspace_id, tenant_id))
    )
  );

DROP POLICY IF EXISTS outbox_service_actor_read ON app.transactional_outbox;
CREATE POLICY outbox_service_actor_read ON app.transactional_outbox
  FOR SELECT TO aiws_app
  USING (app.fn_outbox_service_actor_allows(tenant_id));

-- No direct UPDATE policy is granted to the runtime. State transitions are
-- exposed only through token-fenced SECURITY DEFINER functions below.
DROP POLICY IF EXISTS outbox_service_actor_update ON app.transactional_outbox;

-- The helper role is the sole DML principal behind the narrowly checked worker API.
GRANT SELECT (id, tenant_id, event_type, payload, status, attempts,
               max_attempts, next_attempt_at, created_at, lease_until,
               last_error, claim_token)
  ON app.transactional_outbox TO aiws_rls_helper;
GRANT UPDATE (status, attempts, next_attempt_at, locked_by, claim_token,
              lease_until, last_error, delivered_at)
  ON app.transactional_outbox TO aiws_rls_helper;

CREATE OR REPLACE FUNCTION app.fn_outbox_claim(
  p_tenant uuid, p_worker text, p_limit integer, p_lease_seconds integer
)
RETURNS TABLE(id uuid, event_type text, payload jsonb, claim_token uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  IF p_tenant IS NULL OR p_worker IS NULL OR length(btrim(p_worker)) NOT BETWEEN 1 AND 128
     OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
     OR p_lease_seconds IS NULL OR p_lease_seconds NOT BETWEEN 5 AND 300 THEN
    RAISE EXCEPTION 'invalid outbox claim parameters' USING ERRCODE = '22023';
  END IF;
  IF NOT app.fn_outbox_service_actor_allows(p_tenant) THEN
    RAISE EXCEPTION 'outbox service actor is not authorized for Tenant' USING ERRCODE = '42501';
  END IF;

  UPDATE app.transactional_outbox
     SET status='dead', locked_by=NULL, claim_token=NULL, lease_until=NULL,
         last_error=COALESCE(last_error,'lease_expired_max_attempts')
   WHERE tenant_id=p_tenant AND status='delivering'
     AND lease_until <= now() AND attempts >= max_attempts;

  RETURN QUERY
    WITH picked AS (
      SELECT o.id
        FROM app.transactional_outbox o
       WHERE o.tenant_id=p_tenant
         AND o.attempts < o.max_attempts
         AND (
           (o.status IN ('pending','failed') AND o.next_attempt_at <= now())
           OR (o.status='delivering' AND o.lease_until <= now())
         )
       ORDER BY o.next_attempt_at, o.created_at, o.id
       LIMIT p_limit
       FOR UPDATE SKIP LOCKED
    )
    UPDATE app.transactional_outbox AS o
       SET status='delivering', locked_by=p_worker,
           claim_token=gen_random_uuid(),
           lease_until=now() + make_interval(secs => p_lease_seconds),
           attempts=o.attempts+1
      FROM picked
     WHERE o.id=picked.id
    RETURNING o.id, o.event_type, o.payload, o.claim_token;
END;
$$;
ALTER FUNCTION app.fn_outbox_claim(uuid,text,integer,integer) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_outbox_claim(uuid,text,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_outbox_claim(uuid,text,integer,integer) TO aiws_app;

CREATE OR REPLACE FUNCTION app.fn_outbox_authorize_delivery(
  p_tenant uuid, p_event uuid, p_token uuid
)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = app, pg_temp
AS $
  SELECT app.fn_outbox_service_actor_allows(p_tenant) AND EXISTS (
    SELECT 1 FROM app.transactional_outbox o
     WHERE o.id=p_event AND o.tenant_id=p_tenant
       AND o.status='delivering' AND o.claim_token=p_token
       AND o.lease_until > statement_timestamp()
  )
$;
ALTER FUNCTION app.fn_outbox_authorize_delivery(uuid,uuid,uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_outbox_authorize_delivery(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_outbox_authorize_delivery(uuid,uuid,uuid) TO aiws_app;

CREATE OR REPLACE FUNCTION app.fn_outbox_ack(p_tenant uuid, p_event uuid, p_token uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  IF NOT app.fn_outbox_service_actor_allows(p_tenant) THEN
    RAISE EXCEPTION 'outbox service actor is not authorized for Tenant' USING ERRCODE = '42501';
  END IF;
  UPDATE app.transactional_outbox
     SET status='delivered', delivered_at=now(),
         locked_by=NULL, claim_token=NULL, lease_until=NULL, last_error=NULL
   WHERE id=p_event AND tenant_id=p_tenant
     AND status='delivering' AND claim_token=p_token
     AND lease_until > statement_timestamp();
  RETURN FOUND;
END;
$$;
ALTER FUNCTION app.fn_outbox_ack(uuid,uuid,uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_outbox_ack(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_outbox_ack(uuid,uuid,uuid) TO aiws_app;

CREATE OR REPLACE FUNCTION app.fn_outbox_fail(
  p_tenant uuid, p_event uuid, p_token uuid, p_error_code text
)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE v_status text;
BEGIN
  IF NOT app.fn_outbox_service_actor_allows(p_tenant) THEN
    RAISE EXCEPTION 'outbox service actor is not authorized for Tenant' USING ERRCODE = '42501';
  END IF;
  UPDATE app.transactional_outbox
     SET status=CASE WHEN attempts >= max_attempts THEN 'dead' ELSE 'failed' END,
         next_attempt_at=CASE
           WHEN attempts >= max_attempts THEN next_attempt_at
           ELSE now() + make_interval(secs => LEAST(900, 30 * power(2, LEAST(5, GREATEST(0, attempts-1))))::integer)
         END,
         last_error=CASE WHEN p_error_code ~ '^[A-Za-z][A-Za-z0-9_]{0,63}$'
                         THEN p_error_code ELSE 'delivery_error' END,
         locked_by=NULL, claim_token=NULL, lease_until=NULL
   WHERE id=p_event AND tenant_id=p_tenant
     AND status='delivering' AND claim_token=p_token
     AND lease_until > statement_timestamp()
  RETURNING status INTO v_status;
  RETURN v_status;
END;
$$;
ALTER FUNCTION app.fn_outbox_fail(uuid,uuid,uuid,text) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_outbox_fail(uuid,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_outbox_fail(uuid,uuid,uuid,text) TO aiws_app;

-- Keep event identity/payload immutable and expose only delivery-state columns
-- for runtime UPDATE. INSERT remains available to TX-2 producers under the
-- pre-existing tenant/workspace RLS policy; DELETE is never a worker operation.
CREATE OR REPLACE FUNCTION app.fn_guard_outbox_event_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_temp
AS $$
BEGIN
  IF ROW(NEW.id, NEW.tenant_id, NEW.workspace_id, NEW.event_type, NEW.payload,
         NEW.max_attempts, NEW.created_in_operation, NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.tenant_id, OLD.workspace_id, OLD.event_type, OLD.payload,
         OLD.max_attempts, OLD.created_in_operation, OLD.created_at) THEN
    RAISE EXCEPTION 'outbox event identity and payload are immutable' USING ERRCODE = '55000';
  END IF;
  IF OLD.status IN ('delivered','dead') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'delivered/dead outbox rows are terminal' USING ERRCODE = '55000';
  END IF;
  IF NEW.status NOT IN ('pending','delivering','delivered','failed','dead') THEN
    RAISE EXCEPTION 'invalid outbox delivery state' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION app.fn_guard_outbox_event_immutable() OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_guard_outbox_event_immutable() FROM PUBLIC, aiws_app,
  aiws_operator, aiws_readonly, aiws_grant_admin;
DROP TRIGGER IF EXISTS outbox_event_immutable ON app.transactional_outbox;
CREATE TRIGGER outbox_event_immutable
  BEFORE UPDATE ON app.transactional_outbox
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_outbox_event_immutable();

GRANT SELECT ON app.transactional_outbox TO aiws_app;
REVOKE DELETE, UPDATE ON app.transactional_outbox FROM aiws_app;

-- Do not expose registry helpers or trigger functions as a general API.
REVOKE ALL ON FUNCTION app.fn_guard_outbox_service_actor() FROM aiws_app, aiws_operator,
  aiws_readonly, aiws_grant_admin;
REVOKE ALL ON FUNCTION app.fn_reject_service_actor_membership() FROM aiws_app, aiws_operator,
  aiws_readonly, aiws_grant_admin;
