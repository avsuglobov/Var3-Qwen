import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { assertExpectedPostgresMajor, validateProvisioningTarget } from "./postgres-provisioning-safety.mjs";

const entrypoint = fileURLToPath(new URL("./provision-postgres-test.mjs", import.meta.url));
const workflow = readFileSync(new URL("../../.github/workflows/core-hosted-e2e.yml", import.meta.url), "utf8");
const ciWorkflow = readFileSync(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8");
const migrationsWorkflow = readFileSync(new URL("../../.github/workflows/w01-migrations.yml", import.meta.url), "utf8");
const w4Workflow = readFileSync(new URL("../../.github/workflows/w4-txcore-postgres.yml", import.meta.url), "utf8");

function context(overrides = {}) {
  return {
    GITHUB_ACTIONS: "true",
    GITHUB_REPOSITORY: "avsuglobov/Var3-Qwen",
    GITHUB_JOB: "tenant-postgres",
    GITHUB_RUN_ID: "123456789",
    GITHUB_RUN_ATTEMPT: "2",
    GITHUB_ENV: "/tmp/github-env",
    PG_HARNESS_SUITE: "postgres-tenancy",
    PG_HARNESS_EXPECTED_PG: "16",
    PG_HARNESS_EXPECTED_ADMIN_PASSWORD: "job-local-password",
    ...overrides
  };
}

test("CORE workflow provisioning entrypoint exists and is invoked before all live PostgreSQL suites", () => {
  assert.equal(existsSync(entrypoint), true, "web/scripts/provision-postgres-test.mjs must resolve from the workflow working directory");
  assert.match(workflow, /run: node scripts\/provision-postgres-test\.mjs/g);
  assert.match(workflow, /run: npm run test:postgres-provisioning/g);
  assert.equal((workflow.match(/run: node scripts\/provision-postgres-test\.mjs/g) ?? []).length, 3);
  assert.equal((workflow.match(/run: npm run test:postgres-provisioning/g) ?? []).length, 2);
});

test("accepts only the job-local PostgreSQL service for the approved PG16/PG17 matrix", () => {
  for (const major of ["16", "17"]) {
    const env = context({ PG_HARNESS_EXPECTED_PG: major });
    const target = validateProvisioningTarget(
      "postgresql://postgres:job-local-password@127.0.0.1:5432/postgres",
      env
    );
    assert.equal(target.adminUrl.hostname, "127.0.0.1");
    assert.equal(target.expectedMajor, Number(major));
  }
});

test("fails closed for remote, wrong database, user, password, port, query, and protocol", () => {
  const env = context();
  const invalid = [
    "postgresql://postgres:pw@db.example.com:5432/postgres",
    "postgresql://postgres:pw@127.0.0.1:5432/production",
    "postgresql://app:pw@127.0.0.1:5432/postgres",
    "postgresql://postgres@127.0.0.1:5432/postgres",
    "postgresql://postgres:pw@127.0.0.1:5433/postgres",
    "postgresql://postgres:pw@127.0.0.1:5432/postgres?sslmode=require",
    "https://postgres:pw@127.0.0.1:5432/postgres"
  ];
  for (const dsn of invalid) {
    assert.throws(() => validateProvisioningTarget(dsn, env));
  }
});

test("fails closed for missing or foreign GitHub identity, job, suite, and unsupported matrix version", () => {
  const dsn = "postgresql://postgres:pw@127.0.0.1:5432/postgres";
  for (const patch of [
    { GITHUB_ACTIONS: "false" },
    { GITHUB_REPOSITORY: "someone-else/repo" },
    { GITHUB_JOB: "full-quality" },
    { GITHUB_RUN_ID: "" },
    { GITHUB_RUN_ATTEMPT: "" },
    { GITHUB_ENV: "" },
    { PG_HARNESS_SUITE: "production" },
    { PG_HARNESS_EXPECTED_PG: "15" },
    { PG_HARNESS_EXPECTED_PG: "" }
  ]) {
    assert.throws(() => validateProvisioningTarget(dsn, context(patch)));
  }
});


test("accepts every registered isolated harness job/suite pair with explicit matrix identity", () => {
  const pairs = [
    ["tenant-postgres", "postgres-tenancy"],
    ["txcore-cluster", "txcore-postgres"],
    ["outbound-outbox-postgres", "tenant-lifecycle"],
    ...["postgres-tenancy", "postgres-reliability", "postgres-migrations-concurrency", "postgres-blob-gc",
      "tac-keys", "saas-schema-bootstrap", "saas-foundation", "tenant-lifecycle",
      "saas-ai-credit-runtime", "saas-commercial-runtime"].map((suite) => ["postgres-safe-harness", suite]),
    ...["postgres-tenancy", "postgres-reliability", "postgres-migrations-concurrency", "postgres-blob-gc"].map((suite) => ["migrations", suite]),
    ...["tenant-lifecycle", "saas-foundation", "saas-ai-credit-runtime", "saas-commercial-runtime", "txcore-postgres"].map((suite) => ["txcore-postgres", suite])
  ];
  for (const [job, suite] of pairs) {
    const env = context({ GITHUB_JOB: job, PG_HARNESS_SUITE: suite });
    const target = validateProvisioningTarget(
      "postgresql://postgres:job-local-password@127.0.0.1:5432/postgres",
      env
    );
    assert.equal(target.expectedMajor, 16, `${job}/${suite}`);
  }
});

test("every workflow caller supplies an exact per-job password and expected PostgreSQL major", () => {
  for (const [name, source] of [
    ["CORE", workflow], ["CI", ciWorkflow], ["W-0.1", migrationsWorkflow], ["W-4", w4Workflow]
  ]) {
    assert.match(source, /PG_HARNESS_EXPECTED_PG:/, `${name} must pass expected matrix major`);
    assert.match(source, /PG_HARNESS_EXPECTED_ADMIN_PASSWORD:/, `${name} must pass expected admin password`);
    assert.match(source, /POSTGRES_PASSWORD: pg-harness-/,
      `${name} must use a job-scoped ephemeral service password`);
  }
});

test("rejects unsupported PostgreSQL server majors and matrix mismatches", () => {
  assert.equal(assertExpectedPostgresMajor("160012", 16), 16);
  assert.equal(assertExpectedPostgresMajor("170012", 17), 17);
  assert.throws(() => assertExpectedPostgresMajor("150000", 16), /matrix job/);
  assert.throws(() => assertExpectedPostgresMajor("170012", 16), /matrix job/);
  assert.throws(() => assertExpectedPostgresMajor("not-a-version", 17), /matrix job/);
});
