# S2-01B Tenant Lifecycle — writer audit and negative-test checkpoint

- **Direction / task:** CORE — audit remaining Tenant/Workspace lifecycle writers; race, access-revocation, stale-generation and repeated-delivery negative tests.
- **Date:** 2027-01-01 (UTC).
- **Status:** **IN PROGRESS**. Two implementation commits are published; required CI and CORE hosted E2E runs for the latest SHA have been created but are still queued/pending. No PASS is claimed for this checkpoint.
- **Working branch:** `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`.
- **Initial HEAD:** `d1b5494288316984f7d6d18140706dfc745fd80b`.
- **Intermediate HEAD:** `f0a64dfd1819017831b868cf4988efbaeedb50d8`.
- **Current HEAD:** `b4565cf9c6890584d999884f6b700c1d8f50a1ee`.

## Completed implementation

1. **Workspace provisioning fence:** `provisionTenantWorkspace` now requires the active Tenant Admin membership generation to equal the Tenant generation.
2. **First-Workspace replay fence:** `provisionFirstTenantWorkspace` only returns an existing Workspace when its Tenant is active and the approved mapping generation is current; it locks the Tenant row during replay resolution.
3. **Activation invalidation:** `activatePendingTenant` now moves stale approved mappings to `pending_review` and clears old approval metadata in the same transaction that advances the Tenant generation and membership generations.
4. **Membership replay:** `setTenantMembership` treats an identical already-persisted role/status at the current generation as a no-op, avoiding duplicate version increments and duplicate audit records on repeated delivery.
5. **Discovery consistency:** `listRuntimeTenantWorkspaces` and the lifecycle projection's approved-workspace count now exclude stale mapping generations.
6. **Negative tests:** extended PostgreSQL lifecycle integration to race duplicate registration, preserve existing concurrent activation and first-Workspace provisioning checks, revoke a regular Tenant member and verify next-request denial, replay the same revoke without a second version/audit mutation, and verify an approved-but-stale mapping is neither usable nor discoverable. Added unit assertions for activation invalidation and membership replay.

## Writer inventory and findings

### Tenant/control-plane writers

- `web/lib/server/tenant-registration.ts` — `registerGreenfieldTenant`: PostgreSQL transaction, per-account advisory transaction lock, existing-registration replay check, Tenant + initial Admin membership + audit.
- `web/lib/server/tenant-activation.ts` — `activatePendingTenant`: independent Platform Operator grant, Tenant `FOR UPDATE`, membership row locks, active-admin precondition, generation advance, membership refresh, stale mapping invalidation, audit.
- `web/lib/server/tenant-control-plane.ts` — `createTenantWithAdmin`, `changeTenantStatus`, `registerWorkspaceMapping`, `approveWorkspaceMapping`, `setTenantMembership`, `provisionTenantWorkspace`. These use transactional control-plane operations; provisioning and membership replay enforce current generation.
- `web/lib/server/tenant-first-workspace.ts` — session actor is resolved against an active current-generation Tenant Admin; first Workspace, Workspace Admin membership, approved mapping and audit are committed in one transaction.
- HTTP entry points: `/api/tenants/register`, `/api/platform/tenants/[tenantId]/activate`, `/api/tenants/first-workspace`, and `/api/workspaces` delegate to these services. `/api/workspaces/switch` resolves durable Tenant access before changing session state.

### Legacy Workspace path

- `web/lib/server/workspaces/index.ts` still exposes `createWorkspace`, `addMember`, and `ensureUserWorkspace`. `/api/auth/bootstrap` invokes `ensureUserWorkspace`, which can create a legacy Workspace and `workspace_members` row without a Tenant mapping. This is a legacy compatibility path, not a Tenant authorization grant; Tenant request resolution rejects an unmapped Workspace. Keep it explicitly segregated and do not treat `workspace_members` alone as Tenant authority.
- The scheduler's initial `activeWorkspaceIds` enumeration can include an approved mapping with an old epoch, but `runTickAcrossWorkspaces` re-resolves the Tenant/mapping fence immediately before each task. This is redundant enumeration, not evidence that a stale task is admitted.
- No production/live writer topology, deployed worker set, external manual writer inventory, or physical W-3/TC database topology was established by this repository-only audit.

## Changed files and commits

- [f0a64df](https://github.com/avsuglobov/Var3-Qwen/commit/f0a64dfd1819017831b868cf4988efbaeedb50d8)
  - `web/lib/server/tenant-first-workspace.ts`
  - `web/lib/server/tenant-control-plane.ts`
  - `web/tests/tenant-first-workspace.test.ts`
  - `web/tests/tenant-control-plane.test.ts`
- [b4565cf](https://github.com/avsuglobov/Var3-Qwen/commit/b4565cf9c6890584d999884f6b700c1d8f50a1ee)
  - `web/lib/server/tenant-activation.ts`
  - `web/lib/server/tenant-control-plane.ts`
  - `web/lib/server/tenant-context-store.ts`
  - `web/tests/tenant-activation.test.ts`
  - `web/tests/tenant-control-plane.test.ts`
  - `web/tests/tenant-lifecycle-postgres.integration.test.ts`

## Tests and Actions evidence

- **Latest exact SHA:** `b4565cf9c6890584d999884f6b700c1d8f50a1ee`.
- [CI run 53090997195](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090997195) — created for the exact latest SHA; **QUEUED** at report time, all 16 jobs queued.
- [CORE hosted E2E run 53090997201](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090997201) — created for the exact latest SHA; **PENDING** at report time; jobs had not yet been published by the Actions API.
- Earlier SHA `f0a64dfd1819017831b868cf4988efbaeedb50d8` had partial workflow progress: the `tenant-lifecycle` CI job and some PostgreSQL 16/17 Tenant acceptance jobs completed successfully, but the workflows were not complete. This is not substituted for evidence on `b4565cf`.
- Exact local shell commands were not run in this session; test execution is delegated to the repository's hosted CI/CORE workflows. No unverified command output is claimed.

## Open findings and criticality

- **HIGH / OPEN — R1 zero-window revoke/admission:** the W-3 request resolver performs an authoritative database read on each request, but the read is not held in a transaction through the protected command/side effect. An already-started request can race with a revoke acknowledgement. No zero-window guarantee is claimed.
- **HIGH / OPEN — TC deny fence and topology:** no proven shared physical transaction domain or synchronous TC deny-fence path is established. Separate DSNs/pools do not prove physical separation or co-location. R1 requires topology evidence and a tested synchronous fence/saga.
- **MEDIUM / OPEN — legacy bootstrap Workspace writer:** `ensureUserWorkspace` can create an unmapped compatibility Workspace. It does not by itself grant Tenant access, but its continued use and intended boundary need owner confirmation and dedicated negative coverage.
- **MEDIUM / OPEN — generic event identity/deduplication:** state-based membership replay and advisory-locked registration cover the tested operations; there is still no demonstrated event-ID ledger/deduplication contract for every lifecycle outbox consumer, CDC replay, failover epoch or external writer.
- **OPEN — AUDIT-008/009 and R2–R4:** not closed by this checkpoint.
- **Owner/security/infra evidence:** D1–D10 remain pending; W-3/TC physical topology, deployed worker topology, external writer inventory and production grants/RLS remain unverified.

## Safety and next actions

- Customer-data admission remains **NO-GO**.
- No `main` change, merge, PR, new branch, production/staging/shared database DDL, deployment, customer-data access, payment action or secret access was performed.
- Next: allow both workflows to complete on exact SHA `b4565cf`; fix any failures and rerun. Then add/execute an in-flight request-vs-revoke race test and prove the TC deny-fence behavior after topology is established. Continue the legacy bootstrap call-path review and general outbox/CDC event identity audit. Publish a new dated report and update the status register after the evidence changes.
