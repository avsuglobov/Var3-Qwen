# DESIGN — исправить отказ accessibility E2E при безопасной очистке .data

**Owner:** DESIGN implementation agent  
**Repository:** avsuglobov/Var3-Qwen  
**Target:** PR #168, branch `design/DESIGN-FINDING2-WS-PAY-20261229`  
**Scope:** `web/e2e/lib/ui-audit-db-safety.mjs`, its unit tests, `web/e2e/lib/audit-fixture.mjs`, and UI audit workflow only as required.  
**Authorization:** Implement and commit the fix and regression tests. No additional audit/review cycle is a prerequisite. Do not merge.

## Confirmed failure
UI audit run [52552941223](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52552941223) fails on both PostgreSQL 16 and 17 at `npm run e2e:a11y` with:

```
a11y.check: ошибка запуска — UI audit file cleanup target must be inside this GitHub workspace
```

The current `assertUiAuditFileFixture()` requires both `root` and `dataDir` to be strictly below `GITHUB_WORKSPACE`. But `audit-fixture.mjs` computes `ROOT` as the repository root, which is exactly `GITHUB_WORKSPACE` in GitHub Actions. The intended cleanup target `.data` is a child. The guard therefore rejects a valid workspace root before accessibility tests start.

## Required implementation
1. Correct the containment policy: allow `root === GITHUB_WORKSPACE`; require the actual destructive target `dataDir` to be a strict descendant of the canonical workspace.
2. Resolve and validate real paths safely. Reject path traversal, absolute escapes, symlinked workspace/root/dataDir components that could redirect recursive deletion, and any target equal to the workspace itself.
3. Preserve the existing disposable-run opt-in and GitHub run/repository checks. Do not weaken PostgreSQL identity checks or database ownership marker validation.
4. Keep cleanup narrowly scoped to the exact workspace-local `.data` directory. Do not broaden deletion to parent directories or arbitrary caller-supplied paths.
5. Add regression tests for:
   - repository root equal to workspace with `.data` child — accepted;
   - nested repository root and nested `.data` — accepted;
   - target equal to workspace — rejected;
   - sibling/outside target and traversal — rejected;
   - symlinked target and symlink escape — rejected;
   - missing run context or disposable marker — rejected.
6. Keep tests deterministic and runnable without a live PostgreSQL server.

## Validation / completion
- Run the focused safety unit tests.
- Run the a11y E2E locally if the required disposable PG and browser dependencies are available.
- Push the fix to the existing PR #168 branch; do not create a parallel implementation branch.
- Confirm the new workflow run executes the a11y suite on both PG16 and PG17 and report exact run URL, HEAD SHA, job results, and remaining failures.
- Do not claim acceptance PASS while either matrix job is queued, skipped, or failed.

## Safety constraints
No production/shared/customer database; no credentials in logs; no broad deletion; no `continue-on-error`; no skip-based green status; no force-push; do not merge.
