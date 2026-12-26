# UI ↔ CORE compatibility checkpoint — 2026-12-26

## Scope and exact source revisions

- UI working branch: `UI-frontend`
- UI code change before this report: `d270764487543e0277fc3890031a2d281a02428b`
- CORE compatibility target: `saas/w4-product-foundation`
- CORE HEAD reviewed: `eb30caf172e54431aef87a6b3a2a590ced581745`
- Coordination HEAD reviewed: `e77522f4a7cb607f224728f38be72f48ef97005c`
- CORE sync report: `docs/waves/w-4-saas-product-foundation/W4_CORE_UI_INITIAL_SYNC_20261226.md`, blob `b17747c970fe2343e696dcb349aed8f510b2dcc9`
- CORE delta from previously reviewed `f52d74bc3d7ed088dbb74e17dba83722e16c8915`: exactly two added files, `AGENTS.md` and the CORE↔UI initial sync report; no API/runtime/frontend files changed in that two-commit delta.

The owner-approved decision recorded in Coordination supersedes the older sequencing wording in the CORE sync report: UI may continue independent development and branch-level compatibility checks against the exact CORE branch SHA. This does not make the CORE-only contracts available in `main`, does not make the current UI branch a stacked branch, and is not production acceptance.

## UI-CORE-003 — implemented compatibility subset

CORE's current exported canonical `ApiErrorCode` union and mapping in `web/lib/api/types.ts` / `web/lib/server/store.ts` include:

- `validation` → 400
- `not_found` → 404
- `duplicate` → 409
- `forbidden` → 403
- `conflict` → 409
- `unavailable` → 503
- `invalid_import` → 422
- `rate_limit` → 429

The UI adapter previously lacked `forbidden` and `conflict`; an explicit CORE response with `forbidden` was therefore downgraded to the generic status fallback. The UI change now:

1. Adds the confirmed `forbidden` and `conflict` members to `ApiErrorCode`.
2. Adds the confirmed `forbidden: 403` mapping.
3. Accepts an explicit `conflict` body code through the same known-code guard.
4. Preserves legacy 409-without-known-body-code fallback as `duplicate`, matching CORE.

Changed files:
- `web/lib/api/types.ts`
- `web/lib/api/rest-adapter.ts`

No tests were edited. No automatic retry behavior was added.

## Remaining UI-CORE-003 boundary

CORE's sync report explicitly identifies endpoint-specific raw codes outside the canonical union, including `authentication_required`, `tenant_context_required`, `active_tenant_admin_required`, `first_workspace_conflict`, `tenant_not_pending`, and `platform_operator_required`.

These are not added to the UI union because CORE has not supplied a complete endpoint/error inventory with stable HTTP mapping, safe message/detail and retry guidance. The UI-CORE-003 request therefore remains OPEN for the full contract inventory. Unknown codes continue to use the existing safe status fallback; mutation requests are not automatically retried after ambiguous outcomes.

## Other CORE responses and dependencies

| Request | CORE response at `eb30caf172e54431aef87a6b3a2a590ced581745` | UI disposition |
|---|---|---|
| UI-CORE-001 | Lifecycle/capability projection is justified but not implemented | Open; retain truthful unresolved Workspace states; do not infer capabilities |
| UI-CORE-002 | No operator-authorized pending-Tenant list endpoint found | Open; no queue built from manual IDs or browser data |
| UI-CORE-003 | Canonical union confirmed; raw endpoint codes/retry contract incomplete | Partial UI compatibility change; request remains open |
| UI-CORE-004 | Direct SQL synthetic identity fixture rejected; safe isolated flow needs owner approval | Blocked; no fake identities or auth bypass |
| UI-CORE-005 | CORE report contains older sequencing uncertainty | Superseded by owner decision CD-008 in Coordination: CORE branch is the authorized compatibility target for independent UI work until PR #127 merge; no merge/rebase/PR changes authorized |

## Verification evidence and limitations

- UI W-4 static acceptance run `51902806827`: SUCCESS on pre-change UI HEAD `3b38ab4a733f1a16b05a993ea1788e81634e8ee7`. This is not evidence for the later code change.
- CORE W-4 TC/TX PostgreSQL PG16/PG17 run `51902810897`: SUCCESS on CORE HEAD `eb30caf172e54431aef87a6b3a2a590ced581745`. This validates that workflow's disposable PostgreSQL scope, not UI behavior.
- UI W-4 static acceptance run `51903731833` was queued on code HEAD `d270764487543e0277fc3890031a2d281a02428b`; run `51903796785` was queued on report HEAD `324a4d524f2086d565c91bf9a72fae346301420d`. Both were still queued at the time of this report update; no PASS is claimed until they complete.
- This session has no GitHub Actions workflow-dispatch or shell-execution action. TypeScript, lint, Vitest and build have not yet been confirmed on the changed UI SHA; no PASS is claimed.
- Existing tests were not modified, removed, skipped or weakened.
- Manual responsive/device and VoiceOver/NVDA checks remain outstanding.

## Safety and branch boundaries

- Only UI frontend API types/adapter and this audit report were changed in `UI-frontend`.
- CORE, Coordination and `main` were not changed by this UI work.
- PR #127 was not changed and remains Draft/open/unmerged at the time of this checkpoint.
- No branch merge, rebase, cherry-pick or PR creation was performed.
- CORE compatibility is branch-level only; it is not production readiness or completed integration.

## Next sequence

1. Obtain a real CI/static acceptance run for the changed UI HEAD and inspect exact jobs.
2. Keep UI-CORE-003 open until CORE publishes the complete endpoint/error/retry inventory.
3. Continue the next contract-first UI slice from the W-4 UI register only after verifying its exact DTO and role projection on a freshly recorded CORE SHA.
4. Keep lifecycle onboarding, Platform Operator queue and authenticated Tenant E2E blocked by their outstanding CORE/owner gates.
