# DESIGN — PR #137 remediation & repeat acceptance handoff

**Task ID:** DESIGN-PR137-REMEDIATION-AND-REACCEPTANCE-20261229  
**Date:** 2026-12-29 (UTC)  
**Repository:** `avsuglobov/Var3-Qwen`  
**Overall status:** **PARTIAL / BLOCKED — payment scope removed; automated shell acceptance PASS; workflow scope conflict unresolved; two CI jobs still IN PROGRESS; human manual review NOT RUN.**  
**PR:** [#137](https://github.com/avsuglobov/Var3-Qwen/pull/137) — OPEN / NOT MERGED.

## 1. Baseline, instructions and source refs

| Ref | SHA / state |
|---|---|
| Coordination HEAD before this handoff | `f789c6acfdeb27a109dfeef17e81a1fdb8b2d1c8` |
| main | `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` |
| PR branch | `design/UI-002-skip-link-focus` |
| PR branch HEAD before remediation | `8ac1205917a4668d62b05c056d151cf6f22bd31d` |
| PR branch HEAD after remediation | `d38407f3c8e03b5cfd3fcddfd318354b06c1244b` |
| PR base | `main@3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` |
| PR state | OPEN / NOT MERGED |

Read the current Coordination mandatory gate, roadmap, next steps, branch-sync matrix, README, workstreams, handoff register, decisions, blockers, integration status/contracts, baseline, migration register, live branch registry, the prior DESIGN PR #137 acceptance handoff, the CORE W1/PR137 integration handoff, and the newly published CORE AUDIT-008/009 GitHub-hosted recheck handoff.

Owner decision remains narrow: DESIGN is authorized for UI-002 (skip-link and keyboard focus visibility) in this single PR. UI-003 is diagnostic-only. No owner decision authorizes payment/billing feature work or general workflow-definition changes. No merge or deployment is authorized.

The new CORE AUDIT-008/009 handoff does not change DESIGN's scope. It explicitly keeps AUDIT-008/009 INCONCLUSIVE/OPEN and customer-data admission NO-GO; its generic CI evidence is not substituted for the UI-002 acceptance reported here.

## 2. Changes made to the PR branch

Two fast-forward commits were added to the existing PR branch. No force-push, rebase, merge or branch replacement was used.

| Commit | Parent | Change |
|---|---|---|
| [`ab98b28507ba375d7a3532d956c08f1474261dab`](https://github.com/avsuglobov/Var3-Qwen/commit/ab98b28507ba375d7a3532d956c08f1474261dab) | `8ac1205917a4668d62b05c056d151cf6f22bd31d` | Restored payment page and billing module contents to main; removed the payment-specific test file |
| [`d38407f3c8e03b5cfd3fcddfd318354b06c1244b`](https://github.com/avsuglobov/Var3-Qwen/commit/d38407f3c8e03b5cfd3fcddfd318354b06c1244b) | `ab98b28507ba375d7a3532d956c08f1474261dab` | Restored the original executable file modes (100755) for the two baseline files |

Verified final branch contents:
- `web/app/pay/[id]/page.tsx` equals main blob `820f22494604502ff62a4715c87d9359b0081df4`, mode `100755`.
- `web/lib/server/billing.ts` equals main blob `7770ca77e3997ab181fa5605a12f732c3a1a1a79`, mode `100755`.
- `web/tests/pay-page-methods.test.ts` is absent from the PR branch and no longer appears in the main-to-head compare.
- Final PR compare against `main@3efbb84e...` contains **21 files**; the three payment/billing paths above are no longer in the diff.

No payment provider, live billing, payment data, secret, DB or external commercial action was used.

## 3. Workflow-definition scope conflict — BLOCKED

The current PR still changes:
- `.github/workflows/ci.yml`
- `.github/workflows/ui-audit.yml`

The live compare shows substantive diffs in both workflow files. Removing those diffs would require changing the workflow definitions back to the main versions or rewriting the PR's ancestry/history. This task explicitly prohibits editing workflow definitions/triggers, and the Coordination gate prohibits unauthorized history rewriting. Therefore those workflow changes were **not** altered, reverted, deleted or bypassed.

This is an unresolved conflict between the requested outcome (remove unrelated workflow changes from PR #137) and the explicit no-workflow-edit/no-history-rewrite boundary. The task is not complete until the owner/coordinator supplies a permitted way to separate or authorize disposition of these workflow changes. Do not treat successful Actions runs as approval of the workflow diff.

Other non-minimal files remain and require coordinator attribution/scope review: two audit documents, `web/components/layout/sidebar-bottom.tsx`, broad E2E harness/suite changes, and `web/styles/globals.css`. The current 21-file compare is listed below:

```text
.github/workflows/ci.yml
.github/workflows/ui-audit.yml
docs/audits/PR137-DESIGN-POLISH-AND-FULL-TESTS-120-STAGES-20261228.md
docs/audits/PR137-UI-REMEDIATION-CORE-DEPENDENCIES-AND-REGRESSION-20261228.md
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
web/styles/globals.css
```

PR description/body remains stale and still describes the original two-file scope and old HEAD. It was not rewritten in this task.

## 4. GitHub Actions on the final exact SHA

Final tested source SHA for all runs below: `d38407f3c8e03b5cfd3fcddfd318354b06c1244b`. Runs are attempt 1.

| Workflow | Run | Event | Final state observed |
|---|---|---|---|
| CI | [52455583806](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52455583806) | push | **IN PROGRESS** — 8/10 jobs SUCCESS; 2 jobs still IN PROGRESS at last check |
| CORE hosted end-to-end | [52455590302](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52455590302) | pull_request | **SUCCESS — 7/7 jobs** |
| W-0.1 Migrations PG16/PG17 | [52455590296](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52455590296) | pull_request | **SUCCESS — 2/2 jobs** |

### 4.1 CI run 52455583806 — partial completion

| Job ID | Job | Status |
|---:|---|---|
| 162272132376 | Complete UI E2E regression suite (remaining suites) | **IN PROGRESS** |
| 162272132615 | Security E2E — R4 | SUCCESS |
| 162272132749 | Security E2E — R5 | SUCCESS |
| 162272132860 | Quality, tests (PostgreSQL), eval:ai, production build | SUCCESS |
| 162272132903 | W-4 entitlement outbox/projection — PostgreSQL 17 | SUCCESS |
| 162272132908 | UI Shell E2E (isolated file store) | SUCCESS |
| 162272132934 | Security E2E — R4b | SUCCESS |
| 162272132937 | W-4 entitlement outbox/projection — PostgreSQL 16 | SUCCESS |
| 162272132942 | Full UI Audit P1a–P5 + Accessibility / full | **IN PROGRESS** |
| 162272132949 | UI Operations E2E | SUCCESS |

The run was still IN PROGRESS when this handoff was prepared. Do not report the overall CI workflow or aggregate gate as PASS. The two remaining jobs had no retrievable completed logs yet; their log endpoint returned GitHub BlobNotFound while the jobs were still running. This is recorded as **BLOCKED / IN PROGRESS**, not as a failure or a pass.

### 4.2 Automated UI-002 browser acceptance — PASS

Shell job: [162272132908](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52455583806/job/162272132908). The hosted Playwright job ran `npm run e2e:shell` against the exact final SHA and reported:

`E2E: все проверки пройдены (139)` — **139/139 PASS**.

Verified by automated assertions:
- First Tab reveals and focuses the skip link.
- Enter activates the link and moves focus to `main#main`.
- Subsequent Tab and Shift+Tab preserve visible focus treatment.
- Theme matrix: light and dark.
- Viewport matrix: 375×800, 768×900 and 1440×900.
- Reduced-motion matrix: `no-preference` and `reduce`.
- Forced-colors focus visibility at 720×450; exactly one `main#main` landmark.
- 16 sections × 2 themes × 1280/1440/1920: no horizontal overflow.
- Additional mobile 390px and tablet 768px checks.
- WCAG AA contrast probe: no violations.
- Browser console/hydration probe: no errors or warnings.
- Cyrillic glyph checks passed for all three font families.

This is hosted automated Playwright evidence. It is not a human-operated manual browser review.

### 4.3 CORE hosted end-to-end run 52455590302 — SUCCESS 7/7

| Job ID | Job | Conclusion |
|---:|---|---|
| 162272145946 | Real-HTTP Tenant acceptance PostgreSQL 16 | SUCCESS — 65/65, 0 FAIL |
| 162272146558 | Typecheck, lint, colors, production build | SUCCESS |
| 162272146611 | Tenant acceptance PostgreSQL 16 | SUCCESS |
| 162272146665 | TypeScript Compiler API AST and call graph | SUCCESS |
| 162272146722 | Tenant acceptance PostgreSQL 17 | SUCCESS |
| 162272146818 | Real-HTTP Tenant acceptance PostgreSQL 17 | SUCCESS — 65/65, 0 FAIL |
| 162273137918 | Required CORE gate (no skipped mandatory jobs) | SUCCESS |

These CORE jobs ran as part of the existing PR workflow on the final exact SHA. Their PASS does not authorize merge, payment changes, SaaS admission or any expansion of DESIGN scope.

### 4.4 W-0.1 migrations run 52455590296 — SUCCESS 2/2

| Job ID | Job | Conclusion |
|---:|---|---|
| 162271924003 | Migrations + integration tests PostgreSQL 16 | SUCCESS |
| 162271924392 | Migrations + integration tests PostgreSQL 17 | SUCCESS |

No migration workflow definition or trigger was modified. No separate manual dispatch was necessary; the existing PR trigger produced this run.

## 5. GitHub Actions artifacts — download and SHA-256 verification

Artifact ZIPs below were downloaded through GitHub Actions artifact endpoints. For each artifact, the locally computed ZIP SHA-256 exactly matched the GitHub metadata digest. Artifact-page links resolve to the exact listed artifact ID/run.

### 5.1 UI Shell E2E artifact

- Run: [52455583806](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52455583806)
- Job log: [162272132908](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52455583806/job/162272132908)
- Artifact: `shell-e2e-52455583806-1`
- [Artifact ZIP](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52455583806/artifacts/18116494431)
- Artifact ID: `18116494431`
- ZIP size: 109,268,955 bytes
- GitHub digest and verified ZIP SHA-256: `d80f3226972a2f210d425e712e5b84911e9eec99ade318543f03dffad3ee4928`
- Expires: 2027-03-29T05:20:06Z

Verified ZIP members:

| Member | Bytes | SHA-256 |
|---|---:|---|
| `shell-final.png` | 106,121 | `8508d17dcec157fbe44df60f3ffa838dc2b8d431115a6174addf36dac8129e49` |
| `shell-server.log` | 256 | `aa74d8e58dfab8abcc8c46d04390beb5567646b7fa2b00ca505fbcbd3bd391f1` |
| `shell-trace.zip` | 82,603,822 | `960c113391ce7e5d5281499524ffc5448062edb5163c04312ca06e4f8674de20` |
| `videos/page@0a6dd0012f040a04aba1a2ec6fd8bf26.webm` | 28,311,552 | `4ca51c3d5b275637ef5d63e1edea2adb261fce1637fe8b307a00ff64e0ccaf4b` |

The trace ZIP contains 1,518 screencast JPEG frames and 1,597 total entries. The final PNG is 1440×900 and was visually inspected for the general shell layout; it is a final overview-state screenshot, not a focused skip-link screenshot. Focus behavior is supported by the explicit Playwright assertions and job log, not inferred from that final PNG. The 256-byte server log contains an ephemeral bootstrap/setup code; its contents are not copied into this report.

GitHub provides a direct artifact ZIP link, not independent immutable URLs for each member. The member names and hashes above identify the exact files inside the verified archive.

### 5.2 CORE artifacts from run 52455590302

All five archives were downloaded and their SHA-256 values independently matched GitHub's artifact metadata.

| Artifact ID | Name | Bytes | SHA-256 | Verified ZIP |
|---:|---|---:|---|---|
| 18118195545 | `tenant-http-pg17-d38407f3c8e03b5cfd3fcddfd318354b06c1244b` | 2,572 | `fbdea2b4f1a6bcdf002f1248824fd3db7a7322780d4a6fac57898cf0205cf300` | [Open](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52455590302/artifacts/18118195545) |
| 18117946434 | `tenant-http-pg16-d38407f3c8e03b5cfd3fcddfd318354b06c1244b` | 2,570 | `4fe96572bccdcaa651404b54e9787909f87188620ef050ae13047da1a12aeb13` | [Open](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52455590302/artifacts/18117946434) |
| 18116697757 | `tenant-vitest-pg17-d38407f3c8e03b5cfd3fcddfd318354b06c1244b` | 86,384 | `69882fb869ba7fcb9610dd6ccc82dbe6137b3ce88202951ceaf93ad9fc061748` | [Open](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52455590302/artifacts/18116697757) |
| 18116494018 | `core-ast-d38407f3c8e03b5cfd3fcddfd318354b06c1244b` | 916,224 | `3bee68810fadf5a3d75b4e004f2f89785b4b17b166baafc4d8cbbae81ad88424` | [Open](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52455590302/artifacts/18116494018) |
| 18115659497 | `tenant-vitest-pg16-d38407f3c8e03b5cfd3fcddfd318354b06c1244b` | 86,537 | `878395af0232fedc0b60dff4129c9b3c30397aa1103823b1d926c7047a996f42` | [Open](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52455590302/artifacts/18115659497) |

All five were unexpired at verification; expiry was 2027-01-28 (exact timestamp is in GitHub artifact metadata). The HTTP artifacts contain `tenant-http-pg16.json` and `tenant-http-pg17.json` respectively. The AST archive contains call graph, import graph, route/store reachability, source inventory, store callsites/factories and summary files.

### 5.3 Migrations artifacts

Run [52455590296](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52455590296) returned zero artifacts. Both PG jobs completed successfully.

## 6. Intermediate superseded runs

The first payment cleanup commit `ab98b285...` triggered intermediate runs:
- [CI 52455446541](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52455446541) — CANCELLED.
- [CORE 52455450712](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52455450712) — CANCELLED.
- [Migrations 52455450742](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52455450742) — SUCCESS 2/2.

These are not final-SHA evidence. The final branch SHA is `d38407f3...`; only runs in §4 are used for final results.

## 7. Manual review and NOT RUN / BLOCKED register

| Check | Status | Notes |
|---|---|---|
| Hosted Playwright `npm run e2e:shell` | PASS — automated | 139/139 on exact SHA |
| Tab / Enter / Shift+Tab assertions | PASS — automated | Verified by Playwright assertions/log |
| Light/dark × viewport × reduced-motion matrix | PASS — automated | 2×3×2 |
| Forced-colors focus assertion | PASS — automated | 720×450 |
| Responsive overflow / WCAG AA / console-hydration / Cyrillic checks | PASS — automated | Exact-SHA shell job |
| Human-operated manual Tab / Shift+Tab / Enter in an interactive browser | **NOT RUN / BLOCKED** | No human-operated browser session available in this environment |
| Human review of focused skip-link appearance and focus transitions | **NOT RUN** | Final screenshot is not a focused skip-link capture |
| Screen reader (NVDA / VoiceOver / Narrator) | **NOT RUN** | No assistive-technology session |
| Physical mobile device | **NOT RUN** | Responsive viewport emulation only |
| Local independent `npm run build && npm run e2e:shell` outside GitHub Actions | **NOT RUN** | No local repository checkout/browser runner used |
| CI aggregate completion | **BLOCKED / IN PROGRESS** | Two jobs still running in run 52455583806 |
| Workflow diff removal | **BLOCKED** | Cannot satisfy without prohibited workflow-definition edit/history rewrite |
| Coordinator review of residual 21-file scope | **NOT RUN** | Awaiting coordinator |
| Owner acceptance | **NOT RUN** | Not inferred from CI |
| Merge / deployment | **NOT RUN — prohibited** | No authorization |

## 8. Defects, residual risks and next decision

1. **Workflow scope remains unresolved.** The PR still contains changes to two workflow definitions. Do not edit them under this task's restrictions. Obtain owner/coordinator instruction for a permitted separation/disposition.
2. **Residual diff remains broader than UI-002.** Sidebar, broad E2E suite/harness, audit reports and system test changes need coordinator attribution and approval. Green tests do not grant scope approval.
3. **PR body is stale.** It does not reflect the final branch SHA or the current 21-file diff.
4. **CI not fully complete.** Shell acceptance itself passed, but the CI workflow is not complete while the full remaining UI E2E and full UI Audit jobs remain in progress. Do not mark the overall CI gate PASS.
5. **Human acceptance remains outstanding.** Real human keyboard review, focused-state visual review, screen reader and physical-device review are NOT RUN.
6. **No merge or deployment.** PR #137 remains OPEN / NOT MERGED.

**Coordinator/owner decision requested:** decide a compliant method to remove or separately disposition the two workflow diffs without violating the no-workflow-edit restriction; review the remaining 21-file scope; arrange human keyboard/AT acceptance; wait for final completion of CI run 52455583806 and append its terminal job results/artifacts in a follow-up handoff if needed. PR must remain open and unmerged pending those decisions.

## 9. Safety and publication

- Product branch changes are limited to the two payment/billing restoration commits described in §2.
- Workflow definitions, triggers, secrets, branch protection and repository settings were not edited.
- No workflow was manually dispatched or rerun; the three final-SHA workflows were triggered by existing GitHub push/PR triggers.
- No local DB, shared DB, SQL/DDL, migration, production/staging data, payment provider, route admission or customer data was used by DESIGN.
- No merge, deployment, force-push, rebase, branch deletion or main modification occurred.
- This handoff is a new, docs-only file on `Coordination`; no shared coordination register or previous handoff is modified.
- Final Coordination commit SHA and post-write file verification are returned after GitHub confirms the ref and contents.
