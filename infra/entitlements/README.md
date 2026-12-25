# W-4 disposable commercial outbox → TC entitlement projection

**Status:** executable acceptance/reference implementation only. It is not a production migration, deployment artifact, or enabled billing control.

## Files

- \`001_commercial_outbox.sql\` — isolated commercial source tables, immutable signed event journal, atomic subscription transition, durable delivery lease, source-issued monotonic freshness watermark, and relay claim/ack/fail/quarantine functions.
- \`002_tc_entitlement_projection.sql\` — isolated TC mapping fixture, signed event inbox/receipt, per-subscription sequence checkpoint, current projection, FORCE-RLS policies, append-only audit/outbox/quarantine evidence, monotonic freshness, and separate emergency deny function.
- \`relay.py\` — relay library. It commits TC apply before acknowledging source delivery. A crash between those commits causes the same event to replay and return the original TC receipt.
- \`test_entitlement_projection.py\` — integration acceptance against two separate disposable databases on one ephemeral PostgreSQL server.
- \`../\` CI — the main PR CI has a PG16/PG17 matrix job for this suite.

## Run locally

Requires PostgreSQL 16 or 17, Python 3.12+, and \`psycopg[binary]\`.

\`\`\`bash
python -m pip install "psycopg[binary]>=3.2,<4"
export ENTITLEMENT_TEST_ADMIN_URL='postgresql://<disposable-admin>:<password>@127.0.0.1:5432/postgres'
cd infra/entitlements
python -m unittest -v test_entitlement_projection
\`\`\`

The test creates uniquely named source and TC databases, creates synthetic UUIDs and 256-bit test-only HMAC keys, runs the SQL, and drops the databases and test roles. Do not point the URL at a shared, staging, or production server.

## Security and protocol boundaries

- The source event signature covers event identity, type, schema version, source Tenant, aggregate, sequence, active generation, source transaction, source timestamp, payload digest, and exact PostgreSQL \`jsonb::text\` payload.
- Relay cannot read signing keys or directly mutate event/projection tables. It can execute only bounded claim/ack/fail/quarantine functions in the source and apply/freshness/emergency-deny functions in TC.
- TC's functional owner is NOLOGIN and NOBYPASSRLS. FORCE RLS is active; the owner policy is tenant-scoped after a signed source envelope and synthetic mapping are verified.
- Source state, audit, immutable event and delivery row are committed in one transaction. TC receipt, consumer checkpoint, projection, audit and downstream outbox are committed in one transaction.
- Delivery is at-least-once. TC commit precedes source acknowledgement. Replays return the original receipt; changed event identity/digest, stale sequence, sequence gaps and conflicting generations are quarantined.
- Freshness is source-issued, HMAC-authenticated and monotonic. TC rejects replayed watermark sequence and does not allow the deadline to exceed 60 seconds from source confirmation or receipt time.
- Emergency deny uses a separate key table and signed message. It can only advance a revocation generation; no grant, clear, reactivation or lease-extension function exists.
- Plan-change event is intentionally absent from the source allowlist until immutable-plan transition semantics are approved.

## Explicit non-claims / activation gates

This suite does **not** prove:
- owner-approved commercial Tenant → canonical TC Tenant mapping (the fixture mapping is synthetic);
- real signer provisioning, key rotation/revocation operations, transport isolation, or emergency-channel delivery SLO;
- production RLS compatibility with the full TC-0108 role and login contract;
- integration with the existing commercial runtime, TC TX-1/TX-2 reserve path, provider adapter, or monetized billing;
- actual 60-second revocation SLO under network/process fault injection.

The SQL is a disposable vertical slice to prove the source/outbox/relay/inbox/projection transaction and privilege model. Do not apply it through the production migration runner. No real Tenant mapping is seeded; no API/UI contract or runtime route is changed.
