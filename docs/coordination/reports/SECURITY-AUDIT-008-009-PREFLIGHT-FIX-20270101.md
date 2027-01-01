# SECURITY — real-HTTP acceptance preflight correction

- Direction: SECURITY / AUDIT-008/009, continuation of existing async Tenant isolation task.
- Date: 2027-01-01 UTC.
- Status: **IN PROGRESS** — correction committed; exact-SHA Actions validation is queued/pending.
- Existing work branch: `security/ASYNC-TENANT-ISOLATION-20270101`.
- Initial branch HEAD for this continuation: `2965c7298d7e7255461b1b42430b07b540ece884`.
- Current branch HEAD: `4035bee08cd5a8991841f929d8f213f5c29a85f5`.
- Existing PR only: [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180), open, unmerged. No new branch or PR created.

## Confirmed failure cause

Inspected both failed job logs from [CORE hosted E2E #53086899184](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53086899184):
- PG16 job [log job 164389275461](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53086899184) and PG17 job [log job 164389275488](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53086899184) both reached `npm run e2e:tenant-http`.
- All eight `tenant-http-db-safety.test.mjs` tests passed.
- Both then exited with: `tenant-http safety: destructive acceptance requires an approved CORE GitHub Actions event/ref and job identity`.
- Root cause: `.github/workflows/core-hosted-e2e.yml` had been extended to trigger for `security/**`, but `web/e2e/lib/tenant-http-db-safety.mjs` still allowed only `main` and `core/**` refs. The guard correctly failed closed. Since the harness exited before report generation, artifact upload then failed because no `web/artifacts/tenant-http-pg*.json` existed.
- This was a workflow/preflight allowlist mismatch, **not** a failed Tenant isolation assertion or PostgreSQL service failure. No real-HTTP Tenant assertions ran in those jobs.

## Correction committed on existing branch

1. [53bfdf0](https://github.com/avsuglobov/Var3-Qwen/commit/53bfdf000d8c5180702afcc1abdec251fe52dd60) — `web/e2e/lib/tenant-http-db-safety.mjs`: shared allowlist now accepts constrained `core/**` and `security/**` branch names for approved push/PR contexts; retains repository identity, same-repository PR checks, exact PR merge-ref, job identity and ephemeral DB URL checks.
2. [4035bee](https://github.com/avsuglobov/Var3-Qwen/commit/4035bee08cd5a8991841f929d8f213f5c29a85f5) — `web/e2e/lib/tenant-http-db-safety.test.mjs`: adds explicit security push and security-head PR positive cases through both acceptance predicate and destructive DB URL validation.

No production authorization/storage code changed. No Tenant acceptance assertions were removed, skipped, weakened or reclassified. No production/customer data, secrets or live payments were touched.

## Exact-SHA validation

Current head: `4035bee08cd5a8991841f929d8f213f5c29a85f5`.

GitHub Actions runs observed for this exact SHA:
- [CORE hosted E2E push #53090603521](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090603521) — **PENDING** at last check.
- [CORE hosted E2E PR #53090607419](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090607419) — **PENDING** at last check.
- [CI PR #53090607466](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090607466) — **QUEUED** at last check.
- [W-0.1 migrations PR #53090607418](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090607418) — **QUEUED** at last check.
- [UI audit PR #53090607429](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090607429) — **QUEUED** at last check.

The prior eight unit checks passed on the pre-fix SHA, but the new security branch cases are not yet confirmed by a completed run. No local shell command was run in this connector-only execution.

## Findings / next actions

- The original preflight blocker is technically identified and corrected in the branch.
- Overall AUDIT-008/009 remains **OPEN** until the exact-SHA full CI and both real-HTTP PostgreSQL 16/17 acceptance jobs pass and the original Tenant isolation criteria are independently evidenced.
- Next: monitor the exact-SHA runs; inspect both HTTP jobs' full logs and uploaded JSON artifacts; verify original 66-check suite plus forged callback payload check; address any real assertion failure without weakening the suite; publish a further Coordination report and update status register.
- No changes to `main`; no merge performed.
