# SECURITY — lifecycle writers, race conditions, revocation and event redelivery

Date: 2027-01-01 (UTC)
Status: **IN PROGRESS**
Repository: `avsuglobov/Var3-Qwen`
Work branch: `security/ASYNC-TENANT-ISOLATION-20270101`
PR: [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180) (open, not merged)
Initial branch HEAD: `4035bee08cd5a8991841f929d8f213f5c29a85f5`
Current branch HEAD at report time: `bb9e8fa3931c3e60094da5fb3e690aacf84e65a0`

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

