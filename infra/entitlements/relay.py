"""Narrow disposable relay for the W-4 commercial outbox -> TC projection.

The relay never reads signing keys and has no table DML grants. Its database
principals can execute only claim/ack/fail/quarantine and TC apply functions.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class RelayResult:
    event_id: str
    status: str
    receipt_id: str | None


def process_batch(source_conn: Any, tc_conn: Any, worker_id: str, limit: int = 25) -> list[RelayResult]:
    """Claim source rows, commit TC apply, then acknowledge source delivery.

    TC commit deliberately precedes source acknowledgement. If the relay dies
    between them, the same event is redelivered and TC returns its durable
    original receipt (at-least-once delivery, idempotent application).
    """
    with source_conn.transaction():
        claimed = source_conn.execute(
            "SELECT * FROM commercial.claim_entitlement_events(%s,%s,30)",
            (worker_id, limit),
        ).fetchall()

    results: list[RelayResult] = []
    for row in claimed:
        (
            event_id, event_type, schema_version, source_tenant_id, aggregate_id,
            aggregate_sequence, active_generation, source_transaction_id,
            occurred_at_text, payload_text, payload_sha256, signing_key_id,
            signature_hex, claim_token,
        ) = row
        try:
            with tc_conn.transaction():
                applied = tc_conn.execute(
                    """SELECT * FROM app.fn_apply_entitlement_event(
                      %s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s
                    )""",
                    (
                        source_tenant_id, event_id, event_type, schema_version,
                        aggregate_id, aggregate_sequence, active_generation,
                        source_transaction_id, occurred_at_text, payload_text,
                        payload_sha256, signing_key_id, signature_hex,
                    ),
                ).fetchone()
            status, receipt_id = applied
            if status == "quarantined":
                with source_conn.transaction():
                    source_conn.execute(
                        "SELECT commercial.quarantine_entitlement_event(%s,%s,%s)",
                        (event_id, claim_token, "tc_quarantined"),
                    )
                results.append(RelayResult(str(event_id), status, None))
                continue
            with source_conn.transaction():
                acked = source_conn.execute(
                    "SELECT commercial.ack_entitlement_event(%s,%s,%s)",
                    (event_id, claim_token, receipt_id),
                ).fetchone()[0]
            if not acked:
                raise RuntimeError("outbox claim lease was lost before acknowledgement")
            results.append(RelayResult(str(event_id), status, str(receipt_id)))
        except Exception as exc:
            # Do not expose exception text: it may contain connection details.
            with source_conn.transaction():
                source_conn.execute(
                    "SELECT commercial.fail_entitlement_event(%s,%s,%s)",
                    (event_id, claim_token, type(exc).__name__),
                )
            raise
    return results


def confirm_freshness(
    tc_conn: Any,
    source_tenant_id: str,
    subscription_id: str,
    sequence: int,
    watermark_sequence: int,
    confirmation_id: str,
    confirmed_at_text: str,
    key_id: str,
    signature_hex: str,
) -> bool:
    with tc_conn.transaction():
        return bool(tc_conn.execute(
            """SELECT app.fn_confirm_entitlement_freshness(
              %s,%s,%s,%s,%s,%s,%s,%s
            )""",
            (source_tenant_id, subscription_id, sequence, watermark_sequence,
             confirmation_id, confirmed_at_text, key_id, signature_hex),
        ).fetchone()[0])


def apply_emergency_deny(
    tc_conn: Any,
    source_tenant_id: str,
    subscription_id: str,
    active_generation: int,
    event_id: str,
    revocation_generation: int,
    denied_at_text: str,
    reason_code: str,
    key_id: str,
    signature_hex: str,
) -> bool:
    """Deny-only path. No corresponding grant/clear/lease-extension function exists."""
    with tc_conn.transaction():
        return bool(tc_conn.execute(
            """SELECT app.fn_apply_emergency_deny(
              %s,%s,%s,%s,%s,%s,%s,%s,%s
            )""",
            (source_tenant_id, subscription_id, active_generation, event_id,
             revocation_generation, denied_at_text, reason_code, key_id, signature_hex),
        ).fetchone()[0])
