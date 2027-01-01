# CORE W-3 → TC identity crosswalk, Workspace principal provisioning and PG16/PG17 acceptance — 2027-01-01

## Status

**IDENTITY BRIDGE / PROVISIONING TOOLING IMPLEMENTED. PG16 + PG17 W-4 ACCEPTANCE PASS. LIVE PROVISIONING AND CONSUMER CUTOVER NOT YET AUTHORIZED/EXECUTED.**

CORE branch: `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`  
Exact source HEAD: `fd4e50c3c4cfff4848c1862f978bd811125dfdde`  
Exact-SHA W-4 workflow: [run 53157631242](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53157631242) — **SUCCESS**, PG16 and PG17.

This report supersedes the earlier W-3→TC implementation gate for the identity bridge and provisioning foundation. It does not claim that a real tenant crosswalk, principal, secret or route has been provisioned.

## Implemented

### 1. Explicit W-3 → TC identity crosswalk

Additive acceptance migration: `infra/txcore/w4/TC-W4-004-w3-tc-workspace-identity-bridge.sql`.

- `app.w3_tc_workspace_mappings`: exact source W-3 Tenant UUID + source Workspace TEXT ID + source generation epoch → target TC Tenant UUID + target Workspace UUID.
- `app.w3_tc_user_mappings`: source W-3 user ID TEXT → target active TC user UUID.
- Workspace source IDs are constrained to the same identifier format accepted by the W-3 worker resolver. Default/system Workspace IDs are rejected.
- W-3 Tenant ↔ TC Tenant mapping is one-to-one and checked both in the provisioning manifest and in a database trigger; advisory transaction locks serialize concurrent mapping creation.
- Source/target identity fields are immutable. Only pending → approved → revoked transitions are permitted. Deletion is rejected.
- Every approval and revocation requires evidence, approver and approval references. Workspace mapping events are written to tenant-scoped `app.audit_events`; global user identity events use the separate append-only `app.w3_tc_identity_audit` relation (no fabricated Tenant scope).
- `fn_w3_tc_identity_resolve` returns a TC actor/Tenant/Workspace only when both crosswalks are approved, the W-3 source generation matches, the TC user and both memberships are active, and the TC Tenant/Workspace controls are active.
- `fn_w3_tc_workspace_resolve` resolves the exact target TC Tenant/Workspace for a background worker from the approved Workspace crosswalk.

The authenticated request path still performs W-3 authorization first. It then resolves the TC identity using the explicit crosswalk; request-body IDs are not accepted as identity.

### 2. Workspace-scoped worker/webhook provisioning

`infra/txcore/w4/provision_w3_tc_workspace_principals.py` now:
- requires an approved manifest with explicit source/target identifiers and evidence references;
- reads W-3 through `W3_CONTROL_PLANE_DSN` in a read-only transaction and rechecks the exact active W-3 Tenant, Workspace, mapping state and source generation;
- rechecks active source W-3 Tenant membership for each user crosswalk;
- rechecks active TC target Tenant/Workspace and target user rows;
- verifies dedicated TAC key metadata already exists and is enabled;
- requires `TXCORE_WORKER_ADMIN_DSN` with `session_user = postgres`;
- supports `--check-only`; applies Workspace maps, User maps, principal grants and audit records transactionally;
- refuses conflicting existing records, default Workspaces, stale source generations, mismatched scopes and duplicate principals/keys.

The standalone `manage_worker_principal.py` CLI also requires explicit approval evidence when creating a principal.

### 3. Dedicated TAC identities and revocation

- Each worker/webhook principal remains bound to one exact TC Tenant and Workspace, with immutable principal UUID, type, TAC key ID, expiry, generation and status.
- Dedicated TAC key IDs use the canonical keyring format with reserved numeric ranges: 2000–2999 for worker, 3000–3999 for webhook, across dev/test/staging/production. Human actor authentication rejects both reserved service ranges. This preserves the canonical TAC key format; the v1 canonical signing contract is unchanged.
- The per-Workspace runtime descriptor is injected as `AIWS_WORKER_GRANTS_JSON`; it contains principal metadata only, never signing secrets. `trustedWorkerGrantForW3Workspace()` resolves target TC UUIDs from the approved DB crosswalk and validates the configured grant against the current W-3 generation.
- TAC signing material remains in the separately managed keyring.
- Revocation is terminal and retires the TAC key. Worker TX-1/TX-2 takes shared advisory transaction locks on the approved Workspace crosswalk and locks principal/key records. Mapping or principal revocation waits for in-flight work and blocks new assertions after commit.
- Worker/webhook audit actor type is derived from the DB grant, not caller input.
- Inbound worker RLS is limited to the approved operation/domain allowlist. Workers can add Outbox intents but cannot read, claim or deliver Outbox. Webhook principals cannot advance polling cursors.

### 4. Read and worker runtime bridge

- `TenantRequestContext` and worker Workspace context now carry the W-3 source generation epoch.
- `resolveTransactionContextFromRequest` resolves authenticated user identity through the TC crosswalk and sanitizes the pooled TC session after lookup.
- `trustedWorkerGrantForW3Workspace` supports per-Workspace grants and resolves target UUIDs from the TC DB, rather than copying target IDs into runtime configuration.
- The existing TC inbound read adapter can now receive an explicitly mapped W-3 user context. It remains a read-only TC path and does not read or write the legacy snapshot Store.

### 5. Acceptance coverage

W-4 workflow applies TC-W4-004 after TC-W4-003, compiles both provisioning utilities, runs offline manifest validation tests and typechecks the W-3→TC context/worker grant code.

Exact-SHA run [53157631242](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53157631242):
- PostgreSQL 16 job [164611024302](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53157631242/job/164611024302): **SUCCESS**.
- PostgreSQL 17 job [164611024414](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53157631242/job/164611024414): **SUCCESS**.

Both jobs passed:
- canonical TC package validation and Python manifest tests;
- TypeScript typecheck for the W-3→TC identity bridge and per-Workspace worker grant resolver;
- Tenant lifecycle integration;
- SaaS foundation, AI credit and commercial runtime acceptance;
- TC-0101..TC-0108 and TC-W4-001..TC-W4-004 migrations;
- TAC, TX-1/TX-2, RLS, inbound IMAP/Telegram atomic command, replay/conflict/cursor, TC read adapter, worker/webhook identity, mapping resolution and revocation tests;
- W-4.11..W-4.17 contract tests.

This is exact-SHA PG16/PG17 acceptance evidence for the implemented code. It is not a production deployment or real data provisioning result.

## Explicitly not executed

No approved W-3/TC mapping manifest or sanitized source/target identifier dataset was present in the repository/Project files. Therefore:

- No real `w3_tc_workspace_mappings` or `w3_tc_user_mappings` rows were created.
- No real worker/webhook principal or TAC key was provisioned.
- No `AIWS_WORKER_GRANTS_JSON` or keyring was installed in a deployment environment.
- IMAP polling and Telegram polling/webhook consumers remain on their existing legacy Store path. They have not been switched to the TC commands.
- Existing UI/API routes still read the legacy Store. The TC read adapter and mapped request context are prepared, but the corresponding route cutover has not been performed.
- No legacy Store dual-write was introduced.
- `AIWS_TXCORE_RUNTIME_ENABLED` remains disabled. No staging/production migration, external provider call, customer data or secret was touched.

The consumer/read cutover is intentionally held: the provisioning tool cannot invent source/target IDs, approval evidence, TC membership grants or signing keys. Switching pollers before those per-Workspace grants exist would fail closed; switching only part of the read surface would create an inconsistent UI/API contract.

## Required next input and safe sequence

1. Supply an owner-approved manifest (IDs and approval/evidence references only; no secrets or DSNs) matching the runbook contract. It must include W-3 Tenant/Workspace IDs and generation, TC target IDs, source User IDs → TC user UUIDs, and exact worker/webhook principal grants.
2. In the approved deployment environment, set read-only `W3_CONTROL_PLANE_DSN`, DBA-only `TXCORE_WORKER_ADMIN_DSN`, and the separately provisioned TAC keyring metadata/secrets; run the provisioner with `--check-only`, review, then apply.
3. Inject per-Workspace `AIWS_WORKER_GRANTS_JSON` descriptors through the deployment config/secret manager.
4. Switch IMAP and Telegram consumers to TC commands as one-way TC writes; move the corresponding UI/API reads to the TC adapter. Do not dual-write to the legacy Store. Complete route-specific attachment, media, AI and Outbox dependencies before enabling a route.
5. Run exact-SHA PG16/PG17 acceptance again after consumer/read wiring, including replay, crash, rollback, stale generation, mapping/principal revoke races and cross-Workspace denial.

**Readiness remains NO-GO for real-route activation and production use until the approved manifest is supplied, principals are provisioned, consumers/read routes are cut over, and post-cutover acceptance is green.**
