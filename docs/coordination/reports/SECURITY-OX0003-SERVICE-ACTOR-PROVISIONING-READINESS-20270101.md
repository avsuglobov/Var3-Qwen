# SECURITY — OX-0003 service-actor provisioning and worker readiness

Date: 2027-01-01  
Work branch: `security/ASYNC-TENANT-ISOLATION-20270101`  
Work branch HEAD: `f5ebacd58c40a0fc87b97281ed62463afaf9a238`  
PR: [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180), OPEN / UNMERGED  
Coordination baseline: `a83b2d5c926edc07192b443c52c741fa7b686003`  
Status: **IN PROGRESS — implementation committed; PG16/PG17 CI queued**

## Task and scope

Implement the next safe plan block after OX-0002: audited least-privilege service-actor provisioning/revocation and fail-closed worker readiness for the exact OX migration manifest, SQL function owners/grants, non-privileged app role and exact actor/Tenant binding.

No production/staging database, customer data, real service identity, secret, payment or production worker was touched. TXCORE runtime remains disabled. PR #180 remains unmerged.

## Implementation

Added forward-only migration `OX-0003-service-actor-admin-and-runtime-readiness.sql`.

- Creates `aiws_service_actor_admin` as NOLOGIN, NOSUPERUSER, NOBYPASSRLS, NOINHERIT group.
- Adds only schema USAGE and EXECUTE on two narrowly scoped SECURITY DEFINER APIs to the group; no direct registry DML, OX journal access, migrator membership or business-table grants.
- `fn_register_outbox_service_actor` and `fn_revoke_outbox_service_actor` require `session_user` to be a member of the admin group. They execute as the existing `aiws_rls_helper`, use the existing audited registry triggers, and store the authenticated DB principal together with the change reference.
- Registration takes the OX-0002 per-identity mutex, is idempotent for the same active actor/Tenant pair, and permanently rejects reassignment to another Tenant or reactivation after revocation.
- A unique index enforces one immutable Tenant binding per actor, including against concurrent or direct privileged inserts.
- No LOGIN provisioning principal is created by the migration. A DBA must separately provision a dedicated non-superuser/NOBYPASSRLS deployment login, grant it CONNECT and membership in the NOLOGIN admin group. The application and worker roles do not receive that membership.
- Added `service_actor_admin.py`, an environment-DSN CLI with `register` and `revoke` subcommands. It validates principal membership and role flags, explicitly SET ROLE to the admin group, and invokes only the two API functions; it never writes the registry directly.
- Added `fn_outbox_worker_readiness`. The app runtime receives only a boolean; the helper compares exact OX-0001..OX-0003 IDs, names and SHA-256 checksums against the compiled manifest, checks exact journal cardinality, worker function existence/ownership/EXECUTE rights, app/runtime role flags and the current TAC actor/Tenant/Workspace binding. Runtime has no direct registry or journal read.
- `deliverOutboxBatch` now calls the readiness gate before claiming any event. The worker's compiled manifest pins:
  - OX-0001: `9ba51ac28c1e33f62a1dcabee8b30c6196efc36d67a32655306a98ccb069b3f3`
  - OX-0002: `4202a86b7af5dd10a037f5354e0f6abb1570cbd6653cfc8a0d2f61be160d316e`
  - OX-0003: `880ba650c9203536761c37acf0e232c25006de92de0441c3c98d107addee6ec0`

## Tests and CI changes

- `test_migrate.py` now asserts ordered OX-0001..OX-0003, checksum presence, admin API, readiness and immutable single-Tenant index.
- Added `test_service_actor_admin.py` for UUID normalization, invalid UUID rejection and fail-closed missing DSN.
- Extended `txcore-outbox-worker.integration.test.ts`:
  - exact manifest returns ready; wrong actor and drifted checksum return false;
  - app role cannot read OX journal or service-actor registry;
  - direct registry SELECT/INSERT by admin principal is denied;
  - application role cannot execute admin registration;
  - authorized deployment principal can register/revoke via API;
  - same actor/Tenant registration is idempotent;
  - cross-Tenant reassignment fails;
  - audit records the authenticated database principal;
  - standalone Python CLI is exercised end-to-end using a disposable dedicated login.
- CI compiles the new CLI and discovers the added Python tests. The existing TXCORE matrix remains PostgreSQL 16 and 17 and executes the live integration suite on both.

## Changed files and commits

- `infra/txcore/extensions/outbox_worker/migrations/OX-0003-service-actor-admin-and-runtime-readiness.sql` — [1e09d80](https://github.com/avsuglobov/Var3-Qwen/commit/1e09d80cf3b7720a75ac749697279e357a47bfbe) (final migration bytes)
- `infra/txcore/extensions/outbox_worker/service_actor_admin.py` — [3cd122b](https://github.com/avsuglobov/Var3-Qwen/commit/3cd122b3feddffea6cbb65d59e76f48350f34ac5)
- `infra/txcore/extensions/outbox_worker/test_service_actor_admin.py` — [4407a45](https://github.com/avsuglobov/Var3-Qwen/commit/4407a45db68255e53fed36567d8b5c817ac9f45a)
- `infra/txcore/extensions/outbox_worker/test_migrate.py` — [290b43a](https://github.com/avsuglobov/Var3-Qwen/commit/290b43a6ef42c041096322ba37ea11893ba76df9)
- `web/lib/server/workers/outbox-worker.ts` — [17c256c](https://github.com/avsuglobov/Var3-Qwen/commit/17c256c007f73565ccb2343aba9cf7baa3e58d8b)
- `web/tests/txcore-outbox-worker.integration.test.ts` — [f5ebacd](https://github.com/avsuglobov/Var3-Qwen/commit/f5ebacd58c40a0fc87b97281ed62463afaf9a238)
- `.github/workflows/ci.yml` — [9c5b7d1](https://github.com/avsuglobov/Var3-Qwen/commit/9c5b7d13eb0480bc65165f80f2027856b6986e22)
- `infra/txcore/extensions/outbox_worker/README.md` — [5fc3d1f](https://github.com/avsuglobov/Var3-Qwen/commit/5fc3d1f49660e1b23e91075ff5cc1c963cb7561c)

## Exact-SHA Actions evidence

The final implementation HEAD `f5ebacd58c40a0fc87b97281ed62463afaf9a238` automatically triggered PR CI:

- [CI run #53153749243](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53153749243) — event `pull_request`, status **QUEUED** at the latest poll.
- The run contains TXCORE jobs:
  - [PostgreSQL 16 job 164598604521](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53153749243/job/164598604521) — QUEUED.
  - [PostgreSQL 17 job 164598604461](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53153749243/job/164598604461) — QUEUED.
- No OX-0003 test pass is claimed until both live PostgreSQL jobs complete successfully. The CI queue has not yet started those jobs.

## Findings, severity and remaining gates

- **PROVISION-01 / HIGH — implementation added; PG verification pending:** narrow admin role/API and CLI are in place. Must prove no direct registry DML, correct audit attribution, idempotent registration/revocation and cross-Tenant rejection on PG16/PG17.
- **RUNTIME-01 / HIGH — implementation added; PG verification pending:** worker now fails closed on OX manifest/checksum drift, function owner/grant drift, unsafe runtime role and actor/Tenant TAC mismatch. Must pass both PG matrix jobs before this gate can be closed.
- **Provisioner principal remains a deployment responsibility:** migration creates only a NOLOGIN group. A separate DBA-approved deployment LOGIN must be provisioned and granted CONNECT + group membership. No real principal was created.
- **Unique-index precondition:** if an existing registry already contains one actor under multiple Tenants, OX-0003 intentionally fails rather than silently choose or reassign a Tenant. Any such data requires a separately reviewed reconciliation before applying OX-0003.
- Worker process entrypoint/secret loader/health configuration and a real domain route/SMTP/webhook/workflow adapter remain unimplemented. No production delivery is enabled.
- Runtime remains disabled; no production or staging provisioning is authorized.

## Next actions

1. Inspect CI #53153749243 on exact HEAD; review both PostgreSQL 16 and 17 job logs and the actual Python CLI integration test.
2. Fix any SQL, permission, typecheck or integration failure on the existing SECURITY branch; repeat CI on the new exact SHA.
3. After both PG versions pass, close PROVISION-01 and RUNTIME-01 for the tested scope.
4. Proceed to one bounded real domain route and a dedicated disposable worker process; verify commit/replay/rollback, receiver dedup after crash-before-ACK, lease fencing, retry/dead-letter, shutdown and Tenant isolation on PG16/PG17. Keep production runtime disabled until those gates and separate deployment approval.

No merge or production/staging action is authorized by this milestone.


## OX-0003 permission correction and exact-SHA PG16/PG17 acceptance — 2027-01-01

The initial CI on `f5ebacd58c40a0fc87b97281ed62463afaf9a238` exposed `permission denied for schema txcore_extension` inside the readiness manifest query. The readiness check was changed to delegate journal comparison to `app.fn_outbox_journal_manifest_matches(jsonb)`, a narrow `SECURITY DEFINER` function owned by `aiws_migrator`. Only `aiws_rls_helper` receives EXECUTE; neither `aiws_app` nor the helper receives direct schema/table access through this path. The app-facing readiness function still returns only a boolean. The OX-0003 checksum manifest was refreshed to the exact migration bytes.

The integration setup now re-runs the extension migration bootstrap before the runtime checks, exercising the re-entrant journal/grant path. The expected `permission denied for schema txcore_extension` log entries from direct app-role attempts remain negative-test evidence; they are not readiness failures.

Exact current SECURITY branch HEAD: `a538691e4fa175bc9f67997ea5dd1a75d7d92064`.
PR [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180) remains OPEN / UNMERGED.

Exact-SHA CI run [#53156870255](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53156870255), event `pull_request`:
- PostgreSQL 16 TXCORE cluster isolation job [164608347246](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53156870255/job/164608347246): **SUCCESS**. Outbox worker integration 12/12; OX-0002 actor/membership race 2/2.
- PostgreSQL 17 TXCORE cluster isolation job [164608347008](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53156870255/job/164608347008): **SUCCESS**. Outbox worker integration 12/12; OX-0002 actor/membership race 2/2.
- Both logs include the intended direct-access denial for the runtime role; the OX-0003 manifest/readiness test and all outbox scenarios pass on both versions.
- Overall CI run was still IN_PROGRESS at the time of this report update; only the two task-specific PostgreSQL acceptance jobs are marked PASS. Other unrelated workflow gates remain pending.

Changed implementation commits:
- Migration permission/readiness correction: [5480f42](https://github.com/avsuglobov/Var3-Qwen/commit/5480f4247c7dfe8fb4abf30f3b612aabd2c7b005).
- Runtime/test manifest update: [f6a54c5](https://github.com/avsuglobov/Var3-Qwen/commit/f6a54c580a670ca262df1b37e4ec27537524699d), [1394f87](https://github.com/avsuglobov/Var3-Qwen/commit/1394f878be460504f7b1fdaaef8b2c28abdaa6dd).
- Follow-up re-bootstrap regression coverage and runner adjustment: current HEAD [a538691](https://github.com/avsuglobov/Var3-Qwen/commit/a538691e4fa175bc9f67997ea5dd1a75d7d92064).

**Acceptance:** OX-0003 provisioning/readiness integration scope is **PASS on PostgreSQL 16 and PostgreSQL 17** at exact HEAD `a538691e4fa175bc9f67997ea5dd1a75d7d92064`. This does not authorize runtime activation, production provisioning, external delivery, or PR merge. Runtime remains disabled; PR #180 remains open/unmerged.
