-- TC-W4-004 — explicit W-3.1 → Transactional Core Workspace identity bridge.
-- Additive acceptance migration. Apply only to disposable PG16/PG17 by W-4 CI.
-- Shared/staging/production deployment requires a separately approved plan.
--
-- This table is an explicit, evidence-backed cross-schema identity map. It is
-- never populated by UUID shape, slug, email, name, or positional coincidence.
-- The W-3 Tenant/Workspace tuple and source generation are supplied only from
-- a server-resolved W-3.1 context; this function returns TC UUIDs only when an
-- owner-approved mapping exists and the TC target scopes remain active.

CREATE TABLE app.w3_tc_workspace_mappings (
  mapping_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_tenant_id uuid NOT NULL,
  source_workspace_id text NOT NULL
    CHECK (source_workspace_id ~ '^[A-Za-z0-9-]{1,64}$'),
  source_generation_epoch bigint NOT NULL CHECK (source_generation_epoch > 0),
  target_tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  target_workspace_id uuid NOT NULL,
  mapping_state text NOT NULL DEFAULT 'pending_review'
    CHECK (mapping_state IN ('pending_review', 'approved', 'revoked')),
  mapping_generation bigint NOT NULL DEFAULT 1 CHECK (mapping_generation > 0),
  evidence_ref text,
  approved_by text,
  approval_ref text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  CONSTRAINT w3_tc_target_workspace_fk
    FOREIGN KEY (target_workspace_id, target_tenant_id)
    REFERENCES app.workspaces(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT w3_tc_mapping_generation_uk UNIQUE (source_tenant_id, source_workspace_id, mapping_generation),
  CONSTRAINT w3_tc_mapping_review_ck CHECK (
    (mapping_state = 'pending_review' AND approved_by IS NULL AND approval_ref IS NULL
      AND approved_at IS NULL AND revoked_at IS NULL)
    OR
    (mapping_state = 'approved' AND evidence_ref IS NOT NULL AND approved_by IS NOT NULL
      AND approval_ref IS NOT NULL AND approved_at IS NOT NULL AND revoked_at IS NULL)
    OR
    (mapping_state = 'revoked' AND evidence_ref IS NOT NULL AND approved_by IS NOT NULL
      AND approval_ref IS NOT NULL AND approved_at IS NOT NULL AND revoked_at IS NOT NULL)
  )
);
CREATE UNIQUE INDEX w3_tc_mapping_one_active_source_uk
  ON app.w3_tc_workspace_mappings(source_tenant_id, source_workspace_id)
  WHERE mapping_state <> 'revoked';
CREATE UNIQUE INDEX w3_tc_mapping_one_active_target_uk
  ON app.w3_tc_workspace_mappings(target_workspace_id)
  WHERE mapping_state <> 'revoked';
CREATE INDEX w3_tc_workspace_mapping_active_idx
  ON app.w3_tc_workspace_mappings(source_tenant_id, source_workspace_id, mapping_state);

CREATE OR REPLACE FUNCTION app.fn_guard_w3_tc_workspace_mapping_insert()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $w4_fn$
DECLARE v_generation bigint; v_epoch bigint;
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtextextended(NEW.source_tenant_id::text || ':' || NEW.source_workspace_id, 3));
  SELECT coalesce(max(mapping_generation), 0), coalesce(max(source_generation_epoch), 0)
    INTO v_generation, v_epoch
    FROM app.w3_tc_workspace_mappings
   WHERE source_tenant_id = NEW.source_tenant_id
     AND source_workspace_id = NEW.source_workspace_id;
  IF NEW.mapping_generation <> v_generation + 1
     OR (v_generation > 0 AND NEW.source_generation_epoch <= v_epoch)
     OR NEW.mapping_state = 'revoked' THEN
    RAISE EXCEPTION 'successor mapping must use the next generation and a strictly newer source epoch'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$w4_fn$;
ALTER FUNCTION app.fn_guard_w3_tc_workspace_mapping_insert() OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_guard_w3_tc_workspace_mapping_insert() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_guard_w3_tc_workspace_mapping_insert() TO aiws_migrator;
CREATE TRIGGER w3_tc_workspace_mapping_insert_guard
  BEFORE INSERT ON app.w3_tc_workspace_mappings
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_w3_tc_workspace_mapping_insert();

CREATE OR REPLACE FUNCTION app.fn_validate_w3_tc_workspace_tenant_pair()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_temp
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.source_tenant_id::text, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.target_tenant_id::text, 1));
  IF EXISTS (
    SELECT 1 FROM app.w3_tc_workspace_mappings m
     WHERE (m.source_tenant_id = NEW.source_tenant_id AND m.target_tenant_id <> NEW.target_tenant_id)
        OR (m.target_tenant_id = NEW.target_tenant_id AND m.source_tenant_id <> NEW.source_tenant_id)
  ) THEN
    RAISE EXCEPTION 'W-3 Tenant ↔ TC Tenant mapping must be one-to-one'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION app.fn_validate_w3_tc_workspace_tenant_pair() OWNER TO aiws_migrator;
REVOKE ALL ON FUNCTION app.fn_validate_w3_tc_workspace_tenant_pair() FROM PUBLIC;
CREATE TRIGGER w3_tc_workspace_tenant_pair_consistent
  BEFORE INSERT ON app.w3_tc_workspace_mappings
  FOR EACH ROW EXECUTE FUNCTION app.fn_validate_w3_tc_workspace_tenant_pair();

CREATE TABLE app.w3_tc_user_mappings (
  mapping_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_user_id text NOT NULL CHECK (char_length(source_user_id) BETWEEN 1 AND 128),
  target_user_id uuid NOT NULL UNIQUE REFERENCES app.users(id) ON DELETE RESTRICT,
  mapping_state text NOT NULL DEFAULT 'pending_review'
    CHECK (mapping_state IN ('pending_review', 'approved', 'revoked')),
  mapping_generation bigint NOT NULL DEFAULT 1 CHECK (mapping_generation > 0),
  evidence_ref text,
  approved_by text,
  approval_ref text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  CONSTRAINT w3_tc_user_source_uk UNIQUE (source_user_id),
  CONSTRAINT w3_tc_user_mapping_review_ck CHECK (
    (mapping_state = 'pending_review' AND approved_by IS NULL AND approval_ref IS NULL AND approved_at IS NULL AND revoked_at IS NULL)
    OR
    (mapping_state = 'approved' AND evidence_ref IS NOT NULL AND approved_by IS NOT NULL AND approval_ref IS NOT NULL AND approved_at IS NOT NULL AND revoked_at IS NULL)
    OR
    (mapping_state = 'revoked' AND evidence_ref IS NOT NULL AND approved_by IS NOT NULL AND approval_ref IS NOT NULL AND approved_at IS NOT NULL AND revoked_at IS NOT NULL)
  )
);
ALTER TABLE app.w3_tc_user_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.w3_tc_user_mappings FORCE ROW LEVEL SECURITY;
ALTER TABLE app.w3_tc_user_mappings OWNER TO aiws_migrator;
REVOKE ALL ON app.w3_tc_user_mappings FROM PUBLIC, aiws_app, aiws_readonly, aiws_operator;
CREATE POLICY w3_tc_user_mappings_migrator_lifecycle ON app.w3_tc_user_mappings
  FOR ALL TO aiws_migrator USING (true) WITH CHECK (true);
GRANT SELECT ON app.w3_tc_user_mappings TO aiws_rls_helper;

-- User identity mappings are global, while app.audit_events requires a
-- non-null Tenant. Keep their approval/revocation evidence in a dedicated
-- append-only platform identity audit relation rather than inventing a Tenant.
CREATE TABLE app.w3_tc_identity_audit (
  audit_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_type text NOT NULL DEFAULT 'system' CHECK (actor_type = 'system'),
  actor_id uuid,
  action text NOT NULL CHECK (char_length(action) BETWEEN 1 AND 128),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  payload jsonb NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE app.w3_tc_identity_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.w3_tc_identity_audit FORCE ROW LEVEL SECURITY;
ALTER TABLE app.w3_tc_identity_audit OWNER TO aiws_migrator;
-- FORCE RLS also applies to the table owner. Permit the migration owner to
-- inspect audit rows so UPDATE/DELETE attempts reach the append-only trigger
-- and fail explicitly instead of silently affecting zero rows.
CREATE POLICY w3_tc_identity_audit_migrator_read
  ON app.w3_tc_identity_audit FOR SELECT TO aiws_migrator USING (true);
-- The migration owner may reach the immutable-row triggers, but the triggers
-- reject every UPDATE/DELETE with SQLSTATE 55000. No INSERT policy is granted.
CREATE POLICY w3_tc_identity_audit_migrator_update
  ON app.w3_tc_identity_audit FOR UPDATE TO aiws_migrator USING (true) WITH CHECK (true);
CREATE POLICY w3_tc_identity_audit_migrator_delete
  ON app.w3_tc_identity_audit FOR DELETE TO aiws_migrator USING (true);
DO $w4_audit_role$
BEGIN
  CREATE ROLE aiws_audit_writer NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
EXCEPTION WHEN duplicate_object THEN
  NULL;
END;
$w4_audit_role$;
ALTER ROLE aiws_audit_writer NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
REVOKE aiws_audit_writer FROM aiws_app, aiws_operator, aiws_readonly, aiws_migrator, aiws_rls_helper;
REVOKE ALL ON app.w3_tc_identity_audit FROM PUBLIC, aiws_app, aiws_readonly, aiws_operator, aiws_rls_helper, aiws_audit_writer;
GRANT USAGE ON SCHEMA app TO aiws_audit_writer;
GRANT INSERT ON app.w3_tc_identity_audit TO aiws_audit_writer;
CREATE POLICY w3_tc_identity_audit_append_writer
  ON app.w3_tc_identity_audit FOR INSERT TO aiws_audit_writer
  WITH CHECK (
    actor_type = 'system' AND actor_id IS NULL
    AND action = 'w3_tc_user_mapping.revoked'
    AND entity_type = 'w3_tc_user_mapping'
    AND entity_id IS NOT NULL
    AND jsonb_typeof(payload) = 'object'
  );
REVOKE UPDATE, DELETE ON app.w3_tc_identity_audit
  FROM PUBLIC, aiws_app, aiws_readonly, aiws_operator, aiws_rls_helper, aiws_audit_writer;
CREATE OR REPLACE FUNCTION app.fn_w3_tc_identity_audit_append(
  p_entity_id uuid, p_payload jsonb
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $w3_identity_audit$
BEGIN
  IF p_entity_id IS NULL OR p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION 'invalid identity revocation audit payload' USING ERRCODE = '22023';
  END IF;
  IF NOT has_table_privilege(current_user, 'app.w3_tc_identity_audit', 'INSERT') THEN
    RAISE EXCEPTION 'identity audit append privilege is not granted to the SECURITY DEFINER owner'
      USING ERRCODE = '42501';
  END IF;
  INSERT INTO app.w3_tc_identity_audit(actor_type,actor_id,action,entity_type,entity_id,payload)
  VALUES ('system',NULL,'w3_tc_user_mapping.revoked','w3_tc_user_mapping',p_entity_id,p_payload);
END;
$w3_identity_audit$;
ALTER FUNCTION app.fn_w3_tc_identity_audit_append(uuid, jsonb) OWNER TO aiws_audit_writer;
REVOKE ALL ON FUNCTION app.fn_w3_tc_identity_audit_append(uuid, jsonb)
  FROM PUBLIC, aiws_app, aiws_migrator, aiws_readonly, aiws_operator, aiws_rls_helper;
GRANT EXECUTE ON FUNCTION app.fn_w3_tc_identity_audit_append(uuid, jsonb) TO aiws_rls_helper;
CREATE OR REPLACE FUNCTION app.fn_w3_tc_identity_audit_insert_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = app, pg_temp AS $$
BEGIN
  IF current_user <> 'aiws_audit_writer' THEN
    RAISE EXCEPTION 'identity audit inserts must use the audited append function' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION app.fn_w3_tc_identity_audit_insert_guard() OWNER TO aiws_migrator;
REVOKE ALL ON FUNCTION app.fn_w3_tc_identity_audit_insert_guard() FROM PUBLIC;
CREATE TRIGGER w3_tc_identity_audit_insert_guard BEFORE INSERT ON app.w3_tc_identity_audit
  FOR EACH ROW EXECUTE FUNCTION app.fn_w3_tc_identity_audit_insert_guard();

CREATE OR REPLACE FUNCTION app.fn_w3_tc_identity_audit_append_only()
RETURNS trigger LANGUAGE plpgsql SET search_path = app, pg_temp AS $$
BEGIN RAISE EXCEPTION 'W-3/TC identity audit is append-only' USING ERRCODE='55000'; END;
$$;
ALTER FUNCTION app.fn_w3_tc_identity_audit_append_only() OWNER TO aiws_migrator;
REVOKE ALL ON FUNCTION app.fn_w3_tc_identity_audit_append_only() FROM PUBLIC;
CREATE TRIGGER w3_tc_identity_audit_append_only BEFORE UPDATE OR DELETE ON app.w3_tc_identity_audit
  FOR EACH ROW EXECUTE FUNCTION app.fn_w3_tc_identity_audit_append_only();

CREATE OR REPLACE FUNCTION app.fn_guard_w3_tc_user_mapping()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'W-3/TC user mappings are retained; revoke instead of delete' USING ERRCODE = '55000';
  END IF;
  IF NEW.mapping_id IS DISTINCT FROM OLD.mapping_id
     OR NEW.source_user_id IS DISTINCT FROM OLD.source_user_id
     OR NEW.target_user_id IS DISTINCT FROM OLD.target_user_id
     OR NOT ((OLD.mapping_state='pending_review' AND NEW.mapping_state='approved')
             OR (OLD.mapping_state='approved' AND NEW.mapping_state='revoked'))
     OR NEW.mapping_generation <> OLD.mapping_generation + 1 THEN
    RAISE EXCEPTION 'user identity mapping is immutable; only pending→approved or approved→revoked is permitted' USING ERRCODE = '23514';
  END IF;
  IF NEW.mapping_state IN ('approved','revoked') AND
     (NEW.evidence_ref IS NULL OR NEW.approved_by IS NULL OR NEW.approval_ref IS NULL OR NEW.approved_at IS NULL) THEN
    RAISE EXCEPTION 'approval evidence is required' USING ERRCODE = '23514';
  END IF;
  IF NEW.mapping_state='revoked' THEN
    IF NOT has_table_privilege('aiws_audit_writer', 'app.w3_tc_identity_audit', 'INSERT') THEN
      RAISE EXCEPTION 'identity revocation requires the SECURITY DEFINER audit capability'
        USING ERRCODE = '42501';
    END IF;
    PERFORM app.fn_w3_tc_identity_audit_append(
      NEW.mapping_id,
      jsonb_build_object('source_user_id',NEW.source_user_id,'target_user_id',NEW.target_user_id,
                         'mapping_generation',NEW.mapping_generation,
                         'evidence_ref',NEW.evidence_ref,'approved_by',NEW.approved_by,'approval_ref',NEW.approval_ref)
    );
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER w3_tc_user_mapping_immutable BEFORE UPDATE OR DELETE ON app.w3_tc_user_mappings
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_w3_tc_user_mapping();
ALTER FUNCTION app.fn_guard_w3_tc_user_mapping() OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_guard_w3_tc_user_mapping() FROM PUBLIC, aiws_app, aiws_readonly, aiws_operator;
GRANT EXECUTE ON FUNCTION app.fn_guard_w3_tc_user_mapping() TO aiws_migrator;
ALTER TABLE app.w3_tc_workspace_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.w3_tc_workspace_mappings FORCE ROW LEVEL SECURITY;
ALTER TABLE app.w3_tc_workspace_mappings OWNER TO aiws_migrator;
REVOKE ALL ON app.w3_tc_workspace_mappings FROM PUBLIC, aiws_app, aiws_readonly, aiws_operator;
CREATE POLICY w3_tc_workspace_mappings_migrator_read ON app.w3_tc_workspace_mappings
  FOR SELECT TO aiws_migrator USING (true);
CREATE POLICY w3_tc_workspace_mappings_migrator_update ON app.w3_tc_workspace_mappings
  FOR UPDATE TO aiws_migrator USING (true) WITH CHECK (true);
GRANT SELECT ON app.w3_tc_workspace_mappings TO aiws_rls_helper;

CREATE OR REPLACE FUNCTION app.fn_guard_w3_tc_workspace_mapping()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_temp
AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'W-3/TC identity mappings are retained; revoke instead of delete' USING ERRCODE='55000'; END IF;
  IF NEW.mapping_id IS DISTINCT FROM OLD.mapping_id
     OR NEW.source_tenant_id IS DISTINCT FROM OLD.source_tenant_id
     OR NEW.source_workspace_id IS DISTINCT FROM OLD.source_workspace_id
     OR NEW.source_generation_epoch IS DISTINCT FROM OLD.source_generation_epoch
     OR NEW.target_tenant_id IS DISTINCT FROM OLD.target_tenant_id
     OR NEW.target_workspace_id IS DISTINCT FROM OLD.target_workspace_id
     OR NOT ((OLD.mapping_state='pending_review' AND NEW.mapping_state='approved')
             OR (OLD.mapping_state='approved' AND NEW.mapping_state='revoked'))
     OR (OLD.mapping_state='pending_review' AND NEW.mapping_generation <> OLD.mapping_generation)
     OR (OLD.mapping_state='approved' AND NEW.mapping_generation <> OLD.mapping_generation + 1) THEN
    RAISE EXCEPTION 'identity mapping is immutable; approval preserves its lineage generation and revocation increments it' USING ERRCODE='23514';
  END IF;
  IF NEW.mapping_state IN ('approved','revoked') AND
     (NEW.evidence_ref IS NULL OR NEW.approved_by IS NULL OR NEW.approval_ref IS NULL OR NEW.approved_at IS NULL) THEN
    RAISE EXCEPTION 'approval evidence is required' USING ERRCODE='23514';
  END IF;
  PERFORM pg_advisory_xact_lock(
    hashtextextended(OLD.source_tenant_id::text || ':' || OLD.source_workspace_id, 3));
  IF NEW.mapping_state='approved' THEN
    INSERT INTO app.audit_events(tenant_id,workspace_id,actor_type,actor_id,action,entity_type,entity_id,payload)
    VALUES (NEW.target_tenant_id,NEW.target_workspace_id,'system',NULL,'w3_tc_workspace_mapping.approved',
      'w3_tc_workspace_mapping',NEW.mapping_id,
      jsonb_build_object('source_tenant_id',NEW.source_tenant_id,'source_workspace_id',NEW.source_workspace_id,
                         'source_generation_epoch',NEW.source_generation_epoch,'mapping_generation',NEW.mapping_generation,
                         'evidence_ref',NEW.evidence_ref,'approved_by',NEW.approved_by,'approval_ref',NEW.approval_ref));
  ELSIF NEW.mapping_state='revoked' THEN
    INSERT INTO app.audit_events(tenant_id,workspace_id,actor_type,actor_id,action,entity_type,entity_id,payload)
    VALUES (NEW.target_tenant_id,NEW.target_workspace_id,'system',NULL,'w3_tc_workspace_mapping.revoked',
      'w3_tc_workspace_mapping',NEW.mapping_id,
      jsonb_build_object('source_tenant_id',NEW.source_tenant_id,'source_workspace_id',NEW.source_workspace_id,
                         'source_generation_epoch',NEW.source_generation_epoch,'mapping_generation',NEW.mapping_generation,
                         'evidence_ref',NEW.evidence_ref,'approved_by',NEW.approved_by,'approval_ref',NEW.approval_ref));
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION app.fn_guard_w3_tc_workspace_mapping() OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_guard_w3_tc_workspace_mapping() FROM PUBLIC;
CREATE TRIGGER w3_tc_workspace_mapping_immutable BEFORE UPDATE OR DELETE ON app.w3_tc_workspace_mappings
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_w3_tc_workspace_mapping();

GRANT INSERT (source_tenant_id, source_workspace_id, source_generation_epoch,
              target_tenant_id, target_workspace_id, mapping_state, mapping_generation)
  ON app.w3_tc_workspace_mappings TO aiws_rls_helper;
GRANT UPDATE (mapping_state, mapping_generation, evidence_ref, approved_by, approval_ref, approved_at)
  ON app.w3_tc_workspace_mappings TO aiws_rls_helper;

CREATE OR REPLACE FUNCTION app.fn_w3_tc_workspace_mapping_reapprove(
  p_source_tenant uuid, p_source_workspace text, p_source_generation bigint,
  p_evidence_ref text, p_approved_by text, p_approval_ref text
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $w4_fn$
DECLARE
  v_previous_generation bigint;
  v_previous_epoch bigint;
  v_previous_state text;
  v_target_tenant uuid;
  v_target_workspace uuid;
  v_mapping_id uuid;
BEGIN
  IF session_user <> 'postgres'
     AND NOT pg_has_role(session_user, 'aiws_migrator', 'member') THEN
    RAISE EXCEPTION 'mapping successor approval requires the database migration administrator'
      USING ERRCODE = '42501';
  END IF;
  IF p_source_tenant IS NULL OR p_source_workspace IS NULL OR p_source_generation IS NULL
     OR p_evidence_ref IS NULL OR btrim(p_evidence_ref) = ''
     OR p_approved_by IS NULL OR btrim(p_approved_by) = ''
     OR p_approval_ref IS NULL OR btrim(p_approval_ref) = '' THEN
    RAISE EXCEPTION 'complete successor approval evidence and source identity are required'
      USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_source_tenant::text || ':' || p_source_workspace, 3));
  SELECT m.mapping_generation, m.source_generation_epoch, m.mapping_state,
         m.target_tenant_id, m.target_workspace_id
    INTO v_previous_generation, v_previous_epoch, v_previous_state,
         v_target_tenant, v_target_workspace
    FROM app.w3_tc_workspace_mappings m
   WHERE m.source_tenant_id = p_source_tenant
     AND m.source_workspace_id = p_source_workspace
   ORDER BY m.mapping_generation DESC
   LIMIT 1;
  IF NOT FOUND OR v_previous_state <> 'revoked'
     OR p_source_generation <= v_previous_epoch THEN
    RAISE EXCEPTION 'successor requires a revoked predecessor and a strictly newer source generation'
      USING ERRCODE = '23514';
  END IF;
  INSERT INTO app.w3_tc_workspace_mappings
    (source_tenant_id, source_workspace_id, source_generation_epoch,
     target_tenant_id, target_workspace_id, mapping_state, mapping_generation)
  VALUES
    (p_source_tenant, p_source_workspace, p_source_generation,
     v_target_tenant, v_target_workspace, 'pending_review', v_previous_generation + 1)
  RETURNING mapping_id INTO v_mapping_id;
  UPDATE app.w3_tc_workspace_mappings
     SET mapping_state = 'approved',
         evidence_ref = p_evidence_ref,
         approved_by = p_approved_by,
         approval_ref = p_approval_ref,
         approved_at = clock_timestamp()
   WHERE mapping_id = v_mapping_id;
  RETURN v_mapping_id;
END;
$w4_fn$;
ALTER FUNCTION app.fn_w3_tc_workspace_mapping_reapprove(uuid, text, bigint, text, text, text)
  OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_w3_tc_workspace_mapping_reapprove(uuid, text, bigint, text, text, text)
  FROM PUBLIC, aiws_app, aiws_readonly, aiws_operator;
GRANT EXECUTE ON FUNCTION app.fn_w3_tc_workspace_mapping_reapprove(uuid, text, bigint, text, text, text)
  TO aiws_migrator;

CREATE OR REPLACE FUNCTION app.fn_w3_tc_workspace_resolve(
  p_source_tenant uuid, p_source_workspace text, p_source_generation bigint
)
RETURNS TABLE(tenant_id uuid, workspace_id uuid, mapping_generation bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = app, pg_temp
AS $w4_fn$
BEGIN
  PERFORM pg_advisory_xact_lock_shared(
    hashtextextended(p_source_tenant::text || ':' || p_source_workspace, 3));
  RETURN QUERY
  SELECT m.target_tenant_id, m.target_workspace_id, m.mapping_generation
    FROM app.w3_tc_workspace_mappings m
    JOIN app.tenant_control tc ON tc.tenant_id = m.target_tenant_id AND tc.status = 'active'
    JOIN app.workspace_control wc ON wc.workspace_id = m.target_workspace_id
      AND wc.tenant_id = m.target_tenant_id AND wc.status = 'active'
   WHERE m.source_tenant_id = p_source_tenant
     AND m.source_workspace_id = p_source_workspace
     AND m.source_generation_epoch = p_source_generation
     AND m.mapping_state = 'approved';
END;
$w4_fn$;
ALTER FUNCTION app.fn_w3_tc_workspace_resolve(uuid, text, bigint) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_w3_tc_workspace_resolve(uuid, text, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_w3_tc_workspace_resolve(uuid, text, bigint) TO aiws_app;

-- Worker provisioning is impossible until the exact source W-3 Workspace has
-- an approved crosswalk to the target TC Tenant+Workspace.
CREATE OR REPLACE FUNCTION app.fn_w3_tc_workspace_mapping_exists(
  p_target_tenant uuid, p_target_workspace uuid
)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM app.w3_tc_workspace_mappings m
     WHERE m.target_tenant_id = p_target_tenant
       AND m.target_workspace_id = p_target_workspace
       AND m.mapping_state = 'approved'
  )
$$;
ALTER FUNCTION app.fn_w3_tc_workspace_mapping_exists(uuid, uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_w3_tc_workspace_mapping_exists(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_w3_tc_workspace_mapping_exists(uuid, uuid) TO aiws_app;

-- An approved identity crosswalk is part of the service authorization
-- boundary. Revoking the crosswalk blocks new work immediately and serializes
-- against already-running worker transactions via a row-level share lock.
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
     AND app.fn_w3_tc_workspace_mapping_exists(p_tenant, p_workspace)
     AND EXISTS (
       SELECT 1 FROM app.worker_principals wp
       JOIN app.actor_context_keys k ON k.key_id=wp.tac_key_id AND k.enabled AND k.retired_at IS NULL
        WHERE wp.principal_id=app.fn_session_actor_id()
          AND wp.tenant_id=p_tenant AND wp.workspace_id=p_workspace
          AND wp.status='active' AND wp.revoked_at IS NULL AND wp.expires_at>now()
     )
$$;
ALTER FUNCTION app.fn_worker_scope_allows(uuid, uuid) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_scope_allows(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_worker_scope_allows(uuid, uuid) TO aiws_app;

CREATE OR REPLACE FUNCTION app.fn_worker_assert_active(
  p_principal uuid, p_tenant uuid, p_workspace uuid
)
RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE v_generation bigint; v_mapping uuid; v_source_tenant uuid; v_source_workspace text;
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
  SELECT m.mapping_id, m.source_tenant_id, m.source_workspace_id
    INTO v_mapping, v_source_tenant, v_source_workspace
    FROM app.w3_tc_workspace_mappings m
   WHERE m.target_tenant_id=p_tenant AND m.target_workspace_id=p_workspace
     AND m.mapping_state='approved';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'worker W-3 identity mapping is not approved (missing or revoked)'
      USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock_shared(
    hashtextextended(v_source_tenant::text || ':' || v_source_workspace, 3));
  IF NOT EXISTS (
    SELECT 1 FROM app.w3_tc_workspace_mappings m
     WHERE m.mapping_id=v_mapping AND m.mapping_state='approved'
  ) THEN
    RAISE EXCEPTION 'worker W-3 identity mapping is not approved'
      USING ERRCODE = '42501';
  END IF;
  SELECT wp.generation INTO v_generation
    FROM app.worker_principals wp
    JOIN app.actor_context_keys k
      ON k.key_id=wp.tac_key_id AND k.enabled AND k.retired_at IS NULL
   WHERE wp.principal_id=p_principal AND wp.tenant_id=p_tenant
     AND wp.workspace_id=p_workspace AND wp.status='active'
     AND wp.revoked_at IS NULL AND wp.expires_at>now()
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

-- Resolve the authenticated W-3 identity only when BOTH the user and
-- Workspace crosswalks are approved and the target TC memberships are active.
-- W-3 authorization must already have succeeded; these parameters are never
-- sourced from request-body data.
CREATE OR REPLACE FUNCTION app.fn_w3_tc_identity_resolve(
  p_source_tenant uuid, p_source_workspace text, p_source_generation bigint,
  p_source_user text, p_source_tenant_role text, p_source_workspace_role text
)
RETURNS TABLE(actor_id uuid, tenant_id uuid, workspace_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = app, pg_temp
AS $w4_fn$
BEGIN
  -- The W-3 role/epoch parameters are supplied only by the server-resolved
  -- TenantRequestContext; this database has no direct W-3 catalog dependency.
  IF p_source_tenant_role IS NULL OR p_source_workspace_role IS NULL
     OR p_source_tenant_role NOT IN ('tenant_admin','member')
     OR p_source_workspace_role NOT IN ('admin','manager','viewer') THEN
    RETURN;
  END IF;
  PERFORM pg_advisory_xact_lock_shared(
    hashtextextended(p_source_tenant::text || ':' || p_source_workspace, 3));
  RETURN QUERY
  SELECT um.target_user_id, wm.target_tenant_id, wm.target_workspace_id
    FROM app.w3_tc_workspace_mappings wm
    JOIN app.w3_tc_user_mappings um
      ON um.source_user_id = p_source_user AND um.mapping_state = 'approved'
    JOIN app.users u ON u.id = um.target_user_id AND u.status = 'active'
    JOIN app.tenant_memberships tm
      ON tm.tenant_id = wm.target_tenant_id AND tm.user_id = um.target_user_id AND tm.status = 'active'
    LEFT JOIN app.workspace_memberships wsm
      ON wsm.workspace_id = wm.target_workspace_id AND wsm.tenant_id = wm.target_tenant_id
     AND wsm.user_id = um.target_user_id AND wsm.status = 'active'
    JOIN app.tenant_control tc
      ON tc.tenant_id = wm.target_tenant_id AND tc.status = 'active'
    JOIN app.workspace_control wc
      ON wc.workspace_id = wm.target_workspace_id AND wc.tenant_id = wm.target_tenant_id AND wc.status = 'active'
   WHERE wm.source_tenant_id = p_source_tenant
     AND wm.source_workspace_id = p_source_workspace
     AND wm.source_generation_epoch = p_source_generation
     AND wm.mapping_state = 'approved'
     AND (
       (p_source_tenant_role = 'tenant_admin' AND p_source_workspace_role = 'admin'
          AND tm.role = 'tenant_admin')
       OR
       (p_source_tenant_role = 'member' AND tm.role IN ('manager','viewer')
          AND wsm.status = 'active' AND wsm.role = p_source_workspace_role)
     );
END;
$w4_fn$;
ALTER FUNCTION app.fn_w3_tc_identity_resolve(uuid, text, bigint, text, text, text) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_w3_tc_identity_resolve(uuid, text, bigint, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_w3_tc_identity_resolve(uuid, text, bigint, text, text, text) FROM aiws_readonly, aiws_operator;
GRANT EXECUTE ON FUNCTION app.fn_w3_tc_identity_resolve(uuid, text, bigint, text, text, text) TO aiws_app;

-- Do not provision inbound workers for a TC Workspace without an approved W-3
-- source mapping. Every principal grant also carries explicit approval evidence.
-- The old six-argument DBA function is removed so it cannot bypass this contract.
DROP FUNCTION app.fn_worker_principal_create(uuid, uuid, uuid, text, text, timestamptz);
CREATE FUNCTION app.fn_worker_principal_create(
  p_principal uuid, p_tenant uuid, p_workspace uuid,
  p_type text, p_key_id text, p_expires_at timestamptz,
  p_evidence_ref text, p_approved_by text, p_approval_ref text
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE v_mapping uuid; v_source_tenant uuid; v_source_workspace text;
BEGIN
  IF session_user <> 'postgres' THEN
    RAISE EXCEPTION 'worker principal provisioning requires the approved database administrator'
      USING ERRCODE = '42501';
  END IF;
  IF p_principal IS NULL OR p_tenant IS NULL OR p_workspace IS NULL
     OR p_type NOT IN ('worker', 'webhook')
     OR p_key_id IS NULL
     OR p_evidence_ref IS NULL OR btrim(p_evidence_ref) = ''
     OR p_approved_by IS NULL OR btrim(p_approved_by) = ''
     OR p_approval_ref IS NULL OR btrim(p_approval_ref) = ''
     OR (p_type = 'worker' AND p_key_id !~ '^tac-20[0-9]{4}-(dev|test|staging|production)-2[0-9]{3}$')
     OR (p_type = 'webhook' AND p_key_id !~ '^tac-20[0-9]{4}-(dev|test|staging|production)-3[0-9]{3}$')
     OR NOT EXISTS (SELECT 1 FROM app.actor_context_keys k WHERE k.key_id=p_key_id AND k.enabled AND k.retired_at IS NULL)
     OR p_expires_at <= now()
     OR p_expires_at > now() + interval '90 days'
     OR NOT EXISTS (SELECT 1 FROM app.tenant_control tc WHERE tc.tenant_id=p_tenant AND tc.status='active')
     OR NOT EXISTS (SELECT 1 FROM app.workspace_control wc WHERE wc.workspace_id=p_workspace AND wc.tenant_id=p_tenant AND wc.status='active')
     OR NOT app.fn_w3_tc_workspace_mapping_exists(p_tenant, p_workspace)
     OR EXISTS (SELECT 1 FROM app.users WHERE id=p_principal) THEN
    RAISE EXCEPTION 'invalid or unmapped service principal identity, type, or expiry'
      USING ERRCODE = '22023';
  END IF;
  SELECT mapping_id, source_tenant_id, source_workspace_id
    INTO v_mapping, v_source_tenant, v_source_workspace
    FROM app.w3_tc_workspace_mappings
   WHERE target_tenant_id=p_tenant AND target_workspace_id=p_workspace
     AND mapping_state='approved';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'worker principal requires an approved W-3 identity mapping'
      USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock_shared(
    hashtextextended(v_source_tenant::text || ':' || v_source_workspace, 3));
  IF NOT EXISTS (SELECT 1 FROM app.w3_tc_workspace_mappings WHERE mapping_id=v_mapping AND mapping_state='approved') THEN
    RAISE EXCEPTION 'worker principal W-3 identity mapping was revoked'
      USING ERRCODE = '42501';
  END IF;
  INSERT INTO app.worker_principals
    (principal_id, tenant_id, workspace_id, principal_type, tac_key_id, expires_at)
  VALUES (p_principal, p_tenant, p_workspace, p_type, p_key_id, p_expires_at);
  INSERT INTO app.audit_events
    (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
  VALUES
    (p_tenant, p_workspace, 'system', NULL, 'worker_principal.created',
     'worker_principal', p_principal,
     jsonb_build_object('principal_type', p_type, 'tac_key_id', p_key_id, 'expires_at', p_expires_at,
                        'evidence_ref', p_evidence_ref, 'approved_by', p_approved_by,
                        'approval_ref', p_approval_ref));
  RETURN p_principal;
END;
$$;
ALTER FUNCTION app.fn_worker_principal_create(uuid, uuid, uuid, text, text, timestamptz, text, text, text)
  OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_worker_principal_create(uuid, uuid, uuid, text, text, timestamptz, text, text, text) FROM PUBLIC, aiws_app;


-- W-3.1 contract: Tenant Admin is a Tenant-scoped authority over every
-- explicitly approved Workspace in that Tenant. It does not create synthetic
-- workspace_memberships; RLS still requires an active user, active Tenant,
-- active Workspace control row, and active Tenant Admin membership.
CREATE OR REPLACE FUNCTION app.fn_actor_is_tenant_member(p_user uuid, p_tenant uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT p_user IS NOT NULL AND p_tenant IS NOT NULL
     AND EXISTS (SELECT 1 FROM app.users u WHERE u.id = p_user AND u.status = 'active')
     AND EXISTS (SELECT 1 FROM app.tenant_control tc WHERE tc.tenant_id = p_tenant AND tc.status = 'active')
     AND EXISTS (
       SELECT 1 FROM app.tenant_memberships tm
        WHERE tm.user_id = p_user AND tm.tenant_id = p_tenant AND tm.status = 'active'
     )
$$;

CREATE OR REPLACE FUNCTION app.fn_actor_is_workspace_member(p_user uuid, p_workspace uuid, p_tenant uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT p_user IS NOT NULL AND p_workspace IS NOT NULL AND p_tenant IS NOT NULL
     AND EXISTS (SELECT 1 FROM app.users u WHERE u.id = p_user AND u.status = 'active')
     AND EXISTS (SELECT 1 FROM app.tenant_control tc WHERE tc.tenant_id = p_tenant AND tc.status = 'active')
     AND EXISTS (
       SELECT 1 FROM app.workspace_control wc
        WHERE wc.workspace_id = p_workspace AND wc.tenant_id = p_tenant AND wc.status = 'active'
     )
     AND (
       EXISTS (
         SELECT 1 FROM app.workspace_memberships wm
          WHERE wm.user_id = p_user AND wm.workspace_id = p_workspace
            AND wm.tenant_id = p_tenant AND wm.status = 'active'
       )
       OR EXISTS (
         SELECT 1 FROM app.tenant_memberships tm
          WHERE tm.user_id = p_user AND tm.tenant_id = p_tenant
            AND tm.role = 'tenant_admin' AND tm.status = 'active'
       )
     )
$$;

CREATE OR REPLACE FUNCTION app.fn_actor_has_tenant_role(p_user uuid, p_tenant uuid, p_min_role text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT p_user IS NOT NULL AND p_tenant IS NOT NULL
     AND EXISTS (SELECT 1 FROM app.users u WHERE u.id = p_user AND u.status = 'active')
     AND EXISTS (SELECT 1 FROM app.tenant_control tc WHERE tc.tenant_id = p_tenant AND tc.status = 'active')
     AND EXISTS (
       SELECT 1 FROM app.tenant_memberships tm
        WHERE tm.user_id = p_user AND tm.tenant_id = p_tenant AND tm.status = 'active'
          AND (CASE tm.role WHEN 'viewer' THEN 0 WHEN 'manager' THEN 1 WHEN 'tenant_admin' THEN 2 END)
            >= (CASE p_min_role WHEN 'viewer' THEN 0 WHEN 'manager' THEN 1 WHEN 'tenant_admin' THEN 2 ELSE 99 END)
     )
$$;
ALTER FUNCTION app.fn_actor_is_tenant_member(uuid, uuid) OWNER TO aiws_rls_helper;
ALTER FUNCTION app.fn_actor_is_workspace_member(uuid, uuid, uuid) OWNER TO aiws_rls_helper;
ALTER FUNCTION app.fn_actor_has_tenant_role(uuid, uuid, text) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_actor_is_tenant_member(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_actor_is_workspace_member(uuid, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.fn_actor_has_tenant_role(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_actor_is_tenant_member(uuid, uuid) TO aiws_app, aiws_operator;
GRANT EXECUTE ON FUNCTION app.fn_actor_is_workspace_member(uuid, uuid, uuid) TO aiws_app, aiws_operator;
GRANT EXECUTE ON FUNCTION app.fn_actor_has_tenant_role(uuid, uuid, text) TO aiws_app, aiws_operator;

