#!/usr/bin/env node
/**
 * W-2.1.1c integration acceptance.
 *
 * Requires a disposable W-1/W-2 database with TC-0108 installed and the
 * supplied synthetic key already provisioned in app.actor_context_keys.
 * The key is loaded only through the production TAC keyring module.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import {
  loadTacKeyring,
  signTacPayload,
} from "../lib/server/tac/keys.ts";

const pgHost = process.env.TAC_INTEGRATION_PGHOST;
const pgPort = Number(process.env.TAC_INTEGRATION_PGPORT);
const pgUser = process.env.TAC_INTEGRATION_PGUSER;
const pgDatabase = process.env.TAC_INTEGRATION_PGDATABASE;
const keyringPath = process.env.AIWS_TAC_KEYRING_PATH;
const keyId = process.env.TAC_INTEGRATION_KEY_ID;
const environment = process.env.AIWS_TAC_ENV;

if (!pgHost || !Number.isInteger(pgPort) || pgPort < 1 || pgPort > 65535
    || !pgUser || !pgDatabase || !keyringPath || !keyId || environment !== "test") {
  throw new Error("TAC integration test requires PostgreSQL connection fields, keyring path, key ID and test environment");
}

const metadata = loadTacKeyring(keyringPath, "test");
if (!metadata.some((item) => item.keyId === keyId)) {
  throw new Error("TAC integration key is absent from the loaded keyring");
}

const nonce = randomBytes(16).toString("hex");
const actorId = randomUUID();
const tenantId = randomUUID();
const expiresEpoch = Math.floor(Date.now() / 1000) + 90;
const expiresAt = new Date(expiresEpoch * 1000);
const canonical = [
  keyId,
  nonce,
  String(expiresEpoch),
  actorId,
  tenantId,
  "-",
  "tenant",
].join("|");
const signature = signTacPayload(keyId, canonical);

const pool = new Pool({ host: pgHost, port: pgPort, user: pgUser, database: pgDatabase, max: 1 });
try {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "INSERT INTO app.users (id, login, pass_hash, pass_salt, status) VALUES ($1, $2, $3, $4, 'active')",
      [actorId, `w211c-${nonce}`, "synthetic-test-hash", "synthetic-test-salt"],
    );
    await client.query(
      "INSERT INTO app.tenants (id, slug, name) VALUES ($1, $2, $3)",
      [tenantId, `w211c-${nonce}`, "W-2.1.1c synthetic tenant"],
    );
    const established = await client.query(
      "SELECT app.fn_actor_establish($1, $2, $3, $4, $5, $6, $7, $8) AS established",
      [keyId, nonce, expiresAt, actorId, tenantId, null, "tenant", signature],
    );
    const sessions = await client.query(
      "SELECT count(*)::int AS count FROM app.actor_sessions WHERE backend_pid=pg_backend_pid() AND actor_id=$1 AND tenant_id=$2 AND nonce=$3",
      [actorId, tenantId, nonce],
    );
    if (established.rows[0]?.established !== true || sessions.rows[0]?.count !== 1) {
      throw new Error("Node-signed TAC payload did not establish exactly one actor session");
    }
    await client.query("SELECT app.fn_actor_session_clear()");
    await client.query("DELETE FROM app.actor_context_nonces WHERE nonce=$1", [nonce]);
    await client.query("DELETE FROM app.users WHERE id=$1", [actorId]);
    await client.query("DELETE FROM app.tenants WHERE id=$1", [tenantId]);
    await client.query("COMMIT");
    process.stdout.write("PASS: Node keyring signature accepted by app.fn_actor_establish; one actor session created and cleared.\\n");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
