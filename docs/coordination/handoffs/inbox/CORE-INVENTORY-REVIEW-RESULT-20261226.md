# CORE independent inventory review — result

**Date:** 2026-12-26  
**Role:** CORE — Architecture, Security, DB and System Changes  
**Review type:** read-only, independent review  
**Repository:** `avsuglobov/Var3-Qwen`

## 1. Executive conclusion

| Document | Verdict | Summary |
|---|---|---|
| `docs/coordination/CORE_INVENTORY.md` | **PASS WITH GAPS** | The main server domains are represented, but the inventory is not yet a complete runtime/package map. Several important domains are bundled, some security dependencies are not explicit, and the per-module evidence is too coarse. |
| `docs/coordination/UI_INVENTORY.md` | **PASS WITH GAPS** | The main UI surfaces are represented. The document does not consistently distinguish a screen/component from a real API consumer, a legacy adapter from a SaaS consumer, or a static UI check from authenticated acceptance. |
| `docs/coordination/MIGRATION_REGISTER.md` | **NOT READY** | Useful strategic decomposition, but not yet an executable migration register: source file sets, exact source SHAs, dependencies, evidence and acceptance gates are not populated per package. Several packages need splitting and their priorities/dependencies need correction. |

**No package is declared ready to migrate by this review.** This is an analytical inventory review, not a transfer authorization, implementation approval, production-readiness decision, or permission to run fixtures/migrations.

## 2. Source refs and review scope

The following refs were re-verified against GitHub during this review:

| Ref | Verified SHA | Result |
|---|---|---|
| `main` | `2f3c312d6f779d6f13e76c212ec8cbb24e721d2f` | Exact ref verified |
| CORE `saas/w4-product-foundation` | `acaf7d48f2aa0849d36476b96190964a3bf1edc4` | Exact ref verified; identical to this SHA |
| UI `UI-frontend` | `a424e2173cd90da873e426a7138dd3c6534d2456` | Exact ref verified; identical to this SHA |
| Coordination `Coordination` | `adc622fb39da29314c27b554b3ec1705a9a84aaf` | Six commits ahead of the older `5375266...` snapshot |

The three reviewed inventory documents and the CORE review request are present on Coordination HEAD `adc622f...`. The inventory source SHAs for main, CORE and UI still match the exact refs above; there were no later code commits on CORE or UI relative to the stated source snapshots at review time.

The comparison against main remains:
- CORE: 913 commits ahead / 309 behind; merge base `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`.
- UI: 186 commits ahead / 20 behind; merge base `5adcc7090e6a0f963cb397783fe535b463f42b52`.

These are Git history counts, not measures of implementation completeness.

### CI evidence located

- CORE main CI, exact CORE SHA: [run 51915644940](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51915644940) — success.
- CORE W-4 TC/TX PostgreSQL PG16/PG17, exact CORE SHA: [run 51915644936](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51915644936) — success.
- CORE W-0.1 migrations PG16/PG17, exact CORE SHA: [run 51915644952](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51915644952) — success.
- CORE push TC/TX PostgreSQL PG16/PG17, exact CORE SHA: [run 51915639853](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51915639853) — success.
- UI W-4 static acceptance, exact UI SHA: [run 51915488002](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51915488002) — success.
- Main CI, exact main SHA: [run 51937320456](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51937320456) — success.

The CORE CI matrix reports the UI audit workflow as **skipped**. UI static acceptance is not authenticated Tenant E2E, responsive/device acceptance, or screen-reader acceptance. No authenticated fixture was run in this review.

## 3. CORE_INVENTORY.md — PASS WITH GAPS

### What is covered correctly

The 12 CORE blocks provide a useful high-level map of:
- Tenant/Workspace lifecycle and isolation;
- Platform Operator boundary;
- product-block API and public error contracts;
- commercial plans, subscriptions, entitlements and quotas;
- AI credits/provider usage;
- TM/TX/TAC;
- PostgreSQL/storage/migrations;
- TC-0201…TC-0205;
- import/recovery;
- Support;
- audit fixtures/runbooks.

The document correctly warns that file/test presence is not proof of acceptance or production readiness. It also correctly identifies route-level authorization, storage consistency, TM/TAC, AI accounting, external identity mapping, fixture safety and SaaS route admission as separate gates.

### Gaps and corrections

#### C-01 — HIGH: authentication/session and legacy identity are not a first-class inventory block

The document lists authentication/session as a dependency, but does not inventory it as a server domain with its own source files, session lifecycle, identity provider boundary, cookie/session revocation, legacy compatibility paths and negative tests.

**Add a distinct block** for authentication/session and identity resolution. Include:
- `web/lib/server/auth.ts` and every session/identity adapter;
- session creation, refresh, expiry, logout/revocation and identity-to-user mapping;
- default/legacy Workspace compatibility boundary;
- all route guards and tests for unauthenticated, stale-session and cross-user cases.

Do not merge this into Tenant isolation: identity authentication and Tenant authorization are different controls.

#### C-02 — HIGH: Tenant generation fencing is not consistently centralized in the authorization resolver

At CORE SHA `acaf7d48...`, `web/lib/server/tenant-context.ts` resolves a request using active Tenant, active membership, approved Workspace mapping and Workspace membership. Its SQL does **not** compare `saas_tenant_memberships.scope_generation_epoch` with `saas_tenants.generation_epoch`.

The lifecycle projection in `web/lib/server/tenant-context-store.ts` does compare the epochs. However, `resolveRuntimeTenantRequestContext()` delegates to the lower-level resolver and does not add that comparison. Therefore the inventory must explicitly identify which mutation/read route guards use which resolver and whether every security-sensitive path enforces the generation fence.

**Classification:** potential authorization-invariant gap; this review does not claim a confirmed exploitable vulnerability.  
**Required evidence:** route-by-route call graph, stale-epoch negative tests, activation/revocation race tests, and a single authoritative resolver or an explicitly justified alternative.

#### C-03 — HIGH: storage is described too broadly; process-local state and multi-instance semantics need a separate package boundary

`web/lib/server/store.ts` maintains a process-local singleton, per-Workspace engine instances and a per-Workspace debounced search-index rebuild. The broader storage implementation also has local mirror/write-behind behavior documented in the source architecture. These mechanics are not equivalent to a cross-process transaction boundary.

The inventory mentions multi-instance behavior as a question, but does not list the concrete risks and evidence required:
- two application processes mutating the same Tenant/Workspace concurrently;
- stale snapshot overwrite and read-modify-write races;
- write-behind failure/replay and shutdown behavior;
- search index rebuild ordering after concurrent writes;
- process restart while a pending write/index rebuild exists;
- consistency between blob/file persistence and relational rows.

**Split storage into** relational persistence/migrations, snapshot/legacy adapter compatibility, blob/attachment storage, search/indexing and backup/recovery. Require deterministic concurrent-process tests before treating storage as KEEP.

#### C-04 — HIGH: AI usage capture is not equivalent to AI credit accounting

`web/lib/server/saas/ai-provider-usage-runtime.ts` validates and persists raw provider usage under Tenant/user scope. Its own comment states that it does **not** debit credits because no token-to-credit conversion is owner-approved. It records confirmed/unknown outcomes and idempotency, but that is only a usage-evidence layer.

Split the current CORE-06 into at least:
1. entitlement decision and reservation;
2. provider call-site instrumentation and raw usage capture;
3. unknown-outcome reconciliation/provider-attempt recovery;
4. durable ledger and settlement;
5. owner-approved credit conversion/overage policy.

Add an explicit provider call-site inventory (including legacy Mail/Telegram/STT paths), proof that each billable call path is instrumented, and replay/timeout reconciliation tests. Until then, keep monetized AI accounting **DEFER**.

#### C-05 — HIGH: SaaS product blocks are over-grouped

CORE-04 groups the generic product-block route, API types and contracts, while CORE-05/06 describe commercial and AI. The W-4 product-block work contains materially different contracts and security/acceptance rules for onboarding, commercial, support and AI.

Create separate inventory entries for:
- onboarding run/import-job APIs and role projection;
- commercial/legal documents and acceptance;
- Support tickets, incidents and notification subscriptions;
- AI assistants, versions, knowledge sources and action capabilities;
- shared API contract/error adapter layer.

For each, record actual route, DTO, role-specific projection, mutation routes, tests and whether a UI consumer exists. A shared `[block]` route is not proof that all block behaviors have equal maturity.

#### C-06 — HIGH: TM/TAC and route admission need a runtime wiring inventory

CORE-07 correctly warns that TM code does not prove business routes use it. It does not enumerate:
- which routes actually call `executeCommand`;
- which routes still use direct store/SQL mutation;
- which paths establish TAC context;
- which SQL policies are design-only, migration artifacts or applied in a disposable test;
- which route admissions remain blocked by OAD-05, Tenant mapping and TC-W4-001.

Add a route-to-transaction matrix with columns: route/method, current mutation path, Tenant/Workspace context source, TAC establishment, idempotency key, outbox/audit behavior, DB constraints, test and admission status. Keep TM/TAC deferred for routes not explicitly admitted.

#### C-07 — MEDIUM: import should be split into independently testable capabilities

CORE-10 correctly calls out digest, replay, recovery and row outcomes, but combines file ingestion, job orchestration and result reconciliation.

Split into:
- upload validation and original-byte digest;
- durable job registration and idempotency;
- CSV/XLSX parsing and row validation;
- durable per-row outcomes and pagination;
- crash recovery/replay of completed and partially completed jobs;
- UI progress/result contract.

The acceptance register should distinguish a unit test of a helper from an API-level concurrent/recovery test. Require evidence for concurrent start, failure between Lead persistence and row-result persistence, and replay of an already completed job.

#### C-08 — MEDIUM: Support runtime and Support target design must be distinguished

CORE-11 lists the Support design document beside current routes/tests. The latest design document explicitly says the general dispatcher, recipient read/ack model and business-calendar SLA engine are **not implemented**. Current behavior is narrower: Tenant-scoped ticket projections/subscriptions and a limited in-app incident-update fanout; no general email/webhook delivery, no recipient read/ack endpoint, and business-calendar SLA is deferred.

Split current Support ticket/incident runtime from future outbox delivery, recipient acknowledgement, business-calendar evaluation and escalation. Do not let the design document be counted as implementation evidence.

#### C-09 — MEDIUM: audit fixture, scripts and CI workflows are too broadly grouped

The CORE fixture `web/scripts/ui-audit-fixture.mjs` has a local disposable-only owner-approved boundary. It is not the same artifact as the older UI audit fixture. The UI E2E audit path includes direct SQL provisioning and destructive `TRUNCATE ... CASCADE` behavior in `web/e2e/lib/audit-fixture.mjs` and its callers. These are not interchangeable.

Split:
- safe CORE local disposable fixture;
- UI browser fixture/harness;
- static-only CI checks;
- authenticated browser acceptance;
- operational grant/owner-approval scripts and runbooks.

Do not run the UI audit fixture/workflow until its destructive behavior is removed or the workflow is constrained to an explicitly approved local disposable database. No fixture was run during this review.

#### C-10 — MEDIUM: search, attachments and integration credentials are missing as explicit inventory entries

Search indexing is visible in `store.ts`, but has no standalone block or dependency/consistency tests. Blob/attachment lifecycle and retention are not explicitly inventoried. Provider credentials/configuration are spread across legacy Workspace-scoped paths and must not be conflated with a future Tenant-scoped provider catalog.

Add explicit entries or subpackages for:
- search/index lifecycle and rebuild consistency;
- blob/attachment storage, authorization and retention;
- provider credential lifecycle, encryption/rotation and Workspace-vs-Tenant scope;
- external integration adapters and secret handling.

#### C-11 — LOW: file totals and evidence should be reproducible

The 205-file breakdown is a snapshot count and is useful, but the inventory does not include a machine-reproducible file manifest grouped by package. Add a path manifest per package and record whether a file is runtime, test, SQL/migration, workflow, runbook, design or audit evidence.

### Recommended CORE inventory additions

Minimum additional blocks:
1. Authentication/session/identity.
2. Route authorization and SaaS route admission matrix.
3. Search, attachments/blob storage and data retention.
4. Provider credential/configuration lifecycle.
5. AI entitlement/reservation vs provider usage vs ledger/settlement.
6. Product-block modules split by business domain.
7. Transaction/outbox/worker runtime separate from TM/TAC foundation.
8. Observability/audit evidence and operational runbooks separated from test fixtures.

## 4. UI_INVENTORY.md — PASS WITH GAPS

### What is covered correctly

The 13 UI blocks capture app shell, Workspace selection, onboarding/operator surfaces, Support, CRM, dialogs/chat, AI/agents, documents/tasks/training, settings/integrations, analytics, accessibility, E2E tooling and shared API code.

The inventory correctly says UI visibility is not authorization, static checks are not authenticated acceptance, and the shared contract files cannot be moved independently.

### Gaps and corrections

#### U-01 — HIGH: component/screen presence is not evidence of an API consumer

For every screen, add an explicit consumer table: file/hook/adapter → HTTP method/path → request/response fields → role projection → error/retry behavior → test evidence.

In particular:
- The pending Tenant page/component exists, but a working consumer of the operator-only pending Tenant GET must be demonstrated at the exact UI SHA. CORE's contract response did not find a separate pending-Tenant queue consumer on the reviewed UI checkpoint.
- Support ticket creation/filter is a real UI slice, but read/ack and general notification delivery are not implemented contracts.
- Legacy Agent/Knowledge UI must not be represented as a consumer of `GET /api/saas/product-blocks/ai` without call-site evidence.

#### U-02 — HIGH: legacy AI UI and SaaS AI product-block UI are not separate enough

Split UI-07 into:
- legacy agent/chat/knowledge UI and its legacy adapters;
- SaaS AI assistant/versions/knowledge-source editor;
- AI traces/usage/entitlement projections.

The current legacy `Api` hooks/adapters do not by themselves prove consumption of SaaS product-block routes. The SaaS editor remains blocked by provider scope and CRM operation-level permission boundaries; capability flags are UI guidance, not authorization.

#### U-03 — HIGH: pending Tenant operator UI must be marked implementation vs consumer separately

A page/component under `platform/tenants` and a pending-tenant API consumer are separate facts. The inventory should state whether the UI calls `GET /api/platform/tenants/pending`, how it handles cursor/search/empty/403, and which E2E proves strict Platform Operator behavior. Until evidenced, mark the consumer **not confirmed**.

#### U-04 — HIGH: UI audit fixture and a11y workflow are not safe to treat as a transferable acceptance package

The current E2E fixture path includes direct SQL creation of Tenant mapping/membership and destructive `TRUNCATE ... CASCADE`. This conflicts with the safe local-only fixture contract and makes the existing audit workflow unsafe to run as a general branch/CI check.

Separate static audit from authenticated audit. Do not run `audit-phases.mjs`, `a11y.check.mjs` or the UI audit workflow against any shared or non-disposable environment. The static acceptance run on the exact UI SHA does not close this gate.

#### U-05 — MEDIUM: shared files have different ownership classes

Do not treat all UI-13 files as one shared package:
- `web/lib/api/types.ts`, `error-catalog.ts`, `rest-adapter.ts`: shared contract/client boundary; change contract-first with CORE.
- `web/lib/server/store.ts`: CORE-owned backend runtime/storage; UI can report consumer needs but should not co-own or independently transplant it.
- `web/lib/workspace-selection.ts`: UI-owned client state logic, dependent on the server lifecycle contract.

Add explicit producer/consumer ownership to each shared path.

#### U-06 — MEDIUM: Support UI capability and server delivery lifecycle need separate statuses

The notification bell, Support ticket view, subscription preferences, delivery status and recipient read/ack are different capabilities. Record which endpoint and field drives each UI control. Do not infer unread state from delivery `status`, or show email/webhook enabled when server returns `dispatchEnabled:false`.

#### U-07 — MEDIUM: integrations and analytics need per-adapter evidence

UI-09 groups Mail, Telegram, VK, Avito, STT and CRM. Each integration needs a matrix of server route, credential scope, provider state, permission, actual execution evidence and failure behavior. UI card presence is not a connected provider. Analytics likewise needs source API, Tenant scope, freshness and role rules.

#### U-08 — LOW: UI inventory should link to the current audit evidence, not only historical reports

Record the exact UI SHA and the static run URL, plus a separate status for responsive screenshots, keyboard/axe, physical device and assistive-technology review. Current static acceptance on `a424e217...` passed, but those other gates remain unverified.

## 5. MIGRATION_REGISTER.md — NOT READY

### Strengths

- Correctly chooses small functional slices rather than bulk merge/cherry-pick/rebase.
- Separates KEEP, REWORK, DEFER and DROP.
- Warns that source files, SQL, workflows, scripts and tests need separate treatment.
- Identifies shared API/store files and cross-stream dependencies.
- Correctly avoids declaring packages ready solely because code exists.

### Required corrections

#### M-01 — BLOCKER: no package-level source manifest or exact SHA

Each M-01…M-24 entry needs exact CORE/UI source SHA, complete path list, diff summary against main, runtime-vs-test-vs-design classification, and owning workstream. Current register has only broad source labels (CORE/UI/both), not enough to construct a safe transfer.

#### M-02 — HIGH: dependencies are descriptive, not an executable dependency graph

Add predecessor IDs and distinguish hard prerequisites from optional relationships. At minimum:
- auth/session → Tenant identity → Workspace/membership/context → authorization → route admission;
- PostgreSQL/storage/migrations → Tenant and all durable domains;
- error catalog/types/REST adapter contract → every UI API consumer;
- Tenant scope/permissions → CRM, Support, Import, AI and Platform Operator UI;
- provider usage capture → reconciliation → ledger/settlement → credit projection;
- safe fixture → authenticated E2E; static CI can run independently;
- OAD-05/Tenant mapping/TC approvals → only the specific routes/operations that require them.

#### M-03 — HIGH: M-16 storage is foundational but placed late in the numbered sequence

M-16 is P0 but appears after M-01…M-15 in the package list. The proposed Wave 1 includes it, but the register should explicitly make storage/migration architecture a prerequisite to Tenant lifecycle and durable billing/AI/import. Do not imply that numbering is execution order.

#### M-04 — HIGH: M-20 audit fixture/workflows mixes a local prerequisite with unsafe CI infrastructure

Split into:
- safe local disposable fixture (P1 prerequisite for authenticated UI acceptance, only under existing exact owner approval);
- static CI checks (can be independent);
- authenticated CI fixture (DEFER; separate owner approval required);
- workflow permissions/trigger/security hardening (separate infrastructure package).

The current UI fixture with direct SQL/truncate is not approved by the local CORE fixture approval.

#### M-05 — HIGH: M-10 Support combines current feature and future delivery architecture

Split current ticket/incident API + UI from notification outbox/delivery, read/ack and business-calendar SLA. The latter is a design proposal, not implementation, and needs separate product decisions and security gates.

#### M-06 — HIGH: M-12 and M-13 AI packages are too broad

Split AI product-block read contract/UI, assistant editor and provider catalog, CRM task permissions, provider call instrumentation, raw usage evidence, reconciliation, credit ledger/settlement and owner-approved conversion. Do not move an AI editor before Tenant-scoped provider catalog and operation-level grants are implemented and accepted.

#### M-07 — HIGH: M-03/M-04 must separate authentication, Tenant authorization and Platform Operator authority

These are related but distinct trust boundaries. Platform Operator grant lifecycle and audit should not be hidden inside a general role/permission package.

#### M-08 — MEDIUM: M-11 import needs explicit recovery subpackages

Add durable job identity, row outcome persistence, replay/reconciliation, concurrent duplicate start, original-byte digest and pagination. Keep unit-level parsing tests separate from API/PostgreSQL recovery acceptance.

#### M-09 — MEDIUM: M-21 integrations should be split by provider

Mail, Telegram, VK, Avito and STT have different credential, callback/webhook, data retention and provider failure models. Avoid a single transfer package that hides missing provider-specific approvals.

#### M-10 — MEDIUM: missing migration packages

Add explicit packages for:
- authentication/session/identity;
- search and attachment/blob storage;
- provider credentials/catalog and secret lifecycle;
- route admission/security inventory;
- durable outbox/worker infrastructure (separate from TM/TAC);
- observability/audit trail and operational recovery;
- API versioning/compatibility and legacy route deprecation.

#### M-11 — MEDIUM: priorities need refinement

- M-20 should not remain one P3 package: safe local fixture is a prerequisite to P1 authenticated UI acceptance; unsafe/shared/CI authenticated fixture remains DEFER/P3.
- M-10 should be split: current Support ticket UI/API can be P1; generalized notification dispatcher/read-ack/business-calendar SLA is later and requires separate owner policy.
- M-12 should be split: read contract and role-safe projection can be considered separately from editor/provider selection and monetized execution.
- M-17 can remain DEFER/P3 for routes not explicitly admitted; do not lower the route security/admission review itself from P0.
- M-16 remains P0 and must precede durable Tenant, billing, AI and import packages.

#### M-12 — LOW: KEEP/REWORK/DEFER/DROP decisions are not tied to evidence

For every decision, cite the source diff and tests, state why the implementation is compatible/incompatible with main, and give the specific gate that changes the decision. No DROP decision is required merely because a capability is deferred.

## 6. Proposed package refinements

The existing M-01…M-24 IDs should be preserved. Add subpackages rather than renumbering the register until the owner/Coordinator accepts the structure.

| Proposed addition/split | Initial priority | Suggested decision | Gate |
|---|---|---|---|
| Authentication/session/identity | P0 | REWORK | Complete route and session lifecycle tests |
| Route authorization/admission matrix | P0 | REWORK | Every route has principal, Tenant scope, role, mutation guard and negative tests |
| PostgreSQL/storage/migrations | P0 | REWORK/DEFER | Multi-process consistency, migration rollback, backup/recovery |
| Search and blob/attachment lifecycle | P1 | REWORK | Tenant/Workspace isolation, retention, concurrent index rebuild |
| SaaS product-block subdomains | P1/P2 | REWORK | Per-block DTO, permissions, API consumers and route acceptance |
| AI provider catalog/credentials | P2 | DEFER | Tenant-scoped authoritative source, secrets lifecycle, role-safe DTO |
| AI usage evidence/reconciliation/ledger | P2 | DEFER | Full provider call-site map and idempotent end-to-end accounting |
| Support outbox/read-ack/SLA | P2 | DEFER | Owner policy, transaction atomicity, recipient isolation and worker/OAD-05 |
| Safe local fixture vs CI/browser harness | P1/P3 | Split | Local disposable gate vs separate CI approval |
| Outbox/worker runtime | P2/P3 | DEFER | OAD-05, leases/fencing, retries/dead-letter and PG concurrency tests |
| Observability/operational recovery | P1 | REWORK | Audit event coverage, redaction, alerting, backup/restore runbooks |

Priority indicates dependency order, not a commitment to start development.

## 7. Critical owner decisions

1. Confirm that the new baseline remains `main@2f3c312...` or provide a newer approved main SHA before any migration batch.
2. Confirm the authoritative Tenant authorization invariant: must every request require matching `scope_generation_epoch = generation_epoch`, including legacy/default transitions and operator actions?
3. Confirm deployment topology target: single process, multiple processes on one host, or multi-instance. Storage consistency cannot be accepted without this.
4. Approve the authoritative AI accounting model and policy for provider timeout/unknown outcome, token conversion, exhausted credits and overage. No numeric commercial values should be invented.
5. Confirm whether Tenant-scoped provider catalog is mandatory before exposing SaaS assistant editor/provider controls (recommended: yes).
6. Confirm Support business rules: read vs explicit acknowledgement, SLA business calendar/timezone, pause rules and escalation policy.
7. Confirm fixture boundary: existing approval is only local disposable PostgreSQL `aiws_audit`; no CI/shared/remote/staging/production extension is implied.
8. Confirm whether any new route may use TM/TAC before OAD-05, signed Tenant mapping and route-specific admission review (recommended: no).
9. Approve ownership of shared API contract files and prohibit independent copies during migration.

## 8. Required independent UI follow-up

UI should independently verify the following against its exact current branch SHA:
1. Does the pending Tenant page actually call `GET /api/platform/tenants/pending` and cover cursor/search/403?
2. Which exact Support GET/POST fields are consumed, and are read/ack/email/webhook controls absent or disabled?
3. Does any UI component call `GET /api/saas/product-blocks/ai`, or are all current agent screens legacy adapters?
4. Which integration cards call real server routes and which are configuration placeholders?
5. Does any UI code rely on `tenantRole`, capability flags or local role labels as authorization rather than display guidance?
6. Are stale Workspace responses/cache invalidated after switching Tenant/Workspace?
7. Can any late response from the previous Workspace overwrite the newly selected Workspace state?
8. Are UI fixture/workflow scripts safe by construction, or do they perform direct SQL identity creation/destructive reset?
9. Which responsive, keyboard, axe, screen-reader and real-device checks were actually run on the exact UI SHA?

This is a request for independent confirmation, not a coordination/implementation task.

## 9. Final recommendation

**Do not begin bulk or package transfer yet.** First update the three registers with the concrete gaps above, add per-package manifests and a real dependency graph, and resolve the owner decisions that affect security, storage and commercial semantics.

The most useful next sequence is:
1. complete P0 security/storage inventory and route authorization map;
2. split AI usage evidence from credit accounting and split Support current runtime from target delivery design;
3. map exact UI consumers to exact CORE routes/DTOs;
4. prepare small package cards with SHA, path manifest, tests, CI links, risk and acceptance;
5. only then select the first transfer slice from the approved main baseline.

## 10. Scope and safety

- Read-only review of source code, documents, commit metadata and existing Actions evidence.
- No product code, tests, workflow, SQL, migration, configuration or infrastructure was changed.
- No fixture was run; no synthetic identities were created.
- No migration, DDL, deployment, payment, provider call or production/staging operation was performed.
- No branch was created; no merge, rebase or cherry-pick was performed.
- Coordination, main, UI branch and PR #127 were not changed.
- This report is an independent CORE handoff and does not represent UI agreement or owner acceptance.
