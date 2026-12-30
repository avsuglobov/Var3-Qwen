import { appendFileSync, existsSync, lstatSync, realpathSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const SOURCE_DATABASE = "aiws_audit";
const DB_USER = "postgres";
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

function requiredRunContext(env) {
  if (env.AIWS_DB_DRIVER !== "postgres") throw new Error("UI audit requires AIWS_DB_DRIVER=postgres");
  if (env.GITHUB_ACTIONS !== "true") throw new Error("UI audit DB operations are allowed only inside GitHub Actions");
  if (env.GITHUB_REPOSITORY !== "avsuglobov/Var3-Qwen") throw new Error("UI audit repository identity mismatch");
  if (!/^\d+$/.test(env.GITHUB_RUN_ID || "") || !/^\d+$/.test(env.GITHUB_RUN_ATTEMPT || "")) {
    throw new Error("UI audit requires numeric GitHub run id and attempt");
  }
  if (!/^(16|17)$/.test(String(env.AIWS_UI_AUDIT_PG_MAJOR || ""))) {
    throw new Error("UI audit requires the declared PostgreSQL 16/17 service major");
  }
  return { runId: env.GITHUB_RUN_ID, attempt: env.GITHUB_RUN_ATTEMPT };
}

export function buildUiAuditDatabaseName(env = process.env) {
  const { runId, attempt } = requiredRunContext(env);
  return `aiws_ui_${runId}_${attempt}`;
}

export function validateUiAuditConnection(connectionString, { target = false, env = process.env } = {}) {
  const { runId, attempt } = requiredRunContext(env);
  let url;
  try { url = new URL(connectionString); } catch { throw new Error("UI audit DATABASE_URL is not a valid URL"); }
  if (!["postgres:", "postgresql:"].includes(url.protocol)) throw new Error("UI audit requires PostgreSQL");
  if (!LOOPBACK_HOSTS.has(url.hostname) || (url.port && url.port !== "5432")) {
    throw new Error("UI audit PostgreSQL must be the job-local loopback service on port 5432");
  }
  if (decodeURIComponent(url.username) !== DB_USER || decodeURIComponent(url.password) !== `ui-audit-${runId}-${attempt}`) {
    throw new Error("UI audit PostgreSQL credentials do not match this GitHub run and attempt");
  }
  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  const expected = target ? buildUiAuditDatabaseName(env) : SOURCE_DATABASE;
  if (database !== expected) throw new Error(`UI audit database must be ${expected}`);
  if (url.search || url.hash) throw new Error("UI audit DATABASE_URL must not override connection identity with query or fragment options");
  return { url, database, runId, attempt };
}

export function assertUiAuditFileFixture({ root, dataDir = path.join(root, ".data"), env = process.env }) {
  requiredRunContext(env);
  if (env.AIWS_UI_AUDIT_DISPOSABLE !== "1") throw new Error("UI audit file cleanup requires the per-run disposable fixture marker");
  if (!env.GITHUB_WORKSPACE) throw new Error("GITHUB_WORKSPACE is required for UI audit file cleanup");

  const hasTraversal = (value) => String(value).split(/[\\/]+/).includes("..");
  if (hasTraversal(env.GITHUB_WORKSPACE) || hasTraversal(root) || hasTraversal(dataDir)) {
    throw new Error("UI audit file cleanup refuses path traversal");
  }

  const workspacePath = path.resolve(env.GITHUB_WORKSPACE);
  const rootPath = path.resolve(root);
  const dataPath = path.resolve(dataDir);
  const assertNoSymlinkComponents = (candidate, { allowMissingLeaf = false } = {}) => {
    const parsed = path.parse(candidate);
    const parts = candidate.slice(parsed.root.length).split(path.sep).filter(Boolean);
    let current = parsed.root;
    for (let index = 0; index < parts.length; index += 1) {
      current = path.join(current, parts[index]);
      try {
        const stat = lstatSync(current);
        if (stat.isSymbolicLink()) throw new Error("UI audit refuses symlinked workspace/root/data paths");
        if (index < parts.length - 1 && !stat.isDirectory()) {
          throw new Error("UI audit cleanup path contains a non-directory component");
        }
      } catch (error) {
        if (error?.code === "ENOENT" && allowMissingLeaf && index === parts.length - 1) return;
        throw error;
      }
    }
  };

  assertNoSymlinkComponents(workspacePath);
  assertNoSymlinkComponents(rootPath);
  assertNoSymlinkComponents(dataPath, { allowMissingLeaf: true });

  const workspace = realpathSync(workspacePath);
  const canonicalRoot = realpathSync(rootPath);
  const insideOrEqual = (candidate) => {
    const relative = path.relative(workspace, candidate);
    return relative === "" || (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
  };
  const strictChild = (candidate) => {
    const relative = path.relative(workspace, candidate);
    return relative !== "" && relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
  };
  if (!insideOrEqual(canonicalRoot) || path.resolve(canonicalRoot, ".data") !== dataPath || !strictChild(dataPath)) {
    throw new Error("UI audit file cleanup target must be the exact .data child inside this GitHub workspace");
  }
  if (existsSync(dataPath)) {
    const dataStat = lstatSync(dataPath);
    if (!dataStat.isDirectory() || dataStat.isSymbolicLink() || realpathSync(dataPath) !== dataPath) {
      throw new Error("UI audit refuses to remove a non-directory or redirected .data target");
    }
  }
  return dataPath;
}

export async function assertUiAuditDatabase(pool, env = process.env) {
  if (env.AIWS_UI_AUDIT_DISPOSABLE !== "1") throw new Error("UI audit DB mutation requires the per-run disposable fixture marker");
  const expected = validateUiAuditConnection(env.DATABASE_URL, { target: true, env });
  if (env.AIWS_UI_AUDIT_DB_NAME !== expected.database) throw new Error("UI audit DB name marker does not match DATABASE_URL");
  const identity = await pool.query(`SELECT current_database() AS database,
    current_user AS username, current_setting('server_version_num') AS version_num,
    pg_get_userbyid((SELECT datdba FROM pg_database WHERE datname = current_database())) AS database_owner,
    inet_server_port() AS server_port, pg_is_in_recovery() AS in_recovery`);
  const row = identity.rows[0];
  if (!row || row.database !== expected.database || row.username !== DB_USER || row.database_owner !== DB_USER || Number(row.server_port) !== 5432 ||
      Number(String(row.version_num).slice(0, 2)) !== Number(env.AIWS_UI_AUDIT_PG_MAJOR) || row.in_recovery) {
    throw new Error("Connected PostgreSQL identity does not match the disposable UI audit service");
  }
  const owner = await pool.query(`SELECT run_id, run_attempt
    FROM public.aiws_ui_audit_fixture_owner WHERE singleton = true`);
  if (owner.rows.length !== 1 || owner.rows[0].run_id !== expected.runId || owner.rows[0].run_attempt !== expected.attempt) {
    throw new Error("UI audit database ownership marker is missing or belongs to another run");
  }
  return expected.database;
}

async function createDatabase() {
  const env = process.env;
  const source = validateUiAuditConnection(env.DATABASE_URL, { target: false, env });
  const database = buildUiAuditDatabaseName(env);
  const { Pool } = require("pg");
  const adminUrl = new URL(source.url);
  adminUrl.pathname = "/postgres";
  const admin = new Pool({ connectionString: adminUrl.toString(), max: 1 });
  let created = false;
  try {
    const identity = await admin.query(`SELECT current_database() AS database, current_user AS username,
      current_setting('server_version_num') AS version_num`);
    if (identity.rows[0]?.database !== "postgres" || identity.rows[0]?.username !== DB_USER ||
        Number(String(identity.rows[0]?.version_num).slice(0, 2)) !== Number(env.AIWS_UI_AUDIT_PG_MAJOR)) {
      throw new Error("PostgreSQL maintenance connection identity mismatch");
    }
    const sourceInfo = await admin.query("SELECT pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname = $1", [SOURCE_DATABASE]);
    if (sourceInfo.rows[0]?.owner !== DB_USER) throw new Error("UI audit template database is not owned by postgres");
    let activeCount = 0;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const active = await admin.query("SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname = $1", [SOURCE_DATABASE]);
      activeCount = active.rows[0].count;
      if (activeCount === 0) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    if (activeCount !== 0) throw new Error("UI audit template database has active sessions; refusing to clone");
    const existing = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [database]);
    if (existing.rowCount) throw new Error("Per-run UI audit database already exists; refusing to reuse it");
    await admin.query(`CREATE DATABASE "${database}" TEMPLATE "${SOURCE_DATABASE}" OWNER "${DB_USER}"`);
    created = true;

    const targetUrl = new URL(source.url);
    targetUrl.pathname = `/${database}`;
    const target = new Pool({ connectionString: targetUrl.toString(), max: 1 });
    try {
      await target.query(`CREATE TABLE public.aiws_ui_audit_fixture_owner (
        singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
        run_id text NOT NULL,
        run_attempt text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
      await target.query("INSERT INTO public.aiws_ui_audit_fixture_owner (singleton, run_id, run_attempt) VALUES (true, $1, $2)",
        [source.runId, source.attempt]);
    } finally {
      await target.end();
    }
    if (!env.GITHUB_ENV) throw new Error("GITHUB_ENV is missing; cannot export the isolated database");
    appendFileSync(env.GITHUB_ENV, [
      `DATABASE_URL=${targetUrl.toString()}`,
      `AIWS_UI_AUDIT_DB_NAME=${database}`,
      "AIWS_UI_AUDIT_DISPOSABLE=1",
      ""
    ].join("\n"), { mode: 0o600 });
    process.stdout.write(`Created isolated UI audit database for run ${source.runId}, attempt ${source.attempt}, PostgreSQL ${env.AIWS_UI_AUDIT_PG_MAJOR}.\n`);
  } catch (error) {
    if (created) {
      await admin.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1", [database]).catch(() => undefined);
      await admin.query(`DROP DATABASE IF EXISTS "${database}"`).catch(() => undefined);
    }
    throw error;
  } finally {
    await admin.end();
  }
}

async function dropDatabase() {
  const env = process.env;
  const expected = validateUiAuditConnection(env.DATABASE_URL, { target: true, env });
  if (env.AIWS_UI_AUDIT_DB_NAME !== expected.database || env.AIWS_UI_AUDIT_DISPOSABLE !== "1") {
    throw new Error("Refusing to drop a database without the current run's ownership markers");
  }
  const { Pool } = require("pg");
  const target = new Pool({ connectionString: env.DATABASE_URL, max: 1 });
  let marker;
  try {
    marker = await target.query("SELECT run_id, run_attempt FROM public.aiws_ui_audit_fixture_owner WHERE singleton = true");
  } catch (error) {
    throw new Error("Refusing to drop UI audit database: ownership marker cannot be verified");
  } finally {
    await target.end();
  }
  if (marker.rows.length !== 1 || marker.rows[0].run_id !== expected.runId || marker.rows[0].run_attempt !== expected.attempt) {
    throw new Error("Refusing to drop UI audit database owned by another run");
  }
  const adminUrl = new URL(env.DATABASE_URL);
  adminUrl.pathname = "/postgres";
  const admin = new Pool({ connectionString: adminUrl.toString(), max: 1 });
  try {
    const identity = await admin.query("SELECT current_database() AS database, current_user AS username");
    if (identity.rows[0]?.database !== "postgres" || identity.rows[0]?.username !== DB_USER) {
      throw new Error("PostgreSQL maintenance connection identity mismatch during cleanup");
    }
    await admin.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()", [expected.database]);
    await admin.query(`DROP DATABASE "${expected.database}"`);
    process.stdout.write(`Removed isolated UI audit database for run ${expected.runId}, attempt ${expected.attempt}.\n`);
  } finally {
    await admin.end();
  }
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const command = process.argv[2];
  try {
    if (command === "create") await createDatabase();
    else if (command === "drop") await dropDatabase();
    else if (command === "verify") {
      const { Pool } = require("pg");
      const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
      try { await assertUiAuditDatabase(pool); process.stdout.write("UI audit database identity verified.\n"); }
      finally { await pool.end(); }
    } else throw new Error("Usage: node ui-audit-db-safety.mjs create|verify|drop");
  } catch (error) {
    process.stderr.write((error instanceof Error ? error.message : "UI audit DB safety failure") + "\n");
    process.exitCode = 1;
  }
}
