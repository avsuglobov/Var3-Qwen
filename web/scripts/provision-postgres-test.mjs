import { randomBytes } from "node:crypto";
import { appendFileSync } from "node:fs";
import { Client } from "pg";
import { assertExpectedPostgresMajor, validateProvisioningTarget } from "./postgres-provisioning-safety.mjs";

const adminDsn = process.env.PG_HARNESS_ADMIN_URL;
const suite = process.env.PG_HARNESS_SUITE;
const runId = process.env.GITHUB_RUN_ID;
const attempt = process.env.GITHUB_RUN_ATTEMPT;
const output = process.env.GITHUB_ENV;
const clusterAdmin = process.env.PG_HARNESS_CLUSTER_ADMIN === "1";

function quoteIdent(value) {
  return '"' + value.replace(/"/g, '""') + '"';
}
function makeUrl(base, database, username, password) {
  const url = new URL(base);
  url.pathname = "/" + database;
  if (username) url.username = username;
  if (password) url.password = password;
  return url.toString();
}
function envLine(name, value) {
  if (/[\\r\\n]/.test(value)) throw new Error("invalid generated environment value");
  return name + "=" + value + "\\n";
}

if (!adminDsn || !suite || !runId || !attempt || !output) {
  throw new Error("PostgreSQL harness provisioning requires GitHub Actions identity and PG_HARNESS_ADMIN_URL");
}
const { adminUrl, expectedMajor } = validateProvisioningTarget(adminDsn);
for (const secret of [adminUrl.password, adminDsn]) {
  if (secret) process.stdout.write("::add-mask::" + secret + "\\n");
}

const nonce = randomBytes(32).toString("hex");
const suffix = nonce.slice(0, 12);
const suiteSlug = suite.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 14);
const database = ("aiws_t_" + String(runId).slice(-8) + "_" + String(attempt).slice(-2) + "_" + suiteSlug + "_" + suffix).slice(0, 63);
const runtimeRole = "aiws_runtime_" + suffix;
const migratorRole = "aiws_migrator_" + suffix;
const runtimePassword = randomBytes(32).toString("hex");
const migratorPassword = randomBytes(32).toString("hex");
const admin = new Client({ connectionString: adminDsn });

await admin.connect();
try {
  const version = await admin.query("SHOW server_version_num");
  const actualMajor = assertExpectedPostgresMajor(version.rows[0]?.server_version_num, expectedMajor);
  const identity = await admin.query(
    "SELECT current_user, current_database(), pg_is_in_recovery() AS in_recovery, " +
    "r.rolsuper, (SELECT system_identifier::text FROM pg_control_system()) AS system_identifier " +
    "FROM pg_roles r WHERE r.rolname = current_user"
  );
  const row = identity.rows[0];
  if (!row || row.current_user !== "postgres" || row.current_database !== "postgres" ||
      row.rolsuper !== true || row.in_recovery !== false || !row.system_identifier) {
    throw new Error("Provisioner identity check failed; refusing database creation");
  }

  // This cluster is job-local and is destroyed by GitHub Actions after the job.
  await admin.query("REVOKE CONNECT ON DATABASE postgres FROM PUBLIC");
  await admin.query("REVOKE CONNECT ON DATABASE template1 FROM PUBLIC");

  if (clusterAdmin) {
    await admin.query("CREATE DATABASE " + quoteIdent(database) + " OWNER postgres");
    await admin.query("REVOKE CONNECT ON DATABASE " + quoteIdent(database) + " FROM PUBLIC");
  } else {
    await admin.query("CREATE ROLE " + quoteIdent(migratorRole) + " LOGIN PASSWORD '" + migratorPassword + "' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT");
    await admin.query("CREATE ROLE " + quoteIdent(runtimeRole) + " LOGIN PASSWORD '" + runtimePassword + "' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT");
    await admin.query("CREATE DATABASE " + quoteIdent(database) + " OWNER " + quoteIdent(migratorRole));
    await admin.query("REVOKE CONNECT ON DATABASE " + quoteIdent(database) + " FROM PUBLIC");
    await admin.query("GRANT CONNECT ON DATABASE " + quoteIdent(database) + " TO " + quoteIdent(migratorRole) + ", " + quoteIdent(runtimeRole));
  }

  const targetDsn = makeUrl(adminDsn, database, "postgres", adminUrl.password);
  const target = new Client({ connectionString: targetDsn });
  await target.connect();
  try {
    await target.query("CREATE EXTENSION IF NOT EXISTS pgcrypto");
    if (!clusterAdmin) {
      await target.query("ALTER SCHEMA public OWNER TO " + quoteIdent(migratorRole));
      await target.query("GRANT USAGE ON SCHEMA public TO " + quoteIdent(runtimeRole));
      await target.query("ALTER DEFAULT PRIVILEGES FOR ROLE " + quoteIdent(migratorRole) + " IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO " + quoteIdent(runtimeRole));
      await target.query("ALTER DEFAULT PRIVILEGES FOR ROLE " + quoteIdent(migratorRole) + " IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO " + quoteIdent(runtimeRole));
      await target.query("ALTER DEFAULT PRIVILEGES FOR ROLE " + quoteIdent(migratorRole) + " IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO " + quoteIdent(runtimeRole));
    }
    await target.query("CREATE SCHEMA aiws_test_harness AUTHORIZATION postgres");
    await target.query(
      "CREATE TABLE aiws_test_harness.ownership (" +
      "singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton), " +
      "system_identifier TEXT NOT NULL, database_oid OID NOT NULL, database_name TEXT NOT NULL, " +
      "workflow_run_id TEXT NOT NULL, workflow_run_attempt TEXT NOT NULL, suite_id TEXT NOT NULL, nonce TEXT NOT NULL)"
    );
    await target.query(
      "INSERT INTO aiws_test_harness.ownership " +
      "(system_identifier, database_oid, database_name, workflow_run_id, workflow_run_attempt, suite_id, nonce) " +
      "SELECT $1, oid, datname, $2, $3, $4, $5 FROM pg_database WHERE datname = current_database()",
      [row.system_identifier, runId, attempt, suite, nonce]
    );
    if (!clusterAdmin) {
      await target.query("GRANT USAGE ON SCHEMA aiws_test_harness TO " + quoteIdent(runtimeRole) + ", " + quoteIdent(migratorRole));
      await target.query("GRANT SELECT ON aiws_test_harness.ownership TO " + quoteIdent(runtimeRole) + ", " + quoteIdent(migratorRole));
    }
    const initialized = await target.query(
      "SELECT current_database() AS database_name, " +
      "to_regclass('aiws_test_harness.ownership')::text AS ownership_table, " +
      "count(*)::int AS ownership_rows " +
      "FROM aiws_test_harness.ownership"
    );
    if (initialized.rows[0]?.database_name !== database ||
        initialized.rows[0]?.ownership_table !== "aiws_test_harness.ownership" ||
        initialized.rows[0]?.ownership_rows !== 1) {
      throw new Error("Provisioned PostgreSQL ownership schema did not initialize exactly once");
    }
  } finally {
    await target.end();
  }

  const values = {
    PG_HARNESS_DATABASE: database,
    PG_HARNESS_SUITE: suite,
    PG_HARNESS_RUN_ID: runId,
    PG_HARNESS_RUN_ATTEMPT: attempt,
    PG_HARNESS_NONCE: nonce,
    PG_HARNESS_CLUSTER_ID: row.system_identifier,
    PG_HARNESS_EXPECTED_PG: String(actualMajor),
    PG_HARNESS_CLUSTER_ADMIN: clusterAdmin ? "1" : "0"
  };
  if (clusterAdmin) {
    values.TXCORE_TEST_ADMIN_URL = makeUrl(adminDsn, database, "postgres", adminUrl.password);
  } else {
    const runtimeUrl = makeUrl(adminDsn, database, runtimeRole, runtimePassword);
    const migrationUrl = makeUrl(adminDsn, database, migratorRole, migratorPassword);
    for (const secret of [runtimePassword, migratorPassword, runtimeUrl, migrationUrl]) {
      process.stdout.write("::add-mask::" + secret + "\\n");
    }
    values.TEST_DATABASE_URL = runtimeUrl;
    values.DATABASE_URL = runtimeUrl;
    values.AIWS_PG_MIGRATION_URL = migrationUrl;
    values.TXCORE_TEST_MIGRATION_URL = migrationUrl;
    values.AIWS_PG_SAFE_HARNESS_REQUIRED = "1";
  }
  appendFileSync(output, Object.entries(values).map(([key, value]) => envLine(key, value)).join(""), { mode: 0o600 });
  process.stdout.write("Provisioned isolated PostgreSQL " + actualMajor + " database for suite " + suite + "; credentials were written to the job environment.\n");
} finally {
  await admin.end();
}
