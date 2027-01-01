# SECURITY — AUDIT-008/009: async/worker/callback Tenant isolation evidence

- Direction / task: **SECURITY** — AUDIT-008/009, Tenant/Workspace isolation at async boundaries, scheduled workers, API keys and callbacks; negative cross-Tenant regression evidence.
- Date: 2027-01-01 (UTC)
- Status: **BLOCKED** (implementation/test slice exists; acceptance not passed).
- Working branch: `security/ASYNC-TENANT-ISOLATION-20270101`
- Initial branch HEAD: `b93751331bd12a7b7e32db38946447afdaf5383e`
- Current branch HEAD: `2965c7298d7e7255461b1b42430b07b540ece884`
- Existing review PR: [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180) — open, not merged. No additional branch or PR created for this report.

## Completed work

1. Added `web/tests/workspace-async-isolation.test.ts`: async worker tick Workspace context, awaited completion, per-workspace failure containment, and callback payload non-authority assertions.
2. Strengthened the existing real-HTTP webhook callback in `web/e2e/tenant-http.check.mjs`: Tenant A callback includes forged Tenant B / Workspace B routing fields; existing A/B event-visibility assertions remain.
3. Extended `.github/workflows/core-hosted-e2e.yml` so `security/**` branch pushes and PR heads enter the same PostgreSQL 16/17 real-HTTP Tenant matrix and required gate.
4. Added an evidence/acceptance note in `docs/audits/ASYNC-TENANT-ISOLATION-SECURITY-PR-20270101.md`.

## Changed files and commits

- `web/tests/workspace-async-isolation.test.ts` — [4bbd10c](https://github.com/avsuglobov/Var3-Qwen/commit/4bbd10c809ba1f2b1ae1d2834498ec3cc5ebf862), [3efdca6](https://github.com/avsuglobov/Var3-Qwen/commit/3efdca633244f4390a039f27718605f040fa7843), [9fa3668](https://github.com/avsuglobov/Var3-Qwen/commit/9fa3668a218b28c68e500358f06c0c71911cc52a).
- `web/e2e/tenant-http.check.mjs` — [c0df6ea](https://github.com/avsuglobov/Var3-Qwen/commit/c0df6ea4211fcc96a8cabce941fd5206016521f2).
- `.github/workflows/core-hosted-e2e.yml` — [e8cfc12](https://github.com/avsuglobov/Var3-Qwen/commit/e8cfc123f860459278dc6ae96ea28a9b7a41188d), [0257364](https://github.com/avsuglobov/Var3-Qwen/commit/0257364a4f2d0c810117cad22e4921b0e3402d51).
- `docs/audits/ASYNC-TENANT-ISOLATION-SECURITY-PR-20270101.md` — [2965c72](https://github.com/avsuglobov/Var3-Qwen/commit/2965c7298d7e7255461b1b42430b07b540ece884).

## Findings and severity

- **HIGH / BLOCKER — current real-HTTP Tenant acceptance fails on both PostgreSQL versions.** In CORE hosted E2E run [#53086899184](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53086899184), jobs “Real-HTTP Tenant acceptance PostgreSQL 16” and “Real-HTTP Tenant acceptance PostgreSQL 17” both failed at step “Real-HTTP two-Tenant acceptance (production next start runtime)”. The job API did not expose the failing assertion/output in the available response, so the precise assertion/root cause is **not yet determined**. Required CORE gate also failed because these mandatory jobs failed.
- **OPEN — AUDIT-008 and AUDIT-009 are not declared closed.** This PR adds focused regression evidence; it does not yet demonstrate complete closure of the original findings across all async/worker/callback paths.
- **OPEN — API-key path not newly re-exercised by this change.** Prior Tenant/API-key acceptance evidence exists on earlier revisions; this PR's failed real-HTTP run cannot be used as fresh confirmation.
- **OPEN — worker unit test has passed as part of the full Vitest suite on this SHA, but no dedicated isolated worker test run is recorded.**
- No production authorization/storage code was changed. No production, customer data, live payments or secrets were touched.

## Tests and exact results

- Workflow [CI #53086899201](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53086899201), exact SHA `2965c7298d7e7255461b1b42430b07b540ece884`: **SUCCESS**. Job “Качество, unit-тесты, eval:ai, prod-сборка” passed; its steps include `npm run typecheck`, `npm run lint`, full Vitest suites, `npm run check:colors`, dry-run AI eval and production build. The new worker test is included in the full Vitest suite.
- Workflow [UI audit #53086899209](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53086899209), exact SHA: **SUCCESS**.
- Workflow [W-0.1 migrations #53086899178](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53086899178), exact SHA: **SUCCESS**.
- Workflow [CORE hosted E2E #53086899184](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53086899184), exact SHA: **FAILURE**. Tenant isolated PostgreSQL 16/17, TXCORE PostgreSQL 16/17, typecheck/lint/build and AST jobs passed; both real-HTTP Tenant PostgreSQL 16/17 jobs failed; required CORE gate failed.
- Historical baseline [CORE hosted E2E #52688788282](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52688788282) previously showed 66/66 HTTP checks on its then-current SHA. This is historical evidence only, **not** a pass for current SHA. Existing assertions were not removed, skipped, weakened or reclassified. Current run did not establish 66/66.

Commands: no local shell/test command was run in this connector-only execution; results above are from GitHub Actions on the exact branch SHA.

## Blocker and next actions

Blocker category: **TECHNICAL**.

1. Retrieve the two real-HTTP job logs/artifacts or reproduce the failing acceptance on an isolated test environment; identify the exact failed assertion and regression source.
2. Fix only in the existing security branch/PR #180 (no new branch/PR, no main changes); retain all original 66 HTTP assertions and add the forged-payload assertion.
3. Re-run full CI and the required PostgreSQL 16/17 HTTP matrix on the new exact head SHA; verify both jobs and required-gate are green.
4. Inspect the callback route and worker scheduling paths against AUDIT-008/009; add any missing negative cases for Tenant substitution, context loss/leakage, failure/retry and callback mapping.
5. Update this report and the Coordination status register with fresh exact-SHA evidence. Mark PASS only after all acceptance criteria pass and findings are independently evidenced.

