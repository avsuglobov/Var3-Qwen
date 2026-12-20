# OFQ-1 — Timeout and duplicate-remediation policy

**Status:** policy proposal; numeric defaults and operational procedure remain OPEN  
**Scope:** design only; no SQL or operational execution

## 1. Purpose

This document separates lock correctness, bounded waiting, statement execution, and end-to-end operation duration. It also defines a fail-closed response to duplicate active TAC keys. It does not authorize changing keys or applying DDL.

## 2. Distinct timeout controls

| Control | PostgreSQL / orchestration mechanism | What it bounds | What it does not guarantee |
|---|---|---|---|
| Runner serialization | Transaction-scoped advisory lock, if used | Competing OFQ-1 runner invocations that use the same lock protocol | Does not block application writers that do not acquire that advisory lock |
| Heavyweight lock wait | `lock_timeout` | Time waiting to acquire each PostgreSQL lock | Does not cap total statement execution time |
| Statement execution | `statement_timeout` | Duration of an individual statement | Does not cap total multi-statement operation duration |
| Whole operation | Caller/orchestrator deadline | Total elapsed execution including connection, preflight, transaction and verification | Does not replace server-side cancellation or cleanup |

The table lock plus duplicate recheck under that lock provides the database correctness boundary. The advisory lock is only an additional serialization mechanism.

## 3. Configuration contract

Before implementation, define a versioned, non-secret configuration contract containing:
- `runner_lock_timeout` (if advisory serialization is used);
- `postgres_lock_timeout`;
- `postgres_statement_timeout`;
- `operation_deadline`;
- bounded retry count and backoff (or explicitly no automatic retry);
- cancellation and rollback behavior;
- metric names and thresholds.

Values must be configurable per environment and operation, validated against documented lower/upper bounds, and rejected if missing or invalid. No universal 30-second default is accepted by this document.

Defaults must be derived from measured lock-wait distributions, table size, index build duration, deployment windows, and service SLOs in representative PG16/PG17 environments. Evidence must include p50/p95/p99 and maximum observed values under a representative load, plus a safety margin approved by the owner and reviewer. Never use production measurements or secrets in public CI logs; publish sanitized aggregates only.

## 4. Failure behavior

- Lock timeout: abort transaction; report a bounded retryable result only if the operation is proven to have made no committed change.
- Statement timeout: cancel statement, roll back transaction, verify catalog and journal state before any retry.
- Operation deadline: cancel/terminate through the trusted orchestrator, wait for transaction outcome, then reconcile catalog/journal before retry.
- Connection loss during COMMIT: outcome is unknown until target catalog and journal are independently inspected; do not blindly retry.
- Invalid configuration: fail before opening a mutating transaction.
- Any target-identity ambiguity: hard stop.

Automatic retries must be limited, jittered, observable, and only occur after proving the previous attempt did not commit. The first implementation may choose no automatic retries.

## 5. Duplicate-active-key precondition

The precondition is a read-only count of rows satisfying the exact proposed predicate: `enabled = true AND retired_at IS NULL`. The count must be checked once before the transaction for fast feedback and checked again after acquiring the table lock. The second check is authoritative.

If count exceeds one:
1. abort before CREATE INDEX;
2. make no updates/deletes and do not disable any key;
3. record only a bounded failure code and non-sensitive count/target identifier;
4. produce a sanitized diagnostic report with row identifiers only if those identifiers are approved for the controlled evidence store;
5. require owner-approved remediation plan and independent review;
6. rerun preflight after remediation, then repeat the locked check.

No automatic “keep newest”, “disable older”, or “retire all but one” rule is permitted. The owner must determine which key is valid using external authoritative evidence, then approve a row-by-row remediation plan with backup/recovery, executor, witness/approver, maintenance window, and post-change verification. Do not place secret values or fingerprints in GitHub evidence.

## 6. Evidence required to set numeric values

- PG16 and PG17 representative rehearsal results.
- Lock wait and index build timing distributions.
- Table cardinality and write-rate profile.
- Service SLO / acceptable maintenance window.
- Cancellation and rollback behavior under induced timeout.
- Evidence that timeout settings are applied at the intended scope and cannot be overridden by an untrusted caller.
- Owner approval and independent reviewer sign-off.

**Open:** all numeric values, upper/lower bounds, retry policy and production maintenance window. This document does not authorize a live rehearsal or production measurement.


## 7. Запись решения владельца OFQ-2 от 2026-12-20

Владелец утвердил промежуточный конфигурационный контракт:

- используются четыре независимых параметра: `runner_lock_timeout`, `postgres_lock_timeout`, `postgres_statement_timeout`, `operation_deadline`;
- универсальное значение по умолчанию отсутствует;
- численные defaults и допустимые нижние/верхние границы остаются OPEN до измерений на изолированных PostgreSQL 16 и 17 и отдельного решения владельца;
- все четыре значения обязательны для запуска соответствующего provisioning workflow; отсутствие или некорректность любого обязательного значения приводит к отказу до начала provisioning и до открытия изменяющей транзакции;
- неизвестный результат COMMIT запрещает автоматический повтор до завершения I-9 recovery/hold и независимой проверки состояния каталога и журнала;
- решение не разрешает staging/production измерения, SQL/DDL, применение корректирующей SQL-волны или эксплуатационные операции.

Механизм реализации каждого timeout, формат конфигурации, единицы измерения и численные пределы должны быть определены в реализации и проверены тестами до использования. Настоящая запись не утверждает численные значения или диапазоны.
