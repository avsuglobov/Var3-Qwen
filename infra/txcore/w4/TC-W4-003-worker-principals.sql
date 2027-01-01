-- TC-W4-003 — scoped service principals for trusted background workers/webhooks.
-- Additive W-4 acceptance extension. Immutable TC-0101..TC-0108 and v1.5.1
-- reference slices remain untouched. Applied only to disposable PG16/PG17
-- clusters by the W-4 acceptance workflow; production requires a separate
-- owner-approved deployment plan and provisioning ceremony.
--
-- Service actors are NOT app.users and receive no synthetic membership rows.
-- Each principal is immutable to one Tenant+Workspace and one actor type.
-- Revocation increments generation; command transactions hold FOR SHARE on
-- the principal row, so revoke serializes behind an in-flight TX-2 commit.
-- The TAC canonical v1 byte contract is unchanged: the signed actor UUID is
-- resolved to a user OR an active service principal by this DB function.
-- These Workspace-scoped inbound principals are intentionally distinct from
-- SECURITY OX-0001's Tenant-scoped Outbox delivery actors. They do not create
-- app.users rows or Tenant/Workspace memberships and cannot claim/deliver Outbox.

CREATE TABLE app.worker_principals (
  principal_id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  workspace_id uuid NOT NULL,
  principal_type text NOT NULL CHECK (principal_type IN ('worker', 'webhook')),
  tac_key_id text NOT NULL UNIQUE REFERENCES app.actor_context_keys(key_id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  generation bigint NOT NULL DEFAULT 1 CHECK (generation > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CONSTRAINT worker_principal_scope_fk FOREIGN KEY (workspace_id, tenant_id)
    REFERENCES app.workspaces(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT worker_principal_state_ck CHECK (
    (status = 'active' AND revoked_at IS NULL) OR
    (status = 'revoked' AND revoked_at IS NOT NULL)
  ),
  CONSTRAINT worker_principal_expiry_ck CHECK (expires_at > created_at)
);
CREATE INDEX worker_principals_scope_idx
  ON app.worker_principals(tenant_id, workspace_id, status, expires_at);

-- The scope and actor type are immutable. Rotation creates a new principal;
-- revocation is terminal and never edits the grant in place.
CREATE OR REPLACE FUNCTION app.fn_guard_worker_principal_identity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'worker principal records are retained; revoke instead of delete'
      USING ERRCODE = '55000';
  END IF;
  IF NEW.principal_id IS DISTINCT FROM OLD.principal_id
     OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
     OR NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
     OR NEW.principal_type IS DISTINCT FROM OLD.principal_type
     OR NEW.tac_key_id IS DISTINCT FROM OLD.tac_key_id
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
     OR OLD.status <> 'active'
     OR NEW.status <> 'revoked'
     OR NEW.revoked_at IS NULL
     OR NEW.generation <> OLD.generation + 1 THEN
    RAISE EXCEPTION 'worker identity is immutable; only active -> revoked is permitted'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION app.fn_guard_worker_principal_identity() OWNER TO aiws_migrator;
REVOKE ALL ON FUNCTION app.fn_guard_worker_principal_identity() FROM PUBLIC;
CREATE TRIGGER worker_principal_identity_immutable
  BEFORE UPDATE OR DELETE ON app.worker_principals
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_worker_principal_identity();

-- Cursor state is part of the same TX-2 commit as Inbox and domain records.
-- Epoch changes (e.g. IMAP UIDVALIDITY reset) are rejected until an explicit
-- operator reset; stale deliveries within an epoch cannot regress the cursor.
CREATE TABLE app.worker_source_cursors (
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  workspace_id uuid NOT NULL,
  provider text NOT NULL CHECK (provider IN ('imap', 'telegram')),
  account_key text NOT NULL CHECK (char_length(account_key) BETWEEN 1 AND 1000),
  cursor_epoch text NOT NULL,
  cursor_order bigint NOT NULL CHECK (cursor_order >= 0),
  cursor_value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, provider, account_key),
  CONSTRAINT worker_cursor_scope_fk FOREIGN KEY (workspace_id, tenant_id)
    REFERENCES app.workspaces(id, tenant_id) ON DELETE RESTRICT
);
ALTER TABLE app.worker_source_cursors ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.worker_source_cursors FORCE ROW LEVEL SECURITY;
ALTER TABLE app.worker_source_cursors OWNER TO aiws_migrator;
GRANT SELECT, INSERT, UPDATE ON app.worker_source_cursors TO aiws_app;

-- Telegram chat identity is provider-scoped and must deduplicate concurrent
-- first-contact creation. Existing duplicate legacy values fail this extension
-- closed rather than being silently merged.
DO $telegram_contact_preflight$
BEGIN
  IF EXISTS (
    SELECT 1 FROM app.contacts
     WHERE data->>'telegram_chat_id' IS NOT NULL
     GROUP BY workspace_id, data->>'telegram_chat_id'
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'duplicate Telegram chat identities exist; reconcile before W4-003';
  END IF;
END
$telegram_contact_preflight$;
CREATE UNIQUE INDEX contacts_telegram_chat_id_uk
  ON app.contacts(workspace_id, (data->>'telegram_chat_id'))
  WHERE data->>'telegram_chat_id' IS NOT NULL;
ALTER TABLE app.contacts DROP CONSTRAINT contacts_contact_meaning;
ALTER TABLE app.contacts ADD CONSTRAINT contacts_contact_meaning
  CHECK (email IS NOT NULL OR phone IS NOT NULL OR telegram_username IS NOT NULL
         OR data->>'telegram_chat_id' IS NOT NULL) NOT VALID;

ALTER TABLE app.worker_principals ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.worker_principals FORCE ROW LEVEL SECURITY;
ALTER TABLE app.worker_principals OWNER TO aiws_migrator;
REVOKE ALL ON app.worker_principals FROM PUBLIC, aiws_app, aiws_readonly, aiws_operator;
GRANT SELECT, INSERT, UPDATE ON app.worker_principals TO aiws_rls_helper;
GRANT SELECT ON app.tenant_control, app.workspace_control TO aiws_rls_helper;
GRANT UPDATE (enabled, retired_at) ON app.actor_context_keys TO aiws_rls_helper;
GRANT INSERT ON app.audit_events TO aiws_rls_helper;

-- RLS predicate: a service actor sees/writes only rows belonging to its exact
-- immutable Tenant+Workspace grant. NULL workspace rows never match.
CREATE OR REPLACE FUNCTION app.fn_worker_scope_allows(p_tenant uuid, p_workspace uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT p_tenant IS NOT NULL AND p_workspace IS NOT NULL
     AND p_tenant = app.fn_session_tenant_id()
     AND p_workspace = app.fn_session_workspace_id()
     AND EXISTS (SELECT 1 FROM app.tenant_control tc WHERE tc.tenant_id=p_tenant AND tc.status='active')
     AND EXISTS (SELECT 1 FROM app.workspace_control wc WHERE wc.workspace_id=p_workspace AND wc.tenant_id=p_tenant AND wc.status='active')
     AND EXISTS (
       SELECT 1 FROM app.worker_principals wp
        WHERE wp.principal_id = app.fn_session_actor_id()
          AND wp.tenant_id = p_tenant
          AND wp.workspace_id = p_workspace
          AND wp.status = 'active'
          AND wp.revoked_at IS NULL
          AND wp.expires_at > now()
          AND EXISTS (
            SELECT 1 FROM app.actor_context_keys k
             WHERE k.key_id = wp.tac_key_id AND k.enabled AND k.retired_at IS NULL
          )
     )
$$;
ALTER FUNCTION app.fn_worker_scope_allows(uuid, uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_scope_allows(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_worker_scope_allows(uuid, uuid) TO aiws_app;

-- Called immediately after TAC establishment in BOTH TX-1 and TX-2.
-- FOR SHARE serializes revocation against the whole business transaction.
CREATE OR REPLACE FUNCTION app.fn_worker_assert_active(
  p_principal uuid, p_tenant uuid, p_workspace uuid
)
RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE v_generation bigint;
BEGIN
  IF p_principal IS DISTINCT FROM app.fn_session_actor_id()
     OR p_tenant IS DISTINCT FROM app.fn_session_tenant_id()
     OR p_workspace IS DISTINCT FROM app.fn_session_workspace_id()
     OR app.fn_session_scope() IS DISTINCT FROM 'workspace' THEN
    RAISE EXCEPTION 'worker TAC scope does not match the established session'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app.tenant_control tc WHERE tc.tenant_id=p_tenant AND tc.status='active')
     OR NOT EXISTS (SELECT 1 FROM app.workspace_control wc WHERE wc.workspace_id=p_workspace AND wc.tenant_id=p_tenant AND wc.status='active') THEN
    RAISE EXCEPTION 'worker Tenant or Workspace is not active'
      USING ERRCODE = '42501';
  END IF;
  SELECT wp.generation INTO v_generation
    FROM app.worker_principals wp
    JOIN app.actor_context_keys k
      ON k.key_id = wp.tac_key_id AND k.enabled AND k.retired_at IS NULL
   WHERE wp.principal_id = p_principal
     AND wp.tenant_id = p_tenant
     AND wp.workspace_id = p_workspace
     AND wp.status = 'active'
     AND wp.revoked_at IS NULL
     AND wp.expires_at > now()
   FOR SHARE OF wp, k;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'worker principal is expired or revoked'
      USING ERRCODE = '42501';
  END IF;
  RETURN v_generation;
END;
$$;
ALTER FUNCTION app.fn_worker_assert_active(uuid, uuid, uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_assert_active(uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_worker_assert_active(uuid, uuid, uuid) TO aiws_app;

-- Actor type is derived from the DB grant, never from a caller-settable field.
CREATE OR REPLACE FUNCTION app.fn_session_actor_type()
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM app.worker_principals wp
       WHERE wp.principal_id = app.fn_session_actor_id()
         AND wp.tenant_id = app.fn_session_tenant_id()
         AND wp.workspace_id = app.fn_session_workspace_id()
         AND wp.status = 'active' AND wp.revoked_at IS NULL
         AND wp.expires_at > now()
         AND EXISTS (SELECT 1 FROM app.actor_context_keys k WHERE k.key_id=wp.tac_key_id AND k.enabled AND k.retired_at IS NULL)
    ) THEN (
      SELECT wp.principal_type FROM app.worker_principals wp
       WHERE wp.principal_id = app.fn_session_actor_id()
         AND wp.tenant_id = app.fn_session_tenant_id()
         AND wp.workspace_id = app.fn_session_workspace_id()
         AND wp.status = 'active' AND wp.revoked_at IS NULL
         AND wp.expires_at > now()
         AND EXISTS (SELECT 1 FROM app.actor_context_keys k WHERE k.key_id=wp.tac_key_id AND k.enabled AND k.retired_at IS NULL)
    )
    WHEN EXISTS (
      SELECT 1 FROM app.users u
       WHERE u.id = app.fn_session_actor_id() AND u.status = 'active'
    ) THEN 'user'
    ELSE NULL
  END
$$;
ALTER FUNCTION app.fn_session_actor_type() OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_session_actor_type() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_session_actor_type() TO aiws_app;

-- Only polling workers may mutate provider cursors. Webhook principals can
-- ingest a delivery but cannot move long-poll cursors or suppress later events.
CREATE OR REPLACE FUNCTION app.fn_worker_poll_scope_allows(p_tenant uuid, p_workspace uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT app.fn_worker_scope_allows(p_tenant, p_workspace)
     AND app.fn_session_actor_type() = 'worker'
$$;
ALTER FUNCTION app.fn_worker_poll_scope_allows(uuid, uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_poll_scope_allows(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_worker_poll_scope_allows(uuid, uuid) TO aiws_app;

-- Preserve the exact TAC v1 canonical bytes/signature/nonce/session contract.
-- Only the trusted identity resolver is widened from active users to active,
-- exact-scope service principals. The caller cannot choose actor_type.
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

  -- A key ID registered to a service principal is reserved permanently for
  -- that principal. It can never authenticate a human/user actor.
  IF EXISTS (SELECT 1 FROM app.worker_principals wp WHERE wp.tac_key_id = p_key_id) THEN
    IF NOT EXISTS (
      SELECT 1 FROM app.worker_principals wp
       WHERE wp.principal_id = p_actor
         AND wp.tenant_id = p_tenant
         AND wp.workspace_id = p_workspace
         AND wp.tac_key_id = p_key_id
         AND wp.status = 'active'
         AND wp.revoked_at IS NULL
         AND wp.expires_at > now()
         AND p_scope = 'workspace'
    ) THEN
      RAISE EXCEPTION 'fn_actor_establish: worker TAC key is not authorized for this exact service principal'
        USING ERRCODE = '42501';
    END IF;
  ELSIF NOT EXISTS (
    SELECT 1 FROM app.users u WHERE u.id = p_actor AND u.status = 'active'
  ) THEN
    RAISE EXCEPTION 'fn_actor_establish: actor is not an active user or scoped service principal'
      USING ERRCODE = '42501';
  END IF;

  DELETE FROM app.actor_context_nonces WHERE expires_at < now() - interval '10 minutes';
  DELETE FROM app.actor_sessions WHERE expires_at < now() - interval '10 minutes';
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
      actor_id = EXCLUDED.actor_id,
      tenant_id = EXCLUDED.tenant_id,
      workspace_id = EXCLUDED.workspace_id,
      scope = EXCLUDED.scope,
      established_at = now(),
      expires_at = EXCLUDED.expires_at,
      nonce = EXCLUDED.nonce;
  RETURN true;
END;
$$;
ALTER FUNCTION app.fn_actor_establish(text, text, timestamptz, uuid, uuid, uuid, text, text)
  OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_actor_establish(text, text, timestamptz, uuid, uuid, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_actor_establish(text, text, timestamptz, uuid, uuid, uuid, text, text) TO aiws_app;

-- A second permissive policy is deliberately used instead of editing the
-- immutable v1.5.1 policy generator. It grants no tenant-wide rows and no
-- membership/user/account tables: only rows carrying the exact Workspace.
DO $worker_policies$
DECLARE r record;
BEGIN
  -- Read surface: only the operation protocol and inbound domain tables.
  FOR r IN
    SELECT unnest(ARRAY[
      'operations', 'operation_receipts', 'transactional_inbox',
      'contacts', 'leads', 'conversations', 'messages',
      'email_messages', 'channel_messages'
    ]) AS table_name
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS worker_workspace_app ON app.%I', r.table_name);
    EXECUTE format('DROP POLICY IF EXISTS worker_workspace_select ON app.%I', r.table_name);
    EXECUTE format(
      'CREATE POLICY worker_workspace_select ON app.%I FOR SELECT TO aiws_app USING (app.fn_worker_scope_allows(tenant_id, workspace_id))',
      r.table_name
    );
  END LOOP;

  -- Insert surface: transactional protocol, inbound domain and append-only
  -- audit/outbox records. No direct delivery/read/update of the Outbox.
  FOR r IN
    SELECT unnest(ARRAY[
      'operations', 'operation_receipts', 'transactional_inbox',
      'transactional_outbox', 'audit_events', 'contacts', 'leads',
      'conversations', 'messages', 'email_messages', 'channel_messages'
    ]) AS table_name
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS worker_workspace_app ON app.%I', r.table_name);
    EXECUTE format('DROP POLICY IF EXISTS worker_workspace_insert ON app.%I', r.table_name);
    EXECUTE format(
      'CREATE POLICY worker_workspace_insert ON app.%I FOR INSERT TO aiws_app WITH CHECK (app.fn_worker_scope_allows(tenant_id, workspace_id))',
      r.table_name
    );
  END LOOP;

  -- Update surface: operation lifecycle, inbox apply state, idempotent
  -- contact/lead/conversation upserts and provider-record foreign-key links.
  FOR r IN
    SELECT unnest(ARRAY[
      'operations', 'transactional_inbox', 'contacts', 'leads',
      'conversations', 'email_messages', 'channel_messages'
    ]) AS table_name
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS worker_workspace_app ON app.%I', r.table_name);
    EXECUTE format('DROP POLICY IF EXISTS worker_workspace_update ON app.%I', r.table_name);
    EXECUTE format(
      'CREATE POLICY worker_workspace_update ON app.%I FOR UPDATE TO aiws_app USING (app.fn_worker_scope_allows(tenant_id, workspace_id)) WITH CHECK (app.fn_worker_scope_allows(tenant_id, workspace_id))',
      r.table_name
    );
  END LOOP;
END
$worker_policies$;

-- Polling cursors are not visible or writable to webhooks. No DELETE policy
-- exists for any worker-owned table.
DROP POLICY IF EXISTS worker_source_cursor_app ON app.worker_source_cursors;
DROP POLICY IF EXISTS worker_source_cursor_select ON app.worker_source_cursors;
CREATE POLICY worker_source_cursor_select ON app.worker_source_cursors
  FOR SELECT TO aiws_app
  USING (app.fn_worker_poll_scope_allows(tenant_id, workspace_id));
DROP POLICY IF EXISTS worker_source_cursor_insert ON app.worker_source_cursors;
CREATE POLICY worker_source_cursor_insert ON app.worker_source_cursors
  FOR INSERT TO aiws_app
  WITH CHECK (app.fn_worker_poll_scope_allows(tenant_id, workspace_id));
DROP POLICY IF EXISTS worker_source_cursor_update ON app.worker_source_cursors;
CREATE POLICY worker_source_cursor_update ON app.worker_source_cursors
  FOR UPDATE TO aiws_app
  USING (app.fn_worker_poll_scope_allows(tenant_id, workspace_id))
  WITH CHECK (app.fn_worker_poll_scope_allows(tenant_id, workspace_id));

-- Control rows are readable/lockable as TX fencing inputs but never writable.
DROP POLICY IF EXISTS worker_tenant_control_read ON app.tenant_control;
CREATE POLICY worker_tenant_control_read ON app.tenant_control
  FOR SELECT TO aiws_app
  USING (app.fn_worker_scope_allows(tenant_id, app.fn_session_workspace_id()));
DROP POLICY IF EXISTS worker_tenant_control_lock ON app.tenant_control;
CREATE POLICY worker_tenant_control_lock ON app.tenant_control
  FOR UPDATE TO aiws_app
  USING (app.fn_worker_scope_allows(tenant_id, app.fn_session_workspace_id()))
  WITH CHECK (false);

DROP POLICY IF EXISTS worker_workspace_control_read ON app.workspace_control;
CREATE POLICY worker_workspace_control_read ON app.workspace_control
  FOR SELECT TO aiws_app
  USING (app.fn_worker_scope_allows(tenant_id, workspace_id));
DROP POLICY IF EXISTS worker_workspace_control_lock ON app.workspace_control;
CREATE POLICY worker_workspace_control_lock ON app.workspace_control
  FOR UPDATE TO aiws_app
  USING (app.fn_worker_scope_allows(tenant_id, workspace_id))
  WITH CHECK (false);

-- Provision/revoke are DBA-only SECURITY DEFINER operations, not runtime API.
-- No principal secret is stored here; TAC signing keys remain in the existing
-- separately provisioned actor_context_keys/keyring process.
CREATE OR REPLACE FUNCTION app.fn_worker_principal_create(
  p_principal uuid, p_tenant uuid, p_workspace uuid,
  p_type text, p_key_id text, p_expires_at timestamptz
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  IF session_user <> 'postgres' THEN
    RAISE EXCEPTION 'worker principal provisioning requires the approved database administrator'
      USING ERRCODE = '42501';
  END IF;
  IF p_principal IS NULL OR p_tenant IS NULL OR p_workspace IS NULL
     OR p_type NOT IN ('worker', 'webhook')
     OR p_key_id IS NULL
     OR (p_type = 'worker' AND p_key_id !~ '^tac-[0-9]{6}-inbound-worker-[0-9]+$')
     OR (p_type = 'webhook' AND p_key_id !~ '^tac-[0-9]{6}-inbound-webhook-[0-9]+$')
     OR NOT EXISTS (
       SELECT 1 FROM app.actor_context_keys k
        WHERE k.key_id = p_key_id AND k.enabled AND k.retired_at IS NULL
     )
     OR p_expires_at <= now()
     OR NOT EXISTS (SELECT 1 FROM app.tenant_control tc WHERE tc.tenant_id=p_tenant AND tc.status='active')
     OR NOT EXISTS (SELECT 1 FROM app.workspace_control wc WHERE wc.workspace_id=p_workspace AND wc.tenant_id=p_tenant AND wc.status='active')
     OR EXISTS (SELECT 1 FROM app.users WHERE id = p_principal) THEN
    RAISE EXCEPTION 'invalid service principal identity, type, or expiry'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO app.worker_principals
    (principal_id, tenant_id, workspace_id, principal_type, tac_key_id, expires_at)
  VALUES (p_principal, p_tenant, p_workspace, p_type, p_key_id, p_expires_at);
  INSERT INTO app.audit_events
    (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
  VALUES
    (p_tenant, p_workspace, 'system', NULL, 'worker_principal.created',
     'worker_principal', p_principal,
     jsonb_build_object('principal_type', p_type, 'tac_key_id', p_key_id, 'expires_at', p_expires_at));
  RETURN p_principal;
END;
$$;
ALTER FUNCTION app.fn_worker_principal_create(uuid, uuid, uuid, text, text, timestamptz)
  OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_principal_create(uuid, uuid, uuid, text, text, timestamptz) FROM PUBLIC, aiws_app;

CREATE OR REPLACE FUNCTION app.fn_worker_principal_revoke(p_principal uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE v_row record;
BEGIN
  IF session_user <> 'postgres' THEN
    RAISE EXCEPTION 'worker principal revocation requires the approved database administrator'
      USING ERRCODE = '42501';
  END IF;
  UPDATE app.worker_principals
     SET status = 'revoked', revoked_at = now(), generation = generation + 1
   WHERE principal_id = p_principal AND status = 'active' AND revoked_at IS NULL
  RETURNING tenant_id, workspace_id, principal_type, tac_key_id INTO v_row;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  -- Retire the dedicated signing key atomically with the grant. A running
  -- process holding the keyring cannot authenticate after this transaction.
  UPDATE app.actor_context_keys
     SET enabled = false, retired_at = COALESCE(retired_at, now())
   WHERE key_id = v_row.tac_key_id;

  INSERT INTO app.audit_events
    (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
  VALUES
    (v_row.tenant_id, v_row.workspace_id, 'system', NULL, 'worker_principal.revoked',
     'worker_principal', p_principal,
     jsonb_build_object('principal_type', v_row.principal_type, 'tac_key_id', v_row.tac_key_id));
  RETURN true;
END;
$$;
ALTER FUNCTION app.fn_worker_principal_revoke(uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_principal_revoke(uuid) FROM PUBLIC, aiws_app;
)
     OR (p_type = 'webhook' AND p_key_id !~ '^tac-[0-9]{6}-webhook-[0-9]+
     OR p_expires_at <= now()
     OR p_expires_at > now() + interval '90 days'
     OR EXISTS (SELECT 1 FROM app.users WHERE id = p_principal) THEN
    RAISE EXCEPTION 'invalid service principal identity, type, or expiry'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO app.worker_principals
    (principal_id, tenant_id, workspace_id, principal_type, tac_key_id, expires_at)
  VALUES (p_principal, p_tenant, p_workspace, p_type, p_key_id, p_expires_at);
  INSERT INTO app.audit_events
    (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
  VALUES
    (p_tenant, p_workspace, 'system', NULL, 'worker_principal.created',
     'worker_principal', p_principal,
     jsonb_build_object('principal_type', p_type, 'tac_key_id', p_key_id, 'expires_at', p_expires_at));
  RETURN p_principal;
END;
$$;
ALTER FUNCTION app.fn_worker_principal_create(uuid, uuid, uuid, text, text, timestamptz)
  OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_principal_create(uuid, uuid, uuid, text, text, timestamptz) FROM PUBLIC, aiws_app;

CREATE OR REPLACE FUNCTION app.fn_worker_principal_revoke(p_principal uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE v_row record;
BEGIN
  IF session_user <> 'postgres' THEN
    RAISE EXCEPTION 'worker principal revocation requires the approved database administrator'
      USING ERRCODE = '42501';
  END IF;
  UPDATE app.worker_principals
     SET status = 'revoked', revoked_at = now(), generation = generation + 1
   WHERE principal_id = p_principal AND status = 'active' AND revoked_at IS NULL
  RETURNING tenant_id, workspace_id, principal_type, tac_key_id INTO v_row;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  -- Retire the dedicated signing key atomically with the grant. A running
  -- process holding the keyring cannot authenticate after this transaction.
  UPDATE app.actor_context_keys
     SET enabled = false, retired_at = COALESCE(retired_at, now())
   WHERE key_id = v_row.tac_key_id;

  INSERT INTO app.audit_events
    (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
  VALUES
    (v_row.tenant_id, v_row.workspace_id, 'system', NULL, 'worker_principal.revoked',
     'worker_principal', p_principal,
     jsonb_build_object('principal_type', v_row.principal_type, 'tac_key_id', v_row.tac_key_id));
  RETURN true;
END;
$$;
ALTER FUNCTION app.fn_worker_principal_revoke(uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_principal_revoke(uuid) FROM PUBLIC, aiws_app;
)
     OR NOT EXISTS (SELECT 1 FROM app.actor_context_keys k WHERE k.key_id = p_key_id AND k.enabled AND k.retired_at IS NULL)
     OR p_expires_at <= now()
     OR p_expires_at > now() + interval '90 days'
     OR EXISTS (SELECT 1 FROM app.users WHERE id = p_principal) THEN
    RAISE EXCEPTION 'invalid service principal identity, type, or expiry'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO app.worker_principals
    (principal_id, tenant_id, workspace_id, principal_type, tac_key_id, expires_at)
  VALUES (p_principal, p_tenant, p_workspace, p_type, p_key_id, p_expires_at);
  INSERT INTO app.audit_events
    (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
  VALUES
    (p_tenant, p_workspace, 'system', NULL, 'worker_principal.created',
     'worker_principal', p_principal,
     jsonb_build_object('principal_type', p_type, 'tac_key_id', p_key_id, 'expires_at', p_expires_at));
  RETURN p_principal;
END;
$$;
ALTER FUNCTION app.fn_worker_principal_create(uuid, uuid, uuid, text, text, timestamptz)
  OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_principal_create(uuid, uuid, uuid, text, text, timestamptz) FROM PUBLIC, aiws_app;

CREATE OR REPLACE FUNCTION app.fn_worker_principal_revoke(p_principal uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE v_row record;
BEGIN
  IF session_user <> 'postgres' THEN
    RAISE EXCEPTION 'worker principal revocation requires the approved database administrator'
      USING ERRCODE = '42501';
  END IF;
  UPDATE app.worker_principals
     SET status = 'revoked', revoked_at = now(), generation = generation + 1
   WHERE principal_id = p_principal AND status = 'active' AND revoked_at IS NULL
  RETURNING tenant_id, workspace_id, principal_type, tac_key_id INTO v_row;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  -- Retire the dedicated signing key atomically with the grant. A running
  -- process holding the keyring cannot authenticate after this transaction.
  UPDATE app.actor_context_keys
     SET enabled = false, retired_at = COALESCE(retired_at, now())
   WHERE key_id = v_row.tac_key_id;

  INSERT INTO app.audit_events
    (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
  VALUES
    (v_row.tenant_id, v_row.workspace_id, 'system', NULL, 'worker_principal.revoked',
     'worker_principal', p_principal,
     jsonb_build_object('principal_type', v_row.principal_type, 'tac_key_id', v_row.tac_key_id));
  RETURN true;
END;
$$;
ALTER FUNCTION app.fn_worker_principal_revoke(uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_principal_revoke(uuid) FROM PUBLIC, aiws_app;
)
     OR (p_type = 'webhook' AND p_key_id !~ '^tac-[0-9]{6}-inbound-webhook-[0-9]+
     OR p_expires_at > now() + interval '90 days'
     OR NOT EXISTS (SELECT 1 FROM app.tenant_control tc WHERE tc.tenant_id=p_tenant AND tc.status='active')
     OR NOT EXISTS (SELECT 1 FROM app.workspace_control wc WHERE wc.workspace_id=p_workspace AND wc.tenant_id=p_tenant AND wc.status='active')
     OR EXISTS (SELECT 1 FROM app.users WHERE id = p_principal) THEN
    RAISE EXCEPTION 'invalid service principal identity, type, or expiry'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO app.worker_principals
    (principal_id, tenant_id, workspace_id, principal_type, tac_key_id, expires_at)
  VALUES (p_principal, p_tenant, p_workspace, p_type, p_key_id, p_expires_at);
  INSERT INTO app.audit_events
    (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
  VALUES
    (p_tenant, p_workspace, 'system', NULL, 'worker_principal.created',
     'worker_principal', p_principal,
     jsonb_build_object('principal_type', p_type, 'tac_key_id', p_key_id, 'expires_at', p_expires_at));
  RETURN p_principal;
END;
$$;
ALTER FUNCTION app.fn_worker_principal_create(uuid, uuid, uuid, text, text, timestamptz)
  OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_principal_create(uuid, uuid, uuid, text, text, timestamptz) FROM PUBLIC, aiws_app;

CREATE OR REPLACE FUNCTION app.fn_worker_principal_revoke(p_principal uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE v_row record;
BEGIN
  IF session_user <> 'postgres' THEN
    RAISE EXCEPTION 'worker principal revocation requires the approved database administrator'
      USING ERRCODE = '42501';
  END IF;
  UPDATE app.worker_principals
     SET status = 'revoked', revoked_at = now(), generation = generation + 1
   WHERE principal_id = p_principal AND status = 'active' AND revoked_at IS NULL
  RETURNING tenant_id, workspace_id, principal_type, tac_key_id INTO v_row;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  -- Retire the dedicated signing key atomically with the grant. A running
  -- process holding the keyring cannot authenticate after this transaction.
  UPDATE app.actor_context_keys
     SET enabled = false, retired_at = COALESCE(retired_at, now())
   WHERE key_id = v_row.tac_key_id;

  INSERT INTO app.audit_events
    (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
  VALUES
    (v_row.tenant_id, v_row.workspace_id, 'system', NULL, 'worker_principal.revoked',
     'worker_principal', p_principal,
     jsonb_build_object('principal_type', v_row.principal_type, 'tac_key_id', v_row.tac_key_id));
  RETURN true;
END;
$$;
ALTER FUNCTION app.fn_worker_principal_revoke(uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_principal_revoke(uuid) FROM PUBLIC, aiws_app;
)
     OR (p_type = 'webhook' AND p_key_id !~ '^tac-[0-9]{6}-webhook-[0-9]+
     OR p_expires_at <= now()
     OR p_expires_at > now() + interval '90 days'
     OR EXISTS (SELECT 1 FROM app.users WHERE id = p_principal) THEN
    RAISE EXCEPTION 'invalid service principal identity, type, or expiry'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO app.worker_principals
    (principal_id, tenant_id, workspace_id, principal_type, tac_key_id, expires_at)
  VALUES (p_principal, p_tenant, p_workspace, p_type, p_key_id, p_expires_at);
  INSERT INTO app.audit_events
    (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
  VALUES
    (p_tenant, p_workspace, 'system', NULL, 'worker_principal.created',
     'worker_principal', p_principal,
     jsonb_build_object('principal_type', p_type, 'tac_key_id', p_key_id, 'expires_at', p_expires_at));
  RETURN p_principal;
END;
$$;
ALTER FUNCTION app.fn_worker_principal_create(uuid, uuid, uuid, text, text, timestamptz)
  OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_principal_create(uuid, uuid, uuid, text, text, timestamptz) FROM PUBLIC, aiws_app;

CREATE OR REPLACE FUNCTION app.fn_worker_principal_revoke(p_principal uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE v_row record;
BEGIN
  IF session_user <> 'postgres' THEN
    RAISE EXCEPTION 'worker principal revocation requires the approved database administrator'
      USING ERRCODE = '42501';
  END IF;
  UPDATE app.worker_principals
     SET status = 'revoked', revoked_at = now(), generation = generation + 1
   WHERE principal_id = p_principal AND status = 'active' AND revoked_at IS NULL
  RETURNING tenant_id, workspace_id, principal_type, tac_key_id INTO v_row;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  -- Retire the dedicated signing key atomically with the grant. A running
  -- process holding the keyring cannot authenticate after this transaction.
  UPDATE app.actor_context_keys
     SET enabled = false, retired_at = COALESCE(retired_at, now())
   WHERE key_id = v_row.tac_key_id;

  INSERT INTO app.audit_events
    (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
  VALUES
    (v_row.tenant_id, v_row.workspace_id, 'system', NULL, 'worker_principal.revoked',
     'worker_principal', p_principal,
     jsonb_build_object('principal_type', v_row.principal_type, 'tac_key_id', v_row.tac_key_id));
  RETURN true;
END;
$$;
ALTER FUNCTION app.fn_worker_principal_revoke(uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_principal_revoke(uuid) FROM PUBLIC, aiws_app;
)
     OR NOT EXISTS (SELECT 1 FROM app.actor_context_keys k WHERE k.key_id = p_key_id AND k.enabled AND k.retired_at IS NULL)
     OR p_expires_at <= now()
     OR p_expires_at > now() + interval '90 days'
     OR EXISTS (SELECT 1 FROM app.users WHERE id = p_principal) THEN
    RAISE EXCEPTION 'invalid service principal identity, type, or expiry'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO app.worker_principals
    (principal_id, tenant_id, workspace_id, principal_type, tac_key_id, expires_at)
  VALUES (p_principal, p_tenant, p_workspace, p_type, p_key_id, p_expires_at);
  INSERT INTO app.audit_events
    (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
  VALUES
    (p_tenant, p_workspace, 'system', NULL, 'worker_principal.created',
     'worker_principal', p_principal,
     jsonb_build_object('principal_type', p_type, 'tac_key_id', p_key_id, 'expires_at', p_expires_at));
  RETURN p_principal;
END;
$$;
ALTER FUNCTION app.fn_worker_principal_create(uuid, uuid, uuid, text, text, timestamptz)
  OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_principal_create(uuid, uuid, uuid, text, text, timestamptz) FROM PUBLIC, aiws_app;

CREATE OR REPLACE FUNCTION app.fn_worker_principal_revoke(p_principal uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE v_row record;
BEGIN
  IF session_user <> 'postgres' THEN
    RAISE EXCEPTION 'worker principal revocation requires the approved database administrator'
      USING ERRCODE = '42501';
  END IF;
  UPDATE app.worker_principals
     SET status = 'revoked', revoked_at = now(), generation = generation + 1
   WHERE principal_id = p_principal AND status = 'active' AND revoked_at IS NULL
  RETURNING tenant_id, workspace_id, principal_type, tac_key_id INTO v_row;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  -- Retire the dedicated signing key atomically with the grant. A running
  -- process holding the keyring cannot authenticate after this transaction.
  UPDATE app.actor_context_keys
     SET enabled = false, retired_at = COALESCE(retired_at, now())
   WHERE key_id = v_row.tac_key_id;

  INSERT INTO app.audit_events
    (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
  VALUES
    (v_row.tenant_id, v_row.workspace_id, 'system', NULL, 'worker_principal.revoked',
     'worker_principal', p_principal,
     jsonb_build_object('principal_type', v_row.principal_type, 'tac_key_id', v_row.tac_key_id));
  RETURN true;
END;
$$;
ALTER FUNCTION app.fn_worker_principal_revoke(uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_principal_revoke(uuid) FROM PUBLIC, aiws_app;
)
     OR NOT EXISTS (
       SELECT 1 FROM app.actor_context_keys k
        WHERE k.key_id = p_key_id AND k.enabled AND k.retired_at IS NULL
     )
     OR p_expires_at <= now()
     OR p_expires_at > now() + interval '90 days'
     OR NOT EXISTS (SELECT 1 FROM app.tenant_control tc WHERE tc.tenant_id=p_tenant AND tc.status='active')
     OR NOT EXISTS (SELECT 1 FROM app.workspace_control wc WHERE wc.workspace_id=p_workspace AND wc.tenant_id=p_tenant AND wc.status='active')
     OR EXISTS (SELECT 1 FROM app.users WHERE id = p_principal) THEN
    RAISE EXCEPTION 'invalid service principal identity, type, or expiry'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO app.worker_principals
    (principal_id, tenant_id, workspace_id, principal_type, tac_key_id, expires_at)
  VALUES (p_principal, p_tenant, p_workspace, p_type, p_key_id, p_expires_at);
  INSERT INTO app.audit_events
    (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
  VALUES
    (p_tenant, p_workspace, 'system', NULL, 'worker_principal.created',
     'worker_principal', p_principal,
     jsonb_build_object('principal_type', p_type, 'tac_key_id', p_key_id, 'expires_at', p_expires_at));
  RETURN p_principal;
END;
$$;
ALTER FUNCTION app.fn_worker_principal_create(uuid, uuid, uuid, text, text, timestamptz)
  OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_principal_create(uuid, uuid, uuid, text, text, timestamptz) FROM PUBLIC, aiws_app;

CREATE OR REPLACE FUNCTION app.fn_worker_principal_revoke(p_principal uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE v_row record;
BEGIN
  IF session_user <> 'postgres' THEN
    RAISE EXCEPTION 'worker principal revocation requires the approved database administrator'
      USING ERRCODE = '42501';
  END IF;
  UPDATE app.worker_principals
     SET status = 'revoked', revoked_at = now(), generation = generation + 1
   WHERE principal_id = p_principal AND status = 'active' AND revoked_at IS NULL
  RETURNING tenant_id, workspace_id, principal_type, tac_key_id INTO v_row;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  -- Retire the dedicated signing key atomically with the grant. A running
  -- process holding the keyring cannot authenticate after this transaction.
  UPDATE app.actor_context_keys
     SET enabled = false, retired_at = COALESCE(retired_at, now())
   WHERE key_id = v_row.tac_key_id;

  INSERT INTO app.audit_events
    (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
  VALUES
    (v_row.tenant_id, v_row.workspace_id, 'system', NULL, 'worker_principal.revoked',
     'worker_principal', p_principal,
     jsonb_build_object('principal_type', v_row.principal_type, 'tac_key_id', v_row.tac_key_id));
  RETURN true;
END;
$$;
ALTER FUNCTION app.fn_worker_principal_revoke(uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_principal_revoke(uuid) FROM PUBLIC, aiws_app;
)
     OR (p_type = 'webhook' AND p_key_id !~ '^tac-[0-9]{6}-webhook-[0-9]+
     OR p_expires_at <= now()
     OR p_expires_at > now() + interval '90 days'
     OR EXISTS (SELECT 1 FROM app.users WHERE id = p_principal) THEN
    RAISE EXCEPTION 'invalid service principal identity, type, or expiry'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO app.worker_principals
    (principal_id, tenant_id, workspace_id, principal_type, tac_key_id, expires_at)
  VALUES (p_principal, p_tenant, p_workspace, p_type, p_key_id, p_expires_at);
  INSERT INTO app.audit_events
    (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
  VALUES
    (p_tenant, p_workspace, 'system', NULL, 'worker_principal.created',
     'worker_principal', p_principal,
     jsonb_build_object('principal_type', p_type, 'tac_key_id', p_key_id, 'expires_at', p_expires_at));
  RETURN p_principal;
END;
$$;
ALTER FUNCTION app.fn_worker_principal_create(uuid, uuid, uuid, text, text, timestamptz)
  OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_principal_create(uuid, uuid, uuid, text, text, timestamptz) FROM PUBLIC, aiws_app;

CREATE OR REPLACE FUNCTION app.fn_worker_principal_revoke(p_principal uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE v_row record;
BEGIN
  IF session_user <> 'postgres' THEN
    RAISE EXCEPTION 'worker principal revocation requires the approved database administrator'
      USING ERRCODE = '42501';
  END IF;
  UPDATE app.worker_principals
     SET status = 'revoked', revoked_at = now(), generation = generation + 1
   WHERE principal_id = p_principal AND status = 'active' AND revoked_at IS NULL
  RETURNING tenant_id, workspace_id, principal_type, tac_key_id INTO v_row;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  -- Retire the dedicated signing key atomically with the grant. A running
  -- process holding the keyring cannot authenticate after this transaction.
  UPDATE app.actor_context_keys
     SET enabled = false, retired_at = COALESCE(retired_at, now())
   WHERE key_id = v_row.tac_key_id;

  INSERT INTO app.audit_events
    (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
  VALUES
    (v_row.tenant_id, v_row.workspace_id, 'system', NULL, 'worker_principal.revoked',
     'worker_principal', p_principal,
     jsonb_build_object('principal_type', v_row.principal_type, 'tac_key_id', v_row.tac_key_id));
  RETURN true;
END;
$$;
ALTER FUNCTION app.fn_worker_principal_revoke(uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_principal_revoke(uuid) FROM PUBLIC, aiws_app;
)
     OR NOT EXISTS (SELECT 1 FROM app.actor_context_keys k WHERE k.key_id = p_key_id AND k.enabled AND k.retired_at IS NULL)
     OR p_expires_at <= now()
     OR p_expires_at > now() + interval '90 days'
     OR EXISTS (SELECT 1 FROM app.users WHERE id = p_principal) THEN
    RAISE EXCEPTION 'invalid service principal identity, type, or expiry'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO app.worker_principals
    (principal_id, tenant_id, workspace_id, principal_type, tac_key_id, expires_at)
  VALUES (p_principal, p_tenant, p_workspace, p_type, p_key_id, p_expires_at);
  INSERT INTO app.audit_events
    (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
  VALUES
    (p_tenant, p_workspace, 'system', NULL, 'worker_principal.created',
     'worker_principal', p_principal,
     jsonb_build_object('principal_type', p_type, 'tac_key_id', p_key_id, 'expires_at', p_expires_at));
  RETURN p_principal;
END;
$$;
ALTER FUNCTION app.fn_worker_principal_create(uuid, uuid, uuid, text, text, timestamptz)
  OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_principal_create(uuid, uuid, uuid, text, text, timestamptz) FROM PUBLIC, aiws_app;

CREATE OR REPLACE FUNCTION app.fn_worker_principal_revoke(p_principal uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE v_row record;
BEGIN
  IF session_user <> 'postgres' THEN
    RAISE EXCEPTION 'worker principal revocation requires the approved database administrator'
      USING ERRCODE = '42501';
  END IF;
  UPDATE app.worker_principals
     SET status = 'revoked', revoked_at = now(), generation = generation + 1
   WHERE principal_id = p_principal AND status = 'active' AND revoked_at IS NULL
  RETURNING tenant_id, workspace_id, principal_type, tac_key_id INTO v_row;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  -- Retire the dedicated signing key atomically with the grant. A running
  -- process holding the keyring cannot authenticate after this transaction.
  UPDATE app.actor_context_keys
     SET enabled = false, retired_at = COALESCE(retired_at, now())
   WHERE key_id = v_row.tac_key_id;

  INSERT INTO app.audit_events
    (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
  VALUES
    (v_row.tenant_id, v_row.workspace_id, 'system', NULL, 'worker_principal.revoked',
     'worker_principal', p_principal,
     jsonb_build_object('principal_type', v_row.principal_type, 'tac_key_id', v_row.tac_key_id));
  RETURN true;
END;
$$;
ALTER FUNCTION app.fn_worker_principal_revoke(uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_principal_revoke(uuid) FROM PUBLIC, aiws_app;
