-- TC-W5-002 — explicit W-3 agent identity bridge and Lead stage identity.
-- Additive extension: TC-0101..TC-0108 and TC-W5-001 are not modified.
-- Source agent IDs are never treated as TC UUIDs or guessed from display names.

ALTER TABLE app.leads
  ADD COLUMN stage_id text;
ALTER TABLE app.leads
  ADD CONSTRAINT leads_stage_id_length_ck
  CHECK (stage_id IS NULL OR char_length(stage_id) BETWEEN 1 AND 128);
CREATE INDEX leads_workspace_funnel_stage_idx
  ON app.leads(tenant_id,workspace_id,funnel_id,stage_id);

CREATE TABLE app.w3_tc_agent_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_mapping_id uuid NOT NULL
    REFERENCES app.w3_tc_workspace_mappings(mapping_id) ON DELETE RESTRICT,
  tenant_id uuid NOT NULL,
  workspace_id uuid NOT NULL,
  source_agent_id text NOT NULL CHECK (char_length(source_agent_id) BETWEEN 1 AND 128),
  target_agent_id uuid NOT NULL,
  mapping_state text NOT NULL DEFAULT 'pending_review'
    CHECK (mapping_state IN ('pending_review','approved','revoked')),
  mapping_generation bigint NOT NULL DEFAULT 1 CHECK (mapping_generation > 0),
  evidence_ref text,
  approved_by text,
  approval_ref text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  CONSTRAINT w3_tc_agent_mapping_workspace_fk
    FOREIGN KEY (workspace_id,tenant_id)
    REFERENCES app.workspaces(id,tenant_id) ON DELETE RESTRICT,
  CONSTRAINT w3_tc_agent_mapping_target_fk
    FOREIGN KEY (tenant_id,workspace_id,target_agent_id)
    REFERENCES app.agents(tenant_id,workspace_id,id) ON DELETE RESTRICT,
  CONSTRAINT w3_tc_agent_mapping_scope_uk UNIQUE(id,tenant_id,workspace_id),
  CONSTRAINT w3_tc_agent_mapping_source_uk UNIQUE(workspace_mapping_id,source_agent_id),
  CONSTRAINT w3_tc_agent_mapping_target_uk UNIQUE(workspace_mapping_id,target_agent_id),
  CONSTRAINT w3_tc_agent_mapping_review_ck CHECK (
    (mapping_state='pending_review' AND approved_by IS NULL AND approval_ref IS NULL
      AND approved_at IS NULL AND revoked_at IS NULL)
    OR
    (mapping_state='approved' AND evidence_ref IS NOT NULL AND approved_by IS NOT NULL
      AND approval_ref IS NOT NULL AND approved_at IS NOT NULL AND revoked_at IS NULL)
    OR
    (mapping_state='revoked' AND evidence_ref IS NOT NULL AND approved_by IS NOT NULL
      AND approval_ref IS NOT NULL AND approved_at IS NOT NULL AND revoked_at IS NOT NULL)
  )
);
CREATE INDEX w3_tc_agent_mapping_workspace_idx
  ON app.w3_tc_agent_mappings(tenant_id,workspace_id,mapping_state);

CREATE OR REPLACE FUNCTION app.fn_guard_w3_tc_agent_mapping()
RETURNS trigger LANGUAGE plpgsql SET search_path=app,pg_temp AS $$
DECLARE v_tenant uuid; v_workspace uuid;
BEGIN
  SELECT target_tenant_id,target_workspace_id INTO v_tenant,v_workspace
    FROM app.w3_tc_workspace_mappings
   WHERE mapping_id=NEW.workspace_mapping_id;
  IF NOT FOUND OR v_tenant<>NEW.tenant_id OR v_workspace<>NEW.workspace_id THEN
    RAISE EXCEPTION 'agent mapping must remain inside its approved W-3 Workspace crosswalk'
      USING ERRCODE='23514';
  END IF;
  IF TG_OP='UPDATE' THEN
    IF NEW.workspace_mapping_id IS DISTINCT FROM OLD.workspace_mapping_id
       OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
       OR NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
       OR NEW.source_agent_id IS DISTINCT FROM OLD.source_agent_id
       OR NEW.target_agent_id IS DISTINCT FROM OLD.target_agent_id
       OR NEW.mapping_generation NOT IN (OLD.mapping_generation,OLD.mapping_generation+1)
       OR (NEW.mapping_state IS DISTINCT FROM OLD.mapping_state
           AND NEW.mapping_generation<>OLD.mapping_generation+1) THEN
      RAISE EXCEPTION 'agent mapping identity is immutable; state changes increment generation'
        USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION app.fn_guard_w3_tc_agent_mapping() OWNER TO aiws_migrator;
REVOKE ALL ON FUNCTION app.fn_guard_w3_tc_agent_mapping() FROM PUBLIC;
CREATE TRIGGER w3_tc_agent_mapping_guard
  BEFORE INSERT OR UPDATE ON app.w3_tc_agent_mappings
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_w3_tc_agent_mapping();

ALTER TABLE app.w3_tc_agent_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.w3_tc_agent_mappings FORCE ROW LEVEL SECURITY;
ALTER TABLE app.w3_tc_agent_mappings OWNER TO aiws_migrator;
REVOKE ALL ON app.w3_tc_agent_mappings FROM PUBLIC,aiws_app,aiws_readonly,aiws_operator;
GRANT SELECT ON app.w3_tc_agent_mappings,app.agents TO aiws_rls_helper;
CREATE POLICY w3_tc_agent_mapping_migrator ON app.w3_tc_agent_mappings
  FOR ALL TO aiws_migrator USING(true) WITH CHECK(true);

-- Agent IDs cross the W-3/TC boundary only through this TAC-bound resolver.
-- The function returns a TC UUID and the authoritative current agent instruction;
-- it never casts or guesses the source ID. Inactive/missing/revoked mappings fail closed.
CREATE OR REPLACE FUNCTION app.fn_w3_tc_agent_resolve(
  p_source_tenant uuid,
  p_source_workspace text,
  p_source_generation bigint,
  p_source_agent_id text
)
RETURNS TABLE(target_agent_id uuid,agent_instruction text,mapping_generation bigint)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=app,pg_temp
AS $$
DECLARE v_actor uuid; v_tenant uuid; v_workspace uuid; v_scope text;
BEGIN
  IF NOT pg_has_role(session_user,'aiws_app','member') THEN
    RAISE EXCEPTION 'agent resolver requires runtime app role' USING ERRCODE='42501';
  END IF;
  SELECT s.actor_id,s.tenant_id,s.workspace_id,s.scope
    INTO v_actor,v_tenant,v_workspace,v_scope
    FROM app.fn_session_context() s;
  IF v_actor IS NULL OR v_scope<>'workspace' OR v_tenant IS NULL OR v_workspace IS NULL
     OR app.fn_session_actor_type() NOT IN ('worker','webhook') THEN
    RAISE EXCEPTION 'agent resolver requires a live service TAC' USING ERRCODE='42501';
  END IF;
  PERFORM app.fn_worker_assert_active(v_actor,v_tenant,v_workspace);
  IF p_source_agent_id IS NULL OR char_length(p_source_agent_id) NOT BETWEEN 1 AND 128
     OR NOT EXISTS (
       SELECT 1 FROM app.w3_tc_workspace_mappings wm
        WHERE wm.source_tenant_id=p_source_tenant
          AND wm.source_workspace_id=p_source_workspace
          AND wm.source_generation_epoch=p_source_generation
          AND wm.mapping_state='approved'
          AND wm.target_tenant_id=v_tenant
          AND wm.target_workspace_id=v_workspace
     ) THEN
    RAISE EXCEPTION 'agent resolver W-3 Workspace mapping mismatch or stale generation'
      USING ERRCODE='42501';
  END IF;
  RETURN QUERY
    SELECT a.id,a.instruction,m.mapping_generation
      FROM app.w3_tc_workspace_mappings wm
      JOIN app.w3_tc_agent_mappings m
        ON m.workspace_mapping_id=wm.mapping_id
       AND m.tenant_id=wm.target_tenant_id
       AND m.workspace_id=wm.target_workspace_id
      JOIN app.agents a
        ON a.tenant_id=m.tenant_id AND a.workspace_id=m.workspace_id
       AND a.id=m.target_agent_id
     WHERE wm.source_tenant_id=p_source_tenant
       AND wm.source_workspace_id=p_source_workspace
       AND wm.source_generation_epoch=p_source_generation
       AND wm.mapping_state='approved'
       AND wm.target_tenant_id=v_tenant AND wm.target_workspace_id=v_workspace
       AND m.source_agent_id=p_source_agent_id AND m.mapping_state='approved'
       AND a.instruction IS NOT NULL AND char_length(btrim(a.instruction))>0;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'agent identity mapping is absent, inactive, or lacks authoritative instruction'
      USING ERRCODE='42501';
  END IF;
END $$;
ALTER FUNCTION app.fn_w3_tc_agent_resolve(uuid,text,bigint,text) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_w3_tc_agent_resolve(uuid,text,bigint,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_w3_tc_agent_resolve(uuid,text,bigint,text) TO aiws_app;


-- Worker/webhook inbound Lead events are appended through a narrow helper-owned
-- function. Do not broaden the generic aiws_app lead_events INSERT RLS policy.
GRANT SELECT ON app.leads TO aiws_rls_helper;
GRANT INSERT ON app.lead_events TO aiws_rls_helper;

CREATE OR REPLACE FUNCTION app.fn_append_inbound_lead_event(
  p_lead_id uuid,
  p_event_code text,
  p_payload jsonb,
  p_occurred_at timestamptz
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=app,pg_temp
AS $$
DECLARE v_actor uuid; v_tenant uuid; v_workspace uuid; v_event_id uuid;
BEGIN
  IF NOT pg_has_role(session_user,'aiws_app','member') THEN
    RAISE EXCEPTION 'inbound Lead event append requires runtime app role' USING ERRCODE='42501';
  END IF;
  SELECT s.actor_id,s.tenant_id,s.workspace_id
    INTO v_actor,v_tenant,v_workspace
    FROM app.fn_session_context() s
   WHERE s.scope='workspace';
  IF v_actor IS NULL OR v_tenant IS NULL OR v_workspace IS NULL
     OR app.fn_session_actor_type() NOT IN ('worker','webhook') THEN
    RAISE EXCEPTION 'inbound Lead event append requires a live service TAC' USING ERRCODE='42501';
  END IF;
  PERFORM app.fn_worker_assert_active(v_actor,v_tenant,v_workspace);
  RAISE NOTICE 'W5 lead event helper current_user=%, session_user=%, insert_privilege=%',
    current_user,session_user,has_table_privilege(current_user,'app.lead_events','INSERT');
  IF p_event_code<>'inbound_message' OR p_payload IS NULL
     OR pg_column_size(p_payload)>16384 OR p_occurred_at IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM app.leads l
        WHERE l.id=p_lead_id AND l.tenant_id=v_tenant AND l.workspace_id=v_workspace
     ) THEN
    RAISE EXCEPTION 'inbound Lead event scope or payload is invalid' USING ERRCODE='42501';
  END IF;
  INSERT INTO app.lead_events(tenant_id,workspace_id,lead_id,event_code,payload,occurred_at)
  VALUES(v_tenant,v_workspace,p_lead_id,p_event_code,p_payload,p_occurred_at)
  RETURNING id INTO v_event_id;
  RETURN v_event_id;
END $$;
ALTER FUNCTION app.fn_append_inbound_lead_event(uuid,text,jsonb,timestamptz) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_append_inbound_lead_event(uuid,text,jsonb,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_append_inbound_lead_event(uuid,text,jsonb,timestamptz) TO aiws_app;
