# UI CROSS-REVIEW — CORE P0 PACKAGE DECOMPOSITION

**Дата:** 2026-12-26  
**Роль:** UI — Frontend Architecture and Product Interface  
**Тип:** независимый read-only cross-review CORE package decomposition  
**Рекомендация:** **ACCEPT WITH GAPS**  
**Вердикт по переносу:** **NO-GO** — не начинать перенос пакетов или массовое объединение веток.

## 1. Краткое резюме

CORE-декомпозиция правильно выделяет пять базовых технических областей: Auth/Session, Tenant/Workspace, Authorization, Shared API Contracts и Storage. В ней корректно разделены account session, Tenant membership, Workspace role и независимый Platform Operator grant; отдельно отмечены generation-epoch расхождение, multi-instance storage risk, неполная route authorization matrix и необходимость contract-first работы.

Однако CORE P0-карта пока не является полной картой интеграции с точки зрения пользовательских сценариев. Она перечисляет downstream consumers, но не декомпозирует их до самостоятельных UI acceptance units.

1. P0-B объединяет самостоятельные lifecycle-сценарии — Tenant registration, Platform approval/activation, first Workspace provisioning, Workspace discovery и switching. CORE прямо называет эти операции отдельными idempotent operations, но им нужны отдельные acceptance gates и состояния.
2. P0-C корректно разделяет authority types, но route-to-principal/scope/permission matrix и runtime negative acceptance не завершены.
3. P0-D содержит общий error/DTO contract, но в отчёте нет полной матрицы route → DTO fields → конкретный UI call-site → acceptance для всех SaaS consumers.
4. Support, SaaS Import, SaaS AI и Tenant membership administration не оформлены как самостоятельные downstream package cards в CORE P0 decomposition. У них разная готовность UI и разные продуктовые/операционные риски.
5. Shell/navigation и визуальная доступность — UI cross-cutting acceptance gate; они не должны теряться внутри backend packages.
6. Authenticated browser acceptance на согласованной паре CORE/UI SHA отсутствует. Успешные CORE PostgreSQL/security jobs и UI static CI не заменяют такую приёмку.

**Положительные совпадения:** оба отчёта одинаково фиксируют отсутствие Tenant registration UI, SaaS Import consumer и SaaS AI consumer; различие legacy CRM/Leads/AI/Import и SaaS product blocks; отсутствие authenticated UI E2E и visual acceptance; необходимость не переносить ветки целиком.

**Важное уточнение по shared API файлам:** blob SHA types.ts и error-catalog.ts различаются, но повторное построчное сравнение содержимого показывает только комментарии и завершающий перевод строки. 27 кодов, тип ApiError, HTTP status map и fallback map семантически совпадают. Это не доказательство DTO drift в этих двух файлах; contract gap состоит в отсутствии совместной acceptance, спорной семантике fallback 409 и отсутствии проверки несовместимой пары body.code/status.

## 2. Проверенные SHA и источники

### 2.1. Актуальность refs на момент cross-review

| Ref | SHA | Проверка |
|---|---|---|
| main | 2f3c312d6f779d6f13e76c212ec8cbb24e721d2f | Совпадает с заявленным SHA |
| UI-frontend | a424e2173cd90da873e426a7138dd3c6534d2456 | Совпадает с заявленным SHA |
| saas/w4-product-foundation | fb77223a456086d5a4fbdd1543d0460416862f21 | Актуальный HEAD; совпадает с commit CORE-отчёта |
| Coordination | bc61cbf99ba898cfed184c62166c00c1a4783f67 | Актуальный HEAD; совпадает с commit UI-отчёта |

CORE-отчёт расположен в saas/w4-product-foundation по адресу docs/coordination/handoffs/inbox/CORE-P0-PACKAGE-DECOMPOSITION-RESULT.md, commit fb77223a456086d5a4fbdd1543d0460416862f21.

UI-отчёт расположен в Coordination по адресу docs/coordination/handoffs/inbox/UI-P0-PACKAGE-DECOMPOSITION-RESULT.md, commit bc61cbf99ba898cfed184c62166c00c1a4783f67.

Сравнение refs подтвердило: CORE HEAD fb7722... — ровно указанный commit отчёта и на один commit позже кодового baseline d9167b...; единственный добавленный файл в этом переходе — CORE report. Поэтому проверка продуктовых исходников относится к CORE code snapshot d9167b182e7834b15c46ec067194581534ce6164. UI source snapshot — a424e2173cd90da873e426a7138dd3c6534d2456. Coordination HEAD совпадает с commit UI report.

### 2.2. Основные источники

- CORE: docs/coordination/handoffs/inbox/CORE-P0-PACKAGE-DECOMPOSITION-RESULT.md на CORE report commit.
- UI: docs/coordination/handoffs/inbox/UI-P0-PACKAGE-DECOMPOSITION-RESULT.md на Coordination commit.
- CORE API types/catalog: web/lib/api/types.ts, web/lib/api/error-catalog.ts.
- UI API types/catalog: те же пути на UI-frontend.
- CORE auth/tenant routes: web/app/api/auth/**, web/app/api/tenants/register/route.ts, web/app/api/tenants/first-workspace/route.ts, web/app/api/workspaces/**, web/app/api/platform/tenants/**.
- CORE product-block route: web/app/api/saas/product-blocks/[block]/route.ts.
- UI consumers: web/components/system/auth-gate.tsx, web/components/layout/profile-menu.tsx, web/components/layout/workspace-switcher.tsx, web/components/support/support-view.tsx, web/components/platform/pending-tenants-view.tsx, CRM/Leads/Agents/Settings consumers and web/lib/nav.ts.
- CI evidence listed in both source reports; runs are not new executions performed for this cross-review.

### 2.3. CI и acceptance evidence

| Evidence | SHA | Result | What it proves / does not prove |
|---|---|---|---|
| UI static acceptance, run 51915488002 | UI a424e217... | Success | npm ci, TypeScript, ESLint, full Vitest, focused Workspace selection tests, color-token checks, production build |
| CORE CI, run 51943971561 | CORE d9167b18... | Success | CORE type/lint/test/build and listed security jobs on that CORE SHA |
| CORE W-4 TC/TX PostgreSQL, run 51943971560 / 51943963388 | CORE d9167b18... | Success, PG16/PG17 | Disposable-cluster PostgreSQL lifecycle/contract suites |
| UI audit companion, run 51943971694 | CORE d9167b18... | Skipped | Not UI acceptance / not PASS |

Neither report provides authenticated UI browser acceptance on the exact pair UI a424e217... + CORE d9167b18.... Responsive screenshot review, physical-device review, VoiceOver/NVDA and authenticated Tenant/Workspace flows remain outstanding. This cross-review did not run tests, workflows, browser E2E or fixtures.

## 3. Таблица замечаний к CORE-декомпозиции

| ID | CORE-пакет | Связанный UI-сценарий | Замечание и доказательство | Серьёзность | Требуемое решение |
|---|---|---|---|---|---|
| CR-01 | P0-B Tenant / Workspace | Registration → pending → approval → active → first Workspace | CORE объединяет registration, activation, first Workspace, Workspace mapping/discovery/switching в один lifecycle package. Сам отчёт говорит, что registration, activation и first Workspace — отдельные idempotent operations; routes и tests перечислены раздельно. Но package acceptance не разложен по пользовательским переходам и failure states. Доказательство: tenant-registration.ts, tenant-activation.ts, tenant-first-workspace.ts; routes /api/tenants/register, /api/platform/tenants/{id}/activate, /api/tenants/first-workspace, /api/workspaces, /api/workspaces/switch; отдельные CORE route/service tests. | HIGH | Сохранить P0-B как технический parent, но выделить самостоятельные acceptance slices: registration, approval/activation, first Workspace, discovery/switch. Не переносить их одним неделимым UX-пакетом. |
| CR-02 | P0-A Auth / Session | Login, session restore, expiry, logout, TOTP | CORE корректно выявляет file-backed auth/session authority в .data/secrets.json и отсутствие доказанной общей session visibility/revocation между app instances. UI имеет AuthGate/ProfileMenu и legacy login hooks, но browser flow login → reload/restore → expiry/401 → relogin → logout не принят. Доказательство: web/lib/server/auth.ts, secrets.ts, /api/auth/status|login|logout|totp|sessions; UI auth-gate.tsx, profile-menu.tsx, web/tests/auth.test.ts; browser shell.check.mjs не является authenticated SaaS flow. | BLOCKER | Отделить account identity/session authority от Tenant membership; определить shared session/revocation topology и принять полный browser lifecycle на разрешённых реальных тестовых identity. |
| CR-03 | P0-B + P0-C | Tenant membership context, Workspace membership, role projection | CORE правильно показывает разные authority sources: account session, Workspace role, Tenant role, Platform Operator. Но resolver resolveTenantRequestContext() и дополнительный provisionTenantWorkspace() membership query не сравнивают scope_generation_epoch с generation_epoch, хотя lifecycle projection и first Workspace path проверяют равенство. Это прямо подтверждено CORE report. | BLOCKER | Единый server-side invariant на каждом protected request и mutation path; stale/future epoch, activation/revocation race и same-session negative tests. UI не должен компенсировать это локальным фильтром или кэшированием. |
| CR-04 | P0-C Authorization | Direct URL, role-gated actions, revoked membership, Platform Operator | Разделение ролей корректно, но CORE признаёт, что route inventory test — статическая классификация, а не runtime доказательство permission semantics. Нет завершённой route-to-principal/scope/method matrix и negative runtime tests по всем чувствительным routes. Доказательство: auth.ts guards, tenant-context.ts, tenant-route-guard-inventory.test.ts, platform-operator-grants.test.ts. | BLOCKER | Для каждого HTTP method зафиксировать principal, scope, permission, guard, service recheck и ожидаемые 401/403/404/409. Проверить cross-Tenant, cross-Workspace, forged IDs/roles, revoked membership и independent Platform Operator grant. |
| CR-05 | P0-D Shared API Contracts | Все UI REST consumers | CORE корректно требует contract-first, но package card не содержит полной матрицы route → request/response fields → UI call-site → error state для всех SaaS endpoints. CORE отдельно признаёт, что actual use of fields всеми UI call-sites не проверено. Доказательство: types.ts, error-catalog.ts, rest-adapter.ts; UI hooks и route consumers; обе decomposition matrices. | HIGH | Добавить API consumer inventory по каждому endpoint: method/path, request DTO, response DTO/nullable fields, role projection, status/error, idempotency, exact UI call-site и contract test. |
| CR-06 | P0-D Shared API Contracts | 409/500/503, duplicate submit, retry after timeout | В CORE и UI types.ts и error-catalog.ts имеют разные blob SHA, но содержимое повторно сравнено: в types.ts отличаются только два комментария; в error-catalog.ts — комментарий и завершающий newline. 27 ApiErrorCode, ApiError fields, HTTP mapping и fallback map одинаковы. Реальный общий gap: fallback для неизвестного HTTP 409 — duplicate; известный body.code сохраняется без проверки canonical HTTP status; endpoint-wide replay/idempotency matrix не закрыта. | MEDIUM / HIGH для mutation replay | Зафиксировать семантику неизвестного 409 (нейтральный conflict-класс предпочтительнее ложного duplicate, но это требует согласования); определить mismatch policy; документировать idempotency/replay отдельно для каждой mutation. |
| CR-07 | P0-B + P0-C | Tenant registration и Platform approval | CORE route POST /api/tenants/register требует verified account session, создаёт pending Tenant + Tenant Admin membership атомарно и возвращает 202 для новой регистрации / 200 для replay, nextAction: platform_approval_required. В UI нет Tenant registration page/consumer; существующий onboarding wizard — legacy AI onboarding. Platform approval UI — отдельная очередь. | HIGH | Не считать registration UX частью существующего login или onboarding wizard. Добавить отдельную UI package card и acceptance для verified session, validation, duplicate/replay, pending state, ожидания approval и последующего входа в Workspace flow. |
| CR-08 | P0-B + P0-C | Tenant membership administration | CORE описывает membership как часть control plane и authorization, но не выделяет полноценный invite/change role/revoke/transfer lifecycle contract. UI /settings и /team используют legacy /api/auth/users*, это не Tenant membership administration. | HIGH | Отдельный Tenant governance package: list/invite, role change, revoke, membership state, owner transfer, scope semantics, audit and permissions. До подтверждения CORE API не показывать эти действия в UI. |
| CR-09 | P0-B / P0-C + SaaS shell | Platform Operator pending queue | CORE верно требует независимый Platform Operator grant. UI page и consumer существуют (/platform/tenants, PendingTenantsView), но NAV_GROUPS в web/lib/nav.ts не содержит Platform Operator entry. E2E route inventory не подтверждает прямой URL/role isolation acceptance. | HIGH | Отдельно решить privileged shell/navigation: отдельная operator shell или guarded direct URL. При любом решении — direct URL, non-operator denial, grant revocation, activation race, cursor paging и keyboard/mobile acceptance. |
| CR-10 | P0-B / P0-C + SaaS shell | Support access and ticket lifecycle | CORE P0 map упоминает Support только как downstream Tenant-scoped consumer; отдельного Support package card нет. UI Support page существует, но не включена в NAV_GROUPS. UI покрывает ticket projection/intake, но не полный admin/notification lifecycle. CORE route содержит отдельные actions transition_ticket, assign_ticket, set_priority, record_first_response, add_comment, toggle_notification_subscription; это разные permission and acceptance slices. | HIGH | Выделить Support read/intake, admin actions, notification preferences/dispatch boundary и SLA projection как самостоятельные acceptance slices. Не считать общий Tenant authorization package доказательством этих сценариев. |
| CR-11 | P0-B + P0-C + product blocks | SaaS Import | CORE P0 decomposition не выделяет SaaS Import consumer package; UI legacy ImportCard отправляет batch в /api/collections/leads/batch. Это не SaaS onboarding import job. SaaS API находится в onboarding product block и допускает CSV/XLSX execution paths. | HIGH | Отдельная SaaS Import package card: upload/parse/mapping/validation/job status/progress/row errors/replay/recovery, Tenant scope, role and mobile/a11y. Legacy Leads import оставить отдельным compatibility flow. |
| CR-12 | P0-B + P0-C + product blocks | SaaS AI assistant list/detail/edit/version/publish | CORE P0 decomposition упоминает AI usage accounting как downstream, но это не заменяет SaaS AI product block UI contract. CORE GET /api/saas/product-blocks/ai возвращает assistants, knowledgeSources, assistantVersions, capabilities.canCreateAssistant, per-assistant canCreateVersion/canPublish/canDisable. UI consumers не найдено; /agents использует legacy /api/collections/agents и /api/ai/*. Provider/model catalog и secret lifecycle не подтверждены. | HIGH | Отдельный SaaS AI UI package; сначала list/read projection, затем create/version/publish/disable только по подтверждённым полям и server authorization. Не подменять legacy Agents и не показывать provider/model controls без CORE catalog contract. |
| CR-13 | P0-E Storage | Любой Tenant/Workspace-scoped UI mutation | CORE выявляет process-local mirror/write-behind и документированное ограничение one process per DB. Это фундаментальная граница для multi-instance SaaS, а не просто backend housekeeping. | BLOCKER | До переноса выбрать deployment topology; при multi-instance доказать конкурентные read/write, invalidation/version fencing, crash/restart replay, search/blob consistency и backup/restore. |
| CR-14 | P0-E Storage | CRM/Support/Import/AI data availability | Storage package объединяет snapshot KV, relational data, blobs, search, migrations, backup/recovery. Это логически единый storage foundation, но его части имеют разные failure modes и тестовые критерии; миграционный acceptance нельзя сводить к одному PG green run. | HIGH | Оставить parent package, но принимать отдельно: relational transactions, KV concurrency, blobs/GC, search indexing, migration/rollback, backup/restore, multi-process runtime. |
| CR-15 | P0-A/P0-B/P0-C + UI consumers | Late response after Tenant/Workspace switch; revoked membership while page open | UI report отмечает отсутствие request-sequence guard в Workspace selection load() для позднего ответа. CORE report требует server epoch fencing, но UI stale-response behavior — отдельная клиентская acceptance задача. | HIGH | UI обязан сбрасывать старые данные и игнорировать ответы прежнего context generation; CORE независимо авторизует каждый запрос. Проверить switch A→B с поздним ответом A, logout/expiry и revocation while open. |
| CR-16 | P0-D + P0-C | Retry / ambiguous response | Общий Retry-After parser — только metadata. CORE верно запрещает automatic mutation replay без idempotency guarantee, но registration replay, workspace provisioning, switching, Support comment/action и Import job имеют разные retry semantics. | HIGH | Для каждой mutation задать idempotency key/replay behavior, safe retry conditions, duplicate response, timeout-after-commit and refresh/reconciliation UX. Не выводить retry policy только из HTTP status. |
| CR-17 | P0-A..P0-E + UI shell | Visual, responsive, keyboard and screen-reader acceptance | CORE P0 decomposition перечисляет server tests/CI и отмечает отсутствие paired authenticated UI acceptance, но не встраивает responsive/accessibility gates как обязательную часть каждого UI consumer. UI report показывает, что текущий UI audit не закрывает responsive screenshots, device review, VoiceOver/NVDA; Support и Platform routes исключены из E2E route list. | BLOCKER для UI transfer acceptance | Для каждого пользовательского пакета иметь route-specific keyboard/focus/error announcement, narrow viewport, zoom, responsive screenshot and screen-reader evidence. Отдельно принять SaaS shell/navigation. |

## 4. Подтверждённые совпадения CORE и UI декомпозиций

1. **Auth/Session:** CORE и UI разделяют session identity и Tenant membership; оба фиксируют, что существующий UI покрывает legacy auth gate, а не полный SaaS onboarding lifecycle.
2. **Tenant/Workspace:** обе стороны подтверждают server-derived context, Workspace selector, first Workspace flow и отдельный generation-epoch blocker.
3. **Authorization:** обе стороны запрещают считать client capability flags полномочиями; Platform Operator должен быть независим от Tenant Admin и global account role.
4. **Shared API:** обе стороны требуют canonical contract, contract-first review и отсутствие автоматического retry mutation без idempotency.
5. **Storage:** CORE отдельно показывает one-process-per-DB constraint; UI не должен импортировать backend store.ts и не может закрывать server/storage gap.
6. **Branch governance:** обе стороны запрещают bulk merge/cherry-pick и считают branch compatibility не production readiness.
7. **Acceptance:** обе стороны различают static tests, CORE PostgreSQL tests, authenticated UI E2E и visual acceptance.
8. **Legacy vs SaaS:** обе стороны разделяют legacy CRM/Leads import и SaaS Import; legacy AI Agents и SaaS AI product block.

## 5. Пропущенные или недостаточно выраженные UI-зависимости

### 5.1. Tenant onboarding lifecycle

UI consumer отсутствует для POST /api/tenants/register. Регистрация создаёт pending Tenant, а не активный Workspace. Следовательно, это отдельная страница/сценарий и отдельный переход ожидания approval. Platform Operator approval queue не является частью регистрации со стороны UI: это отдельная привилегированная функция.

### 5.2. Tenant membership administration

Legacy users/team UI не доказывает Tenant membership governance. Нужен отдельный контракт и UI acceptance для приглашения, назначения/смены Tenant role, отзыва membership и ownership transfer. Не подменять это /api/auth/users*.

### 5.3. Product blocks

- **Support:** page/consumer существует; полный lifecycle и navigation не закрыты. Ticket intake/read, admin actions и notification preferences не должны приниматься одной галочкой.
- **SaaS Import:** consumer отсутствует. Legacy /api/collections/leads/batch не является SaaS durable import job.
- **SaaS AI:** consumer отсутствует. Legacy /agents не является SaaS AI UI. Capability flags являются только presentation guidance.
- **AI usage accounting:** отдельная downstream capability; не смешивать provider usage capture, AI credits ledger и UI product block editor.

### 5.4. SaaS shell и privileged navigation

NAV_GROUPS содержит основные legacy разделы и не содержит Support или Platform Tenants. Существование страницы по прямому URL не равно завершённому UX. Необходимо owner decision по обычной Support навигации и отдельной Platform Operator shell/entry point.

### 5.5. UI state consistency

При смене Tenant/Workspace UI обязан очищать прежние данные и игнорировать поздние ответы от старого контекста. Это client consistency requirement, но не authorization. Серверный epoch guard и server-side membership checks остаются обязательными.

## 6. Предложения по границам и порядку пакетов

CORE parent packages сохранить как архитектурные слои, но уточнить decomposition до проверяемых slices.

| Порядок | Предлагаемый package / slice | Владелец границы | Причина и отдельный acceptance |
|---:|---|---|---|
| 0 | Storage topology & durable data guarantees (CORE P0-E) | CORE | Owner-approved topology; multi-process consistency, migrations, backup/recovery. Блокирует SaaS durability. |
| 1 | Shared API contract baseline (CORE P0-D) | Joint contract; CORE producer, UI consumer reviewer | Freeze exact DTO/error/status/retry semantics; exact call-site mapping. Может анализироваться параллельно с topology. |
| 2 | Account identity & session (CORE P0-A) | CORE auth; UI auth consumer | Login/TOTP/session restore/expiry/logout; shared revocation and cookie policy. Не включать Tenant membership сюда. |
| 3a | Tenant registration | CORE Tenant lifecycle; UI onboarding consumer | Verified account → pending Tenant; validation, duplicate/replay, response state. |
| 3b | Platform approval / activation | CORE control plane; UI Platform Operator consumer | Queue, cursor, strict grant, activation race/audit, epoch update. |
| 3c | First Workspace provisioning | CORE Tenant lifecycle; UI Workspace selector | Active Tenant Admin, atomic mapping/membership, replay/conflict. |
| 3d | Workspace discovery & switching | CORE context/authorization; UI selector | GET projection, switch, stale-response invalidation, revoked membership. |
| 4 | Authorization sub-boundaries: session-only, Tenant/Workspace, Platform Operator, public token routes | CORE | Route-to-principal/scope/method matrix and negative runtime tests; keep authority sources distinct. |
| 5 | SaaS shell/navigation | UI, dependent on accepted CORE contracts | Direct URL, route guard states, Support and Platform navigation, mobile and a11y. |
| 6a | Support intake/read | CORE Support block + UI Support consumer | Tenant/member visibility, ticket create/read/comment and ambiguous POST. |
| 6b | Support administration | CORE Support block + UI admin consumer | Status/assign/priority/first response and Tenant Admin reauthorization. |
| 6c | Support notification preferences | CORE Support block + UI preferences consumer | Recipient isolation, dispatchEnabled:false messaging, no implied dispatch. |
| 7 | SaaS Import | CORE onboarding block + new UI consumer | Upload, mapping, durable job lifecycle, row outcomes, replay/recovery. Keep legacy Leads import separate. |
| 8 | SaaS AI | CORE AI block + new UI consumer | List/read first; capabilities; assistant/version/publish/disable; provider catalog only when available. |
| 9 | Tenant membership administration | CORE membership/RBAC contract + new UI consumer | Invite, role, revoke, audit, owner transfer and permissions. |
| 10 | Legacy CRM/Leads/AI/Import compatibility | UI + existing CORE legacy routes | Preserve and separately test; do not silently relabel as SaaS product blocks. |

**Порядок:** Storage topology and shared contracts are parallel architecture tracks. Auth/session and Tenant lifecycle follow the approved authority model. Authorization must be accepted before business product blocks. Shell and each product consumer then pass independent UI acceptance. This sequence is dependency order, not permission to implement or transfer.

## 7. Матрица CORE package → UI consumer → acceptance

| CORE package / slice | Actual UI consumer | API / projection | Minimum acceptance |
|---|---|---|---|
| P0-A Auth / Session | AuthGate, ProfileMenu, auth hooks | GET /api/auth/status; POST /api/auth/login, /logout; TOTP/session routes | Real browser login, reload restore, TOTP/backup code, expiry/401, logout, stale cache blocked, accessible/mobile forms |
| P0-B Tenant registration | **No consumer** | POST /api/tenants/register; response includes tenant status/epoch, membership role/status/scope epoch, replayed, nextAction | Verified session, validation, pending state, 202/200 replay, duplicate conflict, no Workspace before approval |
| P0-B Platform approval | PendingTenantsView | GET /api/platform/tenants/pending; POST /api/platform/tenants/{tenantId}/activate | Platform Operator grant only, direct URL denial, cursor, activation race, audit, epoch and session refresh |
| P0-B First Workspace | WorkspaceSwitcher | POST /api/tenants/first-workspace | Active Tenant Admin, mapping/membership atomicity, conflict/replay, pending Tenant denied |
| P0-B Workspace discovery/switch | WorkspaceSwitcher, AppShell | GET /api/workspaces (workspaces, active/default IDs, context kind/status/role/capabilities); POST /api/workspaces/switch | Tenant/member/admin projections, cross-Tenant denial, revoked membership, late old-context response ignored |
| P0-C Authorization | AuthGate, NoAccess, nav/sidebar, Platform and Support consumers | Guarded route methods; server Tenant resolver and independent operator grant | Route matrix, direct URL and mutation negatives, 401 vs 403 vs context errors, stale epoch and revocation |
| P0-D Shared API | All REST hooks and pages | 27 ApiErrorCode, ApiError(code/detail/retryAfterMs), REST adapter | Contract parity, empty/non-JSON/unknown code, 409 fallback, code/status mismatch, Retry-After, endpoint-specific idempotency |
| P0-E Storage | Indirectly all Tenant/Workspace consumers | Workspace-scoped KV/relational/blob/search and migrations | Multi-process overlapping writes, crash/restart, stale overwrite prevention, tenant isolation, blob/search, backup/restore |
| Support product block | Existing SupportView | GET/POST /api/saas/product-blocks/support; ticket/events/SLA/incidents/notifications projection | Ticket list/create/comment, member vs admin scope, status/assign/priority, subscription recipient isolation, no implied notification dispatch |
| SaaS Import | **No consumer**; legacy ImportCard is separate | Onboarding product block import actions | Upload/mapping/validation, job progress, row-level result, retry/replay, tenant scope, accessible error recovery |
| SaaS AI | **No consumer**; AgentsView is legacy | GET /api/saas/product-blocks/ai: assistants, knowledgeSources, assistantVersions, capabilities | DTO rendering, capability affordances, server denial, version/publish/disable, no invented provider/model choices |
| Tenant membership administration | **No confirmed consumer**; Settings/Team are legacy account management | No confirmed Tenant membership CRUD/invite contract in UI | Invite, role change, revoke, ownership transfer, member isolation and audit |
| SaaS shell/navigation | AppShell, Sidebar, Topbar, mobile tabbar, nav config | Route map and CORE projections | Support/Platform placement, direct URL access, mobile/responsive, keyboard, focus, VoiceOver/NVDA |

## 8. Shared-file ownership и contract gaps

| File / boundary | Рекомендованный owner | Cross-review conclusion |
|---|---|---|
| web/lib/api/types.ts | Joint contract; CORE producer/steward, UI consumer reviewer | 27 error codes and ApiError fields match semantically. Blob difference is comments only. DTO inventory beyond this file still needed. |
| web/lib/api/error-catalog.ts | CORE owns server status semantics; UI reviews consumer fallback | HTTP map/fallback map are semantically identical. Unknown 409 → duplicate and known-code/status mismatch remain open behavior questions. |
| web/lib/api/rest-adapter.ts | UI | Exact blob matches across snapshots. UI owns parsing/client behavior; CORE confirms response envelope compatibility. |
| web/lib/server/store.ts | CORE only | Backend storage/error envelope; not a shared UI file and must not be copied from UI branch. |
| web/lib/server/auth.ts, Tenant services, guards, SQL/migrations | CORE only | UI submits consumer requirements and validates UX; no client-side compensation for missing authorization. |
| web/lib/workspace-selection.ts, WorkspaceSwitcher, AppShell, nav | UI | UI owns state, rendering and stale-response invalidation; CORE owns authoritative context and permissions. |
| .github/workflows/ui-audit.yml and fixture harness | Joint operational boundary | CORE approves DB/identity/permissions/safety; UI approves browser scenarios/artifacts. Existing destructive fixture is not authorized by this review. |
| AGENTS.md | Product owner / Coordinator | Canonical governance must be decided centrally; neither stream overwrites the other. |

### Contract gaps to close

1. Exact DTO schemas and fields for every route consumed by UI, including nullability, pagination, replay indicators and state enums.
2. Canonical error envelope and code/status consistency policy.
3. Unknown 409 fallback semantics.
4. Endpoint-specific idempotency and ambiguous response recovery, especially after server commit but before client receives response.
5. Tenant/Workspace context invalidation and stale response handling.
6. Route-specific permission projection versus server reauthorization.
7. Compatibility/versioning policy for future DTO changes.

## 9. Блокеры и условия приёмки

### Blockers

- **B-01 Storage:** target deployment topology and multi-instance write consistency are not accepted.
- **B-02 Tenant epoch:** authoritative request resolver and mutation paths do not consistently enforce generation fencing.
- **B-03 Authorization:** full route-to-principal/scope/permission matrix and runtime negative tests are outstanding.
- **B-04 Auth:** shared session/revocation model and authenticated browser lifecycle are not accepted.
- **B-05 UI consumers missing:** Tenant registration, SaaS Import, SaaS AI and Tenant membership administration consumers are absent.
- **B-06 Product acceptance split:** Support actions/preferences and Platform Operator navigation are not independently accepted.
- **B-07 API contract:** route-to-call-site DTO inventory, 409 fallback, status mismatch and mutation idempotency are incomplete.
- **B-08 UI quality gates:** authenticated browser E2E, responsive/device review, keyboard/focus and VoiceOver/NVDA evidence are absent.
- **B-09 Test fixture:** no synthetic identity or destructive fixture may be run under this task; future acceptance requires separately approved safe environment and exact scope.

### Conditions before any package is marked transferable

Each package/slice must carry:
- exact CORE/UI source SHA and report SHA;
- route, method, request/response DTO and exact UI call-site;
- principal, Tenant/Workspace scope and permission source;
- error/status, replay/idempotency and ambiguous response behavior;
- CORE route/service tests and UI component/consumer tests;
- authenticated browser tests where identity/context matters;
- responsive, keyboard, screen-reader and route visual evidence;
- CI run URL and exact tested SHA;
- owner/Coordinator approval for the specific transfer slice.

Static tests, PostgreSQL integration, security route tests, authenticated browser E2E and visual acceptance must remain distinct evidence classes.

## 10. Итоговая рекомендация

**ACCEPT WITH GAPS**

CORE P0 decomposition принимается как корректная верхнеуровневая техническая карта и список фундаментальных блокеров, но с обязательными дополнениями перед внесением package cards в единый migration/integration plan.

Причины не выставлять полный ACCEPT:
- lifecycle и authorization package acceptance недостаточно разложены по UI сценариям;
- отсутствуют отдельные product-block package cards и Tenant membership governance slice;
- нет полной route → DTO → UI consumer matrix;
- нет authenticated UI и visual/accessibility acceptance на согласованной паре SHA.

Причины не требовать полного REWORK архитектурных parent packages:
- CORE уже различает основные authority boundaries;
- generation epoch, storage topology и route authorization blockers явно обнаружены;
- отдельные lifecycle operations и route tests перечислены;
- shared-file ownership и no-bulk-transfer rules в целом согласованы с UI.

### Вердикт по готовности к переносу

**NO-GO — TRANSFER**

Не переносить CORE P0 или UI consumers сейчас. Не объединять ветки. Сначала Координатору следует добавить перечисленные slices и acceptance gates в общую карту, получить решения владельца по topology/navigation/test identities и закрыть CORE security/storage blockers. После этого выбирать один небольшой package slice и проводить paired acceptance на точных SHA.

## 11. Границы выполненной работы

**Выполнено:** повторно подтверждены расположение отчётов и актуальные refs; прочитаны CORE и UI decomposition reports; повторно сравнены API types/error catalog/rest adapter; проверены ключевые CORE registration/product-block routes и UI navigation; сформированы замечания, package slices, acceptance matrix, ownership и blockers.

**Не выполнялось:** продуктовый код, тесты, workflow, конфигурация, SQL, миграции, инфраструктура и три основных реестра не изменялись; тесты/workflows/browser E2E/fixtures не запускались; merge/rebase/cherry-pick не выполнялись; новые ветки не создавались; CORE и UI не изменялись; согласование с CORE-агентом не проводилось.

**Единственное разрешённое изменение:** добавление этого аналитического отчёта в Coordination.


## 12. Post-review ref recheck

После создания отчёта выполнена повторная проверка refs:
- main остался на 2f3c312d6f779d6f13e76c212ec8cbb24e721d2f;
- UI-frontend остался на a424e2173cd90da873e426a7138dd3c6534d2456;
- Coordination содержит только этот новый commit поверх исходного отчёта UI package decomposition;
- CORE branch продвинулся на один commit поверх fb77223a456086d5a4fbdd1543d0460416862f21. Compare показывает только добавление файла CORE-CROSS-REVIEW-UI-P0-RESULT.md; продуктовые исходники в этом переходе не изменялись.

Новый CORE cross-review документ не открывался и не использовался при формировании настоящего независимого заключения. Это post-review ref observation, а не согласование с CORE. Для настоящего cross-review использован именно CORE package decomposition report fb77223... и продуктовый code snapshot d9167b18....

Точный новый CORE HEAD SHA не был возвращён доступным branch-compare ответом; поэтому он здесь не угадывается. Для повторного запуска следующей задачи его необходимо получить заново до анализа.
