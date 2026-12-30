const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);
const ALLOWED_JOB_SUITES = new Map([
  ["tenant-postgres", new Set(["postgres-tenancy"])],
  ["txcore-cluster", new Set(["txcore-postgres"])],
  ["saas-postgres", new Set(["saas-postgres"])],
  ["http-tenant-acceptance", new Set(["tenant-http"])]
]);

export function validateProvisioningTarget(adminDsn, env = process.env) {
  const job = String(env.GITHUB_JOB ?? "");
  const suite = String(env.PG_HARNESS_SUITE ?? "");
  if (env.GITHUB_ACTIONS !== "true" ||
      env.GITHUB_REPOSITORY !== "avsuglobov/Var3-Qwen" ||
      !/^\d+$/.test(String(env.GITHUB_RUN_ID ?? "")) ||
      !/^\d+$/.test(String(env.GITHUB_RUN_ATTEMPT ?? "")) ||
      !env.GITHUB_ENV ||
      !ALLOWED_JOB_SUITES.get(job)?.has(suite)) {
    throw new Error("PostgreSQL harness provisioning requires an approved repository/job/suite GitHub Actions identity");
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
  if (!Number.isInteger(numericVersion) ||
      ![16, 17].includes(actualMajor) ||
      actualMajor !== Number(expectedMajor)) {
    throw new Error("PostgreSQL harness server major does not match the approved matrix job");
  }
  return actualMajor;
}
