# CI profiles

The repository separates UI validation from backend, database, architecture, and security validation.

## Design branch consolidation

The active UI workstream is `ci/ui-only-design-branches`. It consolidates the current UI changes from:

- `design/ui-platform` — the newer visual-audit runner, audit workflow, and audit-only instrumentation.
- `design/visual-polish` — shared UI tokens, navigation/workspace hierarchy, responsive controls, page polish, and audit improvements.
- `design/visual-polish-final` — KPI zero-state correction, KPI label clarification, and mobile control refinements.

Do not merge the legacy design branches directly into `main`; review the consolidated branch instead. The old `visual-polish-validation.yml` workflow was not carried forward because the focused `ui-ci.yml` and `ui-audit.yml` workflows replace its role.

## UI-only pull requests

A pull request that changes only the UI paths below runs both UI workflows:

- `.github/workflows/ui-ci.yml`: frontend TypeScript, ESLint, design-token/color guard, focused UI unit tests, and production build.
- `.github/workflows/ui-audit.yml`: visual UI audit (including the P1/P5/full audit modes).

The UI-only paths excluded from broad backend workflows are:

- `web/components/**`
- `web/styles/**`
- `web/app/(app)/**`, `web/app/pay/**`, and the root UI shell files `layout.tsx`, `page.tsx`, `not-found.tsx`, `icon.svg`
- `web/lib/i18n/**` and `web/lib/nav*.ts`
- `web/scripts/audit-*` and `web/scripts/check-hardcoded-colors.mjs`
- UI suites `web/tests/tokens.test.ts`, `web/tests/overview-selectors.test.ts`, and the shell browser check `web/e2e/shell.check.mjs`
- UI styling configuration `web/tailwind.config.*` and `web/postcss.config.*`
- The two UI workflow definitions themselves.

## Mixed UI and server-side changes

Some UI-adjacent files remain intentionally outside the backend exclusions because they execute on the server or affect runtime behavior:

- `web/instrumentation.ts` — server startup instrumentation used by the audit harness.
- `web/lib/server/billing/qrcode.ts` and `web/tests/qrcode.test.ts` — server-side QR SVG generation and its focused unit test; both remain in backend checks.
- `web/package-lock.json` — dependency lockfile; dependency changes continue to trigger backend quality checks.

`web/package.json` alone is treated as UI-only because this branch changes the audit script entry; UI CI still runs `npm ci`, lint, tests, and build. A package-lock change is not excluded.

When these files change, the relevant backend/quality workflows may run alongside the UI workflows. This is intentional: the UI-only filter must not hide server-side regressions.

Any API route under `web/app/api/**`, server code under `web/lib/server/**`, database, infrastructure, architecture, or security change continues to trigger its applicable backend checks.

## Main branch

Existing `push` checks on `main` remain unchanged. The path filters apply only to pull-request runs; they do not weaken checks after changes reach `main`.

## Maintenance

- Keep frontend checks in `ui-ci.yml` and visual checks in `ui-audit.yml`.
- Add new UI unit-test files to the focused test command in `ui-ci.yml` and the relevant UI path filters.
- When adding a backend, database, architecture, or security workflow, use the same explicit UI-only `paths-ignore` list on its PR trigger unless that workflow genuinely validates UI behavior.
- Do not use a blanket `web/**` exclusion: server/API code also lives under `web`.
