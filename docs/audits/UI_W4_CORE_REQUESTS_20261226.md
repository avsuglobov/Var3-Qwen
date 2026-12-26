# UI → CORE: W-4 contract requests

**Date:** 2026-12-26  
**Repository:** `avsuglobov/Var3-Qwen`  
**CORE branch:** `saas/w4-product-foundation`  
**Reviewed CORE HEAD:** `f52d74bc3d7ed088dbb74e17dba83722e16c8915`  
**UI branch:** `ui/w4-core-f52d74b`

These are requests for CORE review, not changes made by the UI branch. No API, SQL, authorization or business-rule changes were made here.

## CORE-UI-01 — Server-derived Tenant/Workspace lifecycle projection

**Classification:** CORE dependency  
**Screen:** persistent Workspace selector; first entry after Tenant registration/activation; first Workspace provisioning; additional Workspace creation.

Current contracts:
- `GET /api/workspaces` returns `workspaces`, `activeWorkspaceId`, `defaultWorkspaceId`.
- `POST /api/workspaces/switch` resolves membership and authorization server-side.
- `POST /api/workspaces` is Tenant Admin guarded.
- `POST /api/tenants/first-workspace` provisions the first Workspace only for an active Tenant Admin and derives Tenant/User from the authenticated session.

**Gap:** an empty `workspaces` array with `activeWorkspaceId: null` does not give the client enough information to distinguish a legacy/default compatibility session from Tenant onboarding, pending approval, or an active Tenant without a Workspace. The GET payload also does not provide a server-derived capability for showing an additional-Workspace create action.

**Request:** add an authoritative, additive lifecycle/capability projection to `GET /api/workspaces` or define a dedicated authenticated read endpoint. CORE should define the exact enum and semantics, with at least:
- legacy/default compatibility;
- Tenant registration awaiting Platform approval;
- active Tenant with no Workspace (first Workspace required);
- one or more available Workspaces with selection required;
- Workspace selected;
- inactive/suspended/revoked or ambiguous multi-Tenant context.

Expose server-derived capabilities such as `canProvisionFirstWorkspace` and `canCreateWorkspace`. If multiple Tenant contexts make a single choice ambiguous, return an explicit ambiguous state rather than a guessed Tenant. These fields are display guidance only; mutation endpoints must continue to re-check authorization.

Illustrative response shape (not a proposed final schema):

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
      "canProvisionFirstWorkspace": true,
      "canCreateWorkspace": true
    }
  }
}
```

The UI will not infer these values from a browser-provided ID or a client-side role label.

## CORE-UI-02 — Platform Operator pending-Tenant discovery

**Classification:** CORE dependency  
**Screen:** SaaS Control Center → Tenant approval/activation queue.

The inspected tree contains the operator-guarded activation route:
`POST /api/platform/tenants/{tenantId}/activate`.

No corresponding operator-authorized list/read endpoint for discovering pending Tenants was found in the reviewed branch. Without it, an operator UI would need a Tenant ID from an external/manual source and cannot render a trustworthy approval queue.

**Request:** define an operator-authorized, paginated read contract such as `GET /api/platform/tenants?status=pending`, with safe display fields, explicit lifecycle status and server-enforced operator authorization. Do not expose private billing or identity data beyond the approved projection.

## CORE-UI-03 — Reconcile the ApiErrorCode handoff

**Classification:** CORE contract/documentation dependency  
**Files:** `docs/waves/w-4-saas-product-foundation/W4_17_PRODUCT_BLOCKS_11_14_FOUNDATION.md`, `web/lib/api/types.ts`, `web/lib/api/rest-adapter.ts`.

The W-4 UI handoff says the `ApiErrorCode` contract changed. At reviewed HEAD, the exported client union still contains only:

`validation | not_found | duplicate | forbidden | conflict | unavailable | invalid_import | rate_limit`.

The legacy REST adapter's status/code mapping also covers only this union. The handoff does not list the new canonical values or their HTTP/retry semantics.

**Request:** either update the code and publish the exact canonical list, HTTP mapping and user-safe semantics, or correct the handoff document if no exported client type change was intended. UI must not invent new error-code strings.

## CORE-UI-04 — Approved authenticated UI audit fixture

**Classification:** CORE / QA verification dependency  
**Files:** `web/scripts/audit-phases.mjs`, `web/e2e/a11y.check.mjs`, `.github/workflows/ui-audit.yml`.

The current screenshot audit's `provisionAuditTenant` path directly inserts a disposable Tenant, Workspace mapping, membership and control-plane audit rows into PostgreSQL, then switches the session. This is incompatible with the project instruction not to create fake Tenant/Workspace/User identities or bypass authorization for UI acceptance.

The exploratory audit attempt stopped before this direct-SQL fixture step because the bootstrap Workspace discovery returned zero rows. No synthetic Tenant, Workspace or User was created.

**Request:** define an approved way to run authenticated UI acceptance without direct-SQL identity fabrication or auth bypass. Options for CORE/owner decision include a separately approved isolated test identity and mapping provisioned through the supported lifecycle, or a documented test-only provisioning API with the same authorization/audit invariants. Until then, the UI branch will not run that fixture path and will report responsive/authenticated acceptance as outstanding.

## CORE-UI-05 — Clarify activation integration sequencing

**Classification:** CORE / delivery-sequencing dependency  
**Files:** Tenant registration and Platform activation API contract documents.

The activation handoff wording says UI adaptation/use follows merge to `main`, while the owner workflow requires the CORE PR #127 and its stacked UI PR to remain separate and unmerged until the whole development is complete.

**Request:** clarify whether the UI branch may compile against and exercise the activation contract while stacked on `saas/w4-product-foundation`, or whether activation UI must remain deferred until a later post-merge integration. Also identify the sanctioned test path while both PRs remain unmerged.

## UI follow-up inventory (no additional CORE change requested yet)

These CORE UI handoffs are understood but have no confirmed consumer in the inspected legacy hook/REST-adapter layer. They remain UI work, not completed functionality:

1. Support `inAppNotifications` and role-scoped `slaPolicies`.
2. SaaS Onboarding CSV/XLSX import with original-byte Base64, existing `importJobId`, SHA-256, `rowOutcomesPersisted`, paginated import-row outcomes and reconciliation states.
3. Commercial role-specific GET projection and Tenant Admin-only legal/commercial acceptance; do not invent a Finance role.
4. AI role-specific assistant/source/version projections. The editor must expose only `maxInputChars`, `maxImages`, `maxAttachments` and supported provider/model task routing; `quality`, `maxCostMinor` and `crmPermissions` are not active controls/grants.
5. SaaS UUID authorization failures must not fall back to legacy Workspace-agent lookup.
6. URL/sync knowledge-source ingestion and monetized AI accounting remain Disabled/Deferred until CORE closes their independent gates.

No UI component in this branch presents those deferred capabilities as active.


## UI-CORE-006 — SaaS AI assistant provider scope, action capabilities and CRM task enforcement

**Classification:** CORE / API contract and security dependency  
**UI source HEAD:** `45322dd9d9a2540eb026993b57c31129c51e77f7`  
**CORE source reviewed:** `d37405d5a9d9f892deabb24eb7cf6e33381c5555`; latest CORE branch HEAD during review: `c44ac969a505eb558407c3cf705ef9c9a8791043`.

### Confirmed observations

1. `GET /api/saas/product-blocks/ai` returns `assistants`, `knowledgeSources`, and `assistantVersions`. Assistant list rows do not include owner/capability flags. Version rows are filtered by `assistantVersionReadProjection`: Tenant Admin sees all; members see versions for assistants they own.
2. `PATCH /api/saas/product-blocks/ai` permits `create_version` to the assistant owner or Tenant Admin; `publish_version` and `disable` require Tenant Admin. The GET DTO does not expose these capabilities, so the UI cannot reliably render action availability without either probing mutations or guessing from unrelated legacy role state.
3. SaaS assistant execution forwards `taskRules.provider/model` or `manualModel.provider/model` as `preferredProviderId/preferredModel` to the AI gateway. The gateway resolves provider IDs against `readAiGatewayBlock().providers`.
4. CORE `readAiGatewayBlock()` reads `readCredentials().aiGateway`; in a named Workspace context, `readCredentials()` resolves the Workspace secret file `.data/secrets-ws/<workspaceId>.json`. This is a Workspace-scoped profile store, not an independently verified Tenant-scoped provider catalog. UI must not reuse legacy Workspace provider choices as if they were Tenant-scoped SaaS grants/configuration.
5. CORE-UI-007 states CRM-class tasks are closed with `forbidden` until a durable Tenant-scoped CRM grant registry exists. However, the reviewed execution code currently throws only when `crmTask && crmPermissions.length`; with an empty `crmPermissions` array, the CRM-class task continues past this guard. This is a source-level mismatch between the handoff claim and the runtime guard and must be resolved by CORE before UI exposes these tasks.
6. Only `maxInputChars`, `maxImages`, and `maxAttachments` are runtime-enforced assistant limits. `quality` and `maxCostMinor` are rejected for new versions. `crmPermissions` references are not authorization grants.

### CORE request

- Clarify and implement the authoritative provider/model source for Tenant-scoped SaaS assistant routing. Prefer a safe read projection containing only configured provider identifiers/names and supported metadata; never return API keys or secrets. Explicitly document whether Workspace-level gateway profiles may or may not be used by SaaS Tenant assistants.
- Add server-derived per-assistant capabilities such as `canCreateVersion`, `canPublish`, and `canDisable`, plus an explicit `canCreateAssistant` decision if creation is role-restricted. These are UI guidance only; mutation routes must retain their independent authorization.
- Align runtime CRM task enforcement with CORE-UI-007: if CRM-class tasks are not approved, return `forbidden` unconditionally for `crm_analysis`, `crm_enrichment`, `company_analytics`, and `workflow_automation`, regardless of whether `crmPermissions` is empty or non-empty. Add focused tests for both cases, or correct the handoff if a different approved behavior is intended.
- Confirm the version contract for legacy definitions containing `quality` / `maxCostMinor`; UI will not silently delete or rewrite existing values.

### UI acceptance after CORE response

- Use only the confirmed provider/model projection and exact task enum.
- Do not expose CRM-class tasks as executable controls while the server gate remains unresolved.
- Show only the three enforced assistant limits; do not invent defaults or tariff-derived limits.
- Treat `crmPermissions` as references, never as grants.
- Use only the returned capability projection for action visibility; server authorization remains authoritative.
- Do not reuse the legacy `/agents` editor as a SaaS editor: it currently uses the Workspace/local API layer and a different data model.

**Current status:** open. No UI SaaS assistant editor implementation has been started pending the provider-scope and CRM-enforcement clarification.


---

## UI-CORE-007 — Support notifications and SLA projection (2026-12-26)

**Reviewed CORE HEAD:** `c44ac969a505eb558407c3cf705ef9c9a8791043`  
**UI implementation:** `web/components/support/support-view.tsx`, `web/app/(app)/support/page.tsx`  
**Full evidence:** `docs/audits/UI_SUPPORT_COMPATIBILITY_20261226.md`.

The Support UI now consumes the confirmed `GET /api/saas/product-blocks/support` projection. It renders server-filtered tickets, ticket events, SLA status, recipient-scoped public-incident notifications, service components and public incident updates. It treats business-calendar SLA as not evaluated and explicitly reports that notification dispatch is disabled.

The CORE route confirms that ticket event writes do not currently dispatch recipient notifications, the response exposes `notificationDispatchEnabled: false`, and no notification read/ack endpoint was found. UI-CORE-007 is therefore open for CORE response; UI does not fabricate delivery or read-state behavior.

This section supersedes the earlier follow-up inventory item that Support notifications/SLA had no UI consumer. It does not close the CORE delivery/acknowledgement gaps.
