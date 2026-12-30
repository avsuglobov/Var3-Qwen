import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { assertPgSafeHarness } from "@/lib/server/storage/pg-safe-harness";

const database = "aiws_t_12345678_01_unit_suite_abcdef123456";
const runtimeRole = "aiws_runtime_abcdef123456";
const migratorRole = "aiws_migrator_abcdef123456";
const nonce = "f".repeat(64);

function validRow() {
  return {
    database_name: database,
    role_name: runtimeRole,
    in_recovery: false,
    database_oid: "16384",
    database_owner: migratorRole,
    is_superuser: false,
    can_create_database: false,
    can_create_role: false,
    can_create_public_objects: false,
    connectable_database_count: 1,
    system_identifier: "7348291048291048",
    marker_database_oid: "16384",
    marker_database_name: database,
    workflow_run_id: "12345678",
    workflow_run_attempt: "1",
    suite_id: "unit-suite",
    nonce
  };
}

function fakePool(row: Record<string, unknown> | null = validRow()) {
  const client = {
    query: vi.fn().mockResolvedValue({ rows: row ? [row] : [] }),
    release: vi.fn()
  };
  const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pool;
  return { pool, client };
}

function setIdentity(): void {
  process.env.PG_HARNESS_DATABASE = database;
  process.env.PG_HARNESS_SUITE = "unit-suite";
  process.env.PG_HARNESS_RUN_ID = "12345678";
  process.env.PG_HARNESS_RUN_ATTEMPT = "1";
  process.env.PG_HARNESS_NONCE = nonce;
  process.env.PG_HARNESS_CLUSTER_ID = "7348291048291048";
  process.env.PG_HARNESS_CLUSTER_ADMIN = "0";
}

const runtimeUrl = "postgresql://" + runtimeRole + ":secret@127.0.0.1:5432/" + database;
const migrationUrl = "postgresql://" + migratorRole + ":secret@127.0.0.1:5432/" + database;

beforeEach(setIdentity);
afterEach(() => {
  for (const key of ["PG_HARNESS_DATABASE", "PG_HARNESS_SUITE", "PG_HARNESS_RUN_ID", "PG_HARNESS_RUN_ATTEMPT", "PG_HARNESS_NONCE", "PG_HARNESS_CLUSTER_ID", "PG_HARNESS_CLUSTER_ADMIN"]) {
    delete process.env[key];
  }
});

describe("PostgreSQL safe harness identity guard", () => {
  it("accepts a verified runtime pool and always releases the validation client", async () => {
    const { pool, client } = fakePool();
    await expect(assertPgSafeHarness(pool, runtimeUrl, "unit-suite", "runtime")).resolves.toBeUndefined();
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it("accepts a verified migration pool owned by the migration role", async () => {
    const row = { ...validRow(), role_name: migratorRole, database_owner: migratorRole, can_create_public_objects: true };
    const { pool } = fakePool(row);
    await expect(assertPgSafeHarness(pool, migrationUrl, "unit-suite", "migrator")).resolves.toBeUndefined();
  });

  it("rejects malformed, remote, or non-service DSNs before connecting", async () => {
    const { pool } = fakePool();
    await expect(assertPgSafeHarness(pool, "not-a-url", "unit-suite", "runtime")).rejects.toThrow(/DSN/);
    await expect(assertPgSafeHarness(pool, runtimeUrl.replace("127.0.0.1", "db.example.com"), "unit-suite", "runtime")).rejects.toThrow(/loopback/);
    await expect(assertPgSafeHarness(pool, runtimeUrl.replace(":5432/", ":5433/"), "unit-suite", "runtime")).rejects.toThrow(/DSN/);
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it("rejects missing workflow, attempt, nonce, and cluster identity", async () => {
    const { pool } = fakePool();
    for (const key of ["PG_HARNESS_RUN_ID", "PG_HARNESS_RUN_ATTEMPT", "PG_HARNESS_NONCE", "PG_HARNESS_CLUSTER_ID"]) {
      const previous = process.env[key];
      delete process.env[key];
      await expect(assertPgSafeHarness(pool, runtimeUrl, "unit-suite", "runtime")).rejects.toThrow(/missing identity/);
      if (previous !== undefined) process.env[key] = previous;
    }
  });

  it("rejects a caller-supplied suite identity that differs from the provisioned suite", async () => {
    const { pool } = fakePool();
    await expect(assertPgSafeHarness(pool, runtimeUrl, "another-suite", "runtime")).rejects.toThrow(/suite identity/);
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it("rejects an absent ownership marker", async () => {
    const { pool } = fakePool(null);
    await expect(assertPgSafeHarness(pool, runtimeUrl, "unit-suite", "runtime")).rejects.toThrow(/marker is absent/);
  });

  it("rejects the wrong database and database OID", async () => {
    const wrongName = fakePool({ ...validRow(), database_name: "postgres" });
    await expect(assertPgSafeHarness(wrongName.pool, runtimeUrl, "unit-suite", "runtime")).rejects.toThrow(/database identity mismatch/);
    const wrongOid = fakePool({ ...validRow(), marker_database_oid: "99999" });
    await expect(assertPgSafeHarness(wrongOid.pool, runtimeUrl, "unit-suite", "runtime")).rejects.toThrow(/database OID identity mismatch/);
  });

  it("rejects a different workflow run or attempt", async () => {
    const wrongRun = fakePool({ ...validRow(), workflow_run_id: "99999999" });
    await expect(assertPgSafeHarness(wrongRun.pool, runtimeUrl, "unit-suite", "runtime")).rejects.toThrow(/workflow run identity mismatch/);
    const wrongAttempt = fakePool({ ...validRow(), workflow_run_attempt: "2" });
    await expect(assertPgSafeHarness(wrongAttempt.pool, runtimeUrl, "unit-suite", "runtime")).rejects.toThrow(/workflow attempt identity mismatch/);
  });

  it("rejects suite, nonce, and cluster-system-identifier mismatches", async () => {
    const wrongSuite = fakePool({ ...validRow(), suite_id: "other-suite" });
    await expect(assertPgSafeHarness(wrongSuite.pool, runtimeUrl, "unit-suite", "runtime")).rejects.toThrow(/suite identity mismatch/);
    const wrongNonce = fakePool({ ...validRow(), nonce: "0".repeat(64) });
    await expect(assertPgSafeHarness(wrongNonce.pool, runtimeUrl, "unit-suite", "runtime")).rejects.toThrow(/nonce identity mismatch/);
    const wrongCluster = fakePool({ ...validRow(), system_identifier: "1" });
    await expect(assertPgSafeHarness(wrongCluster.pool, runtimeUrl, "unit-suite", "runtime")).rejects.toThrow(/cluster system identifier identity mismatch/);
  });

  it("rejects recovery mode", async () => {
    const { pool } = fakePool({ ...validRow(), in_recovery: true });
    await expect(assertPgSafeHarness(pool, runtimeUrl, "unit-suite", "runtime")).rejects.toThrow(/recovery/);
  });

  it("rejects superuser, CREATEDB, and CREATEROLE runtime credentials", async () => {
    for (const patch of [{ is_superuser: true }, { can_create_database: true }, { can_create_role: true }]) {
      const { pool } = fakePool({ ...validRow(), ...patch });
      await expect(assertPgSafeHarness(pool, runtimeUrl, "unit-suite", "runtime")).rejects.toThrow(/cluster-level privileges/);
    }
  });

  it("rejects runtime credentials that can connect to another database", async () => {
    const { pool } = fakePool({ ...validRow(), connectable_database_count: 2 });
    await expect(assertPgSafeHarness(pool, runtimeUrl, "unit-suite", "runtime")).rejects.toThrow(/outside its assigned database/);
  });

  it("rejects a runtime role with schema CREATE privileges", async () => {
    const { pool } = fakePool({ ...validRow(), can_create_public_objects: true });
    await expect(assertPgSafeHarness(pool, runtimeUrl, "unit-suite", "runtime")).rejects.toThrow(/create schema objects/);
  });

  it("rejects a runtime DSN presented as a migration role", async () => {
    const { pool } = fakePool();
    await expect(assertPgSafeHarness(pool, runtimeUrl, "unit-suite", "migrator")).rejects.toThrow(/unexpected test role/);
  });

  it("rejects a migration role that does not own the disposable database", async () => {
    const row = { ...validRow(), role_name: migratorRole, database_owner: "postgres", can_create_public_objects: true };
    const { pool } = fakePool(row);
    await expect(assertPgSafeHarness(pool, migrationUrl, "unit-suite", "migrator")).rejects.toThrow(/does not own/);
  });

  it("requires explicit authorization for the cluster-admin exception", async () => {
    const row = { ...validRow(), role_name: "postgres", is_superuser: true };
    const { pool } = fakePool(row);
    const adminUrl = "postgresql://postgres:secret@127.0.0.1:5432/" + database;
    await expect(assertPgSafeHarness(pool, adminUrl, "unit-suite", "cluster-admin")).rejects.toThrow(/not explicitly authorized/);
  });

  it("accepts cluster-admin only when the explicit ephemeral-cluster flag is set", async () => {
    process.env.PG_HARNESS_CLUSTER_ADMIN = "1";
    const row = { ...validRow(), role_name: "postgres", is_superuser: true };
    const { pool } = fakePool(row);
    const adminUrl = "postgresql://postgres:secret@127.0.0.1:5432/" + database;
    await expect(assertPgSafeHarness(pool, adminUrl, "unit-suite", "cluster-admin")).resolves.toBeUndefined();
  });
});
