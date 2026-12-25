# W-4 — Commercial outbox and TC entitlement projection: physical schema design

**Date:** 2026-12-25  
**Branch:** `saas/w4-product-foundation`  
**Status:** CORE physical design proposal; no DDL applied, no migration authored for execution, not production-enabled.

Related:
- `W4_TC_AI_ENTITLEMENT_PROJECTION_CONTRACT.md`
- `W4_TC_ENTITLEMENT_OUTBOX_ACCEPTANCE_PLAN.md`
- `W4_TC_NATIVE_AI_ACCOUNTING_CONTRACT_DESIGN.md`
- TC schema/security baseline: `infra/txcore/migrations/TC-0103-schema-BJ-core-tac.sql`, `TC-0105-schema-D-billing-ai.sql`, `TC-0108-security-layer.sql`.

## 1. Executive decision

Use two physically and logically separate persistence trust domains:

1. **Commercial source database/schema (existing commercial store):** owns `saas_tenant_subscriptions`, published plan snapshots, owner approvals, commercial audit and the new immutable source outbox.
2. **Transaction Core database/schema `app`:** owns the durable inbound event identity, TC entitlement projection, freshness lease, emergency deny state and AI reservation admission decision.

The relay is the only bridge. It reads committed source outbox events and submits authenticated envelopes to a narrow TC ingestion boundary. It does not receive general SQL access to either domain. No cross-database foreign keys or direct cross-domain joins are allowed.

The commercial source and TC may run on one disposable PostgreSQL server for integration tests, but must use distinct databases or schemas, connection pools, DB principals and grants. Test co-location must not weaken the production trust boundary.

**Do not reuse** `saas_tenants.generation_epoch`: it is the Tenant identity/fencing epoch, not the commercial subscription generation. A separate subscription generation is required.

## 2. Verified current schema facts and gaps

### Commercial source
- Existing commercial tables are in the commercial store's default schema and include `saas_tenants`, `saas_plan_versions`, `saas_commercial_owner_approvals`, `saas_tenant_subscriptions` and `saas_control_plane_audit`.
- Subscription rows have immutable identity/terms, owner-approved activation evidence, and lifecycle status. Current code activates and cancels subscriptions inside a store transaction and writes audit in that same transaction.
- There is no transactional commercial outbox or per-subscription event sequence today.
- `saas_tenant_subscriptions` currently has one-current-subscription-per-Tenant partial unique index.
- `plan_version_id` is immutable after subscription creation in the current trigger contract. No existing runtime plan-change transition was found. Do not invent an in-place plan change; a future approved plan change must define whether it creates a replacement subscription generation or adds a new source transition.

### Transaction Core
- TC already has `app.transactional_inbox`, `app.transactional_outbox`, `app.audit_events`, `app.usage_reservations`, `app.ai_usage_ledger` and `app.projection_checkpoints`.
- Generic inbox deduplicates by `(tenant_id, source, external_event_id)`; it supports processing leases and application-operation linkage.
- Generic outbox is for TC-originated external effects and is not the commercial source outbox.
- Existing projection checkpoints are generic projection infrastructure; they do not by themselves hold the current subscription authorization state, source generation, approval digest or freshness lease.
- Current TX command context is Workspace-scoped. A commercial entitlement projection is Tenant-scoped. The existing `executeCommand` path rejects Tenant-scope commands and cannot simply be called with a fabricated Workspace.
- TC security has FORCE RLS, explicit functional/login roles and a migrator policy. The runtime app role is not a suitable cross-Tenant relay principal. The TC schema's worker/system-role decision (OAD-05) must be resolved before granting worker capabilities.

## 3. Commercial source physical model

All names below are proposed names; no object is created by this document.

### 3.1 `saas_tenant_subscription_heads` — Tenant subscription generation

One row per commercial Tenant:
- `tenant_id UUID PRIMARY KEY REFERENCES saas_tenants(id) ON DELETE RESTRICT`
- `active_subscription_id UUID NULL REFERENCES saas_tenant_subscriptions(id) ON DELETE RESTRICT`
- `active_generation BIGINT NOT NULL CHECK (active_generation > 0)`
- `updated_at TIMESTAMPTZ NOT NULL`
- `last_event_id UUID NULL`

Purpose:
- Serialize replacement/activation/cancellation at Tenant level.
- Prevent a delayed event from a former subscription from replacing the current subscription.
- Give all subscription generations a single monotonic Tenant-level order.

The row is created/locked with `INSERT ... ON CONFLICT DO NOTHING` followed by `SELECT ... FOR UPDATE`. A new active subscription increments `active_generation` exactly once. Cancellation/revocation updates the head only if the event's subscription and generation still match the active head. A former subscription event cannot change the head.

The generation is distinct from `saas_tenants.generation_epoch` and is never reset on cancellation.

### 3.2 Extend `saas_tenant_subscriptions`

Additive columns:
- `aggregate_sequence BIGINT NOT NULL DEFAULT 0 CHECK (aggregate_sequence >= 0)`
- optionally `last_commercial_event_id UUID NULL` as a source-side diagnostic pointer.

The per-subscription sequence increments under the subscription row lock in the same transaction as each authorization-relevant lifecycle change. Do not use timestamps as sequence numbers. Existing immutable subscription terms remain immutable.

### 3.3 `saas_commercial_outbox_events` — immutable event journal

Proposed columns:
- `event_id UUID PRIMARY KEY`
- `event_type TEXT NOT NULL` (strict allowlist/versioned)
- `schema_version SMALLINT NOT NULL CHECK (schema_version = 1)`
- `tenant_id UUID NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT`
- `aggregate_type TEXT NOT NULL CHECK (aggregate_type = 'tenant_subscription')`
- `aggregate_id UUID NOT NULL` (source subscription ID; FK RESTRICT where feasible)
- `aggregate_sequence BIGINT NOT NULL CHECK (aggregate_sequence > 0)`
- `active_generation BIGINT NOT NULL CHECK (active_generation > 0)`
- `source_transaction_id UUID NOT NULL` (one stable ID per source transition)
- `occurred_at TIMESTAMPTZ NOT NULL`
- `payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object')`
- `payload_sha256 CHAR(64) NOT NULL CHECK (payload_sha256 ~ '^[0-9a-f]{64}$')`
- `approval_evidence_id UUID NULL` and `approval_evidence_sha256 CHAR(64) NULL`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()`

Constraints/indexes:
- UNIQUE `(aggregate_id, aggregate_sequence)`
- UNIQUE `(event_id, tenant_id)` for tenant-bound references where needed
- INDEX `(tenant_id, occurred_at DESC)`
- INDEX `(aggregate_id, aggregate_sequence)` (the unique index also covers exact aggregate lookup)
- CHECK that approval reference/digest are both null or both present.
- FK to source subscription uses ON DELETE RESTRICT; source subscription and event history are retained.

The event journal is append-only. A trigger rejects UPDATE/DELETE. Delivery metadata is deliberately stored separately so relay retries cannot mutate the signed event body.

### 3.4 `saas_commercial_outbox_delivery` — mutable relay lease

Proposed columns:
- `event_id UUID PRIMARY KEY REFERENCES saas_commercial_outbox_events(event_id) ON DELETE RESTRICT`
- `status TEXT NOT NULL CHECK (status IN ('pending','delivering','delivered','failed','quarantined'))`
- `attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0)`
- `next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- `locked_by TEXT NULL`, `claim_token UUID NULL`, `lease_until TIMESTAMPTZ NULL`
- `last_error_code TEXT NULL` (bounded code, not secret-bearing raw exception)
- `delivered_at TIMESTAMPTZ NULL`, `tc_apply_receipt_id UUID NULL`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`

Checks:
- `status='delivering'` iff claim token, locked_by and lease_until are all present.
- `status='delivered'` iff delivered_at and TC apply receipt are present.
- delivered rows are terminal; retries cannot unset delivery evidence.
- `quarantined` is operator-visible and never silently skipped.

Indexes:
- Partial claim index `(next_attempt_at, event_id)` WHERE status IN ('pending','failed').
- Partial lease recovery index `(lease_until, event_id)` WHERE status='delivering'.
- No index on large JSON payload.

Claim algorithm: short transaction; select due rows ordered by next_attempt_at/event_id with `FOR UPDATE SKIP LOCKED`; set lease and fresh random claim token; commit; send outside transaction; mark delivered only with matching claim token after receiving a durable TC apply receipt. A lost response means retry the same event ID and digest. Never create a new event ID for a retry.

No finite retry count may silently discard an entitlement event. Repeated failure moves the event to visible quarantine/alert but preserves it and blocks freshness advancement.

### 3.5 Source transition atomicity

Each activation/cancellation (and any future approved entitlement transition) must commit in one commercial source transaction:
1. lock Tenant head, subscription and referenced immutable plan/approval rows in a documented order;
2. validate the lifecycle transition and owner approval evidence;
3. increment subscription aggregate sequence;
4. increment/update Tenant active generation/head as applicable;
5. write the subscription state;
6. append commercial audit evidence;
7. insert immutable outbox event;
8. insert delivery row as pending;
9. commit.

Any failure rolls back all nine effects. Draft plan edits and catalog reads do not emit authorization-positive events. Publishing a plan does not activate a Tenant.

Lock order to prevent deadlocks:
1. Tenant head row;
2. subscription row;
3. plan-version row (FOR KEY SHARE/read-only lock as needed);
4. approval evidence row;
5. append event and delivery rows.

All code paths that touch more than one of these rows must use the same order. No network call occurs while holding these locks.

## 4. TC physical model

All objects below live in schema `app`, are Tenant-scoped and are hidden from ordinary client roles.

### 4.1 `app.ai_entitlement_projection` — current authorization state

One current row per TC Tenant:
- `tenant_id UUID PRIMARY KEY REFERENCES app.tenants(id) ON DELETE RESTRICT`
- `source_subscription_id UUID NOT NULL` (opaque source identity; no cross-database FK)
- `active_generation BIGINT NOT NULL CHECK (> 0)`
- `plan_version_id UUID NOT NULL` (opaque immutable source identity)
- `plan_version_number INTEGER NOT NULL CHECK (> 0)`
- `subscription_status TEXT NOT NULL CHECK (status allowlist)`
- `period_start TIMESTAMPTZ NOT NULL`, `period_end TIMESTAMPTZ NOT NULL CHECK (period_end > period_start)`
- `operation_allowlist JSONB NOT NULL CHECK (jsonb_typeof(...)='array')`
- `model_allowlist JSONB NOT NULL CHECK (jsonb_typeof(...)='array')`
- `limits JSONB NOT NULL CHECK (jsonb_typeof(...)='object')`
- `source_aggregate_sequence BIGINT NOT NULL CHECK (> 0)`
- `source_event_id UUID NOT NULL`
- `source_event_digest CHAR(64) NOT NULL`
- `plan_snapshot_digest CHAR(64) NOT NULL`
- `approval_evidence_digest CHAR(64) NULL`
- `source_occurred_at TIMESTAMPTZ NOT NULL`
- `applied_at TIMESTAMPTZ NOT NULL`
- `freshness_confirmed_at TIMESTAMPTZ NOT NULL`
- `freshness_deadline TIMESTAMPTZ NOT NULL`
- `revoked_at TIMESTAMPTZ NULL`
- `projection_version BIGINT NOT NULL CHECK (> 0)`
- `updated_at TIMESTAMPTZ NOT NULL`

Checks:
- period start < period end;
- freshness deadline <= freshness_confirmed_at + interval '60 seconds';
- positive active state requires required plan/approval digests and nonempty allowlists;
- revoked/inactive state cannot be admission-positive.

Indexes:
- PK on `tenant_id` is the admission lookup.
- UNIQUE `(tenant_id, active_generation)` is redundant under one-row-per-Tenant but may be retained only if a future history table changes the model.
- Partial index on `(freshness_deadline)` WHERE not revoked is for lease-expiry monitoring, not admission authorization.
- No GIN index on allowlists in the hot path: admission loads and validates the bounded JSON snapshot by Tenant PK under row lock.

The projection is a derived authorization cache, not a subscription source of truth. No client, browser, ordinary app role or commercial source role may write it.

### 4.2 `app.ai_entitlement_event_receipts` — applied event ledger

Purpose: retain durable proof of event identity and sequence application independent of inbox retry state.

Columns:
- `event_id UUID PRIMARY KEY`
- `tenant_id UUID NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT`
- `source TEXT NOT NULL`
- `source_subscription_id UUID NOT NULL`
- `active_generation BIGINT NOT NULL CHECK (> 0)`
- `aggregate_sequence BIGINT NOT NULL CHECK (> 0)`
- `payload_sha256 CHAR(64) NOT NULL`
- `apply_result TEXT NOT NULL CHECK (apply_result IN ('applied','idempotent_replay','stale_rejected','quarantined'))`
- `applied_at TIMESTAMPTZ NOT NULL`
- `receipt_digest CHAR(64) NOT NULL`

Constraints/indexes:
- UNIQUE `(source, event_id)`
- UNIQUE `(tenant_id, source_subscription_id, aggregate_sequence)`
- INDEX `(tenant_id, applied_at DESC)`

A repeated event ID with same digest returns the original receipt. Same ID with different digest, or same sequence with another ID/digest, is a security conflict and quarantine. A higher sequence with a gap is retained as quarantined evidence but cannot advance projection/checkpoint. Stale lower sequence cannot mutate projection.

### 4.3 `app.ai_entitlement_consumer_state` — sequence and freshness watermark

One row per Tenant:
- `tenant_id UUID PRIMARY KEY REFERENCES app.tenants(id) ON DELETE RESTRICT`
- `source_subscription_id UUID NULL`
- `active_generation BIGINT NOT NULL DEFAULT 0 CHECK (>= 0)`
- `last_aggregate_sequence BIGINT NOT NULL DEFAULT 0 CHECK (>= 0)`
- `last_event_id UUID NULL`
- `last_event_digest CHAR(64) NULL`
- `last_source_watermark BIGINT NOT NULL DEFAULT 0 CHECK (>= 0)`
- `freshness_confirmed_at TIMESTAMPTZ NULL`
- `freshness_deadline TIMESTAMPTZ NULL`
- `state TEXT NOT NULL CHECK (state IN ('initializing','current','gap','conflict','quarantined','expired','revoked'))`
- `updated_at TIMESTAMPTZ NOT NULL`

This row is locked `FOR UPDATE` for every event/watermark/revocation application and for every reserve admission. It is the serialization point for Tenant authorization. Sequence and watermark are monotonic. A watermark may refresh freshness only when signed/authenticated, strictly newer than the stored watermark, source timestamp is not in the future beyond an explicitly bounded clock-skew allowance, and no unresolved gap/conflict/quarantine exists.

### 4.4 `app.ai_entitlement_emergency_denials` — deny-only override

Columns:
- `tenant_id UUID PRIMARY KEY REFERENCES app.tenants(id) ON DELETE RESTRICT`
- `source_subscription_id UUID NULL`
- `active_generation BIGINT NOT NULL CHECK (> 0)`
- `revocation_generation BIGINT NOT NULL CHECK (> 0)`
- `source_deny_event_id UUID NOT NULL UNIQUE`
- `source_evidence_digest CHAR(64) NOT NULL`
- `reason_code TEXT NOT NULL` (bounded allowlist; no free-form secrets)
- `received_at TIMESTAMPTZ NOT NULL`
- `revoked_at TIMESTAMPTZ NOT NULL`

Only monotonic deny operations are permitted. A duplicate with same event/digest is idempotent. Lower generation is stale. Same generation with different digest is a conflict. There is no grant, clear, lease-extension or plan-change operation. Reinstatement requires a strictly newer, fully approved ordered source lifecycle event and a separately specified owner-approved reactivation rule; emergency channel itself cannot restore access.

### 4.5 Reuse of existing TC generic tables

- `app.transactional_inbox` remains the durable transport/dedup/lease envelope where the existing RLS and worker access model can be safely extended. Use `source='commercial-control-plane-v1'`, `external_event_id=event_id`, `workspace_id=NULL`, and the exact canonical payload.
- Do not use `app.transactional_outbox` as the commercial source outbox. It is a TC-owned outbound effect table and has different ownership/commit semantics.
- Do not overload `app.projection_checkpoints` as the only authorization state. A generic search projection checkpoint does not represent subscription generation, revocation or freshness.
- Whether to reuse generic inbox or create a dedicated `app.ai_entitlement_event_inbox` is a migration-time decision after reviewing the exact current RLS policies and the worker role. The logical dedup key and fail-closed semantics above are mandatory either way.

## 5. Locking and transaction protocol

### 5.1 Source write
- All lifecycle writers lock Tenant head before subscription row.
- Activation/replacement increments Tenant active generation while head is locked.
- Subscription event sequence increments under the subscription row lock.
- State, sequence, audit, immutable outbox event and delivery row commit atomically.
- Plan/approval reads are locked in the common lock order; no network calls under locks.

### 5.2 TC event apply
One short TC transaction:
1. authenticate relay principal and verify envelope signature/digest/schema/type;
2. establish the approved service execution context (not a fabricated user TAC);
3. lock `ai_entitlement_consumer_state` for Tenant `FOR UPDATE`;
4. check Tenant identity mapping and active generation;
5. check event ID/digest replay and aggregate sequence continuity;
6. apply projection or persist quarantine/conflict evidence;
7. update consumer sequence/watermark only on valid contiguous apply;
8. write receipt, TC audit and required TC outbox evidence;
9. commit.

Projection, consumer state/checkpoint, event receipt, inbox applied status and audit must commit atomically. No acknowledgment is returned before commit.

### 5.3 TC reserve
Reserve must use the same serialization row and projection in the same TX-2 transaction:
1. lock consumer state `FOR UPDATE`;
2. lock projection `FOR UPDATE`;
3. reject if emergency denial exists, state is not current, any gap/conflict exists, projection is revoked/inactive, or `now() >= freshness_deadline`;
4. validate effective period, explicit operation/model allowlists and limits;
5. insert reservation with projection ID/version/generation/digest snapshot;
6. append audit/outbox and command receipt in the same TC transaction;
7. commit before any provider invocation.

This makes reserve-vs-revoke deterministic: whichever transaction obtains and commits the Tenant serialization lock first is ordered first. After revocation apply commits, no later reserve may use the revoked projection.

### 5.4 Emergency deny
Emergency deny uses a separately authenticated narrow TC function/endpoint and its own short transaction. It locks consumer state then projection in the same order as reserve, inserts/advances the deny generation, marks projection revoked and appends security audit. It does not wait behind ordered inbox gaps. It cannot issue normal grants. No external network request is performed while holding DB locks.

## 6. Index and query plan summary

| Object | Required index | Query purpose |
|---|---|---|
| Source subscription head | PK `tenant_id` | serialize Tenant generation |
| Source subscription | PK `id`; unique Tenant/idempotency; existing one-current partial unique | transition lookup and invariant |
| Source event journal | UNIQUE `(aggregate_id, aggregate_sequence)`; PK event_id | sequence replay/dedup |
| Source delivery | partial `(next_attempt_at,event_id)` for pending/failed; partial `(lease_until,event_id)` for delivering | relay claim/recovery |
| TC projection | PK `tenant_id` | reserve-time lookup |
| TC event receipt | PK `event_id`; UNIQUE `(tenant_id,subscription_id,sequence)` | replay and conflict detection |
| TC consumer state | PK `tenant_id` | serialization and freshness |
| TC emergency denial | PK `tenant_id`; UNIQUE deny event id | fail-closed deny check |
| Existing inbox | existing unique `(tenant_id,source,external_event_id)` and claim index | transport dedup/retry |

Avoid speculative GIN indexes, duplicate sequence indexes and indexes on raw JSON. Confirm with EXPLAIN (ANALYZE, BUFFERS) on disposable representative data before adding optional indexes.

## 7. Database role and privilege matrix

### Commercial source domain

| Principal | Allowed | Explicitly denied |
|---|---|---|
| `saas_commercial_runtime` | Existing lifecycle DML; INSERT source audit/outbox event/delivery within approved transaction | TC schema; delivery state direct edits except scoped relay result API; event UPDATE/DELETE |
| `saas_outbox_relay` | SELECT immutable undelivered event envelope; claim/update delivery lease; record TC receipt after authenticated response | Subscription/plan/approval/audit writes; event payload UPDATE/DELETE; arbitrary source DDL |
| `saas_commercial_migrator` | DDL and controlled backfill during approved migration | Runtime login use |

The commercial runtime should not grant relay read access to approval identity evidence or unrelated commercial tables. Relay reads only the minimum event and delivery columns.

### TC domain

| Principal | Allowed | Explicitly denied |
|---|---|---|
| `aiws_app` | Existing Tenant/Workspace client operations; read only if a future explicit product API requires a safe projection read | Projection/inbox/consumer state/emergency deny writes; cross-Tenant reads; bypass RLS |
| `aiws_entitlement_relay` (proposed LOGIN) | EXECUTE on narrowly scoped signed event-apply and deny-only functions; no direct table DML | General app tables, user data, reservation/ledger writes, projection direct DML, DDL, BYPASSRLS |
| `aiws_entitlement_owner` (proposed NOLOGIN functional role) | Minimal SELECT/INSERT/UPDATE on entitlement objects used by SECURITY DEFINER functions | Direct login; unrelated TC tables; unrestricted audit mutation |
| `aiws_migrator` | Existing migration-only DDL under controlled deployment | Runtime or relay use |
| `aiws_rls_helper` | Only helper function table privileges needed by the approved security model | Relay LOGIN and arbitrary application execution |

Role names are proposals, not existing roles. Do not create them until OAD-05/system-worker identity is resolved and the full LOGIN-role normalization, membership allowlist, RLS policy and privilege tests are extended. Never grant BYPASSRLS to relay or runtime roles. Do not grant the relay SELECT on `app.actor_context_keys`, source owner-approval tables or raw audit tables.

### RLS policy model

- Enable and FORCE RLS on every new TC table.
- `aiws_app`: no policy/grants for direct writes; projection read is not automatically exposed.
- `aiws_entitlement_owner`: access only through SECURITY DEFINER functions with fixed `search_path = app, pg_temp`; functions validate signed source identity and Tenant ID before any write.
- `aiws_entitlement_relay`: EXECUTE-only on allowlisted functions; no direct table privileges and no BYPASSRLS.
- `aiws_migrator`: existing migration policy only.
- SECURITY DEFINER function EXECUTE revoked from PUBLIC; explicit GRANT only to relay principal.
- Any role membership must be included in the TC-0108 normalization and login-role allowlist tests.

## 8. Important design blockers before executable DDL

1. **OAD-05 / service identity:** current TC TX commands are Workspace-user scoped; tenant-level service writes need an explicit worker identity contract. Resolve this without weakening TAC or spoofing a user.
2. **Commercial-to-TC Tenant identity mapping:** prove the commercial Tenant UUID is the same canonical TC Tenant UUID, or specify an immutable, owner-approved mapping table and lifecycle. Do not assume UUID equality from matching column types.
3. **Source heartbeat authority:** define the authenticated watermark issuer, monotonic sequence, clock-skew allowance and transport. A relay-generated timestamp is not source proof.
4. **Emergency deny authentication and transport:** define the source signer, key rotation/revocation, replay protection, delivery SLO and audit evidence. The deny channel must be operationally separate from the ordered relay.
5. **Current source plan-change semantics:** subscription terms are immutable in the current schema; decide how a plan change becomes a new generation/event before enabling that event type.
6. **Projection policy shape:** define stable operation/model identifiers and exact limit fields from immutable plan entitlements; no permissive defaults.
7. **Migration/rollback/retention:** determine online lock impact, event retention/archive, replay retention and safe rollback. Never delete applied source history or TC evidence merely to reclaim space.

These are design gates, not requests to change the already accepted 60-second/fail-closed/at-least-once baseline.

## 9. Lock impact and migration strategy (proposal only)

- Additive columns on commercial subscriptions require a bounded `ALTER TABLE`; validate existing rows with default sequence 0 before enabling event emission.
- New source tables are created empty; add FKs as NOT VALID then validate if table size/lock profile warrants it.
- TC projection/receipt/consumer/deny tables are new and empty. Create indexes after tables; use concurrent index creation only if the migration framework supports non-transactional steps and migration journaling safely. Do not improvise `CREATE INDEX CONCURRENTLY` inside a transaction.
- Add a small TC reservation snapshot FK/columns only after reviewing existing reservation triggers and append-only ledger rules. Do not rewrite or merge the legacy credit ledger.
- Backfill must not synthesize active projections from a live commercial read. A controlled source snapshot + signed baseline event is required, with source sequence/generation and owner evidence.
- Rollback is forward-only after any event is acknowledged: disable new emission/admission, preserve event/projection/receipt evidence, and repair forward. Do not DROP accepted history.

No migration SQL is included for execution in this design phase.

## 10. Acceptance gates before implementation

1. Resolve blockers 1–5 above.
2. Review exact TC-0108 role normalization and RLS policy-generation code before defining new role names.
3. Produce an executable DDL draft with named constraints/triggers and a reviewed lock plan.
4. Add disposable PG16/PG17 tests for source atomicity, TC event apply, worker privilege boundary, replay/gap/conflict, heartbeat expiry, emergency deny, reserve race and Tenant isolation.
5. Only then request separate authorization to add/apply migrations in the repository. No shared environment or production DDL is permitted by that authorization.

## 11. Disposition

This document is a physical design proposal only. No schema, role, grant, RLS policy, trigger, runtime route, provider adapter or UI/API contract has changed. No UI handoff is required. PR #127 must remain Draft/open/unmerged until the owner explicitly directs otherwise.
