#!/usr/bin/env python3
"""Pure adversarial tests for the OFQ-1 execution lifecycle gate."""
from __future__ import annotations

import unittest

from ofq1_execution_gate import BackendBinding, ExecutionGate, GateError, Phase


def binding(**overrides):
    values = dict(
        database_name="ofq_test",
        session_user="ofq_runner",
        current_user="ofq_runner",
        backend_pid=321,
        backend_started_at="2026-12-18T10:00:00+00:00",
        server_started_at="2026-12-18T09:00:00+00:00",
        attestation_id="signed-attestation-001",
    )
    values.update(overrides)
    return BackendBinding(**values)


def ready_to_intent():
    return (
        ExecutionGate()
        .release_verified("release-sha256")
        .approval_verified("approval-uuid")
        .session_authenticated(binding())
        .target_bound(binding())
        .journal_verified("journal-catalog-evidence")
        .preconditions_verified("preflight-evidence")
    )


class ExecutionGateTests(unittest.TestCase):
    def test_requires_all_gates_in_order(self):
        with self.assertRaises(GateError):
            ExecutionGate().approval_verified("approval")
        gate = ready_to_intent()
        self.assertEqual(gate.phase, Phase.PRECONDITIONS_VERIFIED)

    def test_target_attestation_must_bind_exact_backend(self):
        gate = (
            ExecutionGate().release_verified("release")
            .approval_verified("approval").session_authenticated(binding())
        )
        with self.assertRaises(GateError):
            gate.target_bound(binding(backend_pid=999))

    def test_role_switching_is_rejected(self):
        with self.assertRaises(GateError):
            binding(current_user="other_role").validate()

    def test_backend_pid_must_be_a_positive_integer_not_bool(self):
        for invalid_pid in (None, "321", True, 0, -1):
            with self.subTest(backend_pid=invalid_pid):
                with self.assertRaises(GateError):
                    binding(backend_pid=invalid_pid).validate()

    def test_acknowledgement_ids_reject_surrounding_whitespace(self):
        with self.assertRaises(GateError):
            ready_to_intent().intent_acknowledged(" intent-event ")

    def test_intent_ack_precedes_transaction_and_started_ack_precedes_lock(self):
        gate = ready_to_intent().intent_acknowledged("intent-event-1")
        with self.assertRaises(GateError):
            gate.lock_acquired()
        gate = gate.transaction_opened()
        with self.assertRaises(GateError):
            gate.lock_acquired()
        gate = gate.started_acknowledged("started-event-1")
        self.assertEqual(gate.lock_acquired().phase, Phase.LOCKED)

    def test_audit_event_ids_cannot_be_replayed_across_lifecycle_types(self):
        gate = ready_to_intent().intent_acknowledged("same-event")
        with self.assertRaises(GateError):
            gate.transaction_opened().started_acknowledged("same-event")

        gate = (ready_to_intent().intent_acknowledged("intent")
                .transaction_opened().started_acknowledged("started")
                .lock_acquired().mutation_applied().commit_confirmed()
                .postcheck_confirmed())
        with self.assertRaises(GateError):
            gate.success_acknowledged("intent")
        with self.assertRaises(GateError):
            gate.success_acknowledged("started")

    def test_terminal_audit_event_id_cannot_replay_prior_or_terminal_event(self):
        gate = (ready_to_intent().intent_acknowledged("intent")
                .transaction_opened().started_acknowledged("started")
                .commit_outcome_unknown())
        with self.assertRaises(GateError):
            gate.terminal_audit_acknowledged("intent")
        held = gate.terminal_audit_acknowledged("terminal-1")
        with self.assertRaises(GateError):
            held.terminal_audit_acknowledged("terminal-1")
        self.assertEqual(held.phase, Phase.HOLD)

    def test_uncertain_commit_enters_unknown_and_keeps_hold(self):
        gate = (ready_to_intent().intent_acknowledged("intent")
                .transaction_opened().started_acknowledged("started")
                .lock_acquired().mutation_applied().commit_outcome_unknown())
        self.assertEqual(gate.phase, Phase.UNKNOWN)
        self.assertTrue(gate.require_reconciliation().hold_required)
        with self.assertRaises(GateError):
            gate.commit_confirmed()

    def test_reconnect_cannot_inherit_old_session_binding_or_retry(self):
        gate = (ready_to_intent().intent_acknowledged("intent")
                .transaction_opened().started_acknowledged("started")
                .lock_acquired().mutation_applied().commit_outcome_unknown())
        rebound = gate.reconnect(binding(backend_pid=777))
        self.assertEqual(rebound.phase, Phase.HOLD)
        self.assertIsNone(rebound.binding)
        self.assertTrue(rebound.hold_required)
        with self.assertRaises(GateError):
            rebound.intent_acknowledged("retry")

    def test_reconnect_preserves_lifecycle_event_ids_for_replay_detection(self):
        gate = (ready_to_intent().intent_acknowledged("intent-event")
                .transaction_opened().started_acknowledged("started-event")
                .commit_outcome_unknown().terminal_audit_acknowledged("terminal-event"))
        rebound = gate.reconnect(binding(backend_pid=778))
        self.assertIsNone(rebound.binding)
        self.assertEqual(rebound.phase, Phase.HOLD)
        self.assertEqual(rebound.intent_event_id, "intent-event")
        self.assertEqual(rebound.started_event_id, "started-event")
        self.assertEqual(rebound.terminal_event_id, "terminal-event")
        for replayed in ("intent-event", "started-event", "terminal-event"):
            with self.subTest(event_id=replayed), self.assertRaises(GateError):
                rebound.terminal_audit_acknowledged(replayed)

    def test_terminal_ack_does_not_release_execution_hold(self):
        gate = (ready_to_intent().intent_acknowledged("intent")
                .transaction_opened().started_acknowledged("started")
                .commit_outcome_unknown().terminal_audit_acknowledged("unknown-event"))
        self.assertEqual(gate.phase, Phase.HOLD)
        self.assertTrue(gate.hold_required)

    def test_success_requires_commit_postcheck_and_durable_terminal_ack(self):
        gate = (ready_to_intent().intent_acknowledged("intent")
                .transaction_opened().started_acknowledged("started")
                .lock_acquired().mutation_applied().commit_confirmed()
                .postcheck_confirmed().success_acknowledged("success-event"))
        self.assertEqual(gate.phase, Phase.SUCCEEDED_ACKED)
        self.assertFalse(gate.hold_required)


if __name__ == "__main__":
    unittest.main(verbosity=2)
