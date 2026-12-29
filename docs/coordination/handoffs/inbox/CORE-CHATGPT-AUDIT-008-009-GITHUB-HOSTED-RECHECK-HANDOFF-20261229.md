# CORE Agent B — AUDIT-008/009 GitHub-hosted recheck handoff

**Date:** 2026-12-29  
**Repository:** `avsuglobov/Var3-Qwen`  
**Immutable target:** `main@3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`  
**Live main at recheck:** `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` (unchanged)  
**Coordination at recheck start:** `ef090e8484f413ee03349ec39246fac8973bb32f` (previously `42b751915e1e2748b95a5ce427d3ca60ba0963b4`)  
**Scope:** verification only; exact target SHA preserved.

## Executive disposition

- **AUDIT-008:** INCONCLUSIVE / CRITICAL / OPEN.
- **AUDIT-009:** INCONCLUSIVE / HIGH / OPEN.
- **Customer-data admission:** NO-GO.
- **Target-SHA Tenant HTTP/SQL:** NOT RUN on PG16 and NOT RUN on PG17.
- **Target-SHA AST/call graph:** NOT RUN.
- **Generic exact-SHA CI:** PASS (4/4 jobs), but not Tenant acceptance.
- **Independent second-person review:** NOT PERFORMED.

## Required preparation and SHA control

Read `AGENTS.md`, `docs/coordination/AGENT_MANDATORY_GATE.md`, `MASTER_DEVELOPMENT_ROADMAP.md`, `PROJECT_NEXT_STEPS.md`, `BRANCH_SYNC_MATRIX.md`, `README.md`, `WORKSTREAMS.md`, `HANDOFF_REGISTER.md`, `DECISIONS.md`, `BLOCKERS.md`, `INTEGRATION_STATUS.md`, `INTEGRATION_CONTRACTS.md`, `BASELINE.md`, `MIGRATION_REGISTER.md`, `LIVE_BRANCH_REGISTRY.md`, assigned 140-stage prompt and prior handoff at current Coordination HEAD.

Live refs were checked again. `main` exactly matches immutable target; no substitution. Coordination advanced to `ef090e8484f413ee03349ec39246fac8973bb32f`. The current decisions retain CORE read-only P0-TI-00 restrictions for local/shared DB activity; the new owner instruction permits existing GitHub-hosted workflows and disposable DB services, but does not permit workflow edits, branch/PR creation or security bypasses.

The original local handoff file was available and its SHA-256 was independently recomputed: `9abbd6136daf057f3711c0d0e4f5ee0332e01469b4ea903872ed1f1ff2b43dbf` (exact match). This checksum belongs only to that original local file, not to this new report.

The prior published Coordination handoff blob `631706fd56a0ad62ede6fa9d952750839ec264ba` had 140 rows: 58 PASS, 12 PARTIAL, 62 BLOCKED, 6 NOT RUN, 2 INCONCLUSIVE. Coordinator review explicitly flagged unsupported runtime PASS rows 088–092, 100–101 and 107–110. The ledger below keeps those stages BLOCKED. The earlier local source handoff had already marked those runtime stages BLOCKED (49 PASS / 6 PARTIAL / 85 BLOCKED). This recheck supersedes neither source artifact; it records a new, evidence-grounded ledger.

## Existing hosted workflow feasibility

`.github/workflows/core-hosted-e2e.yml` is active (workflow ID `470968137`) but its triggers are only:
- push to `core/CORE-GHA-E2E-20261228` or `core/P0-tenant-isolation-preparation`;
- pull request targeting `main` or `core/P0-tenant-isolation-preparation`.

There is no `workflow_dispatch`. A push to `main` does not match. Exact-target lookup found one `push` run (generic CI) and zero `pull_request` runs. No failed jobs on the target SHA existed to rerun. No supported manual dispatch path was available. Creating a branch/PR/commit merely to trigger this workflow would violate the task boundaries. Workflow definitions/triggers were not changed.

## Exact-target Actions run

[CI run 52311669501](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52311669501) — `head_sha=3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`, `push`, SUCCESS.

| Job | Job ID | Status | Scope | Logs |
|---|---:|---|---|---|
| Quality/tests/eval/production build | 161783550813 | SUCCESS | PG16 disposable service; npm ci; Vitest; production build | [job log](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52311669501/job/161783550813) |
| Security R4/R4b/R5 | 161783551252 | SUCCESS | Security E2E with isolated file DB; not Tenant HTTP on PostgreSQL | [job log](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52311669501/job/161783551252) |
| W-4 entitlement PG16 | 161783551386 | SUCCESS | Disposable postgres:16-alpine; `PostgreSQL 16: ready`; entitlement projection | [job log](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52311669501/job/161783551386) |
| W-4 entitlement PG17 | 161783551404 | SUCCESS | Disposable postgres:17-alpine; `PostgreSQL 17: ready`; entitlement projection | [job log](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52311669501/job/161783551404) |

All four jobs succeeded and their disposable service containers were stopped. This proves hosted PG16/17 availability and generic CI only. The security job used file storage; W-4 jobs are not AUDIT-008/009. Artifacts endpoint for run 52311669501 returned **0 artifacts**.

## Historical dedicated Tenant run — not target evidence

[CORE hosted E2E run 52246874705](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52246874705) succeeded 7/7 jobs on `1bc6d24a30537ae308f4d61e83e52c72bbafac58`, not target SHA. It included AST, PG16/17 Tenant and real-HTTP jobs, and a required gate. Five artifacts existed:

- [tenant-http-pg16](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18030511196) — SHA-256 `17df209406707c53de22c8714c99b623f3cb64e76b4fdcc4aeb2f64d9bf7af9b`.
- [tenant-vitest-pg16](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18030457185) — SHA-256 `19f12b75ff0dca12e5ba0cf8fbdd82b24498a8df3ac1e40839f4e429f5eb59d5`.
- [tenant-http-pg17](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18030352696) — SHA-256 `75e405e86d89ea111cc17dbf3225f3e5a244a927d6e4b562ed911c48442b4768`.
- [tenant-vitest-pg17](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18030088351) — SHA-256 `37b40a153d898df2c1c5a95a4651d98101688979973281f11a47b83cc387f5dc`.
- [core-ast](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18029682635) — SHA-256 `20afe58bcbaae07b9b1232165f777e6a30e4e6aa62d987339ba08d4206d67e12`.

GitHub compare confirms target is 7 commits ahead of that run and includes a change to `web/e2e/tenant-http.check.mjs` (121 additions, 1 deletion). Historical evidence is not transferable to target SHA.

## Destructive harness safety

At target SHA, `web/e2e/tenant-http.check.mjs` reads `TEST_DATABASE_URL || DATABASE_URL`, checks only for non-empty value, and executes `TRUNCATE ... CASCADE` (line 183). The script itself does not enforce a loopback/disposable-host allowlist. Manual invocation with an unknown URL is unsafe. The dedicated workflow, if triggered unchanged, hardcodes DB variables to `127.0.0.1:5432` and creates a fresh `postgres:${ matrix.pg }-alpine` service per job; that workflow was not run on target SHA.

## Target-SHA runtime matrix

| Scenario | PG16 | PG17 |
|---|---|---|
| Tenant-specific disposable DB + schema/fixtures | NOT RUN | NOT RUN |
| Production `next start` against Tenant DB | NOT RUN | NOT RUN |
| Session A/B positive controls | NOT RUN | NOT RUN |
| Cross-Tenant direct-ID read denial | NOT RUN | NOT RUN |
| Cross-Tenant list/count/search denial | NOT RUN | NOT RUN |
| Cross-Tenant create/update/delete fencing | NOT RUN | NOT RUN |
| Missing/invalid Workspace and authoritative membership unavailable fail-closed | NOT RUN | NOT RUN |
| Concurrent A/B ALS context isolation | NOT RUN | NOT RUN |
| Persisted SQL ownership / no default-pool fallback | NOT RUN | NOT RUN |
| API-key A/B Workspace, role, revoke, invalid-key matrix | NOT RUN | NOT RUN |
| Cleanup evidence for Tenant HTTP resources | NOT RUN | NOT RUN |

## Evidence classification and verdicts

- **Source review:** PARTIAL. Guards/wrappers and three `/api/v1` routes were inspected; `currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID` fallback remains. Exhaustive TypeChecker/call graph not run.
- **Automated runtime on target SHA:** generic CI PASS only; dedicated Tenant HTTP/SQL and AST workflow NOT RUN.
- **Independent review:** NOT PERFORMED.
- **AUDIT-008:** INCONCLUSIVE / CRITICAL / OPEN.
- **AUDIT-009:** INCONCLUSIVE / HIGH / OPEN.
- **Customer data:** NO-GO.

No product code, tests, fixtures, manifests, lockfiles, workflows, secrets, permissions, branch protection, DB, SQL/DDL, generation epochs or security semantics changed. No product branch, product commit, PR, merge, deploy, migration, route admission or customer-data action occurred. Only the separately authorized docs-only Coordination commit publishes this handoff.

## Full 140-stage ledger

Each row is an individually assigned status; the status is deliberately not promoted based on unrelated CI or historical SHA evidence.

001 PASS — Confirm repository identity is exactly avsuglobov/Var3-Qwen.
002 PASS — Fetch live main ref and record full HEAD SHA.
003 PASS — Compare live main with assignment target SHA and record whether identical.
004 PASS — Preserve assignment SHA as immutable target; do not silently substitute another SHA.
005 PASS — Fetch live Coordination ref and record full SHA.
006 PASS — Fetch prior 120-stage prompt and verify its scope/restrictions.
007 PASS — Fetch prior Qwen initial audit record.
008 PASS — Fetch previous CORE retry handoff and read coordinator notes.
009 PASS — Fetch current auth.ts, api-keys.ts, store.ts and Workspace context at target SHA.
010 PASS — Fetch core-hosted-e2e.yml at target SHA and inspect triggers.
011 PASS — Fetch AST audit script and real-HTTP test script/command.
012 PASS — Inspect PR #136 history and historical findings without treating them as current runtime proof.
013 PASS — Inspect current Coordination decisions, mandatory gates and blockers.
014 PASS — Confirm no authority to implement, migrate, admit routes, merge or deploy.
015 PASS — Create evidence manifest with exact SHA, environment and planned scenarios.
016 PARTIAL — Identify whether an isolated repository checkout/worktree is available.
017 PASS — Identify available shell/runtime execution mechanism.
018 PASS — Record OS and architecture.
019 PASS — Record Node.js version.
020 PASS — Record npm/package-manager version matching repository lockfile.
021 PASS — Identify Docker/Podman availability and version.
022 PASS — Confirm ability to start disposable PostgreSQL 16/17 containers.
023 BLOCKED — Confirm local loopback HTTP availability for the test runner.
024 PASS — Confirm disk/memory resources for two independent runs.
025 PARTIAL — Check whether DB credential variable names are present without exposing values.
026 PASS — Confirm no secret-bearing environment values are printed or persisted.
027 PARTIAL — Confirm isolated dependency cache/install path.
028 BLOCKED — Confirm unique port allocation and no existing app server reuse.
029 PASS — Record exact prerequisite errors and mark dependent stages BLOCKED.
030 PASS — Choose safest execution path without modifying repository refs.
031 PASS — Create isolated temporary checkout/worktree at exact assignment SHA.
032 PASS — Verify checkout HEAD equals 3efbb84e6bdbc16fe462bb6733f855d74e3f23a3.
033 PARTIAL — Record tracked working-tree status before setup.
034 PARTIAL — Verify no local tracked changes are present.
035 PASS — Read guardApi and record source line references.
036 PASS — Trace ALS context creation before first await.
037 PASS — Trace durable Tenant/Workspace resolution and failure branches.
038 PASS — Trace same-store context update after await.
039 PARTIAL — Trace every caller/consumer of guardApi and guardTenantApi.
040 PARTIAL — Identify Tenant data routes not using withTenantWorkspace.
041 PASS — Trace withTenantWorkspace execution boundary and handler lifetime.
042 PASS — Trace runWithWorkspace and AsyncLocalStorage.run semantics.
043 PASS — Trace currentWorkspaceId and default Workspace fallback.
044 PARTIAL — Inventory every store/driver consumer of the fallback.
045 PASS — Read guardV1 and explicit API-key Workspace binding rules.
046 PASS — Trace withV1 and handler execution inside runWithWorkspace.
047 PASS — Inventory all v1 routes and wrapper exceptions.
048 PASS — Trace API-key disable/revocation, roles and durable membership checks.
049 BLOCKED — Run existing AST audit read-only and preserve sanitized output.
050 PARTIAL — Produce source call-graph coverage matrix without inferring runtime behavior.
051 PASS — Provision fresh disposable PostgreSQL 16.
052 PASS — Verify PostgreSQL major version 16.
053 BLOCKED — Create unique empty PG16 test database.
054 PASS — Confirm connection target is only the disposable local PG16 instance.
055 PASS — Install lockfile dependencies in isolated checkout.
056 BLOCKED — Run supported schema/migration setup against PG16 disposable DB.
057 BLOCKED — Capture migration output and exit status.
058 PARTIAL — Verify PG16 schema readiness.
059 BLOCKED — Create synthetic Tenant A/B using supported fixtures/contracts.
060 BLOCKED — Create Workspace A/B and authoritative Tenant mappings.
061 BLOCKED — Create synthetic User A/B.
062 BLOCKED — Create durable memberships and roles using supported helpers.
063 BLOCKED — Verify A/B mappings are distinct and persisted.
064 BLOCKED — Record initial row counts and owner columns.
065 BLOCKED — Mark PG16 setup PASS only with proven assertions; otherwise BLOCKED/FAIL.
066 PASS — Build production application against PG16 database.
067 PASS — Record production build exit code and sanitized output.
068 BLOCKED — Start actual production next start entry point.
069 BLOCKED — Verify health/readiness using real listening process.
070 BLOCKED — Create isolated authenticated sessions for User A and User B.
071 BLOCKED — Verify positive control A reads only A-owned data.
072 BLOCKED — Verify positive control B reads only B-owned data.
073 BLOCKED — Verify A cannot read known B record by direct ID.
074 BLOCKED — Verify B cannot read known A record by direct ID.
075 BLOCKED — Verify A list/count/search does not expose B records.
076 BLOCKED — Verify B list/count/search does not expose A records.
077 BLOCKED — Verify A write persists with Workspace A ownership.
078 BLOCKED — Verify B write persists with Workspace B ownership.
079 BLOCKED — Verify A cannot mutate/delete B records.
080 BLOCKED — Verify B cannot mutate/delete A records.
081 BLOCKED — Verify unauthenticated and no-active-Workspace requests fail closed.
082 BLOCKED — Verify invalid/stale/mismatched Workspace selection fails closed.
083 BLOCKED — Verify denied requests do not read/write default Workspace data.
084 BLOCKED — Run sequential interleaved A/B operations and inspect ownership.
085 BLOCKED — Preserve HTTP and database evidence without inventing route/payload contracts.
086 BLOCKED — Run concurrent A/B reads with correlation IDs.
087 BLOCKED — Run concurrent A/B writes with unique record tags.
088 BLOCKED — Run concurrent mixed reads/writes to expose ALS context bleed.
089 BLOCKED — Repeat concurrency scenario and document iteration count.
090 BLOCKED — Verify every created row has expected Workspace/Tenant owner.
091 BLOCKED — Verify no cross-Tenant response contains other Tenant identifiers/data.
092 BLOCKED — Verify notification/outbox/audit side effects are correctly scoped where supported.
093 BLOCKED — Verify failed/denied requests create no rows or side effects.
094 BLOCKED — Capture sanitized test artifacts and logs.
095 BLOCKED — Stop production server and dispose PG16 database/container after evidence is saved.
096 PASS — Provision fresh disposable PostgreSQL 17.
097 PASS — Verify PostgreSQL major version 17.
098 BLOCKED — Create fresh isolated PG17 database and confirm target.
099 BLOCKED — Run supported schema/migration setup against PG17.
100 BLOCKED — Recreate synthetic Tenant A/B, Workspace A/B, users and memberships.
101 BLOCKED — Verify PG17 mappings are distinct and persisted.
102 BLOCKED — Build production application against PG17 database.
103 BLOCKED — Start actual production next start entry point on PG17.
104 BLOCKED — Create isolated sessions for synthetic User A and User B.
105 BLOCKED — Repeat positive A/A and B/B controls.
106 BLOCKED — Repeat direct-ID cross-Tenant read denial both directions.
107 BLOCKED — Repeat list/count/search cross-Tenant denial both directions.
108 BLOCKED — Repeat writes, persisted ownership and cross-Tenant update/delete denial.
109 BLOCKED — Repeat no-Workspace, invalid-Workspace and default-fallback denial.
110 BLOCKED — Preserve PG17 HTTP and persisted-row evidence.
111 PASS — Discover actual v1 API route contracts and supported test fixtures.
112 BLOCKED — Create synthetic API key explicitly bound to Workspace A.
113 BLOCKED — Create synthetic API key explicitly bound to Workspace B.
114 BLOCKED — Verify A key positive control against A-scoped endpoint.
115 BLOCKED — Verify B key positive control against B-scoped endpoint.
116 BLOCKED — Verify A key cannot read/list/mutate/delete B records.
117 BLOCKED — Verify B key cannot read/list/mutate/delete A records.
118 BLOCKED — Verify missing/default Workspace-bound keys are rejected with actual status.
119 BLOCKED — Verify revoked, invalid and mismatched Tenant/Workspace keys fail closed.
120 BLOCKED — Verify admin/manager/viewer role restrictions on supported routes.
121 BLOCKED — Repeat v1 matrix on PG16 and PG17 under concurrent A/B requests.
122 BLOCKED — Inspect persisted rows and sanitized audit/last-used effects; confirm no key material leakage.
123 PASS — Query GitHub Actions runs for exact target SHA and push event.
124 PASS — Query GitHub Actions runs for exact target SHA and pull_request event.
125 PASS — Inspect whether core-hosted-e2e.yml ran on exact target SHA.
126 BLOCKED — If it ran, inspect all required jobs and exact head SHA.
127 BLOCKED — Download/read AST, PG16, PG17 and HTTP JSON artifacts; verify SHA binding.
128 PASS — Distinguish generic CI success from real-HTTP Tenant acceptance.
129 PASS — If hosted real-HTTP run absent, mark NOT RUN; do not trigger via unauthorized changes.
130 PASS — Record workflow trigger limitation and minimal coordinator-only future-run proposal.
131 PASS — Build exactly 140 individual stage-ledger rows.
132 PARTIAL — Include command, environment, exit code and artifact reference for each executed test stage.
133 PASS — Mark each blocked/not-run stage individually with exact missing prerequisite.
134 PASS — Produce separate AUDIT-008 and AUDIT-009 verdicts.
135 PARTIAL — Provide separate PG16 and PG17 results and identify discrepancies.
136 PARTIAL — Provide source route coverage and unwrapped/bypass route list.
137 PASS — State whether evidence is local isolated runtime, hosted CI, source-only or combination.
138 PASS — Publish final handoff to Coordination without violating no-commit/no-branch constraints.
139 PASS — Fetch saved Coordination handoff and verify blob SHA, contents and 140 ledger entries.
140 PASS — Return coordinator summary with verdicts, exact SHA, PG evidence, run IDs/artifacts and no-change declaration.

**Ledger totals:** PASS=60, PARTIAL=13, BLOCKED=67, NOT RUN=0, FAIL=0, INCONCLUSIVE=0 (140 unique stage IDs, 001–140).