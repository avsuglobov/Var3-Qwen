import { describe, expect, it } from "vitest";
import { payPageMethods } from "@/lib/server/billing";

describe("payPageMethods", () => {
  it("shows requisites for a payable invoice when a card is configured", () => {
    expect(payPageMethods({ status: "sent", digits: "4111111111111111", onlineReady: false })).toEqual({
      requisites: true, online: false, awaitingSetup: false
    });
  });

  it("shows online payment when the provider is enabled without a card", () => {
    expect(payPageMethods({ status: "sent", digits: "", onlineReady: true })).toEqual({
      requisites: false, online: true, awaitingSetup: false
    });
  });

  it("shows both payment methods when both are configured", () => {
    expect(payPageMethods({ status: "claimed", digits: "4111111111111111", onlineReady: true })).toEqual({
      requisites: true, online: true, awaitingSetup: false
    });
  });

  it("shows the no-requisites explanation for sent and claimed invoices without payment methods", () => {
    for (const status of ["sent", "claimed"]) {
      expect(payPageMethods({ status, digits: "", onlineReady: false })).toEqual({
        requisites: false, online: false, awaitingSetup: true
      });
    }
  });

  it("does not show payment actions for paid or cancelled invoices", () => {
    for (const status of ["paid", "cancelled"]) {
      expect(payPageMethods({ status, digits: "4111111111111111", onlineReady: true })).toEqual({
        requisites: false, online: false, awaitingSetup: false
      });
    }
  });

  it("normalizes whitespace in card data and rejects unknown statuses", () => {
    expect(payPageMethods({ status: "sent", digits: "   ", onlineReady: false }).awaitingSetup).toBe(true);
    expect(payPageMethods({ status: "SENT", digits: "4111111111111111", onlineReady: false })).toEqual({
      requisites: false, online: false, awaitingSetup: false
    });
  });
});
