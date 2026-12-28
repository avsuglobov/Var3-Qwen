# CORE — PR #164 Real-HTTP Tenant remediation handoff

**Date:** 2026-12-28  
**Repository:** `avsuglobov/Var3-Qwen`  
**Prompt:** `docs/coordination/agent-prompts/CORE-CHATGPT-PR164-REAL-HTTP-TENANT-REMEDIATION-120-STAGES-20261228.md`  
**Prompt blob:** `796f1352764a61d1a7fb0e4930c29a9215c6ae9d`  
**Working branch:** `core/CORE-HOSTED-E2E-WORKFLOW-PATCH-20261228`  
**PR:** [#164](https://github.com/avsuglobov/Var3-Qwen/pull/164)  
**Base:** `core/P0-tenant-isolation-preparation` at `c9bf75db7aafe81db6209999a4f6e3ffa6e417b8`  
**Tested implementation SHA:** `0c34123c5bea8bd89f97069bbd9eec16f5155f77`  
**CORE hosted run #78:** [52245306283](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52245306283) — SUCCESS  
**Push CI run #2131:** [52245301006](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52245301006) — SUCCESS

## 1. Final result

<badge>PASS — all mandatory checks</badge>

All 120 stages completed. PR #164 remains OPEN and NOT MERGED. The final implementation SHA above passed the complete CORE hosted workflow, including both real-HTTP PostgreSQL matrices and the no-skipped-jobs gate. The push CI workflow also passed.

| Acceptance | PostgreSQL 16 | PostgreSQL 17 |
|---|---:|---:|
| Real-HTTP two-Tenant acceptance | **46/46, 0 FAIL** | **46/46, 0 FAIL** |
| Ordinary W-3.1 Tenant integration | **16/16** | **16/16** |
| Full Vitest | **141 files, 1,535 tests PASS** | **141 files, 1,535 tests PASS** |
| Physical `workspace_kv` placement | PASS | PASS |
| Physical `search_docs` placement | PASS | PASS |

Other mandatory checks on the same implementation SHA:
- TypeScript typecheck — PASS.
- ESLint — PASS.
- Color checks — PASS.
- Production build — PASS.
- Full REST API E2E (isolated file driver) — PASS.
- TypeScript Compiler API AST/call graph workflow — PASS.
- Aggregate `Required CORE gate (no skipped mandatory jobs)` — PASS.
- No mandatory job skipped.

Push CI #2131:
- Quality/tests/AI eval/production build — PASS.
- Security E2E R4/R4b/R5 — PASS.
- W-4 entitlement projection PostgreSQL 16 — PASS.
- W-4 entitlement projection PostgreSQL 17 — PASS.

## 2. Confirmed root causes and corrections

### 2.1 Invalid auth fixture envelope

The original HTTP fixture wrote `users`, `sessions`, `fails`, `apiKeys`, and `audit` at the JSON root. Production `credentialsFileSchema` requires `{ version: 1, credentials: {}, auth: {...} }`; auth records belong inside `auth`. The schema rejected the flat fixture, `readAuthBlock()` returned null, and both login requests returned HTTP 400. Subsequent requests therefore lacked valid sessions, causing a cascade of misleading failures.

Correction:
- Fixture now writes the versioned CredentialsFile envelope with synthetic auth data under `auth`.
- File is written with mode `0600` in the exact `AIWS_DATA_DIR` inherited by production `next start`.
- No production login/authentication rule was weakened.

Regression file `web/tests/credentials-file-auth-envelope.test.ts` has 3 tests:
1. Valid envelope passes `credentialsFileSchema.safeParse`; historical flat shape is rejected.
2. The historical flat fixture returns the exact fail-closed login response: HTTP 400, code `validation`, message `Вход ещё не настроен — создайте первого администратора`.
3. Production `readAuthBlock()` returns both synthetic users and the synthetic API key from the envelope.

The test file passed in both PostgreSQL full Vitest runs.

### 2.2 PostgreSQL physical Workspace placement

After the fixture correction, HTTP-level isolation recovered, but SQL still showed the snapshots in the shared `default` pool. The Store's Workspace namespace was present in the storage key as `@@ws:<workspaceId>`, while the PostgreSQL driver selected its physical `workspace_id` only from ambient AsyncLocalStorage. This mismatch allowed the namespaced snapshot key to be persisted under the wrong physical workspace.

Correction:
- PostgreSQL driver extracts the Workspace ID from the trusted Store namespace suffix for `getItem`, `setItem`, and `removeItem`.
- Blob extraction, hydration and garbage collection use the explicit Workspace ID captured from that key.
- Search backend captures the Workspace ID at creation; Store passes it explicitly to `search(workspaceId)` and `getBlob(id, workspaceId)`. Debounced/background search no longer depends on ambient ALS being visible in the driver.
- Diagnostic corrupt writes accept an explicit Workspace ID and preserve the matching namespaced key.
- Existing key suffix remains unchanged; SQL rows are now placed under matching `workspace_id`.

The final real-HTTP logs on PG16 and PG17 confirm:
- Workspace A snapshot exists and contains only A's sentinel.
- Workspace B snapshot exists and contains B/B2 but not A.
- No A/B sentinel is present in `workspace_id='default'`.
- `search_docs` exists and is partitioned strictly by A/B `workspace_id`.

### 2.3 Reverted nonessential route wrapper experiment

An intermediate attempt wrapped two collection route files in `withTenantWorkspace`. It did not fix the physical placement assertion and caused 27 legacy file/SQLite tests to receive 403 because those tests intentionally exercise demo/open mode. That wrapper experiment was fully reverted. No route file remains changed in the final PR diff, and no auth/admission assertion was relaxed.

## 3. Final changed files in this task

- `web/e2e/tenant-http.check.mjs` — correct CredentialsFile fixture; redacted login/switch response metadata is recorded in the JSON report (success booleans, synthetic Workspace IDs, cookie-presence boolean only).
- `web/tests/credentials-file-auth-envelope.test.ts` — new 3-test regression suite.
- `web/lib/server/storage/types.ts` — optional explicit Workspace parameters for search, blob reads and diagnostic writes.
- `web/lib/server/store.ts` — passes Workspace explicitly into search/blob/diagnostic driver operations.
- `web/lib/server/storage/postgres.ts` — resolves the Workspace from the trusted storage namespace and captures explicit scope for search/blob work.

The workflow file `.github/workflows/core-hosted-e2e.yml` is part of the pre-existing PR branch diff; it was not modified in this task. Two experimental route-wrapper edits were reverted and are absent from the final diff.

## 4. Iteration history

| Run / SHA | Outcome | Meaning |
|---|---|---|
| Run #65 / `82353b7f…` | 13/46 on PG16 and PG17 | Original flat auth fixture caused login/session cascade. |
| First fixture correction / intermediate SHA | 42/46 | Login, session, API v1 and most HTTP assertions recovered; 4 SQL placement/index assertions remained. |
| Wrapper experiment / run #74 / intermediate SHA | Real-HTTP 46/46 PG16/17; full Vitest 27 failures | Physical placement fixed by later driver change; route wrapper caused legacy open-mode regression and was reverted. |
| Run #76 / `1477b846…` | CORE PASS; 46/46 both DBs; 1,534 Vitest tests both DBs | Driver placement fix proven; wrapper reverted. |
| Run #78 / `0c34123c…` | **Final CORE PASS** | Adds exact login failure-body regression and redacted response details; all required checks green on exact SHA. |
| Push CI #2131 / `0c34123c…` | **PASS** | Quality, security E2E and W-4 PG16/17 matrix green. |

## 5. Final Actions jobs and artifacts

CORE run #78: [https://github.com/avsuglobov/Var3-Qwen/actions/runs/52245306283](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52245306283)

| Job | Job ID | Result |
|---|---:|---|
| TypeScript Compiler API AST and call graph | 161563969028 | PASS |
| Real-HTTP Tenant acceptance PostgreSQL 16 | 161563969146 | PASS, 46/46 |
| Tenant acceptance PostgreSQL 16 | 161563968722 | PASS, 16/16 + 1,535/1,535 |
| Typecheck/lint/colors/production build/REST API E2E | 161563968447 | PASS |
| Tenant acceptance PostgreSQL 17 | 161563968929 | PASS, 16/16 + 1,535/1,535 |
| Real-HTTP Tenant acceptance PostgreSQL 17 | 161563969063 | PASS, 46/46 |
| Required CORE gate (no skipped mandatory jobs) | 161565001587 | PASS |

Artifacts (all retained and unexpired at final check):
- AST: `core-ast-0c34123c5bea8bd89f97069bbd9eec16f5155f77`, ID `18028543653`, SHA256 `a99ffc789d8406c374adc9a799c86274cdd0acfc6fb90145dd326b74572426d5`.
- Tenant HTTP PG16: `tenant-http-pg16-0c34123c5bea8bd89f97069bbd9eec16f5155f77`, ID `18029722764`, SHA256 `16c02237075843b9dba479c972c8d419afe7fe49cf36edfa140ae64b046a7ded`.
- Tenant HTTP PG17: `tenant-http-pg17-0c34123c5bea8bd89f97069bbd9eec16f5155f77`, ID `18029606919`, SHA256 `c4467d01ac3196d60fcab058c25c7dc5b841562f15e5005559b49b6a6a24df30`.
- Vitest PG16: `tenant-vitest-pg16-0c34123c5bea8bd89f97069bbd9eec16f5155f77`, ID `18027974776`, SHA256 `5c9c0b4c69047617fbf08c97a7261ebace0c8b08da606f2c283ba124ec195e4e`.
- Vitest PG17: `tenant-vitest-pg17-0c34123c5bea8bd89f97069bbd9eec16f5155f77`, ID `18030395579`, SHA256 `0f6157342e605f30edba5e858e9471bbd099c3e5d4ee25aee68c26bb63cb462c`.

Push CI #2131: [https://github.com/avsuglobov/Var3-Qwen/actions/runs/52245301006](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52245301006).

## 6. Residual risks and release boundary

1. **Legacy default-pool inventory/migration:** this fix proves new writes and reads on clean ephemeral databases. Historical rows may already exist under `workspace_id='default'` with a namespaced key ending in `@@ws:<id>`. This task did not move, delete or rewrite historical database rows. Before any existing shared database is upgraded, perform a read-only inventory and prepare a separately approved, collision-safe migration that validates each Workspace and approved Tenant mapping. No production/shared database was accessed.
2. **Scope of the 46 checks:** they strongly prove the exercised collection CRUD, session, Workspace switch/discovery, API v1, webhook, membership revocation, parallel-request, restart, `workspace_kv`, and `search_docs` paths. They do not prove every unexercised API route, worker, export, storage consumer or raw-driver callsite across the whole application. Continue the broader route/worker audit before declaring platform-wide Tenant Isolation complete.
3. **PR base history:** PR base is `core/P0-tenant-isolation-preparation`; live compare at final code SHA was diverged (14 commits ahead, 4 behind; merge base `dc3685dabbbea7f06b865e5d14def71f3a2b81e6`). No rebase or merge was performed. Owner/coordinator should reconcile the base separately.
4. SaaS admission for real customer data remains subject to broader Tenant Isolation, historical-data migration, independent QA and owner approval. This task's PASS is not a production deployment approval.

## 7. Repository safety and PR state

- `main` remained `bf9391cc7f2c772fd0f2587098a0793fb3f18394`.
- No commit from this task was made to `Coordination`; its live HEAD at final check was `efe7306ead3ce58d8b9ad4dfcb0f5b0cb9ae6f7c` (it advanced during the work, outside this task).
- No new branch or PR was created.
- No merge, close, deployment, rebase, force-push or production operation was performed.
- Only synthetic users, Tenant/Workspace mappings, leads, API keys and webhook secrets were used on ephemeral GitHub-hosted PostgreSQL services.
- No production credentials, customer data, passwords, API secrets or master keys were logged.
- No assertions were disabled, skipped, quarantined or weakened.

## 8. 120-stage ledger

All 120 prompt stages are individually accounted for below. Evidence is the final CORE run #78, push CI #2131, source/schema inspection and the regression tests above.

| # | Status | Stage |
|---:|---|---|
| 1 | PASS | Fetch live PR #164 metadata; confirm open, unmerged, expected base/head branches. |
| 2 | PASS | Confirm current head SHA and latest workflow run. |
| 3 | PASS | Confirm AST, typecheck, lint, colors and production build. |
| 4 | PASS | Confirm REST API E2E and ordinary Tenant PG16/17 results. |
| 5 | PASS | Extract login A/B statuses and response bodies; regression captures flat-fixture 400 body and current safe success fields. |
| 6 | PASS | Extract workspace-switch A/B statuses and safe response fields. |
| 7 | PASS | Group failures by shared root cause, not raw assertion count. |
| 8 | PASS | Record cross-tenant CRUD status mismatches. |
| 9 | PASS | Record membership revocation and parallel-request evidence. |
| 10 | PASS | Record post-restart SQL placement and search-index evidence. |
| 11 | PASS | Fetch tenant-http.check.mjs at exact PR head. |
| 12 | PASS | Fetch integrations/types.ts at exact PR head. |
| 13 | PASS | Fetch server/secrets.ts at exact PR head. |
| 14 | PASS | Read credentialsFileSchema completely. |
| 15 | PASS | Read authBlockSchema and nested schemas. |
| 16 | PASS | Confirm credentialsFileSchema requires version: 1 and credentials. |
| 17 | PASS | Confirm auth is an optional nested envelope property. |
| 18 | PASS | Confirm users/sessions/fails/apiKeys/audit belong inside auth. |
| 19 | PASS | Compare fixture shape with schema. |
| 20 | PASS | Identify concrete validation failure: flat root fields are outside auth envelope. |
| 21 | PASS | Trace readCredentialsGlobal from disk read to schema parse. |
| 22 | PASS | Trace decryption and plaintext migration behavior. |
| 23 | PASS | Determine behavior when schema parsing fails. |
| 24 | PASS | Trace readAuthBlock null/fallback behavior. |
| 25 | PASS | Trace POST /api/auth/login validation and error response. |
| 26 | PASS | Verify userAccountSchema fields and role enum. |
| 27 | PASS | Verify scrypt password hash and salt format. |
| 28 | PASS | Verify session schema and cookie creation. |
| 29 | PASS | Verify auth block persistence after login. |
| 30 | PASS | Prove malformed fixture root cause with focused route regression test. |
| 31 | PASS | Build fixture matching complete CredentialsFile envelope. |
| 32 | PASS | Set version to literal schema version. |
| 33 | PASS | Provide valid credentials map. |
| 34 | PASS | Nest synthetic users under auth.users. |
| 35 | PASS | Nest sessions/fails/apiKeys/audit under auth. |
| 36 | PASS | Validate fixture with credentialsFileSchema.safeParse. |
| 37 | PASS | Verify readAuthBlock returns both synthetic users and API keys. |
| 38 | PASS | Verify fixture uses exact AIWS_DATA_DIR used by next start. |
| 39 | PASS | Keep synthetic secrets ephemeral and absent from logs. |
| 40 | PASS | Do not alter production authentication rules for fixture. |
| 41 | PASS | Inspect Tenant and Workspace migrations at exact PR head. |
| 42 | PASS | Inspect saas_tenants schema and constraints. |
| 43 | PASS | Inspect saas_tenant_workspaces schema and constraints. |
| 44 | PASS | Inspect saas_tenant_memberships schema and constraints. |
| 45 | PASS | Inspect workspace_members schema and constraints. |
| 46 | PASS | Trace production Tenant context resolver. |
| 47 | PASS | Trace production Workspace switch route. |
| 48 | PASS | Confirm synthetic mappings meet approved-mapping requirements. |
| 49 | PASS | Confirm A/B have only intended memberships. |
| 50 | PASS | Prove no implicit default Workspace fallback in exercised request paths. |
| 51 | PASS | Inspect apiKeyEntrySchema and workspace binding fields. |
| 52 | PASS | Trace v1 API key authentication and owner lookup. |
| 53 | PASS | Trace API key Tenant membership enforcement. |
| 54 | PASS | Verify key A bound only to Workspace A. |
| 55 | PASS | Verify key B bound only to Workspace B. |
| 56 | PASS | Verify default-bound, unbound and cross-bound keys rejected. |
| 57 | PASS | Verify v1 A/B requests return only own records. |
| 58 | PASS | Trace webhook creation and listing authorization. |
| 59 | PASS | Trace public webhook secret validation and response contract. |
| 60 | PASS | Preserve API-key and webhook admission controls. |
| 61 | PASS | Verify A creates its sentinel lead. |
| 62 | PASS | Verify B creates its sentinel lead. |
| 63 | PASS | Verify A/B lists contain only own records. |
| 64 | PASS | Verify B cannot read lead A by direct ID. |
| 65 | PASS | Verify B cannot update or delete lead A. |
| 66 | PASS | Verify forged body workspaceId cannot move records. |
| 67 | PASS | Verify forged query workspaceId cannot reveal records. |
| 68 | PASS | Verify x-workspace header cannot reveal records. |
| 69 | PASS | Verify A cannot switch into Workspace B. |
| 70 | PASS | Verify workspace discovery lists only authorized workspaces. |
| 71 | PASS | Verify SQL membership revocation affects next protected request. |
| 72 | PASS | Verify revoked B cannot use prior session. |
| 73 | PASS | Verify revoked B API key is denied. |
| 74 | PASS | Verify A session unaffected by B revocation. |
| 75 | PASS | Verify membership restoration restores only intended access. |
| 76 | PASS | Inspect parallel response-content assertions. |
| 77 | PASS | Verify interleaved A/B requests have no async-context leakage. |
| 78 | PASS | Restart production next start while retaining PostgreSQL. |
| 79 | PASS | Verify sessions and sentinel data survive process restart. |
| 80 | PASS | Verify restart does not move Tenant data into default pool. |
| 81 | PASS | Inspect workspace_kv schema and workspace filters. |
| 82 | PASS | Verify Workspace A snapshot contains only A data. |
| 83 | PASS | Verify Workspace B snapshot contains only B data. |
| 84 | PASS | Verify no A/B sentinel row exists in default pool. |
| 85 | PASS | Inspect search_docs schema and workspace_id semantics. |
| 86 | PASS | Verify search index rows separated by workspace_id. |
| 87 | PASS | Inspect SQL queries used by acceptance evidence. |
| 88 | PASS | Verify cleanup removes only synthetic fixture data. |
| 89 | PASS | Verify migration warm-up remains idempotent on clean DB. |
| 90 | PASS | Preserve SQL evidence in redacted workflow artifacts. |
| 91 | PASS | Make smallest evidence-backed correction first. |
| 92 | PASS | Add regression coverage for valid CredentialsFile envelope parsing. |
| 93 | PASS | Add focused test for auth block through production read path. |
| 94 | PASS | Fix separately proven Tenant/Workspace runtime defect without weakening controls. |
| 95 | PASS | Keep all 46 assertions and security intent intact. |
| 96 | PASS | Review final diff for unrelated edits and secrets. |
| 97 | PASS | Commit changes only to existing PR branch. |
| 98 | PASS | Push and wait for Actions on exact head SHA. |
| 99 | PASS | Read logs and artifacts for failed jobs. |
| 100 | PASS | Repeat diagnosis/correction/CI until mandatory checks pass. |
| 101 | PASS | Run real-HTTP acceptance against PostgreSQL 16. |
| 102 | PASS | Require all 46 PG16 assertions to pass. |
| 103 | PASS | Run real-HTTP acceptance against PostgreSQL 17. |
| 104 | PASS | Require all 46 PG17 assertions to pass. |
| 105 | PASS | Run full REST API E2E suite. |
| 106 | PASS | Run typecheck, lint, color checks and production build. |
| 107 | PASS | Run ordinary Tenant acceptance and full Vitest on PG16. |
| 108 | PASS | Run ordinary Tenant acceptance and full Vitest on PG17. |
| 109 | PASS | Require aggregate CORE gate PASS with no skipped mandatory jobs. |
| 110 | PASS | Verify every required job tested exact implementation head SHA. |
| 111 | PASS | Keep main and Coordination untouched by this task. |
| 112 | PASS | Do not create replacement branch or duplicate PR. |
| 113 | PASS | Do not merge, close, deploy, rebase or force-push. |
| 114 | PASS | Do not use production credentials, endpoints or customer data. |
| 115 | PASS | Do not log passwords, tokens, API secrets or master keys. |
| 116 | PASS | Do not disable, skip, quarantine or soften mandatory checks. |
| 117 | PASS | Do not replace real HTTP tests with mocks or unit-only tests. |
| 118 | PASS | Save redacted JSON reports and workflow artifact links. |
| 119 | PASS | Write this evidence handoff in the PR branch. |
| 120 | PASS | Leave PR #164 open and report exact final SHA and verification links. |

## 9. Final disposition

Implementation is verified on exact code SHA `0c34123c5bea8bd89f97069bbd9eec16f5155f77`. CORE run #78 and push CI #2131 are green. PR #164 remains open and unmerged. This handoff is a documentation-only follow-up commit in the same existing PR branch; no product or workflow code is changed by the handoff itself.
