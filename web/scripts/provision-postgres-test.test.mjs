import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { assertExpectedPostgresMajor, validateProvisioningTarget } from "./postgres-provisioning-safety.mjs";

const entrypoint = fileURLToPath(new URL("./provision-postgres-test.mjs", import.meta.url));
const workflow = readFileSync(new URL("../../.github/workflows/core-hosted-e2e.yml", import.meta.url), "utf8");

function count(text) {
  return workflow.split(text).length - 1;
}
function context(job, suite, major = "16", password = "job-local-password", overrides = {}) {
  return {
    GITHUB_ACTIONS: "true",
    GITHUB_REPOSITORY: "avsuglobov/Var3-Qwen",
    GITHUB_JOB: job,
    GITHUB_RUN_ID: "123456789",
    GITHUB_RUN_ATTEMPT: "2",
    GITHUB_ENV: "/tmp/github-env",
    PG_HARNESS_SUITE: suite,
    PG_HARNESS_EXPECTED_PG: major,
    PG_HARNESS_EXPECTED_ADMIN_PASSWORD: password,
    ...overrides
  };
}

test("CORE provisioning entrypoint and safety module resolve from the web working directory", () => {
  assert.equal(existsSync(entrypoint), true);
  assert.equal(existsSync(new URL("./postgres-provisioning-safety.mjs", import.meta.url)), true);
  assert.equal(count("run: node scripts/provision-postgres-test.mjs"), 4);
  assert.equal(count("run: npm run test:postgres-provisioning"), 4);
  assert.ok(count("working-directory: web") >= 4);
  assert.ok(workflow.includes("Grant app_login CONNECT on the isolated TXCORE database"));
  assert.ok(workflow.includes("GRANT CONNECT ON DATABASE"));
});

test("Tenant and TXCORE jobs supply job-scoped PostgreSQL credentials and matrix major", () => {
  const matrix = "$" + "{{ matrix.pg }}";
  const runId = "$" + "{{ github.run_id }}";
  const attempt = "$" + "{{ github.run_attempt }}";
  const scopedPassword = "pg-harness-" + runId + "-" + attempt + "-pg" + matrix;
  assert.equal(count("PG_HARNESS_EXPECTED_PG: " + matrix), 4);
  assert.equal(count("PG_HARNESS_EXPECTED_ADMIN_PASSWORD: " + scopedPassword), 4);
  assert.equal(count("POSTGRES_PASSWORD: " + scopedPassword), 4);
});

test("accepts only the two approved job/suite pairs on authenticated loopback PG16/PG17", () => {
  for (const [job, suite] of [["tenant-postgres", "postgres-tenancy"], ["txcore-cluster", "txcore-postgres"], ["saas-postgres", "saas-postgres"], ["http-tenant-acceptance", "tenant-http"]]) {
    for (const major of ["16", "17"]) {
      const env = context(job, suite, major);
      const target = validateProvisioningTarget(
        "postgresql://postgres:job-local-password@127.0.0.1:5432/postgres",
        env
      );
      assert.equal(target.adminUrl.hostname, "127.0.0.1");
      assert.equal(target.expectedMajor, Number(major));
    }
  }
});

test("fails closed for remote, wrong database, wrong credentials, wrong job/suite and invalid identity", () => {
  const env = context("tenant-postgres", "postgres-tenancy");
  for (const dsn of [
    "postgresql://postgres:pw@db.example.com:5432/postgres",
    "postgresql://postgres:pw@127.0.0.1:5432/production",
    "postgresql://app:pw@127.0.0.1:5432/postgres",
    "postgresql://postgres@127.0.0.1:5432/postgres",
    "postgresql://postgres:pw@127.0.0.1:5433/postgres",
    "postgresql://postgres:pw@127.0.0.1:5432/postgres?sslmode=require",
    "https://postgres:pw@127.0.0.1:5432/postgres"
  ]) {
    assert.throws(() => validateProvisioningTarget(dsn, env));
  }
  assert.throws(() => validateProvisioningTarget("postgresql://postgres:job-local-password@127.0.0.1:5432/postgres",
    context("full-quality", "postgres-tenancy")));
  assert.throws(() => validateProvisioningTarget("postgresql://postgres:job-local-password@127.0.0.1:5432/postgres",
    context("tenant-postgres", "txcore-postgres")));
  assert.throws(() => validateProvisioningTarget("postgresql://postgres:job-local-password@127.0.0.1:5432/postgres",
    context("tenant-postgres", "postgres-tenancy", "15")));
  assert.throws(() => validateProvisioningTarget("postgresql://postgres:job-local-password@127.0.0.1:5432/postgres",
    context("tenant-postgres", "postgres-tenancy", "16", "job-local-password", { GITHUB_ACTIONS: "false" })));
});

test("rejects unsupported PostgreSQL server majors and matrix mismatches", () => {
  assert.equal(assertExpectedPostgresMajor("160016", 16), 16);
  assert.equal(assertExpectedPostgresMajor("170012", 17), 17);
  assert.throws(() => assertExpectedPostgresMajor("150000", 16), /matrix job/);
  assert.throws(() => assertExpectedPostgresMajor("170012", 16), /matrix job/);
  assert.throws(() => assertExpectedPostgresMajor("not-a-version", 17), /matrix job/);
});

test("Tenant provisioning is compatible with this branch's single-pool migration driver", () => {
  const source = readFileSync(entrypoint, "utf8");
  assert.ok(source.includes('"CREATE DATABASE " + quoteIdent(database) + " OWNER " + quoteIdent(runtimeRole)'));
  assert.ok(source.includes("values.TEST_DATABASE_URL = runtimeUrl"));
  assert.ok(source.includes("values.DATABASE_URL = runtimeUrl"));
  assert.equal(source.includes("AIWS_PG_MIGRATION_URL"), false);
});

test("SaaS PostgreSQL acceptance includes every required integration suite and a no-skip report gate", () => {
  for (const file of [
    "saas-schema-bootstrap.test.ts",
    "saas-foundation-postgres.integration.test.ts",
    "saas-commercial-runtime-postgres.integration.test.ts",
    "tenant-lifecycle-postgres.integration.test.ts",
    "saas-ai-credit-runtime-postgres.integration.test.ts"
  ]) assert.ok(workflow.includes(file), `missing required suite: ${file}`);
  assert.ok(workflow.includes("assert-vitest-no-skips.mjs"));
  assert.ok(workflow.includes("SAAS_RESULT: ${{ needs.saas-postgres.result }}"));
});

test("Real-HTTP is mandatory on the active DESIGN push and PR-to-main contexts", () => {
  assert.ok(workflow.includes("github.event_name == 'push'"));
  assert.ok(workflow.includes("github.event_name == 'pull_request'"));
  assert.ok(workflow.includes("github.head_ref == 'design/DESIGN-FINDING2-WS-PAY-20261229'"));
  assert.ok(workflow.includes("github.base_ref == 'main'"));
  assert.ok(workflow.includes("HTTP_TENANT_REQUIRED"));
  assert.ok(workflow.includes('test "$HTTP_TENANT_RESULT" = success'));
  assert.ok(workflow.includes("tenant-http-db-safety.test.mjs"));
  assert.ok(!workflow.includes("refs/heads/core/CORE-GHA-E2E-20261228"));
});
