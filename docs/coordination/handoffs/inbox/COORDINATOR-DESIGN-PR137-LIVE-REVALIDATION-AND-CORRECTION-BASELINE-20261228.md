# DESIGN — PR #137 live revalidation and correction baseline

**Дата:** 2026-12-28 (UTC+07)  
**Тип:** coordinator handoff / correction preparation  
**Статус:** CORRECTIONS REQUIRED — current PR head has failing Shell/Operations/UI regression jobs; full audit still running  
**Repository:** avsuglobov/Var3-Qwen

## 1. Authoritative live refs

| Ref | Live value | Meaning |
|---|---|---|
| PR #137 | OPEN, not merged, non-draft | UI-002 candidate |
| Head branch | `design/UI-002-skip-link-focus` | Existing DESIGN branch; preserve history |
| Current PR head | `69f36b53c4be3ec4f402306139164c3c30d4264a` | Use this SHA, not older handoff SHA `400b05fc...` |
| Base | `main` at `bf9391cc7f2c772fd0f2587098a0793fb3f18394` | Current PR base metadata |
| CI push run | `52207007486` | FAILURE |
| UI Audit full run | `52207007546` | IN PROGRESS at last observation |
| DESIGN integration branch | `design/UI-002-skip-link-focus` | No merge to main authorized |

Previous DESIGN handoffs reference PR head `400b05fc...` and are stale for current code state. This handoff supersedes their live-ref and CI-status fields; preserve their historical diagnosis where still applicable.

## 2. Current hosted CI evidence on 69f36b53...

Run `52207007486`:
- UI Shell E2E (isolated file store) — FAIL.
- Security E2E Rr4 — PASS.
- Security E2E Rr4b — PASS.
- Security E2E Rr5 — PASS.
- Quality/full Vitest/typecheck/lint/colors/AI eval/production build — PASS.
- W-4 entitlement PG16 — PASS.
- W-4 entitlement PG17 — PASS.
- UI Operations E2E — FAIL.
- Complete UI E2E regression suite (remaining suites) — FAIL.
- Required UI + Security aggregate gate — FAIL.

### Shell failures (job 161442446260)

The raw log contains:
- Font assertion reports all requested WOFF2 responses as HTTP **304** (not 200): `inter-cyrillic`, `source-serif-4-latin`, `inter-latin`, `source-serif-4-cyrillic`, `geist-mono-latin`, `geist-mono-cyrillic`.
- A subsequent Playwright `locator.click` timed out after 30 seconds.

Do not blindly change the assertion from 200 to “any success” or disable the font check. HTTP 304 is a cache revalidation response, not proof of a missing font. Inspect browser cache behavior, response bodies/FontFace state, actual computed family and Cyrillic glyph rendering. Make the test validate the intended loaded-font behavior deterministically in a fresh browser context. Identify the exact locator and UI state behind the click timeout from the complete trace and screenshots.

### Operations failure (job 161442446540)

- Operations E2E failed at `page.waitForFunction` timeout after 30 seconds.
- Inspect the exact awaited condition, API/network responses, page console, fixture readiness and artifact trace; do not increase timeout without a causal explanation.

### Remaining UI regression failures (job 161442446662)

Observed failures include:
- `e2e:clean-start`: AI reply without provider expected 503 “в разработке” but assertion failed.
- `e2e:api`: webhook acceptance cases (valid/invalid secret, malformed payload/unknown ID, notification event, PATCH enable/disable and disabled-hook 409) failed.
- `e2e:overview`: locator.innerText timeout.
- `e2e:agents`: knowledge-base mode/source/indexing assertion and selector timeout.
- `e2e:dialogs`: WCAG AA contrast, no-provider AI response/vision error assertions and selector timeout.
- `e2e:docs`: page.waitForFunction timeout.
- `e2e:system`: key-dialog padding assertion (expected 20px, observed 0px) and locator.textContent timeout.

These failures span distinct product/UI/API contracts. Classify each as product defect, stale test expectation, nondeterministic fixture, environment/setup issue, or cross-suite contamination before editing. Preserve all test coverage and report each root cause separately.

## 3. Full UI Audit

Run `52207007546` was still running when inspected:
- Workflow YAML validation and actionlint — PASS.
- Full audit build, P1a, P1b, P2, P3, P4, P5 — completed SUCCESS through P5 execution.
- P5 checkpoint — IN PROGRESS.
- Keyboard/dialog/menu/mobile accessibility regressions — pending.
- Postprocessing, findings summary and audit artifacts — pending.

Do not call the full audit PASS until the run completes and the final findings/artifacts are fetched and inspected. If this run has since completed, re-fetch it and update this handoff with the final conclusion and artifact identifiers.

## 4. Required corrections — DESIGN

1. Re-fetch PR #137 metadata, branch HEAD, current workflow runs, job conclusions and the full-audit run before editing.
2. Preserve PR #137 history; no reset, rebase, force-push or commit deletion.
3. Fix the Shell font assertion by validating real font loading/rendering under cache revalidation, not by accepting arbitrary status codes or weakening the check.
4. Diagnose the Shell locator click timeout from trace/screenshot/network evidence; stabilize only the fixture/state transition that is proven to be nondeterministic.
5. Diagnose Operations waitForFunction timeout from its exact predicate, API responses and browser trace; do not merely extend timeout.
6. Investigate every failed suite in the complete UI regression job individually; do not batch unrelated failures into one speculative product patch.
7. For webhook E2E, verify actual route contract, Tenant/Workspace context, secret validation, event emission, idempotency and enable/disable semantics against current source and test fixture. Do not change backend semantics solely to satisfy stale UI expectations.
8. For clean-start AI 503 and dialogs/vision expectations, check the documented no-provider behavior and use deterministic provider absence; no live provider calls or paid AI use.
9. For knowledge-base and docs selectors/timeouts, establish isolated synthetic fixtures and wait for exact IDs/state rather than fixed sleeps or shared persistent data.
10. For WCAG contrast and key-dialog padding, inspect computed styles and theme tokens in both themes and relevant viewport states; correct CSS or assertion only after proving which side violates the accepted design contract.
11. Run the entire UI suite, Shell, Operations, Security R4/R4b/R5, quality, PG16/PG17, and full UI Audit on the final exact SHA. A green subset is not a green PR.
12. Complete the pending keyboard/dialog/menu/mobile accessibility checks and inspect screenshots/traces/artifacts. Manual screen-reader/forced-colors/zoom acceptance must be explicitly marked NOT RUN unless actual reviewer evidence is supplied.
13. Confirm the aggregate gate fails closed on every mandatory failure or skipped job and succeeds only when all required jobs pass.
14. Publish a new evidence handoff with exact final SHA, run/job IDs, per-suite totals, artifacts and explicit residual risks.

## 5. Branch and governance rules

- Continue on the existing `design/UI-002-skip-link-focus` branch; do not create another long-lived DESIGN branch.
- PR #137 currently targets `main`. Do not merge or retarget it without owner approval.
- No product release, deployment, production data access, secrets/settings/ruleset changes.
- Keep UI-002 acceptance distinct from tenant isolation/security acceptance.
- A successful R4/R4b/R5 run is positive security evidence for this exact PR head, but does not close AUDIT-008/009 or prove Tenant Isolation.
- Do not use the running full-audit workflow as a reason to ignore failing Shell, Operations or UI regression suites.

## 6. Existing handoffs to read

- `DESIGN-PR137-GITHUB-ACTIONS-END-TO-END-TEST-AND-REMEDIATION-HANDOFF-20261228.md` — prior baseline on older head.
- `DESIGN-PR137-END-TO-END-REMEDIATION-AND-ALL-TESTS-PASS-HANDOFF-20261228.md` — prior blocked execution report; its blocker must be refreshed against hosted Actions evidence.
- `DESIGN-PR137-LIVE-FORENSIC-REVALIDATION-HANDOFF-20261228.md` — detailed historic failure analysis on older head.
- `DESIGN-PR137-GITHUB-ACTIONS-END-TO-END-TEST-AND-REMEDIATION-120-STAGES-20261228.md` — prior execution plan; reconcile all statuses with the current run IDs above.

## 7. Evidence links

- [PR #137](https://github.com/avsuglobov/Var3-Qwen/pull/137)
- [Current CI push run](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52207007486)
- [Full UI Audit run](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52207007546)
- [DESIGN branch](https://github.com/avsuglobov/Var3-Qwen/tree/design/UI-002-skip-link-focus)

**Coordinator conclusion:** the old PR #137 failure narrative must be updated: Security R4/R4b/R5 now run independently and pass, while Shell, Operations and the remaining UI regression suite still fail on the current head. The full audit has progressed through P5 but had not completed its checkpoint/accessibility/postprocessing at the last live read. PR #137 remains NOT READY TO MERGE until all required UI jobs and the complete audit finish successfully on one exact final SHA.
