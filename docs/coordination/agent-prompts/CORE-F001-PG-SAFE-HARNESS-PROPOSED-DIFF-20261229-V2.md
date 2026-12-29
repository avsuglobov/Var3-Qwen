# CORE — F-001 PostgreSQL Safe Harness Remediation: complete proposed diff

**Task ID:** CORE-F001-PG-SAFE-HARNESS-PROPOSED-DIFF-20261229-V2  
**Date:** 2026-12-29  
**Repository:** `avsuglobov/Var3-Qwen`  
**Target branch:** `core/CORE-AUDIT-008-009-REMEDIATION-20261229`  
**Mode:** STRICT READ-ONLY ANALYSIS → COMPLETE TEXTUAL PROPOSED DIFF  
**Finding:** F-001 / HIGH

## 1. Owner instruction and objective

The owner has explicitly confirmed that CORE may continue this workstream now. **Do not wait for independent AUDIT-008/009 to finish.** Prepare a complete, source-grounded proposed unified diff that remediates F-001: unsafe PostgreSQL test DSN selection, insufficient database identity/ownership validation, and destructive test cleanup not confined to a proven disposable database.

This is strictly proposal-only. The authorization is for analysis and a textual diff, not repository edits or execution. Do not ask the owner to resolve coordination questions that are already answered in the live registry/matrix; the coordinator has reconciled those records.

Scope is F-001 only. Do not change or propose unrelated work for F-002–F-005. Do not touch `SAFE-UI-FIXTURE`, its scripts, fixtures or workflow paths. Do not conflate it with the Vitest PostgreSQL harness.

## 2. Mandatory Coordination start gate

Before analysis, read `MASTER_DEVELOPMENT_ROADMAP.md` and execute `docs/coordination/AGENT_MANDATORY_GATE.md` in the live `Coordination` branch in full. Record the start baseline and approvals. If the gate itself or a required document is unavailable, stop and report the exact missing item; do not invent facts.

Read the full current versions of:
- `AGENT_MANDATORY_GATE.md`, `MASTER_DEVELOPMENT_ROADMAP.md`, `PROJECT_NEXT_STEPS.md`
- `BRANCH_SYNC_MATRIX.md`, `LIVE_BRANCH_REGISTRY.md`, `README.md` (report exact absence if absent)
- `WORKSTREAMS.md`, `HANDOFF_REGISTER.md`, `DECISIONS.md`, `BLOCKERS.md`
- `INTEGRATION_STATUS.md`, `INTEGRATION_CONTRACTS.md`, `BASELINE.md`, `MIGRATION_REGISTER.md`
- `plans/CORE-AUDIT-008-009-REMEDIATION-PLAN-20261229.md` and latest relevant F-001/CORE handoffs.

Record live Coordination/main/target HEADs, PR state, exact-SHA workflow evidence and relevant decisions. The coordinator's current snapshot is not a substitute for rechecking refs.

## 3. Branch and authorization rules

Use only the existing branch `core/CORE-AUDIT-008-009-REMEDIATION-20261229` for read-only inspection. The last recorded HEAD was `b9bb3fc4bb4977f8d129eb7f128c6593da64ade8`, six commits ahead of main; verify its exact current HEAD before work.

The branch contains pre-existing changes. Preserve them completely:
- do not reset, rebase, cherry-pick, amend, force-push, update refs or add commits;
- do not treat unrelated pre-existing branch changes as part of the F-001 proposal;
- compare source against the exact live branch HEAD and identify the original blob SHA of every proposed changed file.

The owner deleted `core/CORE-GHA-E2E-20261228`. It is absent and must not be recreated, restored or used.

The prior independent AUDIT-008/009 wait condition is superseded for this F-001 proposal task. Proceed without waiting for that audit. This does not close AUDIT-008/009 or permit customer-data admission.

## 4. Strict prohibitions

Allowed: read source/docs/workflows/manifests, inspect GitHub metadata and completed CI evidence, search PostgreSQL consumers, analyze, and prepare a complete textual unified diff.

Forbidden:
- changing any repository file or applying any patch;
- creating/deleting/renaming files or branches;
- commits, pushes, ref updates, PR creation or PR updates;
- tests, builds, scripts, migrations, SQL, workflows or other command execution;
- any PostgreSQL connection, provisioning, cleanup or DB operation;
- CREATE/DROP/TRUNCATE/DELETE/ALTER/UPDATE or destructive seeding;
- workflow dispatch, secrets/variables/environments/permissions/branch-protection changes;
- production/staging/shared DB or customer/payment data access.

Do not claim a test, CI run, query or verification occurred unless it is evidenced as already completed on the exact SHA. All proposed verification commands must be marked NOT EXECUTED.

## 5. F-001 source inventory

At minimum inspect:
- `web/tests/postgres-tenancy.test.ts`
- `web/tests/postgres-reliability.test.ts`
- `web/tests/postgres-migrations-concurrency.test.ts`
- `web/tests/postgres-blob-gc.test.ts`
- `web/e2e/lib/tenant-http-db-safety.mjs`
- `web/e2e/lib/tenant-http-db-safety.test.mjs`
- `web/e2e/tenant-http.check.mjs`
- `.github/workflows/ci.yml`
- `.github/workflows/core-hosted-e2e.yml`
- `web/package.json`

Search all repository tests, scripts, fixtures, package scripts and workflows for:
`DATABASE_URL`, `TEST_DATABASE_URL`, `TRUNCATE`, `DROP DATABASE`, `CREATE DATABASE`, `pg`, `new Client`, `Pool`, provisioning and cleanup functions.

Classify every PostgreSQL consumer as:
1. destructive Vitest suite;
2. non-destructive/optional PostgreSQL test;
3. real-HTTP E2E disposable harness;
4. migration/bootstrap/admin integration test;
5. fixture/tool outside F-001 (explicitly exclude SAFE-UI-FIXTURE);
6. workflow/service provisioning only.

For every relevant file report path, live blob SHA, line/function, DSN source, connection lifecycle, destructive operations, CI callers and risk. Do not automatically include every consumer in the proposed diff: justify inclusion/exclusion individually. Preserve unrelated test contracts.

## 6. Required security design analysis

Independently verify the current source behavior; distinguish CONFIRMED from REPORTED/UNKNOWN.

Evaluate a shared helper (for example `web/tests/lib/pg-safety.mjs`) against these invariants:
- destructive PostgreSQL suites use explicit `TEST_DATABASE_URL` only; never fallback to `DATABASE_URL`;
- required CI suites fail closed before connecting when the test DSN is missing/malformed; optional local behavior is explicit and cannot silently skip required CI checks;
- credentials/full DSNs are never logged;
- localhost, database/role names, hostname strings, CI environment variables or run IDs alone do not prove disposable ownership;
- prefer unique per-suite disposable databases on an isolated PostgreSQL service/cluster, created from `template0` where supported;
- cryptographically strong nonce, exact generated identifier and authoritative lifecycle ownership marker;
- separate provisioner/admin privileges from least-privilege test role;
- verify actual server/database identity, host/service, port, DB name, actual owner, connected role, privileges, recovery mode, marker and run/suite nonce using checks actually available on supported PG versions;
- no universal `user_table_count === 0` assumption after migrations;
- validate identity immediately before destructive action and revalidate ownership before cleanup;
- identity check and destructive operation share one controlled connection lifecycle; no arbitrary callback DSN/pool substitution or TOCTOU gap;
- close in `finally`, including callback errors;
- failed validation means zero destructive SQL and no cleanup of an unowned database;
- prefer dropping only a proven generated disposable DB over broad `TRUNCATE ... CASCADE`;
- reject unsafe DSN input before network connection where possible.

Compare:
A. explicit `TEST_DATABASE_URL` + authoritative identity validation;
B. per-suite disposable DB provisioning on isolated service;
C. separate admin/provisioner and least-privilege test role.

Do not invent infrastructure or claim a property PostgreSQL cannot authoritatively prove. Document residual limitations.

### Keep harnesses separate

Analyze Vitest suites independently from `web/e2e/tenant-http.check.mjs` and `tenant-http-db-safety.mjs`. Inspect the HTTP harness's full provision/identity/teardown/cancellation lifecycle, but do not assume it proves Vitest safety or reuse it without evidence.

## 7. CI design

Inspect live `ci.yml` and `core-hosted-e2e.yml`. Propose a design that establishes isolation between destructive suites and concurrent runs, with narrowly scoped TEST_DATABASE_URL, safe provisioning/teardown, least privilege and cancellation behavior.

No shared fixed `aiws` database for destructive suites. Sequential execution or `--no-file-parallelism` is not isolation proof. Do not modify workflows or dispatch runs.

## 8. Negative test matrix

Specify mock/unit tests proving unsafe inputs fail before network/SQL and no destructive SQL occurs:
1. missing TEST_DATABASE_URL;
2. only DATABASE_URL set;
3. malformed DSN;
4. remote/production-like host;
5. disallowed port;
6. unexpected DB name;
7. unexpected actual DB owner;
8. unexpected role;
9. superuser privilege;
10. recovery mode;
11. missing ownership marker;
12. wrong run/suite nonce;
13. server/database identity mismatch;
14. failed validation → zero destructive SQL calls;
15. cleanup refusal without verified ownership;
16. generated-name/teardown mismatch;
17. unexpected DSN options;
18. callback failure still closes connection.

Any integration test design must use only a disposable PostgreSQL service after separate approval. No tests are to be run now.

## 9. Complete proposed diff

Provide a complete unified diff, not snippets, for every necessary F-001 file. For each file state:
- exact original blob SHA;
- reason and proposed change;
- local developer impact;
- CI impact;
- security invariant established;
- why it is in scope and why nearby consumers are excluded.

Include helper, affected suite adaptations, negative tests, package scripts and CI provisioning/cleanup changes only where source evidence requires them. Avoid cosmetic/unrelated refactors. If full diff cannot safely be produced, identify exact missing evidence and mark incomplete; do not fabricate.

## 10. Verification plan — NOT EXECUTED

List exact commands for static checks, negative unit tests, PostgreSQL integration, PG16/PG17 matrix and artifact sanitization. Mark every command NOT EXECUTED. State the expected evidence after a later separate approval; do not claim it exists.

## 11. Rollback plan

Specify exact original blobs to restore, workflow restoration, ownership-verified cleanup of only DBs created by an approved lifecycle, no history rewrite/force-push, and abort behavior when ownership is uncertain. Do not execute rollback.

## 12. Report format

1. Coordination gate and live SHA baseline.
2. Branch/PR state.
3. F-001 current source evidence.
4. Complete classified PostgreSQL consumer inventory.
5. Security architecture and alternatives.
6. Exact proposed changed files + original blob SHAs.
7. Complete proposed unified diff.
8. CI isolation/provision/cleanup design.
9. Negative test matrix and no-destructive-SQL proof.
10. Verification commands (all NOT EXECUTED).
11. Rollback.
12. Risks/unknowns.
13. Owner approval checklist.
14. Verdict: READY FOR OWNER REVIEW / PLAN NEEDS REVISION / BLOCKED — INSUFFICIENT LIVE EVIDENCE.

Use exact refs, blob SHAs, line ranges and completed workflow IDs where available. Explicitly confirm no repository files/refs/PRs/workflows/tests/DBs/external systems were changed or executed.

**Stop after saving the complete textual proposal/report in the Coordination handoff inbox. Do not implement. F-001 remains OPEN/HIGH until a later separately approved implementation and verification. AUDIT-008/009 remain open; customer-data admission remains NO-GO.**
