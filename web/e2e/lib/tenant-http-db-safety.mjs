const EXPECTED_REPOSITORY = "avsuglobov/Var3-Qwen";
const EXPECTED_ADMIN = Object.freeze({
  protocol: "postgresql:",
  hostname: "127.0.0.1",
  port: "5432",
  username: "postgres",
  database: "aiws"
});

const isAllowedAcceptanceBranch = (value) =>
  typeof value === "string" &&
  /^(?:core|security)\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(value) &&
  !value.includes("..") &&
  !value.endsWith("/");

export function isTenantHttpAcceptanceRequired(context = {}) {
  const eventName = context.GITHUB_EVENT_NAME;
  const ref = context.GITHUB_REF;
  if (eventName === "push") {
    return ref === "refs/heads/main" ||
      (typeof ref === "string" && ref.startsWith("refs/heads/") && isAllowedAcceptanceBranch(ref.slice("refs/heads/".length)));
  }
  if (eventName === "pull_request") {
    const baseAllowed = context.GITHUB_BASE_REF === "main" || isAllowedAcceptanceBranch(context.GITHUB_BASE_REF);
    const headAllowed = isAllowedAcceptanceBranch(context.GITHUB_HEAD_REF);
    return /^refs\/pull\/\d+\/merge$/.test(String(ref ?? "")) &&
      baseAllowed && headAllowed &&
      context.TENANT_HTTP_PR_BASE_REPOSITORY === EXPECTED_REPOSITORY &&
      context.TENANT_HTTP_PR_HEAD_REPOSITORY === EXPECTED_REPOSITORY;
  }
  return false;
}

function expectedServicePassword(env) {
  return `tenant-http-${env.GITHUB_RUN_ID}-${env.GITHUB_RUN_ATTEMPT}-pg${env.TENANT_HTTP_EXPECTED_PG}`;
}

export const TENANT_HTTP_DATABASE_IDENTITY_SQL = [
  "SELECT",
  "  current_database() AS database_name,",
  "  current_user AS role_name,",
  "  current_setting('server_version_num') AS server_version_num,",
  "  inet_server_port() AS server_port,",
  "  pg_postmaster_start_time() AS postmaster_started_at,",
  "  pg_is_in_recovery() AS in_recovery,",
  "  (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS role_is_superuser,",
  "  (SELECT owner.rolname FROM pg_database d JOIN pg_roles owner ON owner.oid = d.datdba WHERE d.datname = current_database()) AS database_owner,",
  "  (SELECT count(*)::int FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema') AND schemaname NOT LIKE 'pg_toast%') AS user_table_count"
].join("\n");

export function assertTenantHttpAcceptanceResult(result, required) {
  const expected = required === true ? "success" : "skipped";
  if (result !== expected) {
    throw new Error(`required-gate: HTTP Tenant acceptance expected ${expected}, received ${result}`);
  }
  return true;
}

export function validateTenantHttpAdminUrl(rawUrl, env = process.env) {
  if (typeof rawUrl !== "string" || rawUrl.trim() === "") {
    throw new Error("tenant-http safety: explicit TEST_DATABASE_URL is required; DATABASE_URL fallback is forbidden");
  }
  if (env.GITHUB_ACTIONS !== "true" ||
      !/^\d+$/.test(String(env.GITHUB_RUN_ID ?? "")) ||
      !/^\d+$/.test(String(env.GITHUB_RUN_ATTEMPT ?? "")) ||
      !["16", "17"].includes(String(env.TENANT_HTTP_EXPECTED_PG ?? "")) ||
      env.GITHUB_JOB !== "http-tenant-acceptance" ||
      env.GITHUB_REPOSITORY !== EXPECTED_REPOSITORY ||
      !isTenantHttpAcceptanceRequired(env)) {
    throw new Error("tenant-http safety: destructive acceptance requires an approved CORE GitHub Actions event/ref and job identity");
  }
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("tenant-http safety: TEST_DATABASE_URL is not a valid PostgreSQL URL");
  }
  if (url.protocol !== EXPECTED_ADMIN.protocol ||
      url.hostname !== EXPECTED_ADMIN.hostname ||
      url.port !== EXPECTED_ADMIN.port ||
      decodeURIComponent(url.username) !== EXPECTED_ADMIN.username ||
      decodeURIComponent(url.password) !== expectedServicePassword(env) ||
      url.pathname !== "/" + EXPECTED_ADMIN.database ||
      url.search !== "" || url.hash !== "") {
    throw new Error("tenant-http safety: PostgreSQL target does not match this job's disposable service identity");
  }
  return url;
}

export function assertDisposableTenantHttpDatabaseIdentity(identity, expectedDatabase, now = Date.now(), expectedMajor) {
  const failures = [];
  if (!identity || identity.database_name !== expectedDatabase) failures.push("database name mismatch");
  if (identity?.role_name !== "postgres" || identity?.role_is_superuser !== true) failures.push("expected postgres superuser");
  if (identity?.database_owner !== "postgres") failures.push("database owner mismatch");
  if (Number(identity?.server_port) !== 5432) failures.push("server port mismatch");
  if (identity?.in_recovery !== false) failures.push("server is in recovery or recovery state is unknown");
  if (Number(identity?.user_table_count) !== 0) failures.push("database is not empty");
  const major = Math.floor(Number(identity?.server_version_num) / 10000);
  if (major !== 16 && major !== 17) failures.push("PostgreSQL major version must be 16 or 17");
  if (expectedMajor !== undefined && major !== Number(expectedMajor)) failures.push("PostgreSQL major version does not match this matrix job");
  const startedAt = identity?.postmaster_started_at instanceof Date
    ? identity.postmaster_started_at.getTime()
    : Date.parse(String(identity?.postmaster_started_at ?? ""));
  const ageMs = now - startedAt;
  if (!Number.isFinite(startedAt) || ageMs < 0 || ageMs > 90 * 60 * 1000) {
    failures.push("PostgreSQL instance did not start within the last 90 minutes");
  }
  if (failures.length) throw new Error("tenant-http safety: refusing fixture setup: " + failures.join("; "));
  return { major, databaseName: expectedDatabase };
}

export function createTenantHttpDatabaseName(pid, uuid) {
  const normalized = String(uuid).replaceAll("-", "").toLowerCase();
  const name = "aiws_core_e2e_" + Number(pid) + "_" + normalized;
  if (!Number.isSafeInteger(Number(pid)) || Number(pid) < 1 ||
      !/^[0-9a-f]{32}$/.test(normalized) || name.length > 63) {
    throw new Error("tenant-http safety: invalid generated disposable database identifier");
  }
  return name;
}

export function quoteTenantHttpDatabaseIdentifier(name) {
  if (!/^aiws_core_e2e_\d+_[0-9a-f]{32}$/.test(String(name))) {
    throw new Error("tenant-http safety: refusing non-generated database identifier");
  }
  return '"' + name + '"';
}

export function tenantHttpDatabaseUrl(adminUrl, databaseName) {
  const url = new URL(adminUrl);
  url.pathname = "/" + quoteTenantHttpDatabaseIdentifier(databaseName).slice(1, -1);
  return url.toString();
}

export function redactTenantHttpDatabaseUrl(rawUrl) {
  const url = new URL(rawUrl);
  url.password = "***";
  return url.toString();
}
