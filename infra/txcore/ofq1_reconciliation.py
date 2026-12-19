#!/usr/bin/env python3
"""Read-only, fail-closed OFQ-1 uncertain-COMMIT reconciliation classifier.

This module does not connect to PostgreSQL, read a journal, verify signatures,
establish primary/fencing status, or authorize retries. It classifies evidence
already obtained by trusted adapters. Any missing, contradictory or
non-authoritative evidence remains UNKNOWN and never authorizes DDL retry.
"""
from __future__ import annotations

from dataclasses import dataclass
from enum import Enum


class ReconciliationOutcome(str, Enum):
    SUCCESS_CONFIRMED = "SUCCESS_CONFIRMED"
    UNKNOWN = "UNKNOWN"


@dataclass(frozen=True)
class JournalRowEvidence:
    target_identity: str
    operation_id: str
    operation_version: str
    checksum: str
    outcome: str
    session_user: str
    current_user: str


@dataclass(frozen=True)
class CatalogEvidence:
    expected_index_present: bool
    unique: bool
    valid: bool
    ready: bool
    live: bool
    access_method: str
    key_expression: str
    predicate: str


@dataclass(frozen=True)
class ReconciliationEvidence:
    # These booleans must be supplied only by independently trusted adapters.
    target_attestation_verified: bool
    backend_binding_matches: bool
    authoritative_primary_confirmed: bool
    fencing_confirmed: bool
    journal_read_complete: bool
    target_identity: str
    operation_id: str
    operation_version: str
    checksum: str
    journal_rows: tuple[JournalRowEvidence, ...]
    catalog: CatalogEvidence | None


@dataclass(frozen=True)
class ReconciliationDecision:
    outcome: ReconciliationOutcome
    reasons: tuple[str, ...]
    retry_permitted: bool = False
    execution_hold_must_remain: bool = True


def _norm(value: str) -> str:
    if not isinstance(value, str):
        return ""
    return "".join(value.lower().split()).replace("(", "").replace(")", "").replace('"', "")


def classify_reconciliation(evidence: ReconciliationEvidence) -> ReconciliationDecision:
    """Return success only when every required authoritative signal agrees."""
    reasons: list[str] = []
    if not isinstance(evidence, ReconciliationEvidence):
        return ReconciliationDecision(
            ReconciliationOutcome.UNKNOWN, ("EVIDENCE_OBJECT_INVALID",), False, True
        )
    if not evidence.target_attestation_verified:
        reasons.append("TARGET_ATTESTATION_NOT_VERIFIED")
    if not evidence.backend_binding_matches:
        reasons.append("BACKEND_BINDING_NOT_MATCHED")
    if not evidence.authoritative_primary_confirmed:
        reasons.append("AUTHORITATIVE_PRIMARY_NOT_CONFIRMED")
    if not evidence.fencing_confirmed:
        reasons.append("FENCING_NOT_CONFIRMED")
    if not evidence.journal_read_complete:
        reasons.append("JOURNAL_READ_NOT_PROVEN_COMPLETE")
    if not evidence.target_identity or not evidence.operation_id:
        reasons.append("OPERATION_IDENTITY_INCOMPLETE")
    if not evidence.operation_version or not evidence.checksum:
        reasons.append("OPERATION_VERSION_OR_CHECKSUM_MISSING")
    if not isinstance(evidence.journal_rows, tuple):
        reasons.append("JOURNAL_ROWS_CONTAINER_INVALID")
    elif len(evidence.journal_rows) != 1:
        reasons.append("JOURNAL_ROW_COUNT_NOT_EXACTLY_ONE")
    elif not isinstance(evidence.journal_rows[0], JournalRowEvidence):
        reasons.append("JOURNAL_ROW_EVIDENCE_INVALID")
    else:
        row = evidence.journal_rows[0]
        if (
            row.target_identity != evidence.target_identity
            or row.operation_id != evidence.operation_id
            or row.operation_version != evidence.operation_version
            or row.checksum != evidence.checksum
            or row.outcome != "SUCCEEDED"
        ):
            reasons.append("JOURNAL_ROW_DOES_NOT_MATCH_OPERATION")
        if (
            not isinstance(row.session_user, str) or not row.session_user.strip()
            or not isinstance(row.current_user, str) or not row.current_user.strip()
            or row.session_user != row.current_user
        ):
            reasons.append("JOURNAL_SESSION_IDENTITY_INVALID")
    catalog = evidence.catalog
    if catalog is None:
        reasons.append("CATALOG_EVIDENCE_MISSING")
    elif not isinstance(catalog, CatalogEvidence):
        reasons.append("CATALOG_EVIDENCE_INVALID")
    elif not (
        catalog.expected_index_present
        and catalog.unique and catalog.valid and catalog.ready and catalog.live
        and catalog.access_method == "btree"
        and _norm(catalog.key_expression) == "enabled"
        and _norm(catalog.predicate) == "enabledandretired_atisnull"
    ):
        reasons.append("CATALOG_STATE_DOES_NOT_MATCH_EXPECTED_DDL")

    if reasons:
        return ReconciliationDecision(
            ReconciliationOutcome.UNKNOWN, tuple(reasons), False, True
        )
    return ReconciliationDecision(
        ReconciliationOutcome.SUCCESS_CONFIRMED,
        ("AUTHORITATIVE_JOURNAL_AND_CATALOG_AGREE",),
        False,
        True,
    )
