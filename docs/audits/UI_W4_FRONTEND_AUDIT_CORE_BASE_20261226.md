# W-4 UI audit — CORE-based frontend checkpoint

**Date:** 2026-12-26  
**Repository:** `avsuglobov/Var3-Qwen`  
**CORE base:** `saas/w4-product-foundation`  
**UI branch:** `ui/w4-core-f52d74b`  
**Reviewed CORE HEAD:** `f52d74bc3d7ed088dbb74e17dba83722e16c8915`  
**Status:** implementation checkpoint; not final acceptance. No CORE, database, authorization or production behavior changed.

## 1. CORE material reviewed

Reviewed the current CORE branch rather than `main`, including:

- `docs/waves/w-4-saas-product-foundation/W4_CORE_BLOCKS_1_3_AUDIT_AND_ROUTE_GATE.md` (26 Dec review; reviewed HEAD recorded in the document as `022c7eba6a78dac52385d0e42e6eb2514f2849a0`; branch subsequently advanced by one docs-only commit to the reviewed UI base);
- `docs/waves/w-4-saas-product-foundation/W4_TC_NATIVE_AI_ACCOUNTING_CONTRACT_DESIGN.md`;
- `docs/waves/w-4-saas-product-foundation/W4_TC_AI_ENTITLEMENT_PROJECTION_CONTRACT.md`;
- `docs/waves/w-4-saas-product-foundation/W4_TC_ENTITLEMENT_DISPOSABLE_IMPLEMENTATION_REPORT.md`;
- `docs/waves/w-4-saas-product-foundation/W4_IMPLEMENTATION_STATUS.md`;
- `docs/waves/w-4-saas-product-foundation/W4_17_RUNTIME_API_BLOCKS_11_14.md`;
- `infra/entitlements/README.md`;
- `web/app/api/workspaces/route.ts`;
- `web/app/api/workspaces/switch/route.ts`;
- `web/lib/server/workspaces/context.ts`;
- `web/app/api/tenants/register/route.ts`;
- `web/app/api/platform/tenants/[tenantId]/activate/route.ts`;
- `web/app/api/saas/product-blocks/[block]/route.ts`;
- `web/lib/server/saas/product-blocks-contract.ts`;
- relevant existing layout, notification, CRM Kanban and agent-detail/knowledge UI components;
- `web/package.json` test/build/lint scripts.

CORE branch and existing branch `ui/w4-core-f52d74b` were compared: the latter was identical to the current CORE base before UI changes. No duplicate branch was created.

## 2. CORE constraints applied to UI

### Workspace authority

- `GET /api/workspaces` returns `workspaces`, `activeWorkspaceId`, and `defaultWorkspaceId`; the active value comes from the authenticated session.
- `POST /api/workspaces/switch` resolves Tenant/Workspace membership server-side. The browser-provided Workspace ID is only a selection request, never proof of access.
- `POST /api/workspaces` is Tenant Admin guarded and creates a Workspace through the server control plane.
- The GET response does not distinguish a legacy/default session from a Tenant session with no currently discoverable Workspace. The UI must not invent this state or silently choose a Workspace.
- Registration is `POST /api/tenants/register`; the response explicitly says `platform_approval_required`. Platform activation is a separate operator-guarded route. No fake Tenant, Workspace, User or approval is created by UI.

### AI and commercial boundaries

- `GET /api/saas/product-blocks/ai` returns three row arrays: `assistants`, `knowledgeSources`, and `assistantVersions`. CORE found no confirmed direct UI consumer of this route; this is “consumer not evidenced”, not proof of no indirect caller.
- The legacy `AgentDetailView` / `AgentKnowledgeCard` UI uses legacy hooks/adapters and is not treated as the SaaS assistant editor or as a consumer of the product-block route.
- CORE's execution contract permits only `maxInputChars`, `maxImages`, and `maxAttachments` as enforced assistant limits. `quality`, `maxCostMinor`, and CRM permission references are not active enforcement controls. No such controls were added by this UI work.
- TC AI entitlement projection and canonical provider accounting remain gated. The disposable outbox/projection acceptance is not production activation. No customer-billable AI UI, token-to-credit conversion, automatic debit, or active subscription quota was invented.
- URL/sync ingestion and other Deferred/Disabled capabilities are not presented as active.

## 3. UI implementation

### Workspace selection (Stage C)

Updated `web/components/layout/workspace-switcher.tsx` and added:

- `web/lib/workspace-selection.ts`;
- `web/tests/workspace-selection.test.ts`.

The selector now models loading, API/network error, empty legacy/default response, explicit selection-required state, selected Workspace and stale active Workspace. When the server returns Workspace rows but no active ID, the user must select explicitly. It does not silently choose the first Workspace or fall back from a stale ID. The collapsed selector opens a selection dialog instead of silently switching to the first row. Switching reloads the app only after a successful server response.

The UI does not create local Tenant/Workspace identities and does not infer authorization from a displayed ID. Server-side switch authorization remains authoritative.

### Mobile and touch (Stage B)

- Topbar controls and notification trigger have explicit mobile touch-target sizing; desktop compact sizing is preserved where applicable.
- Mobile tabbar links and menu have a minimum 44px target and safe-area-aware bottom padding.
- CRM Kanban horizontal scrolling is a labelled, keyboard-focusable region with horizontal touch panning and an explicit usage hint.
- No server behavior, data model or API contract was changed.

## 4. API compatibility finding / CORE request

**Classification: CORE dependency — lifecycle discovery contract.**

Current `GET /api/workspaces` can return the same empty-list/null-active shape for:
1. a legacy/default compatibility session;
2. a Tenant context that has no approved/discoverable Workspace yet (including onboarding/lifecycle states).

That means the UI cannot reliably decide whether to show “Компания по умолчанию”, a Tenant onboarding/pending state, or a Workspace provisioning state. It also cannot safely decide whether to show a create-Workspace action from the GET payload alone.

**Screen/scenario:** the persistent Workspace selector in the application shell, especially first entry after Tenant registration/activation and an active Tenant with no Workspace.

**Request to CORE:** consider an additive, server-derived lifecycle/capability projection in the existing GET response. Illustrative shape only (CORE must define the final schema and semantics):

```json
{
  "workspaces": [],
  "activeWorkspaceId": null,
  "defaultWorkspaceId": "default",
  "context": {
    "kind": "tenant_active_no_workspace",
    "tenantStatus": "active",
    "tenantRole": "tenant_admin",
    "capabilities": {
      "canCreateWorkspace": true
    }
  }
}
```

The discriminator should distinguish at least legacy/default, Tenant pending approval, active Tenant without a Workspace, Workspace selection required, and Workspace selected. Capability values must be derived from authenticated server state and durable Tenant membership; never from browser-supplied identity. CORE should define the exact enum, role semantics and backwards-compatibility policy before UI consumes it.

The existing `POST /api/workspaces` request body is already `{ "name": string }` and its Tenant Admin authorization is server-guarded; the UI currently does not expose a create action because the GET response has no authoritative role/capability signal with which to decide when that action belongs on this screen. The UI must not infer that capability from a client-side role label.

No API contract change was made in this branch.

## 5. Test and audit evidence

| Check | Result | Evidence |
|---|---|---|
| Workspace selection unit tests | **Added; NOT RUN in this environment** | `web/tests/workspace-selection.test.ts` |
| UI component tests | Not run | No local shell/test runner or GitHub Actions dispatch action was available through the connected GitHub interface |
| TypeScript | Not run | Same execution limitation |
| ESLint | Not run | Same execution limitation |
| Production build | Not run on this branch | Same execution limitation |
| Responsive/mobile automated runner | Not run | The UI audit workflow listens to PRs targeting `main`; this stacked UI PR targets CORE, so it will not auto-trigger |
| Automated axe / keyboard / dialog checks | Not run | Same workflow trigger limitation; a manual `workflow_dispatch` run is required on this exact branch HEAD |
| Manual mobile-device review | Not run | Requires a real device/browser session |
| VoiceOver/NVDA screen-reader review | Not run | Requires manual assistive-technology session |

No test was removed, skipped, weakened or represented as passing. The connected GitHub integration has no workflow-dispatch or shell-execution action, so these checks could not be started from this session. The UI audit workflow only auto-runs for pull requests targeting `main`; this stacked UI PR must target the CORE branch to avoid including CORE changes, so no automatic UI audit will be triggered by its creation. The test script in `web/package.json` is `npm test` (Vitest); the focused command is `npm test -- tests/workspace-selection.test.ts` from `web/`.

## 6. Stage B/C status

- **Stage B — implementation:** targeted mobile touch and CRM horizontal-scroll improvements are present.
- **Stage B — acceptance:** not closed; branch-specific responsive and accessibility checks plus manual device review remain outstanding.
- **Stage C — implementation:** server-driven selection states are present; explicit selection is required when rows exist and no active Workspace is reported.
- **Stage C — acceptance:** not closed; focused unit tests have not run, and the empty-list lifecycle ambiguity remains a CORE dependency.
- **Overall Stage B/C:** **IN PROGRESS — NOT ACCEPTED**.

## 7. Remaining blockers and classification

| Item | Class | Required next action |
|---|---|---|
| Empty Workspace list cannot distinguish legacy/default from Tenant onboarding/no Workspace | CORE dependency | CORE to define additive server-derived lifecycle/capability response |
| Focused Workspace selection unit tests not executed | Verification blocker | Run Vitest command in a real checkout/CI |
| TypeScript, lint and build not executed on this branch | Verification blocker | Run branch CI |
| Responsive/axe/keyboard/dialog checks not executed on this branch | Verification blocker | Run UI audit workflow on this branch's exact HEAD |
| Physical mobile and screen-reader checks | External/manual blocker | Review on mobile device and with VoiceOver/NVDA |
| Owner-approved real Tenant/Workspace/User/membership mappings and other route-admission gates | External/CORE security blocker | Keep TC route admission and production activation disabled until independently approved |

## 8. Safety and scope

- No changes to CORE branch or PR #127.
- No SQL, migrations, RLS, server authorization, API contract or business rules changed.
- No production/staging credentials, databases, provider calls, billing or payment operations used.
- No PR merge, no change to `main`, and no change to PR #127 Draft status.


---

## 9. Final verification update — 2026-12-26

This section supersedes the earlier verification table and Stage B/C status where they said that the unit/static checks had not run.

**Verified code HEAD:** `ea1d55b5545c7b4f4fceafa85a0fb7a25927fc7b`  
**Workflow:** [UI W-4 static acceptance #51892294936](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51892294936) — **SUCCESS**.

| Check | Result | Detail |
|---|---|---|
| TypeScript | PASS | `npm run typecheck` |
| ESLint | PASS | `npm run lint` |
| Complete Vitest suite | PASS | 127 files passed, 8 skipped; 1,454 tests passed, 50 skipped |
| Workspace selection unit tests | PASS | 4/4 tests |
| Color-token check | PASS | `npm run check:colors` |
| Production build | PASS | `npm run build` |
| Responsive screenshots / authenticated Tenant E2E | NOT RUN | Existing audit bootstrap creates a synthetic Tenant/Workspace mapping directly in PostgreSQL; prohibited by this task |
| Automated axe / keyboard / dialog checks | NOT RUN | The existing standalone runner uses an open-mode test server; no approved authenticated non-synthetic fixture is available |
| Physical mobile-device review | NOT RUN | Requires an approved real device/browser session |
| VoiceOver / NVDA | NOT RUN | Requires manual assistive-technology session |

The earlier exploratory workflow runs are not acceptance evidence: one attempt used a mismatched PostgreSQL test URL and another stopped at the audit bootstrap because `GET /api/workspaces` did not return the single Workspace expected by the legacy audit fixture. The audit script's next step, `provisionAuditTenant`, directly inserts a synthetic Tenant, Workspace mapping and membership. That step was not reached; no synthetic Tenant, Workspace or User was created. The workflow was subsequently reduced to the fixture-safe static checks above. No existing tests were removed, skipped or weakened; the 8/50 skips are the suite's own existing skip conditions.

## 10. Additional W-4 UI handoffs reviewed

The following handoffs are recorded in `W4_17_PRODUCT_BLOCKS_11_14_FOUNDATION.md`, `W4_17_RUNTIME_API_BLOCKS_11_14.md` and `W4_IMPLEMENTATION_STATUS.md`. They are not represented as implemented merely because the corresponding CORE API exists.

| CORE handoff | UI disposition on this branch |
|---|---|
| `ApiErrorCode` contract change | **CORE clarification required.** The handoff says the type changed, but the exported union in `web/lib/api/types.ts` at the reviewed HEAD still contains only `validation`, `not_found`, `duplicate`, `forbidden`, `conflict`, `unavailable`, `invalid_import`, `rate_limit`. The legacy REST adapter maps only these values. UI did not invent additional codes. |
| Optional `task` in `aiReplyRequestSchema` | Confirmed present in `web/lib/server/ai/reply.ts`; the legacy UI is not treated as the new SaaS assistant editor. |
| Support `inAppNotifications` | CORE response handoff reviewed; no confirmed SaaS Support UI consumer/hook was found in the inspected client layer. UI integration remains pending. |
| CSV/XLSX onboarding import | Contract requires original file bytes encoded as Base64, the existing `importJobId`, SHA-256 of the original bytes, and `rowOutcomesPersisted`. The paginated tenant-scoped import-row GET contract is present. No SaaS import-result UI is implemented here. |
| Commercial product block | Tenant Admin sees Tenant-wide financial lifecycle data; a member receives published legal/commercial documents and only their own acceptance projection. Legal-document and commercial-terms acceptance are Tenant Admin-only. No Commercial UI consumer is implemented here. |
| Onboarding product block | Members receive empty `runs`/`importJobs` arrays; `create_run` and `create_import` are Tenant Admin-only. No SaaS onboarding UI consumer is implemented here. |
| Support SLA projection | `slaPolicies` is Tenant Admin-only; members receive an empty array while their own ticket SLA projection remains available. No SaaS Support UI consumer is implemented here. |
| AI product block | Member projection is limited to active assistants plus their own non-active assistants, allowed active knowledge sources and their own assistant versions. Tenant Admin retains the full Tenant-scoped projection. No direct product-block consumer was found in the inspected `hooks.ts` / REST-adapter layer. |
| AI assistant editor limits | Only `maxInputChars`, `maxImages`, `maxAttachments` are enforced. `quality`, `maxCostMinor` and CRM permission references are not active controls; the latter must be shown as unavailable, not as grants. No new SaaS editor was built in this Stage B/C slice. |
| SaaS assistant UUID execution | A SaaS UUID unavailable in the active Tenant is an authorization failure; UI must not retry it as a legacy Workspace agent ID. |
| URL/sync knowledge sources and monetized AI | Remain Disabled/Deferred or gated; not shown as active, billable or synced. |

The inspected client hooks/adapters remain the legacy `Api` abstraction (`web/lib/api/hooks.ts`, `types.ts`, `rest-adapter.ts`, `local-adapter.ts`). The new SaaS product-block routes are not consumed by those hooks. This is a follow-up UI workstream, not a claim that the product-block screens are complete.

## 11. CORE requests and unresolved contract questions

The separate request register is `docs/audits/UI_W4_CORE_REQUESTS_20261226.md`. The main requests are:

1. Add a server-derived Workspace/Tenant lifecycle and capability projection so the selector can distinguish legacy/default, pending approval, active Tenant without Workspace, selection-required and selected states; include safe capability flags for first/additional Workspace creation.
2. Provide an operator-authorized pending-Tenant discovery/list contract. The inspected branch exposes the activation POST route but no corresponding pending-Tenant list route for an operator UI.
3. Reconcile the documented `ApiErrorCode` handoff with the actual exported type and REST adapter mapping.
4. Provide an approved, non-bypass test fixture strategy for authenticated Tenant UI acceptance. The existing screenshot harness directly inserts a synthetic Tenant/mapping/membership and is incompatible with the explicit no-fake-identity constraint.
5. Clarify whether the activation route may be integrated/tested by a UI PR stacked on CORE while both PRs remain unmerged; current handoff wording says adaptation after merge to `main`.

No request above was implemented in CORE by this UI branch.

## 12. Final Stage B/C disposition

- **Stage B implementation:** present — mobile touch targets, safe-area-aware tabbar and horizontal CRM Kanban touch affordance.
- **Stage B automated static acceptance:** PASS — TypeScript, lint, full unit suite, color tokens and build.
- **Stage B responsive/accessibility acceptance:** NOT CLOSED — no authenticated responsive screenshots, axe/keyboard/dialog run on the W-4 Tenant flow, physical-device review or screen-reader review.
- **Stage C implementation:** partial — server-driven Workspace selection states and explicit selection are implemented; no client-side authority inference or silent fallback.
- **Stage C focused unit acceptance:** PASS — 4/4.
- **Stage C lifecycle acceptance:** NOT CLOSED — CORE does not expose enough server-derived lifecycle/capability information to safely render first-Workspace onboarding and create actions.
- **Overall Stage B/C:** **IN PROGRESS — NOT ACCEPTED**.

## 13. Branch and PR disposition

- UI branch: `ui/w4-core-f52d74b`, based on CORE HEAD `f52d74bc3d7ed088dbb74e17dba83722e16c8915`.
- UI PR #130 was closed unmerged by the repository owner on 2026-12-26. It was not reopened. The branch has subsequent verification/fix commits; there is currently no open UI PR for the latest branch HEAD.
- CORE PR #127 remains separate, Draft/open/unmerged. It was not merged or retargeted.
- `main` was not changed.
