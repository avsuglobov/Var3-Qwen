# CORE — post-merge P0-E storage audit

**Date:** 2027-01-02  
**Audit base:** `3f0a83d24f995a40c231106cc2815ce7f2724841` (merge commit after PR #182)  
**Audit branch / accepted code SHA:** `e81d0a77cc8f40bb39f78d3a5f707b1b22b9bb15`  
**Scope:** authoritative storage correctness, PostgreSQL 16/17 concurrency harness, W-4 regression acceptance.  
**Safety boundary:** no production DB, secrets, principals, tenant mappings, deployment or provider activation.

## 1. Findings fixed

1. **CAS create-version bypass.** The original `writeDocument()` insert path accepted a missing document even when the caller supplied a non-zero `expectedVersion`. The insert is now admitted only for version 0; the conflict-update path remains conditional on the current stored version. A live PostgreSQL regression test verifies a non-zero initial version is rejected and no row is created.
2. **Out-of-order search projection.** Concurrent workers could claim different pending events for the same document using `SKIP LOCKED`; a later event could be projected before an earlier event, after which the earlier event could overwrite the newer projection. Worker selection now admits an event only when no earlier unprocessed event exists for that workspace/document key. A live two-worker test verifies the final projection is the newest version.
3. **Two-process harness launch.** A temporary audit comment was initially placed before the Node shebang, causing Node 22 to reject the script. The shebang was restored to line 1 and the harness was re-run successfully.

The first post-fix CI attempt exposed the overly restrictive CAS predicate and the shebang placement issue. Both were corrected; the final exact-SHA runs below are green.

## 2. Final CI evidence

- **CORE P0-E authoritative storage — PG16/PG17:** [run #53266686198](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53266686198) — **SUCCESS** on PostgreSQL 16 and PostgreSQL 17, exact code SHA `e81d0a77cc8f40bb39f78d3a5f707b1b22b9bb15`.
  - TypeScript typecheck: PASS.
  - Multi-process legacy-snapshot guard: PASS.
  - Authoritative-storage live integration suite: PASS (6 tests).
  - Two-independent-OS-process concurrency harness: PASS.
  - Covered CAS stale-writer rejection, idempotency/replay, COMMIT/process restart, blob reference/GC safety, ordered search projection.
- **W-4 TC/TX PostgreSQL acceptance — PG16/PG17:** [run #53266686221](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53266686221) — **SUCCESS** on both PostgreSQL versions, same exact code SHA.
  - Both matrix jobs completed all 37 steps successfully, including W-4.11..W-4.17, Tenant lifecycle, AI-credit/commercial runtime, TXCORE/TAC, RLS, W-3 identity bridge and W-5 extensions.

## 3. Files changed on the audit branch

- `web/lib/server/storage/authoritative.ts` — CAS initial-version guard and per-document FIFO eligibility in the search outbox worker.
- `web/tests/postgres-authoritative-storage.integration.test.ts` — regression tests for invalid initial CAS version and concurrent search event ordering.
- `web/scripts/postgres-two-process-harness.mjs` — valid Node shebang placement.
- `.github/workflows/w4-txcore-postgres.yml` — added the P0-E branch and authoritative-storage/harness paths to the W-4 push acceptance trigger, so the exact branch receives the W-4 matrix.
- This audit record.

## 4. Remaining blockers — migration is NOT complete

The audit confirms that the authoritative primitives are green; it does **not** establish that the existing application has been cut over to them.

The live `web/lib/server/store.ts` still creates the snapshot engine through `createLocalApi()`, wraps the synchronous `StorageLike` driver, and starts the 150 ms process-local `createSearchSync()` rebuild. The compatibility chain to `aiws-db-v2` remains reachable. `getAuthoritativeStorage()` is exposed as a helper, but the existence of the helper is not proof that business routes use it.

Consequently, these acceptance gates remain open:

- **Business domains:** CRM/leads/contacts; conversations/messages/channels; calendar/booking; tasks/workflows; documents/approvals; courses/training; company/knowledge; integration and billing projections; user preferences and data administration have not been proven route-by-route to use DB-authoritative transactions.
- **Attachments:** no accepted route cutover or legacy blob backfill with SHA-256 verification, owner-reference parity and dual-read comparison has been demonstrated.
- **Search:** legacy snapshot debounce and `search_docs` replacement path remain active; no complete source-event backfill, projection checksum comparison, authoritative-reader switch or legacy-index decommission is accepted.
- **Runtime topology:** `AIWS_PG_MULTI_PROCESS=1` must remain fail-closed while the synchronous snapshot path is reachable.
- **Production operations:** no production target, WAL archiving, offsite retention, production restore drill, or approved RPO/RTO has been established.

The existing architecture inventory enumerates 39 persistence paths (20 snapshot-engine, 10 direct SQL, 9 file-backed). P0-E retires only the snapshot-engine paths after every owning route and worker is migrated; direct SQL and file-backed paths require their own migration and acceptance records. The migration waves remain: CRM; conversations/channels; calendar/tasks/workflows; documents/knowledge/courses; preferences/data administration; attachment/search backfill; then snapshot-engine decommission.

## 5. Final verdict

- Authoritative storage primitives: **PASS (PG16/PG17)**.
- Two-process concurrency/idempotency/commit-restart harness: **PASS (PG16/PG17)**.
- W-4 TC/TX acceptance: **PASS (PG16/PG17)**.
- Complete legacy business-route migration: **OPEN**.
- Attachment route migration and backfill: **OPEN**.
- Search source cutover/backfill and legacy index removal: **OPEN**.
- Multi-process application admission: **BLOCKED / fail-closed** until route migration is accepted.
- Production deployment and restore: **NOT PERFORMED**.

No production data was changed and no legacy source data was deleted. This report deliberately does not mark the overall Storage work package complete.
