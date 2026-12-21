# OFQ-1 A1 — provider-neutral internal gate, Phase 0 implementation

**Status:** Phase 0 implementation recorded; critical-operation enablement remains BLOCKED.  
**Decision:** HYBRID_SAAS_INDEPENDENT_AUDIT_DECISION.md is controlling.  
**Scope:** contract composition and fail-closed behavior only; no provider selection, credentials, deployment, or operational DDL.

## 1. What is complete in Phase 0

The accepted hybrid model separates ordinary SaaS activity from critical administrative operations. Ordinary tenant-scoped product workflows may continue under the platform's normal security controls. Critical operations remain denied unless every independent trust condition is satisfied.

The following provider-neutral components are present:

| A1 concern | Implementation | Boundary |
|---|---|---|
| Event envelope and immutable digest | ofq1_trust_contracts.py | Canonical bounded JSON, target/correlation/event binding and SHA-256 digest |
| Stable event identity | audit_event_idempotency_key() | Deterministic idempotency key for one immutable event |
| External audit acknowledgement | SequencedAuditAcknowledgement and verify_sequenced_audit_ack() | Signature, signer, target, payload, sequence and predecessor verification |
| Audit cursor/recovery | ofq1_audit_cursor.py, ofq1_audit_provider_recovery.py, FOUND-ACK recovery/cursor modules | Cursor continuity and uncertain append reconciliation contracts |
| One-time authorization | Ed25519ApprovalVerifier | Operation/target/digest/actor/attempt/policy binding and atomic nonce-consumption contract |
| Execution lifecycle | ofq1_execution_gate.py | Ordered state machine; UNKNOWN/HOLD on uncertain COMMIT; reconnect cannot inherit old session |
| Missing-service behavior | Deny* adapters in ofq1_trust_contracts.py | Missing target verifier, approval, audit, journal verifier or hold service fails closed |

These are code-level contracts and verification primitives. They do not constitute a selected external provider or a production service deployment.

## 2. Important correction: local hash chain is not independent audit

A local file, SQLite journal, PostgreSQL journal, or locally held hash chain is controlled by the same platform/host trust domain. A sufficiently privileged host administrator could alter both the records and local keys. Such records may support diagnostics and operational traceability, but must never be accepted as the independent external audit acknowledgement required for a critical operation.

Therefore this Phase 0 does not create a local fallback that can mint a critical-operation permit. No provider-unavailable path may downgrade to local audit.

## 3. Execution hold and permit boundary

The current ExecutionHoldService is a provider contract with a deny-by-default adapter; the lifecycle state machine retains HOLD after uncertain outcomes. The approval verifier supports signed, scoped, one-time approval and atomic nonce reservation contracts.

There is not yet a production hold service or a composed production permit issuer/consumer. A future hold implementation must be outside the database runner's privilege boundary, durable, target-scoped, fail-closed, and require an authenticated release process. The runner must not be able to clear a hold.

## 4. PostgreSQL boundary

The checked-in SECURITY DEFINER routine currently verifies the Model B identities, runner role attributes/memberships, object ownership, column-level ACL drift, and the fixed index/journal invariants. It does not yet verify a signed one-time permit, an external audit receipt, or a live hold state inside the server-side execution path.

For that reason:
- installer continues to revoke EXECUTE from PUBLIC and ofq1_runner;
- no operational EXECUTE grant is permitted;
- the CLI and imported host-proof path remain fail-closed;
- no staging/production target, credential, or DDL action is authorized.

Do not describe the current routine as having end-to-end authorization/audit/hold enforcement.

## 5. Phase 0 acceptance tests

The existing suites cover:
- absent audit provider => deny;
- absent hold service => deny;
- absent approval verifier => deny;
- malformed, unauthenticated, non-durable, replayed or mismatched ACK => deny;
- invalid signature, key purpose/identity mismatch, expired/revoked key and sequence/chain mismatch => deny;
- malformed or mismatched one-time approval and nonce reservation => deny;
- invalid lifecycle ordering, replayed event IDs, uncertain COMMIT and reconnect => HOLD/no blind retry.

Exact-head CI must pass and logs must be inspected. These tests establish contract behavior, not a live provider's durability or availability.

## 6. What remains for Phase 1

Critical-operation enablement still requires all of the following:
1. Select and deploy a real external append-only/WORM-equivalent audit provider in a separate trust domain.
2. Implement and independently review its authenticated append, idempotency, signed ACK, cursor and recovery adapter.
3. Deploy a protected hold service with target/global HOLD, authenticated release, durable history and recovery.
4. Finalize the permit threat model and the exact server-side verification boundary.
5. Compose authorization, hold, external INTENT ACK, one-time permit and terminal ACK into the actual PostgreSQL invocation path.
6. Add integrated lost-ACK, replay, expiry, hold, uncertain-COMMIT and recovery tests.
7. Obtain independent security review of the exact final HEAD.

**Conclusion:** A1 Phase 0 (provider-neutral contracts and deny-by-default gate) is implemented as a code/documentation baseline. A1 is not fully accepted for critical-operation execution. Phase 1 remains an explicit gate, consistent with the owner's accepted hybrid architecture. Ordinary SaaS operation does not depend on selecting the external provider; critical administrative operations remain disabled.


## 7. Automated Phase 0 workflow

The dedicated workflow .github/workflows/ofq1-phase0-gate-contracts.yml compiles and runs the trust-contract and execution-gate adversarial suites with a pinned cryptographic test dependency. It is triggered for the architecture/security branch paths and pull requests to main. Its exact-head result is required before treating the Phase 0 test baseline as verified.


## 8. Постоянное ограничение для будущих этапов

**Внешняя доверенная инфраструктура для критических операций не подключена.**

Phase 0 contracts и deny-by-default gate не означают, что внешний audit provider или production hold authority существуют. До реализации Phase 1 критические операции остаются отключёнными; EXECUTE не выдаётся. Это ограничение необходимо переносить в будущие ТЗ, implementation plans, audit checklists и acceptance criteria. Успешные тесты не снимают это ограничение.
