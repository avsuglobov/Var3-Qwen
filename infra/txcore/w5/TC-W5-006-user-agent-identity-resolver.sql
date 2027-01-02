-- TC-W5-006 — user-TAC resolver for owner-approved W-3 -> TC agent identity mappings.
-- Additive only. The existing worker-only resolver remains unchanged.
BEGIN;

GRANT SELECT ON app.w3_tc_agent_mappings, app.w3_tc_workspace_mappings, app.agents
  TO aiws_rls_helper;

CREATE OR REPLACE FUNCTION app.fn_w3_tc_agent_identity_resolve(
  p_source_tenant uuid,
  p_source_workspace text,
  p_source_generation bigint,
  p_source_agent_id text
)
RETURNS TABLE(target_agent_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=app,pg_temp
AS $$
DECLARE
  v_actor uuid;
  v_tenant uuid;
  v_workspace uuid;
  v_scope text;
BEGIN
  IF NOT pg_has_role(session_user,'aiws_app','member') THEN
    RAISE EXCEPTION 'agent identity resolver requires runtime app role'
      USING ERRCODE='42501';
  END IF;

  SELECT s.actor_id,s.tenant_id,s.workspace_id,s.scope
    INTO v_actor,v_tenant,v_workspace,v_scope
    FROM app.fn_session_context() s;

  IF v_actor IS NULL OR v_tenant IS NULL OR v_workspace IS NULL
     OR v_scope<>'workspace'
     OR app.fn_session_actor_type()<>'user' THEN
    RAISE EXCEPTION 'agent identity resolver requires a live user Workspace TAC'
      USING ERRCODE='42501';
  END IF;

  IF p_source_tenant IS NULL OR p_source_workspace IS NULL
     OR p_source_generation IS NULL OR p_source_generation<1
     OR p_source_agent_id IS NULL
     OR char_length(p_source_agent_id) NOT BETWEEN 1 AND 128 THEN
    RAISE EXCEPTION 'agent identity resolver source scope is invalid'
      USING ERRCODE='42501';
  END IF;

  RETURN QUERY
    SELECT a.id
      FROM app.w3_tc_workspace_mappings wm
      JOIN app.w3_tc_agent_mappings am
        ON am.workspace_mapping_id=wm.mapping_id
       AND am.tenant_id=wm.target_tenant_id
       AND am.workspace_id=wm.target_workspace_id
      JOIN app.agents a
        ON a.id=am.target_agent_id
       AND a.tenant_id=am.tenant_id
       AND a.workspace_id=am.workspace_id
     WHERE wm.source_tenant_id=p_source_tenant
       AND wm.source_workspace_id=p_source_workspace
       AND wm.source_generation_epoch=p_source_generation
       AND wm.mapping_state='approved'
       AND wm.target_tenant_id=v_tenant
       AND wm.target_workspace_id=v_workspace
       AND am.source_agent_id=p_source_agent_id
       AND am.mapping_state='approved'
       AND am.evidence_ref IS NOT NULL
       AND am.approved_by IS NOT NULL
       AND am.approval_ref IS NOT NULL
       AND am.approved_at IS NOT NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'agent identity mapping is absent, unapproved, revoked, or outside current Workspace'
      USING ERRCODE='42501';
  END IF;
END
$$;

ALTER FUNCTION app.fn_w3_tc_agent_identity_resolve(uuid,text,bigint,text)
  OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_w3_tc_agent_identity_resolve(uuid,text,bigint,text)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_w3_tc_agent_identity_resolve(uuid,text,bigint,text)
  TO aiws_app;

-- User-TAC event appender: append-only, Workspace-fenced and intentionally
-- narrower than a generic INSERT policy on app.lead_events.
GRANT SELECT ON app.leads TO aiws_rls_helper;
GRANT INSERT ON app.lead_events TO aiws_rls_helper;
CREATE OR REPLACE FUNCTION app.fn_append_user_lead_events(
  p_lead_id uuid,
  p_events jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=app,pg_temp
AS $$
DECLARE
  v_actor uuid;
  v_tenant uuid;
  v_workspace uuid;
  v_scope text;
  v_count integer := 0;
  v_event jsonb;
BEGIN
  IF NOT pg_has_role(session_user,'aiws_app','member') THEN
    RAISE EXCEPTION 'Lead event append requires runtime app role'
      USING ERRCODE='42501';
  END IF;
  SELECT s.actor_id,s.tenant_id,s.workspace_id,s.scope
    INTO v_actor,v_tenant,v_workspace,v_scope
    FROM app.fn_session_context() s;
  IF v_actor IS NULL OR v_tenant IS NULL OR v_workspace IS NULL
     OR v_scope<>'workspace' OR app.fn_session_actor_type()<>'user' THEN
    RAISE EXCEPTION 'Lead event append requires a live user Workspace TAC'
      USING ERRCODE='42501';
  END IF;
  IF p_events IS NULL OR jsonb_typeof(p_events)<>'array'
     OR jsonb_array_length(p_events)>500
     OR NOT EXISTS (
       SELECT 1 FROM app.leads l
        WHERE l.id=p_lead_id AND l.tenant_id=v_tenant AND l.workspace_id=v_workspace
     ) THEN
    RAISE EXCEPTION 'Lead event append scope or event list is invalid'
      USING ERRCODE='42501';
  END IF;
  FOR v_event IN SELECT value FROM jsonb_array_elements(p_events)
  LOOP
    IF jsonb_typeof(v_event)<>'object' OR pg_column_size(v_event)>16384 THEN
      RAISE EXCEPTION 'Lead event payload must be a bounded JSON object'
        USING ERRCODE='22023';
    END IF;
    INSERT INTO app.lead_events(tenant_id,workspace_id,lead_id,event_code,payload,occurred_at)
    VALUES(v_tenant,v_workspace,p_lead_id,'legacy_event',v_event,now());
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END
$$;
ALTER FUNCTION app.fn_append_user_lead_events(uuid,jsonb) OWNER TO aiws_rls_helper;
REVOKE ALL ON FUNCTION app.fn_append_user_lead_events(uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_append_user_lead_events(uuid,jsonb) TO aiws_app;

COMMIT;
