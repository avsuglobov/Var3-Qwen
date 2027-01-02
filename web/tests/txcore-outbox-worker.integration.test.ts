import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool, type PoolClient } from "pg";
import { randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertPgSafeHarness } from "@/lib/server/storage/pg-safe-harness";
import { loadTacKeyring } from "@/lib/server/tac/keys";
import { issueTacAssertion, type VerifiedTacContext } from "@/lib/server/tac/issuer";
import { releaseTacClient } from "@/lib/server/tac/pool-hygiene";
import { createContactWithOutbox } from "@/lib/server/tx/commands/create-contact";
import { executeCommand } from "@/lib/server/tx/tm";
import { deliverOutboxBatch, runOutboxWorkerLoop } from "@/lib/server/workers/outbox-worker";

const adminUrl = process.env.TXCORE_TEST_ADMIN_URL;
const enabled = Boolean(adminUrl && process.env.TXCORE_OUTBOX_EXTENSION_REQUIRED === "1");
if (process.env.TXCORE_OUTBOX_EXTENSION_REQUIRED === "1" && !adminUrl) {
  throw new Error("TXCORE_OUTBOX_EXTENSION_REQUIRED=1 but TXCORE_TEST_ADMIN_URL is missing");
}

describe.skipIf(!enabled)("TC durable outbox worker extension PostgreSQL integration", () => {
  const KEY_ID = "tac-202701-test-7";
  let admin: Pool;
  let app: Pool;
  let provisioner: Pool;
  let provisionerRole = "";
  let provisionerDsn = "";
  let appDsn = "";
  let keyDir = "";
  let secret = Buffer.alloc(0);
  const tenantId = randomUUID();
  const foreignTenantId = randomUUID();
  const producerActorId = randomUUID();
  const serviceActorId = randomUUID();
  const foreignServiceActorId = randomUUID();
  const foreignActorId = randomUUID();
  const existingMemberActorId = randomUUID();
  const workspaceId = randomUUID();

  const producerContext: VerifiedTacContext = {
    actorId: producerActorId, tenantId, workspaceId, scope: "workspace"
  };
  const workerContext: VerifiedTacContext = {
    actorId: serviceActorId, tenantId, workspaceId: null, scope: "tenant"
  };
  const foreignWorkerContext: VerifiedTacContext = {
    actorId: foreignServiceActorId, tenantId: foreignTenantId, workspaceId: null, scope: "tenant"
  };

  async function establish(client: PoolClient, context: VerifiedTacContext) {
    const assertion = issueTacAssertion(context, KEY_ID);
    await client.query(
      "SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
      [assertion.keyId, assertion.nonce, assertion.until, assertion.actorId,
       assertion.tenantId, assertion.workspaceId, assertion.scope, assertion.signature]
    );
  }

  async function insertOutbox(eventType: string, maxAttempts = 20): Promise<string> {
    const id = randomUUID();
    await admin.query(
      `INSERT INTO app.transactional_outbox
         (id,tenant_id,event_type,payload,max_attempts)
       VALUES ($1,$2,$3,$4::jsonb,$5)`,
      [id, tenantId, eventType, JSON.stringify({ eventId: id, test: true }), maxAttempts]
    );
    return id;
  }

  beforeAll(async () => {
    admin = new Pool({ connectionString: adminUrl, max: 5 });
    await assertPgSafeHarness(admin, adminUrl!, "txcore-postgres", "cluster-admin");
    await admin.query(`CREATE TABLE public.txcore_outbox_receiver_dedup_test (
      event_id uuid PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()
    )`);

    const extension = await admin.query(
      "SELECT to_regclass('app.outbox_service_actors') AS actors, to_regclass('txcore_extension.schema_migrations') AS journal"
    );
    expect(extension.rows[0]).toEqual({
      actors: "app.outbox_service_actors",
      journal: "txcore_extension.schema_migrations"
    });

    // Re-running the extension bootstrap must preserve the helper's narrow
    // journal grants; otherwise the SECURITY DEFINER readiness function breaks.
    execFileSync("python", ["../infra/txcore/extensions/outbox_worker/migrate.py", "--dsn", adminUrl!], {
      stdio: "pipe"
    });
    const journalGrants = await admin.query(`
      SELECT has_schema_privilege('aiws_rls_helper', 'txcore_extension', 'USAGE') AS schema_usage,
             has_table_privilege('aiws_rls_helper', 'txcore_extension.schema_migrations', 'SELECT') AS journal_select
    `);
    expect(journalGrants.rows[0]).toEqual({ schema_usage: true, journal_select: true });

    await admin.query("ALTER ROLE app_login WITH PASSWORD 'txcore-outbox-test-app-login'");
    const databaseName = new URL(adminUrl!).pathname.slice(1).replace(/"/g, '""');
    await admin.query(`GRANT CONNECT ON DATABASE "${databaseName}" TO app_login`);
    const appUrl = new URL(adminUrl!);
    appUrl.username = "app_login";
    appUrl.password = "txcore-outbox-test-app-login";
    appDsn = appUrl.toString();
    app = new Pool({ connectionString: appDsn, max: 8 });
    await admin.query("GRANT INSERT ON public.txcore_outbox_receiver_dedup_test TO app_login");

    provisionerRole = "ox_admin_" + randomUUID().replace(/-/g, "").slice(0, 12);
    const provisionerPassword = randomBytes(24).toString("hex");
    await admin.query(
      `CREATE ROLE "${provisionerRole}" LOGIN PASSWORD '${provisionerPassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`
    );
    await admin.query(`GRANT aiws_service_actor_admin TO "${provisionerRole}"`);
    await admin.query(`GRANT aiws_outbox_replay_admin TO "${provisionerRole}"`);
    await admin.query(`GRANT CONNECT ON DATABASE "${databaseName}" TO "${provisionerRole}"`);
    const provisionerUrl = new URL(adminUrl!);
    provisionerUrl.username = provisionerRole;
    provisionerUrl.password = provisionerPassword;
    provisionerDsn = provisionerUrl.toString();
    provisioner = new Pool({ connectionString: provisionerDsn, max: 2 });

    secret = randomBytes(32);
    keyDir = mkdtempSync(join(tmpdir(), "txcore-outbox-tac-"));
    writeFileSync(join(keyDir, "keyring.json"), JSON.stringify([{
      key_id: KEY_ID, max_ttl_seconds: 120, secret: secret.toString("hex")
    }]), { mode: 0o600 });
    loadTacKeyring(join(keyDir, "keyring.json"), "test");
    await admin.query(
      "INSERT INTO app.actor_context_keys (key_id,secret,max_ttl_seconds,enabled) VALUES ($1,$2,120,true)",
      [KEY_ID, secret]
    );

    await admin.query(
      `INSERT INTO app.users (id,login,pass_hash,pass_salt,status)
       VALUES ($1,'outbox-producer','synthetic','synthetic','active'),
              ($2,'outbox-service','synthetic','synthetic','active'),
              ($3,'outbox-foreign','synthetic','synthetic','active'),
              ($4,'outbox-existing-member','synthetic','synthetic','active'),
              ($5,'outbox-foreign-service','synthetic','synthetic','active')`,
      [producerActorId, serviceActorId, foreignActorId, existingMemberActorId, foreignServiceActorId]
    );
    await admin.query(
      `INSERT INTO app.tenants (id,slug,name,status)
       VALUES ($1,$2,'Outbox Tenant A','active'),($3,$4,'Outbox Tenant B','active')`,
      [tenantId, "ox-a-"+tenantId.slice(0,8), foreignTenantId, "ox-b-"+foreignTenantId.slice(0,8)]
    );
    await admin.query(
      "INSERT INTO app.tenant_control (tenant_id,status,generation) VALUES ($1,'active',1),($2,'active',1)",
      [tenantId, foreignTenantId]
    );
    await admin.query(
      "INSERT INTO app.tenant_memberships (tenant_id,user_id,role,status) VALUES ($1,$2,'tenant_admin','active'),($3,$4,'tenant_admin','active')",
      [tenantId, producerActorId, foreignTenantId, foreignActorId]
    );
    await admin.query(
      "INSERT INTO app.workspaces (id,tenant_id,name,slug,status) VALUES ($1,$2,'Outbox Workspace','ox-ws','active')",
      [workspaceId, tenantId]
    );
    await admin.query(
      "INSERT INTO app.workspace_control (workspace_id,tenant_id,status,generation) VALUES ($1,$2,'active',1)",
      [workspaceId, tenantId]
    );
    await admin.query(
      "INSERT INTO app.workspace_memberships (workspace_id,tenant_id,user_id,role,status) VALUES ($1,$2,$3,'admin','active')",
      [workspaceId, tenantId, producerActorId]
    );
    await admin.query(
      "INSERT INTO app.outbox_service_actors (tenant_id,actor_id,created_by) VALUES ($1,$2,'disposable-pg-harness'),($3,$4,'disposable-pg-harness')",
      [tenantId, serviceActorId, foreignTenantId, foreignServiceActorId]
    );
    await admin.query(
      "INSERT INTO app.tenant_memberships (tenant_id,user_id,role,status) VALUES ($1,$2,'viewer','active')",
      [foreignTenantId, existingMemberActorId]
    );
    await expect(admin.query(
      "INSERT INTO app.outbox_service_actors (tenant_id,actor_id,created_by) VALUES ($1,$2,'negative-test')",
      [foreignTenantId, existingMemberActorId]
    )).rejects.toMatchObject({ code: "23514" });
    const registrationAudit = await admin.query(
      "SELECT count(*)::int AS count FROM app.audit_events WHERE entity_type='outbox_service_actor' AND entity_id=$1 AND action='outbox_service_actor.registered'",
      [serviceActorId]
    );
    expect(registrationAudit.rows[0].count).toBe(1);
  }, 30000);

  afterAll(async () => {
    await app?.end();
    await provisioner?.end();
    if (provisionerRole) {
      const database = await admin?.query("SELECT current_database() AS name").catch(() => null);
      if (database?.rows[0]?.name) {
        await admin?.query(`REVOKE CONNECT ON DATABASE ${JSON.stringify(database.rows[0].name)} FROM ${JSON.stringify(provisionerRole)}`).catch(() => undefined);
      }
      await admin?.query(`REVOKE aiws_service_actor_admin FROM ${JSON.stringify(provisionerRole)}`).catch(() => undefined);
      await admin?.query(`DROP ROLE IF EXISTS ${JSON.stringify(provisionerRole)}`).catch(() => undefined);
    }
    await admin?.query("DROP TABLE IF EXISTS public.txcore_outbox_receiver_dedup_test");
    // Registry rows are retained by design; this is a disposable database.
    await admin?.end();
    secret.fill(0);
    if (keyDir) rmSync(keyDir, { recursive: true, force: true });
  });


  it("uses the OX-0004 exact journal manifest and fails closed on actor/Tenant mismatch", async () => {
    const client = await app.connect();
    const manifest = {
      "OX-0001": "9ba51ac28c1e33f62a1dcabee8b30c6196efc36d67a32655306a98ccb069b3f3",
      "OX-0002": "4202a86b7af5dd10a037f5354e0f6abb1570cbd6653cfc8a0d2f61be160d316e",
      "OX-0003": "010cdd2d8cf859303227aec019ed917253179961f8112faea484585dbbb6d4a0",
      "OX-0004": "a73547188472c36459dc52abe2064dbb81a0aa033733353b8a08f441e417dcfc"
    };
    try {
      await client.query("BEGIN");
      await establish(client, workerContext);
      const actorType = await client.query("SELECT app.fn_session_actor_type() AS actor_type");
      expect(actorType.rows[0].actor_type).toBe("user");
      await client.query("SAVEPOINT outbox_actor_is_not_workspace_worker");
      await expect(client.query("SELECT app.fn_worker_assert_active($1,$2,NULL)", [serviceActorId, tenantId]))
        .rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK TO SAVEPOINT outbox_actor_is_not_workspace_worker");
      const ready = await client.query(
        "SELECT app.fn_outbox_worker_readiness($1,$2,$3::jsonb) AS ready",
        [tenantId, serviceActorId, JSON.stringify(manifest)]
      );
      expect(ready.rows[0].ready).toBe(true);
      const wrongActor = await client.query(
        "SELECT app.fn_outbox_worker_readiness($1,$2,$3::jsonb) AS ready",
        [tenantId, producerActorId, JSON.stringify(manifest)]
      );
      expect(wrongActor.rows[0].ready).toBe(false);
      const driftedManifest = { ...manifest, "OX-0002": "0".repeat(64) };
      const drifted = await client.query(
        "SELECT app.fn_outbox_worker_readiness($1,$2,$3::jsonb) AS ready",
        [tenantId, serviceActorId, JSON.stringify(driftedManifest)]
      );
      expect(drifted.rows[0].ready).toBe(false);
      await client.query("SAVEPOINT journal_read_denied");
      await expect(client.query("SELECT * FROM txcore_extension.schema_migrations"))
        .rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK TO SAVEPOINT journal_read_denied");
      await client.query("SAVEPOINT registry_read_denied");
      await expect(client.query("SELECT * FROM app.outbox_service_actors"))
        .rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK TO SAVEPOINT registry_read_denied");
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await releaseTacClient(client);
    }
  });

  it("provisions and revokes through the narrow admin API without granting direct registry DML", async () => {
    const actorId = randomUUID();
    await admin.query(
      "INSERT INTO app.users (id,login,pass_hash,pass_salt,status) VALUES ($1,$2,'synthetic','synthetic','active')",
      [actorId, "ox-admin-"+actorId.slice(0,8)]
    );

    await expect(provisioner.query("SELECT * FROM app.outbox_service_actors"))
      .rejects.toMatchObject({ code: "42501" });
    await expect(provisioner.query(
      "INSERT INTO app.outbox_service_actors (tenant_id,actor_id,created_by) VALUES ($1,$2,'direct-write')",
      [tenantId, actorId]
    )).rejects.toMatchObject({ code: "42501" });
    await expect(app.query(
      "SELECT app.fn_register_outbox_service_actor($1,$2,'app-role')",
      [tenantId, actorId]
    )).rejects.toMatchObject({ code: "42501" });

    const client = await provisioner.connect();
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL ROLE aiws_service_actor_admin");
      const registered = await client.query(
        "SELECT app.fn_register_outbox_service_actor($1,$2,'ci-provisioner') AS changed",
        [tenantId, actorId]
      );
      expect(registered.rows[0].changed).toBe(true);
      await client.query("COMMIT");

      await client.query("BEGIN");
      await client.query("SET LOCAL ROLE aiws_service_actor_admin");
      const replay = await client.query(
        "SELECT app.fn_register_outbox_service_actor($1,$2,'ci-replay') AS changed",
        [tenantId, actorId]
      );
      expect(replay.rows[0].changed).toBe(false);
      await client.query("SAVEPOINT cross_tenant_reassignment");
      await expect(client.query(
        "SELECT app.fn_register_outbox_service_actor($1,$2,'wrong-tenant')",
        [foreignTenantId, actorId]
      )).rejects.toMatchObject({ code: "23505" });
      await client.query("ROLLBACK TO SAVEPOINT cross_tenant_reassignment");
      await client.query("COMMIT");

      await client.query("BEGIN");
      await client.query("SET LOCAL ROLE aiws_service_actor_admin");
      const revoked = await client.query(
        "SELECT app.fn_revoke_outbox_service_actor($1,$2,'ci-revocation') AS changed",
        [tenantId, actorId]
      );
      expect(revoked.rows[0].changed).toBe(true);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }

    const state = await admin.query(
      "SELECT status,revoked_by FROM app.outbox_service_actors WHERE tenant_id=$1 AND actor_id=$2",
      [tenantId, actorId]
    );
    expect(state.rows[0]).toEqual({ status: "revoked", revoked_by: provisionerRole + ":ci-revocation" });
    const audit = await admin.query(
      "SELECT action FROM app.audit_events WHERE entity_type='outbox_service_actor' AND entity_id=$1 ORDER BY occurred_at",
      [actorId]
    );
    expect(audit.rows.map((row) => row.action)).toEqual([
      "outbox_service_actor.registered", "outbox_service_actor.revoked"
    ]);
  });


  it("runs the standalone service actor admin CLI with a dedicated provisioner principal", async () => {
    const actorId = randomUUID();
    await admin.query(
      "INSERT INTO app.users (id,login,pass_hash,pass_salt,status) VALUES ($1,$2,'synthetic','synthetic','active')",
      [actorId, "ox-cli-"+actorId.slice(0,8)]
    );
    const cliPath = "../infra/txcore/extensions/outbox_worker/service_actor_admin.py";
    const registerOutput = execFileSync("python", [
      cliPath, "register", "--tenant", tenantId, "--actor", actorId, "--created-by", "ci-cli-provisioner"
    ], {
      cwd: process.cwd(),
      encoding: "utf8",
      env: { ...process.env, TXCORE_SERVICE_ACTOR_ADMIN_URL: provisionerDsn }
    });
    expect(registerOutput).toContain("registered service actor");
    const revokeOutput = execFileSync("python", [
      cliPath, "revoke", "--tenant", tenantId, "--actor", actorId, "--revoked-by", "ci-cli-revocation"
    ], {
      cwd: process.cwd(),
      encoding: "utf8",
      env: { ...process.env, TXCORE_SERVICE_ACTOR_ADMIN_URL: provisionerDsn }
    });
    expect(revokeOutput).toContain("revoked service actor");
    const state = await admin.query(
      "SELECT status,revoked_by FROM app.outbox_service_actors WHERE tenant_id=$1 AND actor_id=$2",
      [tenantId, actorId]
    );
    expect(state.rows[0]).toEqual({ status: "revoked", revoked_by: provisionerRole + ":ci-cli-revocation" });
  });

  it("uses the service registry for outbox-only tenant visibility and blocks memberships", async () => {
    const own = await insertOutbox("test.own");
    const foreign = randomUUID();
    await admin.query(
      "INSERT INTO app.transactional_outbox (id,tenant_id,event_type,payload) VALUES ($1,$2,'test.foreign',$3::jsonb)",
      [foreign, foreignTenantId, JSON.stringify({ foreign: true })]
    );
    const client = await app.connect();
    try {
      await client.query("BEGIN");
      await establish(client, workerContext);
      const visible = await client.query("SELECT id FROM app.transactional_outbox ORDER BY id");
      expect(visible.rows.map((row) => row.id)).toEqual([own]);
      expect((await client.query("SELECT user_id FROM app.tenant_memberships")).rowCount).toBe(0);
      expect((await client.query("SELECT id FROM app.contacts")).rowCount).toBe(0);
      expect((await client.query("SELECT id FROM app.audit_events")).rowCount).toBe(0);
      expect((await client.query("SELECT id FROM app.users")).rows.map((row) => row.id)).toEqual([serviceActorId]);
      await client.query("SAVEPOINT registry_read_denied");
      await expect(client.query("SELECT * FROM app.outbox_service_actors")).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK TO SAVEPOINT registry_read_denied");
      await client.query("SAVEPOINT outbox_payload_write_denied");
      await expect(client.query(
        "UPDATE app.transactional_outbox SET payload='{}'::jsonb WHERE id=$1", [own]
      )).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK TO SAVEPOINT outbox_payload_write_denied");
      await client.query("SAVEPOINT direct_state_write_denied");
      await expect(client.query(
        "UPDATE app.transactional_outbox SET status='delivered' WHERE id=$1", [own]
      )).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK TO SAVEPOINT direct_state_write_denied");
      await client.query("SAVEPOINT cross_tenant_claim_denied");
      await expect(client.query(
        "SELECT * FROM app.fn_outbox_claim($1,$2,1,30)", [foreignTenantId, "wrong-tenant-worker"]
      )).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK TO SAVEPOINT cross_tenant_claim_denied");
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await releaseTacClient(client);
    }

    await expect(admin.query(
      "INSERT INTO app.tenant_memberships (tenant_id,user_id,role,status) VALUES ($1,$2,'viewer','active')",
      [tenantId, serviceActorId]
    )).rejects.toMatchObject({ code: "42501" });
    await expect(admin.query(
      "INSERT INTO app.workspace_memberships (workspace_id,tenant_id,user_id,role,status) VALUES ($1,$2,$3,'viewer','active')",
      [workspaceId, tenantId, serviceActorId]
    )).rejects.toMatchObject({ code: "42501" });

    const producer = await app.connect();
    try {
      await producer.query("BEGIN");
      await establish(producer, producerContext);
      expect((await producer.query("SELECT id FROM app.transactional_outbox")).rowCount).toBe(0);
      await producer.query("SAVEPOINT service_claim_denied");
      await expect(producer.query(
        "SELECT * FROM app.fn_outbox_claim($1,$2,1,30)", [tenantId, "not-a-service-actor"]
      )).rejects.toMatchObject({ code: "42501" });
      await producer.query("ROLLBACK TO SAVEPOINT service_claim_denied");
      await producer.query("COMMIT");
    } catch (error) {
      await producer.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await releaseTacClient(producer);
    }

    await admin.query("DELETE FROM app.transactional_outbox WHERE id=$1", [foreign]);
    await deliverOutboxBatch({
      pool: app, context: workerContext, keyId: KEY_ID, workerId: "worker-cleanup",
      deliver: async () => undefined
    });
  });

  it("disables a service user immediately even while its backend TAC session remains established", async () => {
    const eventId = randomUUID();
    await admin.query(
      "INSERT INTO app.transactional_outbox (id,tenant_id,event_type,payload) VALUES ($1,$2,'test.foreign-service',$3::jsonb)",
      [eventId, foreignTenantId, JSON.stringify({ eventId })]
    );
    const client = await app.connect();
    let token = "";
    try {
      await client.query("BEGIN");
      await establish(client, foreignWorkerContext);
      expect((await client.query("SELECT id FROM app.transactional_outbox WHERE id=$1", [eventId])).rows.map((row) => row.id)).toEqual([eventId]);
      const claimed = await client.query(
        "SELECT * FROM app.fn_outbox_claim($1,$2,1,30)",
        [foreignTenantId, "foreign-worker-to-be-disabled"]
      );
      expect(claimed.rowCount).toBe(1);
      token = claimed.rows[0].claim_token;
      // Commit the claim before observing it through the independent admin
      // connection; otherwise MVCC correctly exposes the prior pending row.
      await client.query("COMMIT");
      const claimedState = await admin.query(
        "SELECT status,claim_token FROM app.transactional_outbox WHERE id=$1",[eventId]
      );
      expect(claimedState.rows[0]).toMatchObject({ status: "delivering", claim_token: token });
      const disabled = await admin.query(
        "UPDATE app.users SET status='disabled' WHERE id=$1 RETURNING status",[foreignServiceActorId]
      );
      expect(disabled.rows[0].status).toBe("disabled");
      const revoked = await admin.query(
        "SELECT status,revoked_by FROM app.outbox_service_actors WHERE tenant_id=$1 AND actor_id=$2",
        [foreignTenantId, foreignServiceActorId]
      );
      expect(revoked.rows[0]).toEqual({ status: "revoked", revoked_by: "user_disabled" });
      const fenced = await admin.query(
        "SELECT status,claim_token,last_error FROM app.transactional_outbox WHERE id=$1",
        [eventId]
      );
      expect(fenced.rows[0]).toMatchObject({
        status: "failed", claim_token: null, last_error: "service_actor_revoked"
      });
      const registry = await admin.query(
        "SELECT status,revoked_by FROM app.outbox_service_actors WHERE tenant_id=$1 AND actor_id=$2",
        [foreignTenantId, foreignServiceActorId]
      );
      expect(registry.rows[0]).toEqual({ status: "revoked", revoked_by: "user_disabled" });
      const actorAudit = await admin.query(
        "SELECT action FROM app.audit_events WHERE entity_type='outbox_service_actor' AND entity_id=$1 ORDER BY occurred_at",
        [foreignServiceActorId]
      );
      expect(actorAudit.rows.map((row) => row.action).sort()).toEqual([
        "outbox_service_actor.registered", "outbox_service_actor.revoked"
      ]);
      await client.query("BEGIN");
      // Reuse the already-established backend TAC: the DB predicate must
      // observe user disable without requiring a new assertion.
      expect((await client.query("SELECT id FROM app.transactional_outbox WHERE id=$1", [eventId])).rowCount).toBe(0);
      const authorized = await client.query(
        "SELECT app.fn_outbox_authorize_delivery($1,$2,$3) AS authorized",
        [foreignTenantId, eventId, token]
      );
      expect(authorized.rows[0].authorized).toBe(false);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await releaseTacClient(client);
    }
  });

  it("commits the first producer's domain row, audit and stable outbox UUID in one TX-2 and replays once", async () => {
    const key = "outbox-contact-" + randomUUID();
    const input = { name: "Outbox atomic contact", email: "outbox-"+randomUUID()+"@example.test" };
    const first = await createContactWithOutbox(app, producerContext, KEY_ID, key, input);
    expect(first.kind).toBe("committed");
    if (first.kind !== "committed") throw new Error("Expected committed contact operation");
    const replay = await createContactWithOutbox(app, producerContext, KEY_ID, key, input);
    expect(replay.kind).toBe("replay");
    if (replay.kind !== "replay") throw new Error("Expected replay receipt");
    expect(replay.result.contactId).toBe(first.result.contactId);

    const rows = await admin.query(
      `SELECT c.id AS contact_id,o.id AS event_id,o.payload->>'eventId' AS payload_event_id,
              o.created_in_operation,a.action
         FROM app.contacts c
         JOIN app.transactional_outbox o ON o.payload->>'contactId'=c.id::text
         JOIN app.audit_events a ON a.entity_id=c.id
        WHERE c.id=$1`,
      [first.result.contactId]
    );
    expect(rows.rowCount).toBe(1);
    expect(rows.rows[0].event_id).toBe(rows.rows[0].payload_event_id);
    expect(rows.rows[0].action).toBe("contact.created");
    expect(rows.rows[0].created_in_operation).not.toBeNull();
    const receipt = await admin.query(
      `SELECT o.status, count(r.operation_id)::int AS receipts
         FROM app.operations o
         LEFT JOIN app.operation_receipts r ON r.operation_id=o.operation_id
        WHERE o.operation_id=$1
        GROUP BY o.status`,
      [rows.rows[0].created_in_operation]
    );
    expect(receipt.rows[0]).toEqual({ status: "committed", receipts: 1 });
    const delivered = await deliverOutboxBatch({
      pool: app, context: workerContext, keyId: KEY_ID, workerId: "worker-contact-event",
      deliver: async (event) => {
        expect(event.idempotencyKey).toBe(event.id);
        expect(event.eventType).toBe("contact.created");
      }
    });
    expect(delivered.delivered).toBe(1);
  });

  it("rolls back contact, audit and outbox together when TX-2 aborts", async () => {
    const key = "outbox-rollback-" + randomUUID();
    const contactId = randomUUID();
    await expect(executeCommand(app, {
      namespace: "crm.contacts.create.rollback",
      context: producerContext,
      keyId: KEY_ID,
      idempotencyKey: key,
      payload: { contactId, email: "rollback-"+randomUUID()+"@example.test" },
      execute: async (tx) => {
        await tx.client.query(
          "INSERT INTO app.contacts (id,tenant_id,workspace_id,name,email) VALUES ($1,$2,$3,'rollback contact',$4)",
          [contactId, tenantId, workspaceId, "rollback-"+randomUUID()+"@example.test"]
        );
        await tx.audit({ action: "contact.created", entityType: "contact", entityId: contactId });
        await tx.outbox({
          id: randomUUID(),
          eventType: "contact.created",
          payload: { contactId }
        });
        throw new Error("synthetic TX-2 failure");
      }
    })).rejects.toThrow("Transaction execution failed");

    const counts = await admin.query(
      `SELECT
        (SELECT count(*)::int FROM app.contacts WHERE id=$1) AS contacts,
        (SELECT count(*)::int FROM app.transactional_outbox WHERE payload->>'contactId'=$1::text) AS outbox,
        (SELECT count(*)::int FROM app.audit_events WHERE entity_id=$1) AS audits,
        (SELECT status FROM app.operations WHERE idempotency_key=$2) AS operation_status`,
      [contactId, key]
    );
    expect(counts.rows[0]).toEqual({
      contacts: 0, outbox: 0, audits: 0, operation_status: "registered"
    });
  });

  it("claims concurrently with SKIP LOCKED and gives distinct live claim tokens", async () => {
    await insertOutbox("test.concurrent.a");
    await insertOutbox("test.concurrent.b");
    const a = await app.connect();
    const b = await app.connect();
    try {
      await a.query("BEGIN");
      await establish(a, workerContext);
      const first = await a.query(
        "SELECT * FROM app.fn_outbox_claim($1,$2,1,30)",
        [tenantId, "worker-concurrent-a"]
      );
      expect(first.rowCount).toBe(1);

      // Keep transaction A open so its row lock remains held while B claims.
      await b.query("BEGIN");
      await establish(b, workerContext);
      const second = await b.query(
        "SELECT * FROM app.fn_outbox_claim($1,$2,1,30)",
        [tenantId, "worker-concurrent-b"]
      );
      expect(second.rowCount).toBe(1);
      expect(second.rows[0].id).not.toBe(first.rows[0].id);
      expect(second.rows[0].claim_token).not.toBe(first.rows[0].claim_token);

      const ackA = await a.query(
        "SELECT app.fn_outbox_ack($1,$2,$3) AS acked",
        [tenantId, first.rows[0].id, first.rows[0].claim_token]
      );
      const ackB = await b.query(
        "SELECT app.fn_outbox_ack($1,$2,$3) AS acked",
        [tenantId, second.rows[0].id, second.rows[0].claim_token]
      );
      expect(ackA.rows[0].acked).toBe(true);
      expect(ackB.rows[0].acked).toBe(true);
      await a.query("COMMIT");
      await b.query("COMMIT");
    } catch (error) {
      await a.query("ROLLBACK").catch(() => undefined);
      await b.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await releaseTacClient(a);
      await releaseTacClient(b);
    }
  });

  it("fences stale ACK after lease expiry and receiver dedupes replay by event UUID", async () => {
    const eventId = await insertOutbox("test.stale-ack");
    let sideEffectCount = 0;
    let entered!: () => void;
    let finish!: () => void;
    const started = new Promise<void>((resolve) => { entered = resolve; });
    const wait = new Promise<void>((resolve) => { finish = resolve; });
    const first = deliverOutboxBatch({
      pool: app, context: workerContext, keyId: KEY_ID, workerId: "worker-old",
      limit: 1, leaseSeconds: 5,
      deliver: async (event) => {
        const applied = await admin.query(
          "INSERT INTO public.txcore_outbox_receiver_dedup_test (event_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING event_id",
          [event.idempotencyKey]
        );
        if (applied.rowCount === 1) {
          sideEffectCount += 1;
          entered();
          await wait; // crash window: durable receiver effect committed, ACK not sent
        }
      }
    });
    await started;
    await admin.query("UPDATE app.transactional_outbox SET lease_until=now()-interval '1 second' WHERE id=$1", [eventId]);
    const expiredLeaseClient = await app.connect();
    try {
      await expiredLeaseClient.query("BEGIN");
      await establish(expiredLeaseClient, workerContext);
      const live = await expiredLeaseClient.query(
        "SELECT app.fn_outbox_authorize_delivery($1,$2,(SELECT claim_token FROM app.transactional_outbox WHERE id=$2)) AS authorized",
        [tenantId, eventId]
      );
      expect(live.rows[0].authorized).toBe(false);
      await expiredLeaseClient.query("COMMIT");
    } finally {
      await releaseTacClient(expiredLeaseClient);
    }
    const second = await deliverOutboxBatch({
      pool: app, context: workerContext, keyId: KEY_ID, workerId: "worker-new",
      limit: 1,
      deliver: async (event) => {
        const applied = await admin.query(
          "INSERT INTO public.txcore_outbox_receiver_dedup_test (event_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING event_id",
          [event.idempotencyKey]
        );
        if (applied.rowCount === 1) sideEffectCount += 1;
      }
    });
    finish();
    const old = await first;
    expect(second.delivered).toBe(1);
    expect(old.stale).toBe(1);
    const receiverReceipt = await admin.query(
      "SELECT count(*)::int AS count FROM public.txcore_outbox_receiver_dedup_test WHERE event_id=$1",
      [eventId]
    );
    expect(receiverReceipt.rows[0].count).toBe(1);
    expect(sideEffectCount).toBe(1);
  });

  it("applies bounded retry and durable dead-letter after max_attempts", async () => {
    const eventId = await insertOutbox("test.retry-dead", 2);
    const first = await deliverOutboxBatch({
      pool: app, context: workerContext, keyId: KEY_ID, workerId: "worker-retry-1",
      limit: 1, deliver: async () => { throw new Error("synthetic delivery failure"); }
    });
    expect(first.failed).toBe(1);
    const backoff = await admin.query(
      "SELECT extract(epoch FROM next_attempt_at-now())::int AS seconds FROM app.transactional_outbox WHERE id=$1",
      [eventId]
    );
    expect(backoff.rows[0].seconds).toBeGreaterThanOrEqual(25);
    expect(backoff.rows[0].seconds).toBeLessThanOrEqual(35);
    await admin.query("UPDATE app.transactional_outbox SET next_attempt_at=now()-interval '1 second' WHERE id=$1", [eventId]);
    const second = await deliverOutboxBatch({
      pool: app, context: workerContext, keyId: KEY_ID, workerId: "worker-retry-2",
      limit: 1, deliver: async () => { throw new Error("synthetic final failure"); }
    });
    expect(second.dead).toBe(1);
    const state = await admin.query(
      "SELECT status,attempts,last_error,claim_token,lease_until FROM app.transactional_outbox WHERE id=$1",
      [eventId]
    );
    expect(state.rows[0]).toMatchObject({
      status: "dead", attempts: 2, last_error: "Error", claim_token: null, lease_until: null
    });
  });

  it("tenant-control deactivation fences claims and reactivation permits safe reclaim", async () => {
    const eventId = await insertOutbox("test.tenant-control-fence");
    const client = await app.connect();
    try {
      await client.query("BEGIN");
      await establish(client, workerContext);
      const claimed = await client.query(
        "SELECT * FROM app.fn_outbox_claim($1,$2,1,30)",
        [tenantId, "worker-before-control-fence"]
      );
      expect(claimed.rowCount).toBe(1);
      expect(claimed.rows[0].id).toBe(eventId);
      await client.query("COMMIT");

      await admin.query(
        "UPDATE app.tenant_control SET status='quarantined' WHERE tenant_id=$1",
        [tenantId]
      );
      const fenced = await admin.query(
        "SELECT status,claim_token,last_error FROM app.transactional_outbox WHERE id=$1",
        [eventId]
      );
      expect(fenced.rows[0]).toMatchObject({
        status: "failed", claim_token: null, last_error: "tenant_control_inactive"
      });

      await client.query("BEGIN");
      expect((await client.query("SELECT id FROM app.transactional_outbox WHERE id=$1", [eventId])).rowCount).toBe(0);
      await client.query("COMMIT");
      await admin.query(
        "UPDATE app.tenant_control SET status='active' WHERE tenant_id=$1",
        [tenantId]
      );
      const resumed = await deliverOutboxBatch({
        pool: app, context: workerContext, keyId: KEY_ID, workerId: "worker-after-control-reactivation",
        deliver: async () => undefined
      });
      expect(resumed.delivered).toBe(1);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await releaseTacClient(client);
    }
  });

  it("times out a hung adapter, aborts it and records a retryable failure", async () => {
    const eventId = await insertOutbox("test.adapter-timeout", 3);
    let adapterSignal: AbortSignal | undefined;
    const result = await deliverOutboxBatch({
      pool: app, context: workerContext, keyId: KEY_ID,
      workerId: "worker-adapter-timeout", deliveryTimeoutMs: 100,
      deliver: async (event, signal) => {
        expect(event.id).toBe(eventId);
        adapterSignal = signal;
        return new Promise<void>(() => undefined);
      }
    });
    expect(result).toMatchObject({ claimed: 1, delivered: 0, failed: 1, dead: 0, stale: 0 });
    expect(adapterSignal?.aborted).toBe(true);
    const state = await admin.query(
      "SELECT status,attempts,last_error FROM app.transactional_outbox WHERE id=$1", [eventId]
    );
    expect(state.rows[0]).toEqual({
      status: "failed", attempts: 1, last_error: "OutboxDeliveryTimeoutError"
    });
  });

  it("revocation invalidates in-flight claims, blocks delivery/ACK and remains audited", async () => {
    const eventId = await insertOutbox("test.revoke-in-flight");
    const claimant = await app.connect();
    let token = "";
    try {
      await claimant.query("BEGIN");
      await establish(claimant, workerContext);
      const claimed = await claimant.query(
        "SELECT * FROM app.fn_outbox_claim($1,$2,1,30)",
        [tenantId, "worker-to-be-revoked"]
      );
      expect(claimed.rowCount).toBe(1);
      expect(claimed.rows[0].id).toBe(eventId);
      token = claimed.rows[0].claim_token;
      await claimant.query("COMMIT");
    } catch (error) {
      await claimant.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await releaseTacClient(claimant);
    }

    await admin.query(
      "UPDATE app.outbox_service_actors SET status='revoked',revoked_at=now(),revoked_by='disposable-pg-harness' WHERE tenant_id=$1 AND actor_id=$2",
      [tenantId, serviceActorId]
    );
    const fenced = await admin.query(
      "SELECT status,claim_token,lease_until,last_error FROM app.transactional_outbox WHERE id=$1",
      [eventId]
    );
    expect(fenced.rows[0]).toMatchObject({
      status: "failed", claim_token: null, lease_until: null, last_error: "service_actor_revoked"
    });

    const client = await app.connect();
    try {
      await client.query("BEGIN");
      await establish(client, workerContext);
      expect((await client.query("SELECT id FROM app.transactional_outbox")).rowCount).toBe(0);
      const authorized = await client.query(
        "SELECT app.fn_outbox_authorize_delivery($1,$2,$3) AS authorized",
        [tenantId, eventId, token]
      );
      expect(authorized.rows[0].authorized).toBe(false);
      await client.query("SAVEPOINT revoked_claim_denied");
      await expect(client.query(
        "SELECT * FROM app.fn_outbox_claim($1,$2,1,30)", [tenantId, "revoked-worker"]
      )).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK TO SAVEPOINT revoked_claim_denied");
      await client.query("SAVEPOINT revoked_ack_denied");
      await expect(client.query(
        "SELECT app.fn_outbox_ack($1,$2,$3)", [tenantId, eventId, token]
      )).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK TO SAVEPOINT revoked_ack_denied");
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await releaseTacClient(client);
    }
    await expect(admin.query(
      "INSERT INTO app.tenant_memberships (tenant_id,user_id,role,status) VALUES ($1,$2,'viewer','active')",
      [tenantId, serviceActorId]
    )).rejects.toMatchObject({ code: "42501" });
    const audit = await admin.query(
      "SELECT action FROM app.audit_events WHERE entity_type='outbox_service_actor' AND entity_id=$1 ORDER BY occurred_at",
      [serviceActorId]
    );
    expect(audit.rows.map((row) => row.action).sort()).toEqual([
      "outbox_service_actor.registered", "outbox_service_actor.revoked"
    ]);
  });

  it("crashes a disposable worker process after receiver commit and safely replays after restart", async () => {
    // Earlier tests deliberately revoke the primary worker actor. Provision a
    // fresh, test-only service identity so this process test is order-independent.
    const processTenantId = randomUUID();
    const processActorId = randomUUID();
    await admin.query(
      "INSERT INTO app.users (id,login,pass_hash,pass_salt,status) VALUES ($1,$2,'synthetic','synthetic','active')",
      [processActorId, "outbox-process-" + processActorId.slice(0, 8)]
    );
    await admin.query(
      "INSERT INTO app.tenants (id,slug,name,status) VALUES ($1,$2,'Outbox Process Tenant','active')",
      [processTenantId, "ox-process-" + processTenantId.slice(0, 8)]
    );
    await admin.query(
      "INSERT INTO app.tenant_control (tenant_id,status,generation) VALUES ($1,'active',1)",
      [processTenantId]
    );
    await admin.query(
      "INSERT INTO app.outbox_service_actors (tenant_id,actor_id,created_by) VALUES ($1,$2,'disposable-process-test')",
      [processTenantId, processActorId]
    );
    const eventId = randomUUID();
    await admin.query(
      "INSERT INTO app.transactional_outbox (id,tenant_id,event_type,payload) VALUES ($1,$2,'contact.created',$3::jsonb)",
      [eventId, processTenantId, JSON.stringify({ eventId, processTest: true })]
    );
    const workerEnv = {
      ...process.env,
      TXCORE_TEST_APP_URL: appDsn,
      AIWS_TAC_ENV: "test",
      AIWS_TAC_KEYRING_PATH: join(keyDir, "keyring.json"),
      AIWS_TAC_KEY_ID: KEY_ID,
      AIWS_OUTBOX_DISPOSABLE: "1",
      AIWS_OUTBOX_TENANT_ID: processTenantId,
      AIWS_OUTBOX_ACTOR_ID: processActorId,
      AIWS_OUTBOX_WORKER_ID: "disposable-crash-replay"
    };
    let crash: unknown;
    try {
      execFileSync(process.execPath, ["scripts/outbox-worker-disposable.mjs"], {
        cwd: process.cwd(), env: { ...workerEnv, AIWS_OUTBOX_CRASH_AFTER_RECEIVER_COMMIT: "1" },
        encoding: "utf8", stdio: "pipe"
      });
    } catch (error) {
      crash = error;
    }
    const crashResult = crash as (Error & { status?: number; stderr?: Buffer; stdout?: Buffer }) | undefined;
    if (crashResult?.status !== 86) {
      throw new Error(
        `Disposable worker did not reach the injected crash point (status=${String(crashResult?.status)}): ${crashResult?.stderr?.toString("utf8") || crashResult?.message || "no child-process diagnostics"}`
      );
    }

    const receiverAfterCrash = await admin.query(
      "SELECT count(*)::int AS count FROM public.txcore_outbox_receiver_dedup_test WHERE event_id=$1",
      [eventId]
    );
    expect(receiverAfterCrash.rows[0].count).toBe(1);
    const pendingAck = await admin.query(
      "SELECT status,claim_token FROM app.transactional_outbox WHERE id=$1", [eventId]
    );
    expect(pendingAck.rows[0].status).toBe("delivering");
    expect(pendingAck.rows[0].claim_token).not.toBeNull();

    // Simulate lease expiry before restart; the second process receives a new
    // fencing token, hits the receiver's UUID primary key, and ACKs without a
    // second receiver-side effect.
    await admin.query(
      "UPDATE app.transactional_outbox SET lease_until=now()-interval '1 second' WHERE id=$1", [eventId]
    );
    execFileSync(process.execPath, ["scripts/outbox-worker-disposable.mjs"], {
      cwd: process.cwd(), env: workerEnv, encoding: "utf8", stdio: "pipe"
    });

    const finalState = await admin.query(
      `SELECT o.status, o.attempts, count(r.event_id)::int AS receiver_effects
         FROM app.transactional_outbox o
         LEFT JOIN public.txcore_outbox_receiver_dedup_test r ON r.event_id=o.id
        WHERE o.id=$1 GROUP BY o.status,o.attempts`,
      [eventId]
    );
    expect(finalState.rows[0]).toEqual({
      status: "delivered", attempts: 2, receiver_effects: 1
    });
  });

  it("gracefully stops the long-running loop and releases undispatched claims", async () => {
    // Use a dedicated disposable Tenant so prior test events cannot affect
    // which rows the worker claims, and no existing actor state is reused.
    const shutdownTenantId = randomUUID();
    const shutdownActorId = randomUUID();
    const first = randomUUID();
    const second = randomUUID();
    await admin.query(
      "INSERT INTO app.users (id,login,pass_hash,pass_salt,status) VALUES ($1,$2,'synthetic','synthetic','active')",
      [shutdownActorId, "ox-shutdown-" + shutdownActorId.slice(0, 8)]
    );
    await admin.query(
      "INSERT INTO app.tenants (id,slug,name,status) VALUES ($1,$2,'Outbox Shutdown Tenant','active')",
      [shutdownTenantId, "ox-shutdown-" + shutdownTenantId.slice(0, 8)]
    );
    await admin.query(
      "INSERT INTO app.tenant_control (tenant_id,status,generation) VALUES ($1,'active',1)",
      [shutdownTenantId]
    );
    await admin.query(
      "INSERT INTO app.outbox_service_actors (tenant_id,actor_id,created_by) VALUES ($1,$2,'shutdown-integration-test')",
      [shutdownTenantId, shutdownActorId]
    );
    await admin.query(
      "INSERT INTO app.transactional_outbox (id,tenant_id,event_type,payload) VALUES ($1,$3,'test.loop.shutdown.first',$4::jsonb),($2,$3,'test.loop.shutdown.second',$5::jsonb)",
      [first, second, shutdownTenantId, JSON.stringify({ eventId: first }), JSON.stringify({ eventId: second })]
    );
    const shutdownContext: VerifiedTacContext = {
      actorId: shutdownActorId, tenantId: shutdownTenantId, workspaceId: null, scope: "tenant"
    };
    const controller = new AbortController();
    let markStarted!: () => void;
    let markLoopError!: (error: unknown) => void;
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
    const loopFailed = new Promise<never>((_resolve, reject) => { markLoopError = reject; });

    const loop = runOutboxWorkerLoop({
      pool: app,
      context: shutdownContext,
      keyId: KEY_ID,
      workerId: "worker-loop-shutdown",
      limit: 2,
      signal: controller.signal,
      idlePollMs: 100,
      errorBackoffMs: 100,
      onError: markLoopError,
      deliver: async (_event, signal) => {
        markStarted();
        await new Promise<void>((_resolve, reject) => {
          if (signal?.aborted) {
            reject(signal.reason ?? new Error("shutdown"));
            return;
          }
          signal?.addEventListener("abort", () => reject(signal.reason ?? new Error("shutdown")), { once: true });
        });
      }
    });

    await Promise.race([started, loopFailed]);
    controller.abort(new Error("integration_shutdown"));
    await loop;

    const states = await admin.query(
      "SELECT id,status,claim_token FROM app.transactional_outbox WHERE tenant_id=$1 ORDER BY id",
      [shutdownTenantId]
    );
    expect(states.rows).toHaveLength(2);
    expect(states.rows.every((row) => row.status === "failed" && row.claim_token === null)).toBe(true);
  });

  it("replays dead letters only through the audited idempotent admin API", async () => {
    const eventId = await insertOutbox("test.dead-letter-replay", 2);
    const replayId = randomUUID();
    await admin.query(
      "UPDATE app.transactional_outbox SET status='dead',attempts=2,last_error='synthetic_terminal' WHERE id=$1",
      [eventId]
    );

    await provisioner.query("SET ROLE aiws_outbox_replay_admin");
    try {
      const first = await provisioner.query(
        "SELECT app.fn_outbox_replay_dead($1,$2,$3,$4,$5) AS generation",
        [tenantId,eventId,replayId,"change-ticket-ox4","Corrected downstream configuration"]
      );
      expect(first.rows[0].generation).toBe(1);
      const duplicate = await provisioner.query(
        "SELECT app.fn_outbox_replay_dead($1,$2,$3,$4,$5) AS generation",
        [tenantId,eventId,replayId,"change-ticket-ox4","Corrected downstream configuration"]
      );
      expect(duplicate.rows[0].generation).toBe(1);
      await expect(provisioner.query(
        "SELECT app.fn_outbox_replay_dead($1,$2,$3,$4,$5)",
        [tenantId,eventId,replayId,"different-change","Altered reason"]
      )).rejects.toMatchObject({ code: "23505" });
    } finally {
      await provisioner.query("RESET ROLE");
    }

    const state = await admin.query(
      "SELECT status,attempts,replay_count,last_error,claim_token,lease_until FROM app.transactional_outbox WHERE id=$1",
      [eventId]
    );
    expect(state.rows[0]).toEqual({
      status: "pending", attempts: 0, replay_count: 1, last_error: null,
      claim_token: null, lease_until: null
    });
    const audit = await admin.query(
      "SELECT event_id,tenant_id,prior_attempts,prior_replay_count,generation,operator_principal,change_ref,reason FROM app.outbox_replay_audit WHERE replay_id=$1",
      [replayId]
    );
    expect(audit.rows[0]).toMatchObject({
      event_id: eventId, tenant_id: tenantId, prior_attempts: 2,
      prior_replay_count: 0, generation: 1, operator_principal: provisionerRole,
      change_ref: "change-ticket-ox4", reason: "Corrected downstream configuration"
    });

    await expect(app.query("SELECT * FROM app.outbox_replay_audit WHERE replay_id=$1",[replayId]))
      .rejects.toMatchObject({ code: "42501" });
    await expect(app.query(
      "UPDATE app.transactional_outbox SET status='pending' WHERE id=$1",[eventId]
    )).rejects.toMatchObject({ code: "42501" });
    await provisioner.query("SET ROLE aiws_outbox_replay_admin");
    try {
      await expect(provisioner.query(
        "UPDATE app.transactional_outbox SET status='pending' WHERE id=$1",[eventId]
      )).rejects.toMatchObject({ code: "42501" });
      await expect(provisioner.query(
        "SELECT * FROM app.outbox_replay_audit WHERE replay_id=$1",[replayId]
      )).rejects.toMatchObject({ code: "42501" });
    } finally {
      await provisioner.query("RESET ROLE");
    }
  });

  it("rejects replay of non-dead and cross-Tenant events", async () => {
    const pendingId = await insertOutbox("test.replay-not-dead");
    await provisioner.query("SET ROLE aiws_outbox_replay_admin");
    try {
      await expect(provisioner.query(
        "SELECT app.fn_outbox_replay_dead($1,$2,$3,$4,$5)",
        [tenantId,pendingId,randomUUID(),"change-ticket-ox4","Must remain pending"]
      )).rejects.toMatchObject({ code: "55000" });
      await expect(provisioner.query(
        "SELECT app.fn_outbox_replay_dead($1,$2,$3,$4,$5)",
        [foreignTenantId,pendingId,randomUUID(),"change-ticket-ox4","Cross tenant attempt"]
      )).rejects.toMatchObject({ code: "P0002" });
    } finally {
      await provisioner.query("RESET ROLE");
    }
  });

  it("serializes concurrent replay requests and enforces the three-generation ceiling", async () => {
    const eventId = await insertOutbox("test.replay-concurrency", 2);
    await admin.query(
      "UPDATE app.transactional_outbox SET status='dead',attempts=2 WHERE id=$1",[eventId]
    );
    const clients = [await provisioner.connect(), await provisioner.connect()];
    const requests = [randomUUID(), randomUUID()];
    try {
      await Promise.all(clients.map((client) => client.query("SET ROLE aiws_outbox_replay_admin")));
      const outcomes = await Promise.allSettled(clients.map((client, index) => client.query(
        "SELECT app.fn_outbox_replay_dead($1,$2,$3,$4,$5)",
        [tenantId,eventId,requests[index],"change-ticket-race","Concurrent operator replay"]
      )));
      expect(outcomes.filter((x) => x.status === "fulfilled")).toHaveLength(1);
      expect(outcomes.filter((x) => x.status === "rejected")).toHaveLength(1);
    } finally {
      await Promise.all(clients.map((client) => client.query("RESET ROLE").catch(() => undefined)));
      clients.forEach((client) => client.release());
    }

    for (let generation = 2; generation <= 3; generation += 1) {
      await admin.query(
        "UPDATE app.transactional_outbox SET status='dead',attempts=2,last_error='synthetic_terminal' WHERE id=$1",
        [eventId]
      );
      await provisioner.query("SET ROLE aiws_outbox_replay_admin");
      try {
        const result = await provisioner.query(
          "SELECT app.fn_outbox_replay_dead($1,$2,$3,$4,$5) AS generation",
          [tenantId,eventId,randomUUID(),"change-ticket-ceiling","Bounded replay generation"]
        );
        expect(result.rows[0].generation).toBe(generation);
      } finally {
        await provisioner.query("RESET ROLE");
      }
    }

    await admin.query(
      "UPDATE app.transactional_outbox SET status='dead',attempts=2,last_error='synthetic_terminal' WHERE id=$1",
      [eventId]
    );
    await provisioner.query("SET ROLE aiws_outbox_replay_admin");
    try {
      await expect(provisioner.query(
        "SELECT app.fn_outbox_replay_dead($1,$2,$3,$4,$5)",
        [tenantId,eventId,randomUUID(),"change-ticket-ceiling","Fourth replay must fail"]
      )).rejects.toMatchObject({ code: "54000" });
    } finally {
      await provisioner.query("RESET ROLE");
    }
    const final = await admin.query(
      "SELECT replay_count,status FROM app.transactional_outbox WHERE id=$1",[eventId]
    );
    expect(final.rows[0]).toEqual({ replay_count: 3, status: "dead" });
  });

});
