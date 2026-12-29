import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  assertUiAuditFileFixture,
  buildUiAuditDatabaseName,
  validateUiAuditConnection
} from "./ui-audit-db-safety.mjs";

const env = {
  AIWS_DB_DRIVER: "postgres",
  GITHUB_ACTIONS: "true",
  GITHUB_REPOSITORY: "avsuglobov/Var3-Qwen",
  GITHUB_RUN_ID: "52540360892",
  GITHUB_RUN_ATTEMPT: "1",
  AIWS_UI_AUDIT_PG_MAJOR: "16",
  GITHUB_WORKSPACE: "/runner/work/repo/repo"
};
const source = "postgresql://postgres:ui-audit-52540360892-1@127.0.0.1:5432/aiws_audit";
const target = "postgresql://postgres:ui-audit-52540360892-1@127.0.0.1:5432/aiws_ui_52540360892_1";

describe("UI audit disposable database identity", () => {
  it("derives a unique database name from the current workflow run and attempt", () => {
    assert.equal(buildUiAuditDatabaseName(env), "aiws_ui_52540360892_1");
    assert.notEqual(buildUiAuditDatabaseName(env), buildUiAuditDatabaseName({ ...env, GITHUB_RUN_ATTEMPT: "2" }));
  });

  it("accepts only the job-local source database with run-scoped credentials", () => {
    assert.equal(validateUiAuditConnection(source, { env }).database, "aiws_audit");
  });

  it("accepts only the run-specific target database", () => {
    assert.equal(validateUiAuditConnection(target, { target: true, env }).database, "aiws_ui_52540360892_1");
  });

  it("rejects remote hosts, wrong database, wrong credentials and connection overrides", () => {
    for (const url of [
      source.replace("127.0.0.1", "db.example.com"),
      source.replace("/aiws_audit", "/postgres"),
      source.replace("ui-audit-52540360892-1", "shared-password"),
      source + "?options=-c%20search_path=public"
    ]) assert.throws(() => validateUiAuditConnection(url, { env }));
  });

  it("rejects missing CI identity and non-16/17 PostgreSQL majors", () => {
    assert.throws(() => validateUiAuditConnection(source, { env: { ...env, GITHUB_ACTIONS: "false" } }));
    assert.throws(() => validateUiAuditConnection(source, { env: { ...env, AIWS_UI_AUDIT_PG_MAJOR: "15" } }));
  });

  it("permits .data cleanup only under the current workspace and explicit disposable marker", () => {
    assert.equal(assertUiAuditFileFixture({
      root: "/runner/work/repo/repo/web",
      dataDir: "/runner/work/repo/repo/web/.data",
      env: { ...env, AIWS_UI_AUDIT_DISPOSABLE: "1" }
    }), "/runner/work/repo/repo/web/.data");
    assert.throws(() => assertUiAuditFileFixture({
      root: "/home/user/repo/web",
      dataDir: "/home/user/repo/web/.data",
      env: { ...env, AIWS_UI_AUDIT_DISPOSABLE: "1" }
    }));
    assert.throws(() => assertUiAuditFileFixture({
      root: "/runner/work/repo/repo/web",
      dataDir: "/runner/work/repo/repo/web/.data",
      env
    }));
  });
});

describe("UI audit database ownership marker", () => {
  const ownedEnv = {
    ...env,
    AIWS_UI_AUDIT_DISPOSABLE: "1",
    AIWS_UI_AUDIT_DB_NAME: "aiws_ui_52540360892_1",
    DATABASE_URL: target
  };
  const poolFor = (identity, marker) => {
    let calls = 0;
    return {
      async query() {
        calls += 1;
        return calls === 1 ? { rows: [identity] } : { rows: marker };
      }
    };
  };

  it("accepts only a database and ownership marker matching the active run", async () => {
    const { assertUiAuditDatabase } = await import("./ui-audit-db-safety.mjs");
    const pool = poolFor(
      { database: "aiws_ui_52540360892_1", username: "postgres", database_owner: "postgres", server_port: 5432, version_num: "160002", in_recovery: false },
      [{ run_id: "52540360892", run_attempt: "1" }]
    );
    assert.equal(await assertUiAuditDatabase(pool, ownedEnv), "aiws_ui_52540360892_1");
  });

  it("rejects foreign ownership markers and wrong live server identity", async () => {
    const { assertUiAuditDatabase } = await import("./ui-audit-db-safety.mjs");
    const foreign = poolFor(
      { database: "aiws_ui_52540360892_1", username: "postgres", database_owner: "postgres", server_port: 5432, version_num: "160002", in_recovery: false },
      [{ run_id: "52540360891", run_attempt: "1" }]
    );
    await assert.rejects(() => assertUiAuditDatabase(foreign, ownedEnv));
    const wrongServer = poolFor(
      { database: "aiws_ui_52540360892_1", username: "postgres", database_owner: "postgres", server_port: 5432, version_num: "150009", in_recovery: false },
      [{ run_id: "52540360892", run_attempt: "1" }]
    );
    await assert.rejects(() => assertUiAuditDatabase(wrongServer, ownedEnv));
  });

  it("refuses DB mutation if the explicit per-run marker is absent", async () => {
    const { assertUiAuditDatabase } = await import("./ui-audit-db-safety.mjs");
    await assert.rejects(() => assertUiAuditDatabase({ query: async () => { throw new Error("must not query"); } }, {
      ...ownedEnv, AIWS_UI_AUDIT_DISPOSABLE: "0"
    }));
  });
});

describe("UI audit repository and database owner boundary", () => {
  it("rejects a different repository before connecting", () => {
    assert.throws(() => validateUiAuditConnection(source, {
      env: { ...env, GITHUB_REPOSITORY: "someone/other-repo" }
    }));
  });

  it("rejects a database owned by a different PostgreSQL role", async () => {
    const { assertUiAuditDatabase } = await import("./ui-audit-db-safety.mjs");
    const ownedEnv = {
      ...env,
      AIWS_UI_AUDIT_DISPOSABLE: "1",
      AIWS_UI_AUDIT_DB_NAME: "aiws_ui_52540360892_1",
      DATABASE_URL: target
    };
    let calls = 0;
    const pool = {
      async query() {
        calls += 1;
        return calls === 1
          ? { rows: [{ database: "aiws_ui_52540360892_1", username: "postgres", database_owner: "other", server_port: 5432, version_num: "160002", in_recovery: false }] }
          : { rows: [{ run_id: "52540360892", run_attempt: "1" }] };
      }
    };
    await assert.rejects(() => assertUiAuditDatabase(pool, ownedEnv));
  });
});
