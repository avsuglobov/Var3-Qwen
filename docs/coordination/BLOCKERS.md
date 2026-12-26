# Блокировки и открытые зависимости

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
