import { describe, expect, it } from "vitest";
import { tacExpiryAt } from "@/lib/server/tac/issuer";

describe("TAC expiry clock-skew boundary", () => {
  it("keeps the signed expiry below the DB-enforced max TTL despite fractional clock skew", () => {
    const issuedAt = new Date("2026-12-23T07:45:53.900Z");
    const until = tacExpiryAt(120, 120, issuedAt);
    const lifetimeSeconds = (until.getTime() - issuedAt.getTime()) / 1000;
    expect(lifetimeSeconds).toBeLessThanOrEqual(115);
    expect(lifetimeSeconds).toBeGreaterThan(110);
  });

  it("rejects a requested TTL beyond the key's configured maximum", () => {
    expect(() => tacExpiryAt(120, 60, new Date("2026-12-23T07:45:53.900Z")))
      .toThrow("TAC TTL is outside the permitted range");
  });
});
