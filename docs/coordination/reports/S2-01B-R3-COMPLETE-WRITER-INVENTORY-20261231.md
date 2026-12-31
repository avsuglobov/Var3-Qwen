# S2-01B-R3 — W-3 / Transaction Core SQL-writer, migration, trigger, job and administrative-path inventory

**Date:** 2026-12-31  
**Branch:** `Coordination`  
**Parent report:** S2-01B-R2, commit `9915e15f2bf03ae27fc70fd039281495b0fbe42c`  
**Coordination baseline for this report:** `9915e15f2bf03ae27fc70fd039281495b0fbe42c`  
**CORE source snapshot:** `b7d4803f90edabfe15c3ee6036ab26a3bd1dd24d`  
**Main snapshot cross-check:** `b93751331bd12a7b7e32db38946447afdaf5383e`  
**Disposition:** documentation-only; no implementation authorization.

## 1. Executive summary

This report expands R2's W-3 lifecycle inventory to include the legacy Workspace store, W-3 schema bootstrap, TC migration chain and supplemental SQL, database triggers/functions, app and infrastructure schedulers, test/audit fixtures, privileged operator scripts, TAC key administration, and the TC command/outbox write path.

The repository evidence establishes several important facts:

1. W-3 lifecycle writes are not limited to the dedicated Tenant control-plane services. The legacy Workspace service still exposes `createWorkspace`, `addMember`, and `ensureUserWorkspace`; these mutate `workspaces` and `workspace_members` without creating or updating `saas_tenant_workspaces` / `saas_tenant_memberships` in the same code path. This is a confirmed R3 synchronization gap.
2. W-3 PostgreSQL schema and seed/bootstrap behavior is implemented in `web/lib/server/storage/pg-migrations.ts`; it creates Tenant tables, commercial/onboarding tables, several mutation-guard triggers, and the outbound delivery outbox. The application store initializes this migration path at runtime.
3. TC's schema and security behavior is split across TC-0101…TC-0108, plus supplemental OFQ1 and W4 SQL. TC migrations define security triggers and RLS policies; they do not automatically synchronize W-3 Tenant/Workspace lifecycle records into TC.
4. TC command execution writes `app.operations`, `app.audit_events`, `app.transactional_outbox`, and `app.operation_receipts`, while reading `app.tenant_control` and `app.workspace_control` as fences. No current SaaS API route invokes the TC command adapter, and the adapter is explicitly gated.
5. The repository includes direct privileged/admin writers: platform-operator grant issuance, commercial-owner approval issuance, TC migration/provisioning/key rotation/corrective-wave tooling, and isolated test/audit fixtures. Some test/audit fixtures perform destructive `TRUNCATE` operations against their configured database; they are not production lifecycle APIs, but their target-isolation controls are part of the administrative risk surface.
6. No repository artifact proves that all external/manual SQL, DBA activity, deployed cron/systemd units, third-party admin tools, or environment-specific scripts have been enumerated. The inventory is exhaustive for the identified tracked paths and search surface described below, not proof of absence of untracked or out-of-repository writers.

**R1–R4 disposition:** no top-level blocker is closed. Confirmed sub-findings are recorded as evidence-closed below; unresolved identity, outbox, lifecycle synchronization, topology and authority decisions remain `OPEN/BLOCKER`.

## 2. Scope, evidence method and limitations

### 2.1 Snapshots inspected

- CORE implementation branch: `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`, HEAD `b7d4803f90edabfe15c3ee6036ab26a3bd1dd24d`.
- Coordination branch at report start: `9915e15f2bf03ae27fc70fd039281495b0fbe42c`.
- Main cross-check: `b93751331bd12a7b7e32db38946447afdaf5383e`.

The direct file reads below were made against the named CORE snapshot. Repository-wide GitHub code-search results are indexed against the repository default branch (main) and were used as a supplementary discovery mechanism, not treated as proof that a path is identical on every branch.

### 2.2 Discovery method

- Enumerated the tracked repository tree (2,158 entries at the Coordination snapshot; recursive tree response was not truncated).
- Filtered tracked SQL, migration, infrastructure, script, workflow, scheduler, Tenant, Workspace, Outbox and administrative paths.
- Searched code for direct SQL patterns and table identifiers including `saas_tenants`, `saas_tenant_memberships`, `saas_tenant_workspaces`, `workspace_members`, `app.users`, `app.tenants`, `app.tenant_memberships`, `app.workspace_control`, `app.tenant_control`, `transactional_outbox`, `app.actor_context_keys`, and `saas_platform_operator_grants`.
- Opened relevant source, migration, workflow, fixture and administrative files and recorded concrete SQL/trigger/job sites.

### 2.3 What this evidence cannot establish

A Git tree and source search cannot prove the absence of:
- untracked scripts or files excluded from the repository;
- manual SQL or direct database writes by operators/DBAs;
- deployment-only cron, Kubernetes CronJobs, external schedulers, systemd overrides or managed database jobs not checked into this repository;
- external admin consoles, migration services, data-import vendors or integration services;
- PostgreSQL objects installed manually or retained from older releases but absent from current migration sources;
- production grants, triggers, publications/subscriptions, replication consumers, DSN targets or live database topology.

These are explicit evidence gaps, not presumed empty categories.

## 3. W-3 application SQL-writer inventory

### 3.1 Tenant lifecycle tables

| Writer | SQL objects / effects | Entry point or authority | Finding |
|---|---|---|---|
| `registerGreenfieldTenant` — `web/lib/server/tenant-registration.ts` | Inserts `saas_tenants`, `saas_tenant_memberships`, `saas_control_plane_audit`; advisory transaction lock and replay lookup | `POST /api/tenants/register`; authenticated session actor | W-3 transactional writer |
| `activatePendingTenant` — `web/lib/server/tenant-activation.ts` | Locks platform grant, Tenant and memberships; updates Tenant status/generation and every membership generation/version; inserts audit | `POST /api/platform/tenants/[tenantId]/activate`; strict platform operator | W-3 transactional writer |
| `createTenantWithAdmin` — `web/lib/server/tenant-control-plane.ts` | Inserts Tenant, initial Tenant Admin membership and audit | Service primitive; active platform operator grant rechecked in transaction | W-3 transactional writer |
| `changeTenantStatus` | Updates `saas_tenants.status/closed_at`; audit | Service primitive; active platform operator grant | W-3 transactional writer |
| `registerWorkspaceMapping` | Inserts `saas_tenant_workspaces` with `pending_review`; audit | Service primitive; active platform operator grant | W-3 transactional writer |
| `approveWorkspaceMapping` | Updates mapping to approved with actor/time; audit records approval reference | Service primitive; active platform operator grant | W-3 transactional writer |
| `setTenantMembership` | Upserts role/status/version/revocation fields in `saas_tenant_memberships`; enforces last-active-admin rule; audit | Service primitive; active platform operator grant | W-3 transactional writer |
| `provisionTenantWorkspace` | Inserts `workspaces`, `workspace_members`, approved `saas_tenant_workspaces`; may update `saas_onboarding_runs`; audit | `POST /api/workspaces`; Tenant Admin rechecked under lock | W-3 transactional writer |
| `provisionFirstTenantWorkspace` — `web/lib/server/tenant-first-workspace.ts` | Inserts Workspace, initial Workspace membership, approved Tenant mapping and audit | `POST /api/tenants/first-workspace`; active Tenant Admin + generation epoch | W-3 transactional writer |
| Legacy `createWorkspace` — `web/lib/server/workspaces/index.ts` | Inserts `workspaces` | Legacy Workspace service; callable by application paths outside the Tenant provisioning primitive | **Confirmed R3 gap:** no paired Tenant mapping in this function |
| Legacy `addMember` — `web/lib/server/workspaces/index.ts` | Upserts `workspace_members` role | Legacy Workspace service | **Confirmed R3 gap:** no paired Tenant membership or TC mirror update in this function |
| `ensureUserWorkspace` — `web/lib/server/workspaces/index.ts` | Ensures a Workspace for a user; its path uses legacy Workspace storage | Called by auth/bootstrap flow | Requires call-site and lifecycle classification; not proven to create a Tenant mapping |
| `POST /api/workspaces/switch` | Updates the active Workspace in the encrypted auth/session block; no durable Tenant lifecycle row is changed | Authenticated session; durable W-3 resolver checks non-default Workspace | Session-state writer, not a lifecycle table writer |
| `POST/PATCH/DELETE /api/auth/users` | Mutates user and session data in encrypted auth block; password hashes/salts remain in that auth block | Platform-admin guarded auth APIs | Not a W-3 PostgreSQL Tenant/TC identity writer |

### 3.2 Legacy Workspace and membership paths

The legacy Workspace module is a material addition to the earlier R2 inventory:

- `createWorkspace(name, creator?)` writes `workspaces`.
- `addMember(workspaceId, userId, role)` writes/upserts `workspace_members`.
- `ensureUserWorkspace(userId)` is reached from `web/app/api/auth/bootstrap/route.ts`.
- `runTickAcrossWorkspaces` enumerates active Workspaces and runs a callback in Workspace context; it is an application scheduler/fan-out path, not itself a Tenant/TC mirror writer.
- `registerPublicRoute` writes default-scope `workspace_kv`, not Tenant lifecycle tables.

The repository search also found `workspace_members` inserts in the first-Workspace and Tenant Workspace provisioning services, as well as in fixtures and tests. The legacy service functions above do not, by themselves, guarantee a matching approved `saas_tenant_workspaces` row or `saas_tenant_memberships` row. No evidence proves that every call site to the legacy functions is unreachable for a Tenant-mapped Workspace.

### 3.3 Tenant-scoped product and commercial writers (adjacent, not identity lifecycle)

These do not directly mutate canonical Tenant membership or Workspace mapping, but they are SQL writers carrying Tenant IDs and therefore belong in a broad Tenant-boundary inventory:

- `web/app/api/saas/product-blocks/[block]/route.ts`: writes Tenant-scoped assistants/versions, knowledge sources/documents, onboarding runs, import jobs/rows, support tickets/events/notifications, subscriptions and commercial/payment/legal records. It reads `saas_tenant_memberships` and `saas_tenant_workspaces` for authorization/validation; those reads are not membership lifecycle mutations.
- `web/lib/server/saas/commercial-runtime.ts`: writes plan catalog/version state, subscriptions and commercial audit; reads/locks `saas_tenants` to validate active Tenant status. It does not change Tenant status or membership.
- `web/lib/server/saas/quota-runtime.ts`: reads Tenant status, subscriptions, approved Workspace count and active membership count; no lifecycle write to those authority tables.
- `web/lib/server/storage/postgres.ts`: generic Workspace-scoped storage writes/deletes `workspace_kv`, `blobs` and `search_docs`; these are business-data writers, not Tenant registry writers.

This distinction matters: Tenant-scoped data writers are not automatically Tenant lifecycle writers, but they depend on the lifecycle registry being accurate.

## 4. W-3 migration and schema-bootstrap inventory

### 4.1 Application PostgreSQL bootstrap

`web/lib/server/storage/pg-migrations.ts` (1,376 lines in the inspected snapshot) is the application PostgreSQL schema bootstrap. It is invoked by the application storage path and is not an isolated migration package equivalent to TC's migration runner.

It creates or alters, among other objects:

- `workspaces`, `workspace_members` and the legacy business tables;
- `saas_tenants`, `saas_tenant_workspaces`, `saas_tenant_memberships`;
- `saas_platform_operator_grants`, `saas_control_plane_audit`;
- commercial owner approvals, plan/catalog/version and subscription objects;
- onboarding runs/templates, import jobs/rows, support and commercial records;
- `outbound_delivery_outbox` and its claim/tenant indexes;
- `pg_schema_meta` version tracking and additive constraints/indexes.

It also contains trigger functions and triggers for:
- commercial owner approval immutability/authorization guard;
- plan-version immutability;
- subscription immutability;
- AI credit ledger append-only behavior;
- AI credit lot immutability;
- AI usage reservation transition guard;
- AI provider usage append-only behavior;
- assistant/knowledge/document/support event/commercial document immutability guards.

The migration file includes permission catalog seed inserts. These are schema/bootstrap writers, not runtime Tenant membership synchronization.

### 4.2 TC migration chain

The inspected TC migration chain consists of:

| Migration | Main scope | Trigger / writer implications |
|---|---|---|
| `TC-0101-migration-ledger-env.sql` | Migration ledger and environment binding | Writes migration ledger; no Tenant lifecycle projection |
| `TC-0102-schema-A-identity-tenancy.sql` | `app.users`, `app.tenants`, `app.tenant_memberships`, `app.workspaces`, `app.workspace_memberships`, `app.tenant_control`, `app.workspace_control`, operator/support/analytics identity objects | Defines canonical TC identity and fence tables; `app.users.pass_hash/pass_salt` are NOT NULL |
| `TC-0103-schema-BJ-core-tac.sql` | Operations, receipts, Inbox, Outbox, audit events, actor keys/nonces/sessions | Defines operation, receipt, Inbox and Outbox integrity trigger functions and triggers |
| `TC-0104-schema-C-business.sql` | Business objects | Defines assignee/notification-recipient membership guard triggers |
| `TC-0105-schema-D-billing-ai.sql` | Usage reservations and AI ledger | Defines usage-user and reservation-scope guard triggers |
| `TC-0106-schema-E-integrations.sql` | Integrations | No trigger/function declaration found by the source scan |
| `TC-0107-schema-FG-blobs-projections.sql` | Blob/projection surfaces | No trigger/function declaration found by the source scan |
| `TC-0108-security-layer.sql` | Roles, grants, RLS, security functions and immutable-record triggers | Defines actor/session establishment, password-change and operator/support/analytics routines, RLS policies, membership guard and append-only triggers |

TC migration runner: `infra/txcore/migrate.py`. It applies the TC migration manifest against its configured target and records checksums in `migration.schema_migrations`. It is separate from the W-3 application startup migration path. The TC runtime adapter does not apply these migrations.

### 4.3 Supplemental TC / entitlement SQL

Beyond TC-0101…0108, the tracked tree contains additional SQL surfaces that must not be conflated with the baseline TC migration chain:

- `infra/txcore/ofq1_corrective_journal_bootstrap.sql`: creates the OFQ1 corrective journal.
- `infra/txcore/ofq1_corrective_routine_install.sql`: installs `ops.apply_ofq1_corrective_wave` and writes the corrective journal.
- `infra/txcore/ofq1_runner_role_bootstrap.sql`: creates/configures the OFQ1 runner role.
- `infra/txcore/w4/TC-W4-002-ai-usage-operation-integrity.sql`: installs the TC operation-link integrity guard trigger for usage reservations.
- `infra/entitlements/002_tc_entitlement_projection.sql`: installs entitlement projection/quarantine/freshness/emergency-deny functions and immutable triggers; its functions write TC entitlement projection, receipts, audit and outbox tables.
- `infra/entitlements/relay.py`: calls `app.fn_apply_entitlement_event`; this is a cross-system entitlement relay path, not W-3 Tenant lifecycle authority.

These supplementary objects require independent deployment inventory. Their existence does not prove that they have been installed in any particular environment.

## 5. Trigger and database-function inventory

### 5.1 W-3 triggers identified in application migration

| Trigger family | Object(s) protected | Purpose |
|---|---|---|
| `saas_commercial_owner_approval_guard` | `saas_commercial_owner_approvals` | Validates protected approval mutations |
| `saas_plan_version_immutable` | `saas_plan_versions` | Prevents unauthorized mutation of published/immutable plan versions |
| `saas_subscription_immutable` | `saas_tenant_subscriptions` | Guards subscription lifecycle mutation |
| `saas_ai_credit_ledger_append_only` | `saas_ai_credit_ledger` | Rejects update/delete |
| `saas_ai_credit_lot_immutable` | `saas_ai_credit_lots` | Rejects update/delete |
| `saas_ai_usage_reservation_guard` | `saas_ai_usage_reservations` | Enforces reservation state transition rules |
| `saas_ai_provider_usage_append_only` | `saas_ai_provider_usage` | Rejects update/delete |
| `saas_assistant_versions_immutable` | `saas_assistant_versions` | Protects version records |
| `saas_knowledge_documents_immutable` | `saas_knowledge_documents` | Protects document versions |
| `saas_support_ticket_events_append_only` | `saas_support_ticket_events` | Rejects update/delete |
| `saas_legal_document_versions_immutable` | `saas_legal_document_versions` | Protects legal document versions |
| `saas_commercial_terms_versions_immutable` | `saas_commercial_terms_versions` | Protects commercial terms versions |

No trigger was identified in the W-3 application migration that atomically mirrors changes in `saas_tenants`, `saas_tenant_workspaces`, `saas_tenant_memberships` or `workspace_members` into TC `app.tenants`, `app.tenant_control`, `app.workspace_control` or TC membership tables.

### 5.2 TC triggers identified

| Migration | Trigger(s) / guard family | Purpose |
|---|---|---|
| TC-0103 | `operations_committed_immutable`, `operations_transition_guard` | Operation state/committed-record invariants |
| TC-0103 | `receipts_match_operation` | Receipt matches committed operation |
| TC-0103 | `inbox_operation_scope_guard` | Inbox operation scope integrity |
| TC-0103 | `outbox_operation_scope_guard` | Outbox creator-operation scope integrity |
| TC-0104 | `tasks_assignee_member_guard`, `calendar_assignee_member_guard`, `notification_recipients_member_guard` | Enforces assignee/recipient Workspace membership |
| TC-0105 | `usage_reservations_user_guard`, `ai_usage_ledger_user_guard`, `ledger_reservation_scope_guard` | Enforces usage-user and reservation scope |
| TC-0108 | `tenant_memberships_guard` | Protects TC membership update invariants |
| TC-0108 | `audit_events_append_only`, `ai_usage_ledger_append_only`, `invoice_status_history_append_only`, `operation_receipts_append_only` | Rejects mutation of append-only records |
| TC-W4-002 | `reservation_tc_operation_guard` | Enforces reservation-to-TC-operation link integrity |
| Entitlement projection SQL | `entitlement_receipts_immutable`, `entitlement_quarantine_immutable`, `entitlement_audit_immutable`, `entitlement_outbox_immutable` | Protects entitlement evidence/outbox records |

Trigger inventory above is based on tracked migration source. It is not a live `pg_trigger` catalog dump and cannot prove which triggers exist in a deployed database.

## 6. TC runtime SQL writers and administrative routines

### 6.1 Transaction Manager

`web/lib/server/tx/tm.ts` is the identified application runtime writer for TC transactional command records:

- TX-1 inserts `app.operations`; on conflict it reads/locks the existing operation and may update a registered/retry state.
- TX-2 reads `app.tenant_control` and `app.workspace_control` with `FOR SHARE` to enforce generation/status fences.
- Successful command execution inserts `app.audit_events`, `app.transactional_outbox`, and `app.operation_receipts`, then updates `app.operations` to committed.
- The command adapter uses a dedicated TC pool from `AIWS_TXCORE_DATABASE_URL` and fails closed unless `AIWS_TXCORE_RUNTIME_ENABLED=true` plus role/schema/RLS/fence checks pass.
- The code comment and current route integration gate state that no current SaaS API route invokes `executeServerCommand`.

This is a TC command-ledger writer, not a W-3 lifecycle synchronizer. It reads TC fences but the inspected command path does not update Tenant/Workspace fence rows or synchronize W-3 membership.

### 6.2 TC privileged/administrative writers

| Path | SQL effects | Administrative role |
|---|---|---|
| `infra/txcore/migrate.py` | Applies TC-0101…TC-0108 and records migration ledger/checksum | Migration principal/operator |
| `infra/txcore/provision_tac_key.py` | Inserts `app.actor_context_keys` | Controlled TAC key provisioning |
| `infra/txcore/tac_rotation.py` | Disables/retires and inserts `app.actor_context_keys` | Controlled TAC key rotation/revocation |
| `infra/txcore/ofq1_corrective_wave.py` + SQL routine | Executes corrective routine and journals attempt/result | OFQ1 runner/attestor workflow |
| `infra/entitlements/relay.py` | Invokes entitlement projection function; function writes TC projection/audit/outbox | Entitlement relay identity |
| `web/scripts/tac-establish.integration.mjs` | Inserts temporary `app.users` and `app.tenants`; deletes fixtures | Integration-test process only |
| `infra/txcore/w1_suite.py` | Inserts/deletes test Tenants, Workspaces, memberships, operations and migration-ledger fixtures; tests privilege failures | Disposable PG16/PG17 test suite |
| `web/tests/txcore-postgres.integration.test.ts` and related TC tests | Create isolated TC identity/fence/operation fixtures | Test process only |

The TC schema's `app.fn_user_change_password` routine updates `app.users.pass_hash/pass_salt`; the migration defines this capability, but the inspected W-3→TC bridge does not call it or copy W-3 credentials.

### 6.3 TC Outbox worker status

The tracked tree contains:
- the `app.transactional_outbox` schema and claim indexes in TC-0103;
- the `TxHandle.outbox` insertion path in `web/lib/server/tx/tm.ts`;
- architecture/design documents for Inbox/Outbox workers;
- W-3 `outbound_delivery_outbox` schema and claim index in application migrations.

This review did **not** identify a production TC Outbox delivery worker implementation or a deployed worker service in the inspected tracked paths. Design documents, test code, and claim indexes are not proof of an operational worker. The W-3 outbound delivery queue is a separate queue and its worker deployment/lease/fencing behavior also requires its own live service inventory. R2 remains blocked.

## 7. Background tasks, schedulers and automation

| Path / mechanism | What it runs or changes | Classification / evidence |
|---|---|---|
| `web/lib/server/workflows/scheduler.ts` | In-process one-minute `setInterval`; loads enabled `trigger='schedule'` workflow rules and executes actions | App scheduler; no direct Tenant/TC lifecycle SQL identified in scheduler itself |
| `web/lib/server/workspaces/index.ts:runTickAcrossWorkspaces` | Iterates active Workspaces and invokes a callback in Workspace context | Workspace fan-out scheduler; callback implementations must be separately classified |
| `infra/txcore/systemd/var3-ofq1-attestor.service` | Defines a systemd service for OFQ1 attestor | Tracked service unit; does not establish deployed timer/enablement or production target |
| `.github/workflows/w3-1-tenant-postgres.yml` | Runs W-3 PostgreSQL acceptance workflow | CI/test automation, not a production lifecycle worker |
| `.github/workflows/w01-migrations.yml`, `w01-pg-matrix.yml`, `w1-database-foundation.yml` | Migration/database matrix validation | CI/test automation |
| `.github/workflows/txcore-security-drift.yml` | TC security drift checks | CI/security validation |
| `.github/workflows/w2-1-1a-provision-matrix.yml`, `w2-1-1b-provision-tool-matrix.yml`, `w2-1-1d-e-tac09.yml` | Provisioning and TAC workflow tests | CI/administrative validation |
| OFQ1 audit/recovery GitHub workflows | Run audit cursor/provider/found-ack recovery/orchestration tasks | Workflow automation; no proof of a recurring production W-3 lifecycle sync |
| `infra/entitlements/relay.py` | Calls TC entitlement projection function | External/event relay path; event source, deployment cadence and operational owner require confirmation |

No `pg_cron` code-search result was found. This is not proof that pg_cron is absent from a live database. No deployment inventory for Kubernetes CronJobs, external schedulers, systemd timers or managed task runners was available.

## 8. Administrative and fixture paths that can mutate W-3 data

| Path | Direct database behavior | Risk / classification |
|---|---|---|
| `web/scripts/grant-platform-operator.mjs` | Connects using `DATABASE_URL`; inserts/upserts `saas_platform_operator_grants` and writes `saas_control_plane_audit` | Privileged W-3 authority-grant writer; explicit confirmation phrase required |
| `web/scripts/issue-commercial-owner-approval.mjs` | Inserts `saas_commercial_owner_approvals` and audit | Privileged commercial approval issuer |
| `web/e2e/lib/audit-fixture.mjs` | Has reset path with `TRUNCATE`; creates Tenant, mapping, membership, platform grant and audit fixtures | Test/audit-only; destructive if pointed at a non-isolated database |
| `web/scripts/audit-phases.mjs` | Creates PostgreSQL snapshot; reset path truncates Tenant/Workspace-related tables; inserts Tenant, mapping, membership, operator grant and audit fixtures | UI audit fixture/runner; destructive target isolation is mandatory |
| `web/scripts/ui-audit-fixture.mjs` | Inserts platform operator grant and audit fixture | UI audit fixture; test-only intent |
| `web/e2e/tenant-http.check.mjs` | Creates an isolated disposable database, inserts Tenant/Workspace/membership/operator fixtures, changes mapping/Tenant/membership/grant state during acceptance, then cleans up | Real-HTTP test harness; source explicitly provisions a unique database before fixture writes |
| `web/scripts/tenant-mapping-analyzer.mjs` | Reads/analyzes Tenant mapping data | Read-only analysis tool in inspected source |
| `web/scripts/reset-admin-password.mjs` | Updates the encrypted auth block rather than W-3/TC SQL tables | Administrative credential writer outside SQL lifecycle |
| `web/app/api/platform/tenants/pending/route.ts` | Reads pending Tenant state | Read-only admin route |
| `web/app/api/platform/tenants/[tenantId]/activate/route.ts` | Calls `activatePendingTenant` | Production-facing lifecycle mutation route |
| `web/app/api/tenants/register/route.ts`, `first-workspace/route.ts`, `workspaces/route.ts` | Calls dedicated W-3 lifecycle primitives | Production-facing lifecycle mutation routes |
| `web/app/api/workspaces/switch/route.ts` | Changes session's active Workspace | Session state only, after durable authorization |

The fixture scripts are included because they are SQL writers with authority over the same tables. They must be constrained to disposable databases and must never be treated as production lifecycle interfaces. The source review is not a verification of their actual CI environment variables or runtime targets.

## 9. Cross-system topology and synchronization findings

### 9.1 Separate connection paths are confirmed

- W-3 application store is configured through `DATABASE_URL`.
- TC runtime pool is configured through `AIWS_TXCORE_DATABASE_URL`.
- TC runtime additionally requires `AIWS_TXCORE_RUNTIME_ENABLED=true`.
- These are distinct pools/roles by design. Separate DSNs do not prove separate physical databases, and matching logical names do not prove a shared physical database.
- The TC runtime pool code verifies role membership, privilege restrictions, RLS and required TC schema objects; it does not prove W-3 and TC DSN physical identity.
- Existing status/design evidence says TC migration/runtime configuration remains separate from normal W-3 startup and requires explicit owner provisioning. No sanitized live database identity evidence was found in the repository.

**Physical W-3/TC topology remains UNVERIFIED.**

### 9.2 No lifecycle mirror path identified

The reviewed W-3 mutation services write the W-3 Tenant/Workspace/membership tables. The reviewed TC command runtime writes operations, receipts, audit and outbox records and reads Tenant/Workspace fences. The tracked SQL/migration scan found no installed-by-default W-3 trigger or application service that atomically mirrors every W-3 lifecycle mutation into TC `app.tenants`, `app.tenant_memberships`, `app.workspace_memberships`, `app.tenant_control` and `app.workspace_control`.

The legacy `createWorkspace` / `addMember` paths make the gap more concrete: they can change Workspace and Workspace-member state without paired Tenant mapping/membership operations. The exact reachable route/call-site set and all non-HTTP writers still require a formal call-graph/AST audit.

## 10. Confirmed sub-findings and R1–R4 disposition

### 10.1 Evidence-closed sub-findings

These statements are now supported by direct source or migration evidence:

- **E-R3-01 — Additional legacy Workspace SQL writers identified:** `createWorkspace`, `addMember`, and `ensureUserWorkspace` exist in the legacy Workspace module; the first two directly write Workspace tables without an atomic Tenant registry update in the same function. **Evidence gap closed; underlying synchronization defect remains OPEN.**
- **E-R3-02 — W-3 bootstrap trigger surface identified:** the application migration contains Tenant registry DDL and multiple commercial/AI immutability/state guards. **Source inventory subtask closed; no W-3→TC lifecycle mirror trigger identified.**
- **E-R2-01 — TC transactional Outbox write path identified:** `tm.ts` inserts Outbox events in the TC command transaction; TC-0103 defines scope trigger and claim index. **Writer/schema evidence subtask closed; delivery-worker and mixed-version compatibility remain OPEN.**
- **E-R1-01 — Credential source mismatch confirmed:** W-3 auth credentials remain in encrypted auth-block storage; TC `app.users.pass_hash/pass_salt` are NOT NULL in TC-0102; bridge contract prohibits credential copying. **Credential-handling fact established; schema/runtime compatibility remains OPEN.**
- **E-R4-01 — Current runtime boundary confirmed:** W-3 authorization is the current app boundary; TC adapter is separately gated and no SaaS route currently invokes it. **Current-state evidence established; canonical future authority decision remains OPEN.**

### 10.2 Top-level status matrix

| Item | Confirmed facts | Remaining proof/decision | Status |
|---|---|---|---|
| R1 — identity bridge / credential compatibility | W-3 auth block is credential authority; TC user schema requires hash+salt; bridge forbids copying; current adapter rejects non-UUID IDs | Owner-approved identity map, bidirectional uniqueness, safe external-identity schema/runtime behavior, credential-free negative tests and actual mapping evidence | **OPEN / BLOCKER** |
| R2 — Outbox compatibility | W-3 outbound queue and TC transactional Outbox are separate schemas; TC command writer and TC-0103 guard/index are identified; no production TC delivery worker was identified | Complete W-3 + TC readers/workers, lease/fencing/retry/dead-letter/replay semantics, old/new mixed-version matrix, rollback proof and deployed worker evidence | **OPEN / BLOCKER** |
| R3 — Tenant/Workspace lifecycle synchronization | Dedicated W-3 lifecycle services identified; legacy Workspace writers also exist; W-3 and TC have separate DSN/pool paths; no lifecycle mirror trigger/service identified | Reachable writer call graph, external/direct SQL/DBA/deployment inventory, approved authority/fencing model, proven physical topology or cross-DB protocol, revocation and race evidence | **OPEN / BLOCKER** |
| R4 — canonical identity/membership authority | Current W-3 routes authorize from W-3 durable registry; TC has separate UUID identity/membership/fence schema; no current route invokes TC commands | Explicit owner-approved source-of-truth matrix, canonical ID/membership mapping, reconciliation and revocation semantics, FK/unique constraints and rollout decision | **OPEN / BLOCKER** |

No top-level R1–R4 status is closed by this report.

## 11. Required evidence to close remaining blockers

1. **CORE / application owners:** produce a repository-wide AST/call-graph inventory of every caller of `createWorkspace`, `addMember`, `ensureUserWorkspace`, all Tenant lifecycle primitives, all route handlers and all generic SQL store access; classify every writer as production, migration, test, fixture or admin-only.
2. **DBA / infrastructure owner:** provide a sanitized live catalog export per environment covering `pg_trigger`, `pg_proc`, `pg_roles`, schema/table privileges, RLS policies, extensions, scheduled jobs and replication/publication/subscription state for both W-3 and TC targets.
3. **Infrastructure owner:** provide independently captured physical database identity evidence through both W-3 and TC application roles, bound to deployment/config revision and reviewed by an independent owner.
4. **Operations owner:** inventory deployed systemd services/timers, Kubernetes CronJobs, hosted scheduled workflows, external schedulers, worker processes and entitlement relays, with target DB identity and service-account privileges.
5. **CORE / TC owner:** provide a deployed TC Outbox worker artifact and operational evidence or explicitly decide that TC Outbox delivery is not yet enabled; separately inventory the W-3 outbound-delivery worker.
6. **Security / identity owner:** approve the external identity credential model and supply the DDL/runtime/test evidence required by R1. Never populate TC password fields with copied, transformed, dummy or shared W-3 password material.
7. **Owner:** approve the canonical W-3/TC identity, Tenant, Workspace and membership authority matrix before any synchronization or route cutover.

Until all relevant evidence is reviewed, keep the affected item `OPEN/BLOCKER`.

## 12. Change and safety record

This report is the only permitted change in this task. It is documentation-only on `Coordination`.

- No source code or application configuration changed.
- No SQL, DDL, migration file, trigger, function, test, fixture, CI workflow or deployment file changed.
- No database was connected to, queried, migrated, seeded, truncated or modified.
- No test or CI run was started.
- `main` was not modified.
- CORE branch was not modified.
- No PR, merge, rebase, cherry-pick, deployment or customer-data admission was performed.

**Final disposition:** evidence inventory expanded; E-R1-01, E-R2-01, E-R3-01, E-R3-02 and E-R4-01 are evidence-closed sub-findings only. R1 OPEN/BLOCKER · R2 OPEN/BLOCKER · R3 OPEN/BLOCKER · R4 OPEN/BLOCKER · physical W-3/TC topology UNVERIFIED · implementation NOT AUTHORIZED.
