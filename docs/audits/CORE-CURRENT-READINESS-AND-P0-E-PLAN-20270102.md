# CORE — current readiness and P0-E continuation plan

**Snapshot date:** 2027-01-02  
**Code branch:** `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`  
**Verified code HEAD before this report:** `1afedb36369606bfb9d69e3a477a1d493e35c959`  
**Main HEAD at review:** `d731f1cff1c597350751ece6891f969d2112bab6`  
**Scope:** CORE only. This report does not authorize merge, production deployment, shared-environment DDL, credential issuance, customer-data admission, or provider activation.

## 1. Exact baseline and CI evidence

- The named CORE branch points to `1afedb36369606bfb9d69e3a477a1d493e35c959`.
- Its latest commit changes only the Telegram inbox assertion to include the persisted CSAT callback event.
- W-4 TC/TX PostgreSQL acceptance run [#53263059896](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53263059896) completed successfully on this exact SHA.
- Both matrix jobs passed:
  - PostgreSQL 17 job `164946235633`;
  - PostgreSQL 16 job `164946235926`.
- The workflow covered canonical TC-0201..TC-0205 package validation, typecheck, strict inbound compatibility, secret resolver/legacy DTO tests, synthetic Platform Operator fixtures, Tenant lifecycle, W-4 schema, AI-credit runtime, commercial runtime, TC-0101..TC-0108, TC-W4-001..004, W-5 integration/agent/blob/Telegram/CSAT extensions, TAC/TX-1/TX-2, RLS and identity bridge acceptance.
- The previous exact branch run `#53260680579` failed only on the Telegram inbox count; commit `1afedb3` corrected the expectation and the new exact-SHA run passed.
- The current main HEAD is `d731f1c`. The current CORE branch is not synchronized with main: compare reports 700 commits ahead and 49 behind, with a merge base at `14fdf5c`. Do not merge or rebase as part of this task; coordinator synchronization and conflict review are required.
- The owner architecture snapshot dated 2027-01-02 11:40 UTC+07 names another CORE SHA (`dcea957`) and a failed W-4 run. That snapshot predates the current branch's 81-commit continuation from `dcea957`; its failure must not be reported as the result for current HEAD. Conversely, the current branch PASS must not be represented as main acceptance.

## 2. Readiness score

The CORE roadmap has 11 equally weighted work packages. Each package is scored 0–100 against implemented and evidenced scope, not against design intent. The aggregate is the arithmetic mean, rounded to the nearest whole percent.

| # | CORE work package | Score | Evidence / remaining gate |
|---|---|---:|---|
| 1 | Baseline and architecture inventory | 100% | Exact branch, HEAD, compare and Actions checked; source-level Storage blocker confirmed. |
| 2 | Tenant isolation / multi-tenancy | 85% | Durable Tenant resolver, explicit Workspace scope, route negatives and disposable PG acceptance exist; real owner mapping, full operational cutover and independent AUDIT-008/009 closure remain external. |
| 3 | Identity and access control | 80% | Session/RBAC/operator boundaries, TC identity bridge and synthetic worker-principal tests exist; real principals/secrets and owner-approved mappings are not provisioned. |
| 4 | Database and migrations | 70% | PG16/PG17 schema acceptance and migration concurrency tests exist; app and TXCore migration domains, controlled release migration and operational restore are not accepted as one lifecycle. |
| 5 | API and internal contracts | 70% | Error catalog, route guards, inbound compatibility and DTO tests exist; full authenticated UI consumer acceptance and complete route contract sign-off remain open. |
| 6 | Events and transactional integrity | 80% | TX/TAC, inbox/outbox, idempotency, RLS and integration flows have disposable PG evidence; multi-process legacy snapshot durability is still blocked. |
| 7 | Observability and reliability | 40% | Write queue health, retry classification, failure telemetry and health checks exist; shared-instance telemetry, durable job operations and DR evidence are incomplete. |
| 8 | Performance and scaling | 10% | No accepted multi-process load/capacity/connection-budget benchmark; current mirror architecture explicitly assumes one process per DB. |
| 9 | Compatibility with SECURITY / OX / TX-2 | 90% | Current branch PG16/PG17 run covers W-3→TC bridge, TAC/TX-2 and worker integration; owner mapping and live deployment credentials remain absent. |
| 10 | Full regression and CORE acceptance | 75% | W-4 exact-SHA matrix is green; this is not full authenticated browser + independent audit + Storage acceptance. |
| 11 | Deployment readiness | 10% | No target server/VPS selected or deployed; no production secrets/principals, DB roles, migration run, backup restore drill or deployment smoke acceptance. |

**Calculated CORE engineering progress: 65%** (710 / 1,100 points, rounded).  
This is a work-package progress score, not a claim that the product is 65% production-ready. Production/SaaS admission remains **NO-GO** while P0-E Storage, owner decisions, operational restore, route-level acceptance and deployment gates remain open.

## 3. Next unclosed block: P0-E Storage topology and durability

The live source at the verified CORE HEAD still implements:
- synchronous `StorageLike` consumed by the snapshot engine;
- process-local KV, blob and search mirrors in `web/lib/server/storage/postgres.ts`;
- an asynchronous per-process write-behind queue;
- whole-snapshot writes without a cross-process version/CAS predicate;
- per-process search debounce/rebuild;
- PostgreSQL `BYTEA` blobs mirrored in process memory and GC driven by the local snapshot reference set.

The existing reliability tests prove queue ordering, retry classification, explicit `flush()` failure and restart persistence when a flush is awaited. They do **not** prove two independent processes cannot lose updates, stale-read committed changes, or return a successful HTTP mutation before durable COMMIT. The source comment explicitly states the one-process-per-database assumption.

The Storage architecture decision identifies ST-01 and ST-02 as blockers and ST-03..ST-06 as high/DR blockers. Therefore P0-E is the next critical CORE work package; additional W-4/TXCORE feature work does not close it.

### 3.1 Bounded implementation sequence

1. **P0-E.0 — freeze contract and decision inputs (read-only/preparatory).**
   - Confirm target admission topology: single-writer transitional mode, multi-process same cluster, or multi-node.
   - Confirm whether every acknowledged mutation must be durable before the HTTP success response.
   - Record owner choices for object storage provider/region, RPO/RTO, backup retention, key custody and search freshness. Do not invent values.
2. **P0-E.1 — add a real two-instance disposable PostgreSQL harness.**
   - Use two independent driver instances and independent pools with no shared process-local maps.
   - Add deterministic tests for stale reads, conflicting writes, lost updates, read-after-write, commit/response ambiguity, process termination/restart and idempotent replay.
   - Tests must fail if a successful response can precede durable commit or if a stale whole-snapshot write silently overwrites another writer.
3. **P0-E.2 — introduce a DB-authoritative mutation boundary.**
   - Preserve the existing synchronous snapshot interface only as a compatibility adapter, never as the authoritative multi-writer write path.
   - Introduce explicit async read/mutate transaction APIs with expected-version or row-lock semantics and operation/idempotency IDs.
   - Return success only after COMMIT; return a documented conflict for stale versions; resolve unknown commit outcomes by operation ID.
   - Migrate bounded domains/routes incrementally; do not perform a broad dual-write.
4. **P0-E.3 — make blobs and search safe across instances.**
   - Make blob metadata/ownership authoritative in PostgreSQL and bytes shared through the owner-approved storage target (or DB-backed access for a bounded first slice).
   - Replace local-reference-set GC with durable reference checks and a grace-period job.
   - Publish search projection events in the same transaction as source mutations; consume via idempotent durable worker with leases/checkpoints and transactional index replacement.
5. **P0-E.4 — operational migration and recovery acceptance.**
   - Separate migration runner from application runtime role; retain advisory locking as defense-in-depth.
   - Add expand/backfill/validate/contract compatibility checks.
   - Prove PostgreSQL PITR/base-backup restore plus blob recovery into a clean disposable environment; verify row counts, tenant boundaries, hashes, search rebuild and app smoke.
   - Bind evidence to exact app/schema SHA and owner-approved RPO/RTO.

### 3.2 Acceptance gate

P0-E is not complete until:
- two independent application/driver processes pass all KV consistency and lost-update cases;
- acknowledged mutations survive process kill/restart;
- idempotency resolves timeout-after-COMMIT safely;
- blob ownership/GC and search rebuild remain correct under concurrent workers;
- migration runner and runtime role separation is tested;
- restore drill is completed against a clean environment with evidence;
- all owner decisions are recorded, not inferred.

## 4. Explicit non-actions and blockers

- No production/shared database was accessed or migrated.
- No production secrets, principals, worker identities or Platform Operator grants were created.
- No real Tenant/Workspace/user mappings were fabricated.
- No storage provider, region, RPO/RTO, retention or residency value was selected.
- No merge, rebase, PR, deployment, route cutover, payment activation or AI provider activation was performed.
- Current branch/main divergence is a coordination gate, not permission to force synchronization.

## 5. Immediate next engineering action

After owner decisions for P0-E.0 are recorded, begin P0-E.1 on a disposable PG16/PG17 harness. Do not change the production runtime until the acceptance contract and test harness are reviewed. The current W-4 PG16/PG17 PASS remains valid for the exact CORE branch SHA above, but does not waive this Storage gate.


## Addendum — P0-E implementation evidence (2027-01-02)

The 65% aggregate above is the pre-implementation baseline and has **not** been recalculated after P0-E work. Do not quote it as the current score. The P0-E authoritative API, additive migration, real two-process PG16/PG17 harness, blob reference/GC lifecycle, durable search outbox and fail-closed multi-process guard are now implemented and pass [run #53265180664](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53265180664). Staging PITR/restore is green on PG16/PG17 in [run #53264560911](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53264560911).

P0-E is not fully closed: existing synchronous snapshot routes and their legacy blob/search path have not all been migrated to the authoritative API, and production backup/WAL/PITR configuration and target restore remain unperformed. See [CORE P0-E implementation and acceptance](CORE-P0-E-IMPLEMENTATION-AND-ACCEPTANCE-20270102.md) for the exact acceptance evidence and remaining gates.
