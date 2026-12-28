# DESIGN — PR #137 residual browser acceptance and accessibility closeout (120 stages)

**Task ID:** DESIGN-PR137-RESIDUAL-BROWSER-ACCEPTANCE-20261229  
**Repository:** `avsuglobov/Var3-Qwen`  
**Role:** Z.ai DESIGN — UI/UX, browser E2E, accessibility, DESIGN-owned test fixtures and evidence.  
**Target branch:** `design/UI-002-skip-link-focus` (existing branch only).  
**PR:** #137, base `main`.  
**Baseline main SHA:** `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`.  
**Baseline DESIGN HEAD:** `70ccf1a67b913b2bb708d414510b6dc44074de92`.  
**Current baseline evidence:** CORE handoff `docs/coordination/handoffs/inbox/CORE-W1-DESIGN-INTEGRATION-PR137-HANDOFF-20261229.md`; DESIGN handoff `docs/coordination/handoffs/inbox/DESIGN-WAVE1-PR137-FINALIZATION-HANDOFF-20261228.md`; PR #137; hosted CI on exact baseline SHA (20/20 check-runs SUCCESS).
**Purpose:** close only the three inherited PostgreSQL-backed browser-acceptance gaps (API-key management UI, public `/pay/<token>` UI, viewer UI journey after approved operator provisioning), and prepare a truthful human accessibility review package. This is a focused residual task, NOT a repeat of Wave 1, not a new general audit and not a merge task.

## Mandatory governance and baseline

1. Read `AGENT_MANDATORY_GATE.md` before analysis or execution.
2. Read current `MASTER_DEVELOPMENT_ROADMAP.md`, `PROJECT_NEXT_STEPS.md`, `BLOCKERS.md`, `DECISIONS.md`, `AGENT_MANDATORY_GATE.md`, `OWNER-AUTH-DECISIONS-001.md`, and the two handoffs named above from live `Coordination`.
3. Read the current PR #137 description, comments, reviews, changed-files list, and exact head/base refs.
4. Re-fetch live `main` and DESIGN branch refs before any write; the SHAs in this prompt are a baseline, not permission to overwrite newer work.
5. Verify the baseline commit comparison and ensure the branch is not behind `main`; if main moved, stop and report rather than syncing it.
6. Verify all required check-runs on the exact current PR head; do not carry the historical 20/20 result onto a newer SHA.
7. Re-read the complete §7–§10 residual ledger of CORE's integration handoff; preserve its PASS/BLOCKED/NOT RUN distinctions.
8. Treat CORE's server-side PG16/PG17 evidence as already supplied; do not rerun or rewrite CORE's Tenant, webhook, auth or migration work.
9. Treat PR #137 as OPEN / NOT MERGED unless live GitHub says otherwise.
10. Publish a concise preflight record in the final handoff with timestamp, exact refs, checks and current PR state.

## Scope and non-negotiable boundaries

11. Work only in existing branch `design/UI-002-skip-link-focus`; do not create another permanent DESIGN branch.
12. Do not create a new PR; keep the existing PR #137.
13. Do not merge, rebase, reset, cherry-pick, force-push, retarget, close or delete the branch or PR.
14. Do not change `main`, `Coordination` shared registers, PR #136, audit branches or CORE branches.
15. Do not edit backend/API route implementations, auth/session logic, Tenant/Workspace resolution, membership, guards, permissions, webhook admission, DB schema or migrations.
16. Preserve `POST /api/auth/users` as Platform Operator-only.
17. Preserve the owner-approved two-level user-management decision: Platform Operator at platform level; Tenant Administrator only inside own Tenant, with tenant-scoped implementation deferred to its own approved CORE wave.
18. Do not invent Tenant/Workspace mappings, role crosswalks, Data Owner identities, operator grants or production fixtures.
19. Use only disposable synthetic PostgreSQL fixtures and the already-approved CORE test recipe; no production, staging, customer or shared database.
20. Do not perform DDL against any shared environment or run production migrations.
21. Do not activate real payments, billing providers, AI providers, external email, webhooks or customer integrations.
22. Do not use real credentials, secrets, payment tokens, customer data or personal data.
23. Do not weaken, skip, quarantine, loosen or delete required tests to obtain green CI.
24. Do not modify required-check names, workflow permissions, trigger semantics or fail-closed aggregate gates.
25. Do not claim manual NVDA/VoiceOver/device review from axe, Playwright or simulated keyboard results.
26. Do not claim AUDIT-008/009, TC-0201–TC-0205, TC-W4-001 or Storage DR closed.
27. If any test requires an unapproved contract or identity, stop that scenario as BLOCKED and explain the missing approval.
28. If a concrete backend contract defect is found, document evidence and hand it to CORE/coordinator; do not patch backend.
29. Make no product-code change unless a reproducible DESIGN-owned UI/test defect is demonstrated and the fix stays strictly within DESIGN ownership.
30. Before every push, re-fetch the branch HEAD and use a normal fast-forward update only; stop on unexpected movement or lease mismatch.

## Workstream A — API-key management browser journey

31. Trace the current API-key UI route, entry point, component tree, client data flow and existing browser tests.
32. Identify the exact API-key lifecycle operations currently supported by the UI; do not assume create/list/reveal/rotate/revoke features exist.
33. Map each UI action to its actual endpoint, HTTP method, request DTO, response DTO and documented error states.
34. Confirm from current code and owner decisions which principal and active Tenant/Workspace context are required.
35. Confirm the UI does not treat a client-supplied Tenant/Workspace ID as authorization.
36. Confirm unauthorized and missing-context states remain fail-closed.
37. Reuse only the approved disposable PostgreSQL fixture and test identity from the CORE W1 acceptance recipe.
38. Run the journey against disposable PostgreSQL 16 using real HTTP and a real browser.
39. Run the journey against disposable PostgreSQL 17 using real HTTP and a real browser.
40. Record exact setup, fixture provenance, schema/migration version and cleanup guarantees.
41. Verify an authorized principal can reach the API-key screen in the intended Tenant/Workspace.
42. Verify initial loading and empty states are understandable and accessible.
43. Verify the actual supported list/read behavior without exposing raw secret material.
44. Verify creation only if the current API contract and UI support it; capture the one-time-secret behavior safely using synthetic values.
45. Verify secret values are not persisted in browser logs, URLs, telemetry, screenshots or handoff artifacts.
46. Verify masking and copy/reveal behavior only where explicitly supported by the current contract.
47. Verify update/rotation only if supported by the actual API contract; otherwise record NOT APPLICABLE with source evidence.
48. Verify revocation/deletion only if supported; otherwise record NOT APPLICABLE with source evidence.
49. Verify stale, invalid and already-revoked key states with deterministic synthetic fixtures.
50. Verify loading, empty, success and error UI states without fixed sleeps.
51. Verify network failure and server 5xx behavior do not display false success.
52. Verify double-submit and rapid repeated clicks do not create duplicate keys or ambiguous UI state.
53. Verify browser back/forward navigation does not reveal stale secret material.
54. Verify keyboard-only operation of the full supported API-key journey.
55. Verify focus order, accessible names, labels, descriptions and focus restoration for dialogs.
56. Verify responsive behavior at mobile, tablet and desktop viewports.
57. Verify light and dark themes for all API-key states.
58. Verify no cross-Tenant key list/read/mutation is possible using approved synthetic Tenant A/B fixtures.
59. Verify Tenant B cannot infer Tenant A key identifiers, names, counts or secret metadata.
60. Save exact browser traces, sanitized screenshots and request/response evidence with secrets redacted.

## Workstream B — public payment page browser journey

61. Trace the public `/pay/<token>` page and its current supported claim/status flow from UI to API.
62. Read the relevant route, UI components, API DTOs and CORE integration handoff before designing assertions.
63. Do not assume that a live payment provider or actual money transfer is implemented or authorized.
64. Use only a synthetic disposable payment token generated by the approved test fixture.
65. Run the browser journey against disposable PostgreSQL 16 with real HTTP.
66. Run the browser journey against disposable PostgreSQL 17 with real HTTP.
67. Record how the token is generated, scoped, expired and cleaned up without exposing it in artifacts.
68. Verify a valid synthetic token displays only the fields the current contract authorizes.
69. Verify amount, currency, purpose, recipient/requisites only when these fields exist in the actual DTO and are safe for the test fixture.
70. Verify invalid, unknown, expired and malformed tokens fail closed without leaking record existence or sensitive fields.
71. Verify Tenant A token cannot display Tenant B payment data and vice versa.
72. Verify the public page does not require or accidentally inherit an unrelated authenticated browser session.
73. Verify claim/acknowledgement behavior exactly as implemented; distinguish claim from payment settlement.
74. Verify the owner-side claimed-to-paid confirmation only through the supported existing API/collection contract, using synthetic data.
75. Verify repeated claim requests are idempotent or produce the documented conflict response; do not invent expected status codes.
76. Verify refresh/back/forward behavior does not duplicate claims or expose stale payment state.
77. Verify the UI never states that money was transferred or payment settled unless the server contract confirms that state.
78. Verify loading, unavailable, expired, claimed and error states from actual supported behavior.
79. Verify keyboard operation, accessible labels, focus order and responsive layout.
80. Verify light/dark theme behavior and text contrast on the public payment page.
81. Verify no token appears in analytics, console output, screenshots, trace filenames or handoff prose.
82. Verify no real payment provider, external redirect, email or webhook is invoked.
83. Verify server errors do not disclose SQL, internal identifiers, secrets or stack traces.
84. Verify the browser page remains safe when opened in a clean context and in a context with an unrelated logged-in user.
85. Record exact PG16/PG17 runs, synthetic fixture IDs (non-secret), sanitized artifacts and residual contract gaps.

## Workstream C — viewer journey after operator provisioning

86. Read the approved CORE W1 stage-18 evidence and owner decision OAD-001 before testing.
87. Preserve the exact authorization distinction: anonymous denied; ordinary Tenant admin denied from platform-level `/api/auth/users`; authorized Platform Operator may provision; revoked grant immediately denies.
88. Do not create or mint a Platform Operator grant outside the approved disposable test fixture.
89. Do not broaden `/api/auth/users` to Tenant Administrator.
90. Use the approved synthetic operator grant only in disposable PostgreSQL.
91. Run the browser journey against disposable PostgreSQL 16 with real HTTP.
92. Run the browser journey against disposable PostgreSQL 17 with real HTTP.
93. Verify the intended operator provisioning action and resulting synthetic viewer account using supported UI paths where available.
94. Verify a normal Tenant administrator cannot access platform-level user provisioning UI or actions.
95. Verify the viewer can authenticate only through the supported login/session flow.
96. Verify the viewer sees only the intended Tenant/Workspace after approved membership selection.
97. Verify no cross-Tenant or cross-Workspace data is visible to the viewer.
98. Verify viewer read-only behavior for each relevant screen and route in scope.
99. Verify hidden UI controls are not treated as the security boundary; direct HTTP denial must remain in force.
100. Verify viewer cannot invoke create/update/delete/admin actions through direct navigation or crafted browser requests.
101. Verify missing membership, revoked membership and revoked operator grant produce the documented fail-closed result.
102. Verify logout and session expiry do not leave protected viewer data accessible through browser history or cached UI.
103. Verify keyboard navigation and screen-reader semantics for viewer navigation and read-only state.
104. Verify responsive layout and both themes for viewer pages.
105. If no approved browser provisioning UI exists, mark the UI provisioning step NOT APPLICABLE and test only the supported viewer login/read-only journey; do not invent a new UI.
106. If a viewer cannot be safely provisioned with the existing approved fixture, stop BLOCKED and provide exact missing fixture/contract detail.
107. Preserve all CORE security and Tenant-fencing contracts; any mismatch is a handoff, not a DESIGN-side backend patch.
108. Record PG16 and PG17 evidence separately with exact run IDs and tested SHA.
109. Capture sanitized traces/screenshots demonstrating both allowed viewer reads and denied privileged actions.
110. Confirm all disposable accounts, sessions, tokens and fixtures are cleaned up.

## Workstream D — keyboard/accessibility and human review package

111. Re-run the existing automated Full UI Audit and accessibility workflow on the final candidate SHA; do not duplicate the whole Wave 1 audit locally without reason.
112. Re-run the existing Shell keyboard-focus suite and verify skip-link first-Tab visibility.
113. Verify Enter activates the skip link and moves focus to `main#main`.
114. Verify forward and reverse Tab order around the shell and all dialogs touched by this task.
115. Verify visible focus indicators in light and dark themes.
116. Verify reduced-motion and forced-colors behavior using the existing supported automated checks.
117. Verify the three residual journeys have correct landmarks, accessible names, labels, status announcements and error associations.
118. Prepare a short human-review checklist for NVDA or VoiceOver, real keyboard Tab/Shift+Tab/Enter and a real mobile device; mark these items HUMAN REVIEW REQUIRED until an actual human reviewer records evidence.
119. Do not report the manual review complete based on automation, screenshots or agent simulation; record reviewer, device/browser, date and observed outcome only if supplied by a human.
120. Publish a final handoff in `docs/coordination/handoffs/inbox/` with all 120 stages, PASS/PARTIAL/BLOCKED/NOT RUN, exact refs, PG16/PG17 evidence, sanitized artifacts, remaining human review and a clear recommendation to the coordinator; fetch-verify the handoff from live Coordination.

## Acceptance and final report

- This task is accepted only when every applicable browser journey is exercised with real HTTP against disposable PostgreSQL 16 and 17, the exact final branch SHA is identified, required hosted CI is green on that SHA, and evidence is independently reproducible from the handoff.
- A scenario may be BLOCKED or NOT APPLICABLE only with exact source/contract evidence and a clear reason; do not convert it to PASS.
- Any reproducible DESIGN-owned defect must be fixed narrowly, retested and documented. If no such defect exists, do not create cosmetic commits merely to show activity.
- Human screen-reader/device review remains HUMAN REVIEW REQUIRED unless a real human completes it.
- Do not merge PR #137. Return the final exact SHA and request coordinator review.
- Do not edit shared Coordination registers; add one focused handoff file only. Avoid duplicate archives and unnecessary reports.
