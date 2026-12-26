# CORE ↔ UI — contract response and handoff status

**Дата:** 2026-12-26  
**Роль:** CORE  
**CORE code SHA после последнего runtime-изменения:** `a9e7c4d393f5ca6124a5d52bc0a04ae91aac5f35`  
**Проверенный UI HEAD:** `019788a5b4c294ce9e3b6d924c08763be708d60e` (последний коммит относительно `076ae3d...` меняет только audit-документ; UI runtime code остаётся на `076ae3d...`)  
**Проверенный Coordination HEAD:** `7de0deb50a4f30fa9079bf323e1b1af9a72c5bdf`

## 1. Owner decision / integration target

Решение CD-008 подтверждено в актуальном Coordination: UI разрабатывается и проверяется против `saas/w4-product-foundation`, не ожидая merge PR #127. Каждая проверка должна фиксировать точный CORE SHA.

- CORE: только `saas/w4-product-foundation`.
- UI: только `UI-frontend`.
- Coordination и `main` в рамках этой задачи не изменялись.
- PR #127 остаётся Open / Draft / Unmerged.
- Никакие ветки не merge/rebase/cherry-pick'ились.

## 2. UI-CORE-001 — Tenant/Workspace lifecycle projection

**Статус CORE:** реализовано, additive, готово к UI consumer verification.  
**Статус UI:** consumer присутствует в `WorkspaceSwitcher`; совместная runtime/CI acceptance ещё не подтверждена.

CORE contract:
- `GET /api/workspaces` сохраняет прежние `workspaces`, `activeWorkspaceId`, `defaultWorkspaceId`.
- Добавлен `context` с:
  - `kind`: `legacy_default | tenant_pending_approval | tenant_active_no_workspace | workspace_selection_required | workspace_selected | tenant_unavailable | tenant_context_ambiguous`;
  - `tenantStatus`: `pending | active | suspended | closed | null`;
  - `tenantRole`: `tenant_admin | member | null`;
  - `capabilities.canProvisionFirstWorkspace`;
  - `capabilities.canCreateWorkspace`.

Семантика:
- Только актуальное membership и Tenant generation могут дать активное состояние.
- Исторические revoked/closed membership не делают единственный текущий Tenant контекст неоднозначным.
- Несколько текущих Tenant contexts без разрешимого selected Workspace → ambiguous, без capabilities.
- Первый Workspace создаётся через session-only `POST /api/tenants/first-workspace`; capability доступен только активному Tenant Admin при отсутствии approved Workspace.
- Дополнительный Workspace можно создать только после подтверждённого выбора Workspace; поэтому `canCreateWorkspace=false` в состояниях `tenant_active_no_workspace` и `workspace_selection_required`.
- Capability — только UI guidance; mutation route повторно проверяет полномочия.

CORE файлы:
- `web/app/api/workspaces/route.ts`
- `web/lib/server/tenant-context-store.ts`
- `web/tests/tenant-lifecycle-projection.test.ts`
- `web/tests/workspaces-lifecycle.route.test.ts`

UI consumer на UI HEAD `076ae3d...`:
- `web/components/layout/workspace-switcher.tsx` читает `context`;
- pending, no-workspace, selection-required, selected, unavailable/ambiguous и legacy состояния разделены;
- first/additional Workspace actions управляются server-derived capabilities;
- unknown future lifecycle kind обрабатывается fail-closed и отключает действия.

**Остаток:** подтвердить UI static acceptance и backend route/unit tests на точных актуальных SHA; authenticated E2E пока не подтверждён.

## 3. UI-CORE-002 — Platform Operator pending Tenant discovery

**Статус CORE:** endpoint реализован, готов к UI consumer.  
**Статус UI:** отдельный pending Tenant queue consumer в просмотренных UI changes не обнаружен; это следующий самостоятельный UI slice.

Endpoint:
`GET /api/platform/tenants/pending?limit=20&after=<cursor>&q=<search>`

- Strict `guardStrictPlatformOperatorApi`; без независимого Platform Operator grant запрос не выполняется.
- Только `saas_tenants.status='pending'`.
- `limit` default 20, диапазон 1–100.
- `q` optional, максимум 100 символов, literal substring search.
- `after` — непрозрачный Base64URL cursor с `created_at|id`; некорректный cursor → 400.
- Сортировка стабильная: `created_at DESC, id DESC`.
- DTO: `items[] { id, name, status, createdAt, generationEpoch }` (`generationEpoch` is a decimal string to preserve PostgreSQL BIGINT precision), `nextCursor`, `hasMore`.
- Нет email, user IDs, billing data или membership lists.
- Endpoint read-only; activation остаётся отдельным guarded POST.

CORE файлы:
- `web/app/api/platform/tenants/pending/route.ts`
- `web/lib/server/tenant-context-store.ts`
- `web/tests/platform-pending-tenants.route.test.ts`

**UI handoff:** `docs/coordination/handoffs/inbox/CORE-UI-004.md`. UI может строить очередь только по этому DTO и не должен смешивать Tenant Admin и Platform Operator authority.

## 4. UI-CORE-003 — Unified API error catalog and retry semantics

**Статус CORE:** единый каталог и retry metadata реализованы.  
**Статус UI:** shared types/catalog/REST adapter align; no automatic retry.

CORE files:
- `web/lib/api/types.ts` — 27 public HTTP error codes и `ApiError.retryAfterMs`;
- `web/lib/api/error-catalog.ts` — exhaustive HTTP mapping, fallback-by-status, own-key guard и Retry-After parser;
- `web/lib/api/rest-adapter.ts` — явный известный body code сохраняется, unknown code использует HTTP fallback, Retry-After превращается в миллисекунды;
- `web/lib/server/store.ts` — server errors используют тот же HTTP map; неизвестное исключение → `internal_error` / 500;
- `web/tests/api-error-catalog.test.ts`;
- `docs/waves/w-4-saas-product-foundation/W4_API_ERROR_CATALOG_AND_RETRY_POLICY.md`.

Retry policy:
- автоматических повторов нет;
- 401 → re-authentication;
- 403 → не повторять;
- 409 → перечитать authoritative state;
- 429 → уважать `Retry-After`, но повторять только если endpoint replay-safe;
- 500/503/network failure → не повторять mutation без endpoint-specific idempotency/replay guarantee;
- missing/invalid Retry-After → `retryAfterMs=undefined`, не угадывать задержку.

Отдельные entitlement decisions, quota domain errors и PostgreSQL SQLSTATE не смешиваются с общим HTTP error union.

UI branch на HEAD `076ae3d...` содержит совпадающие union/status maps, Retry-After parser и REST adapter metadata. Не найдено автоматических retry.

## 5. UI-CORE-004 — Safe authenticated UI audit fixture

**Статус:** подготовлен технически, но **заблокирован до отдельного явного одобрения владельца**.

Подготовлено:
- `web/scripts/ui-audit-fixture.mjs`;
- `web/scripts/UI_AUDIT_FIXTURE.md`;
- `web/tests/ui-audit-fixture-safety.test.mjs`.

Fixture создаёт synthetic User/Tenant/Workspace identities через штатные HTTP lifecycle routes; отдельный Platform Operator grant seed'ится прямым SQL только в disposable local `aiws_audit` DB. Tenant, Workspace, memberships, mappings и lifecycle audit rows не вставляются напрямую.

Поскольку fixture всё равно создаёт синтетические Tenant/Workspace/User identities, это требует отдельного явного решения владельца. Поэтому:
- добавлен обязательный `AIWS_TEST_FIXTURE_OWNER_APPROVED=1`;
- остаются обязательными `AIWS_TEST_FIXTURE_ENABLED=1`, PostgreSQL, local host и DB name `aiws_audit`;
- без owner approval fixture не запускается;
- UI agent сообщил, что не будет импортировать или запускать fixture до отдельного owner approval;
- fixture не запускался; authenticated UI acceptance не подтверждена.

CORE handoff `CORE-UI-006` имеет статус **Заблокирована — требуется отдельное явное одобрение владельца на синтетические identities**.

## 6. UI-CORE-005 — sequencing

**Статус:** организационно закрыт решением владельца CD-008. UI может продолжать работу против CORE branch. Merge PR #127 и merge/rebase рабочих веток по-прежнему запрещены без отдельного разрешения.

## 7. Handoff register на CORE branch

Созданы отдельные передачи:
- `docs/coordination/handoffs/inbox/CORE-UI-003.md` — lifecycle projection (UI-CORE-001);
- `docs/coordination/handoffs/inbox/CORE-UI-004.md` — pending Tenant list (UI-CORE-002);
- `docs/coordination/handoffs/inbox/CORE-UI-005.md` — API error catalog/retry (UI-CORE-003);
- `docs/coordination/handoffs/inbox/CORE-UI-006.md` — authenticated fixture (UI-CORE-004; blocked pending owner approval).

ID CORE-UI-001/002 не переиспользовались, поскольку они уже зарезервированы в первоначальном Coordination register. Coordination register напрямую не редактировался.

## 8. Проверки и CI evidence

В этой сессии:
- прочитаны актуальные CORE, UI и Coordination refs;
- просмотрены точные API routes, service layer, lifecycle schema, API types/adapter, UI consumer и UI compatibility report;
- добавлены backend tests для lifecycle projection, Workspace route, pending Tenant route, error catalog и fixture safety gate;
- локальные npm/TypeScript/lint/Vitest/PG команды не запускались: подключённый GitHub инструмент в этой сессии не предоставляет shell/workflow-dispatch.

CI:
- CORE на финальном кодовом SHA до handoff metadata refresh: CI не был подтверждён; runs на более раннем SHA `a1a4f141...` оставались queued. На текущем последнем HEAD отдельного завершённого CI run не найдено.
- UI W-4 static acceptance на UI HEAD `076ae3d...` — queued при последней проверке, не PASS.
- Поэтому ни CORE, ни UI acceptance не объявляются проверенными.
- Старые successful runs на SHA `f52d74...` / `eb30caf...` не доказывают новые lifecycle/catalog/fixture изменения.

## 9. Границы изменений

- Изменялась только CORE-ветка `saas/w4-product-foundation`.
- UI-frontend, Coordination и main не изменялись.
- PR #127 остаётся Open / Draft / Unmerged.
- Не выполнялись merge, rebase, deployment, staging/production DDL, real Tenant mapping, live billing, provider enablement или customer onboarding.
- CORE продолжает независимую backend-разработку; UI dependencies передаются отдельными handoff-файлами.

## 10. Следующие действия

1. UI: продолжить consumer work для pending Tenant queue по `CORE-UI-004`, фиксируя CORE SHA.
2. CORE/UI: получить CI на актуальных SHA; не переносить результаты со старых commits.
3. Владелец: отдельно решить, разрешены ли synthetic Tenant/Workspace/User identities для authenticated UI fixture. До этого fixture остаётся disabled.
4. После owner approval — запускать fixture только на локальном/disposable `aiws_audit` и затем выполнять authenticated UI acceptance.
5. CORE продолжает независимые задачи W-4; при новых API/DTO/permission changes создаёт новые уникальные CORE-UI handoffs.


## Addendum — bigint-safe pending Tenant DTO and owner approval gate

После первоначальной записи контракта CORE внёс две уточняющие правки:
- `generationEpoch` в pending Tenant DTO возвращается как decimal string, а не JavaScript number, чтобы не терять точность PostgreSQL BIGINT; handoff CORE-UI-004 и тест обновлены.
- UI audit fixture теперь дополнительно требует `AIWS_TEST_FIXTURE_OWNER_APPROVED=1`. Это технический safety gate, а не замена решению владельца. Fixture остаётся заблокированным и не запускался.

Последний code SHA CORE для pending Tenant DTO: `a9e7c4d393f5ca6124a5d52bc0a04ae91aac5f35`. Последний UI branch HEAD `019788a5b4c294ce9e3b6d924c08763be708d60e` добавляет только исправление ссылки на CORE workflow SHA в документации относительно UI runtime code HEAD `076ae3d22cb5ef00748259818783513e34d3fd52`.

Ни CI, ни authenticated UI fixture не объявляются успешными на основании этих документационных уточнений.


## Addendum — independent CORE workstream and additional UI boundary

Перечитан актуальный `W4_IMPLEMENTATION_STATUS.md`. Независимая CORE работа продолжается; она не должна ждать UI или merge PR #127. При этом основные коммерческие/AI rollout gates остаются открытыми: TC/TAC/TM adapter, OAD-03/OAD-08/OAD-10 approvals, real Tenant mapping, OAD-05, provider-attempt reconciliation и TC-W4-001. Не подключать эти механизмы в production path и не обходить owner gates.

Для уже существующего SaaS AI assistant runtime/definition boundary добавлен отдельный handoff:
- `docs/coordination/handoffs/inbox/CORE-UI-007.md`;
- source CORE SHA: `d37405d5a9d9f892deabb24eb7cf6e33381c5555`;
- only `maxInputChars`, `maxImages`, `maxAttachments` are effective assistant limits;
- `quality` / `maxCostMinor` are not active controls and are rejected for new definitions;
- `crmPermissions` references do not grant access; CRM-class tasks remain `forbidden` until a separate Tenant-scoped grant registry and operation-level authorization adapter exist;
- no UI implementation was performed by CORE.

This handoff is an additional UI dependency, not a change to the agreed UI-CORE-001…005 sequence.
