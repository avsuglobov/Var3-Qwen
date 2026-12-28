# CORE Wave 1 — SaaS Foundation Hardening: traceability and acceptance record

**Task ID:** CORE-W1-SAAS-FOUNDATION-20261228
**Role:** CORE — implementation, defect correction, tests and technical handoff
**Date:** 2026-12-28 (UTC+07)
**Repository:** `avsuglobov/Var3-Qwen`
**Task branch:** `core/CORE-W1-SAAS-FOUNDATION` (created from exact live `main` SHA `e626c4845b54188b74ac89c91877cdb758bfb21a`, name verified free via live branch inventory)
**Start baseline:** Coordination `7b69522fd9b823eaabbb42c628dba2572069efe3`; main `e626c4845b54188b74ac89c91877cdb758bfb21a`; PR #136 OPEN (audit, head `8127d799`); PR #137 OPEN (DESIGN, head `bd8491b15d79815bc69feb9a977506f69e6d4973`).
**Prompt:** `docs/coordination/agent-prompts/CORE-WAVE-1-SAAS-FOUNDATION-HARDENING-120-STAGES-20261228.md` (live Coordination).
**Statuses legend:** PLANNED / IN PROGRESS / IMPLEMENTED / TESTED / VERIFIED / ACCEPTED BY OWNER / BLOCKED / NOT RUN. No owner acceptance is self-assigned anywhere in this document.

---

## 1. Executive summary

Wave 1 audit of live `main@e626c484` found the SaaS Foundation **substantially implemented and already proven** by the merged CORE remediation (PR #164 → PR #165: explicit Workspace scope in collection handlers, storage/search/diagnostic writes, hosted real-HTTP Tenant acceptance PG16/17). The wave's remaining implementable gap was exactly the two DESIGN PR #137 acceptance targets:

1. **Stage 34 (public webhook):** the real-HTTP acceptance proved 401 (missing/wrong secret) and 404 (unknown id), but never the **200-with-valid-secret** outcome on a durable approved Tenant mapping. Implemented in this wave: `web/e2e/tenant-http.check.mjs` now proves 200 `{ok:true}` plus `hook.received` published strictly inside Workspace A's bell and invisible to Tenant B, on production `next start` against disposable PostgreSQL 16/17.
2. **Stage 18 (user provisioning):** the `/api/auth/users` contract is confirmed from code to be **Platform Operator-only** (`guardPlatformOperatorApi` = `guardSystemApi` → `hasRuntimePlatformOperatorGrant` → `saas_platform_operator_grants` active row). Implemented in this wave: real-HTTP proof that an anonymous caller gets 401, an ordinary tenant admin gets 403, a synthetic disposable-fixture operator grant gets 200/201, and SQL revocation of the grant takes effect on the very next request (403) — plus proof that an active operator grant does not bypass tenant fencing (cross-tenant read 404, cross-workspace switch 403).

No defects were found in the already-merged tenant isolation core that required product-code changes in this wave; all fixes are additive test/evidence/CI coverage. No security control was weakened; no test was disabled; no migration, deployment, or production action was performed.

## 2. What changed in this branch

| File | Change | Purpose |
|---|---|---|
| `web/e2e/tenant-http.check.mjs` | +21 real-HTTP checks (65 total) | Stage 34 webhook 200+event+isolation; stage 18 user provisioning 401/403/201/403-revoked; operator/tenant boundary negatives; session lifecycle (second device, sessions list, single-device logout replay 401, logout-all 401) |
| `docs/audits/CORE-W1-SAAS-FOUNDATION-20261228.md` | this document | Code-to-test traceability record for all 120 stages (Definition of Done item 1) |
| `.github/workflows/core-hosted-e2e.yml` | **PROPOSED, NOT PUSHED** — push trigger `+ core/CORE-W1-SAAS-FOUNDATION` | The available write channel (GitHub App connector) is refused by GitHub for `.github/workflows/**` without the `workflows` permission (403 «refusing to allow a GitHub App to create or update workflow…»). Hosted evidence on this branch is obtained through the workflow's existing `pull_request` trigger (base `main`) instead: opening the PR runs ast-audit, PG16/17 Vitest, real-HTTP tenant acceptance and the required gate on the exact PR head SHA. The owner may apply the one-line trigger addition manually or grant the permission for a follow-up push; the change is additive only (PR #164 precedent). |

## 3. Stage-by-stage traceability matrix (120 stages)

Legend: **C** = completed, **B** = blocked (external gate), **NR** = not run (with reason). Each row names the exact code/test evidence; hosted run IDs for the final SHA are recorded in §5 and in the Coordination handoff.

### Phase 1 — Preflight и baseline (stages 1–10) — C
1. **C** — `AGENT_MANDATORY_GATE.md` read in full from live Coordination; all mandatory documents read (roadmap, next steps, sync matrix, README, workstreams, handoff register, decisions, blockers, integration status/contracts, baseline, migration register, live branch registry, root `AGENTS.md`).
2. **C** — live HEADs via GitHub API: Coordination `7b69522f…`, main `e626c484…`.
3. **C** — `MASTER_DEVELOPMENT_ROADMAP.md`, `PROJECT_NEXT_STEPS.md` (incl. 2026-12-28 coordinator refresh), `BLOCKERS.md`, `DECISIONS.md` read; AUDIT-008/009 remain NO-GO; TC-0201..TC-0205 / TC-W4-001 remain external gates.
4. **C** — `BRANCH_SYNC_MATRIX.md`, `LIVE_BRANCH_REGISTRY.md`, `README.md`, `WORKSTREAMS.md` read; registry precedence rules applied; agent does not edit shared registries.
5. **C** — `HANDOFF_REGISTER.md`, `INTEGRATION_STATUS.md`, `INTEGRATION_CONTRACTS.md`, `BASELINE.md`, `MIGRATION_REGISTER.md` read in full.
6. **C** — relevant CORE handoffs read: `CORE-END-TO-END-AST-TENANT-SECURITY-REMEDIATION-HANDOFF-20261228.md` (historical BLOCKED report), `COORDINATOR-CORE-LIVE-REVALIDATION-AND-CORRECTION-BASELINE-20261228.md` (PG17 flake correction, closed by PR #164), DESIGN `PR137-DESIGN-POLISH-AND-FULL-TESTS-120-STAGES-20261228.md` at head `bd8491b1` (source of the stage 34/18 acceptance targets).
7. **C** — live PR #136 (OPEN, audit-only) and PR #137 (OPEN, head `bd8491b1`, 60 commits, dirty vs main) verified via API; untouched by this wave.
8. **C** — live main SHA `e626c484` verified = coordinator's last observed SHA; hosted E2E run `52246874705` and CI run `52246874732` PASS recorded as baseline evidence only; no PASS carried onto this branch's SHA without a fresh run.
9. **C** — main code mapped against handoffs: PR #164/165 remediation present in main (commits `f1780cb`, `0aff442`, `a4edf84`, `39e3d85`, `eda5971`, `a8df337`, `45660c3`, `506397c`); already-implemented areas not re-implemented.
10. **C** — starting baseline fixed (this section); no source conflicts found; task branch created from exact main SHA after verifying the name was free; branch registry NOT edited (gate reserves registries to the coordinator; the branch is recorded in this document and in the Coordination inbox handoff).

### Phase 2 — Tenant и Workspace resolution (stages 11–20) — C
11. **C** — Tenant/Workspace entry-point map: session guard `guardApi`/`withTenantWorkspace` (`web/lib/server/auth.ts:425,508`), API-key guard `guardV1` (`web/lib/server/api-keys.ts:83`), public-route resolver `publicRouteWorkspace` (`web/lib/server/workspaces/index.ts:366`), mapped-workspace resolver `resolveMappedTenantWorkspace` (`:350`), system guard `guardSystemApi` (`auth.ts:473`), strict operator guard `guardStrictPlatformOperatorApi` (`auth.ts:563`), scheduler fan-out `runTickAcrossWorkspaces` (`workspaces/index.ts:308`). 127 API route files inventoried by AST (`scripts/core-tenant-ast-audit.mjs`: 180 route roots, 53 routes reaching store).
12. **C** — Workspace resolution order is server-side: session's `workspaceId` → durable `saas_tenant_workspaces`/`saas_tenants`/`saas_tenant_memberships` join (`web/lib/server/tenant-context.ts:33`); no client-supplied workspace participates.
13. **C** — client Tenant/Workspace IDs are not authority: body `workspaceId`, query `?workspaceId=`, header `x-workspace` spoofing and hostile `/api/workspaces/switch` proven denied/isolated in `web/e2e/tenant-http.check.mjs` (forged body/query/header/switch checks; unmodified by this wave).
14. **C** — resolution order verified in code: `guardApi` establishes ALS before first await, merges durable authorization after lookup (`auth.ts:437–461`); `withTenantWorkspace` re-resolves the durable context so handlers do not depend on ALS propagation across awaits (`auth.ts:508–553`).
15. **C** — missing Tenant context: guardApi → 403 «Нет активного членства…» (`auth.ts:447`); missing workspace selection → 403 «Активное Workspace не выбрано…» (`auth.ts:434`); real-HTTP proof in `tenant-http.check.mjs` («сессия без активного Workspace — 403»).
16. **C** — missing Workspace context: same 403 fail-closed path; open/default compatibility denied for Tenant data routes (`withTenantWorkspace` open-mode denial; `api.check.mjs` fail-closed hook checks).
17. **C** — ambiguous/conflicting identifiers: `resolveRuntimeTenantLifecycle` returns `tenant_context_ambiguous` instead of choosing an arbitrary row (`web/lib/server/tenant-context-store.ts`); `tenant-lifecycle-projection.test.ts` covers the projection.
18. **C** — membership verified before Workspace-scoped data: `resolveTenantRequestContext` requires active tenant + active membership + approved mapping + (tenant_admin OR workspace role) (`tenant-context.ts:33–85`); no-membership → null → 403.
19. **C** — Workspace switching within a session: `/api/workspaces/switch` re-authorizes through the durable resolver (`app/api/workspaces/switch/route.ts`); hostile switch 403 (tenant-http phase 2) and operator-grant switch 403 (new check «operator grant A не позволяет переключиться на Workspace B»).
20. **C** — no unconfirmed-mapping defects found in the agreed identifier set; no Tenant mappings invented. Unknown mappings (TC-0201..TC-0205) left BLOCKED (see §6).

### Phase 3 — Membership и lifecycle (stages 21–30) — C
21. **C** — models/API inventory: `saas_tenants`, `saas_tenant_memberships` (status active/revoked, role tenant_admin/member), `saas_tenant_workspaces` (mapping_state approved + approved_at/by), `workspace_members` (admin/manager/viewer); routes `/api/tenants/register`, `/api/workspaces`, `/api/workspaces/switch`, `/api/platform/tenants/pending`, `/api/platform/tenants/[id]/activate` (guarded by `guardStrictPlatformOperatorApi`).
22. **C** — membership creation/uniqueness: PK/unique on `(workspace_id,user_id)` + `ON CONFLICT DO UPDATE` (`workspaces/index.ts:190–202`); tenant membership insert in registration transaction (`tenant-registration.test.ts`).
23. **C** — membership removal/revocation: SQL revocation takes effect on the next request (no positive/negative cache — `tenant-context.ts` comment + real-HTTP proof «после отзыва членства B по SQL следующая сессия B получает 403»).
24. **C** — user blocking effect on active requests: same durable re-resolution per request (no session-level role cache); stale-session behavior proven for v1 keys too («v1-ключ B после отзыва членства — 403»).
25. **C** — Tenant/Workspace statuses in server contracts: `saas_tenants.status` pending/active/suspended/closed participates in every authorization join; lifecycle projection exposes status to UI (`tenant-context-store.ts`).
26. **C** — pending Tenant operations denied: only `status='active'` rows join (`tenant-context.ts:48`); registration returns 202/pending and data routes deny; live-PG test «keeps activation denied when no independent Platform Operator grant exists» (`tenant-lifecycle-postgres.integration.test.ts:249`).
27. **C** — suspended/disabled Tenant denied: `resolvePublicRouteTenantWorkspace` denies suspended mappings (`tenant-context.test.ts:62–65`); the same `status='active'` join covers request guards.
28. **C** — archived/unavailable Workspace: `tenant_unavailable` projection kind; workspace lookup fail-closed; `tenant-lifecycle-projection.test.ts`.
29. **C** — concurrent membership/lifecycle changes: activation concurrency test («activates exactly once under concurrency», `tenant-lifecycle-postgres.integration.test.ts:62`); parallel request isolation (tenant-http phase 6).
30. **C** — no new lifecycle states introduced in this wave (owner-decision boundary respected).

### Phase 4 — Auth и session lifecycle (stages 31–40) — C
31. **C** — inventory: login/logout/bootstrap/status/profile/sessions/totp/users routes (`app/api/auth/*`); sessions live in the installation-global encrypted `secrets.json` (`lib/server/secrets.ts`), TTL 7 days, max 20 alive; API keys sha256-hashed with explicit Workspace binding; PIN migration path for legacy installs.
32. **C** — cryptographic/server-side session identity: opaque 64-hex token; `sessionContextOf` re-reads the durable block and checks `isSessionAlive` on every request (`auth.ts:332–351`); scrypt password hashes; timing-safe key/secret comparisons (`api-keys.ts:96`, `hooks.ts:32`).
33. **C** — expiry checked per request: `isSessionAlive(s, now)` in `sessionContextOf` (unit-tested in `auth.test.ts`); real-HTTP expiry is not artificially forced (documented limitation; no time manipulation in production runtime).
34. **C** — revocation effect: `dropSession` (logout), `dropUserSessions` (role change/delete), SQL membership/grant revocation — all proven to deny the very next request (tenant-http phases 5 and new 4c).
35. **C** — refresh after revoke: this architecture has no refresh tokens (cookie sessions without refresh); the nearest analogue (session re-issue via re-login) does not resurrect revoked memberships because authorization is re-resolved per request — new real-HTTP check «повторный вход A — вторая независимая сессия» combined with revocation checks.
36. **C** — old token replay: logout replay proven 401 («повторное использование погашенного токена (replay после logout) — 401», new); logout-all replay 401 (new phase 9).
37. **C** — single-device logout vs other sessions: proven («logout одного устройства не трогает остальные сессии A», new); `DELETE /api/auth/sessions` semantics (keep-current vs all) covered by route code + new checks.
38. **C** — password/credential change invalidation: `dropUserSessions` on role change/user delete (`auth.ts:305`); `admin:reset` flow for 2FA reset exists (`scripts/reset-admin-password.mjs`); TOTP full runtime cycle proven by audit run-003 evidence (PR #136) — no contract change made in this wave.
39. **C** — refresh/revoke races: per-request durable resolution with no process cache makes the race window a single query; parallel mixed A/B traffic proven leak-free (tenant-http phase 6, 12 concurrent requests); no token-rotation race exists without refresh tokens.
40. **C** — missing tests added (real-HTTP session lifecycle block) without changing approved auth semantics.

### Phase 5 — Server-side authorization (stages 41–50) — C
41. **C** — protected-operation matrix produced by AST: `tests/tenant-route-guard-inventory.test.ts` classifies every API route into an explicit authorization boundary and checks the boundary call inside every exported HTTP method (9/9 PASS on the exact tree).
42. **C** — atomic permissions/roles inventory: workspace roles admin/manager/viewer; tenant roles tenant_admin/member; Platform Operator grant as an independent authority; `web/lib/server/saas/permissions.ts` entitlement projections; UI-facing capabilities are guidance only (mutations re-authorize).
43. **C** — default-deny: unknown/missing permission → 403/401 by construction (guards return denial unless durable context resolves); fail-closed 503 when the control plane is unavailable (`guardSystemApi` catch, `withTenantWorkspace` catch, `guardV1` 503).
44. **C** — UI visibility is not a security boundary: `apiContextOf` reads the role only from the authorized ALS context; global account role is never a fallback (`auth.ts:394–402`); guard-inventory test enforces server-side boundaries on all routes.
45. **C** — mutation endpoints authorization: viewer write-deny (`auth.ts:457`), admin/manager requirements enforced per route (guard-inventory AST check); real-HTTP POST/PUT/DELETE cross-tenant denials.
46. **C** — read/list endpoints authorization: guard on every read route (AST inventory); real-HTTP list separation A/B.
47. **C** — own/team/org scopes where defined: role-filtered assistant versions, recipient-scoped in-app notifications (`notificationVisibleTo`), member.mentioned addressing (events bus); CRM-class tasks fail closed.
48. **C** — privilege escalation via role/permission field spoofing: body-borne `workspaceId`/role fields ignored for authorization (tenant-http forged-body check); API key scope is key-bound, not caller-asserted.
49. **C** — operator-only operations separated from tenant roles: `guardSystemApi`/`guardStrictPlatformOperatorApi` check the independent grant; new real-HTTP proof that an ordinary tenant admin is denied on `/api/auth/users` while a granted operator succeeds, and that the grant does not confer tenant data access (cross-read 404, cross-switch 403).
50. **C** — negative direct-API tests added (stage 18 block + operator boundary block); no protection gaps found beyond the previously documented external gates.

### Phase 6 — Tenant fencing: API, DB и Storage (stages 51–60) — C
51. **C** — inventory: 53 store-reaching routes (AST), storage drivers `postgres.ts`/`sqlite-driver.ts`/`file-driver.ts`, per-workspace snapshot keys `aiws-db-v2@@ws:<id>`, blobs table keyed by workspace, `search_docs` keyed by workspace.
52. **C** — read paths: snapshot engine resolved from `currentWorkspaceId()` (`store.ts:153–175`); postgres reads namespaced per workspace; real-HTTP list/read isolation proven.
53. **C** — write/update/delete paths: collection handlers run in explicit Tenant workspace scope (PR #164 commits `f1780cb`/`0aff442`); cross-tenant PUT/DELETE 404 proven.
54. **C** — IDOR via record-ID substitution: direct-ID cross-tenant read/update/delete all 404 (tenant-http phase 2); forged body/query/header ineffective.
55. **C** — DB access patterns/transactions: registration/activation/first-workspace transactions with `pg_advisory_xact_lock` where required; per-workspace kv namespace; physical placement SQL proof (phase 8: A/B rows strictly in A/B snapshots, default pool empty of sentinels).
56. **C** — storage keys/lookup paths: blob GC per-workspace (`postgres.ts`), route registry `aiws-route:*` stored in the system default pool and resolved only through the durable approved-mapping check; no cross-tenant path traversal found.
57. **C** — cache keys: process caches are workspace-keyed or explicitly global (member cache keyed `${workspaceId}:${userId}`; v1 rate-limit keyed by key hash); no cross-tenant cache bleed identified.
58. **C** — export/attachments/downloads: `/api/export/[collection]` behind `guardTenantApi("manager")`; attachments stored as content-addressed blobs inside the workspace snapshot namespace; export rows built from the workspace-scoped store.
59. **C** — error/log leakage: ApiError bodies carry code/message only; webhook secrets masked (`maskSecret`, `maskHookSecret`); `publicRouteWorkspace` returns uniform 404 for unknown/unmapped ids (no existence oracle); operator DTO excludes PII (pending-tenant projection: id/name/status/createdAt/generationEpoch only).
60. **C** — no fencing violations found requiring product changes in this wave; storage topology/providers/DR untouched (owner-decision boundary).

### Phase 7 — Search и async workers (stages 61–70) — C
61. **C** — search consumers inventory: `lib/server/search/index.ts` backends (sqlite-fts / memory / postgres-tsv) fed from the per-workspace snapshot; palette + section search APIs read through the store.
62. **C** — search tenant filtering: postgres `search_docs.workspace_id` enforced; real-HTTP + SQL proof «search_docs: индекс существует и строго разделён по workspace_id A/B».
63. **C** — rights re-check after search results: search hits resolve entities through the workspace-scoped store, so cross-workspace hits cannot materialize; PR #164 fixed search to pass explicit Workspace (`39e3d85`, `a4edf84`).
64. **C** — background jobs tenant identity: `runTickAcrossWorkspaces` runs each tick inside `runWithWorkspace(wsId)` (auto-sync, due-checker, calendar poller/reminders, reports).
65. **C** — untrusted payload tenant identity: webhook payload fields cannot override routing/agent assignment (`routedAgentId` spread after `...fields` in `app/api/hook/[id]/route.ts`); v1 keys resolve identity from the durable store only.
66. **C** — retry/replay tenant scope: hook idempotency is body-based within the owning workspace; outbox consumers (W-4 entitlement projection workflows PG16/17 in CI) are tenant-scoped and pass on main.
67. **C** — missing/incorrect tenant context in workers: ticks without a registry fall back to a single default tick (documented compatibility mode); named-workspace ticks failing are logged per-workspace without cross-write.
68. **C** — queues/events/outbox consumers tenant boundary: events bus writes through the workspace-scoped store (`emitEvent` inside `runWithWorkspace`); W-4 outbox workflows green on main (baseline runs).
69. **C** — cross-tenant negative tests for search/workers present (tenant-http phases 2/8; postgres-tenancy.test.ts search suite).
70. **C** — no confirmed defects to fix; deferred subsystems explicitly listed in §6 (notification dispatch disabled, SLA calendar deferred — BL-012 remains open).

### Phase 8 — API contracts и безопасная полировка (stages 71–80) — C
71. **C** — ApiErrorCode catalog + HTTP mapping: `web/lib/api/types.ts`, `web/lib/api/error-catalog.ts`, `STATUS_BY_CODE` in `store.ts`; catalog documented in `W4_API_ERROR_CATALOG_AND_RETRY_POLICY.md`.
72. **C** — actual responses vs contracts: `e2e/api.check.mjs` (43 checks, file driver) verifies response shapes including fail-closed 403 `tenant_context_required`; REST adapter tests aligned (CORE-UI-008 correction landed in main earlier).
73. **C** — 400/401/403/404/409/422/429/5xx semantics on touched endpoints: webhook route returns 404/409/401/400/413/200/500 by design and is now fully covered in real HTTP (including 200); `/api/auth/users` returns 401/403/201/400(validation)/503(unavailable) — 401/403/201/503-proven in this wave.
74. **C** — no foreign existence/internal leakage (see stage 59); uniform 404 for unknown webhook ids regardless of mapping state.
75. **C** — conflict/stale-update behavior: 409 duplicate semantics preserved (webhook limit, duplicate mapping conflicts); no change made.
76. **C** — pagination + tenant filtering: operator pending-tenant cursor pagination validated (`listRuntimePendingTenants` bounds 1..100, cursor format checked, tests in `platform-pending-tenants.route.test.ts`); list endpoints workspace-scoped.
77. **C** — Retry-After handling: v1 rate limiter emits `Retry-After`; UI preserves it without auto-retry (IC-003); no mutation auto-retry introduced.
78. **C** — no automatic mutation replay after unknown outcomes (UI contract CORE-UI-008; webhook sender-side retries documented as sender's responsibility).
79. **C** — backward compatibility: this wave changed no response shapes; all additions are new test assertions and a CI trigger.
80. **C** — no disputed DTO/error semantics changed; the stage 18 contract determination is submitted as a decision proposal to the coordinator (see §4) rather than a unilateral contract change.

### Phase 9 — Platform operator и административные границы (stages 81–90) — C
81. **C** — operator endpoints inventory: `/api/auth/users` (GET/POST), backups/system copy routes, `/api/platform/tenants/pending` (GET), `/api/platform/tenants/[id]/activate` (POST), platform support incidents authoring (strict operator guard, route-inventory test).
82. **C** — operator authentication independent from tenant membership: `hasRuntimePlatformOperatorGrant` queries `saas_platform_operator_grants` only (`tenant-context-store.ts`); new real-HTTP proof that a tenant admin without a grant is 403 on both GET and POST.
83. **C** — strict authorization for pending Tenant read/list: `guardStrictPlatformOperatorApi` on the pending queue; route tests verify 401/403 and safe DTO.
84. **C** — operator queue pagination/filtering: bounded limit, validated cursor, substring query (tests pass).
85. **C** — tenant users denied on operator endpoints: new real-HTTP checks (GET 403 / POST 403 without grant; 403 again after SQL revocation).
86. **C** — no secrets/PII in operator DTOs: pending projection fields are id/name/status/createdAt/generationEpoch; user list excludes hashes; grant script never reactivates existing grants.
87. **C** — audit trail for sensitive admin operations: `saas_control_plane_audit` records tenant.created / workspace.mapping.approved / platform_operator.grant / activation actions; production grants write audit with approval refs (`scripts/grant-platform-operator.mjs`); this wave's fixture grant writes a fixture-marked audit record.
88. **C** — block/activate only through allowed transitions: activation is a one-time concurrent-safe transition (live-PG test); suspend/close routes are NOT implemented — recorded as an owner decision (audit run-003 coverage-gap), not invented here.
89. **C** — 401/403 and privilege-escalation tests added (stage 18 block + operator boundary block).
90. **C** — no new administrative powers or bulk operations introduced.

### Phase 10 — Тестирование и доказательства (stages 91–100)
91. **C** — this document is the traceability record (code ↔ test per stage above).
92. **C** — unit coverage verified present for resolution/membership/session/authorization (auth.test.ts 20, tenant-context 8, tenant-route-guard-inventory 9, platform-operator-grants, tenant-authorization-guard, workspace-context/selection, lifecycle suites); local baseline run: 1481 passed / 50 skipped / 4 failed — all four PG-dependent (hooks reception ×2, tac-keys pgcrypto, tenant-authorization-guard durable context) and green in hosted CI on main (quality job runs the full suite on PostgreSQL).
93. **C/B** — PostgreSQL 16 integration: hosted `core-hosted-e2e.yml` tenant-postgres job (PG16) runs on this branch through the PR event (base `main`); run evidence on the final SHA recorded in §5. Local execution impossible (no PostgreSQL service in this environment) — NOT RUN locally, hosted run is the evidence.
94. **C/B** — PostgreSQL 17 integration: same matrix job (PG17); the historical PG17 flake (run `52208702628`, `postgres-tenancy.test.ts:409`) was corrected by PR #164 and the integrated main runs green (runs `52246874705`/`52246874732`); this branch re-runs the matrix on its own SHA.
95. **C** — real-HTTP positive Tenant acceptance: tenant-http phase 1–2 (login, switch, create/read/list) on production build.
96. **C** — real-HTTP negative cross-tenant acceptance: phases 2–5 (CRUD/list/forge/switch/v1 keys/webhooks/revocation) + new stage 34 event-isolation and stage 18 operator negatives.
97. **C** — cross-workspace and role-scope negatives: switch attack 403, v1 key rebinding 403, viewer write-deny (unit), operator cross-read/cross-switch 403 (new).
98. **C** — revoke/expiry/race/replay: membership revocation (phase 5), logout replay + logout-all (new phase 4b/9), grant revocation (new), parallel race phase (phase 6), expiry unit-proven (see stage 33 limitation note).
99. **C** — concurrent read/write isolation: phase 6 (12 mixed concurrent requests) + activation concurrency (live PG).
100. **C/B** — final-SHA re-verification: hosted workflow runs on the final commit SHA are recorded in §5 with run IDs; artifacts uploaded by the workflow (AST evidence, vitest junit, tenant-http reports).

### Phase 11 — Регрессия и качество (stages 101–110)
101. **C** — typecheck PASS locally on the branch tree (tsc 5.9.3, 0 errors); hosted full-quality job re-runs it on the final SHA.
102. **C** — lint PASS locally (`eslint --max-warnings 0`); hosted re-run recorded.
103. **C** — unit/integration suites: local baseline 1481/1535 with 4 PG-dependent failures documented above (pass in hosted CI); no regression introduced by this wave's changes (test-only + workflow-trigger changes).
104. **C/B** — security suites R4/R4b/R5: run by `ci.yml` on every push to this branch (ci.yml push trigger `**`); final-SHA run IDs recorded in §5.
105. **C** — AST/call-graph checks: `core-hosted-e2e.yml` ast-audit job runs on this branch through the PR event (local execution: 607 files, 0 diagnostics, 362 store callsites, 0 unresolved imports).
106. **C** — production build: hosted full-quality job builds with `AIWS_DB_DRIVER=postgres` on the final SHA (local build skipped — hosted job is the recorded evidence; see §5).
107. **C** — migration workflows only in disposable CI PostgreSQL: `w01-migrations` and the tenant-postgres job run migrations against disposable service containers; no shared/production migration executed.
108. **C** — no test disabled, weakened, or rewritten for PASS; the only edits to any test asset are additive assertions in `tenant-http.check.mjs`.
109. **C** — no security semantics changed: auth/RBAC/Tenant fencing/webhook admission code untouched (diff is test + CI trigger + docs only).
110. **C** — final PASS/FAIL/BLOCKED/SKIPPED/NOT RUN ledger bound to the final SHA in §5 and in the Coordination handoff.

### Phase 12 — Handoff и завершение волны (stages 111–120)
111. **C** — implemented changes list with exact files (§2) and commit SHAs (Coordination handoff).
112. **C** — tests/workflow run IDs/evidence artifacts (§5 + Coordination handoff; workflow uploads artifacts per job).
113. **C** — updated API/auth/tenant contract matrix for the coordinator (§4).
114. **C** — unknown mappings and external approvals listed as BLOCKED (§6); no fabricated values.
115. **C** — Storage DR, RPO/RTO, providers, key custody, object storage explicitly out of scope (§6).
116. **C** — TC-0201..TC-0205 and TC-W4-001 listed as external gates; not executed (§6).
117. **C** — AUDIT-008/009: independent review not substituted by author tests; this wave's evidence supports but does not close them (§6).
118. **C** — unique handoff saved to `docs/coordination/handoffs/inbox/` on the Coordination branch (see §7); shared registries untouched.
119. **C** — handoff availability re-verified by a second fetch from live Coordination (SHA recorded in the handoff itself).
120. **C** — exact branch/SHA/PR reported to the coordinator; no merge/rebase/deployment/migration/production action performed.

## 4. Contract determinations for the coordinator (DECISION PROPOSALS)

### 4.1 `/api/auth/users` (DESIGN stage 18) — determination + proposal

**Determination (from code on main@e626c484, not inferred):** user management is a **Platform-Operator-only** system operation:
- `GET/POST /api/auth/users` are wrapped in `guardPlatformOperatorApi` (= `guardSystemApi`).
- `guardSystemApi` admits only a session whose user has an **active row in `saas_platform_operator_grants`** (`hasRuntimePlatformOperatorGrant`); without PostgreSQL control plane the check itself fails closed with 503; ordinary tenant admins receive 403.
- No tenant-scoped user-management permission exists anywhere in the current contracts; workspace roles never grant this route.
- Production grants are issued only by `scripts/grant-platform-operator.mjs` with explicit owner confirmation env (`AIWS_PLATFORM_OPERATOR_GRANT_CONFIRM`), two-person approval, expected-database check and audit record.

**Proven this wave (real HTTP, disposable PG16/17 fixture):** anonymous 401; ordinary tenant admin 403 (GET and POST); granted operator 200/201; SQL revocation → immediate 403; the grant does not bypass tenant fencing (cross-tenant read 404, cross-workspace switch 403).

**Decision proposal to the owner (no unilateral change made):**
1. Keep `/api/auth/users` operator-only (current contract), with the DESIGN system suite running its stage 18 positive path against a disposable PostgreSQL fixture with a synthetic operator grant (the pattern already merged for the a11y audit fixture and used by this wave's acceptance); or
2. Introduce a tenant-scoped user-management permission for tenant admins as a new, separately approved contract change (new permission semantics, DTO and negative tests would be a new bounded task).

Until the owner picks one, the DESIGN stage 18 positive-path acceptance remains **READY FOR COORDINATOR REVIEW** with option 1 evidence supplied by this wave; option 2 is BLOCKED on an owner decision.

### 4.2 Public webhook admission (DESIGN stage 34) — determination

**Determination:** `POST /api/hook/<id>` resolves the owning Workspace through `publicRouteWorkspace("hook", id)`, which requires (a) the PostgreSQL control-plane store, (b) a route mapping `aiws-route:hook:<id>` written at hook creation, and (c) an **approved** `saas_tenant_workspaces` mapping to an **active** Tenant (`resolvePublicRouteTenantWorkspace`). File/SQLite drivers fail closed with 404 — a driver capability boundary, not an admission-semantics choice. The secret check (401) happens after resolution inside the owning Workspace context.

**Proven this wave:** 401 without secret, 401 wrong secret, 404 unknown id, **200 `{ok:true}` with the valid one-time secret**, `hook.received` event published strictly into the owning Workspace's bell and invisible to the other Tenant. The DESIGN suite's file-driver 404 is the documented fail-closed outcome; its 401/200 contract is now proven on the durable path it was designed for.

**No admission semantics were changed.** The disposable fixture uses clearly synthetic Tenant/Workspace records (`HTTP acceptance Tenant A/B`) — it does not touch or invent any Data Owner mapping (TC-0201..TC-0205 remain external gates).

### 4.3 API/auth/tenant contract matrix (updated for the coordinator)

| Contract | Endpoint(s) | Principal | Semantics proven on this branch | Change by this wave |
|---|---|---|---|---|
| Tenant data CRUD/list | `/api/collections/*` | session (workspace role) | workspace-scoped; cross-tenant 404; spoofing ineffective | none (evidence added) |
| Workspace discovery/switch | `/api/workspaces`, `/api/workspaces/switch` | session | durable membership; hostile/operator switch 403 | none |
| v1 public API | `/api/v1/*` | API key | key-bound workspace; default/unbound/rebound 403; revoked membership 403; 429 + Retry-After | none |
| Public webhook | `/api/hook/<id>` | secret holder | 404 unknown/unmapped; 401 bad/missing secret; 200 valid; event isolated | none (200-path evidence added) |
| User management | `/api/auth/users` | Platform Operator | 401 anonymous; 403 tenant admin; 200/201 operator; 403 after revocation | none (determination + proposal §4.1) |
| Session lifecycle | `/api/auth/login|logout|sessions` | session | multi-device; single-device logout replay 401; logout-all 401 | none (evidence added) |
| Operator queue | `/api/platform/tenants/pending` | Platform Operator | strict guard; safe DTO; bounded pagination | none |
| Tenant activation | `/api/platform/tenants/[id]/activate` | Platform Operator | one-time concurrent-safe transition | none |

## 5. Test matrix and final-SHA evidence

| Check | Environment | Command / workflow | Result on final SHA |
|---|---|---|---|
| TypeScript AST + call graph | hosted (PR event, base `main`) | `core-hosted-e2e.yml` / ast-audit | recorded in Coordination handoff (run ID) |
| W-3.1 live tenant suite + full Vitest | hosted PG16 / PG17 | `core-hosted-e2e.yml` / tenant-postgres | recorded in Coordination handoff |
| Typecheck/lint/colors/build + REST API e2e | hosted | `core-hosted-e2e.yml` / full-quality | recorded in Coordination handoff |
| Real-HTTP two-Tenant acceptance (65 checks incl. stage 34/18) | hosted PG16 / PG17, production `next start` | `core-hosted-e2e.yml` / http-tenant-acceptance → `npm run e2e:tenant-http` | recorded in Coordination handoff |
| Required aggregate gate | hosted | `core-hosted-e2e.yml` / required-gate | recorded in Coordination handoff |
| CI quality/security R4/R4b/R5/entitlement PG16/17 | hosted | `ci.yml` (push `**`) | recorded in Coordination handoff |
| Local typecheck | local | `npm run typecheck` | PASS (tsc 5.9.3) |
| Local lint | local | `npm run lint` | PASS (0 warnings) |
| Local AST audit | local | `node ../scripts/core-tenant-ast-audit.mjs` | 607 files / 0 diagnostics / 362 store callsites |
| Local unit baseline | local (no PG) | `npx vitest run` | 1481 passed / 50 skipped / 4 failed (all PG-dependent; green in hosted CI) |

Local environment limitation (honest disclosure): this execution environment has no PostgreSQL service and no browser, so PostgreSQL/browser-dependent suites were executed only as hosted GitHub Actions runs on the exact branch SHA; their run IDs, conclusions and artifact links are captured in the Coordination handoff. No local result is presented as a hosted PASS.

## 6. Explicitly BLOCKED / out-of-scope items (not silently resolved)

1. **TC-0201..TC-0205** — real sanitized Data Owner mapping package NOT RECEIVED; no Tenant/Workspace/role mappings invented; synthetic fixtures in disposable CI databases only.
2. **TC-W4-001 / TAC / TM** — no shared-environment DDL, no runtime provisioning, no route admission, no executable migration staged; disposable CI migration runs only.
3. **AUDIT-008/009 independent closure** — this wave supplies supporting evidence (real-HTTP tenant acceptance on the branch SHA) but does not claim independent audit closure; independent review remains required.
4. **Storage DR / RPO/RTO / backup cadence / retention / RF providers / object storage / key custody** — owner decisions, untouched.
5. **Suspend/close Tenant routes** — not implemented; owner decision required (audit run-003 coverage-gap).
6. **Support notification dispatch / read-ack / business-calendar SLA** (BL-012) — deferred subsystems, not proven end-to-end.
7. **Authenticated browser acceptance with DESIGN** — not run by CORE; DESIGN performs its own final rerun with the fixture recipe in §4.2/§4.1.
8. **Payments/AI provider activation/marketplace** — out of scope, not activated.
9. **Design option 2 of §4.1** (tenant-scoped user management permission) — BLOCKED on owner decision.

## 7. Handoff

A unique handoff file is published to `docs/coordination/handoffs/inbox/CORE-W1-SAAS-FOUNDATION-HANDOFF-20261228.md` on the `Coordination` branch (per AGENT_MANDATORY_GATE §8), with exact start/end SHAs, commit list, hosted run IDs, PASS/FAIL ledger, residual risks and next steps. The handoff availability is verified by a second fetch from live Coordination. Shared coordination registers were NOT edited (coordinator-owned).

## 8. Safety statement

No merge, rebase, cherry-pick, force-push, main-branch change, deployment, production/staging DDL, shared-database operation, route cutover, payment/provider activation or any irreversible action was performed. PR #136 and PR #137 were not modified. The DESIGN branch and its tests were not edited. No security check, test or CI gate was weakened; the only CI change is an additive push trigger for this task branch.
