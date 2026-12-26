/**
 * Disposable authenticated UI-audit fixture.
 *
 * Tenant, Tenant Admin membership, Workspace, Workspace membership and Workspace
 * mapping are created ONLY through the same HTTP lifecycle endpoints used by the app.
 * The sole direct SQL seed is an independent Platform Operator grant for a synthetic
 * viewer account, because the repository intentionally has no public grant-creation API.
 * This script refuses non-local/non-aiws_audit databases and requires an explicit opt-in.
 */
import { randomUUID } from "node:crypto";
import { Pool } from "pg";

export function assertDisposableEnvironment(baseUrl) {
  if (process.env.AIWS_TEST_FIXTURE_OWNER_APPROVED !== "1") {
    throw new Error("Owner approval for synthetic UI audit identities is required before fixture execution");
  }
  if (process.env.AIWS_TEST_FIXTURE_ENABLED !== "1") {
    throw new Error("Set AIWS_TEST_FIXTURE_ENABLED=1 to enable the disposable UI fixture");
  }
  if (process.env.AIWS_DB_DRIVER !== "postgres" || !process.env.DATABASE_URL) {
    throw new Error("The UI fixture requires AIWS_DB_DRIVER=postgres and DATABASE_URL");
  }
  const database = new URL(process.env.DATABASE_URL);
  if (!["localhost", "127.0.0.1", "::1"].includes(database.hostname) ||
      database.pathname.replace(/^\//, "") !== "aiws_audit") {
    throw new Error("Refusing fixture outside local disposable database aiws_audit");
  }
  const base = new URL(baseUrl);
  if (!["localhost", "127.0.0.1", "::1"].includes(base.hostname)) {
    throw new Error("Refusing UI fixture against a non-local application host");
  }
}

function sessionCookie(response) {
  const raw = response.headers.get("set-cookie") ?? "";
  const match = raw.match(/(?:^|,\s*)(aiws_session=[^;,]+)/);
  if (!match) throw new Error("Authentication response did not issue an aiws_session cookie");
  return match[1];
}

async function api(baseUrl, path, { cookie, method = "GET", body } = {}) {
  const response = await fetch(new URL(path, baseUrl), {
    method,
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(body !== undefined ? { "content-type": "application/json" } : {})
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  const text = await response.text();
  let payload = null;
  try { payload = text ? JSON.parse(text) : null; } catch { /* preserve status and bounded body below */ }
  if (!response.ok) {
    throw new Error(`${method} ${path} → ${response.status}: ${text.slice(0, 240)}`);
  }
  return { payload, response };
}

/**
 * @param {{baseUrl:string, adminCookie:string}} input
 * @returns {Promise<{tenantId:string,workspaceIds:string[],tenantAdminCookie:string,operatorCookie:string}>}
 */
export async function provisionUiAuditFixture({ baseUrl, adminCookie }) {
  assertDisposableEnvironment(baseUrl);
  if (!adminCookie || !/^aiws_session=/.test(adminCookie)) {
    throw new Error("A real bootstrap-issued admin session cookie is required");
  }

  const { payload: users } = await api(baseUrl, "/api/auth/users", { cookie: adminCookie });
  const admins = (users?.users ?? []).filter((user) => user.role === "admin");
  if (admins.length !== 1) {
    throw new Error("Disposable UI fixture requires exactly one bootstrap administrator");
  }
  const bootstrapAdmin = admins[0];

  const tenantAdminPassword = `UiTenant-${randomUUID()}9`;
  const tenantAdminLogin = `uitenant_${randomUUID().replace(/-/g, "").slice(0, 14)}`;
  await api(baseUrl, "/api/auth/users", {
    cookie: adminCookie,
    method: "POST",
    body: { login: tenantAdminLogin, password: tenantAdminPassword, password2: tenantAdminPassword, role: "viewer" }
  });
  const { response: tenantAdminLoginResponse } = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { login: tenantAdminLogin, password: tenantAdminPassword }
  });
  const tenantAdminCookie = sessionCookie(tenantAdminLoginResponse);

  const operatorPassword = `UiAudit-${randomUUID()}9`;
  const operatorLogin = `uiop_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const { payload: operator } = await api(baseUrl, "/api/auth/users", {
    cookie: adminCookie,
    method: "POST",
    body: { login: operatorLogin, password: operatorPassword, password2: operatorPassword, role: "viewer" }
  });

  // This is a permission bootstrap only. No Tenant, Workspace, membership or mapping
  // row is inserted here. The operator user itself was created through /api/auth/users.
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO saas_platform_operator_grants (user_id, status, granted_by)
       VALUES ($1, 'active', $2)`,
      [operator.id, bootstrapAdmin.id]
    );
    await client.query(
      `INSERT INTO saas_control_plane_audit
         (id, actor_user_id, tenant_id, workspace_id, action, target_type, target_id, outcome, metadata)
       VALUES ($1, $2, NULL, NULL, 'platform.operator.fixture_granted', 'user', $3, 'success', $4::jsonb)`,
      [randomUUID(), bootstrapAdmin.id, operator.id, JSON.stringify({ fixture: "ui-audit", disposableOnly: true })]
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }

  const { response: loginResponse } = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { login: operatorLogin, password: operatorPassword }
  });
  const operatorCookie = sessionCookie(loginResponse);

  const { payload: registration } = await api(baseUrl, "/api/tenants/register", {
    cookie: tenantAdminCookie,
    method: "POST",
    body: { name: `Disposable UI Tenant ${randomUUID().slice(0, 8)}` }
  });
  const tenantId = registration?.tenant?.id;
  if (!tenantId || registration?.tenant?.status !== "pending") {
    throw new Error("Tenant registration did not return a pending Tenant");
  }

  await api(baseUrl, `/api/platform/tenants/${tenantId}/activate`, {
    cookie: operatorCookie,
    method: "POST",
    body: {}
  });

  const { payload: first } = await api(baseUrl, "/api/tenants/first-workspace", {
    cookie: tenantAdminCookie,
    method: "POST",
    body: { name: "Audit Workspace One" }
  });
  const firstWorkspaceId = first?.workspace?.id;
  if (!firstWorkspaceId || first?.activeWorkspaceId !== firstWorkspaceId) {
    throw new Error("First Workspace lifecycle did not select the created Workspace");
  }

  const { payload: second } = await api(baseUrl, "/api/workspaces", {
    cookie: tenantAdminCookie,
    method: "POST",
    body: { name: "Audit Workspace Two" }
  });
  const secondWorkspaceId = second?.workspace?.id;
  if (!secondWorkspaceId) throw new Error("Second Workspace creation did not return an ID");

  const { payload: discovery } = await api(baseUrl, "/api/workspaces", { cookie: tenantAdminCookie });
  const workspaceIds = (discovery?.workspaces ?? []).map((workspace) => workspace.id);
  if (!workspaceIds.includes(firstWorkspaceId) || !workspaceIds.includes(secondWorkspaceId)) {
    throw new Error("Authenticated Workspace discovery did not return both lifecycle-created Workspaces");
  }
  if (discovery?.context?.kind !== "workspace_selected" ||
      discovery?.context?.capabilities?.canCreateWorkspace !== true) {
    throw new Error("Workspace discovery did not return the expected server-derived Tenant Admin context");
  }

  return { tenantId, workspaceIds, tenantAdminCookie, operatorCookie };
}
