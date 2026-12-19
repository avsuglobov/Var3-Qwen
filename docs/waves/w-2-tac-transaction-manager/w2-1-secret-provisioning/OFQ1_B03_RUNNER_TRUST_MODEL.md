# OFQ-1 B-03 — Corrective runner trust model and target binding

**Status:** DESIGN PROPOSAL — independent security review required  
**Baseline:** B-01 topology and B-02 journal design merged to main  
**Scope:** documentation only. No runner, SQL/DDL, journal bootstrap, database access, infrastructure provisioning or operational execution.

## 1. Objective and security boundary

Define a fail-closed trust model for a future, narrowly scoped OFQ-1 corrective runner. Before any mutation, it must establish: (1) approved executable release and integrity; (2) fixed allowlisted operation; (3) target selected from protected owner-controlled registry; (4) live connection bound to that target; (5) expected authenticated PostgreSQL identity; (6) reviewed journal bootstrap, ownership and grants; (7) immutable operation checksum; and (8) valid approval/execution context.

Any missing, ambiguous, stale, conflicting or unverifiable fact is a hard stop. No best-effort mode, fallback target, automatic target discovery, operator override or bypass is permitted.

## 2. Threat model

### Assets
- Correct environment/database target, especially DB-PROD.
- TAC key state and single-active-key invariant.
- Corrective journal integrity and attribution.
- Database schema/index definitions.
- Credentials and secret-delivery channels.
- Approved artifact, checksum and release provenance.
- Owner authorization, dual-control evidence and audit trail.

### Threats and failure sources
Assume accidental or malicious wrong environment labels/DSNs/target IDs; modified environment variables/config/wrappers; DNS, proxy, pooler or service-discovery redirection; cross-environment credential reuse; old/unsigned/modified runner artifacts; missing, shadowed, altered or over-permissioned journal; runtime principal invoking runner or modifying journal; role switch between validation and execution; crash/lost connection/ambiguous COMMIT; and secret leakage through logs/telemetry.

The design also covers configuration drift and partial rollout.

### Residual trust assumptions
This proposal does not claim protection against a fully compromised PostgreSQL superuser, cloud/control-plane root, owner signing keys or host kernel. These remain explicit platform-level residual risks requiring separate controls, monitoring, recovery and incident response.

## 3. Trusted invocation and release integrity

The runner is invoked only by an owner-controlled execution mechanism. It is not a general-purpose SQL tool.

Required:
- Immutable, versioned executable package.
- Release signature from owner-controlled signing identity; verifier trust root cannot be caller-supplied.
- Release manifest binds runner version, operation ID/version, canonical artifact digest, supported PostgreSQL major versions, build provenance and configuration schema.
- Operation SQL and behavior-affecting manifest are packaged in the reviewed release. No external SQL path, stdin SQL, dynamic discovery, plugin, arbitrary hook or shell expansion.
- Verify signature, package digest and operation digest before opening a mutating DB session.
- Deny rollback to an older release unless separately approved and explicitly allowlisted.
- Record immutable release identity and authenticated workload identity in owner-controlled audit system.

SHA-256 is proposed for artifact digest, subject to independent review of canonicalization and signature policy. Canonicalization must define exact file set, path ordering, encoding, line endings and manifest serialization. Caller-supplied checksum is never authoritative.

No production signing private key, credential, token or fingerprint is stored in GitHub or CI.

## 4. Owner-controlled target registry (R-04)

### 4.1 Registry contents

A protected target registry maintained inside the trusted deployment boundary contains, for each target:
- immutable logical target ID: DB-DEV, DB-TEST, DB-STAGE or DB-PROD;
- owner-controlled endpoint/service reference, never caller-provided DSN;
- expected database name;
- expected PostgreSQL cluster/resource identity from infrastructure control plane;
- expected TLS server identity and trust policy;
- approved database login principal and permitted effective role;
- credential reference resolved by trusted secret delivery;
- allowed operation IDs/versions and runner release policy;
- target-specific authorization policy and environment classification;
- registry version, integrity signature and accountable owner role.

This registry is not a user-editable .env file, repository variable, free-form command argument or arbitrary application setting.

### 4.2 Caller input restrictions

Caller may request only a logical target ID from the finite registry and a fixed operation ID/version. Caller cannot supply or override hostname, IP, port, DSN, database name, TLS mode, credentials, secret reference, DB role, cluster identity, environment label, journal schema/table, SQL path/text, index definition, checksum, release signature or timeout values outside the approved policy profile.

Runner resolves target details from protected registry. Unknown IDs, aliases, duplicate entries, expired registry versions or invalid signatures fail closed. No default DB fallback.

A label is not target evidence. Parsing key_id, schema name, current_database(), pool label, DSN string or environment variable is insufficient on its own.

## 5. Binding live connection to intended target

Target validation combines independent trusted deployment evidence and authenticated DB evidence.

### A. Trusted route/configuration evidence
- Resolve endpoint only through protected target registry.
- Bind credentials to target and workload identity; credentials are not shared across DB-DEV/TEST/STAGE/PROD.
- Enforce TLS chain validation and expected server identity (hostname/SAN or equivalent provider-supported pinned identity).
- Constrain DNS, service discovery, proxy and pooler configuration to owner-controlled infrastructure.
- If proxy/pooler terminates TLS, its identity and backend-target binding become part of the trust chain and require independent evidence. Prefer end-to-end authenticated TLS to PostgreSQL where supported.
- Prevent redirect/failover to an unregistered target. A failover endpoint is acceptable only if control plane attests it belongs to the same registered DB target/cluster.

### B. Database-observed evidence
- Verify current_database() against expected database name.
- Verify server version against approved support policy.
- Verify session_user and current_user against target-specific principal/role policy. These values identify the authenticated login/effective role, not the PostgreSQL cluster; they are not cluster-identity evidence.
- The execution connection must structurally prohibit role switching: use a dedicated login with no membership in roles that can be assumed, do not issue SET ROLE/RESET ROLE, prohibit caller-controlled session initialization/options, and use a connection configuration that cannot be altered by the caller. If the selected platform cannot enforce this structurally, implementation is blocked until a reviewed transition-attestation mechanism exists.
- current_database(), session_user and current_user are necessary session checks but do not identify a PostgreSQL cluster or prove which backend resource accepted the connection.
- A cluster system identifier may be used only through a specifically selected, supported and independently reviewed read-only interface, with its exact privilege boundary and binding to the same live backend session documented. Do not assume a generic SQL function or caller-provided value is authoritative.
- Otherwise require a signed provider/control-plane attestation whose subject is the actual backend/cluster serving this authenticated session, not merely a DNS name, endpoint label or intended resource. The attestation contract must define issuer/trust root, signature verification, resource identifier, session/connection binding, freshness/expiry, nonce or anti-replay protection, failover semantics and revocation behavior.
- Verify expected schema/table and journal object identities, owners, constraints, grants and definitions before mutation.

### C. Cross-check
- Compare trusted registry identity, authenticated TLS/server identity, infrastructure resource identity and DB-observed session identity as one target-binding decision. Each signal must be cryptographically or administratively anchored to an identified trust root; a list of matching labels is not sufficient.
- The selected platform must provide a documented attestation chain from the protected registry to the actual backend serving the live session. Define how a managed proxy/pooler proves backend identity, how connection pooling preserves per-session binding, and how failover changes are attested. If the platform cannot bind the evidence to the actual backend, R-04 remains open and mutation is prohibited.
- Attestations must be fresh for the operation and revalidated after every reconnect/failover. Reject stale, replayed, unsigned, expired or unverifiable attestations.
- All required signals must agree. Missing or contradictory signals produce UNKNOWN/STOP.
- Derive target_identity internally from verified registry and observed evidence; never accept it from caller or write it to journal before validation.
- Binding is immutable for operation lifetime. Any reconnect, failover, endpoint or session identity change requires full revalidation.

### Target separation
B-01 requires four separate logical DB targets. Dev/Test may share a non-production cluster only with separate DBs, credentials and data/lifecycle boundaries. Staging is separate from Dev/Test. Production is a dedicated target and trust boundary; separate cluster preferred. Production credentials and signing/execution capabilities are unavailable to dev, CI, test and staging workloads.

### Proxy, pool and retry rules
- Pools are target-scoped and cannot multiplex across logical targets.
- Revalidate identity on the actual session used; do not assume pool reset restores trust.
- Retry resolves the same target from protected registry and repeats complete verification.
- Unexpected backend, TLS, database, cluster or role change aborts. If commit state is uncertain, result is UNKNOWN.
- DNS pinning alone is insufficient; authenticated server identity and control-plane resource binding are also required.

## 6. Operation allowlist and artifact binding

Runner contains a finite allowlist mapping immutable operation ID/version to exact artifact digest, expected target object set, supported PG versions, execution principal policy, approved lock/timeout profile and pre/postcondition contract.

Caller cannot add/replace entries. Unknown operation, digest mismatch, unexpected file, missing artifact, unexpected SQL or object outside fixed set is a hard stop. SQL is not assembled from caller strings; identifiers are fixed reviewed constants or safely quoted from compiled allowlist; values are parameterized. No generic SQL execution interface exists.

## 7. Database identities, journal and least privilege

### Identity capture
Before transaction and immediately before journal insert, capture session_user and current_user from PostgreSQL and compare against registry policy. Unexpected change is a hard stop. Caller-supplied identity is rejected. External orchestrator identity, if recorded, is a separate authenticated attestation and never replaces DB identity.

### Execution principal
The execution principal is target-specific and not a runtime application identity. It has no superuser, replication, role-creation or database-creation privileges; no credentials for other environments; and only the object ownership/DDL capability strictly required for the one approved index operation plus narrowly scoped journal read/insert permissions. It has no journal UPDATE/DELETE/TRUNCATE or schema alteration rights.

PostgreSQL index creation generally requires table ownership authority; a generic GRANT of CREATE on the schema is not sufficient to authorize CREATE INDEX on an existing table. Before implementation, select and document one exact owner-controlled arrangement that does not require the runner to switch roles: either (A) a dedicated per-target login principal that itself owns only the target table and is used only by the trusted one-purpose execution mechanism, with no membership in any other role; or (B) a separately reviewed, narrowly scoped SECURITY DEFINER routine owned by a dedicated non-login table-owner role, with a fixed safe search_path, strict argument validation, no dynamic caller SQL, and EXECUTE granted only to the trusted runner principal. Option A must document and constrain the full authority inherent in table ownership; option B must prove the routine cannot be repurposed for arbitrary DDL. Do not combine this with SET ROLE/RESET ROLE or role membership enabling role assumption. No superuser, broad runtime ownership, shared cross-environment owner credential or caller-controlled role switch is permitted. Prove the arrangement with positive and negative privilege tests; otherwise stop and redesign.

Runtime application principals cannot execute corrective operations, write journal or create/drop indexes.

### Journal verification
Before operation verify exact qualified object identity (no search_path ambiguity), expected owner/relation kind, unique constraint on target_identity/operation_id/operation_version, expected columns/types/check constraints/indexes, no unexpected triggers/rules, and grants against reviewed bootstrap manifest.

Missing, shadowed, altered, incorrectly owned or over-permissioned journal is a hard stop. Runner cannot bootstrap, repair or silently adopt it. All object references are schema-qualified; search_path is fixed safely or avoided, and caller-controlled search_path is never trusted.

## 8. Authorization and dual control

Technical authentication is not owner approval.

Before production execution require:
- immutable change/request ID;
- explicit approval bound to exact target ID, operation ID/version, artifact digest and planned window;
- two distinct authenticated approvers for critical production operations, consistent with OD-03;
- separate authenticated executor identity;
- policy evaluation by trusted execution platform, not caller-supplied boolean/text;
- approval expiry and one-time/replay-resistant execution binding;
- append-only audit record of approval, execution and result.

OD-03 small-team exception must be policy-controlled and independently auditable. This proposal does not invent or grant an exception; eligible operations, compensating controls, expiry and retrospective review remain owner/security decisions. No lower-risk dev/test approval profile can bypass target binding, artifact integrity, least privilege or journal invariants.

## 9. Durable audit-channel and approval sequencing

B-02 assigns failed-attempt lifecycle and execution events to an owner-controlled append-only external audit channel. The following policy is mandatory:

1. Before opening a mutating database transaction, the runner must durably append and receive authenticated acknowledgement for an `EXECUTION_INTENT` event containing the immutable request ID, target ID, operation/version, artifact digest, approval references, runner release identity and correlation ID. Approval evidence must already be durably present and validated. No acknowledgement means no mutation session is opened.
2. If the audit channel is unavailable before intent acknowledgement, the runner fails closed. No local-only spool, offline mode, operator override or deferred unacknowledged execution is permitted.
3. The append-only channel must durably acknowledge an `EXECUTION_STARTED` event before the table lock/DDL phase. If it becomes unavailable before mutation, stop without mutation.
4. If the channel becomes unavailable after mutation begins, the runner must not start another operation or retry. It completes only the already-started transaction according to the database transaction outcome; it must not claim success until journal/catalog reconciliation is complete. The final state is `AUDIT_PENDING/UNKNOWN`, and the target is placed under an owner-controlled execution hold until the event channel is restored and the outcome is reconciled.
5. After confirmed COMMIT, append `EXECUTION_SUCCEEDED` with the journal key, checksum and post-check result. If the client disconnects after COMMIT, a trusted reconciler reconnects to the same verified target, reads journal/catalog state, then appends either `EXECUTION_SUCCEEDED_RECONCILED` or a bounded `UNKNOWN/STOP` event. It never blindly retries DDL.
6. If COMMIT is confirmed rolled back, append `EXECUTION_FAILED_ROLLED_BACK`. If the result cannot be established, append `EXECUTION_OUTCOME_UNKNOWN` when service returns; retain the execution hold until resolved.
7. Events are append-only, idempotently correlated by request/correlation ID and monotonically sequenced by the audit service. Duplicate delivery must be safely deduplicated by event ID without overwriting prior events. Audit records contain no secrets, raw DSNs or private network details.

This policy intentionally prefers availability loss over an unrecorded privileged operation. A local spool is not accepted in this design because it would create a second trust and tamper-resistance boundary that is not currently specified.

## 10. Advisory-lock decision (R-03)

**Proposed decision: remove PostgreSQL advisory locking from the OFQ-1 corrective runner contract.**

The correctness boundary is the transaction-scoped table lock on app.actor_context_keys followed by duplicate-active-key recheck while that lock is held. Advisory locks are cooperative; ordinary application writers may not participate. A second lock protocol adds namespace/key derivation, collision, acquisition-order and timeout complexity without replacing the table lock. This is one fixed operation against one target table, with journal uniqueness as an additional guard.

Required sequence:
1. begin transaction;
2. apply configured PostgreSQL lock_timeout;
3. acquire SHARE ROW EXCLUSIVE on fully qualified target table;
4. re-run duplicate-active-key precondition under lock;
5. proceed only if all preconditions hold.

No PostgreSQL advisory lock is acquired. Lock order is transaction start → table lock → duplicate recheck → catalog checks/DDL → journal insert → commit. Table lock and DB unique index provide correctness controls; journal uniqueness prevents duplicate success records.

This removal remains a proposal pending independent review and PG16/17 concurrency tests. It does not alter W-1 advisory-lock behavior.

## 11. Required negative/adversarial tests

Before implementation acceptance, demonstrate fail-closed behavior for:
1. unknown target ID, alias, duplicate registry entry or expired registry version;
2. caller attempts to override DSN, host, port, database name, TLS mode or credential reference;
3. false environment/target identity or misleading key_id environment component;
4. TLS chain, SAN/server identity or trust root mismatch;
5. DNS/service-discovery redirection to unregistered host;
6. proxy/pooler backend points elsewhere or cannot provide trusted backend binding;
7. database name matches but cluster/resource identity differs;
8. cluster identity matches but database name or TLS identity differs;
9. unavailable/conflicting target evidence;
10. reconnect/failover changes target identity mid-operation;
11. credentials from one environment presented to another target;
12. CI/development workload attempts staging/production credential or registry access;
13. unsigned, altered, expired or rolled-back runner release;
14. operation artifact/manifest checksum mismatch, unknown operation/version or unexpected file;
15. arbitrary SQL path/text, dynamic migration discovery, caller-controlled journal name or search_path injection;
16. unsupported PostgreSQL major version;
17. unexpected session_user/current_user, role switch or identity change before journal insert;
17a. attempted SET ROLE, RESET ROLE, role switch followed by restoration, caller-controlled startup options or role membership enabling role assumption; all must be rejected or proven impossible;
17b. audit channel unavailable before intent, before mutation, during mutation and after COMMIT; no unacknowledged mutation, no blind retry, and correct AUDIT_PENDING/UNKNOWN recovery;
17c. missing, stale, replayed, unsigned or wrong-backend target attestation; provider proxy/pooler failover without a fresh attestation;
17d. execution identity attempts CREATE INDEX without approved ownership arrangement; runtime identity attempts SET ROLE/assume owner role; all denied;
18. journal missing, shadowed, wrong owner, wrong constraints, extra triggers or excessive grants;
19. execution principal attempts journal UPDATE/DELETE/TRUNCATE, role creation, superuser action or DDL outside target object;
20. runtime principal attempts runner invocation, index DDL or journal write;
21. absent/expired/replayed approval, same-person dual approval, approval for another digest/target or approval after artifact change;
22. table-lock timeout, concurrent writer, duplicate precondition failure and rollback;
23. reconnect after uncertain COMMIT resolves to different target or cannot establish outcome;
24. logs/errors/telemetry contain DSN, credential, TAC secret, fingerprint or sensitive host details.

Run applicable tests against disposable PostgreSQL 16/17 and simulated routing/control-plane harness only after implementation is separately authorized. These are future acceptance requirements, not tests run by this documentation change.

## 12. Operational state machine and stop behavior

Future runner state sequence (the sequence is normative; branch outcomes below are part of the state machine):

UNINITIALIZED
→ RELEASE_VERIFIED
→ APPROVAL_VERIFIED
→ TARGET_ROUTE_RESOLVED
→ SESSION_AUTHENTICATED
→ TARGET_BOUND
→ JOURNAL_VERIFIED
→ PRECONDITIONS_VERIFIED
→ EXECUTION_INTENT_ACKED
→ MUTATION_TRANSACTION_OPENED
→ EXECUTION_STARTED_ACKED
→ LOCKED
→ MUTATION
→ COMMIT_CONFIRMED
→ POSTCHECK_CONFIRMED
→ EXECUTION_SUCCEEDED_ACKED.

The ordering is deliberate:
- TARGET_ROUTE_RESOLVED is only preliminary endpoint selection from the protected registry; it is not proof of target identity.
- SESSION_AUTHENTICATED establishes the actual PostgreSQL connection and database-observed login/effective-role checks.
- TARGET_BOUND is permitted only after a fresh trusted provider/control-plane attestation has been cryptographically verified as bound to that exact authenticated backend session, and all TLS, registry and database-observed signals agree. A target cannot be declared bound before the session exists.
- EXECUTION_INTENT_ACKED is a durable external-audit acknowledgement obtained before opening the mutating database transaction.
- EXECUTION_STARTED_ACKED is a durable external-audit acknowledgement obtained after the transaction is opened but before acquiring the table lock or issuing DDL. If this acknowledgement is unavailable, rollback/close without mutation.
- No table lock or mutation may begin before both audit acknowledgements.

Required terminal and recovery branches:
- Any failed validation before MUTATION terminates with STOP and no DDL. If audit intent was recorded, append a correlated failure/aborted event when the channel is available.
- If the audit channel becomes unavailable after MUTATION begins, enter AUDIT_PENDING/UNKNOWN and place the target under an owner-controlled execution hold. Do not start another operation, open a retry transaction or blindly repeat DDL. The already-started transaction may only be driven to a definitive commit/rollback outcome; no success is claimed until journal/catalog reconciliation completes.
- A confirmed rollback transitions to ROLLBACK_CONFIRMED → EXECUTION_FAILED_ROLLED_BACK_ACKED when the audit channel is available.
- A confirmed commit transitions to COMMIT_CONFIRMED → POSTCHECK_CONFIRMED. If the success event cannot be durably acknowledged, enter AUDIT_PENDING/UNKNOWN and retain the execution hold.
- Lost connection or ambiguous COMMIT transitions to UNKNOWN → RECONCILIATION_REQUIRED. A trusted reconciler must establish a fresh authenticated session, rebind it to the same verified target, and read the pre-bootstrapped journal plus PostgreSQL catalog state. It then records EXECUTION_SUCCEEDED_RECONCILED_ACKED only when the journal/checksum and catalog/post-check evidence prove success; otherwise it records a bounded EXECUTION_OUTCOME_UNKNOWN/STOP. No blind DDL retry is permitted.
- Release of an execution hold requires durable audit acknowledgement of the reconciled terminal outcome and an owner-controlled release decision. Audit-channel restoration alone does not release the hold.

Every reconnect/failover repeats SESSION_AUTHENTICATED and TARGET_BOUND. Any target mismatch, missing attestation, journal drift or uncertain transaction outcome remains STOP/UNKNOWN.

No force, skip-validation, target override, dry-run-to-mutate switch or emergency bypass exists in runner interface. Emergency recovery is a separately approved owner-controlled procedure.

## 13. Open dependencies and residual risks

This proposal advances B-03 and R-03/R-04 but does not close them until independent review accepts:
- actual trust anchor and provider/control-plane identity source;
- TLS and proxy/pooler backend identity guarantees for selected future platform;
- protected target registry format, signing, distribution, rotation and rollback controls;
- secret delivery and credential-to-target binding;
- exact role ownership/grants required for index creation and journal access, including the selected owner-controlled DDL execution arrangement;
- external audit-channel availability, durable acknowledgement, event ordering, reconciliation and execution-hold semantics;
- prohibition of SET ROLE/RESET ROLE and proof that role switching cannot be enabled through role membership or session configuration;
- target attestation issuer, freshness, anti-replay and binding to the actual backend session, including proxy/pooler/failover semantics;
- workload/operator attestation and dual-control implementation;
- artifact canonicalization/signing/release verification;
- advisory-lock removal and PG16/17 concurrency test design;
- residual risks for control-plane, signing-key and host compromise.

The platform is not provisioned. No provider, DNS, proxy, KMS, secret manager, TLS topology, registry implementation or cluster identity has been selected. This document defines requirements, not evidence for a nonexistent deployment.

## 14. Explicit non-authorization

This document does not authorize implementation of runner, bootstrap, SQL/DDL, journal schema or CI workflows; changes to W-1 migrate.py, TC-0101…TC-0108, migration.schema_migrations or accepted W-2.1.1a adapter/tests; database/infra access; index creation; TAC row changes; migrations; provisioning; or staging/production deployment.

B-03 remains a design proposal pending independent security review. The audit-channel policy, role-switch prohibition, backend-bound target attestation and owner-controlled DDL arrangement are design requirements only; none has been implemented or operationally evidenced. B-08 implementation authorization has not been granted.
