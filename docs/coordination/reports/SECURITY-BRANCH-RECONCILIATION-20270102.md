# Security branch reconciliation — 2027-01-02

## Scope and exact revision

- Repository: `avsuglobov/Var3-Qwen`
- PR: [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180), remains open and unmerged.
- Branch: `security/ASYNC-TENANT-ISOLATION-20270101`
- Audited HEAD: `cf350062b6df993b306efe2f000754e931dad1c2`
- This report is an evidence snapshot for that exact revision. It does not authorize merge, deployment, production migration, or runtime activation.

## F-1 — audited successor mapping lifecycle

The current W-4-004 migration contains:
- a mapping-generation uniqueness constraint and partial unique indexes for one active source and target;
- an insert guard requiring the next mapping generation and a strictly newer W-3 generation epoch;
- immutable mapping lineage and audited approval/revocation transitions;
- `fn_w3_tc_workspace_mapping_reapprove`, which serializes on the source pair, requires a revoked predecessor, validates the current active W-3 Tenant/Workspace epoch, and inserts an audited successor;
- PostgreSQL integration coverage for epoch rotation, stale-generation denial, and concurrent revoke/reapprove fencing.

Code and test coverage are present at the audited HEAD. Runtime acceptance remains blocked by the W-4 migration-application failure below; therefore F-1 is not accepted as passing on this revision.

## F-2 — W-3 request authorization and TC identity resolution

`web/lib/server/tenant-context.ts` resolves the active Tenant, approved Workspace mapping, active Tenant membership, and matching generation epoch on every request. Regular Tenant members require a Workspace membership. Tenant Admin is deliberately Tenant-scoped and can enter an approved mapped Workspace within that Tenant. The TC identity resolver additionally checks approved W-3/TC user and Workspace crosswalks and active TC memberships.

Unit coverage exists in `web/tests/tenant-context.test.ts`; the W-4 PostgreSQL integration suite exercises the mapped identity and authorization boundary. The live W-4 suite did not reach its test phase on this revision, so end-to-end F-2 acceptance is not established.

## F-3 — FORCE RLS identity audit path

The migration defines a narrow SECURITY DEFINER append function owned by `aiws_rls_helper`, with a fixed search_path, explicit INSERT grant, no UPDATE/DELETE grant, and a trigger that appends the revocation audit in the same transaction as the mapping state change. The helper role is explicitly BYPASSRLS in TC-0108 and is documented as restricted to reviewed SECURITY DEFINER helpers; runtime roles remain NOBYPASSRLS.

The PostgreSQL integration suite contains privilege/ownership checks, failed-audit atomicity coverage, and revoke tests under the migration owner and allowed database administrator. These tests were not reached because migration application failed first. F-3 is therefore implemented in source but not accepted by runtime evidence.

## Exact CI evidence at HEAD

GitHub Actions runs for `cf350062b6df993b306efe2f000754e931dad1c2`:
- W-3.1 Tenant control-plane PostgreSQL integration: **success**.
- SECURITY staging bundle: **success**.
- SECURITY deployment preflight: **success**.
- Transactional Core security drift-check: **success**.
- UI W-4 static acceptance: **success**.
- UI audit: **in progress** at the time checked.
- W-4 TC/TX PostgreSQL acceptance: **failure**. The job reached “Apply TC-W4-001..TC-W4-004 to isolated TXCORE database”; that step failed, and the role-based integration step was skipped.
- CORE hosted end-to-end: **failure**. Both PG16 and PG17 TXCORE cluster-mutating jobs failed at “Apply TC-W4-001..TC-W4-004 in isolated cluster”; the subsequent TXCORE PostgreSQL integration step was skipped. The real-HTTP Tenant acceptance jobs on PG16 and PG17 succeeded.
- CI: **failure**; typecheck, lint, color checks, production build, REST API E2E and the security R4/R4b/R5 E2E job succeeded, but at least one other job failed.

The W-4 failure is the immediate blocker. GitHub's available run/job metadata identifies the failing step but does not expose its SQL stderr through the read interface used for this audit. No SQL failure cause is guessed or recorded as fact.

## Gate and next action

**NOT READY TO MERGE.** The source contains F-1/F-2/F-3 remediation and targeted tests, but W-4 migration application fails before the PG16/PG17 identity-bridge tests execute. The next engineering action is to obtain the failing step's PostgreSQL stderr, fix the first migration error, and rerun the complete W-4 PG16/PG17 acceptance on the new exact branch HEAD. Keep PR #180 open.


## Follow-up remediation — 2027-01-02 12:24 UTC

The failed job log was retrieved and the first migration error was confirmed:

`psycopg.errors.UndefinedTable: relation "public.saas_tenants" does not exist`.

This was a test-harness ordering/isolation defect: TC-W4-004 reads the W-3 source identity relations, but the TXCORE cluster job had provisioned only the TC schema. The separate W-3 integration database did not populate the TXCORE database.

Committed remediation on the same PR branch:
- `infra/txcore/w4/test-fixtures/W3-source-identity-schema.sql` creates the minimal W-3 source relations in the disposable TXCORE acceptance database only; it is not a production migration.
- `.github/workflows/w4-txcore-postgres.yml` applies that fixture after TC-0101..TC-0108 and before TC-W4-001..004. Its PR matrix now runs both PostgreSQL 16 and 17.
- `.github/workflows/core-hosted-e2e.yml` applies the same fixture in its disposable PG16/PG17 TXCORE jobs before W-4 migrations.

The branch HEAD after these changes is `4537820e26b7df160384878711f71fd73f5c361f`. New GitHub Actions runs were queued for this exact SHA at 2027-01-02 12:24 UTC. Their results are not yet available; no acceptance PASS is claimed until the jobs complete and the W-4 role-based integration step actually runs.
