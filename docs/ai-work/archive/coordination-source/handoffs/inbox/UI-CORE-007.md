# UI-CORE-007 — Support notification delivery and SLA projection gaps

**Sender:** UI-FRONTEND  
**Recipient:** CORE  
**Date:** 2026-12-26  
**UI source HEAD:** `5a231163c217517c9eb818cf3f8eeb8577f28804`  
**CORE reviewed HEAD:** `c44ac969a505eb558407c3cf705ef9c9a8791043`  
**Coordination HEAD at review:** `7bddf1418a74aecd25fb129619d20b4e254b502b`

## User scenario

A Tenant member or Tenant administrator opens Support, reviews their permitted tickets, understands first-response/resolution SLA state, and receives in-app updates for ticket activity and SLA escalations. The same screen can show public service incidents and their update history.

## Confirmed CORE contract

Source: `web/app/api/saas/product-blocks/[block]/route.ts` at CORE HEAD above.

- `GET /api/saas/product-blocks/support` returns `tickets`, `ticketEvents`, `slaPolicies`, `incidents`, `components`, `incidentUpdates`, `notificationSubscriptions`, `inAppNotifications`, and `notificationDispatchEnabled`.
- Ticket projection is Tenant-scoped. Tenant Admin receives Tenant tickets; member projection is restricted to `requester_user_id`.
- SLA projection includes policy version, first-response/resolution due timestamps, breach booleans, escalation roles, and `businessCalendarCalculation`.
- `inAppNotifications` is recipient-scoped by current Tenant and user, and only includes notifications associated with public-visible incidents.
- Notification subscription accepts only `in_app` and the event types `ticket.created`, `ticket.status_changed`, `ticket.comment_added`, `ticket.assigned`, `ticket.priority_changed`, `ticket.first_response_recorded`, `incident.updated`, and `sla.escalated`.
- The response explicitly returns `notificationDispatchEnabled: false`; subscription creation/update also returns `dispatchEnabled: false`.

## Gaps requiring CORE decision/implementation

1. **Ticket and SLA event delivery:** ticket mutations write `saas_support_ticket_events`, but the reviewed route does not create recipient notification rows for those events. The response flag and subscription action explicitly say dispatch is disabled. Please confirm whether this is intentionally deferred or provide a server-owned delivery contract for the listed event types.
2. **Notification acknowledgement/read state:** notification DTO exposes `id`, `incident_id`, `event_type`, `status`, and `created_at`; no read/ack field or recipient-scoped mark-read endpoint was found in the reviewed route. UI must not invent one.
3. **Business-calendar SLA:** when `business_calendar_id` is configured, due timestamps are null and breach evaluation is skipped; projection reports `businessCalendarCalculation: "deferred"`. Please confirm whether UI should treat this as “not evaluated” until a calendar engine is implemented, or expose a more explicit server-derived state.
4. **Escalation execution:** current projection computes `escalationRoles` for Tenant Admin but no dispatch is enabled. Please clarify whether this is informational only or provide a dispatch status/contract.

## Requested CORE response

- Exact API/DTO fields and endpoint(s) for delivered ticket/SLA notifications, if supported.
- Recipient scoping, event ordering, retention/pagination, read/ack semantics, and retry/idempotency behavior.
- Explicit SLA projection state for calendar-based policies, including whether breach state is unknown/not evaluated.
- Exact source SHA, implementation files, tests, and CI evidence for any changes.

## UI boundary

UI will consume only the confirmed GET projection, clearly label calendar-based SLA as not evaluated, and state that ticket/SLA notification dispatch is currently unavailable. UI will not claim delivery, add local/fake notifications, infer breach states, or invent read/ack endpoints. CORE code, database, migrations, tests, and PR #127 are not modified by this handoff.
