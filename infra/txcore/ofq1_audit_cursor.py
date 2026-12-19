#!/usr/bin/env python3
"""Fail-closed contract for authenticated, durable OFQ-1 audit cursors.

This module defines verification and CAS adapter contracts only. It ships no
production cursor store or provider and cannot authorize a mutating runner.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol, runtime_checkable

from ofq1_trust_contracts import (
    SequencedAuditAcknowledgement, TrustUnavailable, TrustedEd25519Key, TrustedKeyRegistry,
    _canonical_json_bytes, _parse_utc, _require_sha256_digest, _require_token,
    _trusted_key, _verify_ed25519, audit_ack_event_digest,
    verify_sequenced_audit_ack,
)


@dataclass(frozen=True)
class SignedAuditCursor:
    stream_id: str
    target_identity: str
    sequence: int
    last_event_digest: str
    revision: int
    issued_at: str
    expires_at: str
    key_id: str
    signature: bytes
    durable: bool
    authenticated: bool


@dataclass(frozen=True)
class CursorAdvanceReceipt:
    stream_id: str
    target_identity: str
    previous_revision: int
    revision: int
    sequence: int
    last_event_digest: str
    durable: bool
    atomic: bool
    authenticated: bool


@runtime_checkable
class AuditCursorStore(Protocol):
    """External linearizable store; compare-and-swap must be durable across failover.

    load() must return an authenticated, fresh signed cursor. advance_once()
    must atomically compare (revision, sequence, digest) and persist exactly
    one successor. An unknown outcome is not retryable without reconciliation.
    """
    def load(self, *, stream_id: str, target_identity: str) -> SignedAuditCursor: ...
    def advance_once(
        self, *, stream_id: str, target_identity: str, expected_revision: int,
        expected_sequence: int, expected_digest: str, next_sequence: int,
        next_digest: str, idempotency_key: str,
    ) -> CursorAdvanceReceipt: ...


def cursor_signing_bytes(cursor: SignedAuditCursor) -> bytes:
    if not isinstance(cursor, SignedAuditCursor):
        raise TrustUnavailable("audit cursor has an unexpected type")
    if type(cursor.sequence) is not int or cursor.sequence < 0:
        raise TrustUnavailable("audit cursor sequence must be a non-negative integer")
    if type(cursor.revision) is not int or cursor.revision < 0:
        raise TrustUnavailable("audit cursor revision must be a non-negative integer")
    if type(cursor.durable) is not bool or type(cursor.authenticated) is not bool:
        raise TrustUnavailable("audit cursor trust flags must be strict booleans")
    return _canonical_json_bytes("OFQ1_EXTERNAL_AUDIT_CURSOR", {
        "stream_id": _require_token(cursor.stream_id, "cursor stream_id", max_length=256),
        "target_identity": _require_token(cursor.target_identity, "cursor target_identity"),
        "sequence": cursor.sequence,
        "last_event_digest": _require_sha256_digest(cursor.last_event_digest, "cursor last_event_digest"),
        "revision": cursor.revision,
        "issued_at": _parse_utc(cursor.issued_at, "cursor issued_at").isoformat(),
        "expires_at": _parse_utc(cursor.expires_at, "cursor expires_at").isoformat(),
        "key_id": _require_token(cursor.key_id, "cursor key_id", max_length=128),
        "durable": cursor.durable,
        "authenticated": cursor.authenticated,
    })


def verify_signed_audit_cursor(
    cursor: SignedAuditCursor, *, stream_id: str, target_identity: str,
    expected_signer_identity: str, key_registry: TrustedKeyRegistry, now,
    max_lifetime_seconds: int = 120,
) -> SignedAuditCursor:
    from datetime import timezone
    if not isinstance(cursor, SignedAuditCursor):
        raise TrustUnavailable("audit cursor has an unexpected type")
    if cursor.stream_id != _require_token(stream_id, "expected cursor stream_id", max_length=256):
        raise TrustUnavailable("audit cursor stream mismatch")
    if cursor.target_identity != _require_token(target_identity, "expected cursor target"):
        raise TrustUnavailable("audit cursor target mismatch")
    if type(cursor.durable) is not bool or cursor.durable is not True:
        raise TrustUnavailable("audit cursor is not confirmed durable")
    if type(cursor.authenticated) is not bool or cursor.authenticated is not True:
        raise TrustUnavailable("audit cursor is not authenticated")
    if not hasattr(now, "tzinfo") or now.tzinfo is None or now.utcoffset() is None:
        raise TrustUnavailable("audit cursor verifier clock must be timezone-aware")
    now = now.astimezone(timezone.utc)
    issued = _parse_utc(cursor.issued_at, "cursor issued_at")
    expires = _parse_utc(cursor.expires_at, "cursor expires_at")
    if type(max_lifetime_seconds) is not int or max_lifetime_seconds <= 0:
        raise TrustUnavailable("cursor maximum lifetime must be positive")
    if expires <= now or issued > now or expires <= issued:
        raise TrustUnavailable("audit cursor is outside its validity interval")
    if (expires - issued).total_seconds() > max_lifetime_seconds:
        raise TrustUnavailable("audit cursor lifetime exceeds policy")
    signer = _require_token(expected_signer_identity, "expected cursor signer", max_length=256)
    key = _trusted_key(key_registry, cursor.key_id, "external-audit-cursor", now)
    if key.principal_identity != signer:
        raise TrustUnavailable("audit cursor signer identity mismatch")
    if not isinstance(cursor.signature, bytes) or not cursor.signature:
        raise TrustUnavailable("audit cursor signature must be non-empty bytes")
    _verify_ed25519(key.public_key, cursor.signature, cursor_signing_bytes(cursor))
    return cursor


def verify_historical_signed_audit_cursor(
    cursor: SignedAuditCursor, *, stream_id: str, target_identity: str,
    expected_signer_identity: str, key_registry: TrustedKeyRegistry, now,
    max_lifetime_seconds: int = 120,
) -> SignedAuditCursor:
    """Verify a cached predecessor at its signed issuance time during recovery.

    This does NOT make an expired cursor current or usable for a new CAS. It
    only authenticates the immutable historical predecessor. The registry
    lookup must still be fresh/authenticated and the signing key must not be
    currently revoked. The key must have been within its validity interval at
    cursor issuance. The freshly loaded current cursor is always verified by
    verify_signed_audit_cursor().
    """
    from datetime import timezone
    if not isinstance(cursor, SignedAuditCursor):
        raise TrustUnavailable("historical audit cursor has an unexpected type")
    if cursor.stream_id != _require_token(stream_id, "expected cursor stream_id", max_length=256):
        raise TrustUnavailable("historical audit cursor stream mismatch")
    if cursor.target_identity != _require_token(target_identity, "expected cursor target"):
        raise TrustUnavailable("historical audit cursor target mismatch")
    if type(cursor.durable) is not bool or cursor.durable is not True:
        raise TrustUnavailable("historical audit cursor is not confirmed durable")
    if type(cursor.authenticated) is not bool or cursor.authenticated is not True:
        raise TrustUnavailable("historical audit cursor is not authenticated")
    if not hasattr(now, "tzinfo") or now.tzinfo is None or now.utcoffset() is None:
        raise TrustUnavailable("historical cursor verifier clock must be timezone-aware")
    now = now.astimezone(timezone.utc)
    issued = _parse_utc(cursor.issued_at, "historical cursor issued_at")
    expires = _parse_utc(cursor.expires_at, "historical cursor expires_at")
    if issued > now or expires <= issued:
        raise TrustUnavailable("historical cursor issuance interval is invalid")
    if type(max_lifetime_seconds) is not int or max_lifetime_seconds <= 0:
        raise TrustUnavailable("historical cursor maximum lifetime must be positive")
    if (expires - issued).total_seconds() > max_lifetime_seconds:
        raise TrustUnavailable("historical cursor lifetime exceeds policy")
    if not isinstance(key_registry, TrustedKeyRegistry):
        raise TrustUnavailable("trusted cursor key registry is unavailable")
    try:
        key = key_registry.get_key(cursor.key_id)
    except Exception as exc:
        raise TrustUnavailable("historical cursor key lookup failed") from exc
    if not isinstance(key, TrustedEd25519Key):
        raise TrustUnavailable("historical cursor key record has an unexpected type")
    _require_token(key.key_id, "historical cursor key_id", max_length=128)
    if key.key_id != cursor.key_id or key.purpose != "external-audit-cursor":
        raise TrustUnavailable("historical cursor key identity or purpose mismatch")
    if key.principal_identity != _require_token(expected_signer_identity, "expected cursor signer", max_length=256):
        raise TrustUnavailable("historical cursor signer identity mismatch")
    if type(key.authenticated) is not bool or key.authenticated is not True:
        raise TrustUnavailable("historical cursor key record is not authenticated")
    if type(key.fresh) is not bool or key.fresh is not True:
        raise TrustUnavailable("historical cursor key registry response is stale")
    if type(key.revoked) is not bool or key.revoked:
        raise TrustUnavailable("historical cursor signing key is revoked")
    if not isinstance(key.public_key, bytes) or len(key.public_key) != 32:
        raise TrustUnavailable("historical cursor Ed25519 key must be 32 bytes")
    key_start = _parse_utc(key.valid_from, "historical cursor key valid_from")
    key_end = _parse_utc(key.valid_until, "historical cursor key valid_until")
    if key_end <= key_start or issued < key_start or issued >= key_end:
        raise TrustUnavailable("historical cursor key was not valid at cursor issuance")
    if not isinstance(cursor.signature, bytes) or not cursor.signature:
        raise TrustUnavailable("historical cursor signature must be non-empty bytes")
    _verify_ed25519(key.public_key, cursor.signature, cursor_signing_bytes(cursor))
    return cursor


def verify_cursor_ack_pair(
    cursor: SignedAuditCursor, ack: SequencedAuditAcknowledgement, *,
    stream_id: str, target_identity: str, expected_signer_identity: str,
    key_registry: TrustedKeyRegistry, now,
) -> tuple[int, str]:
    """Return exact next sequence and predecessor after authenticating cursor.

    ACK signature/request binding is separately checked by
    verify_sequenced_audit_ack(); this function binds it to the cursor.
    """
    verify_signed_audit_cursor(
        cursor, stream_id=stream_id, target_identity=target_identity,
        expected_signer_identity=expected_signer_identity,
        key_registry=key_registry, now=now,
    )
    if not isinstance(ack, SequencedAuditAcknowledgement):
        raise TrustUnavailable("audit acknowledgement has an unexpected type")
    if ack.target_identity != target_identity:
        raise TrustUnavailable("cursor/ack target mismatch")
    if ack.sequence != cursor.sequence + 1:
        raise TrustUnavailable("audit acknowledgement is not the cursor successor")
    if ack.previous_event_digest != cursor.last_event_digest:
        raise TrustUnavailable("audit acknowledgement does not extend the cursor digest")
    if ack.event_digest != audit_ack_event_digest(ack):
        raise TrustUnavailable("audit acknowledgement event digest mismatch")
    return cursor.sequence + 1, cursor.last_event_digest


def validate_cursor_advance_receipt(
    receipt: CursorAdvanceReceipt, *, stream_id: str, target_identity: str,
    previous_revision: int, next_sequence: int, next_digest: str,
) -> int:
    """Check receipt binding; flags remain adapter assertions, not proof."""
    if not isinstance(receipt, CursorAdvanceReceipt):
        raise TrustUnavailable("cursor store returned an unexpected receipt type")
    if receipt.stream_id != stream_id or receipt.target_identity != target_identity:
        raise TrustUnavailable("cursor advance receipt target/stream mismatch")
    if type(receipt.previous_revision) is not int or receipt.previous_revision != previous_revision:
        raise TrustUnavailable("cursor advance receipt previous revision mismatch")
    if type(receipt.revision) is not int or receipt.revision != previous_revision + 1:
        raise TrustUnavailable("cursor revision did not advance exactly once")
    if type(receipt.sequence) is not int or receipt.sequence != next_sequence:
        raise TrustUnavailable("cursor advance receipt sequence mismatch")
    if _require_sha256_digest(receipt.last_event_digest, "receipt last_event_digest") != next_digest:
        raise TrustUnavailable("cursor advance receipt digest mismatch")
    for field in ("durable", "atomic", "authenticated"):
        value = getattr(receipt, field)
        if type(value) is not bool or value is not True:
            raise TrustUnavailable("cursor advance is not confirmed " + field)
    return receipt.revision



class CursorAdvanceUnknown(TrustUnavailable):
    """CAS may have committed; reconcile a fresh signed cursor before retry."""


def advance_cursor_once(
    store: AuditCursorStore, cursor: SignedAuditCursor,
    ack: SequencedAuditAcknowledgement, *, stream_id: str,
    target_identity: str, expected_signer_identity: str,
    key_registry: TrustedKeyRegistry, ack_key_registry: TrustedKeyRegistry,
    ack_signer_identity: str, expected_event_type: str, correlation_id: str,
    payload_digest: str, now, idempotency_key: str,
) -> int:
    """Verify cursor and ACK, then attempt one CAS; never retry ambiguity."""
    verify_cursor_ack_pair(
        cursor, ack, stream_id=stream_id, target_identity=target_identity,
        expected_signer_identity=expected_signer_identity,
        key_registry=key_registry, now=now,
    )
    verify_sequenced_audit_ack(
        ack, expected_event_type=expected_event_type,
        idempotency_key=idempotency_key, correlation_id=correlation_id,
        target_identity=target_identity, payload_digest=payload_digest,
        expected_sequence=cursor.sequence + 1,
        expected_previous_event_digest=cursor.last_event_digest,
        expected_signer_identity=ack_signer_identity,
        key_registry=ack_key_registry, now=now,
    )
    _require_token(idempotency_key, "cursor advance idempotency_key", max_length=512)
    try:
        receipt = store.advance_once(
            stream_id=stream_id, target_identity=target_identity,
            expected_revision=cursor.revision, expected_sequence=cursor.sequence,
            expected_digest=cursor.last_event_digest,
            next_sequence=ack.sequence, next_digest=ack.event_digest,
            idempotency_key=idempotency_key,
        )
    except Exception as exc:
        raise CursorAdvanceUnknown(
            "cursor CAS outcome is unknown; load and authenticate a fresh cursor before any retry"
        ) from exc
    try:
        return validate_cursor_advance_receipt(
            receipt, stream_id=stream_id, target_identity=target_identity,
            previous_revision=cursor.revision, next_sequence=ack.sequence,
            next_digest=ack.event_digest,
        )
    except TrustUnavailable as exc:
        raise CursorAdvanceUnknown(
            "cursor CAS receipt is not trustworthy; reconcile using a fresh authenticated cursor"
        ) from exc


def reconcile_cursor_advance(
    observed: SignedAuditCursor, original: SignedAuditCursor,
    ack: SequencedAuditAcknowledgement, *, stream_id: str,
    target_identity: str, expected_signer_identity: str,
    key_registry: TrustedKeyRegistry, ack_key_registry: TrustedKeyRegistry,
    ack_signer_identity: str, expected_event_type: str, correlation_id: str,
    payload_digest: str, idempotency_key: str, now,
) -> str:
    """Classify an uncertain CAS using a freshly authenticated cursor.

    ADVANCED means this exact ACK is now the cursor head.
    NOT_ADVANCED means the cursor is byte-for-byte at the previous logical
    position and a retry may be considered with the SAME provider idempotency
    key and immutable event. Any other state is a hard stop.
    """
    # Re-authenticate the cached pre-CAS cursor as recovery may run in a
    # separate process; never trust caller-supplied prior revision/digest.
    verify_historical_signed_audit_cursor(
        original, stream_id=stream_id, target_identity=target_identity,
        expected_signer_identity=expected_signer_identity,
        key_registry=key_registry, now=now,
    )
    verify_signed_audit_cursor(
        observed, stream_id=stream_id, target_identity=target_identity,
        expected_signer_identity=expected_signer_identity,
        key_registry=key_registry, now=now,
    )
    verify_sequenced_audit_ack(
        ack, expected_event_type=expected_event_type,
        idempotency_key=idempotency_key, correlation_id=correlation_id,
        target_identity=target_identity, payload_digest=payload_digest,
        expected_sequence=original.sequence + 1,
        expected_previous_event_digest=original.last_event_digest,
        expected_signer_identity=ack_signer_identity,
        key_registry=ack_key_registry, now=now,
    )
    if (observed.sequence == ack.sequence
        and observed.last_event_digest == ack.event_digest
        and observed.revision == original.revision + 1):
        return "ADVANCED"
    if (observed.sequence == original.sequence
        and observed.last_event_digest == original.last_event_digest
        and observed.revision == original.revision):
        return "NOT_ADVANCED"
    raise TrustUnavailable(
        "cursor is divergent from both the prior head and the expected ACK; execution must stop"
    )
