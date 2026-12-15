#!/usr/bin/env python3
"""v1.5.1 result consistency checker (fixes the v1.5 `or True` tautology).

Verifies, strictly and without bypasses, for EACH of the six official runs
(PG16 run1..run3, PG17 run1..run3):
  1.  the results JSON exists and parses;
  2.  the required fields are present: version, run_id, run_label,
      started_at, finished_at, pg_version, environment, rows;
  3.  run_id is unique across all six runs;
  4.  run_label matches the concrete run;
  5.  the PostgreSQL version matches the expected one (16.16 / 17.12);
  6.  environment.TX_ONLY matches the version;
  7.  the test count matches the expected actual number (264);
  8.  there are no duplicate test IDs;
  9.  nfail == 0;
  10. every row has pass_ == true;
  11. there are no FATAL and no ERROR results;
  12. every row has expected, actual, duration_seconds and error fields;
  13. the test log exists;
  14. JSON and log agree on run_id, PostgreSQL version, PASS / FAIL / TOTAL
      and every test ID with its verdict (checked in both directions);
  15. every test from the JSONs is present in the traceability matrix;
  16. every test from the matrix is present in the JSONs;
  17. there are exactly six runs — no extra and no missing artifacts;
  18. timestamps are sane, ordered within each version, and belong to one
      series (no stale artifacts from older runs).

Exit code 0 = consistent; nonzero = INCONSISTENT (BLOCKED).
There are no `or True`, `assert True` or equivalent bypasses in this file.

Usage: v15_verify_consistency.py [OUTDIR] [TEST_TRACEABILITY_MATRIX.md]
"""
import datetime as _dt
import glob as _glob
import json
import os
import re
import sys

OUTDIR = sys.argv[1] if len(sys.argv) > 1 else "/home/z/my-project/work/v151/out"
MATRIX = (sys.argv[2] if len(sys.argv) > 2
          else os.path.join(os.path.dirname(os.path.abspath(__file__)),
                            "TEST_TRACEABILITY_MATRIX.md"))
EXPECT_TOTAL = 264                       # v1.5.1: 263 (v1.5) + LR-17
EXPECT_PG = {16: "PostgreSQL 16.16", 17: "PostgreSQL 17.12"}
SERIES_WINDOW_S = 6 * 3600               # all six runs must fit in one session
RUNS = [(16, "run1"), (16, "run2"), (16, "run3"),
        (17, "run1"), (17, "run2"), (17, "run3")]

fails = []


def check(cond, msg):
    if not cond:
        fails.append(msg)


def parse_ts(s):
    try:
        return _dt.datetime.fromisoformat(s)
    except Exception:
        return None


# ---- 17. exactly six runs, no extra and no missing artifacts ----------------
expected_files = {f"results_{v}_{r}.json" for v, r in RUNS} | \
                 {f"test-log-{v}-{r}.txt" for v, r in RUNS}
present = {os.path.basename(p) for p in
           _glob.glob(os.path.join(OUTDIR, "results_1[67]_run*.json"))}
present |= {os.path.basename(p) for p in
            _glob.glob(os.path.join(OUTDIR, "test-log-1[67]-run*.txt"))}
extra = present - expected_files
check(not extra, f"unexpected extra run artifacts: {sorted(extra)}")

# ---- traceability matrix test IDs -------------------------------------------
matrix_ids = set()
matrix_text = open(MATRIX).read()
# range "PREFIX-01…45" (end may be a bare number)
for m in re.finditer(r"([A-Z][A-Z0-9-]*-\d+)…(?:([A-Z][A-Z0-9-]*-))?(\d+)", matrix_text):
    a = m.group(1)
    pa, na = a.rsplit("-", 1)
    pb = m.group(2) or pa + "-"
    nb = m.group(3)
    if pb == pa + "-":
        for i in range(int(na), int(nb) + 1):
            matrix_ids.add(f"{pa}-{i:0{len(na)}d}")
    else:
        matrix_ids.add(a); matrix_ids.add(pb + nb)
# slash pair "PREFIX-01/02"
for m in re.finditer(r"\b([A-Z][A-Z0-9-]*-\d+)/(\d+)\b", matrix_text):
    a = m.group(1); pa, na = a.rsplit("-", 1)
    matrix_ids.add(a)
    matrix_ids.add(f"{pa}-{m.group(2)}")
# bare single IDs
for m in re.finditer(r"\b([A-Z][A-Z0-9-]*-\d+)\b", matrix_text):
    matrix_ids.add(m.group(1))
# prose mentions that are NOT v1.5.1 test-set IDs
matrix_ids -= {"TX-1", "TX-2", "UNK-01"}

all_ids = set()
all_run_ids = []
stamps = {}
for ver, run in RUNS:
    tag = f"{ver}_{run}"
    jp = os.path.join(OUTDIR, f"results_{tag}.json")
    lp = os.path.join(OUTDIR, f"test-log-{ver}-{run}.txt")
    # 1 + 13
    check(os.path.exists(jp), f"{tag}: results JSON missing")
    check(os.path.exists(lp), f"{tag}: test log missing")
    if not (os.path.exists(jp) and os.path.exists(lp)):
        continue
    try:
        with open(jp) as f:
            d = json.load(f)
    except Exception as e:
        fails.append(f"{tag}: results JSON does not parse: {e}")
        continue

    # 2
    for field in ("version", "run_id", "run_label", "started_at",
                  "finished_at", "pg_version", "environment", "rows"):
        check(field in d, f"{tag}: JSON missing field {field}")

    # 4 + 5 + 6
    check(d.get("run_label") == run, f"{tag}: run_label {d.get('run_label')!r} != {run!r}")
    check(d.get("version") == ver, f"{tag}: version field {d.get('version')!r} != {ver}")
    check(str(d.get("pg_version", "")).startswith(EXPECT_PG[ver]),
          f"{tag}: pg_version {str(d.get('pg_version'))[:40]!r}... does not start "
          f"with {EXPECT_PG[ver]!r}")
    check(d.get("environment", {}).get("TX_ONLY") == str(ver),
          f"{tag}: environment.TX_ONLY "
          f"{d.get('environment', {}).get('TX_ONLY')!r} != {str(ver)!r}")

    # 3 (uniqueness across the six runs)
    rid = d.get("run_id")
    all_run_ids.append(rid)
    check(isinstance(rid, str) and rid.startswith(run + "-"),
          f"{tag}: run_id {rid!r} does not correspond to run {run!r}")

    rows = d.get("rows", [])
    ids = [r.get("id") for r in rows]

    # 7 + 8
    check(len(rows) == EXPECT_TOTAL,
          f"{tag}: {len(rows)} tests, expected {EXPECT_TOTAL}")
    check(len(ids) == len(set(ids)), f"{tag}: duplicate test IDs")

    npass = sum(1 for r in rows if r.get("pass_"))
    nfail = len(rows) - npass

    # 9 + 10 + 11 (strict — the v1.5 `or True` bypass is gone)
    check(nfail == 0, f"{tag}: {nfail} FAIL rows present")
    check(all(r.get("pass_") is True for r in rows),
          f"{tag}: not every row has pass_ == true")
    check("FATAL" not in ids, f"{tag}: FATAL row present")
    check(all(r.get("error") is None for r in rows),
          f"{tag}: rows with a non-null error present")

    # 12
    for r in rows:
        for field in ("expected", "actual", "duration_seconds", "error"):
            check(field in r, f"{tag}/{r.get('id')}: row missing {field}")

    # 14 JSON <-> log
    log = open(lp).read()
    m = re.search(r"PASS (\d+) / FAIL (\d+) / TOTAL (\d+)", log)
    check(m is not None, f"{tag}: log lacks the totals line")
    if m:
        check((int(m.group(1)), int(m.group(2)), int(m.group(3)))
              == (npass, nfail, len(rows)),
              f"{tag}: log totals {m.groups()} != JSON ({npass},{nfail},{len(rows)})")
    check(rid in log, f"{tag}: log lacks run_id {rid}")
    check(d.get("pg_version", "") in log, f"{tag}: log lacks the pg_version string")
    pairs = re.findall(r"\[(PASS|FAIL)\] ([A-Z][A-Z0-9-]*-\d+):", log)
    verdicts = {i: v for v, i in pairs}
    for r in rows:
        check(r.get("id") in verdicts, f"{tag}: {r.get('id')} missing from the log")
        v = verdicts.get(r.get("id"))
        expect = "PASS" if r.get("pass_") else "FAIL"
        check(v == expect,
              f"{tag}/{r.get('id')}: log says {v!r}, JSON says {expect!r}")
    extra_in_log = sorted(set(verdicts) - {i for i in ids if i})
    check(not extra_in_log,
          f"{tag}: log contains test IDs absent from the JSON: {extra_in_log}")
    all_ids |= {i for i in ids if i}

    # 18 timestamps: parseable, ordered, sane, non-stale
    started = parse_ts(d.get("started_at", ""))
    finished = parse_ts(d.get("finished_at", ""))
    check(started is not None and finished is not None,
          f"{tag}: started_at/finished_at are not parseable ISO timestamps")
    if started is not None and finished is not None:
        check(started < finished, f"{tag}: started_at is not before finished_at")
        dur = (finished - started).total_seconds()
        check(0 < dur < 3600, f"{tag}: run duration {dur}s is not sane")
        check(started <= _dt.datetime.now(_dt.timezone.utc) + _dt.timedelta(minutes=5),
              f"{tag}: started_at is in the future")
        stamps[tag] = (started, finished)
        # log header must carry the same run timestamps
        hm = re.search(r"^started: (\S+) \| finished: (\S+)$", log, re.M)
        check(hm is not None, f"{tag}: log lacks the started/finished header line")
        if hm:
            check(hm.group(1) == d.get("started_at"),
                  f"{tag}: log started timestamp != JSON started_at")
            lf = parse_ts(hm.group(2))
            check(lf is not None and abs((lf - finished).total_seconds()) <= 10,
                  f"{tag}: log finished timestamp deviates from JSON finished_at")

# 3 (uniqueness, after collecting all six)
check(len(all_run_ids) == 6 and len(set(all_run_ids)) == 6,
      f"run_id values are not unique across the six runs: {all_run_ids}")

# 18 (cont.): per-version run order + one-series window
for ver in (16, 17):
    seq = [stamps.get(f"{ver}_{r}") for r in ("run1", "run2", "run3")]
    if all(seq):
        for a, b in zip(seq, seq[1:]):
            check(a[0] <= b[0],
                  f"PG{ver}: run2/run3 started before the previous run "
                  f"({seq.index(a) + 1} before {seq.index(b) + 1}) — stale or "
                  f"out-of-order artifacts")
if len(stamps) == 6:
    lo = min(s for s, _ in stamps.values())
    hi = max(f for _, f in stamps.values())
    check((hi - lo).total_seconds() <= SERIES_WINDOW_S,
          f"the six runs span {(hi - lo).total_seconds() / 3600:.1f} h — they do "
          f"not belong to one series (stale artifacts suspected)")

# 15 + 16 matrix <-> JSONs (both directions)
missing_in_matrix = all_ids - matrix_ids
missing_in_runs = matrix_ids - all_ids
check(not missing_in_matrix,
      f"tests missing from the traceability matrix: {sorted(missing_in_matrix)}")
check(not missing_in_runs,
      f"matrix tests missing from the runs: {sorted(missing_in_runs)}")

print(f"runs checked: {len(stamps)}/6 | unique test IDs: {len(all_ids)} | "
      f"matrix IDs: {len(matrix_ids)}")
if fails:
    print(f"INCONSISTENT ({len(fails)} problems):")
    for f in fails:
        print(" -", f)
    sys.exit(1)
print("CONSISTENT: six runs, JSON<->log agreement exact, totals match, "
      "no duplicates, no FATAL, timestamps sane, matrix coverage exact.")
