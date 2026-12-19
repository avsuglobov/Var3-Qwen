#!/usr/bin/env python3
"""Fail-closed OFQ-1 execution lifecycle gate.

This is a pure state-machine guard, not a database executor. It performs no
I/O, SQL, cryptography, approval lookup, audit delivery or hold management.
Production callers must obtain authenticated evidence from separately
selected and independently reviewed adapters before advancing the gate.
"""
from __future__ import annotations

from dataclasses import dataclass
from enum import Enum


class Phase(str, Enum):
    NEW = "NEW"
    RELEASE_VERIFIED = "RELEASE_VERIFIED"
    APPROVAL_VERIFIED = "APPROVAL_VERIFIED"
    SESSION_AUTHENTICATED = "SESSION_AUTHENTICATED"
    TARGET_BOUND = "TARGET_BOUND"
    JOURNAL_VERIFIED = "JOURNAL_VERIFIED"
    PRECONDITIONS_VERIFIED = "PRECONDITIONS_VERIFIED"
    INTENT_ACKED = "INTENT_ACKED"
    TRANSACTION_OPEN = "TRANSACTION_OPEN"
    STARTED_ACKED = "STARTED_ACKED"
    LOCKED = "LOCKED"
    MUTATION_APPLIED = "MUTATION_APPLIED"
    COMMIT_CONFIRMED = "COMMIT_CONFIRMED"
    POSTCHECK_CONFIRMED = "POSTCHECK_CONFIRMED"
    SUCCEEDED_ACKED = "SUCCEEDED_ACKED"
    UNKNOWN = "UNKNOWN"
    HOLD = "HOLD"


class GateError(RuntimeError):
    """Raised when a transition is missing evidence or out of order."""


@dataclass(frozen=True)
class BackendBinding:
    database_name: str
    session_user: str
    current_user: str
    backend_pid: int
    backend_started_at: str
    server_started_at: str
    attestation_id: str

    def validate(self) -> None:
        values = (
            self.database_name, self.session_user, self.current_user,
            self.backend_started_at, self.server_started_at,
            self.attestation_id,
        )
        if any(not isinstance(value, str) or not value.strip() for value in values):
            raise GateError("backend binding contains an empty identity field")
        if (
            isinstance(self.backend_pid, bool)
            or not isinstance(self.backend_pid, int)
            or self.backend_pid <= 0
        ):
            raise GateError("backend PID must be a positive integer")
        if self.session_user != self.current_user:
            raise GateError("role switching is not permitted")


@dataclass(frozen=True)
class ExecutionGate:
    phase: Phase = Phase.NEW
    binding: BackendBinding | None = None
    intent_event_id: str | None = None
    started_event_id: str | None = None
    terminal_event_id: str | None = None
    hold_required: bool = False

    def _require(self, expected: Phase) -> None:
        if self.phase is not expected:
            raise GateError(f"expected phase {expected.value}, got {self.phase.value}")

    @staticmethod
    def _token(value: str, label: str) -> str:
        if not isinstance(value, str) or not value.strip():
            raise GateError(f"{label} acknowledgement/evidence is required")
        if value != value.strip():
            raise GateError(f"{label} must not contain surrounding whitespace")
        return value

    def release_verified(self, evidence_id: str) -> "ExecutionGate":
        self._require(Phase.NEW)
        self._token(evidence_id, "release verification")
        return ExecutionGate(Phase.RELEASE_VERIFIED)

    def approval_verified(self, approval_id: str) -> "ExecutionGate":
        self._require(Phase.RELEASE_VERIFIED)
        self._token(approval_id, "one-time approval")
        return ExecutionGate(Phase.APPROVAL_VERIFIED)

    def session_authenticated(self, binding: BackendBinding) -> "ExecutionGate":
        self._require(Phase.APPROVAL_VERIFIED)
        binding.validate()
        return ExecutionGate(Phase.SESSION_AUTHENTICATED, binding=binding)

    def target_bound(self, attested_binding: BackendBinding) -> "ExecutionGate":
        self._require(Phase.SESSION_AUTHENTICATED)
        attested_binding.validate()
        if attested_binding != self.binding:
            raise GateError("signed target attestation is not bound to this backend session")
        return ExecutionGate(Phase.TARGET_BOUND, binding=self.binding)

    def journal_verified(self, evidence_id: str) -> "ExecutionGate":
        self._require(Phase.TARGET_BOUND)
        self._token(evidence_id, "journal verification")
        return ExecutionGate(Phase.JOURNAL_VERIFIED, binding=self.binding)

    def preconditions_verified(self, evidence_id: str) -> "ExecutionGate":
        self._require(Phase.JOURNAL_VERIFIED)
        self._token(evidence_id, "precondition verification")
        return ExecutionGate(Phase.PRECONDITIONS_VERIFIED, binding=self.binding)

    def intent_acknowledged(self, event_id: str) -> "ExecutionGate":
        self._require(Phase.PRECONDITIONS_VERIFIED)
        event_id = self._token(event_id, "durable EXECUTION_INTENT")
        return ExecutionGate(Phase.INTENT_ACKED, self.binding, intent_event_id=event_id)

    def transaction_opened(self) -> "ExecutionGate":
        self._require(Phase.INTENT_ACKED)
        return ExecutionGate(Phase.TRANSACTION_OPEN, self.binding, self.intent_event_id)

    def started_acknowledged(self, event_id: str) -> "ExecutionGate":
        self._require(Phase.TRANSACTION_OPEN)
        event_id = self._token(event_id, "durable EXECUTION_STARTED")
        if event_id == self.intent_event_id:
            raise GateError("audit event ID replayed across EXECUTION_INTENT and EXECUTION_STARTED")
        return ExecutionGate(Phase.STARTED_ACKED, self.binding, self.intent_event_id, event_id)

    def lock_acquired(self) -> "ExecutionGate":
        self._require(Phase.STARTED_ACKED)
        return ExecutionGate(Phase.LOCKED, self.binding, self.intent_event_id, self.started_event_id)

    def mutation_applied(self) -> "ExecutionGate":
        self._require(Phase.LOCKED)
        return ExecutionGate(Phase.MUTATION_APPLIED, self.binding, self.intent_event_id, self.started_event_id)

    def commit_confirmed(self) -> "ExecutionGate":
        self._require(Phase.MUTATION_APPLIED)
        return ExecutionGate(Phase.COMMIT_CONFIRMED, self.binding, self.intent_event_id, self.started_event_id)

    def postcheck_confirmed(self) -> "ExecutionGate":
        self._require(Phase.COMMIT_CONFIRMED)
        return ExecutionGate(Phase.POSTCHECK_CONFIRMED, self.binding, self.intent_event_id, self.started_event_id)

    def success_acknowledged(self, event_id: str) -> "ExecutionGate":
        self._require(Phase.POSTCHECK_CONFIRMED)
        event_id = self._token(event_id, "durable EXECUTION_SUCCEEDED")
        if event_id in {self.intent_event_id, self.started_event_id}:
            raise GateError("audit event ID replayed across lifecycle event types")
        return ExecutionGate(
            Phase.SUCCEEDED_ACKED, self.binding, self.intent_event_id,
            self.started_event_id, event_id, False,
        )

    def commit_outcome_unknown(self) -> "ExecutionGate":
        if self.phase not in {
            Phase.TRANSACTION_OPEN, Phase.STARTED_ACKED, Phase.LOCKED,
            Phase.MUTATION_APPLIED,
        }:
            raise GateError("uncertain COMMIT is only valid during an open mutation attempt")
        return ExecutionGate(
            Phase.UNKNOWN, self.binding, self.intent_event_id,
            self.started_event_id, hold_required=True,
        )

    def require_reconciliation(self) -> "ExecutionGate":
        self._require(Phase.UNKNOWN)
        if not self.hold_required:
            raise GateError("execution hold must remain active")
        return self

    def terminal_audit_acknowledged(self, event_id: str) -> "ExecutionGate":
        if self.phase not in {Phase.UNKNOWN, Phase.HOLD}:
            raise GateError("terminal audit acknowledgement requires an unresolved attempt")
        event_id = self._token(event_id, "terminal audit acknowledgement")
        if event_id in {self.intent_event_id, self.started_event_id}:
            raise GateError("audit event ID replayed across lifecycle event types")
        if event_id == self.terminal_event_id:
            raise GateError("terminal audit event ID must be new for this acknowledgement")
        return ExecutionGate(
            Phase.HOLD, self.binding, self.intent_event_id,
            self.started_event_id, event_id, True,
        )

    def reconnect(self, new_binding: BackendBinding) -> "ExecutionGate":
        if self.phase not in {Phase.UNKNOWN, Phase.HOLD}:
            raise GateError("reconnect rebinding is only allowed during reconciliation")
        new_binding.validate()
        # A new backend is not the old authenticated session. It cannot inherit
        # the previous target binding or authorize mutation/retry.
        return ExecutionGate(
            Phase.HOLD,
            binding=None,
            intent_event_id=self.intent_event_id,
            started_event_id=self.started_event_id,
            terminal_event_id=self.terminal_event_id,
            hold_required=True,
        )
