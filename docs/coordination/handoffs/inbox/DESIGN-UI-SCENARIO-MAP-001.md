# DESIGN / UI-SCENARIO-MAP-001 — SaaS user journeys, API consumers and next-stage plan

- **Task ID:** UI-SCENARIO-MAP-001
- **Роль:** UI — Frontend Architecture and SaaS User Experience
- **Статус:** ANALYSIS COMPLETE / READY FOR COORDINATOR REVIEW; implementation NOT AUTHORIZED
- **Дата:** 2026-12-26
- **Рабочая ветка:** `design/UI-SCENARIO-MAP-001`
- **Product source of truth:** `main@338685f285629ebe1a45ffdf2e6877d0f839a65e`
- **Coordination HEAD at preflight:** `6b83a8d686072b408d6c4b8d93e6a75a955fbb7e`
- **Task branch HEAD before report:** `338685f285629ebe1a45ffdf2e6877d0f839a65e`
- **Previous UI baseline report:** `DESIGN-UI-BASELINE-001.md`, blob `e7d1f40882f00dece533a584d0437e3eba8bfb3e`
- **CORE comprehensive review:** `CORE-COMPREHENSIVE-REVIEW.md`, blob `162cac13cc3dc143b2092436a7080cccbf8b53aa`
- **Storage architecture handoff:** `CORE-STORAGE-001.md`, blob `76a29c3dc27cbcae1fd4251a17395be96a5a8054`
- **Relevant W-4 runtime contract:** `W4_17_RUNTIME_API_BLOCKS_11_14.md`, blob `c13ac2e0576463b0d4357660a3451a2ea5c44dde`
- **Relevant UI handoff register:** `UI_W4_HANDOFF_REGISTER.md`, blob `294a8103570b669d3805039385808d460519ca3f`

## 1. Executive conclusion

**UI readiness: KEEP EXISTING FOUNDATION / SaaS USER JOURNEYS PARTIAL / FULL SaaS UI ADMISSION NO-GO.**

The current `main` contains:
- authenticated account login/bootstrap UI;
- a Workspace selector that consumes the Tenant lifecycle projection and performs Workspace switch, first Workspace provisioning and additional Workspace creation;
- a Platform Operator pending-Tenant queue with explicit activation confirmation;
- legacy account-user management in Settings;
- a Support screen with Tenant-scoped ticket read/create and local loading/error/success states;
- legacy CRM/Leads import and legacy Agents/AI screens.

The following SaaS journeys are **not implemented as UI consumers** in the reviewed current product tree:
- Tenant registration and pending-approval status page;
- Tenant membership administration (invite, role change, revoke, ownership transfer);
- SaaS Import job lifecycle (create job, map, upload, execute, inspect row outcomes, reconcile/recover);
- SaaS AI assistant/source/version management using the product-block API;
- Platform Operator incident authoring/update and a full operator administration surface.

A visually existing page is not evidence that every action is authorized, durable, or accepted in a real browser. This review is source-level API/consumer analysis, not authenticated browser acceptance.

### Owner-approved Storage constraints applied to this plan

The following are treated as accepted owner constraints for the first release:
1. One application instance / one active writer.
2. A mutation may be presented as saved only after PostgreSQL persistence is confirmed (successful COMMIT for relational operations; explicit durable flush for snapshot-backed writes).
3. Data region is the Russian Federation.

These constraints do **not** make the current generic snapshot write path durable-before-response. The current PostgreSQL driver still uses process-local mirrors and an asynchronous write-behind queue. A single instance reduces cross-process races but does not close the crash window between updating the in-memory mirror and PostgreSQL persistence. SaaS routes that use awaited PostgreSQL transactions have a stronger commit boundary; legacy snapshot-backed mutations require a separate durability gate.

**Regional deployment evidence is not established by this source audit.** The product requirement is RF, but PostgreSQL, backups, object/blob storage, logs, secrets and operational copies must all be shown to remain in the approved RF region before deployment acceptance.

## 2. Live baseline and preflight

| Ref | SHA / evidence |
|---|---|
| `main` | `338685f285629ebe1a45ffdf2e6877d0f839a65e` |
| `Coordination` | `6b83a8d686072b408d6c4b8d93e6a75a955fbb7e` |
| `design/UI-BASELINE-001` | `ca1830737459c671991fdf30ab9635d7c923b432` |
| `core/STORAGE-001` | `cbacf7872fe10ba82bc70a31e2894c20f6ccdf89` |
| New task branch base | `main@338685f285629ebe1a45ffdf2e6877d0f839a65e` |

The previous `DESIGN-UI-BASELINE-001` report was read from the UI task branch and reconciled with current `main` source. The CORE review in `main` is newer and provides the current server-side route/DTO/security assessment. Old branch names and old report PASS values are not treated as current evidence.

### Mandatory documents read

- `AGENT_MANDATORY_GATE.md`
- `MASTER_DEVELOPMENT_ROADMAP.md`
- `README.md`, `WORKSTREAMS.md`, `INTEGRATION_CONTRACTS.md`
- `HANDOFF_REGISTER.md`, `DECISIONS.md`, `BLOCKERS.md`, `INTEGRATION_STATUS.md`
- `BASELINE.md`, `MIGRATION_REGISTER.md`, `PROJECT_NEXT_STEPS.md`, `BRANCH_SYNC_MATRIX.md`
- `DESIGN-UI-BASELINE-001.md`, `CORE-STORAGE-001.md`, `CORE-COMPREHENSIVE-REVIEW.md`
- `UI_W4_HANDOFF_REGISTER.md`, `W4_17_RUNTIME_API_BLOCKS_11_14.md`
- Current source files listed in §11.

### Current exact-SHA CI evidence

GitHub Actions run **51963329356** on `main@338685f285629ebe1a45ffdf2e6877d0f839a65e` is completed/success. Its four check-runs are all successful:
- quality/tests/AI eval/production build;
- security E2E R4/R4b/R5;
- W-4 entitlement outbox/projection PostgreSQL 16;
- W-4 entitlement outbox/projection PostgreSQL 17.

This does not prove authenticated UI journeys, visual/device accessibility, the generic snapshot durability contract, RF deployment location, or full SaaS production readiness.

## 3. User journey map: Tenant, Workspace, users and Platform Operator

Status legend:
- **CONNECTED** — current UI calls the relevant API and handles a defined response path.
- **PARTIAL** — a limited flow is connected; broader business lifecycle is absent or not accepted.
- **ABSENT** — no matching UI consumer found in current product source.
- **NOT VERIFIED** — source exists but real authenticated/browser acceptance has not been demonstrated.

| User journey | Current screen / UI | Actual API consumer | Status | What is not established |
|---|---|---|---|---|
| Account bootstrap/login/logout | AuthGate | `GET /api/auth/status`, `POST /api/auth/bootstrap`, `POST /api/auth/login`, `POST /api/auth/logout` | PARTIAL / NOT VERIFIED | Real session lifecycle, expiry/revocation and slow/error status behavior on approved identities |
| Tenant registration | No registration page/form | `POST /api/tenants/register` exists | ABSENT | Form, validation, pending state, replay/conflict state, return-to-app flow |
| Tenant pending approval | No applicant status page | Registration returns pending Tenant + `nextAction: platform_approval_required` | ABSENT | Applicant cannot see approval progress or explain next step in UI |
| Platform pending queue | `/platform/tenants`, `PendingTenantsView` | `GET /api/platform/tenants/pending` | CONNECTED | Direct URL and role-based browser acceptance; route is not in ordinary nav |
| Platform activation | Confirmation dialog in `PendingTenantsView` | `POST /api/platform/tenants/{tenantId}/activate` | CONNECTED | Concurrent activation/revocation, 409 recovery, real operator acceptance |
| Workspace discovery/lifecycle | `WorkspaceSwitcher` | `GET /api/workspaces` | CONNECTED | Browser acceptance for every lifecycle state and stale context |
| Workspace switch | Workspace selection dialog | `POST /api/workspaces/switch` | CONNECTED | Session propagation, other-tab race and read-after-switch acceptance |
| First Workspace | First Workspace creation dialog | `POST /api/tenants/first-workspace` | CONNECTED | Full Tenant registration→approval→first Workspace authenticated journey |
| Additional Workspace | Add Workspace dialog | `POST /api/workspaces` | CONNECTED | Stale generation epoch check on this server path is not confirmed |
| Tenant membership administration | No Tenant-scoped member management page | No matching list/invite/role/revoke/transfer consumer found | ABSENT | Tenant membership lifecycle, invitations, audit, own/team/org permissions |
| Legacy account users | Settings → Roles / Users | `GET/POST /api/auth/users`, `PATCH/DELETE /api/auth/users/{id}` | CONNECTED, BUT DIFFERENT DOMAIN | This manages installation account roles `admin/manager/viewer`, not Tenant membership roles |
| Platform Operator administration | No full grant-management screen | Grant is checked by strict server guards; fixture doc says there is no public grant-management API | ABSENT | Grant provisioning/revocation workflow and operational runbook |
| Platform incident management | No current operator authoring UI consumer found | `POST/PATCH /api/platform/support/incidents` exists | ABSENT | Create/update/public visibility, idempotency and audit UI |
| Support tenant user journey | `/support`, `SupportView` | GET/POST `/api/saas/product-blocks/support` | PARTIAL | Ticket comments/status lifecycle, notifications read/ack, real delivery, business-calendar SLA |
| SaaS Import | No SaaS import-job screen | GET/POST/PATCH `/api/saas/product-blocks/onboarding` | ABSENT | Entire job/upload/mapping/progress/row-outcome/recovery UI |
| SaaS AI | No SaaS assistant/source/version editor | GET/POST/PATCH `/api/saas/product-blocks/ai` | ABSENT | Assistant lifecycle UI, provider catalog, safe limits, accounting and authenticated acceptance |

### 3.1 Important distinction: account users are not Tenant members

The Settings screen uses `useUsers`, `useCreateUser`, `usePatchUser`, `useDeleteUser` and displays installation account roles `admin/manager/viewer`. Its UI visibility check is based on account role.

The backend `/api/auth/users*` route uses `guardPlatformOperatorApi`, which aliases the system guard and requires an independent active Platform Operator grant. This is not a Tenant membership API. The Settings UI's account-admin visibility condition and the route's independent Platform Operator check should be reconciled in a dedicated UX/auth review; the client must not weaken the server guard to make the screen work.

Tenant role (`tenant_admin/member`), Workspace role (`admin/manager/viewer`), account/session identity and Platform Operator grant are separate principals/scopes. They must never be collapsed into one role dropdown or inferred from one another.

### 3.2 Platform Operator details

The pending queue is a real API consumer:
- list/search/pagination uses `limit=20`, optional `q`, opaque `after`;
- response expects `items`, `nextCursor`, `hasMore`;
- item validation includes Tenant identity/status and `generationEpoch`;
- request sequence guard prevents an older list response overwriting a newer one;
- activation requires explicit confirmation, POSTs an empty object, checks success and reloads the queue;
- 401/403/409/503 and ambiguous activation response receive distinct UI recovery messaging.

This is not full operator console coverage. The page is not in `NAV_GROUPS`; no grant management or Platform incident authoring UI was found. The strict route guard remains authoritative and must not be bypassed with account role labels.

## 4. SaaS AI — actual API contract and UI readiness

### 4.1 GET contract

Path: `GET /api/saas/product-blocks/ai`, protected by `guardTenantApi`.

Response arrays:
- `assistants[]`: `id`, `code`, `display_name`, `status`, `current_version`, `created_at`, `updated_at`; owner ID is stripped from the public row.
- each assistant has `capabilities.canCreateVersion`, `canPublish`, `canDisable`.
- top-level `capabilities.canCreateAssistant`.
- `knowledgeSources[]`: `id`, `source_kind`, `display_name`, `status`, `version`, `last_synced_at`, `created_at`.
- `assistantVersions[]`: `assistant_id`, `version`, `model_mode`, `manual_provider`, `manual_model`, `system_instruction`, `task_rules`, `knowledge_source_ids`, `crm_permissions`, `assistant_limits`, `created_by`, `created_at`.

Version visibility is role/owner-scoped by server projection. Capability flags are UI hints only; each mutation independently re-authorizes.

### 4.2 POST/PATCH actions found in source

- POST default AI action creates a draft assistant from `code`, `name`, `instruction`, `modelMode`, optional `manualModel`, `taskRules`, `knowledgeSourceIds`, `crmPermissions`, `assistantLimits`; returns `{id,status:"draft",version:1}` with 201.
- PATCH `action:"create_version"` uses `assistantId` and `definition` (including next sequential `version`); assistant owner or Tenant Admin; returns draft version with 201.
- PATCH `action:"publish_version"` uses `assistantId` and `version`; Tenant Admin only.
- PATCH `action:"disable"` disables an assistant; Tenant Admin only.
- PATCH knowledge-source actions include `disable_knowledge_source` and `update_knowledge_source_access`; Tenant Admin only.
- All product-block methods enter through `guardTenantApi`; action-level authorization is checked again inside the handler.

### 4.3 AI limits and blocked capabilities

- Only `maxInputChars`, `maxImages`, `maxAttachments` are runtime-enforced assistant limits.
- `quality` and `maxCostMinor` are not active controls and are rejected for new definitions.
- CRM-class tasks `crm_analysis`, `crm_enrichment`, `company_analytics`, `workflow_automation` are explicitly fail-closed with `forbidden`; do not present them as executable.
- Provider/model routing currently resolves through `readAiGatewayBlock()` → Workspace-scoped credentials. That is not an authoritative Tenant-scoped provider catalog. Do not build Tenant provider selectors or credential forms from legacy Workspace settings.
- The CORE review also records that provider-attempt usage capture is not yet wired end-to-end to canonical AI credit reserve/settle/reconciliation. No customer-facing debit/credit balances, estimated costs or tariff entitlements should be invented.

### 4.4 UI state and errors

There is no SaaS AI UI consumer in the reviewed product source. Therefore no real loading, empty, save, publish, disable, retry, or error state exists for this API in the UI today. Legacy `/agents`, test chat and trace screens use legacy Agent collections and `/api/ai/*`; they are not this consumer.

The API returns errors through `errorResponse` and action-specific status/code combinations (validation, forbidden, not_found, conflict, unavailable/internal errors depending on handler). The shared error contract still has known gaps: HTTP 409 is endpoint-specific; generic fallback maps unknown 409 to `duplicate`; a recognized body.code is not checked against the actual HTTP status. UI must preserve endpoint-specific codes and must not retry mutations blindly.

**AI UI readiness: API exists / UI absent / provider and monetization controls blocked.**

## 5. SaaS Import — actual API contract and UI readiness

### 5.1 GET contract

Path: `GET /api/saas/product-blocks/onboarding`, protected by `guardTenantApi`.

- Tenant Admin gets `runs[]` and `importJobs[]` (bounded recent lists).
- A non-admin Tenant member receives empty arrays rather than Tenant-wide job data.
- With `importJobId=<uuid>`, Tenant Admin-only row inspection returns `job`, `summary`, `snapshotReconciliation`, `rows[]`, `nextAfterRow`.
- Optional paging: `afterRow` (non-negative integer), `limit` (1–200; default 100).
- Row projection includes `row_number`, `source_row_digest`, `status`, `lead_id`, `error_code`, `attempt_count`, `first_started_at`, `last_attempt_at`, `completed_at`, `updated_at`.
- Summary distinguishes expected, processing, created, replayed, rejected and failed rows; reconciliation compares durable row reservations to the current Workspace CRM snapshot.

### 5.2 POST/PATCH actions found in source

- `create_run`: optional `templateId`, `templateVersion`, `configuration`; returns 201 `{id,status:"draft"}`.
- `create_import`: `sourceFormat` in csv/json/xlsx/crm_export, `targetWorkspaceId`, optional rows, `mappings[]` (`sourceField`, `targetField`, `required`), SHA-256 `sourceDigest`, optional `onboardingRunId`; returns 201 `{id,status:"pending",executionEnabled:false}`.
- `execute_import`: existing `importJobId` plus scalar `records[]` (maximum 2,000 rows).
- `execute_import_csv`: existing `importJobId`, `fileName`, canonical Base64 `csvBase64`; exact original bytes are hashed and checked against registered source digest.
- `execute_import_xlsx`: same pattern with `xlsxBase64`.
- CSV/XLSX file must be non-empty and no larger than 5 MB; extension/base64 are validated server-side. Parser enforces row/column bounds; UI validation can improve feedback but cannot replace server validation.
- Completed execution returns `executionEnabled:true`, `sourceDigest`, `rowOutcomesPersisted:true`, `rowOutcomeSummary`; completed replay returns `{importJobId,status:"completed",idempotentReplay:true}`.
- PATCH `transition_run` accepts non-active onboarding states; active must be reached through atomic `provision_workspace`, not a client status toggle.

### 5.3 Persistence and failure semantics

Import execution is more durability-aware than the generic legacy snapshot path:
- job and row reservations/outcomes are written in PostgreSQL transactions;
- accepted rows reserve deterministic lead identity before legacy CRM snapshot write;
- after the snapshot write, route explicitly calls `snapshotDriver.flush()`;
- only after successful flush does it mark the row outcome `created`;
- job completion is committed only when every expected row has exactly one terminal durable outcome and no processing/failed rows remain;
- a completed job replay is recognized by the existing job ID and returns idempotent replay.

This is a useful server contract for the future UI, but it does not mean every legacy CRM mutation uses the same durable boundary. Job creation uses a new random ID and no request idempotency key is visible in the reviewed handler; after an ambiguous timeout the UI must refresh the job list and reconcile before creating another job. Execution replay is distinct from job-creation replay.

### 5.4 UI state and errors

There is no SaaS Import UI consumer. The existing `ImportCard` parses/maps CSV/XLSX locally and posts Leads through legacy `/api/collections/leads/batch`; it is not connected to SaaS onboarding jobs.

The future UI must model explicit job states from the server, not invent them:
- upload/plan draft;
- pending/ready/running/failed/completed as returned by the API;
- row states processing/created/replayed/rejected/failed;
- partial/ambiguous transport outcome;
- paginated row inspection and reconciliation result.

Errors include validation (400), forbidden (403), not_found (404), conflict (409), unavailable/5xx/network, plus parser/size/digest/target Workspace errors. Never auto-retry `create_import` after unknown outcome. For execution, reuse the same `importJobId` only after confirming the server's replay contract and refreshing job state. Do not claim completion unless `rowOutcomesPersisted === true` and the durable summary is terminal/consistent.

**Import UI readiness: API/job engine exists / UI absent / separate implementation slice required.**

## 6. Current UI loading, save and error-state inventory

| Surface | Connected actions | Existing UI states | Durability/authority note |
|---|---|---|---|
| AuthGate | status/login/bootstrap/logout | loading/login/setup/PIN/TOTP/error | account session authority remains installation-local secrets file; full session acceptance not done |
| WorkspaceSwitcher | GET discovery, switch, first/additional create | loading/ready/error, lifecycle-specific actions, busy/error, reload after server success | server rechecks; Workspace discovery lacks request-sequence guard |
| PendingTenantsView | GET paginated queue, POST activate | loading/empty/list/search/paging, validation/401/403/503, confirmation/busy/activation error/reload | strict independent Platform Operator guard |
| Settings user admin | GET/POST/PATCH/DELETE account users | loading/error, create feedback, role/delete feedback | installation account roles, not Tenant membership; backend requires Platform Operator grant |
| SupportView | GET tickets/projections, POST create ticket | loading/refresh/error/empty/list/filter/create busy/success/ambiguous result | notification dispatch false; no read/ack UI; SLA business calendar deferred |
| Legacy ImportCard | local parse/map + legacy batch Leads | file parse/preview/mapping/submission/success/error | not SaaS import job; generic snapshot durability requires separate gate |
| SaaS AI | no consumer | NONE | no SaaS loading/save/publish/error states |
| SaaS Import | no consumer | NONE | no SaaS upload/job/row/reconciliation states |

## 7. Storage and persistence implications for UI

### 7.1 Owner-approved first-release model

Use one application instance / one active writer for initial delivery. Do not add horizontal replicas or imply multi-instance safety in product copy, deployment assumptions or acceptance criteria. Data location must be RF, including PostgreSQL, backup/PITR, blobs/objects, logs and secrets where applicable.

### 7.2 Current source-level persistence distinction

Current PostgreSQL driver blob `ff71b65d031b811bc6fd0fa22b68a64bc9f73457` documents:
- local process Map mirrors for KV/blob/search;
- `setItem()` updates the in-memory mirror and queues DB persistence asynchronously;
- `getItem()` reads the local mirror;
- `flush()` awaits the queue and throws when sticky failed writes exist;
- explicit PostgreSQL `transaction()` drains prior queued writes, blocks on failed writes, and awaits COMMIT.

Consequences:
- Tenant registration, activation, first/additional Workspace provisioning, SaaS AI create/version/publish, and most import job state changes use awaited PostgreSQL transactions/queries. The handler response follows the awaited DB operation.
- Import row completion explicitly waits for snapshot `flush()` before marking the row `created`.
- Generic legacy collection mutations may call synchronous snapshot `setItem()` and return while the write-behind queue is still pending. That is not enough to claim PostgreSQL-confirmed save. UI success copy/notifications for these paths must not be treated as meeting the owner's durable-save requirement until CORE provides a response boundary that waits for flush/commit and reports persistence failure.
- First Workspace provisioning also changes the session file after DB provisioning; one-instance deployment is compatible with this interim architecture, but restart/session durability and write ordering still need acceptance.

### 7.3 Required CORE evidence for first release

1. Define exactly which routes mutate snapshot-backed state and whether each waits for PostgreSQL flush before success.
2. Make every user-visible mutation response occur after durable PostgreSQL commit/flush, including failure propagation on exhausted write retries.
3. Ensure a process crash immediately after success cannot lose the acknowledged mutation.
4. Verify read-after-write and restart recovery on the one-instance deployment.
5. Define startup/health readiness behavior when DB unavailable or pending writes failed.
6. Confirm all data-bearing services and backups are in RF; record provider/region evidence and operational ownership.
7. Keep multi-instance deployment explicitly out of scope until separate concurrency/session/storage acceptance.

## 8. Tenant lifecycle and Authorization blockers

The CORE comprehensive review at current main records:
- Tenant request resolver does not compare `saas_tenant_memberships.scope_generation_epoch` to `saas_tenants.generation_epoch` on the main guarded request path.
- Workspace lifecycle projection does compare epochs.
- First Workspace provisioning compares epochs.
- Additional Workspace provisioning and Workspace switch path do not establish the same epoch invariant in the reviewed source.
- This is a confirmed inconsistency, not proof of exploitability. Runtime stale-epoch/race evidence is still required.

UI implications:
- Do not use client capability flags as authorization.
- Do not select the first Workspace automatically.
- Clear or invalidate prior Tenant/Workspace data on context change.
- Treat unknown lifecycle projection as unavailable/fail-closed.
- Add request sequencing/abort protection to Workspace discovery before authenticated acceptance.
- Do not offer Tenant membership actions until CORE publishes exact membership list/invite/role/revoke/transfer DTOs and route authorization matrix.

## 9. Recommended next UI stages and dependencies

The order below is a plan, not permission to implement.

| Order | UI stage | UI deliverable | CORE dependencies / gate | Acceptance evidence |
|---:|---|---|---|---|
| 0 | Contract/persistence reconciliation | Pin UI consumer matrix and exact route/DTO/error/idempotency semantics; separate durable vs legacy writes | P0-E single-instance durable commit/flush guarantee; P0-D API error/status/idempotency; P0-A/B/C auth/epoch/authorization | Exact SHA contract diff; route tests; no mutation success before durable commit |
| 1 | Tenant onboarding journey | Registration form, pending state, approval waiting/result and entry into first Workspace | `POST /api/tenants/register` remains exact; GET applicant registration/status contract or explicit decision to use a documented polling route; activation event/status projection; epoch invariant | Approved identity: registration 202, replay 200, conflict 409, pending status, activation, first Workspace 201/replay 200 |
| 2 | Tenant membership governance | Tenant member list, invite, role update, revoke, ownership/last-admin safeguards | CORE membership APIs, invite token/expiry, atomic role/revoke audit, independent Tenant role + Workspace scope, route × principal matrix | Admin/member negative tests, invite expiry/replay, revocation invalidates sessions/data context, audit records |
| 3 | Workspace lifecycle hardening | Fix stale discovery response race; standardize switch/create ambiguous outcome UX | CORE unified generation predicate on resolver/switch/additional provisioning; switch replay/unknown-outcome semantics; durable session update | Delayed old response ignored; revoked/stale epoch denied; read-after-switch; restart recovery |
| 4 | Platform Operator operations | Operator landing/entry point, grant-aware navigation, incident create/update if approved | Strict operator guard, grant provisioning/revocation contract, incident POST/PATCH DTO, idempotency keys, audit | Operator direct URL allowed; non-operator 403; revoke denies next action; incident same-key replay and changed-payload conflict |
| 5 | SaaS Import vertical slice | Job list/create, file selection/upload, mapping, validation, progress, row outcomes, reconciliation/recovery | Durable import worker/lifecycle, job-create idempotency, cancellation/timeout semantics, quotas/retention, exact error contract; approved CRM target scope | 5MB/row/column validation, digest mismatch, partial failures, same-job replay, no duplicate lead, all row outcomes terminal and persisted |
| 6 | SaaS AI assistant management | Assistant list/detail/create/version/publish/disable; knowledge source access | Tenant-scoped provider/model catalog and secret lifecycle; exact task enum/limits; CRM task disabled; AI operation accounting gates | capability guidance + server reauthorization, owner/member/Admin matrix, save/publish failure/replay, source revoke race, no secret leakage |
| 7 | Support operations completion | Ticket details/comments/status/assignment/priority/first response; notification settings/read/ack | CORE ticket action contract, recipient read/ack state, outbox/dispatch, business-calendar SLA and escalation | Delivery/read-ack evidence, 401/403/409/503 and ambiguous retry handling, SLA state from actual business calendar |
| 8 | Integrated UI acceptance | Full Tenant/Workspace/user/operator journeys and responsive/accessibility | P0-A/B/C/E closed; approved real test identities; safe fixture/harness; RF deployment verification | Exact-SHA browser E2E, cross-scope negative tests, visual/responsive, keyboard, axe, VoiceOver/NVDA, restart/restore evidence |

### Suggested first vertical slice after gates

Start with Tenant registration → pending status → Platform Operator activation → first Workspace. This is the shortest coherent organization onboarding journey using existing APIs and current UI surfaces. Do not begin it until CORE provides an applicant status/read contract and confirms the epoch invariant and durable response semantics. A registration POST alone cannot provide a reliable waiting/status screen.

## 10. P0/P1 blocker register

| ID | Priority | Blocker | Owner / dependency | Exit criterion |
|---|---|---|---|---|
| UI-SM-001 | P0 | Generic snapshot mutation may acknowledge before PostgreSQL persistence | CORE Storage | All affected routes await durable flush/commit; crash-after-success and restart tests |
| UI-SM-002 | P0 | Tenant generation epoch is not uniformly checked by guarded request/switch/additional provision | CORE auth/tenancy | One authoritative predicate and stale/future/revoke race tests |
| UI-SM-003 | P0 | Shared error contract still has 409 fallback/code-status consistency gaps | CORE + UI | Endpoint-specific error DTO and no blind retry; consumer tests |
| UI-SM-004 | P0 | Auth/session and account-user vs Platform Operator authority boundaries need browser acceptance | CORE + UI | Real identity lifecycle and strict direct-route denial evidence |
| UI-SM-005 | P0 | Authenticated Tenant/Workspace/Platform browser acceptance not evidenced on current main | QA/CORE/UI | Approved identities and exact-SHA end-to-end evidence |
| UI-SM-006 | P1 | Tenant registration applicant/status UI absent; no read/status API identified | CORE + UI | Contract and lifecycle status source |
| UI-SM-007 | P1 | Tenant membership administration UI and API consumer absent | CORE + UI | Exact membership APIs and role matrix |
| UI-SM-008 | P1 | SaaS Import UI absent; create job unknown-outcome can create duplicates | CORE + UI | Job-create idempotency/reconciliation contract and UI |
| UI-SM-009 | P1 | SaaS AI UI absent; provider scope and monetized accounting incomplete | CORE + UI | Tenant provider catalog, supported controls, accounting acceptance |
| UI-SM-010 | P1 | Platform operator entry/grant administration and incident UI absent | CORE + UI | Grant lifecycle and operator console contract |
| UI-SM-011 | P1 | Support notification delivery/read-ack/business-calendar SLA incomplete | CORE + UI | Delivery and read/ack contract |
| UI-SM-012 | P1 | RF region deployment and backup evidence not verified | Ops/CORE | Evidence for DB, backup, blob/object, logs, secrets and restore location |

## 11. Source inventory and exact blobs

All listed source blobs were fetched from `main@338685f285629ebe1a45ffdf2e6877d0f839a65e` unless noted.

| File | Blob SHA |
|---|---|
| `web/app/api/tenants/register/route.ts` | `be9848e5f76d62e055d852277a94289df7e005c2` |
| `web/app/api/workspaces/route.ts` | `ace4f9f08417dae86cb58d7a7c4021cc33323cf2` |
| `web/app/api/platform/tenants/pending/route.ts` | `6c323f8c2d1c4fe85702be067172e8f53764f3d8` |
| `web/app/api/platform/tenants/[tenantId]/activate/route.ts` | `b7c953c59e0f25802f980c40bae13379e511f5dc` |
| `web/app/api/saas/product-blocks/[block]/route.ts` | `a11c64ecd9c6087fc6791c3b3777383f318a7feb` |
| `web/components/layout/workspace-switcher.tsx` | `113e5844af61a72968068ba35210a79666d8615d` |
| `web/components/platform/pending-tenants-view.tsx` | `c7284cba3876f3c4c2ae7f1211bf199eca1f5efc` |
| `web/components/support/support-view.tsx` | `1274cefe2baeb7b533cfd6b3bb82f6cf78627b77` |
| `web/components/system/auth-gate.tsx` | `c4dd7cf63a8865d553d091cf91e8584575ae7870` |
| `web/components/system/settings-view.tsx` | `f1bc8fbd613b86b5f89d812ff6c9bf5311f6c7fd` |
| `web/lib/nav.ts` | `3a3713c41fd4de0ba82306ffc8d00c89dc8f09c6` |
| `web/lib/server/auth.ts` | `d8a338365a9c86802b139f45c5f5344325196411` |
| `web/lib/server/storage/postgres.ts` | `ff71b65d031b811bc6fd0fa22b68a64bc9f73457` |
| `web/lib/server/ai/reply.ts` | `dc565ed081e487368221c790b6f993c310e01d10` |
| `web/lib/server/secrets.ts` | `bd64f275e8bd00c8e085faa0e2aadacd254abab9` |
| `web/components/leads/import-card.tsx` | `1054e2202145e09479db274de5fc9a99a87c8e7e` |
| `web/lib/api/hooks.ts` | `fde1a9e374a83107e8abd8ddb9e073cef19944d4` |

## 12. Checks performed / not performed

### Completed
- Live SHA verification for main, Coordination and relevant prior task branches.
- Mandatory Coordination gate and roadmap review.
- Read of prior UI baseline and current CORE comprehensive review.
- Source-level review of Tenant registration, Workspace, Platform Operator, account users, AI product block, Onboarding/import product block, Support and Storage.
- Search for current UI consumers of SaaS AI and SaaS Import; none found in current reviewed UI source.
- Exact-SHA CI/check-run lookup for main.

### NOT RUN
- npm install, TypeScript, lint, Vitest, build.
- Browser/Playwright authenticated UI flows.
- PostgreSQL tests or any fixture/database operation.
- Screenshots, axe, keyboard/device, VoiceOver/NVDA.
- Deployment or RF-region infrastructure checks.

No synthetic users, Tenant, Workspace, memberships or operator grants were created. No fixture was executed.

## 13. Changes and final recommendation

- **Changed files:** this handoff only.
- **Product code/tests/workflows/config/migrations/infrastructure/DB:** unchanged.
- **main:** unchanged.
- **Coordination:** unchanged.
- **Merge/rebase/cherry-pick/PR operations:** not performed.
- **Implementation:** not started and not authorized by this task.

**Recommendation:** retain the current App Shell and connected Workspace/Platform/Support surfaces. Before adding more SaaS screens, close the first-release durability and Tenant/Authorization gates. Then deliver Tenant onboarding as a complete vertical slice, followed by membership governance, SaaS Import, SaaS AI and Support operations as separately accepted packages. Do not expose a UI action until its exact API contract, authorization boundary, persistence semantics, loading/error states and acceptance evidence are known.

This handoff is an analysis/plan based on `main@338685f285629ebe1a45ffdf2e6877d0f839a65e`; it is not implementation approval, production acceptance, or proof that the described routes have passed authenticated browser tests.
