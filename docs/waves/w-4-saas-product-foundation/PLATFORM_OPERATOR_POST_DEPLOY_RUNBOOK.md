# Platform Operator grant — Post-Deploy runbook

**Status:** prepared; execution deferred until the production PostgreSQL database is deployed and its approved schema migrations are complete.  
**Branch:** `saas/w4-product-foundation`  
**Scope:** first manually approved grant only. This runbook does not authorize deployment, migrations, credentials provisioning, or any production database operation by itself.

## Security model

- A Platform Operator is an independent platform-level authority. Tenant Admin, Workspace Admin, legacy global admin, open/demo mode, and an empty auth configuration do not imply this grant.
- The production migration creates the empty `saas_platform_operator_grants` table only. It must never insert an active row, bootstrap an operator, or derive authority from an environment flag.
- Local tests use explicit in-memory fixtures under `web/tests/helpers` and service-level mocked transaction/query adapters. The test helper is not imported by application runtime code. No dev/test grant flag is added to the application.
- The production API continues to read only active rows from PostgreSQL and fails closed if the control-plane store is unavailable.
- The grant CLI is a one-time operational tool. It requires two distinct human identities (approver and executor), an approval evidence reference, a reason, an explicit database-name match, a command-line production acknowledgement, and a separate environment confirmation. It never creates or reactivates an existing grant.
- Grant insertion and `platform_operator.grant` audit insertion are one database transaction. An audit failure rolls back the grant.

## Preconditions — all required

1. Production PostgreSQL is deployed and reachable through the approved operator connection.
2. The approved deployment process has applied the application schema migrations, including `saas_platform_operator_grants` and `saas_control_plane_audit`. This CLI does not run migrations or DDL.
3. The target user, approver, and executor are existing active accounts in the encrypted global auth block (`.data/secrets.json`); the application does not maintain a relational `users` table for this account registry. The deployment owner verifies this out-of-band and records a protected identity-evidence reference.
4. The approver and executor are different people; neither is the recipient.
5. The approval is recorded in the organization's controlled change/approval system. The immutable ticket/decision reference is supplied as `--approval-ref`.
6. The operator has reviewed the target database identity and has authorization to perform the manual grant.
7. A current backup and database audit/log retention are confirmed by the deployment owner.

## Command

Run from the `web/` directory after dependencies are installed:

```bash
export DATABASE_URL='[approved production PostgreSQL connection string]'
export AIWS_PLATFORM_OPERATOR_GRANT_CONFIRM='GRANT PLATFORM OPERATOR'

node scripts/grant-platform-operator.mjs \
  --target-user '[recipient user id]' \
  --approved-by '[approver user id]' \
  --executed-by '[executor user id]' \
  --approval-ref '[immutable approval ticket or decision reference]' \
  --identity-evidence-ref '[protected reference proving all three account identities/statuses]' \
  --reason '[short business justification]' \
  --expected-database '[exact current_database() name]' \
  --confirm-production
```

The connection string must be supplied through the approved secret manager/session environment; never put it in shell history, a ticket, source control, or CI logs. Do not copy the command with placeholder values. The CLI prints the database name, server address and database role before making the change.

## CLI behavior

1. Refuses to run unless `DATABASE_URL`, the exact confirmation environment value, and `--confirm-production` are present.
2. Requires `--expected-database` to equal PostgreSQL `current_database()`.
3. Requires distinct recipient, approver, and executor identities. Because application accounts are file-backed in the encrypted global auth block rather than a SQL users table, active-account verification is performed by the deployment owner and its protected evidence reference is written to the audit metadata.
4. Acquires a transaction-scoped advisory lock.
5. Inserts a single active grant with `granted_by = approved-by`; if any row already exists for the recipient (active or revoked), the operation stops without changing it.
6. Inserts a `saas_control_plane_audit` event with action `platform_operator.grant`, executor as actor, recipient as target, and approval reference, identity-verification evidence reference and reason in metadata.
7. Commits both records together. Any failure rolls back both.

The tool intentionally has no `--force`, `--upsert`, or reactivation option. Revocation/regrant is a separate owner-approved process and must preserve the prior audit history.

## Post-grant verification

Use a read-only query under an authorized audit role:

```sql
SELECT user_id, status, granted_by, granted_at
FROM saas_platform_operator_grants
WHERE user_id = '[recipient user id]';

SELECT actor_user_id, action, target_type, target_id, outcome, metadata, occurred_at
FROM saas_control_plane_audit
WHERE action = 'platform_operator.grant'
  AND target_id = '[recipient user id]'
ORDER BY occurred_at DESC;
```

Expected: exactly one active grant row and a matching successful audit event with the approval reference. Do not expose the recipient's account identifiers in public logs or documentation.

Then verify through the authenticated platform approval flow:
- account without active grant → `403 platform_operator_required`;
- granted account → authorized platform lifecycle action;
- missing/unavailable control-plane database → `503` (fail closed).

## Rollback / failure handling

- If the CLI fails before COMMIT, it rolls back. Confirm neither grant nor successful audit event was committed.
- If the connection is lost during COMMIT, do not blindly rerun. Query both tables read-only first; the operation is idempotency-safe in the sense that the CLI refuses an existing row, but the operator must reconcile whether the first transaction committed.
- Never delete the audit event to reverse a grant. Revocation must be a separate audited state transition.
- Do not use manual SQL INSERT as a workaround for CLI failure.

## Deployment checklist entry

This step is mandatory after production DB deployment and schema migration, and before enabling platform Tenant approval operations. It remains **NOT EXECUTED** until the Post-Deploy owner records the approval reference, executor, target database identity, CLI result, and verification evidence.

Completion of this step does not authorize unrelated production changes, Tenant enrollment, payment activation, critical OFQ-1 execution, or broader platform runtime enablement.
