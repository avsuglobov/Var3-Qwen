#!/usr/bin/env python3
import unittest
from unittest.mock import patch
from dataclasses import dataclass
from ofq1_trust_contracts import TrustUnavailable, SequencedAuditAcknowledgement
from ofq1_audit_provider_recovery import AuditAppendRequest
from ofq1_audit_cursor import CursorAdvanceUnknown
from ofq1_found_ack_cursor_recovery import FoundAckCursorDecision
from ofq1_found_ack_cursor_orchestration import recover_found_ack_cursor_once


Request = AuditAppendRequest


@dataclass(frozen=True)
class Cursor:
    stream_id: str = "stream-1"
    target_identity: str = "db-test-1"
    sequence: int = 4
    last_event_digest: str = "sha256:" + "1"*64
    revision: int = 9


Ack = SequencedAuditAcknowledgement


@dataclass(frozen=True)
class Lookup:
    pass


class Store:
    def __init__(self, cursors, cas_result=None, cas_error=None):
        self.cursors = list(cursors)
        self.cas_result = cas_result
        self.cas_error = cas_error
        self.load_calls = 0
        self.cas_calls = 0
    def load(self, *, stream_id, target_identity):
        self.load_calls += 1
        if not self.cursors:
            raise RuntimeError("no cursor fixture")
        return self.cursors.pop(0)
    def advance_once(self, **kwargs):
        self.cas_calls += 1
        if self.cas_error:
            raise self.cas_error
        return self.cas_result


class OrchestrationTests(unittest.TestCase):
    def setUp(self):
        self.cursor = Cursor()
        self.advanced = Cursor(sequence=5, last_event_digest="sha256:"+"2"*64, revision=10)
        self.request = Request("idem-1", "EVENT", "attempt-1", "db-test-1",
            "sha256:" + "a"*64, "2026-12-19T07:59:30Z")
        self.ack = Ack("event-1", "idem-1", "EVENT", "attempt-1", "db-test-1",
            "sha256:" + "a"*64, 5, "sha256:" + "1"*64, "sha256:" + "2"*64,
            "ack-key", b"signature", True, True)
        self.lookup = Lookup()
        self.kwargs = dict(
            stream_id="stream-1",
            expected_lookup_id="lookup-1", lookup_max_age_seconds=120,
            expected_lookup_signer="audit-provider",
            lookup_key_registry=object(),
            expected_cursor_signer="cursor-service",
            cursor_key_registry=object(),
            expected_ack_signer="audit-provider",
            ack_key_registry=object(),
            now=object(),
        )
        self.not_advanced = FoundAckCursorDecision(
            "NOT_ADVANCED", "stream-1", "db-test-1", 9, 4, self.cursor.last_event_digest)
        self.already = FoundAckCursorDecision(
            "ALREADY_ADVANCED", "stream-1", "db-test-1", None, 5, "sha256:"+"2"*64)

    def invoke(self, store):
        return recover_found_ack_cursor_once(
            store, self.lookup, self.ack, self.request, **self.kwargs)

    @patch("ofq1_found_ack_cursor_orchestration.classify_found_ack_cursor")
    def test_already_advanced_never_calls_cas(self, classify):
        classify.return_value = self.already
        store = Store([self.advanced])
        result = self.invoke(store)
        self.assertEqual(result.status, "ALREADY_ADVANCED")
        self.assertEqual(store.load_calls, 1)
        self.assertEqual(store.cas_calls, 0)

    @patch("ofq1_found_ack_cursor_orchestration.advance_cursor_once")
    @patch("ofq1_found_ack_cursor_orchestration.classify_found_ack_cursor")
    def test_not_advanced_makes_exactly_one_cas(self, classify, advance):
        classify.return_value = self.not_advanced
        advance.return_value = 10
        store = Store([self.cursor])
        result = self.invoke(store)
        self.assertEqual(result.status, "ADVANCED")
        self.assertEqual(result.revision, 10)
        advance.assert_called_once()
        self.assertEqual(store.load_calls, 1)

    @patch("ofq1_found_ack_cursor_orchestration.reconcile_cursor_advance")
    @patch("ofq1_found_ack_cursor_orchestration.advance_cursor_once")
    @patch("ofq1_found_ack_cursor_orchestration.classify_found_ack_cursor")
    def test_uncertain_cas_reloads_and_reconciles_without_retry(self, classify, advance, reconcile):
        classify.return_value = self.not_advanced
        advance.side_effect = CursorAdvanceUnknown("ambiguous")
        reconcile.return_value = "ADVANCED"
        store = Store([self.cursor, self.advanced])
        result = self.invoke(store)
        self.assertEqual(result.status, "RECONCILED_ADVANCED")
        self.assertEqual(result.revision, 10)
        advance.assert_called_once()
        reconcile.assert_called_once()
        self.assertEqual(store.load_calls, 2)

    @patch("ofq1_found_ack_cursor_orchestration.reconcile_cursor_advance")
    @patch("ofq1_found_ack_cursor_orchestration.advance_cursor_once")
    @patch("ofq1_found_ack_cursor_orchestration.classify_found_ack_cursor")
    def test_uncertain_cas_not_advanced_is_stop_not_retry(self, classify, advance, reconcile):
        classify.return_value = self.not_advanced
        advance.side_effect = CursorAdvanceUnknown("ambiguous")
        reconcile.return_value = "NOT_ADVANCED"
        store = Store([self.cursor, self.cursor])
        result = self.invoke(store)
        self.assertEqual(result.status, "STOP_NOT_ADVANCED")
        advance.assert_called_once()
        self.assertEqual(store.load_calls, 2)

    @patch("ofq1_found_ack_cursor_orchestration.classify_found_ack_cursor")
    def test_classifier_cannot_substitute_a_different_cas_base(self, classify):
        classify.return_value = FoundAckCursorDecision(
            "NOT_ADVANCED", "stream-1", "db-test-1", 999, 4, self.cursor.last_event_digest)
        store = Store([self.cursor])
        with self.assertRaises(TrustUnavailable):
            self.invoke(store)
        self.assertEqual(store.load_calls, 1)
        self.assertEqual(store.cas_calls, 0)

    def test_initial_cursor_load_failure_never_calls_cas(self):
        store = Store([])
        with self.assertRaises(TrustUnavailable):
            self.invoke(store)
        self.assertEqual(store.load_calls, 1)
        self.assertEqual(store.cas_calls, 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
