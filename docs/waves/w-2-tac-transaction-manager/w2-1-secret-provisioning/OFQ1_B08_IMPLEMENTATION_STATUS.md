# OFQ-1 B-08 implementation status — increment 1

**Owner authorization:** Explicitly granted in ChatGPT conversation on 2026-12-18 for B-08 implementation in a separate branch, with no merge and no staging/production operations.  
**Branch:** `implementation/ofq1-b08-core`  
**Base:** `a5d76c4e78b829cea2566eae3828acf0085c1305`  
**Current scope:** Read-only PostgreSQL preflight, pure lifecycle/trust/reconciliation components, and disposable PG16/PG17 tests.

## 1. Implemented in this increment

- `infra/txcore/ofq1_preflight.py` — read-only inspector for an already-open, fresh PostgreSQL connection.
- `infra/txcore/ofq1_preflight_tests.py` — integration tests that refuse to reset a non-local/non-postgres target and use synthetic data only.
- An additive `ofq1-preflight` job in `.github/workflows/w2-1-1a-provision-matrix.yml` — isolated PostgreSQL 16/17 service matrix; existing W-2.1.1a jobs remain unchanged.

The inspector:
- requires an idle connection and starts a READ ONLY transaction;
- records PostgreSQL-observed database/session/backend/version facts;
- checks for the TAC table, duplicate active keys and the expected index catalog state;
- checks basic corrective-journal relation shape and flags user triggers, rewrite rules, RLS and partitioning;
- never reads the TAC `secret` column or prints connection details;
- always reports target identity as unverified and explicitly states that approval, external audit and execution hold are not connected.

This is a preflight foundation, not a corrective-wave executor. Its status `READ_ONLY_PREFLIGHT_ONLY` is not a readiness or acceptance verdict.

## 2. Deliberately not implemented

No mutating runner, journal bootstrap, SQL DDL, target-attestation verifier, approval provider, external audit channel, execution-hold service, or secret-delivery integration is included yet.

These are not safe to invent from the current repository because the required contracts are still open:
- R-04 trusted target identity and binding to the actual PostgreSQL backend;
- B-03 privilege/ownership model is now owner-selected as Model B (SECURITY DEFINER); its concrete SQL/function hardening and independent review remain open;
- B-02 final physical journal schema, owner, grants and bootstrap;
- B-04 signed/approved timeout configuration and measured bounds;
- R-03 advisory-lock decision (retain with a fully specified contract or remove);
- external audit event identity, durable acknowledgement and idempotency;
- external hold authority and dual-control release;
- one-time approval authority and separation-of-duties contract;
- HA primary/fencing/timeline proof for any NOT_APPLIED conclusion.

The implementation must use deny-by-default adapters until each trust service has a selected and reviewed implementation. A local test verifier must never be selectable by a production entrypoint.

## 3. Safety boundary

- No DSN/target label is accepted by the inspector as proof of identity.
- No connection is opened by the inspector.
- No SQL/DDL or journal write is executed.
- No TAC row is read beyond aggregate count; secret values are never selected.
- No automatic duplicate remediation, index adoption, journal repair or retry.
- A valid index with no matching journal record remains a manual STOP/reconciliation case.
- No changes to W-1 `migrate.py`, TC-0101…TC-0108, `migration.schema_migrations`, or W-2.1.1a adapter/tests.
- No database outside the disposable CI service is used.

## 4. Verification status

The workflow is intended to run the integration suite against disposable PostgreSQL 16 and 17 services. Until GitHub Actions reports completed green runs on the exact branch HEAD, tests are **NOT RUN / NOT VERIFIED**. No local execution is claimed.

## 5. Next implementation increments

1. Complete preflight catalog checks and adversarial tests.
2. Resolve and document privilege/ownership model and physical journal bootstrap contract.
3. Implement a transaction engine behind mandatory target-verification, approval, audit and hold interfaces; default adapters must refuse execution.
4. Add PG16/PG17 tests for atomic DDL+journal behavior, concurrency, rollback, invalid index, duplicate rows and uncertain COMMIT handling.
5. Implement a production-capable target verifier/audit/hold adapter only after the actual platform and trust contracts are selected and independently reviewed.

Passing CI on this increment does not close B-03/B-04/B-06/B-07, does not authorize staging/production, and does not authorize PR merge.

## 6. Increment 2 — pure execution lifecycle gate

Added:
- `infra/txcore/ofq1_execution_gate.py` — pure, side-effect-free state machine enforcing the documented lifecycle order.
- `infra/txcore/ofq1_execution_gate_tests.py` — adversarial tests for out-of-order transitions, exact backend-session binding, role-switch rejection, durable INTENT/STARTED ordering, uncertain COMMIT, reconnect, and hold retention.
- The OFQ-1 CI job now compiles the lifecycle gate and runs its pure tests before the disposable PostgreSQL preflight tests.

The gate deliberately does not implement a cryptographic verifier or claim that an attestation is authentic. It only compares an already-verified attestation binding to the observed backend facts supplied by its caller. The trust adapter that establishes that authenticity remains unimplemented and mandatory.

Important safety behavior:
- No transition reaches mutation unless release, one-time approval, backend authentication, target binding, journal verification, preconditions, durable INTENT acknowledgement, transaction open, and durable STARTED acknowledgement have occurred in order.
- An uncertain COMMIT moves the attempt to `UNKNOWN` and activates a hold.
- A reconnect cannot inherit the prior backend binding or authorize a retry.
- A terminal audit acknowledgement does not itself release the hold. Hold release remains an external owner-controlled action and is not implemented here.
- The gate is not wired to a database executor. No DDL or journal writes are performed.

## 7. Remaining implementation blockers

The transaction executor remains intentionally absent pending the unresolved contracts recorded in B-03/B-02:
- independently verified signed target attestation and actual backend binding;
- selected journal schema/bootstrap/owner/grants contract;
- concrete Model B SECURITY DEFINER function design, owner role, grants, fixed safe search_path, argument validation, and proof that the runner cannot perform arbitrary DDL;
- durable external audit API with idempotent event IDs and authenticated acknowledgements;
- approval authority, replay prevention and separation of duties;
- authoritative HA primary/fencing/timeline contract for reconciliation;
- hold authority and independent release process;
- measured timeout limits and owner-approved defaults.

The new gate is a testable lifecycle guard, not a production-ready transaction manager. CI results must be checked on the exact final commit before this increment is accepted.

## 8. Increment 3 — trust-service contracts and deny-by-default adapters

Added:
- `infra/txcore/ofq1_trust_contracts.py`
- `infra/txcore/ofq1_trust_contracts_tests.py`

The module defines typed contracts for:
- signed target-attestation verification against observed backend-session facts;
- one-time approval consumption bound to operation/version/target/checksum;
- durable authenticated external audit acknowledgements;
- external execution-hold acquisition/retention;
- exact corrective-journal physical-contract verification.

Every concrete adapter currently available is deliberately deny-by-default and raises `TrustUnavailable`. No local stub, DSN label, environment variable or synthetic CI implementation can satisfy a production trust gate. Audit acknowledgement validation requires the expected event type, non-empty event ID, durable persistence and authenticated acknowledgement.

The CI workflow compiles these modules and runs their negative tests alongside the lifecycle-gate tests.

No concrete cryptographic verifier, approval backend, external audit transport, hold provider or journal bootstrap has been selected or implemented. The interfaces are not evidence that these services exist. The transaction executor remains blocked from safe implementation until the physical journal and privilege/ownership contract are finalized. No SQL DDL, database connection, staging or production operation was added.

## 9. Increment 4 — uncertain-COMMIT reconciliation classifier

Added:
- `infra/txcore/ofq1_reconciliation.py`
- `infra/txcore/ofq1_reconciliation_tests.py`

This is a pure classifier over evidence supplied by future trusted read-only adapters. It does not connect to a database, query the journal/catalog, verify signatures, establish primary/fencing status, or authorize retries.

It returns `SUCCESS_CONFIRMED` only when all of the following are positively evidenced: verified target attestation, exact backend binding, authoritative-primary confirmation, fencing confirmation, complete journal read, exactly one journal row matching target/operation/version/checksum with SUCCEEDED outcome and non-switched role identity, and catalog state matching the expected valid unique btree partial index.

Any absent, contradictory, incomplete or ambiguous evidence returns `UNKNOWN`. `retry_permitted` is always false and the execution hold remains required even for classified success; release remains an external owner-controlled action after terminal audit and reconciliation policy.

Adversarial tests cover missing journal, index-only state, journal/catalog disagreement, checksum/target mismatch, duplicate rows, missing primary/fencing proof, missing attestation/backend binding, incomplete journal read and role mismatch. These tests are added to the existing CI workflow.

Important limitation: primary/fencing evidence is only represented as required inputs; no provider contract or implementation has been selected. Therefore this classifier is not a recovery mechanism and does not resolve the open B-03/PR #79 findings. No DDL executor, retry path, SQL mutation, database connection, staging or production operation was added.

## 10. Increment 5 — malformed evidence hardening

A review of the pure evidence classifiers found that malformed runtime values could raise incidental Python exceptions instead of returning a controlled fail-closed result. Hardened:
- reconciliation evidence container/type validation;
- catalog evidence type validation and normalization of non-string expressions;
- journal session identity type/emptiness checks;
- external audit acknowledgement event ID and event type validation.

Added adversarial tests for malformed journal containers, malformed catalog objects, invalid session identity values and malformed audit acknowledgement fields. These cases must produce `UNKNOWN` or `TrustUnavailable`, not an uncaught attribute/type error.

This is input-validation hardening only. It does not authenticate evidence or provide target, primary, fencing, approval, audit, hold or journal services. No database or SQL execution was added.


## 11. Owner decision — B-03 privilege model

**Decision:** Model B — narrowly scoped SECURITY DEFINER routine — selected by the repository owner on 2026-12-19.

Required implementation constraints before any mutating executor is authorized:
- a dedicated NOLOGIN role owns the corrective-journal table and any narrowly scoped mutation routine;
- the routine has a fixed, safe search_path and schema-qualified object references;
- the routine accepts only validated operation identifiers/version/checksum and narrowly required inputs; it must not accept caller-supplied SQL, identifiers, predicates, or executable fragments;
- PUBLIC receives no execution privilege; only the trusted runner principal receives EXECUTE;
- the runner principal has no direct table ownership or broad DDL privileges and cannot assume the owner role;
- function owner, routine definition, grants, dependencies, and effective privileges are verified against catalog state before execution;
- negative tests prove direct DDL/DML is denied to the runner, unauthorized callers cannot execute the routine, malformed arguments fail closed, and no role-switch or search_path manipulation bypass exists;
- independent security review is required before enabling a mutation-capable entrypoint.

This decision does NOT select a production platform/provider, finalize the physical journal bootstrap, authorize SQL/DDL implementation or execution, authorize PR merge, or authorize staging/production operations.


## 12. Increment 6 — Model B contract and gate input hardening

Added `OFQ1_B08_MODEL_B_ROUTINE_CONTRACT.md` as a design-only contract for the owner-selected SECURITY DEFINER model. It defines role separation, fixed safe `search_path`, no caller-controlled SQL/identifiers, atomic DDL plus one SUCCEEDED journal row, and mandatory privilege/catalog negative tests.

The contract records an important PostgreSQL ownership constraint: creating an index requires ownership authority over the target table. The eventual SECURITY DEFINER owner therefore needs a reviewed ownership arrangement for `app.actor_context_keys`; a normal grant is not enough. Current catalog evidence does not establish that an ownership transfer or assignment is safe, so this remains an explicit blocker. No role, grant, ownership transfer, SQL or DDL was created.

Hardened the pure lifecycle gate:
- backend PID must be a positive integer; booleans and coercible strings are rejected;
- acknowledgement/evidence tokens with surrounding whitespace are rejected to avoid ambiguous token representations;
- added negative tests for malformed backend PID values and padded audit event IDs.

### Verification evidence

GitHub Actions on prior exact HEAD `5a055744bd815c62683320addc6f1c666a271599` completed successfully for all 38 registered check-runs, including OFQ-1 read-only preflight on PostgreSQL 16 and 17 and the repository's migration/security/CI checks.

The changes in Increment 6 were committed after that successful run. Therefore those new changes are **awaiting CI verification on the new exact HEAD**; the prior green run is not evidence that the latest changes passed. No local test execution is claimed.


## 13. Increment 7 — strict runtime-shape validation for trust evidence

Hardened the pure reconciliation classifier against malformed values that Python would otherwise treat as truthy:
- all five trust flags must be actual booleans, not strings/integers;
- operation identity fields must be non-empty strings;
- journal identity/outcome fields must be non-empty strings before matching;
- catalog state flags must be actual booleans and exactly true;
- malformed values remain UNKNOWN; retry remains permanently false and the execution hold remains required.

Hardened external audit acknowledgement validation:
- event IDs with surrounding whitespace are rejected;
- `durable` and `authenticated` must be actual booleans and exactly true (integers such as `1` are rejected).

Added negative tests for truthy string trust flags, malformed catalog booleans, non-string operation identity, whitespace event IDs and non-boolean acknowledgement flags.

### Verification boundary

The prior exact HEAD `e46fbf91ea90b3f38c54ab1d8a2adebb12a15e0d` had 38/38 GitHub check-runs completed successfully. Increment 7 was committed afterward; its test results must be taken only from CI runs attached to the new exact HEAD. No local test execution is claimed. No SQL, DDL, database, role, grant, journal bootstrap, staging or production operation was performed.


## 14. Increment 8 — strict shape validation for trust-boundary inputs

Added pure validation helpers in `infra/txcore/ofq1_trust_contracts.py` for backend-session facts, target-attestation envelopes, one-time approval envelopes and corrective-journal evidence.

The validators reject:
- unexpected runtime object types, missing/empty/padded tokens and control characters;
- backend PID values that are booleans, strings, zero or negative;
- a backend session where `current_user` differs from `session_user`;
- timestamps without an explicit UTC offset or with malformed ISO-8601 syntax;
- absent/non-bytes signature material;
- non-canonical approval checksums (must be `sha256:` plus 64 lowercase hexadecimal characters);
- incomplete or malformed journal fingerprints.

Added adversarial unit tests for these cases. These helpers validate input shape only. They do **not** verify signatures, key trust, nonce uniqueness/replay, timestamp freshness/expiry, approval authority, target identity, journal authenticity or any external trust service. Those remain mandatory responsibilities of concrete deny-by-default adapters and independent review. The validators do not authorize execution and are not wired to a mutating entrypoint.

No SQL/DDL, role, grant, ownership, journal bootstrap, database, staging, production or merge operation was performed. W-1 and W-2.1.1a remain unchanged. CI must be checked against the exact resulting branch HEAD; no local test execution is claimed.


## 15. Increment 9 — canonical cryptographic signing envelopes

Added deterministic, versioned, domain-separated serialization helpers for:
- observed PostgreSQL backend-session binding digests;
- target-attestation signature payloads;
- corrective-operation approval signature payloads.

All signed timestamps are normalized to UTC with fixed microsecond precision. Payload serialization uses UTF-8 JSON with sorted keys, compact separators and NaN rejection. The signature bytes themselves are excluded from the signed payload. Target identity, backend binding, operation/version, target, checksum, nonce, key ID and expiry are included in the appropriate envelope.

Added tests for deterministic output, timezone-equivalent timestamps, signature-independent payload bytes, and binding changes when security-relevant fields change.

**Security boundary:** this increment defines exactly which bytes a future verifier must authenticate. It does not implement or claim Ed25519 (or any other) signature verification, trust-root/key rotation, attestation freshness policy, durable nonce replay prevention, approval consumption, approver authorization, or trusted target identity. The existing verifier interfaces remain deny-by-default. No mutation entrypoint consumes these payloads.

No SQL/DDL, role/grant/ownership change, journal bootstrap, database operation, staging/production action, or PR merge was performed. CI on the exact new HEAD is the source of test status; no local test execution is claimed.


## 16. Increment 10 — Ed25519 target-attestation verification

Implemented a concrete target-attestation verifier using the maintained Python `cryptography` Ed25519 primitive. The verifier:
- resolves a key only by exact key ID from an injected trusted-key registry;
- requires the key purpose to be `target-attestation`, validates the 32-byte public key, principal identity, validity interval and explicit revocation state;
- verifies the signature over the canonical, domain-separated payload;
- checks issued-at, expiry, maximum age, maximum lifetime and bounded clock skew;
- recomputes and compares the attestation's backend-session binding digest;
- reserves the nonce only after all claim and signature checks, through an injected atomic durable nonce-store contract; any reservation failure/replay fails closed.

Added ephemeral Ed25519-key tests for valid signature, replay rejection, tampered claims, backend-session substitution, revoked/wrong-purpose/unknown keys and expiry. The test nonce store is explicitly test-only and in-memory; it is not a production replay-prevention implementation.

Pinned `cryptography==45.0.7` in the OFQ-1 workflow dependency installation so CI tests exercise the real cryptographic primitive rather than a mock. No private key or trust root is committed. Trusted-key registry and durable nonce-store production adapters remain unimplemented and must be selected and independently reviewed before any execution path can consume this verifier.

No approval-signature verifier, SQL/DDL executor, journal bootstrap, database mutation, role/grant/ownership change, staging/production action, or PR merge was performed. The target verifier is not wired into an execution entrypoint. CI on the resulting HEAD is required before claiming test success.


## 17. Increment 11 — Ed25519 operation-approval verification

Added an Ed25519 approval verifier bound to the exact operation ID, operation version, target identity and canonical SHA-256 checksum. It also enforces:
- a trusted key with the dedicated `corrective-approval` purpose;
- exact signer/principal identity match with the declared approver;
- key validity and revocation checks shared with target-attestation verification;
- a bounded approval expiry window;
- signature verification over the canonical approval envelope, including the key ID;
- atomic one-time nonce reservation through the external nonce-store contract.

Tests cover successful one-time consumption, replay, operation/target/version/checksum substitution, wrong signer and invalid signature. The in-memory nonce implementation remains test-only.

This completes concrete Ed25519 verification for the two signed evidence types at the library boundary, but does not complete the trust system: production key-registry and durable nonce-store adapters, external audit, target attestation issuance/binding by the selected platform, approval policy/dual-control enforcement, and independent security review remain open. No execution entrypoint calls these verifiers.

No SQL/DDL, DB mutation, role/grant/ownership change, journal bootstrap, staging/production action, or PR merge was performed.


## 18. Increment 12 — explicit durable nonce reservation receipt contract

Hardened the boundary between the Ed25519 verifiers and their injected replay-prevention service.

Added NonceReservationReceipt and require_nonce_reservation():
- a nonce adapter must return a typed receipt, not an arbitrary string;
- the receipt must bind the exact namespace, SHA-256 digest of the nonce, and canonical expiry;
- durable and atomic must be actual booleans and exactly true;
- missing, malformed, substituted, padded or ambiguous receipts fail closed;
- target-attestation and approval verifiers return a reservation ID only after validating the receipt.

Expanded the AtomicNonceStore contract: uniqueness is over (namespace, SHA-256(nonce)); reservation must be linearizable across workers, survive process restart and supported failover, and must not be released/reused before expiry plus a configured retention margin. Ambiguous outcomes fail closed.

Tests use only a test-only in-memory store and now cover valid receipt binding, non-boolean durability claims, non-atomic claims, namespace/nonce/expiry substitution and malformed IDs.

**Important limitation:** durable=True and atomic=True are assertions made by an adapter, not cryptographic proof. No production nonce adapter, persistence schema, distributed locking mechanism, key registry backend, external audit channel, execution hold or target-identity provider was implemented. The in-memory test store is not production-safe. A concrete adapter requires a selected platform, documented consistency/failover semantics, concurrency and crash tests, and independent security review.

No database connection or mutation, SQL/DDL, journal bootstrap, role/grant/ownership change, staging/production operation, PR merge, or W-1/W-2.1.1a modification was performed. CI on the exact new HEAD is required before accepting this increment.


## 19. Increment 13 — trusted key registry provenance contract

Hardened trusted-key lookup so a verifier no longer accepts a key record solely because its key ID, purpose, validity interval and public-key bytes look correct.

TrustedEd25519Key now carries a registry revision plus explicit authenticated and fresh assertions. The shared key-validation path requires a non-empty revision and exact boolean true for both assertions, in addition to the existing exact key-ID/purpose match, revocation check, key length and validity interval. Target-attestation and approval verification share this same validation path.

Expanded adversarial tests to reject unauthenticated records, stale records, missing registry revision, invalid flag types, revoked keys, wrong purposes and unknown IDs. Test fixtures use explicitly marked test-only registry provenance.

**Trust boundary:** authenticated/fresh are assertions made by the registry adapter; they do not cryptographically prove the adapter's correctness. A production registry must provide authenticated exact-ID lookups, authoritative revocation state, no silent fallback, a documented freshness/cache policy, revision semantics and availability/failover behavior. Its concrete implementation requires platform selection and independent review. No production key registry or trust root was provisioned.

No database, SQL/DDL, journal, role/grant/ownership, staging/production, merge or W-1/W-2.1.1a operation was performed. CI on the exact new HEAD is required before accepting increments 12–13.


## Increment 14 — exact external-audit acknowledgement binding and idempotency

Hardened the external audit contract so a durable/authenticated acknowledgement cannot be accepted merely because its event type and booleans look correct.

The append request now carries a caller-supplied stable `idempotency_key`. The acknowledgement must echo and match the exact:
- idempotency key;
- event type;
- correlation ID;
- target identity;
- immutable payload digest.

The acknowledgement also requires a non-empty event ID and strict boolean `durable is True` and `authenticated is True`. Malformed or substituted request fields fail closed. The protocol now requires an append-only provider to return the same persisted event for an identical idempotent retry and reject reuse of the key with different immutable fields.

Added adversarial tests for mismatched event type, idempotency key, correlation, target and payload digest; malformed/padded values; and non-boolean durability/authentication claims.

**Security boundary:** these are typed contract and validation improvements only. The boolean flags and echoed fields remain adapter assertions, not cryptographic proof. No external audit provider, durable event store, signature verification for acknowledgements, sequence/retention proof, or tamper-evident audit implementation exists. No execution entrypoint consumes this contract. The deny-by-default audit adapter remains in place. No database, SQL/DDL, role/grant, staging/production or merge operation was performed.


## Increment 15 — canonical external-audit payload digest validation

Tightened the audit acknowledgement boundary: both the digest supplied by the caller and the digest echoed by the audit provider must now be exactly sha256: followed by 64 lowercase hexadecimal characters. Short, long, uppercase, malformed and padded values fail closed before an acknowledgement can be accepted.

Added adversarial tests for malformed expected digests and malformed provider acknowledgements. This closes a representation/validation gap in increment 14; it does not prove that the provider actually hashed the immutable event payload or that the event store is authentic, durable, append-only, tamper-evident, correctly sequenced or retained. Those remain adapter/provider trust obligations and require independent security review.

No provider, database adapter, execution entrypoint, SQL/DDL, journal, role/grant/ownership, staging/production or merge operation was added. CI on the exact new HEAD is required before accepting this increment.


## Increment 16 — canonical external-audit event identity

Added deterministic helpers for the external audit boundary:

- `audit_event_payload_digest()` hashes a canonical, domain-separated envelope containing event type, correlation ID, target identity and the complete immutable payload. JSON key ordering is normalized; unsupported values and non-finite numbers fail closed.
- `audit_event_idempotency_key()` derives a stable versioned key from operation ID/version, event type, target identity and the canonical payload digest. Different event stages or immutable payloads therefore produce different keys, while retries of the same logical event reproduce the same key.
- Added tests for canonical ordering, metadata/payload substitution, malformed payloads, deterministic retries and event-specific key separation.

This closes a caller-side canonicalization gap in the audit contract; it does not prove that an external provider persisted the same payload, enforced uniqueness, authenticated acknowledgements, or maintained durable/tamper-evident storage. Provider implementation and independent review remain mandatory. These helpers are not connected to an execution entrypoint.

No database connection or mutation, SQL/DDL, journal bootstrap, role/grant/ownership change, staging/production action, merge or W-1/W-2.1.1a modification was performed. CI must be checked against the exact resulting HEAD; no local test execution is claimed.


## Increment 17 — bounded and unambiguous external-audit payloads

Hardened caller-side canonical audit payload validation before hashing:
- only plain JSON data types are accepted; custom mapping/list subclasses, tuples and other coercible Python objects are rejected;
- object keys must be strings, preventing JSON key coercion and ambiguous representations;
- nesting depth, total item count, individual string/key lengths and final encoded payload size are bounded;
- non-finite floating-point values remain rejected.

Added adversarial tests for non-string keys, custom mapping subclasses, tuples, excessive nesting, item count, string length and encoded size. Canonical ordering and stable digest behavior remain unchanged for valid JSON payloads.

This is input-shape and resource-boundary hardening only. It does not authenticate payload origin, provide immutable storage, prove provider-side digest recomputation, or implement an external audit provider. No execution entrypoint, database, SQL/DDL, role/grant/ownership, staging/production or merge operation was added. CI must be checked against the exact resulting branch HEAD; no local test execution is claimed.


## 0.1 Repository integration and authorization provenance (2026-12-20)

The owner authorization recorded above was narrow: it permitted implementation of B-08 in a separate branch and explicitly did not authorize merge or staging/production operations. That original authorization is preserved as written and is not retrospectively broadened by this section.

Repository history subsequently records PRs #80–#102 as merged into `main`. GitHub PR metadata records the repository owner account `avsuglobov` as the merger for the checked PRs in this series. PR #80 itself states that no merge was requested or authorized by that PR. The merge is therefore recorded here as a completed repository action, not as evidence that a separate prior merge authorization was documented. No separate pre-merge authorization record was identified in the repository materials reviewed for this reconciliation; an out-of-band approval cannot be ruled out.

The merged increments add read-only preflight, pure lifecycle/trust/reconciliation logic, verification helpers, tests and design contracts. They do not constitute a mutating OFQ-1 executor or operational deployment. Their presence in `main` does not close B-06/B-07, satisfy G1/G2/G4, or authorize SQL/DDL, journal bootstrap, database mutation, staging or production operations.

**Current disposition:** limited B-08 increments are implemented and merged; provenance of a separate prior merge approval is not established by the reviewed repository records; further implementation and all operational actions remain subject to separate explicit authorization and open gates.
