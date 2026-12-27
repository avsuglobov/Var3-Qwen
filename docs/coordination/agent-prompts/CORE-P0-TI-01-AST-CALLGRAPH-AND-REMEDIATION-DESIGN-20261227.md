# CORE — P0 Tenant Isolation: выполнить AST-аудит на контролируемом checkout и подготовить доказательный план исправления

**Роль:** CORE — Architecture, Security, Database, Storage, API and System Changes  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Целевая ветка анализа:** `main`  
**Обязательный baseline:** сначала получить live SHA `main` через GitHub; если он отличается от `bf9391cc7f2c772fd0f2587098a0793fb3f18394`, отдельно зафиксировать оба SHA и анализировать актуальный HEAD, не подменяя baseline молча.  
**Публикация результата:** ветка `Coordination`  
**Тип задания:** read-only аудит + документация; реализация не разрешена.

## 1. Контекст и исходная точка

Прочитать до начала:
- `docs/coordination/handoffs/inbox/CORE-P0-TI-00-AST-AND-ISOLATION-RESULT-20261227.md`
- предыдущие CORE P0 Tenant Isolation handoffs в `docs/coordination/handoffs/`
- актуальные AUDIT-008 и AUDIT-009 материалы в `docs/audits/`, если доступны на целевом baseline.

Последний handoff CORE зафиксировал **AST BLOCKED**: отсутствовал checkout, не был доступен TypeScript 5.9.3, TypeScript Program/TypeChecker не создавались, AST callsite inventory не получен. Не выдавай эту работу за завершённую. Исторические результаты run-003 сообщали о межтенантном чтении/изменении/удалении данных и попадании данных в default namespace, но текущая runtime-регрессия не воспроизводилась. Tenant Isolation остаётся **NOT VERIFIED / SaaS DATA ADMISSION NO-GO**.

## 2. Главная цель

Получить полноценную воспроизводимую AST-карту всех путей от входных точек приложения до Store/DB, затем на её основе подготовить минимальный безопасный план устранения рисков AUDIT-008 и AUDIT-009 и остальных найденных context-boundary дефектов.

## 3. Обязательное условие выполнения

Работай в настоящем checkout репозитория, а не только через GitHub file API.

1. Получи актуальный SHA `main`.
2. Выполни detached checkout ровно этого SHA; сохрани вывод `git rev-parse HEAD`, `git status --porcelain` и версию Node/npm.
3. Установи зависимости строго по lockfile через `npm ci`; используй TypeScript версии, зафиксированной в lockfile. Не подменяй её глобальным TypeScript другой версии.
4. Если checkout, сеть, npm registry или runner недоступны, найди альтернативный контролируемый runner/Codespace/CI environment, доступный тебе по полномочиям.
5. Если исполнение всё равно невозможно, остановись со статусом **BLOCKED**, приложи точные команды, stderr, недостающие prerequisites и минимальный способ разблокировки. Не имитируй AST, не подменяй его grep и не заявляй нулевые callsites.

Не запускай тесты, build, HTTP runtime, SQL, миграции, браузер, DB fixtures или fault injection: это задание разрешает AST/source analysis и подготовку runtime test plan, но не runtime execution.

## 4. AST-сканирование — обязательный результат

Используй TypeScript Compiler API с lockfile-matched TypeScript. Создай временный scanner вне tracked product files либо в disposable temp directory. Не коммить scanner в продукт.

Сканер должен:
- создать TypeScript `Program` по реальному tsconfig/project graph;
- использовать TypeChecker для symbol resolution;
- охватить TS/TSX и JS/JSX, если они входят в runtime;
- обнаружить импорты Store facade, raw DB/driver, search facade, workspace context, Tenant resolver, guards/wrappers;
- разрешить aliases, re-exports, namespace imports, default imports, dynamic imports где статически возможно;
- перечислить прямые и косвенные вызовы, callback registration, timers, queue/worker handlers, retries и event handlers;
- отметить unresolved/dynamic edges и причины, не выдавая их за разрешённые;
- различить TENANT BUSINESS DATA, SYSTEM/CONTROL PLANE, GLOBAL REGISTRY, PUBLIC RESOURCE и BACKGROUND WORK;
- найти каждый вызов Store API, search API, raw driver/SQL и каждый путь к ним из API routes, server actions, scheduled jobs и workers.

Для каждого callsite зафиксировать:
- file path + line/column;
- caller symbol и resolved callee symbol;
- operation/method;
- import chain / call chain;
- route/worker/timer entrypoint;
- tenant/workspace context establishment point;
- все await boundaries между guard и Store;
- explicit `runWithWorkspace` scope или отсутствие scope;
- fallback/default behavior;
- data classification;
- resolution confidence и unresolved edge reason.

Сгенерируй machine-readable JSON/CSV manifests во временном каталоге и сводные Markdown-таблицы в handoff. Не добавляй временные файлы в продукт.

## 5. Точная трассировка AUDIT-008 и AUDIT-009

### AUDIT-008 — cookie-session routes
Исследуй полный реальный control flow:
`guardApi → authentication → awaited durable Tenant/Workspace resolution → context setup → guard return → route continuation → nested services → Store getter → namespace selection`.

Нужно установить:
- где именно создаётся/меняется AsyncLocalStorage context;
- исполняется ли вся Promise-цепочка handler внутри одного `runWithWorkspace(validatedWorkspaceId, ...)`;
- все await/callback/parallel Promise boundaries;
- нет ли двух экземпляров ALS модуля в Next server output/import graph;
- все routes, использующие этот guard;
- возможен ли доступ к `DEFAULT_WORKSPACE_ID` для tenant business data.

### AUDIT-009 — API v1
Проследи:
`withV1 → guardV1 → API-key validation → durable Tenant authorization → context setup → awaited handler → nested services → Store`.

Установи:
- все регистрации `withV1`;
- все key-bound Workspace источники;
- выполняется ли handler Promise внутри explicit Workspace scope;
- все пути CRUD/list/search/notifications;
- поведение missing/disabled/revoked/expired keys и invalid mappings на уровне source logic (без запуска тестов);
- есть ли любой путь к default namespace.

### Остальные контекстные пути
Покрой public booking, webhooks, payment callbacks, schedulers, queues, search sync, event handlers, retries, cron/pollers, server actions и другие обнаруженные входы. Отдельно оцени raw driver bypass и empty-registry/default scheduler compatibility path.

## 6. Результаты и метрики

Обязательно опубликуй:
- общее число файлов, включённых в Program;
- число Store callsites, unique caller/callee symbols;
- число routes, workers, timers и callbacks, достигающих Store;
- число полностью resolved и unresolved edges;
- разбиение по data classification и operation;
- полный callsite register или его компактный индекс с точными file:line;
- список blind spots и ограничений scanner.

Если метрика не измерена — пиши UNKNOWN / NOT MEASURED, не ноль.

## 7. Remediation design — только проектирование

Подготовь минимальный план с конкретными файлами/символами и порядком:
- единый canonical awaited boundary, где весь handler Promise выполняется в explicit Workspace scope;
- устранение опасного silent fallback для Tenant business Store операций, сохраняя легитимный SYSTEM/CONTROL PLANE доступ отдельным явным API;
- безопасная стратегия для raw driver, global registry и provisioning;
- перенос/обёртывание API v1 handler;
- фоновые задачи и callback propagation;
- migration/compatibility стратегия для уже существующих записей в `default`;
- логирование/observability без утечки secrets и PII;
- concurrency и failure-mode анализ;
- rollback plan.

Не предлагай просто удалить fallback без анализа legitimate system callers и существующих default данных. Не смешивай control-plane storage с Tenant business Store.

## 8. Runtime validation plan — не запускать

Составь воспроизводимую матрицу для отдельного disposable PostgreSQL окружения и production-built Next runtime:
- Tenant A/B;
- cookie session A/B;
- API key A/B;
- CRUD, list, search, notifications;
- concurrent barrier tests;
- missing context negative tests;
- revoked/disabled/expired key;
- invalid Tenant–Workspace mapping;
- scheduler/worker/callback context;
- physical namespace assertions;
- proof that no request can read/write/delete another Tenant's records;
- proof that missing tenant context fails closed.

Для каждого сценария укажи fixture, setup, expected HTTP/result, expected physical namespace, cleanup, evidence artifact. Не создавай DB, fixtures, SQL и не запускай сценарии.

## 9. Запреты

Без отдельного письменного approval владельца запрещено:
- менять product source, tests, package scripts, workflows, configs;
- выполнять SQL/миграции/seed/reset;
- создавать или запускать runtime fixtures, HTTP/browser/DB tests;
- создавать ветки, коммиты продукта, PR;
- merge, deploy, менять GitHub settings/protection;
- редактировать `main`.

Разрешено: read-only checkout/source analysis, временный scanner, локальные временные отчёты и публикация handoff/coordination docs в ветке `Coordination`.

## 10. Handoff

Создай или обнови документ:

`docs/coordination/handoffs/inbox/CORE-P0-TI-01-AST-CALLGRAPH-AND-REMEDIATION-DESIGN-20261227.md`

В начале укажи:
- status: COMPLETE или BLOCKED;
- точный baseline SHA;
- checkout/toolchain proof;
- факт создания TypeScript Program/TypeChecker;
- число реально parsed source files;
- ссылки на предыдущий CORE handoff и AUDIT-008/009.

В конце — однозначный verdict: **AST COMPLETE / AST BLOCKED**, **Tenant Isolation VERIFIED / NOT VERIFIED**, **SaaS DATA ADMISSION GO / NO-GO**. Не повышай статус из-за одного только source review.

Сохрани все существенные manifests/таблицы/fixture plan в репозитории в согласованной структуре Coordination, без архивов и лишних dated duplicates. Не меняй product branch.
