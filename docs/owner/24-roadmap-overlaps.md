# 24. Планы, сложности и наложения работ

## Актуальные зависимости и наложения — 2026-12-26 21:32 UTC+07

### Очередность и блокирующие ворота
1. G0 post-merge CI — PASS на ee76655f и текущем docs-only main bdf5fdc2.
2. P0-E Storage: CORE task STORAGE-001 готовит ADR по multi-process durability и PostgreSQL source of truth; до решения владельца не менять storage implementation.
3. P0-D API contracts: сверить DTO/error/retry/capability consumers по точным SHA.
4. P0-A/B/C: session/auth, Tenant generation fencing, authorization matrix.
5. P0-UI: выполнить 53 authenticated CORE+UI сценария в одобренной disposable среде.
6. P1 SaaS vertical journeys и commercial activation — только после P0 gates и owner approvals.

### Mermaid — зависимости текущей волны

```mermaid
flowchart TD
  MAIN["main code tree ee76655<br/>current HEAD bdf5fdc2"]
  G0["G0 CI 4/4 PASS"]
  STORAGE["P0-E CORE STORAGE-001<br/>ADR only"]
  API["P0-D shared API contracts"]
  AUTH["P0-A session/auth"]
  FENCE["P0-B Tenant fencing"]
  AUTHZ["P0-C authorization matrix"]
  UI["P0-UI 53 authenticated scenarios<br/>all NOT RUN"]
  APPROVAL["Owner / Data Owner approvals"]
  PROD["Production migration / route cutover / live billing"]
  MAIN --> G0 --> STORAGE
  STORAGE --> API
  API --> AUTH --> FENCE --> AUTHZ --> UI
  APPROVAL --> PROD
  UI --> PROD
```

### Обнаруженные пересечения и дубли
- core/STORAGE-001 и design/UI-BASELINE-001 созданы от одного SHA ddabd940, но имеют разные области (Storage vs UI); сейчас обе пустые и 4 commits behind main.
- Их task prompts требуют остановиться при несовпадении base. Координатор должен обновить Coordination BASELINE/BRANCH_SYNC_MATRIX/INTEGRATION_STATUS/PROJECT_NEXT_STEPS и выдать согласованную базу; task branches не переписывать автоматически.
- Coordination@628cf0d6 на 30 commits впереди archive/coordination-source, но его README/BRANCH_SYNC_MATRIX/INTEGRATION_STATUS всё ещё содержат устаревшие refs и main SHA.
- archive/ui-core-main-audit-source — прямое продолжение archive/core-main-audit-source на один commit; первый snapshot может быть избыточен, но оба сохраняют audit provenance.
- archive/integration-ui-core-merge-source имеет 0 file diff против main@ee76655 и представляет duplicate merge snapshot.
- PR #130 закрыт без merge, но 5 application files совпадают с main, 2 имеют evolved versions; workflow/audit отличаются. Не считать его полностью merged без отдельного file-level review.
- PR #133 closed-unmerged; 0 file diff против main tree на момент закрытия.

Архивирование/удаление кандидатов не выполнялось; требуется отдельное решение владельца.


## Текущая последовательность и наложения — 2026-12-25 15:03 UTC

### Зависимости и блокирующие ворота
1. W-4 source outbox/projection: исправить PL/pgSQL ambiguity `aggregate_sequence`.
2. Повторить disposable PG16/PG17 suite на одном exact HEAD; получить 2/2 success.
3. Повторить полный W-4 CI на exact HEAD; проверить recovery, replay, sequence conflict/gap, signature, freshness, RLS и relay privileges.
4. Синхронизировать W-4 с main и повторно выполнить compare/schema review. Сейчас 824 ahead / 301 behind, 179 files.
5. Получить owner-approved Tenant→TC Tenant mapping, OAD-05 service identity и signer/transport operational evidence.
6. Только после этого — route-specific integration design; shared/staging/production DDL, cutover и live billing требуют отдельного решения владельца.
7. UI Stage B/C: отдельный Workspace unit-test, physical device, screen reader и backend lifecycle contract. UI branch не имеет открытого PR.
8. Перед любым merge совместно проверить единственный общий файл UI/W-4 — `.github/workflows/ui-audit.yml`.

### Mermaid — фактические зависимости на дату среза
```mermaid
flowchart TD
  MAIN["main @ 201388c8<br/>code snapshot 5adcc709"]
  W4["W-4 @ a4c9abb<br/>824 ahead / 301 behind"]
  P127["PR #127 · Draft"]
  PG["PG16/PG17 outbox projection failed<br/>aggregate_sequence ambiguity"]
  FIX["Qualify SQL output/table columns"]
  MAP["Owner-approved Tenant → TC Tenant mapping<br/>not available"]
  OAD["OAD-05 identity + signer/transport<br/>not accepted"]
  ROUTE["Route integration / cutover<br/>blocked"]
  UI["UI-frontend @ c0e5abf"]
  UIRUN["UI audit #51763294988 · PASS"]
  UIGATE["Workspace test + device + screen reader<br/>backend lifecycle contract open"]
  SHARED["Shared workflow overlap<br/>ui-audit.yml"]
  MAIN --> W4 --> P127 --> PG --> FIX
  FIX --> MAP --> ROUTE
  OAD --> ROUTE
  UI --> UIRUN --> UIGATE
  W4 -.-> SHARED
  UI -.-> SHARED
```

Статистика PR #127: PR endpoint сообщает +20 547/−81, а compare API — +12 767/−66 при совпадающих 824 commits и 179 files. Не использовать эти агрегаты как точный объём diff до отдельной сверки; ahead/behind, file count и SHA подтверждены.

**Срез:** 2026-12-25 15:03 UTC · application-code snapshot: 5adcc7090e6a0f963cb397783fe535b463f42b52 · main before owner-doc refresh: 201388c8d53bd9ba0e5a4826bf51112e8d43d46d
**Кодовый срез:** `main @ 5adcc7090e6a0f963cb397783fe535b463f42b52` (owner-docs only).

Документ показывает не календарные обещания, а логический порядок, зависимости и места, где несколько веток/направлений затрагивают одну область.

## 1. Логика дальнейшего развития

### Этап A. Безопасно установить соответствие Workspace → Tenant
1. Довести W-3.1 read-only analyzer до согласованного входного формата.
2. Подготовить разрешённые и обезличенные источники legacy данных.
3. Проверить полноту инвентаризации, конфликты, default workspace и воспроизводимость.
4. Передать предложения на ручную проверку.
5. Получить отдельное решение владельца и зафиксировать версионированную карту.
6. Не запускать миграцию на основании одной только эвристики анализатора.

### Этап B. Завершить runtime Tenant foundation
1. Согласовать и принять необходимые TAC + Transaction Manager provider contracts.
2. Подготовить совместимый request context и реальную проверку membership.
3. Реализовать/подтвердить миграционные шаги TC-0201/0202/0203 только на основании утверждённой карты.
4. Подключать Tenant context к API, workers и webhooks после появления реального provider.
5. Провести негативные тесты межtenant и межworkspace изоляции на реальном PostgreSQL 16/17 пути.

### Этап C. Включить коммерческую модель
1. Версионируемый каталог тарифов.
2. Серверная проверка entitlements на каждой защищённой операции.
3. Подписки и идемпотентные переходы их жизненного цикла.
4. Единый AI usage ledger и атомарные reserve/settle.
5. Учёт LLM, STT, поиска и других тарифицируемых операций.
6. Платёжный provider, возвраты, сверка и коммерческие правила — после отдельного решения владельца.

### Этап D. Довести UI и пользовательские сценарии
1. Завершить UI audit harness.
2. Провести полный combined audit на интеграционной ветке.
3. Разобрать findings и повторить аудит после исправлений.
4. Проверить screenshot/visual acceptance и сценарии ролей.
5. Сверить интеграционную ветку с исходными UI PR, чтобы не потерять и не продублировать исправления.

### Этап E. Эксплуатационная готовность
1. Отдельно подготовить постоянную staging-среду.
2. Провести rehearsal: конфигурация, TLS, секреты, backup/restore, мониторинг, restart, rollback и STOP-сценарии.
3. Разделить доказательства CI, AI-agent sandbox и staging.
4. Production рассматривать только после отдельного решения владельца.

### Этап F. Кастомизация и экосистема
- Развивать визуальный конструктор и уровни кастомизации в соответствии с тарифами.
- Оформить безопасную модель API, scopes и расширений.
- Начинать с собственных модулей.
- Подготовить архитектурные точки расширения для будущего marketplace, не открывая преждевременно произвольное исполнение стороннего кода.

## 2. Карта зависимостей

```mermaid
flowchart TD
 A["W-3.1 read-only analyzer · PR #123"] --> B["Сверка форматов и источников данных"]
 B --> C["Ручная проверка и owner-approved Workspace → Tenant map"]
 C --> D["TC-0201 / TC-0202 / TC-0203 migration"]
 E["TAC + Transaction Manager provider"] --> F["Реальный Tenant membership authorization"]
 D --> F
 F --> G["Tenant context в API / workers / webhooks"]
 G --> H["Доказанная изоляция"]
 H --> I["Тарифы и server-enforced entitlements"]
 I --> J["AI usage reserve / settle / ledger"]
 J --> K["Подписки и платёжный lifecycle"]
 K --> L["Коммерческая SaaS-приёмка"]
 M["UI audit + визуальная приёмка"] --> L
 N["Staging rehearsal / operations"] --> L
 O["OFQ-1 external audit + hold + independent review"] -. "отдельные ворота" .-> P["Critical execution enablement"]
```

## 3. Обнаруженные наложения и сложности

| ID | Где пересечение | Наблюдение | Риск / что требуется |
|---|---|---|---|
| OVL-01 | PR #122 и PR #123 | #122 — PF-0/PF-1 Tenant foundation; #123 — W-3.1 runtime resolver/control-plane, guard/public-token/API-key integration и read-only Workspace → Tenant analyzer. Два общих файла: `web/lib/server/workspaces/context.ts`, `web/tests/tenant-context.test.ts`. | Согласовать единый membership/context contract; не считать branch code принятым без owner-approved mapping и live PG runtime acceptance. |
| OVL-02 | PR #122 base branch | PR #122 направлен в `architecture/w2-1-1d-e-f06-f02-implementation`, а не в `main`. PR #121 уже merged в main. | До принятия нужно решить, как синхронизировать основу PR #122 с актуальным main; не оценивать его diff как готовый к main без сверки ancestry. |
| OVL-03 | UI PR #107–#111 и PR #119 | Отдельные UI PR продолжают быть открытыми, а часть исправлений переносилась в integration branch через #115–#117. #119 заявляет ручную сверку пересекающихся KPI #107/#109. | Возможны дубли, расхождения и двойная приёмка. Нужен единый diff/ancestry review и одна итоговая точка принятия. |
| OVL-04 | PR #118 | Отдельный integration PR по manager KPI закрыт без merge, тогда как интеграционный #119 заявляет перенос/сверку этой области. | Проверить, что изменение действительно присутствует в #119 и не потеряно; статус #118 сам по себе не доказывает интеграцию. |
| OVL-05 | PR #119 и #120 | #119 зависит от полного combined UI audit; #120 меняет сам audit harness и правила обнаружения ошибок. | Сначала подтвердить надёжность harness, затем проводить полный аудит интеграционной ветки; нельзя считать зелёный отчёт достоверным, если сканер не запустился или ошибка скрыта. |
| OVL-06 | CI для PR #123 | Текущий HEAD `b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8`: 26/27 check-runs success, 1 skipped; 1 296/1 296 tests PASS; W-3.1 live PG16/17 suite 8/8 на каждой версии; UI audit skipped. | Считать это branch-level evidence ограниченной suite; отдельно закрыть full request surface, owner mapping, provisioning и operational gates. |
| OVL-07 | CI / AI sandbox / staging | Временные Ubuntu runners и песочница агента не являются постоянным сервером владельца. | Не заявлять эксплуатационную готовность без отдельного staging rehearsal. |
| OVL-08 | Обычный SaaS и OFQ-1 | PR #121 отделяет обычную SaaS-разработку от разрешения критических операций OFQ-1. | Не блокировать весь SaaS только из-за внешних OFQ-1 gates, но сохранять critical execution disabled. |

## 4. Очерёдность контрольных ворот

```mermaid
flowchart LR
 W3["W-3.1 analyzer"] --> MAP["Утверждённая карта"]
 MAP --> TEN["Tenant runtime и миграция"]
 TEN --> BILL["Тарифы и usage"]
 BILL --> PAY["Подписки и платежи"]
 PAY --> READY["SaaS acceptance"]
 UI["UI full audit"] --> READY
 OPS["Staging rehearsal"] --> READY
```

## 5. Что пока не следует делать

- Не выводить Tenant grouping из одного общего пользователя, payer, домена или SSO.
- Не применять миграцию к реальным данным на основании автоматического предложения.
- Не подключать новые SaaS routes к синтетическому policy contract без реального provider.
- Не считать отдельные UI source PR принятыми только потому, что их изменения попали в integration branch.
- Не принимать UI audit, если audit harness не подтвердил успешный запуск всех необходимых сканеров.
- Не считать CI или AI-agent sandbox доказательством постоянной staging-среды.
- Не включать критические операции OFQ-1 до независимых внешних и операционных ворот.

## 6. Актуальные наложения и зависимости на 2026-12-22

### UI-ветки
- #120 содержит историю #119: compare `integration/ui-fw-2026-12-20` → `fix/ui-audit-harness-2026-12-21` показывает 87 ahead / 0 behind. Это зависимая цепочка, а не два независимых PR.
- PR files API показывает 43 общих файла между #119 и #120. #119 имеет 108 файлов в PR API, но compare main...branch показывает 43; это расхождение API надо сверить до merge.
- #124 пересекается с #119 и #120 по `web/components/system/integrations-view.tsx`, `web/scripts/audit-phases.mjs`, `web/scripts/audit-screens.mjs`.
- `fix/ui-audit-server-lifecycle` и #124 — параллельные версии: 9 общих файлов; compare веток показывает 5 ahead / 1 behind, поэтому не считать одну ветку точным предком другой.
- Старые #106–#114 имеют 211–212 commits behind и пересекаются с #119/#120; не сливать их по одному только зелёному CI.

### SaaS / Tenant
- #122 и #123 пересекаются по `web/lib/server/workspaces/context.ts` и `web/tests/tenant-context.test.ts`.
- #122 основан на architecture branch и остаётся Draft: 14/91, 7 файлов, 0 check-runs на HEAD. #123 имеет 222/35, 170 файлов; на `b7a5938` тесты 1 296/1 296 PASS и live PG16/17 8/8 на каждой версии. Ветка содержит runtime resolver/control-plane и route integration, но не owner-approved mapping, live PG end-to-end acceptance или cutover. Выбор единого Tenant context/membership contract остаётся решением владельца.

### Исторические и audit-ветки
- #103/#104 имеют merged PR, но текущие branch HEAD всё ещё показывают 91/229 и 29/228 соответственно; merged PR не доказывает, что весь HEAD ветки в main.
- #113 закрыт без merge и имеет 39/214, 15 файлов; вероятная замена частью #121 не подтверждена полным patch-level review.
- `release/verified-ui-fixes-2026-12-20` имеет compare 1/212 и 15 файлов, но audit branch matrix сообщает 0 patch-id вне main; это content-equivalence, не ancestry.
- `audit/transactional-core-v1.5` не имеет общего ancestor с main; ahead/behind нельзя трактовать обычным способом.

### Mermaid — текущая карта наложений

```mermaid
flowchart TD
  MAIN["main d15d4d1"]
  P121["PR #121 merged"]
  P122["PR #122 Draft · SaaS foundation"]
  P123["PR #123 merged · W-3.1"]
  P119["PR #119 Draft · UI integration"]
  P120["PR #120 Draft · audit harness"]
  P124["PR #124 Draft · mobile polish"]
  P125["PR #125 open · audit docs only"]
  LIFECYCLE["fix/ui-audit-server-lifecycle"]
  MAIN --> P121
  P121 --> P122
  MAIN --> P123
  MAIN --> P119
  P119 -->|"87 commits ahead in child branch"| P120
  MAIN --> P124
  MAIN --> P125
  LIFECYCLE -. "9 common files / diverged" .-> P124
  P119 -. "3 shared files" .-> P124
  P119 -. "3 shared audit files" .-> P123
  P122 -. "2 shared Tenant files" .-> P123
```

## 7. Как обновлять этот документ

При каждой статусной актуализации:
- проверять base/head/merge SHA всех связанных PR;
- сверять branch ancestry и файловые diff;
- отмечать, какие source PR реально представлены в интеграционной ветке;
- фиксировать точные CI checks и SHA;
- переносить пункт в «принято» только после merge и предусмотренной приёмки.

## Обновлённые факты наложений — 2026-12-22 около 14:55 UTC

- #119 и #120 имеют 43 общих файла; compare #119 → #120 показывает 87 commits ahead / 0 behind и только 5 файлов дополнительного diff. #120 — зависимая ветка, а не независимый UI-пакет.
- #119 и #120 пересекаются с #124 по 3 файлам: `integrations-view.tsx`, `audit-phases.mjs`, `audit-screens.mjs`. Ветка `fix/ui-audit-server-lifecycle` и #124 имеют 9 общих файлов; их compare показывает diverged 5 ahead / 1 behind.
- #123 пересекается с #119 и #120 по 4 файлам; с #124 — по 5 файлам. #122 и #123 пересекаются по 2 Tenant-файлам.
- PR #125 — отдельная docs/audits-only ветка, 69 файлов, 15/15, 34/34 check-runs success; её findings не исправляют код main.
- Глобальные Actions просмотрены частично; сравнения веток и PR HEAD выполнены отдельно. Никакая ветка не удалялась/архивировалась.


## Обновлённая карта наложений — 2026-12-22 15:18 UTC

- #119 → #120 по-прежнему зависимая цепочка: 87 ahead / 0 behind, 5 дополнительных файлов у #120. Сравнение с main теперь #119 36/15, #120 123/15.
- #123 и #119 имеют общий крупный слой API routes; compare #119 → #123 показывает 222 ahead / 56 behind и 170 файлов в diff #123. Это не независимые ветки; требуется согласовать порядок интеграции и не принимать одинаковые route изменения дважды.
- #122 относительно текущего base branch `architecture/w2-1-1d-e-f06-f02-implementation` diverged 14 ahead / 27 behind; относительно main — 14/91. Не выполнять автоматический rebase без решения владельца.
- #124 и `fix/ui-audit-server-lifecycle` остаются параллельными вариантами: compare показывает 5 ahead / 1 behind; ручная проверка UI audit уже выявила P1b/P5 FAIL несмотря на success job.
- `hotfix/prefs-gc-p0` имеет 1/661 и 2 файла, но соответствующий guard и test уже присутствуют в main через PR #60; ветка содержательно избыточна.
- `audit/block-a-independent-security-audit-publication` — 20/91, 24 файла, без PR; audit package содержит 7 findings, severity summary требует сверки.

```mermaid
graph TD
  M["main d15d4d1"] --> C["Code baseline PR #121 / 3f4d61f"]
  C --> T["W-3.1 / PR #123 · merged"]
  P["PR #122 SaaS foundation · Draft"] -. "membership/context overlap; target diverged 14/27" .-> T
  T --> G["PG16/17 live suite PASS"]
  T --> O["OAD-01 owner mapping pending"]
  O --> V["Provisioning and full request-surface acceptance pending"]
  I["UI integration #119"] --> H["UI harness #120"]
  U["UI lifecycle branch"] -. "diverged 5/1" .-> X["UI polish #124 · false-green P1b/P5"]
  A["Run-001 / PR #125 docs-only"] -. "findings, not fixes" .-> M
  B["Block A audit branch"] -. "7 historical findings; review" .-> C
  F["P0 blob-GC branch"] -. "superseded by PR #60" .-> M
```

## Актуализация зависимостей и веток — 2026-12-23

- PR #123 W-3.1 теперь merged; он больше не конфликтующая ветка.
- PR #124 UI mobile polish merged; его изменения находятся в main.
- PR #125/#128 — merged docs-only audit publications; findings не равны исправлениям.
- PR #126 dependency update merged.
- PR #119/#120/#122 закрыты без merge; не считать их параллельными активными работами.
- PR #127 — единственный открытый Draft; 267 ahead / 85 behind main, поэтому перед будущим merge необходима отдельная синхронизация и повторная приёмка.

```mermaid
flowchart TD
 M["main · d2580c7"]
 W3["W-3.1 · PR #123 merged"]
 U["UI touch polish · PR #124 merged"]
 A["Audit publications · PR #125/#128 merged"]
 D["Dependencies · PR #126 merged"]
 W4["W-4 · PR #127 Draft"]
 M --> W3 --> U
 M --> A
 M --> D
 M --> W4
```

W-4 зависит от уже merged W-3.1, но merge W-3.1 не означает готовность legacy mapping, production provisioning или commercial billing. Закрытые без merge PR #119/#120/#122 не должны включаться в текущий план как активные ветки.

## Актуальная карта зависимостей и наложений — 2026-12-23 14:43 UTC

### Подтверждённые зависимости
- W-4 / PR #127 ответвился от merge base PR #123 (f3fb58b), поэтому зависит от W-3.1 Tenant Control Plane.
- Текущий main уже включает PR #124, #125, #126 и #128; W-4 branch отстаёт на 287 commits. Перед merge нужно сверить все затронутые области.
- PR #122 закрыт без merge и относится к тому же широкому SaaS product foundation domain; считать predecessor/overlap, но не утверждать идентичность или полное замещение без отдельного compare.
- PR #119/#120 и связанные UI branches закрыты без merge; PR #124 уже merged.
- PR #125/#128 — docs-only audit publication. Их merge не закрывает findings автоматически.

### Mermaid — зависимости, контрольные ворота и наложения
```mermaid
flowchart TD
  MAIN["main · c1e347"]
  W3["W-3.1 · PR #123 merged · f3fb58b"]
  UI["UI mobile polish · PR #124 merged · a16b573"]
  AUD1["Run-001 docs · PR #125 merged"]
  DEP["Dependencies · PR #126 merged"]
  AUD2["Block A audit docs · PR #128 merged"]
  W4["W-4 · PR #127 Draft"]
  BR["saas/w4-product-foundation · ed567d1"]
  SYNC["Sync/review: 287 behind"]
  PG["Final-head CI + PG16/PG17"]
  MAP["Owner-approved Tenant mapping + target rows"]
  ROUTE["Route-specific TC/TAC/TM gate"]
  PROD["Product blocks 11–14"]
  OPS["Operational / commercial acceptance"]
  OLD["PR #122 · closed unmerged · predecessor/overlap"]
  MAIN --> W3 --> W4 --> BR --> SYNC --> PG
  MAIN --> UI
  MAIN --> AUD1
  MAIN --> DEP
  MAIN --> AUD2
  OLD -. "same broad domain; not proven duplicate" .-> W4
  MAP --> ROUTE
  PG --> ROUTE
  ROUTE --> OPS
  PROD --> OPS
```

### Ворота перед merge / принятием
1. Сверить 314 unique commits и 118 файлов W-4 с текущим main; определить уже попавшие в main изменения и повторные реализации.
2. Обработать 287 behind, конфликты и расхождения base; не считать merge-base f3fb58b актуальным base без sync.
3. Получить CI на конечном SHA: CI, W-4 PG16/PG17, W-3.1 PG16/PG17, migration/security drift и применимые UI/e2e проверки.
4. Закрыть owner mapping, TC target rows, deployment TAC и route-by-route API contracts до включения TM.
5. Отделить технические W-4.11–W-4.14 foundations от продуктовых owner decisions blocks 11–14.
6. Получить отдельные owner decisions по SLA, retry/grace, refund policy, legal wording, prices/quotas и payment provider.

### Решения владельца
- Ветки не удалялись, не архивировались, не переименовывались; PR #127 не изменялся и не сливался.
- Obsidian graph/file structure и YAML frontmatter не создавались; Mermaid-графы обновлены в существующих owner-документах. Расширение структуры Obsidian остаётся предложением до одобрения.

## Актуальная карта зависимостей и наложений — 2026-12-23 15:11 UTC

### Подтверждённое сравнение веток
- `main` HEAD `76c1aa8`; W-4 HEAD `ed567d1`; merge base `f3fb58b`.
- Main-side diff от merge base: 288 commits / 141 paths. W-4-side diff: 314 unique commits / 118 paths. Совпадают только четыре пути `docs/owner/25–28`; их blob SHA идентичны в обеих ветках. Остальные 114 путей W-4 не затронуты main-side diff после base.
- Это означает, что прямое пересечение файлов ограничено одинаковыми owner-документами, но не отменяет необходимости sync/review: ветка остаётся 288 commits behind, а миграции, schema version и workflow trigger semantics требуют проверки.
- PR #127 Draft; current HEAD CI: 14 `action_required`, 0 check-runs. Старый PG16/PG17 success [#51345864715](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51345864715) относится к `8ab9888`, до шести последующих commits.

### Mermaid — текущая карта наложений и контрольных ворот

```mermaid
flowchart TD
  MAIN["main · 76c1aa8"]
  MAINCI["Main CI · #51363837382 · success"]
  BASE["merge base · f3fb58b"]
  W4["W-4 branch · 314 ahead / 288 behind"]
  P127["PR #127 · Draft / unaccepted"]
  SHARED["docs/owner/25–28 · identical blobs"]
  UNIQUE["114 W-4-specific paths"]
  OLD["PG16/PG17 success · #51345864715 · SHA 8ab9888"]
  HEADCI["Current W-4 HEAD · 14 action_required / 0 checks"]
  MAP["Owner-approved Tenant mapping"]
  ROUTES["Route-by-route TC/TAC/TM adoption"]
  OPS["Staging / operational acceptance"]
  MAIN --> MAINCI
  BASE --> W4 --> P127
  W4 --> SHARED
  W4 --> UNIQUE
  OLD -. "старый SHA; не final-head proof" .-> W4
  W4 --> HEADCI
  MAP --> ROUTES --> OPS
  HEADCI --> ROUTES
```

### Обязательные ворота до merge и принятия
1. Sync W-4 с main; повторный compare, tree/patch check и review schema migrations.
2. Final-head CI и PG16/PG17 на `ed567d1` или новом синхронизированном SHA; отдельно проверить W-4.16 raw usage и schema version 2.
3. Подтвердить tenant isolation, entitlement/quota enforcement, AI usage persistence, idempotency и failure recovery на реальной PostgreSQL.
4. Закрыть owner-approved legacy mapping и route-by-route TC/TAC/TM authorization.
5. Провести staging/Ubuntu operational rehearsal; только после этого обсуждать production activation.
6. Коммерческие параметры (цены, SLA, retry/grace, refund policy, payment provider) требуют отдельного решения владельца.

Ветки не синхронизировались, PR не менялся, merge/close/cleanup не выполнялись. Удаление или архивирование веток остаётся только по отдельному согласованию владельца.

---

## Актуальные наложения и контрольные ворота — 2026-12-24 14:22 UTC

### Сравнение активных веток
- W-4 vs main: 513 ahead / 289 behind; merge base `f3fb58b`; 140 files (+12 408 / −79). С предыдущего W-4 HEAD `ed567d1` добавлено 199 commits и 35 paths (+3 185 / −100).
- UI-frontend vs main: 93 ahead / 0 behind; merge base `5adcc709`; 45 files (+1 015 / −145).
- UI-frontend vs W-4: один общий изменённый path — `.github/workflows/ui-audit.yml`. UI branch добавляет ephemeral TAC keyring и keyboard/a11y E2E; W-4 branch меняет PR condition так, чтобы UI audit пропускался на `saas/*` и `architecture/*` PR. Изменения в разных участках файла, но объединённый workflow требует отдельной проверки.
- Дубликатов целых веток не обнаружено по текущему compare; UI и W-4 — разные направления. Открытый PR есть только у W-4 (#127). UI branch пока без PR.
- Branch refs API показывает `protected=false`; branch protection endpoint вернул 403. Нельзя заключить, что rulesets отсутствуют, но защита main требует ручной проверки.

### Mermaid — текущая карта зависимостей
```mermaid
flowchart TD
  MAIN["main · 5adcc709"]
  W4["W-4 branch · 2bc2eb69"]
  P127["PR #127 · Draft"]
  W4CI["Vitest + W-0.1 PG16/17 failures"]
  UI["UI-frontend · eac08a8"]
  P129["PR #129 · merged into UI branch"]
  UIAUDIT["Full UI audit #51603468604 · in progress"]
  SHARED["Shared workflow: .github/workflows/ui-audit.yml"]
  MAIN --> W4 --> P127 --> W4CI
  P129 --> UI --> UIAUDIT
  W4 -. "workflow overlap" .-> SHARED
  UI -. "workflow overlap" .-> SHARED
```

### Обязательные ворота
1. Получить точные логи failed Vitest и PG16/PG17 migrations; API log endpoint вернул 404, поэтому первопричина пока неизвестна.
2. Синхронизировать W-4 с актуальным main; повторить compare, schema/migration review и весь final-head CI.
3. Совместно проверить `.github/workflows/ui-audit.yml` перед объединением UI/W-4 изменений.
4. Дождаться полного UI audit run #51603468604 и проверить artifacts/findings; ручные screen-reader/keyboard проверки остаются отдельными.
5. Не сливать и не принимать ветки без отдельного owner approval; не выполнять production/staging DDL, cutover или live payments.

---

## Compare после owner-doc commits — 2026-12-24 14:33 UTC

- main@f1b78d5 содержит пять docs-only commits после code snapshot 5adcc70.
- W-4: 513 ahead / 294 behind (pre-refresh), 140 files; after this docs-only commit 513/295.
- UI: 93 ahead / 5 behind (pre-refresh), 45 files; after this docs-only commit 93/6.
- Shared path UI/W-4 remains .github/workflows/ui-audit.yml; no additional shared code path found.
- This refresh changes owner documentation only; branch compare distance increases by one because main receives one additional docs-only commit.

---

## Финальная сверка — 2026-12-24 14:36 UTC

- Main HEAD до этой owner-doc коррекции: 64b4c9a1bace31e784838973793bd8bfae08e39d; application-code snapshot: 5adcc7090e6a0f963cb397783fe535b463f42b52. Текущая корректировка создаёт ещё один docs-only commit; ожидаемый main history после неё — 1 469 commits.
- Branch compare относительно main@64b4: UI-frontend 93 ahead / 6 behind (45 files); W-4 513 ahead / 295 behind (140 files). После текущего docs-only commit expected: UI 93/7, W-4 513/296.
- UI audit #51603468604: full build и P1a success; сейчас выполняется P2; последующие фазы и keyboard/a11y E2E ещё pending.
- W-4: PR #127 Draft; CI Vitest failure #51602458853 и W-0.1 PG16/PG17 migrations failure #51602458826 остаются. 24/27 check-runs success, 2 failure, 1 skipped; logs API 404.
- Только owner-docs; код, тесты, workflow, инфраструктура, branches и PR не меняются.


---

## Актуальные зависимости и наложения — 2026-12-25 14:55 UTC

### Branch compare
- W-4: `a4c9abb`, 824 ahead / 298 behind main@fd9146fe, 179 files (+20 547 / −81), PR #127 Draft.
- UI: `c0e5abf`, 129 ahead / 9 behind main@fd9146fe, 58 files (+1 885 / −239), открытого PR нет.
- Единственный общий changed path: `.github/workflows/ui-audit.yml`. Нужен совместный workflow review перед любым merge.
- Текущих duplicate refs нет. Старые закрытые PR без source refs не являются кандидатами на автоматическое удаление.

### Порядок ворот W-4
1. Исправить PL/pgSQL ambiguity `aggregate_sequence` в `transition_subscription`.
2. Повторить outbox/projection acceptance на PG16 и PG17 и полный CI на одном exact HEAD.
3. Зафиксировать результаты synthetic source rollback, signed event, TC inbox/checkpoint/projection, replay, gap/conflict, freshness и emergency deny-only.
4. Получить owner-approved commercial Tenant → TC Tenant mapping; OAD-05 service identity; signer/transport; operational monitoring.
5. После этого — route-specific technical design и отдельное owner approval на применение migration в конкретной среде.
6. Только затем можно обсуждать shadow/canary и runtime enablement. Draft PR не является production contract.

### Порядок ворот UI
1. Full UI audit #51763294988 — PASS на `5050e45`.
2. Отдельный Workspace selection unit-test run — не подтверждён.
3. Физическое mobile device review и VoiceOver/NVDA — не выполнены.
4. Backend lifecycle contract для различения Tenant без Workspace и legacy/default session остаётся блокером Stage C.
5. UI branch не имеет открытого PR; не считать audit PASS равным merge/owner/operational acceptance.

### Mermaid — актуальные зависимости и overlap

```mermaid
flowchart TD
  MAIN["main · fd9146fe<br/>code snapshot 5adcc709"]
  W4["W-4 · a4c9abb<br/>824 ahead / 298 behind"]
  P127["PR #127 · Draft"]
  PG["Disposable outbox/projection PG16 + PG17<br/>CI #51802685673 · failed"]
  FIX["Qualify aggregate_sequence<br/>then rerun both PG versions"]
  MAP["Owner-approved commercial → TC Tenant map<br/>not available"]
  OAD05["OAD-05 service identity<br/>open independently"]
  ROUTE["Route integration / cutover<br/>blocked"]
  UI["UI-frontend · c0e5abf"]
  UIRUN["UI audit #51763294988 · PASS"]
  UIUNIT["Workspace unit test + device + screen reader<br/>pending"]
  CONTRACT["Backend Tenant-without-Workspace lifecycle contract<br/>open"]
  SHARED["Shared workflow<br/>ui-audit.yml"]
  MAIN --> W4 --> P127 --> PG --> FIX
  FIX --> MAP --> ROUTE
  OAD05 --> ROUTE
  UI --> UIRUN --> UIUNIT --> CONTRACT
  W4 -.-> SHARED
  UI -.-> SHARED
```

### Решения владельца
- Не принимать PR #127 и не выполнять merge до exact-HEAD PG16/PG17 acceptance, full CI, review и отдельного разрешения.
- Не включать реальные Tenant mappings без утверждённой карты.
- Не разрешать shared/staging/production DDL, route cutover, provider/payment activation по результатам disposable harness.
- Архивирование/удаление веток — только после отдельного отчёта и explicit approval.


## Live dependency check — 2027-01-02 11:40 UTC+07

- CORE is currently the critical dependency: latest HEAD `dcea957` failed W-4 on PG16 and PG17 (#53249023366). Do not start downstream poller → webhook → UI/API cutover until corrected exact-HEAD acceptance, resolver/schema evolution, projection backfill and approved binding gates pass.
- SECURITY runs in parallel: exact HEAD `d4e6dd8` passes CI/W-4/W-3.1/UI static/drift, while full UI audit #53248406581 remains in progress; AUDIT-008/009 remain open pending complete evidence.
- DESIGN full audit #53248452116 is in progress on PG16/PG17; responsive/touch/system E2E and manual accessibility findings cannot be considered closed until artifacts are reviewed.
- OPS, AI PLATFORM and COMMERCIAL have no unique workstream commits or task-specific CI. Their assigned tasks are not yet evidenced as started.
- Main `3ed1bcd` CI #53248865414 passed, but only verifies current main commit and does not integrate or accept branch-only work.

These current facts supersede the December 26 Mermaid map and earlier gate statuses. Product/legal/provider/payment/storage owner decisions remain separate; no production enablement or customer-data admission.
