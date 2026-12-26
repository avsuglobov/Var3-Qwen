# TC-0201–TC-0205 Canonical Data Package v1

**Contract ID:** `aiws.tc-data-package`
**Version:** `1.0.0`
**Status:** canonical input contract; owner approval is still required for effective records.
**Encoding:** UTF-8; CSV uses comma delimiter, double-quote escaping, one header row, LF line endings. JSON is UTF-8. IDs are opaque strings; UUID target IDs must be canonical UUIDs where TC schema requires UUID.

## 1. Hierarchy and authorization model

`Platform → Tenant → Workspace` is a containment hierarchy, not a role-inheritance hierarchy.

- Platform is the control-plane scope. Platform roles grant platform capabilities only.
- Tenant owns tenant-level data, plan/subscription association, Tenant generation fence, and Tenant memberships.
- Workspace belongs to exactly one Tenant and has its own generation fence and Workspace memberships.
- A user may have independent memberships in multiple Tenants and Workspaces.
- Platform, Tenant, and Workspace roles are independent. No role is inferred, copied, elevated, or inherited across scopes.
- A Workspace membership never creates a Tenant membership. A Tenant membership never creates Workspace membership or access to Workspace data.
- Platform access is not inferred from a Tenant or Workspace role.

## 2. Package files

| ID | Canonical filename | Purpose |
|---|---|---|
| TC-0201 | `tc0201_tenants.v1.csv` | Tenant registry and Tenant generation fence |
| TC-0202 | `tc0202_workspaces.v1.csv` | Workspace registry, parent Tenant, Workspace generation fence |
| TC-0203 | `tc0203_users.v1.csv` | Global user identity inventory; no credentials |
| TC-0204 | `tc0204_memberships.v1.csv` | Independent Platform/Tenant/Workspace membership grants |
| TC-0205 | `tc0205_relationship_reviews.v1.json` | Ambiguous, conflicting, rejected and approved relationship review register |

JSON Schema files in this directory define the exact JSON shapes. CSV headers are defined in `schemas/csv_headers.v1.json`. Example headers-only templates are in `templates/`.

## 3. Shared review state

Mapping rows use `review_status`:
- `PENDING_REVIEW`: candidate only; excluded from effective/approved datasets.
- `APPROVED`: may be considered effective only when all required owner and evidence fields are present and all cross-file constraints pass.
- `REJECTED`: retained for traceability; excluded from effective datasets.

Missing status is invalid. No automatic transition to APPROVED is permitted.

`default`, `default-workspace`, and aliases explicitly identified as default/system placeholders are never auto-approved. Such records must remain `PENDING_REVIEW` or `REJECTED`; an explicit human review does not permit a default workspace to become an ordinary customer workspace.

## 4. Generation fencing

- The package manifest carries a non-negative integer `platform_generation_epoch`. Every Tenant row carries a non-negative integer `generation_epoch`.
- Every Workspace row carries a non-negative integer `generation_epoch`.
- Membership rows carry the `scope_generation_epoch` observed when the grant is approved.
- A membership is valid only when its scope epoch exactly matches the current Tenant or Workspace epoch.
- Platform memberships use the `platform_generation_epoch` in the package manifest; it is controlled by the platform control plane and is never inferred from Tenant/Workspace epochs.
- Epochs are monotonic fencing values, not timestamps. Never derive them from source modification dates or reset them to make stale grants valid.

## 5. Membership role namespaces

`scope_type` is one of `PLATFORM`, `TENANT`, `WORKSPACE`.
`role_code` is interpreted only within that scope:
- PLATFORM: `platform_admin`, `platform_auditor`, `platform_support`
- TENANT: `tenant_owner`, `tenant_admin`, `tenant_member`, `tenant_billing`
- WORKSPACE: `workspace_admin`, `workspace_manager`, `workspace_member`, `workspace_viewer`

These are canonical v1 vocabulary candidates. The Data/Product Owner must approve actual assignments. Unknown or legacy roles are quarantined; no heuristic translation from `org_owner`, `org_admin`, `manager`, `viewer`, or role names in source systems.

## 6. Identity and privacy

- `source_*_ref` values are opaque references to sanitized source records, not credentials.
- `target_*_id` values must identify the approved TC target row. UUID syntax alone is not identity proof.
- Email/login equality is not proof of identity and must not merge users.
- Users may have multiple independent memberships; do not deduplicate across tenants by email.
- Never include passwords, password hashes, salts, TOTP seeds, recovery codes, session cookies, API tokens, TAC keys, private keys, or payment credentials.
- PII minimization and the approved export procedure remain mandatory. Do not commit real customer exports to Git.

## 7. TC-0205 relationship review register

Each JSON item records a relationship candidate with a stable review ID, relationship type, source references, candidate target references, reason codes, review status, evidence, and optional human approval. Ambiguous or conflicting candidates must be `PENDING_REVIEW`. The validator never chooses a candidate or promotes status.

## 8. Supplemental commercial datasets

The old TC-0204 plan catalog and TC-0205 subscription seed are not discarded. They move to separately versioned supplemental files:
- `saas_plan_catalog.v1.csv`
- `saas_subscription_seed.v1.csv`

They remain governed by OAD-03 and existing published-plan/owner-approval rules. They are not part of the TC-0201..0205 identity/mapping numbering and are not auto-approved by this package. When included, both filenames must be declared together in the manifest under `supplemental_files`; the validator rejects partial or undeclared commercial extensions.

## 9. Validator behavior

The offline validator:
- validates exact filenames, headers, JSON schema, types, enum values, UUIDs and non-negative epochs;
- checks Tenant/Workspace parent relationships and cross-scope membership references;
- rejects duplicate identities and duplicate scope grants;
- requires explicit approval evidence for APPROVED rows;
- keeps PENDING_REVIEW/REJECTED rows out of effective counts;
- rejects any attempt to approve a default Workspace;
- validates membership generation epochs against the referenced scope;
- performs no database writes, network access, identity resolution, or approval decisions.

A successful structural validation means the export is structurally admissible for owner review. It does not mean that mappings are approved, that credentials are provisioned, or that migration is authorized.

## 10. Compatibility and migration

The previous package remains archived at `infra/txcore/tc0201_0205_mapping_contract.md` and is superseded for new exports by this v1 contract. Do not feed old A-format files to the v1 validator. Use a separately reviewed conversion process if old files must be transformed. TC schema migrations and shared-environment execution are outside this data contract and require separate authorization.


## 11. Preparing a sanitized export for review

Place the five core files and `package.v1.json` in one export directory. If the OAD-03 commercial extension is included, also include both supplemental CSV files and declare both names under `supplemental_files` in the manifest.

Run the offline validator from the repository root:

```bash
python infra/txcore/contracts/tc0201_0205_v1/validate.py /path/to/sanitized-export
```

A `PASS` is structural validation only. Preserve the source export outside Git, share it only through the approved secure channel, and submit the validator report plus TC-0205 review register to the authorized Data/Product Owner. Do not place real sanitized customer data in this repository.

## 12. Greenfield bootstrap (no legacy customer database)

A new installation with no legacy customer database must not fabricate a sanitized
export or synthetic customer records. Use the separate empty package at
`greenfield/` and validate it with:

```bash
python infra/txcore/contracts/tc0201_0205_v1/validate_greenfield.py infra/txcore/contracts/tc0201_0205_v1/greenfield
```

This package carries `package_mode=GREENFIELD_BOOTSTRAP`, exact canonical CSV
headers with zero data rows, and an empty TC-0205 array. The dedicated validator
accepts only that explicit mode and rejects any data rows. The legacy-import
validator retains its requirement for source rows and is not weakened.

The accompanying `bootstrap-policy.v1.json` is a proposed policy, not an active
commercial configuration. Free plan publication and subscription activation remain
blocked pending OAD-03 owner approval. No Tenant, User, membership, Workspace,
credentials, or subscription is seeded by this package. The first real Tenant and
Tenant Admin must be created only through an approved authenticated registration
flow; the first Workspace must use atomic Tenant Admin provisioning.
