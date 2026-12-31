const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);
const ALLOWED_JOBS = new Set(["tenant-postgres", "txcore-cluster", "outbound-outbox-postgres", "postgres-safe-harness", "migrations", "txcore-postgres"]);
const ALLOWED_SUITES = new Set([
  "postgres-tenancy", "postgres-reliability", "postgres-migrations-concurrency",
  "postgres-blob-gc", "tac-keys", "saas-schema-bootstrap", "saas-foundation",
  "tenant-lifecycle", "saas-ai-credit-runtime", "saas-commercial-runtime", "txcore-postgres"
]);

export function validateProvisioningTarget(adminDsn, env = process.env) {
  if (env.GITHUB_ACTIONS !== "true" ||
      env.GITHUB_REPOSITORY !== "avsuglobov/Var3-Qwen" ||
      !/^\d+$/.test(String(env.GITHUB_RUN_ID ?? "")) ||
      !/^\d+$/.test(String(env.GITHUB_RUN_ATTEMPT ?? "")) ||
      !env.GITHUB_ENV ||
      !ALLOWED_JOBS.has(String(env.GITHUB_JOB ?? ""))) {
    throw new Error("PostgreSQL harness provisioning requires an approved repository/job GitHub Actions identity");
  }
  if (!ALLOWED_SUITES.has(String(env.PG_HARNESS_SUITE ?? ""))) {
    throw new Error("PostgreSQL harness provisioning suite is not allowlisted");
  }
  const expectedMajor = Number(env.PG_HARNESS_EXPECTED_PG);
  if (![16, 17].includes(expectedMajor)) {
    throw new Error("PostgreSQL harness provisioning requires expected PostgreSQL major 16 or 17");
  }
  let url;
  try {
    url = new URL(adminDsn);
  } catch {
    throw new Error("PostgreSQL harness admin DSN is malformed");
  }
  if (!["postgresql:", "postgres:"].includes(url.protocol) ||
      !LOOPBACK_HOSTS.has(url.hostname) ||
      url.port !== "5432" ||
      decodeURIComponent(url.username) !== "postgres" ||
      !url.password ||
      decodeURIComponent(url.password) !== String(env.PG_HARNESS_EXPECTED_ADMIN_PASSWORD ?? "") ||
      url.pathname !== "/postgres" ||
      url.search !== "" ||
      url.hash !== "") {
    throw new Error("Refusing to provision outside the authenticated job-local PostgreSQL service");
  }
  return { adminUrl: url, expectedMajor };
}

export function assertExpectedPostgresMajor(serverVersionNum, expectedMajor) {
  const numericVersion = Number(serverVersionNum);
  const actualMajor = Math.floor(numericVersion / 10000);
  if (!Number.isInteger(numericVersion) || ![16, 17].includes(actualMajor) ||
      actualMajor !== Number(expectedMajor)) {
    throw new Error("PostgreSQL harness server major does not match the approved matrix job");
  }
  return actualMajor;
}
