#!/usr/bin/env node
/**
 * Disposable, test-only Outbox process.
 *
 * This executable intentionally has no SMTP, webhook, Telegram, or other
 * production adapter. It can only persist receiver dedup receipts in the
 * dedicated disposable PostgreSQL test table. Startup fails closed unless
 * AIWS_OUTBOX_DISPOSABLE=1 and AIWS_TAC_ENV=test are both set.
 */
import { createHmac, randomBytes } from "node:crypto";
import { lstatSync, fstatSync, openSync, readFileSync, closeSync, constants } from "node:fs";
import pg from "pg";

const { Pool } = pg;
const REQUIRED = [
  "TXCORE_TEST_APP_URL", "AIWS_TAC_KEYRING_PATH", "AIWS_TAC_KEY_ID",
  "AIWS_OUTBOX_TENANT_ID", "AIWS_OUTBOX_ACTOR_ID", "AIWS_OUTBOX_WORKER_ID"
];
if (process.env.AIWS_OUTBOX_DISPOSABLE !== "1" || process.env.AIWS_TAC_ENV !== "test") {
  throw new Error("Disposable Outbox process requires AIWS_OUTBOX_DISPOSABLE=1 and AIWS_TAC_ENV=test");
}
for (const name of REQUIRED) if (!process.env[name]) throw new Error(`Missing required setting: ${name}`);
if (process.env.AIWS_OUTBOX_WORKER_ID.length > 128) throw new Error("Invalid worker id");

const keyPath = process.env.AIWS_TAC_KEYRING_PATH;
const keyStat = lstatSync(keyPath);
if (!keyStat.isFile() || keyStat.nlink !== 1 || keyStat.size <= 0 || keyStat.size > 64 * 1024 ||
    (keyStat.mode & 0o7777) !== 0o600 || keyStat.uid !== process.getuid?.() ||
    typeof constants.O_NOFOLLOW !== "number") {
  throw new Error("TAC keyring file ownership or permissions are unsafe");
}
const keyFd = openSync(keyPath, constants.O_RDONLY | constants.O_NOFOLLOW);
let raw;
let secret;
try {
  const opened = fstatSync(keyFd);
  if (!opened.isFile() || opened.dev !== keyStat.dev || opened.ino !== keyStat.ino ||
      opened.nlink !== 1 || opened.uid !== process.getuid?.() || (opened.mode & 0o7777) !== 0o600 ||
      opened.size !== keyStat.size) throw new Error("TAC keyring changed during open");
  raw = readFileSync(keyFd);
  if (raw.length !== opened.size || raw.length > 64 * 1024) throw new Error("TAC keyring size changed while reading");
  const records = JSON.parse(raw.toString("utf8"));
  if (!Array.isArray(records) || records.length !== 1) throw new Error("Disposable worker requires exactly one TAC key");
  const key = records[0];
  if (!key || typeof key !== "object" || Array.isArray(key) ||
      Object.keys(key).sort().join(",") !== "key_id,max_ttl_seconds,secret") throw new Error("Disposable worker TAC key shape is invalid");
  if (key.key_id !== process.env.AIWS_TAC_KEY_ID || !/^tac-20\d{4}-test-\d{1,4}$/.test(key.key_id) ||
      !Number.isInteger(key.max_ttl_seconds) || key.max_ttl_seconds < 5 || key.max_ttl_seconds > 300 ||
      typeof key.secret !== "string" || !/^(?:[0-9a-fA-F]{2}){32,512}$/.test(key.secret)) {
    throw new Error("Disposable worker TAC key record is invalid");
  }
  secret = Buffer.from(key.secret, "hex");
} finally {
  raw?.fill(0);
  closeSync(keyFd);
}

const keyId = process.env.AIWS_TAC_KEY_ID;
const tenantId = process.env.AIWS_OUTBOX_TENANT_ID;
const actorId = process.env.AIWS_OUTBOX_ACTOR_ID;
const workerId = process.env.AIWS_OUTBOX_WORKER_ID;
const pool = new Pool({ connectionString: process.env.TXCORE_TEST_APP_URL, max: 1, connectionTimeoutMillis: 5000 });

function assertion() {
  const nonce = randomBytes(16).toString("hex");
  const until = new Date(Math.floor((Date.now() + 115000) / 1000) * 1000);
  const canonical = [keyId, nonce, String(Math.floor(until.getTime() / 1000)),
    actorId.toLowerCase(), tenantId.toLowerCase(), "-", "tenant"].join("|");
  const signature = createHmac("sha256", secret).update(canonical).digest("hex");
  return [keyId, nonce, until, actorId, tenantId, null, "tenant", signature];
}

async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout = '5s'");
    await client.query("SET LOCAL lock_timeout = '2s'");
    await client.query("SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)", assertion());
    const value = await work(client);
    await client.query("COMMIT");
    return value;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    try {
      await client.query("SELECT app.fn_actor_session_clear()");
      client.release();
    } catch {
      client.release(new Error("TAC session cleanup failed; backend discarded"));
    }
  }
}

const manifest = {
  "OX-0001": "9ba51ac28c1e33f62a1dcabee8b30c6196efc36d67a32655306a98ccb069b3f3",
  "OX-0002": "4202a86b7af5dd10a037f5354e0f6abb1570cbd6653cfc8a0d2f61be160d316e",
  "OX-0003": "010cdd2d8cf859303227aec019ed917253179961f8112faea484585dbbb6d4a0",
  "OX-0004": "13b6e0db4f7915526b6c420933684b6e5d3ead4a97bf454ed8de3d5a13d1efd1"
};

try {
  const ready = await transaction(async (client) => client.query(
    "SELECT app.fn_outbox_worker_readiness($1,$2,$3::jsonb) AS ready",
    [tenantId, actorId, JSON.stringify(manifest)]
  ));
  if (ready.rows[0]?.ready !== true) throw new Error("Disposable Outbox readiness rejected");

  const claimed = await transaction(async (client) => client.query(
    "SELECT * FROM app.fn_outbox_claim($1,$2,1,30)", [tenantId, workerId]
  ));
  if (claimed.rowCount === 0) process.exitCode = 0;
  else {
    const row = claimed.rows[0];
    const authorized = await transaction(async (client) => client.query(
      "SELECT app.fn_outbox_authorize_delivery($1,$2,$3) AS authorized",
      [tenantId, row.id, row.claim_token]
    ));
    if (authorized.rows[0]?.authorized !== true) throw new Error("Disposable Outbox claim was not authorized");
    if (row.event_type !== "contact.created") throw new Error("Disposable worker accepts only contact.created events");

    // This is a test receiver, not an external adapter. Its primary key is the
    // stable event UUID and makes replay safe after a crash-before-ACK.
    await transaction(async (client) => client.query(
      "INSERT INTO public.txcore_outbox_receiver_dedup_test(event_id) VALUES ($1) ON CONFLICT DO NOTHING",
      [row.id]
    ));

    if (process.env.AIWS_OUTBOX_CRASH_AFTER_RECEIVER_COMMIT === "1") {
      // Preserve the crash boundary (receiver commit is durable; Outbox ACK is
      // deliberately skipped), but let the finally block close the pool before
      // Node exits with the injected crash code. process.exit() here bypasses
      // async cleanup and can turn the intended 86 into an unstable shutdown.
      process.exitCode = 86;
    } else {
      const ack = await transaction(async (client) => client.query(
        "SELECT app.fn_outbox_ack($1,$2,$3) AS acked", [tenantId, row.id, row.claim_token]
      ));
      if (ack.rows[0]?.acked !== true) throw new Error("Disposable Outbox ACK was fenced");
      process.exitCode = 0;
    }
  }
} finally {
  secret.fill(0);
  await pool.end();
}
