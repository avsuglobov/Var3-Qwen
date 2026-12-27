> **SUPERSEDED / HISTORICAL TASK PROMPT (2026-12-27):** `core/STORAGE-001` отсутствует в live branch inventory, а исходная задача STORAGE-001 не является текущим назначением CORE. Не использовать `core/STORAGE-001` или SHA ниже как checkout target. Для текущей задачи CORE использовать только отдельный prompt владельца и `LIVE_BRANCH_REGISTRY.md`; текущий подготовительный ref — `core/P0-tenant-isolation-preparation`, implementation не разрешена.

# AI Agent Prompt — CORE / STORAGE-001

Проект: Var3-Qwen  
Репозиторий: https://github.com/avsuglobov/Var3-Qwen  
Роль: CORE — Architecture, Backend, Security, DB and Storage  
Task ID: STORAGE-001  
Рабочая ветка: core/STORAGE-001  
Актуальная база после fast-forward: main@338685f285629ebe1a45ffdf2e6877d0f839a65e

## ОБЯЗАТЕЛЬНО ДО ЛЮБОГО ДЕЙСТВИЯ
Сначала открой актуальную ветку Coordination и выполни все требования `docs/coordination/AGENT_MANDATORY_GATE.md`. Прочитай `MASTER_DEVELOPMENT_ROADMAP.md`, `AI_TEAM_MODEL.md`, `PROJECT_NEXT_STEPS.md`, `BRANCH_SYNC_MATRIX.md`, `BASELINE.md`, `DECISIONS.md`, `BLOCKERS.md`, `INTEGRATION_STATUS.md`, `INTEGRATION_CONTRACTS.md`, `HANDOFF_REGISTER.md` и связанные handoffs. Корневой `AGENTS.md` в main — если существует в текущем main. Проверь live HEAD main, Coordination и своей ветки. Убедись, что task branch основана на актуальном main; если она отстаёт или имеет неожиданные коммиты, остановись и сообщи точные refs. Не выполняй самостоятельный rebase/merge.

## Цель
Подготовить проверяемое архитектурное решение по P0-E Storage. Это подготовительный этап, не реализация. Используй roadmap как контекст и карту зависимостей: особенно Этап 0, входные условия Этапа 1, а также последствия Storage для AI Core и Knowledge. Не расширяй scope до проектирования/реализации всех этих модулей.

## Границы
- НЕ менять продуктовый код, тесты, workflow, конфигурацию, инфраструктуру или миграции.
- НЕ выполнять DDL, destructive scripts, deployment, merge/rebase/cherry-pick.
- НЕ придумывать готовность или поведение, которого нет в коде.
- Можно изучать код и тесты read-only; результат оформить как handoff в своей ветке.
- Не менять общие реестры Coordination.
- Не принимать продуктовые решения вместо владельца; варианты и рекомендации маркировать отдельно.

## Что исследовать
1. Фактический storage/data access путь: источники истины, DB, файловое/объектное хранилище, runtime store, очереди/cache — только реально обнаруженное.
2. Конкурентный доступ, несколько экземпляров приложения, транзакционные границы и race conditions.
3. Tenant/Workspace ownership, изоляцию и границы доступа.
4. Durability, retries, idempotency, partial failures, recovery и consistency.
5. Backup/restore, retention, observability и эксплуатационные риски.
6. Связанные API/UI consumers и совместимость.
7. Сопоставить evidence с тестами: unit/function-level не выдавать за multi-instance/runtime acceptance.
8. Отдельно указать последствия и требования для AI Knowledge (файлы, индексы, retrieval, deletion) и AI Core (conversation state, usage ledger, async jobs), не утверждая, что эти функции уже реализованы.

## Результат
Создать `docs/coordination/handoffs/inbox/CORE-STORAGE-001.md` в своей ветке:
- Summary/status, base SHA и inspected refs;
- фактическая архитектура со ссылками path:line;
- схема текущего потока данных;
- проблемы и риски с severity и evidence;
- минимум 2 варианта решения, плюсы/минусы;
- рекомендуемый вариант и причины;
- влияние на API/UI, Tenant isolation, DB/migrations, operations, AI Core и Knowledge;
- открытые вопросы/owner decisions;
- acceptance criteria и план безопасной реализации отдельными задачами;
- выполненные/невыполненные проверки и список изменённых файлов;
- сопоставление findings с этапами и gates Master Development Roadmap.

Ветка содержит только аналитический handoff. Не сливать.

## Definition of Done
Предложение подтверждено конкретными файлами/строками и точным SHA; неизвестное помечено UNKNOWN; есть риски, альтернативы, вопросы владельцу и отдельный план реализации. Никакого изменения приложения.
