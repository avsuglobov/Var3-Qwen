# CORE — F-001 PostgreSQL Safe Harness: resolve architecture gap and deliver complete proposed diff

**Task ID:** CORE-F001-PG-SAFE-HARNESS-PROPOSED-DIFF-20261229-V3  
**Date:** 2026-12-29  
**Repository:** `avsuglobov/Var3-Qwen`  
**Target branch:** `core/CORE-AUDIT-008-009-REMEDIATION-20261229`  
**Mode:** STRICT READ-ONLY ANALYSIS → COMPLETE TEXTUAL UNIFIED DIFF  
**Finding:** F-001 / HIGH

## 1. Objective

Continue directly from V2 and the CORE V2 report. The V2 report correctly confirmed F-001 and identified the key design issue (migration/bootstrap DDL privileges versus routine test privileges), but stopped before producing the required diff. This V3 task is to resolve that design issue from source evidence and produce the complete proposed diff.

**The deliverable is the complete unified diff, not another architecture-only report.** Do not stop merely because PG16/PG17 runtime validation cannot be performed under this read-only authorization. State runtime assumptions and residual risks precisely, and provide a verification plan marked NOT EXECUTED.

Do not wait for AUDIT-008/009. Do not start another independent audit. Do not ask the owner to answer coordination questions already settled in the live registry/matrix.

## 2. Live baseline and start gate

Re-run the mandatory Coordination start gate against the current live `Coordination` branch. Read the required gate/roadmap/coordination docs and verify current refs before analysis. The last verified snapshot was:
- Coordination: `ad6d1c9a8e00481b703ecd5e98bd06b401e5d708`
- main: `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`
- target branch: `b9bb3fc4bb4977f8d129eb7f128c6593da64ade8`

Recheck, do not assume these remain current. Target branch must remain the existing `core/CORE-AUDIT-008-009-REMEDIATION-20261229`. Do not recreate the deleted `core/CORE-GHA-E2E-20261228`.

## 3. Authorization and hard limits

Owner authorization remains proposal-only:
- read source/docs/workflows/manifests and completed CI evidence;
- prepare a complete textual proposed diff and report in the agent response.

Forbidden:
- modifying/creating/deleting/renaming any repository file;
- applying the proposed patch;
- commits, pushes, branch/ref changes, PR creation or updates;
- tests, builds, scripts, migrations, SQL, workflow dispatch or other execution;
- any PostgreSQL connection, provisioning, cleanup or DB operation;
- any production/staging/shared DB or customer/payment data access.

Preserve all six pre-existing commits on the target branch. No reset, rebase, cherry-pick, amend, force-push or update-ref. Do not include unrelated pre-existing branch changes in this proposal. No changes to SAFE-UI-FIXTURE or F-002–F-005.

The previous V2 task's instruction to save the report in the Coordination handoff inbox is not an authorization to write repository files. Return the complete report and diff in the agent response only.

## 4. Resolve the design gap — mandatory

The previous report identified these facts/risks:
- four destructive Vitest PostgreSQL suites currently use unsafe DSN fallback and insufficient identity validation;
- migrations/concurrency and schema bootstrap paths may require DDL/admin privileges;
- CI workflows currently pass admin PostgreSQL credentials and share a fixed `aiws` database across some checks;
- a check on a separate Client does not protect destructive SQL issued through another pool/connection;
- migration code contains DDL operations, so simply removing admin privileges from every suite may break legitimate migration tests;
- `tac-keys.test.ts` has a non-destructive PostgreSQL integration query but also uses DSN fallback;
- the HTTP E2E disposable-DB harness is a separate lifecycle and must not be conflated with Vitest.

Do not treat these as reasons to withhold the diff. Produce a concrete source-grounded design using the following separation:

### 4.1 Classify suites by actual behavior

For each of the following, inspect its complete setup, hooks, migrations, DB access and teardown:
- `web/tests/postgres-tenancy.test.ts`
- `web/tests/postgres-reliability.test.ts`
- `web/tests/postgres-migrations-concurrency.test.ts`
- `web/tests/postgres-blob-gc.test.ts`
- `web/tests/tac-keys.test.ts`
- `web/tests/saas-schema-bootstrap.test.ts`
- other SaaS/tenant PostgreSQL integration suites identified in V2.

Explicitly classify each as:
1. destructive runtime test;
2. migration/bootstrap/admin integration test;
3. non-destructive read-only/integration test;
4. unrelated/out of scope.

Do not assume suite needs admin privileges merely because its name contains “migration”. Trace actual statements and APIs. Conversely, do not demote a suite if it performs DDL or destructive cleanup.

### 4.2 Separate database lifecycle and credentials

Design a concrete model with:
- isolated PostgreSQL service/cluster per CI job/run (where already available);
- unique disposable database per destructive suite, or another demonstrably equivalent isolation boundary;
- separate provisioner/admin credential used only to create/mark/drop generated disposable DBs and perform explicitly classified bootstrap;
- a least-privilege suite credential for ordinary test SQL;
- migration/bootstrap credential only for suites that demonstrably require DDL, scoped to a disposable database and not reused as a general runtime credential;
- no shared fixed `aiws` DB for destructive suites;
- unique generated database identity including run/attempt/suite uniqueness and a cryptographically strong nonce;
- authoritative ownership marker and exact generated-name binding;
- strict cleanup only for DBs whose generated identity and ownership marker are revalidated;
- no fallback from `TEST_DATABASE_URL` to `DATABASE_URL` in destructive tests;
- no broad `TRUNCATE ... CASCADE` against a database whose disposable ownership is not proven.

If PostgreSQL cannot prove a proposed property, do not claim that it can. Choose a safe alternative and state the residual risk.

### 4.3 Prevent connection/TOCTOU gaps

Identity validation and destructive operation must use the same controlled connection lifecycle. A helper that validates one Client and then invokes arbitrary code through a different Pool is not acceptable. The proposed API must make it impossible (or tightly constrain it with explicit evidence) to substitute another DSN/connection after validation.

Show exact API shape and lifecycle for:
- provisioning;
- ownership marker creation;
- suite connection and validation;
- destructive operation;
- cleanup;
- callback failure and cancellation;
- fail-closed behavior on any mismatch.

If a separate admin connection is needed for DB creation/drop, explain how it is bound to the generated database identity and why it cannot act on an arbitrary caller-supplied DB.

## 5. CI changes

Inspect current `.github/workflows/ci.yml` and `.github/workflows/core-hosted-e2e.yml` and their exact callers. Produce a concrete workflow diff only where needed to:
- avoid sharing one fixed DB among destructive suites;
- create isolated per-suite DBs or isolated service instances;
- pass narrowly scoped credentials/DSNs;
- separate provisioner, migration/bootstrap and ordinary test credentials;
- ensure cleanup on success, failure and cancellation as far as GitHub Actions supports;
- avoid leaking DSNs/secrets in logs/artifacts;
- preserve unrelated CI checks and existing workflow contracts.

Sequential execution or `--no-file-parallelism` alone is not isolation proof. Do not dispatch workflows.

## 6. Shared helper and negative tests

If a helper is justified, define its complete implementation and tests. It must reject unsafe conditions before destructive SQL:
- missing `TEST_DATABASE_URL`;
- `DATABASE_URL` present but test DSN absent;
- malformed DSN or unexpected options;
- disallowed host/port/database name;
- unexpected actual server/database identity, owner or connected role;
- superuser or unexpected elevated privileges for ordinary suites;
- recovery mode or missing/mismatched ownership marker;
- wrong run/attempt/suite nonce;
- failed validation;
- cleanup target not matching the provisioned identity;
- callback error still closes resources;
- no destructive SQL after any failed check.

Do not assume a generic “localhost” or CI environment variable proves a disposable database. Do not log full connection strings or credentials.

## 7. Exact scope of proposed files

Include only files required to remediate F-001. At minimum explicitly decide inclusion/exclusion, with source evidence, for:
- the four destructive Vitest suites above;
- `web/tests/tac-keys.test.ts`;
- `web/tests/saas-schema-bootstrap.test.ts` and any other DDL/admin integration suites;
- `web/package.json`;
- `.github/workflows/ci.yml`;
- `.github/workflows/core-hosted-e2e.yml`;
- any new helper and helper test files.

The HTTP E2E files may be inspected as a separate comparator, but do not modify them in this F-001 diff unless you establish direct F-001 impact and explain why they are in scope. SAFE-UI-FIXTURE remains excluded.

For every proposed changed file provide exact live original blob SHA, relevant line/function, rationale, CI impact, security invariant, and why it is in scope. Use exact current branch source, not a stale snapshot.

## 8. Required output: complete diff

Provide a syntactically complete unified diff for every proposed changed/new file. No pseudocode, ellipses, “implementation omitted”, partial snippets, or architecture-only substitute.

After the diff, explain:
- suite-to-database-to-role mapping;
- provisioning/validation/cleanup lifecycle;
- migration/bootstrap privilege boundary;
- why the design prevents accidental access to shared/external DBs;
- what cannot be proven statically and remains a later runtime verification risk.

If the diff is genuinely impossible to complete, name the exact missing source evidence and show the maximal complete diff for all independently resolvable portions. Do not stop with “PLAN NEEDS REVISION” solely because runtime PG16/PG17 checks are not authorized.

## 9. Verification and rollback plan

List exact commands for static checks, helper negative tests, suite-specific tests, disposable PostgreSQL integration, PG16/PG17 matrix and artifact/log secret scan. Mark every command **NOT EXECUTED**. Do not run any of them.

Describe rollback by exact original blob SHA and file path. Do not execute rollback. Never drop or clean up any DB in this task.

## 10. Report structure

1. Mandatory start gate and live Coordination/main/target SHA baseline.
2. Target branch and PR state.
3. Confirmed F-001 source evidence.
4. Full PostgreSQL consumer/suite classification.
5. Concrete DB/role/lifecycle design.
6. File list with original blob SHAs.
7. Complete unified diff.
8. CI isolation and cleanup design.
9. Negative test matrix and fail-closed proof.
10. Verification commands (all NOT EXECUTED).
11. Rollback plan.
12. Residual risks/unknowns.
13. Owner approval checklist.
14. Verdict: READY FOR OWNER REVIEW / PLAN NEEDS REVISION / BLOCKED — INSUFFICIENT LIVE EVIDENCE.

Explicitly confirm that no files, refs, branches, PRs, workflows, tests, builds, SQL, databases or external systems were changed or executed.

**Stop after returning the complete proposal. F-001 remains OPEN/HIGH. This task does not authorize implementation. Any implementation requires separate explicit owner approval for the exact reviewed diff, branch/ref and base/current HEAD SHA.**


---

## V3 continuation — cluster-level isolation for privileged suites (2026-12-29)

This is a continuation of the same V3 task, not V4. Do not restart the analysis, repeat the consumer inventory, or produce another architecture-only report. Use the already reported live evidence and recheck only the exact source files/refs needed to write the patch. The Coordination SHA printed in an earlier V3 run is a historical snapshot, not a permanent expected HEAD; read the current live Coordination HEAD and do not call a stale SHA current.

### New decisive constraint

The latest source review identified cluster-scoped operations:
- `infra/txcore/migrate.py` executes `ALTER ROLE aiws_app`;
- `web/tests/txcore-postgres.integration.test.ts` executes `ALTER ROLE app_login`;
- TXCore migration flow changes function ownership (including the cited TC-W4-002 path).

A separate database on the same PostgreSQL cluster is therefore NOT an adequate isolation boundary for suites that execute cluster-wide role changes or otherwise mutate cluster-global state. Do not present per-database isolation as sufficient for those suites.

### Required patch architecture

1. **Ordinary destructive/runtime suites:** each suite receives its own generated disposable database on a job-local ephemeral PostgreSQL service. Use a provisioner credential only for create/mark/drop; use a distinct least-privilege suite credential for runtime SQL. Bind database name, run ID, attempt, suite ID and cryptographic nonce to an ownership marker. Validate actual server/database/role/owner/marker on the same controlled connection lifecycle used for destructive work. Remove unsafe `TEST_DATABASE_URL ?? DATABASE_URL` fallback and broad unproven `TRUNCATE ... CASCADE`.
2. **Cluster-privileged migration/admin suites:** run each cluster-mutating suite in a separate GitHub Actions job with its own ephemeral PostgreSQL service/container (or another concrete, source-supported equivalent that provides a genuinely separate PostgreSQL cluster). Do not place two cluster-mutating suites on the same service instance. Provision credentials and migration/admin credentials must be scoped to that job-local cluster; no shared cluster, external DB or long-lived service. Explain exactly how the service lifecycle is tied to job completion/cancellation.
3. **Database-scoped DDL suites:** where source proves a suite needs DDL but not cluster-global operations, use a distinct disposable database and a migration/bootstrap role scoped to that database. Do not grant cluster-wide role-management privileges just for schema DDL.
4. **Classification must be statement-driven:** explicitly classify `saas-schema-bootstrap`, SaaS/tenant integration suites, `postgres-migrations-concurrency`, TXCore, and every previously identified consumer by the actual SQL/API operations they perform. If a suite executes `ALTER ROLE`, cluster-global ownership changes, `CREATE ROLE`, `CREATEDB`, or equivalent cluster-wide mutation, it belongs in a dedicated cluster job. Do not infer this only from suite names.
5. **Exact CI patch:** show the complete workflow changes that create distinct jobs/services and pass only the appropriate credentials. Preserve unrelated checks. If splitting jobs requires package scripts or test selection changes, include those exact changes and their original blob SHAs. No workflow dispatch.
6. **No speculative infrastructure:** do not invent unavailable GitHub Actions secrets, custom runners, Docker capabilities, or external provisioning services. Use capabilities already present in the repository/workflows, or clearly mark a precise unresolved dependency while still producing the complete diff for independently resolvable portions.

### Required deliverable now

Return the complete unified diff, not another report. It must include the concrete per-job PostgreSQL service topology, suite selection, credential boundaries, provision/marker/validation/cleanup implementation, helper negative tests, and all required package/workflow changes. Include exact original blob SHA for every modified file and complete new-file contents. No ellipses or pseudocode.

If a privileged suite cannot safely run under the currently evidenced workflow capabilities, provide a complete fail-closed change that prevents it from silently using a shared/external cluster and document the exact future enablement requirement. Do not leave an unsafe fallback enabled merely to keep CI green.

Do not rerun the inventory or ask the owner questions. Do not wait for AUDIT-008/009. Do not create a V4 prompt.

### Authorization unchanged

STRICT READ-ONLY proposal only. No repository file edits, commits, pushes, PRs, branch/ref changes, tests, builds, scripts, SQL, database connections, migrations, workflow dispatches or external system actions. Preserve the six existing CORE commits. This continuation does not authorize implementation.

End with the complete diff, a concise `NOT EXECUTED` verification list, residual risks, and verdict. F-001 remains OPEN/HIGH until an exact diff is reviewed and separately approved for implementation.


---

## V3 continuation — deliver the migration/runtime pool patch (2026-12-29)

The latest CORE response confirmed the live start gate, target baseline, source blob SHAs, suite classification, and the important `migratePostgres(pool)` coupling. It still did not deliver the required diff. Continue this same V3 task; do not restart analysis, repeat the inventory, or create V4.

### Resolve the newly confirmed pool/lifecycle coupling

Source evidence to address:
- `web/lib/server/storage/postgres.ts` creates its own `Pool` and calls `migratePostgres(pool)`.
- SaaS integration suites create admin pools and call `migratePostgres()` themselves.
- A workflow-only DSN split is insufficient while test code can independently create privileged pools or pass them into migration code.

The proposed patch must show the exact, coordinated API and lifecycle changes. Specifically:

1. Define separate, explicit constructors/configuration paths for:
   - migration/bootstrap connections;
   - ordinary runtime/test connections;
   - the isolated cluster-admin provisioner used only for cluster setup/teardown where required.
2. Make privilege intent explicit in types/API names and call sites. Do not silently fall back from runtime credentials to migration/admin credentials, or from `TEST_DATABASE_URL` to `DATABASE_URL`.
3. Trace every `migratePostgres()` call and every Pool construction in the in-scope suites. Update each call site so only a designated migration/bootstrap phase receives migration credentials. Runtime assertions must use the least-privilege runtime pool.
4. Specify and implement who owns each Pool, who closes it, and the ordering of migration, runtime tests, and teardown. Ensure callback failures and cancellation still close pools. Avoid leaked pools and hidden module-global admin connections.
5. For cluster-mutating TXCORE paths, use a dedicated ephemeral PostgreSQL service/job per cluster-mutating suite. Its cluster-admin credentials must not be passed to ordinary suites. If current source/workflow capabilities cannot safely support a path, make that path fail closed and state the exact enablement prerequisite.
6. Do not solve this by simply renaming environment variables, wrapping a second Client check around a different Pool, or passing an admin Pool through a generic runtime API.

### Required output — no further planning-only response

Return the actual complete unified diff now. Include:
- all changed existing files with exact original blob SHA;
- complete contents for every new helper/config/test file;
- every `migratePostgres()` and Pool-construction call-site change;
- workflow job/service split and exact suite selection;
- credential provisioning and teardown boundaries;
- negative tests for missing/mismatched credentials, privilege escalation, wrong DB/cluster identity, failed marker validation, callback failure and resource closure;
- a file-by-file explanation of the security invariant each change establishes.

Do not repeat the baseline, branch comparison, or full consumer inventory unless a specific new discrepancy blocks a particular hunk. The previously confirmed baseline and blob SHAs remain usable only where the current live source still matches; fetch exact source as needed for each diff hunk.

If any portion genuinely cannot be completed from available source evidence, still provide the maximal complete diff for all other portions, and isolate the unresolved hunk with the exact missing fact and a fail-closed behavior. Do not return only `PLAN NEEDS REVISION` or another architecture summary. Runtime validation is not a prerequisite for writing a static proposed diff; list all such checks as `NOT EXECUTED`.

### Authorization remains unchanged

STRICT READ-ONLY proposal only. No file edits, commits, pushes, PRs, branch/ref changes, tests, builds, scripts, SQL, database connections, migrations, workflow dispatches or external system actions. Preserve all six existing CORE commits. Do not wait for independent audits. F-001 remains OPEN/HIGH. Implementation still requires separate explicit owner approval for the exact reviewed diff and exact target ref/SHA.
