# W-4.17 — runtime/API increment for product blocks 11–14

The additive tenant endpoint `/api/saas/product-blocks/[block]` is protected by the Tenant API guard. It obtains tenant, user, workspace and Tenant role only from the resolved AsyncLocalStorage request context; request JSON cannot choose a tenant.

## Runtime operations

- **AI** — tenant-scoped assistant and knowledge-source reads; assistant creation with immutable version snapshots, validation, publish/disable, source registration, user/assistant source-access checks and indexing of verified blobs from the current Workspace. Published SaaS assistants resolve their current version at the AI reply boundary, apply configured instruction and model/task routing, enforce supported input limits, re-check source/user/assistant access and retrieve indexed documents only from approved Tenant Workspaces after digest verification.
- **Support (Tenant scope)** — tenant-scoped ticket reads; regular members see only tickets they requested, Tenant Admin sees the tenant queue. Ticket creation and its append-only `ticket.created` event share one PostgreSQL transaction. Status transitions, assignment, priority, first-response recording and comments are transactional with append-only ticket events. SLA policy reads and elapsed-time calculations are exposed only when no business calendar is configured.
- **Support (Platform control plane)** — `POST /api/platform/support/incidents` creates global incidents only after `guardStrictPlatformOperatorApi` validates an independent active Platform Operator grant. Incident creation and the initial append-only update are atomic. `PATCH /api/platform/support/incidents/:incidentId` appends an incident update and changes status/public visibility in one transaction; caller-provided event UUIDs make retries idempotent and reject changed-payload reuse. Public incident creation/updates are also fanned out transactionally to opted-in tenant `in_app` subscriptions and exposed only to the matching recipient in the tenant support response. Email/webhook dispatch remains disabled.
- **Onboarding** — tenant-scoped onboarding/import reads; draft onboarding-run and pending import-job creation. Tenant Admin Workspace provisioning commits Workspace creation, approved mapping, initial Workspace Admin membership, onboarding activation and control-plane audit atomically. Import execution supports mapped JSON records, CSV and XLSX uploads into CRM leads after SHA-256 verification (JSON uses the canonical records payload; CSV/XLSX use the exact uploaded bytes), deterministic row IDs and durable per-row outcomes (`processing`, `created`, `replayed`, `rejected`, `failed`) bound to the import job, row number, source-row SHA-256 and reserved lead ID. Each accepted row reserves its lead identity in PostgreSQL before the legacy CRM snapshot write; successful writes are then finalized as `created`. A retry reconciles a lead only when the persisted reservation proves the exact lead ID and source-row digest. A lead found without a matching reservation is a conflict, never silently adopted. Row-level validation rejections are persisted, attempts are counted, and terminal row outcomes are immutable. Job completion now has a database-backed invariant: every expected row must have exactly one persisted outcome, with no `processing` or `failed` rows; accepted/rejected counters are derived from persisted outcomes. Tenant Admins can inspect a job's paginated row outcomes with `GET /api/saas/product-blocks/onboarding?importJobId=<uuid>&afterRow=<row>&limit=<1..200>`, including digest, reserved lead ID, error code, attempt count and timestamps. CSV/XLSX uploads are passed as canonical base64 with a filename and are bounded to 5 MB, 2,000 data rows and 30 columns.
- **Commercial** — published/effective legal document and commercial-terms reads; acceptance is bound to the exact published SHA-256 digest and effective date. Payment attempts, invoice drafts, refund decisions and cancellation requests are persisted without activating external providers.

## Explicitly deferred / fail-closed

- **AI CRM permissions:** assistant `crmPermissions` are stored as explicit references, but there is no durable tenant user-grant registry wired to them and no per-operation CRM tool adapter. The pure RBAC/ABAC evaluator is not a source of persisted grants. Do not infer permissions from role names; operation-level enforcement remains incomplete.
- **AI URL/sync ingestion:** URL and sync sources can be registered as metadata only. URL registration checks HTTPS syntax and credentials, but no remote fetch, redirect handling, DNS/IP validation or sync worker is enabled. Only file/document blobs from the current Workspace can be indexed.
- **Support:** notification dispatch/outbox workers, business-calendar-aware SLA clocks, escalation workers and independent uptime measurement remain disabled.
- **Onboarding:** provider-specific CRM adapters, safe compensating rollback, demo tenant expiry automation and training/hints delivery remain incomplete. Durable row outcomes are now persisted by the execution path. The runtime does not claim cross-store atomicity and never automatically deletes or adopts a pre-existing CRM lead without a matching durable reservation.
- **Commercial:** provider webhooks/signature verification, retry/reconciliation workers, invoice issuance/delivery, fiscalization, refund execution and subscription cancellation/export automation remain disabled pending approved provider/legal/commercial settings.

No prices, legal wording, SLA targets, retry cadence, tax treatment or AI-credit conversion rules are introduced. No production DDL/deployment, live payments or OFQ-1 operation is part of this increment. Passing CI establishes code/schema test acceptance only, not production readiness.


### XLSX server execution

Добавлено действие `execute_import_xlsx` для Tenant Admin. Запрос передаёт `fileName`, `xlsxBase64` и существующий `importJobId`. Сервер проверяет расширение и canonical base64, ограничивает исходный файл 5 MB, использует общий XLSX parser с жёсткими лимитами 2,000 строк и 30 колонок, отклоняет пустые/дублирующиеся заголовки и передаёт scalar records в существующий CRM lead import pipeline. SHA-256 рассчитывается по точным исходным XLSX bytes; он должен совпадать с `sourceDigest` зарегистрированного import job.

[ДЛЯ РОЛИ UI]: добавлен tenant-scoped GET-контракт просмотра результатов импорта: `GET /api/saas/product-blocks/onboarding?importJobId=<uuid>&afterRow=<row>&limit=<1..200>`, возвращает сводку и страницу `rows`; изменение в ветке `saas/w4-product-foundation`, после её слияния в main потребуется адаптация.


### Safe recovery of interrupted import execution

Import execution now holds a PostgreSQL session-level advisory lock keyed by Tenant + import job for the entire execution, including legacy CRM snapshot writes. A concurrent executor fails closed while that lock is held. If the process or connection terminates, PostgreSQL releases the session lock; the next executor can acquire it and safely classify a persisted `running` job as interrupted. Only after acquiring the lock does it move residual `processing` row outcomes to `failed` with `execution_interrupted`, mark the job failed, and resume through the existing digest/provenance-aware row recovery path. Existing deterministic lead IDs are adopted only when the durable row reservation proves the matching source digest and lead ID. No automatic deletion or cross-store rollback is performed.

The lock is held on a dedicated borrowed connection from the existing PostgreSQL storage pool and explicitly released in `finally`; connection loss is the crash-recovery release mechanism. PostgreSQL integration coverage verifies exclusive ownership and successful reacquisition after unlock. This is a process-liveness fence, not a transaction spanning the CRM snapshot store.

### Read-only CRM snapshot reconciliation

The Tenant Admin import inspection response now includes `snapshotReconciliation`. It compares every durable row outcome for the import job with the Lead IDs visible in the target Workspace CRM snapshot. Terminal `created`/`replayed` rows without their reserved Lead and `rejected` rows whose deterministic expected Lead ID is present are reported as mismatches. Rejected rows normally have no `lead_id` reservation, so inspection derives the same deterministic import Lead ID from the job ID and zero-based row index without creating a reservation. A `processing`/`failed` row with its exact reserved Lead present is counted as recoverable. If the deterministic expected Lead is present but no durable reservation exists (or the reserved ID is absent), inspection reports `reserved_lead_unexpectedly_present`; it never treats that CRM record as owned by the import. The report is observational only: GET does not create, delete, adopt or rewrite CRM Leads or row outcomes. It is not a cross-store transaction or an independent database audit; the runtime's write-before-terminal ordering and durable reservation remain the authority for recovery.

The response adds `snapshotReconciliation` with `checkedRows`, `consistentRows`, `recoverableRows`, `mismatchCount` and up to 200 mismatch details. This is additive to the existing paginated `rows` and `summary` fields.

### CRM snapshot durability ordering

The PostgreSQL write-behind queue for the legacy CRM snapshot is explicitly drained and checked after each accepted Lead write and before its durable import row outcome is transitioned to `created`. Failed write state is sticky for the lifetime of the driver: a background drain failure cannot be erased by a later empty `flush()` and falsely certify the snapshot as durable. A process restart reloads the durable database state before a new recovery attempt. A failed or incomplete snapshot flush therefore leaves the row recoverable as `failed`/`processing` with its exact reservation, rather than recording a terminal success before the CRM snapshot is durable. This does not create a cross-store transaction; it establishes the ordering invariant `CRM snapshot durable -> row outcome created`. The import route fails closed if the configured PostgreSQL driver cannot provide an explicit flush operation.


### Commercial GET authorization boundary (2026-12-25)

The shared product-block GET route requires a valid Tenant context, but Tenant membership alone is not sufficient to disclose financial lifecycle records. The current request-context role vocabulary exposed to this route is `tenant_admin | member`; the separate `tenant_billing` role from the target role matrix is not yet resolved by this runtime adapter and must not be inferred.

- Tenant Admin may read the full Tenant-scoped Commercial projection, including payment attempts, retry/grace/restricted state, refund requests/decisions, cancellation requests and invoices.
- A regular Tenant member may read published legal documents and effective commercial terms, plus only that actor's own legal-document acceptance records.
- A regular Tenant member must not receive payment, retry, refund, cancellation or invoice records, nor other members' legal acceptance records. Those response arrays remain present and empty for this role to preserve the existing response shape.
- Mutations retain their existing action-specific authorization rules. This read projection does not grant billing mutation authority.
- A future `tenant_billing` projection requires an explicit identity/role crosswalk and a separate field/action allowlist; it is not enabled by this change.

This is an additive authorization restriction and response-data minimization. No database schema, public response keys, UI source or provider/payment behavior changes.


### AI assistant-version GET authorization boundary (2026-12-25)

The `GET /api/saas/product-blocks/ai` response currently includes every Tenant-scoped assistant version for every Tenant member. Version rows contain internal configuration (`system_instruction`, provider/model routing, task rules, knowledge-source references, CRM permission references, limits and creator identity). Tenant scoping prevents cross-Tenant reads, but does not provide actor-level minimization within a Tenant.

Read projection:
- Tenant Admin may read all assistant versions belonging to the Tenant.
- A regular Tenant member may read versions only for assistants where `saas_assistants.owner_user_id` equals the authenticated actor. Assistant metadata and knowledge-source metadata are governed by the follow-up member projection recorded in `AI assistant and knowledge-source metadata GET boundary` below.
- The response key `assistantVersions` and row shape remain unchanged; non-owned version rows are omitted rather than returned with redacted configuration.
- Existing mutation authorization remains unchanged (owner or Tenant Admin). This read rule does not grant version mutation or publication authority.
- No `tenant_billing` inference, schema change, provider behavior or UI source change is included.

This narrows only the disclosure of internal assistant configuration. The repository tree at the audited branch contains no SaaS-specific UI client for this GET endpoint; legacy agent screens use separate endpoints. Regression coverage is implemented in `web/tests/saas-product-blocks-ai-route.test.ts`, verifying the member owner-only query predicate and the Tenant Admin full projection. The route/test implementation is included in the CI-verified branch head recorded in `W4_IMPLEMENTATION_STATUS.md`.


### Onboarding/import GET authorization boundary (2026-12-25)

The base `GET /api/saas/product-blocks/onboarding` projection contains operational onboarding configuration and import metadata, including run configuration/failure details and import mappings, validation reports, source digests and target Workspace references. Tenant membership alone is not sufficient to disclose this operational projection to every member.

- Tenant Admin may read the Tenant-scoped onboarding runs and import-job metadata.
- A regular Tenant member receives the same response keys (`runs` and `importJobs`) with empty arrays. The runtime must not execute either Tenant-wide query for this role.
- The detailed `?importJobId=` inspection path remains Tenant Admin-only, including row outcomes and snapshot reconciliation.
- Existing onboarding mutations remain Tenant Admin-only; this read projection grants no mutation authority.
- No database schema or response-key change is included. No `tenant_billing` role is inferred.

A route-level regression test must verify both the empty member projection/no-query boundary and the Tenant Admin projection before this contract is treated as implemented.


### Onboarding creation authorization boundary (2026-12-25)

The onboarding POST actions `create_run` and `create_import` create Tenant-wide operational records: onboarding configuration and pending import jobs containing target Workspace, field mappings and source digest. They are administrative setup actions, not ordinary Tenant-member actions.

- Only Tenant Admin may call `create_run` or `create_import`.
- Tenant Admin-only checks already apply to Workspace provisioning, CSV/XLSX/JSON import execution and onboarding state transitions; these remain unchanged.
- The action checks must occur before validation that can trigger database work and before any INSERT. Tenant members receive a forbidden response and no onboarding/import row is written.
- No request/response shape or database schema changes. No `tenant_billing` inference.

A route-level regression test must verify both actions reject a regular member without database writes and remain available to Tenant Admin.


### Support SLA policy GET authorization boundary (2026-12-25)

The Support GET response previously returned every Tenant/global SLA policy, including targets, business-calendar references and escalation-role rules, to every Tenant member. Ticket visibility was already actor-scoped for members, and SLA policy configuration is Tenant Admin-only.

- Tenant Admin continues to receive the full applicable SLA policy list.
- A regular Tenant member receives the same `slaPolicies` response key with an empty array.
- SLA calculation for the member's own visible tickets remains enabled. The server loads only policies matching those tickets' Workspace plan codes; it does not query the full Tenant policy catalogue for a member.
- Internal escalation-role targets are not returned in member ticket projections; the member's `escalationRoles` array remains present and empty. Tenant Admin retains the computed escalation-role projection.
- Ticket and ticket-event visibility, public incidents, notification subscriptions and other Support response fields are unchanged.
- No database schema or response-key change is included.

A route-level regression test verifies the member projection, scoped policy query, preserved ticket SLA calculation and Tenant Admin full projection.


### CORE audit checkpoint — CRM permission grants and W-4.13 boundary (2026-12-25)

The current W-4.13 implementation is a pure RBAC/ABAC evaluator in `web/lib/server/saas/permissions.ts`. It evaluates an explicitly supplied atomic permission and `own` / `team` / `org` scope; role labels do not imply permissions. It is not a durable grant store and is not wired as an operation-level CRM authorization adapter.

- Assistant `crmPermissions` remain versioned references only. Their presence in an assistant definition does not grant CRM access.
- The current evaluator input has no Tenant identifier. Any future caller must obtain grants from a separately validated Tenant-scoped durable source before invoking it; the pure evaluator alone is not a Tenant-isolation boundary.
- No role presets, grants, or operation permissions are inferred from `tenant_admin`, `member`, Workspace roles, or assistant ownership.
- No CRM tool execution route is enabled through this evaluator. The current absence of a durable per-user grant registry and per-operation adapter remains an explicit fail-closed deferral, not an accepted authorization implementation.

**Disposition:** do not wire CRM tools to this evaluator until the approved identity/role crosswalk, durable grant lifecycle, Tenant binding, permission catalogue, scope semantics, revocation behavior, audit events and negative route tests are specified and accepted. This checkpoint makes no runtime, schema or API change.


### Commercial legal acceptance write authorization boundary (2026-12-25)

The database enforces one legal acceptance per `(tenant_id, document_version_id)`, not one per member. The acceptance is therefore a Tenant-level act by its authorized administrator, not an individual member preference.

- Only Tenant Admin may call `POST /api/saas/product-blocks/commercial` with `accept_legal_document`; members are rejected before document lookup or writes.
- A successful insert returns only the new acceptance projection and never returns `accepted_by`.
- On uniqueness conflict, the route reads the existing signer only to compare it with the authenticated Tenant Admin. If it is the same actor, the call is an idempotent replay (200); if another administrator signed, the route returns 409 without returning the existing acceptance details.
- GET remains backward-compatible: Tenant Admin sees Tenant-wide acceptance records; members see only any acceptance record attributed to themselves. The member response does not disclose another signer's record.
- No database schema, response key, or payment behavior changed.

Route regression coverage verifies member denial before DB access, successful insert, same-signer replay and cross-signer conflict without disclosure.


### Commercial terms acceptance write authorization boundary (2026-12-25)

The database enforces one commercial-terms acceptance per `(tenant_id, terms_version_id)`, so this is a Tenant-level act rather than a per-member preference.

- Only Tenant Admin may call `accept_commercial_terms`; a regular member receives 403 before terms lookup or database writes.
- A successful insert returns only the public acceptance projection and never returns `accepted_by`.
- On uniqueness conflict, the route compares the existing signer with the authenticated Tenant Admin. Same-actor retry is idempotent (200); a different administrator's acceptance produces 409 without disclosing its ID, timestamp or signer.
- No schema or response-key change is made. The action remains within the existing POST Commercial endpoint.
- Regression coverage is in `web/tests/saas-product-blocks-commercial-route.test.ts`.


### AI assistant and knowledge-source metadata GET boundary (2026-12-25)

A follow-up review found that the AI GET response still exposed all assistant metadata (including draft/disabled assistant identifiers and status) and non-active knowledge-source metadata to regular Tenant members, even though assistant-version rows were already owner-filtered.

The member projection is now narrowed without changing response keys or row shapes:
- Tenant Admin retains all Tenant-scoped assistant and knowledge-source metadata.
- A regular member sees only active assistants plus any draft/disabled assistants they own.
- A regular member sees only active knowledge sources that pass the existing user and active-assistant allowlist predicates.
- Assistant-version visibility remains owner-only for members and Tenant-wide for Tenant Admin.

Regression coverage in `web/tests/saas-product-blocks-ai-route.test.ts` asserts the member and admin SQL predicates and Tenant/user bindings. No schema change or response-key change.


### CORE audit checkpoint — Commercial lifecycle and refund decisions (2026-12-25)

Reviewed the Commercial invoice, cancellation, payment-attempt, refund-request and lifecycle operations in the Product Blocks route.

- Invoice draft creation, cancellation requests, payment-attempt creation and refund-request creation are Tenant Admin-only. Invoice issuance/fiscalization and payment-provider execution remain disabled.
- The Commercial PATCH handler applies a Tenant Admin gate before lifecycle actions. This includes retry/grace/payment-state updates, refund decisions and cancellation of scheduled cancellations.
- Refund decisions lock the Tenant-scoped request row, validate the state transition and record the authenticated administrator as decider. Provider refund execution remains disabled.
- Payment lifecycle updates lock the Tenant-scoped subscription and retry-state rows and enforce the existing transition validator. Retry automation remains disabled.
- The reviewed operations use Tenant-scoped identifiers/queries; no cross-Tenant lookup was identified in these paths. No new role mapping, Finance role or tenant_billing capability is inferred.
- This checkpoint is documentation-only: no runtime, database schema, endpoint or response-shape change was made.


## CORE audit checkpoint — Support operations and AI usage accounting wiring (2026-12-25)

### Support API boundary

The Support product block is implemented inside `web/app/api/saas/product-blocks/[block]/route.ts`; a separate `web/app/api/support` route directory is not present on this branch. The current block exposes Tenant-scoped ticket reads and ticket events, public incident/status reads, per-user notification subscription/in-app notification reads, and SLA projections for visible tickets.

- Ticket visibility is Tenant Admin-wide; a regular member sees only tickets where `requester_user_id` is the current actor. Ticket events are fetched only for the already-visible ticket IDs.
- SLA policy rows are returned only to Tenant Admin. Members receive an empty `slaPolicies` array while their own ticket SLA projection remains computed; internal escalation-role targets are suppressed for members.
- Support mutation actions currently include `transition_ticket`, `toggle_notification_subscription`, `assign_ticket`, `set_priority`, `record_first_response`, and `add_comment`.
- Ticket transition, assignment, priority and first-response recording are Tenant Admin-only. Assignment validates that the assignee is an active member of the same Tenant. These changes append ticket events transactionally.
- A member may add a comment only to a ticket they requested; Tenant Admin may comment on any Tenant ticket. Notification-subscription updates are limited to the actor's own `recipient_ref` unless Tenant Admin.
- Notification subscription state is persisted, but the response explicitly reports `dispatchEnabled:false`; no notification dispatch worker is thereby established. Business-calendar SLA calculation is deferred when a business calendar is configured.

**Disposition:** the Support ticket API is not merely a GET-only placeholder; core administrative lifecycle and requester comment operations exist. It is still not a complete operational support service: automated notification dispatch and business-calendar SLA evaluation remain disabled/deferred. No new Support endpoint or response contract was changed in this audit.

### AI provider usage and credit accounting boundary

- `ai-credit-runtime.ts` contains transactional credit-lot issuance, reservation, settlement and release primitives. These functions are accounting building blocks; their presence alone does not establish integration with provider execution.
- `ai-provider-usage-runtime.ts` validates and persists tenant-scoped raw provider usage. It deliberately records `creditConversion: "not_configured"` and does not debit credits because no owner-approved token-to-credit conversion exists.
- The inspected STT route `web/app/api/ai/transcribe/route.ts` calls `recordAiProviderUsage` for confirmed character usage and records an unknown outcome when the provider result is ambiguous. Persistence failures are logged and do not replace the STT response/error.
- The inspected common LLM path `web/lib/server/ai/reply.ts` calls `runGateway`, but does not reserve or settle SaaS AI credits and does not call the raw usage recorder in this path. Its callers include `/api/ai/reply` and document summary; these inspected route handlers do not add SaaS credit reservation/settlement.
- Therefore W-4.12 credit primitives and W-4.16 raw usage observability must not be represented as end-to-end metering or billing for every LLM/STT operation. No token-to-credit rate, unknown-estimate policy, dual-write, or canonical TC accounting route is authorized by this audit.

**Disposition:** partial usage observability exists for STT; complete provider-to-reservation-to-settlement wiring is not established. Monetized AI execution remains deferred until the canonical accounting authority and owner rules are approved. No provider route behavior, API contract, schema, or production/staging configuration was changed.



## CORE audit checkpoint — AI knowledge ingestion / URL and sync safety (2026-12-25)

### Implemented boundary

The AI Product Block currently supports Tenant Admin-only source registration and document indexing.

- `create_knowledge_source` accepts `file`, `document`, `url`, and `sync`. New records start in `pending`; the response explicitly sets `remoteSyncEnabled:false`. `ingestionEnabled` is true only for `file` and `document`.
- URL registration validates parseability, HTTPS scheme, and absence of embedded username/password. It does not fetch the URL. No DNS/IP destination validation (loopback, private, link-local, metadata ranges), redirect policy, egress proxy, response-size cap, or content-type policy is implemented here. Because this route does not perform remote fetch and remote sync is disabled, this is a pre-enablement security requirement, not a currently demonstrated SSRF exploit.
- `sync` sources can be registered but there is no active synchronization worker/operation in this Product Block. They remain pending; do not present them as synchronized sources.
- `index_knowledge_document` is Tenant Admin-only. It accepts only enabled `file`/`document` sources, obtains the blob through the current Workspace store context, checks SHA-256 and extractable text, then writes a Tenant-scoped document version with the current Workspace ID. The source row is locked during version insertion; repeated identical digest is idempotent.
- Source lookup and document writes are scoped by `tenant_id`; assistant execution later rechecks source access, approved Tenant↔Workspace mapping, current member Workspace scope, blob digest, and extractable text before using indexed content.
- The inspected AI route test file covers GET assistant/source/version read authorization. It does not exercise the POST ingestion branches, including source registration, URL validation, source-kind restrictions, digest mismatch, missing blob, or cross-Tenant source IDs. Add dedicated POST tests before expanding ingestion capabilities.

### Security disposition / required gates before remote ingestion

1. Keep remote URL fetch and sync disabled until a dedicated ingestion service exists.
2. Before any outbound fetch: resolve and validate every A/AAAA result; reject loopback, private, link-local, multicast, reserved and cloud metadata destinations; revalidate after every redirect; pin the validated destination to prevent DNS rebinding; enforce HTTPS, strict redirect count, connection/read timeouts, response byte limits, MIME allowlist, and egress network policy.
3. Do not let arbitrary `sourceRef` or `storageRef` select a cross-Tenant or cross-Workspace object. Keep blob access under server-derived Workspace context and add explicit authorization tests for this invariant.
4. Add POST route tests for Tenant Admin/member boundaries, URL parsing and credential rejection, unsupported URL/sync indexing, Tenant-scoped source lookup, current-Workspace blob access, digest mismatch, extraction failure, idempotent reindex, and disabled-source rejection.
5. Keep remote sync state and last-sync timestamps truthful; do not mark a URL/sync source active until a verified ingestion job has completed and its indexed content is durably stored.

**Disposition:** local file/document indexing is implemented with Tenant/Workspace checks and digest verification. URL ingestion and remote sync are registration-only placeholders. No SSRF-capable fetch path was found in the inspected Product Block. This audit changed documentation only; no runtime, API contract, schema, or configuration was modified.



## CORE audit checkpoint — AI assistant execution authorization and legacy gateway (2026-12-25)

### Verified request and execution boundary

- `POST /api/ai/reply` calls `guardTenantApi` before parsing or executing the request. This resolves the durable Tenant membership and Workspace role; it is not an unauthenticated public LLM endpoint.
- SaaS assistant resolution is derived from the server's current `workspaceContext()`, requires Tenant and user identity, and queries the assistant by `tenant_id + assistant_id`. The current assistant version is selected through `current_version`; inactive assistants fail closed.
- Knowledge-source use is revalidated at execution time: source Tenant, active status, user/assistant allowlists, approved Tenant↔Workspace mapping, member Workspace scope, blob digest, and extractable text. These checks are stronger than merely trusting assistant-version references.
- The same route retains a legacy Workspace-agent path when no SaaS assistant row resolves. That path reads the agent through the current Workspace store context. Preserve this compatibility deliberately; add tests proving that a Tenant assistant ID cannot resolve into another Tenant's data and that legacy IDs remain Workspace-scoped.
- SaaS assistant execution does not enable the legacy booking tool: the SaaS execution object sets booking false and an empty approval list. Booking execution remains tied to the legacy agent configuration.
- The inspected SaaS execution path passes the resolved provider/model preference into `runGateway`; provider selection must match a configured Tenant gateway profile. A missing preferred provider fails closed.

### Gaps / non-enforced configuration

- `assistantLimits` accepts arbitrary numeric keys, but runtime currently enforces only `maxInputChars`, `maxImages`, and `maxAttachments`. Other stored keys are inert; no assistant-level request rate, concurrency, period usage, or cost ceiling is enforced here.
- `taskRules` currently select an optional provider/model for a matching task. The runtime does not require a matching rule and does not enforce stored `maxCostMinor` or `quality` values. A task without a rule can still use the Tenant gateway's default profile.
- `crmPermissions` are stored references, not executable grants. The inspected check is only a coarse Workspace-role check for certain CRM task labels, and only when the permissions array is non-empty. The runtime does not resolve those references through a durable Tenant-scoped grant registry or the RBAC/ABAC evaluator. No CRM tool execution was found in this AI reply path, so this is not evidence that a CRM mutation is currently exposed; it is a fail-closed prerequisite before any CRM data/tool operation is connected.
- The AI reply schema accepts task labels including CRM analysis/enrichment, company analytics and workflow automation. At present those labels affect coarse gating/config selection, not an independently authorized tool capability. Do not describe them as operational CRM automation.
- SaaS LLM calls still do not reserve or settle SaaS AI credits. Raw provider usage is persisted only where the existing gateway usage recorder is wired; no canonical per-operation credit accounting is established. Do not enable monetized execution or claim hard cost enforcement from assistant limits.
- The existing `saas-product-blocks-ai-route.test.ts` covers GET projection authorization only. It does not exercise POST assistant execution, task rules, assistant limits, cross-Tenant assistant IDs, source authorization at invocation, legacy fallback boundaries, or gateway provider selection.

### Required gates before expanding AI execution

1. Add POST/integration tests for Tenant Admin/member, cross-Tenant and inactive assistant IDs, current Workspace scope, legacy fallback, source allowlists, and provider/model selection.
2. Define a closed schema and semantics for supported `assistantLimits`; reject unknown keys or explicitly document them as non-operative. Implement hard limits before exposing them as enforceable product settings.
3. Require explicit task-rule policy where product behavior depends on it; enforce `maxCostMinor` only after a trusted cost model and canonical accounting path are approved. Do not infer price from token counts.
4. Keep CRM permissions fail-closed and non-executable until a durable Tenant-scoped grant source, actor/target scope evaluation, and operation-level adapter are implemented and tested. Empty permission arrays must never be treated as blanket authorization for future tools.
5. Keep SaaS provider calls outside monetized production activation until reservation → provider outcome → settlement/reconciliation is connected to the approved canonical accounting authority.

**Disposition:** the route is authenticated and SaaS assistant/source resolution is Tenant/Workspace scoped. The main gaps are unenforced assistant/task limits, non-executable CRM permission references, incomplete POST execution coverage, and the already documented absence of end-to-end credit accounting. No runtime, API contract, schema, UI, or production/staging configuration was changed in this audit; this checkpoint is documentation-only.


### Additional legacy-channel gateway bypass — Mail / Telegram

A wider route inventory found two additional authenticated LLM execution paths that do not use the common gateway:

- `POST /api/mail/[id]/ai` → `mailAi()` → `createAiProvider(config).complete()`.
- `POST /api/telegram/[id]/ai` → `tgAi()` → `createAiProvider(config).complete()`.

Both routes call `guardTenantApi` and load the message through the current Workspace store, so the inspected handlers are not anonymous and remain Workspace-contextual. However, the provider calls bypass `runGateway`: they do not pass through its gateway-profile routing/fallback, daily request/token quotas, PII scrubbing, common trace path, or Tenant raw provider-usage persistence. They also do not reserve/settle SaaS credits. The route-level message body cap is 4,000 characters, but this is not a substitute for Tenant usage or cost controls.

**Risk:** authenticated channel AI can consume provider resources outside the common SaaS usage/limit path, and email/Telegram personal data does not receive the gateway's provider-profile PII scrubbing in these inspected calls. This is a real policy/accounting consistency gap, not an unauthenticated access finding.

**Required gate:** route all Mail/Telegram LLM calls through an approved common execution wrapper (or a separately approved equivalent) that preserves channel prompts while applying Tenant-scoped operation identity, provider policy, PII handling, usage recording and eventual reservation/settlement. Add route tests for Workspace ownership, provider failure, PII handling, and usage persistence. Do not silently change behavior until the canonical metering and provider policy are approved.


### Extended inventory — AI provider entry points and background execution

The repository-wide call-site review distinguishes the following:

| Entry point | Provider path | Control assessment |
| --- | --- | --- |
| `POST /api/ai/reply`, assistant/chat and channel auto-reply via `aiReply` | `runGateway` | Common LLM gateway path; provider usage is recorded best-effort, but no end-to-end SaaS credit reservation/settlement. |
| `POST /api/ai/doc-summary` | `aiReply` → `runGateway` | Uses common gateway; document lookup/update remains through current Workspace store. |
| Telegram webhook / polling auto-reply | `handle.ts` → `aiReply` → `runGateway` | Background transport does not itself bypass the gateway for LLM completion. |
| `POST /api/mail/[id]/ai` | `mailAi` → direct `provider.complete` | Direct LLM bypass; see above. |
| `POST /api/telegram/[id]/ai` | `tgAi` → direct `provider.complete` | Direct LLM bypass; see above. |
| `POST /api/ai/transcribe` | direct `provider.transcribe` | STT bypasses LLM gateway; raw Tenant usage is persisted as confirmed/unknown, but no common quota, PII handling for audio, or credit reserve/settle. Audio is necessarily sent to the configured STT provider for recognition. |
| `POST /api/ai/check` | direct `provider.complete("ping")` | Admin-only diagnostic call; intentionally a minimal provider connectivity probe, but it is real provider consumption and is not included in common gateway quota/usage accounting. Keep distinct from billable end-user execution or explicitly account for diagnostic operations. |
| `GET /api/ai/status`, `PUT /api/ai/config` | no provider completion | Configuration/status only; not execution bypasses. |

The background Mail/Telegram pollers primarily ingest and route messages; the Telegram auto-reply path inspected here delegates to `aiReply`. The separate interactive Mail/Telegram AI endpoints remain direct-provider paths. The review did not identify another production `createAiProvider(...).complete` call site beyond the gateway, Mail AI, Telegram AI and the explicit AI connectivity check; test factories and test stubs are excluded.

### Existing architecture follow-up

The Transaction Core AI usage implementation reference (v1.0.1) already lists Mail AI, Telegram AI and STT as planned W-8 work to move behind a common `runGateway` wrapper with reservation/settlement and a lint prohibition on direct provider calls outside the gateway. This audit confirms that this work is not yet delivered on the current W-4 branch. The AI connectivity check is an additional diagnostic exception to decide explicitly: either retain it as non-billable admin health traffic with a separate bounded diagnostic policy, or route/record it as a distinct operation category.

**Disposition:** no new anonymous endpoint or cross-Tenant access finding was established by this call-site inventory. The remaining risk is inconsistent provider policy, privacy controls, quota and financial usage accounting. Do not treat raw STT usage persistence as credit settlement, or the AI check as zero-cost. No runtime, API, schema, UI or deployment changes were made.


## CORE accounting audit checkpoint — Transaction Core, AI credits and provider retries (2026-12-25)

**Reviewed branch head:** `069971fa10d5e88c1a91da507392b8e124b48069`. **Disposition:** source-level audit and documentation only; no runtime, API, schema, tariff, provider, payment or shared-environment changes.

### 1. Canonical authority boundary

- Transaction Core is a separate, explicitly gated runtime (`AIWS_TXCORE_DATABASE_URL` + `AIWS_TXCORE_RUNTIME_ENABLED=true`) using the `app.*` schema, TAC, RLS, fencing and `executeCommand()`. The current app startup does not apply TC-0101..0108, and no SaaS AI provider route is switched to TC.
- W-4 `ai-credit-runtime.ts` is a real transactional credit-lot implementation over the W-3 `getServerStore()` PostgreSQL driver and `saas_ai_credit_lots`, `saas_ai_usage_reservations`, `saas_ai_credit_ledger`, `saas_ai_user_limits`. Its PG16/PG17 disposable acceptance is useful evidence for the covered W-4 mechanics, but does not make it TC-native.
- TC's accepted reference model is `app.usage_reservations` + `app.ai_usage_ledger`, denominated in tokens. W-4 credit lots are denominated in integer credits. No approved token-to-credit conversion exists. Do not dual-write, net, or compare the numeric balances.
- OAD-03 is accepted as the commercial architecture, but it does not select a runtime ledger or approve a conversion. OQ-03-1, OAD-08 and OAD-10 remain separate owner gates. The canonical-authority recommendation remains a CORE recommendation, not an owner-approved cutover decision.

### 2. New source-level findings in the W-4 credit runtime

- **Reservation replay omits period identity.** `reserveAiUsage()` uses `periodKey` to calculate personal/category usage on first admission, but the reservation row and idempotent replay comparison do not persist/compare that period key. A repeated `(tenantId, operationId)` with the same user/category/estimate but a different period can return the prior reservation without validating the original quota period. Before any route integration, the operation identity must bind to an immutable period key (or the contract must explicitly make period selection immutable and independently verified).
- **Unknown estimates remain unreserved.** `estimatedCredits: null` creates a reservation but contributes zero to balance and personal/category reserved totals. This is not a hard pre-call budget. It must not be used for billable customer operations without an approved bounded policy.
- **Settlement replay is amount-idempotent, not full-request-idempotent.** A settled replay checks the prior actual amount, but does not compare the supplied settlement idempotency key with the key that produced the ledger entries. No duplicate debit was demonstrated; the command contract should nevertheless bind and verify the full settlement identity before it becomes an external API.
- **Release is a separate writer path.** `releaseAiUsageReservation()` updates the reservation without taking the Tenant row lock used by issue/reserve/settle. The current row-state conditional update prevents a release from overwriting a settled row, but concurrency/unknown-outcome semantics still require explicit command-level proof in the eventual canonical runtime.

### 3. Provider retries and unknown outcomes

- `runGateway()` attempts the primary provider up to three times and the fallback up to two times for retryable failures. A timeout/network failure does not prove that the provider did not execute.
- Raw Tenant usage is persisted after a successful provider result, or once after a provider's retry sequence is exhausted. An ambiguous attempt followed by a successful retry on the same provider is not separately persisted as an unknown attempt; the confirmed usage record therefore cannot represent both possible executions.
- Raw usage idempotency is keyed by operation/category/provider/model/fallback role, not by an individual attempt ID. This is suitable only as a coarse observation dedupe key; it cannot represent per-attempt ambiguity, provider idempotency keys, or later reconciliation/correction. Raw usage rows remain telemetry, not canonical accounting.
- The required target is one durable TC operation/reservation before provider work, explicit attempt identities, provider idempotency where supported, confirmed settlement once, and unresolved state plus reconciliation for ambiguous attempts. Do not release or retry under a new operation identity merely because the caller timed out.

### 4. Workspace usage versus Tenant usage

- Workspace limits and dashboards are currently based on local `.data/ai-usage/<workspace>.json` and monthly JSON files, plus legacy Workspace plan lookup (`PLAN_LIMITS`). These are operational Workspace counters, not a Tenant-wide canonical ledger; file writes are not the TC transaction boundary.
- Tenant raw provider usage is separately inserted into `saas_ai_provider_usage` from the current Workspace context. It records provider-reported units and a `creditConversion: not_configured` marker, but does not reserve or debit credits and does not create TC `ai_usage_ledger` entries.
- Consequently Workspace counters, Tenant raw provider telemetry, W-4 credit ledger and TC token ledger are four distinct data surfaces. They must not be presented as one reconciled balance or used interchangeably for customer billing.

### 5. Readiness decision

**Monetized SaaS AI remains BLOCKED.** Before implementation: owner-select one canonical accounting authority; resolve TC ledger immutability/FK acceptance and globally unique operation identity; provide a durable versioned entitlement projection; bind reservation to period and actor/workspace identity; define positive pre-call token reservation, unknown estimate and diagnostic policies; define per-attempt provider outcome/reconciliation; integrate every production provider path (gateway, Mail, Telegram, STT and admin diagnostic classification); and prove the lifecycle with disposable PG16/PG17 tests. No third ledger and no cross-database dual-write.

No UI contract changed in this checkpoint. No production/staging DDL, credentials, runtime enablement, customer billing or provider cutover was performed.


## CORE integrity audit checkpoint — TC AI ledger immutability, operation identity, RLS and FK (2026-12-25)

**Reviewed branch head before this documentation update:** `81c3fdcfb853011a1980b7e1d74bfcd7e63c1c12`. Sources: immutable TC-0105/TC-0108 migration slices, TC-0103 operations schema, Transaction Manager, TC-W4-001 additive disposable-only policy, W-4 PG16/PG17 workflow and `txcore-postgres.integration.test.ts`. Static source/schema/test review; no runtime, API, schema or deployment changes.

### 1. Ledger immutability — strong for normal DML, not absolute against DB administration

- TC-0108 revokes `UPDATE, DELETE` on `app.ai_usage_ledger` from `aiws_app`; INSERT/SELECT remain granted subject to RLS. The append-only trigger `ai_usage_ledger_append_only` invokes `app.fn_reject_mutation()` BEFORE UPDATE OR DELETE and raises SQLSTATE P0001. The trigger is not merely a grant-level restriction.
- The integration test proves both layers: `app_login` (non-superuser, NOBYPASSRLS, member of `aiws_app`) receives 42501 for UPDATE/DELETE; the privileged disposable test connection receives P0001 from the trigger. It also proves reservation DELETE is blocked by FK RESTRICT and user deletion's SET NULL action is blocked by the ledger trigger.
- The test also checks Workspace/Tenant parent deletes are rejected (23503) in the seeded dependency graph. This is not solely proof of ledger FK behavior: the test comments identify the durable `operations_ws_fk` and operations Tenant FK as restrictive parent references. The reservation FK itself is explicitly tested with RESTRICT.
- **Boundary:** this is application-level append-only integrity under normal SQL DML, including ordinary table-owner DML while the trigger is enabled. It is not tamper-proof against a PostgreSQL superuser/DB administrator or controlled migration principal that can alter/drop triggers, alter schema or change replication settings. The trust boundary must remain explicit; privileged DDL is an audited operational capability, not a runtime guarantee.

### 2. Global AI operation identity — partial, not end-to-end

- `app.operations.operation_id` is a globally unique UUID primary key. TX-1 idempotency is separately unique by `(tenant_id, command_namespace, idempotency_key)` for Tenant operations and by `(command_namespace, idempotency_key)` for system operations. `executeCommand()` returns the TC operation UUID to the command body.
- `app.usage_reservations.ai_operation_id` is `text NOT NULL UNIQUE`, so reservation AI operation IDs are globally unique across Tenants. This is a genuine DB guarantee.
- However, reservation `ai_operation_id` has no FK to `app.operations.operation_id`; it is a separate identifier namespace. The TX Manager does not itself create or enforce a reservation row. No schema constraint proves that a reservation's AI operation ID is the TC command's `operation_id`.
- `app.ai_usage_ledger.ai_operation_id` is not globally unique and has no FK to `app.operations` or to `usage_reservations.ai_operation_id`. Its unique key is only `(ai_operation_id, direction, source_operation_id)`, allowing multiple entries for one AI operation when source_operation_id differs (for example correction/history use cases). This is not the same as a global one-charge-per-operation invariant.

### 3. P1 — Ledger entry is not required to match its reservation

- `ai_usage_ledger.reservation_id` is nullable. The composite FK `(tenant_id, reservation_id) → usage_reservations(tenant_id,id) ON DELETE RESTRICT` enforces same-Tenant ownership only when a reservation ID is supplied; SQL MATCH SIMPLE permits NULL reservation_id.
- Trigger `fn_ledger_reservation_scope()` checks that the referenced reservation exists for the same Tenant and that Workspace IDs match. It does **not** compare `NEW.ai_operation_id` with the reservation's `ai_operation_id`. Therefore a ledger row can reference Reservation A but carry AI operation ID B; the schema also permits a ledger row with no reservation at all.
- The existing integration test seeds only the valid matching case. It does not test NULL reservation insertion, mismatched operation IDs, duplicate reservation AI operation IDs across Tenants, or direct cross-Tenant visibility specifically on `ai_usage_ledger`.
- This is a **P1 design/integrity blocker before customer AI accounting is wired**, not evidence that a currently exposed customer endpoint can exploit it. OAD-03 requires usage to be calculated from ledger plus reservations; the implementation must define whether legacy backfill/system observations may be unreserved, and enforce a distinct strict path for customer charge rows. The immutable TC-0105 reference slice must not be edited ad hoc; any fix requires an approved additive extension or a separately versioned reference decision, plus negative PG16/PG17 tests.

### 4. RLS and FK guarantees

- TC-0108 enables and FORCEs RLS on every base table in schema `app`. The generated `aiws_app` policy covers tables with both `tenant_id` and `workspace_id`, including reservations and ledger: it checks durable Tenant membership and either authorized Tenant-scope manager access or matching Workspace plus durable Workspace membership. Missing/expired TAC context resolves to no rows. The additive TC-W4-001 policy separately narrows Tenant/Workspace control fence rows and denies actual UPDATE via `WITH CHECK(false)`.
- The W-4 integration suite confirms the runtime session is `app_login`, not superuser, with `rolbypassrls=false`; it verifies forced RLS on `app.operations`, TAC-derived context, and cross-Tenant denial for control rows and transactional outbox. The dynamic policy generation includes ledger, but a direct cross-Tenant ledger SELECT/INSERT negative test is not present in the inspected suite.
- `aiws_rls_helper` is the only BYPASSRLS helper role; it is NOLOGIN, has no ordinary members under the security allowlist, and receives SELECT on the ledger for the aggregate analytics function. Runtime `aiws_app` has no direct access to TAC secrets and no BYPASSRLS. `aiws_migrator` is NOLOGIN/NOBYPASSRLS but has an explicit full migration policy under FORCE RLS; it is a privileged controlled migration boundary, not a runtime principal.
- Composite FKs provide real ownership checks: reservation `(workspace_id,tenant_id)` to Workspace; ledger `(workspace_id,tenant_id)` to Workspace; ledger `(tenant_id,reservation_id)` to reservation; user attribution is separately checked by a trigger requiring active membership in the same Tenant. These prevent cross-Tenant parent references when non-NULL. Nullable `reservation_id` and the missing operation-ID equality check remain the gaps above.

### 5. Required closure before canonical AI accounting

1. Decide and encode the identity bridge: TC `operations.operation_id` ↔ reservation AI operation ID ↔ ledger AI operation ID. Prefer one canonical operation UUID or an explicit immutable FK/reference; do not rely on application convention.
2. For customer charge rows, require a reservation and enforce same Tenant, Workspace, and AI operation identity. If legacy backfill or system diagnostics must be unreserved, define an explicit separate operation category/policy rather than weakening the customer-charge invariant.
3. Define ledger uniqueness/idempotency for charge rows separately from corrections and releases; retain append-only correction entries and source-operation replay semantics.
4. Add PG16/PG17 negative integration cases: NULL reservation on customer charge; mismatched AI operation ID despite matching Tenant/Workspace; cross-Tenant reservation FK; duplicate global reservation ID; duplicate ledger charge replay; direct cross-Tenant ledger read/insert; parent delete/cascade and user SET NULL attempts.
5. Keep RLS/append-only/role catalog drift checks in the security workflow; explicitly document DBA/migrator trust boundary and audited break-glass DDL.

**Disposition:** normal runtime ledger immutability — PASS for tested UPDATE/DELETE paths; Tenant/Workspace RLS foundation — PASS for tested surfaces, ledger-specific negative coverage incomplete; global unique reservation AI ID — PASS locally; end-to-end TC operation ↔ reservation ↔ ledger identity — FAIL / NOT ENFORCED; strict reservation-backed charge integrity — FAIL / NOT ENFORCED. Monetized AI remains BLOCKED. No UI contract changed; no schema, runtime, tariff, provider, staging or production changes made.


## CORE implementation checkpoint — TC-W4-002 AI operation identity bridge (2026-12-25)

**Implementation branch:** `saas/w4-product-foundation`. This is an additive W-4 extension; immutable TC-0101..TC-0108 and the Transactional Core v1.5.1 reference slice are unchanged.

### Database extension

- Added `infra/txcore/w4/TC-W4-002-ai-usage-operation-integrity.sql`; it is not added to the strict W-1 `migrate.py` registry. The W-4 PG16/PG17 workflow applies it only to its disposable localhost PostgreSQL cluster. No shared, staging or production database was touched.
- Added nullable `tc_operation_id` bridge columns to `app.usage_reservations` and `app.ai_usage_ledger`. Historical rows retain NULL; no historical balances or ledger entries are rewritten.
- Added a composite FK from reservation (Tenant, Workspace, TC operation) to `app.operations`; linked reservations are accepted only while the operation is `executing` or `committed`. Once linked, `tc_operation_id` and `ai_operation_id` are immutable.
- Added the ledger-to-reservation composite FK over (Tenant, reservation, AI operation, TC operation). This makes the IDs agree at the database layer, not merely by application convention.
- Every new `direction='charge'` row must include both reservation and TC operation identity. A partial unique index permits one charge per TC operation. Legacy rows remain untouched because the check is NOT VALID; PostgreSQL still enforces it for new writes.
- Unreserved `correction`/`release` records remain permitted where the v1.5.1 contract allows them. Provider diagnostics remain raw telemetry, not customer charge rows.

### Integration coverage added

- Reservation against a still-`registered` operation is rejected.
- Linked reservation AI/TC identity mutation is rejected.
- Missing reservation, missing TC operation, mismatched AI operation and mismatched TC operation are rejected.
- Cross-Tenant reservation references are rejected by the existing reservation-scope guard; the new composite FK also independently binds Tenant/reservation/AI/TC identity.
- Duplicate TC-operation reservation, duplicate global reservation AI ID and duplicate charge replay are rejected.
- Unreserved correction entries remain accepted.
- Direct cross-Tenant ledger SELECT returns no rows under `app_login`; cross-Tenant INSERT is denied by RLS.
- Existing append-only tests continue to exercise app-role DML denial and trigger-level rejection.

### Validation and activation boundary

The extension has been wired into `.github/workflows/w4-txcore-postgres.yml` after TC-W4-001. The PG16/PG17 acceptance run for the current branch revision is pending; do not treat the implementation as accepted until both matrix jobs pass. The CHECK constraints are intentionally NOT VALID pending a separately approved historical-data review. FK bridges are validated. No production migration, runtime enablement, AI provider cutover, tariff conversion or live debit was performed.

No API response or UI contract changed in this checkpoint.

## CORE checkpoint — AI reservation period identity (2026-12-25)

- Closed an idempotency gap in `reserveAiUsage()`: an existing `(tenant_id, operation_id)` reservation is now replayable only when its stored `period_key` exactly matches the incoming period, in addition to the existing user/category/estimate checks.
- Added nullable `period_key` to `saas_ai_usage_reservations` using additive `ADD COLUMN IF NOT EXISTS`; new reservations persist it. Existing rows are not backfilled or rewritten.
- Legacy rows with `period_key IS NULL` fail closed on replay with a reconciliation-required error. The runtime does not guess a period from `created_at`, nor create a replacement operation/reservation.
- Regression coverage added for matching replay, changed-period replay rejection, and legacy NULL-period rejection in unit and live-PostgreSQL integration tests.
- No API response shape, provider execution, token-to-credit conversion, tariff, live debit, staging/production DDL, or standard migration activation change. The additive SQL lives in `infra/saas/w4/W4-003-ai-reservation-period-identity.sql` and is applied only by the PG16/PG17 disposable acceptance workflow; `pg-migrations.ts` remains unchanged. The schema addition is deliberately excluded from the application startup schema initializer and is applied only to the workflow's disposable localhost PostgreSQL cluster; no production migration was executed.

## CORE checkpoint — AI settlement replay identity (2026-12-25)

- Source review of `settleAiUsage()` found that a replay against an already-settled reservation compares only `actual_credits`; it does not compare the incoming `idempotencyKey` with the identity used by the original settlement. The current unit and PostgreSQL integration tests explicitly replay with a different key and expect success, so they currently codify this weaker behavior.
- The ledger stores per-lot keys as `<idempotencyKey>:<lotId>` and the overage key as `<idempotencyKey>:overage`. These rows can help validate positive settlements, but a zero-credit settlement writes no consume/overage row, so the ledger alone cannot prove the original settlement key. A durable settlement identity must cover both zero and positive settlements and be checked on replay.
- Do not silently change the current replay contract or infer identity from `actual_credits`. A follow-up additive schema design is required (including legacy settled rows with no stored settlement identity), with fail-closed/reconciliation semantics and PG16/PG17 regression coverage before implementation.
- Related schema activation boundary: `period_key` is now read and written by `reserveAiUsage()`, while its additive SQL extension is intentionally applied only in disposable CI and is not in `pg-migrations.ts`. Therefore the runtime change is acceptance-tested against the extended disposable schema, but any shared environment must not run this runtime path until a separately approved migration plan applies the extension. No shared/staging/production DDL was performed.
- No runtime, API, provider, tariff, conversion, live debit or UI contract change in this checkpoint. Monetized AI remains blocked; no canonical token-to-credit conversion or ledger authority was inferred.

## CORE checkpoint — AI settlement identity and release serialization (W4-004, 2026-12-25)

- `settleAiUsage()` now binds a settled replay to the exact original `idempotencyKey` as well as `actual_credits`. A changed key or changed amount is rejected; a legacy settled row with no stored key fails closed and requires reconciliation.
- Added nullable `settlement_idempotency_key` to `saas_ai_usage_reservations` via the separate additive SQL extension `infra/saas/w4/W4-004-ai-settlement-idempotency.sql`. New settlements persist the key on the reservation itself, including zero-credit settlements that produce no ledger entry. Historical rows are not backfilled.
- Settlement finalization now checks that exactly one still-reserved row transitioned to settled.
- The W4-004 disposable extension also replaces the reservation transition guard so every new `reserved -> settled` transition requires a non-NULL settlement identity at the database boundary; legacy settled rows remain readable and are handled fail-closed by runtime replay.
 `releaseAiUsageReservation()` now takes the same Tenant row lock used by reservation/settlement before its conditional state transition, serializing release against settlement. PostgreSQL integration coverage races release against settlement and asserts exactly one terminal state.
- PG16/PG17 workflow applies W4-004 only to its disposable localhost database, after W4-003 and before the AI-credit integration test. The extension is not registered in `pg-migrations.ts`; no shared/staging/production DDL is performed.
- `estimatedCredits: null` remains an explicit unknown-estimate reservation and contributes zero to estimated reserved totals. This is not a hard pre-call budget. No policy was invented to reject unknown estimates; monetized provider execution must remain gated until an owner-approved estimate/unknown-outcome policy and canonical accounting integration exist.
- No API response, UI contract, provider path, tariff, token-to-credit conversion, live debit or production activation changed. Monetized AI remains blocked.


## CORE audit checkpoint — AI provider execution and monetization boundary (2026-12-25)

### Scope reviewed

Reviewed the common LLM gateway, its retry/fallback and raw-usage persistence paths, the SaaS AI credit reservation/settlement runtime, and the direct Mail AI, Telegram AI, STT and administrative provider-check routes.

### Current execution paths

- Assistant reply and document-summary execution use `aiReply()` and `runGateway()`. Telegram webhook/polling auto-replies also enter through `aiReply()` and the common gateway.
- The common gateway enforces legacy Workspace tariff/quota behavior and records raw Tenant provider usage where request context is present. It does **not** create a `saas_ai_usage_reservations` row, settle `saas_ai_credit_ledger`, or connect the execution to the Transactional Core usage reservation/ledger.
- `POST /api/mail/[id]/ai` → `mailAi()` → direct `provider.complete()`. It does not pass through the common gateway or the Tenant raw provider-usage recorder.
- `POST /api/telegram/[id]/ai` → `tgAi()` → direct `provider.complete()`. It does not pass through the common gateway or the Tenant raw provider-usage recorder.
- `POST /api/ai/transcribe` → direct `provider.transcribe()`. It records raw Tenant usage for confirmed character counts and an unknown outcome after an ambiguous provider failure, but it does not reserve/settle SaaS credits or use the common LLM gateway. Audio is sent to the configured STT provider; this route does not establish a pre-provider audio PII-scrubbing boundary.
- `POST /api/ai/check` is a Tenant-admin-only connectivity diagnostic that sends a minimal provider ping and records an operational check result. Keep it distinct from billable end-user AI execution; any future accounting of diagnostics requires an explicit category/policy.

### Retry and unknown-outcome boundary

- The common gateway retries retryable primary-provider failures and may then use a fallback provider. A timeout/network error does not prove that the provider did not execute the request.
- The gateway persists an `unknown` raw-usage record when a provider's retry sequence is exhausted, before moving to the next provider. A later fallback success is recorded separately.
- Raw usage idempotency is currently scoped to operation/category/provider/model/fallback role, not to an individual provider attempt. Consequently, an ambiguous intermediate attempt followed by success on a later retry of the same provider is not represented as a separate durable unknown attempt. The raw usage table is observability, not an attempt ledger or reconciliation queue.
- Mail and Telegram direct provider paths do not currently create durable provider-attempt/raw-usage records. Their ambiguous outcomes therefore have no equivalent Tenant usage evidence in these routes.

### Credit reservation semantics and monetization gate

- `reserveAiUsage({ estimatedCredits: null })` persists an operation reservation but reserves zero credits and contributes zero to the balance-backed reserved totals. It is not a hard pre-call budget and must not be interpreted as one.
- W4-003 persists and compares reservation period identity. W4-004 persists settlement idempotency identity (including zero-credit settlement), rejects changed-key replay and legacy settled rows without identity, and serializes release against settlement using the Tenant row lock.
- These W-4 credit primitives are not yet wired end-to-end to the common gateway, Mail AI, Telegram AI or STT. Raw provider usage has `creditConversion: not_configured`; there is no approved token/character-to-credit conversion and no selected canonical production accounting ledger/cutover.
- **Monetized provider execution remains blocked.** Do not enable customer-billable provider calls, debit credits, infer a conversion rate, treat null estimates as a budget, or release/retry an ambiguous operation under a new identity until the owner-approved canonical accounting, estimate/unknown-outcome, provider idempotency and reconciliation policies exist.

### Required follow-up gates

1. Owner decision for canonical accounting ledger and cutover (including OQ-03-1, OAD-08 and OAD-10); the TC token ledger and W-4 integer-credit ledger must not be silently combined.
2. Owner-approved token/character/request-to-credit conversion and explicit treatment of missing estimates and ambiguous provider outcomes.
3. Durable provider-attempt identity and reconciliation state, distinct from operation-level raw-usage idempotency; provider idempotency may be relied on only where the provider contract explicitly supports it.
4. Bring Mail AI and Telegram AI through an approved shared execution boundary before monetized use; define the separate STT/audio privacy and usage policy. Keep administrative connectivity checks separately classified.
5. Integration tests for pre-call reservation, attempt persistence, confirmed settlement, timeout/unknown outcome, retry/fallback, replay and reconciliation before any monetized activation.

### Change impact

This checkpoint is an architecture/runtime audit only. No endpoint, response, database schema, UI, provider execution path, tariff, conversion, live debit, migration registry or shared-environment DDL was changed. No UI handoff is required. No staging/production migration or monetized execution was enabled.


## CORE checkpoint — AI assistant execution identity boundary (2026-12-25)

- `POST /api/ai/reply` resolves SaaS assistant IDs inside the authenticated Tenant. Previously, a UUID-shaped ID with no row in that Tenant returned `null` from SaaS resolution and then fell through to the legacy Workspace-agent lookup using the same identifier.
- UUID-shaped assistant references are now reserved for the SaaS assistant namespace: if the authenticated Tenant cannot resolve the reference, execution fails closed with `forbidden` and does not query the legacy Workspace agent store. Non-UUID legacy agent identifiers retain the existing fallback path.
- Inactive SaaS assistants continue to fail closed. Existing execution-time checks for source Tenant, source status, user/assistant allowlists, approved Tenant↔Workspace mapping, member Workspace scope, blob digest and extractable text remain in place.
- `assistantLimits` runtime enforcement remains limited to `maxInputChars`, `maxImages` and `maxAttachments`. Other stored keys are not represented as enforced limits; no rate, concurrency, period-usage or cost ceiling is implied. Task-rule `maxCostMinor` and `quality` are likewise not treated as enforced billing controls.
- Added regression coverage for SaaS UUID versus legacy identifier classification. Full POST route/integration coverage for Tenant membership, cross-Tenant identifiers, source ACLs and provider selection remains a required follow-up; this checkpoint does not claim that broader matrix is complete.
- Access behavior of `POST /api/ai/reply` is tightened for UUID-shaped IDs that cannot be resolved in the current Tenant. No response shape, database schema, provider path, tariff, conversion, live debit or UI was changed. No shared-environment DDL or production migration.
- UI handoff: callers must treat a SaaS UUID that is not available in the active Tenant as an authorization failure and must not retry it as a legacy Workspace agent ID.


## CORE checkpoint — AI assistant execution security coverage (2026-12-25)

### Execution authorization contract

- `POST /api/ai/reply` runs `guardTenantApi` before body parsing and AI execution. The route-level regression test asserts an unauthenticated request does not parse the body, query assistant data or invoke the provider gateway.
- SaaS assistant resolution is bound to the authenticated `tenant_id + assistant_id`. A UUID-shaped SaaS reference absent from the current Tenant fails closed with `forbidden`; it is never retried as a legacy Workspace agent. Non-UUID legacy agent identifiers preserve the legacy fallback path.
- A published/active assistant is Tenant-shared for execution: an active assistant may be used by another member of the same Tenant. Owner scoping applies to member configuration/version reads and version-management authorization; it is not an execution-time ownership lock. Cross-Tenant isolation is provided by the Tenant-bound assistant lookup and source lookup.
- Draft/inactive assistants fail closed before provider execution.

### Knowledge source execution checks

- Each referenced source must resolve in the current Tenant; a missing row or cross-Tenant source reference fails closed.
- At execution time, source status must be active and both user and assistant allowlists are checked. Denied sources do not proceed to document lookup or blob access.
- Indexed documents are restricted to approved Tenant↔Workspace mappings and `status='indexed'. A member may use only documents in the current Workspace; Tenant Admin retains Tenant-level Workspace scope.
- Blob bytes are loaded under the target Workspace context, SHA-256 is rechecked against the indexed digest, and text must be extractable before the provider gateway is invoked.

### Assistant limits and task routing

- Runtime hard checks are verified for `maxInputChars`, `maxImages` and `maxAttachments`; each rejects before provider execution.
- The current `assistantLimits` contract still accepts additional numeric keys at definition validation, but those keys have no runtime semantics. No rate, concurrency, period-usage or cost ceiling is implied. Do not expose unsupported keys as effective controls until semantics and enforcement are approved.
- Task-rule provider/model selection is forwarded to the shared gateway. The gateway must resolve the provider against configured Tenant gateway profiles; an unconfigured preferred provider fails closed. `maxCostMinor` and `quality` remain non-enforced metadata, not trusted spend/quality controls.
- CRM permission refs remain non-executable references. The inspected AI reply path does not provide CRM mutation tools; do not connect CRM data or tools until durable Tenant-scoped grants and operation-level authorization exist.

### Regression coverage and remaining gates

- Added `web/tests/ai-assistant-execution-security.test.ts` covering: route authentication ordering; cross-Tenant/missing assistant identity; missing Tenant context; inactive assistant; all three enforced hard limits; source Tenant absence; source user/assistant allowlists; disabled source; missing indexed content; member Workspace scope; blob digest mismatch; approved mapping/indexed document path; verified knowledge text reaching the gateway; task-rule provider/model routing; and Tenant-shared active assistant execution.
- This is mocked runtime/service coverage, not a live PostgreSQL integration test of the SaaS assistant schema. A dedicated disposable-PostgreSQL fixture covering cross-Tenant row ownership and concurrent source-state changes remains a follow-up before expanding execution capabilities.
- No response schema, endpoint shape, database schema, provider path, tariff, conversion, live debit or UI was changed. No shared-environment DDL or production migration. Monetized AI remains blocked by the separately recorded canonical accounting/attempt reconciliation gates.
- UI handoff remains the previously recorded behavior change: a SaaS UUID unavailable in the active Tenant is an authorization failure and must not be retried as a legacy Workspace agent ID.

 
## CORE checkpoint — PostgreSQL AI Assistant isolation and executable controls (2026-12-25)

- Added real PostgreSQL integration coverage to `web/tests/saas-foundation-postgres.integration.test.ts`, executed by the disposable PG16/PG17 acceptance workflow after the standard schema migrations. It creates two synthetic Tenants and verifies the production-shaped Tenant-bound assistant/version query returns the assistant only inside its owning Tenant.
- PostgreSQL composite foreign keys reject an assistant-version row that attempts to pair Tenant B with Tenant A's assistant UUID, and reject a knowledge-document row that pairs Tenant B with Tenant A's source UUID. Tenant-scoped source queries also return no cross-Tenant source. The fixture verifies persisted user and assistant allowlist JSON values. This is database/schema integration coverage; the runtime/service suite remains mocked and is not represented as a live end-to-end provider test.
- Tightened assistant definition validation: the only accepted execution limits are `maxInputChars`, `maxImages` and `maxAttachments`. The previous generic key validation accidentally rejected camelCase names used by the runtime and accepted unrelated numeric keys with no enforcement. The three supported keys now validate explicitly; unknown keys fail validation.
- Task-rule provider/model routing remains supported. `quality` and `maxCostMinor` are rejected on new assistant definitions because neither is enforced by the execution/billing system. Existing stored versions containing either field fail closed when that task is selected; duplicate task rules and invalid stored routing values also fail closed. No fictional cost ceiling or quality-selection behavior was added.
- Legacy stored assistant limit keys outside the three enforced keys fail closed at execution rather than being silently ignored. Zero remains a valid explicit limit.
- Updated contract and runtime regression tests cover the supported whitelist and fail-closed behavior. PG16/PG17 and overall CI must pass on the final commit before this checkpoint is considered accepted.
- UI handoff: the AI assistant definition editor must expose only the three enforced limit keys and provider/model task routing; it must not present `quality` or `maxCostMinor` as active controls. Existing values for these unsupported fields must be removed or clearly marked unavailable before saving a new version. No UI code was changed.
- No database schema, migration, API response shape, provider path, tariff, conversion, live debit or shared-environment DDL changed. Monetized AI remains blocked by canonical accounting and provider-attempt reconciliation gates.

 
## CORE checkpoint — AI assistant authorization race protection (2026-12-25)

- SaaS assistant execution now requires the PostgreSQL driver's transaction capability. It does not silently fall back to independent autocommit reads when transactional access is unavailable.
- The assistant row is locked with `FOR SHARE` while its active state and current version are resolved. Referenced knowledge-source rows are locked with `FOR SHARE` while status and user/assistant allowlists are checked. Approved Tenant↔Workspace mapping rows used by the referenced indexed documents are also locked with `FOR SHARE OF tw`.
- Locks remain held through indexed-document selection, Workspace-scope checks, Workspace-context blob reads, digest verification and text extraction. Concurrent changes that disable/revoke a source, change the assistant's current version, or revoke the approved Workspace mapping must wait until the in-flight authorized read finishes; later requests observe the new state. This intentionally serializes revocation against an already-started execution rather than claiming instantaneous cancellation of a provider call already authorized.
- Added a mocked runtime regression asserting the transaction and row-lock queries are used, plus a disposable PostgreSQL concurrency test: a source status update blocks behind an in-flight `FOR SHARE` authorization transaction and proceeds after commit.
- No endpoint/response shape, DB schema, migration, UI code, provider billing, tariffs or live debit changed. No shared-environment DDL.
- UI handoff: no additional UI change is required for this concurrency-hardening block. The previously documented editor contract remains in force: only `maxInputChars`, `maxImages`, `maxAttachments` and provider/model task routing are active; `quality` and `maxCostMinor` are not active controls.
- This checkpoint is not accepted until overall CI and both disposable PostgreSQL PG16/PG17 jobs pass on the final commit.

 
## CORE checkpoint — CRM permission references remain non-executable (2026-12-25)

- Corrected the SaaS assistant execution guard for CRM-class tasks (`crm_analysis`, `crm_enrichment`, `company_analytics`, `workflow_automation`). A non-empty `crmPermissions` reference list no longer passes merely because the Workspace role is not `viewer`; all actors fail closed with `forbidden` until a durable Tenant-scoped grant registry and operation-level authorization adapter exist.
- Added runtime regression coverage for both Tenant Admin-like and viewer contexts. No CRM data/tool was connected and no CRM mutation capability was introduced.
- UI handoff: the assistant editor must not represent `crmPermissions` references as active grants. CRM-class tasks configured with such references are currently unavailable at execution and return `forbidden`; present the capability as disabled/unavailable until a separate authorized CRM grant contract is delivered. Do not infer access from Workspace role labels.
- This is an execution-authorization behavior change, not a response-shape change. No database schema, API response shape, UI code, migration, tariff, conversion or live debit changed.
