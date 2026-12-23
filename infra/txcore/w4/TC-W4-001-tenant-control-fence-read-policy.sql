-- TC-W4-001 «Tenant control fence visibility» — W-4 additive schema extension.
-- NOT part of immutable TC-0101..TC-0108 / v1.5.1 reference migrations.
-- This file is currently applied ONLY by the disposable W-4 PG16/PG17 acceptance
-- workflow. It must not be run on staging/production without separate approval
-- and inclusion in an owner-approved migration plan.
--
-- app.tenant_control is tenant-scoped but has no workspace_id, so the generic
-- workspace RLS policy generator in TC-0108 intentionally does not cover it.
-- TX-1/TX-2 need read-only access to the caller's own fence generation/status.
-- No INSERT/UPDATE/DELETE policy is granted to aiws_app.

DROP POLICY IF EXISTS tenant_control_read ON app.tenant_control;
CREATE POLICY tenant_control_read ON app.tenant_control
  FOR SELECT TO aiws_app
  USING (
    app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id)
  );
