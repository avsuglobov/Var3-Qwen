# CORE W-3 → TC identity bridge and TXCORE PG16/PG17 acceptance — 2027-01-01

## Result

**PASS — exact current CORE branch head `fd4e50c3c4cfff4848c1862f978bd811125dfdde` passed W-4 TC/TX PostgreSQL acceptance on both PostgreSQL 16 and PostgreSQL 17.**

- Workflow: [W-4 TC/TX PostgreSQL acceptance #53157631242](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53157631242)
- PostgreSQL 16 job: [164610800372](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53157631242/job/164610800372) — **SUCCESS**
- PostgreSQL 17 job: [164610800658](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53157631242/job/164610800658) — **SUCCESS**
- Both jobs ran the full workflow: typecheck, canonical package validation, CLI syntax, operator/TAC unit tests, Tenant lifecycle PostgreSQL integration, SaaS schema/AI/commercial acceptance, TC-0101…TC-0108, TC-W4-001…TC-W4-004, and TXCORE/TAC/RLS/W-3 identity bridge integration as `app_login`.

## Contract mismatch and fixes

1. **W-3 request context generation:** `TenantRequestContext.scopeGenerationEpoch` is required. Updated API/auth/TXCORE test fixtures and lifecycle integration expectations to carry the durable W-3 Workspace generation; no optional fallback was introduced.
2. **TC-W4-004 SQL syntax:** repaired the W-3 Workspace identifier CHECK expression (closed regex literal and comma delimiter) that prevented the additive identity bridge migration from parsing.
3. **Inbound Lead SQL parameter typing:** cast external identifiers used only inside `jsonb_build_object` to `text`, avoiding PostgreSQL 42P18 parameter type inference failure for IMAP and Telegram Lead creation.
4. **TAC test key lifecycle:** initialize the dedicated worker/webhook TAC keyring before constructing trusted grants/assertions; tests continue to use ephemeral generated secrets in the disposable test environment only.
5. **PostgreSQL bigint result contract:** updated test expectations for `cursor_order` and worker principal `generation` to decimal strings, matching node-postgres bigint decoding.

## What acceptance proves

- The additive W-3 → TC identity bridge migrations apply successfully on PG16 and PG17.
- Worker/webhook principal, scoped TAC, RLS and revocation tests execute under the non-owner `app_login` role.
- Tenant lifecycle and worker mapping boundaries pass.
- The IMAP and Telegram TC command integration test passes: Inbox, Lead, Message, Audit, Outbox and monotonic cursor assertions; replay/conflict behaviour; webhook-vs-worker cursor policy; and TC-backed inbound read assertions.
- The complete W-4 workflow completed successfully on both PostgreSQL versions at the exact SHA above.

## Scope limits — not production activation

This is **test acceptance**, not production provisioning or rollout. No real W-3 customer Tenant/Workspace crosswalk or worker principal was provisioned, no production TAC key material was created, no runtime feature flag was enabled, no shared/staging/production migration was run, and no IMAP/Telegram poller or webhook was switched to TC commands. The tests use synthetic Tenant/Workspace fixtures and ephemeral test keys.

Therefore:
- PG16/PG17 acceptance gate: **PASS**.
- Real Workspace principal provisioning: **NOT PERFORMED** (requires owner-approved source mappings/evidence and deployment-managed key material).
- Production IMAP/Telegram cutover: **NOT PERFORMED**.
- Customer-data admission / production readiness: remains **NO-GO** pending separate operational approvals, provisioning, read-path cutover and deployment validation.

## Changed paths in CORE

- `web/lib/server/tenant-context.ts`
- `web/lib/server/tx/context.ts`
- `web/lib/server/tx/commands/inbound.ts`
- `infra/txcore/w4/TC-W4-004-w3-tc-workspace-identity-bridge.sql`
- `infra/txcore/w4/TC-W4-003-worker-principals.sql`
- `infra/txcore/w4/provision_w3_tc_workspace_principals.py`
- `web/tests/tenant-context.test.ts`
- `web/tests/tenant-lifecycle-postgres.integration.test.ts`
- `web/tests/api-v1.test.ts`
- `web/tests/auth.test.ts`
- `web/tests/txcore-postgres.integration.test.ts`
- `.github/workflows/w4-txcore-postgres.yml`
- `docs/waves/w-4-saas-product-foundation/W3_TC_WORKER_PROVISIONING_RUNBOOK.md`

## Next gate

With the requested PG16/PG17 acceptance gate green, the next safe stage is an explicitly reviewed deployment/provisioning and consumer-cutover plan: obtain evidence-backed real W-3→TC Workspace mappings, provision least-privilege principals through the documented DBA path, inject TAC keyring material through the deployment secret manager, then route IMAP/Telegram pollers and webhook ingress to TC commands and move UI/API reads to the TC read adapter without dual-write. Do not enable production until that separate stage has its own acceptance and rollback evidence.


## Follow-up — Workspace execution facade acceptance (2027-01-02)

CORE advanced to `85f5eb7d568b5ad7e3be563f265a34a2acc9fe9f`. This commit adds `web/lib/server/tx/workspace-execution.ts`: fail-closed server-side entrypoints for per-Workspace IMAP worker, Telegram polling worker, Telegram webhook principal, and authenticated request TC reads. The facade requires concrete W-3 Tenant/Workspace scope and generation epoch, resolves a trusted worker grant, and does not accept TC IDs or service principal IDs from request input.

Exact-SHA W-4 TC/TX acceptance: [workflow #53230451603](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53230451603) — PostgreSQL 16 [job 164842063853](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53230451603/job/164842063853) SUCCESS; PostgreSQL 17 [job 164842063472](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53230451603/job/164842063472) SUCCESS.

**Important boundary:** this commit is an accepted facade, not a cutover. The IMAP poller, Telegram long-polling handler and webhook still use legacy Store paths. The current TC read adapter returns normalized database rows and is not yet a full DTO adapter matching the existing Zod/UI schemas. Therefore read compatibility, poller/webhook integration, Outbox-driven post-commit side effects and real Workspace provisioning remain open. No legacy fallback is permitted after a future cutover; no dual-write or production flag activation is authorized by this acceptance. Customer-data admission remains **NO-GO**.


## Consumer/read compatibility gap analysis (2027-01-02)

A deeper source/schema review was performed before changing live consumers. It found concrete incompatibilities that make a blind cutover unsafe:

1. `mailPollTick()` obtains the global mail configuration and writes through `getServerStore().api`; its account/folder configuration has no verified per-Workspace W-3 binding in this poller. It also derives legacy `stageId`/`funnelId` from snapshot reference data. The TC command currently creates a Lead with `stage='new'`, nullable `funnel_id` and nullable `agent_id`; it cannot truthfully populate the required legacy Lead DTO fields from that source.
2. The current legacy Lead Zod schema requires `stageId`, `funnelId`, and `agentId`, whereas TC stores a text stage plus nullable funnel/agent. Inventing a default funnel/agent or coercing stage names into IDs would corrupt CRM semantics.
3. Legacy Conversation requires a nested `context` object and `messages[]` shape. TC stores normalized conversation/message rows and does not currently carry all legacy context fields. A faithful adapter needs an explicit compatibility contract or a TC-native UI/API model, not fabricated placeholders.
4. Legacy Telegram message DTO requires `chatType`; TC `channel_messages` currently has no chat-type column. It also stores status values such as `new`, while the legacy schema expects Russian display statuses. The mapping needs an explicit enum conversion and source field for chat type.
5. The same issue exists for email status: TC defaults to `new`, while legacy UI expects `Новое | В работе | Обработано`. A deterministic translation is required and should be covered by contract tests.

**Decision for safety:** no IMAP/Telegram consumer was switched in this block. There is no dual-write and no fallback. The next implementation block must establish a per-Workspace provider-account registry/control-plane binding, add missing normalized source fields (including Telegram chat type), define explicit status/Lead-stage/funnel/agent mapping semantics, and add schema-backed compatibility tests. Only after these contracts exist should the pollers/webhook and UI/API routes be changed together. The existing PG16/PG17 result validates TX command/facade acceptance, not this cutover. Production and customer-data admission remain **NO-GO**.


## Follow-up — inbound metadata and strict compatibility contract (2027-01-02)

CORE advanced beyond the previous facade commit with:
- `web/lib/server/tx/commands/inbound.ts`: accepts the Telegram provider-owned `chatType` enum (`private | group | supergroup | channel`), validates supplied values, and persists the value in the normalized `app.messages.data` metadata. It remains optional for legacy callers; missing historical metadata is not inferred.
- `web/lib/server/tx/read-inbound.ts`: exposes `chat_type` by joining the normalized message metadata to the channel-message identity, without changing immutable TC-0104 schema.
- The same read module now exports explicit legacy status mapping (`new`, `in_progress`, `processed`) and Telegram chat-type mapping. Unknown statuses/types throw; historical missing chat type remains `null`.
- `web/tests/tx-inbound-compat.test.ts` adds focused tests for the accepted mappings, unknown-value rejection and absent historical metadata.
- `.github/workflows/w4-txcore-postgres.yml` runs the focused compatibility test in the W-4 acceptance workflow.

Exact HEAD: `11722f3a15c817a45a1d6e93860e8d324997efc1`. W-4 PG16/PG17 workflow [#53231090130](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53231090130) was queued and both matrix jobs entered `in_progress` at the time of this update. No result is claimed yet.

This is an additive application-layer compatibility step, not a schema migration or consumer cutover. TC-0101..0108 and their immutable reference slices remain untouched; no TC-0109 was introduced. Legacy pollers/webhook remain on their existing path pending Workspace provider binding, full Lead/Conversation DTO mapping and end-to-end acceptance. Customer-data admission remains **NO-GO**.


## Integration registry design constraint review (2027-01-02)

The previous gap statement is refined after tracing `secrets.ts`: IMAP and Telegram credential blocks are already stored per named W-3 Workspace in encrypted `.data/secrets-ws/<workspaceId>.json` files (the default Workspace is not inherited). So the legacy pollers do have Workspace-scoped configuration; the missing link is a verified binding from each provider account/bot to its approved TC integration and secret reference, not the absence of Workspace scoping in the local secrets layer.

TC-0106 already defines `app.tenant_integrations`, `app.secret_references`, and `app.integration_cursors`, so adding a duplicate registry table would be wrong. However the immutable TC-0106 contract has a material cardinality constraint: `tenant_integrations` is unique on `(tenant_id, integration_id)`, with a nullable `workspace_id`. It therefore models at most one integration instance per catalog provider per Tenant, not independent per-account/per-bot integration rows within one Tenant. Multiple IMAP accounts/bots currently live inside each Workspace secrets block. Any cutover must define whether these are represented as a single tenant integration with account-keyed non-secret config/secret references, or whether the physical schema contract is formally versioned through the approved architecture process. Do not bypass the reference-slice freeze or silently change the unique key.

Also, `secret_references.external_ref` is an opaque pointer into the external secrets subsystem, not credential material; it must never be treated as an IMAP password or Telegram bot token. `integration_cursors` is keyed by integration and cursor kind, so account-specific cursor kinds need deterministic namespacing.

The next safe implementation gate is therefore a documented provider-account-to-TC-integration binding contract and a read/authorization path under a dedicated worker/webhook TAC context, plus tests for disabled/revoked integrations, wrong Workspace, missing secret reference, duplicate account mapping, and account-specific cursor namespaces. No credentials, account IDs from public request authority, or customer data may be copied into TC config. No consumer cutover yet.


## CI result — strict compatibility helpers (2027-01-02)

Exact HEAD `11722f3a15c817a45a1d6e93860e8d324997efc1`: W-4 workflow [#53231090130](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53231090130) completed **SUCCESS** on PG16 and PG17. The new strict TC inbound compatibility mapping test step passed on both versions, alongside the full existing W-4 matrix.

A further exact-HEAD integration test change is now on CORE commit `0d9b77b782296a5dfc01ee1b02ff7d8c74944ce6`: the PostgreSQL integration fixture now sends actual Telegram `chatType` values for worker and webhook deliveries and asserts that the TC read adapter returns `private` and `group` respectively. Its W-4 workflow [#53231429051](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53231429051) is **IN PROGRESS** at this update; no result is claimed yet.


## Follow-up CI failure and correction (2027-01-02)

W-4 run [#53231429051](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53231429051) failed on both PG16 and PG17 at TypeScript typecheck, before the integration tests. The failure was confined to the new test fixture: TypeScript widened the literal `chatType` values to `string`, which is not assignable to the strict Telegram enum. The production implementation and SQL were not implicated by this diagnostic.

Corrected the fixture with literal narrowing (`as const`) in CORE commit `5f5802609e2b737ab9e078fa9864924bbefbde8e`. A fresh exact-HEAD W-4 run is expected from this push; it must pass typecheck and the PostgreSQL integration assertions before the chat-type read path is marked accepted. The previous failure remains recorded as a failed run, not hidden or relabelled.


## RLS constraint for integration-secret resolution (2027-01-02)

Review of the actual TC-0108 dynamic policy confirms a further blocker: `tenant_integrations` receives the generic workspace RLS policy because it has both `tenant_id` and nullable `workspace_id`. A Workspace-scoped worker can see only rows whose `workspace_id` equals its signed TAC workspace; a tenant-level row with `workspace_id IS NULL` is visible only in tenant scope to a tenant manager. `secret_references` has `tenant_id` but no `workspace_id`, so it is handled by the tenant-scoped policy and is not directly readable under an ordinary Workspace worker TAC. This is correct least-privilege behaviour, not a bug to work around with a broad grant.

Consequently, a future poller cannot resolve a vault secret by simply joining `tenant_integrations` to `secret_references` inside the existing worker transaction. The architecture needs a narrow audited control-plane resolver (for example a SECURITY DEFINER function that verifies the active Workspace↔Tenant integration binding and returns only a short-lived secret handle/opaque reference), or an approved schema evolution introducing a Workspace-scoped secret binding. It must not return plaintext credentials to SQL or broaden `aiws_app` RLS. Add negative tests for wrong workspace, disabled/revoked integration, absent/rotated reference, and unauthorized actor before any consumer cutover.


## Exact-HEAD acceptance — Telegram chat-type write/read integration (2027-01-02)

CORE commit `5f5802609e2b737ab9e078fa9864924bbefbde8e` passed W-4 workflow [#53231589451](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53231589451): PostgreSQL 16 job SUCCESS and PostgreSQL 17 job SUCCESS. The exact-HEAD run includes:
- TypeScript typecheck (including the corrected literal enum fixtures).
- Strict inbound status/chat-type compatibility unit tests on both PG versions.
- Full W-4 schema, Tenant lifecycle, TAC/TX-1/TX-2, RLS and W-3 identity bridge acceptance.
- The extended TC PostgreSQL integration test that writes Telegram `chatType=private` through the worker path and `chatType=group` through the webhook path, then asserts the scoped TC read adapter returns those exact values from normalized message metadata.

This proves chat-type metadata persistence and retrieval in the isolated PG16/PG17 acceptance harness. It does not complete the legacy DTO/UI/API cutover, resolve provider account secrets through TC, provision real Workspace principals, or authorize production activation. Customer-data admission remains **NO-GO**.


## Resolver and legacy DTO contracts (2027-01-02)

CORE branch `core/CORE-TENANT-ISOLATION-REGRESSION-20261230` adds:
- `docs/txcore/TC-INTEGRATION-SECRET-RESOLVER-AND-MULTI-ACCOUNT-CONTRACT.md`: least-privilege resolver boundary, multiple account/bot binding model, rotation/revocation semantics, and explicit consumer acceptance sequence. TC-0106/0108 reference slices are unchanged.
- `web/lib/server/tx/integration-secret-resolver.ts`: fail-closed policy core requiring exact Tenant/Workspace/provider/account match, enabled parent and child, active catalog/version, current secret reference/key version, current binding generation, unexpired audience-bound handle, and successful audit before returning an opaque handle. Vault failures are audited as denials; audit failure denies resolution.
- `web/tests/tx-integration-secret-resolver.test.ts`: negative policy tests for cross-Tenant/Workspace, disabled/revoked parent and child, inactive catalog/version, missing ref, key rotation, stale generation, expired/wrong-audience handle, wrong principal, and vault/audit failures.
- `web/lib/server/tx/legacy-inbound-projection.ts` and `web/tests/tx-legacy-inbound-projection.test.ts`: versioned projections must pass canonical `leadSchema` / `conversationSchema`; missing required identifiers, messages or context are rejected rather than fabricated.
- W-4 now runs both new focused suites on the PG16/PG17 matrix.

Exact current CORE commit at this report update: `196932be5502e02574870016c3240dbe72343b9e`. W-4 run [#53233211621](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233211621) is queued for PG16 and PG17; no pass is claimed yet. Earlier attempts #53233137578 and #53233180007 were cancelled by subsequent pushes and are not acceptance evidence.

Important boundary: this is the resolver's policy core and interface contract, not yet a production DB SECURITY DEFINER/control-plane implementation or vault adapter. The schema-evolution child binding tables are specified but not migrated. The legacy projection parser is implemented, but TC writers/readers do not yet produce complete versioned projections. Therefore poller/webhook and UI/API cutover remain **blocked**; no consumer switched, no dual-write, no production provisioning or runtime enablement. Customer-data admission remains **NO-GO**.


### Typecheck findings and correction — resolver policy core (2027-01-02)

W-4 run [#53233211621](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233211621) failed at the typecheck step on PG17 before any focused or PostgreSQL acceptance tests ran; PG16 was cancelled by the subsequent push. Diagnostics found three stale arguments to the generic deny helper and a widened union in negative-test fixtures. Corrected the deny calls and explicitly narrowed fixture descriptors in CORE. New exact-HEAD commit `5c2b217cfe5591d357f1ba7209462cccd0d91f04` triggered W-4 [#53233452286](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233452286), PG16 and PG17 queued/in progress at this update. No pass is claimed until both jobs complete. The failed run remains recorded as failed, not hidden.


### Exact-HEAD W-4 acceptance — resolver and DTO contract suites (2027-01-02)

CORE commit `5c2b217cfe5591d357f1ba7209462cccd0d91f04` passed W-4 run [#53233452286](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53233452286): PG16 SUCCESS and PG17 SUCCESS. Both jobs passed TypeScript typecheck, strict inbound compatibility tests, and the new TC integration-secret resolver / Lead-Conversation projection contract test suites. The full existing Tenant lifecycle, SaaS foundation, AI/commercial runtime, TC-0101..0108, TC-W4-001..004, TAC/TX-1/TX-2, RLS and W-3 identity bridge acceptance also passed on both versions.

Scope qualification: resolver tests are application policy/unit tests; no new DB control-plane SECURITY DEFINER function, child-binding migration, vault integration, or DB-backed secret-resolution RLS negative test was added. DTO tests validate strict versioned projections; no TC writer/read adapter yet materializes those complete projections. Thus this is a green contract/policy gate, not provider cutover acceptance. No poller/webhook/UI/API consumer was switched, no dual-write, no production provisioning/runtime enablement. Customer-data admission remains **NO-GO**.


## W5 schema, RLS and complete inbound projections — exact-HEAD acceptance (2027-01-02)

CORE HEAD `781d96ef8cdc6b543b64d7438bed7a5a54a79123` passed W-4 [#53239047291](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53239047291): **PG16 SUCCESS + PG17 SUCCESS**.

Implemented in the CORE branch:
- W5-001 Workspace account/bot bindings, per-binding secret references and cursors, TAC-bound DB resolver, atomic rotation and revocation. TC-0101..0108 remain unchanged.
- W5-002 approved W-3 source-agent to TC-agent mapping, TC `leads.stage_id`, strict Lead/Conversation identity contract, and narrow helper-owned append for inbound Lead events without broadening app RLS.
- Server DB repository and W-3-derived secret resolution facade returning opaque handles only.
- TX2 inbound projection materialization for IMAP worker, Telegram poller and Telegram webhook paths. Integration tests assert full canonical Lead/Conversation DTOs, ordered multiple messages, stage/funnel/source-agent IDs, TC agent UUID mappings and authoritative next-step instructions.
- Strict W-3-authenticated TC projection reader rejects missing/incomplete projection metadata.

PG16 and PG17 acceptance includes account and secret-reference RLS, cross-Workspace and stale-epoch denial, rotation/key-version and generation fencing, per-account and parent revocation, sibling provider isolation, worker/webhook cursor rules, agent mapping approval/revocation, and inbound projection read/write tests.

**Cutover is still blocked, intentionally:** the vault adapter is an injected interface, not yet a deployed concrete provider; no real secret references or approved customer account/agent mappings were provisioned; existing TC rows without complete projections still need authoritative backfill. Therefore IMAP poller, Telegram poller/webhook, and UI/API consumers have **not** been switched. No dual-write, legacy fallback, production provisioning or runtime activation. Customer-data admission remains **NO-GO**.


### DB-backed W-3 → W5 resolver facade exact-HEAD acceptance (2027-01-02)

CORE commit `5b05f2d80f70ac6a442e538c8a7fca282e264564` passed W-4 [#53240192266](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53240192266): **PG16 SUCCESS + PG17 SUCCESS**. The integration test now exercises `resolveWorkspaceIntegrationSecret` through the real W-3 mapping, trusted worker grant, W5 TAC-bound integration-account resolver, rotation generation/key-version checks and audit path. A synthetic vault returns only an opaque handle; the test verifies the rotated reference and generation are used. No real secret is read or provisioned.

The same run validates the corrected runtime-pool health check: runtime app login is required *not* to have worker-principal create/revoke privileges; admin-only functions are inspected through catalog privilege checks without requiring them to be executable by the app role.

Remaining hard gates are unchanged: concrete vault handle consumption/use-time revocation fencing, real approved Workspace/account/agent bindings, and authoritative backfill for existing TC rows without complete projections. No poller/webhook/UI/API cutover, dual-write, production provisioning or runtime activation. Customer-data admission remains **NO-GO**.


### Concrete encrypted Workspace vault provider — exact-HEAD acceptance (2027-01-02)

CORE HEAD `d2585b3fed87faeba90fefab679c2fdc9f760587` passed W-4 [#53241706961](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53241706961): **PG16 SUCCESS + PG17 SUCCESS**.

Added `WorkspaceFileIntegrationVaultHandleProvider` over the existing AES-256-GCM encrypted per-Workspace secret files. The encrypted file stores only non-secret secret-reference/account-key/provider/key-version metadata. The provider issues process-local 30-second opaque handles, verifies exact source Workspace + provider + account key + reference + key version, consumes handles once, and re-runs the DB-backed binding generation/revocation assertion immediately before credential use inside a callback. No credential plaintext is stored in TC, returned in the handle, or written to audit logs.

Focused PG16/PG17 suites cover IMAP and Telegram handles, cross-provider and cross-Workspace denial, wrong account key/version, rotated references, stale generations, wrong audience, use-time revocation, one-shot consumption, and handle cleanup. The same run passed the W-3 → W5 DB resolver facade integration using a synthetic vault handle and the full W5/TX/RLS acceptance.

Remaining gates: provision the non-secret reference metadata for each approved real Workspace account/bot and corresponding TC secret references; authoritative backfill for existing TC Lead/Conversation rows without complete projections; then wire consumers to the facade in the mandated order. No poller, webhook or UI/API cutover has occurred. No dual-write, production provisioning or runtime activation. Customer-data admission remains **NO-GO**.


## Follow-up — TC poller adapters, blob RLS and provider identity (2027-01-02)

CORE advanced to exact HEAD `16653debd172c6ed9e6f5df612fc49eb3d8b519f`. The W-4 acceptance workflow [#53253547681](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53253547681) completed **SUCCESS** on PostgreSQL 16 and PostgreSQL 17; both jobs passed **36/36 steps**.

Implemented on the CORE branch:
- Worker scheduler context now carries the verified W-3 generation epoch and clears it on Workspace scope change. The trusted vault callback exposes the verified worker grant/scope only for the lifetime of the credential callback.
- IMAP SELECT captures `UIDVALIDITY`; a changed epoch does not replay old UIDs. The TC-native mail poller reads/writes account-specific TC cursors, uses a one-shot vault credential, persists inbound mail through TX-2 and is available only behind `AIWS_TXCORE_RUNTIME_ENABLED` plus the separate `AIWS_TXCORE_MAIL_POLLER_ENABLED` gate.
- Inbound mail/Telegram attachment bytes are excluded from the idempotency JSON payload, SHA-256 addressed, persisted to `app.blobs`, and linked through `app.message_attachments` in the same TX-2 as the inbound domain write.
- Additive W5 migrations `TC-W5-003` and `TC-W5-004` add exact Workspace worker SELECT/INSERT policies for blobs/attachments and allow Telegram chat ID as a first-class contact identity. TC-0104/0107/0108 reference slices were not modified.
- Telegram inbound command now matches contacts by chat ID, username or phone. A TC-native Telegram poller adapter and unit tests exist; it is deliberately not wired into the scheduled poller yet.

The W-4 workflow now includes mail, Telegram, TC mail-poller, TC Telegram-poller and Workspace context regressions. The run log confirms the new TC poller tests passed on the same matrix.

### Remaining cutover boundary

This is **adapter implementation and isolated acceptance**, not consumer cutover. `AIWS_TXCORE_RUNTIME_ENABLED` and the mail-specific flag remain disabled. The Telegram TC adapter intentionally fails closed when a batch contains CSAT callbacks until a TC CSAT projection exists; a transactional Outbox delivery worker is also still required before moving AI auto-replies/notifications off direct legacy side effects. TC read compatibility/UI/API and real Workspace provisioning remain open. No production/shared database migration, customer data, real TAC key provisioning, webhook switch or deployment was performed. Customer-data admission remains **NO-GO**.
