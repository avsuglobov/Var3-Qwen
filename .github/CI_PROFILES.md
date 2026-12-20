# CI profiles

The repository separates UI validation from backend, database, architecture, and security validation.

## UI-only pull requests

A pull request that changes only the UI paths below runs both UI workflows:

- `.github/workflows/ui-ci.yml`: frontend TypeScript, ESLint, design-token/color guard, focused UI unit tests, and production build.
- `.github/workflows/ui-audit.yml`: visual UI audit.

The UI-only paths currently excluded from broad backend workflows are:

- `web/components/**`
- `web/styles/**`
- `web/app/(app)/**` and the root UI shell files `layout.tsx`, `page.tsx`, `not-found.tsx`, `icon.svg`
- `web/lib/i18n/**` and `web/lib/nav*.ts`
- `web/scripts/audit-*`
- The focused UI unit suites `web/tests/tokens.test.ts` and `web/tests/overview-selectors.test.ts`
- UI styling configuration `web/tailwind.config.*` and `web/postcss.config.*`

## Mixed or backend/architecture pull requests

If a pull request includes any file outside those UI-only paths, the applicable broad/backend workflows continue to run. This includes API routes under `web/app/api/**`, server-side code under `web/lib/**`, database and infrastructure files, and backend tests.

UI workflows run when their own UI path filters match. Thus a mixed UI + backend PR can run both profiles, while a UI-only PR avoids duplicating the backend profile.

## Main branch

Existing `push` checks on `main` remain unchanged. The path filters apply only to pull-request runs; they do not weaken checks after changes reach `main`.

## Maintenance

- Keep frontend checks in `ui-ci.yml` and visual checks in `ui-audit.yml`.
- Add new UI unit-test files to the focused test command in `ui-ci.yml` and to the relevant UI path filters.
- When adding a backend, database, architecture, or security workflow, use the same explicit UI-only `paths-ignore` list on its PR trigger unless that workflow genuinely validates UI behavior.
- Do not use a blanket `web/**` exclusion: server/API code also lives under `web`.
