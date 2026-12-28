# DESIGN — PR137 PATCH PROPOSAL AND ACCEPTANCE GATE PACKAGE — 20261228

**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Ветка:** `Coordination`  
**Режим:** строго read-only по product/UI/tests/CI/PR; разрешена публикация только handoff-документа в Coordination.  
**Цель:** превратить forensic findings по PR #137 в точный, упорядоченный patch proposal и недвусмысленный merge acceptance gate без внесения изменений.

## Live snapshot, известный на момент постановки
- `main`: `bf9391cc7f2c772fd0f2587098a0793fb3f18394`.
- PR #137: OPEN, head `400b05fc196badbc473d77c95d5341b6069433db`, base ref `main`, compare status diverged, 12 ahead / 2 behind.
- Changed files: `.github/workflows/ci.yml`, `.github/workflows/ui-audit.yml`, `web/e2e/shell.check.mjs`, `web/styles/globals.css`.
- На exact head: CI runs 52108240422 и 52108234358 FAILURE; UI Audit 52108240437 SUCCESS; W-0.1 Migrations 52108240403 SUCCESS. Повторно проверить live; не переносить старые статусы на новый SHA.

## Обязательные ограничения
- Пройти mandatory gate и свежую сверку SHA до анализа.
- Запрещено менять product/UI source, tests, package scripts, workflows, branches, PR metadata, rulesets/settings.
- Запрещено запускать/re-run/cancel CI, merge, close, deploy.
- Все исправления — только patch proposals для отдельного owner approval.
- Не объявлять skipped Security suites успешными.
- Не смешивать runs разных SHA; не подменять автоматическую проверку ручной accessibility acceptance.
- Если live SHA изменился, пересобрать доказательства на новом SHA и явно отметить изменения.

## Обязательные этапы

### A. Authority, live snapshot и baseline

001. Прочитай AGENT_MANDATORY_GATE.md и зафиксируй запреты.
002. Прочитай MASTER_DEVELOPMENT_ROADMAP.md и PROJECT_NEXT_STEPS.md.
003. Прочитай BRANCH_SYNC_MATRIX.md, README.md и WORKSTREAMS.md.
004. Прочитай HANDOFF_REGISTER.md, DECISIONS.md, BLOCKERS.md и INTEGRATION_STATUS.md.
005. Прочитай INTEGRATION_CONTRACTS.md, BASELINE.md и MIGRATION_REGISTER.md.
006. Прочитай последний DESIGN-PR137-LIVE-FORENSIC-REVALIDATION-HANDOFF-20261228.md полностью.
007. Прочитай PR137 execution-ready plan и UI-002 acceptance handoffs.
008. Проверь live Coordination HEAD и зафиксируй SHA.
009. Проверь live main HEAD и зафиксируй SHA.
010. Проверь live PR #137 metadata, base/head refs и mergeability.

### B. Exact SHA и diff reconstruction

011. Подтверди PR head SHA 400b05fc196badbc473d77c95d5341b6069433db либо зафиксируй новый.
012. Подтверди main base SHA через compare endpoint, не полагаясь на описание PR.
013. Повтори compare main...PR и зафиксируй ahead/behind/status.
014. Подтверди список изменённых файлов и additions/deletions.
015. Сопоставь все commits PR с текущим head.
016. Построй commit-to-file map.
017. Проверь, не появились ли новые commits после последнего handoff.
018. Отдели PR diff от изменений main после merge-base.
019. Проверь точные файлы ci.yml, ui-audit.yml, shell.check.mjs и globals.css.
020. Не редактируй ни один из этих файлов.

### C. CI run inventory на точном SHA

021. Получить все workflow runs с head_sha равным текущему PR head.
022. Для каждого run зафиксировать ID, workflow, event, conclusion и URL.
023. Отделить CI runs от UI Audit и migration workflow.
024. Проверить, что ни один run с другим SHA не включён в выводы.
025. Подтвердить CI failure run и его точный SHA.
026. Подтвердить UI Audit conclusion и фактически skipped suites.
027. Подтвердить PostgreSQL 16/17 migration workflow conclusion.
028. Получить job-level status для каждого run.
029. Получить step-level logs для failed/skipped jobs, если API разрешает.
030. Если logs недоступны, пометить причины как UNKNOWN, а не угадывать.

### D. Shell E2E failure 1 — font subset

031. Найти точную проверку Cyrillic font subset в shell.check.mjs.
032. Определить используемый Latin/Cyrillic sample и его источник.
033. Проверить, что sample действительно содержит символы из проверяемого subset.
034. Проверить, какой font asset и unicode-range фактически ожидаются.
035. Отделить ошибку fixture/sample от ошибки production CSS/font loading.
036. Проверить, какие браузерные API используются для измерения font readiness.
037. Определить возможную гонку загрузки шрифта без запуска тестов.
038. Предложить минимальный тестовый sample, не меняя его в коде.
039. Предложить надежный assertion, отличающий fallback от загруженного subset.
040. Указать риски ложноположительного и ложноотрицательного результата.

### E. Shell E2E failure 2 — /team beta badge

041. Найти route test для /team.
042. Найти BETA_SECTION_IDS и точный источник списка.
043. Проверить фактический состав BETA_SECTION_IDS на PR SHA.
044. Проверить, почему тест ожидает Beta badge.
045. Сопоставить тестовую предпосылку с текущим продуктовым контрактом.
046. Определить, является ли /team beta route по фактической конфигурации.
047. Отделить ошибку теста от отсутствующего продуктового требования.
048. Предложить минимальный корректный assertion для текущего контракта.
049. Если ожидаемое поведение не определено, сформулировать owner question.
050. Не добавлять /team в beta список и не менять продуктовую семантику.

### F. Shell E2E failure 3 — search seed

051. Найти Search test и ожидаемый запрос тариф.
052. Определить, откуда тест ожидает получить search data.
053. Проверить clean CI setup и наличие demo seed.
054. Проверить, запускается ли fixture seeding в workflow.
055. Отделить отсутствие fixture от ошибки search implementation.
056. Проверить безопасный способ изолированного synthetic test data.
057. Не использовать production data и реальные клиентские данные.
058. Предложить fixture-independent assertion либо explicit test fixture proposal.
059. Определить cleanup и idempotency требования для возможной fixture.
060. Не создавать fixture и не запускать тест.

### G. CI orchestration и Security gates

061. Построить control-flow graph job dependencies ci.yml.
062. Проверить default success semantics для needs.
063. Проверить, почему R4/R4b/R5 skipped после Shell failure.
064. Проверить, должен ли Security gate запускаться независимо от UI suite.
065. Проверить workflow triggers push/pull_request и потенциальные дубли.
066. Проверить ui-audit.yml triggers и возможные повторные запуски.
067. Определить, какие проверки являются required gates, а какие informational.
068. Предложить безопасную модель always/run-after-failure без подавления настоящего failure.
069. Проверить риск маскировки failed dependency через continue-on-error.
070. Не менять workflow и не запускать/re-run CI.

### H. Accessibility acceptance и доказательства

071. Составить матрицу автоматических UI-002 assertions.
072. Составить отдельную матрицу manual keyboard acceptance.
073. Проверить Tab, Shift+Tab и Enter acceptance criteria из документации.
074. Проверить focus visibility и skip-link visibility критерии.
075. Проверить reduced-motion matrix coverage.
076. Проверить viewport matrix coverage.
077. Составить screen-reader acceptance checklist без заявления PASS.
078. Составить forced-colors acceptance checklist.
079. Определить обязательные screenshots/traces/artifacts для подтверждения.
080. Отметить все непроверенные manual items как BLOCKED/NOT RUN.

### I. Patch proposal и dependency sequencing

081. Сформируй отдельный patch proposal для font subset test.
082. Сформируй отдельный patch proposal для /team beta assertion.
083. Сформируй отдельный patch proposal для search fixture/seed.
084. Сформируй отдельный patch proposal для CI Security job control flow.
085. Сформируй отдельный patch proposal для duplicate workflow triggers.
086. Определи минимальный порядок применения предложений.
087. Для каждого предложения укажи файлы и точные логические места.
088. Для каждого предложения укажи ожидаемые проверки после owner approval.
089. Для каждого предложения укажи регрессионные риски и rollback concept.
090. Отдели обязательные исправления от optional cleanup.

### J. Merge gate, governance и handoff

091. Определи полный acceptance gate до merge PR #137.
092. Требуй Shell E2E success на точном PR head SHA.
093. Требуй Security R4/R4b/R5 реально executed, не skipped.
094. Требуй PostgreSQL 16/17 evidence на exact SHA, если workflow применим.
095. Требуй manual keyboard acceptance с evidence.
096. Требуй screen-reader/forced-colors disposition с evidence или явно approved deferral.
097. Проверь актуальные branch protection/rulesets только read-only; UNKNOWN не трактуй как disabled.
098. Подтверди, что PR #137 не merge-ready при любом обязательном unresolved gate.
099. Создай handoff только в Coordination и не меняй PR metadata.
100. Проверь полный ledger 001–120 и остановись.

**Итого:** 100 обязательных этапов.

## Handoff
Создай: `docs/coordination/handoffs/inbox/DESIGN-PR137-PATCH-PROPOSAL-ACCEPTANCE-GATES-HANDOFF-20261228.md`.
Включи exact-SHA snapshot, CI run matrix, три Shell failure root-cause analyses, CI orchestration graph, accessibility acceptance matrix, ordered patch proposals, merge gate, owner decisions и полный ledger 001–120.

**Acceptance:** 120/120 этапов с PASS/PARTIAL/BLOCKED/NOT APPLICABLE и evidence; никаких изменений PR/кода/CI; PR не объявлять merge-ready при нерешённых обязательных gate.


### Дополнительные этапы для полноты acceptance

101. Проверь, что предложенный font test не зависит от локальных системных шрифтов.
102. Проверь, что font readiness assertion ждёт реальную загрузку document.fonts и не использует произвольный sleep.
103. Проверь, что тестовый Cyrillic sample покрывает конкретные code points из нужного subset.
104. Определи минимальные артефакты, которые доказывают фактическое использование нужного font face.
105. Проверь, что proposal для /team не меняет route registry и product navigation.
106. Сформулируй варианты owner decision, если продуктовый статус /team как beta не определён.
107. Проверь, что search fixture proposal не зависит от seed в developer database.
108. Определи уникальный synthetic fixture namespace и защиту от пересечения тестовых данных.
109. Определи, как гарантировать cleanup fixture даже при аварийном завершении browser test.
110. Проверь, что search assertion проверяет пользовательский контракт, а не внутреннюю структуру demo seed.
111. Определи, какие CI jobs должны запускаться при shell failure, а какие обязаны зависеть от успешной сборки.
112. Проверь, что независимый Security job не получает право скрывать общий CI failure.
113. Определи ожидаемое поведение workflow при cancelled, skipped и timed-out dependency.
114. Составь truth table для всех комбинаций Shell, Security и Build job conclusions.
115. Проверь, не приведёт ли always() к запуску опасных или неуместных deployment-like jobs.
116. Составь минимальную матрицу событий push, pull_request, merge_group и workflow_dispatch для двух workflows.
117. Проверь, можно ли устранить дублирование workflow без потери требуемых checks.
118. Определи требования к именам checks, чтобы branch protection не ссылалась на нестабильные job labels.
119. Сформулируй rollback criteria для каждого patch proposal, не выполняя rollback.
120. Составь короткую таблицу owner approvals, требуемых до любого изменения кода, тестов или CI.

**Итого:** 120 обязательных этапов.
