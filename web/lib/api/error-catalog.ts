import type { ApiErrorCode } from "@/lib/api/types";

/** Authoritative HTTP mapping for public API error envelopes, aligned with CORE. */
export const API_ERROR_HTTP_STATUS: Record<ApiErrorCode, number> = {
  validation: 400,
  validation_error: 400,
  authentication_required: 401,
  unauthorized: 401,
  session_expired: 401,
  not_found: 404,
  tenant_not_found: 404,
  incident_not_found: 404,
  duplicate: 409,
  conflict: 409,
  first_workspace_conflict: 409,
  incident_event_conflict: 409,
  incident_key_conflict: 409,
  tenant_not_pending: 409,
  tenant_registration_conflict: 409,
  forbidden: 403,
  active_tenant_admin_required: 403,
  tenant_context_required: 403,
  platform_operator_required: 403,
  tenant_admin_required: 409,
  invalid_import: 422,
  rate_limit: 429,
  unavailable: 503,
  session_unavailable: 503,
  platform_authorization_unconfigured: 503,
  platform_authorization_unavailable: 503,
  internal_error: 500
};

/** Fallback only when a response has no recognized body.code. Explicit known codes win. */
export const API_ERROR_FALLBACK_BY_HTTP_STATUS: Record<number, ApiErrorCode> = {
  400: "validation",
  401: "authentication_required",
  403: "forbidden",
  404: "not_found",
  409: "duplicate",
  422: "invalid_import",
  429: "rate_limit",
  500: "internal_error",
  503: "unavailable"
};

export function isApiErrorCode(value: unknown): value is ApiErrorCode {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(API_ERROR_HTTP_STATUS, value);
}

/** Parse an HTTP Retry-After value. Missing/invalid values mean caller must not guess. */
export function parseRetryAfterMs(value: string | null, now = Date.now()): number | undefined {
  if (value === null) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const retryAt = Date.parse(value);
  return Number.isFinite(retryAt) ? Math.max(0, retryAt - now) : undefined;
}

