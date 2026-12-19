#!/usr/bin/env python3
"""Tests proving that absent OFQ-1 trust services fail closed."""
from __future__ import annotations

import unittest

from ofq1_trust_contracts import (
    AuditAcknowledgement,
    DenyApprovalVerifier,
    DenyExecutionHoldService,
    DenyExternalAuditChannel,
    DenyJournalContractVerifier,
    DenyTargetAttestationVerifier,
    TrustUnavailable,
    require_durable_ack,
)


class DenyByDefaultTests(unittest.TestCase):
    def test_target_verification_fails_closed(self):
        with self.assertRaises(TrustUnavailable):
            DenyTargetAttestationVerifier().verify(None, None)

    def test_approval_consumption_fails_closed(self):
        with self.assertRaises(TrustUnavailable):
            DenyApprovalVerifier().consume_once(
                None, operation_id="op", operation_version="1",
                target_identity="target", checksum="sha256:abc",
            )

    def test_external_audit_fails_closed(self):
        with self.assertRaises(TrustUnavailable):
            DenyExternalAuditChannel().append_and_ack(
                event_type="EXECUTION_INTENT", correlation_id="corr",
                target_identity="target", payload_digest="sha256:abc",
            )

    def test_hold_service_fails_closed(self):
        service = DenyExecutionHoldService()
        with self.assertRaises(TrustUnavailable):
            service.acquire(target_identity="target", operation_id="op")
        with self.assertRaises(TrustUnavailable):
            service.retain(hold_id="hold", reason="unknown commit")

    def test_journal_contract_verification_fails_closed(self):
        with self.assertRaises(TrustUnavailable):
            DenyJournalContractVerifier().verify(
                target_identity="target", session=None
            )

    def test_audit_ack_must_be_authenticated_and_durable(self):
        valid = AuditAcknowledgement("evt-1", "EXECUTION_INTENT", True, True)
        self.assertEqual(require_durable_ack(valid, "EXECUTION_INTENT"), "evt-1")
        invalid = [
            AuditAcknowledgement("evt-2", "EXECUTION_INTENT", False, True),
            AuditAcknowledgement("evt-3", "EXECUTION_INTENT", True, False),
            AuditAcknowledgement("", "EXECUTION_INTENT", True, True),
            AuditAcknowledgement("evt-4", "EXECUTION_STARTED", True, True),
        ]
        for ack in invalid:
            with self.subTest(ack=ack):
                with self.assertRaises(TrustUnavailable):
                    require_durable_ack(ack, "EXECUTION_INTENT")

    def test_malformed_ack_fields_fail_closed(self):
        malformed = AuditAcknowledgement(None, "EXECUTION_INTENT", True, True)
        with self.assertRaises(TrustUnavailable):
            require_durable_ack(malformed, "EXECUTION_INTENT")

    def test_ack_rejects_whitespace_and_non_boolean_flags(self):
        malformed = [
            AuditAcknowledgement(" evt-1", "EXECUTION_INTENT", True, True),
            AuditAcknowledgement("evt-1", "EXECUTION_INTENT", 1, True),
            AuditAcknowledgement("evt-1", "EXECUTION_INTENT", True, "yes"),
        ]
        for ack in malformed:
            with self.subTest(ack=ack):
                with self.assertRaises(TrustUnavailable):
                    require_durable_ack(ack, "EXECUTION_INTENT")

    def test_unexpected_ack_object_fails_closed(self):
        with self.assertRaises(TrustUnavailable):
            require_durable_ack(None, "EXECUTION_INTENT")


if __name__ == "__main__":
    unittest.main(verbosity=2)
