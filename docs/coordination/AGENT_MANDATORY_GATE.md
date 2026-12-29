# Обязательный стартовый шлюз для всех ИИ-агентов Var3-Qwen

**Статус:** обязательное правило владельца от 2026-12-26. **Координационная ветка:** `Coordination`.

## 1. Запрет до прохождения шлюза
До чтения актуальной Coordination и стартовой сверки агенту запрещено начинать анализ задачи, планирование реализации, редактирование, генерацию/изменение кода, тестов или конфигурации, запуск команд/тестов, миграции, Git/PR операции, deployment или изменение внешних систем. Разрешено только получить доступ к репозиторию и прочитать этот регламент. Если Coordination недоступна — остановиться со статусом BLOCKED, не работать по памяти.

## 2. Обязательные действия перед каждой задачей
1. Открыть именно текущую ветку `Coordination` и проверить её live HEAD SHA.
2. Прочитать полностью: этот файл; `MASTER_DEVELOPMENT_ROADMAP.md`; `PROJECT_NEXT_STEPS.md`; `BRANCH_SYNC_MATRIX.md`; `README.md`; `WORKSTREAMS.md`; `HANDOFF_REGISTER.md`; `DECISIONS.md`; `BLOCKERS.md`; `INTEGRATION_STATUS.md`; `INTEGRATION_CONTRACTS.md`; `BASELINE.md`; `MIGRATION_REGISTER.md`; назначенный handoff и связанные документы.
3. Проверить live `main` HEAD, целевую task branch/PR (если есть), последние CI runs на точных SHA и фактические контракты/файлы задачи.
4. Проверить новые owner decisions, blockers, approvals, acceptance criteria и изменения среды после исходной постановки.
5. До любого изменения или запуска проверки зафиксировать стартовую запись: задача/scope, роль, Coordination SHA, main SHA, task branch/SHA, прочитанные документы, решения и blockers, план, разрешения, acceptance/evidence.
6. Получить отдельное разрешение владельца для owner decisions, межпоточных контрактов, миграций, общей БД, security, payments, SaaS route admission и иных gated actions.

## 3. Обязательная остановка
Остановиться и выставить BLOCKED, если Coordination недоступна; SHA нельзя подтвердить; задача противоречит owner decision; отсутствует handoff/approval/test identity/fixture; baseline изменился и влияние не оценено; contract/acceptance неоднозначен; действие затрагивает production/shared data, секреты, оплату, миграции или необратимые изменения без отдельного разрешения. Нельзя самостоятельно снимать blocker или придумывать approval.

## 4. Ветки и запись
- `main` — источник истины для текущего продукта/кода.
- `Coordination` — обязательный источник задач, handoffs, контрактов, решений, blockers и очередности.
- `archive/*` — исторические неизменяемые refs.
- CORE/UI — роли, а не старые постоянные branch names. Новую task branch создавать от проверенного main только по явному заданию.
- Не менять чужие ветки и общие реестры Coordination. Входящую передачу сохранять отдельным файлом с уникальным ID в `docs/coordination/handoffs/inbox/`; сводные реестры обновляет координатор.
- Merge/rebase/cherry-pick/force-push, изменение main, release, migration, production/staging DDL, route cutover, payment/provider activation требуют отдельного явного разрешения владельца.

## 5. Отчёт
Указать стартовый/конечный SHA, изменённые файлы/ветки, команды и workflow run IDs, PASS/FAIL/BLOCKED/SKIPPED/NOT RUN, evidence, реализованное/проверенное/предложенное/неизвестное, contract/handoff IDs, новые/снятые blockers и необходимость owner acceptance. Не переносить PASS со старого SHA на новый.

## 6. Обязательный текст в каждом prompt
«До любого анализа, планирования, редактирования или запуска проверок прочитай `MASTER_DEVELOPMENT_ROADMAP.md` и выполни `docs/coordination/AGENT_MANDATORY_GATE.md` в ветке `Coordination` целиком. Не начинай задачу до фиксации стартовой сверки и проверки blocker/approval. Если документ недоступен или требование невыполнимо — остановись со статусом BLOCKED».

## 7. Техническое ограничение
Это обязательное процессное правило владельца, но сам Markdown не блокирует технически запуск кода. Для жёсткого enforcement нужны repository rules/required checks; текущая конфигурация не подтверждена. Не заявлять о технической блокировке, пока она не настроена и проверена.
---

## 8. Обязательный цикл фиксации работы в Coordination — правило владельца от 2026-12-27

Это правило обязательно для **всех ИИ-агентов и всех ролей**, прежде всего CORE и DESIGN, независимо от чата, модели, исполнителя, типа задачи и того, является работа аналитической или реализационной.

### До начала любой работы
1. Получить live HEAD ветки `Coordination` и читать документы именно с этого HEAD.
2. Прочитать полностью этот gate, `MASTER_DEVELOPMENT_ROADMAP.md`, `PROJECT_NEXT_STEPS.md`, `BRANCH_SYNC_MATRIX.md`, `README.md`, `WORKSTREAMS.md`, `HANDOFF_REGISTER.md`, `DECISIONS.md`, `BLOCKERS.md`, `INTEGRATION_STATUS.md`, `INTEGRATION_CONTRACTS.md`, `BASELINE.md`, `MIGRATION_REGISTER.md`, а также назначенное задание и связанные handoffs.
3. Сверить задачу с roadmap, очередностью, решениями владельца, зависимостями, открытыми блокерами и уже выполненной работой. Не дублировать закрытые задачи и не продолжать устаревший план.
4. Зафиксировать стартовый baseline: Coordination SHA, main SHA, task branch/PR SHA, Task ID, роль, scope, прочитанные документы, решения, blockers, approvals, план и acceptance.
5. Если нет доступа к Coordination, нельзя проверить SHA или обязательные документы, есть конфликт планов либо отсутствует обязательное разрешение — STOP/BLOCKED. Запрещено работать по памяти или старому prompt.

### Во время работы
1. Не выходить за согласованный scope. Новые задачи, решения и зависимости записывать как предложения, не исполнять без согласования.
2. Вести фактический журнал: что проверено/изменено, где, на каком SHA, какими командами или действиями, результат и ссылка на evidence.
3. Статусы различать строго: PLANNED, IN PROGRESS, IMPLEMENTED, TESTED, VERIFIED, ACCEPTED BY OWNER, BLOCKED, NOT RUN. Реализация не равна проверке; проверка не равна приёмке владельцем.
4. При изменении main, Coordination, контракта, blocker или owner decision повторно оценить влияние. Не переносить PASS и выводы на новый SHA без повторной проверки.

### После каждого завершённого этапа и перед остановкой/передачей
1. Каждый агент обязан сохранить полный handoff-отчёт в `docs/coordination/handoffs/inbox/` в ветке `Coordination` с уникальным Task ID/отчётным ID. Отчёт включает стартовые и конечные SHA, scope, изменённые файлы, commits/PR, выполненные действия, команды/workflow IDs, PASS/FAIL/BLOCKED/SKIPPED/NOT RUN, ссылки на evidence, остаточные риски, решения, новые/снятые blockers, невыполненное и следующий шаг.
2. Для аналитической задачи явно написать, что код/тесты/CI/БД не менялись и не запускались, если это так. Для реализации указать точные commit SHA и PR.
3. Если агент не может записать файл непосредственно в Coordination, он обязан остановиться перед объявлением задачи завершённой, сохранить отчёт в доступном месте, сообщить BLOCKED и предоставить координатору точный файл/содержание для публикации. Нельзя молча считать передачу завершённой.
4. Агент не редактирует общие сводные документы и реестры. Он создаёт только свой уникальный handoff. Координатор после проверки обновляет `HANDOFF_REGISTER.md`, `PROJECT_NEXT_STEPS.md`, `INTEGRATION_STATUS.md`, `BLOCKERS.md`, `DECISIONS.md` и/или roadmap — только те, на которые реально влияет результат.
5. Перед закрытием этапа агент проверяет, что handoff доступен по ссылке в live Coordination, и сообщает его путь, commit SHA и статус. Если запись не подтверждена — статус не выше READY FOR COORDINATOR REVIEW.

### Защита от потери и конфликтов
- Coordination — единый обязательный источник планов, задач, решений, handoffs и статусов; main — единственный источник продуктового кода.
- Не создавать копии roadmap и повторные файлы одного назначения. Обновлять существующие сводные документы на месте; новые handoff-файлы создавать только как отдельные отчёты с уникальными ID.
- Не выполнять force-push, merge/rebase/cherry-pick Coordination в main, не изменять main и не менять чужие handoffs без отдельного разрешения.
- Если Coordination HEAD изменился во время подготовки записи, перечитать актуальный HEAD и повторить безопасную запись; не перезаписывать чужие изменения.
- Markdown-регламент сам по себе не блокирует технически действия. Фактический enforcement через branch protection/required checks должен быть отдельно настроен и проверен.


## 7. Канонический реестр веток — обязательное правило

До выбора checkout/target branch агент обязан открыть `LIVE_BRANCH_REGISTRY.md` в текущей live ветке `Coordination` и сверить его с актуальным GitHub branch inventory. Этот реестр имеет приоритет над любыми названиями веток в старых prompts, handoffs и исторических разделах документов. CORE и DESIGN — роли, а не постоянные ветки. На snapshot 2026-12-27 постоянные refs `saas/w4-product-foundation`, `design/UI-BASELINE-001` и `UI-frontend` отсутствуют; существующие `core/P0-tenant-isolation-preparation` и `design/UI-002-003-preparation` — только подготовительные refs, не разрешение на реализацию. Новую ветку `core/<TASK-ID>-<slug>` или `design/<TASK-ID>-<slug>` можно создавать только по отдельному owner approval и от exact live `main` SHA. Если branch отсутствует, SHA расходится или назначение неоднозначно — BLOCKED; не создавать/не подменять refs самостоятельно.


## 9. Обязательное подтверждение владельца перед изменениями и destructive actions

Это правило действует для **всех ИИ-агентов, моделей, чатов, ролей и задач** и имеет приоритет над формулировками старых prompts/handoffs.

### 9.1. Изменение кода и исполняемых файлов

До первой записи/изменения любого source code, tests, scripts, workflows, configuration, dependencies, migrations, fixtures или иных исполняемых/product files агент обязан:
1. Остановиться до изменения.
2. Запросить у владельца явное письменное подтверждение в активном чате.
3. В запросе указать exact branch/ref и base/current HEAD SHA, полный список файлов, полный proposed diff, цель, риски, команды проверки, план отката и предполагаемые commit/PR действия.
4. Дождаться отдельного недвусмысленного ответа владельца, разрешающего именно этот diff и scope.
5. Не считать молчание, общее «продолжай», разрешение на аудит/план, старое approval или согласование другого diff подтверждением.
6. При изменении diff, файлов, ветки или scope повторно запросить approval.

До approval разрешены read-only анализ и подготовка предложений/patch snippets в отчёте. Запрещено применять patch, редактировать файлы или создавать implementation commit.

### 9.2. Destructive fixture и DB actions

Перед **каждым** подключением/запуском, который может создать, изменить или удалить данные/ресурсы, включая DB provisioning/creation, SQL/DDL, migrations, TRUNCATE, DROP, DELETE, destructive seeding, fixture setup, cleanup и teardown, агент обязан:
1. Остановиться до подключения/исполнения.
2. Отдельно запросить письменное approval владельца.
3. Перечислить точные команды, environment, host/port, database identity/name, role/privileges, затрагиваемые данные, destructive effects, run ID/nonce, доказательство изоляции, backup/recovery и abort/teardown plan.
4. Приложить exact approved code/diff SHA и результат независимой safety review, если применимо.
5. Дождаться явного approval, называющего именно этот target и операции.
6. Непосредственно перед действием повторно проверить target identity; любое расхождение означает abort и новый запрос.

Approval на изменение fixture code **не** разрешает запуск fixture. Approval на один запуск/target не разрешает следующий запуск или другой target. Никакие production, staging, shared DB или customer/payment data не допускаются.

### 9.3. Фиксация approval

В handoff записывать точную ссылку/формулировку approval, время, approved diff SHA, branch, команды и target. Не записывать секреты/credentials. При отсутствии или неоднозначности — BLOCKED / PENDING OWNER APPROVAL; агент обязан остановиться.

## 10. Repository-first отчёты и evidence

Отчёты и доказательства должны сохраняться в GitHub repository, а не только в чате, attachments или локальном временном каталоге.

1. **Coordination — каноническое место для audit reports, handoffs и evidence.** Не записывать аудиторские отчёты/скриншоты в продуктовые CORE/DESIGN ветки, если владелец отдельно не разрешил это для конкретной задачи.
2. Полный отчёт сохранять отдельным уникальным handoff в `docs/coordination/handoffs/inbox/`.
3. Скриншоты, traces, sanitized logs, JSON/JUnit reports и иные подтверждения сохранять в уникальном каталоге `docs/coordination/evidence/<workstream>/<TASK-ID>/`.
4. Сохранять реальные binary screenshot/trace files и полезные sanitized machine-readable reports, а не только Markdown-ссылки, chat attachments или локальные пути.
5. В отчёте вести evidence manifest: artifact path, purpose, exact source SHA, workflow/run ID или command, browser/OS/tool versions, SHA-256 и отметка original/sanitized.
6. Не сохранять credentials, tokens, secrets, environment dumps, персональные, customer/payment data. Использовать synthetic или redacted data.
7. Использовать уникальные имена, не перезаписывать существующие evidence. После записи повторно прочитать файлы из live Coordination и проверить commit SHA, path, size и hash, где доступно.
8. Если агент не может сохранить binary evidence непосредственно в репозитории, он обязан указать точные отсутствующие файлы и выставить BLOCKED для evidence persistence. Нельзя объявлять задачу завершённой/VERIFIED; chat attachment не заменяет repository evidence.
9. В финальном ответе указывать GitHub links и commit SHA. Не утверждать, что evidence сохранено, пока оно не перечитано и не проверено.

Эти правила не дают разрешения на изменение product branches или выполнения destructive actions; для них по-прежнему требуется отдельное approval владельца.
