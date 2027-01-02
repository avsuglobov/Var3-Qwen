# CORE P0-F — Stage 3 Communications execution log

**Date:** 2027-01-02  
**Working branch:** `core/P0-F-COMMUNICATIONS-20270102`  
**Parent baseline:** `core/P0-F-LEGACY-CUTOVER-20270102` at `989500081250abf7d449857d80450fd4068763e1`  
**Status:** IN PROGRESS — command primitives added; no route cutover or domain acceptance claimed.

## Scope

Communications includes conversations, durable messages, channel/provider identity, inbound webhook boundaries, outbound delivery, retries, and workers. Every user mutation must use a server-derived Workspace context, TAC, RLS and `executeCommand()`; webhook/worker work must use separately provisioned trusted service principals. Provider network calls are not performed inside a database transaction.

## Implemented in this wave

- Added `web/lib/server/tx/commands/communications.ts`:
  - `createConversationCommand`: workspace-scoped source/external identity serialization, duplicate rejection, TC UUID identity, legacy projection envelope, audit and outbox.
  - `updateConversationCommand`: scoped update of mode/status/agent and projection; ownership and provider identity are not patchable.
  - `appendConversationMessageCommand`: durable `app.messages` child row, conversation update timestamp, audit and outbox in TX-2.
- `archiveConversationCommand` (new): tombstone archive (`status='closed'`, `txcore_archived` marker), audit and outbox in TX-2; no physical DELETE.
  - channel normalization maps legacy `site` to `web_widget` and `phone` to `api`, matching the existing physical schema.
- Added `web/tests/txcore-communications.test.ts` for create, duplicate rejection, update, message append and fail-closed validation.
- Extended P0-F CI workflow to typecheck and run the Communications command suite alongside CRM/REST/V1 regressions.

## CI evidence — initial command foundation

- Workflow [53303193984](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53303193984) — SUCCESS on exact code SHA `3f303edcd612d2f56fe995f75ce1ee47c9c41a42`.
- Registry fixture and discovery check PASS (128 API routes, 9 worker candidates; 87 remain unverified).
- Web TypeScript check PASS.
- Focused tests PASS: CRM 5, Communications 5, REST adapter 16, V1 API 10; total 36/36.
- CI predates the final documentation-only commit; tested Communications code is unchanged. No PG16/17 integration or route-level acceptance is claimed.
- Stacked Draft PR: [#185](https://github.com/avsuglobov/Var3-Qwen/pull/185), targeting the P0-F baseline branch; not merged.

## Second implementation wave — gated collection routes and PG harness

- Added `web/lib/server/tx/communications-runtime.ts`: user-TAC context resolution, TC read transaction with explicit actor-type verification, conversation read projection, and create/update/message command adapters.
- Added feature-gated integration in `/api/collections/conversations` GET/POST and item GET/PUT. Gate: `AIWS_TXCORE_COMMUNICATIONS_ENABLED`, default OFF.
- Added `POST /api/collections/conversations/:id/messages` behind the same OFF-by-default gate. It writes normalized child messages through the command boundary.
- Conversation DELETE now routes through the TC archive command while the Communications gate is on; the command preserves a tombstone and emits audit/outbox rather than physically deleting the row.
- Provider message append now serializes on Workspace + conversation + provider message ID. Same identity/same payload returns the existing message; same identity/different payload fails closed.
- Added a live PG integration test for user TAC, conversation/message persistence, provider dedupe, audit/outbox atomicity, sibling-Workspace RLS visibility and archive tombstone semantics.
- W-4 workflow was extended to include the P0-F stacked branch and Communications integration test path. The current PG16/17 run is being monitored; prior matrix attempts were cancelled by the workflow's cancel-in-progress concurrency policy after subsequent commits.
- Latest typecheck found a TypeScript inference issue in the new runtime and it was fixed in commit `7329a514cfd69162adb1192daed37064fc2551a5`; the newer CI run must confirm the fix.

## Verified CI evidence — command and PostgreSQL sub-gates

- [P0-F typecheck + unit/regression](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53304017118) — SUCCESS on code SHA `7329a514cfd69162adb1192daed37064fc2551a5`; registry fixture, TypeScript, 36/36 focused tests.
- [W-4 PG16/PG17](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53304098185) — SUCCESS on PR head SHA `d77f565efcfff00fa8690e81f60b69ce822f030d`.
- PostgreSQL 16: 24/24 TXCORE integration tests PASS; Communications user-TAC create/message/provider-dedupe/RLS test PASS.
- PostgreSQL 17: 24/24 TXCORE integration tests PASS; same Communications test PASS.
- This accepts the implemented TC command + gated collection adapter sub-slice only. It does NOT accept the full Communications domain cutover: delivery workers, Messenger/Avito/VK webhook commands, channel lifecycle, UI migration, archive/delete semantics and legacy backfill/parity remain open.

## Explicit non-completions / blockers

- Partial gated route integration exists: conversation collection GET/POST, item GET/PUT/DELETE (DELETE is a TC tombstone archive), and message POST are routed through the TC adapter when `AIWS_TXCORE_COMMUNICATIONS_ENABLED=true`. The flag remains OFF. Reply, AI, mail, Telegram, Messenger, Avito, VK and provider webhook routes are not cut over; route-by-route inventory and negative tests remain required.
- Existing physical schema has `app.conversations`, `app.messages`, and `app.channel_messages`, but no first-class `app.channels` entity. The latest PG16/17 acceptance confirms that the W-5 integration-account binding migration applies successfully; this is schema acceptance, not proof that every provider is provisioned or that communications routes consume the binding. Provider channel configuration and credentials must remain in the approved integration-account/secret boundary. Do not invent a parallel channel table or copy secrets into business rows.
- The current message append command is the authenticated user path. Provider inbound idempotency must be wired to the existing trusted webhook inbox/inbound command flow, not exposed to arbitrary user request payloads.
- Outbound `direction='out'` message append now writes `communications.message.delivery.requested` to the Transaction Core outbox in the same TX-2 commit, with message/conversation/channel identity and deterministic `tc-message:<message UUID>` provider idempotency key. This is a durable intent only; no provider I/O occurs in the command.
- Outbound delivery now has a committed per-message delivery intent in `app.transactional_outbox`. The delivery worker is still missing: claim/lease, provider adapter, persisted provider receipt, retry/dead-letter and uncertain-send reconciliation are not yet implemented. Do not retry an uncertain provider send without a provider-supported idempotency key or reconciliation rule.
- Existing legacy conversations embed messages in JSON. Backfill, source-ID mapping, projection parity, attachment/blob references, event history and dual-read comparison are not implemented in this wave.
- The latest PR-head workflow [53307136372](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53307136372) completed SUCCESS on `2b90bd91565ff1f3d8a69bf3e1f3f003e8871248`; both PG16 and PG17 jobs passed. The run covers TC/W-4 acceptance and explicitly applies the W-5 integration-account binding, worker-blob RLS, Telegram identity, CSAT and CRM extensions. It does NOT run the dedicated Communications unit/PG integration suite at this latest SHA, so it must not be presented as fresh Communications-specific acceptance. Earlier Communications PG16/17 evidence remains on `d77f565efcfff00fa8690e81f60b69ce822f030d`.
- No runtime flags are enabled, no credentials or real principals are provisioned, and no production/staging traffic is switched.

## Acceptance checklist

1. Complete route/action/worker inventory and per-method mapping; current gated coverage is limited to conversation collection/item and message append endpoints.
2. Add tenant-fenced read adapters and route adapters for conversation CRUD and message history.
3. Add channel lifecycle/configuration commands using approved integration-account bindings, with secrets remaining in the secrets boundary.
4. Wire inbound webhook events to trusted worker/webhook TAC, transactional inbox dedupe and message/conversation writes.
5. Add outbound delivery state machine: durable queued/sending/sent/failed/unknown states, leases, bounded retries, provider idempotency/reconciliation, and audit/outbox.
6. Add PG16/17 tests for user TAC, worker/webhook TAC, RLS, cross-tenant negatives, duplicate provider events, retry/conflict/busy, concurrent conversation creation, append-only message history, and outbox atomicity.
7. Add route-level feature gates default OFF; compare legacy projections and message ordering before any staging switch.
8. Keep this report synchronized with exact PR head, distinguish general TC/W-4 schema acceptance from Communications-specific tests, and record remaining blockers.

## Safety

No legacy writes are removed, no route feature flag is enabled, no provider send is executed by these command specs, no production/staging secrets or principals are created, no PR is merged, and `AIWS_PG_MULTI_PROCESS=1` remains fail-closed.
