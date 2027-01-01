# CORE provider inbox migration repair and verification — 2027-01-01

Branch: `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`
Repair commit: `8942bbe27d379d92caa19cc91e5a2974b051beff`
Parent: `6a139d67e2089ca55c5abb4e24380a34f11cfb00`

## Repair

Restored the provider inbox/cursor DDL as a complete section inside the single SQL template passed to `client.query(…)` after `BEGIN` and `pg_advisory_xact_lock` in `migratePostgres()`. Removed the malformed truncated CHECK expression and the duplicated SQL fragment that had been appended after the function.

Source read-back at the repair SHA confirms:
- one `await client.query(`` DDL template and one closing template delimiter;
- exactly one `inbound_delivery_inbox` declaration;
- exactly one `inbound_source_cursors` declaration;
- both declarations occur before the lifecycle inbox and before the DDL template closes;
- no stray post-function SQL tail remains;
- `migratePostgres()` retains BEGIN / advisory lock / DDL / default Workspace + schema version / COMMIT with ROLLBACK on error.

## Exact-SHA verification

All checks below are triggered for exact SHA `8942bbe27d379d92caa19cc91e5a2974b051beff`; they have not completed at the time of this report.

| Workflow | Run | State at report | Required jobs |
|---|---:|---|---|
| CI | [#53114726738](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53114726738) | QUEUED | quality job executes typecheck, lint, all Vitest suites sequentially; PostgreSQL harness jobs; PG16 + PG17 TXCORE and W-4 matrices; security E2E R4/R4b/R5 |
| CORE hosted E2E | [#53114726767](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53114726767) | PENDING | hosted CORE acceptance suite |

CI workflow order in the quality job is explicitly typecheck, lint, then full Vitest run. PostgreSQL matrix jobs include PostgreSQL 16 and 17. The security E2E job runs R4, R4b and R5. The CI run was queued and hosted E2E pending on the latest API poll; no tests are represented as passed or even started. The previous broken SHA `6a139d6…` CI failure is superseded by this repair commit and is not acceptance evidence for the repaired source.

## Remaining gate

Re-poll both exact-SHA runs, inspect job conclusions and logs, fix any newly exposed failures on the same CORE branch, and rerun. Record the final exact-SHA outcomes here and in the live status file. Do not mark TESTED/VERIFIED until every required job has completed successfully.

## Scope limits retained

This commit repairs migration SQL only. The transaction-aware Store API, migration of IMAP/Telegram/webhook consumers, durable SMTP/Telegram/CalDAV adapters, and PG16/PG17 provider-delivery race/crash/replay tests remain outstanding. Tenant production readiness and customer-data admission remain NO-GO.
