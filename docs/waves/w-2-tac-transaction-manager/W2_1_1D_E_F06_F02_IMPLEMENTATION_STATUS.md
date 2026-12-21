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
- `infra/txcore/ofq1_bootstrap_tests.py` — disposable PG16/PG17 bootstrap/privilege integration tests, wired into the provisioning matrix.

These tests and SQL have not yet been executed on the current PR head. The routine installation, its final catalog attestation and independent review remain pending. The bootstrap is not authorization to run DDL on any deployed target.

## 8. Provider-neutral Ubuntu Server attestor — implementation status

The following files are present as an unaccepted implementation candidate:
- `infra/txcore/ofq1_local_attestor.py`
- `infra/txcore/ofq1_local_attestor_tests.py`
- `infra/txcore/examples/ofq1-target-registry.example.json`
- `infra/txcore/systemd/var3-ofq1-attestor.service`

The previous claim that these files provide a complete durable one-use challenge and verified target identity is withdrawn. The audits demonstrated that the code does not yet prove the enrolled host/cluster identity and that the challenge is not an independent anti-replay authority. The host implementation has not been installed or rehearsed on the user's Ubuntu Server.

The mutation path is now explicitly fail-closed: a host proof cannot invoke `apply_wave` while the external approval, audit and hold providers and the reviewed SECURITY DEFINER routine are not connected. F-02 remains HIGH/OPEN; operational F-06 remains blocked.

## 9. Block A remediation progress — 2026-12-21

- A0 live baseline: complete for the original audited HEAD `4590fd461632e88711be5a3d3d11dcc473aa81d2`.
- A1 Model B role/ownership decision: documented; W-1 ownership contract preserved.
- A2 bootstrap: SQL artifacts, privilege-negative integration tests and PG16/PG17 matrix wiring added. The first exact-head matrix exposed a fixture defect: the disposable cluster did not contain `aiws_migrator`, but the test attempted to create `app` owned by that role. The test now provisions a minimal NOLOGIN W-1 owner fixture only inside its uniquely owned disposable cluster, refuses to adopt a pre-existing role, and removes the fixture during guarded cleanup. The SQL now checks that `aiws_migrator` has neither memberships nor members.
- Failure correction committed as `85308abad6805ed3f66d7d7f9f6e62ee7fa74769`. A new PG16/PG17 matrix run was queued; **the correction is NOT YET VERIFIED**.
- A3 external append-only audit and execution hold: no concrete independent provider selected or implemented. Deny-by-default remains mandatory; this is an OPEN blocker.
- A4 Block A acceptance: OPEN pending exact-head CI, PG16/PG17 bootstrap execution, routine implementation and independent review.

See `PR121_REMEDIATION_AND_ACCEPTANCE_PLAN.md` for the controlling A–D stage list and global W-3.1 exit gates.

### Exact-head CI failure record

At HEAD `63c6282e5a3488501a639258bfe220b9680983f0`, 13 of 14 PR workflow runs completed successfully; the only failed run was `W-2.1.1b provisioning tool matrix (PG16/PG17)`. Both PG16 and PG17 reached 106/106 provisioning checks and 15/15 rotation/revoke checks, then failed at `ofq1_bootstrap_tests.py:95` because `aiws_migrator` had not been created in the disposable cluster. This is corrected in the next commits, but acceptance awaits the rerun on the latest HEAD.
