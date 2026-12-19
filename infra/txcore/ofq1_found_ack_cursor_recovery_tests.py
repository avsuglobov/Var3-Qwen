#!/usr/bin/env python3
import unittest
from dataclasses import replace
from datetime import datetime, timezone
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from ofq1_trust_contracts import (
    SequencedAuditAcknowledgement, TrustedEd25519Key, TrustUnavailable,
    audit_ack_event_digest, audit_ack_signing_bytes,
)
from ofq1_audit_provider_recovery import (
    AuditAppendRequest, SignedAuditLookupReceipt, audit_append_request_digest,
    audit_lookup_signing_bytes,
)
from ofq1_audit_cursor import SignedAuditCursor, cursor_signing_bytes
from ofq1_found_ack_cursor_recovery import classify_found_ack_cursor


class Registry:
    def __init__(self, record): self.record = record
    def get_key(self, key_id): return self.record


class FoundAckCursorRecoveryTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 19, 8, 0, tzinfo=timezone.utc)
        self.lookup_private = Ed25519PrivateKey.generate()
        self.ack_private = Ed25519PrivateKey.generate()
        self.cursor_private = Ed25519PrivateKey.generate()
        def public(key):
            return key.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)
        self.lookup_registry = Registry(TrustedEd25519Key(
            "lookup-key", "external-audit-lookup", public(self.lookup_private),
            "audit-provider", "2026-12-18T00:00:00Z", "2026-12-20T00:00:00Z",
            False, "lr1", True, True))
        self.ack_registry = Registry(TrustedEd25519Key(
            "ack-key", "external-audit-ack", public(self.ack_private),
            "audit-provider", "2026-12-18T00:00:00Z", "2026-12-20T00:00:00Z",
            False, "ar1", True, True))
        self.cursor_registry = Registry(TrustedEd25519Key(
            "cursor-key", "external-audit-cursor", public(self.cursor_private),
            "cursor-service", "2026-12-18T00:00:00Z", "2026-12-20T00:00:00Z",
            False, "cr1", True, True))
        self.request = AuditAppendRequest(
            "idem-5", "EXECUTION_INTENT", "attempt-5", "db-stage-01",
            "sha256:" + "a"*64, "2026-12-19T07:59:30Z")
        unsigned_ack = SequencedAuditAcknowledgement(
            "event-5", "idem-5", "EXECUTION_INTENT", "attempt-5", "db-stage-01",
            "sha256:" + "a"*64, 5, "sha256:" + "1"*64, "sha256:" + "0"*64,
            "ack-key", b"placeholder", True, True)
        unsigned_ack = replace(unsigned_ack, event_digest=audit_ack_event_digest(unsigned_ack))
        self.ack = replace(unsigned_ack, signature=self.ack_private.sign(audit_ack_signing_bytes(unsigned_ack)))
        unsigned_lookup = SignedAuditLookupReceipt(
            "lookup-5", "idem-5", audit_append_request_digest(self.request), "db-stage-01",
            "FOUND", "2026-12-19T08:00:00Z", "2026-12-19T07:59:55Z",
            "linearizable-position-5", True, True, True, self.ack.event_id,
            self.ack.event_digest, "lookup-key", b"placeholder")
        self.lookup = replace(unsigned_lookup, signature=self.lookup_private.sign(audit_lookup_signing_bytes(unsigned_lookup)))

    def cursor(self, sequence=4, digest=None, revision=7, signature=True):
        unsigned = SignedAuditCursor(
            "ofq1-main", "db-stage-01", sequence,
            digest or ("sha256:" + "1"*64), revision,
            "2026-12-19T07:59:00Z", "2026-12-19T08:01:00Z",
            "cursor-key", b"placeholder", True, True)
        sig = self.cursor_private.sign(cursor_signing_bytes(unsigned)) if signature else b"bad"
        return replace(unsigned, signature=sig)

    def classify(self, cursor, **overrides):
        lookup = overrides.pop("lookup", self.lookup)
        ack = overrides.pop("ack", self.ack)
        request = overrides.pop("request", self.request)
        args = dict(
            stream_id="ofq1-main",
            expected_lookup_id="lookup-5", lookup_max_age_seconds=120,
            expected_lookup_signer="audit-provider", lookup_key_registry=self.lookup_registry,
            expected_cursor_signer="cursor-service", cursor_key_registry=self.cursor_registry,
            expected_ack_signer="audit-provider", ack_key_registry=self.ack_registry,
            now=self.now,
        )
        args.update(overrides)
        return classify_found_ack_cursor(lookup, ack, request, cursor, **args)

    def test_predecessor_yields_exact_one_shot_cas_base(self):
        decision = self.classify(self.cursor())
        self.assertEqual(decision.status, "NOT_ADVANCED")
        self.assertEqual(decision.expected_revision, 7)
        self.assertEqual(decision.expected_sequence, 4)
        self.assertEqual(decision.expected_digest, "sha256:" + "1"*64)

    def test_exact_ack_head_is_already_advanced_and_has_no_cas_base(self):
        decision = self.classify(self.cursor(5, self.ack.event_digest, 8))
        self.assertEqual(decision.status, "ALREADY_ADVANCED")
        self.assertIsNone(decision.expected_revision)

    def test_divergent_or_later_cursor_is_stop(self):
        cases = [
            self.cursor(6, "sha256:" + "2"*64, 9),
            self.cursor(5, "sha256:" + "2"*64, 8),
            self.cursor(3, "sha256:" + "1"*64, 6),
        ]
        for cursor in cases:
            with self.subTest(sequence=cursor.sequence), self.assertRaises(TrustUnavailable):
                self.classify(cursor)

    def test_untrusted_cursor_or_ack_lookup_fails_closed(self):
        with self.assertRaises(TrustUnavailable):
            self.classify(self.cursor(signature=False))
        bad_lookup = replace(self.lookup, event_id="other")
        with self.assertRaises(TrustUnavailable):
            self.classify(self.cursor(), lookup=bad_lookup)

    def test_changed_request_fails_closed(self):
        with self.assertRaises(TrustUnavailable):
            self.classify(self.cursor(), request=replace(
                self.request, payload_digest="sha256:" + "b"*64))


if __name__ == "__main__":
    unittest.main(verbosity=2)
