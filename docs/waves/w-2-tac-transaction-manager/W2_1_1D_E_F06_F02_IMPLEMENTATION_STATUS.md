# W-2.1.1d/e + F-06 + F-02 — implementation status

**Branch:** `architecture/w2-1-1d-e-f06-f02-implementation`  
**Base:** `main` after W-2.1.1c merge `21fa8378b85b70593cf24cef5025c9e8a008834c`.  
**Status:** implementation candidate; CI and independent acceptance pending. No staging/production access or database operation was performed.

## 1. Dependency and scope

W-2.1.1c is already in `main`. This branch is based directly on that merged main commit; it does not depend on the old stacked PR #113 base. TAC-09 scanner and its static workflow were carried forward.

## 2. W-2.1.1d — executable dev/test rotation and revoke

Implemented in this branch:
- `infra/txcore/tac_rotation.py`: protected two-key stage file, DB/keyring key and TTL parity checks, OFQ-1 index preflight, quiesce/drain gates, retire-first + insert-new in one transaction, postcondition count, commit-ambiguity reconciliation, crash recovery, emergency revoke and fail-closed keyring removal.
- `provision_tac_tool.py`: `--rotate` and `--revoke` CLI paths; explicit `--issuance-quiesced`, `--drain-complete`, and `--drain-seconds`; staging/production remain rejected.
- `tac_rotation_tests.py`: disposable PG16/PG17 tests, including CLI execution, retire-first behavior, SQLSTATE 23505, stage recovery before/after commit, revoke, and concurrent inserts.
- Existing W-2.1.1a adapter and its SQL contract are not modified.

The CLI flags are operator confirmations, not cryptographic proof that every replica has been quiesced. This implementation is limited to disposable/dev/test rehearsal; it is not production-ready orchestration.

## 3. F-06 / OFQ-1 — database-level invariant

Implemented in this branch:
- `ofq1_corrective_wave.py`: fixed allowlisted DDL only; Variant A table lock, duplicate pre-check repeated under lock, transactional partial unique index creation and journal insert, catalog/postcondition verification, exact journal-shape checks, idempotency only when index and journal agree.
- `ofq1_corrective_journal_bootstrap.sql`: separate prerequisite bootstrap. The runner never creates, repairs, or adopts the journal.
- CI fixture applies the wave only to a uniquely named disposable database on the socket-only PG16/PG17 cluster and drops it only after verifying its run-token ownership record.
- Production CLI intentionally exits STOP until the F-02 attestor and B-03 external audit/hold are available.

**F-06 is not yet operationally closed.** CI must pass on both PostgreSQL majors, and the real environment mapping (B-01), bootstrap owner/grants (B-02), and execution/audit trust model (B-03) must be independently accepted before any non-disposable target is eligible. No index was applied to an existing project database.

## 4. F-02 — VPS attestor

The branch contains a provider-neutral local Ubuntu attestor implementation, but it is **not accepted as F-02 proof**. Both independent audits returned REJECT on the audited HEAD and identified defects in TLS inspection, target enrollment binding, challenge/replay semantics and evidence durability. The implementation is retained only as a remediation candidate.

The code must not be used to execute corrective DDL. A fail-closed guard now rejects the host-proof path in `apply_wave` until the reviewed SECURITY DEFINER routine and mandatory approval/external-audit/hold gate are wired. Test-only proof remains restricted to disposable socket-only CI clusters.

F-02 remains HIGH/OPEN until the C-block gates in `PR121_REMEDIATION_AND_ACCEPTANCE_PLAN.md` pass, including live PostgreSQL 16/17 TLS and negative integration tests, independent review and actual Ubuntu Server rehearsal.

## 5. Acceptance gates

Before this branch can be marked accepted:
1. Full CI on the exact head SHA: main CI, W-2.1.1b provisioning matrix including the new rotation/OFQ-1 tests on PG16 and PG17, TAC-09 static tests, and HYG scans.
2. Review all test logs and artifacts; a successful job summary alone is insufficient if a subtest reports NOT RUN or UNAVAILABLE.
3. Independent review of rotation crash-recovery semantics and OFQ-1 journal/DDL protocol.
4. Close B-01/B-02/B-03 or keep the operational runner fail-closed.
5. F-02 independent implementation review before any claim of closure.

No staging/production operation, secret creation, target enrollment, or VPS provisioning is included.

## 6. Pull request tracking

Implementation candidate is tracked in [PR #121](https://github.com/avsuglobov/Var3-Qwen/pull/121). The PR is OPEN, not Draft, and not merged. No merge is authorized by this status note. Exact-head CI must be checked after every remediation push; prior green runs on an earlier SHA do not establish the status of a later SHA.

## 7. Role and ownership contract — Block A decision

The accepted W-1 contract remains unchanged: `aiws_migrator` is NOLOGIN, memberless, and owns `app.actor_context_keys`. It must not be made LOGIN and `ofq1_runner` must not become its member.

The owner-selected Model B is now resolved as a SECURITY DEFINER routine owned by the existing `aiws_migrator` role. A dedicated `ofq1_runner` LOGIN principal is separate, has no role memberships and receives no direct target-table or journal privileges; its only mutation capability will be EXECUTE on the one reviewed routine. Inside that routine, `session_user=ofq1_runner` and `current_user=aiws_migrator` are both expected and must be checked. The earlier requirement that both identities be equal is incompatible with Model B and is superseded by `OFQ1_B03_MODEL_B_IMPLEMENTATION_DECISION.md`.

Added bootstrap artifacts:
- `infra/txcore/ofq1_runner_role_bootstrap.sql` — cluster-level, DBA-only role creation with no embedded password.
- `infra/txcore/ofq1_corrective_journal_bootstrap.sql` — per-database DBA-only creation of `ops` and the journal as `aiws_migrator`, with explicit runner and ACL checks.
- `infra/txcore/ofq1_bootstrap_tests.py` — disposable PG16/PG17 role/bootstrap/routine integration tests, wired into the provisioning matrix.
- `infra/txcore/ofq1_corrective_routine_install.sql` — fixed SECURITY DEFINER routine owned by `aiws_migrator`, pinned `search_path`, authenticated Model B identity checks, fixed DDL allowlist and atomic journal write. Installer withholds EXECUTE from PUBLIC and `ofq1_runner`.

The new routine and extended tests are committed but have not yet run on exact-head CI. The test temporarily grants EXECUTE only inside its disposable database, verifies the definer/session identities and then revokes it. No operational runner grant is installed. Independent review remains pending; bootstrap is not authorization to run DDL on any deployed target.

## 8. Provider-neutral Ubuntu Server attestor — implementation status

The following files are present as an unaccepted implementation candidate:
- `infra/txcore/ofq1_local_attestor.py`
- `infra/txcore/ofq1_local_attestor_tests.py`
- `infra/txcore/examples/ofq1-target-registry.example.json`
- `infra/txcore/systemd/var3-ofq1-attestor.service`

The previous claim that these files provide a complete durable one-use challenge and verified target identity is withdrawn. The audits demonstrated that the code does not yet prove the enrolled host/cluster identity and that the challenge is not an independent anti-replay authority. The owner reported and supplied an Ubuntu Server startup run. This confirms server startup was attempted/performed, but does not by itself prove the complete F-02 attestor rehearsal. Reconcile the supplied run against the F-02 checklist; mark demonstrated steps PASS and leave only missing attestor-specific evidence OPEN. Do not describe the server startup as NOT RUN or repeat steps already demonstrated.

The mutation path is now explicitly fail-closed: a host proof cannot invoke `apply_wave` while the external approval, audit and hold providers and the reviewed SECURITY DEFINER routine are not connected. F-02 remains HIGH/OPEN; operational F-06 remains blocked.

## 9. Block A remediation progress — 2026-12-21

- A0 live baseline: complete for the original audited HEAD `4590fd461632e88711be5a3d3d11dcc473aa81d2`.
- A1 Model B role/ownership decision: documented; W-1 ownership contract preserved. Fixed SECURITY DEFINER routine is now implemented in a separate DBA-only installer; it checks `session_user=ofq1_runner`, `current_user=aiws_migrator`, pins `search_path=pg_catalog`, and contains only the approved index DDL plus journal write.
- A2 bootstrap/routine tests: extended PG16/PG17 disposable suite now installs the exact routine, verifies owner/security/search_path/ACL, temporarily grants EXECUTE only inside the throwaway test database, verifies the successful and idempotent paths and the journal's session/definer attribution, then revokes EXECUTE. Static guards enforce that the installer itself never grants runner EXECUTE.
- Latest routine implementation commits: `35758b64b26b3d5fe342fbdca5877db3cc20d104`, `2573baba7871c6f0507c76d7459255e34013f550`, `7ba5304a523c2c1159fe2e446047ac431bfa6077`, `30af631b6854292bc5e1f73dc5e2994c53bcbfd8`, with plan update `5cee26f19df978097ffc155e633fa040d2c81718`. Exact-head CI has not yet run after these commits; **runtime correctness is not yet verified**.
- A3 external append-only audit and execution hold: no concrete independent provider selected or implemented. No local file/SQLite substitute is treated as independent. Deny-by-default remains mandatory; this is an OPEN blocker.
- A4 Block A acceptance: OPEN pending exact-head PG16/PG17 SQL execution, code review and independent security audit of the routine/role graph, plus external audit/hold integration.

See `PR121_REMEDIATION_AND_ACCEPTANCE_PLAN.md` for the controlling A–D stage list and global W-3.1 exit gates.

### Exact-head CI failure record

At HEAD `63c6282e5a3488501a639258bfe220b9680983f0`, 13 of 14 PR workflow runs completed successfully; the only failed run was `W-2.1.1b provisioning tool matrix (PG16/PG17)`. Both PG16 and PG17 reached 106/106 provisioning checks and 15/15 rotation/revoke checks, then failed at `ofq1_bootstrap_tests.py:95` because `aiws_migrator` had not been created in the disposable cluster. This is corrected in the next commits, but acceptance awaits the rerun on the latest HEAD.


### Model B SECURITY DEFINER routine implementation — 2026-12-21

Added `infra/txcore/ofq1_corrective_routine_install.sql`. The routine is owned by `aiws_migrator`, uses `SECURITY DEFINER` with `search_path=pg_catalog`, checks the authenticated login and definer identities, validates owner drift and active-key cardinality under a table lock, validates the expected single-key partial index shape, and performs only the fixed index DDL plus journal insert in the same transaction. It accepts no SQL text or caller-selected object names.

The installer revokes EXECUTE from PUBLIC and `ofq1_runner` and verifies that the runner cannot call it. This is intentional and is not a production-ready authorization grant. The test suite temporarily grants EXECUTE only in a unique disposable CI database, exercises APPLIED and ALREADY_APPLIED, verifies journal identity attribution, and revokes the grant.

**Verification state:** code and test changes are committed; exact-head CI/runtime execution is pending. No claim of passing tests is made yet. The routine has not received independent security review. A3's real external append-only audit provider and independent execution-hold authority remain unselected/unimplemented. Operational F-06 and Block A remain OPEN.


### Final Block A code pass before independent review — 2026-12-21

- Final routine hardening commit: `d1ca801bc013d126afba776fc56de3464f92b62d`; the index catalog preflight also checks the btree access method and boolean operator class (`bool_ops`).
- Current implementation snapshot before this status-only commit: `d1ca801bc013d126afba776fc56de3464f92b62d`.
- GitHub Actions was triggered for that exact code snapshot. At the time of this update, all 15 workflow runs were queued, including W-2.1.1b and its PG16/PG17 plus static jobs. No result from those runs is counted as PASS.
- No local PostgreSQL server was available/executed in this work session; no local runtime test claim is made.
- The next gate is independent review of the SECURITY DEFINER routine, role/privilege model and transactional DDL/journal behavior. Runner EXECUTE remains withheld. The external append-only audit provider and independent execution-hold authority still require an implementation decision and evidence before operational enablement.


### Independent Block A audit and corrective follow-up — 2026-12-21

Independent audit of PR #121 at HEAD `fa7919172125cd4ea1368287cd8777534bab5438` returned **REJECT** with three findings:

- **DEF-01 CRITICAL — OPEN:** no concrete independent append-only audit provider or execution-hold authority is implemented. The runner EXECUTE grant remains withheld. This is a genuine Block A acceptance blocker; no local journal or Python guard is represented as an independent trust boundary.
- **DEF-02 HIGH — code correction submitted:** the auditor correctly found that the routine joined `pg_am` and `pg_opclass` but did not select their names into the variables used by the index validation. Corrected in `infra/txcore/ofq1_corrective_routine_install.sql` by selecting both catalog values and using NULL-safe comparisons. Added static selftest assertions in `infra/txcore/ofq1_bootstrap_tests.py`. Commits: `6422a6918d711347ed301d6ba900aeb87b81b15c` and `592ebb2ea5d0fc3b6fb98b1b6035bafa1c7c07ba`.
- **DEF-03 HIGH — stale at audit time:** after the report was produced, live GitHub status for the audited HEAD `fa79191` showed the relevant PR workflows completed successfully, including W-2.1.1b provisioning matrix (PG16/PG17), W-1 Database Foundation, CI, TAC-09, W-2.1.1a regression and security drift-check. This updates the status finding only for `fa79191`; it does not establish CI success for the subsequent DEF-02 correction commits.

The DEF-02 correction has been pushed to the same PR #121 branch. Exact-head workflows for the new code commits must complete and their logs must be inspected before treating the correction as verified. No local PostgreSQL runtime execution is claimed.

**Decision remains REJECT / Block A OPEN.** DEF-01 requires a concrete independently controlled provider and hold authority, integration, negative tests and independent review. Do not grant EXECUTE, enable operational corrective DDL, deploy, or merge PR #121 until all acceptance gates are satisfied.


## 7. Accepted hybrid SaaS / independent-audit decision — 2026-12-21

The project owner accepted a hybrid architecture. The controlling design is `docs/architecture/HYBRID_SAAS_INDEPENDENT_AUDIT_DECISION.md`.

- Normal SaaS product capabilities are designed to operate without an external critical-operation audit provider.
- Authorization/policy evaluation and the deny-by-default execution gate remain Var3-Qwen components.
- Critical administrative operations require a provider-neutral external append-only audit adapter plus valid authorization and no active hold.
- No external vendor is selected or configured yet.
- Critical operations remain fail-closed; local journals are not a substitute for independent audit.
- The PostgreSQL SECURITY DEFINER routine continues to have EXECUTE withheld from PUBLIC and `ofq1_runner`.
- This is an accepted architecture direction, not implementation acceptance. Block A, F-02 and F-06 remain OPEN pending code, exact-head CI, independent review and required host rehearsal.



## 8. Hybrid trust-boundary implementation inventory — 2026-12-21

Existing code-level contracts have been reviewed and mapped to the accepted architecture:

- `ofq1_trust_contracts.py` defines typed interfaces for target attestation, one-time approval, external audit acknowledgements, execution hold, trusted key lookup, atomic nonce reservation and journal verification. Missing production trust services have deny-by-default adapters.
- `ofq1_audit_provider_recovery.py`, `ofq1_audit_cursor.py`, and the FOUND ACK recovery/orchestration modules define signed acknowledgement, sequence continuity and uncertain-outcome recovery contracts.
- `ofq1_execution_gate.py` is a pure fail-closed lifecycle state machine with adversarial unit tests. It is not a network adapter, durable hold service or integrated executor.
- These contracts are not yet composed into a production execution path; no concrete external audit provider is selected or configured. The PostgreSQL SECURITY DEFINER installer still withholds EXECUTE from PUBLIC and `ofq1_runner`.

Architecture alignment: authorization/policy and the execution gate remain Var3-Qwen components; critical-operation audit is a pluggable external dependency. Ordinary SaaS operation must not require this provider. Critical administrative operations remain disabled until external audit, the internal gate, the reviewed database boundary and exact-head acceptance are integrated.

This is a code inventory, not a test-pass or acceptance claim.



## 10. Consolidated A1–A4 remediation pass — 2026-12-21

Changes submitted in the same PR #121 branch:

- **A1 / DEF-01 — OPEN:** provider-neutral contracts and deny-by-default adapters remain present, but there is still no production external append-only audit provider, independently controlled hold service, or end-to-end permit/authorization/audit/hold verification in the PostgreSQL routine path. The installer continues to withhold EXECUTE from PUBLIC and `ofq1_runner`; the Ubuntu host-proof path remains STOP. Current disablement is a safety control, not proof that the missing trust boundary has been implemented.
- **A2 / DEF-02/03 — code correction submitted:** `ofq1_corrective_routine_install.sql` now rechecks runner role attributes and role memberships at every invocation, and rejects target-table column-level ACL drift. `ofq1_corrective_journal_bootstrap.sql` checks the target table's column ACLs. The disposable integration suite now tests injected column-level SELECT and post-bootstrap `aiws_migrator` membership; both must be rejected before the corrective operation can run.
- **A3 / DEF-04 — partial:** those two new privilege-drift regressions were added. The full adversarial matrix from the independent audit is not yet complete; hostile search_path/temp objects, malformed/replayed parameters, dependency drift, lock/concurrency, atomic rollback and uncertain-COMMIT/lost-ACK scenarios still need coverage.
- **A4 / DEF-05/TAC-09 — code correction submitted:** Python index validation now checks `indnkeyatts`, `indnatts`, the indexed attribute, btree access method and `bool_ops` operator class. TAC-09 scans bounded raw, UTF-16-with-BOM, base64-token and gzip-decoded representations, with unit tests for the three encoded/compressed forms. ZIP/nested archives, other encodings, complete artifact manifests and real generated CI artifact provenance are not yet covered.

Implementation commits:
- `1c9b1256856eb254152a18f213007ec2b056b9de` — runtime role membership/attribute and target column ACL checks in routine.
- `6766e1c7185d2047cf904732d36baab661db214e` — bootstrap target column ACL verification.
- `09f6f28f4d7ad518feeac2723208ab88056f1aca` — runtime ACL/membership regression tests.
- `c6a529c206ac5856d842ab0c592559d01b0eedff` — Python index validator aligned with SQL catalog checks.
- `8f3e4624922a746d9334b53dc651a64f9e33a421` — bounded TAC-09 decoding for base64/gzip/UTF-16.
- `b1ccbed5dd6961934f76aa5b7c455deef9fdfd2e` — TAC-09 regression tests.

The exact code-head GitHub Actions runs were triggered. Their latest observed state before this status update was QUEUED; no PASS is claimed until every required job completes and logs are inspected. The documentation commits do not themselves establish code test success.

**Current decision:** A2/A4 corrections are submitted but unverified; A3 is partial; A1 remains blocked on the accepted hybrid trust-boundary implementation and independent review. F-02, operational F-06, Block A acceptance, PR merge and W-3.1 remain BLOCKED. No runner EXECUTE grant, staging/production access, deployment or Ubuntu rehearsal was performed.


## 10. Follow-up remediation — TAC-09, A1 Phase 0 and index validation

### TAC-09 test failure correction
At PR HEAD 58797464b6a020cd81b8ecfeb570280b57479b18, the TAC-09 unit job failed exactly two tests:
- gzip-compressed secret detection;
- UTF-16 BOM/hex secret detection.

The scanner compared against byte literals containing escaped backslash characters rather than the actual gzip and UTF-16 BOM bytes. Corrected the signatures in infra/txcore/tac09_artifact_audit.py. The new exact-commit TAC-09 workflow run 50751768944 completed SUCCESS, including compile, scanner selftest and all nine unit tests. This is verified for the scanner fix commit; the remaining exact-head matrix is tracked separately.

### A1 Phase 0
See OFQ1_A1_PHASE0_IMPLEMENTATION.md. The provider-neutral contracts, signed acknowledgement verification primitives, cursor/recovery contracts, one-time approval verification primitives, and fail-closed lifecycle gate are present. This closes the Phase 0 implementation baseline only. No local journal or hash chain is treated as independent audit. There is still no selected external provider, production hold service, composed permit path, or server-side verification of external ACK/permit/hold. Critical operations remain disabled and runner EXECUTE remains withheld.

### Index validator hardening (audit DEF-05 / SQL catalog checks)
The SECURITY DEFINER routine checks the expected index's uniqueness, valid/ready/live state, one key and one total attribute, enabled key column, partial predicate, btree access method and bool_ops operator class. It also checks column-level ACL drift and runner membership drift at invocation. The Python validator mirrors the catalog properties and now has a dedicated adversarial unit suite covering each relevant catalog field, missing index and duplicate catalog rows. The new suite is wired into W-2.1.1d/e static acceptance. Index-validator code-level closure is pending that exact-head workflow result; this does not remove the independent review or operational execution gates. In the Block A work breakdown, A3 refers to external append-only audit and execution hold, which remains open until the accepted provider-neutral Phase 1 integration is implemented and independently reviewed.


## 11. Постоянное ограничение доверенной инфраструктуры — 2026-12-21

**Внешняя доверенная инфраструктура для критических операций не подключена.**

Это постоянное архитектурное ограничение и обязательный пункт для всех будущих планов, реализаций, аудитов и решений о вводе критических операций в эксплуатацию. На текущий момент не выбран и не подключён независимый внешний append-only/WORM audit provider; не развёрнут production execution-hold authority; нет сквозной серверной проверки authorization, hold, внешнего INTENT ACK, одноразового permit и terminal ACK в PostgreSQL execution path.

Следствия:
- обычные SaaS-функции могут развиваться независимо от этой инфраструктуры при соблюдении штатных security/tenant-isolation controls;
- критические административные операции остаются **DENY-BY-DEFAULT / DISABLED**;
- EXECUTE для ops.apply_ofq1_corrective_wave не выдаётся ни PUBLIC, ни ofq1_runner;
- локальный журнал, SQLite, hash-chain, CI fixture или Python guard не заменяют внешнюю доверенную инфраструктуру;
- подключение провайдера, настройка hold authority, threat model permit, интеграционные тесты и независимый аудит должны быть отдельным обязательным gate до включения критических операций.

Не трактовать прохождение CI как подключение или наличие внешней доверенной инфраструктуры.


## 12. Block A consolidated closeout pass — 2026-12-21

This section supersedes earlier progress snapshots in this file where their status differs. All Block A implementation work is being handled in PR #121; no new PR is created.

| Sub-block | Code/documentation status | Acceptance status |
|---|---|---|
| A0 baseline | Complete; current PR/base/branch and protected W-1/W-2.1.1c invariants reconciled | Repository baseline recorded; independent acceptance is separate |
| A1 Model B routine and role boundary | Implemented: `aiws_migrator` remains NOLOGIN/memberless; `ofq1_runner` remains separate LOGIN/non-member; fixed SECURITY DEFINER routine, pinned search_path, explicit identity/role/ACL checks, EXECUTE withheld | PG16/PG17 workflow previously passed on code HEAD `1b1249c`; expanded hostile search_path, lock-timeout and atomic rollback tests are now submitted and awaiting exact-commit PG16/PG17 run. Independent review remains required |
| A2 bootstrap | Cluster role and per-database journal bootstrap are implemented; owner, membership, table/column ACL and no-adoption checks are present | PG16/PG17 integration workflow passed on code HEAD `1b1249c`; latest expanded suite is pending on commit `61ae32c` |
| A3 trust gate | Provider-neutral typed contracts, signed ACK/cursor/recovery primitives, one-time approval primitives and fail-closed lifecycle state machine are implemented; Phase 0 tests passed on code HEAD `1b1249c` | **External Phase 1 is BLOCKED by the accepted project constraint:** no independent append-only/WORM provider or production execution-hold authority is connected; no composed server-side permit/audit/hold path exists. This cannot be marked operationally closed without those external dependencies and independent review |
| A4 acceptance | SQL/runtime and static test harnesses are wired; TAC-09/index-validator code-level tests passed on code HEAD `1b1249c` | Exact new PG16/PG17 suite result pending; independent security review and actual Ubuntu Server rehearsal are not performed. Therefore Block A is not globally ACCEPTED |

### New adversarial runtime coverage submitted

`infra/txcore/ofq1_bootstrap_tests.py` now additionally exercises:
- malformed target identity rejection with SQLSTATE `22023`;
- caller-controlled hostile `search_path` and temporary shadow tables;
- lock contention and the routine's bounded lock timeout (`55P03`);
- forced journal constraint failure and proof that the index DDL and journal write roll back atomically (`23514`).

The tests run only in the existing uniquely identified disposable PostgreSQL matrix databases. They do not grant operational runner EXECUTE, touch staging/production, or authorize deployment. Exact push workflow: `50774608423` (W-2.1.1b PG16/PG17 provisioning matrix), initially QUEUED at submission. No PASS is claimed until it completes successfully and its PG16/PG17 logs/artifacts are inspected.

**Block A disposition:** A0 and the A1/A2 code baselines are implemented; A3 Phase 0 contract baseline is implemented. A1/A2 latest adversarial verification is pending. A3 external trust infrastructure and A4 independent review/Ubuntu rehearsal remain explicit BLOCKED external acceptance gates. Do not mark the entire Block A CLOSED, do not grant EXECUTE, do not enable critical operations, and do not merge PR #121 on the basis of CI alone.


### Expanded A1/A2 test correction — 2026-12-21

The first expanded PG16/PG17 run `50774608423` passed the hostile search_path/temp-table test, malformed target identity rejection and lock-timeout test, but exposed a test-order defect in the atomic rollback case: the rollback injection ran after the routine had already created the index, so the routine correctly stopped at the existing-index/journal mismatch guard (`P0001`) before reaching the injected journal constraint. The test did not demonstrate the intended DDL+journal atomic rollback.

Corrected by moving the forced journal-failure scenario before the first successful operation. The test now creates a NOT VALID check constraint that rejects new SUCCEEDED journal rows, invokes the routine while the target index is still absent, expects SQLSTATE `23514`, and verifies that the attempted index creation was rolled back and no journal row was written. The constraint is then removed before the normal APPLIED/ALREADY_APPLIED tests.

Correction commit: `74ffac63afb59897188262bd27492bf701fe65ce`. New PG16/PG17 workflow run: `50774850958`, QUEUED at this documentation update. The earlier failed run is retained as historical evidence; it is not counted as a pass. Block A1/A2 expanded verification remains pending until the corrected run completes successfully.


## 13. Ускоренный режим продолжения Block A — принято владельцем проекта, 2026-12-21

Владелец проекта принял поэтапную стратегию: отсутствие внешней доверенной инфраструктуры не блокирует обычную SaaS-разработку, но остаётся безусловным запретом на включение критических операций.

### Два режима эксплуатации

**Режим 1 — обычные SaaS-функции (разработка и эксплуатация разрешены в рамках штатных security controls):**
- tenant isolation, RBAC, API, подписки и учёт AI-потребления;
- очереди, обычные административные сценарии, собственные модули и расширяемость;
- эти сценарии не должны зависеть от внешнего критического audit provider.

**Режим 2 — критическое исполнение (DENY-BY-DEFAULT / DISABLED):**
- корректирующие DDL и вызов `ops.apply_ofq1_corrective_wave`;
- любые действия, требующие внешнего INTENT ACK, одноразового permit, независимого hold и terminal ACK;
- операционный `EXECUTE` остаётся отозванным у PUBLIC и `ofq1_runner`.

Тестовые адаптеры audit/hold разрешены только как явно маркированные non-production fixtures для контрактных и интеграционных тестов. Они не могут считаться независимым WORM-аудитом или production execution-hold authority.

### Подтверждение исправленного PG16/PG17 прогона

Workflow [50774850958](https://github.com/avsuglobov/Var3-Qwen/actions/runs/50774850958) завершился SUCCESS. Все пять jobs завершились SUCCESS:
- Static guards + delivery selftests;
- Provisioning acceptance on PostgreSQL 16;
- Regression: accepted W-2.1.1a DB guards;
- Provisioning acceptance on PostgreSQL 17;
- PB-49: PostgreSQL 16/17 scenario parity.

Workflow проверял кодовый commit `74ffac63afb59897188262bd27492bf701fe65ce`. Ветка PR после документирующего commit остаётся на HEAD `cdd4c6b58a08c34cf9058375266b3e00ccdfe686`. Этот результат закрывает конкретный прогон исправленного набора A1/A2 на PG16/PG17; он не является независимым security review и не подтверждает подключение внешней доверенной инфраструктуры.

### Текущий статус и ускоренный порядок

- A0: COMPLETE.
- A1/A2: implementation и расширенный PG16/PG17 workflow — PASS на указанном code commit; остаётся независимая проверка точного PR HEAD.
- A3: Phase 0 contracts/state machine — реализованы; Phase 1 external provider/hold — BLOCKED до отдельного подключения. Это принятое инфраструктурное ограничение, а не повод останавливать обычную SaaS-разработку.
- A4: code test harnesses расширены; независимый аудит и фактическая Ubuntu Server rehearsal ещё не выполнены. Глобальное принятие Block A пока невозможно.

Дальнейшая работа ведётся без ожидания внешнего провайдера: (1) завершить оставшиеся локально проверяемые DEF-04/DEF-05/TAC-09 и evidence gaps; (2) подготовить единый пакет exact-head review; (3) передать его независимому аудитору; (4) отдельно запланировать Phase 1 provider/hold integration перед любым снятием запрета критического исполнения.

Не объединять эти статусы: «код и CI готовы к независимой проверке» не означает «Block A принят» и не разрешает merge, выдачу EXECUTE, staging/production DDL или запуск критических операций.


## 14. Scope of PR checks narrowed to Block A — 2026-12-21

To reduce unrelated CI load without weakening Block A coverage, unrelated workflow definitions/tests were **not deleted**. Their pull-request triggers were scoped to the files they own:

- `.github/workflows/w01-backup-restore.yml`: now runs for PRs changing `infra/backup/**`.
- `.github/workflows/w01-migrations.yml`: now runs for PRs changing `web/**` or `infra/migrations/**`.
- `.github/workflows/w01-pg-matrix.yml`: now runs for PRs changing the W-0.1 L1 harness/reference assets.
- `.github/workflows/w1-database-foundation.yml`: now runs for PRs changing the W-1 matrix runner, migration implementation/assets or W-1 foundation documentation.

Their push/manual triggers remain intact. These suites still run when their own scope changes; they are simply not part of unrelated Block A PR checks.

**Preserved Block A / relevant security checks:** general product CI; W-2.1.1a and W-2.1.1b provisioning matrices; TAC-09/index-validator acceptance; OFQ-1 trust/execution-gate, audit-provider recovery, audit cursor and FOUND ACK recovery/orchestration contracts; Transactional Core security drift check. UI audit remains path-scoped to UI changes.

No test source files were deleted, disabled globally, or weakened. The change is limited to PR trigger scope for four unrelated baseline workflows. Current PR #121 remains open and unmerged; critical execution restrictions are unchanged.


## 15. Актуализация по exact-HEAD CI — 2026-12-21

Проверка GitHub выполнена для PR #121, HEAD `1606c1a6be579c6e60f3e91779725f021dd2fdb0`, base `main` `21fa8378b85b70593cf24cef5025c9e8a008834c`.

**Результат применимых проверок:** 11/11 workflow runs завершились SUCCESS; 22/22 check runs завершились SUCCESS. Проверены общий CI (качество, тесты, PostgreSQL, eval:ai, production build, E2E Security), W-2.1.1a и W-2.1.1b provisioning, PG16/PG17, regression W-1.1a, PB-49 parity, TAC-09/index-validator, OFQ-1 trust/execution-gate, audit-provider recovery, authenticated audit cursor, FOUND ACK recovery/orchestration и Transactional Core security drift.

Четыре посторонних W-0.1/W-1 workflow, для которых были сужены PR path filters, на этом изменении не запускались. Это ожидаемое NOT APPLICABLE / NOT RUN, а не PASS. Их собственные PR path filters и push/manual triggers сохранены. Исходники тестов не удалялись и не ослаблялись.

### Текущая оценка Block A

- **A0 — COMPLETE.**
- **A1 — IMPLEMENTED; applicable exact-HEAD CI PASS.** Расширенная проверка Model B, SECURITY DEFINER, ACL/role drift и adversarial cases прошла в текущем PR CI. Операционный EXECUTE по-прежнему запрещён. Независимая проверка остаётся обязательной.
- **A2 — IMPLEMENTED; applicable exact-HEAD PG16/PG17 CI PASS.** Bootstrap и проверки ролей/прав прошли. Production/staging bootstrap не выполнялся.
- **A3 — PHASE 0 PASS; PHASE 1 BLOCKED.** Контракты и deny-by-default execution gate проверены CI. Независимый append-only/WORM provider, production execution-hold authority и server-side composition authorization/permit/audit/hold пока не подключены.
- **A4 — CODE-LEVEL CI PASS; EXTERNAL ACCEPTANCE OPEN.** Независимый аудит и практическая Ubuntu Server rehearsal не заменяются зелёным CI и должны быть подтверждены отдельными доказательствами.

### Обновлённый следующий порядок

1. Независимый аудитор проверяет именно HEAD `1606c1a6be579c6e60f3e91779725f021dd2fdb0`; если ветка изменится, аудит фиксирует фактически проверенный SHA.
2. Параллельно проводится безопасная Ubuntu Server VM rehearsal с синтетическими ключами, одноразовыми базами и без production/staging доступа.
3. Исправляются найденные дефекты; для каждого исправления добавляются регрессионные тесты и запускается CI на новом exact HEAD.
4. Отдельно планируется Phase 1 подключения внешнего audit provider и production hold authority до любого включения критических операций.
5. Обычная SaaS-разработка продолжается по принятой двухрежимной политике; критическое исполнение остаётся DENY-BY-DEFAULT / DISABLED.

PR #121 остаётся OPEN и UNMERGED. Не выдавать runner EXECUTE, не выполнять критический DDL, не затрагивать staging/production и не начинать W-3.1 до выполнения глобальных критериев и явной приёмки владельцем.


## 16. Runtime relation/schema ACL drift hardening — 2026-12-21

A focused review of the Model B routine found that the per-invocation guard rejected unexpected column-level ACLs and role-membership drift, but did not yet reject relation-level grants added after bootstrap.

Submitted on this branch:
- Commit `694e8f21335f56090d0ec27af119e26a461ee5ba`: `ops.apply_ofq1_corrective_wave` now revalidates that `app.actor_context_keys` and `ops.corrective_wave_journal` have no non-owner table ACL entries, and that `ops` grants the runner USAGE only (no CREATE, PUBLIC or other non-owner privileges).
- Commit `532e52b0cbf65723bf8cacdca5241202f1818139`: PG16/PG17 integration suite adds negative cases for target-table SELECT, journal SELECT and `ops` CREATE drift; each must return SQLSTATE `42501`.
- Commit `866950e835ee4f5edbd42fe283d9b00851719ed2`: static selftest now requires the new runtime guard clauses.

**Verification state at this update:**
- TAC-09/index-validator static workflow `50796976891`: SUCCESS.
- Supporting Phase-0, authenticated cursor, FOUND ACK cursor orchestration and cursor-recovery workflows: SUCCESS.
- W-2.1.1b provisioning matrix push run `50796967391`: QUEUED.
- W-2.1.1b provisioning matrix PR run `50796976888`: QUEUED.
- General CI, W-2.1.1a regression and external-audit recovery workflow: QUEUED.
- Therefore the new PG16/PG17 ACL-drift integration cases are **NOT YET VERIFIED**. No PASS is claimed for them until the matrix jobs complete and their logs are inspected.

No W-1 migration, accepted W-2.1.1a adapter, schema, live database, staging/production target, credential, runner EXECUTE grant or deployment was changed. PR #121 remains open and unmerged.


## 17. Runtime relation/schema ACL drift — exact CI verification — 2026-12-21

The pending status in Section 16 is superseded by the completed exact-code verification below.

- Tested code commit: `866950e835ee4f5edbd42fe283d9b00851719ed2`.
- PR workflow `50796976888` (W-2.1.1b provisioning tool matrix, PG16/PG17): **SUCCESS**, all 5 jobs succeeded. The PG16 and PG17 job logs were inspected individually.
- In both PostgreSQL majors, the logs explicitly show PASS for rejection of target-table table-level ACL drift, journal table-level ACL drift, and `ops` schema CREATE privilege drift; each rejection returned SQLSTATE `42501`. The suite also confirms these denials leave no index or journal mutation. Existing column-level ACL, hostile search_path/temp shadow-table, atomic rollback, routine EXECUTE revocation and no-adoption checks passed in the same run.
- The general CI workflow `50796976877`, W-2.1.1a adapter matrix `50796977030`, TAC-09/index-validator workflow `50796976891`, external-audit recovery `50796976950`, Transactional Core security drift check `50796976866`, OFQ-1 Phase 0 `50796976854`, authenticated audit cursor `50796977002`, FOUND ACK recovery/orchestration workflows `50796976884`, `50796977041`, `50796977065` all completed **SUCCESS** on the PR workflow set for this code commit. The push-triggered provisioning matrix `50796967391` also completed **SUCCESS**.
- The current documentation-only commit at the time of this update is `723350b07aed9840c2ef20423aed5564f0297383`; the above code tests ran against `866950e835ee4f5edbd42fe283d9b00851719ed2`. Do not describe the docs-only HEAD itself as having undergone a new code test run.

This closes the newly added relation/schema ACL-drift regression verification on disposable PostgreSQL 16 and 17 only. It does **not** close Block A or authorize operational execution: independent security review, Ubuntu Server rehearsal, external append-only/WORM audit provider, independently controlled production hold, and server-side authorization/permit/audit/hold composition remain outstanding. Runner EXECUTE remains withheld; critical operations remain DENY-BY-DEFAULT / DISABLED. No staging/production access, secrets, deployment, live DDL or merge was performed.


## 18. TAC-09 bounded-decoder fail-closed hardening — 2026-12-21

A code review found a false-clean edge in the bounded decoder: the loop could stop at its maximum decoded-view count, and the depth guard could skip further supported wrappers without reporting incomplete coverage. This is corrected.

- `tac09_artifact_audit.py` now raises `artifact-decoding-depth` when supported nested content remains beyond the configured depth, and `artifact-decoding-view-limit` when pending views remain after the view budget is exhausted.
- Keyring and artifact reads use no-follow open flags where supported and validate the opened descriptor via `fstat`, instead of validating one path object and then reopening by path.
- `tac09_artifact_audit_tests.py` now includes nested-base64 depth exhaustion, decoded-view exhaustion, and symlink rejection for both keyring and artifact inputs.
- Implementation commits: `aea42e4d408d195db76de1401ffb6feb3cd46716` (scanner) and `d76ba6cd55310835bbe48b71e63564d74440466a` (tests).

**Verification status:** not run yet. The user requested that implementation and documentation be completed as one block before starting tests. CI evidence must be collected only after the final code/documentation commit is established. This is not a claim that TAC-09 or Block D is closed.

Remaining D0/D1 gaps include ZIP/nested archive handling, a complete required-artifact manifest, actual matrix artifact provenance/coverage and parent-directory trust policy. External security review, Ubuntu rehearsal and all A3/provider-hold gates remain open. No staging/production action, secret provisioning, deployment, runner EXECUTE grant or critical operation was performed.


## 19. TAC-09 manifest/provenance hardening — implementation submitted

Code commit: `aed5295f99a52fd2a616f7be3e374c9ed3bc00f6` (scanner and tests); follow-up hardening is included in the documentation commit that records this section.

- Added a versioned JSON manifest contract with run ID/attempt, absolute trusted run root, per-artifact category/path/SHA-256/size/owner UID, and explicit source-status fields.
- The scanner requires the complete category set: workflow logs, test reports, PostgreSQL 16 matrix, PostgreSQL 17 matrix, security E2E and build outputs. Missing/duplicate/unknown categories, path escapes, digest/size/owner mismatches, CLI/manifest disagreement and unsupported provenance claims fail closed.
- argv/env/keyring provenance remains explicitly `NOT_VERIFIED`; the manifest rejects a claim of verification without a separately supported proof source.
- Empty artifacts and recognized unsupported archive/container formats (ZIP, TAR, 7z, RAR, bzip2, xz, zstd) fail closed. Gzip remains supported only as a single complete member; UTF-16 requires a BOM; base64 decoding remains bounded. Nested/unsupported containers are rejected, not silently skipped.
- Added manifest completeness, path-escape, empty-file and archive rejection tests alongside existing encoding, depth, view-limit and symlink tests.

**Important boundary:** this commit implements and unit-tests the manifest verifier; it does not yet collect and bind artifacts emitted by the separate PG16/PG17, E2E and build workflows into one real run manifest. Those workflow-to-manifest provenance links remain **NOT VERIFIED / OPEN**. Synthetic unit fixtures prove parser behavior only, not real CI artifact coverage. Parent-directory trust policy and end-to-end scanner invocation over downloaded matrix artifacts remain open D1 work. No claim is made that D0/D1 or Block D is accepted.

## 20. Authoritative reconciliation — PR #121 HEAD 4930f334 — 2026-12-21

This addendum supersedes older blanket statements in this status file that say the Ubuntu Server was not started, all of Block A/A3 must close before ordinary SaaS merge, or exact-head CI is still pending.

- Live PR snapshot: OPEN, unmerged, base main, HEAD `4930f33407d0897f52fef4ce5d8314fe7abe8bec`, mergeable=true.
- Current live GitHub check-runs: 27/27 completed SUCCESS. Applicable checks include PG16/PG17 provisioning, general CI, W-1.1a regression, PB-49 parity, TAC-09 scanner safety, OFQ-1 contract/recovery and security drift.
- Independent audits remain tied to their historical SHAs: `AUDIT PASSED WITH FINDINGS` at `1606c1a6be579c6e60f3e91779725f021dd2fdb0`; separate Block A `REJECT` at `fa7919172125cd4ea1368287cd8777534bab5438`. DEF-02 was corrected and subsequent regression CI passed; DEF-03 is superseded by later successful CI. DEF-01 (no external independent audit provider/hold authority and no server-side composition) remains an operational critical-execution blocker, not an ordinary SaaS merge blocker while the routine remains fail-closed and runner EXECUTE is withheld.
- Owner-reported Ubuntu Server startup evidence was supplied. Status: **SERVER STARTUP REPORTED; FULL F-02 REHEARSAL ACCEPTANCE NOT YET ESTABLISHED**. Do not label startup NOT RUN and do not repeat already demonstrated steps. Map the supplied run to the F-02 checklist; only missing attestor-specific proof (identity binding, TLS, anti-replay, systemd/restart/STOP behavior as applicable) remains open.
- TAC-09 scanner/manifest parser tests are implemented and current CI is green. Actual workflow-to-manifest binding of real PG16/PG17, E2E and build artifacts remains NOT VERIFIED; argv/env/keyring provenance remains NOT_VERIFIED; parent-directory trust policy remains open.
- Ordinary SaaS/W-3.1 may proceed under owner-approved fast-track. Critical OFQ-1 execution remains DENY-BY-DEFAULT / DISABLED. No EXECUTE grant, staging/production action, deployment or corrective DDL is authorized.
- PR #121 remains unmerged pending ordinary-SaaS merge criteria and explicit final owner acceptance. No docs/owner files were changed.


## 21. Final scope reconciliation — 2026-12-21

- **Ubuntu evidence:** owner-reported server startup is acknowledged. The supplied evidence-package inventory names the Ubuntu rehearsal/environment reports and attestor/systemd logs, but the original ZIP (SHA-256 `79326ef04ede94eecff04088a826f5c0a184edb26a9725a8e99af841a4998d37`) and individual log contents are not present in the current PR branch for line-by-line checklist reconciliation. Status remains **SERVER STARTUP REPORTED; FULL F-02 REHEARSAL ACCEPTANCE NOT ESTABLISHED**. Only the startup itself is credited; identity binding, live TLS/connection binding, anti-replay, and restart/reboot/STOP assertions remain OPEN unless separately evidenced. Do not ask the owner to repeat the startup.
- **Block D:** D0 scanner/manifest hardening remains implemented and applicable code-head CI passed. D1 real PG16/PG17, E2E and build artifact workflow-to-manifest binding is **DEFERRED OUT OF PR #121 ACCEPTANCE SCOPE**; argv/env/keyring remains `NOT_VERIFIED`; parent-directory trust remains a documented limitation. Scanner stays fail-closed; full TAC-09 real-artifact provenance acceptance is not claimed.
- **Merge impact:** neither the incomplete F-02 operational rehearsal nor deferred D1 provenance blocks ordinary SaaS merge under the owner-approved fast-track while the critical mutation path remains DENY-BY-DEFAULT / DISABLED. Both remain required before their respective operational/evidence claims. The ordinary-SaaS merge gates and explicit owner acceptance remain in force.
- No code or operational state was changed. PR #121 remains open/unmerged. The current code-head 27/27 result applies to code SHA `4930f33407d0897f52fef4ce5d8314fe7abe8bec`; it must not be attributed to subsequent documentation-only HEADs.
