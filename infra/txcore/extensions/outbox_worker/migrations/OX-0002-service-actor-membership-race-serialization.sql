-- OX-0002: serialize service-actor registration against membership writes.
-- OX-0001 is checksummed and forward-only; this migration replaces only the
-- trigger functions while preserving the original extension history.

-- A persistent mutex row per actor makes both competing paths lock the same
-- tuple. INSERT .. ON CONFLICT handles first use safely; SELECT FOR UPDATE then
-- serializes all later registration and membership operations for this actor.
CREATE TABLE app.outbox_service_actor_identity_locks (
  actor_id uuid PRIMARY KEY
);
ALTER TABLE app.outbox_service_actor_identity_locks OWNER TO aiws_rls_helper;
REVOKE ALL ON app.outbox_service_actor_identity_locks FROM PUBLIC, aiws_app,
  aiws_operator, aiws_readonly, aiws_grant_admin, aiws_migrator,
  app_login, op_login, op2_login, op3_login, ro_login, bi_login, ga_login, ga2_login;
GRANT INSERT, SELECT, UPDATE (actor_id)
  ON app.outbox_service_actor_identity_locks TO aiws_rls_helper;

CREATE OR REPLACE FUNCTION app.fn_lock_outbox_service_actor_identity(p_actor uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'service actor identity is required' USING ERRCODE = '22023';
  END IF;

  INSERT INTO app.outbox_service_actor_identity_locks(actor_id)
  VALUES (p_actor)
  ON CONFLICT (actor_id) DO NOTHING;

  PERFORM 1
    FROM app.outbox_service_actor_identity_locks
   WHERE actor_id = p_actor
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'service actor identity lock could not be acquired'
      USING ERRCODE = '55000';
  END IF;
END;
$$;
ALTER FUNCTION app.fn_lock_outbox_service_actor_identity(uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_lock_outbox_service_actor_identity(uuid)
  FROM PUBLIC, aiws_app, aiws_operator, aiws_readonly, aiws_grant_admin,
       aiws_migrator, app_login, op_login, op2_login, op3_login, ro_login,
       bi_login, ga_login, ga2_login;

-- Registration takes the identity mutex before checking memberships. A
-- concurrent membership writer must therefore either commit first (and make
-- this check fail) or observe the committed registry row and fail itself.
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

  PERFORM app.fn_lock_outbox_service_actor_identity(NEW.actor_id);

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

-- Membership writes take the same identity mutex before checking the registry.
CREATE OR REPLACE FUNCTION app.fn_reject_service_actor_membership()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  PERFORM app.fn_lock_outbox_service_actor_identity(NEW.user_id);
  IF EXISTS (SELECT 1 FROM app.outbox_service_actors a WHERE a.actor_id = NEW.user_id) THEN
    RAISE EXCEPTION 'registered outbox service actors cannot receive ordinary memberships'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION app.fn_reject_service_actor_membership() OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_reject_service_actor_membership() FROM PUBLIC;

-- Existing OX-0001 triggers keep their bindings to these replaced functions.
