# P0-F — Legacy Snapshot Cutover Execution Record

**Date:** 2027-01-02  
**Canonical integration target:** `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`  
**Execution branch:** `core/P0-F-LEGACY-CUTOVER-20270102`  
**Status:** F1 baseline inventory recorded; F2–F10 remain blocked/not accepted. This record is not a claim that the cutover is complete.

## Executive result

The repository contains two distinct persistence mechanisms which must not be conflated:

1. P0-E `web/lib/server/storage/authoritative.ts` provides durable PostgreSQL storage primitives for operations, CAS documents, blobs and search outbox.
2. The application-wide target architecture is Transactional Core: `web/lib/server/tx/tm.ts` (`executeCommand`) using the dedicated `AIWS_TXCORE_DATABASE_URL` pool, verified Tenant/Workspace context, TAC and RLS.

The v1.0.1 application migration map explicitly assigns application mutations to `executeCommand`, keeps the snapshot engine as a temporary legacy reader, and removes it only at W-10. Therefore, replacing route writes with P0-E's lower-level storage interface would bypass the approved command/TAC/RLS boundary and is not an acceptable shortcut.

## F1 — route and persistence inventory

### Confirmed application-level legacy path

- `web/lib/server/store.ts` imports and instantiates `createLocalApi` for the default workspace and every named workspace.
- The adapter still exposes the synchronous `StorageLike` snapshot contract.
- `withFaults()` persists writes to the driver and invokes search synchronization on snapshot writes.
- `createSearchSync()` uses process-local `globalThis` maps and a 150 ms timer, then rebuilds the whole search index from a parsed snapshot.
- `getAuthoritativeStorage()` exists, but this alone does not move application routes onto the Transactional Core command boundary.
- `web/lib/server/storage/postgres.ts` still has a process-local KV/blob/search mirror and write-behind queue. It rejects startup when `AIWS_PG_MULTI_PROCESS=1` while legacy snapshot mutations remain active.

### Confirmed target Transactional Core path

- `web/lib/server/tx/tm.ts` implements `executeCommand()` with TX-1/TX-2, idempotency registration, TAC establishment, tenant/workspace fencing, receipts, audit and outbox.
- `web/lib/server/tx/pool.ts` uses a separate dedicated `AIWS_TXCORE_DATABASE_URL` pool and fails closed unless `AIWS_TXCORE_RUNTIME_ENABLED=true`.
- `web/lib/server/tenant-context.ts` resolves durable Tenant/Workspace authorization from PostgreSQL on each request.
- Existing W-4 review and `web/tests/txcore-postgres.integration.test.ts` provide evidence for infrastructure/runtime boundary tests, not evidence that all application route namespaces have been cut over.

### Domain and persistence families in scope

| Domain / family | Required target | Status |
|---|---|---|
| CRM, leads, contacts | CommandSpec + app tables + backfill/parity | Not accepted |
| Conversations, messages, channels | CommandSpec + app tables + inbox/outbox where applicable | Not accepted |
| Calendar, tasks, workflows | CommandSpec + app tables + worker-safe processing | Not accepted |
| Documents, approvals, courses, knowledge | CommandSpec + app tables + attachment ownership | Not accepted |
| Preferences, company settings, data administration | Explicit command/read adapters; import/reset must be fenced | Not accepted |
| Integrations and billing projections | Dedicated command namespaces, transactional ledger/projections | Not accepted |
| Attachments/blobs | TC-0409, SHA-256 verification, owner-reference parity, grace-period GC | Not accepted |
| Search | TC-0701 source backfill, outbox projection, checkpoint/checksum, reader switch | Not accepted |
| Legacy snapshots | TC-0410 read-only snapshot archive; TC-0801/0802 retirement | Not accepted |

The repository's Transaction Boundary Catalog enumerates the direct SQL and snapshot/write-behind paths (WP-21 onward); the migration plan defines TC-0401…TC-0411, TC-0701 and TC-0801/0802. These are implementation dependencies, not completed acceptance merely because the plans or schema files exist.

## F2–F6 — business-domain cutover

**Blocked / not accepted.** No route-by-route evidence was found in this execution proving that all mutation handlers in the CRM, conversations/channels, calendar/tasks/workflows, documents/knowledge/courses, settings, integrations and billing families call `executeCommand` with a server-resolved context and stable idempotency key. No route namespace may be declared migrated based on the presence of the Transaction Manager alone.

Required acceptance per route: payload validation; server-derived actor/tenant/workspace; permission check; CommandSpec namespace; idempotency key and request-hash conflict; transactional audit/outbox as required; DB receipt after COMMIT; replay/conflict/busy semantics; negative cross-tenant/RLS tests; existing REST/e2e contract regression.

## F7 — attachments

**Blocked / not accepted.** The legacy `attachments.ts` extracts and hydrates blobs from snapshot fields (conversations, email and Telegram). That compatibility helper is not proof of TC-0409 completion. No accepted evidence was found here for a complete DOCUMENTS base64 backfill, SHA-256 verification, message/document owner-reference parity, dual-read comparison, or safe retirement of snapshot-based blob references.

## F8 — search

**Blocked / not accepted.** `store.ts` still schedules process-local full-index rebuilds after snapshot writes. The P0-E transactional outbox/projection primitives do not establish that all source domains emit the required events, that TC-0701 backfill/checkpoint is complete, or that all search readers have switched to the authoritative projection.

## F9 — legacy retirement

**Blocked by design.** Do not remove `createLocalApi`, `StorageLike`, legacy reads, write-behind mirrors, snapshot imports, compatibility endpoints, or legacy blob/search paths until every domain has passed parity and rollback acceptance. TC-0801/0802 and the documented 30-day/operational gates remain prerequisites.

## F10 — multi-process and full acceptance

**Blocked / not run in this execution.** `AIWS_PG_MULTI_PROCESS=1` must remain fail-closed until no application mutation can reach the legacy snapshot path. This task did not provision or connect to a staging/production Transaction Core database, did not enable the dedicated runtime, did not execute route-wide PostgreSQL 16/17 regressions, and did not run backup/WAL/PITR restore acceptance. No deployment or secret/principal provisioning was performed.

## Required continuation order

1. Build an executable route-to-command registry from every `app/api/**/route.ts`, server action and scheduled/webhook worker; classify each handler as read, mutation, mixed, or direct SQL/file mutation.
2. Add the missing command/read adapters and migrate one vertical at a time, starting with CRM/leads/contacts; preserve REST contracts and gate each namespace.
3. Migrate remaining domains in dependency order: conversations/channels; calendar/tasks/workflows; documents/knowledge/courses; settings/data administration; integrations/billing.
4. Execute TC-0409 attachment backfill and TC-0701 search backfill with row counts, canonical SHA-256 checksums, owner-reference parity and dual-read comparisons.
5. Switch all readers, prove zero legacy writes and satisfy rollback/observation windows.
6. Apply TC-0801/0802 retirement only after acceptance; remove legacy snapshot and process-local mirrors.
7. Run complete tenant-isolation, W-4, TX-core, PostgreSQL 16/17, multi-process, worker and restore suites. Only then consider lifting the multi-process fail-closed guard.

## Safety decision

No application data path was force-switched, no legacy guard was weakened, no database migration or destructive cleanup was run, and no production deployment was attempted. The next safe code change is the route-to-command registry plus a single CRM vertical cutover with its integration tests—not a bulk rewrite of every route without command contracts and acceptance evidence.


## Coordination plan and Stage 1 implementation update (2027-01-02)

The four-stage execution plan is recorded in `docs/coordination/reports/CORE-P0-F-FOUR-STAGE-EXECUTION-PLAN-20270102.md`. Stage 1 implementation has begun:

- Added `scripts/txcore-route-registry.mjs`, a deterministic scanner for API route handlers, `use server` action files, and likely worker/webhook/cron/queue files.
- Added `npm run txcore:registry` and `npm run txcore:registry:json` entry points.
- Repository tree inspection at the current baseline found 128 `web/app/api/**/route.ts` handlers. This is a path count, not yet a runtime registry output or proof of coverage for server actions/workers.
- The scanner classifies method surface, likely mutation, domain, `executeCommand` usage and legacy/direct persistence indicators. Its statuses are deliberately review-required/unverified; it does not mark a handler migrated merely because a token is present.

**Stage 1 status remains IN PROGRESS.** The script has been committed to the execution branch but has not yet been executed in a checked-out runtime or validated by CI. Therefore no registry coverage percentage or CI PASS is claimed. Next work is to run it in CI, correct scanner false positives/negatives, add deterministic fixtures/tests, and establish an explicit reviewed route/action/worker manifest before Stage 2 CRM cutover.


### Stage 1 follow-up

- Added `scripts/txcore-route-registry.test.mjs` with isolated fixture coverage for API route discovery, HTTP method extraction, `use server` file discovery, worker candidate discovery, domain tagging and command marker classification.
- Added `npm run txcore:registry:test`.
- The test has been authored but could not be executed in this environment; no passing test or CI result is claimed. The registry implementation remains subject to runtime validation and scanner hardening.


### Stage 1 acceptance and Stage 2 CRM start (2027-01-02)

- Registry CI PASS: run [53268220058](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53268220058), exact SHA `1359a9fc62befb905eacc3c59428a89f975dd5ec`. Fixture tests and full inventory artifact generation passed.
- 128 API route handler files are present in the repository tree and are enumerated by the scanner. Semantic completeness for every server action/worker remains reviewable; filename/content heuristics are not treated as migration proof.
- Stage 2 command work started with `web/lib/server/tx/commands/crm-leads.ts` and `web/tests/txcore-crm-leads.test.ts`: create/update/archive specs, scoped contact linkage, versioned legacy projection, audit/outbox, legacy source ID retention, and tombstone archive.
- A broad web TypeScript check failed in the first CRM validation workflow; CRM tests were skipped in that run because of step ordering. Workflow now runs the focused CRM tests with `if: always()` and retains the registry artifact even when typecheck fails. No typecheck/test PASS is claimed until the next run completes.
- No application route has yet switched to TC: reads still need a tenant-fenced TC read adapter and a safe legacy projection/compatibility contract. Runtime remains disabled until owner-provisioned TAC keyring, crosswalk and dedicated TC DB environment exist.


### Registry discovery gate PASS and CRM command validation (2027-01-02)

- Exact head `01663453575b5bde5f9dedd25b6fc6cc33d77318`; CI run [53269209063](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53269209063) SUCCESS.
- Registry coverage: 128 API route handlers, 0 `use server` action files, 9 worker candidates, 137 records, 100% route discovery coverage. Domain and migration evidence summaries are included in the uploaded artifact.
- 50 records have direct legacy-path evidence; 87 have no direct persistence token in the route/file itself and remain explicit review blockers. They are not certified migrated; indirect helper behavior must be resolved during vertical cutover.
- CRM command module now includes create/update/archive and atomic batch-create specs; unit tests and web TypeScript check PASS in the same CI job. No CRM route/read switch has been enabled: tenant-fenced TC read adapter and legacy projection parity are prerequisites.


### CRM gated REST adapter and idempotency update (2027-01-02)

- Added a TC-fenced Lead reader and feature-gated collection CRUD/batch routes. The reader establishes a fresh user TAC, applies tenant/workspace RLS, and accepts only versioned legacy Lead projections.
- Added `AIWS_TXCORE_CRM_LEADS_ENABLED` gate; it remains OFF. Runtime requires owner-provisioned `AIWS_TXCORE_RUNTIME_ENABLED`, `AIWS_TXCORE_DATABASE_URL`, `AIWS_TXCORE_TAC_KEY_ID` and TAC keyring. Every mutation requires `Idempotency-Key`.
- REST adapter now emits UUID idempotency keys for collection create/update/delete and batch create; tests cover headers.
- CI [run 53269942742](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53269942742) SUCCESS on exact SHA `b3d498ec2d918f1b1fbaed1dcfc5c3471b5146d8`: registry fixture, inventory generation, web typecheck and five CRM command tests PASS.
- The gated application cutover is not accepted: `GET /api/v1/leads` remains legacy; runtime, crosswalk, staging data parity and end-to-end multi-tenant acceptance remain outstanding.


### Public V1 CRM path and REST idempotency acceptance (2027-01-02)

- Public `/api/v1/leads` GET/POST now shares the disabled-by-default TC feature gate. `withV1` retains the durable Tenant authorization; TC identity is re-resolved through the W-3 crosswalk before any TC operation.
- V1 create requires `Idempotency-Key` and uses a deterministic source ID/payload for retry stability. Collection REST writes and batch import attach UUID idempotency headers.
- CI [run 53270467475](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53270467475) SUCCESS on exact SHA `5f7be3ff6a44c04216acf704c309b9ea79db9a15`: registry discovery, web typecheck, 5 CRM command tests and 16 REST adapter tests PASS.
- The feature gate remains OFF. Runtime/keyring, approved identity crosswalk, staging data parity, PostgreSQL runtime acceptance and end-to-end negative tenant tests remain outstanding.

## CRM vertical hardening — implementation and pending acceptance (2027-01-02)

The CRM lead command path now synchronizes normalized contacts, resolves source agents through the owner-approved W-3→TC agent mapping table under a user TAC, preserves the versioned legacy DTO and appends event history through a narrow SECURITY DEFINER helper. The new additive migration is infra/txcore/w5/TC-W5-006-user-agent-identity-resolver.sql; it does not widen generic aiws_app RLS policies or expose mapping tables to the runtime role.

V1 create requires a caller-supplied Idempotency-Key; its deterministic source ID makes retries stable. TX-1 request hashes enforce replay for identical requests and conflict for changed payloads. The command serializes the source Lead ID with a transaction advisory lock, preventing two different idempotency keys from creating duplicate source IDs. REST collection writes retain UUID idempotency headers.

PG16/PG17 integration coverage has been added for the actual app_login/TAC/TX-1/TX-2 path using disposable synthetic Tenant/Workspace/user fixtures and an explicitly approved synthetic agent crosswalk. It checks normalized contact updates, Lead projection/events, audit/outbox, replay, conflict, concurrent creation and cross-Tenant RLS. The workflow applies W5-006 before the integration suite and now runs both PostgreSQL majors on the CORE PR target.

**Do not confuse synthetic acceptance with live staging acceptance.** Real owner-approved mappings, provisioned staging DSN/TAC secrets and real tenant data parity remain external prerequisites. Feature flag stays OFF and no production cutover is authorized. Current CI status is pending final confirmation; this audit will record the exact PG16/17 and CRM run IDs/SHA after they complete.

## CRM acceptance decision and evidence (2027-01-02)

**Result: CRM code/DB acceptance PASS; live staging cutover remains BLOCKED.**

Evidence is bound to tested code SHA b556e467ed118d232ec61ea0cf19467480ac78a7:

- [P0-F registry/typecheck/focused tests, run 53302074773](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53302074773): SUCCESS; TypeScript passed; 31/31 tests passed across CRM command, REST adapter and V1 route suites.
- [W-4 PostgreSQL acceptance, run 53302074765](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53302074765): SUCCESS on PostgreSQL 16 and 17. TC-W5-006 migration applied in both jobs; app_login TAC/TX-1/TX-2 integration suite passed 23/23 on each major.
- CRM PG cases passed on both majors: approved W-3→TC agent crosswalk; contact normalization; legacy projection and event persistence; replay/conflict; concurrent duplicate-source serialization; audit/outbox; stale generation and cross-Tenant RLS denial.

The PG suite uses real PostgreSQL, the app_login runtime principal and signed TAC protocol with disposable synthetic Tenant/Workspace/user/agent fixtures. This is technical acceptance of the command and database path, not approval of any real customer identity mapping.

Outstanding before staging enablement: owner-approved real W-3→TC Tenant/Workspace/user/agent mappings and memberships; dedicated staging TXCORE DSN and TAC keyring/key ID; staging data parity and end-to-end route acceptance. AIWS_TXCORE_CRM_LEADS_ENABLED remains OFF. No production deploy, PR merge, or multi-process enablement.
