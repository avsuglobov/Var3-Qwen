# Var3-Qwen — Coordination

**Назначение:** общий информационный контур параллельной разработки CORE и UI-FRONTEND.  
**Ветка:** `Coordination`  
**Базовая ветка при создании:** `main`  
**Дата создания:** 2026-12-26

## 1. Для чего нужна эта ветка

Coordination хранит согласованную информацию, которая нужна обоим направлениям:
- границы ответственности;
- актуальные зависимости между CORE и UI;
- согласованные API и интеграционные контракты;
- передачи задач между агентами;
- решения, блокировки и общий статус интеграции.

Это **не третья ветка разработки приложения**.

## 2. Рабочие ветки — актуальный источник

Единственный актуальный реестр всех существующих, подготовительных, аудиторских и архивных refs: [LIVE_BRANCH_REGISTRY.md](LIVE_BRANCH_REGISTRY.md). Старые имена веток ниже по историческим материалам не являются рабочими target. На текущем live inventory CORE и DESIGN не имеют постоянных implementation branches; новые короткоживущие task branches создаются от проверенного `main` только по отдельному owner approval.

## 3. Доступ и правила изменений

Оба агента обязаны читать:
1. `Coordination`;
2. `saas/w4-product-foundation`;
3. `UI-frontend`.

При этом:
- CORE изменяет только свою рабочую ветку;
- UI-FRONTEND изменяет только свою рабочую ветку;
- оба агента могут создавать **отдельные уникальные файлы передачи** в `docs/coordination/handoffs/inbox/`, если их среда и права GitHub это позволяют;
- агенты не редактируют общие сводные документы Coordination и не перезаписывают файлы другого агента;
- координатор проекта сводит входящие передачи в общие реестры;
- если агент не может записать передачу в Coordination, он обязан сохранить её в своей ветке и явно сообщить второму агенту, где она находится.

Чтение чужой ветки не даёт права менять её.

## 4. Обязательная проверка свежести

Перед каждой задачей, которая затрагивает API, данные, авторизацию, Tenant/Workspace, тарифы, пользовательский сценарий или интеграцию:
- проверить текущие HEAD обеих рабочих веток;
- просмотреть изменения после последнего зафиксированного SHA;
- проверить соответствующие handoff-записи;
- отличать реализованное от проверенного, согласованного и интегрированного;
- зафиксировать проверенный SHA и дату.

Не считать старый отчёт доказательством текущего состояния ветки.

## 5. Статусы

Использовать следующие статусы:
- **Предложена** — запрос сформирован, но ещё не принят адресатом.
- **Принята** — адресат подтвердил задачу и объём.
- **В работе** — выполнение началось.
- **Готова к проверке** — результат представлен, но не принят.
- **Проверена** — проверка выполнена, результат зафиксирован.
- **Принята владельцем** — владелец подтвердил результат, если такое подтверждение требуется.
- **Заблокирована** — продолжение зависит от внешнего решения или результата.
- **Отменена** — задача снята с выполнения с указанием причины.
- **Интегрирована** — изменения объединены в явно разрешённую целевую ветку и совместно проверены.

## 6. Правило интеграции

Рабочие ветки и Coordination не сливаются в `main` автоматически. Любое объединение рабочих веток, изменение целевой ветки PR, применение миграций или включение SaaS-маршрутов требует отдельного решения владельца.

## 7. Структура

- `WORKSTREAMS.md` — роли и границы.
- `INTEGRATION_CONTRACTS.md` — согласованные интерфейсы между направлениями.
- `HANDOFF_REGISTER.md` — сводный реестр передач.
- `DECISIONS.md` — решения и их статус.
- `BLOCKERS.md` — блокировки и открытые вопросы.
- `INTEGRATION_STATUS.md` — общий статус.
- `BASELINE.md` — исходный снимок веток на момент создания.
- `HANDOFF_TEMPLATE.md` — шаблон отдельной передачи задачи.
- `handoffs/inbox/` — отдельные входящие handoff-файлы, по одному файлу на передачу.
- `CORE_INVENTORY.md` — функциональная карта серверной ветки CORE.
- `UI_INVENTORY.md` — функциональная карта интерфейсной ветки UI.
- `MIGRATION_REGISTER.md` — общий реестр пакетов, зависимостей, решений и очередности переноса.

## 8. Принцип достоверности

Каждое утверждение о реализации должно иметь источник: ветка, commit SHA, файл, PR или запуск проверки. Продуктовые требования и архитектурные предложения не являются доказательством реализации.


## 9. Восстановление и текущий режим работы — 2026-12-26

Ветка `Coordination` восстановлена из `archive/2026-12-26/coordination-source` на точном HEAD `e2c5a24f6c5e54f2e7b4a6f22ce55343bfca5bf8`. Это исходный снимок, а не синхронизированная копия текущего `main`.

Текущий `main` на момент восстановления: `4e1afe6b6c4865db24d14efd1e0b73bec19a619c`. Git compare показывает divergence: Coordination ahead 94 / behind 1118; merge base `749a4048ad5149a409767a757aa6336c1cc1f78`. Счётчики обозначают коммиты, а не степень готовности.

**Рабочее правило:** Coordination остаётся отдельной активной веткой только для координационной документации. Не выполнять автоматический merge, rebase или cherry-pick в `main`. CORE и UI уже интегрированы в `main`; прежние названия их веток выше являются историческим baseline. Перед новым handoff сверять фактические SHA и не переносить старые статусы без проверки.


## 10. Единая точка входа для агентов и текущая структура веток

Перед любым действием все агенты обязаны выполнить [AGENT_MANDATORY_GATE.md](AGENT_MANDATORY_GATE.md). Краткий блок для prompt находится в [AGENT_START_PROMPT.md](AGENT_START_PROMPT.md). Актуальная очередность работ — [PROJECT_NEXT_STEPS.md](PROJECT_NEXT_STEPS.md), а источники истины и refs — [BRANCH_SYNC_MATRIX.md](BRANCH_SYNC_MATRIX.md).

После объединения CORE + UI продуктовая база — `main`; постоянные refs `saas/w4-product-foundation` и `UI-frontend` отсутствуют. CORE и UI — роли/потоки ответственности, не действующие branch names. Coordination остаётся отдельной рабочей веткой только для координационных документов. Не сливать её в main и не rebasing ради выравнивания истории.



## Актуализация после объединения CORE + UI — 2026-12-26

Этот блок заменяет прежние предположения о постоянных ветках CORE/UI в исторических разделах выше.

- Продуктовый код: `main@0be84292106b04046bd8529abe0de197321bc96d` на момент branch inventory. CORE и UI уже объединены в main; старые refs `saas/w4-product-foundation` и `UI-frontend` отсутствуют.
- Координация: отдельная ветка `Coordination`; до начала этой документальной синхронизации её HEAD был `30ba387290e92d6a162eaa73cd2fc8ea2df003db`. Новые документы и текущие записи создаются только здесь.
- Сравнение перед синхронизацией: diverged, Coordination ahead 96 / behind 1123; merge base `749a4048ad5149a409767a757aa6336c1cc1f78d`. Это не повод сливать или перебазировать ветки.
- Временные audit refs и archive refs не являются рабочими ветками. Полный состав и SHA — в `BRANCH_SYNC_MATRIX.md`.
- CI на main SHA `0be84292106b04046bd8529abe0de197321bc96d`: run [51958690704](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51958690704) был in_progress при проверке. Итоговый PASS не заявлять до завершения и проверки jobs.
- Полная runtime/browser приёмка объединённого продукта не подтверждена; acceptance plan содержит NOT RUN до появления фактических run reports.

**Обязательное правило:** до любого действия агент читает `AGENT_MANDATORY_GATE.md` и актуальные координационные документы. При недоступности Coordination — BLOCKED. CORE/UI являются ролями; новая продуктовая task branch создаётся от проверенного main только по отдельному заданию. Coordination не merge/rebase в main.


## 11. Параллельная работа CORE и DESIGN без накопления merge-конфликтов

Общие инструкции агентов находятся в корневом [AGENTS.md](../../AGENTS.md) ветки main. После обновления CORE и DESIGN работают не в постоянных ветках, а в короткоживущих task branches от актуального main: `core/<TASK-ID>-<slug>` и `design/<TASK-ID>-<slug>`. Один Task ID — одна задача — один PR. Перед стартом обязателен [AGENT_MANDATORY_GATE.md](AGENT_MANDATORY_GATE.md).

Параллельная работа допускается при раздельном scope. Для общих файлов и API-контрактов заранее назначается один владелец, второй поток получает handoff и согласованный контракт. Интегрировать небольшие PR регулярно; не копить большие ветки. После merge обычные task branches можно удалять, поскольку PR и commit history остаются в GitHub. Архивные refs сохраняются только для важных исторических снимков/evidence.



## AI team, governance and active parallel tasks — 2026-12-26

- [AI_TEAM_MODEL.md](AI_TEAM_MODEL.md) — роли и правила взаимодействия.
- [GITHUB_GOVERNANCE_PLAN.md](GITHUB_GOVERNANCE_PLAN.md) — целевые правила GitHub и фактические ограничения подключения.
- [PROMPT_CORE_STORAGE_001.md](PROMPT_CORE_STORAGE_001.md) — задание CORE / STORAGE-001.
- [PROMPT_DESIGN_UI_BASELINE_001.md](PROMPT_DESIGN_UI_BASELINE_001.md) — задание DESIGN / UI-BASELINE-001.

Подготовительные task branches созданы от main SHA ddabd94066119565cd0fd932e4d9d0387c6c32a9:
- core/STORAGE-001
- design/UI-BASELINE-001

Обе задачи — discovery/architecture only: продуктовый код, тесты, workflow, конфигурация и инфраструктура не меняются. Результат — handoff с evidence и acceptance proposal. После проверки актуального live Coordination и main агент обязан подтвердить стартовые SHA; при изменении базы остановиться и согласовать обновление.

Удаление двух дублирующих integration refs одобрено владельцем, но не выполнено: доступное GitHub-подключение не предоставляет delete branch/ref action. Равенство SHA подтверждено; подробности в GITHUB_GOVERNANCE_PLAN.md. Четыре archive refs сохраняются.

Rulesets не созданы: чтение GitHub API показало пустой список rulesets, а доступные инструменты не имеют операции создания/обновления. Нужна настройка владельцем в GitHub UI либо подключение с соответствующими admin actions. Не считать регламент Markdown технической блокировкой.


## 12. Единая дорожная карта разработки — 2026-12-26

Главный план этапов, зависимостей и критериев готовности платформы: [MASTER_DEVELOPMENT_ROADMAP.md](MASTER_DEVELOPMENT_ROADMAP.md). Он задаёт целевую последовательность и не является разрешением на реализацию. Текущие задания CORE и DESIGN — только discovery/architecture; их prompts содержат прямую ссылку на roadmap и ограничивают scope.

Актуальные активные task branches: `core/STORAGE-001` и `design/UI-BASELINE-001`. Обе ветки fast-forward обновлены до `main@338685f285629ebe1a45ffdf2e6877d0f839a65e`; собственных коммитов до обновления не было. Прежние упоминания постоянных веток `saas/w4-product-foundation` и `UI-frontend` выше являются историческими и не действуют.
---

## 13. Обязательный цикл для всех агентов — правило владельца 2026-12-27

Coordination — не архив и не факультативная справка. Это обязательный рабочий источник для **каждого агента CORE и DESIGN** и любого другого ИИ-агента проекта.

- До любой работы агент читает актуальные документы Coordination, проверяет live SHA, сверяет план, уже выполненные задачи, решения владельца, blockers, контракты и зависимости. Без этого работа не начинается.
- Во время работы агент фиксирует фактические действия и доказательства.
- После каждого этапа агент публикует отдельный handoff с итогами, изменёнными файлами, точными SHA, проверками, evidence, незавершёнными пунктами и следующим шагом в `docs/coordination/handoffs/inbox/`.
- Агент проверяет, что handoff доступен в live Coordination. Если запись невозможна — BLOCKED и передача координатору; не объявлять задачу завершённой.
- Общие планы и реестры обновляет координатор на месте; агенты не создают дубли и не переписывают чужие отчёты.
- Запись результата не даёт разрешения на изменение main, merge, миграцию, deployment или снятие blocker.

См. обязательный подробный порядок в [AGENT_MANDATORY_GATE.md](AGENT_MANDATORY_GATE.md), краткий prompt в [AGENT_START_PROMPT.md](AGENT_START_PROMPT.md) и поля отчёта в [HANDOFF_TEMPLATE.md](HANDOFF_TEMPLATE.md).


## Актуальное правило refs — 2026-12-27

Перед стартом любого агента приоритет имеет [LIVE_BRANCH_REGISTRY.md](LIVE_BRANCH_REGISTRY.md), проверенный через live GitHub API. Если сведения в старых handoffs, таблицах или prompt расходятся с ним, старые сведения считаются историческими. CORE и DESIGN — роли; существующие preparation branches не дают разрешения на реализацию. Все отсутствующие refs запрещено использовать или создавать без отдельного задания владельца.


---

## 14. Owner-approved current execution order — 2026-12-27

Актуальное решение владельца и точные задания агентам находятся в [OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md](OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md).

- CORE: только read-only P0-TI-00; PostgreSQL fixture — только письменный план.
- DESIGN: разрешена отдельная реализация только UI-002 в новой task branch от live main; один PR, без merge/deploy.
- UI-003: диагностика без реализации.
- AUDIT-008/009: критические блокеры; SaaS customer-data admission — NO-GO до независимого HTTP + PostgreSQL acceptance.

**Важно:** упоминания активных `core/STORAGE-001`, `design/UI-BASELINE-001` и прежних SHA в разделах выше — исторические и superseded. Текущие refs определяет только [LIVE_BRANCH_REGISTRY.md](LIVE_BRANCH_REGISTRY.md), проверенный непосредственно через GitHub.


---

## 15. Единый реестр готовности SaaS к запуску — 2026-12-27

Главная сводка двух независимых аудитов, внешней AI Launch Readiness Roadmap, действующих решений владельца и зависимостей между работами: [SAAS_LAUNCH_READINESS_REGISTER.md](SAAS_LAUNCH_READINESS_REGISTER.md).

Этот реестр является living document: координатор обновляет его по проверенным handoff/PR/CI evidence и точным SHA. Он не заменяет `MASTER_DEVELOPMENT_ROADMAP.md` и не выдаёт разрешение на реализацию.

Текущая позиция:
- `main@bf9391cc7f2c772fd0f2587098a0793fb3f18394`;
- AUDIT-008/009 остаются NO-GO для допуска реальных клиентских данных до независимого HTTP + PostgreSQL acceptance;
- CORE — только read-only P0-TI-00 и письменный план disposable PostgreSQL fixture;
- DESIGN — UI-002 в существующем PR #137, browser acceptance требуется повторить на актуальном PR HEAD; UI-003 только диагностика;
- никакие merge, deployment, DB/SQL, миграции, SaaS admission или платежные действия не разрешены этим реестром.

---
## 16. Live branch status — 2026-12-30

Проверенный актуальный inventory и точные SHA находятся в LIVE_BRANCH_REGISTRY.md. На момент этой сверки активны только две рабочие ветки:

- CORE: core/CORE-FIX-POSTGRES-PROVISIONING-20261230, PR #172, HEAD d7923f07efae9d34ff782cc299849800274b5af9; пять exact-head workflow runs — SUCCESS.
- DESIGN: design/DESIGN-FINDING2-WS-PAY-20261229, PR #168, HEAD 3a5be3849607860af8c29e39262b302dd33a329f; migrations PASS, CORE hosted FAIL, CI завершился FAILURE на shell regressions (AppSerif Cyrillic, skip-link, focus ring, /team redirect, Ctrl+K timeout); CORE hosted упал из-за отсутствующего provisioning helper; 12 UI-002 сценариев прошли, 24 screenshots/traces загружены. UI audit ещё выполнялся на момент последней сверки.

main на c15ca8b6ab5675f7aba7fd9c8c42bfd10a545c48. DESIGN branch diverged (33 ahead / 33 behind); CORE branch 17 ahead / 0 behind. PR #167/#171 закрыты без merge после переноса изменений; их исходные refs отсутствуют в live branch inventory.

Все более ранние сведения о ветках, PR и разрешениях в документах ниже этой записи читать как историю, если они расходятся с LIVE_BRANCH_REGISTRY. Не создавать новых веток/PR, не синхронизировать автоматически DESIGN с main, не изменять main и не выполнять merge/deployment без отдельного разрешения владельца.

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

### Current coordinator summary

Current product baseline: `b93751331bd12a7b7e32db38946447afdaf5383e`. No open PRs and no active product task branches. Post-merge CI + CORE hosted E2E are PASS. Tenant HTTP acceptance PG16/PG17: 72/72 each. Independent Tenant evidence review is the immediate next action; customer-data admission remains NO-GO pending that review and owner decision. Storage S2-00 is next after review.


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
