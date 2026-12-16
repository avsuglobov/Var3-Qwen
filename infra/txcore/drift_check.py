#!/usr/bin/env python3
"""Var3-Qwen Transactional Core — periodic security drift-check (W-1).

Verifies that the ACTUAL database state still matches the v1.5.1 security
contract (roles, memberships, ownership, grants/REVOKE, RLS ENABLE+FORCE,
policies, functions incl. SECURITY DEFINER and search_path, triggers,
append-only surfaces, PUBLIC hygiene) and the SPEC §3.3 deployment timeouts.

How the expected state is derived: the verifier builds a REFERENCE database
by applying the v1.5.1 reference SQL (txcore_schema.sql + txcore_security.sql,
SHA256-verified from the audit branch) and compares the deterministic catalog
snapshot of TARGET vs REFERENCE (same snapshot machinery as verify_schema.py).

Behaviour:
  * any drift => exit code 1 with a categorized diagnostic report
    (owners / grants / RLS / policies / functions / triggers / roles / PUBLIC);
    critical drift is never masked as a warning;
  * SPEC §3.3 aiws_app timeouts are checked against the exact expected set
    (they are deployment config outside the v1.5.1 contract — reported
    separately, mismatch = drift);
  * the check is read-only: it NEVER repairs anything (re-application of
    txcore_security.sql for remediation is a runbook decision — see
    docs/waves/w-1-database-foundation/DRIFT-CHECK.md);
  * --json writes a machine-readable report.

Usage:
  drift_check.py --target DSN [--reference-dsn DSN | --build-reference]
                 [--json PATH] [--report PATH]

  --build-reference creates a scratch database `w1_drift_reference` in the
  TARGET's cluster (needs CREATEDB rights — the administrative deploy
  principal), applies the reference SQL there, compares, and drops it.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile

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
REF_DIR = os.environ.get("TX_REF_DIR", "docs/audits/transactional-core-v1.5.1")


def build_reference(target_dsn: str) -> tuple[str, callable]:
    """Create a scratch reference DB in the target cluster; returns
    (reference_dsn, cleanup_callable)."""
    from psycopg.conninfo import make_conninfo, conninfo_to_dict
    params = conninfo_to_dict(target_dsn)
    dbname = "w1_drift_reference"
    params["dbname"] = dbname
    ref_dsn = make_conninfo(**params)
    conn = psycopg.connect(target_dsn, autocommit=True)
    try:
        conn.execute(f"DROP DATABASE IF EXISTS {dbname} WITH (FORCE)")
        conn.execute(f"CREATE DATABASE {dbname}")
    finally:
        conn.close()
    root = subprocess.run(["git", "rev-parse", "--show-toplevel"],
                          capture_output=True, text=True,
                          cwd=os.path.dirname(os.path.abspath(__file__)),
                          check=True).stdout.strip()
    here = os.path.dirname(os.path.abspath(__file__))
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(["git", "archive", f"origin/{REF_BRANCH}", "--", REF_DIR],
                       check=True, cwd=root,
                       stdout=open(os.path.join(tmp, "ref.tar"), "wb"))
        subprocess.run(["tar", "-x", "-f", os.path.join(tmp, "ref.tar"), "-C", tmp],
                      check=True)
        refdir = os.path.join(tmp, REF_DIR)
        subprocess.run(["sha256sum", "-c", "SHA256SUMS.txt"], cwd=refdir,
                       check=True, stdout=subprocess.DEVNULL)
        schema_sql = open(os.path.join(refdir, "txcore_schema.sql")).read()
        security_sql = open(os.path.join(refdir, "txcore_security.sql")).read()
    refconn = psycopg.connect(ref_dsn, autocommit=True)
    try:
        refconn.execute(schema_sql)
        refconn.execute(security_sql)
    finally:
        refconn.close()

    def cleanup():
        c = psycopg.connect(target_dsn, autocommit=True)
        try:
            c.execute(f"DROP DATABASE IF EXISTS {dbname} WITH (FORCE)")
        finally:
            c.close()

    return ref_dsn, cleanup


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


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--target", required=True, help="target database DSN")
    ap.add_argument("--reference-dsn",
                    help="existing reference database DSN")
    ap.add_argument("--build-reference", action="store_true",
                    help="create a scratch reference DB in the target cluster "
                         "from the v1.5.1 reference SQL, then compare")
    ap.add_argument("--json", help="write a machine-readable drift report")
    ap.add_argument("--report", help="write the human-readable report to a file")
    args = ap.parse_args()

    if not args.reference_dsn and not args.build_reference:
        ap.error("one of --reference-dsn / --build-reference is required")

    cleanup = None
    ref_dsn = args.reference_dsn
    if args.build_reference:
        try:
            ref_dsn, cleanup = build_reference(args.target)
        except psycopg.Error as e:
            # The reference build itself aborted. The v1.5.1 security SQL is
            # fail-closed: e.g. an unknown privileged LOGIN role in the
            # CLUSTER aborts it (42501). That IS drift at the cluster level —
            # report it as such; never mask it as a warning.
            print("security drift-check: FAIL — reference build aborted "
                  "(fail-closed security contract refused to run)")
            print(f"  [cluster-level drift] {getattr(e, 'sqlstate', None)}: "
                  f"{str(e).splitlines()[0][:300]}")
            print("  inspect pg_roles for privileged LOGIN roles outside the "
                  "documented contract (MIGRATION_REQUIREMENTS §2b)")
            if args.json:
                with open(args.json, "w") as f:
                    json.dump({"result": "FAIL",
                               "cluster_drift": str(e)[:1000]}, f, indent=1)
            return 1

    tgt_conn = psycopg.connect(args.target)
    ref_conn = psycopg.connect(ref_dsn)
    try:
        tgt = snapshot(tgt_conn)
        ref = snapshot(ref_conn)
        spec33 = check_spec33(tgt_conn)
    finally:
        tgt_conn.close()
        ref_conn.close()
        if cleanup:
            cleanup()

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
