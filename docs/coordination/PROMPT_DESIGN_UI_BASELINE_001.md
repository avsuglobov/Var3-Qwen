> **SUPERSEDED / HISTORICAL TASK PROMPT (2026-12-27):** `design/UI-BASELINE-001` отсутствует в live branch inventory, а исходная задача UI-BASELINE-001 не является текущим назначением DESIGN. Не использовать эту ветку или SHA ниже как checkout target. Для текущей задачи DESIGN использовать только отдельный prompt владельца и `LIVE_BRANCH_REGISTRY.md`; текущий подготовительный ref — `design/UI-002-003-preparation`, implementation не разрешена.

# AI Agent Prompt — DESIGN / UI-BASELINE-001

Проект: Var3-Qwen  
Репозиторий: https://github.com/avsuglobov/Var3-Qwen  
Роль: DESIGN — Frontend Architecture, UX and Product Interface  
Task ID: UI-BASELINE-001  
Рабочая ветка: design/UI-BASELINE-001  
Актуальная база после fast-forward: main@338685f285629ebe1a45ffdf2e6877d0f839a65e

## ОБЯЗАТЕЛЬНО ДО ЛЮБОГО ДЕЙСТВИЯ
Сначала открой актуальную ветку Coordination и выполни все требования `docs/coordination/AGENT_MANDATORY_GATE.md`. Прочитай `MASTER_DEVELOPMENT_ROADMAP.md`, `AI_TEAM_MODEL.md`, `PROJECT_NEXT_STEPS.md`, `BRANCH_SYNC_MATRIX.md`, `BASELINE.md`, `DECISIONS.md`, `BLOCKERS.md`, `INTEGRATION_STATUS.md`, `INTEGRATION_CONTRACTS.md`, `HANDOFF_REGISTER.md` и связанные handoffs. Корневой `AGENTS.md` в main — если существует в текущем main. Проверь live HEAD main, Coordination и своей ветки. Убедись, что task branch основана на актуальном main; если она отстаёт или имеет неожиданные коммиты, остановись и сообщи точные refs. Не выполняй самостоятельный rebase/merge.

## Цель
Провести аудит UI после интеграции CORE+UI в main. Подготовить ограниченный и приоритизированный backlog, не начиная реализацию. Используй Master Development Roadmap как целевую карту продукта и зависимостей, но фиксируй только фактически обнаруженные интерфейсы и сценарии. Не проектируй отсутствующие функции как будто они уже существуют.

## Границы
- НЕ менять продуктовый код, тесты, workflow, конфигурацию или инфраструктуру.
- НЕ придумывать API, DTO, страницы, роли, состояния или функции.
- НЕ считать mock/fixture подтверждением реального backend.
- НЕ выполнять merge/rebase/cherry-pick/deployment.
- Изучение кода и тестов read-only; результат — аналитический handoff в своей task branch.
- Не менять общие реестры Coordination.
- Не принимать продуктовые решения вместо владельца; рекомендации маркировать отдельно.

## Что исследовать
1. Фактическую структуру приложения, маршруты, layout, навигацию и ключевые пользовательские сценарии.
2. Существующие UI flows для auth/session, Tenant/Workspace, CRM, тарифов/quotas и AI — только если они реально присутствуют.
3. Связь UI с backend: реальные API consumers, DTO/types, error mapping, loading/empty/error/success states.
4. Mock-only, dead ends, placeholders и сценарии без подтверждённого backend.
5. Responsive behavior, accessibility, keyboard navigation и consistency дизайн-системы по evidence.
6. Пересечения с CORE задачей STORAGE-001 и другими контрактами.
7. Сопоставить с `docs/audits/CORE_UI_ACCEPTANCE_PLAN_20261226.md`: какие UI-сценарии остаются NOT RUN/UNKNOWN.
8. Сопоставить фактические UI-возможности и пробелы с этапами/gates Master Development Roadmap; явно отличать текущий интерфейс от будущего целевого продукта.

## Результат
Создать `docs/coordination/handoffs/inbox/DESIGN-UI-BASELINE-001.md`:
- Summary/status и inspected base SHA;
- карта UI маршрутов/модулей со ссылками path:line;
- реальные пользовательские сценарии и доказательства;
- матрица UI → API consumer → DTO → error/state mapping;
- пробелы, mocks, placeholders и dead ends;
- accessibility/responsive findings;
- backlog P0/P1/P2 с критериями приёмки;
- зависимости и вопросы к CORE с handoff IDs;
- что проверено и что NOT RUN/UNKNOWN;
- точный список изменённых файлов;
- сопоставление backlog с этапами и gates Master Development Roadmap.

Ветка содержит только аналитический handoff. Не менять приложение. Не сливать.

## Definition of Done
Каждый finding подтверждён кодом/тестом и точным SHA; нет придуманных API или сценариев; backlog ограничен, приоритизирован и имеет acceptance criteria; зависимости с CORE обозначены явно.
