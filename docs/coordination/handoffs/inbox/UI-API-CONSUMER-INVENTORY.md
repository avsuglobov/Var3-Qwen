# UI API CONSUMER INVENTORY — CORE ↔ UI SHARED API CONTRACT FREEZE

**Дата:** 2026-12-26  
**Роль:** UI — Frontend Architecture and Product Interface  
**Тип:** независимая инвентаризация фактических UI consumers; не является согласованным API freeze  
**Результат:** опубликован UI consumer inventory; ожидание независимого CORE inventory сохраняется.

## 1. Область и проверенные SHA

### 1.1. Актуальные refs

| Ref | Текущий HEAD на момент проверки | Использование |
|---|---|---|
| `main` | `2f3c312d6f779d6f13e76c212ec8cbb24e721d2f` | baseline |
| `UI-frontend` | `a424e2173cd90da873e426a7138dd3c6534d2456` | UI producer/consumer snapshot |
| `saas/w4-product-foundation` | `f55dbf8de3cef6a2f3e2877ceeee92f05de73f64` | актуальная CORE ветка, документация |
| `Coordination` | `330daebe75286967dd15bb16100327e7ae2796ce` | актуальная координационная документация |

CORE product-code snapshot для API-проверки: `d9167b182e7834b15c46ec067194581534ce6164`. Сравнение от этого SHA до CORE HEAD `f55dbf8...` показывает только добавление/обновление документов decomposition/cross-review; продуктовые исходники в этом переходе не изменялись. Все API source paths ниже проверены на CORE branch, кодовая версия — `d9167b...`.

UI source snapshot: `a424e2173cd90da873e426a7138dd3c6534d2456` — совпадает с текущим UI HEAD. Coordination source snapshot — `330daebe...`.

### 1.2. Исходные документы и blob SHA

| Документ | Ref | Blob SHA |
|---|---|---|
| `CORE_INVENTORY.md` | Coordination `330daebe...` | `476508d867f275e56037215ba022eb021e4da964` |
| `UI_INVENTORY.md` | Coordination `330daebe...` | `aaace3a4ab0c5a62e525fa741186df845997b4a3` |
| `MIGRATION_REGISTER.md` | Coordination `330daebe...` | `5760163295964685f79f27a0b110c4dded3f40ef` |
| CORE decomposition | CORE `f55dbf8...` | `8c5fa5daeeaac526c64acca25c5bdd608653345b` |
| UI decomposition | Coordination `330daebe...` | `6abc60e7b0a0ae9d02c38f1eef629e926b1f38eb` |
| CORE cross-review | CORE `f55dbf8...` | `9027da641dcfdff25f9ff9fdf486e42c29b6a600` |
| UI cross-review | Coordination `330daebe...` | `7ec7c87bbc975a2d5f9186e07d2f5fd4b6a8d58a` |
| Unified integration plan | Coordination `330daebe...` | `d72184c45f5d350e5ba6fe391141acffbd8ee81a` |

Также прочитаны Coordination governance: `README.md`, `WORKSTREAMS.md`, `INTEGRATION_CONTRACTS.md`, `HANDOFF_REGISTER.md`, `DECISIONS.md`, `BLOCKERS.md`, `INTEGRATION_STATUS.md`, `BASELINE.md`. Исторические SHA внутри append-only реестров не принимались за текущие HEAD.

### 1.3. Ключевые source files

- CORE API types/catalog/adapter: `web/lib/api/types.ts`, `web/lib/api/error-catalog.ts`, `web/lib/api/rest-adapter.ts`.
- CORE routes: `web/app/api/auth/**`, `web/app/api/tenants/**`, `web/app/api/workspaces/**`, `web/app/api/platform/tenants/**`, `web/app/api/saas/product-blocks/[block]/route.ts`.
- CORE services: `web/lib/server/tenant-registration.ts`, `tenant-first-workspace.ts`, `tenant-context-store.ts`, `tenant-context.ts`, `tenant-activation.ts`.
- UI consumers: `web/lib/api/hooks.ts`, `web/components/system/auth-gate.tsx`, `web/components/layout/profile-menu.tsx`, `web/components/layout/workspace-switcher.tsx`, `web/components/platform/pending-tenants-view.tsx`, `web/components/support/support-view.tsx`, `web/lib/nav.ts`.
- UI API client: `web/lib/api/rest-adapter.ts`; direct SaaS fetch consumers do not currently use this shared adapter.

## 2. Краткое резюме

1. **Фактически подключённые SaaS/control-plane UI consumers:** Auth/Session, Workspace discovery/switch/create/first-workspace, Platform Operator pending queue/activation, Support read/intake.
2. **API существует, но UI consumer отсутствует:** Tenant registration, SaaS Import, SaaS AI. Legacy onboarding wizard, Leads import и Agents UI не являются этими consumers.
3. **Tenant membership administration UI/API lifecycle не подтверждён.** `/api/auth/users*` — legacy/global account user administration, не Tenant membership management.
4. **Shared API error types/catalog совпадают семантически:** 27 ApiErrorCode; различия blob SHA в `types.ts` и `error-catalog.ts` — комментарии/форматирование. `rest-adapter.ts` совпадает byte-for-byte.
5. **Реальные контрактные вопросы:** неизвестный HTTP 409 fallback остаётся `duplicate`; известный `body.code` побеждает даже при несовместимом HTTP status; часть auth/workspace routes возвращает ошибки без `code`; direct-fetch UI consumers разбирают ошибки по HTTP status/message, а не через ApiError.
6. **Retry:** глобальная TanStack Query конфигурация отключает retry запросов; REST adapter не повторяет запросы; прямые fetch consumers также не делают автоматический retry. Но безопасность повторов определяется отдельно для каждой mutation. Retry-After — только метаданные.
7. Это UI-side inventory, а не общий freeze. До независимого CORE inventory, owner decisions и route-specific reconciliation контракты имеют статус **candidate / source-confirmed**, не «согласованы для интеграции».

## 3. Реестр фактических UI consumers

### 3.1. Auth / Account / Session — prerequisite layer, не Tenant membership

| Endpoint | Request DTO | Response DTO | Фактически используемые UI поля | Scope / authority | Ошибки и retry/replay | UI consumer / tests |
|---|---|---|---|---|---|---|
| `GET /api/auth/status` | Нет | `{mode, unlocked, user, setupCodeRequired}`; user: `login, role, email, timezone` или null. mode: `open`, `setup`, `pin`, `users`. | `mode`, `unlocked`, `user.login/role/email/timezone`, `setupCodeRequired`. | Account session. Endpoint открыт; server читает session cookie и account auth state. Не определяет Tenant membership. | В route нет типизированной error response для обычного status read. UI `authFetch` бросает Error по message. Query retry отключён в `Providers`. | `useAuthStatus`, `AuthGateScreen`, `ProfileMenu`; CORE/UI `web/tests/auth.test.ts`; browser `shell.check.mjs` — open-mode harness, не authenticated SaaS flow. |
| `POST /api/auth/login` | `{login,password,code?}`; PIN migration: `{pin}`; `code` — TOTP/backup code. | 200: `{ok:true, usedBackupCode?:true}` + session cookie. При TOTP challenge: 401 `{message,totpRequired:true}`. | Hook типизирован как `{ok:boolean}`; AuthGate использует `totpRequired` для второго шага. Дополнительное `usedBackupCode` hook не типизирует и UI не использует. | Account identity; не выдаёт Tenant role/Workspace access. | 401 неверный login/password/PIN, lockout, TOTP required; 400 `validation` если auth не настроен; errorResponse для иных исключений. 401 body в основном message-only, не `ApiErrorCode`. Повтор login — только явное действие пользователя; mutation retry отключён. | `useLogin`, `AuthGateScreen`; `web/tests/auth.test.ts`, security/auth guard tests. |
| `POST /api/auth/logout` | Нет | 200 `{ok:true}` + cookie clear. | `ok` и успешная инвалидизация query cache. | Текущая account session. | 401 при отсутствующей/истёкшей сессии, body message-only. Не повторять автоматически. | `useLogout`, `ProfileMenu`; `web/tests/auth.test.ts`. |
| `POST /api/auth/bootstrap` | `{login,password,password2,pin?,setupCode?}` | 200 `{ok:true}` + session cookie первого администратора. | Только `ok`; форма использует login/password confirmation и setup/PIN fields. | Первичная настройка локального account auth. Это не Tenant registration. | 400 validation; 409 `duplicate`, если users уже созданы; rate-limited setup code. В route bootstrap сериализован process-local chain; кластерная сериализация не доказана. Не retry mutation автоматически. | `useBootstrapAdmin`, setup mode `AuthGate`; `web/tests/auth.test.ts`. |
| `GET /api/auth/sessions` | Нет | `{items:[{createdAt,current}], current:number|null}` | Хук ожидает items/current; экран управления сессиями. | Только сессии текущего account user. | 401 через guard; типизированный status/error envelope не гарантирован во всех ветках. GET можно повторить вручную; глобальный query retry=false. | session settings hook в `web/lib/api/hooks.ts`; `web/tests/auth.test.ts`. |
| `DELETE /api/auth/sessions` | `{all?:boolean}` | `{ok:true,killed:number,loggedOut:boolean}` | `ok/killed`; пользовательский сценарий «выйти на других устройствах»/«выйти везде». | Только собственные account sessions; `all:true` включает текущую. | 401; errorResponse при исключении. Повторный DELETE может дать другой killed count; endpoint не документирован как idempotent result contract. | `useRevokeSessions` в `web/lib/api/hooks.ts`; `web/tests/auth.test.ts`. |
| `GET /api/auth/totp` | Нет | `{enabled,hasSecret,hasBackupCodes}` | UI security settings отображает включённость и наличие резервных кодов. | Собственная account identity. | 401/ошибка guard; GET без автоматического retry. | `useTotpStatus`; `web/tests/auth.test.ts` и security settings tests. |
| `POST /api/auth/totp` | `{action:"setup"|"enable"|"disable"|"regenerate",code?,password?}` | Action-specific: setup secret/otpauth URI; enable — enabled + одноразовые backup codes; disable/regenerate — status/codes. | `enabled`, secret/otpauth URI, backup codes только при выдаче. | Собственная account identity; не Tenant membership. | Validation/401 и domain failures; повтор setup/regenerate может выпустить новый secret/code set. Не повторять автоматически. | `useTotpMutation`; `web/tests/auth.test.ts`. |

**Разделение authority:** account role `admin/manager/viewer` не является Tenant role `tenant_admin/member`, Workspace role `admin/manager/viewer` или Platform Operator grant. Authenticated account session сама по себе не доказывает membership в Tenant.

### 3.2. Tenant registration и Workspace lifecycle

| Endpoint | Request DTO | Response DTO | Фактически используемые UI поля | Scope / required authority | Errors / retry / replay | UI consumer / tests |
|---|---|---|---|---|---|---|
| `POST /api/tenants/register` | Strict `{name}`, trim, 1–100 chars. User ID берётся только из verified session. | `{ok,tenant:{id,name,status,generationEpoch},replayed,membership:{role,status,scopeGenerationEpoch},nextAction:"platform_approval_required"}`; 202 new, 200 replay. | **Нет UI consumer.** Поля пока не читаются UI. | Verified account session; создаёт pending Tenant и initial Tenant Admin membership атомарно. Не создаёт Workspace. Approval отдельно. | 401 `authentication_required`; 400 `validation_error`; 409 `tenant_registration_conflict` при нескольких existing registrations; service retry возвращает существующий Tenant и `replayed:true`. Новое имя при replay не меняет исходное. Нет explicit idempotency key. | UI consumer отсутствует. CORE `tenant-registration.test.ts` проверяет service atomicity/replay; отдельная authenticated browser registration acceptance отсутствует. |
| `GET /api/workspaces` | Нет | `{workspaces:[{id,name,slug,plan,createdAt}],activeWorkspaceId,defaultWorkspaceId,context:{kind,tenantStatus,tenantRole,capabilities:{canProvisionFirstWorkspace,canCreateWorkspace}}}`. Lifecycle kinds включают `legacy_default`, `tenant_pending_approval`, `tenant_active_no_workspace`, `workspace_selection_required`, `workspace_selected`, `tenant_unavailable`, `tenant_context_ambiguous`. | `workspaces[].id/name`, `activeWorkspaceId`, `context.kind/tenantStatus/tenantRole/capabilities.*`. UI не использует `slug/plan/createdAt` в selector; `defaultWorkspaceId` входит в тип, но не является основой selection. | Account session + durable Tenant membership + approved Workspace mapping. Tenant Admin видит все approved Workspaces Tenant; member — только при Workspace membership. | 401 guard; 503 при недоступном PostgreSQL control plane; прочие errors через `errorResponse`. GET можно вручную обновить; query retry глобально false. | Прямой fetch в `WorkspaceSwitcher.load()`; `web/tests/workspaces-lifecycle.route.test.ts`, `workspace-selection.test.ts`, `workspace-context.test.ts`, `tenant-context.test.ts`, `tenant-workspaces-route.test.ts`. |
| `POST /api/tenants/first-workspace` | Strict `{name}`, 1–100 chars. Tenant/User/Workspace IDs клиентом не передаются. | New 201 / replay 200: `{ok,workspace:{id,name,slug},activeWorkspaceId}`. Server также меняет active Workspace в session. | UI проверяет `response.ok`, не использует поля ответа и делает page reload; capability используется только для affordance. | Session-only entry point; service требует ровно один active Tenant Admin membership с `scope_generation_epoch = generation_epoch`; Tenant должен быть active. | 401 `authentication_required/session_expired`; 503 `session_unavailable/unavailable`; 403 `active_tenant_admin_required`; 409 `first_workspace_conflict`; validation 400. Deterministic replay: если один approved Workspace уже создан, возвращается он с 200. | Прямой fetch в `WorkspaceSwitcher.createWorkspace()`; CORE `tenant-first-workspace-route.test.ts`, `tenant-first-workspace.test.ts`; UI `workspace-selection.test.ts`. |
| `POST /api/workspaces` | Strict `{name}`, 1–100 chars. | 201 `{ok:true,workspace:{id,name,slug}}`. | UI проверяет status и reload; response fields не читает. | Active Tenant context; `guardTenantApi(req,"admin")`, server service rechecks active Tenant Admin. Tenant ID не принимается от клиента. | 401 session; 403 tenant context/authorization; 400 validation; errorResponse для остальных. No explicit idempotency key/replay contract. При timeout после commit исход mutation неоднозначен. | Прямой fetch в `WorkspaceSwitcher.createWorkspace()`; CORE workspace route/service tests; UI selection tests. |
| `POST /api/workspaces/switch` | `{workspaceId}`; null/undefined/"default" переключает legacy default; обычный ID должен пройти format check. | `{ok:true,activeWorkspaceId:string|null}`; session cookie state изменяется. | UI отправляет выбранный ID, проверяет только `response.ok`, затем reload; не использует `activeWorkspaceId` из ответа. | Account session; non-default Workspace проверяется durable Tenant resolver. Tenant Admin может перейти в approved Workspace Tenant; member требует Workspace membership. | 401 session; 403 membership/mapping (часть веток message-only); 503 resolver unavailable (message-only); validation 400. Повтор того же desired Workspace практически state-setting, но formal idempotency contract/key отсутствует. | Прямой fetch в `WorkspaceSwitcher.switchTo()`; `web/tests/auth.test.ts`, `tenant-authorization-guard.test.ts`, `tenant-context.test.ts`. |

**Подтверждённое DTO уточнение:** CORE workspace discovery service возвращает дополнительные поля `slug/plan/createdAt`; UI selection model использует только `id/name`. Это допустимый additive response, но общий контракт должен отдельно различать полный server DTO и фактически используемый UI subset.

### 3.3. Platform Operator

| Endpoint | Request DTO | Response DTO | UI fields actually used | Scope / authority | Errors / retry / replay | UI consumer / tests |
|---|---|---|---|---|---|---|
| `GET /api/platform/tenants/pending?limit=&q=&after=` | Query: limit default 20, 1–100; q max 100; after cursor max 512. | `{items:[{id,name,status:"pending",createdAt,generationEpoch:string}],nextCursor:string|null,hasMore:boolean}`. | UI валидирует и использует id/name/status/createdAt/generationEpoch, cursor и hasMore; запрашивает limit=20 и передаёт q/after. | Независимый `guardStrictPlatformOperatorApi`; Tenant Admin и account admin не дают это право автоматически. | 401 authentication_required; 403 platform_operator_required; 400 validation; 503 unavailable. UI ручное обновление/пагинация; no automatic retry. | `PendingTenantsView.loadPage()`; CORE `platform-pending-tenants.route.test.ts`, `platform-operator-grants.test.ts`; UI browser route acceptance отсутствует. |
| `POST /api/platform/tenants/{tenantId}/activate` | Strict empty object `{}`; tenantId UUID path. | `{ok:true,tenant:{id,status:"active",generationEpoch}}`. | UI отправляет `{}`; проверяет `ok===true` и `tenant.status==="active"`; id/epoch в дальнейшем не использует, обновляет pending queue. | Только active independent Platform Operator grant. Activation rechecks actor and Tenant pending state. | 401 authentication_required; 403 platform_operator_required; 400 validation_error; 404 tenant_not_found; 409 tenant_not_pending / tenant_admin_required; 500 internal_error. Не idempotent after success: повторная активация не возвращает успешный replay, а конфликтует. UI при 409 обновляет очередь; при network ambiguity просит обновить состояние перед повтором. | `PendingTenantsView.activateSelected()`; CORE `tenant-activation.test.ts`, `platform-operator-grants.test.ts`; UI E2E direct URL/grant isolation отсутствует. |

### 3.4. SaaS Support product block

Base path: `/api/saas/product-blocks/support`. Все методы проходят `guardTenantApi`; Tenant/Workspace/user/role берутся из server context, а не из request body.

| Method | Request DTO / query | Response DTO | Фактический UI consumer и поля | Permissions / errors | Retry / replay / tests |
|---|---|---|---|---|---|
| GET | Нет | `tickets, ticketEvents, slaPolicies, incidents, components, incidentUpdates, notificationSubscriptions, inAppNotifications, notificationDispatchEnabled`. Ticket fields включают id/workspace/requester/assignee/subject/status/priority/category/timestamps и nested sla projection. | `SupportView.load()` валидирует все массивы и dispatch flag; использует ticket id/subject/status/priority/requester/timestamps/SLA; ticket event history; public incidents/components/updates; notification subscriptions and in-app notification status. | Member видит только собственные tickets; Tenant Admin — Tenant tickets и SLA policies. Incident/component projection public-visible. | 401/403 через Tenant guard; validation/not_found/unavailable/internal_error через `errorResponse`. GET — manual refresh; global query retry false. | CORE `saas-product-blocks-support-route.test.ts`, `platform-support-incidents-api.test.ts`; UI отдельного Support component test нет. |
| POST — create ticket | `{subject,description,priority?,category?}`; subject ≤240, description ≤10000; priority defaults normal. Tenant/workspace/requester не передаются. | 201 `{id,status:"open"}`. | `SupportView.createTicket()` отправляет subject/description/priority/category; проверяет 201, id и status=open; показывает id и перечитывает GET. | Tenant member can create ticket in server context. | 400 validation; 401/403 guard; 5xx standardized by errorResponse. No idempotency key; duplicate ticket possible if request committed but response lost. UI сообщает, что обращение могло сохраниться, и просит обновить список; не повторяет автоматически. | Единственный фактический SaaS Support mutation consumer. CORE Support route tests; UI component-specific tests отсутствуют. |
| POST — create SLA policy | `{action:"create_sla_policy",planCode,firstResponseMinutes?,resolutionMinutes?,businessCalendarId?,escalationRules?}`. | 201 `{id,planCode,version}`. | UI consumer отсутствует; SupportView только читает SLA projection. | Tenant Admin only. | 400 validation; 403 forbidden; 5xx errorResponse. No idempotency contract documented. | CORE Support route tests; no UI consumer. |
| POST — subscribe notifications | `{action:"subscribe_notifications",channel?:"in_app",eventTypes:[...]}`. | 201 subscription fields `id,channel,event_types,enabled,created_at` + `dispatchEnabled:false`. | UI читает subscriptions/notifications, но не вызывает subscribe action. | Recipient is current user; only in_app channel accepted. | 400 validation; 403/401 guard. Upsert by tenant+recipient+channel; repeated same target updates eventTypes/enabled rather than creating another row. Dispatch remains disabled. | CORE Support route tests; no UI mutation consumer. |
| PATCH — ticket actions | `transition_ticket:{ticketId,status}`; `assign_ticket:{ticketId,assigneeUserId}`; `set_priority:{ticketId,priority}`; `record_first_response:{ticketId}`; `add_comment:{ticketId,comment}`; each includes action. | Action-specific: ticket id/status/updatedAt; assigneeUserId; priority; firstResponseAt and optional alreadyRecorded; comment `{ticketId,created:true}`. | **No UI PATCH consumer.** UI is read/intake only. | Transition/assign/priority/first-response Tenant Admin only; comment requester or Tenant Admin; assignment target must be active Tenant member. | 400 validation; 403 forbidden; 404 not_found; 409 conflict for illegal transitions. first-response replay returns alreadyRecorded; comment has no idempotency key and may duplicate on ambiguous retry; status/assign/priority may create duplicate event history on replay. | CORE Support route tests; UI action/permission/browser tests absent. |

**Ограничения Support DTO:** `notificationDispatchEnabled:false`; email/webhook delivery не обещается. Business-calendar SLA evaluation deferred; read/ack and notification dispatch lifecycle are not implemented. Existing `notification-bell.tsx`/events UI is legacy `/api/events`, not SaaS Support notification consumer.

### 3.5. SaaS Import / Onboarding product block — API есть, UI consumer отсутствует

Base path: `/api/saas/product-blocks/onboarding`; methods GET/POST/PATCH. All operations use Tenant context; write/import actions require Tenant Admin. Existing `ImportCard` uses legacy `/api/collections/leads/batch` and is not this consumer.

| Method/action | Request DTO | Response DTO | UI consumer / fields | Scope / errors | Retry / replay / tests |
|---|---|---|---|---|---|
| GET | No query | Admin: `{runs,importJobs}`; member: empty arrays. Run projection includes id/status/template/configuration/failure/timestamps. Import job projection includes id/run/sourceFormat/targetWorkspace/status/row counts/mapping/validationReport/sourceDigest/createdAt. | **No SaaS UI consumer.** Legacy Leads Import does not read these DTOs. | Tenant scoped; member gets empty result; Admin sees Tenant-wide metadata. | Guard errors; DB/runtime errors via errorResponse. GET can be manually retried. | CORE `saas-product-blocks-onboarding-route.test.ts`, contract/importer tests; UI only legacy `leads.test.ts`, `importer.test.ts`. |
| GET with `importJobId` | Query: importJobId UUID, afterRow default 0, limit default 100 (1–200). | `{job,summary,snapshotReconciliation,rows,nextAfterRow}`; row outcome fields include row_number, digest, status, lead_id, error_code, attempt_count and timestamps. | No consumer. | Tenant Admin only; member gets forbidden. | 400 validation; 403 forbidden; 404 not_found; 5xx. GET retry manually safe after current authorization. | CORE onboarding route/import recovery tests. |
| POST `create_run` | `{action:"create_run",templateId?,templateVersion?,configuration?}`. | 201 `{id,status:"draft"}`. | No consumer. | Tenant Admin. | 400 validation; 403 forbidden; no idempotency key; new random run ID. | CORE onboarding route tests. |
| POST `create_import` | `{action:"create_import",sourceFormat,targetWorkspaceId,rows?,mappings:[{sourceField,targetField,required}],sourceDigest,onboardingRunId?}`. Supported formats: csv/json/xlsx/crm_export. | 201 `{id,status:"pending",executionEnabled:false}`. | No consumer. | Tenant Admin; target Workspace is validated in Tenant context. | 400 validation; 403 forbidden; random job ID; no request idempotency key/replay contract is visible for job creation. Do not retry blindly after ambiguous response. | CORE onboarding route tests. |
| POST `execute_import` | `{action:"execute_import",importJobId,records:[scalar row objects]}`; up to 2000 rows. | Completed job projection plus `executionEnabled:true,sourceDigest,rowOutcomesPersisted:true,rowOutcomeSummary`; completed replay returns `{importJobId,status:"completed",idempotentReplay:true}`. | No consumer. | Tenant Admin; server validates source digest, row count, approved active target Workspace and durable row outcome state. | 400 validation; 403 forbidden; 404 not_found; 409 conflict; 503 unavailable. Execution keyed by existing job ID and serialized; row digest/lead identity supports deterministic recovery. | CORE onboarding/importer/contract tests. |
| POST `execute_import_csv` / `execute_import_xlsx` | `{action,fileName,csvBase64|xlsxBase64,importJobId,...}`; strict extension/base64, non-empty file ≤5 MB. | Same execution response and durable row summary. | No consumer. | Tenant Admin; server parses file and executes under Tenant context. | 400 validation, 403 forbidden, 409 conflict, 503 unavailable. Job-level execution replay is distinct from job creation. | CORE onboarding/importer tests. |
| POST `provision_workspace` | `{action:"provision_workspace",onboardingRunId,name}`. | 201 includes onboardingRunId/status=active and provisioned Workspace result. | No consumer for this SaaS onboarding-run action; WorkspaceSwitcher uses dedicated `/api/tenants/first-workspace` and `/api/workspaces`. | Tenant Admin; service creates Workspace in Tenant. | 400 validation; 403 forbidden; 409 conflict on provisioning failure/ambiguous state. | CORE onboarding and workspace service tests. |
| PATCH `transition_run` | `{action:"transition_run",onboardingRunId,status,failureCode?}`; status draft/provisioning/failed/cancelled; active cannot be set directly. | Updated run row `id,status,started_at,completed_at,failure_code`. | No consumer. | Tenant Admin. | 400 validation; 403 forbidden; 404 not_found; 409 conflict. | CORE onboarding route tests. |

### 3.6. SaaS AI product block — API есть, UI consumer отсутствует

Base path: `/api/saas/product-blocks/ai`; methods GET/POST/PATCH.

| Method/action | Request DTO | Response DTO | UI consumer / fields | Scope / permissions | Errors / replay / tests |
|---|---|---|---|---|---|
| GET | Нет | `{assistants,knowledgeSources,assistantVersions,capabilities:{canCreateAssistant}}`. Assistant rows include id/code/display_name/status/current_version/timestamps and per-row `capabilities:{canCreateVersion,canPublish,canDisable}`; knowledge sources include id/source_kind/display_name/status/version/last_synced_at/created_at; versions contain model mode, optional manual provider/model, instructions, task rules, source IDs, CRM permissions, limits, creator/time. | **No SaaS consumer.** Existing `/agents` and `AgentsView` use legacy `/api/collections/agents` and `/api/ai/*`; they do not consume this DTO. | Tenant scoped. Admin sees broader Tenant projection; member assistant/source/version rows are filtered by owner/access. Capability flags are UI presentation guidance only; server reauthorizes each mutation. | 401/403 Tenant guard; 404 unknown block; 5xx errorResponse. GET manual only; global query retry false. | CORE `saas-product-blocks-ai-route.test.ts`, `saas-product-blocks-contract.test.ts`; UI legacy `agents.test.ts`, `agent-routing.test.ts`, `ai.test.ts` are not SaaS AI acceptance. |
| POST — create assistant | `{code,name,instruction?,modelMode:"auto"|"manual",manualModel?,taskRules,knowledgeSourceIds,crmPermissions,assistantLimits}`. | 201 `{id,status:"draft",version:1}`. | No consumer. | Tenant-scoped; assistant definition/knowledge-source access is validated server-side. Do not infer access from legacy Workspace role. | 400 validation; 403 forbidden where source access fails; 409/other errors from route contract. No stable idempotency key; random assistant ID. |
| POST — create knowledge source | `{action:"create_knowledge_source",sourceKind,sourceRef,displayName,allowedUserIds?,allowedAssistantIds?}`; kinds file/document/url/sync. | 201 `{id,status:"pending",version:1,ingestionEnabled,remoteSyncEnabled:false}`. | No consumer. | Tenant Admin only; user/assistant allowlists must resolve inside Tenant. URL must be HTTPS without credentials. | 400 validation; 403 forbidden; no idempotency key; remote sync disabled. |
| POST — index knowledge document | `{action:"index_knowledge_document",sourceId,documentKey,storageRef,contentSha256}`. | 201 `{sourceId,documentKey,version,status:"indexed",idempotent:boolean}`. | No consumer. | Tenant Admin; blob must exist in current Workspace; SHA-256 verified; only enabled file/document source. | 400 validation; 404 not_found; 409 digest conflict; replay of same latest digest returns idempotent=true. |
| PATCH — assistant actions | `create_version:{assistantId,action,definition:{version,name,instruction,modelMode,manualModel?,taskRules,knowledgeSourceIds,crmPermissions,assistantLimits}}`; `publish_version:{assistantId,action,version}`; `disable:{assistantId,action}`; knowledge source disable/access update includes sourceId and allowlists. | create_version 201 `{assistantId,version,status:"draft"}`; publish returns updated assistant/version projection; disable returns assistant id/status/current_version/updated_at; source changes return id/status/accessUpdated. | No consumer. | Version creation: Tenant Admin or assistant owner; publish/disable and source access admin-only. | 400 validation; 403 forbidden; 404 not_found; 409 sequential-version/source-state conflict. Version creation requires next sequential version; no stable idempotency key. |
 
**AI boundary:** top-level `canCreateAssistant:true` and per-assistant capabilities are display guidance only. No Tenant-scoped provider/model catalogue or secret lifecycle is confirmed; do not turn manual provider/model fields in existing version rows or legacy Workspace provider profiles into a new provider configuration UI. CRM task execution classes remain fail-closed.

### 3.7. SaaS Commercial product block — CORE routes exist; UI consumer not established

Base path: `/api/saas/product-blocks/commercial`; GET/POST/PATCH are present in the same CORE dynamic route. Existing Settings/Billing UI uses legacy `/api/billing/*`, not this SaaS commercial DTO.

- GET returns `legalDocuments, acceptances, commercialTerms, paymentAttempts, paymentRetryStates, refundRequests, cancellations, invoices`; financial collections are projected by role.
- POST actions include `create_invoice_draft`, `create_cancellation_request`, `accept_commercial_terms`, `create_payment_attempt`, `create_refund_request`, `accept_legal_document`. Several operations require Tenant Admin. Invoice/payment creation requires explicit `idempotencyKey` and validates same-key parameter consistency; replay with different parameters is 409.
- PATCH actions include `update_retry_state`, `decide_refund`, `cancel_cancellation`. Provider execution/fiscalization/automation are explicitly disabled in returned flags where applicable.
- UI consumer for these SaaS commercial DTOs was not found in reviewed Settings/Billing entry points. Do not equate legacy billing page with SaaS commercial product block.
- CORE route-level/contract tests should be listed by CORE inventory; no SaaS commercial UI acceptance is present in UI snapshot.

## 4. Legacy API — deliberately excluded from SaaS contract set

These endpoints are real UI consumers but are not the SaaS product-block contracts above:

| Legacy UI function | Actual API family | Why not a SaaS contract |
|---|---|---|
| Leads/CRM and legacy import | `/api/collections/leads`, `/api/collections/leads/{id}`, `/api/collections/leads/batch` | Legacy collection repository/batch create; not durable SaaS onboarding import job. |
| Legacy Agents/Knowledge/AI traces | `/api/collections/agents`, `/api/ai/*`, traces/config | Not `GET /api/saas/product-blocks/ai`; no SaaS AI consumer. |
| Account users/team | `/api/auth/users`, `/api/auth/users/{id}` | Account/global user administration; not Tenant membership invite/role/revoke lifecycle. |
| Legacy billing/settings | `/api/billing/*`, legacy profile/settings | Not `/api/saas/product-blocks/commercial`. |
| Legacy notification bell | `/api/events` | Not Support product-block `inAppNotifications` and does not prove Support dispatch/read/ack. |

These legacy routes are outside the SaaS freeze unless the Coordinator explicitly includes them as a separate compatibility inventory.

## 5. Shared ApiError contract — source comparison

### 5.1. Confirmed source equality

| File | CORE blob | UI blob | Result |
|---|---|---|---|
| `web/lib/api/types.ts` | `fe4767aa321cc0bb024e69045b40c8556104cba9` | `2411e22f1fb8f032682b5e9eaa0fa5f27298af1e` | normalized semantic content equal; differences are comments/formatting |
| `web/lib/api/error-catalog.ts` | `b7cb2f9be0ee7436f5fdf0900f6dd7b41e90fb5e` | `4a202003a25e0935f9a44144018e4a44b12ab7fe` | normalized semantic content equal; differences are comments/formatting |
| `web/lib/api/rest-adapter.ts` | `166ac3656ed8458d68107fb29d8af3fd6047c533` | same | byte-for-byte identical |

The public error union contains 27 codes. `ApiError` carries `code`, `message`, optional `detail`, optional `retryAfterMs`. `Retry-After` supports delta seconds and HTTP-date; missing/invalid header gives undefined.

### 5.2. HTTP status map

| HTTP | ApiErrorCode |
|---:|---|
| 400 | `validation`, `validation_error` |
| 401 | `authentication_required`, `unauthorized`, `session_expired` |
| 403 | `forbidden`, `active_tenant_admin_required`, `tenant_context_required`, `platform_operator_required` |
| 404 | `not_found`, `tenant_not_found`, `incident_not_found` |
| 409 | `duplicate`, `conflict`, `first_workspace_conflict`, `incident_event_conflict`, `incident_key_conflict`, `tenant_not_pending`, `tenant_registration_conflict`, `tenant_admin_required` |
| 422 | `invalid_import` |
| 429 | `rate_limit` |
| 500 | `internal_error` |
| 503 | `unavailable`, `session_unavailable`, `platform_authorization_unconfigured`, `platform_authorization_unavailable` |

### 5.3. Unknown HTTP 409

Current fallback is explicitly `409 → duplicate`, described in CORE retry-policy document as legacy compatibility. This happens only when response has no recognized `body.code`. A generic conflict can therefore be presented to UI as a duplicate even when no duplicate is established.

**UI finding:** preserve the current behavior only as a documented legacy compatibility rule; do not treat it as semantically neutral. Owner/CORE decision is required whether to retain it, introduce a versioned neutral fallback, or change only endpoints that always return explicit codes. Do not unilaterally change the shared catalog.

### 5.4. Known body.code with mismatched HTTP status

Current `toApiError()` preserves every recognized `body.code` regardless of whether `API_ERROR_HTTP_STATUS[code]` matches the actual HTTP status. For example, a known code associated with 403 can remain the client error code if returned with HTTP 409. No consistency check or mismatch diagnostic is performed by the adapter.

**UI finding:** the wire contract must decide one canonical rule:
- strict mismatch rejection / neutral status fallback; or
- preserve recognized domain code while logging status mismatch.

This is not currently specified by code or retry policy. UI must not invent the rule.

### 5.5. Producer/consumer error-envelope drift

The shared `ApiError` adapter is not used by all SaaS consumers:
- `authFetch` parses only `message` and optional `totpRequired`; it does not create `ApiError` or parse Retry-After.
- `WorkspaceSwitcher` direct fetch reads `message`, not `code/detail/retryAfterMs`.
- `PendingTenantsView` maps HTTP status to a local error kind and ignores public code.
- `SupportView` maps status to local states and does not use `ApiError`.

CORE producer routes also vary:
- tenant registration, first-workspace, pending queue, activation and SaaS product-block routes generally return `code` for mapped errors;
- login/logout and some Workspace switch branches return message-only 401/403/503 responses.

This is a real consumer integration gap, distinct from the semantic equality of `types.ts` and `error-catalog.ts`.

## 6. Retry, idempotency, replay and ambiguous responses

### 6.1. Global UI behavior confirmed

- `web/components/providers.tsx`: TanStack Query `queries.retry=false`; no automatic query retry.
- `web/lib/api/rest-adapter.ts`: no automatic retry; network rejection becomes `ApiError("unavailable")`.
- Mutations use React Query default (no custom retry configured in reviewed hooks).
- Direct fetch components do not retry automatically.
- Retry-After is surfaced as `retryAfterMs` only by shared REST adapter. Direct-fetch SaaS consumers currently do not parse it.
- A GET may be manually refreshed after state is reloaded; a mutation must not be repeated solely because the client saw a timeout/5xx/network error.

### 6.2. Endpoint-specific replay inventory

| Mutation | Current source behavior | UI position / gap |
|---|---|---|
| Tenant registration | Per-account advisory transaction lock; existing single Tenant registration is returned with `replayed:true`, HTTP 200. No explicit key. | No UI consumer. Registration form must show the original Tenant after replay, not pretend a new one was created. |
| Platform activation | Only pending Tenant can be activated; after successful activation replay generally becomes `tenant_not_pending` 409. No idempotency key. | UI refreshes pending queue on 409 and asks to verify state after ambiguous network response. |
| First Workspace | Existing single approved Workspace is returned as replay (200); session is switched to it. | UI reloads after success. On network ambiguity it currently shows generic failure; server replay can recover the same first Workspace. |
| Additional Workspace create | Creates a new Workspace with random ID; no idempotency key/replay contract found. | UI reloads on success; after timeout it cannot safely assume create failed. Needs authoritative refresh/reconciliation before any repeat. |
| Workspace switch | Desired session Workspace is set; no explicit idempotency key. Repeating same target is state-setting but not a documented replay contract. | UI reloads on success; no automatic retry. |
| Support ticket create | New random ticket ID; no idempotency key. | UI explicitly warns ticket may have saved and asks to refresh before another submit. Duplicate tickets remain possible if user resubmits without reconciliation. |
| Support comment | New event insert; no idempotency key. | No UI consumer; repeated submission may create duplicate comments. |
| Support first response | If already recorded, returns `alreadyRecorded:true`; repeat is explicitly replay-safe. | No UI consumer. |
| Support subscription | Upsert by Tenant + recipient + channel; same target updates eventTypes/enabled. | No UI mutation consumer; replay is upsert-like, dispatch still disabled. |
| Import job create | Random job ID; no explicit dedupe/idempotency key in create_import. | No UI consumer; ambiguous creation must not be blindly repeated. |
| Import execute | Existing importJobId, source digest, row reservations, lock and terminal row outcomes support deterministic recovery; completed job returns `idempotentReplay:true`. | No UI consumer; future UI must preserve job ID and reconcile status before execution retry. |
| AI create assistant / create knowledge source | New random IDs; no idempotency key. | No UI consumer; do not blindly retry after ambiguous response. |
| AI index document | Same source/document digest can return `idempotent:true`; different digest conflicts. | No UI consumer; future UI must send stable source/document identity and digest. |
| AI create version | Requires next sequential version; repeated stale version becomes 409 conflict. | No UI consumer; future editor must reload version list before retry. |
| Commercial invoice/payment attempt | Explicit `idempotencyKey`; same key with changed parameters returns 409. | No SaaS commercial UI consumer. |
| Commercial terms acceptance | Unique Tenant+version acceptance; replay returns existing acceptance if same actor, conflict if different actor. | No SaaS commercial UI consumer. |

## 7. Фактические расхождения и uncovered producer/consumer pairs

| ID | Area | Finding | Severity | Required resolution |
|---|---|---|---|---|
| UI-API-01 | Tenant registration | CORE route/service exists; no UI page/hook/consumer. Legacy onboarding wizard is unrelated AI assistant onboarding. | HIGH | Add separate registration consumer only after lifecycle/route acceptance; no assumption that account bootstrap is Tenant registration. |
| UI-API-02 | Workspace create | UI does not reconcile ambiguous result of `POST /api/workspaces`; endpoint has no stable idempotency contract. | HIGH | CORE define replay/idempotency or UI perform authoritative discovery before allowing resubmit. |
| UI-API-03 | Shared errors | Auth/workspace/platform/support direct fetch consumers bypass shared ApiError parsing; some CORE branches return message-only errors. | HIGH | Agree canonical error envelope and decide if direct consumers migrate to shared adapter or a shared fetch helper. |
| UI-API-04 | Unknown 409 | Fallback `duplicate` is legacy compatibility, not generic conflict semantics. | MEDIUM | Owner/CORE decision; no one-sided code change. |
| UI-API-05 | body.code/status mismatch | Recognized code wins regardless of actual status; no mismatch telemetry/policy. | HIGH | CORE define wire behavior; UI tests both valid and mismatched pairs. |
| UI-API-06 | Platform paging DTO | UI expects `generationEpoch:string`; service correctly serializes PostgreSQL BIGINT to decimal string. CORE route test fixture currently supplies numeric `generationEpoch:1`, so test fixture does not model production response type. | MEDIUM | Align CORE test fixture with service DTO; UI must continue parsing decimal string. |
| UI-API-07 | SaaS Support | UI uses GET + ticket create only; CORE exposes PATCH ticket/admin/notification actions and POST SLA/subscription actions. | HIGH | Split Support read/intake, admin actions, preferences and SLA acceptance; don't mark full Support complete. |
| UI-API-08 | SaaS Import | CORE exposes durable import job lifecycle; UI ImportCard calls legacy batch endpoint. | HIGH | New SaaS Import consumer and job progress/row recovery UX; retain legacy flow separately. |
| UI-API-09 | SaaS AI | CORE exposes SaaS AI DTO/actions; no UI consumer. Legacy Agents page uses different API family. | HIGH | Separate Tenant-scoped AI UI; use only returned fields and server authorization. |
| UI-API-10 | Tenant membership | No confirmed Tenant membership invite/change-role/revoke consumer. `/api/auth/users*` is not this lifecycle. | HIGH | CORE must publish membership contract; UI consumer is separate package. |
| UI-API-11 | Workspace authority | CORE lifecycle projection checks epoch equality, but `resolveTenantRequestContext()` SQL used for protected request context does not compare `tm.scope_generation_epoch` to `t.generation_epoch`. | BLOCKER | CORE close and negatively test server-side generation fencing; UI must not compensate. |
| UI-API-12 | Tenant membership projection | `GET /api/workspaces` UI uses capabilities only to render actions. They are advisory; each mutation must continue server reauthorization. | BLOCKER if treated as auth | Keep capability flags as presentation hints only; enforce all rights on server. |
| UI-API-13 | Auth/Session | Account auth/session persistence is file-backed in `.data/secrets.json`; cross-instance session visibility/revocation is not established by UI consumer contract. | BLOCKER for multi-instance deployment | CORE define supported topology and session consistency; UI acceptance depends on it. |
| UI-API-14 | Commercial | CORE commercial product block exists; Settings/Billing consumers are legacy `/api/billing/*`. | MEDIUM | Decide whether commercial UI belongs in current SaaS API freeze; if yes, inventory it as a new consumer package. |

## 8. Shared-file ownership — UI recommendation

| File / boundary | Owner | UI responsibility |
|---|---|---|
| `web/lib/api/types.ts` | CORE producer/steward; joint contract review | Validate public error types and DTO consumer compatibility; do not independently add codes. |
| `web/lib/api/error-catalog.ts` | CORE owns HTTP status/domain semantics | Review fallback and UI classification; do not change mapping without agreement. |
| `web/lib/api/rest-adapter.ts` | UI client implementation; CORE response-envelope producer | Preserve server code/message/detail/Retry-After; test parsing; no client authorization logic. |
| `web/app/api/**`, `web/lib/server/**`, SQL/migrations | CORE only | Report real consumer needs and verify UX; no server changes. |
| `WorkspaceSwitcher`, `PendingTenantsView`, `SupportView`, auth UI | UI | Render server-returned state; invalidate stale client state; never grant permissions. |
| SaaS AI / Import / Tenant registration / membership UI not yet present | UI future package | Wait for confirmed DTO and route semantics; no legacy endpoint substitution. |

## 9. Contract freeze decisions required from owner / CORE

The following cannot be silently settled by UI:

1. **Unknown HTTP 409:** retain `duplicate` as legacy fallback, or define a neutral conflict fallback under a versioned compatibility plan.
2. **Known code with mismatched status:** explicit code precedence vs canonical-status enforcement; define logging/diagnostics.
3. **Canonical error envelope:** should login/logout/workspace-switch message-only responses migrate to `{code,message,detail?}`? How should `totpRequired` coexist with ApiError?
4. **Endpoint-specific idempotency:** confirm replay rules and whether to add keys for Workspace create, Support ticket/comment, import job creation, AI create/version, and activation.
5. **Ambiguous response recovery:** for each mutation define read-after-timeout endpoint/refresh sequence and whether replay returns original result or conflict.
6. **Retry-After:** confirm which endpoints may return 429 and whether manual retry after delay is safe; no automatic retry is currently configured.
7. **Workspace switch contract:** whether null/default remains supported for legacy compatibility; define response/error envelope and membership checks for all paths.
8. **Tenant registration multiplicity:** current per-account replay returns one existing Tenant; decide whether this is an intentional one-Tenant-per-account product rule.
9. **Tenant membership administration:** publish API contract for invite, role change, revoke, ownership transfer, list and audit, or explicitly defer it.
10. **Support delivery/read-ack/SLA:** confirm no dispatch, read/ack or business-calendar SLA execution is exposed; identify future endpoint contract when approved.
11. **SaaS Import:** freeze source upload size/format, mapping, job status, pagination, row errors, replay/recovery and target Workspace rules.
12. **SaaS AI:** confirm safe assistant/source/version DTO, capability semantics, allowed task classes, provider/model catalogue and secret lifecycle.
13. **Commercial product block:** decide whether it belongs in this freeze; if yes, define the consumer package and role-safe billing DTO.
14. **Storage/session topology:** define supported process topology and how account sessions, Tenant epoch, Workspace context and revocation behave across instances.
15. **DTO evolution:** decide compatibility/versioning policy, especially enum additions, nullable fields, BIGINT-as-string and cursor opacity.

## 10. Acceptance gates for the shared catalogue

A contract row is not frozen until it contains:
- exact CORE code SHA and exact UI code SHA;
- route method/path and source route file;
- request DTO including strictness, bounds and optional fields;
- complete response DTO and the subset actually consumed by UI;
- account/session principal, Tenant scope, Workspace scope and permission source;
- HTTP status + ApiErrorCode pairs for every documented error branch;
- idempotency/replay and timeout-after-commit recovery;
- CORE route/service tests and UI consumer tests;
- explicit status: candidate / agreed for development / branch-tested / authenticated browser accepted / integrated.

Static CI is not authenticated UI acceptance. Existing UI static run `51915488002` passed on UI `a424e217...`; CORE PostgreSQL acceptance `51943963388` passed on CORE code `d9167b...`. These do not prove authenticated browser acceptance on the paired SHA. No tests/workflows/browser E2E/fixtures were run for this inventory task.

## 11. Итог UI

**UI inventory status: PUBLISHED — INDEPENDENT / NOT YET FROZEN.**

Confirmed consumers: Auth/Session, Workspace lifecycle, Platform Operator pending/activation, Support read/intake.  
Missing consumers: Tenant registration, SaaS Import, SaaS AI, Tenant membership administration; SaaS Commercial consumer also not established.  
Confirmed API source parity: 27 ApiErrorCode and status map semantics match; rest adapter byte-identical.  
Open contract questions: 409 fallback, code/status mismatch, message-only route errors, endpoint-specific idempotency/replay, and DTO/acceptance gaps.

**No implementation or integration is authorized by this report.** No product code, tests, workflow, config, SQL, migrations, infrastructure, or three primary registers were changed. No merge/rebase/cherry-pick, branch creation, workflow execution, fixture or database operation was performed. CORE results were not coordinated or negotiated before publication.

## 12. Publication boundary

This document is the UI-side independent consumer inventory only. It must not be treated as a shared freeze until the CORE inventory is published and both inventories are compared by the Coordinator/owner. After publication, UI stops and waits for further instructions.
