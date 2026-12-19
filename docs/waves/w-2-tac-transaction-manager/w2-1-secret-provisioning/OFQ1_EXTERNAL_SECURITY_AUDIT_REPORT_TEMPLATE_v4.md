# OFQ-1 External Independent Security Audit — Report Template v4

**Normative assignment:** `OFQ1_EXTERNAL_SECURITY_AUDIT_ASSIGNMENT_v4.md`  
**Checklist:** `OFQ1_EXTERNAL_SECURITY_AUDIT_CHECKLIST_v4.md`  
**Required immutable code/design baseline:** `2f6c90e518281557ab94266bda596eee6d353602`  
**Status:** Empty reviewer template. Not an audit, verdict, security acceptance or implementation authorization.

> Complete this report only after an independent review. Preserve the signed original unchanged; issue dated addenda for later re-review. Do not fill missing evidence with assumptions.

## 1. Engagement, reviewer and independence

- Reviewer name / attributable professional identifier:
- Organization:
- Engagement reference / authorization:
- Start and completion dates:
- Qualifications: PostgreSQL internals, DDL/locking/roles, transaction/HA/restore:
- Qualifications: platform security, IAM, cryptography, key management:
- Specialist co-reviewers and exact scope:
- Employment, financial, personal and prior-contribution conflicts:
- Prior authorship/contribution to Var3-Qwen, OFQ-1, PRs #76–#91, preliminary review, assignment or checklist:
- Independence conclusion and evidence:
- Confidentiality/evidence-handling reference:

## 2. Executive decision

- Review objective:
- Exact gate evaluated: G0 / G1 / G2 / G3 / G4
- Verdict: ACCEPT / ACCEPT WITH CONDITIONS / REJECT / INSUFFICIENT EVIDENCE
- Critical findings:
- High findings:
- Medium findings:
- Low / informational findings:
- Conditions and owners:
- Principal blockers:
- Residual risks:
- Does this report support G1? YES / NO
- Explicit statement: this is reviewer evidence, not the owner's authorization decision.

## 3. Immutable baseline and provenance

Required baseline for this engagement:

`2f6c90e518281557ab94266bda596eee6d353602`

This baseline deliberately pins the reviewed code/design scope before the later v4 assignment/checklist documentation commits. Do not silently substitute current `main`.

| PR | Exact merge commit expected | Actual commit/blob(s) inspected | Match / notes |
|---|---|---|---|
| #76 | `e062588b783453c4c063611a611637e2362419c9` | | |
| #77 | `093a2131baa5d5cb25e0da57461222afef48021f` | | |
| #78 | `ce92c53cd53bfbee1cd58dc212b05710a77d0dd0` | | |
| #79 | `a9ee02e5f632e8b85e125d8d548c02243514af9b` | | |
| #80 | `3e3cacc8c1ef8e633d62bc896cc653bd592224c` | | |
| #82 | `b288dc33a5ed8c0f8668eba1df96136a5d33ae12` | | |
| #83 | `f8d0ec12be8d460913d5171e9aa7437576a2aca6` | | |
| #84 | `a5160c57a6f59eb1e3d8a50da31483b18dd6bdd6` | | |
| #85 | `2fffe5564b39b2eeb148da701cd5091c87c8aaf2` | | |
| #86 | `e9c72dcd79fe860cbe4730ffa5c17827390349ac` | | |
| #87 | `87f6345950628a6bddc6e9b43616fca0781c227e` | | |
| #88 | `3026e40414d30e7fd5a7050c6b3bb53abc507c5c` | | |
| #89 | `3e1a1fdb751875d8379543ef66f5a6a524badf63` | | |
| #90 | `699770779ab8bff92a923aad0c24d1d6856cfd56` | | |
| #91 | `2f6c90e518281557ab94266bda596eee6d353602` | | |

PR #81 was superseded by #82; inspect its included contract-closure content at the actual merged revision in #82 ancestry. Do not treat #81 as a separate merge.

| Source path | Expected blob SHA at pinned baseline | Actual blob SHA | Export SHA-256 (optional) |
|---|---|---|---|
| B-03 runner trust model | `7a2d53c7a43d919619f00ae0e25c6ec100f86b14` | | |
| B-02 corrective journal design | `96001ea77ef7bd08e76152538027555d3308d700` | | |
| Other normative docs | | | |
| `infra/txcore` trust modules/tests | | | |
| Dedicated OFQ-1 workflows | | | |

- GitHub repository and retrieval time:
- Commit signature/verification:
- Blob identity verification method:
- Any mismatch, missing object, shallow clone or incomplete retrieval:
- Was review stopped or formally re-baselined? Explain and identify who approved re-baselining:

## 4. Scope, method and limitations

- Documents and sections inspected:
- Code modules and tests inspected:
- Workflow files and CI definitions inspected:
- Standards / PostgreSQL vendor documentation consulted:
- Static analysis / manual review method:
- Independent test commands:
- Runtime, OS, toolchain and dependency versions:
- PG16 build and topology:
- PG17 build and topology:
- Synthetic schema/data description:
- Tests / PoCs executed:
- Tests NOT RUN and reasons:
- Platform/provider/IAM/KMS evidence unavailable:
- Assumptions and limitations:
- Evidence archive location, hashes, custody and confidentiality controls:

## 5. Evidence classification

Apply one or more labels to every material conclusion:

- **DOC-VERIFIED** — exact source text states the requirement; proves no implementation.
- **PAPER-ONLY** — design/contract exists without executable or operational proof.
- **REQUIRES-TEST** — isolated lab or platform evidence is still required.
- **IMPLEMENTED-VERIFIED** — reviewer independently inspected and tested behavior in exact code revision.
- **OPERATIONALLY-VERIFIED** — selected live platform/configuration and operation independently evidenced under explicit authorization.

Do not infer production behavior from Protocols, dataclasses, adapter booleans, mocks, passing CI or documentation. Clearly separate code-contract evidence from provider/platform evidence.

## 6. Findings register

| ID | Severity | Status | Evidence class | Domain / trust boundary | Exact source + commit/blob/line | Gate blocked | Owner | Summary |
|---|---|---|---|---|---|---|---|---|
| F-001 | | | | | | | | |

### Detailed finding (duplicate per independent root cause)

- ID:
- Title:
- Severity: Critical / High / Medium / Low / Informational
- Status: Confirmed / Rejected / Needs evidence / Accepted risk
- Evidence class:
- Exact source path, section/line, commit SHA and blob SHA:
- Affected security property / trust boundary:
- Attacker preconditions and capabilities:
- Concrete failure or exploitation scenario:
- Impact and blast radius:
- Root cause:
- Why existing controls do not prevent it:
- Required remediation or proof:
- Reproducible validation steps:
- Expected secure result:
- Closure owner (role/name):
- Gate blocked:
- Due date:
- Objective closure evidence:
- Residual risk after closure:

Do not combine independent root causes. Do not downgrade severity solely to permit progress.

## 7. Prior findings and candidate disposition

### PRE-01…PRE-13 (prior preliminary review)

| ID | Disposition (CLOSED / PARTIAL / OPEN / N/A) | Evidence class and exact reference | Remaining gap / new finding |
|---|---|---|---|
| PRE-01 | | | |
| PRE-02 | | | |
| PRE-03 | | | |
| PRE-04 | | | |
| PRE-05 | | | |
| PRE-06 | | | |
| PRE-07 | | | |
| PRE-08 | | | |
| PRE-09 | | | |
| PRE-10 | | | |
| PRE-11 | | | |
| PRE-12 | | | |
| PRE-13 | | | |

### P-01…P-13 (candidate findings)

| ID | Disposition | Severity if confirmed | Evidence | Explanation / finding ID |
|---|---|---|---|---|
| P-01 Reviewer independence / provenance | | | | |
| P-02 Backend-bound attestation | | | | |
| P-03 COMMIT uncertainty / failover | | | | |
| P-04 Target identity / clone / restore | | | | |
| P-05 Model A owner privilege | | | | |
| P-06 Model B SECURITY DEFINER | | | | |
| P-07 Journal drift surface | | | | |
| P-08 Journal verification TOCTOU | | | | |
| P-09 Audit event integrity / idempotency | | | | |
| P-10 Execution-hold authority | | | | |
| P-11 Approval replay / binding | | | | |
| P-12 Lock / index operational impact | | | | |
| P-13 Timeout / cancellation enforcement | | | | |

## 8. Mandatory domain results

| Domain | Result and evidence class | Exact evidence | Findings | Remaining proof required |
|---|---|---|---|---|
| 1. Target identity / backend binding | | | | |
| 2. COMMIT uncertainty / HA / fencing | | | | |
| 3. Restore / clone identity | | | | |
| 4. DDL privilege model | | | | |
| 5. SECURITY DEFINER hardening | | | | |
| 6. Journal / bootstrap integrity | | | | |
| 7. TOCTOU / DDL-journal atomicity | | | | |
| 8. External audit / ACK / cursor / recovery | | | | |
| 9. Execution hold / enforcement / release | | | | |
| 10. Approval / separation of duties | | | | |
| 11. Locking / index / operational impact | | | | |
| 12. Timeout / version / cancellation evidence | | | | |

For each domain state explicitly which claims are documentary, implemented in contract code, independently tested, or operationally proven. Record unresolved contradictions across B-02, B-03, F-11 and B-08.2.x.

## 9. Adversarial test matrix and independent experiments

| Test ID | Scenario | PG16 | PG17 | Code-only result | Platform result | Evidence reference | Status / notes |
|---|---|---|---|---|---|---|---|
| T-01…T-25 | Prior matrix scenarios | | | | | | |
| SD-* | SECURITY DEFINER / privilege abuse | | | | | | |
| JR-* | Journal drift / TOCTOU / atomicity | | | | | | |
| TA-* | Target / backend attestation | | | | | | |
| AU-* | Audit / ACK / cursor / recovery | | | | | | |
| HA-* | HA / fencing / uncertain COMMIT | | | | | | |
| TO-* | Timeout / concurrency / operational impact | | | | | | |
| EH-* | Execution hold / release / race | | | | | | |

For each NOT RUN test: reason, missing evidence, risk, and blocked gate. Record exact commands, outputs, dependency versions, database build, setup and cleanup. A paper review is not a test pass.

## 10. Gate assessment

| Gate | Verdict | Blocking findings | Conditions / owner / due date | Required evidence |
|---|---|---|---|---|
| G0 Documentation baseline | | | | |
| G1 B-08 implementation authorization | | | | |
| G2 Local disposable implementation tests | | | | |
| G3 Staging readiness | | | | |
| G4 Production readiness / execution | | | | |

State explicitly that passing one gate does not imply the next. Any unresolved Critical/High finding blocks G1. G3/G4 require a separate platform-specific review and explicit authorization.

## 11. Residual risk register

| Risk | Likelihood | Impact | Owner | Mitigation | Acceptance authority | Review date |
|---|---|---|---|---|---|---|

## 12. Re-review and addenda

- Findings requiring targeted re-review:
- Changes requiring full re-review:
- Exact new baseline commit/blob identities:
- Tests that must be repeated:
- Required independent sign-offs:
- Addendum identifier, date and immutable source references:
- Confirmation original report remains unchanged:

## 13. Reviewer attestation

I confirm that:
- I reviewed the exact source revisions recorded above or documented an explicitly authorized re-baseline.
- I disclosed conflicts and prior contributions.
- I did not represent unrun tests, mocks, CI success, or unavailable platform evidence as verified.
- My verdict applies only to the named gate and evidence scope.
- I distinguished documentation, contract code, independent tests and operational evidence.
- This report does not authorize implementation, project database access, credential provisioning, staging/production operations or deployment.

Reviewer signature / attributable identity:  
Date:
