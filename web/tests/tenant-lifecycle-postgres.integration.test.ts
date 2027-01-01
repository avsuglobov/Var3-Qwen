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
  let provisionFirstWorkspace: typeof import("@/lib/server/tenant-first-workspace").provisionFirstTenantWorkspace;
  let resolveTenantContext: typeof import("@/lib/server/tenant-context-store").resolveRuntimeTenantRequestContext;
  let listTenantWorkspaces: typeof import("@/lib/server/tenant-context-store").listRuntimeTenantWorkspaces;
  let createAccount: typeof import("@/lib/server/auth").createUser;
  let readAuth: typeof import("@/lib/server/secrets").readAuthBlock;
  let writeAuth: typeof import("@/lib/server/secrets").writeAuthBlock;
  let loginHttp: typeof import("@/app/api/auth/login/route").POST;
  let bootstrapHttp: typeof import("@/app/api/auth/bootstrap/route").POST;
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
    ({ provisionFirstTenantWorkspace: provisionFirstWorkspace } = await import("@/lib/server/tenant-first-workspace"));
    ({ resolveRuntimeTenantRequestContext: resolveTenantContext, listRuntimeTenantWorkspaces: listTenantWorkspaces } =
      await import("@/lib/server/tenant-context-store"));
    ({ createUser: createAccount, guardTenantApi: guardTenant } = await import("@/lib/server/auth"));
    ({ readAuthBlock: readAuth, writeAuthBlock: writeAuth } = await import("@/lib/server/secrets"));
    ({ workspaceContext: currentWorkspaceContext } = await import("@/lib/server/workspaces/context"));
    ({ POST: loginHttp } = await import("@/app/api/auth/login/route"));
    ({ POST: bootstrapHttp } = await import("@/app/api/auth/bootstrap/route"));
    ({ POST: registerHttp } = await import("@/app/api/tenants/register/route"));
    ({ POST: activateHttp } = await import("@/app/api/platform/tenants/[tenantId]/activate/route"));
    ({ POST: firstWorkspaceHttp } = await import("@/app/api/tenants/first-workspace/route"));
    ({ POST: switchWorkspaceHttp } = await import("@/app/api/workspaces/switch/route"));
  });

  afterAll(async () => {
    if (pool) await pool.end();
    if (dataDir) rmSync(dataDir, { recursive: true, force: true });
  });

  it("rechecks active Tenant lifecycle and approved Workspace mapping at worker boundary", async () => {
    const tenantId = randomUUID();
    const workspaceId = "ws-worker-" + randomUUID().replaceAll("-", "").slice(0, 20);
    await pool.query("INSERT INTO saas_tenants (id,name,status,lifecycle_state) VALUES ($1,'Worker lifecycle fixture','active','active')", [tenantId]);
    await pool.query("INSERT INTO workspaces (id,name,slug,plan) VALUES ($1,'Worker lifecycle fixture',$2,'free')", [workspaceId, workspaceId]);
    await pool.query("INSERT INTO saas_tenant_workspaces (workspace_id,tenant_id,mapping_state,approved_at,approved_by) VALUES ($1,$2,'approved',now(),'worker-fixture')", [workspaceId, tenantId]);
    try {
      const { resolveActiveTenantWorkerWorkspace } = await import("@/lib/server/tenant-context");
      await expect(resolveActiveTenantWorkerWorkspace(pool, workspaceId)).resolves.toEqual({ workspaceId, tenantId, scopeGenerationEpoch: 1 });
      await pool.query("UPDATE saas_tenant_workspaces SET mapping_state='pending_review', approved_at=NULL, approved_by=NULL WHERE workspace_id=$1", [workspaceId]);
      await expect(resolveActiveTenantWorkerWorkspace(pool, workspaceId)).resolves.toBeNull();
      await pool.query("UPDATE saas_tenant_workspaces SET mapping_state='approved', approved_at=now(), approved_by='worker-fixture' WHERE workspace_id=$1", [workspaceId]);
      await pool.query("UPDATE saas_tenants SET lifecycle_state='grace_read_only' WHERE id=$1", [tenantId]);
      await expect(resolveActiveTenantWorkerWorkspace(pool, workspaceId)).resolves.toBeNull();
      await pool.query("UPDATE saas_tenants SET lifecycle_state='active', status='suspended' WHERE id=$1", [tenantId]);
      await expect(resolveActiveTenantWorkerWorkspace(pool, workspaceId)).resolves.toBeNull();
    } finally {
      await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id=$1", [workspaceId]);
      await pool.query("DELETE FROM saas_control_plane_audit WHERE tenant_id=$1", [tenantId]);
      await pool.query("DELETE FROM saas_tenants WHERE id=$1", [tenantId]);
      await pool.query("DELETE FROM workspaces WHERE id=$1", [workspaceId]);
    }
  });

  it("revalidates each worker before sequential tasks and does not leak ALS Tenant context", async () => {
    const tenantA = randomUUID();
    const tenantB = randomUUID();
    const workspaceA = "ws-worker-seq-a-" + randomUUID().replaceAll("-", "").slice(0, 12);
    const workspaceB = "ws-worker-seq-b-" + randomUUID().replaceAll("-", "").slice(0, 12);
    for (const [tenantId, workspaceId] of [[tenantA, workspaceA], [tenantB, workspaceB]]) {
      await pool.query("INSERT INTO saas_tenants (id,name,status,lifecycle_state) VALUES ($1,'Worker sequence fixture','active','active')", [tenantId]);
      await pool.query("INSERT INTO workspaces (id,name,slug,plan) VALUES ($1,'Worker sequence fixture',$2,'free')", [workspaceId, workspaceId]);
      await pool.query("INSERT INTO saas_tenant_workspaces (workspace_id,tenant_id,mapping_state,approved_at,approved_by) VALUES ($1,$2,'approved',now(),'worker-sequence-fixture')", [workspaceId, tenantId]);
    }
    try {
      const [{ runTickAcrossWorkspaces }, { workspaceContext }] = await Promise.all([
        import("@/lib/server/workspaces"),
        import("@/lib/server/workspaces/context")
      ]);
      const seen: Array<{ workspaceId: string; tenantId: string | undefined }> = [];
      await runTickAcrossWorkspaces(async () => {
        const current = workspaceContext();
        if (!current) throw new Error("worker context missing");
        seen.push({ workspaceId: current.workspaceId, tenantId: current.tenantId });
        if (current.workspaceId === workspaceA) {
          await pool.query("UPDATE saas_tenants SET lifecycle_state='grace_read_only' WHERE id=$1", [tenantB]);
        }
      });
      expect(seen).toEqual([{ workspaceId: workspaceA, tenantId: tenantA }]);
      expect(workspaceContext()).toBeNull();
    } finally {
      await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id IN ($1,$2)", [workspaceA, workspaceB]);
      await pool.query("DELETE FROM saas_tenants WHERE id IN ($1,$2)", [tenantA, tenantB]);
      await pool.query("DELETE FROM workspaces WHERE id IN ($1,$2)", [workspaceA, workspaceB]);
    }
  });

  it("continues Tenant B after Tenant A worker throws and clears ALS context", async () => {
    const tenantA = randomUUID();
    const tenantB = randomUUID();
    const workspaceA = "ws-worker-error-a-" + randomUUID().replaceAll("-", "").slice(0, 12);
    const workspaceB = "ws-worker-error-b-" + randomUUID().replaceAll("-", "").slice(0, 12);
    for (const [tenantId, workspaceId] of [[tenantA, workspaceA], [tenantB, workspaceB]]) {
      await pool.query("INSERT INTO saas_tenants (id,name,status,lifecycle_state) VALUES ($1,'Worker error fixture','active','active')", [tenantId]);
      await pool.query("INSERT INTO workspaces (id,name,slug,plan) VALUES ($1,'Worker error fixture',$2,'free')", [workspaceId, workspaceId]);
      await pool.query("INSERT INTO saas_tenant_workspaces (workspace_id,tenant_id,mapping_state,approved_at,approved_by) VALUES ($1,$2,'approved',now(),'worker-error-fixture')", [workspaceId, tenantId]);
    }
    try {
      const [{ runTickAcrossWorkspaces }, { workspaceContext }] = await Promise.all([
        import("@/lib/server/workspaces"),
        import("@/lib/server/workspaces/context")
      ]);
      const attempted: string[] = [];
      const observedTenants: string[] = [];
      await runTickAcrossWorkspaces(async () => {
        const current = workspaceContext();
        if (!current) throw new Error("worker context missing after prior task failure");
        attempted.push(current.workspaceId);
        observedTenants.push(current.tenantId ?? "");
        if (current.workspaceId === workspaceA) throw new Error("intentional Tenant A worker failure");
      });
      // activeWorkspaceIds orders workspace IDs; A must fail first, then B must still execute.
      expect(attempted).toEqual([workspaceA, workspaceB]);
      expect(observedTenants).toEqual([tenantA, tenantB]);
      expect(workspaceContext()).toBeNull();
    } finally {
      await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id IN ($1,$2)", [workspaceA, workspaceB]);
      await pool.query("DELETE FROM saas_tenants WHERE id IN ($1,$2)", [tenantA, tenantB]);
      await pool.query("DELETE FROM workspaces WHERE id IN ($1,$2)", [workspaceA, workspaceB]);
    }
  });

  it("isolates concurrent worker ticks and resumes with clean Tenant context after store restart", async () => {
    const tenantA = randomUUID();
    const tenantB = randomUUID();
    const workspaceA = "ws-worker-concurrent-a-" + randomUUID().replaceAll("-", "").slice(0, 10);
    const workspaceB = "ws-worker-concurrent-b-" + randomUUID().replaceAll("-", "").slice(0, 10);
    for (const [tenantId, workspaceId] of [[tenantA, workspaceA], [tenantB, workspaceB]]) {
      await pool.query("INSERT INTO saas_tenants (id,name,status,lifecycle_state) VALUES ($1,'Concurrent worker fixture','active','active')", [tenantId]);
      await pool.query("INSERT INTO workspaces (id,name,slug,plan) VALUES ($1,'Concurrent worker fixture',$2,'free')", [workspaceId, workspaceId]);
      await pool.query("INSERT INTO saas_tenant_workspaces (workspace_id,tenant_id,mapping_state,approved_at,approved_by) VALUES ($1,$2,'approved',now(),'worker-concurrent-fixture')", [workspaceId, tenantId]);
    }
    try {
      const [{ runTickAcrossWorkspaces }, contextModule, storeModule] = await Promise.all([
        import("@/lib/server/workspaces"),
        import("@/lib/server/workspaces/context"),
        import("@/lib/server/store")
      ]);
      const seen: Array<{ workspaceId: string; tenantId: string | undefined }> = [];
      const tick = async () => {
        const before = contextModule.workspaceContext();
        if (!before) throw new Error("concurrent worker context missing");
        await new Promise((resolve) => setTimeout(resolve, 10));
        const after = contextModule.workspaceContext();
        if (!after || after.workspaceId !== before.workspaceId || after.tenantId !== before.tenantId) {
          throw new Error("worker AsyncLocalStorage context crossed between concurrent ticks");
        }
        seen.push({ workspaceId: after.workspaceId, tenantId: after.tenantId });
      };
      await Promise.all([runTickAcrossWorkspaces(tick), runTickAcrossWorkspaces(tick)]);
      expect(seen).toHaveLength(4);
      expect(seen.filter((item) => item.workspaceId === workspaceA && item.tenantId === tenantA)).toHaveLength(2);
      expect(seen.filter((item) => item.workspaceId === workspaceB && item.tenantId === tenantB)).toHaveLength(2);

      const globalStore = globalThis as unknown as {
        __aiwsServerStore?: { driver?: { close?: () => Promise<void> } };
        __aiwsPgDriver?: unknown;
        __aiwsSearchTimer?: Map<string, NodeJS.Timeout>;
        __aiwsSearchPending?: Map<string, string>;
      };
      await globalStore.__aiwsServerStore?.driver?.close?.();
      for (const timer of globalStore.__aiwsSearchTimer?.values() ?? []) clearTimeout(timer);
      delete globalStore.__aiwsServerStore;
      delete globalStore.__aiwsPgDriver;
      delete globalStore.__aiwsSearchTimer;
      delete globalStore.__aiwsSearchPending;
      const restarted = storeModule.getServerStore();
      await (restarted.driver as unknown as { whenReady(): Promise<void> }).whenReady();
      const afterRestart: Array<{ workspaceId: string; tenantId: string | undefined }> = [];
      await runTickAcrossWorkspaces(async () => {
        const current = contextModule.workspaceContext();
        if (!current) throw new Error("restarted worker context missing");
        afterRestart.push({ workspaceId: current.workspaceId, tenantId: current.tenantId });
      });
      expect(afterRestart).toEqual(expect.arrayContaining([
        { workspaceId: workspaceA, tenantId: tenantA },
        { workspaceId: workspaceB, tenantId: tenantB }
      ]));
      expect(contextModule.workspaceContext()).toBeNull();
    } finally {
      await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id IN ($1,$2)", [workspaceA, workspaceB]);
      await pool.query("DELETE FROM saas_tenants WHERE id IN ($1,$2)", [tenantA, tenantB]);
      await pool.query("DELETE FROM workspaces WHERE id IN ($1,$2)", [workspaceA, workspaceB]);
    }
  });

  it("blocks an external side effect immediately after Tenant lifecycle or mapping revocation", async () => {
    const tenantId = randomUUID();
    const workspaceId = "ws-worker-effect-" + randomUUID().replaceAll("-", "").slice(0, 16);
    await pool.query("INSERT INTO saas_tenants (id,name,status,lifecycle_state) VALUES ($1,'Side effect fixture','active','active')", [tenantId]);
    await pool.query("INSERT INTO workspaces (id,name,slug,plan) VALUES ($1,'Side effect fixture',$2,'free')", [workspaceId, workspaceId]);
    await pool.query("INSERT INTO saas_tenant_workspaces (workspace_id,tenant_id,mapping_state,approved_at,approved_by) VALUES ($1,$2,'approved',now(),'side-effect-fixture')", [workspaceId, tenantId]);
    const [{ assertTenantSideEffectAllowed }, { runWithWorkspace }] = await Promise.all([
      import("@/lib/server/tenant-side-effect-fence"),
      import("@/lib/server/workspaces/context")
    ]);
    const workerContext = () => ({ userId: null, role: null, tenantId, actorType: "system_worker" as const });
    await expect(runWithWorkspace(workspaceId, assertTenantSideEffectAllowed, workerContext())).resolves.toBeUndefined();

    await pool.query("UPDATE saas_tenant_workspaces SET mapping_state='pending_review', approved_at=NULL, approved_by=NULL WHERE workspace_id=$1", [workspaceId]);
    await expect(runWithWorkspace(workspaceId, assertTenantSideEffectAllowed, workerContext())).rejects.toMatchObject({ code: "forbidden" });
  });

  it("routes Tenant webhook/export through durable outbox and blocks direct or suspended side effects", async () => {
    const tenantId = randomUUID();
    const workspaceId = "ws-worker-http-" + randomUUID().replaceAll("-", "").slice(0, 14);
    await pool.query("INSERT INTO saas_tenants (id,name,status,lifecycle_state) VALUES ($1,'Worker outbound fixture','active','active')", [tenantId]);
    await pool.query("INSERT INTO workspaces (id,name,slug,plan) VALUES ($1,'Worker outbound fixture',$2,'free')", [workspaceId, workspaceId]);
    await pool.query("INSERT INTO saas_tenant_workspaces (workspace_id,tenant_id,mapping_state,approved_at,approved_by) VALUES ($1,$2,'approved',now(),'outbound-fixture')", [workspaceId, tenantId]);
    const { createServer } = await import("node:http");
    let received = 0;
    const server = createServer((_req, res) => { received += 1; res.statusCode = 204; res.end(); });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("local HTTP fixture did not bind");
    const url = `http://127.0.0.1:${address.port}/sink`;
    const [
      { postOutboundExport, sendOutboundExport },
      { deliverWebhooks, emitEvent },
      { runWithWorkspace },
      { writeOutboundBlock },
      { writeEventsBlock },
      { runOutboxWorkerBatch }
    ] = await Promise.all([
      import("@/lib/server/outbound"),
      import("@/lib/server/events/bus"),
      import("@/lib/server/workspaces/context"),
      import("@/lib/server/hooks"),
      import("@/lib/server/secrets"),
      import("@/lib/server/outbox")
    ]);
    const workerContext = () => ({ userId: null, role: null, tenantId, actorType: "system_worker" as const });
    try {
      // Direct low-level senders are not allowed to bypass the durable queue for a Tenant.
      await expect(runWithWorkspace(workspaceId, () => postOutboundExport(url, undefined, { count: 1, leads: [] }), workerContext()))
        .rejects.toThrow("durable outbox");
      await expect(runWithWorkspace(workspaceId, () => deliverWebhooks([url], { code: "lead.created", title: "fixture", text: "direct", at: Date.now() }), workerContext()))
        .rejects.toThrow("PostgreSQL webhook delivery must use the durable outbox");
      expect(received).toBe(0);

      await runWithWorkspace(workspaceId, async () => {
        writeOutboundBlock({ url, intervalHours: 0, updatedAt: Date.now() });
        writeEventsBlock({
          toggles: { "lead.created": { bell: false, webhook: true } },
          webhooks: { enabled: true, urls: [url] }
        });
        const exported = await sendOutboundExport();
        expect(exported.ok).toBe(true);
        await emitEvent("lead.created", { text: "durable webhook event" });
        await runOutboxWorkerBatch();
      }, workerContext());

      for (let attempt = 0; attempt < 100; attempt += 1) {
        const rows = await pool.query(
          "SELECT status FROM outbound_delivery_outbox WHERE workspace_id=$1",
          [workspaceId]
        );
        if (rows.rows.length === 2 && rows.rows.every((row) => row.status === "delivered")) break;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      const delivered = await pool.query(
        "SELECT kind,status FROM outbound_delivery_outbox WHERE workspace_id=$1 ORDER BY kind",
        [workspaceId]
      );
      expect(delivered.rows).toEqual([
        { kind: "export", status: "delivered" },
        { kind: "webhook", status: "delivered" }
      ]);
      expect(received).toBe(2);

      await pool.query("UPDATE saas_tenants SET status='suspended' WHERE id=$1", [tenantId]);
      const suspendedExport = await runWithWorkspace(workspaceId, () => sendOutboundExport(), workerContext());
      expect(suspendedExport.ok).toBe(false);
      const suspendedEvent = await runWithWorkspace(workspaceId, () => emitEvent("lead.created", { text: "denied" }), workerContext());
      expect(suspendedEvent).toBe(0);
      await expect(runWithWorkspace(workspaceId, () => postOutboundExport(url, undefined, { count: 1, leads: [] }), workerContext()))
        .rejects.toMatchObject({ code: "forbidden" });
      await expect(runWithWorkspace(workspaceId, () => deliverWebhooks([url], { code: "lead.created", title: "fixture", text: "denied", at: Date.now() }), workerContext()))
        .rejects.toMatchObject({ code: "forbidden" });
      expect(received).toBe(2);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      await pool.query("DELETE FROM outbound_delivery_outbox WHERE workspace_id=$1", [workspaceId]);
      await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id=$1", [workspaceId]);
      await pool.query("DELETE FROM saas_tenants WHERE id=$1", [tenantId]);
      await pool.query("DELETE FROM workspaces WHERE id=$1", [workspaceId]);
    }
  });


  it("resolves public Widget tokens only to their approved active Tenant identity", async () => {
    const tenantId = randomUUID();
    const workspaceId = "ws-public-token-" + randomUUID().replaceAll("-", "").slice(0, 12);
    const token = "wgt-" + randomUUID().replaceAll("-", "").slice(0, 24);
    const routeKey = `aiws-route:widget:${token}`;
    await pool.query("INSERT INTO saas_tenants (id,name,status,lifecycle_state) VALUES ($1,'Public route fixture','active','active')", [tenantId]);
    await pool.query("INSERT INTO workspaces (id,name,slug,plan) VALUES ($1,'Public route fixture',$2,'free')", [workspaceId, workspaceId]);
    await pool.query("INSERT INTO saas_tenant_workspaces (workspace_id,tenant_id,mapping_state,approved_at,approved_by) VALUES ($1,$2,'approved',now(),'public-route-fixture')", [workspaceId, tenantId]);
    const { registerPublicRoute, publicRouteTenantIdentity } = await import("@/lib/server/workspaces");
    try {
      await registerPublicRoute("widget", token, workspaceId);
      await expect(publicRouteTenantIdentity("widget", token)).resolves.toEqual({ workspaceId, tenantId });
      await pool.query("UPDATE saas_tenant_workspaces SET mapping_state='pending_review', approved_at=NULL, approved_by=NULL WHERE workspace_id=$1", [workspaceId]);
      await expect(publicRouteTenantIdentity("widget", token)).resolves.toBeNull();
      await pool.query("UPDATE saas_tenants SET status='suspended' WHERE id=$1", [tenantId]);
      await pool.query("UPDATE saas_tenant_workspaces SET mapping_state='approved', approved_at=now(), approved_by='public-route-fixture' WHERE workspace_id=$1", [workspaceId]);
      await expect(publicRouteTenantIdentity("widget", token)).resolves.toBeNull();
    } finally {
      await pool.query("DELETE FROM workspace_kv WHERE workspace_id='default' AND key=$1", [routeKey]);
      await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id=$1", [workspaceId]);
      await pool.query("DELETE FROM saas_tenants WHERE id=$1", [tenantId]);
      await pool.query("DELETE FROM workspaces WHERE id=$1", [workspaceId]);
    }
  });

  it("records public Widget AI usage through the production runtime with server Tenant identity", async () => {
    const tenantId = randomUUID();
    const workspaceId = "ws-widget-usage-" + randomUUID().replaceAll("-", "").slice(0, 14);
    await pool.query("INSERT INTO saas_tenants (id,name,status,lifecycle_state) VALUES ($1,'Widget usage fixture','active','active')", [tenantId]);
    await pool.query("INSERT INTO workspaces (id,name,slug,plan) VALUES ($1,'Widget usage fixture',$2,'free')", [workspaceId, workspaceId]);
    await pool.query("INSERT INTO saas_tenant_workspaces (workspace_id,tenant_id,mapping_state,approved_at,approved_by) VALUES ($1,$2,'approved',now(),'widget-usage-fixture')", [workspaceId, tenantId]);
    const [{ recordAiProviderUsage }, { runWithWorkspace }] = await Promise.all([
      import("@/lib/server/saas/ai-provider-usage-runtime"),
      import("@/lib/server/workspaces/context")
    ]);
    const input = {
      operationId: "widget-usage-" + randomUUID(), category: "llm", provider: "test-provider", model: "test-model",
      promptTokens: 7, completionTokens: 5, totalTokens: 12, fallbackUsed: false
    };
    try {
      const first = await runWithWorkspace(workspaceId, () => recordAiProviderUsage(input), {
        userId: null, role: null, tenantId, actorType: "public_widget_anonymous"
      });
      const replay = await runWithWorkspace(workspaceId, () => recordAiProviderUsage(input), {
        userId: null, role: null, tenantId, actorType: "public_widget_anonymous"
      });
      expect(first).toBe(true);
      expect(replay).toBe(false);
      const stored = await pool.query(
        "SELECT tenant_id, actor_type, user_id, operation_id, metadata->>'workspaceId' AS workspace_id FROM saas_ai_provider_usage WHERE tenant_id=$1 AND operation_id=$2",
        [tenantId, input.operationId]
      );
      expect(stored.rows).toEqual([{
        tenant_id: tenantId, actor_type: "public_widget_anonymous", user_id: null,
        operation_id: input.operationId, workspace_id: workspaceId
      }]);
      await expect(runWithWorkspace(workspaceId, () => recordAiProviderUsage(input), {
        userId: null, role: null, actorType: "public_widget_anonymous"
      })).rejects.toThrow("missing its server-resolved Tenant identity");
    } finally {
      // Usage rows are append-only by design. Retain the disposable Tenant row as
      // their FK parent, but revoke its mapping and suspend it before removing Workspace.
      await pool.query("UPDATE saas_tenants SET status='suspended' WHERE id=$1", [tenantId]);
      await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id=$1", [workspaceId]);
      await pool.query("DELETE FROM workspaces WHERE id=$1", [workspaceId]);
    }
  });

  it("registers, activates exactly once under concurrency, then provisions the first approved Workspace", async () => {
    const tenantAdminId = "w4-greenfield-admin-" + randomUUID();
    const operatorId = "w4-greenfield-operator-" + randomUUID();

    const registered = await registerTenant({
      actorUserId: tenantAdminId,
      name: "Synthetic Greenfield Tenant"
    });
    expect(registered).toMatchObject({ generationEpoch: 1, status: "pending" });

    const staleWorkspaceId = "ws-stale-activation-" + randomUUID().replaceAll("-", "").slice(0, 12);
    await pool.query(
      "INSERT INTO workspaces (id,name,slug,plan) VALUES ($1,'Stale mapping fixture',$2,'free')",
      [staleWorkspaceId, staleWorkspaceId]
    );
    await pool.query(
      "INSERT INTO saas_tenant_workspaces (workspace_id,tenant_id,mapping_state,approved_at,approved_by,scope_generation_epoch) VALUES ($1,$2,'approved',now(),'stale-fixture',1)",
      [staleWorkspaceId, registered.tenantId]
    );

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

    const invalidatedMapping = await pool.query(
      "SELECT mapping_state,approved_at,approved_by,scope_generation_epoch FROM saas_tenant_workspaces WHERE workspace_id=$1",
      [staleWorkspaceId]
    );
    expect(invalidatedMapping.rows).toEqual([{
      mapping_state: "pending_review", approved_at: null, approved_by: null, scope_generation_epoch: "1"
    }]);

    const synchronizedMembership = await pool.query(
      "SELECT role, status, scope_generation_epoch, version FROM saas_tenant_memberships WHERE tenant_id = $1 AND user_id = $2",
      [registered.tenantId, tenantAdminId]
    );
    expect(synchronizedMembership.rows).toEqual([{
      role: "tenant_admin",
      status: "active",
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

    await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id=$1", [staleWorkspaceId]);
    await pool.query("DELETE FROM workspaces WHERE id=$1", [staleWorkspaceId]);
  });

  it("does not create an unmapped legacy Workspace during PostgreSQL first-admin bootstrap", async () => {
    writeAuth({
      users: [],
      sessions: [],
      fails: [],
      apiKeys: [],
      audit: []
    } as AuthBlock);

    const login = "w4bootstrap" + randomUUID().replaceAll("-", "").slice(0, 10);
    const password = "BootstrapPass123";
    const response = await bootstrapHttp(new Request("http://local/api/auth/bootstrap", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ login, password, password2: password })
    }));
    expect(response.status).toBe(200);

    const auth = readAuth() as AuthBlock;
    const user = auth.users.find((candidate) => candidate.login === login);
    expect(user).toBeTruthy();
    const legacyMemberships = await pool.query(
      "SELECT workspace_id FROM workspace_members WHERE user_id = $1",
      [user!.id]
    );
    expect(legacyMemberships.rows).toEqual([]);
    const tenantMemberships = await pool.query(
      "SELECT tenant_id, role, status FROM saas_tenant_memberships WHERE user_id = $1",
      [user!.id]
    );
    expect(tenantMemberships.rows).toEqual([]);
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

  it("deduplicates lifecycle consumer redelivery atomically and rejects identity reuse", async () => {
    const { consumeTenantLifecycleEvent } = await import("@/lib/server/tenant-control-plane");
    const eventId = "lifecycle-inbox-" + randomUUID();
    const componentKey = "lifecycle-inbox-" + randomUUID();
    const handle = async (client: { query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> }) => {
      await client.query(
        "INSERT INTO saas_support_status_components (id,component_key,display_name,status) VALUES ($1,$2,$3,'operational')",
        [randomUUID(), componentKey, "Lifecycle inbox integration fixture"]
      );
    };

    try {
      await expect(consumeTenantLifecycleEvent({
        consumer: "integration-test",
        eventId,
        eventType: "tenant.lifecycle.test",
        payload: { tenantId: "fixture", generation: 1 },
        handle
      })).resolves.toEqual({ processed: true, replayed: false });

      await expect(consumeTenantLifecycleEvent({
        consumer: "integration-test",
        eventId,
        eventType: "tenant.lifecycle.test",
        payload: { generation: 1, tenantId: "fixture" },
        handle
      })).resolves.toEqual({ processed: false, replayed: true });

      const rows = await pool.query(
        "SELECT count(*)::int AS count FROM saas_support_status_components WHERE component_key=$1",
        [componentKey]
      );
      expect(rows.rows[0].count).toBe(1);

      await expect(consumeTenantLifecycleEvent({
        consumer: "integration-test",
        eventId,
        eventType: "tenant.lifecycle.test",
        payload: { tenantId: "different", generation: 1 },
        handle
      })).rejects.toThrow("Lifecycle event identity was reused with different content");

      await expect(consumeTenantLifecycleEvent({
        consumer: "integration-test",
        eventId: "lifecycle-invalid-" + randomUUID(),
        eventType: "tenant.lifecycle.invalid-payload",
        payload: { generation: undefined },
        handle
      })).rejects.toThrow("Lifecycle event payload must not contain undefined values");

      const cyclic: Record<string, unknown> = {};
      cyclic.self = cyclic;
      await expect(consumeTenantLifecycleEvent({
        consumer: "integration-test",
        eventId: "lifecycle-cyclic-" + randomUUID(),
        eventType: "tenant.lifecycle.cyclic-payload",
        payload: cyclic,
        handle
      })).rejects.toThrow("Lifecycle event payload must not contain cycles");
    } finally {
      await pool.query("DELETE FROM saas_support_status_components WHERE component_key=$1", [componentKey]);
      await pool.query(
        "DELETE FROM saas_tenant_lifecycle_inbox WHERE consumer_name='integration-test' AND event_id=$1",
        [eventId]
      );
    }
  });

  it("rolls back lifecycle inbox claims when a consumer handler fails", async () => {
    const { consumeTenantLifecycleEvent } = await import("@/lib/server/tenant-control-plane");
    const eventId = "lifecycle-inbox-rollback-" + randomUUID();
    const input = {
      consumer: "integration-test",
      eventId,
      eventType: "tenant.lifecycle.rollback-test",
      payload: { generation: 2 },
      handle: async () => { throw new Error("synthetic handler failure"); }
    };

    await expect(consumeTenantLifecycleEvent(input)).rejects.toThrow("synthetic handler failure");
    const receipts = await pool.query(
      "SELECT count(*)::int AS count FROM saas_tenant_lifecycle_inbox WHERE consumer_name=$1 AND event_id=$2",
      [input.consumer, eventId]
    );
    expect(receipts.rows[0].count).toBe(0);
    await expect(consumeTenantLifecycleEvent({
      ...input,
      handle: async () => undefined
    })).resolves.toEqual({ processed: true, replayed: false });
    await pool.query(
      "DELETE FROM saas_tenant_lifecycle_inbox WHERE consumer_name=$1 AND event_id=$2",
      [input.consumer, eventId]
    );
  });

  it("serializes concurrent duplicate lifecycle deliveries by consumer and event identity", async () => {
    const { consumeTenantLifecycleEvent } = await import("@/lib/server/tenant-control-plane");
    const eventId = "lifecycle-inbox-concurrent-" + randomUUID();
    const componentKey = "lifecycle-inbox-concurrent-" + randomUUID();
    const handle = async (client: { query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> }) => {
      await client.query(
        "INSERT INTO saas_support_status_components (id,component_key,display_name,status) VALUES ($1,$2,$3,'operational')",
        [randomUUID(), componentKey, "Concurrent lifecycle inbox fixture"]
      );
    };
    const delivery = () => consumeTenantLifecycleEvent({
      consumer: "integration-test",
      eventId,
      eventType: "tenant.lifecycle.concurrent-test",
      payload: { generation: 3, tenantId: "concurrent-fixture" },
      handle
    });

    try {
      const results = await Promise.all([delivery(), delivery()]);
      expect(results.filter((result) => result.processed)).toHaveLength(1);
      expect(results.filter((result) => result.replayed)).toHaveLength(1);
      const rows = await pool.query(
        "SELECT count(*)::int AS count FROM saas_support_status_components WHERE component_key=$1",
        [componentKey]
      );
      expect(rows.rows[0].count).toBe(1);
    } finally {
      await pool.query("DELETE FROM saas_support_status_components WHERE component_key=$1", [componentKey]);
      await pool.query(
        "DELETE FROM saas_tenant_lifecycle_inbox WHERE consumer_name='integration-test' AND event_id=$1",
        [eventId]
      );
    }
  });

  it("holds the Tenant and mapping fence until an in-flight operation completes", async () => {
    const { withTenantSideEffectFence } = await import("@/lib/server/tenant-side-effect-fence");
    const tenantId = randomUUID();
    const workspaceId = "ws-fence-race-" + randomUUID().replaceAll("-", "").slice(0, 20);
    await pool.query(
      "INSERT INTO saas_tenants (id,name,status,lifecycle_state) VALUES ($1,'Fence race fixture','active','active')",
      [tenantId]
    );
    await pool.query(
      "INSERT INTO workspaces (id,name,slug,plan) VALUES ($1,'Fence race fixture',$2,'free')",
      [workspaceId, workspaceId]
    );
    await pool.query(
      "INSERT INTO saas_tenant_workspaces (workspace_id,tenant_id,mapping_state,approved_at,approved_by) VALUES ($1,$2,'approved',now(),'fence-race-fixture')",
      [workspaceId, tenantId]
    );

    let entered!: () => void;
    let release!: () => void;
    const enteredFence = new Promise<void>((resolve) => { entered = resolve; });
    const releaseFence = new Promise<void>((resolve) => { release = resolve; });
    const operation = withTenantSideEffectFence({
      tenantId,
      workspaceId,
      sideEffect: async (client) => {
        entered();
        await releaseFence;
        await client.query("UPDATE saas_tenants SET updated_at=updated_at WHERE id=$1", [tenantId]);
      }
    });

    let contender: import("pg").PoolClient | undefined;
    try {
      await enteredFence;
      contender = await pool.connect();
      await contender.query("BEGIN");
      await expect(contender.query(
        "SELECT workspace_id FROM saas_tenant_workspaces WHERE workspace_id=$1 FOR UPDATE NOWAIT",
        [workspaceId]
      )).rejects.toMatchObject({ code: "55P03" });
      await contender.query("ROLLBACK");
      release();
      await expect(operation).resolves.toBeUndefined();

      await pool.query(
        "UPDATE saas_tenant_workspaces SET mapping_state='pending_review',approved_at=NULL,approved_by=NULL WHERE workspace_id=$1",
        [workspaceId]
      );
    } finally {
      release();
      if (contender) {
        await contender.query("ROLLBACK").catch(() => undefined);
        contender.release();
      }
      await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id=$1", [workspaceId]);
      await pool.query("DELETE FROM saas_tenants WHERE id=$1", [tenantId]);
      await pool.query("DELETE FROM workspaces WHERE id=$1", [workspaceId]);
    }
  });

  it("serializes an in-flight Tenant operation before suspension commits and denies later work", async () => {
    const { withTenantSideEffectFence } = await import("@/lib/server/tenant-side-effect-fence");
    const { changeTenantStatus } = await import("@/lib/server/tenant-control-plane");
    const tenantId = randomUUID();
    const operatorId = "fence-revoke-operator-" + randomUUID();
    const workspaceId = "ws-fence-revoke-" + randomUUID().replaceAll("-", "").slice(0, 20);
    await pool.query(
      "INSERT INTO saas_tenants (id,name,status,lifecycle_state) VALUES ($1,'Fence revoke fixture','active','active')",
      [tenantId]
    );
    await pool.query(
      "INSERT INTO workspaces (id,name,slug,plan) VALUES ($1,'Fence revoke fixture',$2,'free')",
      [workspaceId, workspaceId]
    );
    await pool.query(
      "INSERT INTO saas_tenant_workspaces (workspace_id,tenant_id,mapping_state,approved_at,approved_by) VALUES ($1,$2,'approved',now(),'fence-revoke-fixture')",
      [workspaceId, tenantId]
    );
    await pool.query(
      "INSERT INTO saas_platform_operator_grants (user_id,status,granted_by) VALUES ($1,'active','fence-revoke-test')",
      [operatorId]
    );

    let entered!: () => void;
    let release!: () => void;
    const enteredFence = new Promise<void>((resolve) => { entered = resolve; });
    const releaseFence = new Promise<void>((resolve) => { release = resolve; });
    const operation = withTenantSideEffectFence({
      tenantId,
      workspaceId,
      sideEffect: async (client) => {
        entered();
        await releaseFence;
        await client.query("UPDATE workspaces SET name=name WHERE id=$1", [workspaceId]);
      }
    });

    let probe: import("pg").PoolClient | undefined;
    let revokeSettled = false;
    try {
      await enteredFence;
      probe = await pool.connect();
      await probe.query("BEGIN");
      await expect(probe.query(
        "SELECT id FROM saas_tenants WHERE id=$1 FOR UPDATE NOWAIT",
        [tenantId]
      )).rejects.toMatchObject({ code: "55P03" });
      await probe.query("ROLLBACK");

      const revocation = changeTenantStatus({
        actorUserId: operatorId,
        tenantId,
        status: "suspended"
      }).then(() => { revokeSettled = true; });
      await new Promise((resolve) => setTimeout(resolve, 40));
      expect(revokeSettled).toBe(false);

      release();
      await expect(operation).resolves.toBeUndefined();
      await expect(revocation).resolves.toBeUndefined();
      expect(revokeSettled).toBe(true);

      await expect(withTenantSideEffectFence({
        tenantId,
        workspaceId,
        sideEffect: async () => undefined
      })).rejects.toMatchObject({ code: "forbidden" });

      const state = await pool.query(
        "SELECT status,generation_epoch FROM saas_tenants WHERE id=$1",
        [tenantId]
      );
      expect(state.rows[0].status).toBe("suspended");
    } finally {
      release();
      if (probe) {
        await probe.query("ROLLBACK").catch(() => undefined);
        probe.release();
      }
      await pool.query("DELETE FROM saas_platform_operator_grants WHERE user_id=$1", [operatorId]);
      await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id=$1", [workspaceId]);
      await pool.query("DELETE FROM saas_tenant_memberships WHERE tenant_id=$1", [tenantId]);
      await pool.query("DELETE FROM saas_control_plane_audit WHERE tenant_id=$1", [tenantId]);
      await pool.query("DELETE FROM saas_tenants WHERE id=$1", [tenantId]);
      await pool.query("DELETE FROM workspaces WHERE id=$1", [workspaceId]);
    }
  });


  it("serializes an in-flight member operation with membership revocation", async () => {
    const { withTenantSideEffectFence } = await import("@/lib/server/tenant-side-effect-fence");
    const { runWithWorkspace } = await import("@/lib/server/workspaces/context");
    const tenantId = randomUUID();
    const userId = "member-revoke-" + randomUUID();
    const workspaceId = "ws-member-revoke-" + randomUUID().replaceAll("-", "").slice(0, 20);
    await pool.query(
      "INSERT INTO saas_tenants (id,name,status,lifecycle_state) VALUES ($1,'Member revoke fixture','active','active')",
      [tenantId]
    );
    await pool.query(
      "INSERT INTO workspaces (id,name,slug,plan) VALUES ($1,'Member revoke fixture',$2,'free')",
      [workspaceId, workspaceId]
    );
    await pool.query(
      "INSERT INTO saas_tenant_workspaces (workspace_id,tenant_id,mapping_state,approved_at,approved_by,scope_generation_epoch) VALUES ($1,$2,'approved',now(),'member-revoke-fixture',1)",
      [workspaceId, tenantId]
    );
    await pool.query(
      "INSERT INTO saas_tenant_memberships (tenant_id,user_id,role,status,version,scope_generation_epoch) VALUES ($1,$2,'member','active',1,1)",
      [tenantId, userId]
    );
    await pool.query(
      "INSERT INTO workspace_members (workspace_id,user_id,role) VALUES ($1,$2,'manager')",
      [workspaceId, userId]
    );

    let entered!: () => void;
    let release!: () => void;
    const enteredFence = new Promise<void>((resolve) => { entered = resolve; });
    const releaseFence = new Promise<void>((resolve) => { release = resolve; });
    const context = {
      userId,
      role: "manager" as const,
      tenantId,
      tenantRole: "member" as const,
      actorType: "member" as const
    };
    const operation = runWithWorkspace(workspaceId, () => withTenantSideEffectFence({
      tenantId,
      workspaceId,
      sideEffect: async () => {
        entered();
        await releaseFence;
      }
    }), context);

    let revokeSettled = false;
    try {
      await enteredFence;
      const revocation = pool.query(
        "UPDATE saas_tenant_memberships SET status='revoked',revoked_at=now(),version=version+1 WHERE tenant_id=$1 AND user_id=$2",
        [tenantId, userId]
      ).then(() => { revokeSettled = true; });
      await new Promise((resolve) => setTimeout(resolve, 40));
      expect(revokeSettled).toBe(false);

      release();
      await expect(operation).resolves.toBeUndefined();
      await expect(revocation).resolves.toBeUndefined();
      expect(revokeSettled).toBe(true);
      await expect(runWithWorkspace(workspaceId, () => withTenantSideEffectFence({
        tenantId,
        workspaceId,
        sideEffect: async () => undefined
      }), context)).rejects.toMatchObject({ code: "forbidden" });
    } finally {
      release();
      await pool.query("DELETE FROM saas_tenant_memberships WHERE tenant_id=$1 AND user_id=$2", [tenantId, userId]);
      await pool.query("DELETE FROM workspace_members WHERE workspace_id=$1 AND user_id=$2", [workspaceId, userId]);
      await pool.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id=$1", [workspaceId]);
      await pool.query("DELETE FROM saas_tenants WHERE id=$1", [tenantId]);
      await pool.query("DELETE FROM workspaces WHERE id=$1", [workspaceId]);
    }
  });

  it("uses the committed control-plane audit ID as the stable lifecycle event identity", async () => {
    const { consumeTenantLifecycleAuditEvent } = await import("@/lib/server/tenant-control-plane");
    const actorUserId = "audit-event-producer-" + randomUUID();
    const registered = await registerTenant({
      actorUserId,
      name: "Audit-backed lifecycle event fixture"
    });
    const event = await pool.query(
      "SELECT id,action FROM saas_control_plane_audit WHERE tenant_id=$1 AND action='tenant.registration.pending' ORDER BY occurred_at DESC LIMIT 1",
      [registered.tenantId]
    );
    expect(event.rows).toHaveLength(1);
    const eventId = String(event.rows[0].id);
    const componentKey = "audit-event-consumer-" + randomUUID();
    const handle = async (client: { query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> }) => {
      await client.query(
        "INSERT INTO saas_support_status_components (id,component_key,display_name,status) VALUES ($1,$2,$3,'operational')",
        [randomUUID(), componentKey, "Audit-backed lifecycle consumer fixture"]
      );
    };

    try {
      await expect(consumeTenantLifecycleAuditEvent({
        consumer: "audit-backed-integration-test",
        eventId,
        handle
      })).resolves.toEqual({ processed: true, replayed: false });
      await expect(consumeTenantLifecycleAuditEvent({
        consumer: "audit-backed-integration-test",
        eventId,
        handle
      })).resolves.toEqual({ processed: false, replayed: true });

      const effects = await pool.query(
        "SELECT count(*)::int AS count FROM saas_support_status_components WHERE component_key=$1",
        [componentKey]
      );
      expect(effects.rows[0].count).toBe(1);
      const receipt = await pool.query(
        "SELECT event_type,tenant_id,processed_at FROM saas_tenant_lifecycle_inbox WHERE consumer_name=$1 AND event_id=$2",
        ["audit-backed-integration-test", eventId]
      );
      expect(receipt.rows[0].event_type).toBe("tenant.registration.pending");
      expect(receipt.rows[0].tenant_id).toBe(registered.tenantId);
      expect(receipt.rows[0].processed_at).toBeTruthy();
    } finally {
      await pool.query("DELETE FROM saas_support_status_components WHERE component_key=$1", [componentKey]);
      await pool.query(
        "DELETE FROM saas_tenant_lifecycle_inbox WHERE consumer_name=$1 AND event_id=$2",
        ["audit-backed-integration-test", eventId]
      );
      await pool.query("DELETE FROM saas_control_plane_audit WHERE tenant_id=$1", [registered.tenantId]);
      await pool.query("DELETE FROM saas_tenant_memberships WHERE tenant_id=$1", [registered.tenantId]);
      await pool.query("DELETE FROM saas_tenants WHERE id=$1", [registered.tenantId]);
    }
  });

});
