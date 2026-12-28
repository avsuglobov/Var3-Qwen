# DESIGN — PR #137: corrective execution for authentication migration and webhook E2E (120 stages)

**Repository:** `avsuglobov/Var3-Qwen`  
**Role:** DESIGN — UI, browser E2E, accessibility, test fixtures and CI evidence  
**Date:** 2026-12-28  
**Execution environment:** GitHub-hosted Actions runners only  
**Target branch:** `design/UI-002-skip-link-focus`  
**PR:** [#137](https://github.com/avsuglobov/Var3-Qwen/pull/137), base `main`  
**Scope:** resolve remaining full UI E2E regression failures; no merge or deployment.

## 1. Live baseline verified before issuing this prompt

- PR #137 is OPEN, not merged, mergeable, and targets `main`.
- Existing head branch: `design/UI-002-skip-link-focus`.
- Latest fetched PR HEAD: `920b8466f6d4f32b65c2a62480136b262c1cf798`.
- Latest push CI run: [52226027831](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52226027831) — FAILURE.
- Migration workflow run: [52226032888](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52226032888) — SUCCESS (PG16/PG17).
- On run 52226027831: Shell E2E PASS; Operations E2E PASS; Security R4/R4b/R5 PASS; quality/typecheck/lint/Vitest/color checks/AI eval/build PASS; PG16/PG17 entitlement jobs PASS; full UI Audit + Accessibility PASS; **Complete UI E2E regression FAIL**; aggregate required gate FAIL.
- Latest complete UI E2E log confirms stage 34 webhook receive assertion failed and stage 18 valid PIN migration session failed. Cascading failures: admin session write/reset/debug, admin creation of `viewer1`, stage 10 lead/task fixture for viewer checks, and final system `page.waitForFunction` timeout. The support checks that failed in earlier runs now pass.
- Evidence: run `52226027831`, job `161502985102`. The current log shows the exact failing assertions. The earlier failure list is historical; current Shell/Operations/support checks pass.
- Previous execution plan: `docs/coordination/agent-prompts/DESIGN-PR137-SINGLE-BRANCH-UI-REMEDIATION-120-STAGES-20261228.md`.
- Historical diagnostic handoff: `docs/coordination/handoffs/inbox/COORDINATOR-DESIGN-PR137-LIVE-REVALIDATION-AND-CORRECTION-BASELINE-20261228.md`. Its older SHA/run observations are historical; this prompt's live baseline supersedes them.

## 2. Mission

Continue the existing PR #137 task. Diagnose and fix the **real causes** of the remaining stage 18 and stage 34 failures, then rerun the complete mandatory test matrix on one exact final SHA. Stage 18 is the first priority because it validates the migration PIN gate, session establishment, administrator authentication and user provisioning. Stage 34 is second because it validates webhook secret enforcement and event delivery. Investigate the final system timeout as a possible cascade from authentication failures before treating it as an independent defect.

Do not limit work to a report: perform permitted DESIGN/UI/E2E/fixture corrections in the existing branch, commit and push them, run Actions, inspect logs and repeat. If source evidence proves a backend/API/security defect outside DESIGN authority, do not patch it; provide CORE a precise handoff and continue independent DESIGN-scope work.

## 3. Non-negotiable branch, governance and safety rules

- The only permitted working branch is `design/UI-002-skip-link-focus`.
- Do not create any branch, backup branch, temporary branch, fork, duplicate PR or alternate work branch.
- Do not change PR #137 base: it remains `main`.
- Do not modify `main`, `Coordination`, CORE branches or any other ref.
- Do not merge, close, retarget, deploy, release, reset, rebase, force-push, amend others' commits or rewrite history.
- If branch HEAD changes concurrently, stop writes and report the exact blocker; never work around it by creating another branch.
- Limit code changes to DESIGN-owned UI, browser E2E, accessibility, synthetic test fixtures and necessary CI orchestration. Do not change backend/API/DB/Tenant/billing/auth security semantics without separate CORE approval.
- Use GitHub-hosted Actions runners for install, build, browser tests and audit. Do not ask the owner to run local commands.
- Use synthetic isolated data only. No production/customer data, production credentials, live provider calls, real payments or external webhook targets.
- Never weaken assertions, remove tests, use skip/only/quarantine, relax thresholds, mask failures, use continue-on-error to conceal a required failure, or call skipped/not-run checks PASS.
- Do not claim manual accessibility checks unless actually performed by an authorized reviewer.
- Preserve evidence: exact SHA, run/job IDs, logs, screenshots, traces, artifacts and concise root-cause analysis.

## 4. Execution stages — exactly 120

1. Перепроверь PR #137: он должен оставаться OPEN и UNMERGED.
2. Перепроверь, что base PR #137 остаётся `main`; не меняй base.
3. Перепроверь существующую ветку `design/UI-002-skip-link-focus`.
4. Сверь PR head SHA с точным HEAD ветки; при расхождении останови любые записи.
5. Зафиксируй актуальные refs, timestamps, run IDs и conclusions в рабочем журнале.
6. Прочитай генеральный промпт DESIGN на Coordination и этот новый corrective prompt.
7. Прочитай live handoff `COORDINATOR-DESIGN-PR137-LIVE-REVALIDATION-AND-CORRECTION-BASELINE-20261228.md`.
8. Сверь исторические handoffs с актуальными логами; исторические диагнозы не считай текущими без повторного подтверждения.
9. Получить job matrix последнего CI run `52226027831`.
10. Получить полный лог job `Complete UI E2E regression suite (remaining suites)`.
11. Получить артефакты и summary полного UI E2E run, если доступны.
12. Зафиксировать PASS/FAIL каждой обязательной job на SHA `920b8466f6d4f32b65c2a62480136b262c1cf798`.
13. Подтвердить, что Shell E2E прошёл на этом SHA.
14. Подтвердить, что Operations E2E прошёл на этом SHA.
15. Подтвердить Security R4, R4b и R5 на этом SHA.
16. Подтвердить quality/typecheck/lint/Vitest/color checks/build на этом SHA.
17. Подтвердить PostgreSQL 16 и 17 на этом SHA.
18. Подтвердить Full UI Audit и Accessibility только по завершённому run и артефактам.
19. Не считать aggregate gate PASS, пока полный UI E2E regression не PASS.
20. Не объявлять PR готовым по зелёным отдельным jobs при красной обязательной job.
21. Составить перечень точных failing assertions из последнего полного UI regression.
22. Сопоставить строки логов с тестовыми файлами и точными сценариями.
23. Разделить дефекты приложения, дефекты тестов, ошибки fixtures, race conditions и инфраструктурные причины.
24. Для каждого падения указать воспроизводимость и минимальный причинный контекст.
25. Не вносить массовые speculative fixes до подтверждения первопричин.
26. Сначала изучить auth/session middleware, PIN gate, migration mode и session cookie contract.
27. Проследить успешный путь ввода корректного PIN от UI до API.
28. Проверить HTTP status, response body и headers ответа на корректный PIN.
29. Проверить, создаётся ли ожидаемая миграционная сессия.
30. Проверить атрибуты cookie: name, path, domain, SameSite, Secure, HttpOnly и срок действия.
31. Проверить, отправляет ли браузер cookie в последующий запрос к защищённому API.
32. Проверить, не теряется ли cookie между навигацией, fetch и server-side route.
33. Проверить, соответствует ли session validation текущему migration-mode state.
34. Проверить, не сбрасывается ли миграционная сессия при обновлении состояния PIN.
35. Проверить, не расходятся ли UI endpoint и API endpoint по ожидаемому формату ответа.
36. Проверить серверные логи и browser console для успешного PIN сценария.
37. Проверить сетевые запросы и response headers для PIN сценария в Playwright trace.
38. Проверить изоляцию auth fixtures между тестами и свежими browser contexts.
39. Проверить, что тест действительно использует корректный PIN из synthetic fixture.
40. Проверить отсутствие случайного reuse старой cookie или старого состояния приложения.
41. Проверить, что миграционный экран не скрывается до подтверждённой сервером сессии.
42. Исправить подтверждённую причину корректного PIN failure без обхода auth gate.
43. Не менять security policy, не отключать PIN gate и не подменять проверку фиктивным unlocked state.
44. Добавить регрессионный тест на корректный PIN и серверно подтверждённую миграционную сессию.
45. Добавить проверку отсутствия сессии до PIN и сохранения закрытого состояния при ошибочном PIN.
46. Проверить переход migration mode → создание первого администратора.
47. Проверить, что слабый пароль по-прежнему блокирует создание администратора.
48. Проверить атомарность создания администратора и выдачи первой admin session.
49. Проверить, что PIN после успешной миграции действительно отключён по контракту.
50. Проверить вход администратора с корректными credentials после миграции.
51. Проверить cookie и server-side identity после входа администратора.
52. Проверить, что UI отражает admin identity только после подтверждения API.
53. Проверить разрешённую admin-запись synthetic record и её сохранение.
54. Проверить reset/debug endpoints под admin session и ожидаемые permission checks.
55. Проверить создание пользователя `viewer1` с HTTP 201.
56. Проверить, что `viewer1` создаётся с ожидаемой ролью и без лишних прав.
57. Проверить, что admin может создавать пользователя, а не-admin не может.
58. Проверить, что последующие viewer fixtures используют созданного пользователя, а не отсутствующую запись.
59. Проверить этап 10: создание synthetic lead/task для viewer read-only checks.
60. Проверить viewer read-only: чтение разрешено в заявленном scope.
61. Проверить viewer read-only: запись, изменение и удаление запрещены.
62. Проверить, что отрицательные auth tests проверяют реальные 401/403, а не только текст UI.
63. Добавить независимые регрессионные проверки PIN migration session, admin login и viewer provisioning.
64. Проверить тесты на параллельный запуск и очистку созданных пользователей/сессий.
65. Изучить фактический контракт webhook receive endpoint по текущему исходному коду.
66. Установить точный endpoint и метод, используемые этапом 34.
67. Установить способ передачи webhook secret и точный формат подписи/токена.
68. Проверить отсутствие секрета: endpoint должен возвращать ожидаемый 401.
69. Проверить валидный секрет: endpoint должен возвращать ожидаемый 200.
70. Проверить, что UI fixture передаёт секрет тем же способом, который определён контрактом.
71. Проверить, что секрет не попадает в URL, логи, UI после первичного показа или артефакты.
72. Проверить, что событие приёма создаёт ожидаемую notification запись.
73. Проверить, что notification появляется в колокольчике в пределах тестового состояния.
74. Проверить, что webhook принадлежит ожидаемому workspace/tenant context тестовой среды.
75. Проверить malformed payload и ожидаемый безопасный отказ.
76. Проверить неизвестный webhook ID и ожидаемый безопасный отказ.
77. Проверить PATCH enable/disable по контракту API.
78. Проверить, что выключенный webhook отклоняет приём с ожидаемым 409.
79. Проверить, что удалённый webhook больше не принимается.
80. Проверить идемпотентность или duplicate handling, если она предусмотрена контрактом.
81. Не менять backend semantics ради прохождения устаревшего UI ожидания.
82. Если обнаружен backend/API дефект вне DESIGN scope, зафиксировать evidence и передать CORE без самостоятельного изменения.
83. Если тест устарел, доказать это контрактом, документацией и существующими consumers до изменения assertion.
84. Добавить регрессионные проверки valid/invalid secret и event emission.
85. Повторить этап 34 отдельно на чистых synthetic fixtures.
86. Проверить, что прежние support UI проверки остаются PASS и не регрессируют.
87. Проверить реестр статусов функций на согласованность с текущим webhook behavior.
88. Проверить системный E2E timeout: определить точный `page.waitForFunction` и ожидаемый predicate.
89. Не увеличивать timeout без доказанной причины и измерения фактического времени.
90. Проверить, не зависит ли predicate от запроса, который уже завершился ошибкой.
91. Проверить readiness fixture, server startup и очистку данных для system suite.
92. Проверить, не является ли timeout каскадным последствием auth failure этапа 18.
93. После исправления auth повторить system suite, чтобы отделить первичную ошибку от каскадных.
94. Проверить последовательный запуск полного набора и отсутствие загрязнения между suites.
95. Проверить параллельные jobs на общие file-store paths, ports, users и fixture IDs.
96. Обеспечить уникальные synthetic IDs и отдельный data directory для каждого run/job.
97. Проверить гарантированную очистку disposable data даже при падении теста.
98. Сохранить Playwright traces, screenshots, browser console и network diagnostics при failure.
99. Проверить, что артефакты не содержат секретов, персональных или production данных.
100. Сверить новые изменения только с UI/E2E/accessibility scope.
101. Не менять API, backend, DB, Tenant, billing или security semantics без отдельного согласования CORE.
102. Не менять workflow так, чтобы обязательные jobs могли пропускаться или игнорироваться.
103. Проверить aggregate gate: каждый обязательный job должен быть required и fail-closed.
104. Проверить, что skipped, cancelled, timed out и missing jobs не трактуются как PASS.
105. Проверить, что повторный run действительно использует новый exact HEAD SHA.
106. После каждого исправления запускать наиболее узкий релевантный тест для диагностики.
107. После диагностического PASS запускать весь полный UI E2E regression.
108. После каждого изменения запускать Shell E2E.
109. После каждого изменения запускать Operations E2E.
110. После auth/webhook изменений повторять соответствующие Security E2E R4/R4b/R5.
111. Повторять quality/typecheck/lint/Vitest/color checks/build на финальном SHA.
112. Повторять PostgreSQL 16 и PostgreSQL 17 обязательные workflows на финальном SHA.
113. Повторять полный UI Audit и Accessibility на финальном SHA.
114. Проверить screenshots/trace для skip-link focus, Tab, Shift+Tab и Enter.
115. Проверить доступность в light и dark themes на предусмотренных viewport sizes.
116. Не заявлять ручную screen-reader/forced-colors/zoom проверку без реального свидетельства.
117. Собрать итоговую матрицу каждого suite: SHA, run ID, job ID, conclusion и artifact.
118. Сопоставить все обязательные проверки с одним и тем же финальным SHA.
119. Проверить git diff на случайные изменения и scope creep.
120. Проверить, что PR #137 всё ещё открыт и не объединён.

## 5. Required final report

1. Final branch and exact HEAD SHA; confirm PR #137 remains OPEN, unmerged, base `main`.
2. Root cause of stage 18 valid PIN migration-session failure, with source path/line references and trace/log evidence.
3. Root cause of admin login/session, admin write/reset/debug and `viewer1` creation failures; distinguish primary failures from cascades.
4. Root cause of stage 34 webhook receive failure, including exact expected/actual HTTP behavior and secret transport contract.
5. Whether the system timeout was a cascade or independent issue, with evidence.
6. All commits created in the existing branch and concise change summary.
7. Complete mandatory test matrix on the same final SHA: Shell, Operations, every UI E2E suite, Security R4/R4b/R5, quality, PG16, PG17, full UI Audit, Accessibility and aggregate gate.
8. Exact workflow run IDs, job IDs, conclusions and artifact links.
9. Remaining risks and any CORE-owned blockers with a precise handoff; do not silently cross role boundaries.
10. Explicit statement: no merge, retarget, deployment or production action performed.

**Completion criterion:** all mandatory checks PASS on one exact final SHA, or a specific external/CORE-owned blocker is proven and documented. A green subset is not completion. Do not merge PR #137; owner approval is separate.
