# SECURITY durable event delivery — six-stage execution assessment

Date: 2027-01-01  
Work branch: `security/ASYNC-TENANT-ISOLATION-20270101`  
Current exact HEAD inspected: `de19c07cb9958882cb30db6503e4764655703e42`  
Status: **BLOCKED — stage 1 PASS; stages 2–6 require missing runtime/architecture prerequisites**  
PR: [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180), OPEN / UNMERGED.

## Stage 1 — PR #180 exact-SHA acceptance

**PASS.** Six exact-SHA workflows completed successfully and all 20 exact-SHA check-runs were completed with conclusion `success`:
- CI [#53136630735](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630735)
- W-3.1 PostgreSQL [#53136630691](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630691)
- UI W-4 [#53136630757](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630757)
- Full UI audit [#53136630693](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630693)
- W-4 TC/TX PG16/PG17 [#53136630682](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630682)
- Security drift-check [#53136630771](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630771)

Separate acceptance report: [SECURITY-PR180-EXACT-SHA-ACCEPTANCE-20270101.md](SECURITY-PR180-EXACT-SHA-ACCEPTANCE-20270101.md).

## Stage 2 — connect first producer to a real API route

**BLOCKED — no safe route wiring committed.**

Evidence:
- Existing generic route `web/app/api/collections/[collection]/route.ts` calls `repoOf(collection).create(...)`, then invokes legacy `emitEvent` for leads. It is not a TX-2 transaction boundary.
- The implemented `createContactWithOutbox()` is a separate contacts command (`crm.contacts.create` / `contact.created`), not a route adapter for the existing lead API.
- `web/lib/server/tx/pool.ts` explicitly fails closed unless `AIWS_TXCORE_RUNTIME_ENABLED=true` and a dedicated `AIWS_TXCORE_DATABASE_URL` using a least-privilege `aiws_app` LOGIN is provisioned. The repository code does not provision this runtime or turn it on.
- `web/lib/server/tx/context.ts` requires a successful durable W-3.1 Tenant + Workspace authorization result and rejects non-UUID legacy identities. It must not infer Tenant/Workspace identity from request JSON.
- A blind dual-write (legacy Store + TX-2) would permit divergence and duplicate/lost domain writes; it is not an acceptable migration.

Smallest next action: choose a route whose business entity already has a canonical TC command/schema mapping, provision the dedicated runtime using the approved isolated deployment procedure, then adapt that route through `executeServerCommand` with request idempotency and tests for commit/replay/conflict/rollback. Do not silently substitute the contact command for a lead command.

## Stage 3 — concrete delivery adapters and managed worker lifecycle

**BLOCKED — worker core exists, deployable service identity/adapters do not.**

Evidence:
- `web/lib/server/workers/outbox-worker.ts` provides claim, pre-dispatch authorization, ACK/fail, retry and graceful loop primitives.
- Worker requires a verified Tenant-scope TAC and a registered service actor. OX migration establishes the registry and authorization policy but does not provision a live actor or signing/runtime credentials.
- No SMTP/webhook/workflow adapter is wired to the worker callback; no dedicated worker process/entrypoint or deployment scheduler is present in the inspected application instrumentation. Starting a per-web-process worker without a safe identity and lifecycle would be unsafe.
- Legacy `emitEvent` continues fire-and-forget delivery and is not made durable merely by the existence of the worker.

Smallest next action: add an isolated worker entrypoint and deployment contract after service-actor provisioning and receiver idempotency are specified; implement adapters one by one with durable destination identity, timeout, redaction and idempotency tests. Do not send external notifications from CI or this execution.

## Stage 4 — migrate legacy producers

**BLOCKED — producer inventory has no common transaction-aware bridge yet.**

Evidence:
- `web/lib/server/events/bus.ts::emitEvent` writes bell notification via the legacy Store, calls SMTP with `void notifyEvent(...)`, webhook with `void deliverWebhooks(...)`, and workflow rules fire-and-forget.
- Code search found lead producers in the generic collections route, mail ingest, integrations, widget, booking, Telegram, Avito and VK handlers. These are different domain write paths; changing the event bus alone cannot make their preceding domain writes atomic with outbox insertion.
- Several producers are batch/import/channel paths, not all have the same durable Tenant/Workspace context. Bulk migration without a per-domain command contract risks weakening existing isolation and idempotency.

Smallest next action: inventory each producer with its domain write, durable IDs, context source and transaction boundary; migrate one bounded vertical slice at a time into canonical TX-2 commands and remove its legacy dispatch only after exact-SHA PG16/PG17 replay tests pass.

## Stage 5 — database-backed due-checker deduplication

**BLOCKED — no approved durable task identity/context mapping or due-notification command.**

Evidence:
- `web/lib/server/events/due-checker.ts` reads/writes `taskDueNotified` in the events secrets block and invokes legacy `emitEvent`.
- Current tests assert this secrets-file behavior in `web/tests/events.test.ts`; replacing it requires an intentional schema/contract migration and corresponding test changes.
- The checker reads the legacy tasks Store across workspaces via `runTickAcrossWorkspaces`. It does not currently establish a W-3.1 verified Tenant/Workspace context for each task or write a due-notification receipt atomically with a transactional event.
- A global taskId-only marker or an unscoped SQL upsert would create cross-Tenant collision/leakage risk.

Smallest next action: define a Tenant-scoped durable dedup key (Tenant + Workspace + task ID + reminder window/type), add a forward-only migration and a TX-2 due-notification command, then make the checker enumerate authorized Tenant contexts and test concurrent ticks, 20-hour repeat, TTL cleanup and rollback.

## Stage 6 — resilience acceptance

**BLOCKED — existing worker PG tests are not equivalent to full production-path acceptance.**

Existing integration suite `web/tests/txcore-outbox-worker.integration.test.ts` covers the OX extension, service actor RLS, concurrent claims, leases/fencing, retries/dead-letter, revocation and receiver-side dedup simulation. CI now runs the extension acceptance in PG16/PG17. But there is no real API producer route wired to the command, no deployed adapter/worker process, and no migrated legacy due-checker path. Therefore the end-to-end failure modes across those boundaries cannot yet be honestly marked accepted.

Smallest next action after stages 2–5: add PG16/PG17 tests for concurrent producer requests, worker restart, crash after external side effect before ACK, stale worker/lease expiry, receiver dedup, Tenant revocation, due-checker concurrent ticks and full route-to-receiver redelivery. Keep all external effects stubbed in CI.

## Findings and safety disposition

| ID | Severity | Finding |
|---|---|---|
| EVT-DELIVERY-01 | HIGH | Legacy `emitEvent` external deliveries are not durable/transactional with domain writes; loss and duplicate side effects remain possible. |
| EVT-DUE-02 | HIGH | Due-checker dedup is secrets-file read/modify/write, not an atomic cluster-wide database fence. |
| EVT-TX-ROUTE-03 | HIGH | Existing generic collection routes are still legacy Store writes; no end-to-end route is yet proven to atomically commit domain + audit + outbox + receipt. |
| EVT-WORKER-04 | HIGH | Worker core exists, but live service actor provisioning, concrete adapters and managed process lifecycle are not evidenced. |

No code was changed on the SECURITY branch during this assessment because the prerequisites above cannot be satisfied safely by guessing configuration, identity mapping, schema or route semantics. No tests were launched in this assessment; the PASS evidence above is from existing exact-SHA Actions only. No production/staging database, customer data, secrets, payment or external delivery was touched. No merge or deployment was performed.

## Required continuation

1. Obtain/verify the dedicated TXCORE runtime and approved service-actor provisioning path in an isolated environment.
2. Select a canonical domain command and wire its real route without dual-write.
3. Add a dedicated worker entrypoint and stubbed concrete adapters with receiver dedup.
4. Migrate legacy producers individually, retaining unconverted legacy behavior until each slice is accepted.
5. Add Tenant-scoped due-checker receipt schema/command.
6. Run full route→outbox→worker→receiver PG16/PG17 crash/replay acceptance and publish final PASS report.

Delivery remains **at-least-once**, not exactly-once. PR #180 remains open and unmerged.
