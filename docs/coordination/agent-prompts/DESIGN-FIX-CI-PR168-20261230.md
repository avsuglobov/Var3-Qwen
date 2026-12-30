# DESIGN — исправить CI в PR #168

Работать только в существующей ветке `design/DESIGN-FINDING2-WS-PAY-20261229` (PR #168).

## Исправления
1. Устранить отказ workspace guard в `web/e2e/lib/ui-audit-db-safety.mjs`: разрешить `root === GITHUB_WORKSPACE`, но требовать, чтобы destructive cleanup target `.data` был строго вложен в workspace.
2. Сохранить проверки canonical/real path, traversal и symlink escape. Не разрешать удаление самого workspace, sibling/outside paths или произвольных директорий.
3. Добавить регрессионные тесты: root равен workspace; .data — дочерний путь; вложенный root; target равен workspace; outside/sibling/traversal; symlink escape; отсутствующий run context/opt-in.
4. Проверить SAFE-UI-FIXTURE: уникальная БД/ресурсы на каждый run и attempt, owner marker, проверка PG major и identity до любых destructive операций, cleanup только принадлежащих текущему run ресурсов.
5. Не использовать shared/global fixture, фиксированные имена или broad TRUNCATE/CASCADE. Сохранить все UI и accessibility assertions.
6. Запустить focused safety tests и полный UI browser audit на PostgreSQL 16 и 17. Исправить найденные реальные причины падений, а не маскировать их skip/continue-on-error.

## Завершение
- Изменения и коммиты — только в существующей ветке PR #168.
- Указать HEAD SHA, список файлов, результаты тестов и ссылку на CI для PG16/17.
- Не создавать ветки/PR, не менять CORE ветки, не force-push, не переписывать историю и не сливать в main.
- Не запускать дополнительные аудиты; задача — починить текущие CI failures.
- Использовать только disposable job-local PostgreSQL; не затрагивать production/shared/staging/customer/payment данные.
