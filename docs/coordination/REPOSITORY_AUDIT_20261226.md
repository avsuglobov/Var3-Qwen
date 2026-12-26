# Var3-Qwen — live repository audit

**Дата:** 2026-12-26 22:56 +07:00
**Scope:** read-only GitHub/source/docs/PR/CI audit; documentation updates only in Coordination.
**Safety:** no product code, tests, workflows, config, SQL, migrations, infrastructure, main or archive refs changed; no merge/rebase/cherry-pick/deployment/fixture/database operation.

## Live refs

| Ref | HEAD at audit start | Purpose |
|---|---|---|
| main | 338685f285629ebe1a45ffdf2e6877d0f839a65e | Sole product source of truth |
| Coordination | adfd1e0c4623375494888b9dcd0ca8fcb979438d | Coordination docs before this audit commit |
| archive/2026-12-26/coordination-source | e2c5a24f6c5e54f2e7b4a6f22ce55343bfca5bf8 | Historical Coordination snapshot |
| archive/2026-12-26/core-main-audit-source | 0d06ef1e6c79b725e0e8ded41eb3a3cf325826c3 | Historical CORE/main audit evidence |
| archive/2026-12-26/integration-ui-core-merge-source | 27a7210f42397b0d29d92ed78e9a5103bfa56350 | Historical integration source |
| archive/2026-12-26/ui-core-main-audit-source | 19a36be19eea41dc69907a88a489a5eed1ef8906 | Historical UI/CORE audit evidence |

Absent from live refs: saas/w4-product-foundation, UI-frontend, core/STORAGE-001, design/UI-BASELINE-001, core/STORAGE-002, design/UI-SCENARIO-MAP-001 and temporary integration refs. Their reports are preserved in Coordination. Current inventory has six branches: main, Coordination and four archives.

main...Coordination at audit start: diverged, Coordination ahead 143 / behind 1130, merge base 749a4048ad5149a409767a757aa6336c1cc1f78d. Do not merge or rebase.

## PR and commit reconciliation

| PR | Status | Evidence |
|---|---|---|
| #127 W-4 SaaS Product Foundation | MERGED 2026-12-26 13:29:15Z | merge commit ede4e0c3b94e6537c05a5d12a4dc8b570dbf3b91; 210 files, +26,197/-94 |
| #132 UI integration | MERGED 2026-12-26 13:32:54Z | merge commit ee76655f26b7341cdd842bf4647c7ae0e1d43263; 72 files, +4,905/-239 |
| #131 | MERGED, duplicate per PR body | PR #132 is the explicit integration commit with conflict resolution |
| #133 | CLOSED, not merged | Duplicate integration PR; no additional changes |
| #130 | CLOSED, not merged | Stacked UI W-4 work; not included through this PR |

No open PRs. Current main is 16 commits ahead of code-bearing merge ee76655...; compare shows only AGENTS.md and documentation changed after that merge, not product runtime, tests, workflows or configuration.

## CI on exact current main

Run [51963329356](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51963329356) on main@338685f285629ebe1a45ffdf2e6877d0f839a65e: completed success, 4/4 jobs.

Jobs: (1) quality/tests/eval/build — TC-0201..TC-0205 synthetic validator, typecheck, lint, Vitest, color check, AI eval dry-run without network/cost, PostgreSQL production build; (2) security E2E R4/R4b/R5; (3) W-4 entitlement outbox/projection PostgreSQL 16; (4) same PostgreSQL 17.

This proves configured CI jobs on this SHA only. It does not prove all legacy writes commit-before-success, multi-instance consistency, full authorization coverage, authenticated browser acceptance or production readiness.

docs/audits/CORE_UI_ACCEPTANCE_PLAN_20261226.md is a PLAN. All 53 scenarios have initial status NOT RUN. CI PASS does not change those statuses.

## Storage decisions and implementation boundary

Owner decisions OSD-001..005: single active app instance for first release; no temporary unsafe single-server mode; acknowledge success only after PostgreSQL COMMIT; data region RF; economy DR.

Not decided: RPO/RTO, backup/WAL/object retention, RF providers/regions, BYTEA vs object storage, capacity/budget, downtime, restore-drill frequency and key custody.

CORE-STORAGE-001/002 and ADR-STORAGE-002 are design/evidence, not implementation. The legacy process-local mirror/write-behind model does not establish a universal commit-before-success guarantee. Single-instance topology does not remove that requirement. Separate W-4 transactional/TX paths do not prove every legacy snapshot mutation uses the same durable boundary.

CORE-STORAGE-ARCHITECTURE-DECISION is historical. Any suggestion there to accept an uncommitted write-behind acknowledgement is superseded by OSD-001..005 and ADR-STORAGE-002.

## API and UI consumer checkpoint

Current main source blobs checked: web/lib/api/types.ts fe4767aa321cc0bb024e69045b40c8556104cba9; error-catalog.ts b7cb2f9be0ee7436f5fdf0900f6dd7b41e90fb5e; rest-adapter.ts 166ac3656ed8458d68107fb29d8af3fd6047c533; tenants/register route be9848e5f76d62e055d852277a94289df7e005c2; first-workspace route 16587c283b3830bbc9c3e3aff97b5e7f2cf37565; workspaces route ace4f9f08417dae86cb58d7a7c4021cc33323cf2; platform pending route 6c323f8c2d1c4fe85702be067172e8f53764f3d8; SaaS product-block route a11c64ecd9c6087fc6791c3b3777383f318a7feb.

- API errors: code/detail/retryAfterMs; HTTP mapping exists; 409 fallback is duplicate; known body.code is not checked against canonical HTTP status; Retry-After is parsed but automatic retry is not initiated.
- POST /api/tenants/register: verified session only, strict {name}, server-derived actor, pending Tenant and tenant_admin membership; 202 new / 200 replay. No dedicated UI consumer confirmed.
- GET /api/workspaces and Workspace mutation routes: server-derived lifecycle/capability projection and server authorization; authenticated/race acceptance remains NOT RUN.
- GET /api/platform/tenants/pending: strict Platform Operator guard and bounded pagination; PendingTenantsView is a real UI consumer. Authenticated browser acceptance remains NOT RUN.
- Support product-block read/ticket creation has a UI consumer; admin actions, notification delivery/read-ack and business-calendar SLA remain incomplete/deferred.
- SaaS AI and onboarding/import product-block routes exist, but no confirmed UI consumer was found. Legacy /agents and legacy Leads import are not SaaS consumers.

Capability flags are presentation guidance only; mutation endpoints must re-authorize. See INTEGRATION_CONTRACTS.md for the current contract overlay.

## Blockers and readiness

Overall: NO-GO for full commercial SaaS admission. P0 blockers: Storage commit-before-success/concurrency/idempotency/blob/search/outbox durability; Auth/Session durable authority and revocation; Tenant generation fencing on every protected path; route × method × principal × scope × permission authorization matrix; canonical API error/status/409/retry/idempotency and consumer acceptance; authenticated browser E2E with approved identities plus responsive/keyboard/screen-reader evidence.

P1/external: signed TC-0201..TC-0205 Tenant/Workspace/role mappings; separate TC-W4-001/TAC/TM approval; AI accounting/provider-attempt reconciliation; full Support notification operations; RF provider and economy DR parameters. Destructive UI fixture remains DO NOT RUN unless exact safety/approval conditions are met.

## Branch hygiene

There are no active CORE/UI task branches and no open PRs. The four remaining archive refs are intentional evidence snapshots, not implementation branches. They are retained for audit/restoration provenance. No branch was deleted: there was no active temporary branch to clean up, and the connected GitHub toolset has no branch-delete action.

GitHub branch listing reports protected=false for listed refs; repository rulesets endpoint returned an empty list. Direct branch-protection detail returned 403, so detailed settings could not be inspected. Do not claim Markdown gates are technically enforced.

## Handoff reconciliation

Four Storage/UI discovery handoffs already in Coordination remain accepted as analytical deliverables only: CORE-STORAGE-001, CORE-STORAGE-002, DESIGN-UI-BASELINE-001 and DESIGN-UI-SCENARIO-MAP-001.

Seven later main handoffs are copied byte-for-byte into Coordination inbox in the audit commit: CORE-COMPREHENSIVE-REVIEW, CORE-CROSS-REVIEW-UI-P0-RESULT, CORE-INVENTORY-REVIEW-RESULT-20261226, CORE-P0-PACKAGE-DECOMPOSITION-RESULT, CORE-STORAGE-ARCHITECTURE-DECISION, CORE-UI-010 and UI-COMPREHENSIVE-REVIEW. Source SHA and historical scope remain inside each report. Copies do not imply owner acceptance of every recommendation.

## Next steps — no implementation authorization

1. QA and SECURITY roles independently review Storage, Auth/Session, Tenant fencing, authorization and current UI journeys; QA is a role, not a permanent branch.
2. CORE prepares a bounded Storage implementation proposal only after separate owner authorization; first slice must prove commit-before-success and commit-failure/crash/restart/read-after-write behavior.
3. CORE/UI freeze the API error/status/idempotency contract against current main and refresh consumer mapping.
4. Prepare authenticated browser acceptance only after approved test identities and a safe disposable environment are confirmed; 53 scenarios remain NOT RUN.
5. Resolve signed TC mappings and separately review TC-W4-001/TAC/TM gates.
6. Present costed RF/economy-DR options before owner decisions on RPO/RTO, retention, downtime and key custody.

This audit updates Coordination documentation only. It does not authorize implementation, test execution, migration, route admission, deployment, merge or archive deletion.