#!/usr/bin/env python3
"""PG16/PG17 integration tests for the OFQ-1 role and journal bootstrap.

Only accepts the socket-only disposable cluster created by the reviewed
W-2.1.1a matrix driver. Creates a uniquely named throwaway database, runs the
checked-in cluster/database bootstrap SQL verbatim, tests runner denials, and
drops only resources bearing this run's ownership marker.
"""
from __future__ import annotations

import argparse
from pathlib import Path
import sys
import uuid

import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from tac_rotation_tests import validate_owned_cluster
from ofq1_corrective_wave import RUNNER_VERSION

ROLE_BOOTSTRAP = HERE / "ofq1_runner_role_bootstrap.sql"
DB_BOOTSTRAP = HERE / "ofq1_corrective_journal_bootstrap.sql"
ROUTINE_INSTALL = HERE / "ofq1_corrective_routine_install.sql"
ROLE_COMMENT = "Var3-Qwen OFQ1 runner role bootstrap v1"


class Checks:
    def __init__(self) -> None:
        self.passed = 0
        self.failed = 0

    def check(self, name: str, ok: bool) -> None:
        if ok:
            self.passed += 1
            print(f"[PASS] {name}", flush=True)
        else:
            self.failed += 1
            print(f"[FAIL] {name}", flush=True)


def expect_denied(conn: psycopg.Connection, name: str, statement: str) -> bool:
    try:
        conn.execute(statement)
        print(f"[FAIL] runner denied: {name} (statement unexpectedly succeeded)", flush=True)
        return False
    except psycopg.errors.InsufficientPrivilege:
        print(f"[PASS] runner denied: {name}", flush=True)
        return True



def expect_sqlstate(conn: psycopg.Connection, name: str, statement: str, sqlstate: str) -> bool:
    try:
        conn.execute(statement)
        print(f"[FAIL] expected SQLSTATE {sqlstate}: {name} (statement unexpectedly succeeded)", flush=True)
        return False
    except psycopg.Error as exc:
        actual = exc.sqlstate
        if actual == sqlstate:
            print(f"[PASS] expected SQLSTATE {sqlstate}: {name}", flush=True)
            return True
        print(f"[FAIL] expected SQLSTATE {sqlstate}: {name} (got {actual})", flush=True)
        return False


def run_suite(dsn: str, label: str, run_id: str, expected_root: Path) -> int:
    checks = Checks()
    _, detected_label = validate_owned_cluster(dsn, run_id, expected_root)
    if label != detected_label:
        raise RuntimeError("caller PostgreSQL label does not match server version")

    role_sql = ROLE_BOOTSTRAP.read_text(encoding="utf-8")
    db_sql = DB_BOOTSTRAP.read_text(encoding="utf-8")
    routine_sql = ROUTINE_INSTALL.read_text(encoding="utf-8")
    if not role_sql.strip() or not db_sql.strip() or not routine_sql.strip():
        raise RuntimeError("bootstrap SQL artifact is empty")

    dbname = f"ofq1boot_{run_id.replace('-', '')[:12]}_{label.lower()}"
    db_comment = f"Var3-Qwen OFQ1 bootstrap test run {run_id}"
    created_db = False
    created_role = False
    created_migrator = False
    target_dsn = make_conninfo(dsn, dbname=dbname)

    try:
        with psycopg.connect(dsn, autocommit=True) as admin:
            existing = admin.execute(
                "SELECT 1 FROM pg_catalog.pg_database WHERE datname=%s", (dbname,)
            ).fetchone()
            if existing:
                raise RuntimeError("unique bootstrap test database already exists; refusing to adopt")
            role = admin.execute(
                "SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='ofq1_runner'"
            ).fetchone()
            if role:
                raise RuntimeError("ofq1_runner already exists before test; refusing to adopt")
            migrator = admin.execute(
                "SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='aiws_migrator'"
            ).fetchone()
            if migrator:
                raise RuntimeError("aiws_migrator already exists in disposable cluster; refusing to adopt")

            admin.execute(role_sql)
            created_role = True
            # This isolated cluster has not run the W-1 migration bootstrap.
            # Create only the minimal NOLOGIN owner fixture needed to exercise
            # the real W-1 ownership contract; never do this on a user target.
            admin.execute(
                "CREATE ROLE aiws_migrator NOLOGIN NOSUPERUSER NOCREATEDB "
                "NOCREATEROLE NOREPLICATION NOBYPASSRLS"
            )
            created_migrator = True
            admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(dbname)))
            created_db = True
            admin.execute(
                sql.SQL("COMMENT ON DATABASE {} IS {}").format(
                    sql.Identifier(dbname), sql.Literal(db_comment)
                )
            )

        with psycopg.connect(target_dsn, autocommit=True) as target:
            # Reproduce the accepted W-1 ownership contract without touching
            # any shared database or changing the W-1 migration artifacts.
            migrator_state = target.execute(
                "SELECT rolcanlogin, rolinherit, rolsuper, rolcreatedb, "
                "rolcreaterole, rolreplication, rolbypassrls "
                "FROM pg_catalog.pg_roles WHERE rolname='aiws_migrator'"
            ).fetchone()
            checks.check("W-1 migrator fixture remains NOLOGIN and non-privileged",
                         migrator_state == (False, True, False, False, False, False, False))
            migrator_memberships = target.execute(
                "SELECT count(*) FROM pg_catalog.pg_auth_members "
                "WHERE roleid=(SELECT oid FROM pg_catalog.pg_roles "
                "WHERE rolname='aiws_migrator') OR member=(SELECT oid "
                "FROM pg_catalog.pg_roles WHERE rolname='aiws_migrator')"
            ).fetchone()[0]
            checks.check("W-1 migrator fixture has no memberships and no members",
                         migrator_memberships == 0)

            target.execute("CREATE SCHEMA app AUTHORIZATION aiws_migrator")
            target.execute("SET ROLE aiws_migrator")
            target.execute(
                "CREATE TABLE app.actor_context_keys ("
                "key_id text PRIMARY KEY, enabled boolean NOT NULL DEFAULT true, "
                "retired_at timestamptz)"
            )
            target.execute("RESET ROLE")
            target.execute(db_sql)
            target.execute(routine_sql)
            checks.check(
                "SQL installer runner version matches Python implementation",
                f"'{RUNNER_VERSION}', p_evidence_ref" in routine_sql,
            )

            owners = target.execute(
                "SELECT pg_catalog.pg_get_userbyid(n.nspowner), "
                "(SELECT pg_catalog.pg_get_userbyid(c.relowner) "
                " FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace ns "
                " ON ns.oid=c.relnamespace WHERE ns.nspname='ops' "
                " AND c.relname='corrective_wave_journal') "
                "FROM pg_catalog.pg_namespace n WHERE n.nspname='ops'"
            ).fetchone()
            checks.check("schema and journal are owned by aiws_migrator",
                         owners == ("aiws_migrator", "aiws_migrator"))

            role_state = target.execute(
                "SELECT rolcanlogin, rolinherit, rolsuper, rolcreatedb, "
                "rolcreaterole, rolreplication, rolbypassrls, "
                "pg_catalog.shobj_description(oid,'pg_authid') "
                "FROM pg_catalog.pg_authid WHERE rolname='ofq1_runner'"
            ).fetchone()
            checks.check("runner role has exact non-privileged LOGIN attributes and provenance",
                         role_state == (True, False, False, False, False, False, False, ROLE_COMMENT))

            memberships = target.execute(
                "SELECT count(*) FROM pg_catalog.pg_auth_members am "
                "JOIN pg_catalog.pg_authid r ON r.oid=am.member "
                "WHERE r.rolname='ofq1_runner'"
            ).fetchone()[0]
            memberships_as_parent = target.execute(
                "SELECT count(*) FROM pg_catalog.pg_auth_members am "
                "JOIN pg_catalog.pg_authid r ON r.oid=am.roleid "
                "WHERE r.rolname='ofq1_runner'"
            ).fetchone()[0]
            checks.check("runner has no memberships and no members",
                         memberships == 0 and memberships_as_parent == 0)

            privileges = target.execute(
                "SELECT has_schema_privilege('ofq1_runner','ops','USAGE'), "
                "has_schema_privilege('ofq1_runner','ops','CREATE'), "
                "coalesce((SELECT bool_or(has_table_privilege('ofq1_runner',"
                "'ops.corrective_wave_journal',p.privilege_name)) FROM unnest(ARRAY["
                "'SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'"
                "]) AS p(privilege_name)),false), "
                "coalesce((SELECT bool_or(has_table_privilege('ofq1_runner',"
                "'app.actor_context_keys',p.privilege_name)) FROM unnest(ARRAY["
                "'SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'"
                "]) AS p(privilege_name)),false)"
            ).fetchone()
            checks.check("runner has only ops USAGE and no table or CREATE privilege",
                         privileges == (True, False, False, False))

            # A superuser test connection changes session authorization to
            # exercise the actual runner privilege boundary, not just catalog
            # assertions. Each statement is autocommitted independently.
            with psycopg.connect(target_dsn, autocommit=True) as runner_session:
                runner_session.execute("SET SESSION AUTHORIZATION ofq1_runner")
                identity = runner_session.execute(
                    "SELECT session_user, current_user"
                ).fetchone()
                checks.check("session authorization accurately represents runner",
                             identity == ("ofq1_runner", "ofq1_runner"))
                checks.check("runner cannot SET ROLE aiws_migrator",
                             expect_denied(runner_session, "SET ROLE aiws_migrator",
                                           "SET ROLE aiws_migrator"))
                checks.check("runner cannot create index on TAC table",
                             expect_denied(runner_session, "CREATE INDEX on app.actor_context_keys",
                                           "CREATE INDEX ofq1_runner_forbidden_idx "
                                           "ON app.actor_context_keys (enabled)"))
                checks.check("runner cannot read corrective journal",
                             expect_denied(runner_session, "SELECT journal",
                                           "SELECT * FROM ops.corrective_wave_journal"))
                checks.check("runner cannot insert corrective journal",
                             expect_denied(runner_session, "INSERT journal",
                                           "INSERT INTO ops.corrective_wave_journal "
                                           "(target_identity,operation_id,operation_version,"
                                           "checksum_algorithm,checksum,outcome,started_at,"
                                           "completed_at,session_user_name,current_user_name,"
                                           "runner_version,correlation_id) VALUES "
                                           "('x','x','1','sha256','x','SUCCEEDED',now(),now(),"
                                           "'x','x','x','x')"))
                checks.check("runner cannot create objects in ops",
                             expect_denied(runner_session, "CREATE TABLE in ops",
                                           "CREATE TABLE ops.runner_forbidden(id integer)"))

                # Temporarily grant EXECUTE only inside this disposable test
                # database to prove the function's definer context. The grant
                # is revoked before cleanup and is never part of installation.
                target.execute(
                    "INSERT INTO app.actor_context_keys(key_id,enabled,retired_at) "
                    "VALUES ('ofq1-bootstrap-fixture-key',true,NULL)"
                )
                target.execute(
                    "GRANT EXECUTE ON FUNCTION ops.apply_ofq1_corrective_wave(text,uuid,text) "
                    "TO ofq1_runner"
                )

                # Runtime guard regression: later PUBLIC EXECUTE grants on this
                # SECURITY DEFINER function must be detected from inside it.
                target.execute(
                    "GRANT EXECUTE ON FUNCTION ops.apply_ofq1_corrective_wave(text,uuid,text) TO PUBLIC"
                )
                checks.check(
                    "routine rejects its own PUBLIC EXECUTE ACL drift",
                    expect_sqlstate(
                        runner_session, "routine function ACL drift",
                        "SELECT ops.apply_ofq1_corrective_wave("
                        "'ci-function-acl-" + run_id.replace("-", "")[:12] +
                        "',gen_random_uuid(),'ci-function-acl')",
                        "42501",
                    ),
                )
                target.execute(
                    "REVOKE EXECUTE ON FUNCTION ops.apply_ofq1_corrective_wave(text,uuid,text) FROM PUBLIC"
                )

                # Runtime guard regression: a column-only ACL must be rejected
                # even though table-level ACLs remain unchanged.
                target.execute(
                    "GRANT SELECT(enabled) ON TABLE app.actor_context_keys TO ofq1_runner"
                )
                checks.check(
                    "routine rejects target column-level ACL drift",
                    expect_denied(
                        runner_session, "routine rejects column-level ACL drift",
                        "SELECT ops.apply_ofq1_corrective_wave("
                        "'ci-column-acl-" + run_id.replace("-", "")[:12] +
                        "',gen_random_uuid(),'ci-column-acl')"
                    )
                )
                target.execute(
                    "REVOKE SELECT(enabled) ON TABLE app.actor_context_keys FROM ofq1_runner"
                )

                # Runtime guard regression: relation-level ACL drift must be
                # rejected before the routine can create the target index.
                target.execute(
                    "GRANT SELECT ON TABLE app.actor_context_keys TO ofq1_runner"
                )
                checks.check(
                    "routine rejects target table-level ACL drift",
                    expect_sqlstate(
                        runner_session, "target table ACL drift",
                        "SELECT ops.apply_ofq1_corrective_wave("
                        "'ci-table-acl-" + run_id.replace("-", "")[:12] +
                        "',gen_random_uuid(),'ci-table-acl')",
                        "42501",
                    )
                )
                target.execute(
                    "REVOKE SELECT ON TABLE app.actor_context_keys FROM ofq1_runner"
                )

                target.execute(
                    "GRANT SELECT ON TABLE ops.corrective_wave_journal TO ofq1_runner"
                )
                checks.check(
                    "routine rejects journal table-level ACL drift",
                    expect_sqlstate(
                        runner_session, "journal table ACL drift",
                        "SELECT ops.apply_ofq1_corrective_wave("
                        "'ci-journal-acl-" + run_id.replace("-", "")[:12] +
                        "',gen_random_uuid(),'ci-journal-acl')",
                        "42501",
                    )
                )
                target.execute(
                    "REVOKE SELECT ON TABLE ops.corrective_wave_journal FROM ofq1_runner"
                )

                target.execute("GRANT CREATE ON SCHEMA ops TO ofq1_runner")
                checks.check(
                    "routine rejects ops schema CREATE privilege drift",
                    expect_sqlstate(
                        runner_session, "ops schema CREATE drift",
                        "SELECT ops.apply_ofq1_corrective_wave("
                        "'ci-schema-acl-" + run_id.replace("-", "")[:12] +
                        "',gen_random_uuid(),'ci-schema-acl')",
                        "42501",
                    )
                )
                target.execute("REVOKE CREATE ON SCHEMA ops FROM ofq1_runner")

                acl_drift_index = target.execute(
                    "SELECT 1 FROM pg_catalog.pg_class i "
                    "JOIN pg_catalog.pg_namespace n ON n.oid=i.relnamespace "
                    "WHERE n.nspname='app' "
                    "AND i.relname='uq_actor_context_keys_single_active'"
                ).fetchone()
                acl_drift_journal_rows = target.execute(
                    "SELECT count(*) FROM ops.corrective_wave_journal "
                    "WHERE target_identity LIKE 'ci-%-acl-%'"
                ).fetchone()[0]
                checks.check(
                    "ACL drift denials leave no index or journal mutation",
                    acl_drift_index is None and acl_drift_journal_rows == 0,
                )

                # Runtime guard regression: membership added after bootstrap
                # must be detected inside the SECURITY DEFINER routine.
                target.execute("GRANT aiws_migrator TO ofq1_runner")
                checks.check(
                    "routine rejects runner membership drift",
                    expect_denied(
                        runner_session, "routine rejects runner membership drift",
                        "SELECT ops.apply_ofq1_corrective_wave("
                        "'ci-membership-" + run_id.replace("-", "")[:12] +
                        "',gen_random_uuid(),'ci-membership')"
                    )
                )
                target.execute("REVOKE aiws_migrator FROM ofq1_runner")

                # Malformed operation identity must fail before any mutation.
                checks.check(
                    "routine rejects malformed target identity",
                    expect_sqlstate(
                        runner_session, "malformed target identity",
                        "SELECT ops.apply_ofq1_corrective_wave('bad target',gen_random_uuid(),'evidence')",
                        "22023",
                    ),
                )

                # Hostile caller search_path and temporary shadow objects must
                # not redirect SECURITY DEFINER reads/writes away from app/ops.
                runner_session.execute("CREATE TEMP TABLE actor_context_keys(id integer)")
                runner_session.execute("CREATE TEMP TABLE corrective_wave_journal(id integer)")
                runner_session.execute("SET search_path = pg_temp, public")
                # Force the journal write to fail after the routine attempts
                # its DDL. PostgreSQL must roll back both effects atomically.
                target.execute(
                    "ALTER TABLE ops.corrective_wave_journal "
                    "ADD CONSTRAINT ofq1_test_force_journal_rollback "
                    "CHECK (outcome <> 'SUCCEEDED') NOT VALID"
                )
                checks.check(
                    "journal failure aborts the routine transaction",
                    expect_sqlstate(
                        runner_session, "forced journal constraint failure",
                        "SELECT ops.apply_ofq1_corrective_wave("
                        "'ci-rollback-" + run_id.replace("-", "")[:12] +
                        "',gen_random_uuid(),'ci-atomic-rollback')",
                        "23514",
                    ),
                )
                index_after_rollback = target.execute(
                    "SELECT 1 FROM pg_catalog.pg_class i "
                    "JOIN pg_catalog.pg_namespace n ON n.oid=i.relnamespace "
                    "WHERE n.nspname='app' "
                    "AND i.relname='uq_actor_context_keys_single_active'"
                ).fetchone()
                rollback_journal_rows = target.execute(
                    "SELECT count(*) FROM ops.corrective_wave_journal "
                    "WHERE target_identity LIKE 'ci-rollback-%'"
                ).fetchone()[0]
                checks.check(
                    "failed journal insert rolls back DDL and leaves no journal row",
                    index_after_rollback is None and rollback_journal_rows == 0,
                )
                target.execute(
                    "ALTER TABLE ops.corrective_wave_journal "
                    "DROP CONSTRAINT ofq1_test_force_journal_rollback"
                )

                operation_id = str(uuid.uuid4())
                applied = runner_session.execute(
                    "SELECT ops.apply_ofq1_corrective_wave(%s,%s::uuid,%s)",
                    ("ci-" + run_id.replace("-", "")[:16], operation_id, "ci-evidence:" + run_id),
                ).fetchone()[0]
                checks.check(
                    "routine ignores hostile search_path and temporary shadow tables",
                    applied.get("status") == "APPLIED",
                )
                runner_session.execute("RESET search_path")
                checks.check("runner can execute only the fixed SECURITY DEFINER operation",
                             applied.get("status") == "APPLIED"
                             and applied.get("active_key_count") == 1
                             and applied.get("correlation_id") == operation_id)
                version_row = target.execute(
                    "SELECT runner_version FROM ops.corrective_wave_journal WHERE correlation_id=%s",
                    (operation_id,),
                ).fetchone()
                checks.check("journal records the canonical runner version",
                             version_row == (RUNNER_VERSION,))
                identity_row = target.execute(
                    "SELECT session_user_name,current_user_name FROM ops.corrective_wave_journal "
                    "WHERE correlation_id=%s", (operation_id,)
                ).fetchone()
                checks.check("journal records authenticated runner and definer owner",
                             identity_row == ("ofq1_runner", "aiws_migrator"))

                # A row lock from another session conflicts with the routine's
                # SHARE ROW EXCLUSIVE lock. The fixed timeout must stop safely.
                target.execute("BEGIN")
                target.execute("LOCK TABLE app.actor_context_keys IN ROW EXCLUSIVE MODE")
                checks.check(
                    "routine fails closed on lock timeout",
                    expect_sqlstate(
                        runner_session, "lock timeout",
                        "SELECT ops.apply_ofq1_corrective_wave("
                        "'ci-lock-" + run_id.replace("-", "")[:12] +
                        "',gen_random_uuid(),'ci-lock-timeout')",
                        "55P03",
                    ),
                )
                target.execute("ROLLBACK")
                repeated = runner_session.execute(
                    "SELECT ops.apply_ofq1_corrective_wave(%s,%s::uuid,%s)",
                    ("ci-" + run_id.replace("-", "")[:16], operation_id, "ci-evidence:" + run_id),
                ).fetchone()[0]
                checks.check("routine idempotency requires matching index and journal",
                             repeated.get("status") == "ALREADY_APPLIED")
                checks.check("runner still cannot execute arbitrary DDL after routine call",
                             expect_denied(runner_session, "CREATE TABLE after routine call",
                                           "CREATE TABLE ops.runner_forbidden_after(id integer)"))
                target.execute(
                    "REVOKE EXECUTE ON FUNCTION ops.apply_ofq1_corrective_wave(text,uuid,text) "
                    "FROM ofq1_runner"
                )
                checks.check("routine EXECUTE is revoked again after isolated test",
                             not target.execute(
                                 "SELECT has_function_privilege('ofq1_runner',"
                                 "'ops.apply_ofq1_corrective_wave(text,uuid,text)','EXECUTE')"
                             ).fetchone()[0])

            # The exact checked-in bootstrap must refuse re-execution and
            # preserve the installed object. This tests no silent adoption.
            refused = False
            with psycopg.connect(target_dsn, autocommit=True) as second_admin:
                try:
                    second_admin.execute(db_sql)
                except psycopg.Error:
                    refused = True
            checks.check("database bootstrap refuses to adopt existing ops schema", refused)

        print(f"{label} OFQ-1 bootstrap contract: {checks.passed} PASS / {checks.failed} FAIL",
              flush=True)
        return 1 if checks.failed else 0
    finally:
        if created_db:
            with psycopg.connect(dsn, autocommit=True) as admin:
                marker = admin.execute(
                    "SELECT shobj_description(oid,'pg_database') "
                    "FROM pg_catalog.pg_database WHERE datname=%s", (dbname,)
                ).fetchone()
                if marker and marker[0] == db_comment:
                    admin.execute(
                        sql.SQL("DROP DATABASE {} WITH (FORCE)").format(sql.Identifier(dbname))
                    )
                else:
                    print("[WARN] bootstrap test database ownership marker mismatch; retained",
                          file=sys.stderr)
        if created_role or created_migrator:
            with psycopg.connect(dsn, autocommit=True) as admin:
                if created_role:
                    role_comment = admin.execute(
                        "SELECT pg_catalog.shobj_description(oid,'pg_authid') "
                        "FROM pg_catalog.pg_authid WHERE rolname='ofq1_runner'"
                    ).fetchone()
                    if role_comment and role_comment[0] == ROLE_COMMENT:
                        admin.execute("DROP ROLE ofq1_runner")
                    else:
                        print("[WARN] runner role ownership marker mismatch; retained",
                              file=sys.stderr)
                if created_migrator:
                    migrator_state = admin.execute(
                        "SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, "
                        "rolreplication, rolbypassrls FROM pg_catalog.pg_roles "
                        "WHERE rolname='aiws_migrator'"
                    ).fetchone()
                    if migrator_state == (False, False, False, False, False, False):
                        admin.execute("DROP ROLE aiws_migrator")
                    else:
                        print("[WARN] aiws_migrator fixture state mismatch; retained",
                              file=sys.stderr)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dsn")
    parser.add_argument("--label", choices=("PG16", "PG17"))
    parser.add_argument("--run-id")
    parser.add_argument("--expected-data-root")
    parser.add_argument("--selftest-guard", action="store_true")
    args = parser.parse_args()

    if args.selftest_guard:
        for path in (ROLE_BOOTSTRAP, DB_BOOTSTRAP, ROUTINE_INSTALL):
            text = path.read_text(encoding="utf-8")
            if not text.strip() or "COMMIT;" not in text or "BEGIN;" not in text:
                raise SystemExit(f"bootstrap artifact missing transaction envelope: {path.name}")
        routine = ROUTINE_INSTALL.read_text(encoding="utf-8")
        required = (
            "SECURITY DEFINER",
            "SET search_path = pg_catalog",
            "session_user <> 'ofq1_runner'",
            "current_user <> 'aiws_migrator'",
            "REVOKE ALL ON FUNCTION",
            "runner EXECUTE must remain withheld",
            "coalesce(min(am.amname::text), '')",
            "coalesce(min(opc.opcname::text), '')",
            "v_index_access_method IS NOT DISTINCT FROM 'btree'",
            "v_index_opclass IS NOT DISTINCT FROM 'bool_ops'",
            "pg_catalog.pg_auth_members",
            "runner role attributes or membership drift detected",
            "unexpected column-level ACL entries",
            "unexpected table-level ACL entries",
            "ops schema ACL drift detected",
            "routine owner/ACL/SECURITY DEFINER/search_path drift detected",
        )
        if any(token not in routine for token in required):
            raise SystemExit("OFQ-1 routine missing a required Model B fail-closed guard")
        if "GRANT EXECUTE ON FUNCTION ops.apply_ofq1_corrective_wave" in routine:
            raise SystemExit("OFQ-1 installer must not grant runner EXECUTE before external gates")
        print("OFQ-1 bootstrap and Model B routine static guards: PASS")
        return 0

    if not all((args.dsn, args.label, args.run_id, args.expected_data_root)):
        parser.error("--dsn, --label, --run-id and --expected-data-root are required")
    return run_suite(args.dsn, args.label, args.run_id, Path(args.expected_data_root).resolve())


if __name__ == "__main__":
    sys.exit(main())
