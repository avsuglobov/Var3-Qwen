#!/usr/bin/env python3
"""Fail-closed recovery contract for uncertain external audit append outcomes."""
from __future__ import annotations
from dataclasses import dataclass
from datetime import timezone
from typing import Literal, Protocol, runtime_checkable
from ofq1_trust_contracts import (SequencedAuditAcknowledgement, TrustUnavailable,
 TrustedKeyRegistry, _canonical_json_bytes, _parse_utc, _require_sha256_digest,
 _require_token, _trusted_key, _verify_ed25519, verify_sequenced_audit_ack)

@dataclass(frozen=True)
class AuditAppendRequest:
    idempotency_key: str
    event_type: str
    correlation_id: str
    target_identity: str
    payload_digest: str
    attempt_started_at: str

@dataclass(frozen=True)
class SignedAuditLookupReceipt:
    lookup_id: str
    idempotency_key: str
    request_digest: str
    target_identity: str
    status: Literal["FOUND", "ABSENT", "UNKNOWN"]
    observed_at: str
    covers_through: str
    consistency_position: str
    authoritative: bool
    linearizable: bool
    no_pending_write: bool
    event_id: str | None
    event_digest: str | None
    key_id: str
    signature: bytes

@runtime_checkable
class ExternalAuditProviderRecovery(Protocol):
    """Same key/same immutable request returns same event; changed request conflicts."""
    def lookup_by_idempotency_key(self, *, request: AuditAppendRequest,
                                  lookup_id: str) -> SignedAuditLookupReceipt: ...

def audit_append_request_digest(request: AuditAppendRequest) -> str:
    import hashlib
    if not isinstance(request, AuditAppendRequest):
        raise TrustUnavailable("unexpected audit append request type")
    payload = {
      "idempotency_key": _require_token(request.idempotency_key, "idempotency_key", max_length=512),
      "event_type": _require_token(request.event_type, "event_type", max_length=128),
      "correlation_id": _require_token(request.correlation_id, "correlation_id", max_length=512),
      "target_identity": _require_token(request.target_identity, "target_identity"),
      "payload_digest": _require_sha256_digest(request.payload_digest, "payload_digest"),
    }
    return "sha256:" + hashlib.sha256(_canonical_json_bytes("OFQ1_AUDIT_APPEND_REQUEST", payload)).hexdigest()

def audit_lookup_signing_bytes(receipt: SignedAuditLookupReceipt) -> bytes:
    if not isinstance(receipt, SignedAuditLookupReceipt):
        raise TrustUnavailable("unexpected audit lookup receipt type")
    if receipt.status not in ("FOUND", "ABSENT", "UNKNOWN"):
        raise TrustUnavailable("invalid audit lookup status")
    for field in ("authoritative", "linearizable", "no_pending_write"):
        if type(getattr(receipt, field)) is not bool:
            raise TrustUnavailable("audit lookup authority flags must be strict booleans")
    if receipt.status == "FOUND":
        event_id = _require_token(receipt.event_id, "event_id", max_length=512)
        event_digest = _require_sha256_digest(receipt.event_digest, "event_digest")
    else:
        if receipt.event_id is not None or receipt.event_digest is not None:
            raise TrustUnavailable("non-FOUND lookup cannot carry event identity")
        event_id = event_digest = None
    return _canonical_json_bytes("OFQ1_EXTERNAL_AUDIT_LOOKUP", {
      "lookup_id": _require_token(receipt.lookup_id, "lookup_id", max_length=256),
      "idempotency_key": _require_token(receipt.idempotency_key, "idempotency_key", max_length=512),
      "request_digest": _require_sha256_digest(receipt.request_digest, "request_digest"),
      "target_identity": _require_token(receipt.target_identity, "target_identity"),
      "status": receipt.status,
      "observed_at": _parse_utc(receipt.observed_at, "observed_at").isoformat(),
      "covers_through": _parse_utc(receipt.covers_through, "covers_through").isoformat(),
      "consistency_position": _require_token(receipt.consistency_position, "consistency_position", max_length=512),
      "authoritative": receipt.authoritative, "linearizable": receipt.linearizable,
      "no_pending_write": receipt.no_pending_write, "event_id": event_id,
      "event_digest": event_digest,
      "key_id": _require_token(receipt.key_id, "key_id", max_length=128),
    })

def verify_audit_lookup_receipt(receipt: SignedAuditLookupReceipt, request: AuditAppendRequest,
    *, expected_lookup_id: str, max_age_seconds: int,
    expected_signer_identity: str, key_registry: TrustedKeyRegistry, now) -> str:
    if not isinstance(receipt, SignedAuditLookupReceipt):
        raise TrustUnavailable("unexpected audit lookup receipt type")
    if receipt.lookup_id != _require_token(expected_lookup_id, "expected lookup_id", max_length=256):
        raise TrustUnavailable("lookup challenge ID mismatch")
    if type(max_age_seconds) is not int or max_age_seconds <= 0:
        raise TrustUnavailable("lookup maximum age must be a positive integer")
    if receipt.idempotency_key != request.idempotency_key:
        raise TrustUnavailable("lookup idempotency key mismatch")
    if receipt.request_digest != audit_append_request_digest(request):
        raise TrustUnavailable("lookup immutable request digest mismatch")
    if receipt.target_identity != request.target_identity:
        raise TrustUnavailable("lookup target mismatch")
    for field in ("authoritative", "linearizable", "no_pending_write"):
        if type(getattr(receipt, field)) is not bool or getattr(receipt, field) is not True:
            raise TrustUnavailable("lookup lacks required " + field + " assertion")
    if not hasattr(now, "tzinfo") or now.tzinfo is None or now.utcoffset() is None:
        raise TrustUnavailable("lookup verifier clock must be timezone-aware")
    now = now.astimezone(timezone.utc)
    observed = _parse_utc(receipt.observed_at, "observed_at")
    covers = _parse_utc(receipt.covers_through, "covers_through")
    started = _parse_utc(request.attempt_started_at, "attempt_started_at")
    if observed > now or covers < started or covers > observed:
        raise TrustUnavailable("lookup does not provide a valid coverage interval for the append attempt")
    if (now - observed).total_seconds() > max_age_seconds:
        raise TrustUnavailable("lookup receipt is stale for the configured recovery policy")
    if not isinstance(receipt.signature, bytes) or not receipt.signature:
        raise TrustUnavailable("lookup signature must be non-empty bytes")
    key = _trusted_key(key_registry, receipt.key_id, "external-audit-lookup", now)
    if key.principal_identity != _require_token(expected_signer_identity, "expected signer", max_length=256):
        raise TrustUnavailable("lookup signer identity mismatch")
    _verify_ed25519(key.public_key, receipt.signature, audit_lookup_signing_bytes(receipt))
    return receipt.status

def classify_audit_append_recovery(receipt: SignedAuditLookupReceipt, request: AuditAppendRequest,
    *, expected_lookup_id: str, max_age_seconds: int,
    expected_signer_identity: str, key_registry: TrustedKeyRegistry, now) -> str:
    status = verify_audit_lookup_receipt(receipt, request,
      expected_lookup_id=expected_lookup_id, max_age_seconds=max_age_seconds,
      expected_signer_identity=expected_signer_identity, key_registry=key_registry, now=now)
    if status == "UNKNOWN":
        raise TrustUnavailable("append outcome remains unknown; retain hold and stop")
    if status == "FOUND":
        raise TrustUnavailable("event exists; fetch and verify original signed ACK before cursor reconciliation")
    if status != "ABSENT":
        raise TrustUnavailable("unrecognized audit recovery state")
    return "RETRY_SAME_KEY_AND_IMMUTABLE_REQUEST"
