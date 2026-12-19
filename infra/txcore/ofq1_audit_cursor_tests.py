#!/usr/bin/env python3
import unittest
from dataclasses import replace
from datetime import datetime, timezone

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

from ofq1_trust_contracts import (
    SequencedAuditAcknowledgement, TrustedEd25519Key, TrustUnavailable,
)
from ofq1_trust_contracts import audit_ack_event_digest, audit_ack_signing_bytes
from ofq1_audit_cursor import (
    SignedAuditCursor, CursorAdvanceReceipt, cursor_signing_bytes,
    verify_signed_audit_cursor, verify_historical_signed_audit_cursor, verify_cursor_ack_pair,
    validate_cursor_advance_receipt,
)


class Registry:
    def __init__(self, record): self.record = record
    def get_key(self, key_id): return self.record


class AuditCursorTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 19, 8, 0, tzinfo=timezone.utc)
        self.private = Ed25519PrivateKey.generate()
        public = self.private.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)
        self.registry = Registry(TrustedEd25519Key(
            "cursor-key", "external-audit-cursor", public, "audit-cursor-service",
            "2026-12-18T00:00:00Z", "2026-12-20T00:00:00Z",
            False, "registry-rev-1", True, True))
        unsigned = SignedAuditCursor(
            "ofq1-main", "db-stage-01", 4, "sha256:" + "1"*64, 7,
            "2026-12-19T07:59:00Z", "2026-12-19T08:01:00Z",
            "cursor-key", b"placeholder", True, True)
        self.cursor = replace(unsigned, signature=self.private.sign(cursor_signing_bytes(unsigned)))

    def test_signed_cursor_verifies(self):
        self.assertEqual(verify_signed_audit_cursor(
            self.cursor, stream_id="ofq1-main", target_identity="db-stage-01",
            expected_signer_identity="audit-cursor-service",
            key_registry=self.registry, now=self.now), self.cursor)

    def test_expired_cursor_can_only_be_verified_as_historical_predecessor(self):
        expired = replace(self.cursor, expires_at="2026-12-19T07:59:30Z")
        expired = replace(expired, signature=self.private.sign(cursor_signing_bytes(expired)))
        with self.assertRaises(TrustUnavailable):
            verify_signed_audit_cursor(expired, stream_id="ofq1-main",
                target_identity="db-stage-01", expected_signer_identity="audit-cursor-service",
                key_registry=self.registry, now=self.now)
        self.assertEqual(verify_historical_signed_audit_cursor(expired,
            stream_id="ofq1-main", target_identity="db-stage-01",
            expected_signer_identity="audit-cursor-service",
            key_registry=self.registry, now=self.now), expired)

    def test_historical_cursor_accepts_key_expired_after_issuance_if_not_revoked(self):
        expired = replace(self.cursor, expires_at="2026-12-19T07:59:30Z")
        expired = replace(expired, signature=self.private.sign(cursor_signing_bytes(expired)))
        rotated_registry = Registry(replace(self.registry.record,
            valid_until="2026-12-19T07:59:30Z", revoked=False))
        self.assertEqual(verify_historical_signed_audit_cursor(expired,
            stream_id="ofq1-main", target_identity="db-stage-01",
            expected_signer_identity="audit-cursor-service",
            key_registry=rotated_registry, now=self.now), expired)

    def test_historical_cursor_rejects_revoked_or_not_yet_valid_key(self):
        expired = replace(self.cursor, expires_at="2026-12-19T07:59:30Z")
        expired = replace(expired, signature=self.private.sign(cursor_signing_bytes(expired)))
        revoked = Registry(replace(self.registry.record, revoked=True))
        with self.assertRaises(TrustUnavailable):
            verify_historical_signed_audit_cursor(expired, stream_id="ofq1-main",
                target_identity="db-stage-01", expected_signer_identity="audit-cursor-service",
                key_registry=revoked, now=self.now)
        not_yet_valid = Registry(replace(self.registry.record,
            valid_from="2026-12-19T07:59:30Z"))
        with self.assertRaises(TrustUnavailable):
            verify_historical_signed_audit_cursor(expired, stream_id="ofq1-main",
                target_identity="db-stage-01", expected_signer_identity="audit-cursor-service",
                key_registry=not_yet_valid, now=self.now)

    def test_cursor_tampering_binding_and_trust_fail_closed(self):
        cases = [
            (replace(self.cursor, sequence=5), {}),
            (replace(self.cursor, durable=False), {}),
            (replace(self.cursor, authenticated=False), {}),
            (replace(self.cursor, signature=b"bad"), {}),
            (self.cursor, {"stream_id":"other"}),
            (self.cursor, {"target_identity":"db-prod-01"}),
            (self.cursor, {"expected_signer_identity":"other"}),
        ]
        for cursor, changes in cases:
            args = dict(stream_id="ofq1-main", target_identity="db-stage-01",
                expected_signer_identity="audit-cursor-service",
                key_registry=self.registry, now=self.now)
            args.update(changes)
            with self.subTest(changes=changes), self.assertRaises(TrustUnavailable):
                verify_signed_audit_cursor(cursor, **args)

    def test_cursor_signature_covers_durable_and_authenticated_assertions(self):
        for changed in (replace(self.cursor, durable=False),
                        replace(self.cursor, authenticated=False)):
            self.assertNotEqual(cursor_signing_bytes(changed), cursor_signing_bytes(self.cursor))
            forged = replace(changed, signature=self.private.sign(cursor_signing_bytes(self.cursor)))
            with self.assertRaises(TrustUnavailable):
                verify_signed_audit_cursor(forged, stream_id="ofq1-main",
                    target_identity="db-stage-01", expected_signer_identity="audit-cursor-service",
                    key_registry=self.registry, now=self.now)

    def test_cursor_must_be_fresh_and_short_lived(self):
        with self.assertRaises(TrustUnavailable):
            verify_signed_audit_cursor(self.cursor, stream_id="ofq1-main",
                target_identity="db-stage-01", expected_signer_identity="audit-cursor-service",
                key_registry=self.registry, now=datetime(2026,12,19,8,2,tzinfo=timezone.utc))
        with self.assertRaises(TrustUnavailable):
            verify_signed_audit_cursor(self.cursor, stream_id="ofq1-main",
                target_identity="db-stage-01", expected_signer_identity="audit-cursor-service",
                key_registry=self.registry, now=self.now, max_lifetime_seconds=30)

    def test_cursor_binds_next_ack_sequence_and_predecessor(self):
        unsigned = SequencedAuditAcknowledgement(
            "event-5", "idem-5", "EXECUTION_INTENT", "attempt-5",
            "db-stage-01", "sha256:"+"a"*64, 5, self.cursor.last_event_digest,
            "sha256:"+"0"*64, "audit-key", b"placeholder", True, True)
        ack = replace(unsigned, event_digest=audit_ack_event_digest(unsigned))
        self.assertEqual(verify_cursor_ack_pair(self.cursor, ack,
            stream_id="ofq1-main", target_identity="db-stage-01",
            expected_signer_identity="audit-cursor-service",
            key_registry=self.registry, now=self.now), (5, self.cursor.last_event_digest))
        for bad in (replace(ack, sequence=6), replace(ack, previous_event_digest="sha256:"+"2"*64)):
            with self.assertRaises(TrustUnavailable):
                verify_cursor_ack_pair(self.cursor, bad, stream_id="ofq1-main",
                    target_identity="db-stage-01", expected_signer_identity="audit-cursor-service",
                    key_registry=self.registry, now=self.now)

    def test_cursor_advance_receipt_requires_exact_atomic_durable_successor(self):
        good = CursorAdvanceReceipt("ofq1-main", "db-stage-01", 7, 8, 5,
            "sha256:"+"b"*64, True, True, True)
        self.assertEqual(validate_cursor_advance_receipt(good,
            stream_id="ofq1-main", target_identity="db-stage-01",
            previous_revision=7, next_sequence=5, next_digest="sha256:"+"b"*64), 8)
        for bad in (replace(good, revision=9), replace(good, sequence=6),
                    replace(good, durable=False), replace(good, atomic=False),
                    replace(good, authenticated=False)):
            with self.assertRaises(TrustUnavailable):
                validate_cursor_advance_receipt(bad, stream_id="ofq1-main",
                    target_identity="db-stage-01", previous_revision=7,
                    next_sequence=5, next_digest="sha256:"+"b"*64)


if __name__ == "__main__":
    unittest.main(verbosity=2)
