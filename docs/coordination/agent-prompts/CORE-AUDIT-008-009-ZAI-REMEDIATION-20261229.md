# External Z.ai task — CORE AUDIT-008/009 remediation implementation and independent re-audit

**Task ID:** CORE-AUDIT-008-009-ZAI-REMEDIATION-20261229  
**Role:** Independent Senior Application Security Auditor / Remediation Architect  
**Repository:** `avsuglobov/Var3-Qwen`  
**Scope:** CORE only — AUDIT-008 Tenant/Workspace isolation and AUDIT-009 API-key ownership/membership  
**Mode:** staged remediation. Start with read-only verification and prepare exact implementation diffs; after the owner's explicit approval of each exact diff and target, implement the approved fixes, tests and supporting scripts. Do not stop at recommendations once approval is received.

## 0. Mandatory Coordination start gate

Before any analysis, planning or repository inspection, read the current `Coordination` branch and complete its mandatory gate:

> До любого анализа, планирования, редактирования или запуска проверок прочитай `MASTER_DEVELOPMENT_ROADMAP.md` и выполни `docs/coordination/AGENT_MANDATORY_GATE.md` в ветке `Coordination` целиком. Не начинай задачу до фиксации стартовой сверки и проверки blocker/approval. Если документ недоступен или требование невыполнимо — остановись со статусом BLOCKED.

Read in full:
- `docs/coordination/MASTER_DEVELOPMENT_ROADMAP.md`
- `docs/coordination/AGENT_MANDATORY_GATE.md`
- `docs/coordination/PROJECT_NEXT_STEPS.md`
- `docs/coordination/BRANCH_SYNC_MATRIX.md`
- `docs/coordination/README.md`
- `docs/coordination/WORKSTREAMS.md`
- `docs/coordination/HANDOFF_REGISTER.md`
- `docs/coordination/DECISIONS.md`
- `docs/coordination/BLOCKERS.md`
- `docs/coordination/INTEGRATION_STATUS.md`
- `docs/coordination/INTEGRATION_CONTRACTS.md`
- `docs/coordination/BASELINE.md`
- `docs/coordination/MIGRATION_REGISTER.md`
- `docs/coordination/LIVE_BRANCH_REGISTRY.md`
- `docs/coordination/plans/CORE-AUDIT-008-009-REMEDIATION-PLAN-20261229.md`
- relevant CORE P0-TI-00 handoffs and the independent audit report supplied for this task.

Re-fetch live refs immediately before work. Historical starting points:
- CORE branch: `core/CORE-GHA-E2E-20261228`
- audited CORE HEAD: `b9bb3fc4bb4977f8d129eb7f128c6593da64ade8`
- historical/live main at plan publication: `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`
- Coordination before the plan publication: `d708337d98fad6e6ee1829e27c8bd9aa9319b89c`; plan commit: `aa5bc7bf35af444676e21fd3f4a4a4eaedebdbff`.

If CORE HEAD, main or Coordination differs, report the exact live values and assess the diff. Do not silently substitute a new target or transfer old CI PASS to a new SHA. If any required approval is missing, remain in read-only mode.

## 1. Owner authorization and staged implementation boundary

Historical decisions `CD-20261227-01` and `CD-20261227-03` restricted CORE to read-only analysis and a written disposable PostgreSQL fixture plan. This task requests a new implementation path, but those historical decisions are not silently treated as revoked. The owner must explicitly approve the exact implementation diff and the exact branch/base before the first product-code write. The approval must identify this task and the proposed scope. The prompt itself is not approval for a particular diff, branch creation, database operation, merge or deployment.

You MUST:
- perform the independent read-only audit of F-001–F-005 first;
- prepare implementation-ready unified diffs, exact file lists, test plans, risks and rollback for each ordered package;
- request written owner approval for each exact diff before applying it;
- after approval, implement the approved code, tests, scripts and CI changes in the approved remediation branch, commit them, and run only the approved non-destructive checks;
- continue through all approved packages rather than ending with a proposal-only report;
- request fresh approval if the diff, files, scope, branch or base SHA changes.

Until approval is received, do not apply code patches or create product commits. Do not create a branch or PR until the owner explicitly approves the exact branch name and base SHA. Do not modify the existing audited CORE branch or `main` directly.
- run tests, build, migrations, workflow dispatches or scripts;
- create/connect/query/drop databases or clusters;
- execute SQL/DDL, `TRUNCATE`, `DROP`, `DELETE`, fixture setup or cleanup;
- access production, staging, shared databases, customer/payment data or secrets;
- merge, rebase, cherry-pick, force-push, deploy or release;
- access or modify DESIGN PRs #167/#168 or their branches/files/workflows.

You may inspect source and workflow files read-only, reason about the design, and include **proposed** patch snippets/unified diffs in your report. Do not apply them or claim they were tested. If source inspection cannot establish a fact, mark it UNKNOWN / NOT VERIFIED.

## 2. Source materials and historical CI evidence

Use these as evidence pointers, then independently verify metadata and actual contents where read-only access permits:
- Exact compare: https://github.com/avsuglobov/Var3-Qwen/compare/3efbb84e6bdbc16fe462bb6733f855d74e3f23a3...b9bb3fc4bb4977f8d129eb7f128c6593da64ade8
- CORE hosted E2E run: https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051209
- Generic CI run: https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051235

The prior independent auditor reported:
- both runs are exact-head runs on `b9bb3fc...`; CORE hosted E2E 7/7 jobs SUCCESS and generic CI 4/4 SUCCESS;
- five CORE artifacts were present and read: AST evidence, PG16/PG17 Vitest JUnit and PG16/PG17 HTTP JSON;
- 1,539 Vitest tests per PG version and 72/72 HTTP assertions per PG version passed.

Treat those as reported historical evidence until you independently verify the run SHA, job results, artifact IDs, expiry, downloads and contents. CI success does not prove complete route/worker coverage or safe behavior under arbitrary environment variables.

## 3. Finding F-001 — HIGH: unsafe PostgreSQL Vitest harness

Reported file: `web/tests/postgres-tenancy.test.ts`.

The independent audit reports that the exact target still:
- chooses `TEST_DATABASE_URL ?? DATABASE_URL`;
- allows an ordinary `DATABASE_URL` fallback;
- uses `pgAlive()` as a TCP-connectivity check only;
- does not verify loopback host, port, database name, user, owner, privileges or disposable identity before destructive SQL;
- executes `TRUNCATE ... CASCADE`.

Independently inspect the exact source and all call sites. Confirm the ordering of environment selection, connection creation, `beforeAll`, all writes and destructive statements. Determine whether any other tests or scripts have the same unsafe fallback.

### Required output: remediation design (do not implement)

Compare at least these options:
1. strict explicit `TEST_DATABASE_URL` plus complete identity validation before any write;
2. per-run disposable database created from a separately isolated local PostgreSQL service/cluster (prefer `TEMPLATE template0` where supported), generated DB name/run ID/nonce and exact generated-name teardown;
3. a non-superuser test role with least privilege, with provisioning and teardown authority separated from the test role.

Recommend the safest design compatible with the repository's actual test setup. Do not assume that checking `GITHUB_ACTIONS`, a hostname string or TCP reachability proves the database is disposable. Do not rely on `DATABASE_URL` as fallback.

Specify:
- exact guard order (must precede connection/write/destructive SQL);
- DSN parsing and allowlist rules;
- server/database identity checks;
- owner/role/privilege model;
- run-specific DB naming and collision prevention;
- safe teardown and behavior on identity mismatch;
- how to prevent arbitrary external DSN access;
- how to keep local developer workflow explicit and safe;
- negative tests for missing DSN, DATABASE_URL-only, remote/production-like host, wrong port/database/user, shared DB, missing run marker, unexpected DSN options and generated-name mismatch.

Prefer eliminating broad `TRUNCATE ... CASCADE`. If destructive SQL remains in a uniquely provisioned DB, prove it cannot run until all identity gates pass. Provide proposed code snippets or a unified diff in the report only. Do not run negative tests or connect to any DB.

### Required reconciliation

Do not conflate:
- `web/tests/postgres-tenancy.test.ts` (reported unsafe Vitest suite), and
- `web/e2e/tenant-http.check.mjs` / `web/e2e/lib/tenant-http-db-safety.mjs` (reported safer HTTP harness using generated disposable DB).

The second harness does not establish safety of the first. Explicitly state which exact file/statement is safe or unsafe.

## 4. Finding F-002 — MEDIUM: membership revocation / TOCTOU

Trace the complete code path:
`resolveTenantRequestContext()` → `guardApi()` / `guardV1()` → awaited handler → nested services → protected Store/database mutation.

Determine:
- where active membership and `generation_epoch` are read;
- whether authorization and mutation share a transaction/connection;
- whether membership/tenant generation rows are locked or rechecked at the data-operation boundary;
- whether the complete async handler is scoped and awaited;
- which operations are sensitive writes versus reads.

Do not claim that a new request is denied after revocation proves that an already-authorized in-flight request cannot commit.

Present the revocation semantics explicitly:
- baseline possibility: requests whose authorization begins after revocation commit are denied, while already-authorized in-flight operations may finish;
- stronger possibility: revocation prevents an already-running protected write from committing after revocation wins.

Do not choose product semantics silently. Recommend the narrowest compatible technical approach (transaction/locking, conditional write with current membership/version predicate, or another proven mechanism) and identify where it must be applied. Explain ordering and deadlock risks.

Design deterministic barrier-based revoke-vs-write tests covering both transaction orderings, session and API-key paths, and PG16/PG17. Proposed tests only; do not run them.

## 5. Finding F-003 — MEDIUM: incomplete route/AST call graph

Independently verify and reconcile the reported metrics:
- 607 source files;
- 44,498 call edges;
- 220 unresolved call edges;
- 180 route roots;
- 53 Store-reaching routes;
- 103 route roots with unresolved reachable edges.

These numbers are historical report values, not targets to force. Re-run is NOT AUTHORIZED; perform read-only source/artifact inspection only. State whether the supplied AST artifact actually contains the claimed values and its exact SHA-256 if accessible.

Review `scripts/core-tenant-ast-audit.mjs` and `tenant-route-guard-inventory.test.ts`. Explain the difference between:
- detecting a guard/helper call in a route;
- resolving the complete route → helper/service → Store/driver/search/blob/secrets/export/backup path;
- manually reviewing the security semantics of that path.

Propose a TypeScript Program + TypeChecker manifest that covers all route roots, re-exports, aliases, dynamic imports, callbacks, timer/event sinks and indirect data access. Classify every unresolved edge; do not silently discard it. For each route root, record principal source, Tenant/Workspace derivation, boundary class, guard, full-handler scope, data sinks, unresolved edges, manual disposition and confidence.

Do not label all 103 roots vulnerable merely because their graph is incomplete. Do not claim full coverage unless every security-relevant unresolved edge is resolved or manually dispositioned and all roots have a documented result.

## 6. Finding F-004 — INFORMATIONAL: dynamic import remains

Inspect the reported dynamic import in `api-keys.ts` / `guardV1()`:
`await import("@/lib/server/tenant-context-store")`.

Confirm exact location and whether it is still present on the live audited SHA. Propose a static import only if it does not introduce a circular dependency or runtime regression. If static import is unsafe, explain the reason and propose a TypeChecker/analyzer treatment that preserves traceability. Do not call this an authorization bypass without evidence.

## 7. Finding F-005 — MEDIUM: workers / outbox / projections

Inventory all server-side:
- timers and pollers;
- schedulers and retries;
- detached promises and callbacks;
- event-bus consumers;
- outbox and projection handlers;
- search indexing/projection jobs;
- notification, report, backup and integration workers that can reach Tenant-owned data.

For each worker, trace:
1. how Tenant and Workspace are derived;
2. how event/resource ownership is verified against authoritative persisted state;
3. whether a fresh per-job async context is established;
4. whether the full awaited job is enclosed in that context;
5. how retry/replay preserves or re-resolves identity;
6. how missing, stale, revoked or mismatched context fails closed.

Treat Tenant ID and Workspace ID inside an event payload as untrusted until checked against authoritative ownership. Design adversarial tests for forged foreign Tenant ID, mismatched Workspace ID, stale/replayed event, missing identity, revoked membership, context loss on retry and concurrent A/B jobs. Include a direct hostile outbox-event test; generic outbox/projection CI PASS is not a substitute.

## 8. Required remediation order (four packages)

Work in this order. For each implementation package: inspect and design read-only, prepare the exact diff and test plan, request owner approval, then implement and test the approved diff. Do not proceed to a later package if an earlier package is blocked or its approval is pending.

Your report must organize work in this order:

1. **F-001 / P0:** PostgreSQL test harness safety. This is the HIGH blocker and must be fixed before any merge review. Provide exact proposed files, code-level changes, safety invariant and negative test matrix.
2. **F-002 / P1:** membership revocation and TOCTOU semantics; code-path analysis and deterministic concurrent test design.
3. **F-003 + F-004 + F-005 / P1:** complete route/AST coverage, dynamic import traceability, all worker/outbox consumers and hostile event coverage.
4. **Exact-head revalidation + independent re-audit:** after a separately authorized implementer applies approved changes, verify the new branch/base/HEAD, run IDs and artifact contents, then independently audit that exact final SHA. Do not transfer the old `b9bb3fc...` PASS to a new SHA.

For package 4, specify the complete evidence matrix and reviewer independence criteria. If implementation has not happened, mark re-audit PENDING / NOT RUN.

## 9. Final report format

1. **Preflight:** live Coordination/main/CORE SHA, PR status, scope, approvals, blockers, inspected documents.
2. **F-001:** exact source evidence, exploit preconditions, impact, proposed safe design, negative test matrix.
3. **F-002:** complete auth-to-write trace, revocation semantics, race window, proposed enforcement and tests.
4. **F-003:** route roots, graph metrics, unresolved-edge classification, manifest and manual-review coverage.
5. **F-004:** exact dynamic import status and recommendation.
6. **F-005:** worker/outbox inventory, per-job context and adversarial event coverage.
7. **Package 4:** exact-head CI/artifact/re-audit plan; actual status.
8. **Findings register:** ID, severity, file/function, evidence, impact, proposed fix, residual risk.
9. **Final recommendation:** BLOCKED / REQUEST CHANGES / APPROVE WITH CONDITIONS / APPROVE FOR MERGE REVIEW.
10. **Authorization statement:** confirm no files/branches/PRs/CI/DB were changed or executed.

Separate facts into CONFIRMED, REPORTED, PROPOSED, UNKNOWN, NOT RUN and BLOCKED. Cite exact file paths, line ranges, commit SHA and artifact hashes where available. Do not use vague “all secure” conclusions.

## 10. Implementation and final gate

The expected deliverable is not proposal-only. After the owner approves the exact diff and branch/base in writing, implement the approved remediation packages, add/update automated tests and CI checks as needed, commit to the dedicated remediation branch, and report exact SHAs. If approval is not provided, remain BLOCKED / PENDING OWNER APPROVAL and leave the proposed diffs unapplied.

F-001 remains HIGH / NO-GO until the fix and its negative tests pass on the new exact SHA. AUDIT-008/009 remain PARTIALLY VERIFIED, and real customer-data admission remains NO-GO until the independent re-audit and owner acceptance.

The implementer must not be the sole reviewer. After implementation, perform a separate independent read-only re-audit of the exact final remediation HEAD (by a reviewer who did not implement it), under a fresh Coordination preflight.


## 11. Mandatory owner confirmation before any implementation or destructive fixture

This rule is absolute and applies even if another section of this prompt, a previous chat message, a previous approval, a proposed diff or an earlier task appears to permit the action.

### 11.1 Code and repository changes

The owner has requested implementation rather than a proposal-only outcome, but this is not blanket approval for unknown diffs. Before changing **any** source code, tests, scripts, workflows, configuration, dependencies, migrations or other executable/product files:
1. Stop before the first write.
2. Send the owner a concise approval request in the active conversation.
3. Include the exact target branch and base/HEAD SHA, exact file list, proposed diff (or complete patch), purpose, risks, tests to be run, rollback plan and whether a PR/commit will be created.
4. Ask for explicit written approval for that exact change.
5. Wait. Do not interpret silence, “continue the audit”, approval of a plan, or approval of a different diff as consent.
6. If the owner changes the diff, files, branch or scope, request approval again.
7. After approval, change only the approved items. Any additional code change requires a new approval.

Until approval is received, you may inspect read-only and provide proposed snippets/diffs in the report, but must not apply them or create a code commit.

### 11.2 Destructive fixtures and database actions

Before **each** destructive fixture run or database operation (including DB provisioning/creation, SQL/DDL, migrations, TRUNCATE, DROP, DELETE, destructive seeding, cleanup or teardown):
1. Stop before connecting or executing.
2. Send a separate owner approval request specifying exact command(s), environment, host/port, database name/identity, role/privileges, data affected, expected destructive effects, run ID/nonce, isolation proof, backup/recovery and teardown/abort plan.
3. Include the exact approved code/diff SHA and independent safety review result.
4. Wait for explicit written approval that names the target and operations.
5. Re-validate target identity immediately before execution. If any value differs, abort and request approval again.
6. Approval for code changes does not authorize database execution; approval for one fixture run does not authorize another run or a different target.

No production, staging, shared or customer-data database may be used. If a safe disposable target cannot be proven, do not connect or execute.

### 11.3 Approval record

Record the owner's exact approval text/reference, timestamp, approved diff SHA, branch, commands and target in the Coordination handoff. Do not publish secrets or credentials. If approval is absent or ambiguous, mark BLOCKED / PENDING OWNER APPROVAL and stop.


## 13. Remediation branch, implementation sequence and PR boundary

### 13.1 Proposed code branch

Use one dedicated CORE remediation branch:

`core/CORE-AUDIT-008-009-REMEDIATION-20261229`

Do not commit product code to `Coordination`, `main`, or the existing audited branch `core/CORE-GHA-E2E-20261228`. Preserve the audited branch as the immutable comparison baseline.

The current live inventory at prompt revision showed:
- `main` = `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`;
- audited CORE branch = `b9bb3fc4bb4977f8d129eb7f128c6593da64ade8`;
- CORE branch is 6 commits ahead of main and 0 behind; it contains the exact code under audit.

The safest technical base for this remediation is the exact audited CORE HEAD `b9bb3fc4bb4977f8d129eb7f128c6593da64ade8`, so that the six audited commits are retained and fixes are applied to the code that produced the findings. However, the current Coordination gate / branch registry generally requires new task branches to start from live main and separately approved task refs. Therefore this base is an explicit exception request, NOT permission to create the branch. Before creating it, show the owner the exact live refs, compare result, proposed branch name and proposed base, and obtain explicit written approval for this branch/base exception. If the owner instead requires a main-based branch, stop and request a revised task because the six audited CORE commits would otherwise be absent; do not silently rebase, cherry-pick or recreate them.

### 13.2 One PR and no integration actions

After the owner approves branch/base and implementation diffs, create one draft PR from the dedicated remediation branch to `main` only if PR creation is included in the same approval. Keep it draft until exact-head CI and independent security re-audit are complete. Do not merge, retarget, rebase, force-push, deploy or release. A PR is not authorization to merge.

### 13.3 Implementation order

1. F-001: remove unsafe DSN fallback; fail closed before connecting; validate disposable identity; replace broad cleanup with run-scoped teardown; add negative safety tests.
2. F-002: settle and document revocation linearization semantics; implement the narrowest approved atomic enforcement; add deterministic race tests for sessions and API keys.
3. F-003/F-004/F-005: complete route/AST manifest and unresolved-edge dispositions; address dynamic import traceability; inventory workers/outbox/projections; add hostile cross-Tenant event tests.
4. Run approved non-destructive unit/static tests and exact-head CI. Any database-backed or destructive test remains separately gated under §11.2.
5. Publish implementation handoff, then obtain independent re-audit of the exact final HEAD.

### 13.4 Test and fixture distinction

Permission to edit fixture code or tests does NOT authorize database creation, database connection, SQL/DDL, migrations, TRUNCATE, DROP, DELETE, destructive seeding, cleanup or teardown. Keep all DB-backed tests NOT RUN until a separate per-run owner approval specifies the exact environment, host/port, database identity, role, commands, run nonce, isolation proof, recovery and teardown. Never use production, staging, shared or customer-data databases.


## 12. Repository-first report and evidence retention

The implementation report, final audit report and supporting evidence must be committed to the repository, not left only as chat attachments or local files.

**Use Coordination for audit records, not the CORE product branch.** Save:
- full audit report and findings register to `docs/coordination/handoffs/inbox/CORE-AUDIT-008-009-ZAI-REPORT-20261229.md`;
- screenshots, traces, sanitized logs, JSON/JUnit extracts and other supporting evidence to `docs/coordination/evidence/core/CORE-AUDIT-008-009-ZAI-20261229/`;
- include a manifest in the report with each artifact path, purpose, source SHA, run ID, browser/tool version, SHA-256 and whether it is original or sanitized.

Use unique names; do not overwrite existing evidence. Keep evidence reproducible and tied to the exact source SHA. Screenshots/logs must contain synthetic or redacted data only; never commit secrets, tokens, credentials, personal/customer/payment data or environment dumps.

For binary screenshots/traces, commit the actual binary files to the evidence directory (not merely Markdown links, screenshots pasted in chat, or temporary local paths). For text/JSON/JUnit evidence, commit the actual sanitized files where useful, not only summaries. If the environment cannot commit binary evidence directly, stop and report exactly which files could not be persisted; do not claim the evidence is saved and do not treat the handoff as complete.

After saving, re-fetch each file from live Coordination and verify its path, commit SHA, size and SHA-256 where available. Include GitHub links in the final response. A chat attachment may be supplementary but is never the system of record.

Do not save audit reports or screenshots in `core/CORE-GHA-E2E-20261228`; that branch is the audited product snapshot and is not authorized for audit-document commits. Coordination is the canonical location for reports and evidence.
