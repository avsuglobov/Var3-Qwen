# W-4 — TC AI entitlement projection contract

**Date:** 2026-12-25  
**Branch:** `saas/w4-product-foundation`  
**Status:** CORE design proposal with owner-accepted operational requirements; NOT implemented, NOT production-enabled.

## 1. Purpose and boundary

This document specifies the source-to-TC contract required before a TC-native AI reservation may authorize a provider call. It complements `W4_TC_NATIVE_AI_ACCOUNTING_CONTRACT_DESIGN.md`.

The commercial control plane remains the sole authority for subscriptions, published plan versions, commercial approvals and lifecycle transitions. TC receives a derived, versioned authorization projection. The projection is not a second editable subscription system and must never accept browser/client writes.

This proposal does not add tables, migrations, runtime routes, relay workers, provider calls, billing activation or shared-environment changes. Physical schema, retention and event ownership still require separate technical design and approval.

## 2. Current verified gap

The branch has:
- immutable published plan-version snapshots and owner-approval evidence;
- Tenant subscription states and owner-approved manual activation;
- a commercial entitlement evaluator reading the commercial PostgreSQL store;
- TC/TX transaction primitives and disposable PG16/PG17 acceptance.

The branch does NOT yet have:
- a transactional commercial outbox event for subscription/plan entitlement changes;
- a TC-owned durable entitlement projection;
- a sequenced, replayable source event stream consumed by TC;
- a bounded projection freshness/revocation guarantee.

The current commercial runtime writes audit records, but an audit row is not a delivery guarantee. It cannot be treated as an outbox. The current direct entitlement evaluator is not an atomic TC reservation authorization boundary. Therefore it must not be called from a route and treated as equivalent to a TC projection check.

## 3. Authority and ownership

| Data | Authority | TC behavior |
|---|---|---|
| Tenant subscription lifecycle | Commercial control plane | Consume verified events; never originate lifecycle changes |
| Published plan version and entitlements | Commercial control plane | Store immutable snapshot/digest for authorization |
| Owner approval evidence | Commercial control plane | Preserve source reference and digest; never manufacture approval |
| AI admission decision | TC transaction | Evaluate projection under the same transaction/lock as reservation |
| Usage reservation and token ledger | TC | Own reserve/settle/release transaction records |
| Provider execution outcome | Trusted provider adapter/reconciliation boundary | Not inferred from projection or subscription state |

A commercial cancellation/revocation is authoritative at source commit. TC may continue admitting work only within the explicitly approved propagation/freshness bound. If that bound is exceeded or delivery is uncertain, TC fails closed.

## 4. Event envelope — proposed v1

Every event is emitted from the same source transaction as the commercial state transition and its audit evidence.

Required envelope:
- `event_id`: globally unique immutable event identifier;
- `event_type`: allowlisted versioned type;
- `schema_version`: integer, initially 1;
- `tenant_id`: canonical Tenant UUID;
- `aggregate_type`: `tenant_subscription`;
- `aggregate_id`: source subscription UUID;
- `aggregate_sequence`: strictly increasing positive integer for this subscription aggregate;
- `occurred_at`: source commit timestamp in UTC;
- `source_transaction_id`: stable source transaction/evidence reference;
- `payload`: complete immutable state needed to construct the projection;
- `payload_sha256`: digest over canonical envelope payload;
- `approval_evidence`: source approval ID/reference/digest where the transition requires it.

Initial event allowlist:
- `commercial.subscription.activated.v1`;
- `commercial.subscription.plan_changed.v1`;
- `commercial.subscription.cancelled.v1`;
- `commercial.subscription.revoked.v1`.

Draft plan creation, unpublished plan edits and catalog display changes do not grant AI access and must not create an authorization-positive projection. Publishing a plan alone does not activate a Tenant subscription.

The payload must include subscription ID/status, immutable plan-version ID and version, complete AI operation/model allowlist and numeric limits, effective period start/end, currency/price only if the projection consumer genuinely needs them (otherwise omit), source sequence, approval evidence digest, and the source plan-entitlement snapshot digest. No credentials, payment instrument data, prompt content or provider secrets are permitted.

## 5. Sequencing, replay and conflict rules

1. The source increments `aggregate_sequence` under a row lock in the same transaction as the lifecycle change and outbox insert.
2. TC stores the last applied sequence per subscription aggregate.
3. An event with the same sequence and same event ID/digest is an idempotent replay and returns the original apply result.
4. An event with the same sequence but a different event ID or digest is a conflict; quarantine and alert, do not overwrite.
5. The next accepted event sequence is exactly last sequence + 1.
6. A higher sequence with a gap is quarantined pending replay/reconciliation. Do not skip the missing event.
7. A lower sequence is stale and cannot roll back projection state.
8. A duplicate event ID with changed envelope/payload digest is a security conflict.
9. Consumer acknowledgment is committed atomically with projection update and its audit/outbox evidence.
10. Rebuild/replay must be deterministic from the source event log; manual edits to projection rows are prohibited.

If a subscription can be replaced by another subscription for the same Tenant, the projection must also carry a Tenant-level active-subscription generation or equivalent source sequence. This prevents a delayed event from a previously active subscription from superseding a newer subscription. The exact generation owner and uniqueness rule require owner approval before physical design.

## 6. Projection content and admission predicate

The logical projection record contains:
- Tenant ID;
- source subscription ID;
- active-subscription generation;
- immutable plan-version ID and version;
- subscription status;
- effective period start/end;
- explicit AI operation class allowlist;
- explicit provider/model allowlist or policy reference with immutable version;
- token reservation ceiling and any approved per-operation limits;
- source aggregate sequence and event ID;
- source plan snapshot digest and event payload digest;
- approval evidence reference/digest;
- source occurred-at and TC applied-at timestamps;
- freshness deadline / maximum source age;
- revoked flag and revocation timestamp;
- projection schema version.

TC reserve may proceed only when all conditions hold in the reservation transaction:
- exactly one current projection exists for the Tenant and its active-subscription generation;
- projection status is active and not revoked;
- now is within the effective period `[period_start, period_end)`;
- projection has not exceeded its approved freshness deadline;
- no sequence gap, quarantine or unresolved source conflict exists;
- requested operation and model are explicitly allowed;
- requested token reservation is a positive safe integer and within every applicable limit;
- the immutable projection identity/version/digest is copied into the reserve receipt.

Missing, duplicate, stale, expired, revoked, malformed or scope-mismatched projection denies admission. No implicit free plan, legacy Workspace tariff, local JSON quota or fallback commercial read is allowed.

## 7. Revocation and freshness semantics

The source transaction is the point at which cancellation/revocation becomes authoritative. Because the source and TC are separate databases, instantaneous cross-database revocation cannot be claimed.

The owner has accepted these operational requirements for the design baseline:
- maximum source-commit-to-TC-committed-revocation-apply latency: **60 seconds**;
- maximum age of a positive authorization projection, measured from the last authenticated source freshness confirmation: **60 seconds**;
- event delivery: **at-least-once**, with durable retry until TC commit acknowledgment;
- gaps, conflicts, poison events, source/relay outage beyond the freshness bound and uncertain state: **fail-closed** for new reservations;
- a separate **deny-only emergency revocation channel** is required and must not depend on ordered outbox delivery.

The 60-second revocation objective is an upper bound, not a promise of instantaneous cross-database revocation. A source cancellation/revocation must be durably enqueued in the source transaction, and TC must commit the revocation within 60 seconds of that source commit. If delivery or apply cannot meet the bound, the positive projection lease expires no later than 60 seconds after the last authenticated freshness confirmation, and TC denies new reservations.

A positive projection must be backed by an authenticated freshness confirmation no older than 60 seconds. Merely having no newer lifecycle event is not proof of freshness. The source/relay protocol therefore needs a heartbeat or equivalent signed watermark that can refresh the lease without changing subscription entitlements. Its cadence and transport are implementation details, but no refresh may extend the lease beyond 60 seconds from the source confirmation timestamp. Missing, invalid, delayed or replayed freshness confirmations cannot extend the lease.

The emergency channel carries only a Tenant/subscription deny or revocation with a monotonic revocation generation and authenticated source evidence. It may immediately invalidate a positive projection, but it can never activate a subscription, extend a lease, change a plan or grant an entitlement. Emergency revocation is idempotent; once a generation is applied, older activation/plan events cannot restore access. A subsequent reactivation requires a new authorized source lifecycle event with a strictly newer generation and complete approval evidence.

A newer cancellation/revocation must dominate all older activation/plan-change events. Once applied, replay of an older event cannot reactivate the projection.

## 8. Required source-side transaction changes (future, approval-gated)

The commercial source must atomically:
1. lock and validate the current subscription and immutable published plan version;
2. validate owner approval evidence where required;
3. apply the lifecycle transition and increment aggregate sequence;
4. append the commercial audit record;
5. insert the complete outbox event with stable event ID and payload digest;
6. commit all of the above together.

The existing commercial runtime currently writes audit records but does not implement this outbox contract. This is a known implementation prerequisite, not a feature inferred from the current audit table.

The relay must publish/retry at-least-once. It must not delete unacknowledged events. Delivery success is not projection success; only TC's committed apply receipt advances the consumer checkpoint.

## 9. Disposable acceptance matrix required before any route integration

Use only disposable PostgreSQL instances. Test both PG16 and PG17 where the TC transaction path is involved.

- source lifecycle transition and outbox event commit atomically;
- source transaction rollback leaves neither state change nor event;
- stable event ID and payload digest across relay retries;
- exact-next sequence applies; same-event replay is idempotent;
- same sequence/different digest conflicts and quarantines;
- sequence gap blocks projection advancement and AI admission;
- stale lower sequence cannot overwrite newer projection;
- old subscription event cannot supersede newer Tenant active-subscription generation;
- cancellation/revocation blocks the next reservation after projection apply;
- expired/stale projection fails closed;
- source outage and relay outage cause positive projection lease expiry at 60 seconds after the last authenticated freshness confirmation;
- freshness heartbeat/watermark refresh is authenticated, monotonic, replay-resistant and cannot extend the lease beyond 60 seconds;
- source cancellation/revocation is applied in TC within 60 seconds of source commit, or the positive lease expires and blocks new reservations;
- emergency deny-only revocation bypasses the ordered event stream, is idempotent and cannot grant/restore access;
- emergency revocation generation dominates delayed or replayed older activation/plan events;
- unsupported operation/model, missing limits and malformed snapshots fail closed;
- TC projection update, checkpoint, audit and outbox are atomic;
- reservation reads/locks projection in the same TX-2 transaction as reservation;
- concurrent revoke/reserve has deterministic serialization and no post-revocation admission after revoke commit is observed;
- cross-Tenant RLS/fencing prevents reading or applying another Tenant's projection;
- replay/rebuild produces the same projection digest and sequence.

No provider is called in these tests. No real usage, money, credits or payment behavior is asserted.

## 10. Explicit blockers and non-goals

This design does not resolve:
- owner approval of canonical accounting authority and OAD-03/OAD-08/OAD-10 decisions;
- detailed heartbeat cadence, transport authentication and operational alert thresholds within the accepted 60-second freshness/revocation bounds;
- exact commercial event ownership and sequence-generation schema;
- physical TC projection schema and separately governed migration;
- provider attempt persistence and ambiguous-outcome reconciliation;
- approved over-reservation policy;
- token-to-credit conversion, pricing, money, invoices or payments;
- integration of Mail, Telegram, STT or other provider routes.

No provider route may be connected to TC until these blockers are resolved, the projection and relay are implemented and accepted, and a separate explicit owner authorization is given.

## 11. Owner-accepted operational baseline

The owner accepted the following requirements on 2026-12-25: (1) source commit to applied revocation ≤60 seconds; (2) positive projection freshness ≤60 seconds from authenticated source confirmation; (3) fail-closed on gaps, conflicts, expiry or uncertainty; (4) separate deny-only emergency revocation; (5) at-least-once event delivery with durable retry and commit acknowledgment. These are design requirements only; they do not authorize a schema migration, provider execution, billing activation or production rollout.

## 12. Disposition

This is a design-only contract. No database schema, API response, UI contract, provider route or runtime behavior is changed by this document. PR #127 remains Draft/open/unmerged; `main` is unchanged.
