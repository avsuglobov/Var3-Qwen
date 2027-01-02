# TC integration binding, secret resolver, and inbound DTO contract

Status: implementation contract / consumer cutover gate. This document does not authorize production provisioning, runtime enablement, or mutation of frozen TC-0106 / TC-0108 reference slices.

## 1. RLS-preserving secret resolution

### Trust boundary
- Entry is server-only and accepts a verified W-3.1 identity tuple: source Tenant, source Workspace, generation epoch, authenticated actor/principal, and provider account key. The tuple is derived server-side; HTTP payloads never supply TC UUIDs, principal IDs, integration IDs, or secret-reference IDs.
- The W-3 to TC mapping must be revalidated as approved and at the same generation before resolving a binding.
- A Workspace worker does not SELECT `app.secret_references`. TC-0108 intentionally keeps that table tenant-scoped. Do not broaden `aiws_app` RLS or add a worker grant to the table.
- The only database bridge permitted is a narrowly scoped, audited control-plane function (or equivalently isolated control-plane service) which validates the signed Workspace TAC, active W-3 mapping, exact Workspace binding, enabled catalog/version, enabled tenant integration, and current secret-reference generation. It returns a non-secret binding descriptor only.
- The trusted vault adapter resolves the opaque external reference by reference ID and returns a short-lived, audience-bound secret handle. It must not return credential plaintext to SQL, the browser, TC tables, logs, or the worker's general domain context. The worker exchanges the handle directly with the vault at point of use.
- No cache may outlive the handle TTL or survive revocation/rotation. Every use revalidates the binding generation or uses a revocation-aware lease.

### Required denial conditions
Missing/ambiguous binding, Tenant or Workspace mismatch, stale W-3 epoch, disabled/revoked integration, inactive catalog/version, missing/retired secret reference, key-version mismatch, expired handle, wrong audience, and vault failure all fail closed. Do not fall back to `.data/secrets-ws` during TC operation.

### Audit
Audit successful resolution and every denial with actor/principal, tenant/workspace, provider, stable account-key hash, integration/binding IDs, secret-reference ID, key version, decision, and correlation ID. Never log account credentials, external secret locator, or handle value. Audit failure denies resolution.

## 2. Multiple provider instances per Tenant

TC-0106's `UNIQUE (tenant_id, integration_id)` remains the single parent integration per provider/catalog item. It is not a per-account registry. Do not insert duplicate parent rows or create a parallel ungoverned registry.

Use a child binding model in a separately approved schema evolution:
- `tenant_integration_accounts`: one row per provider account/bot; parent `tenant_integration_id`, tenant, exact Workspace, provider account key, status, non-secret config, binding generation, timestamps; unique (tenant, provider, account key), with a composite FK proving parent Tenant and Workspace.
- `integration_account_secret_refs`: account binding to a `secret_references.id` and key version. The vault locator remains in the existing secret subsystem; no plaintext.
- `integration_account_cursors`: cursor state namespaced by binding ID and cursor kind. IMAP additionally keys folder and UIDVALIDITY; Telegram polling keys bot/update stream. Webhook delivery never advances the polling cursor.
- Each inbound event carries an account/bot binding ID derived from the resolver, not trusted from a caller. The event's provider account identity must match the resolved binding before TX2 commits.

RLS on child rows is Workspace-scoped and must require the current Workspace TAC. The secret reference table remains tenant-scoped; workers see neither its rows nor its locator. The narrow resolver checks parent + child + secret reference in control plane and returns only a short-lived handle. Migration must include wrong-Workspace and tenant-wide-row denial tests before any consumer is switched.

The existing normalized domain tables already carry account identity (`email_messages.account_id`, `channel_messages.account_id`) and worker cursors use provider/account keys. Preserve this identity end-to-end; never merge different mailboxes/bots merely because they share a provider.

## 3. Rotation and revocation semantics
- Rotation creates a new immutable secret reference/key version, atomically changes the account binding's active reference and increments binding generation.
- Existing handles expire quickly; each subsequent resolve observes the new generation. A handle from an old generation is rejected by the vault.
- Disable/revoke marks binding/parent unavailable before consumer polling resumes; in-flight work may finish only under the explicitly documented transaction fence. No new handle may be issued after the revocation commit.
- Removing one bot/account does not revoke siblings. Revoking the parent integration disables all child bindings.
- Cursor reset is explicit and scoped to one binding; no cursor is copied across accounts during rotation unless the provider contract explicitly guarantees continuity.

## 4. Lead / Conversation compatibility contract
A TC row is not a legacy DTO. No synthetic stage, funnel, agent, message history, context, status, or timestamps may be fabricated.

A legacy Lead projection is admissible only when its required `id/name/channel/stageId/funnelId/agentId/events` are all sourced from authoritative TC fields or explicitly versioned projection metadata and the complete object passes the canonical `leadSchema`. In particular, TC `stage` text is not a `stageId`; nullable `funnel_id` / `agent_id` are not silently defaulted.

A legacy Conversation projection is admissible only when agent, mode, status, contact display name, complete ordered messages, and the complete context object are sourced. Normalized `app.messages` rows must be joined by conversation and ordered deterministically; absence of required context is an explicit incompatibility, not an empty invented context. The complete projection must pass canonical `conversationSchema`.

Before UI/API cutover, publish versioned TC-native DTOs or fully sourced adapters, with field provenance, nullability, ordering, status mapping, attachment/blob handling, and pagination. Unknown statuses and missing required data fail closed and are surfaced as compatibility errors; never silently drop rows.

## 5. Acceptance gates and sequence
1. Approve and implement child binding schema evolution plus the narrow resolver/vault contract.
2. Run positive and negative PG16/PG17 tests: cross-Workspace denial, tenant-only scope denial, disabled/revoked parent and child, stale W-3 epoch, missing reference, rotation race, stale handle, sibling-account isolation, and audit failure.
3. Close Lead and Conversation DTO schemas and field-provenance tests.
4. Only then switch poller and webhook consumers to resolved bindings and TC TX2; verify crash/replay/idempotency and cursor isolation.
5. Only after consumer parity and acceptance switch UI/API reads to TC-native DTOs. Keep legacy fallback disabled on TC errors; do not dual-write.
6. Production admission remains separately gated; this contract alone does not provision real Tenants or enable runtime flags.


## 6. Implemented W5 extensions and inbound projection materialization (2027-01-02)

The additive implementation now lives in:
- `infra/txcore/w5/TC-W5-001-integration-account-bindings.sql`: Workspace-scoped `tenant_integration_accounts`, `integration_account_secret_refs`, and `integration_account_cursors`; TAC-bound `fn_resolve_integration_account`; atomic rotate/revoke functions; no direct app read of secret-reference rows or locator.
- `infra/txcore/w5/TC-W5-002-agent-identity-and-lead-stage.sql`: `leads.stage_id`, approved `w3_tc_agent_mappings`, TAC-bound agent resolver, and helper-owned inbound Lead event append. The event helper uses narrow grants (INSERT plus SELECT only on returned `id`) and does not widen app RLS.
- `web/lib/server/tx/postgres-integration-secret-repository.ts` and `workspace-execution.ts`: DB-backed repository and authenticated W-3-to-W5 secret resolution facade.
- `web/lib/server/tx/workspace-file-vault.ts`: concrete `WorkspaceFileIntegrationVaultHandleProvider` over the existing AES-256-GCM encrypted per-Workspace secret files. The encrypted file carries non-secret `secretReferenceBindings` metadata keyed by secret-reference UUID and key version. The provider enforces exact source Workspace, provider, account key, reference and key version; returns a process-local 30-second opaque handle; consumes it once; and re-runs the DB binding-generation/revocation assertion immediately before exposing the credential only inside a provider callback.
- `web/lib/server/tx/commands/inbound.ts`: when an event carries a complete source projection seed, TX2 resolves the source agent through the approved W-3 agent map, writes normalized TC agent/stage/funnel references, and atomically persists complete versioned Lead/Conversation projections. Existing TC rows without projections fail closed and require backfill.
- `readLegacyInboundWorkspaceForRequest`: strict W-3-authenticated projection reader; any missing/incomplete projection fails the read rather than dropping rows or inventing DTO fields.

Acceptance: W-4 workflow [#53239047291](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53239047291), exact CORE HEAD `781d96ef8cdc6b543b64d7438bed7a5a54a79123`, PG16 PASS and PG17 PASS. The matrix applies W5-001/002 and tests account RLS, secret-reference isolation, cross-Workspace/stale-generation denial, rotation, account and parent revocation, provider sibling isolation, cursor restrictions, approved agent mapping, agent mapping revocation, and end-to-end IMAP/Telegram worker/webhook Lead/Conversation projection writes and reads.

### Remaining cutover prerequisites

1. The concrete encrypted-Workspace-file provider is implemented and tested, but real Workspace secret-reference metadata must be provisioned and kept in lockstep with the TC binding rotation/revocation workflow. No real secret references or customer credentials were provisioned in this work.
2. Each real Workspace needs approved parent integration/account bindings, secret references and source-agent mappings. CI uses synthetic fixtures only.
3. Existing TC leads/conversations without `legacyProjection` need an authoritative backfill. The strict reader intentionally fails closed until that is complete.
4. Only after 1–3 and a fresh exact-HEAD acceptance may IMAP poller switch, then Telegram poller/webhook, then UI/API. No dual-write or legacy fallback on TC errors.
5. Production provisioning, runtime enablement and customer-data admission remain separate approvals; this branch did none of them.
