import { describe, expect, it } from "vitest";
import {
  availableTokens,
  assertReservationTransition,
  validateOperationIdentity
} from "@/lib/server/saas/billing-contract";

describe("W-4 SaaS billing and AI usage contracts", () => {
  it("subtracts settled usage and active reservations from the period limit", () => {
    expect(availableTokens({ limit: 1_000, settledUsed: 200, activeReserved: 300 })).toBe(500);
  });

  it("never returns a negative quota", () => {
    expect(availableTokens({ limit: 100, settledUsed: 80, activeReserved: 50 })).toBe(0);
  });

  it("rejects malformed quota snapshots", () => {
    expect(() => availableTokens({ limit: -1, settledUsed: 0, activeReserved: 0 })).toThrow();
  });

  it("permits only terminal transitions from a live reservation", () => {
    expect(() => assertReservationTransition("reserved", "settled")).not.toThrow();
    expect(() => assertReservationTransition("settled", "released")).toThrow();
    expect(() => assertReservationTransition("expired", "settled")).toThrow();
  });

  it("validates stable idempotency identities", () => {
    expect(() => validateOperationIdentity("ai:op-1", "settlement:1")).not.toThrow();
    expect(() => validateOperationIdentity("bad identity", "settlement:1")).toThrow();
  });
});
