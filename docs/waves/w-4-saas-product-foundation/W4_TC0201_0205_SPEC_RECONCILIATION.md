# W-4 TC-0201..TC-0205 — specification reconciliation

**Decision:** Option C selected by explicit Product Owner instruction on 2026-12-23.
**Canonical contract:** `infra/txcore/contracts/tc0201_0205_v1/` — `aiws.tc-data-package@1.0.0`.
**Status:** canonical schema and offline validator implemented; real source mappings remain unapproved.

## Decision record

The Product Owner selected a new coordinated v1 package rather than preserving either incompatible numbering scheme. The v1 package is additive and versioned; the historical A-format contract remains preserved as legacy documentation and is not accepted by the v1 validator.

## Canonical TC package

| ID | v1 canonical dataset | Purpose |
|---|---|---|
| TC-0201 | `tc0201_tenants.v1.csv` | Tenant registry and Tenant generation fence |
| TC-0202 | `tc0202_workspaces.v1.csv` | Workspace registry, parent Tenant and Workspace generation fence |
| TC-0203 | `tc0203_users.v1.csv` | Global sanitized user identity inventory |
| TC-0204 | `tc0204_memberships.v1.csv` | Independent Platform/Tenant/Workspace memberships |
| TC-0205 | `tc0205_relationship_reviews.v1.json` | Ambiguous/conflicting relationship review register |

Package manifest: `package.v1.json`. Schemas: `schemas/*.json`. Header-only templates: `templates/`. Validator: `validate.py`.

## Required model

- Three-level hierarchy: `Platform → Tenant → Workspace`.
- Membership role is scoped and independent; no implicit inheritance or cross-scope role translation.
- Tenant and Workspace rows carry non-negative `generation_epoch`.
- Membership carries `scope_generation_epoch`, which must match the referenced scope's current epoch.
- Unresolved/ambiguous relationships remain `PENDING_REVIEW` and are excluded from effective counts.
- `default`, `default-workspace`, and aliases identified as system defaults cannot be approved.
- User identity is not inferred from email/login equality or UUID syntax alone.
- Credentials and secrets are excluded from sanitized exports.

## Preserving A-format commercial data

The previous A-format plan catalog and subscription seed are retained as separately versioned supplemental templates:
- `saas_plan_catalog.v1.csv`
- `saas_subscription_seed.v1.csv`

They remain subject to OAD-03 and explicit commercial approval. They are not silently dropped or auto-approved by the new TC package.

## Validation behavior

The v1 standard-library Python validator checks exact CSV headers, package manifest, UUIDs, status values, duplicate keys, parent Tenant references, role/scope compatibility, generation fencing, approval evidence, case-insensitive login collisions, and default-workspace prohibition. It validates TC-0205 JSON semantics and ensures pending records do not enter effective counts. It performs no network or database access and makes no approval decisions.

A structural PASS means only that the sanitized package is well-formed for owner review. It does not approve any real mapping or authorize migration.

## Compatibility and non-actions

- Existing `infra/txcore/tc0201_0205_mapping_contract.md` and root legacy validator are retained as historical A-format references; do not use them to validate v1 exports.
- No legacy-to-v1 conversion is automatic. Conversion requires a separately reviewed process.
- No real sanitized export, owner mapping, identity/role approval, migration, staging/production access, or route cutover was performed.
- TC-W4-001 and TM runtime activation remain separately gated.
