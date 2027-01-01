#!/usr/bin/env python3
"""Narrow service-actor provisioning client.

Connects only as a separately authorized deployment principal. It never writes
the registry directly: all changes go through OX-0003 SECURITY DEFINER APIs.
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
    dsn = os.environ.get("TXCORE_SERVICE_ACTOR_ADMIN_URL")
    if not dsn:
        print("TXCORE_SERVICE_ACTOR_ADMIN_URL is required", file=sys.stderr)
        return 2

    try:
        with psycopg.connect(dsn) as conn:
            identity = conn.execute(
                "SELECT session_user, rolsuper, rolbypassrls, "
                "pg_has_role(session_user,'aiws_service_actor_admin','member') "
                "FROM pg_roles WHERE rolname=session_user"
            ).fetchone()
            if not identity or identity[1] or identity[2] or not identity[3]:
                raise RuntimeError("connection must be a non-superuser member of aiws_service_actor_admin")

            with conn.transaction():
                conn.execute("SET LOCAL statement_timeout = '5s'")
                conn.execute("SET LOCAL lock_timeout = '2s'")
                conn.execute("SET LOCAL ROLE aiws_service_actor_admin")
                if args.command == "register":
                    changed = conn.execute(
                        "SELECT app.fn_register_outbox_service_actor(%s,%s,%s)",
                        (args.tenant, args.actor, args.created_by),
                    ).fetchone()[0]
                else:
                    changed = conn.execute(
                        "SELECT app.fn_revoke_outbox_service_actor(%s,%s,%s)",
                        (args.tenant, args.actor, args.revoked_by),
                    ).fetchone()[0]

            if args.command == "register" and changed is True:
                print(f"registered service actor {args.actor} for Tenant {args.tenant}")
            elif args.command == "revoke" and changed is True:
                print(f"revoked service actor {args.actor} for Tenant {args.tenant}")
            else:
                print("no state change (actor may already be revoked or not registered)")
            return 0
    except (psycopg.Error, RuntimeError) as exc:
        # Never print connection strings, SQL parameters, or database payloads.
        print(f"SERVICE ACTOR ADMIN ABORTED: {type(exc).__name__}: {getattr(exc, 'sqlstate', None) or 'authorization_or_database_error'}", file=sys.stderr)
        return 1


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)

    register = sub.add_parser("register", help="register one pre-provisioned active app.users identity")
    register.add_argument("--tenant", required=True, type=lambda value: parse_uuid(value, "tenant"))
    register.add_argument("--actor", required=True, type=lambda value: parse_uuid(value, "actor"))
    register.add_argument("--created-by", required=True)
    register.set_defaults(created_by=None)

    revoke = sub.add_parser("revoke", help="permanently revoke one registered service actor")
    revoke.add_argument("--tenant", required=True, type=lambda value: parse_uuid(value, "tenant"))
    revoke.add_argument("--actor", required=True, type=lambda value: parse_uuid(value, "actor"))
    revoke.add_argument("--revoked-by", required=True)

    return run(parser.parse_args())


if __name__ == "__main__":
    raise SystemExit(main())
