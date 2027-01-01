# S2-01B Tenant Lifecycle — implementation and PG16/PG17 evidence

- **Direction / task:** CORE — SaaS Tenant Lifecycle, generation-safe status transitions and PostgreSQL 16/17 acceptance evidence.
- **Date:** 2027-01-01 (UTC).
- **Status:** **IN PROGRESS**. The implementation slice and both required hosted workflows on the exact current CORE SHA are PASS; the overall Tenant Lifecycle workstream is not PASS because cross-database revocation guarantees and independent findings remain open.
- **Working branch:** `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`.
- **Initial HEAD for this checkpoint:** `945c3b7a1fdb6b543b3d3f3cec686d7f8a14c39b`.
- **Current HEAD:** `d1b5494288316984f7d6d18140706dfc745fd80b`.
- **Implementation commit:** [d1b5494](https://github.com/avsuglobov/Var3-Qwen/commit/d1b5494288316984f7d6d18140706dfc745fd80b) (parent is the initial checkpoint HEAD above).

## Work completed

1. Made Tenant status transitions explicit and serialized by selecting the current Tenant row `FOR UPDATE`; repeated same-status requests are idempotent and invalid/terminal transitions fail closed.
2. Required at least one active Tenant Admin before activating a Tenant.
3. Incremented `generation_epoch` on each actual lifecycle transition; on activation, refreshed active Tenant membership generation/version in the same W-3 transaction.
4. Invalidated approved Workspace mappings to `pending_review` and cleared prior approval evidence when Tenant generation changes. Reactivation does not silently re-approve mappings; a separate explicit approval is required.
5. Added unit coverage for transition locking, admin precondition and membership generation refresh.
6. Extended live PostgreSQL tenancy integration to verify suspend (generation 3), reactivate (generation 4), membership fence refresh, continued Workspace mapping denial, and successful context resolution only after explicit re-approval.

## Changed files and commit

- `web/lib/server/tenant-control-plane.ts` — lifecycle transition state machine, row lock, admin guard, generation/membership updates and audit evidence.
- `web/tests/tenant-control-plane.test.ts` — unit regressions.
- `web/tests/postgres-tenancy.test.ts` — real PostgreSQL lifecycle/reactivation integration.
- All three paths are in [commit d1b5494288316984f7d6d18140706dfc745fd80b](https://github.com/avsuglobov/Var3-Qwen/commit/d1b5494288316984f7d6d18140706dfc745fd80b).

## Tests and exact GitHub Actions evidence

The code was tested by GitHub-hosted workflows on **exact HEAD `d1b5494288316984f7d6d18140706dfc745fd80b`**:

- [CI run 53086896251](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53086896251) — completed **SUCCESS**, 16/16 jobs successful. Included isolated PostgreSQL tenancy, tenant lifecycle, schema bootstrap, migrations concurrency, reliability, blob GC, SaaS foundation, AI credit runtime, commercial runtime, TAC keys, TXCORE cluster isolation on PostgreSQL 16 and 17, entitlement outbox/projection on PostgreSQL 16 and 17, e2e security, and quality/unit/eval/production build.
- [CORE hosted E2E run 53086896207](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53086896207) — completed **SUCCESS**, 11/11 jobs successful. Included Tenant acceptance isolated PostgreSQL 16/17, real-HTTP Tenant acceptance PostgreSQL 16/17, durable outbound outbox acceptance PostgreSQL 16/17, TXCORE cluster-mutating integration PostgreSQL 16/17, TypeScript Compiler API AST/call graph, typecheck/lint/production build, and the mandatory **Required CORE gate** (success; no skipped mandatory jobs).
- Workflow job conclusions were read from the GitHub Actions Jobs API after both runs completed. No result from an earlier SHA was substituted.
- Test commands: the workflow definitions execute the repository's configured CI and CORE hosted E2E command sets; this report records their exact run/job results rather than guessing or reconstructing shell commands not exposed in the job summary. The relevant PostgreSQL 16/17 integration jobs above are the executable evidence.

## Findings, severity and remaining blockers

- **HIGH / OPEN — R1 zero-window cross-database revocation:** this change strengthens the W-3 generation fence only. It does not establish a synchronous TC deny fence or prove W-3 and TC share one physical transaction domain. Physical topology and deployed TC admission path remain unverified.
- **HIGH / OPEN — complete lifecycle writer coverage / R2–R4:** all legacy writers, asynchronous projections and deployed consumers still require a complete evidence-backed inventory and race/crash/replay acceptance.
- **OPEN — AUDIT-008 and AUDIT-009:** not closed by this implementation slice.
- **OPEN — F-01/F-02/F-03:** executable acceptance-model corrections exist in earlier CORE commits, but they are not proof of deployed queue/CDC consumer closure.
- **OWNER / SECURITY / INFRA evidence outstanding:** D1–D10 remain pending; W-3/TC physical topology, identity bridge, production grants/RLS and deployed worker topology remain unverified.
- **Customer-data admission: NO-GO.** No production/staging/shared database DDL, migration, deployment, customer data, real payment or secret was touched.

## Next concrete actions

1. Continue auditing all W-3 lifecycle and Workspace provisioning writers for generation-fence parity; add negative regressions where any writer can create or replay stale membership/mapping state.
2. Complete R1 architecture selection only after proving transaction topology; otherwise implement and test the TC synchronous deny-fence + W-3 durable outbox/saga path.
3. Add concurrent revoke/admission, crash-boundary, stale-cache/replica/token and delayed/replayed-event tests; preserve fail-closed behavior.
4. Keep AUDIT-008/009, R1–R4 and owner-dependent D1–D10 open until their own evidence and independent review are published.
5. Re-run both workflows on every subsequent implementation HEAD and publish a new dated Coordination report; do not infer PASS from this checkpoint.

## Scope and repository safety

- Product implementation remains exclusively on the CORE branch; no product code is copied to `Coordination`.
- No change to `main`, no merge, no new branch or PR.
- No production/customer data, live payments, secrets, production deployment or shared-database migration.
