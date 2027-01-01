# SECURITY — disposable Outbox process and crash/replay acceptance

Date: 2027-01-01  
Working branch: `security/ASYNC-TENANT-ISOLATION-20270101`  
Current working HEAD: `0a04a70d431f5d9f417241f4228f167050f54459`  
PR: [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180), OPEN / UNMERGED  
Status: IMPLEMENTED; PostgreSQL crash/replay acceptance IN PROGRESS

## Scope

The existing `createContactWithOutbox()` TX-2 producer remains the bounded domain route. This stage adds a separate disposable worker process and a true process-boundary crash/restart test. It does not add SMTP, webhook, Telegram, or workflow delivery adapters and does not activate a production worker.

## Changes

- `web/scripts/outbox-worker-disposable.mjs`: dedicated Node process entrypoint, test-environment-only guard, fixed receiver-dedup table, Tenant-scoped TAC assertion per DB transaction, OX readiness check, claim/authorize/ACK path, and no external side effects.
- Keyring loading validates owner-only 0600 permissions, regular single-link file, no-follow open, descriptor identity/ownership/mode/size, exact key record shape and test-only key ID. Key material is zeroed in process memory.
- `web/tests/txcore-outbox-worker.integration.test.ts`: child-process test commits receiver dedup by event UUID, terminates with exit code 86 before ACK, expires the lease, restarts a new process, and asserts exactly one receiver-side row, two delivery attempts and final `delivered` state.
- `web/package.json`: guarded `outbox:disposable` command.
- `infra/txcore/extensions/outbox_worker/README.md`: disposable process, guard, and crash/replay protocol documented.

## Commits

- [4096394](https://github.com/avsuglobov/Var3-Qwen/commit/4096394f1aa1897b131b43ed00cb5f4dc259db83) — disposable process entrypoint.
- [b83ef28](https://github.com/avsuglobov/Var3-Qwen/commit/b83ef28033dc536501426811e37d51115c76ee8f) — process crash/replay integration test.
- [12680ad](https://github.com/avsuglobov/Var3-Qwen/commit/12680ad606e0c87edc353fec3f3b2a011b23bb0b) — guarded npm command.
- [0f98f84](https://github.com/avsuglobov/Var3-Qwen/commit/0f98f845d0e978414eb5c070655926a3a6fb1e7a) — TAC session cleanup before pool release.
- [1365fff](https://github.com/avsuglobov/Var3-Qwen/commit/1365fff2a77d12f8745d795de3696ef644093673) — process acceptance documentation.
- [408081a](https://github.com/avsuglobov/Var3-Qwen/commit/408081a265aa0a93444b58837b778497e45ed866) — assert actual OX `delivering` state in crash window.
- [bb3f388](https://github.com/avsuglobov/Var3-Qwen/commit/bb3f388e372502b42368c7e0768425f09eb8f713) — harden keyring descriptor validation.
- [0a04a70](https://github.com/avsuglobov/Var3-Qwen/commit/0a04a70d431f5d9f417241f4228f167050f54459) — give the crash/replay test a fresh service actor because an earlier negative test intentionally revokes the primary actor.

## Validation

Current SECURITY HEAD: `0a04a70d431f5d9f417241f4228f167050f54459`.

Exact-current-HEAD workflows:
- [Full CI #53160474445](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474445): active/queued. The authoritative OX integration jobs are PG16 [164619665620](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474445/job/164619665620) and PG17 [164619665571](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474445/job/164619665571); both are QUEUED at this report timestamp. These run the OX migration and live `txcore-outbox-worker.integration.test.ts` on their own disposable database.
- [W-4 TC/TX acceptance #53160474454](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474454), PG17 job [164619665940](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474454/job/164619665940): QUEUED.
- [W-3.1 integration #53160474467](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474467), job [164619665466](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474467/job/164619665466): IN PROGRESS.
- [Transactional Core drift-check #53160474659](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474659), job [164619666351](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474659/job/164619666351): IN PROGRESS.
- [UI type/lint/unit/build acceptance #53160474468](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474468), job [164619665399](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474468/job/164619665399): IN PROGRESS. A prior-SHA run #53160130420 completed TypeScript, ESLint, full Vitest, focused Workspace tests, color checks and production build successfully; it is not substituted for current-HEAD validation.
- [UI audit #53160474492](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474492), job [164619824045](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474492/job/164619824045): IN PROGRESS.

Prior SHA `bb3f388e...` W-4 TC/TX acceptance, W-3.1 and drift-check passed, but those results are explicitly not counted as exact-current-HEAD acceptance after the test-only actor-order correction. Earlier OX-0003 PG16/PG17 success on SHA `a538691e...` also does not substitute for the new process crash/replay test.

Do not mark crash/replay PG16/PG17 PASS until both exact-current-HEAD TXCORE jobs finish and their logs show the new process test passing.

## Safety and blockers

The disposable process has no production adapters and requires both `AIWS_OUTBOX_DISPOSABLE=1` and `AIWS_TAC_ENV=test`. Its receiver write is restricted to the fixed disposable integration table. No production/staging database, customer data, real service actor, production key, or external delivery was used. Production worker remains disabled. PR #180 remains open and unmerged.

Remaining action: inspect exact-SHA CI PG16/PG17 job logs and complete the report with their final conclusions; diagnose/fix only on the existing SECURITY branch if either job fails.

## First live PG16/PG17 result and diagnostic follow-up

The first live OX integration run on SHA `0a04a70d431f5d9f417241f4228f167050f54459` exposed one failure in the new child-process test on both PostgreSQL versions:
- PG17 job [164619665571](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474445/job/164619665571)
- PG16 job [164619665620](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474445/job/164619665620)

In each job, the preceding 12 Outbox integration tests passed; the new process test failed because the child exited with status 1 instead of the injected crash exit code 86. This is a real test failure, not a PASS. The child stderr had been captured by `execFileSync` but the assertion omitted it from the test output. Follow-up [71547fb](https://github.com/avsuglobov/Var3-Qwen/commit/71547fb6b58f297a39a7edecbac71607f92651d7) now emits the child status and stderr when the crash point is not reached.

Latest SECURITY HEAD: `71547fb6b58f297a39a7edecbac71607f92651d7`. Exact-SHA CI [#53160711762](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160711762) is running; PG17 job [164620413153](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160711762/job/164620413153) and PG16 job [164620413261](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160711762/job/164620413261) are in progress. Root cause is not yet confirmed; inspect the emitted child diagnostic before changing worker behavior.

## Root cause and isolated-tenant correction

The child stderr from both PG17 [job 164620413153](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160711762/job/164620413153) and PG16 [job 164620413261](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160711762/job/164620413261) identified the same fixture issue: the worker correctly claimed an older pending event in the shared test Tenant, whose event type was not `contact.created`; the disposable receiver then rejected it. This was not a TAC, keyring, grant or SQL readiness failure.

Correction [71d28a4](https://github.com/avsuglobov/Var3-Qwen/commit/71d28a4ccdf878238509e6830e0991c118a7dbd5) gives the process test its own disposable Tenant, active tenant-control row, dedicated service actor and one test event. This removes cross-test queue interference while preserving the production worker's normal tenant-wide claim semantics. Latest SECURITY HEAD is `71d28a4ccdf878238509e6830e0991c118a7dbd5`; exact-SHA PG16/PG17 rerun is pending.
