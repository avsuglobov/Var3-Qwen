# W-4 — Legacy AI execution and SaaS entitlement boundary review

**Review date:** 2026-12-25  
**Branch:** `saas/w4-product-foundation`  
**Scope:** authenticated AI routes, legacy workspace quotas, SaaS subscription/entitlement contract, raw usage recording.

## Executive finding

**A durable SaaS subscription entitlement is not currently a prerequisite for every AI provider invocation.** Tenant-facing AI routes generally pass `guardTenantApi`, which verifies an authenticated session and active Tenant/Workspace membership/mapping. It does not evaluate a published SaaS plan version or active SaaS subscription.

This is a material monetization boundary gap. It is not evidence that registration creates a subscription: registration and activation do not write subscription/payment/quota records. Rather, an activated Tenant with a valid Workspace can reach legacy AI routes even when the SaaS subscription is absent, unless another legacy quota/configuration check happens to deny the call.

## Execution paths inspected

### 1. AI employee reply / document summary

- `POST /api/ai/reply` and `POST /api/ai/doc-summary` use `guardTenantApi`.
- `aiReply` delegates provider execution to `runGateway`.
- `runGateway` calls `tariffEnforced()` before provider invocation in normal runtime.
- `tariffEnforced()` reads `WorkspaceInfo.plan` via `planOf()`; an absent/unknown Workspace plan maps to legacy `free`.
- Usage is accumulated in local per-Workspace JSON files and the gateway also attempts to persist raw Tenant-attributed provider usage.
- This is legacy Workspace quota enforcement, not the SaaS entitlement evaluator. It does not prove a published plan version or active SaaS subscription.

### 2. Mail and Telegram AI actions

- `POST /api/mail/[id]/ai` and `POST /api/telegram/[id]/ai` use `guardTenantApi`.
- `mailAi` and `tgAi` read the legacy `ai` provider configuration and call `provider.complete()` directly.
- These paths do not call `runGateway`, `tariffEnforced()`, or `recordAiProviderUsage()`.
- Their provider calls therefore bypass the legacy gateway daily quota and the SaaS raw-usage recorder.

### 3. Speech-to-text

- `POST /api/ai/transcribe` uses `guardTenantApi`, then calls the configured provider's `transcribe()` directly.
- It attempts to record raw Tenant-attributed usage after the provider call, but that record is observational only; it is not a pre-call entitlement gate or credit reservation.
- Recording failure is logged and does not undo an already completed provider invocation.

### 4. Provider connectivity check

- `POST /api/ai/check` is an admin-only diagnostic ping and calls the provider directly.
- It should remain classified as a diagnostic operation, not customer AI consumption, but it can still incur provider-side cost. Its authorization and audit/operational classification should remain explicit.

## SaaS entitlement contract

`web/lib/server/saas/entitlements.ts` is a pure evaluator. It correctly denies missing/inactive subscriptions, unpublished plan versions, missing/malformed entitlements, and exceeded limits. However, the reviewed runtime paths do not load a durable SaaS subscription/plan snapshot and invoke this evaluator before all provider calls.

The AI Transaction Manager contract is not an operational reserve/settle adapter. The raw usage recorder writes usage rows with `creditConversion: "not_configured"`; it does not debit credits. The legacy `workspaces.plan='free'` column and local JSON counters are not a substitute for SaaS plan publication, subscription activation, or credit accounting.

## Disposition

- **Automatic subscription creation:** not present in Tenant registration, Tenant activation, or first Workspace provisioning.
- **Automatic SaaS AI credit debit:** not present in raw usage recording.
- **SaaS entitlement enforcement before every AI provider call:** not established; gap confirmed.
- **Legacy gateway quota:** applies to AI employee reply/document-summary path, but it is Workspace-plan/local-file based.
- **Mail/Telegram AI and STT:** direct provider paths bypass the legacy gateway quota; STT only records raw usage after execution.
- **Diagnostic provider ping:** separate non-customer-usage operation, but may consume provider resources.

No tariff values, free allowance, paid usage rules, or entitlement bypass were invented in this review. OAD-03 remains owner-controlled. Before enabling monetized SaaS AI execution, implement a durable server-side entitlement read and fail-closed preflight for every provider path, followed by a transactional reserve/settle adapter. Mail/Telegram and STT must either route through a shared metered gateway or receive equivalent enforcement and usage accounting. Provider diagnostics require a separately defined operational allowance and audit trail.

**No AI route behavior was changed in this review.** Doing so safely requires the approved OAD-03 policy and a live, owner-approved SaaS entitlement/transaction adapter; the current pure evaluator and raw usage table do not provide that runtime boundary.
