# SECURITY branch reconciliation — 2027-01-02

## Scope

Reviewed:
- `security/ASYNC-TENANT-ISOLATION-20270101` and PR #180 against current `main`.
- `security/SAAS-SECURITY-20261231` for documentation that might need preservation in the canonical `Coordination` branch.

This is a repository-state report, not a production security approval.

## 1. ASYNC-TENANT-ISOLATION — synchronized with main

- Current main at synchronization: `b979e324a439ae8aeee27d8f67dc30287f44e67c`.
- Original security branch HEAD: `9433c518eabaa02320040d1e871da036d360e9a7`.
- GitHub generated a clean merge commit with parents main + security HEAD: `7c65ea2bbf1602fd1f9ae231e8cc0fd612ba85d3`.
- Fast-forwarded the existing security branch ref to that merge commit using an expected-SHA guard; no force update.
- PR #180 remains OPEN and targets `main`; it is not merged.
- Post-sync comparison: branch ahead 258 / behind 0; 53 changed files.
- GitHub PR mergeability was `true` / `clean` at the post-sync check.

### Acceptance evidence

Before synchronization, the exact original PR head `9433c518eabaa02320040d1e871da036d360e9a7` had successful CI, CORE hosted E2E, PostgreSQL 16/17 Tenant acceptance, W-3.1, W-4, UI audit, security deployment preflight and staging bundle runs.

Synchronization changed the branch HEAD to `7c65ea2bbf1602fd1f9ae231e8cc0fd612ba85d3`. Fresh post-sync checks were started and must be treated as pending until they complete:
- CORE hosted E2E: run 53287841849 (PR) / 53287838346 (push).
- CI: run 53287841743.
- W-4 TC/TX PostgreSQL 16/17: run 53287841673.
- W-3.1 PostgreSQL integration: run 53287841849.
- UI audit: run 53287841665.
- SECURITY deployment preflight: run 53287841698 / 53287838311.
- SECURITY staging bundle: run 53287841659 / 53287838296.
- Transactional Core security drift-check: run 53287841715.
- UI W-4 static acceptance: run 53287841750.

**Disposition:** synchronized; PR remains unmerged pending fresh post-sync checks and review. Prior green runs on the pre-sync SHA do not substitute for the new acceptance run.

## 2. SAAS-SECURITY — documentation reconciliation

- Branch HEAD: `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab`.
- Compared its complete tracked `docs/**` tree against the existing `Coordination` branch.
- 846 documentation paths were present on the SAAS branch.
- All 846 paths already exist on `Coordination`; no missing document requires transfer.
- 842 files have identical blob contents.
- Four files differ. The `Coordination` versions are the canonical/newer records and were retained:
  - `docs/coordination/BRANCH_SYNC_MATRIX.md` — dated/stale branch snapshot; no newer facts to import.
  - `docs/coordination/LIVE_BRANCH_REGISTRY.md` — SAAS copy is historical and does not replace the live registry.
  - `docs/coordination/plans/S2-01B-TENANT-LIFECYCLE-CONSOLIDATED-EXECUTION-PLAN-20261231.md` — SAAS copy has an older implementation checkpoint; Coordination has the later three-commit progress checkpoint.
  - `docs/architecture/transactional-core-implementation-v1.0.1/OPEN_ARCHITECTURE_DECISIONS.md` — SAAS copy predates the Coordination OAD-05 owner-decision status update.

**Disposition:** no document copy was necessary or safe. The 315 documents absent from `main` are already preserved in `Coordination`; importing them again would create duplicates or reintroduce stale snapshots. No merge, branch creation, or deletion was performed for this branch.

## Final status

- ASYNC branch: fast-forward synchronized to current main ancestry; fresh post-sync CI is pending; PR #180 not merged.
- SAAS branch: documentation fully reconciled; zero missing files; four older variants intentionally not copied.
- No production deployment, database migration, customer-data access, or runtime activation was performed.


## Post-publication recheck — 2027-01-02 11:00 UTC

Fresh post-sync runs remain pinned to `7c65ea2bbf1602fd1f9ae231e8cc0fd612ba85d3`:
- W-3.1 Tenant control-plane PostgreSQL integration — SUCCESS, run 53287841849.
- W-4 TC/TX PostgreSQL acceptance (PG16/PG17) — SUCCESS, run 53287841673.
- Transactional Core security drift-check — SUCCESS, run 53287841715.
- SECURITY staging bundle and deployment preflight — SUCCESS, runs 53287841659 and 53287841698.
- UI audit (53287841665), UI W-4 static acceptance (53287841750), CI (53287841743) and CORE hosted E2E (53287841686) were still in progress/queued at this recheck. Do not mark the post-sync gate green until these finish.
- GitHub's PR test merge commit is `5b29faf3849dc11699493a104c0776d467b03053`, with parents current main `b979e324a439ae8aeee27d8f67dc30287f44e67c` and synchronized branch head `7c65ea2bbf1602fd1f9ae231e8cc0fd612ba85d3`.

## Independent audit reconciliation — 2027-01-02

An external audit report claimed that PR #180 changes only workflow/documentation files and contains no application code or tests. This claim is **incorrect**.

### Repository evidence

- PR #180 is still OPEN and UNMERGED; head remains `7c65ea2bbf1602fd1f9ae231e8cc0fd612ba85d3`.
- GitHub PR metadata reports 79 changed files, not a workflow/documentation-only change.
- The complete changed-file list includes application code, database migrations, and tests, including:
  - `web/lib/server/tenant-context.ts`
  - `web/lib/server/tenant-control-plane.ts`
  - `web/lib/server/workers/outbox-adapter.ts`
  - `web/lib/server/workers/outbox-worker.ts`
  - `web/tests/workspace-async-isolation.test.ts`
  - `web/e2e/tenant-http.check.mjs`
  - `infra/txcore/extensions/outbox_worker/migrations/OX-0001-service-actor-outbox-rls.sql` through `OX-0004-audited-dead-letter-replay.sql`
- The source at the exact PR head contains the membership generation check `tm.scope_generation_epoch = t.generation_epoch` in `web/lib/server/tenant-context.ts`.
- The worker async-isolation test exists in the PR's changed-file set and includes separate Workspace tick context, worker failure containment, and callback payload non-authority assertions.

Therefore, the external report's central statement that no code or tests are changed is contradicted by GitHub's PR file listing and exact-head file contents. Its proposed REQUEST_CHANGES text is not accepted as a valid code audit. This does **not** by itself establish that the implementation is secure; a substantive review of the actual diff and test quality remains necessary.

### Exact-head checks and review state

- GitHub Check Runs for exact HEAD: 42 total; all 42 are completed with conclusion `success`; no queued, in-progress, or failed check run was returned.
- GitHub Commit Status: `pending`, `total_count=0`, `statuses=[]`. This is an empty legacy Commit Status collection and is not evidence of queued Actions checks.
- GitHub PR Reviews API returned an empty list. No formal review is recorded.
- PR metadata: `mergeable=true`, state `open`, `merged=false`.

### Disposition

The CI-pending rationale in the earlier report is obsolete/incorrect. The lack of a formal review remains a review-process gap, but the correct next step is a real, evidence-based review of the 79-file diff, not to demand code changes on the false premise that the PR contains no code. Do not merge based solely on green CI. No merge or code modification was performed as part of this reconciliation.

## Follow-up security review and adversarial test — 2027-01-02 11:55 UTC

A second external review supplied a **READY TO MERGE / APPROVE** verdict for the previous head `7c65ea2bbf1602fd1f9ae231e8cc0fd612ba85d3`, and proposed an additional concurrent `AsyncLocalStorage` isolation test.

### Verified action

- Re-fetched PR #180 and the exact existing test file before editing.
- Applied the proposed adversarial test to the existing branch `security/ASYNC-TENANT-ISOLATION-20270101`; no branch or PR was created.
- Commit: `54d760488271a55e3afc5df4c1c4f13e084ac828`.
- Changed file: `web/tests/workspace-async-isolation.test.ts`.
- The new test runs two overlapping `runWithWorkspace` async callbacks for distinct Workspace IDs and asserts each continuation observes its own context and that the caller context is empty afterward.
- The patch is a Workspace/AsyncLocalStorage concurrency regression test. It does not independently prove database-level Tenant isolation; that claim must rest on the PostgreSQL/RLS integration tests and their exact-head CI evidence.

### Current gate state after the commit

- PR #180 head is now `54d760488271a55e3afc5df4c1c4f13e084ac828`; PR remains OPEN and UNMERGED.
- GitHub PR metadata currently reports `mergeable=false`. Although the compare endpoint reports the branch is not behind `main`, do not infer mergeability; recheck GitHub's merge state before any merge decision.
- No Actions workflow runs or legacy commit statuses were returned for the new commit at this recheck. The earlier 42 successful Check Runs belong to the previous SHA and must not be attributed to this commit.
- GitHub PR Reviews remains empty. The external report's APPROVE text has not been submitted as a GitHub review and is not an authenticated GitHub approval.

### Disposition

The proposed test enhancement has been committed, but its test execution and all required CI checks on the new exact head remain unverified. The PR is **not yet cleared for merge**. Recheck the new SHA's CI, confirm GitHub mergeability, obtain the required recorded security review, and resolve any base/merge-state issue before considering merge. No merge, production deployment, migration, customer-data admission, or worker activation was performed.

## Independent audit #2 — technical triage against current PR head — 2027-01-02

The second audit's report is tied to old PR head `7c65ea2bbf1602fd1f9ae231e8cc0fd612ba85d3`. The current branch has the additional concurrent Workspace test commit `54d760488271a55e3afc5df4c1c4f13e084ac828`. The following SQL findings were checked directly against the current branch file `infra/txcore/w4/TC-W4-004-w3-tc-workspace-identity-bridge.sql`.

### Confirmed blocker: source-generation mapping cannot be renewed (F-1)

- Lines 11–43 define `w3_tc_workspace_mappings`; line 31 has unconditional `UNIQUE (source_tenant_id, source_workspace_id)`.
- Lines 174–183 prohibit changing `source_generation_epoch` and permit only `pending_review→approved` or `approved→revoked`.
- Lines 218–221 make `fn_w3_tc_workspace_resolve` require exact equality between stored `source_generation_epoch` and the current source generation, plus `mapping_state='approved'`.
- Therefore, once the W-3 source generation changes, the existing mapping cannot resolve; it cannot be replaced for the same source pair because of the unconditional unique constraint, and the guard has no renewal/reapproval transition. This is a confirmed lifecycle/availability defect (not an authorization bypass).
- Required remediation: define an auditable successor/reapproval lifecycle that preserves history and one-to-one target mapping, increments `mapping_generation`, and safely binds the new source epoch; add a PG regression for approve@N → epoch bump → approved resolve@N+1 and rejection of stale @N.

### Confirmed cross-layer mismatch: Tenant Admin (F-2)

- `web/lib/server/tenant-context.ts` explicitly permits `tenant_admin` without a `workspace_members` row and synthesizes Workspace role `admin`.
- In TC-W4-004 lines 344–348, `fn_w3_tc_identity_resolve` unconditionally INNER JOINs an active `workspace_memberships` row for the mapped user and Workspace.
- For a W-3 Tenant Admin who has no TC Workspace membership, W-3 authorization succeeds but the W-3→TC identity resolver returns no row. This is a confirmed availability/functional mismatch for that authorization path. Do not solve it by blindly bypassing TC membership/RLS: the intended TC permission model and downstream command policies must be established first.
- Required remediation: explicitly decide and implement the Tenant Admin cross-layer authorization contract, then add a PostgreSQL end-to-end test for the no-workspace-membership admin path and verify least privilege on the target Workspace.

### Partially confirmed audit-path concern (F-3) — scope narrowed

- `w3_tc_identity_audit` is FORCE-RLS (lines 113–115), has no policy declared in this migration, and grants INSERT only to `aiws_rls_helper` (lines 116–117).
- `fn_guard_w3_tc_user_mapping` inserts into this relation on `approved→revoked` (lines 127–160), but is not declared `SECURITY DEFINER`; ownership by `aiws_rls_helper` does not itself make a trigger function execute with definer privileges.
- This makes user-mapping revocation dependent on the invoking role's effective INSERT/RLS rights on `w3_tc_identity_audit`. The audit's specific claim that this necessarily fails under `aiws_migrator` still requires checking the actual execution role and role attributes/grants in the base role migrations; it is not asserted here as runtime-reproduced.
- The workspace-mapping guard is a separate path: it writes to `app.audit_events` (lines 189–201), not `w3_tc_identity_audit`. The broad claim that both guards write to the same FORCE-RLS relation is inaccurate.
- Required remediation: inspect base role/policy grants and add a PG16/17 test that revokes a user mapping under the intended non-superuser operator role. If the role cannot insert under FORCE RLS, use a narrowly scoped SECURITY DEFINER audit append function owned by the helper, with fixed search_path and no general-purpose write capability.

### Evidence limits and decision

- The additional concurrent Workspace test is committed in PR branch commit `54d760488271a55e3afc5df4c1c4f13e084ac828`; its execution has not yet been evidenced on that SHA.
- This triage did not execute PostgreSQL tests and did not complete review of all integration tests, webhook handler, Python administration scripts, or deployment workflows. The external report itself explicitly says those areas were not fully reviewed.
- F-1 and F-2 are confirmed from the current source; F-3 is a credible RLS/trigger execution risk requiring role-level integration proof. PR #180 remains **NOT READY TO MERGE** pending remediation and exact-head PostgreSQL regression evidence. No merge or production action is authorized by this finding.

## Security / cross-branch documentation refresh — 2027-01-02 19:59 +07

Live PR check: [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180) remains OPEN, UNMERGED, and GitHub reports mergeable=true. Active head is `f8726fb56abd3e4b9f55116669ef14c81d1cc3be` (do not use earlier audit snapshots as current HEAD).

Exact-head Actions evidence for `f8726fb56abd3e4b9f55116669ef14c81d1cc3be`:
- W-4 TC/TX PostgreSQL acceptance (PG16/PG17): SUCCESS — [#53300574854](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53300574854).
- W-3.1 Tenant control-plane PostgreSQL integration: SUCCESS — [#53300574899](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53300574899).
- Transactional Core security drift-check: SUCCESS — [#53300574878](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53300574878).
- SECURITY staging bundle: SUCCESS — [#53300574891](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53300574891).
- SECURITY deployment preflight: SUCCESS — [#53300574912](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53300574912).
- CI [#53300574859](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53300574859): QUEUED; UI audit [#53300574862](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53300574862): IN PROGRESS; W-1 PG16/PG17 [#53300574951](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53300574951): IN PROGRESS; UI W-4 static [#53300574909](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53300574909): IN PROGRESS; CORE hosted E2E [#53300574860](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53300574860): IN PROGRESS.

Latest commit `f8726fb56abd3e4b9f55116669ef14c81d1cc3be` changes the W-4 identity-audit migration so migration-owner UPDATE/DELETE attempts are routed through immutable-row triggers; it does not grant INSERT policy. This is source-level evidence, not a substitute for review of the complete migration and role model.

F-1/F-2/F-3 remediation and PostgreSQL test coverage are described in the active SECURITY branch report. W-4 and W-3.1 exact-head suites now pass; the remaining exact-head workflows above are not yet complete. Therefore PR #180 remains **NOT READY TO MERGE** until all required checks finish, the latest migration change is reviewed, and formal security review is recorded. No merge, deployment, production migration, worker activation, or customer-data admission is authorized.


## Follow-up after branch-local documentation commits — 2027-01-02 20:02 +07

The active SECURITY branch received documentation-only commits to publish this cross-branch status. Current PR #180 head is now `0ed665c60023ff4534bd4c18221f2b7dcda9f2bb`; GitHub confirms PR OPEN / UNMERGED / mergeable=true. Commit `0ed665c...` changes only `docs/coordination/reports/SECURITY-BRANCH-RECONCILIATION-20270102.md`; no application, SQL, migration, test or workflow code changed in that documentation commit.

The preceding code-validation SHA is `f8726fb56abd3e4b9f55116669ef14c81d1cc3be`. W-4 PG16/PG17, W-3.1, drift-check, staging and deployment preflight succeeded on that code SHA. Those results are not exact-HEAD evidence for the later documentation-only commit.

New exact-HEAD runs for `0ed665c60023ff4534bd4c18221f2b7dcda9f2bb` are queued/pending at publication: CI #53301285741; CORE hosted E2E #53301285686; UI audit #53301285678; W-4 PG16/PG17 #53301285689; W-3.1 #53301285693; SECURITY staging #53301285687; deployment preflight #53301285706; W-1 PG16/PG17 #53301285722; security drift #53301285679; UI W-4 static #53301285654. No current-HEAD PASS is claimed. PR #180 remains **NOT READY TO MERGE** pending completion of required exact-HEAD checks and formal security review.


## Latest workflow poll — 2027-01-02 20:05 +07

PR #180 remains OPEN / UNMERGED / mergeable=true at exact HEAD `0ed665c60023ff4534bd4c18221f2b7dcda9f2bb`. Latest poll of workflows for this exact SHA:
- SUCCESS: W-4 TC/TX PostgreSQL acceptance PG16/PG17 #53301285689.
- SUCCESS: W-3.1 Tenant control-plane PostgreSQL integration #53301285693.
- SUCCESS: SECURITY staging bundle #53301285687.
- SUCCESS: SECURITY deployment preflight #53301285706.
- SUCCESS: Transactional Core security drift-check #53301285679.
- IN PROGRESS: W-1 Database Foundation PG16/PG17 #53301285722; UI W-4 static #53301285654; UI audit #53301285678.
- QUEUED: CI #53301285741; CORE hosted E2E #53301285686.

These are now exact-current-HEAD results. Do not mark the PR fully accepted: required CI and CORE hosted E2E are still queued, UI/W-1 jobs remain in progress, and formal security review is still required. Merge gate remains **NOT READY TO MERGE**.
