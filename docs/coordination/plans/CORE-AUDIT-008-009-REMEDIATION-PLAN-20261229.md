# CORE AUDIT-008/009 — remediation plan and execution gates

**Task ID:** CORE-AUDIT-008-009-REMEDIATION-PLAN-20261229  
**Date:** 2026-12-29  
**Status:** PLAN ONLY — implementation NOT AUTHORIZED  
**Owner area:** CORE / Tenant isolation and API-key authorization  
**Scope:** findings F-001…F-005 from the independent audit of AUDIT-008 / AUDIT-009.

## 1. Live preflight snapshot

Verified immediately before this Coordination documentation update:

| Ref | Live SHA | Result |
|---|---|---|
| `Coordination` | `d708337d98fad6e6ee1829e27c8bd9aa9319b89c` | Current docs baseline |
| `main` | `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` | Product base |
| `core/CORE-GHA-E2E-20261228` | `b9bb3fc4bb4977f8d129eb7f128c6593da64ade8` | Exact audited CORE snapshot |

The CORE branch exists and still points to the audited target SHA. The branch-filtered PR search did not identify an open PR associated with this exact branch/head. No branch, PR, workflow, source file, test, database or product configuration was changed as part of this plan.

**Coordination sources read:** current roadmap, mandatory gate, next steps, branch sync matrix, README, workstreams, handoff register, decisions, blockers, integration status/contracts, baseline, migration register, live branch registry, current owner decision and relevant CORE P0-TI-00 handoff. Historical SHA values in those documents were treated as historical; live refs above take precedence.

## 2. Evidence basis and current disposition

This plan is based on the independent CORE audit report supplied on 2026-12-29, which reports exact-head verification of:
- CORE hosted E2E run [52461051209](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051209), 7/7 jobs SUCCESS;
- generic CI run [52461051235](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051235), 4/4 jobs SUCCESS;
- five CORE artifacts, including AST evidence, PG16/PG17 Vitest JUnit and PG16/PG17 HTTP JSON reports;
- 1,539 Vitest tests per PostgreSQL version and 72/72 HTTP assertions per version.

These run/artifact details are recorded as **evidence reported by the independent auditor**, not as a new artifact download or re-execution by the coordinator in this documentation task. Successful CI proves only the scenarios actually exercised; it does not close route, worker, race or environment-safety gaps.

### Findings register

| Finding | Severity | Current disposition |
|---|---|---|
| F-001 — `postgres-tenancy.test.ts` falls back from `TEST_DATABASE_URL` to `DATABASE_URL`, performs only TCP reachability validation, then executes `TRUNCATE ... CASCADE` | **HIGH / FAIL** | Primary blocker; must be addressed before any merge review |
| F-002 — membership revocation / Tenant generation change may race between authorization lookup and protected handler operation | MEDIUM / PARTIAL | Define revocation semantics and prove the selected atomicity model |
| F-003 — AST graph has 220 unresolved call edges; 103/180 route roots have unresolved reachable edges; manual audit of all route roots is incomplete | MEDIUM / NOT VERIFIED | Complete and classify route-to-data access evidence |
| F-004 — dynamic import remains in `api-keys.ts` `guardV1()` | INFORMATIONAL | Correct the inaccurate “all dynamic imports removed” claim; assess static traceability |
| F-005 — worker/outbox/projection tenant-context and hostile event-tenant validation are not fully demonstrated | MEDIUM / PARTIAL | Inventory all workers/consumers and add adversarial evidence |

### Explicitly reconciled PostgreSQL facts

There are two distinct test harnesses and they must not be conflated:

1. `web/tests/postgres-tenancy.test.ts` — according to the independent audit, it still has the `DATABASE_URL` fallback and `TRUNCATE ... CASCADE` without disposable-identity checks.
2. `web/e2e/tenant-http.check.mjs` plus `web/e2e/lib/tenant-http-db-safety.mjs` — according to the independent audit, this separate HTTP harness provisions a generated database using `TEMPLATE template0`, validates identity, and tears down only its generated database name.

The safer HTTP harness does **not** make the neighboring Vitest suite safe. Do not claim that TRUNCATE has been removed from the whole test contour.

## 3. Remediation work plan — four ordered packages

### Package 1 — F-001: make PostgreSQL Vitest harness fail closed

**Priority:** P0 / HIGH.  
**Target reported by auditor:** `web/tests/postgres-tenancy.test.ts`.

Required design outcomes:
1. Remove fallback to `DATABASE_URL`. The suite must require an explicit, purpose-specific test DSN (e.g. `TEST_DATABASE_URL`) and fail before connecting or issuing SQL when it is absent.
2. Establish disposable database identity before any write/destructive statement. A TCP connect test is not an identity/safety check.
3. Prefer a unique per-run database created by a narrowly scoped provisioner on an explicitly isolated local PostgreSQL service/cluster. Use a generated run ID/nonce and generated database identifier; validate and retain that identifier for teardown.
4. Use a least-privilege application/test role. Keep provisioning/teardown privileges separate from the role used by tests.
5. Reject production-like, remote, shared, unexpected host/port/database/user, missing run identity, inherited or arbitrary DSNs. GitHub Actions environment variables alone are not proof that a DSN targets the intended service.
6. Prefer dropping only the generated disposable database after re-verifying its identity. Do not run broad cleanup against a supplied DSN. If identity cannot be proved, stop and retain the fixture rather than broadening cleanup.
7. Add negative tests for missing explicit DSN, DATABASE_URL-only environment, remote/production-like host, wrong port/database/user, shared database identity, missing run marker, unexpected query parameters and teardown identifier mismatch. Negative tests must prove refusal without connecting to an external target.
8. Remove `TRUNCATE ... CASCADE` from the suite where practical. If any destructive SQL remains, it must be impossible to reach until all disposable-identity gates pass and must be confined to the uniquely provisioned database.

**Acceptance:** static review proves the guard executes before every connection/write/destructive statement; negative tests cover unsafe inputs; exact-head CI evidence is available after implementation is separately authorized. No real/shared DB is used.

### Package 2 — F-002: define and prove membership-revocation race semantics

**Priority:** P1 / MEDIUM.

1. Trace the full path from `resolveTenantRequestContext()` / `guardApi()` / `guardV1()` through the awaited handler to the protected Store/database mutation.
2. Identify whether authorization and the protected operation share a transaction/connection and whether membership or generation rows are locked or revalidated at the data-operation boundary.
3. Do not claim that a generation-epoch check on the next request makes an already-authorized in-flight request atomic.
4. Document the intended revocation linearization point. Distinguish “revocation blocks requests whose authorization starts after commit” from the stronger guarantee “revocation prevents an already-running request from committing a protected write.” This is a product/security semantics decision; do not silently choose one.
5. Propose the narrowest compatible enforcement: transaction/locking around membership check and mutation, or a conditional write/version predicate that rechecks current membership/generation at commit boundary. Validate against the actual persistence abstraction; do not assume all handlers share a transaction.
6. Design deterministic barrier-based revoke-vs-write tests, including both orderings (write wins before revocation; revocation wins before write), session and API-key paths, PG16 and PG17.

**Acceptance:** documented semantics, code-path proof, deterministic concurrent tests and explicit residual-risk statement. Owner approval is required if the proposed semantics change externally observable revocation behavior.

### Package 3 — F-003/F-004/F-005: complete route, worker and outbox coverage

**Priority:** P1 / MEDIUM, with F-004 informational.

**Route / AST coverage**
1. Reproduce the reported AST inventory on the exact source SHA and record toolchain/TypeScript version.
2. Produce a machine-readable manifest for every route root and every server worker/consumer. Resolve imports, re-exports, aliases, local calls, awaited callbacks, timers, event handlers and dynamic imports.
3. Reconcile the reported 607 source files, 44,498 call edges, 220 unresolved edges, 180 route roots, 53 Store-reaching routes and 103 route roots with unresolved reachable edges. Do not silently drop unresolved edges or label all of them vulnerabilities.
4. Classify every unresolved edge (dynamic import, callback, global, external package, type-resolution gap, unsupported syntax, etc.), identify whether it can reach Store/driver/search/blob/secrets/export/backup, and manually disposition every security-relevant edge.
5. Review all route roots, not merely the 127-route guard-presence inventory. A guard/helper presence test is not proof of correct Tenant semantics through the entire handler-to-data path.
6. Verify alternative API paths and API-key routes. F-004 specifically requires checking the remaining dynamic import in `api-keys.ts` `guardV1()`; propose static import if it does not create a cycle or runtime regression, otherwise document the reason and ensure the analyzer resolves it.

**Worker / outbox coverage**
1. Inventory all timers, pollers, schedulers, retries, detached promises, event-bus consumers, outbox/projection handlers and background jobs that can reach tenant-owned data.
2. For every job, trace how Tenant/Workspace identity is derived, validated against durable ownership, and installed in a fresh per-job async context. Never assume an HTTP request ALS context is inherited by a timer or detached task.
3. Treat event payload Tenant IDs as untrusted until checked against the authoritative resource/aggregate owner and allowed event type.
4. Design hostile-event tests: forged foreign Tenant ID, mismatched Workspace ID, stale/replayed event, missing identity, deleted/revoked membership, retry after context loss, and concurrent A/B jobs.
5. Cover search projection and entitlement outbox/projection separately; successful generic CI jobs alone do not prove hostile cross-Tenant event rejection.

**Acceptance:** all route roots and worker roots have a documented disposition; every security-relevant unresolved edge is resolved or manually reviewed; adversarial cross-Tenant event tests are attached to exact SHA; remaining exclusions are explicit.

### Package 4 — exact-head validation and independent re-audit

Only after packages 1–3 are implemented by an explicitly authorized implementer:
1. Record the new implementation branch, PR (if authorized), base SHA and exact new HEAD. Do not reuse the historical `b9bb3fc...` evidence as proof for a new commit.
2. Run the required CI and PG16/PG17 suites only in the approved disposable environment; capture exact workflow IDs, job conclusions and artifacts.
3. Verify artifacts by downloading/reading their actual contents and recording hashes; do not rely only on workflow summaries.
4. Run all new negative DSN tests, revoke-vs-write races, route/worker inventory checks and hostile outbox-event tests.
5. Obtain a reviewer who did not implement the changes. The independent reviewer must audit the exact final HEAD, inspect diffs, source paths, SQL and artifacts, and report findings with severity.
6. Keep AUDIT-008/009 and customer-data admission NO-GO until the independent report has no unresolved Critical/High findings and the owner explicitly accepts the result.

## 4. Global safety and authorization gates

The existing owner decision `CD-20261227-01` authorizes CORE only for read-only P0-TI-00. It prohibits product code, tests, CI, configuration, SQL/DDL, database and infrastructure changes, and prohibits creating an implementation branch or PR. Decision `CD-20261227-03` allows only a written disposable PostgreSQL fixture plan; actual database creation/connection/execution requires separate explicit owner approval.

**This plan does not override or expand those approvals.** It is a proposed remediation backlog and Z.ai analysis brief only. Until the owner separately approves a precisely scoped implementation task:
- no code/test/workflow/config edits;
- no implementation branch or PR;
- no test execution or workflow dispatch;
- no database creation, connection, query, SQL/DDL, migration, TRUNCATE, DROP or cleanup;
- no production/staging/shared database or customer/payment data;
- no merge, rebase, cherry-pick, force-push, deployment or release;
- no removal of the CORE NO-GO.

Any future approval must identify the exact task, allowed files, branch/base, commands/tests, disposable environment identity, destructive operations (if any), teardown plan and reviewer.

## 5. Status and next action

| Item | Status |
|---|---|
| Live refs preflight | PASS for this documentation task |
| F-001 | CONFIRMED BY INDEPENDENT REPORT / HIGH / NOT FIXED |
| F-002 | PARTIAL / NOT CLOSED |
| F-003 | NOT VERIFIED / NOT CLOSED |
| F-004 | INFORMATIONAL / NOT CLOSED |
| F-005 | PARTIAL / NOT CLOSED |
| Implementation | NOT AUTHORIZED |
| Database / destructive execution | NOT AUTHORIZED |
| Independent re-audit of a remediated SHA | PENDING IMPLEMENTATION |
| CORE merge / production customer-data admission | NO-GO |

**Next action:** send the companion Z.ai prompt for read-only source verification and an implementation-ready remediation proposal. After owner approval and a separately authorized implementation, run Package 4 against the exact new HEAD.
