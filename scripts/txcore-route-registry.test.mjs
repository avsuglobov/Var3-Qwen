import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const scanner = path.join(here, "txcore-route-registry.mjs");

test("registry discovers API routes, server actions and worker candidates", () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "txcore-registry-"));
  try {
    const write = (name, body) => {
      const file = path.join(temp, "web", name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, body);
    };
    write("app/api/v1/leads/route.ts", "export async function GET() { return Response.json([]); }\nexport async function POST() { await executeCommand(pool, spec); }");
    write("app/actions/leads.ts", "'use server';\nexport async function createLead() { return null; }");
    write("lib/server/email-worker.ts", "export async function processEmail() { return null; }");

    const run = spawnSync(process.execPath, [scanner, "--json"], { cwd: temp, encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    const result = JSON.parse(run.stdout);
    assert.equal(result.counts.apiRoutes, 1);
    assert.equal(result.counts.serverActionFiles, 1);
    assert.equal(result.counts.workerCandidates, 1);
    assert.equal(result.records.length, 3);
    assert.equal(result.counts.routeDiscoveryCoverage, 100);
    assert.equal(result.domains.crm, 2);

    const route = result.records.find((row) => row.kind === "api-route");
    assert.deepEqual(route.methods, ["GET", "POST"]);
    assert.equal(route.domain, "crm");
    assert.equal(route.usesExecuteCommand, true);
    assert.equal(route.status, "candidate-txcore-review-required");
    const action = result.records.find((row) => row.kind === "server-action-file");
    assert.equal(action.path, "web/app/actions/leads.ts");
    const worker = result.records.find((row) => row.kind === "worker-candidate");
    assert.equal(worker.path, "web/lib/server/email-worker.ts");
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
