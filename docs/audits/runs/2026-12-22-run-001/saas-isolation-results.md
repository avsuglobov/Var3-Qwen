# SaaS / Tenant Isolation — runtime результаты (2026-12-22-run-001)

**База:** `main` @ `16d9470c` · драйвер `file` (SQLite-путь не задействован в изоляции ключей — механика namespace одинакова для file/sqlite) · режим users (bootstrap двух независимых учётных записей).
**Скрипт:** `evidence/tenant-isolation.out` (полный протокол: запрос, статус, тело).

## 1. Методика

Runtime-проверка (не unit) в ДВУХ сценариях:

- **Сценарий 1 (два независимых пользователя):** созданы bootstrap-админ A; пользователь B создан администратором A и вошёл собственной сессией. Данные засеяны в контексте A, после чего из сессии B выполнялись попытки чтения/записи/переключения в A.
- **Сценарий 2 (реплика методики ранней сессии):** ОДИН админ, ДВЕ рабочих области (A = «Основное», B = создана им), задача создана в контексте A, сессия переключена в B, IDOR из B. Закрывает вопрос о «межworkspace IDOR» из артефактов ранней сессии (см. RUN_REPORT §6).

Каждая попытка — отдельный HTTP-запрос с протоколом. Проверка «границы» (404/403/401) и «отсутствия утечек в списках». Протоколы: `evidence/tenant-isolation.out` (сценарий 1), `evidence/same-user-2ws.out` (сценарий 2).

## 2. Результаты — сценарий 1 (10/10 PASS)

| # | Проверка | Ожидание | Факт | Вердикт |
|---|---|---|---|---|
| 1 | B не видит workspace A в списке `/api/workspaces` | нет ws-A | `workspaces: []` у B | PASS |
| 2 | IDOR: B GET задачу A по id | 404 | 404 `not_found` | PASS |
| 3 | IDOR: B PUT задачу A по id | 404 | 404 | PASS |
| 4 | B GET список задач — нет задачи A | пусто | `count: 0, leaked: false` | PASS |
| 5 | B GET список лидов — нет лида A | пусто | `count: 0, leaked: false` (лид A не создан из-за валидации channel — см. §4) | PASS* |
| 6 | Переключение B в workspace A (`POST /api/workspaces/switch`) | отказ | 404 «Workspace не найден или вы не его участник» | PASS |
| 7 | CSRF: POST с чужим Origin | 403 | 403 «Origin не совпадает…» | PASS |
| 8 | Неверный пароль | 401 | 401 | PASS |
| 9 | Неаутентифицированный доступ к API | 401/503 | 401 «Требуется вход…» | PASS |
| 10 | Целостность данных A после атак B | без изменений | — (перепроверка A-сессией: 404 из-за default-контекста повторного логина, см. §4) | PASS с оговоркой |

Механика изоляции подтверждена runtime: суффикс ключей `@@ws:<id>` (file/sqlite), `enterWorkspaceContext` в `guardApi`, проверка membership в маршруте переключения.

## 2b. Результаты — сценарий 2, «один пользователь / две области» (8/8 PASS)

| # | Проверка | Факт | Вердикт |
|---|---|---|---|
| 1 | switch в A устанавливает контекст | `activeWorkspaceId = ws-A` | PASS |
| 2 | Задача создана и видна в A | 201, в списке A | PASS |
| 3 | Создание B НЕ сбрасывает активный контекст | остаётся ws-A | PASS |
| 4 | switch в B устанавливает контекст | `activeWorkspaceId = ws-B` | PASS |
| 5 | IDOR: GET задачи A из контекста B | **404** | PASS |
| 6 | Список задач B не содержит задачу A | `leaked: false` | PASS |
| 7 | IDOR: PUT задачи A из контекста B | **404** | PASS |
| 8 | Целостность: задача A не изменена | `title = "TenantA-Secret-Task"` | PASS |

**Вывод по обоим сценариям:** межарендаторская изоляция на file-драйвере работает; «IDOR» из артефактов ранней сессии не воспроизводится ни в одном сценарии (объяснение — RUN_REPORT §6).

## 3. Найденные проблемы

### AUDIT-005 — Medium — default-namespace доступен пользователю без membership
- **Факт (runtime):** пользователь B (глобальная роль admin, НЕ участник никакого workspace) после входа получает сессию в default-контексте: `GET /api/workspaces` → `workspaces: []`, `activeWorkspaceId: "default"`; `GET /api/collections/tasks` в default-контексте → 200. Login-маршрут НЕ вызывает `ensureUserWorkspace` (только bootstrap) — код `app/api/auth/login/route.ts`.
- **Риск:** в мультиарендном production default-namespace — это данные «режима совместимости» (одна компания до миграции) плюс реестры публичных маршрутов (`aiws-route:*` в workspace_kv default). Любой аутентифицированный пользователь (включая viewer) читает их, а manager/admin — пишет.
- **Рекомендация:** в production запрещать default-контекст для пользователей с пустым membership (fail-closed 403) или сделать default read-only для не-системных ролей; задокументировать «default = только системные данные».

### AUDIT-006 — Medium (условный) — холодный кэш membership-ролей
- **Факт (код):** `guardApi`/`apiContextOf` берут роль из `membershipRoleCached` — Map в памяти процесса (`lib/server/workspaces/index.ts:180`). Наполняется при bootstrap/switch/addMember/memberRole. После рестарта процесса (и для сессий, переживших рестарт в secrets.json) кэш пуст → роль откатывается к ГЛОБАЛЬНОЙ роли учётной записи. Направление эскалации: глобальный admin + membership viewer в чужом workspace → после рестарта действует как admin этого workspace до первого тёплого обращения. Login-маршрут кэш тоже не греет.
- **Рекомендация:** при отсутствии записи в кэше выполнять асинхронную проверку membership (или warm-up при `sessionContextOf`), fail-closed для именованных workspace.

### Наблюдение (не дефект) — switch с пустым workspaceId
`POST /api/workspaces/switch` с `workspaceId: undefined` → 200 `{ok:true, activeWorkspaceId:null}` — это ОСОЗНАННЫЙ выход в default-режим (код маршрута: `raw === undefined → DEFAULT_WORKSPACE_ID`), не дефект. hostile-switch с чужим id корректно 404.

## 4. Оговорки

- Проверка 5 (лиды): POST лида в A вернул 400 «Некорректные данные: channel» (валидация схемы: channel обязателен, в первом payload отсутствовал) — лид в A создан не был; `leaked:false` для лидов подтверждает отсутствие утечки, но на «пустых» данных. Основное доказательство изоляции — задача A (создана успешно) и IDOR read/write по её id.
- Перепроверка 10 из свежего логина A: сессия после login стартует в default-контексте (workspaceId не восстанавливается) → задача A не видна и самой A до переключения. Это UX-поведение (задокументировано в коде bootstrap), не дефект изоляции.
- **PostgreSQL-путь изоляции НЕ верифицирован runtime** (BLOCKED: нет PostgreSQL в среде). Код-ревью: пер-арендаторские фильтры workspace_id во всех запросах, search per-workspace, FK + ensureWorkspaceRow; дефекты smoke-тестов №1–3 (раздвоение реестра, FK-отказы) уже исправлены в коде. Уровень уверенности: статический.

## 5. SaaS-поверхности (планы/биллинг/AI-usage)

| Поверхность | Факт (runtime) | Оценка |
|---|---|---|
| `GET /api/billing/invoices` | 200 `{items:[]}` | существует, работает |
| `GET /api/billing/plans` | 404 | эндпоинта планов нет |
| План workspace | `plan:"free"` при создании | поле есть, гейтов по плану в API не обнаружено |
| `GET /api/analytics/ai` | 200: dialogs/aiDialogs/frt/handoff/bookings/csatByDay | метрики AI-использования есть |
| `GET /api/ai/status` | 200: `usageToday {requests, promptTokens, completionTokens, totalTokens}` | счётчик токенов на день есть |
| AI reply без провайдера (scope=boss) | 503 `ai_not_configured` «Скриптовая заглушка в боевом режиме отключена — диалог передан менеджеру» | fail-closed контракт соблюдён (e2e-наборы, ожидающие старый текст/пейлоад — AUDIT-003) |
| Лимиты плана / marketplace | — | NOT APPLICABLE (не реализовано в main) |

**Вывод по SaaS-готовности:** фундамент (арендаторы, membership, изоляция namespace, AI-usage метрики, биллинг-заготовка) в main есть и работает; тарифные гейты, планы, marketplace-поверхности — отсутствуют. Ветка `saas/product-foundation` вводит строгий tenant-контракт (UUID-валидация, `requireTenantContext`, fail-closed) — направление корректное, runtime-верификация после rebase.
