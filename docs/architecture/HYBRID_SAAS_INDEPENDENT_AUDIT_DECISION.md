# Hybrid SaaS architecture: independent audit is pluggable

**Decision status:** ACCEPTED BY PROJECT OWNER — 2026-12-21  
**Scope:** Var3-Qwen SaaS platform and PR #121 security remediation  
**Implementation posture:** provider-neutral; no external vendor selected; no production provider credentials or deployment authorized.

## 1. Decision

Var3-Qwen will be built as a hybrid SaaS platform. Core product capabilities and the authorization/policy control plane remain under Var3-Qwen operational control. Critical-operation audit is designed behind a provider-neutral interface so an independent external audit service can be connected later without changing business logic or PostgreSQL routines.

The absence of an external audit provider must not block launch of ordinary SaaS capabilities. It must, however, keep the specific critical administrative operations that require independent audit and approval disabled. There is no local-journal, SQLite, file, environment-variable, or operator-boolean fallback that can silently enable those operations.

No vendor is selected by this decision. Provider selection, procurement, credentials, data residency, retention terms, and deployment are separate future decisions.

## 2. Responsibility boundaries

| Capability | Initial owner | Boundary |
|---|---|---|
| SaaS tenants, users, roles, plans, billing and AI usage | Var3-Qwen | Normal product control plane |
| Authorization and policy evaluation | Var3-Qwen Authorization Service | Evaluates actor, action, target, environment and policy |
| Execution hold / kill switch | Var3-Qwen Execution Gate | Deny-by-default; independently protected from the DB runner; explicit operator-controlled hold |
| Critical-operation execution | PostgreSQL fixed SECURITY DEFINER routine | Only fixed allowlisted operation; no arbitrary SQL |
| Critical audit evidence | Pluggable external Audit Provider | Separate trust domain and independently retained append-only evidence |
| Local operational diagnostics | Var3-Qwen | Not represented as independent audit evidence |

The external audit provider is not the authorization authority. The internal authorization service does not get to rewrite or delete the external audit record. The database runner does not own either control plane.

## 3. Operation classes and launch behavior

### Class N — ordinary SaaS operations

Examples: tenant-scoped application requests, normal business records, user configuration, subscription and usage workflows within approved application permissions.

These may run without an external critical-operation audit provider, subject to the platform's ordinary security, tenant isolation, access-control, backup and monitoring controls. They continue to produce local operational/security logs.

### Class C — critical administrative operations

Examples: privileged schema changes, corrective DDL, security-key rotation/revocation, changes to tenant-isolation or authorization foundations, and other actions explicitly classified as critical by policy.

These require all of the following before execution is enabled:
1. authenticated actor and target identity;
2. an explicit authorization decision bound to the exact operation and target;
3. no active execution hold;
4. durable external audit INTENT acknowledgement before execution;
5. a short-lived, single-use execution permit bound to the intent, operation digest, target, environment and correlation ID;
6. execution through the reviewed fixed database routine only;
7. durable external terminal outcome acknowledgement after execution;
8. reconciliation and continued hold when commit outcome or audit acknowledgement is uncertain.

If the provider, authorization service, hold state, or required acknowledgement is unavailable, invalid, expired, replayed or inconsistent, the operation is DENIED/UNKNOWN and must not be retried blindly.

## 4. Provider-neutral contracts

Implement adapters against versioned internal contracts, not vendor-specific SDK calls in business logic.

### Audit Provider contract

Minimum operations:
- `appendIntent(event)` — durably append an INTENT and return an authenticated acknowledgement containing provider event ID, sequence/chain reference, event digest and timestamp.
- `appendOutcome(event)` — append APPLIED, REJECTED, FAILED or UNKNOWN against the same intent/correlation identity.
- `verifyAcknowledgement(ack)` — validate provider authentication, event identity, digest, sequence/chain continuity and target binding.
- `read/reconcile(intentId)` — retrieve authoritative state after lost acknowledgement or process restart.

Required properties: separate credentials and trust domain; append-only or WORM-equivalent retention; authenticated acknowledgements; idempotent event identity; integrity/chain verification; documented retention, backup, recovery and availability behavior. A successful HTTP response alone is not sufficient evidence.

### Authorization Service contract

Input includes actor identity, requested action, target identity, environment, operation digest, reason/ticket and correlation ID.

Output is ALLOW or DENY with a signed or otherwise authenticated decision ID, exact scope, expiry, nonce and policy revision. A decision cannot be reused for another operation, target or environment.

### Execution Gate contract

The gate checks a protected hold state and consumes the one-time authorization/audit permit. It supports:
- global and target-scoped HOLD;
- explicit release by an authorized operator;
- expiry and revocation;
- a durable transition history;
- fail-closed behavior on unavailable or inconsistent state.

The database runner must not be able to clear a hold, mint permits, alter policy, or impersonate the authorization/audit services. A later deployment may add an independently operated emergency hold authority, but that is not silently assumed by this decision.

## 5. Critical-operation protocol

1. Receive and normalize request; compute canonical operation digest.
2. Resolve and verify actor, target enrollment and environment.
3. Ask Authorization Service for a scoped one-time decision.
4. Ask Execution Gate whether the target/action is held.
5. Append external audit INTENT and verify the durable authenticated acknowledgement.
6. Issue/consume a short-lived permit bound to intent ID, actor, target, environment, digest, nonce and correlation ID.
7. Invoke only the fixed PostgreSQL SECURITY DEFINER routine. The routine validates the trusted caller context and the permit-verification boundary; it never accepts arbitrary SQL.
8. Reconcile actual database outcome on the same connection where possible.
9. Append the terminal outcome to the external provider and verify its acknowledgement.
10. If any step after INTENT has an uncertain outcome, retain HOLD and reconcile; never infer success/failure from a lost network response.

The exact cryptographic token format and placement of permit verification (service-side gateway versus database-verifiable signed token) require a separate threat-modelled implementation decision before operational enablement. Do not invent a trust shortcut in the current PR.

## 6. PostgreSQL and PR #121 invariants

- Preserve W-1: `aiws_migrator` remains NOLOGIN and memberless.
- `ofq1_runner` remains a separate LOGIN role with no direct target-table/journal privileges and no membership in `aiws_migrator`.
- The fixed SECURITY DEFINER routine remains owned by `aiws_migrator`, pins `search_path=pg_catalog`, and performs only the allowlisted operation.
- PUBLIC and `ofq1_runner` EXECUTE remain revoked until the external audit, authorization and hold boundary is implemented, exact-head tests pass, and independent review accepts the complete privilege and trust graph.
- Local logs and the PostgreSQL journal are useful operational records but are not independent audit.
- No production/staging DDL, credentials, target enrollment or Ubuntu deployment is authorized by this decision.

## 7. Rollout

**Phase 0 — now:** build and test provider-neutral contracts and internal deny-by-default gate. Normal SaaS operations may proceed independently. Critical operations remain disabled.

**Phase 1 — before enabling critical operations:** select and configure a real external audit provider; complete adapter, authentication, retention and recovery tests; complete authorization/hold integration; perform independent security review and operational rehearsal.

**Phase 2 — later:** add additional provider adapters or a separately operated emergency hold authority without changing business logic or the database operation contract.

## 8. Acceptance criteria

This decision is implemented only when:
- contracts and event schemas are versioned and documented;
- local/test adapters cannot be mistaken for production providers;
- all provider-unavailable, invalid-ACK, replay, expired-permit, active-hold, lost-ACK and uncertain-COMMIT cases fail closed;
- ordinary SaaS workflows are demonstrably independent of the critical-operation provider;
- critical operations cannot be reached through direct CLI, imported Python functions, direct runner SQL, or alternate code paths;
- external audit credentials and hold controls are outside the runner/database trust boundary;
- exact-head CI and independent review pass.

This document records the accepted architecture direction. It does not claim that the interfaces or integrations are already implemented or that Block A, F-02 or F-06 is accepted.


## 9. Постоянное ограничение текущей реализации

**Внешняя доверенная инфраструктура для критических операций не подключена.**

Это ограничение должно учитываться во всех последующих архитектурных и реализационных этапах. Провайдер независимого append-only/WORM аудита не выбран и не подключён; production execution-hold authority отсутствует; end-to-end authorization/hold/audit/permit verification не интегрирована в серверный путь исполнения.

Обычные SaaS-сценарии могут развиваться без этой инфраструктуры в рамках штатных мер безопасности. Критические административные операции должны оставаться отключёнными и fail-closed до подключения и независимой проверки всей доверенной цепочки. Локальные журналы, hash-chain, SQLite, тестовые адаптеры и успешный CI не являются заменой внешней доверенной инфраструктуры.


## 10. Owner-approved two-mode delivery policy — 2026-12-21

The project owner accepts the following delivery policy as an implementation of the hybrid architecture:

### Ordinary SaaS mode

Ordinary product development and operation may proceed under the platform's normal security, tenant-isolation and authorization controls without a configured external critical-operation audit provider. This includes tenant isolation, RBAC, API, subscription/billing flows, AI usage accounting, queues, ordinary administrative workflows, and extension foundations. These workflows must not acquire an accidental dependency on the critical-operation provider.

### Critical execution mode

Critical administrative execution remains `DENY-BY-DEFAULT / DISABLED` until all of the following are true:
- a separately controlled append-only/WORM audit provider is selected, configured and operationally tested;
- an independently controlled execution-hold authority exists, including authenticated hold release;
- authorization, hold, durable INTENT ACK, scoped one-time permit and terminal ACK are composed and verified server-side on the execution path;
- replay, expiry, provider outage, lost ACK and uncertain COMMIT recovery are adversarially tested;
- independent security review accepts the exact implementation and operational trust boundary.

No local journal, hash chain, SQLite database, CI fixture, synthetic ACK or test adapter may be represented as the external provider or production hold authority. Test adapters must be explicitly marked NON_PRODUCTION and must not enable operational execution.

This policy deliberately separates the pace of SaaS product delivery from the later infrastructure gate for critical administrative operations. It does not waive independent review, authorize runner EXECUTE, or permit staging/production corrective DDL.
