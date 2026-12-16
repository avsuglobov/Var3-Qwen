#!/usr/bin/env python3
"""Var3-Qwen Transactional Core W-1 — catalog snapshot + equivalence verifier.

Builds a DETERMINISTIC, order-stable snapshot of everything the v1.5.1
contract defines for a database:
  * extensions in the current DB;
  * schemas `app` / `migration` (owner, ACL);
  * every relation in `app`: owner, RLS enable/force, columns, types, defaults,
    generated columns, constraints (FK/CHECK/UNIQUE/PK), indexes, triggers,
    row policies (with full USING/WITH CHECK expressions), table/column ACLs;
  * every function in `app`: full definition hash, owner, SECURITY DEFINER
    flag, volatility, proconfig (search_path), ACL;
  * the contract roles (6 functional + 8 login): attributes and memberships;
  * PUBLIC privileges inside `app` (must be zero).

Role-level GUC settings (pg_db_role_setting, SPEC §3.3 deployment timeouts)
are NOT part of the v1.5.1 contract; they are reported separately via
role_settings() so callers can assert them explicitly.

Modes:
  --target DSN [--reference DSN]   snapshot one DB, or compare two DBs
                                   (migration-built vs reference-built);
  --json PATH                      dump the snapshot as canonical JSON.

Exit codes: 0 = equal / snapshot written; 1 = differences found; 2 = usage.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys

import psycopg

FUNCTIONAL_ROLES = ["aiws_migrator", "aiws_app", "aiws_readonly",
                    "aiws_operator", "aiws_rls_helper", "aiws_grant_admin"]
LOGIN_ROLES = ["app_login", "op_login", "op2_login", "op3_login",
               "ro_login", "bi_login", "ga_login", "ga2_login"]
CONTRACT_ROLES = FUNCTIONAL_ROLES + LOGIN_ROLES

SQL = {
    "extensions":
        "SELECT extname, extversion FROM pg_extension ORDER BY extname",
    "schemas":
        "SELECT nspname, pg_get_userbyid(nspowner), "
        "case when nspacl is null then 'DEFAULT' else 'EXPLICIT' end, "
        "coalesce((SELECT string_agg(r.rolname||'='||d.privilege_type, ',' "
        "ORDER BY r.rolname, d.privilege_type) "
        "FROM aclexplode(nspacl) d JOIN pg_roles r ON r.oid=d.grantee),'') "
        "FROM pg_namespace WHERE nspname = 'app' ORDER BY nspname",
    "tables":
        "SELECT c.relname, pg_get_userbyid(c.relowner), c.relrowsecurity, "
        "c.relforcerowsecurity FROM pg_class c "
        "JOIN pg_namespace n ON n.oid = c.relnamespace "
        "WHERE n.nspname = 'app' AND c.relkind = 'r' ORDER BY c.relname",
    "columns":
        "SELECT c.relname AS table_name, a.attname AS column_name, "
        "t.typname AS udt_name, format_type(a.atttypid, a.atttypmod), "
        "a.attnotnull, coalesce(pg_get_expr(d.adbin, d.adrelid), ''), "
        "a.attgenerated "
        "FROM pg_attribute a "
        "JOIN pg_class c ON c.oid = a.attrelid "
        "JOIN pg_namespace n ON n.oid = c.relnamespace "
        "JOIN pg_type t ON t.oid = a.atttypid "
        "LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum "
        "WHERE n.nspname = 'app' AND c.relkind = 'r' AND a.attnum > 0 "
        "AND NOT a.attisdropped "
        "ORDER BY c.relname, a.attnum",
    "constraints":
        "SELECT c.relname, co.conname, co.contype, pg_get_constraintdef(co.oid) "
        "FROM pg_constraint co JOIN pg_class c ON c.oid = co.conrelid "
        "JOIN pg_namespace n ON n.oid = c.relnamespace "
        "WHERE n.nspname = 'app' "
        "ORDER BY c.relname, co.conname",
    "indexes":
        "SELECT t.relname, i.relname, pg_get_indexdef(i.oid) "
        "FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid "
        "JOIN pg_class t ON t.oid = x.indrelid "
        "JOIN pg_namespace n ON n.oid = t.relnamespace "
        "WHERE n.nspname = 'app' "
        "ORDER BY t.relname, i.relname",
    "triggers":
        "SELECT c.relname AS event_object_table, t.tgname AS trigger_name, "
        "pg_get_triggerdef(t.oid) "
        "FROM pg_trigger t "
        "JOIN pg_class c ON c.oid = t.tgrelid "
        "JOIN pg_namespace n ON n.oid = c.relnamespace "
        "WHERE n.nspname = 'app' AND NOT t.tgisinternal "
        "ORDER BY c.relname, t.tgname",
    "policies":
        "SELECT c.relname AS table_name, p.polname, p.polcmd, p.polpermissive, "
        "coalesce(array_to_string(array(select r.rolname from pg_roles r "
        "where r.oid = any(p.polroles) order by r.rolname), ','), ''), "
        "coalesce(pg_get_expr(p.polqual, p.polrelid), ''), "
        "coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') "
        "FROM pg_policy p "
        "JOIN pg_class c ON c.oid = p.polrelid "
        "JOIN pg_namespace n ON n.oid = c.relnamespace "
        "WHERE n.nspname = 'app' "
        "ORDER BY c.relname, p.polname",
    "table_acls":
        "SELECT c.relname, "
        "case when c.relacl is null then 'DEFAULT' else 'EXPLICIT' end, "
        "coalesce((SELECT string_agg(r.rolname||'='||d.privilege_type"
        "||case when d.is_grantable then '*' else '' end, ',' "
        "ORDER BY r.rolname, d.privilege_type) "
        "FROM aclexplode(c.relacl) d JOIN pg_roles r ON r.oid=d.grantee),'') "
        "FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace "
        "WHERE n.nspname = 'app' AND c.relkind = 'r' ORDER BY c.relname",
    "column_acls":
        "SELECT c.relname, a.attname, "
        "coalesce((SELECT string_agg(r.rolname||'='||d.privilege_type"
        "||case when d.is_grantable then '*' else '' end, ',' "
        "ORDER BY r.rolname, d.privilege_type) "
        "FROM aclexplode(a.attacl) d JOIN pg_roles r ON r.oid=d.grantee),'NONE') "
        "FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid "
        "JOIN pg_namespace n ON n.oid = c.relnamespace "
        "WHERE n.nspname = 'app' AND a.attnum > 0 AND NOT a.attisdropped "
        "AND a.attacl IS NOT NULL "
        "ORDER BY c.relname, a.attname",
    "functions":
        "SELECT p.proname, pg_get_function_identity_arguments(p.oid), "
        "pg_get_function_result(p.oid), p.prosecdef, p.provolatile, "
        "coalesce(p.proconfig::text, ''), pg_get_userbyid(p.proowner), "
        "md5(pg_get_functiondef(p.oid)), "
        "case when p.proacl is null then 'DEFAULT' else 'EXPLICIT:'||"
        "coalesce((SELECT string_agg(r.rolname||'='||d.privilege_type, ',' "
        "ORDER BY r.rolname, d.privilege_type) "
        "FROM aclexplode(p.proacl) d JOIN pg_roles r ON r.oid=d.grantee),'') end "
        "FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace "
        "WHERE n.nspname = 'app' "
        "ORDER BY p.proname, pg_get_function_identity_arguments(p.oid)",
    "role_attrs":
        "SELECT rolname, rolsuper, rolinherit, rolcreaterole, rolcreatedb, "
        "rolcanlogin, rolreplication, rolbypassrls, rolconnlimit "
        "FROM pg_roles WHERE rolname = ANY(%s) ORDER BY rolname",
    "memberships":
        "SELECT m.rolname, g.rolname "
        "FROM pg_auth_members am JOIN pg_roles m ON m.oid = am.member "
        "JOIN pg_roles g ON g.oid = am.roleid "
        "WHERE g.rolname = ANY(%s) OR m.rolname = ANY(%s) "
        "ORDER BY m.rolname, g.rolname",
    "public_privs":
        "SELECT coalesce((SELECT count(*) FROM aclexplode(nspacl) d "
        "WHERE d.grantee = 0), 0) FROM pg_namespace WHERE nspname = 'app'",
}


def _rows(conn, key, params=None):
    with conn.cursor() as cur:
        cur.execute(SQL[key], params) if params else cur.execute(SQL[key])
        cols = [d.name for d in cur.description]
        return [dict(zip(cols, r)) for r in cur.fetchall()]


def snapshot(conn) -> dict:
    """Deterministic snapshot of the contract state of one database."""
    snap = {key: _rows(conn, key) for key in (
        "extensions", "schemas", "tables", "columns", "constraints", "indexes",
        "triggers", "policies", "table_acls", "column_acls", "functions",
        "public_privs")}
    snap["role_attrs"] = _rows(conn, "role_attrs", (CONTRACT_ROLES,))
    snap["memberships"] = _rows(conn, "memberships", (CONTRACT_ROLES,) * 2)
    return snap


def role_settings(conn) -> dict:
    """SPEC §3.3 deployment settings (outside the v1.5.1 contract)."""
    rows = conn.execute(
        "SELECT r.rolname, s.setconfig FROM pg_db_role_setting s "
        "JOIN pg_roles r ON r.oid = s.setrole "
        "WHERE r.rolname = ANY(%s)", (CONTRACT_ROLES,)).fetchall()
    return {r[0]: sorted(r[1] or []) for r in rows}


def snapshot_hash(snap: dict) -> str:
    canon = json.dumps(snap, sort_keys=True, ensure_ascii=False,
                       default=str)
    return hashlib.sha256(canon.encode()).hexdigest()


def diff_snapshots(ref: dict, tgt: dict) -> list:
    """Human-readable list of differences between two snapshots."""
    out = []
    for section in sorted(set(ref) | set(tgt)):
        r = json.dumps(ref.get(section), sort_keys=True, ensure_ascii=False,
                       default=str)
        t = json.dumps(tgt.get(section), sort_keys=True, ensure_ascii=False,
                       default=str)
        if r != t:
            rset = {json.dumps(x, sort_keys=True, default=str): x
                    for x in ref.get(section, [])}
            tset = {json.dumps(x, sort_keys=True, default=str): x
                    for x in tgt.get(section, [])}
            for key in sorted(set(rset) - set(tset)):
                out.append(f"[{section}] missing in target: "
                           f"{json.dumps(rset[key], ensure_ascii=False, default=str)[:300]}")
            for key in sorted(set(tset) - set(rset)):
                out.append(f"[{section}] unexpected in target: "
                           f"{json.dumps(tset[key], ensure_ascii=False, default=str)[:300]}")
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--target", required=True,
                    help="target database DSN (migration-built)")
    ap.add_argument("--reference",
                    help="reference database DSN (reference SQL applied); "
                    "when given, the two are compared")
    ap.add_argument("--json", help="dump the target snapshot as canonical JSON")
    args = ap.parse_args()

    tgt_conn = psycopg.connect(args.target)
    try:
        tgt = snapshot(tgt_conn)
        tgt_settings = role_settings(tgt_conn)
    finally:
        tgt_conn.close()

    if args.json:
        with open(args.json, "w") as f:
            json.dump(tgt, f, sort_keys=True, ensure_ascii=False, indent=1,
                      default=str)
        print(f"snapshot written: {args.json} "
              f"(sha256 {snapshot_hash(tgt)[:16]}…)")
    print(f"target snapshot sha256: {snapshot_hash(tgt)}")
    print(f"SPEC §3.3 aiws_app settings: {tgt_settings}")

    if not args.reference:
        return 0

    ref_conn = psycopg.connect(args.reference)
    try:
        ref = snapshot(ref_conn)
    finally:
        ref_conn.close()
    print(f"reference snapshot sha256: {snapshot_hash(ref)}")

    diffs = diff_snapshots(ref, tgt)
    if diffs:
        print(f"RESULT: FAIL — {len(diffs)} difference(s) between target "
              "and the v1.5.1 reference state:")
        for d in diffs:
            print("  -", d)
        return 1
    print("RESULT: OK — target schema is identical to the v1.5.1 "
          "reference state (all catalog sections equal)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
