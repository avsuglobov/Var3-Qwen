# EXTERNAL-GATES-READINESS-AND-OWNER-APPROVAL-PACKAGE — 120 stages

**Repository:** `avsuglobov/Var3-Qwen`  
**Control branch:** `Coordination`  
**Date:** 2026-12-29  
**Role:** independent technical assessor / evidence-package author.  
**Purpose:** prepare four blocked gates for independent review and explicit human/owner decisions. This is a discovery, verification and decision-package task — NOT implementation authorization.

## 0. Authority, source of truth and non-negotiable limits

- `main` is the only source of truth for current application code.
- `Coordination` contains current decisions, contracts, handoffs and blockers.
- Start by reading `docs/coordination/AGENT_MANDATORY_GATE.md`, `MASTER_DEVELOPMENT_ROADMAP.md`, `PROJECT_NEXT_STEPS.md`, `BLOCKERS.md`, `DECISIONS.md`, `LIVE_BRANCH_REGISTRY.md` (if present), and relevant current owner decisions / ADRs / handoffs.
- Re-fetch live branch inventory, current main HEAD, open PRs, exact changed files and CI on the exact relevant SHA. Do not rely on historical SHA, stale docs, or prior agent claims.
- Historical PR #136 contains AUDIT-008/009 findings against an old main SHA. Treat it as a lead and historical evidence, not proof of the current state. Independently determine whether each finding remains reproducible, is fixed, regressed, or cannot be verified.
- Historical PR #137 and its handoffs are unrelated to authorization for these four gates. Do not merge or close it.
- Do not create a branch, PR, merge, rebase, cherry-pick, reset, force-push, retarget, close or delete refs.
- Do not change application code, tests, CI, migrations, infrastructure, deployment configuration, secrets, access controls, or production data.
- No production/staging/shared-environment DDL, migrations, SaaS route admission, route enablement, customer-data access, payment/provider activation, or destructive testing.
- Use only disposable synthetic fixtures and isolated PostgreSQL environments if independently authorized and available. Never copy secrets or personal data into evidence.
- Never weaken security semantics, Tenant/Workspace fencing, auth/RBAC, webhook admission, required checks, fail-closed behavior, or test assertions.
- Distinguish **verified fact**, **historical evidence**, **recommendation**, **unknown**, and **owner decision required**. Never convert an agent recommendation into an owner approval.
- Do not mark any of the four gates closed merely because a document or checklist exists.
- If a required human, Data Owner, DBA, Security approver, legal reviewer, or infrastructure owner is unavailable, stop at a complete decision package and mark the gate BLOCKED / AWAITING HUMAN APPROVAL.
- Do not edit shared Coordination registers. Publish one consolidated handoff only; coordinator owns register updates.
- Final output must include a 120-stage ledger with PASS / PARTIAL / BLOCKED / NOT RUN, evidence links, exact SHA, limitations, and explicit approvals still missing.

## 1. Gate A — AUDIT-008 and AUDIT-009: independent security re-audit (stages 001–030)

001. Establish the exact live `main` HEAD and record full SHA, timestamp and repository state.
002. Read the full AUDIT-008/009 descriptions and evidence in PR #136 and the audit reports.
003. Identify the exact historical code SHA on which the findings were reported.
004. Map every historical finding to current files, functions, routes, storage adapters and middleware.
005. Build a finding-to-current-code traceability matrix; do not assume the old root cause remains unchanged.
006. Inventory current Tenant and Workspace resolution paths for affected API families.
007. Inspect request-context propagation under the actual Next.js runtime, not only direct function invocation.
008. Inspect AsyncLocalStorage usage and compare `enterWith`, `run`, and existing scoped helper patterns where present.
009. Trace workspace identity from authenticated request through guards, handlers, storage calls and persistence.
010. Trace v1 API-key identity and its authorized Workspace through create, read, list, update and delete operations.
011. Identify every fallback to default Workspace / namespace / pool and its security conditions.
012. Determine whether any fallback can silently convert a scoped request into a shared/default context.
013. Inspect all reads, writes, deletes, list endpoints, counts, exports and notifications for affected resources.
014. Verify server-side authorization separately from storage partitioning.
015. Build a two-Tenant / two-Workspace positive and negative scenario matrix based on current contracts.
016. Include cross-Tenant read, list, mutation, deletion, enumeration and side-effect isolation.
017. Include API-key scoped requests, invalid/revoked keys, wrong Workspace and missing context.
018. Include concurrent requests to detect context bleed across async boundaries.
019. Include sequential requests in one process to detect leaked request context.
020. Include real HTTP execution through the production server entry point and actual route handlers.
021. Use disposable PostgreSQL only; test both PostgreSQL 16 and 17 when available.
022. Capture exact setup, fixture provenance, schema version, commands, response status and redacted response shape.
023. Compare persisted rows and ownership keys directly; HTTP status alone is insufficient evidence.
024. Verify no cross-Tenant data appears in response bodies, pagination, aggregate counts, search or notifications.
025. Verify failure paths fail closed when Tenant/Workspace context is absent or ambiguous.
026. Run the existing relevant regression and security tests without changing them.
027. Add no tests or code; if a missing test is identified, specify a test proposal in the report only.
028. Have a second reviewer independently reproduce or inspect the decisive evidence where possible; disclose if unavailable.
029. Classify AUDIT-008 and AUDIT-009 independently as CONFIRMED, FIXED-VERIFIED, NOT-REPRODUCIBLE, REGRESSION, or INCONCLUSIVE with evidence and residual risk.
030. Produce a concise independent security verdict; do not approve production readiness or close either gate without coordinator review and independent evidence.

## 2. Gate B — TC-0201–TC-0205: Data Owner approval package (stages 031–055)

031. Locate the canonical TC-0201–TC-0205 specifications, schemas, prior drafts and intake references.
032. Determine whether an actual Data Owner package has been received; distinguish NOT_RECEIVED from incomplete or invalid.
033. Do not fabricate Tenant, Workspace, role, membership or organizational mappings.
034. Identify the designated Data Owner and the authorized approval channel from repository evidence; if unknown, report UNKNOWN.
035. Define the minimum sanitized package inventory and expected file manifest.
036. Record expected schema/version for each TC item only when supported by canonical source material.
037. For each TC-0201 through TC-0205, identify its purpose, required fields, source authority and validation rules.
038. Identify required Tenant identifiers and their authoritative source.
039. Identify required Workspace identifiers and their Tenant parent relationship.
040. Identify role names, role identifiers and the authoritative role catalog.
041. Identify membership relationships and any cardinality or lifecycle constraints explicitly present in source documents.
042. Identify crosswalk requirements between Data Owner roles and platform permissions.
043. Compare the package requirements with current code/schema without changing either.
044. Identify missing fields, ambiguous values, duplicate identifiers and conflicting ownership claims.
045. Define referential-integrity checks across Tenant, Workspace, user and role mappings.
046. Define uniqueness and collision checks without exposing sensitive source values.
047. Define a deterministic normalization procedure only where source contracts authorize it.
048. Define digest/checksum and provenance requirements for secure package intake.
049. Define a validation report format that exposes errors without leaking personal or confidential data.
050. Define a rejection protocol for malformed, unsigned, stale or unauthorized packages.
051. Define an approval matrix: Data Owner attestation, technical validation, Security review and coordinator acceptance.
052. Separate Data Owner factual attestation from technical validation; neither substitutes for the other.
053. Prepare a blank approval template with explicit signer, authority, scope, date, package digest and exceptions.
054. Prepare a readiness checklist and exact evidence needed before any mapping is accepted.
055. Mark TC-0201–TC-0205 OPEN until the real package is received, validated and explicitly approved by the authorized Data Owner; publish no synthetic mapping as approved.

## 3. Gate C — TC-W4-001: migration and SaaS route admission authorization package (stages 056–080)

056. Locate the canonical TC-W4-001 task, all revisions, owner decisions and related W-4 handoffs.
057. Determine the exact scope of the requested migration and route-admission change; do not infer scope from branch names.
058. Inspect current live `main` for relevant migration files, migration runner, route guards and route inventory.
059. Identify the exact candidate routes and their current admission state from code and tests.
060. Identify dependencies on TC-0201–TC-0205 and the approved Tenant/Workspace/Role crosswalk.
061. Identify every schema change, backfill, index, constraint and data transformation that the candidate migration would perform.
062. Produce a migration inventory with exact filenames, checksums and target schema versions.
063. Determine whether any migration is destructive, irreversible, lock-heavy or incompatible with rolling application versions.
064. Produce a preflight plan covering schema baseline, data counts, integrity checks and backup verification.
065. Produce an execution plan with a dedicated least-privilege migration role; application runtime must not gain DDL permissions.
066. Define expand/backfill/verify/switch/contract sequencing where applicable.
067. Define rollback and forward-recovery strategy; do not promise rollback where data transformations make it impossible.
068. Define idempotency, interruption recovery and safe rerun behavior.
069. Define PostgreSQL 16/17 validation requirements on disposable databases.
070. Define route admission inventory: route, method, auth, Tenant/Workspace resolution, permission, quota/entitlement, audit and failure behavior.
071. Verify that route admission is server-enforced; UI visibility is not an admission control.
072. Define default-deny behavior for missing mappings, ambiguous context, suspended Tenant and invalid membership.
073. Verify no route is enabled merely because a migration exists or CI is green.
074. Prepare a signed change-ticket template containing exact commit SHA, migration digest, route list and intended environment.
075. Prepare a separate DBA approval section for migration execution and database role.
076. Prepare a separate Security approval section for route admission and Tenant/Workspace fencing.
077. Prepare a separate Data Owner approval section for the mappings that determine route scope.
078. Prepare an owner authorization section specifying environment, maintenance window, permitted operations and expiry of approval.
079. State explicitly that this task does not run migrations, enable routes, change feature flags, alter environment variables or deploy.
080. Mark TC-W4-001 BLOCKED until all required signed approvals and a separate explicit execution authorization exist; a technical plan is not permission.

## 4. Gate D — Storage DR: backup, recovery and disaster-recovery owner decision package (stages 081–110)

081. Read `OWNER-STORAGE-DECISIONS-001.md`, `ADR-STORAGE-002.md`, CORE-STORAGE-001/002 and latest storage handoffs.
082. Preserve adopted constraints: one active application instance, PostgreSQL source of truth, success only after COMMIT, data and backups in RF, economy DR model.
083. Do not infer numeric RPO/RTO, backup cadence, retention, providers, budget or key custody from the word “economy”.
084. Inspect current backup, WAL, archive, encryption, retention and restore scripts on live `main`.
085. Record exact paths, SHA, dependencies, environment variables and operational prerequisites.
086. Determine which data classes are covered: PostgreSQL, uploaded objects/blobs, search/index data, secrets, master keys, configuration and audit evidence.
087. Identify which data classes are not covered or cannot currently be restored.
088. Verify where backup copies are physically located; do not assume an RF destination from a label or optional sync command.
089. Inspect encryption-at-rest and in-transit behavior; identify key dependencies and key recovery gaps.
090. Inspect retention enforcement and deletion behavior; distinguish configured defaults from proven execution.
091. Inspect WAL archiving/PITR support and determine whether it is continuous, periodic, absent or unverified.
092. Inspect restore validation scripts and distinguish archive integrity checks from an actual database restore.
093. Define a safe isolated restore-drill design; do not run it against production or shared environments.
094. Define restore acceptance: schema, row counts, checksums, application startup, Tenant isolation and representative read/write checks.
095. Define a full recovery chain for PostgreSQL plus objects plus secrets/configuration plus encryption keys.
096. Identify ordering dependencies and consistency points between database and object storage.
097. Identify backup/restore risks for in-flight transactions, outbox jobs, sessions, API keys and provider credentials.
098. Prepare at least three clearly differentiated DR options only if supported by realistic architecture: economy cold/manual, intermediate scheduled/PITR, and stronger warm/managed recovery.
099. For each option, estimate cost drivers qualitatively and label all numerical cost assumptions UNKNOWN unless sourced.
100. For each option, state achievable/target RPO and RTO only as ranges backed by a concrete design; otherwise mark NOT YET MEASURABLE.
101. Compare operational complexity, provider dependency, RF residency, key custody and recovery staffing.
102. Recommend a preferred option consistent with the adopted “economy” constraint, but label it RECOMMENDATION — OWNER DECISION REQUIRED.
103. Prepare explicit owner questions for RPO, RTO, backup cadence, retention, restore-drill frequency, downtime tolerance and budget ceiling.
104. Prepare an RF provider decision matrix without selecting a provider on the owner's behalf.
105. Prepare a key custody and break-glass recovery proposal; never expose or copy actual secrets.
106. Define responsibilities: platform owner, DBA/operations, security, provider and incident commander.
107. Define incident triggers, escalation, recovery declaration and communication checkpoints.
108. Define evidence required after a restore drill, including measured recovery duration and data-loss window.
109. State what is currently proven, what is merely configured, what is proposed and what is unknown.
110. Keep Storage DR OPEN until owner selects parameters and an isolated restore drill proves the selected recovery design.

## 5. Cross-gate synthesis and handoff (stages 111–120)

111. Build one dependency graph showing AUDIT-008/009, TC-0201–TC-0205, TC-W4-001 and Storage DR dependencies.
112. Identify which gate blocks which technical work and which owner/third-party actor must act next.
113. Separate work that can proceed in parallel from work that must wait for signed approvals.
114. Produce a decision register proposal, but do not edit shared Coordination registers.
115. Produce a concise owner-facing summary in plain Russian, avoiding unexplained database/security jargon.
116. Produce a technical evidence index with exact SHA, file paths, test names, run IDs and reproducible commands.
117. Create a 120-row stage ledger with status and evidence for every stage; no ranges without per-stage status.
118. Publish one consolidated handoff under `docs/coordination/handoffs/inbox/` on `Coordination`; do not create duplicate archives or modify shared registers.
119. Fetch the handoff again from live GitHub and verify its content, blob SHA and all links; correct any publication issue.
120. Return a short coordinator summary: four gate statuses, exact blockers, approvals required, recommended next owner action, and explicit statement that no implementation, migration, route admission, merge or deployment was performed.

## Required handoff structure

1. Executive summary and four independent gate verdicts.
2. Live repository snapshot: branch inventory, main SHA, open PRs and relevant CI.
3. AUDIT-008/009: historical-vs-current traceability, reproduction matrix, evidence and independent verdict.
4. TC-0201–TC-0205: intake status, schema checklist, missing items and blank Data Owner attestation.
5. TC-W4-001: migration inventory, route admission matrix, risk/rollback plan and separate approval template.
6. Storage DR: current-state evidence, recovery gaps, option comparison and owner decision sheet.
7. Cross-gate dependencies and recommended sequence.
8. 120-stage ledger.
9. Exact evidence references, limitations and fetch-verification details.
10. Safety statement and approvals still outstanding.

## Completion standard

A stage is PASS only when its evidence exists and is linked. A missing external actor or unavailable isolated environment is BLOCKED/NOT RUN, never PASS. The four gates remain OPEN until the proper independent reviewer or authorized human signs the relevant approval and the coordinator verifies the evidence. This assignment itself grants no authority to implement, migrate, admit routes, merge or deploy.
