# UI Support compatibility review — 2026-12-26

## Reviewed refs

| Stream | Exact HEAD / source SHA | Purpose |
|---|---|---|
| UI-frontend at start of review | `5a231163c217517c9eb818cf3f8eeb8577f28804` | Starting UI source |
| CORE `saas/w4-product-foundation` | `c44ac969a505eb558407c3cf705ef9c9a8791043` | Approved branch-level compatibility target under CD-008 |
| Coordination at start of review | `7bddf1418a74aecd25fb129619d20b4e254b502b` | Current contracts, handoffs, decisions and blockers |

CORE source was reviewed read-only. No CORE code, database, migrations, tests, PR #127 or `main` changes were made.

## Confirmed CORE contract

Source: CORE `web/app/api/saas/product-blocks/[block]/route.ts` at `c44ac969a505eb558407c3cf705ef9c9a8791043`.

- `GET /api/saas/product-blocks/support` is guarded by `guardTenantApi` and resolves the current Tenant, user, Workspace and Tenant role from server context.
- Response fields: `tickets`, `ticketEvents`, `slaPolicies`, `incidents`, `components`, `incidentUpdates`, `notificationSubscriptions`, `inAppNotifications`, `notificationDispatchEnabled`.
- Tenant Admin sees Tenant-scoped tickets; a member sees only tickets where `requester_user_id` is the current user. This is server-side filtering.
- Ticket SLA projection includes policy version, first-response/resolution due timestamps, breach booleans, escalation roles and `businessCalendarCalculation`.
- If a business calendar is configured, due timestamps are null and breach evaluation is deferred; the projection says `businessCalendarCalculation: "deferred"`. UI must not display this as “within SLA”.
- `inAppNotifications` is scoped to the current Tenant and recipient, and only returns notification rows tied to public-visible incidents.
- The API explicitly returns `notificationDispatchEnabled: false`. Subscription creation/update also reports dispatch disabled.
- Ticket mutations append `saas_support_ticket_events`, but the reviewed implementation does not dispatch recipient notifications for those events. No read/ack field or mark-read endpoint was found in the reviewed route.
- The support status/incident read model is public-visible for incidents and components; Platform Operator-only incident authoring is separate and is not exposed by the Tenant Support screen.

Related CORE source: `web/lib/server/saas/product-blocks-contract.ts` defines ticket states, SLA policy validation and escalation role selection.

## UI implementation

Added on `UI-frontend`:
- `web/components/support/support-view.tsx` — Support consumer with loading, refresh, malformed-response, unauthenticated, forbidden and service-unavailable states; ticket list, ticket event history, SLA projection, saved in-app incident notifications, service components and public incidents.
- `web/app/(app)/support/page.tsx` — route `/support`.
- `docs/audits/UI_SUPPORT_COMPATIBILITY_20261226.md` — this review.

UI behavior is deliberately read-only. It does not infer role permissions, create notifications, mark notifications read, or claim ticket/SLA delivery. When the CORE response says dispatch is disabled, the page displays that limitation. Calendar-based SLA is shown as not evaluated. Ticket visibility remains determined by CORE.

The route is not added to the existing sidebar navigation in this change: the accepted navigation contract in `web/tests/nav.test.ts` fixes the current menu to 11 sections and the current change does not revise that product/navigation decision. The route can be opened directly at `/support`.

## Handoff

Created `Coordination/docs/coordination/handoffs/inbox/UI-CORE-007.md` (Coordination commit `0d748c32f30d95df5be4f25a027207a97efcac6a`).

UI-CORE-007 requests CORE clarification/implementation for:
1. recipient-scoped ticket and SLA notification delivery;
2. notification read/acknowledgement semantics and endpoint;
3. explicit “not evaluated” SLA state when a business calendar is configured;
4. whether escalation roles are informational only or trigger server-side dispatch.

## Verification status

- Source review: completed against the exact CORE SHA above.
- UI source files: created/updated on the UI branch; exact latest branch SHA must be re-read after writes.
- Tests: no tests were modified, disabled, or run by this review.
- CI: not yet confirmed on the new UI commits. Prior run `51906477963` was queued on the starting UI SHA `5a231163...`; it is not evidence for the new Support implementation.
- Authenticated UI acceptance and production integration: not performed or claimed.
- PR #127: remains outside this UI change; no merge or PR mutation was performed.

## Next step

Continue with Support user flows only after confirming the remaining CORE contract boundaries. Do not enable notification controls until dispatch and acknowledgement semantics are implemented and documented by CORE.
