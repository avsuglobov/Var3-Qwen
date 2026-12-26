-- LEGACY A-FORMAT READ-ONLY inventory; not the canonical TC package v1 export validator.
-- Canonical sanitized export validation: infra/txcore/contracts/tc0201_0205_v1/validate.py
-- TC-0201..TC-0205 READ-ONLY preflight.
-- No INSERT/UPDATE/DELETE/DDL/CALL statements are present.
BEGIN TRANSACTION READ ONLY;
SELECT current_database() AS database_name, current_setting('server_version_num') AS server_version_num, pg_is_in_recovery() AS is_replica;
SELECT required.object_name, to_regclass(required.object_name) IS NOT NULL AS present
FROM (VALUES ('app.tenants'),('app.users'),('app.tenant_memberships'),('app.workspaces'),('app.workspace_memberships'),('app.tenant_control'),('app.workspace_control'),('app.plans'),('app.plan_versions'),('app.subscriptions')) AS required(object_name)
ORDER BY required.object_name;
SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled, c.relforcerowsecurity AS rls_forced
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='app' AND c.relname IN ('tenants','users','tenant_memberships','workspaces','workspace_memberships','tenant_control','workspace_control','plans','plan_versions','subscriptions')
ORDER BY c.relname;
SELECT 'TC-0201 tenants' AS check_name,count(*)::bigint AS row_count FROM app.tenants
UNION ALL SELECT 'TC-0202 users',count(*)::bigint FROM app.users
UNION ALL SELECT 'TC-0203 tenant memberships',count(*)::bigint FROM app.tenant_memberships
UNION ALL SELECT 'TC-0203 workspace memberships',count(*)::bigint FROM app.workspace_memberships
UNION ALL SELECT 'TC-0204 plans',count(*)::bigint FROM app.plans
UNION ALL SELECT 'TC-0204 plan versions',count(*)::bigint FROM app.plan_versions
UNION ALL SELECT 'TC-0205 active subscriptions',count(*)::bigint FROM app.subscriptions WHERE status IN ('active','pending_change');
ROLLBACK;
