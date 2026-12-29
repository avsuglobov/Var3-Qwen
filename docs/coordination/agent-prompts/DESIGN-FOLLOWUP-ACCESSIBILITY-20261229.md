# DESIGN follow-up — close UI fixture accessibility work

**Status:** ready for execution after the independent audit report has been reviewed and the coordinator explicitly releases this task.  
**Repository:** avsuglobov/Var3-Qwen  
**Scope:** DESIGN only; PRs #167 and #168.

## Objective
Finish the agreed UI fixture accessibility corrections without reopening completed CORE work or expanding the design scope.

## Mandatory start gate
1. Read the current Coordination start-gate instructions and use the live `main` SHA.
2. Read PRs #167 and #168, their current diffs, review threads, CI, and the independent audit report.
3. Reconcile the task against the audit findings. If the report identifies a blocker affecting these PRs, document the exact finding and stop for coordinator direction.
4. Confirm the work can remain entirely within DESIGN PRs #167/#168. If not, stop and report; do not create replacement PRs or touch CORE.

## Work
- Resolve only the outstanding, evidenced accessibility/fixture issues already in scope for PRs #167/#168.
- Preserve the existing safe-fixture access model; do not introduce production data, live customer data, or unsafe fixture shortcuts.
- Add or adjust focused tests for each changed behavior.
- Keep changes minimal and consistent with existing UI/design conventions.
- Do not broaden into redesign, unrelated cleanup, or new feature work.

## Validation
- Run the focused accessibility and fixture tests relevant to changed files.
- Run applicable lint/typecheck/build checks.
- Verify CI on the exact pushed head SHA.
- Report any skipped tests explicitly; never describe skipped checks as passed.

## Constraints
- Do not modify CORE, backend authorization, database harnesses, secrets, or unrelated workflows.
- Do not force-push, rewrite history, delete branches, or merge PRs.
- Do not weaken tests or accessibility assertions to obtain a green result.
- Preserve PR #167 and #168 as the work surface; coordinate any unavoidable scope change before proceeding.

## Deliverables
- Commits pushed to the existing DESIGN PR branch(es), only where appropriate.
- Updated PR descriptions if needed.
- A concise report listing changed files, commit SHAs, focused test results, CI run links, and unresolved items.
