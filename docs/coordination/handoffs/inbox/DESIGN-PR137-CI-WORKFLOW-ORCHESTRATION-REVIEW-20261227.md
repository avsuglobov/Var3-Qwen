# DESIGN-PR137-CI-WORKFLOW-ORCHESTRATION-REVIEW-20261227

- Дата анализа: 2026-12-27
- Репозиторий: `avsuglobov/Var3-Qwen`
- PR: [#137](https://github.com/avsuglobov/Var3-Qwen/pull/137)
- Ветка PR: `design/UI-002-skip-link-focus`
- Целевой PR HEAD / commit, проверенный CI: `400b05fc196badbc473d77c95d5341b6069433db`
- Live `main` на момент анализа: `bf9391cc7f2c772fd0f2587098a0793fb3f18394`
- Merge base PR ↔ main: `a31262264c97db5b0fa04ea3b80563a5a239b660`
- Live `Coordination` до публикации этого handoff: `c78be43f8bc0760c5950b36b7cb1d31b12eb30f2`
- Статус: **PARTIAL** — техническая причина пропуска подтверждена; предложение готово; текущее состояние branch protection / required checks и отдельная свежая PR metadata snapshot недоступны через доступный GitHub connector.

## 1. Краткий вывод

Подтверждено: в PR #137 Shell E2E добавлен как обычный последовательный step внутрь job `security-e2e`, непосредственно перед security R4/R4b/R5. GitHub Actions по умолчанию запускает следующий step только при успешном завершении предыдущих шагов (неявный `success()`). Поэтому Shell E2E с exit code 1 привёл к `SKIPPED` для всех трёх security steps. Это фактически произошло в CI run [52108240422](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422).

Рекомендуемый вариант: оставить Shell E2E и security R4/R4b/R5 отдельными независимыми jobs в том же CI workflow, без `needs` между ними; каждый job должен иметь собственный явный результат. Не применять `continue-on-error` к security tests и не оборачивать security job в `always()`. Сузить push trigger обратно до `main`, сохранив `pull_request` в `main`: PR-событие уже обеспечивает проверку PR-веток без запуска второго полного CI на каждый push в feature branch. Шаг с push-only условием в `ui-audit.yml` не является рабочим механизмом UI acceptance и должен быть удалён либо перенесён в действительно предназначенный для него workflow только после отдельного решения владельца.

Ни один workflow не изменялся. Ни тесты, ни исходный код, PR, branch protection или общие реестры не менялись.

## 2. Проверенные SHA и источники

### 2.1 Срез репозитория

- Live main: `bf9391cc7f2c772fd0f2587098a0793fb3f18394` — [commit](https://github.com/avsuglobov/Var3-Qwen/commit/bf9391cc7f2c772fd0f2587098a0793fb3f18394).
- PR commit, на котором получены CI evidence: `400b05fc196badbc473d77c95d5341b6069433db` — [commit](https://github.com/avsuglobov/Var3-Qwen/commit/400b05fc196badbc473d77c95d5341b6069433db).
- Merge base: `a31262264c97db5b0fa04ea3b80563a5a239b660`.
- Coordination HEAD до создания этого handoff: `c78be43f8bc0760c5950b36b7cb1d31b12eb30f2`.

PR changed-file API вернул четыре пути:
1. `.github/workflows/ci.yml`
2. `.github/workflows/ui-audit.yml`
3. `web/e2e/shell.check.mjs`
4. `web/styles/globals.css`

Изменения workflow ограничены первыми двумя файлами. Точный PR patch:
- [ci.yml diff](https://github.com/avsuglobov/Var3-Qwen/pull/137/files)
- [ui-audit.yml diff](https://github.com/avsuglobov/Var3-Qwen/pull/137/files)

### 2.2 Workflow file identities

| Файл | Blob SHA на PR branch | Blob SHA на main | Ссылка |
|---|---|---|---|
| `.github/workflows/ci.yml` | `f1ce7de96cc34c09755fb0e47a1e054d66c2a4a1` | `66e44c2902603fc4797d27a686f850ac3ff90f24` | [PR file](https://github.com/avsuglobov/Var3-Qwen/blob/design/UI-002-skip-link-focus/.github/workflows/ci.yml) |
| `.github/workflows/ui-audit.yml` | `c5a4ad0e2b13238ecc6ba98344f37019eb6e3eac` | `86081471ce22eb13ac4d3561335e612781693fc3` | [PR file](https://github.com/avsuglobov/Var3-Qwen/blob/design/UI-002-skip-link-focus/.github/workflows/ui-audit.yml) |

Blob SHA — идентификатор содержимого файла, не commit SHA ветки.

**Ограничение точности PR metadata:** поиск refs подтвердил наличие ветки `design/UI-002-skip-link-focus`; commit `400b05fc...` существует, и PR CI run checkout лог показывает merge commit `6fa042ac...`, собранный из `400b05fc...` и `bf9391cc...`. Однако отдельный endpoint текущей PR metadata / branch ref SHA не был доступен через используемый connector. Поэтому `400b05fc...` здесь указан как точный проверенный PR source commit по заданию и CI evidence; это не утверждение о повторно прочитанном текущем PR API snapshot.

## 3. Изменения workflow относительно main

### 3.1 `.github/workflows/ci.yml`

Patch содержит два смысловых изменения.

**Trigger:**
- main до PR: `push.branches: [main]`;
- PR: `push.branches: ['**']`;
- `pull_request.branches: [main]` сохранён.

Следствие: CI запускается при push в любую ветку (включая `main`, feature/task branches, и ветки с `/` в имени), а также при PR-событиях для PR, направленных в `main`. Фильтр `branches` относится к branch refs, не к tag refs. На ветках, для которых открыт PR в main, push может приводить к отдельному push run наряду с PR run; это увеличивает Actions usage и создаёт дублирующие полные CI прогоны. Сам по себе этот trigger не делает security job обязательным для merge — это определяется repository rules / branch protection.

**Step:**
- В job `security-e2e` добавлен step `UI-002 browser keyboard acceptance (Tab / Enter / Shift+Tab)`.
- Условие: `startsWith(github.head_ref, 'design/') || startsWith(github.ref, 'refs/heads/design/')`.
- Команда: `npm run e2e:shell`.
- Он расположен после подготовки эфемерного TAC keyring и непосредственно перед `e2e:security-r4`.

В PR event `github.head_ref` соответствует source branch; при push событии `github.ref` соответствует branch ref. Для ветки `design/*` условие true.

### 3.2 `.github/workflows/ui-audit.yml`

Workflow triggers:
- `pull_request` в `main`, дополнительно ограниченный `paths`;
- `workflow_dispatch` с выбором режима `p1` / `full`;
- события `push` нет.

Job-level condition:
`github.event_name != 'pull_request' || (!startsWith(github.head_ref, 'saas/') && !startsWith(github.head_ref, 'architecture/'))`.

Добавленный step:
`if: github.event_name == 'push'`, команда `npm run e2e:shell`.

При текущих workflow triggers условие step всегда false: для PR event оно false, для workflow_dispatch оно также false. Следовательно, этот step не исполняется ни при одном объявленном событии. Добавление его не обеспечивает Shell E2E acceptance в PR run.

Важная деталь: PR #137 изменяет сам `.github/workflows/ui-audit.yml`, а этот путь включён в paths filter; поэтому PR может запускать UI-audit workflow, но push-only step внутри job от этого не становится достижимым.

## 4. Фактическая структура jobs / steps и причина пропуска

### 4.1 Jobs в CI

В проверенном `ci.yml` объявлены три jobs:
- `quality-and-tests`;
- `w4-entitlement-projection` (matrix PostgreSQL 16/17, `fail-fast: false`);
- `security-e2e`.

В этих трёх jobs нет `needs` — они не зависят друг от друга и выполняются независимо. В workflow нет job-level `if` или `continue-on-error` для `security-e2e`. Отсутствие `needs` означает, что failure в Shell/security job не блокирует старт двух других jobs.

Проблема находится **внутри** `security-e2e`, а не в меж-job dependency.

### 4.2 Последовательность `security-e2e`

| Порядок | Step | Условие / результат |
|---:|---|---|
| 1 | checkout | default success condition |
| 2 | setup-node | default success condition |
| 3 | npm ci | default success condition |
| 4 | Playwright Chromium install | default success condition |
| 5 | production build | default success condition |
| 6 | fail-closed missing TAC keyring guard | default success condition |
| 7 | provision ephemeral TAC keyring | default success condition |
| 8 | UI-002 Shell E2E | только для `design/*`; обычный step без `continue-on-error` |
| 9 | Security R4 | без собственного `if`, значит implicit `success()` |
| 10 | Security R4b | без собственного `if`, значит implicit `success()` |
| 11 | Security R5 | без собственного `if`, значит implicit `success()` |
| 12 | cleanup ephemeral TAC keyring | `if: always()` |

В workflow нет явного `needs` между steps (этот механизм применяется к jobs). Нет `continue-on-error` у Shell E2E или security steps. Для обычных последующих steps GitHub Actions применяет неявную проверку `success()`; после failure Shell E2E она становится false, поэтому R4/R4b/R5 пропускаются. Cleanup выполняется благодаря `always()`.

Это ожидаемое поведение GitHub Actions, а не случайная ошибка планировщика.

### 4.3 Подтверждение на реальном run

[CI pull_request run 52108240422](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422), exact source commit `400b05fc...`:
- `npm ci`: SUCCESS;
- Playwright install: SUCCESS;
- production build: SUCCESS;
- fail-closed TAC keyring guard: SUCCESS;
- TAC keyring provision: SUCCESS;
- Shell E2E: FAILURE;
- R4: SKIPPED;
- R4b: SKIPPED;
- R5: SKIPPED;
- TAC keyring cleanup (`always()`): SUCCESS.

Jobs API:
- `security-e2e`: FAILURE;
- `quality-and-tests`: SUCCESS;
- PostgreSQL 16 projection job: SUCCESS;
- PostgreSQL 17 projection job: SUCCESS.

Тот же exact source commit имеет отдельный push-triggered CI run [52108234358](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108234358), также FAILURE. PR-triggered UI-audit run [52108240437](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240437) завершился SUCCESS, но это не доказывает запуск добавленного push-only Shell step.

UI-002 keyboard matrix прошла 48/48 assertions в Shell E2E до трёх последующих Shell assertions. Это не меняет общий статус Shell E2E: FAIL.

## 5. Required checks / branch protection

Нужно разделять два факта:

1. Workflow определяет, какие jobs запускаются и какие conclusions они возвращают.
2. Required checks / branch protection определяют, какие из этих check contexts GitHub требует для merge.

Из доступного live Coordination register:
- последний сохранённый governance snapshot сообщает `protected=false` для перечисленных refs;
- rulesets API на том срезе вернул пустой список;
- endpoint branch-protection detail ранее вернул 403 подключённой интеграции.

В текущем review доступный GitHub connector не предоставил endpoint для чтения branch protection / rulesets. Combined commit status для `400b05fc...` вернул пустой список legacy statuses; это **не доказывает**, что required checks отсутствуют, поскольку GitHub Actions check runs и branch protection — отдельные сущности.

**Итог:** нельзя достоверно назвать R4/R4b/R5 configured required checks на момент этого review. Нельзя также утверждать, что GitHub branch protection сейчас выключен, только по старой записи. Требуется отдельная owner/admin проверка Settings → Branches / Rules → Rulesets и требуемых status checks. До неё не следует называть эти проверки технически обязательными для merge.

## 6. Минимальные варианты orchestration

### Вариант A — независимые jobs в том же CI workflow (рекомендуется)

Структура:
- `security-e2e`: checkout → npm ci → Playwright → build → fail-closed TAC guard → TAC keyring → R4 → R4b → R5 → cleanup.
- `ui-shell-e2e`: отдельный job с собственным checkout / npm ci / Playwright / build / TAC test keyring → `npm run e2e:shell`.
- Между ними нет `needs`; failure одного job не меняет условие запуска другого.
- Каждый job возвращает собственный conclusion; Shell E2E failure остаётся красным UI check, security tests показывают свои реальные результаты.
- Security job не использует `continue-on-error` и не оборачивается в `always()`; fail-closed setup и сами security tests остаются блокирующими для своего job.
- Сохранить `pull_request.branches: [main]`; push trigger вернуть к `branches: [main]`, если владелец не утвердит отдельную потребность в полном CI на каждый feature branch push.
- UI-audit workflow не использовать как транспорт для Shell E2E; недостижимый push-only step удалить из него или перенести только при отдельном утверждении intended event model.

**Преимущества:** понятное разделение UI и security результатов; Shell failure не может пропустить security tests; ни один security test не получает soft-fail; оба статуса легко различить в PR checks.

**Недостатки / стоимость:** jobs запускаются параллельно и повторяют часть setup (checkout, npm ci, Playwright, build, TAC test keyring). Это увеличит Actions минуты относительно текущего совместного job, хотя убирает дублирующий push-run на feature branches. Возможна дополнительная конкуренция runner ресурсов.

**Fail-closed:** security job выполняется независимо и завершается failure при failure любого из prerequisites или R4/R4b/R5; отдельный Shell job также fail-closed для UI acceptance. Если Shell job не стартовал/отменён, его check должен оставаться неуспешным или pending до корректного результата, а не заменяться success.

### Вариант B — один job, явные условия запуска security steps после Shell

Оставить один job и добавить `id` Shell step плюс явные conditions для R4/R4b/R5, которые разрешают продолжение после Shell failure, но требуют успешных checkout, npm ci, Playwright install, build, fail-closed TAC guard и keyring provisioning. Для сохранения последовательности security gate условия R4b должны также требовать успешный R4, а R5 — успешный R4b (и R4); cancellation не должна обходиться.

**Преимущества:** минимальная дополнительная инфраструктура и почти нет дополнительного Actions usage; setup и TAC keyring общие.

**Недостатки / риски:** сложные expression conditions легко ошибочно написать; широкое `always()` или `continue-on-error` может случайно запустить security тесты после провала обязательной подготовки или скрыть ошибку. Нужно отдельно доказать поведение при cancellation, setup failure и failure каждого security suite. Shell и security остаются в одном job, поэтому диагностика и статус менее прозрачны.

**Fail-closed:** допустим только при явной проверке каждого prerequisite и предыдущего security step. Нельзя использовать общий `always()` без guard. Не рекомендуется как долгосрочная схема из-за хрупкости условий.

## 7. Сравнение рисков

| Критерий | Вариант A: независимые jobs | Вариант B: conditions в одном job |
|---|---|---|
| Shell failure пропускает security | Нет, jobs независимы | Нет, если expressions корректны |
| Риск случайного soft-fail security | Низкий | Средний/высокий |
| Прозрачность результатов | Высокая: отдельные checks | Средняя: один job, несколько step outcomes |
| Сложность конфигурации | Умеренная, структура очевидна | Выше: сложные условия и зависимости steps |
| Actions usage | Выше из-за повторного setup | Ниже |
| Сохранение fail-closed | Естественно на уровне job | Требует ручного моделирования условий |
| Проверка cancellation/setup failures | Проще | Сложнее |
| Риск ложного зелёного CI | Низкий при корректных required checks | Выше при ошибке в expressions / continue-on-error |

## 8. Trigger policy и рекомендуемая настройка событий

Предлагаемая минимальная event policy:
- `push: branches: [main]` — CI на прямые изменения main (если такие push допустимы политикой репозитория).
- `pull_request: branches: [main]` — CI для PR в main, включая все task branches.
- Не использовать `push: branches: ['**']` без измеримой цели. Если владелец действительно хочет CI на каждый push до открытия PR, отдельно обосновать и утвердить более узкий шаблон веток, а не все ветки репозитория.
- `ui-audit.yml`: оставить текущие `pull_request` + `workflow_dispatch` и существующий paths filter; Shell E2E не должен находиться в push-only step этого workflow, если push trigger не планируется специально.

Так PR сохраняет проверки на каждый PR update; source-branch pushes без открытого PR не запускают второй полный CI. После открытия PR последующие push обновляют PR и запускают `pull_request` checks.

## 9. Required checks и защита от ложного зелёного результата

После реализации варианта A владелец/admin должен проверить branch protection / ruleset для `main` и настроить required status checks как минимум на:
- security job R4/R4b/R5 (обязательный security gate);
- Shell E2E job (обязательный UI acceptance check, если UI acceptance требуется для всех PR);
- quality-and-tests и другие jobs — согласно утверждённой политике репозитория.

Не делать workflow-level aggregate check единственным required check, если GitHub может показать его success при skipped security job. Не принимать skipped security steps как success. Если check отсутствует, skipped, ожидает или не может быть получен, merge должен оставаться заблокированным правилами репозитория. Точные check context names необходимо получить из первого принятого run после изменения; заранее не угадывать их.

Пока branch protection / ruleset не проверен и не настроен, workflow separation гарантирует независимое выполнение jobs, но **не гарантирует запрет merge** при их failure. Это различие обязательно сохранить в owner decision.

## 10. Acceptance checks для будущей отдельной реализации

Ни один из этих checks не запускался в рамках read-only review. Это критерии будущего изменения:

1. На PR из `design/*` оба jobs появляются в одном PR run: `ui-shell-e2e` и `security-e2e`; между ними нет `needs`.
2. Принудительный Shell E2E failure: Shell job = FAILURE; R4, R4b, R5 всё равно реально исполняются и каждый имеет свой наблюдаемый outcome.
3. Shell success: Shell job = SUCCESS; security job исполняет полный набор.
4. Failure npm ci / build / Playwright / fail-closed TAC guard / keyring provision: security tests не стартуют; security job = FAILURE (fail-closed).
5. Failure R4: security job остаётся FAILURE; R4b/R5 ведут себя по явно утверждённой политике последовательности, не маскируя R4 failure.
6. Cancellation: не запускать security tests после отмены workflow; cleanup TAC keyring всё равно выполняется, где runner позволяет.
7. Push в feature branch без PR: не запускает полный CI при рекомендованном trigger policy; PR update запускает PR workflow.
8. Push в main и PR в main запускают ожидаемые workflows один раз на соответствующее событие.
9. UI-audit PR и workflow_dispatch проверяются отдельно; push-only Shell step отсутствует либо достигаем только после отдельного изменения event policy.
10. В PR checks отдельно видны Shell E2E и security outcomes; required checks настроены и реально блокируют merge при failure/skipped/missing.
11. Проверить workflow YAML syntax, expressions, job graph и все branch/event contexts; выполнить controlled test matrix с успешным и намеренно падающим Shell job. Не ослаблять сами Shell/security tests.
12. Сверить Actions usage до/после и подтвердить приемлемость дополнительного runner времени.

## 11. Сравнительная рекомендация и owner decisions

**Рекомендация:** Вариант A — два независимых jobs в `ci.yml`, Shell job отдельно, security job без зависимости от Shell. Он проще для аудита, статусы читаются однозначно и он не требует `always()` / `continue-on-error` на security gate. Принять небольшой дополнительный Actions расход ради предсказуемого исполнения security checks. Одновременно вернуть push trigger к `main`, если владелец не требует отдельный all-branches CI. Удаление недостижимого шага из `ui-audit.yml` включить в тот же согласованный workflow patch только после owner decision.

Требуют отдельного решения владельца:
1. Утвердить вариант A или B.
2. Утвердить, нужен ли CI на каждый feature branch push; рекомендован возврат к `push: [main]`.
3. Утвердить, является ли Shell E2E обязательным required check для всех PR либо только UI/DESIGN PR.
4. Утвердить required checks / ruleset для `main`; это действие admin/owner, не часть данного review.
5. Решить судьбу недостижимого push-only step в `ui-audit.yml`.
6. Разрешить отдельную реализацию workflow после согласования; до этого никакие workflow changes не разрешены.

## 12. Итоговый статус и границы

**PARTIAL.** Основная причинно-следственная связь подтверждена на exact CI run и source diff. Техническое предложение и acceptance matrix подготовлены. PARTIAL оставлен из-за недоступности текущего PR metadata / branch SHA endpoint и отсутствия прямой проверки актуальных branch protection / required checks; сведения из Coordination register приведены как последний доступный governance snapshot, а не как новая проверка GitHub settings.

Не выполнялось:
- изменения `.github/workflows/*`, product code, CSS или tests;
- изменения PR #137, PR description, branch refs или required checks;
- создание новой ветки или PR;
- запуск / повторный запуск / отмена CI;
- merge, rebase, deployment;
- редактирование общих реестров Coordination.

Проверялись только GitHub source files/diffs, Coordination docs и уже существующие CI run metadata/jobs/logs.

После решения владельца потребуется отдельное ограниченное задание на реализацию. Этот handoff сам по себе не является разрешением на workflow patch.
