# Block A — Independent Security Audit & Ubuntu Server Rehearsal Package

Publication of the complete independent audit evidence package for **Block A** of
[PR #121](https://github.com/avsuglobov/Var3-Qwen/pull/121) (`architecture/w2-1-1d-e-f06-f02-implementation`).

This publication is **evidence only**. It is not remediation, not security acceptance,
not permission to execute critical operations and not authorization to deploy anything.

---

## A. Package identity

| Field | Value |
|---|---|
| Audit name | Independent technical audit of Block A (Model B PostgreSQL transactional core / SECURITY DEFINER routine / role model) + Ubuntu Server rehearsal |
| Role of the auditor | Independent Senior Security Auditor / PostgreSQL Security Engineer / Linux Infrastructure Engineer (not a PR author) |
| Completion date | 2026-12-21, 09:55–10:30 UTC |
| Repository | https://github.com/avsuglobov/Var3-Qwen |
| Audited branch | `architecture/w2-1-1d-e-f06-f02-implementation` |
| Audited commit (exact HEAD verified by the audit) | **`1606c1a6be579c6e60f3e91779725f021dd2fdb0`** — commit «docs(block-a): record scoped CI checks», 2026-12-21T10:03:19Z |
| PR number and status at the time of the audit | PR #121: OPEN, unmerged; base `main` @ `21fa8378b85b70593cf24cef5025c9e8a008834c`; 132 commits, 33 files, +4051/−10 |
| CI at the audited HEAD | 22 check runs, all completed/success (verified ~10:28 UTC) |
| Ubuntu Server version | **No Ubuntu VM existed.** The audit environment was an isolated Linux **container** (Debian GNU/Linux 13 "trixie", kernel 5.10.134, PID1=tini, no hypervisor, no systemd). The container was never claimed to be a VM. See `UBUNTU_SERVER_ENVIRONMENT.md`. |
| PostgreSQL versions tested | 16.16 and 17.12 (PGDG server binaries, disposable user-space, socket-only or 127.0.0.1-only clusters) |
| Overall verdicts (as written by the auditor) | **AUDIT PASSED WITH FINDINGS** (0 CRITICAL / 1 HIGH / 2 MEDIUM / 1 LOW / 2 INFORMATIONAL) and **REHEARSAL PARTIAL** |

## B. Package contents

```text
docs/audits/block-a-ubuntu-rehearsal/
├── README.md                        ← this file (navigation & interpretation; not part of the original audit)
├── AUDIT_REPORT.md                  ← full independent audit report A1–A6 + Task B summary (authoritative)
├── FINDINGS.md                      ← findings F-01…F-07, positive confirmations C-01…C-12 (authoritative)
├── BLOCK_A_ACCEPTANCE_MATRIX.md     ← acceptance criteria vs actual status (authoritative)
├── NEXT_STEPS.md                    ← prioritized remediation P0/P1/P2 (authoritative)
├── POSTGRESQL_SECURITY_RESULTS.md   ← PG16/PG17 Model B install + catalog/privilege facts + GRANT/REVOKE evidence
├── ADVERSARIAL_TEST_RESULTS.md      ← negative tests: command → expectation → fact → proof
├── RECOVERY_TEST_RESULTS.md         ← recovery scenarios R-1…R-17 (+ explicitly NOT RUN items)
├── UBUNTU_SERVER_ENVIRONMENT.md     ← honest environment inventory (VM impossible; container used)
├── UBUNTU_INSTALL_REHEARSAL.md      ← install rehearsal runbook + what was actually executed
├── EVIDENCE_INDEX.md                ← map of every evidence log and script (authoritative inventory)
├── FILE_MANIFEST.sha256             ← SHA-256 manifest of all published files (except itself)
├── evidence/                        ← 12 original evidence logs, filenames and contents unchanged
└── scripts/                         ← 5 original audit reproduction scripts, contents unchanged
```

All `*.md` reports and all files under `evidence/` and `scripts/` are **byte-identical copies**
of the audit producer's originals (no redactions, no rewrites). Only `README.md` and
`FILE_MANIFEST.sha256` were added for publication.

### Evidence logs (`evidence/`)

| Log | Content |
|---|---|
| `log-full-matrix-pg16-pg17-run2.txt` | **Final** full W-2.1.1b provisioning tool matrix run on real PG16.16+PG17.12 (314 PASS / 0 FAIL) |
| `log-full-matrix-pg16-pg17.txt` | First run of the same matrix: 2 FAIL caused by a missing npm package (`pg`) — environment defect, kept as an honest record |
| `log-static-guard-selftest.txt` | Selftest guards without PG (cleanup guard, provision tool, bootstrap static guards, TAC-09 selftest + unittest) |
| `log-preflight-pg16-pg17.txt` | OFQ-1 read-only preflight on disposable PG16/PG17 (10+10 ok) |
| `log-phase0-python-suites.txt` | 114 Phase 0 Python suite tests (trust contracts, execution gate, audit cursor, reconciliation, attestor offline, …) |
| `log-adversarial-db-pg16-pg17.txt` | Dedicated DB adversarial suite: CAT/DEN/IDX/JRN/ADV/GAP/RVK on PG16+PG17 (28+28 PASS; GAP1/GAP2 are findings, not passes) |
| `log-contract-adversarial.txt` | Permit/nonce/hold/ACK contract probes AP-1..9, GATE-1..8, ACK-1..6 (24 PASS) |
| `log-tac09-adversarial.txt` | TAC-09 scanner probes: 12 confirmed + 3 observations (BOM-less UTF-16 bypass, finding F-03) |
| `log-attestor-rehearsal.txt` | Attestor rehearsal S1–S17 with synthetic CA/TLS PG16 under userns-root: 13 clean STOP exit=2, 4 crashes (finding F-04) |
| `log-cli-failclosed-and-checksum.txt` | CLI `ofq1_corrective_wave.py` fail-closed STOP exit=2 |
| `log-ddl-checksum-parity.txt` | DDL sha256 Python↔SQL parity (`7bc86359f1ec96f3dbafa314bde5ea5c09dd43face8d81f4746cfaf911160f61`) |
| `log-systemd-and-drift-notes.txt` | `systemd-analyze verify` (exit 0), `systemctl is-system-running` = offline, drift-test notes |

### Reproduction scripts (`scripts/`)

| Script | Purpose |
|---|---|
| `scripts/adversarial_db_suite.py` | Standalone adversarial suite: creates disposable PG16/PG17 clusters, applies the checked-in bootstrap SQL verbatim, runs the attacks, revokes temporary EXECUTE with proof, destroys everything |
| `scripts/run_preflight_matrix.sh` | Disposable TCP-on-127.0.0.1 PG16/17 clusters for the read-only preflight tests (replicates the CI service) |
| `scripts/attestor_rehearsal.sh` | Full attestor rehearsal: synthetic PKI, TLS PG16, scenarios S1–S17, final mutation inventory |
| `scripts/contract_adversarial.py` | Permit/nonce/hold/ACK contract adversarial probes (Ed25519, synthetic keys generated at runtime) |
| `scripts/tac09_adversarial.py` | TAC-09 scanner adversarial probes |

**Script limitations (environment-specific):** the scripts contain absolute paths of the
audit sandbox (`/home/z/my-project/var3q/infra/txcore`, `/home/z/pgroot/usr/lib/postgresql/{16,17}/bin`,
`/home/z/my-project/download/audit-results/block-a-ubuntu-rehearsal/evidence`, `/tmp/...`) and
require `psycopg` 3.x, `cryptography`, `openssl`, and user-space PGDG PostgreSQL binaries.
They are audit artifacts, **not production tooling**; they were **not executed during this
publication**, they connect only to disposable local clusters by design, and they must never
be pointed at any shared, staging or production database.

## C. Evidence completeness

| Item | Count / status |
|---|---|
| Reports (main `*.md`) | 10 |
| Evidence logs (`evidence/*.txt`) | 12 (all 12 referenced by `EVIDENCE_INDEX.md` are present; every included log is accounted for in the index) |
| Reproduction scripts (`scripts/`) | 5 (all 5 listed in `EVIDENCE_INDEX.md` §2 are present) |
| Additional publication files | 2 (`README.md`, `FILE_MANIFEST.sha256`) |
| Missing files | None from the declared package. Note: the original package directory contained only reports and `evidence/`; the five scripts were discovered in the audit producer's `scripts/` working directory and are published here under the package's own `scripts/` subdirectory, matching `EVIDENCE_INDEX.md` §2. Two raw intermediate run directories (`provision-out-audit*`) existed in the auditor's repository clone but were not part of the delivered package inventory; their substantive results are captured in `evidence/log-full-matrix-pg16-pg17*.txt`. |
| Redactions | None. No file required redaction; no secrets were found (scan covered reports, logs and scripts). |
| Manifest verification | PASS — each SHA-256 in `FILE_MANIFEST.sha256` was recomputed from the staged publication copies before the commit, and the manifest was re-verified after publication (`sha256sum -c FILE_MANIFEST.sha256` from this directory). |

## D. Audit scope (A1–A6, as recorded in `AUDIT_REPORT.md`)

- **A1 — SECURITY DEFINER routine** `ops.apply_ofq1_corrective_wave(text,uuid,text)`:
  16-point check (ownership, `prosecdef`, pinned `search_path=pg_catalog`, schema-qualified
  objects, temp-shadow resistance, `session_user`/`current_user` identity checks, role/membership
  revalidation, ACLs, runner denials, EXECUTE withholding, parameter validation, lock timeout,
  full unique-index structure checks, DDL+journal atomicity, replay protection, partial-failure
  behavior). 12 of 16 PASS; 2 PARTIAL (F-01 table-level relacl drift, F-02 runtime re-check of
  own ACL); F-06 documented Phase 1 limitation.
- **A2 — Model B / PostgreSQL 16 & 17**: factual role attributes, memberships, ownership,
  table/schema/function privileges verified via system catalogs and real privilege checks on
  both 16.16 and 17.12.
- **A3 — audit provider / permit / execution hold**: Phase 0 contracts + deny-by-default
  implemented and tested (114 suite tests + 24 contract probes); Phase 1 **not implemented** —
  no external append-only/WORM provider, no production hold service, no server-side
  permit/audit/hold composition in the routine. Critical operations remain disabled.
- **A4 — adversarial testing**: real negative executions recorded in
  `ADVERSARIAL_TEST_RESULTS.md` (command → expectation → fact → proof); PG16 28 PASS /
  PG17 28 PASS; 2 GAPs recorded as findings F-01/F-02, not as passes.
- **A5 — TAC-09 artifact scanner**: gzip (incl. bomb-bound, corrupted, truncated, concatenated),
  UTF-16 with BOM, Base64, nesting, oversized rejection before read; limitation F-03
  (BOM-less UTF-16 bypass, LOW).
- **A6 — finding classification**: F-01 (MEDIUM), F-02 (MEDIUM), F-03 (LOW), F-04 (HIGH),
  F-05 (LOW), F-06 (INFORMATIONAL), F-07 (INFORMATIONAL) + positive confirmations C-01…C-12.

Task B (rehearsal) coverage is recorded in `UBUNTU_SERVER_ENVIRONMENT.md`,
`UBUNTU_INSTALL_REHEARSAL.md`, `ADVERSARIAL_TEST_RESULTS.md` §4 and `RECOVERY_TEST_RESULTS.md`
(B1 environment; B3/B4 install & fail-closed scenarios S1–S17; B5 recovery R-1…R-17).

## E. Interpretation — what is and is not established

**Implemented and tested (runtime evidence):** Model B role boundary on PG16/PG17;
SECURITY DEFINER routine with pinned `search_path`, identity checks, index-structure checks,
DDL+journal atomicity, idempotency, lock timeout; CLI fail-closed; Phase 0 trust contracts
and execution-gate state machine; TAC-09 scanner (with documented F-03 gap); temporary
EXECUTE grants inside disposable databases, each revoked with proof (RVK1–RVK4).

**Independently verified by this audit:** everything listed above was executed by the
independent auditor against disposable PG 16.16/17.12 clusters and synthetic TLS material —
542 PASS positions + 13 clean fail-closed STOPs across 559 executed items; 0 code-caused FAIL.

**Not verified / unverified:** real Ubuntu Server VM behavior; systemd unit start/restart;
post-reboot behavior; `drift_check_negative_tests.py` locally (NOT RUN, CI success);
Phase 1 provider/hold integration (nothing to test — not built).

**Failed:** attestor normal path — 4 of 17 scenarios crash before the final gate
(F-04, HIGH, `conn.info.ssl_in_use` does not exist in psycopg3; CI does not catch it).

**Blocked by external infrastructure:** full VM rehearsal (no hypervisor in the audit
sandbox); systemd runtime; external append-only/WORM audit provider and independently
controlled execution-hold service (Phase 1 — not yet selected/deployed).

**Required before acceptance (per `NEXT_STEPS.md`):** fix F-01/F-02 (runtime ACL drift
checks) with regression tests; fix F-04 (attestor TLS inspection); fix F-03/F-05;
integrate Phase 1 external trust infrastructure; real Ubuntu Server rehearsal;
fresh independent review of the exact final HEAD; owner decision on global exit criteria.

**This package does NOT mean:** Block A accepted, critical operations permitted, EXECUTE
granted, PR #121 approved for merge, or any deployment authorized. As of publication,
critical operations remain **DISABLED**, no operational EXECUTE is granted, PR #121 remains
**open and unmerged**, and none of the audit recommendations have been implemented by this
publication.

---

## Integrity verification

```bash
sha256sum -c FILE_MANIFEST.sha256
```

`FILE_MANIFEST.sha256` covers every file in this directory except itself. The published
reports, evidence logs and scripts are byte-identical to the auditor's originals; no
redaction table is needed because no redactions were made.
