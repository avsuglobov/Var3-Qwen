# W-4 → UI handoff register

**UI branch:** `UI-frontend`  
**W-4 source branch:** `saas/w4-product-foundation`  
**Source reviewed:** PR [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127), current source HEAD `069971fa10d5e88c1a91da507392b8e124b48069`  
**Review date:** 2026-12-25  
**Status:** requirements captured; implementation is not implied. W-4 is a Draft PR and is not merged into `main`.

> This document is a UI handoff/backlog derived from W-4 and the accepted product-owner documents. It does not authorize changes to the W-4 branch, bypass backend contracts, activate commercial features, or claim that a listed screen already exists.

## 1. Mandatory W-4 freshness rule

Before **every** UI planning, implementation, review, audit, or release task that may depend on SaaS functionality:

1. Fetch the current GitHub HEAD of `saas/w4-product-foundation`; do not rely on a previously read SHA, cached chat context, old PR description, or a copied report.
2. Review the current diff from the last recorded W-4 source SHA, including changed/added/removed files and relevant contract, status, security, and remediation documents. Check PR #127 state, review comments, and CI for the exact current HEAD where relevant.
3. Search the current W-4 tree for explicit `[ДЛЯ РОЛИ UI]` handoffs and for API/schema/permission/response changes that affect existing or planned UI, even if they are not tagged as UI handoffs.
4. Compare the new evidence with this register. Update the UI backlog, contract mapping, blocked/unblocked state, and source SHA/date. Do not silently overwrite an unresolved item.
5. Before implementing a backend-dependent UI integration, verify that the required backend change is available in `main` (or in another explicitly authorized integration target) and inspect its exact contract. A Draft PR/branch is not an available production contract.
6. Keep UI implementation on `UI-frontend`. Do not modify `saas/w4-product-foundation`, merge PR #127, change PR state, or alter backend/security boundaries without explicit owner authorization.
7. If W-4 changes after UI implementation begins, re-check affected contracts before completing/releasing the UI work. Record the re-check SHA and any impact.

**This is a standing rule, not a one-time review.** Every future UI task must perform the freshness check and leave an auditable source SHA/date, even when the result is “no W-4 changes affecting UI”.

## 2. Current source and acceptance boundary

At the review point above, PR #127 is open and Draft, targeting `main`. Its own scope explicitly excludes UI/design changes and says UI audit is not its acceptance criterion. W-4 backend CI and UI acceptance are separate concerns.

The W-4 onboarding review documents an initial first-Workspace authorization cycle and a later additive remediation through `POST /api/tenants/first-workspace`, including a real HTTP lifecycle test. The review explicitly says the full journey is not accepted until the new CI suite runs successfully on the resulting branch HEAD. Always re-check the latest source and workflow status; this register does not certify the current W-4 CI state.

## 3. Explicit UI handoffs recorded in W-4

Primary source: `W4_17_PRODUCT_BLOCKS_11_14_FOUNDATION.md` and `W4_17_RUNTIME_API_BLOCKS_11_14.md`.

| W-4 change | UI work / expected behavior | State |
|---|---|---|
| `ApiErrorCode` contract changed | Update typed error handling, user-facing messages, inline form errors and notifications. Preserve unknown-code fallback. | Adapt after backend contract is available |
| Optional `task` added to `aiReplyRequestSchema` | Pass the task discriminator for supported AI reply scenarios; do not invent values or make it mandatory. | Consumer inventory required |
| Support response adds `inAppNotifications` | Add recipient-scoped in-app incident notifications, read/unread and empty/loading/error states according to the final API contract. | UI integration required |
| `execute_import_csv` action | Upload CSV using `fileName`, canonical Base64 bytes and existing `importJobId`; preserve exact original bytes for SHA-256 digest agreement. | UI integration required |
| `execute_import_xlsx` action | Same flow for XLSX; enforce server limits in UI as early feedback, while server remains authoritative. | UI integration required |
| Import response adds `rowOutcomesPersisted` | Show whether per-row outcomes were durably persisted; never present a completed import as fully reconciled when the flag is false/missing. | UI integration required |
| Tenant-scoped import inspection GET | Build paginated import-result view with summary, row status, error code, attempts, timestamps and reconciliation information. | UI integration required |
| `GET /api/saas/product-blocks/ai` read contract changes | Build/adapt a dedicated SaaS AI consumer for assistants, knowledge sources and permitted version metadata. Existing legacy agent screens use separate endpoints; do not assume they consume this route. | Dedicated SaaS UI not found in reviewed tree |
| Tenant registration and Platform activation handoffs in PR #127 comments | After the backend contract is available in an authorized integration target, adapt registration to the current `POST /api/tenants/register` request/response and Platform Operator activation to `POST /api/platform/tenants/{tenantId}/activate`; preserve pending/active/error states and independent Platform Operator authorization. | Blocked: PR #127 Draft/unmerged; contract and auth review required before implementation |
| Tenant-level legal/commercial acceptance write boundary | Provide Tenant Admin-only acceptance UI for the exact published document/terms version and SHA-256 digest; show persisted acceptance result. Regular members must not be offered the action. | Blocked: PR #127 Draft/unmerged; inspect exact request/response contract and role projection after integration |

### Import UI contract details to preserve

- CSV and XLSX uploads use `fileName`, Base64 of the exact source file bytes and the already-created `importJobId`.
- Server-side file bounds documented by W-4: 5 MB, 2,000 data rows and 30 columns. Client validation is for usability only; server validation remains authoritative.
- Import inspection endpoint: `GET /api/saas/product-blocks/onboarding?importJobId=<uuid>&afterRow=<row>&limit=<1..200>`.
- The response includes a summary and paginated rows. Later W-4 updates add `snapshotReconciliation` with checked/consistent/recoverable counts and mismatch details.
- Row outcomes include `processing`, `created`, `replayed`, `rejected` and `failed`. UI copy must distinguish validation rejection, retry/replay, interruption and durable completion.
- Do not claim cross-store atomic rollback. Do not automatically delete, adopt or rewrite CRM leads from the UI.

## 4. Product UI implications from accepted owner documents

These are product requirements/target behavior, not proof of implementation or permission to expose unfinished features.

### 4.1 Two distinct product surfaces

**SaaS Control Center (Platform Operator):**
- Tenant registration review, activation and lifecycle.
- Plan catalog/version publication and subscription administration.
- Platform incidents, security/audit and operator governance.
- Platform-level product/module/integration catalogue.

**Tenant client workspace:**
- Organization, Workspace, users, memberships and team governance.
- CRM/business work, SaaS AI assistants and knowledge sources.
- Onboarding/import, support and in-app incident notifications.
- Subscription/entitlement visibility, AI credits/usage and allowed customization.

Keep the platform operator surface separate from Tenant client UI. Never infer Platform Operator authority from a Tenant role, user label, email or client-supplied value. UI visibility is not an authorization boundary.

### 4.2 Tenant onboarding and Workspace selection

- Existing account authentication and Tenant registration are separate steps.
- Tenant registration creates a pending Tenant; Platform approval/activation is a separate operator action.
- After activation, first Workspace provisioning uses the dedicated session-only `POST /api/tenants/first-workspace` flow; it does not require an already selected Workspace.
- The client request supplies only the Workspace name. Tenant, actor and role are server-derived; UI must not send or trust client-controlled Tenant IDs, role claims or approval flags.
- On success/recovery the API selects the Workspace in the authenticated session. UI must refresh server-backed Workspace context.
- Pending Tenant, no active Tenant, ambiguous Tenant scope, missing Workspace and genuine authorization/network/server errors must remain distinct states. Never turn arbitrary 403 responses into an empty state.
- The legacy `default` Workspace is not a SaaS Tenant Workspace and must not be presented as one.

### 4.3 Plans, entitlements and customization

Accepted product line: **Free → Starter → Pro → Business → Enterprise**.

Four customization levels:
1. Basic settings: UI, fields, views and personal preferences.
2. Visual constructor: processes, rules and no-code automation.
3. API and extensions: external integrations and custom modules.
4. Deep customization: scripts, individual modules and complex enterprise scenarios.

Preliminary capability matrix:
- Free: minimal settings; no general-purpose visual constructor/API/custom extensions.
- Starter: basic settings, simple constructor scenarios and up to **3 users total including owner**.
- Pro: full visual constructor, API/integrations and basic custom extensions; scripts and individual modules are not included.
- Business: advanced processes, extensions and scripts; individual modules have limited support.
- Enterprise: maximum customization, individual modules and enterprise-specific controls.

Important: the matrix is a product concept, not a published runtime catalogue. Exact prices, most numeric quotas, feature dates and several capability details are not approved. Never hardcode or invent prices/quotas or show a feature as enabled solely because the target matrix lists it. Render availability from the server's published plan/entitlements once the contract is available.

### 4.4 AI usage and user-facing controls

Accepted product principles from `docs/owner/26-ai-capabilities-and-usage.md`:
- AI credits are the user-facing unit; the conversion rate, prices, included quantities and package values are not approved.
- Subscription rights and actual AI consumption are separate concepts.
- One shared organization balance is combined with per-user total limits and optional per-category limits.
- Owners/admins manage limits on Free/Starter/Pro. Business/Enterprise additionally allow delegated team-lead management limited to their own team.
- A team lead cannot change the organization balance, tariff, subscription or purchase additional credits.
- Before an operation, show a reliable approximate credit estimate when available; never invent an estimate.
- Show actual usage after execution.
- Warn at 70%, 85%, 95% and 100%, with internal notifications required; email is supplementary and Telegram is not in the first stage.
- Do not automatically purchase credits or apply paid overage.
- When the organization balance becomes negative because an already-started operation completes, show the negative balance and block new operations until replenishment restores a non-negative balance. Do not represent this as monetary debt.
- Category-limit exhaustion can stop an in-flight operation; a personal-limit overrun may be recorded for an already-started operation according to the accepted policy.

The exact UI copy, detailed screens, action permissions, numeric limits and billing purchase flows still require technical/product specification and server support.

### 4.5 Support and incident notifications

- W-4 exposes tenant-recipient-scoped in-app notifications for opted-in subscriptions to public platform incidents.
- Email/webhook dispatch workers remain disabled in the reviewed W-4 documentation.
- UI must not imply that email/webhook notifications are active. Show only channels confirmed by the live API/settings contract.

### 4.6 Integrations and Marketplace

- The target product supports tariff-dependent integrations, API, extensions, scripts and modules.
- Architecture is to be prepared for third-party developers, while the initial Marketplace direction starts with platform-owned modules.
- Public Marketplace, third-party publishing portal, sandbox and availability dates are not established by this W-4 review. Treat as roadmap/UI design backlog, not a shipped feature.

## 5. Permissions and data minimization that affect UI

- Current Tenant request context role vocabulary documented by W-4 is `tenant_admin | member`; do not invent a runtime `tenant_billing` role.
- Commercial read projection: Tenant Admin may see full Tenant-scoped commercial lifecycle data; a regular member sees published legal documents/effective terms and their own legal acceptance only. Payment attempts, invoices, refunds, cancellation and other users' acceptance records must not be exposed to a regular member.
- AI assistant-version read projection: Tenant Admin sees all Tenant assistant versions; a regular member sees versions only for assistants they own. Do not assume Tenant-wide membership means access to all internal assistant configuration.
- UI must treat server responses as authoritative, minimize cached sensitive data on role/scope changes and handle forbidden/missing records without leaking their existence.
- Route integration inventory states that no business route is currently admitted to Transaction Manager. Do not imply that W-4 product-block endpoints are TM-backed or that every business action has a single transactional boundary.
- UI cannot bypass missing API capability with local-only success, mock data in production paths, or weakened authorization.

## 6. UI work register and dependencies

| ID | UI workstream | Main dependency / gate | Priority |
|---|---|---|---|
| W4-UI-01 | API error-code adaptation | Updated shared API types/contract available in integration target | High |
| W4-UI-02 | AI task discriminator | Final allowed task values and consumer inventory | Medium |
| W4-UI-03 | In-app public incident notifications | Support response + subscription/read semantics | High |
| W4-UI-04 | CSV/XLSX upload experience | Onboarding action contract, digest and job registration flow | High |
| W4-UI-05 | Import results/reconciliation view | Paginated GET, row outcomes and reconciliation DTO | High |
| W4-UI-06 | SaaS AI assistants and knowledge sources | Stable safe read DTO, role projection and route availability | High |
| W4-UI-07 | Tenant onboarding and first Workspace | Registration, activation and first-workspace lifecycle contracts + CI acceptance | High |
| W4-UI-08 | Platform Operator Control Center | Strict operator APIs, grant provisioning and approved UX/security review | High |
| W4-UI-09 | Subscription/tariff/entitlement surfaces | Published approved plans, role-safe commercial projections; no unapproved prices | High |
| W4-UI-10 | AI credits, usage and personal/category limits | Durable accounting adapter, role policy, approved commercial rules | High |
| W4-UI-11 | Customization/automation builder | Approved feature entitlement catalogue and executable backend capability | Medium |
| W4-UI-12 | Integration/module catalogue and future Marketplace | Published catalogue, module lifecycle and developer security model | Medium |
| W4-UI-13 | Tenant registration and Platform activation UX | Registration/activation API available in an authorized integration target; strict Platform Operator grant and lifecycle states | High |
| W4-UI-14 | Tenant Admin legal/commercial terms acceptance | Published document/terms read contract, exact digest-bound acceptance endpoint and role-safe response | High |

## 7. Recommended UI sequencing

1. **Contract compatibility:** error codes, AI task option, Support notification response, import actions/DTOs and SaaS AI read projection. Record exact schema/type changes and avoid speculative UI.
2. **Customer onboarding:** pending registration, operator approval status, first Workspace creation/recovery, Workspace selection and truthful failure states.
3. **Operational client UI:** CSV/XLSX import, per-row result inspection and support incident notifications.
4. **SaaS AI UI:** assistant/knowledge-source listing and detail/edit flows constrained by role-safe DTOs.
5. **Commercial UI:** plan/entitlement comparison, subscription status, AI credits/usage/limits only after approved values and live server contracts exist.
6. **Platform Control Center:** operator-only Tenant, plan, incident and governance screens.
7. **Customization and ecosystem:** visual builder, API/extensions, module catalogue and Marketplace as capabilities become executable and approved.

This sequence is a planning recommendation, not authorization to begin all workstreams. Re-check W-4 and owner decisions before each implementation slice.

## 8. Source files reviewed

### W-4 branch / PR #127
- `W4_IMPLEMENTATION_STATUS.md`
- `W4_SAAS_ROUTE_CANDIDATE_INVENTORY.md`
- `W4_ONBOARDING_END_TO_END_SECURITY_REVIEW.md`
- `W4_11_14_FOUNDATION_AND_GATES.md`
- `W4_17_PRODUCT_BLOCKS_11_14_FOUNDATION.md`
- `W4_17_RUNTIME_API_BLOCKS_11_14.md`
- `W4_AI_PRODUCT_BLOCKS_READ_ROUTE_TECHNICAL_DESIGN.md`
- `W4_9_PLAN_CATALOG_SUBSCRIPTION_RUNTIME_CONTRACT.md`
- `TENANT_REGISTRATION_API_CONTRACT_V1.md`
- `TENANT_APPROVAL_ACTIVATION_API_CONTRACT_V1.md`
- `TENANT_FIRST_WORKSPACE_API_CONTRACT_V1.md`
- `W4_LEGACY_AI_ENTITLEMENT_BOUNDARY_REVIEW.md`
- `W4_AI_ENTITLEMENT_RUNTIME_ADAPTER_DESIGN.md`

### UI branch owner/product documents
- `docs/owner/06-tariffs-and-billing.md`
- `docs/owner/08-integrations-and-customization.md`
- `docs/owner/25-tariff-capabilities-matrix.md`
- `docs/owner/26-ai-capabilities-and-usage.md`
- `docs/owner/27-roles-permissions-and-organization-governance.md`
- `docs/owner/28-security-data-integrations-customization-and-marketplace.md`
- `docs/architecture/SAAS_ROADMAP.md`
- `docs/architecture/VAR3_QWEN_TARGET_ARCHITECTURE.md`

## 9. Review log

| Date | W-4 source SHA | PR state | Result |
|---|---|---|---|
| 2026-12-25 | `58a3a80c15f3a906d01704d5430e0f683fa3a00a` | Open, Draft, unmerged | Initial UI handoff captured; W-4 CI and full onboarding acceptance must be rechecked at next review |
| 2026-12-25 | `8d772b00ebaf76b9878a984fb05d26c94a697d41` | Open, Draft, unmerged | Freshness check before the UI-audit defect fixes (P1b agents, P5 2FA, modal semantics, skip-link, chat a11y): tree diff vs `58a3a80` touches only the SaaS product-blocks route, its tests, W-4 CI and docs — no UI contracts, handoffs or components affected; fixes rely solely on contracts already in `UI-frontend`. No UI impact. |
| 2026-12-25 | `8d92737ec16917ce63bf383969fcabdc19bd4e6a` | Open, Draft, unmerged | Freshness check before recording UI audit run #51753323799. Diff vs `8d772b0`: 5 files (W-4 runtime/status docs, SaaS product-block route and its AI/commercial tests); no frontend/UI source changes. New PR discussion handoffs: tenant registration and Platform activation; new documented Tenant Admin legal/commercial acceptance boundary. PG16/PG17 W-4 acceptance workflow passed; general CI and W-0.1 migrations were in progress at review; W-4 UI audit skipped by design. Added W4-UI-13/14; no implementation until contracts are in an authorized integration target. |
| 2026-12-25 | `5e508720bd8c40ff50dcd99637d56a2c327df472` | Open, Draft, unmerged | Freshness check before combined Stage B/C work. Diff vs `8d92737` adds four documentation-only commits (AI execution security audit and legacy Mail/Telegram AI gateway bypass findings); no API/UI handoff or frontend source change. Remote URL/sync ingestion remains disabled; monetized AI accounting is not end-to-end across provider paths. W-4 PG16/PG17 acceptance and W-0.1 migrations PASS; general CI and W-2.1.1b were still in progress; W-4 UI audit skipped. No W-4 UI contract became available to UI-frontend. |
| 2026-12-25 | `069971fa10d5e88c1a91da507392b8e124b48069` | Open, Draft, unmerged | Mandatory mid-task W-4 recheck. Diff vs `5e508720` adds two documentation-only commits completing the AI provider call-site inventory; no UI contract, API/schema change or frontend source change. Confirms direct provider paths for Mail AI, Telegram interactive AI, STT and admin connectivity ping; SaaS credit reserve/settlement is not end-to-end. Remote URL/sync ingestion remains disabled. On this exact HEAD, W-4 PG16/PG17, W-0.1 and W-2.1.1b workflows PASS; general CI was in progress; UI audit skipped by design. No W-4 change alters the Stage B/C implementation boundary. |


| 2026-12-25 | `069971fa10d5e88c1a91da507392b8e124b48069` | Open, Draft, unmerged | Rechecked during review of UI full audit run #51763294988. W-4 remained on the same HEAD; PR #127 remained Draft/unmerged. The completed full UI audit tested `UI-frontend` HEAD `5050e45eab039ec781b88089bb0388fc4f1c903b`; no new W-4 UI contract became available. Full run PASS; details and artifacts recorded in `UI_AUDIT_RUN_51763294988.md`. |


| 2026-12-25 | `ba52d129913061d9e43e71ec50696ff1d46667c4` | Open, Draft, unmerged | Final Stage B/C freshness check. PR #127 advanced 21 commits beyond `069971fa`; diff adds the disposable-only TC-W4-002 AI operation identity integrity migration, PG workflow/tests and documentation. No frontend files or UI API/response contract changed. TC-W4-002 does not authorize UI monetized-AI integration; Stage C empty-list/null-active Workspace lifecycle ambiguity remains. See `UI_STAGE_BC_FINAL_STATUS_20261225.md`. |
