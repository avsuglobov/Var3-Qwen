# CORE Tenant isolation adversarial work — Coordination start gate

**Report ID:** CORE-TENANT-ISOLATION-ADVERSARIAL-START-20261230  
**Date:** 2026-12-30 (+07:00)  
**Role:** CORE / implementation follow-up  
**Status:** START GATE COMPLETE — READY TO BEGIN BOUNDED ADVERSARIAL ANALYSIS  
**Repository:** avsuglobov/Var3-Qwen

## 1. Verified start baseline

Live refs were queried immediately before this handoff was created:

| Ref | Exact HEAD | Disposition |
|---|---|---|
| `main` | `b93751331bd12a7b7e32db38946447afdaf5383e` | Product baseline; read-only |
| `Coordination` | `3b688c76dd6ad1354249b2991d8f520875729e0f` | Coordination-only; this handoff is the only intended write |
| `core/CORE-TENANT-ISOLATION-REGRESSION-20261230` | `904131436ac8e9f73f17337d7902c849b16cc8a1` | Explicitly assigned work branch; no changes made during gate |
| `UI-frontend` | absent from live branch inventory | No UI branch exists; no UI changes authorized |

Issue [#174](https://github.com/avsuglobov/Var3-Qwen/issues/174) is OPEN and remains the linked task record. No open PRs were found. No new branch or PR was created. No main write, merge, rebase, force-push, or history rewrite was performed.

The current direct owner instruction explicitly assigns continued work to the existing CORE branch and expands the follow-up scope to production-boundary root-cause fixes plus adversarial integration/acceptance coverage. This instruction is the active scope for this continuation; older branch-routing snapshots and the narrower original Issue #174 wording are historical. The branch target itself is not to be recreated or replaced.

## 2. Coordination gate — documents read

The live Coordination branch was opened and the following required documents were read from its current HEAD:

- `docs/coordination/AGENT_MANDATORY_GATE.md`
- `docs/coordination/MASTER_DEVELOPMENT_ROADMAP.md`
- `docs/coordination/PROJECT_NEXT_STEPS.md`
- `docs/coordination/BRANCH_SYNC_MATRIX.md`
- `docs/coordination/README.md`
- `docs/coordination/WORKSTREAMS.md`
- `docs/coordination/HANDOFF_REGISTER.md`
- `docs/coordination/DECISIONS.md`
- `docs/coordination/BLOCKERS.md`
- `docs/coordination/INTEGRATION_STATUS.md`
- `docs/coordination/INTEGRATION_CONTRACTS.md`
- `docs/coordination/BASELINE.md`
- `docs/coordination/MIGRATION_REGISTER.md`
- `docs/coordination/LIVE_BRANCH_REGISTRY.md`
- `docs/coordination/AGENT_START_PROMPT.md`
- `docs/coordination/HANDOFF_TEMPLATE.md`
- `docs/coordination/AI_TEAM_MODEL.md`
- `docs/coordination/GITHUB_GOVERNANCE_PLAN.md`
- `docs/coordination/OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md`

The root `AGENTS.md` was read from live `main`. The assigned Issue #174 and the latest relevant CORE Tenant/AUDIT-008/009, Real-HTTP, and PostgreSQL provisioning handoffs in the Coordination inbox were also reviewed.

## 3. Gate findings and governing decisions

1. **Tenant security remains a release blocker.** AUDIT-008/009 stay OPEN; customer-data admission remains NO-GO. A green workflow does not close either finding or authorize production/customer data.
2. **The latest independent review is PARTIAL.** Historical AST evidence on main records 220 unresolved call edges, including 60 non-test edges requiring semantic triage. The unresolved edges cannot be dismissed wholesale.
3. **Known adversarial follow-up areas** include File/SQLite tenant-runtime behavior and storage fallback, API-level cross-tenant search, public routes, outbound event consumers, CRM/STT, worker lifecycle/races/restart, and related AI knowledge isolation.
4. **Storage production readiness is separately gated.** S2-00 inventory/contract freeze precedes S2-01 durable async mutation contract; this does not block the explicitly assigned adversarial F-02 investigation, but does prohibit silently treating the storage topology as production-ready.
5. **No shared/staging/production DB actions, migrations, route admission, payments, provider activation, merge, deployment, or irreversible actions** are authorized by this task.
6. **Coordination ownership rule:** agents publish a unique inbox handoff; shared registers are updated by the coordinator. Therefore this step creates only a unique handoff file and does not edit shared Coordination registers.

## 4. Previous exact-HEAD workflow recheck

Both latest workflows were re-fetched from GitHub and their job-level results inspected. Both report the exact same tested SHA: `904131436ac8e9f73f17337d7902c849b16cc8a1`.

- [CI run #52750725117](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52750725117): completed SUCCESS; 16/16 jobs SUCCESS, including quality/unit/eval/production build, PostgreSQL 16/17 suites, and R4/R4b/R5 security E2E.
- [CORE hosted end-to-end run #52750725090](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52750725090): completed SUCCESS; 9/9 jobs SUCCESS, including Tenant acceptance PG16/PG17, Real-HTTP Tenant acceptance PG16/PG17, TXCORE PG16/PG17, AST/call graph, typecheck/lint/production build, and the required CORE gate.
- Real-HTTP job logs were retrieved and inspected. The PG16 and PG17 jobs checked out the exact SHA above, provisioned isolated PostgreSQL service containers, built and started the production Next.js server, and completed the HTTP harness. The CI and hosted workflow jobs were not treated as a single green badge; each job conclusion was checked.
- Artifacts on CORE hosted run #52750725090 are present and unexpired:
  - PG16 HTTP evidence: artifact ID `18240772283`, name `tenant-http-pg16-904131436ac8e9f73f17337d7902c849b16cc8a1`.
  - PG17 HTTP evidence: artifact ID `18241755002`, name `tenant-http-pg17-904131436ac8e9f73f17337d7902c849b16cc8a1`.
  - AST/call graph: artifact ID `18241211276`, name `core-ast-904131436ac8e9f17337d7902c849b16cc8a1`.
- CI run #52750725117 currently exposes no uploaded artifacts. This is recorded as such; no artifact is inferred.
- These results establish the baseline workflows only. They do not prove the new adversarial scenarios requested by the current task.

## 5. Scope for the next execution phase

Work only on `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`, starting from its then-current HEAD. No other branch or PR.

The next phase will inventory the production boundaries and add/fix real integration/acceptance coverage for:

1. PostgreSQL, File and SQLite storage isolation (blob, search rows/results, metadata, counts, namespace, fallback and fail-closed Tenant runtime).
2. Public API search isolation across all exposed search APIs, including filters, pagination, totals, metadata, direct IDs, errors and parallel calls.
3. Adversarial HTTP acceptance for `/pay/[id]`, `/book/[slug]`, `/rate/[token]`, `/widget/[token]`, including path/query/body/header spoofing, replay, revoked/suspended mappings, foreign/invalid tokens and side effects.
4. Outbound webhook/export delivery under concurrent Tenant events, mapping rotation/revocation, suspension, timeout, retry, replay and restart; implement safe idempotent retry only if a real gap is confirmed.
5. CRM/STT concurrent Tenant boundaries: credentials, quotas, usage ledger, traces, failures, fallback and restart.
6. Worker PG16/PG17 lifecycle states and races immediately before side effects, parallel ticks and restart.

Use production code and real HTTP/DB/driver implementations where required. Do not mock away the authorization boundary. Every confirmed defect receives a regression test before its root-cause fix. Re-run all affected suites and full CI on the exact final SHA. Preserve workflow artifacts/logs/traces and report scenario-level PASS/FAIL/BLOCKED/NOT RUN.

## 6. Explicitly retained restrictions and unresolved items

- AUDIT-008/009: OPEN; no closure requested or implied by this start gate.
- Customer-data admission: NO-GO.
- Independent second-person/security review: still required after implementation evidence.
- UI branch/UI-owned code: absent and out of scope; no UI changes.
- Shared DB, production/staging DDL, migrations, payment/provider activation, SaaS route admission, deployment, merge/rebase/cherry-pick, force-push and history rewrite: NOT AUTHORIZED.
- No local tests or code analysis were run as part of this Coordination-only start-gate step.

## 7. Start-gate disposition

**PASS — Coordination preflight and baseline recording complete.** This PASS applies only to the process gate and the recorded previous-run baseline. It is not a security acceptance result, not an AUDIT-008/009 closure, and not a customer-data admission decision.

**Next permitted action:** begin bounded adversarial analysis and implementation in the existing CORE task branch, respecting the restrictions above. Re-fetch the CORE branch HEAD immediately before the first code operation; if it differs from the baseline above, record the new SHA and re-evaluate the diff and workflow applicability before proceeding.


## Progress update — 2026-12-30 (implementation in progress)

**Active CORE branch HEAD:** `940ac965f4bca3e0acad0b8e2e7654b1aa2ccb0e`  
**Scope discipline:** still only `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`; no PR, no new branch, no merge, no main changes.

### Completed and verified before the current block
- Public HTTP acceptance for `/pay/[id]`, `/book/[slug]`, `/rate/[token]`, and `/widget/[token]): **98/98 checks passed on PostgreSQL 16 and 98/98 on PostgreSQL 17** at CORE SHA `acc43f653208258a7bd12bdd4894d9f19436d2cd`.
- On that same SHA, CI run [#52759288543](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52759288543) completed successfully; 1530 unit tests passed, 62 skipped, and R4/R4b/R5 security E2E, typecheck, lint, eval dry-run and production build passed.
- Those results are historical for `acc43f6...`, not proof for the current HEAD.

### Changes now present on the active CORE branch; exact-head verification pending
- Storage boundary tests now seed real File/SQLite snapshot and search-index data, then attempt reads, writes, metadata/search access and retained backend access from a foreign Tenant context; the async search assertion is awaited.
- Search HTTP acceptance covers A/B parallel queries, entity filters, limit handling, empty foreign results, no total/count side-channel and direct foreign lead IDs.
- Public-route acceptance additionally covers token owner binding, spoofed Tenant/Workspace values, payment claim replay, widget/rate CSAT writes, suspension and pending-review rejection.
- CRM now revalidates the Tenant lifecycle before every provider HTTP call and before persisting success/error metadata after provider activity. Live HTTP acceptance exercises separate A/B Bitrix-compatible receivers, CRM replay, provider failure/manual recovery, and a mapping-revocation race between contact and lead creation.
- STT now revalidates before provider access and before quota/trace writes. A PostgreSQL integration test uses a real local HTTP STT receiver with concurrent A/B credentials, separate quota/trace files, provider failure tracing and fail-closed behavior after mapping revocation.
- Webhook and export delivery now retry retryable HTTP/network failures once with stable `eventId`/`exportId`, `Idempotency-Key`, and signed identical payloads; lifecycle is revalidated before each attempt and before delivery-status writes. The HTTP harness includes separate A/B receivers, HMAC checks, deduplication and a revocation-between-retries case.
- The active branch includes new tests for those paths, but none are marked PASS until current exact-HEAD Actions finish.

### Current Actions for the active HEAD
- CORE hosted E2E: [run #52763898030](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52763898030) — pending/queued at handoff update.
- CI: [run #52763898029](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52763898029) — queued at handoff update.

### Explicit residuals / do-not-overclaim
- Webhook delivery has immediate idempotent retry and replay-key behavior, but **a durable sender-side webhook outbox with automatic replay after process restart is not implemented or proven yet**. This remains an open adversarial gap.
- The current export `exportId` is stable across retries of one invocation; durable pending-export persistence across a process crash is not yet proven.
- The current local HTTP matrix proves retry on 503; a real elapsed-timeout scenario has not yet been separately demonstrated.
- Worker lifecycle tests from the existing PostgreSQL suite remain part of the exact-head gate; no new PASS claim is made for the new block until PG16/PG17 jobs finish.
- AUDIT-008/009 remain OPEN; customer-data admission remains NO-GO. No staging/production DB, provider activation, payments, deployment, merge or irreversible action is authorized.

**Next execution:** finish exact-head CI and PG16/PG17 HTTP/STT/worker acceptance; fix every failing scenario on this branch; then decide whether a durable webhook/export outbox is required before declaring the adversarial block closed. Publish a separate completion handoff with exact SHA, job IDs, artifacts and remaining risks.
