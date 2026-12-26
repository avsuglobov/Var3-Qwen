# Disposable authenticated UI audit fixture

**Scope:** local/disposable PostgreSQL only. Not a production or staging provisioning mechanism.

## Owner approval

The project owner explicitly approved synthetic Tenant/Workspace/User identities for authenticated UI acceptance on 2026-12-26. This approval is limited to a **local disposable PostgreSQL database named exactly `aiws_audit`**. It does not authorize CI/shared/remote DB, staging, production, real customer data, or any production enablement.

## Safety gate

The fixture refuses to run unless all are true:

- `AIWS_TEST_FIXTURE_OWNER_APPROVED=1` is set for this locally approved disposable run;
- `AIWS_TEST_FIXTURE_ENABLED=1` is explicitly set;
- `AIWS_DB_DRIVER=postgres`;
- `DATABASE_URL` points to localhost and database name exactly `aiws_audit`;
- application base URL points to localhost.

Do not weaken these checks. Do not pass real customer data or credentials. Verify the database is disposable and contains no customer data before running. Never run against a shared or remote database.

## Lifecycle

`provisionUiAuditFixture({ baseUrl, adminCookie })`:

1. Uses a bootstrap-created administrator session.
2. Creates a synthetic Tenant Admin account through `POST /api/auth/users` and logs it in through `POST /api/auth/login`.
3. Creates a separate synthetic viewer account through the same user API and logs it in.
4. Inserts only the viewer's independent Platform Operator grant in the disposable DB, with a matching explicit fixture audit row. This is the only direct SQL seed; there is no public grant-management API in the current CORE contract.
5. Creates a pending Tenant through `POST /api/tenants/register`.
6. Activates it through the strict `POST /api/platform/tenants/{tenantId}/activate` route using the separate operator session.
7. Provisions the first Workspace through `POST /api/tenants/first-workspace`.
8. Creates a second Workspace through `POST /api/workspaces`.
9. Verifies both Workspace rows and the server-derived `workspace_selected` context through authenticated `GET /api/workspaces`.

Tenant, Tenant Admin membership, Workspace, Workspace membership, Workspace mapping, lifecycle transitions and their audit records are created by the application's normal HTTP services. The fixture does not insert or update those rows directly.

## Use from the UI audit harness

The UI-owned audit harness may replace its old direct-SQL Tenant fixture call with:

```js
import { provisionUiAuditFixture } from "./ui-audit-fixture.mjs";

const fixture = await provisionUiAuditFixture({
  baseUrl: BASE,
  adminCookie: bootstrapCookie
});
// Use fixture.tenantAdminCookie for authenticated Tenant UI browser state.
// Use fixture.operatorCookie only for Platform Operator screens.
// fixture.workspaceIds contains the two lifecycle-created Workspace IDs.
```

Set `AIWS_TEST_FIXTURE_ENABLED=1` only for the local disposable run. Do not persist cookies or generated passwords in artifacts/logs. Delete the disposable database and temporary secrets after acceptance.

## Verification

- `web/tests/ui-audit-fixture-safety.test.mjs` verifies explicit opt-in, local database, exact database name and local app host restrictions.
- The full HTTP fixture has **not yet been executed**. Run it only against a fresh local disposable PostgreSQL database.
- This fixture does not create real Tenant mappings, real operator grants, production credentials or real clients.
- Owner approval does not resolve OAD-05, Tenant identity mapping, production rollout, or any other release gate.
