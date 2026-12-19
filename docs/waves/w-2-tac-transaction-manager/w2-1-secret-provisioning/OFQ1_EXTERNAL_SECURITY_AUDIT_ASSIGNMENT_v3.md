# OFQ-1 — External Independent Security Audit Assignment v3

**Status:** Assignment for an external reviewer; not a security acceptance or implementation authorization.  
**Repository:** https://github.com/avsuglobov/Var3-Qwen  
**Prepared:** 2026-12-18  
**Requested scope:** design review of OFQ-1 corrective SQL wave, B-03 runner trust model and F-11 pre-bootstrap journal separation.

## 1. Purpose and requested decision

Perform an independent, adversarial review of the exact source revisions listed in Section 2. Determine whether the written design is internally consistent, technically correct for PostgreSQL 16/17, sufficiently specified to implement safely, and appropriately gated from staging/production operations.

The review verdict applies to **design readiness only**. It is not a certification of a running implementation or selected cloud platform. No corrective runner, bootstrap or operational implementation currently exists in this review scope.

The reviewer is expressly authorized to reject the architecture or recommend a materially different design. Do not treat owner decisions or existing design direction as proof that the design is safe.

## 2. Immutable review baseline — communicate separately from this repository

The following values were independently re-fetched from GitHub on 2026-12-18. The commissioning party must send this section to the reviewer through a separate authenticated channel (for example, the agreed engagement email or secure review workspace). Do not rely solely on a manifest stored inside PR #78.

### 2.1 PR commit identities

| Item | PR #76 — B-03 | PR #77 — F-11 | PR #78 — review package |
|---|---|---|---|
| URL | https://github.com/avsuglobov/Var3-Qwen/pull/76 | https://github.com/avsuglobov/Var3-Qwen/pull/77 | https://github.com/avsuglobov/Var3-Qwen/pull/78 |
| Exact HEAD commit | `784c7d1dd06beda0f3763d5d9c00052f01d16d6f` | `5dd2e85d209a19a407898f9d05a47ffd1d605937` | `4220a91b875a3ddd4524a7c20d00d07167d7408d` |
| Base commit | `a5d76c4e78b829cea2566eae3828acf0085c1305` | `a5d76c4e78b829cea2566eae3828acf0085c1305` | `a5d76c4e78b829cea2566eae3828acf0085c1305` |
| State at verification | OPEN, not merged | OPEN, not merged | OPEN, not merged |

### 2.2 Exact source files and blob identities

| PR | Path | Git blob SHA |
|---|---|---|
| #76 | `docs/waves/w-2-tac-transaction-manager/w2-1-secret-provisioning/OFQ1_B03_RUNNER_TRUST_MODEL.md` | `7a2d53c7a43d919619f00ae0e25c6ec100f86b14` |
| #76 | `docs/waves/w-2-tac-transaction-manager/w2-1-secret-provisioning/OFQ1_BLOCKER_CLOSURE_TRACKER.md` | `6bcb7ec366be655a8229bf2d49689fb72ae9a063` |
| #77 | `docs/waves/w-2-tac-transaction-manager/w2-1-secret-provisioning/OFQ1_CORRECTIVE_SQL_WAVE_SPEC.md` | `2fcbf90fe4db144deede2d02824d53c0924c0085` |
| #78 | `docs/waves/w-2-tac-transaction-manager/w2-1-secret-provisioning/OFQ1_INDEPENDENT_SECURITY_REVIEW_PACKAGE_v2.md` | `5c351a75545faf5eead8c3f3fad8bbb9f8a34953` |

### 2.3 Context documents

Review these as normative or contextual inputs, and record the exact revision actually inspected:

- B-01 topology decision/evidence assessment.
- B-02 corrective journal design; main-branch blob at baseline: `96001ea77ef7bd08e76152538027555d3308d700`.
- OFQ-1 blocker tracker on the PR #76 branch.
- Corrective SQL wave acceptance criteria, prior design review, timeout/duplicate-remediation policy, and related runner/journal design.

### 2.4 Anti-drift procedure

Before review begins, independently query GitHub for each PR and confirm the exact HEAD commit above. Fetch every source file at that commit and compare its blob identity with Section 2.2. If a PR head or source blob differs, **do not silently continue**: report the drift to the commissioning party and obtain a newly pinned baseline. The package's own manifest is a convenience, not its own independent trust anchor.

Git commit/blob SHAs pin Git objects; they are not a substitute for an independently controlled signed release or secure evidence channel. For any evidence export where stronger file-integrity assurance is required, compute and record SHA-256 over the downloaded bytes in the review workspace.

## 3. Deliverables and schedule

Within **10 business days** after receiving complete access to the pinned source set and the agreed engagement conditions, provide:

1. An initial issue notice within 2 business days for any suspected Critical/High finding that could materially change the review scope.
2. A complete report using `OFQ1_EXTERNAL_SECURITY_AUDIT_REPORT_TEMPLATE.md`.
3. A completed checklist and test matrix, with evidence references and explicit NOT RUN entries.
4. A concise executive verdict and a residual-risk register.
5. A reviewer independence/conflict-of-interest statement and qualifications summary.

If the 10-business-day target is infeasible, agree a revised date before work begins. Do not compress or omit mandatory checks merely to meet the date.

**Report format:** Markdown plus PDF export if the reviewer can provide it. Deliver the complete report through the mutually agreed encrypted/confidential channel. A sanitized copy may be proposed for GitHub only after the owner confirms it contains no sensitive security or operational details. Never publish credentials, secrets, raw DSNs, private endpoints, exploit-enabling operational details or customer data in GitHub.

**Confidentiality:** Treat source material, findings, architecture, infrastructure assumptions and all supplied evidence as confidential to the commissioning party. Do not redistribute, publish, train on, or disclose them to third parties without written permission. Agree retention, deletion, subcontractor and incident-notification terms before receiving non-public material. This assignment itself does not create a legal NDA; use a separately executed agreement where required.

## 4. Severity definitions

Assign severity based on realistic impact, exploitability, required privileges, affected environment and blast radius. State assumptions.

- **Critical:** Credible path to compromise or irreversibly corrupt production trust boundaries or TAC state at broad scale; unauthorized production mutation or privilege escalation to platform/DB root; cross-tenant or cross-environment compromise with severe impact; or a failure that defeats core safety invariants with no practical containment.
- **High:** Credible path to wrong-target execution, unauthorized privileged DDL, false success/false NOT_APPLIED after uncertain COMMIT, bypass of required approval/audit/hold, cross-environment access, or material compromise of production integrity/confidentiality. Also use High where a mandatory trust property cannot be established and implementation could proceed unsafely.
- **Medium:** A meaningful weakness with bounded scope or additional prerequisites, including exploitable journal drift/TOCTOU, incomplete fail-closed behavior, inadequate replay controls, or operational failure likely to cause unsafe recovery or material availability impact.
- **Low:** Limited-impact weakness, defense-in-depth gap, or edge case with strong existing compensating controls and no credible path to defeat a core invariant.
- **Informational:** Clarification, maintainability or non-security improvement with no demonstrated security impact.

Severity is not a synonym for implementation status. A design-level missing control may be High even though no vulnerable implementation exists; label it as a design gap, not an exploited implementation vulnerability.

## 5. Verdicts and closure rules

- **ACCEPT:** No unresolved Critical or High findings; no contradiction in normative requirements; all evidence necessary for the named gate is available; residual risks are explicit and accepted by the proper owner. The report must name the exact gate to which acceptance applies.
- **ACCEPT WITH CONDITIONS:** Permitted only if every condition is specific, objectively testable, assigned to a named accountable role, has a due date, and blocks the exact later gate until closure. No condition may waive a security invariant or permit an unsafe interim operation. No unresolved Critical/High design defect may be deferred past the gate it blocks.
- **REJECT:** A material design flaw, unsafe trust assumption, or unbounded risk requires redesign before proceeding.
- **INSUFFICIENT EVIDENCE:** The reviewer cannot reach a defensible verdict because source, platform facts, implementation, tests, or provenance are missing. This is not acceptance.

**Mandatory gate:** any unresolved Critical or High finding blocks G1 implementation authorization. A High finding may not be relabeled as a condition merely to permit implementation. ACCEPT WITH CONDITIONS may apply to G0 documentation merge only if no unresolved contradiction or defect makes the documents misleading and all conditions explicitly block G1 or later gates. G0 never authorizes implementation.

After remediation, the reviewer must perform a targeted re-review of every changed finding and all affected trust boundaries. A full re-review is required if the change affects target binding, privilege model, transaction/COMMIT recovery, audit/hold, approval, journal contract or runner state machine. The reviewer must issue a dated addendum tied to new commit/blob identities; the original report must remain preserved.

## 6. Technical review scope — 12 mandatory domains

For every domain, distinguish DOC-VERIFIED, PAPER-ONLY, REQUIRES-TEST, IMPLEMENTED-VERIFIED and OPERATIONALLY-VERIFIED evidence. The last two labels must not be used without actual implementation/platform inspection.

1. **Target identity and backend binding:** protected target registry; attestation issuer/trust root; nonce/anti-replay; freshness/expiry; actual backend/session binding; TLS termination; proxy/PgBouncer pooling; reconnect/failover.
2. **COMMIT uncertainty and HA:** authoritative primary, fencing, timeline/cluster lineage, replication durability, promotion semantics, authoritative read after reconnect, journal/catalog consistency; no false NOT_APPLIED from a lagging replica.
3. **Target identity, restore and clone:** external identity anchor; cloned DB quarantine/re-enrolment; restore/PITR; server-captured session_user/current_user; identity continuity.
4. **DDL privilege model:** compare Model A table-owning login with Model B SECURITY DEFINER; quantify full ownership power; prove no SET ROLE path, no unrelated DDL, no broad membership, no cross-target credentials.
5. **SECURITY DEFINER hardening:** PUBLIC EXECUTE, ACLs, owner role, fixed safe search_path, temporary-object shadowing, writable schemas, argument validation, identifier quoting, dynamic SQL, function definition/config verification.
6. **Journal integrity and bootstrap:** pre-bootstrap authority, schema/object identity, owner, constraints, indexes, grants/default privileges, triggers, rules, RLS, inheritance/partitioning, event triggers, immutable bootstrap manifest, no runner self-heal/adoption.
7. **Journal verification TOCTOU and atomicity:** verification/locking boundary, concurrent DDL or grant changes, exactly one success row, trigger/rule suppression, RETURNING/row count, DDL+SUCCEEDED atomic commit, no committed STARTED row.
8. **External audit event integrity:** durable acknowledgements, deterministic event identity, monotonic sequencing, idempotency, conflicting duplicate rejection, tamper evidence, retention, key management, append-only permission boundary and outage behavior.
9. **Execution hold and recovery authority:** hold state outside runner control, absent/unknown means held, independent release authority, dual control, durable release audit, stale-hold recovery and no manual bypass.
10. **Approval and separation of duties:** one-time/time-bounded approval bound to target, operation/version, artifact digest and window; requester/approver/executor separation; retry after rollback; small-team exception controls.
11. **Locking, index and operational impact:** SHARE ROW EXCLUSIVE behavior, queueing/write blocking, lock order/deadlocks, ordinary CREATE INDEX, WAL/disk/checkpoint pressure, replica lag, backup/PITR and cancellation.
12. **Timeouts, version differences and evidence:** lock_timeout, statement_timeout, overall deadline; PG16 vs PG17 transaction_timeout behavior; process death/client cancellation; measured values; provenance and reproducibility.

## 7. Explicit scope boundaries

### In scope
- Written design and trust boundaries in the pinned PRs and identified context documents.
- PostgreSQL 16/17 semantic correctness where it can be established from documentation or isolated experiments.
- Security requirements and interfaces expected from a future TAC provider, IAM, cloud control plane, KMS/secret manager, audit service and target registry.
- Threat-model completeness, least privilege, failure recovery, auditability, multi-environment separation and evidence quality.

### Interface-only / not platform-certified
The TAC provider implementation, production IAM provider, cloud control plane, KMS, secret manager, TLS termination/proxy, database hosting/failover platform and external audit service have not been selected or provisioned. Review their required contracts and identify evidence gaps, but do not claim their actual security has been audited. A later platform-specific review is mandatory before G3/G4.

### Out of scope unless separately contracted
- General application security audit of the full Var3-Qwen application.
- Full SaaS tenant isolation/RLS review unrelated to this corrective operation.
- Penetration testing of public endpoints, cloud accounts, networks or production infrastructure.
- Legal/compliance certification, privacy impact assessment or regulatory opinion.
- Review of unrelated W-1 migrations or W-2.1.1a implementation beyond confirming the stated boundary and adapter assumptions.
- Access to production/staging, customer data, real secrets or owner-controlled infrastructure.

## 8. PoC and test authorization

The reviewer may independently use **self-contained disposable local/containerized PostgreSQL 16 and 17** with synthetic schema/data for SQL-semantic experiments, provided no project database, project credential, real customer data, production-like secret or owner infrastructure is used. Keep lab network isolated and destroy it after evidence capture.

Any test that accesses project infrastructure, cloud/IAM/KMS, shared CI, staging/production, real credentials, customer data, or modifies repository/PR state requires a separate written authorization from the repository owner. That authorization must identify: reviewer, exact target/account, allowed actions, time window, data class, network boundary, rollback/cleanup, logging/evidence handling and stop contact. Silence or this assignment is not authorization.

No reviewer may provision TAC keys, run corrective SQL, create the index, change TAC rows, bootstrap the corrective journal, deploy a runner, or access staging/production under this assignment.

## 9. Independence and reviewer qualifications

The reviewer must not have authored PR #76/#77/#78, the underlying OFQ-1 design decisions, or the preliminary review package; must not be the repository owner; and must disclose financial, employment, personal and prior-contribution conflicts. A second reviewer may be required where the reviewer lacks either PostgreSQL internals expertise or IAM/attestation/platform security expertise.

Required demonstrated experience:
- PostgreSQL internals, locking, DDL, role/ownership model and PG16/17 behavior;
- transaction/replication/failover/backup/PITR semantics;
- IAM, cryptographic signing/attestation, key management and audit architecture for platform-specific conclusions.

GitHub review state alone does not establish independence. Owner-authored comments/reviews by `avsuglobov`, AI-generated self-review, or work by anyone who prepared the reviewed design package do not count as independent approval.

## 10. Required final report

Use the report template and checklist in this directory. The report must include:
- reviewer identity/professional identifier, qualifications and conflict statement;
- exact commit and blob identities actually inspected;
- findings with severity, status, evidence label, scenario, impact, remediation, closure owner and gate blocked;
- all P-01…P-13 candidate items dispositioned, plus additional findings;
- all T-01…T-25 scenarios dispositioned PASS/FAIL/NOT RUN/N/A;
- PostgreSQL 16/17 lab method and results where performed;
- platform-specific gaps and evidence needed;
- explicit verdict and gate scope;
- residual-risk register and re-review requirements.

## 11. Non-authorizations

This assignment does not authorize:
- modifying PR #76, #77 or #78;
- merging any PR;
- changing SQL/DDL, runner, bootstrap, journal, migration, adapter, CI, application code or runtime configuration;
- accessing or changing any project database or infrastructure;
- staging/production access, provisioning, migration or deployment;
- use of real secrets, production credentials or customer data;
- closing blockers by assertion or treating documentation/CI success as security acceptance.

Any such action requires a separate explicit owner authorization naming the scope, target and permitted operations.

## 12. Current baseline status

At verification on 2026-12-18, PR #76, #77 and #78 were OPEN and unmerged. Six GitHub Actions workflows were completed successfully on each pinned HEAD. These CI results are workflow evidence only; they do not prove the correctness of the proposed security controls. B-06 independent review remains OPEN and B-08 implementation authorization remains NOT GRANTED.
