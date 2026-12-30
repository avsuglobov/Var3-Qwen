import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const reportPath = process.argv[2];
const expectedCount = Number(process.argv[3]);
const expectedFiles = process.argv.slice(4);
if (!reportPath || !Number.isInteger(expectedCount) || expectedCount < 1 || expectedFiles.length !== expectedCount) {
  throw new Error("Usage: node assert-vitest-no-skips.mjs <report.json> <expected-file-count> <file>...");
}
const report = JSON.parse(readFileSync(reportPath, "utf8"));
assert.equal(report.numFailedTests, 0, "required PostgreSQL suites contain failed tests");
assert.equal(report.numPendingTests, 0, "required PostgreSQL suites must not be skipped or pending");
assert.ok(report.numPassedTests > 0, "required PostgreSQL suites must execute tests");
const resultNames = (report.testResults ?? []).map((result) => path.basename(result.name ?? ""));
for (const file of expectedFiles) {
  assert.ok(resultNames.includes(path.basename(file)), `required test file did not execute: ${file}`);
}
process.stdout.write(`Vitest evidence verified: ${report.numPassedTests} passed, 0 failed, 0 skipped across ${resultNames.length} required files.\n`);
