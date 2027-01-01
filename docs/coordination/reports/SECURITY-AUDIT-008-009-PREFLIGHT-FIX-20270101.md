# SECURITY — real-HTTP acceptance preflight correction

- Direction: SECURITY / AUDIT-008/009, continuation of existing async Tenant isolation task.
- Date: 2027-01-01 UTC.
- Status: **PASS** — correction and exact-SHA Actions validation completed successfully (2027-01-01 UTC).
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

GitHub Actions runs completed successfully for this exact SHA:
- [CORE hosted E2E push #53090603521](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090603521) — **SUCCESS**; all 9 jobs passed, including required CORE gate.
- [CORE hosted E2E PR #53090607419](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090607419) — **SUCCESS**.
- [CI PR #53090607466](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090607466) — **SUCCESS**.
- [W-0.1 migrations PR #53090607418](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090607418) — **SUCCESS**.
- [UI audit PR #53090607429](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090607429) — **SUCCESS**.
- [CI push #53090603551](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090603551) — **SUCCESS**.

Detailed real-HTTP job log evidence:
- PostgreSQL 16: **72/72 OK, 0 FAIL**, including callback A with forged Tenant/Workspace fields remaining in Workspace A (stage 34); report artifact uploaded [tenant-http-pg16](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090603521/artifacts/18382356909).
- PostgreSQL 17: **72/72 OK, 0 FAIL**, same forged callback payload check passed; report artifact uploaded [tenant-http-pg17](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090603521/artifacts/18382511674).
- All isolated Tenant acceptance, TXCORE PG16/PG17, AST/call-graph, typecheck/lint/build and required gate jobs passed.

No local shell command was run in this connector-only execution; validation evidence is from completed GitHub Actions logs.

## Findings / next actions

- The preflight mismatch is corrected and the exact-SHA validation is **PASS**.
- Both real-HTTP Tenant acceptance suites passed 72/72 on PG16 and PG17; forged callback Tenant/Workspace identity payload was rejected as an authority source and remained scoped to Workspace A.
- This closes the preflight correction and hosted HTTP acceptance stage. Any broader lifecycle-writer audit items outside this exact acceptance scope remain tracked separately; this report does not claim unrelated work complete.
- No changes to `main`; no merge performed.
