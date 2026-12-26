import { describe, expect, it } from "vitest";
import { API_ERROR_FALLBACK_BY_HTTP_STATUS, API_ERROR_HTTP_STATUS, isApiErrorCode } from "@/lib/api/error-catalog";

describe("shared API error catalog", () => {
  it("maps every exported public code to an explicit HTTP status", () => {
    expect(Object.keys(API_ERROR_HTTP_STATUS).length).toBeGreaterThanOrEqual(25);
    expect(API_ERROR_HTTP_STATUS.authentication_required).toBe(401);
    expect(API_ERROR_HTTP_STATUS.platform_operator_required).toBe(403);
    expect(API_ERROR_HTTP_STATUS.tenant_not_found).toBe(404);
    expect(API_ERROR_HTTP_STATUS.first_workspace_conflict).toBe(409);
    expect(API_ERROR_HTTP_STATUS.rate_limit).toBe(429);
    expect(API_ERROR_HTTP_STATUS.internal_error).toBe(500);
    expect(API_ERROR_HTTP_STATUS.unavailable).toBe(503);
  });

  it("recognizes only own catalog keys", () => {
    expect(isApiErrorCode("authentication_required")).toBe(true);
    expect(isApiErrorCode("subscription_inactive")).toBe(false);
    expect(isApiErrorCode("toString")).toBe(false);
    expect(isApiErrorCode(null)).toBe(false);
  });

  it("uses safe fallback codes for common HTTP statuses", () => {
    expect(API_ERROR_FALLBACK_BY_HTTP_STATUS[401]).toBe("authentication_required");
    expect(API_ERROR_FALLBACK_BY_HTTP_STATUS[409]).toBe("duplicate");
    expect(API_ERROR_FALLBACK_BY_HTTP_STATUS[500]).toBe("internal_error");
    expect(API_ERROR_FALLBACK_BY_HTTP_STATUS[503]).toBe("unavailable");
  });
});
