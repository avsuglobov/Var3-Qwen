# CORE — Wave 1 SaaS Foundation Hardening: final handoff

**Task ID:** CORE-W1-SAAS-FOUNDATION-20261228
**Role:** CORE — implementation, defect correction, tests and technical handoff
**Date:** 2026-12-28 (UTC+07)
**Status:** READY FOR COORDINATOR REVIEW — hosted CI fully green on the exact final SHA; no owner acceptance self-assigned
**Prompt:** `docs/coordination/agent-prompts/CORE-WAVE-1-SAAS-FOUNDATION-HARDENING-120-STAGES-20261228.md`

## 1. Exact refs

| Item | Value |
|---|---|
| Start Coordination HEAD | `7b69522fd9b823eaabbb42c628dba2572069efe3` (live-verified via GitHub API) |
| Start main HEAD | `e626c4845b54188b74ac89c91877cdb758bfb21a` (live-verified; equals coordinator's last observed SHA) |
| Main HEAD at publication | unchanged `e626c484…` (not modified by this task) |
| Task branch | `core/CORE-W1-SAAS-FOUNDATION`, created from exact main SHA `e626c484…` after verifying the name was free in live branch inventory |
| Task branch head (final SHA) | `100d1c184a0a8451cc194cb62d59932958463622` |
| PR | [#166](https://github.com/avsuglobov/Var3-Qwen/pull/166) — OPEN / NOT MERGED, base `main`, 2 changed files |
| PR #136 | OPEN / NOT MERGED — untouched |
| PR #137 | OPEN / NOT MERGED, head `bd8491b15d79815bc69feb9a977506f69e6d4973` — untouched |

Mandatory gate executed in full: `AGENT_MANDATORY_GATE.md`, roadmap, next steps, branch sync matrix, live branch registry, README, workstreams, handoff register, decisions, blockers, integration status/contracts, baseline, migration register, root `AGENTS.md`, DESIGN handoff `PR137-DESIGN-POLISH-AND-FULL-TESTS-120-STAGES-20261228.md` (head `bd8491b1`), CORE remediation handoffs (20261228 series). Shared coordination registers were NOT edited; this file is the agent's unique inbox handoff per gate §8.

## 2. Scope executed

Full 120-stage wave: Tenant/Workspace resolution, membership/lifecycle, auth/session lifecycle, server-side authorization, tenant fencing (API/DB/storage), search/async, API contracts, platform-operator boundaries, testing/evidence, regression, handoff. Complete stage-by-stage traceability with code/test evidence: **`docs/audits/CORE-W1-SAAS-FOUNDATION-20261228.md` in the task branch** (Definition of Done item 1).

Key finding: the tenant-isolation core on `main@e626c484` is the already-merged PR #164/#165 remediation and is sound; this wave's implementable gap was exactly the two DESIGN PR #137 acceptance targets.

## 3. Implemented changes (exact files, task branch)

| File | Commit | Change |
|---|---|---|
| `web/e2e/tenant-http.check.mjs` | `d9a49e3` | +21 real-HTTP checks (65 total): DESIGN stage 34 webhook 200-with-valid-secret + `hook.received` event strictly in Workspace A (invisible to Tenant B); DESIGN stage 18 `/api/auth/users` 401 anonymous / 403 ordinary tenant admin / 200+201 with synthetic disposable operator grant / 403 immediately after SQL grant revocation; operator/tenant boundary negatives (cross-tenant read 404, cross-workspace switch 403 with active grant); session lifecycle (second device, sessions list, single-device logout replay 401, logout-all 401) |
| `docs/audits/CORE-W1-SAAS-FOUNDATION-20261228.md` | `e9329d43` + `100d1c1` | 120-stage traceability record, contract determinations, decision proposals, workflow-channel limitation note |
| `.github/workflows/core-hosted-e2e.yml` | NOT PUSHED (proposed) | Additive push-trigger addition for this branch — GitHub refuses App writes to `.github/workflows/**` without the `workflows` permission (403). Hosted evidence obtained via the workflow's existing `pull_request` trigger (base `main`) instead; the owner may apply the one-line change manually or grant the permission. |

No product/runtime code changed; no security semantics changed; no test weakened/disabled; the only test-file edits are additive assertions.

## 4. DESIGN PR #137 acceptance targets — determinations and evidence

### Stage 34 (public webhook) — IMPLEMENTED & TESTED (hosted PASS PG16/17)
Contract determination: `POST /api/hook/<id>` requires the PostgreSQL control plane, the route mapping written at hook creation, and an **approved `saas_tenant_workspaces` mapping to an active Tenant** (`publicRouteWorkspace` → `resolvePublicRouteTenantWorkspace`); file/SQLite fail closed with 404 (driver capability boundary, not an admission choice); secret check (401) runs after resolution inside the owning Workspace. Real-HTTP proof on disposable PG16/17 with clearly synthetic Tenant A/B (`HTTP acceptance Tenant A/B`): 404 unknown id, 401 missing/wrong secret, **200 `{ok:true}` valid secret**, event published strictly in A. No Data Owner mappings touched. DESIGN can re-run its system suite stage 34 against a disposable PG fixture using the same recipe (full working pattern: `web/e2e/tenant-http.check.mjs` phases 0/4).

### Stage 18 (`/api/auth/users`) — DETERMINED & TESTED; DECISION PROPOSAL for the owner
Contract determination (from code, not inferred): user management is **Platform-Operator-only** (`guardPlatformOperatorApi` = `guardSystemApi` → `hasRuntimePlatformOperatorGrant` → active row in `saas_platform_operator_grants`). Ordinary tenant admins: 403 (durable control plane) / 503 (control plane unavailable, incl. file driver — the honest fail-closed outcome DESIGN already asserted). No tenant-scoped user-management permission exists in current contracts. Production grants: `scripts/grant-platform-operator.mjs` only (owner confirmation env, two-person approval, expected-database check, audit record).

Real-HTTP proof (hosted PASS): anonymous 401; ordinary tenant admin GET/POST 403; synthetic disposable operator grant (fixture-marked audit record, merged a11y-fixture pattern) → GET 200 / POST 201; SQL revocation → immediate 403 on the next request; active grant does not bypass tenant fencing (cross-tenant read 404, cross-workspace switch 403).

**Decision proposal (no unilateral change made):** (1) keep the operator-only contract and let DESIGN's stage 18 positive path run against a disposable PG fixture with a synthetic operator grant (evidence supplied by this wave); or (2) approve a separate bounded task to introduce a tenant-scoped user-management permission (new contract, DTO, negatives). Until the owner decides, DESIGN stage 18 positive-path acceptance is READY FOR COORDINATOR REVIEW under option 1; option 2 is BLOCKED on owner decision.

DESIGN branch/tests were not edited from CORE; evidence returned here for DESIGN's own final rerun, per the wave prompt.

## 5. Test and evidence matrix (final branch SHA `100d1c1…`)

| Check | Where | Result |
|---|---|---|
| Local typecheck (tsc 5.9.3) | this environment | PASS (0 errors) |
| Local lint (`--max-warnings 0`) | this environment | PASS |
| Local AST audit (`scripts/core-tenant-ast-audit.mjs`) | this environment | 607 files / 0 diagnostics / 362 store callsites / 0 unresolved imports |
| Local unit baseline | this environment (no PostgreSQL) | 1481 passed / 50 skipped / 4 failed — all four PostgreSQL-dependent; green in hosted CI |

### Hosted run ledger — exact final SHA `100d1c184a0a8451cc194cb62d59932958463622` — ALL PASS

**`core-hosted-e2e.yml` run [52304472215](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52304472215) (pull_request):**
| Job | Job ID | Result |
|---|---|---|
| TypeScript Compiler API AST and call graph | 161759215419 | SUCCESS |
| Tenant acceptance PostgreSQL 16 (migrations + W-3.1 live suite + full Vitest) | 161759215214 | SUCCESS |
| Tenant acceptance PostgreSQL 17 | 161759215525 | SUCCESS |
| Typecheck lint colors production build + REST API e2e | 161759215272 | SUCCESS |
| **Real-HTTP two-Tenant acceptance (65 checks incl. stage 34/18) — PostgreSQL 16** | 161759214715 | **SUCCESS** |
| **Real-HTTP two-Tenant acceptance — PostgreSQL 17** | 161759215326 | **SUCCESS** |
| Required CORE gate (no skipped mandatory jobs) | 161760404282 | SUCCESS |

**`ci.yml` run [52304472272](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52304472272) (pull_request):** quality/tests (PostgreSQL)/eval:ai/prod-build 161759214664 SUCCESS; security R4/R4b/R5 161759213978 SUCCESS; W-4 entitlement PG16 161759214574 / PG17 161759214460 SUCCESS.

**`w01-migrations` run [52304472217](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52304472217) (pull_request):** PG16 161759214592 / PG17 161759213960 SUCCESS (disposable CI PostgreSQL only).

**`ci.yml` push run [52303571190](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52303571190) (same SHA, push event):** quality 161756191667 / security 161756191263 / entitlement PG16 161756192037 / PG17 161756191988 — all SUCCESS.

No mandatory job skipped, cancelled or neutral; the required aggregate gate is SUCCESS. Workflow artifacts (AST evidence, Vitest junit per PG version, tenant-http acceptance reports) are uploaded by the runs above (30-day retention).

**Local environment disclosure:** this execution environment has no PostgreSQL service and no browser; PostgreSQL/browser-dependent suites ran only as hosted GitHub Actions on the exact final SHA. No local result is presented as a hosted PASS.

## 6. PASS/FAIL/BLOCKED ledger (120 stages, bound to `100d1c1…`)

- **PASS (completed with evidence):** stages 1–92, 95–103, 105–120 — see the per-stage matrix in `docs/audits/CORE-W1-SAAS-FOUNDATION-20261228.md`.
- **PASS via hosted runs (locally NOT RUN — no PostgreSQL in the agent environment):** stages 93, 94, 100 (PG16/PG17 integration, final-SHA re-verification — hosted runs green, run ledger §5), 104 (security R4/R4b/R5 on the final SHA — green), 106 (production build — green in full-quality job).
- **BLOCKED (external gates, not silently resolved):** stage 20/114 unknown Data Owner mappings (TC-0201..TC-0205), stage 116 TC-W4-001 (not executed; disposable CI migrations only), stage 117 AUDIT-008/009 independent review, stage 115 Storage DR/RPO/RTO/providers/key custody, DESIGN stage 18 option 2 (tenant-scoped user-management permission — owner decision), suspend/close Tenant routes (owner decision), Support dispatch/read-ack/SLA (BL-012).
- **NOT RUN:** authenticated browser acceptance (DESIGN's own scope), session-expiry real-HTTP fast-forward (expiry is unit-proven per request; no time manipulation in production runtime).
- **No owner acceptance is self-assigned anywhere.**

## 7. Blocked / NOT RUN / out-of-scope

1. **TC-0201..TC-0205** — Data Owner package NOT RECEIVED; no mappings invented; synthetic disposable fixtures only.
2. **TC-W4-001 / TAC / TM** — no shared DDL, no provisioning, no route admission, no executable migration staged; disposable CI migration runs only.
3. **AUDIT-008/009 independent closure** — NOT claimed; this wave adds supporting evidence only.
4. **Storage DR / RPO/RTO / backup cadence / retention / RF providers / object storage / key custody** — owner decisions, untouched.
5. **Suspend/close Tenant routes** — not implemented; owner decision required.
6. **Support notification dispatch / read-ack / business-calendar SLA (BL-012)** — deferred.
7. **Authenticated browser acceptance with DESIGN** — NOT RUN by CORE; DESIGN performs its own rerun with the recipes in §4.
8. **Payments / AI provider activation / marketplace** — not activated.
9. **Stage 18 option 2** (tenant-scoped user management permission) — BLOCKED on owner decision.

## 8. Residual risks and next steps

- The stage 18 contract choice (operator-only vs tenant-scoped permission) needs an explicit owner decision (§4 proposal).
- DESIGN should re-run its system suite stages 18/34 against a disposable PostgreSQL fixture (pattern supplied in §4) and return its own evidence.
- Recommended coordinator actions: review the §4 proposals with the owner; register `core/CORE-W1-SAAS-FOUNDATION` / PR #166 in `LIVE_BRANCH_REGISTRY.md` (the agent did not edit shared registers); schedule independent AUDIT-008/009 review; optionally apply the one-line `core-hosted-e2e.yml` push-trigger addition for this branch or grant the connector `workflows` permission.
- If main or Coordination moves, revalidate before reusing this handoff's conclusions (no PASS carried across SHAs).

## 9. Safety statement

No merge, rebase, cherry-pick, force-push, main change, deployment, production/staging DDL, shared-DB operation, route cutover, payment/provider activation or any irreversible action was performed. PR #136/#137 untouched. DESIGN branch/tests untouched. No security check, test or CI gate weakened. PR #166 remains OPEN / NOT MERGED; merge is a separate owner decision.
