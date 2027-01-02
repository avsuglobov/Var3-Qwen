# CORE — legacy snapshot mutation inventory and migration waves

**Date:** 2027-01-02  
**Branch:** `core/P0-E-DURABLE-STORAGE-20270102`  
**Scope:** inventory and cutover plan for all legacy snapshot mutations, attachments and search.  
**Safety:** no production database, secrets, principals, tenant mappings or deployment are touched.

## 1. Inventory source and method

This addendum consolidates the live branch implementation with the write-path catalog in
`docs/architecture/transactional-core-implementation-v1.0.1/TRANSACTION_BOUNDARY_CATALOG.md`.
The catalog enumerates 39 persistence paths: 20 snapshot-engine paths, 10 direct SQL paths
and 9 file-backed paths. This migration specifically retires the snapshot compatibility
path; direct SQL and file-backed paths remain separately tracked and must not be silently
treated as migrated by P0-E.

The live compatibility chain is:

`route/worker -> getServerStore().api -> createLocalApi -> persist() -> StorageLike.setItem("aiws-db-v2") -> driver mirror/write-behind -> PostgreSQL workspace_kv`.

In parallel, `store.ts` currently triggers:
- attachment extraction/storage through the legacy driver blob path;
- debounced full search-index replacement from the latest snapshot;
- workspace-scoped engine instances cached in process memory.

These are separate persistence effects and are not atomic with the snapshot acknowledgement.

## 2. Legacy snapshot write-path inventory

| Area | Current mutation surface | Legacy persistence / side effect | Target |
|---|---|---|---|
| CRM and sales | leads, lead batch/import, lead stage/owner/status, contacts | whole-snapshot write | domain records + operation receipt + audit/outbox |
| Conversations and channels | conversations, messages, handoff, notes, inbound channel/widget/mail events | whole-snapshot write; some fire-and-forget events | transactional conversation/message commands; inbound inbox dedupe |
| Calendar and booking | calendar events, booking slot creation/update | whole-snapshot write | versioned domain commands and unique booking constraints |
| Tasks and workflows | tasks, workflow state/runs, automation-triggered changes | whole-snapshot write and process-local scheduling | durable task/workflow records + outbox |
| Documents and approvals | docs, templates, approval queue, approval decisions | whole-snapshot write | versioned document/approval records + audit |
| Courses and training | courses, lessons, completion, certificates | whole-snapshot write | course/progress records with idempotent completion |
| Company and knowledge | company profile, knowledge sources, extracted content | whole-snapshot write; attachment text enters search | source records + durable blob references + search outbox |
| Integrations and CRM sync state | integration connection/status/cursors represented in app data | snapshot plus separate integration files/SQL | integration domain and durable cursor/checkpoint; secrets remain separate until approved secret-reference migration |
| Billing and usage snapshot data | invoices/subscription-related UI data and usage summaries | snapshot plus separate payment/secrets/usage files | billing ledger/operations; do not assume snapshot move migrates secret files |
| User preferences | `aiws-pref:<user>:<key>` via driver KV | synchronous driver set/remove | async, workspace-scoped authoritative preference document; export/import included |
| Workspace metadata | `workspace_kv`, workspace/member registry and public-route mappings | direct SQL/KV, not snapshot-only | identity/tenancy transaction boundary; tracked separately from snapshot cutover |
| Data administration | export/import/reset and backup/restore | snapshot replacement plus separate preferences/files | staged import operation with checksums and explicit preference handling |

The exact collection/API route inventory is defined by the API surface under
`web/app/api/collections/**` and the domain route handlers. A route is not considered
migrated merely because it calls a wrapper: its complete read-modify-write path must stop
using the snapshot engine, and its response must follow confirmed COMMIT semantics.

## 3. Attachments / blob inventory

| Path | Legacy behavior | Required authoritative behavior |
|---|---|---|
| Message attachments | base64 in snapshot at API boundary; driver extracts content-addressed blobs | persist bytes with `putBlob`, then write message/attachment metadata and owner reference in the same mutation |
| Knowledge/document source attachments | extracted text can feed search; blob lifetime coupled to snapshot rewrite | persist source record, blob reference and search outbox atomically |
| Attachment replacement/removal | snapshot rewrite triggers driver extraction/GC based on current snapshot | release exact owner reference; grace-period GC rechecks references transactionally |
| Reads/downloads | legacy driver blob lookup | workspace-scoped authoritative `readBlob`; authorize owner before returning bytes |
| Legacy blob backfill | existing blob table/files and snapshot references | enumerate, hash-verify, import idempotently, compare reference counts, then switch reads; never delete source before acceptance |

No legacy blob table, attachment file or snapshot reference is to be deleted during backfill.
The P0-E blob API is implemented and tested, but route adoption and data backfill are not
yet accepted.

## 4. Search inventory

Current `store.ts` uses a 150 ms process-local debounce, stores the latest full snapshot
per workspace in a process-local Map, calls `collectDocs`, then `driver.search(ws).replaceAll`.
For PostgreSQL this is the legacy `search_docs` replacement path. It is not durable as a
multi-process projection protocol and is not atomic with source mutations.

Target:
1. Each domain mutation writes source data and an outbox event in one DB transaction.
2. Event key is stable per workspace/source document/operation; delete is explicit.
3. Independent workers claim with `FOR UPDATE SKIP LOCKED`, apply idempotently and mark
   processed in the same transaction.
4. Search reads use only the workspace-scoped authoritative projection.
5. Backfill builds a deterministic manifest, projects all current source docs, compares
   counts/checksums, then enables authoritative reads.
6. Only after all writers/readers switch can the debounce Map and legacy `search_docs`
   replacement path be removed.

The P0-E outbox/projection implementation exists; no complete domain-level source cutover
or full-index backfill has yet been accepted.

## 5. Migration order and acceptance gates

| Wave | Scope | Cutover condition |
|---|---|---|
| A | Inventory, mutation ownership, route-to-domain map | every snapshot write has route/worker owner, auth context, side effects and test coverage |
| B | CRM/leads/contacts and batch import | CAS/idempotency, audit, duplicate handling, route tests, export/import parity |
| C | Conversations/messages/channels/widget/mail | inbox dedupe, message ordering, handoff concurrency, attachments committed with metadata |
| D | Calendar, booking, tasks, workflows | conflict/uniqueness and worker retry tests; no process-local source of truth |
| E | Documents, approvals, courses, company/knowledge | versioned updates, blob refs, search outbox in same transaction |
| F | User preferences and data administration | preference export/import/reset parity; atomic staged import and rollback |
| G | Blob and search backfill/cutover | checksums, owner-reference parity, projection counts/checksums, dual-read comparison |
| H | Decommission snapshot engine | no production route/worker reaches `aiws-db-v2`; no legacy blob/search writes; PG16/PG17 full app tests pass with `AIWS_PG_MULTI_PROCESS=1` |

For each domain, required tests include: two independent processes/pools, concurrent writes,
stale version conflict, retry with same operation ID, same ID/different hash rejection,
commit-then-restart read, workspace isolation, authorization, failure before/after COMMIT,
and side-effect/outbox atomicity. Blob-bearing domains additionally test reference survival,
release and GC. Search-bearing domains additionally test outbox replay, concurrent workers,
deletes, rebuild and tenant isolation.

## 6. Current status — deliberately conservative

- **Inventory baseline:** source catalog identifies 39 persistence paths; domain groups above
  are the migration ownership buckets. Route-by-route mapping and automated guard coverage
  still need completion.
- **Authoritative primitives:** implemented and CI-accepted for PG16/PG17 on the P0-E code
  revision documented in `CORE-P0-E-IMPLEMENTATION-AND-ACCEPTANCE-20270102.md`.
- **Business route cutover:** NOT ACCEPTED.
- **Attachment route cutover/backfill:** NOT ACCEPTED.
- **Search source/outbox cutover and legacy index removal:** NOT ACCEPTED.
- **Multi-process app mode:** remains fail-closed while any legacy snapshot path is reachable.
- **Production deployment/restore:** out of scope until target infrastructure and backup
  custody/RPO/RTO are approved.

This document is an inventory and migration control record, not evidence that the domains
have already been migrated.
