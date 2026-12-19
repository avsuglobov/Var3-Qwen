#!/usr/bin/env python3
"""Single-attempt orchestration for FOUND audit ACK cursor recovery.

No audit append occurs here. The original signed ACK is verified by the
classifier and one-shot cursor advancement contract. An ambiguous CAS is
reconciled by a fresh authenticated cursor read and is never retried here.
"""
from __future__ import annotations

from dataclasses import dataclass

from ofq1_trust_contracts import (
    SequencedAuditAcknowledgement, TrustUnavailable, TrustedKeyRegistry,
)
from ofq1_audit_provider_recovery import AuditAppendRequest, SignedAuditLookupReceipt
from ofq1_audit_cursor import (
    AuditCursorStore, CursorAdvanceUnknown, SignedAuditCursor,
    advance_cursor_once, reconcile_cursor_advance,
)
from ofq1_found_ack_cursor_recovery import classify_found_ack_cursor


@dataclass(frozen=True)
class FoundAckCursorRecoveryResult:
    status: str
    revision: int | None


def recover_found_ack_cursor_once(
    store: AuditCursorStore,
    lookup: SignedAuditLookupReceipt,
    ack: SequencedAuditAcknowledgement,
    request: AuditAppendRequest,
    *,
    stream_id: str,
    expected_lookup_id: str,
    lookup_max_age_seconds: int,
    expected_lookup_signer: str,
    lookup_key_registry: TrustedKeyRegistry,
    expected_cursor_signer: str,
    cursor_key_registry: TrustedKeyRegistry,
    expected_ack_signer: str,
    ack_key_registry: TrustedKeyRegistry,
    now,
) -> FoundAckCursorRecoveryResult:
    """Load once, classify, perform at most one CAS, reconcile ambiguity.

    Outcomes:
    - ALREADY_ADVANCED: exact ACK is already the cursor head; no CAS.
    - ADVANCED: the one CAS returned a valid exact successor receipt.
    - RECONCILED_ADVANCED: uncertain CAS was proven committed by a fresh read.
    - STOP_NOT_ADVANCED: uncertain CAS was proven not committed; no retry here.
    - Any divergent/unverifiable state raises TrustUnavailable (hard stop).

    A NOT_ADVANCED result after an uncertain CAS deliberately does not retry.
    A separately authorized recovery attempt may be considered by a higher
    layer using the same immutable provider idempotency key and request.
    """
    if not isinstance(request, AuditAppendRequest):
        raise TrustUnavailable("append request has an unexpected type")
    if not isinstance(ack, SequencedAuditAcknowledgement):
        raise TrustUnavailable("audit acknowledgement has an unexpected type")

    try:
        original = store.load(stream_id=stream_id, target_identity=request.target_identity)
    except Exception as exc:
        raise TrustUnavailable("could not load an authenticated cursor; stop before CAS") from exc

    decision = classify_found_ack_cursor(
        lookup, ack, request, original,
        stream_id=stream_id,
        expected_lookup_id=expected_lookup_id,
        lookup_max_age_seconds=lookup_max_age_seconds,
        expected_lookup_signer=expected_lookup_signer,
        lookup_key_registry=lookup_key_registry,
        expected_cursor_signer=expected_cursor_signer,
        cursor_key_registry=cursor_key_registry,
        expected_ack_signer=expected_ack_signer,
        ack_key_registry=ack_key_registry,
        now=now,
    )
    if decision.status == "ALREADY_ADVANCED":
        return FoundAckCursorRecoveryResult("ALREADY_ADVANCED", None)
    if decision.status != "NOT_ADVANCED":
        raise TrustUnavailable("cursor classifier returned an unsupported state")
    if (decision.expected_revision != original.revision
        or decision.expected_sequence != original.sequence
        or decision.expected_digest != original.last_event_digest
        or decision.stream_id != stream_id
        or decision.target_identity != request.target_identity):
        raise TrustUnavailable("cursor classifier CAS base differs from freshly loaded cursor")

    try:
        revision = advance_cursor_once(
            store, original, ack,
            stream_id=stream_id,
            target_identity=request.target_identity,
            expected_signer_identity=expected_cursor_signer,
            key_registry=cursor_key_registry,
            ack_key_registry=ack_key_registry,
            ack_signer_identity=expected_ack_signer,
            expected_event_type=request.event_type,
            correlation_id=request.correlation_id,
            payload_digest=request.payload_digest,
            now=now,
            idempotency_key=request.idempotency_key,
        )
        return FoundAckCursorRecoveryResult("ADVANCED", revision)
    except CursorAdvanceUnknown:
        # The first CAS may have committed. Never call advance_once again.
        try:
            observed = store.load(stream_id=stream_id, target_identity=request.target_identity)
        except Exception as exc:
            raise TrustUnavailable(
                "CAS outcome is unknown and fresh cursor read failed; retain hold and STOP"
            ) from exc
        outcome = reconcile_cursor_advance(
            observed, original, ack,
            stream_id=stream_id,
            target_identity=request.target_identity,
            expected_signer_identity=expected_cursor_signer,
            key_registry=cursor_key_registry,
            ack_key_registry=ack_key_registry,
            ack_signer_identity=expected_ack_signer,
            expected_event_type=request.event_type,
            correlation_id=request.correlation_id,
            payload_digest=request.payload_digest,
            idempotency_key=request.idempotency_key,
            now=now,
        )
        if outcome == "ADVANCED":
            return FoundAckCursorRecoveryResult("RECONCILED_ADVANCED", observed.revision)
        if outcome == "NOT_ADVANCED":
            return FoundAckCursorRecoveryResult("STOP_NOT_ADVANCED", None)
        raise TrustUnavailable("cursor reconciliation returned an unsupported state")
