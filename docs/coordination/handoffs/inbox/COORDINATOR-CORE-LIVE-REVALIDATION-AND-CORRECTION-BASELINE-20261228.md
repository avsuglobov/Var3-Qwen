# CORE — live revalidation and correction baseline

**Дата:** 2026-12-28 (UTC+07)  
**Тип:** coordinator handoff / correction preparation  
**Статус:** CORRECTIONS REQUIRED — one reproducible PG17 failure on PR #158; integration target CI green  
**Repository:** avsuglobov/Var3-Qwen

## 1. Authoritative live refs

| Ref | Live value | Meaning |
|---|---|---|
| `core/P0-tenant-isolation-preparation` | `845098cff6f13f55d1786e1538dd07070e520388` | Sole CORE integration/preparation branch; latest known HEAD |
| `core/CORE-GHA-E2E-20261228-r20` | `7347c809739052f74067a1ce95386b16b86297d1` | PR #158 head; candidate remediation |
| PR #158 | OPEN, DRAFT, base `main`, 39 commits, 12 files, +715/-113 | Do not merge to main |
| PR #158 current CI run #57 | `52208618199` | SUCCESS |
| PR #158 current CI run #58 | `52208702628` | FAILURE |
| CORE integration branch push run | `52209062366` on `845098c...` | SUCCESS, 4/4 jobs |

The live branch inventory contains `main`, `Coordination`, `core/P0-tenant-isolation-preparation`, `core/CORE-GHA-E2E-20261228-r20`, `design/UI-002-skip-link-focus`, and the audit branch. PR #157 and #159 are no longer in the open-PR list; #158 is the only open CORE PR observed. Do not infer branch deletion or rewrite history from that fact.

## 2. What is now proven

### PR #158 — exact head 7347c809...

Run #57 (`52208618199`) completed successfully:
- TypeScript Compiler API AST and call graph — PASS.
- Tenant acceptance PostgreSQL 16 — PASS.
- Tenant acceptance PostgreSQL 17 — PASS.
- Typecheck, lint, color checks, production build and full REST API E2E — PASS.
- Required CORE gate — PASS.

Run #58 (`52208702628`), same exact commit SHA, completed with:
- AST and call graph — PASS.
- Typecheck, lint, color checks, production build and full REST API E2E — PASS.
- Tenant acceptance PostgreSQL 16 — PASS.
- Tenant acceptance PostgreSQL 17 — FAIL.
- Required CORE gate — FAIL because a mandatory PG17 job failed.

PG17 log evidence:
- Job: `161447198251`
- Failing command: `npx vitest run --no-file-parallelism --reporter=verbose tests/postgres-tenancy.test.ts`
- One failed test: `tests/postgres-tenancy.test.ts > PostgreSQL и мультитенантность > 4. реальная персистентность (имитация перезапуска процесса): сущности читаются из PostgreSQL, поиск и billing работают`
- Assertion location: `tests/postgres-tenancy.test.ts:409:54`
- Error: `expected false to be true`
- Test file summary: 15 passed / 1 failed.
- PostgreSQL 17.12 service was healthy; migrations and schema bootstrap completed. This is not a runner startup or database availability failure.
- The other PG17 Tenant acceptance run on the same SHA passed. Treat this as a reproducible-on-one-run / potentially nondeterministic test-or-runtime defect, not as a green gate.

### CORE integration branch

Push run `52209062366` on `845098cff6f13f55d1786e1538dd07070e520388` is SUCCESS:
- Security R4/R4b/R5 — PASS.
- Quality, full Vitest, TC-0201..TC-0205 validator, typecheck, lint, colors, AI eval dry-run and production build — PASS.
- W-4 entitlement projection PG16 and PG17 — PASS.

Important boundary: this run does not contain the dedicated W-3.1 Tenant acceptance matrix or the PR #158 AST workflow. It proves the configured four jobs on the integration branch, not complete Tenant Isolation acceptance.

## 3. Required corrections — CORE

1. Re-fetch the live PR #158 metadata, branch HEAD, target branch HEAD, both run records and failed job log before editing.
2. Keep the exact failing assertion and its surrounding setup/teardown under review; inspect source around line 409 and the complete test flow, not only the assertion.
3. Compare successful run #57 and failed run #58 on the same SHA. Identify whether the difference is ordering, persisted state, transaction boundary, cleanup, search indexing, billing projection, timing, or an assertion that assumes a false default.
4. Reproduce the PG17 failure repeatedly in the hosted workflow; retain PG16 and PG17 as separate required acceptance environments.
5. Do not change the expected result merely to obtain green. Establish the intended persistence/search/billing contract and correct the implementation or test fixture according to that contract.
6. Add a narrowly scoped regression test for the discovered cause, with unique Tenant/Workspace/entity identifiers and deterministic setup/cleanup.
7. Verify that the fix does not weaken cross-Tenant denial, persistence after process restart, billing behavior, import recovery, audit rollback, or membership/lifecycle checks.
8. Run the exact hosted end-to-end sequence on the final candidate SHA: AST/TypeChecker, typecheck, lint, full Vitest, REST API E2E, Tenant acceptance PG16, Tenant acceptance PG17, security R4/R4b/R5, migrations/integration and production build.
9. Confirm every mandatory job is completed SUCCESS and the required aggregate gate is SUCCESS; no skipped mandatory job, quarantine, `test.only`, relaxed assertion, or mock substitution.
10. Publish a new evidence handoff with exact SHA, run IDs, job IDs, failed/successful log excerpts, test totals and artifact references.

## 4. Branch and governance rules

- The integration destination remains `core/P0-tenant-isolation-preparation`; do not introduce another long-lived CORE branch.
- PR #158 is currently based on `main`. Do not merge it into `main`, retarget it, or use its current green run #57 as merge approval.
- Prepare the corrected CORE candidate for integration into `core/P0-tenant-isolation-preparation` through a reviewable PR; preserve source branch history and do not force-push/reset/rebase.
- No merge to `main`, deployment, production/customer-data admission, secrets/settings/ruleset changes.
- AUDIT-008/009 and Tenant Isolation remain OPEN / NOT VERIFIED until exact-SHA AST + adversarial HTTP/PostgreSQL evidence closes the required scope.

## 5. Existing handoffs to read

- `CORE-AST-EXECUTION-ENVIRONMENT-READINESS-HANDOFF-20261228.md` — prior API-only environment blocker; superseded as a statement of current execution capability because hosted Actions now ran AST successfully on PR #158.
- `CORE-END-TO-END-AST-TENANT-SECURITY-REMEDIATION-HANDOFF-20261228.md` — historical blocked execution report; do not treat as current hosted-runner evidence.
- `CORE-GITHUB-NATIVE-VERIFICATION-HANDOFF-20261228.md` — exact-main baseline evidence; scope is main only.
- `CORE-GITHUB-ACTIONS-END-TO-END-TEST-AND-REMEDIATION-120-STAGES-20261228.md` — prior execution plan; reconcile its status with the live runs above.

## 6. Evidence links

- [PR #158](https://github.com/avsuglobov/Var3-Qwen/pull/158)
- [Successful CORE run #57](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52208618199)
- [Failed CORE run #58](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52208702628)
- [CORE integration branch run](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52209062366)
- [Target branch](https://github.com/avsuglobov/Var3-Qwen/tree/core/P0-tenant-isolation-preparation)

**Coordinator conclusion:** the previous “no executable runner” blocker is no longer an adequate description of CORE's current state: hosted Actions successfully ran AST, PostgreSQL and API E2E on PR #158. The active correction is the PG17 persistence/search/billing assertion at line 409, which failed on one run and passed on another at the same SHA. The candidate is not fully green until the failure is explained and the complete required gate passes on the final SHA.
