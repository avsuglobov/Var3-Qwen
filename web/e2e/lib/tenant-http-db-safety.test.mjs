import test from "node:test";
import assert from "node:assert/strict";
import {
  assertDisposableTenantHttpDatabaseIdentity,
  assertTenantHttpAcceptanceResult,
  createTenantHttpDatabaseName,
  isTenantHttpAcceptanceRequired,
  quoteTenantHttpDatabaseIdentifier,
  tenantHttpDatabaseUrl,
  validateTenantHttpAdminUrl
} from "./tenant-http-db-safety.mjs";

const baseEnv = {
  GITHUB_ACTIONS: "true",
  GITHUB_RUN_ID: "98765432101",
  GITHUB_RUN_ATTEMPT: "2",
  GITHUB_JOB: "http-tenant-acceptance",
  GITHUB_REPOSITORY: "avsuglobov/Var3-Qwen",
  TENANT_HTTP_EXPECTED_PG: "16"
};
const pushEnv = { ...baseEnv, GITHUB_EVENT_NAME: "push", GITHUB_REF: "refs/heads/main" };
const prEnv = {
  ...baseEnv,
  GITHUB_EVENT_NAME: "pull_request",
  GITHUB_REF: "refs/pull/42/merge",
  GITHUB_BASE_REF: "main",
  GITHUB_HEAD_REF: "core/CORE-REAL-HTTP-TENANT-ACCEPTANCE-20261229",
  TENANT_HTTP_PR_BASE_REPOSITORY: "avsuglobov/Var3-Qwen",
  TENANT_HTTP_PR_HEAD_REPOSITORY: "avsuglobov/Var3-Qwen"
};
const servicePassword = (env) =>
  `tenant-http-${env.GITHUB_RUN_ID}-${env.GITHUB_RUN_ATTEMPT}-pg${env.TENANT_HTTP_EXPECTED_PG}`;
const validUrlFor = (env) =>
  `postgresql://postgres:${servicePassword(env)}@127.0.0.1:5432/aiws`;

function identity(overrides = {}) {
  return {
    database_name: "aiws", role_name: "postgres", server_version_num: "160010",
    server_port: 5432, postmaster_started_at: new Date(Date.now() - 5 * 60 * 1000),
    in_recovery: false, role_is_superuser: true, database_owner: "postgres",
    user_table_count: 0, ...overrides
  };
}

test("required-gate rejects skipped/cancelled/failed HTTP acceptance on required events", () => {
  assert.doesNotThrow(() => assertTenantHttpAcceptanceResult("success", true));
  for (const result of ["skipped", "cancelled", "failure", "neutral", "queued", "in_progress"]) {
    assert.throws(() => assertTenantHttpAcceptanceResult(result, true), /expected success/);
  }
});

test("non-acceptance events explicitly require the HTTP job to be skipped", () => {
  assert.doesNotThrow(() => assertTenantHttpAcceptanceResult("skipped", false));
  for (const result of ["success", "cancelled", "failure", "neutral"]) {
    assert.throws(() => assertTenantHttpAcceptanceResult(result, false), /expected skipped/);
  }
});

test("requires explicit TEST_DATABASE_URL; DATABASE_URL alone is not accepted", () => {
  assert.throws(() => validateTenantHttpAdminUrl(undefined, { ...pushEnv, DATABASE_URL: validUrlFor(pushEnv) }), /explicit TEST_DATABASE_URL/);
});

test("accepts main, CORE and security pushes plus same-repository CORE/security pull requests", () => {
  assert.equal(validateTenantHttpAdminUrl(validUrlFor(pushEnv), pushEnv).hostname, "127.0.0.1");
  const corePush = { ...pushEnv, GITHUB_REF: "refs/heads/core/CORE-REAL-HTTP-TENANT-ACCEPTANCE-20261229" };
  assert.equal(isTenantHttpAcceptanceRequired(corePush), true);
  assert.equal(validateTenantHttpAdminUrl(validUrlFor(corePush), corePush).hostname, "127.0.0.1");
  const securityPush = { ...pushEnv, GITHUB_REF: "refs/heads/security/ASYNC-TENANT-ISOLATION-20270101" };
  assert.equal(isTenantHttpAcceptanceRequired(securityPush), true);
  assert.equal(validateTenantHttpAdminUrl(validUrlFor(securityPush), securityPush).hostname, "127.0.0.1");
  assert.equal(isTenantHttpAcceptanceRequired(prEnv), true);
  assert.equal(validateTenantHttpAdminUrl(validUrlFor(prEnv), prEnv).hostname, "127.0.0.1");
  const securityHeadPr = { ...prEnv, GITHUB_HEAD_REF: "security/ASYNC-TENANT-ISOLATION-20270101" };
  assert.equal(isTenantHttpAcceptanceRequired(securityHeadPr), true);
  assert.equal(validateTenantHttpAdminUrl(validUrlFor(securityHeadPr), securityHeadPr).hostname, "127.0.0.1");
  const coreBasePr = { ...prEnv, GITHUB_BASE_REF: "core/CORE-AUDIT-008-009-REMEDIATION-20261229" };
  assert.equal(isTenantHttpAcceptanceRequired(coreBasePr), true);
});

test("rejects unrelated refs, events, PR merge-ref mismatches and foreign repositories", () => {
  assert.equal(isTenantHttpAcceptanceRequired({ ...pushEnv, GITHUB_REF: "refs/heads/feature/unrelated" }), false);
  assert.equal(isTenantHttpAcceptanceRequired({ ...pushEnv, GITHUB_EVENT_NAME: "workflow_dispatch" }), false);
  assert.equal(isTenantHttpAcceptanceRequired({ ...prEnv, GITHUB_REF: "refs/heads/core/branch" }), false);
  assert.equal(isTenantHttpAcceptanceRequired({ ...prEnv, GITHUB_BASE_REF: "release/1" }), false);
  assert.equal(isTenantHttpAcceptanceRequired({ ...prEnv, GITHUB_HEAD_REF: "feature/unrelated" }), false);
  assert.equal(isTenantHttpAcceptanceRequired({ ...prEnv, TENANT_HTTP_PR_BASE_REPOSITORY: "someone/else" }), false);
  assert.equal(isTenantHttpAcceptanceRequired({ ...prEnv, TENANT_HTTP_PR_HEAD_REPOSITORY: "someone/else" }), false);
  for (const env of [
    { ...pushEnv, GITHUB_ACTIONS: "false" },
    { ...pushEnv, GITHUB_RUN_ID: "" },
    { ...pushEnv, GITHUB_RUN_ATTEMPT: "NaN" },
    { ...pushEnv, GITHUB_JOB: "tenant-postgres" },
    { ...pushEnv, GITHUB_REPOSITORY: "someone/else" },
    { ...pushEnv, TENANT_HTTP_EXPECTED_PG: "15" },
    { GITHUB_ACTIONS: "true" }
  ]) assert.throws(() => validateTenantHttpAdminUrl(validUrlFor(pushEnv), env));
});

test("requires the exact per-run, per-attempt and per-matrix PostgreSQL service URL", () => {
  assert.equal(validateTenantHttpAdminUrl(validUrlFor(pushEnv), pushEnv).pathname, "/aiws");
  const changedAttempt = { ...pushEnv, GITHUB_RUN_ATTEMPT: "3" };
  assert.throws(() => validateTenantHttpAdminUrl(validUrlFor(pushEnv), changedAttempt), /job's disposable service identity/);
  const changedMatrix = { ...pushEnv, TENANT_HTTP_EXPECTED_PG: "17" };
  assert.throws(() => validateTenantHttpAdminUrl(validUrlFor(pushEnv), changedMatrix), /job's disposable service identity/);
  for (const url of [
    validUrlFor(pushEnv).replace("127.0.0.1", "db.example.com"),
    validUrlFor(pushEnv).replace("127.0.0.1", "localhost"),
    validUrlFor(pushEnv).replace(":5432/", ":5433/"),
    validUrlFor(pushEnv).replace("/aiws", "/production"),
    validUrlFor(pushEnv).replace("postgres:", "other:"),
    validUrlFor(pushEnv).replace(servicePassword(pushEnv), "wrong-password"),
    validUrlFor(pushEnv) + "?sslmode=require"
  ]) assert.throws(() => validateTenantHttpAdminUrl(url, pushEnv));
});

test("requires an empty, fresh PostgreSQL 16/17 database matching the matrix job", () => {
  assert.equal(assertDisposableTenantHttpDatabaseIdentity(identity(), "aiws", Date.now(), 16).major, 16);
  assert.equal(assertDisposableTenantHttpDatabaseIdentity(identity({ server_version_num: "170012" }), "aiws", Date.now(), 17).major, 17);
  const forbidden = [
    identity({ database_name: "production" }),
    identity({ role_name: "app", role_is_superuser: false }),
    identity({ database_owner: "app" }),
    identity({ server_port: 5433 }),
    identity({ in_recovery: true }),
    identity({ user_table_count: 1 }),
    identity({ server_version_num: "150000" }),
    identity({ postmaster_started_at: new Date(Date.now() - 2 * 60 * 60 * 1000) }),
    identity({ postmaster_started_at: new Date(Date.now() + 60_000) })
  ];
  for (const candidate of forbidden) assert.throws(() => assertDisposableTenantHttpDatabaseIdentity(candidate, "aiws"));
  assert.throws(() => assertDisposableTenantHttpDatabaseIdentity(identity({ server_version_num: "170012" }), "aiws", Date.now(), 16), /does not match this matrix job/);
});

test("isolated database identifiers are generated and safely quoted", () => {
  const name = createTenantHttpDatabaseName(123, "12345678-1234-1234-1234-123456789abc");
  assert.equal(name, "aiws_core_e2e_123_12345678123412341234123456789abc");
  assert.equal(quoteTenantHttpDatabaseIdentifier(name), '"' + name + '"');
  assert.throws(() => quoteTenantHttpDatabaseIdentifier('aiws"; DROP DATABASE aiws;--'));
  assert.equal(new URL(tenantHttpDatabaseUrl(validUrlFor(pushEnv), name)).pathname, "/" + name);
});
