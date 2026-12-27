# CORE-P0-TENANT-ISOLATION-DETAILED-DECOMPOSITION-002

**Дата:** 2026-12-27  
**Роль:** CORE — Architecture, Security, Database, Storage, API and System Changes  
**Тип:** read-only technical decomposition / handoff  
**Статус:** ANALYSIS COMPLETE / IMPLEMENTATION NOT AUTHORIZED  
**Репозиторий:** `avsuglobov/Var3-Qwen`

## 1. Стартовый baseline и правила

Сверка выполнена непосредственно через GitHub refs и содержимое файлов:

| Ref / источник | Точный SHA / состояние | Назначение |
|---|---|---|
| `main` | `a31262264c97db5b0fa04ea3b80563a5a239b660` | Единственная продуктовая база |
| `Coordination` | `a9441b3833df1cd535d2c5393a59860e6f1371cd` | Координационные документы до публикации этого handoff |
| `core/P0-tenant-isolation-preparation` | `a31262264c97db5b0fa04ea3b80563a5a239b660` | Существующая preparation branch; compare с main = identical, 0 ahead / 0 behind |
| `audit/full-project-main-audit-2026-12-26` | `8127d799c07514acc0fac86b9ddf433fc116a1ef` | Read-only audit evidence для PR #136 |
| PR #136 | OPEN / NOT MERGED | Независимый аудит; merge не разрешён |

Сравнение `Coordination` и `main`: diverged, Coordination ahead 172 / behind 1,131; merge base `749a4048ad5149a409767a757aa6336c1cc1f78d`. Это ожидаемая отдельная документационная история, не основание переносить её в main.

Прочитаны актуальные Coordination gate/roadmap/next steps/blockers/decisions/contracts/status/baseline/migration docs, live branch registry, назначенные CORE reports и предыдущий P0 handoff. В частности:
- `docs/coordination/LIVE_BRANCH_REGISTRY.md`
- `docs/coordination/AGENT_MANDATORY_GATE.md`
- `docs/coordination/MASTER_DEVELOPMENT_ROADMAP.md`
- `docs/coordination/PROJECT_NEXT_STEPS.md`
- `docs/coordination/BLOCKERS.md`
- `docs/coordination/DECISIONS.md`
- `docs/coordination/BRANCH_SYNC_MATRIX.md`
- `docs/coordination/HANDOFF_REGISTER.md`
- `docs/coordination/INTEGRATION_STATUS.md`
- `docs/coordination/INTEGRATION_CONTRACTS.md`
- `docs/coordination/BASELINE.md`
- `docs/coordination/MIGRATION_REGISTER.md`
- `docs/coordination/CORE_INVENTORY.md`
- `docs/coordination/handoffs/inbox/CORE-P0-REPORT-20261227.md`
- `docs/coordination/handoffs/inbox/CORE-P0-PACKAGE-DECOMPOSITION-RESULT.md`
- `docs/coordination/handoffs/inbox/CORE-COMPREHENSIVE-REVIEW.md`
- `docs/coordination/handoffs/inbox/CORE-P0-TENANT-ISOLATION-PREPARATION-001.md`

**Gate result:** аналитическая задача разрешена. Implementation, tests, CI, database work, migration, infrastructure, branch creation and PR are not authorized. Существующую preparation branch не изменял и новую task branch не создавал.

## 2. Executive conclusion

**AUDIT-008 остаётся подтверждённым Critical; AUDIT-009 — подтверждённым High. SaaS customer data admission — NO-GO.**

Независимый run-003 проверил production build + Next.js production runtime + PostgreSQL 16.4 на базе main `a3126226`. Двенадцать сценариев включали два Tenant, два Workspace, private records, CRUD, списки, поиск, notifications, v1 key и SQL placement inspection. Подтверждены:
- Tenant A прочитал приватную запись B (HTTP 200);
- Tenant A изменил запись B (HTTP 200), Tenant B увидел подменённое содержимое;
- Tenant A удалил запись B (HTTP 204);
- списки и notifications A/B были одинаковыми;
- данные A, B и v1-запись оказались в одной строке `workspace_kv(workspace_id='default', key='aiws-db-v2')`;
- API v1 key, привязанный к Workspace A, писал/читал общий default pool.

Это не просто ошибка одного CRUD route. Ошибка затрагивает общий механизм выбора Store, все вызывающие его HTTP routes и service helpers, v1 wrapper, фоновые callbacks и default compatibility namespace.

**Ключевая техническая причина, подтверждённая run-003:** в production Next.js 15 `AsyncLocalStorage.enterWith()`, вызванный из асинхронного guard, не переносит контекст в продолжение route handler так, как ожидал код. Затем `store.ts` использует `currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID` и выбирает default store. Паттерн `runWithWorkspace(workspaceId, async () => await handler())` уже реализован в коде и используется некоторыми public-resource routes, но не оборачивает целиком обычный authenticated handler.

Это основной рабочий диагноз по AUDIT-008/009, но перед фиксом нужно доказать точную границу ALS propagation в собранном runtime. Не считать простой заменой `enterWith` на `runWithWorkspace` без полного awaited handler достаточным исправлением.

## 3. Audit evidence и его статус

Источники run-003 находятся в audit branch / PR #136, а не в текущем main:
- [PR #136](https://github.com/avsuglobov/Var3-Qwen/pull/136) — OPEN / NOT MERGED;
- [AUDIT_MASTER_REPORT.md](https://github.com/avsuglobov/Var3-Qwen/blob/audit/full-project-main-audit-2026-12-26/docs/audits/AUDIT_MASTER_REPORT.md), blob `7ad74846fd44f052358d6b6ec037acdf677e34cf`;
- [DEFECT_REGISTER.md](https://github.com/avsuglobov/Var3-Qwen/blob/audit/full-project-main-audit-2026-12-26/docs/audits/DEFECT_REGISTER.md), blob `ccdf198330fa606b57c2a8c313f61af771a664a4`;
- [run-003 RUN_REPORT.md](https://github.com/avsuglobov/Var3-Qwen/blob/audit/full-project-main-audit-2026-12-26/docs/audits/runs/2026-12-27-run-003/RUN_REPORT.md), blob `08e025a9e5e2fa78b1ec099cd167a37149ca9b65`;
- [run-003 defect-reverification.md](https://github.com/avsuglobov/Var3-Qwen/blob/audit/full-project-main-audit-2026-12-26/docs/audits/runs/2026-12-27-run-003/defect-reverification.md), blob `95657ccab4e6b934b40cbea1022e5accb7f3d2da`;
- [run-003 probe script](https://github.com/avsuglobov/Var3-Qwen/blob/audit/full-project-main-audit-2026-12-26/docs/audits/runs/2026-12-27-run-003/evidence/probes/probe-isolation-matrix.mjs), blob `49c7961d8934e629f1eaba0c49c68a185df18120`.

Run-003 report records all 12 scenarios and SQL placement evidence; evidence checksums were reported 17/17 OK. The auditor did not change product code/tests/CI/DB/infrastructure. Audit evidence is strong and repeatable, but PR #136 has not been merged and is not product remediation.

## 4. Current main code map (exact blob SHAs)

### 4.1 Request context and Store selection

| File | Blob SHA | Observed behavior / risk |
|---|---|---|
| `web/lib/server/workspaces/context.ts` | `d856f8a371e9a6a015b1a79efc7bc3c4e2d34307` | Exports AsyncLocalStorage, `runWithWorkspace()`, `enterWorkspaceContext()`, `runWithoutWorkspace()`, `currentWorkspaceId()`. No context returns null. |
| `web/lib/server/store.ts` | `5ea7b16a8a321bf9f3c0404da5ef8bd3ab1fa16c` | `apiOf(currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID)`; absent ALS silently selects default. Default uses unsuffixed legacy snapshot; named Workspace uses `@@ws:<id>`. `driverSearch()` repeats default fallback. |
| `web/lib/server/auth.ts` | `d8a338365a9c86802b139f45c5f5344325196411` | Cookie-session guard validates session and durable Tenant context, then calls `enterWorkspaceContext`; `guardTenantApi` delegates to this request guard. |
| `web/lib/server/api-keys.ts` | `28ad62d9e9205c4fa86416b50a6992d716bf0136` | `guardV1` validates explicit non-default Workspace binding and durable Tenant membership, then calls `enterWorkspaceContext`; `withV1` awaits the handler only after guard completion. |
| `web/lib/server/tenant-context.ts` | `ca7f2d391646ae7d5e2efe0102a5950596791bbb` | PostgreSQL resolver checks active Tenant, active membership, approved mapping, Workspace membership/role; rejects default. Main request predicate does not include generation-epoch comparison. |
| `web/lib/server/tenant-context-store.ts` | `fd4a03b734b98baff7b197f433f8cdab1044c977` | Durable Tenant resolver requires PostgreSQL control-plane adapter and fails when unavailable. |
| `web/lib/server/workspaces/index.ts` | `2900aa5950febffd85cf27cac404b9066e630875` | Global Workspace registry deliberately uses `runWithoutWorkspace`; background scheduler uses `runWithWorkspace` for named Workspaces and runs default compatibility tick without context. |

### 4.2 API v1

| File | Blob SHA | Observation |
|---|---|---|
| `web/app/api/v1/leads/route.ts` | `3518d3054bb472f866c7f104f4d44621b71f7cdb` | GET/POST use `withV1` and `getServerStore().api.leads`. |
| `web/app/api/v1/tasks/route.ts` | `e9187e6745f388f5ac540af3c22f37f974226ae6` | GET/POST use `withV1` and shared Store. |
| `web/app/api/v1/notifications/route.ts` | `d805a7db9f283b654bdee6953ee538388b4cc512` | GET uses `withV1` and shared Store. |

`guardV1` performs a correct explicit Workspace/Tenant membership lookup in the control plane, but the context is installed with `enterWorkspaceContext` and the handler runs outside a `.run()` boundary. The audit’s v1 result is therefore consistent with the shared context propagation failure, not evidence that the key-to-Workspace mapping itself is absent.

### 4.3 System/default behavior

The code has two distinct uses that currently converge on the default namespace:

1. **Legacy default business snapshot:** old single-company data remains in `workspace_kv(default, aiws-db-v2)`; current Store selection reaches it whenever ALS context is absent.
2. **System/control-plane metadata:** Workspace registry helpers intentionally use `runWithoutWorkspace`; public-route mappings are stored/read under `workspace_kv(default, aiws-route:...)`; `registerPublicRoute()` and `publicRouteWorkspace()` use this location. This is system metadata, not a customer's business snapshot.

Therefore, a blanket ban on all default/system access would break legitimate registry and public-route behavior. Conversely, retaining an implicit default fallback for ordinary customer Store access is unsafe. The design must separate explicit privileged system access from tenant-owned data access, preferably with a physically distinct control-plane repository/table rather than sharing the legacy business snapshot namespace.

## 5. Store-consumer inventory on main

Static code search at `main@a3126226` found direct Store API consumers in the following runtime files. This is a source inventory, not yet a machine-generated AST manifest; implementation preflight must generate and review the complete route/service/worker manifest, including aliased imports and indirect helpers.

**HTTP / route consumers:**
- `web/app/api/events/route.ts`
- `web/app/api/company-profile/route.ts`
- `web/app/api/search/route.ts`
- `web/app/api/v1/leads/route.ts`
- `web/app/api/v1/tasks/route.ts`
- `web/app/api/v1/notifications/route.ts`
- `web/app/api/ai/teach/route.ts`
- `web/app/api/crm/sync/route.ts`
- `web/app/api/data/demo/route.ts`, `web/app/api/data/reset/route.ts`
- `web/app/api/hook/[id]/route.ts`, `web/app/api/hook/payments/[workspaceId]/route.ts`
- `web/app/api/book/[slug]/route.ts`, `web/app/api/pay/[token]/start/route.ts`, `web/app/api/billing/claim/route.ts`
- `web/app/api/csat/resend/route.ts`, `web/app/api/analytics/ai/route.ts`, `web/app/api/analytics/csat/route.ts`
- `web/app/api/calendar/ics/route.ts`, `web/app/api/routing/rules/route.ts`
- `web/app/api/billing/invoices/route.ts`, `web/app/api/billing/invoices/[id]/route.ts`
- `web/app/api/reference/[name]/route.ts`, `web/app/api/onboarding/knowledge/route.ts`
- `web/app/api/ai/doc-summary/route.ts`, `web/app/api/mail/[id]/ai/route.ts`, `web/app/api/mail/[id]/reply/route.ts`
- `web/app/api/telegram/[id]/ai/route.ts`, `web/app/api/telegram/[id]/reply/route.ts`
- `web/app/api/widget/[token]/rate/route.ts`, `web/app/api/widget/[token]/messages/route.ts`
- `web/app/api/export/[collection]/route.ts`, `web/app/api/conversations/[id]/notes/route.ts`
- `web/app/api/collections/[collection]/batch/route.ts`, `web/app/api/collections/[collection]/[id]/complete/route.ts`
- `web/app/api/workspaces/switch/route.ts`, `web/app/api/tenants/first-workspace/route.ts`
- `web/app/api/messenger/conversations/[id]/reply/route.ts`
- `web/app/api/platform/support/incidents/route.ts`, `web/app/api/platform/support/incidents/[incidentId]/route.ts`
- `web/app/api/saas/product-blocks/[block]/route.ts`, `web/app/api/debug/route.ts`, `web/app/api/workflows/test-run/route.ts`

**Service / background / shared helpers:**
- `web/lib/server/prefs.ts`, `web/lib/server/widget.ts`, `web/lib/server/routes.ts`, `web/lib/server/booking.ts`
- `web/lib/server/billing.ts`, `web/lib/server/billing/usage.ts`, `web/lib/server/outbound.ts`
- `web/lib/server/mail/ingest.ts`, `web/lib/server/ai/knowledge.ts`, `web/lib/server/ai/reply.ts`
- `web/lib/server/integrations.ts`, `web/lib/server/csat.ts`, `web/lib/server/crm-triggers.ts`
- `web/lib/server/workflows/index.ts`, `web/lib/server/workflows/scheduler.ts`
- `web/lib/server/events/bus.ts`, `web/lib/server/events/due-checker.ts`
- `web/lib/server/calendar/sync.ts`, `web/lib/server/calendar/reminders.ts`
- `web/lib/server/workspaces/index.ts`, `web/lib/server/messenger.ts`
- `web/lib/server/telegram/handle.ts`, `web/lib/server/vk/handle.ts`, `web/lib/server/avito/handle.ts`
- `web/lib/server/reports/report.ts`, `web/lib/server/notify/digest.ts`, `web/lib/server/backups.ts`

Additional direct Store driver/control-plane consumers:
- `web/lib/server/tenant-registration.ts`, `web/lib/server/tenant-first-workspace.ts`, `web/lib/server/tenant-activation.ts`, `web/lib/server/tenant-control-plane.ts`, `web/lib/server/tenant-context-store.ts`
- `web/lib/server/saas/ai-credit-runtime.ts`, `web/lib/server/saas/ai-provider-usage-runtime.ts`, `web/lib/server/saas/commercial-runtime.ts`
- `web/app/api/workspaces/switch/route.ts`, `web/app/api/tenants/first-workspace/route.ts`, `web/app/api/platform/support/incidents/route.ts`, `web/app/api/platform/support/incidents/[incidentId]/route.ts`, `web/app/api/saas/product-blocks/[block]/route.ts`, `web/app/api/search/route.ts`
- `web/lib/server/store.ts`, `web/lib/server/prefs.ts`, `web/lib/server/backups.ts`, `web/lib/server/workspaces/index.ts`, `web/lib/server/ai/knowledge.ts`, `web/lib/server/ai/reply.ts`

The Store consumer inventory must be classified by access type, not just import:
- tenant-owned business data (must have validated request/worker Tenant + Workspace scope);
- public-resource data (token + approved Workspace mapping + active Tenant, then explicit scoped run);
- global system/control-plane metadata (explicit privileged/system API only);
- test/setup/maintenance tools (isolated test identity and explicit environment gate).
A module that only reads `driver` may still access customer snapshots, credentials or control-plane rows and must not be assumed harmless.

## 6. Route guard and context coverage

The current code search found 89 source route files using `guardTenantApi`; the existing `web/tests/tenant-route-guard-inventory.test.ts` documents a 127-`route.ts` baseline and checks for known guard families. These numbers are inventory signals, not proof that all paths are safe. The final implementation manifest must cover:
- `guardApi` / `guardTenantApi` cookie-session routes;
- `guardV1` / `withV1` API-key routes;
- session-only account and Tenant lifecycle routes;
- strict Platform Operator / system guards;
- public route token handlers and path-addressed webhook routes;
- background schedulers, timers, event bus listeners, mail/Telegram/Avito/VK pollers and callbacks;
- direct `getServerStore()`, `driver`, `driverSearch()`, secrets, blobs, search, backup/export and indirect repository helpers.

Do not infer that a route is tenant-safe because it has a guard in its source. The guard must establish context for the entire asynchronous work graph that reads or writes tenant data.

## 7. Root-cause and architecture decomposition

### P0-0 — Reproducible request-boundary proof / exhaustive inventory
Before editing code, reproduce the ALS context identity at these points in the production Next runtime: guard entry, after durable Tenant lookup, caller continuation, first awaited handler statement, nested service call, timer/callback and Store getter. Record `workspaceContext()`, Workspace ID and Tenant ID without logging secrets. Confirm whether production bundling creates more than one module instance of `workspaces/context.ts`.

A separate external audit note in `docs/audits/UI_FRONTEND_REMEDIATION_PLAN.md` tracks **CORE-001: production-bundle AsyncLocalStorage module duplication** and **CORE-002: Node.js 24 runtime compatibility / missing upper version pin**. These are relevant hypotheses/risks, not independently re-proven by this read-only task. Do not assume changing `enterWith` alone closes module duplication. Verify import paths, bundler output/module identity, Node runtime version, and exact production server behavior.

### P0-1 — One explicit async request boundary
Recommended direction: after authentication and durable authorization succeed, invoke the complete handler inside one canonical wrapper:
`runWithWorkspace(validatedWorkspaceId, () => handler(request, validatedContext), validatedPrincipal)`.
The wrapper must await and return the handler's full Promise before leaving ALS scope. Do not set ALS in a helper and then return to an unwrapped caller continuation.

Provide one canonical wrapper for cookie-session Tenant routes and reuse the same boundary for API v1 after API-key authorization. Avoid two independently maintained ALS implementations. Preserve each authentication mechanism as a separate credential verifier, but converge on one server-derived Tenant/Workspace context contract.

If adopting a route wrapper requires migrating many exports, do it in bounded slices and maintain a route coverage gate. Do not rely on a global mutable current Workspace, request headers, client-supplied Workspace ID or module-level variable.

### P0-2 — Fail-closed Store contract
Customer data access must not resolve to default when context is missing:
- missing/invalid Tenant context → explicit authorization failure (403 or the agreed 401/403 contract);
- Tenant resolver/control-plane unavailable → 503;
- stale/revoked/inactive membership or mapping → deny;
- no silent default Store, default search index or compatibility data fallback for tenant-owned routes.

Prefer explicit APIs such as a validated tenant Store accessor requiring a server-derived context, with runtime assertions at the boundary. Do not treat a string Workspace ID from the request as authority.

### P0-3 — API v1 convergence
`withV1` must authenticate the key, resolve its explicit Workspace/Tenant membership, then run the entire awaited handler in the canonical request boundary. Preserve role policy, rate limiting, key audit, status reporting and the explicit Workspace binding. Add positive and negative tests for all three v1 endpoints and verify physical placement in the Workspace A partition.

### P0-4 — Explicit system/default access model
Do not globally remove default because Workspace registry and public route mapping intentionally use system scope today. Separate:
- tenant business snapshot and customer Store APIs;
- global Workspace/Tenant registry and public-route mapping metadata;
- Platform Operator/system-only operations;
- migration/compatibility access.

Preferred target: move registry/public-route metadata into dedicated control-plane tables/repository with explicit least-privilege methods. If a transition keeps rows under `workspace_kv(default)`, access must go through narrowly named system-only functions and must never expose the default business snapshot to ordinary tenant handlers. No blanket `runWithoutWorkspace` around customer work.

### P0-5 — All indirect Store consumers and async workers
For each item in §5, classify:
- caller type and authentication/credential;
- Tenant/Workspace derivation source;
- whether the complete async operation is inside the scope;
- Store API / driver / search / secrets / blobs / export / backup usage;
- background continuation, timers, retries and event callbacks;
- expected behavior when context is absent or revoked.

Public webhook/payment/widget/rating routes require explicit resource-token validation plus approved mapping/active Tenant resolution before scoped Store access. Background jobs must establish a fresh explicit Workspace scope for every job; timers do not inherit ALS reliably. System-wide maintenance and backup flows need separately authorized system context.

### P0-6 — Tenant generation fencing (adjacent P0 blocker)
CORE comprehensive review found the request resolver `resolveTenantRequestContext()` does not compare membership `scope_generation_epoch` with Tenant `generation_epoch`, while lifecycle projection and first-Workspace provisioning do. Additional Workspace provisioning also lacks the same epoch predicate. This is separate from the default Store leakage root cause but is part of the Tenant request authorization invariant.

Define one authoritative predicate: Tenant active + membership active + approved Workspace mapping + current generation epoch + appropriate Tenant/Workspace role. Reuse it for authenticated request, API key, Workspace switch, provisioning and any tenant command path. Add stale/future epoch, revocation, activation/suspension race and concurrent mutation tests. Do not let this adjacent item silently expand into unrelated billing/TM/TAC work.

### P0-7 — Production HTTP + PostgreSQL acceptance and CI gate
The existing unit guard test is insufficient: route tests outside the real Next runtime can pass while production ALS propagation fails. The acceptance must start the built Next app with `next start` against a fresh disposable PostgreSQL instance and exercise actual HTTP requests.

## 8. Required acceptance matrix

Use synthetic users, Tenant IDs, Workspace IDs, API keys and marker records only. Use two independent sessions and two distinct approved Workspace mappings. Never use real customer data.

| Area | Tenant A / expected result | Tenant B / expected result |
|---|---|---|
| Own record GET | 200, own marker | 200, own marker |
| Foreign record GET | 403/404; no foreign body | 403/404; no foreign body |
| Foreign update | 403/404; B row unchanged | Symmetric denial |
| Foreign delete | 403/404; B row remains | Symmetric denial |
| Collection/list/export | A-only rows | B-only rows |
| Search / knowledge / attachments | A-only results and blobs | B-only results and blobs |
| Notifications / events / reports | A-only projection | B-only projection |
| API v1 key bound to A | GET/POST only A data | B data invisible; B key cannot use A |
| Workspace spoof/switch | Cannot select B by body/header/query/path | Symmetric denial |
| Missing ALS/Tenant context | No customer Store fallback; deny | Same |
| Resolver DB unavailable | 503; no compatibility fallback | Same |
| Revoked membership / stale epoch | Deny on next request | Same |
| Parallel A/B requests | No context crossing under overlap | No context crossing under overlap |
| Public resource token | Only mapped active Tenant/Workspace | Invalid/stale mapping denied |
| Platform Operator / system | Explicit system endpoints work; no implicit tenant data access | Same |
| SQL physical placement | A rows in A partition, never default business snapshot | B rows in B partition, never A/default |

Additional required checks:
1. Verify context identity at every stage from guard to handler and nested async service calls.
2. Run overlapping A/B requests with barriers/delays to expose context bleed.
3. Include all three v1 endpoints and test missing, disabled, wrong-Workspace and revoked API keys.
4. Inspect PostgreSQL directly after each scenario: Workspace A/B rows, legacy `workspace_kv`, blobs/search rows and control-plane metadata.
5. Confirm no Tenant-owned marker exists in `workspace_kv(default, 'aiws-db-v2')`.
6. Assert no default fallback when ALS context is absent, even when default data already exists.
7. Keep system registry/public-route metadata tests separate from customer business-data tests.
8. Execute the complete route inventory gate and fail CI if a new tenant-data route/consumer has no declared boundary classification.

**Environment safety:** only a local disposable `aiws_audit` DB may be considered after separate owner approval, explicit disposable identity confirmation and both fixture gates. Do not run destructive fixtures, SQL, migrations or tests in this task. No shared, CI, staging or production DB.

## 9. Legacy default data migration — separate approval

Do not automatically assign existing default snapshot rows to the first Tenant, current user, or first Workspace. Historical records may belong to a prior single-company installation or be ambiguous.

Required future migration design:
1. inventory default snapshot keys, blobs, search docs, preferences, secrets and route mappings;
2. classify system metadata separately from customer business records;
3. establish owner-approved record-to-Tenant/Workspace mapping with provenance;
4. quarantine ambiguous/unmapped data; never guess ownership;
5. take a verified backup and record checksums/counts;
6. prepare an idempotent dry-run report and reconciliation totals;
7. migrate only approved mappings in a separate controlled migration;
8. verify row/blob/search counts, hashes, foreign keys and cross-tenant negatives;
9. maintain rollback/restore path and post-migration audit.

No SQL/DDL, data copy, cleanup or migration is authorized by this handoff.

## 10. Suggested bounded implementation packages

| Package | Scope | Deliverable / exit gate |
|---|---|---|
| P0-TI-00 | Reproduction + AST inventory + runtime context tracing | Exact route/service/worker manifest; proven module identity and request boundary |
| P0-TI-01 | Canonical awaited Tenant request wrapper | Authenticated routes execute fully inside `.run()`; route inventory gate |
| P0-TI-02 | Fail-closed Store selection | Missing context cannot select customer default Store/search |
| P0-TI-03 | API v1 shared boundary | All v1 handlers scoped to explicit key-bound Workspace |
| P0-TI-04 | System/default separation | Explicit system APIs; registry metadata isolated from legacy customer snapshot |
| P0-TI-05 | Async/public consumers | Public token routes and workers establish verified scope per operation |
| P0-TI-06 | Epoch fencing | Single authoritative predicate across request/switch/provisioning |
| P0-TI-07 | HTTP + PostgreSQL acceptance / CI | Full Tenant A/B matrix passes on exact SHA in production Next runtime |
| P0-TI-08 | Legacy default data migration plan | Owner-approved mapping/quarantine/rollback plan; execution is a separate task |

No package is approved for implementation. Each requires a separate owner-approved task scope and branch, exact base SHA, test safety approval where relevant, and explicit acceptance.

## 11. Risks and open decisions

| Risk | Severity | Required control |
|---|---|---|
| Cross-Tenant CRUD and common default data pool | CRITICAL | P0-TI-01..07; no customer admission |
| ALS module duplication in production bundle (CORE-001 external note) | HIGH / unverified here | Confirm module identity in production output; one canonical module instance |
| Node.js 24 compatibility/runtime drift (CORE-002 external note) | HIGH / unverified here | Confirm deployed Node version and supported range; pin policy separately |
| Unbounded route/worker consumer surface | HIGH | AST manifest + route inventory CI |
| Blanket default ban breaks system registry/public routes | HIGH | Separate system control plane from tenant data |
| Legacy default data misattribution | CRITICAL | Quarantine ambiguous records; owner-approved mapping only |
| Epoch fencing gap | HIGH | One predicate and race/revocation tests |
| Auth/session state remains file-backed | HIGH for multi-instance | Separate shared-session authority decision; not part of this leakage patch alone |
| Store process-local mirrors/write-behind | HIGH for multi-instance durability | Keep P0-E Storage blocker separate; do not claim tenant fix solves storage durability |

Open owner decisions:
- approve or reject a separate implementation task for P0-TI-00..07;
- approve exact disposable DB identity and fixture execution, if test execution is requested;
- define whether legacy default business data is retained, quarantined or migrated after ownership mapping;
- approve any separate schema/control-plane changes and their migration/rollback plan.

## 12. Work log — NOT RUN / NOT CHANGED

- Read current Coordination gate and relevant CORE reports: DONE.
- Verified live main / Coordination / preparation branch: DONE.
- Read current main Store/context/auth/API-key/Tenant resolver/v1 source files: DONE.
- Static Store consumer and guard searches: DONE; AST-complete manifest: NOT RUN.
- Read audit run-003 report and evidence from audit branch / PR #136: DONE.
- Production Next runtime reproduction by this agent: NOT RUN (existing run-003 evidence reviewed).
- Tests / typecheck / build / CI: NOT RUN.
- Product code, tests, workflows, configs, SQL/DDL, database, infrastructure: NOT CHANGED.
- main: NOT CHANGED.
- preparation task branch: NOT CHANGED.
- New task branch: NOT CREATED.
- PR #136: NOT CHANGED; remains OPEN / NOT MERGED.

## 13. Next step

Coordinator reviews this handoff and reconciles it with current blockers/roadmap. Then the owner explicitly approves a separate implementation task (including branch creation and, separately, any disposable PostgreSQL fixture execution). Until then AUDIT-008/009 remain open blockers and SaaS customer data admission remains NO-GO.
