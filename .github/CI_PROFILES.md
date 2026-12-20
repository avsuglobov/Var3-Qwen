# CI profiles

The repository uses separate CI profiles for UI-only and backend/architecture changes.

## UI-only pull requests

A pull request that changes only the UI paths listed in the workflow filters must run:

- `.github/workflows/ui-ci.yml`: frontend TypeScript, ESLint, design-token/color guard, focused UI unit tests, and production build.
- `.github/workflows/ui-audit.yml`: visual UI audit for the paths listed in that workflow.

The broad CI and backend/database/security workflows use `pull_request.paths-ignore: the explicit UI paths listed in the workflow filters`, so they do not repeat their work for a UI-only pull request.

## Mixed or backend/architecture pull requests

If a pull request includes any file outside the ignored UI-only paths, the applicable broad/backend workflows continue to run. UI workflows also run when their UI path filters match.

## Main branch

Existing `push` checks on `main` remain unchanged. This policy only filters pull-request runs; it does not weaken the checks applied after changes reach `main`.

## Maintenance

- Keep UI-only checks in `ui-ci.yml` and `ui-audit.yml`.
- Add new UI unit-test files to the focused test command in `ui-ci.yml`.
- When a workflow is added for backend, database, architecture, or security validation, give its PR trigger a `paths-ignore: the explicit UI paths listed in the workflow filters` filter unless it genuinely validates UI behavior.
- Do not use this filter for mixed UI + backend changes: GitHub runs the workflow when at least one changed path is not ignored.
