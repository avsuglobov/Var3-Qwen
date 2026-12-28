# AUDIT-008 / AUDIT-009 — POST-FIX REAL-HTTP TENANT ISOLATION VERIFICATION

**Repository:** `avsuglobov/Var3-Qwen`  
**Control branch:** `Coordination`  
**Role:** independent security verification / evidence reviewer.  
**Purpose:** close the evidence gap left by the Qwen readiness audit: independently verify the current post-fix state of AUDIT-008 and AUDIT-009 using the exact live `main` SHA, disposable PostgreSQL 16/17 and real HTTP through the production entry point.  
**Source report:** `docs/coordination/handoffs/inbox/EXTERNAL-GATES-READINESS-AND-OWNER-APPROVAL-PACKAGE-120-STAGES-HANDOFF-20261229.md` and the Qwen audit supplied by the owner.

## Authority and non-negotiable rules

- Start from the exact live repository state. Historical SHA `a31262264c97db5b0fa04ea3b80563a5a239b660` is historical evidence only; do not assume it is current.
- Read the original PR #136 evidence, current Coordination decisions, mandatory gates and prior CORE/DESIGN handoffs before testing.
- This is an independent verification task, not implementation authorization. Do not change application code, tests, workflows, migrations, infrastructure or configuration.
- Use disposable isolated PostgreSQL 16 and 17 only. Never connect to production, staging, shared databases or customer data.
- Run through the actual production server entry point and real HTTP. Unit tests or direct handler calls do not satisfy the decisive acceptance criteria.
- Preserve Tenant/Workspace fencing, auth/RBAC, API-key scope, webhook admission, required checks and fail-closed behavior. Never weaken a test or bypass a gate.
- If the required runtime is unavailable, report NOT RUN/BLOCKED and identify the exact missing capability. Do not claim a finding is fixed or not reproducible.
- A green CI run counts only when it tested the exact SHA under review and its relevant artifacts are available.
- Obtain a genuinely separate reviewer for decisive evidence if possible; disclose clearly if unavailable.
- No branch/PR/commit/merge/rebase/reset/force-push/retarget/close/delete/deploy. No migrations or DDL outside disposable test databases. No production/customer data.
- Do not close AUDIT-008/009 or downgrade severity. The coordinator makes the final acceptance decision.
- Publish one consolidated handoff only under `docs/coordination/handoffs/inbox/` on `Coordination`; do not edit shared registers or create duplicate archives.

## 120-stage execution ledger

## 1. Baseline and authority (001–015)
001. Confirm repository identity and current UTC timestamp.
002. Fetch live `main` and record its full HEAD SHA; do not use the SHA from the Qwen report as current without verification.
003. Fetch live `Coordination` and record its full HEAD SHA.
004. Read the Qwen handoff `EXTERNAL-GATES-READINESS-AND-OWNER-APPROVAL-PACKAGE-120-STAGES-HANDOFF-20261229.md`.
005. Read the original four-gate prompt and its constraints.
006. Read PR #136 metadata, discussion, reviews, commits and changed files.
007. Identify exact historical finding SHAs and affected paths for AUDIT-008 and AUDIT-009.
008. Read current `BLOCKERS.md`, `DECISIONS.md` and relevant Tenant/Workspace ADRs.
009. Read current `AGENT_MANDATORY_GATE.md` and required-check definitions.
010. Inventory all branches and open PRs; do not modify refs.
011. Identify exact current-main CI runs and required checks; record run IDs and tested SHA.
012. Verify whether the Qwen report's main/Coordination SHAs are stale.
013. Separate historical facts from current evidence and agent assertions.
014. Confirm availability of disposable PostgreSQL 16 and 17 and a real-HTTP execution path.
015. If runtime prerequisites are unavailable, record exact blockers and do not claim reproduction or closure.
## 2. Historical finding reconstruction (016–030)
016. Reconstruct AUDIT-008 from the original finding, PR comments and exact historical diff.
017. Reconstruct AUDIT-009 independently; do not merge the two findings into one generic issue.
018. Identify the historical `AsyncLocalStorage.enterWith` usage in `guardApi` and `guardV1`.
019. Identify the historical `store.ts` fallback and `DEFAULT_WORKSPACE_ID` behavior.
020. Trace the reported path from request guard to Next.js route handler.
021. Map every affected route family and HTTP method from the original evidence.
022. Identify historical reads, writes, lists, deletes, counts, exports and notifications implicated.
023. Identify the historical API-key / v1 scoped request path separately.
024. Record historical tests, expected outcomes and exact evidence references.
025. Determine which historical tests were unit-level and which used real HTTP.
026. Identify any test fixture assumptions that could hide context propagation failures.
027. Identify any historical false positives or incomplete assertions.
028. Build a finding-by-finding acceptance matrix with positive and negative cases.
029. Preserve the original finding severity until a valid post-fix verification proves otherwise.
030. Publish no remediation claim based solely on code inspection or a green unrelated CI run.
## 3. Current code traceability (031–050)
031. Trace current `guardApi` implementation on the exact live main SHA.
032. Trace current `guardV1` implementation on the exact live main SHA.
033. Trace current Workspace store/context implementation and all scoped helpers.
034. Determine whether request context is established with a request-scoped async boundary.
035. Trace context propagation through the actual Next.js 15 production runtime.
036. Identify all reads of `DEFAULT_WORKSPACE_ID` and their authorization preconditions.
037. Identify all fallback paths when Workspace context is missing, invalid or ambiguous.
038. Verify whether fallback can cross Tenant boundaries or reach shared/default data.
039. Trace API-key identity, Workspace binding, revocation and scope enforcement.
040. Trace persistence adapters and verify every affected query carries the authorized scope.
041. Trace background jobs and notifications initiated by affected routes.
042. Inspect concurrent request behavior for context bleed.
043. Inspect sequential request behavior for leaked context.
044. Inspect error, timeout, cancellation and early-return paths.
045. Inspect test harnesses for production-entry-point parity.
046. Inspect whether test-only mocks bypass middleware, guards or async context.
047. Compare current code to historical vulnerable code with exact diff references.
048. Identify any new or residual paths not covered by the historical report.
049. Build a current route-to-guard-to-context-to-storage traceability table.
050. Record code-inspection conclusions separately from runtime conclusions.
## 4. Disposable PostgreSQL and real-HTTP acceptance (051–080)
051. Use only disposable isolated PostgreSQL 16; never production, staging or shared databases.
052. Use only disposable isolated PostgreSQL 17; never production, staging or shared databases.
053. Confirm fixture schemas and migrations are generated from the exact tested commit.
054. Use synthetic Tenant A and Tenant B with separate Workspace ownership; do not use customer data.
055. Create synthetic principals and API keys only through supported test setup paths.
056. Record fixture IDs in redacted form and prove their ownership relationships.
057. Start the application through the production server entry point, not a unit-test handler shortcut.
058. Execute requests over real HTTP against the actual route handlers.
059. Verify Tenant A can access its authorized Workspace A resources.
060. Verify Tenant B can access its authorized Workspace B resources.
061. Verify Tenant A cannot read Tenant B resources by direct identifier.
062. Verify Tenant A cannot enumerate Tenant B resources through list, search or pagination.
063. Verify Tenant A cannot mutate or delete Tenant B resources.
064. Verify Tenant A cannot infer Tenant B data through counts, aggregates or error differences.
065. Verify notification and side-effect isolation across Tenant A and Tenant B.
066. Verify API-key scoped requests cannot escape their bound Workspace.
067. Verify revoked, malformed and wrong-scope API keys fail closed.
068. Verify missing Workspace context fails closed rather than selecting a default Workspace.
069. Verify invalid or ambiguous Tenant/Workspace mappings fail closed.
070. Run concurrent interleaved requests from both Tenants to detect async context bleed.
071. Run sequential requests in one process to detect context leakage.
072. Repeat the decisive isolation cases after logout/session invalidation where applicable.
073. Inspect persisted PostgreSQL rows directly to verify Tenant and Workspace ownership.
074. Verify no cross-Tenant rows or side effects were written despite denied HTTP responses.
075. Capture request IDs, response codes, redacted response shapes and database assertions.
076. Run the same acceptance matrix on PostgreSQL 16 and 17.
077. Repeat tests enough to expose concurrency-sensitive nondeterminism; report exact repetitions.
078. Run existing regression tests unchanged; do not edit assertions or skip tests.
079. Preserve logs and machine-readable artifacts with secrets and personal data redacted.
080. Mark every unavailable case NOT RUN/BLOCKED; never substitute a unit test for real HTTP.
## 5. CI, independent review and verdict (081–100)
081. Run or trigger only repository-approved hosted workflows on the exact tested SHA.
082. Verify Tenant acceptance PostgreSQL 16 job and artifact.
083. Verify Tenant acceptance PostgreSQL 17 job and artifact.
084. Verify real-HTTP Tenant acceptance PostgreSQL 16 job and artifact.
085. Verify real-HTTP Tenant acceptance PostgreSQL 17 job and artifact.
086. Verify AST/security audit jobs on the same SHA.
087. Verify required CORE aggregate gate on the same SHA.
088. Verify required CI/security checks remain fail-closed.
089. Record exact workflow run IDs, job names, conclusions and tested SHA.
090. Do not treat checks on a different commit as evidence for the tested SHA.
091. Do not modify workflow permissions, required checks or branch protection.
092. Do not add bypasses, test skips, weaker assertions or file-driver substitutes for PG-only tests.
093. Request a genuinely separate reviewer to inspect the decisive evidence if available.
094. Ensure the second reviewer did not author the tested implementation or primary report.
095. Have the reviewer independently inspect the current route/context/storage trace.
096. Have the reviewer independently inspect at least one successful and one denied real-HTTP case per PG version.
097. Record reviewer identity/role and exact evidence reviewed; if unavailable, mark NOT RUN.
098. Classify AUDIT-008 independently: CONFIRMED, FIXED-VERIFIED, REGRESSION or INCONCLUSIVE.
099. Classify AUDIT-009 independently using the same evidence standard.
100. State residual risk and explicitly whether customer-data use remains NO-GO.
## 6. Handoff and safety (101–120)
101. Produce a finding-by-finding historical/current comparison.
102. Produce a route/context/storage traceability matrix with source paths and line references.
103. Produce a PostgreSQL 16/17 real-HTTP test matrix with individual outcomes.
104. Produce a concurrency and sequential-isolation evidence summary.
105. Produce a CI evidence index keyed by exact SHA and workflow run IDs.
106. Produce a separate independent-review section, including any reviewer limitations.
107. List every NOT RUN/BLOCKED case and the exact missing prerequisite.
108. If a defect remains, describe minimal reproduction and impact without changing code.
109. If remediation is needed, propose a bounded follow-up plan; do not implement it in this task.
110. Do not close AUDIT-008/009 or downgrade severity without coordinator acceptance.
111. Do not infer TC-0201–TC-0205 mappings or create synthetic approved mappings.
112. Do not execute migrations, DDL, SaaS route admission or feature-flag changes.
113. Do not alter auth, RBAC, Tenant/Workspace fencing, webhook admission or security semantics.
114. Do not create branches, PRs, commits, merges, rebases, resets, force-pushes or deployments.
115. Do not access production/customer data, activate payment providers or change infrastructure.
116. Save one consolidated handoff under `docs/coordination/handoffs/inbox/` on `Coordination`.
117. Include a complete 120-stage ledger with PASS/PARTIAL/BLOCKED/NOT RUN for every stage.
118. Fetch the handoff again and verify content, blob SHA, stage count and evidence links.
119. Return a short coordinator summary with verdicts, exact SHA, CI run IDs, residual risk and blockers.
120. State explicitly that this task did not authorize implementation, migration, route admission, merge or deployment.

## Required handoff format

1. Executive verdict for AUDIT-008 and AUDIT-009 separately.
2. Exact live main SHA, branch/PR snapshot and relevant CI evidence.
3. Historical finding reconstruction and current-code traceability.
4. Real-HTTP acceptance results for PostgreSQL 16 and 17, including positive, negative, concurrent and sequential cases.
5. Persisted-row ownership checks and redacted artifacts.
6. Exact CI run IDs/jobs/artifacts on the tested SHA.
7. Independent second-reviewer evidence or explicit NOT RUN.
8. Full 120-stage ledger; no grouped status ranges.
9. Residual risk, all NOT RUN/BLOCKED items and recommended next action.
10. Explicit safety statement: no implementation, migration, route admission, merge or deployment was performed.

## Completion standard

AUDIT-008 and AUDIT-009 may be recommended for coordinator review only when decisive real-HTTP PostgreSQL 16/17 evidence exists on the exact current SHA and the independent review is documented. Otherwise the verdict remains INCONCLUSIVE/BLOCKED and customer-data use remains NO-GO. A report, code inspection or green unrelated CI is not sufficient.
