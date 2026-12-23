# W-4.6.1 / TC-0201..TC-0205 implementation status

Updated: 2026-12-23

## Delivered in this branch

### TAC/TM runtime slice
- Compared the TypeScript canonical payload with `app.fn_actor_establish` in TC-0108: field order, UTF-8 HMAC input, and `floor(extract(epoch FROM p_until))::bigint::text` match. UUID text is now lowercased before signing to match PostgreSQL `uuid::text` even if an upstream UUID string is uppercase.
- Added single-use 128-bit nonce generation and HMAC assertion issuer using the existing in-memory deployment keyring. The runtime never reads signing secrets from PostgreSQL.
- Added Transaction Manager TX-1 registration / TX-2 execution path: durable idempotency registration, replay/conflict handling, bounded re-arm, fresh TAC assertion for each transaction, Tenant/Workspace fencing, operation claim, transactional audit/outbox hooks, immutable receipt, and conservative unknown-COMMIT response.
- Added explicit trusted context type and fail-closed TAC connection cleanup. A backend is discarded if session clear cannot be confirmed; dedicated unit tests cover both paths.
- Added a dedicated server-side TC PostgreSQL pool configured only by `AIWS_TXCORE_DATABASE_URL`, separate from the legacy W-3 pool. W-3 authentication and membership resolution continue through the existing store; TX-1/TX-2 use the dedicated `app_login` connection. The adapter does not accept request-body identity or activate by default. `AIWS_TXCORE_RUNTIME_ENABLED` must be explicitly true; the adapter verifies required TC schema objects, forced RLS on critical tables, both fence-read policies, absence of direct TAC-key read privileges, and rejects superuser/BYPASSRLS/migrator logins or a login that is not a member of `aiws_app`.
- Added canonical payload tests plus a static TypeScript/PostgreSQL SQL-contract test for field order, UTF-8 HMAC, expiry, nonce replay and backend session cleanup.
- Added a dedicated ephemeral PostgreSQL 16/17 GitHub Actions matrix (`w4-txcore-postgres.yml`) which applies immutable TC-0101..TC-0108 to disposable clusters, then applies the additive `TC-W4-001` fence-read policy extension to those disposable clusters only, and runs real SQL/TX tests using the non-privileged `app_login` principal.
- Added integration coverage for TAC signature acceptance and nonce replay, TX-1/TX-2 commit/replay/idempotency conflict, rollback atomicity, parallel same-key execution, Tenant/Workspace generation fencing, audit/outbox, simulated lost COMMIT acknowledgement and backend cleanup/reuse.
- The integration fixture creates a random 256-bit test-only TAC secret in a process-owned 0600 temporary keyring file and inserts the matching row only into the ephemeral `app.actor_context_keys`; both are destroyed with the runner/cluster.

### TC-0201..TC-0205 preparation kit
- Added a READ ONLY SQL preflight; it performs no DDL or DML. Synthetic CSV validator tests are now wired into the main CI job.
- Added the owner-review CSV contract and an offline validator for mappings, cross-Tenant membership consistency, unique identities, published plan versions, and one free subscription seed per Tenant.

## Acceptance still required

This is not yet a production-ready or route-enabled cutover:
1. The Transaction Manager now has a gated adapter to a dedicated least-privilege TC pool, but no current route has been switched to it. The normal application startup still uses the legacy storage migration path; TC-0101..0108 and the TC `app_login` credentials are not installed/configured by that path. `AIWS_TXCORE_DATABASE_URL` and `AIWS_TXCORE_RUNTIME_ENABLED` remain unset/disabled until separate owner approval.
2. The dedicated PG16/PG17 workflow is triggered but its result is pending. TX-1/TX-2 acceptance is not claimed until both matrix jobs pass on the final code HEAD.
3. A safe ephemeral test-key correspondence is implemented and will be exercised by the dedicated integration suite. This is not deployment key provisioning: no production/staging key or secret is committed, and no deployment keyring is provisioned. TAC runtime remains fail-closed until a trusted external provisioning channel delivers the production key and matching database row.
4. W-3 `saas_tenant_memberships.user_id` and `saas_tenant_workspaces.workspace_id` are TEXT; TC `app.users.id`, `app.tenants.id`, and `app.workspaces.id` are UUID. The W-3-to-TC context bridge now re-resolves the authenticated W-3 session and durable membership after the route guard, then accepts only actor/Tenant/Workspace identifiers that are UUID-compatible. Synthetic integration verifies an identical UUID set across both schemas. Non-UUID legacy identifiers are rejected and require explicit owner-approved TC-0201/0202 mapping; no cast/guess is performed.
5. The TC-0201..0205 CSV package cannot be populated without an authorized sanitized legacy export and owner-approved mappings. The validator is offline only; it does not connect to any database. CI now runs synthetic validator tests, including default-workspace rejection, cross-Tenant membership, login collision, unpublished plan, duplicate seed, and timezone validation.
6. TC-0204 commercial plan seed requires owner-confirmed entitlements. TC-0205 is blocked until that seed is approved.

## Findings requiring a separate schema/identity gate

- `app.fn_actor_establish` canonical construction is byte-order compatible with the TypeScript issuer. The database function additionally validates expiry against the database key row, actor status in `app.users`, nonce uniqueness, and records the backend-bound session. The application issuer uses the in-memory keyring; the corresponding `app.actor_context_keys` row must be provisioned through an approved secure channel before runtime can work.
- TC-0108 remains byte-identical to the v1.5.1 security reference. The required read-only Tenant/Workspace fence policies are isolated in `infra/txcore/w4/TC-W4-001-tenant-control-fence-read-policy.sql`; it also removes the baseline `FOR ALL` app policy from `workspace_control`, preventing app-role mutation of fencing generation/status; it is applied only by the disposable W-4 acceptance workflow, not by the production migration runner. It requires a separately approved migration plan before any shared-environment use.
- TC-0102/0103 define target identity tables under schema `app`; W-3 authorization continues to run first and is not replaced. The separate pool is intentional: the legacy W-3 store and TC `aiws_app` role have different schema/privilege contracts and must not be collapsed into one over-privileged connection. The explicit adapter converts only its resolved durable membership result and rejects non-UUID IDs. It does not synchronize/copy users or memberships: TC `app.users`, `app.tenant_memberships`, and `app.workspace_memberships` must be provisioned from the approved TC-0202/0203 mapping set. The normal application startup still does not apply TC-0101..0108.
- The current `app.audit_events.entity_id` column is UUID. The TM audit helper now rejects non-UUID entity identifiers and actions outside the database 1..128 character bound; callers must not pass arbitrary business strings.
- TC-0201 mapping remains owner-gated; the validator now rejects both `default` and `default-workspace` as approved Workspace identifiers and requires timezone-aware ISO-8601 subscription periods.

## Explicit non-actions
- No staging/production connection, DDL, DML, migration, credentials, key provisioning, deployment, enrollment, or cutover.
- No live payment activation.
- No OFQ-1 critical operational execution; critical execution remains disabled.
- No UI or design changes. UI audit is excluded from SaaS/architecture PRs.
- main and PR #122 were not changed; PR #127 remains Draft and unmerged.
