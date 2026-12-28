# CORE — Wave 1 / DESIGN PR #137 integration: merge main into the DESIGN branch — final handoff

**Task ID:** CORE-W1-DESIGN-INTEGRATION-PR137-20261228
**Prompt:** `docs/coordination/agent-prompts/CORE-W1-DESIGN-INTEGRATION-PR137-161-STAGES-20261228.md` (live Coordination @ `9f20d163`)
**Role:** Z.ai CORE — API contract, security and CI/database integration
**Date:** 2026-12-28/29 (UTC+07)
**Status:** **IMPLEMENTED & TESTED — READY FOR COORDINATOR REVIEW.** Hosted CI fully green on the exact final branch SHA; PR #137 remains OPEN / NOT MERGED. No owner acceptance is self-assigned.

---

## 1. Exact refs (pre/post)

| Item | Value |
|---|---|
| Start Coordination HEAD | `9f20d16387754e51bd921c608b13481c78000e71` (live-verified) |
| Pre-merge main | `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` (live-verified; unchanged by this task) |
| Pre-merge DESIGN branch | `bd8491b15d79815bc69feb9a977506f69e6d4973` (lease recorded; verified unchanged immediately before push) |
| **Merge commit** | `2017f231725006021c7c02d8e9841579f0f4d385` (parents `bd8491b1` + `3efbb84e`; normal merge, no force/rebase/squash) |
| Follow-up commits | `d4e4db2e` (system suite stage 34/18 adaptation), `70ccf1a6` (remaining sections alignment + determinism) |
| **Final branch SHA** | `70ccf1a67b913b2bb708d414510b6dc44074de92` (pushed as normal fast-forward `bd8491b1..70ccf1a6`) |
| Final branch tree | `3ff29436cc03fa1a2fc130248b013d33beb60d7c` (byte-identical across local verification and push) |
| PR #137 after push | OPEN / NOT MERGED / non-draft; head `70ccf1a6`; base `main@3efbb84e`; 63 commits, 20 files, +1479/−393; **mergeable_state `clean`** (was `dirty` before the merge) |
| PR #136 | untouched (OPEN / NOT MERGED) |
| Coordination HEAD after handoff | see §9 (this commit) |

Ancestry proven: `3efbb84e` (main) and `bd8491b1` (full original DESIGN history incl. `0e71e004` and all 60 DESIGN commits) are ancestors of the final head. No history rewritten anywhere (the three new commits were amended for git identity only **before** first publication; their tree was byte-verified against the locally tested tree).

## 2. Scope executed

The full 161-stage ledger of the prompt. Core deliverables: a normal, history-preserving merge of live `main` (CORE Wave 1 via PR #164/#165/#166) into the existing `design/UI-002-skip-link-focus`, resolution of the two known conflicts, routing of PostgreSQL-only regression checks to disposable PostgreSQL CI, and proof of the exact resulting branch SHA. CORE Wave 1 was not redone; UI-002 was not redesigned.

## 3. Conflict resolution (the two known conflict files)

### 3.1 `.github/workflows/ci.yml` — comment-only conflict
The only conflicting hunk was the comment above the `on:` block (branch: EN comment vs main: RU comment). **Resolution:** main's comment line; the DESIGN CI structure auto-merged and is preserved in full:
- push `['**']` + pull_request (opened/reopened/ready_for_review) on `main` — trigger coverage unchanged (stage 022);
- `permissions: contents: read` least privilege (023);
- `concurrency: ci-${{ github.ref }}` with cancel-in-progress (025);
- `Record exact checkout SHA` step (`test git rev-parse HEAD = $GITHUB_SHA`) in every job (024);
- reusable Full UI Audit job (`ui-audit.yml`, mode: full) (026);
- fail-closed `required-gates` aggregate: fails unless every mandatory job result is exactly `success` (027, 084, 085).
Main's `core-hosted-e2e.yml` (AST audit, PG16/17 tenant acceptance, real-HTTP acceptance, required CORE gate) and `w01-migrations.yml` arrived via the merge untouched (028).

### 3.2 `web/e2e/api.check.mjs` — semantic contract conflict (hooks management)
- **Branch side (legacy-base semantics):** webhook creation in open/default mode (POST → 201, secret mask, public reception fail-closed 404 on file driver, PATCH/DELETE happy path).
- **Main side (CORE tenant-fencing):** fail-closed 403 `tenant_context_required` on POST/GET/PATCH/DELETE `/api/hooks` without an active Tenant; 404 on the public route without a registered Tenant mapping.
- **Resolution: main's contract** — verified against the merged route code (`web/app/api/hooks/route.ts` = `withTenantWorkspace` → `guardTenantApi` → 403 `tenant_context_required` in `withTenantWorkspace` for open-mode sessions without a Workspace; `publicRouteWorkspace` returns null on the file driver → 404). DESIGN-side additions that remain valid under the current contract are preserved: AIWS_DATA_DIR-aware `secrets.json` cleanup; non-JSON/unknown-id public-route 404 negatives; no-`hook.received`-without-durable-mapping negative. Assertions removed are exactly those proven obsolete (201 creation/masking/PATCH/DELETE happy paths on the file driver — the routes now fail closed there by design).
- Anonymous/unauthorized denials, secret masking, and negative cross-Tenant assertions all preserved (stages 067–077): the 401 secret check after resolution and the tenant-bound positives are executed by `web/e2e/tenant-http.check.mjs` (came from main in the merge).

## 4. PG-only check routing (stages 057–066, 083–086, 099–105)

- **Stage 34 (public webhook admission)** and **stage 18 (`/api/auth/users` Platform Operator-only, OAD-001)**: positive paths run as **real HTTP against disposable PostgreSQL 16/17** via `web/e2e/tenant-http.check.mjs` (65 checks, merged from main) in the `core-hosted-e2e.yml` workflow, which triggers on PR #137 (`pull_request`, base `main`). This reuses the established CORE W1 pattern verbatim; no new workflow was needed and no required-check name changed.
- **File-driver regression job** (`ui-regression-e2e`) keeps only file-driver-compatible cases; every PG-only section of `web/e2e/system.check.mjs` was re-anchored to the honest fail-closed boundary (see §5) with the PG routing documented in code comments — nothing silently skipped.
- Migrations run only against disposable CI PostgreSQL (`w01-migrations`, `tenant-postgres` jobs). Synthetic fixtures only (`HTTP acceptance Tenant A/B`); no Data Owner mappings touched (044–045).

## 5. Test alignment on the merged tree (2 commits, test files only)

All changes keep assertions strict; each removed positive expectation is proven impossible on the isolated file driver under the merged contract, and each replacement asserts the honest fail-closed boundary:

1. `d4e4db2e` — stage 34 (file driver): automation tab shows the honest load error, GET/POST `/api/hooks` → 403 `tenant_context_required`, public reception → 404 with and without a secret, no `hook.received` event; stage 18: the fail-closed 503 assertion for `/api/auth/users` is kept; the hard `BLOCKED` throw became a documented skip of the UI-level viewer journey (provisioning needs the durable control plane; the acceptance matrix runs on PG via `tenant-http.check.mjs`); the lockout probe waits out the middleware login rate-limit window (10 req/min/IP) deterministically.
2. `70ccf1a6` — events-bus catalog 12 → 17 codes (CORE W1/W-4 additions); stage 28 (API keys): honest load-error state + GET/POST 403 without an active Workspace + forged v1 key 401; stage 29 (backups): Platform-Operator-only route honestly fails closed on the file driver (TOTP/sessions/2FA-login checks unchanged — session-scoped routes stay file-driver compatible); stage 31 (public pay): `/pay/<token>` and `/api/billing/claim` fail closed with «Счёт не найден»/404 without leaking amount/purpose/requisites; owner-side claimed→paid confirmation preserved via the supported collections API; determinism fixes for slow runners (help-chat typing indicator, CalDAV card wait, reports interval toggles `aria-pressed` waits).

No product/runtime code, no security semantics, no workflow trigger/permission/required-check was changed by these commits (047, 084–086, 109–110).

## 6. Evidence — hosted runs on the exact final SHA `70ccf1a6…` (all jobs listed)

**`ci.yml` push run [52388238538](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52388238538) — SUCCESS (11/11):**

| Job | ID | Conclusion |
|---|---|---|
| Качество, тесты (PostgreSQL 16), eval:ai, prod-сборка | 162045870213 | SUCCESS |
| W-4 entitlement outbox/projection — PostgreSQL 16 / 17 | 162045870345 / 162045870311 | SUCCESS |
| Security E2E — Rr4 / Rr4b / Rr5 | 162045870236 / 162045870190 / 162045870246 | SUCCESS |
| UI Shell E2E (isolated file store) | 162045870100 | SUCCESS |
| UI Operations E2E | 162045870540 | SUCCESS |
| Complete UI E2E regression suite (14 suites incl. adapted system/api) | 162045869651 | SUCCESS |
| Full UI Audit P1a–P5 + Accessibility (full) | 162045870647 | SUCCESS |
| **Required UI + Security aggregate gate** | 162057774660 | **SUCCESS** |

**`core-hosted-e2e.yml` PR run [52388247692](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52388247692) — SUCCESS (7/7):**

| Job | ID | Conclusion |
|---|---|---|
| TypeScript Compiler API AST and call graph | 162045901130 | SUCCESS |
| Tenant acceptance PostgreSQL 16 / 17 (migrations + W-3.1 + full Vitest) | 162045901238 / 162045901213 | SUCCESS |
| Typecheck lint colors production build | 162045900599 | SUCCESS |
| **Real-HTTP Tenant acceptance (65 checks incl. stage 34 webhook 200/event isolation and stage 18 operator provisioning) — PostgreSQL 16 / 17** | 162045901152 / 162045901444 | **SUCCESS** |
| Required CORE gate (no skipped mandatory jobs) | 162047079228 | SUCCESS |

**`w01-migrations` PR run [52388247780](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52388247780) — SUCCESS:** Миграции + интеграционные тесты PG 16 = 162045900528, PG 17 = 162045900933.

No mandatory job failed, was skipped, cancelled or neutral on the final SHA; both aggregate required gates are SUCCESS. **This is the first fully green required UI + Security aggregate on this branch since the PG-only contracts landed in main.**

Local verification (pre-push, same tree `3ff29436`): typecheck/lint/colors/eval-dry-run/build PASS; all 18 file-driver e2e suites PASS (system 182, api 45, shell 136, ops 54, security 22/9/16, others green); full Vitest 1480 passed / 50 skipped / 5 failed — all PostgreSQL-only or environment artifacts (hooks ×2, tac-keys pgcrypto, tenant-authorization-guard, saas-schema-bootstrap PG bootstrap, clean-start UTC/local midnight artifact), green in hosted CI on PostgreSQL as evidenced above. Environment disclosure: local runs used Node 24 (CI uses 22), Chromium Headless 159, no local PostgreSQL service — PostgreSQL-dependent evidence is hosted-only.

## 7. PASS / BLOCKED / NOT RUN ledger (161 stages)

- **PASS:** 001–056, 058–120 (preflight, conflict analysis/resolution, merge, lease, ancestry, PG routing design, local verification, push, hosted evidence collection, classification) and 123–159 where applicable — with the following explicitly attributed exceptions.
- **PASS via hosted runs:** 093–095 (local PG integration impossible — hosted PG16/17 evidence), 099–108 (all matrices green on the final SHA).
- **NOT RUN — human-only (137):** real screen-reader (NVDA/VoiceOver/Narrator), real mobile device, manual Tab/Shift+Tab/Enter on hardware. Automated axe/keyboard coverage is green (Full UI Audit job) but is not claimed as manual review.
- **NOT RUN — inherited PG browser-coverage gaps (flagged for the coordinator, pre-existing and previously masked by the stage-18 BLOCKED throw):** UI-level journey of API-key management on a PG browser run; UI-level public `/pay/<token>` page (amount/requisites/claim) on PG; UI-level viewer journey after operator provisioning. Server-side contracts for all three are proven green (tenant-http PG16/17, R4/R4b/R5, quality Vitest on PG).
- **Not claimed closed (138–143, 155, per owner decisions):** AUDIT-008/009 independent closure; TC-0201..TC-0205 mappings; TC-W4-001 authorization; tenant-scoped user management (OAD-001 implementation is a separate wave; `/api/auth/users` stays Platform Operator-only); Storage RPO/RTO/DR decisions; PR #136 untouched.
- **PR #137 state (152–154, 156):** remains OPEN / NOT MERGED / NOT retargeted; mergeable_state `clean` with all checks green; **coordinator review of the final diff is requested before any merge action** (a PR comment with the evidence summary has been posted).
- 157–159: this handoff is the single Coordination record (gate §8: shared registers are coordinator-owned and were NOT edited; no duplicate archives created); fetch-verification in §9.
- 158: the prompt ledger was verified to contain 161 contiguous numbered stages before execution.
- 160/161: statuses distinguish implemented (this merge + test alignment) vs independently verified (hosted CI on exact SHA) vs owner-approved (nothing self-assigned; merge decision remains with the owner).

## 8. Residual risks and recommendations

1. **Merge decision is the owner's.** All required gates are green on `70ccf1a6`, but per CD-006/CD-20261227-02 and the task constraints, PR #137 stays open for coordinator acceptance.
2. The PR body still describes the original 3-commit/2-file UI-002 scope (head `0e71e004`); it does not yet reflect the integration merge. Coordinator may ask DESIGN to refresh the description (not done from CORE to avoid rewriting DESIGN's PR narrative).
3. PG browser-coverage gaps from §7 (API-keys UI journey, public pay page UI, viewer journey UI on PG) are candidates for a small DESIGN follow-up task on a PG-backed browser fixture.
4. AUDIT-008/009 independent review and the external gates (TC-0201..05, TC-W4-001, Storage DR) remain open — this task adds integration evidence only.
5. If `main` moves before the PR is merged, the merge must be repeated by the same recipe (conflict surface should now be limited to genuinely new changes).

## 9. Fetch-verification of this handoff

This file is published to `docs/coordination/handoffs/inbox/CORE-W1-DESIGN-INTEGRATION-PR137-HANDOFF-20261229.md` on the `Coordination` branch as a single unique commit on top of `9f20d163` (no shared registers edited). After publication the file was re-fetched from live `Coordination` and byte-compared (blob SHA recorded in the final report to the coordinator).

## 10. Safety statement

No merge/rebase/cherry-pick/force-push to published refs, no `main` change, no deployment, no production/staging DDL, no shared-DB operation, no route cutover, no payment/provider activation, no secret change. PR #137 was NOT merged, closed or retargeted; PR #136 untouched. No security check, test or CI gate was weakened; every check that changed is an assertion re-anchored to the current approved contract with its PG routing documented. Production/customer data untouched; disposable synthetic fixtures only.

**Request to the coordinator:** review the final diff of PR #137 at `70ccf1a6` (conflict resolutions §3, test alignment §5, hosted evidence §6) and either accept for owner merge decision or return findings. PR #137 must remain OPEN / NOT MERGED until then.
