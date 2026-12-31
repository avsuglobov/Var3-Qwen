# DESIGN — implementation assignment in three blocks

**Date:** 2026-12-31  
**Owner:** AI DESIGN  
**Target code branch:** `design/DESIGN-ACCESSIBILITY-FOLLOWUP-20261230`  
**Source of truth:** `docs/coordination/UI_REVIEW_KNOWN_BUGS_20261231.md` at Coordination blob `a7142df5d5fd325cd7cf6485f1d6a40f97accd05`  
**Authorization:** implementation of the seven already-approved tasks below is authorized, strictly within the existing target branch and scope of this assignment.

## General instructions

1. Re-fetch the current target branch HEAD before editing; inspect the actual code and revalidate every issue. If an item is already fixed, record evidence and do not touch it.
2. Complete all three blocks in order. Keep each block isolated in its own commit; do not mix files or changes from later blocks into an earlier block.
3. Work only in the existing target branch. Do not create branches or pull requests, do not modify `main`, do not merge, rebase, force-push, or rewrite history.
4. No unrelated refactoring, dependency upgrades, global redesign, copy/product-semantic changes, or scope expansion. Do not implement anything from the source document's “Не проверено” section.
5. For each visual issue, capture before/after screenshots with identical viewport, role, data, UI state, theme, and scroll position. Test Light and Dark. Cover 360/390/430/768/1024 px as relevant to the specific task.
6. Run targeted tests first, then the relevant project checks/build. Report exact commands and results. Never claim a test passed if it was not run; distinguish environment failures from product failures.
7. For role-based controls, verify server/API authorization as well as UI visibility. Preserve keyboard access, focus behavior, accessible names, and semantic states.
8. After each block, report commit SHA, changed files, diff summary, closed/open items, screenshots, test evidence, and known limitations; then continue to the next block without waiting for another prompt unless blocked by a product decision or missing access.
9. If a requirement cannot be implemented safely within scope, leave it unchanged and record the precise blocker rather than guessing.

## Block 1 — Mobile UX & Navigation

Implement only tasks 1, 2, 3, and 6 from the source plan:

- **Task 1 — Mobile tables:** Documents, Storage, Supply. At 360–430 px keep the identifying name/ID and status accessible. Choose the appropriate presentation per section: cards or usable horizontal scrolling with a clear affordance and key identifying column retained.
- **Task 2 — Tasks mobile actions:** completion and delete hit areas at least 44×44 px. Use exactly one safe delete pattern: Undo only if restoration is reliably supported; otherwise confirmation.
- **Task 3 — Tabs:** active tab scrolls into view and labels are not clipped in Settings, CRM, Documents, Integrations, Agents.
- **Task 6 — Dialogs at 1024 px:** keep the client-panel entry visible beside the conversation header when the panel is a Sheet; verify open, close, return-to-conversation, and keyboard operation.

Acceptance: reproduce each defect on current HEAD before fixing; validate all relevant widths and both themes; include before/after screenshots; avoid global tab-bar/padding changes unless a specific required fix proves them necessary.

## Block 2 — Design System Consistency

Implement only tasks 4 and 5:

- **Task 4 — Dark field contrast:** adjust only local field surface/border tokens and affected input/textarea/select styling. Measure meaningful border contrast against adjacent surface; target at least 3:1. Do not alter the global palette or `--muted-foreground`.
- **Task 5 — Primary CTA consistency:** use existing `variant="default"` for the main modal action and `variant="ghost"` for Cancel. Do not add `variant="primary"`. Inspect existing usages and preserve disabled/loading semantics.

Acceptance: record measured foreground/background pairs and contrast results; verify affected dialogs/forms in Light and Dark; confirm action hierarchy and keyboard states. No global redesign.

## Block 3 — Empty States & Validation

Implement only task 7:

- **Training:** show the course-name validation error adjacent to the field, with correct `aria-invalid` and associated error description/styling.
- **Storage:** provide a clear empty state for an empty knowledge-source list, explain the state, and provide the appropriate next action/CTA.
- Ensure page-level and field-level errors are not duplicated.

Acceptance: verify empty, invalid, and normal states in Light and Dark; validate accessible error association and CTA behavior; include screenshots and targeted tests.

## Explicit exclusions

- Do not revisit P0-1 RootLayout or P0-2 Viewer/Create unless current-HEAD revalidation demonstrates a regression directly relevant to this assignment; if already fixed, record it only.
- Do not implement P1-S6 global tab-bar padding, P1-S7 active “Menu” state, global focus-ring changes, global text/card contrast changes, or progress/status color semantics.
- Do not touch localization, copy, public pages, or any item in “Не проверено”.
- Do not change database, migrations, runtime configuration, deployment, or unrelated backend behavior.

## Completion report

At the end, provide one consolidated report with three block commits and per-block evidence, a task-by-task status table (verified / already fixed / blocked), exact tests and build results, screenshot references, and a concise list of residual defects. A successful build alone is not visual acceptance.
