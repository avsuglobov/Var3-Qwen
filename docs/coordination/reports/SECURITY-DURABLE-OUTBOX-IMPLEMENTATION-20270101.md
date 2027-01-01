# SECURITY — durable outbox extension implementation and PG acceptance

**Date:** 2027-01-01  
**Status:** IN PROGRESS — implementation committed; exact-SHA PG16/PG17 acceptance pending  
**Work branch:** `security/ASYNC-TENANT-ISOLATION-20270101`  
**Initial HEAD:** `8b1844454a644ab8010fcfac2d08df5282dbcefe`  
**Current HEAD:** `09c3f974272b136964c0c3e8e8cff3d09ae2a8a2`  
**Coordination branch:** `Coordination`  
**PR:** [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180), open and unmerged.

## 1. Task / direction

Implement a separately journaled TXCORE outbox extension without changing TC-0101…TC-0108 or the immutable v1.5.1/W-1 baseline; add least-privilege Tenant service actors, outbox-only RLS, a fenced worker with retries/dead-letter, the first atomic TX-2 producer, and disposable PG16/PG17 acceptance.

## 2. Work completed on the existing SECURITY branch

The branch now contains the following implementation:

- [`b629f3e`](https://github.com/avsuglobov/Var3-Qwen/commit/b629f3ed5e215f97f66b6fb3006fce96b76a3551) — additive service-actor/outbox security migration, subsequently hardened by follow-up commits.
- [`d59a671`](https://github.com/avsuglobov/Var3-Qwen/commit/d59a671e6726e3b4ef2f8cb41d70c24831c16d5e) — independent extension migration runner.
- [`3d6cf78`](https://github.com/avsuglobov/Var3-Qwen/commit/3d6cf7879ae150adbd6029d4f78da4052a9eb8c8) — Tenant-scoped worker batch runtime.
- [`d3295f0`](https://github.com/avsuglobov/Var3-Qwen/commit/d3295f0011cb8c0633ae802f752bc9c38dd7b89d) — optional stable outbox event UUID support in TX Manager.
- [`024db72`](https://github.com/avsuglobov/Var3-Qwen/commit/024db72ebb544e59776835484ca9cf11df4a4439) — first contact TX-2 producer.
- [`25769a3`](https://github.com/avsuglobov/Var3-Qwen/commit/25769a31bab97e2c4fc414a98ca3423575079421) — CI integration in the PG16/PG17 TXCORE matrix.
- [`14ad6f0`](https://github.com/avsuglobov/Var3-Qwen/commit/14ad6f024a737533262373011749e9c547279b64) — direct runtime UPDATE removed; worker state transitions moved behind a token-fenced SECURITY DEFINER API.
- [`0907f37`](https://github.com/avsuglobov/Var3-Qwen/commit/0907f373198ffc6de64ee334dd0ee59848a5534b) — helper grants narrowed to required columns; existing column-limited users grant is not broadened.
- [`b68e892`](https://github.com/avsuglobov/Var3-Qwen/commit/b68e892c4a8c36d40467d0de8ca7a7267c80504c) — service-actor revocation invalidates outstanding Tenant claims.
- [`fe08fef`](https://github.com/avsuglobov/Var3-Qwen/commit/fe08fef312b8bd018ba4c027b7fe8283ccd37292) — worker revalidates the current claim and actor immediately before invoking a delivery handler.
- [`09c3f97`](https://github.com/avsuglobov/Var3-Qwen/commit/09c3f974272b136964c0c3e8e8cff3d09ae2a8a2) — implementation boundary and current status documented on the work branch.

### Migration lifecycle

New path: `infra/txcore/extensions/outbox_worker/`.

- Separate OX-0001… ordered migration registry and independent `txcore_extension.schema_migrations` journal.
- Verifies exact TC-0101…TC-0108 source files and database journal names/checksums before applying.
- Dedicated advisory lock is acquired before journal bootstrap; migration DDL and journal insertion are one transaction.
- Unknown IDs, gaps, name/checksum drift and non-transactional DDL fail closed.
- Runner re-run and `--list` are included in CI.
- TC-0101…TC-0108, TC-0108 security artifact, W-1 runner and v1.5.1 reference slices remain unchanged.

### Service actor / RLS

- Per-Tenant registry references an active `app.users` identity.
- Registration rejects inactive users and any existing tenant/workspace membership; membership triggers prevent future membership INSERT/UPDATE for registered identities, including after revocation.
- Registry identity is permanent; only active→revoked is allowed; deletion/reactivation are denied.
- Registration and revocation are audited in `app.audit_events`.
- Predicate requires current backend-bound Tenant TAC, exact Tenant, NULL Workspace, active registry/user/Tenant and active tenant-control fence.
- Ordinary producers retain INSERT-only outbox authority. Service actors receive SELECT through an outbox-only RLS policy. Runtime UPDATE/DELETE are revoked; claim/authorize/ACK/fail use narrow SECURITY DEFINER functions.
- No new LOGIN, manager membership, or BYPASSRLS role was created. No broad business-table access was added.

### Worker / delivery

- Claim uses `FOR UPDATE SKIP LOCKED`, bounded batch/lease, fresh claim token and incremented attempt.
- Pre-delivery authorization checks actor, Tenant and exact current token.
- ACK/fail require the exact token; stale token produces no state change.
- Lease expiry permits reclaim with a new token.
- Exponential retry starts at 30 seconds and is capped at 15 minutes; exhaustion becomes durable `dead`.
- Revocation atomically invalidates all outstanding claims for that Tenant, clears tokens and returns eligible rows to failed/dead. A replacement service actor can reclaim failed rows.
- External side effects execute outside DB transactions. Delivery is at-least-once, not exactly-once; handler receives stable outbox UUID as receiver idempotency key.

### First producer

`createContactWithOutbox()` is the first TX-2 producer vertical slice:
- Contact domain row, audit event, outbox event, operation receipt and committed operation state share the existing TX-2.
- Event UUID is explicitly supplied as the outbox primary key and included in payload.
- Same Idempotency-Key replays the original receipt without another contact/event.
- Abort test proves contact, audit and outbox roll back together.
- Legacy `emitEvent` producers are not represented as migrated.

## 3. Changed paths

- `.github/workflows/ci.yml`
- `infra/txcore/extensions/outbox_worker/README.md`
- `infra/txcore/extensions/outbox_worker/migrate.py`
- `infra/txcore/extensions/outbox_worker/migrations/OX-0001-service-actor-outbox-rls.sql`
- `infra/txcore/extensions/outbox_worker/test_migrate.py`
- `web/lib/server/tx/tm.ts`
- `web/lib/server/tx/commands/create-contact.ts`
- `web/lib/server/workers/outbox-worker.ts`
- `web/tests/txcore-outbox-worker.integration.test.ts`
- `docs/security/SECURITY-DURABLE-OUTBOX-EXTENSION-BOUNDARY-20270101.md`

## 4. Tests / exact-SHA workflow evidence

Exact current HEAD: `09c3f974272b136964c0c3e8e8cff3d09ae2a8a2`.

- [CI #53105843531](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53105843531) — QUEUED at last poll.
- [CORE hosted E2E #53105843467](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53105843467) — PENDING at last poll.
- The CI workflow contains the disposable TXCORE PostgreSQL matrix; it applies the OX extension after the TC/W-4 migrations, runs Python registry/runner checks, applies the migration twice to prove no-op re-run, and runs both existing TC PostgreSQL integration and the new outbox extension suite.
- No PASS is claimed until exact-SHA CI completes and PG16 and PG17 logs/artifacts are inspected.
- No new test was run locally in this milestone; all execution evidence must come from the disposable GitHub Actions matrix.

New integration coverage includes: actor registration/revocation, existing/future membership denial, cross-Tenant visibility denial, no business-table visibility, registry secrecy, direct UPDATE denial, concurrent SKIP LOCKED claims, lease reclaim/stale ACK, bounded retry/dead-letter, revocation claim invalidation, audit trail, TX-2 producer commit/replay/rollback.

## 5. Open findings / limitations

- **HIGH — legacy producer coverage remains incomplete:** existing fire-and-forget `emitEvent` call sites have not been migrated into TX-2. The new contact producer is one bounded vertical slice only.
- **HIGH — concrete dispatch adapters and worker process lifecycle are not enabled:** the worker is a batch library with an injected callback. SMTP/webhook/workflow adapters and production scheduler configuration remain separate work.
- **Delivery semantics remain at-least-once:** an external side effect already started cannot be retroactively cancelled by revocation. Revocation invalidates claims and the worker checks authorization immediately before dispatch; receiver idempotency remains mandatory.
- **Deployment gate:** no production/staging OX migration, service identity provisioning, email/webhook dispatch, customer data, or secret action was performed.

## 6. Next actions

1. Poll CI #53105843531 on exact SHA and inspect the TXCORE PG16/PG17 job logs; fix every failure and rerun on the new exact SHA.
2. Confirm extension journal idempotency, RLS negatives, concurrent claim behavior, revocation fencing, retry/dead-letter and TX-2 receipt assertions on both PG versions.
3. Add a concrete isolated delivery adapter and worker process/scheduler only after handler contracts and operational ownership are reviewed.
4. Migrate legacy producers one by one, each with domain write + outbox insert in the same TX-2 and its own replay/crash tests.
5. Keep PR #180 open/unmerged until review and explicit merge authorization.

## 7. Safety

No `main` changes, merge, force-push, new branch, production/staging migration, production data, secrets, payments, or customer data. PR #180 remains open and unmerged.
