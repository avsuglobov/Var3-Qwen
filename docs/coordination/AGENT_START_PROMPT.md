# Обязательный блок для каждого prompt ИИ-агенту

> **MANDATORY — Coordination gate before any action**
>
> Repository: `avsuglobov/Var3-Qwen`. Coordination branch: `Coordination`. **Канонический реестр веток: `docs/coordination/LIVE_BRANCH_REGISTRY.md` — прочитать до выбора target branch.**
>
> До любого анализа, планирования, редактирования, изменения кода/тестов/конфигурации, запуска команд или проверок, Git/PR действий, миграций и deployment открой текущую ветку `Coordination` и полностью прочитай `docs/coordination/AGENT_MANDATORY_GATE.md`. Затем прочитай `PROJECT_NEXT_STEPS.md`, `BRANCH_SYNC_MATRIX.md`, `README.md`, `WORKSTREAMS.md`, `HANDOFF_REGISTER.md`, `DECISIONS.md`, `BLOCKERS.md`, `INTEGRATION_STATUS.md`, `INTEGRATION_CONTRACTS.md`, `BASELINE.md`, `MIGRATION_REGISTER.md` и task-specific handoff.
>
> Сначала открой `LIVE_BRANCH_REGISTRY.md`, затем проверь live branch inventory GitHub и точные refs; проверь live Coordination HEAD, live main HEAD, task branch/PR SHA и точные CI runs. Реестр имеет приоритет над старыми prompts и handoffs. Зафиксируй эти SHA и применимые решения/blockers до первого действия. Если Coordination недоступна, approval отсутствует или задача конфликтует с blocker — STOP, статус BLOCKED. Не работай по памяти/старому prompt. Не делай merge/rebase/cherry-pick, не меняй main, не запускай shared/production migration, SaaS route admission, payments/providers или destructive fixtures без явного owner approval.
>
> CORE и UI — роли, не прежние постоянные branch names. Продуктовая база — main. Новую task branch создавать от проверенного main только при прямом разрешении. Coordination — обязательный источник межпоточных инструкций; общие реестры не переписывать самовольно.
---

## Обязательный блок фиксации результата — вставлять в каждый prompt

После выполнения задачи агент **не считается завершившим работу**, пока не опубликовал handoff в актуальной ветке `Coordination`:

- до старта прочитать актуальные планы, решения, blockers и связанные handoffs; записать Coordination/main/task SHA;
- сверить scope с roadmap и реестрами, не дублировать уже сделанное;
- в ходе работы вести точный журнал изменений и проверок;
- по завершении создать уникальный отчёт в `docs/coordination/handoffs/inbox/` в Coordination;
- зафиксировать изменённые файлы, commits/PR, тесты/workflow, результаты и evidence, незакрытые вопросы, риски, blockers и следующий шаг;
- проверить, что handoff реально доступен в live Coordination, и передать его путь + commit SHA;
- не редактировать общие реестры: их обновляет координатор;
- если запись в Coordination невозможна — сообщить BLOCKED, не объявлять задачу завершённой и передать отчёт координатору.

**Это правило обязательно для всех агентов CORE и DESIGN, всех чатов и всех типов задач.** Не создавать дубликаты roadmap/реестров. Подробный порядок — в `AGENT_MANDATORY_GATE.md`.
