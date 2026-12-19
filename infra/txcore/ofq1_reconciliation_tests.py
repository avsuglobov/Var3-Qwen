#!/usr/bin/env python3
"""Adversarial tests for OFQ-1 read-only reconciliation classification."""
from __future__ import annotations

import unittest

from ofq1_reconciliation import (
    CatalogEvidence,
    JournalRowEvidence,
    ReconciliationEvidence,
    ReconciliationOutcome,
    classify_reconciliation,
)


def evidence(**overrides):
    row = JournalRowEvidence(
        "db-target-01", "OFQ1-001", "1", "sha256:abc", "SUCCEEDED",
        "ofq_runner", "ofq_runner",
    )
    catalog = CatalogEvidence(
        True, True, True, True, True, "btree", "enabled",
        "(enabled AND (retired_at IS NULL))",
    )
    values = dict(
        target_attestation_verified=True,
        backend_binding_matches=True,
        authoritative_primary_confirmed=True,
        fencing_confirmed=True,
        journal_read_complete=True,
        target_identity="db-target-01",
        operation_id="OFQ1-001",
        operation_version="1",
        checksum="sha256:abc",
        journal_rows=(row,),
        catalog=catalog,
    )
    values.update(overrides)
    return ReconciliationEvidence(**values)


class ReconciliationTests(unittest.TestCase):
    def test_exact_authoritative_journal_and_catalog_confirm_success(self):
        result = classify_reconciliation(evidence())
        self.assertEqual(result.outcome, ReconciliationOutcome.SUCCESS_CONFIRMED)
        self.assertFalse(result.retry_permitted)
        self.assertTrue(result.execution_hold_must_remain)

    def test_missing_journal_is_unknown_not_permission_to_retry(self):
        result = classify_reconciliation(evidence(journal_rows=()))
        self.assertEqual(result.outcome, ReconciliationOutcome.UNKNOWN)
        self.assertIn("JOURNAL_ROW_COUNT_NOT_EXACTLY_ONE", result.reasons)
        self.assertFalse(result.retry_permitted)

    def test_matching_index_without_journal_is_unknown(self):
        result = classify_reconciliation(evidence(journal_rows=()))
        self.assertEqual(result.outcome, ReconciliationOutcome.UNKNOWN)
        self.assertIn("JOURNAL_ROW_COUNT_NOT_EXACTLY_ONE", result.reasons)

    def test_journal_without_matching_catalog_is_unknown(self):
        catalog = CatalogEvidence(False, False, False, False, False, "btree", "enabled", "enabled")
        result = classify_reconciliation(evidence(catalog=catalog))
        self.assertEqual(result.outcome, ReconciliationOutcome.UNKNOWN)
        self.assertIn("CATALOG_STATE_DOES_NOT_MATCH_EXPECTED_DDL", result.reasons)

    def test_checksum_or_target_mismatch_is_unknown(self):
        row = JournalRowEvidence(
            "other-target", "OFQ1-001", "1", "sha256:wrong", "SUCCEEDED",
            "ofq_runner", "ofq_runner",
        )
        result = classify_reconciliation(evidence(journal_rows=(row,)))
        self.assertEqual(result.outcome, ReconciliationOutcome.UNKNOWN)
        self.assertIn("JOURNAL_ROW_DOES_NOT_MATCH_OPERATION", result.reasons)

    def test_duplicate_rows_are_unknown(self):
        base = evidence().journal_rows[0]
        result = classify_reconciliation(evidence(journal_rows=(base, base)))
        self.assertEqual(result.outcome, ReconciliationOutcome.UNKNOWN)

    def test_no_primary_or_fencing_proof_means_unknown(self):
        result = classify_reconciliation(evidence(
            authoritative_primary_confirmed=False, fencing_confirmed=False
        ))
        self.assertEqual(result.outcome, ReconciliationOutcome.UNKNOWN)
        self.assertIn("AUTHORITATIVE_PRIMARY_NOT_CONFIRMED", result.reasons)
        self.assertIn("FENCING_NOT_CONFIRMED", result.reasons)

    def test_unverified_attestation_or_wrong_backend_means_unknown(self):
        result = classify_reconciliation(evidence(
            target_attestation_verified=False, backend_binding_matches=False
        ))
        self.assertEqual(result.outcome, ReconciliationOutcome.UNKNOWN)

    def test_incomplete_journal_read_means_unknown(self):
        result = classify_reconciliation(evidence(journal_read_complete=False))
        self.assertEqual(result.outcome, ReconciliationOutcome.UNKNOWN)

    def test_malformed_catalog_and_journal_container_fail_closed(self):
        result = classify_reconciliation(evidence(catalog=object()))
        self.assertEqual(result.outcome, ReconciliationOutcome.UNKNOWN)
        self.assertIn("CATALOG_EVIDENCE_INVALID", result.reasons)
        result = classify_reconciliation(evidence(journal_rows=None))
        self.assertEqual(result.outcome, ReconciliationOutcome.UNKNOWN)
        self.assertIn("JOURNAL_ROWS_CONTAINER_INVALID", result.reasons)

    def test_malformed_session_identity_fails_closed_without_exception(self):
        row = JournalRowEvidence(
            "db-target-01", "OFQ1-001", "1", "sha256:abc", "SUCCEEDED",
            None, "ofq_runner",
        )
        result = classify_reconciliation(evidence(journal_rows=(row,)))
        self.assertEqual(result.outcome, ReconciliationOutcome.UNKNOWN)
        self.assertIn("JOURNAL_SESSION_IDENTITY_INVALID", result.reasons)

    def test_truthy_non_boolean_trust_flags_are_unknown(self):
        result = classify_reconciliation(evidence(
            target_attestation_verified="false"
        ))
        self.assertEqual(result.outcome, ReconciliationOutcome.UNKNOWN)
        self.assertIn("TARGET_ATTESTATION_VERIFIED_FLAG_INVALID", result.reasons)

    def test_truthy_non_boolean_catalog_flags_are_unknown(self):
        catalog = CatalogEvidence(
            "false", True, True, True, True, "btree", "enabled",
            "(enabled AND (retired_at IS NULL))",
        )
        result = classify_reconciliation(evidence(catalog=catalog))
        self.assertEqual(result.outcome, ReconciliationOutcome.UNKNOWN)
        self.assertIn("CATALOG_STATE_DOES_NOT_MATCH_EXPECTED_DDL", result.reasons)

    def test_non_string_operation_identity_is_unknown(self):
        result = classify_reconciliation(evidence(operation_id=123))
        self.assertEqual(result.outcome, ReconciliationOutcome.UNKNOWN)
        self.assertIn("OPERATION_ID_INVALID", result.reasons)

    def test_role_switching_in_journal_evidence_means_unknown(self):
        row = JournalRowEvidence(
            "db-target-01", "OFQ1-001", "1", "sha256:abc", "SUCCEEDED",
            "ofq_runner", "other_role",
        )
        result = classify_reconciliation(evidence(journal_rows=(row,)))
        self.assertEqual(result.outcome, ReconciliationOutcome.UNKNOWN)
        self.assertIn("JOURNAL_SESSION_IDENTITY_INVALID", result.reasons)


if __name__ == "__main__":
    unittest.main(verbosity=2)
