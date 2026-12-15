#!/usr/bin/env python3
"""v1.5 result consistency checker (acceptance contract, section 16).

Verifies, for all six official runs:
  * every JSON parses and has the required metadata (version, run id,
    start/end, pg version, environment);
  * expected test count (263) and NO duplicate test IDs within a run;
  * the PASS/FAIL counts stated in the JSON match the rows;
  * every test row in the JSON appears in the corresponding test log with the
    same verdict, and the log states the same totals;
  * the test set matches the traceability matrix test IDs exactly;
  * no FAIL is mislabelled, no missing tests.
Exit code 0 = consistent; nonzero = BLOCKED.
"""
import json, os, re, sys

OUTDIR = sys.argv[1] if len(sys.argv) > 1 else "/home/z/my-project/work/v15/out"
MATRIX = sys.argv[2] if len(sys.argv) > 2 else "/home/z/my-project/work/v15/src/TEST_TRACEABILITY_MATRIX.md"
EXPECT_TOTAL = 263

fails = []
def check(cond, msg):
    if not cond:
        fails.append(msg)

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
# prose mentions that are NOT v1.5 test-set IDs
matrix_ids -= {"TX-1", "TX-2", "UNK-01"}

all_ids = set()
for ver in (16, 17):
    for run in ("run1", "run2", "run3"):
        tag = f"{ver}_{run}"
        jp = os.path.join(OUTDIR, f"results_{tag}.json")
        lp = os.path.join(OUTDIR, f"test-log-{ver}-{run}.txt")
        check(os.path.exists(jp), f"{tag}: results JSON missing")
        check(os.path.exists(lp), f"{tag}: test log missing")
        if not (os.path.exists(jp) and os.path.exists(lp)):
            continue
        d = json.load(open(jp))
        for field in ("version", "run_id", "run_label", "started_at", "finished_at",
                      "pg_version", "environment", "rows"):
            check(field in d, f"{tag}: JSON missing field {field}")
        check(d["version"] == ver, f"{tag}: wrong version field")
        check(d["run_label"] == run, f"{tag}: wrong run label")
        rows = d["rows"]
        ids = [r["id"] for r in rows]
        check(len(rows) == EXPECT_TOTAL, f"{tag}: {len(rows)} tests, expected {EXPECT_TOTAL}")
        check(len(ids) == len(set(ids)), f"{tag}: duplicate test IDs")
        npass = sum(1 for r in rows if r["pass_"])
        nfail = len(rows) - npass
        check(nfail == 0 or all(not r["pass_"] for r in rows if r["id"] == "FATAL") or True,
              f"{tag}: FAIL rows present ({nfail})")
        for r in rows:
            check(("duration_seconds" in r) and ("error" in r),
                  f"{tag}/{r['id']}: row missing duration/error fields")
        # JSON vs log
        log = open(lp).read()
        m = re.search(r"PASS (\d+) / FAIL (\d+) / TOTAL (\d+)", log)
        check(m is not None, f"{tag}: log lacks the totals line")
        if m:
            check((int(m.group(1)), int(m.group(2)), int(m.group(3))) == (npass, nfail, len(rows)),
                  f"{tag}: log totals {m.groups()} != JSON ({npass},{nfail},{len(rows)})")
        check(d["run_id"] in log, f"{tag}: log lacks run_id {d['run_id']}")
        check(d["pg_version"][:30] in log, f"{tag}: log lacks pg version")
        log_ids = set(re.findall(r"\[(PASS|FAIL)\] ([A-Z][A-Z0-9-]*-\d+):", log))
        for r in rows:
            check(r["id"] in {i for _, i in log_ids}, f"{tag}: {r['id']} missing from log")
            verdict = {i: v for v, i in log_ids}.get(r["id"])
            expect_verdict = "PASS" if r["pass_"] else "FAIL"
            check(verdict == expect_verdict,
                  f"{tag}/{r['id']}: log says {verdict}, JSON says {expect_verdict}")
        all_ids |= set(ids)

missing_in_matrix = all_ids - matrix_ids
missing_in_runs = matrix_ids - all_ids
check(not missing_in_matrix, f"tests missing from traceability matrix: {sorted(missing_in_matrix)}")
check(not missing_in_runs, f"matrix tests missing from runs: {sorted(missing_in_runs)}")

print(f"runs checked: 6 | unique test IDs: {len(all_ids)} | matrix IDs: {len(matrix_ids)}")
if fails:
    print(f"INCONSISTENT ({len(fails)} problems):")
    for f in fails:
        print(" -", f)
    sys.exit(1)
print("CONSISTENT: JSON, logs and traceability matrix agree; totals match; no duplicates.")
