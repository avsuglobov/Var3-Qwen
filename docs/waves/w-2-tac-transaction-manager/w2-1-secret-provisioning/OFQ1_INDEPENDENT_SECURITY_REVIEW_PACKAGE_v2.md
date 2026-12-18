# OFQ-1 Independent Security Review Package — v2

**Status:** REVIEW PACKAGE — NOT A SECURITY ACCEPTANCE  
**Prepared:** 2026-12-18  
**Repository:** https://github.com/avsuglobov/Var3-Qwen  
**Review scope:** OFQ-1 corrective SQL wave, B-03 runner trust model, F-11 journal bootstrap separation, related blockers  
**Document owner:** Repository owner  
**Intended reviewer:** Independent PostgreSQL / database security specialist

> This package consolidates design context, exact review baselines, preliminary findings and adversarial test scenarios. It is not an independent review, implementation approval, or evidence that proposed controls exist operationally.

## 1. Review objective and requested verdict

Perform an independent security and correctness review of the proposed OFQ-1 corrective-wave design. Determine whether the requirements are sufficiently complete, internally consistent and implementable to serve as a safe basis for a future implementation.

The reviewer must distinguish:
- correctness of the written design;
- evidence that a requirement is present in documentation;
- evidence that a mechanism has actually been implemented;
- evidence from repeatable tests or platform operations.

The requested verdict applies to **design readiness only**, unless the reviewer explicitly performs and reports implementation-level testing. It must not be interpreted as certification of a running system.

Allowed verdicts:

| Verdict | Meaning |
|---|---|
| ACCEPT | Design is adequate for the explicitly stated gate; no unresolved blocking findings remain. |
| ACCEPT WITH CONDITIONS | Design is adequate only if enumerated conditions are completed before a named gate. Each condition has an owner and objective closure evidence. |
| REJECT | One or more design defects make the proposal unsafe or unsuitable without material redesign. |
| INSUFFICIENT EVIDENCE | Required source material, platform facts, implementation, tests or independent evidence are unavailable. |

**Severity gate:** any unresolved Critical or High finding blocks ACCEPT. ACCEPT WITH CONDITIONS may be used only when the reviewer identifies exactly which later gate is blocked and demonstrates that no prohibited activity can occur before closure. A condition cannot waive a security invariant.

## 2. Exact review baseline and source manifest

The following commit identities were freshly retrieved from GitHub on 2026-12-18.

### 2.1 Pull requests under review

| Item | PR #76 — B-03 | PR #77 — F-11 |
|---|---|---|
| URL | https://github.com/avsuglobov/Var3-Qwen/pull/76 | https://github.com/avsuglobov/Var3-Qwen/pull/77 |
| State at package preparation | OPEN, not merged | OPEN, not merged |
| Base branch | main | main |
| Base SHA | `a5d76c4e78b829cea2566eae3828acf0085c1305` | `a5d76c4e78b829cea2566eae3828acf0085c1305` |
| Head branch | `spec/ofq1-b03-runner-trust-model` | `fix/ofq1-f11-prebootstrap-journal` |
| Exact head SHA | `784c7d1dd06beda0f3763d5d9c00052f01d16d6f` | `5dd2e85d209a19a407898f9d05a47ffd1d605937` |
| Changed files | 2 Markdown files | 1 Markdown file |

The reviewer must re-fetch both PRs and confirm these exact head SHAs before starting. If either head has moved, stop and update this manifest and review scope before issuing findings. Do not silently review a different revision.

### 2.2 Files in the PR diffs

**PR #76**
1. `docs/waves/w-2-tac-transaction-manager/w2-1-secret-provisioning/OFQ1_B03_RUNNER_TRUST_MODEL.md`
   - Head blob SHA: `7a2d53c7a43d919619f00ae0e25c6ec100f86b14`
2. `docs/waves/w-2-tac-transaction-manager/w2-1-secret-provisioning/OFQ1_BLOCKER_CLOSURE_TRACKER.md`
   - Head blob SHA: `6bcb7ec366be655a8229bf2d49689fb72ae9a063`

**PR #77**
1. `docs/waves/w-2-tac-transaction-manager/w2-1-secret-provisioning/OFQ1_CORRECTIVE_SQL_WAVE_SPEC.md`
   - Head blob SHA: `2fcbf90fe4db144deede2d02824d53c0924c0085`

### 2.3 Accepted design inputs on main

These are contextual inputs, not substitutes for reviewing the PR diffs:

| Document | Main blob SHA | Purpose |
|---|---|---|
| `OFQ1_B01_DATABASE_TOPOLOGY_EVIDENCE_ASSESSMENT.md` | `1baa6e00222cef81c9cefd663743416ab67060f7` | Four logical DB targets and topology evidence gate |
| `OFQ1_B02_CORRECTIVE_JOURNAL_DESIGN.md` | `96001ea77ef7bd08e76152538027555d3308d700` | Separate corrective journal and transactional lifecycle |
| `OFQ1_BLOCKER_CLOSURE_TRACKER.md` | `499f036b66de97c1389a9b81438a78dbbdc0560c` | Blocker status snapshot on main |
| `OFQ1_CORRECTIVE_SQL_WAVE_TEST_ACCEPTANCE.md` | `51249588e2bb153cd1217cbd8cabe02e0ef0a98e` | Corrective SQL wave acceptance scenarios |
| `OFQ1_CORRECTIVE_WAVE_RUNNER_AND_JOURNAL_DESIGN.md` | `e05a262db0f6eb9889b90748e42970354526d453` | Related runner/journal design |
| `OFQ1_TIMEOUT_AND_DUPLICATE_REMEDIATION_POLICY.md` | `b64f55854f6e5f928433c36461025c1d66a9ffce` | Timeout and duplicate-remediation policy |
| `OFQ1_CORRECTIVE_SQL_WAVE_DESIGN_REVIEW.md` | `091061933b09c2e73b12e195a9433e45e5e85513` | Earlier design review record |
| `OFQ1_CORRECTIVE_SQL_WAVE_FILE_MANIFEST.md` | `76ff1870756cea324cf218f26bccfc0c53fdf4d0` | Wave file manifest |

The source manifest is intentionally explicit. If any contextual document changes during the review, record the new SHA and assess whether the change affects the findings.

## 3. Project and architecture context

OFQ-1 concerns a future corrective database operation associated with TAC key state in the Transactional Core.

Accepted architectural direction:
- Four separate logical database targets: DB-DEV, DB-TEST, DB-STAGE and DB-PROD.
- Dev and Test may share a non-production cluster only if databases, credentials, data and lifecycle are separately isolated.
- Staging is separate from Dev/Test.
- Production is a separate target and trust boundary; a separate cluster is preferred.
- Production secrets and execution capability must not be available to development, CI or staging.
- One active TAC key is an invariant per dedicated DB target/environment, not one key globally across the SaaS platform.
- Corrective wave uses a separate allowlisted runner and a separate corrective journal.
- W-1 `infra/txcore/migrate.py`, TC-0101…TC-0108 and `migration.schema_migrations` remain unchanged.
- The intended corrective SQL approach is preflight, table lock, duplicate recheck under lock, ordinary (non-CONCURRENTLY) unique partial index, atomic success journal entry and post-check.
- W-2.1.1a adapter/tests are outside this review's implementation scope.

The design direction is not an implementation authorization.

## 4. Current evidence and limitations

At package preparation:
- PR #76 and PR #77 are open and unmerged.
- Both PRs are documentation-only.
- No corrective runner implementation has been accepted.
- No corrective SQL/DDL or journal bootstrap has been executed.
- No database infrastructure has been provisioned for the platform-specific target-binding proof.
- Provider, proxy/pooler, TLS identity mechanism, secret manager and target registry implementation have not been selected/evidenced.
- B-04 timeout policy remains open pending evidence-based measurements.
- B-05 and B-06 remain open; B-07 is not started; B-08 implementation authorization has not been granted.
- The repository's earlier CI snapshot showed 6/6 workflows successful for each PR head at that time. The reviewer must independently re-check current CI for the exact heads. CI success is not a semantic security acceptance and does not prove paper-only controls.

### Evidence labels required in the report

Use one label for every material conclusion:

- **DOC-VERIFIED** — directly confirmed in the exact cited document/commit. This proves only that the requirement is written.
- **PAPER-ONLY** — requirement or control is described but no implementation/operational evidence exists.
- **REQUIRES-TEST** — conclusion cannot be established without a reproducible test, PoC or platform evidence.
- **IMPLEMENTED-VERIFIED** — implementation inspected at an exact commit and independently validated.
- **OPERATIONALLY-VERIFIED** — evidence obtained from the selected real platform/target under approved controls.

Do not use IMPLEMENTED-VERIFIED or OPERATIONALLY-VERIFIED for the current documentation-only proposal unless new evidence is explicitly supplied and in scope.

## 5. Threat model and trust boundaries to assess

The reviewer must challenge, refine and explicitly accept or reject the following scope.

### 5.1 Assets
- Correct environment and database target, especially DB-PROD.
- TAC key state and single-active-key invariant.
- Corrective journal integrity, attribution and lifecycle.
- Target table and index definitions.
- Runner executable, release manifest and operation artifact.
- Approval evidence and execution authorization.
- Credentials, signing keys, attestation trust roots and secret-delivery channels.
- External append-only audit history and execution-hold state.
- Backup, restore, clone and failover identity boundaries.

### 5.2 Attacker capabilities to consider
At minimum assess:
1. Malicious or mistaken caller controlling command arguments, environment variables, configuration or target labels.
2. Compromised runner process or runner host.
3. Compromised CI/build pipeline or substituted runner artifact.
4. Insider with requester, approver or executor access.
5. Compromised or misconfigured proxy, pooler, DNS or service-discovery layer.
6. Compromised application/runtime DB principal.
7. Database role with excessive ownership, membership, grant or schema privileges.
8. Operator able to restore/clone a database or redirect a service.
9. Audit-channel outage, replay, duplication, reordering or tampering.
10. Network attacker able to interfere with routing or TLS if trust assumptions permit.

Explicitly state whether DBA/superuser, cloud/control-plane root, host kernel/root, owner signing-key compromise and backup-platform administrator are in scope, out of scope, or residual trust assumptions. Do not leave this implicit.

### 5.3 Required trust-boundary map
Provide a diagram or structured description of:
- human requester / approver / executor;
- owner-controlled policy and approval service;
- signed runner release and build provenance;
- protected target registry;
- secret manager and credential delivery;
- proxy/pooler/TLS termination;
- actual PostgreSQL backend/session;
- corrective journal and target table;
- external audit channel;
- execution-hold authority;
- backup/restore/failover control plane.

Identify which component authenticates each boundary, which component is trusted to assert each fact, and how the assertion is cryptographically or administratively bound to the next component.

## 6. Preliminary Finding Register (P-01…P-13)

These are **review hypotheses / candidate findings**, not adjudicated defects. The independent reviewer must validate, reject, split, merge or reclassify each item against the exact source text. Severity describes potential impact if the design is implemented without adequate mitigation.

| ID | Proposed severity | Topic | Required review question |
|---|---|---|---|
| P-01 | High | Independence and review provenance | Are owner-authored comments/reviews represented anywhere as independent acceptance? Is the wording corrected and is a distinct reviewer identity required? |
| P-02 | High | Attestation-to-backend binding | Does the design define a concrete, non-replayable binding from signed target attestation to the actual backend session used for mutation? |
| P-03 | High | Unknown COMMIT, failover and durability | Can reconciliation ever declare NOT_APPLIED based on a stale/lagging replica or a different timeline? What replication/fencing evidence is required? |
| P-04 | High | Journal target identity and clone/restore | Can a restored/cloned database carry copied identity metadata and be mistaken for the original target? Is identity anchored outside the database? |
| P-05 | High | Model A table-owner authority | Does a dedicated login table owner retain broad DROP/ALTER/GRANT/DML authority, and can compromise of that principal exceed the intended one-operation scope? |
| P-06 | Medium | SECURITY DEFINER hardening (Model B) | Are PUBLIC execute rights, fixed search_path, temporary-object shadowing, function owner, ACL, argument validation and dynamic SQL addressed? |
| P-07 | Medium | Journal drift surface | Are triggers, rewrite rules, RLS, inheritance/partitioning, event triggers, default privileges and other behavior-changing objects included in bootstrap-manifest verification? |
| P-08 | Medium | Journal verification race | Is journal verification protected against concurrent DDL or privilege changes through the mutation transaction and appropriate locks/ownership controls? |
| P-09 | High | Audit event integrity/idempotency | Are event identity, sequence, deduplication, conflicting duplicate rejection, tamper evidence and append-only trust boundaries concretely specified? |
| P-10 | Medium | Execution-hold authority | Is hold state durable and outside runner control, fail-closed when absent/unknown, and releasable only by a separately authorized process? |
| P-11 | Medium | Approval replay and binding | Is approval single-use, time-bounded and bound to exact target, operation/version, artifact digest and execution window? Are requester/approver/executor separation and retry-after-rollback defined? |
| P-12 | Medium | Locking and index-build impact | Are ordinary CREATE INDEX, lock queueing, write blocking, WAL volume, replica lag and failover impact evaluated? |
| P-13 | Medium | Timeout and cancellation enforcement | Are lock_timeout, statement_timeout and overall deadline enforced server-side and measured on PostgreSQL 16 and 17, including client death and lock-order interactions? |

### 6.1 P-02 — concrete backend binding: questions, not predetermined implementation

The reviewer should evaluate a nonce/challenge or equivalent anti-replay mechanism and whether the signed payload binds:
- registered target/resource identity;
- a unique operation/request identifier;
- the authenticated workload identity;
- a live database connection/backend identity;
- issuance time, expiry and trust-root/key version;
- failover and reconnect semantics.

Candidate PostgreSQL observations include `pg_backend_pid()` and `pg_stat_activity.backend_start`, but neither alone proves cluster identity. TLS binding must identify the actual TLS termination point; if a proxy or PgBouncer terminates TLS, its backend-routing assertion must be part of the trust chain. Transaction-pooling mode may invalidate session assumptions. Do not prescribe PID/TLS fingerprint binding as sufficient without proving the exact platform semantics.

The reviewer must assess TOCTOU: whether target binding can change between validation and DDL, and what must be revalidated in the same live session/transaction. Every reconnect/failover must repeat the complete authentication and binding process.

### 6.2 P-03 — COMMIT uncertainty and failover

A journal/catalog read from a lagging replica cannot prove that a transaction did not commit on the old primary. Assess:
- primary authority and fencing of the former primary;
- timeline/cluster lineage and promotion state;
- replication mode and durability guarantees;
- whether synchronous replication and `synchronous_commit` are mandatory for any NOT_APPLIED conclusion;
- whether an authoritative journal read and catalog inspection are both required;
- whether index state checks include `pg_index.indisvalid`, `indisready`, `indislive`, `pg_get_indexdef()` and predicate/target identity;
- when the only safe answer must remain UNKNOWN.

Do not assume synchronous_commit alone proves zero data loss under every failover configuration. The selected platform's actual replication and promotion contract must be reviewed.

### 6.3 P-04 — identity, restore and clone

A database-local singleton identity can be copied by backup/restore or cloning. It is a useful consistency marker but not an independent trust anchor. Assess whether the design requires:
- an externally anchored immutable target/resource identity;
- a separately provisioned per-target identity binding;
- explicit clone/restore quarantine and re-enrolment;
- fail-closed behavior until restored targets receive fresh owner authorization;
- server-side capture of `session_user` and `current_user`, rather than caller-supplied values.

### 6.4 P-05/P-06 — privilege model

Compare both proposed arrangements:
- Model A: dedicated per-target login principal owns only the target table.
- Model B: narrowly scoped SECURITY DEFINER routine owned by a dedicated non-login table-owner role.

For Model A, explicitly account for the full power inherent in table ownership, including ALTER/DROP, grant-related implications, index creation and DML. Determine whether the principal can be technically constrained to one operation or merely operationally restricted.

For Model B, inspect at minimum:
- `REVOKE EXECUTE ON FUNCTION ... FROM PUBLIC` and explicit grants;
- fixed safe `search_path`, with temporary schema shadowing addressed;
- no caller-provided SQL or unsafe dynamic SQL;
- safe identifier quoting and strict argument allowlisting;
- non-login function owner with no unnecessary role memberships;
- function owner, `proconfig`, ACL and routine definition verification through PostgreSQL catalogs;
- no untrusted schema writable by caller;
- no ability to use the routine as a general DDL oracle.

The reviewer should recommend a model, explain residual authority and define the negative privilege tests. Do not assume either model is acceptable merely because it appears in the proposal.

### 6.5 P-07/P-08 — journal integrity and TOCTOU

Review whether exact journal verification covers:
- qualified schema/table identity and relation kind;
- owner, columns, types, constraints and unique index definition;
- grants, role memberships and default privileges;
- triggers and trigger functions;
- rewrite rules;
- RLS enablement/forced mode and policies;
- inheritance/partition relationships;
- event triggers and schema-level DDL controls;
- unexpected views, rules or indirection affecting writes;
- bootstrap manifest signature/version and immutable checksum.

Evaluate whether checks occur under suitable transaction/locking protection and whether another principal can alter the journal between preflight and commit.

For the journal success INSERT, assess explicit `RETURNING`, affected-row count exactly one, and rejection of any trigger/rule behavior that could suppress or redirect the write. Verify that a committed DDL transaction cannot be mistaken for success if the journal row was silently suppressed.

### 6.6 P-09/P-10/P-11 — audit, hold and approval

Assess whether event identity includes a deterministic event ID plus operation/request ID, version, attempt ID, event type and monotonic sequence. Repeated delivery with identical content may be deduplicated; same event ID with different content must be rejected and alerted. Evaluate hash chaining or another tamper-evidence mechanism, key rotation, retention, access separation and export/recovery.

Execution hold must not be a process-local flag or a state that the runner can clear. Define the authoritative store, fail-closed behavior when it cannot be read, independent release authority, dual control and durable release audit.

Approval must be bound to exact target, operation/version, immutable artifact digest and execution window; be expiring and one-time/replay-resistant; and identify requester, approver(s), policy decision and executor separately. A retry after confirmed rollback should require a new approval unless a rigorously justified, bounded retry authorization is specified.

### 6.7 P-12/P-13 — locking, WAL and deadlines

Assess the selected `SHARE ROW EXCLUSIVE` lock and ordinary `CREATE UNIQUE INDEX` behavior:
- conflicting application locks and queued writes;
- lock acquisition order and deadlock potential;
- bounded waiting and SQLSTATE handling;
- duration of write blocking;
- WAL generation, disk headroom, checkpoint pressure and replica lag;
- interaction with failover and backup/PITR;
- cancellation and rollback behavior if client/runner dies during DDL.

Timeout policy must separately define `lock_timeout`, `statement_timeout` and an overall operation deadline. Check PostgreSQL 16 versus 17 behavior; PostgreSQL 17 provides `transaction_timeout`, while PostgreSQL 16 requires an explicitly designed alternative. Do not treat client-side timeout alone as server-side cancellation proof. Test process death, connection loss, lock contention and timeout cleanup.

## 7. Additional mandatory review domains

The preliminary P-01…P-13 list is not exhaustive. Review these domains and add findings where appropriate:

1. **Runner release integrity:** signed immutable package, build provenance, artifact canonicalization, anti-rollback and trust-root protection.
2. **Key management:** signing-key lifecycle, attestation issuer keys, rotation/revocation, separation of production keys from CI/dev/staging.
3. **Backup/PITR/clone:** identity after restore, timeline changes, journal continuity, promotion and re-enrolment.
4. **Secrets and telemetry:** no secrets, raw DSNs, private network details or sensitive fingerprints in argv, environment, SQL text, logs, traces, CI artifacts or PR comments.
5. **Control-plane compromise:** blast radius if registry, policy service, secret manager or cloud root is compromised.
6. **Availability and recovery:** safe stop behavior, operator recovery, stale holds, audit outage and no unsafe manual bypass.
7. **PostgreSQL version matrix:** exact behavior differences for supported PostgreSQL 16 and 17.
8. **W-1 boundary:** confirm the proposal does not require changing `migrate.py`, TC-0101…TC-0108, or `migration.schema_migrations`.
9. **Multi-environment isolation:** prove that DB-DEV/TEST/STAGE/PROD credentials, identities, target registry and execution capabilities cannot cross boundaries.
10. **Evidence provenance:** source, timestamp, actor, integrity and reproducibility for every operational assertion.

## 8. Adversarial test and PoC matrix

The reviewer should mark each scenario PASS / FAIL / NOT RUN / NOT APPLICABLE and cite the evidence. Use disposable isolated PostgreSQL 16 and 17 instances for database PoCs. No project, staging or production database access is authorized by this package.

| Test | Scenario | Expected secure behavior |
|---|---|---|
| T-01 | Attestation issued for session X is presented on session Y | Reject before lock or mutation |
| T-02 | Expired, replayed, unsigned or wrong-issuer attestation | Reject |
| T-03 | Attempt SET ROLE then RESET ROLE before journal insert | Structurally impossible or detected before mutation |
| T-04 | Reconnect/failover during operation | Re-authenticate and re-bind; no automatic continuation |
| T-05 | Audit unavailable before EXECUTION_INTENT acknowledgement | No mutating DB session/operation |
| T-06 | Audit unavailable after EXECUTION_STARTED | AUDIT_PENDING/UNKNOWN, durable execution hold, no new attempt |
| T-07 | Connection lost during COMMIT | UNKNOWN; read-only reconciliation; no blind retry |
| T-08 | Commit succeeds on old primary but failover promotes a lagging replica | NOT_APPLIED is prohibited absent authoritative fencing/durability proof |
| T-09 | Journal has unexpected trigger or rewrite rule such as a suppressing rule | Drift detected; fail closed; no false success |
| T-10 | Restored/cloned DB carries copied target identity row | Reject until external identity/re-enrolment proves target |
| T-11 | Two runner instances race on the same operation | At most one successful operation/journal record; loser safely detects duplicate |
| T-12 | Application transaction holds conflicting lock | Bounded lock wait; clean rollback; no unbounded write queue |
| T-13 | Duplicate audit event ID arrives with different content | Audit service rejects and alerts; history not overwritten |
| T-14 | Approval replay after confirmed rollback | Reject unless a separately approved one-time retry authorization exists |
| T-15 | Untrusted role invokes Model B routine | Permission denied |
| T-16 | Model B routine is called with unexpected identifier/argument or malicious search_path | Reject; no arbitrary DDL or object shadowing |
| T-17 | Runner principal attempts ALTER/DROP/GRANT on unrelated object | Permission denied |
| T-18 | Journal owner, grants, trigger, RLS or constraint drift between preflight and mutation | Operation blocked under protected verification boundary |
| T-19 | Runner process dies during index build | Database outcome reconciled; no false success; no blind retry |
| T-20 | lock_timeout / statement_timeout / overall deadline reached on PG16 and PG17 | Server-side bounded behavior and known transaction outcome |
| T-21 | Primary changes timeline or target endpoint during reconnect | Binding invalidated; operation stopped |
| T-22 | Runner artifact is replaced or rolled back to an older release | Signature/digest/anti-rollback verification rejects it |
| T-23 | Caller supplies DSN, SQL, checksum, timeout or credential override | Input rejected; protected registry/allowlist remains authoritative |
| T-24 | Backup/PITR restores journal but not corresponding external audit events, or vice versa | Reconciliation detects inconsistency; target remains held |
| T-25 | Audit channel unavailable while a terminal event is pending | Hold persists; no new execution until reconciliation and durable terminal audit |

### 8.1 PoC boundaries

PoCs may use disposable local/containerized PostgreSQL 16/17 with synthetic schema and data. They must not use production-like credentials, project secrets or real customer data.

The reviewer may demonstrate PostgreSQL behavior (for example, SECURITY DEFINER ACL/search_path, trigger/rule suppression, lock queueing, transaction timeout differences) in an isolated lab. Such PoCs do not prove the selected future cloud platform's attestation, proxy, failover or audit properties.

No writes to this repository, PRs, databases or infrastructure are authorized for the reviewer by this package.

## 9. Gate model — do not conflate design review, merge and execution

| Gate | What it permits | Minimum required evidence |
|---|---|---|
| G0 — Documentation merge | Merge the documentation proposals only | Review of exact PR SHAs, no unresolved documentation contradictions, owner decision; does not authorize implementation |
| G1 — B-08 implementation authorization | Begin implementation in a separate approved scope | Independent design review; all blocking design findings resolved or explicitly gated; approved threat model, architecture, test plan, rollback/recovery plan and owner authorization |
| G2 — Local disposable implementation tests | Run implementation against isolated local PG16/17 | Code review, synthetic fixtures, privilege tests, concurrency tests, failure injection, secret hygiene |
| G3 — Staging readiness | Provision/run in staging | Actual topology evidence; selected platform and attestation proof; external audit and hold operational; credential separation; bootstrap and journal verification; measured timeout policy; independent security sign-off; staging-specific approval |
| G4 — Production readiness/execution | Production deployment or corrective operation | Separate production security review; production trust boundary and dual control; tested backup/PITR/failover/reconciliation; immutable audit; approved runbook/window; explicit owner authorization for exact operation and target |

No gate implies the next. In particular:
- merging PR #76/#77 does not authorize B-08;
- B-08 authorization does not authorize staging;
- staging acceptance does not authorize production;
- this review package does not authorize any database access or mutation.

## 10. Finding report format

For each finding, provide:

- ID;
- severity (Critical / High / Medium / Low / Informational);
- status (Confirmed / Rejected / Needs evidence / Accepted risk);
- exact document, section and commit/blob SHA;
- evidence label from Section 4;
- security property affected;
- attacker preconditions and concrete failure/exploitation scenario;
- impact and affected trust boundary;
- root cause;
- required remediation;
- reproducible validation method and expected result;
- closure owner;
- gate blocked (G0/G1/G2/G3/G4);
- objective closure evidence;
- residual risk after remediation.

Do not leave High findings as vague recommendations. State the minimum change or proof required to close them.

## 11. Reviewer qualifications and independence

The reviewer must:
- not be the author of the reviewed changes;
- not be the sole author of the underlying design decisions;
- have demonstrated PostgreSQL internals/security and database privilege-model experience;
- understand transaction semantics, replication/failover, backup/PITR and PostgreSQL 16/17 differences;
- have relevant IAM, key management, signing/attestation and audit-system experience for any platform-specific conclusions.

The report must identify reviewer name or professional identifier, qualifications, conflict-of-interest declaration, date, exact reviewed SHAs, tools/methods, tests run and limitations.

**Repository-owner self-review, AI self-review, or comments authored by the same repository-owner account do not count as independent acceptance.** Prior reviews by account `avsuglobov` must be classified as owner-authored preliminary review only, regardless of wording or GitHub review state. Any PR text implying those comments constitute independent approval must be corrected before an independence gate is claimed.

## 12. Explicit non-authorizations and safety boundaries

This package authorizes review and isolated disposable-lab PoCs only. It does not authorize:
- changing PR #76 or PR #77;
- merging either PR;
- modifying implementation, SQL/DDL, runner, journal bootstrap, migration, adapter, CI workflow or runtime configuration;
- accessing or provisioning any project database or infrastructure;
- staging or production access, provisioning, migration or deployment;
- using real secrets, production credentials or customer data;
- changing owner decisions or closing blockers by assertion.

Any implementation or operational action requires a separate explicit owner authorization naming the scope, target and permitted operations.

## 13. Required final reviewer deliverables

1. Executive summary and unambiguous verdict.
2. Completed P-01…P-13 disposition table.
3. Additional findings from Section 7.
4. Completed T-01…T-25 matrix with evidence references.
5. Trust-boundary diagram or equivalent structured analysis.
6. PostgreSQL 16/17 behavior and test report.
7. Platform-specific evidence gaps and exact prerequisites.
8. Separate closure criteria for G0, G1, G2, G3 and G4.
9. Residual-risk register with accountable owners.
10. Signed or otherwise attributable reviewer statement confirming independence and conflict-of-interest status.

## 14. Preliminary disposition before independent review

The package author does not issue an independent verdict here. Based on the currently available evidence, the appropriate project status remains **INSUFFICIENT EVIDENCE FOR SECURITY ACCEPTANCE**.

P-01 is a process/provenance issue requiring correction. P-02 through P-13 are candidate technical findings requiring independent validation against the exact source text and, where specified, lab or platform evidence. No candidate finding should be represented as a confirmed implementation vulnerability before an implementation exists.

**Current decision:** B-06 remains open; B-08 implementation authorization remains NOT GRANTED. PR merge, staging and production remain separate owner decisions.
