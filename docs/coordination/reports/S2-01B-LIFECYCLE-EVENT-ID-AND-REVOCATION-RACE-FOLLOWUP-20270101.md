# CORE lifecycle event identity and in-flight revocation follow-up — 2027-01-01

## Status

**IN PROGRESS — implementation and regression tests committed; exact-SHA Actions are queued.**

Working branch: `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`  
Current HEAD: `b05122e46c0010d0a7b29f08436378ccc90144da`

## Implemented

### Durable event identity and consumer deduplication

- `e5463ca6d3071011d34d4f41c71b2453c621b560` — transactional lifecycle inbox consumer.
- `8806f248c81279d888e5ed4d3240026968f066ed` / `a08cdd5e9f3cbf25f8ba3cf4460f80b42e70a846` — PostgreSQL inbox schema and schema version 10.
- `701226838318ed0bc529ca5821c0044525bed294` / `1ba79d82f9993dc7d5ddfba97e914f928cc03eca` — replay, rollback, payload-conflict and concurrent-delivery tests.
- `0fa9bf00f1987d28a0bd8b2529069649dbee7234` — added `consumeTenantLifecycleAuditEvent`. It loads a committed `saas_control_plane_audit` row by its primary key and uses that exact ID as the consumer event ID. The audit row, inbox receipt and consumer database effect share one transaction. This closes the missing producer-to-consumer identity link for lifecycle mutations already written through the control-plane audit helper.
- `731ece1be75693e64b38326fb20bc0ba102043cf` — strict canonical JSON hashing rejects cycles, undefined values, non-finite numbers and non-plain objects rather than silently hashing ambiguous payloads.
- `4c37ca3818dc7fc5ac35ed5aad88f94cfda5652f` / `69edc649c525ba524fb6b5a4510ccc6777c9c283` — integration coverage for audit-ID replay and invalid payload encodings.

### In-flight operation versus revoke

- `f03897345cf797ed23b0068eb2912b674de07162` — transaction-scoped Tenant/Workspace side-effect fence.
- `441aa14b775d45a4195041fa56796f0cd348fb1c` — durable Outbox dispatch uses the shared fence.
- `ce7458caad4ed3d0bd682903d3cc171f1517dcfd` / `24606e67caa5df649a1593ade45665bedc727379` — lock-contention and in-flight operation test coverage.
- `e5b405fd66978195876d0e77e2f180eb3118b036` — made fence lock acquisition explicitly Tenant-first, then Workspace mapping, matching lifecycle writer order. The fence now also requires mapping generation to match the locked Tenant generation; this avoids depending on a join plan's row-lock order and rejects stale approved mappings.
- `b05122e46c0010d0a7b29f08436378ccc90144da` — integration test drives the actual `changeTenantStatus(..., status: "suspended")` writer while a protected operation is held open. It asserts revoke cannot settle before the operation releases the fence, then verifies a subsequent operation is denied.

## Current exact-SHA Actions

HEAD: `b05122e46c0010d0a7b29f08436378ccc90144da`

- [CI #53099363126](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53099363126) — 16 jobs, all QUEUED at last inspection.
- [CORE hosted E2E #53099363093](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53099363093) — workflow PENDING; job list not yet available.
- Earlier superseded runs were cancelled/requeued as later commits were pushed. They are not acceptance evidence for the current HEAD.

No PASS is claimed until both workflows finish successfully on this exact SHA.

## Remaining limitations

1. The audit-backed adapter covers lifecycle writers that call the control-plane `audit()` helper. External/manual writers and any lifecycle event sources outside that transaction domain still need inventory and migration.
2. The generic inbox is not proof that every independent downstream consumer has been migrated. Each real consumer must use the audit-backed adapter and keep its database effect or Outbox enqueue in the same transaction.
3. The fence protects operations only when their protected database writes are performed through its callback. Outbox dispatch is migrated; remaining request/service side-effect call sites still require inventory and per-operation race tests.
4. The Outbox network request is performed while the bounded delivery fence is held (10-second request timeout). This intentionally makes revoke wait for a delivery already admitted, but does not establish a universal zero-window guarantee for arbitrary external systems.
5. Physical W-3/TC topology, synchronous deny-fence propagation, deployed worker inventory and manual writers remain unverified.

## Risk / admission

R1–R4 and AUDIT-008/009 remain open. Customer-data admission remains **NO-GO**. No production DDL/deployment, customer data, payment operation, secrets change, merge, PR or main-branch change was performed.
