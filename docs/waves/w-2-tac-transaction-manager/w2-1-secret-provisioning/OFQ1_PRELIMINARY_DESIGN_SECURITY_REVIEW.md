# OFQ-1 Preliminary Design Security Review

**Prepared:** 2026-12-18  
**Reviewer status:** Preliminary internal/AI-assisted document review; NOT independent.  
**Scope:** Exact documentation in PR #76, #77, #78 and B-02 context.  
**Verdict:** INSUFFICIENT EVIDENCE FOR SECURITY ACCEPTANCE.  
**Authorization:** Documentation review only. No code, SQL/DDL, DB, infrastructure or CI configuration changed.

## 1. Exact baseline inspected

| Item | HEAD commit | Relevant blob |
|---|---|---|
| PR #76 | `784c7d1dd06beda0f3763d5d9c00052f01d16d6f` | B-03 `7a2d53c7a43d919619f00ae0e25c6ec100f86b14`; tracker `6bcb7ec366be655a8229bf2d49689fb72ae9a063` |
| PR #77 | `5dd2e85d209a19a407898f9d05a47ffd1d605937` | SQL spec `2fcbf90fe4db144deede2d02824d53c0924c0085` |
| PR #78 | `4220a91b875a3ddd4524a7c20d00d07167d7408d` | Review package `5c351a75545faf5eead8c3f3fad8bbb9f8a34953` |
| B-02 context on main | Base `a5d76c4e78b829cea2566eae3828acf0085c1305` | `96001ea77ef7bd08e76152538027555d3308d700` |

All three PRs were OPEN and unmerged when checked. Six GitHub Actions workflows completed successfully on each pinned HEAD. This is CI evidence only, not a security verdict.

## 2. Executive summary

The documents show meaningful design maturity: fail-closed target binding is required; W-1 is explicitly kept separate; the corrective journal is pre-bootstrapped; DDL and success journal are intended to be atomic; no blind retry is allowed after uncertain COMMIT; and implementation/staging/production are separate gates.

However, several important controls remain paper-only because no provider, proxy/pooler, cloud control plane, KMS/secret manager, target registry, external audit channel, hold service or database infrastructure has been selected. More importantly, source-level cross-document gaps remain. The most material are:

1. F-11 still contains conditional wording that weakens B-02's mandatory DDL+journal atomicity contract.
2. B-03 does not fully specify authoritative-primary/fencing requirements for COMMIT uncertainty and HA failover.
3. External audit idempotency/tamper-evidence semantics are not concrete enough to prevent conflicting duplicate event identities.
4. Execution hold's authoritative storage, read-failure behavior and independent release protocol are not fully defined.
5. Model A's table-owner principal inherently has broader authority than one index operation; the document acknowledges this but does not demonstrate a safe bound.
6. Journal drift verification and TOCTOU protection need stronger normative detail.
7. Timeout requirements are split across documents; the SQL spec does not yet normatively require statement_timeout and an overall server-enforced deadline.

These are design gaps or evidence gaps, not claims of exploited implementation vulnerabilities. There is no runner or corrective SQL implementation to exploit in this review scope.

## 3. Findings

### PR-77 / F-11

**PRE-01 — High — Atomicity contract is weakened by conditional recovery wording**

- **Evidence:** DOC-VERIFIED. PR #77 SQL spec, Section 3, step 8 (line 63 in the pinned source).
- **Observation:** The spec says DDL and journal insertion are to be performed in the same transaction “if the selected mechanism supports atomic” and permits a separately defined recovery protocol if it does not.
- **Conflict:** B-02 Section 6 requires the index DDL and exactly one SUCCEEDED journal row to commit or roll back together and explicitly prohibits a second transaction for the success row. B-02 is normative context for the corrective journal.
- **Risk:** A future implementer may interpret the fallback language as permission to use a non-atomic DDL/journal sequence, recreating the false-success/partial-state problem B-02 was intended to eliminate.
- **Required action:** Replace the conditional with an unconditional requirement: DDL plus exactly one success row MUST be in the same PostgreSQL transaction. If a proposed mechanism cannot provide this, it is not an allowed implementation of this design and must STOP/re-design; no alternative recovery protocol may simulate atomicity.
- **Gate:** G0 document consistency; G1 implementation authorization remains blocked until resolved.

**PRE-02 — Medium — Valid index without journal success requires an unambiguous STOP**

- **Evidence:** DOC-VERIFIED. PR #77 SQL spec, Section 6, especially the valid-index/idempotency case (line 105).
- **Observation:** The spec says a valid exact index can indicate the goal is achieved after checking journal/registry and behavioral probes. B-02 Section 7 explicitly says “no journal row; exact valid index exists” is STOP for controlled reconciliation; do not auto-adopt or synthesize success.
- **Risk:** The shorter wording in the spec may be read as permitting acceptance of a valid index even when the journal success row is absent.
- **Required action:** State explicitly that an absent journal row plus an existing valid index is always STOP/controlled reconciliation; the runner must never synthesize success or automatically adopt the index.
- **Gate:** G0/G1.

### PR-76 / B-03

**PRE-03 — High — COMMIT uncertainty lacks a normative authoritative-primary/fencing contract**

- **Evidence:** DOC-VERIFIED for the gap; REQUIRES-TEST/PLATFORM-EVIDENCE for closure. B-03 Section 9 and state machine Section 12 require a fresh connection to the same verified target and read-only journal/catalog reconciliation. PR #78 P-03 recognizes lagging-replica risk, but B-03 does not yet define the authoritative HA evidence.
- **Observation:** A fresh connection to an endpoint or logical target is not sufficient if failover has promoted a lagging replica or the former primary may still accept writes. A missing journal row on a lagging replica cannot prove the original transaction did not commit.
- **Risk:** False NOT_APPLIED determination and unsafe re-execution after split-brain, asynchronous failover or timeline divergence.
- **Required action:** Specify the selected platform's primary authority, old-primary fencing, timeline/cluster lineage, replication durability contract, read consistency and exact evidence needed before any NOT_APPLIED conclusion. If these cannot be proven, outcome remains UNKNOWN and execution hold remains.
- **Gate:** G1 design; G3/G4 platform proof.

**PRE-04 — High — External audit event identity and tamper evidence remain underspecified**

- **Evidence:** DOC-VERIFIED. B-03 Section 9 requires correlation IDs, monotonic sequence and deduplication by event ID, but does not fully specify deterministic event-ID construction, conflicting duplicate payload rejection, tamper evidence or the independent audit-service permission boundary.
- **Risk:** Event collision/replay or an event ID reused with altered content may create ambiguous or overwritten audit history; a compromised runner may be able to forge or mutate audit records if service permissions are broad.
- **Required action:** Define unique event identity bound to request/operation/version/attempt/type, canonical payload digest, duplicate-same-payload behavior, conflicting-payload rejection/alerting, append-only writer permissions, separate trust domain, sequence authority, integrity protection, retention and key rotation.
- **Gate:** G1.

**PRE-05 — High — Model A cannot be assumed to provide one-operation-only authority**

- **Evidence:** DOC-VERIFIED. B-03 Section 7 proposes a dedicated login principal that owns the target table and says full ownership authority must be documented and constrained.
- **Observation:** PostgreSQL table ownership includes materially broader authority than creating one approved index (including ALTER/DROP and grant-related powers, subject to database/schema boundaries). The proposal does not yet demonstrate a technical mechanism that limits the principal to only the intended corrective DDL.
- **Risk:** Compromise of the runner/credential may permit destructive or unauthorized changes to the target table, not merely the approved index operation.
- **Required action:** Quantify the full privilege set and compare Model A against a narrowly scoped, reviewed Model B. If Model A is retained, explicitly accept the residual authority at the correct gate and demonstrate containment; do not describe it as intrinsically one-operation-only.
- **Gate:** G1.

**PRE-06 — Medium — Model B needs a complete SECURITY DEFINER hardening contract**

- **Evidence:** DOC-VERIFIED. B-03 Section 7 names fixed safe search_path, strict argument validation and no dynamic caller SQL but does not explicitly enumerate PUBLIC EXECUTE revocation, pg_temp shadowing, ACL/catalog verification and writable-schema protections.
- **Risk:** A SECURITY DEFINER function can become a privilege-escalation surface if default PUBLIC execution, unsafe search_path, untrusted writable schemas or unsafe argument handling remain.
- **Required action:** Add explicit ACL requirements, revoke PUBLIC EXECUTE, use a dedicated non-login owner, fix search_path with pg_temp handling, validate/quote identifiers, prohibit arbitrary SQL, verify routine owner/proconfig/ACL/definition, and negative-test untrusted callers.
- **Gate:** G1/G2.

**PRE-07 — Medium — Journal drift verification surface is incomplete**

- **Evidence:** DOC-VERIFIED. B-03 Section 7 checks object identity, owner, constraints, indexes, unexpected triggers/rules and grants. PR #78 P-07 expands the question to RLS, policies, inheritance/partitioning, event triggers and default privileges.
- **Risk:** Unchecked database objects or privileges may change insert semantics, suppress/redirect a journal row, or permit journal modification despite apparently correct table columns/constraints.
- **Required action:** Define the complete relevant catalog surface, including triggers/functions, rewrite rules, RLS/policies, inheritance/partitioning, event triggers, default privileges, role memberships and schema privileges; bind it to a signed bootstrap manifest.
- **Gate:** G1/G2.

**PRE-08 — Medium — Journal verification TOCTOU protection is not normative**

- **Evidence:** DOC-VERIFIED. B-03 requires verification before mutation but does not specify a complete locking/ownership mechanism preventing concurrent DDL/grant changes between verification and commit.
- **Risk:** The runner may verify a safe journal and then write to a modified object or under changed privileges.
- **Required action:** Specify the exact transaction boundary, locks and ownership restrictions that make verification stable through the success insert and commit. Include concurrent DDL/grant-change negative tests.
- **Gate:** G1/G2.

**PRE-09 — Medium — Execution hold authority is not concretely specified**

- **Evidence:** DOC-VERIFIED. B-03 Sections 9 and 12 require an owner-controlled hold and owner-controlled release, but do not identify authoritative storage, behavior when hold state cannot be read, or how the runner is technically prevented from clearing it.
- **Risk:** An unavailable or mutable hold service could be interpreted as no hold, or a compromised runner could bypass/release the hold.
- **Required action:** Define an external authoritative hold service, fail-closed semantics (missing/unavailable/unknown = held), independent dual-control release, append-only release audit and a technical prohibition on runner-side release.
- **Gate:** G1/G3.

**PRE-10 — Medium — Approval retry/replay policy needs explicit state semantics**

- **Evidence:** DOC-VERIFIED. B-03 Section 8 requires expiring, one-time/replay-resistant approval bound to target/operation/digest/window but does not specify retry after a confirmed rollback or atomic consumption semantics.
- **Risk:** A stale approval may be replayed after a failed attempt or after execution context changes.
- **Required action:** Bind approval to a unique attempt/request, consume it atomically, define expiry and clock authority, separate requester/approver/executor, and require a new approval after rollback unless a separately bounded retry token is specified.
- **Gate:** G1.

**PRE-11 — Medium — Operational impact and timeout contract is incomplete across documents**

- **Evidence:** DOC-VERIFIED. SQL spec Section 3 discusses bounded lock_timeout and write blocking; tracker B-04 requires lock_timeout, statement_timeout and overall operation deadline; B-03 Section 10 focuses on lock_timeout and says measurements remain open.
- **Risk:** An operation can wait or run longer than the intended maintenance window; client-side timeout may leave server-side work active. WAL, disk headroom and replica lag are not yet quantified.
- **Required action:** Make all three timeout controls normative, distinguish server-side from client-side cancellation, define PG16/17 behavior and measure lock queueing, WAL/disk/checkpoint/replica impact before choosing numerical values.
- **Gate:** G1 design; G2/G3 test/evidence.

### Process and scope

**PRE-12 — High process gate — Independent reviewer must be genuinely independent**

- **Evidence:** DOC-VERIFIED. PR #78 explicitly states owner-authored comments by `avsuglobov` do not count as independent acceptance. Prior owner reviews are not independent.
- **Risk:** Misclassification of author review as independent security acceptance.
- **Required action:** Obtain a reviewer who did not author the design/package; record qualifications, conflicts and attributable report. Do not count owner/AI self-review.
- **Gate:** B-06/G1.

**PRE-13 — Scope limitation — TAC provider/IAM/platform are not implementation-audited**

- **Evidence:** PAPER-ONLY. No provider, IAM platform, cloud control plane, KMS/secret manager, TLS/proxy topology, target registry, external audit or hold service has been selected/provisioned.
- **Risk:** Written interface requirements may be mistaken for evidence that future provider/platform controls actually satisfy them.
- **Required action:** Treat this review as design/interface review only. Require a later platform-specific review with actual configuration, identity, failover, key lifecycle, audit and recovery evidence before G3/G4.
- **Gate:** G3/G4.

## 4. Twelve-domain preliminary disposition

| Domain | Preliminary status | Main gap |
|---|---|---|
| 1. Target identity/backend binding | PAPER-ONLY / REQUIRES-TEST | No selected provider or concrete attestation-to-backend implementation. |
| 2. COMMIT uncertainty/HA | DESIGN GAP | No authoritative primary/fencing/timeline contract for NOT_APPLIED. |
| 3. Restore/clone identity | PAPER-ONLY | External anchor and clone quarantine required but not operationally evidenced. |
| 4. DDL privilege model | DESIGN GAP | Model A broad owner powers need explicit residual-risk decision or alternative. |
| 5. SECURITY DEFINER | DESIGN GAP | ACL/PUBLIC/pg_temp/writable schema details need normative requirements. |
| 6. Journal/bootstrap | PARTIAL | Pre-bootstrap is clear; drift catalog surface needs expansion. |
| 7. TOCTOU/atomicity | DESIGN GAP | F-11 conditional atomicity wording; journal verification race protection. |
| 8. External audit | DESIGN GAP | Conflicting duplicate event and tamper-evidence protocol incomplete. |
| 9. Execution hold/recovery | PAPER-ONLY / DESIGN GAP | Hold authority/store/fail-closed behavior not specified enough. |
| 10. Approval/separation | PARTIAL | Binding is stated; retry/atomic consumption details missing. |
| 11. Lock/index impact | PARTIAL | Write blocking recognized; WAL/disk/replica impact not measured. |
| 12. Timeout/version/evidence | DESIGN GAP | Three timeout controls not consistently normative; measurements not run. |

## 5. Positive controls observed

These are documented requirements, not implemented controls:

- W-1 migration runner and journal are explicitly excluded from OFQ-1.
- Corrective journal must be separately pre-bootstrapped; runner cannot create/adopt/repair it.
- Journal uniqueness includes target/operation/version and checksum mismatch is a hard stop.
- DDL and success journal row are intended to be atomic in B-02.
- No committed STARTED row is used in the DB journal.
- Unknown COMMIT outcome requires read-only reconciliation and no blind DDL retry.
- Caller-supplied DSN/SQL/checksum/role/target overrides are prohibited.
- Target attestation must bind to actual backend session; current_database/session_user/current_user alone are not cluster identity.
- Role switching is to be structurally prohibited.
- Staging/production and implementation are separate gates; B-08 is not granted.
- PR #78 explicitly disclaims independent acceptance and requires reviewer independence.

## 6. Required document corrections before G0

1. Resolve PRE-01: make DDL + exactly one SUCCEEDED journal row unconditionally atomic; unsupported mechanism means STOP/re-design.
2. Resolve PRE-02: no journal row + valid index is always STOP/controlled reconciliation; no automatic adoption.
3. Resolve timeout wording: make lock_timeout, statement_timeout and overall deadline mandatory in the design contract, while keeping numeric values open pending measurement.
4. Clarify that platform-specific target binding, HA/fencing, external audit and hold are unproven requirements until a platform is selected.
5. Keep all candidate technical findings open until independent review; do not mark them closed based on this preliminary review.

## 7. Test execution status

No PostgreSQL PoC or database test was run as part of this preliminary document review. T-01…T-25 remain NOT RUN unless independently evidenced by the external reviewer. GitHub CI success is not a substitute for these tests.

## 8. Final preliminary conclusion

**INSUFFICIENT EVIDENCE FOR SECURITY ACCEPTANCE.**

The design is directionally careful but not ready for B-08 implementation authorization. Resolve the clear cross-document contradictions and have an independent specialist validate the technical design gaps. Even after design acceptance, actual provider/IAM/HA/audit/hold platform evidence is required before staging or production gates.

This document is not an independent security audit, does not close B-06, does not authorize B-08, and does not authorize any database or infrastructure operation.
