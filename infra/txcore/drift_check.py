#!/usr/bin/env python3
"""Var3-Qwen Transactional Core — periodic security drift-check (W-1, R1 hardening).

Verifies that the ACTUAL database state still matches the v1.5.1 security
contract (roles, memberships, ownership, grants/REVOKE, RLS ENABLE+FORCE,
policies, functions incl. SECURITY DEFINER and search_path, triggers,
append-only surfaces, PUBLIC hygiene) and the SPEC §3.3 deployment timeouts.

Security model (R1 corrective round, 2026-12-17):

  * TARGET DSN is used strictly READ-ONLY. The target session runs with
    default_transaction_read_only=on; the check NEVER creates, alters or
    drops ANYTHING on the target cluster — no database, no role, no object.
    The target principal needs neither CREATEDB, nor SUPERUSER, nor
    BYPASSRLS. (Previously the scratch reference DB was built INSIDE the
    target cluster with a fixed name and DROP DATABASE ... WITH (FORCE) —
    that behaviour is removed entirely.)
  * The REFERENCE is built ONLY on a separate, isolated reference cluster
    (a different PostgreSQL cluster, verified via pg_control_system().
    system_identifier before any operation). The scratch reference DB gets
    a UNIQUE per-run name (w1drift_ref_<ts>_<rand>) plus an ownership
    marker (app.w1_drift_ref_token in pg_db_role_setting); it is dropped at
    the end ONLY after the marker proves it belongs to this run. An
    existing DB without a matching marker is never dropped (fail-closed).
    Alternative: --reference-dsn compares against an already-prepared
    reference DB (still required to live on a DIFFERENT cluster).
  * Production-like targets (non-local host in the target DSN) are refused
    FAIL-CLOSED before any connection or any other operation, unless the
    operator explicitly passes --allow-remote-target (owner runbook mode;
    the check stays read-only on the target either way — see
    docs/waves/w-1-database-foundation/DRIFT-CHECK.md).
  * Credentials are never written to stdout/stderr/report/JSON (DSNs are
    not echoed; error texts are redacted).

Behaviour on drift: exit code 1 with a categorized diagnostic report
(owners / grants / RLS / policies / functions / triggers / roles / PUBLIC);
critical drift is never masked as a warning. SPEC §3.3 aiws_app timeouts
are deployment config outside the v1.5.1 contract — reported separately,
mismatch = drift. The check NEVER repairs anything (re-application of
txcore_security.sql for remediation is a runbook decision).

Usage:
  drift_check.py --target DSN
                 (--build-reference --reference-admin-dsn REF_ADMIN_DSN
                  | --reference-dsn REF_DSN)
                 [--allow-remote-target] [--ref-dbname NAME]
                 [--json PATH] [--report PATH]

  --build-reference creates a uniquely-named, ownership-marked scratch
  database on the REFERENCE cluster (the admin DSN must point to a
  maintenance DB such as `postgres` of that cluster; the principal needs
  CREATEDB there — never on the target), applies the SHA256-verified
  v1.5.1 reference SQL, compares, and drops it after marker re-verification.
  --ref-dbname (or env TX_DRIFT_REF_DBNAME) pins the scratch DB name; a
  name collision with a foreign DB is refused, not deleted.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import uuid

import psycopg

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from verify_schema import (snapshot, snapshot_hash, diff_snapshots,  # noqa: E402
                           role_settings)

SPEC33_EXPECTED = {
    "statement_timeout": "5s",
    "lock_timeout": "2s",
    "idle_in_transaction_session_timeout": "30s",
}

# snapshot section -> drift category (for the diagnostic report)
SECTION_CATEGORY = {
    "extensions": "extensions",
    "schemas": "object ownership",
    "tables": "object ownership / RLS ENABLE+FORCE",
    "columns": "column definitions",
    "constraints": "constraints",
    "indexes": "indexes",
    "triggers": "append-only / guard triggers",
    "policies": "RLS policies",
    "table_acls": "GRANT/REVOKE on tables",
    "column_acls": "GRANT/REVOKE on columns",
    "functions": "SECURITY DEFINER functions / EXECUTE matrix",
    "role_attrs": "role attributes (SUPERUSER/BYPASSRLS/CREATEROLE/…)",
    "memberships": "role memberships (allowlist)",
    "public_privs": "PUBLIC privileges inside app",
}

REF_BRANCH = os.environ.get("TX_REF_BRANCH", "audit/transactional-core-v1.5.1")
REF_COMMIT = "7c1d93207b11e5e12555ec23d61a007701f9e8df"
REF_DIR = os.environ.get("TX_REF_DIR", "docs/audits/transactional-core-v1.5.1")

REF_TOKEN_GUC = "app.w1_drift_ref_token"
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}

_SECRET_RE = re.compile(
    r"(?:(password|pass|pwd)\s*[=:]\s*)[^\s&'\"]+"
    r"|(?<=://)[^\s/@:]+:[^\s/@]+(?=@)",
    re.IGNORECASE)


def redact(text: str) -> str:
    """Mask credentials in any text destined for logs/reports."""
    return _SECRET_RE.sub(
        lambda m: (m.group(1) + "=***") if m.group(1) else "***@", text)


class DriftCheckError(Exception):
    """Fail-closed condition (never retried, never masked)."""


class ReferenceNotOwned(DriftCheckError):
    """The scratch reference DB exists but does not belong to this run."""


def dsn_params(dsn: str) -> dict:
    from psycopg.conninfo import conninfo_to_dict
    return conninfo_to_dict(dsn)


def is_local_target_dsn(dsn: str) -> bool:
    """A target is considered local (safe to inspect by default) only for
    loopback hosts or unix-socket DSNs. Everything else is production-like."""
    params = dsn_params(dsn)
    hosts = params.get("host")
    if not hosts:                      # no host => unix socket
        return True
    if isinstance(hosts, str):
        hosts = [hosts]
    for host in hosts:
        if host.startswith("/"):       # unix socket directory
            continue
        if host.strip("[]").lower() not in LOCAL_HOSTS:
            return False
    return True


def connect_target(dsn: str):
    """Read-only connection to the target: default_transaction_read_only=on
    guarantees the check cannot modify the target even by accident."""
    conn = psycopg.connect(dsn, autocommit=True)
    conn.execute("SET default_transaction_read_only = on")
    return conn


def system_identifier(conn) -> int:
    return conn.execute(
        "SELECT system_identifier FROM pg_control_system()").fetchone()[0]


def derive_ref_token(reference_system_identifier: int, ref_name: str) -> str:
    """Stable ownership token: proves the scratch DB was created by a
    drift-check run for exactly this (cluster, name) pair."""
    material = f"w1-drift-reference:{reference_system_identifier}:{ref_name}"
    return hashlib.sha256(material.encode()).hexdigest()[:32]


def ref_db_marker(admin_conn, ref_name: str) -> str | None:
    """Current value of the ownership marker stored in the scratch DB
    (pg_db_role_setting, database-wide, role=0). None if not set."""
    row = admin_conn.execute(
        "SELECT s.setconfig FROM pg_db_role_setting s "
        "JOIN pg_database d ON d.oid = s.setdatabase "
        "WHERE d.datname = %s AND s.setrole = 0", (ref_name,)).fetchone()
    if not row or not row[0]:
        return None
    for item in row[0]:
        if item.startswith(REF_TOKEN_GUC + "="):
            return item.split("=", 1)[1]
    return None


def default_ref_name() -> str:
    stamp = time.strftime("%Y%m%dt%H%M%S", time.gmtime())
    return f"w1drift_ref_{stamp}_{uuid.uuid4().hex[:8]}"


def valid_dbname(name: str) -> bool:
    return bool(re.fullmatch(r"[a-z0-9_]{1,63}", name))


def build_reference(reference_admin_dsn: str, ref_name: str | None = None,
                    ref_token: str | None = None):
    """Create the scratch reference DB on the REFERENCE cluster given by
    reference_admin_dsn (a maintenance-DB DSN such as `postgres` there).
    The TARGET cluster is never touched here. Returns (ref_dsn, cleanup).

    Ownership rules:
      * unique per-run name by default (never a fixed guessable name);
      * if a DB with the chosen name already exists, it is dropped ONLY
        after the ownership marker matches this run's token;
      * marker mismatch / absence => ReferenceNotOwned (fail-closed; the
        foreign DB is left untouched)."""
    from psycopg.conninfo import make_conninfo
    params = dsn_params(reference_admin_dsn)
    ref_name = ref_name or default_ref_name()
    if not valid_dbname(ref_name):
        raise DriftCheckError(f"invalid reference database name {ref_name!r}")
    admin = psycopg.connect(reference_admin_dsn, autocommit=True)
    try:
        ref_sysid = system_identifier(admin)
        token = ref_token or derive_ref_token(ref_sysid, ref_name)
        exists = admin.execute(
            "SELECT 1 FROM pg_database WHERE datname = %s",
            (ref_name,)).fetchone()
        if exists:
            marker = ref_db_marker(admin, ref_name)
            if marker != token:
                raise ReferenceNotOwned(
                    f"reference database {ref_name!r} already exists but is "
                    "NOT owned by this run (ownership marker absent or "
                    "foreign) — refusing to touch it (fail-closed)")
            admin.execute(f'DROP DATABASE "{ref_name}" WITH (FORCE)')
        admin.execute(f'CREATE DATABASE "{ref_name}"')
    finally:
        admin.close()

    ref_dsn = make_conninfo(**{**params, "dbname": ref_name})
    refconn = psycopg.connect(ref_dsn, autocommit=True)
    try:
        refconn.execute(
            f'ALTER DATABASE "{ref_name}" SET {REF_TOKEN_GUC} = \'{token}\'')
        schema_sql, security_sql = fetch_reference_sql()
        refconn.execute(schema_sql)
        refconn.execute(security_sql)
    finally:
        refconn.close()

    def cleanup():
        c = psycopg.connect(reference_admin_dsn, autocommit=True)
        try:
            marker = ref_db_marker(c, ref_name)
            if marker != token:
                # Never drop a DB we cannot prove we own (fail-closed).
                raise ReferenceNotOwned(
                    f"reference database {ref_name!r} lost its ownership "
                    "marker before cleanup — refusing to drop it "
                    "(fail-closed)")
            c.execute(f'DROP DATABASE IF EXISTS "{ref_name}" WITH (FORCE)')
        finally:
            c.close()

    return ref_dsn, cleanup


def fetch_reference_sql():
    """v1.5.1 reference artifacts from the immutable, pinned commit (SHA256-verified)."""
    local = os.environ.get("TXCORE_REF_LOCAL")
    if local:
        return (open(os.path.join(local, "txcore_schema.sql")).read(),
                open(os.path.join(local, "txcore_security.sql")).read())
    root = subprocess.run(["git", "rev-parse", "--show-toplevel"],
                          capture_output=True, text=True, check=True,
                          cwd=os.path.dirname(os.path.abspath(__file__))
                          ).stdout.strip()
    # Do not depend on a mutable/archivable audit branch name.
    subprocess.run(["git", "fetch", "--quiet", "origin", REF_COMMIT],
                   check=True, cwd=root)
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(["git", "archive", "FETCH_HEAD", "--", REF_DIR],
                       check=True, cwd=root,
                       stdout=open(os.path.join(tmp, "ref.tar"), "wb"))
        subprocess.run(["tar", "-x", "-f", os.path.join(tmp, "ref.tar"),
                       "-C", tmp], check=True)
        refdir = os.path.join(tmp, REF_DIR)
        subprocess.run(["sha256sum", "-c", "SHA256SUMS.txt"], cwd=refdir,
                       check=True, stdout=subprocess.DEVNULL)
        return (open(os.path.join(refdir, "txcore_schema.sql")).read(),
                open(os.path.join(refdir, "txcore_security.sql")).read())


def check_spec33(target_conn) -> list:
    """SPEC §3.3 deployment timeouts for aiws_app (role must exist)."""
    problems = []
    settings = role_settings(target_conn).get("aiws_app", [])
    got = dict(s.split("=", 1) for s in settings)
    for key, expected in SPEC33_EXPECTED.items():
        if got.get(key) != expected:
            problems.append(
                f"aiws_app {key}: expected {expected!r}, got {got.get(key)!r}")
    if not settings:
        problems.append("aiws_app has no role-level settings at all "
                        "(SPEC §3.3 timeouts missing)")
    return problems


def fail_closed(reason: str, args) -> int:
    """Deterministic refusal: diagnostic FAIL before any destructive work.
    Never echoes DSNs or credentials."""
    print(f"security drift-check: FAIL CLOSED — {reason}")
    if args.json:
        with open(args.json, "w") as f:
            json.dump({"result": "FAIL CLOSED", "fail_closed": reason},
                      f, indent=1)
    if args.report:
        with open(args.report, "w") as f:
            f.write(f"security drift-check: FAIL CLOSED — {reason}\n")
    return 1


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--target", required=True, help="target database DSN "
                    "(inspected strictly read-only)")
    ap.add_argument("--reference-dsn",
                    help="existing reference database DSN (must live on a "
                         "cluster DIFFERENT from the target)")
    ap.add_argument("--reference-admin-dsn",
                    help="admin/maintenance DSN of the ISOLATED reference "
                         "cluster (e.g. its postgres DB); used with "
                         "--build-reference; the principal needs CREATEDB "
                         "there (never on the target)")
    ap.add_argument("--build-reference", action="store_true",
                    help="build a uniquely-named, ownership-marked scratch "
                         "reference DB on the reference cluster from the "
                         "v1.5.1 reference SQL, then compare")
    ap.add_argument("--ref-dbname",
                    default=os.environ.get("TX_DRIFT_REF_DBNAME"),
                    help="pin the scratch reference DB name (env "
                         "TX_DRIFT_REF_DBNAME); a collision with a foreign "
                         "DB is refused, never deleted")
    ap.add_argument("--allow-remote-target", action="store_true",
                    help="owner runbook mode: permit a non-local (production-"
                         "like) target DSN; the check stays read-only on "
                         "the target and still requires a separate isolated "
                         "reference cluster")
    ap.add_argument("--json", help="write a machine-readable drift report")
    ap.add_argument("--report", help="write the human-readable report to a file")
    args = ap.parse_args()

    if args.reference_dsn and args.build_reference:
        ap.error("--reference-dsn and --build-reference are mutually exclusive")
    if not args.reference_dsn and not (
            args.build_reference and args.reference_admin_dsn):
        ap.error("one of --reference-dsn / "
                 "(--build-reference + --reference-admin-dsn) is required")

    # [1] production-like target => FAIL CLOSED before ANY operation
    if not args.allow_remote_target and not is_local_target_dsn(args.target):
        return fail_closed(
            "the target DSN points to a non-local (production-like) host — "
            "drift-check refuses to run against it by default; use the owner "
            "runbook (--allow-remote-target: read-only target, isolated "
            "reference cluster; see DRIFT-CHECK.md)", args)

    # [2] connect the TARGET first (read-only session). If the target is
    # unreachable, no reference work happens at all.
    try:
        tgt_conn = connect_target(args.target)
    except psycopg.Error as e:
        return fail_closed(
            "cannot connect to the target database "
            f"({getattr(e, 'sqlstate', None)}: "
            f"{redact(str(e).splitlines()[0])[:300]}) — no operations were "
            "performed", args)
    cleanup = None
    ref_dsn = args.reference_dsn
    try:
        try:
            tgt_sysid = system_identifier(tgt_conn)
        except psycopg.Error as e:
            return fail_closed(
                "cannot read the target cluster identity "
                f"({getattr(e, 'sqlstate', None)}: "
                f"{redact(str(e).splitlines()[0])[:300]})", args)

        # [3] reference: CLUSTER ISOLATION is verified BEFORE anything is
        # built — target and reference must be different PostgreSQL
        # clusters (pg_control_system().system_identifier).
        if ref_dsn:
            try:
                rc = psycopg.connect(ref_dsn, autocommit=True)
            except psycopg.Error as e:
                return fail_closed(
                    "cannot connect to the reference database "
                    f"({getattr(e, 'sqlstate', None)}: "
                    f"{redact(str(e).splitlines()[0])[:300]})", args)
            try:
                ref_sysid = system_identifier(rc)
            finally:
                rc.close()
            if ref_sysid == tgt_sysid:
                return fail_closed(
                    "target and reference DSNs point to the SAME PostgreSQL "
                    "cluster (identical system_identifier) — the reference "
                    "must live on a separate isolated cluster", args)
        else:
            try:
                ac = psycopg.connect(args.reference_admin_dsn,
                                     autocommit=True)
            except psycopg.Error as e:
                return fail_closed(
                    "cannot connect to the reference cluster admin DSN "
                    f"({getattr(e, 'sqlstate', None)}: "
                    f"{redact(str(e).splitlines()[0])[:300]})", args)
            try:
                ref_sysid = system_identifier(ac)
            finally:
                ac.close()
            if ref_sysid == tgt_sysid:
                return fail_closed(
                    "target and reference DSNs point to the SAME PostgreSQL "
                    "cluster (identical system_identifier) — the reference "
                    "must be built on a separate isolated cluster", args)
            try:
                ref_dsn, cleanup = build_reference(
                    args.reference_admin_dsn, ref_name=args.ref_dbname)
            except ReferenceNotOwned as e:
                return fail_closed(redact(str(e)), args)

        # [4] compare the deterministic catalog snapshots (read-only on
        # both sides), then clean the proven-owned scratch reference.
        ref_conn = psycopg.connect(ref_dsn, autocommit=True)
        try:
            tgt = snapshot(tgt_conn)
            ref = snapshot(ref_conn)
            spec33 = check_spec33(tgt_conn)
        finally:
            ref_conn.close()
    finally:
        tgt_conn.close()
        if cleanup:
            try:
                cleanup()
            except Exception as e:            # noqa: BLE001 — hygiene only
                print("security drift-check: WARNING — reference cleanup "
                      "refused, the scratch reference DB was left in place "
                      f"(nothing was dropped): {redact(str(e).splitlines()[0])[:200]}")

    diffs = diff_snapshots(ref, tgt)
    report = {
        "result": "PASS" if not diffs and not spec33 else "FAIL",
        "target_snapshot_sha256": snapshot_hash(tgt),
        "reference_snapshot_sha256": snapshot_hash(ref),
        "contract_drift": [
            {"category": SECTION_CATEGORY.get(d[1:d.index("]")], "unknown"),
             "detail": d}
            for d in diffs
        ],
        "spec_33_drift": spec33,
        "summary": (f"{len(diffs)} contract difference(s), "
                    f"{len(spec33)} SPEC §3.3 difference(s)"),
    }

    lines = [
        f"security drift-check: {report['result']} — {report['summary']}",
        f"  target   snapshot sha256: {report['target_snapshot_sha256']}",
        f"  reference snapshot sha256: {report['reference_snapshot_sha256']}",
    ]
    if diffs:
        lines.append("  CONTRACT DRIFT (critical — never masked as warning):")
        for d in diffs:
            cat = SECTION_CATEGORY.get(d[1:d.index("]")], "unknown")
            lines.append(f"    [{cat}] {d}")
    if spec33:
        lines.append("  SPEC §3.3 TIMEOUT DRIFT:")
        for p in spec33:
            lines.append(f"    {p}")
    if not diffs and not spec33:
        lines.append("  no drift: the database matches the v1.5.1 security "
                    "contract and SPEC §3.3 timeouts")
    text = "\n".join(lines)
    print(text)
    if args.json:
        with open(args.json, "w") as f:
            json.dump(report, f, sort_keys=True, ensure_ascii=False, indent=1)
    if args.report:
        with open(args.report, "w") as f:
            f.write(text + "\n")
    return 0 if report["result"] == "PASS" else 1


if __name__ == "__main__":
    sys.exit(main())
