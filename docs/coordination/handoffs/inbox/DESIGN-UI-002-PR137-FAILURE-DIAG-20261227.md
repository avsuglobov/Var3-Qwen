# DESIGN-UI-002-PR137-FAILURE-DIAG-20261227 — диагностика browser acceptance

- Дата: 2026-12-27
- Роль: DESIGN — Frontend Architecture / Browser E2E / Accessibility
- PR: https://github.com/avsuglobov/Var3-Qwen/pull/137
- Branch: `design/UI-002-skip-link-focus`
- Исходный обязательный HEAD: `400b05fc196badbc473d77c95d5341b6069433db`
- Конечный HEAD: `400b05fc196badbc473d77c95d5341b6069433db` (без изменений)
- Статус: **DIAGNOSED / UI-002 ASSERTIONS PASS IN CI / FULL E2E FAIL / NO CODE CHANGE / READY FOR COORDINATOR REVIEW**

## 1. Стартовый gate и baseline

На момент старта:
- live `main`: `bf9391cc7f2c772fd0f2587098a0793fb3f18394`;
- live `Coordination`: `9b7c1fb7328228e9468632a9e459c62e3bb5d88f`;
- PR #137: OPEN / NOT MERGED;
- PR head branch: `design/UI-002-skip-link-focus`;
- live branch HEAD = PR head SHA = `400b05fc196badbc473d77c95d5341b6069433db`;
- PR base ref: `main`;
- PR metadata base SHA: `a31262264c97db5b0fa04ea3b80563a5a239b660`.

Обязательный HEAD совпал, поэтому диагностика продолжена. Ветка и PR не изменялись.

Compare live main → PR head:
- status: `diverged`;
- ahead_by: 12;
- behind_by: 2;
- merge base: `a31262264c97db5b0fa04ea3b80563a5a239b660`.

PR не основан на актуальном live main; отстаёт на два коммита. Rebase, merge, update branch не выполнялись.

## 2. Точная причина красного CI

Проверен CI run [52108240422](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422), exact head SHA `400b05fc196badbc473d77c95d5341b6069433db`.

Failing job:
- name: `e2e-безопасность (R4 / R4b / R5)`;
- job ID: `161124956306`;
- failing step: `UI-002 browser keyboard acceptance (Tab / Enter / Shift+Tab)`;
- step exit: 1;
- job conclusion: failure.

**Ключевое уточнение по фактическому логу:** несмотря на имя failing step, ни одна UI-002 assertion не упала. В логах есть 48 строк `ok UI-002...` (12 комбинаций × 4 проверки); все проверки прошли:
- первый Tab фокусирует Skip Link;
- ссылка видима и находится в viewport;
- Enter переводит на `#main`, фокус оказывается на `main#main`;
- следующий Tab и Shift+Tab сохраняют видимый focus ring;
- light и dark theme;
- viewport 375×800, 768×900, 1440×900;
- reduced-motion `no-preference` и `reduce`.

**Общий процесс `npm run e2e:shell` завершился с exit code 1 позже, на трёх иных shell assertions:**

1. Кириллическое лицо шрифтов:
   - assertion: `шрифты: у всех трёх семейств загружено кириллическое лицо (U+400-45F)`;
   - фактический вывод для AppSerif содержит Latin unicode ranges (`U+0-FF`, `U+131`, и т. д.), но не подтверждает Cyrillic range;
   - соседняя проверка кириллического глифа заголовка через `document.fonts.check` прошла.
   - В рамках этой задачи причина на уровне font assets/loading не исследовалась глубже: это не UI-002.

2. Legacy route `/team`:
   - assertion: `/team редиректит на /agents?tab=team` с заголовком `AI-сотрудники` и beta badge;
   - проверка завершилась FAIL.
   - Тест находится в общем shell suite, вне UI-002.

3. Command palette search:
   - перед timeout прошли Ctrl+K и поиск «задач»;
   - затем тест заполнил `[cmdk-input]` текстом `тариф`;
   - точный failing assertion: ожидание `[data-testid^=search-result]` visible;
   - Playwright stack: `web/e2e/shell.check.mjs:309:14`;
   - `TimeoutError: Timeout 8000ms exceeded`;
   - процесс завершился с exit code 1.

Таким образом, фактический CI failure — **общий E2E suite падает на font/route/search checks после того, как UI-002 keyboard matrix уже прошла**. Нельзя описывать это как подтверждённый дефект Tab, Enter, Shift+Tab, focus-visible или main focus.

Смежные проверки в том же job:
- `npm ci`: success;
- Playwright Chromium install: success;
- production build: success;
- fail-closed TAC keyring guard: success;
- ephemeral TAC keyring provision: success;
- UI-002 keyboard assertions: все PASS;
- security R4/R4b/R5: SKIPPED, поскольку предшествующий шаг `e2e:shell` завершился failure;
- keyring cleanup: success.

Другие jobs run 52108240422:
- quality/typecheck/lint/Vitest/color checks/AI eval/build: success;
- PostgreSQL 16: success;
- PostgreSQL 17: success.

Артефакты run 52108240422: API вернул пустой список. Screenshots/traces отсутствуют.

## 3. Заключение по scope и двум workflow файлам

Сравнение `main@bf9391cc...` с PR HEAD выявило ровно четыре файла:

| Файл | Diff | Заключение |
|---|---:|---|
| `web/styles/globals.css` | +2 / -2 | UI-002 Skip Link style |
| `web/e2e/shell.check.mjs` | +174 / -7 | UI-002 browser matrix + диагностический сбор состояния; также содержит существующие общие shell checks |
| `.github/workflows/ci.yml` | +7 / -1 | Вне первоначального двухфайлового UI-002 scope |
| `.github/workflows/ui-audit.yml` | +5 / 0 | Вне первоначального двухфайлового UI-002 scope |

### 3.1 `.github/workflows/ci.yml`

Patch содержит два изменения:

1. Push trigger расширен с `branches: [main]` до `branches: ['**']`. Это включает CI на push во все ветки, а не только на main; PR trigger в main сохраняется. Следствие — дополнительные CI запуски на feature/work branches.
2. Добавлен шаг `npm run e2e:shell`, условно для веток `design/*`, в job безопасности после TAC keyring setup и перед security R4/R4b/R5.

Предполагаемая цель — запускать UI-002 browser acceptance на DESIGN push/PR в окружении, где Next.js уже имеет ephemeral TAC keyring.

Фактическое влияние на security gates:
- новый E2E шаг стоит в том же последовательном job перед R4/R4b/R5;
- при ошибке `e2e:shell` GitHub Actions по умолчанию пропускает последующие шаги, не имеющие `always()`/специального условия;
- это и произошло в run 52108240422: R4, R4b и R5 отмечены SKIPPED.

Следовательно, изменение не отключает security tests постоянно, но **делает их запуск зависимым от общего UI shell suite**. Посторонний UI shell failure блокирует выполнение security suites. Это существенное изменение порядка/условий security gates и не является минимальной frontend-only правкой UI-002.

### 3.2 `.github/workflows/ui-audit.yml`

Patch добавляет шаг `npm run e2e:shell` с условием `if: github.event_name == 'push'`.

Однако проверенный блок `on:` этого workflow содержит только:
- `pull_request`;
- `workflow_dispatch`.

Push trigger в файле отсутствует. Для pull_request условие false; для workflow_dispatch условие также false. Поэтому добавленный шаг при текущем наборе triggers **не исполняется** (dead/unreachable step в текущей конфигурации).

Итог: это изменение не даёт фактической browser acceptance на PR run, но добавляет неисполняемый workflow code. Оно не нужно для UI-002 в текущем виде.

### 3.3 Scope recommendation

Оба workflow изменения находятся вне первоначально разрешённого UI-002 scope. Не удалял их и не переписывал автоматически: это изменение PR и CI/security orchestration, требующее решения координатора/владельца. Требуется отдельное решение, оставить ли их, удалить ли или вынести UI-002 browser acceptance в допустимый путь запуска. До такого решения не расширять задачу.

## 4. Исходники и тесты

В этой задаче исходники и тесты не изменялись. По PR patch:
- UI-002 CSS: Skip Link находится в viewport и становится видимой через `:focus-visible`, с `opacity` и `pointer-events`;
- App Shell markup не изменён;
- E2E UI-002 тесты не менялись в этой диагностической сессии;
- acceptance thresholds/assertions не ослаблялись;
- UI-003, API, backend, DB, SQL, migrations не затрагивались.

## 5. Команды и среда

Проверенная среда текущей сессии:
- working directory: `/`;
- Node.js `v22.16.0`;
- npm `10.9.2`;
- Git `2.47.3`;
- локальный checkout Var3-Qwen в `/workspace`, `/workspaces`, `/mnt/data`, `/root`, `/tmp` не найден.

| Команда | Результат |
|---|---|
| Проверка runtime: `node --version` | exit 0, v22.16.0 |
| Проверка runtime: `npm --version` | exit 0, 10.9.2 |
| Проверка Git: `git --version` | exit 0, 2.47.3 |
| `npm ci` в `web/` | NOT RUN — нет локального checkout exact HEAD |
| `npm run build` локально | NOT RUN — нет локального checkout exact HEAD |
| `npm run e2e:shell` локально | NOT RUN — нет локального checkout exact HEAD/browser runtime |

GitHub Actions на exact HEAD выполнил:
- `npm ci`: success;
- `npm run build`: success;
- `npm run e2e:shell`: exit 1 из-за трёх общих shell checks, не из-за UI-002 assertions.

## 6. CI evidence

- CI PR run [52108240422](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422) — failure; failing job ID `161124956306`.
- CI push run [52108234358](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108234358) — failure (тот же exact head SHA).
- PG migration workflow [52108240403](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240403) — success.
- UI audit workflow [52108240437](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240437) — success (pull_request; добавленный push-only шаг не исполнялся).

Artifacts run 52108240422: none. Screenshots/traces: NOT AVAILABLE. CI logs — основной доступный evidence.

## 7. Что сделано / не сделано

Сделано:
- live PR/branch HEAD проверен и совпал с обязательным;
- CI job/step logs и точные assertions изучены;
- UI-002 matrix подтверждена как прошедшая;
- точные общие shell failures и stack trace установлены;
- workflow patches и их влияние проанализированы;
- current main drift измерен;
- уникальный handoff создан в Coordination.

Не сделано:
- продуктовый код, CSS, тесты и workflow не изменялись;
- локальные npm-команды не запускались из-за отсутствия checkout;
- screenshots/traces не создавались;
- font, /team и command palette дефекты не исправлялись (вне UI-002);
- PR не изменялся, не обновлялся и не сливался;
- main не менялся, deployment не выполнялся.

## 8. Реестры Coordination — ограничение полномочий

`AGENT_MANDATORY_GATE.md` прямо устанавливает, что агент создаёт отдельный handoff в inbox, а сводные документы/реестры обновляет координатор. Поэтому в этой задаче:
- `HANDOFF_REGISTER.md` не редактировался;
- `SAAS_LAUNCH_READINESS_REGISTER.md` не редактировался;
- предлагается координатору добавить ссылку на этот handoff и отметить: UI-002 automated assertions PASS на HEAD `400b05f...`; общий shell suite FAIL по трём unrelated checks; workflow scope issue open; browser acceptance VERIFIED не присваивать без review.

Это соблюдает обязательный gate и не создаёт конфликтующих самостоятельных правок общих реестров.

## 9. Итог и решение координатора

**DIAGNOSED / UI-002 ASSERTIONS PASS IN CI / FULL E2E FAIL / NO CODE CHANGE / READY FOR COORDINATOR REVIEW.**

Подтверждённого UI-002 keyboard failure в run 52108240422 нет. Общий `e2e:shell` красный по unrelated checks; вследствие этого security R4/R4b/R5 пропущены.

До дальнейших действий требуется решение координатора:
1. как поступить с двумя workflow файлами вне первоначального scope;
2. как согласовать запуск UI-002 browser acceptance так, чтобы общий UI shell suite не блокировал security E2E gates;
3. отдельно ли поручать исправление font, `/team` и command palette checks;
4. как поступить с отставанием PR branch на 2 коммита от live main.

PR #137 остаётся OPEN / NOT MERGED. UI-002 не объявляется VERIFIED/ACCEPTED по результатам одной CI matrix. Merge, rebase, deployment и изменения PR не выполнялись.
