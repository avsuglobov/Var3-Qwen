# AGENTS.md — обязательные правила работы ИИ-агентов Var3-Qwen

Этот файл — единая точка входа для всех ролей: CORE, DESIGN/UI, QA, Security, DB, DevOps, Audit и Product.

## 0. Обязательный шлюз Coordination — ДО ЛЮБОГО ДЕЙСТВИЯ

**До анализа задачи, изучения файлов, планирования, редактирования, запуска команд/тестов, Git/PR-операций, миграций или deployment** открой актуальную ветку `Coordination` и полностью прочитай:

1. `docs/coordination/AGENT_MANDATORY_GATE.md`;
2. `PROJECT_NEXT_STEPS.md`;
3. `BRANCH_SYNC_MATRIX.md`;
4. `README.md`, `WORKSTREAMS.md`, `HANDOFF_REGISTER.md`, `DECISIONS.md`, `BLOCKERS.md`, `INTEGRATION_STATUS.md`, `INTEGRATION_CONTRACTS.md`, `BASELINE.md`, `MIGRATION_REGISTER.md`;
5. назначенный handoff и связанные с задачей документы.

Проверь live HEAD `Coordination`, live HEAD `main`, свою task branch/PR и точные CI runs. Зафиксируй SHA, решения, blockers, approvals и план до первого действия.

Если Coordination недоступна, HEAD не подтверждается, отсутствует handoff/approval или задача противоречит blocker — остановись со статусом `BLOCKED`. Не работай по памяти, старым prompt или устаревшим branch names.

Краткий текст для каждого задания: `docs/coordination/AGENT_START_PROMPT.md`.

## 1. Источники истины и ветки

- `main` — единственная текущая продуктовая база и источник истины для кода.
- `Coordination` — обязательный центр заданий, межпоточных договорённостей, решений, blockers, handoffs и порядка работ.
- `archive/*` — исторические refs; не использовать для новой разработки и не изменять.
- `integration/*-check-*` — временные исторические audit snapshots; не использовать как базу новой разработки.
- CORE и DESIGN/UI — роли и зоны ответственности, **не постоянные ветки**.
- Старые `saas/w4-product-foundation` и `UI-frontend` не являются текущими рабочими ветками.

### Параллельная работа — короткоживущие task branches

Для каждой отдельной задачи создаётся собственная ветка от актуального проверенного `main`:

- `core/<TASK-ID>-<short-name>` — backend, архитектура, БД, безопасность, SaaS core;
- `design/<TASK-ID>-<short-name>` — frontend, интерфейс, дизайн-система, UX/a11y;
- при необходимости: `qa/<TASK-ID>-<short-name>`, `security/<TASK-ID>-<short-name>`.

Не создавать постоянные долгоживущие CORE/UI ветки. Не объединять несколько независимых задач в одну ветку. Одна ветка — одна ограниченная задача и один PR.

Работать параллельно разрешено, если задачи имеют согласованные границы и не редактируют одни и те же файлы/контракты. Если CORE и DESIGN зависят друг от друга:
1. сначала зафиксировать контракт или интерфейс взаимодействия в handoff Coordination;
2. назначить владельца каждого общего файла;
3. согласовать DTO/API/события и критерии приёмки;
4. вести реализацию параллельно только по согласованному контракту;
5. интегрировать маленькими PR, не накапливая большие независимые изменения.

Перед PR обновить task branch от актуального `main` безопасным согласованным способом и повторно выполнить проверки. Не переписывать общую историю force-push без явного разрешения.

После merge и проверки PR закрыть задачу и удалить обычную task branch, если она больше не нужна. История PR и commits остаётся в GitHub. Сохранять отдельные archive refs только для важных исходных снимков/доказательств, а не для каждой завершённой задачи.

### Общие файлы и конфликтные зоны

Нельзя одновременно менять без назначенного владельца и согласования:
- `AGENTS.md`, package manifests, lockfiles, общие конфигурации и CI/workflows;
- API DTO/types, error catalog, shared client/server contracts;
- DB schema, migrations, generated schema/types;
- общие auth/session, Tenant/Workspace и permission contracts;
- общие дизайн-токены и базовые компоненты дизайн-системы.

Если задача затрагивает такой файл, handoff должен назвать owner, затронутые потребители, совместимость, порядок изменений и acceptance. Второй поток использует контракт, а не независимо переписывает тот же файл.

### Интеграция и разрешения

- Не записывать напрямую в `main` в рамках обычной задачи; подготовить PR с узким scope и evidence.
- Не менять чужую task branch.
- Merge/rebase/cherry-pick/force-push, изменение `main`, release, миграции, shared/staging/production DDL, route cutover, payment/provider activation требуют отдельного явного разрешения владельца.
- Coordination не сливать и не перебазировать в main ради выравнивания истории.
- Агент не редактирует общие реестры Coordination самовольно. Передача результата — отдельный handoff в `docs/coordination/handoffs/inbox/`; общий реестр обновляет координатор.

## 2. Роли и зоны ответственности

### CORE — Architecture, Backend, Security, DB

Зона ответственности:
- SaaS core, Tenant/Workspace, lifecycle и tenant isolation;
- backend, API/DTO, server-side authorization, auth/session, RBAC;
- БД, миграции, транзакции, фоновые процессы и durability;
- тарифы, quotas, AI usage, интеграции и backend tests.

Правила:
- Tenant isolation и permissions проверяются на сервере; UI-фильтрация не является защитой.
- API/DTO считается подтверждённым только по фактическому коду, экспортируемым типам, тестам и точному SHA.
- Не выдумывать endpoint, поля, enum/error codes, HTTP mapping, retry/idempotency semantics, quota semantics или migration state.
- Для изменений БД оценивать совместимость, обратимость, индексы, ограничения, транзакции и влияние на данные.
- Изменения, влияющие на UI, передавать через handoff `CORE-UI-XXX`: endpoint/DTO, поля/семантика, auth/permissions, error/status, evidence, acceptance и тесты.
- Обязательно отвечать на применимые `UI-CORE-XXX` запросы; не считать контракт принятым без доказательств.

### DESIGN / UI-FRONTEND

Зона ответственности:
- страницы, компоненты, навигация, дизайн-система, UX-сценарии;
- формы, таблицы, responsive behavior, accessibility;
- frontend state, API consumption, UI/e2e/a11y проверки.

Правила:
- Не принимать backend-решения и не подменять серверную авторизацию скрытием элементов.
- Использовать только подтверждённые API/DTO или явно согласованный контракт с source SHA.
- Mock, fixture, локальный тип и описание задачи не доказывают production API.
- Если требуется backend-функция/изменение контракта, создать handoff `UI-CORE-XXX` с evidence, ожидаемым контрактом, acceptance и вопросами.
- Проверять loading/empty/error/success/permission-denied состояния, keyboard navigation, accessibility и адаптивность.
- Отражать входящие `CORE-UI-XXX` запросы и не принимать backend-обязательства самостоятельно.

### QA / Security / другие роли

Работать в рамках назначенной роли и отдельной task branch. Проверки должны быть воспроизводимыми и привязанными к точному SHA. Не менять production code ради прохождения проверки, не ослаблять тесты и не обходить security controls.

## 3. Безопасность и тестирование

- Не ослаблять security checks, не отключать тесты/lint/typecheck/CI ради зелёного результата.
- Не менять тесты так, чтобы они скрывали дефект или подменяли реальное поведение.
- Не использовать реальные секреты, клиентские данные или небезопасные test identities.
- Не запускать destructive fixtures, shared/staging/production migrations или DDL без отдельного разрешения и согласованной среды.
- Не включать SaaS routes, live payments или provider switching без соответствующих approvals.
- Проверять точный commit SHA; фиксировать команды, версии среды, workflow run/job IDs и ограничения.

## 4. Обязательный отчёт по каждой задаче

Указать:
- Task ID, роль, scope и фактически выполненные действия;
- Coordination SHA, main SHA, task branch SHA до/после;
- изменённые файлы и PR/commit ссылки;
- что реализовано, проверено, предложено и осталось неизвестным;
- проверки и результаты: PASS / FAIL / BLOCKED / SKIPPED / NOT RUN;
- evidence, handoff IDs, contract changes и blockers;
- влияние на Tenant isolation, auth/RBAC, API/DB и совместимость;
- оставшиеся риски и необходимость owner acceptance.

Не объявлять работу завершённой без критериев приёмки. Не переносить PASS со старого SHA на новый и не заявлять CI PASS без workflow run и точного SHA.

## 5. Приоритет документов

При конфликте следовать этому порядку:
1. явное актуальное решение владельца и требования безопасности;
2. актуальная `Coordination` (decisions, blockers, contracts, handoff);
3. фактический код и тесты на live `main`/целевом SHA;
4. task-specific prompt и исторические документы.

Конфликт зафиксировать и остановиться для уточнения. Не выбирать молча.
