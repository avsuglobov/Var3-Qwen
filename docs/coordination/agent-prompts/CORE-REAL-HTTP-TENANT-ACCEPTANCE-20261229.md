# CORE — enable and prove Real-HTTP Tenant acceptance

**Status:** execution task; begin only after the coordinator confirms the independent audit disposition and releases this validation work.  
**Repository:** avsuglobov/Var3-Qwen  
**Baseline:** current `main`; merged remediation commit `c15ca8b6ab5675f7aba7fd9c8c42bfd10a545c48`.

## Objective
Replace the currently skipped Real-HTTP Tenant acceptance check with a genuine, isolated, fail-closed end-to-end run. The existing skipped status is not evidence of acceptance.

## Mandatory start gate
1. Read the current Coordination start-gate instructions and verify the live `main` SHA (do not assume the baseline SHA is still HEAD).
2. Inspect the exact workflow/job that currently skips Real-HTTP Tenant acceptance and identify the legacy-branch pin or other skip condition.
3. Trace the HTTP test harness, test data lifecycle, CI secrets/variables, and tenant authorization assertions before changing anything.
4. If the test cannot run safely using existing CI mechanisms and disposable resources, stop and report the blocker. Do not guess credentials or provision shared infrastructure.

## Work
- Remove the skip only when the real HTTP path can run safely and deterministically in CI.
- Run the application and test client through the actual HTTP boundary; do not substitute direct service/repository calls.
- Use only job-local ephemeral/disposable PostgreSQL resources and the established safe provisioning harness.
- Keep migration/admin credentials separate from runtime credentials.
- Assert tenant isolation and authorization at the HTTP boundary, including cross-tenant denial and the relevant success path.
- Ensure cleanup is scoped to resources created by the job and is safe on both success and failure.
- Keep the workflow fail-closed: missing configuration, unsafe database identity, or unavailable required services must fail the job, not silently skip acceptance.

## Validation
- Demonstrate that the HTTP acceptance tests actually execute (include test names/counts and logs), rather than merely showing a green workflow with skipped tests.
- Run against the supported PostgreSQL matrix where applicable.
- Run the full affected CI workflows and verify results on the exact pushed head SHA.
- Explicitly report any remaining skipped checks and why they are unrelated.

## Constraints
- Never use production, staging, shared, customer, or payment databases.
- No destructive SQL unless disposable database identity and ownership are positively verified.
- Do not expose, print, rotate, or create secrets outside existing approved secret-management paths.
- Do not weaken assertions, disable security checks, or convert failures into skips.
- Do not force-push, rewrite history, delete branches, or merge without explicit coordinator instruction.
- Keep changes limited to the HTTP acceptance harness and directly required tests/workflows; no unrelated CORE remediation.

## Deliverables
- A focused PR against `main` (unless the existing coordination plan specifies an already-open dedicated PR).
- Exact commit SHA and CI run links.
- Evidence that real HTTP requests and tenant-isolation assertions executed successfully.
- A short summary of safety boundaries and any remaining blockers.
