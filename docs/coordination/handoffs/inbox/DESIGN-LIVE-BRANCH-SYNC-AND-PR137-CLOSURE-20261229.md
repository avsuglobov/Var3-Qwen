# DESIGN branch synchronization and PR #137 closure — 2026-12-29

## Owner instruction
The owner approved actions 1–4, requested synchronization against live refs, and explicitly instructed: do not touch CORE.

## Final live snapshot
- `main`: `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` — unchanged.
- `Coordination` before this handoff commit: `a43a099cc6989ef747e2b940d5bba263ac4c3565`.
- `design/UI-002-skip-link-focus`: `d38407f3c8e03b5cfd3fcddfd318354b06c1244b`.
- `design/UI-002-clean-replacement-20261229`: `ce4f172d90d74f955b3f8e84a28e2bc25c1d9ae5`.
- `design/DESIGN-FINDING2-WS-PAY-20261229`: `8c2be66623c31c54ff3075c7c89d124cd6e64c09`.
- CORE ref recorded only from branch inventory, not inspected or modified: `core/CORE-GHA-E2E-20261228@b9bb3fc4bb4977f8d129eb7f128c6593da64ade8`.

## PR disposition
| PR | State | Decision |
|---|---|---|
| #137 | CLOSED / NOT MERGED | Superseded by clean UI-002 PR #167. Original branch and commit history preserved; no force-push/rebase/delete. |
| #167 | OPEN / DRAFT | Clean UI-002 replacement. Exactly 2 changed files, base exact main. Remains draft until dedicated shell browser acceptance and human keyboard/screen-reader review. |
| #168 | OPEN / DRAFT | Separate WorkspaceSwitcher + public Pay setup task. 5 changed files, 2 commits, base exact main. Automated checks passed; public PG16/PG17 UI browser journey remains blocked by SAFE-UI-FIXTURE. |

## Exact-SHA evidence
### PR #167 — `ce4f172d90d74f955b3f8e84a28e2bc25c1d9ae5`
- CI run 52460112373: SUCCESS.
- CORE hosted E2E run 52460112359: SUCCESS.
- Migrations PG16/PG17 run 52460112338: SUCCESS.
- Dedicated `e2e:shell` browser acceptance: NOT RUN.
- Manual Tab / Shift+Tab / Enter and human screen-reader/device review: NOT RUN.

### PR #168 — `8c2be66623c31c54ff3075c7c89d124cd6e64c09`
- CI run 52460620270: SUCCESS, all 4 jobs.
- UI audit run 52460620265: SUCCESS.
- CORE hosted E2E run 52460620246: SUCCESS, all 7 jobs including PG16/PG17 real-HTTP Tenant acceptance and required gate.
- Migrations run 52460620223: SUCCESS, PG16 and PG17.
- Public UI PG16/PG17 browser acceptance: BLOCKED by SAFE-UI-FIXTURE. Destructive fixture setup using `TRUNCATE ... CASCADE` remains DO NOT RUN pending safe redesign and explicit safety approval.
- Human screen-reader/device review: NOT RUN.

## Synchronization performed
- Updated `docs/coordination/LIVE_BRANCH_REGISTRY.md` with the current three DESIGN refs, PR states, exact SHAs and acceptance caveats.
- Updated `docs/coordination/BRANCH_SYNC_MATRIX.md` with the same live snapshot.
- Updated PR #167 and #168 descriptions to replace stale IN PROGRESS statements with terminal exact-SHA evidence and remaining blockers.
- Closed PR #137 unmerged after verifying that #167 is based directly on live main and has the clean two-file UI-002 scope.
- Re-fetched live branch inventory and all three PRs after the writes. Confirmed #137 CLOSED / NOT MERGED, #167 and #168 OPEN / DRAFT, main unchanged, and the three DESIGN branch SHAs unchanged.

## Explicit non-actions
- No merge, deployment, rebase, force-push, retarget, branch deletion, product-code commit, or change to main.
- CORE was not inspected beyond reading its branch SHA from the repository branch inventory; no CORE PR, branch, file, workflow or Actions run was touched.
