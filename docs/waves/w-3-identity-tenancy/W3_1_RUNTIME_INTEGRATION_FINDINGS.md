# W-3.1 Runtime Integration Findings

**Status:** merged implementation analysis; not an operational migration or acceptance record.  
**Branch:** `saas/w3-1-tenant-control-plane`  
**Scope:** W-3.1 tenant lifecycle, tenant/workspace context, memberships and roles, control-plane/runtime boundary, administrative audit, and isolation tests.

## 1. Verified current runtime shape

The current web runtime is not integrated with the Transactional Core `app.*` identity/tenancy schema.

- `web/lib/server/auth.ts` stores users and sessions in the auth block in `.data/secrets.json`. A session carries a legacy text `workspaceId`.
- `guardApi()` is synchronous. It calls `sessionContextOf()`, reads `membershipRoleCached()`, applies role checks, then calls `enterWorkspaceContext()` before the route's first await.
- `apiContextOf()` is also synchronous and uses the same synchronous membership cache.
- `web/lib/server/workspaces/index.ts` owns the legacy `workspaces` and `workspace_members` records. PostgreSQL uses text workspace IDs; file/SQLite installations use the existing storage-driver key/value model.
- `memberRole()` can read a membership asynchronously, but `guardApi()` does not call it. The process-local `memberCache` is currently a plain map without expiry or a durable revocation check.
- `web/lib/server/workspaces/context.ts` provides the AsyncLocalStorage workspace context and the legacy `default` compatibility workspace.
- `web/lib/server/storage/pg-migrations.ts` creates the existing web-runtime `public.workspaces` and `public.workspace_members` schema. It does not create or integrate the target `app.*` identity/tenancy model.

The repository's `infra/txcore/migrations/TC-0102-schema-A-identity-tenancy.sql` is a reference/design artifact, not proof that the target schema is deployed for the web runtime. W-3.1 must not point production runtime code at `app.*` on that assumption.

## 2. Required authorization boundary

The following properties are mandatory for a safe W-3.1 runtime cutover:

1. Authentication identifies a global user; it does not, by itself, authorize access to a Tenant or Workspace.
2. Every protected request must resolve the active Workspace and its owning Tenant from a durable server-side source.
3. Tenant status, Workspace status, Tenant membership status, and Workspace membership must be checked server-side. A missing, suspended, ambiguous, or unavailable authorization record must fail closed.
4. Effective permissions are composed from the active Tenant membership and Workspace membership. A global legacy account role must not silently grant access to an arbitrary Tenant.
5. Revocation must be observed by the next protected request according to OAD-02's hygiene-sweep contract. Any positive cache must be bounded to at most five seconds and keyed by the membership version/update marker; revoked or negative authorization must not be cached.
6. Tenant lifecycle and membership mutations must be audited with actor, target Tenant/Workspace, action, timestamp, and outcome.
7. Operator permissions remain a separate control-plane authority. Tenant Admin is not a platform/operator role.

## 3. Compatibility constraints

- Keep legacy text IDs such as `ws-*` intact during the compatibility phase. Do not replace them with UUIDs in-place.
- Keep the existing session storage format until an explicit, tested session migration is implemented.
- Keep the synchronous `guardApi()` contract until every caller has been inventoried and migrated. Adding an asynchronous database lookup inside it would break the contract of existing route handlers.
- Do not use the current process-local membership cache as the source of truth.
- Do not wire the web runtime to `app.*` until the operational migration and runtime adapter are actually implemented and verified.
- Do not infer Tenant ownership from Owner identity, shared payer, email domain, SSO, or workspace names. The approved OAD-01 workspace-to-Tenant mapping is the only migration input.

## 4. Implementation sequence inside the W-3.1 delivery

The eventual W-3.1 implementation must be delivered as one coherent change set, with the following dependencies respected internally:

1. Establish the operational runtime persistence boundary and schema/versioning strategy for Tenant, Workspace ownership, control status, Tenant memberships, Workspace memberships, and administrative audit.
2. Implement a server-side authorization resolver that returns a complete `{ userId, tenantId, workspaceId, tenantRole, workspaceRole }` context, and rejects incomplete or inactive state.
3. Migrate protected route entry points to the async authorization boundary as one inventory-driven change. Preserve the existing ALS context before route business logic starts.
4. Implement Tenant create/activate/suspend/close and Workspace assignment operations with transactional audit records and operator/client authority separation.
5. Implement membership grant/change/revoke operations and session hygiene/revocation behavior.
6. Add negative cross-Tenant and cross-Workspace tests for APIs, data reads/writes, context switching, stale sessions, suspended memberships, and control-plane privilege boundaries.

This is an implementation dependency order, not a proposal to split W-3.1 into separate PRs.

## 5. Migration and mapping gates

The W-3.1 code must not invent or automatically approve legacy workspace-to-Tenant ownership.

- OAD-01 OQ-01-2 (the business-data threshold for `default-workspace`) and OQ-01-4 (the actual workspace-to-Tenant mapping) remain owner decisions.
- The mapping analyzer added in this branch is read-only. Its proposals are not approved mappings and must not drive a database migration.
- TC-0201 backfill requires the approved OAD-01 mapping and the documented preconditions. No staging/production migration, credentials, target enrollment, or deployment is part of this work.
- The W-3.1 implementation may prepare schemas, adapters, deterministic fixtures, and migration tooling, but it must keep cutover disabled until the owner-approved mapping and migration gates are satisfied.

## 6. Current blockers versus implementation work

**Can proceed without customer mapping:** runtime call-site inventory, async authorization design, schema/adapters in non-production code, Tenant lifecycle APIs behind disabled/unconfigured state, audit model, isolation test fixtures, and compatibility tests.

**Must remain disabled pending owner-approved inputs:** assigning existing customer Workspaces to real Tenants, production backfill/cutover, and any behavior that assumes unresolved OAD-01 mapping decisions.

## 7. Acceptance evidence required before W-3.1 is called complete

- Complete caller inventory for `guardApi()`, `guardSystemApi()`, `apiContextOf()`, and `sessionContextOf()`; every protected route is on the durable authorization path.
- Tests demonstrate that absent/inactive Tenant, Workspace, or membership denies access; cross-Tenant IDs cannot read or mutate data; revocation is effective within the documented bound; and operator privileges do not leak to Tenant Admin.
- Administrative lifecycle and membership changes produce durable audit records in the same transaction as the mutation.
- Legacy session and `ws-*` compatibility tests pass.
- Database migration tests run against supported PostgreSQL versions and all applicable project CI checks pass.
- No production/staging data migration or cutover is implied by code-level test success.

## 8. Additional repository search findings

The current code search also found:

- No runtime implementation of Tenant lifecycle operations (create/activate/suspend/close) in the searched web runtime code.
- No `removeMember()`, `memberCache.delete()`, or `memberCache.clear()` implementation. The existing `addMember()` is an upsert; there is no corresponding supported membership-revocation API in the workspace registry.
- `apiContextOf()` has three non-definition call sites: `web/app/api/events/route.ts`, `web/app/api/conversations/[id]/notes/route.ts`, and `web/lib/server/audit-log.ts`.
- `guardSystemApi()` has two route call sites: `web/app/api/backups/route.ts` and `web/app/api/backups/download/route.ts`.
- `sessionContextOf()` is called directly by auth/session/profile/workspace/API-key routes in addition to the guard functions. These call sites need separate treatment; converting only `guardApi()` would leave alternate request paths outside the new membership resolver.
- The web runtime migration currently has no `updated_at` column on `public.workspace_members`; the target OAD-02 cache-key rule therefore cannot be implemented by simply reusing the present schema unchanged.

The code-search result for `guardApi()` returned 100 matching paths, so that search result is not treated as a complete caller inventory. The implementation must enumerate the full source tree and verify every route entry point before replacing the synchronous guard contract.


### 8.1 Async route migration sizing (2026-12-21)

A focused repository search for `guardApi(req` returned 99 matches, of which 96 are distinct files under `web/app/api/`. This is a search-result count, not a proof of exhaustive coverage. All 96 route files returned by the focused search were fetched and inspected in three batches (the initial 72-file sample plus the remaining 24 files on 2026-12-22). Every exported HTTP handler observed in those files is declared `async`, so an awaited guard is mechanically plausible across the identified `guardApi(req)` route set. This establishes the handler-shape inventory for those 96 files; it does not yet prove exhaustive coverage of every route entry point, wrapper/helper, public API-key/webhook path, or direct session/context use.

The 96-route footprint makes a partial migration unsafe: leaving even one protected route on the synchronous cache path would preserve a second authorization authority. The implementation therefore must not introduce a new async guard and migrate only a handful of routes while presenting the result as a unified authorization boundary. The route migration, system-guard migration, and direct session-context handling must be validated together.

No application runtime code was changed by this inventory update. It records sizing and compatibility evidence only; it is not an implementation-complete claim.


### 8.2 Persistence and audit transaction boundary (2026-12-22)

A further source review confirms that the current PostgreSQL adapter does not yet expose a transaction-scoped repository API to runtime callers:

- `PostgresDriverExtra` originally exposed only `query()`, `ensureWorkspace()`, readiness and write-queue helpers; `query()` delegates to `pool.query()` and cannot pin a sequence of statements to one connection.
- W-3.1 now adds an explicit `transaction(work)` adapter method in `web/lib/server/storage/postgres.ts`. It waits for initialization and the write-behind queue, checks for failed queued writes, then runs the callback on one checked-out `PoolClient` under `BEGIN`/`COMMIT`, with `ROLLBACK` on failure. A live-PostgreSQL test was added for commit and rollback behavior in `web/tests/postgres-tenancy.test.ts`; the user reported that the tests passed; the current branch HEAD also has successful GitHub Actions runs for the pull-request event (including the main CI workflow and PG16/PG17 migration workflow). This is code-level evidence only, not production migration or cutover evidence.
- The current tenant-independent administrative audit module writes JSON files under `.data/audit/<workspace>.json`, with bounded retention and atomic file replacement. It is not a transactional database audit sink and is scoped to the current Workspace, not a durable platform/Tenant control-plane journal.
- Existing `workspace_members` has no `updated_at`/version marker and no supported revoke API. The cache is a process-local unbounded `Map`; `guardApi()` falls back to the global account role when no cached membership is found.
- The current `ensureWorkspaceRow()` helper can create missing Workspace rows as a storage convenience. It must not be reused as proof of Tenant ownership or membership; W-3.1 ownership assignment must be explicit and separate from storage bootstrap.

Implementation consequence: the transaction-scoped adapter primitive now exists, but Tenant lifecycle/membership mutation plus administrative audit cannot honestly be described as atomic until the new repository and audit writer actually use that same transaction. The new authorization resolver must query durable active state and must not inherit the legacy global-role fallback. The existing JSON audit file and current member cache are compatibility facilities only, not the W-3.1 source of truth.


### 8.3 Transaction adapter verification (2026-12-22)

The PostgreSQL transaction adapter and its commit/rollback test are present on the current W-3.1 branch. The project owner reported that tests passed. GitHub Actions for the PR head `46a521b45d3092c047f076bb9409151b5ba16812` reported successful completed runs for the main CI workflow and the W-0.1 PG16/PG17 migration workflow, alongside the other workflows returned for the pull-request event. This supports the current code-level test state; it does not establish a deployed Tenant schema, a production data migration, or a Tenant authorization cutover.


### 8.3 Additive Tenant control-plane persistence schema (2026-12-22)

The PostgreSQL runtime migration now creates an additive `saas_*` control-plane schema:

- `saas_tenants` stores Tenant identity and lifecycle status (`pending`, `active`, `suspended`, `closed`).
- `saas_tenant_workspaces` maps the existing TEXT Workspace ID to a UUID Tenant and requires an explicit `approved` mapping state with approver and timestamp; pending review is representable but is not authorization.
- `saas_tenant_memberships` stores Tenant role/status, a durable version counter, and revocation timestamp.
- `saas_platform_operator_grants` is a separate, intentionally unseeded operator authority table.
- `saas_control_plane_audit` stores actor, Tenant/Workspace target, action, outcome, metadata, and timestamp.

The migration does not assign any existing Workspace to a Tenant and does not seed operator grants. The PostgreSQL integration suite now checks that all five tables exist and that the Workspace mapping table remains empty after migration. This is persistence groundwork only: no repository, resolver, lifecycle/membership API, route cutover, or transactional audit writer is implemented yet. Existing installations remain on the legacy authorization path until the unified server-side resolver and complete route migration are delivered.


### 8.4 Non-cookie request authorization paths (2026-12-22)

The route search exposed additional authorization paths that must be migrated together with the cookie-session guard:

- `guardV1()` in `web/lib/server/api-keys.ts` authenticates API keys from the global auth block, chooses `entry.workspaceId` or the owner's first Workspace, and currently resolves role with `membershipRoleCached(...) ?? user.role`. It then sets Workspace ALS directly. This is a separate protected API authority and currently has the same cache-miss/global-role fallback problem.
- The three `/api/v1/*` handlers are wrapped by `withV1()`; their async wrapper must resolve Tenant/Workspace membership through the same durable authorization service, with the API-key grant remaining a distinct credential type rather than a bypass.
- Public webhook/payment/widget/rating routes use `publicRouteWorkspace()` and `runWithWorkspace()` to select a Workspace from a stored route-token mapping. These routes do not use `guardApi()`; they require explicit resource-token validation plus a server-side check that the mapped Workspace and owning Tenant are active. A missing or stale mapping must not fall through to the shared `default` data context for a customer-owned resource.
- `enterWorkspaceContext()` also appears in `api-keys.ts` in addition to the cookie-session guard. Any direct context setter must only be called after the common authorization resolver has validated the full Tenant/Workspace state.

Therefore, the 96-file `guardApi(req)` handler inventory is not the complete W-3.1 authorization surface. Cookie sessions, system backups, API keys, and resource-scoped public tokens must converge on one durable Tenant/Workspace authorization contract, while preserving their different authentication mechanisms.


### 8.5 Resolver, runtime adapter, and transactional service progress (2026-12-22)

This section supersedes earlier statements in sections 8.2–8.4 that no resolver or lifecycle/membership service exists. Those statements describe the earlier inspection point and are now historical.

The branch now contains:

- `web/lib/server/tenant-context.ts`: a durable PostgreSQL query resolver requiring an approved Workspace mapping, active Tenant, active Tenant membership, and Workspace membership for ordinary members. Tenant Admin is scoped to explicitly mapped Workspaces in that Tenant. It does not use a positive cache and rejects database errors.
- `web/lib/server/tenant-context-store.ts`: a runtime-store adapter that requires the PostgreSQL driver and fails closed if the transaction/query capability is unavailable. It does not fall back to the legacy cache or global account role.
- `web/lib/server/tenant-control-plane.ts`: transactional service primitives for Tenant creation with an initial Tenant Admin, Tenant lifecycle status changes, pending Workspace mapping, explicit mapping approval, and Tenant membership status/role changes including revocation. Each successful mutation writes its control-plane audit record through the same transaction callback. The shared `default` compatibility Workspace is explicitly rejected as a customer mapping.
- `web/tests/tenant-control-plane.test.ts`: service-level tests for transaction use, audit statements, pending mapping, explicit approval reference, membership versioning, and default Workspace rejection.

Important limits remain:

1. The resolver and adapter are not yet wired into `guardApi()`, `guardSystemApi()`, `guardV1()`, direct `sessionContextOf()` routes, or public resource-token routes. The legacy authorization paths still exist. The resolver/service additions therefore do not yet establish runtime Tenant isolation.
2. The lifecycle service functions intentionally do not authenticate or authorize their actor. Every future HTTP entry point must enforce the appropriate Tenant Admin or separately granted platform-operator authority before invoking them. They must not be exposed as unguarded routes.
3. Mapping approval records a supplied approval reference as audit metadata; it does not independently verify the referenced owner-approved OAD-01 artifact. Approval must remain inaccessible until the owner mapping process and actor-authority checks are implemented.
4. The service tests use a transaction mock and establish call grouping/audit statements, not real PostgreSQL transactional behavior. The separate PostgreSQL driver test covers transaction commit/rollback mechanics; end-to-end service rollback behavior still needs a live database test.
5. The current head `c358ef0fa4a54cc9bfa36eb37737262d18f2f7a9` has new CI and PG16/PG17 workflow runs queued at the time of this update. Do not claim those new changes passed until those exact-head runs complete successfully.

This remains non-production implementation work. No existing Workspace mapping is auto-approved; OAD-01 OQ-01-2/OQ-01-4, customer cutover, production deployment, and critical OFQ-1 execution remain outside the authorization granted for this work.


### 8.6 Membership invariants and latest code head (2026-12-22)

The Tenant membership service now serializes membership changes by locking the Tenant row before inspecting or mutating a membership. It prevents demotion, suspension, or revocation of the last active Tenant Admin. Workspace mapping registration now rejects any pre-existing mapping instead of silently treating an existing approved mapping as a new pending mapping. These safeguards are covered by added unit cases, but those new tests have not yet been confirmed by a completed workflow on the latest code head.

Latest code/test head: `504cb36088f9fac1ab655df37d1f568221374f90`. GitHub Actions did not return workflow runs for that exact SHA at the time of this note. The owner reported that the preceding test set passed; that report is not evidence that the newly added service and invariant tests have passed. Do not mark the latest head green until its applicable checks are observed.

The current implementation still has not migrated the runtime route guards or API-key/public-token authorization paths. The current synchronous `guardApi()` remains in place. This PR is not ready for review/merge and is not an operational Tenant-isolation cutover.



### 8.7 Latest PR-head workflow verification (2026-12-22)

The current pull-request head is `7e8a0f388a8a55aaa9ba89d13922d1fa427c313a`. GitHub Actions returned ten completed pull-request workflow runs for this exact head SHA; all ten have conclusion `success`. The verified set includes:

- Main CI.
- W-0.1 migration matrix for PostgreSQL 16/17.
- W-2.1.1a and W-2.1.1b provisioning matrices.
- W-2.1.1d/e TAC-09 static acceptance.
- The returned OFQ-1 contract workflows.

This corrects the earlier statement in section 8.6 that no workflow runs had been returned for the latest code head. The current PR head is a documentation commit after the latest application-code commit `504cb36088f9fac1ab655df37d1f568221374f90`; the successful PR-head workflows therefore validate the complete PR snapshot containing that code, not a separately identified source-only SHA. The owner also reports that the tests passed.

**What this evidence establishes:** applicable workflows returned for the current PR head completed successfully.

**What it does not establish:** runtime Tenant isolation is not yet active because the resolver has not been wired into the full authorization surface; no owner-approved legacy Workspace-to-Tenant mapping has been applied; no production/staging migration or cutover has occurred; and service-level mocked transaction tests are not a substitute for live end-to-end rollback testing of Tenant mutation plus audit.

The PR remains Draft. Do not treat successful CI as completion or permission to merge. The next implementation block must close the remaining runtime authorization paths and their negative isolation tests as one coherent change set, with operator authority kept separate from Tenant Admin authority.



### 8.8 Control-plane service authority hardening (2026-12-22)

A service-boundary review found that the exported Tenant mutation primitives accepted `actorUserId` as caller-supplied audit metadata but did not independently verify that the actor held any control-plane authority. There are no production HTTP routes invoking these primitives yet, but relying only on a future route guard would leave the service layer vulnerable to accidental unguarded reuse.

The five mutation operations now call a shared `requirePlatformOperator()` check inside their existing PostgreSQL transaction:

- Tenant creation with initial admin;
- Tenant lifecycle status changes;
- Workspace mapping registration;
- Workspace mapping approval;
- Tenant membership grant/change/suspension/revocation.

The check requires an active row in `saas_platform_operator_grants` and takes a `FOR SHARE` row lock in the same transaction. A missing/revoked grant rejects the operation before mutation; the lock serializes the authorization check against a concurrent grant update/revocation until the mutation transaction completes. This is defense in depth: future HTTP entry points must still authenticate the request and apply their route-level policy.

**Deliberately restrictive interim policy:** all five service mutations currently require a platform-operator grant. Tenant Admin delegated membership-management authority is not yet exposed; it must not be inferred from a caller-supplied role or actor ID. A later change may add Tenant Admin authority only with an explicit target-Tenant scope check and independent negative tests.

Tests were updated to cover denied ungranted actors and the operator-grant query within each mutation transaction. These tests are present on the latest branch head, but their CI result must be observed before treating the hardening as validated.

This change does not approve any Workspace mapping, seed operator grants, enable customer enrollment, or authorize staging/production migration or cutover.



### 8.9 API-key control-plane isolation hardening (2026-12-22)

Review of the global compatibility credential store found that Tenant Admin API-key management was guarded by the active Tenant context, but the handlers did not scope the credential records themselves:

- `GET /api/api-keys` returned metadata for every API key in the global `secrets.json` block, including keys bound to other Workspaces/Tenants.
- `PATCH /api/api-keys/[id]` and `DELETE /api/api-keys/[id]` looked up keys globally by ID, allowing an administrator in one Workspace to disable or delete a credential belonging to another Workspace.
- `POST /api/api-keys` accepted an arbitrary `userId`, allowing a Tenant Admin to mint a credential that impersonated another user identity.

The handlers now enforce the active session Workspace as the resource boundary:

- Listing returns only keys whose explicit `workspaceId` equals the active Workspace; unbound/legacy keys are not exposed through Tenant-scoped management.
- Enable/disable and delete require both key ID and active Workspace to match. A cross-Workspace key is returned as not found to avoid resource enumeration.
- Key creation is self-owned only. Supplying another `userId` is rejected; delegated issuance is deferred until a separate consent/grant model exists.

Route tests cover listing, cross-Workspace mutation denial, and self-owned creation. This is a compatibility-store hardening, not a credential migration: legacy unbound keys remain inaccessible to Tenant-scoped management until explicitly reviewed and bound through an approved process.

No UI/design files were changed. No production or staging credentials were accessed or modified.


### 8.10 Independent runtime audit reconciliation — AUDIT-005/AUDIT-006 (2026-12-22)

The independent runtime audit PR #125 tested main at 16d9470c, using the file driver. It did not execute PostgreSQL runtime isolation or the W-3.1 saas/* branch. Its results are evidence about the tested main snapshot, not an acceptance result for this branch.

- **AUDIT-005 (default namespace):** W-3.1's current guardApi() rejects an authenticated session with no explicit valid workspaceId (403) before entering any storage context. It then requires the durable Tenant resolver; missing membership, missing/unapproved mapping, or inactive Tenant is denied. A regression test now covers a logged-in session with no Workspace and asserts denial instead of default access.
- **AUDIT-006 (cold membership cache):** W-3.1's protected guard already uses the durable PostgreSQL resolver rather than the legacy membership cache. A remaining secondary-role read was found: sessionRole() and apiContextOf() could still fall back to the global account role after a protected route had been authorized. They now read the effective role only from the current request's ALS context, which guardApi() populates after durable authorization. No cache miss can promote a Workspace viewer to the global account role. A test sets the global account role to admin while the durable resolver returns viewer and verifies the effective ALS role remains viewer.
- **AUDIT-001 (user credential material):** GET/POST /api/auth/users now serialize an explicit public DTO containing only id, login, role, and createdAt. Tests assert that password hashes, salts, and backup-code hashes are absent from both list and create responses.

These are source changes and targeted tests on the W-3.1 branch; their CI status is pending until workflows for the resulting exact branch HEAD complete. The audit's original AUDIT-005/006 results remain historically valid for its tested main SHA and must not be relabelled as defects reproduced on the W-3.1 HEAD.

### 8.11 Public resource-token isolation — fail-closed mapping (2026-12-22)

The public-resource path was part of the W-3.1 authorization surface and previously had an unsafe fallback: missing token-to-Workspace mapping caused webhook, widget, rating, and payment handlers to execute in the shared default context.

The resolver and its callers have now been tightened:

- publicRouteWorkspace() is PostgreSQL-only and returns a Workspace only when the token mapping exists, the Workspace ID is valid and non-default, saas_tenant_workspaces.mapping_state = approved, and the owning saas_tenants.status = active.
- File/SQLite mode, absent/stale/malformed mapping, pending review, default mapping, or inactive Tenant returns no Workspace. Database errors propagate; they are not converted into a default fallback.
- Public webhook, widget, widget-rating, CSAT-rating, payment-start, payment-claim, payment-page, and widget-page call sites now reject a missing resolver result before reading or mutating Workspace data. Successful requests execute only inside the resolved Workspace context.
- Resource-token handlers still perform their own token/secret validation. Tenant membership is not required for an external visitor; the approved mapping and active Tenant establish the data boundary, while the resource token remains the external credential.
- Existing default public resources are intentionally not grandfathered into customer data access. They remain unavailable until an owner-approved mapping exists; no mapping has been approved or migrated by this change.

This is a fail-closed code change, not proof of PostgreSQL runtime behavior. Required follow-up evidence: unit/integration tests for missing, default, pending, approved-active, suspended, malformed and database-unavailable cases, plus PG16/PG17 runtime execution against a non-production disposable database. No staging/production action is authorized.


### 8.12 Workspace switching and Tenant Admin scope (2026-12-22)

The Workspace switch endpoint previously checked the legacy workspace_members table before invoking the durable Tenant resolver. That ordering contradicted the resolver's explicit rule that a Tenant Admin may enter every approved Workspace mapped to that Tenant without a per-Workspace membership row. The switch endpoint now treats the durable resolver as authoritative: Tenant Admin scope comes from active Tenant membership plus approved mapping; ordinary members still require Workspace membership inside the resolver. The legacy membership lookup is no longer a precondition for switching.

A regression test covers a Tenant Admin switching to an approved Workspace when the legacy workspace_members row is absent. This test uses the deterministic test resolver and is not live PostgreSQL evidence.

Remaining integration detail: GET /api/workspaces still lists the legacy workspace_members view. A Tenant Admin's full mapped-Workspace discovery view, and safe Tenant-scoped creation/registration of new Workspaces, must be aligned with the durable resolver before W-3.1 acceptance. New Workspace creation must not silently create an unowned Workspace or auto-approve a legacy mapping.

## Post-merge status — 2026-12-23

The implementation analyzed in this document was merged to `main` by PR #123, merge commit `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`. The branch name above identifies the historical source branch, not an active development branch.

This document remains an implementation-analysis and evidence-gap record, not an operational migration or production acceptance record. W-3.1 CI evidence on final PR HEAD includes 1,306 tests and 11/11 PostgreSQL checks on each of PG16 and PG17. Owner-approved legacy Workspace→Tenant mapping, real-data migration/cutover and production/staging acceptance remain separate gates. Workspace creation was left fail-closed (HTTP 409) pending atomic Tenant-scoped provisioning in W-4.
