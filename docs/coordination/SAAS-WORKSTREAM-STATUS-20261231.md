# SaaS workstream live status — 2026-12-31

## Verification scope and rules

Repository: `avsuglobov/Var3-Qwen`.
Checked directly against GitHub branch refs, commit comparisons, and workflow run/job APIs; SECURITY updated on 2027-01-02.
This is a point-in-time operational snapshot, not an owner acceptance record.

Statuses are deliberately conservative:
- `IMPLEMENTED` means code/docs exist, not that acceptance passed.
- `TESTED` means the cited test run actually executed.
- `VERIFIED` requires all task-specific criteria and evidence on the current branch head.
- A queued workflow is not a pass. A workflow on a shared baseline is not proof of a workstream task.

## Current status matrix

| Stream | Branch | Git evidence | CI / execution evidence | Current stage | Blocker / next action |
|---|---|---|---|---|---|
| CORE | `core/CORE-TENANT-ISOLATION-REGRESSION-20261230` | Current HEAD `d6dfaa68b6ba39eccb0b43ddc398e51059a227e8`. Lifecycle inbox stable audit identity and Tenant suspension fence remain; `69d359a` adds human Tenant/Workspace membership revalidation under transaction locks; `04d04ef` adds PostgreSQL race coverage; `d6dfaa6` corrects the test's completion assertion. See [membership revocation fence report](reports/S2-01B-CORE-MEMBERSHIP-REVOCATION-FENCE-20270101.md). | Prior exact SHA `d35145f1d42106c3d41c20b32a11465d913e1850`: CI #53102606759 **SUCCESS**, CORE hosted E2E #53102606777 **SUCCESS, 11/11 jobs**. Superseded SHA `04d04ef...`: tenant-lifecycle job failed only on the test's `toBeDefined` assertion after revocation completed. Current exact SHA `d6dfaa68b6ba39eccb0b43ddc398e51059a227e8`: CI #53103974590 **QUEUED/RUNNING**; CORE hosted E2E #53103974645 **PENDING**. | `IN PROGRESS` | Await exact-SHA CI/E2E, including PG16/PG17 tenant-lifecycle acceptance. Then audit protected-operation call sites and worker pollers that use point-in-time checks. W-3/TC topology, R1–R4 and AUDIT-008/009 remain open; customer-data admission NO-GO. |
| DESIGN | `design/DESIGN-ACCESSIBILITY-FOLLOWUP-20261230` | Corrected working HEAD `40cfa6a53d4d9ce7880b3561eb31393d0bdacce6`; commit [40cfa6a](https://github.com/avsuglobov/Var3-Qwen/commit/40cfa6a53d4d9ce7880b3561eb31393d0bdacce6). New report [fixture path correction](reports/DESIGN_ACCESSIBILITY_E2E_FIXTURE_PATH_20270101.md). | Previous full UI audit [53090383839](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090383839) **FAIL** on SHA `6316d01...`: PG16/PG17 system E2E returned 503 because fixture cleanup targeted repository-root `.data` instead of `web/.data`, leaving auth secrets in place. Corrected SHA runs: UI audit [53093135262](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53093135262) **QUEUED/RUNNING** (PG16/PG17); CI [53093135291](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53093135291) **QUEUED/RUNNING**. | `IN PROGRESS` | Path now resolves to `web`, matching Next.js and system E2E. Await both PG jobs, inspect fresh artifacts for touch targets/responsive clipping/axe and verify mandatory checks have no skips or soft failures. NVDA/VoiceOver remains unverified. |
| SECURITY | `security/ASYNC-TENANT-ISOLATION-20270101` (PR [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180), open) | Current HEAD `f3c61c0d1c0514c3b0e39c5acbc5d4c068501d69`. Added typed Outbox adapter contract, stable UUID idempotency, 30s default bounded delivery timeout, composed shutdown/deadline AbortSignal, typed timeout failure and unit/PG acceptance. Report: [adapter timeout and shutdown](reports/SECURITY-OUTBOX-ADAPTER-TIMEOUT-SHUTDOWN-20270102.md). | Exact current HEAD: drift-check #53233435343 SUCCESS; W-3.1 PG17 #53233435363 SUCCESS; TC/TX PG17 #53233435337 IN PROGRESS; full UI audit #53233435295 IN PROGRESS; CI #53233435384 QUEUED; UI/W-4 #53233435381 pending allocation. Intermediate SHA `9cd27a1`: TypeScript and full Vitest PASS; ESLint failed on two unused test parameters, corrected in later commits. Exact current SHA must pass lint/unit/build and live DB acceptance before marking verified. | `IN PROGRESS` | Complete exact-current-HEAD lint/unit/build, TC/TX and PG16/PG17 acceptance. Fix failures and append final evidence. Existing dead-letter rows remain terminal; explicit dead-letter replay requires a separately reviewed OX migration/admin contract. Production worker remains disabled and no external adapter is active. |
| OPS / STORAGE / DR | `ops/SAAS-OPS-DR-20261231` | Exact same commit as baseline `bcc0b1d...`; compare identical, 0 unique commits. | No OPS-specific workflow run was evidenced. | `NOT STARTED / NOT EVIDENCED` | First substantive storage topology/consistency assessment from repository evidence; inventory DB/object/cache/session/queue/secrets and current backup scripts/config; define isolated backup/PITR/restore drill with explicit unknowns. No production backup/restore. Mirror report to Coordination. |
| AI PLATFORM | `ai-platform/SAAS-AI-PLATFORM-20261231` | Exact same commit as baseline `bcc0b1d...`; compare identical, 0 unique commits. | No AI PLATFORM-specific workflow run was evidenced. | `NOT STARTED / NOT EVIDENCED` | First substantive architecture/contract artifact and isolated tests/prototype; map current repo AI routes/providers/usage; trace tenant context, RAG ACL, tool permissions, approval, retry/cancel/idempotency and usage ledger against the supplied spec. Do not activate paid providers or expose secrets. Mirror report to Coordination. |
| COMMERCIAL | `commercial/SAAS-COMMERCIAL-20261231` | Exact same commit as baseline `bcc0b1d...`; compare identical, 0 unique commits. | No COMMERCIAL-specific workflow run was evidenced. | `NOT STARTED / NOT EVIDENCED` | First substantive tariff/entitlement matrix and subscription lifecycle/ledger design; inspect existing W-4 schemas/tests and separate SaaS platform billing from customer YooKassa billing. Numeric quotas remain TBD absent owner approval; no live payment or marketplace. Mirror report to Coordination. |

## Key finding: four parallel branches are idle at the same baseline

The four parallel SaaS branches (SECURITY, OPS, AI PLATFORM, COMMERCIAL) all compare as identical to the shared baseline SHA `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab`, with `ahead_by=0`. Therefore branch existence and queued workflows must not be reported as agent progress. No separate workstream commit, implementation artifact, task-specific CI or Coordination handoff was found for those four streams at this check.

## Required reporting and escalation

Each agent must publish in the `Coordination` branch at task start, each milestone, on blocker discovery, and before completion:
1. exact assigned branch HEAD SHA and UTC timestamp;
2. status (`NOT STARTED`, `IN PROGRESS`, `BLOCKED`, `IMPLEMENTED`, `TESTED`, `VERIFIED`);
3. changed paths and commit SHA(s);
4. exact tests/workflow run IDs, job-level conclusions and artifact/log links;
5. unresolved findings and the smallest next action;
6. blocker category: `TECHNICAL`, `ACCESS`, `FIXTURE`, `DEPENDENCY`, or `OWNER DECISION`.

Routine status and already-documented questions must not be escalated to the owner. Agents should inspect Coordination and repository sources, proceed independently within safe scope, and leave decisions/questions for coordinator review. Owner approval remains required for production/customer data, payment activation, legal/residency commitments, RPO/RTO, retention, budget and destructive operations. The coordinator will consolidate evidence for the owner. Do not claim a direct messaging channel between separate agents exists; cross-stream handoffs must be written to Coordination.

## Restrictions retained

- No changes to `main`, no merges, no force-push, no new branches, no PRs without separate authorization.
- No production deployments/migrations, customer data, production secrets, live payments, receipts/refunds, or marketplace activation.
- Customer-data admission remains NO-GO.
- AUDIT-008 and AUDIT-009 remain open pending evidence-backed independent verification.
- Proposed RPO/RTO, retention and residency values remain proposals until owner approval and actual drills.

## Source documents

- [Parallel workstream dispatch](SAAS-PARALLEL-WORKSTREAMS-20261231.md)
- [SaaS launch readiness register](SAAS_LAUNCH_READINESS_REGISTER.md)
- OPS specification supplied by owner: storage consistency, backup/PITR, restore/rollback, RPO/RTO, retention, residency, monitoring and owner decision register.
- AI PLATFORM specification supplied by owner: tenant-safe gateway, RAG, agent permissions/approval, reliability and usage ledger.

## Direct execution tickets opened

To make the four work assignments actionable and visible in GitHub, dedicated execution issues have been opened:
- SECURITY: [#176 — tenant isolation remediation and AUDIT-008/009 evidence](https://github.com/avsuglobov/Var3-Qwen/issues/176)
- OPS: [#177 — storage topology, multi-instance and DR evidence assessment](https://github.com/avsuglobov/Var3-Qwen/issues/177)
- AI PLATFORM: [#178 — tenant-safe gateway, RAG, agent policy and usage-ledger gap analysis](https://github.com/avsuglobov/Var3-Qwen/issues/178)
- COMMERCIAL: [#179 — SaaS tariff, entitlement, subscription and AI usage-ledger specification](https://github.com/avsuglobov/Var3-Qwen/issues/179)

Each ticket contains the assigned branch, immediate implementation/research steps, first substantive checkpoint, Coordination reporting requirement and safety restrictions. Tickets are intentionally unassigned because no verified GitHub agent usernames/identities were available; opening an issue does not itself launch or attach an AI agent. The execution environment/agent runner must select the matching issue and branch. No owner routine follow-up is required.

## Named agent assignments and decomposed tasks

The four work packages are now explicitly named and decomposed into ordered stages in their GitHub execution tickets:
- **SECURITY-01** — [#176](https://github.com/avsuglobov/Var3-Qwen/issues/176): SEC-1 context trace; SEC-2 reproduce AUDIT-008/009; SEC-3 fix fail-closed tenant context; SEC-4 negative regression tests; SEC-5 CI evidence.
- **OPS-01** — [#177](https://github.com/avsuglobov/Var3-Qwen/issues/177): OPS-1 storage inventory; OPS-2 multi-instance consistency; OPS-3 isolated backup/PITR; OPS-4 restore and measured RPO/RTO; OPS-5 owner decisions O-01…O-12; OPS-6 evidence.
- **AI-PLATFORM-01** — [#178](https://github.com/avsuglobov/Var3-Qwen/issues/178): AI-1 repo-grounded gap matrix; AI-2 gateway/tenant context; AI-3 RAG isolation; AI-4 agent permissions/approval; AI-5 reliability/usage ledger; AI-6 LiteLLM/Portkey/Langfuse PoC; AI-7 runnable evidence.
- **COMMERCIAL-01** — [#179](https://github.com/avsuglobov/Var3-Qwen/issues/179): COM-1 current-state audit; COM-2 tariff matrix; COM-3 entitlement contract; COM-4 AI credits/usage ledger; COM-5 subscription lifecycle; COM-6 SaaS/YooKassa boundary; COM-7 evidence.

These are named workstream roles, not verified GitHub user identities. The tickets do not prove an external agent session has been launched or assigned; progress is recognized only after branch-specific commits and Coordination evidence appear.


## DESIGN follow-up — 2027-01-01 (latest fixture failure and correction)

The previous DESIGN rerun [UI audit #53093135262](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53093135262) on `40cfa6a53d4d9ce7880b3561eb31393d0bdacce6` completed visual phases P1a–P5 on both PostgreSQL versions, but both system browser jobs failed at `api/data/demo → 503` (PG16 job `164409064770`, PG17 job `164409064899`). Root cause: the audit reset truncates disposable Workspace/Tenant rows; legacy `system.check.mjs` assumed open/demo mode was sufficient and did not provision the durable Workspace↔Tenant mapping required by the protected demo endpoint.

Correction committed on the existing DESIGN branch: [c169d3c](https://github.com/avsuglobov/Var3-Qwen/commit/c169d3c8279a6e6a063fb5bd9a19a526c2ce273d). The test now reuses the guarded `provisionA11yTenant(BASE)` fixture to create the default Workspace, approved disposable Tenant mapping and seed demo data with an admin cookie, then removes the auth file to preserve the legacy open-mode/auth-migration scenarios. Product authorization remains unchanged.

Exact-SHA CI rerun: [#53095587099](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53095587099), queued at the time of this update. UI-audit rerun and both PG matrix jobs must be independently verified; no PASS claim. Detailed report: [DESIGN E2E tenant fixture correction](reports/DESIGN_ACCESSIBILITY_E2E_TENANT_FIXTURE_20270101.md).

DESIGN status remains **IN PROGRESS**. Do not close accessibility findings until the rerun completes and artifacts are reviewed for touch targets, responsive clipping and axe violations.


DESIGN rerun update: the push at exact SHA `c169d3c8279a6e6a063fb5bd9a19a526c2ce273d` triggered [UI audit #53095587114](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53095587114) (PG16 job `164416713935`, PG17 job `164416714190`); both were **IN PROGRESS** with no failed steps at the latest poll. [CI #53095587099](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53095587099) is also active (security E2E started; remaining jobs queued). This is a rerun in progress, not a pass. Latest detailed report with exact workflow IDs: [DESIGN E2E tenant fixture correction](reports/DESIGN_ACCESSIBILITY_E2E_TENANT_FIXTURE_20270101.md).


## DESIGN latest rerun failure and correction — 2027-01-01

[UI audit #53095587114](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53095587114) failed on both PG16 (`164416713935`) and PG17 (`164416714190`) at `system.check.mjs:772`, timing out while waiting for `[data-testid=apikey-form]`. The prior demo-seed 503 is resolved. [CI #53095587099](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53095587099) completed **SUCCESS** across all 16 jobs. New root cause: stage-28 admin login creates a session without an active Tenant Workspace; the protected API-key UI correctly rejects requests until the test explicitly selects the approved workspace. Fix committed on the same DESIGN branch: [f28d636](https://github.com/avsuglobov/Var3-Qwen/commit/f28d63654fce21dd1b0147257cd83b680d159f4f), adding GET workspace discovery and POST workspace switch assertions before the API-key UI check. Authorization code unchanged. Detailed report: [DESIGN E2E tenant fixture correction](reports/DESIGN_ACCESSIBILITY_E2E_TENANT_FIXTURE_20270101.md). Exact-SHA workflows must still be verified; status remains **IN PROGRESS**.


## Live recheck — 2027-01-01 13:05 Asia/Bangkok

This section supersedes earlier pending/queued labels above where exact current-SHA evidence is now available.

| Stream | Current branch / SHA | Exact-SHA Actions | Status and next gate |
|---|---|---|---|
| CORE | `core/CORE-TENANT-ISOLATION-REGRESSION-20261230` — `86f421c25f8f3267b518f59376e2745fab6189af` | [CORE hosted E2E #53095601245](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53095601245) **SUCCESS, 11/11 jobs**, including required gate; [CI #53095601222](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53095601222) **SUCCESS, 16/16 jobs**, including tenant-lifecycle, postgres-tenancy, postgres-reliability and PG16/PG17 suites. | **TESTED / IN PROGRESS**. Latest commit adds a PostgreSQL regression proving first-admin bootstrap creates neither an unmapped legacy Workspace nor a tenant membership. The exact-SHA gates are green. This does not close R1–R4, AUDIT-008/009, physical W-3/TC topology, or production revocation/outbox requirements. Continue lifecycle writer audit, race/revocation/redelivery negative tests. |
| DESIGN | `design/DESIGN-ACCESSIBILITY-FOLLOWUP-20261230` — `f28d63654fce21dd1b0147257cd83b680d159f4f` | [UI audit #53098317810](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098317810) **IN PROGRESS**, both PG matrix jobs running; [CI #53098317845](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098317845) **IN PROGRESS** (quality, security, PG16/17 and other integration jobs still running). | **IN PROGRESS**. Latest test fix explicitly discovers and switches to an approved Tenant Workspace before API-key UI E2E. Earlier UI audit on parent SHA `c169d3c...` failed on both PG16/PG17 at `[data-testid=apikey-form]`; latest rerun must prove that failure is resolved. Touch-target (<44px) and responsive-clipping findings, axe evidence and manual NVDA/VoiceOver remain unclosed until fresh artifacts are inspected. |
| SECURITY | Active implementation branch is now `security/ASYNC-TENANT-ISOLATION-20270101` — `8b1844454a644ab8010fcfac2d08df5282dbcefe`; legacy dispatch branch `security/SAAS-SECURITY-20261231` remains at shared baseline `bcc0b1d...`. | New SHA has [CI #53098326848](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326848), [CORE hosted E2E #53098326832](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326832), [W-4 PG16/PG17 #53098326912](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326912), [UI audit #53098326834](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326834), [W-0.1 migrations #53098326839](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326839): **QUEUED** at check time; one OFQ-1 workflow has completed success, but does not constitute security acceptance. | **IMPLEMENTED / CI PENDING**. [PR #180](https://github.com/avsuglobov/Var3-Qwen/pull/180) is open against `main`, not merged. It adds scheduled-worker async context isolation tests and forged Tenant/Workspace webhook payload coverage, and extends the required CORE workflow for `security/**`. Fresh exact-SHA worker tests, full required gates and both PostgreSQL HTTP jobs are mandatory before acceptance. Do not merge or close AUDIT-008/009 on the basis of queued jobs or PR existence. |

### Cross-stream disposition

- CORE is the only one of these three with all current exact-SHA required workflows green at this poll.
- DESIGN has a concrete corrective test commit, but its current exact-SHA UI audit and CI are still running; accessibility findings are not closed.
- SECURITY now has a substantive implementation branch and an open PR #180; this supersedes the earlier "not evidenced" status for the old dispatch branch. The current security SHA has not yet passed its required workflows. Keep AUDIT-008/009 open.
- No merge, production rollout, customer-data admission or payment activation is authorized by this status update.


### DESIGN latest exact-SHA result and third fixture correction — 2027-01-01

The latest UI audit [#53098317810](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098317810) on `f28d63654fce21dd1b0147257cd83b680d159f4f` **FAILED** on both PG16 (`164425277702`) and PG17 (`164425278000`): stage 28 could not discover a Tenant Workspace. Root cause: stage 18's intentional `POST /api/data/reset` removed the disposable Workspace/Tenant rows after the fixture had been provisioned at suite startup. The follow-up fix [62730fe](https://github.com/avsuglobov/Var3-Qwen/commit/62730fe09de57bb6c09f27f4627b23f6f8ab3d5a) reprovisions the guarded disposable Tenant immediately after stage 18 verifies open mode, then removes the auth file to preserve later legacy scenarios. No authorization code changed.

Exact-SHA CI [#53098317845](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098317845) **SUCCESS, 16/16 jobs** on the parent SHA. The new fix commit currently has no associated Actions runs; workflow-dispatch capability is not exposed by the current GitHub connection. UI audit supports manual `workflow_dispatch` with `mode=full`; dispatch and exact-SHA CI remain pending. DESIGN remains **IN PROGRESS**, not verified. Detailed evidence: [third fixture failure/correction report](reports/DESIGN_ACCESSIBILITY_E2E_TENANT_FIXTURE_20270101.md).


## SECURITY durable event delivery — owner approval refined by RLS audit (2027-01-01)

Owner approved a per-Tenant service actor with explicit membership and Tenant-scoped TAC. Follow-up inspection of the actual TC-0108 RLS contract found that a naïve implementation as a normal Tenant member would require the `manager` role for Tenant-scope policies and thereby expose broad Tenant business-table access. A viewer role does not satisfy the Tenant-scope policy. The existing `fn_actor_establish` also accepts only active `app.users` actors, and `fn_actor_is_tenant_member` recognizes only ordinary memberships.

SECURITY therefore remains **BLOCKED for durable event delivery**, not because owner approval is missing, but because a least-privilege service principal requires an additive security migration: dedicated per-Tenant service-actor registry, TAC establishment support, a worker-only RLS predicate and SELECT/UPDATE policies on `transactional_outbox` only. It must not be represented as a manager or granted general Tenant membership. Worker Tenant selection must come from trusted per-Tenant configuration, not global database enumeration.

No worker code, migration or test was committed to the SECURITY branch in this block; no production DB was changed. Detailed findings and required PG16/PG17 negative tests: [SECURITY durable delivery actor/RLS refinement report](reports/SECURITY-DURABLE-EVENT-DELIVERY-ACTOR-RLS-REFINEMENT-20270101.md). Coordination report commit: [66fd8d3](https://github.com/avsuglobov/Var3-Qwen/commit/66fd8d3f78be71ad2c0420367c25d09ddd6d1cfa).


### DESIGN fourth fixture correction and exact-SHA rerun — 2027-01-01

The UI audit [#53100874417](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53100874417) on `62730fe09de57bb6c09f27f4627b23f6f8ab3d5a` failed on both PG16 (`164433375771`) and PG17 (`164433375541`) at stage 18: `a11y fixture expected exactly one admin Workspace`. Corrected diagnosis: `POST /api/data/reset` clears business data, not SaaS control-plane rows; the initial fixture Workspace remained while stage-18 first-admin bootstrap created another. Fixes: [ed3d8c7](https://github.com/avsuglobov/Var3-Qwen/commit/ed3d8c7ab22d9eb2c224d3be838c6ee996ed6807) exposes a DB-guarded control-plane-only reset; [2929ae7](https://github.com/avsuglobov/Var3-Qwen/commit/2929ae7ed49974e654e6953d249811a30160edfe) invokes it before re-provisioning after stage 18, without deleting later business fixture files. New exact-SHA UI audit [#53103630189](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53103630189) is pending; verify PG16/PG17 system E2E and CI independently. DESIGN remains **IN PROGRESS**, not verified. Detailed report: [DESIGN E2E fixture follow-up](reports/DESIGN_ACCESSIBILITY_E2E_TENANT_FIXTURE_20270101.md).


## Live status refresh — 2027-01-01 14:10 Asia/Bangkok

This refresh supersedes the earlier live recheck above for branch HEADs and workflow state.

| Stream | Latest branch HEAD / commit | Exact-SHA verification | Current status / remaining work |
|---|---|---|---|
| CORE | `core/CORE-TENANT-ISOLATION-REGRESSION-20261230` — `d35145f1d42106c3d41c20b32a11465d913e1850`; commit [d35145f](https://github.com/avsuglobov/Var3-Qwen/commit/d35145f1d42106c3d41c20b32a11465d913e1850), `test(core): clean lifecycle fixtures in foreign-key order`. Fixes test cleanup to delete memberships and control-plane audit rows before tenant rows. | [CORE hosted E2E #53102606777](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53102606777) **SUCCESS, 11/11 jobs**, including required gate; [CI #53102606759](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53102606759) **SUCCESS, 16/16 jobs**, including PG16/PG17 tenancy, tenant-lifecycle, outbox, TXCORE and security E2E. Several intermediate commits on this branch had failing/cancelled CI; latest HEAD has green exact-SHA runs. | **TESTED / IN PROGRESS**. Latest gates green. Continue substantive lifecycle event identity/deduplication, outbox redelivery/recovery, in-flight revoke-vs-operation race and deny-fence evidence. AUDIT-008/009, R1–R4 and W-3/TC topology are not thereby closed; customer-data admission remains NO-GO. |
| DESIGN | `design/DESIGN-ACCESSIBILITY-FOLLOWUP-20261230` — `2929ae7ed49974e654e6953d249811a30160edfe`; commit [2929ae7](https://github.com/avsuglobov/Var3-Qwen/commit/2929ae7ed49974e654e6953d249811a30160edfe), `test(system): reset disposable control plane before tenant reprovision`. It resets only disposable control-plane fixture tables before provisioning the next isolated admin, avoiding duplicate admin Workspaces. | [UI audit #53103630189](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53103630189) **IN PROGRESS**, both full audit matrix jobs active; [CI #53103630142](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53103630142) **QUEUED/IN PROGRESS**, multiple PG16/PG17 and quality/security jobs still running. Previous HEAD `f28d636...`: CI [#53098317845](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098317845) **SUCCESS**, but UI audit [#53098317810](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098317810) **FAILURE**. | **IN PROGRESS — UI AUDIT NOT YET PASS**. New fixture correction is under test. Inspect both PG artifacts and failure details when complete. Touch targets under 44px, responsive clipping, axe and manual NVDA/VoiceOver evidence remain unresolved until specifically rechecked. |
| SECURITY | Active branch `security/ASYNC-TENANT-ISOLATION-20270101` remains at `8b1844454a644ab8010fcfac2d08df5282dbcefe`; commit [8b18444](https://github.com/avsuglobov/Var3-Qwen/commit/8b1844454a644ab8010fcfac2d08df5282dbcefe), `test(security): cover concurrent tenant registration replay`. Adds a PostgreSQL test that concurrently submits duplicate first-Tenant registration for the same account and asserts one Tenant, one replay, one active tenant-admin membership and one audit event. | On exact SHA `8b18444...`: [CI #53098326848](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326848) **SUCCESS**; [CORE hosted E2E #53098326832](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326832) **SUCCESS**; [W-4 PG16/PG17 #53098326912](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326912) **SUCCESS**; [W-0.1 migrations PG16/PG17 #53098326839](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326839) **SUCCESS**; [UI audit #53098326834](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326834) **SUCCESS**. All task-specific exact-SHA runs listed here completed successfully. | **TESTED / IN PROGRESS**. This is a material advance from the previous queued state. The concurrent registration replay regression is green, as are the listed full gates. However, the change is primarily test coverage: it does not prove all AUDIT-008/009 paths fixed, nor durable event delivery/redelivery across crashes or multiple instances. PR [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180) remains open and unmerged; no merge is authorized. Continue awaited-guard/ALS/API-key/worker/callback cross-tenant negative tests and durable outbox evidence. |

### Current priority

1. **DESIGN:** wait for UI audit #53103630189 and CI #53103630142, then inspect PG16/PG17 logs/artifacts and correct any remaining failure before another run.
2. **SECURITY:** use the green exact-SHA baseline to expand from registration replay to direct reproduction and remediation evidence for AUDIT-008/009, especially async context and webhook/callback boundaries; keep PR #180 unmerged pending review/authorization.
3. **CORE:** continue event identity, redelivery and revoke-vs-in-flight race work; preserve the green latest HEAD and require fresh exact-SHA gates for every new commit.

No finding is closed solely because aggregate CI is green. No merge, production rollout, customer-data admission or payment activation is authorized by this status update.


### Durable delivery — TAC reuse refinement (2027-01-01)

Further source inspection established that existing `fn_actor_establish()` already permits active `app.users` identities to establish signed Tenant-scope TAC and deliberately does not require membership at establishment. Thus the worker can reuse current HMAC/nonce/backend-bound TAC; no TAC protocol change is needed. The missing authorization boundary is a per-Tenant service-actor registry plus outbox-only RLS policies and structural denial of ordinary tenant/workspace memberships for registered service actors. Worker implementation remains not started; additive migration/harness integration and PG16/PG17 tests remain required. See [TAC reuse and migration boundary report](reports/SECURITY-DURABLE-EVENT-DELIVERY-TAC-REUSE-20270101.md), Coordination commit [10cf649](https://github.com/avsuglobov/Var3-Qwen/commit/10cf64919cc0ce8ce7dd76578cd34a7d167ab17e).


## SECURITY durable outbox — migration boundary update (2027-01-01)

Latest SECURITY work branch HEAD: `cbc82a406b9cce35317f331c5537397c2a8fb64e` (parent `8b1844454a644ab8010fcfac2d08df5282dbcefe`). Added [durable outbox extension boundary design](https://github.com/avsuglobov/Var3-Qwen/blob/security/ASYNC-TENANT-ISOLATION-20270101/docs/security/SECURITY-DURABLE-OUTBOX-EXTENSION-BOUNDARY-20270101.md), commit [cbc82a4](https://github.com/avsuglobov/Var3-Qwen/commit/cbc82a406b9cce35317f331c5537397c2a8fb64e).

Repository inspection confirms `infra/txcore/migrate.py` accepts exactly TC-0101…TC-0108 and fails closed on any additional ID; W-1 also verifies the immutable v1.5.1 slices and 264-case reference suite. TC-0103 is explicitly a verbatim schema slice; TC-0108 and the reference SQL must not be changed. The worker extension therefore cannot be inserted into the W-1 runner or applied as an unjournaled SQL file. A separately versioned extension package with its own checksummed journal, runner, rollback/recovery contract and disposable PG16/PG17 harness is the safe design direction.

The design specifies a per-Tenant service-actor registry, ordinary-membership prohibition, outbox-only RLS/GRANT surface, claim/lease/token-fenced ACK, bounded retry/dead-letter, stable event UUID/receiver deduplication, and TX-2 producer atomicity tests. Existing commercial outbox code is treated only as a packaging precedent, not copied as an app schema/security contract.

**Status remains BLOCKED for durable event delivery / IN PROGRESS for design.** No SQL, migration, worker runtime, producer wiring, PG16/PG17 extension tests or Actions runs were added in this milestone. Exact-SHA lifecycle gates on parent `8b18444...` remain green as previously listed, but they do not validate this new design. Detailed Coordination report: [SECURITY durable outbox migration boundary](reports/SECURITY-DURABLE-OUTBOX-MIGRATION-BOUNDARY-20270101.md), Coordination commit [d995030](https://github.com/avsuglobov/Var3-Qwen/commit/d995030a8be8dec41c14c80c324ec230dabb2832).

Next: complete extension design review, implement isolated service-actor/RLS package, build PG16/PG17 negative harness, then worker and one TX-2 producer vertical slice. No production/staging action; PR #180 remains open and unmerged.


## CORE background effects audit — 2027-01-01

CORE branch `core/CORE-TENANT-ISOLATION-REGRESSION-20261230` advanced to `fe9941efce223d3061ca45c57a30464509e0227d` ([commit](https://github.com/avsuglobov/Var3-Qwen/commit/fe9941efce223d3061ca45c57a30464509e0227d)). Fixed a cross-Workspace scheduler bug: calendar and Telegram interval timestamps were global, so the first Workspace could suppress every later Workspace. Added Workspace-keyed interval state and unit regressions for independent Workspace throttling and interval boundaries.

A full source audit now covers CalDAV, IMAP, Telegram poll/webhook, generic inbound webhook, event bus/SMTP/outbound webhook, workflow actions, HTTP and CSV/XLSX exports, and backups. Remaining high-priority bypasses: direct mail/Telegram poll route calls bypass scheduler-only assertions; inbound mail/Telegram/webhook mutations and workflow actions are not fenced at their write boundaries; SMTP is point-check-then-send; CalDAV requires durable outbound PUT plus fenced local apply. PostgreSQL webhook/export delivery already uses durable Outbox; retain and extend revoke/lease/replay tests.

Detailed report: [CORE background handlers and external-effects audit](reports/S2-01B-CORE-BACKGROUND-EFFECTS-AUDIT-20270101.md). Exact-SHA CI #53104392671 was queued at report time. PG16/PG17 acceptance is pending; no PASS claim. Customer-data admission remains NO-GO.


## CORE durable inbound delivery foundation — 2027-01-01

CORE branch exact HEAD: `6a139d67e2089ca55c5abb4e24380a34f11cfb00`. Added schema v10 provider inbox/source-cursor tables and a Tenant-fenced transaction helper; monotonic cursor order prevents stale workers from moving UID/offset backwards. This is foundation only: synchronous snapshot Store API remains write-behind and is not transaction-client-aware; existing IMAP/Telegram/webhook consumers are not yet wired to the helper; Outbox still dispatches webhook/export only; SMTP/Telegram/CalDAV adapters and PG16/PG17 integration regressions remain outstanding. CORE hosted E2E #53105187443 (run #569) was pending at report time; no PASS claim. Detailed report: [CORE inbound delivery foundation](reports/S2-01B-CORE-INBOUND-DELIVERY-FOUNDATION-20270101.md). Readiness remains NO-GO.


## SECURITY durable outbox — implementation milestone (2027-01-01)

This update supersedes the earlier SECURITY status of BLOCKED at the design/migration-boundary stage.

| Field | Current evidence |
|---|---|
| Work branch | `security/ASYNC-TENANT-ISOLATION-20270101` |
| Exact HEAD | `09c3f974272b136964c0c3e8e8cff3d09ae2a8a2` |
| Status | **IN PROGRESS — IMPLEMENTED, PG16/PG17 ACCEPTANCE PENDING** |
| Migration lifecycle | Separate OX registry/journal/runner implemented; TC-0101…TC-0108 remain unchanged; runner verifies TC names/checksums and applies OX DDL + journal atomically under its own advisory lock. |
| Service actor / RLS | Per-Tenant registry, active-user check, existing/future membership prohibition, audit triggers, one-way revocation, exact Tenant TAC + NULL Workspace + Tenant-control fence, outbox-only SELECT RLS, producer INSERT-only RLS, runtime UPDATE/DELETE revoked. |
| Worker | Implemented batch worker with SKIP LOCKED claim, lease/token fencing, pre-delivery authorization, conditional ACK/fail, bounded exponential retry, dead-letter, revocation invalidation. |
| Producer | First TX-2 vertical slice `createContactWithOutbox()`: contact + audit + outbox UUID + operation receipt/commit, replay and rollback tests. |
| Exact-SHA Actions | [CI #53105843531](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53105843531) QUEUED; [CORE hosted E2E #53105843467](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53105843467) PENDING at last poll. CI now runs the extension acceptance in the disposable PostgreSQL 16/17 TXCORE matrix. |
| Open gaps | Legacy fire-and-forget `emitEvent` producers remain unmigrated. Concrete SMTP/webhook/workflow adapters and production worker scheduler are not enabled. Delivery is at-least-once; receiver deduplication remains mandatory. |
| Safety | No production/staging DDL, service identity provisioning, customer data, external dispatch, secret or payment action. PR #180 remains open and unmerged. |

Implementation commits include [b629f3e](https://github.com/avsuglobov/Var3-Qwen/commit/b629f3ed5e215f97f66b6fb3006fce96b76a3551) (service actor/RLS migration), [d59a671](https://github.com/avsuglobov/Var3-Qwen/commit/d59a671e6726e3b4ef2f8cb41d70c24831c16d5e) (extension runner), [3d6cf78](https://github.com/avsuglobov/Var3-Qwen/commit/3d6cf7879ae150adbd6029d4f78da4052a9eb8c8) (worker), [024db72](https://github.com/avsuglobov/Var3-Qwen/commit/024db72ebb544e59776835484ca9cf11df4a4439) (TX-2 contact producer), [14ad6f0](https://github.com/avsuglobov/Var3-Qwen/commit/14ad6f024a737533262373011749e9c547279b64) (function-scoped worker state transitions), [b68e892](https://github.com/avsuglobov/Var3-Qwen/commit/b68e892c4a8c36d40467d0de8ca7a7267c80504c) (revocation claim fencing), and [09c3f97](https://github.com/avsuglobov/Var3-Qwen/commit/09c3f974272b136964c0c3e8e8cff3d09ae2a8a2) (implementation milestone documentation).

Detailed report: [SECURITY durable outbox implementation](reports/SECURITY-DURABLE-OUTBOX-IMPLEMENTATION-20270101.md), Coordination commit [bb29fea](https://github.com/avsuglobov/Var3-Qwen/commit/bb29fea3e65c2eabef634804c30edc52352b5576).

**Next gate:** inspect exact-SHA CI and PG16/PG17 logs, fix failures, and rerun. Do not mark durable delivery VERIFIED or migrate legacy producers until their own TX-2 atomicity and crash/replay tests pass.


## SECURITY durable outbox — hardening and exact-SHA matrix pending (2027-01-01)

Latest SECURITY branch HEAD: `69ccae1373832d271a0457afc51dc7925b7c8fa0`. Status remains **IN PROGRESS — IMPLEMENTED / PG16+PG17 ACCEPTANCE QUEUED**.

Since the first implementation milestone, the worker and authorization boundary were hardened: all privileged extension functions use the existing `aiws_rls_helper`; ACK/fail/pre-dispatch require a live lease; expired-lease reaping is bounded with SKIP LOCKED; retry exponent is capped; user disable permanently revokes service-actor registry entries; Tenant and Tenant-control deactivation invalidate in-flight claims; worker loop supports graceful shutdown; first producer requires Workspace TAC and follows canonical TB-T02 `crm.contacts.create` / `contact.created`; crash-window replay is tested against a durable receiver-dedup table.

Exact-SHA checks (all queued/pending at last poll):
- [CI #53108117785](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53108117785): TXCORE PostgreSQL 16 job `164455774192` and PostgreSQL 17 job `164455774400`, QUEUED.
- [W-4 TC/TX acceptance #53108117832](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53108117832): PG17 `164455774033`, PG16 `164455774337`, QUEUED.
- [W-0.1 migrations #53108117784](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53108117784), [CORE hosted E2E #53108117822](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53108117822), [UI audit #53108117772](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53108117772), [security drift-check #53108117863](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53108117863) — QUEUED/PENDING.

The CI TXCORE PG16/PG17 matrix applies the extension after the TC/W4 prerequisites, verifies independent OX journal idempotency, and runs both existing TXCORE PostgreSQL integration and the new worker/RLS suite. No PASS is claimed until exact-SHA jobs complete and their logs are inspected.

Open limitations remain: legacy `emitEvent` producers are not migrated; concrete SMTP/webhook/workflow adapters and deployment scheduler/entrypoint are not enabled; delivery is at-least-once with receiver deduplication required. No production/staging action, customer data, secrets, payment or external dispatch. PR #180 remains open and unmerged.

Detailed report: [SECURITY durable outbox hardening and PG matrix pending](reports/SECURITY-DURABLE-OUTBOX-HARDENING-PG-PENDING-20270101.md), Coordination commit [d605f0f](https://github.com/avsuglobov/Var3-Qwen/commit/d605f0f955d3567d41ff1b5621a0c883db25c04d).


## CORE provider inbox migration repair — 2027-01-01

CORE exact HEAD: `8942bbe27d379d92caa19cc91e5a2974b051beff` ([repair commit](https://github.com/avsuglobov/Var3-Qwen/commit/8942bbe27d379d92caa19cc91e5a2974b051beff)). Restored the complete provider inbox/cursor SQL section inside the single transaction-scoped DDL template in `migratePostgres()`; removed the malformed SQL fragment and duplicated post-function tail. Source read-back confirms one inbox table, one cursor table, one template terminator, and no trailing SQL outside the function.

Exact-SHA checks are triggered but not complete: [CI #53114726738](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53114726738) **QUEUED** (quality/typecheck → lint → all unit tests, PostgreSQL integration harness, PG16/PG17 matrices, security R4/R4b/R5); [CORE hosted E2E #53114726767](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53114726767) **PENDING**. These are not passes; no TESTED/VERIFIED claim. Full evidence and remaining limits: [CORE provider inbox migration repair report](reports/S2-01B-CORE-INBOUND-MIGRATION-REPAIR-20270101.md).

The commit repairs SQL syntax only. Store transaction-awareness, wiring of real IMAP/Telegram/webhook consumers, durable SMTP/Telegram/CalDAV adapters and provider-specific PG16/PG17 crash/replay/race tests remain open. Readiness remains NO-GO.


## GitHub Actions workflow concurrency update — 2027-01-01

- Main was updated in one commit: `9a70c102df4436802cf9569e60dce956657b5cfd`. All 20 workflow files under `.github/workflows/` now declare workflow-level `concurrency` with cancellation of superseded runs. The group normalizes push and pull-request source branches and includes the source repository to avoid collisions between forks.
- Merge-main synchronization completed: CORE `26d5d91e6c9e87dff9f249a5650e5d02ebc0e281`; DESIGN merge `e3ec02b4d5adacc0ead4fc361a8441b94f6d754c` followed by `d78fbe995125ccd1c5abe2190e76ae2616c0ac4d`; SECURITY active branch `ec298905d6d3b7f98fff29426ff1462efee557ea`. Each now has main in its ancestry (behind_by=0). Branch-specific workflow content was retained where it differed from main.
- OPS `ops/SAAS-OPS-DR-20261231` and legacy SECURITY `security/SAAS-SECURITY-20261231` were not merged: both are diverged from main by 539 commits ahead and 1,352 behind. A normal merge would import a large unrelated history and carries substantial conflict/regression risk. No files were modified on these two branches.
- Exact-SHA workflows were queued when checked: main CI `53126003957`, main CORE hosted E2E `53126003962`; CORE CI `53126122904` and hosted E2E `53126122960`; DESIGN CI `53126220219` and UI audit `53126220229`; SECURITY active CI `53126153986` plus hosted E2E `53126154020`, W-0.1 `53126153990`, W-4 `53126154001`, W-2.1.1b `53126153994`, UI audit `53126153977`, and OFQ-1 workflow runs `53126145642`–`53126145761`. These are queued/pending, not PASS.
- Scope note: concurrency cancels overlapping superseded runs of the same workflow/source branch. It does not by itself reduce the number of distinct workflows triggered, guarantee that a completed push run prevents a later PR run, cap the matrix fan-out, or enforce the monthly 2,000-minute budget. Path/event filtering and matrix/job limits remain separate optimization work.


## SECURITY PR #180 — CI failure remediation (2027-01-01)

PR #180 branch `security/ASYNC-TENANT-ISOLATION-20270101` failing head `1e646ba0cee7db8d862366cdc4e6b6f269cc3bbb` was audited from all six requested GitHub Actions job logs. Root causes: (1) TypeScript test helper inferred `void` from `ReturnType<Pool["connect"]>`; (2) worker-loop timer lint `prefer-const`; (3) user-disable SECURITY DEFINER trigger lacked column SELECT for `created_at`; (4) W-3.1 workflow did not provision safe-harness runtime/migrator roles or set `AIWS_PG_MIGRATION_URL`. Security E2E and both UI failures were downstream of the same lint/build issue.

Fixes were committed to the SECURITY branch through `de19c07cb9958882cb30db6503e4764655703e42` (intermediate commits: `3b35913`, `5ee0e8d`, `a9efb09`, `66ad689`, `bd06a01`). The W-3.1 workflow now uses the repository's isolated PostgreSQL provisioner and explicitly requires live tests.

Exact-SHA checks for remediation head `de19c07...` are triggered but QUEUED/PENDING at last poll: [CI #53136630735](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630735), [W-3.1 #53136630691](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630691), [UI W-4 #53136630757](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630757), [UI audit #53136630693](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630693), [W-4 PG #53136630682](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630682), [security drift-check #53136630771](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630771). No PASS claim until logs are inspected.

Detailed report: [SECURITY PR #180 CI failure remediation](reports/SECURITY-PR180-CI-FAILURE-REMEDIATION-20270101.md), Coordination commit [2ee70d6](https://github.com/avsuglobov/Var3-Qwen/commit/2ee70d642166a063b41ca0dcc9d9500c5d23e19f).


## Live all-branches status refresh — 2027-01-01 (read-only checks; no new tests launched)

Checked current remote refs, branch commit histories, comparisons against `main`, existing GitHub Actions runs, and workstream issues. This refresh did **not** dispatch or start any workflow/test run.

### Branch heads and relationship to main

| Branch | Current HEAD | Ahead / behind main | Status |
|---|---|---:|---|
| `main` | `14fdf5c15342` | baseline | Latest main; exact-SHA CI and UI W-4 pass |
| `core/CORE-TENANT-ISOLATION-REGRESSION-20261230` | `5cb81606b75a` | 311 / 0 | Implementation branch; merge-main included |
| `design/DESIGN-ACCESSIBILITY-FOLLOWUP-20261230` | `8c0d943cc373` | 130 / 0 | Accessibility work continues; UI audit remains failing |
| `security/ASYNC-TENANT-ISOLATION-20270101` | `bd06a0158980` | 113 / 0 | Active implementation; recent commits and pending/cancelled PR checks |
| `Coordination` | `216c54bd597a` | 608 / 1358 | Coordination-only history; not merged with main |
| `ops/SAAS-OPS-DR-20261231` | `bcc0b1d32799` | 539 / 1358 | No workstream-specific commits evidenced |
| `ai-platform/SAAS-AI-PLATFORM-20261231` | `bcc0b1d32799` | 539 / 1358 | No workstream-specific commits evidenced |
| `commercial/SAAS-COMMERCIAL-20261231` | `bcc0b1d32799` | 539 / 1358 | No workstream-specific commits evidenced |
| `security/SAAS-SECURITY-20261231` (legacy) | `bcc0b1d32799` | 539 / 1358 | Legacy branch idle; distinct from active SECURITY branch |

### Existing workflow evidence

- **main — PASS on exact HEAD `14fdf5c15342`:** [CI #53134890422](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53134890422) SUCCESS; [UI W-4 #53134890451](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53134890451) SUCCESS.
- **CORE — latest HEAD `5cb81606b75a` has no exact-SHA workflow runs.** Last full green evidence is older SHA `d35145f1d421`: [CI #53102606759](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53102606759) SUCCESS and [CORE hosted E2E #53102606777](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53102606777) SUCCESS. Push-triggered workflow runs on intermediate SHA `da84c2dcb56b` ended FAILURE immediately with no jobs returned by GitHub; these are not test failures with diagnostic job output and are not runs on current HEAD. Current branch therefore remains previously tested, but latest merge HEAD is not revalidated.
- **DESIGN — latest HEAD `8c0d943cc373` has no exact-SHA workflow runs.** On prior code SHA `2929ae7ed499`, [CI #53103630142](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53103630142) SUCCESS, but [UI audit #53103630189](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53103630189) FAILURE. Both PG16 and PG17 audit jobs reached the blocking “System browser regressions” step and failed; the subsequent keyboard/dialog/menu/mobile accessibility step was skipped. This leaves accessibility acceptance open; latest merge HEAD has not been rechecked.
- **Active SECURITY — latest HEAD `bd06a0158980` has no exact-SHA workflow runs.** Since the merge from main, commits include worker timer lint/initialization fixes, outbox integration client typing, TXCORE permission correction, and safe W-3.1 test database provisioning. PR #180 remains OPEN and unmerged. Earlier exact-SHA evidence on `8b1844454a64` included successful [CI #53098326848](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326848) and [UI audit #53098326834](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326834), but does not cover the new commits. Runs on intermediate PR SHA `66ad68992f63`: CI queued; W-3.1, UI audit, UI W-4, W-4 and drift-check were cancelled. No PASS is claimed for current HEAD.
- **OPS / AI PLATFORM / COMMERCIAL / legacy SECURITY:** no new branch-specific commits and no task-specific Actions runs found. Their four issues remain open and unassigned: [SECURITY #176](https://github.com/avsuglobov/Var3-Qwen/issues/176), [OPS #177](https://github.com/avsuglobov/Var3-Qwen/issues/177), [AI PLATFORM #178](https://github.com/avsuglobov/Var3-Qwen/issues/178), [COMMERCIAL #179](https://github.com/avsuglobov/Var3-Qwen/issues/179). The legacy SECURITY branch is not the active SECURITY implementation branch.

### Required next actions (not dispatched here)

1. CORE: diagnose the immediate workflow-start failures on the intermediate SHA, then obtain exact-SHA evidence for the current merge HEAD when authorized to run checks.
2. DESIGN: fix the PG16/PG17 system-browser regression failures and restore the skipped keyboard/accessibility stage; keep the audit open.
3. SECURITY: finish current PR checks and inspect logs for the new outbox/TXCORE/W-3.1 commits; do not close AUDIT-008/009 based on earlier SHA results.
4. OPS, AI PLATFORM, COMMERCIAL: publish their first branch-specific evidence/commit and update their Coordination records; branch existence alone is not progress.

No branch was modified except this Coordination status document. No tests or workflows were started by this refresh.


## CORE exact-SHA status recheck — 2027-01-01 (no tests launched)

Checked GitHub branch and Actions APIs only; no test or workflow was triggered by this recheck.

- Current CORE branch HEAD: `5cb81606b75a33ef69f2d4dc428109c75d4eedc7`, merge commit `Merge origin/main into core/CORE-TENANT-ISOLATION-REGRESSION-20261230`.
- Migration source at current HEAD still contains exactly one `inbound_delivery_inbox` declaration and one `inbound_source_cursors` declaration inside the single DDL template; no stray SQL fragment after `migratePostgres()`.
- Latest fully green exact-SHA CI: [#53126122904](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53126122904) on ancestor SHA `26d5d91e6c9e87dff9f249a5650e5d02ebc0e281`: **SUCCESS, 16/16 jobs**. Includes quality/unit/eval/build, security R4/R4b/R5, PG16 and PG17 TXCORE, PG16/PG17 W-4 and all listed isolated PostgreSQL suites.
- Latest fully green hosted CORE E2E: [#53126122960](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53126122960) on the same SHA: **SUCCESS, 11/11 jobs**, including typecheck/lint/build, PG16/PG17 tenant acceptance, real-HTTP acceptance, durable outbox acceptance, TXCORE and mandatory gate.
- The passing SHA is an ancestor of current HEAD; compare API reports 11 commits from `26d5d91...` to current HEAD, all are CI workflow optimization/sync, dependency update and merge-origin-main commits. Current merge SHA `5cb8160...` has **no Actions run/check-runs recorded**, so do not call current HEAD itself verified.
- Earlier provider-inbox repair SHA `8942bbe...`: hosted CORE E2E [#53114726767](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53114726767) **SUCCESS**; CI [#53114726738](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53114726738) **CANCELLED**. It is superseded by later green ancestor SHA and current merge HEAD.
- Workflow runs on intermediate SHA `da84c2d...` ([CI #53127749559](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53127749559), [hosted #53127750581](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53127750581), [W-4 #53127753638](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53127753638), [W-0.1 #53127751663](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53127751663)) completed **FAILURE**. These runs are on an intermediate workflow-sync commit, not current HEAD. Their individual failure causes have not been independently diagnosed in this status-only check.
- CORE status: **TESTED on 26d5d91; current merge HEAD 5cb8160 not yet verified by an exact-SHA run**. No new tests were started. Readiness remains NO-GO for production/customer-data admission; transaction-aware Store integration, real inbound consumer wiring, durable SMTP/Telegram/CalDAV adapters and provider-specific crash/replay tests remain open.


## SECURITY PR #180 exact-SHA acceptance — 2027-01-01

The remediation branch head `de19c07cb9958882cb30db6503e4764655703e42` is now verified green. Exact-SHA workflows: CI [#53136630735](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630735), W-3.1 PostgreSQL [#53136630691](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630691), UI W-4 [#53136630757](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630757), full UI audit [#53136630693](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630693), W-4 TC/TX PG16/PG17 [#53136630682](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630682), security drift-check [#53136630771](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630771): all **SUCCESS**. GitHub returned 20 exact-SHA check-runs; all 20 completed successfully. PR [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180) remains OPEN and UNMERGED. This closes the CI remediation acceptance gate only; legacy event producers, concrete delivery adapters, managed worker startup, database due-checker deduplication and crash/replay acceptance remain open. Detailed evidence: [SECURITY PR #180 exact-SHA acceptance](reports/SECURITY-PR180-EXACT-SHA-ACCEPTANCE-20270101.md), Coordination commit [7438b2e](https://github.com/avsuglobov/Var3-Qwen/commit/7438b2ee76df233439c16d463c98fdb9c62f3fa8).


## SECURITY durable event delivery — six-stage execution assessment (2027-01-01)

Stage 1 **PASS**: exact-SHA PR #180 acceptance on `de19c07cb9958882cb30db6503e4764655703e42`; six workflows and all 20 check-runs succeeded. Stages 2–6 remain **BLOCKED** pending safe runtime/identity and transactional route prerequisites: TXCORE is explicitly disabled unless the dedicated `aiws_app` pool and runtime gate are provisioned; existing generic collection routes still write through legacy Store and call fire-and-forget `emitEvent`; worker adapters/service actor deployment are not wired; legacy producer writes are not transaction-aware; due-checker dedup remains secrets-file based and lacks per-Tenant durable context; full route-to-receiver crash/replay tests cannot yet run. No unsafe dual-write, guessed identity, worker startup or external dispatch was introduced. Detailed evidence, source paths, severities and smallest next actions: [SECURITY durable event delivery six-stage blockers](reports/SECURITY-DURABLE-EVENT-DELIVERY-SIX-STAGE-BLOCKERS-20270101.md), Coordination commit [9d08996](https://github.com/avsuglobov/Var3-Qwen/commit/9d08996aabfc41dc8d523f55a4813faf0340c99e). SECURITY branch remains at `de19c07...`; PR #180 remains OPEN/UNMERGED. No tests were launched during this assessment; no production/staging data, secrets, payments or external delivery touched.


## CORE CI workflow-start failure diagnosis — 2027-01-01

The earlier note that individual causes for the intermediate CORE workflow failures were not diagnosed is superseded by this investigation.

- All seven runs on `da84c2dcb56b1d7880e44e242ac4d6568702b209` failed before job creation: CI #53127749559, hosted E2E #53127750581, UI audit #53127748486, W-0.1 #53127751663, W-2.1.1a #53127747403, W-3.1 #53127752731 and W-4 #53127753638. GitHub returned zero jobs for each run.
- Root cause: PostgreSQL service `command` keys were indented two spaces too far below `services.postgres`, making them children of scalar `image` rather than sibling service properties. This invalidated workflow YAML before jobs were instantiated.
- Corrective commits are `95569bd963c058d6815ebdfc23b26fd575948349` and `26fa10e15a4d88b3aea444c244f0aa6b09b60e34`; their diffs explicitly align `command` with `image`.
- Read-back at current CORE HEAD `5cb81606b75a33ef69f2d4dc428109c75d4eedc7` confirms corrected alignment in all seven affected workflow files: ci, core-hosted-e2e, ui-audit, w01-migrations, w2-1-1a-provision-matrix, w3-1-tenant-postgres and w4-txcore-postgres. The fix is already present; no additional workflow source edit was needed.
- Current HEAD still has no Actions runs/check-runs. No open PR was found for this branch, and no workflow was dispatched in this investigation. The last full green evidence remains CI #53126122904 (16/16) and hosted E2E #53126122960 (11/11) on ancestor `26d5d91...`; current HEAD is not certified.
- Architecture blockers remain: the inbound transaction helper is not wired to real consumers; Store's existing synchronous snapshot/write-behind API is not atomic with the inbox transaction; a transaction-aware domain-write contract is required before consumer migration. Durable SMTP/Telegram/CalDAV adapters and provider-specific PG16/PG17 crash/replay/race tests remain open. Readiness remains NO-GO.

Detailed diagnosis: [CORE CI workflow-start failure diagnosis](reports/CORE-CI-WORKFLOW-START-FAILURE-DIAGNOSIS-20270101.md), Coordination commit [50ef3e4](https://github.com/avsuglobov/Var3-Qwen/commit/50ef3e40fb509247a54e86f321aed0318975f9c5).


## CORE inbound domain transaction integration — implementation gate assessment (2027-01-01)

The existing TC Transaction Manager is present in CORE (`web/lib/server/tx/tm.ts`) and already implements TX-1/TX-2, durable idempotency, Tenant/Workspace generation fences, receipt, audit and transactional Outbox. The dedicated pool is fail-closed and requires an explicit runtime flag, app-role DSN and verified TC schema/RLS.

The requested IMAP/Telegram wiring is **BLOCKED before source changes** by a missing trusted worker-principal contract. Current `executeServerCommand(req,...)` only accepts authenticated user HTTP requests; background pollers have no Request and Telegram webhook is anonymous. DB `fn_actor_establish` additionally requires an active `app.users` actor; changing audit actor_type to worker does not solve TAC establishment or scoped RLS. Creating a synthetic tenant_admin user or using a global worker identity would be unsafe. Current W-3→TC bridge also rejects non-UUID IDs and requires approved mapping.

The correct target domain tables already exist in TC migrations: `app.email_messages`, `app.channel_messages`, `app.leads`, `app.contacts`, `app.conversations`, with Inbox/Outbox in TC-0103. Legacy `mail/ingest.ts` and `telegram/handle.ts` still use snapshot Store/write-behind; `public.inbound_delivery_inbox` is not a substitute for TC Inbox. Dual-writing the legacy snapshot and TC would violate the implementation specification's no-dual-write rule.

No source or migration was changed and no tests were run in this assessment. Runtime flags were not enabled; no shared DB migration, credentials, secrets or external delivery were touched. Readiness remains NO-GO.

Detailed implementation gates and the exact safe sequence (worker TAC/service principal → TX-2 provider commands → read adapter/cutover → PG16/17 crash/replay/revoke acceptance): [CORE inbound domain transaction integration gate assessment](reports/CORE-INBOUND-DOMAIN-TX-IMPLEMENTATION-GATE-20270101.md), Coordination commit [87c7164](https://github.com/avsuglobov/Var3-Qwen/commit/87c71645945bdd2ca68e280d8cba4fdf52f28a87).


## TXCORE runtime and service-actor provisioning readiness — 2027-01-01

Read-only readiness audit completed. PR [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180) remains OPEN/UNMERGED. SECURITY exact HEAD `de19c07cb9958882cb30db6503e4764655703e42` is green: all 20 exact-SHA check-runs succeeded, including CI #53136630735, W-3.1 #53136630691, UI W-4 #53136630757, UI audit #53136630693, W-4 TC/TX #53136630682 and security drift-check #53136630771. No source changes were made to SECURITY or CORE during this check.

TXCORE runtime remains fail-closed. The existing pool gate checks TC schema/role/RLS but not the OX journal/checksum, worker function grants/owners, or the configured service-actor/Tenant binding. OX-0001 describes manual service-actor registration but does not define a dedicated least-privilege provisioning command/principal. Its registry/membership triggers perform reciprocal cross-table checks without a shared per-actor serialization mechanism; this is a HIGH write-skew risk pending a two-session PG16/PG17 reproduction. Do not provision service actors or wire a real route/worker until these are closed. OX-0001 is immutable once applied; corrections must be a new ordered OX migration.

**Status: BLOCKED** for service-actor provisioning, real-route wiring and worker activation. Immediate next unit: OX-0002 serialized actor/membership invariant + PG16/PG17 concurrency tests; then controlled provisioning and OX-aware runtime readiness. Full report: [TXCORE runtime and service-actor provisioning readiness](reports/TXCORE-RUNTIME-SERVICE-ACTOR-PROVISIONING-READINESS-20270101.md), Coordination commit [be2a155](https://github.com/avsuglobov/Var3-Qwen/commit/be2a155d4fc55bc1f666f5047edb1e50c0177dce).


## SECURITY OX-0002 membership race serialization — 2027-01-01

OX-0002 is implemented on active SECURITY branch HEAD `3836ce8c9c4a9777a91029beb8f8dd7b40ee42d2` and PR [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180) remains OPEN/UNMERGED. The new forward-only migration adds a per-actor mutex row and makes service-actor registration and Tenant/Workspace membership triggers acquire the same row lock before checking the opposite state. OX-0001 and TC-0101…TC-0108 are unchanged.

Two-session live PG tests cover both lock winners: registration then membership (membership must fail with 42501), and membership then registration (registration must fail with 23514). The extension migration unit test now expects OX-0002 and checks the lock/trigger implementation. PR CI matrix was changed to PostgreSQL `[16, 17]` for pull requests and the new race suite is included in the TXCORE cluster job.

Exact-SHA CI [#53147243472](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53147243472) is QUEUED at the latest poll. Its job list explicitly includes TXCORE PostgreSQL 16 and PostgreSQL 17; both are still QUEUED. No live test pass is claimed yet. Security drift-check #53147243504 is SUCCESS but does not substitute for the race acceptance. Status: **IMPLEMENTED / CI PENDING**; PROVISION-02 remains HIGH until both PG versions pass. Runtime remains disabled; dedicated actor provisioning and OX-aware runtime readiness remain open.

Detailed report: [SECURITY OX-0002 service-actor membership race serialization](reports/SECURITY-OX0002-MEMBERSHIP-RACE-20270101.md), Coordination report commit [5acd9dc](https://github.com/avsuglobov/Var3-Qwen/commit/5acd9dc7c5c717ccb8df927a4b992d1a64f072f4).


### SECURITY OX-0002 exact-SHA PG16/PG17 result — 2027-01-01

The earlier CI-pending note above is superseded for the two TXCORE matrix jobs. On exact SECURITY HEAD `3836ce8c9c4a9777a91029beb8f8dd7b40ee42d2`, CI [#53147243472](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53147243472) has both TXCORE jobs **SUCCESS**:

- [PostgreSQL 16 job 164578163823](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53147243472/job/164578163823): OX extension unit tests 4/4; OX-0002 apply/reapply/--list pass; TC PostgreSQL 15/15; outbox worker 9/9; OX-0002 race suite 2/2.
- [PostgreSQL 17 job 164578163825](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53147243472/job/164578163825): same suites and counts, all successful.
- Both live race cases passed on both server versions: registration-first rejects membership; membership-first rejects service-actor registration.

**PROVISION-02 registration/membership race: TESTED / PASS on PG16 and PG17.** Overall CI #53147243472 is still IN PROGRESS at this update because unrelated quality/security-E2E and isolated-suite jobs remain active; do not mark the entire workflow green yet. PR #180 remains OPEN/UNMERGED. Independent gates still open: dedicated least-privilege actor provisioning, OX-aware runtime readiness, worker process configuration and real route/adapters.

Detailed report: [SECURITY OX-0002 service-actor membership race serialization](reports/SECURITY-OX0002-MEMBERSHIP-RACE-20270101.md), final report update commit [55c64c3](https://github.com/avsuglobov/Var3-Qwen/commit/55c64c39d3ae2959469b64dce0b8b79a41aaf4d7).


## CORE TXCORE Workspace worker principals and inbound commands — 2027-01-01

The earlier CORE assessment saying “blocked before source changes” is superseded for the identity/command foundation. CORE HEAD `d814101f3e31a24db3391139d72f6f4f6f479d4a` now contains additive `TC-W4-003`: immutable Workspace-scoped `worker`/`webhook` principals, dedicated per-principal TAC key IDs, DB-derived audit actor type, terminal revoke/key retirement, exact Tenant+Workspace RLS allowlists and worker-only cursor access. This model is deliberately separate from SECURITY OX-0001's Tenant-scoped Outbox delivery actors; no SECURITY source was changed.

CORE also contains transactional IMAP and Telegram domain commands that atomically write TC Inbox, Contact/Lead/Conversation, provider record, Message, Audit, Outbox and monotonic cursor in TX-2, plus a TAC-protected TC read adapter. Provision/revoke CLI and deployment grant loader are added. No secrets or real principals were provisioned.

**Important boundary:** existing `mail/ingest.ts`, `telegram/handle.ts` and UI/API reads remain on the legacy snapshot Store. The new command/read APIs are not yet wired to live consumers; no dual-write was introduced. Explicit W-3→TC scope mapping and per-Workspace principal/key configuration remain required. Do not enable TXCORE runtime or run the new migration against shared/production databases.

The W-4 integration suite now covers key reservation, scoped RLS, webhook cursor denial, atomic ingestion/replay/conflict/cursor behavior, TC read scoping and revoke-vs-TX2 serialization. The workflow applies W4-003 and compiles the provisioning utility. Tests were added but **not run** in this task; exact HEAD has no Actions runs. CI/PG16/PG17 acceptance is pending. Readiness remains **NO-GO** for real-route activation and production use.

Detailed report: [CORE TXCORE Workspace worker principals and inbound commands](reports/CORE-TXCORE-WORKER-PRINCIPALS-INBOUND-COMMANDS-20270101.md), Coordination report commit [0cd7e7b](https://github.com/avsuglobov/Var3-Qwen/commit/0cd7e7b7e4ac4a223946b2f74f847ed17f436906).


## SECURITY OX-0003 service-actor provisioning and worker readiness — 2027-01-01

OX-0003 is implemented on SECURITY branch HEAD `f5ebacd58c40a0fc87b97281ed62463afaf9a238`, PR [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180) OPEN/UNMERGED. Added a NOLOGIN/NOBYPASSRLS `aiws_service_actor_admin` group and two audited SECURITY DEFINER APIs, plus the standalone `service_actor_admin.py` register/revoke CLI. The API requires a separately managed non-superuser deployment LOGIN, uses explicit SET ROLE, records authenticated `session_user` with change reference, makes same actor/Tenant registration idempotent and enforces a permanent single-Tenant actor binding (unique index + OX-0002 identity mutex). No direct registry DML is granted to the principal, application or worker.

Worker runtime now calls `fn_outbox_worker_readiness` before each batch. The helper validates the exact OX-0001..OX-0003 journal IDs/names/SHA-256 manifest, exact journal cardinality, SECURITY DEFINER worker function owners and EXECUTE grants, non-privileged app role, no runtime registry DML, and the active actor/Tenant pair in the current Tenant-scope TAC. The app runtime receives only a boolean; no direct journal or registry read. TXCORE runtime remains disabled.

Live tests added for manifest drift, actor mismatch, private journal/registry denial, direct admin DML denial, application role denial, admin API register/revoke, authenticated audit attribution, idempotency, cross-Tenant reassignment and standalone CLI execution. Python unit tests and CLI compilation are included in the PG16/PG17 TXCORE CI job.

Exact-SHA CI [#53153749243](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53153749243) is QUEUED at latest poll; TXCORE PostgreSQL 16 job [164598604521](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53153749243/job/164598604521) and PostgreSQL 17 job [164598604461](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53153749243/job/164598604461) are both QUEUED. No OX-0003 live test pass is claimed yet. Status: **IMPLEMENTED / CI PENDING**. Production/staging databases and real service identities remain untouched; runtime remains disabled. The new unique index intentionally fails closed if an existing actor has multiple Tenant registry rows; such data requires reviewed reconciliation before OX-0003.

Detailed report: [SECURITY OX-0003 service-actor provisioning and worker readiness](reports/SECURITY-OX0003-SERVICE-ACTOR-PROVISIONING-READINESS-20270101.md), Coordination report commit [074719b](https://github.com/avsuglobov/Var3-Qwen/commit/074719bfc52983e6a6d738f7c2fcdcc257008a95).


## Live status refresh — 2027-01-01 22:06 Asia/Bangkok

No tests or workflows were started by this status check. Branch HEADs and existing GitHub Actions were read from GitHub.

| Branch | HEAD | Exact-HEAD Actions | Status |
|---|---|---|---|
| main | `2a1b5e7073cca754142d9ada4d4205df714566e2` | CI run `53141561412` SUCCESS | PASS for CI; ui-audit workflow file fix is committed, no new UI audit was launched by this check |
| CORE | `3716c44cddfd05d5177779072391ae9bd575d613` | W-4 TC/TX run `53156090478` IN_PROGRESS; PG16 and PG17 jobs running | IN PROGRESS; no completed exact-HEAD full CI evidence |
| DESIGN | `707d55d783fead94a2ea35ab5ae2688255fbb6e2` | UI audit run `53152543549` FAILURE; PG16 and PG17 jobs both failed | BLOCKED; prior accessibility UI audit remains failing |
| active SECURITY | `f5ebacd58c40a0fc87b97281ed62463afaf9a238` | CI `53153749243` FAILURE; UI audit `53153749246` IN_PROGRESS (PG17 only); W-4 `53153749249` SUCCESS (PG17); W-3.1 `53153749252` SUCCESS (PG17); UI W-4 `53153749274` SUCCESS | IN PROGRESS / CI BLOCKED by TXCORE cluster isolation failures on PG16 and PG17 |
| legacy SECURITY | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | only old baseline OFQ runs; no new workstream commit | INACTIVE / NOT STARTED |
| OPS | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | no exact-HEAD runs | NOT STARTED / NOT EVIDENCED |
| AI PLATFORM | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | no exact-HEAD runs | NOT STARTED / NOT EVIDENCED |
| COMMERCIAL | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | no exact-HEAD runs | NOT STARTED / NOT EVIDENCED |
| Coordination | `58fe45a528fc98a12137ccf57d076c2368784041` | docs-only branch; no Actions | STATUS RECORD |

### Findings from this refresh

- Main UI-audit change is commit `2a1b5e7073cca754142d9ada4d4205df714566e2`: PR matrix now selects PG17 only and job display name includes PostgreSQL major. Exact-HEAD CI passed. No claim is made that the UI audit itself passed on this commit.
- SECURITY CI failure is isolated to TXCORE cluster isolation on both PostgreSQL versions. Logs show `permission denied for schema txcore_extension` while `app.fn_outbox_worker_readiness(uuid,uuid,jsonb)` reads `txcore_extension.schema_migrations`. Other listed SECURITY acceptance workflows passed, but this does not close AUDIT-008/009.
- DESIGN's exact-HEAD manual UI audit failed on both PG16 and PG17. This remains a release blocker; do not close touch-target, responsive clipping, keyboard or screen-reader findings without evidence.
- CORE's exact-HEAD W-4 TC/TX run was still running at snapshot time; its two PostgreSQL jobs were both in progress. Do not mark the branch green based on earlier SHAs.
- OPS, AI PLATFORM and COMMERCIAL still have no branch-specific commits or exact-HEAD workflow evidence. Existing shared-baseline commits and old OFQ runs are not proof of execution.

### Next actions

- CORE: inspect the final result of run `53156090478`; if failed, use the exact failing job/log to fix in CORE branch.
- DESIGN: inspect run `53152543549` artifacts/logs and fix the first reproducible UI-audit blocker in DESIGN.
- SECURITY: fix the least-privilege grant/ownership path for the readiness function's read of `txcore_extension.schema_migrations`; preserve the intended service-actor boundary and add a regression test before claiming PASS.
- OPS / AI PLATFORM / COMMERCIAL: publish a substantive branch-specific first commit and corresponding Coordination evidence; no task execution is currently verifiable.

No production, payment, customer-data or infrastructure changes were made. No tests or workflows were triggered during this refresh.


## SECURITY OX-0003 permission correction — exact-SHA acceptance (2027-01-01)

Current SECURITY HEAD: `a538691e4fa175bc9f67997ea5dd1a75d7d92064`; PR [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180) remains OPEN/UNMERGED. The readiness query now delegates exact OX journal validation to a narrowly scoped `SECURITY DEFINER` verifier owned by `aiws_migrator`; only `aiws_rls_helper` can execute it. Runtime still receives a boolean and has no direct journal or registry read. The OX-0003 checksum manifest was refreshed. The integration harness now re-runs extension bootstrap to cover grant re-establishment.

Exact-SHA CI [#53156870255](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53156870255):
- PG16 TXCORE cluster isolation [job 164608347246](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53156870255/job/164608347246): **SUCCESS** — outbox worker 12/12; actor/membership race 2/2.
- PG17 TXCORE cluster isolation [job 164608347008](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53156870255/job/164608347008): **SUCCESS** — outbox worker 12/12; actor/membership race 2/2.
- Direct runtime access to `txcore_extension` remains denied as intended. The matching log entries are negative-test evidence, not readiness errors.
- Overall CI remained IN_PROGRESS at update time; only the OX/TXCORE PG16/PG17 acceptance scope is marked PASS.

**Status: OX-0003 provisioning/readiness integration — PASS (PG16 + PG17); full PR CI pending.** Runtime remains disabled, no production/staging DB or real service actor was touched, and PR #180 remains unmerged. Detailed report: [SECURITY OX-0003 permission correction and PG16/PG17 acceptance](reports/SECURITY-OX0003-SERVICE-ACTOR-PROVISIONING-READINESS-20270101.md).


## Targeted remediation — TXCORE SECURITY, DESIGN UI audit, CORE W-4 — 2027-01-01

### SECURITY — TXCORE outbox journal permission failure fixed and verified

- Root cause: `infra/txcore/extensions/outbox_worker/migrate.py::bootstrap_journal()` revoked `USAGE` on `txcore_extension` and `SELECT` on `txcore_extension.schema_migrations` from `aiws_rls_helper` on every invocation. Once OX-0003 was already recorded, subsequent bootstrap/`--list` calls did not re-run OX-0003, leaving the SECURITY DEFINER readiness function without its journal privileges.
- Fix in `security/ASYNC-TENANT-ISOLATION-20270101`: bootstrap now reapplies only the required narrow grants to `aiws_rls_helper` after the revokes. It does not grant journal access to runtime or service-admin roles.
- Regression in `web/tests/txcore-outbox-worker.integration.test.ts`: invoke the extension runner a second time and assert helper schema USAGE + journal SELECT remain available.
- Branch HEAD: `a538691e4fa175bc9f67997ea5dd1a75d7d92064`.
- Exact-HEAD CI `53156870255`: SUCCESS; TXCORE cluster isolation passed on PG16 and PG17, including the outbox worker integration test (15/15 each). W-4 TC/TX run `53156870524`: SUCCESS on PG17 (PR matrix policy). W-3.1 `53156870144`: SUCCESS; security drift `53156870384`: SUCCESS.
- The earlier `permission denied for schema txcore_extension` failure is resolved on this SHA. This does not close AUDIT-008/009 as a whole.

### DESIGN — UI audit failure diagnosed; regression test corrected, re-run still required

- Failed exact prior run `53152543549`: both PG16 and PG17 failed in `web/e2e/system.check.mjs:840` after the API-key disable action, with a 5-second `page.waitForFunction` timeout.
- The old assertion only waited for the query-backed row attribute; it did not first verify that the PATCH request had returned successfully, so API failure and delayed query refresh were indistinguishable.
- Fix in `design/DESIGN-ACCESSIBILITY-FOLLOWUP-20261230`, commit `ec765ed9c33a5bb20882654afea9ae9459a59076`: capture the key ID, await the exact PATCH response, fail with its HTTP status/body on error, then wait for both row `data-enabled=off` and switch `aria-checked=false` with a 15-second bounded wait.
- No UI-audit run exists on the fixed HEAD. This workflow is manual-dispatch-only for DESIGN and the branch has no PR; available GitHub connection does not expose a workflow-dispatch action. Therefore the diagnosis and code change are recorded, but accessibility acceptance remains UNVERIFIED / OPEN. Manual run: Actions → UI-аудит → branch `design/DESIGN-ACCESSIBILITY-FOLLOWUP-20261230` → mode `full`.
- Touch-target, responsive clipping, axe and manual NVDA/VoiceOver findings remain open until the complete audit artifacts are reviewed.

### CORE — current W-4 exact-HEAD acceptance PASS

- The first W-4 run on SHA `591c2005d404ec5967b85697169513d819d95c0e` exposed: (1) untyped JSON parameter `$6` in inbound lead creation (`42P18`); (2) test setup resolving a webhook grant before loading its TAC key; (3) PostgreSQL `bigint` generation returned by node-postgres as string while the test expected a number. The same branch also had test fixture mocks missing required `scopeGenerationEpoch`.
- Fixes: cast the inbound external ID to `text` in `web/lib/server/tx/commands/inbound.ts`; load only the webhook TAC key before constructing the grant; compare generation as the PostgreSQL bigint string; add `scopeGenerationEpoch` to API/auth fixtures.
- Latest keyring-isolation follow-up commit: `fd4e50c3c4cfff4848c1862f978bd811125dfdde` (`test(txcore): load only webhook TAC key for mapping revocation test`).
- Exact-HEAD W-4 run `53157631242`: SUCCESS, PG16 and PG17 both passed. In each matrix job, `tests/txcore-postgres.integration.test.ts` passed 19/19; the additional 8 test files passed 67/67. This is the current CORE W-4 acceptance result.

### Scope and restrictions

- Changes are confined to the existing SECURITY, DESIGN and CORE branches listed above; no main merge, new branch, PR creation, production change, customer data or payment activation was performed.
- DESIGN full UI audit is the only remaining requested verification step; it requires manual workflow dispatch. CORE W-4 and the targeted SECURITY TXCORE regression are green on their exact SHAs.

## CORE exact-SHA PG16/PG17 acceptance — 2027-01-01

This update supersedes the earlier CORE pending/NO-GO labels that referred to the pre-identity-bridge baseline. CORE branch `core/CORE-TENANT-ISOLATION-REGRESSION-20261230` at exact SHA `fd4e50c3c4cfff4848c1862f978bd811125dfdde` passed [W-4 TC/TX PostgreSQL acceptance #53157631242](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53157631242):
- PostgreSQL 16 job [164610800372](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53157631242/job/164610800372): **SUCCESS**.
- PostgreSQL 17 job [164610800658](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53157631242/job/164610800658): **SUCCESS**.

Both jobs passed typecheck, canonical package/CLI/unit validation, Tenant lifecycle PostgreSQL integration, SaaS schema and AI/commercial acceptance, TC-0101…TC-0108, TC-W4-001…TC-W4-004, and TXCORE/TAC/RLS/W-3 identity bridge tests as `app_login`. The W-3 generation contract fixtures, TC-W4-004 SQL syntax, inbound JSONB parameter typing, ephemeral worker/webhook TAC keyring setup, and PostgreSQL bigint assertions were corrected. The IMAP and Telegram TC command integration test now passes, including atomic Inbox/Lead/Message/Audit/Outbox/cursor assertions, replay/conflict behaviour and TC-backed read assertions.

Detailed evidence: [CORE W-3 → TC identity bridge and TXCORE PG16/PG17 acceptance](reports/CORE-W3-TC-PG16-PG17-ACCEPTANCE-20270101.md).

**Disposition:** the requested PG16/PG17 acceptance gate is **PASS**. This does not mean production is activated: no real customer W-3/TC crosswalks or Workspace principals were provisioned, no production TAC keys were created, no runtime feature flag was enabled, no shared/staging/production migration was run, and no live IMAP/Telegram consumer was switched. Production/customer-data admission remains **NO-GO** pending evidence-backed real Workspace provisioning, deployment-managed key material, TC read-path cutover without dual-write, and separate production rollout/rollback acceptance.


## CORE W-3 → TC identity crosswalk and Workspace principal provisioning — exact-SHA PG16/PG17 acceptance (2027-01-01)

This section supersedes the earlier CORE snapshot that listed HEAD `3716c44cddfd05d5177779072391ae9bd575d613` and W-4 run `53156090478` as in progress.

**Current CORE HEAD:** `fd4e50c3c4cfff4848c1862f978bd811125dfdde`  
**Exact-HEAD W-4 TC/TX acceptance:** [run 53157631242](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53157631242) — **SUCCESS**.
- PostgreSQL 16 [job 164610800372](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53157631242/job/164610800372): **SUCCESS**.
- PostgreSQL 17 [job 164610800658](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53157631242/job/164610800658): **SUCCESS**.

CORE now contains additive `TC-W4-004`: explicit W-3 Tenant/Workspace generation crosswalk, explicit W-3 user → TC user crosswalk, evidence-backed approval/revocation, active TC membership checks, one-to-one Tenant mapping enforcement, global identity audit, and revocation serialization. The provisioning utility verifies live W-3 source records using a read-only control-plane DSN and target TC records/keys using an approved DBA DSN. Per-Workspace runtime grant resolution uses `AIWS_WORKER_GRANTS_JSON` descriptors and resolves target UUIDs from the approved TC crosswalk. Canonical TAC v1 signing is unchanged; dedicated worker/webhook key ranges are reserved within the canonical keyring format.

Both PG16 and PG17 passed Python manifest tests, TypeScript typecheck, Tenant lifecycle integration, TC-W4-004 migration, TAC/TX-1/TX-2/RLS and W-3 identity bridge integration, inbound command/read adapter tests, mapping generation/revocation tests, and the W-4.11..W-4.17 contract suite.

**Important boundary:** no approved W-3→TC manifest or sanitized source/target identifiers were present. No real mapping rows, user maps, service principals, TAC secrets or deployment descriptors were provisioned. IMAP and Telegram consumers and existing UI/API reads remain on the legacy Store; they have not been switched. No dual-write, runtime activation or shared/staging/production migration was performed. Readiness remains **NO-GO** for real-route activation and production use.

Detailed report: [CORE W-3 → TC identity crosswalk, Workspace principal provisioning and PG16/PG17 acceptance](reports/CORE-W3-TC-IDENTITY-CROSSWALK-WORKER-PROVISIONING-20270101.md), Coordination report commit [b34314f](https://github.com/avsuglobov/Var3-Qwen/commit/b34314f74b301288462a52ac3b221b6f21d48cee).

### Next required input

Provide the owner-approved manifest (IDs and approval/evidence references only; no secrets or DSNs). It must include W-3 Tenant/Workspace IDs and generation, TC target IDs, source User → TC User mappings, and per-Workspace worker/webhook grants. Then run provisioning in the approved environment, switch IMAP/Telegram and corresponding UI/API reads as one-way TC paths, and repeat PG16/PG17 acceptance after cutover.


## Live status refresh — 2027-01-01 (latest check)

- `main`: HEAD `ef17be03440a1e130f2007f1e1ec95adef84ca3d`, commit `revert: remove misplaced CORE acceptance report from main`; exact-HEAD CI `53157980508` SUCCESS.
- `Coordination`: HEAD `10e87bfd51745b1f335f00152e83598733c1865a` before this status update.
- CORE `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`: HEAD `fd4e50c3c4cfff4848c1862f978bd811125dfdde`; exact-HEAD W-4 `53157631242` SUCCESS, PG16+PG17.
- DESIGN `design/DESIGN-ACCESSIBILITY-FOLLOWUP-20261230`: HEAD `ec765ed9c33a5bb20882654afea9ae9459a59076`; no workflow run on this exact SHA. UI audit fix exists but full audit remains NOT VERIFIED; manual workflow dispatch required.
- SECURITY `security/ASYNC-TENANT-ISOLATION-20270101`: advanced to HEAD `bb3f388e372502b42368c7e0768425f09eb8f713`, commit `fix(outbox): harden disposable worker keyring descriptor checks`. Exact-HEAD CI `53160130550` QUEUED; W-4 `53160130442` IN_PROGRESS; UI audit `53160130418` IN_PROGRESS; W-3.1 `53160130403` IN_PROGRESS; TXCORE drift-check `53160130487` SUCCESS. No failure observed in active jobs at snapshot time.
- OPS, AI PLATFORM, COMMERCIAL: all remain at shared baseline `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab`; no workstream-specific commits or exact-HEAD workflow runs. Status NOT STARTED / NOT EVIDENCED.
- This check only inspected branch refs and existing workflow runs; it did not launch tests or workflows. Statuses above are tied to the exact SHAs and run IDs shown.


## SECURITY — disposable Outbox process and crash/replay stage (2027-01-01)

SECURITY branch `security/ASYNC-TENANT-ISOLATION-20270101` is at exact HEAD `bb3f388e372502b42368c7e0768425f09eb8f713`; PR [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180) remains OPEN/UNMERGED. Added a guarded test-only disposable worker process, independent TAC transactions and keyring checks, and a real child-process crash-before-ACK / restart / receiver UUID dedup integration test. The test asserts the first process exits 86 after receiver commit, the lease is reclaimed, the second process ACKs, two Outbox attempts produce one receiver-side row, and final status is delivered. No SMTP/webhook/Telegram adapters or production worker activation.

Exact-HEAD checks:
- [W-4 TC/TX acceptance #53160130442](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160130442): PG17 SUCCESS.
- [W-3.1 integration #53160130403](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160130403): SUCCESS.
- [Transactional Core drift-check #53160130487](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160130487): SUCCESS.
- [UI type/lint/unit/build acceptance #53160130420](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160130420): TypeScript, ESLint, full Vitest, focused Workspace tests and color checks SUCCESS; production build was still running at update time.
- [Full CI #53160130550](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160130550): QUEUED; exact TXCORE OX worker PG16 job [164618592928](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160130550/job/164618592928) and PG17 job [164618592981](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160130550/job/164618592981) queued. These are the authoritative tests for the new process crash/replay scenario; no PG16/PG17 PASS claim until both complete.

Detailed evidence and commit list: [SECURITY disposable Outbox process and crash/replay acceptance](reports/SECURITY-OUTBOX-DISPOSABLE-PROCESS-CRASH-REPLAY-20270101.md).

Status: IMPLEMENTED; targeted non-OX checks green; process crash/replay PG16/PG17 acceptance pending. Production remains disabled; no staging/production DB, data, secrets or external side effects touched.


SECURITY crash/replay follow-up (same stage): a test-order dependency was removed before acceptance by provisioning a fresh disposable service actor for the process test (the preceding negative test intentionally revokes the primary actor). Latest SECURITY HEAD is now `0a04a70d431f5d9f417241f4228f167050f54459`. Exact-SHA [CI #53160474445](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474445) has started; PG16 job [164619665620](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474445/job/164619665620) and PG17 job [164619665571](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474445/job/164619665571) are QUEUED. No process crash/replay PG PASS claim yet. Updated report: [SECURITY disposable Outbox process and crash/replay acceptance](reports/SECURITY-OUTBOX-DISPOSABLE-PROCESS-CRASH-REPLAY-20270101.md).


SECURITY exact-HEAD evidence correction: the subsequent fresh-actor test fix moved HEAD to `0a04a70d431f5d9f417241f4228f167050f54459`; earlier W-4/W-3/drift/UI successes on `bb3f388e...` are prior-SHA evidence, not current-HEAD PASS. Current-HEAD runs: CI [#53160474445](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474445) active/queued; its TXCORE PG16 job [164619665620](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474445/job/164619665620) and PG17 job [164619665571](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474445/job/164619665571) are QUEUED. W-4 TC/TX [#53160474454](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474454) is QUEUED; W-3.1 [#53160474467](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474467) and drift-check [#53160474659](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474659) are IN PROGRESS; UI type/lint/unit/build [#53160474468](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474468) and UI audit [#53160474492](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474492) are IN PROGRESS. The detailed report was corrected to separate current-head from prior-head evidence.


SECURITY crash/replay first live PG matrix finding: on SHA `0a04a70d431f5d9f417241f4228f167050f54459`, both OX integration jobs failed only in the new child-process test: PG16 [164619665620](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474445/job/164619665620) and PG17 [164619665571](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160474445/job/164619665571). The preceding 12 integration tests passed on each version; the child exited 1 rather than injected exit 86. Added child stderr/status diagnostics in SECURITY commit [71547fb](https://github.com/avsuglobov/Var3-Qwen/commit/71547fb6b58f297a39a7edecbac71607f92651d7). New exact-SHA CI [#53160711762](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160711762) is active; PG16 [164620413261](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160711762/job/164620413261) and PG17 [164620413153](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160711762/job/164620413153) are in progress. Do not mark the process stage PASS until child stderr identifies the cause, fix is applied if needed, and both exact-SHA jobs pass.


SECURITY crash/replay root cause: the child worker correctly claimed an older pending event from the shared integration Tenant; the disposable test receiver rejected that event's non-`contact.created` type. The same fixture issue was confirmed on PG16 and PG17; it was not a TAC/readiness failure. Fix [71d28a4](https://github.com/avsuglobov/Var3-Qwen/commit/71d28a4ccdf878238509e6830e0991c118a7dbd5) isolates the process test in a fresh disposable Tenant with its own active control row, service actor and sole test event. Latest SECURITY HEAD: `71d28a4ccdf878238509e6830e0991c118a7dbd5`. Await exact-SHA PG16/PG17 rerun before acceptance. Details: [SECURITY Outbox disposable process crash/replay](reports/SECURITY-OUTBOX-DISPOSABLE-PROCESS-CRASH-REPLAY-20270101.md).


SECURITY disposable Outbox process acceptance is now **PASS on PG16 and PG17** at exact HEAD `71d28a4ccdf878238509e6830e0991c118a7dbd5`. Full CI [#53160847502](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160847502): PG16 [job 164620819034](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160847502/job/164620819034) SUCCESS and PG17 [job 164620818813](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160847502/job/164620818813) SUCCESS. Both ran the OX migration/re-bootstrap and the full Outbox integration suite 13/13, including actual child-process crash after receiver commit, restart/replay, receiver UUID dedup and ACK; OX-0002 race tests 2/2. W-4 TC/TX [#53160847464](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160847464), W-3.1 [#53160847595](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160847595) and drift-check [#53160847512](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53160847512) also SUCCESS on this SHA. Overall full CI non-TXCORE jobs and UI audit were still active; do not mark the entire PR CI green until they finish. Detailed report: [SECURITY disposable Outbox process and crash/replay acceptance](reports/SECURITY-OUTBOX-DISPOSABLE-PROCESS-CRASH-REPLAY-20270101.md).


CORE inbound TC facade follow-up (2027-01-02): CORE commit `85f5eb7d568b5ad7e3be563f265a34a2acc9fe9f` adds a server-side Workspace execution facade for IMAP worker, Telegram polling worker, Telegram webhook and authenticated TC reads. Exact-commit W-4 acceptance workflow [#53230451603](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53230451603) is **PASS**: PostgreSQL 16 job [164842063853](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53230451603/job/164842063853) SUCCESS and PostgreSQL 17 job [164842063472](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53230451603/job/164842063472) SUCCESS. This validates existing W-4 acceptance on the facade commit; it does not prove consumer cutover. Review confirms IMAP `mailPollTick`, Telegram `telegramPollTick` and webhook still invoke legacy Store handlers, while the TC read model remains raw normalized rows rather than a complete compatibility DTO for existing UI schemas. Consumer integration and UI/API read compatibility are still **NOT IMPLEMENTED**; no dual-write, real principal provisioning or production activation. Customer-data admission remains **NO-GO**.


## Live branch verification — 2027-01-02

Repository refs were re-read directly from GitHub. This is a new point-in-time snapshot; older rows above are historical and must not override these exact HEADs.

| Branch | Exact HEAD | Latest evidence at this HEAD | Status |
|---|---|---|---|
| `Coordination` | `7aede96df0e0eceb06412c64b5fbedc89f3667e1` | Documentation-only commit updating this status register; no code CI expected. | ACTIVE — coordination/reporting |
| `main` | `ef17be03440a1e130f2007f1e1ec95adef84ca3d` | CI #53157980508 SUCCESS. | CI PASS at recorded HEAD |
| `core/CORE-TENANT-ISOLATION-REGRESSION-20261230` | `85f5eb7d568b5ad7e3be563f265a34a2acc9fe9f` | New commit adds `web/lib/server/tx/workspace-execution.ts` (93 lines); exact-HEAD W-4 PG16/PG17 run #53230451603 SUCCESS. No full CI run surfaced for this SHA in the checked push/PR event queries. | IMPLEMENTED; W-4 PASS; full acceptance not established |
| `design/DESIGN-ACCESSIBILITY-FOLLOWUP-20261230` | `ec765ed9c33a5bb20882654afea9ae9459a59076` | No workflow runs found for this exact SHA in push or pull_request event queries. The earlier UI-audit fix has not been validated on this HEAD. | NOT VERIFIED — full UI audit and accessibility findings remain open |
| `security/ASYNC-TENANT-ISOLATION-20270101` | `65771d8bde04f0bc0838d638087b53b8db23e278` | Latest commit changes disposable Outbox worker shutdown. Exact-HEAD CI #53229915836 SUCCESS; W-4 #53229915839 SUCCESS; W-3.1 #53229915928 SUCCESS; TXCORE drift #53229915789 SUCCESS; UI W-4 static #53229915828 SUCCESS; UI audit #53229915872 IN_PROGRESS at check time. | TESTED; core CI gates green; UI audit pending; AUDIT-008/009 not closed by this alone |
| `security/SAAS-SECURITY-20261231` | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | Shared baseline only; listed OFQ-1 workflow successes are not security-task evidence. | NOT STARTED / NOT EVIDENCED — use active SECURITY branch instead |
| `ops/SAAS-OPS-DR-20261231` | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | No workstream-specific commit or task-specific CI. | NOT STARTED / NOT EVIDENCED |
| `ai-platform/SAAS-AI-PLATFORM-20261231` | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | No workstream-specific commit or task-specific CI. | NOT STARTED / NOT EVIDENCED |
| `commercial/SAAS-COMMERCIAL-20261231` | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | No workstream-specific commit or task-specific CI. | NOT STARTED / NOT EVIDENCED |

### Required next actions from this snapshot

1. **CORE:** inspect the new workspace execution facade and run the complete exact-HEAD CI / relevant PG16+PG17 suites; W-4 alone is not full acceptance.
2. **DESIGN:** dispatch the full UI audit on the current branch HEAD and close the known touch-target, responsive clipping, fixture and system-E2E gaps with artifacts.
3. **SECURITY active:** wait for UI audit #53229915872 to finish, inspect artifacts and remaining AUDIT-008/009 negative cases; do not close findings based only on green CI.
4. **OPS / AI PLATFORM / COMMERCIAL:** publish a first substantive branch-specific commit and a Coordination evidence report. Shared-baseline workflow runs do not count as progress.
5. The old `security/SAAS-SECURITY-20261231` branch is stale relative to active `security/ASYNC-TENANT-ISOLATION-20270101`; do not use it as the execution branch.

Evidence links:
- CORE W-4: https://github.com/avsuglobov/Var3-Qwen/actions/runs/53230451603
- SECURITY CI: https://github.com/avsuglobov/Var3-Qwen/actions/runs/53229915836
- SECURITY W-4: https://github.com/avsuglobov/Var3-Qwen/actions/runs/53229915839
- SECURITY W-3.1: https://github.com/avsuglobov/Var3-Qwen/actions/runs/53229915928
- SECURITY drift: https://github.com/avsuglobov/Var3-Qwen/actions/runs/53229915789
- SECURITY UI static: https://github.com/avsuglobov/Var3-Qwen/actions/runs/53229915828
- SECURITY UI audit: https://github.com/avsuglobov/Var3-Qwen/actions/runs/53229915872


CORE inbound consumer contract review (2027-01-02): before cutover, identified blockers are now recorded in the CORE acceptance report: IMAP account config lacks verified per-Workspace binding in `mailPollTick`; legacy Lead DTO requires stage/funnel/agent IDs not guaranteed by TC; Conversation requires legacy context/messages shape not represented by normalized TC rows; Telegram chatType is absent from TC channel_messages; and TC `new` statuses need explicit mapping to legacy Russian status enums. No poller/webhook switch was made; this is a deliberate fail-closed boundary, not a passed cutover. Next: per-Workspace provider-account registry, normalized schema additions, explicit DTO/status mapping and schema-backed tests, then coordinated writer/read cutover. Customer-data admission remains **NO-GO**.


CORE inbound metadata follow-up (2027-01-02): exact HEAD `11722f3a15c817a45a1d6e93860e8d324997efc1` adds validated Telegram `chatType` persistence in normalized message metadata, TC read exposure, strict legacy status/chat-type mapping helpers and focused Vitest coverage wired into W-4. Workflow [#53231090130](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53231090130) was queued / PG16+PG17 jobs in progress at the last check; **not yet PASS**. Immutable TC-0101..0108 unchanged; no TC-0109. No consumer cutover, no dual-write, no production provisioning. Workspace provider binding and complete Lead/Conversation compatibility remain blockers; customer-data admission **NO-GO**.


CORE integration registry review (2027-01-02): refined finding — encrypted legacy IMAP/Telegram config is already Workspace-scoped via `.data/secrets-ws/<workspaceId>.json`; missing piece is a verified per-account/bot binding to TC integration/secret reference. TC-0106 already has `tenant_integrations`, `secret_references`, `integration_cursors`, but `tenant_integrations` unique `(tenant_id,integration_id)` permits only one instance per catalog provider per Tenant (workspace_id nullable), while legacy config can contain multiple accounts/bots. Do not create a duplicate registry or mutate immutable TC-0106; architecture must decide single integration with account-keyed config/ref/cursor namespacing versus formally versioned schema evolution. Secret external_ref remains opaque vault pointer, never plaintext. Consumer cutover remains blocked pending binding contract and worker/webhook TAC-scoped resolution/tests.


CORE exact-SHA CI update (2027-01-02): `11722f3a15c817a45a1d6e93860e8d324997efc1` W-4 workflow [#53231090130](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53231090130) **PASS** on PG16 and PG17, including new strict compatibility mapping tests. Newer CORE commit `0d9b77b782296a5dfc01ee1b02ff7d8c74944ce6` adds PostgreSQL integration assertions proving Telegram chatType survives write/read for worker and webhook messages; exact-HEAD W-4 [#53231429051](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53231429051) is **IN PROGRESS**, so this change is not yet accepted. Provider binding design constraint and no-cutover boundary remain as documented.


CORE CI correction: exact-HEAD run [#53231429051](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53231429051) failed PG16+PG17 at typecheck because the new test fixture widened `chatType` enum literals to `string`; integration tests were skipped. Fixed fixture typing using `as const` in CORE commit `5f5802609e2b737ab9e078fa9864924bbefbde8e`. Awaiting fresh exact-HEAD W-4 acceptance; do not treat Telegram DB read assertion as accepted until it passes.


CORE security review addendum: TC-0108 dynamic RLS gives `tenant_integrations` a Workspace policy; a worker sees only rows with matching workspace_id. A null-workspace tenant-level integration is visible only to a tenant manager in tenant scope. `secret_references` has tenant_id but no workspace_id and is tenant-scoped, so Workspace workers cannot read it directly. Direct worker join to resolve vault secrets is therefore unavailable by design. Need narrow audited control-plane resolver or formally approved workspace-scoped secret-binding schema; no broad RLS grants/plaintext exposure. Negative authorization/revocation tests required before cutover.


CORE exact-HEAD W-4 update: commit `5f5802609e2b737ab9e078fa9864924bbefbde8e` **PASS** on PG16 and PG17 in workflow [#53231589451](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53231589451). The run includes typecheck, strict mapping tests and full TC/TX acceptance; the PostgreSQL integration fixture verifies Telegram `chatType` is written/read as `private` for worker delivery and `group` for webhook delivery. This is metadata/read-path acceptance only, not full UI/API DTO or poller/webhook consumer cutover. TC provider secret resolver and account-binding contract remain open; no production provisioning/activation; customer-data NO-GO.


CORE resolver / multi-account / DTO contract follow-up (2027-01-02): branch `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`, exact commit `196932be5502e02574870016c3240dbe72343b9e`, adds the narrow resolver policy contract, account/bot binding + cursor model, fail-closed resolver core, and negative tests; also adds strict versioned Lead/Conversation legacy projection validators/tests. TC-0106/0108 remain unchanged. W-4 run [#53233211621](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233211621) queued on PG16+PG17 at update time; no PASS claim. Resolver's trusted DB/control-plane + vault adapter and child binding schema evolution are still outstanding; projection production by TC writers/readers is also outstanding. **No poller/webhook/UI/API cutover.** Customer-data admission remains **NO-GO**.


CORE resolver W-4 correction (2027-01-02): exact-HEAD run [#53233211621](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233211621) failed at TypeScript typecheck (PG17); PG16 was cancelled by the next push. Corrected stale deny-helper arguments and narrowed negative-test fixtures. Current CORE commit `5c2b217cfe5591d357f1ba7209462cccd0d91f04`; exact-HEAD W-4 [#53233452286](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233452286) is running/queued on PG16+PG17; no PASS claim. The first failed run is retained as evidence. Consumer cutover remains blocked.


CORE resolver / DTO exact-HEAD acceptance (2027-01-02): commit `5c2b217cfe5591d357f1ba7209462cccd0d91f04`, W-4 [#53233452286](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233452286): **PG16 PASS + PG17 PASS**. Typecheck, strict inbound mapping tests, resolver policy/negative unit tests, versioned Lead/Conversation DTO contract tests, and full existing W-4 TC/TX/RLS/W-3 acceptance passed. Initial typecheck failure #53233211621 was corrected and retained in evidence. Important: no DB-backed control-plane resolver/vault bridge, no child-binding schema migration, no DB secret-reference RLS negative integration suite, and no complete TC projection materialization yet. Therefore poller/webhook and UI/API cutover remain **blocked**; no dual-write, production provisioning or runtime enablement. Customer-data admission **NO-GO**.


## SECURITY exact-HEAD acceptance and OX-0004 design — 2027-01-02

This supersedes the earlier SECURITY pending labels above. Active branch
`security/ASYNC-TENANT-ISOLATION-20270101` and PR #180 both point to
`f3c61c0d1c0514c3b0e39c5acbc5d4c068501d69`.

- Full CI [#53233435384](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233435384): **SUCCESS**, including quality/unit/eval/build, e2e security, F-001 PG16/PG17 isolation and isolated PostgreSQL suites.
- Full UI audit [#53233435295](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233435295): **SUCCESS**.
- W-4 TC/TX [#53233435337](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233435337): **SUCCESS**.
- W-3.1 Tenant integration [#53233435363](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233435363): **SUCCESS**.
- TXCORE drift-check [#53233435343](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233435343): **SUCCESS**.

Adapter timeout/shutdown and prior disposable process crash/replay stage are
implemented; no production adapter/worker is enabled. PR #180 remains open and
unmerged.

Next SECURITY block is OX-0004 dead-letter replay. Design-only artifact:
[OX-0004 contract](https://github.com/avsuglobov/Var3-Qwen/blob/security/ASYNC-TENANT-ISOLATION-20270101/docs/security/OX-0004-DEAD-LETTER-REPLAY-CONTRACT-20270102.md),
commit [b26a2a6](https://github.com/avsuglobov/Var3-Qwen/commit/b26a2a66fcd0244934b53cd67ecfa9b17841a77f).
It specifies bounded replay generations, immutable replay audit/idempotency,
operator authorization and Tenant fencing plus PG16/PG17 acceptance. It is
not an applied migration; dead rows remain terminal pending verification of
the canonical operator identity/audit mechanism and DB privilege model.
Detailed update:
[SECURITY acceptance and OX-0004 design](reports/SECURITY-OUTBOX-ADAPTER-TIMEOUT-SHUTDOWN-20270102.md).


OX-0004 design refinement: reviewed OX-0003 and TC-0103 source. The replay
admin contract will follow the established `session_user` + dedicated NOLOGIN
role-membership check, and the event UUID is the immutable Outbox primary key.
The worker's OX readiness manifest is hard-coded to exactly OX-0001..0003 in
both runtime entrypoints; an OX-0004 rollout must update the DB readiness
function and both compiled manifests atomically. Updated design:
[3796be3](https://github.com/avsuglobov/Var3-Qwen/commit/3796be370510e80c89f09cefd31cd6470477d822).
Implementation has not begun; dead rows remain terminal.


## SECURITY OX-0004 audited dead-letter replay — 2027-01-02

Branch `security/ASYNC-TENANT-ISOLATION-20270101`, latest checked HEAD
`54119c980b3650beaaa861fba2c21a490c6c9edf`; PR #180 remains open/unmerged.

Implementation is committed: additive OX-0004 migration, bounded three-generation
replay, immutable forced-RLS audit, dedicated replay-admin role and SECURITY
DEFINER API, session_user-based operator attribution, replay CLI, exact four-entry
worker readiness manifests, and initial PG acceptance cases for idempotency,
concurrency, ceiling, cross-Tenant/non-dead rejection and DML denial.

**Status: ACCEPTANCE PENDING.** Current exact-HEAD CI [#53237225278], W-4 TC/TX
[#53237225259], W-3.1 [#53237225212], UI audit [#53237225292], UI W-4
[#53237225271] and drift-check [#53237225266] are queued/pending; no OX-0004
PG16/PG17 or full-CI PASS is claimed. The required CI syntax validation now
includes the new replay CLI. A follow-up privilege review narrowed the replay
row projection to explicit scalar columns and recalculated both worker pins. A follow-up review corrected the replay row
projection to use only explicitly granted scalar columns; both worker manifest
pins were recalculated from the corrected migration bytes. Verify
migration checksum, re-run/no-op, runtime readiness and live replay behavior on
the exact latest HEAD before acceptance. No production/staging DDL, admin
principal provisioning, event replay or worker activation. Detailed evidence:
[SECURITY OX-0004 implementation report](reports/SECURITY-OX-0004-DEAD-LETTER-REPLAY-IMPLEMENTATION-20270102.md).


### SECURITY OX-0004 first live acceptance — corrective pass 2027-01-02

First full CI on `54119c980b3650beaaa861fba2c21a490c6c9edf` exposed three
outbox integration test failures identically on PG16 and PG17: stale OX-0003
test manifest; private audit-table FK access on outbox deletion; and user-disable
claim fencing not observed. Corrected the test manifest to OX-0004, removed the
audit FK while retaining the immutable event UUID, and made user-disable claim
invalidation explicit/idempotent. Strengthened the test to check the claim
state before and after disable. Corrected OX-0004 SHA-256 pin in both worker
entrypoints and test manifest.

Current exact HEAD: `f3aa43e5da98a8c93bfd470f01c54d943a8d00e7`.
CI [#53239301453] queued; W-4 TC/TX [#53239301481] in progress; W-3.1
[#53239301360] in progress; drift [#53239301482], UI audit [#53239301581]
and UI W-4 [#53239301411] queued. **Acceptance remains pending; no PASS claim.**
The third fix is not accepted until exact-head PG16/PG17 tests pass.
[Detailed failure and remediation report](reports/SECURITY-OX-0004-DEAD-LETTER-REPLAY-IMPLEMENTATION-20270102.md).


CORE W5 / projection update (2027-01-02): exact HEAD `781d96ef8cdc6b543b64d7438bed7a5a54a79123`, W-4 [#53239047291](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53239047291): **PG16 PASS + PG17 PASS**. W5-001 account bindings/secret refs/cursors + TAC DB resolver/rotate/revoke; W5-002 approved W-3 agent mapping + Lead stage identity + narrow helper-owned inbound event append; DB resolver facade; TX2 complete Lead/Conversation projections and strict W-3-authenticated read adapter are implemented and covered by PG16/PG17 tests. Remaining hard gates: concrete vault handle provider with use-time revocation fencing, real approved Workspace/account/agent bindings, authoritative backfill of existing TC rows lacking projections. **No consumer cutover:** IMAP poller, Telegram poller/webhook and UI/API remain on existing paths until those gates close. No dual-write, production provisioning or runtime enablement. Customer-data admission **NO-GO**.


CORE resolver facade follow-up (2027-01-02): exact HEAD `5b05f2d80f70ac6a442e538c8a7fca282e264564`, W-4 [#53240192266](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53240192266): **PG16 PASS + PG17 PASS**. Added end-to-end integration coverage for W-3 trusted grant → W5 DB binding resolver → rotation generation/key-version validation → audit → synthetic opaque vault handle. Runtime pool health check now verifies app login cannot execute worker principal provisioning/revocation functions. Remaining: concrete vault provider/use-time fencing, approved real bindings and legacy TC projection backfill. Consumer cutover remains blocked; no production provisioning or runtime activation.


CORE encrypted Workspace vault provider follow-up (2027-01-02): exact HEAD `d2585b3fed87faeba90fefab679c2fdc9f760587`, W-4 [#53241706961](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53241706961): **PG16 PASS + PG17 PASS**. Added concrete encrypted-Workspace-file vault provider with 30-second process-local opaque one-shot handles, exact account-key/provider/reference/key-version checks, and use-time DB revalidation for rotation/revocation. Tests cover IMAP/Telegram, cross-Workspace/provider, rotated refs, stale generation, wrong audience, revocation and cleanup. Remaining: real approved secret-reference metadata/TC account bindings and authoritative projection backfill. Consumer cutover has not started; poller → webhook → UI/API remain gated. No production provisioning or runtime activation.


## SECURITY OX-0004 acceptance — 2027-01-02

OX-0004 audited dead-letter replay is **PASS** on exact HEAD
`d4e6dd8e1180fe3405cbe97efbc843bde514a8eb`: CI [#53248406625],
W-4 PG acceptance [#53248406571], W-3.1 [#53248406621], UI audit
[#53248406581], UI W-4 [#53248406578] and TXCORE drift [#53248406565]
all succeeded. PR #180 remains open and unmerged; production worker remains
disabled.

Next lifecycle hardening adds a PostgreSQL-backed graceful-shutdown test for
the existing long-running loop. Exact candidate HEAD
`d222fb3f84a9dd3e07f0f5adb970632bc0f707de`; CI [#53251861421], W-4
[#53251861450], W-3.1 [#53251861416], UI audit [#53251861415], UI W-4
[#53251861417] and drift-check [#53251861424] are queued/in progress.
Acceptance remains pending on that SHA. No production adapters or runtime
activation.


## CORE continuation — exact-HEAD poller adapter acceptance (2027-01-02)

This section supersedes earlier CORE HEAD/run references above.

| Stream | Branch / exact HEAD | CI evidence | Status / next action |
|---|---|---|---|
| CORE | `core/CORE-TENANT-ISOLATION-REGRESSION-20261230` — `16653debd172c6ed9e6f5df612fc49eb3d8b519f` | [W-4 TC/TX acceptance #53253547681](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53253547681): **SUCCESS**; PG16 and PG17 both **36/36 steps**. Includes TypeScript, W5-003/W5-004 migrations, TC PostgreSQL integration, IMAP/Telegram unit tests, TC-native poller tests and Workspace context regressions. | **IMPLEMENTED / TESTED; CUTOVER NOT READY.** TC-native IMAP poller adapter is behind two disabled gates. TC-native Telegram adapter exists but is not wired to the scheduler: CSAT callback persistence and transactional Outbox delivery are prerequisites. UI/API read compatibility and evidence-backed Workspace principal provisioning remain open. No production migration, flag activation, webhook switch or customer data. Customer-data admission remains **NO-GO**. |

Changed CORE areas include:
- `web/lib/server/workspaces/context.ts`, `web/lib/server/workspaces/index.ts`, `web/lib/server/tx/postgres-integration-secret-repository.ts`: verified W-3 generation propagation and one-shot worker credential callback.
- `web/lib/server/mail/imap.ts`, `web/lib/server/mail/channel.ts`, `web/lib/server/mail/tc-poller.ts`, `web/lib/server/mail/poller.ts`: UIDVALIDITY-safe TC IMAP adapter with explicit disabled cutover gates.
- `web/lib/server/telegram/tc-poller.ts` and `web/lib/server/tx/commands/inbound.ts`: TC Telegram adapter, phone/chat identity matching and atomic inbound blob persistence.
- `infra/txcore/w5/TC-W5-003-worker-blob-attachment-policies.sql`, `TC-W5-004-telegram-chat-contact-identity.sql`: additive scoped RLS and contact identity evolution; frozen TC-0104/0107/0108 files unchanged.
- `.github/workflows/w4-txcore-postgres.yml` and new mail/Telegram poller tests: PG16/PG17 regression coverage.

Next ordered work: finish Telegram CSAT projection and transactional Outbox claim/delivery/ack/retry; then wire the Telegram poller behind an independent disabled gate and test mixed message/callback batches. Only after both pollers are accepted should webhook ingress be moved to TC, followed by complete TC read DTO and UI/API cutover. No direct or dual-write fallback is permitted.


## SECURITY OX-0004 / TX-2 producer continuation — 2027-01-02

Work branch `security/ASYNC-TENANT-ISOLATION-20270101`, exact HEAD
`81764b2181a38a5eccf2374477f65133c7338b90`.

The PostgreSQL integration suite now exercises the existing
`createContactWithOutbox` producer end-to-end through TX-1/TX-2: atomic contact,
audit and Outbox writes, durable receipt, replay without duplicate events, and
same-key/different-payload conflict. Corrected a test-only JSONB evidence
predicate type mismatch after the first PG16/PG17 run; the corrected tests
passed.

- CI [#53254971180](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53254971180): **SUCCESS**, including F-001 TXCORE isolation on PG16 and PG17.
- W-4 [#53254971181](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53254971181): **SUCCESS**, PostgreSQL 17 PR acceptance.
- W-3.1 [#53254971271](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53254971271): **SUCCESS**.
- TXCORE drift [#53254971379](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53254971379): **SUCCESS**.
- UI W-4 [#53254971205](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53254971205): **SUCCESS**.
- Full UI audit [#53254971182](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53254971182): still running at update time.

**Producer boundary:** the contact producer is a tested command helper, not
an HTTP route. `/api/v1/leads` remains on the legacy store; no existing route
was silently redirected. Before route wiring, complete approved W-3 identity
mapping, production TX pool/TAC key provisioning and a reviewed API contract.
No production DDL, service-principal provisioning, adapter activation, worker
enablement or replay operation.


## SECURITY — exact-HEAD TX-2 acceptance and identity bridge dependency (2027-01-02)

SECURITY work HEAD `81764b2181a38a5eccf2374477f65133c7338b90` has now passed
the complete acceptance matrix, including full UI audit
[#53254971182](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53254971182)
(**SUCCESS**). The TX-2 `createContactWithOutbox` producer helper has PG17 W-4
acceptance and PG16/PG17 TXCORE isolation coverage. It remains a tested helper,
not an HTTP route.

A read-only cross-branch audit found the W-3→TC identity bridge implemented on
CORE HEAD `5290b3d30cfbedc9557825d8519432089fb6447b`, with exact-HEAD W-4
PG16/PG17 **SUCCESS** in run
[#53255887510](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53255887510).
That bridge is not yet in SECURITY: SECURITY currently has W-4-001/002 only,
whereas CORE carries W-4-003/004 and the approved DB-backed identity resolver.
No real mapping manifest or source/target rows have been provisioned.

No route cutover is safe yet: `/api/v1/leads` is a Lead/legacy-Store contract,
not the tested TC Contact producer contract. The next source-only block is to
reconcile the CORE W-4-003/004 identity bridge into SECURITY and then implement
a domain-correct route slice with PG16/PG17 acceptance. No UUID coercion,
legacy dual-write, production DDL, service-principal provisioning, secret
installation, external adapter activation, worker enablement or replay action.
PR #180 remains open/unmerged.


## SECURITY — W-3/TC identity bridge integrated with OX/TX-2 (2027-01-02)

Exact SECURITY HEAD: `ce2dfa09255bfacd5ccb02d4149429366724567a`.

CORE TC-W4-003/004 are now reconciled into SECURITY. W-3 request context carries
the active Tenant generation, and Transaction Core resolves source W-3 user/
Workspace identities only through approved DB crosswalks and active target
memberships/controls. The live schema uses `saas_tenants.generation_epoch`
(not a nonexistent `saas_tenant_workspaces.scope_generation_epoch`).

PG17 W-4, W-3.1, CI, drift-check and UI W-4 static acceptance are **SUCCESS**.
CI ran the combined OX-0001..0004 + TC-W4-003/004 acceptance on both PG16 and
PG17, including the OX Tenant-scope actor compatibility test and TX-2 producer
integration. Typecheck, lint, full Vitest, color checks, eval dry-run and
production build are **SUCCESS**. Full UI audit
[#53260322410](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53260322410)
was still in progress at update time.

Scope remains test-only: no real crosswalk data, production DDL, key/secret
provisioning, service-principal provisioning, API route cutover, external
adapters, production worker or replay. Runtime stays disabled; PR #180 remains
open/unmerged.


---

# Repository-wide live branch refresh — 2027-01-02 14:15 UTC+07

The complete ten-branch inventory and evidence are recorded in [REPOSITORY-BRANCH-STATUS-20270102.md](reports/REPOSITORY-BRANCH-STATUS-20270102.md). That report supersedes earlier live status tables above where branch HEADs or workflow results differ.

Key deltas: main `d731f1c` CI #53249467893 PASS; CORE regression branch HEAD `4ab931f` has W-4 PASS #53263059896 only on ancestor SHA `1afedb3`, so exact HEAD remains unverified; new CORE P0-E branch HEAD `04688b4` has PG17 PITR/restore PASS #53264560911 while PG16 and other safety checks remain queued, and older authoritative-storage run #53264555714 has PG17 Typecheck failure; DESIGN HEAD `335905d` UI audit #53260591517 failed browser regressions on PG16/PG17; active SECURITY HEAD `d00b6f8` has staging/preflight/drift/W-3.1 PG17 passes but CI/W-4/UI checks are still queued or running; OPS/AI PLATFORM/COMMERCIAL and stale SECURITY branch remain at shared baseline `bcc0b1d` without task-specific commits/runs. PR #180 remains open/unmerged. See report for every branch SHA and next action.

SaaS launch and customer-data admission remain NO-GO. No merge or production action was taken.


## SECURITY exact-HEAD acceptance refresh — 2027-01-02

The earlier 14:15 snapshot above is superseded for SECURITY by the completed exact-HEAD verification below. Active branch `security/ASYNC-TENANT-ISOLATION-20270101` and PR #180 both point to `d00b6f8b290ef5f79444260fc71179f85fdcd81c`; PR #180 is open/unmerged.

- CI [#53264523886](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53264523886): **SUCCESS**, with F-001 TXCORE cluster isolation on both PostgreSQL 16 and 17; both jobs applied OX-0001..0004 and TC-W4-003/004 before running integration suites. Quality, typecheck, lint, Vitest, eval dry-run, production build and security E2E succeeded.
- W-4 TC/TX PostgreSQL acceptance [#53264523852](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53264523852): **SUCCESS** (PG17), including W-3 bridge, TAC, TX-1/TX-2 and W-4 schema/runtime acceptance.
- W-3.1 [#53264523909](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53264523909): **SUCCESS**.
- Drift-check [#53264523864](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53264523864): **SUCCESS**.
- UI W-4 [#53264523890](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53264523890): **SUCCESS**.
- Full UI audit [#53264523931](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53264523931): **SUCCESS**.
- Staging bundle [#53264523914](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53264523914) and deployment preflight [#53264523963](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53264523963): **SUCCESS**.

Job logs were checked for the exact checkout SHA `d00b6f8b290ef5f79444260fc71179f85fdcd81c`; no ancestor-SHA results are used. Detailed evidence: [SECURITY OX-0004 implementation and exact-HEAD acceptance report](reports/SECURITY-OX-0004-DEAD-LETTER-REPLAY-IMPLEMENTATION-20270102.md).

**Operational boundary:** staging bundle is prepared and validated but no VPS has been deployed and no staging DB was started. No real crosswalk rows, TAC secrets, principals, deployment grants, external adapters, production worker or replay operation were created. Production and customer-data admission remain **NO-GO**. Next: provision the owner-controlled VPS and secret-manager destination, then execute isolated staging PG16/PG17 bring-up; keep PR #180 open/unmerged.


## SECURITY final five-point audit — 2027-01-02 (supersedes earlier SECURITY snapshots)

**Final SECURITY branch HEAD:** `9433c518eabaa02320040d1e871da036d360e9a7`. PR #180 is open/unmerged and GitHub reports it mergeable.

- **P1 migrations/RLS/privileged SQL:** OX-0001..0004 and TC-W4-003/004 reviewed; exact-head PG16/PG17 TXCORE integration and direct-DML/cross-Tenant negative controls passed. No confirmed cross-Tenant bypass in reviewed paths.
- **P2 cross-workstream consistency:** explicit W-3→TC crosswalks and source generation epoch only; no inferred mapping or UUID coercion. Workspace principals are separate from OX Tenant actors. TX-2 Contact producer remains an atomic helper, not an unreviewed route cutover.
- **P3 fail-closed:** TAC, membership, control-plane, revocation and generation checks pass. Real-HTTP two-Tenant acceptance: PG16 **72/72**, PG17 **72/72**, zero failures.
- **P4 secret review:** no committed production secret/private key/GitHub/AWS credential found. Only CI-generated ephemeral DB credentials and a synthetic test-only login matched credential patterns. Loopback-only staging ports.
- **P5 merge/deployment blockers:** 257 ahead / 51 behind main; 26 main-side changed paths since merge base have zero overlap with the PR's 53 changed files. GitHub mergeable=true. No VPS, no staging DB, no real crosswalk rows, TAC secrets, principals, grants, adapters, worker or replay operation. Production/customer-data admission remains **NO-GO**.

Exact-head runs:
- CORE hosted [#53270017213](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53270017213) — SUCCESS; real-HTTP PG16/PG17 and TXCORE PG16/PG17, required gate success.
- CI [#53270017194](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53270017194) — SUCCESS.
- W-4 [#53270017249](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53270017249), W-3.1 [#53270017223](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53270017223), drift [#53270017143](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53270017143), UI W-4 [#53270017247](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53270017247), staging bundle [#53270017328](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53270017328), preflight [#53270017163](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53270017163) — all SUCCESS.

Two CI harness gaps were fixed: automatic SECURITY PR/push trigger and mandatory PG16/PG17 HTTP matrix; TC-W4-003/004 are now applied in the TXCORE bridge integration harness. The full screenshot UI audit [#53270017178](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53270017178) was still running and is not a SECURITY required gate.

**Disposition:** source implementation and required acceptance are complete; PR #180 is ready for owner merge. Do not enable production runtime or admit customer data until the owner-controlled VPS, secret manager and isolated staging acceptance exist.