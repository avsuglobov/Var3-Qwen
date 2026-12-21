# W-2.1.1d — Rotation and revocation implementation contract

**Status:** implementation contract for the stacked W-2.1.1d/e work branch. No database or infrastructure operation has been run.  
**Depends on:** W-2.1.1a/b and W-2.1.1c branch `implementation/w-2-1-1c-tac-keyring-backend`.  
**Scope:** local disposable PostgreSQL 16/17 and local dev/test keyrings only. Staging/production remain fail-closed.

## 1. Compatibility decision: F-06 takes precedence over zero-downtime rotation

The original OAD-04 §7 describes a 1→2→1 active-key overlap. F-06 establishes that this overlap is incompatible with the required database invariant of at most one active key. W-2.1.1d therefore uses a controlled rotation window with a bounded authentication pause rather than claiming both guarantees simultaneously.

The target invariant is:

`count(*) WHERE enabled AND retired_at IS NULL = 1`

The final database transition is **retire-first + insert/enable-new in one transaction**. This is compatible with the OFQ-1 partial unique index. No intermediate committed state with zero or two active keys is allowed.

## 2. Planned rotation protocol

1. **Preflight:** verify environment, target DB metadata, current keyring owner/mode, exactly one active DB key, exact matching old key_id, no pending recovery artifacts, and the expected OFQ-1 index state. Any mismatch stops.
2. **Prepare:** generate a new CSPRNG secret in process; create a protected staged keyring containing the old and new records (0600, parent 0700), but do not activate the new DB row. The staged file is never logged or committed.
3. **Quiesce issuance:** stop new TAC issuance on all application replicas; verify the issuer is quiesced. This is a local rehearsal control in W-2.1.1d, not a production deployment feature.
4. **Drain:** wait at least the maximum accepted TAC TTL (120 seconds) plus a configured safety margin. Do not infer drain from a sleep alone: the implementation records start/end and requires the caller to confirm all issuer replicas are quiesced.
5. **Atomic DB switch:** in one transaction, lock `app.actor_context_keys`, re-check the single-active invariant and old key identity, set old row `enabled=false, retired_at=now()`, insert the new row as enabled with parameterized values, verify exactly one active row, and commit. Rollback restores the old active row if any statement or postcondition fails.
6. **Publish runtime keyring:** atomically publish a keyring containing only the new active key; verify 0600, owner, environment and key_id. Restart/reload backend only after successful DB commit and publication. Resume TAC issuance only after all replicas report the new key metadata.
7. **Postflight:** validate DB/keyring correspondence, run positive establish with the new key and negative establish with the retired key, verify nonce history unchanged, and write a sanitized operation result. No secret or fingerprint is emitted.
8. **Recovery:** if DB commit succeeded but keyring publication failed, keep issuance quiesced; recover by re-publishing the already-generated new key from the protected staged file. Never reactivate the retired key automatically. If staged material is lost, stop and require a new key_id/provisioning operation. If DB outcome is UNKNOWN, reconcile DB state before any retry.

The maximum 120-second TAC TTL is a protocol property, not a promise that a complete rolling deployment is available during the rotation. Controlled auth unavailability is an explicit safety trade-off.

## 3. Emergency revoke / compromised key

- Quiesce TAC issuance.
- In one transaction set the selected key `enabled=false, retired_at=now()`; do not delete the row or nonce history.
- Verify it is no longer active and a synthetic establish attempt using that key is rejected.
- Remove the compromised key from the delivered keyring and restart/reload all replicas.
- Provision a replacement under a new key_id using the normal controlled rotation path.
- Record incident metadata outside the public repository. Never restore or re-enable a compromised key.

## 4. F-06 / OFQ-1 compatibility gate

- If the OFQ-1 partial unique index exists and is valid, the transaction above is compatible.
- If the index is absent, W-2.1.1d still performs pre/post count checks and locks, but must label F-06 as residual; it must not claim global prevention.
- If an index with the expected name exists but is invalid or has a different predicate, stop. Do not drop/rebuild automatically.
- The accepted W-2.1.1a adapter and its accepted test suite remain unchanged. Rotation uses a separate narrowly-scoped operation and parameterized SQL.
- OFQ-1 application is a separate, explicitly gated corrective operation. This document does not apply DDL.

## 5. Acceptance tests

Required on disposable PG16 and PG17:
- normal rotation preserves exactly one active key before, during and after commit;
- transaction failure before commit restores the old active row;
- second active key is rejected by the unique index when OFQ-1 is installed;
- old key rejected after commit; new key accepted after commit;
- no key row is deleted and nonce history is unchanged;
- staged/published keyring always has valid atomic shape, 0600 file and 0700 parent;
- crash at each boundary is fail-closed and recoverable without automatic key reactivation;
- DB commit UNKNOWN requires reconciliation and cannot be blindly retried;
- revoke of unknown/already-retired key is idempotent only where exact state is verified; ambiguous state fails closed;
- all outputs and artifacts contain no secret or secret fingerprint.

## 6. Explicit limits

This contract is not staging/production authorization. It does not choose OD-02 protocol storage, OD-03 personnel separation, OD-05 production delivery, OD-06 break-glass custody, or D-11 staging credentials. It does not close F-06 until OFQ-1 DDL is implemented, independently reviewed, applied only to approved disposable targets, and verified.