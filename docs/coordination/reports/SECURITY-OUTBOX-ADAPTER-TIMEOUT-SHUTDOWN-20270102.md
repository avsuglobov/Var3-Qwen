# SECURITY — bounded Outbox adapter delivery and shutdown — 2027-01-02

## Status

**IN PROGRESS — implementation committed; exact-current-HEAD acceptance is running.**

- Work branch: `security/ASYNC-TENANT-ISOLATION-20270101`
- Current work HEAD: `f3c61c0d1c0514c3b0e39c5acbc5d4c068501d69`
- PR: [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180), open and unmerged.
- No production adapter or production worker was enabled.

## Implemented

- Added `web/lib/server/workers/outbox-adapter.ts`: typed adapter event contract; stable event UUID is the receiver idempotency key; bounded deadline; composed AbortSignal; typed timeout error.
- Integrated `deliverWithTimeout` into `outbox-worker.ts`. Default delivery deadline is 30 seconds; accepted range is 100..300000 ms. Timeout/shutdown rejects promptly and follows the existing token-fenced failure/retry path.
- Added unit coverage for successful invocation, UUID propagation, timeout abort, shutdown propagation, already-aborted shutdown and invalid deadline.
- Added PostgreSQL acceptance for a hung adapter: it must be aborted and the Outbox row must become retryable `failed` with `OutboxDeliveryTimeoutError`.
- Updated the OX worker README with adapter, timeout, cancellation, at-least-once and idempotency requirements.
- Existing acceptance already covers bounded retries/dead-letter, lease expiry/reclaim, stale-token ACK fencing, Tenant-control fencing and disposable process crash/replay.

## Commits

- `8e82880bcaaca9253529409e6fad43e0c3be9cf6` — adapter contract and timeout helper.
- `f998ca1df5c929db2f31c1de386b57dc74e223d7` — adapter unit tests.
- `3e9c18c06d0c0b12440a55e80494539489b12f0c` — worker integration.
- `ca034bbb359a3542de4c15cab0296b867e333ec1` — adapter documentation.
- `9cd27a1dba6d1ab1a1dec3bc8230deb9c676283b` — PostgreSQL timeout acceptance.
- `bd9952b229db66478f7d1e5345a7b2314ad70eff`, `8ea4681645cee8f86b33dbfad61e6650bcb83949`, `9b19ac50478a43f7b6dd0f78fb607798f6d1ab4c`, `25ef90008b06493411d2cfc333b5d2b9b99be837`, `f3c61c0d1c0514c3b0e39c5acbc5d4c068501d69` — lint corrections and final event-identity assertions.

## Validation evidence

Earlier exact-head run for intermediate SHA `9cd27a1`:
- TypeScript: SUCCESS.
- Complete Vitest suite: SUCCESS, including the new unit tests.
- ESLint: FAILED only on two unused test callback parameters; corrected in subsequent commits.
- PostgreSQL integration file was skipped in this non-disposable CI job; the dedicated live PostgreSQL workflow is required for the timeout acceptance.

Current exact HEAD `f3c61c0`:
- Drift-check [#53233435343](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233435343): **SUCCESS**.
- W-3.1 live Tenant integration [#53233435363](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233435363): **SUCCESS**.
- TC/TX acceptance [#53233435337](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233435337): **IN PROGRESS**.
- Full UI audit [#53233435295](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233435295): **IN PROGRESS**.
- CI [#53233435384](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233435384): **QUEUED**.
- UI/W-4 acceptance [#53233435381](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233435381): pending job allocation.

Do not mark this stage TESTED/VERIFIED until CI lint/type/unit/build and live PostgreSQL acceptance on the exact current SHA finish successfully. Do not claim PG16/PG17 acceptance from the current PG17-only runs.

## Safety and next action

- PR #180 remains open/unmerged.
- Disposable receiver remains test-only. No SMTP, webhook, Telegram or other external adapter was implemented or activated.
- Production worker remains disabled; no production DB/data/secrets/payments were touched.
- Next: finish exact-SHA lint/unit/build and dedicated PG16/PG17 acceptance; fix any failures; then record final job-level evidence. A separate reviewed OX migration/admin contract is still required before implementing explicit dead-letter replay; terminal dead rows are not manually reset by this stage.


## Final exact-HEAD acceptance — 2027-01-02

The previous pending labels are superseded by completed GitHub Actions on exact
HEAD `f3c61c0d1c0514c3b0e39c5acbc5d4c068501d69`:

- Full CI [#53233435384](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233435384): **SUCCESS**. Quality/unit/eval/production build, e2e security, W-4 entitlement outbox/projection, and all F-001 isolated PostgreSQL jobs passed; TXCORE cluster isolation passed on PG16 and PG17.
- Full UI audit [#53233435295](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233435295): **SUCCESS**.
- W-4 TC/TX acceptance [#53233435337](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233435337): **SUCCESS**.
- W-3.1 live Tenant integration [#53233435363](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233435363): **SUCCESS**.
- TXCORE drift-check [#53233435343](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233435343): **SUCCESS**.

PR #180 remains open and unmerged. Branch and PR head matched the exact SHA
above when checked. No production worker or external adapter was enabled.

## Next block — OX-0004 replay design

Added
[OX-0004 Dead-letter replay contract](https://github.com/avsuglobov/Var3-Qwen/blob/security/ASYNC-TENANT-ISOLATION-20270101/docs/security/OX-0004-DEAD-LETTER-REPLAY-CONTRACT-20270102.md)
on the SECURITY branch (design-only commit
[b26a2a6](https://github.com/avsuglobov/Var3-Qwen/commit/b26a2a66fcd0244934b53cd67ecfa9b17841a77f)).
It defines bounded replay generations, immutable audit/idempotency, operator
authorization, Tenant/control fencing, concurrency and PG16/PG17 acceptance.
No OX-0004 migration or replay runtime has been applied. Dead rows remain
terminal until implementation gates (canonical operator identity, audit source,
composite event key and function-owner privilege model) are verified.


## OX-0004 design refinement

Follow-up source review confirmed the existing OX-0003 administrative pattern:
dedicated NOLOGIN role membership is checked with `pg_has_role(session_user,...)`,
and SECURITY DEFINER records the actual database login principal. TC-0103
defines the Outbox event UUID as its primary key. The design now records these
as implementation constraints and calls out a coordinated update to both
worker readiness manifests when OX-0004 is introduced.

Updated design commit:
[3796be3](https://github.com/avsuglobov/Var3-Qwen/commit/3796be370510e80c89f09cefd31cd6470477d822).
Still design-only; no migration or runtime path exists.
