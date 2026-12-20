#!/usr/bin/env python3
"""W-2.1.1b provisioning tool — fail-closed timeout/configuration foundation.

This module deliberately does not alter the accepted W-2.1.1a adapter.
All timeout values are explicit CLI inputs in seconds; no defaults or numeric
upper bounds are invented. The full provisioning/delivery pipeline is added
in subsequent increments after these primitives are covered.
"""
from __future__ import annotations

import argparse
import os
import secrets
import time
from dataclasses import dataclass
from typing import Callable, Optional


class ToolError(Exception):
    """Expected fail-closed tool error without secret material."""


MIN_SECRET_BYTES = 32
GENERATED_SECRET_BYTES = 32
MAX_SECRET_BYTES = 512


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


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="W-2.1.1b TAC provisioning tool (dev/test only)",
        allow_abbrev=False,
    )
    parser.add_argument("--env", required=True, choices=("dev", "test"))
    parser.add_argument("--dsn", default=os.environ.get("TX_PROVISION_DSN"), help="dev/test provisioning DSN (default: TX_PROVISION_DSN)")
    parser.add_argument("--key-id", default=None, help="optional explicit key_id; provision mode may allocate the next free suffix")
    parser.add_argument("--max-ttl", type=int, default=120)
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
        timeout_config_from_args(args)
    except ToolError as exc:
        parser.error(str(exc))
    # Until the complete DB + atomic keyring delivery path is implemented,
    # do not imply that dry-run/validate/provision has been executed.
    if args.rotate or args.revoke:
        parser.exit(2, "not implemented in W-2.1.1b; scheduled for W-2.1.1d\n")
    parser.exit(1, "W-2.1.1b provisioning pipeline is not complete yet; refusing to run\n")


if __name__ == "__main__":
    raise SystemExit(main())
