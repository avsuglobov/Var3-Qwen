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
