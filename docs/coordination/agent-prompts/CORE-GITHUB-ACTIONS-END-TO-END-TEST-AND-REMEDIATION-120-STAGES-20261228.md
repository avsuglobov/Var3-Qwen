# CORE — GitHub-hosted end-to-end implementation and complete test execution

**Дата:** 2026-12-28  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Рабочая среда:** GitHub-hosted Actions runners only  
**Роль:** CORE — Architecture, Security, Database, Storage, API and System Changes  
**Требуемый объём:** ровно 120 этапов

## Главная цель
Не повторять read-only аудит. Построить и реально выполнить в GitHub Actions недостающий AST/TypeChecker/call-graph аудит и полную Tenant Isolation/security acceptance matrix, исправить обнаруженные дефекты в разрешённой области, запустить полный набор существующих и новых тестов на GitHub-hosted runners и оставить доказательства. Локальная среда агента не нужна и не должна использоваться как замена GitHub Actions.

## Обязательная среда выполнения
- Все команды сборки, установки зависимостей, AST-анализ, миграции и тесты выполнять только в GitHub Actions hosted runners.
- Использовать checkout точного event SHA, Node 22.x совместимой версии (не ниже 22.12) и `npm ci` из committed lockfile.
- PostgreSQL 16 и 17 поднимать как GitHub Actions service containers; health-check обязателен.
- Тестовые данные только синтетические, изолированные и очищаемые. Production credentials/data/endpoints запрещены.
- Результаты, логи, AST JSON, test reports и диагностические артефакты сохранять в GitHub Actions artifacts и ссылать в handoff.

## Полномочия и ограничения
Разрешено: создать отдельную рабочую ветку от live `main`; изменять в пределах CORE scope исходники, AST tooling, тесты, тестовые fixtures и GitHub Actions workflows; создавать коммиты и draft PR в `main`; запускать проверки через push/PR triggers и безопасные reruns. Все изменения — только в отдельной ветке.

Запрещено: commit/push в `main` или `Coordination`; merge/close PR; deploy; менять GitHub secrets, environments, repository settings, rulesets или branch protection; обращаться к production; использовать реальные клиентские данные; отключать/ослаблять/пропускать проверки. Если требуется изменение вне полномочий, остановить именно это изменение, зафиксировать доказательства и продолжить независимые проверки.

## Исполнение без промежуточных отчётов
Не отправляй владельцу промежуточные статусы, вопросы «продолжать?» или частичные handoffs. Самостоятельно выполняй цикл: изменение → push → GitHub Actions → чтение логов/артефактов → root cause → исправление → повторный запуск. Продолжай до PASS всех обязательных проверок либо до доказанного внешнего блокера. Не называй задачу завершённой, если хотя бы один mandatory gate skipped/not run/unknown.

## Критерии завершения
1. AST Program/TypeChecker/diagnostics/import-export graph/call graph реально выполнены на точном финальном SHA.
2. Tenant Isolation acceptance suite реально прошла на PostgreSQL 16 и 17.
3. Все существующие обязательные CORE checks, backend/API/security/DB suites прошли на точном финальном SHA.
4. Ни один тест не отключён, не ослаблен и не переведён в non-blocking.
5. Есть draft PR и полный evidence handoff; merge и deploy не выполняются.
6. AUDIT-008/009 и Tenant Isolation получают статус только по прямым доказательствам, не автоматически по зелёному CI.

## Предыдущие обязательные материалы
- `docs/coordination/agent-prompts/CORE-END-TO-END-AST-TENANT-SECURITY-REMEDIATION-20261228.md`
- `docs/coordination/agent-prompts/CORE-GITHUB-NATIVE-VERIFICATION-100-STAGES-20261228.md`
- `docs/coordination/handoffs/inbox/CORE-END-TO-END-AST-TENANT-SECURITY-REMEDIATION-HANDOFF-20261228.md`
- `docs/coordination/handoffs/inbox/CORE-GITHUB-NATIVE-VERIFICATION-HANDOFF-20261228.md`

## 120 обязательных этапов

1. Read the previous CORE end-to-end remediation prompt and both GitHub-native handoffs; extract every unresolved requirement without treating prior PASS as current.
2. Fetch live main, Coordination, PR #137 and all related branch heads; record exact SHAs and trees.
3. Inventory every workflow under .github/workflows from the exact main tree and identify triggers, permissions, concurrency and jobs.
4. Inspect package.json, lockfiles, scripts, tsconfig files and test configuration from the exact main SHA.
5. Inspect existing PostgreSQL 16/17 workflows, service health checks, migrations and test fixtures.
6. Inspect current security findings AUDIT-008 and AUDIT-009 and their source evidence.
7. Build a requirement-to-workflow matrix showing which tests run on which SHA and which are absent.
8. Identify every test suite skipped, conditional, optional, manual-only or excluded by path filters.
9. Record current workflow execution limits, permissions and available GitHub API operations without assuming dispatch support.
10. Create an evidence baseline document in the working branch before implementation.
11. Create a dedicated CORE remediation branch from the verified live main SHA; never commit to main or Coordination.
12. Use GitHub-hosted Actions runners as the only execution environment for repository commands and tests.
13. Use exact lockfile installation with npm ci; do not install global TypeScript or alter lockfile merely to make CI green.
14. Pin Node to the repository-supported version (>=22.12; use the supported current 22.x release) and report exact versions.
15. Ensure checkout uses the triggering commit SHA, not a floating branch ref, for all test jobs.
16. Add or adapt a dedicated workflow with pull_request and push triggers for the CORE working branch and relevant paths.
17. Use least-privilege workflow permissions and read-only defaults; grant contents write only if a job demonstrably needs it.
18. Add concurrency cancellation for superseded runs without cancelling unrelated workflows.
19. Add job timeouts and explicit dependency ordering; do not use continue-on-error for required checks.
20. Validate workflow YAML syntax and action references before pushing the branch.
21. Implement a reproducible TypeScript Compiler API AST audit entry point using the exact project TypeScript dependency.
22. Create a TypeScript Program from the repository's real tsconfig project graph, including referenced projects where applicable.
23. Fail closed on unresolved project files, compiler configuration errors and missing source roots.
24. Collect syntactic and semantic diagnostics and preserve machine-readable JSON output.
25. Build a deterministic source inventory with path, language, size and Git blob SHA.
26. Build import/export dependency edges using resolved module symbols rather than text-only grep.
27. Build function, method, callback and route-handler call graph edges using TypeChecker symbols.
28. Track dynamic imports, reflection, dependency injection and unresolved calls as explicit unknown edges.
29. Detect duplicate or shadowed authorization helpers and inconsistent tenant-context access paths.
30. Add unit tests for AST parsing, symbol resolution, aliases, re-exports, overloads and dynamic-call uncertainty.
31. Trace API route entry points to controllers, services, repositories and database operations.
32. Identify all tenant-scoped models, tables, queries, storage keys, caches and background jobs.
33. Trace tenant identity from authenticated principal through request context to every data-access boundary.
34. Verify tenant identity cannot be supplied or overridden by untrusted request body, query or headers.
35. Check every read, update, delete, list, export and bulk operation for tenant scoping.
36. Check raw SQL, ORM query builders, joins, aggregates and pagination for tenant predicate preservation.
37. Check nested relations and indirect lookups for cross-tenant leakage.
38. Check cache keys, object-storage paths, search indexes and job payloads for tenant partitioning.
39. Check audit logs and error responses for cross-tenant data disclosure.
40. Generate a traceability report linking route, call graph, data boundary, tenant guard and test evidence.
41. Build isolated synthetic Tenant A and Tenant B fixtures with unique non-sensitive sentinel records.
42. Run tests against PostgreSQL 16 in GitHub Actions service containers with deterministic health checks.
43. Run the same acceptance suite against PostgreSQL 17 in a separate matrix leg.
44. Prove Tenant A cannot read Tenant B records by direct ID, list, search, pagination and aggregate paths.
45. Prove Tenant A cannot update, delete, export or bulk-mutate Tenant B records.
46. Prove missing tenant context fails closed rather than widening a query.
47. Prove malformed, forged and mismatched tenant identifiers are rejected.
48. Prove background jobs and retries preserve the originating tenant boundary.
49. Prove transaction rollback and partial failure do not expose or reassign tenant-owned records.
50. Capture test names, totals, failures, PostgreSQL version, commit SHA and logs as retained artifacts.
51. Audit authentication and session-to-tenant binding for all protected API routes.
52. Audit RBAC atomic permissions, role assignments and own/team/org scopes against actual enforcement points.
53. Test privilege escalation, role substitution, stale membership and cross-tenant role reuse.
54. Test object-level authorization for direct identifiers and nested resources.
55. Test service-to-service and background worker authorization contexts.
56. Test rate-limit and quota accounting isolation between tenants.
57. Test subscription and plan entitlement checks cannot be bypassed by tenant switching.
58. Test file upload/download and storage access isolation, including guessed object keys.
59. Test webhook and integration callbacks for tenant binding and signature validation.
60. Add adversarial negative tests for every confirmed authorization boundary, without weakening existing tests.
61. Run all existing unit and integration test suites from the repository scripts on the exact branch SHA.
62. Run lint, formatting checks, TypeScript typecheck and compiler diagnostics.
63. Run production build and package validation.
64. Run all existing API/backend integration suites with required services.
65. Run existing PostgreSQL migration and schema validation workflows on PG16 and PG17.
66. Run existing entitlement, quota, billing and tenant-related suites without substituting unrelated green jobs.
67. Run all existing security E2E R4, R4b and R5 jobs independently of unrelated UI jobs.
68. Run dependency, secret-scanning and static-analysis workflows that are already configured and applicable.
69. Ensure test jobs execute even if a separate AST report job fails, while preserving an overall required gate that fails.
70. Record the full workflow run IDs, job IDs, step conclusions and artifacts for every required suite.
71. Fix AST tooling and workflow defects within the CORE branch until the complete AST pipeline executes successfully.
72. Fix test harness, fixtures and service orchestration defects that prevent valid tenant tests from executing.
73. Where a real product security defect is confirmed, implement the smallest in-scope remediation on the dedicated branch.
74. Add regression tests before or alongside each confirmed product security fix.
75. Do not alter product semantics merely to satisfy an incorrect test expectation; prove expected behavior from accepted requirements.
76. Do not weaken assertions, skip tests, mock the boundary under test or downgrade severity to obtain green results.
77. Do not suppress compiler diagnostics, lint rules or security findings without a documented justified fix.
78. After each correction rerun the narrow failing suite, then rerun the complete affected matrix.
79. Continue until all required checks pass or a genuine external blocker is evidenced.
80. Keep each change reviewable with focused commits and clear commit messages.
81. Verify that the workflow triggers automatically on pull_request for the dedicated branch.
82. Verify that workflow runs are attached to the exact branch head SHA and PR head SHA.
83. Verify PostgreSQL service containers are healthy before migrations and tests begin.
84. Verify dependency installation uses npm ci and the committed lockfile without network workarounds.
85. Verify test reports and AST outputs upload even on failure using always() while job conclusion remains truthful.
86. Verify artifact names include workflow, commit SHA and database matrix version.
87. Verify logs do not contain secrets, credentials, personal data or production records.
88. Verify no production endpoints, databases, secrets or customer data are accessed.
89. Verify the final required-check job depends on all mandatory jobs and fails if any is skipped or failed.
90. Verify a rerun of failed jobs does not misrepresent previous failed attempts as success.
91. Perform a clean full workflow run after all changes on the final branch head.
92. Run the complete PostgreSQL 16 and 17 matrix on the same final code SHA.
93. Run AST inventory, compiler diagnostics, dependency graph and call graph on that same final SHA.
94. Run the complete backend, API, authorization, security and database test suites on that same final SHA.
95. Compare final results with the baseline and list all resolved and unresolved findings.
96. Confirm AUDIT-008 status only from direct evidence; do not close it merely because CI is green.
97. Confirm AUDIT-009 status only from direct evidence; do not close it merely because CI is green.
98. Confirm tenant isolation verdict separately from generic CI status.
99. Create a draft PR with exact base/head SHAs, scope, risk, test matrix and run links.
100. Do not merge, deploy, alter repository settings or claim SaaS admission without explicit owner approval.
101. Prepare a complete handoff with executive verdict and exact source baseline SHA.
102. List every one of the 120 stages with PASS, FAIL, BLOCKED or NOT APPLICABLE and evidence.
103. Include all workflow run IDs, job IDs, step names, log URLs and artifact names.
104. Include AST counts, compiler diagnostics totals, inventory and graph artifact references.
105. Include PostgreSQL 16 and 17 results separately, including migration and acceptance test totals.
106. Include exact test commands as executed by GitHub Actions, not commands merely inferred from package scripts.
107. Include every code, test and workflow file changed with blob SHA and commit SHA.
108. Include PR URL, branch name, base SHA, head SHA and merge status.
109. Include remaining security findings and the evidence required to close each one.
110. State explicitly whether the result is PASS, PARTIAL or BLOCKED; never convert missing evidence into PASS.
111. Re-fetch the final branch head, PR metadata, workflow runs and artifacts through GitHub API.
112. Cross-check that every cited run's head_sha equals the final branch SHA or clearly identify matrix-specific commit differences.
113. Cross-check that no mandatory job was skipped, neutral, cancelled or absent.
114. Cross-check that no tests were disabled, filtered, quarantined or made non-blocking in the patch.
115. Cross-check the diff contains no secret, environment, production data or unrelated refactor.
116. Cross-check the PR is draft or open and has not been merged.
117. Upload the handoff and evidence index to the specified Coordination inbox path.
118. Fetch the uploaded handoff back from GitHub and verify its complete content and all 120 stage entries.
119. Publish one final owner-facing handoff only after all permitted work is complete; no interim status messages.
120. Stop only when all required checks are green or a precisely evidenced external blocker prevents further execution.

## Путь итогового handoff
`docs/coordination/handoffs/inbox/CORE-GITHUB-ACTIONS-END-TO-END-TEST-AND-REMEDIATION-HANDOFF-20261228.md`

В handoff включить: точные base/head SHA; все 120 этапов и статусы; ветку/PR; изменённые файлы и commit/blob SHA; все Actions run/job/step URLs; полные test totals; PostgreSQL 16 и 17 отдельно; AST inventory/diagnostics/graphs; ссылки на artifacts; список исправлений; остаточные риски; честный итог PASS/PARTIAL/BLOCKED. Если какой-либо тест не запущен, указать причину и не выдавать PASS.
