# CORE Tenant Isolation — adversarial analysis plan (2026-12-30)

## Scope and guardrails

Execution branch: `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`.
Baseline HEAD at start: `904131436ac8e9f73f17337d7902c849b16cc8a1`.
Coordination branch: `Coordination`.

Work proceeds only on the existing CORE branch. No new branches or PRs; no changes to `main`; no force-push, rebase, history rewrite, merge, deployment, production/staging/shared database operations, provider activation, or customer-data admission. AUDIT-008/009 remain OPEN and customer-data admission remains NO-GO unless separately authorized by the project owner.

## Adversarial work blocks

1. **Storage / F-02 driver isolation**
   - Exercise PostgreSQL, File and SQLite through their real adapters and production store entry points.
   - Use two independent Tenant/Workspace identities with distinct blob bodies, search documents/results, metadata and counts.
   - Attack namespace selection, direct IDs, missing/invalid Tenant context, global fallback, stale mappings and unsupported-driver reads/writes.
   - Verify unsupported drivers fail closed before any data access or mutation; retain legacy non-Tenant behavior only where explicitly intended.
   - Add regression coverage for every confirmed bypass and validate against PostgreSQL 16/17 plus File/SQLite implementations.

2. **Public API search**
   - Enumerate all public search/list/count/metadata APIs and trace their production call paths.
   - Run A/B Tenant adversarial cases for filters, pagination, totals, metadata, direct IDs, malformed inputs, errors and parallel requests.
   - Assert neither foreign content nor side-channel metadata/counts leak.

3. **Public HTTP routes**
   - Exercise `/pay/[id]`, `/book/[slug]`, `/rate/[token]`, `/widget/[token]` through production HTTP server.
   - Attempt Tenant/Workspace spoofing through path, query, body and headers; token replay, revoked/suspended mappings, invalid and foreign tokens.
   - Verify response binding, ownership and absence of foreign reads or side effects.

4. **Outbound events / webhook and export**
   - Use real local HTTP consumers and concurrent A/B Tenant events.
   - Race mapping changes, revocation and suspension against delivery; cover timeout, retry, replay, restart and parallel workers.
   - Verify destination, credentials, payload, status and idempotency are bound to the originating active Tenant; no cross-tenant delivery or duplicates.
   - If safe retry is missing, implement it only with an explicit idempotency contract and regression evidence.

5. **CRM / STT**
   - Exercise production adapters with concurrent Tenant contexts and distinct credentials/configuration.
   - Verify quotas, usage ledger, traces, errors, fallback and restart behavior cannot mix Tenant identity or data.
   - Test fail-closed behavior before external provider side effects.

6. **Workers / lifecycle**
   - Exercise PostgreSQL 16 and 17 with active, pending, suspended, unmapped and revoked Tenant/Workspace states.
   - Race lifecycle/mapping changes immediately before external side effects; include parallel ticks and process restart.
   - Verify each tick re-resolves authorization and cannot act for stale or foreign mappings.

## Method and evidence

For every scenario: document threat precondition, production entry point, expected isolation property, observed result and evidence. Prefer real PostgreSQL and real File/SQLite drivers plus production HTTP boundaries; mocks may be used only outside the boundary under test. Every confirmed defect receives a regression test, root-cause fix and rerun. Do not weaken guards to satisfy tests.

Run focused suites after each block, then full CI, lint, typecheck, unit, production build, affected integration suites and PostgreSQL 16/17 acceptance against the exact final commit. Preserve workflow run URLs, job conclusions, artifacts, HTTP traces and relevant logs. Maintain an explicit matrix of PASS / FAIL / BLOCKED / NOT COVERED and residual risks.

## Exit criteria

No security acceptance or readiness claim until all requested production-boundary scenarios are evidenced on the exact final SHA. Any missing real-driver/HTTP evidence, unresolved leak, failed workflow or unverified artifact means NOT PASS. This work does not close AUDIT-008/009 and does not authorize customer-data admission.

## Start handoff

The Coordination gate and baseline were recorded in [CORE-TENANT-ISOLATION-ADVERSARIAL-START-20261230](https://github.com/avsuglobov/Var3-Qwen/blob/Coordination/docs/coordination/handoffs/inbox/CORE-TENANT-ISOLATION-ADVERSARIAL-START-20261230.md). The CORE branch HEAD was re-fetched immediately before this plan was written and matched the recorded baseline SHA above.
