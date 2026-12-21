#!/usr/bin/env python3
"""W-2.1.1b local TAC provisioning and delivery tool.

Only dev/test are accepted. TAC values are generated in-process, sent to the
accepted W-2.1.1a adapter as bind parameters, and never written to argv/env/logs.
The advisory lock is cooperative: direct adapter/raw-SQL paths remain outside
its guarantee and are detected by the post-guard (see W2_1_1B spec F-06).
"""
from __future__ import annotations

import argparse
import datetime as dt
import fcntl
import getpass
import json
import os
import re
from pathlib import Path
import secrets
import stat
import sys
import time
import uuid

import psycopg

from tac_rotation import RotationError, rotate as rotate_tac_key, revoke as revoke_tac_key

from provision_tac_key import (
    DEFAULT_TTL_SECONDS, MAX_SECRET_BYTES, MAX_TTL_SECONDS, MIN_SECRET_BYTES,
    MIN_TTL_SECONDS, ProvisionError, provision, validate_key_id,
)

LOCK_CLASSID = 208021729
LOCK_SQL = "SELECT pg_advisory_xact_lock(%s, %s)"
ACTIVE_COUNT_SQL = (
    "SELECT count(*) FROM app.actor_context_keys "
    "WHERE enabled AND retired_at IS NULL"
)
DB_ID_SQL = "SELECT oid FROM pg_database WHERE datname = current_database()"
DB_META_SQL = "SELECT current_user, version()"
DEFAULT_LOCK_TIMEOUT = 30
MAX_KEYRING_BYTES = 65536


class ToolError(Exception):
    def __init__(self, stage: str, reason: str, code: int = 1):
        super().__init__(reason)
        self.stage, self.code = stage, code


def safe_operator() -> str:
    try:
        value = getpass.getuser()
        return value if value and all(c.isalnum() or c in "._-@" for c in value) else "unknown"
    except Exception:
        return "unknown"


def emit(result: str, **fields: object) -> None:
    parts = ["[provision-tac-tool]", f"result={result}"]
    for key, value in fields.items():
        if value is None:
            continue
        text = str(value).replace("\n", "_").replace("\r", "_").replace(" ", "_")
        parts.append(f"{key}={text}")
    print(" ".join(parts), flush=True)


def parse_args(argv=None):
    ap = argparse.ArgumentParser(
        description="W-2.1.1b local dev/test TAC provisioning tool",
        allow_abbrev=False,
    )
    modes = ap.add_mutually_exclusive_group()
    modes.add_argument("--dry-run", action="store_true")
    modes.add_argument("--validate", action="store_true")
    modes.add_argument("--rotate", action="store_true")
    modes.add_argument("--revoke", action="store_true")
    ap.add_argument("--env", required=True, choices=("dev", "test", "staging", "production"))
    ap.add_argument("--key-id")
    ap.add_argument("--max-ttl", type=int, default=DEFAULT_TTL_SECONDS)
    ap.add_argument("--dsn", default=os.environ.get("TX_PROVISION_DSN"))
    ap.add_argument("--keyring-path")
    ap.add_argument("--operator", default=safe_operator())
    ap.add_argument("--lock-timeout", type=int, default=DEFAULT_LOCK_TIMEOUT)
    ap.add_argument("--issuance-quiesced", action="store_true", help="operator confirms every issuer replica is stopped")
    ap.add_argument("--drain-complete", action="store_true", help="operator confirms the full TAC TTL drain completed")
    ap.add_argument("--drain-seconds", type=int, default=0, help="confirmed elapsed drain window; must cover active key TTL + 30s")
    return ap.parse_args(argv)


def validate_args(args) -> str | None:
    if args.env not in ("dev", "test"):
        raise ToolError("tool-env-guard", "staging/production are not authorized in W-2.1.1b")
    if not args.dsn:
        raise ToolError("tool-args-validate", "provide --dsn or TX_PROVISION_DSN", 2)
    if args.rotate or args.revoke:
        if not args.keyring_path:
            raise ToolError("tool-args-validate", "--rotate/--revoke require --keyring-path", 2)
        if not args.issuance_quiesced:
            raise ToolError("tool-args-validate", "--issuance-quiesced is required", 2)
        if args.revoke and not args.key_id:
            raise ToolError("tool-args-validate", "--revoke requires --key-id", 2)
        if args.rotate and not args.drain_complete:
            raise ToolError("tool-args-validate", "--drain-complete is required for rotation", 2)
        if args.drain_seconds < 0:
            raise ToolError("tool-args-validate", "--drain-seconds cannot be negative", 2)
    if not (MIN_TTL_SECONDS <= args.max_ttl <= MAX_TTL_SECONDS):
        raise ToolError("tool-args-validate", f"--max-ttl must be {MIN_TTL_SECONDS}..{MAX_TTL_SECONDS}", 2)
    if not (1 <= args.lock_timeout <= 300):
        raise ToolError("tool-args-validate", "--lock-timeout must be 1..300", 2)
    if not args.operator or len(args.operator) > 80 or not all(
        ch.isalnum() or ch in "._-@" for ch in args.operator
    ):
        raise ToolError("tool-args-validate", "--operator contains unsupported characters", 2)
    env_component = None
    if args.key_id:
        try:
            env_component = validate_key_id(args.key_id)
        except ProvisionError as exc:
            # PB-16 contract: malformed key IDs are rejected as a policy
            # failure (exit 1), before any DB access or secret generation.
            raise ToolError("tool-args-validate", str(exc), 1) from None
        if env_component != args.env:
            raise ToolError("tool-env-guard", "--env does not match key_id environment")
    if args.validate and not args.keyring_path:
        raise ToolError("tool-args-validate", "--validate requires --keyring-path", 2)
    if args.env == "test" and not args.keyring_path and not args.validate and not args.dry_run:
        # Test mode is memory-only by default; no file is delivered.
        return env_component
    if args.env == "dev" and not args.keyring_path:
        root = Path(__file__).resolve().parents[2]
        args.keyring_path = str(root / ".secrets" / "local" / "tac-dev.keyring.json")
    return env_component


def check_private_dir(path: Path) -> None:
    parent = path.parent
    try:
        st = parent.lstat()
    except OSError as exc:
        raise ToolError("tool-preflight", f"delivery directory unavailable ({type(exc).__name__})") from None
    if stat.S_ISLNK(st.st_mode) or not stat.S_ISDIR(st.st_mode):
        raise ToolError("tool-preflight", "delivery parent must be a real directory")
    if os.path.realpath(parent) != os.path.abspath(parent):
        raise ToolError("tool-preflight", "delivery path must not traverse symlinked directories")
    if st.st_uid != os.getuid() or stat.S_IMODE(st.st_mode) & 0o077:
        raise ToolError("tool-preflight", "delivery directory must be owned by current uid and private (0700)")


def ensure_private_dir(path: Path) -> None:
    try:
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    except OSError as exc:
        raise ToolError("tool-preflight", f"delivery directory unavailable ({type(exc).__name__})") from None
    check_private_dir(path)


def acquire_delivery_lock(path: Path) -> int:
    # Persistent lock inode prevents concurrent recovery/publication races.
    lock_path = Path(str(path) + ".tool.lock")
    try:
        fd = os.open(lock_path, os.O_RDWR | os.O_CREAT, 0o600)
        st = os.fstat(fd)
        if not stat.S_ISREG(st.st_mode) or st.st_uid != os.getuid() or stat.S_IMODE(st.st_mode) != 0o600:
            os.close(fd)
            raise ToolError("delivery-lock", "delivery lock ownership/mode mismatch")
        fcntl.flock(fd, fcntl.LOCK_EX)
        return fd
    except ToolError:
        raise
    except OSError as exc:
        raise ToolError("delivery-lock", f"cannot acquire delivery lock ({type(exc).__name__})") from None


def fsync_dir(directory: Path) -> None:
    fd = os.open(directory, os.O_RDONLY | getattr(os, "O_DIRECTORY", 0))
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def read_keyring(path: Path) -> list[dict]:
    st = path.lstat()
    if not stat.S_ISREG(st.st_mode) or stat.S_ISLNK(st.st_mode):
        raise ValueError("keyring is not a regular file")
    if stat.S_IMODE(st.st_mode) != 0o600 or st.st_uid != os.getuid():
        raise ValueError("keyring mode/owner mismatch")
    if st.st_size > MAX_KEYRING_BYTES:
        raise ValueError("keyring exceeds size limit")
    raw = path.read_bytes()
    data = json.loads(raw.decode("utf-8"))
    if not isinstance(data, list) or not data:
        raise ValueError("keyring must be a non-empty JSON array")
    for item in data:
        if not isinstance(item, dict) or set(item) != {"key_id", "secret", "max_ttl_seconds"}:
            raise ValueError("keyring record shape mismatch")
        try:
            validate_key_id(item["key_id"])
        except (ProvisionError, TypeError):
            raise ValueError("keyring key_id invalid") from None
        secret_hex = item["secret"]
        if not isinstance(secret_hex, str) or not re.fullmatch(r"[0-9a-fA-F]+", secret_hex) or len(secret_hex) % 2:
            raise ValueError("keyring secret encoding invalid")
        secret_length = len(secret_hex) // 2
        if not (MIN_SECRET_BYTES <= secret_length <= MAX_SECRET_BYTES):
            raise ValueError("keyring secret length invalid")
        if not isinstance(item["max_ttl_seconds"], int) or not (
            MIN_TTL_SECONDS <= item["max_ttl_seconds"] <= MAX_TTL_SECONDS
        ):
            raise ValueError("keyring TTL invalid")
    return data


def recover_delivery(path: Path, expected_env: str | None = None) -> str:
    """Recover only this tool's deterministic .tool.bak and matching tmp files."""
    backup = Path(str(path) + ".tool.bak")
    def check_env(records):
        if expected_env and any(validate_key_id(item["key_id"]) != expected_env for item in records):
            raise ValueError("keyring environment mismatch")
    if backup.exists():
        try:
            check_env(read_keyring(path))
            check_env(read_keyring(backup))
            backup.unlink()
            fsync_dir(path.parent)
            action = "removed-stale-backup"
        except FileNotFoundError:
            try:
                check_env(read_keyring(backup))
                os.replace(backup, path)
                fsync_dir(path.parent)
                action = "restored-backup"
            except Exception:
                raise ToolError("delivery-recovery", "final and backup are not recoverable (FC-13)") from None
        except Exception:
            try:
                check_env(read_keyring(backup))
                os.replace(backup, path)
                fsync_dir(path.parent)
                action = "restored-backup"
            except Exception:
                raise ToolError("delivery-recovery", "final and backup are not recoverable (FC-13)") from None
    else:
        if path.exists() or path.is_symlink():
            try:
                check_env(read_keyring(path))
            except Exception:
                raise ToolError("delivery-recovery", "existing keyring is invalid or belongs to another environment (FC-13)") from None
        action = "none"
    # Only remove regular files matching this final's private temporary naming convention.
    for candidate in path.parent.glob(path.name + ".*.tmp"):
        try:
            st = candidate.lstat()
            if stat.S_ISREG(st.st_mode) and st.st_uid == os.getuid():
                candidate.unlink()
            else:
                raise ToolError("delivery-recovery", "unowned temporary artifact found (FC-13)")
        except FileNotFoundError:
            pass
    fsync_dir(path.parent)
    return action


def probe_delivery(path: Path) -> None:
    ensure_private_dir(path)
    token = ".probe-" + uuid.uuid4().hex
    source, target = path.parent / (token + ".tmp"), path.parent / (token + ".renamed")
    fd = None
    try:
        fd = os.open(source, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        probe_stat = os.fstat(fd)
        if stat.S_IMODE(probe_stat.st_mode) != 0o600 or probe_stat.st_uid != os.getuid():
            raise ToolError("tool-preflight", "delivery probe mode/owner mismatch")
        os.write(fd, secrets.token_bytes(16))
        os.fsync(fd)
        os.close(fd)
        fd = None
        os.replace(source, target)
        fsync_dir(path.parent)
    except OSError as exc:
        raise ToolError("tool-preflight", f"delivery probe failed ({type(exc).__name__})") from None
    finally:
        if fd is not None:
            os.close(fd)
        for candidate in (source, target):
            try:
                candidate.unlink()
            except FileNotFoundError:
                pass


def database_metadata(dsn: str) -> tuple[str, str, int, int]:
    try:
        with psycopg.connect(dsn) as conn:
            with conn.cursor() as cur:
                user, version = cur.execute(DB_META_SQL).fetchone()
                db_oid = cur.execute(DB_ID_SQL).fetchone()[0]
                count = cur.execute(ACTIVE_COUNT_SQL).fetchone()[0]
        return str(user), str(version), int(db_oid), int(count)
    except psycopg.Error as exc:
        raise ToolError("tool-preflight", f"database unavailable ({type(exc).__name__}, sqlstate={exc.sqlstate})") from None


def choose_key_id(dsn: str, env: str) -> str:
    month = dt.datetime.now(dt.timezone.utc).strftime("%Y%m")
    prefix = f"tac-{month}-{env}-"
    try:
        with psycopg.connect(dsn) as conn:
            with conn.cursor() as cur:
                rows = cur.execute(
                    "SELECT key_id FROM app.actor_context_keys WHERE key_id LIKE %s",
                    (prefix + "%",),
                ).fetchall()
        used = {int(row[0][len(prefix):]) for row in rows
                if row[0].startswith(prefix) and row[0][len(prefix):].isdigit()}
        number = 1
        while number in used:
            number += 1
        if number > 9999:
            raise ToolError("tool-args-validate", "monthly key_id sequence exhausted")
        return f"{prefix}{number}"
    except psycopg.Error as exc:
        raise ToolError("tool-preflight", f"database metadata query failed ({type(exc).__name__})") from None


def lock_and_provision(dsn: str, key_id: str, secret: bytearray,
                       ttl: int, timeout: int) -> tuple[dict, int, int]:
    try:
        lock_conn = psycopg.connect(dsn, autocommit=True)
    except psycopg.Error as exc:
        raise ToolError("db-lock-acquire", f"database unavailable ({type(exc).__name__})") from None
    db_oid = None
    try:
        with lock_conn.transaction():
            with lock_conn.cursor() as cur:
                cur.execute("SELECT set_config('lock_timeout', %s, true)", (f"{timeout}s",))
                db_oid = int(cur.execute(DB_ID_SQL).fetchone()[0])
                lock_started = time.monotonic()
                cur.execute(LOCK_SQL, (LOCK_CLASSID, db_oid))
                waited_ms = int((time.monotonic() - lock_started) * 1000)
            with lock_conn.cursor() as cur:
                count = int(cur.execute(ACTIVE_COUNT_SQL).fetchone()[0])
            if count >= 1:
                raise ToolError("db-enabled-precheck", "active TAC key already exists (FC-07)")
            result = provision(dsn, key_id, secret, ttl)
            with lock_conn.cursor() as cur:
                post_count = int(cur.execute(ACTIVE_COUNT_SQL).fetchone()[0])
            if post_count > 1:
                emit("INCIDENT", stage="db-post-guard", key_id=key_id,
                     enabled_keys=post_count, classid=LOCK_CLASSID, objid=db_oid)
                raise ToolError("db-post-guard",
                                "multiple active keys detected; documented F-06 residual, stop wave (FC-07)")
            if post_count != 1:
                raise ToolError("db-post-guard", "post-guard expected exactly one active key")
        return result, waited_ms, int(db_oid)
    except ToolError:
        raise
    except psycopg.errors.LockNotAvailable:
        raise ToolError("db-lock-acquire", "provisioning lock timeout (FC-12)") from None
    except psycopg.Error as exc:
        raise ToolError("db-lock-acquire", f"database operation failed ({type(exc).__name__}, sqlstate={exc.sqlstate})") from None
    finally:
        lock_conn.close()


def deliver(path: Path, key_id: str, secret: bytearray, ttl: int) -> tuple[str, bool]:
    ensure_private_dir(path)
    backup = Path(str(path) + ".tool.bak")
    marker = uuid.uuid4().hex
    tmp = path.parent / f"{path.name}.{marker}.tmp"
    record = [{"key_id": key_id, "secret": bytes(secret).hex(), "max_ttl_seconds": ttl}]
    payload = (json.dumps(record, separators=(",", ":"), ensure_ascii=True) + "\n").encode()
    fd = None
    published = False
    had_previous = path.exists() or path.is_symlink()
    try:
        if had_previous:
            previous_records = read_keyring(path)
            if any(validate_key_id(item["key_id"]) != validate_key_id(key_id)
                   for item in previous_records):
                raise ToolError("delivery-verify-pre", "existing keyring environment mismatch (D-02)")
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        view = memoryview(payload)
        while view:
            written = os.write(fd, view)
            view = view[written:]
        os.fsync(fd)
        os.close(fd)
        fd = None
        read_keyring(tmp)
        if had_previous:
            if backup.exists():
                raise ToolError("delivery-bak", "backup already exists after recovery (FC-13)")
            os.link(path, backup)
        try:
            os.replace(tmp, path)
            published = True
        except OSError:
            # Resolve the rename ambiguity by observing the source path, as F-07 requires.
            if not tmp.exists() and path.exists():
                published = True
            else:
                raise
        fsync_dir(path.parent)
        read_keyring(path)
        st = path.stat()
        if stat.S_IMODE(st.st_mode) != 0o600 or st.st_uid != os.getuid():
            raise ToolError("delivery-verify-post", "published keyring mode/owner mismatch (FC-10)")
        if backup.exists():
            backup.unlink()
            fsync_dir(path.parent)
        return marker, had_previous
    except Exception as exc:
        if published:
            try:
                if backup.exists():
                    os.replace(backup, path)
                elif not had_previous:
                    path.unlink(missing_ok=True)
                # If a previous keyring existed and its backup has already
                # been removed, retain the verified new final; deleting it
                # would destroy the only usable copy.
            except Exception as restore_exc:
                emit("FAILED", stage="delivery-restore", reason=type(restore_exc).__name__)
                raise ToolError("delivery-restore", "restore failed; fail-closed FC-13") from None
        else:
            if backup.exists():
                backup.unlink()
            try:
                tmp.unlink()
            except FileNotFoundError:
                pass
        if isinstance(exc, ToolError):
            raise
        raise ToolError("delivery-tmp", f"delivery failed ({type(exc).__name__})") from None
    finally:
        if fd is not None:
            os.close(fd)


def validate_existing(path: Path, dsn: str, expected_env: str) -> None:
    try:
        check_private_dir(path)
        records = read_keyring(path)
        if any(validate_key_id(record["key_id"]) != expected_env for record in records):
            raise ToolError("tool-validate", "keyring contains a different environment (D-02)")
        with psycopg.connect(dsn) as conn:
            with conn.cursor() as cur:
                for record in records:
                    row = cur.execute(
                        "SELECT enabled, retired_at FROM app.actor_context_keys WHERE key_id = %s",
                        (record["key_id"],),
                    ).fetchone()
                    if row is None or not row[0] or row[1] is not None:
                        raise ToolError("tool-validate", "keyring key is not active in database")
        emit("SUCCESS", mode="validate", key_count=len(records), keyring_path=path)
    except ToolError:
        raise
    except (OSError, ValueError, json.JSONDecodeError, psycopg.Error) as exc:
        raise ToolError("tool-validate", f"keyring validation failed ({type(exc).__name__})") from None


def main(argv=None) -> int:
    secret = None
    delivery_lock_fd = None
    try:
        args = parse_args(argv)
        validate_args(args)
        operator = args.operator or safe_operator()
        if args.rotate or args.revoke:
            path = Path(args.keyring_path).expanduser()
            if not path.is_absolute():
                path = Path.cwd() / path
            ensure_private_dir(path)
            delivery_lock_fd = acquire_delivery_lock(path)
            if args.rotate:
                new_key_id = args.key_id or choose_key_id(args.dsn, args.env)
                outcome = rotate_tac_key(
                    args.dsn, path, args.env, new_key_id, args.max_ttl,
                    args.lock_timeout, args.issuance_quiesced,
                    args.drain_complete, args.drain_seconds)
                emit("SUCCESS", mode="rotate", old_key_id=outcome["old_key_id"],
                     new_key_id=outcome["new_key_id"], env=args.env,
                     postgres_major=outcome["postgres_major"],
                     issuance_quiesced="yes", drain_seconds=args.drain_seconds,
                     keyring_path=path)
            else:
                outcome = revoke_tac_key(
                    args.dsn, path, args.env, args.key_id,
                    args.lock_timeout, args.issuance_quiesced)
                emit("SUCCESS", mode="revoke", key_id=outcome["key_id"],
                     env=args.env, postgres_major=outcome["postgres_major"],
                     issuance_quiesced="yes", keyring_removed="yes",
                     keyring_path=path)
            return 0
        if args.validate:
            validate_existing(Path(args.keyring_path), args.dsn, args.env)
            return 0
        path = Path(args.keyring_path).expanduser() if args.keyring_path else None
        if path is not None:
            if not path.is_absolute():
                path = Path.cwd() / path
            ensure_private_dir(path)
            if not args.dry_run:
                delivery_lock_fd = acquire_delivery_lock(path)
            if args.dry_run:
                probe_delivery(path)
            else:
                recovery = recover_delivery(path, args.env)
                probe_delivery(path)
        else:
            recovery = "not-applicable"
        db_user, pg_version, _db_oid, enabled = database_metadata(args.dsn)
        if args.dry_run:
            emit("SUCCESS", mode="dry-run", env=args.env, enabled_keys=enabled,
                 session_user=db_user, pg_version=pg_version,
                 keyring_path=path, recovery="not-mutated")
            return 0
        if not args.key_id:
            args.key_id = choose_key_id(args.dsn, args.env)
        if validate_key_id(args.key_id) != args.env:
            raise ToolError("tool-env-guard", "--env does not match key_id")
        secret = bytearray(secrets.token_bytes(32))
        if not (MIN_SECRET_BYTES <= len(secret) <= MAX_SECRET_BYTES):
            raise ToolError("tool-secret-validate", "CSPRNG output length outside policy (FC-04)")
        result, waited_ms, lock_db_oid = lock_and_provision(
            args.dsn, args.key_id, secret, args.max_ttl, args.lock_timeout)
        if path is not None:
            try:
                _, had_backup = deliver(path, args.key_id, secret, args.max_ttl)
            except ToolError as exc:
                # The adapter transaction has already committed. Make the
                # orphaned DB row and its safe recovery path explicit without
                # exposing the TAC value or its fingerprint.
                emit("ORPHANED", key_id=args.key_id, env=args.env,
                     stage=exc.stage,
                     recovery="retire-key-in-W-2.1.1d-or-dispose-ephemeral-db",
                     reason=type(exc).__name__)
                raise
        else:
            had_backup = False
        emit("SUCCESS", mode="provision", key_id=args.key_id, enabled_keys=1,
             env=args.env, max_ttl_seconds=args.max_ttl, keyring_path=path,
             owner=os.getuid() if path else "memory-only", operator=operator,
             session_user=result["session_user"], pg_version=pg_version,
             lock_timeout=args.lock_timeout, lock_wait_ms=waited_ms,
             lock_classid=LOCK_CLASSID, lock_objid=lock_db_oid,
             delivery_bak="yes" if had_backup else "no",
             recovery=recovery)
        return 0
    except ToolError as exc:
        emit("FAILED", stage=exc.stage, reason=exc, exit_code=exc.code)
        return exc.code
    except RotationError as exc:
        emit("FAILED", stage="rotation-revoke", reason=type(exc).__name__)
        return 1
    except ProvisionError as exc:
        emit("FAILED", stage=exc.stage, reason=exc)
        return 1
    except psycopg.Error as exc:
        emit("FAILED", stage="database", reason=type(exc).__name__,
             sqlstate=exc.sqlstate)
        return 1
    except Exception as exc:
        emit("FAILED", stage="unexpected", reason=type(exc).__name__)
        return 1
    finally:
        if delivery_lock_fd is not None:
            try:
                fcntl.flock(delivery_lock_fd, fcntl.LOCK_UN)
            finally:
                os.close(delivery_lock_fd)
        if secret is not None:
            for index in range(len(secret)):
                secret[index] = 0
            del secret


if __name__ == "__main__":
    sys.exit(main())
