# CORE — owner-approved read-only AST analysis of main

**Repository:** `avsuglobov/Var3-Qwen`  
**Owner approval:** 2026-12-28 — read-only AST/compiler analysis only  
**Target:** exact live `main` SHA, fetched at execution start  
**Output branch:** `Coordination` only  
**Required scope:** 10 sections, 111 mandatory stages  
**Purpose:** close the previous AST BLOCKED gap and provide reproducible source-level evidence for Tenant Isolation findings.

## Authority and strict limits

The owner explicitly approved CORE to perform read-only AST/compiler analysis of the project on `main`. This allows an isolated disposable checkout/archive of the exact main commit, read-only source inspection, and execution of analysis tooling that does not alter repository files or external state. It does **not** authorize product implementation, tests, builds that mutate the repository, runtime application tests, database access or mutation, migrations, fixtures, CI/workflow changes, branch creation, PR edits, repository settings, merge, deployment, or production access. Save the resulting report only in `Coordination`. If a required step crosses these boundaries, mark it BLOCKED and stop at that approval gate.

## Operating rules

- Re-fetch live `main` SHA at start; historical SHA values are not authoritative.
- Use repository-pinned TypeScript from the lockfile (previous audit expected 5.9.3); never silently substitute a global compiler.
- Keep checkout, dependencies, scripts, caches, and generated artifacts in a disposable isolated workspace outside the repository source tree.
- Do not use production credentials, customer data, production DBs, or writable external services.
- AST evidence is source-level evidence only; it cannot prove runtime isolation or change SaaS data-admission NO-GO by itself.
- Distinguish CONFIRMED, REFUTED, PARTIAL, UNKNOWN, and NOT MEASURED; never report missing evidence as zero or PASS.
- Do not repeat historical findings as current facts without checking current main.

## Authority and baseline

1. Record this owner approval as limited to read-only AST/compiler analysis of the exact live main commit; do not broaden it.
2. Fetch the live main ref and record its full commit SHA, timestamp, and tree SHA.
3. Fetch the current Coordination ref and record its SHA without modifying it.
4. Read the latest CORE handoff and identify every unresolved claim AST evidence can resolve.
5. Read the prior CORE prompt and preserve applicable scope, terminology, and evidence requirements.
6. Read the current audit ledger and identify canonical finding IDs and status vocabulary.
7. Record repository default branch, visibility, and available GitHub access constraints.
8. Verify the working tree is based on the recorded main SHA, not Coordination or a PR head.
9. Record Node.js and package-manager versions available in the isolated analysis environment.
10. Record the exact TypeScript version declared by package manifests and lockfile.
11. Stop and report if checkout SHA differs from the recorded main SHA.

## Isolated read-only environment

12. Use a disposable isolated workspace; never use the user's local machine or production infrastructure.
13. Obtain source from the exact recorded main commit using read-only checkout or archive extraction.
14. Keep the repository source tree immutable throughout the analysis.
15. Do not create, switch, push, or update any Git branch or tag.
16. Keep dependencies and caches outside the repository source tree.
17. Do not run install lifecycle scripts unless their necessity and isolation are documented.
18. Do not write generated JavaScript, declarations, build output, coverage, or cache files into the repository.
19. Record every command, working directory, exit code, and relevant environment version.
20. Hash key manifests and lockfiles before and after analysis to demonstrate they were not changed.
21. Abort if the environment exposes production credentials, live customer data, or writable production connections.

## TypeScript compiler foundation

22. Locate all package manifests and workspace definitions relevant to backend and API source.
23. Locate the authoritative lockfile and determine its package-manager format.
24. Resolve the TypeScript package version from the lockfile rather than a global installation.
25. Verify the resolved TypeScript package version matches the repository's declared toolchain.
26. Record the resolved TypeScript compiler path and package integrity metadata where available.
27. Enumerate tsconfig files and their extends/references relationships.
28. Identify project references and build graph boundaries without building the product.
29. Parse each applicable tsconfig using the TypeScript Compiler API.
30. Record compiler options that affect module resolution, decorators, strictness, and path aliases.
31. Document unresolved config inheritance or missing referenced projects as blockers.

## Program construction and source inventory

32. Construct a TypeScript Program for each relevant configured project using the Compiler API.
33. Record whether each Program was created successfully and its root file count.
34. Record the TypeChecker availability and any diagnostics preventing reliable analysis.
35. Enumerate source files included in each Program, excluding declaration-only library files from product counts.
36. Classify files into API routes, middleware, auth, tenant context, Store, database, jobs, webhooks, integrations, and tests.
37. Record excluded files and the exact reason for each exclusion.
38. Detect duplicate or overlapping Programs and prevent double-counting in aggregate metrics.
39. Capture syntactic diagnostics separately from semantic diagnostics.
40. Capture module-resolution failures and unresolved imports.
41. Produce a reproducible source inventory with path, project, category, and content hash.

## AST and call graph

42. Identify exported entrypoints for API routes, middleware, webhooks, scheduled jobs, and background workers.
43. Resolve imported symbols through the TypeChecker rather than matching function names alone.
44. Build function and method declarations with stable source locations.
45. Build call expressions and resolve their target symbols where possible.
46. Represent unresolved dynamic calls explicitly instead of guessing targets.
47. Track callbacks, promise continuations, async functions, and higher-order wrappers.
48. Track class methods, interface implementations, and dependency-injection registrations.
49. Track re-exports, barrel files, aliases, and path-mapped imports.
50. Track framework route discovery conventions and generated entrypoint patterns.
51. Report graph coverage, unresolved edges, excluded syntax, and known blind spots.

## Tenant context tracing

52. Locate all Tenant, Workspace, organization, and account context definitions.
53. Locate AsyncLocalStorage creation, enterWith, run, getStore, and propagation helpers.
54. Trace guardApi from route entry through every awaited operation.
55. Trace guardV1 and withV1 from request entry through handler completion.
56. Determine whether each request handler executes entirely inside an explicit context scope.
57. Trace nested async functions, callbacks, timers, promises, and queue handoffs for context propagation.
58. Identify every context mutation after an await boundary.
59. Identify every code path that can execute with missing or stale context.
60. Determine whether context is derived from authenticated server-side identity or caller-controlled input.
61. Map context lifecycle to request completion and error handling.

## Store and data-plane boundaries

62. Locate every Store factory, singleton, adapter, repository, and direct database driver import.
63. Enumerate all Store read, write, update, delete, list, and transaction callsites.
64. Resolve callsites to concrete implementations using symbols and imports.
65. Trace namespace/key construction for each callsite.
66. Identify DEFAULT_WORKSPACE_ID and every fallback to a default namespace.
67. Identify implicit global, process-wide, or shared mutable state used by tenant data paths.
68. Locate raw SQL and direct driver access that bypasses tenant-aware Store abstractions.
69. Trace transaction boundaries and ensure tenant predicates remain present inside transactions.
70. Identify cache keys and cache invalidation paths for tenant scoping.
71. Build a data-access matrix mapping entrypoint → context → Store/driver → namespace/filter.

## Security and negative-path evidence

72. Trace authentication and authorization checks before tenant context is established.
73. Trace workspace membership and role validation for each relevant entrypoint.
74. Identify any route that accepts workspace or tenant identifiers without membership verification.
75. Trace object-level authorization for read, write, update, and delete operations.
76. Identify default/fallback behavior when tenant context is absent.
77. Identify error handling that could continue execution after context initialization fails.
78. Identify logging paths that may expose tenant identifiers or customer data.
79. Identify SSRF, file, webhook, and integration paths only where they cross tenant boundaries.
80. Map each confirmed source-level issue to an existing audit finding ID or propose a new ID.
81. Classify each conclusion as CONFIRMED, REFUTED, PARTIAL, UNKNOWN, or NOT MEASURED with evidence.

## Validation and reproducibility

82. Create a minimal read-only AST validation script outside the repository tree.
83. Run the script against the exact recorded main SHA and pinned TypeScript version.
84. Verify Program and TypeChecker construction for every in-scope project.
85. Verify that source inventory counts reconcile with Program source files.
86. Verify that callsite counts reconcile with extracted call expressions.
87. Manually inspect representative resolved and unresolved graph edges.
88. Manually inspect all identified tenant-context entrypoints.
89. Manually inspect all default-namespace and raw-driver findings.
90. Repeat the analysis from a clean disposable workspace and compare deterministic outputs.
91. Record any discrepancy between repeated runs and explain its cause.

## Evidence, reporting and owner handoff

92. Create a concise executive summary separating source-level evidence from runtime proof.
93. Create an AST metrics table with Program count, TypeChecker status, parsed files, callsites, resolved edges, and unresolved edges.
94. Create an entrypoint-to-context-to-data-access graph or machine-readable equivalent.
95. Create a complete Store callsite inventory with file and line references.
96. Create a list of all default namespace and missing-context paths with exact source locations.
97. Update each relevant finding's evidence status without claiming runtime reproduction.
98. Preserve historical run-002/run-003 evidence as historical, not as proof for the current main SHA.
99. State explicitly whether AUDIT-008 and AUDIT-009 are source-confirmed, source-refuted, or unresolved on current main.
100. State explicitly whether Tenant Isolation can be considered proven; AST alone must not produce a runtime PASS.
101. Prepare exact patch proposals for any confirmed defect without applying them.

## Integrity and closeout

102. Verify source tree status remains unchanged from the initial checkout.
103. Verify no tracked or untracked product, test, workflow, migration, fixture, or configuration file was modified.
104. Verify no branch, PR, repository setting, deployment, database, or runtime state was changed.
105. Record all commands and outputs needed for an independent reviewer to reproduce the AST analysis.
106. Record blockers caused by missing permissions, unavailable packages, or incomplete project configuration.
107. Create one consolidated CORE AST handoff in docs/coordination/handoffs/inbox/ on Coordination only.
108. Include exact main SHA, toolchain versions, source hashes, evidence references, limitations, and findings.
109. Include an explicit list of files created or updated in Coordination.
110. Fetch the saved handoff back from GitHub and verify its complete content and line count.
111. Stop after the handoff; request separate owner approval before any code, test, CI, DB, migration, fixture, branch, PR, merge, or deployment action.

## Required final deliverables

1. One consolidated handoff: `docs/coordination/handoffs/inbox/CORE-READONLY-AST-MAIN-HANDOFF-20261228.md`.
2. Reproducible AST metrics and source inventory, embedded in the handoff or saved as supporting Coordination documentation.
3. Source-level call graph and tenant data-flow map with exact file/line evidence.
4. Updated finding dispositions for AUDIT-008, AUDIT-009, default namespace fallback, and direct Store/driver bypasses.
5. Exact remediation proposals only; no implementation.
6. Explicit statement whether the AST gap is closed, what remains unproven, and why SaaS admission remains GO/NO-GO.

## Completion criteria

All 111 stages must be addressed in order. For each stage report PASS, PARTIAL, BLOCKED, or N/A with evidence. A stage is not PASS merely because a file or symbol was not found. Fetch the saved handoff back from GitHub and verify completeness. If AST Program/TypeChecker cannot be constructed, report the exact blocker and stop without fabricating graph metrics.
