# W-4 Support — notification delivery, read acknowledgement and business-calendar SLA design

**Status:** CORE technical design proposal; not implemented or owner-approved  
**Date:** 2026-12-26  
**Design branch:** `saas/w4-product-foundation`  
**Source checkpoint:** `2a776d55fec968feab70f985b6fa3dd6c2af9c83`  
**Related:** `CORE-UI-010`, UI-CORE-007, `docs/architecture/transactional-core-implementation-v1.0.1/INBOX_OUTBOX_WORKER_DESIGN.md`

> This document is a design-only continuation. It does not authorize DDL, migrations, background-worker deployment, external email/webhook delivery, production route enablement, or a change to the current UI contract.

## 1. Executive conclusion

The current Support implementation has a useful read projection, durable subscription preferences and a narrow in-app fanout for public incident updates. It does not have a general notification dispatcher, read/acknowledgement state, or business-calendar SLA evaluation.

The next safe architecture should separate four concepts that must never be conflated:

1. **Domain event** — a ticket/incident/SLA fact committed by the Support domain.
2. **Notification intent** — a durable, tenant-scoped request to notify a recipient through a selected channel.
3. **Delivery attempt/result** — operational state of an in-app/email/webhook delivery.
4. **Recipient acknowledgement** — whether a specific recipient has read or explicitly acknowledged a delivered notification.

The existing `saas_support_notifications.status` must not be used as read state. A delivery status and a per-recipient acknowledgement are different facts with different lifecycles.

## 2. Current baseline (verified, not target behavior)

On CORE source SHA `2a776d55fec968feab70f985b6fa3dd6c2af9c83`:

- `GET /api/saas/product-blocks/support` returns Tenant-scoped ticket and notification projections.
- Tenant Admin can read Tenant tickets; member reads only tickets requested by that user.
- Notification subscriptions are persisted per Tenant/user. Only `in_app` is currently accepted.
- Ticket mutations append `saas_support_ticket_events`, but do not create notification delivery records.
- Public Platform Operator incident updates can synchronously fan out in-app rows for opted-in `incident.updated` recipients.
- Subscription and toggle responses return `dispatchEnabled:false`.
- No read/ack endpoint or read timestamp exists.
- SLA due/breach projection uses elapsed time only when no business calendar is configured. A configured calendar causes calculation to be deferred.
- `escalationRoles` is a projection; it does not assign a ticket or dispatch a notification.

The general Transactional Core outbox worker design already defines durable claim/lease/token fencing, at-least-once delivery, conditional completion and retry/dead-letter patterns. It is a design reference, not proof that the Support routes are already wired to that runtime.

## 3. Target architecture

### 3.1 Domain transaction and outbox

Every supported Support mutation that can produce a notification must atomically commit:

- the domain mutation (ticket/incident/SLA state);
- its append-only domain event;
- a durable notification event/outbox record;
- required audit evidence.

If the transaction rolls back, none of these records may remain. A notification must never be emitted from a fire-and-forget call after the domain transaction commits.

The event envelope should contain only:
- immutable event ID;
- Tenant ID;
- aggregate type and ID;
- event type and aggregate version/sequence;
- occurred-at timestamp;
- minimal, schema-validated event payload;
- idempotency/deduplication key.

Do not put ticket descriptions, comments, credentials, provider payloads or unnecessary personal data into the outbox envelope. Recipients and channel preferences should be resolved from authoritative Tenant-scoped records, not client-supplied recipient lists.

### 3.2 Recipient resolution and delivery records

Resolve recipients under a trusted server-side Tenant context. Apply current active membership and subscription rules at the defined resolution point. The design must choose and document whether recipients are snapshotted at event commit or at dispatch claim; do not mix both semantics.

Create one durable delivery record per logical recipient/channel. Suggested logical uniqueness:
- Tenant;
- event ID;
- recipient reference;
- channel.

A duplicate event or worker retry must not create a second logical delivery for the same recipient/channel. Do not rely on an in-memory Set or a random notification ID alone for deduplication.

The delivery state machine should align with the existing Transactional Core worker protocol:
- pending;
- delivering (with claim token and lease);
- delivered;
- failed/retry scheduled;
- dead-lettered after a separately approved bounded retry policy.

Claim work with row locking/skip-locked semantics and a lease. Complete/fail only with the current claim token. External provider calls occur outside the database transaction. Delivery is at-least-once; exactly-once external effects must not be claimed. Each receiver/provider adapter must use an idempotency mechanism where available.

Retry intervals, maximum attempts, retention and alert thresholds remain configuration/owner decisions for Support; do not silently copy defaults from another subsystem.

### 3.3 Channel adapters

**In-app**
- A committed in-app delivery makes a recipient-scoped feed item available to the authenticated recipient.
- In-app delivery and read acknowledgement are separate states.
- The API must never expose another Tenant's or another recipient's notification rows.

**Email**
- Not enabled by this design.
- Requires a separately approved Tenant-scoped sender/credential lifecycle, recipient validation, template/privacy review, bounce/failure handling and delivery evidence.

**Webhook**
- Not enabled by this design.
- Requires explicit Tenant endpoint registration, destination validation/SSRF controls, secret rotation, HMAC/signature verification, event versioning, retry and receiver idempotency.

The UI must not expose email/webhook controls until the respective adapter and security gates are implemented and accepted.

## 4. Read and acknowledgement model

A notification event/delivery row should remain immutable with respect to the fact that it was created and delivered. Read/ack state belongs to the recipient, not to the shared event.

Proposed model (logical, not DDL):
- notification/delivery identifier;
- Tenant ID;
- recipient reference;
- `read_at` nullable;
- `acknowledged_at` nullable only for notification types that require explicit acknowledgement;
- acknowledgement actor bound to the authenticated recipient;
- optional acknowledgement version/evidence for audit-sensitive events.

Required semantics:
- GET returns only the authenticated recipient's rows.
- Mark-read is idempotent; repeated requests preserve the first accepted timestamp.
- Explicit acknowledge is a distinct action from mark-read and must be enabled only for event types with an approved business meaning.
- A recipient cannot mark another user's notification as read/acknowledged, even if they are Tenant Admin, unless a separately approved delegated policy explicitly says otherwise.
- Cross-Tenant IDs return not-found without disclosing whether another Tenant's record exists.
- Bulk mark-read must be bounded and Tenant/recipient scoped.
- Read/ack mutation must not change delivery status or trigger a new delivery.

No UI read/unread/ack controls should be enabled until this model and its endpoints exist.

## 5. SLA business-calendar model

The current elapsed-time calculation is not sufficient when a business calendar is configured. A proper evaluator needs an immutable, versioned calendar definition with at least:

- IANA timezone;
- weekly working intervals;
- holiday/exception dates and overrides;
- effective-from/effective-to or version semantics;
- explicit treatment of DST transitions;
- deterministic handling of intervals crossing midnight, if supported.

SLA policy evaluation should bind each ticket to the applicable policy version and calendar version. Later edits to a calendar must not silently rewrite the historical basis of an existing ticket's due-time calculation.

The evaluator should calculate business minutes between the relevant start timestamp and current/evaluation timestamp. It must handle:
- start outside business hours;
- weekends and holidays;
- DST spring-forward and fall-back;
- paused/waiting states, if product policy chooses to pause the clock;
- first-response and resolution clocks independently;
- closed/resolved terminal states;
- policy/calendar changes during an open ticket.

### Product decisions still required

The following are intentionally unresolved:
1. Does `waiting_customer` pause resolution SLA, first-response SLA, both, or neither?
2. Which timezone is authoritative: Tenant, Workspace, or an explicit calendar timezone?
3. How are regional holidays and one-off working days supplied and approved?
4. Are SLA clocks reset on priority changes or only recalculated against the existing start?
5. Does first response mean any staff comment, an explicit `record_first_response` action, or a particular response event?
6. What is the precedence when both Tenant-specific and plan-default policies exist, and what happens if a plan changes while a ticket is open?

Do not infer these rules from current helper code or UI labels.

## 6. Escalation model

An escalation should be a durable decision, not a transient role list.

For each eligible ticket/policy threshold:
- calculate whether the threshold is breached using the applicable calendar and clock rules;
- create a stable escalation event with a deterministic idempotency key (for example, ticket + policy version + threshold + escalation generation);
- resolve eligible recipients from an approved Tenant-scoped role/membership mapping;
- write notification intents in the same transaction as the escalation decision;
- preserve an audit trail and prevent repeated scheduler passes from creating duplicate escalations.

Escalation does not automatically reassign a ticket. Assignment and notification are separate actions. The existing `escalationRoles` projection may remain a UI hint, but it is not proof of an executed escalation.

## 7. Security and operational requirements

- Tenant isolation is enforced in every read/write predicate and in database constraints where appropriate.
- Recipient identity is derived from authenticated server context, never trusted from request JSON.
- Tenant membership revocation must prevent new deliveries/reads according to an explicitly chosen policy; already delivered in-app records remain historical evidence unless retention policy says otherwise.
- Worker identity, authorization and audit context must satisfy OAD-05 before any live worker is enabled.
- Outbox claim/lease and stale-worker fencing must follow the approved Transactional Core protocol; a stale worker must not overwrite a newer claim's result.
- Logs must not contain secrets, full ticket comments, or sensitive provider payloads.
- Dead-letter inspection/replay requires a separately authorized operator action and audit.
- No production/staging DDL, migration or dispatch enablement is part of this design.

## 8. Acceptance plan

### Notification transaction and delivery
- Rollback after domain write but before outbox insert leaves no partial domain/event/outbox state.
- Rollback after outbox insert leaves no event or delivery intent.
- Concurrent workers claim each logical delivery safely.
- Expired lease can be reclaimed; stale claim token cannot complete a newer claim.
- Provider timeout/unknown outcome follows channel-specific idempotency/reconciliation; it is not marked delivered by assumption.
- Retry exhaustion moves to a durable dead-letter state with audit evidence.
- Replaying the same event does not duplicate recipient/channel delivery intents.

### Recipient isolation and acknowledgement
- Tenant A cannot list, read or mutate Tenant B notifications.
- User A cannot acknowledge User B notification, including when A is Tenant Admin.
- Repeated mark-read/ack requests are idempotent.
- Read/ack never changes delivery status.
- Deleted/revoked membership follows the explicitly approved retention and access policy.

### SLA and escalation
- Controllable-clock tests cover exact due-time boundaries.
- Calendar tests cover timezone, DST, weekends, holidays, exception days and interval boundaries.
- State-transition tests cover all approved pause/resume rules.
- Duplicate scheduler runs produce one escalation event per threshold generation.
- Escalation recipient resolution is Tenant-scoped and auditable.
- No notification is sent when the escalation rule is only projected but not durably committed.

## 9. Delivery sequence and gates

1. **Decision record:** owner resolves the six product-policy questions in §5 and confirms notification acknowledgement meaning.
2. **Security design:** close OAD-05/worker identity, recipient authorization, audit and operator replay model.
3. **Schema/transaction design:** map Support domain events into the approved durable outbox; prove transaction atomicity in disposable PG16/17.
4. **In-app phase:** implement recipient-scoped in-app delivery and read state only; no external channel.
5. **SLA phase:** implement versioned calendar evaluation and deterministic escalation event generation.
6. **External channels:** separately review and enable email/webhook only after credentials, destination and privacy controls are approved.

Each phase needs its own implementation, test evidence and owner gate. A passing synthetic test is not permission to deploy or enable live dispatch.

## 10. Explicit non-goals

This proposal does not:
- modify current routes or response DTOs;
- add/alter database tables or migrations;
- create a worker, cron, queue or deployment;
- enable email, webhook or live in-app dispatch beyond the currently existing incident feed;
- change tariffs, plan limits or SLA commercial promises;
- define unapproved business-calendar or escalation policy;
- authorize production/staging operations.

## 11. Source references

- `web/app/api/saas/product-blocks/[block]/route.ts`
- `web/lib/server/saas/product-blocks-contract.ts`
- `web/lib/server/storage/pg-migrations.ts`
- `web/app/api/platform/support/incidents/route.ts`
- `web/app/api/platform/support/incidents/[incidentId]/route.ts`
- `web/tests/saas-product-blocks-support-route.test.ts`
- `web/tests/platform-support-incidents-api.test.ts`
- `docs/architecture/transactional-core-implementation-v1.0.1/INBOX_OUTBOX_WORKER_DESIGN.md`
- `docs/coordination/handoffs/inbox/CORE-UI-010.md`
