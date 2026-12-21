#!/usr/bin/env python3
"""W-2.1.1d controlled TAC rotation/revocation primitives.

Scope is deliberately limited to disposable dev/test targets.  The caller must
quiesce every issuer replica and confirm the drain window before rotation.
Secrets are never logged; a protected two-key stage file permits reconciliation
after an ambiguous DB commit or a process crash.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import re
import secrets
import stat
import uuid

import psycopg

LOCK_CLASSID = 208021729
INDEX_NAME = "uq_actor_context_keys_single_active"
KEY_RE = re.compile(r"^tac-(20\d{4})-(dev|test)-(\d{1,4})$")
MAX_BYTES = 65536


class RotationError(RuntimeError):
    pass


def _validate_key_id(value: str, env: str) -> str:
    match = KEY_RE.fullmatch(value or "")
    if not match or int(match.group(1)[4:]) not in range(1, 13) or match.group(2) != env:
        raise RotationError("key identifier/environment mismatch")
    return value


def _private_parent(path: Path) -> None:
    st = path.parent.lstat()
    if stat.S_ISLNK(st.st_mode) or not stat.S_ISDIR(st.st_mode):
        raise RotationError("keyring parent must be a real directory")
    if st.st_uid != os.getuid() or stat.S_IMODE(st.st_mode) & 0o077:
        raise RotationError("keyring parent must be owned and private (0700)")
    if os.path.realpath(path.parent) != os.path.abspath(path.parent):
        raise RotationError("keyring path must not traverse symlinked directories")


def _read_records(path: Path, env: str, allow_two: bool = False) -> list[dict]:
    st = path.lstat()
    if not stat.S_ISREG(st.st_mode) or stat.S_ISLNK(st.st_mode) or st.st_nlink != 1:
        raise RotationError("keyring must be a regular single-link file")
    if st.st_uid != os.getuid() or stat.S_IMODE(st.st_mode) != 0o600 or st.st_size > MAX_BYTES:
        raise RotationError("keyring owner/mode/size mismatch")
    raw = path.read_bytes()
    try:
        records = json.loads(raw.decode("utf-8"))
    except Exception:
        raise RotationError("keyring JSON is malformed") from None
    if not isinstance(records, list) or len(records) not in ((1, 2) if allow_two else (1,)):
        raise RotationError("keyring record count is invalid")
    seen = set()
    for item in records:
        if not isinstance(item, dict) or set(item) != {"key_id", "secret", "max_ttl_seconds"}:
            raise RotationError("keyring record shape is invalid")
        _validate_key_id(item["key_id"], env)
        if item["key_id"] in seen:
            raise RotationError("duplicate key identifier")
        seen.add(item["key_id"])
        secret = item["secret"]
        if not isinstance(secret, str) or not re.fullmatch(r"(?:[0-9a-fA-F]{2}){32,512}", secret):
            raise RotationError("key material encoding/length is invalid")
        ttl = item["max_ttl_seconds"]
        if not isinstance(ttl, int) or isinstance(ttl, bool) or not 5 <= ttl <= 300:
            raise RotationError("key TTL is invalid")
    return records


def _atomic_write(path: Path, records: list[dict]) -> None:
    payload = (json.dumps(records, separators=(",", ":"), ensure_ascii=True) + "\n").encode()
    if len(payload) > MAX_BYTES:
        raise RotationError("keyring payload exceeds size limit")
    tmp = path.parent / (path.name + "." + uuid.uuid4().hex + ".tmp")
    fd = None
    try:
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0), 0o600)
        view = memoryview(payload)
        while view:
            written = os.write(fd, view)
            view = view[written:]
        os.fsync(fd)
        os.close(fd)
        fd = None
        os.replace(tmp, path)
        dfd = os.open(path.parent, os.O_RDONLY | getattr(os, "O_DIRECTORY", 0))
        try:
            os.fsync(dfd)
        finally:
            os.close(dfd)
        st = path.lstat()
        if not stat.S_ISREG(st.st_mode) or st.st_uid != os.getuid() or stat.S_IMODE(st.st_mode) != 0o600:
            raise RotationError("published keyring verification failed")
    finally:
        if fd is not None:
            os.close(fd)
        try:
            tmp.unlink()
        except FileNotFoundError:
            pass


def _active_rows(conn):
    return conn.execute(
        "SELECT key_id, max_ttl_seconds FROM app.actor_context_keys "
        "WHERE enabled IS TRUE AND retired_at IS NULL ORDER BY key_id"
    ).fetchall()


def _verify_index(conn) -> None:
    row = conn.execute(
        "SELECT i.indisunique, i.indisvalid, i.indisready, i.indislive, "
        "pg_catalog.pg_get_expr(i.indpred, i.indrelid), "
        "pg_catalog.pg_get_indexdef(i.indexrelid, 1, true), am.amname "
        "FROM pg_catalog.pg_index i "
        "JOIN pg_catalog.pg_class x ON x.oid=i.indexrelid "
        "JOIN pg_catalog.pg_class t ON t.oid=i.indrelid "
        "JOIN pg_catalog.pg_namespace n ON n.oid=t.relnamespace "
        "JOIN pg_catalog.pg_am am ON am.oid=x.relam "
        "WHERE n.nspname='app' AND t.relname='actor_context_keys' AND x.relname=%s",
        (INDEX_NAME,),
    ).fetchone()
    if row is None:
        raise RotationError("OFQ-1 index is missing; rotation is fail-closed")
    pred = "".join((row[4] or "").lower().split()).replace("(", "").replace(")", "").replace('"', "")
    key = "".join((row[5] or "").lower().split()).replace('"', "")
    if not (row[0] and row[1] and row[2] and row[3] and row[6] == "btree"
            and pred == "enabledandretired_atisnull" and key == "enabled"):
        raise RotationError("OFQ-1 index has invalid or unexpected catalog state")


def _db_preflight(conn, env: str):
    facts = conn.execute(
        "SELECT current_database(), session_user, current_user, "
        "current_setting('server_version_num')::int"
    ).fetchone()
    if facts[1] != facts[2] or facts[3] // 10000 not in (16, 17):
        raise RotationError("database principal/major-version policy mismatch")
    _verify_index(conn)
    return facts


def _write_stage(path: Path, old_record: dict, new_record: dict) -> Path:
    stage = Path(str(path) + ".rotate-stage")
    if stage.exists() or stage.is_symlink():
        raise RotationError("an unresolved rotation stage already exists")
    _atomic_write(stage, [old_record, new_record])
    return stage


def recover_rotation(dsn: str, path: Path, env: str) -> str:
    """Reconcile a stage after a crash; never infer an ambiguous DB outcome."""
    stage = Path(str(path) + ".rotate-stage")
    if not stage.exists():
        return "no-stage"
    _private_parent(path)
    records = _read_records(stage, env, allow_two=True)
    if len(records) != 2:
        raise RotationError("rotation stage must contain old and new keys")
    old, new = records
    final_records = _read_records(path, env)
    if final_records[0]["key_id"] not in (old["key_id"], new["key_id"]):
        raise RotationError("published keyring does not match the protected rotation stage")
    with psycopg.connect(dsn) as conn:
        facts = _db_preflight(conn, env)
        active = _active_rows(conn)
        old_state = conn.execute(
            "SELECT enabled, retired_at, secret, max_ttl_seconds FROM app.actor_context_keys WHERE key_id=%s",
            (old["key_id"],),
        ).fetchone()
        new_state = conn.execute(
            "SELECT enabled, retired_at, secret, max_ttl_seconds FROM app.actor_context_keys WHERE key_id=%s",
            (new["key_id"],),
        ).fetchone()
    old_matches = bool(old_state and bytes(old_state[2]) == bytes.fromhex(old["secret"]) and int(old_state[3]) == old["max_ttl_seconds"])
    new_matches = bool(new_state and bytes(new_state[2]) == bytes.fromhex(new["secret"]) and int(new_state[3]) == new["max_ttl_seconds"])
    if len(active) == 1 and active[0][0] == new["key_id"] and old_state and not old_state[0] and old_state[1] is not None and new_state and new_state[0] and new_state[1] is None and old_matches and new_matches:
        if final_records[0]["key_id"] != new["key_id"]:
            _atomic_write(path, [new])
        stage.unlink()
        return "published-committed-new-key"
    if len(active) == 1 and active[0][0] == old["key_id"] and old_state and old_state[0] and old_state[1] is None and new_state is None and old_matches and final_records[0]["key_id"] == old["key_id"]:
        stage.unlink()
        return "discarded-uncommitted-stage"
    raise RotationError("rotation stage and database state disagree; preserve stage and stop")


def rotate(dsn: str, path: Path, env: str, new_key_id: str, max_ttl: int,
           lock_timeout: int, issuance_quiesced: bool, drain_complete: bool,
           drain_seconds: int) -> dict:
    if env not in ("dev", "test"):
        raise RotationError("staging/production rotation is not authorized")
    if not issuance_quiesced or not drain_complete:
        raise RotationError("all issuer replicas must be quiesced and drain confirmed")
    _validate_key_id(new_key_id, env)
    if not 5 <= max_ttl <= 300 or not 1 <= lock_timeout <= 300:
        raise RotationError("TTL/lock timeout outside policy")
    _private_parent(path)
    records = _read_records(path, env)
    old = records[0]
    if new_key_id == old["key_id"]:
        raise RotationError("new key_id must differ from active key")
    if drain_seconds < max(120, old["max_ttl_seconds"]) + 30:
        raise RotationError("drain window must cover maximum accepted TTL plus 30 seconds")
    new_secret = bytearray(secrets.token_bytes(32))
    new_record = {"key_id": new_key_id, "secret": bytes(new_secret).hex(), "max_ttl_seconds": max_ttl}
    stage = None
    try:
        with psycopg.connect(dsn, autocommit=True) as conn:
            facts = _db_preflight(conn, env)
            active = _active_rows(conn)
            if len(active) != 1 or active[0][0] != old["key_id"]:
                raise RotationError("database active key does not match the delivered keyring")
            db_old = conn.execute(
                "SELECT secret, max_ttl_seconds FROM app.actor_context_keys WHERE key_id=%s",
                (old["key_id"],),
            ).fetchone()
            if db_old is None or bytes(db_old[0]) != bytes.fromhex(old["secret"]) or int(db_old[1]) != old["max_ttl_seconds"]:
                raise RotationError("database/keyring secret or TTL mismatch")
            if conn.execute(
                "SELECT 1 FROM app.actor_context_keys WHERE key_id=%s", (new_key_id,)
            ).fetchone():
                raise RotationError("new key_id already exists")
            stage = _write_stage(path, old, new_record)
            db_oid = int(conn.execute(
                "SELECT oid FROM pg_catalog.pg_database WHERE datname=current_database()"
            ).fetchone()[0])
            try:
                with conn.transaction():
                    conn.execute("SELECT set_config('lock_timeout', %s, true)", (f"{lock_timeout}s",))
                    conn.execute("SELECT pg_catalog.pg_advisory_xact_lock(%s, %s)", (LOCK_CLASSID, db_oid))
                    conn.execute("LOCK TABLE app.actor_context_keys IN SHARE ROW EXCLUSIVE MODE")
                    _verify_index(conn)
                    active = _active_rows(conn)
                    if len(active) != 1 or active[0][0] != old["key_id"]:
                        raise RotationError("active key changed during rotation preflight")
                    changed = conn.execute(
                        "UPDATE app.actor_context_keys SET enabled=false, retired_at=now() "
                        "WHERE key_id=%s AND enabled IS TRUE AND retired_at IS NULL",
                        (old["key_id"],),
                    ).rowcount
                    if changed != 1:
                        raise RotationError("old key retirement did not affect exactly one row")
                    conn.execute(
                        "INSERT INTO app.actor_context_keys "
                        "(key_id, secret, max_ttl_seconds, enabled) VALUES (%s, %s, %s, true)",
                        (new_key_id, bytes(new_secret), max_ttl),
                    )
                    active = _active_rows(conn)
                    if len(active) != 1 or active[0][0] != new_key_id:
                        raise RotationError("post-switch active-key invariant failed")
            except psycopg.Error:
                # A failed COMMIT can be ambiguous. Reconciliation decides; no blind retry.
                try:
                    state = recover_rotation(dsn, path, env)
                    if state != "published-committed-new-key":
                        raise RotationError("rotation transaction rolled back; old key remains active")
                except RotationError:
                    raise
            if stage.exists():
                state = recover_rotation(dsn, path, env)
                if state != "published-committed-new-key":
                    raise RotationError("database did not commit the new active key")
            return {"old_key_id": old["key_id"], "new_key_id": new_key_id,
                    "database": facts[0], "session_user": facts[1],
                    "postgres_major": facts[3] // 10000}
    finally:
        for i in range(len(new_secret)):
            new_secret[i] = 0


def revoke(dsn: str, path: Path, env: str, key_id: str, lock_timeout: int,
           issuance_quiesced: bool) -> dict:
    if env not in ("dev", "test"):
        raise RotationError("staging/production revoke is not authorized")
    if not issuance_quiesced:
        raise RotationError("all issuer replicas must be quiesced before revoke")
    _validate_key_id(key_id, env)
    _private_parent(path)
    records = _read_records(path, env)
    if len(records) != 1 or records[0]["key_id"] != key_id:
        raise RotationError("keyring must contain exactly the key being revoked")
    with psycopg.connect(dsn, autocommit=True) as conn:
        facts = _db_preflight(conn, env)
        active = _active_rows(conn)
        db_key = conn.execute("SELECT secret FROM app.actor_context_keys WHERE key_id=%s", (key_id,)).fetchone()
        if len(active) != 1 or active[0][0] != key_id or db_key is None or bytes(db_key[0]) != bytes.fromhex(records[0]["secret"]):
            raise RotationError("database active key does not match revoke target")
        db_oid = int(conn.execute(
            "SELECT oid FROM pg_catalog.pg_database WHERE datname=current_database()"
        ).fetchone()[0])
        with conn.transaction():
            conn.execute("SELECT set_config('lock_timeout', %s, true)", (f"{lock_timeout}s",))
            conn.execute("SELECT pg_catalog.pg_advisory_xact_lock(%s, %s)", (LOCK_CLASSID, db_oid))
            conn.execute("LOCK TABLE app.actor_context_keys IN SHARE ROW EXCLUSIVE MODE")
            _verify_index(conn)
            changed = conn.execute(
                "UPDATE app.actor_context_keys SET enabled=false, retired_at=now() "
                "WHERE key_id=%s AND enabled IS TRUE AND retired_at IS NULL",
                (key_id,),
            ).rowcount
            if changed != 1 or _active_rows(conn):
                raise RotationError("revoke postcondition failed")
    # Removing the keyring makes every new backend startup fail closed.
    path.unlink()
    dfd = os.open(path.parent, os.O_RDONLY | getattr(os, "O_DIRECTORY", 0))
    try:
        os.fsync(dfd)
    finally:
        os.close(dfd)
    return {"key_id": key_id, "database": facts[0], "session_user": facts[1],
            "postgres_major": facts[3] // 10000}
