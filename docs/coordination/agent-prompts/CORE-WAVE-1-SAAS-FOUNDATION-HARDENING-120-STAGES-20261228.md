# CORE Wave 1 — SaaS Foundation Hardening

**Task ID:** CORE-W1-SAAS-FOUNDATION-20261228  
**Role:** Z.ai CORE — implementation, defect correction, tests and technical handoff  
**Repository:** `avsuglobov/Var3-Qwen`  
**Coordination:** `Coordination`  
**Product base:** exact live `main` SHA must be re-read at task start; the coordinator's last observed main SHA was `e626c4845b54188b74ac89c91877cdb758bfb21a`, not a permanent authorization or substitute for live verification.

## Mission
Complete one coherent implementation wave for SaaS Foundation hardening: Tenant/Workspace resolution and membership, authentication/session lifecycle, server-side authorization, Tenant fencing across existing API/DB/storage/search/async paths, lifecycle/operator boundaries, and directly related API-contract and test polish. Implement, test, fix, retest, and provide evidence. This is not a generic audit and not a request to repeat completed work.

## Mandatory governance
Before any analysis, planning, edits, commands or tests, read and execute `docs/coordination/AGENT_MANDATORY_GATE.md` in live `Coordination` completely. Read the current roadmap, next steps, blockers, decisions, branch registry, contracts, baseline, migration register and relevant handoffs. Record exact live Coordination/main SHA and the full starting baseline. This prompt is the owner's bounded task request for this wave; it does not authorize actions expressly reserved for separate approval below. If a newer owner decision or live Coordination instruction conflicts with this scope, stop and request coordinator clarification rather than guessing.

Create/use only one task branch named `core/CORE-W1-SAAS-FOUNDATION` from the exact live main SHA, after checking the name is free and recording the branch in the required registry only if the gate permits that update. If branch creation is not authorized by the current gate or the branch already exists with unexpected history, STOP/BLOCKED. Do not use preparation, archive, audit or another agent's branch. One task, one branch, one PR. Do not merge.

## Included scope
- Tenant and Workspace resolution using only currently approved identity sources and mappings.
- Membership lifecycle and existing Tenant/Workspace lifecycle behavior.
- Authentication and session expiry, refresh, revocation, logout and replay protection according to existing approved semantics.
- Server-side authorization, existing roles/atomic permissions/scopes and platform-operator separation.
- Tenant fencing in existing API, DB, storage, cache, search, files and asynchronous worker paths.
- Existing API error/HTTP/retry/pagination/conflict contracts where changes are directly required for the above and can be made compatibly.
- Directly related code cleanup, removal of dead/duplicate paths when proven safe, observability that does not expose secrets, and regression tests.
- PostgreSQL 16/17, real-HTTP, concurrency, negative cross-tenant and security acceptance evidence.

## Newly confirmed CORE acceptance targets from DESIGN PR #137
The coordinator reviewed DESIGN handoff `docs/audits/PR137-DESIGN-POLISH-AND-FULL-TESTS-120-STAGES-20261228.md` at head `bd8491b15d79815bc69feb9a977506f69e6d4973` (PR #137 remains open and blocked). Treat the following as explicit Wave 1 acceptance targets, not as permission to weaken controls:

1. **Webhook acceptance / DESIGN stage 34:** investigate `web/app/api/hook/[id]/route.ts` and `publicRouteWorkspace("hook", id)`. Provide a disposable PostgreSQL 16/17 test fixture with clearly synthetic Tenant/Workspace mapping and a test webhook identity only if this can be done without inventing production/Data Owner mappings or changing webhook admission semantics. Prove the intended unauthenticated/valid-secret HTTP outcomes (401/200) in real HTTP tests. If the required identity/mapping depends on TC-0201..TC-0205 or an unapproved route decision, stop and mark BLOCKED with the exact dependency; do not bypass the guard or change expected behavior to make tests green.
2. **User provisioning / DESIGN stage 18:** investigate `POST /api/auth/users`, `guardSystemApi`, `hasRuntimePlatformOperatorGrant` and current permission/role contracts. Establish whether the existing approved contract requires a Platform Operator grant or a tenant-scoped user-management permission. Do not infer the answer, mint a grant, or broaden ordinary tenant-admin powers. If no approved decision/test identity exists, submit a concise decision proposal to the coordinator and leave the dependent acceptance BLOCKED. Once an approved contract and disposable test identity are available, prove ordinary tenant admin is denied and the authorized operator path succeeds.
3. Re-run the exact DESIGN regression/system acceptance after these dependencies are resolved; do not edit the DESIGN branch or its tests from CORE. Return the evidence to the coordinator so DESIGN can perform its own final rerun.

These targets are within the Tenant/Workspace, authorization and operator-boundary scope of Wave 1. They do not authorize PR #137 rebase, merge, or any production action.

## Explicit exclusions and hard stops
- Do not invent, infer or fabricate Data Owner mappings; TC-0201–TC-0205 remain blocked until the signed/approved package is actually available and validated.
- Do not execute, apply, stage or prepare an executable migration for TC-W4-001; no SaaS route admission or route cutover.
- Do not enable customer-data access, production/staging operations, production DDL, deployment, release or irreversible actions.
- Do not decide RPO/RTO, backup cadence/retention, RF providers, object storage, key custody or DR topology. Existing owner-approved storage constraints may be respected, but unapproved design choices remain proposals.
- Do not activate payment, AI provider integrations, new SaaS capabilities or third-party marketplace behavior.
- Do not weaken auth, RBAC/ABAC, Tenant fencing, webhook admission, security tests, required checks or CI to obtain green results.
- Do not modify PR #136, PR #137, DESIGN files or another workstream's branch.
- Do not claim independent closure of AUDIT-008/009; author tests are not independent audit.
- Do not perform merge/rebase/cherry-pick/force-push or update main.

## Definition of done
1. Every included area has a code-to-test traceability record.
2. Positive and negative Tenant/Workspace isolation tests pass, including real HTTP and PostgreSQL 16/17 where supported.
3. Auth/session revoke, expiry, refresh, race and replay cases are tested.
4. Server-side authorization is proven on direct API calls, not inferred from UI visibility.
5. Search, storage, files and async paths are either proven tenant-scoped or explicitly listed BLOCKED/NOT IMPLEMENTED with evidence.
6. Existing API consumers remain compatible; unresolved contract decisions are escalated, not silently changed.
7. All applicable typecheck, lint, unit, integration, security, AST, build and hosted CI checks pass on the final exact SHA; no skipped test is represented as PASS.
8. Technical handoff is saved in live Coordination inbox and verified by a second fetch.
9. PR is opened against main only if permitted by the gate; it remains unmerged. If PR creation is not authorized, stop before creating it and provide a ready-to-review branch/evidence handoff.
10. Final report distinguishes IMPLEMENTED, TESTED, VERIFIED, BLOCKED, NOT RUN and ACCEPTED BY OWNER; no owner acceptance is self-assigned.

## Required execution plan — 120 stages

### Phase 1 — Preflight и baseline
1. Прочитать AGENT_MANDATORY_GATE.md целиком и выполнить все обязательные действия.
2. Получить live HEAD Coordination и main через GitHub API и записать SHA.
3. Прочитать MASTER_DEVELOPMENT_ROADMAP.md, PROJECT_NEXT_STEPS.md, BLOCKERS.md, DECISIONS.md.
4. Прочитать BRANCH_SYNC_MATRIX.md, LIVE_BRANCH_REGISTRY.md, README.md, WORKSTREAMS.md.
5. Прочитать HANDOFF_REGISTER.md, INTEGRATION_STATUS.md, INTEGRATION_CONTRACTS.md, BASELINE.md и MIGRATION_REGISTER.md.
6. Изучить все актуальные CORE handoffs по Tenant isolation, Auth, Authorization, Storage и API contracts.
7. Проверить live PR #136 и #137, связанные ветки и актуальные статусы; не менять их.
8. Проверить live main SHA и workflow evidence; не переносить PASS со старых SHA.
9. Сопоставить фактический код main с handoffs и выявить уже реализованные части.
10. Зафиксировать стартовый baseline, scope, approvals, blockers, unknowns и план; при конфликте источников остановиться и запросить координатора.

### Phase 2 — Tenant и Workspace resolution
11. Составить карту всех входных точек, где определяется Tenant.
12. Составить карту всех входных точек, где определяется Workspace.
13. Проверить, что клиентские Tenant/Workspace IDs не принимаются как источник полномочий.
14. Проверить серверный порядок разрешения Tenant и Workspace.
15. Проверить поведение при отсутствующем Tenant context.
16. Проверить поведение при отсутствующем Workspace context.
17. Проверить неоднозначные и конфликтующие Tenant/Workspace identifiers.
18. Проверить membership перед выдачей Workspace-scoped данных.
19. Проверить изоляцию при смене Workspace в рамках одной сессии.
20. Исправить только подтверждённые дефекты в пределах согласованных идентификаторов; неизвестные mappings оставить BLOCKED.

### Phase 3 — Membership и lifecycle
21. Инвентаризировать модели и API membership.
22. Проверить создание membership и его уникальность.
23. Проверить удаление и отзыв membership.
24. Проверить блокировку пользователя и влияние на активные запросы.
25. Проверить статусы Tenant и Workspace в серверных контрактах.
26. Проверить запрет операций для pending Tenant.
27. Проверить запрет операций для suspended/disabled Tenant.
28. Проверить поведение при архивированном или недоступном Workspace.
29. Проверить конкурентные изменения membership и lifecycle.
30. Исправить дефекты без создания новых lifecycle-состояний без owner decision.

### Phase 4 — Auth и session lifecycle
31. Инвентаризировать механизмы входа, refresh, logout и session storage.
32. Проверить криптографическую и серверную проверку session identity.
33. Проверить срок действия сессии на каждом защищённом запросе.
34. Проверить отзыв сессии и немедленное прекращение доступа.
35. Проверить refresh после отзыва.
36. Проверить повторное использование старого refresh/session token.
37. Проверить logout одного устройства и предусмотренное поведение остальных сессий.
38. Проверить смену пароля/учётных данных и инвалидацию сессий согласно существующему контракту.
39. Проверить гонки refresh/revoke и повторные запросы.
40. Добавить недостающие тесты и исправить дефекты без изменения утверждённой auth-семантики.

### Phase 5 — Server-side authorization
41. Составить матрицу защищённых операций и проверок полномочий.
42. Инвентаризировать atomic permissions и существующие роли.
43. Проверить default-deny для неизвестных или отсутствующих permissions.
44. Проверить, что UI visibility не используется как граница безопасности.
45. Проверить authorization на каждом mutation endpoint.
46. Проверить authorization на read/list endpoints.
47. Проверить scope own/team/org там, где он уже определён контрактом.
48. Проверить запрет повышения полномочий через подмену role/permission fields.
49. Проверить operator-only операции и отделение platform operator от tenant roles.
50. Добавить негативные тесты на прямой API обход и исправить подтверждённые пробелы.

### Phase 6 — Tenant fencing: API, DB и Storage
51. Составить inventory API handlers и сервисов, работающих с Tenant-owned данными.
52. Проверить Tenant predicate во всех read paths.
53. Проверить Tenant predicate во всех write/update/delete paths.
54. Проверить защиту от IDOR через подмену record IDs.
55. Проверить DB access patterns и границы транзакций.
56. Проверить, что storage keys и lookup paths не допускают cross-tenant доступа.
57. Проверить кэширование и cache keys на Tenant/Workspace scope.
58. Проверить экспорт, вложения и скачивание файлов на tenant fencing.
59. Проверить отсутствие утечек через ошибки, логи и диагностические ответы.
60. Исправить доказанные нарушения; не менять storage topology, providers или DR-политику.

### Phase 7 — Search и async workers
61. Инвентаризировать search/index/retrieval consumers, затрагивающие tenant data.
62. Проверить Tenant/Workspace filtering в поисковых запросах.
63. Проверить повторную проверку прав после получения search results.
64. Проверить фоновые jobs на явную tenant identity.
65. Проверить невозможность принять tenant identity из недоверенного payload без валидации.
66. Проверить retry/replay фоновых задач на сохранение tenant scope.
67. Проверить обработку отсутствующего/некорректного tenant context в worker.
68. Проверить очереди, события и outbox consumers на tenant boundary.
69. Добавить cross-tenant negative tests для search и workers.
70. Исправить только подтверждённые дефекты; отложенные подсистемы явно пометить NOT IMPLEMENTED/BLOCKED.

### Phase 8 — API contracts и безопасная полировка
71. Инвентаризировать существующий ApiErrorCode catalog и HTTP mapping.
72. Сверить фактические ответы API с текущими контрактными документами.
73. Проверить 400/401/403/404/409/422/429/5xx semantics на затронутых endpoints.
74. Проверить, что ошибки не раскрывают чужие Tenant/Workspace existence или внутренние данные.
75. Проверить конфликтные ответы и stale update behavior там, где контракт уже существует.
76. Проверить пагинацию и tenant-scoped filtering на list endpoints.
77. Проверить Retry-After и rate-limit response handling.
78. Убедиться, что mutation requests не повторяются автоматически при неизвестном результате.
79. Проверить backward compatibility для реальных UI consumers, не меняя response shape без согласования.
80. Обновить только согласованные контракты и тесты; спорные DTO/error semantics вынести координатору.

### Phase 9 — Platform operator и административные границы
81. Инвентаризировать operator endpoints и фактические потребители.
82. Проверить operator authentication отдельно от tenant membership.
83. Проверить строгую authorization для pending Tenant read/list.
84. Проверить pagination и фильтрацию operator queues.
85. Проверить запрет tenant user на operator endpoints.
86. Проверить отсутствие утечки секретов и избыточных персональных данных в operator DTO.
87. Проверить audit trail для чувствительных административных операций.
88. Проверить блокировку и активацию только через существующие разрешённые переходы.
89. Добавить тесты 401/403 и privilege escalation.
90. Не добавлять новые административные полномочия или массовые операции без owner decision.

### Phase 10 — Тестирование и доказательства
91. Составить traceability matrix требований волны к коду и тестам.
92. Добавить unit tests для resolution, membership, session и authorization.
93. Добавить integration tests с PostgreSQL 16.
94. Добавить integration tests с PostgreSQL 17.
95. Добавить real-HTTP positive Tenant acceptance.
96. Добавить real-HTTP negative cross-tenant acceptance.
97. Проверить cross-workspace и role-scope отрицательные сценарии.
98. Проверить revoke/expiry/race/replay сценарии.
99. Проверить конкурентные read/write операции и отсутствие утечек.
100. Повторить все релевантные проверки на конечном commit SHA и сохранить workflow IDs/artifacts.

### Phase 11 — Регрессия и качество
101. Выполнить typecheck и исправить ошибки, относящиеся к scope.
102. Выполнить lint и исправить ошибки, относящиеся к scope.
103. Выполнить unit/integration suites и устранить регрессии.
104. Выполнить security suites R4/R4b/R5 и сохранить evidence.
105. Выполнить AST/call-graph checks, если они входят в текущие required workflows.
106. Выполнить production build.
107. Проверить миграционные workflows только в disposable CI PostgreSQL окружениях.
108. Убедиться, что ни один тест не отключён, не ослаблен и не переписан ради PASS.
109. Проверить отсутствие изменений в security semantics, auth/RBAC/Tenant fencing и webhook admission без решения.
110. Сформировать итоговый перечень PASS/FAIL/BLOCKED/SKIPPED/NOT RUN с привязкой к SHA.

### Phase 12 — Handoff и завершение волны
111. Подготовить перечень реализованных изменений с точными файлами и commit SHA.
112. Подготовить перечень тестов, workflow run IDs и evidence artifacts.
113. Подготовить обновлённую матрицу API/auth/tenant contracts для координатора.
114. Зафиксировать все неизвестные mappings и внешние approvals как BLOCKED, не подменяя их фиктивными значениями.
115. Отдельно перечислить Storage DR, RPO/RTO, providers, key custody и object storage как вне scope.
116. Отдельно перечислить TC-0201..TC-0205 и TC-W4-001 как внешние gates, не выполнять их.
117. Отдельно указать AUDIT-008/009: независимая проверка не заменяется собственными тестами исполнителя.
118. Сохранить уникальный handoff в docs/coordination/handoffs/inbox/ на ветке Coordination; не редактировать общие реестры.
119. Проверить повторным fetch, что handoff доступен в live Coordination; если нет — BLOCKED.
120. Передать координатору точные PR/branch/SHA и результаты; не выполнять merge, rebase, deployment, migration или production action.

## Final report format
- Task ID; start/end Coordination SHA; start/end main SHA; task branch and head SHA.
- PR URL/state, if permitted; commits and changed-file summary.
- Each of the 120 stages: completed / blocked / not run with concise evidence.
- Test matrix by PostgreSQL version, command/workflow run ID, result and artifact URL.
- Security findings fixed, residual risks, and regression coverage.
- API/UI compatibility observations, including actual consumers of `GET /api/saas/product-blocks/ai` only if evidence is gathered in this wave; do not change unrelated consumers.
- Explicit unresolved gates: AUDIT-008/009 independent review; TC-0201–TC-0205; TC-W4-001; Storage DR owner decisions; authenticated browser acceptance with DESIGN.
- Exact handoff path and confirmation that it was fetched from live Coordination.
- No merge/deploy/migration/production action performed.
