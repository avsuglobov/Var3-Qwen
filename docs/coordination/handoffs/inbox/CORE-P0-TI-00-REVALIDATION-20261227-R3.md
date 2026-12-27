# CORE P0-TI-00 — Read-only revalidation handoff

**Report ID:** CORE-P0-TI-00-REVALIDATION-20261227-R3  
**Дата:** 2026-12-27  
**Роль:** CORE — Architecture, Security, Database, Storage, API and System Changes  
**Статус:** **BLOCKED / PARTIAL — не PASS**  
**Scope:** повторная read-only сверка live refs, Coordination gate, AUDIT-008/009, полноты AST/runtime evidence и оставшихся разрешений.

## 1. Итог

P0-TI-00 не закрыт. Повторная проверка не дала нового AST или runtime доказательства: доступен только GitHub read-only retrieval, без локального checkout/compiler/runtime. Поиск GitHub и чтение исходников не выдаются за TypeScript AST + TypeChecker call graph.

Предыдущий подробный handoff R2 остаётся основным техническим исследованием: [CORE-P0-TI-00-RESEARCH-20261227-R2.md](CORE-P0-TI-00-RESEARCH-20261227-R2.md), blob SHA `b542d66a124f69127ea655d8100cb2e75c277327`. Этот R3 фиксирует повторную live сверку, подтверждает статус блокеров и передаёт координатору действия по реестрам.

**Финальный статус:** P0-TI-00 BLOCKED / PARTIAL; AST-STORE-01 NOT EXECUTED; RT-ALS-01 NOT RUN; AUDIT-008/009 OPEN; SaaS customer-data admission NO-GO.

## 2. Live baseline и refs

Проверено через GitHub Branch API непосредственно перед подготовкой этого handoff:

| Ref | Live HEAD | Интерпретация |
|---|---|---|
| `main` | `bf9391cc7f2c772fd0f2587098a0793fb3f18394` | Единственная продуктовая база |
| `Coordination` до публикации R3 | `9b7c1fb7328228e9468632a9e459c62e3bb5d88f` | Координационные документы |
| `core/P0-tenant-isolation-preparation` | `57f53663d69c5731f4d10500c4a9b32c30b8cf99` | Не использовалась и не менялась |
| `design/UI-002-skip-link-focus` | `400b05fc196badbc473d77c95d5341b6069433db` | Только inventory |
| `audit/full-project-main-audit-2026-12-26` | `8127d799c07514acc0fac86b9ddf433fc116a1ef` | Только audit evidence |

Сравнение `main...core/P0-tenant-isolation-preparation`: status `diverged`, 2 ahead / 2 behind, merge base `a31262264c97db5b0fa04ea3b80563a5a239b660`. Различающиеся файлы:
- `.github/workflows/ci.yml` — 2 additions / 1 deletion;
- `web/tests/workspace-context.test.ts` — 22 additions.

Это подтверждает drift записи LIVE_BRANCH_REGISTRY и не является разрешением использовать/исправлять подготовительную ветку. Рекомендация: координатору отдельно согласовать и исправить запись реестра.

## 3. Coordination gate — повторная сверка

Текущая ветка Coordination была проверена до работы. Обязательные документы доступны; их текущие blob SHAs:

| Документ | Blob SHA |
|---|---|
| `AGENT_MANDATORY_GATE.md` | `b872bab3afa06cd98193555fa3cc21599ae778cf` |
| `SAAS_LAUNCH_READINESS_REGISTER.md` | `63207bad91850a2c146df1416c81b878710e68d3` |
| `PROJECT_NEXT_STEPS.md` | `3661096a031ef309b88303cceba26a06a5e96f0d` |
| `HANDOFF_REGISTER.md` | `71e18c48172ed129f39ee1f0b9c055cd05f3d3d1` |
| `OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md` | `262fd664edf0d0fc346ae27ee79ff131abf50932` |
| `MASTER_DEVELOPMENT_ROADMAP.md` | `07490c7f373b12f9021ab99d5d389ea7eb81a845` |
| `LIVE_BRANCH_REGISTRY.md` | `ccaa47bea74867ea12f7b82ed2153289efd19ba9` |
| `BRANCH_SYNC_MATRIX.md` | `bb64a35041ebb278cea7a687556058e6c580c8ab` |
| `README.md` | `efc7d6bdc4f572eede2808bb7cf7091e5fdfb46b` |
| `WORKSTREAMS.md` | `294f17cb7b775e3d938d1079ecd2a42350ca9e98` |
| `DECISIONS.md` | `0ec2344c34755d4c8fd7952c2bf99245de6f00d1` |
| `BLOCKERS.md` | `a5912143ea934888ac9e4b86e909d4c7edf513e2` |
| `INTEGRATION_STATUS.md` | `81e75496a808d006586e9d6875e143a868517157` |
| `INTEGRATION_CONTRACTS.md` | `d18032a601bc5f2fd1def2a5584c1a6041c9842f` |
| `BASELINE.md` | `d022e9409d62d259be23de9c45bb560fc536ad00` |
| `MIGRATION_REGISTER.md` | `e7f91efe1697e9531f0a249035c8a7a0e671e007` |

Также перечитан R2 handoff и его JSON evidence register (blob `1cedc65748d2d3111482d58c1c9f4e85a3437280`). Owner decision по-прежнему ограничивает CORE read-only P0-TI-00 и письменным планом fixture; runtime/DB/test действия требуют отдельного разрешения.

**Правило записи:** AGENT_MANDATORY_GATE требует отдельный уникальный handoff от агента и оставляет изменение общих сводных реестров координатору. Поэтому этот агент не менял `SAAS_LAUNCH_READINESS_REGISTER.md`, `HANDOFF_REGISTER.md` или другие общие документы. Координатору передано предложение внести R3 в HANDOFF_REGISTER и сохранить LR-001/AUDIT-008, LR-002/AUDIT-009, LR-005/P0-TI-00 как OPEN/BLOCKED согласно фактам.

## 4. AUDIT-008 и AUDIT-009 — раздельный статус

### AUDIT-008 / LR-001 — cookie-session HTTP routes

- **Что подтверждено аудитом:** риск потери Workspace ALS context после awaited guard до route handler; при отсутствии контекста Store fallback может выбрать общий `default` namespace.
- **Source evidence на main SHA:** `store.ts` использует `currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID`; cookie guard вызывает `enterWorkspaceContext`, затем выполняет awaited durable resolver и обновляет контекст; полный route handler не обёрнут видимым `runWithWorkspace`.
- **Historical runtime evidence:** независимый run-003 сообщал cross-tenant read/update/delete и shared list/notification leakage, а также физическое размещение Tenant A/B/v1 записей в `workspace_kv(default, aiws-db-v2)`.
- **Что не доказано в этом цикле:** свежая runtime трасса на текущем процессе и SHA; module identity/duplicate ALS module; исчерпывающий перечень всех cookie routes и их nested consumers.
- **Статус:** CONFIRMED — AUDIT; fresh RT-ALS-01 BLOCKED / NOT RUN; OPEN.

### AUDIT-009 / LR-002 — workspace-bound API v1 keys

- **Что подтверждено аудитом:** отдельный риск потери Workspace context после v1 guard при переходе к awaited handler; Store fallback создаёт риск default namespace.
- **Source evidence на main SHA:** `withV1` ожидает `guardV1`; guard проверяет key/owner/enabled и durable Tenant/Workspace mapping, вызывает `enterWorkspaceContext`; wrapper затем вызывает awaited handler без видимой обёртки полного handler Promise в `runWithWorkspace`.
- **Historical runtime evidence:** run-003 сообщал, что v1 key, привязанный к Workspace A, писал в тот же default pool; v1 list возвращал общий pool.
- **Что не доказано в этом цикле:** свежие v1 A/B HTTP negative/positive tests, revoke/expiry matrix, nested async propagation и physical namespace assertions на актуальном запуске.
- **Статус:** CONFIRMED — AUDIT; fresh v1 runtime NOT RUN; OPEN.

Оба статуса CONFIRMED — AUDIT означают наличие подтверждения в рамках указанных аудиторских материалов, а не исправление, независимую текущую верификацию или разрешение SaaS admission.

## 5. Store consumers и полнота графа

Подтверждённые source-level наблюдения из R2 остаются привязаны к текущему product-code tree. Main SHA не изменился. Ключевые файлы и blob SHAs:
- `web/lib/server/store.ts`: `5ea7b16a8a321bf9f3c0404da5ef8bd3ab1fa16c`
- `web/lib/server/workspaces/context.ts`: `d856f8a371e9a6a015b1a79efc7bc3c4e2d34307`
- `web/lib/server/auth.ts`: `d8a338365a9c86802b139f45c5f5344325196411`
- `web/lib/server/api-keys.ts`: `28ad62d9e9205c4fa86416b50a6992d716bf0136`
- `web/lib/server/tenant-context.ts`: `ca7f2d391646ae7d5e2efe0102a5950596791bbb`
- `web/lib/server/tenant-context-store.ts`: `fd4a03b734b98baff7b197f433f8cdab1044c977`
- `web/lib/server/workspaces/index.ts`: `2900aa5950febffd85cf27cac404b9066e630875`
- `web/lib/server/workflows/scheduler.ts`: `e7ab9ada46d74f9f5e87a6e59e1788d2249f4c38`
- `web/app/api/book/[slug]/route.ts`: `f869f7f0a3b43f2e738e6512a9674da51a60c408`

Классификация путей:
- Tenant HTTP и API v1 business paths — требуют validated Workspace context на всём handler Promise и nested async цепочке.
- Tenant resolver/control-plane SQL в `tenant-context-store.ts` — SYSTEM / CONTROL PLANE; ему нужен узкий privileged repository, а не обычный Tenant Store.
- Registration, first Workspace, activation и lifecycle — SYSTEM / PROVISIONING; actor identity и epoch fencing должны быть проверены на всех callsites.
- Workspace global registry — SYSTEM / GLOBAL REGISTRY; `runWithoutWorkspace` допустим только для ограниченного registry keyspace.
- Public mapped resource — сначала external token/signature + approved active mapping, затем явный Workspace scope; booking route демонстрирует этот source-level шаблон.
- Named scheduler jobs — BACKGROUND WORK; отдельный Workspace scope на каждый job/retry.
- Empty-registry scheduler fallback в default — LEGACY / DEFAULT COMPATIBILITY и опасен, пока не доказано, что он не читает/пишет Tenant business data.
- Store fallback — не является Tenant identity и не должен автоматически выбирать default для Tenant business access.

**AST completeness:** BLOCKED / NOT EXECUTED. Прежние числа (660 JS/TS files, 127 API route files, 113 server modules, 70 reconciled direct Store paths) — tree/search counts, не AST reachability. Не созданы:
`store-call-sites.csv`, `route-entrypoints.csv`, `worker-entrypoints.csv`, `call-graph.json`, `context-boundaries.csv`, `unresolved-edges.csv`.

Полный граф indirect imports/re-exports, dynamic imports, callbacks, nested service calls, timer/poller/worker registrations и всех route entrypoints не может быть заявлен без TypeScript Program + TypeChecker. Ни один GitHub code search hit не считается доказательством полноты.

## 6. P0-TI-01…07 — пакетная декомпозиция и критерии приёмки

| Пакет | Цель и граница | Минимальные критерии приёмки |
|---|---|---|
| **TI-01 Canonical awaited request boundary** | Единая обёртка полного HTTP handler Promise для cookie session и прочих session guards | AST доказывает все защищённые routes используют wrapper; context создаётся из server-validated identity; после каждого await, nested service и Store getter scope совпадает; error/throw завершает scope; параллельные A/B не пересекаются |
| **TI-02 Fail-closed Tenant Store** | Tenant Store/search/blob/secrets/export требуют validated scope; убрать implicit fallback для Tenant data | Missing/stale/revoked context deny до чтения/записи; ни один Tenant marker не попадает в default; system/control-plane пути работают только через отдельную capability; negative tests на каждый Store surface |
| **TI-03 API v1 boundary** | Привязка API key к Tenant + Workspace и canonical awaited wrapper | Key A только A, key B только B; wrong Workspace, revoked/expired/disabled key deny; nested async и callback сохраняют scope; физические namespace assertions; никакого default fallback |
| **TI-04 System/default separation** | Узкие capabilities для control plane, global registry, provisioning и legacy default | Инвентаризированы все privileged callsites; положительные тесты разрешённых system операций; отрицательные тесты Tenant actor; default не содержит customer access; registry keyspace не даёт бизнес Store доступа |
| **TI-05 Public + async consumers** | Public resources и workers/timers/pollers/callbacks/retries | Внешний token/signature + approved active mapping; новый scope на каждый job/retry; все worker entrypoints и edges покрыты AST; missing mapping/revoked token deny; concurrent jobs A/B изолированы |
| **TI-06 Generation/epoch fencing** | Durable stale-scope protection | Каждый request/public/worker resolver требует active Tenant + active membership + approved mapping + `tm.scope_generation_epoch = t.generation_epoch`; stale epoch и race/revocation не дают read/write; transactional consistency evidence |
| **TI-07 Independent HTTP + PostgreSQL acceptance** | Независимая приёмка точного candidate SHA | Production-built Next + изолированный disposable PG; synthetic A/B HTTP matrix; CRUD/list/search/export/blob/notifications/events/v1/public/worker/system; физическое размещение строк; concurrency и negative matrix; обязательный CI check реально включён; независимый QA sign-off |

Пакеты не означают разрешение реализации. Порядок зависимостей: TI-00 AST/runtime evidence → TI-01/TI-03 request boundaries → TI-02/TI-04 store/system separation → TI-05/TI-06 public/worker/epoch coverage → TI-07 независимая приёмка. Детали остаются в R2.

## 7. Письменный PostgreSQL Tenant A/B fixture plan — без исполнения

**PAPER ONLY.** База не создавалась и не подключалась; SQL/DDL, migrations, fixtures, tests и cleanup не запускались.

До начала необходимы отдельные письменные разрешения владельца, точно указывающие:
- candidate source SHA и временное окно;
- isolated local environment и PostgreSQL version + pinned image digest;
- разрешение создать/connect/query disposable DB;
- включены ли migrations и какой точный migration set;
- разрешённые synthetic fixtures и HTTP matrix;
- разрешение остановить/удалить только подтверждённый ephemeral cluster/volume.

Обязательные safety gates:
1. отдельная local VM/container/network namespace без shared/staging/prod DSN, credentials, mounts, sockets;
2. pinned image digest, уникальные DB name/volume/role/credentials, fixture-only non-superuser;
3. два независимых подтверждения DB identity до приложения;
4. только синтетические Tenant A/B, Workspace A1/B1, пользователи, sessions, API keys, mappings, memberships, current epochs и marker records;
5. fixture gates `AIWS_TEST_FIXTURE_OWNER_APPROVED=1` и `AIWS_TEST_FIXTURE_ENABLED=1` — необходимы, но не заменяют owner approval;
6. production-built Next server направлен только на проверенный disposable DSN;
7. проверить CRUD/list/search/export/blob/notifications/events/v1/public mapping, missing context, spoofed IDs, resolver failure, revoked membership, stale epoch, parallel A/B, workers и system/control-plane;
8. проверить physical row/namespace placement, сохранить redacted evidence;
9. teardown только при отдельном разрешении и после повторной проверки точного ephemeral target.

STOP при неоднозначном DSN/host/database, не-синтетических данных, shared mount/socket, внешней интеграции или сомнении в cleanup target. Не применять широкие destructive cleanup и `TRUNCATE ... CASCADE` на неизвестной цели.

## 8. Дополнительные разрешения владельца — точный список

| Разрешение | Цель | Точные действия | Риск/ограничение |
|---|---|---|---|
| Controlled static-analysis environment | Выполнить AST-STORE-01 | Предоставить read-only detached checkout exact `main@bf9391cc7f2c772fd0f2587098a0793fb3f18394`, lockfile-matched dependencies и TypeScript compiler; разрешить локальный scanner без repository writes | Низкий при read-only; не требует DB/test/runtime |
| RT-ALS-01 runtime diagnostic | Проверить production Next ALS boundary и module identity | Отдельно разрешить production build/start в isolated local runtime; trace guard → await → handler → nested service → Store; bundle/chunk module identity; synthetic-only | Выполнение приложения; нельзя направлять на shared/prod DB |
| Runtime harness/tests | Воспроизвести HTTP matrix | Отдельно разрешить точный список тестов/сценариев и synthetic identities | Может выполнять записи; только isolated disposable resources |
| Disposable PostgreSQL | Проверить физическую изоляцию | Отдельно разрешить create/connect/query, PG version/image digest, DB identity, fixture gates и synthetic data | DB writes; нельзя использовать shared/staging/prod |
| Ephemeral instrumentation | Уточнить ALS module identity, если bundle/debugger недостаточен | Отдельно разрешить временную диагностику без сохранения product changes; заранее определить файлы/метод и удаление | Возможен риск изменения runtime/build artefacts; не разрешать автоматически |
| Fixture teardown | Удалить тестовые ресурсы | Отдельно разрешить уничтожение только названного ephemeral DB/container/volume после identity re-check | Необратимо; никаких общих ресурсов |
| P0-TI-07 CI acceptance | Доказать release gate | Отдельное разрешение на изменение CI/required checks и независимый QA | Вне текущего read-only scope |

## 9. Журнал действий

- Повторно получен GitHub branch inventory и live HEAD refs.
- Повторно прочитаны обязательные Coordination docs и R2 handoff/evidence register.
- Повторно сравнен CORE preparation branch с main.
- Перепроверены определения AUDIT-008/009 и их текущие статусы в SaaS register.
- Не выполнялся TypeScript Program / TypeChecker.
- Не запускались build, tests, CI, Next runtime, SQL/DDL, migrations, DB create/connect/query, fixtures или cleanup.
- Product code, tests, CI, config, SQL, DB и infrastructure не менялись.
- Ни одна ветка, кроме публикации этого документа в Coordination, не менялась; PR не создавался.
- Общие реестры не менялись по обязательному Coordination gate.

## 10. Передача координатору

Просьба координатору:
1. добавить этот report ID и ссылку в `HANDOFF_REGISTER.md`;
2. сохранить LR-001/AUDIT-008 и LR-002/AUDIT-009 как OPEN / CONFIRMED — AUDIT, fresh runtime NOT RUN;
3. сохранить LR-005/P0-TI-00 как BLOCKED / PARTIAL до AST + runtime evidence;
4. отдельно сверить `LIVE_BRANCH_REGISTRY.md` с live CORE preparation branch SHA и compare result;
5. не менять SaaS customer-data admission: **NO-GO**;
6. назначить контролируемую среду для AST-STORE-01; запросить отдельные owner approvals для RT-ALS-01 и DB acceptance.

После публикации и проверки handoff работа CORE останавливается до решения координатора/владельца.
