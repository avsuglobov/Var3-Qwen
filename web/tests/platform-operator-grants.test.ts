import { describe, expect, it } from "vitest";
import { createMockPlatformOperatorGrantReader } from "./helpers/platform-operator-grants";

describe("in-memory Platform Operator test grants", () => {
  it("allows only explicitly seeded active grants", async () => {
    const hasGrant = createMockPlatformOperatorGrantReader([
      { userId: "operator-active", status: "active" },
      { userId: "operator-revoked", status: "revoked" }
    ]);
    await expect(hasGrant("operator-active")).resolves.toBe(true);
    await expect(hasGrant("operator-revoked")).resolves.toBe(false);
    await expect(hasGrant("ordinary-user")).resolves.toBe(false);
  });

  it("does not grant authority from Tenant Admin role or implicit defaults", async () => {
    const hasGrant = createMockPlatformOperatorGrantReader([]);
    await expect(hasGrant("tenant-admin")).resolves.toBe(false);
  });
});
