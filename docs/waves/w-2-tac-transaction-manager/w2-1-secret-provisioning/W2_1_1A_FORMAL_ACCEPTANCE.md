# W-2.1.1a — Formal Acceptance

**Status:** ACCEPTED / ПРИНЯТ  
**Date:** 2026-12-17  
**Pull request:** [#69](https://github.com/avsuglobov/Var3-Qwen/pull/69)  
**Implementation branch:** `implementation/w2-1-1a-tac-provisioning-adapter`  
**Accepted implementation HEAD:** `cd03e729ef7bf872c6d2b4014d6ff2fe1afa013c`  
**Verified PR merge-ref commit:** `19a0c6333157e1fff6cebe8c877ab62829b058c7`

## 1. Acceptance decision

W-2.1.1a — trusted TAC secret provisioning adapter for TC-0301 — is formally accepted within the scope defined below. The decision covers the adapter and the corrected, isolated test infrastructure, including R-01, R-02 and R-03.

This acceptance is based on the reviewed PR diff, the published implementation and correction reports, and the successful GitHub Actions run #6 on the PR merge ref against the then-current `main`.

## 2. Verified acceptance evidence

Specialized workflow: [W-2.1.1a Actions run #6](https://github.com/avsuglobov/Var3-Qwen/actions/runs/50092733381)  
Workflow ID: `458117928`  
Run ID: `50092733381`

| Gate | Result |
|---|---:|
| Python syntax + cleanup guard self-test | PASS; 13/13 hostile cases |
| Negative guard suite GT-01…GT-11 + secret hygiene | 21 PASS / 0 FAIL |
| PostgreSQL 16 ephemeral adapter suite | 18 PASS / 0 FAIL |
| PostgreSQL 17 ephemeral adapter suite | 18 PASS / 0 FAIL |
| Specialized workflow jobs | 4/4 success |
| Repository regression workflows on the PR merge ref | All listed runs success |

The regression workflows included W-1 Database Foundation, repository CI, W-0.1 Migrations, W-0.1 L1 Matrix, W-0.1 Backup/PITR, and Transactional Core security drift-check.

## 3. Accepted technical boundaries

- Provisioning remains a separate trusted operation, not a phase migration.
- Secret values are passed to PostgreSQL using psycopg bind parameters; the confirmation query does not read the secret column.
- The adapter fails closed on invalid input, database errors, and duplicate key IDs.
- The migration runner `infra/txcore/migrate.py` and the TC-0101…TC-0108 migration journal remain outside the provisioning operation and unchanged by this work.
- Runtime permissions and RLS boundaries are not expanded by the adapter.
- R-01/R-02/R-03 protections are included in the test harness: unique ephemeral run roots, explicit ownership proof before destructive cleanup, and retention of an unowned guard workspace.
- Test execution was limited to isolated ephemeral PostgreSQL clusters. Staging and production were not touched.

## 4. Explicit exclusions and remaining prerequisites

This acceptance does **not** authorize or accept:
- W-2.1.1b, W-2.1.1c, W-2.1.1d or W-2.1.1e;
- staging or production provisioning or migration execution;
- delivery, keyring, rotation or revocation implementation;
- closure of OD-03 or OD-05;
- any relaxation of D-11 prerequisites.

D-11 staging PostgreSQL LOGIN-role credentials remain a prerequisite before staging provisioning/runs. OD-03 and OD-05 remain owner decisions to close before the relevant delivery/production operations.

## 5. Branch and merge status

At the time of formal acceptance, PR #69 was open and unmerged. The owner subsequently authorized the merge.

- PR #69: **MERGED** — https://github.com/avsuglobov/Var3-Qwen/pull/69
- Merge commit: `ea470ad2de3cb564f76adacae588fde49da0fd66`
- Merge method: merge commit.
- The accepted implementation and this acceptance record are present in `main`.
- Staging and production were not accessed or modified by the merge.

This section records the actual post-acceptance repository state. It does not expand the accepted scope beyond W-2.1.1a.
