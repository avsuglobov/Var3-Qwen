#!/usr/bin/env python3
"""Trust-service contracts for OFQ-1.

Only interfaces and deny-by-default adapters are provided here. No local,
environment-variable, DSN-label or test-only implementation can satisfy a
production trust gate. Concrete adapters require selected platform contracts
and independent security review.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol, runtime_checkable


class TrustUnavailable(RuntimeError):
    """Raised when a mandatory trust service is absent or unavailable."""


@dataclass(frozen=True)
class BackendSession:
    database_name: str
    session_user: str
    current_user: str
    backend_pid: int
    backend_started_at: str
    server_started_at: str


@dataclass(frozen=True)
class TargetAttestation:
    attestation_id: str
    target_identity: str
    backend_binding_digest: str
    issued_at: str
    expires_at: str
    nonce: str
    signature: bytes
    key_id: str


@dataclass(frozen=True)
class Approval:
    approval_id: str
    operation_id: str
    operation_version: str
    target_identity: str
    checksum: str
    expires_at: str
    nonce: str
    approver_identity: str
    signature: bytes
    key_id: str = ""
    attempt_id: str = ""
    requester_identity: str = ""
    executor_identity: str = ""
    policy_version: str = ""


@dataclass(frozen=True)
class AuditAcknowledgement:
    event_id: str
    idempotency_key: str
    event_type: str
    correlation_id: str
    target_identity: str
    payload_digest: str
    durable: bool
    authenticated: bool


@dataclass(frozen=True)
class SequencedAuditAcknowledgement:
    """Signed, sequence-bound receipt from the external append-only audit service."""
    event_id: str
    idempotency_key: str
    event_type: str
    correlation_id: str
    target_identity: str
    payload_digest: str
    sequence: int
    previous_event_digest: str
    event_digest: str
    key_id: str
    signature: bytes
    durable: bool
    authenticated: bool


@dataclass(frozen=True)
class JournalEvidence:
    target_identity: str
    schema_fingerprint: str
    owner_identity: str
    grants_fingerprint: str
    constraints_fingerprint: str
    indexes_fingerprint: str


@runtime_checkable
class TargetAttestationVerifier(Protocol):
    def verify(
        self, session: BackendSession, attestation: TargetAttestation
    ) -> str: ...


@runtime_checkable
class ApprovalVerifier(Protocol):
    def consume_once(
        self, approval: Approval, *, operation_id: str,
        operation_version: str, target_identity: str, checksum: str,
        attempt_id: str, requester_identity: str, executor_identity: str,
        policy_version: str,
    ) -> str: ...


@runtime_checkable
class ExternalAuditChannel(Protocol):
    """Append-only external audit with durable idempotency semantics.

    The caller supplies a stable idempotency key for one logical event. A
    repeated request with the same key and identical immutable event fields
    must return the same persisted event; reuse with different fields must be
    rejected. The adapter must authenticate the acknowledgement and bind it
    to the exact key, type, correlation, target and payload digest.
    """
    def append_and_ack(
        self, *, idempotency_key: str, event_type: str, correlation_id: str,
        target_identity: str, payload_digest: str,
    ) -> AuditAcknowledgement: ...


@runtime_checkable
class ExecutionHoldService(Protocol):
    def acquire(self, *, target_identity: str, operation_id: str) -> str: ...
    def retain(self, *, hold_id: str, reason: str) -> None: ...


@runtime_checkable
class JournalContractVerifier(Protocol):
    def verify(self, *, target_identity: str, session: BackendSession) -> JournalEvidence: ...


def _require_token(value: object, field: str, *, max_length: int = 512) -> str:
    if (
        not isinstance(value, str)
        or not value
        or value != value.strip()
        or len(value) > max_length
        or any(ord(char) < 0x20 for char in value)
    ):
        raise TrustUnavailable(f"invalid {field}")
    return value


def _require_aware_timestamp(value: object, field: str) -> str:
    from datetime import datetime

    raw = _require_token(value, field, max_length=64)
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError as exc:
        raise TrustUnavailable(f"invalid {field}") from exc
    if parsed.tzinfo is None or parsed.utcoffset() is None:
        raise TrustUnavailable(f"{field} must include an explicit UTC offset")
    return raw


def validate_backend_session(session: BackendSession) -> BackendSession:
    if not isinstance(session, BackendSession):
        raise TrustUnavailable("backend session evidence has an unexpected type")
    _require_token(session.database_name, "database_name", max_length=128)
    session_user = _require_token(session.session_user, "session_user", max_length=128)
    current_user = _require_token(session.current_user, "current_user", max_length=128)
    if current_user != session_user:
        raise TrustUnavailable("role switching is not permitted for the trusted runner")
    if type(session.backend_pid) is not int or session.backend_pid <= 0:
        raise TrustUnavailable("backend PID must be a positive integer")
    _require_aware_timestamp(session.backend_started_at, "backend_started_at")
    _require_aware_timestamp(session.server_started_at, "server_started_at")
    return session


def validate_target_attestation(attestation: TargetAttestation) -> TargetAttestation:
    if not isinstance(attestation, TargetAttestation):
        raise TrustUnavailable("target attestation has an unexpected type")
    _require_token(attestation.attestation_id, "attestation_id")
    _require_token(attestation.target_identity, "target_identity")
    _require_token(attestation.backend_binding_digest, "backend_binding_digest", max_length=256)
    _require_aware_timestamp(attestation.issued_at, "issued_at")
    _require_aware_timestamp(attestation.expires_at, "expires_at")
    _require_token(attestation.nonce, "attestation nonce", max_length=256)
    _require_token(attestation.key_id, "attestation key_id", max_length=128)
    if not isinstance(attestation.signature, bytes) or not attestation.signature:
        raise TrustUnavailable("target attestation signature must be non-empty bytes")
    return attestation


def _require_principal_subject_id(value: object, field: str) -> str:
    """Require a canonical opaque IdP subject, never a display name or email alias."""
    import re
    token = _require_token(value, field, max_length=256)
    if re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,255}", token) is None:
        raise TrustUnavailable(
            f"{field} must be a canonical lowercase ASCII identity-provider subject ID"
        )
    return token


def validate_approval(approval: Approval) -> Approval:
    if not isinstance(approval, Approval):
        raise TrustUnavailable("approval evidence has an unexpected type")
    _require_token(approval.approval_id, "approval_id")
    _require_token(approval.operation_id, "approval operation_id")
    _require_token(approval.operation_version, "approval operation_version", max_length=128)
    _require_token(approval.target_identity, "approval target_identity")
    checksum = _require_token(approval.checksum, "approval checksum", max_length=80)
    import re
    if re.fullmatch(r"sha256:[0-9a-f]{64}", checksum) is None:
        raise TrustUnavailable("approval checksum must be a canonical SHA-256 digest")
    _require_aware_timestamp(approval.expires_at, "approval expires_at")
    _require_token(approval.nonce, "approval nonce", max_length=256)
    _require_principal_subject_id(approval.approver_identity, "approver_identity")
    _require_token(approval.key_id, "approval key_id", max_length=128)
    _require_token(approval.attempt_id, "approval attempt_id", max_length=256)
    requester = _require_principal_subject_id(approval.requester_identity, "approval requester_identity")
    executor = _require_principal_subject_id(approval.executor_identity, "approval executor_identity")
    _require_token(approval.policy_version, "approval policy_version", max_length=128)
    if requester == approval.approver_identity or executor == approval.approver_identity:
        raise TrustUnavailable("approval violates requester/approver/executor separation of duties")
    if not isinstance(approval.signature, bytes) or not approval.signature:
        raise TrustUnavailable("approval signature must be non-empty bytes")
    return approval


def validate_journal_evidence(evidence: JournalEvidence) -> JournalEvidence:
    if not isinstance(evidence, JournalEvidence):
        raise TrustUnavailable("journal evidence has an unexpected type")
    _require_token(evidence.target_identity, "journal target_identity")
    for field in (
        "schema_fingerprint", "owner_identity", "grants_fingerprint",
        "constraints_fingerprint", "indexes_fingerprint",
    ):
        _require_token(getattr(evidence, field), f"journal {field}", max_length=256)
    return evidence


def _canonical_timestamp(value: str, field: str) -> str:
    from datetime import timezone

    _require_aware_timestamp(value, field)
    from datetime import datetime
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return parsed.astimezone(timezone.utc).isoformat(timespec="microseconds").replace("+00:00", "Z")


def _canonical_json_bytes(domain: str, payload: dict[str, object]) -> bytes:
    import json

    _require_token(domain, "signature domain", max_length=128)
    envelope = {"domain": domain, "payload": payload, "version": 1}
    return json.dumps(
        envelope, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False
    ).encode("utf-8")


def backend_binding_digest(session: BackendSession) -> str:
    import hashlib

    validate_backend_session(session)
    payload = {
        "backend_pid": session.backend_pid,
        "backend_started_at": _canonical_timestamp(session.backend_started_at, "backend_started_at"),
        "database_name": session.database_name,
        "server_started_at": _canonical_timestamp(session.server_started_at, "server_started_at"),
        "session_user": session.session_user,
    }
    return "sha256:" + hashlib.sha256(
        _canonical_json_bytes("OFQ1_BACKEND_SESSION_BINDING", payload)
    ).hexdigest()


def target_attestation_signing_bytes(attestation: TargetAttestation) -> bytes:
    validate_target_attestation(attestation)
    return _canonical_json_bytes("OFQ1_TARGET_ATTESTATION", {
        "attestation_id": attestation.attestation_id,
        "backend_binding_digest": attestation.backend_binding_digest,
        "expires_at": _canonical_timestamp(attestation.expires_at, "expires_at"),
        "issued_at": _canonical_timestamp(attestation.issued_at, "issued_at"),
        "key_id": attestation.key_id,
        "nonce": attestation.nonce,
        "target_identity": attestation.target_identity,
    })


def approval_signing_bytes(approval: Approval) -> bytes:
    validate_approval(approval)
    return _canonical_json_bytes("OFQ1_CORRECTIVE_APPROVAL", {
        "approval_id": approval.approval_id,
        "attempt_id": approval.attempt_id,
        "executor_identity": approval.executor_identity,
        "policy_version": approval.policy_version,
        "requester_identity": approval.requester_identity,
        "approver_identity": approval.approver_identity,
        "checksum": approval.checksum,
        "expires_at": _canonical_timestamp(approval.expires_at, "expires_at"),
        "nonce": approval.nonce,
        "key_id": approval.key_id,
        "operation_id": approval.operation_id,
        "operation_version": approval.operation_version,
        "target_identity": approval.target_identity,
    })



@dataclass(frozen=True)
class TrustedEd25519Key:
    """Key material plus adapter-attested registry provenance and freshness."""
    key_id: str
    purpose: str
    public_key: bytes
    principal_identity: str
    valid_from: str
    valid_until: str
    revoked: bool = False
    registry_revision: str = ""
    authenticated: bool = False
    fresh: bool = False


@runtime_checkable
class TrustedKeyRegistry(Protocol):
    """Authenticated exact-ID lookup with authoritative revocation state.

    Implementations must not silently fall back to another key or trust a
    stale cache. Each response must identify its registry revision and assert
    that the lookup is authenticated and fresh under the provider's reviewed
    consistency/freshness contract. These response flags are not proof by
    themselves; the concrete adapter is part of the trust boundary.
    """
    def get_key(self, key_id: str) -> TrustedEd25519Key: ...


@dataclass(frozen=True)
class NonceReservationReceipt:
    """Evidence returned by a nonce adapter after a durable atomic reservation.

    The flags are adapter assertions, not cryptographic proof. A production
    adapter must be independently reviewed for linearizability, persistence,
    failover behavior and uniqueness enforcement before it can be trusted.
    """
    reservation_id: str
    namespace: str
    nonce_digest: str
    expires_at: str
    durable: bool
    atomic: bool


@runtime_checkable
class AtomicNonceStore(Protocol):
    """External store with linearizable, durable reserve-once semantics.

    Uniqueness key is (namespace, SHA-256(nonce)); reservation must survive
    process restart and supported failover, be atomic across all workers, and
    never be released/reused before expires_at plus the configured retention
    margin. An ambiguous store outcome is an error and must fail closed.
    """
    def reserve_once(
        self, *, namespace: str, nonce: str, expires_at: str
    ) -> NonceReservationReceipt: ...


def _parse_utc(value: str, field: str):
    from datetime import datetime, timezone
    _require_aware_timestamp(value, field)
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)


def require_nonce_reservation(
    receipt: NonceReservationReceipt, *, namespace: str, nonce: str, expires_at: str
) -> str:
    """Validate adapter receipt shape and binding; never infer durability."""
    import hashlib

    if not isinstance(receipt, NonceReservationReceipt):
        raise TrustUnavailable("nonce store returned an unexpected receipt type")
    reservation_id = _require_token(receipt.reservation_id, "nonce reservation_id", max_length=256)
    actual_namespace = _require_token(receipt.namespace, "nonce reservation namespace", max_length=512)
    nonce_digest = _require_token(receipt.nonce_digest, "nonce reservation digest", max_length=80)
    if type(receipt.durable) is not bool or receipt.durable is not True:
        raise TrustUnavailable("nonce reservation is not confirmed durable")
    if type(receipt.atomic) is not bool or receipt.atomic is not True:
        raise TrustUnavailable("nonce reservation is not confirmed atomic")
    expected_digest = "sha256:" + hashlib.sha256(
        _require_token(nonce, "nonce", max_length=256).encode("utf-8")
    ).hexdigest()
    if actual_namespace != _require_token(namespace, "nonce namespace", max_length=512):
        raise TrustUnavailable("nonce reservation namespace mismatch")
    if nonce_digest != expected_digest:
        raise TrustUnavailable("nonce reservation digest mismatch")
    if _canonical_timestamp(receipt.expires_at, "nonce reservation expires_at") != _canonical_timestamp(
        expires_at, "expected nonce expires_at"
    ):
        raise TrustUnavailable("nonce reservation expiry mismatch")
    return reservation_id


def _trusted_key(registry, key_id: str, purpose: str, now) -> TrustedEd25519Key:
    if not isinstance(registry, TrustedKeyRegistry):
        raise TrustUnavailable("trusted key registry is unavailable")
    try:
        record = registry.get_key(key_id)
    except Exception as exc:
        raise TrustUnavailable("trusted key lookup failed") from exc
    if not isinstance(record, TrustedEd25519Key):
        raise TrustUnavailable("trusted key record has an unexpected type")
    _require_token(record.key_id, "trusted key_id", max_length=128)
    _require_token(record.purpose, "trusted key purpose", max_length=64)
    _require_token(record.principal_identity, "trusted key principal", max_length=256)
    if record.key_id != key_id or record.purpose != purpose:
        raise TrustUnavailable("trusted key identity or purpose mismatch")
    _require_token(record.registry_revision, "trusted registry revision", max_length=256)
    if type(record.authenticated) is not bool or record.authenticated is not True:
        raise TrustUnavailable("trusted key record is not authenticated")
    if type(record.fresh) is not bool or record.fresh is not True:
        raise TrustUnavailable("trusted key record is stale or freshness is unverified")
    if type(record.revoked) is not bool or record.revoked:
        raise TrustUnavailable("trusted key is revoked or has invalid revocation state")
    if not isinstance(record.public_key, bytes) or len(record.public_key) != 32:
        raise TrustUnavailable("Ed25519 public key must be exactly 32 bytes")
    start = _parse_utc(record.valid_from, "trusted key valid_from")
    end = _parse_utc(record.valid_until, "trusted key valid_until")
    if end <= start or now < start or now >= end:
        raise TrustUnavailable("trusted key is outside its validity interval")
    return record


def _verify_ed25519(public_key: bytes, signature: bytes, payload: bytes) -> None:
    try:
        from cryptography.exceptions import InvalidSignature
        from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
    except ImportError as exc:
        raise TrustUnavailable("Ed25519 provider dependency is unavailable") from exc
    try:
        Ed25519PublicKey.from_public_bytes(public_key).verify(signature, payload)
    except (InvalidSignature, ValueError, TypeError) as exc:
        raise TrustUnavailable("Ed25519 signature verification failed") from exc


class Ed25519TargetAttestationVerifier:
    """Verify target claims; durable replay prevention is delegated externally."""
    def __init__(self, *, key_registry, nonce_store, clock=None,
                 max_age_seconds: int = 120, max_lifetime_seconds: int = 300,
                 allowed_clock_skew_seconds: int = 5):
        from datetime import datetime, timezone
        for name, value in (("max_age_seconds", max_age_seconds),
                            ("max_lifetime_seconds", max_lifetime_seconds),
                            ("allowed_clock_skew_seconds", allowed_clock_skew_seconds)):
            if type(value) is not int or value < 0:
                raise TrustUnavailable(f"{name} must be a non-negative integer")
        if max_age_seconds == 0 or max_lifetime_seconds == 0:
            raise TrustUnavailable("attestation age and lifetime limits must be positive")
        if not isinstance(key_registry, TrustedKeyRegistry):
            raise TrustUnavailable("trusted key registry is unavailable")
        if not isinstance(nonce_store, AtomicNonceStore):
            raise TrustUnavailable("durable atomic nonce store is unavailable")
        self._keys, self._nonces = key_registry, nonce_store
        self._clock = clock or (lambda: datetime.now(timezone.utc))
        self._max_age, self._max_lifetime = max_age_seconds, max_lifetime_seconds
        self._skew = allowed_clock_skew_seconds

    def verify(self, session: BackendSession, attestation: TargetAttestation) -> str:
        from datetime import timezone
        validate_backend_session(session)
        validate_target_attestation(attestation)
        now = self._clock()
        if not hasattr(now, "tzinfo") or now.tzinfo is None or now.utcoffset() is None:
            raise TrustUnavailable("verifier clock must be timezone-aware")
        now = now.astimezone(timezone.utc)
        issued = _parse_utc(attestation.issued_at, "attestation issued_at")
        expires = _parse_utc(attestation.expires_at, "attestation expires_at")
        if (issued - now).total_seconds() > self._skew:
            raise TrustUnavailable("target attestation is not yet valid")
        if expires <= now or expires <= issued:
            raise TrustUnavailable("target attestation is expired or has invalid lifetime")
        if (now - issued).total_seconds() > self._max_age:
            raise TrustUnavailable("target attestation exceeds maximum age")
        if (expires - issued).total_seconds() > self._max_lifetime:
            raise TrustUnavailable("target attestation exceeds maximum lifetime")
        if attestation.backend_binding_digest != backend_binding_digest(session):
            raise TrustUnavailable("attestation is not bound to this backend session")
        key = _trusted_key(self._keys, attestation.key_id, "target-attestation", now)
        _verify_ed25519(key.public_key, attestation.signature,
                        target_attestation_signing_bytes(attestation))
        namespace = "ofq1:target-attestation:" + key.key_id
        try:
            receipt = self._nonces.reserve_once(
                namespace=namespace, nonce=attestation.nonce,
                expires_at=attestation.expires_at,
            )
        except Exception as exc:
            raise TrustUnavailable("nonce reservation failed or attestation was replayed") from exc
        return require_nonce_reservation(
            receipt, namespace=namespace, nonce=attestation.nonce,
            expires_at=attestation.expires_at,
        )


class DenyTargetAttestationVerifier:
    def verify(self, session: BackendSession, attestation: TargetAttestation) -> str:
        raise TrustUnavailable("no production target-attestation verifier is configured")



class Ed25519ApprovalVerifier:
    """Verify one operation-bound approval and consume its nonce atomically."""
    def __init__(self, *, key_registry, nonce_store, clock=None, max_future_expiry_seconds: int = 300):
        from datetime import datetime, timezone
        if type(max_future_expiry_seconds) is not int or max_future_expiry_seconds <= 0:
            raise TrustUnavailable("approval expiry limit must be a positive integer")
        if not isinstance(key_registry, TrustedKeyRegistry) or not isinstance(nonce_store, AtomicNonceStore):
            raise TrustUnavailable("trusted key registry and durable nonce store are required")
        self._keys, self._nonces = key_registry, nonce_store
        self._clock = clock or (lambda: datetime.now(timezone.utc))
        self._max_future = max_future_expiry_seconds

    def consume_once(self, approval: Approval, *, operation_id: str, operation_version: str,
                     target_identity: str, checksum: str, attempt_id: str,
                     requester_identity: str, executor_identity: str,
                     policy_version: str) -> str:
        from datetime import timezone
        validate_approval(approval)
        for value, field, limit in ((operation_id, "expected operation_id", 512),
            (operation_version, "expected operation_version", 128),
            (target_identity, "expected target_identity", 512),
            (checksum, "expected checksum", 80)):
            _require_token(value, field, max_length=limit)
        expected_context = (attempt_id, requester_identity, executor_identity, policy_version)
        for value, field, limit in zip(expected_context,
            ("attempt_id", "requester_identity", "executor_identity", "policy_version"),
            (256, 256, 256, 128)):
            (_require_principal_subject_id(value, "expected approval " + field)
             if field in ("requester_identity", "executor_identity")
             else _require_token(value, "expected approval " + field, max_length=limit))
        actual_context = (approval.attempt_id, approval.requester_identity,
                          approval.executor_identity, approval.policy_version)
        if actual_context != expected_context:
            raise TrustUnavailable("approval does not authorize this exact execution attempt and principals")
        if requester_identity == approval.approver_identity or executor_identity == approval.approver_identity:
            raise TrustUnavailable("approval violates requester/approver/executor separation of duties")
        if (approval.operation_id, approval.operation_version, approval.target_identity, approval.checksum) != (
            operation_id, operation_version, target_identity, checksum):
            raise TrustUnavailable("approval does not authorize this exact operation")
        now = self._clock()
        if not hasattr(now, "tzinfo") or now.tzinfo is None or now.utcoffset() is None:
            raise TrustUnavailable("verifier clock must be timezone-aware")
        now = now.astimezone(timezone.utc)
        expires = _parse_utc(approval.expires_at, "approval expires_at")
        if expires <= now or (expires - now).total_seconds() > self._max_future:
            raise TrustUnavailable("approval is expired or exceeds the permitted validity window")
        key = _trusted_key(self._keys, approval.key_id, "corrective-approval", now)
        if _require_principal_subject_id(key.principal_identity, "approval key principal") != approval.approver_identity:
            raise TrustUnavailable("approval signer does not match the declared approver")
        _verify_ed25519(key.public_key, approval.signature, approval_signing_bytes(approval))
        namespace = "ofq1:corrective-approval:" + key.key_id
        try:
            receipt = self._nonces.reserve_once(
                namespace=namespace, nonce=approval.nonce,
                expires_at=approval.expires_at)
        except Exception as exc:
            raise TrustUnavailable("approval nonce reservation failed or approval was replayed") from exc
        return require_nonce_reservation(
            receipt, namespace=namespace, nonce=approval.nonce,
            expires_at=approval.expires_at,
        )


class DenyApprovalVerifier:
    def consume_once(
        self, approval: Approval, *, operation_id: str,
        operation_version: str, target_identity: str, checksum: str,
        attempt_id: str, requester_identity: str, executor_identity: str,
        policy_version: str,
    ) -> str:
        raise TrustUnavailable("no one-time approval verifier is configured")


class DenyExternalAuditChannel:
    def append_and_ack(
        self, *, idempotency_key: str, event_type: str, correlation_id: str,
        target_identity: str, payload_digest: str,
    ) -> AuditAcknowledgement:
        raise TrustUnavailable("durable external audit channel is not configured")


class DenyExecutionHoldService:
    def acquire(self, *, target_identity: str, operation_id: str) -> str:
        raise TrustUnavailable("external execution-hold service is not configured")

    def retain(self, *, hold_id: str, reason: str) -> None:
        raise TrustUnavailable("external execution-hold service is not configured")


class DenyJournalContractVerifier:
    def verify(self, *, target_identity: str, session: BackendSession) -> JournalEvidence:
        raise TrustUnavailable("corrective journal physical contract is not finalized")


def _require_sha256_digest(value: object, field: str) -> str:
    import re

    token = _require_token(value, field, max_length=71)
    if re.fullmatch(r"sha256:[0-9a-f]{64}", token) is None:
        raise TrustUnavailable(f"{field} must be a canonical SHA-256 digest")
    return token


def _validate_audit_json_value(value: object, *, depth: int = 0, budget: list[int] | None = None) -> None:
    """Accept only bounded, unambiguous JSON values (no coercion or custom types)."""
    if budget is None:
        budget = [10000]
    budget[0] -= 1
    if budget[0] < 0:
        raise TrustUnavailable("audit payload exceeds the maximum item count")
    if depth > 32:
        raise TrustUnavailable("audit payload exceeds the maximum nesting depth")
    value_type = type(value)
    if value is None or value_type in (str, bool, int):
        if value_type is str and len(value) > 65536:
            raise TrustUnavailable("audit payload string exceeds the maximum length")
        return
    if value_type is float:
        import math
        if not math.isfinite(value):
            raise TrustUnavailable("audit payload numbers must be finite")
        return
    if value_type is list:
        for item in value:
            _validate_audit_json_value(item, depth=depth + 1, budget=budget)
        return
    if value_type is dict:
        for key, item in value.items():
            if type(key) is not str:
                raise TrustUnavailable("audit payload object keys must be strings")
            if len(key) > 256:
                raise TrustUnavailable("audit payload object key exceeds the maximum length")
            _validate_audit_json_value(item, depth=depth + 1, budget=budget)
        return
    raise TrustUnavailable("audit payload contains a value outside the JSON data model")


def audit_event_payload_digest(
    *, event_type: str, correlation_id: str, target_identity: str,
    payload: dict[str, object],
) -> str:
    """Hash a bounded, unambiguous immutable audit envelope."""
    import hashlib

    event_type = _require_token(event_type, "audit event_type", max_length=128)
    correlation_id = _require_token(correlation_id, "audit correlation_id")
    target_identity = _require_token(target_identity, "audit target_identity")
    if type(payload) is not dict:
        raise TrustUnavailable("audit payload must be a plain mapping")
    _validate_audit_json_value(payload)
    envelope = {
        "correlation_id": correlation_id,
        "event_type": event_type,
        "payload": payload,
        "target_identity": target_identity,
    }
    try:
        encoded = _canonical_json_bytes("OFQ1_EXTERNAL_AUDIT_EVENT", envelope)
    except (TypeError, ValueError) as exc:
        raise TrustUnavailable("audit payload is not canonical JSON data") from exc
    if len(encoded) > 1_048_576:
        raise TrustUnavailable("audit payload exceeds the maximum encoded size")
    return "sha256:" + hashlib.sha256(encoded).hexdigest()


def audit_event_idempotency_key(
    *, operation_id: str, operation_version: str, event_type: str,
    target_identity: str, payload_digest: str,
) -> str:
    """Derive a stable idempotency key for one immutable operation event."""
    import hashlib

    fields = {
        "event_type": _require_token(event_type, "audit event_type", max_length=128),
        "operation_id": _require_token(operation_id, "audit operation_id"),
        "operation_version": _require_token(operation_version, "audit operation_version", max_length=128),
        "payload_digest": _require_sha256_digest(payload_digest, "audit payload_digest"),
        "target_identity": _require_token(target_identity, "audit target_identity"),
    }
    encoded = _canonical_json_bytes("OFQ1_EXTERNAL_AUDIT_IDEMPOTENCY", fields)
    return "ofq1:audit:v1:" + hashlib.sha256(encoded).hexdigest()


def audit_ack_event_digest(ack: SequencedAuditAcknowledgement) -> str:
    """Hash the immutable event and its predecessor/sequence position."""
    import hashlib

    if not isinstance(ack, SequencedAuditAcknowledgement):
        raise TrustUnavailable("sequenced audit acknowledgement has an unexpected type")
    if type(ack.sequence) is not int or ack.sequence <= 0:
        raise TrustUnavailable("audit acknowledgement sequence must be a positive integer")
    fields = {
        "event_id": _require_token(ack.event_id, "audit event_id", max_length=256),
        "idempotency_key": _require_token(ack.idempotency_key, "audit idempotency_key", max_length=512),
        "event_type": _require_token(ack.event_type, "audit event_type", max_length=128),
        "correlation_id": _require_token(ack.correlation_id, "audit correlation_id"),
        "target_identity": _require_token(ack.target_identity, "audit target_identity"),
        "payload_digest": _require_sha256_digest(ack.payload_digest, "audit payload_digest"),
        "sequence": ack.sequence,
        "previous_event_digest": _require_sha256_digest(
            ack.previous_event_digest, "audit previous_event_digest"
        ),
    }
    encoded = _canonical_json_bytes("OFQ1_EXTERNAL_AUDIT_CHAIN_EVENT", fields)
    return "sha256:" + hashlib.sha256(encoded).hexdigest()


def audit_ack_signing_bytes(ack: SequencedAuditAcknowledgement) -> bytes:
    """Canonical signature envelope for a sequence-bound external audit ACK."""
    if not isinstance(ack, SequencedAuditAcknowledgement):
        raise TrustUnavailable("sequenced audit acknowledgement has an unexpected type")
    expected_digest = audit_ack_event_digest(ack)
    if _require_sha256_digest(ack.event_digest, "audit event_digest") != expected_digest:
        raise TrustUnavailable("audit acknowledgement event digest mismatch")
    _require_token(ack.key_id, "audit acknowledgement key_id", max_length=128)
    if type(ack.durable) is not bool or type(ack.authenticated) is not bool:
        raise TrustUnavailable("audit acknowledgement trust flags must be strict booleans")
    if not isinstance(ack.signature, bytes) or not ack.signature:
        raise TrustUnavailable("audit acknowledgement signature must be non-empty bytes")
    return _canonical_json_bytes("OFQ1_EXTERNAL_AUDIT_ACK", {
        "authenticated": ack.authenticated,
        "durable": ack.durable,
        "event_digest": ack.event_digest,
        "key_id": ack.key_id,
        "sequence": ack.sequence,
    })


def verify_sequenced_audit_ack(
    ack: SequencedAuditAcknowledgement, *,
    expected_event_type: str, idempotency_key: str, correlation_id: str,
    target_identity: str, payload_digest: str, expected_sequence: int,
    expected_previous_event_digest: str, expected_signer_identity: str,
    key_registry: TrustedKeyRegistry, now=None,
) -> str:
    """Verify signed ACK binding, chain continuity and durable provider assertions.

    The caller must obtain expected_sequence and expected_previous_event_digest
    from an authenticated, durable cursor. This function does not implement that
    cursor or the provider's atomic append/idempotency transaction.
    """
    if not isinstance(ack, SequencedAuditAcknowledgement):
        raise TrustUnavailable("sequenced audit acknowledgement has an unexpected type")
    expected_fields = (
        (ack.event_type, expected_event_type, "event_type", 128),
        (ack.idempotency_key, idempotency_key, "idempotency_key", 512),
        (ack.correlation_id, correlation_id, "correlation_id", 512),
        (ack.target_identity, target_identity, "target_identity", 512),
    )
    for actual, expected, field, limit in expected_fields:
        _require_token(expected, "expected audit " + field, max_length=limit)
        _require_token(actual, "audit acknowledgement " + field, max_length=limit)
        if actual != expected:
            raise TrustUnavailable("audit acknowledgement " + field + " mismatch")
    _require_sha256_digest(payload_digest, "expected audit payload_digest")
    if _require_sha256_digest(ack.payload_digest, "audit payload_digest") != payload_digest:
        raise TrustUnavailable("audit acknowledgement payload_digest mismatch")
    if type(expected_sequence) is not int or expected_sequence <= 0:
        raise TrustUnavailable("expected audit sequence must be a positive integer")
    if type(ack.sequence) is not int or ack.sequence != expected_sequence:
        raise TrustUnavailable("audit acknowledgement sequence is not contiguous")
    _require_sha256_digest(expected_previous_event_digest, "expected previous event digest")
    if _require_sha256_digest(
        ack.previous_event_digest, "audit previous_event_digest"
    ) != expected_previous_event_digest:
        raise TrustUnavailable("audit acknowledgement predecessor digest mismatch")
    if type(ack.durable) is not bool or ack.durable is not True:
        raise TrustUnavailable("audit acknowledgement is not confirmed durable")
    if type(ack.authenticated) is not bool or ack.authenticated is not True:
        raise TrustUnavailable("audit acknowledgement is not authenticated")
    signer = _require_token(expected_signer_identity, "expected audit signer", max_length=256)
    if now is None:
        from datetime import datetime, timezone
        now = datetime.now(timezone.utc)
    if not hasattr(now, "tzinfo") or now.tzinfo is None or now.utcoffset() is None:
        raise TrustUnavailable("audit verifier clock must be timezone-aware")
    key = _trusted_key(key_registry, ack.key_id, "external-audit-ack", now)
    if key.principal_identity != signer:
        raise TrustUnavailable("audit acknowledgement signer identity mismatch")
    _verify_ed25519(key.public_key, ack.signature, audit_ack_signing_bytes(ack))
    return ack.event_id


def require_durable_ack(
    ack: AuditAcknowledgement, expected_type: str, *,
    idempotency_key: str, correlation_id: str,
    target_identity: str, payload_digest: str,
) -> str:
    """Require an authenticated durable ACK bound to the exact append request.

    The external adapter must enforce idempotency for (idempotency_key) and
    return the persisted event's immutable identity fields. Boolean flags are
    assertions by the adapter, not standalone cryptographic proof.
    """
    if not isinstance(ack, AuditAcknowledgement):
        raise TrustUnavailable("audit acknowledgement has an unexpected type")
    expected = (
        (ack.idempotency_key, idempotency_key, "idempotency_key"),
        (ack.event_type, expected_type, "event_type"),
        (ack.correlation_id, correlation_id, "correlation_id"),
        (ack.target_identity, target_identity, "target_identity"),
        (ack.payload_digest, payload_digest, "payload_digest"),
    )
    for actual, wanted, field in expected:
        if field == "payload_digest":
            _require_sha256_digest(wanted, "expected audit payload_digest")
            _require_sha256_digest(actual, "audit acknowledgement payload_digest")
        else:
            _require_token(wanted, "expected audit " + field, max_length=512)
            _require_token(actual, "audit acknowledgement " + field, max_length=512)
        if actual != wanted:
            raise TrustUnavailable("audit acknowledgement " + field + " mismatch")
    _require_token(ack.event_id, "audit acknowledgement event_id", max_length=256)
    if type(ack.durable) is not bool or ack.durable is not True:
        raise TrustUnavailable("audit acknowledgement is not confirmed durable")
    if type(ack.authenticated) is not bool or ack.authenticated is not True:
        raise TrustUnavailable("audit acknowledgement is not authenticated")
    return ack.event_id
