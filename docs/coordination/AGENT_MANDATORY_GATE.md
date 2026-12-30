# Обязательный стартовый шлюз для всех ИИ-агентов Var3-Qwen

**Статус:** обязательное правило владельца от 2026-12-26. **Координационная ветка:** `Coordination`.

## 1. Запрет до прохождения шлюза
До чтения актуальной Coordination и стартовой сверки агенту запрещено начинать анализ задачи, планирование реализации, редактирование, генерацию/изменение кода, тестов или конфигурации, запуск команд/тестов, миграции, Git/PR операции, deployment или изменение внешних систем. Разрешено только получить доступ к репозиторию и прочитать этот регламент. Если Coordination недоступна — остановиться со статусом BLOCKED, не работать по памяти.

## 2. Обязательные действия перед каждой задачей
1. Открыть именно текущую ветку `Coordination` и проверить её live HEAD SHA.
2. Прочитать полностью: этот файл; `MASTER_DEVELOPMENT_ROADMAP.md`; `PROJECT_NEXT_STEPS.md`; `BRANCH_SYNC_MATRIX.md`; `README.md`; `WORKSTREAMS.md`; `HANDOFF_REGISTER.md`; `DECISIONS.md`; `BLOCKERS.md`; `INTEGRATION_STATUS.md`; `INTEGRATION_CONTRACTS.md`; `BASELINE.md`; `MIGRATION_REGISTER.md`; назначенный handoff и связанные документы.
3. Проверить live `main` HEAD, целевую task branch/PR (если есть), последние CI runs на точных SHA и фактические контракты/файлы задачи.
4. Проверить новые owner decisions, blockers, approvals, acceptance criteria и изменения среды после исходной постановки.
5. До любого изменения или запуска проверки зафиксировать стартовую запись: задача/scope, роль, Coordination SHA, main SHA, task branch/SHA, прочитанные документы, решения и blockers, план, разрешения, acceptance/evidence.
6. Получить отдельное разрешение владельца для owner decisions, межпоточных контрактов, миграций, общей БД, security, payments, SaaS route admission и иных gated actions.

## 3. Обязательная остановка
Остановиться и выставить BLOCKED, если Coordination недоступна; SHA нельзя подтвердить; задача противоречит owner decision; отсутствует handoff/approval/test identity/fixture; baseline изменился и влияние не оценено; contract/acceptance неоднозначен; действие затрагивает production/shared data, секреты, оплату, миграции или необратимые изменения без отдельного разрешения. Нельзя самостоятельно снимать blocker или придумывать approval.

## 4. Ветки и запись
- `main` — источник истины для текущего продукта/кода.
- `Coordination` — обязательный источник задач, handoffs, контрактов, решений, blockers и очередности.
- `archive/*` — исторические неизменяемые refs.
- CORE/UI — роли, а не старые постоянные branch names. Новую task branch создавать от проверенного main только по явному заданию.
- Не менять чужие ветки и общие реестры Coordination. Входящую передачу сохранять отдельным файлом с уникальным ID в `docs/coordination/handoffs/inbox/`; сводные реестры обновляет координатор.
- Merge/rebase/cherry-pick/force-push, изменение main, release, migration, production/staging DDL, route cutover, payment/provider activation требуют отдельного явного разрешения владельца.

## 5. Отчёт
Указать стартовый/конечный SHA, изменённые файлы/ветки, команды и workflow run IDs, PASS/FAIL/BLOCKED/SKIPPED/NOT RUN, evidence, реализованное/проверенное/предложенное/неизвестное, contract/handoff IDs, новые/снятые blockers и необходимость owner acceptance. Не переносить PASS со старого SHA на новый.

## 6. Обязательный текст в каждом prompt
«До любого анализа, планирования, редактирования или запуска проверок прочитай `MASTER_DEVELOPMENT_ROADMAP.md` и выполни `docs/coordination/AGENT_MANDATORY_GATE.md` в ветке `Coordination` целиком. Не начинай задачу до фиксации стартовой сверки и проверки blocker/approval. Если документ недоступен или требование невыполнимо — остановись со статусом BLOCKED».

## 7. Техническое ограничение
Это обязательное процессное правило владельца, но сам Markdown не блокирует технически запуск кода. Для жёсткого enforcement нужны repository rules/required checks; текущая конфигурация не подтверждена. Не заявлять о технической блокировке, пока она не настроена и проверена.
---

## 8. Обязательный цикл фиксации работы в Coordination — правило владельца от 2026-12-27

Это правило обязательно для **всех ИИ-агентов и всех ролей**, прежде всего CORE и DESIGN, независимо от чата, модели, исполнителя, типа задачи и того, является работа аналитической или реализационной.

### До начала любой работы
1. Получить live HEAD ветки `Coordination` и читать документы именно с этого HEAD.
2. Прочитать полностью этот gate, `MASTER_DEVELOPMENT_ROADMAP.md`, `PROJECT_NEXT_STEPS.md`, `BRANCH_SYNC_MATRIX.md`, `README.md`, `WORKSTREAMS.md`, `HANDOFF_REGISTER.md`, `DECISIONS.md`, `BLOCKERS.md`, `INTEGRATION_STATUS.md`, `INTEGRATION_CONTRACTS.md`, `BASELINE.md`, `MIGRATION_REGISTER.md`, а также назначенное задание и связанные handoffs.
3. Сверить задачу с roadmap, очередностью, решениями владельца, зависимостями, открытыми блокерами и уже выполненной работой. Не дублировать закрытые задачи и не продолжать устаревший план.
4. Зафиксировать стартовый baseline: Coordination SHA, main SHA, task branch/PR SHA, Task ID, роль, scope, прочитанные документы, решения, blockers, approvals, план и acceptance.
5. Если нет доступа к Coordination, нельзя проверить SHA или обязательные документы, есть конфликт планов либо отсутствует обязательное разрешение — STOP/BLOCKED. Запрещено работать по памяти или старому prompt.

### Во время работы
1. Не выходить за согласованный scope. Новые задачи, решения и зависимости записывать как предложения, не исполнять без согласования.
2. Вести фактический журнал: что проверено/изменено, где, на каком SHA, какими командами или действиями, результат и ссылка на evidence.
3. Статусы различать строго: PLANNED, IN PROGRESS, IMPLEMENTED, TESTED, VERIFIED, ACCEPTED BY OWNER, BLOCKED, NOT RUN. Реализация не равна проверке; проверка не равна приёмке владельцем.
4. При изменении main, Coordination, контракта, blocker или owner decision повторно оценить влияние. Не переносить PASS и выводы на новый SHA без повторной проверки.

### После каждого завершённого этапа и перед остановкой/передачей
1. Каждый агент обязан сохранить полный handoff-отчёт в `docs/coordination/handoffs/inbox/` в ветке `Coordination` с уникальным Task ID/отчётным ID. Отчёт включает стартовые и конечные SHA, scope, изменённые файлы, commits/PR, выполненные действия, команды/workflow IDs, PASS/FAIL/BLOCKED/SKIPPED/NOT RUN, ссылки на evidence, остаточные риски, решения, новые/снятые blockers, невыполненное и следующий шаг.
2. Для аналитической задачи явно написать, что код/тесты/CI/БД не менялись и не запускались, если это так. Для реализации указать точные commit SHA и PR.
3. Если агент не может записать файл непосредственно в Coordination, он обязан остановиться перед объявлением задачи завершённой, сохранить отчёт в доступном месте, сообщить BLOCKED и предоставить координатору точный файл/содержание для публикации. Нельзя молча считать передачу завершённой.
4. Агент не редактирует общие сводные документы и реестры. Он создаёт только свой уникальный handoff. Координатор после проверки обновляет `HANDOFF_REGISTER.md`, `PROJECT_NEXT_STEPS.md`, `INTEGRATION_STATUS.md`, `BLOCKERS.md`, `DECISIONS.md` и/или roadmap — только те, на которые реально влияет результат.
5. Перед закрытием этапа агент проверяет, что handoff доступен по ссылке в live Coordination, и сообщает его путь, commit SHA и статус. Если запись не подтверждена — статус не выше READY FOR COORDINATOR REVIEW.

### Защита от потери и конфликтов
- Coordination — единый обязательный источник планов, задач, решений, handoffs и статусов; main — единственный источник продуктового кода.
- Не создавать копии roadmap и повторные файлы одного назначения. Обновлять существующие сводные документы на месте; новые handoff-файлы создавать только как отдельные отчёты с уникальными ID.
- Не выполнять force-push, merge/rebase/cherry-pick Coordination в main, не изменять main и не менять чужие handoffs без отдельного разрешения.
- Если Coordination HEAD изменился во время подготовки записи, перечитать актуальный HEAD и повторить безопасную запись; не перезаписывать чужие изменения.
- Markdown-регламент сам по себе не блокирует технически действия. Фактический enforcement через branch protection/required checks должен быть отдельно настроен и проверен.


## 7. Канонический реестр веток — обязательное правило

До выбора checkout/target branch агент обязан открыть `LIVE_BRANCH_REGISTRY.md` в текущей live ветке `Coordination` и сверить его с актуальным GitHub branch inventory. Этот реестр имеет приоритет над любыми названиями веток в старых prompts, handoffs и исторических разделах документов. CORE и DESIGN — роли, а не постоянные ветки. На snapshot 2026-12-27 постоянные refs `saas/w4-product-foundation`, `design/UI-BASELINE-001` и `UI-frontend` отсутствуют; существующие `core/P0-tenant-isolation-preparation` и `design/UI-002-003-preparation` — только подготовительные refs, не разрешение на реализацию. Новую ветку `core/<TASK-ID>-<slug>` или `design/<TASK-ID>-<slug>` можно создавать только по отдельному owner approval и от exact live `main` SHA. Если branch отсутствует, SHA расходится или назначение неоднозначно — BLOCKED; не создавать/не подменять refs самостоятельно.

---
## 8. Live branch routing override — 2026-12-30

Эта запись supersedes dated branch examples in older sections. Before every task, fetch current GitHub refs; the authoritative registry is LIVE_BRANCH_REGISTRY.md.

Current active targets:
- CORE: core/CORE-FIX-POSTGRES-PROVISIONING-20261230 / PR #172 / HEAD d7923f07efae9d34ff782cc299849800274b5af9.
- DESIGN: design/DESIGN-FINDING2-WS-PAY-20261229 / PR #168 / HEAD 3a5be3849607860af8c29e39262b302dd33a329f.

PR #167 and #171 are closed unmerged after consolidation; their source branch refs are absent from the current branch inventory. main is c15ca8b6ab5675f7aba7fd9c8c42bfd10a545c48. Do not use the preparation refs or old permanent branch names listed in historical instructions. Do not create branches/PRs, change main, rebase or merge without explicit owner approval.

---

## Coordinator refresh — 2026-12-30 after PR #168 merge

Проверено через GitHub API непосредственно перед этим обновлением.

- `main@b93751331bd12a7b7e32db38946447afdaf5383e`; PR #168 CLOSED / MERGED в этот merge commit.
- PR #172 CLOSED / MERGED в `2b4f353168c288c4a045cbc4c2119d3a9000ec23`.
- PR #167 и #171 CLOSED / NOT MERGED; их изменения консолидированы в #168 и #172. Не использовать как активные targets.
- Branch search не находит refs `design/DESIGN-FINDING2-WS-PAY-20261229` и `core/CORE-FIX-POSTGRES-PROVISIONING-20261230`: считать merged task branches удалёнными/отсутствующими; не пересоздавать.
- Exact pre-merge DESIGN HEAD `6c6fe083...`: CI #52693437338 SUCCESS (16/16 jobs, включая PG16/PG17 suites); UI audit #52693437386 SUCCESS на PG16/PG17. В отчётах UI audit остаются accessibility follow-up findings: PG16 31 critical / 16 important snapshots; PG17 31 critical / 15 important snapshots.
- На merge commit `b937513...` post-merge CI #52697274406 и CORE hosted #52697274530 были IN_PROGRESS при проверке. PASS не заявлять до завершения.
- `Coordination` остаётся доступной веткой; этот refresh касается только координационной документации. Перед новой реализацией обязателен fresh preflight live refs/SHAs/PR/CI. Новая ветка или PR этим обновлением не разрешены.


---

## Current routing and evidence override — 2026-12-30

Current main: `b93751331bd12a7b7e32db38946447afdaf5383e`. Live refs: `main` and `Coordination` only; no open PRs. #168/#172 merged; #167/#171 closed unmerged and their source refs absent. Do not use prior dated branch routing instructions as active targets. Post-merge CI and CORE E2E passed, but independent Tenant evidence review remains required; no agent may self-close AUDIT-008/009 or lift customer-data NO-GO.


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

- **Work branch:** `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`, created directly from `main` at `b93751331bd12a7b7e32db38946447afdaf5383e`.
- **GitHub task:** [Issue #174](https://github.com/avsuglobov/Var3-Qwen/issues/174).
- **Scope:** fix F-01 worker lifecycle fence, F-02 File/SQLite Tenant storage boundary, and F-03 public Widget AI usage attribution. Mandatory real regression tests; also cover public routes, API search, outbound async delivery, CRM/STT and concurrent/restarted workers where supported.
- **Evidence gate:** deterministic production-code HTTP/PostgreSQL tests; relevant unit/type/lint checks and PG16/PG17 acceptance; report exact commit SHA, CI URLs, results and remaining gaps. Never mock around Tenant authorization.
- **Guardrails:** only the named branch; no extra branch/PR, force-push, merge, or main changes. AUDIT-008/009 remain OPEN; customer-data admission remains NO-GO pending independent evidence and review.
- **Status:** Issue #174 published and Copilot pinged; implementation and CI are not yet verified. Branch HEAD was still the base SHA at last check.
