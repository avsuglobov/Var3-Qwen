# OWNER DECISION & EXECUTION ORDER — CORE / DESIGN

**Дата:** 2026-12-27  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Статус:** OWNER APPROVED — ограниченные следующие действия  
**Источники:** CORE handoff `CORE-P0-TENANT-ISOLATION-DETAILED-DECOMPOSITION-002.md`; DESIGN handoff `DESIGN-UI-002-003-READINESS-20261227.md`.

## 1. Подтверждённые владельцем решения

1. **CORE / Tenant Isolation:** разрешена только дальнейшая техническая проработка P0-TI-00 (read-only). Запрещены изменения product code, tests, CI, конфигурации, SQL/DDL, БД и инфраструктуры; запрещено создание implementation branch и PR. Требуется доказать причину потери контекста в реальном production Next.js runtime, проверить идентичность/дублирование ALS-модуля, составить исчерпывающий AST-backed inventory всех route/service/worker Store consumers, описать границы контекста и подготовить точный пакетный план исправления.
2. **DESIGN / UI-002:** владелец разрешил отдельную реализацию только UI-002 (skip-link и видимость клавиатурного фокуса). Агент может создать одну короткоживущую ветку `design/UI-002-skip-link-focus` строго от повторно проверенного live `main` SHA после прохождения mandatory gate. Scope ограничен подтверждёнными UI-002 проблемами; сохранить App Shell. Один PR в `main`. UI-003 не реализовывать в этой задаче.
3. **DESIGN / UI-003:** только диагностическая подготовка; без изменения кода, тестов, конфигурации и без отдельной ветки реализации.
4. **PostgreSQL fixture для CORE:** разрешено только написать безопасный план изолированной disposable fixture (создание, синтетические данные Tenant A/B, проверки, очистка, критерии подтверждения disposable identity). Не создавать БД, не подключаться к БД, не запускать SQL/DDL/миграции/fixtures/тесты. Запуск потребует отдельного разрешения владельца после проверки среды.
5. **SaaS admission:** AUDIT-008/009 остаются открытыми критическими блокерами. До независимого успешного HTTP + PostgreSQL acceptance на точном SHA не допускать реальные клиентские данные и не заявлять SaaS tenant isolation как готовую.

## 2. Порядок работ и зависимости

- CORE выполняет read-only P0-TI-00; параллельно готовит только бумажный план disposable PostgreSQL fixture.
- DESIGN может независимо выполнять UI-002 в своей отдельной task branch.
- UI-003 остаётся диагностикой и не блокирует UI-002.
- CORE не должен расширять scope на billing, TM/TAC, тарифы или миграцию legacy default data. Миграция старых default-данных — отдельное проектирование и отдельное решение владельца.
- Координатор проверяет handoff CORE, PR DESIGN, CI и фактический diff; никаких merge/deploy без отдельного разрешения владельца.
- CORE и DESIGN не используют preparation branches как implementation branches.

## 3. Обязательные стартовые SHA и branch rules

На момент решения:
- `main`: `a31262264c97db5b0fa04ea3b80563a5a239b660`.
- `Coordination` до публикации этого решения: `326a9cef08c94f048e2d317f769d1aabdb216f1a`.
- CORE preparation: `core/P0-tenant-isolation-preparation` @ `a31262264c97db5b0fa04ea3b80563a5a239b660` (не использовать для реализации).
- DESIGN preparation: `design/UI-002-003-preparation` @ `a31262264c97db5b0fa04ea3b80563a5a239b660` (не использовать для реализации).
- `PR #136`: OPEN / NOT MERGED; аудитный PR не трогать.

Перед началом каждый агент повторно получает live branch inventory и точные SHA. Если `main` изменился, DESIGN создаёт свою ветку от нового live SHA и записывает его в handoff/PR. Если целевая ветка уже существует или имя занято — остановиться и запросить координатора; не перезаписывать refs. CORE branch не создаёт.

## 4. Задание CORE — одним блоком

Ты — CORE проекта Var3-Qwen (`avsuglobov/Var3-Qwen`); перед работой полностью пройди актуальный `Coordination/docs/coordination/AGENT_MANDATORY_GATE.md`, `LIVE_BRANCH_REGISTRY.md`, roadmap, next steps, blockers, decisions, contracts и оба свежих handoff, проверь live SHA `Coordination` и `main`, выполни только read-only P0-TI-00: докажи на реальном production Next.js runtime границу потери Tenant/Workspace ALS-контекста, проверь module identity/возможное дублирование ALS-модуля, подготовь исчерпывающий AST-backed inventory всех HTTP routes, services, indirect Store consumers и background workers с классификацией trust boundary, опиши проверяемый fail-closed request contract и декомпозицию P0-TI-01..07 с точными acceptance/evidence, отдельно подготовь только письменный безопасный план disposable PostgreSQL fixture для Tenant A/B, сохрани результат отдельным handoff в `docs/coordination/handoffs/inbox/` ветки `Coordination` с точными SHA, методами и доказательствами, явно отметь непроверенное и не меняй product code, tests, CI, config, SQL/DDL, БД, инфраструктуру, не создавай ветки/PR, не запускай тесты и не выполняй миграции или deployment.

## 5. Задание DESIGN — одним блоком

Ты — DESIGN проекта Var3-Qwen (`avsuglobov/Var3-Qwen`); перед работой полностью пройди актуальный `Coordination/docs/coordination/AGENT_MANDATORY_GATE.md`, `LIVE_BRANCH_REGISTRY.md`, roadmap, next steps, blockers, decisions, contracts и handoff `DESIGN-UI-002-003-READINESS-20261227.md`, проверь live SHA `Coordination` и `main`, владелец разрешил реализацию только UI-002 (skip-link и видимость клавиатурного фокуса): создай одну новую ветку `design/UI-002-skip-link-focus` строго от текущего live `main` SHA, если имя свободно, реализуй только минимальный подтверждённый UI-002 scope с сохранением App Shell, выполни относящиеся к UI-002 проверки и browser acceptance, не изменяй API/backend/DB/другие UI-003 области и не отключай тесты/проверки, открой один PR в `main` с точными base/head SHA, diff summary, тестами и evidence, но не сливай PR и не выполняй deployment; если ветка занята, baseline изменился во время работы или scope требует несогласованных изменений — остановись и сообщи BLOCKED; UI-003 оставь только диагностикой без кода и отдельной ветки.

## 6. Приёмка и отчётность

**CORE handoff должен содержать:** точные runtime/build/Node версии; воспроизводимый сценарий и observed context identity на guard → awaited handler → nested service → Store getter; подтверждение или опровержение ALS module duplication; AST manifest с количеством и перечнем всех consumer paths; классификацию tenant/public/system/worker/test; известные исключения; план fail-closed; test matrix; безопасный план disposable fixture; риски и остаточные неизвестные. Если production runtime нельзя запустить — указать BLOCKED и не подменять доказательство предположением.

**DESIGN PR должен содержать:** список изменённых файлов; воспроизводимое исходное поведение; точный scope; keyboard/browser acceptance (Tab, Shift+Tab, skip-link reveal/activation/focus target, theme/viewport as applicable); результаты команд/CI; скриншоты или trace при наличии; отсутствие UI-003/API/backend изменений. Непройденные проверки не скрывать.

## 7. Запреты и статус

- Нет разрешения на merge, deployment, DB creation/connection, SQL/DDL, migrations или production/staging data access.
- Нет разрешения CORE на implementation.
- Разрешение DESIGN ограничено UI-002 и одной task branch/PR.
- AUDIT-008/009 остаются NO-GO для SaaS admission.
- Любое расширение scope требует отдельного решения владельца.
