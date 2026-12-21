import { describe, expect, it } from "vitest";
import { resolveAuthGateMode } from "@/lib/selectors/auth-gate-mode";

const snapshot = (overrides: Partial<Parameters<typeof resolveAuthGateMode>[0]> = {}) => ({
  isPending: false,
  isSuccess: true,
  isError: false,
  data: { mode: "users" as const, unlocked: true },
  forced: false,
  ...overrides
});

describe("resolveAuthGateMode — fail-closed startup", () => {
  it("does not render the application while auth status is pending, even with stale open data", () => {
    expect(resolveAuthGateMode(snapshot({
      isPending: true,
      isSuccess: false,
      data: { mode: "open", unlocked: true }
    }))).toBe("loading");
  });

  it("keeps the application closed when the auth status request fails", () => {
    expect(resolveAuthGateMode(snapshot({ isSuccess: false, isError: true, data: null }))).toBe("error");
  });

  it("opens only an explicitly allowed open mode", () => {
    expect(resolveAuthGateMode(snapshot({ data: { mode: "open", unlocked: true } }))).toBe("open");
  });

  it("opens a configured session only after status confirms it is unlocked", () => {
    expect(resolveAuthGateMode(snapshot({ data: { mode: "users", unlocked: true } }))).toBe("open");
  });

  it("requires login when users exist but the session is locked", () => {
    expect(resolveAuthGateMode(snapshot({ data: { mode: "users", unlocked: false } }))).toBe("login");
  });

  it("preserves the PIN migration gate", () => {
    expect(resolveAuthGateMode(snapshot({ data: { mode: "pin", unlocked: false } }))).toBe("pin");
  });

  it("preserves the first-run setup gate", () => {
    expect(resolveAuthGateMode(snapshot({ data: { mode: "setup", unlocked: false } }))).toBe("setup");
  });

  it("does not reopen the app after a forced auth failure", () => {
    expect(resolveAuthGateMode(snapshot({ forced: true }))).toBe("login");
  });
});
