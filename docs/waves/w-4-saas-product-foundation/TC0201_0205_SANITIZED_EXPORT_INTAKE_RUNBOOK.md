# TC-0201–TC-0205 Sanitized Export Intake and Review Runbook

**Applies to:** canonical package `aiws.tc-data-package` v1.0.0  
**Canonical contract:** `infra/txcore/contracts/tc0201_0205_v1/`  
**Working branch:** `saas/w4-product-foundation`  
**Status:** procedure prepared; no real export has been received or validated.

## 1. Purpose and non-goals

This runbook governs receipt, quarantine, structural validation, owner review, and readiness reporting for a sanitized legacy-data export.

A successful validator run proves package structure and internal consistency only. It does **not** prove that a source identity is the correct person, that a Tenant/Workspace mapping is authorized, that a role assignment is legitimate, or that a package is approved for import.

This process does not perform database writes, migrations, credential transfer, user enrollment, runtime activation, API route cutover, deployment, or production/staging operations.

## 2. Required package

The sender must provide one immutable package directory or archive containing:

| File | Required | Notes |
|---|---:|---|
| `package.v1.json` | Yes | Manifest; contract ID/version, hierarchy, source metadata, generation epoch, declared files |
| `tc0201_tenants.v1.csv` | Yes | Tenant candidates |
| `tc0202_workspaces.v1.csv` | Yes | Workspace candidates with parent Tenant references |
| `tc0203_users.v1.csv` | Yes | Sanitized user inventory; no credentials |
| `tc0204_memberships.v1.csv` | Yes | Explicit scope-specific membership candidates |
| `tc0205_relationship_reviews.v1.json` | Yes | Ambiguity/conflict/review register |
| `saas_plan_catalog.v1.csv` | Optional pair | Commercial extension; must be supplied with subscription seed |
| `saas_subscription_seed.v1.csv` | Optional pair | Commercial extension; must be supplied with plan catalog |

Use the exact filenames, headers, encodings, and schemas in the canonical package. Do not rename columns or silently transform source values to make validation pass.

## 3. Sender-side sanitization and transfer

Before transfer, the Data Owner must ensure:

- All direct identifiers are replaced with stable, package-local opaque references where identity proof is not required in the export.
- No passwords, password hashes, salts, TOTP/recovery material, session cookies, API tokens, TAC keys, private keys, payment credentials, or secrets are present.
- Free-text fields are reviewed for embedded personal data and secrets; omit fields not required by the contract.
- Email/login values are omitted or irreversibly tokenized unless the approved data-minimization decision explicitly requires them. Equality of email/login is never an identity merge rule.
- The package contains only the agreed source population and a clear source snapshot/as-of timestamp.
- The manifest identifies the source system, export version, creation time with timezone, sanitization method/version, and source snapshot reference without exposing secrets.

Transfer the archive through an owner-approved secure channel. Do not paste customer rows into chat, create a public link, or commit a real export/archive into Git. Do not place the export in a pull request, issue, CI artifact, or repository fixture.

The receiving operator records the sender, receipt timestamp, transfer channel, archive filename, byte size, and SHA-256 digest in the restricted intake record. The digest is an integrity identifier, not proof of authenticity or approval.

## 4. Quarantine and initial inspection

On receipt:

1. Keep the original archive immutable and read-only; work on a separate restricted copy.
2. Verify the archive digest against the sender-provided digest if one was supplied. Record both values and any mismatch.
3. List archive entries before extraction. Reject path traversal, absolute paths, symlinks, executable content, nested archives, unexpected files, and duplicate filenames.
4. Extract into a dedicated access-controlled, non-public quarantine directory. Do not extract into the repository checkout.
5. Confirm that only the required package files and any declared optional commercial pair are present.
6. Scan for secrets and unexpected direct identifiers using approved local controls. Do not upload the package to public scanning services.
7. If a secret or unapproved personal data is found, stop processing, restrict access, notify the Data Owner through the approved channel, and request a newly sanitized package. Do not copy the offending value into logs or reports.

Any unexpected file, integrity mismatch, incomplete transfer, or sanitization concern places the package in **QUARANTINED** state. No validation or mapping approval follows until resolved.

## 5. Structural validation

Run the validator from the repository branch containing the accepted canonical contract:

```bash
python infra/txcore/contracts/tc0201_0205_v1/validate.py /absolute/path/to/quarantined-package
```

Run from a clean checkout of `saas/w4-product-foundation` at the reviewed commit. Record the branch, commit SHA, Python version, exact command, start/end timestamps, exit code, and complete validator output in the restricted intake record. Validator output must not contain raw personal data; if it does, treat it as a defect and do not distribute the log.

Expected handling:

- Exit code 0: **STRUCTURAL_VALIDATION_PASS** only.
- Non-zero exit: **STRUCTURAL_VALIDATION_FAIL**. Preserve the package unchanged, record sanitized error summaries, request a corrected package, and rerun from a fresh copy.
- Do not edit the received package in place, infer missing fields, generate approvals, normalize role names, invent epochs, or rewrite relationships to obtain a pass.

The validator's synthetic tests and CI acceptance do not substitute for running it against the received export.

## 6. Human review and quarantine rules

After structural pass, create a review queue grouped by Tenant, Workspace, user, membership, and relationship candidate. Each decision must cite source references and evidence without copying unnecessary PII.

Mandatory rules:

- `PENDING_REVIEW` is non-effective and excluded from approved datasets.
- `REJECTED` is retained for traceability and excluded from approved datasets.
- Only a named, authorized human owner may approve a mapping, with evidence reference, approver identity, approval reference, and review timestamp required by the contract.
- Never infer identity from email/login equality, display name, matching labels, or UUID syntax.
- Never inherit or translate roles across Platform, Tenant, and Workspace scopes. Unknown/legacy roles remain quarantined pending explicit owner mapping.
- Tenant and Workspace parent relationships must be explicitly supported by source evidence. A Workspace must not be reassigned to a Tenant by heuristic.
- All generation epochs must be confirmed by the relevant control-plane owner. Do not derive epochs from timestamps or reset them to make stale memberships pass.
- Ambiguous, conflicting, rejected, or unresolved TC-0205 relationships block approval of corresponding source mappings.
- `default`, `default-workspace`, and known system/default aliases must not be approved as customer Workspaces. Keep them pending or rejected.
- Commercial extension records require the separately defined OAD-03 owner approval. Do not create a subscription seed or select a free plan by assumption.

A reviewer may approve only the exact candidate and scope supported by the evidence. Approval of a Tenant does not approve its Workspaces or memberships.

## 7. Revalidation and approval snapshot

After owner review, the Data Owner supplies a new immutable package revision with only the explicitly approved fields/statuses and evidence references changed. Do not mutate the original received package.

Run the validator again against the revised package. The final package is eligible for readiness assessment only when:

- Structural validation passes.
- Every effective Tenant/Workspace/user/membership mapping has the required human approval evidence.
- No unresolved or rejected relationship blocks an effective mapping.
- Generation epochs and scope relationships are consistent.
- Default/system Workspaces remain excluded.
- Optional commercial files, if present, are complete and independently approved.
- The Data Owner and Platform Owner sign off on the exact package digest and revision.

Record the final package SHA-256, validator commit SHA, validation result, owner approvals, unresolved exceptions, and decision timestamp. Any package byte change invalidates the prior digest and requires revalidation.

## 8. Readiness report and gate outcomes

Produce a sanitized report with counts and opaque references only. Do not include raw user rows or secrets.

Use these outcomes:

| Outcome | Meaning | Next action |
|---|---|---|
| `QUARANTINED` | Transfer, integrity, archive, or sanitization issue | Stop; obtain corrected package |
| `STRUCTURAL_VALIDATION_FAIL` | Canonical schema or cross-file rules failed | Return sanitized error summary; request corrected revision |
| `OWNER_REVIEW_PENDING` | Structure passes; mappings/roles/epochs need decisions | Keep affected records non-effective |
| `OWNER_APPROVAL_COMPLETE` | Required decisions documented for exact digest | Prepare technical gate review |
| `READY_FOR_ROUTE_DESIGN_REVIEW` | Data package and owner decisions are complete | Review SaaS route integration design; no runtime enablement implied |

The report must separately list:
- approved Tenant candidates;
- approved Workspace candidates grouped under Tenant;
- approved users and each independent membership scope;
- pending/rejected records by reason code;
- unresolved TC-0205 relationships;
- default/system Workspace candidates excluded;
- generation-epoch exceptions;
- commercial extension/OAD-03 status;
- owner approvals still missing;
- validator command, version/commit, and result;
- package digest and revision.

## 9. Conditions before SaaS API integration

A data package reaching `READY_FOR_ROUTE_DESIGN_REVIEW` is a prerequisite, not authorization to switch routes.

Before any route is wired to Transaction Manager, separately review and approve:

1. W-3 to TC identity bridge and the exact approved UUID mappings; legacy non-UUID IDs remain fail-closed.
2. TC-W4-001 additive migration plan and its least-privilege/RLS implications. No staging/production DDL without separate authorization.
3. Dedicated TC runtime configuration, role grants, key management, and operational monitoring.
4. Per-route contract-first changes, authorization rules, idempotency behavior, audit/outbox behavior, and rollback plan.
5. Required automated tests and owner acceptance for each route.
6. A separate rollout authorization. This runbook grants none.

Critical OFQ-1 operations remain disabled and outside this process.

## 10. Intake record template

Create one restricted record per received package revision:

- Intake ID:
- Sender / Data Owner:
- Received at (UTC):
- Approved transfer channel:
- Archive name / byte size:
- Sender-provided SHA-256:
- Receiver-calculated SHA-256:
- Source system / snapshot reference:
- Sanitization method and version:
- Package revision:
- Contract ID/version:
- Repository branch / validator commit SHA:
- Python version and exact command:
- Validation exit code / result:
- Owner review reference:
- Platform Owner decision:
- Unresolved exceptions:
- Final package SHA-256:
- Final gate outcome:
- Decision owner / timestamp:

Store this record and the package only in the approved restricted location, not in Git.

---

**Current state:** procedure prepared. No sanitized export has been received, no real data has been inspected, and no owner mapping or approval has been inferred. All validation of real data remains pending receipt of the package.
