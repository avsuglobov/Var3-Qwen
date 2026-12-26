# DESIGN / UI-BASELINE-001 — аудит интерфейса и UI handoff

- **Task ID:** UI-BASELINE-001
- **Роль:** DESIGN / UI-FRONTEND — frontend architecture, UX, navigation, responsive и accessibility
- **Статус:** READY FOR COORDINATOR REVIEW; не является owner acceptance и не разрешает реализацию
- **Дата:** 2026-12-26
- **Рабочая ветка:** design/UI-BASELINE-001
- **Исходная база / inspected product SHA:** 338685f285629ebe1a45ffdf2e6877d0f839a65e
- **Coordination HEAD при старте и проверке:** 6b83a8d686072b408d6c4b8d93e6a75a955fbb7e
- **Task branch HEAD до handoff:** 338685f285629ebe1a45ffdf2e6877d0f839a65e
- **CORE task branch:** core/STORAGE-001, HEAD cbacf7872fe10ba82bc70a31e2894c20f6ccdf89
- **CORE report:** docs/coordination/handoffs/inbox/CORE-STORAGE-001.md, blob 76a29c3dc27cbcae1fd4251a17395be96a5a8054
- **Roadmap blob:** 8ce15d5c4b121472ab761c5521efaa4f474e6174
- **Mandatory gate blob:** 1d8da1c0b837344b87f52a8aa5352f3b2a56cd20
- **Task prompt blob:** c09b2c34bcc6d7ad02bc1006185be51456a72d7d
- **Результирующий файл:** docs/coordination/handoffs/inbox/DESIGN-UI-BASELINE-001.md

## 1. Executive summary

**Оценка UI: KEEP WITH GAPS.** В main уже находится полноценная legacy-продуктовая оболочка и набор рабочих модулей, а также частичные SaaS-поверхности Tenant/Workspace, Platform Operator и Support. Повторно переносить или переписывать существующий App Shell и legacy CRM/Agents/Tasks/Knowledge UI не требуется.

**Полная SaaS UI готовность: NO-GO / NOT VERIFIED.** Основные пробелы — отсутствие Tenant registration и Tenant membership management UI; отсутствие SaaS Import и SaaS AI consumers; неполный Support lifecycle; не включённые в обычную навигацию Support и Platform Operator; не подтверждённая authenticated browser acceptance на текущем main; незакрытые Storage/API/Auth/Tenant/Authorization gates.

Отдельно обнаружено два frontend acceptance риска:
1. AuthGate возвращает режим open, пока GET /api/auth/status ещё не завершился успешно. Серверные API guards остаются обязательной защитой; это не доказывает обход авторизации, но может давать кратковременный показ shell и ранние запросы данных до решения AuthGate.
2. WorkspaceSwitcher не имеет sequence/version guard для результатов discovery, тогда как PendingTenantsView использует request sequence. Риск позднего ответа/смены контекста требует отдельной проверки; воспроизведение в рамках read-only аудита не выполнялось.

## 2. Baseline и preflight

### 2.1 Live refs

| Ref | SHA / результат | Проверка |
|---|---|---|
| main | 338685f285629ebe1a45ffdf2e6877d0f839a65e | Live product baseline |
| design/UI-BASELINE-001 | 338685f285629ebe1a45ffdf2e6877d0f839a65e | Compare с main: identical, 0 ahead / 0 behind до публикации этого handoff |
| Coordination | 6b83a8d686072b408d6c4b8d93e6a75a955fbb7e | Live Coordination HEAD |
| core/STORAGE-001 | cbacf7872fe10ba82bc70a31e2894c20f6ccdf89 | 1 commit ahead main; добавлен только CORE-STORAGE-001.md |
| Merge base Coordination/main | 749a4048ad5149a409767a757aa6336c1cc1f78d | Истории разделены; Coordination не объединять с main |

Старые постоянные refs UI-frontend и saas/w4-product-foundation не являются текущими рабочими ветками. CORE/UI — роли. Продуктовая база — main; task branches — короткоживущие.

### 2.2 Прочитанные обязательные документы

Прочитаны актуальные Coordination:
- AGENT_MANDATORY_GATE.md, MASTER_DEVELOPMENT_ROADMAP.md, PROMPT_DESIGN_UI_BASELINE_001.md;
- README.md, AI_TEAM_MODEL.md, PROJECT_NEXT_STEPS.md, BRANCH_SYNC_MATRIX.md, BASELINE.md;
- WORKSTREAMS.md, INTEGRATION_CONTRACTS.md, HANDOFF_REGISTER.md, DECISIONS.md, BLOCKERS.md, INTEGRATION_STATUS.md, MIGRATION_REGISTER.md, UI_INVENTORY.md, HANDOFF_TEMPLATE.md;
- связанные UI/CORE comprehensive reviews, UI/API consumer inventory и CORE-UI handoffs.

Корневой AGENTS.md в main также прочитан. Обязательные запреты соблюдены: только чтение кода/тестов/документов; никаких изменений product code, tests, workflows, config, infrastructure, migrations, общих Coordination реестров, merge/rebase/cherry-pick или fixture execution.

### 2.3 CI и acceptance evidence

- GitHub Actions CI run 51963329356 на exact main SHA 338685f285629ebe1a45ffdf2e6877d0f839a65e: completed / success; 4/4 check-runs success — quality/tests/AI eval/build, security E2E R4/R4b/R5, entitlement projection PostgreSQL 16 и PostgreSQL 17.
- Это подтверждает только включённые в этот workflow автоматические проверки на указанном SHA. Это не authenticated SaaS browser acceptance, не визуальная приёмка и не multi-instance/production acceptance.
- docs/audits/CORE_UI_ACCEPTANCE_PLAN_20261226.md прямо обозначает план как PLAN; сценарии APP/AUTH/FLOW/TEN/LIFE/PLAN/AI/SEC/REL стартуют со статусом NOT RUN.
- Исторический UI audit run 51763294988 был на старом UI branch SHA 5050e45eab039ec781b88089bb0388fc4f1c903b. Его PASS нельзя переносить на текущий main SHA.
- В рамках UI-BASELINE-001 локальные тесты, Playwright, build, скриншоты, axe и fixtures не запускались.

## 3. Карта маршрутов и навигации

### 3.1 App routes

В web/app/(app) обнаружены следующие области:
- overview, dialogs, crm, agents, tasks, storage, analytics;
- supply, training, integrations, settings;
- leads, docs, calendar, team, help — legacy routes / вкладки / redirects;
- support;
- platform/tenants.

Вне app shell присутствуют public route groups book, pay, rate и widget. Этот аудит фиксирует наличие маршрутов и UI consumers, но не подтверждает сквозную приёмку каждого public flow.

### 3.2 Навигация

web/lib/nav.ts:54–84 содержит две группы и 11 пунктов: 7 основных и 4 в «Ещё». Тест web/tests/nav.test.ts проверяет состав, порядок и наличие страниц.

App Shell в web/components/layout/app-shell.tsx:37–67 содержит skip link, focus target main, desktop sidebar, mobile drawer, нижнюю mobile tabbar и safe-area padding; также корневой inert механизм для скрытого Radix dialog background.

**Наблюдение:** /support и /platform/tenants имеют страницы, но не входят в NAV_GROUPS. Для Support требуется owner/product decision о размещении. Для Platform Operator скрытая навигация может быть намеренной — это не следует автоматически считать дефектом; необходимы прямой URL/role acceptance и понятный entry point для уполномоченных операторов.

### 3.3 Существующие поверхности — не новые пакеты переноса

- CRM, Leads, Documents, Calendar, Tasks, Agents, Knowledge/Storage, Integrations, Settings уже имеют legacy UI и маршруты.
- Старые маршруты leads/docs/calendar/team не следует заново создавать как отдельные новые модули без проверки redirect/tab behavior.
- Наличие legacy страницы не означает, что её data scope, permissions и DTO уже соответствуют SaaS Tenant/Workspace модели.

## 4. Реальные пользовательские сценарии

| Сценарий | Фактическая UI поверхность | Статус аудита |
|---|---|---|
| Account bootstrap/login/PIN/TOTP/logout | AuthGate, useAuthStatus/useLogin/useLogout/useBootstrapAdmin | Частично реализовано; authenticated session lifecycle acceptance NOT RUN |
| Tenant registration | Отдельный UI consumer не найден; POST /api/tenants/register существует на сервере | ABSENT / DEFER |
| Platform approval | /platform/tenants, PendingTenantsView: list/search/cursor/refresh/confirm activation | UI consumer есть; обычная навигация и browser acceptance не подтверждены |
| First Workspace / additional Workspace | WorkspaceSwitcher: discovery, selection, create first/additional, switch | UI consumer есть; runtime race/role acceptance NOT RUN |
| Tenant membership administration | Отдельный Tenant-scoped invite/role/revoke/transfer UI не найден | ABSENT / BLOCKED |
| Roles/permissions | Legacy account-role UI и server-derived capability hints | Частично; UI visibility не является authorization |
| Support | Создание обращения, список/история, SLA projection, incidents/components, saved notifications | Ограниченный read/intake; полный operations lifecycle отсутствует |
| SaaS Import | Legacy Leads ImportCard | SaaS onboarding import-job UI consumer не найден |
| SaaS AI | Legacy Agents/AI chat/traces | SaaS AI product-block consumer не найден |
| CRM/Leads | Legacy CRM/Leads surfaces | Tenant isolation и role scope в UI не приняты сквозным тестом |
| Tariffs/quotas/commercial | Legacy settings/billing-related UI | Полноценный Tenant-scoped SaaS plan/quota/commercial journey не подтверждён |

### 4.1 Auth и session

- web/components/system/auth-gate.tsx:22–43 реализует useAuthGateMode; формы login/PIN/TOTP и setup находятся в том же файле.
- web/lib/api/hooks.ts:551–570 и 607–612 — consumers GET /api/auth/status, POST /api/auth/login, POST /api/auth/bootstrap и POST /api/auth/logout.
- Bootstrap создаёт первого account administrator; это не Tenant registration.
- **Finding UI-AUTH-01 (P1):** выражение в auth-gate.tsx:43 возвращает open, если status.data ещё отсутствует и query ещё не завершился. Следует проверить поведение при медленном/ошибочном status request и исключить нежелательный shell/data flash. API guards должны оставаться authoritative; не ослаблять их ради UX.
- Полный браузерный сценарий login → reload restore → expiry/401 → relogin → logout на одобренной test identity не подтверждён.

### 4.2 Tenant / Workspace

- web/components/layout/workspace-switcher.tsx:65–91 — GET /api/workspaces, lifecycle projection и выбор Workspace.
- :96–117 — POST /api/workspaces/switch.
- :121–147 — POST /api/tenants/first-workspace либо POST /api/workspaces; кнопки ограничены server capability projection, сервер должен повторно авторизовать mutation.
- web/app/api/workspaces/route.ts:13–35 — server discovery и lifecycle context; этот route является источником UI lifecycle projection.
- web/lib/workspace-selection.ts и web/tests/workspace-selection.test.ts покрывают четыре pure-state cases: explicit selection, valid active, stale active и legacy empty.
- **Finding UI-WS-01 (P1):** WorkspaceSwitcher.load() не содержит request sequence / stale-response guard (workspace-switcher.tsx:65–91). Текущий код не доказывает, что поздний ответ предыдущего контекста не сможет перезаписать отображаемое состояние при повторной загрузке/внешней смене session context. Это risk to verify, а не воспроизведённый дефект.
- Acceptance proposal: тестировать поздний ответ старого запроса, смену Workspace из другой вкладки, неизвестный/missing context, revoked membership, session expiry и очистку старых Tenant/Workspace данных. Не выбирать default/первый Workspace автоматически.
- Не использовать capabilities как разрешение на действие; серверная проверка обязательна.

### 4.3 Platform Operator

- web/components/platform/pending-tenants-view.tsx:75–117 — GET /api/platform/tenants/pending, sequence guard, response validation, paging/search states.
- :164–205 — activation mutation с POST /api/platform/tenants/{id}/activate и обработкой результата.
- web/app/(app)/platform/tenants/page.tsx — отдельная route page; API route использует strict Platform Operator guard (web/app/api/platform/tenants/pending/route.ts:4–12).
- UI различает 401/403/validation/rate-limit/unavailable; есть loading/empty/error/list/search/pagination/confirmation.
- Отсутствие ссылки в NAV_GROUPS — owner decision, не основание расширять права или добавлять account-admin shortcut.

### 4.4 Support

- web/components/support/support-view.tsx:231–260 — GET /api/saas/product-blocks/support и локальные loading/error/refresh/response validation states.
- :265–305 — POST create ticket с subject/description/priority/category.
- UI показывает tickets, history, SLA projection, public incidents/components, saved in-app notifications.
- UI явно показывает notificationDispatchEnabled=false (примерно :373–377); не обещает автоматическую доставку email/webhook. SLA business calendar может иметь deferred projection; не обещать календарный расчёт, пока contract status остаётся deferred.
- Не найдено UI consumers для ticket transition/assignment/priority/first-response/comment, subscription management или notification read/ack.
- Support page не включена в NAV_GROUPS; отдельного Support component test и Support/Platform browser E2E в текущем web/tests и web/e2e inventory не обнаружено.

## 5. UI → API → DTO / error / state matrix

| UI consumer | Endpoint / method | Фактически используемые поля / действия | Ошибки и UI state | Ограничения |
|---|---|---|---|---|
| AuthGate hooks | GET /api/auth/status | mode, unlocked, user; setupCodeRequired | pending/success/error; login/setup/PIN/TOTP | Account auth, не Tenant membership |
| AuthGate hooks | POST /api/auth/login, /logout, /bootstrap | login/password/PIN/TOTP; ok; cookie управляется сервером | mutation pending/error/success | Bootstrap — account setup; no automatic retry |
| WorkspaceSwitcher | GET /api/workspaces | workspaces[].id/name, activeWorkspaceId, context.kind/status/role/capabilities | loading/ready/error, pending approval, no workspace, selection required, stale, unavailable, ambiguous | Серверная capability — только UI hint |
| WorkspaceSwitcher | POST /api/workspaces/switch | workspaceId; UI проверяет response.ok и reload | busy/error/reload | Mutation timeout может быть ambiguous; автоматический retry не добавлять |
| WorkspaceSwitcher | POST /api/tenants/first-workspace | name; UI проверяет response.ok и reload | busy/error/reload | Active Tenant Admin и epoch проверяются сервером |
| WorkspaceSwitcher | POST /api/workspaces | name; UI проверяет response.ok и reload | busy/error/reload | Не утверждать idempotency/replay без endpoint-specific contract |
| PendingTenantsView | GET /api/platform/tenants/pending | limit=20, q, after; items, nextCursor, hasMore | loading/empty/list/search/pagination/401/403/400/429/5xx/network | Independent Platform Operator grant |
| PendingTenantsView | POST /api/platform/tenants/{id}/activate | tenant ID; UI ожидает успешное подтверждение и обновляет список | confirmation/busy/error/409 refresh | No UI browser acceptance |
| SupportView | GET /api/saas/product-blocks/support | tickets/events/SLA/incidents/components/updates/subscriptions/notifications/dispatchEnabled | loading/refresh/error/empty/list/detail/filter | Tenant-scoped API; no component test |
| SupportView | POST /api/saas/product-blocks/support | subject/description/priority/category; response id/status | validation/busy/success/ambiguous network notice | No idempotency key in UI; не повторять автоматически |
| Legacy REST hooks | /api/collections/{leads,conversations,documents,onboarding,tasks,calendar-events,notifications,agents,courses,certificates,emails,workflows,invoices,tg-messages,...} | Legacy collection DTOs via Api repositories | ApiError through REST adapter for these hooks | Не считать SaaS product-block API |
| Legacy Leads importer | POST /api/collections/leads/batch | batch leads, returned items | importer mapping/preview/result | Не SaaS import-job flow |
| Legacy Agents/AI | /api/collections/agents*, /api/ai/* | legacy Agent/chat/trace fields | legacy page/hook states | Не consumer GET /api/saas/product-blocks/ai |

### 5.1 Shared API error handling

- web/lib/api/types.ts:7–33 — ApiErrorCode (27 codes) и ApiError {code, detail?, retryAfterMs?}.
- web/lib/api/error-catalog.ts:4–45 — canonical status map; неизвестный HTTP 409 fallback сейчас duplicate.
- web/lib/api/rest-adapter.ts:25–49 — известный body.code сохраняется; fallback используется при отсутствующем/неизвестном code; message/detail/Retry-After парсятся; network rejection становится unavailable.
- Known body.code не проверяется на соответствие canonical HTTP status. Это оставляет риск неверной классификации при несовместимой паре code/status.
- retryAfterMs — metadata; сам по себе не запускает retry. web/components/providers.tsx:6–9 задаёт query retry=false и refetchOnWindowFocus=false.
- WorkspaceSwitcher, PendingTenantsView и SupportView используют direct fetch и собственные локальные error mappers, а не единый ApiError consumer path. Нужна единая политика отображения, но не менять error contract односторонне.
- API error semantics / unknown 409 / code-status mismatch относятся к P0-D Shared API contract gate, не к самостоятельному UI-only исправлению.

## 6. Mock-only, placeholders и незавершённые потоки

1. Legacy UI и REST collection API — реально существующие consumers, но они не доказывают SaaS Tenant-scoped semantics для всех экранов.
2. Legacy Leads import через /api/collections/leads/batch — не onboarding import job. SaaS import job UI consumer не найден.
3. Legacy Agents/AI — не SaaS AI assistant list/detail/editor. GET /api/saas/product-blocks/ai consumer в UI code search не обнаружен.
4. Tenant registration endpoint существует, но UI flow не найден. Не переиспользовать AI onboarding wizard или account bootstrap как регистрацию Tenant.
5. /settings и /team не доказывают Tenant membership lifecycle; не подменять им invite/role/revoke/ownership transfer.
6. В Support UI честно отображается выключенная notification dispatch; не имитировать delivery/read-ack/SLA escalation.
7. Не обнаружено подтверждения полноценного Tenant-scoped тарифного/квотного UI на текущем main. Не добавлять неподтверждённые лимиты/цены/провайдеры/модели.

## 7. Responsive, accessibility и design-system evidence

### Подтверждено исходниками
- App Shell: skip link, focusable main, desktop sidebar, mobile drawer, mobile tabbar, safe-area bottom padding, inert handling при aria-hidden — app-shell.tsx:37–67.
- Support UI использует responsive layout classes, semantic sections, labels, status/alert messages и min-height controls — support-view.tsx:352–450 и далее.
- Platform queue использует Dialog confirmation, labels, role=status/alert, loading и paging controls — pending-tenants-view.tsx.
- Dialog/Sheet компоненты основаны на Radix UI; UI использует design tokens/classes, а package scripts содержат check:colors.

### Не подтверждено на текущем main SHA
- Полная визуальная проверка light/dark × mobile/tablet/desktop для SaaS routes.
- Фактическая работа Support и Platform routes на телефонах, клавиатуре и screen readers.
- Manual VoiceOver/NVDA и физические iOS/Android устройства.
- Axe/browser acceptance Support и Platform.
- Полная keyboard journey для Tenant lifecycle, Workspace switch, Support и Platform.

web/e2e/a11y.check.mjs:12 содержит route list из 18 legacy страниц; /support и /platform/tenants в нём отсутствуют. web/e2e directory не содержит support/platform browser check. web/tests содержит backend route tests для Platform и Support, но отдельные SupportView/PendingTenantsView component tests не обнаружены. Pure Workspace selection tests не заменяют React/network race acceptance.

### Fixture safety — BLOCKED / DO NOT RUN
web/e2e/lib/audit-fixture.mjs:13–38 выполняет TRUNCATE ... CASCADE и удаляет локальный .data; :51–56 и далее напрямую вставляет synthetic Tenant, mapping, membership и Platform Operator grant. web/e2e/a11y.check.mjs:20–28 вызывает reset/provision fixture до браузерной проверки.

Эту fixture в рамках UI-BASELINE-001 не запускали. Не запускать её на shared/remote/staging/production или неизвестной DB. До отдельного redesign и письменного safety approval считать текущий UI fixture DO NOT RUN. Успешный общий CI не отменяет этот запрет.

## 8. Ограничения и системные зависимости

### CORE / architecture gates
- **P0-E Storage — BLOCKED.** CORE handoff STORAGE-001 (branch HEAD cbacf7872fe10ba82bc70a31e2894c20f6ccdf89) описывает process-local mirrors, write-behind, риск stale reads/lost updates, blob GC/search consistency и отсутствие доказанного PostgreSQL PITR restore. Это архитектурный анализ, не reproduced incident и не owner-approved ADR. UI не должен обещать multi-instance consistency/durability.
- **P0-D Shared API — CONTRACT-FIRST.** Нужны согласованные DTO/error/status/409/idempotency/retry и consumer acceptance.
- **P0-A Auth/Session — REWORK.** Нужны shared session authority, cross-instance visibility, expiry/revoke/rotation acceptance.
- **P0-B Tenant/Workspace — REWORK/BLOCKED.** generation_epoch invariant должен быть доказан на каждом protected request/mutation/switch/API-key/provisioning path.
- **P0-C Authorization — REWORK.** Нужна route × method × principal × scope × permission matrix и runtime negative tests.
- **P0-UI — NOT VERIFIED.** Authenticated browser journeys, responsive/device, keyboard/screen-reader acceptance на одобренных identities.

### Существующие CORE/UI handoffs для перепроверки координатором
- CORE-UI-003 — Workspace lifecycle projection.
- CORE-UI-004 — Platform Operator pending queue.
- CORE-UI-007 — Support delivery/read-ack/SLA/escalation.
- CORE-UI-008 — API HTTP 500 test expectation correction.
- CORE-UI-009 — SaaS AI capability projection.
- UI-CORE-001…004 — исторические UI requests; после merge требуется сверить с live main и пометить ACTIVE / SUPERSEDED / CLOSED.

Эти ID — источники истории/контрактной перепроверки, а не автоматическое подтверждение их текущего открытого статуса. Новые отдельные CORE requests в рамках этого read-only handoff не создавались; coordinator назначает новые IDs после triage.

## 9. Ограниченный UI backlog

Приоритеты ниже — рекомендации UI по очередности и риску. Они не являются разрешением на реализацию. Roadmap gate order остаётся обязательным: Storage first; API contracts параллельно; затем Auth → Tenant/Workspace → Authorization → authenticated UI acceptance; после этого P1 SaaS journeys.

### P0 — обязательные UI/acceptance условия перед SaaS UI admission

| ID | Finding / scope | Acceptance criteria |
|---|---|---|
| UI-BL-001 | AuthGate initial status handling | На slow/error status response shell не показывает пользовательские данные до корректного auth decision; 401/403 сохраняют fail-closed API behavior; login/PIN/TOTP/setup и logout проверены в browser на approved identity. |
| UI-BL-002 | Workspace context freshness | Старый/поздний GET /api/workspaces response не перезаписывает новый context; неизвестный/missing context fail-closed; stale/revoked Workspace не вызывает fallback; кэш/данные прежнего Tenant очищены. |
| UI-BL-003 | Shared error contract consumer acceptance | UI и CORE согласовали 409 fallback, code/status mismatch, message/detail/Retry-After; mutation retries остаются endpoint-specific; consumer tests покрывают unknown/empty/non-JSON/known-code cases. |
| UI-BL-004 | Authenticated SaaS browser acceptance | Approved test identities/roles; login/reload/logout/expiry, Tenant lifecycle, Workspace switch, direct URL denial, cross-scope negative tests; evidence привязан к exact SHA. |
| UI-BL-005 | UI fixture safety | Старый TRUNCATE/direct-SQL fixture не запускается; новый isolated harness проверяет DB name/host/opt-in before destructive actions, lifecycle-driven identities и scoped cleanup; отдельное owner approval. |

### P1 — продуктовые SaaS journeys после P0 gates

| ID | Пакет | Acceptance criteria |
|---|---|---|
| UI-BL-006 | Tenant registration | Отдельный UI flow для POST /api/tenants/register: validation, pending state, 202/200 replay, conflict, ожидание approval; без Workspace до подтверждённой активации. |
| UI-BL-007 | Tenant membership governance | Tenant-scoped member list/invite/role change/revoke/transfer только после подтверждённого CORE contract; own/team/org scope и audit; серверные negative tests. |
| UI-BL-008 | Platform Operator surface | Owner-approved entry point; direct URL + non-operator denial; activation race/revocation; paging/search/keyboard/mobile acceptance. |
| UI-BL-009 | Support operations | Ticket transition/assign/priority/comment/first-response; notification subscriptions/read-ack; delivery status; SLA business calendar/escalation — только по реально реализованным contracts. |
| UI-BL-010 | SaaS Import | Upload/parse/mapping/validation/job progress/paginated row outcomes/replay/recovery; Tenant Admin/member separation; no reuse of legacy Leads import. |
| UI-BL-011 | SaaS AI | Tenant-scoped assistant/source/version list/detail/create/publish/disable using exact DTO/capabilities; no provider/model/secret controls until catalog contract. |
| UI-BL-012 | CRM/Leads SaaS scope | Confirm Tenant/Workspace visibility and role scopes for list/search/create/import/export; keep legacy API compatibility distinct. |
| UI-BL-013 | Tenant settings/plans/quotas | Tenant-scoped organization/membership/plan/usage/quotas only after owner-approved commercial rules and CORE contracts; do not invent numeric limits. |

### P2 — polish и дальнейшая UX консистентность

| ID | Пакет | Acceptance criteria |
|---|---|---|
| UI-BL-014 | Navigation discoverability | Решение владельца о Support placement и privileged Platform Operator entry; keyboard/mobile parity. |
| UI-BL-015 | Responsive/a11y matrix | Light/dark × 360/390/430/768/1024/1440; axe; keyboard; VoiceOver/NVDA; physical iOS/Android; include Support/Platform/SaaS journeys. |
| UI-BL-016 | Direct-fetch error consistency | Общая презентация error states для Workspace/Platform/Support без изменения server semantics; tests для 401/403/409/429/5xx/network/invalid DTO. |
| UI-BL-017 | Legacy/SaaS boundary labels | Внутренне и в UX чётко разделить legacy Agents/Import/CRM от SaaS product-block flows; не создавать ложное впечатление, что legacy функции уже Tenant-scoped. |

## 10. Связь с Master Development Roadmap

| Roadmap stage/gate | UI result / dependency |
|---|---|
| Этап 0 — Baseline / Gate 0 | Этот handoff закрывает UI discovery output, но общий Gate 0 также требует CORE STORAGE-001 review, QA/Security independent observations и owner decisions. |
| Этап 1 — SaaS Foundation hardening | P0-E Storage, P0-D API, P0-A Auth, P0-B Tenant/Workspace, P0-C Authorization — prerequisites. |
| Этап 2 — AI Core | UI AI controls зависят от Tenant-scoped provider/model catalog, secret lifecycle, usage/metering contracts; сейчас SaaS AI UI consumer отсутствует. |
| Этап 3 — Knowledge & Memory | Tenant-scoped knowledge sources, ownership, indexing, delete/rebuild и permissions требуют durable Storage/object/search design. |
| Этап 4 — AI Agents & Automation | SaaS assistant/version/publish UI не подменять legacy Agents; CRM tasks остаются disabled до подтверждённого server capability. |
| Этап 5 — Commercial & Plans | Tenant plan, quotas, invoices, usage/credits и payments не проектировать без утверждённых commercial rules и CORE contracts. |
| Этап 6 — Visual Builder & Extensions | В текущем main нет подтверждённого полного visual builder/marketplace UI; не включать в текущий implementation backlog без отдельного contract/design task. |
| Этап 7 — Production readiness | Нужны multi-instance Storage, backup/PITR, monitoring, auth/session, tenant isolation и browser/device acceptance; текущий UI handoff не закрывает production gate. |

## 11. Проверено / не запускалось / неизвестно

### Выполнено
- Live SHA и compare main/task/Coordination/CORE task branch.
- Полное чтение обязательных Coordination docs, task prompt и root AGENTS.md.
- Read-only route/navigation inventory.
- Read-only review ключевых UI consumers, API adapters/types/error catalog и относящихся тестов.
- Сверка с CORE STORAGE-001 handoff и CORE_UI_ACCEPTANCE_PLAN.
- Подготовка приоритизированного backlog и acceptance proposals.

### NOT RUN
- npm install/build/typecheck/lint/Vitest.
- Playwright E2E, authenticated browser flows, screenshots, axe.
- PostgreSQL tests, fixtures, migrations, database operations.
- VoiceOver/NVDA, физические iOS/Android device checks.
- Production/staging/shared-environment checks.

### UNKNOWN / NOT VERIFIED
- Реальное поведение текущего main в браузере на одобренной Tenant/Workspace identity.
- AuthGate visual flash impact при задержке auth status.
- Workspace late-response behavior в multi-tab/context-change scenario.
- Полная route × role × permission acceptance.
- SaaS Support operations delivery/read-ack/SLA escalation.
- SaaS AI/Import end-to-end UI/API consumer readiness.
- Visual/responsive/device/a11y acceptance новых SaaS surfaces.

## 12. Изменения и итог

- **Изменённые файлы:** только этот аналитический handoff.
- **Product code/tests/workflows/config/infrastructure/DB:** не изменялись.
- **Coordination:** не изменялась.
- **CORE:** не изменялся.
- **Tests/CI/fixtures:** не запускались из этой задачи.
- **Merge/rebase/cherry-pick/PR:** не выполнялись.
- **Рекомендация:** KEEP App Shell and useful legacy modules; NO-GO для полной SaaS UI admission до закрытия P0-E/P0-D/P0-A/P0-B/P0-C/P0-UI; P1 journeys запускать отдельными vertical slices после соответствующих gates.
- **Owner decisions required:** Storage topology/durability/region/RPO-RTO; Support/Platform navigation; Tenant onboarding and membership UX; commercial plans/quotas; approved test identities and fixture safety.

Этот handoff фиксирует фактическое состояние main@338685f285629ebe1a45ffdf2e6877d0f839a65e. Рекомендации и acceptance proposals не являются owner decisions или разрешением на реализацию.
