import type { Pool } from "pg";

type HarnessRole = "runtime" | "migrator" | "cluster-admin";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error("PostgreSQL safe harness: missing identity field " + name);
  return value;
}

/** Verify this exact pool against the provisioner-owned, read-only database marker. */
export async function assertPgSafeHarness(
  pool: Pool,
  connectionString: string,
  expectedSuite: string,
  roleKind: HarnessRole
): Promise<void> {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error("PostgreSQL safe harness: DSN is malformed");
  }
  if (
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    !["127.0.0.1", "localhost", "::1"].includes(url.hostname) ||
    (url.port && url.port !== "5432") ||
    !url.username ||
    !url.password
  ) {
    throw new Error("PostgreSQL safe harness: DSN is not an authenticated loopback disposable-service DSN");
  }

  const expectedDatabase = required("PG_HARNESS_DATABASE");
  const expectedSuiteId = required("PG_HARNESS_SUITE");
  const expectedRun = required("PG_HARNESS_RUN_ID");
  const expectedAttempt = required("PG_HARNESS_RUN_ATTEMPT");
  const expectedNonce = required("PG_HARNESS_NONCE");
  const expectedCluster = required("PG_HARNESS_CLUSTER_ID");
  if (expectedSuiteId !== expectedSuite) {
    throw new Error("PostgreSQL safe harness: suite identity does not match the provisioned database");
  }

  const client = await pool.connect();
  try {
    const result = await client.query(
      "SELECT current_database() AS database_name, current_user AS role_name, " +
      "pg_is_in_recovery() AS in_recovery, d.oid::text AS database_oid, " +
      "owner.rolname AS database_owner, r.rolsuper AS is_superuser, " +
      "r.rolcreatedb AS can_create_database, r.rolcreaterole AS can_create_role, " +
      "has_schema_privilege(current_user, 'public', 'CREATE') AS can_create_public_objects, " +
      "(SELECT count(*)::int FROM pg_database p WHERE p.datallowconn AND " +
      "has_database_privilege(current_user, p.oid, 'CONNECT')) AS connectable_database_count, " +
      "marker.system_identifier, marker.database_oid::text AS marker_database_oid, " +
      "marker.database_name AS marker_database_name, marker.workflow_run_id, " +
      "marker.workflow_run_attempt, marker.suite_id, marker.nonce " +
      "FROM pg_database d JOIN pg_roles owner ON owner.oid = d.datdba " +
      "JOIN pg_roles r ON r.rolname = current_user " +
      "JOIN aiws_test_harness.ownership marker ON marker.singleton = true " +
      "WHERE d.datname = current_database()"
    );
    const row = result.rows[0] as Record<string, unknown> | undefined;
    if (!row) throw new Error("PostgreSQL safe harness: authoritative ownership marker is absent");

    const checks: Array<[string, unknown, unknown]> = [
      ["database", row.database_name, expectedDatabase],
      ["role", row.role_name, decodeURIComponent(url.username)],
      ["database OID", row.database_oid, row.marker_database_oid],
      ["marker database", row.marker_database_name, expectedDatabase],
      ["workflow run", row.workflow_run_id, expectedRun],
      ["workflow attempt", row.workflow_run_attempt, expectedAttempt],
      ["suite", row.suite_id, expectedSuite],
      ["nonce", row.nonce, expectedNonce],
      ["cluster system identifier", row.system_identifier, expectedCluster]
    ];
    for (const [label, actual, expected] of checks) {
      if (String(actual) !== String(expected)) throw new Error("PostgreSQL safe harness: " + label + " identity mismatch");
    }
    if (row.in_recovery !== false) throw new Error("PostgreSQL safe harness: server is in recovery");

    if (roleKind === "cluster-admin") {
      if (process.env.PG_HARNESS_CLUSTER_ADMIN !== "1" || row.role_name !== "postgres" || row.is_superuser !== true) {
        throw new Error("PostgreSQL safe harness: cluster-admin mode is not explicitly authorized");
      }
    } else {
      const prefix = roleKind === "runtime" ? "aiws_runtime_" : "aiws_migrator_";
      if (!String(row.role_name).startsWith(prefix)) throw new Error("PostgreSQL safe harness: unexpected test role");
      if (row.is_superuser !== false || row.can_create_database !== false || row.can_create_role !== false) {
        throw new Error("PostgreSQL safe harness: test role has cluster-level privileges");
      }
      if (row.connectable_database_count !== 1) {
        throw new Error("PostgreSQL safe harness: test role can connect outside its assigned database");
      }
      if (roleKind === "runtime" && row.can_create_public_objects !== false) {
        throw new Error("PostgreSQL safe harness: runtime role can create schema objects");
      }
      if (roleKind === "migrator" && row.database_owner !== row.role_name) {
        throw new Error("PostgreSQL safe harness: migration role does not own its disposable database");
      }
    }
  } finally {
    client.release();
  }
}
