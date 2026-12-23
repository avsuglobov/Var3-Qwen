# W-3.1 acceptance gap review — 2026-12-23

## Scope and evidence baseline

- Repository: `avsuglobov/Var3-Qwen`
- PR: [#123](https://github.com/avsuglobov/Var3-Qwen/pull/123)
- Branch: `saas/w3-1-tenant-control-plane`
- Reviewed HEAD: `b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8`
- PR state at source review: open, Draft, not merged; GitHub then reported mergeable. After the audit artifacts were committed, latest PR HEAD is `7eb135eaa6af4c8f66ab5b2f3926ae56ad8234e3`; GitHub briefly returned `mergeable: false`, then the refreshed PR metadata returned `mergeable: true`. The branch comparison still reports `diverged`, 226 commits ahead and 37 behind. Review the 37-commit base divergence and verify the final merge base before acceptance; no rebase or merge was performed.
- No staging/production database, credentials, tenant enrollment, migration cutover, or deployment was accessed or performed.

This is a source-level and CI-evidence review, not an independent production security certification.

## Executive result

**Historical review conclusion (before merge):** W-3.1 was not ready for acceptance at the time of this review. Subsequent owner-approved PR merge and final CI evidence are recorded in the post-merge addendum below; this historical gap review remains a record of the source-review findings, not a current PR state.

## Block-by-block review

### 1. Cross-Tenant / cross-Workspace authorization

**Implementation evidence found**
- `guardApi()` in `web/lib/server/auth.ts` rejects missing Workspace context, resolves durable Tenant authorization from PostgreSQL, and denies missing/inactive/unapproved membership/mapping.
- `guardV1()` in `web/lib/server/api-keys.ts` requires an explicit non-default Workspace on the key and resolves the same durable Tenant context; no first-Workspace or global-role fallback.
- `publicRouteWorkspace()` is used by public resource handlers; the Tenant resolver requires approved Workspace mapping and active Tenant.
- `GET /api/workspaces` uses `listRuntimeTenantWorkspaces()`; `POST /api/workspaces` is deliberately denied with HTTP 409.
- `guardSystemApi()` uses the independent platform-operator grant check; global user administration uses `guardPlatformOperatorApi`.
- `resolveTenantRequestContext()` reads active Tenant, approved mapping, active Tenant membership, and Workspace membership for ordinary members. Tenant Admin scope is limited to Workspaces mapped to that Tenant.

**Remaining evidence gap**
- The existing resolver tests are primarily query-result mocks. The existing API-key and route tests do not constitute a complete live PG negative matrix across cookie, API-key, public-token, suspension, revocation, and operator/client boundaries.
- A route-by-route inventory is described in the PR body (120 API route handlers plus public pages), but the inventory is not itself proof that every path has an executable negative authorization test.

**Acceptance status: PARTIAL — implementation present; comprehensive negative acceptance matrix outstanding.**

### 2. Transactionality and audit

**Implementation evidence found**
- `web/lib/server/tenant-control-plane.ts` wraps Tenant creation, lifecycle changes, Workspace mapping registration/approval, and membership changes in the PostgreSQL transaction callback.
- Successful mutation audit rows are inserted through the same transaction client.
- Operator authority is checked inside the transaction using an active `saas_platform_operator_grants` row with `FOR SHARE`.
- Membership changes lock the Tenant row and protect the last active Tenant Admin.
- Unit tests cover denied operator, transaction grouping, audit statements, membership versioning, and last-admin protection.

**Remaining evidence gap**
- `web/tests/tenant-control-plane.test.ts` uses a mocked transaction function. It proves call grouping, not PostgreSQL rollback behavior.
- The separate PostgreSQL workflow currently runs `tests/postgres-tenancy.test.ts`; the workflow log reports 8 passing legacy Workspace persistence/isolation tests. It does not invoke `tenant-control-plane.test.ts` against PostgreSQL and does not test a real control-plane mutation followed by an injected audit failure/rollback.
- Therefore, the claim “Tenant mutation and audit rollback are proven live on PG16/PG17” is not supported by the observed run.

**Acceptance status: PARTIAL — service transaction design and mock tests present; live mutation+audit commit/rollback test missing.**

### 3. Workspace provisioning

- `POST /api/workspaces` returns HTTP 409 after the Tenant Admin guard.
- The handler documents that the old Workspace-only creation path could leave an unowned Workspace and is intentionally withheld.
- Owner decision for this acceptance pass: keep creation disabled until atomic provisioning exists.

**Acceptance status: ACCEPTABLE AS AN EXPLICIT PRODUCT LIMITATION for W-3.1**, provided the PR scope and release notes explicitly state that Workspace creation is unavailable. This is not a claim that provisioning is implemented.

### 4. API authorization inventory

**Implementation evidence found**
- Cookie-session, V1 API-key, public resource-token, Workspace discovery, and platform-operator paths have explicit Tenant-aware boundaries in the inspected source files.
- User administration returns an explicit public DTO and is protected by independent platform-operator authority.
- Public resource mappings fail closed for missing/default/pending/inactive/unavailable Tenant conditions.

**Remaining evidence gap**
- The route inventory needs an auditable, reproducible route-to-guard matrix and executable negative tests for every exceptional/direct-context path. The PR narrative says 120 route handlers were inventoried, but the final acceptance artifact should identify each route group, guard, data boundary, and test evidence.
- UI audit was skipped in the observed HEAD workflow set and remains outside this architecture/security acceptance scope.

**Acceptance status: PARTIAL — source review positive; final route matrix and negative-test evidence outstanding.**

### 5. OAD-01 owner mapping

- The arbitrary numeric heuristic for `default-workspace` has been removed.
- Counts and activity are inventory facts only, not ownership proof or automatic Tenant classification.
- The mapping service creates `pending_review` records; approval requires an explicit reference.
- No mapping is approved by this review. Owner approval is reserved to the project owner.

**Acceptance status: OWNER GATE OPEN.** Prepare the six analyzer CSV outputs and a review register for the owner. Do not execute `approveWorkspaceMapping()` or alter any mapping until the owner has explicitly approved the exact mapping artifact/version.

### 6. Final CI and release gate

Observed on exact HEAD `b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8`:
- Main CI run [51090405977](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51090405977): success. Job log reports 1,296/1,296 tests, typecheck, lint, colors, AI eval dry-run, production build, and security E2E R4/R4b/R5 successful.
- W-3.1-labelled PostgreSQL run [51090406149](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51090406149): PG16 and PG17 jobs success. However, the job log explicitly runs only `npx vitest run --no-file-parallelism tests/postgres-tenancy.test.ts` and reports 8/8 tests in that legacy suite. This must not be presented as live Tenant Control Plane acceptance.
- W-0.1 migration, W-2 provisioning, and OFQ-1 contract workflows returned success on this HEAD.
- UI audit run was skipped and is excluded from this W-3.1 architecture/security scope.

**Acceptance status: CI BASELINE GREEN, BUT FINAL W-3.1 ACCEPTANCE IS BLOCKED by the live Tenant mutation+audit test and negative authorization matrix.**

## Required next actions

1. Add a dedicated live PostgreSQL 16/17 test suite for Tenant control-plane operations using the actual transaction adapter. It must prove: successful Tenant+Admin+audit commit; injected failure after mutation but before audit causes full rollback; mapping registration+audit commit/rollback; membership mutation+audit commit/rollback; resolver behavior for pending/approved mappings, active/suspended/closed Tenant, active/suspended/revoked membership, and cross-Tenant Workspace.
2. Add executable negative route tests for cookie sessions, V1 API keys, public resource tokens, Workspace switching/discovery, and platform-operator/client boundaries. Include DB unavailable and default Workspace denial.
3. Produce a route-to-guard inventory artifact for the full API surface and public endpoints, including direct `sessionContextOf()` and `runWithWorkspace()` call sites.
4. Keep `POST /api/workspaces` returning 409 until atomic Tenant-scoped provisioning is implemented; record this as an accepted limitation rather than an unfinished security bypass.
5. Obtain an owner-authorized, sanitized legacy Workspace export matching the analyzer input contract. No such export is present in the reviewed branch, so real six-file CSV outputs cannot be generated without inventing data. Once supplied, run the read-only analyzer, commit its six CSV outputs and the owner review register, and keep every row pending until the owner approves the exact artifact/version. Do not approve or apply any mapping in this work.
6. Re-run all required workflows on the resulting exact PR HEAD and update this report with run IDs and test counts.

## Release / safety constraints

- PR #123 has since been merged by the repository owner; this historical review does not authorize or describe any production/staging rollout.
- No production/staging DDL, credentials, enrollment, migration, deployment, or cutover.
- Do not seed platform-operator grants.
- Critical OFQ-1 execution remains disabled.
- No OAD-01 mapping is approved by this report.


## 2026-12-23 revalidation and expanded live acceptance

The earlier wording above that described the live Tenant mutation+audit test as missing is superseded by this revalidation.

- Reviewed exact PR HEAD: `8218ab4fb8480dae1073f376b23c34fd99a76835`.
- Current workflow run [51181744110](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51181744110) completed successfully on both PostgreSQL 16 and PostgreSQL 17.
- The workflow executes `tests/postgres-tenancy.test.ts`; the exact file at this HEAD contains 8 tests, including live PostgreSQL checks for additive Tenant schema/no auto-assignment, transaction COMMIT/ROLLBACK, Tenant resolver and Workspace discovery lifecycle/membership, and Tenant lifecycle/mapping/membership service operations with same-transaction success audit.
- This is real PostgreSQL service coverage. The earlier conclusion that no live Tenant Control Plane service test was being executed was incorrect for this HEAD and must not be repeated.
- The existing rollback test injects an application exception inside a generic transaction; it did not yet prove rollback when the actual control-plane audit INSERT fails. The suite also lacked a combined live database negative matrix exercising the cookie guard, API-key guard, cross-Tenant membership boundaries, pending/closed Tenant state, and independent platform-operator grant.

This commit adds two further live PostgreSQL tests:
1. An ephemeral test-only PostgreSQL trigger injects failure on `tenant.created` audit insertion; assertions require the Tenant row, initial Tenant Admin membership, and success-audit row all to remain absent after the service transaction rejects. The trigger/function and test operator grant are removed in `finally`.
2. Two isolated Tenant fixtures exercise same-Tenant allow and cross-Tenant deny through the real PostgreSQL resolver, the cookie-session guard, and the API-key guard; they also test default Workspace denial, suspended membership, pending mapping, closed Tenant, and the independent platform-operator grant boundary. All fixtures are cleaned up.

The workflow now uses Vitest's verbose reporter so the test names and counts are visible in Actions logs. This workflow uses ephemeral PostgreSQL service containers only; no staging or production system is addressed. Owner OAD-01 mapping approval remains separate and unchanged.


## Final execution evidence — code/test HEAD `fd791fc11449e6991c8b5cc73398d50b87a907c4`

All evidence below is for the exact application/test HEAD before this documentation-only evidence commit.

| Workflow | Run | Result |
|---|---:|---|
| W-3.1 live Tenant PostgreSQL, PG16 + PG17 | [51184104486](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51184104486) | **Success** — 10/10 tests on each PostgreSQL version |
| W-3.1 PR integration workflow | [51184113089](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51184113089) | **Success** |
| Main CI | [51184113438](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51184113438) | **Success** — typecheck, lint, all Vitest suites, colors, AI eval dry-run, production build, security E2E R4/R4b/R5 |
| W-0.1 migrations, PG16 + PG17 | [51184113031](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51184113031) | **Success** |
| W-2.1.1a provisioning adapter matrix | [51184112952](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51184112952) | **Success** |
| W-2.1.1b provisioning tool matrix | [51184112985](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51184112985) | **Success** |

The 10 live PostgreSQL tests include the existing W-3.1 schema, transaction, resolver, and service/audit coverage plus the newly added actual audit-INSERT failure rollback and live cross-Tenant cookie/API-key/public-route denial tests. The injected audit exception appears in PostgreSQL server logs by design; the test asserts that the Tenant row, initial Admin membership, and success-audit row all rolled back.

### Correction trail

An intermediate test commit `cce4a0adefe79194e299256cecb9edf5595b5b36` briefly placed the public-route fixture declaration in the wrong test scope; its PG16/PG17 run failed with `ReferenceError`. This was corrected in `fd791fc11449e6991c8b5cc73398d50b87a907c4`; the final PG16/PG17 run above passed 10/10 on both versions. The failed intermediate run is superseded and is not the final acceptance evidence.

UI audit was skipped by its separate workflow and remains outside this W-3.1 architecture/security acceptance scope. No staging/production systems, credentials, migrations, deployment, or Tenant mappings were touched. PR #123 remains Draft and unmerged; the branch still diverges from main (230 ahead / 37 behind), so merge-base review remains a separate release decision.

## 2026-12-23 technical acceptance block — route matrix, negative HTTP tests, audit rollback

The earlier acceptance review is extended by the technical changes in this block. CI status is pending until workflows complete on the resulting exact branch HEAD.

### 1. Route-to-guard inventory

- Added `docs/audits/w3-1-acceptance/W3_1_ROUTE_TO_GUARD_MATRIX_2026-12-23.md`.
- The inventory enumerates all **120** `web/app/api/**/route.ts` handlers found in the branch tree and records methods, guard/resolver, data boundary, and suite-level test evidence.
- Added `web/tests/tenant-route-guard-inventory.test.ts`: the test scans the API route tree, requires every route to have an explicit recognized boundary or narrow documented exception, and pins the booking POST mapping requirement, legacy Avito shutdown, and Workspace-creation 409 limitation.
- The matrix explicitly distinguishes shared-guard coverage from bespoke per-handler HTTP tests; it does not overstate that every handler has an individual integration test.

### 2. Live negative authorization tests

The PostgreSQL integration suite is extended to exercise actual route handlers as well as the durable resolver:

- `GET /api/workspaces` returns only the authenticated caller's approved Tenant Workspace.
- `POST /api/workspaces/switch` denies a cross-Tenant Workspace and proves the session's active Workspace is unchanged.
- `GET /api/v1/leads` denies a valid API key explicitly bound to another Tenant's Workspace.
- The Messenger public webhook handler rejects a pending mapping before channel lookup.
- The public booking POST rejects a pending mapping and the shared `default` path; the test asserts no calendar event or CRM lead is created.
- A previously issued cookie loses Tenant access immediately after its membership is revoked; its separate platform-operator grant remains a distinct authority.

### 3. Transaction + audit rollback matrix

A live PostgreSQL test now injects failures at the audit INSERT for each existing mutation family and verifies that the preceding mutation is rolled back:

- Tenant lifecycle status change;
- Workspace mapping registration;
- Workspace mapping approval;
- Tenant membership revocation/version change.

The existing `tenant.created` audit-insert failure test remains and verifies rollback of Tenant + initial Admin + audit. Success-path service integration continues to verify lifecycle, mapping, membership and audit rows commit together.

### 4. Corrected public booking boundary

Source review found that `POST /api/book/[slug]` had a legacy compatibility path that could enter the shared `default` context and did not require the durable approved Workspace→Tenant mapping, unlike GET. The handler now rejects missing/default slugs, resolves the Workspace through `resolveMappedTenantWorkspace()`, and only then enters that Workspace context. A unit regression and live PostgreSQL route regression cover the behavior.

### Scope and remaining limits

- Workspace creation remains intentionally unavailable with HTTP 409 until atomic Tenant-scoped provisioning exists.
- OAD-01 mapping approval remains exclusively an owner decision; no mapping was approved or applied.
- The route matrix is a complete static inventory of 120 handlers, but not a bespoke HTTP test for every handler. Shared guard tests plus route-specific tests provide the current executable evidence; broader per-handler HTTP coverage remains a follow-up hardening opportunity.
- No staging/production systems, credentials, DDL, migrations, enrollment, deployment or cutover were touched.
- Critical OFQ-1 execution remains disabled.
- PR #123 remains Draft and must not be merged or marked Ready by this change.



## 2026-12-23 final remediation block — owner-safe mapping and route-boundary checks

### Owner-safe mapping analyzer

- Analyzer version advanced to 1.1.0.
- Removed connected-component / transitive grouping from the analyzer. Two or more independent signals are now recorded as evidence only and produce `MULTI_SIGNAL_OWNER_REVIEW`; they never produce `GROUP_PROPOSED`.
- Shared payer, contract, legal-entity identifiers, membership overlap, and corporate domain remain redacted evidence. They do not create a Tenant mapping or merge Workspace records.
- Any evidence-backed relationship is pending explicit owner review of legal/business entity, data ownership, and access-control responsibility. The separately versioned owner-approved mapping remains the only input to any future migration.
- Default Workspace remains `PENDING_REVIEW`; inventory counts, payment history, user counts, and activity are descriptive only.
- Added regression coverage for multi-signal evidence, including same payer + Tax ID + shared admins/domain, proving that no automatic group is proposed.

### Route-boundary verification

- Extended the route inventory test from file-level classification to inspect every exported HTTP method independently.
- Every exported API method must contain a recognized Tenant/session/operator/public-resource boundary call in its own handler AST, or be listed in a narrow, documented public/disabled exception set.
- Kept the explicit 120-route inventory and the existing booking, disabled legacy Avito, and Workspace provisioning assertions.
- This is static source-boundary verification, not a substitute for one live HTTP integration test per route. Existing live PG route tests remain the runtime evidence for representative high-risk boundaries.

### Main-branch divergence review

- Compared feature HEAD `3ddd2bef91b5c4ec9d553f616d64bc72e342c293` with main HEAD `049fe77970e54268988739ac44a5d658874b2b6e`.
- The 37 commits present on main and absent from the feature branch touch only `docs/owner/**` (14 files); no application source, tests, migrations, workflows, or runtime configuration are changed by those commits.
- These owner-document updates can be integrated without changing W-3.1 runtime behavior. The final merge commit will preserve both parents and include the latest owner docs.
- The 233 feature-only commits include W-3.1 implementation and earlier project history. No rebase or force-push is required.

### Remaining owner / operational gates

- No sanitized legacy Workspace export was available; six real analyzer CSVs cannot be generated without the authorized source export.
- No Tenant mapping has been approved or applied. No staging/production systems, credentials, DDL, migration, deployment, or cutover were touched.
- `POST /api/workspaces` remains HTTP 409 until atomic Tenant-scoped provisioning is implemented.
- Critical OFQ-1 execution remains disabled.
- UI audit remains skipped and is not represented as a successful check.
- PR #123 remains Draft and unmerged. Full CI is pending for the remediation HEAD; this section must be updated with exact run IDs and results after Actions complete.


### CI correction note — first remediation attempt

The first remediation CI run on `ff6a67c32f6a813a426c1972a80b82049876a52b` found two defects in the new checks:
- The analyzer's grouping removal left a stale reference to the removed `find()` helper. This was caught by all analyzer regression tests before any analyzer output could be accepted.
- The route AST check did not follow local helper functions, so the session-guarded `user-prefs` route appeared unguarded because its handlers delegate to `prefContext()`, which calls `guardSessionApi()`.

Both are corrected in the follow-up commit: analyzer now creates independent per-Workspace review rows without any union/find logic; route verification follows local helper calls to their authorization boundary. The failing CI run is superseded; full CI must pass on the corrected exact HEAD.


## Final remediation verification — exact HEAD `872f5e88d40fa5c55de349b41c61d1f5dbfb0b70`

All required checks completed successfully on this exact code/test HEAD:

| Check | Run | Result |
|---|---:|---|
| Main CI | [51190767876](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51190767876) | **Success** — typecheck, lint, 104 test files / 1,306 tests, color checks, AI eval dry-run, production build |
| Security E2E R4/R4b/R5 | [51190767876](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51190767876) | **Success** — all three suites; fail-closed TAC keyring startup and ephemeral keyring cleanup passed |
| W-3.1 live PostgreSQL, PR event | [51190767886](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51190767886) | **Success** — 11/11 PG16 and 11/11 PG17 |
| W-3.1 live PostgreSQL, push event | [51190755669](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51190755669) | **Success** — 11/11 PG16 and 11/11 PG17 |
| W-0.1 migrations PG16/PG17 | [51190767991](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51190767991) | **Success** |
| W-2.1.1a provisioning adapter matrix | [51190767989](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51190767989) | **Success** |
| W-2.1.1b provisioning tool matrix | [51190768006](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51190768006) | **Success** |
| W-2.1.1d/e TAC-09 | [51190767790](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51190767790) | **Success** |
| OFQ-1 Phase 0 / recovery / cursor contracts | [51190768104](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51190768104), [51190767883](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51190767883), [51190767964](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51190767964), [51190767910](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51190767910), [51190767884](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51190767884), [51190767916](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51190767916) | **All success** |

UI audit [51190767877](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51190767877) was **skipped** by workflow conditions and is not counted as passed.

### Correction trail

The initial remediation HEAD `ff6a67c32f6a813a426c1972a80b82049876a52b` failed Vitest because the grouping rewrite retained a stale `find()` reference and the new route AST test did not follow the local `prefContext()` helper. Both issues were corrected in `872f5e88d40fa5c55de349b41c61d1f5dbfb0b70`. The corrected HEAD passed all 104 files / 1,306 tests and every required workflow listed above. The failed intermediate run is superseded.

### Final status and remaining owner gates

- Current branch comparison against main: **235 ahead / 0 behind**; merge base is current main `049fe77970e54268988739ac44a5d658874b2b6e`.
- PR #123 remains open, Draft, unmerged. This audit does not authorize Ready or merge.
- The 120-route inventory now has a per-exported-method AST boundary check that follows local helper functions. It is still static source verification, not one bespoke HTTP integration test per route; live PG tests cover representative high-risk boundaries.
- No sanitized legacy Workspace export was available; six real analyzer CSVs cannot be produced without the authorized export.
- Analyzer v1.1.0 emits no automatic group proposals; evidence-backed relationships remain pending owner review. No Tenant mapping has been approved or applied.
- `POST /api/workspaces` remains HTTP 409 until atomic Tenant-scoped provisioning is implemented.
- No staging/production systems, credentials, DDL, migration, enrollment, deployment, or cutover were touched.
- Critical OFQ-1 execution remains disabled.

## Post-merge reconciliation — 2026-12-23

PR #123 was subsequently merged into main:
- Merge commit: `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`.
- Final PR HEAD: `7c539d87ad69a2cc865088ad16c9697868563e87`.
- Main CI: 104 test files / 1,306 tests passed; typecheck, lint, colors, AI eval dry-run and production build passed.
- W-3.1 PostgreSQL suite: 11/11 on PG16 and 11/11 on PG17.
- Required workflows passed; UI audit was skipped and is not counted as passed.

Merge acceptance applies to the W-3.1 implementation and the recorded CI scope. It does not close the gaps below:
- no owner-approved legacy Workspace→Tenant mapping was supplied or applied;
- no production/staging DDL, migration, enrollment, deployment or cutover occurred;
- Workspace creation remains fail-closed with HTTP 409 until atomic Tenant-scoped provisioning is accepted in W-4;
- no production-readiness or full operational acceptance is claimed.

The branch name in the historical metadata is the source branch, not an active branch. Current W-4 work is tracked in PR #127 and remains Draft.
