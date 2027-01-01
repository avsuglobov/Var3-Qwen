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

Pending CI on the exact PR head:
- [ ] worker async-isolation Vitest tests pass;
- [ ] existing Tenant PostgreSQL integration and AST/quality gates pass;
- [ ] real-HTTP Tenant acceptance passes unchanged on PostgreSQL 16 and 17 (66/66 or higher only if additive assertions are intentionally introduced);
- [ ] required-gate succeeds with no mandatory job skipped.

No production readiness claim is made by this evidence note. A successful current-SHA CI run is required before marking the async/worker/callback proof complete.
