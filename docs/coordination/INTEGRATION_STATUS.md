# Общий статус интеграции CORE ↔ UI

**Дата первичного baseline:** 2026-12-26  
**Статус:** параллельная разработка продолжается; совместная интеграция не подтверждена.

## Краткий вывод

CORE и UI-FRONTEND существуют как отдельные рабочие потоки. Обе ветки заметно отличаются от `main` и друг от друга. Их нельзя считать готовыми к объединению только на основании того, что обе продолжают разработку.

## Известное состояние по сравнению с main

| Поток | Ветка | Ahead / behind относительно main | Merge base | Примечание |
|---|---|---:|---|---|
| CORE | `saas/w4-product-foundation` | 834 / 305 | `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51` | Compare показывает 180 изменённых файлов; требуется сверка текущего HEAD и CI |
| UI | `UI-frontend` | 135 / 16 | `5adcc7090e6a0f963cb397783fe535b463f42b52` | Compare показывает 58 изменённых файлов; UI handoff и audit reports находятся в ветке |

Сравнения выполнены 2026-12-26 относительно main HEAD `749a4048ad5149a409767a757aa6336c1cc1f78d`. Ahead/behind — счётчики Git-коммитов, а не проценты готовности.

## UI: известные передачи CORE

В UI branch обнаружен `docs/audits/UI_W4_CORE_REQUESTS_20261226.md` с пятью запросами:
- Tenant/Workspace lifecycle projection;
- pending Tenant discovery endpoint для Platform Operator;
- уточнение ApiErrorCode;
- безопасный UI audit fixture;
- sequencing activation UI при незлитых ветках.

Эти запросы пока не подтверждены как принятые CORE.

## CORE: текущая приёмка

Сравнение ветки CORE с main показывает значительный объём отличий. Этот документ не утверждает, что все проверки прошли или что ветка готова к интеграции. Необходимо:
1. Получить точный HEAD SHA CORE.
2. Проверить актуальное состояние PR #127 и CI именно на текущем HEAD.
3. Проверить актуальные audit/remediation документы в CORE branch.
4. Получить ответы на UI-CORE-001…005.
5. Согласовать тестовый путь для совместной проверки.

## UI: текущая приёмка

В UI branch присутствуют UI audit reports, remediation plan, stage status и handoff register. Последний обнаруженный UI → CORE запрос датирован 2026-12-26. Перед выводом о готовности UI необходимо проверить точный HEAD, актуальные workflow runs и критерии приёмки, а не только прежний успешный audit run.

## Интеграционная готовность

**Не подтверждена.** Пока нет доказательства, что текущие CORE и UI HEAD совместно собираются и проходят совместный набор проверок в согласованной интеграционной среде.

## Следующий контрольный шаг

CORE и UI должны выполнить первичную синхронизацию по Coordination:
- подтвердить текущий HEAD своей ветки;
- проверить все новые передачи;
- подтвердить или мотивированно отклонить запросы другой стороны;
- перечислить изменения контрактов;
- сообщить CI/тестовый статус с точными ссылками;
- указать блокировки и необходимые решения владельца.


## Решение владельца от 2026-12-26 — integration target для UI

**Согласованная цель совместимости:** CORE branch `saas/w4-product-foundation`.

- UI может продолжать независимую разработку и проверять совместимость против подтверждённых API/DTO этой CORE-ветки до merge PR #127.
- В каждой проверке обязательно записывать фактический CORE HEAD SHA, дату, проверенные API/DTO и результаты.
- Недостающие серверные требования передавать через handoff; неподтверждённые контракты не имитировать и не выдавать за доступные.
- Не объединять рабочие ветки, не сливать PR #127 и не изменять `main` без отдельного разрешения владельца.
- Совместимость с CORE branch не равна production readiness или завершённой интеграции.
- Независимая UI-разработка не блокируется ожиданием merge PR #127.

**UI-CORE-005:** организационная неопределённость относительно branch-level integration target снята решением владельца. Техническая интеграция по-прежнему требует проверки конкретных контрактов и SHA.

**Зафиксированные HEAD на момент решения:** CORE `f52d74bc3d7ed088dbb74e17dba83722e16c8915`; UI `8b04f8e7ceefc34bc4ae59ee97d9054308b0e923` (последний известный после записи sync report; повторная проверка текущего UI HEAD не выполнялась в рамках этого решения).


---

## Полная актуализация — 2026-12-26 (проверка GitHub)

### Текущие refs на момент контрольного снимка

| Ветка | HEAD SHA |
|---|---|
| `main` | `749a4048ad5149a409767a757aa6336c1cc1f78d` |
| `saas/w4-product-foundation` | `5dfb398007b6c45c5b42d846f332e6e38922540d` |
| `UI-frontend` | `e2e263af4186d91f24e5f63e0313a8580fefc252` |
| `Coordination` до этой записи | `e77522f4a7cb607f224728f38be72f48ef97005c` |

Ветки активно менялись во время проверки: CORE и UI получили новые коммиты в течение нескольких секунд. SHA выше — контрольный снимок, а не гарантия, что ветки не продвинутся после записи.

### Актуальная Git divergence относительно main

| Ветка | Ahead | Behind | Merge base | Изменённых файлов в compare |
|---|---:|---:|---|---:|
| CORE | 849 | 305 | `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51` | 190 |
| UI | 145 | 16 | `5adcc7090e6a0f963cb397783fe535b463f42b52` | 69 |

Compare CORE → UI: diverged; UI ahead 434 / behind 849; merge base `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`; 202 изменённых файла в сравнении. Это Git-счётчики, не проценты готовности. Ветки не являются простой последовательной историей и не должны автоматически merge/rebase.

### Изменения CORE, влияющие на UI

На текущем CORE HEAD обнаружены новые коммиты:
- `a46d9db` — server-derived Tenant lifecycle и pending Tenant query;
- `b77fc2a` — additive Workspace lifecycle projection;
- `595266c` — operator-only pending Tenant discovery;
- `92c3d41`, `daade94`, `02ce750`, `097afc7` — единый публичный API error code / HTTP mapping;
- `29903e8` — изолированный HTTP-based authenticated UI audit fixture;
- `c2bf5e9`, `5dfb398` — тесты каталога ошибок, pending Tenant route и Workspace lifecycle response.

Подтверждённые файлы на CORE:
- `web/app/api/workspaces/route.ts` — GET теперь добавляет server-derived `context` с lifecycle/capability projection;
- `web/app/api/platform/tenants/pending/route.ts` — отдельный GET с strict Platform Operator guard, limit/query/cursor validation и пагинированным ответом;
- `web/lib/api/types.ts`, `web/lib/api/error-catalog.ts` — расширенный экспортируемый union и единая HTTP mapping таблица;
- `web/scripts/ui-audit-fixture.mjs` — fixture создаёт Tenant/Workspace/memberships через HTTP lifecycle endpoints; прямой SQL ограничен grant для отдельного synthetic Platform Operator и audit-записи. Скрипт запрещает не-local host и БД, кроме disposable `aiws_audit`, и требует явный opt-in.

Это подтверждает наличие реализации в CORE branch, но не прохождение тестов на текущем HEAD и не production-доступность.

### Статус запросов UI → CORE

| ID | Обновлённый статус | Основание |
|---|---|---|
| UI-CORE-001 | Реализация обнаружена; ожидает проверки на актуальном HEAD | `GET /api/workspaces` содержит lifecycle/context projection; добавлен `tenant-lifecycle-projection.test.ts` |
| UI-CORE-002 | Реализация обнаружена; ожидает проверки на актуальном HEAD | `GET /api/platform/tenants/pending`, strict operator guard; добавлен route test |
| UI-CORE-003 | Каталог и HTTP mapping реализованы; UI получил выравнивающие коммиты; retry semantics требуют отдельного подтверждения | CORE `ApiErrorCode` и `API_ERROR_HTTP_STATUS`; UI добавил общий catalog и mapping. Не найдено подтверждение полного endpoint-by-endpoint retry guide |
| UI-CORE-004 | Fixture implementation добавлена; acceptance не подтверждена | `ui-audit-fixture.mjs` с HTTP lifecycle; прямой SQL только для operator grant в disposable local DB; выполнение fixture и полный authenticated UI audit не подтверждены |
| UI-CORE-005 | Закрыта решением владельца | CD-008: UI может работать против CORE branch с фиксацией SHA; merge запрещён без отдельного разрешения |

### PR и проверки

- PR #127: open, Draft, unmerged; head на момент проверки `5dfb398007b6c45c5b42d846f332e6e38922540d`, base `main`, base SHA в PR `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`. PR body сохраняет прежнее описание принятия на SHA `2142f48...`; оно не подтверждает проверки последних коммитов.
- PR #130: closed, Draft, unmerged; head `bab5a950287a75a60993ecb0aad02e4f324409f7`, base CORE на старом SHA `f52d74b...`. Не считать этот PR интегрированным в UI или CORE.
- На CORE HEAD `5dfb398...` свежие Actions runs были в статусе queued; UI-audit workflow для PR #127 был skipped. Это не успешное прохождение.
- На UI HEAD `e2e263a...` workflow `UI W-4 static acceptance` был queued. Следовательно, свежая UI static acceptance на этом SHA не подтверждена.
- Ранее завершённые проверки на старых SHA не переносить на текущие HEAD.

### Вывод

Параллельная разработка продолжается. CORE реализовал значительную часть четырёх технических запросов UI, а UI начал синхронизацию общего каталога ошибок. Но acceptance текущих HEAD ожидает CI; UI-CORE-003 требует явной retry-семантики; UI-CORE-004 требует фактического безопасного запуска fixture и последующей authenticated acceptance. Production readiness, совместная интеграция и готовность к merge не подтверждены.


### Движение веток после контрольного снимка

Во время продолжения проверки агенты добавили новые коммиты. Последние refs, повторно прочитанные 2026-12-26:
- CORE: `32d1205d9e470277328d2791c0376e3d03348edf`;
- UI: `e6ea7337514ab21d17eb4487c57e777c26725a6f`;
- main: `749a4048ad5149a409767a757aa6336c1cc1f78d`;
- Coordination перед этим дополнением: `bb84859a8af8a17a62ebb2df7a42e3ec1dcccf75`.

Новые подтверждённые изменения:
- CORE `61f181e`, `fc1c845`, `e2d76bd`, `b11eea7`: общий Retry-After parser, тест его семантики и отдельный документ `W4_API_ERROR_CATALOG_AND_RETRY_POLICY.md`.
- CORE `32d1205`: дополнительное тестовое покрытие guard для UI fixture.
- UI `cecf086`: Workspace switcher начал использовать Tenant lifecycle и first-Workspace capability.
- UI `e6ea733`: убрана подсказка выбора Workspace при неоднозначном Tenant context.

На CORE HEAD `32d1205...` свежие workflow runs всё ещё queued; UI-audit для PR #127 skipped. Для UI HEAD `e6ea733...` свежий static acceptance run также queued на момент последней выборки. Поэтому новые реализации пока не объявлять проверенными.


### Последний контрольный срез активной разработки

После предыдущей записи refs снова продвинулись:
- CORE HEAD: `2f7a9931bd2611a4bd1f0e63fd2a33d77065654a` — `fix(test): keep UI fixture grant and audit in one transaction`;
- UI HEAD: `7c2a2647c3c5bf2a8c88316c485895455b596ea7` — `feat(ui): preserve server Retry-After guidance`;
- main остался `749a4048ad5149a409767a757aa6336c1cc1f78d`.

Это уточнение заменяет более ранние CORE/UI SHA в предыдущем абзаце как последние известные refs на момент этой проверки. Оба новых коммита затрагивают ранее открытые зависимости UI-CORE-004 и UI-CORE-003 соответственно. Новые проверки на этих двух точных SHA ещё не подтверждены; требуется повторная проверка Actions после завершения запуска.


**Финальная перепроверка refs перед завершением актуализации:** CORE продвинулся ещё до `88f55a5961580eaa499eb0539cb357a05c903778` (последний обнаруженный commit меняет `web/tests/tenant-lifecycle-projection.test.ts`); UI остаётся `7c2a2647c3c5bf2a8c88316c485895455b596ea7`; main — `749a4048ad5149a409767a757aa6336c1cc1f78d`; Coordination после этого обновления — новый commit будет указан в финальном отчёте. Ветка CORE продолжала двигаться в процессе аудита, поэтому CI для окончательного CORE HEAD необходимо проверить повторно после завершения запуска.


---

## Контрольный срез UI/CORE — Platform Operator queue и UI-CORE-006 (2026-12-26)

### Точные refs на момент проверки

| Поток | HEAD / source SHA | Назначение |
|---|---|---|
| UI-frontend | `fac19f96d911b34e295a44a61a0ee0dced4c4351` | Последний UI commit; handoff request UI-CORE-006 |
| UI queue code | `b8ad3f63e7d2ea047f9baa41ffabee5c890ff0d2` | Pending Tenant queue component/page |
| CORE branch | `c44ac969a505eb558407c3cf705ef9c9a8791043` | Целевая ветка совместимости по CD-008 |
| CORE runtime source | `d37405d5a9d9f892deabb24eb7cf6e33381c5555` | SaaS assistant execution/provider contract reviewed for CORE-UI-007 |
| Coordination before this status update | `d31c697fa10c877cf20d52dde33734081e868563` | Handoff register, IC-007 and BL-008 added |

CORE compare from runtime source `d37405d...` to branch HEAD `c44ac96...` shows only handoff/contract/fixture documentation changes; no later runtime code changes in that range.

### UI implementation status

- Added `/platform/tenants` and `PendingTenantsView` on UI code SHA `b8ad3f6...`.
- The page consumes only CORE-UI-004 safe DTO, handles strict 401/403 states, loading/empty/error, search, cursor pagination, refresh and explicit activation confirmation.
- Activation calls the existing strict-guarded POST route; queue is re-read after success or a 409 state conflict. No optimistic status change or automatic retry.
- Page is not linked in the general sidebar; server authorization remains authoritative.
- UI static acceptance run `51905975179` is queued on exact UI code SHA `b8ad3f6...`; no PASS is claimed.
- The report and handoff source are in `docs/audits/UI_CORE_COMPATIBILITY_20261226.md` and `docs/audits/UI_W4_CORE_REQUESTS_20261226.md` on UI branch.

### New open UI-CORE-006 / BL-008

UI reviewed CORE-UI-007 and found:
1. SaaS assistant provider/model routing resolves against `readAiGatewayBlock().providers`, but CORE `readAiGatewayBlock()` reads Workspace-scoped `.data/secrets-ws/<workspaceId>.json`; a separate Tenant-scoped provider catalog is not confirmed.
2. Assistant GET projection does not expose server-derived `canCreateVersion/canPublish/canDisable`; UI must not infer these from legacy Workspace role.
3. CORE-UI-007 says CRM-class tasks are forbidden until a Tenant-scoped grant registry exists, but the reviewed runtime guard in `ai/reply.ts` throws only when `crmTask && crmPermissions.length`. With an empty array, the task continues beyond that guard.

UI-CORE-006 asks CORE to clarify provider scope and safe projection, add capability guidance or document an alternate UI behavior, and align CRM task runtime enforcement/tests with the stated unconditional denial. The UI SaaS assistant editor is not implemented until these dependencies are resolved. Existing legacy `/agents` editor is not reused as a SaaS editor because it uses a different Workspace/local data model.

### Fixture boundary

CORE-UI-006 currently states owner approval for synthetic identities. UI has not independently received a direct owner instruction authorizing execution in this work context, so no fixture was run and no owner-approval environment flag was set. Authenticated UI acceptance remains unconfirmed.

### CI and PR

- CORE PG16/PG17 run `51905038507` remains queued on CORE branch SHA `1bb5f4693e4c1b3a8b4b8839fbb3b60e0b9a3ebb`; the later CORE branch head `c44ac96...` contains documentation-only changes relative to the runtime source. This is not a PASS on the exact latest branch HEAD.
- UI static acceptance `51905975179` remains queued on UI code SHA `b8ad3f6...`.
- PR #127 remains Open / Draft / Unmerged. No merge/rebase/cherry-pick, main change, CORE code change or production action was performed.


## Checkpoint refresh — 2026-12-26 06:02 UTC

Current branch refs: main `749a4048ad5149a409767a757aa6336c1cc1f78d`; CORE `c44ac969a505eb558407c3cf705ef9c9a8791043`; UI `5a231163c217517c9eb818cf3f8eeb8577f28804`. GitHub compare: main→CORE 896 ahead / 305 behind (199 files); main→UI 164 ahead / 16 behind (71 files); CORE→UI diverged, UI 453 ahead / 896 behind (204 files). PR #127 remains Open/Draft/Unmerged. Latest CORE PG16/PG17 run 51905825165 queued; latest UI static acceptance 51906477963 queued. W4 remains not production-ready; external TC/TAC/TM, owner commercial and rollout gates remain open.


## Детализация состояния потоков на контрольном срезе 06:02 UTC

### CORE — W-4 и внешние ограничения

W4_IMPLEMENTATION_STATUS на CORE branch определяет статус как implementation in progress, not production-ready, not approved for merge. Ветка содержит:
- Tenant registration, Platform Operator activation, first Workspace provisioning;
- entitlement evaluator и versioned plan/subscription contracts;
- billing/AI usage reservation/ledger contracts, но не полноценное live payment/provider wiring;
- TC/TAC/TM boundary, отдельный PostgreSQL pool contract и disposable PG16/PG17 workflows;
- TC-0201..TC-0205 v1 greenfield package и validator;
- product-block read/runtime contracts для AI, Support, Onboarding, Commercial;
- assistant Tenant/user/source authorization, row-locking и CRM-class task fail-closed guard.

Не смешивать наличие кода/тестов в CORE branch с operational acceptance. В документе CORE отдельно зафиксировано, что реальные TC mapping rows не получены, shared environment migration не применялась, runtime DSN/TAC key не provisioned, live payments/AI settlement не включены, critical OFQ-1 disabled. OAD-03/OQ-03-1/OAD-08/OAD-10 owner approvals остаются внешними коммерческими gates.

### UI — новые реализованные потребители

UI branch содержит:
- Workspace switcher consumer для server-derived lifecycle/capabilities, включая fail-closed unknown context;
- first/additional Workspace creation flow с повторной серверной авторизацией;
- `/platform/tenants` queue page и PendingTenantsView, потребляющие CORE-UI-004 safe DTO;
- strict handling 401/403, search, cursor pagination, explicit activation confirmation и refresh после success/409;
- выравнивание `ApiErrorCode`, HTTP mapping и Retry-After metadata с CORE.

UI static acceptance на HEAD `5a231163...` ожидает run `51906477963`. Сам факт наличия UI-кода не означает прохождение CI или authenticated E2E.

### SaaS AI editor — остаточная зависимость

UI-CORE-006 остаётся открытым. CORE commit `134fbeedf72ac04ffa45a9e464a303d7a611364b` исправил более ранний CRM execution guard mismatch: CRM-class tasks теперь fail closed до Tenant-scoped grant registry, с runtime regression coverage. Однако:
- authoritative Tenant-scoped provider catalog/safe provider projection не подтверждены;
- GET assistant DTO не даёт UI server-derived action capability flags для create-version/publish/disable;
- durable CRM grant registry и operation-level authorization adapter отсутствуют.
Поэтому SaaS AI assistant editor нельзя считать готовым или включать CRM controls.

### Fixture и owner approval

CORE-UI-006 в CORE branch фиксирует owner approval для синтетических Tenant/Workspace/User identities исключительно в локальной disposable PostgreSQL `aiws_audit`, с обязательными environment gates и без CI/shared/staging/production. Fixture и safety tests присутствуют. Фактический запуск, authenticated UI acceptance и cleanup evidence не найдены; статус — approved scope / execution pending.

### CI freshness

Последние Actions runs:
- CORE PG16/PG17 acceptance `51905825165` — queued на CORE HEAD `c44ac969...`;
- CORE general CI `51905825135` — queued на том же HEAD;
- CORE UI-audit `51905825193` — skipped по workflow, не acceptance;
- UI static acceptance `51906477963` — queued на UI HEAD `5a231163...`.

В CORE W4 status есть PASS для ряда более ранних SHA (например, `afb41055...` и `d2e297b...`), но эти результаты не подтверждают текущий HEAD `c44ac969...`. UI acceptance run на текущем HEAD также ещё не завершён.

 
### Последнее продвижение UI после предыдущего среза — 06:24 UTC

UI HEAD продвинулся с `5a231163c217517c9eb818cf3f8eeb8577f28804` до `c2ffc0660d3de4baea1a48d04f02826030de33d7`. Новые commits:
- `b2db651` — SaaS Support consumer view;
- `663ec15` — route `/support`;
- `8200947` — secondary navigation entry;
- `92f2027` — revert navigation change, сохраняет принятый navigation contract;
- `6c2b0b1` — validation Support projection before rendering;
- `c2ffc06` — уточнение labels Support SLA/notifications.

Проверен новый UI документ `docs/audits/UI_SUPPORT_COMPATIBILITY_20261226.md` и UI handoff `UI-CORE-007.md`. Support screen — read-only consumer CORE `GET /api/saas/product-blocks/support`: server-filtered tickets, event history, SLA projection, saved incident notifications, service components и public incidents. UI явно показывает, что notification dispatch выключен; business-calendar SLA отображает как not evaluated. UI не создаёт уведомления, не отмечает их прочитанными и не заявляет доставку. Route `/support` существует, но не добавлена в sidebar после revert — сохранён утверждённый navigation contract.

**UI-CORE-007 открыт:** CORE должен уточнить/реализовать delivery ticket/SLA notifications, recipient-scoped read/ack semantics, explicit SLA not-evaluated state и семантику escalationRoles. Текущий CORE DTO подтверждает `notificationDispatchEnabled: false`; UI не должен изображать доставку как действующую.

Последний UI static acceptance run `51908818047` queued на точном UI HEAD `c2ffc066...`; run `51906477963` относится к более раннему SHA `5a231163...` и не подтверждает текущий код.

 
### Финальная перепроверка refs и CI — 06:25 UTC

Последние refs, повторно прочитанные после UI Support checkpoint:
- main: `749a4048ad5149a409767a757aa6336c1cc1f78d`;
- CORE: `c44ac969a505eb558407c3cf705ef9c9a8791043`;
- UI: `42788d9e7eafd40ee3819941500047dbf5260341`.

Сравнение GitHub после последнего UI commit:
- main → CORE: diverged, 896 ahead / 305 behind, 199 files, merge base `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`;
- main → UI: diverged, 173 ahead / 16 behind, 74 files, merge base `5adcc7090e6a0f963cb397783fe535b463f42b52`;
- CORE → UI: diverged, UI 462 ahead / 896 behind, 207 files, merge base `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`.

Текущие workflow:
- UI static acceptance run `51908902752` queued на точном UI HEAD `42788d9...`;
- CORE PG16/PG17 run `51905825165` queued на точном CORE HEAD `c44ac96...`;
- CORE general CI `51905825135` queued на том же CORE HEAD;
- CORE UI-audit `51905825193` skipped, не PASS.

PR #127 остаётся Open / Draft / Unmerged, head совпадает с CORE HEAD. main не изменялся. UI-CORE-007 — новая открытая Support передача; CORE response ещё не зафиксирован.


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

## Актуализация после CORE/UI comprehensive reviews и Storage decision — 2026-12-26

**Статус: NO-GO для полной SaaS-интеграции и переноса.** Два независимых аудита и отдельное CORE Storage decision подтверждают: текущая система не готова к multi-instance SaaS admission.

### Текущие решения и приоритет

- **Storage — BLOCKED.** PostgreSQL legacy runtime использует process-local mirror и write-behind. Цель: PostgreSQL как source of truth, durable commit до успешного ответа, контроль конкурентных обновлений, object storage для blobs, durable outbox/workers, PostgreSQL FTS на первом этапе. Это target recommendation, не реализованное состояние.
- **API contracts — CONTRACT-FIRST, параллельно.** Canonical DTO/error/status, 409 semantics, idempotency/replay и consumer acceptance.
- **Auth/Session — REWORK.** Нужна shared durable session authority с cross-instance expiry/revocation.
- **Tenant/Workspace — REWORK/BLOCKED.** Один generation_epoch invariant на всех protected request/mutation/switch/provisioning paths.
- **Authorization — REWORK.** Route × method × principal × Tenant/Workspace scope × permission matrix и runtime negative tests.
- **UI — KEEP WITH GAPS.** Сохранить App Shell и полезные модули; отсутствующие SaaS journeys и authenticated/browser/mobile/a11y acceptance закрывать отдельными slices после foundations.
- **TM/TAC и production route admission — BLOCKED** до отдельного owner approval и подтверждённых mappings.

### Порядок

1. Storage architecture decisions и target design; затем отдельная инженерная реализация и multi-process acceptance.
2. API contract work параллельно.
3. Auth/Session.
4. Tenant/Workspace epoch fencing.
5. Authorization matrix и negative tests.
6. UI authenticated/browser + visual/responsive/a11y acceptance.
7. Отдельные SaaS journeys: registration/activation/first Workspace, membership, Support, Platform Operator, SaaS Import, SaaS AI, CRM scope.

Сводная рабочая редакция рекомендаций и неразрешённых owner choices: https://github.com/avsuglobov/Var3-Qwen/blob/main/docs/owner/SAAS_ARCHITECTURE_DECISIONS.md

Не выдумывать RPO/RTO, retention, object provider/region, capacity или search freshness SLA. Рекомендации не разрешают product-code changes, migrations, fixture execution, merge или production enablement.


## Авторитетный статус после объединения CORE + UI — 2026-12-26

**Общий статус:** CORE и UI интегрированы в main на уровне Git history. Полная runtime/SaaS acceptance — **NOT COMPLETE / NO-GO**.

- Product baseline: main SHA `0be84292106b04046bd8529abe0de197321bc96d` на момент branch inventory.
- CI run [51958690704](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51958690704) на exact main SHA завершился success; 4/4 jobs PASS: quality, security E2E, PostgreSQL 16 entitlement projection, PostgreSQL 17 entitlement projection. Это CI evidence, не полная runtime/SaaS acceptance.
- Coordination branch — отдельная линия документации; старые CORE/UI refs отсутствуют. Полный refs matrix — BRANCH_SYNC_MATRIX.md.
- Acceptance plan: сценарии нового объединённого продукта не подтверждены фактическим runtime run report; не подменять NOT RUN статусом PASS из CI.
- System gates: P0-E Storage, P0-D API contracts, P0-A Auth/Session, P0-B Tenant fencing, P0-C Authorization, P0-UI authenticated acceptance.
- Внешние gates: TC-0201..TC-0205, TC-W4-001/TAC/TM, OAD-05 и commercial/AI decisions.

**Решение по следующему движению:** сначала завершить G0 exact-SHA CI baseline; параллельно подготовить P0-E Storage ADR и P0-D contract inventory. Затем последовательно закрывать P0-A → P0-B → P0-C → P0-UI. P1 SaaS journeys — только после соответствующих gates. Не делать массовый перенос, merge/rebase Coordination или production enablement.

## Live repository audit refresh — 2026-12-26 22:56 +07:00

## Current live status after PR #127 / #132

Product baseline main@338685f285629ebe1a45ffdf2e6877d0f839a65e; code-bearing CORE/UI integration commit ee76655f26b7341cdd842bf4647c7ae0e1d43263. PR #127/#132 merged; #130/#133 closed unmerged; no open PR; old permanent CORE/UI refs absent.

Main CI run 51963329356 on exact current SHA: success, 4/4 jobs (quality/tests/build/eval; security E2E R4/R4b/R5; PostgreSQL 16 entitlement outbox/projection; PostgreSQL 17 entitlement outbox/projection). This confirms CI only. All 53 authenticated CORE+UI acceptance scenarios remain NOT RUN.

Storage: owner constraints recorded, ADR design exists, legacy write-behind/process-local mirrors still require rework; no implementation acceptance. Auth/Session, Tenant fencing and Authorization remain REWORK/BLOCKED. API contracts exist but 409 fallback/status consistency and idempotency/retry matrix remain gaps. Workspace and Platform Operator queue consumers exist; Tenant registration, SaaS AI and SaaS Import consumers are not confirmed; Support is partial. Production/TM/TAC/route admission remain separately gated.

See REPOSITORY_AUDIT_20261226.md for exact evidence.
---

## Current coordinated status — 2026-12-27

**Overall SaaS status: NO-GO.** Live main baseline verified as `a31262264c97db5b0fa04ea3b80563a5a239b660`. Coordination documents updated separately; no merge to main.

### CORE
AUDIT-008 and AUDIT-009 are runtime-confirmed in PR #136 run-002/run-003 evidence. Tenant A cross-tenant CRUD and default-pool data placement remain critical. CORE preparation report is recorded in `handoffs/inbox/CORE-P0-REPORT-20261227.md`. It is not implementation; detailed full inventory and safe context design remain required. No code/tests/CI/DB/branch changes from this report.

### DESIGN
UI baseline report is recorded in `handoffs/inbox/DESIGN-UI-BASELINE-20261227.md`. Recommendation: keep App Shell; do not rewrite legacy UI. Prepare UI-002 skip-link/focus and UI-003 Cyrillic/contrast as bounded tasks. UI-001 waits for CORE API contract confirmation; Workspace/Auth UI tasks wait for CORE context/session contracts. No code/tests/workflow changes; no new browser runs.

### Coordination workflow
All agents must read live Coordination plans and records before each task, record starting SHAs/approvals/blockers, maintain a factual work log, and publish a unique result handoff to Coordination after each stage. The coordinator updates shared registers. If an agent cannot publish, status remains BLOCKED / awaiting coordinator, not complete. See `AGENT_MANDATORY_GATE.md`.

### Next actions
1. CORE completes detailed P0 preparation without code.
2. DESIGN completes exact UI-002/UI-003 preparation without code.
3. Coordinator compares handoffs, dependencies and scope.
4. Owner explicitly approves each implementation slice.
5. Only then create short-lived task branches from live main.

PR #136 remains open and unmerged; do not merge without separate owner review and approval. No migration of default data, route admission, production deployment, or changes to main are authorized.

---
## Live branch execution status — 2026-12-30

This section supersedes older PR and branch status snapshots in this file. Canonical refs: LIVE_BRANCH_REGISTRY.md.

| Workstream | Branch / PR | Exact HEAD | Current automated status | Next required action |
|---|---|---|---|---|
| CORE | core/CORE-FIX-POSTGRES-PROVISIONING-20261230 / #172 | d7923f07efae9d34ff782cc299849800274b5af9 | Five workflow runs on exact SHA all SUCCESS: UI audit, W-4 PG16/17, W-0.1 PG16/17, CI, CORE hosted | Keep #172 as the only active CORE PR; no merge without separate owner approval |
| DESIGN | design/DESIGN-FINDING2-WS-PAY-20261229 / #168 | 3a5be3849607860af8c29e39262b302dd33a329f | Migrations PASS; CORE hosted FAIL (provisioning helper absent, Tenant/TXCORE skipped); CI FAIL (AppSerif Cyrillic, skip-link, focus-ring color, /team redirect, Ctrl+K timeout); 12 UI-002 cases passed and 24 evidence files uploaded; UI audit remains in progress | Correct exact-head failures in #168 and rerun required checks; verify UI-002 evidence artifact and manual accessibility review |
| Product base | main | c15ca8b6ab5675f7aba7fd9c8c42bfd10a545c48 | Unchanged by this work | No direct edits or merge without owner approval |

Compare: CORE is 17 ahead / 0 behind main. DESIGN is 33 ahead / 33 behind main (diverged; merge base 3efbb84e6bdbc16fe462bb6733f855d74e3f23a3). No automatic synchronization or integration is authorized.

PR #167 and #171 are closed unmerged after their changes were consolidated into #168 and #172. Their source branch refs are absent from the current branch inventory. Do not refer to them as active branches.

All exact-head run statuses are SHA-scoped; recheck GitHub before changing this status. Green CORE runs do not transfer to DESIGN and do not establish overall SaaS launch readiness. No merge, rebase, deployment or customer-data admission is authorized by this update.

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

### Current integration status

Post-merge baseline and workflow status are now PASS on main b93751331bd12a7b7e32db38946447afdaf5383e. The earlier IN_PROGRESS entries below are historical and superseded. Tenant HTTP acceptance PG16/PG17 is PASS 72/72 each. This does not close independent audit review or launch gates. UI accessibility follow-up findings remain.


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
