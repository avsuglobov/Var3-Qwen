# DESIGN — завершить UI acceptance в PR #167 и исправить CI в PR #168

Работать только в существующих ветках PR #167 и PR #168. Новых веток и PR не создавать.

## PR #167 — UI-002 browser acceptance
1. Запустить dedicated `e2e:shell` browser acceptance на точном HEAD PR #167 с screenshots/traces.
2. Проверить first-Tab skip-link visibility, видимый focus indicator, Enter-навигацию к `main#main`, forward/reverse Tab, light/dark themes, viewport matrix и reduced-motion.
3. Исправить реальные дефекты реализации или теста; skip-link должен быть скрыт вне keyboard focus и видим при `:focus-visible`.
4. Сохранить узкий scope PR #167; не расширять redesign без подтверждённой необходимости.
5. Зафиксировать точный HEAD SHA, результаты acceptance, screenshots/traces и CI run URL. Не заявлять PASS, если acceptance не запускался или завершился ошибкой.

## PR #168 — workspace guard и SAFE-UI-FIXTURE
1. Устранить отказ workspace guard в `web/e2e/lib/ui-audit-db-safety.mjs`: разрешить `root === GITHUB_WORKSPACE`, но требовать, чтобы destructive cleanup target `.data` был строго вложен в workspace.
2. Сохранить проверки canonical/real path, traversal и symlink escape. Не разрешать удаление самого workspace, sibling/outside paths или произвольных директорий.
3. Добавить регрессионные тесты: root равен workspace; .data — дочерний путь; вложенный root; target равен workspace; outside/sibling/traversal; symlink escape; отсутствующий run context/opt-in.
4. Проверить SAFE-UI-FIXTURE: уникальная БД/ресурсы на каждый run и attempt, owner marker, проверка PG major и identity до любых destructive операций, cleanup только принадлежащих текущему run ресурсов.
5. Не использовать shared/global fixture, фиксированные имена или broad TRUNCATE/CASCADE. Сохранить все UI и accessibility assertions.
6. Запустить focused safety tests и полный UI browser audit на PostgreSQL 16 и 17. Исправить реальные причины падений, не маскировать их skip/continue-on-error.

## Завершение
- PR #167 — изменения только в его существующей ветке; PR #168 — изменения только в его существующей ветке.
- Указать HEAD SHA, список файлов, результаты тестов и CI-ссылки отдельно для каждого PR.
- Не создавать ветки/PR, не менять CORE ветки, не force-push, не переписывать историю и не сливать в main.
- Не запускать дополнительные аудиты; задача — завершить указанную browser acceptance и исправить текущие CI failures.
- Использовать только disposable job-local PostgreSQL; не затрагивать production/shared/staging/customer/payment данные.
