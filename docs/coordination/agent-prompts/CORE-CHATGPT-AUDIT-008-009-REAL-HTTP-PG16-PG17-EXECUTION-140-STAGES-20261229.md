# CORE ChatGPT — AUDIT-008 / AUDIT-009: REAL-HTTP TENANT ISOLATION EXECUTION
## 140-stage verification assignment

**Repository:** `avsuglobov/Var3-Qwen`  
**Control/documentation branch:** `Coordination`  
**Target code branch:** `main`  
**Target immutable code SHA at assignment creation:** `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`  
**Historical defect SHA:** `a31262264c97db5b0fa04ea3b80563a5a239b660`  
**Prior failed-at-environment handoff:** `docs/coordination/handoffs/inbox/AUDIT-008-009-POSTFIX-REAL-HTTP-VERIFICATION-120-STAGES-HANDOFF-20261229.md`  
**Prior source-review prompt:** `docs/coordination/agent-prompts/AUDIT-008-009-POSTFIX-REAL-HTTP-VERIFICATION-120-STAGES-20261229.md`  
**New final handoff path:** `docs/coordination/handoffs/inbox/CORE-CHATGPT-AUDIT-008-009-REAL-HTTP-PG16-PG17-EXECUTION-HANDOFF-140-STAGES-20261229.md`  
**Role:** CORE ChatGPT — execution owner for isolated technical verification; evidence author.  
**Priority:** CRITICAL — prove or disprove tenant isolation using actual production-entrypoint HTTP requests and PostgreSQL 16/17.

---

## 0. Assignment purpose and current facts

A previous agent reported AUDIT-008 and AUDIT-009 as INCONCLUSIVE because its environment had no repository checkout, Node runtime or disposable PostgreSQL. That report did not perform current-source line tracing or runtime tests. The coordinator then independently inspected current source at the target SHA and observed:

- `web/lib/server/auth.ts`: `guardApi` establishes Workspace ALS context before the first await and updates the inherited store after durable Tenant resolution; `withTenantWorkspace` re-resolves durable context and invokes the handler inside `runWithWorkspace`.
- `web/lib/server/api-keys.ts`: `guardV1` rejects missing/default Workspace binding; `withV1` invokes the handler through `runWithWorkspace`.
- `web/lib/server/store.ts`: the `currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID` fallback still exists, so missing context remains security-significant.
- `.github/workflows/core-hosted-e2e.yml`: contains a production-`next start` real-HTTP two-Tenant acceptance job with PostgreSQL 16/17 matrix and JSON artifacts. Its push triggers target CORE branches; pull_request targets PRs into `main` and the CORE integration branch. A direct push to `main` does not trigger this workflow.
- The previous CI lookup found a successful generic CI run on the target SHA, but no verified real-HTTP PG16/17 run IDs or artifacts on that exact SHA.

These are source-level observations, not proof of runtime isolation. Re-fetch the live files and verify every fact before relying on it. If `main` moved, record both the assignment SHA and the new live SHA; do not silently substitute one for the other. The decisive target remains the exact SHA listed above unless the coordinator explicitly changes it.

## 1. Authority, execution boundaries and non-negotiable rules

1. This is a verification-only assignment. It does NOT authorize product implementation, refactoring, migrations, route admission, merge, deployment or customer-data use.
2. Do not edit tracked product source, tests, workflow files, branch protection, required checks, configuration or migration files.
3. You may create disposable, untracked test fixtures/scripts in a temporary directory or isolated worktree solely to execute existing test contracts; remove them after collecting evidence. Do not commit them.
4. Use only disposable local/ephemeral PostgreSQL 16 and PostgreSQL 17 instances. Never connect to production, staging, shared, customer or personal databases.
5. Use synthetic Tenant A/B, Workspace A/B, users, memberships, API keys and records. Never use real customer identifiers or secrets.
6. Run actual HTTP requests against the production server entry point (`next build` + `next start`, or the exact supported production runtime specified by the repository). Direct handler invocation and unit tests are supplementary only.
7. Do not claim real-HTTP acceptance from unit tests, mocked fetch, direct route imports, source inspection or a development server.
8. Preserve all auth/RBAC, Tenant/Workspace fencing, API-key scope, default-workspace denial, webhook admission, fail-closed behavior and security invariants.
9. Never weaken, skip, quarantine, rewrite or delete tests to obtain a green result. Never modify CI required checks or workflow triggers.
10. Do not create branches, pull requests, tags, commits, merge, rebase, force-push, retarget or close PRs. Do not dispatch or rerun hosted workflows unless the exact workflow already exposes a supported manual trigger and the action is strictly read-only; otherwise report that hosted execution is unavailable. Do not create a PR merely to trigger CI.
11. Do not use any existing shared database. If the available execution environment cannot provision disposable PostgreSQL 16 and 17, stop the relevant runtime stages as BLOCKED and explain precisely what resource is missing. Do not fabricate test output.
12. A failed or unavailable check is not PASS. Distinguish PASS, FAIL, BLOCKED, NOT RUN and INCONCLUSIVE.
13. Do not claim independent second-person review if none occurred. CORE self-review is not an independent reviewer.
14. Keep all evidence, logs and artifacts sanitized. Never publish passwords, API keys, session cookies, authorization headers or full secret-bearing environment dumps.
15. Do not close AUDIT-008/009 based only on source review. No customer data until the coordinator separately approves a Go decision.

## 2. Required execution strategy

First inspect the agent's available execution environment. If an isolated checkout, shell, Node.js, Docker/Podman and network access to local containers are available, use them. If tools differ, use the closest supported equivalent and record versions. Do not assume the previous agent's limitations apply to this agent.

Preferred execution:
- checkout the exact target SHA into an isolated temporary worktree;
- use Node.js 22 (or repository-pinned version);
- install dependencies with the repository's lockfile in the isolated checkout;
- provision disposable PostgreSQL 16 and 17 independently;
- use the repository's existing real-HTTP Tenant test command and fixtures wherever possible;
- run production build and start the real production server;
- capture raw HTTP status/body summaries and persisted-row ownership assertions;
- run both sequential and concurrent Tenant A/B scenarios;
- repeat the same test suite separately against PG16 and PG17;
- clean up all containers, databases, processes and temporary credentials.

Do not stop after finding that a CI workflow does not trigger on direct push to main. The primary goal is to execute locally/within your isolated runtime. The CI trigger limitation only affects hosted evidence. If local execution is available, run it. If not, report the exact missing capability and provide a safe, minimal execution-enablement proposal without changing the repository.

## 3. Required test design

### AUDIT-008 — session-authenticated Tenant API and ALS propagation
Use two independent synthetic Tenants:
- Tenant A / Workspace A / User A / admin membership.
- Tenant B / Workspace B / User B / admin membership.

Exercise supported real application endpoints that persist and read Workspace-scoped records. Discover actual route contracts from the repository; do not invent endpoint names or payloads. For each supported operation:
- A creates a uniquely tagged record; B cannot read, list, mutate, delete, count or receive it.
- B creates a uniquely tagged record; A cannot read, list, mutate, delete, count or receive it.
- An authenticated user with no active Workspace is denied before any data access.
- A user with membership in Tenant A cannot select or switch into Tenant B without an authorized membership.
- Missing, invalid, stale or mismatched Tenant/Workspace mapping fails closed (403/404/503 according to the actual contract), never falls back to default Workspace data.
- Verify physical persisted rows and Workspace/Tenant ownership columns or the repository's authoritative mapping, not merely API response filtering.
- Run requests sequentially and concurrently with interleaved A/B operations to expose ALS context bleed.
- Test GET/HEAD and all relevant write methods separately; do not assume GET proves write isolation.
- Verify notifications, audit events, background/outbox side effects only if the existing test contract exposes them; prove their Tenant/Workspace scope.

### AUDIT-009 — v1 API key Workspace scope
Use synthetic API keys independently bound to Workspace A and Workspace B:
- A key can access only its own Workspace and permitted role/scope.
- B key cannot read, list, mutate, delete or count A records and vice versa.
- A missing Workspace binding, explicit default binding, revoked key, invalid key, wrong Tenant membership or mismatched Workspace binding is denied fail-closed.
- Verify role restrictions (admin/manager/viewer) against actual route contracts.
- Run sequential and concurrent cross-Tenant requests through real HTTP.
- Inspect persisted rows to prove correct Workspace ownership and absence of cross-Tenant writes.
- Confirm audit/last-used updates do not broaden access and do not leak key material.
- Inventory v1 routes and prove each data-bearing route uses the intended `withV1` / scoped execution path or document every exception.

### Cross-cutting runtime checks
- Start the built production application with `next start`, not `next dev`.
- Confirm the HTTP client reaches the actual listening server process and record its PID/port in sanitized evidence.
- Use isolated cookie jars/authorization headers per synthetic identity.
- Include positive controls (A can read A; B can read B) and negative controls (A cannot read B; B cannot read A).
- Check no default Workspace fallback can expose or absorb Tenant data.
- Check no cross-request state leakage under parallel load.
- Capture database row counts and ownership before/after each scenario.
- Repeat on PostgreSQL 16 and 17 from fresh disposable databases.

## 4. Evidence requirements

For each PG version attach or persist:
- exact tested source SHA and `git status` (clean tracked tree);
- OS/runtime versions, Node and package manager versions;
- PostgreSQL server version output;
- migration/setup command and success output (only disposable DB);
- exact production build and start commands with exit codes;
- HTTP test command and exit code;
- scenario matrix with request method, route, actor, expected result, actual status and assertion;
- redacted request/response evidence;
- persisted DB row ownership evidence;
- sequential and concurrency test outcomes;
- sanitized logs for failures;
- JSON artifacts generated by the repository's test harness;
- cleanup confirmation for containers, DBs and processes.

For hosted GitHub evidence:
- only cite runs whose `head_sha` exactly equals the tested target SHA;
- inspect the run's jobs and downloadable artifacts;
- a generic CI success is not real-HTTP proof;
- a workflow definition is not proof that the workflow ran;
- if hosted workflow was not triggered for the exact SHA, state NOT RUN/BLOCKED and do not imply otherwise.

## 5. Verdict criteria

Assign separate verdicts:
- **FIXED-VERIFIED** only if the full required real-HTTP PG16 and PG17 positive/negative, persisted-row and concurrency matrix passes on the exact tested SHA, with sufficient artifacts and no unresolved bypass route.
- **REGRESSION** if any previously reported isolation failure reproduces.
- **CONFIRMED** if the historical defect remains present in the current runtime/source path.
- **INCONCLUSIVE** if required evidence is missing, environment is incomplete, a test cannot be run, or route coverage is insufficient.

Keep severity at least the historical level unless evidence justifies a documented reassessment. If any cross-Tenant disclosure or write is reproduced, stop further mutation tests, preserve sanitized evidence, classify as FAIL/REGRESSION, and do not attempt a code fix under this assignment.

---

## 6. Mandatory 140-stage ledger

Every stage below must receive its own status and evidence reference. Do not group stage ranges in the final ledger.

### Phase A — repository identity and authority (001–015)
001. Confirm repository identity is exactly `avsuglobov/Var3-Qwen`.
002. Fetch live `main` ref and record full HEAD SHA.
003. Compare live `main` with assignment target SHA and record whether identical.
004. If main moved, preserve assignment SHA as target; do not silently test new HEAD.
005. Fetch live `Coordination` ref and record full SHA.
006. Fetch the prior 120-stage prompt and verify its scope and restrictions.
007. Fetch the prior Qwen initial audit record.
008. Fetch the previous CORE retry handoff and read its coordinator notes.
009. Fetch current `auth.ts`, `api-keys.ts`, `store.ts` and Workspace context implementation at target SHA.
010. Fetch current `core-hosted-e2e.yml` at target SHA and inspect trigger configuration.
011. Fetch the AST audit script and the real-HTTP test script/command.
012. Inspect PR #136 history and historical finding evidence without treating it as current runtime proof.
013. Inspect relevant current Coordination decisions, mandatory gates and blockers.
014. Confirm no permission exists here to implement, migrate, admit routes, merge or deploy.
015. Create a test evidence manifest with exact SHA, environment and planned scenarios.

### Phase B — execution environment discovery (016–030)
016. Identify whether an isolated repository checkout/worktree is available.
017. Identify available shell/runtime execution mechanism.
018. Record OS and architecture.
019. Record Node.js version.
020. Record npm/pnpm/yarn version matching repository lockfile.
021. Identify Docker or Podman availability and version.
022. Confirm ability to start disposable PostgreSQL containers.
023. Confirm local loopback HTTP access from the test runner.
024. Confirm sufficient disk and memory for two independent test runs.
025. Confirm no production/staging/shared database credentials are present in test environment.
026. Confirm no secret-bearing environment variables will be printed or persisted.
027. Confirm repository dependency cache/install path is isolated.
028. Confirm port allocation is unique and no existing app server is reused.
029. If any prerequisite is unavailable, record exact command/error and mark dependent stages BLOCKED.
030. Decide and document the safest available execution path without modifying repository refs.

### Phase C — immutable checkout and source trace (031–050)
031. Create isolated temporary checkout/worktree at exact assignment SHA.
032. Verify checkout HEAD equals `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`.
033. Record tracked working-tree status before setup.
034. Verify no local changes are present.
035. Read `guardApi` in the exact checkout and record line references.
036. Trace ALS context creation before first await.
037. Trace durable Tenant/Workspace resolution and failure branches.
038. Trace same-store context update after await.
039. Trace every caller/consumer of `guardApi` and `guardTenantApi`.
040. Identify Tenant data routes that do not use `withTenantWorkspace`.
041. Trace `withTenantWorkspace` execution boundary and handler lifetime.
042. Trace `runWithWorkspace` implementation and ALS run semantics.
043. Trace `currentWorkspaceId` and default Workspace fallback.
044. Inventory every data store/driver using the fallback.
045. Read `guardV1` and record explicit API-key Workspace binding rules.
046. Trace `withV1` and prove handler invocation occurs inside `runWithWorkspace`.
047. Inventory every v1 route and identify wrapper bypasses/exceptions.
048. Trace API-key revocation, role and durable Tenant membership checks.
049. Run the existing AST audit read-only and preserve its raw sanitized output.
050. Produce a source call-graph coverage matrix; do not infer runtime behavior from source alone.

### Phase D — isolated PostgreSQL 16 setup (051–065)
051. Provision a fresh disposable PostgreSQL 16 instance.
052. Verify server reports major version 16.
053. Create a unique empty test database.
054. Confirm the connection string targets only the disposable local instance.
055. Install dependencies from lockfile in isolated checkout.
056. Run the repository's supported disposable-DB schema/migration setup.
057. Capture migration output and exit status.
058. Verify schema readiness without inspecting unrelated databases.
059. Create synthetic Tenant A and Tenant B using supported fixtures/contracts.
060. Create Workspace A and Workspace B with authoritative Tenant mappings.
061. Create synthetic User A and User B.
062. Create durable memberships and roles using supported seed/test helpers.
063. Verify the A/B mappings are distinct and persisted.
064. Record initial row counts and relevant ownership columns.
065. Mark PG16 setup PASS only if all assertions are proven; otherwise BLOCKED/FAIL.

### Phase E — production HTTP runtime on PostgreSQL 16 (066–085)
066. Build the application in production mode against the PG16 test database.
067. Record build exit code and sanitized output.
068. Start application with actual `next start` production entry point.
069. Verify health/readiness using the real listening process.
070. Create isolated authenticated sessions for User A and User B.
071. Verify positive control: A reads only A-owned baseline data.
072. Verify positive control: B reads only B-owned baseline data.
073. Verify A cannot read a known B record by direct identifier.
074. Verify B cannot read a known A record by direct identifier.
075. Verify A list/count/search does not expose B records.
076. Verify B list/count/search does not expose A records.
077. Verify A write is persisted with Workspace A ownership.
078. Verify B write is persisted with Workspace B ownership.
079. Verify A cannot mutate or delete B records.
080. Verify B cannot mutate or delete A records.
081. Verify unauthenticated and no-active-Workspace requests fail closed.
082. Verify invalid/stale/mismatched Workspace selection fails closed.
083. Verify no denied request reads or writes default Workspace data.
084. Run sequential interleaving A/B operations and inspect persisted ownership after each.
085. Preserve HTTP and database evidence; no unsupported route or payload assumptions.

### Phase F — PostgreSQL 16 concurrency and side effects (086–095)
086. Run concurrent A/B reads with unique request correlation IDs.
087. Run concurrent A/B writes with unique record tags.
088. Run concurrent mixed reads/writes to expose ALS context bleed.
089. Repeat the concurrency scenario enough times to detect nondeterministic leakage; document iteration count.
090. Verify every created row has the expected Workspace/Tenant owner.
091. Verify no cross-Tenant response contains other Tenant identifiers or data.
092. Verify notification/outbox/audit side effects are correctly scoped where supported.
093. Verify failed/denied requests do not create rows or side effects.
094. Capture raw sanitized test artifacts and logs.
095. Stop the production server and cleanly dispose PG16 database/container after evidence is saved.

### Phase G — PostgreSQL 17 setup and production HTTP (096–110)
096. Provision a fresh disposable PostgreSQL 17 instance.
097. Verify server reports major version 17.
098. Create a fresh isolated database and confirm its target.
099. Run supported schema/migration setup against PG17.
100. Recreate synthetic Tenant A/B, Workspace A/B, users and memberships from scratch.
101. Verify mappings are distinct and persisted.
102. Build production application against PG17 database.
103. Start the actual production `next start` entry point.
104. Create isolated sessions for synthetic User A and User B.
105. Repeat positive A/A and B/B controls.
106. Repeat direct-ID cross-Tenant read denial both directions.
107. Repeat list/count/search cross-Tenant denial both directions.
108. Repeat writes, persisted ownership and cross-Tenant update/delete denial.
109. Repeat no-Workspace, invalid-Workspace and default-fallback denial.
110. Preserve PG17 HTTP and persisted-row evidence.

### Phase H — v1 API key isolation on PostgreSQL 16 and 17 (111–122)
111. Discover actual v1 API route contracts and supported test fixtures.
112. Create a synthetic API key explicitly bound to Workspace A.
113. Create a synthetic API key explicitly bound to Workspace B.
114. Verify A key positive control against A-scoped endpoint(s).
115. Verify B key positive control against B-scoped endpoint(s).
116. Verify A key cannot read/list/mutate/delete B records.
117. Verify B key cannot read/list/mutate/delete A records.
118. Verify missing/default Workspace-bound keys are rejected with actual contract status.
119. Verify revoked, invalid and mismatched Tenant/Workspace keys fail closed.
120. Verify role restrictions for admin/manager/viewer on supported routes.
121. Repeat the v1 matrix on both PostgreSQL versions and under concurrent A/B requests.
122. Inspect persisted rows and sanitized audit/last-used effects; confirm no key material leakage.

### Phase I — exact SHA CI and artifact verification (123–130)
123. Query GitHub Actions runs for exact target SHA and push event.
124. Query GitHub Actions runs for exact target SHA and pull_request event.
125. Inspect whether `core-hosted-e2e.yml` actually ran on the exact target SHA.
126. If it ran, inspect all required jobs and exact head SHA.
127. Download/read available AST, PG16, PG17 and real-HTTP JSON artifacts; verify content and SHA binding.
128. Distinguish generic CI success from real-HTTP Tenant acceptance.
129. If hosted real-HTTP run is absent, mark hosted evidence NOT RUN; do not trigger it via an unauthorized branch/PR or workflow change.
130. Record the workflow trigger limitation and a minimal coordinator-only proposal for a future approved exact-SHA hosted run.

### Phase J — evidence, verdict and handoff (131–140)
131. Build a stage-by-stage ledger with exactly 140 individual numbered rows.
132. Include command, environment, exit code and artifact reference for every executed test stage.
133. Mark every blocked/not-run stage individually with the exact missing prerequisite.
134. Produce separate AUDIT-008 and AUDIT-009 verdicts using the criteria above.
135. Provide separate PG16 and PG17 results and identify any discrepancy.
136. Provide source route coverage and any unwrapped/bypass route list.
137. State explicitly whether the evidence is local isolated runtime, hosted CI, source-only or a combination.
138. Write the final handoff to the exact path specified at the top on `Coordination`; preserve previous handoffs.
139. Fetch the saved handoff again and verify its blob SHA, complete contents and all 140 ledger entries.
140. Return a concise coordinator summary with verdicts, exact tested SHA, PG16/17 evidence, hosted run IDs/artifact links if any, residual blockers and explicit statement that no implementation/merge/deploy/customer-data action occurred.

---

## 7. Required handoff structure

The final handoff must contain:
1. Executive summary and separate AUDIT-008/AUDIT-009 verdicts.
2. Exact live refs and exact tested SHA.
3. Environment inventory and reproducibility details.
4. Source-level call graph and route coverage.
5. PostgreSQL 16 setup, real-HTTP results and row-ownership evidence.
6. PostgreSQL 17 setup, real-HTTP results and row-ownership evidence.
7. v1 API-key test matrix on both DB versions.
8. Sequential and concurrency results.
9. Exact-SHA GitHub Actions run IDs and artifact references, or explicit NOT RUN.
10. Independent reviewer status (never self-claim).
11. Full individual 140-stage ledger.
12. Residual risks, blocked prerequisites and safe next action.
13. Explicit no-change/no-merge/no-deploy/no-customer-data declaration.

## 8. Stop conditions

Stop the affected test sequence immediately if:
- any test unexpectedly connects to a non-disposable database;
- any cross-Tenant data disclosure or write is reproduced;
- fixture creation requires bypassing real auth or tenant constraints;
- a test requires changing security behavior or weakening a required check;
- the app unexpectedly binds to a public interface or exposes test credentials;
- cleanup cannot be verified.

On stop, preserve sanitized evidence, mark the stage FAIL/BLOCKED accurately, and do not patch the defect. Report to the coordinator.

**Final authority:** This prompt authorizes isolated verification only. It does not authorize implementation, migrations outside disposable test setup, SaaS route admission, production use, customer data, PR creation, merge, release or deployment.
