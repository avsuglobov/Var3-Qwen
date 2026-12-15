#!/usr/bin/env python3
"""v1.5 official clean-run driver.

Per (version, run) pair:
  1. stop any leftover connections; DROP the test database (clean cluster state);
  2. drop ALL deployment roles (functional + LOGIN + test roles) so the run
     starts from a cluster WITHOUT any prior security configuration;
  3. run the full suite with TX_RUN=run<N>;
  4. verify cleanup: the test database is dropped again afterwards.
Produces results_<ver>_run<N>.json and test-log-<ver>_run<N>.txt (written by
the harness itself via TX_RUN / TX_OUTDIR).
"""
import json, os, subprocess, sys, time
import datetime as _dt
import psycopg

PGHOST = os.environ.get("TX_PGHOST", "/tmp/pgrun15")
PORTS = {16: int(os.environ.get("TX_P16", 54316)),
         17: int(os.environ.get("TX_P17", 54317))}
RUNS = [f"run{i}" for i in range(1, 4)]
OUTDIR = os.environ.get("TX_OUTDIR", "/home/z/my-project/work/v15/out")
SRC = "/home/z/my-project/work/v15/src"

ALL_ROLES = ["aiws_migrator", "aiws_app", "aiws_readonly", "aiws_operator",
             "aiws_rls_helper", "aiws_grant_admin",
             "app_login", "op_login", "op2_login", "op3_login",
             "ro_login", "bi_login", "ga_login", "ga2_login", "evil_login",
             "lr_mid_role", "lr_probe_role", "lr_rogue_login"]

def adm(port):
    return psycopg.connect(host=PGHOST, port=port, user="postgres",
                           dbname="postgres", autocommit=True)

def clean(port, run_label):
    c = adm(port)
    # drop EVERY database except the system ones (test runs, scratch DBs, ...)
    keep = {"postgres", "template0", "template1"}
    for (db,) in c.execute("SELECT datname FROM pg_database").fetchall():
        if db not in keep:
            c.execute(f'DROP DATABASE "{db}" WITH (FORCE)')
    for r in ALL_ROLES:
        c.execute(f"DROP ROLE IF EXISTS {r}")
    leftover = [x[0] for x in c.execute(
        "SELECT rolname FROM pg_roles WHERE rolname LIKE 'aiws%' "
        "OR rolname LIKE '%_login' OR rolname LIKE 'lr_%'").fetchall()]
    dbs = [x[0] for x in c.execute(
        "SELECT datname FROM pg_database WHERE datname = 'txtest'").fetchall()]
    c.close()
    print(f"[clean {run_label}] leftover roles: {leftover or 'none'}; txtest present: {bool(dbs)}")
    assert not leftover and not dbs, "cluster is not clean"

def main():
    only = sys.argv[1] if len(sys.argv) > 1 else None   # e.g. "16:run1"
    os.makedirs(OUTDIR, exist_ok=True)
    for ver, port in PORTS.items():
        for run in RUNS:
            if only and only != f"{ver}:{run}":
                continue
            label = f"PG{ver} {run}"
            clean(port, label)
            t0 = time.time()
            env = dict(os.environ, TX_PGHOST=PGHOST, TX_RUN=run,
                       TX_OUTDIR=OUTDIR, TX_P16=str(PORTS[16]), TX_P17=str(PORTS[17]))
            p = subprocess.run([sys.executable, "run_tests.py"], cwd=SRC, env=env,
                               capture_output=True, text=True)
            dt = round(time.time() - t0, 1)
            res = json.load(open(os.path.join(OUTDIR, f"results_{ver}_{run}.json")))
            npass = sum(1 for r in res["rows"] if r["pass_"])
            nfail = len(res["rows"]) - npass
            print(f"[{label}] exit={p.returncode} pass={npass} fail={nfail} "
                  f"total={len(res['rows'])} wall={dt}s "
                  f"run_id={res['run_id']} pg={res['pg_version'][:40]}")
            # cleanup: drop the test DB after the run (next run starts clean)
            c = adm(port)
            c.execute("DROP DATABASE IF EXISTS txtest WITH (FORCE)")
            dbs = [x[0] for x in c.execute(
                "SELECT datname FROM pg_database WHERE datname='txtest'").fetchall()]
            c.close()
            print(f"[cleanup {label}] txtest dropped, present={bool(dbs)}")
            if p.returncode != 0 or nfail:
                print(f"[{label}] STDOUT tail:\n" + "\n".join(p.stdout.splitlines()[-30:]))
                print(f"[{label}] STDERR tail:\n" + "\n".join(p.stderr.splitlines()[-10:]))
    print("ALL DONE")

if __name__ == "__main__":
    main()
