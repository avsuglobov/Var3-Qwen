#!/usr/bin/env node
/**
 * Deterministic inventory for API route handlers and likely server-action/worker files.
 * This is an inventory gate, not proof that a handler is safely migrated.
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const webRoot = path.join(root, "web");
const output = process.argv.includes("--json") ? "json" : "markdown";
const sourceExt = new Set([".ts", ".tsx", ".js", ".mjs"]);
const skip = new Set(["node_modules", ".next", "dist", "build", "coverage", ".git"]);
const read = (file) => { try { return fs.readFileSync(file, "utf8"); } catch { return ""; } };

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a,b)=>a.name.localeCompare(b.name))) {
    if (entry.isDirectory() && !skip.has(entry.name)) found.push(...walk(path.join(dir, entry.name)));
    else if (entry.isFile() && sourceExt.has(path.extname(entry.name))) found.push(path.join(dir, entry.name));
  }
  return found;
}
const rel = (file) => path.relative(root, file).split(path.sep).join("/");
const files = walk(webRoot);
const routes = files.filter((f) => /(?:^|[/\\])route\.(?:ts|tsx|js|mjs)$/.test(f));
const actionFiles = files.filter((f) => {
  const src = read(f);
  return /^\s*['"]use server['"];?/m.test(src) || /\buse server\b/.test(src);
});
const workerFiles = files.filter((f) => /(?:worker|webhook|cron|schedule|queue|consumer|processor)/i.test(path.basename(f)) &&
  !routes.includes(f) && !actionFiles.includes(f));

function classify(file) {
  const src = read(file);
  const methods = [...src.matchAll(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b|export\s+const\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s*=/g)]
    .map(m => m[1] || m[2]);
  const writes = /\b(?:POST|PUT|PATCH|DELETE)\b/.test(methods.join(" ")) ||
    /\b(?:executeCommand|\.create\(|\.update\(|\.delete\(|\.insert\(|writeFile|unlink|rename)\b/.test(src);
  const directSql = /\b(?:INSERT\s+INTO|UPDATE\s+[\w.]+\s+SET|DELETE\s+FROM|\.query\s*\()/i.test(src);
  const legacy = /\b(?:createLocalApi|StorageLike|withFaults|writeFileSync|readFileSync|createSearchSync|getAuthoritativeStorage|repoOf|getServerStore|createStorageDriver)\b/.test(src);
  const tx = /\bexecuteCommand\s*\(/.test(src);
  const klass = writes ? "mutation" : "read-or-unknown";
  const normalizedPath = rel(file).toLowerCase();
  const domain = /crm|lead|contact|company|deal/.test(normalizedPath) ? "crm" :
    /collections/.test(normalizedPath) ? "shared-collections" :
    /conversation|message|channel|inbox|email|telegram|messenger|widget|webhook|hook|mail|avito|vk/.test(normalizedPath) ? "communications" :
    /calendar|booking|task|workflow|routing/.test(normalizedPath) ? "operations" :
    /document|approval|course|knowledge|attachment|export|import/.test(normalizedPath) ? "content" :
    /billing|payment|integration|subscription/.test(normalizedPath) ? "platform" :
    /auth|api-key|tenant|workspace|membership|user/.test(normalizedPath) ? "identity-tenancy" :
    /analytics|report|search|metric/.test(normalizedPath) ? "analytics" : "system";
  return { path: rel(file), methods, class: klass, domain, usesExecuteCommand: tx,
    directSqlOrFileMutation: directSql || legacy, legacyPersistenceEvidence: legacy,
    status: tx ? "candidate-txcore-review-required" : legacy ? "legacy-path-review-required" : directSql ? "direct-persistence-review-required" : "unverified" };
}
const records = [
  ...routes.map(f => ({ kind: "api-route", ...classify(f) })),
  ...actionFiles.map(f => ({ kind: "server-action-file", ...classify(f) })),
  ...workerFiles.map(f => ({ kind: "worker-candidate", ...classify(f) }))
].sort((a,b)=>a.path.localeCompare(b.path) || a.kind.localeCompare(b.kind));
const unique = [...new Map(records.map(r => [r.kind + ":" + r.path, r])).values()];
if (output === "json") {
  const countBy = (field) => Object.fromEntries([...new Set(unique.map((row) => row[field]))].sort().map((key) => [key, unique.filter((row) => row[field] === key).length]));
  process.stdout.write(JSON.stringify({ schemaVersion: 1, generatedAt: null, counts: {
    apiRoutes: routes.length, serverActionFiles: actionFiles.length, workerCandidates: workerFiles.length,
    total: unique.length, unverified: unique.filter(r=>r.status==="unverified").length,
    routeDiscoveryCoverage: routes.length === 0 ? 0 : 100
  }, domains: countBy("domain"), statuses: countBy("status"), records: unique }, null, 2) + "\n");
} else {
  process.stdout.write("# Transaction Core route/worker inventory\n\n");
  process.stdout.write("| Kind | Path | Methods | Class | Domain | TX command | Legacy/direct mutation | Status |\n|---|---|---|---|---|---:|---:|---|\n");
  for (const r of unique) process.stdout.write(`| ${r.kind} | ${r.path} | ${r.methods.join(",") || "—"} | ${r.class} | ${r.domain} | ${r.usesExecuteCommand ? "yes" : "no"} | ${r.directSqlOrFileMutation ? "yes" : "no"} | ${r.status} |\n`);
  process.stdout.write(`\nTotal: ${unique.length}; API routes: ${routes.length}; server-action files: ${actionFiles.length}; worker candidates: ${workerFiles.length}.\n`);
}
if (unique.length === 0) {
  process.stderr.write("No route/action/worker candidates discovered; check web/ root.\n");
  process.exitCode = 2;
}
