# SAFE-UI-FIXTURE — design review

**Task:** DESIGN-UNIFIED-UI002-FINDING2-CLOSEOUT-20261229  
**Date:** 2026-12-29  
**Status:** DESIGN PROPOSAL ONLY — NOT IMPLEMENTED / NOT INDEPENDENTLY REVIEWED / NOT APPROVED FOR EXECUTION

## 1. Executive conclusion

The current UI audit fixture is unsafe to execute against an unverified DSN. In `web/e2e/lib/audit-fixture.mjs`, `resetA11yFixture()` checks only `AIWS_DB_DRIVER=postgres` and that `DATABASE_URL` is non-empty, then connects to that DSN and issues `TRUNCATE ... CASCADE` against four tables. It subsequently recursively removes the app `.data` directory. The function does not validate hostname, port, database name, database owner/role, privileges, a per-run identity marker, an allowlist, or an independently verified disposable database identity.

The current `.github/workflows/ui-audit.yml` provides a per-run PostgreSQL service endpoint and a run-specific password, but uses the fixed database name `aiws_audit` and passes a direct service DSN as `DATABASE_URL`. This is useful isolation by job boundary, but the fixture itself does not prove that the DSN belongs to that service. Workflow configuration is not changed by this proposal.

**Decision:** do not call the current fixture, do not run Pay browser journey, and do not execute SQL/cleanup. SAFE-UI-FIXTURE remains BLOCKED pending implementation, independent review, and explicit owner approval.

## 2. Observed trust boundaries

| Boundary | Current observation | Risk |
|---|---|---|
| DSN source | `DATABASE_URL` is accepted directly | Arbitrary environment injection can redirect destructive SQL |
| Driver gate | Only `AIWS_DB_DRIVER=postgres` | Does not establish disposability |
| Target identity | Checks table existence only | Shared/prod/staging DB with matching schema passes |
| SQL privileges | Uses connection role without checking role attributes | Elevated role can destroy more than fixture-owned data |
| Destructive setup | `TRUNCATE ... CASCADE` | Cascading data loss on wrong target |
| File cleanup | `rmSync(ROOT/.data, recursive:true)` | Deletes persistent local state without identity check |
| Tenant fixture | Direct SQL provisioning and operator grant upsert | Synthetic records are not sufficient protection against wrong target |
| Concurrency | No database-per-run identity in fixture | Fixed DB/table names and shared DSN can collide |

The reviewed fixture source blob is `3bc133986979ceb786a7b6e554c807bc0a10041f` at PR #168 HEAD `8c2be66623c31c54ff3075c7c89d124cd6e64c09`.

## 3. Proposed architecture

### 3.1 Provisioning boundary

A separate CI bootstrap/provisioner (not the browser test process) should create one uniquely named database per workflow run and attempt, e.g. `ui_a11y_<run-id>_<attempt>_<nonce>`. It must:
- run only on an explicitly approved local disposable environment or the intended isolated CI service;
- accept only a separately configured admin DSN whose host/port are pinned to an allowlisted loopback/service endpoint;
- verify PostgreSQL server identity and expected major version;
- create a dedicated database and a dedicated non-owner test role with only CONNECT, schema usage, and required DML privileges;
- write a random per-run marker into a dedicated metadata table, including run ID, attempt, nonce, creation timestamp, and expected database name;
- grant the test role no CREATEDB, CREATEROLE, SUPERUSER, REPLICATION, BYPASSRLS, or ownership of unrelated objects;
- emit a short-lived test DSN only to the isolated job environment; never log credentials.

The application/test role must not have authority to create/drop databases or roles. Provisioning credentials must not be passed to the application or browser process.

### 3.2 Fail-closed validator

Before opening any transaction that can mutate data, the fixture validator must require all of:
1. explicit opt-in flag, e.g. `AIWS_DISPOSABLE_FIXTURE=1`;
2. a dedicated test-only DSN variable (never silently fall back to `DATABASE_URL`);
3. protocol `postgres:`/`postgresql:`, expected port, exact allowlisted host/service identity;
4. exact database name matching the run-scoped naming grammar and current run ID/attempt;
5. successful read-only server identity query (current_database, inet_server_addr/port, server_version, current_user, session_user);
6. marker row matching a cryptographically random run nonce and expected database identity;
7. role attributes and effective privileges within an explicit least-privilege allowlist;
8. no production/staging/shared hostname, database, role, or credential source;
9. an exclusive per-run advisory lock or equivalent lease to prevent concurrent reuse;
10. all checks completed before the first mutating SQL statement.

Any missing, malformed, contradictory, or unavailable identity signal must abort before mutation. No fallback to `DATABASE_URL`, no inferred disposable state from hostname alone, and no "best effort" behavior.

### 3.3 Test lifecycle and teardown

- Each run owns a unique database; no shared schema/database between jobs or attempts.
- All rows are synthetic and namespaced by the run nonce.
- Browser journey uses deterministic synthetic invoice/payment token values only; no provider calls, real customer data, real credentials, email, or webhooks.
- Teardown runs in the external provisioner, not the test role.
- Before teardown, re-query server/database identity and marker, verify exact run ID/attempt/nonce, ensure the database name is still the expected run-scoped name, and acquire the teardown lease.
- If any check fails, **leave the database intact and alert**. Never guess which database to clean.
- Prefer dropping only the uniquely created disposable database after independent identity validation; never use table-wide TRUNCATE against a shared database.
- File cleanup must use a unique temp directory created by the run, verify it is a child of the configured temp root and is not a symlink, and remove only that exact directory. Do not recursively remove repository `.data`.

## 4. Threat model

| Threat | Control | Required negative assertion |
|---|---|---|
| Production-like hostname | Exact host allowlist + explicit disposable marker | Abort before connection/mutation |
| Staging/shared DB | Run-scoped database name + marker | Abort before mutation |
| Missing opt-in/marker | Mandatory explicit flag and marker | Abort |
| Arbitrary external DSN | Dedicated DSN var + endpoint allowlist | Abort |
| Unknown database | Exact name + marker match | Abort |
| Wrong DB role | Query role identity/attributes | Abort |
| Elevated privileges | Reject superuser/CREATEDB/CREATEROLE/BYPASSRLS and unexpected grants | Abort |
| Cleanup against non-disposable DB | Repeat identity validation at teardown | Preserve target; no cleanup |
| Expected/actual identity mismatch | Compare all identity fields and nonce | Abort |
| Parallel run collision | Unique run+attempt+nonce plus lock | One owner only; other run aborts |
| DNS rebinding/endpoint drift | Resolve and pin approved service identity; verify server-side address and DB marker | Abort on mismatch |
| Marker copied to another DB | Bind marker to DB name, server identity, run nonce and creation record | Abort |

## 5. Safe negative-test strategy

Implement the validator as a pure function over a typed identity snapshot, then unit-test it without opening a database connection. For each negative case, assert both `rejected === true` and that the injected mutation callback was never called.

Required test cases:
- production-like hostname;
- staging/shared database name;
- missing disposable marker;
- arbitrary external DSN;
- unknown database;
- unexpected database role;
- superuser/elevated privileges;
- teardown with non-disposable target;
- expected vs actual identity mismatch;
- concurrent run collision / duplicate run identity;
- missing explicit opt-in;
- missing dedicated test DSN (including `DATABASE_URL`-only environment);
- symlink or path escape for temp cleanup.

Positive validator tests may use literal synthetic identity objects. Do not connect to PostgreSQL in validator unit tests. Integration verification of provisioning/teardown is a later separately approved task on a newly provisioned disposable database.

## 6. Allowed now vs approval required

**Allowed in this design-only stage**
- read-only source/config review;
- pure validator design and unit tests that do not connect to a database;
- static checks and documentation;
- review of the proposed threat model.

**Requires separate written owner approval**
- implementing changes to the existing fixture/harness or workflow;
- provisioning/creating/dropping databases or roles;
- running migrations or any fixture setup;
- any `TRUNCATE`, `DROP`, `DELETE`, destructive cleanup, or SQL against a live database;
- running the Pay browser journey;
- using any production, staging, shared, or customer data/credentials;
- modifying workflow definitions, triggers, permissions, secrets or branch protection.

## 7. Admission criteria

SAFE-UI-FIXTURE may be considered for independent review only after:
1. a minimal implementation proposal and exact file diff are prepared;
2. validator unit tests cover every negative case above and prove zero mutation calls;
3. a reviewer independent of the implementer reviews the threat model and code;
4. owner approves exact implementation commit, target environment, database provisioning/teardown commands, and test invocation in writing;
5. CI service identity, run-scoped database, least-privilege role and marker are verified;
6. teardown revalidates identity and fails closed;
7. Pay browser journey is run only on the newly provisioned disposable target, with exact SHA and artifacts recorded.

**Current result: BLOCKED / DESIGN PROPOSAL ONLY.** This document is not a safety approval and does not authorize execution.
