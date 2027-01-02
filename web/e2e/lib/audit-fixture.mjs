/* Isolated SaaS fixture for the standalone accessibility E2E suite. */
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertUiAuditDatabase, assertUiAuditFileFixture } from "./ui-audit-db-safety.mjs";

const require = createRequire(import.meta.url);
const ADMIN = { login: "admin", password: "Password123" };
// E2E commands run with working-directory=web; this must match system.check.mjs .data paths.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export async function resetUiAuditControlPlane() {
  if (process.env.AIWS_DB_DRIVER !== "postgres" || !process.env.DATABASE_URL) {
    throw new Error("UI a11y audit requires its isolated PostgreSQL service (AIWS_DB_DRIVER=postgres)");
  }
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    await assertUiAuditDatabase(pool);
    const tables = await pool.query(
      "SELECT to_regclass('public.workspaces') AS workspaces, to_regclass('public.saas_tenants') AS tenants"
    );
    if (!tables.rows[0]?.workspaces || !tables.rows[0]?.tenants) {
      throw new Error("UI a11y audit database schema is not initialized");
    }
    await pool.query(`TRUNCATE TABLE
      workspaces,
      saas_tenants,
      saas_platform_operator_grants,
      saas_control_plane_audit
    CASCADE`);
  } finally {
    await pool.end();
  }
}

export async function resetUiAuditFixture() {
  await resetUiAuditControlPlane();
  // Remove only this workflow run's workspace-local file fixture; reject symlinks/out-of-workspace paths.
  const dataDir = assertUiAuditFileFixture({ root: ROOT, dataDir: path.join(ROOT, ".data") });
  rmSync(dataDir, { force: true, recursive: true });
}

async function bootstrapAdmin(base) {
  const response = await fetch(base + "/api/auth/bootstrap", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ login: ADMIN.login, password: ADMIN.password, password2: ADMIN.password })
  });
  if (!response.ok) {
    throw new Error("a11y admin bootstrap → " + response.status + " " + (await response.text()).slice(0, 160));
  }
  const cookie = response.headers.get("set-cookie")?.split(";")[0] ?? "";
  if (!cookie) throw new Error("a11y admin bootstrap did not return a session cookie");
  return cookie;
}

async function provisionAuditTenant(base, cookie) {
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const tenantId = randomUUID();
  let userId;
  let workspaceId;
  try {
    await assertUiAuditDatabase(pool);
    const admins = await pool.query(`SELECT wm.workspace_id, wm.user_id
      FROM workspace_members wm JOIN workspaces w ON w.id = wm.workspace_id
      WHERE wm.role = 'admin'`);
    if (admins.rows.length !== 1) throw new Error("a11y fixture expected exactly one admin Workspace");
    workspaceId = String(admins.rows[0].workspace_id);

    const memberships = await pool.query(
      "SELECT user_id, role FROM workspace_members WHERE workspace_id = $1", [workspaceId]
    );
    if (memberships.rows.length !== 1 || memberships.rows[0].role !== "admin") {
      throw new Error("a11y fixture expected exactly one admin Workspace membership");
    }
    userId = String(memberships.rows[0].user_id);

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "INSERT INTO saas_tenants (id, name, status) VALUES ($1, $2, 'active')",
        [tenantId, "Ephemeral UI a11y Tenant"]
      );
      await client.query(`INSERT INTO saas_tenant_workspaces
        (workspace_id, tenant_id, mapping_state, approved_at, approved_by)
        VALUES ($1, $2, 'approved', now(), $3)`,
        [workspaceId, tenantId, userId]
      );
      await client.query(`INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status)
        VALUES ($1, $2, 'tenant_admin', 'active')`, [tenantId, userId]);
      await client.query(`INSERT INTO saas_platform_operator_grants (user_id, status, granted_by)
        VALUES ($1, 'active', $1)
        ON CONFLICT (user_id) DO UPDATE SET status = 'active', granted_by = EXCLUDED.granted_by,
          revoked_by = NULL, revoked_at = NULL`, [userId]);
      await client.query(`INSERT INTO saas_control_plane_audit
        (id, actor_user_id, tenant_id, workspace_id, action, target_type, target_id, outcome, metadata)
        VALUES
        ($1, $2, $3, $4, 'tenant.created', 'tenant', $7, 'success', $5::jsonb),
        ($6, $2, $3, $4, 'workspace.mapping.approved', 'workspace', $4, 'success', $5::jsonb)`,
        [randomUUID(), userId, tenantId, workspaceId,
          JSON.stringify({ fixture: "ui-a11y", fixtureOnly: true }), randomUUID(), tenantId]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }

  const switched = await fetch(base + "/api/workspaces/switch", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ workspaceId })
  });
  if (!switched.ok) {
    throw new Error("a11y Workspace switch → " + switched.status + " " + (await switched.text()).slice(0, 160));
  }
  // Workspace switching may rotate the session or issue a workspace-selection cookie.
  const issued = typeof switched.headers.getSetCookie === "function"
    ? switched.headers.getSetCookie()
    : [switched.headers.get("set-cookie")].filter(Boolean);
  const browserCookies = new Map();
  for (const value of [cookie, ...issued]) {
    const pair = value.split(";")[0];
    const separator = pair.indexOf("=");
    if (separator > 0) browserCookies.set(pair.slice(0, separator), pair);
  }
  return { browserCookies: [...browserCookies.values()], userId, workspaceId };
}

export async function provisionA11yTenant(base, { includeIdentity = false } = {}) {
  const cookie = await bootstrapAdmin(base);
  const fixture = await provisionAuditTenant(base, cookie);
  const demo = await fetch(base + "/api/data/demo", { method: "POST", headers: { cookie } });
  if (!demo.ok) throw new Error("a11y demo seed → " + demo.status + " " + (await demo.text()).slice(0, 160));
  return includeIdentity ? fixture : fixture.browserCookies;
}

// Backward-compatible name for the dedicated accessibility suite.
export const resetA11yFixture = resetUiAuditFixture;


/**
 * Grant Platform Operator authority only to an explicitly named synthetic user in the
 * disposable UI-audit PostgreSQL database. Production grants remain owner-approved.
 */
export async function grantUiAuditPlatformOperator(userId) {
  if (typeof userId !== "string" || userId.trim().length === 0) {
    throw new Error("UI audit Platform Operator fixture requires a user ID");
  }
  if (process.env.AIWS_DB_DRIVER !== "postgres" || !process.env.DATABASE_URL) {
    throw new Error("UI audit Platform Operator fixture requires its isolated PostgreSQL service");
  }
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    await assertUiAuditDatabase(pool);
    await pool.query(
      "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $1)",
      [userId]
    );
  } finally {
    await pool.end();
  }
}
