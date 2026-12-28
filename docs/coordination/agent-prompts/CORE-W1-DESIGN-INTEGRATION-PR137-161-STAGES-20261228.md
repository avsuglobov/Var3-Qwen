# CORE — Wave 1 integration completion for DESIGN PR #137

**Task ID:** CORE-W1-DESIGN-INTEGRATION-PR137-20261228  
**Repository:** `avsuglobov/Var3-Qwen`  
**Role:** Z.ai CORE — API contract, security and CI/database integration.  
**Target:** existing `design/UI-002-skip-link-focus`; PR #137 stays OPEN / NOT MERGED.  
**Owner authorization:** a normal, history-preserving merge of live `main` into the existing DESIGN branch for conflict resolution and verification only. This is not authorization to merge/close/retarget PR #137, deploy, run production migrations or access customer data.

## Objective

Integrate CORE Wave 1 already merged into `main` with DESIGN Wave 1 PR #137. Resolve the known `ci.yml` and `web/e2e/api.check.mjs` conflicts, route PostgreSQL-only regression checks to disposable PostgreSQL CI, and prove the exact resulting branch SHA. Do not redo completed CORE Wave 1 or redesign UI-002.

## Mandatory constraints

- Read `AGENT_MANDATORY_GATE.md` and current coordination registers before work.
- Preserve Tenant/Workspace fencing, webhook admission and fail-closed authorization.
- Keep `/api/auth/users` Platform Operator-only; tenant-scoped user administration is future separate work.
- No production/customer data, production DDL/migrations, deployment, secret changes or invented owner decisions.
- No force-push, reset, squash, rebase or history rewrite. Use normal merge and expected-SHA protection.
- Do not weaken, skip, downgrade or make required checks optional.
- Leave PR #137 open and unmerged for coordinator acceptance.

## Required execution ledger — 161 stages

001. Read AGENT_MANDATORY_GATE.md before any work.
002. Read current roadmap, next steps, blockers, decisions, branch registry, integration contracts and baseline.
003. Read CORE Wave 1 handoff and audit report.
004. Read DESIGN Wave 1 finalization handoff and prior DESIGN audit report.
005. Read OWNER-AUTH-DECISIONS-001.md.
006. Fetch live main, Coordination and DESIGN branch SHAs.
007. Fetch PR #137 state, base, head, mergeability and checks.
008. Confirm PR #137 remains open and unmerged.
009. Confirm owner authorization covers merge-main-into-DESIGN-branch only.
010. Record exact current branch head as expected-SHA lease.
011. Inspect complete PR #137 diff and classify ownership.
012. Inspect current main changes since PR merge-base.
013. Inspect both reported conflict hunks.
014. Inspect current CORE API routes and authorization helpers.
015. Inspect current CI workflows and required check names.
016. Confirm no production, customer-data, deployment or production-migration authorization.
017. Record preflight evidence and stop conditions.
018. Create an isolated scratch integration workspace.
019. Compute merge-base and unique commits on both sides.
020. Enumerate exact merge conflicts from live refs.
021. Confirm ci.yml conflict is comment-only or document any executable difference.
022. Preserve push and pull_request trigger coverage.
023. Preserve least-privilege workflow permissions.
024. Preserve exact-SHA checkout behavior.
025. Preserve concurrency controls.
026. Preserve reusable UI audit integration.
027. Preserve fail-closed required-gate aggregation.
028. Preserve CORE hosted E2E workflow from main.
029. Resolve ci.yml without weakening triggers or checks.
030. Inspect web/e2e/api.check.mjs against current API route implementation.
031. Inspect POST /api/hooks trusted Tenant requirements.
032. Inspect GET /api/hooks trusted Tenant requirements.
033. Inspect PATCH /api/hooks trusted Tenant requirements.
034. Inspect DELETE /api/hooks trusted Tenant requirements.
035. Preserve tenant_context_required fail-closed behavior.
036. Preserve public webhook admission and mapping rules.
037. Keep public webhook secret validation distinct from hook-management auth.
038. Remove only assertions proven obsolete by current approved contract.
039. Preserve valid legacy behaviors that remain part of the current contract.
040. Preserve negative cross-Tenant assertions.
041. Preserve anonymous and unauthorized access denials.
042. Preserve Platform Operator-only /api/auth/users.
043. Preserve immediate denial after operator grant revocation.
044. Do not invent Tenant/Workspace production mappings.
045. Use synthetic disposable database fixtures only.
046. Document each semantic conflict hunk and its evidence.
047. Review scratch diff for accidental unrelated changes.
048. Confirm no conflicts remain in scratch merge.
049. Re-fetch live DESIGN branch immediately before synchronization.
050. Abort if expected branch SHA changed.
051. Merge live main into existing DESIGN branch with a normal merge commit.
052. Do not force-push, reset, squash or rebase.
053. Verify exact pre-merge main SHA is an ancestor of DESIGN branch.
054. Verify original DESIGN commits remain in history.
055. Verify PR #137 still targets main and remains open.
056. Verify PR #137 has not been merged or closed.
057. Trace each regression failure to its exact test, job and database driver.
058. Identify tests requiring PostgreSQL-specific behavior.
059. Keep file-driver tests only for compatible cases.
060. Design disposable PostgreSQL 16 execution for PG-only regression cases.
061. Design disposable PostgreSQL 17 execution where project policy requires it.
062. Reuse established project CI database service patterns.
063. Run migrations only against disposable CI databases.
064. Seed synthetic Tenant and Workspace fixtures through approved helpers.
065. Route webhook stage 34 acceptance to real-HTTP PostgreSQL tests.
066. Route /api/auth/users stage 18 acceptance to real-HTTP PostgreSQL tests.
067. Preserve anonymous webhook denial assertions.
068. Preserve valid webhook secret success assertions.
069. Preserve Tenant A event visibility assertion.
070. Preserve Tenant B invisibility assertion.
071. Preserve anonymous /api/auth/users 401 assertion.
072. Preserve tenant-admin 403 assertion.
073. Preserve synthetic operator grant success assertion.
074. Preserve immediate 403 after grant revocation assertion.
075. Preserve session logout and logout-all checks.
076. Preserve replay-denial checks.
077. Preserve cross-Tenant read and switch denial checks.
078. Ensure fixtures are isolated and cleaned up.
079. Ensure secrets are synthetic and never logged.
080. Health-check PostgreSQL before test execution.
081. Fail closed if PostgreSQL is unavailable.
082. Never silently skip PG-only tests.
083. Keep required check names stable where feasible.
084. Do not remove, downgrade or make required checks optional.
085. Do not add continue-on-error or unconditional success fallbacks.
086. Do not weaken security assertions to obtain green CI.
087. Inspect workflow dependencies and artifacts.
088. Inspect permissions and secret exposure risks.
089. Document test-to-driver routing rationale.
090. Run typecheck.
091. Run lint.
092. Run color/token validation.
093. Run AI evaluation dry-run.
094. Run production build.
095. Run full Vitest on hosted PostgreSQL-backed CI.
096. Run Shell E2E.
097. Run Operations E2E.
098. Run API regression suite.
099. Run Tenant real-HTTP acceptance on PostgreSQL 16.
100. Run Tenant real-HTTP acceptance on PostgreSQL 17.
101. Run webhook admission negative/positive matrix.
102. Run hook-management authorization matrix.
103. Run session lifecycle and replay-denial matrix.
104. Run entitlement projection matrix on PostgreSQL 16.
105. Run entitlement projection matrix on PostgreSQL 17.
106. Run security R4 suite.
107. Run security R4b suite.
108. Run security R5 suite.
109. Run AST/call-graph Tenant isolation audit.
110. Run Full UI Audit P1a–P5.
111. Run automated accessibility checks WCAG 2.0–2.2 A/AA.
112. Run DESIGN shell keyboard-focus matrix.
113. Verify skip-link first-Tab visibility.
114. Verify Enter navigation to main#main.
115. Verify light/dark theme behavior.
116. Verify responsive viewport matrix.
117. Verify reduced-motion behavior.
118. Verify cross-Tenant list/read/write/search/side-effect denial.
119. Inspect every CI run and job on exact final branch SHA.
120. Classify all failures, skips, cancellations and neutral checks.
121. Do not report aggregate PASS with missing or red required checks.
122. Do not claim manual screen-reader review from axe results.
123. Write complete technical handoff under docs/coordination/handoffs/inbox/.
124. Record pre/post main SHA.
125. Record pre/post DESIGN branch SHA.
126. Record merge commit SHA.
127. Record PR #137 state and mergeability.
128. List every changed file and its rationale.
129. Document ci.yml conflict resolution.
130. Document api.check.mjs contract resolution.
131. Document CI database routing changes.
132. List exact CI run URLs, job names, conclusions and tested SHA.
133. Report PG16 evidence separately.
134. Report PG17 evidence separately.
135. Report security evidence separately.
136. Report UI and accessibility automation separately.
137. Mark NVDA/VoiceOver/device review NOT RUN until a human completes it.
138. Do not claim AUDIT-008/009 independently closed.
139. Do not claim TC-0201..TC-0205 resolved.
140. Do not claim TC-W4-001 authorized or completed.
141. Do not implement tenant-scoped user management in this task.
142. Do not change /api/auth/users Platform Operator-only semantics.
143. Do not change storage RPO/RTO or backup decisions.
144. Do not edit PR #136 or unrelated branches.
145. Do not edit DESIGN-owned product files without coordinator approval.
146. Stop if API contract cannot be grounded in code and accepted decisions.
147. Stop if conflict resolution would weaken Tenant isolation.
148. Stop if branch lease fails or unexpected changes appear.
149. Stop if required workflow permissions prevent safe implementation.
150. Stop if required checks cannot be tied to exact final SHA.
151. Stop if unexpected conflicts exceed approved scope.
152. Do not merge PR #137.
153. Do not close PR #137.
154. Do not retarget PR #137.
155. Do not deploy or run production migrations.
156. Request coordinator review of final diff before any PR merge action.
157. Fetch-verify the handoff from live Coordination.
158. Verify the ledger has 161 contiguous numbered stages.
159. Update only existing relevant coordination registers; avoid duplicate archives.
160. Distinguish implemented, independently verified and owner-approved states.
161. Publish concise final status with exact refs and residual blockers.

## Final report

Report exact pre/post refs and SHAs, merge commit, PR state, changed files, conflict rationale, CI routing, exact run/job evidence on final SHA, PASS/FAIL/BLOCKED/NOT RUN, human-only review and residual blockers. Publish a full handoff in Coordination and fetch-verify it. PR #137 must remain OPEN and NOT MERGED.
