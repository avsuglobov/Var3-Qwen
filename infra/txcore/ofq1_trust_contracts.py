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


@dataclass(frozen=True)
class AuditAcknowledgement:
    event_id: str
    event_type: str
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
    ) -> str: ...


@runtime_checkable
class ExternalAuditChannel(Protocol):
    def append_and_ack(
        self, *, event_type: str, correlation_id: str,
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
    _require_token(approval.approver_identity, "approver_identity", max_length=256)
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


class DenyTargetAttestationVerifier:
    def verify(self, session: BackendSession, attestation: TargetAttestation) -> str:
        raise TrustUnavailable("no production target-attestation verifier is configured")


class DenyApprovalVerifier:
    def consume_once(
        self, approval: Approval, *, operation_id: str,
        operation_version: str, target_identity: str, checksum: str,
    ) -> str:
        raise TrustUnavailable("no one-time approval verifier is configured")


class DenyExternalAuditChannel:
    def append_and_ack(
        self, *, event_type: str, correlation_id: str,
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


def require_durable_ack(ack: AuditAcknowledgement, expected_type: str) -> str:
    if (
        not isinstance(ack, AuditAcknowledgement)
        or ack.event_type != expected_type
        or not isinstance(ack.event_id, str)
        or not ack.event_id.strip()
        or not isinstance(ack.event_type, str)
        or ack.event_id != ack.event_id.strip()
        or type(ack.durable) is not bool
        or ack.durable is not True
        or type(ack.authenticated) is not bool
        or ack.authenticated is not True
    ):
        raise TrustUnavailable("audit acknowledgement is absent, unauthenticated or non-durable")
    return ack.event_id
