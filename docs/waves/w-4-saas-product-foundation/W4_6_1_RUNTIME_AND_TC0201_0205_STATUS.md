# W-4.6.1 / TC-0201..TC-0205 implementation status

Updated: 2026-12-23

## Delivered in this branch

### TAC/TM runtime slice
- Added exact TAC canonical payload construction (field order and floor(epoch seconds) match TC-0108).
- Added single-use 128-bit nonce generation and HMAC assertion issuer using the existing in-memory deployment keyring. The runtime never reads signing secrets from PostgreSQL.
- Added Transaction Manager TX-1 registration / TX-2 execution path: durable idempotency registration, replay/conflict handling, bounded re-arm, fresh TAC assertion for each transaction, Tenant/Workspace fencing, operation claim, transactional audit/outbox hooks, immutable receipt, and conservative unknown-COMMIT response.
- Added explicit trusted context type and fail-closed TAC connection cleanup. A backend is discarded if session clear cannot be confirmed.
- Added canonical payload tests.

### TC-0201..TC-0205 preparation kit
- Added a READ ONLY SQL preflight; it performs no DDL or DML.
- Added the owner-review CSV contract and an offline validator for mappings, cross-Tenant membership consistency, unique identities, published plan versions, and one free subscription seed per Tenant.

## Acceptance still required

This is not yet a production-ready or route-enabled cutover:
1. Runtime PostgreSQL pool construction and dedicated app-login configuration have not been wired into the Next.js application. No current route has been switched to Transaction Manager.
2. The TX-1/TX-2 adapter needs live ephemeral PostgreSQL 16/17 tests against the exact TC-0102/0103/0108 schema, including RLS, nonce replay, concurrent idempotency, rollback, pool reuse, and unknown-COMMIT recovery. CI on the code commit must be green before acceptance.
3. The deployment keyring is intentionally not provisioned in this repository or CI; no key secret is committed. TAC runtime remains fail-closed until a trusted external provisioning channel delivers the key and corresponding database row.
4. Current legacy Workspace IDs are TEXT while target app.workspaces IDs are UUID. Approved TC-0201 mapping and the target UUID assignment must exist before a request can build a target-schema TAC context.
5. The TC-0201..0205 CSV package cannot be populated without an authorized sanitized legacy export and owner-approved mappings. The validator is offline only; it does not connect to any database.
6. TC-0204 commercial plan seed requires owner-confirmed entitlements. TC-0205 is blocked until that seed is approved.

## Explicit non-actions
- No staging/production connection, DDL, DML, migration, credentials, key provisioning, deployment, enrollment, or cutover.
- No live payment activation.
- No OFQ-1 critical operational execution; critical execution remains disabled.
- No UI or design changes. UI audit is excluded from SaaS/architecture PRs.
- main and PR #122 were not changed; PR #127 remains Draft and unmerged.
