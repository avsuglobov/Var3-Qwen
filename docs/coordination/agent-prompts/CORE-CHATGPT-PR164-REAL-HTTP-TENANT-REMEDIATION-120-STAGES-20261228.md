# ChatGPT — исправление real-HTTP Tenant acceptance в PR #164

**Дата:** 2026-12-28  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Исполнитель:** ChatGPT, непосредственно работающий с GitHub и GitHub Actions  
**Рабочая ветка:** `core/CORE-HOSTED-E2E-WORKFLOW-PATCH-20261228`  
**PR:** [#164](https://github.com/avsuglobov/Var3-Qwen/pull/164)  
**Последний известный head:** `82353b7f8dce15f83c986a58e567efcb5ebcfb5a`  
**Последний известный CI run:** [#65 / 52241863658](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52241863658)  
**Объём:** ровно 120 этапов.

## Задача
Самостоятельно исправить доказанные причины падения hosted real-HTTP Tenant acceptance в PR #164, вносить изменения в существующую ветку, запускать полный CI на GitHub-hosted runners и продолжать до полного PASS либо доказанного внешнего блокера. Это исполнительное задание: не ограничивайся анализом или рекомендациями.

## Исходные факты, которые нужно перепроверить на live HEAD
- PR #164 открыт и не merged; base `core/P0-tenant-isolation-preparation`; head `core/CORE-HOSTED-E2E-WORKFLOW-PATCH-20261228`.
- Run #65 показал 13/46 PASS и 33 FAIL на PostgreSQL 16 и те же 13/46 PASS и 33 FAIL на PostgreSQL 17. AST, typecheck, lint, color checks, production build, REST API E2E и обычная Tenant acceptance PG16/17 прошли.
- В логах присутствуют не только сбои login/workspace: cross-tenant update/delete имеют 200/204 вместо 404; forged body workspaceId приводит к 201; после SQL revoke membership запрос B получает 200; параллельные проверки показывают только HTTP 200; после restart sentinel попадает в default pool; workspace_kv и search_docs assertions падают.
- В тестовом `tenant-http.check.mjs` fixture записывала плоские `users/sessions/fails/apiKeys/audit` в корень `secrets.json`. Реальная `credentialsFileSchema` требует envelope с `version: 1`, `credentials` и optional `auth`; перечисленные auth-поля находятся внутри `authBlockSchema`. Это подтверждённое несоответствие fixture, но оно не доказывает автоматически первопричину всех остальных провалов.

## Полномочия и запреты
- Работай только в существующей ветке PR #164. Не создавай ветки или PR.
- Все команды установки, сборки, миграций и тестирования выполняй на GitHub-hosted Actions runners.
- Исправляй тестовые fixtures и доказанные runtime-дефекты, но не ослабляй production auth, RBAC, Tenant/Workspace admission, membership checks, API-key guard или webhook admission.
- Не отключай assertions, не меняй ожидаемые статусы без подтверждённого контракта, не сокращай 46 проверок и не подменяй реальные HTTP тесты mocks/unit tests.
- Используй только синтетические данные и эфемерные секреты; не допускай попадания credentials в логи или artifacts.
- Не меняй `main` и `Coordination`; не merge/close/deploy/rebase/force-push. После PASS оставь PR открытым.
- Не проси владельца запускать команды или выполнять техническую координацию. Самостоятельно анализируй, исправляй, коммить, запускай Actions, читай логи и повторяй.

## 120 обязательных этапов
1. [Failure evidence] Fetch live PR #164 metadata; confirm it is open, unmerged, and has the expected base/head branches.
2. [Failure evidence] Confirm current head SHA and latest workflow run; do not assume historical SHA is still current.
3. [Failure evidence] Confirm AST, typecheck, lint, colors and production build results.
4. [Failure evidence] Confirm REST API E2E and ordinary Tenant PG16/17 results.
5. [Failure evidence] Extract login A/B statuses and response bodies.
6. [Failure evidence] Extract workspace-switch A/B statuses and response bodies.
7. [Failure evidence] Group failures by shared root cause, not by raw assertion count.
8. [Failure evidence] Record cross-tenant CRUD status mismatches.
9. [Failure evidence] Record membership-revocation and parallel-request evidence.
10. [Failure evidence] Record post-restart SQL placement and search index evidence.
11. [Schema and fixture forensics] Fetch tenant-http.check.mjs at the exact current PR head.
12. [Schema and fixture forensics] Fetch integrations/types.ts at the exact current PR head.
13. [Schema and fixture forensics] Fetch server/secrets.ts at the exact current PR head.
14. [Schema and fixture forensics] Read credentialsFileSchema completely.
15. [Schema and fixture forensics] Read authBlockSchema and all nested schemas completely.
16. [Schema and fixture forensics] Confirm credentialsFileSchema requires version: 1 and credentials.
17. [Schema and fixture forensics] Confirm auth is an optional nested property of the envelope.
18. [Schema and fixture forensics] Confirm users/sessions/fails/apiKeys/audit belong inside auth.
19. [Schema and fixture forensics] Compare the current fixture shape with the actual schema.
20. [Schema and fixture forensics] Identify every concrete validation failure, if any.
21. [Runtime auth path] Trace readCredentialsGlobal from disk read to schema parse.
22. [Runtime auth path] Trace decryption and plaintext migration behavior.
23. [Runtime auth path] Determine the exact behavior when schema parsing fails.
24. [Runtime auth path] Trace readAuthBlock and its null/fallback behavior.
25. [Runtime auth path] Trace POST /api/auth/login validation and error responses.
26. [Runtime auth path] Verify userAccountSchema fields and role enum.
27. [Runtime auth path] Verify password hashing algorithm and salt format.
28. [Runtime auth path] Verify session schema and cookie creation.
29. [Runtime auth path] Verify auth block persistence after login.
30. [Runtime auth path] Prove whether malformed fixture is the login root cause using a focused regression test.
31. [Minimal fixture correction] Build a fixture matching the complete CredentialsFile envelope.
32. [Minimal fixture correction] Set version to the literal schema version.
33. [Minimal fixture correction] Provide a valid credentials map, even if empty.
34. [Minimal fixture correction] Nest synthetic users under auth.users.
35. [Minimal fixture correction] Nest sessions, fails, apiKeys and audit under auth.
36. [Minimal fixture correction] Validate the generated fixture with credentialsFileSchema.safeParse.
37. [Minimal fixture correction] Verify readAuthBlock returns both synthetic users.
38. [Minimal fixture correction] Verify fixture is written to the exact AIWS_DATA_DIR used by next start.
39. [Minimal fixture correction] Keep secrets synthetic, ephemeral and absent from logs.
40. [Minimal fixture correction] Do not alter production authentication rules to accommodate the fixture.
41. [Tenant and Workspace mapping] Inspect Tenant and Workspace migrations at the exact PR head.
42. [Tenant and Workspace mapping] Inspect saas_tenants schema and constraints.
43. [Tenant and Workspace mapping] Inspect saas_tenant_workspaces schema and constraints.
44. [Tenant and Workspace mapping] Inspect saas_tenant_memberships schema and constraints.
45. [Tenant and Workspace mapping] Inspect workspace_members schema and constraints.
46. [Tenant and Workspace mapping] Trace the production Tenant context resolver.
47. [Tenant and Workspace mapping] Trace the production Workspace switch route.
48. [Tenant and Workspace mapping] Confirm synthetic mappings meet actual approved-mapping requirements.
49. [Tenant and Workspace mapping] Confirm A and B have only their intended memberships.
50. [Tenant and Workspace mapping] Prove there is no implicit fallback to the default Workspace.
51. [API keys and webhooks] Inspect apiKeyEntrySchema and allowed workspace binding fields.
52. [API keys and webhooks] Trace v1 API key authentication and owner lookup.
53. [API keys and webhooks] Trace API key Tenant membership enforcement.
54. [API keys and webhooks] Verify key A is bound only to Workspace A.
55. [API keys and webhooks] Verify key B is bound only to Workspace B.
56. [API keys and webhooks] Verify default-bound, unbound and cross-bound keys are rejected.
57. [API keys and webhooks] Verify v1 A/B requests return only their own records.
58. [API keys and webhooks] Trace webhook creation and listing authorization.
59. [API keys and webhooks] Trace public webhook secret validation and documented response contract.
60. [API keys and webhooks] Do not weaken API-key or webhook admission to make tests pass.
61. [Isolation regression checks] Verify A creates its sentinel lead successfully.
62. [Isolation regression checks] Verify B creates its sentinel lead successfully.
63. [Isolation regression checks] Verify A/B list responses contain only their own records.
64. [Isolation regression checks] Verify B cannot read lead A by direct ID.
65. [Isolation regression checks] Verify B cannot update or delete lead A.
66. [Isolation regression checks] Verify forged workspaceId in request body cannot move records.
67. [Isolation regression checks] Verify forged workspaceId query cannot reveal foreign records.
68. [Isolation regression checks] Verify x-workspace header cannot reveal foreign records.
69. [Isolation regression checks] Verify A cannot switch into Workspace B.
70. [Isolation regression checks] Verify workspace discovery lists only the caller's authorized workspaces.
71. [Revocation, concurrency and persistence] Verify SQL membership revocation takes effect on the next protected request.
72. [Revocation, concurrency and persistence] Verify revoked B cannot use its prior session to access protected data.
73. [Revocation, concurrency and persistence] Verify revoked B API key is denied.
74. [Revocation, concurrency and persistence] Verify Tenant A session remains unaffected by B revocation.
75. [Revocation, concurrency and persistence] Verify membership restoration restores only the intended access.
76. [Revocation, concurrency and persistence] Inspect parallel request assertions for response content, not status alone.
77. [Revocation, concurrency and persistence] Verify interleaved A/B requests have no async-context leakage.
78. [Revocation, concurrency and persistence] Restart production next start while retaining PostgreSQL.
79. [Revocation, concurrency and persistence] Verify sessions and sentinel data survive process restart.
80. [Revocation, concurrency and persistence] Verify restart does not move Tenant data into the default pool.
81. [Physical storage and indexing] Inspect workspace_kv schema and all tenant/workspace filters.
82. [Physical storage and indexing] Verify Workspace A snapshot contains only A data.
83. [Physical storage and indexing] Verify Workspace B snapshot contains only B data.
84. [Physical storage and indexing] Verify no A/B sentinel row exists in the default pool.
85. [Physical storage and indexing] Inspect search_docs schema and workspace_id semantics.
86. [Physical storage and indexing] Verify search index rows are separated by workspace_id.
87. [Physical storage and indexing] Inspect all SQL queries used by acceptance evidence.
88. [Physical storage and indexing] Verify cleanup removes only synthetic fixture data.
89. [Physical storage and indexing] Verify migration warm-up remains idempotent on a clean database.
90. [Physical storage and indexing] Preserve SQL evidence in redacted workflow artifacts.
91. [Fix, commit and CI iteration] Make the smallest evidence-backed correction first.
92. [Fix, commit and CI iteration] Add regression coverage for valid CredentialsFile envelope parsing.
93. [Fix, commit and CI iteration] Add focused test for auth block availability through production read path.
94. [Fix, commit and CI iteration] Fix any separately proven Tenant/Workspace runtime defect without weakening controls.
95. [Fix, commit and CI iteration] Keep all 46 assertions and their security intent intact.
96. [Fix, commit and CI iteration] Review diff for unrelated edits and accidental secrets.
97. [Fix, commit and CI iteration] Commit changes only to the existing PR branch.
98. [Fix, commit and CI iteration] Push and wait for GitHub Actions on the new exact head SHA.
99. [Fix, commit and CI iteration] Read complete logs and artifacts for every failed job.
100. [Fix, commit and CI iteration] Repeat diagnosis, correction and CI until all mandatory checks pass or blocker is proven.
101. [Full verification and handoff] Run real-HTTP acceptance against PostgreSQL 16.
102. [Full verification and handoff] Require all 46 PG16 assertions to pass.
103. [Full verification and handoff] Run real-HTTP acceptance against PostgreSQL 17.
104. [Full verification and handoff] Require all 46 PG17 assertions to pass.
105. [Full verification and handoff] Run full REST API E2E suite.
106. [Full verification and handoff] Run typecheck, lint, color checks and production build.
107. [Full verification and handoff] Run ordinary Tenant acceptance and full Vitest on PG16.
108. [Full verification and handoff] Run ordinary Tenant acceptance and full Vitest on PG17.
109. [Full verification and handoff] Require the aggregate CORE gate to pass with no skipped mandatory jobs.
110. [Full verification and handoff] Verify every required job tested the final head SHA.
111. [Safety, evidence and closeout] Keep main and Coordination unchanged during implementation.
112. [Safety, evidence and closeout] Do not create a replacement branch or duplicate PR.
113. [Safety, evidence and closeout] Do not merge, close, deploy, rebase or force-push.
114. [Safety, evidence and closeout] Do not use production credentials, endpoints or customer data.
115. [Safety, evidence and closeout] Do not log passwords, tokens, API secrets or master keys.
116. [Safety, evidence and closeout] Do not disable, skip, quarantine or soften any mandatory check.
117. [Safety, evidence and closeout] Do not replace real HTTP tests with mocks or unit-only tests.
118. [Safety, evidence and closeout] Save redacted JSON reports and workflow artifact links.
119. [Safety, evidence and closeout] Write a concise evidence handoff in the PR branch with root cause, files, commits, runs and residual risks.
120. [Safety, evidence and closeout] Leave PR #164 open and report exact final SHA and verification links to the owner.

## Definition of Done
1. Credentials fixture соответствует реальной схеме и проходит runtime read path.
2. Все 46 real-HTTP assertions проходят на PostgreSQL 16 и 17.
3. Все прочие mandatory jobs проходят на точном финальном SHA; нет skipped/unknown jobs.
4. Tenant isolation доказана содержимым HTTP-ответов и физическим размещением данных, а не только статус-кодами.
5. Нет ослабления security controls; добавлены regression tests и redacted evidence.
6. PR #164 остаётся открытым; merge и deploy не выполняются.
7. При внешнем блокере приложены точные логи, SHA и недостающие действия; частичный PASS не называется завершением.
