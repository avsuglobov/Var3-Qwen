# CORE-UI-008 — Align UI HTTP 500 fallback expectation with shared API error catalog

**Status:** ready for UI action  
**Created:** 2026-12-26  
**CORE source:** `saas/w4-product-foundation`; fixes committed in `2b57beac15c78cacec4dc2bb11cd63c537181383` (HTTP 500 contract), `567eea7115c01d0520eededa6a7508352431aa1f` (route inventory count), and `81f6b944b2140ce1458c93f7bd30075cea7dd927` (Workspace lifecycle route mock).

## Finding

The UI static acceptance workflow failed one test in `web/tests/rest-adapter.test.ts`:

- Test: `ошибка без JSON-тела → код по статусу, запасное сообщение`
- Actual: `internal_error`
- Expected by UI test: `unavailable`

This expectation conflicts with the shared CORE API error catalog. The canonical mapping is:

- HTTP 500 → `internal_error`
- HTTP 503 → `unavailable`

The CORE server emits `internal_error` for unexpected exceptions and uses 503/`unavailable` for service unavailability. Do not change the server catalog or map all 500 responses to `unavailable` merely to satisfy the stale UI test.

## Required UI change

In UI branch `UI-frontend`, update only the affected test expectation in `web/tests/rest-adapter.test.ts`:

- expect `internal_error` for an empty/non-JSON HTTP 500 response;
- keep the existing HTTP 503 expectation as `unavailable`;
- keep network-fetch rejection as `unavailable`;
- retain fallback message assertion unless the implementation has independently changed.

No UI runtime behavior change is requested. No automatic retry behavior is authorized.

## Verification evidence

Original failure evidence was on CORE commit `c44ac969a505eb558407c3cf705ef9c9a8791043`; the CORE-owned test defects are now corrected in the commits above:
- UI TypeScript: PASS
- UI ESLint: PASS
- UI production build: PASS
- UI focused Workspace selection tests: PASS
- UI full Vitest: FAIL, exactly one failure in the HTTP 500 fallback expectation.
- CORE shared API catalog tests passed.
- CORE main Vitest also exposed separate CORE-owned test defects. Those have been corrected in CORE; fresh full CI on the latest CORE SHA is still required.

Workflow: UI W-4 static acceptance, run `51906477963`, job `160481608854`.

## Boundaries

- Do not modify CORE or Coordination from UI.
- Do not weaken tests or suppress the full Vitest suite.
- Keep HTTP 500 and 503 semantics distinct.
- UI static acceptance is not authenticated UI acceptance.
- The owner-approved synthetic fixture remains limited to local disposable PostgreSQL database `aiws_audit`; no CI/shared/remote/staging/production use.

## Acceptance

1. UI commits the test-only expectation correction to `UI-frontend`.
2. UI reports exact resulting SHA.
3. Full UI static acceptance reruns and passes without skipped failures.
4. Authenticated fixture is tracked separately with exact CORE/UI SHAs and cleanup evidence.
