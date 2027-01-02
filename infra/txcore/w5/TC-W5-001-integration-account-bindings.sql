-- TC-W5-001 — Workspace-scoped provider account bindings and RLS-preserving resolver.
-- Additive post-W-4 extension. TC-0101..TC-0108 and their reference slices are immutable.
-- W5 deployment and PG16/PG17 tests are wired through the W-4 acceptance workflow.
-- Apply only after TC-W4-003/004 on disposable PG16/PG17; production needs a separate
-- reviewed deployment plan. No plaintext credentials or external vault locator is returned.

ALTER TABLE app.secret_references
  ADD CONSTRAINT secret_references_id_tenant_integration_uk
  UNIQUE (id, tenant_id, tenant_integration_id);

CREATE TABLE app.tenant_integration_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  workspace_id uuid NOT NULL,
  tenant_integration_id uuid NOT NULL,
  provider text NOT NULL CHECK (provider IN ('imap','telegram')),
  account_key text NOT NULL CHECK (char_length(account_key) BETWEEN 1 AND 300),
  status text NOT NULL DEFAULT 'enabled' CHECK (status IN ('enabled','disabled','revoked')),
  non_secret_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  binding_generation bigint NOT NULL DEFAULT 1 CHECK (binding_generation > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  disabled_at timestamptz,
  revoked_at timestamptz,
  CONSTRAINT integration_accounts_parent_fk
    FOREIGN KEY (tenant_integration_id, tenant_id)
    REFERENCES app.tenant_integrations(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT integration_accounts_workspace_fk
    FOREIGN KEY (workspace_id, tenant_id)
    REFERENCES app.workspaces(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT integration_accounts_id_scope_uk UNIQUE (id, tenant_id, workspace_id),
  CONSTRAINT integration_accounts_provider_key_uk
    UNIQUE (tenant_id, workspace_id, provider, account_key),
  CONSTRAINT integration_accounts_state_ck CHECK (
    (status='enabled' AND disabled_at IS NULL AND revoked_at IS NULL)
    OR (status='disabled' AND disabled_at IS NOT NULL AND revoked_at IS NULL)
    OR (status='revoked' AND revoked_at IS NOT NULL)
  )
);
CREATE INDEX integration_accounts_parent_idx
  ON app.tenant_integration_accounts(tenant_integration_id, status);

CREATE TABLE app.integration_account_secret_refs (
  binding_id uuid NOT NULL,
  tenant_id uuid NOT NULL,
  workspace_id uuid NOT NULL,
  tenant_integration_id uuid NOT NULL,
  secret_reference_id uuid NOT NULL,
  provider text NOT NULL CHECK (provider IN ('imap','telegram')),
  key_version integer NOT NULL CHECK (key_version > 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  retired_at timestamptz,
  PRIMARY KEY (binding_id, secret_reference_id),
  CONSTRAINT account_secret_binding_fk
    FOREIGN KEY (binding_id, tenant_id, workspace_id)
    REFERENCES app.tenant_integration_accounts(id, tenant_id, workspace_id) ON DELETE RESTRICT,
  CONSTRAINT account_secret_reference_fk
    FOREIGN KEY (secret_reference_id, tenant_id, tenant_integration_id)
    REFERENCES app.secret_references(id, tenant_id, tenant_integration_id) ON DELETE RESTRICT,
  CONSTRAINT account_secret_state_ck CHECK (
    (active AND retired_at IS NULL) OR (NOT active AND retired_at IS NOT NULL)
  )
);
CREATE UNIQUE INDEX integration_account_one_active_secret_uk
  ON app.integration_account_secret_refs(binding_id) WHERE active;

CREATE TABLE app.integration_account_cursors (
  binding_id uuid NOT NULL,
  tenant_id uuid NOT NULL,
  workspace_id uuid NOT NULL,
  cursor_kind text NOT NULL CHECK (char_length(cursor_kind) BETWEEN 1 AND 128),
  cursor_epoch text NOT NULL,
  cursor_order bigint NOT NULL CHECK (cursor_order >= 0),
  cursor_value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (binding_id, cursor_kind),
  CONSTRAINT integration_account_cursor_binding_fk
    FOREIGN KEY (binding_id, tenant_id, workspace_id)
    REFERENCES app.tenant_integration_accounts(id, tenant_id, workspace_id) ON DELETE RESTRICT
);

-- A binding may point at a tenant-wide parent or a parent explicitly scoped to
-- this Workspace, never a sibling Workspace. Provider code must match catalog.
CREATE OR REPLACE FUNCTION app.fn_guard_integration_account_binding()
RETURNS trigger LANGUAGE plpgsql SET search_path=app,pg_temp AS $$
DECLARE v_parent_workspace uuid; v_code text;
BEGIN
  SELECT ti.workspace_id, ic.code INTO v_parent_workspace, v_code
    FROM app.tenant_integrations ti
    JOIN app.integration_catalog ic ON ic.id=ti.integration_id
   WHERE ti.id=NEW.tenant_integration_id AND ti.tenant_id=NEW.tenant_id;
  IF NOT FOUND OR (v_parent_workspace IS NOT NULL AND v_parent_workspace <> NEW.workspace_id)
     OR v_code <> NEW.provider THEN
    RAISE EXCEPTION 'integration account does not match parent Tenant/Workspace/provider'
      USING ERRCODE='23514';
  END IF;
  IF TG_OP='UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
       OR NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
       OR NEW.tenant_integration_id IS DISTINCT FROM OLD.tenant_integration_id
       OR NEW.provider IS DISTINCT FROM OLD.provider OR NEW.account_key IS DISTINCT FROM OLD.account_key
       OR NEW.binding_generation NOT IN (OLD.binding_generation, OLD.binding_generation + 1)
       OR (NEW.status <> OLD.status AND NEW.binding_generation <> OLD.binding_generation + 1) THEN
      RAISE EXCEPTION 'integration account identity is immutable; status changes increment generation'
        USING ERRCODE='23514';
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
ALTER FUNCTION app.fn_guard_integration_account_binding() OWNER TO aiws_migrator;
REVOKE ALL ON FUNCTION app.fn_guard_integration_account_binding() FROM PUBLIC;
CREATE TRIGGER integration_account_binding_guard
  BEFORE INSERT OR UPDATE ON app.tenant_integration_accounts
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_integration_account_binding();

-- Secret references and cursor state remain inaccessible to ordinary app SQL.
-- Workers see only account metadata for their exact TAC Workspace.
ALTER TABLE app.tenant_integration_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.tenant_integration_accounts FORCE ROW LEVEL SECURITY;
ALTER TABLE app.integration_account_secret_refs ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.integration_account_secret_refs FORCE ROW LEVEL SECURITY;
ALTER TABLE app.integration_account_cursors ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.integration_account_cursors FORCE ROW LEVEL SECURITY;
ALTER TABLE app.tenant_integration_accounts OWNER TO aiws_migrator;
ALTER TABLE app.integration_account_secret_refs OWNER TO aiws_migrator;
ALTER TABLE app.integration_account_cursors OWNER TO aiws_migrator;
REVOKE ALL ON app.tenant_integration_accounts, app.integration_account_secret_refs,
  app.integration_account_cursors FROM PUBLIC, aiws_app, aiws_readonly, aiws_operator;
GRANT SELECT ON app.tenant_integration_accounts TO aiws_app;
GRANT SELECT ON app.tenant_integrations, app.integration_catalog, app.integration_versions TO aiws_rls_helper;
-- PostgreSQL row-locking SELECT requires UPDATE privilege on at least one column;
-- expose only the inert updated_at column to the NOLOGIN helper role for FOR SHARE.
GRANT UPDATE (updated_at) ON app.tenant_integrations TO aiws_rls_helper;
GRANT SELECT ON app.tenant_integration_accounts, app.integration_account_secret_refs, app.secret_references TO aiws_rls_helper;
GRANT UPDATE ON app.tenant_integration_accounts TO aiws_rls_helper;
GRANT INSERT, UPDATE ON app.integration_account_secret_refs TO aiws_rls_helper;
GRANT SELECT, INSERT, UPDATE ON app.integration_account_cursors TO aiws_app;
GRANT INSERT ON app.audit_events TO aiws_rls_helper;

CREATE POLICY integration_accounts_migrator ON app.tenant_integration_accounts
  FOR ALL TO aiws_migrator USING(true) WITH CHECK(true);
CREATE POLICY integration_account_secret_refs_migrator ON app.integration_account_secret_refs
  FOR ALL TO aiws_migrator USING(true) WITH CHECK(true);
CREATE POLICY integration_account_cursors_migrator ON app.integration_account_cursors
  FOR ALL TO aiws_migrator USING(true) WITH CHECK(true);
CREATE POLICY integration_accounts_worker_read ON app.tenant_integration_accounts
  FOR SELECT TO aiws_app
  USING (app.fn_worker_scope_allows(tenant_id, workspace_id));
CREATE POLICY integration_account_cursors_worker_read ON app.integration_account_cursors
  FOR SELECT TO aiws_app
  USING (app.fn_worker_poll_scope_allows(tenant_id, workspace_id));
CREATE POLICY integration_account_cursors_worker_insert ON app.integration_account_cursors
  FOR INSERT TO aiws_app
  WITH CHECK (app.fn_worker_poll_scope_allows(tenant_id, workspace_id));
CREATE POLICY integration_account_cursors_worker_update ON app.integration_account_cursors
  FOR UPDATE TO aiws_app
  USING (app.fn_worker_poll_scope_allows(tenant_id, workspace_id))
  WITH CHECK (app.fn_worker_poll_scope_allows(tenant_id, workspace_id));

-- This function is the only worker-facing bridge to tenant-scoped secret refs.
-- It verifies the established TAC session, active service principal, exact W-3
-- generation and approved crosswalk, active parent/catalog/version, exact
-- Workspace account binding, and one current key-version reference. It returns
-- the opaque reference UUID only; external_ref and credential bytes never leave
-- the control plane. A separate trusted vault adapter must exchange that UUID
-- for a short-lived audience-bound handle.
CREATE OR REPLACE FUNCTION app.fn_resolve_integration_account(
  p_source_tenant uuid,
  p_source_workspace text,
  p_source_generation bigint,
  p_provider text,
  p_account_key text
)
RETURNS TABLE(
  binding_id uuid,
  tenant_integration_id uuid,
  provider text,
  account_key text,
  binding_generation bigint,
  secret_reference_id uuid,
  key_version integer
)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=app,pg_temp
AS $$
DECLARE v_actor uuid; v_tenant uuid; v_workspace uuid; v_scope text;
        v_binding app.tenant_integration_accounts%ROWTYPE;
        v_ref app.integration_account_secret_refs%ROWTYPE;
BEGIN
  IF NOT pg_has_role(session_user,'aiws_app','member') THEN
    RAISE EXCEPTION 'integration resolver requires the runtime app role' USING ERRCODE='42501';
  END IF;
  SELECT s.actor_id,s.tenant_id,s.workspace_id,s.scope
    INTO v_actor,v_tenant,v_workspace,v_scope
    FROM app.fn_session_context() s;
  IF v_actor IS NULL OR v_scope <> 'workspace' OR v_tenant IS NULL OR v_workspace IS NULL
     OR app.fn_session_actor_type() NOT IN ('worker','webhook') THEN
    RAISE EXCEPTION 'integration resolver requires a live service TAC' USING ERRCODE='42501';
  END IF;
  PERFORM app.fn_worker_assert_active(v_actor,v_tenant,v_workspace);
  IF NOT EXISTS (
    SELECT 1 FROM app.w3_tc_workspace_mappings m
    JOIN app.tenant_control tc ON tc.tenant_id=m.target_tenant_id AND tc.status='active'
    JOIN app.workspace_control wc ON wc.workspace_id=m.target_workspace_id
      AND wc.tenant_id=m.target_tenant_id AND wc.status='active'
    WHERE m.source_tenant_id=p_source_tenant
      AND m.source_workspace_id=p_source_workspace
      AND m.source_generation_epoch=p_source_generation
      AND m.mapping_state='approved'
      AND m.target_tenant_id=v_tenant AND m.target_workspace_id=v_workspace
  ) THEN
    RAISE EXCEPTION 'integration resolver W-3 mapping mismatch or stale generation' USING ERRCODE='42501';
  END IF;
  IF p_provider NOT IN ('imap','telegram') OR p_account_key IS NULL
     OR char_length(p_account_key) NOT BETWEEN 1 AND 300 THEN
    RAISE EXCEPTION 'invalid provider account key' USING ERRCODE='22023';
  END IF;
  SELECT a.* INTO v_binding
    FROM app.tenant_integration_accounts a
    JOIN app.tenant_integrations ti ON ti.id=a.tenant_integration_id AND ti.tenant_id=a.tenant_id
    JOIN app.integration_catalog ic ON ic.id=ti.integration_id AND ic.code=a.provider AND ic.is_active
    JOIN app.integration_versions iv ON iv.id=ti.integration_version_id
      AND iv.integration_id=ti.integration_id AND iv.is_active
   WHERE a.tenant_id=v_tenant AND a.workspace_id=v_workspace
     AND a.provider=p_provider AND a.account_key=p_account_key AND a.status='enabled'
     AND ti.status='enabled' AND (ti.workspace_id IS NULL OR ti.workspace_id=v_workspace)
   FOR SHARE OF a,ti;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'integration account is absent, disabled, revoked, or outside this Workspace'
      USING ERRCODE='42501';
  END IF;
  SELECT sr.* INTO v_ref
    FROM app.integration_account_secret_refs sr
    JOIN app.secret_references s ON s.id=sr.secret_reference_id
      AND s.tenant_id=sr.tenant_id AND s.tenant_integration_id=sr.tenant_integration_id
      AND s.provider=sr.provider
   WHERE sr.binding_id=v_binding.id AND sr.tenant_id=v_tenant
     AND sr.workspace_id=v_workspace AND sr.tenant_integration_id=v_binding.tenant_integration_id
     AND sr.active AND sr.retired_at IS NULL
   FOR SHARE OF sr;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'integration account has no active secret reference' USING ERRCODE='42501';
  END IF;
  INSERT INTO app.audit_events
    (tenant_id,workspace_id,actor_type,actor_id,action,entity_type,entity_id,payload)
  VALUES
    (v_tenant,v_workspace,'system',NULL,'integration_account.secret_resolved',
     'tenant_integration_account',v_binding.id,
     jsonb_build_object('provider',p_provider,'account_key_hash',md5(p_account_key),
       'binding_generation',v_binding.binding_generation,'secret_key_version',v_ref.key_version));
  RETURN QUERY SELECT v_binding.id,v_binding.tenant_integration_id,v_binding.provider,
    v_binding.account_key,v_binding.binding_generation,v_ref.secret_reference_id,v_ref.key_version;
END $$;
ALTER FUNCTION app.fn_resolve_integration_account(uuid,text,bigint,text,text) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_resolve_integration_account(uuid,text,bigint,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_resolve_integration_account(uuid,text,bigint,text,text) TO aiws_app;

-- Rotation is atomic: retire old reference, activate the pre-created vault
-- reference, and increment generation. Only the DB administrator may rotate;
-- the vault object itself is provisioned out-of-band before this transaction.
CREATE OR REPLACE FUNCTION app.fn_rotate_integration_account_secret(
  p_binding uuid, p_secret_reference uuid, p_key_version integer
)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=app,pg_temp AS $$
DECLARE v_binding app.tenant_integration_accounts%ROWTYPE; v_provider text;
BEGIN
  IF session_user <> 'postgres' THEN
    RAISE EXCEPTION 'integration secret rotation requires the approved database administrator'
      USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_binding FROM app.tenant_integration_accounts WHERE id=p_binding FOR UPDATE;
  IF NOT FOUND OR v_binding.status <> 'enabled' OR p_key_version < 1 THEN
    RAISE EXCEPTION 'integration account is not rotatable' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app.secret_references s
    WHERE s.id=p_secret_reference AND s.tenant_id=v_binding.tenant_id
      AND s.tenant_integration_id=v_binding.tenant_integration_id
      AND s.provider=v_binding.provider AND s.key_version=p_key_version) THEN
    RAISE EXCEPTION 'rotated secret reference does not match binding provider/version'
      USING ERRCODE='23514';
  END IF;
  UPDATE app.integration_account_secret_refs
     SET active=false,retired_at=now()
   WHERE binding_id=p_binding AND active;
  INSERT INTO app.integration_account_secret_refs
    (binding_id,tenant_id,workspace_id,tenant_integration_id,secret_reference_id,provider,key_version)
  VALUES (v_binding.id,v_binding.tenant_id,v_binding.workspace_id,
    v_binding.tenant_integration_id,p_secret_reference,v_binding.provider,p_key_version);
  UPDATE app.tenant_integration_accounts
     SET binding_generation=binding_generation+1
   WHERE id=p_binding;
  RETURN v_binding.binding_generation+1;
END $$;
ALTER FUNCTION app.fn_rotate_integration_account_secret(uuid,uuid,integer) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_rotate_integration_account_secret(uuid,uuid,integer) FROM PUBLIC,aiws_app;

-- Disable/revoke is terminal for the binding and increments the generation;
-- no new resolver handle can be issued after the commit.
CREATE OR REPLACE FUNCTION app.fn_revoke_integration_account(p_binding uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=app,pg_temp AS $$
DECLARE v_binding app.tenant_integration_accounts%ROWTYPE;
BEGIN
  IF session_user <> 'postgres' THEN
    RAISE EXCEPTION 'integration account revocation requires the approved database administrator'
      USING ERRCODE='42501';
  END IF;
  UPDATE app.tenant_integration_accounts
     SET status='revoked',revoked_at=now(),binding_generation=binding_generation+1
   WHERE id=p_binding AND status='enabled'
   RETURNING * INTO v_binding;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE app.integration_account_secret_refs
     SET active=false,retired_at=now()
   WHERE binding_id=p_binding AND active;
  INSERT INTO app.audit_events
    (tenant_id,workspace_id,actor_type,actor_id,action,entity_type,entity_id,payload)
  VALUES (v_binding.tenant_id,v_binding.workspace_id,'system',NULL,
    'integration_account.revoked','tenant_integration_account',p_binding,
    jsonb_build_object('provider',v_binding.provider,'account_key_hash',md5(v_binding.account_key),
      'binding_generation',v_binding.binding_generation));
  RETURN true;
END $$;
ALTER FUNCTION app.fn_revoke_integration_account(uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_revoke_integration_account(uuid) FROM PUBLIC,aiws_app;
