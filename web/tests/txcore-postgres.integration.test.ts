import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migratePostgres } from "@/lib/server/storage/pg-migrations";
import { assertPgSafeHarness } from "@/lib/server/storage/pg-safe-harness";
import { resolveTenantRequestContext } from "@/lib/server/tenant-context";
import { transactionContextFromTenantAuthorization } from "@/lib/server/tx/context";
import { executeCommand, type CommandSpec, type TxPool } from "@/lib/server/tx/tm";
import { issueTacAssertion, issueWorkerTacAssertion } from "@/lib/server/tac/issuer";
import { executeAdvanceIntegrationAccountCursorCommand, executeInboundMailCommand, executeInboundTelegramCommand } from "@/lib/server/tx/commands/inbound";
import { imapAccountCursorKind, TELEGRAM_ACCOUNT_CURSOR_EPOCH, TELEGRAM_ACCOUNT_CURSOR_KIND } from "@/lib/server/tx/integration-account-cursor";
import { readInboundWorkspaceWithPool } from "@/lib/server/tx/read-inbound";
import { parseTcLegacyConversationProjection, parseTcLegacyLeadProjection } from "@/lib/server/tx/legacy-inbound-projection";
import { resolveWorkspaceIntegrationSecret } from "@/lib/server/tx/workspace-execution";
import { workerTransactionContextFromTrustedGrant } from "@/lib/server/tx/context";
import { loadTacKeyring } from "@/lib/server/tac/keys";
import { releaseTacClient } from "@/lib/server/tac/pool-hygiene";
import { createCrmLeadCommand, updateCrmLeadCommand } from "@/lib/server/tx/commands/crm-leads";
import { createConversationCommand, appendConversationMessageCommand, archiveConversationCommand } from "@/lib/server/tx/commands/communications";
import type { Lead } from "@/lib/schemas";

const adminUrl = process.env.TXCORE_TEST_ADMIN_URL;
const enabled = Boolean(adminUrl);
if (process.env.AIWS_PG_LIVE_REQUIRED === "1" && !enabled) {
  throw new Error("AIWS_PG_LIVE_REQUIRED=1, but TXCORE_TEST_ADMIN_URL is missing");
}

// TC-W4-001 is applied by the workflow only to its disposable PG16/PG17 cluster.
describe.skipIf(!enabled)("W-4 Transaction Core PostgreSQL integration", () => {
  const KEY_ID = "tac-202612-test-1";
const WORKER_KEY_ID = "tac-202701-test-2002";
const WEBHOOK_KEY_ID = "tac-202701-test-3003";
  let admin: Pool;
  let app: Pool;
  let hygiene: Pool;
  let keyFileDir = "";
  let keyFilePath = "";
  let secret = Buffer.alloc(0);
  let workerSecret = Buffer.alloc(0);
  let webhookSecret = Buffer.alloc(0);
  let actorId = "";
  let tenantId = "";
  let workspaceId = "";
  let foreignActorId = "";
  let foreignTenantId = "";
  let foreignWorkspaceId = "";
  let otherWorkspaceId = "";
  let workerActorId = "";
  let webhookActorId = "";
  let crmAgentId = "";
  let context: ReturnType<typeof transactionContextFromTenantAuthorization>;

  function switchTestKeyring(keyIds: string[]): void {
    const secrets = new Map<string, Buffer>([
      [KEY_ID, secret], [WORKER_KEY_ID, workerSecret], [WEBHOOK_KEY_ID, webhookSecret]
    ]);
    const records = keyIds.map((keyId) => ({
      key_id: keyId, max_ttl_seconds: 120, secret: secrets.get(keyId)!.toString("hex")
    }));
    writeFileSync(keyFilePath, JSON.stringify(records), { mode: 0o600 });
    loadTacKeyring(keyFilePath, "test");
  }

  beforeAll(async () => {
    admin = new Pool({ connectionString: adminUrl, max: 5 });
    await assertPgSafeHarness(admin, adminUrl!, "txcore-postgres", "cluster-admin");
    await migratePostgres(admin);

    actorId = randomUUID();
    tenantId = randomUUID();
    workspaceId = randomUUID();
    foreignActorId = randomUUID();
    foreignTenantId = randomUUID();
    foreignWorkspaceId = randomUUID();
    otherWorkspaceId = randomUUID();
    workerActorId = randomUUID();
    webhookActorId = randomUUID();

    await admin.query("ALTER ROLE app_login WITH PASSWORD 'txcore-test-app-login-only'");
    const databaseName = new URL(adminUrl!).pathname.slice(1).replace(/\"/g, '\"\"');
    await admin.query("GRANT CONNECT ON DATABASE \"" + databaseName + "\" TO app_login");
    const appUrl = new URL(adminUrl!);
    appUrl.username = "app_login";
    appUrl.password = "txcore-test-app-login-only";
    app = new Pool({ connectionString: appUrl.toString(), max: 8 });
    hygiene = new Pool({ connectionString: appUrl.toString(), max: 1 });

    secret = randomBytes(32);
    workerSecret = randomBytes(32);
    webhookSecret = randomBytes(32);
    keyFileDir = mkdtempSync(join(tmpdir(), "aiws-tac-test-"));
    keyFilePath = join(keyFileDir, "keyring.json");
    writeFileSync(keyFilePath, JSON.stringify([
      { key_id: KEY_ID, max_ttl_seconds: 120, secret: secret.toString("hex") },
      { key_id: WORKER_KEY_ID, max_ttl_seconds: 120, secret: workerSecret.toString("hex") }
    ]), { mode: 0o600 });
    loadTacKeyring(keyFilePath, "test");

    // The test key exists only in this ephemeral cluster and this process-local
    // 0600 keyring file. It is never a GitHub secret or a production credential.
    await admin.query(
      "INSERT INTO app.actor_context_keys (key_id, secret, max_ttl_seconds, enabled) VALUES ($1, $2, 120, true), ($3, $4, 120, true), ($5, $6, 120, true)",
      [KEY_ID, secret, WORKER_KEY_ID, workerSecret, WEBHOOK_KEY_ID, webhookSecret]
    );

    await admin.query(
      "INSERT INTO app.users (id, login, pass_hash, pass_salt, status) VALUES ($1, 'w4-test-actor', 'not-a-real-password-hash', 'synthetic-salt', 'active'), ($2, 'w4-test-foreign', 'not-a-real-password-hash', 'synthetic-salt', 'active')",
      [actorId, foreignActorId]
    );
    await admin.query(
      "INSERT INTO app.tenants (id, slug, name, status) VALUES ($1, $2, 'Synthetic Tenant A', 'active'), ($3, $4, 'Synthetic Tenant B', 'active')",
      [tenantId, "w4-test-a-"+tenantId.slice(0,8), foreignTenantId, "w4-test-b-"+foreignTenantId.slice(0,8)]
    );
    await admin.query("INSERT INTO app.tenant_control (tenant_id, status, generation) VALUES ($1, 'active', 1), ($2, 'active', 1)", [tenantId, foreignTenantId]);
    await admin.query(
      "INSERT INTO app.tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'tenant_admin', 'active'), ($3, $4, 'tenant_admin', 'active')",
      [tenantId, actorId, foreignTenantId, foreignActorId]
    );
    await admin.query(
      "INSERT INTO app.workspaces (id, tenant_id, name, slug, status) VALUES ($1, $2, 'Synthetic Workspace A', 'w4-a', 'active'), ($3, $4, 'Synthetic Workspace B', 'w4-b', 'active')",
      [workspaceId, tenantId, foreignWorkspaceId, foreignTenantId]
    );
    await admin.query(
      "INSERT INTO app.workspaces (id, tenant_id, name, slug, status) VALUES ($1, $2, 'Synthetic Workspace A2', 'w4-a2', 'active')",
      [otherWorkspaceId, tenantId]
    );
    await admin.query(
      "INSERT INTO app.workspace_control (workspace_id, tenant_id, status, generation) VALUES ($1, $2, 'active', 1), ($3, $4, 'active', 1)",
      [workspaceId, tenantId, foreignWorkspaceId, foreignTenantId]
    );
    await admin.query(
      "INSERT INTO app.workspace_control (workspace_id, tenant_id, status, generation) VALUES ($1, $2, 'active', 1)",
      [otherWorkspaceId, tenantId]
    );
    await admin.query(
      "INSERT INTO app.workspace_memberships (workspace_id, tenant_id, user_id, role, status) VALUES ($1, $2, $3, 'admin', 'active'), ($4, $5, $6, 'admin', 'active')",
      [workspaceId, tenantId, actorId, foreignWorkspaceId, foreignTenantId, foreignActorId]
    );

    await admin.query(
      `INSERT INTO app.w3_tc_workspace_mappings
         (source_tenant_id, source_workspace_id, source_generation_epoch,
          target_tenant_id, target_workspace_id, mapping_state, mapping_generation,
          evidence_ref, approved_by, approval_ref, approved_at)
       VALUES ($1, $2, 1, $1, $3, 'approved', 1, 'synthetic-evidence:w4-bridge',
               'synthetic-owner', 'synthetic-approval:w4-bridge', now())`,
      [tenantId, workspaceId, workspaceId]
    );
    const crmAgent = await admin.query(
      `INSERT INTO app.agents (tenant_id,workspace_id,name,role,instruction,config)
       VALUES ($1,$2,'Synthetic Sales Agent','sales','Synthetic approved CRM agent instruction','{}'::jsonb)
       RETURNING id`,
      [tenantId, workspaceId]
    );
    crmAgentId = String(crmAgent.rows[0].id);
    await admin.query(
      `INSERT INTO app.w3_tc_agent_mappings
         (workspace_mapping_id,tenant_id,workspace_id,source_agent_id,target_agent_id,
          mapping_state,mapping_generation,evidence_ref,approved_by,approval_ref,approved_at)
       SELECT mapping_id,target_tenant_id,target_workspace_id,'ag-sales',$3,
              'approved',1,'synthetic-evidence:crm-agent','synthetic-owner',
              'synthetic-approval:crm-agent',now()
         FROM app.w3_tc_workspace_mappings
        WHERE source_tenant_id=$1 AND source_workspace_id=$2
          AND source_generation_epoch=1 AND mapping_state='approved'`,
      [tenantId, workspaceId, crmAgentId]
    );
    await admin.query(
      `INSERT INTO app.w3_tc_user_mappings
         (source_user_id, target_user_id, mapping_state, mapping_generation,
          evidence_ref, approved_by, approval_ref, approved_at)
       VALUES ($1, $2, 'approved', 1, 'synthetic-evidence:w4-user',
               'synthetic-owner', 'synthetic-approval:w4-user', now())`,
      [actorId, actorId]
    );

    // Service identities are separate from app.users and provisioned only
    // through the DBA-only function in this disposable integration cluster.
    await admin.query(
      "SELECT app.fn_worker_principal_create($1, $2, $3, 'worker', $4, now() + interval '30 days', 'synthetic-evidence:worker', 'synthetic-owner', 'synthetic-approval:worker')",
      [workerActorId, tenantId, workspaceId, WORKER_KEY_ID]
    );
    await admin.query(
      "SELECT app.fn_worker_principal_create($1, $2, $3, 'webhook', $4, now() + interval '30 days', 'synthetic-evidence:webhook', 'synthetic-owner', 'synthetic-approval:webhook')",
      [webhookActorId, tenantId, workspaceId, WEBHOOK_KEY_ID]
    );
    await admin.query(
      "INSERT INTO app.leads (tenant_id, workspace_id, name, channel) VALUES ($1, $2, 'Foreign fixture', 'manual')",
      [foreignTenantId, foreignWorkspaceId]
    );
    await admin.query(
      "INSERT INTO app.leads (tenant_id, workspace_id, name, channel) VALUES ($1, $2, 'Other Workspace fixture', 'manual')",
      [tenantId, otherWorkspaceId]
    );

    // W-3 legacy/control-plane schema uses TEXT IDs. This fixture uses UUID
    // strings so the exact same IDs can be represented in TC's UUID columns.
    await admin.query(
      "INSERT INTO workspaces (id, name, slug, plan) VALUES ($1, 'Synthetic Workspace A', 'w4-legacy-a', 'free')",
      [workspaceId]
    );
    await admin.query("INSERT INTO saas_tenants (id, name, status) VALUES ($1, 'Synthetic Tenant A', 'active')", [tenantId]);
    await admin.query(
      "INSERT INTO saas_tenant_workspaces (workspace_id, tenant_id, mapping_state, approved_at, approved_by) VALUES ($1, $2, 'approved', now(), $3)",
      [workspaceId, tenantId, actorId]
    );
    await admin.query(
      "INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'tenant_admin', 'active')",
      [tenantId, actorId]
    );
    await admin.query(
      "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'admin')",
      [workspaceId, actorId]
    );
    const w3 = await resolveTenantRequestContext(
      { query: (sql, values) => admin.query(sql, values) },
      actorId,
      workspaceId
    );
    expect(w3).not.toBeNull();
    context = transactionContextFromTenantAuthorization(w3!);
    context.sourceTenantId = tenantId;
    context.sourceWorkspaceId = workspaceId;
    context.sourceGenerationEpoch = 1;
  }, 30000);

  afterAll(async () => {
    await hygiene?.end();
    await app?.end();
    await admin?.end();
    secret.fill(0);
    if (keyFileDir) rmSync(keyFileDir, { recursive: true, force: true });
  });

  const spec = <R = { ok: true }>(
    key: string,
    payload: Record<string, unknown>,
    execute: CommandSpec<Record<string, unknown>, R>["execute"],
    expectedTenantGeneration?: number,
    expectedWorkspaceGeneration?: number
  ): CommandSpec<Record<string, unknown>, R> => ({
    namespace: "w4.integration.command",
    context,
    keyId: KEY_ID,
    payload,
    idempotencyKey: key,
    expectedTenantGeneration,
    expectedWorkspaceGeneration,
    execute
  });

  it("resolves W-3 source identities only through approved TC crosswalks and memberships", async () => {
    const mapped = await app.query(
      "SELECT actor_id, tenant_id, workspace_id FROM app.fn_w3_tc_identity_resolve($1,$2,1,$3)",
      [tenantId, workspaceId, actorId]
    );
    expect(mapped.rows).toEqual([{ actor_id: actorId, tenant_id: tenantId, workspace_id: workspaceId }]);
    const wrongGeneration = await app.query(
      "SELECT * FROM app.fn_w3_tc_identity_resolve($1,$2,2,$3)",
      [tenantId, workspaceId, actorId]
    );
    expect(wrongGeneration.rows).toHaveLength(0);
    const wrongSource = await app.query(
      "SELECT * FROM app.fn_w3_tc_identity_resolve($1,$2,1,$3)",
      [foreignTenantId, workspaceId, actorId]
    );
    expect(wrongSource.rows).toHaveLength(0);
    const unmappedUser = await app.query(
      "SELECT * FROM app.fn_w3_tc_identity_resolve($1,$2,1,$3)",
      [tenantId, workspaceId, foreignActorId]
    );
    expect(unmappedUser.rows).toHaveLength(0);
    await expect(admin.query(
      `INSERT INTO app.w3_tc_workspace_mappings
         (source_tenant_id, source_workspace_id, source_generation_epoch,
          target_tenant_id, target_workspace_id, mapping_state, mapping_generation,
          evidence_ref, approved_by, approval_ref, approved_at)
       VALUES ($1, 'legacy-workspace-cross-tenant', 1, $2, $3, 'approved', 1,
               'synthetic-evidence:invalid-map', 'synthetic-owner',
               'synthetic-approval:invalid-map', now())`,
      [tenantId, foreignTenantId, foreignWorkspaceId]
    )).rejects.toThrow(/Tenant.*mapping must be one-to-one/);
  });

  it("uses a non-superuser LOGIN in aiws_app and denies TAC secret table access", async () => {
    const role = await app.query(
      "SELECT session_user, r.rolsuper, r.rolbypassrls, pg_has_role(session_user, 'aiws_app', 'member') AS app_member, has_table_privilege(session_user, 'app.actor_context_keys', 'SELECT') AS can_read_key FROM pg_roles r WHERE r.rolname = session_user"
    );
    expect(role.rows[0]).toMatchObject({
      session_user: "app_login",
      rolsuper: false,
      rolbypassrls: false,
      app_member: true,
      can_read_key: false
    });
    const rls = await admin.query(
      "SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE oid = 'app.operations'::regclass"
    );
    expect(rls.rows[0]).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
  });

  it("establishes trusted actor visibility for Tenant and Workspace fence RLS", async () => {
    const client = await app.connect();
    try {
      await client.query("BEGIN");
      const assertion = issueTacAssertion(context, KEY_ID);
      await client.query(
        "SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
        [assertion.keyId, assertion.nonce, assertion.until, assertion.actorId,
         assertion.tenantId, assertion.workspaceId, assertion.scope, assertion.signature]
      );
      const visible = await client.query(
        "SELECT app.fn_session_actor_id() AS actor_id, app.fn_session_tenant_id() AS session_tenant_id, " +
        "app.fn_actor_is_tenant_member(app.fn_session_actor_id(), $1) AS durable_member, " +
        "(SELECT count(*)::int FROM app.tenant_control WHERE tenant_id=$1) AS tenant_fence_rows, " +
        "(SELECT count(*)::int FROM app.workspace_control WHERE workspace_id=$2 AND tenant_id=$1) AS workspace_fence_rows",
        [tenantId, workspaceId]
      );
      expect(visible.rows[0]).toEqual({
        actor_id: actorId,
        session_tenant_id: tenantId,
        durable_member: true,
        tenant_fence_rows: 1,
        workspace_fence_rows: 1
      });

      // The command path uses FOR SHARE, not a plain SELECT. Both must remain
      // visible under RLS while direct control-plane mutation stays denied.
      const tenantLock = await client.query(
        "SELECT tenant_id FROM app.tenant_control WHERE tenant_id=$1 FOR SHARE",
        [tenantId]
      );
      const workspaceLock = await client.query(
        "SELECT workspace_id FROM app.workspace_control WHERE workspace_id=$1 AND tenant_id=$2 FOR SHARE",
        [workspaceId, tenantId]
      );
      expect(tenantLock.rowCount).toBe(1);
      expect(workspaceLock.rowCount).toBe(1);

      await client.query("SAVEPOINT control_write_denied");
      await expect(client.query(
        "UPDATE app.tenant_control SET generation=generation+1 WHERE tenant_id=$1",
        [tenantId]
      )).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK TO SAVEPOINT control_write_denied");
      await client.query("SAVEPOINT workspace_control_write_denied");
      await expect(client.query(
        "UPDATE app.workspace_control SET generation=generation+1 WHERE workspace_id=$1 AND tenant_id=$2",
        [workspaceId, tenantId]
      )).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK TO SAVEPOINT workspace_control_write_denied");
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await releaseTacClient(client);
    }
  });

  it("carries W-3.1's durable membership into TC only when all IDs are UUID-compatible", async () => {
    expect(context).toMatchObject({ actorId, tenantId, workspaceId, scope: "workspace", principal: "user" });
    const legacy = await admin.query(
      "SELECT pg_typeof(user_id)::text AS user_type FROM saas_tenant_memberships LIMIT 1"
    );
    expect(legacy.rows[0].user_type).toBe("text");
    expect(() => transactionContextFromTenantAuthorization({
      userId: "legacy-user-42", tenantId, workspaceId,
      tenantRole: "tenant_admin", workspaceRole: "admin", scopeGenerationEpoch: 1
    })).toThrow(/owner-approved identity mapping/);
  });

  it("executes TX-1/TX-2, writes audit and outbox atomically, and replays the receipt", async () => {
    let calls = 0;
    const command = spec("success-1", { amount: 7 }, async (tx) => {
      calls += 1;
      await tx.audit({ action: "w4.test.committed", entityType: "test", entityId: actorId });
      await tx.outbox({ eventType: "w4.test.created", payload: { amount: 7 } });
      return { ok: true };
    });
    const first = await executeCommand(app, command);
    expect(first.kind).toBe("committed");
    const replay = await executeCommand(app, command);
    expect(replay.kind).toBe("replay");
    expect(calls).toBe(1);
    const counts = await admin.query(
      "SELECT (SELECT count(*)::int FROM app.audit_events WHERE action='w4.test.committed') AS audits, (SELECT count(*)::int FROM app.transactional_outbox WHERE event_type='w4.test.created') AS outbox"
    );
    expect(counts.rows[0]).toEqual({ audits: 1, outbox: 1 });
  });

  it("rejects the same Idempotency-Key with a different payload", async () => {
    const key = "conflict-1";
    const first = await executeCommand(app, spec(key, { value: 1 }, async () => ({ ok: true })));
    expect(first.kind).toBe("committed");
    const second = await executeCommand(app, spec(key, { value: 2 }, async () => ({ ok: true })));
    expect(second.kind).toBe("conflict");
  });

  it("executes CRM lead create/update with approved agent crosswalk, normalized contacts, projection, events, replay and RLS", async () => {
    const sourceId = "LD-" + randomUUID().slice(0, 12);
    const email = "crm-" + randomUUID().slice(0, 8) + "@example.test";
    const phone = "+1555" + Math.floor(Math.random() * 1_000_000_000).toString().padStart(9, "0");
    const lead: Lead = {
      id: sourceId, name: "Synthetic CRM Lead", channel: "site", stageId: "new",
      funnelId: "fn-sales", agentId: "ag-sales", value: 42, lastActivity: "now",
      note: "integration fixture", email, phone,
      events: [{ t: "now", actor: "human", text: "created" }]
    };
    const key = "crm-create-" + randomUUID();
    const create = createCrmLeadCommand(context, KEY_ID, key, lead);
    const first = await executeCommand(app, create);
    expect(first.kind).toBe("committed");
    const replay = await executeCommand(app, create);
    expect(replay.kind).toBe("replay");
    const conflict = await executeCommand(app, createCrmLeadCommand(
      context, KEY_ID, key, { ...lead, name: "Different payload" }
    ));
    expect(conflict.kind).toBe("conflict");

    const nextEmail = "updated-" + randomUUID().slice(0, 8) + "@example.test";
    const nextPhone = "+1666" + Math.floor(Math.random() * 1_000_000_000).toString().padStart(9, "0");
    const nextEvents = [...lead.events, { t: "later", actor: "human" as const, text: "updated" }];
    const updated = await executeCommand(app, updateCrmLeadCommand(
      context, KEY_ID, "crm-update-" + randomUUID(), sourceId,
      { email: nextEmail, phone: nextPhone, events: nextEvents }
    ));
    expect(updated.kind).toBe("committed");

    const stored = await admin.query(
      `SELECT l.id AS lead_id,l.agent_id,l.contact_id,l.data,c.email,c.phone
         FROM app.leads l
         LEFT JOIN app.contacts c
           ON c.tenant_id=l.tenant_id AND c.workspace_id=l.workspace_id AND c.id=l.contact_id
        WHERE l.tenant_id=$1 AND l.workspace_id=$2 AND l.data->>'legacy_id'=$3`,
      [tenantId, workspaceId, sourceId]
    );
    expect(stored.rows).toHaveLength(1);
    expect(stored.rows[0]).toMatchObject({ agent_id: crmAgentId, email: nextEmail, phone: nextPhone });
    expect(parseTcLegacyLeadProjection(stored.rows[0].data)).toMatchObject({
      id: sourceId, agentId: "ag-sales", email: nextEmail, phone: nextPhone,
      events: nextEvents
    });

    const evidence = await admin.query(
      `SELECT
         (SELECT count(*)::int FROM app.audit_events WHERE entity_id=$1 AND action IN ('crm.lead.create','crm.lead.update')) AS audits,
         (SELECT count(*)::int FROM app.transactional_outbox WHERE payload->>'sourceId'=$2 AND event_type IN ('crm.lead.created','crm.lead.updated')) AS outbox`,
      [stored.rows[0].lead_id, sourceId]
    );
    expect(evidence.rows[0]).toEqual({ audits: 2, outbox: 2 });
    const eventRows = await admin.query(
      "SELECT count(*)::int AS count FROM app.lead_events WHERE tenant_id=$1 AND workspace_id=$2 AND lead_id=$3",
      [tenantId, workspaceId, stored.rows[0].lead_id]
    );
    expect(eventRows.rows[0].count).toBe(2);

    const client = await app.connect();
    try {
      await client.query("BEGIN");
      const assertion = issueTacAssertion(context, KEY_ID);
      await client.query(
        "SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
        [assertion.keyId, assertion.nonce, assertion.until, assertion.actorId,
         assertion.tenantId, assertion.workspaceId, assertion.scope, assertion.signature]
      );
      await client.query("SAVEPOINT agent_crosswalk_denied");
      await expect(client.query(
        "SELECT * FROM app.fn_w3_tc_agent_identity_resolve($1,$2,$3,$4)",
        [tenantId, workspaceId, 2, "ag-sales"]
      )).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK TO SAVEPOINT agent_crosswalk_denied");
      const foreign = await client.query(
        "SELECT count(*)::int AS count FROM app.leads WHERE tenant_id=$1",
        [foreignTenantId]
      );
      expect(foreign.rows[0].count).toBe(0);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await releaseTacClient(client);
    }
  });

  it("serializes concurrent CRM creates for the same source ID under distinct idempotency keys", async () => {
    const sourceId = "LD-" + randomUUID().slice(0, 12);
    const lead: Lead = {
      id: sourceId, name: "Concurrent CRM Lead", channel: "site", stageId: "new",
      funnelId: "fn-sales", agentId: "ag-sales", value: 7, lastActivity: "now",
      note: "concurrency fixture", email: "race-" + randomUUID().slice(0, 8) + "@example.test",
      phone: null, events: []
    };
    const results = await Promise.allSettled([
      executeCommand(app, createCrmLeadCommand(context, KEY_ID, "crm-race-a-" + randomUUID(), lead)),
      executeCommand(app, createCrmLeadCommand(context, KEY_ID, "crm-race-b-" + randomUUID(), lead))
    ]);
    expect(results.filter((result) => result.status === "fulfilled" && result.value.kind === "committed")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    const rows = await admin.query(
      "SELECT count(*)::int AS count FROM app.leads WHERE tenant_id=$1 AND workspace_id=$2 AND data->>'legacy_id'=$3",
      [tenantId, workspaceId, sourceId]
    );
    expect(rows.rows[0].count).toBe(1);
  });

  it("rolls back business mutation, audit and outbox while retaining TX-1 registration", async () => {
    const key = "rollback-1";
    await expect(executeCommand(app, spec(key, { value: "rollback" }, async (tx) => {
      await tx.audit({ action: "w4.test.must_rollback", entityType: "test", entityId: actorId });
      await tx.outbox({ eventType: "w4.test.must_rollback", payload: { x: 1 } });
      throw new Error("synthetic business failure");
    }))).rejects.toThrow("Transaction execution failed");
    const state = await admin.query(
      "SELECT o.status, o.attempt_count, (SELECT count(*)::int FROM app.audit_events WHERE action='w4.test.must_rollback') AS audits, (SELECT count(*)::int FROM app.transactional_outbox WHERE event_type='w4.test.must_rollback') AS outbox FROM app.operations o WHERE o.idempotency_key=$1",
      [key]
    );
    expect(state.rows[0]).toEqual({ status: "registered", attempt_count: 0, audits: 0, outbox: 0 });
    const retry = await executeCommand(app, spec(key, { value: "rollback" }, async () => ({ recovered: true })));
    expect(retry.kind).toBe("committed");
  });

  it("serializes concurrent executions of the same idempotency key", async () => {
    let calls = 0;
    const command = spec("parallel-1", { value: "once" }, async () => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 120));
      return { ok: true };
    });
    const results = await Promise.allSettled([
      executeCommand(app, command),
      executeCommand(app, command)
    ]);
    const values = results.flatMap((r) => r.status === "fulfilled" ? [r.value] : []);
    expect(calls).toBe(1);
    expect(values.some((value) => value.kind === "committed")).toBe(true);
    expect(results.length).toBe(2);
    expect(values.some((value) => value.kind === "replay" || value.kind === "busy") ||
      results.some((r) => r.status === "rejected")).toBe(true);
  });

  it("enforces Tenant and Workspace fencing generations", async () => {
    await expect(executeCommand(app, spec("fence-tenant-1", { v: 1 }, async () => ({ ok: true }), 99)))
      .rejects.toMatchObject({ classification: "conflict" });
    await expect(executeCommand(app, spec("fence-workspace-1", { v: 1 }, async () => ({ ok: true }), 1, 99)))
      .rejects.toMatchObject({ classification: "conflict" });
    const ok = await executeCommand(app, spec("fence-ok-1", { v: 1 }, async () => ({ ok: true }), 1, 1));
    expect(ok.kind).toBe("committed");
  });

  it("returns unknown_outcome when COMMIT succeeds on the server but the acknowledgement is lost", async () => {
    let connectionNumber = 0;
    const uncertainPool: TxPool = {
      async connect() {
        connectionNumber += 1;
        const client = await app.connect();
        if (connectionNumber !== 2) return client;
        let injected = false;
        return {
          query: async (sql: string, values?: unknown[]) => {
            const result = await client.query(sql, values);
            if (!injected && sql.trim().toUpperCase() === "COMMIT") {
              injected = true;
              const error = new Error("synthetic lost COMMIT acknowledgement") as Error & { code: string };
              error.code = "08006";
              throw error;
            }
            return result;
          },
          release: (error?: Error) => client.release(error)
        };
      }
    };
    await expect(executeCommand(uncertainPool, spec("unknown-commit-1", { value: "uncertain" }, async () => ({ ok: true }))))
      .rejects.toMatchObject({ classification: "unknown_outcome" });
    const recovered = await executeCommand(app, spec("unknown-commit-1", { value: "uncertain" }, async () => ({ shouldNotRun: true })));
    expect(recovered.kind).toBe("replay");
  });

  it("rejects replay of a previously accepted TAC nonce", async () => {
    const assertion = issueTacAssertion(context, KEY_ID);
    const args = [
      assertion.keyId, assertion.nonce, assertion.until, assertion.actorId,
      assertion.tenantId, assertion.workspaceId, assertion.scope, assertion.signature
    ];
    const first = await app.connect();
    await first.query("BEGIN");
    await first.query("SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)", args);
    await first.query("COMMIT");
    await releaseTacClient(first);
    const second = await app.connect();
    try {
      await second.query("BEGIN");
      await expect(second.query("SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)", args))
        .rejects.toMatchObject({ code: "42501" });
      await second.query("ROLLBACK");
    } finally {
      await releaseTacClient(second);
    }
  });

  it("clears TAC context before the same pooled backend is reused", async () => {
    const client = await hygiene.connect();
    const assertion = issueTacAssertion(context, KEY_ID);
    await client.query("BEGIN");
    await client.query(
      "SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
      [assertion.keyId, assertion.nonce, assertion.until, assertion.actorId, assertion.tenantId, assertion.workspaceId, assertion.scope, assertion.signature]
    );
    await client.query("COMMIT");
    await releaseTacClient(client);
    const reused = await hygiene.connect();
    try {
      const row = await reused.query("SELECT app.fn_session_actor_id() AS actor_id");
      expect(row.rows[0].actor_id).toBeNull();
    } finally {
      reused.release();
    }
  });

  it("keeps AI usage ledger immutable against app DML and parent FK delete actions", async () => {
    const aiOperationId = `ledger-immutability-${randomUUID()}`;
    const tcOperationId = randomUUID();
    const reservation = randomUUID();
    await admin.query(
      `INSERT INTO app.operations
         (operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, status, committed_at)
       VALUES ($1, $2, $3, 'w4.integration.ai_usage', $4, $5, 'committed', now())`,
      [tcOperationId, tenantId, workspaceId, `ledger-op-${randomUUID()}`, Buffer.alloc(32)]
    );
    await admin.query(
      `INSERT INTO app.usage_reservations
         (id, tenant_id, workspace_id, user_id, ai_operation_id, tc_operation_id,
          tokens_reserved, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, 100, now() + interval '1 hour')`,
      [reservation, tenantId, workspaceId, actorId, aiOperationId, tcOperationId]
    );
    await admin.query(
      `INSERT INTO app.ai_usage_ledger
         (tenant_id, workspace_id, user_id, reservation_id, ai_operation_id, tc_operation_id,
          model, operation_type, direction, tokens_in, tokens_out, requests,
          source_operation_id, period_key)
       VALUES ($1, $2, $3, $4, $5, $6, 'test-model', 'chat', 'charge', 40, 60, 1, $7, '2026-12')`,
      [tenantId, workspaceId, actorId, reservation, aiOperationId, tcOperationId, `settle-${aiOperationId}`]
    );

    const appClient = await app.connect();
    try {
      await appClient.query("BEGIN");
      const assertion = issueTacAssertion(context, KEY_ID);
      await appClient.query(
        "SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
        [assertion.keyId, assertion.nonce, assertion.until, assertion.actorId, assertion.tenantId, assertion.workspaceId, assertion.scope, assertion.signature]
      );
      await appClient.query("SAVEPOINT app_ledger_update_denied");
      await expect(appClient.query(
        "UPDATE app.ai_usage_ledger SET tokens_in = tokens_in + 1 WHERE ai_operation_id = $1",
        [aiOperationId]
      )).rejects.toMatchObject({ code: "42501" });
      await appClient.query("ROLLBACK TO SAVEPOINT app_ledger_update_denied");
      await appClient.query("SAVEPOINT app_ledger_delete_denied");
      await expect(appClient.query(
        "DELETE FROM app.ai_usage_ledger WHERE ai_operation_id = $1",
        [aiOperationId]
      )).rejects.toMatchObject({ code: "42501" });
      await appClient.query("ROLLBACK TO SAVEPOINT app_ledger_delete_denied");
      await appClient.query("ROLLBACK");
    } finally {
      await releaseTacClient(appClient);
    }

    // Exercise the database trigger itself with the privileged disposable-test
    // connection, so the assertion is not satisfied only by app-role grants.
    const adminClient = await admin.connect();
    try {
      await adminClient.query("BEGIN");
      await adminClient.query("SAVEPOINT ledger_update_denied");
      await expect(adminClient.query(
        "UPDATE app.ai_usage_ledger SET tokens_in = tokens_in + 1 WHERE ai_operation_id = $1",
        [aiOperationId]
      )).rejects.toMatchObject({ code: "P0001" });
      await adminClient.query("ROLLBACK TO SAVEPOINT ledger_update_denied");
      await adminClient.query("SAVEPOINT ledger_delete_denied");
      await expect(adminClient.query(
        "DELETE FROM app.ai_usage_ledger WHERE ai_operation_id = $1",
        [aiOperationId]
      )).rejects.toMatchObject({ code: "P0001" });
      await adminClient.query("ROLLBACK TO SAVEPOINT ledger_delete_denied");
      await adminClient.query("SAVEPOINT reservation_delete_restricted");
      await expect(adminClient.query(
        "DELETE FROM app.usage_reservations WHERE id = $1 AND tenant_id = $2",
        [reservation, tenantId]
      )).rejects.toMatchObject({ code: "23503" });
      await adminClient.query("ROLLBACK TO SAVEPOINT reservation_delete_restricted");

      // User deletion would SET NULL on the ledger's user_id, so the
      // append-only trigger must reject that attempted row mutation.
      await adminClient.query("SAVEPOINT user_delete_denied");
      await expect(adminClient.query("DELETE FROM app.users WHERE id = $1", [actorId]))
        .rejects.toMatchObject({ code: "P0001" });
      await adminClient.query("ROLLBACK TO SAVEPOINT user_delete_denied");

      // Workspace/Tenant deletion is intentionally RESTRICTed by other durable
      // references (including operations_ws_fk and the operations tenant FK).
      // Those FK guards must prevent the parent delete before any CASCADE can
      // remove the ledger; the final persistence assertion below verifies it.
      await adminClient.query("SAVEPOINT workspace_delete_denied");
      await expect(adminClient.query("DELETE FROM app.workspaces WHERE id = $1", [workspaceId]))
        .rejects.toMatchObject({ code: "23503" });
      await adminClient.query("ROLLBACK TO SAVEPOINT workspace_delete_denied");
      await adminClient.query("SAVEPOINT tenant_delete_denied");
      await expect(adminClient.query("DELETE FROM app.tenants WHERE id = $1", [tenantId]))
        .rejects.toMatchObject({ code: "23503" });
      await adminClient.query("ROLLBACK TO SAVEPOINT tenant_delete_denied");
      await adminClient.query("COMMIT");
    } catch (error) {
      await adminClient.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      adminClient.release();
    }

    const persisted = await admin.query(
      `SELECT l.tokens_in, l.tokens_out, l.user_id, l.workspace_id, l.tenant_id,
              l.tc_operation_id, r.status AS reservation_status
         FROM app.ai_usage_ledger l
         JOIN app.usage_reservations r
           ON r.tenant_id = l.tenant_id AND r.id = l.reservation_id
        WHERE l.ai_operation_id = $1`,
      [aiOperationId]
    );
    expect(persisted.rows).toHaveLength(1);
    expect(persisted.rows[0]).toMatchObject({
      tokens_in: 40,
      tokens_out: 60,
      user_id: actorId,
      workspace_id: workspaceId,
      tenant_id: tenantId,
      tc_operation_id: tcOperationId,
      reservation_status: "reserved"
    });
  });

  it("binds every new AI charge to one matching TC operation and reservation", async () => {
    const aiOperationId = `ai-charge-${randomUUID()}`;
    const tcOperationId = randomUUID();
    const reservationId = randomUUID();
    const sourceOperationId = `charge-source-${randomUUID()}`;
    const registeredOperationId = randomUUID();
    await admin.query(
      `INSERT INTO app.operations
         (operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash)
       VALUES ($1, $2, $3, 'w4.integration.ai_usage', $4, $5)`,
      [registeredOperationId, tenantId, workspaceId, `registered-op-${randomUUID()}`, Buffer.alloc(32)]
    );
    await expect(admin.query(
      `INSERT INTO app.usage_reservations
         (tenant_id, workspace_id, user_id, ai_operation_id, tc_operation_id, tokens_reserved, expires_at)
       VALUES ($1, $2, $3, $4, $5, 100, now() + interval '1 hour')`,
      [tenantId, workspaceId, actorId, `premature-ai-${randomUUID()}`, registeredOperationId]
    )).rejects.toMatchObject({ code: "23514" });
    await admin.query(
      `INSERT INTO app.operations
         (operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, status, committed_at)
       VALUES ($1, $2, $3, 'w4.integration.ai_usage', $4, $5, 'committed', now())`,
      [tcOperationId, tenantId, workspaceId, `charge-op-${randomUUID()}`, Buffer.alloc(32)]
    );
    await admin.query(
      `INSERT INTO app.usage_reservations
         (id, tenant_id, workspace_id, user_id, ai_operation_id, tc_operation_id,
          tokens_reserved, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, 100, now() + interval '1 hour')`,
      [reservationId, tenantId, workspaceId, actorId, aiOperationId, tcOperationId]
    );
    await expect(admin.query(
      "UPDATE app.usage_reservations SET ai_operation_id = $1 WHERE id = $2",
      [`mutated-ai-${randomUUID()}`, reservationId]
    )).rejects.toMatchObject({ code: "23514" });
    await expect(admin.query(
      "UPDATE app.usage_reservations SET tc_operation_id = $1 WHERE id = $2",
      [randomUUID(), reservationId]
    )).rejects.toMatchObject({ code: "23514" });

    const insertCharge = (reservation: string | null, aiId: string, tcId: string | null, source: string) =>
      admin.query(
        `INSERT INTO app.ai_usage_ledger
           (tenant_id, workspace_id, user_id, reservation_id, ai_operation_id, tc_operation_id,
            model, operation_type, direction, tokens_in, tokens_out, requests,
            source_operation_id, period_key)
         VALUES ($1, $2, $3, $4, $5, $6, 'test-model', 'chat', 'charge', 10, 20, 1, $7, '2026-12')`,
        [tenantId, workspaceId, actorId, reservation, aiId, tcId, source]
      );

    await expect(insertCharge(null, aiOperationId, tcOperationId, `missing-reservation-${randomUUID()}`))
      .rejects.toMatchObject({ code: "23514" });
    await expect(insertCharge(reservationId, aiOperationId, null, `missing-tc-operation-${randomUUID()}`))
      .rejects.toMatchObject({ code: "23514" });
    await expect(insertCharge(reservationId, `wrong-${randomUUID()}`, tcOperationId, `mismatch-ai-operation-${randomUUID()}`))
      .rejects.toMatchObject({ code: "23503" });
    await expect(insertCharge(reservationId, aiOperationId, randomUUID(), `mismatch-tc-operation-${randomUUID()}`))
      .rejects.toMatchObject({ code: "23503" });

    const foreignTcOperationId = randomUUID();
    const foreignAiOperationId = `foreign-ai-${randomUUID()}`;
    const foreignReservationId = randomUUID();
    await admin.query(
      `INSERT INTO app.operations
         (operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, status, committed_at)
       VALUES ($1, $2, $3, 'w4.integration.ai_usage', $4, $5, 'committed', now())`,
      [foreignTcOperationId, foreignTenantId, foreignWorkspaceId, `foreign-op-${randomUUID()}`, Buffer.alloc(32)]
    );
    await admin.query(
      `INSERT INTO app.usage_reservations
         (id, tenant_id, workspace_id, user_id, ai_operation_id, tc_operation_id,
          tokens_reserved, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, 100, now() + interval '1 hour')`,
      [foreignReservationId, foreignTenantId, foreignWorkspaceId, foreignActorId, foreignAiOperationId, foreignTcOperationId]
    );
    await expect(insertCharge(foreignReservationId, foreignAiOperationId, foreignTcOperationId, `cross-tenant-${randomUUID()}`))
      .rejects.toMatchObject({ code: "23514" });

    await expect(admin.query(
      `INSERT INTO app.usage_reservations
         (tenant_id, workspace_id, user_id, ai_operation_id, tc_operation_id, tokens_reserved, expires_at)
       VALUES ($1, $2, $3, $4, $5, 100, now() + interval '1 hour')`,
      [tenantId, workspaceId, actorId, `duplicate-ai-${randomUUID()}`, tcOperationId]
    )).rejects.toMatchObject({ code: "23505" });

    const duplicateGlobalTcOperationId = randomUUID();
    await admin.query(
      `INSERT INTO app.operations
         (operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, status, committed_at)
       VALUES ($1, $2, $3, 'w4.integration.ai_usage', $4, $5, 'committed', now())`,
      [duplicateGlobalTcOperationId, foreignTenantId, foreignWorkspaceId, `duplicate-global-op-${randomUUID()}`, Buffer.alloc(32)]
    );
    await expect(admin.query(
      `INSERT INTO app.usage_reservations
         (tenant_id, workspace_id, user_id, ai_operation_id, tc_operation_id, tokens_reserved, expires_at)
       VALUES ($1, $2, $3, $4, $5, 100, now() + interval '1 hour')`,
      [foreignTenantId, foreignWorkspaceId, foreignActorId, aiOperationId, duplicateGlobalTcOperationId]
    )).rejects.toMatchObject({ code: "23505" });

    await insertCharge(reservationId, aiOperationId, tcOperationId, sourceOperationId);
    await expect(insertCharge(reservationId, aiOperationId, tcOperationId, `charge-replay-${randomUUID()}`))
      .rejects.toMatchObject({ code: "23505" });

    await admin.query(
      `INSERT INTO app.ai_usage_ledger
         (tenant_id, workspace_id, user_id, ai_operation_id, model, operation_type,
          direction, tokens_in, tokens_out, requests, source_operation_id, period_key)
       VALUES ($1, $2, $3, $4, 'test-model', 'diagnostic-correction',
               'correction', 0, 0, 1, $5, '2026-12')`,
      [tenantId, workspaceId, actorId, `diagnostic-correction-${randomUUID()}`, `correction-source-${randomUUID()}`]
    );
  });

  it("applies real RLS to deny cross-Tenant rows under aiws_app", async () => {
    await admin.query(
      "INSERT INTO app.transactional_outbox (tenant_id, workspace_id, event_type, payload) VALUES ($1, $2, 'foreign.seed', '{}'::jsonb)",
      [foreignTenantId, foreignWorkspaceId]
    );
    await admin.query(
      `INSERT INTO app.ai_usage_ledger
         (tenant_id, workspace_id, user_id, ai_operation_id, model, operation_type,
          direction, tokens_in, tokens_out, requests, source_operation_id, period_key)
       VALUES ($1, $2, $3, $4, 'test-model', 'foreign.seed', 'correction', 0, 0, 1, $5, '2026-12')`,
      [foreignTenantId, foreignWorkspaceId, foreignActorId, `foreign-ledger-${randomUUID()}`, `foreign-ledger-source-${randomUUID()}`]
    );
    const client = await app.connect();
    try {
      await client.query("BEGIN");
      const assertion = issueTacAssertion(context, KEY_ID);
      await client.query(
        "SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
        [assertion.keyId, assertion.nonce, assertion.until, assertion.actorId, assertion.tenantId, assertion.workspaceId, assertion.scope, assertion.signature]
      );
      const tenantFence = await client.query(
        "SELECT count(*)::int AS count FROM app.tenant_control WHERE tenant_id=$1",
        [tenantId]
      );
      const foreignTenantFence = await client.query(
        "SELECT count(*)::int AS count FROM app.tenant_control WHERE tenant_id=$1",
        [foreignTenantId]
      );
      const workspaceFence = await client.query(
        "SELECT count(*)::int AS count FROM app.workspace_control WHERE workspace_id=$1",
        [workspaceId]
      );
      const foreignWorkspaceFence = await client.query(
        "SELECT count(*)::int AS count FROM app.workspace_control WHERE workspace_id=$1",
        [foreignWorkspaceId]
      );
      expect(tenantFence.rows[0].count).toBe(1);
      expect(foreignTenantFence.rows[0].count).toBe(0);
      expect(workspaceFence.rows[0].count).toBe(1);
      expect(foreignWorkspaceFence.rows[0].count).toBe(0);
      // A matching row is visible to USING, but WITH CHECK(false) must
      // reject the UPDATE itself (SQLSTATE 42501). This verifies that the
      // fence remains readable/lockable without becoming a mutation surface.
      await client.query("SAVEPOINT tenant_fence_write_denied");
      await expect(client.query(
        "UPDATE app.tenant_control SET generation=generation+1 WHERE tenant_id=$1",
        [tenantId]
      )).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK TO SAVEPOINT tenant_fence_write_denied");

      await client.query("SAVEPOINT workspace_fence_write_denied");
      await expect(client.query(
        "UPDATE app.workspace_control SET generation=generation+1 WHERE workspace_id=$1",
        [workspaceId]
      )).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK TO SAVEPOINT workspace_fence_write_denied");
      const foreign = await client.query(
        "SELECT count(*)::int AS count FROM app.transactional_outbox WHERE tenant_id=$1",
        [foreignTenantId]
      );
      expect(foreign.rows[0].count).toBe(0);
      const foreignLedger = await client.query(
        "SELECT count(*)::int AS count FROM app.ai_usage_ledger WHERE tenant_id=$1",
        [foreignTenantId]
      );
      expect(foreignLedger.rows[0].count).toBe(0);
      await client.query("SAVEPOINT foreign_ledger_insert_denied");
      await expect(client.query(
        `INSERT INTO app.ai_usage_ledger
           (tenant_id, workspace_id, user_id, ai_operation_id, model, operation_type,
            direction, tokens_in, tokens_out, requests, source_operation_id, period_key)
         VALUES ($1, $2, $3, $4, 'test-model', 'foreign.write', 'correction', 0, 0, 1, $5, '2026-12')`,
        [foreignTenantId, foreignWorkspaceId, null, `foreign-write-${randomUUID()}`, `foreign-write-source-${randomUUID()}`]
      )).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK TO SAVEPOINT foreign_ledger_insert_denied");

      await client.query("SAVEPOINT foreign_outbox_insert_denied");
      await expect(client.query(
        "INSERT INTO app.transactional_outbox (tenant_id, workspace_id, event_type, payload) VALUES ($1,$2,'foreign.write','{}'::jsonb)",
        [foreignTenantId, foreignWorkspaceId]
      )).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK TO SAVEPOINT foreign_outbox_insert_denied");
      await client.query("ROLLBACK");
    } finally {
      await releaseTacClient(client);
    }
  });

  it("executes a TC-native AI reserve and confirmed settlement through TX-1/TX-2 without calling a provider", async () => {
    const aiOperationId = `ai-contract-${randomUUID()}`;
    const reservationId = randomUUID();
    const periodKey = new Date().toISOString().slice(0, 7);
    const reservePayload = {
      aiOperationId, reservationId, tokensReserved: 120, periodKey,
      operationType: "chat", model: "synthetic-model"
    };
    let reserveCalls = 0;
    const reserveCommand = spec(
      `ai-reserve-${randomUUID()}`,
      reservePayload,
      async (tx) => {
        reserveCalls += 1;
        const inserted = await tx.client.query(
          `INSERT INTO app.usage_reservations
             (id, tenant_id, workspace_id, user_id, ai_operation_id, tc_operation_id,
              tokens_reserved, expires_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, now() + interval '1 hour')
           RETURNING id`,
          [reservationId, tenantId, workspaceId, actorId, aiOperationId, tx.operationId, 120]
        );
        expect(inserted.rowCount).toBe(1);
        await tx.audit({
          action: "ai.usage.reserved",
          entityType: "ai_usage_reservation",
          entityId: reservationId,
          payload: { aiOperationId, tokensReserved: 120, periodKey }
        });
        await tx.outbox({
          eventType: "ai.usage.reserved",
          payload: { reservationId, aiOperationId, reserveOperationId: tx.operationId, periodKey }
        });
        return {
          reservationId,
          aiOperationId,
          reserveOperationId: tx.operationId,
          tokensReserved: 120,
          periodKey
        };
      }
    );

    const reserved = await executeCommand(app, reserveCommand);
    expect(reserved.kind).toBe("committed");
    if (reserved.kind !== "committed") throw new Error("Expected reserve command to commit");
    expect(reserved.result).toMatchObject({ reservationId, aiOperationId, tokensReserved: 120, periodKey });

    const reserveReplay = await executeCommand(app, reserveCommand);
    expect(reserveReplay.kind).toBe("replay");
    if (reserveReplay.kind !== "replay") throw new Error("Expected reserve replay");
    expect(reserveReplay.result).toEqual(reserved.result);
    expect(reserveCalls).toBe(1);

    const reserveConflict = await executeCommand(app, spec(
      reserveCommand.idempotencyKey,
      { ...reservePayload, tokensReserved: 121 },
      async () => ({ shouldNotRun: true })
    ));
    expect(reserveConflict.kind).toBe("conflict");

    const reserveOperationId = reserved.result.reserveOperationId;
    const settlementPayload = {
      reservationId, aiOperationId, reserveOperationId, tokensIn: 40, tokensOut: 60, periodKey
    };
    let settlementCalls = 0;
    const settlementCommand = spec(
      `ai-settle-${randomUUID()}`,
      settlementPayload,
      async (tx) => {
        settlementCalls += 1;
        const locked = await tx.client.query(
          `SELECT id, tenant_id, workspace_id, user_id, ai_operation_id, tc_operation_id,
                  tokens_reserved, status
             FROM app.usage_reservations
            WHERE id = $1 AND tenant_id = $2
            FOR UPDATE`,
          [reservationId, tenantId]
        );
        expect(locked.rows).toHaveLength(1);
        expect(locked.rows[0]).toMatchObject({
          ai_operation_id: aiOperationId,
          tc_operation_id: reserveOperationId,
          status: "reserved"
        });
        const actualTokens = 40 + 60;
        expect(actualTokens).toBeLessThanOrEqual(Number(locked.rows[0].tokens_reserved));

        const transitioned = await tx.client.query(
          `UPDATE app.usage_reservations
              SET status = 'settled', tokens_settled = $1, settled_at = now()
            WHERE id = $2 AND tenant_id = $3 AND status = 'reserved'
            RETURNING id`,
          [actualTokens, reservationId, tenantId]
        );
        expect(transitioned.rowCount).toBe(1);

        const charge = await tx.client.query(
          `INSERT INTO app.ai_usage_ledger
             (tenant_id, workspace_id, user_id, reservation_id, ai_operation_id, tc_operation_id,
              model, operation_type, direction, tokens_in, tokens_out, requests,
              source_operation_id, period_key)
           VALUES ($1, $2, $3, $4, $5, $6, 'synthetic-model', 'chat', 'charge',
                   $7, $8, 1, $9, $10)
           RETURNING id`,
          [tenantId, workspaceId, actorId, reservationId, aiOperationId, reserveOperationId,
           40, 60, tx.operationId, periodKey]
        );
        expect(charge.rowCount).toBe(1);
        await tx.audit({
          action: "ai.usage.settled",
          entityType: "ai_usage_reservation",
          entityId: reservationId,
          payload: { aiOperationId, tokensIn: 40, tokensOut: 60, periodKey }
        });
        await tx.outbox({
          eventType: "ai.usage.settled",
          payload: {
            reservationId, aiOperationId, reserveOperationId,
            settlementOperationId: tx.operationId, tokensIn: 40, tokensOut: 60, periodKey
          }
        });
        return {
          reservationId, aiOperationId, reserveOperationId,
          settlementOperationId: tx.operationId, tokensIn: 40, tokensOut: 60, periodKey
        };
      }
    );

    const settled = await executeCommand(app, settlementCommand);
    expect(settled.kind).toBe("committed");
    if (settled.kind !== "committed") throw new Error("Expected settlement command to commit");
    expect(settled.result).toMatchObject({
      reservationId, aiOperationId, reserveOperationId, tokensIn: 40, tokensOut: 60, periodKey
    });

    const settlementReplay = await executeCommand(app, settlementCommand);
    expect(settlementReplay.kind).toBe("replay");
    if (settlementReplay.kind !== "replay") throw new Error("Expected settlement replay");
    expect(settlementReplay.result).toEqual(settled.result);
    expect(settlementCalls).toBe(1);

    const finalState = await admin.query(
      `SELECT r.status AS reservation_status, r.tokens_reserved, r.tokens_settled,
              count(l.id)::int AS charge_count,
              max(l.tokens_in)::int AS tokens_in, max(l.tokens_out)::int AS tokens_out,
              max(l.period_key) AS period_key,
              max(l.tc_operation_id::text) AS reserve_operation_id,
              max(l.source_operation_id) AS settlement_operation_id
         FROM app.usage_reservations r
         LEFT JOIN app.ai_usage_ledger l
           ON l.tenant_id = r.tenant_id AND l.reservation_id = r.id AND l.direction = 'charge'
        WHERE r.id = $1 AND r.tenant_id = $2
        GROUP BY r.id`,
      [reservationId, tenantId]
    );
    expect(finalState.rows).toHaveLength(1);
    expect(finalState.rows[0]).toMatchObject({
      reservation_status: "settled",
      tokens_reserved: 120,
      tokens_settled: 100,
      charge_count: 1,
      tokens_in: 40,
      tokens_out: 60,
      period_key: periodKey,
      reserve_operation_id: reserveOperationId,
      settlement_operation_id: settled.result.settlementOperationId
    });

    const evidence = await admin.query(
      `SELECT
         (SELECT count(*)::int FROM app.audit_events WHERE entity_id = $1::uuid AND action IN ('ai.usage.reserved','ai.usage.settled')) AS audit_count,
         (SELECT count(*)::int FROM app.transactional_outbox WHERE event_type IN ('ai.usage.reserved','ai.usage.settled') AND payload->>'reservationId' = $2) AS outbox_count`,
      [reservationId, reservationId]
    );
    expect(evidence.rows[0]).toEqual({ audit_count: 2, outbox_count: 2 });
  });

  it("authenticates scoped worker/webhook principals, restricts their RLS surface, and audits true type", async () => {
    const workerContext = {
      actorId: workerActorId, tenantId, workspaceId,
      scope: "workspace" as const, principal: "worker" as const, tacKeyId: WORKER_KEY_ID
    };
    const workerCommand: CommandSpec<{ value: string }, { leadId: string }> = {
      namespace: "w4.integration.worker_ingest",
      context: workerContext,
      keyId: WORKER_KEY_ID,
      idempotencyKey: "worker-scoped-ingest",
      payload: { value: "trusted" },
      execute: async (tx) => {
        const created = await tx.client.query(
          "INSERT INTO app.leads (tenant_id, workspace_id, name, channel, data) VALUES ($1,$2,'Worker lead','email',$3::jsonb) RETURNING id",
          [tenantId, workspaceId, "{}"]
        );
        const leadId = String(created.rows[0].id);
        const foreign = await tx.client.query(
          "SELECT count(*)::int AS count FROM app.leads WHERE tenant_id = $1",
          [foreignTenantId]
        );
        const otherWorkspace = await tx.client.query(
          "SELECT count(*)::int AS count FROM app.leads WHERE workspace_id = $1",
          [otherWorkspaceId]
        );
        const serviceAsUser = await tx.client.query(
          "SELECT count(*)::int AS count FROM app.users WHERE id = $1",
          [workerActorId]
        );
        expect(foreign.rows[0].count).toBe(0);
        expect(otherWorkspace.rows[0].count).toBe(0);
        expect(serviceAsUser.rows[0].count).toBe(0);
        await tx.audit({ action: "worker.integration.applied", entityType: "lead", entityId: leadId });
        await tx.outbox({ eventType: "worker.integration.applied", payload: { leadId } });
        const outboxVisible = await tx.client.query(
          "SELECT count(*)::int AS count FROM app.transactional_outbox"
        );
        expect(outboxVisible.rows[0].count).toBe(0);
        const deleteAttempt = await tx.client.query(
          "DELETE FROM app.leads WHERE id=$1 RETURNING id", [leadId]
        );
        expect(deleteAttempt.rows).toHaveLength(0);
        return { leadId };
      }
    };

    const committed = await executeCommand(app, workerCommand);
    expect(committed.kind).toBe("committed");
    if (committed.kind !== "committed") throw new Error("Expected worker command to commit");

    const policyScope = await admin.query(
      "SELECT tablename FROM pg_policies WHERE schemaname='app' AND policyname IN ('worker_workspace_select','worker_workspace_insert','worker_workspace_update') AND tablename IN ('leads','transactional_inbox','workspace_settings','tasks') GROUP BY tablename ORDER BY tablename"
    );
    expect(policyScope.rows.map((row) => row.tablename)).toEqual(["leads", "transactional_inbox"]);
    const workerEvidence = await admin.query(
      "SELECT actor_type, action FROM app.audit_events WHERE action='worker.integration.applied' AND entity_id=$1",
      [committed.result.leadId]
    );
    expect(workerEvidence.rows).toEqual([{ actor_type: "worker", action: "worker.integration.applied" }]);

    // A worker-only TAC key is reserved: an ordinary user cannot reuse it.
    await expect(executeCommand(app, {
      namespace: "w4.integration.user_with_worker_key",
      context, keyId: WORKER_KEY_ID,
      idempotencyKey: "user-cannot-use-worker-key",
      payload: { attempt: true },
      execute: async () => ({ accepted: true })
    })).rejects.toMatchObject({ classification: "security" });

    await expect(admin.query(
      "UPDATE app.worker_principals SET workspace_id=$1 WHERE principal_id=$2",
      [otherWorkspaceId, webhookActorId]
    )).rejects.toMatchObject({ code: "23514" });

    switchTestKeyring([KEY_ID, WEBHOOK_KEY_ID]);
    const webhookResult = await executeCommand(app, {
      namespace: "w4.integration.webhook",
      context: {
        actorId: webhookActorId, tenantId, workspaceId,
        scope: "workspace" as const, principal: "webhook" as const, tacKeyId: WEBHOOK_KEY_ID
      },
      keyId: WEBHOOK_KEY_ID,
      idempotencyKey: "webhook-audit-type",
      payload: { event: "accepted" },
      execute: async (tx) => {
        await tx.audit({ action: "webhook.integration.accepted", entityType: "webhook_delivery" });
        return { accepted: true };
      }
    });
    expect(webhookResult.kind).toBe("committed");
    const webhookEvidence = await admin.query(
      "SELECT actor_type FROM app.audit_events WHERE action='webhook.integration.accepted'"
    );
    expect(webhookEvidence.rows).toEqual([{ actor_type: "webhook" }]);
    switchTestKeyring([KEY_ID, WORKER_KEY_ID]);
  });

  it("resolves account bindings under TAC, isolates sibling Workspaces, rotates refs and enforces revocation", async () => {
    const workerGrant = {
      principalId: workerActorId, tenantId, workspaceId,
      principalType: "worker" as const, tacKeyId: WORKER_KEY_ID,
      sourceTenantId:tenantId,sourceWorkspaceId:workspaceId,sourceGenerationEpoch:1
    };
    const workerContext = workerTransactionContextFromTrustedGrant(workerGrant);
    const assertion = issueWorkerTacAssertion(workerContext, WORKER_KEY_ID);
    const imapCatalog = await admin.query(
      "INSERT INTO app.integration_catalog(code,name,is_active) VALUES ('imap','IMAP',true) ON CONFLICT(code) DO UPDATE SET is_active=true RETURNING id"
    );
    const tgCatalog = await admin.query(
      "INSERT INTO app.integration_catalog(code,name,is_active) VALUES ('telegram','Telegram',true) ON CONFLICT(code) DO UPDATE SET is_active=true RETURNING id"
    );
    const imapVersion = await admin.query(
      "INSERT INTO app.integration_versions(integration_id,version,is_active) VALUES ($1,'w5-test',true) ON CONFLICT(integration_id,version) DO UPDATE SET is_active=true RETURNING id",
      [imapCatalog.rows[0].id]
    );
    const tgVersion = await admin.query(
      "INSERT INTO app.integration_versions(integration_id,version,is_active) VALUES ($1,'w5-test',true) ON CONFLICT(integration_id,version) DO UPDATE SET is_active=true RETURNING id",
      [tgCatalog.rows[0].id]
    );
    const imapParent = await admin.query(
      `INSERT INTO app.tenant_integrations(tenant_id,workspace_id,integration_id,integration_version_id,status,enabled_at)
       VALUES ($1,NULL,$2,$3,'enabled',now())
       ON CONFLICT(tenant_id,integration_id) DO UPDATE SET workspace_id=NULL,
         integration_version_id=EXCLUDED.integration_version_id,status='enabled',enabled_at=now(),disabled_at=NULL
       RETURNING id`,
      [tenantId, imapCatalog.rows[0].id, imapVersion.rows[0].id]
    );
    const tgParent = await admin.query(
      `INSERT INTO app.tenant_integrations(tenant_id,workspace_id,integration_id,integration_version_id,status,enabled_at)
       VALUES ($1,$2,$3,$4,'enabled',now())
       ON CONFLICT(tenant_id,integration_id) DO UPDATE SET workspace_id=EXCLUDED.workspace_id,
         integration_version_id=EXCLUDED.integration_version_id,status='enabled',enabled_at=now(),disabled_at=NULL
       RETURNING id`,
      [tenantId, workspaceId, tgCatalog.rows[0].id, tgVersion.rows[0].id]
    );
    const bindingA = randomUUID(), bindingB = randomUUID(), bindingBot = randomUUID(), bindingOther = randomUUID();
    const refA1 = randomUUID(), refA2 = randomUUID(), refB = randomUUID(), refBot = randomUUID(), refOther = randomUUID();
    await admin.query(
      `INSERT INTO app.tenant_integration_accounts(id,tenant_id,workspace_id,tenant_integration_id,provider,account_key)
       VALUES ($1,$2,$3,$4,'imap','mailbox-sales'),($5,$2,$3,$4,'imap','mailbox-support'),
              ($6,$2,$3,$7,'telegram','bot-support'),($8,$2,$9,$4,'imap','mailbox-other')`,
      [bindingA,tenantId,workspaceId,imapParent.rows[0].id,bindingB,bindingBot,tgParent.rows[0].id,bindingOther,otherWorkspaceId]
    );
    await admin.query(
      `INSERT INTO app.secret_references(id,tenant_id,tenant_integration_id,provider,external_ref,key_version)
       VALUES ($1,$2,$3,'imap','vault://synthetic/mailbox-sales/v1',1),
              ($4,$2,$3,'imap','vault://synthetic/mailbox-support/v1',1),
              ($5,$2,$6,'telegram','vault://synthetic/bot-support/v1',1),
              ($7,$2,$3,'imap','vault://synthetic/mailbox-other/v1',1)`,
      [refA1,tenantId,imapParent.rows[0].id,refB,refBot,tgParent.rows[0].id,refOther]
    );
    await admin.query(
      `INSERT INTO app.integration_account_secret_refs(binding_id,tenant_id,workspace_id,tenant_integration_id,
           secret_reference_id,provider,key_version)
       VALUES ($1,$2,$3,$4,$5,'imap',1),($6,$2,$3,$4,$7,'imap',1),
              ($8,$2,$3,$9,$10,'telegram',1),($11,$2,$12,$4,$13,'imap',1)`,
      [bindingA,tenantId,workspaceId,imapParent.rows[0].id,refA1,
       bindingB,refB,bindingBot,tgParent.rows[0].id,refBot,bindingOther,otherWorkspaceId,refOther]
    );
    await admin.query(
      `INSERT INTO app.w3_tc_workspace_mappings
         (source_tenant_id,source_workspace_id,source_generation_epoch,target_tenant_id,target_workspace_id,
          mapping_state,mapping_generation,evidence_ref,approved_by,approval_ref,approved_at)
       VALUES ($1,'w3-other-workspace',1,$1,$2,'approved',1,'synthetic:w5-other','synthetic-owner','synthetic:w5-approval',now())
       ON CONFLICT(source_tenant_id,source_workspace_id) DO NOTHING`,
      [tenantId,otherWorkspaceId]
    );

    const w3CurrentMapping = await admin.query(
      `SELECT mapping_id,source_generation_epoch FROM app.w3_tc_workspace_mappings
        WHERE source_tenant_id=$1 AND source_workspace_id=$2 AND mapping_state='approved'`,
      [tenantId,workspaceId]
    );
    expect(w3CurrentMapping.rows).toHaveLength(1);
    const targetAgentId = randomUUID(), agentMappingId = randomUUID();
    await admin.query(
      `INSERT INTO app.agents(id,tenant_id,workspace_id,name,role,status,instruction)
       VALUES ($1,$2,$3,'W5 resolver test agent','sales','online','Review the incoming customer request and route it to sales.')`,
      [targetAgentId,tenantId,workspaceId]
    );
    await admin.query(
      `INSERT INTO app.w3_tc_agent_mappings
         (id,workspace_mapping_id,tenant_id,workspace_id,source_agent_id,target_agent_id,
          mapping_state,mapping_generation,evidence_ref,approved_by,approval_ref,approved_at)
       VALUES ($1,$2,$3,$4,'w3-agent-sales',$5,'approved',1,
         'synthetic:w5-agent-evidence','synthetic-owner','synthetic:w5-agent-approval',now())`,
      [agentMappingId,w3CurrentMapping.rows[0].mapping_id,tenantId,workspaceId,targetAgentId]
    );

    const helperPrivileges = await admin.query(
      `SELECT has_table_privilege('aiws_rls_helper','app.tenant_integrations','SELECT') AS parent_select,
              has_table_privilege('aiws_rls_helper','app.integration_catalog','SELECT') AS catalog_select,
              has_table_privilege('aiws_rls_helper','app.integration_versions','SELECT') AS version_select,
              has_column_privilege('aiws_rls_helper','app.tenant_integrations','updated_at','UPDATE') AS parent_lock,
              has_table_privilege('aiws_rls_helper','app.integration_account_secret_refs','UPDATE') AS secret_binding_update,
              has_table_privilege('aiws_rls_helper','app.lead_events','INSERT') AS lead_event_insert,
              has_column_privilege('aiws_rls_helper','app.lead_events','id','SELECT') AS lead_event_id_select,
              (SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid='app.fn_resolve_integration_account(uuid,text,bigint,text,text)'::regprocedure) AS resolver_owner,
              (SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid='app.fn_append_inbound_lead_event(uuid,text,jsonb,timestamptz)'::regprocedure) AS lead_event_fn_owner,
              (SELECT prosecdef FROM pg_proc WHERE oid='app.fn_append_inbound_lead_event(uuid,text,jsonb,timestamptz)'::regprocedure) AS lead_event_fn_security_definer`
    );
    expect(helperPrivileges.rows[0]).toEqual({
      parent_select: true, catalog_select: true, version_select: true, parent_lock: true,
      secret_binding_update: true, lead_event_insert: true, lead_event_id_select: true,
      resolver_owner: "aiws_rls_helper", lead_event_fn_owner: "aiws_rls_helper",
      lead_event_fn_security_definer: true
    });
    const client = await app.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
        [assertion.keyId,assertion.nonce,assertion.until,assertion.actorId,
         assertion.tenantId,assertion.workspaceId,assertion.scope,assertion.signature]
      );
      const resolvedAgent = await client.query(
        "SELECT * FROM app.fn_w3_tc_agent_resolve($1,$2,$3,'w3-agent-sales')",
        [tenantId,workspaceId,w3CurrentMapping.rows[0].source_generation_epoch]
      );
      expect(resolvedAgent.rows).toEqual([{
        target_agent_id: targetAgentId,
        agent_instruction: "Review the incoming customer request and route it to sales.",
        mapping_generation: "1"
      }]);
      await client.query("SAVEPOINT agent_cross_workspace_denial");
      await expect(client.query(
        "SELECT * FROM app.fn_w3_tc_agent_resolve($1,'w3-other-workspace',1,'w3-agent-sales')",
        [tenantId]
      )).rejects.toThrow(/Workspace mapping mismatch/);
      await client.query("ROLLBACK TO SAVEPOINT agent_cross_workspace_denial");
      await client.query("RELEASE SAVEPOINT agent_cross_workspace_denial");
      await client.query("SAVEPOINT agent_unknown_id_denial");
      await expect(client.query(
        "SELECT * FROM app.fn_w3_tc_agent_resolve($1,$2,$3,'w3-agent-unknown')",
        [tenantId,workspaceId,w3CurrentMapping.rows[0].source_generation_epoch]
      )).rejects.toThrow(/identity mapping is absent/);
      await client.query("ROLLBACK TO SAVEPOINT agent_unknown_id_denial");
      await client.query("RELEASE SAVEPOINT agent_unknown_id_denial");
      await client.query("SAVEPOINT agent_stale_epoch_denial");
      await expect(client.query(
        "SELECT * FROM app.fn_w3_tc_agent_resolve($1,$2,$3,'w3-agent-sales')",
        [tenantId,workspaceId,Number(w3CurrentMapping.rows[0].source_generation_epoch)+1]
      )).rejects.toThrow(/Workspace mapping mismatch/);
      await client.query("ROLLBACK TO SAVEPOINT agent_stale_epoch_denial");
      await client.query("RELEASE SAVEPOINT agent_stale_epoch_denial");
      await client.query("SAVEPOINT agent_mapping_private_denial");
      await expect(client.query("SELECT * FROM app.w3_tc_agent_mappings"))
        .rejects.toMatchObject({code:"42501"});
      await client.query("ROLLBACK TO SAVEPOINT agent_mapping_private_denial");
      await client.query("RELEASE SAVEPOINT agent_mapping_private_denial");
      const secretRows = await client.query("SELECT count(*)::int AS count FROM app.secret_references");
      expect(secretRows.rows[0].count).toBe(0);
      const visible = await client.query(
        "SELECT account_key FROM app.tenant_integration_accounts ORDER BY account_key"
      );
      expect(visible.rows).toEqual([
        { account_key: "bot-support" }, { account_key: "mailbox-sales" }, { account_key: "mailbox-support" }
      ]);
      await client.query("SAVEPOINT resolver_other_workspace_denial");
      await expect(client.query(
        "SELECT * FROM app.fn_resolve_integration_account($1,$2,1,'imap','mailbox-other')",
        [tenantId,workspaceId]
      )).rejects.toThrow(/absent, disabled, revoked/);
      await client.query("ROLLBACK TO SAVEPOINT resolver_other_workspace_denial");
      await client.query("RELEASE SAVEPOINT resolver_other_workspace_denial");
      const resolved = await client.query(
        "SELECT * FROM app.fn_resolve_integration_account($1,$2,1,'imap','mailbox-sales')",
        [tenantId,workspaceId]
      );
      expect(resolved.rows).toEqual([expect.objectContaining({
        binding_id: bindingA, tenant_integration_id: imapParent.rows[0].id,
        provider: "imap", account_key: "mailbox-sales",
        binding_generation: "1", secret_reference_id: refA1, key_version: 1
      })]);
      await client.query(
        `INSERT INTO app.integration_account_cursors
           (binding_id,tenant_id,workspace_id,cursor_kind,cursor_epoch,cursor_order,cursor_value)
         VALUES ($1,$2,$3,'imap:INBOX','UIDVALIDITY-77',10,'{"uid":10}'::jsonb)`,
        [bindingA,tenantId,workspaceId]
      );
      const accountCursor = await client.query(
        "SELECT cursor_order FROM app.integration_account_cursors WHERE binding_id=$1 AND cursor_kind='imap:INBOX'",
        [bindingA]
      );
      expect(accountCursor.rows).toEqual([{ cursor_order: "10" }]);
      await client.query("SAVEPOINT resolver_cross_workspace_denial");
      await expect(client.query(
        "SELECT * FROM app.fn_resolve_integration_account($1,'w3-other-workspace',1,'imap','mailbox-sales')",
        [tenantId]
      )).rejects.toThrow(/W-3 mapping mismatch/);
      await client.query("ROLLBACK TO SAVEPOINT resolver_cross_workspace_denial");
      await client.query("RELEASE SAVEPOINT resolver_cross_workspace_denial");
      await client.query("SAVEPOINT resolver_stale_epoch_denial");
      await expect(client.query(
        "SELECT * FROM app.fn_resolve_integration_account($1,$2,2,'imap','mailbox-sales')",
        [tenantId,workspaceId]
      )).rejects.toThrow(/W-3 mapping mismatch/);
      await client.query("ROLLBACK TO SAVEPOINT resolver_stale_epoch_denial");
      await client.query("RELEASE SAVEPOINT resolver_stale_epoch_denial");
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await releaseTacClient(client);
    }

    await admin.query(
      `UPDATE app.w3_tc_agent_mappings
          SET mapping_state='revoked',mapping_generation=mapping_generation+1,revoked_at=now()
        WHERE id=$1`,
      [agentMappingId]
    );
    const revokedAgentClient = await app.connect();
    try {
      await revokedAgentClient.query("BEGIN");
      const fresh = issueWorkerTacAssertion(workerContext,WORKER_KEY_ID);
      await revokedAgentClient.query("SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
        [fresh.keyId,fresh.nonce,fresh.until,fresh.actorId,fresh.tenantId,fresh.workspaceId,fresh.scope,fresh.signature]);
      await revokedAgentClient.query("SAVEPOINT agent_revoked_mapping_denial");
      await expect(revokedAgentClient.query(
        "SELECT * FROM app.fn_w3_tc_agent_resolve($1,$2,$3,'w3-agent-sales')",
        [tenantId,workspaceId,w3CurrentMapping.rows[0].source_generation_epoch]
      )).rejects.toThrow(/identity mapping is absent/);
      await revokedAgentClient.query("ROLLBACK TO SAVEPOINT agent_revoked_mapping_denial");
      await revokedAgentClient.query("RELEASE SAVEPOINT agent_revoked_mapping_denial");
      await revokedAgentClient.query("COMMIT");
    } catch (error) {
      await revokedAgentClient.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await releaseTacClient(revokedAgentClient);
    }

    // Rotation installs a pre-created vault reference atomically and increments
    // the binding generation; the resolver never returns the external_ref.
    await admin.query(
      "INSERT INTO app.secret_references(id,tenant_id,tenant_integration_id,provider,external_ref,key_version) VALUES ($1,$2,$3,'imap','vault://synthetic/mailbox-sales/v2',2)",
      [refA2,tenantId,imapParent.rows[0].id]
    );
    await admin.query("SELECT app.fn_rotate_integration_account_secret($1,$2,2)",[bindingA,refA2]);
    const clientAfterRotation = await app.connect();
    try {
      await clientAfterRotation.query("BEGIN");
      const fresh = issueWorkerTacAssertion(workerContext,WORKER_KEY_ID);
      await clientAfterRotation.query("SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
        [fresh.keyId,fresh.nonce,fresh.until,fresh.actorId,fresh.tenantId,fresh.workspaceId,fresh.scope,fresh.signature]);
      const rotated = await clientAfterRotation.query(
        "SELECT * FROM app.fn_resolve_integration_account($1,$2,1,'imap','mailbox-sales')",
        [tenantId,workspaceId]
      );
      expect(rotated.rows[0]).toMatchObject({
        binding_id: bindingA, binding_generation: "2", secret_reference_id: refA2, key_version: 2
      });
      await clientAfterRotation.query("COMMIT");
    } catch (error) {
      await clientAfterRotation.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await releaseTacClient(clientAfterRotation);
    }

    // Exercise the server facade end-to-end with a synthetic vault provider.
    // The test uses only an opaque handle; no credential material is returned.
    const previousRuntimeFlag = process.env.AIWS_TXCORE_RUNTIME_ENABLED;
    const previousRuntimeUrl = process.env.AIWS_TXCORE_DATABASE_URL;
    const previousGrantDescriptors = process.env.AIWS_WORKER_GRANTS_JSON;
    const runtimeUrl = new URL(adminUrl!);
    runtimeUrl.username = "app_login";
    runtimeUrl.password = "txcore-test-app-login-only";
    process.env.AIWS_TXCORE_RUNTIME_ENABLED = "true";
    process.env.AIWS_TXCORE_DATABASE_URL = runtimeUrl.toString();
    process.env.AIWS_WORKER_GRANTS_JSON = JSON.stringify({
      version:1,
      grants:[{
        sourceTenantId:tenantId,sourceWorkspaceId:workspaceId,
        principalId:workerActorId,principalType:"worker",tacKeyId:WORKER_KEY_ID
      }]
    });
    const issuedVaultHandles: Array<Record<string,unknown>> = [];
    const syntheticVault = {
      async issueHandle(input: {
        sourceWorkspaceId:string;accountKey:string;assertCurrent:()=>Promise<void>;
        secretReferenceId:string;tenantId:string;workspaceId:string;bindingId:string;
        bindingGeneration:number;keyVersion:number;provider:"imap"|"telegram";audience:string;
      }) {
        await input.assertCurrent();
        issuedVaultHandles.push(input);
        return {
          value:"opaque-synthetic-vault-handle",
          expiresAt:new Date(Date.now()+30_000).toISOString(),
          keyVersion:input.keyVersion,
          bindingGeneration:input.bindingGeneration,
          audience:input.audience
        };
      }
    };
    try {
      const resolved = await resolveWorkspaceIntegrationSecret(
        {tenantId,workspaceId,generationEpoch:1},
        "imap","mailbox-sales","imap-worker","worker",syntheticVault
      );
      expect(resolved).toMatchObject({
        bindingId:bindingA,bindingGeneration:2,keyVersion:2,
        audience:"imap-worker",handle:"opaque-synthetic-vault-handle"
      });
      expect(issuedVaultHandles).toHaveLength(1);
      expect(issuedVaultHandles[0]).toMatchObject({
        sourceWorkspaceId:workspaceId,accountKey:"mailbox-sales",secretReferenceId:refA2,tenantId,workspaceId,bindingId:bindingA,
        bindingGeneration:2,keyVersion:2,provider:"imap",audience:"imap-worker"
      });
    } finally {
      if (previousRuntimeFlag === undefined) delete process.env.AIWS_TXCORE_RUNTIME_ENABLED;
      else process.env.AIWS_TXCORE_RUNTIME_ENABLED = previousRuntimeFlag;
      if (previousRuntimeUrl === undefined) delete process.env.AIWS_TXCORE_DATABASE_URL;
      else process.env.AIWS_TXCORE_DATABASE_URL = previousRuntimeUrl;
      if (previousGrantDescriptors === undefined) delete process.env.AIWS_WORKER_GRANTS_JSON;
      else process.env.AIWS_WORKER_GRANTS_JSON = previousGrantDescriptors;
    }

    await admin.query("SELECT app.fn_revoke_integration_account($1)",[bindingA]);
    const revokedClient = await app.connect();
    try {
      await revokedClient.query("BEGIN");
      const fresh = issueWorkerTacAssertion(workerContext,WORKER_KEY_ID);
      await revokedClient.query("SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
        [fresh.keyId,fresh.nonce,fresh.until,fresh.actorId,fresh.tenantId,fresh.workspaceId,fresh.scope,fresh.signature]);
      await revokedClient.query("SAVEPOINT resolver_revoked_binding_denial");
      await expect(revokedClient.query(
        "SELECT * FROM app.fn_resolve_integration_account($1,$2,1,'imap','mailbox-sales')",
        [tenantId,workspaceId]
      )).rejects.toThrow(/absent, disabled, revoked/);
      await revokedClient.query("ROLLBACK TO SAVEPOINT resolver_revoked_binding_denial");
      await revokedClient.query("RELEASE SAVEPOINT resolver_revoked_binding_denial");
      const sibling = await revokedClient.query(
        "SELECT * FROM app.fn_resolve_integration_account($1,$2,1,'imap','mailbox-support')",
        [tenantId,workspaceId]
      );
      expect(sibling.rows[0].binding_id).toBe(bindingB);
      await revokedClient.query("COMMIT");
    } catch (error) {
      await revokedClient.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await releaseTacClient(revokedClient);
    }

    // Disabling the IMAP parent revokes its mailboxes, but leaves the
    // independent Telegram integration and bot active in the same Tenant.
    await admin.query(
      "UPDATE app.tenant_integrations SET status='disabled',disabled_at=now() WHERE id=$1",
      [imapParent.rows[0].id]
    );
    const providerIsolationClient = await app.connect();
    try {
      await providerIsolationClient.query("BEGIN");
      const fresh = issueWorkerTacAssertion(workerContext,WORKER_KEY_ID);
      await providerIsolationClient.query("SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
        [fresh.keyId,fresh.nonce,fresh.until,fresh.actorId,fresh.tenantId,fresh.workspaceId,fresh.scope,fresh.signature]);
      await providerIsolationClient.query("SAVEPOINT resolver_disabled_parent_denial");
      await expect(providerIsolationClient.query(
        "SELECT * FROM app.fn_resolve_integration_account($1,$2,1,'imap','mailbox-support')",
        [tenantId,workspaceId]
      )).rejects.toThrow(/absent, disabled, revoked/);
      await providerIsolationClient.query("ROLLBACK TO SAVEPOINT resolver_disabled_parent_denial");
      await providerIsolationClient.query("RELEASE SAVEPOINT resolver_disabled_parent_denial");
      const telegramStillActive = await providerIsolationClient.query(
        "SELECT * FROM app.fn_resolve_integration_account($1,$2,1,'telegram','bot-support')",
        [tenantId,workspaceId]
      );
      expect(telegramStillActive.rows[0].binding_id).toBe(bindingBot);
      await providerIsolationClient.query("COMMIT");
    } catch (error) {
      await providerIsolationClient.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await releaseTacClient(providerIsolationClient);
    }

    // Webhook principals cannot read or advance the poller's per-binding cursor.
    switchTestKeyring([WEBHOOK_KEY_ID]);
    const webhookGrant = workerTransactionContextFromTrustedGrant({
      principalId:webhookActorId,tenantId,workspaceId,
      principalType:"webhook",tacKeyId:WEBHOOK_KEY_ID,
      sourceTenantId:tenantId,sourceWorkspaceId:workspaceId,sourceGenerationEpoch:1
    });
    const webhookAssertion = issueWorkerTacAssertion(webhookGrant,WEBHOOK_KEY_ID);
    const webhookClient = await app.connect();
    try {
      await webhookClient.query("BEGIN");
      await webhookClient.query("SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
        [webhookAssertion.keyId,webhookAssertion.nonce,webhookAssertion.until,
         webhookAssertion.actorId,webhookAssertion.tenantId,webhookAssertion.workspaceId,
         webhookAssertion.scope,webhookAssertion.signature]);
      const hiddenCursor = await webhookClient.query(
        "SELECT count(*)::int AS count FROM app.integration_account_cursors"
      );
      expect(hiddenCursor.rows[0].count).toBe(0);
      await webhookClient.query("SAVEPOINT webhook_cursor_write_denial");
      await expect(webhookClient.query(
        `INSERT INTO app.integration_account_cursors
           (binding_id,tenant_id,workspace_id,cursor_kind,cursor_epoch,cursor_order,cursor_value)
         VALUES ($1,$2,$3,'telegram:getUpdates','1',1,'{"updateId":1}'::jsonb)`,
        [bindingBot,tenantId,workspaceId]
      )).rejects.toMatchObject({code:"42501"});
      await webhookClient.query("ROLLBACK TO SAVEPOINT webhook_cursor_write_denial");
      await webhookClient.query("RELEASE SAVEPOINT webhook_cursor_write_denial");
      await webhookClient.query("ROLLBACK");
    } finally {
      await releaseTacClient(webhookClient);
      switchTestKeyring([KEY_ID,WORKER_KEY_ID]);
    }
  });

  it("stores CSAT responses once under webhook TAC and fences Workspace scope", async () => {
    switchTestKeyring([WEBHOOK_KEY_ID]);
    const grant = workerTransactionContextFromTrustedGrant({
      principalId:webhookActorId,tenantId,workspaceId,principalType:"webhook",
      tacKeyId:WEBHOOK_KEY_ID,sourceTenantId:tenantId,
      sourceWorkspaceId:workspaceId,sourceGenerationEpoch:1
    });
    const conversation = await admin.query(
      "INSERT INTO app.conversations (tenant_id,workspace_id,channel,external_id) VALUES ($1,$2,'telegram',$3) RETURNING id",
      [tenantId,workspaceId,"csat-schema-"+randomUUID()]
    );
    const conversationId = String(conversation.rows[0].id);
    const tokenHash = randomBytes(32);
    const request = await admin.query(
      `INSERT INTO app.csat_requests
         (tenant_id,workspace_id,conversation_id,channel,account_key,chat_id,
          token_hash,expected_provider_user_id,expires_at)
       VALUES ($1,$2,$3,'telegram','bot-csat','900',$4,'900',now()+interval '1 hour')
       RETURNING id`,
      [tenantId,workspaceId,conversationId,tokenHash]
    );
    const requestId = String(request.rows[0].id);
    const inbox = await admin.query(
      `INSERT INTO app.transactional_inbox
         (tenant_id,workspace_id,source,external_event_id,payload)
       VALUES ($1,$2,'telegram','csat-callback:' || $3,'{"kind":"telegram.callback_query"}'::jsonb)
       RETURNING id`,
      [tenantId,workspaceId,randomUUID()]
    );
    const inboxId = String(inbox.rows[0].id);
    const assertion = issueWorkerTacAssertion(grant,WEBHOOK_KEY_ID);
    const client = await app.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
        [assertion.keyId,assertion.nonce,assertion.until,assertion.actorId,
         assertion.tenantId,assertion.workspaceId,assertion.scope,assertion.signature]
      );
      const visible = await client.query(
        "SELECT id,token_hash FROM app.csat_requests WHERE id=$1",[requestId]
      );
      expect(visible.rows).toHaveLength(1);
      expect(Buffer.from(visible.rows[0].token_hash)).toEqual(tokenHash);
      const foreign = await client.query(
        "SELECT id FROM app.csat_requests WHERE workspace_id=$1",[otherWorkspaceId]
      );
      expect(foreign.rows).toHaveLength(0);
      await client.query(
        `INSERT INTO app.csat_responses
           (tenant_id,workspace_id,request_id,inbox_event_id,rating,provider_user_id,callback_query_id)
         VALUES ($1,$2,$3,$4,5,'900','csat-callback-query:' || $5)`,
        [tenantId,workspaceId,requestId,inboxId,randomUUID()]
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(()=>undefined);
      throw error;
    } finally {
      client.release();
    }
    const applied = await admin.query(
      `SELECT r.status,r.submitted_at,s.rating,s.provider_user_id
         FROM app.csat_requests r JOIN app.csat_responses s
           ON s.tenant_id=r.tenant_id AND s.workspace_id=r.workspace_id AND s.request_id=r.id
        WHERE r.id=$1`,[requestId]
    );
    expect(applied.rows).toMatchObject([{
      status:"submitted",submitted_at:expect.anything(),rating:5,provider_user_id:"900"
    }]);
    await expect(admin.query(
      `INSERT INTO app.csat_responses
         (tenant_id,workspace_id,request_id,inbox_event_id,rating,provider_user_id,callback_query_id)
       VALUES ($1,$2,$3,$4,4,'900','duplicate:' || $5)`,
      [tenantId,workspaceId,requestId,inboxId,randomUUID()]
    )).rejects.toMatchObject({code:"23514"});
    await expect(admin.query(
      `INSERT INTO app.csat_responses
         (tenant_id,workspace_id,request_id,inbox_event_id,rating,provider_user_id,callback_query_id)
       VALUES ($1,$2,$3,$4,6,'900','invalid-rating:' || $5)`,
      [tenantId,workspaceId,requestId,inboxId,randomUUID()]
    )).rejects.toMatchObject({code:"23514"});
    switchTestKeyring([KEY_ID, WORKER_KEY_ID]);
  });

  it("commits IMAP and Telegram Inbox, Lead, Message, Audit, Outbox and monotonic cursor together", async () => {
    const inboundW3Mapping = await admin.query(
      `SELECT mapping_id,source_generation_epoch FROM app.w3_tc_workspace_mappings
        WHERE source_tenant_id=$1 AND source_workspace_id=$2 AND mapping_state='approved'`,
      [tenantId,workspaceId]
    );
    expect(inboundW3Mapping.rows).toHaveLength(1);
    const inboundImapBinding = await admin.query(
      `SELECT a.id,a.tenant_integration_id FROM app.tenant_integration_accounts a
        WHERE a.tenant_id=$1 AND a.workspace_id=$2 AND a.provider='imap' AND a.account_key='mailbox-support'`,
      [tenantId,workspaceId]
    );
    const inboundTelegramBinding = await admin.query(
      `SELECT a.id,a.tenant_integration_id FROM app.tenant_integration_accounts a
        WHERE a.tenant_id=$1 AND a.workspace_id=$2 AND a.provider='telegram' AND a.account_key='bot-support'`,
      [tenantId,workspaceId]
    );
    expect(inboundImapBinding.rows).toHaveLength(1);
    expect(inboundTelegramBinding.rows).toHaveLength(1);
    await admin.query(
      `UPDATE app.tenant_integrations SET status='enabled',enabled_at=now(),disabled_at=NULL
        WHERE id=ANY($1::uuid[])`,
      [[inboundImapBinding.rows[0].tenant_integration_id,inboundTelegramBinding.rows[0].tenant_integration_id]]
    );
    const inboundTargetAgentId = randomUUID();
    await admin.query(
      `INSERT INTO app.agents(id,tenant_id,workspace_id,name,role,status,instruction)
       VALUES ($1,$2,$3,'Inbound projection agent','sales','online','Review the inbound request and prepare the next sales action.')`,
      [inboundTargetAgentId,tenantId,workspaceId]
    );
    await admin.query(
      `INSERT INTO app.w3_tc_agent_mappings
         (workspace_mapping_id,tenant_id,workspace_id,source_agent_id,target_agent_id,
          mapping_state,mapping_generation,evidence_ref,approved_by,approval_ref,approved_at)
       VALUES ($1,$2,$3,'agent-sales',$4,'approved',1,
         'synthetic:inbound-agent-evidence','synthetic-owner','synthetic:inbound-agent-approval',now())`,
      [inboundW3Mapping.rows[0].mapping_id,tenantId,workspaceId,inboundTargetAgentId]
    );
    const inboundWorkerGrant = {
      principalId: workerActorId, tenantId, workspaceId,
      principalType: "worker" as const, tacKeyId: WORKER_KEY_ID,
      sourceTenantId:tenantId,sourceWorkspaceId:workspaceId,
      sourceGenerationEpoch:Number(inboundW3Mapping.rows[0].source_generation_epoch)
    };
    const inboundWorkerContext = workerTransactionContextFromTrustedGrant(inboundWorkerGrant);
    const agentProbe = await app.connect();
    try {
      await agentProbe.query("BEGIN");
      const probeAssertion = issueWorkerTacAssertion(inboundWorkerContext,WORKER_KEY_ID);
      await agentProbe.query("SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
        [probeAssertion.keyId,probeAssertion.nonce,probeAssertion.until,probeAssertion.actorId,
         probeAssertion.tenantId,probeAssertion.workspaceId,probeAssertion.scope,probeAssertion.signature]);
      const probeResult = await agentProbe.query(
        "SELECT * FROM app.fn_w3_tc_agent_resolve($1,$2,$3,'agent-sales')",
        [tenantId,workspaceId,inboundWorkerGrant.sourceGenerationEpoch]
      );
      expect(probeResult.rows[0]).toMatchObject({target_agent_id:inboundTargetAgentId});
      await agentProbe.query("COMMIT");
    } catch (error) {
      await agentProbe.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await releaseTacClient(agentProbe);
    }
    const mailCursorInit = await executeAdvanceIntegrationAccountCursorCommand(app,inboundWorkerGrant,WORKER_KEY_ID,{
      provider:"imap",accountId:"mailbox-support",cursorKind:imapAccountCursorKind("INBOX"),
      cursorEpoch:"77",cursorOrder:9,cursorValue:{folder:"INBOX",uidValidity:"77",uid:9}
    });
    expect(mailCursorInit.kind).toBe("committed");

    const archiveCursorSeed = await executeAdvanceIntegrationAccountCursorCommand(app,inboundWorkerGrant,WORKER_KEY_ID,{
      provider:"imap",accountId:"mailbox-support",cursorKind:imapAccountCursorKind("Sent"),
      cursorEpoch:"77",cursorOrder:5,cursorValue:{folder:"Sent",uidValidity:"77",uid:5}
    });
    expect(archiveCursorSeed.kind).toBe("committed");
    const archiveEpochReset = await executeAdvanceIntegrationAccountCursorCommand(app,inboundWorkerGrant,WORKER_KEY_ID,{
      provider:"imap",accountId:"mailbox-support",cursorKind:imapAccountCursorKind("Sent"),
      cursorEpoch:"78",cursorOrder:1,cursorValue:{folder:"Sent",uidValidity:"78",uid:1},resetEpoch:true
    });
    expect(archiveEpochReset.kind).toBe("committed");

    const mailEvent = {
      accountId: "mailbox-support", folder: "INBOX", uidValidity: "77", uid: 10,
      messageId: "<mail-10@example.test>", fromAddress: "customer@example.test",
      fromName: "Mail Customer", toAddress: "sales@example.test",
      subject: "First request", body: "Please contact me.", receivedAt: "2027-01-01T10:00:00.000Z",
      attachments:[{name:"quote.txt",size:5,mime:"text/plain",bytes:Buffer.from("quote")}],
      legacyProjection:{sourceAgentId:"agent-sales",stageId:"stage-new",funnelId:"funnel-sales",contactName:"Mail Customer"}
    };
    let mail: Awaited<ReturnType<typeof executeInboundMailCommand>>;
    try {
      mail = await executeInboundMailCommand(app, inboundWorkerGrant, WORKER_KEY_ID, mailEvent);
    } catch (error) {
      throw new Error("Inbound mail projection diagnostic: " +
        String((error as {causeMessage?:string})?.causeMessage ?? (error as Error).message));
    }
    expect(mail.kind).toBe("committed");
    if (mail.kind !== "committed") throw new Error("Expected IMAP command to commit");
    expect(mail.result.duplicate).toBe(false);
    const mailReplay = await executeInboundMailCommand(app, inboundWorkerGrant, WORKER_KEY_ID, mailEvent);
    expect(mailReplay.kind).toBe("replay");

    const conflictingMail = await executeInboundMailCommand(app, inboundWorkerGrant, WORKER_KEY_ID, {
      ...mailEvent, subject: "Different payload under the same provider identity"
    });
    expect(conflictingMail.kind).toBe("conflict");

    // A provider move can produce a new UID/folder for the same Message-ID.
    // It gets its own Inbox receipt but cannot create a second email/message/lead.
    const movedMail = await executeInboundMailCommand(app, inboundWorkerGrant, WORKER_KEY_ID, {
      ...mailEvent, folder: "Archive", uid: 2
    });
    expect(movedMail.kind).toBe("committed");
    if (movedMail.kind !== "committed") throw new Error("Expected moved IMAP delivery to commit");
    expect(movedMail.result.duplicate).toBe(true);

    // A lower UID is accepted as an event but must not regress the same folder cursor.
    const olderMail = await executeInboundMailCommand(app, inboundWorkerGrant, WORKER_KEY_ID, {
      ...mailEvent, uid: 9, messageId: "<mail-9@example.test>", subject: "Older request"
    });
    expect(olderMail.kind).toBe("committed");
    await expect(executeInboundMailCommand(app, inboundWorkerGrant, WORKER_KEY_ID, {
      ...mailEvent, uidValidity: "78", uid: 1, messageId: "<mail-new-epoch@example.test>"
    })).rejects.toThrow("Transaction execution failed");

    const mailEvidence = await admin.query(
      `SELECT
         (SELECT count(*)::int FROM app.transactional_inbox WHERE tenant_id=$1 AND source='imap' AND external_event_id LIKE 'mailbox-support:%') AS inbox_count,
         (SELECT count(*)::int FROM app.email_messages WHERE workspace_id=$2 AND account_id='mailbox-support') AS email_count,
         (SELECT count(*)::int FROM app.messages WHERE workspace_id=$2 AND data->>'provider'='imap') AS message_count,
         (SELECT count(*)::int FROM app.leads WHERE workspace_id=$2 AND data->>'external_id'='email:customer@example.test') AS lead_count,
         (SELECT count(*)::int FROM app.audit_events WHERE workspace_id=$2 AND action='channel.email.ingested') AS audit_count,
         (SELECT count(*)::int FROM app.transactional_outbox WHERE workspace_id=$2 AND event_type='channel.email.received') AS outbox_count,
         (SELECT count(*)::int FROM app.blobs WHERE workspace_id=$2) AS blob_count,
         (SELECT count(*)::int FROM app.message_attachments WHERE workspace_id=$2) AS attachment_count`,
      [tenantId, workspaceId]
    );
    expect(mailEvidence.rows[0]).toEqual({
      inbox_count: 3, email_count: 2, message_count: 2,
      lead_count: 1, audit_count: 2, outbox_count: 2, blob_count: 1, attachment_count: 2
    });
    const mailCursor = await admin.query(
      "SELECT cursor_epoch, cursor_order FROM app.integration_account_cursors WHERE binding_id=$1 AND cursor_kind=$2",
      [inboundImapBinding.rows[0].id, imapAccountCursorKind("INBOX")]
    );
    expect(mailCursor.rows).toEqual([{ cursor_epoch: "77", cursor_order: "10" }]);

    const telegramCursorInit = await executeAdvanceIntegrationAccountCursorCommand(app,inboundWorkerGrant,WORKER_KEY_ID,{
      provider:"telegram",accountId:"bot-support",cursorKind:TELEGRAM_ACCOUNT_CURSOR_KIND,
      cursorEpoch:TELEGRAM_ACCOUNT_CURSOR_EPOCH,cursorOrder:99,cursorValue:{updateId:99}
    });
    expect(telegramCursorInit.kind).toBe("committed");

    const telegramEvent = {
      accountId: "bot-support", chatId: "chat-900", messageId: "1",
      updateId: 100, fromUser: "Telegram Customer", username: "tg_customer", phone: "+1 (555) 123-4567", chatType: "private" as const,
      text: "Hello from Telegram", occurredAt: "2027-01-01T10:05:00.000Z",
      attachments:[{name:"note.txt",size:5,mime:"text/plain",bytes:Buffer.from("hello")}],
      legacyProjection:{sourceAgentId:"agent-sales",stageId:"stage-new",funnelId:"funnel-sales",contactName:"Telegram Customer"}
    };
    const telegram = await executeInboundTelegramCommand(app, inboundWorkerGrant, WORKER_KEY_ID, telegramEvent);
    expect(telegram.kind).toBe("committed");
    if (telegram.kind !== "committed") throw new Error("Expected Telegram command to commit");
    expect(telegram.result.duplicate).toBe(false);
    expect((await executeInboundTelegramCommand(app, inboundWorkerGrant, WORKER_KEY_ID, telegramEvent)).kind).toBe("replay");

    const olderTelegram = await executeInboundTelegramCommand(app, inboundWorkerGrant, WORKER_KEY_ID, {
      ...telegramEvent, messageId: "2", updateId: 90, text: "Older update"
    });
    expect(olderTelegram.kind).toBe("committed");

    const webhookGrant = {
      principalId: webhookActorId, tenantId, workspaceId,
      principalType: "webhook" as const, tacKeyId: WEBHOOK_KEY_ID,
      sourceTenantId:tenantId,sourceWorkspaceId:workspaceId,
      sourceGenerationEpoch:Number(inboundW3Mapping.rows[0].source_generation_epoch)
    };
    switchTestKeyring([KEY_ID, WEBHOOK_KEY_ID]);
    const webhookTelegram = await executeInboundTelegramCommand(app, webhookGrant, WEBHOOK_KEY_ID, {
      accountId: "bot-support", chatId: "chat-webhook", messageId: "wh-1",
      fromUser: "Webhook Customer", username: "webhook_customer", chatType: "group" as const,
      text: "Webhook delivery", occurredAt: "2027-01-01T10:06:00.000Z",
      legacyProjection:{sourceAgentId:"agent-sales",stageId:"stage-new",funnelId:"funnel-sales",contactName:"Webhook Customer"}
    });
    expect(webhookTelegram.kind).toBe("committed");
    const webhookContext = workerTransactionContextFromTrustedGrant(webhookGrant);
    const webhookCursorRead = await executeCommand(app, {
      namespace: "w4.integration.webhook_cursor_read",
      context: webhookContext, keyId: WEBHOOK_KEY_ID,
      idempotencyKey: "webhook-cursor-read",
      payload: { read: true },
      execute: async (tx) => {
        const rows = await tx.client.query("SELECT count(*)::int AS count FROM app.integration_account_cursors");
        return { count: rows.rows[0].count };
      }
    });
    expect(webhookCursorRead.kind).toBe("committed");
    if (webhookCursorRead.kind !== "committed") throw new Error("Expected webhook cursor read probe");
    expect(webhookCursorRead.result.count).toBe(0);
    await expect(executeCommand(app, {
      namespace: "w4.integration.webhook_cursor_write",
      context: webhookContext, keyId: WEBHOOK_KEY_ID,
      idempotencyKey: "webhook-cursor-write",
      payload: { write: true },
      execute: async (tx) => {
        await tx.client.query(
          `INSERT INTO app.integration_account_cursors
             (tenant_id,workspace_id,binding_id,cursor_kind,cursor_epoch,cursor_order,cursor_value)
           VALUES ($1,$2,$3,'telegram:updates','telegram-update-v1',999,'{"updateId":999}'::jsonb)`,
          [tenantId,workspaceId,inboundTelegramBinding.rows[0].id]
        );
        return { written: true };
      }
    })).rejects.toMatchObject({ classification: "security" });
    await expect(executeInboundTelegramCommand(app, webhookGrant, WEBHOOK_KEY_ID, {
      accountId: "bot-support", chatId: "chat-webhook", messageId: "wh-2",
      updateId: 999, text: "Must not move polling cursor",
      occurredAt: "2027-01-01T10:07:00.000Z"
    })).rejects.toThrow("Webhook deliveries cannot advance the Telegram polling cursor");
    switchTestKeyring([KEY_ID, WORKER_KEY_ID]);
    const telegramEvidence = await admin.query(
      `SELECT
         (SELECT count(*)::int FROM app.transactional_inbox WHERE tenant_id=$1 AND source='telegram') AS inbox_count,
         (SELECT count(*)::int FROM app.channel_messages WHERE workspace_id=$2 AND channel='telegram' AND account_id='bot-support') AS channel_count,
         (SELECT count(*)::int FROM app.messages WHERE workspace_id=$2 AND data->>'provider'='telegram') AS message_count,
         (SELECT count(*)::int FROM app.leads WHERE workspace_id=$2 AND data->>'external_id'='telegram:chat-900') AS lead_count,
         (SELECT count(*)::int FROM app.audit_events WHERE workspace_id=$2 AND action='channel.telegram.ingested') AS audit_count,
         (SELECT count(*)::int FROM app.transactional_outbox WHERE workspace_id=$2 AND event_type='channel.telegram.received') AS outbox_count,
         (SELECT count(*)::int FROM app.blobs WHERE workspace_id=$2) AS blob_count,
         (SELECT count(*)::int FROM app.message_attachments WHERE workspace_id=$2) AS attachment_count`,
      [tenantId, workspaceId]
    );
    expect(telegramEvidence.rows[0]).toEqual({
      // Includes the separately persisted CSAT callback inbox event.
      inbox_count: 4, channel_count: 3, message_count: 3,
      lead_count: 1, audit_count: 3, outbox_count: 3, blob_count: 2, attachment_count: 4
    });
    const telegramPhone = await admin.query(
      "SELECT phone FROM app.contacts WHERE workspace_id=$1 AND data->>'telegram_chat_id'='chat-900'",
      [workspaceId]
    );
    expect(telegramPhone.rows).toEqual([{ phone: "+15551234567" }]);
    const telegramCursor = await admin.query(
      "SELECT cursor_epoch, cursor_order FROM app.integration_account_cursors WHERE binding_id=$1 AND cursor_kind=$2",
      [inboundTelegramBinding.rows[0].id, TELEGRAM_ACCOUNT_CURSOR_KIND]
    );
    expect(telegramCursor.rows).toEqual([{ cursor_epoch: "telegram-update-v1", cursor_order: "100" }]);
    const webhookAudit = await admin.query(
      "SELECT actor_type FROM app.audit_events WHERE action='channel.telegram.ingested' AND entity_id=$1",
      [webhookTelegram.kind === "committed" ? webhookTelegram.result.providerMessageId : null]
    );
    expect(webhookAudit.rows).toEqual([{ actor_type: "webhook" }]);

    const blobPolicyClient = await app.connect();
    try {
      await blobPolicyClient.query("BEGIN");
      const blobAssertion = issueWorkerTacAssertion(inboundWorkerContext,WORKER_KEY_ID);
      await blobPolicyClient.query(
        "SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
        [blobAssertion.keyId,blobAssertion.nonce,blobAssertion.until,blobAssertion.actorId,
         blobAssertion.tenantId,blobAssertion.workspaceId,blobAssertion.scope,blobAssertion.signature]
      );
      await blobPolicyClient.query(
        "SELECT app.fn_worker_assert_active($1,$2,$3)",
        [inboundWorkerContext.actorId,tenantId,workspaceId]
      );
      const visibleBlobs = await blobPolicyClient.query(
        "SELECT count(*)::int AS count FROM app.blobs WHERE tenant_id=$1 AND workspace_id=$2",
        [tenantId,workspaceId]
      );
      expect(visibleBlobs.rows[0].count).toBe(2);
      const chatOnlyContact = await blobPolicyClient.query(
        `INSERT INTO app.contacts (tenant_id,workspace_id,name,data)
         VALUES ($1,$2,'Chat-only contact',jsonb_build_object('telegram_chat_id','chat-only-rls'))
         RETURNING id`,
        [tenantId,workspaceId]
      );
      expect(chatOnlyContact.rows).toHaveLength(1);
      const siblingBlobs = await blobPolicyClient.query(
        "SELECT count(*)::int AS count FROM app.blobs WHERE tenant_id=$1 AND workspace_id=$2",
        [tenantId,otherWorkspaceId]
      );
      expect(siblingBlobs.rows[0].count).toBe(0);
      await expect(blobPolicyClient.query(
        "INSERT INTO app.blobs (tenant_id,workspace_id,sha256,size_bytes,storage,content) VALUES ($1,$2,$3,1,'db_bytea',$4)",
        [tenantId,otherWorkspaceId,Buffer.alloc(32,7),Buffer.from("x")]
      )).rejects.toThrow(/row-level security/i);
      await blobPolicyClient.query("ROLLBACK");
    } catch (error) {
      await blobPolicyClient.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      blobPolicyClient.release();
    }

    const tcRead = await readInboundWorkspaceWithPool(app, inboundWorkerContext, WORKER_KEY_ID, 100);
    expect(tcRead.emails).toHaveLength(2);
    expect(tcRead.telegram).toHaveLength(3);
    expect(tcRead.telegram.find((row) => row.external_message_id === "1")?.chat_type).toBe("private");
    expect(tcRead.telegram.find((row) => row.external_message_id === "wh-1")?.chat_type).toBe("group");
    expect(tcRead.messages).toHaveLength(5);
    expect(tcRead.leads.some((lead) =>
      (lead.data as Record<string, unknown>)?.external_id === "email:customer@example.test"
    )).toBe(true);
    expect(tcRead.leads.some((lead) =>
      (lead.data as Record<string, unknown>)?.external_id === "telegram:chat-900"
    )).toBe(true);
    expect(tcRead.leads.some((lead) => lead.workspace_id === otherWorkspaceId)).toBe(false);

    const mailLeadRow = tcRead.leads.find((lead) =>
      (lead.data as Record<string,unknown>)?.external_id === "email:customer@example.test"
    );
    const telegramLeadRow = tcRead.leads.find((lead) =>
      (lead.data as Record<string,unknown>)?.external_id === "telegram:chat-900"
    );
    expect(parseTcLegacyLeadProjection(mailLeadRow?.data)).toMatchObject({
      channel:"email",stageId:"stage-new",funnelId:"funnel-sales",agentId:"agent-sales",
      email:"customer@example.test"
    });
    expect(parseTcLegacyLeadProjection(telegramLeadRow?.data)).toMatchObject({
      channel:"telegram",stageId:"stage-new",funnelId:"funnel-sales",agentId:"agent-sales",
      telegramChatId:"chat-900",telegramUsername:"tg_customer"
    });
    const mailConversationRow = tcRead.conversations.find((row) =>
      row.external_id === "mailbox-support:customer@example.test"
    );
    const telegramConversationRow = tcRead.conversations.find((row) =>
      row.external_id === "bot-support:chat-900"
    );
    const webhookConversationRow = tcRead.conversations.find((row) =>
      row.external_id === "bot-support:chat-webhook"
    );
    expect(parseTcLegacyConversationProjection(mailConversationRow?.data)).toMatchObject({
      agentId:"agent-sales",status:"Новое",messages:[
        {from:"client",text:"Please contact me."},{from:"client",text:"Please contact me."}
      ],
      context:{nextStep:"Review the inbound request and prepare the next sales action."}
    });
    expect(parseTcLegacyConversationProjection(telegramConversationRow?.data)).toMatchObject({
      agentId:"agent-sales",status:"Новое",messages:[
        {from:"client",text:"Hello from Telegram"},{from:"client",text:"Older update"}
      ]
    });
    expect(parseTcLegacyConversationProjection(webhookConversationRow?.data)).toMatchObject({
      agentId:"agent-sales",status:"Новое",messages:[{from:"client",text:"Webhook delivery"}]
    });

    let entered!: () => void;
    let release!: () => void;
    const enteredTx = new Promise<void>((resolve) => { entered = resolve; });
    const releaseTx = new Promise<void>((resolve) => { release = resolve; });
    const revokeFence: CommandSpec<{ value: string }, { committed: boolean }> = {
      namespace: "w4.integration.worker_revoke_fence",
      context: inboundWorkerContext,
      keyId: WORKER_KEY_ID,
      idempotencyKey: "worker-revoke-after-domain-read",
      payload: { value: "in-flight" },
      execute: async (tx) => {
        await tx.audit({ action: "worker.integration.before_revoke", entityType: "test" });
        entered();
        await releaseTx;
        return { committed: true };
      }
    };
    const executing = executeCommand(app, revokeFence);
    await enteredTx;
    let revokeFinished = false;
    const revoking = admin.query("SELECT app.fn_worker_principal_revoke($1)", [workerActorId])
      .then(() => { revokeFinished = true; });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(revokeFinished).toBe(false);
    release();
    const inFlight = await executing;
    expect(inFlight.kind).toBe("committed");
    await revoking;

    const revokedState = await admin.query(
      `SELECT wp.status, wp.generation, k.enabled, k.retired_at
         FROM app.worker_principals wp
         JOIN app.actor_context_keys k ON k.key_id=wp.tac_key_id
        WHERE wp.principal_id=$1`,
      [workerActorId]
    );
    // node-postgres returns PostgreSQL bigint as a decimal string.
    expect(revokedState.rows).toEqual([
      { status: "revoked", generation: "2", enabled: false, retired_at: expect.anything() }
    ]);
    await expect(executeCommand(app, {
      ...revokeFence, idempotencyKey: "worker-command-after-key-revocation",
      payload: { value: "denied" }, execute: async () => ({ committed: true })
    })).rejects.toMatchObject({ classification: "security" });
  });


  it("persists Communications conversations/messages under user TAC with provider dedupe and workspace RLS", async () => {
    switchTestKeyring([KEY_ID]);
    const conversation = await executeCommand(app, createConversationCommand(context, KEY_ID, "communications-pg-conv-1", {
      sourceId: "pg-communications-conversation-1",
      channel: "web_widget",
      projection: { contactName: "PG Communications fixture", messages: [] }
    }));
    expect(conversation.kind).toBe("committed");
    if (conversation.kind !== "committed") throw new Error("Expected Communications conversation commit");
    const event = {
      direction: "in" as const, text: "PG integration message",
      sourceMessageId: "provider-event-communications-1",
      data: { provider: "test-provider", providerMessageId: "provider-event-communications-1" }
    };
    const first = await executeCommand(app, appendConversationMessageCommand(
      context, KEY_ID, "communications-pg-message-1", "pg-communications-conversation-1", event
    ));
    expect(first.kind).toBe("committed");
    const providerReplay = await executeCommand(app, appendConversationMessageCommand(
      context, KEY_ID, "communications-pg-message-2", "pg-communications-conversation-1", event
    ));
    expect(providerReplay.kind).toBe("committed");
    if (first.kind !== "committed" || providerReplay.kind !== "committed") throw new Error("Expected message commands to commit");
    expect(providerReplay.result.id).toBe(first.result.id);
    const evidence = await admin.query(
      `SELECT
         (SELECT count(*)::int FROM app.conversations WHERE tenant_id=$1 AND workspace_id=$2 AND data->>'legacy_id'='pg-communications-conversation-1') AS conversations,
         (SELECT count(*)::int FROM app.messages WHERE tenant_id=$1 AND workspace_id=$2 AND data->>'source_message_id'='provider-event-communications-1') AS messages,
         (SELECT count(*)::int FROM app.audit_events WHERE workspace_id=$2 AND action IN ('communications.conversation.create','communications.message.append')) AS audits,
         (SELECT count(*)::int FROM app.transactional_outbox WHERE workspace_id=$2 AND event_type IN ('communications.conversation.created','communications.message.appended')) AS outbox`,
      [tenantId, workspaceId]
    );
    expect(evidence.rows[0]).toEqual({ conversations: 1, messages: 1, audits: 2, outbox: 2 });
    const isolated = await executeCommand(app, {
      namespace: "communications.integration.foreign_workspace_read",
      context,
      keyId: KEY_ID, idempotencyKey: "communications-foreign-read",
      payload: { read: true },
      execute: async (tx) => {
        const rows = await tx.client.query(
          "SELECT count(*)::int AS count FROM app.conversations WHERE tenant_id=$1 AND workspace_id=$2",
          [tenantId, otherWorkspaceId]
        );
        return { count: rows.rows[0].count };
      }
    });
    expect(isolated.kind).toBe("committed");
    if (isolated.kind === "committed") expect(isolated.result.count).toBe(0);
    const archived = await executeCommand(app, archiveConversationCommand(
      context, KEY_ID, "communications-pg-archive-1", "pg-communications-conversation-1"
    ));
    expect(archived.kind).toBe("committed");
    const archiveState = await admin.query(
      "SELECT status,data->>'txcore_archived' AS archived FROM app.conversations WHERE tenant_id=$1 AND workspace_id=$2 AND data->>'legacy_id'='pg-communications-conversation-1'",
      [tenantId, workspaceId]
    );
    expect(archiveState.rows).toEqual([{ status: "closed", archived: "true" }]);
    const archiveEvidence = await admin.query(
      "SELECT count(*)::int AS count FROM app.transactional_outbox WHERE workspace_id=$1 AND event_type='communications.conversation.archived'",
      [workspaceId]
    );
    expect(archiveEvidence.rows[0].count).toBe(1);
  });

  it("serializes W-3 mapping revocation and denies subsequent worker TX authorization", async () => {
    // Trusted-grant conversion resolves key metadata immediately; install the
    // isolated test keyring before constructing the grant, not after it.
    switchTestKeyring([WEBHOOK_KEY_ID]);
    const grant = workerTransactionContextFromTrustedGrant({
      principalId: webhookActorId,
      tenantId,
      workspaceId,
      principalType: "webhook",
      tacKeyId: WEBHOOK_KEY_ID,
      sourceTenantId:tenantId,
      sourceWorkspaceId:workspaceId,
      sourceGenerationEpoch:1
    });
    const assertion = issueWorkerTacAssertion(grant, WEBHOOK_KEY_ID);
    await admin.query(
      `UPDATE app.w3_tc_workspace_mappings
          SET mapping_state='revoked', mapping_generation=mapping_generation+1, revoked_at=now()
        WHERE source_tenant_id=$1 AND source_workspace_id=$2 AND mapping_state='approved'`,
      [tenantId, workspaceId]
    );
    const client = await app.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
        [assertion.keyId, assertion.nonce, assertion.until, assertion.actorId,
         assertion.tenantId, assertion.workspaceId, assertion.scope, assertion.signature]
      );
      await expect(
        client.query("SELECT app.fn_worker_assert_active($1,$2,$3)", [webhookActorId, tenantId, workspaceId])
      ).rejects.toThrow(/W-3 identity mapping is not approved/);
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
    const resolved = await admin.query(
      "SELECT * FROM app.fn_w3_tc_identity_resolve($1,$2,1,$3)",
      [tenantId, workspaceId, actorId]
    );
    expect(resolved.rows).toHaveLength(0);
  });

});