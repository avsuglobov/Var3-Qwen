# SECURITY — lifecycle writers, race conditions, revocation and event redelivery

Date: 2027-01-01 (UTC)
Status: **IN PROGRESS — CI FIX PUSHED, VALIDATION PENDING**
Repository: `avsuglobov/Var3-Qwen`
Work branch: `security/ASYNC-TENANT-ISOLATION-20270101`
PR: [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180) (open, not merged)
Initial branch HEAD: `4035bee08cd5a8991841f929d8f213f5c29a85f5`
Current branch HEAD at latest update: `2b8594b36ec54152a43590f054e3ac0f26526f63`

## Scope

Audit remaining Tenant lifecycle writers and add negative checks for concurrent provisioning/revocation, membership revocation, Platform Operator grant revocation, and duplicate/replayed event handling. No production/customer data, live payments, or secrets were accessed. No changes to `main`, no merge, no new branch or PR.

## Findings and remediation

### P1 — stale membership epoch accepted by an additional Workspace mutation writer

`provisionTenantWorkspace()` rechecked active Tenant Admin membership under row lock but did not require `tm.scope_generation_epoch = t.generation_epoch`. This was inconsistent with `provisionFirstTenantWorkspace()` and the durable request-context predicate. A stale membership could therefore reach the additional Workspace provisioning path.

**Fix:** commit [34ff1f4](https://github.com/avsuglobov/Var3-Qwen/commit/34ff1f49be1ba855e7e0c19ebb5b74cefd79d7af) adds the epoch equality predicate to the locked authorization query.

### P1 — membership writer did not persist the current Tenant epoch

`setTenantMembership()` locked the Tenant but did not read its generation epoch, and its membership INSERT/UPSERT relied on the schema default of 1. After activation advances a Tenant to epoch 2, a newly granted or reactivated membership could be immediately stale.

**Fix:** same commit [34ff1f4](https://github.com/avsuglobov/Var3-Qwen/commit/34ff1f49be1ba855e7e0c19ebb5b74cefd79d7af) reads `generation_epoch` under the Tenant row lock and writes it to `scope_generation_epoch` on both INSERT and conflict UPDATE.

### Event redelivery — NOT CLOSED

The legacy application event bus still uses fire-and-forget SMTP/webhook delivery and does not attach a durable external-event identity or transactional inbox receipt to each delivery. The due-checker has a persisted 20-hour task notification dedup window, but its secrets-file read/check/write is not a cross-process atomic claim. The repository's Transactional Core inbox/outbox architecture defines stronger idempotency/lease semantics, but this report does not treat the design or a separate SQL artifact as proof that the W-4 application lifecycle is wired to it.

This remains an explicit open finding. No false exactly-once or durable at-least-once guarantee is claimed. Next step is to map the active delivery entry points to the accepted inbox/outbox runtime and add replay/crash/lease-expiry tests at that boundary, without inventing a second delivery system in this branch.

## Changes on the work branch

- [34ff1f4](https://github.com/avsuglobov/Var3-Qwen/commit/34ff1f49be1ba855e7e0c19ebb5b74cefd79d7af) — lifecycle generation fencing and epoch-aware membership upsert.
- [bfa95ca](https://github.com/avsuglobov/Var3-Qwen/commit/bfa95ca901753ac31a12f1ea492c7d0db17d510f) — unit assertions for current-epoch membership writes and stale-epoch Workspace provisioning denial.
- [adcc86b](https://github.com/avsuglobov/Var3-Qwen/commit/adcc86b16a1977be28f7482ca89f4e261c7defc2) — PostgreSQL integration test for member revocation taking effect on the next request and for revoked Platform Operator grant denial.
- [d0714f5](https://github.com/avsuglobov/Var3-Qwen/commit/d0714f5f4fff21bc71ad8e1adbf8c0252f58001d) — PostgreSQL integration test for Workspace provisioning racing Tenant Admin revocation.
- [bb9e8fa](https://github.com/avsuglobov/Var3-Qwen/commit/bb9e8fa3931c3e60094da5fb3e690aacf84e65a0) — final test branch head for this checkpoint.

## CI failure analysis and correction

At `bb9e8fa3931c3e60094da5fb3e690aacf84e65a0`, four workflow executions reported the same assertion failure (two PostgreSQL versions across CI and W-4 acceptance), not four distinct lifecycle defects. The failing assertion compared PostgreSQL `int8` `version` as numeric `2`, while the configured node-postgres parser returned the value as string `"2"`. Logs showed the persisted row was otherwise correct: `status = 'revoked'`, `scope_generation_epoch = '2'`, `version = '2'`. The concurrent provisioning/revocation test passed.

**Correction:** [2b8594b](https://github.com/avsuglobov/Var3-Qwen/commit/2b8594b36ec54152a43590f054e3ac0f26526f63) changes only the test expectation to the actual PostgreSQL driver type; it does not weaken the revocation assertion or change production behavior.

Exact-SHA validation for `2b8594b36ec54152a43590f054e3ac0f26526f63` was queued at report update:
- [CI push #53095975486](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53095975486) — QUEUED.
- [CORE hosted E2E push #53095975536](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53095975536) — QUEUED.
- W-4 TC/TX PostgreSQL acceptance is expected from PR validation and must be inspected at the exact head; no PASS claim is made yet.

## Lifecycle writer audit notes

- Registration: per-account `pg_advisory_xact_lock`, existing active Tenant Admin lookup, atomic Tenant + membership + audit transaction; concurrent duplicate-registration CI proof still to be confirmed on the current SHA.
- Activation: Platform Operator grant is locked `FOR SHARE`; Tenant and memberships are locked `FOR UPDATE`; status transition is conditional on pending state and generation epoch; membership epochs and audit update in the same transaction. Existing PostgreSQL integration covers two simultaneous activation attempts with exactly one success.
- First Workspace: active Tenant Admin lookup checks epoch equality under row lock; approved mapping, Workspace membership and audit are created atomically; existing integration covers concurrent retry returning one Workspace.
- Control-plane membership writer: now persists current Tenant epoch; Tenant row lock serializes membership updates; last active Tenant Admin cannot be removed.
- Additional Workspace writer: now checks epoch equality under Tenant/membership row locks.
- Tenant status and Workspace mapping writers were reviewed for transaction/audit boundaries; complete concurrent suspension/activation ordering proof remains part of the pending CI review.

## Tests and hosted evidence

No local shell/test command was run in this connector-only execution. GitHub Actions was triggered automatically by the branch commits.

At exact branch HEAD `bb9e8fa3931c3e60094da5fb3e690aacf84e65a0`:
- [CORE hosted end-to-end push #53093332493](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53093332493) — PENDING at report time.
- [CI push #53093332537](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53093332537) — QUEUED at report time.
- OFQ contract workflows #53093332507, #53093332516, #53093332532, #53093332526 and #53093332527 — QUEUED; not direct evidence for this lifecycle task.
- PR validation runs started on earlier intermediate SHAs and are not accepted as exact-head evidence.

Acceptance commands expected from the workflow:
- `npm run check` / Vitest unit suite;
- `tenant-lifecycle-postgres.integration.test.ts` with `AIWS_PG_LIVE_REQUIRED=1` on PostgreSQL 16 and 17;
- required CORE hosted E2E and Tenant HTTP acceptance matrix;
- W-4 TC/TX PostgreSQL acceptance where triggered.

## Open findings / next actions

1. Inspect exact-SHA workflow jobs and logs; fix any failures and wait for both PostgreSQL versions.
2. Confirm current-SHA integration proves concurrent Workspace provisioning/revocation, member revocation, and operator grant revocation.
3. Add a dedicated duplicate-registration race test if the existing integration proof is insufficient.
4. Trace event producer → durable inbox/outbox → worker claim → domain apply → outbox delivery, and prove duplicate delivery, crash after commit/before ack, lease expiry, and worker restart. Until then, event redelivery remains OPEN.
5. Review Tenant suspension/activation race semantics and ensure stale access is not restored contrary to the intended revocation contract.
6. Publish a separate dated PASS/BLOCKED report only after exact-SHA evidence is inspected; do not overwrite earlier reports.



## Follow-up: duplicate-registration race and event-delivery boundary

Work branch advanced after the previously validated checkpoint:
- [8b18444](https://github.com/avsuglobov/Var3-Qwen/commit/8b1844454a644ab8010fcfac2d08df5282dbcefe) adds a PostgreSQL live-integration race test for two simultaneous first-Tenant registrations by the same account. Acceptance requires one Tenant/Admin pair, one registration audit row, identical returned Tenant IDs, and exactly one replay result.
- New branch HEAD: `8b1844454a644ab8010fcfac2d08df5282dbcefe` (parent `2b8594b36ec54152a43590f054e3ac0f26526f63`).
- The prior exact-SHA suite at `2b8594b36ec54152a43590f054e3ac0f26526f63` completed successfully: CI #53095979651, CORE hosted E2E #53095979671, W-4 TC/TX PostgreSQL PG16/PG17 #53095979675, W-0.1 migrations #53095979667, UI audit #53095979678. This evidence predates the new test commit.
- No workflow run was returned for the new SHA `8b1844454a644ab8010fcfac2d08df5282dbcefe` on either push or pull_request event at the time of this report update. Therefore the added integration test is committed but NOT YET TESTED by hosted CI. Do not infer success from the previous SHA.

### Event delivery audit — confirmed legacy boundary gap

Read-only trace on the working branch confirms:
1. `web/lib/server/events/bus.ts::emitEvent` persists only the bell notification to the application store. SMTP is started with `void notifyEvent(...)`; webhook delivery is started with `void deliverWebhooks(...)`; workflow rules are also fire-and-forget. No durable external delivery row, event UUID, inbox receipt, retry schedule, claim token, or ACK is attached to these dispatches.
2. `web/lib/server/notify/index.ts::notifyEvent` performs SMTP inline only within its own promise and returns false on failure; callers generally discard the promise. A process exit or request completion can leave delivery unconfirmed with no replay record.
3. `deliverWebhooks` uses Promise.allSettled and stores only a last-error snapshot in secrets. It has no durable per-event/per-destination identity, retry queue, or receiver deduplication key. HMAC authenticates payloads but does not make delivery idempotent.
4. Multiple production call sites intentionally use `void emitEvent` after domain writes (AI reply, document summary, lead creation/import, integrations, mail/Telegram, CRM, workflow-related events). This is not a transactional outbox: the domain write may commit while event dispatch is lost.
5. `web/lib/server/events/due-checker.ts` stores `taskDueNotified` in a secrets-file read/modify/write map. It writes the dedup marker after `emitEvent` returns, not after a durable delivery receipt; concurrent instances can race on the same marker and produce duplicate notifications, while failures in bell persistence or external delivery are not retried from a durable queue.

**Finding EVT-DELIVERY-01 — HIGH:** the legacy application event bus does not provide durable at-least-once delivery or exactly-once effects. Loss after domain commit and duplicate external effects remain possible. No exactly-once claim is permitted.

**Finding EVT-DUE-02 — HIGH:** due-checker deduplication is process/file based rather than a database atomic claim. It is not safe to treat as a cluster-wide deduplication guarantee under multiple instances.

**Disposition:** do not retrofit an ad-hoc queue in this tenant-isolation branch. The repository's Transactional Core inbox/outbox design specifies transactional event insertion, claim/lease/token fencing, conditional ACK, retry/dead-letter and idempotent receivers, but this audit has not established that the legacy application event producers are migrated to that runtime. The safe next implementation is a separately scoped migration slice: add event identity and transactional outbox writes at a bounded set of domain mutation boundaries, then worker claim/lease/retry and idempotent delivery receipts; test crash-after-effect-before-ACK, lease expiry/stale worker, concurrent claims, duplicate inbound event and restart. Keep legacy notifications visibly best-effort until migrated.

## Current status

**IN PROGRESS.** Tenant lifecycle changes through `2b8594b` passed the exact-SHA hosted matrix listed above. Duplicate-registration race test was added in `8b18444`, but has no hosted execution evidence yet. Event redelivery/replay remains OPEN with HIGH findings EVT-DELIVERY-01 and EVT-DUE-02. AUDIT-008/009 are not closed by this report.


## CI scheduling confirmation for the new registration-race test

GitHub subsequently registered exact-SHA runs for `8b1844454a644ab8010fcfac2d08df5282dbcefe`:
- [CI PR #53098326848](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326848) — queued; includes the PostgreSQL 16/17 lifecycle integration job.
- [CORE hosted E2E PR #53098326832](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326832) — queued; includes real-HTTP Tenant acceptance on PostgreSQL 16 and 17.
- [W-4 TC/TX acceptance #53098326912](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326912) — queued, PG16 and PG17.
- [W-0.1 migrations #53098326839](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326839) — queued/running matrix.
- [UI audit #53098326834](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326834) — queued.
- Push CI #53098323407 and CORE hosted E2E #53098323358 also registered; these are supplementary to the PR validations.

Job API confirms the exact-SHA CI run contains `F-001 isolated PostgreSQL — tenant-lifecycle` (job `164425308862`); W-4 acceptance contains PG16 job `164425308688` and PG17 job `164425308541`. All are queued at this check. Hosted validation remains pending, not PASS.
