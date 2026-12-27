# CORE handoff — P0 Tenant Isolation / AUDIT-008 + AUDIT-009

**Task ID:** CORE-P0-TENANT-ISOLATION-PREPARATION-001  
**Статус:** PREPARATION COMPLETE — READY FOR COORDINATOR / OWNER REVIEW; implementation NOT AUTHORIZED  
**Роль:** CORE — Architecture, Security, Database, Storage, API and System Changes  
**Дата:** 2026-12-27  
**Репозиторий:** `avsuglobov/Var3-Qwen`

## 1. Стартовый baseline и scope

| Ref | Проверенный HEAD |
|---|---|
| `main` | `a31262264c97db5b0fa04ea3b80563a5a239b660` |
| `Coordination` | `de349bef7c10c19617f663ab54c87c7914f3f9d4` |
| `core/P0-tenant-isolation-preparation` | `a31262264c97db5b0fa04ea3b80563a5a239b660` |
| PR #136 | head `8127d799c07514acc0fac86b9ddf433fc116a1ef`, base main `a31262264c97db5b0fa04ea3b80563a5a239b660`, OPEN / NOT MERGED |

Назначенная task branch уже существует и указывает на проверенный main SHA. В рамках этой подготовки ветка не изменялась. Код, тесты, workflow, конфигурация, SQL/DDL, миграции, БД, main и PR #136 не изменялись. Тесты и CI не запускались.

### 1.1 Mandatory gate

С live Coordination HEAD прочитаны обязательный gate и документы: `AGENT_MANDATORY_GATE.md`, `MASTER_DEVELOPMENT_ROADMAP.md`, `PROJECT_NEXT_STEPS.md`, `BRANCH_SYNC_MATRIX.md`, `README.md`, `WORKSTREAMS.md`, `HANDOFF_REGISTER.md`, `DECISIONS.md`, `BLOCKERS.md`, `INTEGRATION_STATUS.md`, `INTEGRATION_CONTRACTS.md`, `BASELINE.md`, `MIGRATION_REGISTER.md`, а также релевантные audit reports/evidence из PR #136. В отличие от предыдущего среза, перечисленные Coordination-документы теперь доступны на live HEAD.

Применимые правила:
- `main` — единственная база продуктового кода; `Coordination` — источник задач/решений/handoffs.
- CORE/UI — роли, не постоянные ветки; task branch — короткоживущая и от проверенного main.
- Не менять общие Coordination реестры; передавать отдельным handoff-файлом.
- Не выполнять merge/rebase/cherry-pick, production/shared DDL, миграции, route admission или deployment без отдельного разрешения.
- Отчёт run-003 и старые CI PASS не переносятся автоматически на другие SHA.

## 2. Executive finding

**AUDIT-008 Critical и AUDIT-009 High остаются CONFIRMED на main @ a31262264c97db5b0fa04ea3b80563a5a239b660. SaaS launch — NO-GO.**

Run-003 (production build + Next.js `next start` + PostgreSQL 16.4 в изолированной audit-среде) повторил полную 12-сценарную матрицу. Tenant A получил HTTP 200 на чтение приватной записи B, HTTP 200 на изменение чужой записи и HTTP 204 на удаление чужой записи. Списки и notifications A/B оказались одинаковыми. SQL-инспекция поместила маркеры обоих Tenant, секрет B, v1-запись и цель удаления в единственную строку `workspace_kv(default, 'aiws-db-v2')`. API v1 key, привязанный к wsA, создал запись в том же default pool.

Важная точность: поиск в одном из сценариев не вернул чужой маркер; это не компенсирует утечку через GET/list/notifications и CRUD. Отдельно проверенная защита от hostile Workspace switch и отсутствие контекста у системного оператора возвращали 403. Следовательно, нельзя сводить проблему к «все guards отсутствуют»: дефект находится на границе между авторизацией запроса, ALS-контекстом и выбором storage namespace.

## 3. Evidence и источники

Основное доказательство:
- PR #136: https://github.com/avsuglobov/Var3-Qwen/pull/136
- Audit master report: https://github.com/avsuglobov/Var3-Qwen/blob/audit/full-project-main-audit-2026-12-26/docs/audits/AUDIT_MASTER_REPORT.md
- Defect register: https://github.com/avsuglobov/Var3-Qwen/blob/audit/full-project-main-audit-2026-12-26/docs/audits/DEFECT_REGISTER.md
- Run-003 report: https://github.com/avsuglobov/Var3-Qwen/blob/audit/full-project-main-audit-2026-12-26/docs/audits/runs/2026-12-27-run-003/RUN_REPORT.md
- Defect re-verification: https://github.com/avsuglobov/Var3-Qwen/blob/audit/full-project-main-audit-2026-12-26/docs/audits/runs/2026-12-27-run-003/defect-reverification.md
- HTTP matrix output: https://github.com/avsuglobov/Var3-Qwen/blob/audit/full-project-main-audit-2026-12-26/docs/audits/runs/2026-12-27-run-003/evidence/probe-isolation-matrix.out
- Repro script: https://github.com/avsuglobov/Var3-Qwen/blob/audit/full-project-main-audit-2026-12-26/docs/audits/runs/2026-12-27-run-003/evidence/probes/probe-isolation-matrix.mjs

Run-003 protocol excerpts: `S5_A_reads_B_lead_status=200` with private note visible; `S6_A_overwrites_B_lead_status=200`; `S7_A_deletes_B_lead_status=204`; `S8_lists_identical_for_A_and_B=true`; `S8_notifications_identical=true`; `S9_v1_create_lead_status=201`; `S10_workspace_kv_rows=["default | aiws-db-v2 | 2298"]`; all four SQL marker checks point to `default | aiws-db-v2`.

PR #136 is OPEN and NOT MERGED. Its audit branch head is `8127d799c07514acc0fac86b9ddf433fc116a1ef`; do not treat it as current product code.

## 4. Current code map on main

The following files were fetched from exact main SHA. Line references below are from that snapshot and must be refreshed before implementation.

| File | Observed responsibility / issue to resolve |
|---|---|
| `web/lib/server/auth.ts` | `guardApi` validates session, rejects missing active workspace, resolves durable Tenant context, then calls `enterWorkspaceContext` and updates ALS role/tenant fields. It is also the location of separate privileged/system guards that intentionally establish `DEFAULT_WORKSPACE_ID`. |
| `web/lib/server/api-keys.ts` | `guardV1` validates explicit API-key Workspace binding and durable Tenant membership, then calls `enterWorkspaceContext`; v1 wrapper invokes the route handler afterward. This path is implicated by AUDIT-009. |
| `web/lib/server/workspaces/context.ts` | Defines `AsyncLocalStorage`, `runWithWorkspace`, `enterWorkspaceContext`, `runWithoutWorkspace`, and `DEFAULT_WORKSPACE_ID = "default"`. `currentWorkspaceId()` returns null outside ALS. |
| `web/lib/server/tenant-context.ts` | Durable Tenant/Workspace membership resolver; explicitly rejects `default` as a user Tenant Workspace. |
| `web/lib/server/tenant-context-store.ts` | Runtime Tenant resolver uses the PostgreSQL control-plane store and fails when that durable adapter is unavailable. |
| `web/lib/server/store.ts` | User-facing store selection currently uses `currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID` in store/search selection. This is the dangerous implicit fallback: absent ALS can route ordinary data operations to shared default storage. |
| `web/lib/server/workspaces/index.ts` | Global Workspace registry deliberately uses `runWithoutWorkspace` for registry operations. Must be kept distinct from tenant-owned data access; blanket removal of all default/system access would break privileged control-plane functions. |
| `web/app/api/v1/leads/route.ts` | v1 leads GET/POST use `getServerStore()`; isolation depends entirely on correct v1 context around the full async handler. |

The initial implementation hypothesis is a context lifetime/propagation defect: guards call `enterWorkspaceContext`, but route handlers execute in separate wrapper/Next.js async call boundaries. This must be proven with focused tracing/tests before selecting the exact code change. Do not assume that merely changing `enterWith` to `runWith` is sufficient without wrapping the entire awaited handler. Every asynchronous callback/worker must also establish explicit scope.

## 5. Proposed remediation architecture

### P0.1 — One explicit request boundary

Introduce or consolidate a single server-side wrapper that:
1. authenticates the principal;
2. resolves Tenant membership, Workspace mapping, lifecycle status and role from durable server-side sources;
3. validates API-key binding for v1 separately but produces the same canonical context;
4. creates an immutable request context containing userId, tenantId, workspaceId, tenantRole, workspaceRole and any required generation/version fields;
5. executes the complete route handler, including all awaited work, inside `runWithWorkspace(workspaceId, context, () => handler(request))`;
6. returns 401/403 for absent/invalid authority and 503 for unavailable authoritative authorization dependencies; never falls back to default;
7. ensures request completion cannot leak context into another concurrent request.

Do not trust client-supplied Tenant/Workspace IDs as authority. A requested Workspace may be a selector only; it must be resolved and authorized against durable mappings. Platform Operator/system operations must use separate explicit privileged context APIs, not a user Tenant fallback.

### P0.2 — Fail-closed data access

Change the user-data store contract so that missing ALS context is an explicit error for tenant-owned data operations. Do not silently substitute `default`. Add separate explicit APIs for:
- tenant-owned Workspace data;
- global/system registry/control-plane data;
- privileged backup/maintenance/system operations.

Audit all direct `getServerStore()`, `currentWorkspaceId()`, `DEFAULT_WORKSPACE_ID`, `enterWorkspaceContext`, `runWithoutWorkspace` and storage-driver consumers. Classify each consumer as tenant data, public-resource resolution, system registry, operator-only, background worker, migration/maintenance or test/demo. Require explicit context or explicit privileged scope for each.

### P0.3 — Route and API v1 coverage

Build a generated/reviewable route inventory for every route using `guardApi`, `guardTenantApi`, `guardV1`, v1 wrappers, direct `getServerStore()`, storage/search/notifications, exports, webhooks, and async jobs. Ensure the wrapper encloses the complete handler. Verify every mutation and read path, not only leads. API v1 must resolve and bind the key's Workspace and Tenant before entering the same request boundary.

### P0.4 — Data layout and migration plan (design only in this task)

Target physical partitioning must be explicit and consistent for every store family. PostgreSQL SQL must prove tenant-owned rows use the authorized Workspace/Tenant partition rather than `default`. Existing default data must not be assigned to an owner by inference. Prepare a separate migration proposal:
- inventory and backup/snapshot;
- owner-approved mapping from each legacy record/group to Tenant + Workspace;
- deterministic mapping validation and orphan/ambiguous classification;
- move only records with proven ownership;
- quarantine ambiguous/unmapped records;
- pre/post counts, checksums and referential-integrity reconciliation;
- rollback/recovery plan and retention of original snapshot.

No migration/DDL/production or shared database action is included in this preparation.

## 6. Implementation work packages (future; require separate owner approval)

| Package | Scope | Deliverable |
|---|---|---|
| P0-TI-01 | Context model + async handler boundary | Canonical context API and wrappers for session routes |
| P0-TI-02 | Store fail-closed + explicit system scope | No implicit default for tenant-owned data; explicit privileged interfaces |
| P0-TI-03 | Route inventory + complete coverage | All CRUD/list/search/notifications/export/webhook/async consumers classified and guarded |
| P0-TI-04 | API v1 isolation | Key-bound Tenant/Workspace context for all v1 endpoints |
| P0-TI-05 | Legacy default data migration design | Owner mapping matrix, quarantine rules, rollback and reconciliation (execution separate approval) |
| P0-TI-06 | Runtime acceptance + CI gate | Production Next.js HTTP + disposable PostgreSQL A/B matrix, mandatory CI job |

Do not split out a quick one-endpoint patch as closure of P0. P0 is complete only when all tenant-owned data consumers share the same fail-closed boundary and physical partitioning is demonstrated.

## 7. Required acceptance matrix

Run only in an explicitly approved local disposable PostgreSQL database with synthetic Tenant A/B identities and records. No shared/remote/CI/staging/production DB. Existing fixture policy requires both `AIWS_TEST_FIXTURE_OWNER_APPROVED=1` and `AIWS_TEST_FIXTURE_ENABLED=1`, and exact disposable database `aiws_audit`; confirm current owner approval and environment before any run.

| Scenario | Expected result |
|---|---|
| A creates/reads/updates/deletes own records | Allowed; changes visible only to A |
| B creates/reads/updates/deletes own records | Allowed; changes visible only to B |
| A GET by B record ID | 403/404, no body/metadata leak |
| A UPDATE/DELETE B record | 403/404; B record unchanged/present |
| A/B list, pagination, aggregate, export | Disjoint; no cross-tenant IDs/counts/metadata |
| A/B search | Disjoint, including snippets, facets and counts |
| A/B notifications/events/tasks/agents | Disjoint |
| v1 key bound to wsA reads/writes | Only wsA records; never default or wsB |
| v1 key absent/invalid/revoked/mismatched Workspace | Fail closed; no data operation |
| Client spoofs tenantId/workspaceId in body/query/header | Ignored as authority or rejected; server context remains authoritative |
| Missing ALS context on tenant-owned Store call | Explicit fail-closed error; never reads/writes default |
| Missing/ambiguous Tenant mapping or suspended Tenant | 403/503 per contract; no fallback |
| Concurrent parallel requests A and B | No context bleed across requests |
| Explicit system/operator registry operation | Works only through separately authorized privileged scope |
| SQL physical partition inspection | A/B markers in distinct approved Workspace partitions; no tenant records in shared default bucket |

**Runtime requirement:** tests must boot the production Next.js build and issue real HTTP requests to a running `next start` process with PostgreSQL. Unit tests alone, mocked route calls, file-driver-only checks or function-level ALS tests do not satisfy acceptance.

## 8. Risks and open design questions

1. **Context propagation:** exact Next.js route wrapper and async boundaries need proof; changing only the guard may not cover handler promises or nested async jobs.
2. **System default compatibility:** `default` is still used by intentional global registry/system paths. A blanket ban can break operator flows; explicit privilege model is required.
3. **Hidden consumers:** direct store access outside the known route inventory may bypass wrappers (jobs, notifications, search, exports, public endpoints).
4. **Existing data ownership:** records currently co-located under default may not have reliable owner metadata. Automatic reassignment risks cross-customer disclosure or data loss.
5. **API v1 key lifecycle:** binding, revocation, key rotation and Tenant/Workspace mapping must remain consistent under concurrent requests.
6. **Search/notification side channels:** empty search results in one probe are not proof of isolation; lists and notifications already leaked.
7. **Availability vs security:** when PostgreSQL Tenant authority is unavailable, tenant data routes must fail closed (503), not fall back to local/default storage.
8. **System/operator access:** distinguish Platform Operator from Tenant Admin; audit privileged operations separately.
9. **Generation/lifecycle consistency:** ensure suspend/close/revocation and generation/version changes take effect on the next request and cannot be bypassed by stale context.
10. **CI environment:** a mandatory real PostgreSQL HTTP gate needs isolated service credentials, deterministic cleanup and synthetic identities; never weaken current checks to make it pass.

Open owner decisions before implementation: confirm the P0 implementation stage and its exact task boundary; confirm the local disposable PostgreSQL fixture environment/approval; decide policy for legacy records without provable ownership (recommended quarantine, not auto-assignment); confirm expected public API error semantics for missing/ambiguous/suspended context if not already contractually fixed.

## 9. Acceptance criteria for P0 closure

- Every tenant-owned HTTP route and asynchronous consumer has an explicit, server-derived Tenant + Workspace context boundary.
- The complete awaited route handler executes inside that context.
- Missing/invalid context cannot select `default` for tenant-owned data.
- API v1 keys are bound to an authorized Workspace and use the same isolation contract.
- System/operator registry access is explicit and separately authorized.
- All CRUD/list/search/notification/export/event/task/agent paths pass A/B positive and negative HTTP tests.
- Cross-tenant read/update/delete/list/search/notifications/v1/spoof/no-context/concurrency scenarios fail safely.
- SQL evidence demonstrates physical data partitioning for both tenants.
- CI runs the mandatory real HTTP + PostgreSQL suite on the exact candidate SHA.
- Legacy default-data migration has a separate owner-approved mapping, quarantine, backup, reconciliation and rollback plan.
- No unresolved Critical/High isolation finding remains; coordinator and owner review the evidence before marking accepted.

## 10. Actions performed and not performed

**Completed:** live SHA verification; mandatory Coordination document review; current main code-map inspection; PR #136 metadata and changed-file inventory; run-003 report, defect re-verification and runtime evidence review; this technical decomposition and acceptance plan.

**NOT RUN:** unit/integration/E2E tests; production Next.js runtime; PostgreSQL fixture; SQL inspection by this agent; CI; security scanning; route-wide exhaustive inventory. Run-003 evidence is cited as independent audit evidence, not claimed as a test run by CORE.

**NOT CHANGED:** product code, tests, CI/workflows, configuration, SQL/DDL, migrations, databases, main, task branch, PR #136, shared Coordination registries.

## 11. Next step / decision gate

Coordinator should review this handoff against the latest DESIGN handoff and current API/UI consumer contracts. Owner approval is required before any implementation or test execution. Once approved, create/activate one short-lived implementation task from the then-current verified main SHA; re-read the mandatory gate, refresh all source line references and route inventory, and confirm disposable PostgreSQL safety gates. No merge, data migration, production/staging DDL, route admission or deployment is included.
