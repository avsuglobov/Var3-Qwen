# CORE P0 package decomposition — result

**Дата:** 2026-12-26  
**Роль:** CORE — Architecture, Security, DB and System Changes  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Тип:** read-only architecture/package decomposition; документационный результат  
**Вердикт:** P0-кандидаты определены, но ни один пакет пока не объявляется готовым к переносу.

## 1. Executive summary

Пять P0-пакетов — правильная минимальная основа для дальнейшей декомпозиции. Однако переносить их одним блоком нельзя: у них разные источники истины, владельцы, границы безопасности и уровни зрелости.

| P0 package | Текущий статус | Предварительное решение | Transfer gate |
|---|---|---|---|
| P0-A Auth / Session | Реализовано частично; auth/session state хранится в локальном secrets-файле | **REWORK** | Единая identity/session authority и доказанная межпроцессная revocation |
| P0-B Tenant / Workspace | Lifecycle API и PostgreSQL control-plane реализованы; найдено расхождение generation fencing | **REWORK** | Единый epoch invariant во всех request/mutation paths |
| P0-C Authorization | Есть route guards и отдельный Platform Operator grant; route inventory test существует | **REWORK** | Полная route-to-principal/scope/permission матрица + runtime negative tests |
| P0-D Shared API Contracts | Public error catalog/types/adapter реализованы и проходят CORE CI | **KEEP + CONTRACT-FIRST** | Совместная фиксация DTO/error/status semantics и единого владельца |
| P0-E Storage | PostgreSQL, migrations, blobs, search и write-behind реализованы; multi-instance runtime не доказан | **REWORK** | Выбор deployment topology и доказательство межпроцессной согласованности |

**Ключевые архитектурные выводы:**

1. Auth/session — не PostgreSQL-backed shared identity service: `web/lib/server/auth.ts` использует `.data/secrets.json` через `web/lib/server/secrets.ts`. При нескольких экземплярах приложения общая видимость сессий и немедленный отзыв не доказаны.
2. Tenant lifecycle projection проверяет `scope_generation_epoch = generation_epoch`, но основной request resolver `resolveTenantRequestContext()`, используемый `guardTenantApi`, этого сравнения не делает. Это подтверждённое расхождение кода; exploitability отдельно не установлена.
3. Platform Operator, Tenant role и Workspace role — разные уровни полномочий. Их нельзя сводить к одному enum или клиентскому role label.
4. PostgreSQL migration advisory lock синхронизирует миграции между процессами, но не делает process-local write-behind mirror согласованным между несколькими работающими экземплярами приложения.
5. AI provider usage capture не равен списанию AI credits. AI accounting не является зависимостью, которую нужно внедрить до P0; это последующий потребитель P0.
6. TM/TAC не следует объявлять общей обязательной зависимостью каждого P0 route. Подключение — только route-specific после отдельного admission и внешних approvals.

## 2. Проверенные refs и доказательства

### 2.1. Точные HEAD

Проверено через Git refs на 2026-12-26:

| Ref | Точный HEAD | Роль |
|---|---|---|
| `main` | `2f3c312d6f779d6f13e76c212ec8cbb24e721d2f` | Текущая проверенная база сравнения |
| `saas/w4-product-foundation` (CORE) | `d9167b182e7834b15c46ec067194581534ce6164` | Источник P0-пакетов |
| `UI-frontend` | `a424e2173cd90da873e426a7138dd3c6534d2456` | UI consumer / shared-file review |
| `Coordination` | `4795722017f3085f9e5d84c77263462a0a925b45` | Текущие координационные решения и blockers |

CORE HEAD `d9167b18...` на один commit позже ранее проверенного code snapshot `acaf7d48f2aa0849d36476b96190964a3bf1edc4`. Compare показал, что единственное изменение между ними — добавление документа независимого CORE inventory review; продуктовый код, тесты, workflow, SQL и миграции не менялись. Поэтому для P0-кода используется точный текущий source HEAD `d9167b18...`, а code baseline указан как `acaf7d48...`.

### 2.2. Divergence

| Сравнение | Ahead | Behind | Merge base | Файлов в compare |
|---|---:|---:|---|---:|
| CORE → main | 914 | 309 | `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51` | 206 |
| UI → main | 186 | 20 | `5adcc7090e6a0f963cb397783fe535b463f42b52` | 75 |

Обе рабочие ветки diverged относительно main. Эти счётчики не являются мерой готовности и не разрешают merge/rebase. CORE P0 transfer должен идти как набор проверяемых пакетов, а не переносом всей ветки.

### 2.3. CI evidence на точном CORE SHA

Все перечисленные ниже Actions runs имеют `head_sha = d9167b182e7834b15c46ec067194581534ce6164`.

| Проверка | Run | Результат и границы |
|---|---|---|
| CORE CI: typecheck, lint, полный Vitest, color check, AI eval dry-run, production build; security E2E R4/R4b/R5 | [51943971561](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943971561) | **PASS**; jobs качества, PostgreSQL suite, security E2E и outbox/projection PG16/17 успешны |
| W-0.1 migrations + PG integration | [51943971576](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943971576) | **PASS** на PostgreSQL 16 и 17 |
| W-4 TC/TX PostgreSQL acceptance | [51943971560](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943971560) | **PASS** на PostgreSQL 16 и 17; SQL применялся к ephemeral cluster, включая Tenant lifecycle, TAC/TX/RLS suites |
| W-4 TC/TX push acceptance | [51943963388](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943963388) | **PASS** на точном том же CORE SHA |
| UI-аудит companion | [51943971694](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943971694) | **SKIPPED**, не PASS |

CI подтверждает выполнение конкретных тестовых jobs на указанном SHA. Он не подтверждает production admission, реальную multi-instance storage consistency, совместную UI acceptance или owner acceptance P0-пакетов. UI audit workflow не запускался как успешное доказательство; его job skipped.

### 2.4. Проверенные coordination rules

На Coordination HEAD `47957220...` прочитаны README, WORKSTREAMS, INTEGRATION_CONTRACTS, HANDOFF_REGISTER, DECISIONS, BLOCKERS, INTEGRATION_STATUS, BASELINE и HANDOFF_TEMPLATE.

Применены действующие правила:
- CORE меняет только `saas/w4-product-foundation`;
- UI и Coordination не изменяются CORE;
- общий Coordination register не редактируется агентом;
- shared contracts согласуются до изменения;
- PR #127 и рабочие ветки не объединяются без отдельного решения владельца;
- совместимость с CORE SHA не означает production readiness.

## 3. P0-A — Auth / Session

### Назначение

Аутентификация аккаунта, создание и проверка пользовательской сессии, logout/revocation, 2FA и передача подтверждённой identity в последующие Tenant/Workspace и authorization guards.

### Текущий статус

**REWORK / P0 / не готов к независимому переносу как законченный SaaS identity package.**

В CORE есть рабочая legacy auth/session реализация с паролями, сессионными токенами, cookie, lockout, TOTP и backup codes. Однако текущая authority для auth users/sessions — файл `.data/secrets.json`, а не общий PostgreSQL identity/session store. Это существенно для shared SaaS deployment.

### Источник и точные файлы

**Источник:** `saas/w4-product-foundation@d9167b182e7834b15c46ec067194581534ce6164`.

Основной runtime:
- `web/lib/server/auth.ts` — `Role`, password verification, session creation/lookup/revocation, `guardSessionApi`, `guardApi`, `guardTenantApi`, Platform Operator guards, cookie helpers.
- `web/lib/server/secrets.ts` — чтение/запись auth block и credentials; auth block общий, tenant integration secrets разделены по Workspace.
- `web/lib/server/crypto.ts` — master-key policy и шифрование secrets files.
- `web/lib/server/totp.ts` — TOTP.
- `web/lib/integrations/types.ts` — `AuthBlock`, `AuthSession`, `UserAccount` и связанные типы.
- `web/lib/server/audit-log.ts` — события входа/выхода и security audit.
- `web/lib/server/workspaces/context.ts` — request ALS context, используемый auth guards и store.

HTTP entry points:
- `web/app/api/auth/bootstrap/route.ts`
- `web/app/api/auth/login/route.ts`
- `web/app/api/auth/logout/route.ts`
- `web/app/api/auth/profile/route.ts`
- `web/app/api/auth/sessions/route.ts`
- `web/app/api/auth/status/route.ts`
- `web/app/api/auth/totp/route.ts`
- `web/app/api/auth/users/route.ts`
- `web/app/api/auth/users/[id]/route.ts`

### Что необходимо переносить

1. Сохранить подтверждённые password/TOTP/backup-code semantics и security audit.
2. Выделить auth identity/session persistence из общего secrets-file механизма.
3. Определить единый источник user identity и session validity, доступный всем app instances.
4. Обеспечить централизованный logout/revocation и корректное истечение сессии между экземплярами.
5. Сохранить fail-closed поведение при отсутствии auth configuration в production.
6. Сохранить разделение account identity, Tenant membership, Workspace role и Platform Operator grant.
7. Явно описать migration/compatibility path для существующих `.data/secrets.json` пользователей и сессий; не выполнять миграцию в рамках этого пакета без отдельного плана.

### Зависимости

- **PostgreSQL/storage:** требуется для будущей общей session authority, если целевая архитектура multi-instance. Текущий auth block находится в filesystem secrets store.
- **Secrets/crypto:** master key, encryption envelope, rotation и доступность ключа.
- **Tenant/Workspace:** auth выдаёт principal; Tenant membership и Workspace mapping проверяются отдельно.
- **Authorization:** session validity — необходимое, но недостаточное условие доступа к Tenant data.
- **API contracts:** 401/403/503 envelopes и cookie/session response semantics.
- **Middleware/request context:** текущая реализация не использует единый Next middleware как универсальную точку авторизации; guards вызываются из route handlers и устанавливают AsyncLocalStorage context.

### Потребители

Tenant lifecycle routes, Workspace routes, Platform Operator routes, все Tenant-protected API routes и client REST consumers.

### Общие файлы для UI согласования

- `web/lib/api/types.ts` — коды 401/403/503 и auth-related DTO.
- `web/lib/api/error-catalog.ts` — transport mapping.
- Cookie/session UX и 401 handling — UI consumer; session validation/revocation — только CORE.

### Тесты

- `web/tests/auth.test.ts`
- `web/tests/security.test.ts`
- `web/tests/security-r4a.test.ts`
- `web/tests/backup-codes.test.ts`
- `web/tests/security-fail-closed.test.ts`
- `web/tests/platform-operator-grants.test.ts`

CI evidence: [CORE CI run 51943971561](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943971561), включая security E2E steps R4, R4b и R5 на точном CORE SHA.

### Пока не проверено

- Единая session visibility/revocation между двумя и более одновременно работающими app instances.
- Поведение при filesystem mount loss, stale file cache/replica и конкурентных записях auth block.
- Миграция auth users/session state из secrets file в общий identity/session store.
- Полная end-to-end проверка session expiry/revocation во всех SaaS routes на authenticated UI.
- Политика CSRF/origin validation для всех state-changing cookie-authenticated routes в целевой production topology.
- Внешний IdP/SSO lifecycle и mapping внешней identity к внутреннему user ID.

### Критерии готовности

- Один утверждённый principal/user identity source.
- Shared session persistence или документированная topology, гарантирующая согласованность.
- Revocation/expiry проверяются на каждом экземпляре.
- Cookie flags, proxy trust, CSRF/origin policy и secret rotation документированы и протестированы.
- Негативные тесты: no session, expired, revoked, deleted user, cross-user, stale cookie, production auth misconfiguration.
- Отдельные тесты показывают, что Tenant role и Platform Operator grant не наследуются из global account role.
- Migration/rollback plan для legacy auth file одобрен владельцем.
- UI проверил login/logout/expired-session UX на том же CORE SHA.

### Блокирующие риски и очередность

**BLOCKER:** файловая auth/session authority не доказывает общую согласованность для нескольких app instances.  
**HIGH:** legacy account roles и Tenant/Workspace roles легко смешать при переносе.  
**Рекомендуемая очередность:** после выбора storage/deployment topology; до любых Tenant-protected business API и UI authenticated acceptance.

## 4. P0-B — Tenant / Workspace

### Назначение

Tenant registration/activation, Workspace mapping и provisioning, memberships, active request context, Workspace discovery/switching и lifecycle projection.

### Текущий статус

**REWORK / P0 / функциональность реализована, но generation fencing не является единым для всех request paths.**

### Источник и точные файлы

**Источник:** `saas/w4-product-foundation@d9167b182e7834b15c46ec067194581534ce6164`.

Services/context:
- `web/lib/server/tenant-registration.ts`
- `web/lib/server/tenant-activation.ts`
- `web/lib/server/tenant-first-workspace.ts`
- `web/lib/server/tenant-control-plane.ts`
- `web/lib/server/tenant-context.ts`
- `web/lib/server/tenant-context-store.ts`
- `web/lib/server/workspaces/context.ts`

Routes:
- `web/app/api/tenants/register/route.ts`
- `web/app/api/tenants/first-workspace/route.ts`
- `web/app/api/platform/tenants/pending/route.ts`
- `web/app/api/platform/tenants/[tenantId]/activate/route.ts`
- `web/app/api/workspaces/route.ts`
- `web/app/api/workspaces/switch/route.ts`

DB/schema:
- `web/lib/server/storage/pg-migrations.ts` — `saas_tenants`, `saas_tenant_workspaces`, `saas_tenant_memberships`, `saas_platform_operator_grants`, `saas_control_plane_audit`, Workspace tables and indexes.
- `web/lib/server/storage/postgres.ts` — PostgreSQL control-plane query/transaction adapter.

### Что необходимо переносить

1. Registration, activation and first Workspace provisioning as separate idempotent lifecycle operations.
2. Server-derived Tenant and Workspace identity; never trust request-body Tenant ID, Workspace ID or role as authority.
3. Approved mapping and active Tenant/member checks.
4. Cursor-paginated pending Tenant projection with strict Platform Operator read boundary.
5. Atomic lifecycle mutation + audit transaction.
6. Explicit generation fencing on every authorization and mutation path.
7. Legacy/default Workspace compatibility only as a separately documented mode, never as an implicit SaaS Tenant fallback.

### Generation epoch — точное расхождение

Schema:
- `saas_tenants.generation_epoch BIGINT`;
- `saas_tenant_memberships.scope_generation_epoch BIGINT`.

Registration creates Tenant epoch 1 and initial Tenant Admin membership with matching scope epoch. Activation locks the Tenant and memberships, increments Tenant epoch, updates all membership scope epochs in the same transaction, and writes audit.

Lifecycle projection in `web/lib/server/tenant-context-store.ts` explicitly checks:
`String(scope_generation_epoch) === String(generation_epoch)`.

But `resolveTenantRequestContext()` in `web/lib/server/tenant-context.ts` joins active Tenant and active membership, approved Workspace mapping and Workspace membership without comparing the two epoch columns. `guardTenantApi` aliases `guardApi`, which calls `resolveRuntimeTenantRequestContext()`, which delegates to that resolver. Therefore the main request authorization path does not currently enforce the same epoch invariant as lifecycle projection.

Additional mutation path: `provisionTenantWorkspace()` in `tenant-control-plane.ts` rechecks active Tenant Admin under row lock, but its membership query also does not include `scope_generation_epoch = generation_epoch`. By contrast, `provisionFirstTenantWorkspace()` in `tenant-first-workspace.ts` does include that predicate.

**Classification:** confirmed code-level invariant inconsistency; not a claim that a specific exploit has been reproduced.  
**Required gate:** route call graph + stale epoch negative tests + activation/revocation race tests + one authoritative resolver/invariant.

### Зависимости

- Auth/session principal and stable user ID.
- PostgreSQL schema and transactional control-plane store.
- Workspace membership and request ALS context.
- Authorization package, including separate Platform Operator grant.
- Shared DTO/error contracts for `GET /api/workspaces`, registration, activation and switch.
- TC-0201…TC-0205 / Data Owner mapping only for the specific legacy identity bridge/import paths; not a prerequisite for Greenfield registration itself.
- TM/TAC only for routes explicitly admitted to use it; current control-plane code uses PostgreSQL transactions directly. Do not infer universal TM/TAC integration.

### Потребители

Workspace selector, onboarding/first Workspace flow, Platform Operator pending queue, Tenant-scoped CRM/Support/Import/AI routes.

### Общие файлы для UI

- `web/lib/api/types.ts` and `error-catalog.ts`.
- `web/lib/api/rest-adapter.ts`.
- `web/lib/workspace-selection.ts` — UI-owned consumer state; it must consume server lifecycle projection and cannot become an authorization source.
- `web/lib/server/workspaces/context.ts` — CORE-owned backend context; UI does not transplant it.

### Тесты

- `web/tests/tenant-registration.test.ts`
- `web/tests/tenant-activation.test.ts`
- `web/tests/tenant-first-workspace.test.ts`
- `web/tests/tenant-first-workspace-route.test.ts`
- `web/tests/tenant-control-plane.test.ts`
- `web/tests/tenant-context.test.ts`
- `web/tests/tenant-lifecycle-projection.test.ts`
- `web/tests/tenant-lifecycle-postgres.integration.test.ts`
- `web/tests/tenant-workspaces-route.test.ts`
- `web/tests/workspaces-lifecycle.route.test.ts`
- `web/tests/platform-pending-tenants.route.test.ts`
- `web/tests/platform-operator-grants.test.ts`

CI:
- [W-4 TC/TX PG16/17 run 51943971560](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943971560)
- [W-0.1 migrations PG16/17 run 51943971576](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943971576)
- [CORE CI run 51943971561](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943971561)

### Пока не проверено

- Stale/future epoch rejection through every `guardTenantApi` route.
- Race between Tenant activation/suspension/revocation and concurrent reads/mutations.
- Full mapping crosswalk against signed Data Owner package TC-0201…TC-0205.
- Authenticated UI lifecycle acceptance; current UI static run does not prove it.
- Complete route-by-route production admission status.

### Критерии готовности

- One canonical resolver enforces active Tenant, active membership, approved mapping, Workspace membership/role and matching epoch.
- Every mutation service repeats authority checks inside the transaction, including epoch.
- Tests cover stale/future epoch, suspended/closed Tenant, revoked membership, pending mapping, wrong Workspace, ambiguous Tenant contexts and concurrent activation/revocation.
- Platform Operator grant is independent, audited, revocable and cannot be inferred from Tenant Admin.
- DTOs and UI consumer are contract-tested on exact CORE/UI SHAs.
- No production admission is implied by branch-level tests.

### Блокеры и очередность

**BLOCKER:** generation fencing mismatch.  
**HIGH:** no signed external mappings for existing Tenant/Workspace identities; this blocks those mapping-dependent paths, not all Greenfield flows.  
**Рекомендуемая очередность:** после Auth/Storage authority decisions; before Authorization package is declared complete and before business API transfer.

## 5. P0-C — Authorization

### Назначение

Server-side access decisions for authenticated principals: session-only access, Workspace role checks, Tenant membership/scope, Tenant Admin authority and independent Platform Operator authority.

### Текущий статус

**REWORK / P0 / guards exist, but full route-by-route runtime authorization acceptance is not complete.**

### Источник и точные файлы

**Источник:** `saas/w4-product-foundation@d9167b182e7834b15c46ec067194581534ce6164`.

Core authorization:
- `web/lib/server/auth.ts` — `guardSessionApi`, `guardApi`, `guardTenantApi`, `guardSystemApi`, `guardPlatformOperatorApi`, `guardStrictPlatformOperatorApi`, `apiContextOf`.
- `web/lib/server/tenant-context.ts` — durable Tenant/Workspace resolver.
- `web/lib/server/tenant-context-store.ts` — runtime Tenant resolver, Workspace discovery and Platform Operator grant lookup.
- `web/lib/server/tenant-control-plane.ts` — service-level Platform Operator recheck and transactional audit.
- `web/lib/server/tenant-first-workspace.ts` — Tenant Admin + generation-epoch check for first Workspace.
- `web/lib/server/workspaces/context.ts` — request AsyncLocalStorage principal/scope.
- `web/scripts/grant-platform-operator.mjs` — operational grant tooling; not a runtime authorization substitute.

Representative route boundaries:
- Tenant: `web/app/api/tenants/register/route.ts`, `web/app/api/tenants/first-workspace/route.ts`, `web/app/api/workspaces/route.ts`, `web/app/api/workspaces/switch/route.ts`.
- Operator: `web/app/api/platform/tenants/pending/route.ts`, `web/app/api/platform/tenants/[tenantId]/activate/route.ts`.
- Auth/session exceptions: `web/app/api/auth/login/route.ts`, `bootstrap/route.ts`, `status/route.ts`, `logout/route.ts`.
- Public webhook/resource routes use their own token/signature boundary and must be listed separately from cookie-authenticated Tenant routes.

### Полномочия — не объединять

| Principal / scope | Текущий смысл | Authority source |
|---|---|---|
| Account session | Кто аутентифицирован | `sessionContextOf()` / auth block |
| Workspace role | `admin / manager / viewer` для конкретного Workspace | Durable Tenant resolver + `workspace_members` |
| Tenant role | `tenant_admin / member` в конкретном Tenant | `saas_tenant_memberships` |
| Platform Operator | Отдельная платформенная привилегия | `saas_platform_operator_grants`, проверяется отдельно |
| Client capability flag | UI display guidance | Не является grant и не заменяет server guard |

`guardStrictPlatformOperatorApi` fail-closed при отсутствии auth configuration и требует независимый active Platform Operator grant. Control-plane services также перепроверяют Platform Operator grant внутри транзакции. `guardTenantApi` устанавливает Tenant context только после server-side resolver. `guardSessionApi` подтверждает только сессию и сам по себе не разрешает доступ к Tenant data.

В проверенном дереве не обнаружен единый `web/middleware.ts`, который централизованно защищает все API routes. Защитная граница находится в route handlers и вызываемых ими guard/helper functions. Поэтому static route inventory нужен, но недостаточен без проверки runtime path.

### Что необходимо переносить

1. Route-to-principal/scope/method matrix для всех `web/app/api/**/route.ts`.
2. Единые определения session-only, Tenant-protected, Platform Operator, system-only и public webhook routes.
3. Один authoritative Tenant resolver с generation fencing.
4. Server-side operation permissions; UI capabilities только как projection.
5. Independent Platform Operator grant lifecycle (grant/revoke/audit).
6. Service-level authorization rechecks inside DB transactions for sensitive mutations.
7. Fail-closed behavior on unavailable authorization store; no fallback to client-supplied tenant/workspace/role.
8. Explicitly classify legacy/default Workspace routes and public endpoints.

### Зависимости

Auth/session principal; Tenant/Workspace resolver and generation epoch; PostgreSQL memberships/mappings/grants; Workspace ALS context; shared API errors. TM/TAC only for routes whose transaction design explicitly requires it; no global blanket dependency.

### Тесты

- `web/tests/tenant-authorization-guard.test.ts`
- `web/tests/tenant-context.test.ts`
- `web/tests/tenant-route-guard-inventory.test.ts`
- `web/tests/workspace-context.test.ts`
- `web/tests/platform-operator-grants.test.ts`
- `web/tests/platform-pending-tenants.route.test.ts`
- `web/tests/security-fail-closed.test.ts`
- `web/tests/security.test.ts`

`tenant-route-guard-inventory.test.ts` statically classifies exported HTTP handlers and checks for known guard/helper calls or explicit public exceptions. It does not by itself prove every route's business-level permission semantics, Tenant predicate, transaction race safety or negative runtime behavior.

CI: [CORE CI run 51943971561](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943971561) and [TC/TX PG16/17 run 51943971560](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943971560).

### Пока не проверено

- Complete route matrix with all methods, dynamic handlers, public webhooks and indirect helper calls.
- Negative runtime tests for every sensitive route and every role/scope combination.
- Epoch mismatch behavior through all guards and mutation services.
- Consistency of Platform Operator revocation with in-flight requests and all admin routes.
- Operation-level permissions for CRM and future AI actions.
- External identity mapping approval and OAD-05 service identity.

### Критерии готовности

- Every route has exactly one documented boundary (or an explicitly justified combination).
- All data access is scoped from server-derived context.
- Every mutation rechecks authority at service/transaction boundary where race matters.
- Cross-Tenant, cross-Workspace, stale session, revoked membership, stale epoch and forged role/ID tests fail closed.
- Platform Operator cannot be derived from Tenant Admin/global account role.
- Unknown/unavailable authorization state never falls back to default Tenant or open mode in production.
- UI confirms role projections are display-only.

### Блокеры и очередность

**BLOCKER:** P0-B generation epoch mismatch.  
**HIGH:** route inventory test is classification evidence, not full runtime acceptance.  
**Рекомендуемая очередность:** after Auth and Tenant resolver decisions; before any CRM, Support, Import, AI or other business route transfer.

## 6. P0-D — Shared API Contracts

### Назначение

Единая producer/consumer boundary между CORE HTTP routes и UI: request/response DTOs, public error codes, HTTP mapping, error envelope, fallback behavior and retry metadata.

### Текущий статус

**KEEP + CONTRACT-FIRST / implemented and CORE CI-tested; joint UI contract acceptance remains a separate gate.**

### Источник и точные файлы

**CORE:** `saas/w4-product-foundation@d9167b182e7834b15c46ec067194581534ce6164`.
- `web/lib/api/types.ts` — blob `fe4767aa321cc0bb024e69045b40c8556104cba9`.
- `web/lib/api/error-catalog.ts` — blob `b7cb2f9be0ee7436f5fdf0900f6dd7b41e90fb5e`.
- `web/lib/api/rest-adapter.ts` — blob `166ac3656ed8458d68107fb29d8af3fd6047c533`.
- `web/lib/server/store.ts` — server `errorResponse()` and `readJsonBody()`; blob `5ea7b16a8a321bf9f3c0404da5ef8bd3ab1fa16c`.
- `docs/waves/w-4-saas-product-foundation/W4_API_ERROR_CATALOG_AND_RETRY_POLICY.md`.

**UI:** `UI-frontend@a424e2173cd90da873e426a7138dd3c6534d2456`.
- `web/lib/api/types.ts` — blob `2411e22f1fb8f032682b5e9eaa0fa5f27298af1e`.
- `web/lib/api/error-catalog.ts` — blob `4a202003a25e0935f9a44144018e4a44b12ab7fe`.
- `web/lib/api/rest-adapter.ts` — same blob `166ac3656ed8458d68107fb29d8af3fd6047c533` as CORE.
- `web/lib/server/store.ts` — blob `b23756ba0f17fd60c4ec28beeaeef376621b9128`.

### Что необходимо переносить

1. Public `ApiErrorCode` union and exhaustive HTTP status mapping as one contract unit.
2. Server error envelope: `code`, user-safe `message`, optional safe `detail`, HTTP status.
3. REST adapter parsing of recognized body codes and HTTP fallback.
4. Retry-After parsing as metadata only; no automatic retry.
5. Domain decision codes, quota outcomes and PostgreSQL SQLSTATE remain separate from public HTTP error union.
6. API DTO changes must identify producer route, consumer call-site, role projection and compatibility impact.

Current catalog contains 27 public error codes. Current policy: 401 re-authenticate; 403 no retry; 409 refresh/resolve conflict; 429 respect Retry-After only when replay-safe; 500/503/network failure do not automatically replay mutations without endpoint-specific idempotency/replay guarantee.

### Зависимости

- CORE route producers and authorization semantics.
- Auth/Tenant/Workspace DTOs and state projections.
- UI adapter and client error-state handling.
- Storage `store.ts` server error envelope (CORE-owned backend runtime).
- No dependency on TM/TAC or AI accounting.

### Tests

- `web/tests/api-error-catalog.test.ts`
- `web/tests/rest-adapter.test.ts`
- `web/tests/saas-foundation-contracts.test.ts`
- `web/tests/saas-product-blocks-contract.test.ts`
- Route-specific contract tests, including `web/tests/platform-pending-tenants.route.test.ts`.

CI: [CORE CI run 51943971561](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943971561), exact CORE SHA.

### Пока не проверено

- Joint UI authenticated acceptance of all P0 DTOs on the same pair of HEADs.
- Every UI call-site's actual use of fields and status/error mapping.
- Full compatibility policy/versioning for future breaking DTO changes.
- Every route's idempotency/replay contract; common Retry-After parser does not define endpoint replay safety.

### Критерии готовности

- One canonical contract specification linked to exact source SHA.
- Type union and status map exhaustive and test-enforced.
- Every public route error maps to the documented status and safe envelope.
- UI type/error catalog parity reviewed by both streams.
- Retry behavior never inferred from status alone; endpoint-specific idempotency documented.
- Shared contract tests run against exact CORE and UI commits.

### Блокеры и очередность

**HIGH:** files `types.ts` and `error-catalog.ts` have distinct CORE/UI blobs and require an explicit diff/approval; do not choose one branch version automatically.  
**HIGH:** `store.ts` is not a shared API file; it is CORE backend runtime and must not be transplanted from UI.  
**Рекомендуемая очередность:** define contract owner and baseline before Tenant/Authorization UI consumers; can be reviewed in parallel with P0-A/B/C.

## 7. P0-E — Storage

### Назначение

Durable persistence and retrieval for Workspace-scoped application data, control-plane records, blobs and search index; schema initialization/migrations; transaction and recovery guarantees.

### Текущий статус

**REWORK / P0 / PostgreSQL driver and schema exist, but current snapshot/write-behind design is explicitly single-process-per-database. Multi-instance SaaS acceptance is not demonstrated.**

### Источник и точные файлы

**Источник:** `saas/w4-product-foundation@d9167b182e7834b15c46ec067194581534ce6164`.

Core runtime:
- `web/lib/server/store.ts`
- `web/lib/server/storage/types.ts`
- `web/lib/server/storage/index.ts`
- `web/lib/server/storage/postgres.ts`
- `web/lib/server/storage/pg-migrations.ts`
- `web/lib/server/storage/sqlite-driver.ts`
- `web/lib/server/storage/file-driver.ts`
- `web/lib/server/storage/attachments.ts`
- `web/lib/server/storage/shutdown.ts`
- `web/lib/server/search.ts`
- `web/lib/server/workspaces/context.ts`

Tests:
- `web/tests/storage-drivers.test.ts`
- `web/tests/postgres-reliability.test.ts`
- `web/tests/postgres-tenancy.test.ts`
- `web/tests/postgres-migrations-concurrency.test.ts`
- `web/tests/postgres-blob-gc.test.ts`
- `web/tests/search.test.ts`
- `web/tests/backup-drill.test.ts`

### PostgreSQL schema and migrations

`PG_SCHEMA_VERSION = 7` in `web/lib/server/storage/pg-migrations.ts`. Driver initialization runs `migratePostgres()`. The schema includes:
- `workspaces`, `workspace_members`;
- `workspace_kv` JSONB snapshot storage;
- relational `conversations`, `messages`, `leads`, `events`;
- `blobs` BYTEA;
- `search_docs` with generated tsvector and GIN;
- W-3.1 `saas_tenants`, `saas_tenant_workspaces`, `saas_tenant_memberships`, `saas_platform_operator_grants`, `saas_control_plane_audit`;
- further W-4 commercial/AI schema.

Migration initialization uses a PostgreSQL transaction advisory lock, so concurrent migration startup across independent pools/processes is serialized. This is a migration/DDL guarantee, not a runtime data-write guarantee.

Do not conflate this application startup migration with the separate `infra/txcore/migrations/TC-0101…TC-0108` SQL package and W-4 extensions `TC-W4-001` / `TC-W4-002`. Their purpose, owner, deployment gate and overlap with application schema must be mapped before transfer. CI evidence applies them only to ephemeral/disposable PostgreSQL.

### Multi-instance behavior — critical finding

`web/lib/server/store.ts` holds a process-local singleton and per-Workspace engine map. `web/lib/server/storage/postgres.ts` maintains process-local in-memory maps for KV snapshots, blobs and search documents, plus a process-local serialized write queue. The source comment explicitly describes the current PostgreSQL design as **one process instance per database** and whole-snapshot last-writer-wins behavior.

Consequences requiring architecture/acceptance:
- two app processes can hold different in-memory mirrors of the same Workspace data;
- a process-local queue serializes only writes issued by that process;
- no demonstrated cross-process cache invalidation/version fencing prevents stale snapshot overwrite;
- process-local debounced search rebuild is not a durable shared worker;
- migration advisory locking does not solve concurrent application writes;
- process crash/restart during pending write-behind operations requires explicit recovery proof.

This is not a claim that data loss was reproduced in production. It is a confirmed architecture constraint and an unclosed acceptance gate for a multi-instance SaaS topology.

### Что необходимо переносить

1. PostgreSQL driver and schema only after selecting the canonical durable data model.
2. Control-plane transactions and tenant-scoped relational constraints.
3. Workspace isolation in all KV/blob/search operations.
4. Durable write/transaction semantics that are correct across app instances.
5. Explicit migration ownership/versioning and safe rollout/rollback plan.
6. Blob authorization, retention and garbage collection.
7. Search indexing with concurrency-safe rebuild/replay semantics.
8. Backup/restore and recovery procedures.
9. Keep SQLite/file drivers as explicitly local/dev/test compatibility modes, not an implicit SaaS fallback.

### Зависимости

- PostgreSQL topology, pool limits, roles and credentials.
- Tenant/Workspace context and authorization.
- Migration authority and schema baseline.
- Auth secrets are currently stored outside PostgreSQL; future shared auth store depends on a separate migration decision.
- TM/TAC can borrow the same PostgreSQL pool, but storage correctness does not automatically imply TM/TAC admission.
- Durable outbox/worker is a separate package. Current write-behind and search debounce queues are process-local, not a substitute for an outbox.
- AI usage/credit ledger depends on durable storage and transactions, but is not a prerequisite for P0 storage foundation.

### CI evidence

- [W-0.1 migrations PG16/17 run 51943971576](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943971576)
- [W-4 TC/TX PG16/17 run 51943971560](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943971560)
- [CORE CI run 51943971561](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943971561)

### Пока не проверено

- Two or more independent app instances concurrently reading/writing the same Workspace.
- Cross-instance invalidation, optimistic version checks or row-level conflict control for snapshot writes.
- Crash during pending write-behind and durable replay after restart.
- Cross-instance search index rebuild ordering.
- Blob and relational metadata consistency under concurrent failure.
- Backup restore on a separate clean environment using the current exact schema.
- Production migration/rollback procedure and operator privileges.
- Whether target topology intentionally remains one app process per database (requires owner decision and explicit deployment constraint).

### Критерии готовности

- Owner-approved target topology and storage architecture.
- Runtime write path uses durable transactions/concurrency control that works across target app instances.
- Multi-process tests with independent driver instances and overlapping writes prove no stale overwrite/lost update.
- Crash/restart/replay and shutdown/flush behavior are deterministic and tested.
- Tenant/Workspace isolation is tested for KV, relational data, blobs and search.
- Migration upgrade/rollback and PG16/17 compatibility are proven on disposable environments.
- Backup/restore and operational recovery runbooks are accepted.
- Separate approval exists for any shared/staging/production DDL; CI ephemeral success is not deployment authorization.

### Блокеры и очередность

**BLOCKER:** explicit one-process-per-database storage assumption conflicts with an unqualified multi-instance SaaS target.  
**HIGH:** dual migration domains (application startup schema vs infra TXCore SQL) need ownership and overlap map.  
**Рекомендуемая очередность:** first P0 architecture decision, before Tenant and any durable business package; no migration execution in this decomposition task.

## 8. Dependency matrix

Legend: **H** = hard prerequisite; **C** = contract/consumer dependency; **R** = related but not blanket prerequisite; **D** = downstream consumer.

| Package | Auth/Session | Tenant/Workspace | Authorization | Shared API | Storage/PG | TM/TAC | AI usage accounting | Background jobs/outbox |
|---|---|---|---|---|---|---|---|---|
| P0-A Auth/Session | — | R | H (guards consume session) | C | H for shared session target; current auth uses file secrets | — | — | R (session cleanup/notifications only if introduced) |
| P0-B Tenant/Workspace | H | — | H | C | H | R (only route-specific) | D | R (only asynchronous lifecycle tasks) |
| P0-C Authorization | H | H | — | C | H for durable membership/grants | R | D | R |
| P0-D Shared API Contracts | C | C | C | — | R (server envelope/error response) | — | D | D |
| P0-E Storage | R | H (workspace partition/context) | H (data access must be scoped) | C | — | R (shared pool/transaction integration) | D | R; current local queues are not durable outbox |

### Cross-cutting dependencies

- **PostgreSQL and schema:** hard dependency for Tenant control plane, durable membership, Platform Operator grants, Workspace mapping and target multi-instance storage.
- **Migrations:** application `pg-migrations.ts` is startup-driven and at schema version 7; TXCore `TC-0101…0108` and W-4 extensions are separate SQL artifacts. Ownership and deployment order must be explicit.
- **Generation fencing:** Tenant authorization invariant; it belongs in P0-B and is enforced by P0-C. It is not optional display metadata.
- **Middleware/request context:** `AsyncLocalStorage` in `workspaces/context.ts` is the current per-request propagation mechanism. Guards must set it before data access. It is not a substitute for durable authorization.
- **TM/TAC:** do not wire all P0 routes to TM/TAC by default. Require route-specific transaction design, OAD-05/service identity, signed mapping/approval where relevant, and explicit route admission.
- **AI usage accounting:** downstream of Auth, Tenant, Authorization, Shared Contracts and durable Storage. Provider usage capture is evidence of consumption; it is not credit debit/settlement. Full AI ledger/conversion/overage remains a separate owner-approved package.
- **Background jobs/queues:** PostgreSQL write-behind queue and search debounce are in-process mechanics. Durable outbox/worker, leases/fencing, retries/dead-letter and OAD-05 service identity are separate packages and must not be inferred from these local queues.

## 9. Shared-file ownership proposal

Не выбирать автоматически версию одной из старых веток. Сначала согласовать semantics, затем сформировать один canonical diff и тесты.

| Shared path | CORE snapshot | UI snapshot | Proposed owner | Approval rule |
|---|---|---|---|---|
| `web/lib/api/types.ts` | `fe4767aa...` | `2411e22f...` | **Joint contract; CORE producer/steward, UI consumer reviewer** | Contract-first: exact DTO/error union diff, producer routes, UI call-sites, compile/tests on both streams |
| `web/lib/api/error-catalog.ts` | `b7cb2f9b...` | `4a202003...` | **CORE owns canonical server code/status semantics; UI owns consumer fallback behavior review** | Exhaustive code/status map and unknown-code/retry tests; no branch version chosen by precedence |
| `web/lib/server/store.ts` | `5ea7b16a...` | `b23756ba...` | **CORE only** | Backend runtime/storage/error envelope. UI may request consumer behavior; it must not transplant or independently edit server store |
| `AGENTS.md` | CORE blob `089246fd...` | UI add/add version exists in historical integration conflict set | **Product owner / Coordinator owns canonical repository-level governance** | Reconcile role-specific instructions into one canonical root file plus scoped docs if needed; neither stream overwrites the other |
| `.github/workflows/ui-audit.yml` | `bc502437...` | `3b6bafff...` | **Joint operational artifact: CORE CI/security owner; UI audit-phase owner** | CORE approves DB/identity/permissions/safety; UI approves audit phases/artifacts. No run until fixture safety and trigger/environment scope are reviewed |

Дополнительные shared boundary:
- `web/lib/api/rest-adapter.ts` — UI client boundary; CORE reviews response/error/retry compatibility. На двух проверенных snapshots blob совпадает: `166ac365...`.
- `web/lib/workspace-selection.ts` — UI-owned state; consumes CORE lifecycle projection.
- `web/lib/server/workspaces/context.ts` — CORE-owned server request context.
- E2E fixture/harness — совместная test boundary; UI owns browser scenario, CORE owns safe lifecycle/auth boundary.

**Fixture warning:** historical UI audit path contains direct SQL provisioning and destructive reset behavior. CORE-UI-006 permits only local disposable PostgreSQL `aiws_audit` under explicit env/host/database gates. That approval does not authorize CI/shared/remote/staging/production execution. No fixture was run for this task.

## 10. Blockers before any P0 transfer

| Priority | Blocker | Affected packages | Required closure evidence |
|---|---|---|---|
| **BLOCKER** | Storage process-local mirror/write-behind is documented as one process per DB; multi-instance consistency unproven | P0-E, P0-A, P0-B | Owner topology decision + multi-process runtime write/recovery tests |
| **BLOCKER** | Tenant request resolver does not compare membership scope epoch with Tenant generation epoch | P0-B, P0-C | One authoritative resolver + stale/future epoch and race tests |
| **BLOCKER** | No complete route-to-principal/scope/permission runtime matrix | P0-C | All route methods classified and negative runtime tests |
| **HIGH** | Auth users/sessions live in secrets file, not shared DB session authority | P0-A, P0-E | Shared session design, revocation consistency, migration plan |
| **HIGH** | Shared API types/error catalog have distinct branch blobs; no joint acceptance for current exact HEAD pair | P0-D | Contract-first diff, one canonical specification, paired CI/consumer evidence |
| **HIGH** | Application startup migrations and TXCore SQL migrations are separate authorities | P0-E, P0-B | Migration ownership/overlap/dependency map and approved execution policy |
| **HIGH** | Platform Operator, Tenant role and Workspace role can be conflated by transfer if packages are grouped | P0-B, P0-C | Separate data model, grant lifecycle and role-negative tests |
| **HIGH** | UI audit fixture/workflow is not a transferable acceptance gate as currently configured | P0-A/B/C, P0-D | Safe fixture redesign/guard verification; no run until authorized scope confirmed |
| **MEDIUM** | No paired authenticated UI acceptance on exact CORE/UI SHA pair | All | UI consumer tests and authenticated browser acceptance under permitted local fixture |
| **MEDIUM** | Durable outbox/worker semantics are not part of current process-local queues | P0-E and downstream async packages | Separate worker package with lease/fencing/retry/dead-letter and OAD-05 |

## 11. Recommended transfer sequence

This is dependency order, not permission to start implementation.

1. **P0-E architecture decision — Storage and topology.** Decide whether shared SaaS requires multiple app instances. If yes, redesign/replace process-local snapshot write-behind before durable Tenant/business packages. Define migration authority and backup/recovery.
2. **P0-A Auth/Session.** Define shared identity/session source and revocation semantics compatible with target topology. Preserve existing password/TOTP/security behavior.
3. **P0-B Tenant/Workspace.** Centralize generation fencing and complete lifecycle/race tests; keep Greenfield flows separate from external Data Owner mapping.
4. **P0-C Authorization.** Complete route matrix, service-level rechecks and negative tests; verify Platform Operator independence.
5. **P0-D Shared API Contracts.** Freeze exact public DTO/error contracts and joint CORE/UI ownership; publish compatibility tests for consumers.
6. **P0 acceptance checkpoint.** Re-run only authorized tests on the exact candidate SHA; UI confirms consumers on matching CORE SHA. Then Coordinator/owner selects the first small business transfer slice.

P0-D contract work can proceed in parallel with P0-E/A/B/C analysis, but no dependent UI consumer should treat a candidate contract as accepted until both streams confirm it.

## 12. Owner decisions required

1. **Deployment topology:** one Node process per database, multiple processes on one host, or multi-instance/multi-host? SaaS shared infrastructure recommendation requires multi-instance-safe storage.
2. **Canonical auth authority:** keep filesystem auth/secrets with a shared filesystem guarantee, or move users/sessions into PostgreSQL/another shared identity store? What is the approved migration/rollback model?
3. **Generation epoch invariant:** must every authenticated Tenant request and mutation require exact `scope_generation_epoch = generation_epoch`? Recommended: yes, fail closed everywhere.
4. **Default Workspace:** should legacy `default` mode remain available only to migrated legacy installations, or be disabled for all new SaaS customer routes?
5. **Platform Operator lifecycle:** who can grant/revoke operators, what independent approval and audit evidence is required, and how is break-glass access handled?
6. **Migration authority:** is `web/lib/server/storage/pg-migrations.ts` the canonical application schema authority, while `infra/txcore/migrations/TC-0101…0108` is a separately approved TXCore layer? Need explicit overlap and order.
7. **TM/TAC/OAD-05:** confirm that no route uses TM/TAC in shared environments before service identity, signed approval and route-specific admission.
8. **Shared file stewardship:** approve the ownership model in section 9, especially canonical root `AGENTS.md` and UI audit workflow split ownership.
9. **Legacy data model:** should snapshot-based `workspace_kv` remain a compatibility layer, or is the target to move business collections to normalized relational tables before multi-instance launch?
10. **Outbox/worker:** approve separate durable worker/outbox package and service identity; do not treat current in-process queues as a worker runtime.

## 13. Explicitly not part of this task

- No product code, tests, workflow, application config, SQL, migrations or infrastructure changed.
- No merge, rebase, cherry-pick or new branch.
- No UI, Coordination or main files changed.
- No fixture, synthetic identity or database operation was run.
- No migration/DDL, deployment, payment or provider operation was performed.
- No AI credit conversion, price, quota, overage or commercial value was invented.
- No P0 package is declared owner-accepted or ready for transfer.

## 14. Final CORE recommendation

**Do not begin bulk merge or P0 implementation based only on package presence.** The decomposition is sufficiently concrete to coordinate owners and prepare small transfer slices, but two technical blockers must be resolved first: (1) storage topology/multi-instance consistency and (2) generation-epoch enforcement in the authoritative Tenant request resolver. Route-level authorization coverage and auth-session persistence are the next gates.

The first package to architecturally settle is Storage/topology, not because it has the most code, but because its guarantees underpin sessions, Tenant control plane and every durable SaaS domain. After that, establish the identity/session authority, close Tenant fencing, complete authorization, and freeze the shared API contracts.

**Status:** analytical handoff ready for Coordinator review; implementation and transfer remain unapproved.
