# DESIGN-UI-BASELINE-20261227 — UI baseline and implementation preparation

- **Дата:** 2026-12-27
- **Роль:** DESIGN — frontend, UI/UX, browser E2E, accessibility
- **Тип:** read-only inventory and planning
- **Статус:** RECEIVED; UI implementation tasks not yet owner-approved
- **Inspected main SHA:** `a31262264c97db5b0fa04ea3b80563a5a239b660`
- **Inspected Coordination SHA:** `77555eeabf2ffe37362ead18cc56d00c02ea43e7`
- **PR #136:** OPEN, NOT MERGED
- **Changes:** no code, tests, workflow, DB, branch or PR changes; no new browser tests run

## 1. Executive conclusion

**Keep the existing App Shell and legacy modules; do not rewrite them without evidence.** SaaS launch remains NO-GO because Tenant isolation is critically broken and several end-to-end SaaS journeys/contracts are incomplete or unverified.

The UI map is based partly on prior inventory at main@338685f. DESIGN states `web/` did not change between that SHA and main@a3126226, based on run-003 review. Before implementation, verify this exact comparison and adjust the inventory if necessary.

## 2. Confirmed security dependency

Run-002/run-003 evidence in PR #136 reconfirmed AUDIT-008: cross-Tenant read/update/delete and shared default data pool. AUDIT-009 also affects API v1. UI must not attempt to mitigate server-side isolation through filtering, hidden controls or client checks.

## 3. UI inventory summary

- App Shell: main shell, side navigation and mobile panel exist; full visual/keyboard acceptance is not established.
- Login/session: login, bootstrap, PIN/TOTP and logout exist; full browser lifecycle is not accepted.
- Tenant registration: server route exists; public form and full user journey are not confirmed.
- Tenant activation: Platform Operator queue/activation exists; full permission/browser acceptance is not confirmed.
- Workspace: list/select/create/switch exist; stale-response race protection is not confirmed.
- Tenant membership administration: no dedicated membership management UI confirmed.
- Legacy account user management is not equivalent to Tenant membership.
- CRM/Leads screens exist; safe Tenant isolation is not confirmed.
- Support, SaaS Import, SaaS AI, tariffs/quotas and visual customization have incomplete or missing user-facing journeys.

## 4. Reported UI defects / risks

Historical evidence from run-001/run-002/run-003 (not a new full browser run):
- E2E drift: stale overview locator.
- AI error expectation: test expects old contract rather than 503 `ai_not_configured`.
- Skip-link first-Tab behavior.
- Focus ring not visibly emphasized.
- Cyrillic glyph range missing from checked font subset.
- Dialog contrast reported as 3.35:1 light and 4.42:1 dark.
- Accessibility E2E BLOCKED due PostgreSQL dependency.
- Workspace discovery race: stale response may be applied.
- AuthGate loading may briefly reveal shell before status check completes.

Run-003 subsets: CRM E2E PASS; API, Overview and Clean-start E2E FAIL; A11y E2E BLOCKED. This was 5 of 19 suites, not a full browser run. Run-002 corrected count: 9 PASS / 9 FAIL / 1 BLOCKED.

## 5. Proposed bounded UI tasks (not authorized)

1. **DESIGN-UI-001:** E2E drift and API expectation alignment — wait for CORE to confirm actual contracts before changing expectations.
2. **DESIGN-UI-002:** Skip-link and focus ring — frontend-only candidate; prepare exact files and keyboard browser acceptance.
3. **DESIGN-UI-003:** Cyrillic font subset and dialog contrast — prepare exact font/CSS/component scope and both-theme acceptance.
4. **DESIGN-UI-004:** Workspace discovery race — depends on confirmed API/context semantics.
5. **DESIGN-UI-005:** AuthGate loading/error states — depends on confirmed auth/session lifecycle.
6. **DESIGN-UI-006/007:** Support/Platform Operator navigation, responsive and accessibility acceptance — separate scope and safe environment.

## 6. Dependencies / do-not-build list

CORE must confirm Tenant isolation, auth/session lifecycle, Workspace generation/epoch semantics, authorization matrix, API errors/retry/ambiguous outcomes, durable commit behavior, registration, membership, SaaS AI and Import contracts.

Do not build public registration funnel, membership administration, SaaS Import/AI, credit/cost/quota displays or new operator actions on unconfirmed contracts.

## 7. What was not done

- No code, tests, workflow or documentation changed by DESIGN.
- No new browser tests or full browser run.
- No API or server contract changes.
- No implementation branch or PR created.

## 8. Required next DESIGN deliverable

Verify `web/` comparison between main@338685f and main@a3126226. Prepare detailed, bounded implementation-ready tasks for UI-002 and UI-003: exact files/components, current/expected behavior, both-theme and browser/keyboard acceptance, risks, no-API/no-CORE scope confirmation. Keep UI-001 waiting for CORE contract confirmation. Publish the result as a new unique handoff in Coordination.

**Owner gate:** no implementation or task branch until the owner separately approves the concrete task.
