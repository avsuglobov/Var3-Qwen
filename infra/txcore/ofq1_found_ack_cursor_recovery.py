#!/usr/bin/env python3
"""Classify the cursor state after recovering an original FOUND audit ACK.

This is a fail-closed contract helper. It does not append audit events, load a
cursor, or execute a CAS; callers must obtain a fresh signed cursor and use
the existing one-shot advance/reconciliation contracts.
"""
from __future__ import annotations

from dataclasses import dataclass

from ofq1_trust_contracts import (
    SequencedAuditAcknowledgement, TrustUnavailable, TrustedKeyRegistry,
)
from ofq1_audit_provider_recovery import AuditAppendRequest, SignedAuditLookupReceipt
from ofq1_audit_cursor import SignedAuditCursor, verify_signed_audit_cursor
from ofq1_found_ack_recovery import verify_found_audit_ack


@dataclass(frozen=True)
class FoundAckCursorDecision:
    """A verified decision; NOT_ADVANCED carries the exact one-shot CAS base."""
    status: str
    stream_id: str
    target_identity: str
    expected_revision: int | None
    expected_sequence: int
    expected_digest: str


def classify_found_ack_cursor(
    lookup: SignedAuditLookupReceipt,
    ack: SequencedAuditAcknowledgement,
    request: AuditAppendRequest,
    cursor: SignedAuditCursor,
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
) -> FoundAckCursorDecision:
    """Return ALREADY_ADVANCED or NOT_ADVANCED; every other state is STOP.

    The FOUND receipt and original ACK are re-verified against the immutable
    append request on every invocation. The supplied cursor is independently
    signature/identity/freshness checked. This function never retries CAS.
    """
    if not isinstance(request, AuditAppendRequest):
        raise TrustUnavailable("append request has an unexpected type")
    if not isinstance(ack, SequencedAuditAcknowledgement):
        raise TrustUnavailable("audit acknowledgement has an unexpected type")
    verify_signed_audit_cursor(
        cursor,
        stream_id=stream_id,
        target_identity=request.target_identity,
        expected_signer_identity=expected_cursor_signer,
        key_registry=cursor_key_registry,
        now=now,
    )
    verify_found_audit_ack(
        lookup,
        ack,
        request,
        expected_lookup_id=expected_lookup_id,
        lookup_max_age_seconds=lookup_max_age_seconds,
        expected_lookup_signer=expected_lookup_signer,
        lookup_key_registry=lookup_key_registry,
        expected_ack_signer=expected_ack_signer,
        ack_key_registry=ack_key_registry,
        expected_sequence=ack.sequence,
        expected_previous_event_digest=ack.previous_event_digest,
        now=now,
    )
    if cursor.sequence == ack.sequence and cursor.last_event_digest == ack.event_digest:
        return FoundAckCursorDecision(
            "ALREADY_ADVANCED", stream_id, request.target_identity,
            None, ack.sequence, ack.event_digest,
        )
    if (cursor.sequence == ack.sequence - 1
        and cursor.last_event_digest == ack.previous_event_digest):
        return FoundAckCursorDecision(
            "NOT_ADVANCED", stream_id, request.target_identity,
            cursor.revision, cursor.sequence, cursor.last_event_digest,
        )
    raise TrustUnavailable(
        "fresh cursor is neither the ACK predecessor nor the exact ACK head; STOP"
    )
