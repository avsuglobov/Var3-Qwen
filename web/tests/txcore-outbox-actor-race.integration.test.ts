import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool, type PoolClient } from "pg";
import { randomUUID } from "node:crypto";
import { assertPgSafeHarness } from "@/lib/server/storage/pg-safe-harness";

const adminUrl = process.env.TXCORE_TEST_ADMIN_URL;
const enabled = Boolean(adminUrl && process.env.TXCORE_OUTBOX_EXTENSION_REQUIRED === "1");
if (process.env.TXCORE_OUTBOX_EXTENSION_REQUIRED === "1" && !adminUrl) {
  throw new Error("TXCORE_OUTBOX_EXTENSION_REQUIRED=1 but TXCORE_TEST_ADMIN_URL is missing");
}

describe.skipIf(!enabled)("OX-0002 service actor registration/membership race PostgreSQL integration", () => {
  let admin: Pool;
  let tenantId = "";
  const registrationWinsActor = randomUUID();
  const membershipWinsActor = randomUUID();

  async function waitForLockWait(pid: number) {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const result = await admin.query(
        "SELECT wait_event_type FROM pg_stat_activity WHERE pid=$1",
        [pid]
      );
      if (result.rows[0]?.wait_event_type === "Lock") return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error(`backend ${pid} did not enter a PostgreSQL lock wait`);
  }

  async function startBlockedClient() {
    const client = await admin.connect();
    const pid = Number((await client.query("SELECT pg_backend_pid() AS pid")).rows[0].pid);
    return { client, pid };
  }

  beforeAll(async () => {
    admin = new Pool({ connectionString: adminUrl, max: 6 });
    await assertPgSafeHarness(admin, adminUrl!, "txcore-postgres", "cluster-admin");

    const migrations = await admin.query(
      "SELECT id FROM txcore_extension.schema_migrations WHERE id IN ('OX-0001','OX-0002') ORDER BY id"
    );
    expect(migrations.rows.map((row) => row.id)).toEqual(["OX-0001", "OX-0002"]);

    tenantId = randomUUID();
    await admin.query(
      `INSERT INTO app.users (id,login,pass_hash,pass_salt,status)
       VALUES ($1,$2,'synthetic','synthetic','active'),
              ($3,$4,'synthetic','synthetic','active')`,
      [registrationWinsActor, "ox2-register-"+registrationWinsActor.slice(0,8),
       membershipWinsActor, "ox2-member-"+membershipWinsActor.slice(0,8)]
    );
    await admin.query(
      "INSERT INTO app.tenants (id,slug,name,status) VALUES ($1,$2,'OX-0002 race tenant','active')",
      [tenantId, "ox2-race-"+tenantId.slice(0,8)]
    );
    await admin.query(
      "INSERT INTO app.tenant_control (tenant_id,status,generation) VALUES ($1,'active',1)",
      [tenantId]
    );
  }, 30000);

  afterAll(async () => {
    await admin?.end();
  });

  it("registration wins the identity lock and the concurrent membership insert is rejected", async () => {
    const registrar = await admin.connect();
    const { client: member, pid } = await startBlockedClient();
    let membershipAttempt: Promise<{ ok: boolean; error?: { code?: string } }> | undefined;
    try {
      await registrar.query("BEGIN");
      await registrar.query(
        "SELECT app.fn_lock_outbox_service_actor_identity($1)",
        [registrationWinsActor]
      );
      await registrar.query(
        "INSERT INTO app.outbox_service_actors (tenant_id,actor_id,created_by) VALUES ($1,$2,'ox2-race-test')",
        [tenantId, registrationWinsActor]
      );

      membershipAttempt = member.query(
        "INSERT INTO app.tenant_memberships (tenant_id,user_id,role,status) VALUES ($1,$2,'viewer','active')",
        [tenantId, registrationWinsActor]
      ).then(() => ({ ok: true }), (error: { code?: string }) => ({ ok: false, error }));
      await waitForLockWait(pid);
      await registrar.query("COMMIT");

      const outcome = await membershipAttempt;
      expect(outcome).toMatchObject({ ok: false, error: { code: "42501" } });
      const state = await admin.query(
        `SELECT
           (SELECT count(*)::int FROM app.outbox_service_actors WHERE actor_id=$1) AS actors,
           (SELECT count(*)::int FROM app.tenant_memberships WHERE user_id=$1) AS memberships`,
        [registrationWinsActor]
      );
      expect(state.rows[0]).toEqual({ actors: 1, memberships: 0 });
    } catch (error) {
      await registrar.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await member.query("ROLLBACK").catch(() => undefined);
      registrar.release();
      member.release();
    }
  });

  it("membership wins the identity lock and concurrent service-actor registration is rejected", async () => {
    const memberWriter = await admin.connect();
    const { client: registrar, pid } = await startBlockedClient();
    let registrationAttempt: Promise<{ ok: boolean; error?: { code?: string } }> | undefined;
    try {
      await memberWriter.query("BEGIN");
      await memberWriter.query(
        "SELECT app.fn_lock_outbox_service_actor_identity($1)",
        [membershipWinsActor]
      );
      await memberWriter.query(
        "INSERT INTO app.tenant_memberships (tenant_id,user_id,role,status) VALUES ($1,$2,'viewer','active')",
        [tenantId, membershipWinsActor]
      );

      registrationAttempt = registrar.query(
        "INSERT INTO app.outbox_service_actors (tenant_id,actor_id,created_by) VALUES ($1,$2,'ox2-race-test')",
        [tenantId, membershipWinsActor]
      ).then(() => ({ ok: true }), (error: { code?: string }) => ({ ok: false, error }));
      await waitForLockWait(pid);
      await memberWriter.query("COMMIT");

      const outcome = await registrationAttempt;
      expect(outcome).toMatchObject({ ok: false, error: { code: "23514" } });
      const state = await admin.query(
        `SELECT
           (SELECT count(*)::int FROM app.outbox_service_actors WHERE actor_id=$1) AS actors,
           (SELECT count(*)::int FROM app.tenant_memberships WHERE user_id=$1) AS memberships`,
        [membershipWinsActor]
      );
      expect(state.rows[0]).toEqual({ actors: 0, memberships: 1 });
    } catch (error) {
      await memberWriter.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await registrar.query("ROLLBACK").catch(() => undefined);
      memberWriter.release();
      registrar.release();
    }
  });
});
