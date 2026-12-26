# UI ↔ CORE compatibility checkpoint — 2026-12-26

## Scope and exact source revisions

- UI working branch: `UI-frontend`
- UI code change before this report: `d270764487543e0277fc3890031a2d281a02428b`
- CORE compatibility target: `saas/w4-product-foundation`
- CORE HEAD reviewed: `eb30caf172e54431aef87a6b3a2a590ced581745`
- Coordination HEAD reviewed: `e77522f4a7cb607f224728f38be72f48ef97005c`
- CORE sync report: `docs/waves/w-4-saas-product-foundation/W4_CORE_UI_INITIAL_SYNC_20261226.md`, blob `b17747c970fe2343e696dcb349aed8f510b2dcc9`
- CORE delta from previously reviewed `f52d74bc3d7ed088dbb74e17dba83722e16c8915`: exactly two added files, `AGENTS.md` and the CORE↔UI initial sync report; no API/runtime/frontend files changed in that two-commit delta.

The owner-approved decision recorded in Coordination supersedes the older sequencing wording in the CORE sync report: UI may continue independent development and branch-level compatibility checks against the exact CORE branch SHA. This does not make the CORE-only contracts available in `main`, does not make the current UI branch a stacked branch, and is not production acceptance.

## UI-CORE-003 — implemented compatibility subset

CORE's current exported canonical `ApiErrorCode` union and mapping in `web/lib/api/types.ts` / `web/lib/server/store.ts` include:

- `validation` → 400
- `not_found` → 404
- `duplicate` → 409
- `forbidden` → 403
- `conflict` → 409
- `unavailable` → 503
- `invalid_import` → 422
- `rate_limit` → 429

The UI adapter previously lacked `forbidden` and `conflict`; an explicit CORE response with `forbidden` was therefore downgraded to the generic status fallback. The UI change now:

1. Adds the confirmed `forbidden` and `conflict` members to `ApiErrorCode`.
2. Adds the confirmed `forbidden: 403` mapping.
3. Accepts an explicit `conflict` body code through the same known-code guard.
4. Preserves legacy 409-without-known-body-code fallback as `duplicate`, matching CORE.

Changed files:
- `web/lib/api/types.ts`
- `web/lib/api/rest-adapter.ts`

No tests were edited. No automatic retry behavior was added.

## Remaining UI-CORE-003 boundary

CORE's sync report explicitly identifies endpoint-specific raw codes outside the canonical union, including `authentication_required`, `tenant_context_required`, `active_tenant_admin_required`, `first_workspace_conflict`, `tenant_not_pending`, and `platform_operator_required`.

These are not added to the UI union because CORE has not supplied a complete endpoint/error inventory with stable HTTP mapping, safe message/detail and retry guidance. The UI-CORE-003 request therefore remains OPEN for the full contract inventory. Unknown codes continue to use the existing safe status fallback; mutation requests are not automatically retried after ambiguous outcomes.

## Other CORE responses and dependencies

| Request | CORE response at `eb30caf172e54431aef87a6b3a2a590ced581745` | UI disposition |
|---|---|---|
| UI-CORE-001 | Lifecycle/capability projection is justified but not implemented | Open; retain truthful unresolved Workspace states; do not infer capabilities |
| UI-CORE-002 | No operator-authorized pending-Tenant list endpoint found | Open; no queue built from manual IDs or browser data |
| UI-CORE-003 | Canonical union confirmed; raw endpoint codes/retry contract incomplete | Partial UI compatibility change; request remains open |
| UI-CORE-004 | Direct SQL synthetic identity fixture rejected; safe isolated flow needs owner approval | Blocked; no fake identities or auth bypass |
| UI-CORE-005 | CORE report contains older sequencing uncertainty | Superseded by owner decision CD-008 in Coordination: CORE branch is the authorized compatibility target for independent UI work until PR #127 merge; no merge/rebase/PR changes authorized |

## Verification evidence and limitations

- UI W-4 static acceptance run `51902806827`: SUCCESS on pre-change UI HEAD `3b38ab4a733f1a16b05a993ea1788e81634e8ee7`. This is not evidence for the later code change.
- CORE W-4 TC/TX PostgreSQL PG16/PG17 run `51902810897`: SUCCESS on CORE HEAD `eb30caf172e54431aef87a6b3a2a590ced581745`. This validates that workflow's disposable PostgreSQL scope, not UI behavior.
- UI W-4 static acceptance run `51903731833` was queued on code HEAD `d270764487543e0277fc3890031a2d281a02428b`; run `51903796785` was queued on report HEAD `324a4d524f2086d565c91bf9a72fae346301420d`. Both were still queued at the time of this report update; no PASS is claimed until they complete.
- This session has no GitHub Actions workflow-dispatch or shell-execution action. TypeScript, lint, Vitest and build have not yet been confirmed on the changed UI SHA; no PASS is claimed.
- Existing tests were not modified, removed, skipped or weakened.
- Manual responsive/device and VoiceOver/NVDA checks remain outstanding.

## Safety and branch boundaries

- Only UI frontend API types/adapter and this audit report were changed in `UI-frontend`.
- CORE, Coordination and `main` were not changed by this UI work.
- PR #127 was not changed and remains Draft/open/unmerged at the time of this checkpoint.
- No branch merge, rebase, cherry-pick or PR creation was performed.
- CORE compatibility is branch-level only; it is not production readiness or completed integration.

## Next sequence

1. Obtain a real CI/static acceptance run for the changed UI HEAD and inspect exact jobs.
2. Keep UI-CORE-003 open until CORE publishes the complete endpoint/error/retry inventory.
3. Continue the next contract-first UI slice from the W-4 UI register only after verifying its exact DTO and role projection on a freshly recorded CORE SHA.
4. Keep lifecycle onboarding, Platform Operator queue and authenticated Tenant E2E blocked by their outstanding CORE/owner gates.


---

## Follow-up checkpoint — CORE lifecycle, operator queue and retry contract

**This section supersedes the earlier open-status snapshot above where the newer CORE source has since implemented the contract.**

### Revisions checked

- CORE target branch HEAD: `88f55a5961580eaa499eb0539cb357a05c903778`
- UI code HEAD before this follow-up report: `6b384d6a59dd117483ed1bbcf1f32f16893ab140`
- Coordination HEAD: `e77522f4a7cb607f224728f38be72f48ef97005c`
- CORE API error/retry policy: `docs/waves/w-4-saas-product-foundation/W4_API_ERROR_CATALOG_AND_RETRY_POLICY.md`, blob `3d6516f9b52d97ac28e06220ad6fa8238f4177c5`.

### New CORE contracts verified

1. `GET /api/workspaces` now appends server-derived `context` while preserving the existing `workspaces`, `activeWorkspaceId` and `defaultWorkspaceId` fields. Lifecycle kinds include `legacy_default`, `tenant_pending_approval`, `tenant_active_no_workspace`, `workspace_selection_required`, `workspace_selected`, `tenant_unavailable` and `tenant_context_ambiguous`. Capabilities are server-derived; the latest CORE tests explicitly assert that first-workspace state and selection-required state do not grant additional Workspace creation.
2. `POST /api/tenants/first-workspace` accepts only `{ name }`; identity, Tenant Admin authority and Tenant are derived/checked server-side. On success it switches the authenticated session to the created Workspace. The UI now calls this route only when the server projection says `canProvisionFirstWorkspace`.
3. `POST /api/workspaces` accepts only `{ name }`; the UI exposes the additional Workspace action only for `workspace_selected` with server-derived `canCreateWorkspace === true`. The route still performs its own server authorization.
4. `GET /api/platform/tenants/pending?limit=<1..100>&q=<optional>&after=<opaque cursor>` is now present. It uses `guardStrictPlatformOperatorApi` and returns a paginated safe projection (`items`, `nextCursor`, `hasMore`). No UI queue consumer has been added yet.
5. CORE now exports a complete public `ApiErrorCode` union, exhaustive HTTP map, safe status fallback and `parseRetryAfterMs`. The accompanying policy explicitly prohibits automatic retries and mutation replay without endpoint-specific idempotency/replay guarantees.

### UI implementation now present

- `web/lib/api/types.ts`: aligned the public error-code union and added optional `ApiError.retryAfterMs`.
- `web/lib/api/error-catalog.ts`: added the shared exhaustive HTTP map, fallback map, own-key code guard and Retry-After parser.
- `web/lib/api/rest-adapter.ts`: uses the shared catalog and preserves Retry-After metadata; it does not retry automatically.
- `web/lib/server/store.ts`: legacy error responses use the shared HTTP map, preserving the exported `STATUS_BY_CODE` alias.
- `web/components/layout/workspace-switcher.tsx`: consumes the lifecycle projection, distinguishes pending/active-no-workspace/ambiguous/unavailable/legacy/selection states, creates the first Workspace only when `canProvisionFirstWorkspace` is true, and offers additional Workspace creation only when the selected-context projection grants `canCreateWorkspace`.

No tests were edited. No automatic retry or client-side Tenant/Workspace identity was introduced. All mutations still go through the authenticated CORE endpoints.

### Updated request status

| Request | Latest status |
|---|---|
| UI-CORE-001 | **CORE contract implemented; UI lifecycle consumer implemented.** Acceptance still depends on current CORE and UI CI and authenticated runtime validation. |
| UI-CORE-002 | **CORE operator-only pending-list endpoint implemented and route tests added.** UI queue consumer remains future work; no synthetic operator identity is created by UI. |
| UI-CORE-003 | **Canonical error catalog and Retry-After policy implemented in CORE; UI types/adapter aligned.** No automatic retry is performed. |
| UI-CORE-004 | **Still blocked.** CORE's disposable fixture creates a synthetic viewer User through `/api/auth/users` and directly inserts a Platform Operator grant. This conflicts with the owner's standing prohibition on creating fake Tenant/Workspace/User identities without explicit approval. The fixture has not been run or adopted by UI. |
| UI-CORE-005 | **Resolved as an organizational decision by owner-approved CD-008 in Coordination.** This remains branch-level compatibility, not a stacked merge or production acceptance. |

### CI evidence and limitations

- UI W-4 static acceptance run `51904182025`: queued on UI code HEAD `6b384d6a59dd117483ed1bbcf1f32f16893ab140` at last check. No success is claimed.
- CORE W-4 TC/TX PostgreSQL PG16/PG17 run `51904177493`: queued on CORE HEAD `88f55a5961580eaa499eb0539cb357a05c903778` at last check. No success is claimed.
- Earlier UI runs `51903731833` and `51903796785` failed on intermediate commits created while the multi-file type/catalog change was only partially applied. Their TypeScript step and dependent production build failed; ESLint, full Vitest and focused Workspace tests succeeded on those intermediate snapshots. These are not results for the current complete UI code HEAD.
- The latest UI and CORE runs must complete before the current changes can be marked CI-verified.
- Authenticated Tenant E2E, manual responsive/device checks and VoiceOver/NVDA remain unconfirmed.

### Next actions

1. Confirm UI static acceptance on the final UI code SHA.
2. Confirm CORE PG16/PG17 and relevant route/catalog tests on the final CORE SHA.
3. After CI is green, perform authenticated UI lifecycle checks only with an owner-approved fixture; do not use the current synthetic-user fixture without approval.
4. Build the Platform Operator pending-Tenant UI queue as a separate UI slice, using only the new guarded GET contract; do not create or provision operator identities.
5. Keep PR #127 Draft/open/unmerged and do not merge/rebase branches or modify `main`.


## CORE handoff register follow-up — latest docs-only advance

- Latest CORE branch HEAD observed: `8f3588f44f7a146e9ad5fd90304f2ce6d14f76da`.
- Compare from `88f55a5961580eaa499eb0539cb357a05c903778` shows only documentation/handoff additions; no runtime source changes after the code revision recorded above.
- New CORE handoffs on the CORE branch:
  - `CORE-UI-003`: lifecycle projection; corresponds to UI-CORE-001.
  - `CORE-UI-004`: Platform Operator pending-Tenant list; corresponds to UI-CORE-002.
  - `CORE-UI-005`: unified API error catalog and retry semantics; corresponds to UI-CORE-003.
  - `CORE-UI-006`: disposable authenticated UI fixture; corresponds to UI-CORE-004.
- CORE marks these handoffs ready for UI verification. UI has reviewed their contents.
- **CORE-UI-006 is not accepted for execution by UI:** it creates synthetic Tenant Admin and viewer User accounts (through HTTP) and creates a synthetic Tenant and Workspaces (through lifecycle HTTP endpoints), plus a direct SQL Platform Operator grant. The hard local disposable-database guard is useful, but it does not override the owner's standing prohibition on creating fake Tenant/Workspace/User identities without explicit approval. UI will not import or run this fixture unless the owner explicitly approves that test-identity approach.
- The API error catalog and lifecycle contracts are implemented in CORE source at `88f55a5961580eaa499eb0539cb357a05c903778`; the newer `8f3588f` handoff/documentation commit does not change those runtime contracts.


## Coordination refresh after CORE handoffs

- Coordination HEAD re-read after the latest CORE handoff publication: `7de0deb50a4f30fa9079bf323e1b1af9a72c5bdf`.
- Read again all required Coordination documents: README, WORKSTREAMS, INTEGRATION_CONTRACTS, HANDOFF_REGISTER, DECISIONS, BLOCKERS, INTEGRATION_STATUS, BASELINE and HANDOFF_TEMPLATE.
- The updated coordination records agree that lifecycle consumer and API error/retry consumer are implemented in UI but await CI/consumer verification; the operator pending-list endpoint is ready for UI consumer work; fixture execution and authenticated UI acceptance are not confirmed.
- The owner decision CD-008 remains in force. No merge/rebase, PR #127 merge or `main` change is authorized.


## Final code/handoff refresh

- CORE branch latest HEAD at this refresh: `f546e1875b914ba9e2e0559b64a29aa519500e0a`.
- Compare from `a1a4f14123e2e17eb458fde57e91111bffb3fec8` shows only four CORE handoff source-SHA metadata updates; no further runtime code changes after the lifecycle resolver update at `a1a4f14`.
- The lifecycle resolver update at `a1a4f14` now ignores revoked/historical memberships when exactly one current Tenant context remains, and `GET /api/workspaces` maps missing PostgreSQL control-plane availability to a safe `unavailable` response. A focused CORE unit test covers the historical-membership case.
- UI code HEAD after the latest consumer refinement: `076ae3d22cb5ef00748259818783513e34d3fd52`. Workspace switcher now fails closed for an unknown future `context.kind`: it shows an explicit unavailable state and disables actions rather than treating an unknown response as legacy/default.
- Latest checked runs: UI static acceptance `51904507518` queued on UI code HEAD `076ae3d22cb5ef00748259818783513e34d3fd52`; CORE TC/TX PostgreSQL PG16/PG17 `51904376162` queued on CORE code HEAD `a1a4f14123e2e17eb458fde57e91111bffb3fec8`; latest CORE branch HEAD `f546e1875b914ba9e2e0559b64a29aa519500e0a` adds only handoff metadata changes. Neither is a PASS at this checkpoint.


---

## Platform Operator pending Tenant queue — UI consumer implementation

### Source revisions checked

- UI branch HEAD before this implementation: `019788a5b4c294ce9e3b6d924c08763be708d60e`.
- CORE branch latest HEAD at contract re-check: `c44ac969a505eb558407c3cf705ef9c9a8791043`.
- CORE latest runtime code SHA documented by CORE: `a9e7c4d393f5ca6124a5d52bc0a04ae91aac5f35`.
- Compare from CORE runtime code SHA to latest branch HEAD shows only handoff/contract/fixture documentation changes; no later runtime source changes.
- Coordination HEAD re-read: `7de0deb50a4f30fa9079bf323e1b1af9a72c5bdf`; all nine required coordination documents were reviewed before work.

### Contract consumed

CORE-UI-004 confirms the read endpoint:

`GET /api/platform/tenants/pending?limit=20&after=<cursor>&q=<search>`

The UI consumes only the safe DTO:
- `id`, `name`, `status`, `createdAt`, `generationEpoch` (decimal string);
- `nextCursor`, `hasMore`.

The endpoint requires `guardStrictPlatformOperatorApi`, returns only pending Tenants, and does not expose email, user IDs, billing details or membership lists. Activation remains a separate strict-guarded POST route with an empty JSON object body.

### UI implementation

New files on `UI-frontend`:
- `web/components/platform/pending-tenants-view.tsx` — search, loading/empty/error/forbidden states, cursor pagination, refresh, confirmation dialog, activation and queue refresh.
- `web/app/(app)/platform/tenants/page.tsx` — direct Platform Operator page at `/platform/tenants`.

Safety and behavior:
- The UI does not infer Platform Operator rights from Tenant Admin or Workspace roles. The server guard is authoritative; 401/403 are rendered as access states.
- Only fields from the CORE safe DTO are displayed; `generationEpoch` is retained as a decimal string and not coerced to JavaScript number.
- Activation uses the existing guarded `POST /api/platform/tenants/{tenantId}/activate`; the UI requires an explicit confirmation.
- After activation or a 409 state conflict, the queue is re-read. The UI does not optimistically mark a Tenant active.
- No automatic retry is implemented. 429 and server errors ask for manual refresh/retry.
- The page is intentionally not added to the general sidebar: ordinary users must not be presented with a Platform Operator function. Direct URL access still reaches the strict server guard.
- No tests were modified; no fake identities or test fixture were created or executed.

### New CORE handoff discovered

CORE-UI-007 (`d37405d5a9d9f892deabb24eb7cf6e33381c5555`) defines a separate SaaS AI assistant editor/CRM permission boundary:
- effective assistant limits are only `maxInputChars`, `maxImages`, `maxAttachments`;
- `quality` and `maxCostMinor` must not be shown as executable controls;
- `crmPermissions` references are not grants;
- CRM-class tasks remain forbidden until a durable Tenant-scoped grant registry and operation-level authorization adapter exist.

This handoff is recorded for the next UI slice; no AI editor or CRM permission controls were added in this queue task.

### Fixture approval boundary

The latest CORE copy of CORE-UI-006 now states that owner approval for synthetic Tenant/Workspace/User identities was obtained. The current UI work session has no independently verifiable direct owner instruction authorizing that fixture execution, so UI did not run it or set its approval environment flag. The fixture remains unexecuted; authenticated UI acceptance is not claimed.

### CI and exact branch state

- UI implementation code HEAD: `b8ad3f63e7d2ea047f9baa41ffabee5c890ff0d2`.
- UI static acceptance run `51905975179`: queued on that exact UI code SHA; no PASS is claimed.
- CORE branch latest HEAD: `c44ac969a505eb558407c3cf705ef9c9a8791043`.
- CORE TC/TX PG16/PG17 run `51905038507`: queued on CORE branch SHA `1bb5f4693e4c1b3a8b4b8839fbb3b60e0b9a3ebb`. The later CORE branch commits through `c44ac96` are documentation-only relative to the runtime code SHA noted above; this is not a CI run on the exact latest branch HEAD.
- Coordination HEAD: `7de0deb50a4f30fa9079bf323e1b1af9a72c5bdf`.
- PR #127 remains Open / Draft / Unmerged. No merge, rebase, cherry-pick or `main` change was performed.

### Remaining acceptance

1. Wait for UI static acceptance on `b8ad3f6...`; address any genuine failures without changing tests or disabling checks.
2. Confirm CORE route/service tests and PG16/PG17 run; do not infer success from a queued run.
3. Execute authenticated UI acceptance only in a verified local disposable environment after independently confirmed owner approval; otherwise leave fixture blocked.
4. Continue with CORE-UI-007 only after inspecting the exact assistant definition GET/POST/PATCH DTOs and task enum on a fresh CORE HEAD. Do not invent controls or expose CRM actions.


## CORE-UI-007 review and UI-CORE-006 handoff

### Exact source checked

- CORE branch HEAD: `c44ac969a505eb558407c3cf705ef9c9a8791043`.
- CORE SaaS AI source revision: `d37405d5a9d9f892deabb24eb7cf6e33381c5555`.
- UI source HEAD for new request: `fac19f96d911b34e295a44a61a0ee0dced4c4351`.
- Coordination HEAD before final status update: `d31c697fa10c877cf20d52dde33734081e868563`; UI-CORE-006 was added to inbox, register, contracts and blockers.

### Additional source-level findings

1. **Provider scope is not confirmed as Tenant-scoped.** SaaS assistant execution forwards provider/model to the gateway. The gateway resolves provider IDs against `readAiGatewayBlock().providers`. CORE `readAiGatewayBlock()` reads `readCredentials().aiGateway`; the secrets layer documents that in a named Workspace this is stored in `.data/secrets-ws/<workspaceId>.json`. UI cannot safely reuse these Workspace-scoped profiles as Tenant-scoped SaaS provider grants/configuration without CORE clarification and a safe projection.
2. **Action capabilities are absent from GET DTO.** `GET /api/saas/product-blocks/ai` returns assistants, knowledgeSources and assistantVersions. The server allows `create_version` to owner or Tenant Admin, `publish_version` and `disable` to Tenant Admin, but the assistant list does not expose a server-derived capability projection. UI must not infer Tenant authority from the legacy Workspace role.
3. **CRM guard does not match CORE-UI-007 wording.** Handoff says CRM-class tasks are blocked with `forbidden` until the Tenant-scoped grant registry exists. The reviewed `web/lib/server/ai/reply.ts` condition is `if (crmTask && crmPermissions.length)`; an empty `crmPermissions=[]` does not trigger this guard. CORE must resolve the runtime/handoff mismatch and add tests for both empty and non-empty references before UI exposes any CRM task.
4. Only `maxInputChars`, `maxImages`, and `maxAttachments` are enforced assistant limits. `quality` and `maxCostMinor` are rejected on new versions. `crmPermissions` references are not grants.

### UI-CORE-006 status

- Added `docs/coordination/handoffs/inbox/UI-CORE-006.md` on Coordination and registered the dependency as IC-007 / BL-008.
- Updated `docs/audits/UI_W4_CORE_REQUESTS_20261226.md` on UI-frontend.
- No SaaS AI assistant editor code was added. The legacy `/agents` interface is not reused because it uses the Workspace/local API model.
- Independent UI work (including the Platform Operator pending Tenant queue) is not blocked by UI-CORE-006.

### Fixture approval boundary

CORE-UI-006 now says owner approval for synthetic identities was obtained. UI did not independently verify a direct owner instruction authorizing execution in this work context; therefore the fixture remains unexecuted. No approval environment variable was set, no identities were created, and authenticated UI acceptance is not claimed.
