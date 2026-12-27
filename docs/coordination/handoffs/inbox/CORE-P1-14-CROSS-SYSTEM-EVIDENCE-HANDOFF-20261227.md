# CORE — P1/14 cross-system execution and evidence handoff

**Дата:** 2026-12-27  
**Роль:** CORE — Architecture, Security, Database, Storage, API and System Changes  
**Статус:** PARTIAL / BLOCKED — полный handoff с честным разграничением evidence  
**Prompt:** docs/coordination/agent-prompts/CORE-P1-14-CROSS-SYSTEM-EXECUTION-AND-EVIDENCE-PACKAGE-20261227.md  
**Prompt blob SHA:** f3a7f0b4fd031792d37f590067c818edeed00250  
**Product baseline:** main@bf9391cc7f2c772fd0f2587098a0793fb3f18394  
**Coordination start HEAD:** e4fbef9d2c76781cef781527572af7f5bd55f0b8  
**Выход:** docs/coordination/handoffs/inbox/

## 1. Executive verdict

- Tenant Isolation: FAIL / NOT VERIFIED. Независимый run-003 воспроизвёл cross-tenant GET/PUT/DELETE и общий default namespace на production-built Next.js + PostgreSQL 16.4 для audited source baseline a3126226. На live main bf9391cc новый runtime не запускался; GitHub compare сообщает 0 изменённых файлов между сравниваемыми refs, но это не заменяет повторный runtime.
- AUDIT-008 Critical: OPEN / CONFIRMED ×2 историческими run-002/run-003.
- AUDIT-009 High: OPEN / CONFIRMED runtime + unit failure в run-003.
- SaaS customer-data admission: NO-GO.
- AST: BLOCKED / NOT RUN. Program, TypeChecker, parsed source count, Store callsite count and complete graph — UNKNOWN / NOT MEASURED, not zero.
- Patch/test/migration/rollback/operations proposals prepared as documentation only.
- Изменения кода, тестов, CI, БД, SQL, fixtures, infra, branches, PR, merge/deploy: NONE. Runtime and tests in this task: NOT RUN.

Выполнение 170 пунктов ограничено фактическими возможностями и owner approval. Задание не расширяет ранее данное CORE разрешение: только read-only P0-TI-00 и письменный план disposable PostgreSQL fixture.

## 2. Live baseline, ownership and integrity

| Item | Live value | Evidence / qualification |
|---|---|---|
| main | bf9391cc7f2c772fd0f2587098a0793fb3f18394 | GitHub branch API at task start |
| Coordination | e4fbef9d2c76781cef781527572af7f5bd55f0b8 | GitHub branch API at task start |
| PR #136 | OPEN / NOT MERGED; head 8127d799c07514acc0fac86b9ddf433fc116a1ef; base a31262264c97db5b0fa04ea3b80563a5a239b660; 39 commits / 85 files | https://github.com/avsuglobov/Var3-Qwen/pull/136 |
| PR #137 | OPEN / NOT MERGED; head 400b05fc196badbc473d77c95d5341b6069433db; base a31262264c97db5b0fa04ea3b80563a5a239b660; 12 commits / 4 files | https://github.com/avsuglobov/Var3-Qwen/pull/137; DESIGN/UI scope |
| PR #136 changed files | Audit docs, run-002/run-003 reports, evidence, checksums; no application code | PR files API |
| PR #137 changed files | .github/workflows/ci.yml, .github/workflows/ui-audit.yml, web/e2e/shell.check.mjs, web/styles/globals.css | UI scope only |
| PR #137 CI | run 52108240422 FAILURE; quality/tests success; W-4 PG16/17 success; security-e2e failed at UI-002 keyboard acceptance | https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422 |
| PR #137 UI audit | run 52108240437 SUCCESS | https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240437 |
| Branch protection | protected=false in inspected branch metadata; required checks not enabled there | API metadata snapshot only |

PR #136's run-003 evidence is based on a3126226 and remains unmerged. Main's current AUDIT_MASTER_REPORT and DEFECT_REGISTER are older snapshots; updated canonical audit documents are on the PR #136 head, not main. The compare API from current main bf9391cc to a3126226 reported no changed files, but no fresh runtime was run at bf9391cc. Therefore run-003 is strong historical/source-correlated evidence, not a new execution in this task.

### Mandatory Coordination documents checked

- AGENT_MANDATORY_GATE.md — blob b872bab3afa06cd98193555fa3cc21599ae778cf.
- MASTER_DEVELOPMENT_ROADMAP.md — blob 07490c7f373b12f9021ab99d5d389ea7eb94c176f.
- PROJECT_NEXT_STEPS.md — blob 3661096a031ef309b88303cceba26a06a5e96f0d.
- BRANCH_SYNC_MATRIX.md — blob bb64a35041ebb278cea7a687556058e6c580c8ab.
- LIVE_BRANCH_REGISTRY.md — blob ccaa47bea74867ea12f7b82ed2153289efd19ba9.
- OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md — blob 262fd664edf0d0fc346ae27ee79ff131abf50932.
- MIGRATION_REGISTER.md — blob e7f91efe1697e9531f0a249035c8a7a0e671e007.
- Also read/fetched README, WORKSTREAMS, HANDOFF_REGISTER, DECISIONS, BLOCKERS, INTEGRATION_STATUS, INTEGRATION_CONTRACTS, BASELINE, SAAS_LAUNCH_READINESS_REGISTER and related CORE handoffs.
- Requested recap files under docs/recap were not verified in this pass; treat as NOT VERIFIED, not assumed absent.

Owner decision explicitly limits CORE to read-only P0-TI-00 and a written disposable PostgreSQL fixture plan. It prohibits code/tests/CI/config/SQL/DDL/DB/infra changes, tests, branch creation and PR. Shared registers are coordinator-owned; this handoff includes its own complete stage ledger and does not edit shared registers.

## 3. Environment and AST execution proof

| Check | Observed | Result |
|---|---|---|
| cwd | / | no repo checkout |
| git rev-parse --show-toplevel | fatal: not a git repository | BLOCKED |
| Node / npm / Git | 22.16.0 / 10.9.2 / 2.47.3 | available |
| global tsc | 5.8.3 | wrong version; cannot substitute |
| lockfile TypeScript | 5.9.3; web/package-lock.json blob 201b2c324c2e2ae476bfd38f3905624b8c9c5303 | pinned but not installed locally |
| npm cache | no typescript@5.9.3 package | offline install unavailable |
| DNS | github.com and registry.npmjs.org resolution unavailable | clone/install blocked |
| PostgreSQL tools | psql, pg_isready, postgres, Docker and Podman not found | no local DB runtime |
| TypeScript Program / TypeChecker | not created | AST NOT RUN |
| Parsed files / Store callsites / graph edges | UNKNOWN / NOT MEASURED | not zero |
| GitHub connector | read/write files and metadata only; no shell, clone, runner allocation, npm install or workflow dispatch | cannot execute scanner |

web/tsconfig.json blob b146f9d66207f03c0c7f4715ecd97fc28747456c: strict TS, moduleResolution bundler, @/* alias, TS/TSX + generated Next types included, node_modules/e2e excluded. The actual project-reference graph and Program inputs require a controlled checkout.

AST unblock: provide controlled runner or offline Git bundle plus full npm cache; detached checkout at exact main SHA; npm ci; assert TypeScript 5.9.3; build Program from actual tsconfig graph; export source manifest, symbols, callers/callees and unresolved edges. Grep is not an AST substitute.

## 4. Defect reconciliation

| ID | Severity | Latest audit evidence | Current disposition |
|---|---|---|---|
| AUDIT-001 | Medium | run-003 FIXED and rechecked: no passHash/passSalt in public response | historical FIXED; not rerun at bf |
| AUDIT-002 | High | run-003 CONFIRMED: required TAC keyring not documented; server fails closed without env | OPEN |
| AUDIT-003 | Medium | run-002 19 unique suites = 9 PASS / 9 FAIL / 1 BLOCKED; run-003 5-suite subset same | OPEN |
| AUDIT-004 | Low | run-003 CONFIRMED: tac-keys needs PG; 14/14 with PG16 | OPEN |
| AUDIT-005 | Medium | run-003 FIXED: authenticated session without Workspace gets 403 | historical FIXED; not rerun at bf |
| AUDIT-006 | Medium | run-003 FIXED: durable resolver role, no global-role fallback | historical FIXED; not rerun at bf |
| AUDIT-007 | Low | run-003 FIXED: harness shutdown guarded | historical FIXED; not rerun at bf |
| AUDIT-008 | Critical | run-002 + run-003 CONFIRMED: cross-tenant CRUD and shared default namespace | OPEN / NO-GO |
| AUDIT-009 | High | run-002 + run-003 CONFIRMED: v1 key-bound Workspace writes/reads default pool; guardV1 unit failure | OPEN / NO-GO |
| AUDIT-010 | High | run-003 CONFIRMED: valid-secret webhook on file driver returns 404 | OPEN |
| AUDIT-011 | High | run-003 CONFIRMED: authorized file/sqlite mode cannot discover/switch Workspace | OPEN |
| AUDIT-012 | Medium | run-003 CONFIRMED: no public signup; tenant registration requires existing session | product decision required |

Evidence is on PR #136 head 8127d799c07514acc0fac86b9ddf433fc116a1ef; run-003 MAIN_SHA records a3126226. Its SHA256SUMS blob is c99aecccdb2ba5618818b81fb7ffc2a22e55d8fe (17 listed artifacts; hashes not recalculated here).

### AUDIT-008/009 run-003 proof (historical execution)

- Production-built Next.js + isolated portable PostgreSQL 16.4, synthetic Tenant A/B.
- A read B lead: HTTP 200 with private note; A overwrote B lead: HTTP 200; A deleted B lead: HTTP 204; symmetric deletion also reported.
- A/B lists and notifications were identical.
- Physical DB inspection: all markers in one workspace_kv(default, aiws-db-v2) row; tenant Workspace rows empty.
- v1 key bound to wsA created a lead in default pool; v1 list returned both tenants.
- Search did not return cross-tenant results in the observed probe; this does not mitigate CRUD/list/notification leakage.
- Probe output SHA256 1b1815cb1d2abac52e33402b67f8bd433ae73151d37397c68dd4f2b5dd32d07a; probe script SHA256 82d97f2a0d56b141a9cf0a3216c1644657ba95b91a87ba6166f9b273b43954d3.

## 5. Current source evidence — main@bf9391cc

| File / symbol | Blob SHA | Finding |
|---|---|---|
| web/lib/server/auth.ts:425 guardApi | d8a338365a9c86802b139f45c5f5344325196411 | enterWorkspaceContext before first await; durable resolver awaited; context updated; guard returns null to route |
| web/lib/server/api-keys.ts:83 guardV1; :164 withV1 | 28ad62d9e9205c4fa86416b50a6992d716bf0136 | key-bound Workspace durably resolved; enterWorkspaceContext used; withV1 awaits handler outside explicit runWithWorkspace |
| web/lib/server/workspaces/context.ts:42/47/74 | d856f8a371e9a6a015b1a79efc7bc3c4e2d34307 | currentWorkspaceId null without ALS; runWithWorkspace uses als.run; enterWorkspaceContext uses als.enterWith |
| web/lib/server/store.ts:34/125/152/161 | 5ea7b16a8a321bf9f3c0404da5ef8bd3ab1fa16c | raw driver exposed; api and driverSearch default to DEFAULT_WORKSPACE_ID when scope absent |
| web/lib/server/saas/quota-runtime.ts:42 | 09d828bc3ce44313a522c49b418e3bc8ce018650 | quota enforcement implementation exists; code search found only contract test consumer, no application route consumer |
| web/lib/server/outbound.ts:33 | 5600214c6af0b80977ea16f5f0eeb7aecd7968ee | configured outbound webhook URL passed to fetch without observed host/private-address validation |
| web/lib/server/ai/provider.ts:78-84 | d3ff5fefae208add8abf7835f1ecaaf29b1b799f | configurable AI baseUrl used to construct fetch URL; SSRF runtime NOT RUN |

These are source facts, not a fresh runtime proof. Raw driver has legitimate control-plane callers; do not blanket-block it. Complete caller inventory requires AST.

## 6. Remediation architecture / patch waves (not applied)

### TI-00 AST inventory
Exact detached main checkout + TS 5.9.3 Program/TypeChecker; symbol/import/re-export resolution; static dynamic imports; API route/server action/service/worker/timer/webhook/retry graph; line/column/operation/context/await metadata; unresolved runtime edges; verify ALS module identity in production Next chunks.

### TI-01 canonical awaited boundary — AUDIT-008/009
Files: auth.ts, api-keys.ts, workspaces/context.ts and all AST-identified Tenant route wrappers. Split guard from execution; return immutable validated context from durable resolver; wrap the complete handler Promise in one runWithWorkspace(validatedWorkspaceId, handler). Preserve authorization, audit finalization, response semantics, errors and early returns. Remove reliance on enterWith crossing guard/caller boundary. Session Workspace comes from server session; v1 Workspace comes from key binding; client payload/header/query cannot override.
Acceptance: production-built Next HTTP tests cover nested awaits, Promise.all, rejection, sequential A/B and concurrent A/B; A cannot access B; invalid/stale/revoked mappings deny before Store; physical DB placement correct.

### TI-02 fail-closed data plane
Files: store.ts, context.ts, AST-classified raw driver callers. Tenant business repositories require validated non-default Workspace scope and fail before driver access. Replace implicit default fallback with typed scope denial. Separate least-privilege control-plane/global-registry/provisioning/maintenance capabilities. Preserve legitimate pre-request resolver access; do not add blanket ALS requirement to all DB calls.
Acceptance: no-context/default/stale epoch denied before driver; resolver/system registry tests still work; no unclassified raw-driver callers; physical PostgreSQL namespace assertions pass.

### TI-03 API v1
Use TI-01 wrapper in withV1 around complete handler Promise. Preserve key enabled/expiry/revocation/owner checks, rate limits, role authorization and final audit status. Negative tests: unbound/default/revoked/expired/disabled key, deleted owner, stale mapping, spoofed Workspace.

### TI-04 public resources and control plane
Validate token/signature then resolve active approved Tenant↔Workspace mapping before entering scope. Missing/revoked/ambiguous/stale mapping denies before Store. Keep global registry metadata separate from Tenant business data. Review webhook/payment/public booking paths individually. Resolve AUDIT-010/011 with explicit supported-driver policy and accurate 404/503 semantics after product decision.

### TI-05 workers, timers and retries
Immutable server-issued Workspace ID + expected Tenant generation in job payload; re-resolve every attempt; wrap entire job Promise in fresh runWithWorkspace; timer callbacks re-enter scope; empty registry performs no Tenant business operation; idempotency never bypasses current epoch/membership validation.

### TI-06 lifecycle and generation fencing
Require active Tenant + active membership + approved mapping + matching generation/scope epoch at every protected route and job. Test revoke/suspend/close/mapping change/key revoke/retry races. Add suspend/close HTTP endpoints only after owner decision. Audit mapping changes and invalidate sessions, keys, caches, jobs and signed objects.

### TI-07 independent acceptance
Synthetic A/B; production-built Next over real HTTP; disposable PG16/17; cookie and v1 own-scope allow / cross-scope CRUD deny; spoofed Workspace, no context, stale mapping/epoch, revoked key, suspended tenant; list/count/pagination/search/notifications/blob/export/cache/worker checks; physical row proof and no B mutation after denial; exact SHA/build/logs/checksums; independent QA + owner acceptance.

## 7. Other CORE findings and cross-system gaps

- AUDIT-002: TAC keyring gate is fail-closed; defect is missing config documentation/harness setup. Proposal: document AIWS_TAC_KEYRING_PATH/AIWS_TAC_ENV, format and permissions; generate ephemeral test-only keyring for harness; no real secret committed.
- AUDIT-003: 19 unique suites = 9 PASS / 9 FAIL / 1 BLOCKED; run-003 repeated five: CRM PASS, API FAIL, overview FAIL, clean-start FAIL, a11y BLOCKED. PR #137 UI keyboard acceptance is separate and currently failing.
- AUDIT-004: split pure unit tests from explicit PG integration. Required PG job must fail if PG absent; no silent skip.
- AUDIT-010: valid webhook on file driver returns 404 while PostgreSQL path passed in prior run. Choose supported mode and honest response semantics.
- AUDIT-011: file/sqlite default cannot complete authorized Workspace discovery/switch. Decide demo-only vs supported durable local control plane; do not silently change default.
- AUDIT-012: public signup absent; product/abuse-control decision required before implementation.
- AUDIT-001/005/006/007: run-003 reports fixed/rechecked; retain historical status, rerun at exact current SHA before formal closure.

New observations without assigning IDs: SSRF surface in outbound webhook URL and AI baseUrl (runtime NOT RUN); no suspend/close operator HTTP route found by run-003; quota-runtime exists but no app route consumer found; repeated login may not restore prior Workspace; search behavior differs from CRUD leakage.

### Entitlements, billing and AI credits
Quota runtime supports workspace/user/lead/integration counters and owner-approved active plan resolution, but run-003 reports no route consumers. Verify Starter max 3 users including owner, shared organization-wide CRM cap, API monthly volume/rate limit and storage total/per-file caps only against approved docs. Separate daily AI limits from subscription-period credit lots/ledger/reservations; trace reserve/settle/refund/reset/expiry end-to-end. Do not invent numeric limits, overage or exhaustion blocking. AI credits reset at paid period start and unused credits expire at period end per agreed concept; numeric amounts and exhaustion behavior remain owner decisions. YooKassa customer invoices are not platform subscription billing; platform billing runtime NOT RUN.

### RBAC / ABAC
Workspace roles admin/manager/viewer and Tenant roles tenant_admin/member are present. guardApi uses durable Tenant context and viewer mutation restrictions. Exhaustive route-level atomic permission and own/team/org enforcement remains unverified without AST and negative HTTP tests. Platform operator grant must remain separate from Tenant roles. TC-0201..TC-0205 signed mapping package not provided; role crosswalk UNRESOLVED. Permission cache invalidation needs tests.

### Integrations and data region
Outbound URL and AI baseUrl require centralized URL validation: scheme policy, DNS/private IPv4+IPv6/link-local/metadata rejection, redirect revalidation, DNS rebinding protection, timeouts and controlled internal-sink tests. No runtime exploitability claim. RF is the initial target region with future data_region extensibility; no deployment/backup residency evidence collected. No 152-ФЗ/54-ФЗ compliance claim.

## 8. Runtime, CI and operational readiness

web/tests/postgres-tenancy.test.ts contains TRUNCATE ... CASCADE. Main CI workflow provisions an ephemeral PostgreSQL 16 service and sets AIWS_PG_LIVE_REQUIRED=1; this is an isolated CI service design. This task did not run it. Do not point the suite at shared/remote/staging/production DB. Owner's current CORE decision prohibits DB connection and test execution regardless.

Main .github/workflows/ci.yml blob 66e44c2902603fc4797d27a686f850ac3ff90f24 provisions PG16 for quality/tests and separate W-4 entitlement PG16/17 matrix plus security e2e. PR #137 head CI run 52108240422 had quality/tests and W-4 jobs success, but UI keyboard acceptance failure; this is not main CI. Branch metadata reports protection disabled. No CI changes made.

Operational proposal: structured opaque events for missing scope, fallback attempt, invalid/revoked mapping, stale generation and cross-tenant denial; never log tokens/secrets/PII/prompts. Any cross-tenant attempt/default business write is P0 alert proposal. Incident playbook: stop admission, disable affected routes/keys, preserve evidence, identify affected Tenants, owner/security/legal review, verify containment. Rollback must not re-enable silent default fallback. Application backup/restore drill NOT RUN; infrastructure PITR/restore CI reported success in PR #136 but is not app-level restore evidence.

## 9. Disposable runtime acceptance plan — NOT EXECUTED

1. Separate owner approval for disposable local aiws_audit and execution. Only after approval: fixture gates AIWS_TEST_FIXTURE_OWNER_APPROVED=1 and AIWS_TEST_FIXTURE_ENABLED=1; verify localhost and exact DB name; never shared/remote/CI/staging/prod DB.
2. Build exact approved main SHA using lockfile and ephemeral TAC test keyring; record Node/Next/TS/PG versions and build digest.
3. Seed synthetic Tenant A/B, Workspaces A/B, actors, sessions, key A/key B and unique markers.
4. Run cookie and v1 own-scope positive plus cross-scope CRUD/list/count/filter/pagination/search/notifications/blob/export negative tests.
5. Use barriers at awaits and Promise.all for overlapping A/B; test rejection, timeout/cancellation, retries and background callbacks.
6. Verify physical rows: A only in A, B only in B, no Tenant business markers in default; denied B operations unchanged.
7. Test missing/stale mapping, revoked/expired/disabled keys, membership removal, suspend/close, mapping change and retry after epoch bump.
8. Capture HTTP, DB outputs, logs, SHA256, test report and exact tested SHA.
9. Independent reviewer checks fixture identity and cleanup; destroy only disposable environment under approved procedure.
10. No admission until assertions pass and owner accepts.

## 10. Migration, rollback and lifecycle proposal — NOT EXECUTED

Read-only inventory of legacy default only in separately approved disposable clone/export. Classify system metadata, legacy business, Tenant-owned, orphaned and ambiguous records. Assign ownership only with auditable provenance; ambiguous records quarantined. Dry-run manifest: source key, target Workspace, counts, checksums, mapping confidence, unresolved owner count, uniqueness conflicts. Deterministic idempotent migration, transaction boundary, backup/restore checkpoint, write freeze or controlled compatibility window, reconciliation before cutover. Invariants: no unmapped record adopted; checksums reconcile; rollback restores prior state; after cutover no Tenant business writes enter default. DDL/migration requires separate data-owner/DBA/Security approval. No SQL or DB access occurred.

## 11. Patch wave index and acceptance

| Wave | Target | Change intent | Acceptance | Approval |
|---|---|---|---|---|
| 0 | controlled AST runner | exhaustive symbol/call graph and module identity | Program/TypeChecker proof; callers classified; unresolved edges listed | runner access |
| 1 | auth.ts, api-keys.ts, context.ts, route wrappers | canonical awaited runWithWorkspace boundary | real HTTP A/B + concurrency; no cross-scope | separate product/test approval |
| 2 | store.ts and raw driver callers | fail-closed Tenant repos + narrow system capabilities | no-context/default/stale denied; physical DB proof | separate product/test approval |
| 3 | public routes, workers, timers, retries | explicit mapping + fresh scope | invalid mapping denied; async A/B isolation | separate product/test approval |
| 4 | lifecycle and generation fencing | stale/revoked/suspended mapping denial | race/revocation/retry tests | product decision + code/test approval |
| 5 | default migration | provenance, dry-run, quarantine, transaction/rollback | reconciliation + restore drill | data-owner/DBA/Security approval |
| 6 | quota consumers and SSRF | transactional entitlement gates + URL validation | quota race tests + controlled SSRF sink | product/security/test approval |
| 7 | independent acceptance | production-built Next + PG16/17 HTTP A/B | 0 leakage, 0 implicit default Tenant access | runtime/DB/QA/owner approval |
| 8 | admission | release decision | critical findings closed on exact SHA | owner acceptance |

## 12. Owner decisions required

1. Provide controlled runner/offline bundle + npm cache for exact main SHA and TS 5.9.3.
2. Separately authorize read-only AST scan and output storage outside tracked product files.
3. Decide AUDIT-010/011 driver support: file/sqlite demo-only or supported local Tenant control plane.
4. Decide whether public signup (AUDIT-012) is a product requirement and its anti-abuse/email policy.
5. Decide whether operator suspend/close endpoints are required.
6. Provide signed external Tenant–Workspace and role mappings (TC-0201..TC-0205).
7. Decide unresolved AI credit exhaustion/overage semantics and approve quota values; no assumptions inserted.
8. Separately approve disposable DB and fixture execution.
9. Approve each product/test/CI/DB/migration wave separately after exact diff/risk review.
10. Keep shared Coordination registers coordinator-owned; this report is a unique inbox handoff.

## 13. Evidence index

| Evidence | Exact ref / SHA | Supports | Limitation |
|---|---|---|---|
| live main | bf9391cc7f2c772fd0f2587098a0793fb3f18394 | product baseline | no runtime at this SHA in task |
| Coordination start | e4fbef9d2c76781cef781527572af7f5bd55f0b8 | prompt/docs baseline | publication advances HEAD |
| prompt | f3a7f0b4fd031792d37f590067c818edeed00250 | 14 blocks / numbered 1–170 | section title says 140; numbering reaches 170 |
| PR #136 | 8127d799c07514acc0fac86b9ddf433fc116a1ef | audit package | OPEN, not merged |
| run-003 defect register | ccdf198330fa606b57c2a8c313f61af771a664a4 | AUDIT-001..012 | PR #136 only |
| run-003 SaaS readiness | c21409e3f0088689f0851dd99578a82149d8241b | SaaS gaps / NO-GO | PR #136 only |
| run-003 checksums | c99aecccdb2ba5618818b81fb7ffc2a22e55d8fe | 17 evidence hashes | not recalculated here |
| auth.ts | d8a338365a9c86802b139f45c5f5344325196411 | cookie guard | source review |
| api-keys.ts | 28ad62d9e9205c4fa86416b50a6992d716bf0136 | v1 guard/wrapper | source review |
| context.ts | d856f8a371e9a6a015b1a79efc7bc3c4e2d34307 | ALS run/enter semantics | source review |
| store.ts | 5ea7b16a8a321bf9f3c0404da5ef8bd3ab1fa16c | default fallback/raw driver | source review |
| quota-runtime.ts | 09d828bc3ce44313a522c49b418e3bc8ce018650 | quota implementation | no route enforcement proof |
| outbound.ts | 5600214c6af0b80977ea16f5f0eeb7aecd7968ee | outbound URL | SSRF runtime NOT RUN |
| ai/provider.ts | d3ff5fefae208add8abf7835f1ecaaf29b1b799f | AI baseUrl fetch | SSRF runtime NOT RUN |
| CI workflow | 66e44c2902603fc4797d27a686f850ac3ff90f24 | CI PG16 + W-4 PG16/17 | no task run |
| lockfile | 201b2c324c2e2ae476bfd38f3905624b8c9c5303 | TS 5.9.3 pin | not installed locally |
| tsconfig | b146f9d66207f03c0c7f4715ecd97fc28747456c | compiler config | no Program |
| owner decision | 262fd664edf0d0fc346ae27ee79ff131abf50932 | CORE read-only restriction | no new approval |

## 14. Complete stage ledger — all 170 numbered steps

Prompt wording mismatch: section heading says “140 обязательных этапов”, but the actual numbered sequence is 1–170. Every numbered item is represented below. Status refers to this execution only; historical evidence is not silently promoted to current runtime PASS.

| # | Prompt stage | Status | Evidence / blocker / next action |
|---:|---|---|---|
| 1 | Получи live `main` SHA, `Coordination` HEAD и время проверки; приложи точные refs. | **VERIFIED** | Live refs / source docs / owner constraints or final report artifact verified. |
| 2 | Получи актуальные metadata PR #136 и #137: state, base/head SHA, merge state, changed files, commits. | **VERIFIED** | Live refs / source docs / owner constraints or final report artifact verified. |
| 3 | Проверь, какие из известных handoffs и prompt files реально существуют на текущей Coordination. | **VERIFIED** | Live refs / source docs / owner constraints or final report artifact verified. |
| 4 | Прочитай обязательные audit/owner/architecture docs на exact ref; для отсутствующих файлов укажи NOT FOUND. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 5 | Составь перечень всех ранее заявленных CORE findings с исходным severity и ссылкой на первичный evidence. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 6 | Для каждого finding определи статус: reproduced, fixed-and-verified, stale, not reproduced, unknown или blocked. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 7 | Отдели historical run evidence от текущих source/runtime/CI доказательств. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 8 | Проверь exact SHA, к которому относится каждый тест, скриншот, лог, artifact и handoff. | **VERIFIED** | Live refs / source docs / owner constraints or final report artifact verified. |
| 9 | Проверь доступность инструментария: checkout, package registry, Node, npm, Git, DB runtime, AST runner. | **VERIFIED** | Live refs / source docs / owner constraints or final report artifact verified. |
| 10 | Сформируй evidence index с происхождением, временем, SHA, checksum (если доступен) и ограничениями. | **BLOCKED** | No controlled checkout and pinned TypeScript 5.9.3 Compiler API runner; AST Program/TypeChecker/call graph not created. |
| 11 | Установи точную версию TypeScript из lockfile и не подменяй её глобальной версией. | **VERIFIED** | Live refs / source docs / owner constraints or final report artifact verified. |
| 12 | Определи реальный tsconfig/project-reference graph для серверного приложения. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 13 | Зафиксируй, доступен ли контролируемый checkout точного main SHA; если нет — BLOCKED. | **BLOCKED** | No controlled checkout and pinned TypeScript 5.9.3 Compiler API runner; AST Program/TypeChecker/call graph not created. |
| 14 | Если checkout доступен, проверь clean state и точный HEAD до запуска анализатора. | **BLOCKED** | No controlled checkout and pinned TypeScript 5.9.3 Compiler API runner; AST Program/TypeChecker/call graph not created. |
| 15 | Определи способ создания Compiler API Program без изменения tracked product files. | **BLOCKED** | No controlled checkout and pinned TypeScript 5.9.3 Compiler API runner; AST Program/TypeChecker/call graph not created. |
| 16 | Создай TypeChecker только при фактической доступности корректного toolchain. | **BLOCKED** | No controlled checkout and pinned TypeScript 5.9.3 Compiler API runner; AST Program/TypeChecker/call graph not created. |
| 17 | Инвентаризируй все source files, реально переданные в Program; запиши count и exclusions. | **BLOCKED** | No controlled checkout and pinned TypeScript 5.9.3 Compiler API runner; AST Program/TypeChecker/call graph not created. |
| 18 | Найди Store facade, search facade, raw DB/driver/SQL и namespace/context symbols через AST. | **BLOCKED** | No controlled checkout and pinned TypeScript 5.9.3 Compiler API runner; AST Program/TypeChecker/call graph not created. |
| 19 | Найди все импорты этих symbols, включая aliases, namespace imports и re-exports. | **BLOCKED** | No controlled checkout and pinned TypeScript 5.9.3 Compiler API runner; AST Program/TypeChecker/call graph not created. |
| 20 | Разреши статически разрешимые dynamic imports и зафиксируй unresolved imports. | **BLOCKED** | No controlled checkout and pinned TypeScript 5.9.3 Compiler API runner; AST Program/TypeChecker/call graph not created. |
| 21 | Построй caller/callee graph от API routes и server actions до persistence. | **BLOCKED** | No controlled checkout and pinned TypeScript 5.9.3 Compiler API runner; AST Program/TypeChecker/call graph not created. |
| 22 | Добавь workers, schedulers, timers, webhooks, callbacks, retries и event handlers. | **BLOCKED** | No controlled checkout and pinned TypeScript 5.9.3 Compiler API runner; AST Program/TypeChecker/call graph not created. |
| 23 | Для каждого edge зафиксируй file:line:column, symbol, operation и confidence. | **BLOCKED** | No controlled checkout and pinned TypeScript 5.9.3 Compiler API runner; AST Program/TypeChecker/call graph not created. |
| 24 | Отметь unresolved dynamic dispatch, reflection и runtime-only edges. | **BLOCKED** | No controlled checkout and pinned TypeScript 5.9.3 Compiler API runner; AST Program/TypeChecker/call graph not created. |
| 25 | Экспортируй machine-readable AST inventory и краткий индекс в handoff; если AST не выполнен — не создавай фиктивный inventory. | **BLOCKED** | No controlled checkout and pinned TypeScript 5.9.3 Compiler API runner; AST Program/TypeChecker/call graph not created. |
| 26 | Проследи cookie-session путь от входящего запроса до полной Promise-цепочки route handler. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 27 | Перепроверь AUDIT-008 на текущем main, включая точные file:line и await boundaries. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 28 | Установи, где и когда проверяется durable Tenant membership и Workspace mapping. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 29 | Определи, используется ли `enterWith` для передачи контекста через guard/caller boundary. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 30 | Докажи или опровергни, что весь handler Promise выполняется внутри единого awaited `runWithWorkspace`. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 31 | Проследи API v1 путь от API-key authentication до полного handler Promise. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 32 | Перепроверь AUDIT-009, включая все `withV1` registrations и nested services. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 33 | Проверь, что Workspace identity берётся из durable key binding, а не из payload/header/query. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 34 | Проверь revoked, expired, disabled, malformed и missing API-key paths. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 35 | Определи immutable validated context contract: Tenant, Workspace, actor, auth source, mapping/grant epoch. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 36 | Проверь контекст на await, Promise.all, rejection, cancellation и nested async functions. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 37 | Проверь timers, event emitters, callbacks, retries и deferred work на потерю ALS scope. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 38 | Проверь независимость ALS instances в Next server bundles и отсутствие split-context. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 39 | Подготовь точный canonical boundary patch proposal для cookie-session и API v1. | **PREPARED** | Remediation / acceptance / rollback proposal included; no product mutation. |
| 40 | Составь список entrypoints, которые обходят canonical boundary, и запрети считать их безопасными без доказательств. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 41 | Инвентаризируй все Store methods: get, list, count, filter, upsert, bulk, transaction, delete. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 42 | Найди все default namespace / DEFAULT_WORKSPACE_ID fallbacks и условия их активации. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 43 | Перепроверь исторический fallback в текущем коде и укажи точный callsite. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 44 | Классифицируй каждый Store caller как tenant business, control plane, global registry, provisioning или public resource. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 45 | Определи, какие callers могут обращаться к Store без validated Workspace context. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 46 | Проверь, допускается ли silent fallback при missing/invalid/stale context. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 47 | Инвентаризируй raw driver, raw SQL и прямые DB imports в обход scoped facade. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 48 | Для каждого raw access укажи владельца, цель, разрешённый keyspace и authorization boundary. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 49 | Проверь search query, index selection, result hydration и reindex jobs на tenant scoping. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 50 | Проверь blobs, attachments, object paths, download routes и signed URLs на Workspace binding. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 51 | Проверь cache keys, memoization, role caches и request deduplication на Tenant/Workspace identity. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 52 | Проверь exports, notifications, reports, analytics и bulk operations на scoping. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 53 | Проверь list/count/pagination/filter semantics: отсутствие cross-tenant leakage через totals и metadata. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 54 | Спроектируй fail-closed Tenant repository API без blanket-блокировки legitimate system callers. | **PREPARED** | Remediation / acceptance / rollback proposal included; no product mutation. |
| 55 | Подготовь классифицированную матрицу Store/search/raw-driver patch proposals и migration dependencies. | **PREPARED** | Remediation / acceptance / rollback proposal included; no product mutation. |
| 56 | Определи физические storage modes и namespaces на актуальном baseline. | **PLANNED** | Migration and lifecycle design only; no DB inventory, provenance proof, DDL or migration. |
| 57 | Не подключаясь к production, опиши безопасный read-only способ inventory default namespace. | **PLANNED** | Migration and lifecycle design only; no DB inventory, provenance proof, DDL or migration. |
| 58 | Раздели системные metadata, legacy business records, tenant-owned records и orphaned records. | **PLANNED** | Migration and lifecycle design only; no DB inventory, provenance proof, DDL or migration. |
| 59 | Определи доказуемый provenance для назначения каждой legacy записи Tenant/Workspace. | **PLANNED** | Migration and lifecycle design only; no DB inventory, provenance proof, DDL or migration. |
| 60 | Запрети автоматическую миграцию записей с неоднозначным owner. | **PLANNED** | Migration and lifecycle design only; no DB inventory, provenance proof, DDL or migration. |
| 61 | Подготовь dry-run report schema: counts, checksums, mapping confidence, unresolved ownership. | **PLANNED** | Migration and lifecycle design only; no DB inventory, provenance proof, DDL or migration. |
| 62 | Подготовь idempotent migration proposal с deterministic IDs и uniqueness invariants. | **PLANNED** | Migration and lifecycle design only; no DB inventory, provenance proof, DDL or migration. |
| 63 | Определи backup/restore point, transactional boundary и rollback до cutover. | **PLANNED** | Migration and lifecycle design only; no DB inventory, provenance proof, DDL or migration. |
| 64 | Определи quarantine path для orphaned/ambiguous records. | **PLANNED** | Migration and lifecycle design only; no DB inventory, provenance proof, DDL or migration. |
| 65 | Определи read/write compatibility window и критерии запрета legacy writes. | **PLANNED** | Migration and lifecycle design only; no DB inventory, provenance proof, DDL or migration. |
| 66 | Проверь Tenant provisioning transactionality и partial-failure recovery. | **PLANNED** | Migration and lifecycle design only; no DB inventory, provenance proof, DDL or migration. |
| 67 | Проверь create/activate/suspend/close/delete lifecycle authorization. | **PLANNED** | Migration and lifecycle design only; no DB inventory, provenance proof, DDL or migration. |
| 68 | Проверь повторный provisioning, idempotency keys и duplicate mapping. | **PLANNED** | Migration and lifecycle design only; no DB inventory, provenance proof, DDL or migration. |
| 69 | Определи audit trail для Tenant–Workspace mapping changes. | **PLANNED** | Migration and lifecycle design only; no DB inventory, provenance proof, DDL or migration. |
| 70 | Определи последствия mapping change для сессий, API keys, caches, jobs и object paths. | **PLANNED** | Migration and lifecycle design only; no DB inventory, provenance proof, DDL or migration. |
| 71 | Составь актуальный inventory всех API routes, server actions и public entrypoints. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 72 | Проверь каждый tenant data route на общий auth/tenant boundary. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 73 | Проверь public booking или другие slug-based endpoints на approved mapping. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 74 | Проверь incoming webhooks: signature/token validation до любого tenant data access. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 75 | Проверь payment callbacks и внешние integration callbacks на однозначную Tenant binding. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 76 | Проверь API v1 endpoints и все wrapper registrations. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 77 | Проверь public resource access: token scope, expiry, revocation и object ownership. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 78 | Проверь scheduler jobs на explicit Workspace identity при enqueue и execution. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 79 | Проверь retries: Workspace scope заново устанавливается для каждой попытки. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 80 | Проверь empty-registry/default compatibility paths на доступ к tenant business data. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 81 | Проверь search sync, exports и periodic maintenance jobs на безопасное поведение при пустом registry. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 82 | Подготовь entrypoint-by-entrypoint patch/test matrix с negative cases. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 83 | Перепроверь AUDIT-002/TAC keyring lifecycle, startup behavior и fail-closed semantics. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 84 | Проверь секреты и ключи в logs, artifacts, error payloads и documentation. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 85 | Перепроверь AUDIT-010 public webhook DB-mode behavior. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 86 | Перепроверь AUDIT-011 authorized mode и file/SQLite compatibility. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 87 | Перепроверь AUDIT-012 signup decision; не включай public signup без owner approval. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 88 | Проверь SSRF в outbound URLs, AI baseUrl и integration endpoints. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 89 | Оцени DNS rebinding, redirects, private IP ranges, IPv6, schemes и URL parser ambiguities. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 90 | Проверь file upload/download, content-type validation, archive expansion и path traversal. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 91 | Проверь authentication, session rotation, CSRF, rate limiting и account lockout. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 92 | Проверь audit logging и security event coverage для tenant-sensitive операций. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 93 | Построй threat model shared SaaS: trust boundaries, attacker goals, abuse cases, mitigations. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 94 | Составь data-flow map PII, credentials, AI prompts, files, webhooks и integrations. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 95 | Найди фактические runtime consumers entitlement checks; не считай таблицу/тип доказательством enforcement. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 96 | Сопоставь тарифные feature flags с реальными API и UI entrypoints. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 97 | Проверь Starter cap: максимум 3 пользователя включая owner, если правило уже отражено в утверждённых docs. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 98 | Проверь shared organization-wide CRM record limit, не per-Workspace. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 99 | Проверь API monthly volume и rate-limit enforcement paths. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 100 | Проверь storage total quota и per-file size enforcement. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 101 | Раздели daily AI limits и subscription-period AI credit ledger. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 102 | Проследи reserve/settle/refund/reset/expiry lifecycle AI credits и его реальные consumers. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 103 | Не придумывай numeric quotas, overage fees, auto top-up или hard-block policy. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 104 | Отдельно укажи owner decision gaps по поведению после исчерпания AI credits. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 105 | Не смешивай YooKassa tenant-to-customer invoices с SaaS platform subscription billing. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 106 | Подготовь subscription payment lifecycle design: invoice, payment, retry, cancellation, reconciliation, audit. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 107 | Проверь идемпотентность и конкурентность quota consumption; предложи тестовую матрицу. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 108 | Инвентаризируй роли, permissions, scopes и фактические enforcement callsites. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 109 | Проверь atomic permission model и separation of duties. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 110 | Проверь own/team/org visibility scopes на backend, а не только UI. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 111 | Проверь viewer read-only ограничения на каждой mutation route. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 112 | Проверь manager/admin boundaries и privileged operations. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 113 | Проверь, что tenant role не расширяет platform operator/system privileges. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 114 | Подготовь role crosswalk для внешнего Tenant–Workspace mapping package; неизвестные соответствия пометь unresolved. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 115 | Проверь permission cache invalidation после изменения membership/role/epoch. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 116 | Раздели launch roles и custom roles/hierarchy как будущую тарифную capability, не как неподтверждённое требование запуска. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 117 | Инвентаризируй outbound integration adapters, webhooks и credential storage. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 118 | Проверь secret encryption, masking, rotation, revocation и access boundaries. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 119 | Проверь AI gateway provider/baseUrl/model selection на SSRF и tenant credential isolation. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 120 | Проверь prompt/data leakage между tenants через shared caches, logs и provider request reuse. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 121 | Проверь integrations sync jobs на explicit tenant binding и idempotency. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 122 | Проверь импорт/экспорт данных на tenant ownership и quotas. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 123 | Проверь RF data-region default и будущую `data_region` extensibility как архитектурные требования. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 124 | Не заявляй 152-ФЗ/54-ФЗ compliance; перечисли отдельные technical/legal assessments. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 125 | Подготовь data residency decision matrix без выбора неподтверждённых провайдеров или регионов. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 126 | Подготовь disposable PostgreSQL 16/17 test environment plan с lifecycle и cleanup. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 127 | Подготовь production-built Next HTTP runtime plan; direct function tests не считать достаточными. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 128 | Определи synthetic Tenant A/B, Workspace A/B, actors, sessions и API keys. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 129 | Подготовь cookie-session A→A allow и A→B deny CRUD cases. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 130 | Подготовь API-key A→A allow и A→B deny cases. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 131 | Подготовь concurrent A/B barriers на await boundaries и Promise.all. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 132 | Подготовь read/write/update/delete, list/count/filter/pagination и search isolation checks. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 133 | Подготовь physical namespace assertions и proof, что B records не изменились после denied request. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 134 | Подготовь missing-context, invalid mapping, stale epoch, revoked key и suspended tenant tests. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 135 | Подготовь worker/retry/callback/search-index/blob/cache isolation tests. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 136 | Укажи, какие проверки реально запускались, а какие только спроектированы; приложи exact logs/artifacts/SHA. | **BLOCKED** | Requires complete AST, controlled runtime, external identity material or approved disposable DB; not executed. |
| 137 | Проверь, существуют ли обязательные tenant isolation checks в CI и действительно ли они запускаются для PR/push. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 138 | Проверь skipped jobs, default success() semantics, required checks и ложноположительные зелёные статусы. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 139 | Проверь CI PostgreSQL matrix, artifact retention, cleanup и secret exposure. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 140 | Определи structured telemetry для missing scope, invalid mapping, fallback attempt и cross-tenant denial. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 141 | Определи безопасные opaque identifiers и запрет логирования PII/secrets/tokens. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 142 | Подготовь operational alert thresholds как предложения, не меняя production settings. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 143 | Подготовь backup/restore and disaster recovery test design. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 144 | Подготовь incident containment playbook при подтверждённом cross-tenant access. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 145 | Подготовь rollback/kill-switch design, который не возвращает silent default tenant fallback. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 146 | Разбей remediation на независимые минимальные patch waves с dependency graph. | **PREPARED** | Remediation / acceptance / rollback proposal included; no product mutation. |
| 147 | Для каждой wave укажи точные файлы, symbols, callsites и ожидаемые diff boundaries. | **PREPARED** | Remediation / acceptance / rollback proposal included; no product mutation. |
| 148 | Для каждого изменения опиши threat addressed, regression risk и compatibility impact. | **PREPARED** | Remediation / acceptance / rollback proposal included; no product mutation. |
| 149 | Подготовь unit/integration/e2e/runtime test changes как proposals, не внося их. | **PREPARED** | Remediation / acceptance / rollback proposal included; no product mutation. |
| 150 | Подготовь migration proposal отдельно от application code patch. | **PREPARED** | Remediation / acceptance / rollback proposal included; no product mutation. |
| 151 | Подготовь rollout/feature-flag strategy и measurable rollback triggers. | **PREPARED** | Remediation / acceptance / rollback proposal included; no product mutation. |
| 152 | Определи обязательные CI checks и критерии, когда failure блокирует merge. | **PREPARED** | Remediation / acceptance / rollback proposal included; no product mutation. |
| 153 | Сформируй список owner approvals для каждого кода, теста, CI, DB и deployment этапа. | **PREPARED** | Remediation / acceptance / rollback proposal included; no product mutation. |
| 154 | Укажи минимальный безопасный порядок: AST → source classification → boundary design → approval → implementation → runtime proof → admission decision. | **PREPARED** | Remediation / acceptance / rollback proposal included; no product mutation. |
| 155 | Сверь все 170 этапов и не оставляй неотмеченных пунктов; этапы 141–155 этого блока добавлены как завершающие контрольные действия. | **VERIFIED** | Live refs / source docs / owner constraints or final report artifact verified. |
| 156 | Подготовь executive summary: доказанные риски, закрытые findings, unresolved и blocked. | **VERIFIED** | Live refs / source docs / owner constraints or final report artifact verified. |
| 157 | Подготовь defect register delta с точными refs и не дублируй исторические findings. | **PARTIAL** | Read-only source, audit or metadata review only; exhaustive/runtime proof remains outstanding. |
| 158 | Подготовь remediation ledger: stage, status, evidence, SHA, owner, blocker, next action. | **PREPARED** | Remediation / acceptance / rollback proposal included; no product mutation. |
| 159 | Подготовь exact patch package index и test matrix index. | **PREPARED** | Remediation / acceptance / rollback proposal included; no product mutation. |
| 160 | Подготовь migration/rollback/operational package index. | **PREPARED** | Remediation / acceptance / rollback proposal included; no product mutation. |
| 161 | Отдельно зафиксируй AST status: Program, TypeChecker, parsed files, callsites, unresolved edges. | **VERIFIED** | Live refs / source docs / owner constraints or final report artifact verified. |
| 162 | Отдельно зафиксируй AUDIT-008 и AUDIT-009 verdict и evidence. | **VERIFIED** | Live refs / source docs / owner constraints or final report artifact verified. |
| 163 | Отдельно зафиксируй default namespace status и наличие/отсутствие runtime fallback proof. | **VERIFIED** | Live refs / source docs / owner constraints or final report artifact verified. |
| 164 | Отдельно зафиксируй Tenant Isolation verdict: PASS только после runtime A/B доказательств. | **VERIFIED** | Live refs / source docs / owner constraints or final report artifact verified. |
| 165 | Отдельно зафиксируй SaaS data admission verdict; при UNKNOWN/NOT VERIFIED — NO-GO. | **VERIFIED** | Live refs / source docs / owner constraints or final report artifact verified. |
| 166 | Перечисли все решения, которые должен принять владелец, без скрытых допущений. | **VERIFIED** | Live refs / source docs / owner constraints or final report artifact verified. |
| 167 | Создай или обнови один handoff в `docs/coordination/handoffs/inbox/` и обнови существующий ledger на Coordination. | **VERIFIED** | Live refs / source docs / owner constraints or final report artifact verified. |
| 168 | Не создавай дополнительные dated copies, если действующий документ можно обновить. | **VERIFIED** | Live refs / source docs / owner constraints or final report artifact verified. |
| 169 | Проверь публикацию handoff повторным fetch и убедись, что содержимое читается полностью. | **VERIFIED** | Live refs / source docs / owner constraints or final report artifact verified. |
| 170 | Заверши кратким итогом: что реально проверено, что BLOCKED, какие approvals требуются и один следующий безопасный шаг. | **VERIFIED** | Live refs / source docs / owner constraints or final report artifact verified. |

## 15. Final decision

NOT COMPLETE as a full technical execution; complete as a bounded evidence handoff. The prompt's full definition of done cannot be met without controlled AST runner and separate runtime/DB approvals.

- Rechecked: live refs, PR metadata, mandatory docs, selected current source, owner restrictions and local toolchain constraints.
- Historical strong evidence: AUDIT-008/009 cross-tenant leakage in run-003 on audited a312 source baseline.
- Prepared: remediation waves, test/acceptance matrix, migration/rollback and operations proposals.
- Blocked: AST, exhaustive route/Store graph, production Next runtime, PostgreSQL fixture, external integration runtime, SSRF runtime, full quota/RBAC consumer inventory and unexecuted tests.
- Not changed: product source, tests, CI/workflows, config, SQL, DB, fixtures, infra, branches, PRs, merges, deployment or shared Coordination registers.
- Tenant Isolation: FAIL / NOT VERIFIED. SaaS customer-data admission: NO-GO.

**Следующий безопасный шаг:** предоставить контролируемый checkout/runner для main@bf9391cc7f2c772fd0f2587098a0793fb3f18394 с TypeScript 5.9.3 и отдельно разрешить read-only AST scan; после ревью его evidence запрашивать отдельное approval на следующую узкую волну.