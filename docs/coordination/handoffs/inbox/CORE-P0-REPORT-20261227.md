# CORE-P0-REPORT-20261227 — предварительный отчёт CORE по Tenant isolation

- **Дата:** 2026-12-27
- **Роль:** CORE — Architecture, Security, DB, Storage, API
- **Тип:** read-only investigation / preparation
- **Статус:** RECEIVED; detailed preparation still required; NOT an implementation authorization
- **Inspected main SHA:** `a31262264c97db5b0fa04ea3b80563a5a239b660`
- **Inspected Coordination SHA:** `77555eeabf2ffe37362ead18cc56d00c02ea43e7`
- **PR #136:** OPEN, NOT MERGED
- **Changes:** no code, tests, CI, docs, branch or PR changes by CORE in this report

## 1. Confirmed findings

CORE confirms the P0 root cause is systemic Tenant/Workspace context handling, not an isolated endpoint defect.

- `web/lib/server/auth.ts`: `guardApi()` enters workspace context before asynchronous Tenant validation.
- `web/lib/server/api-keys.ts`: `guardV1()` has analogous `enterWorkspaceContext()` behavior.
- `web/lib/server/workspaces/context.ts`: ALS `runWithWorkspace()` exists but is not used at the problematic request boundary.
- `web/lib/server/store.ts`: missing ALS context falls back to `DEFAULT_WORKSPACE_ID`.
- `web/app/api/v1/leads/route.ts`: uses shared `getServerStore()`, relying on correct request context.
- System default is also used for a public system-route registry; therefore simply banning all default access would break legitimate system operations. System and customer data access must be separated explicitly.

Run-002/run-003 runtime evidence recorded in PR #136: Tenant A could read, update and delete Tenant B data; lists/notifications were not isolated; both tenants' records were found in `workspace_kv(default,'aiws-db-v2')`. API v1 also used the default pool.

## 2. Required decomposition

1. **P0-1 Tenant context boundary:** validate identity/Tenant/membership/Workspace in a safe order, then run the full async handler inside the correct ALS context; fail closed.
2. **P0-2 Default fallback:** prohibit implicit default fallback for customer operations; define explicit narrowly scoped system access.
3. **P0-3 API v1 and all routes:** inventory and fix `guardV1`, `withV1`, `guardApi`, `guardTenantApi`, `getServerStore`, `DEFAULT_WORKSPACE_ID`, and direct Store consumers.
4. **P0-4 legacy default data migration:** separate plan with backup, mapping, quarantine of ambiguous records, reconciliation and rollback. Do not execute without separate owner approval.
5. **P0-5 HTTP + PostgreSQL acceptance:** production Next runtime, Tenant A/B, parallel requests, CRUD/list/search/notifications/API v1, spoofed Workspace, missing context, and physical DB separation.

## 3. Acceptance direction

- A reads own record: allowed.
- A reads/updates/deletes B: 403/404.
- Lists, search and notifications are tenant-separated.
- API key A only reads/writes Workspace A.
- Spoofed Workspace and missing context fail closed.
- SQL inspection proves physical separation; no customer records silently land in default pool.
- Parallel request tests prove no cross-request context leakage.

## 4. Coordination gate issue

CORE reported that some expected documents were missing at the paths it checked in Coordination, while `AGENT_MANDATORY_GATE.md` and `MASTER_DEVELOPMENT_ROADMAP.md` were available. The current Coordination HEAD must be rechecked before any next action. Do not use archive branches as current sources.

## 5. Work not performed

- No source code or test changes.
- No workflow or CI changes.
- No branch or PR created.
- No migration or database operation.
- No tests run by this preparation report.

## 6. Required next CORE deliverable

Complete the detailed preparation without code: full route/Store consumer inventory; endpoint-by-endpoint Tenant/Workspace/auth/Store/risk/fix matrix; explicit system-default access model; safe ALS request boundary; separate migration strategy; final HTTP+PostgreSQL test matrix; small implementation slices with acceptance criteria. Publish the detailed handoff in Coordination before requesting owner approval.

**Owner gate:** no implementation, migration, branch creation or PR until the owner separately approves a concrete stage.
