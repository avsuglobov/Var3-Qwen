# SaaS parallel workstreams — branch dispatch (2026-12-31)

Repository: `avsuglobov/Var3-Qwen`

Coordination baseline at dispatch: `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab`.

Each workstream owns its named branch and must keep its implementation isolated from CORE and DESIGN; record decisions, findings, acceptance evidence and any cross-stream dependency in `Coordination` before proposing integration.

## Branches and one-sentence agent tasks

| Workstream | Branch | Task |
|---|---|---|
| SECURITY | `security/SAAS-SECURITY-20261231` | Independently resolve AUDIT-008/AUDIT-009 and the SaaS threat-model gaps by tracing tenant/workspace context across async boundaries, API keys, workers, callbacks and retries, defining fail-closed authorization and control-plane boundaries, adding reproducible cross-tenant negative tests and a route/permission matrix, and publishing evidence-backed findings and a prioritized remediation proposal without changing CORE/DESIGN branches or production security settings. |
| OPS / STORAGE / DR | `ops/SAAS-OPS-DR-20261231` | Produce an evidence-based storage and operations readiness package covering database/object/log/secret topology, multi-instance consistency, backup and PITR, retention, restore/rollback drills, RPO/RTO, region/residency and health/alerting gaps, implement only isolated non-production tests or documentation on this branch, and explicitly mark every owner/provider/legal decision as BLOCKED rather than inventing it. |
| AI PLATFORM | `ai-platform/SAAS-AI-PLATFORM-20261231` | Define and prototype a tenant-safe AI platform contract covering provider/model gateway, timeout/retry/cancellation and idempotency, scoped agent-tool permissions and human approval, Knowledge/RAG isolation, auditability and per-tenant usage metering, compare LiteLLM/Portkey/Langfuse with reproducible criteria, and add isolated tests/docs without enabling paid providers, exposing secrets or modifying CORE/DESIGN. |
| COMMERCIAL | `commercial/SAAS-COMMERCIAL-20261231` | Deliver the SaaS commercial specification covering tariff/entitlement matrix, quota semantics, AI credits and append-only usage ledger reconciliation, subscription/grace/cancellation lifecycle, platform subscription billing distinct from customer-to-customer YooKassa billing, and visual-builder/extension entitlements, while leaving all numeric limits explicitly TBD where no owner decision exists and keeping live payments, receipts, refunds and marketplace activation disabled. |

## Shared execution rules

1. Branches are workspaces, not permission to merge: no PR, merge, cherry-pick into CORE/DESIGN/main, force-push, deployment or production migration without a separate explicit decision.
2. Keep changes scoped to the assigned stream; coordinate shared contracts through this document or a linked Coordination decision record rather than editing another stream's files.
3. Every implementation claim must name the exact commit SHA, tests/workflow run IDs, logs/artifacts and environment; distinguish PASS, FAIL, BLOCKED and INCONCLUSIVE.
4. Do not claim a finding closed from a green generic CI run alone; map each acceptance criterion to a dedicated test or independently inspectable artifact.
5. No customer data, real payments, production secrets, production deployment, external provider activation or destructive shared/staging/production data operations.
6. Customer-data admission remains NO-GO pending a separate owner decision; AUDIT-008 and AUDIT-009 remain open until independently verified.
7. For unresolved owner/legal/provider choices (including hosting jurisdiction, 152-FZ/54-FZ applicability, retention, RPO/RTO, tariffs and payment policy), document the decision required and do not infer approval.
8. Keep this Coordination register current with branch HEAD, owner/agent identifier if known, current status, blockers, latest evidence and next concrete action.

## Initial status

- Branches created from the Coordination baseline; verify their current HEAD before first commit.
- No AI agents are automatically assigned or launched by branch creation; the user must start one agent per branch and provide its task sentence above.
- Integration is gated on review of evidence and dependency resolution; branch creation does not authorize merging.

## Mandatory reporting protocol — effective 2026-12-31

**Coordination is the single source of truth for cross-stream status.** Every agent must update this document or a linked report in the `Coordination` branch at task start, after each material milestone, whenever blocked, and before claiming completion. A branch-local commit alone is not a status report.

For every update, include:
- workstream and assigned branch;
- exact branch HEAD SHA and timestamp (UTC);
- status: `NOT STARTED`, `IN PROGRESS`, `BLOCKED`, `IMPLEMENTED`, `TESTED`, `VERIFIED`, or `ACCEPTED BY OWNER`;
- completed work with paths and commit SHAs;
- tests and exact workflow run IDs, job conclusions, logs/artifact links;
- unresolved findings, blocker category (`TECHNICAL`, `ACCESS`, `FIXTURE`, `DEPENDENCY`, or `OWNER DECISION`), and the smallest next action;
- dependencies on other workstreams and any decision that must be escalated to the coordinator.

**Do not contact the owner for routine progress, clarification already answered in repository documentation, or status updates.** First inspect this Coordination register, source documents and branch history; make safe progress independently; record questions and options in Coordination for coordinator review. Owner approval is still mandatory for decisions explicitly reserved to the owner (production access, customer data, payment activation, residency/legal commitments, RPO/RTO, retention, budget, destructive operations). Batch such requests into one decision record; do not silently assume approval. The coordinator will review Coordination updates and consolidate status for the owner. There is no guaranteed direct agent-to-agent messaging channel; use linked Coordination records for cross-stream handoffs.

### Immediate instruction to all four SaaS workstreams

The initial audit found all four branches still identical to the dispatch baseline `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab`. Each stream must:
1. Confirm it is working in its assigned branch, not `Coordination`, `main`, CORE or DESIGN.
2. Publish a first workstream-specific commit containing a substantive artifact (assessment, test, prototype, decision record or implementation) — not merely a status-only commit.
3. Add a Coordination status report with the exact branch SHA and evidence.
4. If blocked, record the exact blocker and proceed with independent safe work rather than waiting silently.
5. Keep all existing no-production/no-customer-data/no-live-payment/no-merge restrictions.

A workflow run triggered by the shared baseline is not evidence that a specific workstream task was executed. Only runs attached to that workstream's own commit and exercising its acceptance criteria count.


## Live dispatch status — 2027-01-02 14:15 UTC+07

The initial dispatch table above is historical. The live branch inventory and evidence now live in [REPOSITORY-BRANCH-STATUS-20270102.md](reports/REPOSITORY-BRANCH-STATUS-20270102.md).

Material changes since dispatch:
- SECURITY has an active implementation branch `security/ASYNC-TENANT-ISOLATION-20270101` at `d00b6f8`; staging/preflight/drift and W-3.1 PG17 passed, while CI/W-4/UI acceptance remains queued/in progress. PR #180 is open/unmerged. Old `security/SAAS-SECURITY-20261231` remains at the shared baseline and is stale.
- OPS, AI PLATFORM and COMMERCIAL remain at shared baseline `bcc0b1d` without unique commits or task-specific Actions runs. Issues #177–#179 remain open; their work is NOT STARTED / NOT EVIDENCED.
- CORE now has two active branches: existing Tenant isolation branch `4ab931f` (W-4 PG16/PG17 PASS on ancestor `1afedb3`, exact HEAD recheck needed) and P0-E durable storage branch `04688b4` (PG17 PITR/restore PASS, remaining checks queued; older authoritative-storage run shows PG17 Typecheck failure).
- DESIGN branch `335905d` has exact-HEAD full UI audit failure on system browser regressions for PG16 and PG17; issue #175 remains open.
- main `d731f1c` CI #53249467893 passed.

Agents must report progress against the live branch SHA and task-specific CI, not shared baseline runs. Owner-only restrictions and no-production guardrails remain unchanged.
