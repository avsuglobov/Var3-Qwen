import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assertTenantHttpDatabase, validateTenantHttpConnection } from "./tenant-http-db-safety.mjs";

const branch = "design/DESIGN-FINDING2-WS-PAY-20261229";
const nonce = "a".repeat(64);
const database = "aiws_t_23456789_2_tenant_http_" + nonce.slice(0, 12);
const runtimeRole = "aiws_runtime_" + nonce.slice(0, 12);
const url = `postgresql://${runtimeRole}:runtime-secret@127.0.0.1:5432/${database}`;

function context(overrides = {}) {
  return {
    GITHUB_ACTIONS: "true",
    GITHUB_REPOSITORY: "avsuglobov/Var3-Qwen",
    GITHUB_RUN_ID: "123456789",
    GITHUB_RUN_ATTEMPT: "2",
    GITHUB_JOB: "http-tenant-acceptance",
    GITHUB_EVENT_NAME: "push",
    GITHUB_REF: "refs/heads/" + branch,
    GITHUB_BASE_REF: "",
    GITHUB_HEAD_REF: "",
    PG_HARNESS_SUITE: "tenant-http",
    PG_HARNESS_EXPECTED_PG: "16",
    PG_HARNESS_CLUSTER_ADMIN: "0",
    PG_HARNESS_DATABASE: database,
    PG_HARNESS_NONCE: nonce,
    PG_HARNESS_CLUSTER_ID: "7420012345678901234",
    TEST_DATABASE_URL: url,
    DATABASE_URL: url,
    ...overrides
  };
}

test("accepts only the active DESIGN branch push and its PR to main", () => {
  assert.equal(validateTenantHttpConnection(url, context()).database, database);
  assert.equal(validateTenantHttpConnection(url, context({
    GITHUB_EVENT_NAME: "pull_request",
    GITHUB_REF: "refs/pull/168/merge",
    GITHUB_BASE_REF: "main",
    GITHUB_HEAD_REF: branch
  })).database, database);
});

test("rejects deleted legacy refs, unrelated branches, wrong PR base and missing event identity", () => {
  const invalid = [
    { GITHUB_REF: "refs/heads/core/CORE-GHA-E2E-20261228" },
    { GITHUB_REF: "refs/heads/main" },
    { GITHUB_EVENT_NAME: "pull_request", GITHUB_REF: "refs/pull/168/merge", GITHUB_BASE_REF: "main", GITHUB_HEAD_REF: "feature/other" },
    { GITHUB_EVENT_NAME: "pull_request", GITHUB_REF: "refs/pull/168/merge", GITHUB_BASE_REF: "release", GITHUB_HEAD_REF: branch },
    { GITHUB_EVENT_NAME: "workflow_dispatch", GITHUB_REF: "refs/heads/" + branch }
  ];
  for (const overrides of invalid) assert.throws(() => validateTenantHttpConnection(url, context(overrides)));
  assert.throws(() => validateTenantHttpConnection(url, context({ GITHUB_ACTIONS: "false" })));
  assert.throws(() => validateTenantHttpConnection(url, context({ GITHUB_REPOSITORY: "other/repo" })));
  assert.throws(() => validateTenantHttpConnection(url, context({ GITHUB_JOB: "full-quality" })));
});

test("rejects remote, wrong database/user/password/port, query overrides and mismatched env URLs", () => {
  const env = context();
  for (const candidate of [
    url.replace("127.0.0.1", "db.example.com"),
    url.replace("/" + database, "/production"),
    url.replace(runtimeRole, "postgres"),
    url.replace("runtime-secret", ""),
    url.replace(":5432/", ":5433/"),
    url + "?sslmode=require"
  ]) assert.throws(() => validateTenantHttpConnection(candidate, env));
  assert.throws(() => validateTenantHttpConnection(url, { ...env, DATABASE_URL: "postgresql://localhost/other" }));
});

test("rejects incomplete ownership identity and non-16/17 expected versions", () => {
  assert.throws(() => validateTenantHttpConnection(url, context({ PG_HARNESS_NONCE: "short" })));
  assert.throws(() => validateTenantHttpConnection(url, context({ PG_HARNESS_EXPECTED_PG: "15" })));
  assert.throws(() => validateTenantHttpConnection(url, context({ PG_HARNESS_CLUSTER_ADMIN: "1" })));
  assert.throws(() => validateTenantHttpConnection(url, context({ PG_HARNESS_DATABASE: "production" })));
});

test("verifies live database identity and the exact run-owned marker before destructive SQL", async () => {
  const env = context();
  let calls = 0;
  const pool = {
    async query() {
      calls += 1;
      if (calls === 1) return { rows: [{
        database, username: runtimeRole, version_num: "160016", database_owner: runtimeRole,
        server_port: 5432, in_recovery: false, database_oid: "24576"
      }] };
      return { rows: [{
        system_identifier: env.PG_HARNESS_CLUSTER_ID, database_oid: "24576",
        database_name: database, workflow_run_id: env.GITHUB_RUN_ID,
        workflow_run_attempt: env.GITHUB_RUN_ATTEMPT, suite_id: "tenant-http", nonce
      }] };
    }
  };
  assert.equal(await assertTenantHttpDatabase(pool, env), database);
  assert.equal(calls, 2);
});

test("rejects foreign run markers and wrong live server identity", async () => {
  const env = context();
  for (const [identity, marker] of [
    [{ database, username: runtimeRole, version_num: "170001", database_owner: runtimeRole, server_port: 5432, in_recovery: false, database_oid: "24576" },
      [{ system_identifier: env.PG_HARNESS_CLUSTER_ID, database_oid: "24576", database_name: database, workflow_run_id: env.GITHUB_RUN_ID, workflow_run_attempt: env.GITHUB_RUN_ATTEMPT, suite_id: "tenant-http", nonce }]],
    [{ database, username: runtimeRole, version_num: "160016", database_owner: runtimeRole, server_port: 5432, in_recovery: false, database_oid: "24576" },
      [{ system_identifier: env.PG_HARNESS_CLUSTER_ID, database_oid: "24576", database_name: database, workflow_run_id: "123456788", workflow_run_attempt: env.GITHUB_RUN_ATTEMPT, suite_id: "tenant-http", nonce }]]
  ]) {
    let calls = 0;
    const pool = { async query() { calls += 1; return calls === 1 ? { rows: [identity] } : { rows: marker }; } };
    await assert.rejects(() => assertTenantHttpDatabase(pool, env));
  }
});

test("workflow requires real-HTTP on active push/PR events and never accepts skipped on them", () => {
  const workflow = readFileSync(new URL("../../../../.github/workflows/core-hosted-e2e.yml", import.meta.url), "utf8");
  assert.ok(workflow.includes("github.event_name == 'push'"));
  assert.ok(workflow.includes("github.event_name == 'pull_request'"));
  assert.ok(workflow.includes("HTTP_TENANT_REQUIRED"));
  assert.ok(workflow.includes('test "$HTTP_TENANT_RESULT" = success'));
  assert.ok(!workflow.includes("refs/heads/core/CORE-GHA-E2E-20261228"));
});
