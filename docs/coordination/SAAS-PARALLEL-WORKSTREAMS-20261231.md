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
