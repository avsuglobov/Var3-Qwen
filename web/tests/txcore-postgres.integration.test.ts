import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migratePostgres } from "@/lib/server/storage/pg-migrations";
import { assertPgSafeHarness } from "@/lib/server/storage/pg-safe-harness";
import { resolveTenantRequestContext } from "@/lib/server/tenant-context";
import { resolveTransactionContextFromApprovedMapping, transactionContextFromTenantAuthorization } from "@/lib/server/tx/context";
import { executeCommand, type CommandSpec, type TxPool } from "@/lib/server/tx/tm";
import { createContactWithOutbox } from "@/lib/server/tx/commands/create-contact";
import { issueTacAssertion } from "@/lib/server/tac/issuer";
import { loadTacKeyring } from "@/lib/server/tac/keys";
import { releaseTacClient } from "@/lib/server/tac/pool-hygiene";

const adminUrl = process.env.TXCORE_TEST_ADMIN_URL;
const enabled = Boolean(adminUrl);
if (process.env.AIWS_PG_LIVE_REQUIRED === "1" && !enabled) {
  throw new Error("AIWS_PG_LIVE_REQUIRED=1, but TXCORE_TEST_ADMIN_URL is missing");
}

// TC-W4-001..004 are applied by the workflow only to its disposable PG16/PG17 cluster.
describe.skipIf(!enabled)("W-4 Transaction Core PostgreSQL integration", () => {
  const KEY_ID = "tac-202612-test-1";
  const WORKER_KEY_ID = "tac-202701-test-2002";
  const WEBHOOK_KEY_ID = "tac-202701-test-3003";
  let admin: Pool;
  let app: Pool;
  let hygiene: Pool;
  let keyFileDir = "";
  let secret = Buffer.alloc(0);
  let workerSecret = Buffer.alloc(0);
  let webhookSecret = Buffer.alloc(0);
  let actorId = "";
  let tenantId = "";
  let workspaceId = "";
  let foreignActorId = "";
  let foreignTenantId = "";
  let foreignWorkspaceId = "";
  let sourceTenantId = "";
  let sourceWorkspaceId = "";
  let sourceUserId = "";
  let workerActorId = "";
  let w3Context: Awaited<ReturnType<typeof resolveTenantRequestContext>> = null;
  let context: ReturnType<typeof transactionContextFromTenantAuthorization>;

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
    sourceTenantId = randomUUID();
    sourceWorkspaceId = "legacy-workspace-" + randomUUID().slice(0, 8);
    sourceUserId = "legacy-user-" + randomUUID().slice(0, 8);
    workerActorId = randomUUID();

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
    const keyFile = join(keyFileDir, "keyring.json");
    writeFileSync(keyFile, JSON.stringify([
      { key_id: KEY_ID, max_ttl_seconds: 120, secret: secret.toString("hex") },
      { key_id: WORKER_KEY_ID, max_ttl_seconds: 120, secret: workerSecret.toString("hex") }
    ]), { mode: 0o600 });
    loadTacKeyring(keyFile, "test");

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
      "INSERT INTO app.workspace_control (workspace_id, tenant_id, status, generation) VALUES ($1, $2, 'active', 1), ($3, $4, 'active', 1)",
      [workspaceId, tenantId, foreignWorkspaceId, foreignTenantId]
    );
    await admin.query(
      "INSERT INTO app.workspace_memberships (workspace_id, tenant_id, user_id, role, status) VALUES ($1, $2, $3, 'admin', 'active'), ($4, $5, $6, 'admin', 'active')",
      [workspaceId, tenantId, actorId, foreignWorkspaceId, foreignTenantId, foreignActorId]
    );

    // W-3 source identities deliberately differ from TC UUID identities.
    // The only bridge is the explicit evidence-backed W-3/TC crosswalk below.
    await admin.query(
      "INSERT INTO workspaces (id, name, slug, plan) VALUES ($1, 'Synthetic Workspace A', 'w4-legacy-a', 'free')",
      [sourceWorkspaceId]
    );
    await admin.query("INSERT INTO saas_tenants (id, name, status) VALUES ($1, 'Synthetic W-3 Tenant A', 'active')", [sourceTenantId]);
    await admin.query(
      "INSERT INTO saas_tenant_workspaces (workspace_id, tenant_id, mapping_state, approved_at, approved_by) VALUES ($1, $2, 'approved', now(), $3)",
      [sourceWorkspaceId, sourceTenantId, sourceUserId]
    );
    await admin.query(
      "INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status, scope_generation_epoch) VALUES ($1, $2, 'tenant_admin', 'active', 1)",
      [sourceTenantId, sourceUserId]
    );
    await admin.query(
      "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'admin')",
      [sourceWorkspaceId, sourceUserId]
    );
    await admin.query(
      `INSERT INTO app.w3_tc_workspace_mappings
         (source_tenant_id, source_workspace_id, source_generation_epoch,
          target_tenant_id, target_workspace_id, mapping_state, mapping_generation,
          evidence_ref, approved_by, approval_ref, approved_at)
       VALUES ($1,$2,1,$3,$4,'approved',1,'synthetic-evidence:w4-bridge',
               'synthetic-owner','synthetic-approval:w4-bridge',now())`,
      [sourceTenantId, sourceWorkspaceId, tenantId, workspaceId]
    );
    await admin.query(
      `INSERT INTO app.w3_tc_user_mappings
         (source_user_id,target_user_id,mapping_state,mapping_generation,
          evidence_ref,approved_by,approval_ref,approved_at)
       VALUES ($1,$2,'approved',1,'synthetic-evidence:w4-user',
               'synthetic-owner','synthetic-approval:w4-user',now())`,
      [sourceUserId, actorId]
    );
    const w3 = await resolveTenantRequestContext(
      { query: (sql, values) => admin.query(sql, values) },
      sourceUserId,
      sourceWorkspaceId
    );
    expect(w3).not.toBeNull();
    w3Context = w3;
    context = await resolveTransactionContextFromApprovedMapping(app, w3!);
  }, 30000);

  afterAll(async () => {
    await hygiene?.end();
    await app?.end();
    await admin?.end();
    secret.fill(0);
    workerSecret.fill(0);
    webhookSecret.fill(0);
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

  it("resolves non-UUID W-3 Workspace/user identities only through approved TC crosswalks", async () => {
    expect(w3Context).toMatchObject({
      userId: sourceUserId, tenantId: sourceTenantId, workspaceId: sourceWorkspaceId,
      tenantRole: "tenant_admin", scopeGenerationEpoch: 1
    });
    expect(context).toMatchObject({ actorId, tenantId, workspaceId, scope: "workspace", principal: "user" });
    expect(() => transactionContextFromTenantAuthorization(w3Context!)).toThrow(/owner-approved identity mapping/);
    const wrongGeneration = await app.query(
      "SELECT * FROM app.fn_w3_tc_identity_resolve($1,$2,2,$3,'tenant_admin','admin')",
      [sourceTenantId, sourceWorkspaceId, sourceUserId]
    );
    expect(wrongGeneration.rows).toHaveLength(0);
    const wrongSourceTenant = await app.query(
      "SELECT * FROM app.fn_w3_tc_identity_resolve($1,$2,1,$3,'tenant_admin','admin')",
      [foreignTenantId, sourceWorkspaceId, sourceUserId]
    );
    expect(wrongSourceTenant.rows).toHaveLength(0);
    const unmappedUser = await app.query(
      "SELECT * FROM app.fn_w3_tc_identity_resolve($1,$2,1,$3,'tenant_admin','admin')",
      [sourceTenantId, sourceWorkspaceId, "legacy-user-not-mapped"]
    );
    expect(unmappedUser.rows).toHaveLength(0);
    await expect(app.query("SELECT * FROM app.w3_tc_workspace_mappings")).rejects.toMatchObject({ code: "42501" });
    await expect(app.query("SELECT * FROM app.w3_tc_user_mappings")).rejects.toMatchObject({ code: "42501" });
  });

  it("provisions Workspace workers only against approved W-3 crosswalks and fences TAC scope", async () => {
    await admin.query(
      "SELECT app.fn_worker_principal_create($1,$2,$3,'worker',$4,now()+interval '30 days',$5,$6,$7)",
      [workerActorId, tenantId, workspaceId, WORKER_KEY_ID,
       "synthetic-evidence:worker", "synthetic-owner", "synthetic-approval:worker"]
    );
    await expect(admin.query(
      "SELECT app.fn_worker_principal_create($1,$2,$3,'webhook',$4,now()+interval '30 days',$5,$6,$7)",
      [randomUUID(), foreignTenantId, foreignWorkspaceId, WEBHOOK_KEY_ID,
       "synthetic-evidence:unmapped", "synthetic-owner", "synthetic-approval:unmapped"]
    )).rejects.toMatchObject({ code: "22023" });
    await expect(app.query("SELECT * FROM app.worker_principals")).rejects.toMatchObject({ code: "42501" });
    const workerContext = { actorId: workerActorId, tenantId, workspaceId, scope: "workspace" as const };
    const client = await app.connect();
    try {
      await client.query("BEGIN");
      const assertion = issueTacAssertion(workerContext, WORKER_KEY_ID);
      await client.query(
        "SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
        [assertion.keyId, assertion.nonce, assertion.until, assertion.actorId,
         assertion.tenantId, assertion.workspaceId, assertion.scope, assertion.signature]
      );
      const active = await client.query("SELECT app.fn_worker_assert_active($1,$2,$3) AS generation",
        [workerActorId, tenantId, workspaceId]);
      expect(Number(active.rows[0].generation)).toBe(1);
      await client.query("SAVEPOINT worker_cross_workspace_denial");
      await expect(client.query("SELECT app.fn_worker_assert_active($1,$2,$3)",
        [workerActorId, tenantId, foreignWorkspaceId])).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK TO SAVEPOINT worker_cross_workspace_denial");
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await releaseTacClient(client);
    }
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

  it("runs the real contact producer atomically and replays its durable receipt without duplicate events", async () => {
    const idempotencyKey = `contact-producer-${randomUUID()}`;
    const input = {
      name: "TX-2 integration contact",
      email: `tx2-${randomUUID()}@example.test`,
      phone: null,
      telegramUsername: null,
      data: { source: "w4.integration", labels: ["producer", "outbox"] }
    };

    const first = await createContactWithOutbox(app, context, KEY_ID, idempotencyKey, input);
    expect(first.kind).toBe("committed");
    if (first.kind !== "committed") throw new Error("Expected contact producer to commit");

    const replay = await createContactWithOutbox(app, context, KEY_ID, idempotencyKey, input);
    expect(replay.kind).toBe("replay");
    if (replay.kind !== "replay") throw new Error("Expected contact producer receipt replay");
    expect(replay.operationId).toBe(first.operationId);
    expect(replay.result).toEqual(first.result);

    const conflict = await createContactWithOutbox(
      app, context, KEY_ID, idempotencyKey, { ...input, name: "Changed request payload" }
    );
    expect(conflict.kind).toBe("conflict");

    const contactId = first.result.contactId;
    const evidence = await admin.query(
      `SELECT
         (SELECT count(*)::int FROM app.contacts WHERE id = $1::uuid) AS contacts,
         (SELECT count(*)::int FROM app.audit_events
           WHERE entity_id = $1::uuid AND action = 'contact.created') AS audits,
         (SELECT count(*)::int FROM app.transactional_outbox
           WHERE event_type = 'contact.created' AND payload->>'contactId' = $1::text) AS outbox,
         (SELECT count(*)::int FROM app.operation_receipts WHERE operation_id = $2::uuid) AS receipts`,
      [contactId, first.operationId]
    );
    expect(evidence.rows[0]).toEqual({ contacts: 1, audits: 1, outbox: 1, receipts: 1 });

    const event = await admin.query(
      `SELECT id::text AS event_id, payload->>'eventId' AS payload_event_id,
              payload->>'tenantId' AS event_tenant_id,
              payload->>'workspaceId' AS event_workspace_id
         FROM app.transactional_outbox
        WHERE event_type = 'contact.created' AND payload->>'contactId' = $1`,
      [contactId]
    );
    expect(event.rows).toHaveLength(1);
    expect(event.rows[0]).toEqual({
      event_id: event.rows[0].event_id,
      payload_event_id: event.rows[0].event_id,
      event_tenant_id: tenantId,
      event_workspace_id: workspaceId
    });
  });

  it("rejects the same Idempotency-Key with a different payload", async () => {
    const key = "conflict-1";
    const first = await executeCommand(app, spec(key, { value: 1 }, async () => ({ ok: true })));
    expect(first.kind).toBe("committed");
    const second = await executeCommand(app, spec(key, { value: 2 }, async () => ({ ok: true })));
    expect(second.kind).toBe("conflict");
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

  it("aligns W-3 Tenant Admin and TC command authorization without broadening membership scope", async () => {
    // The existing fixture proves Tenant Admin with an active Workspace membership.
    expect(w3Context).not.toBeNull();
    expect(context).toMatchObject({ tenantId, workspaceId, actorId });

    const adminSourceUser = "legacy-tenant-admin-" + randomUUID().slice(0, 8);
    const adminActor = randomUUID();
    await admin.query(
      "INSERT INTO app.users (id,login,pass_hash,pass_salt,status) VALUES ($1,$2,'synthetic','synthetic','active')",
      [adminActor, "w4-tenant-admin-" + adminActor.slice(0, 8)]
    );
    await admin.query(
      "INSERT INTO public.saas_tenant_memberships (tenant_id,user_id,role,status,scope_generation_epoch) VALUES ($1,$2,'tenant_admin','active',1)",
      [sourceTenantId, adminSourceUser]
    );
    await admin.query(
      "INSERT INTO app.tenant_memberships (tenant_id,user_id,role,status) VALUES ($1,$2,'tenant_admin','active')",
      [tenantId, adminActor]
    );
    await admin.query(
      `INSERT INTO app.w3_tc_user_mappings
         (source_user_id,target_user_id,mapping_state,mapping_generation,evidence_ref,approved_by,approval_ref,approved_at)
       VALUES ($1,$2,'approved',1,'synthetic-evidence:tenant-admin-no-ws','synthetic-owner','synthetic-approval:tenant-admin-no-ws',now())`,
      [adminSourceUser, adminActor]
    );
    const w3Admin = await resolveTenantRequestContext(
      { query: (sql, values) => admin.query(sql, values) }, adminSourceUser, sourceWorkspaceId
    );
    expect(w3Admin).toMatchObject({ tenantRole: "tenant_admin", workspaceRole: "admin", scopeGenerationEpoch: 1 });
    const tcAdmin = await resolveTransactionContextFromApprovedMapping(app, w3Admin!);
    const adminCommandId = randomUUID();
    const adminCommand: CommandSpec<Record<string, unknown>, { ok: true }> = {
      namespace: "w4.integration.tenant-admin-without-workspace-membership",
      context: tcAdmin,
      keyId: KEY_ID,
      payload: { probeId: adminCommandId },
      idempotencyKey: adminCommandId,
      execute: async (tx) => {
        await tx.audit({
          action: "tenant_admin.workspace_command.accepted",
          entityType: "security_acceptance",
          entityId: randomUUID(),
          payload: { probeId: adminCommandId }
        });
        await tx.outbox({
          eventType: "tenant_admin.workspace_command.accepted",
          payload: { probeId: adminCommandId }
        });
        return { ok: true };
      }
    };
    const forgedRole = await app.query(
      "SELECT * FROM app.fn_w3_tc_identity_resolve($1,$2,1,$3,'member','viewer')",
      [sourceTenantId, sourceWorkspaceId, adminSourceUser]
    );
    expect(forgedRole.rows).toHaveLength(0);
    const commandResult = await executeCommand(app, adminCommand);
    expect(commandResult.kind).toBe("committed");
    const boundedClient = await app.connect();
    try {
      await boundedClient.query("BEGIN");
      const assertion = issueTacAssertion(tcAdmin, KEY_ID);
      await boundedClient.query(
        "SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
        [assertion.keyId, assertion.nonce, assertion.until, assertion.actorId,
         assertion.tenantId, assertion.workspaceId, assertion.scope, assertion.signature]
      );
      const foreignFence = await boundedClient.query(
        "SELECT count(*)::int AS count FROM app.tenant_control WHERE tenant_id=$1",
        [foreignTenantId]
      );
      expect(foreignFence.rows[0].count).toBe(0);
      await boundedClient.query("SAVEPOINT control_plane_write_denied");
      await expect(boundedClient.query(
        "UPDATE app.tenant_control SET generation=generation+1 WHERE tenant_id=$1",
        [tenantId]
      )).rejects.toMatchObject({ code: "42501" });
      await boundedClient.query("ROLLBACK TO SAVEPOINT control_plane_write_denied");
      await boundedClient.query("COMMIT");
    } catch (error) {
      await boundedClient.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await releaseTacClient(boundedClient);
    }
    const noWorkspaceMembership = await admin.query(
      "SELECT count(*)::int AS count FROM app.workspace_memberships WHERE tenant_id=$1 AND user_id=$2",
      [tenantId, adminActor]
    );
    expect(noWorkspaceMembership.rows[0].count).toBe(0);

    const normalSourceUser = "legacy-member-no-ws-" + randomUUID().slice(0, 8);
    const normalActor = randomUUID();
    await admin.query(
      "INSERT INTO app.users (id,login,pass_hash,pass_salt,status) VALUES ($1,$2,'synthetic','synthetic','active')",
      [normalActor, "w4-member-no-ws-" + normalActor.slice(0, 8)]
    );
    await admin.query(
      "INSERT INTO public.saas_tenant_memberships (tenant_id,user_id,role,status,scope_generation_epoch) VALUES ($1,$2,'member','active',1)",
      [sourceTenantId, normalSourceUser]
    );
    await admin.query(
      "INSERT INTO app.tenant_memberships (tenant_id,user_id,role,status) VALUES ($1,$2,'viewer','active')",
      [tenantId, normalActor]
    );
    await admin.query(
      `INSERT INTO app.w3_tc_user_mappings
         (source_user_id,target_user_id,mapping_state,mapping_generation,evidence_ref,approved_by,approval_ref,approved_at)
       VALUES ($1,$2,'approved',1,'synthetic-evidence:member-no-ws','synthetic-owner','synthetic-approval:member-no-ws',now())`,
      [normalSourceUser, normalActor]
    );
    const normalW3 = await resolveTenantRequestContext(
      { query: (sql, values) => admin.query(sql, values) }, normalSourceUser, sourceWorkspaceId
    );
    expect(normalW3).toBeNull();
    const normalTc = await app.query(
      "SELECT * FROM app.fn_w3_tc_identity_resolve($1,$2,1,$3,'member','viewer')",
      [sourceTenantId, sourceWorkspaceId, normalSourceUser]
    );
    expect(normalTc.rows).toHaveLength(0);

    const foreignSourceUser = "legacy-foreign-tenant-" + randomUUID().slice(0, 8);
    await admin.query(
      "INSERT INTO public.saas_tenant_memberships (tenant_id,user_id,role,status,scope_generation_epoch) VALUES ($1,$2,'member','active',1)",
      [sourceTenantId, foreignSourceUser]
    );
    await admin.query(
      "INSERT INTO workspace_members (workspace_id,user_id,role) VALUES ($1,$2,'viewer')",
      [sourceWorkspaceId, foreignSourceUser]
    );
    await admin.query(
      `INSERT INTO app.w3_tc_user_mappings
         (source_user_id,target_user_id,mapping_state,mapping_generation,evidence_ref,approved_by,approval_ref,approved_at)
       VALUES ($1,$2,'approved',1,'synthetic-evidence:foreign-user','synthetic-owner','synthetic-approval:foreign-user',now())`,
      [foreignSourceUser, foreignActorId]
    );
    const foreignW3 = await resolveTenantRequestContext(
      { query: (sql, values) => admin.query(sql, values) }, foreignSourceUser, sourceWorkspaceId
    );
    expect(foreignW3).not.toBeNull();
    const foreignTc = await app.query(
      "SELECT * FROM app.fn_w3_tc_identity_resolve($1,$2,1,$3,'member','viewer')",
      [sourceTenantId, sourceWorkspaceId, foreignSourceUser]
    );
    expect(foreignTc.rows).toHaveLength(0);

    // A mapped member with an active TC Workspace membership is admitted.
    const memberSourceUser = "legacy-member-active-" + randomUUID().slice(0, 8);
    const memberActor = randomUUID();
    await admin.query(
      "INSERT INTO app.users (id,login,pass_hash,pass_salt,status) VALUES ($1,$2,'synthetic','synthetic','active')",
      [memberActor, "w4-member-active-" + memberActor.slice(0, 8)]
    );
    await admin.query(
      "INSERT INTO public.saas_tenant_memberships (tenant_id,user_id,role,status,scope_generation_epoch) VALUES ($1,$2,'member','active',1)",
      [sourceTenantId, memberSourceUser]
    );
    await admin.query(
      "INSERT INTO workspace_members (workspace_id,user_id,role) VALUES ($1,$2,'manager')",
      [sourceWorkspaceId, memberSourceUser]
    );
    await admin.query(
      "INSERT INTO app.tenant_memberships (tenant_id,user_id,role,status) VALUES ($1,$2,'manager','active')",
      [tenantId, memberActor]
    );
    await admin.query(
      "INSERT INTO app.workspace_memberships (workspace_id,tenant_id,user_id,role,status) VALUES ($1,$2,$3,'manager','active')",
      [workspaceId, tenantId, memberActor]
    );
    await admin.query(
      `INSERT INTO app.w3_tc_user_mappings
         (source_user_id,target_user_id,mapping_state,mapping_generation,evidence_ref,approved_by,approval_ref,approved_at)
       VALUES ($1,$2,'approved',1,'synthetic-evidence:member-active','synthetic-owner','synthetic-approval:member-active',now())`,
      [memberSourceUser, memberActor]
    );
    const memberW3 = await resolveTenantRequestContext(
      { query: (sql, values) => admin.query(sql, values) }, memberSourceUser, sourceWorkspaceId
    );
    expect(memberW3).not.toBeNull();
    const memberTc = await resolveTransactionContextFromApprovedMapping(app, memberW3!);
    expect(memberTc.actorId).toBe(memberActor);

    await admin.query(
      "UPDATE app.workspace_memberships SET status='suspended' WHERE workspace_id=$1 AND tenant_id=$2 AND user_id=$3",
      [workspaceId, tenantId, memberActor]
    );
    await expect(resolveTransactionContextFromApprovedMapping(app, memberW3!))
      .rejects.toThrow(/no owner-approved active TC user\/Tenant\/Workspace mapping/);
    await admin.query(
      "UPDATE app.workspace_memberships SET status='active' WHERE workspace_id=$1 AND tenant_id=$2 AND user_id=$3",
      [workspaceId, tenantId, memberActor]
    );

    await admin.query("UPDATE app.users SET status='disabled' WHERE id=$1", [memberActor]);
    const disabled = await app.query(
      "SELECT * FROM app.fn_w3_tc_identity_resolve($1,$2,1,$3,'member','manager')",
      [sourceTenantId, sourceWorkspaceId, memberSourceUser]
    );
    expect(disabled.rows).toHaveLength(0);
    await admin.query("UPDATE app.users SET status='active' WHERE id=$1", [memberActor]);

    await admin.query("UPDATE public.saas_tenants SET status='suspended' WHERE id=$1", [sourceTenantId]);
    await admin.query("UPDATE app.tenant_control SET status='quarantined' WHERE tenant_id=$1", [tenantId]);
    const suspendedW3 = await resolveTenantRequestContext(
      { query: (sql, values) => admin.query(sql, values) }, memberSourceUser, sourceWorkspaceId
    );
    expect(suspendedW3).toBeNull();
    const suspendedTc = await app.query(
      "SELECT * FROM app.fn_w3_tc_identity_resolve($1,$2,1,$3,'member','manager')",
      [sourceTenantId, sourceWorkspaceId, memberSourceUser]
    );
    expect(suspendedTc.rows).toHaveLength(0);
    await admin.query("UPDATE public.saas_tenants SET status='active' WHERE id=$1", [sourceTenantId]);
    await admin.query("UPDATE app.tenant_control SET status='active' WHERE tenant_id=$1", [tenantId]);
  });

  it("reapproves an audited successor after W-3 generation rotation and serializes concurrent revoke/resolve", async () => {
    await admin.query("UPDATE public.saas_tenants SET generation_epoch=2 WHERE id=$1", [sourceTenantId]);
    await admin.query(
      "UPDATE public.saas_tenant_memberships SET scope_generation_epoch=2, version=version+1 WHERE tenant_id=$1 AND user_id=$2",
      [sourceTenantId, sourceUserId]
    );
    await admin.query(
      `UPDATE app.w3_tc_workspace_mappings
          SET mapping_state='revoked', mapping_generation=mapping_generation+1,
              evidence_ref='synthetic-evidence:epoch-1-revocation', approved_by='synthetic-owner',
              approval_ref='synthetic-approval:epoch-1-revocation', approved_at=now(), revoked_at=now()
        WHERE source_tenant_id=$1 AND source_workspace_id=$2 AND mapping_state='approved'`,
      [sourceTenantId, sourceWorkspaceId]
    );
    const successor = await admin.query(
      "SELECT app.fn_w3_tc_workspace_mapping_reapprove($1,$2,2,'synthetic-evidence:epoch-2','synthetic-owner','synthetic-approval:epoch-2') AS mapping_id",
      [sourceTenantId, sourceWorkspaceId]
    );
    expect(successor.rows[0].mapping_id).toBeTruthy();
    const atN = await app.query(
      "SELECT * FROM app.fn_w3_tc_workspace_resolve($1,$2,1)",
      [sourceTenantId, sourceWorkspaceId]
    );
    expect(atN.rows).toHaveLength(0);
    const atN1 = await app.query(
      "SELECT * FROM app.fn_w3_tc_workspace_resolve($1,$2,2)",
      [sourceTenantId, sourceWorkspaceId]
    );
    expect(atN1.rows).toHaveLength(1);
    expect(Number(atN1.rows[0].mapping_generation)).toBe(3);
    const rotatedW3 = await resolveTenantRequestContext(
      { query: (sql, values) => admin.query(sql, values) }, sourceUserId, sourceWorkspaceId
    );
    expect(rotatedW3).toMatchObject({ scopeGenerationEpoch: 2, tenantRole: "tenant_admin" });
    expect(await resolveTransactionContextFromApprovedMapping(app, rotatedW3!))
      .toMatchObject({ tenantId, workspaceId, actorId });
    await expect(admin.query(
      `UPDATE app.w3_tc_workspace_mappings
          SET mapping_state='approved', mapping_generation=mapping_generation+1
        WHERE mapping_id=$1`,
      [/* revoked predecessor id */ (await admin.query(
        "SELECT mapping_id FROM app.w3_tc_workspace_mappings WHERE source_tenant_id=$1 AND source_workspace_id=$2 AND source_generation_epoch=1",
        [sourceTenantId, sourceWorkspaceId]
      )).rows[0].mapping_id]
    )).rejects.toMatchObject({ code: "23514" });

    await admin.query("UPDATE public.saas_tenants SET generation_epoch=3 WHERE id=$1", [sourceTenantId]);
    await admin.query(
      "UPDATE public.saas_tenant_memberships SET scope_generation_epoch=3, version=version+1 WHERE tenant_id=$1 AND user_id=$2",
      [sourceTenantId, sourceUserId]
    );
    const revoker = await admin.connect();
    const reapprover = await admin.connect();
    try {
      await revoker.query("BEGIN");
      await revoker.query(
        `UPDATE app.w3_tc_workspace_mappings
            SET mapping_state='revoked', mapping_generation=mapping_generation+1,
                evidence_ref='synthetic-evidence:epoch-2-revocation', approved_by='synthetic-owner',
                approval_ref='synthetic-approval:epoch-2-revocation', approved_at=now(), revoked_at=now()
          WHERE source_tenant_id=$1 AND source_workspace_id=$2 AND source_generation_epoch=2 AND mapping_state='approved'`,
        [sourceTenantId, sourceWorkspaceId]
      );
      await reapprover.query("BEGIN");
      const waitingSuccessor = reapprover.query(
        "SELECT app.fn_w3_tc_workspace_mapping_reapprove($1,$2,3,'synthetic-evidence:epoch-3','synthetic-owner','synthetic-approval:epoch-3') AS mapping_id",
        [sourceTenantId, sourceWorkspaceId]
      );
      await new Promise((resolve) => setTimeout(resolve, 30));
      await revoker.query("COMMIT");
      const concurrent = await waitingSuccessor;
      expect(concurrent.rows[0].mapping_id).toBeTruthy();
      await reapprover.query("COMMIT");
    } finally {
      await revoker.query("ROLLBACK").catch(() => undefined);
      await reapprover.query("ROLLBACK").catch(() => undefined);
      revoker.release();
      reapprover.release();
    }
    const active = await admin.query(
      "SELECT count(*)::int AS count FROM app.w3_tc_workspace_mappings WHERE source_tenant_id=$1 AND source_workspace_id=$2 AND mapping_state IN ('pending_review','approved')",
      [sourceTenantId, sourceWorkspaceId]
    );
    expect(active.rows[0].count).toBe(1);
    const atN2 = await app.query(
      "SELECT * FROM app.fn_w3_tc_workspace_resolve($1,$2,2)",
      [sourceTenantId, sourceWorkspaceId]
    );
    expect(atN2.rows).toHaveLength(0);
    const atN3 = await app.query(
      "SELECT * FROM app.fn_w3_tc_workspace_resolve($1,$2,3)",
      [sourceTenantId, sourceWorkspaceId]
    );
    expect(atN3.rows).toHaveLength(1);
    expect(Number(atN3.rows[0].mapping_generation)).toBe(5);
    const rotated3W3 = await resolveTenantRequestContext(
      { query: (sql, values) => admin.query(sql, values) }, sourceUserId, sourceWorkspaceId
    );
    expect(rotated3W3).toMatchObject({ scopeGenerationEpoch: 3, tenantRole: "tenant_admin" });
    expect(await resolveTransactionContextFromApprovedMapping(app, rotated3W3!))
      .toMatchObject({ tenantId, workspaceId, actorId });
    const audit = await admin.query(
      "SELECT action FROM app.audit_events WHERE entity_type='w3_tc_workspace_mapping' AND entity_id IN (SELECT mapping_id FROM app.w3_tc_workspace_mappings WHERE source_tenant_id=$1 AND source_workspace_id=$2) ORDER BY occurred_at",
      [sourceTenantId, sourceWorkspaceId]
    );
    expect(audit.rows.map((row) => row.action)).toEqual([
      "w3_tc_workspace_mapping.revoked",
      "w3_tc_workspace_mapping.approved",
      "w3_tc_workspace_mapping.revoked",
      "w3_tc_workspace_mapping.approved"
    ]);
  });

  it("writes identity revocation audit through the narrow SECURITY DEFINER path atomically under real roles", async () => {
    const mapping = await admin.query(
      "SELECT mapping_id FROM app.w3_tc_user_mappings WHERE source_user_id=$1 AND mapping_state='approved'",
      [sourceUserId]
    );
    expect(mapping.rows).toHaveLength(1);
    const mappingId = mapping.rows[0].mapping_id;
    const metadata = await admin.query(
      `SELECT
         c.relrowsecurity AS rls_enabled,
         c.relforcerowsecurity AS rls_forced,
         p.prosecdef AS append_security_definer,
         pg_get_userbyid(p.proowner) AS append_owner,
         p.proconfig AS append_config,
         has_table_privilege('aiws_app','app.w3_tc_identity_audit','INSERT') AS app_can_insert,
         has_table_privilege('aiws_audit_writer','app.w3_tc_identity_audit','INSERT') AS writer_can_insert,
         has_function_privilege('aiws_rls_helper','app.fn_w3_tc_identity_audit_append(uuid,jsonb)','EXECUTE') AS helper_can_execute,
         has_function_privilege('aiws_app','app.fn_w3_tc_identity_audit_append(uuid,jsonb)','EXECUTE') AS app_can_execute,
         (SELECT rolcanlogin FROM pg_roles WHERE rolname='aiws_audit_writer') AS writer_can_login,
         (SELECT rolbypassrls FROM pg_roles WHERE rolname='aiws_audit_writer') AS writer_bypass_rls,
         (SELECT gp.prosecdef FROM pg_proc gp WHERE gp.oid='app.fn_guard_w3_tc_user_mapping()'::regprocedure) AS guard_security_definer,
         (SELECT pg_get_userbyid(gp.proowner) FROM pg_proc gp WHERE gp.oid='app.fn_guard_w3_tc_user_mapping()'::regprocedure) AS guard_owner
       FROM pg_class c
       CROSS JOIN pg_proc p
       WHERE c.oid='app.w3_tc_identity_audit'::regclass
         AND p.oid='app.fn_w3_tc_identity_audit_append(uuid,jsonb)'::regprocedure`
    );
    expect(metadata.rows[0]).toMatchObject({
      rls_enabled: true,
      rls_forced: true,
      append_security_definer: true,
      append_owner: "aiws_audit_writer",
      app_can_insert: false,
      writer_can_insert: true,
      helper_can_execute: true,
      app_can_execute: false,
      writer_can_login: false,
      writer_bypass_rls: false,
      guard_security_definer: true,
      guard_owner: "aiws_rls_helper"
    });
    const guardMetadata = await admin.query(
      `SELECT p.prosecdef AS trigger_security_definer,
              pg_get_userbyid(p.proowner) AS trigger_owner,
              p.proconfig AS trigger_config
         FROM pg_proc p
        WHERE p.oid='app.fn_guard_w3_tc_user_mapping()'::regprocedure`
    );
    expect(guardMetadata.rows[0]).toMatchObject({
      trigger_security_definer: true,
      trigger_owner: "aiws_rls_helper"
    });
    expect(guardMetadata.rows[0].trigger_config).toContain("search_path=app, pg_temp");
    expect(metadata.rows[0].append_config).toContain("search_path=app, pg_temp");

    // A missing append privilege must abort the mapping state change atomically.
    await admin.query("REVOKE INSERT ON app.w3_tc_identity_audit FROM aiws_audit_writer");
    const revokedPrivilege = await admin.query(
      "SELECT has_table_privilege('aiws_audit_writer','app.w3_tc_identity_audit','INSERT') AS writer_can_insert"
    );
    expect(revokedPrivilege.rows[0].writer_can_insert).toBe(false);
    const denied = await admin.connect();
    try {
      await denied.query("BEGIN");
      await denied.query("SET LOCAL ROLE aiws_migrator");
      const visibleMapping = await denied.query(
        "SELECT mapping_id FROM app.w3_tc_user_mappings WHERE mapping_id=$1",
        [mappingId]
      );
      expect(visibleMapping.rows).toHaveLength(1);
      await expect(denied.query(
        `UPDATE app.w3_tc_user_mappings
            SET mapping_state='revoked', mapping_generation=mapping_generation+1,
                evidence_ref='synthetic-evidence:audit-failure', approved_by='synthetic-owner',
                approval_ref='synthetic-approval:audit-failure', approved_at=now(), revoked_at=now()
          WHERE mapping_id=$1`,
        [mappingId]
      )).rejects.toMatchObject({ code: "42501" });
      await denied.query("ROLLBACK");
    } finally {
      await denied.query("ROLLBACK").catch(() => undefined);
      denied.release();
      await admin.query("GRANT INSERT ON app.w3_tc_identity_audit TO aiws_audit_writer");
    }
    const unchanged = await admin.query(
      "SELECT mapping_state,mapping_generation FROM app.w3_tc_user_mappings WHERE mapping_id=$1",
      [mappingId]
    );
    // node-postgres keeps PostgreSQL bigint/int8 values as strings by default.
    expect(unchanged.rows[0]).toEqual({ mapping_state: "approved", mapping_generation: "1" });
    expect((await admin.query(
      "SELECT count(*)::int AS count FROM app.w3_tc_identity_audit WHERE entity_id=$1",
      [mappingId]
    )).rows[0].count).toBe(0);

    // Revoke under the database migration owner role; the trigger executes as
    // aiws_rls_helper and appends exactly one immutable audit record.
    const migrator = await admin.connect();
    try {
      await migrator.query("BEGIN");
      await migrator.query("SET LOCAL ROLE aiws_migrator");
      await migrator.query(
        `UPDATE app.w3_tc_user_mappings
            SET mapping_state='revoked', mapping_generation=mapping_generation+1,
                evidence_ref='synthetic-evidence:migrator-revoke', approved_by='synthetic-owner',
                approval_ref='synthetic-approval:migrator-revoke', approved_at=now(), revoked_at=now()
          WHERE mapping_id=$1`,
        [mappingId]
      );
      await migrator.query("COMMIT");
    } finally {
      await migrator.query("ROLLBACK").catch(() => undefined);
      migrator.release();
    }
    const migratorAudit = await admin.query(
      "SELECT audit_id,action FROM app.w3_tc_identity_audit WHERE entity_id=$1",
      [mappingId]
    );
    expect(migratorAudit.rows).toHaveLength(1);
    expect(migratorAudit.rows[0].action).toBe("w3_tc_user_mapping.revoked");

    // Revoke a second mapping under the allowed database administrator role.
    const adminSource = "legacy-admin-revocation-" + randomUUID().slice(0, 8);
    const adminTarget = randomUUID();
    await admin.query(
      "INSERT INTO app.users (id,login,pass_hash,pass_salt,status) VALUES ($1,$2,'synthetic','synthetic','active')",
      [adminTarget, "w4-audit-admin-" + adminTarget.slice(0, 8)]
    );
    const second = await admin.query(
      `INSERT INTO app.w3_tc_user_mappings
         (source_user_id,target_user_id,mapping_state,mapping_generation,evidence_ref,approved_by,approval_ref,approved_at)
       VALUES ($1,$2,'approved',1,'synthetic-evidence:admin-insert','synthetic-owner','synthetic-approval:admin-insert',now())
       RETURNING mapping_id`,
      [adminSource, adminTarget]
    );
    const secondId = second.rows[0].mapping_id;
    await admin.query(
      `UPDATE app.w3_tc_user_mappings
          SET mapping_state='revoked', mapping_generation=mapping_generation+1,
              evidence_ref='synthetic-evidence:admin-revoke', approved_by='synthetic-owner',
              approval_ref='synthetic-approval:admin-revoke', approved_at=now(), revoked_at=now()
        WHERE mapping_id=$1`,
      [secondId]
    );
    expect((await admin.query(
      "SELECT count(*)::int AS count FROM app.w3_tc_identity_audit WHERE entity_id=$1 AND action='w3_tc_user_mapping.revoked'",
      [secondId]
    )).rows[0].count).toBe(1);

    // Neither the runtime role nor table owner can mutate or directly append.
    const appClient = await app.connect();
    try {
      await expect(appClient.query(
        `INSERT INTO app.w3_tc_identity_audit(actor_type,action,entity_type,entity_id,payload)
         VALUES ('system','forged','w3_tc_user_mapping',$1,'{}'::jsonb)`,
        [randomUUID()]
      )).rejects.toMatchObject({ code: "42501" });
      await expect(appClient.query(
        "SELECT app.fn_w3_tc_identity_audit_append($1,'{}'::jsonb)", [randomUUID()]
      )).rejects.toMatchObject({ code: "42501" });
      await expect(appClient.query("UPDATE app.w3_tc_identity_audit SET action='forged'"))
        .rejects.toMatchObject({ code: "42501" });
      await expect(appClient.query("DELETE FROM app.w3_tc_identity_audit"))
        .rejects.toMatchObject({ code: "42501" });
    } finally {
      appClient.release();
    }

    const auditId = migratorAudit.rows[0].audit_id;
    const owner = await admin.connect();
    try {
      await owner.query("BEGIN");
      await owner.query("SET LOCAL ROLE aiws_migrator");
      await expect(owner.query(
        `INSERT INTO app.w3_tc_identity_audit(actor_type,action,entity_type,entity_id,payload)
         VALUES ('system','forged','w3_tc_user_mapping',$1,'{}'::jsonb)`,
        [randomUUID()]
      )).rejects.toMatchObject({ code: "42501" });
      await owner.query("ROLLBACK");
      await owner.query("BEGIN");
      await owner.query("SET LOCAL ROLE aiws_migrator");
      const ownerVisibleAudit = await owner.query(
        "SELECT audit_id FROM app.w3_tc_identity_audit WHERE audit_id=$1",
        [auditId]
      );
      expect(ownerVisibleAudit.rows).toHaveLength(1);
      await expect(owner.query(
        "UPDATE app.w3_tc_identity_audit SET action='forged' WHERE audit_id=$1",
        [auditId]
      )).rejects.toMatchObject({ code: "55000" });
      await owner.query("ROLLBACK");
      await owner.query("BEGIN");
      await owner.query("SET LOCAL ROLE aiws_migrator");
      await expect(owner.query(
        "DELETE FROM app.w3_tc_identity_audit WHERE audit_id=$1",
        [auditId]
      )).rejects.toMatchObject({ code: "55000" });
      await owner.query("ROLLBACK");
    } finally {
      await owner.query("ROLLBACK").catch(() => undefined);
      owner.release();
    }
    await expect(admin.query(
      `INSERT INTO app.w3_tc_identity_audit(actor_type,action,entity_type,entity_id,payload)
       VALUES ('system','forged','w3_tc_user_mapping',$1,'{}'::jsonb)`,
      [randomUUID()]
    )).rejects.toMatchObject({ code: "42501" });
    await expect(admin.query(
      "UPDATE app.w3_tc_identity_audit SET action='forged' WHERE audit_id=$1",
      [auditId]
    )).rejects.toMatchObject({ code: "55000" });
    await expect(admin.query(
      "DELETE FROM app.w3_tc_identity_audit WHERE audit_id=$1",
      [auditId]
    )).rejects.toMatchObject({ code: "55000" });
  });

  it("revoking the W-3/TC Workspace crosswalk blocks user resolution and active worker transactions", async () => {
    await admin.query(
      `UPDATE app.w3_tc_workspace_mappings
          SET mapping_state='revoked', mapping_generation=mapping_generation+1,
              evidence_ref='synthetic-evidence:revocation', approved_by='synthetic-owner',
              approval_ref='synthetic-approval:revocation', approved_at=now(), revoked_at=now()
        WHERE source_tenant_id=$1 AND source_workspace_id=$2 AND mapping_state='approved'`,
      [sourceTenantId, sourceWorkspaceId]
    );
    const resolved = await app.query(
      "SELECT * FROM app.fn_w3_tc_identity_resolve($1,$2,1,$3,'tenant_admin','admin')",
      [sourceTenantId, sourceWorkspaceId, sourceUserId]
    );
    expect(resolved.rows).toHaveLength(0);
    await expect(resolveTransactionContextFromApprovedMapping(app, w3Context!))
      .rejects.toThrow(/no owner-approved active TC user\/Tenant\/Workspace mapping/);
    const client = await app.connect();
    try {
      await client.query("BEGIN");
      const assertion = issueTacAssertion(
        { actorId: workerActorId, tenantId, workspaceId, scope: "workspace" }, WORKER_KEY_ID
      );
      await client.query("SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
        [assertion.keyId, assertion.nonce, assertion.until, assertion.actorId,
         assertion.tenantId, assertion.workspaceId, assertion.scope, assertion.signature]);
      await expect(client.query("SELECT app.fn_worker_assert_active($1,$2,$3)",
        [workerActorId, tenantId, workspaceId])).rejects.toThrow(/W-3 identity mapping is not approved/);
      await client.query("ROLLBACK");
    } finally {
      await releaseTacClient(client);
    }
  });

});