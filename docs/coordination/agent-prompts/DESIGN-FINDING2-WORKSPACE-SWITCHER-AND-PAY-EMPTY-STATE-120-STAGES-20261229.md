# DESIGN — Workspace switcher restoration + pay no-requisites browser acceptance — 120 этапов

Repository: `avsuglobov/Var3-Qwen`  
Existing branch: `design/UI-002-skip-link-focus`  
Expected baseline HEAD: `70ccf1a67b913b2bb708d414510b6dc44074de92`  
PR: #137 (OPEN / NOT MERGED at assignment)  
Source handoff: `docs/coordination/handoffs/inbox/DESIGN-PR137-RESIDUAL-BROWSER-ACCEPTANCE-HANDOFF-20261229.md`

## Цель

Закрыть две DESIGN-owned остаточные задачи в существующей ветке и PR #137:
1. FINDING-2: вернуть в shell существующий компонент `components/layout/workspace-switcher.tsx`, который сейчас не смонтирован в UI после рефакторинга сайдбара «Тёплой редакции».
2. Этап 078 PARTIAL: провести полноценный браузерный сценарий публичной страницы `/pay/<token>` в состоянии «Реквизиты ещё не настроены» на PostgreSQL 16 и 17.

## Ограничения

- Работай только в существующей ветке `design/UI-002-skip-link-focus`; перед изменениями проверь live HEAD и пользовательские изменения. Если baseline отличается или есть чужие изменения — остановись и передай координатору.
- Не создавай ветки/PR; не выполняй merge, rebase, reset, force-push, retarget или deploy.
- Не меняй backend, auth, DB, migrations, API contracts, Tenant/Workspace fencing, payment semantics или security behavior.
- Не активируй payment provider, не инициируй реальные платежи и не используй customer data. Только disposable PG16/PG17 и synthetic fixtures.
- Не ослабляй тесты, axe, accessibility checks, CI или required gates.
- Не публикуй secrets, cookies, API keys, pay tokens или персональные данные в artifacts.
- Если требуется изменение вне DESIGN scope, остановись и оформи handoff.

## 120 этапов

001. Gate and branch baseline: Прочитай residual browser handoff и зафиксируй требования/ограничения.
002. Gate and branch baseline: Проверь live branch HEAD, PR #137 head и чистоту рабочего дерева.
003. Gate and branch baseline: Найди точные файлы, компоненты, hooks и существующие тесты.
004. Gate and branch baseline: Восстанови ожидаемое поведение из истории Git и текущих контрактов.
005. Gate and branch baseline: Определи минимальную DESIGN-owned правку без backend/auth/DB изменений.
006. Gate and branch baseline: Реализуй только подтверждённое изменение в существующей ветке.
007. Gate and branch baseline: Добавь focused unit/component test без ослабления существующих тестов.
008. Gate and branch baseline: Добавь реальный browser integration сценарий с HTTP, если harness доступен.
009. Gate and branch baseline: Проверь desktop, tablet и mobile layouts, темы и состояния ошибок.
010. Gate and branch baseline: Сохрани доказательства, команды, exit codes и точные остаточные ограничения.
011. Workspace switcher component tracing: Прочитай residual browser handoff и зафиксируй требования/ограничения.
012. Workspace switcher component tracing: Проверь live branch HEAD, PR #137 head и чистоту рабочего дерева.
013. Workspace switcher component tracing: Найди точные файлы, компоненты, hooks и существующие тесты.
014. Workspace switcher component tracing: Восстанови ожидаемое поведение из истории Git и текущих контрактов.
015. Workspace switcher component tracing: Определи минимальную DESIGN-owned правку без backend/auth/DB изменений.
016. Workspace switcher component tracing: Реализуй только подтверждённое изменение в существующей ветке.
017. Workspace switcher component tracing: Добавь focused unit/component test без ослабления существующих тестов.
018. Workspace switcher component tracing: Добавь реальный browser integration сценарий с HTTP, если harness доступен.
019. Workspace switcher component tracing: Проверь desktop, tablet и mobile layouts, темы и состояния ошибок.
020. Workspace switcher component tracing: Сохрани доказательства, команды, exit codes и точные остаточные ограничения.
021. Shell integration and responsive design: Прочитай residual browser handoff и зафиксируй требования/ограничения.
022. Shell integration and responsive design: Проверь live branch HEAD, PR #137 head и чистоту рабочего дерева.
023. Shell integration and responsive design: Найди точные файлы, компоненты, hooks и существующие тесты.
024. Shell integration and responsive design: Восстанови ожидаемое поведение из истории Git и текущих контрактов.
025. Shell integration and responsive design: Определи минимальную DESIGN-owned правку без backend/auth/DB изменений.
026. Shell integration and responsive design: Реализуй только подтверждённое изменение в существующей ветке.
027. Shell integration and responsive design: Добавь focused unit/component test без ослабления существующих тестов.
028. Shell integration and responsive design: Добавь реальный browser integration сценарий с HTTP, если harness доступен.
029. Shell integration and responsive design: Проверь desktop, tablet и mobile layouts, темы и состояния ошибок.
030. Shell integration and responsive design: Сохрани доказательства, команды, exit codes и точные остаточные ограничения.
031. Workspace switch interaction: Прочитай residual browser handoff и зафиксируй требования/ограничения.
032. Workspace switch interaction: Проверь live branch HEAD, PR #137 head и чистоту рабочего дерева.
033. Workspace switch interaction: Найди точные файлы, компоненты, hooks и существующие тесты.
034. Workspace switch interaction: Восстанови ожидаемое поведение из истории Git и текущих контрактов.
035. Workspace switch interaction: Определи минимальную DESIGN-owned правку без backend/auth/DB изменений.
036. Workspace switch interaction: Реализуй только подтверждённое изменение в существующей ветке.
037. Workspace switch interaction: Добавь focused unit/component test без ослабления существующих тестов.
038. Workspace switch interaction: Добавь реальный browser integration сценарий с HTTP, если harness доступен.
039. Workspace switch interaction: Проверь desktop, tablet и mobile layouts, темы и состояния ошибок.
040. Workspace switch interaction: Сохрани доказательства, команды, exit codes и точные остаточные ограничения.
041. Tenant and role-aware UX isolation: Прочитай residual browser handoff и зафиксируй требования/ограничения.
042. Tenant and role-aware UX isolation: Проверь live branch HEAD, PR #137 head и чистоту рабочего дерева.
043. Tenant and role-aware UX isolation: Найди точные файлы, компоненты, hooks и существующие тесты.
044. Tenant and role-aware UX isolation: Восстанови ожидаемое поведение из истории Git и текущих контрактов.
045. Tenant and role-aware UX isolation: Определи минимальную DESIGN-owned правку без backend/auth/DB изменений.
046. Tenant and role-aware UX isolation: Реализуй только подтверждённое изменение в существующей ветке.
047. Tenant and role-aware UX isolation: Добавь focused unit/component test без ослабления существующих тестов.
048. Tenant and role-aware UX isolation: Добавь реальный browser integration сценарий с HTTP, если harness доступен.
049. Tenant and role-aware UX isolation: Проверь desktop, tablet и mobile layouts, темы и состояния ошибок.
050. Tenant and role-aware UX isolation: Сохрани доказательства, команды, exit codes и точные остаточные ограничения.
051. Accessibility and keyboard: Прочитай residual browser handoff и зафиксируй требования/ограничения.
052. Accessibility and keyboard: Проверь live branch HEAD, PR #137 head и чистоту рабочего дерева.
053. Accessibility and keyboard: Найди точные файлы, компоненты, hooks и существующие тесты.
054. Accessibility and keyboard: Восстанови ожидаемое поведение из истории Git и текущих контрактов.
055. Accessibility and keyboard: Определи минимальную DESIGN-owned правку без backend/auth/DB изменений.
056. Accessibility and keyboard: Реализуй только подтверждённое изменение в существующей ветке.
057. Accessibility and keyboard: Добавь focused unit/component test без ослабления существующих тестов.
058. Accessibility and keyboard: Добавь реальный browser integration сценарий с HTTP, если harness доступен.
059. Accessibility and keyboard: Проверь desktop, tablet и mobile layouts, темы и состояния ошибок.
060. Accessibility and keyboard: Сохрани доказательства, команды, exit codes и точные остаточные ограничения.
061. Pay no-requisites source tracing: Прочитай residual browser handoff и зафиксируй требования/ограничения.
062. Pay no-requisites source tracing: Проверь live branch HEAD, PR #137 head и чистоту рабочего дерева.
063. Pay no-requisites source tracing: Найди точные файлы, компоненты, hooks и существующие тесты.
064. Pay no-requisites source tracing: Восстанови ожидаемое поведение из истории Git и текущих контрактов.
065. Pay no-requisites source tracing: Определи минимальную DESIGN-owned правку без backend/auth/DB изменений.
066. Pay no-requisites source tracing: Реализуй только подтверждённое изменение в существующей ветке.
067. Pay no-requisites source tracing: Добавь focused unit/component test без ослабления существующих тестов.
068. Pay no-requisites source tracing: Добавь реальный browser integration сценарий с HTTP, если harness доступен.
069. Pay no-requisites source tracing: Проверь desktop, tablet и mobile layouts, темы и состояния ошибок.
070. Pay no-requisites source tracing: Сохрани доказательства, команды, exit codes и точные остаточные ограничения.
071. PG16 no-requisites browser journey: Прочитай residual browser handoff и зафиксируй требования/ограничения.
072. PG16 no-requisites browser journey: Проверь live branch HEAD, PR #137 head и чистоту рабочего дерева.
073. PG16 no-requisites browser journey: Найди точные файлы, компоненты, hooks и существующие тесты.
074. PG16 no-requisites browser journey: Восстанови ожидаемое поведение из истории Git и текущих контрактов.
075. PG16 no-requisites browser journey: Определи минимальную DESIGN-owned правку без backend/auth/DB изменений.
076. PG16 no-requisites browser journey: Реализуй только подтверждённое изменение в существующей ветке.
077. PG16 no-requisites browser journey: Добавь focused unit/component test без ослабления существующих тестов.
078. PG16 no-requisites browser journey: Добавь реальный browser integration сценарий с HTTP, если harness доступен.
079. PG16 no-requisites browser journey: Проверь desktop, tablet и mobile layouts, темы и состояния ошибок.
080. PG16 no-requisites browser journey: Сохрани доказательства, команды, exit codes и точные остаточные ограничения.
081. PG17 no-requisites browser journey: Прочитай residual browser handoff и зафиксируй требования/ограничения.
082. PG17 no-requisites browser journey: Проверь live branch HEAD, PR #137 head и чистоту рабочего дерева.
083. PG17 no-requisites browser journey: Найди точные файлы, компоненты, hooks и существующие тесты.
084. PG17 no-requisites browser journey: Восстанови ожидаемое поведение из истории Git и текущих контрактов.
085. PG17 no-requisites browser journey: Определи минимальную DESIGN-owned правку без backend/auth/DB изменений.
086. PG17 no-requisites browser journey: Реализуй только подтверждённое изменение в существующей ветке.
087. PG17 no-requisites browser journey: Добавь focused unit/component test без ослабления существующих тестов.
088. PG17 no-requisites browser journey: Добавь реальный browser integration сценарий с HTTP, если harness доступен.
089. PG17 no-requisites browser journey: Проверь desktop, tablet и mobile layouts, темы и состояния ошибок.
090. PG17 no-requisites browser journey: Сохрани доказательства, команды, exit codes и точные остаточные ограничения.
091. UI regression and visual verification: Прочитай residual browser handoff и зафиксируй требования/ограничения.
092. UI regression and visual verification: Проверь live branch HEAD, PR #137 head и чистоту рабочего дерева.
093. UI regression and visual verification: Найди точные файлы, компоненты, hooks и существующие тесты.
094. UI regression and visual verification: Восстанови ожидаемое поведение из истории Git и текущих контрактов.
095. UI regression and visual verification: Определи минимальную DESIGN-owned правку без backend/auth/DB изменений.
096. UI regression and visual verification: Реализуй только подтверждённое изменение в существующей ветке.
097. UI regression and visual verification: Добавь focused unit/component test без ослабления существующих тестов.
098. UI regression and visual verification: Добавь реальный browser integration сценарий с HTTP, если harness доступен.
099. UI regression and visual verification: Проверь desktop, tablet и mobile layouts, темы и состояния ошибок.
100. UI regression and visual verification: Сохрани доказательства, команды, exit codes и точные остаточные ограничения.
101. CI and evidence hygiene: Прочитай residual browser handoff и зафиксируй требования/ограничения.
102. CI and evidence hygiene: Проверь live branch HEAD, PR #137 head и чистоту рабочего дерева.
103. CI and evidence hygiene: Найди точные файлы, компоненты, hooks и существующие тесты.
104. CI and evidence hygiene: Восстанови ожидаемое поведение из истории Git и текущих контрактов.
105. CI and evidence hygiene: Определи минимальную DESIGN-owned правку без backend/auth/DB изменений.
106. CI and evidence hygiene: Реализуй только подтверждённое изменение в существующей ветке.
107. CI and evidence hygiene: Добавь focused unit/component test без ослабления существующих тестов.
108. CI and evidence hygiene: Добавь реальный browser integration сценарий с HTTP, если harness доступен.
109. CI and evidence hygiene: Проверь desktop, tablet и mobile layouts, темы и состояния ошибок.
110. CI and evidence hygiene: Сохрани доказательства, команды, exit codes и точные остаточные ограничения.
111. Handoff and coordinator acceptance: Прочитай residual browser handoff и зафиксируй требования/ограничения.
112. Handoff and coordinator acceptance: Проверь live branch HEAD, PR #137 head и чистоту рабочего дерева.
113. Handoff and coordinator acceptance: Найди точные файлы, компоненты, hooks и существующие тесты.
114. Handoff and coordinator acceptance: Восстанови ожидаемое поведение из истории Git и текущих контрактов.
115. Handoff and coordinator acceptance: Определи минимальную DESIGN-owned правку без backend/auth/DB изменений.
116. Handoff and coordinator acceptance: Реализуй только подтверждённое изменение в существующей ветке.
117. Handoff and coordinator acceptance: Добавь focused unit/component test без ослабления существующих тестов.
118. Handoff and coordinator acceptance: Добавь реальный browser integration сценарий с HTTP, если harness доступен.
119. Handoff and coordinator acceptance: Проверь desktop, tablet и mobile layouts, темы и состояния ошибок.
120. Handoff and coordinator acceptance: Сохрани доказательства, команды, exit codes и точные остаточные ограничения.

## Обязательный handoff

Сохрани полный индивидуальный ledger на 120 строк, exact changed files, branch/head SHA, результаты focused UI tests, Playwright real HTTP, production standalone build, PG16 и PG17 отдельно, screenshots/JSON sanitized artifacts, keyboard/axe/reduced-motion/forced-colors результаты и human-only NVDA/VoiceOver/device review как HUMAN REVIEW REQUIRED. Для каждого PASS приложи команду, exit code и artifact. Не группируй диапазоны этапов. PR #137 оставь OPEN / NOT MERGED. Handoff публикуй в Coordination только если это не требует отдельного запрещённого commit; иначе верни готовый Markdown координатору.
