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
