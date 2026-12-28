# DESIGN — завершение Wave 1 и PR #137: актуализация, устранение UI-блокировок и полная приёмка (120 этапов)

**Task ID:** DESIGN-W1-PR137-FINALIZATION-20261228  
**Роль:** Z.ai DESIGN — UI/UX, accessibility, browser E2E, UI-owned fixtures/tests и технический handoff.  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Координационная ветка:** `Coordination` (только чтение обязательных инструкций; свой handoff записать отдельным файлом).  
**Целевая существующая рабочая ветка:** `design/UI-002-skip-link-focus`. Не создавать новую ветку без отдельного разрешения координатора.  
**Связанный PR:** #137 — https://github.com/avsuglobov/Var3-Qwen/pull/137  
**Последний известный PR HEAD:** `bd8491b15d79815bc69feb9a977506f69e6d4973` (обязательно перепроверить live).  
**Последний известный main HEAD до CORE Wave 1 merge:** `e626c4845b54188b74ac89c91877cdb758bfb21a`.  
**Новый main после merge PR #166:** `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` — это исходный ориентир, не замена live fetch.  
**Последняя известная картина PR #137:** OPEN, NOT MERGED; base SHA был устаревшим (`a31262264c97db5b0fa04ea3b80563a5a239b660`), mergeability требовала повторной проверки.  
**Предыдущий отчёт:** `docs/audits/PR137-DESIGN-POLISH-AND-FULL-TESTS-120-STAGES-20261228.md` в Coordination.  
**Предыдущий prompt:** `docs/coordination/agent-prompts/DESIGN-PR137-CODE-POLISH-AND-FULL-TESTS-120-STAGES-20261228.md` и `DESIGN-PR137-POST-CI-FAILURE-AUTH-WEBHOOK-120-STAGES-20261228.md` в Coordination. Это исторические входные данные, а не актуальные статусы.

## 1. Мандат и ожидаемый результат

Выполни все 120 этапов как одну законченную DESIGN-волну: актуализируй существующую работу PR #137 относительно live main, проверь и исправь только DESIGN-owned код/тесты, повтори все относящиеся к PR UI/browser/accessibility/CI проверки, сохрани точные доказательства и handoff. Цель — получить проверяемый PASS всех DESIGN-owned gates либо честный BLOCKED с точной причиной и evidence. Не объявляй Wave 1 завершённой, если обязательные проверки skipped/not run или не относятся к одному финальному SHA.

Ты — исполнитель DESIGN, не координатор проекта. Не проводи повторный общий аудит всего репозитория и не меняй roadmap, общие реестры или owner decisions. Не поручай координаторские решения себе. Не начинай CORE Wave 2.

## 2. Обязательные ограничения

1. До любого анализа, планирования, редактирования или запуска проверок прочитай `MASTER_DEVELOPMENT_ROADMAP.md` и выполни `docs/coordination/AGENT_MANDATORY_GATE.md` в ветке `Coordination` целиком. Не начинай задачу до фиксации стартовой сверки и проверки blocker/approval. Если документ недоступен или требование невыполнимо — остановись со статусом BLOCKED.
2. Полностью прочитай документы, перечисленные в обязательном gate, включая `LIVE_BRANCH_REGISTRY.md`, `BRANCH_SYNC_MATRIX.md`, `PROJECT_NEXT_STEPS.md`, `HANDOFF_REGISTER.md`, `DECISIONS.md`, `BLOCKERS.md`, `INTEGRATION_STATUS.md`, `INTEGRATION_CONTRACTS.md`, `BASELINE.md`, `MIGRATION_REGISTER.md`, актуальные DESIGN handoffs и CORE Wave 1 handoff.
3. Проверь live Coordination HEAD, main HEAD, ветку, PR #137, полный diff, commits, mergeability, все свежие workflow runs и checkout SHA.
4. Работай только в существующей ветке `design/UI-002-skip-link-focus`; не создавай новую ветку/PR и не меняй чужие ветки.
5. Не выполняй merge, rebase, cherry-pick, force-push, retarget PR, close PR, deploy, release или изменения main/Coordination. Если синхронизация с main требует операции, запрещённой этим заданием, остановись и передай координатору точную рекомендацию; не выполняй её самостоятельно.
6. Не меняй backend/API/auth/session/RBAC/Platform Operator/Tenant/Workspace mapping, DB schema/migrations, webhook admission/security semantics, коммерческие правила или CORE fixtures.
7. Не ослабляй security semantics, required checks, тестовые assertions, branch protection, workflow permissions или secrets. Запрещены skip/only/quarantine/continue-on-error, маскирующие retries и произвольное увеличение timeout.
8. Не создавай и не выдавай себе Platform Operator grants, auth claims, Tenant/Workspace IDs, membership, cookies, credentials или webhook secrets.
9. Только synthetic data, disposable secrets и изолированные GitHub-hosted runners. Не использовать production/customer data, реальные секреты, платежи, внешние live integrations или production/staging DDL.
10. Ручной screen-reader/assistive-technology review нельзя объявлять выполненным автоматизированным тестом. Отдельно укажи HUMAN REVIEW REQUIRED.
11. Каждый вывод привязывай к exact SHA, workflow run/job, логам и артефактам. Старый PASS не переносится на новый SHA автоматически.
12. Агент создаёт только свой уникальный handoff в `docs/coordination/handoffs/inbox/`; общие сводные документы Coordination обновляет координатор.
13. Не сообщай владельцу промежуточные статусы. Продолжай самостоятельно в пределах разрешений до полного PASS или доказанного BLOCKED.

## 3. Контекст CORE Wave 1 и принятых решений

PR #166 был объединён в main. Последний подтверждённый merge commit и main HEAD: `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`. CORE Wave 1 handoff: `docs/coordination/handoffs/inbox/CORE-W1-SAAS-FOUNDATION-HANDOFF-20261228.md`. В отчёте CORE указаны, среди прочего, реальные HTTP + PostgreSQL проверки Tenant isolation, webhook acceptance и auth provisioning. Обязательно прочитай полный handoff и перепроверь его выводы на актуальных SHA; не считай текст отчёта заменой CI evidence.

Владелец утвердил двухуровневое управление пользователями:
- `/api/auth/users` остаётся Platform Operator-only (глобальный уровень).
- Администратор Tenant должен управлять пользователями только своего Tenant через отдельный tenant-scoped контракт, без системных полномочий.
- Это решение не означает, что tenant-scoped endpoints уже реализованы или что DESIGN может самостоятельно создавать такой контракт.
- CORE Wave 1 проверил operator-only поведение `/api/auth/users`: anonymous отказ, tenant-admin отказ, синтетический Platform Operator — успех, отзыв grant — немедленный отказ. Сверь фактические детали с CORE handoff и актуальным кодом.
- Не переписывай тест так, чтобы обычный Tenant admin получал доступ к `/api/auth/users`; не подменяй отказ на успех.
- Webhook valid-secret 200 и tenant fencing были проверены CORE на synthetic PostgreSQL mapping; DESIGN не меняет route admission и не создаёт собственные DB mappings.

## 4. 120 обязательных этапов

### A. Стартовый gate и live baseline
001. Прочитай этот prompt полностью и зафиксируй 120 этапов как обязательный ledger.
002. Прочитай `AGENT_MANDATORY_GATE.md` полностью в live Coordination.
003. Прочитай `MASTER_DEVELOPMENT_ROADMAP.md` и все обязательные сводные документы gate.
004. Прочитай `LIVE_BRANCH_REGISTRY.md` и проверь актуальный branch inventory.
005. Прочитай предыдущие DESIGN handoffs, audit report PR #137 и оба предыдущих DESIGN prompts.
006. Прочитай CORE Wave 1 handoff и OWNER auth decision; выдели только факты, влияющие на UI acceptance.
007. Зафиксируй live Coordination HEAD SHA и время проверки.
008. Зафиксируй live main HEAD SHA и время проверки.
009. Получи live branch HEAD, PR #137 metadata, base/head SHA, state, mergeability, diff stats и commits.
010. Сверь стартовые refs, scope, approvals, blockers и план; при конфликте/неясности остановись BLOCKED до любых изменений.

### B. PR #137 и безопасная синхронизация
011. Убедись, что PR #137 открыт, не merged, и его head соответствует целевой ветке.
012. Получи полный актуальный PR diff и список файлов; зафиксируй точные изменения.
013. Проверь, какие commits относятся к DESIGN и не затрагивают чужую работу.
014. Определи фактическую ancestry ветки относительно live main и merge-base.
015. Проверь, какие изменения main после старого base пересекаются с PR #137.
016. Составь перечень конфликтных/совпадающих файлов без редактирования main.
017. Проверь, можно ли безопасно продолжать в текущей ветке без переписывания истории.
018. Не выполняй rebase/merge/retarget; если без этого невозможно валидно тестировать или открыть diff — зафиксируй BLOCKED и запроси координатора.
019. Если текущая ветка уже содержит изменения CORE Wave 1, проверь их provenance и не переписывай.
020. Сохрани baseline SHA и анализ синхронизации в итоговом handoff.

### C. UI-002 skip-link и focus behavior
021. Изучи актуальный App Shell и landmark `main#main`.
022. Проверь skip-link markup, accessible name и реальную цель перехода.
023. Проверь визуальное скрытие skip-link до клавиатурного фокуса.
024. Проверь появление по `:focus-visible`, а не по произвольному pointer focus.
025. Проверь, что Enter активирует переход к main landmark.
026. Проверь, что фокус после перехода оказывается в ожидаемом доступном месте.
027. Проверь последовательность Tab и Shift+Tab до/после skip-link.
028. Проверь отсутствие keyboard trap и неожиданных focus jumps.
029. Проверь видимость focus indicator во всех затронутых интерактивных компонентах.
030. Проверь контраст focus indicator и skip-link в light/dark themes.
031. Проверь отсутствие layout shift при появлении skip-link.
032. Проверь 375×800, 768×900, 1440×900 и промежуточные ширины.
033. Проверь zoom/reflow 200% и отсутствие горизонтальной потери контента.
034. Проверь prefers-reduced-motion и отсутствие обязательной анимации.
035. Проверь forced-colors/high-contrast режим, если runner поддерживает.
036. Проверь landmarks, heading hierarchy и accessible names затронутых страниц.
037. Проверь уникальность IDs и корректность ARIA references.
038. Проверь keyboard-only interactions для затронутых компонентов.
039. Внеси минимальные DESIGN-owned исправления только при доказанном дефекте.
040. Добавь/обнови регрессионные проверки без ослабления ожидаемого поведения.

### D. Реальная регрессия браузера и UI shell
041. Прочитай актуальные Playwright config и все UI E2E scripts из `web/package.json`.
042. Проверь Shell suite на чистом изолированном runner.
043. Проверь загрузку шрифтов и фактические кириллические glyphs, а не только `document.fonts.ready`.
044. Проверь сетевые ответы font assets и диагностику 404/blocked fonts.
045. Проверь route, heading, active tab и продуктовую семантику /team без устаревших ожиданий.
046. Проверь Search E2E на реальной synthetic indexable fixture поддержанным путём.
047. Проверь eventual consistency с ограниченным polling только там, где она доказана архитектурой.
048. Проверь диагностику отсутствующего search result и первопричину ошибки.
049. Проверь finally cleanup синтетических записей и отдельную data directory.
050. Повтори Shell suite минимум дважды на чистых isolated runs.
051. Проверь Operations E2E.
052. Проверь clean-start и first-run сценарии.
053. Проверь onboarding и wizard suites.
054. Проверь agents и dialogs suites.
055. Проверь CRM, leads и tasks suites.
056. Проверь docs, calendar и training suites.
057. Проверь все оставшиеся UI E2E scripts из package.json.
058. Проверь консоль браузера, hydration warnings, failed requests и runtime errors.
059. Сохрани относящиеся к первичным сбоям screenshots/traces/logs, если доступны.
060. Убедись, что fixtures изолированы, очищаются и не загрязняют последующие suites.

### E. Auth/system: интеграция с CORE Wave 1 без изменения security contract
061. Прочитай актуальный `web/e2e/system.check.mjs` и связанные тесты целиком.
062. Сопоставь stage 18 из предыдущего отчёта с актуальным exact HEAD и новым CORE handoff.
063. Подтверди, что `/api/auth/users` проверяется как Platform Operator-only.
064. Проверь, что обычный Tenant admin не получает доступ к глобальному endpoint.
065. Проверь, что тест не предполагает несуществующий tenant-scoped endpoint/DTO/permission.
066. Используй только synthetic Platform Operator fixture, созданный и разрешённый CORE-owned тестовой инфраструктурой.
067. Не создавай и не изменяй системные grants/claims/identities со стороны DESIGN.
068. Проверь anonymous, tenant-admin, authorized operator и revoked-grant outcomes по CORE-approved contract, если соответствующий fixture доступен.
069. Проверь, что downstream viewer/Lead/Task assertions не маскируют provisioning failure и честно показывают cascade.
070. Если fixture/contract отсутствует или CORE evidence не воспроизводится, оставь проверку BLOCKED с точным HTTP evidence и handoff; не исправляй auth/backend.
071. Сверь поведение logout, logout-all, session replay и Workspace switch с подтверждёнными CORE тестами.
072. Не меняй auth/session APIs, middleware, guards, cookies или session lifecycle.
073. Проверь, что UI корректно отображает denied/unauthorized/expired states, не раскрывая лишнюю информацию.
074. Проверь, что ошибки доступа не приводят к утечке Tenant/Workspace existence.
075. Проверь UI role-aware navigation как UX, не принимая скрытие кнопки за server authorization.
076. Проверь отсутствие фиктивного Platform Operator bootstrap или auto-elevation в UI tests.
077. Сверь stage 34 webhook UI assertions с CORE HTTP acceptance evidence.
078. Не отправляй реальные webhook delivery и не меняй public webhook admission.
079. Не добавляй UI-only обход secret validation или Tenant mapping.
080. Зафиксируй независимые DESIGN PASS и CORE-dependent BLOCKED раздельно, без ложного aggregate PASS.

### F. Accessibility и визуальная проверка
081. Запусти все доступные автоматизированные accessibility checks.
082. Проверь axe/другие accessibility reports и классифицируй нарушения по impact.
083. Проверь keyboard navigation на всех затронутых маршрутах.
084. Проверь focus order, focus visibility и focus restoration после dialog/navigation.
085. Проверь accessible names/labels для форм и кнопок.
086. Проверь color contrast по существующим design tokens и поддерживаемым состояниям.
087. Проверь responsive layout на mobile/tablet/desktop.
088. Проверь dark/light themes на критичных страницах.
089. Проверь zoom/reflow и отсутствие clipping/overlap.
090. Подготовь отдельный список human-only review: NVDA/VoiceOver/другой реальный screen reader, реальное устройство и ручная проверка.
091. Не обозначай human-only review как выполненный, если его не проводил человек.
092. Проверь, что accessibility tests запускаются в обязательном workflow, а не только локально.
093. Проверь, что отсутствие runner capability помечено NOT RUN, а не PASS.
094. Исправь только DESIGN-owned accessibility дефекты, не меняя backend/security contracts.
095. Повтори focused accessibility checks после исправлений.

### G. Качество кода и CI workflow
096. Прочитай актуальные `.github/workflows/ci.yml` и `ui-audit.yml` целиком.
097. Проверь triggers и фактическое исполнение на целевой ветке/PR.
098. Проверь typecheck на GitHub-hosted runner.
099. Проверь полный lint scope.
100. Проверь полный Vitest suite.
101. Проверь color/contrast checks проекта.
102. Проверь AI evaluation dry-run без платных/live вызовов.
103. Проверь production build.
104. Проверь lockfile consistency и отсутствие package drift.
105. Проверь Security R4, R4b и R5 — только как обязательные gates, не меняя их семантику.
106. Проверь обязательные PostgreSQL 16/17 jobs, если они входят в PR gate; не запускай миграции/DDL вручную.
107. Проверь Full UI Audit P1a–P5 и Accessibility jobs; skipped/cancelled/not-run означает незавершённость.
108. Проверь aggregate required gate и его зависимость от всех обязательных jobs.
109. Проверь точный checkout SHA каждой job и отсутствие секретов в логах/artifacts.
110. Не редактируй workflow/permissions/required checks ради зелёного результата; если есть workflow defect, документируй и передай координатору.

### H. Исправления, повторная приёмка и handoff
111. Внеси только минимальные DESIGN-owned изменения в существующей ветке, сохраняя fast-forward history и чужие commits.
112. Перед каждым commit перепроверь live branch HEAD и отсутствие параллельной записи.
113. Разделяй логически независимые исправления на понятные commits.
114. После каждой правки запусти соответствующий focused suite на hosted runner.
115. После focused PASS повтори все связанные UI suites.
116. Запусти полный обязательный CI/UI acceptance после последнего изменения.
117. Получи все jobs, steps, logs, artifacts и conclusions финального exact-SHA run; устрани каждую DESIGN-owned первопричину и повтори цикл.
118. Проверь PR #137 metadata, diff, ветку и все blockers; не выполняй merge/rebase/retarget/close.
119. Создай уникальный handoff в `docs/coordination/handoffs/inbox/`, перечисли этапы 001–120 со статусами, SHA, commits, CI run/job URLs, изменённые файлы, PASS/FAIL/BLOCKED/NOT RUN, human review и остаточные риски; затем fetch-проверь файл в live Coordination.
120. Подготовь итоговый verdict: **DESIGN PASS / READY FOR COORDINATOR REVIEW** только при выполнении всех DESIGN-owned gates на exact HEAD; иначе **BLOCKED** с конкретными владельцами/причинами и evidence. Отдельно укажи, что PR не merged и production/customer data не затронуты.

## 5. Условия завершения

**DESIGN PASS / READY FOR COORDINATOR REVIEW** возможен только если:
- все доступные DESIGN-owned lint/typecheck/Vitest/color/eval/build проверки успешны;
- все относящиеся к PR Shell/Operations/UI E2E suites действительно выполнены и PASS;
- автоматизированная Accessibility и Full UI Audit P1a–P5 PASS;
- обязательные security и PG16/PG17 jobs выполнены и PASS, если они являются частью текущего gate;
- required aggregate gate PASS;
- каждый результат относится к финальному exact HEAD SHA;
- нет скрытых skipped/cancelled/neutral/not-run обязательных jobs;
- PR diff проверен, scope соблюдён, handoff сохранён и fetch-проверен.

Human-only screen-reader review может остаться **NOT RUN — HUMAN REVIEW REQUIRED** и должен быть явно вынесен как отдельный ручной gate; не подменять им автоматизированную accessibility проверку. Если CORE-owned contract/fixture остаётся недоступным, выполнить все независимые DESIGN suites и завершить **BLOCKED — CORE DEPENDENCY**, не выдавая частичный успех за PASS.

## 6. Формат финального сообщения владельцу

Только короткое резюме на русском:
- финальный branch HEAD SHA и PR #137 state/base/head;
- число этапов PASS / BLOCKED / NOT RUN;
- изменённые файлы и назначение;
- ссылки на финальные CI runs/jobs и результат;
- human-only review status;
- остаточные CORE/external blockers;
- ссылка на handoff в Coordination;
- подтверждение, что merge/deploy не выполнялись.

Полный технический отчёт и журнал 120 этапов должны находиться в репозитории, а не переноситься целиком в чат.
