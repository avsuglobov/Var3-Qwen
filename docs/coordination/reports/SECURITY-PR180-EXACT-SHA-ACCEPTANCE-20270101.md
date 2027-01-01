# SECURITY PR #180 exact-SHA acceptance — 2027-01-01

## Status

**PASS — CI acceptance on exact SECURITY branch HEAD.** This report records GitHub Actions evidence only; it does not authorize merge or production rollout.

- Work branch: `security/ASYNC-TENANT-ISOLATION-20270101`
- Exact HEAD: `de19c07cb9958882cb30db6503e4764655703e42`
- PR: [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180), OPEN, UNMERGED.
- Base: `main` at `14fdf5c15342fcc3597a9a06493083715c4dc326`.

## Exact-SHA Actions

All six workflows triggered for this exact SHA completed successfully:

| Workflow | Run | Conclusion |
|---|---:|---|
| CI | [53136630735](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630735) | SUCCESS |
| W-3.1 Tenant control-plane PostgreSQL integration | [53136630691](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630691) | SUCCESS |
| UI W-4 static acceptance | [53136630757](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630757) | SUCCESS |
| UI audit (full) | [53136630693](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630693) | SUCCESS |
| W-4 TC/TX PostgreSQL acceptance PG16/PG17 | [53136630682](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630682) | SUCCESS |
| Transactional Core security drift-check | [53136630771](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630771) | SUCCESS |

GitHub commit check-runs API returned 20 check-runs for the exact SHA; all 20 had `status=completed` and `conclusion=success`. The six workflow runs above also reported `status=completed`, `conclusion=success`.

## Remediation included in this SHA

- Corrected PoolClient typing in the outbox PostgreSQL integration suite.
- Corrected worker-loop timer initialization to satisfy lint without temporal-dead-zone risk.
- Granted the existing helper role the narrowly scoped `created_at` column read required by the user-disable invalidation trigger.
- Reworked W-3.1 CI to provision isolated PostgreSQL runtime/migrator roles with the repository safe harness and require live integration tests.
- Preserved fail-closed behavior with `AIWS_PG_LIVE_REQUIRED=1`.

## Scope and limitations

- No merge, deployment, production migration, production data, production secrets, payment or external dispatch was performed.
- Green checks validate this exact PR head; they do not prove all legacy `emitEvent` producers are migrated to TX-2.
- Existing legacy SMTP/webhook/workflow event paths still require durable transactional producer wiring, concrete delivery adapters, managed worker startup, database-backed due-checker deduplication and crash/replay acceptance.
- Delivery guarantee remains at-least-once with durable receiver-side idempotency; exactly-once external effects are not claimed.
- PR #180 remains open and unmerged.

## Next actions

Proceed with the six-stage durable delivery completion plan on the existing SECURITY branch: (1) wire a bounded producer to a real API route, (2) add concrete adapters and managed worker lifecycle, (3) migrate legacy producers in bounded vertical slices, (4) replace due-checker secrets-file dedup with atomic database state, (5) add PG16/PG17 crash/replay/concurrency/fencing acceptance, and (6) publish a final evidence report. Keep production and merge gates closed.
