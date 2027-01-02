import assert from "node:assert/strict";
import test from "node:test";
import { drainRequestFailures, requestFailureRecord } from "./audit-request-failures.mjs";

function request({ url = "https://example.test/api/workspaces?token=must-not-leak", method = "GET",
  resourceType = "fetch", errorText = "net::ERR_CONNECTION_RESET" } = {}) {
  return {
    url: () => url,
    method: () => method,
    resourceType: () => resourceType,
    failure: () => errorText === undefined ? undefined : ({ errorText })
  };
}

test("records method, resource type, pathname and a recognized Playwright network error", () => {
  assert.deepEqual(requestFailureRecord(request()), {
    method: "GET", resourceType: "fetch", path: "/api/workspaces", error: "net::ERR_CONNECTION_RESET"
  });
});

test("normalizes an aborted request without treating it as success or dropping it", () => {
  const record = requestFailureRecord(request({ url: "https://example.test/api/backups?secret=x",
    method: "POST", resourceType: "xhr", errorText: "net::ERR_ABORTED" }));
  assert.deepEqual(record, {
    method: "POST", resourceType: "xhr", path: "/api/backups", error: "net::ERR_ABORTED"
  });
});

test("replaces missing, malformed and arbitrary error text with unknown", () => {
  for (const errorText of [undefined, "", "socket reset with https://private.test/?token=secret",
    "Error: user=private@example.test"]) {
    assert.equal(requestFailureRecord(request({ errorText })).error, "unknown");
  }
});

test("does not expose malformed request URLs", () => {
  assert.equal(requestFailureRecord(request({ url: "not a URL" })).path, "(invalid-url)");
});

test("drains diagnostics into a manifest snapshot and clears the live queue", () => {
  const audit = { requestFailures: [requestFailureRecord(request()), requestFailureRecord(request({
    url: "https://example.test/api/backups", errorText: "net::ERR_ABORTED"
  }))] };
  const manifestSnapshot = drainRequestFailures(audit);
  assert.equal(manifestSnapshot.length, 2);
  assert.equal(manifestSnapshot[0].path, "/api/workspaces");
  assert.deepEqual(audit.requestFailures, []);
});

test("returns an empty snapshot for missing audit diagnostics", () => {
  assert.deepEqual(drainRequestFailures(null), []);
  assert.deepEqual(drainRequestFailures({}), []);
});
