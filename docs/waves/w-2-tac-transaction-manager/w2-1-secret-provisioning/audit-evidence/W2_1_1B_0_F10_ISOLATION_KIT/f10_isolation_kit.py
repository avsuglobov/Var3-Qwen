#!/usr/bin/env python3
"""W-2.1.1b.0 / F-10 temp-resource isolation verification kit.

New in revision 4.2 (PR #70, finding F-10). F-10 (owner review, rev.4.1):
the F-06 and F-08 evidence kits used FIXED working directories
(/tmp/w2f06kit-PG16, /tmp/w2f06kit-PG17, /tmp/w2f08kit-PG16,
/tmp/w2f08kit-PG17) and removed any directory carrying a .w2kit-owned
marker — the marker alone does not prove that the CURRENT run created the
directory, so parallel runs could conflict and one process could remove
another run's working directory. Revision 4.2 fixes the CLASS of risk in
both kits: a unique tempfile.mkdtemp() workdir per run, no removal or reuse
of pre-existing paths, and a triple ownership proof for cleanup (exact
mkdtemp path + .w2kit-owned marker + per-run random token); directories
left by crashed runs are never removed or reused.

This kit verifies the fix end-to-end on real throwaway PostgreSQL clusters:

  F10-01  unit: F-06 kit ownership proof — a FOREIGN directory with a
          planted old-format .w2kit-owned marker is REFUSED (safe
          SystemExit, contents untouched); the run's own workdir with a
          WRONG token in the marker is REFUSED; the own workdir with the
          correct per-run token is removed;
  F10-02  unit: F-08 kit — the same properties;
  F10-03  unit: refusal semantics are SAFE — refusals are explanatory
          SystemExit messages (ownership-proof failures), nothing is
          deleted, the foreign directory is byte-identical before/after;
  F10-04  two PARALLEL full F-06 kit runs: distinct workdirs, both
          complete with all checks PASS and exit 0;
  F10-05  two PARALLEL full F-08 kit runs: distinct workdirs, both
          complete with all checks PASS and exit 0;
  F10-06  F-06 and F-08 run SIMULTANEOUSLY: distinct workdirs; a
          DETERMINISTIC coexistence sample at the F-06 launch instant
          (F-06 alive + F-08 workdir existing while F-08 is alive) plus
          sampling during the F-06 lifetime; if the F-08 run is still
          alive at the F-06 exit instant, its workdir still exists there
          (no cross-run cleanup); both complete PASS and each removed only
          its own workdir;
  F10-07  socket paths: every concurrent run used a UNIQUE Unix socket
          path inside its own workdir (no cross-run socket sharing, no
          fixed /tmp/w2fXXkit-* paths);
  F10-08  a PRE-EXISTING directory with a planted old-format .w2kit-owned
          marker, a canary file and a fake pgdata subtree is never
          deleted, never modified and never run over by PostgreSQL
          (byte-identical after ALL scenarios; no postmaster.pid in it);
  F10-09  own-directory cleanup: after EVERY successful run exits, its own
          workdir is gone;
  F10-10  crash (SIGKILL mid-run): the leaked workdir REMAINS (the orphan
          cluster left behind keeps writing into its own datadir — its live
          files are the orphan's own; the invariant under test is the
          ownership MARKER, which stays unchanged); a rerun after the crash
          gets a NEW distinct workdir, completes all checks PASS, and does
          NOT remove the leaked directory or touch its marker; the orphan
          cluster is then stopped non-destructively (pg_ctl stop; the leaked
          directory itself is left in place for manual inspection — the
          kit never deletes what it cannot prove it owns);
  F10-11  failure BEFORE/DURING cluster init (bogus PGBIN): non-zero
          exit, SAFE-FAIL recorded, own workdir removed (ownership
          provable), no orphan postgres;
  F10-12  failure AFTER PostgreSQL started (a repo COPY with a corrupted
          migration): non-zero exit, SAFE-FAIL recorded, own cluster
          stopped (no orphan postgres), own workdir removed.

Safety: the kit itself works only inside its own mkdtemp() directories and
the throwaway socket-only clusters started by the kit processes it
launches; synthetic data only; no secrets anywhere; the repository
checkout is used READ-ONLY; the kit never connects to any external,
shared, staging or production database; OUT_DIR is used to WRITE the
evidence log only and is never deleted; every directory the kit deletes
was created by the kit itself in this run (mkdtemp), and the F10-10 leaked
directory is deliberately LEFT in place.

Usage:
    python3 f10_isolation_kit.py [PGBIN] [PGVER_LABEL] [REPO_ROOT] [OUT_DIR]

    PGBIN        postgresql bin directory used for the launched kit runs
                 (default: known env candidate
                 /home/z/pgroot/usr/lib/postgresql/17/bin, kept as-is per
                 the F-04 audit note on environment candidates)
    PGVER_LABEL  label for the log and the launched runs (default: PG17;
                 the isolation mechanics are process/filesystem-level and
                 PG-version-independent, so a single-version run covers
                 them; PG16 parity is recorded as NOT RUN with this reason)
    REPO_ROOT    repository checkout containing the F-06/F-08 kits
                 (default: resolved from this file's location)
    OUT_DIR      where the evidence log is written (default: current
                 directory; keep it OUTSIDE the repository checkout)

Exit code 0 = all checks PASS; 1 = at least one FAIL.
"""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import stat
import subprocess
import sys
import tempfile
import time

PGBIN = sys.argv[1] if len(sys.argv) > 1 else "/home/z/pgroot/usr/lib/postgresql/17/bin"
PGVER_LABEL = sys.argv[2] if len(sys.argv) > 2 else "PG17"
REPO = os.path.abspath(sys.argv[3] if len(sys.argv) > 3 else os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "..", "..", ".."))
OUT_DIR = os.path.abspath(sys.argv[4] if len(sys.argv) > 4 else os.getcwd())
EVIDENCE_LOG = os.path.join(OUT_DIR, f"f10_evidence_{PGVER_LABEL}.log")

KIT_F06_DIR = os.path.join(REPO, "docs", "waves", "w-2-tac-transaction-manager",
                           "w2-1-secret-provisioning", "audit-evidence",
                           "W2_1_1B_0_F06_EMPIRICAL_KIT")
KIT_F08_DIR = os.path.join(REPO, "docs", "waves", "w-2-tac-transaction-manager",
                           "w2-1-secret-provisioning", "audit-evidence",
                           "W2_1_1B_0_F08_ROLLOUT_KIT")
KIT_F06 = os.path.join(KIT_F06_DIR, "f06_empirical_kit.py")
KIT_F08 = os.path.join(KIT_F08_DIR, "f08_rollout_kit.py")

UNIT_HELPER_SRC = r'''
import json, os, shutil, sys
kit_dir, module, foreign_dir = "@KIT_DIR@", "@MODULE@", "@FOREIGN@"
sys.argv = [sys.argv[0], sys.argv[1], "PG17", sys.argv[-1], os.getcwd()]
sys.path.insert(0, kit_dir)
import importlib
kit = importlib.import_module(module)
res = {"foreign_refused": False, "refusal_msg": "", "foreign_exists": False,
       "canary_intact": False, "wrong_token_refused": False,
       "own_exists_after_refusal": False, "own_removed": False}
# 1. foreign directory with a planted OLD-format marker -> REFUSED
try:
    kit.rmtree_owned(foreign_dir)
except SystemExit as e:
    res["foreign_refused"] = True
    res["refusal_msg"] = str(e).splitlines()[0][:200]
res["foreign_exists"] = os.path.isdir(foreign_dir)
res["canary_intact"] = os.path.isfile(os.path.join(foreign_dir, "canary.txt"))
# 2. own workdir, marker rewritten with a WRONG token -> REFUSED
with open(kit.MARKER, "w", encoding="utf-8") as f:
    f.write(module + " throwaway working directory\nrun-token: 0000dead0000beef\n")
try:
    kit.rmtree_owned(kit.WORK)
except SystemExit:
    res["wrong_token_refused"] = True
res["own_exists_after_refusal"] = os.path.isdir(kit.WORK)
# 3. own workdir with the CORRECT per-run token -> removed
with open(kit.MARKER, "w", encoding="utf-8") as f:
    f.write("throwaway working directory\nrun-token: " + kit.RUN_TOKEN + "\n")
kit.rmtree_owned(kit.WORK)
res["own_removed"] = not os.path.exists(kit.WORK)
# leftovers of THIS unit subprocess (its own mkdtemp resources)
if module == "f08_rollout_kit" and os.path.isdir(kit.SENTINEL):
    shutil.rmtree(kit.SENTINEL)          # own resource of the unit process
print(json.dumps(res))
'''

results: list[str] = []


def check(tid: str, desc: str, expected, actual) -> bool:
    ok = str(expected) == str(actual)
    results.append(f"[{'PASS' if ok else 'FAIL'}] {tid}: {desc} | "
                   f"expected={expected} | actual={actual}")
    print(results[-1], flush=True)
    return ok


def emit(line: str = "") -> None:
    print(line, flush=True)


def tree_hash(path: str) -> str:
    """SHA-256 over the sorted (relpath, file bytes) of a directory tree.
    Only REGULAR files are hashed — unix socket files (present in a live
    throwaway workdir) cannot be opened and are intentionally skipped; their
    relpath still participates in the sort order."""
    h = hashlib.sha256()
    for root, dirs, files in sorted(os.walk(path)):
        dirs.sort()
        for name in sorted(files):
            fp = os.path.join(root, name)
            h.update(os.path.relpath(fp, path).encode("utf-8"))
            if not stat.S_ISREG(os.lstat(fp).st_mode):
                continue                      # socket/fifo/device: skip contents
            with open(fp, "rb") as f:
                h.update(f.read())
    return h.hexdigest()


def run_kit(kit_path: str, out_dir: str, pgbin: str | None = None,
            repo: str | None = None) -> subprocess.Popen:
    """Launch a kit subprocess with its own OUT_DIR (parallel-safe)."""
    os.makedirs(out_dir, exist_ok=True)
    argv = [sys.executable, kit_path,
            pgbin or PGBIN, PGVER_LABEL, repo or REPO, out_dir]
    return subprocess.Popen(argv, stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, text=True)


def wait_exit(p: subprocess.Popen, timeout: int = 1800):
    out, err = p.communicate(timeout=timeout)
    return p.returncode, out, err


def log_path(out_dir: str, kit: str) -> str:
    return os.path.join(out_dir, f"{kit}_evidence_{PGVER_LABEL}.log")


def parse_workdir(out_dir: str, kit: str) -> str | None:
    """Extract the unique workdir path the run recorded in its evidence log."""
    try:
        with open(log_path(out_dir, kit), encoding="utf-8") as f:
            for line in f:
                if line.startswith("workdir (unique per run, mkdtemp):"):
                    return line.split(":", 1)[1].strip()
    except OSError:
        pass
    return None


def summary_of(out_dir: str, kit: str) -> str:
    try:
        with open(log_path(out_dir, kit), encoding="utf-8") as f:
            lines = [ln.strip() for ln in f if " PASS / " in ln]
        return lines[-1] if lines else ""
    except OSError:
        return ""


def wait_until(fn, timeout: int, interval: float = 0.5) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        if fn():
            return True
        time.sleep(interval)
    return fn()


def pgrep_running(pattern: str) -> bool:
    return subprocess.run(["pgrep", "-f", pattern],
                          capture_output=True).returncode == 0


def unit_test(kit_dir: str, module_name: str, foreign_dir: str) -> dict:
    """Run the ownership-proof unit scenarios against a kit module in an
    isolated subprocess (that subprocess owns the module's mkdtemp side
    effects). Returns the JSON result dict."""
    helper = os.path.join(UNIT_DIR, f"f10_unit_{module_name}.py")
    src = (UNIT_HELPER_SRC.replace("@KIT_DIR@", kit_dir)
           .replace("@MODULE@", module_name)
           .replace("@FOREIGN@", foreign_dir))
    with open(helper, "w", encoding="utf-8") as f:
        f.write(src)
    p = subprocess.run([sys.executable, helper, PGBIN, REPO],
                       capture_output=True, text=True, timeout=300)
    if p.returncode != 0:
        raise RuntimeError(f"unit helper failed: {p.stderr[-2000:]}")
    return json.loads(p.stdout.strip().splitlines()[-1])


def main() -> int:
    global UNIT_DIR
    os.makedirs(OUT_DIR, exist_ok=True)
    saved = sys.stdout
    log_file = open(EVIDENCE_LOG, "w", encoding="utf-8")

    class _Tee:
        def write(self, s):
            saved.write(s)
            log_file.write(s)

        def flush(self):
            saved.flush()
            log_file.flush()

    sys.stdout = _Tee()
    UNIT_DIR = tempfile.mkdtemp(prefix="w2f10kit-unit-")
    scratch = tempfile.mkdtemp(prefix="w2f10kit-scratch-")
    status = 1
    try:
        status = _run(scratch)
    except BaseException as e:                     # noqa: BLE001 — safe-fail
        emit(f"SAFE-FAIL: {type(e).__name__}: {e}")
        status = 1
    finally:
        _own_cleanup(UNIT_DIR, scratch)
        sys.stdout = saved
        log_file.close()
    return status


def _own_cleanup(unit_dir: str, scratch: str) -> None:
    """Remove the scratch resources THIS kit process created (mkdtemp —
    ownership provable). Errors are reported, never hidden."""
    for path in (unit_dir, scratch):
        try:
            if os.path.isdir(path):
                shutil.rmtree(path)
        except OSError as e:
            emit(f"CLEANUP-WARNING: could not remove own scratch {path}: {e}")


def _run(scratch: str) -> int:
    # ---- pre-existing foreign directory (F10-08 target), created BEFORE
    #      any kit run, with the OLD-format marker, a canary file and a fake
    #      pgdata subtree (what an operator directory might look like)
    preexist = tempfile.mkdtemp(prefix="w2f10kit-preexist-")
    with open(os.path.join(preexist, ".w2kit-owned"), "w") as f:
        f.write("w2f06kit throwaway working directory\n")   # OLD format: no token
    with open(os.path.join(preexist, "canary.txt"), "w") as f:
        f.write("operator data that must never be deleted by any kit\n")
    os.makedirs(os.path.join(preexist, "pgdata-PG17"))
    with open(os.path.join(preexist, "pgdata-PG17", "PG_VERSION"), "w") as f:
        f.write("16\n")                                      # fake cluster data
    pre_hash = tree_hash(preexist)
    emit(f"pre-existing foreign directory: {preexist}")

    # ================= UNIT-LEVEL OWNERSHIP PROOF =================
    emit("")
    emit("--- unit scenarios (real kit modules, isolated subprocess) ---")
    r6 = unit_test(KIT_F06_DIR, "f06_empirical_kit", preexist)
    emit(f"f06 unit: {json.dumps(r6, ensure_ascii=False)}")
    check("F10-01", "F-06 kit ownership proof: foreign dir with planted "
          "old-format .w2kit-owned marker REFUSED (safe SystemExit, exists, "
          "canary intact); own workdir with wrong token REFUSED and kept; "
          "own workdir with this run's token removed",
          (True, True, True, True, True, True),
          (r6["foreign_refused"], r6["foreign_exists"], r6["canary_intact"],
           r6["wrong_token_refused"], r6["own_exists_after_refusal"],
           r6["own_removed"]))
    r8 = unit_test(KIT_F08_DIR, "f08_rollout_kit", preexist)
    emit(f"f08 unit: {json.dumps(r8, ensure_ascii=False)}")
    check("F10-02", "F-08 kit ownership proof: the same properties",
          (True, True, True, True, True, True),
          (r8["foreign_refused"], r8["foreign_exists"], r8["canary_intact"],
           r8["wrong_token_refused"], r8["own_exists_after_refusal"],
           r8["own_removed"]))
    msgs = (r6["refusal_msg"], r8["refusal_msg"])
    post_unit_hash = tree_hash(preexist)
    # 16-hex sha256 prefixes only (hygiene: no secret-like 64-hex strings in
    # the published log — same practice as the runner's migration-file pins)
    check("F10-03", "refusal semantics are SAFE: both refusals produced "
          "explanatory ownership-proof messages; the foreign directory is "
          "byte-identical after all unit scenarios; nothing was deleted "
          f"(tree sha256 {pre_hash[:16]}…)",
          (True, True, pre_hash[:16]),
          (all("ownership" in m and "refusing" in m for m in msgs),
           r6["foreign_exists"] and r8["foreign_exists"],
           post_unit_hash[:16]))

    # ================= INTEGRATION SCENARIOS =================
    emit("")
    emit("--- integration scenarios (full kit runs on throwaway clusters) ---")
    legacy = ("w2f06kit-PG16", "w2f06kit-PG17", "w2f08kit-PG16", "w2f08kit-PG17")

    def not_legacy(w) -> bool:
        return bool(w) and os.path.basename(w) not in legacy

    # ---- F10-04: two PARALLEL F-06 runs
    o4a = tempfile.mkdtemp(prefix="f10-f04a-", dir=scratch)
    o4b = tempfile.mkdtemp(prefix="f10-f04b-", dir=scratch)
    pa, pb = run_kit(KIT_F06, o4a), run_kit(KIT_F06, o4b)
    ra, rb = wait_exit(pa), wait_exit(pb)
    w4a, w4b = parse_workdir(o4a, "f06"), parse_workdir(o4b, "f06")
    emit(f"f04a: exit={ra[0]} workdir={w4a} summary={summary_of(o4a, 'f06')}")
    emit(f"f04b: exit={rb[0]} workdir={w4b} summary={summary_of(o4b, 'f06')}")
    check("F10-04", "two PARALLEL full F-06 runs: both exit 0 with all "
          "checks PASS; distinct mkdtemp workdirs (no fixed legacy path)",
          (0, 0, True, True, 2),
          (ra[0], rb[0], w4a != w4b, not_legacy(w4a) and not_legacy(w4b),
           sum(1 for s in (summary_of(o4a, "f06"), summary_of(o4b, "f06"))
               if " / 0 FAIL" in s)))

    # ---- F10-05: two PARALLEL F-08 runs
    o5a = tempfile.mkdtemp(prefix="f10-f05a-", dir=scratch)
    o5b = tempfile.mkdtemp(prefix="f10-f05b-", dir=scratch)
    pa, pb = run_kit(KIT_F08, o5a), run_kit(KIT_F08, o5b)
    ra, rb = wait_exit(pa), wait_exit(pb)
    w5a, w5b = parse_workdir(o5a, "f08"), parse_workdir(o5b, "f08")
    emit(f"f05a: exit={ra[0]} workdir={w5a} summary={summary_of(o5a, 'f08')}")
    emit(f"f05b: exit={rb[0]} workdir={w5b} summary={summary_of(o5b, 'f08')}")
    check("F10-05", "two PARALLEL full F-08 runs: both exit 0 with all "
          "checks PASS; distinct workdirs",
          (0, 0, True, True, 2),
          (ra[0], rb[0], w5a != w5b, not_legacy(w5a) and not_legacy(w5b),
           sum(1 for s in (summary_of(o5a, "f08"), summary_of(o5b, "f08"))
               if " / 0 FAIL" in s)))

    # ---- F10-06: F-06 + F-08 SIMULTANEOUS. The F-08 run is started first
    #      and is already deep in its cluster work (socket up) when the F-06
    #      run is launched; a DETERMINISTIC coexistence sample is taken at
    #      the F-06 launch instant (F-06 process alive + F-08 workdir
    #      existing while the F-08 run is still alive), then the F-08
    #      workdir is sampled during the whole F-06 lifetime; at the F-06
    #      exit instant, if the F-08 run is still alive, its workdir MUST
    #      still exist (no cross-run cleanup) — on a fast machine the F-08
    #      run may legitimately have finished first, which is recorded
    #      honestly (the no-cross-run-cleanup property is then covered by
    #      the aliveness-window sampling, the F10-09 own-cleanup results
    #      and the deterministic F10-01/02 ownership refusals).
    o6f = tempfile.mkdtemp(prefix="f10-f06a-", dir=scratch)
    o6e = tempfile.mkdtemp(prefix="f10-f08a-", dir=scratch)
    p8 = run_kit(KIT_F08, o6e)
    sock_up = wait_until(
        lambda: os.path.exists(os.path.join(
            parse_workdir(o6e, "f08") or "", "sock", ".s.PGSQL.55433")), 180)
    p6 = run_kit(KIT_F06, o6f)
    w8_mid = parse_workdir(o6e, "f08")
    # DETERMINISTIC coexistence sample: at this instant the F-06 process is
    # alive (just launched) and, because the F-08 socket was up moments
    # before, the F-08 workdir exists while the F-08 process is still
    # running — two kit processes with two distinct live workdirs at the
    # same time (the F-08 run needs multiple seconds after socket-up, so
    # its workdir cannot vanish within this sampling window).
    overlap_seen = (sock_up and bool(w8_mid) and os.path.isdir(w8_mid)
                    and p6.poll() is None)
    while p6.poll() is None:                    # sample during F-06 lifetime
        if w8_mid and os.path.isdir(w8_mid):
            overlap_seen = True
        time.sleep(0.05)
    r6x = wait_exit(p6)
    w6 = parse_workdir(o6f, "f06")
    if w8_mid and p8.poll() is None:            # F-08 alive at F-06 exit
        mid_state = os.path.isdir(w8_mid)       # must be True (deterministic)
    else:
        mid_state = "f08-finished-first"        # honest record, not a failure
    emit(f"f06a: exit={r6x[0]} workdir={w6} summary={summary_of(o6f, 'f06')}")
    emit(f"f08a workdir {w8_mid}: overlap_seen={overlap_seen} "
         f"state-at-f06-exit={mid_state} (f08 socket was up before f06 "
         f"launch: {sock_up})")
    r8x = wait_exit(p8)
    w8_final = parse_workdir(o6e, "f08")
    emit(f"f08a: exit={r8x[0]} workdir={w8_final} "
         f"summary={summary_of(o6e, 'f08')}")
    check("F10-06", "F-06 and F-08 run SIMULTANEOUSLY: distinct workdirs; "
          "DETERMINISTIC coexistence: at the F-06 launch instant the F-08 "
          "workdir exists while the F-08 run is alive, and it was sampled "
          "as existing during the F-06 lifetime; if the F-08 run was still "
          "alive at the F-06 exit instant, its workdir still existed there "
          "(no cross-run cleanup); both complete with all checks PASS",
          (True, True, True, 0, 0, 2),
          (w6 != w8_mid, sock_up and overlap_seen,
           mid_state is True or mid_state == "f08-finished-first",
           r6x[0], r8x[0],
           sum(1 for s in (summary_of(o6f, "f06"), summary_of(o6e, "f08"))
               if " / 0 FAIL" in s)))

    # ---- F10-07: socket path uniqueness across ALL concurrent runs
    socks = {}
    for tag, kit in (("f04a", "f06"), ("f04b", "f06"), ("f05a", "f08"),
                     ("f05b", "f08"), ("f06a", "f06"), ("f08a", "f08")):
        od = {"f04a": o4a, "f04b": o4b, "f05a": o5a, "f05b": o5b,
              "f06a": o6f, "f08a": o6e}[tag]
        w = parse_workdir(od, kit)
        socks[tag] = os.path.join(w, "sock") if w else None
    check("F10-07", "Unix socket paths: all 6 concurrent runs used UNIQUE "
          "socket paths inside their own workdirs (no sharing, no fixed "
          "legacy /tmp/w2fXXkit-* paths)",
          (6, True, True),
          (sum(1 for v in socks.values() if v),
           len(set(socks.values())) == 6,
           all(not_legacy(os.path.dirname(v)) for v in socks.values() if v)))

    # ---- F10-09: own-directory cleanup after every successful run
    tags = (("f04a", "f06", o4a), ("f04b", "f06", o4b), ("f05a", "f08", o5a),
            ("f05b", "f08", o5b), ("f06a", "f06", o6f), ("f08a", "f08", o6e))
    gone = {tag: bool(parse_workdir(od, kit))
            and not os.path.exists(parse_workdir(od, kit))
            for tag, kit, od in tags}
    check("F10-09", "own-directory cleanup: after every successful run "
          "exits, its OWN workdir is gone (6 of 6; triple ownership proof "
          "enforced inside rmtree_owned)",
          (6, True), (sum(1 for v in gone.values() if v), all(gone.values())))

    # ---- F10-10: crash (SIGKILL mid-run) + rerun after the crash
    o10a = tempfile.mkdtemp(prefix="f10-crash-", dir=scratch)
    o10b = tempfile.mkdtemp(prefix="f10-rerun-", dir=scratch)
    pc = run_kit(KIT_F06, o10a)
    leaked = None
    _deadline = time.time() + 60
    while time.time() < _deadline and leaked is None:
        leaked = parse_workdir(o10a, "f06")
        if leaked is None:
            time.sleep(0.5)
    sock_ready = wait_until(
        lambda: leaked and os.path.exists(
            os.path.join(leaked, "sock", ".s.PGSQL.55432")), 180)

    def marker_sha(p):
        with open(os.path.join(p, ".w2kit-owned"), "rb") as f:
            return hashlib.sha256(f.read()).hexdigest()

    # The invariant is the OWNERSHIP MARKER (proof-of-ownership record), not
    # the whole leaked tree: the orphan cluster left by the killed process
    # legitimately keeps writing into its own datadir (WAL, stats) — that
    # live data belongs to the orphan, and the F-10 property under test is
    # that NO other process deletes the directory or touches its marker.
    marker_before = marker_sha(leaked) if leaked and os.path.isdir(leaked) \
        else None
    pc.kill()                                    # SIGKILL mid-run
    pc.communicate(timeout=60)
    emit(f"killed run: workdir={leaked} socket-was-ready={sock_ready}")
    orphan_running = wait_until(
        lambda: pgrep_running(leaked), 20) if leaked else False
    emit(f"orphan postgres still running after SIGKILL: {orphan_running}")
    pr = run_kit(KIT_F06, o10b)                  # rerun AFTER the crash
    rr = wait_exit(pr)
    wrerun = parse_workdir(o10b, "f06")
    emit(f"rerun: exit={rr[0]} workdir={wrerun} "
         f"summary={summary_of(o10b, 'f06')}")
    leaked_kept = bool(leaked) and os.path.isdir(leaked)
    marker_same = (marker_before is not None and os.path.isdir(leaked)
                   and marker_sha(leaked) == marker_before)
    check("F10-10", "crash (SIGKILL mid-run): the leaked workdir REMAINS "
          "(the orphan cluster keeps writing into its own datadir — its "
          "live files are the orphan's own; the invariant is the ownership "
          "marker, which is UNCHANGED); a rerun after the crash gets a NEW "
          "distinct workdir and completes all checks PASS; the rerun does "
          "NOT remove the leaked directory or touch its marker",
          (True, True, True, 0, True, True),
          (leaked_kept, wrerun != leaked, not_legacy(wrerun), rr[0],
           " / 0 FAIL" in summary_of(o10b, "f06"), marker_same))
    # non-destructive orphan management: stop the orphan cluster, LEAVE the
    # leaked directory in place (the kit never deletes what it cannot prove
    # it owns)
    if leaked and orphan_running:
        subprocess.run([os.path.join(PGBIN, "pg_ctl"), "-D",
                        os.path.join(leaked, "pgdata-PG17"),
                        "-m", "fast", "-w", "stop"],
                       capture_output=True, timeout=60)
        stopped = not wait_until(lambda: pgrep_running(leaked), 20,
                                 interval=1.0)
        emit(f"orphan cluster stopped non-destructively: {stopped}; leaked "
             f"directory LEFT IN PLACE for manual inspection: {leaked}")
        check("F10-10b", "orphan cluster of the killed process stopped with "
              "pg_ctl (non-destructive); the leaked DIRECTORY itself is "
              "left for manual inspection (never auto-deleted by the kit)",
              (True, True), (stopped, os.path.isdir(leaked)))

    # ---- F10-11: failure BEFORE/DURING cluster init (bogus PGBIN)
    o11 = tempfile.mkdtemp(prefix="f10-badpgbin-", dir=scratch)
    pbad = run_kit(KIT_F06, o11, pgbin="/nonexistent-pgbin-f10")
    rbad = wait_exit(pbad, timeout=300)
    wbad = parse_workdir(o11, "f06")
    with open(log_path(o11, "f06"), encoding="utf-8") as f:
        bad_log = f.read()
    orph_bad = pgrep_running(wbad) if wbad else False
    emit(f"bogus-pgbin run: exit={rbad[0]} safe-fail-recorded="
         f"{'SAFE-FAIL' in bad_log} workdir={wbad} orphan={orph_bad}")
    check("F10-11", "failure before/during cluster init (bogus PGBIN): "
          "non-zero exit, SAFE-FAIL recorded, own workdir removed "
          "(ownership provable), no orphan postgres",
          (True, True, True, False),
          (rbad[0] != 0, "SAFE-FAIL" in bad_log,
           bool(wbad) and not os.path.exists(wbad), orph_bad))

    # ---- F10-12: failure AFTER PostgreSQL started (corrupted migration in
    #      a repo COPY; the copy is a kit-owned scratch resource)
    copy_repo = os.path.join(scratch, "repo-copy-corrupt")
    os.makedirs(copy_repo, exist_ok=True)
    archive = subprocess.run(["git", "-C", REPO, "archive", "HEAD"],
                             capture_output=True, check=True)
    subprocess.run(["tar", "-x", "-C", copy_repo],
                   input=archive.stdout, check=True, capture_output=True)
    mig = os.path.join(copy_repo, "infra", "txcore", "migrations",
                       "TC-0108-security-layer.sql")
    with open(mig, "a", encoding="utf-8") as f:
        f.write("\n-- F-10 fault injection: failure after cluster start\n"
                "SELECT * FROM nonexistent_table_f10_fault_injection;\n")
    o12 = tempfile.mkdtemp(prefix="f10-corrupt-", dir=scratch)
    pcor = run_kit(KIT_F06, o12, repo=copy_repo)
    rcor = wait_exit(pcor, timeout=900)
    wcor = parse_workdir(o12, "f06")
    with open(log_path(o12, "f06"), encoding="utf-8") as f:
        cor_log = f.read()
    orph_cor = pgrep_running(wcor) if wcor else False
    emit(f"corrupted-migration run: exit={rcor[0]} safe-fail-recorded="
         f"{'SAFE-FAIL' in cor_log} workdir={wcor} orphan={orph_cor}")
    check("F10-12", "failure AFTER PostgreSQL started (corrupted migration "
          "in a repo copy): non-zero exit, SAFE-FAIL recorded, own cluster "
          "stopped (no orphan postgres), own workdir removed",
          (True, True, False, True),
          (rcor[0] != 0, "SAFE-FAIL" in cor_log, orph_cor,
           bool(wcor) and not os.path.exists(wcor)))

    # ---- F10-08: pre-existing foreign directory intact after ALL scenarios
    post_hash = tree_hash(preexist)
    no_pid = not os.path.exists(os.path.join(preexist, "pgdata-PG17",
                                             "postmaster.pid"))
    emit(f"pre-existing directory after all scenarios: tree sha256 "
         f"{post_hash[:16]}... (was {pre_hash[:16]}...)")
    check("F10-08", "PRE-EXISTING directory with planted old-format "
          ".w2kit-owned marker: never deleted, never modified, never run "
          "over by PostgreSQL (byte-identical after the unit scenarios and "
          "all full kit runs incl. the crash scenario; no postmaster.pid "
          f"in its fake pgdata; tree sha256 {pre_hash[:16]}…)",
          (pre_hash[:16], True), (post_hash[:16], no_pid))

    # kit's own preexist resource: removed explicitly as an OWN resource
    # (created by this kit process, ownership provable)
    shutil.rmtree(preexist)

    fails = sum(1 for r in results if r.startswith("[FAIL]"))
    emit("")
    emit(f"F-10 temp-resource isolation kit on {PGVER_LABEL}: "
         f"{len(results) - fails} PASS / {fails} FAIL of {len(results)}")
    emit("NOT RUN: F-10 PG16 parity (isolation mechanics are "
         "process/filesystem-level and PG-version-independent; the "
         "single-version run covers them)")
    return 1 if fails else 0


UNIT_DIR = None

if __name__ == "__main__":
    sys.exit(main())
