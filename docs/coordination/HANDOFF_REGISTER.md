> **ВНИМАНИЕ — исторические ссылки:** этот реестр содержит handoffs и решения, созданные во время прежней модели постоянных веток. Названия `saas/w4-product-foundation`, `UI-frontend`, `core/STORAGE-001`, `design/UI-BASELINE-001` в старых строках — исторические источники, не действующие checkout targets. Текущие refs, SHA и правила работы определяются только [LIVE_BRANCH_REGISTRY.md](LIVE_BRANCH_REGISTRY.md); при расхождении старую запись читать как историю.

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


---

## Актуализация 2026-12-26 13:52 +07:00 — контрольный срез CORE/UI

### Подтверждённые refs

| Ветка | HEAD SHA | Примечание |
|---|---|---|
| `main` | `749a4048ad5149a409767a757aa6336c1cc1f78d` | Без изменений в этой актуализации |
| `saas/w4-product-foundation` (CORE) | `b3e8d66640937902cd3a6358d665f4b0d7789c37` | Последний commit: `docs(core): close CORE-owned CI test corrections in UI handoff` |
| `UI-frontend` (UI) | `79ed1c943abc68c0304db412d5cae6953388e46b` | Последний commit: `docs(ui): note latest CORE handoff and unchanged Support contract` |
| `Coordination` до текущих записей | `0c8ce5c840317c3544f5dad16ff59eee4ed669ca` | Дальше изменяется только документация Coordination |

### Git divergence — точный compare на текущем срезе

| Сравнение | Ahead | Behind | Merge base | Файлов в compare |
|---|---:|---:|---|---:|
| CORE относительно `main` | 908 | 305 | `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51` | 203 |
| UI относительно `main` | 183 | 16 | `5adcc7090e6a0f963cb397783fe535b463f42b52` | 74 |
| UI относительно CORE | 472 | 908 | `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51` | 207 |

Все три сравнения показывают `diverged`. Ahead/behind — счётчики коммитов. Это не процент готовности и не рекомендация к merge/rebase. Решение CD-008 остаётся действующим: UI проверяется против CORE branch с фиксацией SHA; слияния не выполняются.

### Существенные новые изменения после предыдущего среза

**CORE:**
- Закрыл ранее найденный CRM guard mismatch: CRM-class задачи теперь fail-closed независимо от пустого/непустого `crmPermissions`; отказ происходит до чтения knowledge sources и вызова AI provider. Есть отдельные security tests.
- Добавил в `GET /api/saas/product-blocks/ai` server-derived capability projection: `canCreateAssistant`, а для каждого assistant — `canCreateVersion`, `canPublish`, `canDisable`. Сырые owner IDs не сериализуются; mutation endpoints повторно проверяют полномочия.
- Provider/model catalog остаётся Workspace-scoped через текущий gateway credentials path; authoritative Tenant-scoped provider catalog и safe projection не подтверждены.
- Добавлены handoffs CORE-UI-008 и CORE-UI-009. Точный текст источника скопирован в Coordination inbox отдельными файлами.
- CORE HEAD `b3e8d66...` содержит последующие test/documentation corrections. W4 implementation status по-прежнему говорит: implementation in progress, not production-ready, not approved for merge; no tests after latest implementation commits по инструкции в CORE status.

**UI:**
- UI продолжил Support: локальный поиск и фильтр статуса; добавлена форма создания тикета через подтверждённый `POST /api/saas/product-blocks/support`. Сервер сам определяет Tenant/Workspace/requester; UI не передаёт эти ID. После успеха UI обновляет GET projection.
- Для неоднозначного результата POST (network/5xx/invalid success) UI предупреждает, что тикет мог сохраниться, и не повторяет mutation автоматически — idempotency key в контракте не подтверждён.
- Коммиты текущего UI HEAD после предыдущего среза включают Support ticket creation/filter, проверки совместимости и обновление документации. Support notification delivery/read-ack остаётся отдельной нерешённой зависимостью.
- SaaS AI assistant editor пока не реализован: новые capability flags можно использовать как UI guidance, но provider-scope остаётся блокирующим; CRM-class tasks должны оставаться disabled/unavailable.

### Новые/обновлённые handoffs

| ID | Направление | Текущий статус | Что требуется |
|---|---|---|---|
| UI-CORE-001 | UI → CORE | Реализация CORE/UI присутствует; acceptance pending | Проверить lifecycle consumer на точных HEAD |
| UI-CORE-002 | UI → CORE | Operator-only pending Tenant GET и UI queue реализованы; acceptance pending | Проверить авторизацию, pagination и authenticated flow |
| UI-CORE-003 | UI → CORE | Каталог ошибок и Retry-After policy реализованы; UI adapter сохраняет Retry-After | Проверить текущий CI и 401/403/409/429/5xx поведение |
| UI-CORE-004 | UI → CORE | Fixture grant/audit приведены к одной транзакции; запуск не подтверждён | Только локальная disposable `aiws_audit`, safety gates и cleanup evidence |
| UI-CORE-005 | UI → CORE | Закрыта решением владельца CD-008 | Не merge/rebase; фиксировать SHA |
| UI-CORE-006 | UI → CORE | Частично разрешена: CRM guard исправлен, capability projection добавлена; provider scope открыт | Tenant-scoped provider source/projection и повторный UI review |
| UI-CORE-007 | UI → CORE | Support delivery/read-ack/SLA/escalation остаётся открытым | CORE должен определить delivery, recipient read/ack, business-calendar SLA и escalation semantics |
| CORE-UI-008 | CORE → UI | Готова к UI action; ожидает test-only expectation correction | HTTP 500 → `internal_error`; HTTP 503 и network rejection → `unavailable`; не менять runtime mapping |
| CORE-UI-009 | CORE → UI | Capability projection готова к consumption; provider scope blocked | UI может потреблять capability flags как guidance; не выводить Tenant provider scope и не включать CRM controls |

CORE-UI-008 затрагивает тест `web/tests/rest-adapter.test.ts`, а не runtime. В рамках текущего чата тесты не изменялись: отдельное разрешение на изменение тестов отсутствует. Ошибка/несоответствие остаётся открытым до действия UI владельца и успешного повторного CI.

### PR и проверки

- PR #127 остаётся Open / Draft / Unmerged, target `main`; актуальный head — CORE `b3e8d666...`. Это не merge и не acceptance.
- PR #130 — Closed / Draft / not merged, target CORE; его нельзя считать интеграцией UI в CORE.
- CORE checks на точном HEAD `b3e8d666...`: новые workflow runs `51911645319` (TC/TX PG16/PG17), `51911645298` (provisioning/static guards), `51911645289` (ephemeral suite), `51911645327` (CI/e2e/entitlement), `51911645343` (drift PG16/PG17), `51911645359` (phase0), `51911645346` (provider recovery) — на момент проверки queued; UI-audit companion `51911645386` skipped. Ни один queued не является PASS; skipped не является PASS.
- UI check на точном HEAD `79ed1c943...`: `UI type, lint, unit and build acceptance`, run `51911661193`, queued. Более ранний полный Vitest run `51911370589` на code SHA `34e0a25...` завершился FAILURE только на stale HTTP 500 fallback expectation; TypeScript, ESLint, focused Workspace tests, color-token checks и production build были PASS в том run. Это не PASS текущего HEAD.
- CORE ранее имел успешный TC/TX run на старом SHA `c44ac969...`, но его нельзя переносить на `b3e8d66...`.

### Открытые блокировки и риски

1. **BL-006 — divergence:** ветки CORE/UI сильно разошлись; merge/rebase/cherry-pick без отдельного плана владельца запрещены.
2. **BL-007 — актуальный CI:** проверки на точных текущих HEAD queued; нет свежего общего acceptance.
3. **BL-008 — SaaS AI assistant editor:** CRM guard и capability projection исправлены/добавлены, но Tenant-scoped provider catalog отсутствует; editor и provider controls не принимать.
4. **BL-009 — TC-0201..TC-0205:** реальный sanitized owner-approved package/mappings не получен; синтетический validator не заменяет Data Owner package.
5. **BL-010 — TC-W4-001/TAC/TM:** shared-environment DDL и runtime provisioning не разрешены; нужны signed digest/change ticket, baseline/backup/restore, DBA/Security approval, dedicated runtime role/DSN/TAC key и отдельная execution authorization.
6. **BL-011 — commercial/monetized AI:** OAD-03/OQ-03-1/OAD-08/OAD-10, canonical accounting, provider-attempt reconciliation и conversion/unknown-outcome policy не закрыты.
7. **BL-012 — Support operations:** notification dispatch disabled; read/ack endpoint не подтверждён; business-calendar SLA deferred; escalationRoles не доказывают dispatch.
8. **BL-013 — UI API error acceptance:** CORE-UI-008 фиксирует mismatch тестового ожидания HTTP 500. Runtime contract не менять; test correction не выполнена в этой актуализации.
9. **BL-004 — fixture:** owner approval в CORE handoff документировано, но фактический запуск disposable fixture и cleanup evidence не подтверждены.

### Следующие шаги

1. Дождаться результатов CORE и UI Actions на точных SHA `b3e8d666...` и `79ed1c943...`; записать run IDs, conclusion и job-level причины.
2. UI обработать CORE-UI-008 только в рамках полномочий своего потока и повторить полный static acceptance; не менять HTTP 500/503 runtime mapping и не отключать тесты.
3. UI подтвердить потребление CORE-UI-009 capability flags; provider controls оставить закрытыми до Tenant-scoped catalog; CRM tasks — disabled.
4. CORE/UI закрыть UI-CORE-001…004 по acceptance evidence, а не только по наличию реализации.
5. CORE ответить на UI-CORE-007 по Support delivery/read-ack/SLA/escalation; UI пока не имитирует уведомления и SLA.
6. Выполнять fixture только в локальной disposable `aiws_audit` при соблюдении всех owner approval/safety gates; если окружение не доступно — оставить pending.
7. Продолжить подготовку внешних TC/Commercial approvals; не выполнять shared DDL, TAC/TM provisioning, route admission, live billing или provider switch без отдельных разрешений.
8. Не сливать PR #127/#130, не менять `main` и не объединять CORE/UI.

### Границы проверки

Проверены refs, последние commit messages, compare inventories, открытые PR, текущие Actions/check-runs, актуальные handoff CORE-UI-008/009, CORE W4 implementation status и UI Support/compatibility reports. Compare inventory использован для полного списка файлов; построчный аудит всех 203 CORE и 74 UI файлов не проводился. Детально проверены релевантные документы и ключевые API/consumer контракты. Непроверенные области не объявляются принятыми.


### Финальная перепроверка движения веток — 2026-12-26 13:53 +07:00

После основного среза CORE и UI добавили по одному документационному коммиту:
- CORE `857578d72bfda69f6b2211c3416e9ab791bf858f` — изменён только `W4_CORE_UI_CONTRACT_RESPONSE_20261226.md` (+70 строк); runtime/test/API files не изменены относительно `b3e8d666...`.
- UI `c87ed7360cdc9baf828ceecd00a868b6ece867ca` — изменён только `UI_SUPPORT_COMPATIBILITY_20261226.md` (+5 строк); Support runtime/UI files не изменены относительно `79ed1c943...`.

Поэтому актуальные branch HEAD на момент финальной проверки:
- main `749a4048ad5149a409767a757aa6336c1cc1f78d`;
- CORE `857578d72bfda69f6b2211c3416e9ab791bf858f`;
- UI `c87ed7360cdc9baf828ceecd00a868b6ece867ca`.

CORE continuation report подтвердил исправления собственных тестовых дефектов CORE (500 fallback, route inventory count, Workspace lifecycle mock), CRM fail-closed и additive assistant capability projection. Это подтверждает наличие исправлений/документации, но не прохождение новых CI: проверки остаются привязаны к предыдущим code HEAD и queued на момент контрольного запроса. Для CORE TC/TX run `51911645319` остаётся queued на `b3e8d666...`; для UI static acceptance run `51911661193` остаётся queued на `79ed1c943...`. Оба последующих коммита — docs-only, но это не превращает queued в PASS.

CORE-UI-006 обновлён в источнике: owner approval на локальную disposable fixture документировано как полученное. Это снимает только approval gate; обязательны `AIWS_TEST_FIXTURE_OWNER_APPROVED=1`, `AIWS_TEST_FIXTURE_ENABLED=1`, PostgreSQL, localhost для DB/app и database name ровно `aiws_audit`. Fixture фактически не запускалась, authenticated acceptance и cleanup evidence отсутствуют. Никаких CI/shared/remote/staging/production запусков не разрешено.

**Копия CORE-UI-006 в Coordination обновлена до актуального source blob.** Новые CORE-UI-008 и CORE-UI-009 также сохранены в inbox как точные копии CORE source. UI Support compatibility report подтверждает, что Support API route/contract не менялись в последних CORE commits; ticket create UI остаётся consumer уже подтверждённого POST contract, но не authenticated acceptance. UI-CORE-007 по notification delivery/read-ack/SLA/escalation остаётся открытым.


## Новый порядок handoff после merge — 2026-12-26

Все старые handoff IDs и ответы остаются историей. Перед повторным открытием каждый ID нужно перепроверить на актуальном main и пометить ACTIVE / SUPERSEDED / CLOSED с основанием. Нельзя автоматически считать старый запрос открытым или выполненным только по тексту прежнего отчёта.

**Текущие стартовые work packages для постановки:**
- G0-001 — проверить завершение CI на main exact SHA `0be84292106b04046bd8529abe0de197321bc96d` (run 51958690704) и зафиксировать jobs.
- ARCH-001 — подготовить P0-E Storage ADR и перечень owner choices; без runtime изменений.
- API-001 — актуализировать API/DTO/error/idempotency/retry consumer matrix на текущем main; отдельно перепроверить CORE-UI-008/009 и UI-CORE-007.
- SEC-001 — после архитектурных решений подготовить route × principal × Tenant/Workspace × permission matrix; не заявлять runtime acceptance до тестов.

Это очередь подготовки заданий, а не утверждение, что исполнители уже назначены или работы начаты. Каждое задание получает owner/agent, точный SHA, acceptance и approvals до старта.


## Новая подготовительная волна STORAGE-001 / UI-BASELINE-001 — 2026-12-26

| Task ID | Направление | Ветка | Назначение | Статус |
|---|---|---|---|---|
| STORAGE-001 | CORE | `core/STORAGE-001` | Read-only архитектурный анализ Storage, durability, concurrency, recovery и Tenant/Workspace ownership; подготовка ADR/handoff | Подготовлена к выполнению; результат не представлен |
| UI-BASELINE-001 | DESIGN | `design/UI-BASELINE-001` | Read-only аудит UI, маршрутов, реальных API consumers, UX/accessibility и backlog | Подготовлена к выполнению; результат не представлен |

**Проверенная база:** обе task branches совпадают с `main@338685f285629ebe1a45ffdf2e6877d0f839a65e` (compare status `identical`, ahead 0 / behind 0). До fast-forward ветки отставали от main на 6 коммитов и не имели собственных коммитов; обновлены fast-forward без force с expected SHA.

**Обязательные инструкции:** `AGENT_MANDATORY_GATE.md`, `MASTER_DEVELOPMENT_ROADMAP.md`, `PROMPT_CORE_STORAGE_001.md`, `PROMPT_DESIGN_UI_BASELINE_001.md`. Оба задания — discovery/architecture only; никаких изменений продуктового кода, тестов, CI, конфигурации, инфраструктуры, миграций или merge.

**Условие завершения:** каждый агент создаёт отдельный handoff в своей task branch, указывает exact base/inspected SHA, evidence, риски, открытые owner decisions, зависимости, roadmap stages/gates и acceptance proposal. Coordinator после получения результатов обновляет сводные реестры. Наличие подготовленной ветки не означает, что агент уже запущен или принял задание.


---

## Storage и UI baseline — review wave 2026-12-26

Все четыре handoff сохранены как постоянные копии в этой ветке Coordination. Исходные task branches содержали ровно по одному коммиту с соответствующим handoff-файлом поверх `main@338685f285629ebe1a45ffdf2e6877d0f839a65e`; продуктовые файлы не менялись.

| Task ID | Направление | Исходная ветка / HEAD | Координационная копия | Статус координатора |
|---|---|---|---|---|
| STORAGE-001 | CORE Storage audit | `core/STORAGE-001` / `cbacf7872fe10ba82bc70a31e2894c20f6ccdf89` | `handoffs/inbox/CORE-STORAGE-001.md` | Принят как аналитический handoff; findings перенесены в STORAGE-002 ADR. Не runtime acceptance. |
| UI-BASELINE-001 | UI baseline audit | `design/UI-BASELINE-001` / `ca1830737459c671991fdf30ab9635d7c923b432` | `handoffs/inbox/DESIGN-UI-BASELINE-001.md` | Принят как аналитический handoff; базовые пробелы уточнены UI-SCENARIO-MAP-001. Не browser acceptance. |
| STORAGE-002 | CORE Storage ADR/data map/plan | `core/STORAGE-002` / `eead4713d5b709360f3260a27738d7f6b8a5dd14` | `handoffs/inbox/CORE-STORAGE-002.md` | Принят к owner/coordinator review как design proposal; реализация NOT AUTHORIZED. |
| UI-SCENARIO-MAP-001 | UI SaaS journeys/API consumers | `design/UI-SCENARIO-MAP-001` / `5a357676bf996b8ac685216b2b74e5d9a2e86cfd` | `handoffs/inbox/DESIGN-UI-SCENARIO-MAP-001.md` | Принят как аналитический handoff; SaaS UI admission остаётся NO-GO до P0 gates. |

Постоянные сводные документы:
- Owner choices: `decisions/OWNER-STORAGE-DECISIONS-001.md`.
- Storage ADR и план: `architecture/ADR-STORAGE-002.md`.
- Owner choices также добавлены в `DECISIONS.md`; актуальные gates/очередность — в `PROJECT_NEXT_STEPS.md` и `BLOCKERS.md`.

**Граница приёмки:** coordinator acceptance означает, что отчёт получен, проверен на соответствие scope и сохранён. Это не означает owner approval всех технических рекомендаций, прохождение runtime tests, SaaS readiness или разрешение на реализацию.

## Live repository audit refresh — 2026-12-26 22:56 +07:00

## Main → Coordination handoff reconciliation

Four Storage/UI discovery handoffs already registered remain accepted as analytical deliverables only. Seven later reports from main@338685f285629ebe1a45ffdf2e6877d0f839a65e are copied byte-for-byte into this Coordination inbox by the current audit commit:

| Handoff | Disposition |
|---|---|
| CORE-COMPREHENSIVE-REVIEW.md | Historical read-only review; findings remain relevant subject to current-main revalidation |
| CORE-CROSS-REVIEW-UI-P0-RESULT.md | Accept with gaps; transfer readiness NO-GO |
| CORE-INVENTORY-REVIEW-RESULT-20261226.md | Inventory PASS WITH GAPS; MIGRATION_REGISTER NOT READY; no package ready to migrate |
| CORE-P0-PACKAGE-DECOMPOSITION-RESULT.md | Analytical decomposition; no implementation/transfer approval |
| CORE-STORAGE-ARCHITECTURE-DECISION.md | Historical technical proposal; superseded where it conflicts with OSD-001..005 and ADR-STORAGE-002 |
| CORE-UI-010.md | Support consumer design boundary; notification delivery/read-ack/business-calendar SLA remain blocked |
| UI-COMPREHENSIVE-REVIEW.md | Historical read-only UI review; no authenticated SaaS acceptance |

Copies improve discoverability; they do not represent fresh runtime tests or owner acceptance. Each report's original SHA/ref and scope remain inside its text.
## Новые входящие результаты — 2026-12-27

| ID | Отправитель → получатель | Содержание | Дата | Статус | Источник |
|---|---|---|---|---|---|
| CORE-P0-REPORT-20261227 | CORE → Coordinator | Повторное подтверждение AUDIT-008/009; общий Tenant context/Store default root cause; подготовка системной P0-декомпозиции без кода | 2026-12-27 | Получен; требуется финальный detailed preparation handoff | `handoffs/inbox/CORE-P0-REPORT-20261227.md` |
| DESIGN-UI-BASELINE-20261227 | DESIGN → Coordinator | UI baseline на main@a3126226; сохранить App Shell; P0 UI gaps и зависимости от CORE | 2026-12-27 | Получен; требуется точная декомпозиция UI-002/003 | `handoffs/inbox/DESIGN-UI-BASELINE-20261227.md` |

Оба отчёта являются аналитическими handoffs, не реализацией и не owner acceptance. Код, тесты, workflow, БД и ветки в рамках этих двух отчётов не менялись; новые browser tests не запускались. Стартовые refs и evidence приведены в соответствующих файлах. Сводные реестры обновляет координатор; агенты не редактируют этот файл напрямую.


---

## New handoffs — 2026-12-27

| ID | Отправитель → получатель | Содержание | Дата | Статус | Источник |
|---|---|---|---|---|---|
| CORE-P0-TI-DECOMP-002 | CORE → Coordinator | Detailed Tenant/Workspace isolation decomposition; read-only analysis, P0-TI-00 next | 2026-12-27 | Reviewed; next action owner-approved read-only P0-TI-00 | `handoffs/inbox/CORE-P0-TENANT-ISOLATION-DETAILED-DECOMPOSITION-002.md` |
| DESIGN-UI-002-003-READINESS | DESIGN → Coordinator | UI-002/UI-003 readiness and browser acceptance plan | 2026-12-27 | Reviewed; UI-002 implementation approved narrowly, UI-003 diagnostic-only | `handoffs/inbox/DESIGN-UI-002-003-READINESS-20261227.md` |
| OWNER-DECISION-CORE-DESIGN-20261227 | Coordinator → CORE + DESIGN | Owner-approved scope, execution order, prompts and hard safety gates | 2026-12-27 | Active instruction; see linked decision document | `OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md` |


---

## Owner-approved task handoffs — 2026-12-27

| Workstream | Handoff | Result | Coordinator status |
|---|---|---|---|
| CORE / P0-TI-00 | `handoffs/inbox/CORE-P0-TI-00-READONLY-ANALYSIS-20261227.md` | PARTIAL / BLOCKED. Existing run-003 runtime evidence reviewed; source-level boundary analysis and candidate inventory prepared. Fresh ALS identity/runtime trace, duplicate-module proof and exhaustive AST Store call graph NOT RUN. Written disposable PG fixture plan only; no DB touched. | Received; not accepted as complete. Requires separate owner approval for the two bounded diagnostics. |
| DESIGN / UI-002 | `handoffs/inbox/DESIGN-UI-002-IMPLEMENTATION-PR137-20261227.md` | Implementation delivered in PR #137; exact base main SHA; two allowed files; CI + PG16/17 workflows PASS. Dedicated `e2e:shell` and manual Tab/Shift+Tab/Enter acceptance NOT RUN. | Scope review PASS; final acceptance BLOCKED on browser evidence. No merge. |

PR #137: https://github.com/avsuglobov/Var3-Qwen/pull/137 — OPEN / NOT MERGED, head `0e71e0043be5fb44dbb783eb56d782a3016d8570`.
PR #136: https://github.com/avsuglobov/Var3-Qwen/pull/136 — OPEN / NOT MERGED; audit evidence for AUDIT-008/009 remains relevant.

No product implementation, database, migration, CI configuration, infrastructure, merge or deployment action was performed by the coordinator during this refresh.


## ChatGPT coordinator review — 2026-12-27

| ID | Отправитель → получатель | Содержание | Дата | Статус | Источник |
|---|---|---|---|---|---|
| COORDINATOR-CHATGPT-REVIEW-20261227 | ChatGPT Coordinator → Owner | Live inventory branches/PR/CI, UI-002 scope review, CORE P0-TI-00/AST-STORE-01 status, governance gap and execution-environment limits | 2026-12-27 | Read-only review completed; PR #137 browser acceptance and CORE runtime/AST evidence remain blocked; no product changes | `handoffs/inbox/COORDINATOR-CHATGPT-REPO-REVIEW-20261227.md` |


---

## Актуализация launch-readiness handoffs — 2026-12-27

| Handoff / PR | Направление | Актуальный статус на проверенных refs | Следующее действие |
|---|---|---|---|
| `CORE-P0-TI-00-BLOCKED-READONLY-HANDOFF-20261227.md` | CORE | BLOCKED / PARTIAL; AST-STORE-01 и RT-ALS-01 не выполнены; fixture plan paper-only | CORE продолжает только разрешённый read-only scope; runtime/DB/test execution требует отдельного owner approval |
| `CORE-P0-TI-00-AST-STORE-01-PARTIAL-REPORT-20261227.md` | CORE | PARTIAL / BLOCKED; поисковый inventory не является AST proof | Не маркировать полный inventory до TypeScript Program + TypeChecker evidence |
| PR #136 | AUDIT | OPEN / NOT MERGED; audit-only, base `main@a3126226...` | Сохранить для owner review; не merge |
| `DESIGN-UI-002-BROWSER-ACCEPTANCE-RETRY-20261227.md` | DESIGN | BLOCKED; evidence относится к старому PR HEAD `0e71e004...` | Повторить browser acceptance на текущем PR #137 HEAD `400b05fc...` |
| PR #137 | DESIGN / UI-002 | OPEN / NOT MERGED; текущий HEAD `400b05fc...` | Проверить только UI-002; без merge/deploy |

Подробный сводный статус и критерии: [SAAS_LAUNCH_READINESS_REGISTER.md](SAAS_LAUNCH_READINESS_REGISTER.md). Текущий порядок действий: [PROJECT_NEXT_STEPS.md](PROJECT_NEXT_STEPS.md). Эта запись не расширяет owner approvals и не разрешает реализацию CORE, runtime/DB execution, merge или deployment.


## Coordinator handoff reconciliation — CORE R4 / DESIGN UI-002 — 2026-12-27

| ID | Отправитель → получатель | Содержание | Дата | Статус | Источник |
|---|---|---|---|---|---|
| CORE-P0-TI-00-AST-COMPLETION-R4-20261227 | CORE → Coordinator | Повторная read-only инвентаризация: 127 API routes, 660 JS/TS files, 153 Store candidates; AST-confirmed callsites 0; TypeChecker graph and runtime trace not executed due environment constraints | 2026-12-27 | Получен; PARTIAL / BLOCKED; static AST completion still pending controlled checkout/compiler environment; no runtime/DB authorization | `handoffs/inbox/CORE-P0-TI-00-AST-COMPLETION-20261227-R4.md` |
| DESIGN-UI-002-PR137-SCOPE-ACCEPTANCE-20261227 | DESIGN → Coordinator | Exact PR #137 HEAD review: keyboard matrix 48/48 PASS; full Shell E2E FAIL on font-face assertion, /team combined assertion and search timeout; workflow scope/security-step coupling documented | 2026-12-27 | Получен; UI-002 automated matrix PASS only; full Shell FAIL; manual acceptance NOT RUN; workflow changes outside approved scope; no code changes | `handoffs/inbox/DESIGN-UI-002-PR137-SCOPE-AND-ACCEPTANCE-REVIEW-20261227.md` |

### Coordinator disposition

- CORE R4 is accepted as an accurate partial handoff, not as completion of P0-TI-00. Next action: arrange controlled exact checkout + TypeScript 5.9.3 for AST-only work. RT-ALS-01 and PostgreSQL remain separately approval-gated.
- DESIGN handoff is accepted as a diagnostic report only. The 48/48 keyboard matrix is not full Shell acceptance or owner acceptance. No extra UI fixes or workflow edits are authorized by this review.
- PR #137 remains OPEN / NOT MERGED at `400b05fc196badbc473d77c95d5341b6069433db`. Its two workflow changes remain outside the approved UI-002 scope. CI run `52108240422` shows Shell E2E failure caused subsequent security R4/R4b/R5 steps to be skipped.
- No product files, tests, workflows, DB, SQL, migrations, deployment, merge or main branch changes were made by the coordinator. Only these coordination registers are updated.


---

## Coordinator handoff reconciliation — CORE R5 / DESIGN CI orchestration — 2026-12-27

| ID | Отправитель → координатор | Содержание | Дата | Статус координатора | Источник |
|---|---|---|---|---|---|
| CORE-P0-TI-00-AST-COMPLETION-R5-20261227 | CORE → Coordinator | Preflight AST completion; exact main baseline checked; TypeScript Program/TypeChecker not run because no controlled checkout and required TypeScript 5.9.3 unavailable | 2026-12-27 | Получен; **BLOCKED**. Не является завершением AST; AUDIT-008/009 остаются OPEN / CRITICAL | `handoffs/inbox/CORE-P0-TI-00-AST-COMPLETION-20261227-R5.md` |
| DESIGN-PR137-CI-WORKFLOW-ORCHESTRATION-REVIEW-20261227 | DESIGN → Coordinator | Read-only workflow review; confirmed Shell E2E failure skips sequential R4/R4b/R5; recommends independent UI/security jobs and narrower push trigger | 2026-12-27 | Получен; **PARTIAL**. Текущие required checks/branch protection не подтверждены; implementation not authorized | `handoffs/inbox/DESIGN-PR137-CI-WORKFLOW-ORCHESTRATION-REVIEW-20261227.md` |

### Coordinator disposition

- CORE R5 is accepted as an accurate environment-blocked report only. AST source files parsed: 0; AST Store callsites UNKNOWN / NOT MEASURED; no call graph generated. Resume requires a clean controlled checkout of exact `main@bf9391cc7f2c772fd0f2587098a0793fb3f18394` and lockfile TypeScript 5.9.3. No runtime or DB authorization is implied.
- DESIGN orchestration review is accepted as diagnostic evidence and proposal only. CI run `52108240422` confirms Shell E2E FAILURE and R4/R4b/R5 SKIPPED. The recommended independent-job design is not approved for implementation.
- PR #137 remains OPEN / NOT MERGED at live head `400b05fc196badbc473d77c95d5341b6069433db`. Its PR description contains stale source/base SHAs; current PR metadata and changed-file comparison were used for this status. Four files differ from main, including two workflow files outside the original UI-002 scope.
- No product files, tests, workflows, config, DB, SQL, migrations, branches, PRs, merge or deployment were changed by the coordinator. Only these coordination registers were updated.


---

## Coordinator handoff reconciliation — CORE R6 missing / DESIGN remediation plan — 2026-12-27

| ID | Отправитель → координатор | Содержание | Дата | Статус координатора | Источник |
|---|---|---|---|---|---|
| CORE-P0-TI-00-AST-COMPLETION-R6-20261227 | CORE → Coordinator | Запрошенное продолжение controlled checkout + TypeScript Program/TypeChecker AST Tenant Isolation analysis | 2026-12-27 | **НЕ ПОЛУЧЕН / NOT FOUND** в live Coordination inbox; R6 completion не подтверждён | Ожидаемый путь: `handoffs/inbox/CORE-P0-TI-00-AST-COMPLETION-20261227-R6.md` |
| DESIGN-PR137-CI-ORCHESTRATION-REMEDIATION-PLAN-20261227 | DESIGN → Coordinator | Read-only remediation proposal: decouple UI Shell E2E and security jobs, restore narrow CI push trigger, remove unreachable Shell step from ui-audit | 2026-12-27 | Получен; **PARTIAL / PROPOSAL ONLY**; implementation not authorized | `handoffs/inbox/DESIGN-PR137-CI-ORCHESTRATION-REMEDIATION-PLAN-20261227.md` |

### Coordinator disposition

- CORE: live inbox contains R4 and R5 but no R6. Latest verified CORE result remains R5 BLOCKED: TypeScript Program/TypeChecker NOT RUN, parsed source files 0, AST Store callsites UNKNOWN / NOT MEASURED. AUDIT-008/009 remain OPEN / CRITICAL; customer-data admission NO-GO. Do not infer completion from the prompt having been issued.
- DESIGN: remediation proposal is accepted as a diagnostic plan only. Its preferred design uses independent `security-e2e` and `ui-shell-e2e` jobs without a dependency edge, preserves fail-closed security behavior, narrows push trigger to main, and removes the unreachable push-only step from ui-audit. Required-check / branch-protection state remains unverified.
- PR #137 is still OPEN / NOT MERGED at live head `400b05fc196badbc473d77c95d5341b6069433db`; live main remains `bf9391cc7f2c772fd0f2587098a0793fb3f18394`. PR branch is diverged from main (12 ahead / 2 behind; merge base `a31262264c97db5b0fa04ea3b80563a5a239b660`). Its description has stale baseline/head metadata; use live API values.
- Latest exact-head CI run `52108240422` remains FAILURE: Shell E2E failed and security R4/R4b/R5 were skipped. Separate UI audit `52108240437` and PG16/PG17 migration `52108240403` runs succeeded. This does not constitute complete UI-002 acceptance.
- No code, tests, workflows, configuration, branch protection, PR, DB, SQL/DDL, migrations, merge or deployment changes were made by the coordinator. Only these coordination registers were refreshed.

---
## Coordinator branch routing note — 2026-12-30

Текущие адресаты для новых рабочих handoffs определяются только live реестром LIVE_BRANCH_REGISTRY.md:

- CORE handoffs, относящиеся к текущей задаче provisioning/PG16/17/Real-HTTP Tenant acceptance, адресовать в существующую ветку core/CORE-FIX-POSTGRES-PROVISIONING-20261230 / PR #172.
- DESIGN handoffs, относящиеся к WorkspaceSwitcher, billing/payment state, SAFE-UI-FIXTURE и UI-002 accessibility, адресовать в существующую ветку design/DESIGN-FINDING2-WS-PAY-20261229 / PR #168.
- PR #171 и #167 закрыты без merge; их изменения консолидированы в #172 и #168 соответственно. Их source refs отсутствуют в текущем live branch inventory и не являются targets.
- Общие реестры Coordination изменяет координатор; агенты публикуют отдельные handoff-файлы. Новые ветки/PR не создавать без отдельного разрешения.

---

## Coordinator refresh — 2026-12-30 after PR #168 merge

Проверено через GitHub API непосредственно перед этим обновлением.

- Product baseline: `main@b93751331bd12a7b7e32db38946447afdaf5383e`. Это обычный merge commit PR #168; его первый parent — предыдущий main `116d888c95e53fb7ef787f8c6164c96ab69cba71`, второй parent — DESIGN head `6c6fe0835319742e2d840636efbeec4d4c44089f`.
- PR #168 `fix(design): consolidate workspace, billing and UI-002 accessibility`: CLOSED / MERGED; merge commit `b93751331bd12a7b7e32db38946447afdaf5383e`.
- PR #172 `CORE: restore fail-closed PostgreSQL provisioning on PG16/17`: CLOSED / MERGED; merge commit `2b4f353168c288c4a045cbc4c2119d3a9000ec23`.
- PR #167 and #171: CLOSED / NOT MERGED; their changes were consolidated into #168 and #172 respectively. Do not reopen or use their source refs as active work targets.
- Branch search returned no refs matching `design/DESIGN-FINDING2-WS-PAY-20261229` or `core/CORE-FIX-POSTGRES-PROVISIONING-20261230`. Treat both merged task branches as deleted/absent; their merged code and history remain in main. Do not recreate them.
- `Coordination` remains present and is the only target for coordination-document updates. No product files or main ref were modified by this documentation refresh.
- Exact pre-merge DESIGN HEAD `6c6fe083...`: CI run #52693437338 SUCCESS (16/16 jobs, including required PostgreSQL PG16/PG17 suites); UI audit run #52693437386 SUCCESS (PG16 and PG17). The UI audit reports still contain accessibility follow-up observations (PG16: 31 critical / 16 important snapshots; PG17: 31 critical / 15 important snapshots); workflow success is not a zero-findings claim.
- Post-merge push workflows on `b937513...` were observed IN_PROGRESS at verification time: CI run #52697274406 and CORE hosted end-to-end run #52697274530. Do not mark post-merge runs PASS until they complete and are checked.
- Active follow-up is documentation/status tracking only. Before any new implementation, re-read live branch inventory, current main and Coordination SHAs, open PRs, and exact-head workflow evidence. No new task branch or PR is authorized by this refresh.


---

### Current handoff disposition

The next required handoff is an **independent external Tenant isolation evidence review** against exact main SHA b93751331bd12a7b7e32db38946447afdaf5383e. Expected output: source/artifact references, coverage matrix for Store/worker/API v1, disposition of all 220 unresolved calls, confirmed gaps, residual risks, and PASS/PARTIAL/FAIL/BLOCKED. No external review report has yet been accepted. Do not mark AUDIT-008/009 closed based only on CI. S2-00 Storage is queued after this review.


---

## Актуальный срез координатора — 2026-12-30 (supersedes all earlier operational snapshots)

**Проверено через GitHub API.** Product baseline: `main@b93751331bd12a7b7e32db38946447afdaf5383e`. Ветка `Coordination` — единственная разрешённая цель для этих документальных обновлений. Live branch inventory содержит только `main` и `Coordination`; открытых PR нет. PR #168 и #172 merged; PR #167 и #171 закрыты без merge, их исходные task refs отсутствуют. Не пересоздавать ветки и PR.

### Подтверждённое post-merge evidence на exact main SHA

- CI run [#52697274406](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52697274406): completed / success; обязательные PostgreSQL suites и quality/build jobs прошли, включая TXCORE PG16/PG17, SaaS schema/foundation/commercial runtime, Tenant lifecycle, SaaS AI credit runtime и migrations.
- CORE hosted E2E run [#52697274530](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52697274530): completed / success. Real-HTTP Tenant acceptance выполнен на PostgreSQL 16 и 17; оба job SUCCESS, каждый подтвердил **72 checks / 0 failures**. Проверены tenant/session/API-key boundaries, fail-closed при недоступности membership DB, cross-tenant direct-ID denial, operator grant boundaries и recovery/restart сценарии. Evidence artifacts: PG16 `18218516915`, PG17 `18218062706`.
- AST Compiler API audit job завершился SUCCESS, но это означает успешное выполнение сканера, а не полное доказательство coverage: в результате остаются **220 unresolved calls**. Метрики сканирования: 610 source files, 3,276 imports, 44,740 calls, 362 Store callsites, 416 Store factory calls, 180 route roots, 53 routes reach Store. Требуется независимая классификация unresolved calls и проверка Store/worker/API v1 coverage.
- UI audit до merge завершился SUCCESS на PG16/PG17, но отчёты содержат accessibility follow-up findings (PG16: 31 critical / 16 important snapshots; PG17: 31 critical / 15 important snapshots). Не трактовать workflow SUCCESS как нулевые findings или завершённую ручную accessibility приёмку.

### Текущие решения и очередь

1. **Tenant isolation evidence — PENDING INDEPENDENT EXTERNAL REVIEW.** Внешний ИИ проверяет точный main SHA, AST artifact, real-HTTP PG16/PG17 artifacts и полноту coverage. Он должен классифицировать 220 unresolved calls, выявить пробелы Store/worker/API v1, отделить доказанное от предположений и выдать PASS / PARTIAL / FAIL / BLOCKED с конкретными ссылками. До принятия отчёта координатором AUDIT-008/009 не закрывать.
2. **Customer-data admission — NO-GO pending independent review and owner decision.** Успешные real-HTTP тесты — сильное evidence, но не автоматическое разрешение на реальные клиентские данные.
3. **Storage:** следующий архитектурно-инженерный пакет после review — S2-00 inventory / contract freeze; затем отдельный S2-01 durable async mutation contract. Не объединять этапы и не начинать реализацию без отдельного owner approval.
4. **Other readiness:** отдельно продолжить authenticated UI journey acceptance, accessibility follow-up, Data Owner mappings TC-0201…TC-0205 and TAC/TM approvals, backup/PITR restore, DR, monitoring, incident response, RPO/RTO, retention, object storage/key custody и legal/privacy review.
5. Не менять `main`, не создавать task branches/PR, не выполнять DB/production actions и не менять route admission без отдельного явного разрешения владельца.



## Independent Tenant isolation review — 2026-12-30 (supersedes earlier review status)

External review result: **PARTIAL**. Real-HTTP Tenant acceptance remains PASS (72/72 on PG16 and PG17), but AUDIT-008/009 remain OPEN and customer-data admission remains NO-GO.

The AST artifact is now downloaded and available to the coordinator: workflow run #52697274530, artifact `core-ast-b93751331bd12a7b7e32db38946447afdaf5383e`, artifact ID `18218926717`, 921,148 bytes. It contains summary, call/import graphs, route-store reachability, source inventory, Store callsites and Store factories. Summary: 610 source files, 3,276 imports, 0 unresolved imports, 44,740 calls, 220 unresolved calls, 362 Store callsites, 416 Store factory calls, 180 route roots, 53 routes reaching Store; diagnostics=0.

Initial coordinator triage: 160/220 unresolved edges originate in tests and 60/220 in non-test source. Non-test edges include production modules/routes adjacent to tenant-sensitive boundaries, including `lib/server/api-keys.ts`, `lib/server/search/index.ts`, `lib/server/storage/postgres.ts`, AI provider/mail/Telegram paths, workspace routes/switch, payment webhook and SaaS product-block route. This is preliminary file-level triage, not a completed semantic classification; do not dismiss unresolved edges wholesale.

External review flags remaining acceptance gaps for workers/schedulers, AI knowledge isolation, CRM triggers, outbound event consumers, public routes, API-level cross-tenant search and non-Postgres driver fallback. These are unverified paths, not proven vulnerabilities.

### Updated next actions
1. Coordinator/engineering: classify all 60 non-test unresolved edges first, then remaining 160 test edges; link each to source/callsite and record whether tenant-sensitive, dynamically imported, callback/injected dependency, framework/library or analyzer limitation.
2. Add adversarial acceptance for worker context switching, AI knowledge isolation, CRM trigger boundaries and outbound event delivery; include public routes and API search where relevant.
3. Reassess AUDIT-008/009 only after evidence is attached and independently reviewed. Customer-data admission remains NO-GO until explicit owner decision.


## Tenant isolation remediation branch — 2026-12-30

- **Work branch:** `core/CORE-TENANT-ISOLATION-REGRESSION-20261230` (created directly from `main` at `b93751331bd12a7b7e32db38946447afdaf5383e`; initial branch HEAD verified at that SHA).
- **GitHub task:** [Issue #174 — Tenant isolation regression suite for F-01/F-02/F-03](https://github.com/avsuglobov/Var3-Qwen/issues/174).
- **Scope:** fix confirmed findings F-01 (worker lifecycle fence), F-02 (File/SQLite storage boundary / fail-closed Tenant runtime), and F-03 (public Widget AI usage attribution), with mandatory production-level regression tests. Also add adversarial coverage for public routes, API search, asynchronous outbound delivery, CRM/STT boundaries, and concurrent/restarted worker execution where supported by the real harness.
- **Required evidence:** deterministic tests against production code and PostgreSQL/HTTP boundaries; run relevant unit/type/lint checks and PG16/PG17 acceptance; record exact commit SHA, CI run URLs, test results, and remaining gaps. No mock may bypass the authorization boundary.
- **Guardrails:** work only in the named branch; no additional branch/PR, no force-push, no merge, and no changes to `main`. Do not mark AUDIT-008/009 resolved and do not lift customer-data admission NO-GO until fixes and independent evidence are reviewed.
- **Execution status:** task published in Issue #174 and GitHub Copilot was explicitly pinged; implementation/CI completion is **not yet verified**. Branch was still at its base SHA when last checked.
