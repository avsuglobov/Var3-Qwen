#!/usr/bin/env python3
"""Read-only OFQ-1 preflight inspection.

This module deliberately does not execute corrective DDL, bootstrap the
journal, connect to a target, or claim that a database has been authenticated.
A trusted connection and a separately verified target-attestation adapter are
future prerequisites. The returned PostgreSQL session facts are observations,
not a cluster identity or trust proof.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any


INDEX_SCHEMA = "app"
INDEX_TABLE = "actor_context_keys"
INDEX_NAME = "uq_actor_context_keys_single_active"
JOURNAL_SCHEMA = "ops"
JOURNAL_TABLE = "corrective_wave_journal"

SQL_SESSION_FACTS = """
SELECT current_database(),
       session_user,
       current_user,
       pg_catalog.pg_backend_pid(),
       pg_catalog.current_setting('server_version_num')::integer,
       pg_catalog.current_setting('transaction_isolation'),
       pg_catalog.pg_postmaster_start_time(),
       (SELECT backend_start
          FROM pg_catalog.pg_stat_activity
         WHERE pid = pg_catalog.pg_backend_pid())
"""

SQL_RELATION = """
SELECT n.nspname,
       c.relname,
       c.relkind,
       pg_catalog.pg_get_userbyid(c.relowner),
       c.relrowsecurity,
       c.relforcerowsecurity,
       c.relispartition,
       EXISTS (
         SELECT 1 FROM pg_catalog.pg_inherits h WHERE h.inhrelid = c.oid
       ) AS has_parent
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = %s AND c.relname = %s
"""

SQL_INDEX = """
SELECT ns.nspname,
       tbl.relname,
       idx.relname,
       am.amname,
       i.indisunique,
       i.indisvalid,
       i.indisready,
       i.indislive,
       pg_catalog.pg_get_indexdef(i.indexrelid),
       pg_catalog.pg_get_expr(i.indpred, i.indrelid),
       i.indnatts,
       i.indnkeyatts,
       pg_catalog.pg_get_indexdef(i.indexrelid, 1, true)
  FROM pg_catalog.pg_index i
  JOIN pg_catalog.pg_class idx ON idx.oid = i.indexrelid
  JOIN pg_catalog.pg_class tbl ON tbl.oid = i.indrelid
  JOIN pg_catalog.pg_namespace ns ON ns.oid = tbl.relnamespace
  JOIN pg_catalog.pg_am am ON am.oid = idx.relam
 WHERE ns.nspname = %s
   AND tbl.relname = %s
   AND idx.relname = %s
"""

SQL_DUPLICATES = """
SELECT count(*)
  FROM app.actor_context_keys
 WHERE enabled IS TRUE
   AND retired_at IS NULL
"""

SQL_JOURNAL_OBJECTS = """
SELECT c.relkind,
       pg_catalog.pg_get_userbyid(c.relowner),
       c.relrowsecurity,
       c.relforcerowsecurity,
       c.relispartition,
       EXISTS (SELECT 1 FROM pg_catalog.pg_inherits h WHERE h.inhrelid = c.oid),
       (SELECT count(*) FROM pg_catalog.pg_trigger t
         WHERE t.tgrelid = c.oid AND NOT t.tgisinternal),
       (SELECT count(*) FROM pg_catalog.pg_rewrite r
         WHERE r.ev_class = c.oid AND r.rulename <> '_RETURN')
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = %s AND c.relname = %s
"""

SQL_JOURNAL_COLUMNS = """
SELECT a.attname, pg_catalog.format_type(a.atttypid, a.atttypmod), a.attnotnull
  FROM pg_catalog.pg_attribute a
  JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = %s
   AND c.relname = %s
   AND a.attnum > 0
   AND NOT a.attisdropped
 ORDER BY a.attnum
"""

SQL_JOURNAL_CONSTRAINTS = """
SELECT conname, contype, pg_catalog.pg_get_constraintdef(oid)
  FROM pg_catalog.pg_constraint
 WHERE conrelid = pg_catalog.to_regclass(%s)
 ORDER BY conname
"""

SQL_JOURNAL_INDEXES = """
SELECT ci.relname, i.indisunique, i.indisvalid, pg_catalog.pg_get_indexdef(i.indexrelid)
  FROM pg_catalog.pg_index i
  JOIN pg_catalog.pg_class ci ON ci.oid = i.indexrelid
 WHERE i.indrelid = pg_catalog.to_regclass(%s)
 ORDER BY ci.relname
"""


@dataclass(frozen=True)
class SessionFacts:
    database_name: str
    session_user: str
    current_user: str
    backend_pid: int
    server_version_num: int
    transaction_isolation: str
    postmaster_started_at: str
    backend_started_at: str | None

    @property
    def major_version(self) -> int:
        return self.server_version_num // 10000


@dataclass(frozen=True)
class RelationFacts:
    schema: str
    name: str
    relkind: str
    owner: str
    row_security: bool
    force_row_security: bool
    is_partition: bool
    has_parent: bool


@dataclass(frozen=True)
class IndexFacts:
    schema: str
    table: str
    name: str
    access_method: str
    unique: bool
    valid: bool
    ready: bool
    live: bool
    definition: str
    predicate: str | None
    attribute_count: int
    key_attribute_count: int
    key_expression: str


@dataclass(frozen=True)
class JournalFacts:
    relation: RelationFacts
    user_trigger_count: int
    rewrite_rule_count: int
    columns: tuple[tuple[str, str, bool], ...]
    constraints: tuple[tuple[str, str, str], ...]
    indexes: tuple[tuple[str, bool, bool, str], ...]


@dataclass(frozen=True)
class PreflightReport:
    status: str
    session: SessionFacts
    target_identity_verified: bool
    target_identity_note: str
    actor_context_table_present: bool
    active_key_count: int | None
    expected_index: IndexFacts | None
    journal: JournalFacts | None
    findings: tuple[str, ...]
    execution_permitted: bool

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _catalog_text(value: object, field: str) -> str:
    """Decode PostgreSQL text/name values without turning bytes into b'...' strings."""
    if isinstance(value, str):
        return value
    if isinstance(value, bytes):
        try:
            return value.decode("utf-8", errors="strict")
        except UnicodeDecodeError as exc:
            raise ValueError(f"{field} is not valid UTF-8 under SQL_ASCII") from exc
    raise TypeError(f"{field} must be returned as text or bytes")


def _normalize_expression(value: str | None) -> str:
    if value is None:
        return ""
    return "".join(value.lower().split()).replace("(", "").replace(")", "").replace('"', "")


def _relation(cursor, schema: str, name: str) -> RelationFacts | None:
    row = cursor.execute(SQL_RELATION, (schema, name)).fetchone()
    if row is None:
        return None
    return RelationFacts(
        schema=_catalog_text(row[0], "relation schema"),
        name=_catalog_text(row[1], "relation name"),
        relkind=_catalog_text(row[2], "relation kind"),
        owner=_catalog_text(row[3], "relation owner"),
        row_security=bool(row[4]), force_row_security=bool(row[5]),
        is_partition=bool(row[6]), has_parent=bool(row[7]),
    )


def inspect_connection(connection) -> PreflightReport:
    """Inspect an already-open connection without performing any writes.

    The caller must provide a fresh connection in IDLE state. The function
    opens a read-only transaction and refuses nested/ambient transactions.
    It never accepts a DSN, target label, journal name, SQL path or identity
    assertion from the caller.
    """
    tx_status = getattr(connection.info, "transaction_status", None)
    if tx_status is None or getattr(tx_status, "name", "") != "IDLE":
        raise ValueError("OFQ-1 preflight requires a fresh IDLE connection")

    findings: list[str] = []
    with connection.transaction():
        with connection.cursor() as cur:
            cur.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
            # Catalog references below are schema-qualified as defense in depth.
            # Pin the transaction search_path so future unqualified catalog names
            # cannot be redirected through caller-controlled schemas.
            cur.execute("SET LOCAL search_path = pg_catalog")
            raw = cur.execute(SQL_SESSION_FACTS).fetchone()
            session = SessionFacts(
                database_name=_catalog_text(raw[0], "database name"),
                session_user=_catalog_text(raw[1], "session user"),
                current_user=_catalog_text(raw[2], "current user"),
                backend_pid=int(raw[3]),
                server_version_num=int(raw[4]),
                transaction_isolation=_catalog_text(raw[5], "transaction isolation"),
                postmaster_started_at=raw[6].isoformat(),
                backend_started_at=raw[7].isoformat() if raw[7] else None,
            )

            actor_relation = _relation(cur, INDEX_SCHEMA, INDEX_TABLE)
            if actor_relation is None:
                findings.append("ACTOR_CONTEXT_TABLE_MISSING")
                active_count = None
                index = None
            else:
                active_count = int(cur.execute(SQL_DUPLICATES).fetchone()[0])
                index_row = cur.execute(
                    SQL_INDEX, (INDEX_SCHEMA, INDEX_TABLE, INDEX_NAME)
                ).fetchone()
                index = None if index_row is None else IndexFacts(
                    schema=_catalog_text(index_row[0], "index schema"),
                    table=_catalog_text(index_row[1], "index table"),
                    name=_catalog_text(index_row[2], "index name"),
                    access_method=_catalog_text(index_row[3], "index access method"),
                    unique=bool(index_row[4]), valid=bool(index_row[5]),
                    ready=bool(index_row[6]), live=bool(index_row[7]),
                    definition=_catalog_text(index_row[8], "index definition"),
                    predicate=_catalog_text(index_row[9], "index predicate") if index_row[9] is not None else None,
                    attribute_count=int(index_row[10]),
                    key_attribute_count=int(index_row[11]),
                    key_expression=_catalog_text(index_row[12], "index key expression"),
                )
                if active_count > 1:
                    findings.append("DUPLICATE_ACTIVE_KEYS")
                if index is None:
                    findings.append("EXPECTED_INDEX_MISSING")
                if index is not None:
                    expected_predicate = "enabledandretired_atisnull"
                    actual_predicate = _normalize_expression(index.predicate)
                    actual_key = _normalize_expression(index.key_expression)
                    if not (
                        index.unique
                        and index.valid
                        and index.ready
                        and index.live
                        and index.access_method == "btree"
                        and index.attribute_count == 1
                        and index.key_attribute_count == 1
                        and actual_key == "enabled"
                        and actual_predicate == expected_predicate
                    ):
                        findings.append("EXPECTED_INDEX_NAME_HAS_UNSAFE_STATE")

            journal_relation = _relation(cur, JOURNAL_SCHEMA, JOURNAL_TABLE)
            journal = None
            if journal_relation is None:
                findings.append("CORRECTIVE_JOURNAL_MISSING")
            else:
                obj = cur.execute(
                    SQL_JOURNAL_OBJECTS, (JOURNAL_SCHEMA, JOURNAL_TABLE)
                ).fetchone()
                columns = tuple(
                    (_catalog_text(r[0], "journal column name"), _catalog_text(r[1], "journal column type"), bool(r[2]))
                    for r in cur.execute(
                        SQL_JOURNAL_COLUMNS, (JOURNAL_SCHEMA, JOURNAL_TABLE)
                    ).fetchall()
                )
                qualified = f"{JOURNAL_SCHEMA}.{JOURNAL_TABLE}"
                constraints = tuple(
                    (_catalog_text(r[0], "journal constraint name"), _catalog_text(r[1], "journal constraint type"), _catalog_text(r[2], "journal constraint definition"))
                    for r in cur.execute(SQL_JOURNAL_CONSTRAINTS, (qualified,)).fetchall()
                )
                indexes = tuple(
                    (_catalog_text(r[0], "journal index name"), bool(r[1]), bool(r[2]), _catalog_text(r[3], "journal index definition"))
                    for r in cur.execute(SQL_JOURNAL_INDEXES, (qualified,)).fetchall()
                )
                journal = JournalFacts(
                    relation=journal_relation,
                    user_trigger_count=int(obj[6]),
                    rewrite_rule_count=int(obj[7]),
                    columns=columns,
                    constraints=constraints,
                    indexes=indexes,
                )
                if (
                    journal_relation.relkind != "r"
                    or journal_relation.row_security
                    or journal_relation.force_row_security
                    or journal_relation.is_partition
                    or journal_relation.has_parent
                    or journal.user_trigger_count
                    or journal.rewrite_rule_count
                ):
                    findings.append("CORRECTIVE_JOURNAL_OBJECT_DRIFT")
                # The physical journal schema, owner role and grants have not
                # yet been finalized by B-03. Report this explicitly instead
                # of treating the presence of a relation as acceptance.
                findings.append("CORRECTIVE_JOURNAL_SCHEMA_CONTRACT_NOT_FINALIZED")
                findings.append("CORRECTIVE_JOURNAL_OWNER_AND_GRANTS_NOT_VERIFIED")

            if session.major_version not in (16, 17):
                findings.append("UNSUPPORTED_POSTGRES_MAJOR_VERSION")
            if session.session_user != session.current_user:
                findings.append("ROLE_SWITCHING_VISIBLE_IN_SESSION")

    # This module intentionally has no trust root, attestation verifier,
    # approval authority, external audit channel or hold service. Therefore
    # target identity is NEVER marked verified by these observations.
    findings.append("TARGET_IDENTITY_NOT_CRYPTOGRAPHICALLY_VERIFIED")
    findings.append("EXTERNAL_AUDIT_APPROVAL_AND_HOLD_NOT_CONNECTED")

    hard_stops = {
        "ACTOR_CONTEXT_TABLE_MISSING",
        "DUPLICATE_ACTIVE_KEYS",
        "EXPECTED_INDEX_NAME_HAS_UNSAFE_STATE",
        "EXPECTED_INDEX_MISSING",
        "CORRECTIVE_JOURNAL_MISSING",
        "CORRECTIVE_JOURNAL_OBJECT_DRIFT",
        "UNSUPPORTED_POSTGRES_MAJOR_VERSION",
        "ROLE_SWITCHING_VISIBLE_IN_SESSION",
        "CORRECTIVE_JOURNAL_SCHEMA_CONTRACT_NOT_FINALIZED",
        "CORRECTIVE_JOURNAL_OWNER_AND_GRANTS_NOT_VERIFIED",
        "TARGET_IDENTITY_NOT_CRYPTOGRAPHICALLY_VERIFIED",
        "EXTERNAL_AUDIT_APPROVAL_AND_HOLD_NOT_CONNECTED",
    }
    # This preflight has no target-attestation verifier or external audit/hold
    # integration. It must therefore never emit a state that a caller could
    # interpret as permission to execute a mutating corrective operation.
    status = "STOP" if hard_stops.intersection(findings) else "READ_ONLY_PREFLIGHT_ONLY"
    return PreflightReport(
        status=status,
        session=session,
        target_identity_verified=False,
        target_identity_note=(
            "Database/session observations are not a trusted cluster identity. "
            "No mutating execution is supported by this module."
        ),
        actor_context_table_present=actor_relation is not None,
        active_key_count=active_count,
        expected_index=index,
        journal=journal,
        findings=tuple(findings),
        execution_permitted=False,
    )
