# SECURITY — migration boundary for durable outbox worker

**Date:** 2027-01-01  
**Status:** IN PROGRESS (architecture boundary documented; implementation not started)  
**Work branch:** `security/ASYNC-TENANT-ISOLATION-20270101`  
**Initial HEAD:** `8b1844454a644ab8010fcfac2d08df5282dbcefe`  
**Current HEAD:** `cbc82a406b9cce35317f331c5537397c2a8fb64e`  
**Coordination branch:** `Coordination`

## 1. Task / direction

Continue durable event delivery remediation across migration architecture, service identity, RLS, worker protocol, producer atomicity, and PostgreSQL acceptance. Preserve TC v1.5.1 and do not touch production/staging.

## 2. New repository evidence

Inspected on the SECURITY work branch:

- `infra/txcore/migrate.py`: `load_registry()` accepts exactly TC-0101…TC-0108, rejects any additional migration ID, verifies strict order and SHA-256 checksums, and records atomic migration application in its journal.
- `infra/txcore/run-w1-matrix.sh`: verifies immutable v1.5.1 slices and runs the reference 264-case matrix plus W-1 suite on one pinned PostgreSQL version.
- `infra/txcore/migrations/TC-0103-schema-BJ-core-tac.sql`: explicitly marks the schema DDL as a verbatim v1.5.1 slice.
- `docs/waves/w-2-tac-transaction-manager/W2_OPEN_DECISIONS.md`: keeps W-1 migration runner dedicated to TC-0101…TC-0108; TC-0301 provisioning is separately handled.
- `docs/architecture/transactional-core-implementation-v1.0.1/INBOX_OUTBOX_WORKER_DESIGN.md`: defines claim/lease/token fencing, at-least-once delivery, conditional ACK, retry/dead-letter and receiver idempotency; it is a design document, not proof of runtime implementation.
- Existing `infra/entitlements/` has a separately packaged outbox/relay implementation and disposable test pattern. It is a packaging precedent only, not a compatible schema/security implementation for `app.transactional_outbox`.

### Consequence

Adding worker DDL as TC-0109/TC-0302 to the current W-1 migration directory would fail the runner's exact registry contract. Editing TC-0108 or the v1.5.1 reference artifacts is prohibited. Applying an unjournaled SQL file would bypass the migration contract. A separately versioned extension package and its own fail-closed journal/runner/harness is the compliant direction, subject to design review.

## 3. Work completed

Committed on SECURITY work branch:

- [`cbc82a4`](https://github.com/avsuglobov/Var3-Qwen/commit/cbc82a406b9cce35317f331c5537397c2a8fb64e) — `docs(security): define durable outbox extension boundary`.
- New document: [SECURITY-DURABLE-OUTBOX-EXTENSION-BOUNDARY-20270101.md](https://github.com/avsuglobov/Var3-Qwen/blob/security/ASYNC-TENANT-ISOLATION-20270101/docs/security/SECURITY-DURABLE-OUTBOX-EXTENSION-BOUNDARY-20270101.md).

The design document defines:
- independent extension package/version/journal/runner and strict prerequisite checks;
- reuse of existing signed Tenant TAC without changing HMAC/nonce/backend binding;
- dedicated per-Tenant service-actor registry and explicit prohibition on ordinary memberships;
- outbox-only SELECT and constrained UPDATE authority, no manager role or BYPASSRLS;
- worker claim/lease/token-fenced ACK/retry/dead-letter protocol;
- stable event UUID and receiver deduplication; no exactly-once claim;
- TX-2 producer atomicity boundary;
- mandatory PG16/PG17 RLS-negative, concurrency, crash/replay, retry, migration-integrity and regression tests.

No SQL, migration, worker runtime, producer wiring, production/staging action, or customer data change was made.

## 4. Findings / severity

- **HIGH — migration contract bypass risk:** the existing W-1 runner cannot host additive worker DDL. Extending its exact migration list or editing reference SQL would invalidate the established v1.5.1/W-1 contract.
- **HIGH — worker authorization risk:** a normal Tenant manager membership would grant broad business-table access; worker authority must remain outbox-only and registry-backed.
- **HIGH — delivery semantics gap:** existing legacy fire-and-forget producers are not proven to write the outbox atomically with domain changes. Worker implementation alone cannot close producer-loss risk.
- **HIGH — replay semantics:** external delivery is at-least-once. A stable event UUID and receiver-side idempotency are mandatory; exactly-once external effects must not be claimed.

## 5. Tests / execution evidence

- Source inspection only; no new runtime tests were run in this milestone.
- No extension migration exists yet, so no PG16/PG17 extension test result is claimed.
- Previous exact-SHA lifecycle gates on parent `8b18444...` remain the baseline: CI #53098326848, CORE hosted E2E #53098326832, W-4 PG16/PG17 #53098326912, W-0.1 #53098326839, UI audit #53098326834 — all SUCCESS as previously recorded. These do not test this new design document or durable delivery.
- No Actions result is attributed to `cbc82a4...` in this report.

## 6. Open blockers / next actions

1. Design review the extension journal, deploy principal, ownership, rollback/recovery and manifest attestation. Do not route it through W-1.
2. Implement service-actor registry and outbox-only RLS in the isolated extension package.
3. Build PG16/PG17 disposable harness; pass actor active/revoked, membership prohibition, cross-Tenant denial, unrelated-table denial and GRANT/RLS tests.
4. Implement claim/lease/token fencing, retry/dead-letter and crash-after-side-effect replay with receiver deduplication.
5. Migrate one bounded producer with domain write + outbox insert in the same TX-2; leave all unconverted producers explicitly legacy.
6. Run exact-SHA PG16/PG17 and repository-required workflows; publish logs and artifact links before claiming TESTED/VERIFIED.

## 7. Safety

No main change, merge, production/staging migration, production data, secrets, payment action, or PR change. Existing PR #180 remains open and unmerged.
