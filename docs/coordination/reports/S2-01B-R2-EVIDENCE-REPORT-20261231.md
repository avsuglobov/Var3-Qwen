# S2-01B-R2 — W-3 lifecycle writer / database topology / credential evidence report

**Date:** 2026-12-31  
**Branch:** `Coordination`  
**Baseline:** `5cf512a2925f75e7d261fd7b35ef5c1787ac3475`  
**CORE source snapshot reviewed:** `b7d4803f90edabfe15c3ee6036ab26a3bd1dd24d`  
**Disposition:** DOCUMENTATION ONLY; R1–R4 remain OPEN/BLOCKER where evidence is incomplete.  
**No implementation authorization is granted.**

## 1. Executive conclusion

Repository inspection identifies the principal W-3 lifecycle mutation paths and proves that the application and Transaction Core use separate connection pools and separately configured DSNs. It does **not** prove that their DSNs resolve to the same physical PostgreSQL database in any deployed environment. The production Compose file reviewed defines `DATABASE_URL` but does not define `AIWS_TXCORE_DATABASE_URL`; the TC pool requires the latter. The existing topology assessment explicitly records deployment conformance as deferred and no live infrastructure as inspected.

The current W-3 authentication implementation stores account credentials in the encrypted `.data/secrets.json` auth block, not in the W-3 PostgreSQL control-plane tables. Copying those credentials into TC `app.users.pass_hash/pass_salt` would create a second password verifier and expand the credential exposure surface. The safe design is **not to copy password hashes or salts**. TC must consume a non-password identity record linked through an explicit identity bridge; if the current TC DDL requires non-NULL password fields, that DDL contract must be revised before implementation (nullable credential columns with an explicit external-identity credential mode, or a separately designed credential-free principal table). Do not use fabricated/dummy hashes, shared salts, hash-of-hash conversion, login/email matching, or silent UUID coercion.

Therefore R1 (identity bridge/credential compatibility), R2 (outbox compatibility), R3 (complete lifecycle synchronization/fencing), and R4 (canonical identity/membership authority) are **not closed**. No repository evidence justifies marking any of them complete.

## 2. Evidence basis and limits

Inspected the CORE source snapshot at `b7d4803f90edabfe15c3ee6036ab26a3bd1dd24d`, including:

- `web/lib/server/tenant-registration.ts`
- `web/lib/server/tenant-first-workspace.ts`
- `web/lib/server/tenant-activation.ts`
- `web/lib/server/tenant-control-plane.ts`
- `web/lib/server/tenant-context-store.ts`
- `web/lib/server/auth.ts`
- `web/app/api/auth/users/route.ts`
- `web/app/api/auth/users/[id]/route.ts`
- `web/app/api/tenants/register/route.ts`
- `web/app/api/tenants/first-workspace/route.ts`
- `web/app/api/platform/tenants/[tenantId]/activate/route.ts`
- `web/app/api/workspaces/route.ts`
- `web/app/api/workspaces/switch/route.ts`
- `web/lib/server/workspaces/context.ts`
- `web/lib/server/tx/context.ts`
- `web/lib/server/tx/pool.ts`
- `docker-compose.prod.yml`
- `docs/waves/w-4-saas-product-foundation/W3_TC_IDENTITY_BRIDGE_CONTRACT.md`
- `docs/waves/w-2-tac-transaction-manager/w2-1-secret-provisioning/OFQ1_B01_DATABASE_TOPOLOGY_EVIDENCE_ASSESSMENT.md`
- `docs/waves/w-2-tac-transaction-manager/w2-1-secret-provisioning/OFQ1_DATABASE_TOPOLOGY_EVIDENCE_AND_SECURITY_REVIEW.md`

This is a repository/source review, not a live database, deployment, secret-store, process, or infrastructure inspection. A source tree cannot prove the absence of untracked deployment scripts, manual SQL, direct database clients, external provisioning jobs, or operator actions. Consequently, the inventory below is the complete set of **identified in-repository application lifecycle writers in the reviewed snapshot**, not proof that every operational writer in every environment has been enumerated.

## 3. W-3 lifecycle writer inventory

All identified SQL writers below use the W-3 application store/control-plane PostgreSQL transaction path, except auth/session/password changes, which update the encrypted auth block. No reviewed W-3 lifecycle writer also writes TC `app.*` fence, identity, or membership rows.

| Writer / entry point | W-3 records mutated | Transaction / authorization evidence | TC synchronization evidence |
|---|---|---|---|
| `registerGreenfieldTenant` ← `POST /api/tenants/register` | `saas_tenants` (pending), `saas_tenant_memberships` (initial tenant_admin), `saas_control_plane_audit` | PostgreSQL transaction; actor from verified session; per-user advisory transaction lock; membership/tenant replay check | None; no TC identity, tenant, membership, or fence write |
| `activatePendingTenant` ← `POST /api/platform/tenants/[tenantId]/activate` | `saas_tenants` status/generation; all `saas_tenant_memberships.scope_generation_epoch/version`; audit | PostgreSQL transaction; strict platform-operator guard plus service-level grant row lock; tenant and memberships locked | None; no TC fence generation/status update |
| `createTenantWithAdmin` | `saas_tenants`, `saas_tenant_memberships`, audit | PostgreSQL transaction; service-level platform-operator grant check | None |
| `changeTenantStatus` | `saas_tenants.status/closed_at`, audit | PostgreSQL transaction; service-level platform-operator grant check | None; no corresponding `app.tenant_control` update |
| `registerWorkspaceMapping` | `saas_tenant_workspaces` pending_review, audit | PostgreSQL transaction; service-level platform-operator grant check; prevents existing mapping reuse | None |
| `approveWorkspaceMapping` | `saas_tenant_workspaces.mapping_state/approved_at/approved_by`, audit | PostgreSQL transaction; service-level platform-operator grant check; requires pending mapping | None; no TC workspace mapping/fence update |
| `setTenantMembership` | `saas_tenant_memberships` role/status/version/revoked_at, audit | PostgreSQL transaction; service-level platform-operator grant check; tenant/membership locks and last-admin guard | None; no TC tenant membership synchronization or revocation fence |
| `provisionTenantWorkspace` ← `POST /api/workspaces` | `workspaces`, `workspace_members`, `saas_tenant_workspaces`, optional `saas_onboarding_runs`, audit | PostgreSQL transaction; Tenant Admin authority rechecked under row lock; creates workspace, initial admin, approved mapping atomically | None; no TC `app.workspaces`, `app.workspace_memberships`, or `app.workspace_control` write |
| `provisionFirstTenantWorkspace` ← `POST /api/tenants/first-workspace` | `workspaces`, `workspace_members`, `saas_tenant_workspaces`, audit; then updates session's active Workspace in auth block | PostgreSQL transaction; active Tenant Admin membership/generation checked; route separately verifies session before switching it | None; no TC mirror/fence write |
| `POST /api/workspaces/switch` | Auth-block session `workspaceId` only; no durable Tenant/Workspace lifecycle row | Session required; durable W-3 Tenant resolver checks requested non-default Workspace; writes encrypted auth block and flushes store | No TC mutation; subsequent TC context is resolved afresh by adapter |
| `POST/PATCH/DELETE /api/auth/users` | Encrypted auth-block user list and session state; password update replaces scrypt hash + salt | Platform operator API guard; credentials are not written to W-3 SQL tables | No TC credential/user synchronization |
| Platform operator grant management / other provisioning | Grant table is read by the reviewed services; a complete grant-writer and privileged-operator inventory was not established in this pass | Requires separate route/script/DB-owner inventory | Not established |

### 3.1 Read-only consumers and bridge

- `tenant-context-store.ts` resolves W-3 Tenant membership, approved Workspace mapping, and platform operator grants. These are reads, not lifecycle writers.
- `tx/context.ts` re-resolves W-3 session and durable membership, accepts only UUID-shaped actor/Tenant/Workspace identifiers, and maps those values into TC context. UUID shape is not proof that corresponding TC rows exist.
- `tx/pool.ts` explicitly uses a dedicated `AIWS_TXCORE_DATABASE_URL` pool and says the W-3 legacy store and TC runtime use separate pools/roles. It fails closed unless `AIWS_TXCORE_RUNTIME_ENABLED=true` and verifies TC runtime schema/RLS prerequisites.
- The identity bridge contract explicitly says no password hash, salt, TOTP secret, recovery code, or session token is copied, and that credential migration requires a separately approved process or controlled reset/enrollment.

### 3.2 Inventory gaps that prevent a completeness claim

The following sources of mutation were not proven absent or fully inventoried:

1. Direct SQL and manual operator writes to `saas_tenants`, `saas_tenant_workspaces`, `saas_tenant_memberships`, `workspace_members`, `workspaces`, and `saas_platform_operator_grants`.
2. Bootstrap/import/restore/maintenance scripts, one-off jobs, seeders, external admin tools, and deployment automation that may write these records.
3. All routes and legacy code paths that mutate Workspace membership or delete/rename/suspend Workspaces outside the explicitly inspected lifecycle services.
4. Database triggers, SECURITY DEFINER routines, grants, replication/subscription jobs, and event consumers that could mutate or project lifecycle state.
5. The authoritative operational owner and change-control process for each writer class.

To close R3, provide a reproducible repository-wide SQL/write-site scan plus deployment/operator inventory, then owner attestations for direct DB and external writers. Any unclassified writer is a blocker; do not infer completeness from the inspected TypeScript services.

## 4. Physical W-3 / TC database topology

### 4.1 What repository evidence proves

- W-3 obtains its store through the application storage driver configured by `DATABASE_URL`.
- TC creates a distinct pool from `AIWS_TXCORE_DATABASE_URL`; separate pools and roles are intentional.
- The two DSNs can point to the same physical database, but the code does not enforce that they do.
- The reviewed `docker-compose.prod.yml` defines `DATABASE_URL` for the application and contains no `AIWS_TXCORE_DATABASE_URL` mapping. This file therefore does not demonstrate a deployed shared-database W-3/TC topology.
- `OFQ1_B01_DATABASE_TOPOLOGY_EVIDENCE_ASSESSMENT.md` states that infrastructure had not been provisioned at the time of its assessment, defines only logical target design, and defers deployment-conformance verification. It explicitly says no live DB or infrastructure endpoint was queried.
- Existing synthetic PG16/PG17 tests that arrange W-3 and TC schema on one disposable database prove test behavior only, not production/deployment DSN identity.

### 4.2 Finding

<**BLOCKER**> Physical topology is **UNVERIFIED**. Do not state that W-3 and TC share one database, one cluster, or one server. Do not use matching database names, schema names, pool labels, or DSN strings as proof.

### 4.3 Required topology evidence

Before any schema migration or route cutover, the infrastructure/database owner must provide a sanitized, revision-bound evidence package for each target environment showing:

- W-3 `DATABASE_URL` and TC `AIWS_TXCORE_DATABASE_URL` resolve to the same PostgreSQL database identity if same-database atomicity is the selected design; use opaque identifiers, never publish DSNs or credentials.
- Independently collected server/database identity evidence (for example, controlled `current_database()`, server system identifier, and deployment-managed opaque target ID) captured through both application roles at a bounded time.
- Both roles connect to the expected target; role grants, database/schema ownership, RLS/BYPASSRLS, migration principal, and runtime principal are reviewed.
- Evidence binds to deployment/config revision, environment, collection time, and independent reviewer.
- If the DSNs resolve to different databases, the same-transaction W-3→TC fence/identity guarantee is invalid. Stop and require a separately designed, durable cross-database synchronization protocol with explicit consistency, lag, revocation, replay, and outage semantics. Do not proceed on the assumption of atomic cross-database writes.

No such runtime evidence was present in the reviewed repository snapshot.

## 5. Safe resolution for `app.users.pass_hash/pass_salt`

### 5.1 Current credential facts

- W-3 `auth.ts` stores users in the encrypted auth block (`.data/secrets.json`), using scrypt with an individual random salt. Login verifies those credentials through the legacy auth path.
- User creation and password changes update that auth block; the reviewed auth user routes do not insert password hashes into W-3 SQL tables.
- TC `app.users` currently models `pass_hash` and `pass_salt` as required fields in the schema proposal/current migration contract, while TC command authorization itself is based on actor identity, memberships, TAC context, and RLS.
- The W-3→TC bridge contract explicitly prohibits copying password hashes/salts and other authentication secrets.

### 5.2 Decision for the S2-01B design

**Do not migrate or duplicate W-3 password credentials into TC.** W-3 remains the sole password-authentication authority for this integration. TC is an authorization/transaction identity domain, not a second password-authentication system.

Before implementation, revise the TC user schema contract using one of these owner-approved patterns:

**Preferred:** represent a TC user as an externally authenticated principal:
- `app.users.id` remains the canonical TC UUID identity.
- Add an explicit credential mode such as `credential_source = 'external_w3'` (or equivalent reviewed enum).
- Make `pass_hash` and `pass_salt` nullable only for that explicit external mode, with a CHECK constraint requiring both NULL for `external_w3` and requiring both non-NULL for any locally authenticated mode.
- TC runtime must not authenticate passwords or read credential columns for `external_w3` identities; W-3 session authentication remains mandatory before TC context creation.
- Provision the identity bridge row only after explicit, owner-approved identity mapping; no login/email/name matching and no arbitrary UUID casting.
- Keep the TC login surface disabled for external identities; reject any attempt to use the TC password path for them.

**Alternative if TC requires local authentication:** keep a separate, independently approved credential-enrollment flow and store only credentials newly established through that flow. Do not copy, transform, or reuse W-3 hashes/salts. This alternative changes the authentication architecture and is outside this scope.

A dummy hash/salt is not an acceptable workaround: it creates ambiguous credential semantics and can accidentally become a usable verifier. A hash-of-hash is also not a valid migration because it changes password verification semantics and couples both stores.

### 5.3 Required proof before closing R1

- Reviewed DDL proves the nullable/external-identity invariant and rejects invalid hash/salt combinations.
- Runtime code proves that external identities cannot authenticate through TC password login and that W-3 session authentication is mandatory.
- Identity bridge has unique constraints in both directions and an auditable approved mapping source.
- Negative tests cover duplicate mapping, unknown identity, non-UUID legacy ID, missing TC user, revoked W-3 user/session, and attempted TC-local login for external identity.
- No credential values, salts, hashes, session tokens, TOTP secrets, or recovery codes appear in migration inputs, logs, artifacts, or reports.

These are requirements, not completed implementation evidence.

## 6. R1–R4 disposition

| Item | Required evidence | Current evidence | Status |
|---|---|---|---|
| R1 — User identity bridge and credential handling | Canonical identity mapping, bidirectional uniqueness, safe external-credential model, runtime enforcement, owner-approved mapping and negative tests | Adapter rejects non-UUID values and re-resolves W-3 membership; bridge contract prohibits credential copying; current TC credential columns remain a schema compatibility blocker | **OPEN / BLOCKER** |
| R2 — Outbox compatibility | Exact old/new schema and status compatibility, all readers/writers/workers inventoried, mixed-version deployment proof, rollback proof | Existing report documents legacy insert shape and status semantics; no actual mixed-version runtime evidence or worker compatibility proof in this evidence pass | **OPEN / BLOCKER** |
| R3 — Tenant/Workspace lifecycle synchronization | Complete writer inventory including external/direct SQL, proven shared physical DB or approved cross-DB protocol, atomic fence updates, revocation/rollback evidence | Principal in-repository writers identified; none writes TC fence/membership mirrors; direct/external writer inventory incomplete; physical topology unverified | **OPEN / BLOCKER** |
| R4 — Canonical identity/membership authority | Owner-approved source-of-truth matrix, constraints, complete mapping, reconciliation and revocation semantics | W-3 durable membership drives current request authorization; TC RLS separately requires TC rows; no complete live mapping or approved synchronization proof | **OPEN / BLOCKER** |

No R1–R4 item is closed by this report. Existing architecture recommendations are not empirical evidence.

## 7. Required next evidence package

1. CORE supplies a repository-wide write-site inventory with exact paths/functions and explicit coverage of scripts, SQL, migrations, triggers, jobs, admin tooling, and direct database access.
2. Infrastructure owner supplies the W-3/TC physical database identity evidence described in §4.3 for each environment.
3. Database/security owner approves the external-identity DDL contract in §5.2 and supplies a credential-flow threat review.
4. CORE supplies a complete outbox writer/reader/worker inventory and mixed-version compatibility evidence for R2.
5. Owner approves a canonical authority and revocation matrix for W-3 vs TC identity, Tenant, Workspace, and memberships.
6. Only after these items are independently reviewed may R1–R4 be reconsidered. Implementation remains separately gated.

## 8. Scope and change record

This report is documentation-only on `Coordination`. The only permitted repository change for this task is this report file. No source code, DDL, migrations, tests, CI/workflows, runtime flags, deployment configuration, database, issue, CORE branch, or other branch is changed. No live database or deployment was accessed. No tests or CI were run.

**Final status:** R1 OPEN/BLOCKER · R2 OPEN/BLOCKER · R3 OPEN/BLOCKER · R4 OPEN/BLOCKER · physical W-3/TC topology UNVERIFIED · credential transfer PROHIBITED · implementation NOT AUTHORIZED.
