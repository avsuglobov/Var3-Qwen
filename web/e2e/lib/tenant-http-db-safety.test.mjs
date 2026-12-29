import test from "node:test";
import assert from "node:assert/strict";
import { assertDisposableTenantHttpDatabaseIdentity, createTenantHttpDatabaseName, quoteTenantHttpDatabaseIdentifier, tenantHttpDatabaseUrl, validateTenantHttpAdminUrl } from "./tenant-http-db-safety.mjs";

const validUrl = "postgresql://postgres:c0reTenantHttpAcc@127.0.0.1:5432/aiws";
const actionsEnv = { GITHUB_ACTIONS: "true", GITHUB_RUN_ID: "52457304945", GITHUB_REPOSITORY: "avsuglobov/Var3-Qwen", GITHUB_REF: "refs/heads/core/CORE-GHA-E2E-20261228" };

function identity(overrides = {}) {
  return {
    database_name: "aiws", role_name: "postgres", server_version_num: "160010",
    server_port: 5432, postmaster_started_at: new Date(Date.now() - 5 * 60 * 1000),
    in_recovery: false, role_is_superuser: true, database_owner: "postgres",
    user_table_count: 0, ...overrides
  };
}

test("requires explicit TEST_DATABASE_URL; DATABASE_URL alone is not accepted", () => {
  assert.throws(() => validateTenantHttpAdminUrl(undefined, { ...actionsEnv, DATABASE_URL: validUrl }), /explicit TEST_DATABASE_URL/);
});

test("accepts only the exact loopback GitHub service URL and Actions context", () => {
  assert.equal(validateTenantHttpAdminUrl(validUrl, actionsEnv).hostname, "127.0.0.1");
  assert.throws(() => validateTenantHttpAdminUrl(validUrl, { GITHUB_ACTIONS: "false", GITHUB_RUN_ID: "1" }), /only inside a GitHub Actions run/);
  assert.throws(() => validateTenantHttpAdminUrl(validUrl, { GITHUB_ACTIONS: "true" }), /only inside a GitHub Actions run/);
  assert.throws(() => validateTenantHttpAdminUrl(validUrl, { ...actionsEnv, GITHUB_REF: "refs/heads/main" }), /only inside a GitHub Actions run/);
  assert.throws(() => validateTenantHttpAdminUrl(validUrl, { ...actionsEnv, GITHUB_REPOSITORY: "someone/else" }), /only inside a GitHub Actions run/);
});

test("rejects remote, aliased, wrong-port, wrong-database and wrong-credential URLs", () => {
  for (const url of [
    validUrl.replace("127.0.0.1", "db.example.com"), validUrl.replace("127.0.0.1", "localhost"),
    validUrl.replace(":5432/", ":5433/"), validUrl.replace("/aiws", "/production"),
    validUrl.replace("postgres:", "other:"), validUrl.replace("c0reTenantHttpAcc", "wrong-password"),
    validUrl + "?sslmode=require"
  ]) assert.throws(() => validateTenantHttpAdminUrl(url, actionsEnv));
});

test("requires an empty, fresh, writable PostgreSQL 16 or 17 database owned by postgres", () => {
  assert.equal(assertDisposableTenantHttpDatabaseIdentity(identity(), "aiws").major, 16);
  assert.equal(assertDisposableTenantHttpDatabaseIdentity(identity({ server_version_num: "170012" }), "aiws").major, 17);
  const forbidden = [
    identity({ database_name: "production" }), identity({ role_name: "app", role_is_superuser: false }),
    identity({ database_owner: "app" }), identity({ server_port: 5433 }), identity({ in_recovery: true }),
    identity({ user_table_count: 1 }), identity({ server_version_num: "150000" }),
    identity({ postmaster_started_at: new Date(Date.now() - 2 * 60 * 60 * 1000) }),
    identity({ postmaster_started_at: new Date(Date.now() + 60_000) })
  ];
  for (const candidate of forbidden) assert.throws(() => assertDisposableTenantHttpDatabaseIdentity(candidate, "aiws"));
});

test("isolated database identifiers are generated and safely quoted", () => {
  const name = createTenantHttpDatabaseName(123, "12345678-1234-1234-1234-123456789abc");
  assert.equal(name, "aiws_core_e2e_123_12345678123412341234123456789abc");
  assert.equal(quoteTenantHttpDatabaseIdentifier(name), '"' + name + '"');
  assert.throws(() => quoteTenantHttpDatabaseIdentifier('aiws"; DROP DATABASE aiws;--'));
  assert.equal(new URL(tenantHttpDatabaseUrl(validUrl, name)).pathname, "/" + name);
});
