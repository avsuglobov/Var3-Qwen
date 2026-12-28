# CORE GitHub Actions end-to-end remediation — baseline

Date: 2026-12-28
Repository: avsuglobov/Var3-Qwen
Base: main
Verified base commit: bf9391cc7f2c772fd0f2587098a0793fb3f18394
Verified Coordination HEAD: 6cb07ed0be34648df8ae403c60bb6024d02c9955
Working branch: core/github-actions-tenant-remediation-20261228
PR #137: OPEN, base main, head design/UI-002-skip-link-focus; unrelated UI scope, do not modify.

## Scope
This branch is authorized by the owner prompt to add reproducible TypeScript Compiler API/TypeChecker evidence, run complete CORE/backend/security/PostgreSQL 16/17 tests on GitHub-hosted runners, and implement only confirmed in-scope CORE remediations. No merge, deployment, production access, repository settings/secrets/ruleset changes, or Coordination writes.

## Known evidence at baseline
- Exact-main Actions run 52087121528 completed successfully (four jobs: quality/tests/build, security R4/R4b/R5, W-4 PG16, W-4 PG17). This is baseline evidence only, not a result for this branch.
- Previous GitHub-native handoff: docs/coordination/handoffs/inbox/CORE-GITHUB-NATIVE-VERIFICATION-HANDOFF-20261228.md; its run evidence and limitations must be revalidated.
- Previous portable AST handoff: docs/coordination/handoffs/inbox/CORE-PORTABLE-AST-EXECUTION-PACKAGE-HANDOFF-20261228.md; it contains a 698-path inventory but no executed Program/TypeChecker.
- Historical run-003 cross-Tenant leakage evidence is not a fresh run on this branch and remains a critical unresolved risk.
- AUDIT-008 remains OPEN / CRITICAL; AUDIT-009 remains OPEN / HIGH; Tenant Isolation NOT VERIFIED; SaaS customer-data admission NO-GO.

## Source-level baseline observations
- web/lib/server/store.ts resolves missing Workspace context to DEFAULT_WORKSPACE_ID in api and driverSearch.
- web/lib/server/workspaces/context.ts has one source-level AsyncLocalStorage instance, exposes enterWorkspaceContext and runWithWorkspace.
- web/lib/server/auth.ts establishes context before awaited durable Tenant resolution.
- web/lib/server/api-keys.ts establishes key-bound context in guardV1; withV1 awaits the handler but does not visibly wrap the complete handler in runWithWorkspace.
These are source observations, not proof of runtime propagation or complete reachability. No speculative product patch is authorized by these observations alone.

## Required execution
All commands, npm ci, AST/TypeChecker, PostgreSQL migrations, tests and build must run only on GitHub-hosted Actions runners. Use exact checked-out event SHA, committed lockfile, Node 22.x, synthetic fixtures, PG16 and PG17. Upload reports even on failure. Do not mark skipped/unknown as PASS.

## Initial working tree
The branch was created directly from the verified main commit. No product files have yet been changed.
