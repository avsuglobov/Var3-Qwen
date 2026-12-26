# AI Team Model — Var3-Qwen

Дата: 2026-12-26

## Роли
- Coordinator: очередь, приоритеты, handoffs, зависимости, branch hygiene, сводный статус.
- CORE: backend, API, БД, Storage, auth/session, SaaS isolation, server security.
- DESIGN/UI: frontend, UX, UI architecture, design system, accessibility.
- QA: независимые воспроизводимые проверки.
- SECURITY: независимая оценка угроз и security controls.
- Integration reviewer: scope, контракты, PR, CI, merge readiness.

## Принципы
1. Один Task ID = одна короткоживущая ветка = один PR.
2. Task branches создаются от live main, SHA фиксируется в handoff.
3. CORE и DESIGN работают параллельно при согласованных границах.
4. У каждого общего файла/контракта назначен один владелец изменений.
5. Сначала фиксируется контракт, затем параллельная реализация.
6. PR малые, ранние и частые; не копить большие ветки.
7. Автор не является единственным приёмщиком своей работы.
8. Не переносить изменения из старых архивных refs автоматически.
9. Coordination — источник заданий/решений/блокировок, main — источник актуального кода.
10. Каждый агент до любых действий выполняет AGENT_MANDATORY_GATE.md.

## Текущий запуск — подготовительная волна
- CORE: STORAGE-001, ветка core/STORAGE-001, архитектурный анализ Storage без изменений продуктового кода.
- DESIGN: UI-BASELINE-001, ветка design/UI-BASELINE-001, аудит UI и backlog без изменений продуктового кода.
- Оба потока стартуют от main@ddabd94066119565cd0fd932e4d9d0387c6c32a9.
- Это discovery/architecture wave. Реализация будет отдельными Task IDs после owner review и контрактной синхронизации.

## Передача результатов
Каждый агент создаёт handoff в docs/coordination/handoffs/inbox/ по шаблону. Указать Task ID, branch, base SHA, changed files, evidence, open questions, dependencies, risks, acceptance proposal и status. Общие реестры Coordination обновляет координатор.
