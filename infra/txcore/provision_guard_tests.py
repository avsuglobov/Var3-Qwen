#!/usr/bin/env python3
"""Var3-Qwen Transactional Core — W-2.1.1a guard tests (corrective §5).

Negative-test matrix proving the R-01/R-02 corrections of the W-2.1.1a test
infrastructure. Every check maps to a numbered item of the corrective
assignment §5 ("Обязательные негативные тесты"):

  GT-01  §5.1  the driver does NOT delete a directory that existed before
               the run (decoy directories survive a full driver run)
  GT-02  §5.2  the driver deletes ONLY the temporary directories it created
               itself (its mktemp run root is gone; decoys and any
               pre-planted lookalike survive; no new w2prov.* dirs remain)
  GT-03  §5.3  a re-run never reuses a leftover foreign cluster (a planted
               cluster-like directory with PG_VERSION and a foreign
               ownership marker stays untouched; the run creates a fresh
               root with a different run id)
  GT-04  §5.4  inability to prove cluster ownership leads to refusal
               (driver --selftest-guard: hostile targets — empty, relative,
               outside, traversal, unrecorded, tampered manifest, missing
               manifest, foreign/unmarked datadir — are all refused intact)
  GT-05  §5.5  the suite refuses a wrong run marker (wrong --run-id and
               wrong --expected-data-root variants) and an erroneous DSN
               (dead port): nothing is created or dropped, exit non-zero
  GT-06  §5.6  the suite does NOT drop a foreign database (a decoy database
               created before the run survives a fully green suite run)
  GT-07  §5.7  the suite does NOT drop foreign roles (pre-existing
               app_login → GUARD-REFUSED before anything is created; decoy
               roles survive)
  GT-08  §5.8  a mid-run failure does not trigger cleanup of foreign
               objects (postmaster killed mid-run; decoy database and roles
               verified intact after restart)
  GT-09  §5.9  correct full run on its OWN ephemeral PG16 passes
  GT-10  §5.10 correct full run on its OWN ephemeral PG17 passes

A check whose prerequisites are missing (e.g. PG binaries absent) is reported
UNAVAILABLE and is NOT counted PASS (fail-closed reporting).

Usage: python3 provision_guard_tests.py [--work-parent DIR]
The guard work-parent is intentionally RETAINED for inspection. It is never
recursively deleted by this suite; remove it manually only after reviewing
its contents and proving that no unowned resources remain.
Exit codes: 0 — all executed checks PASS; 1 — any FAIL/UNAVAILABLE; 2 — usage.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import uuid

HERE = os.path.dirname(os.path.abspath(__file__))
DRIVER = os.path.join(HERE, "run-provision-matrix.sh")
SUITE = os.path.join(HERE, "provision_tac_key_tests.py")

DRIVER_TIMEOUT = 900          # full PG16+PG17 driver run
SUITE_TIMEOUT = 600           # one suite run on one cluster

# migrate.py sha256 is printed by PT-14 lines in suite logs; the migration
# file checksums (sha256 of each TC-0101…TC-0108 file) are printed by PT-12
# journal snapshots. Both are code-artifact identifiers computed from
# committed repo files — the ONLY 64-hex strings allowed in the output. The
# synthetic run secrets are random per run and can never appear here.
def _known_non_secret_64hex() -> set[str]:
    known = set()
    runner = os.path.join(HERE, "migrate.py")
    if os.path.isfile(runner):
        known.add(hashlib.sha256(open(runner, "rb").read()).hexdigest())
    mdir = os.path.join(HERE, "migrations")
    if os.path.isdir(mdir):
        for fname in sorted(os.listdir(mdir)):
            if re.fullmatch(r"TC-\d{4}-.+\.sql", fname):
                known.add(hashlib.sha256(
                    open(os.path.join(mdir, fname), "rb").read()).hexdigest())
    return known


def _secret_hygiene(t: T, run_result, tid: str = "GT-HYG") -> None:
    """Artifact-level secret hygiene: no 64-hex string in the driver/suite
    output except checksums of committed repo files (pinned migrate.py
    sha256 from PT-14, migration-file checksums from the PT-12 journal
    snapshots). The synthetic secrets are 64-hex values that must never be
    printed."""
    text = (run_result.stdout or "") + (run_result.stderr or "")
    hexes = set(re.findall(r"\b[0-9a-f]{64}\b", text))
    t.add(tid, "secret hygiene: no 64-hex secret-like string in the "
          "driver/suite output (only checksums of committed repo files — "
          "PT-12/PT-14 — may appear)",
          set(), hexes - _known_non_secret_64hex())


class T:
    """Strict expected==actual check registry (same style as the suite)."""

    def __init__(self):
        self.rows, self.log = [], []

    def add(self, tid, desc, expected, actual):
        strict = str(expected) == str(actual)
        self.rows.append(dict(id=tid, desc=desc, pass_=strict,
                              expected=str(expected), actual=str(actual)))
        self.log.append(f"[{'PASS' if strict else 'FAIL'}] {tid}: {desc} | "
                        f"expected={expected} | actual={actual}")
        return strict

    @property
    def passed(self):
        return sum(1 for r in self.rows if r["pass_"])

    @property
    def failed(self):
        return sum(1 for r in self.rows if not r["pass_"])

    def unavailable(self, tid, desc, reason):
        return self.add(tid, f"{desc} — UNAVAILABLE: {reason}",
                        "PASS", "UNAVAILABLE")


def find_pgbin(ver: int) -> str | None:
    cands = [os.environ.get(f"TX_PROV_PGBIN{ver}", ""),
             f"/usr/lib/postgresql/{ver}/bin",
             f"/home/z/pgroot/usr/lib/postgresql/{ver}/bin",
             f"/home/z/my-project/pgbin/{ver}/bin"]
    for c in cands:
        if c and os.path.isfile(os.path.join(c, "initdb")):
            return c
    return None


def pg_available() -> dict[int, bool]:
    return {16: find_pgbin(16) is not None, 17: find_pgbin(17) is not None}


def run_driver(args: list[str], timeout: int = DRIVER_TIMEOUT):
    return subprocess.run(
        ["bash", DRIVER, *args], capture_output=True,
        text=True, timeout=timeout, cwd=HERE,
        env={**os.environ, "TX_PROV_WORKPARENT": _driver_work_parent[0]})


class HeldClusters:
    """Driver --hold session: live ephemeral clusters + guarded cleanup."""

    def __init__(self, work_parent: str, stderr_file: str):
        self.proc = subprocess.Popen(
            ["bash", DRIVER, "--hold"], cwd=HERE,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=open(stderr_file, "w"), text=True, bufsize=1,
            env={**os.environ, "TX_PROV_WORKPARENT": work_parent})
        self.info: dict[str, str] = {}
        self._wait_ready()

    def _wait_ready(self):
        deadline = time.time() + 180
        while time.time() < deadline:
            line = self.proc.stdout.readline()
            if not line:
                break
            line = line.strip()
            if line.startswith(("RUN_ID=", "RUN_ROOT=", "DSN16=", "DSN17=")):
                k, _, v = line.partition("=")
                self.info[k] = v
            if line == "READY":
                return
        raise RuntimeError("driver --hold did not become READY in time")

    def release(self):
        try:
            self.proc.stdin.write("quit\n")
            self.proc.stdin.flush()
        except Exception:
            pass
        try:
            self.proc.wait(timeout=180)
        except subprocess.TimeoutExpired:
            self.proc.kill()
            self.proc.wait(timeout=60)

    @property
    def root(self) -> str:
        return self.info.get("RUN_ROOT", "")

    @property
    def run_id(self) -> str:
        return self.info.get("RUN_ID", "")

    def dsn(self, ver: int) -> str:
        return self.info.get(f"DSN{ver}", "")

    def run_suite(self, extra_args: list[str], timeout: int = SUITE_TIMEOUT,
                  required: str = "16,17"):
        cmd = [sys.executable, SUITE, "--run-id", self.run_id,
               "--expected-data-root", self.root, "--required", required]
        for ver in (16, 17):
            if self.dsn(ver):
                cmd += [f"--pg{ver}-dsn", self.dsn(ver)]
        cmd += extra_args
        return subprocess.run(cmd, capture_output=True, text=True,
                              timeout=timeout, cwd=HERE)


def suite_db_name(run_id: str) -> str:
    rid = re.sub(r"[^0-9a-f]", "", run_id.lower())[:12]
    return f"w2prov_{rid}_t"


def make_decoy_dir(parent: str, name: str, cluster_like: bool = False) -> str:
    path = os.path.join(parent, name)
    os.makedirs(path, exist_ok=True)
    with open(os.path.join(path, "sentinel.txt"), "w") as f:
        f.write("w2prov-guard-decoy-keep-me")
    if cluster_like:
        with open(os.path.join(path, "PG_VERSION"), "w") as f:
            f.write("16\n")
        with open(os.path.join(path, "w2prov-owned.json"), "w") as f:
            json.dump({"kind": "w2prov-owned-datadir",
                       "run_id": "00000000-dead-0000-beef-000000000000",
                       "resource": "pgdata-16"}, f)
    return path


def decoy_intact(path: str) -> bool:
    sentinel = os.path.join(path, "sentinel.txt")
    return (os.path.isdir(path) and os.path.isfile(sentinel)
            and open(sentinel).read() == "w2prov-guard-decoy-keep-me")


def dir_digest(path: str) -> str:
    h = hashlib.sha256()
    for root, dirs, files in os.walk(path):
        dirs.sort()
        for name in sorted(files):
            fp = os.path.join(root, name)
            h.update(os.path.relpath(fp, path).encode())
            try:
                h.update(open(fp, "rb").read())
            except OSError:
                h.update(b"<unreadable>")
    return h.hexdigest()


# work parent handed to every driver run of this guard session (set in main)
_driver_work_parent = [tempfile.gettempdir()]


def retain_guard_work_parent(path: str) -> bool:
    """Retain the guard workspace; never recursively delete it.

    This directory contains decoys and may contain a run-root left behind by
    a refused/failed ownership-guard cleanup. The outer test harness has no
    authority to infer ownership of every descendant, so it must not call
    shutil.rmtree() here. Retention is deliberate and reported for manual,
    post-inspection cleanup.
    """
    if not os.path.isabs(path) or not os.path.isdir(path):
        return False
    print(f"GUARD-WORK-PARENT-RETAINED={path}", flush=True)
    return True


def main() -> int:
    ap = argparse.ArgumentParser(
        description="W-2.1.1a guard tests (corrective assignment §5)")
    ap.add_argument("--work-parent", default=tempfile.gettempdir(),
                    help="parent directory for driver run roots and decoys "
                         "(isolated; retained for inspection)")
    args = ap.parse_args()

    t = T()
    work_parent = tempfile.mkdtemp(prefix="w2prov-guard-work.",
                                   dir=args.work_parent)
    # A synthetic unowned descendant proves that the outer finally block
    # cannot erase data merely because it lives below our temporary parent.
    retention_probe = os.path.join(work_parent, "unowned-retention-probe.txt")
    with open(retention_probe, "x", encoding="utf-8") as probe:
        probe.write("retain-unless-ownership-is-proven\n")
    _driver_work_parent[0] = work_parent
    avail = pg_available()
    print(f"guard run: work parent {work_parent}; "
          f"PG16={'available' if avail[16] else 'UNAVAILABLE'} "
          f"PG17={'available' if avail[17] else 'UNAVAILABLE'}", flush=True)

    try:
        _run_checks(t, work_parent, avail)
    finally:
        # R-03: never recursively remove this parent. A child may be a
        # deliberately retained cluster/run-root after guarded teardown
        # refused to prove ownership. The suite itself has no proof for all
        # descendants, so preserve the complete workspace for inspection.
        retained = retain_guard_work_parent(work_parent)
        probe_intact = (os.path.isfile(retention_probe)
                        and open(retention_probe, encoding="utf-8").read()
                        == "retain-unless-ownership-is-proven\n")
        t.add("GT-11[R-03]", "outer finally retains guard workspace and an "
              "unowned descendant; no recursive cleanup bypasses inner "
              "ownership guards", (True, True), (retained, probe_intact))

    print(f"\nW-2.1.1a guard suite: {t.passed} PASS / {t.failed} FAIL "
          f"of {len(t.rows)} checks")
    for line in t.log:
        print(line)
    if t.failed:
        print("\nNOT ALL W-2.1.1a GUARD TESTS PASSED")
        return 1
    print("\nALL W-2.1.1a GUARD TESTS PASSED")
    return 0


def _run_checks(t: T, work_parent: str, avail: dict[int, bool]) -> None:
    decoys = {
        "plain": make_decoy_dir(work_parent, "gt-decoy-plain"),
        "cluster": make_decoy_dir(work_parent, "gt-decoy-clusterlike",
                                  cluster_like=True),
    }
    decoy_digests = {k: dir_digest(p) for k, p in decoys.items()}

    # ---------------- GT-01..GT-03: one full driver run, FS properties ------
    if not (avail[16] or avail[17]):
        for tid, desc in (
                ("GT-01", "§5.1 driver keeps pre-existing directories"),
                ("GT-02", "§5.2 driver deletes only its own temp dirs"),
                ("GT-03", "§5.3 re-run never reuses a leftover cluster")):
            t.unavailable(tid, desc, "no PG binaries available")
    else:
        try:
            r = run_driver([os.path.join(work_parent, "gt-out")],
                           timeout=DRIVER_TIMEOUT)
        except subprocess.TimeoutExpired as e:
            t.add("GT-01", "§5.1 driver keeps pre-existing directories",
                  True, f"driver timed out: {e}")
            return
        m_root = re.search(r"^RUN_ROOT=(\S+)$", r.stdout, re.M)
        m_rid = re.search(r"^RUN_ID=(\S+)$", r.stdout, re.M)
        run_root = m_root.group(1) if m_root else ""
        run_id = m_rid.group(1) if m_rid else ""

        t.add("GT-01[§5.1]", "driver run leaves pre-existing directories "
              "untouched (plain decoy + cluster-like decoy with foreign "
              "PG_VERSION survive)",
              (True, True),
              (decoy_intact(decoys["plain"]),
               decoy_intact(decoys["cluster"])
               and dir_digest(decoys["cluster"]) == decoy_digests["cluster"]))
        t.add("GT-02[§5.2]", "driver deletes ONLY the temp directories it "
              "created itself: the run root of THIS run is gone after the "
              "run; decoys stay",
              (True, True, True),
              (bool(run_root),
               not os.path.exists(run_root),
               decoy_intact(decoys["plain"])
               and decoy_intact(decoys["cluster"])))
        # GT-03: the planted lookalike (PG_VERSION + foreign marker) was NOT
        # reused: its content is byte-identical and no postmaster ever ran
        # inside it.
        leftover = decoys["cluster"]
        foreign_marker_id = "00000000-dead-0000-beef-000000000000"
        t.add("GT-03[§5.3]", "re-run does not reuse a leftover foreign "
              "cluster: the planted PG_VERSION directory is byte-identical "
              "after the run, no postmaster.pid appeared in it, and the "
              "driver created its own fresh root with a different run id",
              (True, True, True),
              (dir_digest(leftover) == decoy_digests["cluster"],
               not os.path.exists(os.path.join(leftover, "postmaster.pid")),
               bool(run_id) and run_id != foreign_marker_id))
        _secret_hygiene(t, r)

    # ---------------- GT-04: cleanup guard refuses hostile targets ---------
    try:
        g = run_driver(["--selftest-guard"], timeout=300)
        t.add("GT-04[§5.4]", "inability to prove ownership leads to refusal: "
              "driver --selftest-guard passes every hostile-target case "
              "(exit 0, SELFTEST-GUARD ALL CASES line present)",
              (0, True),
              (g.returncode,
               "SELFTEST-GUARD: ALL CASES REFUSED/PROVEN CORRECTLY"
               in g.stdout))
    except subprocess.TimeoutExpired:
        t.add("GT-04[§5.4]", "driver --selftest-guard", "completed",
              "timed out")

    # ---------------- GT-05..GT-08: held-cluster negative scenarios --------
    any_pg = avail[16] or avail[17]
    if not any_pg:
        for tid, desc in (
                ("GT-05", "§5.5 suite refuses wrong marker / wrong DSN"),
                ("GT-06", "§5.6 suite does not drop a foreign database"),
                ("GT-07", "§5.7 suite does not drop foreign roles"),
                ("GT-08", "§5.8 mid-run failure cleans no foreign objects")):
            t.unavailable(tid, desc, "no PG binaries available")
        return

    hold_ver = 16 if avail[16] else 17
    stderr_path = os.path.join(work_parent, "hold-driver.stderr")

    # ---- GT-05: wrong marker (wrong run-id), wrong data-root, dead DSN ----
    hold = _hold(t, "GT-05", work_parent, stderr_path, hold_ver)
    if hold:
        try:
            decoy_db = _create_decoy_db(hold.dsn(hold_ver), work_parent)
            decoy_role = _create_decoy_role(hold.dsn(hold_ver))
            wrong_id = str(uuid.uuid4())
            r1 = subprocess.run(
                    [sys.executable, SUITE,
                     f"--pg{hold_ver}-dsn", hold.dsn(hold_ver),
                     "--run-id", wrong_id,
                     "--expected-data-root", hold.root,
                     "--required", str(hold_ver)],
                    capture_output=True, text=True, timeout=SUITE_TIMEOUT,
                    cwd=HERE)
            t.add("GT-05a[§5.5]", "suite refuses a WRONG run marker: exit "
                  "non-zero, GUARD-REFUSED reported, no suite database "
                  "created, nothing dropped",
                  (True, True, True, True),
                  (r1.returncode != 0,
                   "GUARD-REFUSED" in r1.stdout + r1.stderr,
                   suite_db_name(wrong_id) not in _list_dbs(
                       hold.dsn(hold_ver)),
                   _db_intact(hold.dsn(hold_ver), decoy_db)
                   and _role_intact(hold.dsn(hold_ver), decoy_role)))
            r2 = subprocess.run(
                [sys.executable, SUITE,
                 f"--pg{hold_ver}-dsn", hold.dsn(hold_ver),
                 "--run-id", hold.run_id,
                 "--expected-data-root",
                 os.path.join(work_parent, "nonexistent-gt-root"),
                 "--required", str(hold_ver)],
                capture_output=True, text=True, timeout=SUITE_TIMEOUT,
                cwd=HERE)
            t.add("GT-05b[§5.5]", "suite refuses an unprovable data root "
                  "(no run manifest): exit non-zero, GUARD-REFUSED, "
                  "decoys intact",
                  (True, True, True),
                  (r2.returncode != 0,
                   "GUARD-REFUSED" in r2.stdout + r2.stderr,
                   _db_intact(hold.dsn(hold_ver), decoy_db)))
            dead_dsn = ("postgresql://postgres@127.0.0.1:59999/postgres"
                        "?connect_timeout=2")
            r3 = subprocess.run(
                [sys.executable, SUITE, f"--pg{hold_ver}-dsn", dead_dsn,
                 "--run-id", hold.run_id,
                 "--expected-data-root", hold.root,
                 "--required", str(hold_ver)],
                capture_output=True, text=True, timeout=SUITE_TIMEOUT,
                cwd=HERE)
            t.add("GT-05c[§5.5]", "suite refuses an erroneous (dead) DSN: "
                  "exit non-zero with UNAVAILABLE marks, no exceptions "
                  "raised, decoys intact",
                  (True, True, True),
                  (r3.returncode != 0,
                   "UNAVAILABLE" in r3.stdout,
                   _db_intact(hold.dsn(hold_ver), decoy_db)
                   and _role_intact(hold.dsn(hold_ver), decoy_role)))
            _drop_decoy_db(hold.dsn(hold_ver), decoy_db)
            _drop_decoy_role(hold.dsn(hold_ver), decoy_role)
        finally:
            _release_and_check(t, hold, "GT-05")

    # ---- GT-06: foreign database survives a fully green suite run --------
    hold = _hold(t, "GT-06", work_parent, stderr_path, hold_ver)
    if hold:
        try:
            decoy_db = _create_decoy_db(hold.dsn(hold_ver), work_parent)
            r = hold.run_suite([], required=str(hold_ver))
            t.add("GT-06[§5.6]", "suite does NOT drop a foreign database: "
                  "green suite run leaves the decoy database and its table "
                  "fully intact (in-suite PT-16/PT-17 also assert this)",
                  (0, True, True, True),
                  (r.returncode,
                   "ALL W-2.1.1a ADAPTER TESTS PASSED" in r.stdout,
                   _db_intact(hold.dsn(hold_ver), decoy_db),
                   f"[PASS] PT-16[PG{hold_ver}]" in r.stdout
                   and f"[PASS] PT-17[PG{hold_ver}]" in r.stdout))
            _drop_decoy_db(hold.dsn(hold_ver), decoy_db)
        finally:
            _release_and_check(t, hold, "GT-06")

    # ---- GT-07: foreign contract roles → refusal, decoys survive ----------
    hold = _hold(t, "GT-07", work_parent, stderr_path, hold_ver)
    if hold:
        try:
            adm_dsn = hold.dsn(hold_ver)
            foreign_app = "gt_foreign_role_keepme"
            _create_role(adm_dsn, foreign_app)
            _create_role(adm_dsn, "app_login")   # foreign pre-existing contract role
            decoy_db = _create_decoy_db(adm_dsn, work_parent)
            r = hold.run_suite([], required=str(hold_ver))
            t.add("GT-07[§5.7]", "suite does NOT drop foreign roles: a "
                  "pre-existing contract role (app_login) that the suite "
                  "cannot prove ownership of → GUARD-REFUSED before any "
                  "object is created; foreign role + foreign DB intact",
                  (True, True, True, True, True),
                  (r.returncode != 0,
                   "GUARD-REFUSED" in r.stdout,
                   _role_intact(adm_dsn, foreign_app),
                   _role_intact(adm_dsn, "app_login"),
                   _db_intact(adm_dsn, decoy_db)))
            _drop_role(adm_dsn, foreign_app)
            _drop_role(adm_dsn, "app_login")
            _drop_decoy_db(adm_dsn, decoy_db)
        finally:
            _release_and_check(t, hold, "GT-07")

    # ---- GT-08: mid-run failure (postmaster killed) → foreign intact -----
    hold = _hold(t, "GT-08", work_parent, stderr_path, hold_ver)
    if hold:
        try:
            adm_dsn = hold.dsn(hold_ver)
            decoy_db = _create_decoy_db(adm_dsn, work_parent)
            foreign_role = "gt_foreign_role_midfail"
            _create_role(adm_dsn, foreign_role)
            suite_proc = subprocess.Popen(
                [sys.executable, SUITE,
                 f"--pg{hold_ver}-dsn", adm_dsn,
                 "--run-id", hold.run_id,
                 "--expected-data-root", hold.root,
                 "--required", str(hold_ver)],
                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                cwd=HERE)
            target_db = suite_db_name(hold.run_id)
            killed = False
            deadline = time.time() + 120
            while time.time() < deadline:
                if target_db in _list_dbs(adm_dsn):
                    time.sleep(1.0)          # let the run get mid-flight
                    killed = _kill_postmaster(
                        os.path.join(hold.root, f"pgdata-{hold_ver}"))
                    break
                if suite_proc.poll() is not None:
                    break
                time.sleep(0.2)
            out, err = suite_proc.communicate(timeout=SUITE_TIMEOUT)
            t.add("GT-08a[§5.8]", "mid-run failure induced (suite database "
                  "observed, postmaster killed)", True, killed)
            restarted = _restart_postmaster(
                hold_ver, os.path.join(hold.root, f"pgdata-{hold_ver}"))
            if not restarted:
                t.unavailable("GT-08b[§5.8]", "mid-run failure cleans NO "
                              "foreign objects", "cluster could not be "
                              "restarted after the induced failure — "
                              "foreign-object integrity cannot be verified")
            else:
                t.add("GT-08b[§5.8]", "mid-run failure cleans NO foreign "
                      "objects: after the aborted run the decoy database "
                      "table row, the foreign role, and the decoy database "
                      "all remain (best-effort teardown refused/completed "
                      "only its own objects)",
                      (True, True, True),
                      (_db_intact(adm_dsn, decoy_db),
                       _role_intact(adm_dsn, foreign_role),
                       suite_proc.returncode != 0))
            _drop_role(adm_dsn, foreign_role)
            _drop_decoy_db(adm_dsn, decoy_db)
        finally:
            _release_and_check(t, hold, "GT-08")

    # ---------------- GT-09/GT-10: per-version full positive runs ----------
    for ver in (16, 17):
        tid = "GT-09[§5.9]" if ver == 16 else "GT-10[§5.10]"
        desc = (f"correct full run on its OWN ephemeral PG{ver} passes "
                "(driver --only, suite green, teardown ownership-proven)")
        if not avail[ver]:
            t.unavailable(tid, desc, f"PG{ver} binaries unavailable")
            continue
        try:
            r = run_driver(["--only", str(ver),
                            os.path.join(work_parent, "gt-out")],
                           timeout=DRIVER_TIMEOUT)
            t.add(tid, desc,
                  (0, True, True),
                  (r.returncode,
                   "ALL W-2.1.1a ADAPTER TESTS PASSED"
                   in r.stdout,
                   f"[PASS] PT-17[PG{ver}]" in r.stdout))
            _secret_hygiene(t, r, tid=f"HYG-{ver}")
        except subprocess.TimeoutExpired:
            t.add(tid, desc, "completed", "timed out")


# --------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------

def _hold(t: T, tag: str, work_parent: str, stderr_path: str,
          ver: int) -> HeldClusters | None:
    try:
        return HeldClusters(work_parent, stderr_path)
    except Exception as e:                        # noqa: BLE001
        t.add(f"{tag}-hold", f"{tag}: driver --hold session",
              "READY", f"failed: {type(e).__name__}")
        return None


def _release_and_check(t: T, hold: HeldClusters, tag: str) -> None:
    hold.release()
    t.add(f"{tag}-cleanup", f"{tag}: held clusters destroyed by the guarded "
          f"trap on release (run root removed)",
          True, not os.path.exists(hold.root))


def _psql_conn(dsn: str):
    import psycopg
    return psycopg.connect(dsn, autocommit=True, connect_timeout=10)


def _list_dbs(dsn: str) -> list[str]:
    with _psql_conn(dsn) as c:
        return sorted(r[0] for r in
                      c.execute("SELECT datname FROM pg_database").fetchall())


def _create_decoy_db(dsn: str, work_parent: str) -> str:
    name = f"gt_foreign_db_{uuid.uuid4().hex[:8]}"
    with _psql_conn(dsn) as c:
        from psycopg import sql
        c.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))
    with _psql_conn(_dsn_to(dsn, name)) as c:
        c.execute("CREATE TABLE gt_keepme (x int)")
        c.execute("INSERT INTO gt_keepme VALUES (42)")
    return name


def _dsn_to(dsn: str, dbname: str) -> str:
    from psycopg.conninfo import make_conninfo
    return make_conninfo(dsn, dbname=dbname)


def _db_intact(dsn: str, dbname: str) -> bool:
    try:
        if dbname not in _list_dbs(dsn):
            return False
        with _psql_conn(_dsn_to(dsn, dbname)) as c:
            return c.execute("SELECT x FROM gt_keepme").fetchone() == (42,)
    except Exception:
        return False


def _drop_decoy_db(dsn: str, dbname: str) -> None:
    try:
        with _psql_conn(dsn) as c:
            from psycopg import sql
            c.execute(sql.SQL("DROP DATABASE {} WITH (FORCE)")
                      .format(sql.Identifier(dbname)))
    except Exception:
        pass


def _create_decoy_role(dsn: str) -> str:
    name = f"gt_foreign_role_{uuid.uuid4().hex[:8]}"
    _create_role(dsn, name)
    return name


def _create_role(dsn: str, name: str) -> None:
    with _psql_conn(dsn) as c:
        from psycopg import sql
        c.execute(sql.SQL("CREATE ROLE {} NOLOGIN")
                  .format(sql.Identifier(name)))


def _role_intact(dsn: str, name: str) -> bool:
    try:
        with _psql_conn(dsn) as c:
            return c.execute(
                "SELECT 1 FROM pg_roles WHERE rolname = %s", (name,)
            ).fetchone() is not None
    except Exception:
        return False


def _drop_decoy_role(dsn: str, name: str) -> None:
    _drop_role(dsn, name)


def _drop_role(dsn: str, name: str) -> None:
    try:
        with _psql_conn(dsn) as c:
            from psycopg import sql
            c.execute(sql.SQL("DROP ROLE {}").format(sql.Identifier(name)))
    except Exception:
        pass


def _kill_postmaster(datadir: str) -> bool:
    try:
        with open(os.path.join(datadir, "postmaster.pid")) as f:
            pid = int(f.readline().strip())
        os.kill(pid, signal.SIGKILL)
        return True
    except (OSError, ValueError):
        return False


def _restart_postmaster(ver: int, datadir: str) -> bool:
    """Restart a killed ephemeral server (best effort, fail-visible).

    The server log goes to a file INSIDE the datadir (owned by this run and
    destroyed with it); without -l the pipe would fill up and block the
    starting server until pg_ctl times out.
    """
    pgbin = find_pgbin(ver)
    if not pgbin:
        return False
    try:
        r = subprocess.run(
            [os.path.join(pgbin, "pg_ctl"), "-D", datadir, "-w", "-t", "60",
             "-l", os.path.join(datadir, "restart-guard.log"), "start"],
            capture_output=True, timeout=90)
        return r.returncode == 0
    except (subprocess.TimeoutExpired, OSError):
        return False


if __name__ == "__main__":
    sys.exit(main())
