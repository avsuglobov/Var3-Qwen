# DESIGN — PR #137 browser acceptance & manual-review handoff

**Task ID:** DESIGN-PR137-BROWSER-ACCEPTANCE-AND-MANUAL-REVIEW-20261229  
**Repository:** `avsuglobov/Var3-Qwen`  
**Prepared:** 2026-12-29 (UTC)  
**Status:** **AUTOMATED ACCEPTANCE PASS / HUMAN REVIEW NOT RUN / SCOPE REVIEW REQUIRED**  
**Role:** DESIGN — evidence publication only; this handoff does not authorize PR changes, merge, or deployment.

## 1. Start baseline and source refs

| Ref | Exact value |
|---|---|
| Coordination HEAD before this docs-only publication | `42b751915e1e2748b95a5ce427d3ca60ba0963b4` |
| Coordination tree at start | `0b2c94a36d4198255ce5098beee4ad4d4b219e70` |
| Product main | `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` |
| PR | [#137](https://github.com/avsuglobov/Var3-Qwen/pull/137), OPEN / NOT MERGED |
| PR head branch | `design/UI-002-skip-link-focus` |
| PR head SHA checked | `8ac1205917a4668d62b05c056d151cf6f22bd31d` |
| PR base | `main@3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` |
| PR mergeable | GitHub reported `true` at inspection |

PR head SHA was checked live before evidence review. All three Actions runs below identify the same exact PR head SHA. No test result from an earlier SHA is used as evidence for this handoff.

## 2. Coordination instructions and approvals

Read from the live `Coordination` branch before publication:
- `docs/coordination/AGENT_MANDATORY_GATE.md`
- `docs/coordination/MASTER_DEVELOPMENT_ROADMAP.md`
- `docs/coordination/PROJECT_NEXT_STEPS.md`
- `docs/coordination/BRANCH_SYNC_MATRIX.md`
- `docs/coordination/README.md`
- `docs/coordination/WORKSTREAMS.md`
- `docs/coordination/HANDOFF_REGISTER.md`
- `docs/coordination/DECISIONS.md`
- `docs/coordination/BLOCKERS.md`
- `docs/coordination/INTEGRATION_STATUS.md`
- `docs/coordination/INTEGRATION_CONTRACTS.md`
- `docs/coordination/BASELINE.md`
- `docs/coordination/MIGRATION_REGISTER.md`
- `docs/coordination/LIVE_BRANCH_REGISTRY.md`
- `docs/coordination/OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md`
- `docs/coordination/handoffs/inbox/CORE-W1-DESIGN-INTEGRATION-PR137-HANDOFF-20261229.md`
- Prior DESIGN PR #137 finalization and browser-acceptance handoffs.

Owner decision scope is limited to UI-002: skip-link and visible keyboard focus. UI-003, unrelated product/backend/payment changes, merge and deployment are not authorized. The current PR diff must therefore be reviewed for scope independently of green CI.

## 3. GitHub Actions — exact SHA evidence

All runs are existing PR-triggered workflow runs (run attempt 1); this task did not dispatch, rerun, create, delete, or edit workflows.

| Workflow | Run ID / link | Event | Head SHA | Result |
|---|---|---|---|---|
| CI | [52417355544](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52417355544) | pull_request | `8ac1205917a4668d62b05c056d151cf6f22bd31d` | **SUCCESS — 11/11 jobs** |
| CORE hosted end-to-end | [52417362874](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52417362874) | pull_request | same | **SUCCESS — 7/7 jobs** |
| W-0.1 Migrations | [52417363000](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52417363000) | pull_request | same | **SUCCESS — 2/2 jobs** |

### CI run 52417355544 — 11/11 SUCCESS

| Job ID | Job | Conclusion |
|---:|---|---|
| 162144254333 | UI Operations E2E | SUCCESS |
| 162144254621 | W-4 entitlement outbox/projection — PostgreSQL 16 | SUCCESS |
| 162144254642 | Full UI Audit P1a–P5 + Accessibility / full | SUCCESS |
| 162144254681 | UI Shell E2E (isolated file store) | SUCCESS |
| 162144254685 | Security E2E — Rr4b | SUCCESS |
| 162144254777 | W-4 entitlement outbox/projection — PostgreSQL 17 | SUCCESS |
| 162144254780 | Security E2E — Rr4 | SUCCESS |
| 162144254818 | Security E2E — Rr5 | SUCCESS |
| 162144254831 | Quality, tests (PostgreSQL), eval:ai, production build | SUCCESS |
| 162144254913 | Complete UI E2E regression suite (remaining suites) | SUCCESS |
| 162154214422 | Required UI + Security aggregate gate | SUCCESS |

### CORE hosted end-to-end run 52417362874 — 7/7 SUCCESS

| Job ID | Job | Conclusion |
|---:|---|---|
| 162144277293 | Typecheck lint colors production build | SUCCESS |
| 162144277727 | Tenant acceptance PostgreSQL 17 | SUCCESS |
| 162144277847 | TypeScript Compiler API AST and call graph | SUCCESS |
| 162144277889 | Tenant acceptance PostgreSQL 16 | SUCCESS |
| 162144278008 | Real-HTTP Tenant acceptance PostgreSQL 17 | SUCCESS |
| 162144278039 | Real-HTTP Tenant acceptance PostgreSQL 16 | SUCCESS |
| 162145290706 | Required CORE gate (no skipped mandatory jobs) | SUCCESS |

### W-0.1 Migrations run 52417363000 — 2/2 SUCCESS

| Job ID | Job | Conclusion |
|---:|---|---|
| 162144278084 | Migrations + integration tests PostgreSQL 16 | SUCCESS |
| 162144278458 | Migrations + integration tests PostgreSQL 17 | SUCCESS |

## 4. Automated browser acceptance — PASS

**Command/workflow:** Shell E2E job in run 52417355544, job 162144254681.  
**Observed terminal output:** `E2E: все проверки пройдены (139)` — **139/139 PASS**.  
**Exact checkout:** `8ac1205917a4668d62b05c056d151cf6f22bd31d`.

### UI-002 keyboard/focus matrix

- Theme: light and dark.
- Viewport: 375×800, 768×900, 1440×900.
- Reduced motion: `no-preference` and `reduce`.
- First Tab: skip-link receives focus and is visibly rendered in viewport.
- Focus treatment: `:focus-visible`, 2px solid outline, theme-correct outline color.
- Enter: activates skip-link and moves focus to `main#main` (`tabIndex=-1`).
- Subsequent Tab and Shift+Tab: visible focus ring remains.
- Forced-colors check: skip-link remains visibly focusable; exactly one `main#main` target at 720×450.

### Additional automated shell/accessibility checks recorded in the acceptance run

- Responsive shell coverage: 16 routes in light/dark themes at 1280/1440/1920 widths; no horizontal overflow.
- Additional mobile 390px and tablet 768px layout checks.
- WCAG AA contrast probe passed.
- Cyrillic font glyph checks passed.
- Browser console/hydration check reports no errors or warnings.
- The CI log also contains Node runtime deprecation notices (`punycode`, legacy `url.parse()`); these are runner/runtime warnings, not browser-console errors.

This is automated Playwright/CI evidence. It is not a human keyboard or assistive-technology review.

## 5. Logs, screenshots, traces and artifact integrity

### Primary GitHub Actions artifact

- Workflow run: [52417355544](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52417355544)
- Shell job log: [job 162144254681](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52417355544/job/162144254681)
- Artifact: **shell-e2e-52417355544-1**
- Artifact ID: `18100099611`
- [GitHub artifact page](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52417355544/artifacts/18100099611)
- [GitHub artifact ZIP API endpoint](https://api.github.com/repos/avsuglobov/Var3-Qwen/actions/artifacts/18100099611/zip)
- Size reported by GitHub: 122,694,376 bytes; unexpired at inspection; expiration 2027-03-29.
- GitHub artifact digest: `sha256:d93f5aca60f17902acc3ee6dbc0c213a2ebac7b593c641a82e578853188bfe4a`.
- Downloaded ZIP SHA-256 independently computed: same value, exact match.

The artifact link opens/downloads the ZIP archive, not a direct standalone URL to an individual member. The archive was downloaded and its directory listing and member hashes checked. Exact member names:

| File inside artifact ZIP | Uncompressed bytes | SHA-256 |
|---|---:|---|
| `shell-final.png` | 106,143 | `4ee01ed137ae1cb844a9a9f705bacfb52d0103381e96f1936d9da160ad47662b` |
| `shell-trace.zip` | 92,955,999 | `1719a05f5597f3c9c301fec2731a1a0f99ccf980ff59cd8c7bc8f8790b415407` |
| `videos/page@b41c4c3ddc80eb0542fc79f61d377aa5.webm` | 31,457,280 | `59183fb5ec48d81b668b844e5e5f77f9f1fdcb9c8c19e9c2f4020b41b482a602` |
| `shell-server.log` | 256 | `891b78c4aee41802fec4df55f813cad4f0e8cdb4058d22931417cf7679efdcab` |

The trace archive was inspected; it contains 1,800 screencast frames and 1,139 frame snapshots. The WebM recording is present in the original GitHub artifact. The small server log is deliberately not reproduced in this handoff or the sanitized evidence bundle because it contains an ephemeral bootstrap/setup code. Its hash is recorded above for integrity reference.

**Artifact-link verification boundary:** the GitHub artifact page/API URL was verified against artifact ID, run ID, name, size, expiration and digest; the downloaded archive digest matches GitHub's SHA-256; archive members and individual hashes were verified locally. GitHub does not expose separate immutable URLs for files inside this ZIP, so member paths are stated explicitly rather than represented as direct-file links.

## 6. PR diff and scope violation — coordinator decision required

Live PR diff contains **24 files**, not the two files still described in the PR body:

```text
.github/workflows/ci.yml
.github/workflows/ui-audit.yml
docs/audits/PR137-DESIGN-POLISH-AND-FULL-TESTS-120-STAGES-20261228.md
docs/audits/PR137-UI-REMEDIATION-CORE-DEPENDENCIES-AND-REGRESSION-20261228.md
web/app/pay/[id]/page.tsx
web/components/layout/sidebar-bottom.tsx
web/e2e/agents.check.mjs
web/e2e/api.check.mjs
web/e2e/clean-start.check.mjs
web/e2e/dialogs.check.mjs
web/e2e/documents.check.mjs
web/e2e/lib/contrast-probe.mjs
web/e2e/lib/harness.mjs
web/e2e/lib/standalone.mjs
web/e2e/ops.check.mjs
web/e2e/overview.check.mjs
web/e2e/security-r4.check.mjs
web/e2e/security-r4b.check.mjs
web/e2e/security-r5.check.mjs
web/e2e/shell.check.mjs
web/e2e/system.check.mjs
web/lib/server/billing.ts
web/styles/globals.css
web/tests/pay-page-methods.test.ts
```

Out-of-scope concerns against the owner-approved UI-002-only boundary:
1. Payment/billing product/runtime changes: `web/app/pay/[id]/page.tsx`, `web/lib/server/billing.ts`, `web/tests/pay-page-methods.test.ts`.
2. Workflow definition changes present in the PR diff: `.github/workflows/ci.yml` and `.github/workflows/ui-audit.yml`. This statement concerns the existing PR diff only; this task did not modify workflows or triggers.
3. Additional sidebar, broad E2E, audit-document and test-harness changes need coordinator attribution/scope review; do not assume green checks grant approval.
4. PR body is stale: it describes HEAD `0e71e004...`, two files, no API/backend/config/workflow changes and browser acceptance NOT RUN. Current PR head is `8ac12059...`, diff is 24 files, and browser automation is now PASS. PR body was not edited.

No scope violations were fixed, reverted, split or otherwise changed during this handoff. The coordinator/owner must decide disposition before acceptance/merge.

## 7. Manual review and NOT RUN register

### Automated vs human evidence

| Check | Status | Evidence / qualification |
|---|---|---|
| Playwright Shell E2E 139 checks | **PASS — automated** | Exact-SHA CI job 162144254681 |
| Tab/Shift+Tab/Enter interaction assertions | **PASS — automated** | Playwright assertions in shell E2E |
| Theme/viewport/reduced-motion matrix | **PASS — automated** | 2 themes × 3 viewport sizes × 2 motion preferences |
| Forced-colors focus visibility | **PASS — automated** | 720×450 test |
| Responsive overflow and contrast probes | **PASS — automated** | CI Shell E2E |
| Human manual Tab / Shift+Tab / Enter on a real browser/device | **NOT RUN** | No human-operated session recorded |
| Human visual assessment of focus styling/transitions | **NOT RUN** | Screenshot is evidence for reviewer, not human sign-off |
| Real screen-reader pass (NVDA / VoiceOver / Narrator) | **NOT RUN** | Automated browser tests do not substitute |
| Physical mobile-device acceptance | **NOT RUN** | Emulated/responsive viewport only |
| Coordinator review of current 24-file PR scope | **NOT RUN** | Requested as next action |
| Owner acceptance | **NOT RUN** | No owner approval is inferred |
| Merge / deployment | **NOT RUN — prohibited** | No authorization; PR remains open |

### Environment limitations

- Evidence is from GitHub-hosted Actions/Playwright on the exact PR SHA.
- This task had GitHub API/Actions evidence access and downloaded the original artifact for integrity inspection.
- No human-operated physical device or assistive-technology session was available/recorded.
- No local independent browser acceptance was performed in this publication step; do not describe the CI result as a separate local/manual pass.

## 8. Defects, residual risks and next decision

- No failing job or failed assertion was observed in the three exact-SHA workflow runs.
- The automated suite's success does not resolve scope governance.
- The payment/billing and workflow-definition changes are material scope discrepancies against the owner-approved UI-002-only task.
- PR metadata/body is materially stale and should be reconciled by the authorized owner/maintainer after scope disposition.
- Human keyboard, screen-reader, visual and physical-device acceptance remains outstanding.
- The PR remains OPEN / NOT MERGED. Do not merge, deploy, edit product code, edit the PR branch, or alter workflows/settings as part of this handoff.

**Requested coordinator actions:** review attribution and authorization for the 24-file diff (especially billing/payment and workflow files); decide whether the unrelated work must be separated or otherwise explicitly approved; arrange a human keyboard and screen-reader review; then refresh PR description and record owner acceptance separately. No action above is performed by this handoff author.

## 9. Publication action and safety boundary

- Intended publication is a single new Markdown file in `docs/coordination/handoffs/inbox/` on `Coordination`; no shared registers are edited.
- No product source, tests, PR branch, workflow file, workflow trigger, secrets, branch protection, database or deployment target is modified by this publication.
- No workflow was manually dispatched or rerun. Any push-triggered CI caused by this docs-only Coordination commit is automatic platform behavior, not a manual workflow operation.
- No PR merge, deployment, rebase, force-push or changes to `main` were performed.
- The containing commit SHA and post-write fetch verification are recorded in the agent's completion response after GitHub confirms the ref and file contents.
