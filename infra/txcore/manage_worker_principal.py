#!/usr/bin/env python3
"""DBA-only create/revoke utility for W-4 scoped worker/webhook principals.

The DSN is read only from TXCORE_WORKER_ADMIN_DSN; it is never accepted on argv
or printed. This utility provisions identity metadata only, never TAC secrets.
Run only against an explicitly approved database after TC-W4-004 and an approved W-3 crosswalk.
"""
from __future__ import annotations

import argparse
import os
import sys
import uuid
from datetime import datetime, timedelta, timezone

import psycopg


def parse_uuid(value: str, label: str) -> str:
    try:
        return str(uuid.UUID(value))
    except (ValueError, AttributeError) as exc:
        raise argparse.ArgumentTypeError(f"{label} must be a UUID") from exc


def parse_expiry(value: str) -> datetime:
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise argparse.ArgumentTypeError("--expires-at must be ISO-8601 with timezone") from exc
    if parsed.tzinfo is None:
        raise argparse.ArgumentTypeError("--expires-at must include an explicit timezone")
    return parsed.astimezone(timezone.utc)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("create", "revoke"))
    parser.add_argument("--principal-id", type=lambda v: parse_uuid(v, "principal-id"))
    parser.add_argument("--tenant-id", type=lambda v: parse_uuid(v, "tenant-id"))
    parser.add_argument("--workspace-id", type=lambda v: parse_uuid(v, "workspace-id"))
    parser.add_argument("--type", choices=("worker", "webhook"))
    parser.add_argument("--tac-key-id")
    parser.add_argument("--expires-at", type=parse_expiry)
    parser.add_argument("--evidence-ref")
    parser.add_argument("--approved-by")
    parser.add_argument("--approval-ref")
    args = parser.parse_args()

    dsn = os.environ.get("TXCORE_WORKER_ADMIN_DSN")
    if not dsn:
        parser.error("TXCORE_WORKER_ADMIN_DSN must be supplied by the approved deployment environment")

    if args.action == "create":
        args.principal_id = args.principal_id or str(uuid.uuid4())
        if not args.tenant_id or not args.workspace_id or not args.type or not args.tac_key_id or not args.evidence_ref or not args.approved_by or not args.approval_ref:
            parser.error("create requires scope, type, TAC key ID and explicit --evidence-ref/--approved-by/--approval-ref")
        expires_at = args.expires_at or (datetime.now(timezone.utc) + timedelta(days=30))
        if expires_at <= datetime.now(timezone.utc):
            parser.error("--expires-at must be in the future")

    elif not args.principal_id:
        parser.error("revoke requires --principal-id")

    try:
        with psycopg.connect(dsn) as conn:
            principal = conn.execute("SELECT session_user").fetchone()[0]
            if principal != "postgres":
                raise RuntimeError("DB session_user must be postgres; refusing non-DBA provisioning")
            if args.action == "create":
                created = conn.execute(
                    "SELECT app.fn_worker_principal_create(%s, %s, %s, %s, %s, %s, %s, %s, %s)",
                    (args.principal_id, args.tenant_id, args.workspace_id, args.type, args.tac_key_id,
                     expires_at, args.evidence_ref, args.approved_by, args.approval_ref),
                ).fetchone()[0]
                print(f"created principal_id={created} type={args.type} "
                      f"tenant_id={args.tenant_id} workspace_id={args.workspace_id} "
                      f"tac_key_id={args.tac_key_id} expires_at={expires_at.isoformat()}")
            else:
                revoked = conn.execute(
                    "SELECT app.fn_worker_principal_revoke(%s)",
                    (args.principal_id,),
                ).fetchone()[0]
                print(f"principal_id={args.principal_id} revoked={bool(revoked)}")
    except Exception as exc:  # no DSN or secret is included in our own diagnostics
        print(f"worker principal operation failed: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
