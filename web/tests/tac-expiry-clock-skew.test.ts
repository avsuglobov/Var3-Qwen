import { describe, expect, it } from "vitest";
import { canonicalTacPayload } from "@/lib/server/tac/canonical";

describe("TAC expiry clock-skew boundary", () => {
  it("canonicalizes a floored expiry while preserving a safety margin below the database max TTL", () => {
    const issuedAt = new Date("2026-12-23T07:45:53.900Z");
    const ttlSeconds = 120;
    const until = new Date(Math.floor((issuedAt.getTime() + ttlSeconds * 1000 - 5000) / 1000) * 1000);
    const lifetimeSeconds = (until.getTime() - issuedAt.getTime()) / 1000;
    expect(lifetimeSeconds).toBeLessThanOrEqual(115);
    expect(lifetimeSeconds).toBeGreaterThan(110);
    expect(canonicalTacPayload({
      keyId: "tac-test-clock",
      nonce: "00112233445566778899aabbccddeeff",
      until,
      actorId: "11111111-1111-4111-8111-111111111111",
      tenantId: "22222222-2222-4222-8222-222222222222",
      workspaceId: "33333333-3333-4333-8333-333333333333",
      scope: "workspace"
    })).toContain("|1798");
  });
});
