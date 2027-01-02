# Async Tenant/Workspace isolation — security PR evidence

Date: 2027-01-01  
Base: `main` (pre-change HEAD `b93751331bd12a7b7e32db38946447afdaf5383e`)  
Scope: scheduled workers, async context lifetime, and public webhook callback routing.

## Existing acceptance retained

This change does not edit or remove assertions in the existing real-HTTP Tenant acceptance. The suite remains `npm run e2e:tenant-http`; its previously established PostgreSQL 16/17 baseline was 66/66 on the prior accepted revision. The security workflow is extended so the same required PostgreSQL 16/17 HTTP matrix runs for this `security/**` branch and its PR into `main`. The current PR run, not the historical baseline, is the evidence required for acceptance.

## Added regression coverage

| Surface | Regression proof | Test |
|---|---|---|
| Scheduled worker | Each async tick sees only its own Workspace context; the scheduler awaits completion | `web/tests/workspace-async-isolation.test.ts` |
| Worker failure | A rejected Workspace tick is contained; later Workspace ticks still execute and ALS context is not retained by the caller | same |
| Callback routing | A valid Tenant A webhook callback carries forged Tenant B / Workspace B fields in its JSON payload; event remains visible only in Workspace A | existing `web/e2e/tenant-http.check.mjs` callback acceptance, strengthened in place |
| Async context boundary | Callback payload is data, not an authority source; the explicit Workspace context remains authoritative | `web/tests/workspace-async-isolation.test.ts` |

## Implementation / CI changes

- No production authorization or storage behavior is changed.
- No existing real-HTTP assertion is removed, skipped, weakened, or reclassified.
- `.github/workflows/core-hosted-e2e.yml` now triggers for `security/**` pushes and PR heads.
- The existing `http-tenant-acceptance` job remains required by `required-gate`; security PRs are included in its condition, with the PostgreSQL 16 and 17 matrix unchanged.

## Acceptance status

**PASS on implementation SHA `655625191a3823f18291eb2c9f09c721fa9985a7`.**

- [x] Worker async-isolation Vitest coverage passes in the exact-head CI suite.
- [x] Tenant PostgreSQL integration, TypeScript AST/call-graph audit, typecheck, lint, production build and security E2E pass.
- [x] Real-HTTP two-Tenant acceptance passes on PostgreSQL 16: **72/72, 0 failures**.
- [x] Real-HTTP two-Tenant acceptance passes on PostgreSQL 17: **72/72, 0 failures**.
- [x] Required CORE gate passes with every mandatory job successful and no mandatory job skipped.

Evidence:
- CORE hosted end-to-end: https://github.com/avsuglobov/Var3-Qwen/actions/runs/53269406492
- CI: https://github.com/avsuglobov/Var3-Qwen/actions/runs/53269406412

The CORE hosted workflow was corrected to trigger automatically for `security/**` pushes and same-repository SECURITY PRs into `main`/CORE base branches. Its real-HTTP Tenant matrix now runs PostgreSQL 16 and 17 for PRs; the required gate checks both matrix results. The TXCORE cluster harness now applies TC-W4-001..004 before running the W-4 integration suite.

No production readiness claim is made by this evidence note. No production or staging provisioning, external delivery, or worker activation is authorized.
