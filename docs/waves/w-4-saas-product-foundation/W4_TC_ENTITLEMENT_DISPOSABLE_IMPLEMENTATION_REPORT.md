# W-4 — Disposable commercial outbox / TC entitlement implementation report

**Date:** 2026-12-25  
**Branch:** \`saas/w4-product-foundation\`  
**Status:** implementation candidate + disposable acceptance in CI; NOT production-enabled and NOT a shared-environment migration.

## 1. Delivered artifacts

| Artifact | Responsibility |
|---|---|
| \`infra/entitlements/001_commercial_outbox.sql\` | Commercial source subscription fixture, immutable signed outbox journal, atomic transition/audit/delivery insert, source freshness issuer, leased relay claim/ack/fail/quarantine functions. |
| \`infra/entitlements/002_tc_entitlement_projection.sql\` | TC mapping fixture, source-key verification, event receipts, sequence checkpoint, current projection, monotonic freshness, quarantine, emergency deny, atomic audit/outbox, FORCE RLS and function grants. |
| \`infra/entitlements/relay.py\` | At-least-once source→TC relay. TC commit precedes source ack; crash window is recovered by same-event replay. |
| \`infra/entitlements/test_entitlement_projection.py\` | Synthetic PostgreSQL integration suite; creates separate source and TC databases, synthetic Tenant UUIDs and test-only 256-bit keys. |
| \`infra/entitlements/README.md\` | Disposable-only execution contract and explicit non-claims. |
| \`.github/workflows/ci.yml\` | Added isolated PostgreSQL 16/17 matrix job for this acceptance suite. |

## 2. Important implementation decisions

### Dedicated TC event receipts, not generic \`app.transactional_inbox\`

The implementation uses \`app.ai_entitlement_event_receipts\` plus \`app.ai_entitlement_consumer_state\`. It does not write a synthetic TX operation or fake Workspace/user context into the generic inbox. The generic inbox's applied-operation ownership contract is coupled to a real tenant-scoped TC operation; OAD-05 is still open. The dedicated event receipt is the safer boundary for this tenant-level signed source stream and remains separate from TX-1/TX-2 operation idempotency.

### Privilege model

- Commercial runtime receives EXECUTE on the subscription transition and source freshness issuer only.
- Commercial relay receives EXECUTE on claim/ack/fail/quarantine only; it cannot SELECT signing keys or directly mutate event/delivery tables.
- TC relay receives EXECUTE on signed apply, freshness and emergency-deny functions only.
- TC functional owner is NOLOGIN/NOBYPASSRLS, owns only the projection/evidence objects and operates under FORCE RLS with a transaction-local tenant scope set only after signature and synthetic mapping verification.
- TC audit, receipt, quarantine and downstream outbox evidence are append-only.
- No \`app.system_op\` GUC or generic null-Tenant worker access is added.

### Ordering and replay

- Source transition locks Tenant head before subscription and writes source state, audit, signed immutable event and delivery row in one transaction.
- Relay claims due events with \`FOR UPDATE SKIP LOCKED\`, a bounded lease and claim token.
- TC verifies payload digest and HMAC before mapping and state mutation.
- TC enforces exact-next per-subscription sequence, rejects stale/conflicting events, fences older active-subscription generations, and commits receipt/checkpoint/projection/audit/outbox atomically.
- Source acknowledgement happens only after TC commit. A lost ack causes same-event replay and returns the original TC receipt.

### Freshness and emergency deny

- Commercial source issues signed monotonic freshness watermarks; relay cannot mint the timestamp or read the signing key.
- TC rejects non-monotonic/replayed watermarks and sets the lease deadline to the lesser of source confirmation + 60 seconds and TC receipt + 60 seconds.
- Emergency deny uses a separate TC key namespace and signature domain; it only advances a revocation generation. There is no grant, clear, reactivation or lease-extension function.

## 3. Acceptance coverage

The suite includes:
- source transition + audit + outbox + delivery atomicity;
- rollback leaves no state/audit/event;
- immutable source event journal;
- signature verification and invalid-signature rejection;
- TC apply and same-event replay;
- direct TC projection read/write denied to relay;
- direct source signing-key read denied to relay;
- sequence gap and same-sequence/different-event quarantine;
- duplicate event ID with changed digest quarantine;
- source-issued freshness and heartbeat replay rejection;
- TC audit/outbox evidence;
- relay crash after TC commit but before source ack, lease expiry, TC replay and final source acknowledgement;
- separate emergency deny signature and monotonic generation.

CI status must be read from the exact current PR head. A queued/in-progress run is not PASS. Both PG16 and PG17 jobs must complete successfully before acceptance can be claimed.

## 4. Explicit remaining gates

1. **Tenant mapping:** tests use a synthetic one-to-one mapping. Owner-approved commercial Tenant → canonical TC Tenant mapping remains absent. No real Tenant may be enabled.
2. **OAD-05:** remains independently open. This design does not resolve generic system operations or introduce \`app.system_op\`.
3. **Emergency transport:** TC deny verification/state mutation is implemented; signer provisioning, key rotation/revocation operations, independent transport, replay delivery and operational SLO are not.
4. **Reserve admission:** the projection is not yet wired into TC AI reserve/settle or a production admission function. This suite does not authorize provider calls.
5. **Commercial runtime integration:** the SQL is a disposable vertical slice; existing \`commercial-runtime.ts\` is not switched to emit these events.
6. **Plan changes:** event type remains disabled pending approved immutable-plan transition semantics.
7. **Production security/migration:** the test schema is not a production migration. Full integration with TC-0108's deployed role/login allowlist, grants, retention, rollback and operational runbooks requires a separately reviewed migration package.

No API/UI contract is changed; no UI handoff is required. No shared/staging/production DDL, credentials, provider calls, live charges, billing activation, deployment or cutover occurred.
