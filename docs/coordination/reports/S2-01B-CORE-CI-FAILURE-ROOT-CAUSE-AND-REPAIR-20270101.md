# CORE CI failure root cause and repair — 2027-01-01

## Status

**REPAIRED IN SOURCE; exact-SHA CI/E2E still running. No pass is claimed yet.**

Working branch: `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`  
Current HEAD: `6c127163124cd04b6db6aa1abb63d5f10f02ed0d`

## Root cause

The failed exact-SHA runs were:
- [CI #53099363126](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53099363126)
- [CORE hosted E2E #53099363093](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53099363093)

The primary failure was malformed SQL-template content in `web/lib/server/storage/pg-migrations.ts`, introduced with the lifecycle inbox schema. The `payload_sha256` CHECK expression was left unterminated, the rest of the inbox DDL was displaced, and a duplicate tail was left after the migration function's closing brace. TypeScript consequently reported TS1005/TS1434/TS1160 (including an unterminated template literal). Vitest could not transform PostgreSQL suites and reported `PARSE_ERROR Unexpected token`. Production builds, typecheck, AST checks and many independent PostgreSQL matrix jobs then failed as cascades from this single malformed source file.

The representative failed CI matrix had 12/16 jobs failing; representative E2E jobs also failed in typecheck/build and PostgreSQL suite transform. This was not evidence of twelve independent runtime regressions.

## Repair

- `d4b116694ecede6fe7348de6ee0c8983c6845bbd` — completed the inbox DDL, including the SHA-256 constraint, processed timestamp, composite primary key and tenant index; restored the outbound table boundary.
- `6c127163124cd04b6db6aa1abb63d5f10f02ed0d` — removed the duplicated migration tail after the transaction/function closure.
- Re-read the current branch file from the raw GitHub content endpoint and verified:
  - the inbox CHECK is closed as `^[a-f0-9]{64}$`;
  - the inbox DDL closes before the outbound outbox table begins;
  - the duplicate `}), processed_at` tail is absent;
  - the file ends with the original transaction cleanup and function closure.

The source is structurally repaired. CI is the authority for TypeScript parsing, SQL migration execution and runtime regression status.

## Current exact-SHA gates

HEAD: `6c127163124cd04b6db6aa1abb63d5f10f02ed0d`

- [CI #53100988855](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53100988855) — 16 jobs queued at last inspection.
- [CORE hosted E2E #53100988901](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53100988901) — pending; job list not yet available.

Runs #53100969474/#53100969435 and earlier are for superseded SHAs and are not acceptance evidence for current HEAD.

## Remaining

Do not close the lifecycle event/in-flight revoke task until exact-SHA workflows pass. If any failures remain after the parse repair, inspect and fix those independently. R1–R4, AUDIT-008/009, remaining consumer migration and W-3/TC topology verification remain open. Customer-data admission remains **NO-GO**.
