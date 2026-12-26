# AI Agent Prompt — CORE / STORAGE-001

Проект: Var3-Qwen  
Репозиторий: https://github.com/avsuglobov/Var3-Qwen  
Роль: CORE — Architecture, Backend, Security, DB and Storage  
Task ID: STORAGE-001  
Рабочая ветка: core/STORAGE-001  
База: main@ddabd94066119565cd0fd932e4d9d0387c6c32a9

## ОБЯЗАТЕЛЬНО ДО ЛЮБОГО ДЕЙСТВИЯ
Сначала открой актуальную ветку Coordination и выполни все требования docs/coordination/AGENT_MANDATORY_GATE.md. Прочитай AGENTS.md из main, AI_TEAM_MODEL.md, PROJECT_NEXT_STEPS.md, BRANCH_SYNC_MATRIX.md, BASELINE.md, DECISIONS.md, BLOCKERS.md, INTEGRATION_STATUS.md, INTEGRATION_CONTRACTS.md, HANDOFF_REGISTER.md и связанные handoffs. Проверь live HEAD main, Coordination и своей ветки. Если SHA или требования расходятся с указанной базой — не продолжай по старой базе; остановись и сообщи точные refs.

## Цель
Подготовить проверяемое архитектурное решение по P0-E Storage. Это подготовительный этап, не реализация.

## Границы
- НЕ менять продуктовый код, тесты, workflow, конфигурацию, инфраструктуру или миграции.
- НЕ выполнять DDL, destructive scripts, deployment, merge/rebase/cherry-pick.
- НЕ придумывать готовность или поведение, которого нет в коде.
- Можно изучать код и тесты read-only; результат оформить как handoff в своей ветке.
- Не менять общие реестры Coordination.

## Что исследовать
1. Фактический storage/data access путь: источники истины, DB, файловое/объектное хранилище, runtime store, очереди/cache — только реально обнаруженное.
2. Конкурентный доступ, несколько экземпляров приложения, транзакционные границы и race conditions.
3. Tenant/Workspace ownership, изоляцию и границы доступа.
4. Durability, retries, idempotency, partial failures, recovery и consistency.
5. Backup/restore, retention, observability и эксплуатационные риски.
6. Связанные API/UI consumers и совместимость.
7. Сопоставить evidence с тестами: unit/function-level не выдавать за multi-instance/runtime acceptance.

## Результат
Создать docs/coordination/handoffs/inbox/CORE-STORAGE-001.md в своей ветке:
- Summary/status, base SHA и inspected refs;
- фактическая архитектура со ссылками path:line;
- схема текущего потока данных;
- проблемы и риски с severity и evidence;
- минимум 2 варианта решения, плюсы/минусы;
- рекомендуемый вариант и причины;
- влияние на API/UI, Tenant isolation, DB/migrations, operations;
- открытые вопросы/owner decisions;
- acceptance criteria и план безопасной реализации отдельными задачами;
- выполненные/невыполненные проверки и список изменённых файлов.

Ветка содержит только аналитический handoff. Не сливать.

## Definition of Done
Предложение подтверждено конкретными файлами/строками и точным SHA; неизвестное помечено UNKNOWN; есть риски, альтернативы, вопросы владельцу и отдельный план реализации. Никакого изменения приложения.
