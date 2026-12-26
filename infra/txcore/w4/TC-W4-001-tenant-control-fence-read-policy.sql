-- TC-W4-001 «Tenant/workspace control fence visibility» — W-4 additive schema extension.
-- NOT part of immutable TC-0101..TC-0108 / v1.5.1 reference migrations.
-- This file is currently applied ONLY by the disposable W-4 PG16/PG17 acceptance
-- workflow. It must not be run on staging/production without separate approval
-- and inclusion in an owner-approved migration plan.
--
-- app.tenant_control is tenant-scoped but has no workspace_id, so the generic
-- workspace RLS policy generator in TC-0108 does not cover it.
-- app.workspace_control DOES have workspace_id, so the generic FOR ALL policy
-- would otherwise let a Tenant member update its own fencing generation/status.
-- Both control tables are fence inputs, never runtime mutation surfaces.
-- aiws_app can read and row-lock only its own fence rows; UPDATE is denied by WITH CHECK(false).

DROP POLICY IF EXISTS tenant_control_read ON app.tenant_control;
CREATE POLICY tenant_control_read ON app.tenant_control
  FOR SELECT TO aiws_app
  USING (
    app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id)
  );

-- SELECT ... FOR SHARE also requires an UPDATE policy to identify lockable
-- rows. USING permits row locking for an authorized member; WITH CHECK(false)
-- makes every actual UPDATE impossible. No control-plane mutation is granted.
DROP POLICY IF EXISTS tenant_control_lock ON app.tenant_control;
CREATE POLICY tenant_control_lock ON app.tenant_control
  FOR UPDATE TO aiws_app
  USING (
    app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id)
  )
  WITH CHECK (false);

DROP POLICY IF EXISTS tenant_workspace_app ON app.workspace_control;
CREATE POLICY workspace_control_read ON app.workspace_control
  FOR SELECT TO aiws_app
  USING (
    app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id)
    AND workspace_id = app.fn_session_workspace_id()
    AND app.fn_actor_is_workspace_member(
      app.fn_session_actor_id(), workspace_id, tenant_id
    )
  );

-- Permit row-level FOR SHARE locks without opening the mutation surface.
DROP POLICY IF EXISTS workspace_control_lock ON app.workspace_control;
CREATE POLICY workspace_control_lock ON app.workspace_control
  FOR UPDATE TO aiws_app
  USING (
    app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id)
    AND workspace_id = app.fn_session_workspace_id()
    AND app.fn_actor_is_workspace_member(
      app.fn_session_actor_id(), workspace_id, tenant_id
    )
  )
  WITH CHECK (false);
