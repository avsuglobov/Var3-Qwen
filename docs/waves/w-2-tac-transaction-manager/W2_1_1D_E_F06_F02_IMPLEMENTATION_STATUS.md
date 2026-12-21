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

The existing VPS design is retained. The branch does not claim an attestor implementation. The test-only proof issuer in `ofq1_corrective_wave.py` is enabled only by `OFQ1_TEST_ALLOW_RESET=1` and only accepts a local socket-only disposable PostgreSQL test connection. It is not a production trust mechanism.

F-02 remains HIGH/OPEN until all of the following exist and pass independent review:
- selected VPS provider/resource identity source and owner-controlled target registry;
- root-owned signing/revocation custody and durable one-use challenge authority;
- exact TLS/backend connection-possession proof, bound to the same live connection used for mutation;
- clone/restore/re-enrollment and failover semantics;
- PG16/PG17 and provider-specific negative matrix (A/B connection swap, replay, expiry, endpoint redirect, clone/restore, reconnect);
- independent PostgreSQL/platform-security review.

A signed object over caller-supplied PID/database/role facts is explicitly not accepted as F-02 proof.

## 5. Acceptance gates

Before this branch can be marked accepted:
1. Full CI on the exact head SHA: main CI, W-2.1.1b provisioning matrix including the new rotation/OFQ-1 tests on PG16 and PG17, TAC-09 static tests, and HYG scans.
2. Review all test logs and artifacts; a successful job summary alone is insufficient if a subtest reports NOT RUN or UNAVAILABLE.
3. Independent review of rotation crash-recovery semantics and OFQ-1 journal/DDL protocol.
4. Close B-01/B-02/B-03 or keep the operational runner fail-closed.
5. F-02 independent implementation review before any claim of closure.

No staging/production operation, secret creation, target enrollment, or VPS provisioning is included.

## 6. Pull request tracking

Implementation candidate is tracked in [PR #121](https://github.com/avsuglobov/Var3-Qwen/pull/121). The earlier stacked PR #113 was closed as superseded after its TAC-09 work was carried forward. PR #121 remains Draft pending exact-head CI and review; no merge is authorized by this status note.

## 7. Additional operational blocker discovered during role-contract review

The accepted W-1 security layer normalizes `aiws_migrator` to NOLOGIN and explicitly states that it is entered via `SET ROLE` from an administrative session. The OFQ-1/F-02 execution contract currently rejects role switching and requires the authenticated session principal to be the owner of `app.actor_context_keys`. Therefore the current role model has no approved non-superuser LOGIN principal that can execute the corrective DDL while satisfying both constraints.

This is not solved by the disposable CI fixture, where the test database owner is `postgres`. Before operational OFQ-1 execution, the owner/security reviewer must select one of:
- a separately reviewed DBA-controlled one-shot application with dual-control and external audit evidence (the fallback described in the OFQ-1 wave specification); or
- a revised least-privilege execution/ownership contract that preserves the F-02 same-principal requirement without broad runtime privileges.

The current branch deliberately does neither. This keeps F-06 operational rollout and F-02 fail-closed.

## 8. Provider-neutral Ubuntu Server attestor added

Added:
- `infra/txcore/ofq1_local_attestor.py` — root-owned one-shot local agent; target-ID-only interface, root-protected registry/DSN/key/incarnation, direct TLS, same-connection observation and mutation, durable one-use challenge ledger, local HMAC evidence; dev/test only.
- `infra/txcore/ofq1_local_attestor_tests.py` — offline negative guards.
- `infra/txcore/examples/ofq1-target-registry.example.json` and `infra/txcore/systemd/var3-ofq1-attestor.service`.
- Workflow compilation and offline test step.

The owner-operated Ubuntu host is now the selected provider-neutral trust anchor. This is not a cloud provider identity assertion and does not defend against root/kernel compromise or whole-host cloning. No deployment has been performed on the user's server. F-02 remains HIGH/OPEN pending real-host PG16/17 negative integration, independent security review and accepted B-01/B-02/B-03 evidence; operational F-06 remains blocked.
