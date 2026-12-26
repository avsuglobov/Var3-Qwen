# Реестр передач задач между CORE и UI

**Назначение:** единый индекс всех межкомандных запросов. Полные тела передач могут храниться отдельными файлами в `handoffs/inbox/` или в исходной рабочей ветке.

## Правила ID

- CORE → UI: `CORE-UI-001`, `CORE-UI-002` …
- UI → CORE: `UI-CORE-001`, `UI-CORE-002` …
- ID никогда не переиспользуется.
- Одна передача — один файл и одна запись в реестре.

## Реестр на старте Coordination

| ID | Отправитель → получатель | Содержание | Дата | Статус | Источник |
|---|---|---|---|---|---|
| UI-CORE-001 | UI → CORE | Tenant/Workspace lifecycle projection и capabilities для GET workspaces | 2026-12-26 | Предложена; требуется подтверждение CORE | `UI-frontend:docs/audits/UI_W4_CORE_REQUESTS_20261226.md` |
| UI-CORE-002 | UI → CORE | Operator-authorized список/поиск pending Tenants | 2026-12-26 | Предложена; требуется подтверждение CORE | То же |
| UI-CORE-003 | UI → CORE | Уточнить ApiErrorCode, HTTP mapping и retry semantics | 2026-12-26 | Предложена; требуется подтверждение CORE | То же |
| UI-CORE-004 | UI → CORE | Безопасный authenticated UI audit fixture без прямого SQL создания идентичностей | 2026-12-26 | Предложена; блокирует часть UI acceptance | То же |
| UI-CORE-005 | UI → CORE | Уточнить порядок использования activation contract при незлитых ветках | 2026-12-26 | Предложена; требуется решение | То же |
| UI-CORE-006 | UI → CORE | SaaS AI provider scope, action capabilities и CRM task enforcement | 2026-12-26 | Открыта; требуется ответ CORE | `handoffs/inbox/UI-CORE-006.md` + UI audit request |
| CORE-UI-001 | CORE → UI | Текущие backend изменения/контракты, влияющие на UI | — | Не зарегистрирована отдельная актуальная передача в Coordination; сверить CORE branch | Требуется свежая проверка CORE |
| CORE-UI-002 | CORE → UI | Изменения W-4 product blocks 11–14 и runtime API | — | Требуется сверить текущие handoff annotations и SHA CORE | Требуется свежая проверка CORE |

## Минимальный жизненный цикл

Предложена → Принята → В работе → Готова к проверке → Проверена → Принята владельцем / Интегрирована.

Для каждой записи сохранять:
- инициатора и адресата;
- проблему и пользовательский сценарий;
- требуемый результат;
- ограничения и что нельзя менять;
- критерии готовности;
- блокирующие зависимости;
- исходный SHA и дату;
- SHA результата и доказательства проверки;
- решение адресата и владельца, если требуется.

## Важное

Запрос UI-CORE-001…005 зафиксированы в UI-ветке 26.12.2026. Их наличие в реестре не означает, что CORE принял запросы или согласился с предложенными вариантами. UI-CORE-001…004 требуют технического ответа CORE. UI-CORE-005 закрыта как организационный вопрос решением владельца от 2026-12-26; см. обновление выше.


## Обновление по решению владельца от 2026-12-26

| ID | Обновлённый статус | Источник / примечание |
|---|---|---|
| UI-CORE-005 | **Решение владельца получено; организационная блокировка снята** | Владелец разрешил UI-разработку и проверку против `saas/w4-product-foundation` до merge PR #127. При каждой проверке фиксировать фактический CORE HEAD SHA. См. CD-008 в `DECISIONS.md` и обновление `INTEGRATION_STATUS.md`. |

**Важно:** UI-CORE-001…004 остаются ожидающими технического ответа CORE. Решение по UI-CORE-005 не подтверждает production readiness, не завершает интеграцию и не разрешает merge/rebase веток, merge PR #127 или изменение `main`.


---

## Актуализация передач — 2026-12-26

Проверены CORE HEAD `5dfb398007b6c45c5b42d846f332e6e38922540d` и UI HEAD `e2e263af4186d91f24e5f63e0313a8580fefc252`.

| ID | Содержание | Обновлённый статус | Доказательство / остаток |
|---|---|---|---|
| UI-CORE-001 | Tenant/Workspace lifecycle projection | Реализация обнаружена; ждёт CI и UI contract check | CORE `GET /api/workspaces`, `resolveRuntimeTenantLifecycle`, `tenant-lifecycle-projection.test.ts` |
| UI-CORE-002 | Operator-authorized pending Tenant list | Реализация обнаружена; ждёт CI и UI contract check | CORE `GET /api/platform/tenants/pending`, strict guard и route test |
| UI-CORE-003 | ApiErrorCode + HTTP mapping + retry semantics | Каталог и HTTP mapping добавлены; UI добавил общий catalog; retry policy не закрыта | CORE `error-catalog.ts` и `types.ts`; UI commits `4a87702`, `7438213`, `c70ed40`, `e2e263a`; требуется документировать retry semantics |
| UI-CORE-004 | Безопасный authenticated UI audit fixture | Fixture добавлена; запуск и acceptance ожидают проверки | CORE `web/scripts/ui-audit-fixture.mjs`; только disposable local DB, Tenant/Workspace через HTTP, отдельный operator grant SQL |
| UI-CORE-005 | Sequencing при незлитых ветках | Закрыта решением владельца CD-008 | UI работает против CORE branch с фиксацией SHA; merge PR #127 и веток запрещён без отдельного разрешения |

### CORE → UI: актуальные изменения, требующие потребительской проверки

- Workspace GET lifecycle projection и capability semantics.
- Новый operator-only pending Tenant list endpoint.
- Единый API error-code union и HTTP mapping.
- Новый disposable authenticated UI fixture workflow/script.

Отдельные handoff-файлы CORE-UI-XXX в Coordination inbox не обнаружены при просмотре ранее; настоящая актуализация фиксирует найденные фактические изменения и не присваивает им несуществующие ID. CORE должен создать отдельные handoff-файлы с уникальными ID, если они ещё не оформлены в своей ветке.


### Последующие изменения handoff — 2026-12-26

- **UI-CORE-001:** кроме CORE lifecycle projection, UI добавил потребление lifecycle/capability в Workspace switcher и отдельную обработку ambiguous Tenant context. Реализация на UI HEAD `e6ea7337514ab21d17eb4487c57e777c26725a6f`; acceptance ожидает CI.
- **UI-CORE-003:** CORE опубликовал `W4_API_ERROR_CATALOG_AND_RETRY_POLICY.md`, добавил Retry-After parser и тесты; UI добавил общий error catalog и HTTP mapping. Требуется совместная проверка на свежих HEAD.
- **UI-CORE-004:** CORE добавил дополнительный тест для environment guard fixture. Это не подтверждает фактический запуск fixture или authenticated UI acceptance.


### Последние уточнения — 2026-12-26

- **UI-CORE-003:** UI REST adapter теперь сохраняет серверную Retry-After guidance (UI commit `7c2a2647c3c5bf2a8c88316c485895455b596ea7`). Требуется проверить на текущем UI CI и сверить с CORE retry catalog.
- **UI-CORE-004:** CORE изменил fixture так, чтобы grant и audit выполнялись в одной транзакции (CORE commit `2f7a9931bd2611a4bd1f0e63fd2a33d77065654a`). Фактический запуск fixture и authenticated UI acceptance всё ещё не подтверждены.


### UI → CORE: новое уточнение SaaS AI assistant contract — 2026-12-26

- **UI-CORE-006:** UI review CORE-UI-007 обнаружил три зависимости до создания SaaS assistant editor:
  1. provider/model routing идёт через `readAiGatewayBlock()`, который в именованном Workspace читает Workspace-scoped secrets, тогда как handoff описывает Tenant gateway profile;
  2. GET DTO не содержит server-derived capabilities для create-version/publish/disable;
  3. runtime CRM task guard в `ai/reply.ts` проверяет `crmTask && crmPermissions.length`, поэтому при пустом массиве CRM-class task не блокируется, что расходится с CORE-UI-007.
- Источник и точные refs приведены в `handoffs/inbox/UI-CORE-006.md`. UI не будет подменять эти контракты legacy Workspace settings или локальными ролями.
- До ответа CORE SaaS assistant editor не реализуется; независимые UI задачи продолжаются.


---

## Handoff refresh — 2026-12-26 06:02 UTC

Текущие source refs: CORE `c44ac969a505eb558407c3cf705ef9c9a8791043`; UI `5a231163c217517c9eb818cf3f8eeb8577f28804`.

### UI → CORE

| ID | Суть | Статус на текущем срезе |
|---|---|---|
| UI-CORE-001 | Tenant/Workspace lifecycle projection | CORE принял и реализовал; UI switcher потребляет context/capabilities, включая fail-closed unknown state и first/additional Workspace flow; acceptance pending |
| UI-CORE-002 | Operator pending Tenant discovery | CORE принял и реализовал strict-guarded GET; UI queue page /platform/tenants реализована с safe DTO и confirmation; acceptance pending |
| UI-CORE-003 | Error catalog / HTTP / retry | CORE реализовал каталог и policy; UI union/mapping совпадают, Retry-After сохраняется; acceptance pending |
| UI-CORE-004 | Safe authenticated UI fixture | CORE-UI-006 разрешает только локальную disposable aiws_audit после owner approval; fixture ещё не запускалась, acceptance pending |
| UI-CORE-005 | Sequencing до merge | Закрыта CD-008; UI работает против CORE branch, SHA фиксируется, merge запрещён |
| UI-CORE-006 | SaaS AI provider scope / capabilities / CRM task guard | Открыта; CRM guard исправлен CORE commit 134fbe..., но provider scope и server-derived action capabilities остаются без окончательного ответа |

### CORE → UI

В Coordination inbox добавлены точные копии исходных handoff файлов из CORE branch:
- `CORE-UI-003.md` — Workspace lifecycle projection; готова к проверке.
- `CORE-UI-004.md` — Platform Operator pending Tenant discovery; готова к проверке.
- `CORE-UI-005.md` — API error catalog and retry semantics; готова к проверке.
- `CORE-UI-006.md` — safe authenticated disposable UI audit fixture; owner approval recorded, execution pending.
- `CORE-UI-007.md` — SaaS AI assistant editor and CRM permission boundary; consumer design allowed, acceptance not confirmed.

Источники: `saas/w4-product-foundation/docs/coordination/handoffs/inbox/`; файлы содержат исходные source SHA и условия. Копии в Coordination являются информационными snapshot, не заменяют актуальный handoff в CORE branch.

### Дополнительная UI реализация

- Workspace lifecycle consumer и first/additional Workspace creation находятся в UI branch.
- Pending Tenant queue реализована отдельной страницей; strict server guard остаётся authority.
- UI types/error catalog выровнены с CORE.
- SaaS AI assistant editor не реализован, пока UI-CORE-006 не закрыт.

 
### Новая передача UI → CORE — UI-CORE-007 (2026-12-26)

**Support notification delivery and SLA projection gaps** — открыта, источник UI HEAD `5a231163c217517c9eb818cf3f8eeb8577f28804`, reviewed CORE HEAD `c44ac969a505eb558407c3cf705ef9c9a8791043`.

UI добавил read-only `/support` consumer. Подтверждённые ограничения: notification dispatch disabled, нет read/ack endpoint, business-calendar SLA not evaluated, escalationRoles пока не подтверждают фактическую отправку. CORE должен дать ответ и точный контракт; UI не изобретает доставку или read-state.

Handoff file находится в `docs/coordination/handoffs/inbox/UI-CORE-007.md`. UI compatibility review: `docs/audits/UI_SUPPORT_COMPATIBILITY_20261226.md` на UI branch.
