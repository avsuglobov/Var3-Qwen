# UI — COMPREHENSIVE FRONTEND REVIEW

**Дата:** 2026-12-26  
**Роль:** UI — Frontend Architecture and Product Interface  
**Репозиторий:** avsuglobov/Var3-Qwen  
**Тип:** read-only UI inventory, API consumer analysis и SaaS scenario readiness review  
**Статус:** аналитический отчёт; исправления не выполнялись.

## 1. Проверенные исходные refs и доказательства

### 1.1. Актуальность веток на начало проверки

| Ref | HEAD SHA | Роль |
|---|---|---|
| main | 2f3c312d6f779d6f13e76c212ec8cbb24e721d2f | baseline |
| UI-frontend | a424e2173cd90da873e426a7138dd3c6534d2456 | основной UI code snapshot |
| saas/w4-product-foundation | ecb5b4349cc7517c42fba4d84a0e03376c403707 | актуальный CORE HEAD на начало проверки |
| Coordination | 8da96f0030a34b561ecc3110096839200488eb4e | координационные документы |

UI baseline не изменился относительно ранее проверенной UI-инвентаризации. CORE продвинулся: прежний code snapshot d9167b182e7834b15c46ec067194581534ce6164 сравнен с текущим ecb5b4349cc7517c42fba4d84a0e03376c403707; GitHub compare показывает три изменённых файла, все три — CORE decomposition/cross-review/storage decision documents. Изменений продуктового кода в этом интервале compare не показал. Поэтому UI source evidence ниже привязано к UI SHA a424e217..., а известные SaaS API — к CORE code snapshot d9167b..., который остаётся кодовой базой до текущего CORE HEAD по проверенному compare.

UI vs main: **186 ahead / 20 behind**, 75 changed files, merge base 5adcc7090e6a0f963cb397783fe535b463f42b52. Это отдельная diverged ветка, а не пакет, который можно безопасно перенести целиком.

### 1.2. Coordination документы, повторно прочитанные

Ветка Coordination@8da96f0030a34b561ecc3110096839200488eb4e:
- docs/coordination/README.md — blob 3137d4f9bb0edf85f41172cd03db13e476c768f8
- WORKSTREAMS.md — 8421ab68c33680d67a1320267fd56b9b2d5c3d91
- INTEGRATION_CONTRACTS.md — f5bcc3ee787f91a9eb51eae92e7fb4b01c834101
- HANDOFF_REGISTER.md — 3f0e5a8fe4f1ae003a14d1dfa2d837646cff870d
- DECISIONS.md — bcb21b34f8bdc8ed4d9cc6344322bf20d8c2e3f6
- BLOCKERS.md — 25e324089da28ae81322006232109468d40fdd52
- INTEGRATION_STATUS.md — 13d1609e90d6f55dca6d59ea08f142b1c45ac3e8
- BASELINE.md — 3f84fb91d43eba364cdc5e830403557a52305a48
- CORE_INVENTORY.md — 476508d867f275e56037215ba022eb021e4da964
- UI_INVENTORY.md — aaace3a4ab0c5a62e525fa741186df845997b4a3
- MIGRATION_REGISTER.md — 5760163295964685f79f27a0b110c4dded3f40ef
- prior UI API consumer inventory — 9d0bd55f1d14eb228e5bd105ba517655fb7c8942

В дополнение проверены UI source files и их blob SHA, указанные в разделах ниже. SHA файла — blob SHA; SHA коммита — ref/HEAD SHA. Это разные идентификаторы.

### 1.3. Главные UI source files

| Файл | Blob SHA |
|---|---|
| web/app/layout.tsx | ba5fe13d92fc666f4773aec480bd8c002d068d27 |
| web/app/(app)/layout.tsx | 946411afd1fe35e0155fe37d4230e9be35aa2dbd |
| web/components/providers.tsx | 1f9f14b7401e21e8e01307f2dd7ffd84d6633d00 |
| web/components/layout/app-shell.tsx | e1d1c98c461539e09bd85e1f34f3a2a06f1d304c |
| web/components/layout/sidebar-nav.tsx | 0e9fed119cf38fadab8b58f8b774da9b293bc12e |
| web/lib/nav.ts | 3a3713c41fd4de0ba82306ffc8d00c89dc8f09c6 |
| web/components/layout/workspace-switcher.tsx | 113e5844af61a72968068ba35210a79666d8615d |
| web/lib/workspace-selection.ts | b00042332416c7ba9675ab8097ac6142e4684307 |
| web/components/system/auth-gate.tsx | c4dd7cf63a8865d553d091cf91e8584575ae7870 |
| web/lib/api/hooks.ts | fde1a9e374a83107e8abd8ddb9e073cef19944d4 |
| web/lib/api/index.ts | 62ff58207434ea4ad30b62f7f138c64e262d2889 |
| web/lib/api/types.ts | 2411e22f1fb8f032682b5e9eaa0fa5f27298af1e |
| web/lib/api/error-catalog.ts | 4a202003a25e0935f9a44144018e4a44b12ab7fe |
| web/lib/api/rest-adapter.ts | 166ac3656ed8458d68107fb29d8af3fd6047c533 |
| web/components/platform/pending-tenants-view.tsx | c7284cba3876f3c4c2ae7f1211bf199eca1f5efc |
| web/components/support/support-view.tsx | 1274cefe2baeb7b533cfd6b3bb82f6cf78627b77 |
| web/components/leads/import-card.tsx | 1054e2202145e09479db274de5fc9a99a87c8e7e |
| web/components/agents/agents-view.tsx | aeafacc05ec714e5f5b639d1502d921e9c90d0fb |
| web/components/system/settings-view.tsx | f1bc8fbd613b86b5f89d812ff6c9bf5311f6c7fd |
| web/components/layout/profile-menu.tsx | 77f090a2f21d9260478f3cd08dbea86465cec4c6 |
| web/e2e/shell.check.mjs | 915abe01d7fe45b279822b76e734640d8289b1be |
| web/e2e/a11y.check.mjs | 64843fb12cb50640fd746db05257d8a8e10fc54c |
| web/e2e/lib/audit-fixture.mjs | 3bc133986979ceb786a7b6e554c807bc0a10041f |
| .github/workflows/ui-w4-acceptance.yml | c02eaa437577fb3d23de01a4663941c0e54585d4 |

## 2. Executive summary

**UI integration readiness: BLOCKED for full SaaS acceptance; PARTIAL for selected API consumers; KEEP for much of the existing legacy application shell and product UI.**

The current UI branch contains a substantial, visually developed Next.js application. It has a shell, mobile navigation, role-aware legacy navigation, account login gate, Workspace selection/create/switch affordances, Platform Operator pending Tenant page, and Support read/intake page. It also has many legacy product pages: CRM, Leads, agents, documents, dialogs, tasks, calendar, integrations, settings, training and analytics.

However, page existence is not proof of end-to-end SaaS capability:
- Tenant registration screen is absent.
- Tenant membership administration (invite, role change, revoke, ownership transfer) is absent.
- SaaS Import UI is absent; the existing Leads import is a different legacy batch workflow.
- SaaS AI UI consumer is absent; /agents is legacy AI.
- Support is read/intake only, not a complete support operations lifecycle.
- Platform Operator page exists by direct route but is not in the primary navigation.
- Support page exists by direct route but is not in the primary navigation.
- Authenticated SaaS browser E2E on a legitimate Tenant/Workspace identity is not proven.
- Responsive shell and accessibility work are present in code and E2E scripts, but current CI did not run the browser visual/a11y suite on this baseline.
- Existing a11y fixture has destructive database reset and direct SQL identity/tenant/membership/grant creation. It is not safe to run against any shared, remote, staging, CI or production database; it was not run.

The current branch is therefore not ready for wholesale transfer or a claim of SaaS-ready UI.

## 3. UI map: routes, shell and navigation

### 3.1. App shell

Main structure:
- web/app/layout.tsx: document metadata, Russian locale, viewport and Providers/ThemeProvider.
- web/app/(app)/layout.tsx: reads sidebar collapsed cookie and wraps app in AppShell.
- web/components/providers.tsx: React Query defaults: query retry disabled, focus refetch disabled, staleTime 30 seconds.
- web/components/layout/app-shell.tsx: fixed-height viewport, desktop sidebar, mobile Sheet drawer, Topbar, scrollable main, mobile tabbar, command palette, AuthGate.
- web/components/layout/sidebar.tsx, sidebar-nav.tsx, sidebar-bottom.tsx, topbar.tsx, mobile-tabbar.tsx, profile-menu.tsx, workspace-switcher.tsx.
- web/lib/nav.ts, nav-layout.ts, nav-redirects.ts.

**KEEP:** core shell composition, responsive drawer/tabbar structure, skip link, focus target on main, modal inert handling, theme support, navigation layout persistence.  
**REWORK:** SaaS navigation and privileged area entry points need explicit product decision and permission-aware acceptance.  
**NOT VERIFIED:** actual device-level responsive quality and screen-reader behavior for the current SaaS pages.

### 3.2. Routes found in UI tree

Application pages:
- /overview
- /dialogs
- /crm (tabs: deals, leads, docs)
- /agents (tabs: agents, team)
- /tasks
- /storage
- /analytics
- /supply
- /training
- /integrations
- /settings
- /help
- /support
- /platform/tenants
- legacy redirects/tabs: /leads, /docs, /calendar, /team
- public/token routes: /book/[slug], /pay/[id], /rate/[token], /widget/[token].

The UI tree contains no Tenant registration page or Tenant membership management page. It also contains no separate SaaS Import or SaaS AI product-block page.

### 3.3. Navigation findings

web/lib/nav.ts exports 11 items: 7 main and 4 “Ещё”:
- main: overview, dialogs, crm, tasks, agents, storage, analytics;
- more: supply, training, integrations, settings.

/ help moved to profile menu. Legacy /leads, /docs, /calendar and /team remain redirects/tabs. Tests in web/tests/nav.test.ts assert the 11-item menu and confirm these legacy items are not navigation entries.

**Missing from NAV_GROUPS:** /support and /platform/tenants. Both pages exist and can be addressed directly, but no sidebar/mobile menu entry or role-aware navigation path is established in the inspected navigation model. This is a discoverability/product policy gap, not evidence that the route is unprotected: server authorization remains authoritative.

## 4. API client architecture and error handling

### 4.1. Actual default data path

web/lib/api/index.ts exports getApi(), which instantiates createRestApi() by default. createOfflineApi() remains an explicit localStorage fallback for offline/tests. The main legacy product hooks in web/lib/api/hooks.ts call getApi(), so they use the REST adapter and legacy collection/reference routes, not a SaaS product-block API.

This distinction matters:
- REST-backed legacy UI is not mock-only simply because local adapter exists.
- It is also not automatically a SaaS Tenant-scoped consumer.
- SaaS UI components currently use separate direct fetch calls for the newer product-block/control-plane APIs rather than one consistent shared client.

### 4.2. Shared error contract

web/lib/api/types.ts defines 27 ApiErrorCode values and ApiError(code,message,detail?,retryAfterMs?).

web/lib/api/error-catalog.ts maps codes to canonical HTTP statuses and provides fallback mapping. web/lib/api/rest-adapter.ts:
- preserves a recognized body.code;
- otherwise falls back by HTTP status;
- maps unknown/no-code HTTP 409 to duplicate;
- preserves message/detail;
- parses Retry-After delta-seconds and HTTP-date into milliseconds;
- maps network rejection to unavailable;
- does not automatically retry;
- does not check whether a recognized body.code is consistent with the HTTP status.

**KEEP with contract decision required:** 27-code vocabulary and Retry-After parsing are implemented.  
**REWORK / owner decision:** unknown 409 fallback is not neutral; explicit known code can contradict HTTP status and still win.  
**REWORK:** SaaS direct-fetch consumers do not use ApiError consistently. Auth fetch only extracts message and totpRequired; WorkspaceSwitcher extracts message; Platform page maps status locally; Support maps local error categories. Consequently detail, retryAfterMs, and canonical error codes are not consistently available to the screens.

### 4.3. API → UI COMPONENT → REQUEST → RESPONSE FIELDS → UI STATES → ERRORS → TESTS

| API / method | UI consumer | Request sent | Response fields consumed | UI states / errors | Existing tests |
|---|---|---|---|---|---|
| GET /api/auth/status | useAuthStatus, AuthGate, SidebarNav, ProfileMenu, SettingsView | none | mode, unlocked, user.login/role/email/timezone, setupCodeRequired | open/login/PIN/setup; query error; 401 signal can force gate | auth.test.ts, security tests; no full authenticated browser lifecycle |
| POST /api/auth/login | useLogin, AuthGateScreen | login/password or PIN, optional code | ok; totpRequired on 401; session cookie | busy/error/TOTP step; login manually submitted | auth.test.ts, backup-codes.test.ts; browser open-mode shell does not prove SaaS login |
| POST /api/auth/logout | useLogout, ProfileMenu | none | ok; cookie clear | pending/error then query invalidation | auth.test.ts; no full browser session expiry/relogin test established |
| POST /api/auth/bootstrap | useBootstrapAdmin, setup gate | login/password/password2/PIN/setupCode | ok; cookie | setup/loading/error | auth.test.ts; this is account bootstrap, not Tenant registration |
| GET /api/workspaces | WorkspaceSwitcher direct fetch | no body | workspaces[].id/name, activeWorkspaceId, context.kind/status/role/capabilities | loading/ready/error; pending approval, no workspace, needs selection, stale, unavailable, ambiguous | workspace-selection.test.ts, workspace-context.test.ts, tenant-context.test.ts, route tests |
| POST /api/workspaces/switch | WorkspaceSwitcher direct fetch | workspaceId | UI only checks response.ok; reload after success | busy/error/reload; message-only failures handled generically | auth.test.ts, tenant-authorization-guard.test.ts, tenant context tests |
| POST /api/tenants/first-workspace | WorkspaceSwitcher direct fetch | name | UI only checks response.ok; reload | capability-gated affordance; generic failure; no ambiguous-result recovery screen | CORE route/service tests; UI selection unit tests |
| POST /api/workspaces | WorkspaceSwitcher direct fetch | name | UI only checks response.ok; reload | busy/error; no reconciliation after timeout/unknown commit result | CORE workspace tests; UI selection tests |
| GET /api/platform/tenants/pending | PendingTenantsView | limit=20, optional q/after | items id/name/status/createdAt/generationEpoch string; nextCursor/hasMore | loading, empty/list, pagination, search, 401/403/validation/429/5xx/network | CORE route/operator tests; no UI-specific browser acceptance |
| POST /api/platform/tenants/{id}/activate | PendingTenantsView | empty JSON object | ok and tenant.status=active; other response fields not retained | confirm dialog, busy, 409 refresh, ambiguity message, list refresh | CORE activation/operator tests; no UI browser acceptance |
| GET /api/saas/product-blocks/support | SupportView | none | tickets/events/SLA, incidents/components/updates, subscriptions, notifications, dispatchEnabled | loading/refresh/error/empty/list/detail/filter; strict payload validation | CORE Support route tests; no Support component test |
| POST /api/saas/product-blocks/support create ticket | SupportView | subject, description, priority, category | id/status | form validation/busy/success; ambiguous network message; reload data | CORE Support route tests; no UI-specific test |
| POST/PATCH Support admin actions | No consumer | SLA create, notification subscription, ticket transition/assign/priority/comment/first-response | action-specific result DTOs | No UI state/action | CORE route tests only |
| GET/POST/PATCH /api/saas/product-blocks/onboarding | No SaaS UI consumer | run/import job DTOs, mapping, digest, execute actions | job/run/row outcomes/progress/replay | No SaaS Import UI states | CORE onboarding/import tests; UI importer tests are legacy only |
| GET/POST/PATCH /api/saas/product-blocks/ai | No SaaS UI consumer | assistant/source/version actions | assistants, knowledgeSources, versions, capabilities | No SaaS AI UI states | CORE AI block tests; legacy Agents tests are not consumer tests |
| legacy /api/collections/leads* | CrmView/LeadsView/ImportCard through REST API/hooks | lead records / batch create | legacy Lead DTOs and created list | list/loading/empty/error, mapping preview, done/error | crm.test.ts, leads.test.ts, importer.test.ts, E2E CRM/Leads |
| legacy /api/collections/agents*, /api/ai/* | AgentsView, AgentDetail, test chat, traces | legacy agent/AI DTOs | Agent, channel/funnel refs, trace/chat fields | loading/empty/error/wizard/chat | agents.test.ts, agent-routing.test.ts, ai.test.ts, E2E agents |

### 4.4. Error, retry and ambiguous mutation behavior

Global TanStack Query queries have retry=false and refetchOnWindowFocus=false. Shared REST adapter has no retry. Direct fetch components also do not automatically retry.

Important gaps:
- Workspace create can commit server-side and lose the response; UI then shows an error without a read-after-timeout reconciliation. Repeating can create another Workspace because no stable idempotency key is part of the observed UI request contract.
- Support ticket creation similarly has no client idempotency key. UI has a warning that request may have been saved and asks user to refresh; this is safer than blind retry but does not prevent duplicate tickets if user resubmits.
- Platform activation handles 409 by refreshing the queue; after a network-ambiguous result it asks the operator to refresh and inspect current state before repeating.
- First Workspace has server-side replay behavior on existing Workspace, but UI still reports generic failure after ambiguous response instead of performing explicit state reconciliation.
- WorkspaceSwitcher load has no request sequence/abort guard; an older in-flight response can arrive after a newer context refresh and overwrite newer client state. The pending-tenant view does use a request sequence guard.
- UI does not consume retryAfterMs in the direct fetch components.
- Mutation retries must remain disabled unless CORE documents endpoint-specific idempotency/replay and read-after-timeout semantics. Client-side checks are not authorization.

## 5. User scenario map

Statuses: **KEEP** = existing UI structure is reusable; **REWORK** = missing/incorrect UI integration; **BLOCKED** = cannot accept without CORE contract/authority or safe test identity; **NOT VERIFIED** = evidence insufficient.

| # | User scenario | Current state | UI evidence / pages | API / authority | Existing tests | Status and acceptance gap |
|---:|---|---|---|---|---|---|
| 1 | User login and session | Account login gate exists; login/password, migration PIN, TOTP/backup-code path, bootstrap and logout hooks. Session status is read at app start; 401 from queries can force gate. | AuthGate, AuthGateScreen, SetupGateScreen, ProfileMenu; auth-gate.tsx, hooks.ts, profile-menu.tsx | /api/auth/status, login/logout/bootstrap, sessions, TOTP. Account identity only; separate from Tenant membership. | auth.test.ts, backup-codes.test.ts, security-fail-closed.test.ts; shell E2E open mode. | **REWORK / NOT VERIFIED** — no authenticated browser proof for login→restored session→expired session/401→relogin→logout, TOTP/backup code and session revocation in real Tenant context. |
| 2 | Tenant registration | No registration page, form, route consumer, hook or registration state UI found. | No Tenant registration component. Legacy onboarding-wizard.tsx is AI assistant onboarding. | CORE POST /api/tenants/register, verified account session; creates pending Tenant + initial Tenant Admin membership, requires later approval. | CORE service test only; no UI test/E2E. | **BLOCKED** — build a distinct registration journey after owner confirms product wording, duplicate/multiple registration behavior, pending state and route contract. |
| 3 | Tenant approval/activation | Platform pending queue and activation page exist, but no complete registrant-facing status journey. | /platform/tenants, PendingTenantsView. No applicant-facing registration confirmation/status page. | GET pending and POST activation, independent Platform Operator grant. | CORE route/operator tests; no authenticated UI browser test. | **REWORK / BLOCKED** — add route discoverability and test both operator and non-operator. Verify applicant sees approval-pending state and can resume. |
| 4 | First Workspace creation | UI affordance exists when server projection says active Tenant with no Workspace and capability true. | WorkspaceSwitcher; create dialog. | GET /api/workspaces; POST /api/tenants/first-workspace; server rechecks active Tenant Admin and generation epoch. | Workspace selection tests; CORE service/route tests. | **REWORK** — no authenticated browser acceptance; explicit recovery after ambiguous response absent. |
| 5 | Workspace discovery/switch | UI has list, active state, stale selection and switch operation; reload after server confirms switch. | WorkspaceSwitcher; workspace-selection helper. | GET /api/workspaces; POST /api/workspaces/switch; Tenant/Workspace membership enforced by server. | workspace-selection.test.ts, workspace-context.test.ts, tenant-workspaces-route.test.ts, auth guard tests. | **REWORK / BLOCKED** — late-response race in load; no browser test for cross-Tenant, revoked membership, session after switch, multiple tabs or stale epoch. |
| 6 | Invite members/manage Tenant membership | No Tenant membership management screen, invitation flow, role-change/revoke UI or ownership transfer UI found. | /settings Team/user controls are legacy account users. /api/auth/users* is not Tenant membership API. | Requires explicit Tenant membership list/invite/role/revoke/transfer/audit contract and rights. | Account auth/user tests do not prove Tenant membership lifecycle. | **BLOCKED** — needs CORE API contract and independent UI package; never repurpose global account user administration. |
| 7 | Roles and permissions | UI has legacy account-role section visibility and some Tenant capability hints; server remains authoritative. | AuthGate, NoAccessView, SidebarNav, SettingsView, WorkspaceSwitcher, PendingTenantsView. | Account roles admin/manager/viewer; Tenant roles tenant_admin/member; Workspace roles; Platform Operator grant are distinct authorities. | tenant-authorization-guard.test.ts, security-fail-closed.test.ts, tenant-context.test.ts, nav.test.ts. | **REWORK / BLOCKED** — full permission matrix and browser direct-URL + mutation denial tests absent. Capabilities are hints, never authorization. |
| 8 | Platform Operator panel | Pending Tenant page, search/pagination and activate flow exist. | /platform/tenants, PendingTenantsView. Not in NAV_GROUPS. | GET pending list and POST activation; strict independent Platform Operator grant. | CORE platform operator/activation tests; no UI component or browser test. | **REWORK** — add explicit product/route discoverability decision; authenticated operator and non-operator acceptance; no assumption that account admin is operator. |
| 9 | Support | Support page exists; GET projections and create-ticket flow; no admin ticket lifecycle controls in UI. | /support, SupportView; not in NAV_GROUPS. | GET/POST Support block; CORE also exposes PATCH actions and SLA/subscription mutations not consumed. | CORE Support tests; no dedicated Support component tests or E2E. | **REWORK** — split requester intake, requester ticket history/comment, Tenant Admin triage, notification preferences, SLA administration; implement only actions with approved contract. |
| 10 | SaaS Import | No consumer for onboarding import jobs/runs, row results, mapping, digest or execution. | Existing /leads redirects to CRM tab; ImportCard is legacy. | CORE onboarding product block GET/POST/PATCH; Tenant Admin, target Workspace and durable job semantics. | UI importer.test.ts, leads.test.ts cover legacy parsing/batch flow; CORE import tests cover server job logic. | **BLOCKED** — new SaaS Import UI package required; progress, row-level errors, resume/reconcile and ambiguous create/execute behavior. |
| 11 | SaaS AI | No consumer for SaaS AI product block. | /agents, AgentsView, AgentWizard, AgentDetail, knowledge/test chat/traces are legacy. | CORE AI product block GET/POST/PATCH; Tenant scoped; capability flags are advisory; provider/model secret catalogue unavailable; CRM task classes fail-closed. | UI agent/AI tests cover legacy routes; CORE AI block tests cover producer only. | **BLOCKED** — separate Tenant-scoped SaaS AI list/detail/version/publish/disable UI after exact DTO/permissions and model/secret boundaries confirmed. |
| 12 | Organization settings | Existing settings include company profile, account profile, account users, legacy billing, usage, API keys, integrations, security, notifications. | SettingsView, SecuritySettingsTab, BillingSettingsTab, UsageDashboard, TeamView. | Uses legacy /api/auth/profile, /api/auth/users*, /api/company-profile, /api/billing/*, etc.; no proof these are Tenant governance APIs. | profile-and-billing.test.ts, system.test.ts, auth.test.ts. | **REWORK / NOT VERIFIED** — split personal/account settings from Tenant organization, membership, subscription, quotas and audit settings. |
| 13 | Existing CRM/Leads in SaaS | CRM/Leads screens and legacy CRUD/import exist; not proven Tenant isolation for every legacy endpoint/consumer. | CrmView, LeadsView, Kanban/Table/Journal, ImportCard. | /api/collections/leads*, CRM config/sync and reference APIs. Not the SaaS onboarding import job. | CRM/Leads/importer unit and browser checks. | **KEEP legacy / BLOCKED for SaaS scope** — validate all CRUD/search/export/bulk flows against Tenant+Workspace scope before enabling it as SaaS product. |

## 6. Detailed package findings and priorities

### P0 — integration prerequisites

#### P0.1 Auth / Session UI — REWORK

Existing implementation:
- AuthGate wraps app shell; setup/login/PIN modes fail closed according to server status.
- useAuthStatus, useLogin, useLogout, useBootstrapAdmin use authFetch.
- Login supports password/PIN and a TOTP/backup-code second step when server returns totpRequired.
- ProfileMenu exposes logout; settings expose session/TOTP/security controls.

Limitations:
- authFetch throws generic Error using message and optional totpRequired; it does not parse public ApiErrorCode, detail or Retry-After.
- Account user role is not Tenant membership role.
- Session source is separate from durable Tenant membership and Workspace authorization. Current UI acceptance does not prove that restored session maps to the correct Tenant/Workspace on every request.
- No authenticated browser E2E proof for expired/revoked session and relogin.
- Session consistency across multiple app instances is not established by UI evidence.

Acceptance:
1. real approved account session;
2. login and session restore after reload;
3. TOTP and backup-code flows;
4. expiry/revocation while app is open;
5. 401 gate and re-login;
6. logout and all-session revoke;
7. after every transition, Tenant/Workspace context is server-resolved and stale UI data is cleared.

#### P0.2 Tenant / Workspace — REWORK / BLOCKED

Existing WorkspaceSwitcher is one of the most advanced SaaS-aware UI pieces:
- server GET projection drives lifecycle state;
- supports pending approval, active-without-workspace, selection-required, selected, stale, unavailable and ambiguous states;
- uses server capability flags only to decide whether to show actions;
- sends only desired Workspace ID/name, not Tenant authority claims;
- reloads only after successful switch/create.

Gaps:
- no Tenant registration entry point;
- no registrant-facing approval status page;
- no Tenant membership admin;
- no explicit read-after-timeout recovery for additional Workspace create;
- load() has no request sequence/AbortController guard (unlike PendingTenantsView), so stale response can overwrite a newer context;
- no authenticated browser proof for switch, revoked membership, cross-Tenant attempt, multi-tab or stale generation epoch;
- UI selection helper deliberately treats empty list as legacy default unless explicit lifecycle context says otherwise; this compatibility state must remain distinct from Tenant with no Workspace.

CORE dependency:
- Server must enforce Tenant membership, approved mapping, Workspace membership, Tenant status and generation epoch.
- UI must clear previous Workspace-scoped data on context change and ignore late responses from the previous context. This is client consistency, not a replacement for server checks.

Acceptance:
- account with active Tenant Admin and no Workspace → first Workspace creation;
- active Tenant with multiple Workspaces → list and switch;
- member sees only entitled Workspaces;
- revoked membership and unapproved mapping are denied server-side;
- stale/future generation epoch is denied server-side;
- old response cannot replace the new Workspace context;
- timeout recovery does not create duplicates.

#### P0.3 Authorization UI — REWORK / BLOCKED

UI currently mixes three different concepts:
- account role (admin/manager/viewer);
- Tenant role/capability projection (tenant_admin/member);
- Platform Operator grant (separate server guard).

Navigation role filtering is a UX affordance. It is not the security boundary. Server must authorize direct URL and every mutation. WorkspaceSwitcher capability flags are presentation hints only. PendingTenantsView has useful 401/403 presentation but no browser proof of grant isolation.

Acceptance requires a matrix of principal × Tenant state × Workspace membership × action, with:
- visible affordance;
- direct URL response;
- API mutation response;
- post-revocation behavior;
- stale context behavior.

#### P0.4 Shared API consumers / errors — REWORK

- API types and error catalog contain 27 codes.
- REST adapter preserves recognized code and detail and parses Retry-After.
- Direct SaaS consumers bypass the adapter and implement local status mapping.
- Unknown 409 defaults to duplicate, which is not semantically neutral.
- Recognized body.code wins regardless of whether its expected HTTP status differs from actual response status.
- Some auth/workspace branches use message-only responses, so the shared public error envelope is not universal.
- The UI should not invent error codes, permissions or retry semantics.

Acceptance requires consistent error envelope tests across actual route branches, known/unknown codes, status mismatch, empty/non-JSON body, network failure and Retry-After. Every mutation needs a documented retry/replay policy.

#### P0.5 SaaS shell — KEEP foundation / REWORK navigation

Shell provides desktop sidebar, mobile drawer, bottom tabs, topbar, command palette, theme, skip link and main focus target. Support and Platform Operator are not included in navigation. There is no separate registration entry point or tenant membership/settings section. Product owner must decide which links are global, Tenant-scoped and privileged.

### P1 — product packages

- **Support:** partial requester intake + projection; missing admin operations, comments, assignment, status transitions, notification preferences and SLA admin screens. CORE routes may expose more than UI uses.
- **Platform Operator:** page exists; navigation and browser role acceptance missing.
- **Tenant registration:** no UI.
- **CRM/Leads:** keep as legacy UI, subject to Tenant/Workspace scope validation.
- **SaaS Import:** no UI consumer; must not reuse legacy import as if it were the same workflow.
- **SaaS AI:** no UI consumer; must not silently retarget legacy Agents UI.
- **Organization settings:** legacy account user management is not Tenant membership administration; split account settings from organization governance.

## 7. Responsive, visual and accessibility review

### 7.1. Evidence in code

Positive implementation evidence:
- root viewport uses device width and safe-area handling;
- AppShell uses desktop sidebar and mobile Sheet drawer;
- MobileTabbar reserves bottom content padding;
- app shell uses fixed viewport height and internal scrolling;
- skip-to-content link and focusable main landmark exist;
- mobile drawer has accessible title/description;
- Radix overlay background handling is supplemented with inert on hidden app root;
- ImportCard includes a real keyboard-accessible file selection button rather than a drag-only fake button;
- PendingTenantsView has status/error regions and minimum touch targets;
- AuthGate labels login/PIN/TOTP inputs and uses role=alert for errors.

### 7.2. What is not verified

- No current authenticated responsive screenshot set on approved real Tenant data.
- No physical iOS/Android device review.
- No VoiceOver/NVDA run.
- No evidence of complete keyboard walkthrough for Support/Platform Operator/SaaS lifecycle pages.
- Current UI static acceptance workflow does not invoke Playwright E2E or axe.
- Existing shell E2E routes exclude /support and /platform/tenants; it uses open-mode demo configuration.
- Existing a11y E2E includes many legacy routes but not Support or Platform Operator in its route list.
- A successful axe script would still not prove correct SaaS role/tenant behavior.

**Status:** implementation evidence = KEEP; current SaaS responsive/visual/accessibility acceptance = NOT VERIFIED.

## 8. Test and CI inventory

### 8.1. Existing unit/integration test coverage

The UI tree includes a broad Vitest suite. Relevant examples:
- auth/session: auth.test.ts, backup-codes.test.ts, security-fail-closed.test.ts;
- Tenant/Workspace: workspace-selection.test.ts, workspace-context.test.ts, tenant-context.test.ts, tenant-authorization-guard.test.ts, tenant-workspace-discovery.test.ts, tenant-workspaces-route.test.ts, tenant-route-guard-inventory.test.ts;
- navigation: nav.test.ts, nav-layout.test.ts, nav-redirects.test.ts;
- API: rest-adapter.test.ts, api.test.ts, api-routes.test.ts;
- legacy product UI: crm.test.ts, leads.test.ts, importer.test.ts, agents.test.ts, agent-routing.test.ts, ai.test.ts, system.test.ts, profile-and-billing.test.ts.

Presence of a test file does not establish that it tests the real browser flow or current CORE/UI pair. Several SaaS UI consumers have no dedicated component tests (Support, Platform pending page, WorkspaceSwitcher browser behavior).

### 8.2. Browser scripts found

web/e2e contains:
- shell.check.mjs, a11y.check.mjs, api.check.mjs;
- overview, agents, dialogs, CRM, Leads, documents, tasks, calendar, ops, training, system;
- onboarding-wizard and security checks.

These scripts are test artifacts, not proof they were run successfully on this SHA. Shell route list excludes Support and Platform. A11y route list excludes Support and Platform and relies on a fixture with destructive SQL.

### 8.3. CI actually observed

Workflow UI W-4 static acceptance:
- run: https://github.com/avsuglobov/Var3-Qwen/actions/runs/51915488002
- head SHA: a424e2173cd90da873e426a7138dd3c6534d2456
- conclusion: **success**.
- steps: npm ci, TypeScript, ESLint, full Vitest, focused Workspace selection tests, color-token checks, production build.
- workflow explicitly records responsive screenshots and authenticated Tenant/Workspace E2E as outstanding; physical-device review and VoiceOver/NVDA remain outstanding.

This PASS proves static acceptance on that UI SHA. It does **not** prove browser E2E, authenticated SaaS behavior, visual acceptance or compatibility with a later CORE code SHA.

No tests, browser scripts, workflows, fixture or database operations were run as part of this review.

## 9. Fixture and audit safety review

**No fixture was executed.** Static source inspection found a destructive risk:

- web/e2e/lib/audit-fixture.mjs resetA11yFixture() checks only that AIWS_DB_DRIVER=postgres and DATABASE_URL exist, verifies table presence, then executes TRUNCATE TABLE workspaces, saas_tenants, saas_platform_operator_grants, saas_control_plane_audit CASCADE and removes the local .data directory.
- provisionA11yTenant() directly inserts into saas_tenants, saas_tenant_workspaces, saas_tenant_memberships, saas_platform_operator_grants and saas_control_plane_audit; it also reuses an existing admin Workspace and user selected by SQL.
- It then calls workspace switch and demo data seed.
- web/e2e/a11y.check.mjs invokes reset before starting the server and requires this fixture.

This does not satisfy the desired safe test identity lifecycle: it fabricates Tenant/membership/operator grant via direct SQL and can destructively clear connected DB tables. The presence of an isolated fixture file or a guard requiring PostgreSQL does not prove the target database is disposable or owner-approved.

**Required safety gates before any future authenticated browser run:**
1. separate disposable database with positive owner approval and independently verified database identity;
2. destructive-operation guard bound to exact DB name/host and explicit opt-in flags;
3. no shared/remote/staging/production target;
4. real supported identity and Tenant/Workspace lifecycle provisioning, not synthetic SQL identity or authorization grants;
5. cleanup scoped to fixture-owned records, not blanket TRUNCATE;
6. test workflow must fail closed if any precondition is missing.

Until then, do not run npm run e2e, npm run e2e:a11y, npm run audit:screens or scripts that invoke the fixture/reset path against an unspecified environment.

## 10. P0/P1 issue register

| ID | Priority | Status | Finding | Evidence | Required outcome |
|---|---|---|---|---|---|
| UI-REV-001 | P0 | BLOCKED | No Tenant registration UI | UI route tree; no registration page/component/hook | Separate registration flow and applicant pending state |
| UI-REV-002 | P0 | BLOCKED | No Tenant membership administration UI | SettingsView and hooks use /api/auth/users*; no Tenant membership consumer | CORE membership contract + separate UI package |
| UI-REV-003 | P0 | REWORK | Account, Tenant, Workspace and Platform Operator roles are distinct but UI presents legacy role-centric navigation | AuthGate, SidebarNav, ProfileMenu, WorkspaceSwitcher | Full capability matrix and browser direct URL/mutation acceptance |
| UI-REV-004 | P0 | REWORK | WorkspaceSwitcher can accept late stale GET response | workspace-switcher.tsx load callback lacks sequence/abort guard | Request sequencing/context-bound state and race test |
| UI-REV-005 | P0 | BLOCKED | No authenticated SaaS browser E2E on paired branch snapshots | UI static workflow summary; shell open-mode; fixture constraints | Safe approved identity + authenticated browser suite |
| UI-REV-006 | P0 | BLOCKED | a11y fixture uses TRUNCATE CASCADE and direct SQL Tenant/membership/operator grant insertion | web/e2e/lib/audit-fixture.mjs | Replace with safe lifecycle-driven fixture and hard DB identity guard before execution |
| UI-REV-007 | P0 | REWORK | SaaS error handling is inconsistent across shared adapter and direct-fetch consumers | types.ts, error-catalog.ts, rest-adapter.ts, authFetch, WorkspaceSwitcher, SupportView | One canonical error envelope/consumer strategy; test status/code mismatch |
| UI-REV-008 | P0 | BLOCKED | UI does not consume Tenant generation epoch as an explicit context freshness fence | WorkspaceSwitcher only stores context fields; no request context generation check in UI | CORE must enforce epoch server-side; UI must clear/invalidate state on context switch |
| UI-REV-009 | P1 | REWORK | Support page absent from nav and lifecycle incomplete | support/page.tsx, SupportView, nav.ts | Decide discovery/roles; build approved support actions and tests |
| UI-REV-010 | P1 | REWORK | Platform Operator page absent from nav | platform/tenants/page.tsx, PendingTenantsView, nav.ts | Define privileged entry point and operator/non-operator E2E |
| UI-REV-011 | P1 | BLOCKED | No SaaS Import consumer; legacy importer is a different API workflow | ImportCard, LeadsView, CORE onboarding block | New SaaS job UI with durable status/row outcome recovery |
| UI-REV-012 | P1 | BLOCKED | No SaaS AI consumer; legacy Agents uses different endpoints | AgentsView/hooks and CORE AI block | New Tenant-scoped SaaS AI UI package |
| UI-REV-013 | P1 | REWORK | Organization settings are mostly account/legacy Workspace settings | SettingsView, TeamView, legacy APIs | Split personal/account settings from Tenant governance |
| UI-REV-014 | P1 | NOT VERIFIED | Responsive/a11y/visual acceptance not run for current SaaS routes | UI workflow summary, shell/a11y script route lists | Approved authenticated visual + keyboard + screen reader acceptance |
| UI-REV-015 | P1 | BLOCKED | Existing CRM/Leads API scope not demonstrated for every Tenant SaaS flow | legacy collections hooks and import | Prove Tenant/Workspace isolation before SaaS exposure |
| UI-REV-016 | P1 | REWORK | Workspace create and Support ticket mutations have ambiguous timeout outcomes | WorkspaceSwitcher and SupportView mutation handlers | Endpoint-specific idempotency/replay or read-after-timeout recovery |

## 11. CORE dependencies and integration conditions

CORE must provide and continue to enforce:
- account session authentication and session revocation semantics;
- durable Tenant membership and Tenant status;
- approved Workspace mapping and Workspace membership;
- independent Platform Operator grant;
- Tenant generation epoch fencing on every protected request;
- canonical error envelope and endpoint-specific HTTP status semantics;
- mutation idempotency/replay and read-after-timeout rules;
- Tenant membership administration APIs and DTOs;
- explicit Support, Import and AI capabilities and action contracts;
- storage/session topology guarantee relevant to browser session restore and multi-instance operation.

UI responsibilities:
- use server-returned state and permissions as display hints only;
- never infer Tenant role from account role;
- never use a client-supplied Tenant/Workspace ID as authorization;
- clear old Tenant/Workspace data on context change;
- ignore stale responses from old context;
- expose errors accurately and avoid blind mutation retry;
- implement separate SaaS product-block consumers instead of retargeting legacy screens without contract review.

## 12. Recommended implementation / acceptance order

This is a recommended sequence, not authorization to implement:

1. **Foundation gate:** owner/CORE freeze of account session, Tenant context, Workspace discovery/switch, generation epoch and canonical errors.
2. **Auth + Workspace acceptance:** real session restore, first Workspace, switch, revoked membership and stale context browser tests.
3. **Authorization matrix + shell navigation:** account vs Tenant vs Workspace vs Platform Operator; define Support and Platform entry point visibility.
4. **Tenant registration + membership administration:** separate UI packages only after CORE route/DTO/permissions are confirmed.
5. **Support:** split requester and Tenant Admin workflows; implement only available actions.
6. **SaaS Import:** create separate import-job workflow with progress, row outcomes, replay/recovery.
7. **SaaS AI:** separate Tenant-scoped assistant/source/version UI; no provider/model credential assumptions.
8. **CRM/Leads migration:** prove existing CRUD/import/search/export Tenant/Workspace isolation before enabling it as SaaS product.
9. **Organization settings:** separate account, Tenant, billing and quota governance.
10. **Visual/accessibility acceptance:** authenticated responsive screenshots, keyboard, axe and VoiceOver/NVDA on approved non-synthetic identity.

No bulk branch merge/cherry-pick is recommended. The UI branch is 186 commits ahead and 20 behind main; future transfer should be decomposed into independently testable packages with exact source SHA and contract gates.

## 13. Acceptance criteria by user journey

A journey is accepted only when all relevant rows below pass on a recorded UI SHA and CORE SHA:

| Journey | Minimum acceptance |
|---|---|
| Login/session | login, reload restore, TOTP/backup, expiry, revoked session, relogin, logout; correct server context after each |
| Tenant registration | verified session, form validation, duplicate/replay behavior, pending confirmation, refresh/resume |
| Approval | applicant pending view; Platform Operator queue; non-operator denied; activation and post-activation status |
| First Workspace | active Tenant Admin can create exactly one first Workspace; replay/timeout recovery; member cannot provision |
| Workspace switch | only authorized list; server denies foreign/unapproved Workspace; reload and cache reset; stale response cannot overwrite new Workspace context |
| Membership | invite/accept, role update, revoke, owner transfer if approved; session open during revoke; audit trail |
| Permissions | visible controls, direct URLs, mutation denial, role changes and revocation all agree |
| Platform Operator | independent grant required; queue search/paging; activate pending only; no access after grant revoke |
| Support | requester ticket create/history/comment; Tenant Admin triage/assign/transition; notification preferences and documented SLA behavior |
| SaaS Import | upload validation, mapping, target Workspace validation, create job, progress, row errors, pause/retry/reconcile, completed replay |
| SaaS AI | list/detail, source access, version create/publish/disable, capabilities as hints, server-side deny for forbidden actions |
| CRM/Leads | existing create/edit/delete/import/export/search scoped to Tenant/Workspace and safe on context switch |
| Responsive/a11y | mobile/tablet/desktop, keyboard-only, focus, contrast, screen-reader labels/announcements, modal/drawer focus, reduced motion |

## 14. Final assessment

| Area | Status |
|---|---|
| Existing application shell | **KEEP** |
| Legacy CRM/Leads and other legacy product screens | **KEEP as legacy; SaaS scope NOT VERIFIED** |
| Account Auth UI | **REWORK / NOT VERIFIED for SaaS authenticated acceptance** |
| Workspace selection/switcher | **REWORK** |
| Authorization UI | **REWORK / BLOCKED** |
| Tenant registration | **BLOCKED — absent** |
| Tenant membership administration | **BLOCKED — absent** |
| Platform Operator page | **REWORK — direct route exists, navigation/E2E absent** |
| Support | **REWORK — partial consumer** |
| SaaS Import | **BLOCKED — consumer absent** |
| SaaS AI | **BLOCKED — consumer absent** |
| Responsive/visual acceptance | **NOT VERIFIED** |
| Accessibility implementation | **KEEP foundation; SaaS acceptance NOT VERIFIED** |
| Authenticated browser E2E | **BLOCKED / NOT VERIFIED** |
| Audit fixture safety | **BLOCKED — destructive reset/direct SQL identities** |
| Whole UI branch transfer | **BLOCKED** |

**Conclusion:** UI is a substantial working legacy application with a partial SaaS adaptation layer. It is not yet a complete SaaS client interface and is not ready for full integration/transfer. Keep the shell and proven legacy modules as sources, but do not classify page existence or static CI success as full scenario acceptance. The next safe step is contract/identity/fixture readiness and journey-level acceptance planning, not implementation or branch transfer.

## 15. What was and was not done

**Performed:**
- checked current main/UI/CORE/Coordination refs;
- reread Coordination governance and inventories;
- inspected UI route tree, shell, navigation, auth, Workspace, Platform, Support, legacy CRM/Leads/AI, settings, API client/error files, test and E2E sources;
- checked static CI run metadata and workflow definition;
- statically inspected audit fixture for destructive operations.

**Not performed:**
- no product code, tests, workflow, configuration, SQL, migration or infrastructure changed;
- no fixture or database operation executed;
- no tests, E2E, screenshot, axe, build or workflow run started;
- no merge, rebase, cherry-pick or PR action;
- no CORE branch changes;
- no assertion of production readiness or authenticated SaaS acceptance.

The only intended change is this report on UI-frontend.
