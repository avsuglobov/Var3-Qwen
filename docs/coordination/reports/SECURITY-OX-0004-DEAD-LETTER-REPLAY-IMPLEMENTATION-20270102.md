# SECURITY — OX-0004 audited dead-letter replay implementation — 2027-01-02

## Status

**IMPLEMENTATION COMMITTED / EXACT-HEAD ACCEPTANCE PENDING.**

- Work branch: `security/ASYNC-TENANT-ISOLATION-20270101`
- Latest checked work HEAD: `f3aa43e5da98a8c93bfd470f01c54d943a8d00e7`
- PR: [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180), open and unmerged.
- No production/staging DDL, admin principal provisioning, event replay, or worker activation.

## Implemented

- Added `OX-0004-audited-dead-letter-replay.sql`: bounded replay counter (maximum three generations), append-only forced-RLS audit table, dedicated NOLOGIN/NOBYPASSRLS replay-admin role, narrow SECURITY DEFINER replay API, and a trigger exception that permits only a matching audited `dead -> pending` transition.
- Replay preserves the original event UUID, Tenant, Workspace, event type, payload and producer metadata. It resets delivery attempts only after recording prior attempts/generation in the same transaction.
- Replay uses a caller-stable replay UUID. An advisory transaction lock serializes duplicate request IDs; exact duplicates return the prior generation and altered arguments are rejected. Event-row locking serializes competing replay requests.
- Added `outbox_replay_admin.py`; the authenticated database `session_user` is the operator identity. CLI metadata is not treated as authentication.
- Updated the exact OX-0004 SHA-256 manifest in both `outbox-worker.ts` and `outbox-worker-disposable.mjs`, and replaced OX-0003's three-entry readiness checks with the exact four-entry OX-0004 checks.
- Updated extension migration registry tests and README.
- Added live PostgreSQL test cases for successful replay, audit contents, exact duplicate idempotency, altered-argument rejection, non-dead/cross-Tenant denial, concurrent competing replay, replay ceiling and direct-DML denial.

## Relevant commits

- `9f694b35315d08f518140f98ca3e9c7e80fcbc5d` — initial OX-0004 migration.
- `a779ab584b11ef92ec05060b83a987c2f7896bae` — migration correction.
- `e9a4121edbd5a5a4614bf45508979c1d83e14b72` — advisory serialization and narrow column reads.
- `d5c2e6c546ae4bb93546e2cb30e2545bcfcf8771`, `f921e6b4ea5700855e4ce63b0dfc2929f3157883` — worker manifest updates.
- `1b73012419645e18254aaa0d71b922239eb927ad` — replay CLI.
- `9ed11e59bd5b93309686b078ab6908482ffa4776` — migration registry tests.
- `61ac845b18ab7e42ce098debc5d9993ddea9160e` — replay operations documentation.
- `e14e5858b8dc9a06defcf300f310f2e919a5a195` — initial PG replay acceptance tests.
- `1645308da48d16acea7989ef4a6788ef1fe7fc70` — concurrency and three-generation ceiling tests.
- `6a29e4027b37214b789fc4f6384588670124935a` — replay-admin direct-DML denial assertions.
- `54119c980b3650beaaa861fba2c21a490c6c9edf` — add replay CLI to required CI Python syntax validation.

## Validation

- The migration file's SHA-256 was recalculated and the same exact value,
  `13b6e0db4f7915526b6c420933684b6e5d3ead4a97bf454ed8de3d5a13d1efd1`,
  was checked in both worker manifests.
- GitHub Actions on intermediate heads were cancelled by subsequent pushes.
  A CI run was queued on `1645308da48d16acea7989ef4a6788ef1fe7fc70`; the latest
  source head advanced to `6a29e4027b37214b789fc4f6384588670124935a`.
- **No OX-0004 PG16/PG17 or full-CI PASS is claimed.** Acceptance must complete
  on the exact latest branch/PR head. SQL execution, migration re-run/checksum
  validation, runtime readiness and live replay tests remain gates.

## Safety and next block

- PR #180 stays open and unmerged.
- Production worker remains disabled; no production adapter was added.
- Dead-letter replay is implemented but not operationally provisioned or used.
- Next: obtain exact-HEAD CI and PG16/PG17 results, fix any SQL/privilege/test
  findings, rerun against the resulting exact SHA, then publish final evidence.


## 11. First live acceptance findings and remediation — 2027-01-02

The first full CI run on `54119c980b3650beaaa861fba2c21a490c6c9edf`
failed identically on PG16 and PG17 in the F-001 TXCORE outbox integration
suite. The suite reported three failing cases (the same three on both engine
versions), not two distinct platform-specific defects:

1. The readiness test still supplied the OX-0001..OX-0003 manifest. Updated it
   to the exact four-entry OX-0004 manifest and renamed the test accordingly.
2. Deleting a test outbox row caused PostgreSQL's FK check to access the private
   `outbox_replay_audit` table as the deleting role. Removed the event FK:
   the audit intentionally retains the immutable event UUID and must remain
   inaccessible to application roles; the FK is not needed for audit integrity.
3. The user-disable path did not fence the in-flight claim in that run. Added
   explicit, idempotent claim invalidation in the user-disable trigger path and
   strengthened the integration test to assert the row is `delivering` before
   disable and the registry is revoked before checking the fenced row.

The OX-0004 migration checksum was recalculated from the corrected SQL and
updated consistently in both worker entrypoints and the integration manifest:
`a73547188472c36459dc52abe2064dbb81a0aa033733353b8a08f441e417dcfc`.

Current exact-HEAD validation on `f3aa43e5da98a8c93bfd470f01c54d943a8d00e7`:
- CI [#53239301453] — queued.
- W-4 TC/TX PostgreSQL acceptance [#53239301481] — in progress.
- W-3.1 [#53239301360] — in progress.
- Drift-check [#53239301482] — queued.
- UI audit [#53239301581] — queued.
- UI W-4 [#53239301411] — queued.

**No PASS is claimed for the corrected head.** The third finding remains
unverified until the strengthened PG16/PG17 tests complete. The initial failed
run is retained as evidence; no tests were weakened and the audit table remains
private. PR #180 remains open/unmerged and production worker remains disabled.
