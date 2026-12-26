# W-4 Public API Error Catalog and Retry Policy

**Status:** CORE implementation candidate; UI consumer review required.  
**CORE source:** `saas/w4-product-foundation`.  
**Scope:** public HTTP error envelopes, shared TypeScript client errors and retry metadata.  
**Non-scope:** PostgreSQL SQLSTATE values, business decision discriminants, payment/provider outcomes and internal logs.

## 1. Response envelope

A public API error response uses:

- `code`: stable machine-readable code;
- `message`: user-safe text (may be localized);
- `detail`: optional machine-readable diagnostic detail; never put secrets, SQL, tokens, credentials or private identity data here;
- HTTP status: authoritative transport category.

The client preserves an explicit recognized `code`. If the body is missing, malformed or contains an unknown code, it falls back by HTTP status. Unknown codes must not crash the UI.

## 2. Canonical public codes and HTTP mapping

| Code | HTTP | Meaning / client action |
|---|---:|---|
| `validation` | 400 | Request/body validation failed; correct input |
| `validation_error` | 400 | Legacy/domain alias for validation; preserve until callers migrate |
| `authentication_required` | 401 | Session missing/expired; authenticate again |
| `unauthorized` | 401 | Legacy alias; authenticate again |
| `session_expired` | 401 | Session no longer valid; authenticate again |
| `forbidden` | 403 | Authenticated principal lacks access; do not retry |
| `active_tenant_admin_required` | 403 | Active Tenant Admin membership required |
| `tenant_context_required` | 403 | A valid Tenant request context is unavailable |
| `platform_operator_required` | 403 | Independent Platform Operator grant required |
| `not_found` | 404 | Resource/route not found |
| `tenant_not_found` | 404 | Tenant does not exist or is not visible to this operation |
| `incident_not_found` | 404 | Support incident not found |
| `duplicate` | 409 | Existing legacy duplicate/conflict; inspect explicit code |
| `conflict` | 409 | State/version/idempotency conflict; refresh and resolve before retry |
| `first_workspace_conflict` | 409 | First Workspace state is ambiguous or already changed |
| `incident_event_conflict` | 409 | Incident event key/content conflict |
| `incident_key_conflict` | 409 | Incident key uniqueness conflict |
| `tenant_not_pending` | 409 | Tenant is no longer pending; refresh operator queue |
| `tenant_registration_conflict` | 409 | Existing Tenant registration requires review |
| `tenant_admin_required` | 409 | Tenant lifecycle invariant requires an active Tenant Admin (existing route status retained) |
| `invalid_import` | 422 | Import content is structurally unacceptable |
| `rate_limit` | 429 | Rate/assistant operation limit; obey Retry-After if supplied |
| `unavailable` | 503 | Dependency/service temporarily unavailable |
| `session_unavailable` | 503 | Server session persistence unavailable |
| `platform_authorization_unconfigured` | 503 | Platform authorization is not configured |
| `platform_authorization_unavailable` | 503 | Platform grant lookup unavailable |
| `internal_error` | 500 | Unexpected internal failure; do not expose internals |

The exported `ApiErrorCode` and `API_ERROR_HTTP_STATUS` in `web/lib/api/types.ts` and `web/lib/api/error-catalog.ts` are the shared source for this list and status mapping. New public codes must be added to both the type and exhaustive map, with a test and documentation entry.

## 3. Fallback mapping

When there is no recognized body code:

| HTTP | Fallback code |
|---:|---|
| 400 | `validation` |
| 401 | `authentication_required` |
| 403 | `forbidden` |
| 404 | `not_found` |
| 409 | `duplicate` (legacy compatibility only) |
| 422 | `invalid_import` |
| 429 | `rate_limit` |
| 500 | `internal_error` |
| 503 | `unavailable` |
| Other | `unavailable` |

An explicit recognized body code always takes precedence over the fallback. In particular, a 409 with `conflict` must not be collapsed to `duplicate`.

## 4. Retry and idempotency policy

The adapter does **not** retry requests automatically.

| Category | Automatic retry | Guidance |
|---|---|---|
| 400 / validation | No | Correct the request |
| 401 / authentication | No | Re-authenticate; then re-fetch state |
| 403 / authorization | No | Do not retry until authority changes |
| 404 | No | Refresh navigation/resource state |
| 409 / conflict | No | Re-fetch authoritative state; resolve conflict |
| 422 / invalid import | No | Correct source/mapping |
| 429 / rate limit | No blind retry | Respect parsed `Retry-After`; retry only after delay and only if operation replay is safe |
| 500 / internal error | No mutation retry | Surface failure; GET may be manually retried with bounded caller policy |
| 503 / unavailable | No mutation retry | GET may be manually retried; mutation retry requires an explicit idempotency/replay contract |
| Network failure | No automatic retry | Treat mutation outcome as unknown unless endpoint-specific replay semantics prove safety |

The REST adapter parses `Retry-After` delta-seconds or HTTP-date into `ApiError.retryAfterMs`. Missing/invalid headers produce `undefined`; the client must not invent a delay. Parsing metadata does not authorize replay.

Mutation replay is allowed only where the endpoint has a documented stable idempotency key or deterministic replay contract. Do not retry registration, activation, provisioning, imports, payments, refunds or other state transitions with a new operation identity after an ambiguous response.

## 5. Codes deliberately outside ApiErrorCode

These are domain decisions or lower-level database outcomes, not generic HTTP error-envelope codes:

- Entitlement decisions: `subscription_inactive`, `plan_unpublished`, `entitlement_missing`, `entitlement_invalid`, `limit_exceeded`.
- Quota domain errors: `quota_exceeded`, `quota_unavailable` (must be mapped by the calling route into a public HTTP envelope before being exposed to a client).
- PostgreSQL SQLSTATEs such as `23505`, `23514`, `42501`, `55000`, `P0001`, `57P01`: server/test diagnostics only; never expose raw SQLSTATE as a public UI code.

Do not merge these categories into the HTTP error union without a specific route-level contract and status decision.

## 6. Compatibility and rollout

- Existing codes are retained; this change is additive.
- Legacy `validation_error` and `unauthorized` remain recognized aliases.
- Legacy 409 responses without a code still map to `duplicate`; explicit 409 codes are preserved.
- Unknown future codes degrade to a known status fallback, while diagnostics remain available to logs.
- The API response shape is unchanged; `retryAfterMs` is client-side metadata parsed from the standard HTTP header.
- UI must use unknown-code fallback and must not invent new error strings.

## 7. Verification evidence

- `web/tests/api-error-catalog.test.ts`: exhaustive status/category examples, own-key recognition and Retry-After parsing.
- `web/tests/platform-pending-tenants.route.test.ts`: operator guard and request validation.
- Full TypeScript, lint and Vitest checks remain pending until CI completes on the resulting CORE SHA.
