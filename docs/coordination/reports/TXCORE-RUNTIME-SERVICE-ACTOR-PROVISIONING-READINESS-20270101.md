# TXCORE runtime and service-actor provisioning readiness

Date: 2027-01-01  
Status: **BLOCKED — preparation audit complete; no runtime activation or provisioning performed**

## Scope and branch state

- PR [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180): OPEN, UNMERGED.
- SECURITY branch `security/ASYNC-TENANT-ISOLATION-20270101`: `de19c07cb9958882cb30db6503e4764655703e42`. No source changes were made to this branch during this readiness check.
- CORE branch `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`: `5cb81606b75a33ef69f2d4dc428109c75d4eedc7`. No source changes were made to this branch during this readiness check.
- Coordination branch at inspection: `39214734f75b56c9b9da4f5bc22f7ebc96c99953`.
- No main update, merge, production/staging DDL, service identity creation, secret access, external dispatch, or customer data access.

## PR #180 acceptance evidence

On exact SECURITY SHA `de19c07cb9958882cb30db6503e4764655703e42`, GitHub returned 20/20 check-runs completed with conclusion SUCCESS. The six required workflows also completed successfully:

- CI #53136630735 — SUCCESS.
- W-3.1 Tenant PostgreSQL #53136630691 — SUCCESS.
- UI W-4 static acceptance #53136630757 — SUCCESS.
- Full UI audit #53136630693 — SUCCESS.
- W-4 TC/TX PostgreSQL acceptance #53136630682 — SUCCESS.
- Security drift-check #53136630771 — SUCCESS.

This closes the PR CI remediation gate only. It is not approval to merge or enable production runtime.

## Runtime preparation findings

### RUNTIME-01 — TXCORE runtime readiness probe does not cover OX extension (HIGH)

`web/lib/server/tx/pool.ts` correctly fails closed unless `AIWS_TXCORE_RUNTIME_ENABLED=true`, requires the dedicated `AIWS_TXCORE_DATABASE_URL`, and rejects unsafe LOGIN/migrator/BYPASSRLS/key-read configurations. It checks TC schema objects and RLS fences.

It does not currently verify:
- the exact OX migration journal entry/checksum and extension schema;
- existence and ownership/EXECUTE grants of `fn_outbox_claim`, `fn_outbox_authorize_delivery`, `fn_outbox_ack`, and `fn_outbox_fail`;
- the service actor registry and active actor bound to exactly one Tenant;
- that runtime configuration's actor/Tenant pair matches the signed Tenant TAC context.

Therefore the existing runtime gate is necessary but insufficient for enabling outbox delivery.

### PROVISION-01 — no explicit least-privilege provisioning command/principal (HIGH)

`infra/txcore/extensions/outbox_worker/README.md` describes manually inserting `app.outbox_service_actors` after provisioning an active `app.users` identity. OX-0001 revokes runtime/operator access to the registry and grants helper-role column access, but does not define a dedicated, auditable provisioning command/principal contract. The registry table owner is `aiws_migrator`; the web runtime role must never receive INSERT/UPDATE/DELETE access to this registry.

Before provisioning, define a controlled one-shot path (deployment/migration identity, audited caller identity, tenant/actor input validation, dry-run/preflight, idempotent conflict behavior, revoke path) and prove that `aiws_app` cannot invoke it.

### PROVISION-02 — service actor / membership concurrency invariant needs a serialized proof (HIGH, not yet reproduced)

In OX-0001, `fn_guard_outbox_service_actor()` checks for existing Tenant/Workspace memberships before registry insertion, while `fn_reject_service_actor_membership()` checks the registry before membership INSERT/UPDATE. The two trigger paths do not acquire a common per-actor lock or otherwise serialize these cross-table checks.

A concurrent registration and membership transaction could therefore be a write-skew risk under the normal READ COMMITTED isolation level. This is a risk finding pending a two-session PG16/PG17 reproduction, not a claim that a bypass has already been observed. Do not provision service actors until the invariant is protected and tested. Because OX-0001 is checksummed/forward-only, correct it with a new ordered OX migration rather than editing the applied migration.

Required proof: race both directions (registry insert vs Tenant membership insert; registry insert vs Workspace membership insert; membership user_id UPDATE vs registry insert), assert exactly one transaction can commit, and assert revocation never makes the actor eligible for membership.

### RUNTIME-02 — worker is a library, not an activated service (MEDIUM)

`web/lib/server/workers/outbox-worker.ts` exposes a Tenant-scoped batch and long-running loop with pre-dispatch authorization, claim-token fencing, retry and graceful shutdown. No dedicated process entrypoint, secret/key loader, one-Tenant worker configuration, health/readiness contract, scheduler/service unit, or concrete SMTP/webhook/workflow adapter is enabled. Do not start it from web request instrumentation or allow it to enumerate Tenants.

## CORE branch integration boundary

The current CORE branch contains the W-1 TC-0101…TC-0108 runner and a dedicated TXCORE pool, but does not contain the separate `infra/txcore/extensions/outbox_worker` OX package. The OX extension exists on SECURITY branch only. The W-1 runner explicitly accepts exactly TC-0101…TC-0108 and must remain unchanged. Do not append OX migrations to the W-1 registry or edit TC-0108/reference slices.

CORE branch currently has no exact-SHA workflow evidence for HEAD `5cb8160...`; prior green evidence on ancestor `26d5d91...` is not a pass for current HEAD.

## Safe implementation order

1. Keep TXCORE runtime disabled. Do not create a service actor yet.
2. Add OX-0002 (forward-only) to serialize actor registration against Tenant/Workspace membership writes; add a PG16/PG17 two-session race suite.
3. Add a dedicated, least-privilege service-actor provisioning/revocation command. Keep registry DML unavailable to `aiws_app`; do not create a new LOGIN/BYPASSRLS role.
4. Extend TXCORE runtime readiness checks to validate exact OX journal/checksum, function grants/owners, registry state, and a single configured actor/Tenant pair before accepting work.
5. Provision only a disposable PG test identity and one disposable Tenant. Verify audit, idempotent provisioning, revocation, user-disable, Tenant suspension and membership denial.
6. Only after those gates pass, wire one real domain route through TX-2 and the outbox. Then run the worker in an isolated disposable process with an injected test receiver; prove commit/replay/rollback, crash-after-effect-before-ACK receiver dedup, lease expiry, stale-token fencing, retry/dead-letter, shutdown and Tenant isolation on PG16/PG17.
7. Publish exact-SHA evidence before considering any production deployment; production/staging provisioning remains separately unauthorized.

## Validation performed

Read-only GitHub source/branch/PR/Actions inspection only. No tests or workflows were launched in this readiness check. No code paths or branch refs were changed. The only write for this milestone is this Coordination report and its status index update.

## Current decision

**BLOCKED** for service-actor provisioning, real-route wiring and worker activation until PROVISION-01/02 and RUNTIME-01 are closed with code and disposable PG16/PG17 evidence. The immediate next implementation unit is OX-0002 plus its concurrent membership/provisioning regression tests.
