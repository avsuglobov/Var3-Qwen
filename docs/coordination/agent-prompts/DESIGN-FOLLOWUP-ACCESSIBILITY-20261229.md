# DESIGN — complete the two open UI fixes and their browser acceptance

**Owner:** DESIGN implementation agent  
**Repository:** avsuglobov/Var3-Qwen  
**Existing work surfaces:** PR #167 (`design/UI-002-clean-replacement-20261229`) and PR #168 (`design/DESIGN-FINDING2-WS-PAY-20261229`).  
**Authorization:** Coordinator authorizes implementation changes to code, tests, and directly required test workflows/fixtures. No additional audit is required before work starts.

## Current state and actual unfinished work

### PR #167 — UI-002 skip-link accessibility
The implementation and Playwright matrix are present, but the dedicated `e2e:shell` browser acceptance with screenshots/traces was not run. The PR is still draft. Complete the browser acceptance on the exact current head; fix real failures rather than treating the existing unit/CI success as sufficient.

### PR #168 — WorkspaceSwitcher and payment setup state
The implementation and focused unit tests are present. The remaining browser journey is blocked by `SAFE-UI-FIXTURE`: current fixture setup uses destructive shared-state cleanup (including `TRUNCATE ... CASCADE`) and must not be run against an ambiguous or shared database. Replace that setup with a safe, isolated fixture lifecycle; do not merely document the blocker.

## Workstream A — finish UI-002 in PR #167
1. Read the current PR head and the shell E2E command/workflow.
2. Run the dedicated shell browser test with screenshots/traces on the exact PR head.
3. Verify first-Tab skip-link visibility, visible focus indicator, Enter navigation to `main#main`, forward/reverse Tab behavior, light/dark themes, viewport matrix, and reduced-motion modes.
4. Fix implementation or test defects found. Keep the skip link hidden when not keyboard-focused and visible when `:focus-visible`.
5. Preserve the existing clean two-file scope unless a directly necessary test/fixture fix is demonstrated. Do not broaden into redesign.

## Workstream B — remove SAFE-UI-FIXTURE blocker in PR #168
1. Trace the existing public UI browser journey and every fixture setup/cleanup operation. Identify exactly which operations can affect pre-existing data.
2. Implement isolated, deterministic fixtures using a per-run temporary data directory or a uniquely named disposable PostgreSQL database/schema with a positively verified owner/identity. Prefer the existing safe test harness where it meets isolation requirements.
3. Never run `TRUNCATE ... CASCADE` against a shared, developer, staging, production, customer, or payment database. Do not use a fixed database name or broad cleanup query.
4. Make fixture creation idempotent and cleanup ownership-scoped: create only resources carrying this run's unique identifier; cleanup only those exact resources; cleanup must be safe after partial setup and on failure.
5. Add regression tests proving: a foreign/pre-existing database is rejected; fixture names are unique; cleanup cannot target a non-owned resource; failed setup leaves unrelated data untouched; repeated runs do not collide.
6. Wire the safe fixture into the PG16/PG17 public UI browser journey and run it. Do not convert the browser journey to skipped or weaken assertions.
7. If a CI permission or unavailable runner prevents the final hosted run, finish all implementation and local validations, commit the work, and report only that external execution dependency.

## Shared acceptance
- Run focused unit tests, shell/UI browser tests, typecheck, lint, and production build as applicable.
- Run browser acceptance on the exact pushed head SHA and retain screenshots/traces/reports as artifacts.
- Verify the WorkspaceSwitcher appears in expanded sidebar, is absent when collapsed, and uses the existing server-projected workspace/capability data.
- Verify payment page states for sent/claimed with card, online provider, both methods, neither method, and paid/cancelled invoices; no payment-provider behavior or real payment is introduced.
- Keep PR #167 and #168 separate and scoped. Do not merge either PR; report exact head SHAs and CI links.

## Constraints
- No additional audit/review gate; start implementation immediately.
- No real payments, customer data, production/shared databases, destructive shared-fixture setup, or secrets changes.
- Do not weaken accessibility, authorization, fixture-safety, or payment-state assertions.
- Do not force-push, rewrite history, or merge.

## Deliverables
Updated commits on the existing PR branches; safe fixture design implemented in code and tests; browser acceptance evidence (screenshots/traces); exact test/CI results and head SHAs; concise list of remaining externally blocked items, if any.
