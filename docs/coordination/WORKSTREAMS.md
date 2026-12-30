# Рабочие потоки CORE и DESIGN

**Ветки:** CORE и DESIGN — роли, не постоянные refs; актуальные существующие ветки и правила создания task branches — только в [LIVE_BRANCH_REGISTRY.md](LIVE_BRANCH_REGISTRY.md). На live snapshot 2026-12-27 постоянные `saas/w4-product-foundation`, `design/UI-BASELINE-001` и `UI-frontend` отсутствуют. Не использовать эти имена как target. Новые ветки `core/<TASK-ID>-<slug>` / `design/<TASK-ID>-<slug>` создаются от live `main` только по отдельному owner approval.

# Рабочие потоки CORE и UI-FRONTEND

## CORE — SaaS foundation

**Ветка:** см. `LIVE_BRANCH_REGISTRY.md`; постоянной ветки CORE нет

Зона ответственности:
- серверная архитектура и бизнес-логика SaaS;
- Tenant/Workspace lifecycle и серверный контекст;
- БД, схемы, миграции и транзакционные механизмы;
- tenant isolation, безопасность, аутентификация и авторизация;
- тарифы, entitlements, квоты, AI usage и коммерческие серверные контракты;
- API, DTO, ошибки, webhooks, интеграции и фоновые процессы;
- backend-тесты и системные проверки в рамках CORE.

CORE не изменяет UI-компоненты и frontend-сценарии.

## UI-FRONTEND

**Ветка:** см. `LIVE_BRANCH_REGISTRY.md`; постоянной ветки DESIGN нет

Зона ответственности:
- страницы, компоненты, визуальная система и навигация;
- пользовательские сценарии, формы, таблицы и панели;
- адаптивность, доступность и интерактивность;
- frontend state, client-side validation и обработка ошибок;
- подключение к API только по проверенным контрактам;
- UI/e2e/a11y проверки в пределах frontend.

UI не меняет серверную бизнес-логику, API, БД, миграции или серверную авторизацию.

## Общая зона взаимодействия

Общая зона не означает совместное владение кодом. Она включает:
- согласование API/DTO и ошибок;
- отображение серверных состояний в UI;
- безопасную обработку ролей и разрешений;
- сценарии регистрации Tenant, активации и выбора Workspace;
- тарифы, AI usage, поддержку, импорт и интеграции;
- совместные критерии готовности и приёмки.

## Правила передачи

1. Инициатор создаёт уникальный handoff ID: `CORE-UI-###` или `UI-CORE-###`.
2. В запросе указывает точный SHA своей ветки и ссылки на файлы/контракты.
3. Адресат подтверждает получение и уточняет спорные места до реализации.
4. Инициатор не считает задачу выполненной до ответа адресата и проверки результата.
5. Если задача затрагивает обе зоны, каждая сторона меняет только свою часть.
6. При противоречии между owner-решением и техническим предложением вопрос передаётся владельцу.

## Что агент обязан проверять перед началом задачи

- HEAD своей ветки;
- HEAD второй рабочей ветки;
- текущий `Coordination`;
- свежие handoff-файлы в обеих рабочих ветках и в Coordination inbox;
- статус PR и CI, если они относятся к задаче;
- не изменился ли контракт с момента последней проверки.

## Не допускается

- создавать фиктивную успешную интеграцию на mock-данных в production path;
- считать UI-видимость проверкой серверных прав;
- придумывать поля API, enum, роли, тарифные значения и лимиты;
- трактовать Draft PR как доступный production-контракт;
- объявлять работу интегрированной до разрешённого объединения и совместной проверки.


## Актуализация рабочих потоков после merge CORE + UI — 2026-12-26

CORE и UI остаются ролями/компетенциями, но их прежние постоянные refs `saas/w4-product-foundation` и `UI-frontend` отсутствуют. CORE и UI кодовые изменения теперь оцениваются относительно текущего `main`; новая task branch создаётся от проверенного main SHA только по отдельному заданию. Не направлять агентов в старые branch names.

Coordination — отдельный обязательный центр заданий и межпоточных договорённостей. Перед любой задачей каждый агент проходит [AGENT_MANDATORY_GATE.md](AGENT_MANDATORY_GATE.md), фиксирует live Coordination/main SHA и читает применимый handoff/blockers/decisions. Агент не редактирует общие реестры; передаёт отдельный handoff в inbox. Все межпоточные контракты требуют подтверждения обеих сторон.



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
## Current workstream routing — 2026-12-30

Текущая маршрутизация supersedes исторические branch references в этом документе. См. LIVE_BRANCH_REGISTRY.md.

- CORE: единственная активная ветка core/CORE-FIX-POSTGRES-PROVISIONING-20261230, PR #172, HEAD d7923f07efae9d34ff782cc299849800274b5af9. Все пять перечисленных exact-head workflow runs SUCCESS.
- DESIGN: единственная активная ветка design/DESIGN-FINDING2-WS-PAY-20261229, PR #168, HEAD 3a5be3849607860af8c29e39262b302dd33a329f. Migrations PASS; CORE hosted и CI security E2E FAIL; CI завершился FAILURE на shell regressions (AppSerif Cyrillic, skip-link, focus-ring color, /team redirect, Ctrl+K timeout); CORE hosted FAILURE из-за отсутствующего provisioning helper; UI-002 12/12 passed, evidence 24 files uploaded. UI audit run 52667794995 остаётся IN_PROGRESS.
- main: c15ca8b6ab5675f7aba7fd9c8c42bfd10a545c48.
- Coordination до этой серии обновлений: 96bf262b1e5f6b474997606c056de84bc14a6df6.

PR #167/#171 закрыты unmerged; изменения перенесены в #168/#172. Их исходные ветки отсутствуют в текущем branch inventory. Новые ветки/PR не создавать; main не менять; DESIGN не синхронизировать автоматически с main.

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

### Workstream disposition

- Tenant isolation: implementation/CI evidence on main is present; independent evidence review is pending. Do not mark AUDIT-008/009 closed.
- Storage: next planned slice S2-00 inventory/contract freeze, followed by S2-01 durable async mutation contract; implementation approval is separate.
- DESIGN/UI: PR #168 is merged; remaining accessibility findings and authenticated journey acceptance are follow-ups, not active PR work.
- CORE: PR #172 is merged; no active CORE task branch/PR remains.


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

The AST artifact is now downloaded and available to the coordinator: workflow run #52697274530, artifact `core-ast-b93751331bd12a7b7e32db38946447afdaf5383e`, artifact ID `18218926717`, 921,148 bytes. It contains summary, call/import graphs, route-store reachability, source inventory, Store callsites and Store factories. Summary: 610 source files, 3,276 imports, 0 unresolved imports, 44,740 calls, 220 unresolved calls, 362 Store callsites, 416 Store factory calls, 180 route roots, 53 routes reaching Store; diagnostics=0.

Initial coordinator triage: 160/220 unresolved edges originate in tests and 60/220 in non-test source. Non-test edges include production modules/routes adjacent to tenant-sensitive boundaries, including `lib/server/api-keys.ts`, `lib/server/search/index.ts`, `lib/server/storage/postgres.ts`, AI provider/mail/Telegram paths, workspace routes/switch, payment webhook and SaaS product-block route. This is preliminary file-level triage, not a completed semantic classification; do not dismiss unresolved edges wholesale.

External review flags remaining acceptance gaps for workers/schedulers, AI knowledge isolation, CRM triggers, outbound event consumers, public routes, API-level cross-tenant search and non-Postgres driver fallback. These are unverified paths, not proven vulnerabilities.

### Updated next actions
1. Coordinator/engineering: classify all 60 non-test unresolved edges first, then remaining 160 test edges; link each to source/callsite and record whether tenant-sensitive, dynamically imported, callback/injected dependency, framework/library or analyzer limitation.
2. Add adversarial acceptance for worker context switching, AI knowledge isolation, CRM trigger boundaries and outbound event delivery; include public routes and API search where relevant.
3. Reassess AUDIT-008/009 only after evidence is attached and independently reviewed. Customer-data admission remains NO-GO until explicit owner decision.


## Tenant isolation remediation branch — 2026-12-30

- **Work branch:** `core/CORE-TENANT-ISOLATION-REGRESSION-20261230` (created directly from `main` at `b93751331bd12a7b7e32db38946447afdaf5383e`; initial branch HEAD verified at that SHA).
- **GitHub task:** [Issue #174 — Tenant isolation regression suite for F-01/F-02/F-03](https://github.com/avsuglobov/Var3-Qwen/issues/174).
- **Scope:** fix confirmed findings F-01 (worker lifecycle fence), F-02 (File/SQLite storage boundary / fail-closed Tenant runtime), and F-03 (public Widget AI usage attribution), with mandatory production-level regression tests. Also add adversarial coverage for public routes, API search, asynchronous outbound delivery, CRM/STT boundaries, and concurrent/restarted worker execution where supported by the real harness.
- **Required evidence:** deterministic tests against production code and PostgreSQL/HTTP boundaries; run relevant unit/type/lint checks and PG16/PG17 acceptance; record exact commit SHA, CI run URLs, test results, and remaining gaps. No mock may bypass the authorization boundary.
- **Guardrails:** work only in the named branch; no additional branch/PR, no force-push, no merge, and no changes to `main`. Do not mark AUDIT-008/009 resolved and do not lift customer-data admission NO-GO until fixes and independent evidence are reviewed.
- **Execution status:** task published in Issue #174 and GitHub Copilot was explicitly pinged; implementation/CI completion is **not yet verified**. Branch was still at its base SHA when last checked.
