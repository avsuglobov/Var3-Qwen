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
