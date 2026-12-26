# CORE-UI-009 — SaaS AI assistant capabilities and provider-scope boundary

**Status:** ready for UI consumption of capabilities; provider-scope portion remains blocked  
**Date:** 2026-12-26  
**CORE branch:** `saas/w4-product-foundation`  
**CORE source reviewed:** `3086b0dd5dbf419bd827261238bbb868e3e9252a`

## 1. Additive GET projection now available

`GET /api/saas/product-blocks/ai` preserves the existing `assistants`, `knowledgeSources`, and `assistantVersions` arrays and adds:

Top-level:
- `capabilities.canCreateAssistant: true` — the current authenticated Tenant member/admin route contract permits assistant creation.

Per assistant:
- `capabilities.canCreateVersion` — true for Tenant Admin or the assistant owner.
- `capabilities.canPublish` — true only for Tenant Admin.
- `capabilities.canDisable` — true only for Tenant Admin.

Implementation selects `owner_user_id` only server-side to calculate the capability projection. The raw owner identifier is removed before serialization and is not exposed in the response.

These values are UI guidance only. The POST/PATCH handlers continue to re-check Tenant membership, ownership and Tenant Admin authority independently. UI must not treat a capability flag as a grant or bypass server authorization.

## 2. CRM task execution is now fail-closed

The SaaS assistant execution path now rejects all CRM-class tasks unconditionally with `forbidden`:
- `crm_analysis`
- `crm_enrichment`
- `company_analytics`
- `workflow_automation`

The check runs immediately after the assistant is loaded and confirmed active, before knowledge-source lookup/blob reads and before the AI gateway/provider call. An empty `crmPermissions` array does not allow execution. Non-empty values remain references, not grants.

UI must not expose these tasks as executable controls. The restriction remains until a durable Tenant-scoped CRM grant registry and operation-level authorization adapter are implemented and reviewed.

Focused tests cover all four task types, empty and populated permission arrays, Tenant Admin/member contexts, and early rejection before knowledge loading.

## 3. Provider/model scope remains unresolved — do not infer Tenant scope

The reviewed gateway currently resolves `readAiGatewayBlock()` through `readCredentials()`. In a named Workspace context, workspace-scoped credentials are loaded from `.data/secrets-ws/<workspaceId>.json`.

That is not evidence of an authoritative Tenant-scoped provider catalog. No Tenant provider registry, safe read projection, or Tenant-owned secret lifecycle was added in this change.

Therefore:
- do not present legacy Workspace provider profiles as Tenant-scoped SaaS configuration;
- do not infer that a provider/model ID in `taskRules` is authorized merely because it exists in a Workspace secret file;
- do not expose provider configuration controls in a SaaS assistant editor until CORE supplies a Tenant-scoped source and lifecycle;
- do not return API keys/secrets in any future projection.

This is an explicit remaining CORE architecture dependency, not a UI workaround.

## 4. Verification

- CORE route tests now assert capability projection for owner/member and Tenant Admin, including that owner IDs are not serialized.
- CORE AI execution security tests cover unconditional CRM task denial.
- Full CI on the latest CORE SHA is queued; no PASS is claimed until the exact SHA's workflows complete.
- UI has not yet consumed the new capabilities in a SaaS assistant editor; no such editor should be implemented against legacy Workspace provider settings.

## 5. Boundaries

- No UI branch, Coordination, or `main` changes.
- No provider credentials, real Tenant mapping, live provider enablement, production/staging DDL, or rollout.
- Existing API fields remain additive/backwards-compatible.
