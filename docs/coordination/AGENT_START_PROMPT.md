# Обязательный блок для каждого prompt ИИ-агенту

> **MANDATORY — Coordination gate before any action**
>
> Repository: `avsuglobov/Var3-Qwen`. Coordination branch: `Coordination`.
>
> До любого анализа, планирования, редактирования, изменения кода/тестов/конфигурации, запуска команд или проверок, Git/PR действий, миграций и deployment открой текущую ветку `Coordination` и полностью прочитай `docs/coordination/AGENT_MANDATORY_GATE.md`. Затем прочитай `PROJECT_NEXT_STEPS.md`, `BRANCH_SYNC_MATRIX.md`, `README.md`, `WORKSTREAMS.md`, `HANDOFF_REGISTER.md`, `DECISIONS.md`, `BLOCKERS.md`, `INTEGRATION_STATUS.md`, `INTEGRATION_CONTRACTS.md`, `BASELINE.md`, `MIGRATION_REGISTER.md` и task-specific handoff.
>
> Проверь live Coordination HEAD, live main HEAD, task branch/PR SHA и точные CI runs. Зафиксируй эти SHA и применимые решения/blockers до первого действия. Если Coordination недоступна, approval отсутствует или задача конфликтует с blocker — STOP, статус BLOCKED. Не работай по памяти/старому prompt. Не делай merge/rebase/cherry-pick, не меняй main, не запускай shared/production migration, SaaS route admission, payments/providers или destructive fixtures без явного owner approval.
>
> CORE и UI — роли, не прежние постоянные branch names. Продуктовая база — main. Новую task branch создавать от проверенного main только при прямом разрешении. Coordination — обязательный источник межпоточных инструкций; общие реестры не переписывать самовольно.
