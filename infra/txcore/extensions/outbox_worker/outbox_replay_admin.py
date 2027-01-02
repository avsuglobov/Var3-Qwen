#!/usr/bin/env python3
"""Narrow OX-0004 dead-letter replay client.

The database session principal is the operator identity. CLI values are request
metadata only; authorization and audit attribution are enforced in PostgreSQL.
"""
from __future__ import annotations

import argparse
import os
import sys
import uuid

import psycopg


def parse_uuid(value: str, label: str) -> str:
    try:
        return str(uuid.UUID(value))
    except (ValueError, AttributeError) as exc:
        raise argparse.ArgumentTypeError(f"{label} must be a UUID") from exc


def run(args: argparse.Namespace) -> int:
    dsn = os.environ.get("TXCORE_OUTBOX_REPLAY_ADMIN_URL")
    if not dsn:
        print("TXCORE_OUTBOX_REPLAY_ADMIN_URL is required", file=sys.stderr)
        return 2
    try:
        with psycopg.connect(dsn) as conn:
            identity = conn.execute(
                "SELECT session_user, rolsuper, rolbypassrls, "
                "pg_has_role(session_user,'aiws_outbox_replay_admin','member') "
                "FROM pg_roles WHERE rolname=session_user"
            ).fetchone()
            if not identity or identity[1] or identity[2] or not identity[3]:
                raise RuntimeError(
                    "connection must be a non-superuser member of aiws_outbox_replay_admin"
                )
            with conn.transaction():
                conn.execute("SET LOCAL statement_timeout = '5s'")
                conn.execute("SET LOCAL lock_timeout = '2s'")
                conn.execute("SET LOCAL ROLE aiws_outbox_replay_admin")
                generation = conn.execute(
                    "SELECT app.fn_outbox_replay_dead(%s,%s,%s,%s,%s)",
                    (args.tenant, args.event, args.replay_id,
                     args.change_ref, args.reason),
                ).fetchone()[0]
            print(
                f"replay accepted: event={args.event} generation={generation} "
                f"replay_id={args.replay_id}"
            )
            return 0
    except (psycopg.Error, RuntimeError) as exc:
        # Never print DSNs, reasons, change references, or SQL parameters.
        code = getattr(exc, "sqlstate", None) or "authorization_or_database_error"
        print(f"OUTBOX REPLAY ABORTED: {type(exc).__name__}: {code}", file=sys.stderr)
        return 1


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tenant", required=True,
                        type=lambda value: parse_uuid(value, "tenant"))
    parser.add_argument("--event", required=True,
                        type=lambda value: parse_uuid(value, "event"))
    parser.add_argument("--replay-id", required=True,
                        type=lambda value: parse_uuid(value, "replay id"))
    parser.add_argument("--change-ref", required=True)
    parser.add_argument("--reason", required=True)
    return run(parser.parse_args())


if __name__ == "__main__":
    raise SystemExit(main())
