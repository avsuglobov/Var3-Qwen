# PR #121 — consolidated remediation and acceptance plan

**PR:** https://github.com/avsuglobov/Var3-Qwen/pull/121  
**Branch:** `architecture/w2-1-1d-e-f06-f02-implementation`  
**Baseline HEAD at plan creation:** `4590fd461632e88711be5a3d3d11dcc473aa81d2`  
**Base:** `main` at W-2.1.1c merge `21fa8378b85b70593cf24cef5025c9e8a008834c`  
**Plan status:** ACTIVE — ordinary SaaS merge gates are separated from critical-operation enablement gates. This policy supersedes earlier blanket merge/W-3.1 blockers below.

This file is the controlling execution record for the combined W-2.1.1d/e, F-06 and F-02 remediation. All implementation blocks remain in PR #121. Ordinary SaaS work may proceed under the owner-approved fast-track policy. Do not merge until the ordinary-SaaS merge gates in the authoritative disposition at the end of this document are satisfied. Critical-operation infrastructure is a separate enablement gate and does not by itself block ordinary SaaS merge.

## 1. Guardrails

1. Preserve the accepted W-2.1.1c dependency and W-1 security contract.
2. Do not modify W-1 `migrate.py`, TC-0101…TC-0108, `migration.schema_migrations`, or the accepted W-2.1.1a adapter unless a separately reviewed compatibility change is unavoidable and explicitly recorded.
3. `aiws_migrator` remains NOLOGIN and is never granted to the runner as a membership.
4. No superuser execution is permitted for the corrective operation itself. A DBA/superuser may perform only the separately versioned bootstrap and owner-controlled credential setup.
5. The runner must have no direct target-table DDL/DML, journal mutation, owner membership, or arbitrary SQL capability.
6. All target operations remain fail-closed. No staging/production execution, credential provisioning, or deployment is authorized by this plan.
7. Preserve user changes and existing branch history. Never force-push, rewrite history, or merge without explicit final acceptance.
8. CI PASS is necessary but not sufficient. Queued, skipped, unavailable, or in-progress checks are not PASS.
9. Independent review and real-host rehearsal must be reported as external gates; repository code cannot self-certify them.

## 2. Remediation blocks

### Block A — roles, ownership, bootstrap, independent audit and execution hold

**Status:** IN PROGRESS  
**Current progress (2026-12-21):** A0 baseline reconciliation complete; A1 Model B role/ownership decision recorded in `OFQ1_B03_MODEL_B_IMPLEMENTATION_DECISION.md`; A2 cluster-level runner-role bootstrap, per-database journal bootstrap and a PG16/PG17 integration suite have been added to the matrix but have NOT YET RUN on this PR head. A fail-closed guard now prevents the local Ubuntu attestor from calling the mutating function while approval/external-audit/hold providers are absent. A3 concrete external provider is not selected and remains DENY. A4 is pending.  
**Audit findings:** Claude H-09, H-10, H-12; Qwen ownership/bootstrap/audit findings; B-02/B-03.

Implementation stages:

- **A0 — live baseline and source reconciliation:** inspect PR #121 head, W-1 role contract, current B-02/B-03/B-08 decisions, CI and review state. Record exact SHAs and conflicts.  
  **Exit:** exact baseline and protected invariants documented.
- **A1 — role/ownership decision and fixed routine:** retain `aiws_migrator` as NOLOGIN owner of `app.actor_context_keys`; install one fixed allowlisted SECURITY DEFINER routine owned by that role. `ofq1_runner` remains a non-member LOGIN principal with no direct table/journal privileges. The routine pins `search_path=pg_catalog`, verifies `session_user=ofq1_runner` and `current_user=aiws_migrator`, checks the W-1/journal owners, locks the TAC table, validates the one-key invariant and performs only the fixed index DDL plus journal write. Installer deliberately withholds EXECUTE from PUBLIC and `ofq1_runner`; a temporary grant is used only inside disposable integration tests. No ownership transfer of W-1 objects.  
  **Exit:** routine installation and PG16/PG17 adversarial execution tests pass; EXECUTE remains withheld until A3 is independently accepted.
- **A2 — physical bootstrap:** make the separately versioned bootstrap create/verify the `ops` schema and journal with explicit owner, constraints, ACL and safe default privileges. Missing/drifted objects are a hard stop; no runner self-heal. Runner receives no direct journal mutation privileges. Bootstrap must reject execution by the operational runner and must not silently adopt pre-existing objects.  
  **Exit:** execute the exact checked-in bootstrap after the normal migrations on clean disposable PG16/PG17; verify ownership, schema/table shape, all table/column ACLs, PUBLIC grants, RLS, triggers, rules, inheritance/partitioning and role membership.
- **A3 — provider-neutral audit and internal execution gate:** retain Var3-Qwen ownership of authorization/policy evaluation and the deny-by-default execution gate; connect the gate to mandatory external audit interfaces for durable INTENT, STARTED and terminal outcome acknowledgements, idempotent event identity, sequence/chain continuity and reconciliation. The gate/hold state must be protected from the DB runner and ordinary application principals. Missing provider, invalid ACK, lost ACK or uncertain COMMIT must retain HOLD and return UNKNOWN/STOP. A local file/SQLite/PostgreSQL journal is not an independent append-only provider. Until a real provider and trust domain are selected and independently reviewed, critical-operation adapters remain deny-by-default and operational F-06 remains blocked.  
  **Exit:** provider-neutral contracts and negative tests; a concrete external audit provider is accepted only with authenticated durable ACKs, tamper evidence, retention/recovery evidence and independent review. The internal execution gate must have separately tested hold acquisition, retention and authorized release.
- **A4 — Block A acceptance:** PG16/PG17 role/bootstrap/routine tests, exact SQL execution evidence, independent security review of the SECURITY DEFINER function/role graph, and external audit/hold integration.  
  **Exit:** all code-level A gates PASS; external B-03 gate separately marked ACCEPTED or BLOCKED, never inferred.

### Block B — Transactional Core invariants and crash recovery

**Status:** NOT STARTED  
**Audit findings:** Claude H-04…H-08, M-04; Qwen rotation/recovery findings.

Implementation stages:

- **B0 — catalog invariants:** exact single-column index validation (`indnkeyatts=1`, `indnatts=1`, expected `indkey`, opclass/access method/predicate/definition); count active keys on every path including idempotent return.
- **B1 — target and journal preflight:** complete owner/ACL checks including column ACLs, RLS/FORCE RLS, triggers, rules, partitions/inheritance and unexpected dependencies; recheck under the agreed lock.
- **B2 — rotation recovery:** one lock discipline for rotate/recover/revoke; reconcile at CLI entry; no deletion of a stage on ambiguous outcome; prove transaction outcome after disconnect/COMMIT uncertainty.
- **B3 — revoke state machine:** idempotent emergency revoke, safe recovery from stage files and post-COMMIT crashes, fail-closed keyring handling; no dependency on a valid active keyring to revoke a compromised key.
- **B4 — adversarial crash/race matrix:** PG16/PG17 process kill before/after COMMIT, lost ACK, concurrent recover/rotate/revoke, lock timeout, malformed/corrupt stage, and no secret leakage.
- **B5 — acceptance:** exact-head CI and independent review of recovery protocol.

### Block C — F-02 provider-neutral Ubuntu Server attestor

**Status:** NOT STARTED  
**Audit findings:** Claude H-01…H-03, M-01…M-03, M-05; Qwen F-02/challenge/replay findings.

Implementation stages:

- **C0 — enrollment contract:** registry binds logical target, host enrollment incarnation, expected PostgreSQL cluster/database/login identity, TLS hostname/CA, endpoint and allowed environment. Machine-id format or caller-supplied identity alone is not proof.
- **C1 — live connection proof:** fix psycopg TLS inspection using the supported connection API; pin supported dependency versions; attest and mutate on the exact same live connection. Reject reconnect, endpoint redirect, proxy/pooler and mismatched cluster.
- **C2 — challenge/replay:** challenge authority must be independent of the process consuming it, durable, atomic and one-use across restart/failover. A local self-issued challenge or a SELECT that merely echoes a string is not proof.
- **C3 — host hardening:** root-owned path components and files, symlink/TOCTOU protections, bounded endpoints, safe systemd one-shot behavior, no automatic DDL agent activation at boot.
- **C4 — integration matrix:** real TLS PostgreSQL 16/17 tests for connection swap, replay, expiry, TLS mismatch, clone/restore, endpoint redirect, restart and reconnect.
- **C5 — Ubuntu rehearsal:** reproducible install/rehearsal procedure and sanitized evidence from the owner's actual Ubuntu Server. Until performed, mark NOT RUN / BLOCKED.
- **C6 — acceptance:** independent PostgreSQL/platform-security review; F-02 remains OPEN until accepted.

### Block D — TAC-09, CI, evidence and final acceptance

**Status:** NOT STARTED  
**Audit findings:** Claude H-11, M-05, L-01…L-03 and exact-head acceptance gaps.

Implementation stages:

- **D0 — scanner hardening:** manifest of required artifact categories; decode or explicitly reject unsupported encodings/compression/containers; handle symlinks, empty files, nested archives, base64/gzip/UTF-16 and colon/newline formats; align scanner size limits with key policy.
- **D1 — provenance and coverage:** require run roots, run ID, ownership and artifact manifest; distinguish verified from NOT VERIFIED for argv/env/keyring sources; scan actual generated matrix artifacts, not only synthetic strings.
- **D2 — documentation consistency:** reconcile PR status, branch state, attestor claims, CLI messages and deployment boundaries.
- **D3 — exact-head acceptance:** all required workflows complete on the final PR HEAD; inspect job logs and artifacts; no skipped/unavailable tests counted as PASS.
- **D4 — independent review:** obtain fresh Qwen/Claude or equivalent independent review against the final exact HEAD; all HIGH findings closed and no unresolved critical/high blocker.
- **D5 — critical-operation enablement gate:** Ubuntu/F-02 rehearsal evidence, B-01/B-02/B-03 evidence, external audit/hold provider, server-side authorization/permit/audit composition and independent operational review. This gate controls critical-operation enablement only; it is not a blanket prerequisite for ordinary SaaS merge or W-3.1.

## 3. Separate acceptance gates — authoritative policy

### 3.1 Ordinary SaaS merge gate

PR #121 may be merged for ordinary SaaS development only when all of the following are true:

- The final PR HEAD has all applicable required CI checks completed successfully; skipped/unavailable checks are recorded as NOT APPLICABLE or NOT RUN, never PASS.
- No unresolved Critical/High finding remains in code that is reachable in ordinary SaaS mode.
- Model B and the OFQ-1 critical path remain fail-closed: `EXECUTE` is withheld from PUBLIC and `ofq1_runner`; no alternate CLI/import/direct-SQL path can perform the corrective operation.
- W-1 and accepted W-2.1.1c contracts remain unchanged.
- The PR description and this plan agree with the actual branch state and evidence.
- The project owner gives final merge acceptance.

A fresh independent audit is not a blanket prerequisite to ordinary SaaS work. Existing independent audit findings must be dispositioned against their actual reviewed SHA; any unresolved finding affecting reachable ordinary SaaS code remains a merge blocker. A report that rejected operational critical execution solely because independent audit/hold infrastructure was absent is not, by itself, a rejection of ordinary SaaS merge while that execution path remains disabled.

### 3.2 Critical-operation enablement gate — NOT a merge gate

The following remain mandatory before any operational OFQ-1 corrective execution, runner EXECUTE grant, staging/production target enrollment, or critical DDL:

- a separately controlled append-only/WORM audit provider;
- independently controlled execution-hold authority and authenticated release;
- server-side composition of authorization, one-time permit, audit INTENT/terminal ACK and hold enforcement;
- independent review of the complete current trust boundary;
- adversarial tests for replay, provider outage, lost ACK and uncertain COMMIT;
- explicit operational rehearsal and owner authorization.

Until then, critical execution remains DENY-BY-DEFAULT / DISABLED. No local journal, hash chain, SQLite, CI fixture, synthetic ACK or Python-only gate substitutes for the external trust boundary.

### 3.3 Evidence-only items and deferred acceptance

- Real CI artifact provenance (Block D/D1) must not be claimed complete from synthetic scanner tests. It remains a distinct evidence-coverage item. It blocks a claim of full TAC-09 evidence acceptance; it blocks PR merge only if the final PR continues to claim TAC-09 real-artifact provenance as delivered. The PR must either complete the real workflow-to-manifest binding or explicitly scope that part as deferred and keep the scanner fail-closed.
- Ubuntu Server startup reported by the owner is evidence that a server was started; it must not be relabeled “NOT RUN”. It is not automatically equivalent to a complete F-02 attestor rehearsal. Map the supplied run output to the rehearsal checklist and mark each demonstrated step PASS; only genuinely missing steps remain OPEN. Do not repeat demonstrated steps.
- An independent audit is evidence tied to the exact SHA it reviewed. Findings corrected after that SHA are closed only to the extent supported by the correction diff and exact-head regression tests; do not describe an old-SHA report as a fresh review of HEAD.

## 4. Baseline snapshot

At plan creation, GitHub reported PR #121 OPEN, not merged, head `4590fd461632e88711be5a3d3d11dcc473aa81d2`, base `main` at `21fa8378b85b70593cf24cef5025c9e8a008834c`, 20 changed files, no submitted reviews, no review threads and no PR comments. The 14 PR workflow runs returned for that exact head were completed with conclusion `success`. These CI results do not override the two independent audit REJECT decisions and do not constitute operational acceptance.

## 5. Change log

- 2026-12-21 — created consolidated A–D remediation and acceptance plan in PR #121. Block A is active. Blocks B–D are pending. PR merge and W-3.1 remain blocked.
- 2026-12-21 — Block A implementation started: selected Model B owner contract documented without changing W-1; added separate runner-role and journal bootstrap SQL, adversarial PG16/PG17 bootstrap tests and CI wiring; blocked the local-attestor mutation bypass until external trust gates are connected. Exact-head CI and runtime SQL tests are pending.


### Block A CI failure analysis — 2026-12-21

The first exact-head PG16/PG17 run of the new bootstrap integration suite failed before executing the database bootstrap. Both jobs raised `psycopg.errors.UndefinedObject: role "aiws_migrator" does not exist` at the test fixture statement creating schema `app`. The disposable matrix cluster does not run W-1 migrations before this standalone suite, while the suite had assumed that the W-1 owner role already existed. This is a test-fixture orchestration defect, not evidence that the production W-1 role is absent.

Correction committed in the same PR:
- The isolated integration suite now refuses to adopt a pre-existing `aiws_migrator`, creates a minimal NOLOGIN/non-privileged W-1 owner fixture in its disposable cluster, and removes it only after the uniquely marked test database has been dropped and the fixture attributes are rechecked.
- The database bootstrap now verifies that `aiws_migrator` has neither role memberships nor members, matching the documented W-1 contract.

Correction HEAD: `85308abad6805ed3f66d7d7f9f6e62ee7fa74769`. A new provisioning matrix run was triggered and was QUEUED at the time of this note. The fix is therefore submitted but not yet verified; Block A remains OPEN.


### Block A implementation update — Model B routine (2026-12-21)

- Added `infra/txcore/ofq1_corrective_routine_install.sql`: a fixed allowlisted SECURITY DEFINER routine owned by `aiws_migrator`, pinned to `search_path=pg_catalog`, checking the authenticated runner/definer identities and performing only the OFQ-1 partial unique index plus journal write in one transaction.
- The installer explicitly revokes EXECUTE from PUBLIC and `ofq1_runner`; it does not grant runner execution. This is intentional: no operational call is possible until the independent approval/audit/hold trust boundary is implemented and accepted.
- Extended `ofq1_bootstrap_tests.py` to install the exact checked-in routine on disposable PG16/PG17 clusters, inspect owner/SECURITY DEFINER/search_path/ACL, temporarily grant EXECUTE only inside the isolated test database, verify the authenticated session/definer identities and journal attribution, test APPLIED/ALREADY_APPLIED behavior, and revoke the temporary grant.
- Static selftest now verifies the critical Model B guards and rejects an installer that grants runner EXECUTE.
- These are implementation and test additions only. Exact-head CI has not yet run for this update; no local PostgreSQL runtime execution is claimed. Independent review remains required before acceptance.
- A3 remains blocked: no external append-only audit provider or independently controlled execution-hold authority has been selected or wired. No local SQLite/file substitute will be represented as an independent provider.


### Accepted hybrid SaaS / independent-audit architecture — 2026-12-21

The project owner accepted the decision recorded in `docs/architecture/HYBRID_SAAS_INDEPENDENT_AUDIT_DECISION.md`.

- Core SaaS capabilities, authorization/policy evaluation and the deny-by-default execution gate remain under Var3-Qwen control.
- Critical-operation audit uses a provider-neutral adapter to a separately controlled external append-only audit system; no vendor is selected now.
- Ordinary SaaS operations must not depend on the external critical-operation provider.
- Critical administrative operations remain disabled when the provider, authorization decision, hold state or durable acknowledgement is unavailable or uncertain.
- No local file/SQLite/PostgreSQL journal is represented as independent audit.
- The current routine continues to withhold EXECUTE from PUBLIC and `ofq1_runner`. This architecture decision does not authorize operational execution.
- Implement provider-neutral contracts and negative tests first; provider procurement/configuration and operational enablement are later gates.



### Hybrid architecture implementation inventory — 2026-12-21

The accepted hybrid architecture reuses and formalizes existing contract-layer work rather than creating duplicate abstractions:

- `infra/txcore/ofq1_trust_contracts.py`: typed contracts for target attestation, one-time approval, external audit ACKs, execution hold, trusted key registry, atomic nonce reservation and journal verification; includes deny-by-default adapters where no production trust service is configured.
- `infra/txcore/ofq1_audit_provider_recovery.py` and its tests: signed provider lookup receipt and uncertain append recovery contract.
- `infra/txcore/ofq1_audit_cursor.py`, cursor recovery/orchestration modules and tests: signed cursor, sequence/chain continuity and one-shot CAS/reconciliation contracts.
- `infra/txcore/ofq1_execution_gate.py` and tests: pure fail-closed lifecycle state machine; it performs no I/O and is not itself a provider or an operational hold service.
- These modules are contract/state-machine code only. There is no selected external audit vendor, production provider adapter, or end-to-end integration into the PostgreSQL SECURITY DEFINER call path. The current routine still withholds runner EXECUTE.

This inventory is not acceptance evidence. It identifies the code already present so subsequent implementation can focus on the missing composition, adapter boundaries and adversarial integration tests without duplicating existing protocols.



### Consolidated remediation pass A1–A4 — 2026-12-21

Implementation changes submitted to this PR branch:

- **A1 / DEF-01:** the accepted hybrid architecture remains provider-neutral. Existing trust contracts and deny-by-default adapters are retained; no vendor or independently controlled hold service has been selected. The SECURITY DEFINER installer still withholds EXECUTE from PUBLIC and `ofq1_runner`, and the local host-proof mutation path remains STOP. This prevents current operational use but does **not** close the server-side permit/audit/hold integration finding. A1 remains OPEN and requires a separately controlled provider/hold integration plus independent review before any EXECUTE grant.
- **A2 / DEF-02 and DEF-03:** the routine now rechecks runner LOGIN/attribute restrictions and both directions of role membership on every invocation. It also checks column-level ACLs on `app.actor_context_keys`; the database bootstrap verifies the same target-table column ACL boundary. Disposable PG16/PG17 tests now inject a column-only grant and a post-bootstrap role-membership drift and require the routine to reject both before mutation.
- **A3 / DEF-04:** adversarial coverage was extended for the two newly identified runtime privilege-drift cases. This is not yet the complete required adversarial matrix: hostile search_path/temp objects, malformed/replayed inputs, dependency drift, concurrency/lock timeout, rollback atomicity and lost-ACK/uncertain-COMMIT integrated scenarios remain acceptance work.
- **A4 / DEF-05 and TAC-09:** Python index preflight now checks key/attribute counts, actual key attribute, access method and operator class to match the SQL routine. TAC-09 now scans bounded raw, UTF-16-with-BOM, base64-token and gzip-decoded views; unit cases cover base64, gzip and UTF-16 secret exposure. ZIP/nested archive traversal, broader encoding coverage, real matrix artifact provenance and complete artifact manifest remain open.

Exact implementation commits (same PR branch): `1c9b1256856eb254152a18f213007ec2b056b9de`, `6766e1c7185d2047cf904732d36baab661db214e`, `09f6f28f4d7ad518feeac2723208ab88056f1aca`, `c6a529c206ac5856d842ab0c592559d01b0eedff`, `8f3e4624922a746d9334b53dc651a64f9e33a421`, `b1ccbed5dd6961934f76aa5b7c455deef9fdfd2e`.

The exact-head PG16/PG17 provisioning matrix, TAC-09 static workflow, CI and supporting contract workflows have been triggered for the resulting code head. At the time of this note they are queued; none is counted as PASS. No local PostgreSQL execution, Ubuntu Server rehearsal, staging/production operation, runner credential setup or EXECUTE grant was performed.

**Acceptance state:** A2/A4 code corrections are submitted, not yet CI-verified; A3 adversarial coverage is partial; A1 provider/hold composition remains BLOCKED pending implementation and independent review. Blocks A–D and PR #121 remain OPEN; no merge or W-3.1 transition is authorized.


### Block A consolidated closeout pass — 2026-12-21

The following is the authoritative current disposition of Block A and supersedes earlier progress wording where it differs:

- **A0 — COMPLETE (repository baseline):** current PR branch/base and protected W-1/W-2.1.1c invariants have been reconciled and documented.
- **A1 — IMPLEMENTED; latest expanded verification PENDING:** Model B remains unchanged. `aiws_migrator` is NOLOGIN/memberless; `ofq1_runner` is a separate LOGIN/non-member. The fixed SECURITY DEFINER routine checks the authenticated session/definer identities, runner attributes and memberships, target owner and table/column ACL boundary; runner EXECUTE remains withheld. The PG16/PG17 suite now also tests malformed identity, hostile caller search_path/temp shadow tables, lock timeout and atomic rollback when journal insertion fails. Workflow `50774608423` is queued for commit `61ae32cfaadaafc429806841cf26ef34c1f8910d`.
- **A2 — IMPLEMENTED; prior matrix verified, latest expanded suite PENDING:** cluster-level runner role and per-database journal bootstrap are separate, DBA-only and no-adoption. Owner, role membership, effective table privileges and column ACL boundaries are checked. The exact code HEAD `1b1249c598f5878a4cff895e7b344e45bb87ef7d` had successful PG16/PG17 workflow evidence; new tests must complete on the current code commit before this pass is accepted.
- **A3 — PHASE 0 IMPLEMENTED; PHASE 1 BLOCKED:** typed provider-neutral contracts, signed acknowledgement/cursor/recovery primitives, one-time approval primitives and the pure fail-closed execution lifecycle gate are present and their dedicated workflow passed on code HEAD `1b1249c598f5878a4cff895e7b344e45bb87ef7d`. No real external append-only/WORM audit provider or production execution-hold authority is connected; no integrated server-side permit/audit/hold verification exists. This is the explicitly accepted project constraint, not a local code defect to paper over. A3 cannot be called operationally closed until the provider and hold authority are separately selected, provisioned and independently reviewed.
- **A4 — CODE TESTS PARTIAL; EXTERNAL ACCEPTANCE BLOCKED:** code-level checks are wired and prior exact-code-head CI passed, but the latest expanded PG16/PG17 run is pending. Independent security review and actual Ubuntu Server rehearsal have not been performed. The block cannot be globally accepted without them.

No local hash chain, SQLite, PostgreSQL journal, CI fixture, synthetic ACK or Python-only gate is to be represented as independent external trust infrastructure. Critical operations remain disabled and `EXECUTE` remains withheld. No staging/production connection, target enrollment, credentials, deployment or DDL is authorized.


### Expanded A1/A2 test correction — 2026-12-21

The first expanded PG16/PG17 run `50774608423` passed the hostile search_path/temp-table test, malformed target identity rejection and lock-timeout test, but exposed a test-order defect in the atomic rollback case: the rollback injection ran after the routine had already created the index, so the routine correctly stopped at the existing-index/journal mismatch guard (`P0001`) before reaching the injected journal constraint. The test did not demonstrate the intended DDL+journal atomic rollback.

Corrected by moving the forced journal-failure scenario before the first successful operation. The test now creates a NOT VALID check constraint that rejects new SUCCEEDED journal rows, invokes the routine while the target index is still absent, expects SQLSTATE `23514`, and verifies that the attempted index creation was rolled back and no journal row was written. The constraint is then removed before the normal APPLIED/ALREADY_APPLIED tests.

Correction commit: `74ffac63afb59897188262bd27492bf701fe65ce`. New PG16/PG17 workflow run: `50774850958`, QUEUED at this documentation update. The earlier failed run is retained as historical evidence; it is not counted as a pass. Block A1/A2 expanded verification remains pending until the corrected run completes successfully.


## Owner-approved fast-track policy — 2026-12-21

The project owner approved a two-mode delivery policy to avoid blocking ordinary SaaS progress on external critical-operation infrastructure.

1. **Ordinary SaaS mode:** continue tenant isolation, RBAC, API, subscriptions, AI usage accounting, queues, ordinary administration and extension foundations under normal security controls. These workflows must not depend on the critical-operation audit provider.
2. **Critical execution mode:** remain DENY-BY-DEFAULT / DISABLED. No operational EXECUTE, corrective DDL, or host-proof mutation path until external append-only/WORM audit, independently controlled execution hold, server-side authorization/permit/audit composition and independent review are complete.

Test audit/hold adapters may be used only as explicitly NON_PRODUCTION fixtures. They are not independent trust infrastructure.

### Exact expanded PG16/PG17 verification

Workflow [50774850958](https://github.com/avsuglobov/Var3-Qwen/actions/runs/50774850958) completed SUCCESS; all five jobs passed, including PostgreSQL 16, PostgreSQL 17, W-1.1a regression, static guards and PB-49 scenario parity. The workflow tested code commit `74ffac63afb59897188262bd27492bf701fe65ce`. PR branch HEAD after the documentation-only update is `cdd4c6b58a08c34cf9058375266b3e00ccdfe686`.

This is evidence for the corrected A1/A2 expanded matrix only. It does not replace independent security review, Ubuntu Server rehearsal, external trust-provider integration or owner acceptance of the complete PR.

### Fast-track exit sequence

- Finish remaining repository-verifiable adversarial and scanner/evidence gaps.
- Produce one exact-HEAD evidence bundle and reconcile all workflow results.
- Obtain independent review of the exact PR HEAD and the complete SECURITY DEFINER/role/execution trust boundary.
- Keep provider/hold Phase 1 as a separately tracked prerequisite to critical-operation enablement; it is not a prerequisite for ordinary SaaS development.
- Do not merge PR #121 or start W-3.1 until the controlling global acceptance criteria and owner approval are satisfied.


## 15. Exact-HEAD CI and plan refresh — 2026-12-21

Live GitHub verification was performed against PR #121 HEAD `1606c1a6be579c6e60f3e91779725f021dd2fdb0`, base `main` at `21fa8378b85b70593cf24cef5025c9e8a008834c`.

- PR state: OPEN, unmerged; main is unchanged.
- Applicable pull-request workflow runs for this exact HEAD: **11 completed / 11 SUCCESS**.
- Check runs for this exact HEAD: **22 completed / 22 SUCCESS**.
- The successful checks include general CI (quality/tests/PostgreSQL/eval:ai/production build and E2E security), W-2.1.1a and W-2.1.1b provisioning matrices, PostgreSQL 16 and 17 acceptance, W-1.1a regression, PB-49 parity, TAC-09/index-validator acceptance, OFQ-1 Phase 0 trust/execution-gate contracts, audit-provider recovery, authenticated audit cursor, FOUND ACK recovery/orchestration, and Transactional Core security drift checks.
- The four unrelated W-0.1/W-1 workflows scoped by the recent path-filter change did not run for this Block A-only PR change. They are **NOT APPLICABLE / NOT RUN**, not PASS. Their push/manual triggers and path-specific PR triggers remain available. No test source files were deleted or weakened.

### Updated Block A disposition

- **A0 — COMPLETE.**
- **A1 — IMPLEMENTATION AND EXPANDED PG16/PG17 VERIFICATION PASS** on the exact current PR HEAD's applicable CI. Model B remains unchanged; operational runner EXECUTE remains withheld. Independent security review is still required.
- **A2 — IMPLEMENTATION AND PG16/PG17 BOOTSTRAP/PRIVILEGE VERIFICATION PASS** on the exact current PR HEAD's applicable CI. No production/staging bootstrap or DDL was performed.
- **A3 — PHASE 0 PASS; PHASE 1 BLOCKED BY EXTERNAL DEPENDENCIES.** Contract/state-machine CI is green. No independent append-only/WORM provider or independently controlled production hold authority is connected; server-side authorization/permit/audit/hold composition is not accepted. Do not describe A3 as operationally closed.
- **A4 — REPOSITORY CI PASS; EXTERNAL ACCEPTANCE OPEN.** Applicable code-level checks are green on exact HEAD. Independent security audit and practical Ubuntu Server rehearsal are being prepared/performed separately; neither is proven by CI.

### Next work, updated from the exact-HEAD evidence

1. Continue independent security audit against this exact HEAD; record findings and retest any resulting code changes on the new exact HEAD.
2. Continue isolated Ubuntu Server VM preparation and rehearsal; preserve sanitized runtime evidence.
3. Close any remaining repository-verifiable findings from the auditor's report. Do not rerun unrelated W-0.1/W-1 suites unless their owned paths change or a manual run is needed.
4. Keep external audit-provider and production hold Phase 1 as a separately tracked prerequisite to critical-operation enablement, not a blocker to ordinary SaaS development.
5. Keep PR #121 open/unmerged and do not start W-3.1 until the controlling global exit criteria and owner acceptance are satisfied.

This exact-HEAD CI result is necessary evidence, not independent security acceptance, Ubuntu rehearsal evidence, external trust-provider integration, or permission to grant EXECUTE or perform critical operations.


### TAC-09 bounded-decoder hardening — implementation submitted, tests intentionally deferred

The current scanner previously stopped decoding silently when it reached its maximum view count or decode depth. That could turn an artifact containing a supported but excessively nested/large set of encoded payloads into a false clean result. The scanner now fails closed with explicit `AuditError` reasons when either bound is exhausted.

- Added explicit `MAX_DECODE_DEPTH` and `MAX_DECODE_VIEWS` limits; reaching either limit while additional supported payloads remain is a scan failure, never PASS.
- Keyring and artifact reads now use `O_NOFOLLOW` where supported and validate the opened file descriptor with `fstat`, removing the prior lstat/read path race for the final path component.
- Added adversarial unit cases for nested base64 beyond the depth limit, view-count exhaustion, and symlink keyring/artifact paths.
- Code commits: `aea42e4d408d195db76de1401ffb6feb3cd46716` and `d76ba6cd55310835bbe48b71e63564d74440466a`.
- Tests have deliberately **not yet been run**, per the requested sequence: finish the entire implementation/documentation block first, then launch verification once against the resulting code head.

Scope limitation: this closes only the bounded-decoder exhaustion and final-component symlink-read gap. It does not implement ZIP/nested archive traversal, a complete required-artifact manifest, real CI artifact provenance, or full D0/D1 acceptance. Parent-directory path trust still depends on the caller's controlled run-root and artifact-path policy. No production credentials, staging/production resources, deployment, or critical-operation execution are involved.


### Block D implementation update — TAC-09 manifest/provenance hardening

Code commit `aed5295f99a52fd2a616f7be3e374c9ed3bc00f6` adds a strict manifest contract and required artifact category set (workflow logs, test reports, PostgreSQL 16 matrix, PostgreSQL 17 matrix, security E2E and build outputs). It binds each listed artifact to a SHA-256 digest, byte size, owner UID and path beneath a trusted absolute run root; run ID/attempt are validated and compared with `GITHUB_RUN_ID` when available. Missing/duplicate categories, path escapes, metadata mismatch, unsupported source-verification claims and CLI/manifest disagreement fail closed. argv/env/keyring are explicitly `NOT_VERIFIED`.

The scanner rejects empty files and recognized unsupported archive/container formats rather than returning clean; gzip single-member, BOM-marked UTF-16 and bounded base64 remain supported. The manifest parser and these failure cases have unit tests, but tests are not yet run for this commit.

**D0 disposition:** implementation now explicitly rejects recognized unsupported containers and empty artifacts; this is not a general archive decoder. Unknown binary/container formats outside the signature denylist remain a coverage limitation and must not be described as fully decoded.

**D1 disposition:** manifest validation and artifact metadata binding are implemented. Real provenance remains OPEN: the separate PG16/PG17 matrix, E2E and build workflows have not yet been wired to publish a common manifest and the scanner has not yet been run against their actual downloaded artifacts. argv/env/keyring remain NOT VERIFIED. Parent-directory trust policy remains open.

No `docs/owner/` file is changed. No staging/production action, secret provisioning, deployment, operational EXECUTE grant or critical operation is authorized.

## 20. Authoritative disposition — code HEAD 4930f334 — 2026-12-21

This section supersedes earlier status statements in this file that say “do not start W-3.1”, make all external gates mandatory for merge, describe the latest CI as pending, or state that no Ubuntu Server startup was reported.

**GitHub snapshot**
- PR #121 is OPEN, unmerged, base `main`, head `4930f33407d0897f52fef4ce5d8314fe7abe8bec`; GitHub reports `mergeable=true`.
- The live check-runs endpoint for that HEAD returned **27/27 completed SUCCESS**. This includes the latest general CI, PG16/PG17 provisioning acceptance, W-1.1a regression, PB-49 parity, TAC-09 scanner safety, OFQ-1 contract/recovery and security drift checks.
- No submitted GitHub review and no review comments are currently recorded on PR #121. The owner’s final merge acceptance is therefore still outstanding.
- `main` was not changed by this documentation reconciliation.
- The acceptance-plan and status reconciliation are documentation-only commits; they do not change the tested code. Current documentation HEAD is `aab3e09ce4bd54df95e1beefce8317e995a4b8e9`. On that documentation HEAD, GitHub has started a fresh 21-check PR set: at the last live snapshot 1 SUCCESS, 15 IN_PROGRESS and 5 QUEUED, with no failures. Do not call the documentation HEAD fully green until those checks finish.

**Independent audit evidence and disposition**
- An independent report recorded `AUDIT PASSED WITH FINDINGS` against historical code HEAD `1606c1a6be579c6e60f3e91779725f021dd2fdb0`, with findings F-01–F-07. It is not a review of current HEAD.
- A separate Block A report recorded `REJECT` against `fa7919172125cd4ea1368287cd8777534bab5438` with DEF-01 (external audit/hold trust boundary absent), DEF-02 (catalog-value validation defect) and DEF-03 (CI status stale at report time).
- DEF-02 was corrected in the routine installer and static assertions; later exact-code PG16/PG17 CI and the current 27/27 check-runs provide regression evidence. DEF-03 is superseded by subsequent successful CI. DEF-01 remains true for critical-operation enablement, but is not a merge blocker for ordinary SaaS while operational EXECUTE remains withheld and the mutation path remains fail-closed.
- Findings F-02–F-05 were addressed in the subsequent implementation work, including TLS inspection, encoding/secret scanning, runtime ACL checks and Python/SQL parity. The exact-head CI is green. Do not represent this as a new independent audit of current HEAD.

**Ubuntu Server evidence**
- The owner reported and supplied a server-startup run. This supersedes blanket statements that no server startup was provided or that the server was simply “NOT RUN”.
- The current repository does not yet contain a sanitized, step-indexed evidence record proving every F-02 attestor rehearsal criterion (installation/configuration of the attestor service, target/session identity binding, TLS/anti-replay behavior, restart/reboot behavior and safe STOP behavior). Therefore record the state as **SERVER STARTUP REPORTED; FULL F-02 REHEARSAL ACCEPTANCE NOT YET ESTABLISHED**.
- Do not ask the owner to repeat the startup or any step already demonstrated. Reconcile the supplied output against the checklist and request/perform only missing evidence. No staging/production access, credentials or corrective DDL are authorized.

**Remaining repository work**
1. **DEF-04 / Model B:** no current failing CI is known. Keep only a specifically identified uncovered adversarial case as OPEN; do not carry forward the old generic “matrix incomplete” statement without naming the missing case and test.
2. **Block D / TAC-09:** manifest parser and scanner tests are implemented and current TAC-09 checks pass. Real artifacts from separate PG16/PG17, E2E and build workflows are not yet bound into one verified run manifest; argv/env/keyring provenance remains NOT_VERIFIED; parent-directory trust policy remains open. Do not claim real-artifact provenance acceptance. Decide and document whether this sub-scope is completed before merge or explicitly deferred with the scanner remaining fail-closed.
3. **Independent exact-HEAD review:** the historical audit reports must remain attached to their reviewed SHAs. A fresh review of current HEAD is required before critical-operation enablement; for ordinary SaaS merge it is required only if an unresolved finding affects code reachable in ordinary mode or the fail-closed guarantee.

**Safety invariants**
- Preserve Model B: `aiws_migrator` remains NOLOGIN/memberless and owner; `ofq1_runner` remains a separate LOGIN and non-member.
- Keep operational `EXECUTE` revoked from PUBLIC and `ofq1_runner`.
- No staging/production bootstrap, credentials, target enrollment, deployment, corrective DDL or critical execution.
- Never modify `docs/owner/` as part of this reconciliation.
- Ordinary SaaS development and W-3.1 may proceed under the accepted fast-track policy.



## 21. Final scope reconciliation — 2026-12-21

This addendum closes the remaining *scope/wording* decisions without claiming evidence that has not been inspected. It supersedes any earlier wording that treats the deferred evidence items as undifferentiated merge blockers.

### Ubuntu Server / F-02 evidence

- The owner-provided Ubuntu Server startup is acknowledged as supplied evidence; it is not “NOT RUN”. The associated evidence package inventory identifies `UBUNTU_INSTALL_REHEARSAL.md`, `UBUNTU_SERVER_ENVIRONMENT.md`, `evidence/log-attestor-rehearsal.txt` and `evidence/log-systemd-and-drift-notes.txt` among its materials.
- The original archive is identified by SHA-256 `79326ef04ede94eecff04088a826f5c0a184edb26a9725a8e99af841a4998d37`. Its binary archive is not present in the PR branch at this reconciliation, and the individual log contents have not been independently mapped here to each F-02 checklist assertion. Therefore the only demonstrated status recorded from the currently inspectable evidence is **Ubuntu Server startup reported**; do not infer full attestor acceptance.
- Keep the precise residual status: **FULL F-02 REHEARSAL ACCEPTANCE NOT ESTABLISHED**. Remaining evidence is limited to the specific attestor assertions not yet evidenced in the inspectable record: target/cluster identity binding, TLS identity on the same live connection, challenge one-use/replay behavior, and service restart/reboot plus safe STOP behavior. No server restart or already-reported startup step is to be repeated merely to recreate evidence. This evidence gap is not a blocker to ordinary SaaS merge while the critical mutation path remains disabled; it remains a hard gate to critical-operation enablement.

### Block D / TAC-09 evidence provenance

- **D0 scanner hardening and manifest parser implementation/tests:** implemented; applicable scanner checks are included in the code-HEAD CI evidence.
- **D1 real workflow-to-manifest provenance:** explicitly **DEFERRED OUT OF PR #121 ACCEPTANCE SCOPE**. The separate PG16/PG17, E2E and build workflow artifacts are not yet bound into a single verified real-run manifest; argv/env/keyring provenance remains `NOT_VERIFIED`; parent-directory trust policy remains an explicit limitation.
- The scanner must remain fail-closed. No “real-artifact provenance verified”, “full TAC-09 evidence acceptance”, or equivalent claim is permitted. Deferred D1 must be completed in a separately scoped evidence/provenance follow-up before relying on TAC-09 as proof of complete CI artifact coverage. This bounded deferral is not a blocker to ordinary SaaS merge because no scanner bypass or false-clean fallback is accepted; it does not relax any critical-operation gate.

### Ordinary SaaS merge disposition

The only remaining ordinary-SaaS merge conditions are: applicable required checks complete successfully for the final PR HEAD; no unresolved Critical/High finding in ordinary-SaaS-reachable code; Model B and the critical OFQ-1 path remain fail-closed; W-1/W-2.1.1c contracts remain intact; documentation matches evidence; and explicit owner merge acceptance. External WORM/hold Phase 1, full F-02 operational rehearsal, and deferred D1 real-artifact provenance are not ordinary-SaaS merge gates under the accepted fast-track policy. They remain gates for their respective critical-operation/evidence claims.

No code, SQL, workflow, role, credential, target enrollment, staging/production resource, deployment or operational permission is changed by this addendum. PR #121 remains open and unmerged.
