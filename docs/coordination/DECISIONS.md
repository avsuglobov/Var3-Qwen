# Реестр координационных решений

## Принятые организационные правила

| ID | Решение | Статус | Основание |
|---|---|---|---|
| CD-001 | Разработка ведётся двумя отдельными потоками: CORE и UI-FRONTEND | Принято владельцем | Разделение ролей в двух чатах |
| CD-002 | CORE работал в `saas/w4-product-foundation`, UI — в `UI-frontend` | Историческое; superseded решением CD-009 и live branch registry | Старая модель постоянных веток; эти refs больше не являются рабочими targets |
| CD-003 | Ветка `Coordination` является общим информационным центром, а не веткой разработки приложения | Принято владельцем | Решение владельца от 2026-12-26 |
| CD-004 | Оба агента читают все три ветки, но каждый изменяет только свою рабочую область | Принято владельцем | Правила параллельной работы |
| CD-005 | Межкомандные передачи фиксируются с уникальными ID и критериями готовности | Принято владельцем | Правила координации |
| CD-006 | Рабочие ветки не объединяются в main до отдельного разрешения владельца | Принято владельцем | Текущая инструкция владельца |
| CD-007 | Общие сводные документы Coordination ведутся централизованно; агенты могут добавлять отдельные handoff-файлы, не перезаписывая общие реестры | Принято как рабочее правило | Предотвращение конфликтов параллельной записи |

## Правила принятия новых решений

- Продуктовые решения принадлежат владельцу.
- Технические решения CORE должны быть помечены как предложение, принятое решение или фактически реализованное изменение.
- UI не может самостоятельно трактовать визуальное поведение как разрешение на серверное действие.
- Если изменение контракта влияет на второго агента, оно сопровождается handoff.
- Неподтверждённое решение не переводится в статус «принято».
- Числовые значения, цены, SLA, квоты и юридические условия не выдумываются.

## Открытые решения

| ID | Вопрос | Ответственный | Статус |
|---|---|---|---|
| OD-001 | Ответ CORE на технические запросы UI-CORE-001…004 | CORE / владелец при необходимости | Ожидается |
| OD-002 | Подтвердить точные HEAD SHA всех рабочих веток на момент первого общего baseline | Координатор | Требуется |
| OD-003 | Определить согласованный тестовый/integration target до merge PR #127 | Владелец + CORE + UI | **Закрыто решением CD-008 от 2026-12-26** |


## CD-008 — UI разрешено разрабатывать и проверять против CORE до merge PR #127

**Статус:** принято владельцем проекта, 2026-12-26.

1. Согласованная цель текущей интеграционной совместимости UI — ветка `saas/w4-product-foundation`.
2. При каждой интеграционной проверке UI обязан зафиксировать фактический HEAD SHA CORE и привязать к нему результаты проверки.
3. UI вправе продолжать самостоятельную разработку и проверять совместимость с подтверждёнными API/DTO CORE до слияния PR #127.
4. Недостающие серверные функции, поля, права, состояния и ошибки передаются CORE через handoff с точным исходным SHA и критериями готовности.
5. Совместимость с конкретным CORE SHA не означает production-готовность или завершённую интеграцию.
6. Запреты сохраняются: не объединять CORE и UI ветки; не сливать PR #127; не изменять `main` без отдельного разрешения владельца.
7. Независимую UI-разработку не приостанавливать в ожидании merge PR #127.

**Эффект:** организационная блокировка UI-CORE-005 / BL-005 снята в части выбора integration target и разрешения branch-level проверок. Технические ограничения и остальные UI-CORE запросы остаются открытыми.


## Решения владельца/координатора после объединения CORE + UI — 2026-12-26

| ID | Решение | Статус | Основание |
|---|---|---|---|
| CD-009 | `main` — единственная текущая продуктовая база; CORE и UI — роли, старые постоянные refs не использовать | Принято по фактическому состоянию merge | PR #127 и #132 merged; live branch inventory |
| CD-010 | `Coordination` — обязательный pre-action источник для всех ИИ-агентов и ролей | Принято владельцем в текущем поручении | Обязательный стартовый шлюз |
| CD-011 | Не выполнять merge/rebase Coordination в main ради синхронизации; переносить только проверенные сводки и ссылки | Принято как рабочее правило | Diverged history и разделение назначений |
| CD-012 | Новые продуктовые task branches создавать от проверенного main SHA по отдельному заданию; CORE/UI не считать именами постоянных веток | Принято как рабочее правило | Старые refs отсутствуют |
| CD-013 | Полная SaaS-готовность остаётся NO-GO до прохождения Storage, API, Auth, Tenant fencing, Authorization и authenticated UI acceptance gates | Техническая рекомендация до owner acceptance конкретных архитектурных выборов | Два comprehensive reviews и Storage decision |

Прежние CD-001/CD-002 описывают историческую организацию двух постоянных веток и не должны применяться к новым задачам после merge. Они остаются в истории, не удалять.


---

## OSD — Storage decisions владельца, 2026-12-26

| ID | Решение | Статус | Постоянная запись |
|---|---|---|---|
| OSD-001 | Архитектура первой поставки: `single` — один активный app instance | Принято владельцем | `decisions/OWNER-STORAGE-DECISIONS-001.md` |
| OSD-002 | Временный single-server mode: `no` | Принято владельцем | То же |
| OSD-003 | Подтверждение записи: только после PostgreSQL `COMMIT` | Принято владельцем | То же |
| OSD-004 | Регион данных: `rf` — Российская Федерация | Принято владельцем | То же |
| OSD-005 | DR: `economy` — экономичная модель | Принято владельцем | То же |

**Не утверждены:** RPO/RTO, backup cadence/retention, RF providers/regions, BYTEA vs object storage, capacity/budget, downtime, key custody. Не додумывать и не заполнять числами без отдельного решения владельца.

**Связанный технический документ:** `architecture/ADR-STORAGE-002.md`. Это design baseline/proposal, не доказательство реализации. В частности, текущий legacy write-behind путь ещё не удовлетворяет commit-before-success.


---

## Решения владельца от 2026-12-27 — следующий этап CORE / DESIGN

| CD-20261227-01 | CORE продолжает только read-only P0-TI-00: production runtime evidence, ALS module identity, AST-backed Store consumer inventory и точная декомпозиция; без кода, тестов, CI, БД, SQL/DDL, веток и PR | Принято владельцем | Согласованный отчёт координатора по handoff CORE |
| CD-20261227-02 | Разрешена только отдельная реализация DESIGN UI-002 в `design/UI-002-skip-link-focus` от live main; один PR, без merge/deploy; UI-003 остаётся диагностикой | Принято владельцем | Явное согласие владельца на рекомендацию координатора |
| CD-20261227-03 | CORE может подготовить письменный план disposable PostgreSQL fixture; фактическое создание/подключение/запуск запрещены до отдельного разрешения | Принято владельцем | Явное согласие владельца на рекомендацию координатора |
| CD-20261227-04 | AUDIT-008/009 остаются критическим NO-GO для допуска реальных клиентских данных до независимого HTTP + PostgreSQL acceptance на точном SHA | Зафиксировано как обязательный release gate | Текущие audit handoffs и решение владельца |


## OSD-AUTH — решение владельца по управлению пользователями, 2026-12-28

| ID | Решение | Статус | Постоянная запись |
|---|---|---|---|
| OAD-001 | Двухуровневая модель: Platform Operator управляет пользователями платформы; Tenant Administrator — только пользователями своего Tenant | **Принято владельцем** | `decisions/OWNER-AUTH-DECISIONS-001.md` |

Текущий `/api/auth/users` остаётся Platform Operator-only до отдельной реализации tenant-scoped уровня. Требуются отдельные серверные полномочия и Tenant fencing для всех операций; это решение не разрешает merge, production-доступ или использование реальных клиентских данных.

---
## CD-014 — текущая маршрутизация рабочих веток — 2026-12-30

| Поток | Единственная активная ветка | PR | Статус |
|---|---|---|---|
| CORE | core/CORE-FIX-POSTGRES-PROVISIONING-20261230 | #172 | OPEN / DRAFT; exact-head automated workflows SUCCESS |
| DESIGN | design/DESIGN-FINDING2-WS-PAY-20261229 | #168 | OPEN / DRAFT; exact-head acceptance has failures/pending runs |

PR #171 и #167 закрыты без merge после переноса их изменений в #172 и #168. Старые постоянные refs из CD-002 не использовать. Текущие HEAD, compare и CI run IDs ведутся в LIVE_BRANCH_REGISTRY.md. Решение не разрешает merge, rebase, deployment или изменение main.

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
