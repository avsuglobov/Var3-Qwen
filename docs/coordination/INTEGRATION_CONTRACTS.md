# Реестр интеграционных контрактов CORE ↔ UI

**Правило:** сюда попадают только контракты, которые подтверждены конкретным источником. Предложения и запросы хранятся отдельно и не считаются согласованным API.

## Статусы контракта

- **Кандидат** — найден в рабочей ветке, но ещё не согласован для интеграции.
- **Согласован для разработки** — обе стороны подтвердили семантику и формат.
- **Доступен в целевой ветке** — контракт присутствует в явно разрешённой ветке, откуда его можно использовать.
- **Проверен** — есть успешная проверка на указанном SHA.
- **Изменён** — контракт обновлён; потребители должны повторно проверить совместимость.
- **Устарел** — больше не использовать.

## Реестр

| ID | Контракт / область | Источник и SHA | Статус | Потребитель / примечание |
|---|---|---|---|---|
| IC-001 | Workspace list/switch/create и first-workspace lifecycle | CORE branch; точный HEAD перепроверить перед использованием | Кандидат | UI должен использовать только серверный контекст; жизненный цикл без Workspace требует явного состояния |
| IC-002 | Tenant registration и Platform activation | Документы W-4 и UI handoff; PR #127 Draft на последнем owner-срезе 2026-12-25 | Кандидат / требует проверки свежести | Не считать доступным в main только по наличию в Draft branch |
| IC-003 | SaaS AI product-block read contract | UI-ветка: `docs/audits/UI_W4_CORE_REQUESTS_20261226.md`; CORE SHA в документе `f52d74bc3d7ed088dbb74e17dba83722e16c8915` | Требует ответа CORE | Потребитель просит подтвердить lifecycle projection, safe DTO и семантику ошибок |
| IC-004 | API error-code contract | UI-ветка: `docs/audits/UI_W4_CORE_REQUESTS_20261226.md` | Требует ответа CORE | Не добавлять неизвестные коды в UI до публикации точного списка и HTTP/retry semantics |
| IC-005 | UI audit fixture / authenticated test identity | UI-ветка: `docs/audits/UI_W4_CORE_REQUESTS_20261226.md` | Заблокирован / решение CORE и владельца | Не создавать Tenant/Workspace/User прямым SQL и не обходить authorization ради аудита |
| IC-006 | Support notifications, imports, AI and commercial projections | UI handoff register в UI-ветке | Кандидаты, каждый требует свежей проверки | Не объявлять готовыми только на основании backlog |
| IC-007 | SaaS AI assistant provider routing, action capabilities и CRM task enforcement | CORE-UI-007 на CORE `d37405d...`; UI review на CORE HEAD `c44ac969a505eb558407c3cf705ef9c9a8791043` | Требует ответа CORE / runtime mismatch обнаружен | Не подключать editor, пока provider scope и unconditional CRM task guard не подтверждены |

## Текущие запросы UI → CORE (26.12.2026)

В UI-ветке найден документ `docs/audits/UI_W4_CORE_REQUESTS_20261226.md`, который содержит пять запросов:
1. Серверный Tenant/Workspace lifecycle projection и capabilities в GET-контракте.
2. Operator-authorized discovery/list endpoint для pending Tenants.
3. Уточнение экспортируемого `ApiErrorCode`, HTTP mapping и retry semantics.
4. Разрешённый fixture для аутентифицированного UI audit без прямого SQL создания фиктивных идентичностей.
5. Уточнение sequencing для UI-интеграции с activation API при запрете слияния в main.

Это запросы, а не утверждённые изменения CORE. CORE должен дать ответ по каждому пункту и сослаться на точные файлы/SHA.

## Обязательные поля при добавлении контракта

- ID и название;
- направление producer → consumer;
- метод и путь (если API);
- схема запроса/ответа и допустимые enum;
- семантика авторизации и tenant scope;
- ошибки, retry и идемпотентность;
- источник, ветка и commit SHA;
- статус и дата последней проверки;
- список потребителей и влияние изменения.

Нельзя заменять точный контракт иллюстративным JSON или предположением из UI.


---

## Обновление статусов контрактов — 2026-12-26

Проверка выполнена по CORE HEAD `5dfb398007b6c45c5b42d846f332e6e38922540d` и UI HEAD `e2e263af4186d91f24e5f63e0313a8580fefc252`.

| ID | Область | Новое evidence | Актуальный статус |
|---|---|---|---|
| IC-001 | Workspace list / lifecycle projection | CORE `web/app/api/workspaces/route.ts` добавляет `context`; lifecycle resolver и тест `tenant-lifecycle-projection.test.ts` | Реализовано в CORE branch; ожидает CI/совместимой проверки |
| IC-002 | Platform Operator pending Tenant discovery | CORE `GET /api/platform/tenants/pending`, strict operator guard, paging/query/cursor validation; route test | Реализовано в CORE branch; ожидает CI/совместимой проверки |
| IC-003 | Public API error catalog / HTTP mapping | CORE `web/lib/api/types.ts`, `web/lib/api/error-catalog.ts`; UI commits `4a87702`, `7438213`, `c70ed40`, `e2e263a` | Типы и HTTP mapping выравниваются; retry semantics по каждому endpoint отдельно не подтверждены |
| IC-004 | Authenticated UI audit fixture | CORE `web/scripts/ui-audit-fixture.mjs`; HTTP lifecycle для Tenant/Workspace, локальная disposable DB, SQL только для synthetic Platform Operator grant | Реализация fixture есть; запуск и authenticated UI acceptance не подтверждены |
| IC-005 | UI integration target до merge PR #127 | Решение владельца CD-008 | Согласовано для branch-level разработки против CORE с обязательной фиксацией SHA; merge не разрешён |

**Граница доступности:** перечисленные контракты присутствуют в CORE branch, а не в `main`. Они пригодны для разработки/проверки только в рамках принятого CD-008 и при фиксации точного SHA. Это не означает, что они доступны в production или общей среде.

**Ошибка/повторы:** наличие общего HTTP status map не является полной retry policy. Автоматический повтор mutation после неоднозначного ответа не разрешать без endpoint-specific idempotency/retry semantics.


### Дополнение по retry policy и UI lifecycle consumer

После предыдущей записи CORE опубликовал `docs/waves/w-4-saas-product-foundation/W4_API_ERROR_CATALOG_AND_RETRY_POLICY.md` (commit `b11eea7c91ca829ee286c15964923e1093f76efe`), добавил Retry-After parser и тест его семантики (коммиты `61f181e`, `fc1c845`, `e2d76bd`). UI добавил потребление lifecycle/capability в `workspace-switcher.tsx` (commit `cecf086f1874aa925457d5cf2b186548e2483382`) и обработку ambiguous Tenant context (commit `e6ea7337514ab21d17eb4487c57e777c26725a6f`).

**IC-003:** теперь есть отдельный CORE документ каталога ошибок/retry и технический parser; статус повышен до «контракт документирован и код добавлен, ожидает проверки на актуальном HEAD и сверки UI consumer». Не считать полностью проверенным до завершения CI и подтверждения, что UI соблюдает endpoint-specific retry guidance.

**IC-001:** UI consumer Workspace switcher уже использует серверный lifecycle/capability projection; ожидает статической и интеграционной проверки на точных актуальных SHA.


### Последние consumer/fixture изменения

- CORE HEAD `2f7a9931bd2611a4bd1f0e63fd2a33d77065654a`: fixture grant и audit теперь выполняются в одной транзакции (`web/scripts/ui-audit-fixture.mjs`).
- UI HEAD `7c2a2647c3c5bf2a8c88316c485895455b596ea7`: REST adapter сохраняет server-provided Retry-After guidance (`web/lib/api/rest-adapter.ts`).

Эти изменения улучшают согласованность UI-CORE-003/004, но не закрывают их acceptance до успешных проверок на точных SHA и фактического запуска fixture в disposable local environment.


### UI-CORE-006 — SaaS AI assistant editor dependencies

- **Provider scope:** SaaS assistant routing passes `preferredProviderId/preferredModel` into gateway, which resolves against `readAiGatewayBlock().providers`. CORE `readAiGatewayBlock()` reads `readCredentials().aiGateway`; in a named Workspace this comes from `.data/secrets-ws/<workspaceId>.json`. This is Workspace-scoped, not a separately verified Tenant-scoped provider catalog. CORE must clarify the authoritative scope and expose a safe provider projection if required.
- **Action capabilities:** GET `/api/saas/product-blocks/ai` returns assistants, knowledgeSources and role-filtered assistantVersions, but no server-derived `canCreateVersion/canPublish/canDisable` projection. UI must not infer Tenant authority from legacy Workspace roles.
- **CRM task guard:** CORE-UI-007 says CRM-class tasks are forbidden until a Tenant-scoped grant registry exists. The reviewed runtime condition is `if (crmTask && crmPermissions.length)`; an empty reference array does not trigger this guard. This is a contract/security mismatch, not a UI-only state.
- **Status:** UI-CORE-006 is open. Do not expose CRM tasks or assume Workspace provider profiles are Tenant grants. Recheck exact CORE SHA after the response.


---

## Контрактная актуализация — 2026-12-26 06:02 UTC

Проверенные refs: CORE `c44ac969a505eb558407c3cf705ef9c9a8791043`; UI `5a231163c217517c9eb818cf3f8eeb8577f28804`.

| ID | Контракт | Текущее состояние | Остаток |
|---|---|---|---|
| IC-001 | Workspace/Tenant lifecycle projection | CORE-UI-003 опубликован; GET /api/workspaces additive context/capabilities; UI switcher и create flows потребляют projection | CI и branch-level acceptance на текущих HEAD |
| IC-002 | Platform Operator pending Tenant discovery | CORE-UI-004 опубликован; GET /api/platform/tenants/pending strict-guarded; UI /platform/tenants queue реализована | CI и authenticated acceptance |
| IC-003 | ApiErrorCode / HTTP mapping / retry | CORE-UI-005 и W4_API_ERROR_CATALOG_AND_RETRY_POLICY опубликованы; CORE/UI union и mapping совпадают; Retry-After metadata сохраняется; auto retry отсутствует | Проверить текущие Actions и UI состояния по 401/403/409/429/5xx |
| IC-004 | Authenticated UI fixture | CORE-UI-006; owner approval документировано только для локальной disposable aiws_audit; safety gates и fixture код присутствуют | Реальный запуск и cleanup evidence отсутствуют |
| IC-005 | UI integration target до merge PR #127 | CD-008 | Согласовано: UI target = CORE branch; SHA обязателен; merge не разрешён |
| IC-006 | SaaS AI product-block read route / consumer | CORE docs define tenant-scoped product-block reads; UI branch пока не имеет завершённого SaaS block consumer | Сопоставить отдельные block DTO с UI roadmap; не активировать deferred functions |
| IC-007 | SaaS AI assistant provider scope / action capabilities / CRM enforcement | UI-CORE-006 открыт; CRM denial mismatch исправлен CORE commit `134fbeedf72ac04ffa45a9e464a303d7a611364b`; runtime limits — 3 подтверждённых поля | CORE ещё должен подтвердить authoritative provider scope и безопасную capability projection; CRM grant registry отсутствует |

### Дополнительные API/DTO факты

- Pending Tenant DTO: `id, name, status, createdAt, generationEpoch` (decimal string), `nextCursor, hasMore`; PII/billing/membership data не возвращаются.
- Workspace GET сохраняет прежние поля и добавляет `context.kind`, Tenant status/role и server-derived capabilities. Capabilities — только UI guidance; mutation routes повторно авторизуют.
- API error catalog сохраняет recognized body code; неизвестный/missing code падает на HTTP status fallback. 429 учитывает Retry-After, но не инициирует retry. Mutation retry после 500/503/network failure запрещён без endpoint idempotency/replay contract.
- SaaS assistant limits: только `maxInputChars`, `maxImages`, `maxAttachments`. `quality` и `maxCostMinor` не являются исполняемыми лимитами; `crmPermissions` references не являются grants.
- CRM-class tasks fail closed до durable Tenant-scoped grant registry и operation-level authorization adapter.
- Provider/model routing остаётся ограничением: UI-CORE-006 просит подтвердить, Tenant-scoped ли provider catalog и какой safe read projection должен использовать UI. Не выдавать Workspace secrets за Tenant catalog.

### Доступность

Контракты подтверждены в CORE branch, не в main. Они подходят для разработки/проверки против CORE branch по CD-008 с фиксацией SHA. Это не production/shared runtime availability.

 
### IC-008 — Support notifications / SLA projection

UI-CORE-007 проверен против CORE `c44ac969a505eb558407c3cf705ef9c9a8791043`. CORE GET `/api/saas/product-blocks/support` отдаёт tickets, ticketEvents, slaPolicies, incidents, components, incidentUpdates, notificationSubscriptions, recipient-scoped inAppNotifications и `notificationDispatchEnabled`.

Подтверждённые границы:
- Tenant Admin видит Tenant tickets; member — только собственные tickets.
- Notification dispatch explicitly disabled; ticket mutations пишут events, но доставка recipient notifications не подтверждена.
- Нет read/ack field/endpoint в reviewed contract.
- Для SLA с business calendar due timestamps null, calculation deferred; UI обязан показывать not evaluated.
- escalationRoles присутствует в projection, но не доказывает dispatch.

UI Support consumer read-only и не симулирует доставку/read state. UI-CORE-007 остаётся открытым до ответа CORE по delivery, read/ack, календарному SLA и escalation execution.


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


## Контрактная политика после merge CORE + UI — 2026-12-26

CORE и UI код уже находятся в main, поэтому текущим источником API фактов является код/тесты на live main SHA, а не удалённые старые branch refs или прежние branch-level ответы. Старые contract handoffs сохраняются как история; каждый контракт перед новым использованием проверяется на актуальном main и реальном consumer.

Для каждого API contract record обязательны: endpoint/method; request/response DTO; error code + HTTP status; auth principal и Tenant/Workspace scope; idempotency/retry/409 behavior; consumer locations; source SHA; backend tests; consumer tests; unresolved questions. Mock, design doc или старый branch SHA не являются подтверждением текущего production contract.

## Live repository audit refresh — 2026-12-26 22:56 +07:00

## Current main contract checkpoint

Source baseline main@338685f285629ebe1a45ffdf2e6877d0f839a65e. Current source blobs: types.ts fe4767aa321cc0bb024e69045b40c8556104cba9; error-catalog.ts b7cb2f9be0ee7436f5fdf0900f6dd7b41e90fb5e; rest-adapter.ts 166ac3656ed8458d68107fb29d8af3fd6047c533; tenants/register route be9848e5f76d62e055d852277a94289df7e005c2; first-workspace route 16587c283b3830bbc9c3e3aff97b5e7f2cf37565; workspaces route ace4f9f08417dae86cb58d7a7c4021cc33323cf2; platform pending route 6c323f8c2d1c4fe85702be067172e8f53764f3d8; product-block route a11c64ecd9c6087fc6791c3b3777383f318a7feb.

1. ApiError carries code/detail/retryAfterMs. HTTP catalog exists. Fallback 409 maps to duplicate; explicit known body.code wins even if canonical HTTP status differs. Retry-After is parsed; no automatic retry. Agree/test neutral conflict fallback and status consistency before changing runtime behavior.
2. POST /api/tenants/register: verified session only, strict {name}, actor derived server-side, pending Tenant + tenant_admin membership; 202 new / 200 replay. Dedicated UI consumer not confirmed.
3. GET /api/workspaces returns server-derived lifecycle/capability projection; Workspace mutation routes still authorize server-side. Full authenticated/race acceptance NOT RUN.
4. GET /api/platform/tenants/pending uses strict Platform Operator guard and bounded pagination; PendingTenantsView is a real UI consumer. Authenticated browser acceptance NOT RUN.
5. Support product-block read and ticket creation have a UI consumer; admin actions, notification delivery/read-ack and business-calendar SLA remain incomplete/deferred.
6. SaaS AI and onboarding/import routes exist, but no confirmed UI consumer found. Legacy /agents and legacy Leads import are not SaaS consumers. Capability flags are guidance only; mutations re-authorize.

Before reuse, bind each contract to current main SHA and actual consumer/tests. Full evidence: REPOSITORY_AUDIT_20261226.md.
