# Async Tenant/Workspace isolation — security PR evidence

Validation date: 2027-01-02
Branch: `security/ASYNC-TENANT-ISOLATION-20270101`
PR: [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180)
Validated HEAD: `37e6cb04deba22fee4a5db9630cd0794e6ebcff5`
Current main at validation: `b979e324a439ae8aeee27d8f67dc30287f44e67c`
Scope: scheduled workers, async context lifetime, webhook callback routing, and the separately journaled TXCORE outbox extension included in this PR.

## Existing acceptance retained

No existing real-HTTP Tenant assertion was removed, skipped, weakened, or reclassified. The suite remains `npm run e2e:tenant-http`. Historical 66/66 and 72/72 results are retained as historical evidence only; current acceptance is based on the exact validated HEAD and its own workflow runs below.

## Added regression coverage

| Surface | Regression proof | Test |
|---|---|---|
| Scheduled worker | Each async tick sees only its own Workspace context; scheduler awaits completion | `web/tests/workspace-async-isolation.test.ts` |
| Worker failure | Rejected Workspace tick is contained; later ticks execute without leaking ALS context | same |
| Callback routing | Forged Tenant/Workspace payload fields do not override authenticated Workspace context | `web/e2e/tenant-http.check.mjs` |
| Outbox worker | Tenant-bound service actor, claim fencing, retries, timeout, shutdown, receiver idempotency, revocation and audited replay | `web/tests/txcore-outbox-worker.integration.test.ts`, `web/tests/txcore-outbox-actor-race.integration.test.ts` |
| Request ingress | Body byte ceiling is enforced while streaming; malformed UTF-8 is rejected | `web/tests/request-body.test.ts` |

## Exact-HEAD CI evidence

All 45 GitHub Check Runs attached to the validated HEAD completed with conclusion `success`; there were no failed or in-progress Check Runs at inspection time.

All 13 workflow runs queried by exact `head_sha` completed successfully:

- CORE hosted end-to-end: [53303132905](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53303132905) (pull_request) and [53303127706](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53303127706) (push).
- CI: [53303132874](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53303132874).
- W-1 Database Foundation PG16/PG17: [53303133067](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53303133067).
- W-3.1 Tenant PostgreSQL integration: [53303132910](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53303132910).
- W-4 TC/TX PostgreSQL 16/17: [53303132924](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53303132924).
- UI static acceptance and audit: [53303132854](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53303132854), [53303132852](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53303132852).
- SECURITY staging bundle: [53303133051](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53303133051) and push run [53303127791](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53303127791).
- SECURITY deployment preflight: [53303132946](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53303132946) and push run [53303127774](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53303127774).
- Transactional Core drift-check: [53303132892](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53303132892).

The current main commit is an ancestor of this branch (compare result: 294 commits ahead, 0 behind). These results establish successful CI execution; they do not establish that GitHub branch protection enforces those checks.

## Outstanding merge gates

- GitHub reports this branch as `protected: false`; required status checks are not configured on the branch.
- PR #180 has no submitted reviews and no requested reviewers/teams.
- Therefore CI is green, but independent Security review and repository-level enforcement remain outstanding. They cannot be represented as PASS.
- PR remains open and unmerged. No merge, production migration, production/staging provisioning, external delivery, or worker activation is authorized by this evidence.

## Operational boundary

The outbox extension is separately journaled and additive; it is not part of the immutable TC-0101..TC-0108 baseline. The integration evidence uses disposable PostgreSQL environments. Production credentials, customer data, and runtime activation were not used.
