# S2-01B-R4 — R1–R4 blocker-closure plan

**Date:** 2026-12-31  
**Branch:** `Coordination`  
**Type:** planning / owner-review artifact; documentation only  
**Evidence inputs:** S2-01B-R2 report (`d14208ef07f7247bab44b65de1c3a64e7dd69fb4`), S2-01B-R3 writer inventory (file blob `cf77f4c468b5f4e4a91fefec4494236a94bc0ab9`), corrected Schema Foundation scope (file blob `6524760e6e4584c4e3d500f4a4ad81b0dc3ad4cb`), S2-01 design proposal.  
**Disposition:** PLAN FOR REVIEW; R1–R4 remain OPEN/BLOCKER; implementation is NOT AUTHORIZED.

## 1. Purpose and non-goals

This plan turns the four unresolved S2-01B blockers into a sequenced, owner-assigned, testable closure programme. It defines intended source changes, migration boundaries, compatibility rules, fault tests, evidence and decision gates. It does not assert that the proposed architecture is already implemented or that PG16/PG17 tests have passed.

This task does not authorize or perform:
- application/source-code changes, SQL/DDL, schema migrations, data backfills or DB writes;
- test/CI/workflow changes or execution, deployment, runtime-flag changes, worker activation or production access;
- changes to `main`, the CORE implementation branch, Issue #174, or customer-data admission;
- credential copying, identity guessing, Outbox state rewrites, or activation of unverified mappings.

The only output of this task is this plan on `Coordination`. A separate explicit owner approval is required before any implementation task is opened or started.

## 2. Current evidence baseline and non-negotiable constraints

### 2.1 Established facts

1. W-3 authentication credentials currently live in the encrypted auth block; TC `app.users.pass_hash/pass_salt` are NOT NULL. A password-verifier copy would create a second credential store and is prohibited by this plan.
2. W-3 and TC use separately configured connection pools/DSNs (`DATABASE_URL` and `AIWS_TXCORE_DATABASE_URL`). Repository evidence does not establish whether they resolve to the same physical PostgreSQL database in any deployed environment.
3. R3 found legacy `createWorkspace` and `addMember` writers in `web/lib/server/workspaces/index.ts` that do not, in those functions, guarantee paired Tenant mapping/membership synchronization. `ensureUserWorkspace` is reached from auth/bootstrap. Additional external/manual writers cannot be ruled out from repository inspection.
4. TC command runtime reads Tenant and Workspace fences and writes operations, receipts, audit and transactional Outbox records. The TC runtime is separately gated; the report did not identify a production SaaS route invoking the command adapter or a deployed TC Outbox delivery worker.
5. The legacy TC Outbox insert supplies `tenant_id`, `workspace_id`, `event_type`, `payload`, and `created_in_operation`; current status vocabulary includes `pending`, `delivering`, `delivered`, `failed`, and `dead`, with constraints on claim token and delivered timestamp. New states cannot be emitted while old readers/writers may be active.
6. W-3 Workspace identifiers are TEXT-capable while TC identifiers are UUID. W-3 user identity also requires an explicit typed mapping; UUID-shaped input alone is not proof of identity.
7. No tracked W-3 migration trigger was identified that atomically mirrors Tenant, Workspace, identity or membership lifecycle into TC.
8. AUDIT-008 and AUDIT-009 remain OPEN; customer-data admission remains NO-GO.

### 2.2 Global invariants

- Authentication, canonical identity mapping, authorization/membership authority, and TC command ledger are separate concerns.
- No password hash, salt, TOTP secret, recovery code, or session token is copied into TC.
- No identity is joined by login, email, display name, slug, or UUID casting. Only explicit, uniquely constrained, audited mappings are valid.
- No TC command is admitted against missing, ambiguous, stale, suspended, unreconciled or revoked identity/Tenant/Workspace/membership state.
- Security-relevant lifecycle changes have zero tolerated stale-authorization window. If that cannot be proven, command admission stays disabled.
- A same-physical-database atomicity claim requires independently collected runtime database identity evidence; DSN names, matching database names and test fixtures are insufficient.
- Unknown COMMIT/provider outcomes remain unknown until reconciled against the authoritative primary/provider evidence. They are never treated as rollback or success by assumption.
- Old binaries/readers must remain compatible throughout expand/backfill/reconcile. New Outbox states and contract DDL are prohibited until a separately approved contract gate.
- No blocker is closed by design prose alone. Closure requires implementation evidence, PG16 and PG17 tests, writer coverage, owner sign-off and operational evidence.

## 3. R1 — explicit W-3 user identity bridge and credential-free TC principal

**Current status: OPEN / BLOCKER.**  
**Closure objective:** every admitted TC actor maps to exactly one authenticated W-3 user through a durable, revocable, auditable mapping, without duplicating credentials.

### 3.1 Intended changes

1. **Identity model decision (owner gate R1-D1).** Adopt W-3 as the authentication authority for this integration. TC stores a credential-free actor/principal identity only. Confirm whether the safest compatible schema is:
   - preferred: a dedicated credential-free TC principal table referenced by actor FKs; or
   - alternative: revise `app.users` to support an explicit external-identity credential mode, with nullable password verifier columns and strict CHECK constraints preventing password login for external-only principals.
   
   The selected option must be reviewed against every `app.users` FK, login/password routine, RLS policy, TAC routine, admin tool, seed and test fixture. No dummy hashes, shared salts, hash-of-hash conversion or placeholder credentials.
2. **Add a typed identity bridge.** Proposed logical fields: immutable W-3 user ID (TEXT), TC principal/user UUID, mapping state (`pending`, `active`, `revoked`, `quarantined`), source identity version, created/updated/revoked timestamps, provenance/audit reference and schema version. Enforce unique W-3 ID and unique TC ID; active mapping must reference a valid credential-free TC principal and verified source version.
3. **Provisioning flow.** After successful W-3 authentication and authorization, provision the TC principal and bridge mapping using a deterministic idempotency key. A partially provisioned or ambiguous result remains non-active. Activation requires a read-after-write verification and audit record.
4. **Revocation/deletion flow.** W-3 disable/delete/recovery actions revoke or quarantine the bridge and invalidate any TC actor sessions/keys according to an approved revocation contract. A stale mapping cannot reactivate itself.
5. **Context resolution.** TC context receives the mapped TC UUID only after server-side W-3 authentication and bridge lookup. Request-supplied actor IDs are ignored. Non-UUID W-3 IDs remain valid opaque source IDs because the bridge is typed; they are never cast to UUID.
6. **Credential compatibility.** Update TC password-change/login routines, provisioning scripts, test fixtures and schema constraints consistently with the selected principal model. Existing local/password-auth users must retain their explicitly approved behavior; external-only principals must be unable to authenticate with a TC password.
7. **Audit and recovery.** Record mapping create/activate/revoke/quarantine, actor, reason, source version and correlation ID. Reconciliation detects missing, duplicate, orphaned, stale and contradictory mappings; all uncertain rows are quarantined, never guessed.

### 3.2 Ownership

| Work | Responsible role | Required reviewer / approver |
|---|---|---|
| Authentication authority and external-principal model | W-3 Identity/Auth owner | Security owner + product/system owner |
| TC principal schema and password-routine compatibility | TC schema/runtime owner | Security owner + DBA |
| Bridge lifecycle and idempotent provisioning | Identity integration owner | W-3 Auth owner + TC owner |
| Revocation/session/key invalidation | Security/runtime owner | Security owner |
| Reconciliation and audit evidence | Operations/DBA owner | Independent reviewer |

### 3.3 R1 acceptance criteria

- Exactly one active bridge mapping per W-3 user and exactly one W-3 source per TC principal; uniqueness is DB-enforced.
- Every active mapping has provenance, source version and audit evidence; no active orphan, duplicate or unverified mapping.
- No password hash/salt or other credential material appears in TC rows, logs, receipts, events, fixtures or backups created by this integration.
- External-only TC principals cannot use password login/change routines; existing credentialed principals retain explicitly approved behavior.
- Unknown provisioning COMMIT is resolved idempotently; repeated requests cannot create a second principal or mapping.
- Revocation prevents the next TC command admission and invalidates approved session/key surfaces; stale contexts fail closed.
- All relevant `app.users` FKs, security-definer routines, RLS, TAC and admin paths are covered by a complete impact inventory.

### 3.4 R1 PG16/PG17 fault tests

Run every case independently against real PostgreSQL 16 and 17, with the same schema/migration manifest and runtime roles.

| ID | Fault / scenario | Required PASS result |
|---|---|---|
| R1-01 | Provision same W-3 identity concurrently from >=50 requests | One principal + one bridge; all callers converge on same mapping |
| R1-02 | Same TC UUID mapped to a second W-3 ID | Unique constraint rejects; no partial active mapping |
| R1-03 | Non-UUID W-3 user ID | Opaque mapping succeeds without cast or lossy normalization |
| R1-04 | Login/email/display-name collision across two users | No cross-link; identity remains keyed only by immutable source ID |
| R1-05 | Inject failure between principal insert and bridge insert | Transaction rolls back or mapping remains non-active and safely resumable |
| R1-06 | Drop COMMIT acknowledgement after server commit | Caller sees unknown; reconciliation finds one mapping; retry creates no duplicate |
| R1-07 | Drop connection before COMMIT | No active partial mapping; safe retry creates exactly one mapping |
| R1-08 | Attempt TC password login for external-only principal | Denied; no password verifier required or synthesized |
| R1-09 | Attempt to write/read credential material through bridge/log/audit | Rejected or absent; automated secret scan passes |
| R1-10 | Revoke identity while old TAC/session/key exists | Subsequent command denied; old context cannot refresh itself |
| R1-11 | Duplicate/orphan/stale source rows during reconciliation | Quarantine and alert; no guessed mapping |
| R1-12 | W-3 source unavailable or mapping service times out | Fail closed; no unverified actor context |

## 4. R2 — legacy-compatible Outbox contract and delivery lifecycle

**Current status: OPEN / BLOCKER.**  
**Closure objective:** preserve compatibility with all current Outbox writers/readers while introducing durable lease, retry, dead-letter and reconciliation semantics without duplicate or lost delivery.

### 4.1 Intended changes

1. **Inventory every consumer before schema design.** Enumerate TC runtime writer, readers, admin/recovery scripts, tests, any deployed worker, metrics, dashboards and provider adapters. Confirm whether a production worker exists; repository inspection alone did not identify one.
2. **Freeze event contract.** Define versioned event envelope: event ID, tenant/workspace scope, event type/version, payload schema, operation/receipt correlation, aggregate key/sequence where ordering is required, creation timestamp and privacy/retention classification. Payload must not contain credentials or untrusted authority claims.
3. **Expand additively.** Add nullable lease/retry/reconciliation metadata and indexes in an additive migration. Preserve legacy columns, defaults, constraints and the old status vocabulary. The existing `tm.ts` insert must continue to work unchanged during the expand phase.
4. **Separate delivery state from legacy status if necessary.** Preferred compatibility path is additive delivery metadata/state table keyed by Outbox event ID rather than changing status CHECK values in-place. If a single-table extension is selected, first prove every old reader tolerates the expanded values. No new status values are written during mixed-version operation.
5. **Implement fenced lease semantics.** Durable owner ID + random claim token + monotonic lease generation + DB-clock expiry. Claim via bounded `FOR UPDATE SKIP LOCKED`; renew/ack/retry require matching owner/token/generation and unexpired lease. Stale workers update zero rows.
6. **Retry and terminal handling.** Persist attempts, next-attempt timestamp, bounded exponential full-jitter delay, classified error, validated bounded Retry-After, terminal/dead-letter reason and operator replay audit. No infinite retries or silent deletion.
7. **Provider idempotency and reconciliation.** Stable event ID is the provider idempotency key where supported. A timeout after provider acceptance moves to unknown/reconciliation hold, not blind retry. Provider lookup evidence or an audited manual decision is required before retry/mark-delivered when outcome cannot be proven.
8. **Tenant suspension policy.** Specify whether pending events are held, cancelled or delivered under a narrow approved exception. Leased workers must revalidate current Tenant/Workspace state before external side effect and before ack; suspension cannot be bypassed by an old lease.
9. **Mixed-version and rollback.** Expand → deploy compatible readers → deploy worker in paused/dry-run mode → validate backlog parity → explicit enablement → contract only after all old binaries are retired. Rollback pauses claimers and preserves events, leases, receipts and audit; no destructive downgrade.
10. **Operational worker ownership.** Name service owner, deployment target, replicas, pool budget, shutdown behavior, alert thresholds, dead-letter review SLA, replay approver and provider credential custody before activation.

### 4.2 Ownership

| Work | Responsible role | Required reviewer / approver |
|---|---|---|
| Event envelope and ordering semantics | TC domain/event owner | Domain owners + security |
| Compatibility inventory / schema expansion | TC schema owner | W-3/TC runtime maintainers + DBA |
| Lease/retry/DLQ implementation | TC worker owner | Reliability/SRE + DBA |
| Provider idempotency/reconciliation | Integration/provider owner | Business/domain owner + security |
| Worker deployment and operations | SRE/operations owner | Service owner + release approver |
| Rollback and replay authority | Operations owner | Data/domain owner |

### 4.3 R2 acceptance criteria

- Existing legacy insert path succeeds unchanged during expand and mixed-version phases.
- All old/new readers and binaries are enumerated and tested; no unknown reader can encounter unsupported state.
- Each event has at most one valid lease; lease fencing prevents stale ack, renew, retry and delivery-state mutation.
- Restart/SIGKILL after claim recovers after DB-clock expiry; no committed event is lost.
- Same event ID and provider idempotency key never create a second external side effect where provider dedupe is supported.
- Unknown provider outcome is held and reconciled; no fabricated delivered state or blind duplicate.
- Retry is durable, bounded and observable; dead-letter is retained and replay is audited.
- Tenant suspension behavior is enforced at side-effect boundary and ack boundary.
- Backlog counts, event IDs, receipts and delivery evidence reconcile before and after rollout/rollback.
- Worker is not enabled until its deployment, ownership, permissions, alerts and runbook are approved.

### 4.4 R2 PG16/PG17 fault tests

| ID | Fault / scenario | Required PASS result |
|---|---|---|
| R2-01 | Run old `tm.ts` insert against expanded schema | Insert succeeds with legacy columns/defaults |
| R2-02 | Old reader + new schema + new reader mixed-version matrix | No parse/check/constraint failure; unsupported versions refuse safely |
| R2-03 | >=10 workers claim one backlog concurrently | One active lease per event; no duplicate valid owner |
| R2-04 | Worker SIGKILL immediately after claim | Lease expires by DB clock; another worker safely reclaims |
| R2-05 | Worker A expires, B reclaims, A sends late ack | A is fenced; B remains owner |
| R2-06 | Renewal with wrong token/generation or after expiry | Zero rows updated; ownership is not resurrected |
| R2-07 | App host clock skew +/-5 minutes | Lease result depends on DB clock, not host clock |
| R2-08 | Tenant suspended while event pending and while leased | Approved hold/cancel policy enforced; stale worker cannot bypass |
| R2-09 | Provider accepts then response is dropped | Unknown/reconciliation state; no blind resend |
| R2-10 | Provider lookup reports accepted / absent / indeterminate | Correct delivered / safe retry / manual hold outcomes |
| R2-11 | Transient 5xx, 429 Retry-After, permanent 4xx, max attempts | Bounded durable retry or terminal DLQ; no infinite retry |
| R2-12 | Crash during DLQ replay / duplicate replay request | Audited idempotent replay; no duplicate side effect |
| R2-13 | Pause worker and rollback app version with backlog | No event loss; old binaries do not read unsupported state |
| R2-14 | Commit Outbox row then kill all workers/restart host | Event remains durable and is eventually claimable |
| R2-15 | Attempt cross-Tenant event claim or forged Tenant payload | Scope constraints and server-side context prevent cross-Tenant delivery |

## 5. R3 — complete lifecycle writer closure and zero-staleness Tenant/Workspace fencing

**Current status: OPEN / BLOCKER.**  
**Closure objective:** every Tenant, Workspace, identity and membership lifecycle mutation follows one enforceable authority/fencing contract; no unclassified writer can bypass TC admission controls.

### 5.1 Intended changes

1. **Complete writer registry beyond tracked application source.** Extend R3's path:symbol inventory with call graph, transaction boundary, tables touched, principal/role, environment, schedule, and test for:
   - Tenant create/activate/suspend/close/reopen/generation;
   - Workspace create/map/approve/archive/delete/rename/generation;
   - Tenant and Workspace membership invite/accept/grant/revoke/role change;
   - identity bridge create/revoke;
   - operator/support overrides;
   - imports, bootstrap, seed, restore, maintenance and reconciliation;
   - migrations, triggers, SECURITY DEFINER functions, direct SQL and external admin paths.
   
   Include the R3 legacy functions `createWorkspace`, `addMember`, and `ensureUserWorkspace`. Trace every call site. Convert each reachable Tenant-scoped path to the common lifecycle service or make it explicitly legacy-only and deny Tenant-mapped use. Do not silently leave a parallel writer.
2. **Obtain operational attestations.** DBA/infrastructure owner supplies sanitized live catalog evidence (`pg_trigger`, `pg_proc`, `pg_roles`, grants, RLS policies, publications/subscriptions, scheduled jobs) and a signed inventory of manual SQL, admin tools, deployment jobs and external writers. Unclassified writer = blocker.
3. **Prove physical topology per environment.** Through both W-3 and TC runtime roles, independently capture bounded-time database identity (database name plus server system identifier / deployment opaque target ID), deployment revision, role/grant context and reviewer. Do not publish DSNs or secrets. If same physical database is not proven, do not claim atomicity.
4. **Select protocol based on topology.**
   - Same physical DB: one transaction updates authoritative lifecycle source, source generation, identity/membership bridge version, TC Tenant/Workspace fence and audit/outbox.
   - Different DBs: do not pretend a distributed transaction exists. Use a durable synchronization protocol with source epoch, unique event ID, monotonic version, consumer checkpoint and reconciliation; any pending/unknown sync marker makes that scope non-admitting. This alternative requires explicit owner acceptance of its failure model. If zero stale authorization cannot be proven, disable TC command admission for that scope.
5. **Unify every writer.** Route legacy and admin writers through a shared lifecycle mutation API/transaction contract. Direct SQL principals must be restricted to approved migration/operations roles; runtime roles cannot bypass the contract. Triggers may enforce local invariants but must not be described as cross-database atomicity.
6. **Define generation semantics.** Add/identify monotonic Workspace generation and enumerate exactly which events increment Tenant and Workspace generations. Membership role/status changes must increment the relevant authorization version. No update may lower a generation.
7. **Enforce lock order.** Tenant source/control row → Workspace source/control row → identity/membership mapping rows → audit/outbox. Every writer follows the same order. Deadlock retry only for idempotent operations; unknown COMMIT requires reconciliation.
8. **Bootstrap and reconcile safely.** Snapshot authoritative source, create non-admitting mappings/fences, apply deltas after watermark, reject stale/duplicate events, run full parity checks, quarantine orphans/duplicates, then explicitly enable only reconciled scopes. Continuous reconciliation drift immediately disables admission pending audited repair.
9. **Protect operational overrides.** Every override has scoped capability, reason, expiry, actor and append-only audit. No override can silently bypass Tenant/Workspace membership fencing.
10. **Retire bypasses only after proof.** Delete/disable legacy paths only in a separately approved implementation scope after call-site coverage and migration/rollback evidence; this plan itself does not authorize removal.

### 5.2 Ownership

| Work | Responsible role | Required reviewer / approver |
|---|---|---|
| Writer call graph and source registry | W-3 application/control-plane owner | Independent code reviewer |
| Live catalog, roles/grants, external writer attestations | DBA / infrastructure owner | Security + independent reviewer |
| Physical topology evidence | Infrastructure owner | DBA + release/security owner |
| Shared lifecycle service and fence protocol | W-3 + TC runtime owners | Security architecture owner |
| Reconciliation and drift response | Data/operations owner | SRE + domain owner |
| Legacy path classification/retirement | W-3 application owner | Product/system owner |

### 5.3 R3 acceptance criteria

- Every identified and operationally attested writer is classified, owned, tested and routed through the approved protocol; zero unclassified writers.
- Both DSNs' physical database identity is proven for each environment if same-DB atomicity is claimed; otherwise the approved cross-DB fail-closed protocol is tested.
- All Tenant/Workspace/membership changes update the relevant generation/version and TC fence before the next command can be admitted.
- Revocation/role downgrade invalidates stale TAC, ALS, worker and cached contexts.
- Workspace ownership is enforced by composite Tenant/Workspace constraints; cross-Tenant mappings and membership associations are rejected by DB constraints and service authorization.
- Lock order is consistent under concurrent lifecycle operations; no generation rollback or stale fence.
- Duplicate/reordered sync events are idempotent; lower source version cannot overwrite a higher version.
- Any consumer outage, unknown COMMIT, topology mismatch, reconciliation drift or unclassified writer leaves affected scope non-admitting.
- Bootstrap/rebuild can be restarted after crash and produces exact source/TC parity before activation.
- Live catalog and external-writer evidence is revision/time bound and independently reviewed.

### 5.4 R3 PG16/PG17 fault tests

| ID | Fault / scenario | Required PASS result |
|---|---|---|
| R3-01 | Exercise each registered writer (including legacy/admin/import paths) | Every path uses approved contract; no bypass writer remains |
| R3-02 | Invoke legacy `createWorkspace` / `addMember` on Tenant-mapped Workspace | Routed through lifecycle contract or explicitly denied |
| R3-03 | Tenant suspend races with command admission | Serialized; no command commits under stale active generation |
| R3-04 | Workspace archive/revoke races with command admission | No stale workspace fence can admit command |
| R3-05 | Tenant membership revoke / role downgrade with cached TAC/ALS | Next command denied; stale context cannot refresh |
| R3-06 | Workspace membership revoke / role downgrade with cached context | Next command denied |
| R3-07 | Concurrent Tenant and Workspace mutations from multiple processes | Common lock order; no stale generation or ownership corruption |
| R3-08 | Duplicate and out-of-order lifecycle events | Idempotent; lower generation rejected |
| R3-09 | Synchronization consumer stopped, delayed or partitioned | Affected scope fails closed; no stale admission |
| R3-10 | Crash before/after source COMMIT and lost COMMIT acknowledgement | Unknown reconciled from authoritative source; no optimistic activation |
| R3-11 | Orphan, duplicate and cross-Tenant mapping during bootstrap | Quarantine/reject; no guessed join |
| R3-12 | Runtime role attempts direct lifecycle DML / DDL | Denied unless explicitly approved lifecycle interface |
| R3-13 | Live trigger/function/grant/scheduler differs from source inventory | Drift detected; release/admission blocked |
| R3-14 | Reconciliation detects generation/status/membership drift | Scope disabled, audited repair, parity required before re-enable |
| R3-15 | Failover or stale replica used for fence read | Stale/replica authority rejected; only approved primary evidence used |

## 6. R4 — canonical identity, Tenant, Workspace and membership authority

**Current status: OPEN / BLOCKER.**  
**Closure objective:** one explicit source of truth per identity/lifecycle property, with typed mappings and DB-enforced ownership; no competing authorities or inferred membership.

### 6.1 Intended changes

1. **Owner-approved authority matrix.** Freeze authority by property, not merely by table:
   - W-3 Auth subsystem: authentication credential verification and session issuance.
   - W-3 user identity: immutable source user ID; TC actor is an identity-only mapped principal.
   - W-3 Tenant control plane: Tenant identity, status and lifecycle generation.
   - W-3 Workspace/control plane: Workspace identity and lifecycle; define a source Workspace generation.
   - W-3 membership services: Tenant and Workspace membership grant/role/status/revocation authority.
   - TC: command operation, receipt, audit and transactional Outbox ledger; TC fence is an admission mirror, not a second independent lifecycle authority.
   - Trusted backend: TAC assertion issuer; caller payload is never identity authority.
2. **Define the entity ownership matrix.** For every TC entity, specify whether it is Tenant-owned, Workspace-owned, user-owned or global; identify its required FK and authorization check. Resolve support/operator exceptions explicitly.
3. **Typed identity bridge.** Adopt R1's W-3 TEXT → TC UUID mapping for users, Tenant and Workspace where identifiers differ. Never cast or match by human-readable attributes. Mapping reassignments require explicit owner approval, cooldown/retention policy and immutable audit.
4. **Tenant/Workspace composite integrity.** Add unique constraints and composite FKs so a Workspace belongs to one Tenant and a Workspace membership belongs to that same Tenant and to a valid Tenant membership. A valid UUID alone cannot establish Tenant ownership.
5. **Membership parity and versioning.** Tenant membership and Workspace membership are separate grants. Define role implication (if any), precedence, downgrade/revocation semantics and monotonic versions. Workspace membership cannot outlive required Tenant membership; role escalation cannot be inferred from Workspace role.
6. **Operator/support authority.** Model break-glass as separate, scoped, time-limited, audited capability; it is not a hidden membership or global bypass. Require reason, ticket/correlation, expiry and post-action review.
7. **Read-path enforcement.** TC command context resolves canonical mapping, active Tenant/Workspace fence and current membership version on the server. No request-body ID or stale cache is sufficient. RLS and application checks must agree.
8. **Migration/backfill policy.** Exact source IDs only; ambiguous, orphaned, duplicate, non-UUID and conflicting rows are quarantined. No automatic slug/email/name matching. Backfill is idempotent and resumable.
9. **Reconciliation contract.** Compare identity, Tenant, Workspace, membership, status, role, source generation and TC fence. Any mismatch denies admission for the affected scope until audited repair.

### 6.2 Ownership

| Work | Responsible role | Required reviewer / approver |
|---|---|---|
| Property-level canonical authority matrix | Product/system owner | W-3 + TC domain owners |
| Entity ownership and membership semantics | Domain owners | Security architecture + DBA |
| Constraints/FKs/indexes and backfill | TC/W-3 schema owners | DBA + independent reviewer |
| TAC/RLS/read-path parity | Security/runtime owner | Security owner |
| Operator/support exceptions | Operations owner | Security + product/system owner |

### 6.3 R4 acceptance criteria

- Owner-signed authority matrix covers User, Tenant, Workspace, Tenant membership, Workspace membership, TAC, operation/receipt/audit/Outbox and every Tenant-scoped domain entity.
- Every active mapping is explicit, unique, audited and versioned; no inferred mapping.
- DB constraints prevent cross-Tenant Workspace, membership and entity associations.
- Membership authorization checks both Tenant and Workspace grants where required; revocation and downgrade take effect before next command admission.
- TC fence is a mirror of the approved lifecycle authority, not a competing writer.
- RLS and application/TAC authorization produce consistent allow/deny decisions under the same test matrix.
- Operator/support break-glass is separately scoped, expiring and audited.
- Backfill/reconciliation produces zero unexplained mismatch; quarantined rows remain non-admitting.

### 6.4 R4 PG16/PG17 fault tests

| ID | Fault / scenario | Required PASS result |
|---|---|---|
| R4-01 | Tenant A Workspace paired with Tenant B membership/entity | Composite FK or authorization rejects; no cross-Tenant row |
| R4-02 | Same Workspace ID mapped to two Tenants | Unique/composite constraint rejects |
| R4-03 | Workspace membership exists without required Tenant membership | Rejected or non-admitting per approved model |
| R4-04 | Tenant membership revoked while Workspace grant remains | Tenant authority wins; next command denied |
| R4-05 | Workspace role escalation without Tenant permission | Denied; no inferred Tenant privilege |
| R4-06 | UUID collision / slug / email / name collision | No identity association without exact bridge |
| R4-07 | Attempt direct request-body actor/Tenant/Workspace substitution | Server-derived canonical context wins or request rejected |
| R4-08 | RLS enabled but application path omits membership check (and inverse) | Defense-in-depth remains deny; no inconsistent allow |
| R4-09 | Operator override expired or wrong scope | Denied and audited |
| R4-10 | Duplicate/orphan/conflicting mapping in backfill | Quarantine; no active mapping |
| R4-11 | Source membership version lower than TC mirror | Reject stale update; never reduce version |
| R4-12 | Cross-Tenant reads via receipt, audit, Outbox and error path | No data/result/metadata disclosure across Tenant boundary |

## 7. Cross-blocker implementation sequence and gates

Implementation order is dependency-driven. Work may be parallelized only within a stage after its entry gate is met; no later stage may bypass an unresolved prerequisite.

| Stage | Work package | Dependencies | Primary owner | Deliverables | Exit gate |
|---|---|---|---|---|---|
| 0 | Owner decisions and evidence intake | None | Product/system owner + Security + DBA | Signed R1/R2/R3/R4 decisions; environment topology evidence; provider/worker inventory; approved entity matrix | All mandatory decisions recorded; otherwise stop |
| 1 | Schema/authority foundation | Stage 0 | W-3 + TC schema owners | Credential-free principal design; typed bridges; source generation/version model; composite FK/unique/check plan; additive Outbox metadata plan | Reviewed schema contract; migration owner and rollback authority named |
| 2 | Identity + canonical authority vertical slice | Stage 1 | Identity/Auth + TC runtime owners | R1 bridge provisioning/revocation; R4 server context and membership/fence checks; audit/reconciliation | R1/R4 P0 tests pass on PG16 and PG17; no command cutover yet |
| 3 | Lifecycle writer unification and fencing | Stages 1–2; topology decision | W-3 control-plane + DBA + TC runtime | Complete writer registry; legacy/admin paths unified or denied; generation fencing; bootstrap/reconciliation | R3 acceptance evidence complete; zero unclassified writers; fail-closed behavior proven |
| 4 | Outbox compatibility and worker state machine | Stages 1–3; event/provider contract | TC worker + Integration + SRE | Expand schema; compatible readers; lease/renew/ack/retry/DLQ; paused worker | R2 P0 tests pass PG16/17; old/new compatibility proven; worker still paused |
| 5 | End-to-end command/delivery vertical slice | Stages 2–4 | TC runtime + domain + Integration | One allowlisted command with atomic mutation/receipt/audit/Outbox; provider idempotency/reconciliation | TEN/REC/ATOM/OUT/COM P0 tests pass on both majors |
| 6 | Multi-process, rollout and recovery readiness | Stage 5 | SRE/operations + release owner | Deployment plan, pool budgets, dashboards, alerts, runbooks, backup/PITR/restore evidence, rollback drill | Exact implementation HEAD CI + hosted evidence; P0/P1 gates; owner release approval |
| 7 | Per-command controlled enablement | Stage 6 and separate approval | Product/system owner + release owner | Small allowlist, monitored rollout, pause/rollback decisions | No unexplained parity drift; explicit approval for each expansion |

### 7.1 Stop conditions

Stop implementation or keep affected scope non-admitting if any of the following occurs:
- physical topology remains unverified where same-DB atomicity is assumed;
- any direct/manual/external writer is unclassified;
- any mapping is ambiguous, duplicate, orphaned or lacks provenance;
- old Outbox reader/writer compatibility is unknown;
- stale authorization can survive a revocation;
- a commit/provider outcome is unknown and cannot be reconciled;
- any P0 fault test fails on either PG16 or PG17;
- migration checksum/schema drift, RLS/grant drift or unapproved runtime role is detected;
- AUDIT-008/009 or customer-data admission is treated as implicitly approved.

## 8. Consolidated PG16/PG17 test and evidence protocol

- Use disposable, isolated PostgreSQL 16 and PostgreSQL 17 instances; execute real SQL and real concurrent transactions. Mocks may simulate provider/network faults only, not database semantics, lock behavior, constraints, RLS or transaction outcomes.
- Run the same migration manifest and role/grant setup against both majors. Record server version, minor version, schema/migration checksum, implementation commit SHA, test ID, seed, worker/process count and result.
- Run concurrency cases with multiple independent DB connections and application processes, not a process-local singleton.
- Inject connection loss before COMMIT, after server COMMIT but before acknowledgement, process SIGKILL, worker clock skew, provider timeout after acceptance, partition/consumer outage, stale replica reads, deadlock and pool exhaustion.
- Preserve sanitized SQLSTATE/error class, transaction correlation, event/receipt IDs and reconciliation evidence. Never record secrets, raw credentials or sensitive payloads.
- Every P0 test must PASS on both PG16 and PG17. One-major-only success is failure. P1 must pass before broad rollout. Tests must run against the exact implementation HEAD proposed for approval; old CI/hosted results do not transfer to a new SHA.
- Publish separate test reports; this plan records no test as executed or passed.

### 8.1 Global P0 acceptance gates

1. Zero cross-Tenant identity, membership, receipt, audit, Outbox claim, delivery or result disclosure.
2. Identity bridge is exact, unique, revocable and credential-free.
3. Lifecycle mutation and fence/membership version are atomic under the selected topology protocol; otherwise affected scope remains non-admitting.
4. Domain mutation + operation + receipt + audit + Outbox are atomic in the TC command transaction.
5. Same idempotency key cannot create a second committed business operation.
6. Stale lease owner cannot renew, ack, retry or mutate delivery state.
7. Unknown COMMIT/provider outcome never becomes blind retry or fabricated success.
8. Process restart/SIGKILL cannot lose committed receipt or event.
9. Old/new Outbox compatibility and rollback behavior are proven.
10. All relevant P0 fault tests pass on PostgreSQL 16 and 17; exact-head CI and hosted evidence are available before release approval.

## 9. Owner decisions required before implementation authorization

The following decisions must be recorded explicitly. Defaults below are recommendations, not decisions already made.

| Decision | Recommended default | Approver(s) | If not approved |
|---|---|---|---|
| D1 Authentication/identity authority | W-3 authenticates; TC uses credential-free mapped principal | Product/system + Security | R1 remains blocked |
| D2 TC credential schema | Dedicated external principal; otherwise explicit external-only mode with nullable verifier and strict guard | Security + TC owner + DBA | No TC identity provisioning |
| D3 Bridge lifecycle/retention | Immutable source IDs, unique mappings, revocation and quarantine; no automatic reassignment | Identity owner + Security | No mapping activation |
| D4 Physical topology | Prove same DB per environment before same-transaction design; otherwise approve fail-closed cross-DB protocol | Infrastructure + DBA + Security | No atomicity claim or command admission |
| D5 Canonical entity authority | W-3 lifecycle/membership authority; TC fence is mirror; TC owns command ledger | Product/system + domain owners | R4 remains blocked |
| D6 Workspace generation and membership semantics | Monotonic generation/version on all security-relevant changes | W-3/TC + Security | No Workspace admission |
| D7 Outbox compatibility model | Additive metadata/state table; keep legacy status values until contract phase | TC owner + DBA + SRE | No new status writes/worker |
| D8 Provider idempotency/reconciliation | Stable event ID; unknown outcomes held pending proof | Integration + domain owner | No automatic retry for ambiguous outcome |
| D9 Worker operation/rollback authority | Paused deployment first; named SRE owner; replay requires audited approval | SRE + release owner | Worker remains disabled |
| D10 Scope, branch and environment | Explicit branch/ref, command/entity allowlist, DDL/test/CI/deploy permissions and rollback owner | Product/system owner | No implementation task |

### 9.1 Separate implementation authorization request

After this plan is reviewed and the decisions above are approved, request a separate written authorization that names:
- exact target branch/ref (never `main` by implication);
- approved implementation stages and exact command/entity scope;
- migration/DDL owner and permitted database environments;
- permission boundaries for source, migrations, tests, CI and deployment;
- whether hosted environment access is allowed;
- test matrix and required evidence;
- rollback/pause authority and named operational owner.

Approval of this plan, a comment such as “looks good,” or prior documentation-only instructions does not itself authorize implementation. No implementation request is made or inferred in this report.

## 10. Final disposition

- R1 — **OPEN / BLOCKER**; proposed credential-free identity bridge and PG16/PG17 fault suite defined, not implemented.
- R2 — **OPEN / BLOCKER**; additive compatibility-first Outbox and worker plan defined, no worker or migration authorized.
- R3 — **OPEN / BLOCKER**; legacy writer gaps identified, but external writer inventory and physical topology remain unverified.
- R4 — **OPEN / BLOCKER**; proposed authority and composite integrity contract defined, owner sign-off and implementation evidence pending.
- Physical W-3/TC topology — **UNVERIFIED** until independently evidenced per environment.
- AUDIT-008 / AUDIT-009 — **OPEN**.
- Customer-data admission — **NO-GO**.
- S2-01B implementation — **NOT STARTED / NOT AUTHORIZED**.

**Change boundary for this report:** one new Markdown planning artifact on `Coordination`; no source code, DDL, migrations, tests, CI, database, deployment, `main`, CORE branch or Issue #174 changes.


## SaaS scale clarification — platform governance vs. tenant operations (2026-12-31)

This clarification is normative for interpreting this document and the S2-01B workstream.

**Core principle: the platform must scale customer management automatically; it must not require manual human approval for every new Tenant, Workspace, or end user.** The SaaS customer population is open-ended. A finite list of named customer contacts, deputies, communication channels, or per-customer approval deadlines is neither a prerequisite for platform architecture nor a scalable operating model.

### Two separate governance planes

1. **Platform-level governance (finite, internal):** D1–D10 are decisions about the platform's global identity, tenancy, security, database, Outbox, provider-delivery, rollout and operational contracts. They are reviewed by the accountable internal platform roles named in this document. Such decisions are made at platform/design/policy boundaries, not repeated for each customer. Named owners, reviewers, evidence and approvals in R5–R7 refer only to these internal platform responsibilities.
2. **Tenant-level operations (open-ended, automated):** ordinary Tenant/Workspace/user lifecycle is executed by product workflows and machine-enforced policy. The platform must support idempotent provisioning, tenant isolation, delegated Tenant administration, membership/role changes, revocation, audit, reconciliation and safe retries without a central human approval per customer or user. Tenant administrators manage their own authorized users and workspaces within platform-defined limits and permissions.

### Required architectural behavior

- Tenant signup/provisioning and Workspace/user onboarding follow a versioned, deterministic policy and idempotent workflow; retries and ambiguous outcomes reconcile against durable state rather than create duplicates.
- Authorization is enforced from canonical identity, Tenant/Workspace ownership, membership and lifecycle state. Customer-supplied identifiers or client-side assertions never grant authority.
- Delegated Tenant administrators may perform only explicitly authorized tenant-scoped actions. Platform operators retain separate, narrowly scoped, audited break-glass capabilities; routine customer administration must not depend on them.
- Suspension, revocation, role downgrade and deletion propagate through the established fencing/reconciliation contract. If authoritative state is stale, ambiguous or unavailable, affected operations fail closed; this is an automated safety gate, not a request for manual approval for every customer.
- Human approval is reserved for platform-wide policy/architecture decisions, exceptional risk or support interventions, and explicitly controlled production rollout/enablement gates. It is not a per-Tenant onboarding prerequisite.
- Capacity, quotas, abuse controls, billing state and compliance gates, where applicable, are evaluated by explicit platform policy and automated controls; any exception path must be narrow, auditable and separately authorized.

### Interpretation of D1–D10 and R5–R7

D1–D10 remain platform-level owner decisions. R5 records their internal decision status; R6 packages those internal decisions for governance review; R7 tracks internal platform decision delivery/response only. R5–R7 must not be used to create or maintain a roster of every customer's users, tenant administrators, deputies or communication channels, and must not imply manual approval of each customer lifecycle event. Any references to named owners, deputies, channels or deadlines apply only to internal platform governance roles and only where governance actually requires them.

This clarification does not fabricate owner approvals, close R1–R4, prove production topology, authorize implementation, change customer-data admission, or waive required security/DBA/Infrastructure evidence. Existing technical blockers and approval gates remain unchanged except that per-customer human approval is explicitly not a platform requirement.
