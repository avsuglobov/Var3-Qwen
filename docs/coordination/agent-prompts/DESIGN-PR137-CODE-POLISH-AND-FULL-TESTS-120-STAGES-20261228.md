# Z.ai — DESIGN: полировка кода и полный прогон тестов PR #137 (120 этапов)

**Дата:** 2026-12-28  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Единственная рабочая ветка:** `design/UI-002-skip-link-focus`  
**PR:** #137 — https://github.com/avsuglobov/Var3-Qwen/pull/137  
**Base PR:** `main` (не менять)  
**Последний подтверждённый PR HEAD при подготовке задания:** `a38c296df54d87ca5875c4a78aeafc0d9b403a38` — обязательно заново получить live HEAD перед работой.  
**Контекст:** PR #137 содержит UI-002 skip-link/focus изменения и накопленные DESIGN/CI/UI regression правки. Ранее были отдельные PASS по Shell, Operations, Security R4/R4b/R5, quality/build и PostgreSQL 16/17, но полный UI E2E regression и/или accessibility gates имели незакрытые результаты в предыдущих handoff. Не считать старые результаты актуальными без exact-SHA проверки.

## Мандат

Самостоятельно выполни качественную техническую полировку DESIGN-кода в существующей ветке, устрани подтверждённые DESIGN-owned дефекты, улучши читаемость/надёжность без изменения продуктового поведения вне утверждённого UI scope, затем прогони **весь доступный набор автоматических проверок** на GitHub-hosted runners до полного PASS либо доказанного блокера. Используй GitHub Actions hosted runners/доступную Z.ai среду; не перекладывай запуск команд на владельца.

Работай автономно в пределах полномочий ниже. Не останавливайся после диагностики или одного успешного теста. После каждой правки запускай focused tests, затем связанные suites, затем полный обязательный CI. При падении — получи полный лог, установи первопричину, исправь и повтори. Продолжай до PASS или конкретно доказанного внешнего/CORE-блокера.

## Обязательные границы

1. Продолжай **только** в существующей ветке `design/UI-002-skip-link-focus`; никаких новых рабочих веток, форков и дублирующих PR.
2. PR #137 остаётся открытым, base остаётся `main`; не менять PR target.
3. Не менять `main`, `Coordination`, CORE-ветки и чужие ветки.
4. Не выполнять merge, close, release, deploy, rebase, reset, cherry-pick, force-push или переписывание истории.
5. Сохранять историю ветки; новые изменения — только fast-forward commits.
6. DESIGN владеет UI, CSS, accessibility, browser E2E, тестовыми фикстурами UI-слоя и отчётностью.
7. Не менять backend/API/auth/session/Platform Operator/RBAC/Tenant/Workspace mapping, DB schema/migrations, webhook admission/security semantics и коммерческие правила — это зона CORE.
8. Если тест зависит от отсутствующего CORE-контракта или разрешённой идентичности/fixture, зафиксируй точный blocker и handoff; не имитируй полномочия и не обходи guard.
9. Запрещены удаление/ослабление assertions, пропуск тестов, `skip/only`, quarantine, `continue-on-error`, маскирующие retries, увеличение timeout вместо устранения причины.
10. Не изменять required gates ради зелёного результата; любой обязательный skipped/not-run/failure означает NO-PASS.
11. Только synthetic data, disposable secrets и изолированные GitHub-hosted runners. Никаких production/customer данных, настоящих секретов, платежей и внешних live integrations.
12. Не публиковать cookies, tokens, PIN, passwords, webhook secrets, PII в логах, артефактах или handoff.
13. Не утверждать, что ручная проверка screen reader выполнена автоматическим тестом. Отдельно маркировать human-only gates.
14. Если доступ к hosted runner/Actions реально отсутствует, приложить точный GitHub evidence и завершить BLOCKED, не выдавая статический анализ за тестовый PASS.
15. Все изменения, тестовые результаты и blockers сохранить в репозитории в соответствующих DESIGN handoff/evidence файлах.

## 120 обязательных этапов

### A. Live baseline и сохранность ветки
001. Прочитай этот prompt полностью и зафиксируй все 120 этапов как обязательный ledger.  
002. Получи live refs для `design/UI-002-skip-link-focus`, `main` и `Coordination`.  
003. Получи PR #137 metadata: state, base, head, mergeability, commits, files, additions/deletions.  
004. Убедись, что PR открыт, не merged, base=`main`; иначе остановись и сообщи точный blocker.  
005. Зафиксируй фактический branch HEAD SHA до изменений.  
006. Проверь, что branch HEAD совпадает с PR head SHA.  
007. Получи полный актуальный PR diff и список файлов; не полагайся на старое описание PR.  
008. Получи все push и pull_request workflow runs для текущего SHA.  
009. Определи свежие полные CI/UI Audit runs и их checkout SHA.  
010. Сохрани baseline, ссылки и временные метки в итоговом handoff до изменения кода.

### B. Чтение проекта и техническая инвентаризация
011. Прочитай предыдущие DESIGN handoffs по PR #137, включая END-TO-END, GitHub Actions и CORE review.  
012. Прочитай актуальные owner decisions и mandatory agent gate из Coordination только как read-only инструкции.  
013. Изучи `web/package.json`, lockfile и конфигурацию Playwright.  
014. Инвентаризируй все изменённые UI/CSS/TS/JS файлы PR.  
015. Проверь структуру App Shell и сохранение `main#main` landmark.  
016. Проверь skip-link markup, CSS states, focus-visible и порядок tab navigation.  
017. Проверь theme tokens и light/dark styling.  
018. Проверь responsive breakpoints и viewport-specific behavior.  
019. Проверь reduced-motion behavior и отсутствие принудительной анимации.  
020. Составь краткий список подтверждённых code smells, дублирования, brittle assertions и рисков регрессии.

### C. Полировка реализации UI-002 и доступности
021. Убедись, что skip link скрыт визуально до keyboard focus, но доступен для assistive technology.  
022. Убедись, что skip link появляется на `:focus-visible`, а не на любом pointer focus.  
023. Проверь достаточные размеры, контраст и видимость focus indicator.  
024. Проверь отсутствие layout shift при появлении skip link.  
025. Проверь, что Enter активирует переход к `main#main`.  
026. Проверь, что после перехода фокус логично установлен на main landmark.  
027. Проверь forward Tab и reverse Shift+Tab сценарии.  
028. Проверь отсутствие keyboard trap и неожиданных focus jumps.  
029. Проверь поведение в light и dark themes.  
030. Проверь 375×800, 768×900 и 1440×900 (или документируй расширение матрицы).  
031. Проверь reduced-motion: no-preference и reduce.  
032. Проверь browser zoom 200% и reflow, если runner позволяет.  
033. Проверь forced-colors/high-contrast режим автоматизированным способом, если поддерживается.  
034. Проверь semantic landmarks, heading order и accessible names затронутых компонентов.  
035. Проверь отсутствие дублирующих IDs и некорректных ARIA references.  
036. Проверь keyboard-only interactions для всех затронутых интерактивных элементов.  
037. Проверь, что CSS selectors не ломают другие компоненты или глобальные focus states.  
038. Удали только доказанное мёртвое/дублирующее UI-кодирование, не меняя контрактов.  
039. Улучши именование/структуру/комментарии только там, где это уменьшает неоднозначность.  
040. Проверь diff: полировка не расширила продуктовый scope и не изменила бизнес-логику.

### D. Разбор всех актуальных CI failures
041. Получи jobs каждого актуального полного CI run на exact HEAD.  
042. Получи steps каждого failed/cancelled job.  
043. Получи полный лог каждого failed job.  
044. Получи доступные artifacts, screenshots, traces и test reports.  
045. Отдели первопричины от каскадных ошибок и последующих timeouts.  
046. Для каждого failure запиши expected, actual, file/line, environment и fixture state.  
047. Классифицируй ownership: DESIGN, CORE, infrastructure, external.  
048. Не переносить старые failure details на текущий SHA без повторной проверки.  
049. Не исправлять только сообщение/ожидание теста, если ошибочно реальное поведение.  
050. Сформируй remediation checklist с приоритетом по первопричинам.

### E. Browser Shell и стабильность тестов
051. Проверь все assertions `web/e2e/shell.check.mjs` на точность и устойчивость.  
052. Проверь font loading assertions: ожидание реального Cyrillic glyph/font subset, а не только `document.fonts.ready`.  
053. Убедись, что font tests используют репрезентативные символы и корректно проверяют нужные font faces.  
054. Проверь network responses шрифтов и корректно диагностируй 404/blocked font assets.  
055. Проверь /team route assertions по реальному URL, heading, active tab и продуктовой семантике.  
056. Не возвращай устаревшие Beta badge ожидания, если продуктовый contract их не предусматривает.  
057. Проверь Search E2E: fixture должна создавать реальную синтетическую индексируемую запись поддержанным путем.  
058. Убедись, что Search test не зависит от неинициализированного пустого snapshot.  
059. Добавь polling с ограниченным сроком только для eventual consistency; не маскируй постоянную ошибку.  
060. Добавь детальную диагностику при отсутствии ожидаемого search result.  
061. Обеспечь finally cleanup созданных синтетических записей и отдельную data directory.  
062. Проверь отсутствие зависимости от данных предыдущих запусков.  
063. Проверь повторяемость Shell suite минимум два раза на чистых isolated runs.  
064. Сохрани screenshots/traces для первичного failure и итогового успешного сценария, если они доступны.  
065. Убедись, что тест не изменяет продуктовые семантики ради тестового результата.

### F. Остальные UI E2E и границы CORE
066. Проверь `e2e:ops` и все актуальные операции UI.  
067. Проверь `e2e:clean-start` и сценарии пустого/первичного состояния.  
068. Проверь `e2e:api` только как consumer contract, не меняя API.  
069. Проверь onboarding и wizard suites.  
070. Проверь agents, dialogs, CRM и leads suites.  
071. Проверь docs, tasks, calendar, training и system suites.  
072. Проверь все остальные npm e2e scripts из package.json; не пропускай suites из-за отсутствия в старом списке.  
073. Для auth/system сценариев повторно проверь текущий CORE-approved contract и fixture.  
074. Не создавать Platform Operator identity/grant самостоятельно.  
075. Не подменять Tenant/Workspace IDs, membership, claims или cookies.  
076. Не ослаблять read-only проверки viewer и другие security assertions.  
077. Для webhook public receive не подменять Tenant admission и не ослаблять secret validation.  
078. Если auth provisioning или webhook acceptance блокируются CORE dependency, оформить точный handoff с HTTP status, route и доказательствами.  
079. Продолжить независимые DESIGN suites, даже если отдельный CORE-dependent suite заблокирован, но aggregate результат честно оставить NO-PASS.  
080. Проверить, что все тестовые fixtures очищаются и не оставляют меж-suite загрязнения.

### G. Качество кода и статические проверки
081. Запусти typecheck на GitHub-hosted runner.  
082. Запусти lint на полном web scope.  
083. Запусти полный Vitest suite.  
084. Запусти color/contrast checks проекта.  
085. Запусти AI evaluation dry-run без платных/live вызовов.  
086. Запусти production build с production env.  
087. Проверь dependency lock consistency и отсутствие незакоммиченных lockfile drift.  
088. Проверь TypeScript strictness в затронутом коде; не добавляй `any`/suppression без причины.  
089. Проверь ошибки React/Next runtime, hydration warnings и console errors в browser suites.  
090. Проверь, что никаких новых secrets, credentials или generated binaries не попало в diff.

### H. CI workflow, security и PostgreSQL matrix
091. Прочитай актуальные `.github/workflows/ci.yml` и `ui-audit.yml` целиком.  
092. Проверь workflow syntax и корректность job dependencies/reusable workflow wiring.  
093. Проверь triggers для текущей DESIGN ветки и PR #137; не создавай лишние duplicate runs.  
094. Проверь, что Shell, Operations, Security и full UI regression запускаются независимо, где это необходимо.  
095. Проверь Security R4 на отдельном job/run и его фактический execution status.  
096. Проверь Security R4b на отдельном job/run и его фактический execution status.  
097. Проверь Security R5 на отдельном job/run и его фактический execution status.  
098. Проверь PostgreSQL 16 workflows, если они являются обязательной частью текущего gate.  
099. Проверь PostgreSQL 17 workflows, если они являются обязательной частью текущего gate.  
100. Проверь Full UI Audit P1a–P5 и Accessibility jobs; skipped означает незавершённость, а не PASS.  
101. Проверь required aggregate gate и доказательство, что он зависит от всех обязательных jobs.  
102. Не менять branch protection, rulesets, repository settings, secrets или environments.  
103. Не менять permissions/actions versions ради обхода; любые workflow улучшения должны быть минимальными и безопасными.  
104. Проверь cancellation/concurrency semantics, чтобы актуальный run не был ошибочно отменён конкурирующим запуском.  
105. Убедись, что каждый workflow фиксирует exact checkout SHA и тестовые артефакты не содержат секретов.

### I. Исправление, коммиты и полный повторный прогон
106. Внеси минимальные DESIGN-owned исправления в существующей ветке.  
107. Перед записью проверь live branch HEAD и убедись, что параллельные commits не потеряются.  
108. Не перезаписывай чужие коммиты; используй fast-forward commit.  
109. Разделяй логически независимые изменения на понятные commits.  
110. После каждой правки запусти соответствующий focused test на hosted runner.  
111. После focused PASS запусти все связанные UI suites.  
112. Затем запусти полный CI на новом exact HEAD.  
113. Получи полный список jobs, steps, logs и conclusions.  
114. Исправь каждую новую DESIGN-owned первопричину и повтори весь цикл.  
115. Повтори полный прогон после последнего изменения, даже если до него все suites были зелёными.  
116. Убедись, что ни один обязательный suite не skipped, cancelled, neutral или not run.  
117. Проверь точное совпадение workflow checkout SHA с финальным branch HEAD.  
118. Повторно проверь PR #137 metadata и полный diff; PR остаётся OPEN, base main, no merge.  
119. Fetch-проверь каждый созданный/обновлённый handoff и evidence файл; сверяй SHA и содержимое.  
120. Подготовь финальный handoff: этапы 001–120 с честными статусами, commit SHA, run/job links, матрица PASS/FAIL/BLOCKED/NOT RUN, список файлов, причины каждого остаточного блокера и однозначный итог PASS либо BLOCKED.

## Что считать полным PASS

Полный PASS возможен только если:
- все DESIGN-owned lint/typecheck/Vitest/color/eval/build проверки успешны;
- Shell, Operations и все web E2E suites, относящиеся к текущей конфигурации, действительно выполнены и PASS;
- Security R4/R4b/R5 выполнены и PASS;
- PostgreSQL 16 и 17 обязательные проверки выполнены и PASS;
- Full UI Audit P1a–P5 + автоматизированная Accessibility выполнены и PASS;
- required aggregate gate PASS;
- все проверки относятся к одному финальному exact HEAD SHA;
- нет скрытых skipped/cancelled/neutral/not-run обязательных jobs;
- PR diff reviewed, scope соблюдён, evidence/handoff сохранены.

Если остаётся CORE-owned blocker (например, утверждённая user provisioning identity, Tenant/Workspace mapping или публичный webhook admission fixture), не пытайся закрыть его средствами DESIGN. Пройди все независимые тесты, собери доказательства, передай точный handoff CORE и итог обозначь **BLOCKED — CORE dependency**, а не PASS. Если обязательная проверка ручная (screen reader/реальный assistive technology), укажи **NOT RUN — HUMAN REVIEW REQUIRED** отдельно.

## Финальный отчёт владельцу

В конце работы предоставь только короткое резюме:
- финальный branch HEAD SHA;
- сколько из 120 этапов PASS / BLOCKED / NOT RUN;
- какие файлы изменены и зачем;
- список CI run URLs и общий итог по suites;
- все CORE/external blockers;
- подтверждение: PR #137 открыт, base main, merge/deploy не выполнялись;
- ссылка на handoff/evidence в репозитории.

Не сообщай владельцу промежуточные статусы; продолжай самостоятельно до PASS или доказанного блокера.
