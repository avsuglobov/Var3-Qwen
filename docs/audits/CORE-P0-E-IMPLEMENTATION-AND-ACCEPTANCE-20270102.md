# CORE P0-E — authoritative storage implementation and acceptance

**Date:** 2027-01-02  
**Branch:** `core/P0-E-DURABLE-STORAGE-20270102`  
**Verified HEAD:** `d4231c018e7c28d1f94a7bc0c29e3d4bce03b875`  
**Scope:** CORE P0-E only. No merge to main, no production deployment, no production credentials, and no production database migration.

## 1. Acceptance evidence

### Authoritative storage — PG16 and PG17

Workflow: [CORE P0-E authoritative storage — PG16/PG17, run #53265180664](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53265180664)  
Exact tested SHA: `d4231c018e7c28d1f94a7bc0c29e3d4bce03b875`  
Result: **SUCCESS on PostgreSQL 16 and PostgreSQL 17**.

Both matrix jobs passed:
- TypeScript typecheck.
- Fail-closed multi-process deployment guard.
- Live PostgreSQL authoritative storage integration tests.
- Two-independent-OS-process concurrency harness.

The two-process harness starts separate Node processes with independent PostgreSQL pools and proves:
- both processes can observe the same initial document version;
- only one stale compare-and-swap writer commits, while the other receives a conflict (lost update prevented);
- committed state is visible through a fresh pool after both writer processes exit;
- two concurrent processes using the same operation ID/hash produce one applied mutation and one replay, with one durable receipt and one side effect.

The integration suite additionally proves:
- two independent pools can concurrently run the additive migration under the database advisory lock;
- optimistic version checks reject stale writes;
- an operation ID cannot be reused with a different request hash;
- blob bytes are content-addressed and shared across pools;
- a live reference from the second pool prevents garbage collection; collection occurs only after the final reference is released and the grace period expires;
- search source-document update and outbox event commit together; concurrent workers claim/project the event once, and delete projections are durable.

### Backup / PITR / restore

Workflow: [W-0.1 Backup / PITR validation, run #53264560911](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53264560911)  
Result: **SUCCESS — all 10 jobs on PostgreSQL 16 and PostgreSQL 17**.

Passed checks include physical base backup, WAL continuity, point-in-time recovery, restore-to-latest-WAL, logical `pg_dump`/`pg_restore`, `pg_amcheck`, negative amcheck fail-closed checks, cleanup safety and database monitoring. This is staging/CI evidence, not proof that production WAL archiving or offsite backup is configured.

## 2. Implemented code

- `web/lib/server/storage/authoritative.ts`
  - asynchronous DB-authoritative mutation boundary;
  - idempotency receipt locked by `(workspace_id, operation_id)`;
  - request-hash conflict detection and replayed response;
  - COMMIT is awaited before success is returned;
  - ambiguous COMMIT outcome raises `StorageCommitOutcomeUnknownError`; caller must retry the same operation ID to resolve the receipt;
  - versioned compare-and-swap document writes;
  - content-addressed blob writes and durable owner references;
  - grace-period blob GC with reference recheck and `FOR UPDATE SKIP LOCKED`;
  - transactional search outbox, workspace-scoped worker projection and PostgreSQL full-text search.
- `web/lib/server/storage/authoritative-migrations.ts`
  - additive, independently versioned migration (`storage_schema_migrations`, version 1);
  - separate transaction-scoped PostgreSQL advisory lock;
  - tables for operation receipts, versioned documents, blob objects/references/GC queue, search outbox and search projection.
- `web/lib/server/storage/postgres.ts`
  - applies the authoritative migration during driver initialization;
  - exposes `driver.authoritative`;
  - fails closed when `AIWS_PG_MULTI_PROCESS=1` while the legacy synchronous snapshot path remains active.
- `web/lib/server/storage/types.ts` and `web/lib/server/store.ts`
  - typed optional PostgreSQL authoritative interface;
  - `getAuthoritativeStorage()` helper for domain migration.
- `web/tests/postgres-authoritative-storage.integration.test.ts`
  - live PG16/PG17 migration, CAS, idempotency, blob lifecycle and search outbox tests.
- `web/scripts/postgres-two-process-harness.mjs`
  - real independent Node OS processes, not merely two pools in one process.
- `web/tests/postgres-authoritative-guard.test.ts`
  - startup guard regression test.
- `.github/workflows/core-p0e-postgres.yml`
  - fail-closed PG16/PG17 acceptance workflow.
- `.github/workflows/w01-backup-restore.yml`
  - staging PITR/restore workflow now also runs on pushes to this CORE P0-E branch.

The legacy base PostgreSQL schema remains at version 10. P0-E is a separate additive migration at `storage_schema_migrations.version=1`; it does not rewrite legacy snapshot rows.

## 3. What is complete

| Work item | Status | Evidence |
|---|---|---|
| Two-process PG16/PG17 harness | **PASS** | Run #53265180664 |
| Stale reads / lost updates | **PASS** | CAS winner + explicit stale-writer conflict |
| COMMIT / process restart | **PASS** | Fresh pool reads committed state after writer processes exit |
| Idempotency | **PASS** | One applied operation, one replay, one durable receipt |
| DB-authoritative mutation boundary | **IMPLEMENTED** | `driver.authoritative`, COMMIT acknowledgement and unknown-outcome handling |
| Durable blob lifecycle | **IMPLEMENTED for migrated domains** | Shared object, references, delayed GC and concurrent reference protection |
| Durable search indexing | **IMPLEMENTED for migrated domains** | Source + outbox transaction, SKIP LOCKED worker and generated tsvector projection |
| Additive migration / concurrency | **PASS** | Two independent pools; migration lock; PG16/PG17 integration suite |
| Staging backup/PITR/restore acceptance | **PASS** | Run #53264560911, all 10 jobs |

## 4. Remaining production blockers — do not mark P0-E fully closed

The existing `StorageLike` snapshot engine still has a synchronous API and process-local mirrors/write-behind queue. Existing routes using that compatibility path have **not** all been migrated to `getAuthoritativeStorage()`. Its old `blobs` and debounced `search_docs` path also remains active for legacy snapshot mutations.

For that reason:
- multi-process application mode is explicitly rejected by `AIWS_PG_MULTI_PROCESS=1` until the remaining legacy mutation domains are migrated;
- the new authoritative API is available and tested, but adoption across all existing business routes is not complete;
- the old snapshot engine is still single-writer only;
- production backup/WAL archiving, offsite retention, production restore and operational RPO/RTO are not accepted;
- the repository has no selected/deployed target production server for a real production restore drill.

### Required continuation

1. Inventory all routes and workers still mutating the legacy `aiws-db-v2` snapshot.
2. Migrate each domain to the authoritative async API, including its blobs and search projection in the same transaction.
3. Remove process-local blob/search mirrors only after route cutover and data backfill acceptance.
4. Run full application regression with `AIWS_PG_MULTI_PROCESS=1` enabled after the legacy path is no longer reachable.
5. Deploy backup/WAL configuration only after the target server, backup destination, key custody, retention and RPO/RTO are explicitly approved; then run a restore drill against that target.

## 5. Explicit non-actions

- No production/shared database was connected to or migrated.
- No production secrets, principals, worker identities or Tenant mappings were created.
- No production backup destination or key custody was selected.
- No production WAL archiving was enabled.
- No merge, rebase, PR, deployment, route cutover or provider activation was performed.

**Conclusion:** P0-E has a tested DB-authoritative foundation and a passing PG16/PG17 two-process acceptance harness. Staging PITR/restore acceptance is green. The overall Storage block remains **partially open** until legacy snapshot routes are migrated and production backup/restore is configured and exercised on an approved target.
