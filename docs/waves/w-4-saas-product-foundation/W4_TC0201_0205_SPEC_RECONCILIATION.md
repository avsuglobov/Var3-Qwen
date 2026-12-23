# W-4 TC-0201..TC-0205 — specification reconciliation

**Status:** BLOCKING CONTRACT DECISION — documentation only.
**Branch:** saas/w4-product-foundation
**No migration, schema change, route cutover, or owner approval is implied.**

## Sources compared
- Uploaded owner specification, sections 1–6.
- Existing branch contract: infra/txcore/tc0201_0205_mapping_contract.md.
- Existing validator: infra/txcore/tc0201_0205_validate.py.
- Existing read-only preflight: infra/txcore/tc0201_0205_preflight.sql.
- Existing W-3 → TC identity contract: docs/waves/w-4-saas-product-foundation/W3_TC_IDENTITY_BRIDGE_CONTRACT.md.

## Material incompatibility

| ID | Uploaded specification | Existing branch contract / preflight |
|---|---|---|
| TC-0201 | Tenant registry | Legacy Workspace → Tenant mapping |
| TC-0202 | Workspace registry | Global user identity map |
| TC-0203 | Sanitized users | Tenant + Workspace memberships |
| TC-0204 | Memberships and roles | Plan catalog and published versions |
| TC-0205 | Ambiguous context JSON | Initial free subscription seed |

These are different data contracts, not alternate labels. Replacing one with the other without a decision would invalidate validator assumptions, SQL preflight labels, test fixtures, and references to OAD-03 / commercial plan approval.

## Additional semantic differences
1. The uploaded document defines separate Tenant and Workspace records. The existing CSV contract maps legacy Workspaces to a reviewed Tenant group and does not define the uploaded TC-0201 Tenant registry schema.
2. The uploaded role matrix proposes org_owner, org_admin, org_member and sys_superadmin. The existing W-3 bridge contract says current W-3 Tenant roles are tenant_admin and member, and Workspace roles are admin, manager and viewer. It prohibits automatic role translation.
3. The uploaded user example includes identity_provider_ref and sanitized email. Existing bridge acceptance requires UUID-compatible identifiers and does not treat email or UUID equality as proof of identity.
4. Existing TC-0204/0205 are tied to OAD-03, published plan versions and one free subscription seed per Tenant. The uploaded document moves those subjects outside its five-file package.
5. The uploaded TC-0205 JSON is a conflict register; the existing TC-0205 is subscription seed.

## Safe interim decision
- Keep the existing validator, tests, mapping contract and SQL preflight unchanged.
- Treat uploaded CSV/JSON examples as proposed templates, not approved migration input.
- Do not renumber files, alter SQL object semantics, or generate conversion scripts.
- Do not infer role mappings from example rows.
- Keep real mappings, identity, role, plan and subscription decisions owner-gated.
- Keep shared-environment execution disabled.

## Decision required
- **Option A — Preserve current branch contract:** retain TC-0201..0205 as workspace map, user map, memberships, plan catalog and subscription seed; add separately named ambiguity register and separately versioned Tenant/Workspace inventory files.
- **Option B — Adopt uploaded numbering:** redesign package, validator, tests, SQL preflight and references as one coordinated contract version; move plan catalog and subscription seed into separately named, versioned artifacts.
- **Option C — Publish a new canonical version:** define new identifiers and filenames, retain compatibility aliases for the existing package, and specify transition/deprecation policy.

No option is selected here.

## Acceptance conditions
- Named Data/Product Owner selects A, B or C in a recorded decision.
- Decision identifies canonical schema version and exact CSV/JSON headers.
- Owner confirms role vocabulary and W-3 source-of-truth fields.
- OAD-03 plan/subscription decisions remain independently approved.
- Validator fixtures and tests change in the same contract update.
- Synthetic tests pass before real sanitized export is accepted.

## Non-actions
No production/staging data was accessed. No migration or DDL/DML was run. No owner approval, identity mapping, credential, or commercial value was fabricated.
