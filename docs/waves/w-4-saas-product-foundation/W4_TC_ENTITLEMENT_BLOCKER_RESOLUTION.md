# W-4 — Entitlement projection blocker resolution

**Date:** 2026-12-25  
**Branch:** `saas/w4-product-foundation`  
**Status:** CORE design refinement; no DDL/runtime change; not owner-approved for shared-environment use.

This note records repository evidence and the recommended implementation boundary after reviewing the physical schema design against the current TC security and tenancy decisions.

## 1. Verified repository facts

1. OAD-05 is still open in `docs/architecture/transactional-core-implementation-v1.0.1/OPEN_ARCHITECTURE_DECISIONS.md`. It concerns access to generic system operations with `tenant_id IS NULL`, with alternatives `app.system_op` GUC or a dedicated `aiws_worker` role. W-2 explicitly deferred it; TC-0302 remains gated.
2. The commercial entitlement projection is tenant-bound, not a null-tenant scheduler operation. Therefore it must not introduce `app.system_op`, grant generic system-operation access, or claim OAD-05 is resolved.
3. OAD-01 / Workspace→Tenant mapping remains owner-unapproved. The owner roadmap and W-3.1 status explicitly retain this as a gate. The existence of UUID columns or a resolver implementation is not proof of an approved commercial-Tenant-to-TC-Tenant identity.
4. TC-0108 applies FORCE RLS and tenant membership policies to ordinary application access. `aiws_app` is not a suitable cross-Tenant relay principal. TC-0108 must remain byte-identical.
5. The current commercial subscription model has immutable plan terms; no approved in-place plan-change transition was found. The plan-change event must remain disabled until a replacement-generation transition is specified and approved.

## 2. Recommended service identity — do not couple to OAD-05

Use a dedicated entitlement ingestion boundary, separate from ordinary user TAC and from generic null-tenant worker operations:

- LOGIN role: `aiws_entitlement_relay`; no membership in `aiws_app`, `aiws_migrator`, `aiws_rls_helper`, or any BYPASSRLS role.
- NOLOGIN functional role: `aiws_entitlement_owner`; owns only narrowly scoped entitlement SECURITY DEFINER functions and has only the minimum table privileges needed for those functions.
- Relay receives EXECUTE only on versioned functions for ordered event apply, source freshness confirmation, and emergency deny. No direct SELECT/INSERT/UPDATE/DELETE on entitlement tables, generic inbox, actor key tables, subscriptions, reservations, or ledgers.
- Every call authenticates a signed canonical envelope before trusting tenant/event fields. Use a dedicated commercial-service signing identity and key lifecycle; do not reuse user TAC keys or accept caller-controlled identity GUCs as authentication.
- SECURITY DEFINER functions set a fixed safe search_path, reject PUBLIC execution, validate schema/type/version/digest/signature/replay before mutation, and operate only on the tenant named by the authenticated envelope.
- The function's database privileges and RLS policy must be tested with FORCE RLS enabled. No BYPASSRLS exception is permitted. If a safe tenant-bound policy cannot be demonstrated, do not implement the role/function shortcut; keep ingestion blocked.

This is a dedicated tenant-scoped service contract. It does not resolve or modify OAD-05 / TC-0302.

## 3. Commercial-to-TC identity gate

Do not infer UUID equality. Before any non-disposable activation, require an owner-approved immutable mapping artifact with:

- commercial tenant UUID;
- canonical TC tenant UUID;
- mapping version and approval/evidence digest;
- effective timestamp and status;
- uniqueness preventing one commercial tenant from mapping to multiple active TC tenants and preventing unauthorized many-to-one mapping;
- append-only change history and explicit revocation/replacement semantics.

The relay must resolve only an active approved mapping. Missing, duplicate, revoked, ambiguous, or stale mapping fails closed. Disposable tests may use synthetic mappings but must label them synthetic and must not be used as evidence of production identity parity.

## 4. Freshness confirmation protocol

Use a source-issued signed watermark, independent of relay clock:

- source identity and key ID;
- monotonic per-Tenant watermark sequence;
- canonical Tenant/subscription generation;
- source-confirmed timestamp;
- payload digest and signature;
- unique confirmation ID.

TC accepts only a valid signature from an active source key, strictly increasing watermark, matching current subscription generation, non-future timestamp within an explicitly configured clock-skew bound, and no unresolved gap/conflict/quarantine. The lease deadline is `min(source_confirmed_at + 60 seconds, received_at + 60 seconds)`; admission requires `now < freshness_deadline`. Relay-generated timestamps never refresh a positive lease.

## 5. Emergency deny protocol

Use a separately provisioned signer/key namespace and separate narrow function/transport from ordered relay:

- signed deny envelope contains event ID, Tenant mapping identity, subscription ID, active generation, strictly increasing revocation generation, reason code, source timestamp and digest;
- key ID, signature, nonce/replay identity and durable receipt are validated;
- duplicate same ID+digest is idempotent; same ID with changed digest or generation conflict is quarantined;
- only INSERT/monotonic deny advancement is exposed; there is no clear/grant/lease extension API;
- emergency deny commits a TC audit record and invalidates positive projection in the same transaction;
- key rotation/revocation is independently auditable; loss of emergency transport is monitored and cannot be reported as successful delivery.

A later reactivation must come through a separately approved, newer ordered lifecycle generation; the emergency channel itself cannot restore access.

## 6. Plan-change event disposition

Keep `commercial.subscription.plan_changed.v1` disabled. Current subscription plan terms are immutable. Enable only after an approved source transition defines whether plan change creates a replacement subscription generation or a separately versioned approved transition, including ordering against cancellation and replay.

## 7. Implementation gate

The following can be implemented and tested in disposable PG16/PG17 using synthetic tenants and keys: additive source outbox schema, delivery lease, TC entitlement tables, narrowly scoped ingestion functions, replay/quarantine, freshness watermark, deny-only emergency path, RLS/GRANT tests, and source/TC atomicity.

The following remain hard gates before shared-environment activation: owner-approved commercial↔TC Tenant mapping; approval of the service-principal trust contract and signing-key operations; plan-change semantics; migration/rollback/retention review. OAD-05 remains independently open and untouched.

No API/UI contract is changed by this design note. No UI handoff is required. No migration is applied, no provider is called, and no billing/charge path is enabled.
