# CORE — GitHub-native verification: evidence handoff

**Task:** CORE-GITHUB-NATIVE-VERIFICATION-100-STAGES-20261228  
**Date:** 2026-12-28  
**Role:** CORE — Architecture, Security, Database, Storage, API and System Changes  
**Overall status:** **BLOCKED — read-only evidence review completed; full AST/Actions verification not available**  
**Prompt:** `docs/coordination/agent-prompts/CORE-GITHUB-NATIVE-VERIFICATION-100-STAGES-20261228.md`  
**Prompt blob:** `8c798b401daa2aac103e52bad79a33c165d920b6`  
**Product baseline:** `main@bf9391cc7f2c772fd0f2587098a0793fb3f18394`  
**Coordination pre-publication HEAD:** `d60ae68035cf9ea343b562c6c2feb39eedb0d188`

## 1. Executive conclusion

The task was carried out using GitHub repository, Git tree, branch, PR, commit, Actions run/job/check-run and artifact metadata APIs, together with live source/workflow reads. The exact main tree is complete, the complete workflow inventory was read, the exact-main CI run and its four jobs were inspected, and the relevant PostgreSQL/Tenant test and guard source was reviewed.

**This is not a COMPLETE security audit and is not a PASS.** The GitHub-native evidence proves that the existing baseline CI succeeded on the exact current main SHA. It does not prove that the AST/TypeChecker analysis ran, that every backend/DB workflow ran on this SHA, or that the historical Tenant Isolation findings are resolved.

Final verdict:
- Exact-main CI: **PASS** (4/4 jobs).
- Full Vitest suite on exact main: **PASS at job level**, including the PostgreSQL 16 live Tenant test suite configured as mandatory; raw logs/test totals could not be retrieved through this connector.
- Security E2E R4/R4b/R5 on exact main: **PASS at job/step level**.
- W-4 entitlement projection PG16 and PG17 on exact main: **PASS**; this is not the W-3.1 Tenant acceptance matrix.
- Dedicated W-3.1 Tenant PG16/17 workflow on exact main: **NOT RUN**.
- AST / Compiler API / TypeChecker / call graph: **NOT RUN**; no AST workflow/tooling was found in the current package scripts or Actions inventory.
- AUDIT-008: **OPEN / CRITICAL**.
- AUDIT-009: **OPEN / HIGH**.
- Tenant Isolation: **NOT VERIFIED** as a production security boundary.
- SaaS customer-data admission: **NO-GO**.
- Merge readiness for PR #136/#137: **NOT APPROVED**; both remain open and unmerged.

The prompt calls this a 100-stage plan, but its numbered list contains only **94 numbered stages**. Numbers **10, 20, 30, 40, 50 and 90 are absent**. They are explicitly marked NOT SPECIFIED in the ledger below; no invented work was attributed to them.

## 2. Live refs, exact baseline and repository inventory

| Object | Live value | Evidence |
|---|---|---|
| Repository | `avsuglobov/Var3-Qwen` | GitHub repository API |
| `main` | `bf9391cc7f2c772fd0f2587098a0793fb3f18394` | [branch](https://github.com/avsuglobov/Var3-Qwen/tree/main) |
| main tree | `5585c9596f51597b047af49802cb4f1acf141cc6` | Git Trees API |
| `Coordination` before handoff | `d60ae68035cf9ea343b562c6c2feb39eedb0d188` | [branch](https://github.com/avsuglobov/Var3-Qwen/tree/Coordination) |
| Prompt blob | `8c798b401daa2aac103e52bad79a33c165d920b6` | GitHub contents API |
| main recursive tree | 2,100 entries; `truncated=false` | [tree API](https://api.github.com/repos/avsuglobov/Var3-Qwen/git/trees/bf9391cc7f2c772fd0f2587098a0793fb3f18394?recursive=1) |
| TS/JS-family paths | 698 | Same tree |
| API route path candidates | 127 (`web/app/api/**/route.*`) | Same tree; path inventory only |
| Tracked tsconfig | `web/tsconfig.json`, blob `b146f9d66207f03c0c7f4715ecd97fc28747456c` | Git tree |
| CI workflow | `.github/workflows/ci.yml`, blob `66e44c2902603fc4797d27a686f850ac3ff90f24` | Git tree |

The current main commit has parent `cfd739fbade3254654c36965d514c4b26f91cc0b` and adds only `docs/audits/archive/2026-12-26/CORE_MAIN_TEMP_INTEGRATION_REPORT_2026-12-26.md` (586 additions, no deletions). The successful CI run is nevertheless on the exact main commit SHA.

### Live branches and PRs

| Ref | SHA / state | Result |
|---|---|---|
| main | `bf9391cc7f2c772fd0f2587098a0793fb3f18394` | Current product baseline |
| Coordination | `d60ae68035cf9ea343b562c6c2feb39eedb0d188` | Documentation/handoff only |
| audit/full-project-main-audit-2026-12-26 | `8127d799c07514acc0fac86b9ddf433fc116a1ef` | PR #136 head |
| core/P0-tenant-isolation-preparation | `57f53663d69c5731f4d10500c4a9b32c30b8cf99` | Preparation-only ref |
| design/UI-002-skip-link-focus | `400b05fc196badbc473d77c95d5341b6069433db` | PR #137 head |

- [PR #136](https://github.com/avsuglobov/Var3-Qwen/pull/136): OPEN / NOT MERGED; head `8127d799c07514acc0fac86b9ddf433fc116a1ef`, base `a31262264c97db5b0fa04ea3b80563a5a239b660`. Audit documentation branch, not the current main SHA.
- [PR #137](https://github.com/avsuglobov/Var3-Qwen/pull/137): OPEN / NOT MERGED; head `400b05fc196badbc473d77c95d5341b6069433db`, base `a31262264c97db5b0fa04ea3b80563a5a239b660`. DESIGN/UI scope, not the current main SHA.

No branches or PRs were created or changed by this task.

## 3. Mandatory prior materials and governance

Read from live Coordination:
- Previous prompt `CORE-END-TO-END-AST-TENANT-SECURITY-REMEDIATION-20261228.md`, blob `de1a80bf5547933f1cdba326fe2ddef022aab67b`.
- Previous end-to-end handoff, blob `2ecf79d5a35258778c6d512e197c0281ea0a652c`.
- AST environment-readiness handoff, blob `d92e42e986e8620d91e8909980e4348eee1d7db5`.
- Portable AST package prompt, blob `24c5417504fea5f9096fd4bf2c3d3c5d4f48abcd`.
- Portable AST handoff, blob `6a140aa641d0c326e323a2344c7dd24388ce39b3`.
- `AGENT_MANDATORY_GATE.md`, blob `b872bab3afa06cd98193555fa3cc21599ae778cf`.
- `LIVE_BRANCH_REGISTRY.md`, blob `ccaa47bea74867ea12f7b82ed2153289efd19ba9`.
- `PROJECT_NEXT_STEPS.md`, blob `3661096a031ef309b88303cceba26a06a5e96f0d`.
- `DECISIONS.md`, blob `0ec2344c34755d4c8fd7952c2bf99245de6f00d1`.
- `BLOCKERS.md`, blob `a5912143ea934888ac9e4b86e909d4c7edf513e2`.

Governance confirms: main is the sole product baseline; CORE is a role, not a permanent branch; no implementation branch without separate owner approval; AUDIT-008/009 remain NO-GO; no live customer data until independent HTTP + PostgreSQL acceptance at an exact SHA.

## 4. Workflow inventory — all 19 tracked workflows

All 19 YAML files were fetched from main. Blob SHAs below are from the exact main tree.

| Workflow | Blob SHA | Trigger / scope observation |
|---|---|---|
| `.github/workflows/ci.yml` | `66e44c2902603fc4797d27a686f850ac3ff90f24` | push main + PR to main; no workflow_dispatch; no path filter |
| `ofq1-audit-cursor.yml` | `d4d4df1c35744a861f2650ddc9762c00c0c9e3fc` | push/PR path filters + workflow_dispatch |
| `ofq1-audit-provider-recovery.yml` | `11a7fef2413b334c55a74d1e4ad470280ac0e5c5` | push/PR path filters + workflow_dispatch |
| `ofq1-found-ack-cursor-orchestration.yml` | `b05de511953fce64b2338a4709fee8f09b5ca4c8` | push/PR path filters + workflow_dispatch |
| `ofq1-found-ack-cursor-recovery.yml` | `427c72b142c6e6ad5a3927518329d183310175f6` | push/PR path filters + workflow_dispatch |
| `ofq1-found-ack-recovery.yml` | `e22dc8e99bfe35bde3ce9fb454d3357d51eb8cfd` | push/PR path filters + workflow_dispatch |
| `ofq1-phase0-gate-contracts.yml` | `960deaeb57e89af0bad1eb4810aadfb67523311f` | push/PR path filters + workflow_dispatch |
| `txcore-security-drift.yml` | `892864c053a9ed6b172c4ef51810bd4b5acb8034` | schedule + PR path filters + workflow_dispatch |
| `ui-audit.yml` | `86081471ce22eb13ac4d3561335e612781693fc3` | PR path filters + workflow_dispatch |
| `ui-w4-acceptance.yml` | `c02eaa437577fb3d23de01a4663941c0e54585d4` | push path filter; no workflow_dispatch |
| `w01-backup-restore.yml` | `5f0fb363d3f1ff255356db04c31cd78397000731` | push/PR path filters + workflow_dispatch |
| `w01-migrations.yml` | `246585a6cf7609369946d4dada8b09df05afccb8` | push/PR path filters + workflow_dispatch |
| `w01-pg-matrix.yml` | `7ae828591363181562d504cf5b6a4184ce8508ef` | push/PR path filters + workflow_dispatch |
| `w1-database-foundation.yml` | `278b8dd7d2585d1d9e93c96310d522eb3f68bed5` | push/PR path filters + workflow_dispatch |
| `w2-1-1a-provision-matrix.yml` | `50bce657b7342a1ba51e0f7bf9855bcc602b6f30` | push/PR path filters + workflow_dispatch |
| `w2-1-1b-provision-tool-matrix.yml` | `19058ea4bac7d81fab4bcea7ba194ac526a7eda3` | push/PR path filters + workflow_dispatch |
| `w2-1-1d-e-tac09.yml` | `14f01f9231a3b6f8259a81ac3acacc8b591ae6a2` | push/PR path filters; no workflow_dispatch |
| `w3-1-tenant-postgres.yml` | `1ef15df1e9d0423612036e68e249ca4cea9f6a08` | push only to `saas/w3-1-tenant-control-plane`, with path filters; no workflow_dispatch |
| `w4-txcore-postgres.yml` | `3ee76ede83267e3e40b25d21572c153fc9d99517` | push to legacy feature branch + PR path filters + workflow_dispatch |

### Trigger coverage observations

1. The CI workflow relevant to main is triggered only by push to main or PR targeting main. It has no `workflow_dispatch`.
2. The dedicated W-3.1 Tenant PostgreSQL workflow is configured only for push to `saas/w3-1-tenant-control-plane`; that branch is absent from the live branch inventory. It also has path filters and no manual dispatch. Therefore it cannot produce a W-3.1 run on current main through its configured trigger.
3. The W-4 TC/TX workflow does expose workflow_dispatch, but it applies migrations/extensions to a disposable PostgreSQL cluster. It was not dispatched: this is a read-only evidence task, no new run was necessary or explicitly requested, and its SQL execution is outside the task's read-only boundary.
4. The OFQ-1 dispatchable workflows were not triggered. They are unrelated to the requested Tenant/AST proof and include sensitive operational workflows; a dispatch would be an unnecessary new operation.
5. The main commit changed only one documentation file, so path-filtered feature workflows were not expected to run on that commit.

## 5. Exact-main GitHub Actions evidence

### 5.1 Latest and only Actions run on the exact current main SHA

[CI run 52087121528](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52087121528)

- Event: `push`
- Branch: `main`
- Head SHA: `bf9391cc7f2c772fd0f2587098a0793fb3f18394`
- Created: `2026-12-27T09:19:16Z`
- Status/conclusion: completed / success
- Run attempt: 1
- Exact-SHA Actions query returned one run total.

Four jobs and all exposed steps completed successfully:

| Job | Job ID | Conclusion | Significant steps |
|---|---:|---|---|
| Quality, tests (PostgreSQL), AI eval, production build | `161057040639` | success | checkout, setup Node, npm ci, TC-0201..0205 validator, typecheck, lint, full Vitest, color check, AI eval dry-run, production build — all success |
| Security E2E R4/R4b/R5 | `161057040582` | success | checkout, setup Node, npm ci, Chromium install, production build, fail-closed missing keyring, temporary test keyring, R4, R4b, R5, keyring cleanup — all success |
| W-4 entitlement projection PostgreSQL 17 | `161057040459` | success | disposable PG17 service, version assertion, projection acceptance, container cleanup — all success |
| W-4 entitlement projection PostgreSQL 16 | `161057040247` | success | disposable PG16 service, version assertion, projection acceptance, container cleanup — all success |

Check-run metadata on the exact main commit also returns 4/4 completed success:
- [quality/tests/build job](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52087121528/job/161057040639)
- [security E2E job](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52087121528/job/161057040582)
- [W-4 PG17 job](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52087121528/job/161057040459)
- [W-4 PG16 job](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52087121528/job/161057040247)

### 5.2 CI reproducibility and actual coverage

Verified from workflow YAML + job/step metadata:

- Node setup requests `node-version: 22`; the setup step succeeded. The actual resolved patch version could not be independently extracted because raw logs were not retrievable.
- `npm ci` completed successfully using `web/package-lock.json`.
- Lockfile resolves TypeScript **5.9.3** (integrity recorded in lockfile); `web/package.json` declares a compatible `^5.6.0` range.
- `web/tsconfig.json` uses strict mode, `moduleResolution: bundler`, alias `@/*`, includes TS/TSX and generated Next types, excludes `node_modules` and `e2e`.
- `npm run typecheck`, `npm run lint`, `npx vitest run --no-file-parallelism`, `npm run check:colors`, `npm run eval:ai -- --dry-run` and `npm run build` all have successful step conclusions.
- Main CI provisions PostgreSQL 16 with a health check, sets `DATABASE_URL` and `AIWS_PG_LIVE_REQUIRED=1`, then runs the full Vitest test discovery configured in `web/vitest.config.ts` (`tests/**/*.test.ts`).
- The test file `web/tests/postgres-tenancy.test.ts` contains 16 test declarations. It uses `describe.skipIf(!pgReady)`, but the exact-main CI sets `AIWS_PG_LIVE_REQUIRED=1`; if PostgreSQL were unavailable the test file throws instead of silently skipping. The successful Vitest step is therefore evidence that this required live-PostgreSQL suite did not take its unavailable-DB skip path. The exact individual test count was not available from logs.
- The full PostgreSQL tenancy test suite runs against PG16 in main CI. The two PG16/17 jobs in this same run are W-4 entitlement projection tests, not the dedicated W-3.1 Tenant acceptance matrix.
- Production build step explicitly sets `AIWS_DB_DRIVER=postgres` and `NODE_ENV=production`.
- Security job runs production Next.js and the R4/R4b/R5 Playwright suites; all named steps succeeded.

### 5.3 Test-scope limitation

The package exposes additional scripts including `e2e:api`, `e2e:shell`, `e2e:overview`, `e2e:crm`, `e2e:leads`, `e2e:docs`, `e2e:tasks`, `e2e:calendar`, `e2e:ops`, `e2e:training`, `e2e:system` and `e2e:a11y`. The current main CI does not call the complete `npm run e2e` chain. The CI does run the named R4/R4b/R5 security E2E subset. Do not describe every package E2E script as having passed.

### 5.4 Exact-main artifacts and logs

- Exact-main run artifact endpoint: **0 artifacts**.
- The run log endpoint was queried through the available GitHub connector, but returned an empty payload (the endpoint serves a compressed archive; the connector did not expose readable step logs).
- Job and step conclusion metadata is available and was captured above. Full compiler output, Vitest per-test report, test totals and step summaries were not available through the connector.
- No AST or call-graph artifact exists for this run.

## 6. Other Actions evidence — not transferable to main

| Run | SHA | Conclusion | Relevance / limitation |
|---|---|---|---|
| [52049558942](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52049558942) | `a31262264c97db5b0fa04ea3b80563a5a239b660` | success | W-2.1.1b provisioning PG16/17; older main SHA, not current main |
| [50789159867](https://github.com/avsuglobov/Var3-Qwen/actions/runs/50789159867) | `21fa8378b85b70593cf24cef5025c9e8a008834c` | success | scheduled transactional-core drift check; historical SHA |
| [52080000725](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52080000725) | `0e71e0043be5fb44dbb783eb56d782a3016d8570` | success | PR #137 earlier head; not current PR #137 head or main |
| [52108240422](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422) | `400b05fc196badbc473d77c95d5341b6069433db` | failure | PR #137 current head; UI-002 keyboard acceptance failed; R4/R4b/R5 steps were skipped after failure |
| [52108240437](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240437) | `400b05fc196badbc473d77c95d5341b6069433db` | success | PR #137 UI audit, mode p1 only; full phases P1a–P5 and keyboard/a11y checks were skipped |
 
For failed run 52108240422, the failed step was `UI-002 browser keyboard acceptance (Tab / Enter / Shift+Tab)` in security-e2e job `161124956306`; subsequent R4/R4b/R5 steps were skipped. Other three jobs succeeded. This is a UI PR result, not a Tenant Isolation test failure or pass.

Run 52108240437 exposes artifact `ui-audit-52108240437`, artifact ID `17976410601`, 983,925 bytes, not expired at inspection; it is a UI audit artifact and does not contain evidence of AST or Tenant Isolation. Exact-main CI run 52087121528 has no artifacts.

The main-branch run list contained 463 runs across the retrieved pages. These were predominantly CI runs; the other relevant main-branch workflows visible in the history were W-2.1.1b and scheduled TXCore drift. No current-main run was found for the dedicated W-3.1 Tenant workflow or the other feature/path-filtered workflows. Exact-SHA filtering returned only CI run 52087121528.

## 7. AST / TypeScript verdict

| Criterion | Verdict | Evidence |
|---|---|---|
| TS/JS path inventory | PASS as path inventory only | 698 paths in complete tree |
| tsconfig | PASS — inspected | `web/tsconfig.json`, blob `b146f9d...` |
| TypeScript version in lockfile | PASS — 5.9.3 | `web/package-lock.json`, blob `201b2c324c2e2ae476bfd38f3905624b8c9c5303` |
| Typecheck on exact main | PASS at step conclusion | CI job `161057040639`, step 7 |
| Full compiler diagnostics | BLOCKED | No readable raw step logs |
| AST/Compiler API scanner | NOT FOUND / NOT RUN | No AST script or scanner job in current package scripts/workflows |
| TypeChecker-based analysis | NOT FOUND / NOT RUN | No TypeChecker artifact or workflow step |
| Entry-point/import/export semantic graph | NOT RUN | No AST Program/TypeChecker |
| Store callsite register/call graph | UNKNOWN / NOT MEASURED | No AST execution |
| AST artifact in Actions | NOT PRESENT | Exact-main run artifact count = 0 |

A successful `tsc --noEmit` step is a typecheck, not a TypeChecker-driven security audit. The 698 path inventory and 127 route path candidates are not AST reachability or callsite results.

## 8. Tenant Isolation and security source evidence

The following sources are current main blobs and line ranges, not runtime proof.

### 8.1 Cookie-session guard

`web/lib/server/auth.ts`, blob `d8a338365a9c86802b139f45c5f5344325196411`, lines 425–463:
- Rejects missing Workspace (403).
- Calls `enterWorkspaceContext` before first await (lines 437–439).
- Awaits dynamic import and durable Tenant resolver (442–443).
- Rejects unavailable resolver (503), absent membership/mapping (403), and insufficient Workspace role (451–459).
- Updates inherited ALS context with role/Tenant identity after resolver (460–462).

This is a deliberate ALS propagation design. The GitHub Actions run does not include a dedicated production-built HTTP test proving the exact request continuation and nested service Store calls across all routes. Do not infer full route-level isolation from source comments.

### 8.2 API v1 guard/wrapper

`web/lib/server/api-keys.ts`, blob `28ad62d9e9205c4fa86416b50a6992d716bf0136`:
- `guardV1` validates key, requires explicit non-default Workspace, awaits durable Tenant resolver, then calls `enterWorkspaceContext` at lines 113–137.
- `withV1` awaits `guardV1`, then awaits handler at lines 164–174; no explicit `runWithWorkspace` encloses the full handler Promise in this wrapper.
- This remains a source-level propagation risk to independently verify at runtime; it is not proof by itself that the current code leaks.

### 8.3 Store fallback and ALS behavior

`web/lib/server/store.ts`, blob `5ea7b16a8a321bf9f3c0404da5ef8bd3ab1fa16c`:
- `api` selects `apiOf(currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID)` at lines 152–154.
- `driverSearch` likewise chooses default when context is absent at lines 161–164.
- Raw `driver` is exposed at line 155.

`web/lib/server/workspaces/context.ts`, blob `d856f8a371e9a6a015b1a79efc7bc3c4e2d34307`:
- A single source-level `AsyncLocalStorage` instance is created at line 34.
- `currentWorkspaceId()` returns null when there is no ALS store (lines 41–44).
- `runWithWorkspace` uses `als.run` (line 66).
- `enterWorkspaceContext` uses `als.enterWith` (lines 69–75).

The default compatibility fallback is a concrete risk boundary: Tenant business data must not silently land in the shared default namespace if a Tenant route or asynchronous continuation loses its validated context. The correct remediation must preserve narrow control-plane/system/global registry operations and must not blanket-break all privileged driver uses.

### 8.4 Live PostgreSQL test coverage

`web/tests/postgres-tenancy.test.ts`, blob `dcbe4eb890998a30f59a2397317c7a92eb46e6b8`:
- Lines 67–78 require a live DB in CI through `AIWS_PG_LIVE_REQUIRED=1`; unavailable DB throws rather than silently skipping.
- Lines 95–97 run a `TRUNCATE ... CASCADE` reset before fixtures. In main CI the PostgreSQL service is ephemeral per job, so this reset targets the disposable CI database, not production/shared data.
- 16 test declarations exist in this file.
- Lines 730–850 exercise live PostgreSQL Tenant A/B mapping and membership resolution, cookie guard denial, Workspace discovery/switch denial, API-key guard denial and the actual `GET /api/v1/leads` route denial.
- Other tests cover cross-Workspace CRUD/search isolation, concurrent writes, durable schema, Tenant resolver, rollback on audit failure, membership revocation/suspension and import-row recovery.

The exact-main CI full Vitest step succeeded. This is meaningful live PG16 evidence. Limitations: no dedicated W-3.1 PG17 Tenant matrix on current main; the source test does not prove every HTTP mutation route, every worker/retry path, every raw-driver callsite, or production physical placement. It does not erase historical run-003 leakage evidence without an independent exact-SHA HTTP/PG acceptance run.

### 8.5 Security E2E coverage

Exact-main R4/R4b/R5 E2E steps all succeeded:
- fail-closed launch with unavailable TAC keyring;
- temporary test keyring generation and cleanup;
- R4 setup/backup codes/login lockout;
- R4b sessions/roles/secrets;
- R5 prompt injection and HTTP hygiene.

These suites do not replace the missing AST graph or complete Tenant A/B route/worker acceptance matrix.

## 9. Database, test-discovery and CI integrity

- `web/vitest.config.ts`, blob `03b92e2eeb8e47ddddf0fb6871f1be0f3d466521`, uses `tests/**/*.test.ts` and Node environment.
- CI runs Vitest with `--no-file-parallelism`; workflow comment says this avoids concurrent migration deadlocks. No `continue-on-error: true` was found in the 19 workflow YAML files inspected.
- PostgreSQL service health checks exist in the relevant workflows.
- Main CI uses PostgreSQL 16 for the live tenancy Vitest suite.
- Exact-main W-4 entitlement projection uses both PG16 and PG17 and explicitly verifies server version before tests.
- W-3.1 workflow declares PG16/PG17 matrix and `AIWS_PG_LIVE_REQUIRED=1`, but its push branch is `saas/w3-1-tenant-control-plane`, absent from live branch inventory; no workflow_dispatch is declared.
- W-4 TXCore workflow can dispatch manually, but it applies migrations and SQL extensions to disposable localhost PostgreSQL. It was not run in this read-only audit.
- The CI workflow runs no dedicated coverage report/threshold step. Exact-main run has no artifacts. Coverage threshold and full coverage output: NOT VERIFIED.
- Vitest config confirms discovery pattern, but per-suite executed counts and individual test output were unavailable because raw logs were not retrievable.
- The main run's 4/4 jobs succeeded and no step was marked skipped in the exact-main CI jobs returned by Actions metadata.
- This does not establish that every test declaration in every separate workflow or every package E2E script was executed.

## 10. Governance, permissions, action pinning and API limits

### Observations

- Branch API returned `protected=false` for every listed branch.
- Rulesets API returned an empty array.
- Branch protection detail endpoint returned HTTP 403 `Resource not accessible by integration`; required-check configuration could not be independently read.
- CI and several other workflows do not declare explicit top-level `permissions`; several feature workflows declare `contents: read`.
- Actions are referenced by major tags such as `actions/checkout@v5`, `actions/setup-node@v5`, `actions/setup-python@v5`, `actions/upload-artifact@v4`/ `@v6`, not immutable full commit SHAs. This is a supply-chain hardening observation, not evidence of compromise.
- Path filters are present on many feature workflows. The main CI has no path filter.
- No `continue-on-error: true` was found in the inspected workflows.
- No test weakening or CI changes were made by this task.

### Connector/API limitations encountered

1. GitHub API read access exposes branch, commit, tree, PR, run, job, check-run and artifact metadata.
2. Raw Actions log ZIP endpoint returned an empty payload through the connector; individual full logs and Step Summary content could not be inspected.
3. Exact-main CI artifact list is empty; therefore no test/coverage/AST artifact could be downloaded from that run.
4. The generic `/actions/workflows` collection URL was rejected by the connector allowlist; individual workflow resources were fetched by filename/ID and all 19 YAML files were read from repository contents.
5. Branch protection detail endpoint returned 403; only `protected=false` and empty rulesets response were visible.
6. No workflow-dispatch operation was used. The CI workflow itself has no `workflow_dispatch`; push/PR triggers would require a new product ref/PR, explicitly outside this read-only task. Existing dispatchable DB/OFQ workflows were not launched.
7. No failed workflow job was rerun. The only inspected failure is the UI-002 browser step on PR #137; it is unrelated to Tenant/AST and a rerun was not necessary for this audit.

## 11. Findings and severity

| ID | Severity | Status | Evidence / conclusion |
|---|---|---|---|
| AUDIT-008 | CRITICAL | OPEN / NO-GO | Historical run-003 reported cross-Tenant CRUD/list/notification leakage into shared default pool; current Store still falls back to default when ALS context is absent. Current CI has live PG16 tenancy tests, but no independent production-built HTTP matrix on exact main and no AST route-to-Store inventory. |
| AUDIT-009 | HIGH | OPEN / NO-GO | Historical run-003 reported API v1 key-bound Workspace data landing in default pool. Current v1 guard sets ALS after awaited durable resolver; wrapper awaits handler without an explicit full-handler `runWithWorkspace`. Live PG16 tests deny a cross-Tenant key and actual GET route, but do not close all nested route/worker/runtime propagation questions. |
| CORE-AST-01 | HIGH | OPEN | No AST/TypeChecker run, no callsite inventory, no route/worker graph, no unresolved-edge count. |
| CORE-CI-01 | MEDIUM | OPEN | CI is green on exact main, but only CI run exists on that SHA; dedicated W-3.1 PG16/17 workflow is not triggered on main and no AST/security-analysis job exists. |
| CORE-GOV-01 | MEDIUM | OPEN | Branch protection is not evidenced: listed branches `protected=false`, rulesets empty, detail endpoint 403. |
| CORE-SUPPLY-01 | LOW / HARDENING | OBSERVATION | Workflow actions use major version tags, not immutable SHA pins; some workflows lack explicit least-privilege permissions. |
| CORE-TEST-01 | MEDIUM | PARTIAL | Main CI does not execute the full `npm run e2e` chain or coverage reporting; full Vitest + security R4/R4b/R5 do run. |

### Tenant Isolation verdict

**NOT VERIFIED.** Exact-main CI is green and the PostgreSQL 16 tenancy suite is required by CI configuration, but this is insufficient to close AUDIT-008/009. The shared-default fallback and the API v1 asynchronous context boundary require AST-backed callsite/reachability analysis and independent HTTP + PostgreSQL A/B acceptance, including read/write/delete/list/search/notification, revocation, retries and workers, on an exact SHA.

### Merge / release verdict

- PR #136 and PR #137 remain OPEN / NOT MERGED.
- No PR approval or merge readiness is issued by this report.
- Real customer-data admission remains **NO-GO**.
- No production migration, route admission, deployment or customer-data operation is authorized.

## 12. Evidence manifest

Primary evidence:
- [main branch](https://github.com/avsuglobov/Var3-Qwen/tree/main) — `bf9391cc7f2c772fd0f2587098a0793fb3f18394`
- [main commit](https://github.com/avsuglobov/Var3-Qwen/commit/bf9391cc7f2c772fd0f2587098a0793fb3f18394)
- [main recursive tree](https://api.github.com/repos/avsuglobov/Var3-Qwen/git/trees/bf9391cc7f2c772fd0f2587098a0793fb3f18394?recursive=1)
- [CI YAML](https://github.com/avsuglobov/Var3-Qwen/blob/main/.github/workflows/ci.yml) — blob `66e44c2902603fc4797d27a686f850ac3ff90f24`
- [exact-main CI run](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52087121528)
- [exact-main quality job](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52087121528/job/161057040639)
- [exact-main security job](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52087121528/job/161057040582)
- [exact-main PG17 projection job](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52087121528/job/161057040459)
- [exact-main PG16 projection job](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52087121528/job/161057040247)
- [PR #136](https://github.com/avsuglobov/Var3-Qwen/pull/136) — head `8127d799c07514acc0fac86b9ddf433fc116a1ef`
- [PR #137](https://github.com/avsuglobov/Var3-Qwen/pull/137) — head `400b05fc196badbc473d77c95d5341b6069433db`
- [PR #137 failed CI](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422)
- [PR #137 UI audit](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240437)
- [W-3.1 workflow YAML](https://github.com/avsuglobov/Var3-Qwen/blob/main/.github/workflows/w3-1-tenant-postgres.yml) — blob `1ef15df1e9d0423612036e68e249ca4cea9f6a08`
- [W-4 TXCore workflow YAML](https://github.com/avsuglobov/Var3-Qwen/blob/main/.github/workflows/w4-txcore-postgres.yml) — blob `3ee76ede83267e3e40b25d21572c153fc9d99517`
- [Tenant PostgreSQL test](https://github.com/avsuglobov/Var3-Qwen/blob/main/web/tests/postgres-tenancy.test.ts) — blob `dcbe4eb890998a30f59a2397317c7a92eb46e6b8`
- [auth guard](https://github.com/avsuglobov/Var3-Qwen/blob/main/web/lib/server/auth.ts) — blob `d8a338365a9c86802b139f45c5f5344325196411`
- [API key guard](https://github.com/avsuglobov/Var3-Qwen/blob/main/web/lib/server/api-keys.ts) — blob `28ad62d9e9205c4fa86416b50a6992d716bf0136`
- [Store](https://github.com/avsuglobov/Var3-Qwen/blob/main/web/lib/server/store.ts) — blob `5ea7b16a8a321bf9f3c0404da5ef8bd3ab1fa16c`
- [Workspace ALS context](https://github.com/avsuglobov/Var3-Qwen/blob/main/web/lib/server/workspaces/context.ts) — blob `d856f8a371e9a6a015b1a79efc7bc3c4e2d34307`
- [Vitest config](https://github.com/avsuglobov/Var3-Qwen/blob/main/web/vitest.config.ts) — blob `03b92e2eeb8e47ddddf0fb6871f1be0f3d466521`
- [package.json](https://github.com/avsuglobov/Var3-Qwen/blob/main/web/package.json) — blob `c8b4a167832eb2997523bd6a143d839339e34546`
- [package-lock.json](https://github.com/avsuglobov/Var3-Qwen/blob/main/web/package-lock.json) — blob `201b2c324c2e2ae476bfd38f3905624b8c9c5303`
- [tsconfig](https://github.com/avsuglobov/Var3-Qwen/blob/main/web/tsconfig.json) — blob `b146f9d66207f03c0c7f4715ecd97fc28747456c`

## 13. Stage-by-stage ledger

Status meanings: **PASS** = requested read-only evidence obtained; **PARTIAL** = some evidence obtained but requested proof incomplete; **BLOCKED / NOT RUN** = evidence unavailable or execution not performed; **NOT SPECIFIED** = number is absent from the source prompt.

| Stage | Status | Evidence / note |
|---:|---|---|
| 1 | PASS | Previous CORE prompts and all three AST/security handoffs read. |
| 2 | PASS | Live main and Coordination SHAs obtained. |
| 3 | PASS | Recursive main tree: 2,100 entries, not truncated. |
| 4 | PASS | Exact main commit and tree SHA recorded. |
| 5 | PASS | All 19 workflow YAML files inventoried. |
| 6 | PASS | CI scripts mapped to typecheck, lint, Vitest, colors, AI eval, build and security E2E; non-CI workflows separately catalogued. |
| 7 | PASS | Node requirement and lockfile TypeScript 5.9.3 inspected. |
| 8 | PASS | Five live branches and PR #136/#137 checked. |
| 9 | PASS | Evidence manifest with GitHub URLs, blob SHAs and run IDs included. |
| 10 | NOT SPECIFIED | No stage 10 in source prompt. |
| 11 | PASS | Main Actions history queried across all five pages (463 runs). |
| 12 | PASS | Exact-SHA query returned CI run 52087121528 only. |
| 13 | PASS | Four exact-main jobs inspected. |
| 14 | PARTIAL | Step names and conclusions available; Step Summary/raw output unavailable. |
| 15 | BLOCKED | No failed/cancelled job on exact main; failed PR job logs not exposed as readable text. |
| 16 | PASS | Exact-main run has zero artifacts; PR #137 UI audit artifact metadata checked. |
| 17 | PASS | Current main evidence separated from older SHA and PR evidence. |
| 18 | BLOCKED | Branch protection detail endpoint returned 403; required-check configuration not independently readable. |
| 19 | PASS | Only one run exists for exact current main SHA; other workflows are not current-SHA evidence. |
| 20 | NOT SPECIFIED | No stage 20 in source prompt. |
| 21 | PASS | Exact run metadata confirms checkout target SHA is main SHA. |
| 22 | PARTIAL | Workflow requests Node 22 and setup step succeeded; actual patch version absent from readable logs. |
| 23 | PARTIAL | npm ci step succeeded and lockfile is pinned; install logs not readable. |
| 24 | PASS | CI PostgreSQL 16 service and health check verified in YAML. |
| 25 | PASS | PG16/17 matrix and explicit server-version assertions verified for W-4 projection jobs. |
| 26 | PARTIAL | Lockfile pins TS 5.9.3 and typecheck step succeeded; actual compiler banner/log unavailable. |
| 27 | PASS | Production build step succeeded with PostgreSQL driver and NODE_ENV=production. |
| 28 | PASS | Timeouts inspected; no continue-on-error:true found in 19 workflows. |
| 29 | PARTIAL | Exact-main CI job steps all succeeded; individual test totals/skips cannot be read from logs. |
| 30 | NOT SPECIFIED | No stage 30 in source prompt. |
| 31 | PASS | 698 TS/JS-family paths inventoried. |
| 32 | PASS | Single tracked tsconfig inspected. |
| 33 | PASS | typecheck/lint/test scripts and workflow commands inspected. |
| 34 | PASS | Exact-main typecheck step succeeded. |
| 35 | BLOCKED | Full compiler diagnostics unavailable from log endpoint. |
| 36 | PARTIAL | Lockfile version 5.9.3 verified; actual resolved runtime package output unavailable. |
| 37 | PASS | No AST scanner script/tool found in package scripts or workflow steps. |
| 38 | PASS | No TypeChecker security-analysis workflow or artifact found. |
| 39 | PASS | Path inventory explicitly not represented as AST evidence. |
| 40 | NOT SPECIFIED | No stage 40 in source prompt. |
| 41 | PARTIAL | Application and route path inventory available; semantic entrypoint tracing not performed. |
| 42 | PARTIAL | 127 API route path candidates counted; handler graph not built. |
| 43 | BLOCKED | Imports/dynamic imports not resolved through AST. |
| 44 | BLOCKED | Exports/re-exports not resolved through AST. |
| 45 | PARTIAL | No call-graph tooling surfaced in scripts/workflows; exhaustive source-wide proof unavailable. |
| 46 | BLOCKED | AST scanner coverage not measurable because scanner did not run. |
| 47 | BLOCKED | Unresolved symbols/dynamic dispatch gaps not measurable. |
| 48 | PASS | Exact-main run has no AST artifact; no TypeChecker report located. |
| 49 | PASS | AST explicitly marked NOT RUN; no fabricated graph or zero callsite count. |
| 50 | NOT SPECIFIED | No stage 50 in source prompt. |
| 51 | PARTIAL | Cookie, API-key, Workspace and Tenant identity paths manually reviewed; no full graph. |
| 52 | PARTIAL | Cookie and v1 guards reviewed; complete middleware/route coverage not proven. |
| 53 | PARTIAL | Live Tenant schema tests and migrations referenced; no exhaustive constraint audit. |
| 54 | BLOCKED | All tenant-scoped queries not inventoried; requires AST/dataflow tracing. |
| 55 | PARTIAL | Store/repository boundary and default fallback inspected; full caller inventory absent. |
| 56 | PARTIAL | Prior scheduler/background source notes exist; no complete worker/queue reachability graph. |
| 57 | BLOCKED | Cache key and storage-path scope not exhaustively audited. |
| 58 | PARTIAL | Import recovery and Workspace file context tests reviewed; full export/file access audit incomplete. |
| 59 | PASS | Live PG test source includes Tenant A/B negative cookie, API-key and route tests; exact-main Vitest step succeeded. |
| 60 | PARTIAL | Exact-main PG16 Vitest success checked; raw logs/test-by-test output unavailable. |
| 61 | PARTIAL | Auth/session/API-key guards reviewed; complete authn/authz inventory not established. |
| 62 | PARTIAL | Workspace/Tenant role enforcement points inspected; complete RBAC/ABAC inventory absent. |
| 63 | BLOCKED | own/team/org visibility scopes not fully mapped across all endpoints. |
| 64 | PARTIAL | Negative cross-Tenant and operator privilege tests present and suite step succeeded; complete escalation matrix not proven. |
| 65 | PASS | R4/R4b session/role/security steps succeeded on exact main. |
| 66 | PASS | Missing TAC keyring fail-closed step succeeded; ephemeral test keyring cleanup succeeded. |
| 67 | PASS | R5 prompt-injection/HTTP-hygiene step succeeded. |
| 68 | PARTIAL | Audit API behavior/source inspected; comprehensive sensitive-data exposure matrix unavailable. |
| 69 | PASS | AUDIT-008/009 reconciled with previous handoffs and current source; remain OPEN. |
| 70 | PASS | No finding closed without exact-SHA proof; no closure claimed. |
| 71 | PASS | DB test scripts and workflows inventoried. |
| 72 | PASS | Exact-main full Vitest step ran with mandatory live PG16 configuration; W-4 projection tests also ran. |
| 73 | PARTIAL | Tenant driver readiness/migration path covered by test suite; raw migration logs and dedicated W-3.1 workflow not available on main. |
| 74 | PARTIAL | Rollback-on-audit-failure test exists; full transaction/rollback suite output not accessible. |
| 75 | PASS | Concurrent-write test is present in PG tenancy suite; exact-main suite step succeeded. |
| 76 | PASS | PG16 live tenancy suite and PG16 W-4 projection job succeeded on exact main. |
| 77 | PARTIAL | PG17 W-4 projection passed; dedicated PG17 Tenant isolation suite did not run on exact main. |
| 78 | PASS | Ephemeral service shutdown and test temp-directory cleanup are configured; exact-main jobs succeeded. |
| 79 | PARTIAL | Import recovery/idempotency test source exists; no per-test logs available. |
| 80 | PARTIAL | Live PG suite distinguished by env/service config; full mock-vs-live inventory not completed. |
| 81 | PARTIAL | Vitest discovery pattern verified; no readable suite/test count output. |
| 82 | BLOCKED | Expected-vs-executed test counts could not be reconciled without logs. |
| 83 | BLOCKED | No coverage threshold/report step or exact-main coverage artifact found. |
| 84 | PARTIAL | Workflow steps inspected; exhaustive repository-wide only/skip/todo scan not performed. |
| 85 | PASS | Main workflow and test configuration inspected; no test-hiding change in current main commit. |
| 86 | PARTIAL | Trigger/path filters inspected; multiple dedicated workflows do not target current main. |
| 87 | PARTIAL | Permissions and action references inspected; governance hardening observations recorded. |
| 88 | PARTIAL | Exact-main artifacts absent; separate UI artifact availability confirmed; retention for every historical artifact not enumerated. |
| 89 | PASS | Gap matrix and PASS/FAIL/NOT RUN/BLOCKED verdicts included. |
| 90 | NOT SPECIFIED | No stage 90 in source prompt. |
| 91 | PASS | Findings with severity and exact paths/lines included. |
| 92 | PASS | Source blobs, commit SHA, workflow SHA, run IDs and URLs included. |
| 93 | PASS | Tenant Isolation verdict explicitly NOT VERIFIED. |
| 94 | PASS | AST/TypeChecker verdict explicitly NOT RUN. |
| 95 | PARTIAL | DB/security job-level evidence summarized; full DB/security matrix not all run on main. |
| 96 | PASS | CI completeness verdict and trigger gaps documented. |
| 97 | PASS | Unverifiable runtime, AST, log and governance risks listed. |
| 98 | PASS | One final handoff saved to Coordination inbox. |
| 99 | PASS | Handoff fetched after publication; SHA and critical verdicts verified. |
| 100 | PASS | One final report issued; no intermediate owner updates sent. |

## 14. Changes and actions not taken

Only this handoff file was added to Coordination. No product code, tests, workflows, package manifests, lockfiles, SQL, migrations, database, fixtures, secrets, repository settings, rulesets, branches, PRs, merges, deployments or production systems were changed. No workflow was dispatched or rerun. No destructive operation was executed. No shared Coordination register was edited.

## 15. What is required to close the remaining gaps

1. Provide an owner-approved, exact-SHA AST execution path that actually runs TypeScript 5.9.3 Compiler API + TypeChecker over the full 698-file source inventory and exports callsites, call edges, route/worker reachability, raw-driver/default-fallback consumers and unresolved edges.
2. Make the dedicated W-3.1 Tenant PostgreSQL workflow executable against a current approved ref/trigger; verify PG16 and PG17. This likely requires a separate owner-approved workflow/trigger change because the current workflow targets a non-existent feature branch and has no manual dispatch. This task did not make that change.
3. Run a production-built HTTP + PostgreSQL Tenant A/B acceptance matrix on the exact candidate SHA: cookie routes, API v1 routes, read/write/delete/list/search/notifications, revoked/suspended membership, mapping lifecycle, retries and background workers, with physical data placement and default-namespace checks.
4. Add or locate no code by assumption: the full matrix and AST outputs must be independently reviewed and attached as evidence before AUDIT-008/009 can be closed.
5. Re-run the complete required backend/security/DB suite on the exact final candidate SHA and retain readable logs and artifacts.
6. Obtain owner/coordinator review of this handoff; do not merge PR #136/#137 or admit real customer data on the basis of this report.

## 16. Final decision

**BLOCKED — GitHub-native read-only verification completed to the extent exposed by current repository state and connector permissions.** Exact-main CI is green (4/4 jobs), including mandatory live PostgreSQL 16 tenancy tests and security R4/R4b/R5. However, AST/TypeChecker evidence is absent, dedicated W-3.1 PG17 Tenant acceptance is not present on main, raw logs are unavailable, and source-level default-namespace/ALS risks remain.

**AUDIT-008 OPEN / CRITICAL. AUDIT-009 OPEN / HIGH. Tenant Isolation NOT VERIFIED. SaaS customer-data admission NO-GO. Merge readiness NOT APPROVED.**
