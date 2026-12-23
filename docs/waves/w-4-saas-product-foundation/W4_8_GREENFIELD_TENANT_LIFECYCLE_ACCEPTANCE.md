# W-4.8 — Greenfield Tenant lifecycle acceptance report

**Date:** 2026-12-23  
**Repository:** `avsuglobov/Var3-Qwen`  
**Branch:** `saas/w4-product-foundation`  
**Accepted HEAD:** `f81840ed8c68f3f21ce89467d6518c60fcbcba61`  
**PR:** [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127) — Draft, unmerged.

## Result

<badge>PASS — PostgreSQL 16 and 17</badge>

- [W-4 TC/TX PostgreSQL acceptance run 51300643267](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51300643267): PG16 and PG17 jobs both completed successfully.
- [General CI run 51300643513](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51300643513): quality/tests/build and security E2E jobs both completed successfully.
- W-3.1 PostgreSQL 16/17, W-0.1 migrations, Transactional Core drift-check and the triggered W-2/OFQ-1 contract workflows also completed successfully on the same HEAD.

## Tested behavior

1. Greenfield registration atomically creates a pending Tenant, active initial Tenant Admin membership and mandatory audit record.
2. Platform Operator grant used by the integration test is synthetic and inserted only in the disposable CI database.
3. Concurrent activation requests serialize correctly: exactly one succeeds; the other is rejected after the Tenant leaves pending state.
4. Activation advances Tenant `generation_epoch` and synchronizes membership `scope_generation_epoch` and `version`.
5. Tenant Admin provisions the first Workspace through the existing atomic provisioning service; the approved mapping, Workspace Admin membership and audit record are verified.
6. Activation without an independent Platform Operator grant is denied and the Tenant remains pending.

## Scope and safety

- Tests use disposable GitHub Actions PostgreSQL services only.
- No production Platform Operator grant was issued.
- No staging/production database, credentials, DDL, migrations, deployment, payments, enrollment or cutover were touched.
- No UI source, CSS, layout or visual tests were changed.
- No API contract changed in W-4.8.

## Disposition

W-4.8 is **closed as an implementation and CI acceptance slice**. It is not a production-readiness declaration and does not close the remaining W-4 owner/external gates: TC source/mapping approvals, production grant issuance after deployment, TC/TAC/TM runtime provisioning, commercial catalog decisions, operational billing/AI usage integration, and route canary authorization.
