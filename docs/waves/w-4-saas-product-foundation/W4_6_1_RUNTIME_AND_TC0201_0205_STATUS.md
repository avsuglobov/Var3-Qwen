# W-4.6.1 / TC-0201..TC-0205 implementation status

Updated: 2026-12-23

## Delivered in this branch

### TAC/TM runtime slice
- Compared the TypeScript canonical payload with `app.fn_actor_establish` in TC-0108: field order, UTF-8 HMAC input, and `floor(extract(epoch FROM p_until))::bigint::text` match. UUID text is now lowercased before signing to match PostgreSQL `uuid::text` even if an upstream UUID string is uppercase.
- Added single-use 128-bit nonce generation and HMAC assertion issuer using the existing in-memory deployment keyring. The runtime never reads signing secrets from PostgreSQL.
- Added Transaction Manager TX-1 registration / TX-2 execution path: durable idempotency registration, replay/conflict handling, bounded re-arm, fresh TAC assertion for each transaction, Tenant/Workspace fencing, operation claim, transactional audit/outbox hooks, immutable receipt, and conservative unknown-COMMIT response.
- Added explicit trusted context type and fail-closed TAC connection cleanup. A backend is discarded if session clear cannot be confirmed; dedicated unit tests cover both paths.
- Exposed a client checkout from the existing application PostgreSQL pool and added a server-context-only Transaction Manager adapter. It does not create a second pool, accept request-body identity, or activate by default. `AIWS_TXCORE_RUNTIME_ENABLED` must be explicitly true, and the adapter verifies the required TC schema objects before returning the pool.
- Added canonical payload tests plus a static TypeScript/PostgreSQL SQL-contract test for field order, UTF-8 HMAC, expiry, nonce replay and backend session cleanup.

### TC-0201..TC-0205 preparation kit
- Added a READ ONLY SQL preflight; it performs no DDL or DML. Synthetic CSV validator tests are now wired into the main CI job.
- Added the owner-review CSV contract and an offline validator for mappings, cross-Tenant membership consistency, unique identities, published plan versions, and one free subscription seed per Tenant.

## Acceptance still required

This is not yet a production-ready or route-enabled cutover:
1. The Transaction Manager now has a gated adapter to the existing PostgreSQL pool, but no current route has been switched to it. The application database still uses the legacy storage migration path; the TC-0101..0108 app schema and dedicated least-privilege app login are not installed/configured by that path.
2. The TX-1/TX-2 adapter still needs a dedicated ephemeral PostgreSQL 16/17 integration workflow against the exact TC-0102/0103/0108 schema, including RLS, nonce replay, concurrent idempotency, rollback, pool reuse, and unknown-COMMIT recovery. Existing general PG checks are not this acceptance.
3. The deployment keyring is intentionally not provisioned in this repository or CI; no key secret is committed. TAC runtime remains fail-closed until a trusted external provisioning channel delivers the key and corresponding database row.
4. Current legacy Workspace IDs are TEXT while target app.workspaces IDs are UUID. Approved TC-0201 mapping and the target UUID assignment must exist before a request can build a target-schema TAC context.
5. The TC-0201..0205 CSV package cannot be populated without an authorized sanitized legacy export and owner-approved mappings. The validator is offline only; it does not connect to any database. CI now runs synthetic validator tests, including default-workspace rejection, cross-Tenant membership, login collision, unpublished plan, duplicate seed, and timezone validation.
6. TC-0204 commercial plan seed requires owner-confirmed entitlements. TC-0205 is blocked until that seed is approved.

## Findings requiring a separate schema/identity gate

- `app.fn_actor_establish` canonical construction is byte-order compatible with the TypeScript issuer. The database function additionally validates expiry against the database key row, actor status in `app.users`, nonce uniqueness, and records the backend-bound session. The application issuer uses the in-memory keyring; the corresponding `app.actor_context_keys` row must be provisioned through an approved secure channel before runtime can work.
- TC-0102/0103 define target identity tables under schema `app`; the current W-3 application authorization and legacy storage are separate application paths. The TC migration package is not run by `createPostgresDriverSingleton`. No automatic bridge from W-3 session identity to target `app.users`/membership rows is assumed.
- The current `app.audit_events.entity_id` column is UUID. The TM audit helper now rejects non-UUID entity identifiers and actions outside the database 1..128 character bound; callers must not pass arbitrary business strings.
- TC-0201 mapping remains owner-gated; the validator now rejects both `default` and `default-workspace` as approved Workspace identifiers and requires timezone-aware ISO-8601 subscription periods.

## Explicit non-actions
- No staging/production connection, DDL, DML, migration, credentials, key provisioning, deployment, enrollment, or cutover.
- No live payment activation.
- No OFQ-1 critical operational execution; critical execution remains disabled.
- No UI or design changes. UI audit is excluded from SaaS/architecture PRs.
- main and PR #122 were not changed; PR #127 remains Draft and unmerged.
