# OFQ-1 — External Independent Security Audit Assignment v4

**Status:** Updated assignment for an independent reviewer; not a security acceptance, implementation authorization, or operational authorization.  
**Repository:** https://github.com/avsuglobov/Var3-Qwen  
**Immutable review baseline:** `main` at `2f6c90e518281557ab94266bda596eee6d353602`  
**Prepared:** 2026-12-19  
**Supersedes for future review scope:** v3 assignment's stale PR #76/#77/#78-only baseline. The v3 assignment and preliminary report remain preserved as historical records.

## 1. Requested decision

Perform an independent adversarial review of the current OFQ-1 corrective SQL design and the B-08 contract/trust-library work present at the immutable baseline above.

Determine separately:

1. Whether the current normative documents are internally consistent and technically sufficient to authorize a narrowly scoped implementation-design gate (G1).
2. Whether the contract-level Python trust code and tests correctly enforce the documented invariants within their stated boundaries.
3. Which properties remain paper-only or require a selected platform, production adapter, PostgreSQL experiment, or operational evidence.
4. Whether any Critical/High findings, unsafe trust assumptions, or unresolved contradictions block G1.

The reviewer may reject the design or recommend redesign. Do not treat owner decisions, AI-assisted review, passing CI, merged PRs, or this assignment as proof of security.

## 2. Immutable source baseline

Review the complete OFQ-1 source tree at commit:

`2f6c90e518281557ab94266bda596eee6d353602`

The baseline includes the following relevant merged change history:

| PR | Merge commit | Scope to inspect |
|---|---|---|
| #76 | `19 Dec 2026 merge; see immutable baseline ancestry` | B-03 runner trust model and runner threat boundaries |
| #77 | `19 Dec 2026 merge; see immutable baseline ancestry` | F-11 corrective SQL specification and pre-bootstrapped journal rule |
| #78 | `19 Dec 2026 merge; see immutable baseline ancestry` | Security review package, candidate findings, adversarial matrix and gates |
| #79 | `19 Dec 2026 merge; see immutable baseline ancestry` | External audit assignment/checklist/report/test matrix and preliminary review |
| #80 | `3e3cacc8c1ef8e633d62bc896cc653bd592224c` | B-08.1 preflight/core implementation boundary |
| #82 | `b288dc33a5ed8c0f8668eba1df96136a5d33ae12` | B-08.2.1 attempt-bound approval and separation of duties |
| #83 | `f8d0ec12be8d460913d5171e9aa7437576a2aca6` | B-08.2.2 signed sequenced external-audit acknowledgement |
| #84 | `a5160c57a6f59eb1e3d8a50da31483b18dd6bdd6` | B-08.2.3 authenticated audit cursor and CAS contract |
| #85 | `2fffe5564b39b2eeb148da701cd5091c87c8aaf2` | B-08.2.4 uncertain cursor-advance recovery |
| #86 | `e9c72dcd79fe860cbe4730ffa5c17827390349ac` | B-08.2.5 external audit provider lookup/recovery contract |
| #87 | `87f6345950628a6bddc6e9b43616fca0781c227e` | B-08.2.6 FOUND acknowledgement verification |
| #88 | `3026e40414d30e7fd5a7050c6b3bb53abc507c5c` | B-08.2.7 FOUND acknowledgement/cursor classification |
| #89 | `3e1a1fdb751875d8379543ef66f5a6a524badf63` | B-08.2.8 recovery orchestration |
| #90 | `699770779ab8bff92a923aad0c24d1d6856cfd56` | B-08.2.9 execution-hold contract and adversarial matrix |
| #91 | `2f6c90e518281557ab94266bda596eee6d353602` | B-08.2.10 hold-enforcement boundary and race analysis |

PR #81 was superseded by #82; its contract-closure content is included in the #82 ancestry and must be reviewed there, not as a separate merge. For PRs #76–#79, use the actual merge commits and blobs reachable from the pinned baseline, not branch names or current mutable refs. Record exact commit and blob identities actually inspected in the final report.

The baseline includes later contract work; the historical v3 preliminary review is not an adequate review of this baseline. Preserve it as historical evidence and disposition each prior finding against the current source.

## 3. Mandatory source areas

Inspect, at minimum:

- `docs/waves/w-2-tac-transaction-manager/w2-1-secret-provisioning/` — all OFQ-1 normative specifications, decision records, security contracts, adversarial matrices, audit package and B-08.2.x documents.
- `infra/txcore/` — OFQ-1 preflight, trust contracts, audit acknowledgement verification, cursor verification/advance/reconciliation, provider lookup recovery, FOUND ACK verification/classification/orchestration and associated tests.
- `.github/workflows/` — all dedicated OFQ-1 workflows and relevant CI integration.
- W-1 migration and W-2.1.1a adapter boundaries only to confirm that OFQ-1 does not alter or bypass them.

Do not infer that a protocol or dataclass constitutes a production adapter. Identify the exact code boundary and the properties it can and cannot prove.

## 4. Prior preliminary findings requiring explicit disposition

The preliminary review `OFQ1_PRELIMINARY_DESIGN_SECURITY_REVIEW.md` recorded PRE-01 through PRE-13 and concluded **INSUFFICIENT EVIDENCE FOR SECURITY ACCEPTANCE**. For every item, state one of:

- CLOSED — with exact current evidence and why the risk is resolved;
- PARTIALLY ADDRESSED — identify the remaining gap;
- OPEN — unchanged or unresolved;
- NOT APPLICABLE — explain why, without silently deleting the concern.

At minimum re-evaluate:

- PRE-01/02: unconditional DDL plus exactly one SUCCEEDED journal row atomicity; valid index with absent success row must STOP.
- PRE-03: authoritative primary, fencing, timeline/cluster lineage and safe NOT_APPLIED determination after uncertain COMMIT.
- PRE-04: event identity, immutable request binding, signed ACK, sequencing, cursor durability, deduplication and tamper evidence.
- PRE-05/06: privilege model and complete SECURITY DEFINER hardening.
- PRE-07/08: journal drift surface, bootstrap manifest and verification-to-commit TOCTOU boundary.
- PRE-09: independently administered hold authority, enforcement at mutation boundary, race semantics and release protocol.
- PRE-10: attempt-bound approval, nonce/one-time consumption and retry/replay policy.
- PRE-11: lock_timeout, statement_timeout, server-enforced overall deadline and measured operational impact.
- PRE-12: reviewer independence and conflicts.
- PRE-13: platform/provider implementation remains unaudited until selected and evidenced.

Also disposition candidate findings P-01…P-13 and adversarial scenarios T-01…T-25 from the prior review package. Add new findings for the B-08.2.1–B-08.2.10 work where warranted.

## 5. Required technical domains

Review all twelve domains:

1. **Target identity and backend binding:** protected target registry; attestation issuer/trust root; nonce/anti-replay; freshness; actual backend/session binding; TLS termination; proxy/pooler behavior; reconnect and failover.
2. **COMMIT uncertainty and HA:** authoritative primary; old-primary fencing; timeline/cluster lineage; replication durability; promotion semantics; read consistency; journal/catalog reconciliation; prohibition on false NOT_APPLIED conclusions.
3. **Restore and clone identity:** external identity anchor; clone quarantine/re-enrolment; restore/PITR; server-captured session identity; continuity.
4. **DDL privilege model:** Model B SECURITY DEFINER selection; dedicated non-login owner; no SET ROLE path; no unrelated DDL; cross-target credential isolation.
5. **SECURITY DEFINER hardening:** PUBLIC EXECUTE revocation; exact ACL; fixed safe search_path including pg_temp handling; writable schemas; argument/identifier validation; dynamic SQL prohibition; owner/proconfig/definition verification.
6. **Journal/bootstrap integrity:** pre-bootstrap authority; object identity; owner; constraints/indexes/grants/default privileges; triggers/rules; RLS/policies; inheritance/partitioning; event triggers; immutable bootstrap manifest; no runner self-heal/adoption.
7. **TOCTOU and atomicity:** exact locking/verification boundary; concurrent DDL/grant changes; exactly one success row; suppression/redirect prevention; DDL and SUCCEEDED row in one transaction; no committed STARTED row.
8. **External audit:** durable authenticated ACK; deterministic event identity; immutable idempotency request; conflicting duplicate rejection; sequence/predecessor chain; signed cursor; CAS; recovery after uncertain append/CAS; retention, replication, tamper evidence, key lifecycle and outage semantics.
9. **Execution hold:** independent authority; absent/unknown means held; exact attempt/target/operation binding; enforcement at mutation boundary; activation/admission/release linearization; admitted-transaction race; independent dual-control release; durable release audit; no runner bypass.
10. **Approval and separation of duties:** attempt/request/target/operation/version/checksum binding; requester/approver/executor separation; one-time consumption; nonce store; policy version; retry after rollback; clock and expiry semantics.
11. **Locking and operational impact:** table lock/write blocking; lock order/deadlocks; ordinary CREATE INDEX; WAL/disk/checkpoint/replica impact; backup/PITR; cancellation and escalation.
12. **Timeouts, versions and evidence:** lock_timeout; statement_timeout; overall server-enforced deadline; PG16/PG17 differences including transaction_timeout where applicable; process death/client cancellation; measured values; provenance and reproducibility.

For each domain distinguish DOC-VERIFIED, CODE-VERIFIED, PAPER-ONLY, REQUIRES-TEST, IMPLEMENTED-VERIFIED and OPERATIONALLY-VERIFIED. Use IMPLEMENTED-VERIFIED only for behavior directly demonstrated in code/tests; use OPERATIONALLY-VERIFIED only with actual platform/configuration evidence.

## 6. Required adversarial review of contract code

Independently inspect and test the current code for:

- signature canonicalization/domain separation and field binding;
- malformed input, type confusion, booleans-as-integers, timezone and expiry edge cases;
- key purpose, signer identity, validity/revocation and key-rotation behavior;
- replay, duplicate and changed-payload/idempotency conflicts;
- sequence gaps, predecessor mismatch, cursor rollback, stale cursor and concurrent CAS;
- uncertain append/CAS recovery, FOUND/ABSENT/UNKNOWN semantics and no blind retry;
- recovery in a different process, reauthentication of cached and freshly loaded state;
- orchestration ordering, one-shot CAS, no CAS on ALREADY_ADVANCED, and STOP on divergent state;
- execution-hold contract completeness and whether any current code actually enforces it (do not assume it does);
- tests' ability to reject insecure implementations rather than merely validate happy paths.

Report exact commands, environment, dependency versions, test files, outputs and limitations. Do not claim tests were run unless the reviewer ran them independently and preserved evidence.

## 7. PostgreSQL 16/17 lab

The reviewer may use isolated, disposable local/containerized PostgreSQL 16 and 17 with synthetic schema/data for semantic experiments. No project database, project credential, real customer data, real secret, owner infrastructure, shared CI or staging/production may be used.

Experiments should target relevant SQL/transaction/locking/role/SECURITY DEFINER semantics and any disputed assumptions. Document reproducible setup, commands, results and cleanup. If a test is not run, mark NOT RUN and explain why.

Any project infrastructure, cloud/IAM/KMS, shared CI, repository mutation or non-disposable target requires a separate written authorization identifying reviewer, target/account, allowed actions, time window, data class, network boundary, rollback/cleanup, logging and stop contact.

## 8. Independence and reviewer qualifications

The reviewer must not have authored the reviewed design, PRs #76–#91, the prior preliminary review, or this assignment update; must not be the repository owner; and must disclose employment, financial, personal and prior-contribution conflicts.

Required demonstrated experience:

- PostgreSQL internals, DDL, locking, role/ownership model and PG16/17 behavior;
- transaction, replication, failover, backup and PITR semantics;
- IAM, cryptographic signing/attestation, key management and audit architecture.

Use a second reviewer if one person cannot demonstrate both PostgreSQL and platform-security competence. GitHub review state alone does not establish independence. Owner-authored or AI-assisted self-review does not count.

## 9. Verdicts and closure rules

- **ACCEPT:** no unresolved Critical/High findings; no normative contradiction; evidence for the named gate is available; residual risks are explicit and accepted by the proper owner.
- **ACCEPT WITH CONDITIONS:** only specific, objectively testable conditions with accountable owners and due dates, each blocking the exact later gate. No security invariant may be waived.
- **REJECT:** material design flaw, unsafe trust assumption or unbounded risk requires redesign.
- **INSUFFICIENT EVIDENCE:** missing source, platform facts, implementation, tests or provenance prevents a defensible verdict. This is not acceptance.

Any unresolved Critical/High finding blocks G1 implementation authorization. Do not downgrade severity merely to permit progress. A G0 documentation merge does not authorize implementation. A later platform-specific review is mandatory before G3/G4.

## 10. Required report

Use the existing report template, adding sections as needed. Include:

- reviewer identity/professional identifier, qualifications and conflict statement;
- exact commit/blob identities inspected;
- scope and reproducible methodology;
- disposition of PRE-01…PRE-13 and P-01…P-13;
- disposition of T-01…T-25 plus new adversarial scenarios;
- findings with severity, evidence class, scenario, impact, remediation, accountable role and blocked gate;
- independently run code/test and PG16/17 lab evidence;
- explicit separation of contract-code evidence from production/platform evidence;
- residual-risk register, exact verdict and gate scope;
- targeted re-review requirements and immutable addendum references.

## 11. Non-authorizations

This assignment does not authorize:

- modifying source, tests, SQL/DDL, runner, bootstrap, journal, migrations, adapters, CI or runtime configuration;
- connecting to or changing any project database;
- provisioning TAC keys or credentials;
- staging/production access, provisioning, migration or deployment;
- access to customer data or real secrets;
- merging PRs or changing repository state;
- closing blockers by assertion or treating CI success as security acceptance.

No corrective SQL, journal bootstrap, mutating runner or enforcement provider is authorized by this assignment.

## 12. Current status

The pinned baseline contains contract-level code and documentation added after the v3 review. Passing GitHub checks demonstrate only that the configured workflows passed for their respective commits. They do not prove independent correctness, production integration, platform security or operational readiness.

**B-06 independent security acceptance remains OPEN. G1 implementation authorization remains NOT GRANTED. G3/G4 platform gates remain BLOCKED pending selected platform and operational evidence.**

The reviewer should issue a dated report/addendum tied to the exact baseline above. Preserve all prior reports unchanged.
