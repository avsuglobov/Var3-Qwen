#!/usr/bin/env python3
"""v1.5.1 official clean-run driver (fixes the v1.5 run-isolation and
fail-fast defects).

v1.5 defects closed by this driver:
  * TX_ONLY was never set for run_tests.py, so every harness invocation could
    run BOTH PostgreSQL versions — including a cluster whose cleanliness was
    NOT proven for that run (P0 isolation defect);
  * the driver printed FAIL and continued, exiting 0 at the end (P0
    fail-fast defect);
  * cluster cleaning dropped every non-system database silently, masking
    unknown objects instead of stopping (fail-open defect).

v1.5.1 contract implemented here:
  * one driver invocation targets EXACTLY ONE PostgreSQL version
    (usage: v15_clean_runs.py 16 | 17 | 16:runN | 17:runN);
  * every harness invocation receives TX_ONLY=<ver> plus TX_RUN, TX_OUTDIR,
    TX_P16, TX_P17, TX_PGHOST, TX_PGCTL_<ver>, TX_PGDATA_<ver> explicitly;
  * before each run: the server version is proven, databases / roles /
    tablespaces / extensions are checked against a strict allowlist, ONLY
    objects owned by the test suite are removed, and an unknown object
    stops the whole series with a nonzero exit and its name;
  * after each run: the exit code, the JSON (existence, freshness, parse,
    run_id, run label, version, environment.TX_ONLY, test count, zero FAIL,
    zero FATAL) and the JSON<->log agreement are verified BEFORE any
    cleanup; then the test DB and all suite roles are dropped and their
    absence is proven;
  * old results are archived before every run and the JSON/log mtime is
    checked against the run start, so a stale artifact can never be reused;
  * any problem aborts the driver with a nonzero exit code immediately.

Exit codes: 0 = every requested run clean and fully PASS;
            1 = failure (see the printed evidence); 2 = usage error.
"""
import datetime as _dt
import glob as _glob
import json
import os
import re
import shutil
import subprocess
import sys
import time

import psycopg

HERE = os.path.dirname(os.path.abspath(__file__))   # the kit directory itself
SRC = HERE                                          # run_tests.py lives next to this script
PGHOST = os.environ.get("TX_PGHOST", "/tmp/pgrun15")
PORTS = {16: int(os.environ.get("TX_P16", 54316)),
         17: int(os.environ.get("TX_P17", 54317))}
OUTDIR = os.environ.get("TX_OUTDIR", "/home/z/my-project/work/v151/out")
EXPECT_TOTAL = 264                                  # v1.5.1 matrix (263 of v1.5 + LR-17)
EXPECT_PG = {16: "PostgreSQL 16.16", 17: "PostgreSQL 17.12"}
PGCTL = {16: os.environ.get("TX_PGCTL_16", "/home/z/my-project/pg/16/bin/pg_ctl"),
         17: os.environ.get("TX_PGCTL_17", "/home/z/my-project/pg/17/bin/pg_ctl")}
PGDATA = {16: os.environ.get("TX_PGDATA_16", "/home/z/my-project/pg/data16"),
          17: os.environ.get("TX_PGDATA_17", "/home/z/my-project/pg/data17")}
RUNS = ["run1", "run2", "run3"]

# Every role the suite itself creates (functional + LOGIN + LR test roles),
# taken from txcore_security.sql §1b/§1c and the LR group of run_tests.py.
SUITE_ROLES = ["aiws_migrator", "aiws_app", "aiws_readonly", "aiws_operator",
               "aiws_rls_helper", "aiws_grant_admin",
               "app_login", "op_login", "op2_login", "op3_login",
               "ro_login", "bi_login", "ga_login", "ga2_login", "evil_login",
               "lr_mid_role", "lr_probe_role", "lr_rogue_login"]
SYSTEM_DBS = {"postgres", "template0", "template1"}
# the only test-owned databases (created by run_tests.py itself: txtest is the
# main DB; txrole is the separate-DB ROLE-04 normalization scenario)
SUITE_DBS = {"txtest", "txrole"}


class Fail(Exception):
    """Raised on any P0 incident; aborts the whole series."""


def log(msg):
    print(msg, flush=True)


def adm(port):
    return psycopg.connect(host=PGHOST, port=port, user="postgres",
                            dbname="postgres", autocommit=True)


def tail(path, n=25):
    try:
        with open(path) as f:
            return "\n".join(f.read().splitlines()[-n:])
    except Exception:
        return "(no %s)" % path


def cluster_hygiene(port, ver, phase, run):
    """Strict cluster hygiene for the requested version.

    Removes ONLY objects owned by the test suite; any unknown object fails
    the run with its name. Proves the final state (not just absence of
    txtest): no extra databases, no roles beyond builtins, no extra
    tablespaces, no extensions in the baseline postgres DB.
    Returns the full server version string.
    """
    c = adm(port)
    try:
        ver_full = c.execute("SELECT version()").fetchone()[0]
        ver_short = c.execute("SHOW server_version").fetchone()[0]
        if not ver_full.startswith(EXPECT_PG[ver]):
            raise Fail(f"cluster on port {port} is {ver_short!r} "
                       f"({ver_full[:30]}...), expected {EXPECT_PG[ver]}")

        # databases: system ones stay; suite-owned ones are dropped; the rest stops the run
        dbs = [r[0] for r in c.execute(
            "SELECT datname FROM pg_database ORDER BY 1").fetchall()]
        dropped_dbs = []
        for db in dbs:
            if db in SYSTEM_DBS:
                continue
            if db in SUITE_DBS:
                c.execute(f'DROP DATABASE "{db}" WITH (FORCE)')
                dropped_dbs.append(db)
            else:
                raise Fail(f"unknown database {db!r} on port {port} ({phase}): "
                           f"refusing to remove it automatically")

        # roles: builtins (pg_* + postgres) stay; suite roles are dropped;
        # anything else stops the run with its name
        roles = [r[0] for r in c.execute(
            "SELECT rolname FROM pg_roles ORDER BY 1").fetchall()]
        builtin = {r for r in roles if r.startswith("pg_")} | {"postgres"}
        dropped_roles = []
        for r in roles:
            if r in builtin:
                continue
            if r in SUITE_ROLES:
                c.execute(f'DROP ROLE IF EXISTS "{r}"')
                dropped_roles.append(r)
            else:
                raise Fail(f"unknown role {r!r} on port {port} ({phase}): "
                           f"refusing to remove it automatically")

        # other cluster-level objects
        tbs = [r[0] for r in c.execute(
            "SELECT spcname FROM pg_tablespace "
            "WHERE spcname NOT IN ('pg_default','pg_global')").fetchall()]
        if tbs:
            raise Fail(f"unknown tablespaces {tbs} on port {port} ({phase})")
        # plpgsql is the built-in default installed by initdb; pgcrypto (the
        # only extension the suite uses) lives inside the dropped test DB
        ext = [r[0] for r in c.execute(
            "SELECT extname FROM pg_extension "
            "WHERE extname <> 'plpgsql' ORDER BY 1").fetchall()]
        if ext:
            raise Fail(f"unexpected extensions in database postgres: {ext} "
                       f"(port {port}, {phase})")

        # final proof of cleanliness (roles, databases AND other objects)
        dbs2 = [r[0] for r in c.execute(
            "SELECT datname FROM pg_database ORDER BY 1").fetchall()]
        roles2 = [r[0] for r in c.execute(
            "SELECT rolname FROM pg_roles ORDER BY 1").fetchall()]
        extra_dbs = [d for d in dbs2 if d not in SYSTEM_DBS]
        extra_roles = [r for r in roles2
                       if not r.startswith("pg_") and r != "postgres"]
        if extra_dbs or extra_roles:
            raise Fail(f"cluster on port {port} is still not clean after {phase}: "
                       f"dbs={extra_dbs} roles={extra_roles}")
        log(f"[hygiene {phase} PG{ver} {run}] server={ver_short}; "
            f"removed_dbs={dropped_dbs or 'none'}; "
            f"removed_roles={len(dropped_roles)}; final_dbs={dbs2}; "
            f"final_extra_roles={extra_roles or 'none'}; tablespaces=OK; "
            f"postgres_extensions=0")
        return ver_full
    finally:
        c.close()


def archive_old(ver, run):
    """Move a previous run's artifacts out of the way — nothing can be reused."""
    stamp = _dt.datetime.now(_dt.timezone.utc).strftime("%Y%m%dT%H%M%S")
    arc = os.path.join(OUTDIR, "_archive", stamp)
    moved = []
    for name in (f"results_{ver}_{run}.json", f"test-log-{ver}-{run}.txt"):
        p = os.path.join(OUTDIR, name)
        if os.path.exists(p):
            os.makedirs(arc, exist_ok=True)
            shutil.move(p, os.path.join(arc, name))
            moved.append(name)
    return moved


def verify_artifacts(ver, run, mtime_floor):
    """All §5 fail-fast checks on the fresh JSON + log. Returns (npass, rows)."""
    label = f"PG{ver} {run}"
    jp = os.path.join(OUTDIR, f"results_{ver}_{run}.json")
    lp = os.path.join(OUTDIR, f"test-log-{ver}-{run}.txt")
    if not os.path.exists(jp):
        raise Fail(f"{label}: results JSON was not produced")
    if not os.path.exists(lp):
        raise Fail(f"{label}: test log was not produced")
    if os.path.getmtime(jp) < mtime_floor or os.path.getmtime(lp) < mtime_floor:
        raise Fail(f"{label}: results JSON/log file timestamps precede the run start — "
                   "refusing to accept a previous run's artifacts")
    try:
        with open(jp) as f:
            d = json.load(f)
    except Exception as e:
        raise Fail(f"{label}: results JSON does not parse: {e}")

    problems = []
    for field in ("version", "run_id", "run_label", "started_at",
                  "finished_at", "pg_version", "environment", "rows"):
        if field not in d:
            problems.append(f"JSON missing field {field}")
    rows = d.get("rows", [])
    ids = [r.get("id") for r in rows]
    npass = sum(1 for r in rows if r.get("pass_"))
    nfail = len(rows) - npass
    rid = d.get("run_id")
    if not (isinstance(rid, str) and rid.startswith(run + "-")
            and len(rid) == len(run) + 13):
        problems.append(f"run_id {rid!r} does not match the requested run {run!r}")
    if d.get("run_label") != run:
        problems.append(f"run_label {d.get('run_label')!r} != {run!r}")
    if d.get("version") != ver:
        problems.append(f"JSON version field {d.get('version')!r} != {ver}")
    if not str(d.get("pg_version", "")).startswith(EXPECT_PG[ver]):
        problems.append(f"pg_version {str(d.get('pg_version'))[:40]!r}... does not "
                        f"start with {EXPECT_PG[ver]!r}")
    if d.get("environment", {}).get("TX_ONLY") != str(ver):
        problems.append(f"environment.TX_ONLY "
                        f"{d.get('environment', {}).get('TX_ONLY')!r} != {str(ver)!r}")
    if len(rows) != EXPECT_TOTAL:
        problems.append(f"{len(rows)} tests in JSON, expected exactly {EXPECT_TOTAL}")
    if len(ids) != len(set(ids)):
        dup = sorted({i for i in ids if ids.count(i) > 1})
        problems.append(f"duplicate test IDs in JSON: {dup}")
    if "FATAL" in ids:
        problems.append("FATAL row present — the suite crashed")
    if nfail:
        failed = [str(r.get("id")) for r in rows if not r.get("pass_")]
        problems.append(f"{nfail} FAIL rows: {', '.join(failed)}")

    # the recorded server version must equal the LIVE cluster version
    c = adm(PORTS[ver])
    try:
        live = c.execute("SELECT version()").fetchone()[0]
    finally:
        c.close()
    if live != d.get("pg_version"):
        problems.append(f"live server version {live[:40]!r}... != JSON pg_version")

    # JSON <-> log agreement (run_id, version, totals, every test verdict)
    logtext = open(lp).read()
    if rid and rid not in logtext:
        problems.append("log lacks the run_id")
    if d.get("pg_version") and d["pg_version"] not in logtext:
        problems.append("log lacks the pg_version string")
    m = re.search(r"PASS (\d+) / FAIL (\d+) / TOTAL (\d+)", logtext)
    if not m or (int(m.group(1)), int(m.group(2)), int(m.group(3))) != \
            (npass, nfail, len(rows)):
        problems.append("log totals line does not match the JSON counts")
    pairs = re.findall(r"\[(PASS|FAIL)\] ([A-Z][A-Z0-9-]*-\d+):", logtext)
    verdicts = {i: v for v, i in pairs}
    for r in rows:
        v = verdicts.get(r.get("id"))
        expect = "PASS" if r.get("pass_") else "FAIL"
        if v != expect:
            problems.append(f"test {r.get('id')}: log says {v!r}, JSON says {expect!r}")
    extra_in_log = sorted(set(verdicts) - {i for i in ids if i})
    if extra_in_log:
        problems.append(f"log contains test IDs absent from the JSON: {extra_in_log}")

    if problems:
        raise Fail(f"{label}: FAILED VERIFICATION ({len(problems)} problems):\n  - "
                   + "\n  - ".join(problems))
    return npass, rows


def do_run(ver, run):
    port = PORTS[ver]
    label = f"PG{ver} {run}"
    log(f"=== {label}: pre-run hygiene ===")
    server_version = cluster_hygiene(port, ver, "pre", run)

    moved = archive_old(ver, run)
    if moved:
        log(f"[archive {label}] previous artifacts moved aside: {moved}")

    env = dict(os.environ,
               TX_ONLY=str(ver),            # P0 fix: exactly one version per harness call
               TX_RUN=run,
               TX_OUTDIR=OUTDIR,
               TX_P16=str(PORTS[16]),
               TX_P17=str(PORTS[17]),
               TX_PGHOST=PGHOST,
               TX_PGCTL_16=PGCTL[16],
               TX_PGCTL_17=PGCTL[17],
               TX_PGDATA_16=PGDATA[16],
               TX_PGDATA_17=PGDATA[17])
    tmp = os.path.join(OUTDIR, "_tmp")
    os.makedirs(tmp, exist_ok=True)
    out_path = os.path.join(tmp, f"{ver}-{run}-stdout.txt")
    err_path = os.path.join(tmp, f"{ver}-{run}-stderr.txt")
    mtime_floor = time.time() - 5      # freshness bound for the artifacts
    t0 = time.time()
    with open(out_path, "w") as fo, open(err_path, "w") as fe:
        try:
            p = subprocess.run([sys.executable, "run_tests.py"], cwd=SRC, env=env,
                                stdout=fo, stderr=fe, text=True, timeout=1800)
        except subprocess.TimeoutExpired:
            raise Fail(f"{label}: harness did not finish within 1800 s")
    wall = round(time.time() - t0, 1)
    if p.returncode != 0:
        raise Fail(f"{label}: harness exit code {p.returncode}\n--- stdout tail ---\n"
                   f"{tail(out_path)}\n--- stderr tail ---\n{tail(err_path)}")

    npass, rows = verify_artifacts(ver, run, mtime_floor)
    log(f"[{label}] harness exit=0; {npass} PASS / 0 FAIL / {len(rows)} TOTAL "
        f"(computed from the JSON); wall={wall}s; server={server_version[:25]}")

    # post-run cleanup: remove the suite DB and roles, then PROVE the cluster
    # is back to the clean baseline; results are already saved above.
    log(f"=== {label}: post-run cleanup ===")
    cluster_hygiene(port, ver, "post", run)

    # driver evidence is appended to the published log (cleanup proof in-log)
    with open(os.path.join(OUTDIR, f"test-log-{ver}-{run}.txt"), "a") as lf:
        lf.write("\n--- driver evidence (v15_clean_runs.py, v1.5.1) ---\n")
        lf.write(f"harness env: TX_ONLY={ver} TX_RUN={run}; exit code 0; "
                 f"{npass} of {len(rows)} checks green (from results JSON)\n")
        lf.write("pre-run hygiene + post-run cleanup: verified clean baseline "
                 "(databases, roles, tablespaces, extensions) — see driver log\n")
        lf.write("--- end driver evidence ---\n")
    return npass


def main():
    if len(sys.argv) != 2:
        print("usage: v15_clean_runs.py 16 | 17 | 16:runN | 17:runN",
              file=sys.stderr)
        sys.exit(2)
    target = sys.argv[1]
    m = re.fullmatch(r"(16|17)(?::(run[1-3]))?", target)
    if not m:
        print(f"invalid target {target!r}: expected 16, 17, 16:runN or 17:runN",
              file=sys.stderr)
        sys.exit(2)
    ver = int(m.group(1))
    runs = [m.group(2)] if m.group(2) else RUNS
    os.makedirs(OUTDIR, exist_ok=True)
    os.makedirs("/tmp/pgrun15", exist_ok=True)

    totals = []
    try:
        for run in runs:
            totals.append((run, do_run(ver, run)))
    except Fail as e:
        log(f"DRIVER ABORTED (fail-fast): {e}")
        sys.exit(1)

    # the summary is computed from the actual JSON files, not from a constant
    total_pass = 0
    for run, _ in totals:
        with open(os.path.join(OUTDIR, f"results_{ver}_{run}.json")) as f:
            d = json.load(f)
        total_pass += sum(1 for r in d["rows"] if r["pass_"])
    log(f"ALL DONE: PG{ver} {runs}: {total_pass} PASS total "
        f"({EXPECT_TOTAL} expected per run, computed from the JSON files)")
    sys.exit(0)


if __name__ == "__main__":
    main()
