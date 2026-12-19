#!/usr/bin/env python3
"""Verify retrieval of the original signed ACK after an audit lookup says FOUND."""
from __future__ import annotations
from typing import Protocol, runtime_checkable
from ofq1_trust_contracts import SequencedAuditAcknowledgement, TrustUnavailable, TrustedKeyRegistry, verify_sequenced_audit_ack
from ofq1_audit_provider_recovery import AuditAppendRequest, SignedAuditLookupReceipt, verify_audit_lookup_receipt
from ofq1_audit_cursor import SignedAuditCursor, verify_cursor_ack_pair

@runtime_checkable
class ExternalAuditAckReader(Protocol):
    """Read-only retrieval by immutable event ID; returns the original ACK."""
    def fetch_original_ack(self, *, event_id: str) -> SequencedAuditAcknowledgement: ...

def verify_found_audit_ack(lookup: SignedAuditLookupReceipt, ack: SequencedAuditAcknowledgement,
    request: AuditAppendRequest, *, expected_lookup_signer: str,
    lookup_key_registry: TrustedKeyRegistry, expected_ack_signer: str,
    ack_key_registry: TrustedKeyRegistry, expected_sequence: int,
    expected_previous_event_digest: str, now) -> SequencedAuditAcknowledgement:
    """Verify FOUND evidence and original ACK against the exact append request."""
    status = verify_audit_lookup_receipt(lookup, request,
        expected_lookup_id=expected_lookup_id, max_age_seconds=lookup_max_age_seconds,
        expected_signer_identity=expected_lookup_signer, key_registry=lookup_key_registry, now=now)
    if status != "FOUND":
        raise TrustUnavailable("original ACK retrieval requires a verified FOUND lookup")
    if lookup.event_id != ack.event_id:
        raise TrustUnavailable("retrieved ACK event ID differs from FOUND lookup")
    if lookup.event_digest != ack.event_digest:
        raise TrustUnavailable("retrieved ACK digest differs from FOUND lookup")
    verify_sequenced_audit_ack(ack, expected_event_type=request.event_type,
        idempotency_key=request.idempotency_key, correlation_id=request.correlation_id,
        target_identity=request.target_identity, payload_digest=request.payload_digest,
        expected_sequence=expected_sequence,
        expected_previous_event_digest=expected_previous_event_digest,
        expected_signer_identity=expected_ack_signer, key_registry=ack_key_registry, now=now)
    return ack

def verify_found_ack_against_cursor(lookup: SignedAuditLookupReceipt,
    ack: SequencedAuditAcknowledgement, request: AuditAppendRequest,
    cursor: SignedAuditCursor, *, expected_lookup_signer: str,
    lookup_key_registry: TrustedKeyRegistry, expected_cursor_signer: str,
    cursor_key_registry: TrustedKeyRegistry, expected_ack_signer: str,
    ack_key_registry: TrustedKeyRegistry, stream_id: str, now) -> tuple[int, str]:
    """Bind recovered ACK to the freshly loaded signed cursor successor."""
    verify_found_audit_ack(lookup, ack, request,
        expected_lookup_id=expected_lookup_id, lookup_max_age_seconds=lookup_max_age_seconds,
        expected_lookup_signer=expected_lookup_signer, lookup_key_registry=lookup_key_registry,
        expected_ack_signer=expected_ack_signer, ack_key_registry=ack_key_registry,
        expected_sequence=cursor.sequence + 1,
        expected_previous_event_digest=cursor.last_event_digest, now=now)
    return verify_cursor_ack_pair(cursor, ack, stream_id=stream_id,
        target_identity=request.target_identity, expected_signer_identity=expected_cursor_signer,
        key_registry=cursor_key_registry, now=now)
