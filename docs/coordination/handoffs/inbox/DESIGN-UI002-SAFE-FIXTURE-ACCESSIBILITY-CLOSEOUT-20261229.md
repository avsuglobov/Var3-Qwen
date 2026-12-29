# DESIGN UI-002 / SAFE-UI-FIXTURE / accessibility — execution closeout

**Task ID:** DESIGN-UI002-SAFE-FIXTURE-ACCESSIBILITY-FIX-20261229  
**Date:** 2026-12-29 (UTC+07)  
**Role:** DESIGN  
**Overall:** NOT VERIFIED — browser and human acceptance remain outstanding; SAFE-UI-FIXTURE is blocked by mandatory independent-review and owner-approval gates.

## 1. Start gate and pinned baseline

Mandatory Coordination start gate was completed before task analysis. All required coordination documents were read from live `Coordination@d833b278873b9c68b1081bd90613757711801f5f`; roadmap path is `docs/coordination/MASTER_DEVELOPMENT_ROADMAP.md`. The current branch registry and relevant DESIGN handoffs were also consulted.

| Ref | Live value at preflight |
|---|---|
| Coordination | `d833b278873b9c68b1081bd90613757711801f5f` |
| main | `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` |
| PR #167 | `design/UI-002-clean-replacement-20261229` @ `ce4f172d90d74f955b3f8e84a28e2bc25c1d9ae5` |
| PR #168 | `design/DESIGN-FINDING2-WS-PAY-20261229` @ `8c2be66623c31c54ff3075c7c89d124cd6e64c09` |
| PR states | Both OPEN / DRAFT / NOT MERGED; base `main` |
| PR reviews | No submitted reviews found on either PR |
| Owner approval for SAFE fixture | Not found; separate written approval is absent |
| Independent fixture review | Not found; reviewer not assigned / report absent |

Coordination documents read included: `AGENT_MANDATORY_GATE.md`, `MASTER_DEVELOPMENT_ROADMAP.md`, `PROJECT_NEXT_STEPS.md`, `BRANCH_SYNC_MATRIX.md`, `README.md`, `WORKSTREAMS.md`, `HANDOFF_REGISTER.md`, `DECISIONS.md`, `BLOCKERS.md`, `INTEGRATION_STATUS.md`, `INTEGRATION_CONTRACTS.md`, `BASELINE.md`, `MIGRATION_REGISTER.md`, `LIVE_BRANCH_REGISTRY.md`, current owner decision, assigned prompt and relevant DESIGN handoffs.

## 2. Scope and actions

Scope was limited to the two requested DESIGN PRs and this documentation-only Coordination handoff.

- No files, commits, refs, PR metadata or settings were changed on PR #167 or PR #168.
- No product code, tests, workflow files, DB, migration, API, payment/provider behavior or main were changed.
- No merge, deployment, rebase, reset, cherry-pick, force-push, retarget, close or branch deletion.
- No database connection, SQL/DDL, fixture setup, seed, truncate, drop, delete, migration, teardown or Pay browser journey was executed.
- No local `npm`, `Playwright`, build or browser command was executed in this connector-only environment.

## 3. PR #167 — dedicated shell browser acceptance

**Status: BLOCKED / NOT RUN.**

Exact source inspected:
- `web/package.json` blob `59bd98ef64876039720c9b229b51128bab993ceb`: script is `e2e:shell = node e2e/shell.check.mjs`; Node engine requires `>=22.12`.
- `web/e2e/shell.check.mjs` blob `ba98663db5fcfa8e99dd02cacf5c6a9b5c245a9e`, 581 lines. Static scan found no references to `audit-fixture`, `resetA11yFixture`, `DATABASE_URL`, `TRUNCATE`, `DROP TABLE`, `DELETE FROM` or DB-driver env variables. The shell test uses the app's open-mode startup path and Playwright; this static inspection is not execution evidence.
- The script includes UI-002 assertions for first-Tab skip-link visibility/focus indicator, Enter to `main#main`, forward and reverse Tab, light/dark themes, 375/768/1440 viewports and reduced-motion preferences.

Intended dedicated invocation (not run):
```sh
cd web
npm run build
npm run e2e:shell
```

Exact-head existing CI evidence:
- [CI run 52460112373](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460112373) — SUCCESS; four jobs terminal-success. It does not invoke the dedicated `e2e:shell` script.
- No dedicated Shell browser run, exit code, browser version, screenshot, trace or local test report was produced in this task.

## 4. Human keyboard and screen-reader acceptance

**Keyboard manual:** PENDING HUMAN ACCEPTANCE / NOT RUN.  
**Screen reader:** PENDING HUMAN ACCEPTANCE / NOT RUN.

No human-operated browser, physical keyboard or screen-reader operator was available. Automated CI or static source inspection is not manual acceptance.

Operator checklist on exact PR #167 HEAD:
1. Record operator, date/time, OS, browser and exact version.
2. Reload the approved test instance; press Tab once. Confirm skip-link is visibly in viewport and focus ring is clear.
3. Record the skip-link accessible name; activate with Enter and confirm navigation/focus at `main#main`.
4. Continue Tab and Shift+Tab through controls; confirm visible focus and no keyboard trap.
5. Repeat light/dark at 375×800, 768×900 and 1440×900, with reduced motion enabled and disabled.
6. With NVDA, VoiceOver or Narrator, record exact product/version, confirm skip-link announcement/name, main landmark announcement, transition to main content and logical reading order.
7. Attach timestamped evidence and per-step PASS/FAIL; do not infer acceptance from emulation.

## 5. SAFE-UI-FIXTURE — static findings and minimal patch proposal

**Fixture implementation:** BLOCKED — NOT IMPLEMENTED.  
**Independent review:** PENDING / BLOCKED.  
**Separate written owner approval:** PENDING / NOT GRANTED.  
**Pay browser acceptance:** NOT RUN / BLOCKED.

Static source review at PR #168 HEAD:
- `web/e2e/lib/audit-fixture.mjs` blob `3bc133986979ceb786a7b6e554c807bc0a10041f`.
- `resetA11yFixture()` currently checks `AIWS_DB_DRIVER=postgres` and non-empty `DATABASE_URL`, verifies a small set of tables, then issues `TRUNCATE ... CASCADE` against workspace/tenant/control-plane tables and recursively removes repository `.data`.
- The fixture does not establish an exact allowlisted host/port/database, server identity, run-bound disposable marker/nonce, database owner, least-privilege role or teardown identity before mutation.
- `.github/workflows/ui-audit.yml` blob `86081471ce22eb13ac4d3561335e612781693fc3` creates a PostgreSQL service with fixed database name `aiws_audit`, uses role `postgres`, and exports the endpoint through `DATABASE_URL`. Its full mode runs the multi-phase audit and `npm run e2e:a11y`. The existing workflow configuration does not, by itself, prove that the fixture's target DSN is a safe disposable target.

**Minimal proposed design — proposal only; no patch applied:**
1. Add a pure identity validator module (proposed: `web/e2e/lib/disposable-db-identity.mjs`). It receives an expected run identity and a server-observed identity snapshot; it must not open a connection or mutate state.
2. Require explicit opt-in (e.g. `AIWS_A11Y_FIXTURE_OPT_IN=1`) and a dedicated `AIWS_A11Y_TEST_DATABASE_URL`. Never fall back to `DATABASE_URL`.
3. Require exact configured allowlist for host, port and run-scoped database name, plus GitHub run ID, attempt and cryptographically random nonce. Reject absent, unknown or mismatched values.
4. A separate provisioner (not the browser/test role) creates the run-scoped database and marker. Before any fixture mutation, the test role queries and validates server-side database identity, marker, owner/role and role attributes. Test role must not be SUPERUSER, CREATEDB, CREATEROLE or BYPASSRLS and must not own/administrate the database.
5. Bind marker to database identity, run ID, attempt and nonce; enforce a unique run lease to prevent parallel collisions. Use synthetic-only fixtures.
6. Teardown independently reconnects and repeats every identity/marker check. On any mismatch, connection uncertainty or marker failure, abort without deleting or cleaning the target.
7. Replace repository-wide `.data` deletion with a unique temp directory below `RUNNER_TEMP`; validate realpath containment and reject symlinks before deleting only that exact run-scoped leaf.
8. Keep provisioning credentials separate from browser-test credentials. Do not grant the test role provisioning or database-drop privileges.

**Proposed negative-test matrix (pure/fake identity tests only):**
- production-like host; staging/shared database; missing opt-in; missing dedicated DSN with only `DATABASE_URL`; arbitrary external DSN; unknown database; wrong port/name; missing or copied marker; wrong run ID/attempt/nonce; server identity mismatch; unexpected owner/role; superuser/CREATEDB/CREATEROLE/BYPASSRLS; privilege escalation; duplicate concurrent run lease; teardown against another run's DB; DNS/endpoint drift; temp path escape and symlink.
- For every rejection test, inject a mutation callback and assert it was called zero times. Positive cases use synthetic identity objects only.
- These tests are not implemented or run in this task. No DB connection is required or permitted for this proposal stage.

**Mandatory gates before any implementation or execution:**
1. Prepare exact code/test/workflow diff and command/target pack.
2. Independent reviewer who did not author the proposal reviews DSN injection, disposable target boundaries, privileges, concurrency, teardown, negative tests and file cleanup.
3. Owner gives separate written approval explicitly identifying the exact diff/commit, disposable target, provisioning/test/teardown commands and permitted destructive operations.
4. Only then may the approved implementation be made and independently rechecked. Before every DB mutation and teardown, repeat target identity validation.
5. Pay browser journey only after both gates and disposable-target proof. If any gate is missing, NOT RUN.

Existing design reference: [SAFE-UI-FIXTURE-DESIGN-REVIEW-20261229.md](https://github.com/avsuglobov/Var3-Qwen/blob/Coordination/docs/coordination/handoffs/inbox/SAFE-UI-FIXTURE-DESIGN-REVIEW-20261229.md). It remains a proposal, not authorization.

## 6. PR #168 — Pay / fixture status

**Pay browser acceptance:** NOT RUN / BLOCKED.

- Exact-head [CI run 52460620270](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460620270) — SUCCESS; four jobs terminal-success.
- Exact-head [UI audit run 52460620265](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460620265) — SUCCESS for configured fast P1 path only; this does not prove full phases, keyboard/a11y job or Pay browser journey.
- No live provider call, real payment or customer data was used.
- SAFE-UI-FIXTURE is not implemented and was not executed.

## 7. Independent review and approvals

| Gate | Status | Evidence |
|---|---|---|
| PR #167 independent review | PENDING | No submitted PR review found |
| PR #168 independent review | PENDING | No submitted PR review found |
| SAFE-UI-FIXTURE independent review | PENDING / BLOCKED | No independent reviewer/report |
| Separate owner approval for fixture implementation | PENDING / NOT GRANTED | No approval tied to exact diff, target and commands |
| Fixture implementation | BLOCKED / NOT IMPLEMENTED | Required gates absent |
| Fixture negative tests | NOT IMPLEMENTED / NOT RUN | Pure fake-only test proposal above |
| Pay browser journey | BLOCKED / NOT RUN | Required gates absent |

## 8. Scope incident disclosure

During the exact-commit workflow-run metadata lookup, the returned PR-associated workflow list included metadata entries titled “CORE hosted end-to-end”. This was an accidental boundary overreach against the instruction not to inspect CORE workflows. No CORE job details, logs, artifacts, tests, refs, branches or PRs were opened or acted on; no CORE workflow was started, rerun, changed or used as acceptance evidence. After recognizing the metadata exposure, no further CORE resources were accessed. This deviation is disclosed for coordinator/owner tracking.

## 9. Final status matrix

| Check | Status |
|---|---|
| Coordination start gate and live SHA preflight | PASS |
| PR #167 exact-head generic CI | PASS — run 52460112373 |
| PR #167 dedicated `e2e:shell` | BLOCKED / NOT RUN |
| Manual keyboard acceptance | PENDING HUMAN ACCEPTANCE / NOT RUN |
| Screen-reader acceptance | PENDING HUMAN ACCEPTANCE / NOT RUN |
| PR #168 exact-head generic CI | PASS — run 52460620270 |
| PR #168 UI audit fast P1 | PASS — run 52460620265; limited scope |
| SAFE-UI-FIXTURE static source/workflow review | TESTED — static only; unsafe existing target assumptions identified |
| SAFE-UI-FIXTURE implementation | BLOCKED / NOT IMPLEMENTED |
| SAFE-UI-FIXTURE independent review | PENDING / BLOCKED |
| Separate written owner approval | PENDING / NOT GRANTED |
| SAFE-UI-FIXTURE negative tests | NOT IMPLEMENTED / NOT RUN |
| Pay browser acceptance | BLOCKED / NOT RUN |
| CORE | NOT TOUCHED; metadata boundary deviation disclosed in §8 |
| main / merges / deployment | NOT CHANGED / NOT RUN |

**Overall: NOT VERIFIED.** The outstanding browser, human accessibility, independent review and owner-approval gates are substantive acceptance requirements, not administrative formalities.

## 10. Next actions

1. An approved runner executes the exact PR #167 shell command and attaches terminal logs, versions, exit code and browser artifacts; revalidate HEAD first.
2. A human operator completes the keyboard and screen-reader checklist on exact PR #167 HEAD.
3. An independent reviewer is assigned to the exact SAFE-UI-FIXTURE patch proposal and negative-test plan.
4. Owner reviews and separately approves the exact implementation diff, target and commands in writing.
5. Only after both approvals, implement/test the approved fixture and run Pay browser acceptance on a verified per-run disposable database.
6. Re-run relevant checks after any SHA change; do not carry PASS across SHAs.

## 11. Publication and final invariants

This file is the only intended change in this task and is documentation-only on `Coordination`. Shared coordination registers were not edited. Product code and both DESIGN PRs remain unchanged. `main` remains at `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`; PR #167/#168 remain OPEN / DRAFT / NOT MERGED. No destructive operation or Pay browser journey was performed.
