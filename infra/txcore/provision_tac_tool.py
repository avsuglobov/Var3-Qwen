#!/usr/bin/env python3
"""W-2.1.1b provisioning tool — fail-closed configuration and preflight primitives.

The accepted W-2.1.1a adapter is deliberately left unchanged. This increment
validates CLI/D-02 inputs and the local delivery directory only; it does not
provision database keys or publish a keyring.
"""
from __future__ import annotations

import argparse
import os
import re
import secrets
import stat
import time
from pathlib import Path
from dataclasses import dataclass
from typing import Callable, Optional


class ToolError(Exception):
    """Expected fail-closed tool error without secret material."""


MIN_SECRET_BYTES = 32
GENERATED_SECRET_BYTES = 32
MAX_SECRET_BYTES = 512
MIN_TTL_SECONDS = 5
MAX_TTL_SECONDS = 300
DEFAULT_TTL_SECONDS = 120
KEY_ID_PATTERN = re.compile(r"^tac-(20\d{4})-(dev|test|staging|production)-(\d{1,4})$")
MAX_KEY_ID_LENGTH = 64


def generate_secret() -> bytearray:
    """Generate the contract's 32-byte TAC secret using the OS CSPRNG."""
    value = bytearray(secrets.token_bytes(GENERATED_SECRET_BYTES))
    if len(value) != GENERATED_SECRET_BYTES:
        wipe_secret(value)
        raise ToolError("CSPRNG returned an unexpected secret length")
    return value


def validate_secret(secret: bytearray) -> None:
    """Validate secret size without formatting or logging its contents."""
    if not isinstance(secret, bytearray):
        raise ToolError("secret buffer must be a bytearray")
    if len(secret) < MIN_SECRET_BYTES or len(secret) > MAX_SECRET_BYTES:
        raise ToolError(
            f"secret length must be {MIN_SECRET_BYTES}..{MAX_SECRET_BYTES} bytes"
        )


def wipe_secret(secret: bytearray) -> None:
    """Best-effort in-place zeroing; Python heap erasure is not guaranteed."""
    if isinstance(secret, bytearray):
        for index in range(len(secret)):
            secret[index] = 0


@dataclass(frozen=True)
class TimeoutConfig:
    runner_lock_timeout_seconds: int
    postgres_lock_timeout_seconds: int
    postgres_statement_timeout_seconds: int
    operation_deadline_seconds: int

    @classmethod
    def from_values(
        cls,
        runner_lock_timeout_seconds: int,
        postgres_lock_timeout_seconds: int,
        postgres_statement_timeout_seconds: int,
        operation_deadline_seconds: int,
    ) -> "TimeoutConfig":
        values = {
            "runner_lock_timeout_seconds": runner_lock_timeout_seconds,
            "postgres_lock_timeout_seconds": postgres_lock_timeout_seconds,
            "postgres_statement_timeout_seconds": postgres_statement_timeout_seconds,
            "operation_deadline_seconds": operation_deadline_seconds,
        }
        for name, value in values.items():
            # bool is an int subclass; reject it explicitly for API callers.
            if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
                raise ToolError(f"{name} must be a positive integer number of seconds")
        if runner_lock_timeout_seconds > operation_deadline_seconds:
            raise ToolError(
                "runner_lock_timeout_seconds cannot exceed operation_deadline_seconds"
            )
        if postgres_lock_timeout_seconds > operation_deadline_seconds:
            raise ToolError(
                "postgres_lock_timeout_seconds cannot exceed operation_deadline_seconds"
            )
        if postgres_statement_timeout_seconds > operation_deadline_seconds:
            raise ToolError(
                "postgres_statement_timeout_seconds cannot exceed operation_deadline_seconds"
            )
        return cls(**values)


def positive_seconds(value: str) -> int:
    """argparse type: positive integer seconds, with no arbitrary upper bound."""
    try:
        parsed = int(value, 10)
    except (TypeError, ValueError):
        raise argparse.ArgumentTypeError("must be an integer number of seconds")
    if parsed <= 0:
        raise argparse.ArgumentTypeError("must be greater than zero seconds")
    return parsed


def add_timeout_arguments(parser: argparse.ArgumentParser) -> None:
    """Add the four required OFQ-2 CLI arguments; intentionally no defaults."""
    parser.add_argument(
        "--runner-lock-timeout-seconds", required=True, type=positive_seconds,
        help="maximum advisory-lock wait, in seconds (required; no default)",
    )
    parser.add_argument(
        "--postgres-lock-timeout-seconds", required=True, type=positive_seconds,
        help="PostgreSQL lock_timeout, in seconds (required; no default)",
    )
    parser.add_argument(
        "--postgres-statement-timeout-seconds", required=True, type=positive_seconds,
        help="PostgreSQL statement_timeout, in seconds (required; no default)",
    )
    parser.add_argument(
        "--operation-deadline-seconds", required=True, type=positive_seconds,
        help="end-to-end operation deadline, in seconds (required; no default)",
    )


def timeout_config_from_args(args: argparse.Namespace) -> TimeoutConfig:
    return TimeoutConfig.from_values(
        runner_lock_timeout_seconds=args.runner_lock_timeout_seconds,
        postgres_lock_timeout_seconds=args.postgres_lock_timeout_seconds,
        postgres_statement_timeout_seconds=args.postgres_statement_timeout_seconds,
        operation_deadline_seconds=args.operation_deadline_seconds,
    )


class OperationDeadline:
    """Monotonic end-to-end deadline; wall-clock changes cannot extend it."""

    def __init__(self, seconds: int, clock: Callable[[], float] = time.monotonic):
        if isinstance(seconds, bool) or not isinstance(seconds, int) or seconds <= 0:
            raise ToolError("operation deadline must be a positive integer number of seconds")
        self._clock = clock
        self._expires_at = clock() + seconds

    def remaining_seconds(self) -> float:
        remaining = self._expires_at - self._clock()
        if remaining <= 0:
            raise ToolError("operation deadline exceeded")
        return remaining

    def check(self) -> None:
        self.remaining_seconds()


def postgres_timeout_value(seconds: int) -> str:
    """Return a PostgreSQL GUC duration string without accepting arbitrary text."""
    if isinstance(seconds, bool) or not isinstance(seconds, int) or seconds <= 0:
        raise ToolError("PostgreSQL timeout must be a positive integer number of seconds")
    return f"{seconds}s"


def apply_postgres_timeouts(connection, config: TimeoutConfig) -> None:
    """Apply transaction-local PostgreSQL timeouts using parameterized set_config."""
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT set_config('lock_timeout', %s, true)",
            (postgres_timeout_value(config.postgres_lock_timeout_seconds),),
        )
        cursor.execute(
            "SELECT set_config('statement_timeout', %s, true)",
            (postgres_timeout_value(config.postgres_statement_timeout_seconds),),
        )


def acquire_provisioning_lock(
    connection,
    class_id: int,
    database_oid: int,
    timeout_seconds: int,
    deadline: OperationDeadline,
    *,
    clock: Callable[[], float] = time.monotonic,
    sleeper: Callable[[float], None] = time.sleep,
    poll_interval_seconds: float = 0.05,
) -> float:
    """Acquire the transaction advisory lock with a separate monotonic deadline.

    Caller must already have opened a transaction. The function uses
    pg_try_advisory_xact_lock, so runner-lock waiting is not conflated with
    PostgreSQL lock_timeout. Returns measured wait milliseconds.
    """
    if isinstance(class_id, bool) or not isinstance(class_id, int) or not 0 <= class_id <= 2**31 - 1:
        raise ToolError("advisory lock class_id is out of range")
    if isinstance(database_oid, bool) or not isinstance(database_oid, int) or database_oid <= 0:
        raise ToolError("database OID must be a positive integer")
    if isinstance(timeout_seconds, bool) or not isinstance(timeout_seconds, int) or timeout_seconds <= 0:
        raise ToolError("runner lock timeout must be a positive integer number of seconds")
    started = clock()
    local_expires = started + timeout_seconds
    while True:
        deadline.check()
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT pg_try_advisory_xact_lock(%s, %s)",
                (class_id, database_oid),
            )
            acquired = bool(cursor.fetchone()[0])
        if acquired:
            return (clock() - started) * 1000.0
        now = clock()
        if now >= local_expires:
            raise ToolError("runner advisory-lock timeout exceeded")
        remaining = min(local_expires - now, deadline.remaining_seconds())
        sleeper(min(poll_interval_seconds, remaining))



def validate_key_id(key_id: str, expected_env: str) -> str:
    """Validate the adapter's canonical key_id format and D-02 env binding."""
    if not isinstance(key_id, str) or not key_id or len(key_id) > MAX_KEY_ID_LENGTH:
        raise ToolError(f"key_id length must be 1..{MAX_KEY_ID_LENGTH} characters")
    match = KEY_ID_PATTERN.fullmatch(key_id)
    if not match:
        raise ToolError("key_id must match tac-<yyyymm>-<env>-<N> with env in dev|test|staging|production")
    month = int(match.group(1)[4:])
    if not 1 <= month <= 12:
        raise ToolError("key_id month component must be in range 01..12")
    key_env = match.group(2)
    if key_env != expected_env:
        raise ToolError("key_id environment does not match --env (D-02)")
    if key_env not in ("dev", "test"):
        raise ToolError("staging/production provisioning is not authorized in W-2.1.1b")
    return key_env


def validate_tool_arguments(args: argparse.Namespace) -> None:
    """Validate non-secret CLI inputs before filesystem, database, or CSPRNG work."""
    if args.env not in ("dev", "test"):
        raise ToolError("only dev/test environments are authorized in W-2.1.1b")
    if args.dsn is None or not str(args.dsn).strip():
        raise ToolError("provisioning DSN is required via --dsn or TX_PROVISION_DSN")
    # D-12 permits only local/ephemeral PG16/17 targets. A caller-supplied
    # remote endpoint is outside scope and is rejected before filesystem/DB work.
    try:
        import psycopg.conninfo
        dsn_parts = psycopg.conninfo.conninfo_to_dict(str(args.dsn))
        hosts = [item.strip().strip("[]").lower()
                 for item in (dsn_parts.get("host") or "").split(",") if item.strip()]
        if any(host not in ("localhost", "127.0.0.1", "::1") for host in hosts):
            raise ToolError("W-2.1.1b accepts only local PostgreSQL endpoints")
    except ToolError:
        raise
    except Exception:
        raise ToolError("provisioning DSN cannot be safely parsed") from None
    if isinstance(args.max_ttl, bool) or not isinstance(args.max_ttl, int):
        raise ToolError("max_ttl_seconds must be an integer")
    if not MIN_TTL_SECONDS <= args.max_ttl <= MAX_TTL_SECONDS:
        raise ToolError(f"max_ttl_seconds must be {MIN_TTL_SECONDS}..{MAX_TTL_SECONDS}")
    if args.key_id is not None:
        validate_key_id(args.key_id, args.env)
    if args.keyring_path is None and args.env == "dev":
        args.keyring_path = str(default_keyring_path("dev"))
    if args.env == "test" and not args.keyring_path:
        raise ToolError("--keyring-path is required for test environment")
    if args.keyring_path is not None and not str(args.keyring_path).strip():
        raise ToolError("--keyring-path must not be empty")


def default_keyring_path(env: str) -> Optional[Path]:
    """Resolve only the documented dev default; test has no implicit file."""
    if env == "test":
        return None
    repo_root = Path(__file__).resolve().parents[2]
    return repo_root / ".secrets" / "local" / "tac-dev.keyring.json"


def _fsync_directory(directory: Path) -> None:
    flags = os.O_RDONLY
    if hasattr(os, "O_DIRECTORY"):
        flags |= os.O_DIRECTORY
    fd = os.open(str(directory), flags)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def prepare_delivery_directory(directory: Path, *, uid: Optional[int] = None) -> Path:
    """Create private delivery directories and validate the complete existing path.

    Existing ancestors are canonicalized (so platform aliases such as macOS
    /tmp -> /private/tmp remain usable), then checked individually. A
    group/world-writable ancestor is rejected unless it has the sticky bit
    (for example /tmp). The final delivery directory remains owned by the
    runtime identity with exact 0700 permissions. No ancestor is chmodded
    or chowned.
    """
    try:
        requested = Path(directory).expanduser().absolute()
        # Reject a symlink at the caller-selected delivery target itself
        # before resolve() canonicalizes it away. Parent aliases such as
        # macOS /tmp -> /private/tmp remain supported by canonicalization.
        if requested.is_symlink():
            raise ToolError("keyring directory target must not be a symlink")
        directory = requested.resolve(strict=False)
    except ToolError:
        raise
    except (OSError, RuntimeError):
        raise ToolError("keyring directory path cannot be safely resolved") from None

    expected_uid = os.getuid() if uid is None else uid
    missing = []
    cursor = directory
    while not cursor.exists():
        missing.append(cursor)
        parent = cursor.parent
        if parent == cursor:
            raise ToolError("cannot locate an existing parent for keyring directory")
        cursor = parent

    # Inspect every existing ancestor, not only the nearest existing parent.
    # Sticky world-writable locations (notably /tmp) are valid staging parents.
    for ancestor in (cursor, *cursor.parents):
        try:
            info = ancestor.lstat()
        except OSError:
            raise ToolError("keyring directory ancestor cannot be inspected") from None
        if not stat.S_ISDIR(info.st_mode):
            raise ToolError("keyring directory path contains a non-directory component")
        mode = stat.S_IMODE(info.st_mode)
        if mode & 0o022 and not (info.st_mode & stat.S_ISVTX):
            raise ToolError("keyring directory ancestor is group/world writable without sticky bit")

    for item in reversed(missing):
        try:
            item.mkdir(mode=0o700)
            os.chmod(item, 0o700)
        except FileExistsError:
            pass
        except OSError as exc:
            raise ToolError(f"keyring directory creation failed: {exc.__class__.__name__}") from None

    for item in reversed(missing):
        info = item.lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != expected_uid:
            raise ToolError("keyring directory must be owned by runtime identity")
        if stat.S_IMODE(info.st_mode) != 0o700:
            raise ToolError("keyring directory permissions must be exactly 0700")

    info = directory.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != expected_uid:
        raise ToolError("keyring directory must be owned by runtime identity")
    if stat.S_IMODE(info.st_mode) != 0o700:
        raise ToolError("keyring directory permissions must be exactly 0700")
    return directory


def probe_delivery_directory(directory: Path) -> None:
    """Verify exclusive create, fsync, atomic replace and cleanup using non-secret bytes."""
    directory = prepare_delivery_directory(directory)
    token = secrets.token_hex(16)
    temporary = directory / f".w2-probe-{token}.tmp"
    published = directory / f".w2-probe-{token}.published"
    fd = None
    try:
        fd = os.open(str(temporary), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb", closefd=True) as stream:
            fd = None
            stream.write(b"W2-1-1b-delivery-probe")
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, published)
        _fsync_directory(directory)
        info = published.lstat()
        if not stat.S_ISREG(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o600:
            raise ToolError("delivery probe file permissions/type are unsafe")
        if info.st_uid != os.getuid():
            raise ToolError("delivery probe file owner does not match runtime identity")
    except OSError as exc:
        raise ToolError(f"delivery directory probe failed: {exc.__class__.__name__}") from None
    finally:
        if fd is not None:
            os.close(fd)
        for candidate in (temporary, published):
            try:
                candidate.unlink()
            except FileNotFoundError:
                pass
        _fsync_directory(directory)



def _keyring_document(key_id: str, secret: bytearray, max_ttl_seconds: int) -> bytes:
    """Serialize exactly one deployment keyring record; never log this value."""
    import json
    validate_key_id(key_id, "dev" if "-dev-" in key_id else "test")
    validate_secret(secret)
    if isinstance(max_ttl_seconds, bool) or not isinstance(max_ttl_seconds, int):
        raise ToolError("max_ttl_seconds must be an integer")
    if not MIN_TTL_SECONDS <= max_ttl_seconds <= MAX_TTL_SECONDS:
        raise ToolError("max_ttl_seconds is outside the permitted range")
    record = {
        "key_id": key_id,
        "secret": bytes(secret).hex(),
        "max_ttl_seconds": max_ttl_seconds,
    }
    return (json.dumps([record], separators=(",", ":"), ensure_ascii=True) + "\n").encode("utf-8")


def _validate_keyring_file(path: Path, *, expected_uid: Optional[int] = None,
                           expected_key_id: Optional[str] = None,
                           expected_ttl: Optional[int] = None) -> dict:
    """Validate metadata and shape without emitting or returning secret bytes."""
    import json
    try:
        info = path.lstat()
        if not stat.S_ISREG(info.st_mode):
            raise ToolError("keyring must be a regular file")
        uid = os.getuid() if expected_uid is None else expected_uid
        if info.st_uid != uid or stat.S_IMODE(info.st_mode) != 0o600:
            raise ToolError("keyring owner or permissions are unsafe")
        raw = path.read_bytes()
        value = json.loads(raw.decode("utf-8"))
    except ToolError:
        raise
    except (OSError, UnicodeError, ValueError):
        raise ToolError("keyring is unreadable or invalid JSON") from None
    if not isinstance(value, list) or len(value) != 1 or not isinstance(value[0], dict):
        raise ToolError("keyring must contain exactly one record")
    record = value[0]
    if set(record) != {"key_id", "secret", "max_ttl_seconds"}:
        raise ToolError("keyring record fields do not match the contract")
    key_id = record["key_id"]
    secret_hex = record["secret"]
    ttl = record["max_ttl_seconds"]
    try:
        validate_key_id(key_id, "dev" if "-dev-" in key_id else "test")
    except (ToolError, TypeError):
        raise ToolError("keyring key_id is invalid") from None
    if not isinstance(secret_hex, str) or re.fullmatch(r"[0-9a-f]{64}", secret_hex) is None:
        raise ToolError("keyring secret must be 32 bytes of lowercase hex")
    if isinstance(ttl, bool) or not isinstance(ttl, int) or not MIN_TTL_SECONDS <= ttl <= MAX_TTL_SECONDS:
        raise ToolError("keyring max_ttl_seconds is invalid")
    if expected_key_id is not None and key_id != expected_key_id:
        raise ToolError("keyring key_id does not match the requested key")
    if expected_ttl is not None and ttl != expected_ttl:
        raise ToolError("keyring TTL does not match the requested TTL")
    return {"key_id": key_id, "max_ttl_seconds": ttl}


def recover_delivery(final_path: Path, *, expected_uid: Optional[int] = None) -> str:
    """Idempotently reconcile interrupted tmp/bak delivery artifacts (spec §5.3 R)."""
    final_path = Path(final_path)
    directory = final_path.parent
    backup = Path(str(final_path) + ".tool.bak")
    temporary_pattern = final_path.name + ".*.tmp"
    uid = os.getuid() if expected_uid is None else expected_uid
    try:
        backup_exists = backup.exists() or backup.is_symlink()
        if backup_exists:
            try:
                _validate_keyring_file(final_path, expected_uid=uid)
                final_valid = True
            except ToolError:
                final_valid = False
            if final_valid:
                backup.unlink()
                action = "cleanup"
            else:
                # Never replace the current path with an untrusted recovery
                # artifact. Validate the backup itself (including lstat type,
                # owner, mode and document shape) before the atomic restore.
                _validate_keyring_file(backup, expected_uid=uid)
                os.replace(backup, final_path)
                _fsync_directory(directory)
                _validate_keyring_file(final_path, expected_uid=uid)
                action = "restored"
        else:
            action = "none"
        for candidate in directory.glob(temporary_pattern):
            try:
                if candidate.is_symlink() or not stat.S_ISREG(candidate.lstat().st_mode):
                    raise ToolError("unsafe delivery temporary artifact")
                candidate.unlink()
            except FileNotFoundError:
                pass
        _fsync_directory(directory)
        return action
    except ToolError:
        raise
    except OSError as exc:
        raise ToolError(f"delivery recovery failed: {exc.__class__.__name__}") from None


def write_keyring_atomic(final_path: Path, key_id: str, secret: bytearray,
                         max_ttl_seconds: int, *, expected_uid: Optional[int] = None) -> bool:
    """Publish a verified keyring with hardlink backup and atomic rollback (spec §5.3)."""
    final_path = Path(final_path)
    directory = prepare_delivery_directory(final_path.parent, uid=expected_uid)
    final_path = directory / final_path.name
    uid = os.getuid() if expected_uid is None else expected_uid
    payload = _keyring_document(key_id, secret, max_ttl_seconds)
    marker = secrets.token_hex(16)
    temporary = directory / f"{final_path.name}.{marker}.tmp"
    backup = Path(str(final_path) + ".tool.bak")
    published = False
    backup_created = False
    post_verified = False
    fd = None
    try:
        if backup.exists() or backup.is_symlink():
            raise ToolError("delivery backup already exists; recovery is required")
        fd = os.open(str(temporary), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb", closefd=True) as stream:
            fd = None
            stream.write(payload)
            stream.flush()
            os.fsync(stream.fileno())
        _validate_keyring_file(temporary, expected_uid=uid,
                               expected_key_id=key_id, expected_ttl=max_ttl_seconds)
        if final_path.exists() or final_path.is_symlink():
            info = final_path.lstat()
            if not stat.S_ISREG(info.st_mode):
                raise ToolError("existing keyring is not a regular file")
            os.link(final_path, backup)
            backup_created = True
            _fsync_directory(directory)
        os.replace(temporary, final_path)
        published = True
        _fsync_directory(directory)
        _validate_keyring_file(final_path, expected_uid=uid,
                               expected_key_id=key_id, expected_ttl=max_ttl_seconds)
        post_verified = True
        if backup_created:
            backup.unlink()
            backup_created = False
            try:
                _fsync_directory(directory)
            except OSError:
                raise ToolError("keyring is published and verified, but backup cleanup durability is uncertain; recovery required") from None
        return final_path.exists()
    except Exception as exc:
        if published and not post_verified:
            try:
                if backup_created and backup.exists():
                    os.replace(backup, final_path)
                    backup_created = False
                else:
                    final_path.unlink(missing_ok=True)
                _fsync_directory(directory)
            except OSError:
                raise ToolError("delivery failed and automatic restore failed; manual hold required") from None
        if isinstance(exc, ToolError):
            raise
        if isinstance(exc, OSError):
            raise ToolError(f"keyring delivery failed: {exc.__class__.__name__}") from None
        raise
    finally:
        if fd is not None:
            os.close(fd)
        try:
            temporary.unlink()
        except FileNotFoundError:
            pass
        if not published or not backup_created:
            try:
                _fsync_directory(directory)
            except OSError:
                pass




ADVISORY_LOCK_CLASS_ID = 208021729


def _enabled_key_count(connection) -> int:
    """Read the database-wide active-key count; never select secret material."""
    import provision_tac_key as adapter
    with connection.cursor() as cursor:
        cursor.execute(adapter.SQL_ENABLED_COUNT)
        row = cursor.fetchone()
    if not row or isinstance(row[0], bool) or not isinstance(row[0], int):
        raise ToolError("database enabled-key guard returned an invalid result")
    return row[0]


def _allocate_key_id(connection, env: str, *, now=None) -> str:
    """Allocate the first free monthly suffix while the cooperative lock is held."""
    from datetime import datetime, timezone
    current = now or datetime.now(timezone.utc)
    prefix = f"tac-{current:%Y%m}-{env}-"
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT key_id FROM app.actor_context_keys WHERE key_id LIKE %s",
            (prefix + "%",),
        )
        rows = cursor.fetchall()
    used = set()
    for row in rows:
        value = row[0]
        if isinstance(value, str) and value.startswith(prefix):
            suffix = value[len(prefix):]
            if suffix.isdigit() and 1 <= int(suffix) <= 9999:
                used.add(int(suffix))
    for number in range(1, 10000):
        if number not in used:
            key_id = f"{prefix}{number}"
            validate_key_id(key_id, env)
            return key_id
    raise ToolError("no free key_id suffix remains for the current month")


def _database_metadata(connection) -> dict:
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT current_database(), oid FROM pg_database "
            "WHERE datname = current_database()"
        )
        row = cursor.fetchone()
    if not row or not isinstance(row[1], int) or row[1] <= 0:
        raise ToolError("cannot establish target database metadata")
    return {"database_name": row[0], "database_oid": row[1]}


def dsn_with_postgres_timeouts(dsn: str, config: TimeoutConfig) -> str:
    """Return an adapter DSN with PostgreSQL timeout settings enforced."""
    import psycopg.conninfo
    try:
        parts = psycopg.conninfo.conninfo_to_dict(dsn)
        existing = parts.get("options", "").strip()
        enforced = (
            f"-c lock_timeout={postgres_timeout_value(config.postgres_lock_timeout_seconds)} "
            f"-c statement_timeout={postgres_timeout_value(config.postgres_statement_timeout_seconds)}"
        )
        parts["options"] = f"{existing} {enforced}".strip()
        return psycopg.conninfo.make_conninfo(**parts)
    except Exception:
        raise ToolError("cannot safely apply PostgreSQL timeouts to adapter connection") from None


def provision_database(
    dsn: str,
    env: str,
    requested_key_id: Optional[str],
    secret: bytearray,
    max_ttl_seconds: int,
    timeouts: TimeoutConfig,
    deadline: OperationDeadline,
    *,
    operator: str,
) -> dict:
    """Provision via the accepted adapter under a cooperative DB advisory lock.

    The adapter commits on its own connection. Therefore an adapter-side
    connection/COMMIT error is treated as UNKNOWN and must never be retried
    automatically. The lock protects only cooperating W-2.1.1b invocations;
    it is not a DB-level constraint against raw SQL or other writers.
    """
    import psycopg
    import provision_tac_key as adapter

    adapter_key_id = requested_key_id
    adapter_started = False
    lock_wait_ms = None
    metadata = None
    try:
        with psycopg.connect(dsn) as lock_connection:
            with lock_connection.transaction():
                deadline.check()
                apply_postgres_timeouts(lock_connection, timeouts)
                metadata = _database_metadata(lock_connection)
                lock_wait_ms = acquire_provisioning_lock(
                    lock_connection,
                    ADVISORY_LOCK_CLASS_ID,
                    metadata["database_oid"],
                    timeouts.runner_lock_timeout_seconds,
                    deadline,
                )
                deadline.check()
                pre_count = _enabled_key_count(lock_connection)
                if pre_count >= 1:
                    raise ToolError(
                        "pre-guard refused provisioning: an active TAC key already exists"
                    )
                if adapter_key_id is None:
                    adapter_key_id = _allocate_key_id(lock_connection, env)
                validate_key_id(adapter_key_id, env)
                deadline.check()
                adapter_started = True
                try:
                    adapter_dsn = dsn_with_postgres_timeouts(dsn, timeouts)
                    adapter_result = adapter.provision(
                        adapter_dsn, adapter_key_id, secret, max_ttl_seconds
                    )
                except Exception as exc:
                    # Adapter may have lost the connection during COMMIT.
                    # Its transaction outcome cannot safely be inferred here.
                    raise ToolError(
                        "adapter outcome is UNKNOWN; no retry or keyring delivery "
                        "is permitted; manual reconciliation required"
                    ) from None
                try:
                    deadline.check()
                except ToolError:
                    raise ToolError(
                        "adapter transaction is committed but operation deadline expired "
                        "before post-guard; keyring delivery withheld; manual reconciliation required"
                    ) from None
                try:
                    post_count = _enabled_key_count(lock_connection)
                except Exception:
                    raise ToolError(
                        "adapter transaction is committed but post-guard could not be verified; "
                        "keyring delivery withheld; manual hold required"
                    ) from None
                if post_count != 1 or adapter_result.get("enabled_keys") != 1:
                    raise ToolError(
                        "POST-GUARD INCIDENT: expected exactly one active key; "
                        "adapter transaction may already be committed; manual hold required"
                    )
                # Exiting this transaction commits the lock connection and releases
                # the transaction-scoped advisory lock.
        return {
            "key_id": adapter_key_id,
            "enabled_keys": post_count,
            "database_name": metadata["database_name"],
            "database_oid": metadata["database_oid"],
            "session_user": adapter_result.get("session_user"),
            "pg_version": adapter_result.get("pg_version"),
            "lock_wait_ms": round(lock_wait_ms, 3),
        }
    except ToolError:
        if adapter_started:
            raise
        raise
    except Exception as exc:
        if adapter_started:
            raise ToolError(
                "database/lock outcome is UNKNOWN after adapter invocation; "
                "no retry or keyring delivery is permitted; manual reconciliation required"
            ) from None
        raise ToolError(
            f"database provisioning preflight failed: {type(exc).__name__}"
        ) from None


def run_provisioning(args: argparse.Namespace, timeouts: TimeoutConfig) -> dict:
    """Execute dev/test provisioning and publish the keyring only after DB checks."""
    deadline = OperationDeadline(timeouts.operation_deadline_seconds)
    delivery_path = Path(args.keyring_path)
    probe_delivery_directory(delivery_path.parent)
    recover_delivery(delivery_path)
    deadline.check()
    if args.dry_run or args.validate:
        # This increment performs filesystem preflight only; it does not claim
        # DB target validation or provisioning in non-mutating modes.
        return {
            "mode": "preflight-only",
            "keyring_path": str(delivery_path),
        }

    secret = generate_secret()
    try:
        validate_secret(secret)
        deadline.check()
        result = provision_database(
            args.dsn,
            args.env,
            args.key_id,
            secret,
            args.max_ttl,
            timeouts,
            deadline,
            operator=args.operator or os.environ.get("USER", "unknown"),
        )
        try:
            deadline.check()
        except ToolError:
            raise ToolError(
                "database key is committed but operation deadline expired before keyring delivery; "
                "manual reconciliation required; do not retry provisioning"
            ) from None
        try:
            published = write_keyring_atomic(
                delivery_path, result["key_id"], secret, args.max_ttl
            )
        except Exception:
            raise ToolError(
                "database key is committed but keyring delivery failed; "
                "manual reconciliation required; do not retry provisioning"
            ) from None
        if not published:
            raise ToolError(
                "database key is committed but keyring publication was not confirmed; "
                "manual reconciliation required"
            )
        result.update({
            "keyring_path": str(delivery_path),
            "mode": "provision",
            "max_ttl_seconds": args.max_ttl,
        })
        return result
    finally:
        wipe_secret(secret)
        del secret


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="W-2.1.1b TAC provisioning tool (dev/test only)",
        allow_abbrev=False,
    )
    parser.add_argument("--env", required=True, help="environment (only dev/test are authorized)")
    parser.add_argument("--dsn", default=os.environ.get("TX_PROVISION_DSN"), help="dev/test provisioning DSN (default: TX_PROVISION_DSN)")
    parser.add_argument("--key-id", default=None, help="optional explicit key_id; provision mode may allocate the next free suffix")
    parser.add_argument("--max-ttl", type=int, default=DEFAULT_TTL_SECONDS)
    parser.add_argument("--keyring-path", default=None, help="dev keyring path; test mode requires an explicit path for local file delivery")
    parser.add_argument("--operator", default=None)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--dry-run", action="store_true")
    modes.add_argument("--validate", action="store_true")
    modes.add_argument("--rotate", action="store_true")
    modes.add_argument("--revoke", action="store_true")
    add_timeout_arguments(parser)
    return parser


def main(argv: Optional[list[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        timeouts = timeout_config_from_args(args)
        validate_tool_arguments(args)
    except ToolError as exc:
        print(
            f"[provision-tac-tool] result=FAILED reason={exc}",
            file=__import__("sys").stderr,
            flush=True,
        )
        return 1
    if args.rotate or args.revoke:
        parser.exit(2, "not implemented in W-2.1.1b; scheduled for W-2.1.1d\n")
    try:
        result = run_provisioning(args, timeouts)
        if result["mode"] == "preflight-only":
            print(
                f"[provision-tac-tool] result=PREFLIGHT_ONLY "
                f"env={args.env} keyring_path={result['keyring_path']}",
                flush=True,
            )
            return 0
        print(
            "[provision-tac-tool] result=SUCCESS "
            f"key_id={result['key_id']} enabled_keys={result['enabled_keys']} "
            f"env={args.env} max_ttl_seconds={result['max_ttl_seconds']} "
            f"keyring_path={result['keyring_path']} mode=0600 "
            f"owner={os.getuid()} operator={args.operator or os.environ.get('USER', 'unknown')} "
            f"session_user={result['session_user']} pg_version={result['pg_version']} "
            f"lock_timeout={timeouts.runner_lock_timeout_seconds} "
            f"lock_wait_ms={result['lock_wait_ms']:.3f}",
            flush=True,
        )
        return 0
    except ToolError as exc:
        print(f"[provision-tac-tool] result=FAILED reason={exc}", file=__import__("sys").stderr, flush=True)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
