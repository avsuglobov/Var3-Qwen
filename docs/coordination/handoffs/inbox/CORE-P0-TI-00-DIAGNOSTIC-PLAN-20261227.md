# CORE-P0-TI-00 — план двух read-only диагностик (owner approval required)

**ID:** CORE-P0-TI-00-DIAGNOSTIC-PLAN-20261227  
**Дата:** 2026-12-27  
**Роль:** CORE — Architecture, Security, Database, Storage, API and System Changes  
**Статус:** PLAN READY FOR COORDINATOR REVIEW / EXECUTION NOT AUTHORIZED  
**Связанный handoff:** [CORE-P0-TI-00-READONLY-ANALYSIS-20261227.md](CORE-P0-TI-00-READONLY-ANALYSIS-20261227.md)

---

## 1. Резюме и решение по scope

Подготовлены два самостоятельных исследования, которые нельзя объединять в один approval:

1. **RT-ALS-01 — production Next.js request lifecycle / AsyncLocalStorage identity.** Диагностировать фактическое распространение ALS в production build/runtime, включая awaited boundaries и module identity.
2. **AST-STORE-01 — полный статический TypeScript AST inventory Store consumers.** Построить граф от HTTP routes и worker entrypoints через services/helpers до всех Store/driver/search/blob sinks, с импортами, re-exports, aliases и unresolved dynamic edges.

**Оба исследования НЕ ЗАПУСКАЛИСЬ.** До отдельного явного подтверждения владельца не запускать ни одно из них. Разрешение на одно исследование не подразумевает разрешение на другое.

Текущий статус P0-TI-00 остаётся **PARTIAL / BLOCKED**. Этот план не является runtime evidence, AST inventory или подтверждением исправности изоляции.

## 2. Live baseline и Coordination gate

Live refs проверены через GitHub API перед подготовкой этого плана:

| Ref | Live HEAD | Фактический статус |
|---|---|---|
| `main` | `a31262264c97db5b0fa04ea3b80563a5a239b660` | Продуктовая база; не изменялась |
| `Coordination` | `eb688edc6a2c5e513d1f9b48bff9f73ad9514202` | Текущая координационная база |
| `core/P0-tenant-isolation-preparation` | `a31262264c97db5b0fa04ea3b80563a5a239b660` | Preparation only; не implementation branch |
| `design/UI-002-003-preparation` | `a31262264c97db5b0fa04ea3b80563a5a239b660` | Preparation only |
| PR #136 | head `8127d799c07514acc0fac86b9ddf433fc116a1ef` | OPEN / NOT MERGED |

Coordination HEAD `eb688edc6a2c5e513d1f9b48bff9f73ad9514202` добавил актуальный блок Next steps в `PROJECT_NEXT_STEPS.md`: CORE должен запросить owner decision на две отдельно ограниченные read-only активности. Сравнение с предыдущим CORE handoff commit `15934e69a302bf83b9930b81956492ea8f8efd67` показывает пять последующих Coordination commits; последний из них обновил только `PROJECT_NEXT_STEPS.md`. Main не изменился.

### Обязательные документы Coordination прочитаны с live ref

| Документ | Blob SHA |
|---|---|
| `AGENT_MANDATORY_GATE.md` | `b872bab3afa06cd98193555fa3cc21599ae778cf` |
| `LIVE_BRANCH_REGISTRY.md` | `5f6398f8d24bda8320dc5a3f4e6b7cb73160845d` |
| `MASTER_DEVELOPMENT_ROADMAP.md` | `07490c7f373b12f9021ab99d5d389ea7eb81a845` |
| `PROJECT_NEXT_STEPS.md` | `6b1fe365028cc6a7bde970f097674dab5529f068` |
| `BLOCKERS.md` | `f1edfdb40780cc4391e7128581f962ccf09cfd9b` |
| `DECISIONS.md` | `0ec2344c34755d4c8fd7952c2bf99245de6f00d1` |
| `INTEGRATION_CONTRACTS.md` | `d18032a601bc5f2fd1def2a5584c1a6041c9842f` |
| `INTEGRATION_STATUS.md` | `81e75496a808d006586e9d6875e143a868517157` |
| `BRANCH_SYNC_MATRIX.md` | `bb64a35041ebb278cea7a687556058e6c580c8ab` |
| `HANDOFF_REGISTER.md` | `f676203957ebd13b2218c54ab9f231892f64787a` |
| `BASELINE.md` | `d022e9409d62d259be23de9c45bb560fc536ad00` |
| `MIGRATION_REGISTER.md` | `e7f91efe1697e9531f0a249035c8a7a0e671e007` |
| `README.md` | `03c586356eb49e936d200404958ab37e653da13d` |
| `WORKSTREAMS.md` | `294f17cb7b775e3d938d1079ecd2a42350ca9e98` |
| `OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md` | `262fd664edf0d0fc346ae27ee79ff131abf50932` |
| Назначенный CORE handoff `CORE-P0-TI-00-READONLY-ANALYSIS-20261227.md` | `21465fd4b9d95042fc97b72672002234f216985a` |

Ключевые ограничения подтверждены:
- CORE разрешена только read-only P0-TI-00; implementation P0-TI-01..07 не разрешена.
- Runtime diagnostic и AST inventory должны быть предметом отдельных owner approvals.
- DB creation/connection, SQL/DDL, fixtures и тесты не разрешены; письменный fixture plan — отдельный deliverable и не разрешение на исполнение.
- Не создавать task branch/PR; не менять main, CI, config, code, tests, infrastructure.
- AUDIT-008/009 остаются CRITICAL / OPEN; customer-data admission — NO-GO.
- PR #136 остаётся OPEN / NOT MERGED.

## 3. Исследование RT-ALS-01 — Next.js production request lifecycle

### 3.1 Цель и гипотезы

Установить, на каком именно участке реального Next.js production request lifecycle меняется или теряется Tenant/Workspace ALS context, и проверить, используют ли guard, route, nested service и Store один и тот же экземпляр ALS-модуля.

Проверяемые гипотезы, не считать заранее доказанными:
- H1: `enterWith()` из guard не удерживает контекст до route handler после awaited resolver/guard boundary.
- H2: guard и Store импортируют разные экземпляры скомпилированного context-модуля / ALS storage.
- H3: один экземпляр модуля используется, но конкретный async boundary/контекстная мутация приводит к отсутствующему или неверному store.
- H4: поведение различается для cookie-session и API-key (`withV1`) request path.

Исследование должно различать:
1. identity самого ALS storage instance (должна быть одна canonical instance на один runtime module);
2. identity ALS store object внутри одного HTTP request (должна сохраняться между наблюдаемыми участками одного async chain);
3. значения Tenant/Workspace/generation внутри store;
4. изоляцию двух параллельных request (store objects должны быть разными и не пересекаться).

### 3.2 Точный диагностический маршрут

Исследовать production build на точном `main@a31262264c97db5b0fa04ea3b80563a5a239b660`, а не dev server и не прямой вызов route-функции.

**Этап A — подготовка среды после approval**
1. Создать локальный detached checkout exact main SHA (без создания Git branch).
2. Зафиксировать `git rev-parse HEAD`, `git status --porcelain`, Node/npm и версии из lockfile.
3. Установить зависимости только если это отдельно включено в approval и package lock можно использовать без изменения tracked files; предпочтительнее заранее подготовленный изолированный checkout с уже установленными зависимостями.
4. Выполнить только production build (`cd web && npm run build`) если готовый build exact SHA отсутствует. Это не тест; артефакт `.next` локальный и не коммитится. Если build требует неизвестных secrets, external services или DB — остановиться.
5. Не импортировать реальные production env/secrets. Все адреса bind только на `127.0.0.1`.

**Этап B — запуск production server под debugger**
После проверки аргументов установленной версии Next:
```bash
cd web
NODE_OPTIONS="--inspect=127.0.0.1:9230" \
  npm run start -- --hostname 127.0.0.1 --port 3100
```
Inspector разрешён только на loopback; не публиковать порт 9230 наружу. Если Next запускает отдельные worker processes, каждый relevant PID/runtime должен быть идентифицирован и подключён отдельно. Не использовать dev server.

**Этап C — breakpoints и наблюдения**
Установить debugger breakpoints по source maps/production bundle в следующих местах (точные скомпилированные файлы и строки определить после получения exact build):
1. `enterWorkspaceContext` — сразу после создания/входа в ALS store.
2. `updateWorkspaceContext` — до и после изменения Tenant/Workspace данных.
3. `guardApi` — вход, до awaited durable Tenant resolver, после resolver, непосредственно перед return.
4. `guardV1` / `withV1` — key-bound Workspace resolution, return из guard, непосредственно перед handler.
5. Вход в реальный exported route handler.
6. Вложенный service/helper, вызванный handler после await.
7. `getServerStore` / Store getter и первый фактический Store API call.
8. Для worker — callback entrypoint и первый Store call, только если он запускается в рамках отдельно согласованного runtime сценария.

В каждой точке записать:
- timestamp и request correlation ID (синтетический, без секретов);
- PID, worker/runtime ID, route + HTTP method;
- `executionAsyncId()` и `triggerAsyncId()` как вспомогательные, не как самостоятельное доказательство;
- наличие ALS store и безопасный snapshot его полей: Tenant ID / Workspace ID / generation epoch только synthetic IDs;
- identity самого store object в пределах текущего request (debugger object identity/reference);
- identity ALS storage/module export и resolved bundle module ID;
- результат `currentWorkspaceId()` и фактический Workspace, который выбирает Store;
- место/async boundary между предыдущей и текущей точкой.

Не выводить cookies, bearer/API keys, session secrets, DSN, connection strings, содержимое пользовательских записей и другие секреты. Сохранять только sanitized trace.

### 3.3 Request сценарии и запрет на обход auth

При наличии заранее разрешённой синтетической локальной идентичности выполнить минимальные запросы к реальному production server:
- cookie-session route: guard → awaited resolver → route handler → nested service → Store getter;
- API v1 route: `withV1` → `guardV1` → awaited handler → nested service → Store getter;
- два параллельных request с разными synthetic Tenant/Workspace markers и контролируемой задержкой, чтобы обнаружить cross-request context bleed.

**Критическое условие:** текущий запрет на PostgreSQL connection действует. Если выбранный auth/tenant resolver требует PostgreSQL или иной неразрешённой внешней зависимости, сценарий остановить на этой границе и запросить отдельное разрешение. Нельзя обходить guard, подменять principal, monkey-patch resolver, писать временный route/test hook или использовать реальную БД ради достижения Store call. Без корректно авторизованного реального request путь помечается BLOCKED/INCONCLUSIVE, а не PASS.

### 3.4 Проверка идентичности ALS-модуля в production bundle

Проверка должна включать и статическую карту bundle, и runtime identity:

1. Рекурсивно исследовать только production server artifacts `.next/server/**` exact build.
2. Найти все bundle/chunk occurrences canonical source module и маркеров `AsyncLocalStorage`, `runWithWorkspace`, `enterWorkspaceContext`, `currentWorkspaceId`.
3. Разобрать webpack/Next module tables/runtime registries: сопоставить source path → module ID → chunk/runtime → importers/consumers.
4. Проверить source maps, если они присутствуют, чтобы не спутать повторное упоминание symbol с отдельной копией модуля.
5. В debugger на runtime проверить фактический module instance и storage object identity на guard/route/service/Store call sites. Сравнить exports/functions и, где возможно через lexical scope, сам объект ALS storage.
6. Проверить все доступные import spellings/re-exports из исходников и фактический resolved bundle module. Одного grep по имени файла или совпадения module ID недостаточно.

**Важно:** одинаковый module ID внутри одного webpack runtime обычно означает общий module cache entry, но одинаковые source snippets в разных runtime/chunks сами по себе не доказывают общую identity. И наоборот, разные module IDs — сигнал для анализа, но окончательный FAIL устанавливается по реально разным storage instances либо по доказанному раздельному экземпляру модуля, используемому разными участками цепочки.

### 3.5 Ожидаемые результаты и критерии

| Проверка | PASS | FAIL | INCONCLUSIVE / BLOCKED |
|---|---|---|---|
| Cookie request context | Synthetic Tenant/Workspace context присутствует на guard → post-await → handler → nested service → Store; store object identity не меняется внутри request | Контекст отсутствует/сброшен/изменён на любом обязательном участке или Store выбирает default | Не удалось пройти реальный guard из-за запрещённой DB/dependency или debugger не видит точку |
| API-key request context | Key-bound Workspace присутствует на всех тех же участках; handler не получает context-free execution | Handler/Store видит default, чужой Workspace или пустой context | Нельзя пройти key resolver без запрещённой DB/dependency |
| Parallel requests | A и B имеют разные ALS store objects; каждый видит только собственный synthetic scope; нет взаимного загрязнения | A видит B, B видит A, один request наследует store другого либо оба попадают в default | Невозможно получить два валидных synthetic principal без DB |
| ALS module identity | Все релевантные callsites сходятся к одной canonical ALS storage instance в соответствующем runtime | Доказано, что guard и Store используют разные ALS storage/module instances и это объясняет потерю scope | Bundle/runtime map неполон; minification/worker split не позволяет доказать identity |
| Store fallback | Для tenant request Store получает только валидный Workspace; default не выбирается молча | Tenant request с отсутствующим context попадает в `DEFAULT_WORKSPACE_ID` | Store call не достигнут без запрещённой зависимости |

PASS по этой диагностике означает только, что ALS propagation и module identity наблюдались корректно в проверенных runtime paths на exact SHA. Это не означает, что весь Tenant isolation исправен или что customer data admission разрешён.

### 3.6 Риски и условия остановки

- Build/start могут потребовать env, внешние сервисы или DB; без отдельного разрешения не подключать их.
- Debugger может раскрыть секреты в lexical scope; использовать только sanitized snapshots, не сохранять raw locals.
- Production bundle может иметь несколько worker processes/runtime registries; неполный охват нельзя объявлять PASS.
- Source maps могут отсутствовать; нельзя менять source/build config для удобства диагностики.
- Любая необходимость instrumentation patch, temporary route, test hook или кодового изменения — STOP; запросить отдельное diagnostic-only code approval.
- Никаких запросов к production/shared/staging URL. Под «production runtime» здесь понимается локальный `next start` на production build exact SHA, bind localhost.

## 4. Исследование AST-STORE-01 — полный TypeScript AST inventory

### 4.1 Цель и границы

Построить воспроизводимый статический граф всех Store consumers в `web/` на exact `main@a31262264c97db5b0fa04ea3b80563a5a239b660`:
- HTTP route entrypoints и их exported methods;
- services, repositories, helpers и indirect callers;
- background workers, pollers, timers, schedulers, event handlers и retry callbacks;
- direct driver/control-plane consumers;
- test-only consumers — отдельная категория, не смешивать с runtime.

Это source inventory, не runtime proof. Не запускать приложение, тесты, build, DB, SQL, fixtures или migrations.

### 4.2 Подготовка exact source и команда запуска

Использовать отдельный read-only checkout exact SHA без ветки. Пример команд после owner approval:

```bash
git clone --no-checkout https://github.com/avsuglobov/Var3-Qwen.git /tmp/var3qwen-ti00-ast
git -C /tmp/var3qwen-ti00-ast checkout --detach a31262264c97db5b0fa04ea3b80563a5a239b660
git -C /tmp/var3qwen-ti00-ast rev-parse HEAD
git -C /tmp/var3qwen-ti00-ast status --porcelain
```

AST scanner разместить вне checkout, например `/tmp/ti00-ast/scan.cjs`; никаких новых файлов в репозитории. Использовать TypeScript compiler API версии из `web/package-lock.json` (`web/package.json` задаёт TypeScript `^5.6.0`), `web/tsconfig.json` и Program/TypeChecker. Если зависимости отсутствуют, не выполнять npm install без включения этого действия в owner approval; scanner должен использовать уже доступный pinned TypeScript package.

Команда запуска после подготовки scanner:
```bash
node /tmp/ti00-ast/scan.cjs \
  --repo /tmp/var3qwen-ti00-ast \
  --tsconfig /tmp/var3qwen-ti00-ast/web/tsconfig.json \
  --out /tmp/ti00-ast/output
```

Ожидаемые артефакты только в `/tmp/ti00-ast/output`:
- `store-call-sites.csv` — каждый sink с file:line, symbol, API, import binding;
- `route-entrypoints.csv` — каждый route/method и его путь до Store или отсутствие пути;
- `worker-entrypoints.csv` — каждый worker/timer/event/scheduler entrypoint и путь до Store;
- `call-graph.json` — узлы/рёбра call/import/re-export/callback;
- `context-boundaries.csv` — найденные scope establishment/clearing points;
- `unresolved-edges.csv` — динамические/неразрешённые связи и причина;
- `summary.md` — counts, classification, limitations, SHA256 checksums.

### 4.3 AST scope и метод

1. Создать TypeScript `Program` с config из `web/tsconfig.json`; проверить compiler diagnostics только как диагностику scanner, не запускать typecheck script.
2. Обойти все runtime TS/TSX source files в `web/`; явно исключить `node_modules`, `.next`, `dist`, `coverage`, generated bundles и generated artifacts. Тестовые файлы просканировать отдельно и пометить `test-only`.
3. Построить import graph через TypeChecker:
   - named/default/namespace imports;
   - aliased symbols и `checker.getAliasedSymbol()`;
   - re-exports, barrel files, export-star;
   - path aliases из tsconfig;
   - relative imports и index resolution;
   - CommonJS `require`, dynamic `import()`, lazy loaders;
   - package boundary / external module edges.
4. Определить Store sinks по фактическим declarations/symbols, а не только по текстовому grep:
   - `getServerStore`, `getStore`, `store` facade и методы;
   - прямые `.driver` / repository calls;
   - transaction, query, search, blob/file, notification/event persistence и иные Store-backed adapters;
   - все callsites уже найденных Store APIs.
5. Построить call graph по функциям/методам:
   - прямые вызовы по resolved symbol;
   - callbacks, передаваемые в `setInterval`, scheduler/cron registration, event bus, queue/retry, poller и worker registries;
   - функции, возвращаемые из factories/higher-order wrappers;
   - async/await edges и callbacks после await;
   - экспортированные route methods и background entrypoints как корневые узлы.
6. Выполнить backward reachability от каждого Store sink к entrypoints и forward reachability от каждого entrypoint к sinks. Сохранять все промежуточные файлы/символы и точные source locations.
7. Отдельно просканировать package scripts и runtime bootstrap/registration files, чтобы найти процессы, которые импортируют worker modules без HTTP route.
8. Для каждого пути отметить контекстные вызовы:
   - `runWithWorkspace`;
   - `runWithoutWorkspace`;
   - `enterWorkspaceContext` / `updateWorkspaceContext`;
   - `guardApi`, `withV1` и другие request wrappers;
   - context resolver / control-plane direct access;
   - отсутствие явной scope boundary до Store sink.
9. Не считать простой импорт доказательством выполнения функции. Не считать AST call graph полным для computed property calls, reflection, arbitrary runtime plugin loading, string-based dispatch и native callbacks без разрешённой связи — такие места обязаны попасть в unresolved list.

### 4.4 Обязательная классификация каждого sink/path

| Класс | Значение |
|---|---|
| `tenant-request` | HTTP path с валидированным Tenant/Workspace context |
| `public-resolved` | Public/token/webhook path, который обязан разрешить конкретный Tenant/Workspace до business Store |
| `system-control-plane` | Явный privileged control-plane/registry path; не tenant business Store |
| `worker-scoped` | Background job с явной повторной валидацией Tenant/Workspace и scope на время job |
| `worker-unscoped-risk` | Worker/timer/event/retry path до Store без доказанного per-job scope |
| `service-context-dependent` | Service безопасен только при корректном контексте вызывающего; один или несколько callers не доказаны |
| `context-free-risk` | Store sink достижим из entrypoint без доказанного Tenant/Workspace context |
| `test-only` | Только тестовые/fixture consumers; не смешивать с production runtime |
| `unresolved-dynamic` | Динамическая связь не разрешена TypeChecker/static rules |

Для каждого файла и связи фиксировать:
- путь, строка, функция/метод;
- HTTP method/path или worker name;
- import source → resolved declaration;
- caller → callee chain;
- Store sink/API;
- scope establishment/clearing point и находится ли он выше sink в том же async call path;
- наличие await/callback/queue/timer boundary;
- потенциальный fallback в `DEFAULT_WORKSPACE_ID`;
- classification, confidence, unresolved reason.

Особое внимание:
- `tenant-context-store.ts` и direct driver/control-plane calls: не объявлять их tenant business access без проверки назначения; resolver должен иметь безопасный способ прочитать control plane до tenant context.
- `workspaces/index.ts` и registry/operator flows: `runWithoutWorkspace` может быть намеренным privileged scope; не делать blanket ban default/system.
- Background tasks не наследуют HTTP request context автоматически; каждый job обязан устанавливать собственный проверенный scope.
- `store.ts` использует `currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID`; любой tenant-owned path без доказанного scope — отдельный высокий риск.
- generation epoch / stale membership fencing — adjacent P0-TI-06 issue; записать callsites, не расширять задачу на реализацию.

### 4.5 Acceptance criteria

AST inventory считается PASS только если:
1. Все HTTP route files и exported HTTP methods на exact source SHA перечислены и классифицированы.
2. Все Store sink callsites в runtime source найдены и представлены с точными file:line и resolved symbol.
3. Каждый sink связан с одним или несколькими route/worker/service roots либо явно помечен как orphan/unresolved с объяснением.
4. Import aliases, barrel re-exports, tsconfig paths, dynamic imports/require и callbacks учтены; unresolved edges перечислены, а не скрыты.
5. Все worker/timer/poller/scheduler/event/queue/retry entrypoints из bootstrap/registries/package scripts перечислены.
6. Каждый Store path имеет trust-boundary classification и ответ на вопрос: где Tenant/Workspace context устанавливается/проверяется до Store sink?
7. Все direct driver/control-plane paths отдельно перечислены.
8. Inventory counts воспроизводимы; manifest включает exact source SHA, scanner SHA256, TS version, команду, exclusions, counts и checksums.
9. Независимая spot-check выборка подтверждает найденные edges; любой неразрешённый runtime dispatch явно остаётся BLOCKED.

**FAIL:** обнаружен tenant-owned Store path без доказанного scope, пропущенный sink/worker/route, ложная связь или несоответствие source SHA.  
**INCONCLUSIVE:** динамические edges настолько велики, что нельзя подтвердить полноту; scanner не разрешает важные symbols; не удалось получить полный tree/dependencies.  
**PASS статического inventory не означает runtime isolation PASS.**

## 5. Разрешения владельца и условия безопасности

### 5.1 Требуются два отдельных решения

**Approval A — RT-ALS-01**
- точный source SHA: `a31262264c97db5b0fa04ea3b80563a5a239b660` (или новый exact main SHA, если владелец отдельно подтвердит перепривязку);
- разрешение на локальный production build/start exact SHA;
- разрешение на Node inspector только loopback;
- разрешённые synthetic request identities/fixtures и route list;
- явное подтверждение: PostgreSQL connection, DB creation, SQL/DDL, migrations, tests, production/shared/staging endpoints остаются запрещены;
- если без DB request lifecycle не пройти — остановиться, отдельное DB approval не подразумевается;
- разрешённые evidence paths и retention.

**Approval B — AST-STORE-01**
- exact source SHA;
- разрешение на read-only checkout и запуск внешнего scanner в `/tmp`;
- разрешение использовать уже установленный pinned TypeScript compiler API; установка зависимостей — только если явно включена;
- разрешённые output files/path;
- запрет на запись в checkout, tests/build/CI/DB/network calls.

Одобрение должно содержать Task ID/approval ID, SHA, scope, среду, разрешённые команды, запрещённые действия и критерии остановки. Ответ «продолжай» без указания, какое из двух исследований одобрено, считать недостаточно конкретным.

### 5.2 Общие обязательные условия

- Detached checkout exact SHA; не создавать branch.
- `git status --porcelain` пустой до и после.
- Не читать/копировать реальные customer data или production secrets.
- Не использовать production/shared/staging DB или внешние endpoint.
- Не включать реальные credentials в shell history, debugger output, logs или artifacts.
- Не изменять code/tests/config/CI/infra; не добавлять instrumentation patch.
- Никаких merge/rebase/cherry-pick/force push/PR/deployment.
- Сохранить только sanitized evidence в локальном output до отдельного решения о публикации.
- Если обнаружено, что диагностика требует запрещённого действия — немедленно STOP и BLOCKED; не искать обход.

## 6. Общие критерии приёмки и итоговый статус

| Исследование | Статус сейчас | Что позволит принять |
|---|---|---|
| RT-ALS-01 runtime trace | NOT RUN / owner approval required | Полная sanitized trace по согласованным реальным request paths + module identity proof + exact build/runtime SHA |
| AST-STORE-01 inventory | NOT RUN / owner approval required | Полные CSV/JSON/summary manifests, source locations, graph, worker coverage, unresolved edges, exact SHA/checksums |
| P0-TI-00 | PARTIAL / BLOCKED | Оба исследования выполнены и рассмотрены координатором; все unresolved blockers явно перечислены. Owner acceptance — отдельный статус |
| P0-TI-01..07 | NOT AUTHORIZED | Не начинать до отдельного решения владельца после review P0-TI-00 |

Ни один PASS нельзя переносить на другой main SHA без повторной проверки затронутых файлов/артефактов. Даже PASS двух исследований не заменяет последующий HTTP + PostgreSQL Tenant A/B acceptance для закрытия AUDIT-008/009.

## 7. Что запрещено в рамках этого плана

- Не запускать RT-ALS-01 и AST-STORE-01 до отдельных owner approvals.
- Не создавать/подключать/изменять БД; не подключаться к PostgreSQL; не выполнять SQL/DDL/fixtures/migrations.
- Не запускать tests, CI, lint, typecheck или E2E.
- Не изменять исходный код, тесты, config, package files, CI или infrastructure.
- Не создавать implementation branch, PR, merge или deployment.
- Не начинать P0-TI-01..07.
- Не допускать реальные клиентские данные; AUDIT-008/009 остаются NO-GO.

## 8. Журнал выполнения этого handoff

| Действие | Статус |
|---|---|
| Проверены live refs main / Coordination / preparation branches / PR #136 | DONE |
| Перечитаны обязательные Coordination docs, owner decision и назначенный CORE handoff | DONE |
| Подготовлен детальный план runtime ALS diagnostic | DONE — PLAN ONLY |
| Подготовлен детальный план AST Store inventory | DONE — PLAN ONLY |
| Сформулированы approvals, safety conditions, PASS/FAIL/BLOCKED | DONE — PLAN ONLY |
| RT-ALS-01 runtime diagnostic | NOT RUN |
| AST-STORE-01 scanner/inventory | NOT RUN |
| Code/tests/CI/config/DB/SQL/infra changes | NONE |
| Branch/PR/merge/deployment | NONE |
| P0-TI-01..07 | NOT STARTED |

## 9. Действие координатора

1. Проверить этот план и подтвердить, что scope не включает DB access, tests или code instrumentation.
2. Передать владельцу два раздельных запроса на approval: RT-ALS-01 и AST-STORE-01.
3. До получения конкретных approvals оставить оба исследования NOT RUN.
4. После получения approval на одно исследование запускать только его, не подразумевая разрешение на второе.
5. После результатов обновить исходный P0-TI-00 status через отдельный handoff/review; не объявлять P0-TI-00 complete по одному этому плану.

**Итог:** план подготовлен; диагностики не запускались; P0-TI-00 остаётся PARTIAL / BLOCKED; AUDIT-008/009 и customer-data admission остаются CRITICAL / NO-GO.
