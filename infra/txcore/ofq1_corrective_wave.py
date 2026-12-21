#!/usr/bin/env python3
"""Allowlisted OFQ-1 corrective wave.

The module CLI remains fail-closed. The provider-neutral local Ubuntu agent
may invoke the transaction function only as root, using its own registered
target configuration and the exact PostgreSQL connection it owns. The
test-only proof issuer remains limited to disposable socket-only CI clusters.
Stage/production and operational use remain blocked pending independent review
and B-01/B-02/B-03 acceptance.
"""
from __future__ import annotations

from dataclasses import dataclass
import hashlib
import json
import os
import re
import sys
import uuid

import psycopg

WAVE_ID = "OFQ1_TAC_SINGLE_ACTIVE_KEY"
WAVE_VERSION = "1"
RUNNER_VERSION = "0.2.0"
INDEX_NAME = "uq_actor_context_keys_single_active"
DDL = (
    "CREATE UNIQUE INDEX uq_actor_context_keys_single_active "
    "ON app.actor_context_keys (enabled) "
    "WHERE enabled AND retired_at IS NULL"
)
DDL_SHA256 = hashlib.sha256(DDL.encode("utf-8")).hexdigest()
LOCK_MODE = "SHARE ROW EXCLUSIVE"
_SENTINEL = object()


class WaveError(RuntimeError):
    pass


@dataclass(frozen=True)
class TargetProof:
    connection_id: int
    database_name: str
    logical_target_id: str
    registry_revision: str
    test_only: bool
    _sentinel: object


_ATTESTOR_SENTINEL = object()


def _attestor_issue_proof(connection, logical_target_id: str, registry_revision: str) -> TargetProof:
    """Issue a local-host proof only inside the root-owned agent process."""
    if os.geteuid() != 0:
        raise WaveError("local attestor proof can only be issued by root")
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._:-]{2,127}", logical_target_id):
        raise WaveError("invalid registered target identity")
    if not re.fullmatch(r"[0-9a-f]{64}", registry_revision):
        raise WaveError("invalid registry revision")
    return TargetProof(id(connection), connection.info.dbname, logical_target_id,
                       registry_revision, False, _ATTESTOR_SENTINEL)


def _test_only_issue_proof(connection, logical_target_id: str) -> TargetProof:
    """Issue a deliberately non-production proof for disposable CI fixtures."""
    if os.environ.get("OFQ1_TEST_ALLOW_RESET") != "1":
        raise WaveError("test-only proof issuer is disabled")
    run_root = os.environ.get("OFQ1_TEST_RUN_ROOT")
    run_id = os.environ.get("OFQ1_TEST_RUN_ID")
    if not run_root or not run_id:
        raise WaveError("test proof requires the current ephemeral run identity")
    from pathlib import Path
    root = Path(run_root).resolve()
    manifest = json.loads((root / "w2prov-run.json").read_text(encoding="utf-8"))
    if manifest.get("kind") != "w2prov-test-run" or manifest.get("run_id") != run_id or Path(manifest.get("run_root", "")).resolve() != root:
        raise WaveError("test run manifest ownership mismatch")
    facts = connection.execute(
        "SELECT current_database(), session_user, current_user, "
        "inet_server_addr(), current_setting('data_directory')"
    ).fetchone()
    host = connection.info.host or ""
    if (facts[1] != "postgres" or facts[2] != "postgres" or facts[3] is not None
            or not Path(host).resolve().is_relative_to((root / "sock").resolve())
            or not Path(facts[4]).resolve().is_relative_to(root)
            or not facts[0].startswith("ofq1w2_" + run_id.replace("-", "")[:16])):
        raise WaveError("test proof requires this run's socket-only disposable database")
    return TargetProof(id(connection), facts[0], logical_target_id,
                       "disposable-ci", True, _SENTINEL)


def _index_state(conn):
    rows = conn.execute(
        "SELECT i.indisunique, i.indisvalid, i.indisready, i.indislive, "
        "pg_catalog.pg_get_expr(i.indpred, i.indrelid), "
        "pg_catalog.pg_get_indexdef(i.indexrelid, 1, true), am.amname, "
        "i.indnkeyatts, i.indnatts, i.indkey[0], a.attname, opc.opcname "
        "FROM pg_catalog.pg_index i "
        "JOIN pg_catalog.pg_class x ON x.oid=i.indexrelid "
        "JOIN pg_catalog.pg_class t ON t.oid=i.indrelid "
        "JOIN pg_catalog.pg_namespace n ON n.oid=t.relnamespace "
        "JOIN pg_catalog.pg_am am ON am.oid=x.relam "
        "JOIN pg_catalog.pg_attribute a ON a.attrelid=t.oid AND a.attnum=i.indkey[0] "
        "JOIN pg_catalog.pg_opclass opc ON opc.oid=i.indclass[0] "
        "WHERE n.nspname='app' AND t.relname='actor_context_keys' AND x.relname=%s",
        (INDEX_NAME,),
    ).fetchall()
    if len(rows) > 1:
        raise WaveError("duplicate expected index catalog entries")
    if not rows:
        return None
    row = rows[0]
    pred = "".join((row[4] or "").lower().split()).replace("(", "").replace(")", "").replace('"', "")
    key = "".join((row[5] or "").lower().split()).replace('"', "")
    if not (row[0] and row[1] and row[2] and row[3] and row[6] == "btree"
            and row[7] == 1 and row[8] == 1 and row[9] > 0
            and row[10] == "enabled" and row[11] == "bool_ops"
            and pred == "enabledandretired_atisnull" and key == "enabled"):
        raise WaveError("same-name index is invalid or has unexpected definition")
    return row


def _verify_journal(conn, session_user: str):
    schema = conn.execute(
        "SELECT pg_catalog.pg_get_userbyid(n.nspowner), "
        "(SELECT count(*) FROM pg_catalog.aclexplode(coalesce(n.nspacl, pg_catalog.acldefault('n', n.nspowner))) a "
        "WHERE a.grantee=0 AND a.privilege_type='CREATE') "
        "FROM pg_catalog.pg_namespace n WHERE n.nspname='ops'"
    ).fetchone()
    if schema is None or schema[0] != session_user or schema[1] != 0:
        raise WaveError("corrective journal schema owner/grants mismatch")
    row = conn.execute(
        "SELECT c.relkind, pg_catalog.pg_get_userbyid(c.relowner), "
        "c.relrowsecurity, c.relforcerowsecurity, c.relispartition, "
        "EXISTS (SELECT 1 FROM pg_catalog.pg_inherits h WHERE h.inhrelid=c.oid), "
        "(SELECT count(*) FROM pg_catalog.pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal), "
        "(SELECT count(*) FROM pg_catalog.pg_rewrite r WHERE r.ev_class=c.oid AND r.rulename <> '_RETURN'), "
        "(SELECT count(*) FROM pg_catalog.aclexplode(coalesce(c.relacl, pg_catalog.acldefault('r', c.relowner))) a "
        " WHERE a.grantee=0 AND a.privilege_type IN ('SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER')) "
        "FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace "
        "WHERE n.nspname='ops' AND c.relname='corrective_wave_journal'"
    ).fetchone()
    if row is None:
        raise WaveError("pre-bootstrapped corrective journal is missing")
    if not (row[0] == "r" and row[1] == session_user and not row[2] and not row[3]
            and not row[4] and not row[5] and row[6] == 0 and row[7] == 0 and row[8] == 0):
        raise WaveError("corrective journal owner/object shape mismatch")
    columns = conn.execute(
        "SELECT a.attname, pg_catalog.format_type(a.atttypid,a.atttypmod), a.attnotnull "
        "FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid=a.attrelid "
        "JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace "
        "WHERE n.nspname='ops' AND c.relname='corrective_wave_journal' "
        "AND a.attnum>0 AND NOT a.attisdropped ORDER BY a.attnum"
    ).fetchall()
    expected = [
        ("target_identity", "text", True), ("operation_id", "text", True),
        ("operation_version", "text", True), ("checksum_algorithm", "text", True),
        ("checksum", "text", True), ("outcome", "text", True),
        ("started_at", "timestamp with time zone", True),
        ("completed_at", "timestamp with time zone", True),
        ("session_user_name", "text", True), ("current_user_name", "text", True),
        ("runner_version", "text", True), ("evidence_ref", "text", False),
        ("correlation_id", "text", True),
    ]
    if columns != expected:
        raise WaveError("corrective journal columns/type/nullability mismatch")
    constraints = conn.execute(
        "SELECT conname, contype, pg_catalog.pg_get_constraintdef(oid) "
        "FROM pg_catalog.pg_constraint WHERE conrelid='ops.corrective_wave_journal'::regclass "
        "ORDER BY conname"
    ).fetchall()
    expected_constraints = [
        ("corrective_wave_journal_outcome_ck", "c", "CHECK ((outcome = 'SUCCEEDED'::text))"),
        ("corrective_wave_journal_pk", "p", "PRIMARY KEY (target_identity, operation_id, operation_version)"),
    ]
    if constraints != expected_constraints:
        raise WaveError("corrective journal constraints mismatch")
    if not conn.execute("SELECT has_table_privilege(%s,'ops.corrective_wave_journal','INSERT,SELECT')", (session_user,)).fetchone()[0]:
        raise WaveError("corrective journal grants are insufficient")


def _journal_row(conn, target_id: str):
    return conn.execute(
        "SELECT checksum_algorithm, checksum, outcome FROM ops.corrective_wave_journal "
        "WHERE target_identity=%s AND operation_id=%s AND operation_version=%s",
        (target_id, WAVE_ID, WAVE_VERSION),
    ).fetchone()


def apply_wave(connection, proof: TargetProof, lock_timeout_ms: int = 5000) -> dict:
    if not isinstance(proof, TargetProof):
        raise WaveError("trusted F-02 target attestation is unavailable")
    test_proof = proof._sentinel is _SENTINEL and proof.test_only
    host_proof = proof._sentinel is _ATTESTOR_SENTINEL and not proof.test_only and os.geteuid() == 0
    if not (test_proof or host_proof):
        raise WaveError("trusted F-02 target attestation is unavailable")
    # The current local host proof is not an independent external target
    # attestation, and the production approval/audit/hold providers are not
    # wired into this transaction path. Do not allow the Ubuntu agent to
    # bypass the fail-closed CLI by importing apply_wave directly.
    if host_proof:
        raise WaveError(
            "operational OFQ-1 execution is disabled until the reviewed "
            "SECURITY DEFINER routine and external approval/audit/hold gate are wired"
        )
    if proof.connection_id != id(connection):
        raise WaveError("target proof is not bound to this exact connection")
    if not 100 <= lock_timeout_ms <= 30000:
        raise WaveError("lock timeout outside approved bounds")
    if getattr(connection.info.transaction_status, "name", "") != "IDLE":
        raise WaveError("runner requires a fresh IDLE connection")
    facts = connection.execute(
        "SELECT current_database(), session_user, current_user, "
        "current_setting('server_version_num')::int"
    ).fetchone()
    if facts[0] != proof.database_name or facts[1] != facts[2] or facts[3] // 10000 not in (16, 17):
        raise WaveError("connection/target principal or PostgreSQL version mismatch")
    owner = connection.execute(
        "SELECT pg_catalog.pg_get_userbyid(c.relowner) "
        "FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace "
        "WHERE n.nspname='app' AND c.relname='actor_context_keys'"
    ).fetchone()
    if owner is None or owner[0] != facts[1]:
        raise WaveError("execution principal must own actor_context_keys; SET ROLE is not accepted")
    _verify_journal(connection, facts[1])
    idx = _index_state(connection)
    prior = _journal_row(connection, proof.logical_target_id)
    if idx is not None:
        if prior != ("sha256", DDL_SHA256, "SUCCEEDED"):
            raise WaveError("valid index exists without matching corrective journal evidence")
        return {"status": "ALREADY_APPLIED", "target": proof.logical_target_id,
                "operation": WAVE_ID, "checksum": DDL_SHA256}
    if prior is not None:
        raise WaveError("journal/index state disagreement; stop for manual reconciliation")
    count = connection.execute(
        "SELECT count(*) FROM app.actor_context_keys WHERE enabled IS TRUE AND retired_at IS NULL"
    ).fetchone()[0]
    if count > 1:
        raise WaveError("duplicate active keys detected; no automatic remediation is permitted")
    started = connection.execute("SELECT clock_timestamp()").fetchone()[0]
    correlation = str(uuid.uuid4())
    try:
        with connection.transaction():
            connection.execute("SELECT set_config('lock_timeout', %s, true)", (f"{lock_timeout_ms}ms",))
            connection.execute("LOCK TABLE app.actor_context_keys IN SHARE ROW EXCLUSIVE MODE")
            count = connection.execute(
                "SELECT count(*) FROM app.actor_context_keys WHERE enabled IS TRUE AND retired_at IS NULL"
            ).fetchone()[0]
            if count > 1:
                raise WaveError("duplicate active keys detected under table lock")
            if _index_state(connection) is not None:
                raise WaveError("index appeared concurrently; reconcile journal/catalog before retry")
            connection.execute(DDL)
            connection.execute(
                "INSERT INTO ops.corrective_wave_journal "
                "(target_identity,operation_id,operation_version,checksum_algorithm,checksum,outcome,"
                "started_at,completed_at,session_user_name,current_user_name,runner_version,evidence_ref,correlation_id) "
                "VALUES (%s,%s,%s,'sha256',%s,'SUCCEEDED',%s,clock_timestamp(),%s,%s,%s,NULL,%s)",
                (proof.logical_target_id, WAVE_ID, WAVE_VERSION, DDL_SHA256,
                 started, facts[1], facts[2], RUNNER_VERSION, correlation),
            )
    except psycopg.Error as exc:
        raise WaveError(f"corrective transaction failed ({exc.sqlstate or type(exc).__name__}); reconcile before retry") from None
    # Same connection is retained; catalog and journal are checked after COMMIT.
    idx = _index_state(connection)
    prior = _journal_row(connection, proof.logical_target_id)
    if idx is None or prior != ("sha256", DDL_SHA256, "SUCCEEDED"):
        raise WaveError("post-commit catalog/journal verification failed; target requires hold and reconciliation")
    return {"status": "APPLIED", "target": proof.logical_target_id,
            "operation": WAVE_ID, "checksum": DDL_SHA256,
            "active_key_count": count, "postgres_major": facts[3] // 10000}


def main() -> int:
    print("STOP: F-02 live-target attestor and B-03 external audit/hold are not implemented; no database was opened.", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
