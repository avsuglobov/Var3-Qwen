# SECURITY — OX-0002 service-actor membership race serialization

Date: 2027-01-01  
Work branch: `security/ASYNC-TENANT-ISOLATION-20270101`  
Work branch HEAD: `3836ce8c9c4a9777a91029beb8f8dd7b40ee42d2`  
PR: [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180), OPEN / UNMERGED  
Coordination baseline at report creation: `adaba8ebfede1eb773236765af498ee3b5b103ac`  
Status: **TESTED — OX-0002 and both race cases PASS on PostgreSQL 16 and 17; broader CI still running**

## Task and scope

Close the OX-0001 write-skew race between service-actor registration and concurrent Tenant/Workspace membership writes. Preserve the immutable, checksummed OX-0001 migration and TC-0101…TC-0108 baseline. Add two-session race acceptance and run it against disposable PostgreSQL 16 and 17 through PR CI.

No production/staging database, identity, secret, payment or customer data was touched. No runtime flag was enabled. PR #180 was not merged.

## Implementation

Added ordered, forward-only migration `OX-0002-service-actor-membership-race-serialization.sql`.

- Creates `app.outbox_service_actor_identity_locks`, a persistent per-actor mutex table owned by `aiws_rls_helper`; application/login roles and `aiws_migrator` receive no access.
- Adds `fn_lock_outbox_service_actor_identity(uuid)`: creates the mutex row with `INSERT ... ON CONFLICT DO NOTHING`, then locks it with `SELECT ... FOR UPDATE`.
- Replaces `fn_guard_outbox_service_actor()` so registration takes the identity mutex before checking existing Tenant/Workspace memberships.
- Replaces `fn_reject_service_actor_membership()` so Tenant and Workspace membership INSERT/UPDATE take the same mutex before checking the registry.
- Existing OX-0001 triggers retain their function bindings; OX-0001 bytes/checksum and TC baseline are unchanged.
- The lock row is persistent; no unsafe delete/recreate window exists.

This makes the competing paths serial: whichever operation obtains the per-identity row lock first commits its state; the waiting operation then sees that state and rejects the conflicting transition.

## Tests and CI changes

Added `web/tests/txcore-outbox-actor-race.integration.test.ts` with two independent PostgreSQL sessions and explicit lock-wait observation:

1. Registration holds the identity mutex; concurrent membership INSERT blocks, then fails with SQLSTATE `42501`; final state is one registry row and no membership.
2. Membership holds the identity mutex; concurrent registration blocks, then fails with SQLSTATE `23514`; final state is one membership and no registry row.

Updated `infra/txcore/extensions/outbox_worker/test_migrate.py` to require the ordered OX-0001/OX-0002 registry, 64-character checksums and the serialization trigger/function content.

Updated `.github/workflows/ci.yml`:
- TXCORE cluster matrix is now explicitly `[16, 17]` for pull requests as well as pushes.
- Runs the new race suite after TC PostgreSQL integration and the existing outbox-worker integration.
- Existing extension apply, second idempotent apply and `--list` checks remain in the job.

Updated extension README with OX-0002, the mutex invariant, race suite and PG16/PG17 PR matrix.

## Changed files and commits

- `infra/txcore/extensions/outbox_worker/migrations/OX-0002-service-actor-membership-race-serialization.sql` — [be87935](https://github.com/avsuglobov/Var3-Qwen/commit/be879352901c79bbc48742a6a70cf8021bf3287f)
- `web/tests/txcore-outbox-actor-race.integration.test.ts` — [4eaadbe](https://github.com/avsuglobov/Var3-Qwen/commit/4eaadbea1ff1ef221c7e0e5a18ca7804d2d01be4), finalized at HEAD [3836ce8](https://github.com/avsuglobov/Var3-Qwen/commit/3836ce8c9c4a9777a91029beb8f8dd7b40ee42d2)
- `infra/txcore/extensions/outbox_worker/test_migrate.py` — [05ffc63](https://github.com/avsuglobov/Var3-Qwen/commit/05ffc6392cce0b1bdfcc04f4c30dfd67ac53a85d)
- `.github/workflows/ci.yml` — [2abc8ea](https://github.com/avsuglobov/Var3-Qwen/commit/2abc8ea7f68fec2a88b5a967b830ef19e8c46732)
- `infra/txcore/extensions/outbox_worker/README.md` — [6e23c3a](https://github.com/avsuglobov/Var3-Qwen/commit/6e23c3a134e516b75136b4c586f2fd451f8a3613)

## Exact-SHA Actions evidence

CI was automatically triggered by PR synchronization on exact branch HEAD `3836ce8c9c4a9777a91029beb8f8dd7b40ee42d2`:

- [CI run #53147243472](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53147243472) — run #3007, event `pull_request`; overall status remains **IN PROGRESS** while non-TXCORE jobs finish.
- TXCORE PostgreSQL 16 job [164578163823](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53147243472/job/164578163823) — **SUCCESS**.
- TXCORE PostgreSQL 17 job [164578163825](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53147243472/job/164578163825) — **SUCCESS**.
- Separate W-4 TC/TX acceptance #53147243516 and W-3.1 acceptance #53147243423 — SUCCESS; security drift-check #53147243504 — SUCCESS.

Both TXCORE jobs ran the disposable PG matrix, applied OX-0002, reran the extension migration idempotently, executed `--list`, and passed TC (15/15), outbox worker (9/9) and OX-0002 race (2/2) integration suites. Full CI is not yet claimed green.

## Findings, severity and remaining gates

- **PROVISION-02 / HIGH — CLOSED for the registration/membership race:** OX-0001 reciprocal checks lacked shared serialization. OX-0002 introduces a common per-identity row lock; both two-session race cases now pass on PG16 and PG17.
- Runtime pool OX journal/checksum/function/grant/service-actor readiness remains a separate HIGH gate from the earlier readiness report.
- Dedicated least-privilege service-actor provisioning command/principal remains open.
- No concrete worker process/secret loader/health configuration or production adapter is authorized or enabled.
- No real domain route has been migrated in this milestone.

## Next actions

1. Keep PROVISION-02 closed for the tested registration/membership race; both PG versions and both lock-winner scenarios passed.
2. Finish the dedicated least-privilege service-actor provisioning command/principal and extend runtime readiness to verify the OX journal/checksum, function owners/grants, registry status and exact actor/Tenant binding.
3. Keep TXCORE runtime disabled until those independent gates and their negative tests pass; then proceed to a single disposable domain route and worker acceptance.

No merge or production/staging action is authorized by this milestone.


## Exact-SHA PG16/PG17 result update — 2027-01-01

CI [#53147243472](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53147243472) on exact head `3836ce8c9c4a9777a91029beb8f8dd7b40ee42d2` has completed both TXCORE matrix jobs successfully:

- PostgreSQL 16 job [164578163823](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53147243472/job/164578163823) — **SUCCESS**. The extension runner unit tests reported 4/4; OX-0002 applied; reapply and `--list` passed; TC integration 15/15; outbox worker integration 9/9; OX-0002 race integration 2/2.
- PostgreSQL 17 job [164578163825](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53147243472/job/164578163825) — **SUCCESS**. The extension runner unit tests reported 4/4; OX-0002 applied; reapply and `--list` passed; TC integration 15/15; outbox worker integration 9/9; OX-0002 race integration 2/2.
- Both live race cases are explicitly present in logs: registration wins and concurrent membership INSERT is rejected; membership wins and concurrent service-actor registration is rejected.
- Both TXCORE jobs include disposable PostgreSQL service versions 16 and 17, full TC baseline, W4 prerequisite migrations and the separate OX extension runner.

Therefore **PROVISION-02's registration-vs-membership race is TESTED / PASS on PG16 and PG17**. The overall CI run #53147243472 remains IN PROGRESS while unrelated security E2E, quality and isolated suite jobs finish; no overall CI PASS is claimed yet. Other independent gates remain open: dedicated least-privilege service-actor provisioning, OX-aware TXCORE runtime readiness, worker process configuration and real route/adapters.

