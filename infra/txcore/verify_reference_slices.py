#!/usr/bin/env python3
"""W-1 migration slices vs the v1.5.1 physical reference — generator + verifier.

TC-0102…TC-0107 are VERBATIM slices of `txcore_schema.sql` v1.5.1 (the
immutable physical reference, audit branch `audit/transactional-core-v1.5.1`
@ 7c1d93207b11e5e12555ec23d61a007701f9e8df). TC-0108 is a byte-exact copy of
`txcore_security.sql`. This script has two modes:

  default              verify the committed migration files are literal slices
                       of the reference (byte equality of the DDL regions and
                       sha256 equality for TC-0108);
  --generate <outdir>  (re)generate the migration files from the reference.

Slice map (POSTGRES_MIGRATION_PLAN v1.0.1, phase 01):
  TC-0102 = header (CREATE SCHEMA/EXTENSION + conventions) + GROUP A
  TC-0103 = GROUP B + GROUP J (TAC storage)
  TC-0104 = GROUP C
  TC-0105 = GROUP D
  TC-0106 = GROUP E
  TC-0107 = GROUP F + GROUP G
  TC-0108 = txcore_security.sql (byte-exact copy, no header)

The only reordering versus the reference file is GROUP J (last in the
reference) moving into TC-0103: GROUP J has no dependencies on groups C…G and
no group C…G object references GROUP J, so the resulting catalog state is
identical (proven by the catalog-equivalence check in test_w1.py / verify_schema.py).
"""
import argparse
import hashlib
import os
import re
import subprocess
import sys
import tempfile

REF_BRANCH = os.environ.get("TX_REF_BRANCH", "audit/transactional-core-v1.5.1")
REF_DIR = os.environ.get(
    "TX_REF_DIR", "docs/audits/transactional-core-v1.5.1")
REF_COMMIT = "7c1d93207b11e5e12555ec23d61a007701f9e8df"
HERE = os.path.dirname(os.path.abspath(__file__))

BEGIN_MARKER = "-- ==== VERBATIM v1.5.1 SLICE BEGIN (do not edit) ===="
END_MARKER = "-- ==== VERBATIM v1.5.1 SLICE END ===="

# group title (as in the file) -> (TC id, file name, short description)
SLICE_MAP = [
    ("A", "TC-0102", "TC-0102-schema-A-identity-tenancy.sql",
     "11 tables: users, tenants, tenant_memberships, workspaces, "
     "workspace_memberships, tenant_control, workspace_control, "
     "operator_accounts, support_grants, analytics_grants, recovery_log "
     "(+ their UNIQUE/CHECK constraints and indexes)"),
    ("B", "TC-0103", "TC-0103-schema-BJ-core-tac.sql",
     "GROUP B (operations, operation_receipts, transactional_inbox, "
     "transactional_outbox, audit_events + guard triggers and indexes) and "
     "GROUP J (actor_context_keys, actor_context_nonces, actor_sessions)"),
    ("C", "TC-0104", "TC-0104-schema-C-business.sql",
     "19 business tables: contacts, agents, leads, lead_events, conversations, "
     "messages, tasks, calendar_events, documents, workflows, workflow_runs, "
     "email_messages, channel_messages, knowledge_sources, supply_requests, "
     "supply_offers, notifications, notification_recipients, workspace_settings "
     "(+ assignee/notification guard triggers)"),
    ("D", "TC-0105", "TC-0105-schema-D-billing-ai.sql",
     "plans, plan_versions, subscriptions, usage_reservations, ai_usage_ledger, "
     "invoices, invoice_status_history, payment_operations (+ usage/ledger guard "
     "triggers)"),
    ("E", "TC-0106", "TC-0106-schema-E-integrations.sql",
     "integration_catalog, integration_versions, tenant_integrations, "
     "secret_references, public_routes, integration_cursors"),
    ("F", "TC-0107", "TC-0107-schema-FG-blobs-projections.sql",
     "GROUP F (blobs, message_attachments, document_attachments, "
     "workspace_snapshots, snapshot_blob_refs) and GROUP G (search_documents, "
     "projection_checkpoints)"),
]

HEADERS = {
    "TC-0102": ("schema-A-identity-tenancy", 2,
                "GROUP A of the reference (preceded by the file header that "
                "creates schema `app` and extension `pgcrypto`)."),
    "TC-0103": ("schema-BJ-core-tac", 3,
                "GROUP B + GROUP J of the reference. GROUP J (TAC storage) is "
                "the last section of the reference file; it is independent of "
                "groups C…G, so moving it here preserves the resulting schema "
                "(POSTGRES_MIGRATION_PLAN v1.0.1, migration TC-0103)."),
    "TC-0104": ("schema-C-business", 4, "GROUP C of the reference."),
    "TC-0105": ("schema-D-billing-ai", 5, "GROUP D of the reference."),
    "TC-0106": ("schema-E-integrations", 6, "GROUP E of the reference."),
    "TC-0107": ("schema-FG-blobs-projections", 7,
                "GROUP F + GROUP G of the reference."),
}


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _repo_root() -> str:
    out = subprocess.run(["git", "rev-parse", "--show-toplevel"],
                         check=True, cwd=HERE, capture_output=True, text=True)
    return out.stdout.strip()


def fetch_reference(workdir: str) -> str:
    """Extract the immutable v1.5.1 reference artifacts by pinned commit SHA."""
    ref = os.environ.get("TXCORE_REF_LOCAL")
    if ref:
        return ref
    root = _repo_root()  # git pathspecs are cwd-relative: run from the top
    # The historical audit branch is intentionally not a runtime dependency:
    # it may be archived/deleted. Fetch the reviewed immutable commit directly.
    subprocess.run(["git", "fetch", "--quiet", "origin", REF_COMMIT],
                   check=True, cwd=root)
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(["git", "archive", "FETCH_HEAD", "--", REF_DIR],
                       check=True, cwd=root, stdout=open(
                           os.path.join(tmp, "tar.out"), "wb"))
        os.makedirs(os.path.join(workdir, "x"), exist_ok=True)
        subprocess.run(["tar", "-x", "-f", os.path.join(tmp, "tar.out"),
                       "-C", os.path.join(workdir, "x")], check=True)
    return os.path.join(workdir, "x", REF_DIR)


def find_group_banners(lines):
    """Map GROUP letter -> banner start line index (0-based)."""
    banners = {}
    for i in range(len(lines) - 1):
        title = lines[i + 1]
        m = re.match(r"-- GROUP ([A-Z])\.", title)
        if m and lines[i].startswith("-- ===="):
            banners.setdefault(m.group(1), i)
    return banners


def build_slices(schema_text: str):
    """Return {tc_id: ddl_bytes} for TC-0102…TC-0107 (byte-exact regions)."""
    raw = schema_text.splitlines(keepends=True)
    banners = find_group_banners(raw)
    missing = {"A", "B", "C", "D", "E", "F", "G", "J"} - set(banners)
    if missing:
        raise SystemExit(f"FATAL: group banners not found in reference: {sorted(missing)}")

    header_end = banners["A"]           # file header: lines [0, banners['A'])
    regions = {"header": (0, header_end)}
    order = ["A", "B", "C", "D", "E", "F", "G", "J"]  # reference order
    for idx, letter in enumerate(order):
        start = banners[letter]
        end = banners[order[idx + 1]] if idx + 1 < len(order) else len(raw)
        regions[letter] = (start, end)

    def region(a, b):
        return "".join(raw[regions[a][0]:regions[b][1]]).encode()

    slices = {
        "TC-0102": region("header", "A"),
        "TC-0103": region("B", "B") + region("J", "J"),
        "TC-0104": region("C", "C"),
        "TC-0105": region("D", "D"),
        "TC-0106": region("E", "E"),
        "TC-0107": region("F", "G"),
    }
    # the slice regions must partition the reference file exactly:
    # header+A | B | C | D | E | F | G | J covers every line once, and
    # B..G stay in reference order.
    covered = (regions["header"][1] - regions["header"][0]) \
        + sum(regions[l][1] - regions[l][0] for l in order)
    assert covered == len(raw), "slice regions do not partition the reference"
    return slices


def make_header(tc_id: str) -> str:
    name, step, note = HEADERS[tc_id]
    group = next(g for g, t, _, _ in SLICE_MAP if t == tc_id)
    desc = next(d for g, t, _, d in SLICE_MAP if t == tc_id)
    return (
        "-- ============================================================================\n"
        f"-- {tc_id} «{name}» — Var3-Qwen Transactional Core, wave W-1\n"
        "-- (Database Foundation). POSTGRES_MIGRATION_PLAN v1.0.1, phase 01, "
        f"step {step}/8.\n"
        "--\n"
        "-- VERBATIM SLICE of Transactional Core Physical Design v1.5.1 "
        "`txcore_schema.sql`\n"
        f"-- ({note})\n"
        f"-- Contents: {desc}.\n"
        "-- The DDL between the slice markers below is byte-identical to the "
        "reference\n"
        "-- artifact (verified by infra/txcore/verify_reference_slices.py "
        "against audit\n"
        f"-- branch {REF_BRANCH} @ {REF_COMMIT}).\n"
        "-- ============================================================================\n"
        "\n"
        f"{BEGIN_MARKER}\n"
    )


def generate(ref_dir: str, outdir: str):
    schema = open(os.path.join(ref_dir, "txcore_schema.sql"), "rb").read()
    security = open(os.path.join(ref_dir, "txcore_security.sql"), "rb").read()
    slices = build_slices(schema.decode())
    os.makedirs(outdir, exist_ok=True)
    for _, tc_id, fname, _d in SLICE_MAP:
        body = make_header(tc_id).encode() + slices[tc_id]
        if not body.endswith(b"\n"):
            body += b"\n"
        body += (END_MARKER + "\n").encode()
        with open(os.path.join(outdir, fname), "wb") as f:
            f.write(body)
        print(f"generated {fname}: {len(body)} bytes, ddl sha256={sha256_bytes(slices[tc_id])[:16]}…")
    # TC-0108: byte-exact copy of the security contract, no header.
    out8 = os.path.join(outdir, "TC-0108-security-layer.sql")
    with open(out8, "wb") as f:
        f.write(security)
    print(f"generated TC-0108-security-layer.sql: {len(security)} bytes, "
          f"sha256={sha256_bytes(security)[:16]}… (byte-exact txcore_security.sql)")


def verify(ref_dir: str, mig_dir: str) -> bool:
    schema = open(os.path.join(ref_dir, "txcore_schema.sql"), "rb").read()
    security = open(os.path.join(ref_dir, "txcore_security.sql"), "rb").read()
    slices = build_slices(schema.decode())
    ok = True
    for _, tc_id, fname, _d in SLICE_MAP:
        path = os.path.join(mig_dir, fname)
        if not os.path.exists(path):
            print(f"FAIL {tc_id}: {fname} missing")
            ok = False
            continue
        text = open(path, "rb").read().decode()
        try:
            begin = text.index(BEGIN_MARKER) + len(BEGIN_MARKER) + 1
            end = text.index(END_MARKER)
        except ValueError:
            print(f"FAIL {tc_id}: slice markers not found in {fname}")
            ok = False
            continue
        ddl = text[begin:end]
        if not ddl.endswith("\n"):
            ddl += "\n"
        if ddl.encode() != slices[tc_id]:
            print(f"FAIL {tc_id}: DDL region is NOT byte-identical to the v1.5.1 reference slice")
            ok = False
        else:
            print(f"OK   {tc_id}: byte-identical v1.5.1 slice "
                  f"({len(slices[tc_id])} bytes, sha256={sha256_bytes(slices[tc_id])[:16]}…)")
    path8 = os.path.join(mig_dir, "TC-0108-security-layer.sql")
    if not os.path.exists(path8):
        print("FAIL TC-0108: file missing")
        ok = False
    else:
        got = open(path8, "rb").read()
        if got != security:
            print(f"FAIL TC-0108: not byte-identical to txcore_security.sql "
                  f"(sha256 {sha256_bytes(got)[:16]}… != {sha256_bytes(security)[:16]}…)")
            ok = False
        else:
            print(f"OK   TC-0108: byte-identical txcore_security.sql copy "
                  f"({len(security)} bytes, sha256={sha256_bytes(security)[:16]}…)")
    return ok


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--generate", metavar="OUTDIR",
                    help="(re)generate TC-0102…TC-0108 into OUTDIR")
    ap.add_argument("--migrations", default=os.path.join(HERE, "migrations"),
                    help="committed migrations dir to verify (default: alongside this script)")
    args = ap.parse_args()

    with tempfile.TemporaryDirectory() as tmp:
        ref_dir = fetch_reference(tmp)
        sums = os.path.join(ref_dir, "SHA256SUMS.txt")
        if os.path.exists(sums):
            subprocess.run(["sha256sum", "-c", "SHA256SUMS.txt"], cwd=ref_dir, check=True)
        if args.generate:
            generate(ref_dir, args.generate)
            return 0
        ok = verify(ref_dir, args.migrations)
    if not ok:
        print("RESULT: FAIL — migrations are not literal v1.5.1 slices")
        return 1
    print("RESULT: OK — all migration files are literal v1.5.1 reference slices")
    return 0


if __name__ == "__main__":
    sys.exit(main())
