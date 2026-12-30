# Исходный снимок веток для Coordination

**Дата:** 2026-12-26  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Ветка Coordination создана от:** `main`  
**main HEAD, использованный в compare:** `749a4048ad5149a409767a757aa6336c1cc1f78d`

## Сравнение рабочих веток

| Ветка | Compare status | Ahead | Behind | Merge base |
|---|---|---:|---:|---|
| `saas/w4-product-foundation` | diverged | 834 | 305 | `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51` |
| `UI-frontend` | diverged | 135 | 16 | `5adcc7090e6a0f963cb397783fe535b463f42b52` |

## Дополнительные обнаруженные материалы

В UI branch:
- `docs/audits/UI_W4_HANDOFF_REGISTER.md` — подробный UI backlog и W-4 handoff register; в нём указан W-4 source SHA `069971fa10d5e88c1a91da507392b8e124b48069` на review date 2026-12-25.
- `docs/audits/UI_W4_CORE_REQUESTS_20261226.md` — пять запросов UI → CORE; в заголовке указан reviewed CORE HEAD `f52d74bc3d7ed088dbb74e17dba83722e16c8915`.
- `docs/audits/UI_W4_FRONTEND_AUDIT_20261226.md` и `UI_W4_FRONTEND_AUDIT_CORE_BASE_20261226.md` — материалы UI-аудита, требующие чтения при актуализации.

## Ограничения baseline

1. Compare-ответ предоставил main HEAD, merge base и ahead/behind, но не отдельный head SHA каждой ветки. Поэтому точные текущие HEAD CORE и UI должны быть подтверждены агентами или отдельным чтением branch refs.
2. `f52d74...` — SHA, указанный UI-автором как reviewed CORE HEAD в запросе от 2026-12-26; не считать его текущим HEAD без повторной проверки.
3. Статус PR #127 и workflow runs необходимо перепроверять на точном текущем SHA.
4. Данные в этом файле — исторический baseline на момент создания Coordination, не динамическая панель.

## Обязательное обновление

При каждом полном обновлении Coordination добавлять дату проверки и точные HEAD SHA. Не переписывать baseline задним числом; актуальное состояние вести в `INTEGRATION_STATUS.md`.


---

## Контрольный снимок 2026-12-26 — обновление refs и compare

Этот раздел дополняет, но не переписывает исторический baseline выше.

| Ветка | HEAD SHA на контрольном снимке |
|---|---|
| main | `749a4048ad5149a409767a757aa6336c1cc1f78d` |
| saas/w4-product-foundation | `5dfb398007b6c45c5b42d846f332e6e38922540d` |
| UI-frontend | `e2e263af4186d91f24e5f63e0313a8580fefc252` |
| Coordination (до обновления) | `e77522f4a7cb607f224728f38be72f48ef97005c` |

Сравнение с main:
- CORE: diverged, 849 ahead / 305 behind, 190 файлов, merge base `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`.
- UI: diverged, 145 ahead / 16 behind, 69 файлов, merge base `5adcc7090e6a0f963cb397783fe535b463f42b52`.

Сравнение CORE → UI: diverged, UI 434 ahead / 849 behind, 202 файла, merge base `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`.

Во время проверки refs продолжали двигаться; при следующем запуске обязательно перечитать refs. Все ahead/behind — количество коммитов, не процент выполнения.


---

## Baseline update — 2026-12-26 06:02 UTC

Этот снимок дополняет исторический baseline выше и не переписывает его.

| Ветка | HEAD |
|---|---|
| main | `749a4048ad5149a409767a757aa6336c1cc1f78d` |
| saas/w4-product-foundation | `c44ac969a505eb558407c3cf705ef9c9a8791043` |
| UI-frontend | `5a231163c217517c9eb818cf3f8eeb8577f28804` |

| Compare | Status | Ahead | Behind | Merge base | Files |
|---|---|---:|---:|---|---:|
| main → CORE | diverged | 896 | 305 | `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51` | 199 |
| main → UI | diverged | 164 | 16 | `5adcc7090e6a0f963cb397783fe535b463f42b52` | 71 |
| CORE → UI | diverged | UI 453 | UI behind 896 | `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51` | 204 |

Ahead/behind — Git commit counts, не проценты готовности. CORE и UI имеют разошедшуюся историю. Не использовать compare как разрешение на merge/rebase.

 
### Последний UI ref update — 2026-12-26 06:24 UTC

UI HEAD продвинулся до `c2ffc0660d3de4baea1a48d04f02826030de33d7` (Support consumer labels/refinement). CORE остаётся `c44ac969a505eb558407c3cf705ef9c9a8791043`; main остаётся `749a4048ad5149a409767a757aa6336c1cc1f78d`. UI acceptance run `51908818047` queued на этом UI SHA.

 
### Финальный контроль refs — 2026-12-26 06:25 UTC

| Ветка | HEAD |
|---|---|
| main | `749a4048ad5149a409767a757aa6336c1cc1f78d` |
| saas/w4-product-foundation | `c44ac969a505eb558407c3cf705ef9c9a8791043` |
| UI-frontend | `42788d9e7eafd40ee3819941500047dbf5260341` |

Последний compare:
- main→CORE: 896 ahead / 305 behind, 199 файлов;
- main→UI: 173 ahead / 16 behind, 74 файла;
- CORE→UI: UI 462 ahead / 896 behind, 207 файлов.
Merge bases остаются соответственно `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`, `5adcc7090e6a0f963cb397783fe535b463f42b52` и `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`.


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

## Контрольный baseline комплексных аудитов — 2026-12-26

| Ref | Точный HEAD при этой фиксации | Роль |
|---|---|---|
| main | 2f3c312d6f779d6f13e76c212ec8cbb24e721d2f | Owner documentation target; source snapshot из CORE review |
| Coordination | 4514f2fab3a31438bdb2bf011146ed30f31ea39b | Координационные документы до этой записи |
| saas/w4-product-foundation | f841bed67d8d268f294b85cfe34212922339ff32 | CORE branch HEAD; report publication commit |
| UI-frontend | b3af8182774b78b69a516df03fcaea29de15320e | UI branch HEAD; report publication commit |

**Code baselines (не путать с report commits):** CORE d9167b182e7834b15c46ec067194581534ce6164; UI a424e2173cd90da873e426a7138dd3c6534d2456. CORE report commit f841bed добавил только отчёт относительно проверенного HEAD ecb5b4349cc7517c42fba4d84a0e03376c403707; UI report commit b3af818 содержит comprehensive report относительно UI baseline. CORE Storage decision — аналитический документ, не изменение runtime.

Исторические CI runs привязаны к exact SHA. Не переносить PASS/queued/skipped между refs и не считать их доказательством multi-instance, authenticated UI или production readiness. Перед следующими инженерными работами заново фиксировать refs и checks.


## Новый baseline после CORE + UI merge — 2026-12-26

- Product main snapshot: `0be84292106b04046bd8529abe0de197321bc96d`.
- Coordination snapshot before this documentation refresh: `30ba387290e92d6a162eaa73cd2fc8ea2df003db`.
- Compare main...Coordination: diverged, Coordination ahead 96 / behind 1123, merge base `749a4048ad5149a409767a757aa6336c1cc1f78d`.
- CORE merge: PR #127; UI integration merge: PR #132. Старые refs CORE/UI отсутствуют в live branch list.
- Live branch set и archive refs описаны в BRANCH_SYNC_MATRIX.md.
- Main CI run [51958690704](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51958690704) завершился success на exact main SHA; 4/4 jobs PASS. Не считать это полной runtime/browser/SaaS acceptance.
- Полная runtime/browser acceptance не подтверждена; использовать CORE_UI_ACCEPTANCE_PLAN и отдельные run reports.

С этого момента этот блок является актуальным coordination baseline; таблицы выше — исторические срезы на дату их создания.

---
## Current branch baseline — 2026-12-30 (supersedes historical branch snapshots)

Live refs were read from GitHub immediately before this documentation refresh.

| Ref | Exact HEAD | State |
|---|---|---|
| main | c15ca8b6ab5675f7aba7fd9c8c42bfd10a545c48 | Product baseline |
| Coordination | 96bf262b1e5f6b474997606c056de84bc14a6df6 before docs refresh | Coordination-only |
| CORE #172 | d7923f07efae9d34ff782cc299849800274b5af9 | Active; 17 ahead / 0 behind main |
| DESIGN #168 | 3a5be3849607860af8c29e39262b302dd33a329f | Active; 33 ahead / 33 behind main; diverged |

PR #168 and #172 are OPEN / DRAFT. PR #167 and #171 are CLOSED / NOT MERGED; their changes were consolidated into #168 and #172. Their source branch names are absent from the current GitHub branch inventory.

### Exact-head validation

- CORE #172: five workflow runs on exact HEAD are SUCCESS: UI audit 52664388725, W-4 PG16/17 52664388791, W-0.1 migrations 52664388708, CI 52664388759, CORE hosted 52664388691.
- DESIGN #168: migrations PG16/17 52667794886 SUCCESS; CORE hosted 52667794954 FAILURE because provisioning helper web/scripts/provision-postgres-test.mjs is absent (Tenant/TXCORE skipped); CI 52667794899 FAILURE due shell regressions (AppSerif Cyrillic, skip-link, focus-ring color, /team redirect, Ctrl+K timeout). The 12 UI-002 matrix scenarios passed; 24 screenshots/traces uploaded. UI audit 52667794995 remains IN_PROGRESS; manual accessibility review remains separate.

All earlier HEADs and CI statuses in this file are historical evidence only. Never transfer PASS from a previous SHA to a later SHA. Re-read LIVE_BRANCH_REGISTRY.md and GitHub before any branch operation. No merge, rebase, force-push or deployment is authorized by this baseline.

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

### Product baseline override

Current product baseline is `main@b93751331bd12a7b7e32db38946447afdaf5383e`. Post-merge CI and CORE hosted E2E are fully completed successfully (run IDs below); do not retain the earlier IN_PROGRESS status. Tenant real-HTTP acceptance is 72/72 on each of PG16 and PG17. AST scanner ran successfully but has 220 unresolved calls; independent coverage review remains open.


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
