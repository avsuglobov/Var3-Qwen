# CORE-P0-TI-00 — AST-STORE-01 Store consumer inventory

**Task:** AST-STORE-01  
**Date:** 2026-12-27  
**Role:** CORE — Architecture, Security, Database, Storage, API and System Changes  
**Status:** **PARTIAL / BLOCKED — AST execution not performed**  
**Source baseline:** `main@a31262264c97db5b0fa04ea3b80563a5a239b660`  
**Coordination baseline at start:** `156024d19faf68b3252f9f1d446f4f22ce5d465c`  
**Machine-readable register:** [CORE-P0-TI-00-AST-STORE-01-PARTIAL-REGISTER-20261227.json](CORE-P0-TI-00-AST-STORE-01-PARTIAL-REGISTER-20261227.json)

---

## 1. Итог для координатора

Запрошенная полная TypeScript AST-инвентаризация **не может быть честно объявлена выполненной** в доступной среде. Получен точный Git tree исследуемого main, выполнен поиск по Store/context/worker identifiers и вручную изучены ключевые источники и несколько репрезентативных путей. Однако выполнить TypeScript `Program` + `TypeChecker`, разрешить все symbols/import aliases/re-exports и построить доказанный полный call graph не удалось.

Причина ограничения среды:
- GitHub connector предоставляет read-only получение файлов, Git tree и code-search excerpts, но не исполняет scanner в checkout.
- Попытка получить detached checkout exact SHA через `git clone` завершилась ошибкой DNS: `Could not resolve host: github.com`.
- Не было доступного локального checkout с pinned TypeScript dependency, на котором можно выполнить scanner. Никаких обходных способов с изменением репозитория не применялось.

Поэтому результат — **source-discovery inventory и ручная проверка ключевых цепочек**, а не полноценный AST inventory. Это принципиальное отличие отражено в JSON register. Не следует использовать его как подтверждение полноты всех Store consumers.

## 2. Baseline и Coordination gate

Live refs проверены непосредственно перед анализом:

| Ref | SHA | Статус |
|---|---|---|
| `main` | `a31262264c97db5b0fa04ea3b80563a5a239b660` | Исследуемый product baseline |
| `Coordination` | `156024d19faf68b3252f9f1d446f4f22ce5d465c` | Handoff/план AST-STORE-01 |
| `core/P0-tenant-isolation-preparation` | `a31262264c97db5b0fa04ea3b80563a5a239b660` | Preparation only |
| `design/UI-002-003-preparation` | `a31262264c97db5b0fa04ea3b80563a5a239b660` | Preparation only |

PR #136 по ранее проверенному live registry — OPEN / NOT MERGED; не является target для анализа кода. Работа велась только по `main`, без создания ветки.

Обязательные Coordination документы перечитаны на live ref: `AGENT_MANDATORY_GATE.md`, `LIVE_BRANCH_REGISTRY.md`, `MASTER_DEVELOPMENT_ROADMAP.md`, `PROJECT_NEXT_STEPS.md`, `BRANCH_SYNC_MATRIX.md`, `README.md`, `WORKSTREAMS.md`, `HANDOFF_REGISTER.md`, `DECISIONS.md`, `BLOCKERS.md`, `INTEGRATION_STATUS.md`, `INTEGRATION_CONTRACTS.md`, `BASELINE.md`, `MIGRATION_REGISTER.md`, owner decision и два назначенных P0-TI-00 handoff. Актуальная очередь требует CORE read-only P0-TI-00; AUDIT-008/009 остаются Critical / NO-GO.

## 3. Охват и метод

### 3.1 Фактически полученный охват

| Метрика | Значение | Как интерпретировать |
|---|---:|---|
| Git tree entries | 2,096 | Полный recursive tree exact main SHA |
| Все entries под `web/` | 1,004 | Includes non-source assets/config/tests |
| JS/TS source files под `web/` | 660 | Расширения .ts/.tsx/.js/.mjs/.cjs, исключение не применялось по содержимому |
| API route source files | 127 | Все `web/app/api/**/route.ts(x)` перечислены из Git tree |
| `web/lib/server/` source files | 113 | Все файлы с перечисленными расширениями в каталоге |
| Search-candidate files (union) | 153 | Хиты семи code-search queries; не AST-verified |
| Search-candidate API routes | 55 | Не означает, что все 55 — доказанные Store sinks |
| Search-candidate server modules | 47 | Не означает полноту Store consumer set |
| `setInterval` server-module candidates | 11 | Кандидаты по текстовому поиску, не полный worker graph |

Запросы поиска: `getServerStore`, `currentWorkspaceId`, `runWithWorkspace`, `runWithoutWorkspace`, `enterWorkspaceContext`, `withV1`, `setInterval`. GitHub code search имеет ограничение количества выдаваемых результатов; отсутствие файла в результатах не является доказательством отсутствия вызова.

Полный список 127 API route files и все search candidate paths находятся в JSON register. Для каждого route там указан только статус обнаружения по search; непрочитанные маршруты не объявлены безопасными или не использующими Store.

### 3.2 Что сделано вручную

Полностью прочитаны или проверены ключевые участки:
- `web/lib/server/store.ts` — Store facade, выбор Workspace, driverSearch, search timer.
- `web/lib/server/workspaces/context.ts` — единственный source-level ALS declaration и scope helpers.
- `web/lib/server/auth.ts` — cookie guard context establishment/update.
- `web/lib/server/api-keys.ts` — API key guard and `withV1`.
- `web/lib/server/tenant-context.ts` — durable Tenant resolver contract.
- `web/lib/server/tenant-context-store.ts` — privileged PostgreSQL control-plane access.
- `web/lib/server/workspaces/index.ts` — global registry, public route mappings, scheduler scope.
- `web/lib/server/workflows/scheduler.ts` — timer and scoped tick.
- `web/app/api/book/[slug]/route.ts` — public booking path with approved mapping and `runWithWorkspace`.

Также обнаружены worker/timer candidates: `calendar/poller.ts`, `mail/poller.ts`, `telegram/poller.ts`, `outbound.ts`, `auto-sync.ts`, `workflows/scheduler.ts`, `calendar/reminders.ts`, `reports/report.ts`, `backups.ts`, `events/due-checker.ts`, `notify/digest.ts`. Не все их полные пути и callbacks прослежены в этом этапе.

## 4. Реестр ключевых Store и Tenant/Workspace границ

### 4.1 Store fallback — критическая граница

В `web/lib/server/store.ts` API getter выбирает:

```ts
apiOf(currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID)
```

А `driverSearch()` аналогично использует `currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID`.

Следствие: Store сам по себе не требует контекста и не отличает:
- разрешённый legacy/default/system operation;
- tenant-owned operation, где ALS context потерян;
- route/service, который вообще не установил Tenant/Workspace.

Для второго и третьего сценария это silent fallback в общий default namespace. Следовательно, до появления доказанного fail-closed boundary каждый Tenant-owned path, доходящий до Store без валидированного scope, является критическим риском. Но каждое использование default автоматически дефектом не является.

### 4.2 Контекст

В `web/lib/server/workspaces/context.ts` найден один source-level экземпляр:

```ts
const als = new AsyncLocalStorage<WorkspaceRequestContext>();
```

Экспортируются:
- `workspaceContext()`;
- `currentWorkspaceId()`;
- `runWithWorkspace()`;
- `enterWorkspaceContext()`;
- `updateWorkspaceContext()`;
- `runWithoutWorkspace()`.

Наличие одной декларации в source не доказывает runtime module identity во всех production chunks/processes. Это отдельная задача RT-ALS-01.

### 4.3 Контрольная плоскость

`web/lib/server/tenant-context-store.ts` получает `getServerStore().driver` и через PostgreSQL выполняет durable Tenant lookup. Этот вызов происходит **до** установки request Tenant/Workspace ALS context — именно для того, чтобы resolver мог проверить mapping/membership.

Его нельзя автоматически классифицировать как context-free tenant business access. Это системный control-plane путь, который будущий fail-closed Store должен обслуживать отдельным явно привилегированным контрактом. Запретить все вызовы Store без ALS — значит потенциально сломать сам Tenant resolver.

### 4.4 Глобальный реестр Workspace

В `web/lib/server/workspaces/index.ts` низкоуровневые операции реестра `driverItem`, `driverSetItem`, `driverKeys` явно обёрнуты в `runWithoutWorkspace()`. Комментарий и назначение подтверждают, что registry — глобальные system metadata, а не содержимое клиентского Workspace.

Это осознанное исключение, но требуется полный call graph, чтобы подтвердить, что бизнес-данные не проходят через те же privileged helpers.

## 5. Карта проверенных цепочек

### C1. Cookie-session protected route

```text
HTTP route
  -> guardTenantApi / guardApi
      -> enterWorkspaceContext(...)
      -> await durable Tenant resolver
      -> updateWorkspaceContext(...)
  -> route handler continues
      -> nested service/helper
          -> getServerStore().api / driver
              -> currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID
```

**Оценка:** критическая граница. Source chain показывает использование `enterWith` + awaited resolver и последующее обновление ALS store. Однако предыдущий run-003 evidence зафиксировал cross-tenant read/write/delete и default namespace fallback. Поэтому корректность propagation нельзя считать доказанной; это один из главных targets RT-ALS-01. До fail-closed Store boundary потеря контекста может незаметно привести к default.

### C2. API-key v1 routes

Подтверждённые endpoints:
- `GET /api/v1/leads`;
- `GET /api/v1/tasks`;
- `GET /api/v1/notifications`.

```text
GET /api/v1/*
  -> withV1(...)
      -> await guardV1(...)
          -> validate API key and owner
          -> reject missing/default workspaceId
          -> await resolveRuntimeTenantRequestContext(userId, wsId)
          -> enterWorkspaceContext(wsId, user + Tenant)
      -> await handler(ctx, req)
          -> getServerStore().api.*
```

**Положительное:** API key явно привязан к non-default Workspace; Tenant membership и approved mapping разрешаются до Store handler. Ошибка resolver закрывается fail-closed ответом 503/403.

**Не доказано:** wrapper не показывает явного `runWithWorkspace(wsId, handler)`; handler вызывается после возврата из async guard. Правильность распространения `enterWorkspaceContext` через этот boundary — runtime-вопрос. Классификация: **service/request context dependent; RT-ALS-01 required**.

### C3. Public booking by slug

```text
GET/POST /api/book/[slug]
  -> workspaceBySlug(slug)
  -> reject missing/default
  -> resolveMappedTenantWorkspace(workspace.id)
      -> approved mapping + active Tenant
  -> runWithWorkspace(mappedWorkspaceId, run)
      -> getServerStore().api.calendarEvents.list()
      -> executeBooking(...)
```

**Оценка:** положительный source-level пример. Публичный slug используется как locator, а не как credential; до business Store требуется approved active Tenant mapping; default slug отвергается; вся работа обёрнута в `runWithWorkspace`. Остаётся проверить runtime и все вызываемые `executeBooking`/event/CRM side effects.

### C4. Workflow scheduler

```text
instrumentation.ts
  -> startWorkflowScheduler()
      -> setInterval(...)
          -> runTickAcrossWorkspaces(...)
              -> activeWorkspaceIds()
              -> for each named Workspace:
                   runWithWorkspace(wsId, tick)
              -> if registry empty:
                   tick() without ALS (default compatibility)
          -> workflowTickSafe()
              -> getServerStore().api.workflows.list/update()
              -> executeRule(...)
```

**Оценка:** именованные Workspace получают явный scope на каждый tick. Пустой реестр приводит к одному legacy/default tick вне контекста. Это не автоматически ошибка, но только если такой режим действительно разрешён как single-tenant compatibility mode и не используется для SaaS customer data. Нужен отдельный fail-closed policy для production SaaS: пустой registry не должен незаметно превращать tenant worker в default consumer.

### C5. Search index debounce timer

```text
Store snapshot write
  -> createSearchSync(snapshot, ws)
      -> setTimeout(...)
          -> driver.search()/replaceAll(...)
          -> if ws === default: restore() without ALS
          -> else runWithWorkspace(ws, restore)
```

**Оценка:** named Workspace explicitly restored in timer callback. Default branch deliberately runs without ALS because it addresses compatibility namespace. Необходимо проверить, что snapshot and blob reads remain bound to the same captured Workspace and that no shared/global index is exposed to named tenants. Source-level code comments describe this behavior; runtime evidence отсутствует.

### C6. Tenant control-plane lookup

```text
guardApi / guardV1
  -> resolveRuntimeTenantRequestContext(...)
      -> tenant-context-store.postgresControlPlane()
          -> getServerStore().driver
          -> PostgreSQL control-plane query
      -> resolveTenantRequestContext(...)
  -> only after resolution: enter/update request Workspace context
```

**Оценка:** intentional `system-control-plane` access. Требуется отдельный privileged adapter/repository boundary при будущем fail-closed Store design. Не следует смешивать control-plane queries с обычными tenant business API.

## 6. Проблемные сценарии и приоритеты

| ID | Сценарий | Файлы / цепочка | Приоритет | Вывод |
|---|---|---|---|---|
| R-01 | Tenant request без ALS попадает в default | `store.ts` → `currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID` | CRITICAL | Fail-open fallback для tenant-owned path; требует системного решения и runtime доказательства |
| R-02 | Cookie guard ALS boundary после await | `auth.ts` → resolver → handler → Store | CRITICAL | Предыдущий run-003 evidence подтверждает cross-tenant CRUD/list; повторная runtime trace необходима |
| R-03 | API-key handler зависит от enterWith через async wrapper | `api-keys.ts` → `withV1` → v1 routes | HIGH | Workspace/Tenant проверяется, но handler не обёрнут явным runWithWorkspace; проверить RT-ALS-01 |
| R-04 | Background default tick без scope | `workspaces/index.ts` → `runTickAcrossWorkspaces` → workers | HIGH / policy-dependent | Named workspace scoped; пустой registry запускает default compatibility tick |
| R-05 | Worker/timer неполный per-job scope | pollers, outbound, auto-sync, reports, reminders, digest, due-checker | HIGH / UNRESOLVED | Search candidates найдены, полный callback graph не построен |
| R-06 | Публичные token/webhook routes | `hook/*`, `pay/*`, `widget/*`, `rate/*`, booking | HIGH / UNRESOLVED | Часть путей имеет `publicRouteWorkspace`/mapping; каждый handler и resource-to-workspace binding требует отдельной трассировки |
| R-07 | Dynamic Store import | `billing.ts`, `billing/claim/route.ts` | HIGH / UNRESOLVED | `await import("@/lib/server/store")` должен учитываться AST graph; проследить token → invoice → Workspace до mutation |
| R-08 | Direct driver access | `tenant-context-store.ts`, `workspaces/index.ts`, другие modules | HIGH / UNRESOLVED | Отделить privileged registry/control plane от tenant-owned driver access |
| R-09 | Search and blob ownership | `store.ts`, `search.ts`, `storage/*`, AI knowledge | HIGH / UNRESOLVED | Нужен отдельный graph по driverSearch, blob read/write, index rebuild, retrieval |
| R-10 | Tenant generation epoch fencing | `tenant-context.ts` и resolver callers | HIGH / adjacent P0-TI-06 | Текущая инвентаризация не доказывает epoch invariant на каждом protected mutation path |

### Публичные маршруты

Для публичных endpoint недостаточно того, что URL содержит slug, token или workspaceId. До бизнес Store должно быть доказано:
1. проверка credential/token/signature;
2. серверное разрешение token/resource → один конкретный Workspace;
3. approved active Tenant mapping;
4. установка Workspace context на всю операцию;
5. отказ при default, отсутствующем/ambiguous mapping, suspended Tenant и невалидном ресурсе.

Положительный пример `/api/book/[slug]` найден. Нельзя распространять этот вывод на все hook, widget, pay, rate, messenger, Telegram, VK и Avito endpoints без индивидуального call graph.

## 7. Что выглядит безопасным по исходникам

Это только source-level observations, не runtime acceptance:

- `runWithWorkspace()` создаёт scope через `AsyncLocalStorage.run` и поддерживает async callback.
- `runWithoutWorkspace()` используется для глобального Workspace registry, что является намеренным control-plane exception.
- `guardV1` отвергает API key без explicit non-default Workspace и проверяет durable Tenant membership до handler.
- `/api/book/[slug]` требует approved active mapping и выполняет Store work внутри `runWithWorkspace`.
- `createSearchSync` восстанавливает named Workspace context в setTimeout callback.
- `runTickAcrossWorkspaces` создаёт scope для каждого named Workspace tick.

Каждый пункт требует runtime confirmation там, где он зависит от ALS, callbacks, multiple processes или downstream service calls.

## 8. Что невозможно доказать этим статическим/source-discovery проходом

- Runtime propagation и identity ALS module instance в production Next.js chunks.
- Фактическое отсутствие cross-request context bleed.
- Реальное выполнение каждого найденного call edge (импорт не доказывает execution).
- Полнота computed/dynamic property calls, reflection, string dispatch, plugins, require/dynamic import с runtime-resolved path.
- Callback invocation через registries, timers, queues, event emitters и provider SDK, если связь строится runtime.
- Tenant/resource mapping корректность в реальной PostgreSQL схеме и данных.
- Актуальность membership/revocation/epoch на момент mutation.
- Фактический драйвер/режим окружения и то, какие маршруты доступны в production.
- Физическое разделение данных и отсутствие утечек между Workspace.

## 9. Непокрытые участки и причины

1. **TypeScript AST/TypeChecker:** не запускался; отсутствуют symbol-resolved edges, alias/re-export resolution, function-level call graph.
2. **All routes:** все 127 route files перечислены, но 72 route files не попали в search union; это не доказывает отсутствие Store consumers. 55 candidate routes тоже не имеют полного caller/callee graph.
3. **All server modules:** в `web/lib/server/` 113 source files; search выявил 47 candidate modules, но оставшиеся 66 не могут считаться free of Store calls.
4. **Workers:** 11 server timer candidates по `setInterval`; это не полный список. Нужно проверить `instrumentation.ts`, process bootstrap, event registrations, queues, async callbacks, cron-like wrappers и workers без `setInterval`.
5. **Dynamic imports:** как минимум `billing.ts` и `billing/claim/route.ts` используют dynamic Store import; остальные dynamic edges не инвентаризированы.
6. **Direct driver sinks:** code search по Store facade не покрывает все driver methods/repository abstractions.
7. **Search/blob/AI paths:** нужен отдельный complete sink catalogue и обратная достижимость от всех query/blob APIs.
8. **External adapters:** callbacks и background events в mail/telegram/vk/avito/messenger/CRM не прослежены до всех Store sinks.

## 10. Что необходимо для закрытия AST-STORE-01

Повторить анализ в среде, где доступен exact detached checkout и pinned TypeScript compiler API:
1. Checkout `main@a31262264c97db5b0fa04ea3b80563a5a239b660` без branch.
2. Выполнить scanner из подготовительного плана с TypeScript Program/TypeChecker.
3. Разрешить named/default/namespace aliases, export-star/barrel re-exports, tsconfig paths, dynamic import/require и callback registries.
4. Сформировать полные `store-call-sites.csv`, `route-entrypoints.csv`, `worker-entrypoints.csv`, `call-graph.json`, `context-boundaries.csv`, `unresolved-edges.csv`.
5. Проверить все 127 route files, 113 server source files и все bootstrap/worker registration paths.
6. Spot-check каждую категорию: protected API, API v1, public token, webhook, control-plane, system registry, timer, queue/event callback, direct driver, search/blob.
7. Все unresolved edges оставить в отчёте; PASS запрещён, пока они не объяснены/ограничены.

## 11. Safety / действия

Выполнено:
- GitHub read-only tree/file/code-search retrieval.
- Read-only source review exact main SHA.
- Попытка detached clone только для локального read-only анализа; завершилась DNS failure до получения checkout.

Не выполнялось:
- исходный код/тесты/config/package/CI/infra не менялись;
- не запускались TypeScript scanner, typecheck, lint, tests, build, E2E или CI;
- не создавались/не подключались БД;
- PostgreSQL connection, SQL, DDL, migrations, fixtures не выполнялись;
- implementation branch/PR не создавались;
- merge/deployment не выполнялись;
- P0-TI-01..07 не начинались.

## 12. Итоговый статус

**AST-STORE-01: PARTIAL / BLOCKED.** Source discovery и ключевые source chains собраны; полнота AST import/call graph не доказана и AST scanner не запускался. Нельзя заявлять, что все Store consumers, косвенные вызовы и workers перечислены.

**P0-TI-00 остаётся PARTIAL / BLOCKED.** AST-STORE-01 не закрыт; RT-ALS-01 также остаётся NOT RUN. AUDIT-008/009 остаются Critical / NO-GO, SaaS customer-data admission запрещён до системного исправления и независимой HTTP + PostgreSQL acceptance.

**Рекомендация координатору:** организовать выполнение AST scanner в доступном локальном read-only checkout exact SHA. Не начинать P0-TI-01..07 и не считать этот частичный реестр основанием для implementation design sign-off.
