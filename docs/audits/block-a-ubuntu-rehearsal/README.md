# Block A — Independent Security Audit & Ubuntu Server Rehearsal Package

Publication of the independent audit evidence package for **Block A** of
[PR #121](https://github.com/avsuglobov/Var3-Qwen/pull/121) (`architecture/w2-1-1d-e-f06-f02-implementation`).

This publication is **evidence only**. It is not remediation, not security acceptance,
not permission to execute critical operations and not authorization to deploy anything.

**Publication status (2026-12-21):** all **extracted** audit materials — 10 reports + 12 evidence
logs — are published here and are **byte-identical** to the originals inside the supplied archive
(byte-identity proven by git blob SHA equality against the extracted originals). **The original
ZIP archive itself is NOT published on this branch**: the available publication tooling can only
transport UTF-8 text and cannot deliver binary content byte-for-byte (verified empirically with a
temporary encoding probe, since removed). Because that archive is a mandatory part of the
publication, the pull-request step has been **halted** until it is published; see
[Original archive (supplied ZIP)](#original-archive-supplied-zip).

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
| Historical base at the time of the audit | `main` @ `21fa8378b85b70593cf24cef5025c9e8a008834c` (merge-base = base) |
| Publication branch | `audit/block-a-independent-security-audit-publication` |
| Publication base (fork point) | PR #121 head at branch creation: `bebc2743bd5837279954af1117718b1970b95c41` |
| PR #121 head at publication completion | `8c2d9b75ba217ba5de7d60a5fc1fa1b9d898a786` (the PR advanced during the publication window; recorded separately and not mixed with the audited SHA) |
| PR number and status at the time of the audit | PR #121: OPEN, unmerged; base `main` @ `21fa8378b85b70593cf24cef5025c9e8a008834c`; 132 commits, 33 files, +4051/−10 |
| CI at the audited HEAD | 22 check runs, all completed/success (verified ~10:28 UTC) — historical fact as recorded in the audit materials; no CI claim is made for this documentation branch |
| Ubuntu Server version | **No Ubuntu VM existed.** The audit environment was an isolated Linux **container** (Debian GNU/Linux 13 "trixie", kernel 5.10.134, PID1=tini, no hypervisor, no systemd). The container was never claimed to be a VM. See `UBUNTU_SERVER_ENVIRONMENT.md`. |
| PostgreSQL versions tested | 16.16 and 17.12 (PGDG server binaries, disposable user-space, socket-only or 127.0.0.1-only clusters) |
| Overall verdicts (as written by the auditor) | **AUDIT PASSED WITH FINDINGS** (0 CRITICAL / 1 HIGH / 2 MEDIUM / 1 LOW / 2 INFORMATIONAL) and **REHEARSAL PARTIAL** |

## B. Package contents

```text
docs/audits/block-a-ubuntu-rehearsal/
├── README.md                        ← this file (navigation & interpretation; not part of the original audit)
├── ADVERSARIAL_TEST_RESULTS.md      ┐
├── AUDIT_REPORT.md                  │
├── BLOCK_A_ACCEPTANCE_MATRIX.md     │
├── EVIDENCE_INDEX.md                │  10 audit reports published at the package root
├── FINDINGS.md                      │  (flat layout, filenames unchanged)
├── NEXT_STEPS.md                    │
├── POSTGRESQL_SECURITY_RESULTS.md   │
├── RECOVERY_TEST_RESULTS.md         │
├── UBUNTU_INSTALL_REHEARSAL.md      │
├── UBUNTU_SERVER_ENVIRONMENT.md     ┘
├── FILE_MANIFEST.sha256             ← SHA-256 manifest of all published files (except itself)
└── evidence/                        ← 12 original evidence logs, filenames and contents unchanged
```

All ten reports (published at the package root) and all files under `evidence/` are
**byte-identical copies** of the originals inside the supplied archive — no redactions, no
rewrites. Byte-identity was proven by comparing the git blob SHA-1 of every published blob with
`git hash-object` of the corresponding file extracted from the archive. Only `README.md` and
`FILE_MANIFEST.sha256` were added for publication.

**Layout note:** the reports are published at the package root (flat) next to `evidence/`, as
staged by this publication branch. A `scripts/` directory is intentionally **not created** — see
[Missing reproduction scripts](#missing-reproduction-scripts).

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

## Original archive (supplied ZIP)

| Field | Value |
|---|---|
| Supplied file name | `Архив.zip` |
| Size | 78,481 bytes |
| SHA-256 | `79326ef04ede94eecff04088a826f5c0a184edb26a9725a8e99af841a4998d37` |
| Git blob SHA-1 (local reference) | `2a96f8ac6a91236dbeef2f544db62be3800a3519` |
| Intended publication path | `docs/audits/block-a-ubuntu-rehearsal/source/` (recommended name `block-a-independent-audit.zip`; README will identify it) |
| Publication status | **NOT PUBLISHED on this branch** |

**Reason.** The only write path available to this publication — the GitHub contents/commit APIs
used by the automation — transports file content exclusively as UTF-8 text. The supplied archive
is binary and cannot be delivered byte-for-byte through that path; this was verified empirically
with a temporary encoding probe (pushed and then removed from this branch). A modified,
re-encoded or base64-wrapped archive must **not** be presented as the original, and the
publication rules require halting the pull-request step when a mandatory condition (the original
archive, byte-for-byte) cannot be met.

**How to complete the publication.** Upload the original archive **unchanged** into
`docs/audits/block-a-ubuntu-rehearsal/source/`, then verify its SHA-256 equals the reference
value above, and extend `FILE_MANIFEST.sha256` with the archive entry. The extracted materials
published here are anchored to that exact archive: every published blob was verified against the
files extracted from it, so once the archive lands at the recorded hash, the whole package is
cryptographically consistent.

## Missing reproduction scripts

`EVIDENCE_INDEX.md` §2 references five audit reproduction scripts. They are **not present in the
supplied archive**, and they were **not found in the audited repository tree** at the publication
fork point (the repository's `scripts/` directory contains unrelated UI/QA tooling). They were
**not invented, recreated or substituted**. Their absence does not prevent publication of the
reports and logs, and is recorded here as required:

| Missing script | Purpose (as described by `EVIDENCE_INDEX.md` §2) |
|---|---|
| `scripts/adversarial_db_suite.py` | Standalone adversarial suite: creates disposable PG16/PG17 clusters, applies the checked-in bootstrap SQL verbatim, runs the attacks, revokes temporary EXECUTE with proof, destroys everything |
| `scripts/run_preflight_matrix.sh` | Disposable TCP-on-127.0.0.1 PG16/17 clusters for the read-only preflight tests (replicates the CI service) |
| `scripts/attestor_rehearsal.sh` | Full attestor rehearsal: synthetic PKI, TLS PG16, scenarios S1–S17, final mutation inventory |
| `scripts/contract_adversarial.py` | Permit/nonce/hold/ACK contract adversarial probes (Ed25519, synthetic keys generated at runtime) |
| `scripts/tac09_adversarial.py` | TAC-09 scanner adversarial probes |

Per `EVIDENCE_INDEX.md`, the scripts contain absolute paths of the audit sandbox and require
user-space PGDG PostgreSQL binaries; they are audit artifacts, **not production tooling**.

## C. Evidence completeness

| Item | Count / status |
|---|---|
| Reports (main `*.md`) | 10 (package root) |
| Evidence logs (`evidence/*.txt`) | 12 (all 12 referenced by `EVIDENCE_INDEX.md` §1 are present; every included log is accounted for in the index) |
| Reproduction scripts | **0 published** — the 5 referenced scripts are missing from the supplied archive; see [Missing reproduction scripts](#missing-reproduction-scripts) |
| Original ZIP archive | **not published** — see [Original archive (supplied ZIP)](#original-archive-supplied-zip) |
| Files published | 23 (10 reports + 12 logs + this README) plus `FILE_MANIFEST.sha256` |
| macOS metadata (`__MACOSX/`) | 22 entries exist inside the archive; **all 22 excluded** from publication |
| Redactions | None. No file required redaction; no secrets were found (independent scan covered the archive contents: reports and logs) |
| Manifest verification | `FILE_MANIFEST.sha256` lists every published file except itself; each SHA-256 was computed from the exact published content and verified |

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

## Findings summary (original severity and wording)

Recorded from `FINDINGS.md` as of audited HEAD `1606c1a6…`. This publication does **not** mark
any finding resolved. (PR #121 advanced during the publication window — including runtime
ACL-drift and TAC-09 hardening commits; no resolution status is assessed or claimed by this
publication.)

| ID | Severity | Finding (original wording, `FINDINGS.md`) |
|---|---|---|
| F-01 | MEDIUM | SECURITY DEFINER routine не проверяет table-level relacl на защищённых таблицах в рантайме |
| F-02 | MEDIUM | routine не перепроверяет собственный ACL (PUBLIC/runner EXECUTE) при вызове |
| F-03 | LOW | TAC-09 не декодирует UTF-16 без BOM: секрет в BOM-less UTF-16 ускользает от сканера |
| F-04 | HIGH | локальный attestor падает с необработанным AttributeError на рабочем TLS-пути |
| F-05 | LOW | рассинхронизация runner_version между SQL routine и CLI |
| F-06 | INFORMATIONAL | target_identity валидируется только формально, реестра на серверной стороне нет |
| F-07 | INFORMATIONAL | challenge в attestor самовыдаётся и потребляется в момент создания |

Note: the per-finding headers above are authoritative per finding. `AUDIT_REPORT.md` §0 and the
`FINDINGS.md` summary line read «0 CRITICAL, 1 HIGH, 2 MEDIUM, 1 LOW, 2 INFORMATIONAL», which
groups the LOW findings differently and omits F-07; both source files are preserved
byte-for-byte and left unchanged.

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

## Safety restrictions preserved by this publication

- Critical operations remain **DISABLED**; no operational EXECUTE is granted.
- No staging/production connection, bootstrap, credential provisioning, target registration or
  DDL was performed or authorized by this publication.
- Model B invariants preserved: `aiws_migrator` stays NOLOGIN and memberless; `ofq1_runner`
  stays a separate LOGIN role and is not a member of `aiws_migrator`.
- This publication changed **only** files under `docs/audits/block-a-ubuntu-rehearsal/`; no code,
  SQL, migration, test, workflow, role, permission or operational setting was touched.
- No audit recommendation has been implemented by this publication.
- PR #121 remains open and unmerged; nothing has been merged.

## Integrity verification

```bash
cd docs/audits/block-a-ubuntu-rehearsal && sha256sum -c FILE_MANIFEST.sha256
```

`FILE_MANIFEST.sha256` covers every published file in this directory except itself: 10 reports,
12 evidence logs and this README. The original ZIP is not covered because it is not published;
its reference SHA-256 is recorded in [Original archive (supplied ZIP)](#original-archive-supplied-zip).
