import { describe, expect, it } from "vitest";
import { canonicalTacPayload, createTacNonce } from "@/lib/server/tac/canonical";

const base = {
  keyId: "tac-202612-dev-1",
  nonce: "00112233445566778899aabbccddeeff",
  until: new Date("2026-12-23T00:02:00.999Z"),
  actorId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
  workspaceId: "33333333-3333-4333-8333-333333333333",
  scope: "workspace" as const
};

describe("TAC canonical payload", () => {
  it("matches the database canonical field order and floors expiry to epoch seconds", () => {
    expect(canonicalTacPayload(base)).toBe(
      "tac-202612-dev-1|00112233445566778899aabbccddeeff|1797984120|11111111-1111-4111-8111-111111111111|22222222-2222-4222-8222-222222222222|33333333-3333-4333-8333-333333333333|workspace"
    );
  });

  it("normalizes UUID text to PostgreSQL uuid::text lowercase bytes", () => {
    expect(canonicalTacPayload({
      ...base,
      actorId: base.actorId.toUpperCase(),
      tenantId: base.tenantId.toUpperCase(),
      workspaceId: base.workspaceId.toUpperCase()
    })).toBe(canonicalTacPayload(base));
  });

  it("uses a fresh 128-bit hexadecimal nonce", () => {
    const first = createTacNonce();
    const second = createTacNonce();
    expect(first).toMatch(/^[0-9a-f]{32}$/);
    expect(second).toMatch(/^[0-9a-f]{32}$/);
    expect(second).not.toBe(first);
  });

  it("rejects tenant scope with a workspace id", () => {
    expect(() => canonicalTacPayload({ ...base, scope: "tenant" })).toThrow("Invalid TAC scope");
  });

  it("rejects malformed identities and nonce", () => {
    expect(() => canonicalTacPayload({ ...base, actorId: "not-a-uuid" })).toThrow("Invalid TAC identity");
    expect(() => canonicalTacPayload({ ...base, nonce: "short" })).toThrow("Invalid TAC key identifier or nonce");
  });
});
