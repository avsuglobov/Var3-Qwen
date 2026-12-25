# W-4 — Greenfield baseline receipt and Tenant lifecycle revalidation

**Recorded:** 2026-12-25  
**Repository:** `avsuglobov/Var3-Qwen`  
**Branch:** `saas/w4-product-foundation`  
**PR:** [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127) — Draft, open, unmerged  
**Reviewed code HEAD:** `dd6f1ca6dcdafc0b17201ec6e0e2b444cc001f0b`

## 1. Greenfield package receipt

Received archive: `tc0201_0205_v1_greenfield.zip`

SHA-256 (independently recalculated from the received archive):

```text
f7ee6b82d7cd2582c5119a73be1c4695a453aa96a1f33860a100f2ee1848226e
```

The recalculated digest matches the digest supplied with the handover. ZIP CRC validation passed. The archive contains 9 entries; no symbolic links, absolute paths, or parent-directory traversal paths were found.

The canonical manifest identifies `aiws.tc-data-package@1.0.0`, mode `GREENFIELD_BOOTSTRAP`, and the PLATFORM → TENANT → WORKSPACE hierarchy. The four TC-0201..TC-0204 CSV files contain their canonical headers and zero data rows; TC-0205 is an empty JSON array. The package therefore supplies an empty Greenfield baseline, not historical Tenant/Workspace/User/Membership mappings and not an import batch.

The package policy remains proposed and approval-gated. It does not authorize staging/production migrations, credentials, TAC provisioning, deployment, enrollment/cutover, live payments, or critical OFQ-1 execution. OAD-03 commercial catalog approval remains separate.

### Date provenance clarification

The two dates refer to different events and are not a package inconsistency:

- `2026-12-23T00:00:00Z` in `package.v1.json` is the canonical `greenfield/` template generation timestamp in the repository at commit `dd6f1ca6`.
- `2026-12-25` is the actual archive assembly, SHA-256 calculation, and transfer date.

The manifest timestamp is preserved; it is not rewritten to the transfer date.

### Validation boundary

Independent archive integrity, digest, path-safety, manifest, file-set, CSV-header, and empty-data checks passed. The Data Owner's handover reports that `validate_greenfield.py` returned PASS. This review did not execute that validator against the received ZIP; the validator is maintained in the repository and is exercised by CI against the canonical repository fixture.

**Disposition:** accept the received archive as a structurally valid, empty Greenfield baseline for W-4 planning and documentation. This is not approval to import records, provision production tenants, or activate commercial services. No identity/authority attestation is inferred from the archive itself.

## 2. Tenant registration and first Workspace flow — code review

The following implementation is present at the reviewed HEAD:

1. `POST /api/tenants/register` requires a verified existing account session. Its strict request schema accepts only `name`; actor identity is derived from the server session.
2. `registerGreenfieldTenant` requires the PostgreSQL transactional store, serializes first registration per account with a transaction advisory lock, rejects an existing active Tenant Admin registration, and atomically inserts:
   - a server-generated Tenant in `pending` state at generation epoch 1;
   - the initial active Tenant-scope `tenant_admin` membership at the same epoch;
   - the mandatory `tenant.registration.pending` audit event.
3. Registration does not create a Workspace, default mapping, Platform role, plan subscription, payment method, or AI quota.
4. `POST /api/platform/tenants/{tenantId}/activate` requires a separately active Platform Operator grant. The activation service rechecks the grant inside the transaction, locks the pending Tenant and membership rows, requires an active Tenant Admin, increments the Tenant generation epoch, synchronizes membership scope epochs/versions, and writes the mandatory activation audit event atomically.
5. `POST /api/workspaces` accepts only a Workspace name. Tenant scope is obtained from the authenticated Tenant context, not from request data. The provisioning service rechecks active Tenant Admin membership and active Tenant state under row lock, then atomically creates the Workspace, initial Workspace Admin membership, approved Tenant mapping, and audit event.

### Acceptance evidence at the reviewed HEAD

GitHub Actions run [#51712530048 — W-4 TC/TX PostgreSQL acceptance](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51712530048) is attached to PR #127 and has head SHA `dd6f1ca6dcdafc0b17201ec6e0e2b444cc001f0b`. Both PostgreSQL 16 and PostgreSQL 17 jobs completed successfully. In both jobs, the step **Execute Greenfield Tenant lifecycle integration against disposable PostgreSQL** completed successfully.

The integration test covers:
- atomic registration and initial Tenant Admin membership;
- concurrent activation attempts, with exactly one successful transition;
- generation epoch and membership epoch/version synchronization;
- first Workspace provisioning, approved Tenant mapping, Workspace Admin membership, and lifecycle audit events;
- denial of activation without an independent Platform Operator grant, leaving the Tenant pending.

These are disposable CI database tests with synthetic identities and a synthetic operator grant. They do not represent production authorization, deployment, or a real customer enrollment. The CI run also reports the complete W-4 TC/TX matrix successful on PG16 and PG17.

## 3. Review notes and remaining gates

- The flow is implemented and its PostgreSQL lifecycle integration is green on the current reviewed HEAD. It is not merely a design proposal.
- The legacy `workspaces.plan = 'free'` column is populated when a Workspace is created. This legacy field must not be interpreted as publication of a SaaS plan, creation of a subscription, or approval of commercial OAD-03 values. The SaaS entitlement path must continue to rely on the versioned plan/subscription records and fail closed when they are absent.
- Greenfield registration starts from an already authenticated account; account creation/credential bootstrap is a separate authentication flow.
- Production Platform Operator grant issuance, shared-environment schema/runtime provisioning, TC/TAC/TM operational gates, commercial plan decisions, and deployment/canary approvals remain separate owner-controlled blockers.
- No production/staging database, DDL, credentials, migration, deployment, live payment, enrollment, cutover, or OFQ-1 critical operation was performed by this review.

## 4. Decision

**Greenfield baseline: ACCEPTED as an empty structural baseline.**  
**Tenant registration → platform approval → first Workspace: IMPLEMENTED; PostgreSQL 16/17 CI acceptance PASS at HEAD `dd6f1ca6`.**  
**Production readiness / rollout authorization: NOT GRANTED.**

This record supplements, and does not replace, `W4_8_GREENFIELD_TENANT_LIFECYCLE_ACCEPTANCE.md`.
