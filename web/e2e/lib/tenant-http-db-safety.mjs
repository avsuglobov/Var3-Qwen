const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);
const ACTIVE_DESIGN_BRANCH = "design/DESIGN-FINDING2-WS-PAY-20261229";

function requiredRunContext(env) {
  if (env.GITHUB_ACTIONS !== "true" || env.GITHUB_REPOSITORY !== "avsuglobov/Var3-Qwen") {
    throw new Error("Tenant HTTP fixture requires authenticated GitHub Actions identity for the approved repository");
  }
  if (!/^\d+$/.test(String(env.GITHUB_RUN_ID ?? "")) ||
      !/^\d+$/.test(String(env.GITHUB_RUN_ATTEMPT ?? ""))) {
    throw new Error("Tenant HTTP fixture requires numeric GitHub run id and attempt");
  }
  if (env.GITHUB_JOB !== "http-tenant-acceptance" || env.PG_HARNESS_SUITE !== "tenant-http") {
    throw new Error("Tenant HTTP fixture requires the approved job and suite identity");
  }

  const event = env.GITHUB_EVENT_NAME;
  const ref = env.GITHUB_REF;
  const allowedPush = event === "push" && ref === `refs/heads/${ACTIVE_DESIGN_BRANCH}`;
  const allowedPullRequest = event === "pull_request" &&
    /^refs\/pull\/\d+\/merge$/.test(String(ref ?? "")) &&
    env.GITHUB_BASE_REF === "main" &&
    env.GITHUB_HEAD_REF === ACTIVE_DESIGN_BRANCH;
  if (!allowedPush && !allowedPullRequest) {
    throw new Error("Tenant HTTP fixture is not authorized for this GitHub event/ref");
  }

  if (!/^(16|17)$/.test(String(env.PG_HARNESS_EXPECTED_PG ?? ""))) {
    throw new Error("Tenant HTTP fixture requires expected PostgreSQL 16 or 17");
  }
  if (env.PG_HARNESS_CLUSTER_ADMIN !== "0") {
    throw new Error("Tenant HTTP fixture requires its isolated non-superuser runtime role");
  }
  const database = String(env.PG_HARNESS_DATABASE ?? "");
  const nonce = String(env.PG_HARNESS_NONCE ?? "");
  const clusterId = String(env.PG_HARNESS_CLUSTER_ID ?? "");
  if (!/^aiws_t_\d{1,8}_\d{1,2}_tenant_http_[a-f0-9]{12}$/.test(database) ||
      !/^[a-f0-9]{64}$/.test(nonce) ||
      !database.endsWith(nonce.slice(0, 12)) ||
      !/^\d+$/.test(clusterId)) {
    throw new Error("Tenant HTTP fixture database ownership identity is incomplete or malformed");
  }
  return { runId: env.GITHUB_RUN_ID, attempt: env.GITHUB_RUN_ATTEMPT, database, nonce, clusterId };
}

export function validateTenantHttpConnection(connectionString, env = process.env) {
  const identity = requiredRunContext(env);
  let url;
  try { url = new URL(connectionString); } catch { throw new Error("Tenant HTTP DATABASE_URL is malformed"); }
  const username = `aiws_runtime_${identity.nonce.slice(0, 12)}`;
  if (!["postgres:", "postgresql:"].includes(url.protocol) ||
      !LOOPBACK_HOSTS.has(url.hostname) ||
      url.port !== "5432" ||
      decodeURIComponent(url.username) !== username ||
      !url.password ||
      decodeURIComponent(url.pathname.slice(1)) !== identity.database ||
      url.search !== "" ||
      url.hash !== "") {
    throw new Error("Tenant HTTP database must be the authenticated run-owned loopback PostgreSQL target");
  }
  if (env.TEST_DATABASE_URL !== connectionString || env.DATABASE_URL !== connectionString) {
    throw new Error("Tenant HTTP application and test database URLs must match the verified run-owned target");
  }
  return { ...identity, url, username, expectedMajor: Number(env.PG_HARNESS_EXPECTED_PG) };
}

export async function assertTenantHttpDatabase(pool, env = process.env) {
  const expected = validateTenantHttpConnection(env.TEST_DATABASE_URL, env);
  const identity = await pool.query(`SELECT current_database() AS database,
    current_user AS username, current_setting('server_version_num') AS version_num,
    pg_get_userbyid((SELECT datdba FROM pg_database WHERE datname = current_database())) AS database_owner,
    inet_server_port() AS server_port,
    pg_is_in_recovery() AS in_recovery,
    (SELECT oid::text FROM pg_database WHERE datname = current_database()) AS database_oid`);
  const row = identity.rows[0];
  const actualMajor = Math.floor(Number(row?.version_num) / 10000);
  if (!row ||
      row.database !== expected.database ||
      row.username !== expected.username ||
      row.database_owner !== expected.username ||
      Number(row.server_port) !== 5432 ||
      actualMajor !== expected.expectedMajor ||
      row.in_recovery !== false ||
      !/^\d+$/.test(String(row.database_oid ?? ""))) {
    throw new Error("Live PostgreSQL identity does not match the run-owned Tenant HTTP database");
  }

  const marker = await pool.query(`SELECT system_identifier, database_oid::text AS database_oid,
    database_name, workflow_run_id, workflow_run_attempt, suite_id, nonce
    FROM aiws_test_harness.ownership WHERE singleton = true`);
  const owner = marker.rows[0];
  if (marker.rows.length !== 1 ||
      owner.system_identifier !== expected.clusterId ||
      owner.database_oid !== String(row.database_oid) ||
      owner.database_name !== expected.database ||
      owner.workflow_run_id !== expected.runId ||
      owner.workflow_run_attempt !== expected.attempt ||
      owner.suite_id !== "tenant-http" ||
      owner.nonce !== expected.nonce) {
    throw new Error("Tenant HTTP database ownership marker is missing or belongs to another run");
  }
  return expected.database;
}
