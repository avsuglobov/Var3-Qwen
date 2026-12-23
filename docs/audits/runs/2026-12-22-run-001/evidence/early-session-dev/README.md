# Артефакты ранней сессии — вариант dev (workspace/run-evidence-dev, 09:24)

Повтор ранней сессии против dev-окружения: тот же методический контур (curl + jar cookie),
идентификаторы `dev-iso-task-a-1`, задача `DevA-Secret-Task`. Результат идентичен основной ранней сессии:
список из B-контекста содержит задачу A (tasks-b.json), GET возвращает тело (idor-b.json) —
и это также НЕ воспроизводится в контролируемых прогонах run-001 (см. `../same-user-2ws.out`).

Объяснение то же: запросы выполнялись в default-namespace из-за перезаписи/потери cookie при переключениях;
межарендаторского пересечения нет. Статус — NOT REPRODUCIBLE.

| Файл | Содержимое |
|---|---|
| bootstrap.json | 200, bootstrap-админ (id b8633dad-2822-4fef-ad6e-aacd4248a356) |
| cookies.txt | jar curl-сессии dev-сервера (сессия истекла) |
| idor-b.json | GET задачи A вернул тело DevA-Secret-Task |
| tasks-b.json | список из B содержит задачу A |
