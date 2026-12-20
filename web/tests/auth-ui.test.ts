import { describe, expect, it } from "vitest";
import { isAuthReadOnly } from "@/lib/selectors/auth-ui";
import type { AuthStatus } from "@/lib/api/hooks";

const status = (mode: AuthStatus["mode"], role: AuthStatus["user"] extends infer U ? (U extends { role: infer R } ? R : never) : never): AuthStatus => ({
  mode,
  unlocked: true,
  user: role ? { login: "test", role } : null
});

describe("UI access state", () => {
  it("fails closed while loading, after an error, and without status data", () => {
    expect(isAuthReadOnly({ isPending: true, isError: false, data: undefined })).toBe(true);
    expect(isAuthReadOnly({ isPending: false, isError: true, data: undefined })).toBe(true);
    expect(isAuthReadOnly({ isPending: false, isError: false, data: undefined })).toBe(true);
  });

  it("keeps the intentional open mode writable", () => {
    expect(isAuthReadOnly({ isPending: false, isError: false, data: status("open", null) })).toBe(false);
  });

  it("allows only resolved admin and manager roles in authenticated modes", () => {
    expect(isAuthReadOnly({ isPending: false, isError: false, data: status("users", "admin") })).toBe(false);
    expect(isAuthReadOnly({ isPending: false, isError: false, data: status("users", "manager") })).toBe(false);
    expect(isAuthReadOnly({ isPending: false, isError: false, data: status("users", "viewer") })).toBe(true);
    expect(isAuthReadOnly({ isPending: false, isError: false, data: status("users", null) })).toBe(true);
  });
});
