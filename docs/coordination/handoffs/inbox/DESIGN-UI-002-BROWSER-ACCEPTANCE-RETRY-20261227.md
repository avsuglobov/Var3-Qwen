# DESIGN-UI-002-BROWSER-ACCEPTANCE-RETRY-20261227 — повторная попытка браузерной приёмки PR #137

- **Дата:** 2026-12-27
- **Роль:** DESIGN — Frontend Architecture, SaaS UX, Browser E2E, Accessibility
- **Task:** UI-002, только browser acceptance существующего PR #137
- **Статус:** **BLOCKED — checkout/browser execution unavailable**
- **PR:** https://github.com/avsuglobov/Var3-Qwen/pull/137
- **Task branch:** `design/UI-002-skip-link-focus`
- **Ожидаемый и фактический PR HEAD:** `0e71e0043be5fb44dbb783eb56d782a3016d8570`

## 1. Свежий preflight (эта попытка)

Live refs получены через GitHub API:

| Ref | Live SHA |
|---|---|
| `main` | `a31262264c97db5b0fa04ea3b80563a5a239b660` |
| `Coordination` | `cdc493cbd74f67789930063a9013d76e57a39e62` |
| `design/UI-002-skip-link-focus` | `0e71e0043be5fb44dbb783eb56d782a3016d8570` |

PR #137 повторно прочитан через GitHub API:
- state: OPEN;
- merged: false;
- base: `main` @ `a31262264c97db5b0fa04ea3b80563a5a239b660`;
- head: `design/UI-002-skip-link-focus` @ `0e71e0043be5fb44dbb783eb56d782a3016d8570`;
- head SHA точно совпадает с заданным ожидаемым SHA;
- PR diff по-прежнему содержит ровно два файла: `web/styles/globals.css` и `web/e2e/shell.check.mjs`.

Никакие ветки не создавались и не менялись. Реализация PR, `main`, backend/API/DB/SQL/infra и UI-003 не затрагивались.

## 2. Coordination gate

Документы прочитаны с live ref `Coordination` в рамках этой попытки:
- `AGENT_MANDATORY_GATE.md`
- `LIVE_BRANCH_REGISTRY.md`
- `MASTER_DEVELOPMENT_ROADMAP.md`
- `PROJECT_NEXT_STEPS.md`
- `BRANCH_SYNC_MATRIX.md`
- `README.md`
- `WORKSTREAMS.md`
- `HANDOFF_REGISTER.md`
- `DECISIONS.md`
- `BLOCKERS.md`
- `INTEGRATION_STATUS.md`
- `INTEGRATION_CONTRACTS.md`
- `BASELINE.md`
- `MIGRATION_REGISTER.md`
- `OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md`
- исходный handoff `handoffs/inbox/DESIGN-UI-002-IMPLEMENTATION-PR137-20261227.md`
- предыдущий handoff `handoffs/inbox/DESIGN-UI-002-BROWSER-ACCEPTANCE-PR137-20261227.md`

Owner decision разрешает UI-002 в пределах существующего PR и запрещает UI-003 implementation, merge и deployment. Coordination blocker/registry подтверждают, что dedicated shell browser acceptance оставалась незапущенной. Эта повторная попытка не трактует старый handoff как текущее доказательство: refs, PR и Actions были проверены заново.

## 3. Текущие CI на точном PR HEAD

Workflow runs повторно получены с фильтром exact commit SHA `0e71e0043be5fb44dbb783eb56d782a3016d8570`:

| Workflow | Run ID | Status | Conclusion |
|---|---:|---|---|
| CI | [52080000725](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52080000725) | completed | success |
| W-0.1 Migrations (PG16/PG17) | [52080000694](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52080000694) | completed | success |

Это CI evidence. Ни один из этих workflow не подменяет `npm run e2e:shell` или ручную browser acceptance.

## 4. Среда и воспроизводимая причина BLOCKED

Свежая проверка текущего execution runtime:

| Параметр | Результат |
|---|---|
| Working directory | `/` |
| Node.js | `v22.16.0` |
| npm | `10.9.2` |
| Git | `2.47.3` |
| Локальный checkout | Не найден в проверенных `/mnt/data`, `/workspace`, `/workspaces`, `/root`, `/tmp` |
| GitHub source network | Недоступен через git transport: DNS не разрешает `github.com` |

Свежая команда:

```bash
git ls-remote https://github.com/avsuglobov/Var3-Qwen.git refs/heads/main refs/heads/Coordination refs/heads/design/UI-002-skip-link-focus
```

Фактический результат:

```text
fatal: unable to access 'https://github.com/avsuglobov/Var3-Qwen.git/':
Could not resolve host: github.com
exit code: 128
```

GitHub API connector при этом доступен для чтения метаданных и файлов. Но API-доступ не предоставляет в этом runtime полноценный checkout репозитория и запускаемое приложение. Не стал собирать искусственный частичный checkout из отдельных файлов: это не было бы проверкой exact PR tree и могло бы дать ложный результат.

Версии из source metadata exact PR SHA:
- `web/package.json` задаёт `playwright: ^1.48.0`;
- `web/package-lock.json` фиксирует Playwright и playwright-core **1.65.1**.
- Фактически установленная версия Playwright не измерена, поскольку `npm ci` не запускался.
- Версия Chromium/браузера не измерена: браузерный бинарник и runtime недоступны.

## 5. Результаты команд

| Команда | Статус | Причина / результат |
|---|---|---|
| `npm ci` (в `web/`) | **NOT RUN / BLOCKED** | Нет checkout; GitHub git transport завершился DNS error |
| `npm run build` (в `web/`) | **NOT RUN / BLOCKED** | Нет exact source tree и установленных зависимостей |
| `npm run e2e:shell` (в `web/`) | **NOT RUN / BLOCKED** | Нет exact source tree, Playwright install и браузера |

Команды намеренно не запускались в случайной директории или на другой копии проекта: такой запуск не подтвердил бы заданный SHA.

## 6. Browser acceptance matrix

Все пункты — **BLOCKED / NOT RUN**, не PASS и не FAIL:

| Проверка | Результат |
|---|---|
| Первый Tab после открытия страницы | BLOCKED |
| Enter на Skip Link | BLOCKED |
| Фактический переход фокуса к `main#main` | BLOCKED |
| Последовательность Tab | BLOCKED |
| Последовательность Shift+Tab | BLOCKED |
| Видимость focus indicator | BLOCKED |
| Light theme | BLOCKED |
| Dark theme | BLOCKED |
| Viewport 375×800 | BLOCKED |
| Viewport 768×900 | BLOCKED |
| Viewport 1440×900 | BLOCKED |
| Reduced motion | BLOCKED |
| Browser console/page errors | NOT OBSERVED — browser session отсутствует |
| Screenshots | NOT CREATED — browser session отсутствует |
| Playwright traces | NOT CREATED — browser session отсутствует |

Никаких PASS/FAIL выводов о фактическом поведении интерфейса не сделано.

## 7. Что требуется для снятия блокировки

Исполнитель с GitHub git network access и Chromium/Playwright runtime должен:
1. Получить чистый checkout и проверить `git rev-parse HEAD` = `0e71e0043be5fb44dbb783eb56d782a3016d8570`.
2. В `web/` выполнить `npm ci`, `npm run build`, `npm run e2e:shell`; сохранить полные stdout/stderr и exit codes.
3. Зафиксировать фактические версии Node, npm, Playwright и browser.
4. Выполнить ручную клавиатурную проверку в обеих темах, всех трёх viewport и с reduced motion.
5. Сохранить screenshots, Playwright traces, browser console/page errors и точные пути артефактов.
6. Создать отдельный follow-up evidence handoff с результатами по каждому сценарию.

## 8. Итог и ограничения

- **Итог:** BLOCKED. Браузерная приёмка UI-002 не выполнена из-за отсутствия checkout и ошибки DNS `Could not resolve host: github.com`.
- PR #137 оставить OPEN / NOT MERGED до проверки координатором и отдельного решения владельца.
- Не считать UI-002 полностью проверенной; не принимать CI security E2E как замену shell E2E.
- UI-003 не реализовывался.
- Не менялись продуктовый код, тесты, чужие ветки, `main`, API/backend/DB/SQL/infra.
- Merge и deployment не выполнялись.
