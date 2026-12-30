# Блокировки и открытые зависимости

## Coordinator refresh — 2026-12-28

- **Resolved evidence item (not a blanket SaaS clearance):** hosted Tenant acceptance workflow patch PR #164 was merged into the CORE integration branch, then integrated into `main` through PR #165. Integrated SHA: `1bc6d24a30537ae308f4d61e83e52c72bbafac58`; main merge SHA: `e626c4845b54188b74ac89c91877cdb758bfb21a`. CORE hosted E2E run [52246874705](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52246874705) and CI run [52246874732](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52246874732) passed. Real-HTTP Tenant acceptance PG16/17, AST/call graph, required gate and R4/R4b/R5 are verified PASS on the integrated CORE SHA. The old PR #164 workflow-patch pending item is closed.
- **Still open / independently gated:** AUDIT-008/009 closure and independent review; approved Tenant/Workspace mappings `TC-0201…TC-0205` and role crosswalk; route-specific SaaS admission and `TC-W4-001` approval; full authenticated browser acceptance; storage durability/restore/DR; RF residency; legal/privacy and operations readiness. No customer data or production admission is authorized by the workflow PASS.
- **PR #137:** remains OPEN / NOT MERGED in the latest PR search result; exact current head, full diff/scope and dedicated browser acceptance require a fresh review.


**Правило:** блокировка закрывается только после ссылки на подтверждающий результат и SHA. Устное обещание или наличие документа не закрывает блокировку.

## Активные / требующие проверки

| ID | Блокировка / зависимость | Влияние | Владелец | Статус |
|---|---|---|---|---|
| BL-001 | UI запросил серверное различение Tenant lifecycle / Workspace states | Нельзя надёжно показывать onboarding, выбор и создание Workspace только по пустому списку | CORE | Ожидает ответа |
| BL-002 | Нет подтверждённого operator-authorized read/list контракта для pending Tenants в просмотренном UI snapshot | Нельзя построить достоверную очередь активации Platform Operator | CORE | Ожидает проверки и ответа |
| BL-003 | Не согласован точный актуальный ApiErrorCode и его HTTP/retry semantics | Риск несовместимой обработки ошибок | CORE | Ожидает ответа |
| BL-004 | Не определён безопасный authenticated UI audit fixture без прямого SQL создания тестовых идентичностей | Часть authenticated UI acceptance не подтверждена | CORE / владелец | Открыта |
| BL-005 | Branch-level integration target до merge PR #127 | UI может продолжать проверки против согласованной CORE-ветки | Владелец | **Снята решением владельца от 2026-12-26; см. ниже** |
| BL-006 | Рабочие ветки существенно разошлись относительно main | Нельзя считать их готовыми к простому объединению | CORE / UI | Активная техническая зависимость |
| BL-007 | Состояние CORE CI и конкретных проверок на точном актуальном HEAD не подтверждено этим baseline | Нельзя объявлять CORE acceptance успешной по старым отчётам | CORE | Требуется свежая проверка |
| BL-008 | SaaS AI assistant provider scope, action capabilities и CRM-class task guard расходятся/неполны | Нельзя безопасно реализовать Tenant-scoped assistant editor или показывать CRM tasks как доступные | CORE | Открыта; требуется ответ по UI-CORE-006 |

## Правило обновления

Каждая новая блокировка должна иметь:
- ID;
- описание и затронутый пользовательский сценарий;
- блокируемую задачу/контракт;
- ответственного;
- приоритет;
- дату обнаружения;
- источник и SHA;
- следующий шаг;
- критерий снятия.

Не удалять закрытые блокировки: переносить их в историю со ссылкой на доказательство закрытия.


## Изменение статуса после решения владельца от 2026-12-26

| ID | Обновлённый статус | Основание / границы |
|---|---|---|
| BL-005 | **Снята как организационная блокировка** | Владелец разрешил UI branch-level разработку и проверки против `saas/w4-product-foundation` до merge PR #127. При каждой проверке фиксировать фактический CORE HEAD SHA. Техническая интеграция и production readiness этим не подтверждены. |

Остальные блокировки BL-001…BL-004 и BL-006…BL-007 остаются без изменений. UI-CORE-001…004 по-прежнему требуют технических ответов/решений. Самостоятельная UI-разработка не должна останавливаться из-за ожидания merge PR #127.


---

## Перепроверка блокировок — 2026-12-26

| ID | Актуальный статус | Основание / следующий шаг |
|---|---|---|
| BL-001 | Реализация lifecycle projection обнаружена в CORE; проверка не завершена | Прогнать тесты на CORE HEAD `5dfb398...`, UI должен проверить фактический response и состояния |
| BL-002 | Pending Tenant GET реализован в CORE; проверка не завершена | Проверить strict operator authorization, paging/cursor, отсутствие утечки данных на актуальном CI |
| BL-003 | Общий error catalog и HTTP mapping реализованы; retry semantics остаются открытыми | Согласовать endpoint-specific safe retry/idempotency guidance; проверить UI unknown-code fallback |
| BL-004 | Fixture script реализован; безопасное выполнение и authenticated acceptance не подтверждены | Запустить только в disposable local `aiws_audit`, проверить ограничения и затем выполнить UI audit; не использовать staging/production |
| BL-005 | Снята как организационная блокировка решением CD-008 | Сохранить запрет merge/rebase и фиксировать SHA при каждой проверке |
| BL-006 | Активна | CORE/UI diverged: UI 434 ahead / 849 behind относительно CORE; не merge/rebase без отдельного плана владельца |
| BL-007 | Активна / текущий CI ожидает завершения | На CORE HEAD `5dfb398...` свежие workflow runs queued; UI audit в PR #127 skipped; не объявлять acceptance успешной |

### Дополнительные ограничения
- PR #127 остаётся Draft/open/unmerged.
- PR #130 закрыт и не слит; его нельзя считать интеграционным результатом UI.
- Ни одна из свежих queued проверок не является PASS.
- Веточные контракты не считаются production-доступными, пока не интегрированы в разрешённую цель.


### Последующее уточнение блокировок — 2026-12-26

- **BL-001:** UI consumer теперь присутствует в Workspace switcher (lifecycle/capability + ambiguous Tenant handling); проверка UI и совместимости ещё ожидает завершения CI.
- **BL-003:** CORE опубликовал `W4_API_ERROR_CATALOG_AND_RETRY_POLICY.md`, Retry-After parser и тесты. Блокировка переводится из «нет каталога» в «проверить реализацию и потребление UI на актуальных SHA»; не закрывать до зелёных проверок и сверки retry поведения.
- **BL-004:** дополнительный test coverage для fixture environment guard добавлен, но запуск fixture и authenticated acceptance остаются непроверенными.
- Последние refs: CORE `32d1205d9e470277328d2791c0376e3d03348edf`, UI `e6ea7337514ab21d17eb4487c57e777c26725a6f`. Новые CI runs на CORE были queued; UI static acceptance также queued на последнем снимке.


### Самые свежие изменения по блокировкам

- **BL-003:** UI сохраняет Retry-After guidance в REST adapter (UI `7c2a264...`); ожидает проверку на актуальном CI и подтверждение соответствия CORE policy.
- **BL-004:** CORE объединил fixture grant и audit в одну транзакцию (CORE `2f7a993...`); запуск и authenticated UI acceptance всё ещё ожидают подтверждения.
- Последние refs на момент проверки: CORE `2f7a9931bd2611a4bd1f0e63fd2a33d77065654a`, UI `7c2a2647c3c5bf2a8c88316c485895455b596ea7`. Не переносить результаты CI с предыдущих SHA на эти коммиты.


### Новая зависимость UI-CORE-006 — SaaS AI assistant editor

- **BL-008:** открыта по UI-CORE-006.
- Provider/model routing SaaS assistant проходит через `readAiGatewayBlock()`, который в именованном Workspace читает Workspace-scoped secrets; Tenant-scoped provider catalog не подтверждён.
- GET assistant DTO не сообщает server-derived action capabilities; UI не должен выводить права из legacy Workspace role.
- CORE-UI-007 утверждает unconditional CRM task denial, но текущий guard в `ai/reply.ts` проверяет только `crmTask && crmPermissions.length`. Пустой массив references не блокирует CRM-class task.
- **Критерий снятия:** CORE публикует точный provider scope/safe DTO, capability projection или решение по UX, а также исправляет/документирует CRM runtime guard с тестами на пустые и непустые references. UI повторно проверяет всё на новом CORE SHA.


---

## Blocker refresh — 2026-12-26 06:02 UTC

| ID | Текущий статус | Evidence / критерий снятия |
|---|---|---|
| BL-001 | Реализация CORE и UI consumer есть; acceptance pending | Успешная проверка GET /api/workspaces и UI lifecycle states на текущих SHA |
| BL-002 | CORE endpoint и UI queue page есть; acceptance pending | CI + authenticated operator test, включая 401/403, pagination и activation refresh |
| BL-003 | CORE catalog/retry policy и UI mapping выровнены; acceptance pending | CI и UI error-state проверки на текущих HEAD; не добавлять автоматические mutation retries |
| BL-004 | Owner approval документировано CORE-UI-006; fixture implementation есть; запуск не подтверждён | Только локальная disposable PostgreSQL aiws_audit, все env safety gates, test output и cleanup evidence |
| BL-005 | Закрыта CD-008 | Integration target CORE branch, фиксировать SHA; merge/rebase по-прежнему запрещён |
| BL-006 | Активна | CORE/UI diverged: UI ahead 453 / behind 896; отдельный integration plan владельца необходим |
| BL-007 | Активна | CORE run 51905825165 queued на CORE c44ac96; UI run 51906477963 queued на UI 5a23116; UI audit в CORE workflow skipped |
| BL-008 | Частично разрешена, остаётся открытой | CRM guard mismatch исправлен CORE commit 134fbe...; provider scope и action capability projection по UI-CORE-006 ещё требуют ответа |

### Дополнительные W-4 external gates

| ID | Блокировка | Условие снятия |
|---|---|---|
| BL-009 | Реальный TC-0201..TC-0205 package не получен; intake остаётся NOT_RECEIVED | Получить sanitized package по secure channel, проверить digest/schema и получить scope-specific owner approvals |
| BL-010 | TC-W4-001 shared environment execution и TAC/TM runtime provisioning не разрешены | Signed exact SQL digest/change ticket, baseline and backup/restore evidence, DBA/Security approval, dedicated runtime role/DSN/TAC key и отдельная execution authorization |
| BL-011 | Коммерческие правила и monetized AI не готовы к operational use | OAD-03/OQ-03-1/OAD-08/OAD-10 owner decisions; canonical TC accounting path, provider-attempt reconciliation и acceptance на точных SHA |

### Дополнительные deferred capabilities (не считать реализованными end-to-end)

- Durable Tenant-scoped CRM grants and operation-level authorization.
- URL/sync knowledge ingestion.
- Support notification/SLA/uptime background workers.
- Remaining import recovery cases.
- Commercial provider/webhook/invoice/refund automation.
- End-to-end canonical TC AI provider accounting across all provider routes.

Не закрывать эти блокировки только на основании существования contract/design docs или отдельных unit tests.

 
### Новый blocker по Support — 2026-12-26

- **BL-012 / UI-CORE-007:** Support consumer реализован как read-only, но CORE notification delivery для ticket/SLA events отключён (`notificationDispatchEnabled: false`); read/ack endpoint не подтверждён; business-calendar SLA остаётся deferred; escalationRoles не доказывают выполнение dispatch.
- **Критерий снятия:** CORE публикует точный recipient-scoped delivery/read-ack contract и реализацию/тесты, подтверждает SLA calendar state и escalation semantics; UI сверяет consumer на новом CORE SHA. До этого UI показывает dispatch disabled/not evaluated и не создаёт фиктивные действия.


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


---

## Комплексная сверка CORE ↔ UI — 2026-12-26

**Общий статус: NO-GO для полной SaaS-интеграции и переноса.** Два независимых комплексных аудита подтверждают системные блокировки. Это аналитический статус, не разрешение на изменение продукта или слияние веток.

### Проверенные источники

| Поток | Отчёт | Code baseline | Публикация отчёта |
|---|---|---|---|
| CORE | [CORE-COMPREHENSIVE-REVIEW.md](https://github.com/avsuglobov/Var3-Qwen/blob/saas/w4-product-foundation/docs/coordination/handoffs/inbox/CORE-COMPREHENSIVE-REVIEW.md) | `d9167b182e7834b15c46ec067194581534ce6164` | `f841bed67d8d268f294b85cfe34212922339ff32` |
| UI | [UI-COMPREHENSIVE-REVIEW.md](https://github.com/avsuglobov/Var3-Qwen/blob/UI-frontend/docs/coordination/handoffs/inbox/UI-COMPREHENSIVE-REVIEW.md) | `a424e2173cd90da873e426a7138dd3c6534d2456` | `b3af8182774b78b69a516df03fcaea29de15320e` |

SHA code baseline и SHA публикации отчёта — разные сущности. CORE HEAD `ecb5b434` указан как HEAD на момент завершения анализа; `f841bed6` — report-only commit. Сравнение подтверждает добавление одного Markdown-отчёта, без изменения продукта. UI report commit также содержит только отчёт относительно указанного UI baseline.

### Сводные блокировки

1. **Storage:** межпроцессная согласованность и durability не доказаны; multi-instance deployment не принимать без архитектурного решения и соответствующих тестов.
2. **Auth/Session:** общая авторитетная сессия, видимость, expiry и revocation между экземплярами не подтверждены.
3. **Tenant/Workspace:** generation epoch должна проверяться на каждом защищённом request/mutation path; полнота fencing не доказана.
4. **Authorization:** отсутствует завершённая матрица route × method × principal × Tenant/Workspace scope × permission и достаточные runtime negative tests.
5. **API contracts:** можно уточнять параллельно; нужны единые DTO/error/status/retry semantics и consumer acceptance.
6. **UI journeys:** Tenant registration и membership administration UI не завершены; SaaS Import и SaaS AI не имеют подтверждённых полноценных SaaS UI flows. Support и Platform Operator требуют отдельной приёмки.
7. **Acceptance:** статические проверки не заменяют authenticated browser E2E, визуальную/responsive и accessibility/device приёмку.
8. **Fixtures / TM-TAC:** не запускать destructive UI fixture; TM/TAC и production route admission остаются отдельными заблокированными gates.

### Решение координатора

- Сохранить существующий App Shell и полезные legacy-модули; не переписывать UI целиком.
- Продолжать анализ и контрактную подготовку; не начинать массовый перенос, merge/rebase/cherry-pick или production enablement.
- Приоритет архитектурного решения: Storage topology; API contracts можно прорабатывать параллельно; затем Auth/Session, Tenant/Workspace fencing, Authorization; после этого UI acceptance.
- Не считать CI PASS на старом baseline доказательством для более позднего HEAD. Для каждого следующего решения фиксировать точный source SHA и workflow run на этом SHA.
- Исторические записи выше сохраняются как история; этот раздел является актуальным сводным результатом двух комплексных аудитов.


---

## Актуальные блокировки после комплексных аудитов — 2026-12-26

| ID | Блокировка | Статус | Условие снятия |
|---|---|---|---|
| P0-E | Storage multi-instance consistency/durability | BLOCKED | DB-authoritative reads/writes, commit-before-success, concurrency/idempotency, shared blob/search, multi-process crash/restart and restore acceptance |
| P0-D | Shared API contracts | CONTRACT-FIRST | Canonical DTO/error/status/409/retry/idempotency plus CORE/UI consumer acceptance |
| P0-A | Shared Auth/Session authority | REWORK | Cross-instance session visibility, expiry, rotation and revoke acceptance |
| P0-B | Tenant/Workspace epoch fencing | REWORK / BLOCKED | Same epoch/status/membership/mapping invariant on all request, switch, API-key and provisioning paths; race tests |
| P0-C | Authorization matrix | REWORK | Full route/method/principal/scope/permission matrix and runtime negative tests |
| P0-UI | Authenticated UI acceptance | NOT VERIFIED | Authenticated Tenant journeys, browser E2E, visual/responsive/mobile and accessibility/device acceptance |
| SAFE-UI-FIXTURE | Destructive UI audit fixture | BLOCKED / DO NOT RUN | Separate redesign and explicit safety approval; narrow CORE fixture permission does not apply |
| TM/TAC | Runtime and route admission | BLOCKED | Signed mapping package, owner-approved migration/provisioning and route-specific admission |

**Приоритет:** P0-E first architecture gate; P0-D parallel; then P0-A → P0-B → P0-C → P0-UI. Старые CI runs не закрывают блокировки на более поздних SHA.


## Актуализация после merge CORE + UI — 2026-12-26

Следующие блокировки сохраняются как системные и не считаются снятыми фактом merge или зелёного CI:

| ID | Приоритет | Блокировка | Что требуется для снятия |
|---|---|---|---|
| P0-E | P0 | Storage multi-instance consistency/durability | Owner-approved topology/DR choices; PostgreSQL source of truth, durable commit, concurrency, blob/search/outbox, multi-process crash/restart/restore acceptance |
| P0-D | P0 | Shared API contracts | Canonical DTO/error/status/409/idempotency/retry + consumer acceptance на согласованных SHA; допускается параллельно с P0-E |
| P0-A | P0 | Shared Auth/Session | Cross-instance session visibility, expiry, logout/revoke/rotation acceptance |
| P0-B | P0 | Tenant/Workspace generation fencing | Одинаковый invariant на всех protected request/mutation/switch/API-key/provisioning paths; race/replay/stale epoch tests |
| P0-C | P0 | Authorization matrix | Полная route × method × principal × scope × permission matrix + runtime negative tests |
| P0-UI | P0 | Authenticated UI acceptance | Approved test identity, browser E2E, responsive/device, keyboard/screen-reader acceptance |
| BL-009 | P1 / external | TC-0201..TC-0205 owner mapping package | Sanitized Data Owner package и подписанные Tenant/Workspace/role mappings |
| BL-010 | P1 / gated | TC-W4-001 / TAC / TM | Signed digest/change ticket, backup/restore baseline, DBA/Security approvals, dedicated runtime identity и отдельная execution authorization |
| BL-011 | P1 | Monetized AI/commercial accounting | Решения по canonical accounting, provider-attempt reconciliation, conversion, settlement, expiry и unknown outcomes |
| BL-012 | P1 | Support operations | Доказанная notification dispatch, recipient read/ack и SLA semantics; не имитировать отсутствующие функции |
| BL-013 | P1 | UI/API error acceptance | Проверить текущий контракт и consumer tests на main после merge; старое замечание не считать автоматически актуальным |

Destructive UI fixture остаётся DO NOT RUN до отдельного redesign и safety approval. Узкое разрешение на локальную disposable CORE fixture не переносится на UI fixture. Никакой shared/staging/production DDL, route admission, TM/TAC provisioning, live billing/payment/provider switch без отдельного письменного разрешения.



## Актуализация после объединения CORE + UI — 2026-12-26

Этот блок заменяет прежние предположения о постоянных ветках CORE/UI в исторических разделах выше.

- Продуктовый код: `main@0be84292106b04046bd8529abe0de197321bc96d` на момент branch inventory. CORE и UI уже объединены в main; старые refs `saas/w4-product-foundation` и `UI-frontend` отсутствуют.
- Координация: отдельная ветка `Coordination`; до начала этой документальной синхронизации её HEAD был `30ba387290e92d6a162eaa73cd2fc8ea2df003db`. Новые документы и текущие записи создаются только здесь.
- Сравнение перед синхронизацией: diverged, Coordination ahead 96 / behind 1123; merge base `749a4048ad5149a409767a757aa6336c1cc1f78d`. Это не повод сливать или перебазировать ветки.
- Временные audit refs и archive refs не являются рабочими ветками. Полный состав и SHA — в `BRANCH_SYNC_MATRIX.md`.
- CI на main SHA `0be84292106b04046bd8529abe0de197321bc96d`: run [51958690704](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51958690704) был in_progress при проверке. Итоговый PASS не заявлять до завершения и проверки jobs.
- Полная runtime/browser приёмка объединённого продукта не подтверждена; acceptance plan содержит NOT RUN до появления фактических run reports.

**Обязательное правило:** до любого действия агент читает `AGENT_MANDATORY_GATE.md` и актуальные координационные документы. При недоступности Coordination — BLOCKED. CORE/UI являются ролями; новая продуктовая task branch создаётся от проверенного main только по отдельному заданию. Coordination не merge/rebase в main.


---

## Storage/UI review wave — актуальные blockers 2026-12-26

| ID | Priority | Blocker | Условие снятия |
|---|---|---|---|
| BL-014 | P0 | Legacy snapshot-backed mutations могут отвечать до подтверждённой PostgreSQL persistence; owner требует success только после COMMIT | Инвентаризация всех mutating routes; async durable boundary; injected commit-failure, crash/restart и read-after-write tests на disposable PostgreSQL; evidence на exact SHA |
| BL-015 | P0 | Storage ADR не равен реализованному Storage; domain writes, idempotency, concurrency, blob GC и search/outbox требуют отдельных bounded slices | Каждый STORAGE slice реализован отдельным разрешённым заданием и прошёл заявленные acceptance criteria; no silent lost updates/duplicate effects |
| BL-016 | P1 / owner decision | Экономичная DR модель не параметризована | Отдельное решение владельца по RPO/RTO, backup/WAL/object retention, допустимому downtime и restore-drill frequency после cost/options review |
| BL-017 | P1 / owner decision | RF data residency не подтверждена провайдерами и operational copies | Выбраны и проверены RF providers/regions для PostgreSQL, objects, backups, logs, secrets/key management; evidence по всем копиям и доступам |
| BL-018 | P0 | Tenant/Workspace ownership и isolation должны покрывать новые repositories, blobs, search, exports и workers | Route/repository/worker inventory + cross-Tenant/cross-Workspace negative tests на exact SHA; server-derived scope and generation fencing |
| BL-019 | P0 | SaaS UI flows не имеют полной authenticated browser acceptance; часть экранов/API consumers отсутствует | Закрыты Auth/Session, Tenant fencing, Authorization, durable Storage; затем approved identities, authenticated browser E2E и accessibility evidence |

Coordinator review принял STORAGE-001, UI-BASELINE-001, STORAGE-002 и UI-SCENARIO-MAP-001 только как аналитические deliverables. Эти blockers остаются открытыми; документальный review не снимает runtime/security/production gates.

## Live repository audit refresh — 2026-12-26 22:56 +07:00

## Current post-merge blocker overlay

| Area | Status | Closure evidence |
|---|---|---|
| P0-E Storage | BLOCKED for acceptance; owner constraints accepted, implementation not authorized | Every mutation acknowledges only after PostgreSQL COMMIT; commit-failure/crash/restart/read-after-write; concurrency/idempotency; tenant-scoped blobs/search/workers; exact-SHA evidence |
| P0-A Auth/Session | REWORK | Durable session authority, expiry/revocation and restart behavior; approved identity acceptance |
| P0-B Tenant/Workspace | REWORK / BLOCKED | generation_epoch fencing on every protected request/mutation/provision/switch path; race/negative tests |
| P0-C Authorization | REWORK | Complete route × method × principal × scope × permission matrix and runtime negative tests |
| P0-D API contracts | CONTRACT-FIRST | Canonical error/status/409 semantics, idempotency/retry matrix, route-to-consumer DTO evidence and tests |
| P0-UI | NOT RUN | 53 authenticated CORE+UI scenarios remain NOT RUN; approved identities and browser/responsive/a11y evidence required |
| Tenant registration UI | GAP | Dedicated UI journey; API exists, consumer not confirmed |
| SaaS AI / Import UI | GAP | Dedicated Tenant-scoped consumers; legacy Agents/Leads import are not substitutes |
| Support operations | PARTIAL / BLOCKED | Notification delivery/read-ack and business-calendar SLA are not accepted/implemented |
| External mapping / TC | BLOCKED | Signed TC-0201..TC-0205 mappings and separate TC-W4-001/TAC/TM approvals |
| RF / DR parameters | OWNER DECISION REQUIRED | Options/costs then owner decisions for providers, RPO/RTO, retention, downtime and key custody |

Current main CI PASS does not close these blockers. Destructive UI fixture remains DO NOT RUN absent exact safety/approval prerequisites. Full evidence: REPOSITORY_AUDIT_20261226.md.
---

## P0 / UI status update — 2026-12-27

| ID | Приоритет | Текущий blocker | Условие снятия |
|---|---|---|---|
| AUDIT-008 / P0-TENANT | CRITICAL | Runtime-confirmed cross-Tenant read/update/delete; shared default data pool | CORE implementation separately approved; real HTTP + PostgreSQL Tenant A/B negative CRUD/list/search/notifications tests; parallel request context isolation; SQL proof of physical separation |
| AUDIT-009 / P0-V1 | CRITICAL | API v1 uses default pool instead of key-bound Workspace context | V1 key A can access/create only in A; cross-tenant and missing/spoofed context denied; exact-SHA runtime evidence |
| P0-DEFAULT | P0 | Implicit DEFAULT_WORKSPACE_ID fallback conflates customer and system data | Explicit system-only access path; customer operations fail closed; inventory of all Store consumers |
| P0-UI-002 | P1 | Skip-link and focus-ring browser behavior not accepted | Bounded frontend task, keyboard browser test, light/dark theme evidence |
| P0-UI-003 | P1 | Cyrillic font subset and dialog contrast gaps reported | Exact font/CSS/component fix and measured contrast evidence in both themes |
| P0-UI-CONTRACT | P1 | E2E expectations may not match current API contracts | Wait for CORE contract confirmation before changing assertions |
| P0-UI-WORKSPACE/AUTH | P1 | Workspace stale-response race and AuthGate loading semantics need contract confirmation | CORE confirms generation/context and auth/session semantics; browser acceptance |

CORE preparation report and DESIGN baseline report are recorded in `handoffs/inbox/CORE-P0-REPORT-20261227.md` and `handoffs/inbox/DESIGN-UI-BASELINE-20261227.md`. These reports did not change code or tests and do not close blockers.

**Execution gate:** no implementation, test/workflow modification, task branch, migration or PR until the owner approves a specific bounded task. AUDIT-008/009 remain NO-GO for real customer data.


---

## Owner decision update — 2026-12-27

- **AUDIT-008 / AUDIT-009 — CRITICAL / OPEN:** Tenant/Workspace isolation remains unproven and customer data admission is NO-GO. CORE is authorized for read-only P0-TI-00 only; no implementation until a later explicit owner decision. Evidence/decomposition: `handoffs/inbox/CORE-P0-TENANT-ISOLATION-DETAILED-DECOMPOSITION-002.md`.
- **P0-TI-00 evidence gap:** production Next.js ALS boundary reproduction and AST-complete Store consumer inventory remain to be established. CORE must report BLOCKED if production runtime evidence cannot be obtained; no assumption may be presented as proof.
- **Disposable PostgreSQL fixture:** plan-only authorized. Actual DB creation/connection, SQL/DDL, fixture execution and tests are NOT AUTHORIZED pending separate owner approval.
- **UI-002:** owner approved a narrow independent implementation branch and one PR from current live main; not merged until coordinator review and separate owner merge approval.
- **UI-003:** diagnostic-only; implementation not authorized in this work order.
- **PR #136:** independent audit PR remains OPEN / NOT MERGED; no merge authorization.


---

## Live blocker refresh — 2026-12-27 after P0-TI-00 / UI-002 handoffs

1. **AUDIT-008 Critical / AUDIT-009 High — OPEN, NO-GO.** No tenant-isolation implementation or independent post-fix HTTP + PostgreSQL acceptance exists. Customer-data admission remains prohibited.
2. **CORE P0-TI-00 — PARTIAL / BLOCKED.** The handoff confirms source-level risk and reviews prior run-003 evidence, but does not provide a fresh production Next ALS identity trace, proof/disproof of duplicate ALS module instances, or exhaustive AST-backed Store consumer call graph. Existing runtime evidence is not a new CORE execution.
3. **Disposable PostgreSQL fixture — NOT EXECUTED.** CORE supplied a written plan only. No DB connection, creation, SQL, fixtures or tests were run. Execution requires separate owner approval and environment identity checks.
4. **DESIGN UI-002 — implementation delivered; acceptance incomplete.** PR #137 CI and PG16/PG17 workflow PASS. Dedicated `e2e:shell`, screenshots/traces and manual keyboard review remain NOT RUN. PR must remain unmerged until evidence and coordinator review.
5. **UI-003 — diagnostic only.** No implementation authorized or reported.

Next gates:
- DESIGN: run the dedicated shell suite on exact PR head SHA and provide screenshots/traces plus manual keyboard evidence; if execution is unavailable, state the blocker and do not claim acceptance.
- CORE: await separate owner decision before any runtime diagnostic or AST tool execution. No P0-TI-01..07 implementation until P0-TI-00 evidence gate is closed.


---

## ChatGPT coordinator review refresh — 2026-12-27

1. **AUDIT-008 / AUDIT-009 — CRITICAL / OPEN / NO-GO.** No product fix or independent post-fix HTTP + PostgreSQL acceptance exists. Customer-data admission remains prohibited.
2. **CORE P0-TI-00 / AST-STORE-01 — PARTIAL / BLOCKED.** Source discovery is not a TypeScript AST call graph. AST scanner, fresh production Next ALS identity trace and duplicate-module proof remain NOT RUN / NOT PROVEN. No P0-TI-01..07 implementation.
3. **DESIGN UI-002 / PR #137 — implementation delivered; browser acceptance BLOCKED.** Exact-head CI and PG16/17 workflow passed, but `e2e:shell`, screenshots/traces and manual keyboard acceptance were not run. Keep PR open and unmerged.
4. **PR #136 — owner review required.** Audit evidence is documentation-only except a root-level `PLACEHOLDER_IGNORED` checksum file included in the changed-file list; review whether it belongs in the PR. Its L1 PG16/17 workflow failure is caused by the old missing remote branch ref, not by the current main fix.
5. **GitHub governance — technical branch protection NOT EVIDENCED.** Branch inventory reports `protected=false`; rulesets list is empty. Configure protections for `main` and `Coordination` in GitHub settings. The current connector cannot create/update rulesets.
6. **Execution environment — local code/browser checks BLOCKED in this ChatGPT session.** GitHub API access works, but the available container has no checkout and cannot resolve `github.com`; do not claim local Playwright, AST, production Next or PostgreSQL checks.

Next actions: preserve NO-GO; keep both PRs unmerged; complete UI-002 browser acceptance and CORE read-only diagnostics only after a network-enabled exact-SHA checkout is available and the owner-approval boundary for AST/runtime evidence is resolved.

---
## Live branch and acceptance blockers — 2026-12-30

This section supersedes earlier branch/PR status statements in this file. Current refs are defined by LIVE_BRANCH_REGISTRY.md.

### Active PRs

- DESIGN #168 — branch design/DESIGN-FINDING2-WS-PAY-20261229, exact HEAD 3a5be3849607860af8c29e39262b302dd33a329f, OPEN / DRAFT. Compare: 33 ahead / 33 behind main. Exact-head migrations PG16/17 PASS; CORE hosted FAIL; CI is now COMPLETED / FAILURE (security E2E job failed); UI audit remains IN_PROGRESS. UI-002 screenshots/traces artifact must be verified after workflow completion. Manual screen-reader/device review remains open.
- CORE #172 — branch core/CORE-FIX-POSTGRES-PROVISIONING-20261230, exact HEAD d7923f07efae9d34ff782cc299849800274b5af9, OPEN / DRAFT. Compare: 17 ahead / 0 behind main. Five exact-head workflow runs (UI audit, W-4 PG16/17, W-0.1 PG16/17, CI, CORE hosted) all SUCCESS.
- PR #167 and #171 — CLOSED / NOT MERGED after consolidation into #168 and #172. Their source refs are absent from current branch inventory; do not use as active targets.

### Remaining constraints

1. DESIGN #168 is not accepted. CORE hosted fails because the branch lacks web/scripts/provision-postgres-test.mjs referenced by the workflow; Tenant/TXCORE suites were skipped. CI e2e:shell fails in existing shell checks: AppSerif Cyrillic coverage, skip-link/first Tab, focus-ring color, /team redirect, and Ctrl+K result timeout. Fix in the existing #168 branch and rerun all required exact-head gates.
2. DESIGN branch is 33 commits behind current main. Do not silently merge/rebase main into it; first resolve current CI failures and obtain/confirm the next integration instruction.
3. UI-002 browser evidence must be verified from the completed CI artifact; a workflow configuration change alone is not proof that screenshots/traces were uploaded.
4. Human keyboard/screen-reader/device review remains a manual acceptance item.
5. CORE #172 exact-head automated checks are green, but this does not authorize merge, production data access, deployment or customer-data admission.
6. AUDIT-008/009 and SaaS customer-data admission retain their separately documented gates; no branch status here changes those approvals.

No new branches/PRs, main writes, force-push, history rewrite, merge, rebase or deployment were performed by this documentation refresh.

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

### Current blockers / gates

- **AUDIT-008/009:** independent external review pending. Real-HTTP PG16/PG17 acceptance is PASS (72/72 each), but AST report still has 220 unresolved calls and Store/worker/API v1 coverage needs independent verification. Do not close findings until review evidence is accepted.
- **Customer-data admission:** NO-GO pending independent review and explicit owner decision.
- **Accessibility:** UI audit reports contain follow-up findings (PG16 31 critical/16 important snapshots; PG17 31 critical/15 important snapshots); separate from workflow status.
- **Storage durability and production readiness:** S2-00/S2-01, backup/PITR, DR, RPO/RTO, monitoring, retention, key custody and privacy/legal decisions remain outstanding.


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

The previously inaccessible AST artifact is now downloaded and available to the coordinator: workflow run #52697274530, artifact `core-ast-b93751331bd12a7b7e32db38946447afdaf5383e`, artifact ID `18218926717`, 921,148 bytes. Archive contains summary, call/import graphs, route-store reachability, source inventory, Store callsites and Store factories. Summary confirms 610 source files, 3,276 imports, 0 unresolved imports, 44,740 calls, 220 unresolved calls, 362 Store callsites, 416 Store factory calls, 180 route roots and 53 routes reaching Store; diagnostics=0.

Initial coordinator triage of the artifact: 160/220 unresolved edges originate in tests and 60/220 in non-test source. Non-test unresolved edges include tenant-sensitive or adjacent production modules/routes (among others: `lib/server/api-keys.ts`, `lib/server/search/index.ts`, `lib/server/storage/postgres.ts`, AI provider/mail/Telegram paths, workspace routes/switch, payment webhook and SaaS product-block route). Therefore unresolved edges cannot be dismissed wholesale as test-only or third-party. This is a preliminary file-level triage, not a completed semantic classification.

External review also flags unaccepted coverage for workers/schedulers, AI knowledge isolation, CRM triggers, outbound event consumers, public routes, API-level cross-tenant search and non-Postgres driver fallback. These are targeted follow-ups, not established vulnerabilities. Keep AUDIT-008/009 OPEN until all unresolved production edges and the listed indirect paths are reviewed and evidenced.


## Tenant isolation remediation branch — 2026-12-30

- **Work branch:** `core/CORE-TENANT-ISOLATION-REGRESSION-20261230` (created directly from `main` at `b93751331bd12a7b7e32db38946447afdaf5383e`; initial branch HEAD verified at that SHA).
- **GitHub task:** [Issue #174 — Tenant isolation regression suite for F-01/F-02/F-03](https://github.com/avsuglobov/Var3-Qwen/issues/174).
- **Scope:** fix confirmed findings F-01 (worker lifecycle fence), F-02 (File/SQLite storage boundary / fail-closed Tenant runtime), and F-03 (public Widget AI usage attribution), with mandatory production-level regression tests. Also add adversarial coverage for public routes, API search, asynchronous outbound delivery, CRM/STT boundaries, and concurrent/restarted worker execution where supported by the real harness.
- **Required evidence:** deterministic tests against production code and PostgreSQL/HTTP boundaries; run relevant unit/type/lint checks and PG16/PG17 acceptance; record exact commit SHA, CI run URLs, test results, and remaining gaps. No mock may bypass the authorization boundary.
- **Guardrails:** work only in the named branch; no additional branch/PR, no force-push, no merge, and no changes to `main`. Do not mark AUDIT-008/009 resolved and do not lift customer-data admission NO-GO until fixes and independent evidence are reviewed.
- **Execution status:** task published in Issue #174 and GitHub Copilot was explicitly pinged; implementation/CI completion is **not yet verified**. Branch was still at its base SHA when last checked.
