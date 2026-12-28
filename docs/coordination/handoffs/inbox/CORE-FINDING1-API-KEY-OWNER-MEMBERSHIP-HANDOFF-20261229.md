# CORE --- FINDING-1: API-key owner membership security

**Repository:** `avsuglobov/Var3-Qwen`\
**Date:** 2026-12-29\
**Prompt:**
`docs/coordination/agent-prompts/CORE-FINDING1-API-KEY-OWNER-MEMBERSHIP-SECURITY-120-STAGES-20261229.md`\
**Prompt blob:** `dca567d6fcf77e3646a1f628d09834d83d891b36`\
**Target:** `main@3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`\
**Coordination HEAD observed:**
`2f6dcee12f517d2b5645b9d2299a248bec5d76b7`\
**Prior DESIGN handoff blob:**
`96fabbe862109e8ad743f0d13f8f95ec3aa67616`

## 1. Executive conclusion

**FINDING-1: CONFIRMED / OPEN / NOT FIXED.**

`GET /api/api-keys` filters persisted key entries by
`key.workspaceId === callerWorkspaceId`, then maps `key.userId` to the
global auth user and returns `ownerLogin` (and `ownerRole`). It does not
re-check whether the owner is currently authorized for that Workspace
through the durable Tenant/Workspace membership boundary.

The prior DESIGN real-HTTP browser acceptance reports reproduction on
disposable PostgreSQL **16.16** and **17.12**. Its adversarial fixture
inserted a persisted API-key entry with owner A and `workspaceId` B. A
Workspace B administrator then called `GET /api/api-keys`; the response
contained the foreign owner's login. The DESIGN report records this as
FINDING-1.

This is a **metadata disclosure**, not evidence that the raw API secret
or its hash is returned. The list projection includes key
id/name/prefix, owner login/role, timestamps and enabled status.
`guardV1` separately resolves the key owner against the key-bound
Workspace before allowing API-v1 use; this finding does not prove that
the adversarial key can access Tenant B business data.

**Suggested severity: Medium (proposal, not an owner-approved register
change).** The direct cross-Tenant persisted-record case is not created
by the supported POST route. Nevertheless, persisted state must be
treated as untrusted, and stale/revoked/orphaned owners must not have
metadata disclosed.

No code, tests, CI, database, migrations, infrastructure, branch, PR,
merge or deployment was changed or created. This report is a standalone
artifact: the prompt forbids commits/branches and permits publishing
only where doing so does not require a prohibited commit.

## 2. Baseline and source evidence

-   Live `main`: `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`.
-   Current `web/app/api/api-keys/route.ts` blob:
    `9f873893b0d02edc555976610222328d12c00a8a`.
-   The same route file on PR #137 head
    `70ccf1a67b913b2bb708d414510b6dc44074de92` has the **same blob
    SHA**.
-   `web/lib/server/tenant-context.ts`:
    `ca7f2d391646ae7d5e2efe0102a5950596791bbb`.
-   `web/lib/server/tenant-context-store.ts`:
    `fd4a03b734b98baff7b197f433f8cdab1044c977`.
-   `web/lib/server/api-keys.ts`:
    `08885134c581ba104017eda65ed191a879c0c54d`.
-   `web/lib/server/auth.ts`:
    `b54b9900ab067db2758f9c400edc8e630f399e86`.
-   `web/tests/api-v1.test.ts`:
    `e3528ed0744819ed61a6b27287416142919af4b0`.
-   `web/lib/server/tenant-control-plane.ts`:
    `f833468665549a381153964f369ee07eef27bc7f`.
-   `.github/workflows/core-hosted-e2e.yml`:
    `5fe45ad95177da4a3fc88009bba70f1727ebda23`.

### GET / POST / v1 behavior

GET: 1. Calls `guardTenantApi(req, "admin")`. 2. Derives the active
Workspace from the authenticated session. 3. Filters `auth.apiKeys` only
by `k.workspaceId === workspaceId`. 4. Finds the global auth user by
`k.userId`. 5. Returns `ownerLogin: owner?.login ?? "удалён"` and
`ownerRole: owner?.role ?? "admin"`.

There is no owner membership resolver call in this GET path.

POST: - Rejects a submitted `userId` different from the authenticated
user. - Creates a self-owned key bound to the active Workspace. - Thus
the supported POST path does not create the adversarial owner-A /
Workspace-B entry.

API v1: - `guardV1` validates the key, owner and explicit non-default
Workspace. - It calls
`resolveRuntimeTenantRequestContext(owner.id, workspaceId)`. - Missing
active membership/approved mapping is denied; resolver failure returns
503. - `withV1` executes the handler inside `runWithWorkspace`.

The list endpoint is weaker than the use-time API-key authorization
boundary.

## 3. Trusted membership model and lifecycle

The trusted identity chain is:

`authenticated session → session user + session Workspace → guardTenantApi → PostgreSQL Tenant resolver`.

For a key owner, use:

`persisted key.userId → auth.users record → PostgreSQL resolver(owner.id, key.workspaceId)`.

Do not accept Tenant ID, Workspace ID, owner ID or role from
query/body/UI as authorization evidence.

The current `resolveTenantRequestContext` checks: - Tenant status is
active; - Tenant membership status is active; - Workspace mapping is
approved; - owner is either a Tenant Admin or has a valid Workspace role
(`admin/manager/viewer`).

Tenant Admin is intentionally authorized for any approved Workspace in
that Tenant. The patch must reuse this policy; requiring a direct
`workspace_members` row for every owner would incorrectly hide valid
Tenant Admin-owned keys.

**Generation-epoch caveat:** the fetched resolver implementation does
not select or compare `scope_generation_epoch` with
`saas_tenants.generation_epoch`. Therefore stale-generation rejection is
not proven by this function. Before claiming complete stale-scope
protection, either add the approved epoch predicate to the canonical
resolver with its broader regression suite, or track it as a separate
blocking follow-up. Do not silently claim epoch enforcement.

  -----------------------------------------------------------------------
  Owner state             Current GET             Required result
  ----------------------- ----------------------- -----------------------
  Active member of key    Visible                 Visible
  Workspace                                       

  Active Tenant Admin in  Visible                 Visible
  same Tenant; mapping                            
  approved                                        

  Member of another       Visible if key is       Hidden
  Tenant only             rebound to this         
                          Workspace               

  Tenant membership       Can remain visible      Hidden
  revoked/suspended                               

  Workspace membership    Can remain visible      Hidden
  absent/removed for                              
  ordinary member                                 

  Tenant suspended/closed Can remain visible      Hidden

  Workspace mapping       Can remain visible      Hidden
  pending/unapproved                              

  Owner missing from auth Visible with `удалён`   Hidden; no orphan
  users                   placeholder             metadata

  PostgreSQL resolver     No owner re-check today 503; no partial list
  unavailable                                     

  Stale generation epoch  Not checked by current  Separate unresolved gap
                          resolver                until canonical fencing
                                                  is tested
  -----------------------------------------------------------------------

`setTenantMembership` in `tenant-control-plane.ts` supports
`active/suspended/revoked` service-level transitions. No public HTTP
route invoking it was found in the route search performed for this task;
prior real-HTTP fixtures also used direct SQL for revocation. Do not
assume a customer-facing membership-revocation API exists.

## 4. Exploitability and impact boundary

**Confirmed:** a B admin can receive the login of owner A when a
persisted key row is assigned to Workspace B but the owner is not
authorized for B.

**Not confirmed:** - that the supported API can create this malformed
cross-owner binding (POST explicitly prevents it); - that this leaks the
raw API secret or `keyHash`; - that the key can be used to access B's
business data (v1 has a separate owner-membership check).

The issue is a cross-Tenant identity/credential-metadata disclosure. The
owner must be absent from the Workspace's authorized membership context
while the persisted key remains bound to that Workspace. This can arise
from adversarial/legacy/corrupt persisted state; membership lifecycle
can also leave stale references if a membership is later revoked while a
key remains.

## 5. Disposable PostgreSQL 16/17 reproduction evidence

Prior DESIGN handoff records:

  ------------------------------------------------------------------------------------------------------------------------------------
  Database                Version Run ID                             Report                                              Result
  ------------- ----------------- ---------------------------------- --------------------------------------------------- -------------
  Disposable                16.16 `design-run-20261228223527-1ace`   `design-run-20261228223527-1ace-report-pg16.json`   81/81 browser
  PG16                                                                                                                   checks, 0
                                                                                                                         reported
                                                                                                                         failures;
                                                                                                                         FINDING-1
                                                                                                                         recorded
                                                                                                                         separately

  Disposable                17.12 `design-run-20261228223621-91ae`   `design-run-20261228223621-91ae-report-pg17.json`   81/81 browser
  PG17                                                                                                                   checks, 0
                                                                                                                         reported
                                                                                                                         failures;
                                                                                                                         FINDING-1
                                                                                                                         recorded
                                                                                                                         separately
  ------------------------------------------------------------------------------------------------------------------------------------

Source:
`docs/coordination/handoffs/inbox/DESIGN-PR137-RESIDUAL-BROWSER-ACCEPTANCE-HANDOFF-20261229.md`,
blob `96fabbe862109e8ad743f0d13f8f95ec3aa67616`. Appendix A contains the
complete test script.

The script: - seeds a synthetic key `des-key-rebound`; - sets owner A
and `workspaceId` B directly in the disposable auth fixture; - logs in
as B and performs real HTTP `GET /api/api-keys`; - checks for the
adversarial key id and `ownerLogin === loginA`; - adds a `FINDING-1`
entry to `report.findings` when visible.

The report files themselves were not present in the repository paths
fetched during this review. Their exact process exit codes and raw HTTP
response bodies could not be independently re-read here. No raw key,
hash, cookie or token was copied into this report. Thus the PG16/17
reproduction is **prior recorded evidence**, not a new execution in this
turn.

### Separate hosted Actions evidence --- not a FINDING-1 test

Existing run:
https://github.com/avsuglobov/Var3-Qwen/actions/runs/52388247692

-   Head branch `design/UI-002-skip-link-focus`, SHA
    `70ccf1a67b913b2bb708d414510b6dc44074de92`.
-   Real-HTTP Tenant PG16 job `162045901152`: SUCCESS.
-   Real-HTTP Tenant PG17 job `162045901444`: SUCCESS.
-   Both jobs completed checkout, npm ci, PostgreSQL version check,
    production build, `npm run e2e:tenant-http`, artifact upload and
    disposable-container cleanup.
-   PG16 artifact ID `18089176466`, SHA-256
    `748bf3bdf0c5537347ed9f1769cd749858f9ec66049fa67b397776ca5c0d35f3`.
-   PG17 artifact ID `18087668482`, SHA-256
    `3a87b2af176fe2b18878c63811debfb1e2a06f6c1cef971e05383193dd6bb28a`.

Those hosted artifacts validate the general Tenant HTTP harness at the
PR head, not the specific API-key owner-list assertion. The route blob
is identical to current main, but these artifacts are not claimed as
FINDING-1 reproduction.

Exact-main generic CI run `52311669501` is SUCCESS; it is not the
focused FINDING-1 matrix.

The existing `core-hosted-e2e.yml` has push triggers for named CORE
branches and pull-request triggers targeting `main` /
`core/P0-tenant-isolation-preparation`; it has no `workflow_dispatch`.
The task prohibits creating a branch or PR. No workflow was
edited/dispatched and no existing run was rerun because its test script
lacks the FINDING-1 assertion.

## 6. Existing test gap

`web/tests/api-v1.test.ts`: - tests normal self-owned key
creation/listing; - mocks `resolveRuntimeTenantRequestContext`; - does
not test a persisted key whose owner lacks membership in its bound
Workspace; - does not test revoked/suspended owner membership for GET
list; - does not test orphan owner or resolver outage for GET list.

`web/tests/postgres-tenancy.test.ts` covers PostgreSQL Tenant membership
and API-key guard behavior, but the reviewed test file does not
establish a dedicated real-HTTP GET `/api/api-keys` owner-membership
assertion.

The existing hosted workflow already has PG16/PG17 `tenant-postgres` and
`http-tenant-acceptance` jobs. The smallest integration is to extend the
existing real-HTTP Tenant harness rather than invent a new workflow.

## 7. Exact remediation proposal --- not applied

1.  Preserve `guardTenantApi(req, "admin")`.
2.  Continue deriving caller Workspace only from the authenticated
    session.
3.  Filter candidate key entries by the caller's Workspace as today.
4.  Resolve every distinct candidate owner against the same Workspace
    through the durable PostgreSQL Tenant resolver.
5.  Omit the entire key entry if owner record is missing, membership is
    absent/inactive, Tenant is not active, or Workspace mapping is not
    approved.
6.  Do not return an orphan placeholder (`ownerLogin: "удалён"`) for
    unauthorized/missing owners.
7.  If resolver/DB throws or is unavailable, return 503 for the entire
    list; never return a partially verified list or fall back to
    Workspace-only filtering.
8.  Do not delete/revoke keys as a GET side effect. Keep list read-only.
9.  Prefer a batched resolver query for all distinct owner IDs, using
    parameterized SQL (`ANY($1::text[])`) and preserving Tenant Admin
    semantics. If using the existing single-owner resolver, deduplicate
    owner IDs and fail the whole request on any error.
10. Use resolved Workspace role for `ownerRole` only after confirming
    API/UI response-contract expectations; do not silently substitute
    global `auth.users.role`.
11. Reconcile the generation-epoch caveat in §3. If epoch validity is
    part of the accepted membership contract, add it to the canonical
    resolver and test every impacted guard consumer.

### Proposed future files

  ------------------------------------------------------------------------------
  File                                       Change
  ------------------------------------------ -----------------------------------
  `web/app/api/api-keys/route.ts`            Owner-membership-aware list
                                             projection; fail-closed 503 on
                                             resolver failure.

  `web/lib/server/tenant-context-store.ts` / Batched resolver reusing the
  `web/lib/server/tenant-context.ts`         canonical membership predicate;
                                             reconcile generation epoch.

  `web/tests/api-v1.test.ts` or new          Positive/negative owner membership,
  `web/tests/api-keys-membership.test.ts`    orphan, revoked, suspended, mapping
                                             and outage cases.

  `web/e2e/tenant-http.check.mjs`            Persist adversarial fixture and
                                             assert real-HTTP GET list hides it.

  `.github/workflows/core-hosted-e2e.yml`    No change expected if existing
                                             `e2e:tenant-http` PG16/PG17 matrix
                                             is extended.
  ------------------------------------------------------------------------------

No DB migration is expected for FINDING-1 itself: API keys currently
live in the global auth secrets file.

## 8. Required acceptance matrix

### Unit/route tests

-   Active B owner + B key → visible.
-   Owner A + adversarial A-owned/B-bound key → hidden from B.
-   Owner belongs only to Tenant/Workspace A → hidden from B.
-   Owner membership revoked/suspended → hidden.
-   Tenant suspended/closed or mapping unapproved → hidden.
-   Ordinary member without Workspace membership → hidden.
-   Same-Tenant Tenant Admin → visible in approved Workspace according
    to current policy.
-   Missing owner in auth users → hidden, no orphan placeholder.
-   Resolver outage → 503, no partial list.
-   Caller 401/403 behavior unchanged.
-   POST assignment of another `userId` remains 403.
-   Valid own POST and GET remain 201/200.
-   v1 key after owner membership revocation remains denied.

### Real HTTP on disposable PG16 and PG17 separately

1.  Verify server version.
2.  Build production standalone Next.js and start the real HTTP server.
3.  Seed synthetic Tenant A/B, Workspace A/B, approved mappings, Tenant
    memberships and Workspace memberships.
4.  Create synthetic A/B admin sessions.
5.  Seed global `secrets.json` with valid A/A and B/B entries,
    adversarial A/B entry and an orphaned-owner entry. Keep
    secrets/hashes/cookies in process memory only.
6.  As B, GET `/api/api-keys`: B key visible; A key, adversarial A/B key
    and orphan absent; no A login/name/id/prefix leak.
7.  As A, confirm only A-owned/A-bound key is visible.
8.  Revoke/suspend a synthetic owner's Tenant membership; next GET hides
    the row.
9.  Test pending mapping and suspended Tenant; rows hidden.
10. Force resolver failure; expect 503 and no partial list.
11. Confirm valid same-Tenant Tenant Admin behavior.
12. Query persisted synthetic fixture after GET to prove no key was
    deleted or mutated.
13. Run sequential/concurrent requests around committed membership
    revocation.
14. Upload sanitized per-version JSON artifacts and scan for secrets.

### CI

-   Typecheck, lint, full Vitest, production build.
-   Existing PostgreSQL 16 and 17 Tenant jobs.
-   Existing real-HTTP PG16/PG17 jobs with FINDING-1 assertions.
-   Required CORE aggregate gate stays mandatory.
-   No skips, mocks in real-HTTP tests, file-driver substitutions or
    softened assertions.
-   Independent reviewer inspects patch, SQL predicate, both PG results
    and sanitized artifacts before FIXED-VERIFIED.

## 9. Residual risks

-   FINDING-1 remains CONFIRMED / OPEN until an owner-approved patch and
    exact-SHA regression evidence exist.
-   Current resolver does not compare membership generation epochs;
    stale-epoch enforcement remains unverified.
-   Auth secrets file and PostgreSQL membership state are separate
    stores. Define/test the revocation race boundary; a batched resolver
    query provides a consistent DB snapshot for the owner set.
-   `setTenantMembership` is a service primitive; no public HTTP route
    invoking it was found in the reviewed route search.
-   GET must not mutate/delete orphan keys. Hide them; lifecycle cleanup
    is a separate approved operation.
-   Do not close this finding solely because POST prevents arbitrary
    owner selection or `guardV1` blocks unauthorized use. GET is a
    separate disclosure surface.

## 10. Actions and scope declaration

-   Read the 120-stage prompt and prior DESIGN handoff.
-   Read current route, auth guard, API-key guard, Tenant resolver,
    resolver adapter, relevant unit tests and hosted workflow.
-   Compared current main and PR #137 API-key route blobs; identical.
-   Inspected prior DESIGN PG16/PG17 reproduction description and
    Appendix A adversarial assertion.
-   Inspected existing hosted PG16/PG17 Tenant HTTP run and artifacts;
    did not mislabel them as FINDING-1-specific tests.
-   Inspected exact-main generic CI.
-   No new local/hosted FINDING-1 test was run in this turn; raw JSON
    reports from DESIGN runs were not available in the repository fetch.
-   No product code, tests, CI, database, migrations, infrastructure,
    branches, PRs, commits, merges or deployments changed/created.
-   No secrets, cookies, API keys or customer data were exposed.

## 11. Individual 120-stage ledger

Legend: **PASS** = source/evidence review completed; **PARTIAL** = prior
runtime evidence reviewed but not freshly re-executed or raw artifact
unavailable.

  ------------------------------------------------------------------------
                            \# Status                Stage
  ---------------------------- --------------------- ---------------------
                           001 PASS                  Gate and repository
                                                     baseline: Read the
                                                     prior handoff and
                                                     record the baseline
                                                     fact/contract.

                           002 PASS                  Gate and repository
                                                     baseline: Trace
                                                     implementation to the
                                                     concrete server-side
                                                     enforcement point and
                                                     identify files/lines.

                           003 PASS                  Gate and repository
                                                     baseline: Identify
                                                     trusted sources of
                                                     identity, Tenant,
                                                     Workspace and
                                                     membership; exclude
                                                     client-supplied
                                                     authority.

                           004 PASS                  Gate and repository
                                                     baseline: Define
                                                     positive and negative
                                                     scenarios, including
                                                     an adversarial
                                                     persisted record.

                           005 PASS                  Gate and repository
                                                     baseline: Check
                                                     revoke, suspend,
                                                     delete, stale and
                                                     orphaned-owner
                                                     lifecycle
                                                     consequences.

                           006 PASS                  Gate and repository
                                                     baseline: Compare GET
                                                     list behavior with
                                                     POST create and
                                                     existing API-key
                                                     semantics.

                           007 PASS                  Gate and repository
                                                     baseline: Define safe
                                                     assertions and
                                                     evidence that do not
                                                     reveal secrets or
                                                     another Tenant's
                                                     data.

                           008 PARTIAL               Gate and repository
                                                     baseline: Run the
                                                     available focused
                                                     check; distinguish
                                                     prior evidence from a
                                                     new execution.

                           009 PARTIAL               Gate and repository
                                                     baseline: Compare
                                                     PostgreSQL 16 and
                                                     PostgreSQL 17 results
                                                     or explicitly record
                                                     limitations.

                           010 PASS                  Gate and repository
                                                     baseline: Record
                                                     conclusion, exact
                                                     evidence paths, exit
                                                     code and unresolved
                                                     questions.

                           011 PASS                  GET/POST route source
                                                     tracing: Read the
                                                     prior handoff and
                                                     record the baseline
                                                     fact/contract.

                           012 PASS                  GET/POST route source
                                                     tracing: Trace
                                                     implementation to the
                                                     concrete server-side
                                                     enforcement point and
                                                     identify files/lines.

                           013 PASS                  GET/POST route source
                                                     tracing: Identify
                                                     trusted sources of
                                                     identity, Tenant,
                                                     Workspace and
                                                     membership; exclude
                                                     client-supplied
                                                     authority.

                           014 PASS                  GET/POST route source
                                                     tracing: Define
                                                     positive and negative
                                                     scenarios, including
                                                     an adversarial
                                                     persisted record.

                           015 PASS                  GET/POST route source
                                                     tracing: Check
                                                     revoke, suspend,
                                                     delete, stale and
                                                     orphaned-owner
                                                     lifecycle
                                                     consequences.

                           016 PASS                  GET/POST route source
                                                     tracing: Compare GET
                                                     list behavior with
                                                     POST create and
                                                     existing API-key
                                                     semantics.

                           017 PASS                  GET/POST route source
                                                     tracing: Define safe
                                                     assertions and
                                                     evidence that do not
                                                     reveal secrets or
                                                     another Tenant's
                                                     data.

                           018 PARTIAL               GET/POST route source
                                                     tracing: Run the
                                                     available focused
                                                     check; distinguish
                                                     prior evidence from a
                                                     new execution.

                           019 PARTIAL               GET/POST route source
                                                     tracing: Compare
                                                     PostgreSQL 16 and
                                                     PostgreSQL 17 results
                                                     or explicitly record
                                                     limitations.

                           020 PASS                  GET/POST route source
                                                     tracing: Record
                                                     conclusion, exact
                                                     evidence paths, exit
                                                     code and unresolved
                                                     questions.

                           021 PASS                  Identity and
                                                     membership model:
                                                     Read the prior
                                                     handoff and record
                                                     the baseline
                                                     fact/contract.

                           022 PASS                  Identity and
                                                     membership model:
                                                     Trace implementation
                                                     to the concrete
                                                     server-side
                                                     enforcement point and
                                                     identify files/lines.

                           023 PASS                  Identity and
                                                     membership model:
                                                     Identify trusted
                                                     sources of identity,
                                                     Tenant, Workspace and
                                                     membership; exclude
                                                     client-supplied
                                                     authority.

                           024 PASS                  Identity and
                                                     membership model:
                                                     Define positive and
                                                     negative scenarios,
                                                     including an
                                                     adversarial persisted
                                                     record.

                           025 PASS                  Identity and
                                                     membership model:
                                                     Check revoke,
                                                     suspend, delete,
                                                     stale and
                                                     orphaned-owner
                                                     lifecycle
                                                     consequences.

                           026 PASS                  Identity and
                                                     membership model:
                                                     Compare GET list
                                                     behavior with POST
                                                     create and existing
                                                     API-key semantics.

                           027 PASS                  Identity and
                                                     membership model:
                                                     Define safe
                                                     assertions and
                                                     evidence that do not
                                                     reveal secrets or
                                                     another Tenant's
                                                     data.

                           028 PARTIAL               Identity and
                                                     membership model: Run
                                                     the available focused
                                                     check; distinguish
                                                     prior evidence from a
                                                     new execution.

                           029 PARTIAL               Identity and
                                                     membership model:
                                                     Compare PostgreSQL 16
                                                     and PostgreSQL 17
                                                     results or explicitly
                                                     record limitations.

                           030 PASS                  Identity and
                                                     membership model:
                                                     Record conclusion,
                                                     exact evidence paths,
                                                     exit code and
                                                     unresolved questions.

                           031 PASS                  Threat model and
                                                     exploitability: Read
                                                     the prior handoff and
                                                     record the baseline
                                                     fact/contract.

                           032 PASS                  Threat model and
                                                     exploitability: Trace
                                                     implementation to the
                                                     concrete server-side
                                                     enforcement point and
                                                     identify files/lines.

                           033 PASS                  Threat model and
                                                     exploitability:
                                                     Identify trusted
                                                     sources of identity,
                                                     Tenant, Workspace and
                                                     membership; exclude
                                                     client-supplied
                                                     authority.

                           034 PASS                  Threat model and
                                                     exploitability:
                                                     Define positive and
                                                     negative scenarios,
                                                     including an
                                                     adversarial persisted
                                                     record.

                           035 PASS                  Threat model and
                                                     exploitability: Check
                                                     revoke, suspend,
                                                     delete, stale and
                                                     orphaned-owner
                                                     lifecycle
                                                     consequences.

                           036 PASS                  Threat model and
                                                     exploitability:
                                                     Compare GET list
                                                     behavior with POST
                                                     create and existing
                                                     API-key semantics.

                           037 PASS                  Threat model and
                                                     exploitability:
                                                     Define safe
                                                     assertions and
                                                     evidence that do not
                                                     reveal secrets or
                                                     another Tenant's
                                                     data.

                           038 PARTIAL               Threat model and
                                                     exploitability: Run
                                                     the available focused
                                                     check; distinguish
                                                     prior evidence from a
                                                     new execution.

                           039 PARTIAL               Threat model and
                                                     exploitability:
                                                     Compare PostgreSQL 16
                                                     and PostgreSQL 17
                                                     results or explicitly
                                                     record limitations.

                           040 PASS                  Threat model and
                                                     exploitability:
                                                     Record conclusion,
                                                     exact evidence paths,
                                                     exit code and
                                                     unresolved questions.

                           041 PASS                  API contract and
                                                     product policy: Read
                                                     the prior handoff and
                                                     record the baseline
                                                     fact/contract.

                           042 PASS                  API contract and
                                                     product policy: Trace
                                                     implementation to the
                                                     concrete server-side
                                                     enforcement point and
                                                     identify files/lines.

                           043 PASS                  API contract and
                                                     product policy:
                                                     Identify trusted
                                                     sources of identity,
                                                     Tenant, Workspace and
                                                     membership; exclude
                                                     client-supplied
                                                     authority.

                           044 PASS                  API contract and
                                                     product policy:
                                                     Define positive and
                                                     negative scenarios,
                                                     including an
                                                     adversarial persisted
                                                     record.

                           045 PASS                  API contract and
                                                     product policy: Check
                                                     revoke, suspend,
                                                     delete, stale and
                                                     orphaned-owner
                                                     lifecycle
                                                     consequences.

                           046 PASS                  API contract and
                                                     product policy:
                                                     Compare GET list
                                                     behavior with POST
                                                     create and existing
                                                     API-key semantics.

                           047 PASS                  API contract and
                                                     product policy:
                                                     Define safe
                                                     assertions and
                                                     evidence that do not
                                                     reveal secrets or
                                                     another Tenant's
                                                     data.

                           048 PARTIAL               API contract and
                                                     product policy: Run
                                                     the available focused
                                                     check; distinguish
                                                     prior evidence from a
                                                     new execution.

                           049 PARTIAL               API contract and
                                                     product policy:
                                                     Compare PostgreSQL 16
                                                     and PostgreSQL 17
                                                     results or explicitly
                                                     record limitations.

                           050 PASS                  API contract and
                                                     product policy:
                                                     Record conclusion,
                                                     exact evidence paths,
                                                     exit code and
                                                     unresolved questions.

                           051 PASS                  Focused test and
                                                     fixture design: Read
                                                     the prior handoff and
                                                     record the baseline
                                                     fact/contract.

                           052 PASS                  Focused test and
                                                     fixture design: Trace
                                                     implementation to the
                                                     concrete server-side
                                                     enforcement point and
                                                     identify files/lines.

                           053 PASS                  Focused test and
                                                     fixture design:
                                                     Identify trusted
                                                     sources of identity,
                                                     Tenant, Workspace and
                                                     membership; exclude
                                                     client-supplied
                                                     authority.

                           054 PASS                  Focused test and
                                                     fixture design:
                                                     Define positive and
                                                     negative scenarios,
                                                     including an
                                                     adversarial persisted
                                                     record.

                           055 PASS                  Focused test and
                                                     fixture design: Check
                                                     revoke, suspend,
                                                     delete, stale and
                                                     orphaned-owner
                                                     lifecycle
                                                     consequences.

                           056 PASS                  Focused test and
                                                     fixture design:
                                                     Compare GET list
                                                     behavior with POST
                                                     create and existing
                                                     API-key semantics.

                           057 PASS                  Focused test and
                                                     fixture design:
                                                     Define safe
                                                     assertions and
                                                     evidence that do not
                                                     reveal secrets or
                                                     another Tenant's
                                                     data.

                           058 PARTIAL               Focused test and
                                                     fixture design: Run
                                                     the available focused
                                                     check; distinguish
                                                     prior evidence from a
                                                     new execution.

                           059 PARTIAL               Focused test and
                                                     fixture design:
                                                     Compare PostgreSQL 16
                                                     and PostgreSQL 17
                                                     results or explicitly
                                                     record limitations.

                           060 PASS                  Focused test and
                                                     fixture design:
                                                     Record conclusion,
                                                     exact evidence paths,
                                                     exit code and
                                                     unresolved questions.

                           061 PASS                  Disposable PostgreSQL
                                                     16/17 execution: Read
                                                     the prior handoff and
                                                     record the baseline
                                                     fact/contract.

                           062 PASS                  Disposable PostgreSQL
                                                     16/17 execution:
                                                     Trace implementation
                                                     to the concrete
                                                     server-side
                                                     enforcement point and
                                                     identify files/lines.

                           063 PASS                  Disposable PostgreSQL
                                                     16/17 execution:
                                                     Identify trusted
                                                     sources of identity,
                                                     Tenant, Workspace and
                                                     membership; exclude
                                                     client-supplied
                                                     authority.

                           064 PASS                  Disposable PostgreSQL
                                                     16/17 execution:
                                                     Define positive and
                                                     negative scenarios,
                                                     including an
                                                     adversarial persisted
                                                     record.

                           065 PASS                  Disposable PostgreSQL
                                                     16/17 execution:
                                                     Check revoke,
                                                     suspend, delete,
                                                     stale and
                                                     orphaned-owner
                                                     lifecycle
                                                     consequences.

                           066 PASS                  Disposable PostgreSQL
                                                     16/17 execution:
                                                     Compare GET list
                                                     behavior with POST
                                                     create and existing
                                                     API-key semantics.

                           067 PASS                  Disposable PostgreSQL
                                                     16/17 execution:
                                                     Define safe
                                                     assertions and
                                                     evidence that do not
                                                     reveal secrets or
                                                     another Tenant's
                                                     data.

                           068 PARTIAL               Disposable PostgreSQL
                                                     16/17 execution: Run
                                                     the available focused
                                                     check; distinguish
                                                     prior evidence from a
                                                     new execution.

                           069 PARTIAL               Disposable PostgreSQL
                                                     16/17 execution:
                                                     Compare PostgreSQL 16
                                                     and PostgreSQL 17
                                                     results or explicitly
                                                     record limitations.

                           070 PASS                  Disposable PostgreSQL
                                                     16/17 execution:
                                                     Record conclusion,
                                                     exact evidence paths,
                                                     exit code and
                                                     unresolved questions.

                           071 PASS                  Cross-Tenant
                                                     regression matrix:
                                                     Read the prior
                                                     handoff and record
                                                     the baseline
                                                     fact/contract.

                           072 PASS                  Cross-Tenant
                                                     regression matrix:
                                                     Trace implementation
                                                     to the concrete
                                                     server-side
                                                     enforcement point and
                                                     identify files/lines.

                           073 PASS                  Cross-Tenant
                                                     regression matrix:
                                                     Identify trusted
                                                     sources of identity,
                                                     Tenant, Workspace and
                                                     membership; exclude
                                                     client-supplied
                                                     authority.

                           074 PASS                  Cross-Tenant
                                                     regression matrix:
                                                     Define positive and
                                                     negative scenarios,
                                                     including an
                                                     adversarial persisted
                                                     record.

                           075 PASS                  Cross-Tenant
                                                     regression matrix:
                                                     Check revoke,
                                                     suspend, delete,
                                                     stale and
                                                     orphaned-owner
                                                     lifecycle
                                                     consequences.

                           076 PASS                  Cross-Tenant
                                                     regression matrix:
                                                     Compare GET list
                                                     behavior with POST
                                                     create and existing
                                                     API-key semantics.

                           077 PASS                  Cross-Tenant
                                                     regression matrix:
                                                     Define safe
                                                     assertions and
                                                     evidence that do not
                                                     reveal secrets or
                                                     another Tenant's
                                                     data.

                           078 PARTIAL               Cross-Tenant
                                                     regression matrix:
                                                     Run the available
                                                     focused check;
                                                     distinguish prior
                                                     evidence from a new
                                                     execution.

                           079 PARTIAL               Cross-Tenant
                                                     regression matrix:
                                                     Compare PostgreSQL 16
                                                     and PostgreSQL 17
                                                     results or explicitly
                                                     record limitations.

                           080 PASS                  Cross-Tenant
                                                     regression matrix:
                                                     Record conclusion,
                                                     exact evidence paths,
                                                     exit code and
                                                     unresolved questions.

                           081 PASS                  Minimal remediation
                                                     architecture: Read
                                                     the prior handoff and
                                                     record the baseline
                                                     fact/contract.

                           082 PASS                  Minimal remediation
                                                     architecture: Trace
                                                     implementation to the
                                                     concrete server-side
                                                     enforcement point and
                                                     identify files/lines.

                           083 PASS                  Minimal remediation
                                                     architecture:
                                                     Identify trusted
                                                     sources of identity,
                                                     Tenant, Workspace and
                                                     membership; exclude
                                                     client-supplied
                                                     authority.

                           084 PASS                  Minimal remediation
                                                     architecture: Define
                                                     positive and negative
                                                     scenarios, including
                                                     an adversarial
                                                     persisted record.

                           085 PASS                  Minimal remediation
                                                     architecture: Check
                                                     revoke, suspend,
                                                     delete, stale and
                                                     orphaned-owner
                                                     lifecycle
                                                     consequences.

                           086 PASS                  Minimal remediation
                                                     architecture: Compare
                                                     GET list behavior
                                                     with POST create and
                                                     existing API-key
                                                     semantics.

                           087 PASS                  Minimal remediation
                                                     architecture: Define
                                                     safe assertions and
                                                     evidence that do not
                                                     reveal secrets or
                                                     another Tenant's
                                                     data.

                           088 PASS                  Minimal remediation
                                                     architecture: Run the
                                                     available focused
                                                     check; distinguish
                                                     prior evidence from a
                                                     new execution.

                           089 PASS                  Minimal remediation
                                                     architecture: Compare
                                                     PostgreSQL 16 and
                                                     PostgreSQL 17 results
                                                     or explicitly record
                                                     limitations.

                           090 PASS                  Minimal remediation
                                                     architecture: Record
                                                     conclusion, exact
                                                     evidence paths, exit
                                                     code and unresolved
                                                     questions.

                           091 PASS                  Security and
                                                     compatibility review:
                                                     Read the prior
                                                     handoff and record
                                                     the baseline
                                                     fact/contract.

                           092 PASS                  Security and
                                                     compatibility review:
                                                     Trace implementation
                                                     to the concrete
                                                     server-side
                                                     enforcement point and
                                                     identify files/lines.

                           093 PASS                  Security and
                                                     compatibility review:
                                                     Identify trusted
                                                     sources of identity,
                                                     Tenant, Workspace and
                                                     membership; exclude
                                                     client-supplied
                                                     authority.

                           094 PASS                  Security and
                                                     compatibility review:
                                                     Define positive and
                                                     negative scenarios,
                                                     including an
                                                     adversarial persisted
                                                     record.

                           095 PASS                  Security and
                                                     compatibility review:
                                                     Check revoke,
                                                     suspend, delete,
                                                     stale and
                                                     orphaned-owner
                                                     lifecycle
                                                     consequences.

                           096 PASS                  Security and
                                                     compatibility review:
                                                     Compare GET list
                                                     behavior with POST
                                                     create and existing
                                                     API-key semantics.

                           097 PASS                  Security and
                                                     compatibility review:
                                                     Define safe
                                                     assertions and
                                                     evidence that do not
                                                     reveal secrets or
                                                     another Tenant's
                                                     data.

                           098 PARTIAL               Security and
                                                     compatibility review:
                                                     Run the available
                                                     focused check;
                                                     distinguish prior
                                                     evidence from a new
                                                     execution.

                           099 PARTIAL               Security and
                                                     compatibility review:
                                                     Compare PostgreSQL 16
                                                     and PostgreSQL 17
                                                     results or explicitly
                                                     record limitations.

                           100 PASS                  Security and
                                                     compatibility review:
                                                     Record conclusion,
                                                     exact evidence paths,
                                                     exit code and
                                                     unresolved questions.

                           101 PASS                  CI evidence and
                                                     handoff: Read the
                                                     prior handoff and
                                                     record the baseline
                                                     fact/contract.

                           102 PASS                  CI evidence and
                                                     handoff: Trace
                                                     implementation to the
                                                     concrete server-side
                                                     enforcement point and
                                                     identify files/lines.

                           103 PASS                  CI evidence and
                                                     handoff: Identify
                                                     trusted sources of
                                                     identity, Tenant,
                                                     Workspace and
                                                     membership; exclude
                                                     client-supplied
                                                     authority.

                           104 PASS                  CI evidence and
                                                     handoff: Define
                                                     positive and negative
                                                     scenarios, including
                                                     an adversarial
                                                     persisted record.

                           105 PASS                  CI evidence and
                                                     handoff: Check
                                                     revoke, suspend,
                                                     delete, stale and
                                                     orphaned-owner
                                                     lifecycle
                                                     consequences.

                           106 PASS                  CI evidence and
                                                     handoff: Compare GET
                                                     list behavior with
                                                     POST create and
                                                     existing API-key
                                                     semantics.

                           107 PASS                  CI evidence and
                                                     handoff: Define safe
                                                     assertions and
                                                     evidence that do not
                                                     reveal secrets or
                                                     another Tenant's
                                                     data.

                           108 PARTIAL               CI evidence and
                                                     handoff: Run the
                                                     available focused
                                                     check; distinguish
                                                     prior evidence from a
                                                     new execution.

                           109 PARTIAL               CI evidence and
                                                     handoff: Compare
                                                     PostgreSQL 16 and
                                                     PostgreSQL 17 results
                                                     or explicitly record
                                                     limitations.

                           110 PASS                  CI evidence and
                                                     handoff: Record
                                                     conclusion, exact
                                                     evidence paths, exit
                                                     code and unresolved
                                                     questions.

                           111 PASS                  Coordinator
                                                     acceptance and
                                                     residual risks: Read
                                                     the prior handoff and
                                                     record the baseline
                                                     fact/contract.

                           112 PASS                  Coordinator
                                                     acceptance and
                                                     residual risks: Trace
                                                     implementation to the
                                                     concrete server-side
                                                     enforcement point and
                                                     identify files/lines.

                           113 PASS                  Coordinator
                                                     acceptance and
                                                     residual risks:
                                                     Identify trusted
                                                     sources of identity,
                                                     Tenant, Workspace and
                                                     membership; exclude
                                                     client-supplied
                                                     authority.

                           114 PASS                  Coordinator
                                                     acceptance and
                                                     residual risks:
                                                     Define positive and
                                                     negative scenarios,
                                                     including an
                                                     adversarial persisted
                                                     record.

                           115 PASS                  Coordinator
                                                     acceptance and
                                                     residual risks: Check
                                                     revoke, suspend,
                                                     delete, stale and
                                                     orphaned-owner
                                                     lifecycle
                                                     consequences.

                           116 PARTIAL               Coordinator
                                                     acceptance and
                                                     residual risks:
                                                     Compare GET list
                                                     behavior with POST
                                                     create and existing
                                                     API-key semantics.

                           117 PARTIAL               Coordinator
                                                     acceptance and
                                                     residual risks:
                                                     Define safe
                                                     assertions and
                                                     evidence that do not
                                                     reveal secrets or
                                                     another Tenant's
                                                     data.

                           118 PARTIAL               Coordinator
                                                     acceptance and
                                                     residual risks: Run
                                                     the available focused
                                                     check; distinguish
                                                     prior evidence from a
                                                     new execution.

                           119 PASS                  Coordinator
                                                     acceptance and
                                                     residual risks:
                                                     Compare PostgreSQL 16
                                                     and PostgreSQL 17
                                                     results or explicitly
                                                     record limitations.

                           120 PASS                  Coordinator
                                                     acceptance and
                                                     residual risks:
                                                     Record conclusion,
                                                     exact evidence paths,
                                                     exit code and
                                                     unresolved questions.
  ------------------------------------------------------------------------

## 12. Final disposition

-   **FINDING-1: CONFIRMED / OPEN / NOT FIXED.**
-   PG16.16 and PG17.12: prior DESIGN real-HTTP reproduction recorded;
    no new run in this task.
-   Current main route blob matches the prior reproduction tree.
-   Suggested severity: Medium, subject to owner review.
-   Patch proposal: owner-membership-aware GET projection, fail-closed
    503, hide orphan rows, batched canonical resolver, unit + real HTTP
    PG16/17 + lifecycle/concurrency regression.
-   Generation-epoch caveat remains open.
-   No code, tests, CI, database, branch, PR, merge or deployment
    changes.
-   At the time this report was prepared, it was a standalone handoff and had not been committed. It is now being published in Coordination through a separate documentation-only commit explicitly authorized by the owner; technical findings and test results are unchanged.
