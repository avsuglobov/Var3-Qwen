# SECURITY — OX-0004 audited dead-letter replay implementation — 2027-01-02

## Status

**IMPLEMENTATION COMMITTED / EXACT-HEAD ACCEPTANCE PENDING.**

- Work branch: `security/ASYNC-TENANT-ISOLATION-20270101`
- Latest checked work HEAD: `87e79a8508c61dd5aa9b8198609b6c3021694e62`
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
- `87e79a8508c61dd5aa9b8198609b6c3021694e62` — add replay CLI to required CI Python syntax validation.

## Validation

- The migration file's SHA-256 was recalculated and the same exact value,
  `1f1893a46d2824c559b7708c9dc569b109faba018bce9a6255dc1e97ec24b379`,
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
