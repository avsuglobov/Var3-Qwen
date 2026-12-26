# UI-P0-PACKAGE-DECOMPOSITION-RESULT

**Роль:** UI — Frontend Architecture and Product Interface  
**Дата:** 2026-12-26  
**Тип:** read-only source review и декомпозиция UI-пакетов  
**Статус:** карта подготовлена; реализация и перенос не начинались.

## 1. Резюме для владельца

**P0 UI packages можно декомпозировать и готовить к подключению, но перенос пока NO-GO.** Порядок зависимостей: shared API/error contract → auth/session boundary → Tenant/Workspace context → authorization-aware UI states → SaaS shell/navigation → продуктовые consumers.

Это не означает, что все P0-пакеты должны переноситься одним большим набором. Каждый пакет должен проходить собственную контрактную проверку и acceptance. Общие файлы требуют единого contract-first процесса.

Главные факты:
- В UI branch есть login/session gate и legacy user management, но это не полноценная Tenant registration UI и не Tenant membership administration.
- Workspace selector уже потребляет CORE lifecycle projection и capabilities. UI использует их только для представления доступных действий; сервер обязан повторно проверять полномочия.
- Platform Operator queue и Support page существуют, но не включены в NAV_GROUPS; прямые URL не доказывают завершённость сценариев.
- GET /api/saas/product-blocks/ai существует в CORE, но в UI branch не найден consumer. /agents — legacy AI surface, а не SaaS AI editor.
- Legacy Leads import использует /api/collections/leads/batch; SaaS import job flow находится в отдельном onboarding product block и UI его не потребляет.
- На точных проверенных UI SHA есть успешный static CI; authenticated Tenant/Workspace UI E2E и полноценная визуальная/mobile/device приёмка не подтверждены.
- В CORE request resolver resolveTenantRequestContext не сравнивает scope_generation_epoch с generation_epoch, хотя lifecycle projection epoch учитывает. Это отдельный CORE security gate; UI не может исправить его клиентской логикой.
- Текущий CORE implementation status говорит, что W-4 остаётся in progress / not production-ready / not approved for merge, а SaaS routes не переключены на Transaction Manager.

**Не переносить старые UI/CORE ветки целиком и не считать этот документ разрешением на merge, rebase, cherry-pick, route admission или изменение main.**

## 2. Проверенные refs и источники

Репозиторий: avsuglobov/Var3-Qwen.

| Источник | Проверенный HEAD | Назначение |
|---|---|---|
| main | 2f3c312d6f779d6f13e76c212ec8cbb24e721d2f | baseline |
| UI-frontend | a424e2173cd90da873e426a7138dd3c6534d2456 | UI source |
| saas/w4-product-foundation | d9167b182e7834b15c46ec067194581534ce6164 | CORE source |
| Coordination | 4795722017f3085f9e5d84c77263462a0a925b45 | coordination rules / handoffs |

PR #127: Open, Draft, unmerged; head CORE SHA d9167b182e7834b15c46ec067194581534ce6164, base main. Владелец ранее разрешил branch-level разработку/проверку UI против CORE с фиксацией SHA, но запретил объединение PR #127 и изменение main без отдельного разрешения.

### Divergence
- main → UI-frontend: 186 ahead / 20 behind; 75 changed files; merge base 5adcc7090e6a0f963cb397783fe535b463f42b52.
- main → CORE: 914 ahead / 309 behind; 206 changed files; merge base f3fb58b90bc5a513e9cfc896a6511fcfeb835f51.
- Ветки diverged. Массовое объединение веток не является безопасной стратегией переноса.

### Coordination документы прочитаны перед задачей
README.md, WORKSTREAMS.md, INTEGRATION_CONTRACTS.md, HANDOFF_REGISTER.md, DECISIONS.md, BLOCKERS.md, INTEGRATION_STATUS.md, BASELINE.md, три inventory register и предыдущий UI inventory review report.

**Ограничение глубины:** построчно проверены перечисленные ниже ключевые UI consumers, API routes, типы, тесты, workflow и handoff/design documents. Это не заявление о построчном аудите всех 186 UI-only commits или всех 914 CORE-only commits.

## 3. CI / проверки — что реально подтверждено

### UI static acceptance
- Run: https://github.com/avsuglobov/Var3-Qwen/actions/runs/51915488002
- Workflow: UI W-4 static acceptance
- Tested SHA: a424e2173cd90da873e426a7138dd3c6534d2456
- Conclusion: **success**.
- Подтверждённые job steps: npm ci, TypeScript, ESLint, полный Vitest suite, focused Workspace selection tests, color-token checks, production build.
- Workflow summary явно оставляет outstanding: responsive screenshots, authenticated Tenant/Workspace E2E, physical-device review, VoiceOver/NVDA.

### CORE PostgreSQL acceptance
- Run: https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943963388
- Workflow: W-4 TC/TX PostgreSQL acceptance (PG16/PG17)
- Tested SHA: d9167b182e7834b15c46ec067194581534ce6164
- Conclusion: **success** на PostgreSQL 16 и 17.
- Включает Greenfield Tenant lifecycle, W-4 product-block/entitlement contracts, TC/TX/RLS и identity bridge на disposable workflow clusters.
- Не доказывает authenticated UI browser acceptance, визуальную приёмку, production route admission или multi-instance storage consistency.

PR companion run https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943971694 UI-аудит имеет skipped, это не PASS.

В рамках настоящей задачи ни тесты, ни workflow, ни browser E2E, ни fixture не запускались.

## 4. Карточки P0 UI-пакетов

### P0-01 — Shared API Consumers / DTO / Error boundary

**Назначение:** единая UI граница для чтения/изменения данных, DTO, нормализации HTTP ошибок и retry hints. Фундамент для всех последующих consumers.

**Текущий статус:** REWORK / CONTRACT ALIGNMENT REQUIRED; реализация есть, но две версии общего контракта расходятся.

**Источник:** UI UI-frontend@a424e2173cd90da873e426a7138dd3c6534d2456; CORE saas/w4-product-foundation@d9167b182e7834b15c46ec067194581534ce6164.

**Файлы UI:**
- web/lib/api/types.ts
- web/lib/api/error-catalog.ts
- web/lib/api/rest-adapter.ts
- web/lib/api/index.ts
- web/lib/api/hooks.ts

**Связанные CORE файлы:**
- web/lib/api/types.ts
- web/lib/api/error-catalog.ts
- web/lib/api/rest-adapter.ts
- web/lib/server/store.ts — CORE backend only, не UI переносимый файл.

**Shared blob check:**
- types.ts: UI 2411e22f1fb8f032682b5e9eaa0fa5f27298af1e, CORE fe4767aa321cc0bb024e69045b40c8556104cba9 — разные версии.
- error-catalog.ts: UI 4a202003a25e0935f9a44144018e4a44b12ab7fe, CORE b7cb2f9be0ee7436f5fdf0900f6dd7b41e90fb5e — разные версии.
- rest-adapter.ts: UI и CORE blob 166ac3656ed8458d68107fb29d8af3fd6047c533 — одинаковый файл на проверенных HEAD.
- server/store.ts: UI b23756ba0f17fd60c4ec28beeaeef376621b9128, CORE 5ea7b16a8a321bf9f3c0404da5ef8bd3ab1fa16c — разные backend версии; UI не должен владеть этим файлом.

**Фактически используемый контракт:**
- ApiErrorCode — 27 публичных кодов.
- ApiError: code, detail?, retryAfterMs?.
- rest-adapter.ts преобразует HTTP response в ApiError; неизвестный код получает fallback по HTTP status; Retry-After разбирается в миллисекунды.
- Автоматический retry не запускается. Не повторять mutation после неоднозначного ответа без endpoint-specific idempotency.
- В UI API_ERROR_FALLBACK_BY_HTTP_STATUS[409] равен duplicate; неизвестный конфликт может быть не дубликатом. Известный body.code сохраняется без проверки canonical HTTP status. Это открытый contract gap, а не разрешение UI менять контракт односторонне.

**Зависимости CORE:** публичный список кодов, HTTP mapping, error envelope, detail semantics, retry/idempotency policy, auth/session failures, Tenant/Workspace errors.

**UI-зависимости:** все страницы, hooks.ts, AuthGate, Workspace selector, Support и Platform Operator consumers.

**Тесты:**
- UI: web/tests/rest-adapter.test.ts, web/tests/api.test.ts, web/tests/api-routes.test.ts.
- CORE: web/tests/api-error-catalog.test.ts, route-level tests для конкретных product blocks.
- Подтверждение выполнения UI полного Vitest — run 51915488002 на UI SHA выше.
- Отдельного UI test file web/tests/api-error-catalog.test.ts в UI source tree нет.

**Неохвачено:** unknown 409 fallback; known code + mismatched HTTP status; полный endpoint-specific retry/idempotency matrix; contract drift prevention между двумя копиями types/catalog.

**Accessibility / responsive:** проверять доступное сообщение ошибки, role=alert, клавиатурный retry, сохранение контекста и отсутствие потери введённых данных в каждом consumer.

**Критерии готовности:**
1. CORE/UI согласовали один source-of-truth для ApiErrorCode, HTTP mapping и envelope.
2. Есть contract tests на все 27 кодов, неизвестные коды, status mismatch, пустое/не-JSON тело и Retry-After.
3. Для каждой mutation определена retry/idempotency семантика.
4. UI consumers отображают 401/403/404/409/422/429/500/503 корректно и без ложных обещаний.
5. CI PASS на точном package SHA.

**Блокеры:** различие types.ts и error-catalog.ts; 409 fallback; code/status mismatch; нет endpoint-wide idempotency policy.

**Очередность:** P0-01 первым, затем P0-02/P0-03 и все остальные consumers.

### P0-02 — Auth / Session UI

**Назначение:** вход, выход, bootstrap первого локального администратора, отображение сессии и блокировка приложения при отсутствии действующей сессии.

**Текущий статус:** LEGACY AUTH UI EXISTS / SAAS SESSION INTEGRATION REQUIRES ACCEPTANCE.

**Файлы UI:**
- web/app/layout.tsx
- web/app/(app)/layout.tsx
- web/components/providers.tsx
- web/components/layout/app-shell.tsx
- web/components/system/auth-gate.tsx
- web/components/layout/profile-menu.tsx
- web/lib/api/hooks.ts
- web/lib/api/types.ts
- web/lib/api/rest-adapter.ts

**Серверные маршруты/контракты:**
- GET /api/auth/status — mode, unlocked, user (login, role, email, timezone) и setupCodeRequired.
- POST /api/auth/login — login/password или PIN migration flow; возможен TOTP/backup-code step; session cookie в response.
- POST /api/auth/logout — завершает текущую сессию и сбрасывает cookie.
- POST /api/auth/bootstrap — bootstrap первого администратора; setup-code/PIN semantics.
- /api/auth/users и /api/auth/users/[id] — legacy account management, отдельный пакет P1-12.
- Существующие UI hooks: useAuthStatus, useLogin, useLogout, useBootstrapAdmin.

**Поля, используемые UI:** mode, unlocked, user.role, user.login, totpRequired error detail; mutation response ok. Cookie управляется сервером, UI не читает и не конструирует session token.

**CORE зависимости:** session cookie lifecycle, 401 semantics, TOTP/backup code, bootstrap setup state, logout invalidation, auth guard. Для SaaS также требуется, чтобы текущая legacy account session была связана с подтверждённым Tenant/Workspace membership; одного login state недостаточно.

**UI-зависимости:** P0-01, App Shell, ProfileMenu, Workspace selector, all API queries.

**Тесты:**
- UI: web/tests/auth.test.ts, web/tests/tenant-authorization-guard.test.ts, web/tests/security-fail-closed.test.ts.
- Browser: web/e2e/shell.check.mjs проверяет оболочку в open-mode harness; это не полноценная проверка login/logout/TOTP с реальной SaaS identity.
- CI: UI static run 51915488002 выполняет полный Vitest suite, но не authenticated browser acceptance.

**Неохвачено:** browser flow login → session restored after reload → expiry/401 → re-login → logout; TOTP и backup-code end-to-end в браузере; session continuity после Tenant activation; реальные owner-approved test identities. Не подтверждена отдельная SaaS account registration UX.

**Accessibility / responsive:** labels и keyboard submission для login есть; требуется browser review focus/error announcement, password manager autocomplete, TOTP, narrow viewport, zoom, screen reader, expired-session focus restoration.

**Критерии готовности:**
1. Одна подтверждённая session model и чёткое различие authenticated account / Tenant membership / Workspace context.
2. Browser acceptance login/logout/expired session/TOTP/bootstrap только на разрешённой тестовой identity.
3. 401 глобально очищает/блокирует защищённые данные без stale cache.
4. Cookie/token никогда не раскрывается в UI, URL, logs или client storage.
5. Все состояния доступны клавиатуре и screen reader; mobile viewport не ломает формы.

**Блокеры:** нет authenticated UI E2E evidence; существующий UI покрывает legacy auth gate, а не весь Tenant onboarding lifecycle; fixture policy не допускает synthetic identities.

**Очередность:** после P0-01; до включения любых Tenant-scoped consumers.

### P0-03 — Tenant / Workspace UI

**Назначение:** отображение Tenant lifecycle, доступных Workspace, выбор/переключение Workspace и first Workspace provisioning.

**Текущий статус:** IMPLEMENTED CONSUMER / REQUIRES CONTRACT + AUTHENTICATED ACCEPTANCE.

**Файлы UI:**
- web/components/layout/workspace-switcher.tsx
- web/lib/workspace-selection.ts
- web/components/layout/app-shell.tsx
- web/components/layout/topbar.tsx
- web/components/layout/sidebar.tsx
- web/lib/api/types.ts
- web/tests/workspace-selection.test.ts

**Фактически используемые маршруты:**
- GET /api/workspaces
- POST /api/workspaces/switch с workspaceId
- POST /api/tenants/first-workspace с name
- POST /api/workspaces с name для дополнительного Workspace.

**Фактически используемые поля GET /api/workspaces:**
- workspaces[] — id, name (и отображаемые selector поля, если они присутствуют в row);
- activeWorkspaceId;
- defaultWorkspaceId;
- context.kind;
- context.tenantStatus;
- context.tenantRole;
- context.capabilities.canProvisionFirstWorkspace;
- context.capabilities.canCreateWorkspace.

UI lifecycle enum: legacy_default, tenant_pending_approval, tenant_active_no_workspace, workspace_selection_required, workspace_selected, tenant_unavailable, tenant_context_ambiguous.

**CORE зависимости:** durable Tenant membership, approved Workspace mapping, active Tenant, Tenant Admin/member role, first Workspace provisioning, switch-session semantics, generation fencing, server authorization на каждой mutation.

**UI-зависимости:** P0-01, P0-02, P0-04, App Shell.

**Тесты UI:**
- web/tests/workspace-selection.test.ts — pure selection: needs-selection, selected, stale, legacy-default.
- web/tests/workspace-context.test.ts — AsyncLocalStorage context inheritance/clearing (server helper test, не browser acceptance).
- web/tests/tenant-authorization-guard.test.ts
- web/tests/tenant-context.test.ts
- web/tests/tenant-workspace-discovery.test.ts
- web/tests/tenant-workspaces-route.test.ts
- CORE: web/tests/workspaces-lifecycle.route.test.ts, web/tests/tenant-first-workspace-route.test.ts, web/tests/tenant-first-workspace.test.ts, web/tests/tenant-lifecycle-projection.test.ts, web/tests/tenant-lifecycle-postgres.integration.test.ts.

**CI:** UI focused Workspace selection + full Vitest — run 51915488002; CORE lifecycle/PG16/PG17 — run 51943963388. Ни один из них не является authenticated UI browser E2E.

**Неохвачено:** switch во время in-flight GET; late response старого Tenant/Workspace context; отсутствие/unknown context; session continuity после registration/activation; first Workspace retry/ambiguous result; revoked membership; multiple Tenant memberships; concurrent activation/suspension. UI load() не имеет request-sequence guard, в отличие от pending queue. Это кандидат на race-test, не доказанный runtime incident.

**Критическая CORE зависимость:** resolveTenantRequestContext в web/lib/server/tenant-context.ts проверяет active Tenant, active membership и approved mapping, но в SQL не сравнивает tm.scope_generation_epoch с t.generation_epoch. Lifecycle projection учитывает epoch. Требуются CORE route-level negative tests/invariant evidence для stale/future epoch, revocation и request race. UI не компенсирует это на клиенте.

**Accessibility / responsive:** selector, dialog, create Workspace flow, collapsed sidebar и mobile drawer требуют keyboard/focus review; тестировать длинные названия Workspace, zero/one/many Workspace, stale state, 390/768/1024/1440 px.

**Критерии готовности:**
1. CORE подтверждает один lifecycle DTO и generation fencing на request resolver.
2. Каждое состояние Tenant/Workspace имеет ясный текст и допустимые действия.
3. Нет fallback к произвольному Workspace при stale/ambiguous state.
4. Переключение обновляет весь UI context и исключает поздние ответы старого контекста.
5. First/additional Workspace mutations подтверждены сервером и не повторяются автоматически при неоднозначном результате.
6. Authenticated E2E с разрешёнными identities + keyboard/mobile acceptance.

**Блокеры:** generation epoch guard gap; отсутствует authenticated UI E2E; отсутствуют race/unknown-context tests.

**Очередность:** после P0-01 и P0-02; перед SaaS product blocks и tenant data consumers.

### P0-04 — Authorization UI / Role-aware affordances

**Назначение:** корректно показывать или скрывать действия и разделы для пользователя в текущем контексте, не выдавая client-side visibility за security boundary.

**Текущий статус:** PARTIAL / REWORK FOR TENANT RBAC.

**Файлы UI:**
- web/components/system/auth-gate.tsx
- web/components/system/no-access.tsx
- web/components/layout/profile-menu.tsx
- web/components/layout/sidebar-nav.tsx
- web/lib/nav.ts
- web/lib/selectors/nav-indicators.ts
- web/components/system/settings-view.tsx
- web/components/platform/pending-tenants-view.tsx
- web/components/support/support-view.tsx
- web/tests/tenant-authorization-guard.test.ts
- web/tests/security-fail-closed.test.ts

**Фактически:** UI использует legacy user.role для отдельных admin-only controls и Tenant projection (tenantRole, capabilities) в Workspace selector. Pending Tenant page различает 401/403 и не считает скрытие ссылки защитой. CORE routes используют guardTenantApi / guardStrictPlatformOperatorApi и должны повторно проверять каждую mutation.

**CORE зависимости:** authoritative Tenant membership, Platform Operator grant, Tenant Admin/member scopes, active/inactive membership, approved mapping, generation fencing, endpoint-level permission matrix.

**UI зависимости:** P0-01, P0-02, P0-03, shell/navigation.

**Тесты:**
- UI: web/tests/tenant-authorization-guard.test.ts, web/tests/tenant-context.test.ts, web/tests/tenant-route-guard-inventory.test.ts, web/tests/security-fail-closed.test.ts, web/tests/nav.test.ts.
- CORE: web/tests/platform-operator-grants.test.ts, web/tests/platform-pending-tenants.route.test.ts, web/tests/tenant-authorization-guard.test.ts, web/tests/tenant-route-guard-inventory.test.ts.
- CI: UI static run 51915488002; CORE PG16/PG17 run 51943963388.

**Неохвачено:** полный UI capability matrix по каждому action; Tenant Admin vs member across pages; revoked membership while page open; unauthorized direct route and mutation browser checks; no-access states; stale capability projection. Ни один capability flag не должен считаться server authorization.

**Accessibility / responsive:** disabled controls должны объяснять причину и не создавать keyboard traps; hidden vs disabled semantics; 403 error focus/announcement; mobile navigation role filtering.

**Критерии готовности:**
1. CORE предоставляет route/action permission matrix.
2. UI maps permissions to affordances, но server всегда авторизует заново.
3. 401, 403, tenant_context_required, platform_operator_required и stale context имеют различимые UX states.
4. Direct URL и ручной API call проверяются authenticated E2E.
5. Проверены Tenant Admin/member/Platform Operator/unauthenticated сценарии без фиктивных identities.

**Блокеры:** generation epoch; отсутствует полная UI permission matrix и authenticated browser acceptance; legacy role labels не равны Tenant RBAC.

**Очередность:** вместе с P0-02/P0-03; нельзя откладывать authorization до конца миграции.

### P0-05 — SaaS App Shell / Routing / Navigation

**Назначение:** общая оболочка после auth gate, маршруты, sidebar/mobile navigation, topbar, profile menu, page containers и route-level UX.

**Текущий статус:** EXISTING LEGACY SHELL / SAAS ROUTES NOT FULLY INTEGRATED.

**Файлы UI:**
- web/app/layout.tsx
- web/app/(app)/layout.tsx
- web/components/layout/app-shell.tsx
- web/components/layout/sidebar.tsx
- web/components/layout/sidebar-nav.tsx
- web/components/layout/sidebar-bottom.tsx
- web/components/layout/topbar.tsx
- web/components/layout/mobile-tabbar.tsx
- web/components/layout/profile-menu.tsx
- web/components/layout/command-palette.tsx
- web/components/layout/workspace-switcher.tsx
- web/lib/nav.ts
- web/lib/nav-redirects.ts
- web/lib/nav-layout.ts
- web/styles/globals.css

**Существующие route pages (UI source tree):**
- /overview, /dialogs, /crm, /leads, /docs, /calendar, /tasks, /agents, /team, /storage, /supply, /training, /analytics, /integrations, /settings, /help;
- /support и /platform/tenants существуют отдельно;
- /leads, /docs, /calendar, /team содержат legacy redirect/tab compatibility behavior, не считать отдельными SaaS функциями;
- публичные /book/[slug], /pay/[id], /rate/[token], /widget/[token] — отдельный public route family, не часть authenticated SaaS shell.

**Навигация:** NAV_GROUPS содержит 7 основных пунктов и 4 пункта «Ещё». support и platform/tenants отсутствуют. Platform Operator route может быть намеренно доступен только прямым URL/отдельным privileged shell — это owner decision. Для Support требуется определить navigation placement.

**CORE зависимости:** auth/session gate, Tenant/Workspace context, permission projection, server route guard, error contract.

**UI зависимости:** P0-01…P0-04; все продуктовые пакеты.

**Тесты:**
- UI: web/tests/nav.test.ts, web/tests/nav-layout.test.ts, web/tests/nav-redirects.test.ts, web/tests/local-pref.test.ts.
- Browser: web/e2e/shell.check.mjs; web/e2e/a11y.check.mjs.
- shell.check.mjs routes не включают Support/Platform Operator; a11y.check.mjs также не включает эти два пути.
- CI: static run 51915488002; visual audit evidence на exact UI SHA отсутствует.

**Неохвачено:** Support/Platform route placement, privileged nav behavior, route guards before shell render, active Workspace change handling, deep-link and redirect matrix after Tenant context changes.

**Accessibility / responsive:** shell имеет skip link, drawer, mobile tabbar, inert handling for hidden background, reduced-motion and contrast checks in browser suite. Но это не доказательство актуального визуального PASS на текущем UI SHA. Требуются 390/768/1024/1440 px, keyboard, VoiceOver/NVDA, zoom/reflow.

**Критерии готовности:**
1. Route map и navigation map согласованы отдельно.
2. Все privileged routes имеют server-side guard и корректный no-access state.
3. Workspace/Tenant switch обновляет навигацию и все page queries.
4. Mobile drawer/tabbar и desktop sidebar согласованы по доступным пунктам.
5. Все текущие authenticated routes включены в responsive/a11y route matrix.
6. Deep links, legacy redirects и unknown route проверены.

**Блокеры:** нет visual/mobile/device acceptance на exact SHA; Support/Platform navigation unresolved; auth/Tenant gates остаются dependencies.

**Очередность:** после P0-01…P0-04, затем как platform shell для остальных пакетов.

## 5. Карточки дополнительных UI-пакетов

### P1-06 — Support UI

**Назначение:** пользовательский Support ticket intake/read, incident/status read projection, in-app notifications projection.

**Статус:** PARTIAL IMPLEMENTATION / NOT FULL SUPPORT LIFECYCLE.

**Файлы:** web/app/(app)/support/page.tsx, web/components/support/support-view.tsx, shared shell/nav files from P0-05.

**Маршруты:** GET /api/saas/product-blocks/support, POST /api/saas/product-blocks/support для создания ticket. UI посылает subject, description, priority, category; Tenant/Workspace/requester ID клиентом не передаются.

**Используемые поля:** tickets (id, subject, status, priority, category, requester_user_id, assignee_user_id where returned, timestamps, SLA projection); ticketEvents; slaPolicies; incidents; components; incidentUpdates; notificationSubscriptions; inAppNotifications; notificationDispatchEnabled. UI валидирует shape, показывает dispatch disabled. Не делает status/assign/priority mutation, read/ack, subscription mutation и SLA admin.

**CORE зависимости:** tenant-scoped ticket projection, role filtering (Tenant Admin sees Tenant scope, member sees own tickets), ticket create, notification delivery/read-ack, SLA semantics. CORE design states no general dispatcher, no read/ack state, no business-calendar SLA evaluation; email/webhook disabled.

**Тесты:** CORE web/tests/saas-product-blocks-support-route.test.ts, web/tests/platform-support-incidents-api.test.ts; UI component-specific tests для Support consumer в дереве не обнаружены. UI E2E/a11y route lists не включают /support.

**CI:** CORE run 51943963388 covers product-block contracts; UI static run 51915488002 covers generic full Vitest but no Support browser acceptance.

**Gaps:** ticket admin lifecycle; subscription UI; notification read/ack; dispatch; business-calendar SLA; incident subscriptions; support navigation; authenticated role isolation; responsive/a11y.

**Ready criteria:** ticket intake/read with role isolation; separate acceptance for admin mutations; notification read/ack contract before UI; no email/webhook toggles until adapter accepted; responsive/keyboard/screen-reader and authenticated tests.

**Risk/order:** HIGH; after P0 shell/authorization. Не выдавать read-only projection за полноценный Support service.

### P1-07 — Platform Operator UI

**Назначение:** privileged queue of pending Tenants and explicit activation.

**Статус:** PAGE + API CONSUMER EXISTS / NO NAV OR AUTHENTICATED UI ACCEPTANCE.

**Файлы:** web/app/(app)/platform/tenants/page.tsx, web/components/platform/pending-tenants-view.tsx, shared P0 shell.

**Маршруты:** GET /api/platform/tenants/pending?limit=20&q=&after=, POST /api/platform/tenants/{tenantId}/activate with empty JSON object.

**Поля:** items[] id/name/status/createdAt/generationEpoch (decimal string), nextCursor, hasMore; activation response ok, tenant.id, tenant.status, tenant.generationEpoch.

**CORE dependencies:** strict Platform Operator grant guard, pending queue cursor/search validation, atomic activation and epoch update, audit trail, no privilege escalation.

**Тесты:** CORE web/tests/platform-pending-tenants.route.test.ts, web/tests/platform-operator-grants.test.ts, web/tests/tenant-activation.test.ts; UI component-specific tests and Platform queue browser E2E not found.

**CI:** CORE PG16/17 run 51943963388; UI static run 51915488002. Neither is authenticated Platform Operator UI E2E.

**Gaps:** no NAV_GROUPS entry; owner decision on separate privileged shell/nav; 401/403 direct URL browser tests; activation race/conflict UI test; keyboard/focus in pagination/dialog; responsive table/card layout.

**Ready criteria:** privileged route and strict server guard verified; Platform Operator only sees queue; Tenant Admin/member denied; activation success/conflict/reload flows; cursor/search/race handling; a11y/mobile pass.

**Risk/order:** HIGH; after P0-02…P0-05. Do not expose ordinary Tenant nav link without owner decision.

### P1-08 — Tenant Registration UI

**Назначение:** self-service creation of a pending Tenant by a verified account, then transparent wait-for-platform-approval state.

**Статус:** NOT IMPLEMENTED IN UI SOURCE.

**UI files/pages:** no Tenant registration page/component/consumer found in the inspected UI route tree. web/components/onboarding/onboarding-wizard.tsx is legacy AI assistant onboarding, not Tenant registration.

**CORE route:** POST /api/tenants/register accepts strict {name}; requires verified account session (not pending PIN); creates pending Tenant + initial Tenant Admin membership atomically; response includes tenant.id/name/status/generationEpoch, replayed, membership role/status/scopeGenerationEpoch and nextAction="platform_approval_required"; returns 202 for new registration and 200 on replay.

**CORE tests:** web/tests/tenant-registration.test.ts. No UI test/E2E because no UI consumer.

**Dependencies:** P0-01, P0-02, P0-03, P0-04; CORE registration and activation lifecycle; product decision about eligibility, duplicates, cancellation, wait state and user communication.

**Gaps:** form, validation, duplicate conflict, pending status, no Workspace until activation, notification/email status, session after registration, return-to-app and recovery. No UI may assume registration means Tenant active.

**Ready criteria:** owner-approved registration UX and policy; exact request/response/errors; pending and approved states; no Workspace create before server allows; browser acceptance with approved account.

**Risk/order:** HIGH; implement only after owner confirms product flow and P0 lifecycle contracts.

### P1-09 — CRM / Leads (legacy UI baseline)

**Назначение:** existing CRM boards/tables, lead CRUD, lead import legacy flow.

**Статус:** EXISTING LEGACY UI / NOT SAAS IMPORT.

**Files:** web/app/(app)/crm/page.tsx, web/app/(app)/leads/page.tsx, web/components/crm/crm-view.tsx, crm-kanban.tsx, crm-table.tsx, crm-journal.tsx, new-lead-dialog.tsx, lead-delete-dialog.tsx, web/components/leads/leads-view.tsx, web/components/leads/import-card.tsx, web/components/leads/reactivation-card.tsx, shared hooks and schemas.

**API actually used:** REST adapter collection API /api/collections/leads, /api/collections/leads/{id}, /api/collections/leads/batch; reference APIs for funnels/stages/channels; existing CRM config/sync endpoints for legacy integration surfaces. No caller of SaaS onboarding execute_import_csv/execute_import_xlsx in this UI package.

**Fields:** legacy Lead schema, list/get/create/update/delete and batch response {items}; column mapping and legacy import result counters in UI. Not a durable import-job DTO.

**Tests:** UI web/tests/crm.test.ts, web/tests/leads.test.ts, web/tests/importer.test.ts, web/tests/rest-adapter.test.ts; E2E web/e2e/crm.check.mjs, web/e2e/leads.check.mjs. These test legacy flow; they do not prove SaaS Tenant import isolation or job recovery.

**CORE dependency:** legacy Workspace-scoped collection routes and authorization must be verified against selected CORE source and actual route admission. SaaS import contract is separate.

**Gaps:** Tenant-level CRM scope vs Workspace scope; permissions for lead visibility and import; no SaaS import job progress/replay/recovery; authenticated Tenant Admin/member E2E; route-specific data isolation.

**Ready criteria:** explicit decision KEEP legacy CRM or rework; prove route scope and role access; preserve existing import behavior without claiming SaaS durable import; tests for cross-Workspace/Tenant isolation.

**Risk/order:** KEEP baseline; rework only after P0 context/auth. No mass rewrite of CRM as part of shell migration.

### P1-10 — SaaS Import UI

**Назначение:** SaaS import workflow with upload, mapping/validation, durable job status, row outcomes, replay/recovery.

**Статус:** CORE API/JOB FLOW EXISTS / NO UI CONSUMER.

**UI files:** no SaaS import consumer found. web/components/leads/import-card.tsx is legacy client-side file parse/mapping + /api/collections/leads/batch.

**CORE API:** POST /api/saas/product-blocks/onboarding supports execute_import_csv, execute_import_xlsx, and import execution/job actions. Tenant Admin required for CSV/XLSX execution. Do not infer request DTO beyond the exact route contract.

**CORE tests:** web/tests/saas-product-blocks-onboarding-route.test.ts, web/tests/importer.test.ts; UI web/tests/importer.test.ts covers legacy parser. No authenticated SaaS Import UI E2E.

**Dependencies:** P0-01, P0-02, P0-03, P0-04; CORE durable job state, upload/storage boundary, mapping/validation, pagination, row outcomes, idempotency/replay/recovery.

**Gaps:** upload protocol, progress, failure recovery, row-level diagnostics, duplicate handling, cancel/retry semantics, file size/type, accessible mapping, mobile tables, Tenant Admin restrictions.

**Ready criteria:** contract-first import flow, upload lifecycle, durable job ID/status/pagination, row outcomes, safe replay/idempotency, Tenant scope, error mapping, authenticated acceptance.

**Risk/order:** DEFER until contract and job lifecycle accepted; keep legacy Leads import separate.

### P1-11 — AI Product Block UI

**Назначение:** Tenant-scoped assistant and knowledge-source list/detail/editor consuming SaaS AI product block.

**Статус:** NO SAAS UI CONSUMER; LEGACY AI UI EXISTS.

**Legacy UI files:** web/app/(app)/agents/page.tsx, web/app/(app)/agents/[id]/page.tsx, web/components/agents/agents-view.tsx, agent-detail-view.tsx, agent-wizard.tsx, agent-instruction-card.tsx, agent-knowledge-card.tsx, agent-channels-card.tsx, agent-test-chat-card.tsx, ai-traces-card.tsx, web/components/onboarding/onboarding-wizard.tsx.

**Actual legacy consumers:** useAgents and other hooks through /api/collections/agents, /api/ai/*, traces/config endpoints. The reviewed UI entry points do not call GET /api/saas/product-blocks/ai.

**CORE SaaS route:** GET /api/saas/product-blocks/ai; returns assistants, knowledgeSources, assistantVersions, top-level capabilities.canCreateAssistant, per-assistant canCreateVersion, canPublish, canDisable. Capability flags are presentation guidance; server re-authorizes mutations. Provider/model catalog and credential lifecycle are not available as a complete Tenant-scoped UI contract. CRM task classes remain fail-closed/unavailable.

**CORE tests:** web/tests/saas-product-blocks-ai-route.test.ts, web/tests/saas-product-blocks-contract.test.ts, AI execution security tests. UI web/tests/agents.test.ts, web/tests/agent-routing.test.ts, web/tests/ai.test.ts cover legacy AI, not SaaS AI block.

**Gaps:** no SaaS list/detail consumer, no provider catalog, no safe provider/model selector, no Tenant-scoped secret management UI, no authenticated SaaS AI E2E, no approved monetized AI accounting UX. Do not expose manual_provider/manual_model as selectable catalog without CORE contract; do not represent crmPermissions references as active grants; do not enable CRM-class tasks.

**Ready criteria:** separate Tenant-scoped route/page; active Tenant context; DTO schema validation; safe fields only; capability-guided affordances; provider catalog/secret lifecycle confirmed; CRM actions remain disabled until authorized grant contract; AI usage/accounting acceptance.

**Risk/order:** DEFER; do not repurpose /agents silently or label it SaaS AI.

### P1-12 — Organization / Users Settings

**Назначение:** profile, account users, security settings and organization-level settings.

**Статус:** LEGACY SETTINGS UI EXISTS / TENANT ADMIN GOVERNANCE NOT PROVEN.

**Files:** web/app/(app)/settings/page.tsx, web/components/system/settings-view.tsx, web/components/system/security-settings-tab.tsx, billing-settings-tab.tsx, usage-dashboard.tsx, web/components/team/team-view.tsx, web/components/layout/profile-menu.tsx.

**Actual API consumers:** /api/auth/profile, /api/auth/users, /api/auth/users/{id}, /api/company-profile, legacy billing/invoice/usage/settings APIs and /api/hooks for hook settings. useUsers, useCreateUser, usePatchUser, useDeleteUser, useSaveProfile, useCompanyProfile are legacy account/company hooks.

**Fields:** current account profile, public user list/role, company profile and legacy billing settings. These are not automatically equivalent to SaaS Tenant membership, Tenant Admin grants, plan entitlements or organization-level governance.

**Tests:** UI web/tests/auth.test.ts, web/tests/profile-and-billing.test.ts, web/tests/system.test.ts, web/tests/nav.test.ts. No confirmed Tenant-scoped user/membership administration UI E2E.

**Gaps:** Tenant member invitation, membership role/scope, revocation, ownership transfer, atomic Tenant admin governance, org settings isolation, plan/entitlement editing, quota controls, user limits and permission matrix. No numeric limits or tariff defaults should be invented.

**Ready criteria:** product owner defines organization vs personal settings; CORE supplies Tenant membership CRUD/invite/role contract and server permissions; UI separates personal account, legacy local users and Tenant members; role-isolation E2E and a11y.

**Risk/order:** REWORK/DEFER Tenant governance UI until CORE contract and owner rules; preserve personal profile/security flows separately.

## 6. UI scenario → components → API → CORE package → checks

| UI scenario | UI components | API route | CORE package | Required checks |
|---|---|---|---|---|
| Login / session status | AuthGate, ProfileMenu, hooks | GET auth/status; POST auth/login | Auth/session | browser login, TOTP, expiry, logout |
| Bootstrap first account | AuthGateScreen setup | POST auth/bootstrap | Auth/bootstrap | fresh-install gate, setup code, no open-mode bypass |
| Logout | ProfileMenu | POST auth/logout | Session lifecycle | cookie cleared, cache invalidated, protected routes blocked |
| Workspace discovery | WorkspaceSwitcher | GET workspaces | Tenant/Workspace context | DTO states, no stale context, auth scope |
| Workspace switch | WorkspaceSwitcher | POST workspaces/switch | Session + Tenant authorization | Tenant Admin/member/revoked/cross-Tenant |
| First Workspace | WorkspaceSwitcher | POST tenants/first-workspace | Tenant lifecycle | active Tenant Admin only, replay/conflict, session continuity |
| Additional Workspace | WorkspaceSwitcher | POST workspaces | Tenant provisioning | Tenant Admin only, mapping/membership atomicity |
| Tenant registration | **No UI consumer** | POST tenants/register | Tenant registration | pending state, duplicate, verified account, no premature Workspace |
| Pending Tenant queue | PendingTenantsView | GET platform/tenants/pending | Platform Operator | strict grant, cursor, 401/403, browser role isolation |
| Tenant activation | PendingTenantsView | POST platform/tenants/{id}/activate | Tenant activation | race/conflict, audit, epoch and session |
| Support ticket create/read | SupportView | GET/POST saas/product-blocks/support | Support product block | member/admin projection, ambiguous POST, no auto retry |
| Support admin actions | **No UI consumer** | POST support action payloads | Support operations | transition/assign/priority/SLA permission tests |
| Support notification preferences | **No UI consumer** | POST support subscribe/toggle actions | Support notification preferences | recipient isolation, dispatch disabled messaging |
| Legacy CRM/Leads | CRMView, LeadsView | /api/collections/leads* | Legacy collection/Workspace store | CRUD, tenant/workspace isolation |
| Legacy Leads import | ImportCard | POST /api/collections/leads/batch | Legacy importer | parser, mapping, duplicate, batch failure |
| SaaS Import | **No UI consumer** | POST /api/saas/product-blocks/onboarding | SaaS onboarding/import | upload/job/row outcome/replay/auth E2E |
| Legacy AI agents | AgentsView, AgentWizard | /api/collections/agents, /api/ai/* | Legacy AI runtime | legacy agent tests, do not claim SaaS AI |
| SaaS AI block | **No UI consumer** | GET /api/saas/product-blocks/ai | SaaS AI product block | DTO, role projection, capabilities, no provider controls |
| Personal/user settings | SettingsView, ProfileMenu | /api/auth/profile, /api/auth/users* | Legacy auth/account | self/other user permissions |
| Tenant organization settings | **No confirmed UI consumer** | No confirmed Tenant membership settings route | Tenant governance/RBAC | owner policy + CORE membership contract |

## 7. Общие файлы и правила согласования

| File | Current owner/boundary | Rule before package integration |
|---|---|---|
| web/lib/api/types.ts | shared CORE↔UI contract | contract-first; one canonical version; no unilateral enum/DTO edits |
| web/lib/api/error-catalog.ts | shared CORE↔UI contract | agree code/status/fallback/retry semantics; tests both sides |
| web/lib/api/rest-adapter.ts | UI client boundary; blob currently identical | UI owns client behavior; CORE review envelope compatibility |
| web/lib/server/store.ts | CORE backend/storage | CORE-only; UI submits consumer requirements, never cherry-pick UI copy |
| web/lib/workspace-selection.ts | UI client state | UI-owned; depends on approved lifecycle DTO |
| web/components/layout/workspace-switcher.tsx | UI consumer | UI-owned; CORE owns authorization and server-derived projection |
| .github/workflows/ui-audit.yml | shared CI policy, differing versions | no manual dispatch/trigger edits without owner+CORE coordination; fixture safety gate |
| AGENTS.md | shared governance, differing versions | root policy and role instructions need owner/Coordinator resolution |
| audit fixture scripts/workflows | joint test boundary | never run until destructive behavior is redesigned/guarded and explicit owner approval exists |

**Shared file process:**
1. Before editing, identify file owner and exact base/source SHA.
2. For types.ts and error-catalog.ts, write contract delta first: method/path, request/response, roles/scope, error/status, retry/idempotency, tests.
3. CORE confirms producer semantics; UI confirms consumer behavior. Coordinator records canonical contract and effective SHA.
4. One side owns each code change; the other reviews exact diff. No parallel divergent edits to shared files.
5. No cherry-pick/merge until separate owner authorization and branch-level compare/CI.
6. store.ts, SQL, migrations and server auth remain CORE-owned; UI cannot solve server gaps in client code.

## 8. Неохваченные пользовательские сценарии

1. Verified account → Tenant registration → pending approval → activated → first Workspace → selected Workspace.
2. Registration replay, duplicate conflict, account already associated with multiple Tenants.
3. Session expiry during Workspace switch; old-context response arrives after Tenant/Workspace change.
4. Membership revoked or Tenant suspended while page is open; next request and UI cache invalidation.
5. Platform Operator direct URL access, non-operator 403, activation race and stale cursor.
6. Support member own-ticket vs Tenant Admin tenant-wide projection; ticket administration UI.
7. Support notification preferences vs actual dispatch; read vs acknowledged state.
8. SaaS import upload, mapping, validation, job progress, row-level errors, replay/recovery.
9. SaaS AI assistant list/detail/version/publish/disable and knowledge-source permission projection.
10. Organization member invitation, role change, revocation and ownership transfer.
11. Full responsive route matrix and VoiceOver/NVDA manual review on the actual new SaaS routes.

## 9. Блокеры перед началом переноса

### BLOCKER-1 — Divergent source branches
UI 186 ahead/20 behind and CORE 914 ahead/309 behind. No automatic merge/cherry-pick strategy.

### BLOCKER-2 — Tenant generation epoch guard discrepancy
Lifecycle projection and request resolver differ. CORE must provide request-path epoch enforcement or invariant proof plus negative tests. UI cannot compensate.

### BLOCKER-3 — Shared API contract drift
types.ts and error-catalog.ts differ by blob between UI and CORE. Reconcile contract before consumers move. 409 fallback and code/status mismatch remain open.

### BLOCKER-4 — No authenticated UI E2E acceptance
Static Vitest is not authenticated browser acceptance. Current audit harness uses synthetic identities/DB reset path; do not run it for this task.

### BLOCKER-5 — Destructive fixture safety
web/e2e/lib/audit-fixture.mjs performs TRUNCATE ... CASCADE, clears .data, and provisions synthetic Tenant/Workspace/membership/operator grant via direct SQL. web/scripts/audit-phases.mjs contains PostgreSQL dump/restore and reset/provision paths. ui-audit.yml creates ephemeral aiws_audit service in its workflow, but the scripts themselves do not establish safe database targeting for arbitrary local invocation. No fixture run authorized here.

### BLOCKER-6 — Visual acceptance absent
No current exact-SHA visual/responsive/device/VoiceOver/NVDA acceptance evidence. The existing a11y route list excludes Support and Platform Operator.

### BLOCKER-7 — SaaS product routes not production admitted
CORE W4_IMPLEMENTATION_STATUS.md says W-4 remains in progress/not production-ready/not approved for merge; TC schema is separate from legacy application migrations; no SaaS route switched to Transaction Manager. Successful disposable PG matrix does not imply production readiness.

### BLOCKER-8 — External identity and shared environment approvals
Real sanitized TC-0201..TC-0205 owner package/mappings, W-3→TC identity/role crosswalk, shared-environment TC-W4-001 approval/execution and route allowlist remain outstanding in Coordination status. Synthetic validator fixtures are not real owner data.

### BLOCKER-9 — Missing UI consumers
Tenant registration, SaaS Import, SaaS AI editor and Tenant organization membership settings have no confirmed UI consumer. Do not treat API availability as completed UX.

## 10. Рекомендуемая очередность подключения

1. **P0-01 Shared API/error contract** — reconcile shared types/catalog, error and retry semantics.
2. **P0-02 Auth/session UI** — confirm current account session boundary and authenticated browser acceptance.
3. **P0-03 Tenant/Workspace UI** — confirm epoch guard, lifecycle projection and switch/first Workspace behavior.
4. **P0-04 Authorization UI** — map server permission contract to UI affordances and denial states.
5. **P0-05 SaaS shell/navigation** — route map, Support/Platform placement, mobile and a11y acceptance.
6. **P1-07 Platform Operator UI** and **P1-08 Tenant registration UI** — coordinate as one onboarding lifecycle, but retain separate packages/acceptance.
7. **P1-06 Support UI** — split ticket intake/read from admin actions and notifications.
8. **P1-09 CRM/Leads legacy** — preserve existing baseline, verify Tenant/Workspace isolation; no rewrite without separate scope.
9. **P1-10 SaaS Import UI** — only after durable job/upload contract and role projection are accepted.
10. **P1-11 SaaS AI UI** — only after provider catalog/secret lifecycle and AI accounting/action gates are accepted.
11. **P1-12 Organization/users settings** — after Tenant membership and RBAC governance contracts and product decisions.

P1 packages may be designed in parallel; the order above describes integration dependencies, not a ban on independent UI preparation.

## 11. Критерии готовности пакета для migration register

Каждая package card должна иметь:
1. exact UI/CORE/main SHA and date;
2. full file manifest, with runtime/test/workflow/docs classification;
3. diff against chosen baseline;
4. producer/consumer routes and exact DTO fields used;
5. Tenant/Workspace/role scope and server authorization evidence;
6. dependencies on shared files and other packages;
7. tests by path, with unit/route/browser/authenticated type clearly separated;
8. CI run URLs, conclusion and tested SHA (no stale run reuse);
9. accessibility/responsive/mobile evidence on the package routes;
10. failure, retry, idempotency and stale-context scenarios;
11. explicit KEEP/REWORK/DEFER/DROP decision and owner;
12. measurable acceptance criteria;
13. owner permission before code transfer, fixture/workflow changes, migrations or route admission.

Package statuses should distinguish: implemented, consumer exists, static-tested, browser-tested, authenticated-accepted, integrated. These are not interchangeable.

## 12. Вопросы владельцу продукта

1. Нужна ли self-service Tenant registration сейчас, и кто имеет право подавать регистрацию?
2. Какой UX должен быть после регистрации до Platform approval? Можно ли пользоваться приложением без активного Tenant?
3. Должен ли Support быть обычным пунктом навигации для Tenant users?
4. Нужен ли отдельный Platform Operator shell/navigation, или direct URL под strict guard является целевым UX?
5. Какие Support действия нужны на первом этапе: intake/read only или также assign/status/priority/SLA/subscriptions?
6. CRM/Leads должны быть Tenant-wide или Workspace-scoped? Нужна ли общая CRM квота по организации, как ранее обсуждалось, без UI-выдумывания числового значения?
7. Подтверждается ли сохранение legacy Leads import до отдельного SaaS Import UI?
8. Какой функциональный объём должен иметь первый SaaS AI UI: read-only list, editor, publish/version management? До CORE provider catalog UI не должен показывать provider/model controls.
9. Какие роли и действия должны управляться в Tenant settings: приглашение, смена роли, удаление, scopes own/team/org? Нужна ли кастомизация ролей в первой поставке?
10. Какую разрешённую стратегию реальных authenticated test accounts и disposable environment владелец утверждает для UI E2E? Текущие synthetic destructive fixtures не запускать.
11. Разрешается ли отдельная работа по безопасному redesign UI audit fixture? Это не входит в текущую задачу.

## 13. Что сделано / чего не делал

**Сделано:** прочитаны Coordination governance docs, inventory registers и review report; зафиксированы точные refs; проверены UI/CORE compare, ключевые страницы/components/routes/DTO, tests, CI runs and job steps; подготовлены P0 и P1 package cards, scenario dependency matrix, shared-file ownership rules, blockers, order and owner questions.

**Не делал:** не менял продуктовый код, тесты, workflow, конфигурации, SQL, миграции, три основных реестра; не запускал тесты, workflow, browser E2E или fixture; не создавал ветки; не делал merge/rebase/cherry-pick; не менял main или CORE branch.

**Итог:** карта работ готова к рассмотрению Координатором и CORE. Это аналитическая декомпозиция, не разрешение на реализацию или перенос.
