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
    for flag_name in (
        "target_attestation_verified", "backend_binding_matches",
        "authoritative_primary_confirmed", "fencing_confirmed",
        "journal_read_complete",
    ):
        if type(getattr(evidence, flag_name)) is not bool:
            reasons.append(f"{flag_name.upper()}_FLAG_INVALID")
    if evidence.target_attestation_verified is not True:
        reasons.append("TARGET_ATTESTATION_NOT_VERIFIED")
    if evidence.backend_binding_matches is not True:
        reasons.append("BACKEND_BINDING_NOT_MATCHED")
    if evidence.authoritative_primary_confirmed is not True:
        reasons.append("AUTHORITATIVE_PRIMARY_NOT_CONFIRMED")
    if evidence.fencing_confirmed is not True:
        reasons.append("FENCING_NOT_CONFIRMED")
    if evidence.journal_read_complete is not True:
        reasons.append("JOURNAL_READ_NOT_PROVEN_COMPLETE")
    for field_name in ("target_identity", "operation_id", "operation_version", "checksum"):
        field_value = getattr(evidence, field_name)
        if not isinstance(field_value, str) or not field_value.strip():
            reasons.append(f"{field_name.upper()}_INVALID")
    if not isinstance(evidence.journal_rows, tuple):
        reasons.append("JOURNAL_ROWS_CONTAINER_INVALID")
    elif len(evidence.journal_rows) != 1:
        reasons.append("JOURNAL_ROW_COUNT_NOT_EXACTLY_ONE")
    elif not isinstance(evidence.journal_rows[0], JournalRowEvidence):
        reasons.append("JOURNAL_ROW_EVIDENCE_INVALID")
    else:
        row = evidence.journal_rows[0]
        if (
            not all(isinstance(value, str) and value.strip() for value in (
                row.target_identity, row.operation_id, row.operation_version,
                row.checksum, row.outcome,
            ))
            or row.target_identity != evidence.target_identity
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
        all(type(value) is bool for value in (
            catalog.expected_index_present, catalog.unique, catalog.valid,
            catalog.ready, catalog.live,
        ))
        and catalog.expected_index_present is True
        and catalog.unique is True and catalog.valid is True
        and catalog.ready is True and catalog.live is True
        and isinstance(catalog.access_method, str)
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
