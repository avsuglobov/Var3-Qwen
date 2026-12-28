# DESIGN — PR #137: исправление фактических CI-падений авторизации и webhook (120 этапов)

**Дата:** 2026-12-28  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Единственная рабочая ветка:** `design/UI-002-skip-link-focus`  
**PR:** #137, base `main`; не менять base и не объединять.  
**Последний проверенный HEAD:** `73441f23dc0db1f59eaea29c6dda189844216d01`.  
**Последний полный CI:** [52230138553](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52230138553), FAILURE.  
**Падающая job:** [161515925743](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52230138553/job/161515925743).  
**Актуальность:** перед каждым действием заново прочитать PR, HEAD, workflow и статус; приведённый SHA/run — диагностическая исходная точка, не обещание текущего HEAD.

## 1. Мандат и критерий результата

1. Прочитай этот документ полностью и зафиксируй его 120 этапов как обязательный план исполнения.
2. Проверь доступ к GitHub branch, PR, Actions, job logs, artifacts и возможности коммита.
3. Проверь PR #137: OPEN, NOT MERGED, base `main`, текущий head SHA и mergeability.
4. Убедись, что работаешь только в существующей ветке `design/UI-002-skip-link-focus`.
5. Не создавай ветки, форки, временные PR или дублирующие PR.
6. Не меняй `main`, `Coordination`, CORE-ветки, настройки репозитория и branch protection.
7. Не выполняй merge, close, retarget, deploy, release, rebase, force-push или переписывание истории.
8. Сохраняй UI-002 skip-link/focus поведение; не расширяй продуктовый scope без отдельного решения владельца.
9. Не меняй backend/API/auth/session/Tenant/Workspace/RBAC/Platform Operator/webhook security semantics: это зона CORE.
10. Итогом должен быть полный точный-SHA CI PASS либо доказанный и документированный внешний/CORE blocker; промежуточный успех не считать завершением.

## 2. Проверка нового падения и доказательств

11. Повтори получение live PR #137 metadata и запиши head/base SHA, число commits/files и состояние.
12. Найди все Actions runs для текущего HEAD по push и pull_request; не ограничивайся старым run.
13. Определи самый свежий полный CI run, его checkout SHA, event, conclusion и URL.
14. Получи jobs этого run и составь матрицу всех jobs с conclusion.
15. Получи steps падающей Complete UI E2E regression job.
16. Скачай/прочитай полный job log и относящиеся к нему артефакты, если GitHub-доступ позволяет.
17. Выдели первичные FAIL assertions отдельно от последующих cascade failures и timeout.
18. Сопоставь каждое падение с точным файлом, строкой, HTTP endpoint и fixture state.
19. Не переноси выводы старых run на новый SHA без повторной проверки.
20. Запиши краткий evidence note с run/job IDs, SHA, ссылками и временными метками в репозитории.

## 3. Подтверждённая картина этапа 18

21. Учти, что текущий run сообщает PASS для open/unlocked режима и PIN-gate без пользователей.
22. Учти PASS для изолированности cookie: клиент без cookie получает locked state.
23. Учти PASS для migration screen без sidebar и отказа при неверном PIN.
24. Учти PASS для корректного PIN и создания серверной migration session.
25. Учти PASS для первого admin bootstrap, отключения PIN и первичного admin session status.
26. Учти PASS для перехода auth status в users mode и отказа повторного PIN login.
27. Учти PASS для неверного пароля с ожидаемой ошибкой.
28. Зафиксируй FAIL после повторного admin login: admin write/reset/debug expectations не выполняются.
29. Зафиксируй FAIL создания `viewer1` (ожидался HTTP 201) и зависимые Lead/Task fixtures.
30. Зафиксируй timeout ожидания viewer login как вероятную каскадную ошибку после неуспешного provisioning; докажи это по логу и состоянию пользователя.

## 4. Диагностика auth и допустимые DESIGN исправления

31. Прочитай актуальный `web/e2e/system.check.mjs` целиком вокруг auth сценария.
32. Прочитай актуальные `web/app/api/auth/login/route.ts` и `web/app/api/auth/bootstrap/route.ts` только для понимания контракта, не редактируя их.
33. Прочитай `web/lib/server/auth.ts` и документированные guard semantics, не меняя их.
34. Прочитай `web/app/api/auth/users/route.ts` и выясни фактический guard, не меняя его.
35. Проверь, как E2E выполняет `POST /api/workspaces/switch` после bootstrap/login и какой ответ/сессия получаются.
36. Проверь, имеет ли созданный admin активный Workspace ID в server-confirmed auth status.
37. Проверь, существует ли durable Tenant mapping для выбранного Workspace в текущем E2E driver.
38. Проверь, почему admin write/reset/debug проверяются одним общим assertion и разнеси диагностику по независимым операциям без ослабления ожидаемых security outcomes.
39. Проверь, почему user provisioning endpoint требует Platform Operator grant, а не Tenant admin permission; зафиксируй контрактное расхождение для CORE.
40. Не создавай фиктивного Platform Operator, не подменяй cookie/claims и не отключай guard ради зелёного теста.

## 5. Исправление E2E контракта и fixture на стороне DESIGN

41. Сопоставь тестовый путь с реально документированным пользовательским migration journey.
42. Если тест пропускает штатный Workspace switch, добавь только поддержанный UI/API flow после подтверждения контракта CORE; не придумывай endpoint semantics.
43. Если текущий тест смешивает tenant-scoped и system-scoped операции, раздели проверки и явно укажи ожидаемые границы.
44. Сохрани проверку, что migration PIN session не открывает Tenant data API до выбора Workspace.
45. Сохрани проверку, что обычный Tenant admin не получает Platform Operator полномочия автоматически.
46. Не меняй ожидаемый HTTP status на 200/201 только для устранения FAIL.
47. Не заменяй HTTP проверки проверками текста интерфейса, если требуется доказать серверную авторизацию.
48. Не удаляй viewer read-only проверки; обозначь их зависимость от разрешённого provisioning fixture.
49. Не запускай downstream viewer assertions, если provisioning не удался; вместо этого выведи ясный BLOCKED/CASCADE диагноз, сохранив общий exit code failure.
50. Перед коммитом получи письменный/репозиторный CORE contract и разрешённый synthetic identity fixture; если их нет — оставь эти проверки честно blocked и передай CORE.

## 6. CORE handoff по авторизации

51. Создай или обнови один handoff в `docs/coordination/handoffs/inbox/` по принятому формату проекта.
52. В handoff укажи точный PR HEAD, failing run/job и точные assertions.
53. Опиши migration PIN session capability и подтверждённое поведение pending identity.
54. Попроси CORE определить допустимые setup-only routes до Workspace selection.
55. Попроси CORE определить обязательный Workspace switch flow после bootstrap и login.
56. Попроси CORE разрешить противоречие между Tenant admin user management и guard Platform Operator для `/api/auth/users`.
57. Попроси CORE определить безопасный reset/debug test identity contract без выдачи лишних полномочий.
58. Попроси CORE предоставить approved synthetic fixture design для viewer provisioning и tenant-owned Lead/Task seed.
59. Запрети DESIGN создавать/вставлять системные grants, Tenant IDs, Workspace IDs и auth claims самостоятельно.
60. Укажи, какие именно DESIGN тесты можно продолжить независимо, а какие ждут CORE решения.

## 7. Подтверждённая картина этапа 34 — webhook

61. Зафиксируй, что UI создаёт webhook и показывает secret только один раз; эти UI assertions проходят.
62. Зафиксируй, что маскирование секрета, локальная запись hook.received и отображение последнего статуса проходят, но сами по себе не доказывают публичный HTTP receive.
63. Зафиксируй FAIL на проверке: запрос без секрета должен вернуть 401, с секретом — 200 и создать notification.
64. Прочитай актуальный `web/app/api/hook/[id]/route.ts`, не меняя его.
65. Прочитай `web/lib/server/workspaces/index.ts` и точный код `publicRouteWorkspace()`.
66. Проверь поведение функции при `AIWS_DB_DRIVER=file` и default Workspace.
67. Подтверди, что public route требует durable active Tenant и mapped non-default Workspace, если это остаётся текущим контрактом.
68. Проверь, что E2E job действительно использует isolated file-backed data directory и не имеет PostgreSQL Tenant fixture.
69. Установи фактический HTTP status и точку отказа для missing-secret и valid-secret request; не выводи их только из названия assertion.
70. Не обходи public-route mapping и не делай file/SQLite driver допустимым для production public hook admission.

## 8. Безопасный план webhook E2E и CORE handoff

71. Проверь, существует ли уже одобренный CORE PostgreSQL fixture для public webhook acceptance.
72. Не подключай БД, не выполняй SQL и не создавай Tenant/Workspace mapping без явного документированного разрешения.
73. Не используй production DB, внешние webhook URLs, реальные credentials или live provider delivery.
74. Если approved fixture отсутствует, оформи CORE handoff с точной причиной невозможности теста на file driver.
75. Попроси CORE описать ephemeral PostgreSQL fixture с active Tenant и non-default Workspace mapping.
76. Попроси CORE определить безопасный lifecycle, teardown, tenant IDs, membership/grants и secret transport для synthetic fixture.
77. Попроси CORE обеспечить запуск на GitHub-hosted runners и PG16/PG17, без локальных действий пользователя.
78. Предусмотри тесты missing secret, wrong secret, valid secret, malformed payload, unknown hook, disabled hook и duplicate delivery только в рамках утверждённого контракта.
79. Раздели UI-local notification checks и реальный HTTP public receive acceptance, чтобы первое не маскировало отсутствие второго.
80. Не объявляй stage 34 PASS до прохождения реального HTTP receive на одобренной PostgreSQL fixture.

## 9. Timeout, прочие suite и CI workflow

81. Проверь строку timeout в `web/e2e/system.check.mjs` и predicate, который ожидает viewer login.
82. Докажи, является ли timeout каскадом от отсутствующего viewer или отдельным defect.
83. Не увеличивай timeout без отдельного доказательства медленного, но корректного процесса.
84. Добавь раннее диагностическое завершение downstream сценария при неудачном provisioning, не скрывая исходный failure.
85. Проверь остальные suites в полном regression job и перечисли каждый FAIL отдельно.
86. Не предполагай, что system — единственный падающий suite, если summary/log содержит другие.
87. Проверь Shell E2E, Operations E2E, Security R4/R4b/R5 и Full UI Audit + Accessibility на одном актуальном SHA.
88. Проверь `.github/workflows/ci.yml` и `.github/workflows/ui-audit.yml` на корректность reusable workflow wiring.
89. Не изменяй required checks, permissions, triggers или concurrency для обхода падений.
90. Не используй continue-on-error, skip, only, quarantine, retries как замену исправлению причины или ослабление assertions.

## 10. Диагностика качества и доказательная дисциплина

91. Сохраняй фактические HTTP status, response body (с редактированием секретов), request path и correlation ID.
92. Сохраняй browser console, page errors, network failures, trace и screenshots для первичных FAIL, если артефакты безопасны.
93. Проверяй артефакты на наличие cookies, auth tokens, PIN, passwords, webhook secrets и PII до публикации.
94. Не сохраняй реальные секреты даже в private CI artifacts; используй только disposable synthetic secrets.
95. Для каждого assertion укажи expected, actual, fixture state и владельца исправления (DESIGN или CORE).
96. Не меняй product code в backend/API/security слоях; при обнаружении дефекта создай точный CORE handoff.
97. Не меняй тесты так, чтобы скрыть неверную авторизацию, Tenant isolation или secret enforcement.
98. Не меняй исходные тестовые данные без объяснения и сохранения смысловой проверки.
99. Повторяй focused E2E после каждой DESIGN-owned правки, затем полный regression suite.
100. Коммить только минимальные, проверенные изменения в существующую DESIGN ветку.

## 11. Финальная интеграция и точный-SHA CI

101. Перед каждым коммитом проверь branch HEAD и убедись, что не потеряны параллельные изменения.
102. После каждого коммита запиши SHA и перечень файлов.
103. Запусти CI на новом SHA через GitHub Actions hosted runners.
104. Убедись, что workflow checkout SHA совпадает с проверяемым HEAD.
105. Получи jobs, steps и логи всех завершившихся jobs.
106. Повтори PostgreSQL 16/17 migration/entitlement workflows, если они относятся к текущему HEAD.
107. Проверь typecheck, lint, полный Vitest, color checks, AI eval dry-run и production build.
108. Проверь Shell E2E, Operations E2E, Security R4/R4b/R5, full UI regression и Full UI Audit + Accessibility.
109. Проверь required aggregate gate; любой failure, skipped или not-run означает отсутствие общего PASS.
110. Не объявляй PR готовым к merge, пока все обязательные проверки не PASS и CORE blockers не закрыты.

## 12. Handoff, отчет и завершение

111. Обнови evidence note фактическими результатами последнего exact-SHA прогона.
112. Сохрани job/run URLs, commit SHA, failed assertions, HTTP statuses и безопасные артефактные ссылки.
113. Обнови CORE handoff с результатами повторной проверки и конкретными решениями, которые ещё нужны.
114. Если CORE устранил dependency, повторно проверь контракт и fixture до обновления E2E.
115. Если часть этапов невозможно выполнить без внешнего approval, перечисли точные этапы и блокирующее разрешение.
116. Раздели выполненные этапы, подтверждённые PASS, неисполненные, BLOCKED и NOT APPLICABLE; не засчитывай их все как выполненные.
117. Не заявляй коммерческую, production или security readiness на основании UI-only CI.
118. Убедись, что PR #137 остаётся открытым, base `main`, без merge и deployment.
119. Проверь повторным fetch все изменённые handoff/evidence файлы и точное число этапов этого задания.
120. Подготовь короткий итог: что исправлено в DESIGN, что передано CORE, точный HEAD, CI matrix, оставшиеся blockers; остановись на PASS либо доказанном blocker.

## Жёсткие ограничения безопасности

- Только synthetic data, disposable secrets и GitHub-hosted runners.
- Никаких production/customer данных, production credentials, live payments, реальных внешних provider calls или внешних webhook targets.
- Не ослаблять security assertions, guards, tenant isolation, secret validation или required CI gates.
- Не создавать фиктивные Tenant/Workspace/Platform Operator grants и не подменять сессии.
- Любой backend/API/auth/RBAC/Tenant/webhook admission defect — CORE ownership.
- Любое изменение контракта требует решения CORE/владельца и документированного handoff.
- Никакого merge/deploy/release без отдельного разрешения владельца.

## Текущая исходная диагностика (не считать заменой live revalidation)

Run `52230138553`, job `161515925743`, checkout SHA `73441f23dc0db1f59eaea29c6dda189844216d01`:
- PASS: Shell E2E, Operations E2E, Security R4/R4b/R5, quality/typecheck/lint/Vitest/color/eval/build, entitlement PG16/PG17, Full UI Audit + Accessibility.
- FAIL: Complete UI E2E regression и Required UI + Security aggregate gate.
- Stage 34: missing-secret/valid-secret receive assertion FAIL; adjacent UI creation/masking/local notification/status assertions PASS.
- Stage 18: PIN gate, migration session, first admin bootstrap, PIN disable, invalid password PASS; admin write/reset/debug assertion FAIL; viewer1 provisioning FAIL; Lead/Task fixture FAIL; viewer login wait timeout at `web/e2e/system.check.mjs:588`.
- Timeout is likely downstream of failed viewer provisioning; verify rather than increase it.
- Earlier evidence note `docs/audits/PR137-UI-REMEDIATION-CORE-DEPENDENCIES-AND-REGRESSION-20261228.md` documents the current architectural mismatch: tenant API requires selected Workspace and durable Tenant mapping; user administration route requires Platform Operator; public hook admission rejects file/default Workspace fixtures. Revalidate every statement against live source before relying on it.
