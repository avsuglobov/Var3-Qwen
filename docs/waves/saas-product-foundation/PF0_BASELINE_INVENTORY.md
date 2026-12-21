# PF-0 — Baseline inventory and implementation gate

**Branch:** `saas/product-foundation`  
**Inspected HEAD:** `3bc93d5b412116c3d49f1d92c6a9cc59b6fa9394`  
**Date:** 2026-12-21  
**Status:** READ-ONLY CODE INVENTORY COMPLETE; DATA MAPPING NOT AVAILABLE

## 1. Executive result

The repository contains two distinct tenancy representations:

1. The active application runtime still uses the legacy `Workspace` registry and `workspace_members` model.
2. Transactional Core migrations define the target `app.tenants` → `app.workspaces` ownership model and separate tenant/workspace memberships.

They are not yet wired together by the application code inspected at this HEAD. A safe PF-1 cutover cannot be implemented by simply adding a tenant field to the existing request context or by assigning one Tenant per Workspace. The accepted OAD-01 explicitly requires a reproducible read-only analysis and an owner-approved 100% Workspace → Tenant map before TC-0201.

No customer database, staging snapshot, legacy `secrets.json`, workspace KV export, or payment/profile data was available through this GitHub source inspection. Therefore no real-world mapping, tenant grouping, or default-workspace disposition is asserted here.

## 2. Confirmed legacy runtime behavior

### 2.1 Workspace context

File: `web/lib/server/workspaces/context.ts`

- `WorkspaceRequestContext` contains only `workspaceId`, `userId`, and legacy workspace role.
- `DEFAULT_WORKSPACE_ID` is the literal `default`.
- `currentWorkspaceId()` returns null when no AsyncLocalStorage context exists.
- The module documentation and storage compatibility behavior treat missing context as the shared default namespace.
- `runWithWorkspace` and `enterWorkspaceContext` carry no Tenant identity.

### 2.2 Workspace registry and memberships

File: `web/lib/server/workspaces/index.ts`

- PostgreSQL runtime registry queries use legacy `workspaces` and `workspace_members` without `app.` schema qualification.
- File/SQLite fallback uses `aiws-ws:<id>` and `aiws-wsm:<workspaceId>:<userId>` keys.
- `WorkspaceInfo` has `id/name/slug/plan/createdAt`, but no Tenant ID.
- `createWorkspace` inserts a legacy workspace with a per-workspace `plan='free'`.
- Membership role is cached in-process in `memberCache`.
- `ensureUserWorkspace` creates a workspace when none exists.
- `activeWorkspaceIds` falls back to [`default`] when the registry is empty.
- Public route resolution and compatibility behavior are documented in this module.

### 2.3 Authentication

File: `web/lib/server/auth.ts`

- The runtime imports `enterWorkspaceContext` and `membershipRoleCached`.
- The documented request guard installs the legacy workspace context; this is not yet a Tenant context backed by `app.tenant_memberships` and `app.workspace_memberships`.
- The auth implementation retains legacy account/session storage and compatibility/open-mode behavior. This inventory does not change those contracts.

## 3. Confirmed Transactional Core schema

The following table names were extracted from the eight migration SQL files at the inspected HEAD.

| Migration | Relevant tables |
|---|---|
| TC-0102 | `app.users`, `app.tenants`, `app.tenant_memberships`, `app.workspaces`, `app.workspace_memberships`, tenant/workspace control and operator/support tables |
| TC-0103 | operations, receipts, inbox/outbox, audit events, actor context keys/nonces/sessions |
| TC-0104 | tenant/workspace-owned business entities including contacts, leads, conversations, tasks, calendar, documents, notifications and workspace settings |
| TC-0105 | `app.plans`, `app.plan_versions`, `app.subscriptions`, `app.usage_reservations`, `app.ai_usage_ledger`, `app.invoices`, `app.invoice_status_history`, `app.payment_operations` |
| TC-0106 | integration catalog/versions, tenant integrations, secret references, public routes, cursors |
| TC-0107 | blobs, attachment links, workspace snapshots, snapshot blob refs, search documents, projection checkpoints |

TC-0102 structurally requires every Workspace to belong to exactly one Tenant. Its workspace membership table also requires a corresponding membership in the same Tenant through a composite foreign key.

TC-0105 provides plan versions with JSONB entitlements and Tenant-scoped subscriptions. However, the complete TC-0101…TC-0108 migration set contains no table named `tenant_entitlements`. The PF implementation plan's reference to `tenant_entitlements` must therefore be reconciled with the actual schema contract before implementation; do not create a duplicate or assume that table exists.

The presence of migration files does not establish that they have been applied to any live database.

## 4. Accepted OAD-01 constraints

The accepted OAD-01 selects mapping option B:

- Group legacy Workspaces into one Tenant only when at least two independent evidence signals support the same company.
- A single signal is not enough for automatic grouping.
- Conflicting or insufficient evidence is reported for owner decision; do not infer ownership.
- A Workspace without members maps to a compatibility Tenant pending reconciliation.
- A user may belong to multiple unrelated Tenants, with independent Tenant and Workspace roles.
- Default Workspace handling must follow the OAD-01 D-01/D-02/D-03 rules after inspecting whether it contains business data.
- The approved map is the sole input to TC-0201. Migration code must not contain heuristics that decide Tenant ownership.

TC-0201 creates Tenant/Workspace/control rows and mapping records; it intentionally does not create memberships. TC-0202 migrates users. TC-0203 creates Tenant memberships first and Workspace memberships second.

## 5. Existing billing and AI usage mismatch

- `web/lib/server/billing/usage.ts` currently uses local monthly JSON counters and hard-coded legacy plan limits (as identified by the PF plan and the inspected source inventory).
- TC-0105 already defines the target reservation and append-only AI ledger tables.
- Legacy billing routes exist under `web/app/api/billing/**`; the legacy billing and usage tests include `web/tests/billing.test.ts`, `web/tests/billing-usage.test.ts`, and `web/tests/profile-and-billing.test.ts`.
- The target payment/usage workflows must not be activated by swapping storage calls without transactional command boundaries, idempotency, and reconciliation.

## 6. PF-1 implementation blockers

| Blocker | Why it blocks safe implementation | Required evidence |
|---|---|---|
| OAD-01 data map | Runtime has no Tenant ownership; guessing can merge unrelated companies or split one company | Read-only analysis output, evidence for each grouping, ambiguity report, owner-approved map checksum |
| Default Workspace | Legacy default may contain business data or be empty; its target handling differs | Read-only default data inventory and owner-approved D-01/D-02/D-03 choice |
| User/membership mapping | Legacy identity is in the auth block; target schema has global users and two membership layers | Source inventory, orphan/conflict report, approved migration mapping |
| Schema/API alignment | Legacy registry SQL uses `public.workspaces/workspace_members`; target schema is `app.workspaces/app.workspace_memberships` | Explicit cutover/compatibility design; no blind table rename |
| Entitlement schema | TC-0105 has JSONB `plan_versions.entitlements`, not a `tenant_entitlements` table | Reconcile PF plan wording with approved Transactional Core contract |
| Runtime availability | No repository connector operation supplies a customer/staging DB snapshot or allows running the read-only migration analysis | Authorized read-only export or staging snapshot; no production access inferred |

## 7. Next safe implementation sequence

1. Obtain an authorized read-only staging/export dataset for the OAD-01 analysis; produce the Workspace → Tenant proposal and default-data report. Do not write to the source.
2. Reconcile PF plan references to the exact TC-0102/TC-0105 schema, especially entitlement representation.
3. Build and review the legacy-to-target adapter/migration mapping with explicit handling of `default`, file/SQLite installations, orphan users, conflicting login hashes, and membership role conversion.
4. Only then implement PF-1 request context and route-by-route enforcement, with negative tests for missing Tenant context, spoofed Tenant IDs, cross-Tenant IDs, background jobs, public routes, and default-scope fallback.
5. Keep existing APIs and legacy storage behavior unchanged until the documented vertical cutover; no dual-write.

## 8. Verification status

- Source files and migration SQL were read from the exact PR #122 HEAD listed above.
- Schema table names were extracted from TC-0101…TC-0108.
- No local checkout or shell execution was available through the current GitHub connector session.
- No npm, Vitest, typecheck, lint, build, PostgreSQL, or E2E tests were run by this inventory.
- No migration was applied to any database.
- No application runtime code, UI, PR #121, or `main` was changed by this inventory.
