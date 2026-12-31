# CORE Tenant isolation — PostgreSQL connection recovery regression result

- **Report ID:** CORE-TENANT-ISOLATION-POSTGRES-CONNECTION-RECOVERY-RESULT-20261231
- **Date:** 2026-12-31 (+07:00)
- **Sender / role:** CORE
- **Recipient:** Coordination
- **Status:** IMPLEMENTED / CI PASS / CORE HOSTED E2E PASS ON EXACT HEAD
- **Repository:** avsuglobov/Var3-Qwen
- **Task branch:** `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`
- **Start task HEAD for this recovery follow-up:** `73e38d1186c96fc18bc2268723acd780349d1c5d`
- **Final task HEAD:** `b7d4803f90edabfe15c3ee6036ab26a3bd1dd24d`
- **Coordination baseline HEAD:** `0d43d7e555ed44f794d66236ec432e39ed56ad45`
- **Main baseline HEAD (unchanged):** `b93751331bd12a7b7e32db38946447afdaf5383e`

## 1. Scope and guardrails

This follow-up diagnosed and fixed the PostgreSQL write-queue regression exposed by the real-HTTP Tenant acceptance suite after a deliberate database connection outage.

Work remained on the existing CORE task branch. No changes were made to `main`; no merge, rebase, cherry-pick, force-push, deployment, production/staging database action, or customer-data admission action was performed. No new PR was created.

Coordination shared registers were not edited. This is a standalone inbox handoff; the coordinator owns any subsequent updates to shared status/roadmap registers.

## 2. Failure diagnosis

The failing hosted run on the prior diagnostic HEAD was [CORE hosted run #52904691758](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52904691758), on `73e38d1186c96fc18bc2268723acd780349d1c5d`.

The PostgreSQL 16 and 17 real-HTTP Tenant jobs failed after the harness deliberately disabled connections to its isolated test database using PostgreSQL's `ALLOW_CONNECTIONS false` behavior. The write path returned:

- SQLSTATE: `55000`;
- PostgreSQL message: `database ... is not currently accepting connections`;
- routine: `CheckMyDatabase`.

The storage write-error classifier did not recognize this precise temporary outage as retryable. The write-behind queue therefore treated the failed operation as terminal; subsequent webhook/export assertions failed as downstream effects. This was not a general search SQL defect, schema/migration error, or evidence that increasing the outbound HTTP deadline would solve the underlying issue.

Diagnostic instrumentation was added before the production fix so the hosted E2E artifact/logs captured the PostgreSQL message and structured server fields needed to identify the cause.

## 3. Changes made

Commits on the task branch:

- `571f0d4ae95833c523032258fc6cb9ca0f7df34c` — add E2E storage diagnostics parser.
- `e907e63bcc0a52cfd4d4d2f58b3d34d29c15daef` — add storage diagnostic fields to the real-HTTP Tenant artifact.
- `15a97ae37bbe1b288efbe18daa581e73fded363e` — fix parser escaping so it correctly splits log lines and extracts diagnostic fields.
- `863c83aba8f741f43fdf8b04940c35465cd6f0c0` — add PostgreSQL routine/table/column/schema fields to write-failure logging.
- `73e38d1186c96fc18bc2268723acd780349d1c5d` — include a redacted/truncated PostgreSQL error message and structured fields in the E2E diagnostics.
- `7b49e842e3427eb453394d4ce68b13d32b12cc8a` — fix storage retry classification for the exact temporary database-connection rejection.
- `b7d4803f90edabfe15c3ee6036ab26a3bd1dd24d` — add regression assertions for the targeted retry classification.

Production fix in `web/lib/server/storage/postgres.ts`:

- Retry SQLSTATE `55000` only when the error message matches PostgreSQL's explicit `database ... is not currently accepting connections` response.
- Do not classify arbitrary `55000` / `object_not_in_prerequisite_state` errors as transient.
- Existing retry classifications for connection errors, serialization failures and deadlocks remain unchanged.

Regression coverage in `web/tests/postgres-reliability.test.ts`:

- the exact database-not-accepting-connections `55000` condition is retryable;
- a different `55000` condition remains non-retryable.

The fix does not broadly retry every object-state error and does not change outbound HTTP deadlines, webhook/export retry policy, or tenant authorization behavior.

## 4. Exact-SHA validation evidence

Final task HEAD: `b7d4803f90edabfe15c3ee6036ab26a3bd1dd24d`.

### CI

[CI run #52905413102](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52905413102) — **COMPLETED SUCCESS** on the exact final HEAD. All 16 jobs succeeded, including:

- quality, unit tests, eval and production build;
- security E2E R4 / R4b / R5;
- F-001 TXCORE cluster isolation on PostgreSQL 16 and 17;
- F-001 isolated PostgreSQL suites, including `postgres-reliability`, `postgres-tenancy`, `tenant-lifecycle`, `postgres-migrations-concurrency`, `tac-keys`, `postgres-blob-gc` and SaaS runtime suites;
- W-4 entitlement outbox/projection on PostgreSQL 16 and 17.

### CORE hosted end-to-end

[CORE hosted run #52905413004](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52905413004) — **COMPLETED SUCCESS** on the exact final HEAD. All 11 jobs succeeded, including:

- Typecheck, lint, colors and production build;
- TypeScript Compiler API AST and call graph;
- isolated Tenant acceptance on PostgreSQL 16 and 17;
- real-HTTP Tenant acceptance on PostgreSQL 16 and 17;
- TXCORE cluster-mutating integration on PostgreSQL 16 and 17;
- durable outbound outbox acceptance on PostgreSQL 16 and 17;
- required CORE gate (no skipped mandatory jobs).

Real-HTTP results from the job logs:

- PostgreSQL 16: **120/120 PASS, 0 FAIL** (job `163790178234`).
- PostgreSQL 17: **120/120 PASS, 0 FAIL** (job `163790178403`).

Both jobs report `REAL HTTP TWO-TENANT ACCEPTANCE: PASS`.

Unexpired evidence artifacts from the exact final run:

- PG16: artifact `18305177198`, `tenant-http-pg16-b7d4803f90edabfe15c3ee6036ab26a3bd1dd24d`.
- PG17: artifact `18305328479`, `tenant-http-pg17-b7d4803f90edabfe15c3ee6036ab26a3bd1dd24d`.
- AST/call graph: artifact `18305860730`, `core-ast-b7d4803f90edabfe15c3ee6036ab26a3bd1dd24d`.

Earlier runs are historical failure/diagnostic evidence only; final PASS is established by the two workflows above on the exact final SHA.

## 5. Final disposition

- Targeted PostgreSQL temporary connection rejection retry: **IMPLEMENTED**.
- Regression test for exact retry condition and non-retry of generic `55000`: **IMPLEMENTED**.
- CI on exact final HEAD: **PASS (16/16 jobs)**.
- CORE hosted E2E on exact final HEAD: **PASS (11/11 jobs)**.
- Real-HTTP Tenant acceptance: **PASS (120/120 on PG16 and 120/120 on PG17)**.
- Required CORE gate: **PASS**.
- Task branch remains separate from `main`; no merge or PR was performed.
- AUDIT-008 / AUDIT-009: **remain OPEN** pending independent review of the wider unresolved production call graph and follow-up coverage.
- Customer-data admission: **NO-GO remains unchanged**; this focused regression pass is not an owner/security acceptance or production-readiness decision.
- SaaS launch / production readiness: **not asserted**.

## 6. Next coordination actions

1. Coordinator to review this exact-SHA evidence and update only the relevant shared registers/roadmap.
2. Keep the task branch unmerged unless separately authorized; do not infer merge permission from green CI.
3. Preserve AUDIT-008/009 OPEN and customer-data NO-GO until the independent review and remaining coverage gaps are closed by the required process.

## 7. Publication record

- **Coordination branch at publication baseline:** `Coordination`.
- **Coordination baseline SHA:** `0d43d7e555ed44f794d66236ec432e39ed56ad45`.
- **Task branch final SHA:** `b7d4803f90edabfe15c3ee6036ab26a3bd1dd24d`.
- **Code files changed in the task branch:** `web/lib/server/storage/postgres.ts`, `web/tests/postgres-reliability.test.ts`, plus E2E diagnostics in the commits listed above.
- **No local checkout or local test run:** NOT RUN; hosted GitHub Actions were used.
- **Coordination shared registers:** NOT MODIFIED.
