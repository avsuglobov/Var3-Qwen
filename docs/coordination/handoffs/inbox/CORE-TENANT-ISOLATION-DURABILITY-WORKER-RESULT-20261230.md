# CORE Tenant isolation — durability and worker follow-up result

- **Report ID:** CORE-TENANT-ISOLATION-DURABILITY-WORKER-RESULT-20261230
- **Date:** 2026-12-30 (+07:00)
- **Sender / role:** CORE
- **Recipient:** Coordination / security review
- **Status:** IMPLEMENTATION AND EXACT-SHA ACCEPTANCE COMPLETE; DURABLE DELIVERY OUTBOX REMAINS BLOCKED / NOT IMPLEMENTED
- **Repository:** avsuglobov/Var3-Qwen
- **Task branch:** `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`
- **Final source SHA:** `46a6c1b503b89808731d36a744da3ce8d16794ec`
- **Coordination baseline SHA:** `442505d6bf9652877d0f0444487c9d0f31228f18`
- **Main baseline SHA (read-only):** `b93751331bd12a7b7e32db38946447afdaf5383e`

## 1. Scope and guardrails

Continued the owner-assigned work in the existing CORE task branch. No new task branch or PR was created. No changes to `main`, no merge/rebase/cherry-pick/force-push, no deployment, no staging/production DB access, no provider activation, no payment action, and no customer-data admission.

Coordination shared registers were not edited; this is a unique inbox handoff as required by `AGENT_MANDATORY_GATE.md`.

## 2. Changes made in this block

Commits on the task branch:
- `d7951cde55d6c52aae53ff89d547c4566f546dfd` — add real elapsed AbortSignal timeout/retry acceptance for webhook delivery.
- `1d5915ea3fa78b5e084ee05f34a45ffc3e68ffd5` — add real elapsed AbortSignal timeout/retry acceptance for export delivery.
- `b2683a2c954d012179a490e34d0c9b7481e15928` — clarify that the caller-supplied stable-payload replay test is receiver-idempotency coverage, not sender-side durable persistence/restart recovery.
- `46a6c1b503b89808731d36a744da3ce8d16794ec` — align timeout assertion with Node's actual AbortSignal timeout reason (`The operation was aborted due to timeout`).

Files changed:
- `web/tests/events.test.ts`
- `web/tests/outbound.test.ts`

The timeout tests preserve the production use of `AbortSignal.timeout(10_000)`, but replace the timer with a 10 ms real timeout in the test harness. They assert the request is aborted, one retry occurs, and the same payload plus `Idempotency-Key`/event or export identifier is reused.

The misleading replay-test wording was corrected: two calls with the same caller-supplied payload do not establish that the sender persisted a pending delivery.

## 3. Worker and restart coverage confirmed on the final source SHA

The current task branch contains PostgreSQL integration coverage in `web/tests/tenant-lifecycle-postgres.integration.test.ts` for:
- worker lifecycle and approved Workspace mapping revalidation at the worker boundary;
- sequential Tenant A/B worker tasks, including revoking Tenant B during Tenant A's tick so B is skipped on its later revalidation;
- Tenant A worker exception does not prevent Tenant B from running, and AsyncLocalStorage context is cleared;
- concurrent worker ticks retain their own Workspace/Tenant contexts;
- worker execution after store restart re-enumerates active Tenant workspaces with clean context;
- side-effect fence denies external actions after lifecycle/mapping revocation;
- real local HTTP receiver confirms webhook/export calls are blocked after Tenant suspension.

The hosted CI `tenant-lifecycle` job completed SUCCESS on final SHA (job ID `163409319791`). The `postgres-tenancy` job also completed SUCCESS (job ID `163409319702`).

The real-HTTP acceptance harness also stops and restarts the production Next.js server and verifies Tenant A/B data remains correctly separated after restart. This is storage/session persistence evidence, not a pending-delivery outbox replay test.

## 4. Exact-SHA workflow evidence

### CORE hosted end-to-end

[Run #52792563494](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52792563494) — **COMPLETED SUCCESS** on exact SHA `46a6c1b503b89808731d36a744da3ce8d16794ec`.

All 9 jobs succeeded:
- TypeScript Compiler API AST and call graph;
- Real-HTTP Tenant acceptance PostgreSQL 16;
- Real-HTTP Tenant acceptance PostgreSQL 17;
- isolated Tenant acceptance PostgreSQL 16/17;
- TXCORE cluster-mutating integration PostgreSQL 16/17;
- typecheck, lint, colors, production build;
- required CORE gate (no skipped mandatory jobs).

Real-HTTP logs:
- PG16: **120/120 PASS, 0 FAIL** (job `163409686697`).
- PG17: **120/120 PASS, 0 FAIL** (job `163409687318`).

Artifacts (unexpired):
- PG16 HTTP evidence: artifact `18258446990`, `tenant-http-pg16-46a6c1b503b89808731d36a744da3ce8d16794ec`.
- PG17 HTTP evidence: artifact `18259085783`, `tenant-http-pg17-46a6c1b503b89808731d36a744da3ce8d16794ec`.
- AST/call graph: artifact `18259170116`, `core-ast-46a6c1b503b89808731d36a744da3ce8d16794ec`.

### CI

[Run #52792563501](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52792563501) — **COMPLETED SUCCESS** on exact SHA `46a6c1b503b89808731d36a744da3ce8d16794ec`; 16/16 jobs succeeded, including quality/unit/eval/production build, R4/R4b/R5 security E2E, both entitlement projection PG jobs and the F-001 PostgreSQL suites. Unit-test summary: 136 files passed, 9 skipped; 1,536 tests passed, 64 skipped. The skipped live-PostgreSQL integration files in the generic CI job are separately exercised by the required isolated PG16/PG17 jobs and CORE hosted acceptance above. CI run #52792563501 exposed no uploaded artifacts.

For context only, the prior exact SHA `f35233f3e8fe4c31c2b6fac749aa948bf00c4c53` had CI run [#52785882363](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52785882363) and CORE run [#52785882383](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52785882383) both SUCCESS. Its HTTP artifacts were PG16 `18255838267`, PG17 `18255746349`, AST `18254019172`. These prior results are historical and do not replace the final-SHA evidence above.

An intermediate run on SHA `b2683a2c954d012179a490e34d0c9b7481e15928` found one test assertion mismatch only: the runtime returned the Node timeout message containing `timeout`, while the test expected `timed out`. The assertion was corrected in `46a6c1b...`; no production behavior was changed to mask the test failure.

## 5. Durability findings — do not overclaim

**Sender-side durable webhook outbox with automatic restart replay: NOT IMPLEMENTED / NOT PROVEN.**

Current `emitEvent` schedules webhook delivery fire-and-forget. Retry within one invocation preserves the same event ID/body/key; a caller can re-submit a previously retained payload and the receiver can deduplicate it. There is no demonstrated persisted pending-delivery row that a fresh sender process automatically discovers and replays after a crash.

**Durable pending export after process crash: NOT IMPLEMENTED / NOT PROVEN.**

`exportId` remains stable across the two attempts within one `postOutboundExport` invocation. The pending payload/intent is not demonstrated as durably persisted for recovery by a restarted sender.

**Timeout behavior: TESTED.**

The new webhook/export tests use an actual elapsed AbortSignal timeout (accelerated to 10 ms in test) and verify the retry reuses stable delivery identity. This is not a measurement of production's full 10-second wall-clock threshold.

**Worker behavior: TESTED for the listed scenarios.**

This is not a claim that every scheduler/worker/consumer in the repository has complete independent coverage.

### Why no ad-hoc outbox schema was added

The current Coordination roadmap and gates require Storage S2-00 inventory/contract freeze followed by a separately approved S2-01 durable async mutation contract. They require owner decisions for transaction boundary, source of truth, commit-before-success, idempotency, multi-process recovery, and tenant ownership. An ad-hoc table/queue inside this tenant-regression task would bypass that gate and risk persisting secrets or customer payloads without an approved security/retention contract. Therefore this work adds truthful tests and evidence, but does not silently implement a new storage subsystem or migration.

Also, the CI jobs named W-4 entitlement outbox/projection test a separate entitlement projection path; they are **not** evidence of a generic webhook/export delivery outbox.

## 6. Final technical disposition

- Worker lifecycle/revalidation/context/race/restart scenarios listed above: **PASS** on final SHA.
- Real-HTTP Tenant A/B acceptance: **PASS, 120/120 on PG16 and 120/120 on PG17** on final SHA.
- Timeout abort/retry coverage: **PASS expected in final CI run; exact terminal CI result pending at initial publication**.
- Sender-side durable webhook outbox/restart replay: **OPEN / NOT IMPLEMENTED**.
- Durable pending export recovery after crash: **OPEN / NOT IMPLEMENTED**.
- AUDIT-008 / AUDIT-009: **OPEN**; no closure claimed.
- Customer-data admission: **NO-GO**.
- Independent second-person/security review: **REQUIRED** before reconsidering the findings or customer-data gate.

## 7. Required next actions

1. Refresh this handoff with the terminal result of CI run #52792563501 on exact SHA `46a6c1b...`; attach any additional failure analysis or artifacts if relevant.
2. Keep the durable delivery work blocked until Storage S2-00/S2-01 and the required owner approval define a safe transaction, secret-storage, retention, tenant-scoping and recovery contract.
3. After that contract is approved, implement and test crash/restart replay using a fresh sender process and the real PostgreSQL-backed durable queue; test pending export persistence similarly.
4. Send final evidence for independent review. Do not close AUDIT-008/009 or change customer-data NO-GO on the basis of green workflows alone.

## 8. Journal and publication

- **Task branch before follow-up tests:** `f35233f3e8fe4c31c2b6fac749aa948bf00c4c53`.
- **Task branch after follow-up tests:** `46a6c1b503b89808731d36a744da3ce8d16794ec`.
- **Coordination source HEAD:** `442505d6bf9652877d0f0444487c9d0f31228f18`.
- **Main source HEAD (read-only):** `b93751331bd12a7b7e32db38946447afdaf5383e`.
- **Actions:** GitHub source inspection/editing; two test files updated on existing CORE branch; exact-SHA CI and hosted E2E launched and inspected.
- **No local checkout or local test run:** NOT RUN; hosted GitHub Actions were used.
- **Coordination shared registers:** NOT MODIFIED.
- **Handoff path:** `docs/coordination/handoffs/inbox/CORE-TENANT-ISOLATION-DURABILITY-WORKER-RESULT-20261230.md`.
