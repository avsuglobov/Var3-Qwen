#!/usr/bin/env node
// P0-E post-merge audit: this independent-process harness is also covered by W-4 branch acceptance.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";

const url = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
if (!url) throw new Error("TEST_DATABASE_URL or DATABASE_URL is required");
const admin = new Pool({ connectionString: url, max: 2 });
const workspaceId = "p0e-" + randomUUID();
const namespace = "concurrency";
const key = "shared-counter";
const operationId = "idem-" + randomUUID();
const requestHash = "a".repeat(64);

const workerSource = String.raw`
const { Pool } = require("pg");
const readline = require("node:readline");
const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL || process.env.DATABASE_URL, max: 1 });
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
(async () => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const row = await client.query("SELECT version,body FROM storage_documents WHERE workspace_id=$1 AND namespace=$2 AND document_key=$3", [process.env.WS, process.env.NS, process.env.DOC]);
    process.stdout.write(JSON.stringify({ ready: true, version: Number(row.rows[0].version) }) + "\n");
    await new Promise(resolve => rl.once("line", resolve));
    const updated = await client.query(
      "UPDATE storage_documents SET body=$4::jsonb, version=version+1, updated_at=now() WHERE workspace_id=$1 AND namespace=$2 AND document_key=$3 AND version=$5 RETURNING version",
      [process.env.WS, process.env.NS, process.env.DOC, JSON.stringify({ writer: process.env.WRITER }), Number(row.rows[0].version)]
    );
    if (!updated.rowCount) {
      await client.query("ROLLBACK");
      process.stdout.write(JSON.stringify({ result: "conflict" }) + "\n");
    } else {
      await client.query("COMMIT");
      process.stdout.write(JSON.stringify({ result: "committed", version: Number(updated.rows[0].version) }) + "\n");
    }
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    process.stderr.write(String(error.stack || error));
    process.exitCode = 1;
  } finally { client.release(); await pool.end(); rl.close(); }
})();
`;

function startWorker(writer) {
  const child = spawn(process.execPath, ["-e", workerSource], {
    env: { ...process.env, WS: workspaceId, NS: namespace, DOC: key, WRITER: writer },
    stdio: ["pipe", "pipe", "pipe"]
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", chunk => { stdout += chunk.toString(); });
  child.stderr.on("data", chunk => { stderr += chunk.toString(); });
  return { child, get stdout() { return stdout; }, get stderr() { return stderr; } };
}
function waitForJson(worker, predicate) {
  return new Promise((resolve, reject) => {
    const deadline = setTimeout(() => reject(new Error("worker readiness timeout: " + worker.stderr)), 15000);
    const check = () => {
      const lines = worker.stdout.split("\n").filter(Boolean);
      for (const line of lines) {
        try { const value = JSON.parse(line); if (predicate(value)) { clearTimeout(deadline); resolve(value); return; } } catch {}
      }
    };
    worker.child.stdout.on("data", check);
    check();
  });
}

try {
  await admin.query("INSERT INTO workspaces(id,name,slug,plan) VALUES($1,$1,$2,'free') ON CONFLICT(id) DO NOTHING", [workspaceId, workspaceId]);
  await admin.query(
    "INSERT INTO storage_documents(workspace_id,namespace,document_key,body,version,last_operation_id) VALUES($1,$2,$3,$4::jsonb,1,'seed')",
    [workspaceId, namespace, key, JSON.stringify({ writer: "seed" })]
  );

  // Two independent OS processes read version 1 before either is allowed to write.
  const a = startWorker("process-a");
  const b = startWorker("process-b");
  const [ra, rb] = await Promise.all([waitForJson(a, x => x.ready), waitForJson(b, x => x.ready)]);
  assert.equal(ra.version, 1);
  assert.equal(rb.version, 1);
  a.child.stdin.write("go\n");
  b.child.stdin.write("go\n");
  const waitExit = child => new Promise((resolve, reject) => { child.once("error", reject); child.once("close", (code, signal) => resolve([code, signal])); });
  const [ca, cb] = await Promise.all([waitExit(a.child), waitExit(b.child)]);
  assert.equal(ca[0], 0, a.stderr);
  assert.equal(cb[0], 0, b.stderr);
  const outcomes = [a.stdout, b.stdout].flatMap(s => s.split("\n").filter(Boolean).map(JSON.parse)).filter(x => x.result);
  assert.equal(outcomes.filter(x => x.result === "committed").length, 1, JSON.stringify(outcomes));
  assert.equal(outcomes.filter(x => x.result === "conflict").length, 1, JSON.stringify(outcomes));
  const afterCas = await admin.query("SELECT version,body FROM storage_documents WHERE workspace_id=$1 AND namespace=$2 AND document_key=$3", [workspaceId, namespace, key]);
  assert.equal(Number(afterCas.rows[0].version), 2);

  // Idempotency receipt is serialized by the PK/row lock across independent processes.
  const idemSource = String.raw`
  const { Pool } = require("pg");
  const p = new Pool({ connectionString: process.env.TEST_DATABASE_URL || process.env.DATABASE_URL, max: 1 });
  (async () => {
    const c = await p.connect();
    try {
      await c.query("BEGIN");
      await c.query("INSERT INTO storage_operation_receipts(workspace_id,operation_id,request_hash) VALUES($1,$2,$3) ON CONFLICT DO NOTHING", [process.env.WS,process.env.OP,process.env.HASH]);
      const r = await c.query("SELECT request_hash,response FROM storage_operation_receipts WHERE workspace_id=$1 AND operation_id=$2 FOR UPDATE", [process.env.WS,process.env.OP]);
      if (r.rows[0].request_hash !== process.env.HASH) throw new Error("hash mismatch");
      if (r.rows[0].response) {
        await c.query("COMMIT");
        process.stdout.write("replayed\n");
      } else {
        await c.query("UPDATE storage_documents SET body=jsonb_set(body,'{idem_count}',to_jsonb(coalesce((body->>'idem_count')::int,0)+1)),version=version+1 WHERE workspace_id=$1 AND namespace=$2 AND document_key=$3", [process.env.WS,process.env.NS,process.env.DOC]);
        await c.query("UPDATE storage_operation_receipts SET response=$3::jsonb,committed_at=now() WHERE workspace_id=$1 AND operation_id=$2", [process.env.WS,process.env.OP, JSON.stringify({value:"applied"})]);
        await c.query("COMMIT");
        process.stdout.write("applied\n");
      }
    } catch(e) { try { await c.query("ROLLBACK"); } catch {} process.stderr.write(String(e.stack||e)); process.exitCode=1; }
    finally { c.release(); await p.end(); }
  })();
  `;
  const idemWorkers = ["a","b"].map(label => spawn(process.execPath, ["-e", idemSource], {
    env: { ...process.env, WS: workspaceId, NS: namespace, DOC: key, OP: operationId, HASH: requestHash },
    stdio: ["ignore","pipe","pipe"]
  }));
  const idemResults = await Promise.all(idemWorkers.map(async child => {
    let out = "", err = "";
    child.stdout.on("data", c => out += c.toString());
    child.stderr.on("data", c => err += c.toString());
    const [code] = await new Promise((resolve, reject) => { child.once("error", reject); child.once("close", (code, signal) => resolve([code, signal])); });
    assert.equal(code, 0, err);
    return out.trim();
  }));
  assert.deepEqual(idemResults.sort(), ["applied","replayed"]);
  const receipt = await admin.query("SELECT response,committed_at FROM storage_operation_receipts WHERE workspace_id=$1 AND operation_id=$2", [workspaceId, operationId]);
  assert.equal(receipt.rowCount, 1);
  assert.ok(receipt.rows[0].committed_at);
  const finalDoc = await admin.query("SELECT body FROM storage_documents WHERE workspace_id=$1 AND namespace=$2 AND document_key=$3", [workspaceId,namespace,key]);
  assert.equal(finalDoc.rows[0].body.idem_count, 1);

  // Commit/restart: the OS workers have exited; a fresh pool sees the committed version and body.
  const restarted = new Pool({ connectionString: url, max: 1 });
  const persisted = await restarted.query("SELECT version,body FROM storage_documents WHERE workspace_id=$1 AND namespace=$2 AND document_key=$3", [workspaceId,namespace,key]);
  assert.equal(Number(persisted.rows[0].version), 3);
  assert.equal(persisted.rows[0].body.idem_count, 1);
  await restarted.end();
  console.log("P0_E_TWO_PROCESS_RESULT: ALL PASS");
  console.log("stale-read CAS: PASS; lost-update prevention: PASS; durable COMMIT/restart: PASS; concurrent idempotency replay: PASS");
} catch (error) {
  console.error("P0_E_TWO_PROCESS_RESULT: FAIL");
  throw error;
} finally {
  await admin.query("DELETE FROM workspaces WHERE id=$1", [workspaceId]).catch(() => undefined);
  await admin.end();
}
