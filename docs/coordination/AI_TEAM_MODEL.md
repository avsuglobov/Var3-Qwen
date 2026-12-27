# AI Team Model — Var3-Qwen

**Дата актуализации:** 2026-12-27  
**Единая дорожная карта:** [MASTER_DEVELOPMENT_ROADMAP.md](MASTER_DEVELOPMENT_ROADMAP.md)

## Роли
- **Coordinator:** очередь, приоритеты, handoffs, зависимости, branch hygiene, сводный статус и обновление общих реестров.
- **CORE:** backend, API, БД, Storage, auth/session, SaaS isolation, server security и технические контракты.
- **DESIGN/UI:** frontend, UX, UI architecture, design system, accessibility и UI/API consumer map.
- **AI:** AI provider/model gateway, AI runtime, context, knowledge, agents и usage metering; отдельные Task IDs после архитектурных gates.
- **QA:** независимые воспроизводимые проверки и acceptance evidence.
- **SECURITY:** независимая оценка угроз, изоляции, секретов и security controls.
- **Integration reviewer:** scope, контракты, PR, CI, merge readiness и регрессии.

## Принципы
1. Один Task ID = одна ограниченная задача = одна task branch = один PR (для задач реализации).
2. Task branches создаются/обновляются только от проверенного live main; SHA фиксируется в handoff.
3. CORE и DESIGN могут работать параллельно при разделённом scope и согласованных контрактах.
4. У каждого общего файла/API/data contract назначен один владелец изменений.
5. Сначала фиксируется контракт, затем параллельная реализация.
6. PR небольшие; интегрировать регулярно, не копить большие ветки.
7. Автор не является единственным приёмщиком своей работы.
8. Не переносить изменения из старых архивных refs автоматически.
9. Coordination — источник задач/решений/блокировок/roadmap; main — источник актуального кода.
10. Каждый агент до любых действий выполняет `AGENT_MANDATORY_GATE.md` целиком.
11. Рекомендации не являются owner decisions; неизвестное помечать UNKNOWN.
12. Ни один этап roadmap не считается завершённым только по факту кода или зелёного CI — нужны acceptance evidence.

## Текущая волна — состояние на 2026-12-27

- **CORE:** P0 Tenant/Workspace isolation — получен подготовительный отчёт, требуется подробная декомпозиция; implementation не разрешена.
- **DESIGN:** UI-002/UI-003 — получена подготовка; требуется точный handoff с reproduction steps и acceptance; implementation не разрешена.
- Подготовительные refs `core/P0-tenant-isolation-preparation` и `design/UI-002-003-preparation` существуют и совпадают с `main@a31262264c97db5b0fa04ea3b80563a5a239b660`; собственных implementation commits нет.
- Постоянные `saas/w4-product-foundation`, `design/UI-BASELINE-001`, `UI-frontend` отсутствуют. Новые task branches — только от live main и после отдельного owner approval. Подробно: `LIVE_BRANCH_REGISTRY.md`.
- Результаты текущей волны — handoffs и acceptance proposal; не код, не merge approval.

## Порядок следующей волны
1. Coordinator принимает и сопоставляет handoffs CORE и DESIGN.
2. Совместные вопросы API/data/auth оформляются в contract register и decisions.
3. QA и SECURITY независимо проверяют наиболее рискованные claims.
4. Владелец принимает архитектурные решения и выбирает ограниченные задачи реализации.
5. Только после этого создаются новые implementation Task IDs/PRs.

## Передача результатов
Каждый агент создаёт уникальный handoff в `docs/coordination/handoffs/inbox/` по шаблону. Указать Task ID, role, branch, base SHA, inspected refs, changed files, evidence, open questions, dependencies, risks, acceptance proposal, roadmap stage/gate и status. Общие реестры Coordination обновляет координатор.

## Live repository audit refresh — 2026-12-26 22:56 +07:00

## Current role and task state

CORE and DESIGN/UI are responsibility roles, not permanent branch names. QA and SECURITY are defined independent-review roles; they do not imply an existing separate chat or permanent qa/* branch. Coordinator owns live registers and consolidates handoffs. Integration reviewer independently checks contracts, PR and CI readiness.

STORAGE-001, UI-BASELINE-001, STORAGE-002 and UI-SCENARIO-MAP-001 are complete as analytical handoffs and stored in Coordination. Their completion is not runtime acceptance and does not authorize implementation. Later comprehensive/inventory handoffs from main are copied into Coordination inbox. Current product baseline main@338685f285629ebe1a45ffdf2e6877d0f839a65e. No active CORE/UI task branch exists until a new Task ID is assigned and created from freshly verified main.
---

## Обязательная сквозная дисциплина Coordination — решение владельца 2026-12-27

Для всех ИИ-агентов, включая CORE и DESIGN, действует единый обязательный цикл:
1. До работы проверить live Coordination SHA и прочитать gate, roadmap, next steps, реестры решений/блокеров/контрактов, baseline, migration register и относящиеся к задаче handoffs.
2. Сверить назначение с уже выполненными работами, текущими зависимостями и owner approvals; записать стартовые SHA и план до первого действия.
3. Во время работы вести фактический журнал действий, изменений и проверок.
4. После каждого этапа создать уникальный handoff в `docs/coordination/handoffs/inbox/` непосредственно в Coordination. В нём указать итог, точные SHA, файлы, PR/commits, проверки и evidence, риски, blockers, NOT RUN и следующий шаг.
5. Проверить доступность handoff в live Coordination и передать координатору ссылку и commit SHA. Если не получилось записать — BLOCKED; задача не считается завершённой.
6. Общие roadmap и реестры обновляет координатор, не отдельные агенты. Агенты не переписывают чужие handoffs и не создают дубликаты планов.
7. Никакая запись отчёта не означает разрешение на merge в main или снятие owner/security/DB/payment/production gates.

Координатор обязан после каждого handoff проверить факты и обновить только затронутые существующие сводные документы: HANDOFF_REGISTER, PROJECT_NEXT_STEPS, INTEGRATION_STATUS, BLOCKERS, DECISIONS и MASTER_DEVELOPMENT_ROADMAP. При отсутствии влияния документ не меняется. Детальный gate: `AGENT_MANDATORY_GATE.md`.
