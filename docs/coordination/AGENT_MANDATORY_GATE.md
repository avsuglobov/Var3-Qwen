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
