# SECURITY — durable outbox hardening and PG16/PG17 matrix pending

**Date:** 2027-01-01  
**Status:** IN PROGRESS — implementation hardened; exact-SHA acceptance queued  
**Work branch:** `security/ASYNC-TENANT-ISOLATION-20270101`  
**Current HEAD:** `69ccae1373832d271a0457afc51dc7925b7c8fa0`  
**Previous implementation milestone:** `09c3f974272b136964c0c3e8e8cff3d09ae2a8a2`  
**PR:** [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180), open/unmerged.

## 1. Hardening completed since the implementation milestone

- Worker SECURITY DEFINER functions, audit triggers and claim-invalidation triggers are owned by the existing `aiws_rls_helper`; no new privileged/login/BYPASSRLS role.
- Claim authorization, ACK and failure now require `lease_until > statement_timestamp()`, not merely a matching token. The bounded expired-lease reaper uses `FOR UPDATE SKIP LOCKED` and processes at most the batch limit.
- Retry exponent is capped before exponentiation; retry remains bounded at 30 seconds initially and 15 minutes maximum.
- Service-user disable permanently revokes its registry entries; registry audit and claim invalidation occur in the same transaction. Re-enabling the user does not reactivate the service actor.
- Tenant suspension/closure and Tenant-control deactivation invalidate in-flight claims. Reactivating Tenant control permits safe retry of failed rows.
- Service actor registration requires an active user, active Tenant and active Tenant-control fence, and rejects any existing Tenant or Workspace membership. Future membership INSERT/UPDATE remains blocked even after registry revocation.
- Worker loop supports idle/error backoff, graceful shutdown, claim release before dispatch and AbortSignal propagation to delivery handlers.
- First producer now explicitly requires a verified Workspace TAC and follows canonical TB-T02 namespace `crm.contacts.create` / event `contact.created`.
- Crash-window replay test now uses a durable disposable receiver-dedup table keyed by event UUID; it asserts one external effect after lease expiry/replay and stale ACK.
- Migration runner now requires an isolated cluster superuser, verifies all schema prerequisites, owns its separate journal schema as `aiws_migrator`, and bounds DDL lock/statement waits (5s/60s).
- Reviewed and cleaned the extension SQL: one definition per function/trigger, complete PL/pgSQL dollar delimiters, qualified PL/pgSQL claim-reaper columns. TC-0101…TC-0108 and W-1 runner remain unchanged.

## 2. Expanded disposable integration coverage

The extension test suite now includes:
- active/revoked service actor and automatic permanent revocation on user disable;
- existing and future Tenant/Workspace membership denial;
- cross-Tenant SELECT and claim denial;
- denial of unrelated business/control-plane tables and registry reads;
- direct runtime UPDATE denial;
- concurrent SKIP LOCKED claims;
- expired lease denial before re-claim, fresh-token reclaim and stale ACK fencing;
- durable receiver deduplication after side effect before ACK;
- retry backoff bounds and dead-letter on max attempts;
- Tenant-control deactivation claim invalidation and safe reclaim after reactivation;
- Tenant Admin/service actor revocation invalidation and audit;
- TX-2 contact commit/replay/rollback, stable outbox UUID and exactly one operation receipt.

## 3. Exact-SHA Actions evidence

Current branch SHA: `69ccae1373832d271a0457afc51dc7925b7c8fa0`.

All listed runs were queued/pending at the last poll; no PASS is claimed:

- [CI #53108117785](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53108117785) — PG16 TXCORE job `164455774192`, PG17 TXCORE job `164455774400`, both QUEUED.
- [W-4 TC/TX acceptance #53108117832](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53108117832) — PG17 job `164455774033`, PG16 job `164455774337`, both QUEUED.
- [W-0.1 migrations #53108117784](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53108117784) — PG16/PG17 migration and tenancy/reliability/blob-GC matrix QUEUED.
- [CORE hosted E2E #53108117822](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53108117822) — PENDING.
- [UI audit #53108117772](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53108117772) — QUEUED.
- [Transactional Core security drift-check #53108117863](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53108117863) — QUEUED.

CI step applies TC-0101…TC-0108 and W4 prerequisites to a job-local disposable PostgreSQL cluster, runs the separate OX runner twice plus `--list`, then runs both the existing TXCORE PostgreSQL suite and `txcore-outbox-worker.integration.test.ts` with extension acceptance required. PG16 and PG17 run as separate matrix jobs.

## 4. Remaining scope / findings

- Legacy fire-and-forget `emitEvent` producers remain unmigrated. The new `crm.contacts.create` command is one bounded TX-2 producer slice; it is not evidence that the legacy call graph is durable.
- The worker exposes a batch API and long-running loop with an injected callback. Concrete SMTP/webhook/workflow adapters and deployment scheduler/entrypoint are not enabled.
- External delivery remains at-least-once. A side effect already started cannot be retroactively cancelled; receivers must durably deduplicate the stable event UUID. Exactly-once external effects are not claimed.
- No local PG16/PG17 execution was available in this milestone; GitHub Actions is the required execution evidence and is still queued.

## 5. Next actions

1. Poll the exact-SHA CI TXCORE PG16/PG17 jobs and inspect logs/artifacts; fix all failures and rerun on the new exact SHA.
2. Confirm W-4 and W-0.1 matrices, security drift-check and hosted E2E independently.
3. After PG matrix PASS, wire a dedicated process entrypoint and concrete delivery adapter behind an approved handler contract.
4. Migrate remaining legacy producers individually, each with domain write + outbox insert in the same TX-2 and crash/replay tests.
5. Keep PR #180 open/unmerged pending review and explicit merge authorization.

## 6. Safety

No `main` changes, merge, force-push, production/staging DDL, service identity provisioning, customer data, secrets, live external dispatch, payments or production deployment.
