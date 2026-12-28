# DESIGN PR #137 — GitHub Actions End-to-End Test and Remediation Handoff

**Task ID:** DESIGN-PR137-GHA-120-20261228  
**Date:** 2026-12-28  
**Status:** IN PROGRESS — baseline recorded before product-branch changes  
**Target:** PR #137, `design/UI-002-skip-link-focus`  
**Scope authority:** owner request to execute the 120-stage prompt, including test/fixture/UI-workflow remediation on the existing PR branch; no merge/deploy.

## 1. Start baseline (before any product-branch mutation)

| Ref / object | Exact live value |
|---|---|
| Coordination HEAD | `81f954e2b2b9b7b2a4f376516381b2d6b1d7c9a3` |
| main HEAD | `bf9391cc7f2c772fd0f2587098a0793fb3f18394` |
| PR #137 branch HEAD | `400b05fc196badbc473d77c95d5341b6069433db` |
| PR #137 base metadata SHA | `a31262264c97db5b0fa04ea3b80563a5a239b660` |
| PR #137 state | OPEN / NOT MERGED / NOT DRAFT |
| PR #137 mergeable state | `mergeable=true`, `mergeable_state=unstable` |
| Prompt blob | `e6af49cd3089089f71aab198b9001c213a0b3075` |
| Mandatory gate blob | `[recorded from live Coordination fetch]` |
| PR prior GitHub-native handoff blob | `7e3947ba107b0e44fe4021c5435d2cb9f6d2aecc` |
| PR prior remediation handoff | `DESIGN-PR137-END-TO-END-REMEDIATION-AND-ALL-TESTS-PASS-HANDOFF-20261228.md` |

Live branch registry is a dated snapshot and conflicts with some later PR state; direct GitHub refs and current owner prompt govern this task. Existing PR branch is already present and is explicitly named as the continuation target in the new prompt. No new branch is created.

## 2. Required governance and prior evidence reviewed

Read from live Coordination:
- `AGENT_MANDATORY_GATE.md`, `LIVE_BRANCH_REGISTRY.md`, `MASTER_DEVELOPMENT_ROADMAP.md`, `PROJECT_NEXT_STEPS.md`, `BLOCKERS.md`;
- `BRANCH_SYNC_MATRIX.md`, `README.md`, `WORKSTREAMS.md`, `HANDOFF_REGISTER.md`, `DECISIONS.md`, `INTEGRATION_STATUS.md`, `INTEGRATION_CONTRACTS.md`, `BASELINE.md`, `MIGRATION_REGISTER.md`;
- `OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md`;
- prior PR #137 remediation, GitHub-native verification, patch proposal and live forensic handoffs.

New task prompt explicitly authorizes scoped changes to UI/Shell tests, fixtures, accessibility tests and workflows on the existing PR branch, while preserving all assertions and mandatory checks. The task continues to prohibit changes to main/Coordination product code, merge, close, deploy, secrets, environments, repository settings, rulesets and branch protection.

## 3. Initial known failures (exact head 400b05f...)

- Shell E2E: FAILURE; three reported assertions: Cyrillic font loading method, stale Beta badge expectation on /team, and Search with no deterministic synthetic record.
- UI-002 keyboard matrix: 48/48 PASS within Shell.
- Security R4/R4b/R5: SKIPPED because Shell failure occurs earlier in the same job.
- UI Audit: P1 only; full P1a/P1b/P2/P3/P4/P5 and a11y skipped.
- PG16/PG17 entitlement/migration jobs: prior SUCCESS, but not a substitute for the missing UI/security gates.

## 4. Initial scope and safety plan

- All npm/build/browser/test execution must happen only on GitHub-hosted Actions runners.
- Every run must be tied to the exact PR head SHA and use committed lockfile, Node 22.x and lockfile-matched Playwright.
- Preserve PR #137 history; no reset/rebase/cherry-pick/force-push.
- No changes to product API, DB schema, migrations, backend authorization or production semantics.
- Synthetic data only. Any database-backed accessibility workflow must use its own ephemeral PostgreSQL service, never shared/remote/staging/production data.
- Keep Shell, Security and UI Audit independent; aggregate acceptance must fail closed on missing/skipped/failed mandatory jobs.
- Manual screen-reader review cannot be claimed from axe/Playwright; report separately.
- Stop at a precisely evidenced external blocker if required GitHub Actions execution or access is unavailable.

## 5. Initial verification boundary

At the time this baseline was recorded, no product-branch file, test, workflow, PR metadata, main ref, secret, setting or environment had been modified by this task. No workflow was dispatched or rerun yet.
