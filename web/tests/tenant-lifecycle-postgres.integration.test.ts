import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { migratePostgres } from "@/lib/server/storage/pg-migrations";
import { assertPgSafeHarness } from "@/lib/server/storage/pg-safe-harness";
import type { AuthBlock } from "@/lib/integrations/types";

const adminUrl = process.env.TXCORE_TEST_MIGRATION_URL;
if (process.env.AIWS_PG_LIVE_REQUIRED === "1" && !adminUrl) {
  throw new Error("AIWS_PG_LIVE_REQUIRED=1, but TXCORE_TEST_MIGRATION_URL is missing");
}
const enabled = Boolean(adminUrl);

describe.skipIf(!enabled)("W-4 Greenfield Tenant lifecycle — live PostgreSQL", () => {
  let pool: Pool;
  let dataDir = "";
  let registerTenant: typeof import("@/lib/server/tenant-registration").registerGreenfieldTenant;
  let activateTenant: typeof import("@/lib/server/tenant-activation").activatePendingTenant;
  let setMembership: typeof import("@/lib/server/tenant-control-plane").setTenantMembership;
  let provisionFirstWorkspace: typeof import("@/lib/server/tenant-first-workspace").provisionFirstTenantWorkspace;
  let resolveTenantContext: typeof import("@/lib/server/tenant-context-store").resolveRuntimeTenantRequestContext;
  let listTenantWorkspaces: typeof import("@/lib/server/tenant-context-store").listRuntimeTenantWorkspaces;
  let createAccount: typeof import("@/lib/server/auth").createUser;
  let readAuth: typeof import("@/lib/server/secrets").readAuthBlock;
  let writeAuth: typeof import("@/lib/server/secrets").writeAuthBlock;
  let loginHttp: typeof import("@/app/api/auth/login/route").POST;
  let registerHttp: typeof import("@/app/api/tenants/register/route").POST;
  let activateHttp: typeof import("@/app/api/platform/tenants/[tenantId]/activate/route").POST;
  let firstWorkspaceHttp: typeof import("@/app/api/tenants/first-workspace/route").POST;
  let switchWorkspaceHttp: typeof import("@/app/api/workspaces/switch/route").POST;
  let guardTenant: typeof import("@/lib/server/auth").guardTenantApi;
  let currentWorkspaceContext: typeof import("@/lib/server/workspaces/context").workspaceContext;

  beforeAll(async () => {
    pool = new Pool({ connectionString: adminUrl, max: 8 });
    await assertPgSafeHarness(pool, adminUrl!, "tenant-lifecycle", "migrator");
    await migratePostgres(pool);

    // Configure the application store before importing its singleton-backed services.
    process.env.AIWS_DB_DRIVER = "postgres";
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL!;
    dataDir = mkdtempSync(join(tmpdir(), "aiws-w4-greenfield-"));
    process.env.AIWS_DATA_DIR = dataDir;

    ({ registerGreenfieldTenant: registerTenant } = await import("@/lib/server/tenant-registration"));
    ({ activatePendingTenant: activateTenant } = await import("@/lib/server/tenant-activation"));
    ({ setTenantMembership: setMembership } = await import("@/lib/server/tenant-control-plane"));
    ({ provisionFirstTenantWorkspace: provisionFirstWorkspace } = await import("@/lib/server/tenant-first-workspace"));
    ({ resolveRuntimeTenantRequestContext: resolveTenantContext, listRuntimeTenantWorkspaces: listTenantWorkspaces } =
      await import("@/lib/server/tenant-context-store"));
    ({ createUser: createAccount, guardTenantApi: guardTenant } = await import("@/lib/server/auth"));
    ({ readAuthBlock: readAuth, writeAuthBlock: writeAuth } = await import("@/lib/server/secrets"));
    ({ workspaceContext: currentWorkspaceContext } = await import("@/lib/server/workspaces/context"));
    ({ POST: loginHttp } = await import("@/app/api/auth/login/route"));
    ({ POST: registerHttp } = await import("@/app/api/tenants/register/route"));
    ({ POST: activateHttp } = await import("@/app/api/platform/tenants/[tenantId]/activate/route"));
    ({ POST: firstWorkspaceHttp } = await import("@/app/api/tenants/first-workspace/route"));
    ({ POST: switchWorkspaceHttp } = await import("@/app/api/workspaces/switch/route"));
  });

  afterAll(async () => {
    if (pool) await pool.end();
    if (dataDir) rmSync(dataDir, { recursive: true, force: true });
  });

  it("deduplicates concurrent first-Tenant registration for the same account", async () => {
    const actorUserId = "w4-register-race-" + randomUUID();
    const attempts = await Promise.all([
      registerTenant({ actorUserId, name: "Synthetic registration race A" }),
      registerTenant({ actorUserId, name: "Synthetic registration race B" })
    ]);

    expect(attempts.map((item) => item.tenantId).filter((id, index, all) => all.indexOf(id) === index)).toHaveLength(1);
    expect(attempts.map((item) => item.replayed).sort()).toEqual([false, true]);
    expect(attempts[0].status).toBe("pending");
    expect(attempts[1].status).toBe("pending");

    const tenants = await pool.query(
      `SELECT t.id, t.status, tm.role, tm.status AS membership_status
         FROM saas_tenants t
         JOIN saas_tenant_memberships tm ON tm.tenant_id = t.id
        WHERE tm.user_id = $1 AND tm.role = 'tenant_admin'`,
      [actorUserId]
    );
    expect(tenants.rows).toHaveLength(1);
    expect(tenants.rows[0]).toMatchObject({
      id: attempts[0].tenantId,
      status: "pending",
      role: "tenant_admin",
      membership_status: "active"
    });

    const audit = await pool.query(
      "SELECT action FROM saas_control_plane_audit WHERE tenant_id = $1 AND action = 'tenant.registration.pending'",
      [attempts[0].tenantId]
    );
    expect(audit.rows).toHaveLength(1);
  });

  it("registers, activates exactly once under concurrency, then provisions the first approved Workspace", async () => {
    const tenantAdminId = "w4-greenfield-admin-" + randomUUID();
    const operatorId = "w4-greenfield-operator-" + randomUUID();

    const registered = await registerTenant({
      actorUserId: tenantAdminId,
      name: "Synthetic Greenfield Tenant"
    });
    expect(registered).toMatchObject({ generationEpoch: 1, status: "pending" });

    const pending = await pool.query(
      "SELECT status, generation_epoch FROM saas_tenants WHERE id = $1",
      [registered.tenantId]
    );
    expect(pending.rows).toEqual([{ status: "pending", generation_epoch: "1" }]);

    const initialMembership = await pool.query(
      "SELECT role, status, scope_generation_epoch FROM saas_tenant_memberships WHERE tenant_id = $1 AND user_id = $2",
      [registered.tenantId, tenantAdminId]
    );
    expect(initialMembership.rows).toEqual([{
      role: "tenant_admin",
      status: "active",
      scope_generation_epoch: "1"
    }]);

    // Explicit synthetic grant in this disposable CI database only. No migration seed.
    await pool.query(
      "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $2)",
      [operatorId, "w4-ci-owner-approval"]
    );

    const activationAttempts = await Promise.allSettled([
      activateTenant({ actorUserId: operatorId, tenantId: registered.tenantId }),
      activateTenant({ actorUserId: operatorId, tenantId: registered.tenantId })
    ]);
    const successes = activationAttempts.filter((item) => item.status === "fulfilled");
    const failures = activationAttempts.filter((item) => item.status === "rejected");
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);

    const active = await pool.query(
      "SELECT status, generation_epoch FROM saas_tenants WHERE id = $1",
      [registered.tenantId]
    );
    expect(active.rows).toEqual([{ status: "active", generation_epoch: "2" }]);

    const synchronizedMembership = await pool.query(
      "SELECT scope_generation_epoch, version FROM saas_tenant_memberships WHERE tenant_id = $1 AND user_id = $2",
      [registered.tenantId, tenantAdminId]
    );
    expect(synchronizedMembership.rows).toEqual([{
      scope_generation_epoch: "2",
      version: "2"
    }]);

    const firstWorkspaceAttempts = await Promise.all([
      provisionFirstWorkspace({ actorUserId: tenantAdminId, name: "First Greenfield Workspace" }),
      provisionFirstWorkspace({ actorUserId: tenantAdminId, name: "Retry Greenfield Workspace" })
    ]);
    const created = firstWorkspaceAttempts[0];
    expect(created.workspaceId).toBeTruthy();
    expect(firstWorkspaceAttempts[1].workspaceId).toBe(created.workspaceId);
    expect(firstWorkspaceAttempts.map((item) => item.replayed).sort()).toEqual([false, true]);

    const resolvedContext = await resolveTenantContext(tenantAdminId, created.workspaceId);
    expect(resolvedContext).toMatchObject({
      tenantId: registered.tenantId,
      userId: tenantAdminId,
      workspaceId: created.workspaceId,
      tenantRole: "tenant_admin"
    });
    const discovered = await listTenantWorkspaces(tenantAdminId);
    expect(discovered.map((workspace) => workspace.id)).toContain(created.workspaceId);

    const mapping = await pool.query(
      "SELECT mapping_state, approved_by FROM saas_tenant_workspaces WHERE workspace_id = $1 AND tenant_id = $2",
      [created.workspaceId, registered.tenantId]
    );
    expect(mapping.rows).toEqual([{ mapping_state: "approved", approved_by: tenantAdminId }]);

    const workspaceMembership = await pool.query(
      "SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2",
      [created.workspaceId, tenantAdminId]
    );
    expect(workspaceMembership.rows).toEqual([{ role: "admin" }]);

    const audit = await pool.query(
      "SELECT action FROM saas_control_plane_audit WHERE tenant_id = $1 ORDER BY occurred_at, action",
      [registered.tenantId]
    );
    expect(audit.rows.map((row) => row.action).sort()).toEqual([
      "tenant.activated",
      "tenant.registration.pending",
      "workspace.provisioned"
    ].sort());
  });

  it("executes the authenticated HTTP onboarding path and enforces Tenant scope before and after activation", async () => {
    const password = "GreenfieldPass123";
    const tenantLogin = "w4tenant" + randomUUID().replaceAll("-", "").slice(0, 10);
    const operatorLogin = "w4operator" + randomUUID().replaceAll("-", "").slice(0, 10);
    const initialAuth = (readAuth() ?? {
      users: [], sessions: [], fails: [], apiKeys: [], audit: []
    }) as AuthBlock;
    const tenantAccount = createAccount(initialAuth, tenantLogin, password, "admin");
    writeAuth(tenantAccount.auth);

    const login = async (loginName: string) => {
      const response = await loginHttp(new Request("http://local/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ login: loginName, password })
      }));
      expect(response.status).toBe(200);
      const cookie = response.headers.get("set-cookie")?.split(";")[0];
      expect(cookie).toMatch(/^aiws_session=/);
      return cookie!;
    };
    const tenantCookie = await login(tenantLogin);

    const registration = await registerHttp(new Request("http://local/api/tenants/register", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: tenantCookie },
      body: JSON.stringify({ name: "HTTP Greenfield Tenant" })
    }));
    expect(registration.status).toBe(202);
    const registrationBody = await registration.json() as { tenant: { id: string; status: string } };
    expect(registrationBody.tenant.status).toBe("pending");
    const tenantId = registrationBody.tenant.id;

    const preActivationAccess = await guardTenant(new Request("http://local/api/tenant-protected", {
      method: "GET", headers: { cookie: tenantCookie }
    }));
    expect(preActivationAccess?.status).toBe(403);
    const preActivationWorkspace = await firstWorkspaceHttp(new Request("http://local/api/tenants/first-workspace", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: tenantCookie },
      body: JSON.stringify({ name: "Must remain unavailable" })
    }));
    expect(preActivationWorkspace.status).toBe(403);

    const operatorAccount = createAccount(readAuth() as AuthBlock, operatorLogin, password, "admin");
    writeAuth(operatorAccount.auth);
    const operatorCookie = await login(operatorLogin);
    const operatorId = operatorAccount.user.id;
    await pool.query(
      "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $2)",
      [operatorId, "w4-ci-http-owner-approval"]
    );
    const activation = await activateHttp(new Request("http://local/api/platform/tenants/" + tenantId + "/activate", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: operatorCookie },
      body: "{}"
    }), { params: Promise.resolve({ tenantId }) });
    expect(activation.status).toBe(200);
    expect((await activation.json()).tenant).toMatchObject({ id: tenantId, status: "active", generationEpoch: 2 });

    const firstWorkspace = await firstWorkspaceHttp(new Request("http://local/api/tenants/first-workspace", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: tenantCookie },
      body: JSON.stringify({ name: "HTTP First Workspace" })
    }));
    expect(firstWorkspace.status).toBe(201);
    const workspaceBody = await firstWorkspace.json() as { workspace: { id: string }; activeWorkspaceId: string };
    expect(workspaceBody.activeWorkspaceId).toBe(workspaceBody.workspace.id);

    const switched = await switchWorkspaceHttp(new Request("http://local/api/workspaces/switch", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: tenantCookie },
      body: JSON.stringify({ workspaceId: workspaceBody.workspace.id })
    }));
    expect(switched.status).toBe(200);
    expect((await switched.json()).activeWorkspaceId).toBe(workspaceBody.workspace.id);

    const tenantAccess = await guardTenant(new Request("http://local/api/tenant-protected", {
      method: "GET", headers: { cookie: tenantCookie }
    }));
    expect(tenantAccess).toBeNull();
    expect(currentWorkspaceContext()).toMatchObject({
      tenantId,
      userId: tenantAccount.user.id,
      workspaceId: workspaceBody.workspace.id,
      tenantRole: "tenant_admin"
    });
  });

  it("serializes Workspace provisioning against concurrent Tenant Admin revocation", async () => {
    const adminId = "w4-race-admin-" + randomUUID();
    const backupAdminId = "w4-race-backup-" + randomUUID();
    const operatorId = "w4-race-operator-" + randomUUID();
    const registered = await registerTenant({ actorUserId: adminId, name: "Synthetic race Tenant" });
    await pool.query(
      "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $2)",
      [operatorId, "w4-ci-race-approval"]
    );
    await activateTenant({ actorUserId: operatorId, tenantId: registered.tenantId });
    await setMembership({
      actorUserId: operatorId, tenantId: registered.tenantId, userId: backupAdminId, role: "tenant_admin", status: "active"
    });

    const race = await Promise.allSettled([
      provisionFirstWorkspace({ actorUserId: adminId, name: "Concurrent Workspace" }),
      setMembership({
        actorUserId: operatorId, tenantId: registered.tenantId, userId: adminId, role: "tenant_admin", status: "revoked"
      })
    ]);
    expect(race[1].status).toBe("fulfilled");
    const workspaceAttempt = race[0];
    if (workspaceAttempt.status === "fulfilled") {
      await expect(resolveTenantContext(adminId, workspaceAttempt.value.workspaceId)).resolves.toBeNull();
    } else {
      expect(String(workspaceAttempt.reason)).toContain("Active Tenant Admin membership required");
    }
    await expect(provisionFirstWorkspace({ actorUserId: adminId, name: "Post-revocation Workspace" }))
      .rejects.toThrow("Active Tenant Admin membership required");
  });

  it("revokes a Tenant member on the next request and prevents further Workspace provisioning", async () => {
    const tenantAdminId = "w4-revoke-admin-" + randomUUID();
    const memberId = "w4-revoke-member-" + randomUUID();
    const operatorId = "w4-revoke-operator-" + randomUUID();
    const registered = await registerTenant({ actorUserId: tenantAdminId, name: "Synthetic revocation Tenant" });
    await pool.query(
      "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $2)",
      [operatorId, "w4-ci-revocation-approval"]
    );
    await activateTenant({ actorUserId: operatorId, tenantId: registered.tenantId });
    const workspace = await provisionFirstWorkspace({ actorUserId: tenantAdminId, name: "Revocation Workspace" });

    await setMembership({
      actorUserId: operatorId, tenantId: registered.tenantId, userId: memberId, role: "member", status: "active"
    });
    await pool.query(
      "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'viewer')",
      [workspace.workspaceId, memberId]
    );
    await expect(resolveTenantContext(memberId, workspace.workspaceId)).resolves.toMatchObject({
      tenantId: registered.tenantId, workspaceId: workspace.workspaceId, tenantRole: "member"
    });

    await setMembership({
      actorUserId: operatorId, tenantId: registered.tenantId, userId: memberId, role: "member", status: "revoked"
    });
    await expect(resolveTenantContext(memberId, workspace.workspaceId)).resolves.toBeNull();
    await expect(listTenantWorkspaces(memberId)).resolves.toEqual([]);
    await expect(provisionFirstWorkspace({ actorUserId: memberId, name: "Must remain denied" }))
      .rejects.toThrow("Active Tenant Admin membership required");

    await pool.query(
      "UPDATE saas_platform_operator_grants SET status='revoked', revoked_by=$2, revoked_at=now() WHERE user_id=$1",
      [operatorId, "w4-ci-revocation-test"]
    );
    await expect(setMembership({
      actorUserId: operatorId, tenantId: registered.tenantId, userId: memberId, role: "member", status: "active"
    })).rejects.toThrow("Active platform operator grant required");

    const revoked = await pool.query(
      "SELECT status, version, scope_generation_epoch FROM saas_tenant_memberships WHERE tenant_id=$1 AND user_id=$2",
      [registered.tenantId, memberId]
    );
    expect(revoked.rows).toHaveLength(1);
    expect(revoked.rows[0]).toMatchObject({ status: "revoked", version: "2", scope_generation_epoch: "2" });
  });

  it("keeps activation denied when no independent Platform Operator grant exists", async () => {
    const tenantAdminId = "w4-greenfield-no-operator-" + randomUUID();
    const registered = await registerTenant({
      actorUserId: tenantAdminId,
      name: "Synthetic Tenant Without Operator"
    });

    await expect(provisionFirstWorkspace({
      actorUserId: tenantAdminId,
      name: "Must not exist before activation"
    })).rejects.toThrow("Active Tenant Admin membership required");

    await expect(activateTenant({
      actorUserId: "w4-no-platform-grant-" + randomUUID(),
      tenantId: registered.tenantId
    })).rejects.toThrow("Active platform operator grant required");

    const tenant = await pool.query(
      "SELECT status, generation_epoch FROM saas_tenants WHERE id = $1",
      [registered.tenantId]
    );
    expect(tenant.rows).toEqual([{ status: "pending", generation_epoch: "1" }]);
  });
});
