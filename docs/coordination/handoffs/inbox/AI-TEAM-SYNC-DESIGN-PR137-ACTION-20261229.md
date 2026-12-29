# AI team synchronization + DESIGN PR #137 execution checkpoint

**Task ID:** AI-TEAM-SYNC-DESIGN-PR137-20261229  
**Date:** 2026-12-29 (UTC+07)  
**Repository:** `avsuglobov/Var3-Qwen`  
**Status:** SYNC PUBLISHED / DESIGN EXECUTION PARTIAL — PR #137 ACCEPTANCE BLOCKED  
**Purpose:** establish one live checkpoint for CORE, DESIGN, coordinator and independent audit; explicitly retain the latest DESIGN assignment as active work, not as completed work.

## 1. Live refs verified before this publication

| Ref | Live value | Interpretation |
|---|---|---|
| `main` | `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` | Product baseline; unchanged by this task |
| `Coordination` before publication | `8bda319ccefd3e602db96c3a9eea30d0ccab0aa1` | Source of instructions and decisions |
| PR #137 base | `main@3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` | Exact PR base |
| PR #137 head branch | `design/UI-002-skip-link-focus` |
| PR #137 head | `d38407f3c8e03b5cfd3fcddfd318354b06c1244b` | Exact live branch/PR head |
| PR #137 state | OPEN / NOT MERGED | No merge or deployment performed |

Live GitHub compare `main...design/UI-002-skip-link-focus`: 67 commits ahead, 0 behind, 21 changed files. The compare is based on the exact refs above.

## 2. Source-of-truth and operating protocol

1. **Coordination = work authority.** Tasks, scope, priority, owner decisions, blockers, contracts and handoffs are read from the current live `Coordination` HEAD. Historical prompts/handoffs are context only where not superseded.
2. **main = product truth.** Product behavior is not considered current based on a task branch or a handoff. Every task records exact main SHA and task SHA.
3. **Task branch / PR = implementation.** One task, one bounded scope, one branch and one PR. No agent silently expands scope or repurposes another task's branch.
4. **Actions = automated evidence.** Every result is tied to exact head SHA, workflow run, job and artifact. A green run does not approve unrelated code/workflow changes and does not replace manual acceptance.
5. **Independent audit / coordinator = acceptance.** Implemented, tested, verified and owner-accepted are distinct states. No agent self-accepts its own work.
6. Every agent must pass `AGENT_MANDATORY_GATE.md`, read `LIVE_BRANCH_REGISTRY.md`, all mandatory coordination documents and the latest task-specific handoff before any analysis or action. Record start SHA and blockers.
7. Every completed stage publishes a unique handoff in `docs/coordination/handoffs/inbox/`. Agents do not edit shared registers; the coordinator updates them after review.
8. No merge, deployment, force-push, rebase, cherry-pick, workflow-definition changes, migration or production/shared-data action without the exact separate owner approval required by current policy.

## 3. Latest DESIGN assignment — MUST REMAIN ACTIVE

The latest user instruction to DESIGN is to continue correcting PR #137 so the actual diff matches the declared UI-002 task: remove unrelated payment/billing and workflow changes while preserving the authorized skip-link/focus implementation and its evidence. Do not lose this assignment when switching chats or agents.

### Authorized scope

The current owner decision `OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md`, §5, authorizes only UI-002: skip-link visibility and keyboard focus visibility, preserving the App Shell. UI-003 is diagnostic-only. One PR, no merge/deployment. No unrelated payment/billing, general product UI, API/backend, database or workflow changes are authorized by that decision.

### Current exact-diff disposition

| Item | Current evidence | Status |
|---|---|---|
| Payment/billing contamination | Latest PR compare no longer includes `web/app/pay/[id]/page.tsx`, `web/lib/server/billing.ts` or `web/tests/pay-page-methods.test.ts`; prior remediation restored payment files to main and removed the payment test | **PASS — removed from diff** |
| Workflow definitions | `.github/workflows/ci.yml` (+352/-17) and `.github/workflows/ui-audit.yml` (+47/-19) remain changed | **FAIL — scope violation remains** |
| WorkspaceSwitcher | `web/components/layout/sidebar-bottom.tsx` remains changed (+10/-1); this is not part of narrow skip-link/focus UI-002 | **OUT OF SCOPE — disposition required** |
| Broad E2E changes | Multiple non-shell suites and harness files remain changed; `web/e2e/shell.check.mjs` has the directly relevant UI-002 acceptance | **SCOPE REVIEW REQUIRED** |
| UI-002 CSS | `web/styles/globals.css` remains changed | **IN SCOPE — review exact behavior** |
| Audit documents | Two PR audit documents remain in compare | **DOCUMENTATION — coordinator to decide whether needed in this PR** |

The earlier DESIGN remediation handoff records that restoring the workflow files to baseline would itself edit workflow definitions, which was prohibited by the task instructions, and rewriting history was also prohibited. Therefore the agent did not revert or rewrite those files. This is a genuine policy conflict, not a completed correction. Do not bypass it by force-push, rebase, cherry-pick, deleting commits or editing workflow YAML. **Coordinator/owner must explicitly choose a permitted disposition before PR #137 can be called scope-clean.**

The current branch history is preserved. No product files or PR metadata were changed by this synchronization publication.

### DESIGN execution order from this checkpoint

1. Re-run the mandatory gate from live Coordination and verify exact main / PR / branch / Actions refs before every new change.
2. Keep the payment/billing remediation intact; verify those paths remain absent from the live compare.
3. Do not claim workflow scope is fixed. Request a coordinator/owner decision on the conflict: workflow edits are present but this task's policy forbids editing workflow definitions and history rewriting. No workaround is authorized in this handoff.
4. Coordinator must decide the WorkspaceSwitcher and broad E2E/harness additions. Keep UI-002's skip-link implementation and focused shell tests separable in the review narrative; do not silently broaden UI-002.
5. Do not make additional changes to the PR until the exact permitted path for the workflow conflict and out-of-scope files is recorded. Any newly authorized work must remain on the existing PR branch unless the owner explicitly revises the one-branch/one-PR decision.
6. After an authorized correction, rerun exact-SHA checks and publish a new handoff. Obtain human keyboard and screen-reader review; automated Playwright success alone is not human acceptance.
7. Leave PR open. No merge/deploy.

## 4. Automated evidence on the current PR head

The previous independent live revalidation of head `d38407f3c8e03b5cfd3fcddfd318354b06c1244b` observed:

- CI run [52455583806](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52455583806): **11/11 jobs SUCCESS**.
- CORE hosted E2E run [52455590302](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52455590302): **7/7 jobs SUCCESS**, including Tenant real-HTTP acceptance PG16/PG17.
- W-0.1 migrations run [52455590296](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52455590296): **2/2 jobs SUCCESS**.

Qualification: these automated results do not authorize the workflow diffs, do not prove all accessibility findings are clean, and do not replace manual review. Full audit findings artifacts were not independently interpreted as a complete final report in this synchronization step. Human-operated Tab/Shift+Tab/Enter, physical device and screen-reader acceptance remain **NOT RUN / NOT CONFIRMED**. Owner acceptance remains **NOT RUN**.

## 5. Separate CORE track — do not conflate with DESIGN

CORE task branch and AUDIT-008/009 runtime remediation are independent of PR #137. CORE results must be reported against their own exact commit SHA, workflow runs and disposable test database safety evidence. Do not treat PR #137's CORE workflow success as proof of CORE's target-main baseline acceptance or as closure of AUDIT-008/009. The last observed CORE workflow activity was still in progress on later CORE branch SHAs; re-fetch before reporting any conclusion.

## 6. Acceptance state at this checkpoint

- Coordination source-of-truth protocol: **PUBLISHED**.
- Live main/Coordination/PR refs: **VERIFIED before publication**.
- Payment/billing contamination in PR #137: **PASS — absent from current diff**.
- UI-002 automated checks on exact PR SHA: **PASS — see run IDs above**.
- Workflow scope compliance: **FAIL / BLOCKED — unresolved owner-policy conflict**.
- WorkspaceSwitcher / broad E2E scope: **NOT ACCEPTED — coordinator decision required**.
- Manual accessibility acceptance: **NOT RUN**.
- Owner acceptance / merge / deployment: **NOT RUN**.
- Overall PR #137 acceptance: **BLOCKED**.

## 7. Immediate next action

Coordinator: publish an explicit decision on the workflow-diff conflict and on the WorkspaceSwitcher/broad E2E additions. DESIGN must not invent authority or claim the PR is clean until that decision is resolved and the exact resulting diff is re-reviewed.
