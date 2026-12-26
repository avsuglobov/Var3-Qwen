# UI Support compatibility review — 2026-12-26

## Reviewed refs

| Stream | Exact HEAD / source SHA | Purpose |
|---|---|---|
| UI-frontend at start of review | `5a231163c217517c9eb818cf3f8eeb8577f28804` | Starting UI source |
| CORE `saas/w4-product-foundation` | `c44ac969a505eb558407c3cf705ef9c9a8791043` | Approved branch-level compatibility target under CD-008 |
| Coordination at start of review | `7bddf1418a74aecd25fb129619d20b4e254b502b` | Current contracts, handoffs, decisions and blockers |

CORE source was reviewed read-only. No CORE code, database, migrations, tests, PR #127 or `main` changes were made.

## Confirmed CORE contract

Source: CORE `web/app/api/saas/product-blocks/[block]/route.ts` at `c44ac969a505eb558407c3cf705ef9c9a8791043`.

- `GET /api/saas/product-blocks/support` is guarded by `guardTenantApi` and resolves the current Tenant, user, Workspace and Tenant role from server context.
- Response fields: `tickets`, `ticketEvents`, `slaPolicies`, `incidents`, `components`, `incidentUpdates`, `notificationSubscriptions`, `inAppNotifications`, `notificationDispatchEnabled`.
- Tenant Admin sees Tenant-scoped tickets; a member sees only tickets where `requester_user_id` is the current user. This is server-side filtering.
- Ticket SLA projection includes policy version, first-response/resolution due timestamps, breach booleans, escalation roles and `businessCalendarCalculation`.
- If a business calendar is configured, due timestamps are null and breach evaluation is deferred; the projection says `businessCalendarCalculation: "deferred"`. UI must not display this as “within SLA”.
- `inAppNotifications` is scoped to the current Tenant and recipient, and only returns notification rows tied to public-visible incidents.
- The API explicitly returns `notificationDispatchEnabled: false`. Subscription creation/update also reports dispatch disabled.
- Ticket mutations append `saas_support_ticket_events`, but the reviewed implementation does not dispatch recipient notifications for those events. No read/ack field or mark-read endpoint was found in the reviewed route.
- The support status/incident read model is public-visible for incidents and components; Platform Operator-only incident authoring is separate and is not exposed by the Tenant Support screen.

Related CORE source: `web/lib/server/saas/product-blocks-contract.ts` defines ticket states, SLA policy validation and escalation role selection.

## UI implementation

Added on `UI-frontend`:
- `web/components/support/support-view.tsx` — Support consumer with loading, refresh, malformed-response, unauthenticated, forbidden and service-unavailable states; ticket list, ticket event history, SLA projection, saved in-app incident notifications, service components and public incidents.
- `web/app/(app)/support/page.tsx` — route `/support`.
- `docs/audits/UI_SUPPORT_COMPATIBILITY_20261226.md` — this review.

UI behavior is deliberately read-only. It does not infer role permissions, create notifications, mark notifications read, or claim ticket/SLA delivery. When the CORE response says dispatch is disabled, the page displays that limitation. Calendar-based SLA is shown as not evaluated. Ticket visibility remains determined by CORE.

The route is not added to the existing sidebar navigation in this change: the accepted navigation contract in `web/tests/nav.test.ts` fixes the current menu to 11 sections and the current change does not revise that product/navigation decision. The route can be opened directly at `/support`.

## Handoff

Created `Coordination/docs/coordination/handoffs/inbox/UI-CORE-007.md` (Coordination commit `0d748c32f30d95df5be4f25a027207a97efcac6a`).

UI-CORE-007 requests CORE clarification/implementation for:
1. recipient-scoped ticket and SLA notification delivery;
2. notification read/acknowledgement semantics and endpoint;
3. explicit “not evaluated” SLA state when a business calendar is configured;
4. whether escalation roles are informational only or trigger server-side dispatch.

## Verification status

- Source review: completed against the exact CORE SHA above.
- UI source files: created/updated on the UI branch; exact latest branch SHA must be re-read after writes.
- Tests: no tests were modified, disabled, or run by this review.
- CI: not yet confirmed on the new UI commits. Prior run `51906477963` was queued on the starting UI SHA `5a231163...`; it is not evidence for the new Support implementation.
- Authenticated UI acceptance and production integration: not performed or claimed.
- PR #127: remains outside this UI change; no merge or PR mutation was performed.

## Next step

Continue with Support user flows only after confirming the remaining CORE contract boundaries. Do not enable notification controls until dispatch and acknowledgement semantics are implemented and documented by CORE.


---

## Final GitHub checkpoint — 2026-12-26 13:19 +07:00

| Branch | Exact HEAD |
|---|---|
| `UI-frontend` | `c2ffc0660d3de4baea1a48d04f02826030de33d7` |
| `saas/w4-product-foundation` | `c44ac969a505eb558407c3cf705ef9c9a8791043` |
| `Coordination` | `0e0c22b96bb676a69ad6ab595a91703e6679f8ef` |
| `main` | `749a4048ad5149a409767a757aa6336c1cc1f78d` |

### CI on exact current refs

- UI W-4 static acceptance: run `51908818047`, queued on exact UI HEAD `c2ffc066...`; no conclusion yet.
- CORE W-4 TC/TX PostgreSQL PG16/PG17: run `51905825165`, queued on exact CORE HEAD `c44ac969...`.
- CORE UI-audit workflow: run `51905825193`, skipped on CORE HEAD; it is not an acceptance pass.
- No local tests were run in this task. No tests were modified or disabled.

### Coordination handoff state

- `docs/coordination/handoffs/inbox/UI-CORE-007.md` exists in Coordination (current blob SHA `265c524536e23c16572cf713d0ee9a174903bd8e`).
- The latest shared `HANDOFF_REGISTER.md` snapshot does not yet list UI-CORE-007; common Coordination registers are maintained centrally, so this UI stream has not edited them.
- PR #127 remains Open / Draft / Unmerged. `main` is unchanged.


---

## CI failure investigation — 2026-12-26

### Role and scope

UI-FRONTEND: frontend, user interface and UX. CORE was reviewed read-only. This investigation records the failed check; it does not change tests or production behavior.

### Failed run

- Workflow run: https://github.com/avsuglobov/Var3-Qwen/actions/runs/51908902752
- Tested UI commit: `42788d9e7eafd40ee3819941500047dbf5260341`
- Result: failure in `web/tests/rest-adapter.test.ts`, test “ошибка без JSON-тела → код по статусу, запасное сообщение”.
- Actual result: 1 failed, 1,294 passed, 15 skipped (1,310 total).
- The failing assertion expects `unavailable` for HTTP 500. The REST adapter returns `internal_error`.

### Contract comparison

The UI source `web/lib/api/error-catalog.ts` at the tested commit maps HTTP 500 to `internal_error` and HTTP 503 to `unavailable`. The same mapping is present in CORE branch source `saas/w4-product-foundation`, file `web/lib/api/error-catalog.ts`, blob `b7cb2f9be0ee7436f5fdf0900f6dd7b41e90fb5e`. CORE policy `docs/waves/w-4-saas-product-foundation/W4_API_ERROR_CATALOG_AND_RETRY_POLICY.md` explicitly defines 500 → `internal_error` and 503 → `unavailable`.

The current UI test file blob `02b3eafbc52041f88ef8c5ca4927180be52bad39` still expects `unavailable` for the empty-body HTTP 500 case. This expectation is inconsistent with both the UI and CORE error catalogs. The adapter behavior is consistent with the published CORE contract; changing it to satisfy the stale assertion would break that contract.

### Disposition

- No application source change is justified by this failure.
- The test file was not modified, removed, skipped, weakened or otherwise edited.
- No test was run locally during this investigation.
- TypeScript, lint and build results reported by the failed workflow are retained as that run's evidence only; the overall workflow remains **FAILURE**.
- To make CI green, the owner/test maintainer must authorize updating the stale assertion to expect `internal_error` for HTTP 500 (and retain `unavailable` for HTTP 503). Until then, the failure remains open and visible.
- No CORE, Coordination, `main`, PR #127, branch merge/rebase or fixture changes were made.

### Exact evidence refs

- UI tested commit: `42788d9e7eafd40ee3819941500047dbf5260341`.
- CORE compatibility branch reviewed: `saas/w4-product-foundation`, HEAD previously recorded as `c44ac969a505eb558407c3cf705ef9c9a8791043`.
- Coordination documents were re-read before this investigation; no shared Coordination register was edited because the finding is a UI test-maintenance authorization issue, not a missing CORE API contract.


---

## UI ticket list usability update — 2026-12-26

### Change
- Added client-side search by ticket subject and category.
- Added a status filter using only the ticket statuses already represented by the confirmed Support consumer contract.
- Added a live result count and a distinct empty state when filters match no tickets.
- Search and filtering operate only on the already-authorized GET response. They do not broaden server visibility, call new endpoints, or change server-side permissions.

### Source and compatibility
- UI implementation commit: `ae6c6f8d1167641ba85761f8a4120709d71c6dfd`.
- UI file: `web/components/support/support-view.tsx`.
- CORE compatibility HEAD reviewed: `c44ac969a505eb558407c3cf705ef9c9a8791043`.
- Support remains read-only. Ticket mutations, comment submission, notification dispatch and read/acknowledgement controls remain unavailable because no corresponding confirmed Support mutation contract was found at that CORE SHA.
- No CORE, Coordination, `main`, PR #127, API, database or test files were changed.

### Verification
- GitHub compare confirms this UI commit changes only `web/components/support/support-view.tsx` (+46/-3).
- UI static acceptance workflow run `51911240538` was queued on the implementation SHA at the time of this report; no PASS is claimed.
- The previous full Vitest run `51908902752` remains failed on the pre-existing HTTP 500 fallback expectation in `web/tests/rest-adapter.test.ts`. This change does not modify that test or its API error behavior.
- Authenticated UI acceptance and browser/a11y testing were not performed in this environment.


## Support ticket creation — 2026-12-26

### Confirmed CORE mutation contract
Reviewed read-only at CORE HEAD `c44ac969a505eb558407c3cf705ef9c9a8791043`, source `web/app/api/saas/product-blocks/[block]/route.ts`:
- `POST /api/saas/product-blocks/support` accepts `subject` (required, max 240), `description` (required, max 10,000), `priority` (low/normal/high/critical; server fallback is normal), and optional `category` (max 80).
- The server derives Tenant, Workspace and requester identity from the authenticated context, writes the ticket and `ticket.created` event transactionally, and returns HTTP 201 with `{ id, status: "open" }`.
- No caller-supplied Tenant, Workspace or requester IDs are sent by UI.

### UI implementation
- UI commit: `34e0a25b4e7de496d6bf1dd1fc48d7df2a495181`.
- Added a form with exact server field bounds and supported priority values.
- Submit is disabled while pending. Successful creation clears the form and refreshes the GET projection.
- Network/5xx or malformed success responses are treated as ambiguous; UI warns that the ticket may have been saved and does not automatically retry, because this endpoint has no confirmed idempotency key.
- Existing tickets remain searchable/filterable locally. The server response remains the sole source of visible ticket data and permissions.

### Boundaries
- No comment, status-transition, assignment, or notification-acknowledgement action was added; no confirmed endpoint/contract was found for those actions at this CORE SHA.
- No CORE/API/DB/auth/test/Coordination/main/PR #127 changes were made.
- The implementation is not authenticated acceptance evidence.

### CI
- UI static acceptance run `51911370589` was started on the implementation SHA; result was pending when this report section was written.
- Earlier UI run `51911240538` on the preceding filter-only SHA failed in the complete Vitest suite on the already documented stale HTTP 500 fallback expectation. TypeScript and ESLint had passed in that run.
- CORE TC/TX acceptance run `51905825165` completed successfully on CORE SHA `c44ac969a505eb558407c3cf705ef9c9a8791043`; its UI-audit companion `51905825193` was skipped, not passed.


## Freshness checkpoint — 2026-12-26

- CORE branch advanced from `c44ac969a505eb558407c3cf705ef9c9a8791043` to `e167ce5b7c64096be9e82cf7fb29d35510f977ba` during this task.
- Compare `c44ac96...e167ce5` contains four commits and changes only CORE test files plus the new CORE handoff `docs/coordination/handoffs/inbox/CORE-UI-008.md`; no Support runtime route or Support contract file changed. The Support implementation above therefore remains source-compatible with the latest reviewed CORE branch, subject to CI.
- CORE-UI-008 asks UI to change one HTTP 500 fallback assertion in `web/tests/rest-adapter.test.ts` from `unavailable` to `internal_error`, retaining 503/network expectations. This UI task did not modify tests because test changes require separate owner authorization under the active project constraints.
- UI static acceptance run `51911370589` on code SHA `34e0a25b4e7de496d6bf1dd1fc48d7df2a495181`: TypeScript, ESLint, focused Workspace tests and color-token checks passed; complete Vitest suite failed; production build was still running at this checkpoint.
- CORE W-4 TC/TX acceptance run `51905825165` passed on the older CORE SHA `c44ac969...`; it must not be transferred to the newer CORE SHA `e167ce5...`. Fresh CORE workflows on `e167ce5...` were queued.
- Authenticated UI fixture was not run: this execution environment has no checked-out project or configured local disposable PostgreSQL `aiws_audit`. No shared/remote database or CI fixture was used.


## Final branch movement checkpoint — 2026-12-26

- Current CORE HEAD rechecked: `1de0c6d3d66e94e2502bb2ced3aaa387e40d3e13`.
- Compared with previously reviewed CORE `c44ac969...`, intervening changes are confined to CORE handoff/test files and `web/lib/server/ai/reply.ts` CRM-task fail-closed guard. The Support API route and Support contract files are unchanged in the compare, so the Support UI contract reviewed above remains unchanged at this newer CORE HEAD.
- The latest two CORE commits after `e167ce5...` modify only AI CRM execution security and its tests. CORE workflows on `1de0c6d...` were queued at the time of this checkpoint.
- PR #127 remains Open / Draft / Unmerged, now pointing to CORE head `1de0c6d...`; base remains `main`.
- UI code commit remains `34e0a25...`; UI branch documentation/checkpoint commits do not alter the Support runtime code. Run `51911370589` on that code SHA has TypeScript, ESLint, focused Workspace tests and color-token checks passed; the complete Vitest suite failed; production build was still running.
- The CORE handoff `CORE-UI-008.md` requests a one-line UI test expectation correction. No UI test change was made; explicit owner authorization is still required by the active project rules.


## Latest CORE consumer recheck — 2026-12-26

- CORE HEAD: `3086b0dd5dbf419bd827261238bbb868e3e9252a`.
- Compared with CORE `1de0c6d...`, the new commits change only the AI product-block GET projection and its tests: server-derived assistant action capabilities are now returned (`canCreateAssistant`, `canCreateVersion`, `canPublish`, `canDisable`). Provider/model catalog scope remains a separate unresolved UI-CORE-006 question.
- Compared Support GET and POST code sections byte-for-byte between CORE `c44ac969...` and `3086b0dd...`: both sections are unchanged. The Support ticket create/list behavior used by this UI remains the same.
- CORE workflows on `3086b0d...` were queued; the earlier PG16/PG17 PASS on `c44ac96...` is not evidence for the new head.
- UI run `51911370589` on code SHA `34e0a25...` completed **FAILURE** solely at the full Vitest step. TypeScript, ESLint, focused Workspace tests, color-token checks and production build all passed. CORE-UI-008 documents the remaining UI test expectation mismatch; no test was changed.
- Current UI static acceptance on later documentation/source snapshots was queued or in progress; no newer PASS was available at this checkpoint.


### Final source movement — CORE `3960b03d`

CORE advanced to `3960b03dcbb2ddbfcdaaec31aa8d05919f4ff225` after the previous checkpoint. Compare from `3086b0d...` shows only one added documentation file, `docs/coordination/handoffs/inbox/CORE-UI-009.md`; no Support runtime source or contract changed. CORE-UI-009 confirms the new AI assistant capability projection and CRM fail-closed behavior, while provider/model scope remains blocked. These AI changes do not affect the Support consumer reviewed in this report.


### CORE HEAD recheck after latest handoff update

CORE HEAD advanced to `b3e8d66640937902cd3a6358d665f4b0d7789c37`. Compare from `3960b03...` shows only a documentation update to `docs/coordination/handoffs/inbox/CORE-UI-008.md`; no runtime files or Support contracts changed. CORE-UI-008 still requests the one-line UI test expectation change. The UI test remains untouched pending separate owner authorization.


---

## CORE-UI-008 — HTTP 500 test expectation correction — 2026-12-26

### Scope and source confirmation
- Owner authorization received in this conversation for the single test expectation correction.
- Coordination instructions and all eight required documents were re-read on branch `Coordination`.
- CORE error catalog reviewed read-only at the current PR #127 head `2a776d55fec968feab70f985b6fa3dd6c2af9c83`, file `web/lib/api/error-catalog.ts`: HTTP 500 fallback is `internal_error`; HTTP 503 fallback is `unavailable`.
- CORE handoff `CORE-UI-008` requires only the test expectation correction and retention of the existing fallback-message, HTTP 503, and network-failure assertions.
- PR #127 remains Open / Draft / Unmerged; no merge or PR metadata change was made.

### Exact UI change
- Previous UI source checkpoint: `c87ed7360cdc9baf828ceecd00a868b6ece867ca`.
- Commit: `a6bfd2f67b06fcda6de258b445592130b0bf9eea`.
- File: `web/tests/rest-adapter.test.ts`.
- GitHub commit diff confirms exactly one changed line: the empty-body HTTP 500 assertion now expects `internal_error` instead of `unavailable`.
- The fallback message assertion is unchanged.
- The HTTP 503 case and network rejection case remain unchanged and continue to expect `unavailable`.
- No runtime/API/backend/CORE/Coordination/PR #127/`main` changes were made.

### Verification
- GitHub Actions run: `51914550423`, workflow `UI W-4 static acceptance`, started on commit `a6bfd2f67b06fcda6de258b445592130b0bf9eea`.
- At report update time the run was **in progress**; setup/checkout had completed, Node setup was running, and test/build steps had not yet reported results.
- No local test execution is claimed.
- TypeScript, ESLint, full Vitest, focused Workspace tests, color-token checks and production build remain unverified until this exact run completes.
- Authenticated UI acceptance remains separate and is not claimed.

### Next action
Read the final conclusion and job steps for run `51914550423`. Record PASS/FAIL per step against the exact commit above. Do not treat a queued/in-progress/skipped step as PASS.


---

## CI completion and CORE-UI-009 compatibility review — 2026-12-26

### CORE-UI-008 static acceptance result
- UI code commit: `a6bfd2f67b06fcda6de258b445592130b0bf9eea`.
- GitHub Actions run: `51914550423` — `UI W-4 static acceptance`.
- Final job conclusion: **success**.
- Confirmed successful steps on that exact code commit: dependency installation, TypeScript, ESLint, complete Vitest suite (failures not suppressed), focused Workspace selection tests, color-token checks and production build.
- The workflow's explicit note that manual and authenticated SaaS checks remain outstanding is not a PASS for those checks. Authenticated UI acceptance is still unverified.
- No local execution is claimed.

### Fresh branch checkpoint
- UI branch HEAD after the report-only follow-up: `2fab3638d8f013dec925efb09dd33de1e609ff4f`. Compare from code commit `a6bfd2f...` shows one additional commit and only this audit document changed.
- CORE PR #127 head / target compatibility SHA: `2a776d55fec968feab70f985b6fa3dd6c2af9c83`.
- PR #127 remains Open / Draft / Unmerged; base is `main`. No merge, rebase or PR state change was performed.
- Coordination was re-read; it remains read-only. `main` was not changed.

### CORE-UI-009 — UI consumer assessment
Reviewed read-only at CORE SHA `2a776d55fec968feab70f985b6fa3dd6c2af9c83`:
- `GET /api/saas/product-blocks/ai` preserves `assistants`, `knowledgeSources`, and `assistantVersions`; adds top-level `capabilities.canCreateAssistant` and per-assistant `canCreateVersion`, `canPublish`, `canDisable`.
- These capability values are presentation guidance only. The server independently re-authorizes every mutation.
- CRM task classes `crm_analysis`, `crm_enrichment`, `company_analytics`, and `workflow_automation` remain fail-closed and must not be offered as executable UI options.
- Tenant-scoped provider/model catalog and secret lifecycle are not implemented. Legacy Workspace provider profiles must not be shown as Tenant SaaS configuration; no provider/model selector or credential form may be added on that basis.
- Existing `/agents` page renders the legacy `AgentsView` and `TeamView`; inspected test-chat and AI trace components use the legacy AI client / Workspace API layer. They are not consumers of the SaaS AI product-block DTO.
- No existing SaaS AI editor/list consumer was found in the reviewed UI entry points. Do not retrofit the legacy editor or silently route it to SaaS APIs.

### Next safe UI slice
- Implement a separate Tenant-scoped SaaS AI assistant list/detail flow only after the UI route placement and active Tenant context entry point are confirmed against the current app shell and onboarding lifecycle.
- The initial flow can consume the additive capability projection and display only server-returned fields. It must not expose provider/model selection, CRM task execution, unverified limits, or invented tariff defaults.
- Before implementation, inspect the complete route action payloads and error mappings, define explicit loading/empty/forbidden/unavailable states, and add tests for capability-driven visibility. Server authorization remains authoritative.
- Authenticated interaction acceptance must use only the owner-approved local disposable PostgreSQL database `aiws_audit` with both fixture opt-in flags and localhost checks. If that local disposable environment is unavailable, stop; do not substitute shared/remote/CI/staging/production infrastructure.

### Boundaries
No runtime UI files, CORE, Coordination, `main`, test configuration or PR metadata were changed in this follow-up.
