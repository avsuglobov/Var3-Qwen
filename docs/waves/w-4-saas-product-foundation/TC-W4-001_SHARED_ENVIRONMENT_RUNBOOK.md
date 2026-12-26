# TC-W4-001 — shared-environment change runbook

**Execution status: DISABLED / NOT AUTHORIZED.**
Planning and review artifact only; not an executable approval, change ticket or deployment instruction.

## Scope and invariants
TC-W4-001 is an additive extension to immutable TC-0101..TC-0108. It adds scoped read and row-lock policies for Tenant/Workspace fence rows while preserving denial of actual application-role UPDATE through WITH CHECK (false).

- Do not edit TC-0108 to absorb this extension.
- Do not weaken FORCE RLS, role restrictions, fence checks or UPDATE denial.
- Do not apply to a shared database without separate approval.
- Disposable CI PostgreSQL 16/17 is not evidence of shared-environment approval.

## Authorization gates — all required
1. Explicit owner approval of canonical TC schema/package version.
2. Signed migration/change ticket naming exact environment and database.
3. Independent review of exact SQL blob SHA and its diff against approved artifact.
4. Confirmed PostgreSQL version and schema baseline.
5. Confirmed role matrix: migration executor distinct from runtime app_login; runtime role is non-superuser, non-BYPASSRLS, and not a migration owner/member.
6. Independent backup operator and restore evidence.
7. Approved maintenance window, monitoring owner, rollback authority and incident contact.
8. Separate explicit authorization to execute in that named environment.

Missing any gate means STOP. Approval for one environment does not authorize another.

## Preflight — read-only
- Verify database identity, server version, recovery state, schema object inventory, policy inventory, RLS enabled/forced state and runtime role attributes.
- Verify expected baseline migration/reference checksums.
- Confirm TC-W4-001 is not already applied, or review exact installed policy definitions.
- Confirm no unexpected policies broaden aiws_app access.
- Capture pre-change generation values and policy definitions.
- Use a read-only transaction and read-only principal. No DDL/DML in preflight.

The current tc0201_0205_preflight.sql is a package inventory, not a complete TC-W4-001 migration preflight.

## Backup and recovery readiness
- Take a consistent, encrypted, access-controlled backup using the organization's approved procedure.
- Record database identity, backup ID, timestamps, LSN or equivalent consistency marker, operator and restore-test evidence.
- Export current relevant policy definitions and generation values.
- Verify restore path before proceeding.
- Keep backup artifacts and credentials outside Git.

A backup without restore testing is not a verified rollback point.

## Apply — disabled pending separate approval
Only after every gate is satisfied may the authorized DBA/change operator apply the exact reviewed SQL artifact in the approved window using the approved migration mechanism. Record artifact SHA, operator, ticket, environment, database identity, timestamps and result.

This document intentionally does not provide a copy/paste staging/production command. Current authorization does not include shared-environment DDL.

## Verification
Using the actual runtime principal and controlled test fixtures, verify:
- authorized Tenant fence rows visible;
- authorized Workspace fence rows visible only for current Tenant and Workspace;
- SELECT FOR SHARE succeeds for authorized rows;
- actual UPDATE attempts against both control tables are denied (SQLSTATE 42501);
- cross-Tenant and cross-Workspace attempts reveal no protected rows and cannot mutate them;
- FORCE RLS and expected policy definitions remain intact;
- no unrelated schema or policy drift occurred.

CI evidence is supplementary, not a substitute for shared-environment verification.

## Rollback / recovery
- If apply fails before commit, roll back and verify pre-change policy state.
- If change commits but verification fails, stop dependent traffic and invoke approved recovery.
- Prefer restoring exact pre-change policy definitions through the controlled migration system. Do not blindly drop policies or disable RLS.
- If associated operations changed data or generation state, use the approved recovery plan; advance generation only through authorized control-plane procedure.
- Verify recovery with the same positive and negative tests; retain incident/audit evidence.

Do not assume snapshot restore is safe after unrelated writes. The DBA/change authority must choose recovery based on actual write history.

## Current state
TC-W4-001 is exercised only in disposable PG16/PG17 CI databases. No staging/production database was contacted or changed. No shared-environment credentials or migration execution authorization are present. Status remains NOT_AUTHORIZED.
