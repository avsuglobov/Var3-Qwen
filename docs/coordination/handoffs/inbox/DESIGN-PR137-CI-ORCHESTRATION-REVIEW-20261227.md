# DESIGN-PR137-CI-ORCHESTRATION-REVIEW-20261227

**Статус:** READ-ONLY REVIEW COMPLETE / WORKFLOW IMPLEMENTATION NOT AUTHORIZED / OWNER DECISION REQUIRED  
**Дата:** 2026-12-27  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**PR:** [#137](https://github.com/avsuglobov/Var3-Qwen/pull/137) — OPEN / NOT MERGED  
**Проверяемая ветка:** `design/UI-002-skip-link-focus`  
**Заданный и подтверждённый PR HEAD:** `400b05fc196badbc473d77c95d5341b6069433db`

## 1. Итог для координатора и владельца

Shell E2E не должен находиться перед R4/R4b/R5 в одном обычном последовательном job без обработки его ошибки. На проверенном SHA именно это привело к пропуску всех трёх security steps.

**Подтверждённая причина:** `npm run e2e:shell` завершился с ненулевым кодом в job `security-e2e`; у шага нет `continue-on-error`, а у следующих R4/R4b/R5 нет `if: always()` или другого условия продолжения. Стандартное поведение GitHub Actions пропустило следующие шаги после failure. Очистка TAC keyring отдельно запускается с `if: always()` и завершилась успешно.

**Рекомендация:** вынести Shell E2E в самостоятельный job того же CI workflow, без `needs` от security job и без зависимости security job от Shell job. Тогда GitHub покажет отдельный результат Shell E2E, а R4/R4b/R5 сохранят обычную fail-fast семантику внутри своего job и будут выполняться независимо от Shell результата. Это наиболее ясная изоляция результатов, хотя она увеличит Actions usage из-за повторной подготовки среды.

Ниже приведён и более дешёвый вариант для обсуждения. Ни один вариант не реализован.

## 2. Live baseline и ссылки

Проверка GitHub API на момент этого handoff:

| Объект | Проверенный SHA / состояние |
|---|---|
| `main` | `bf9391cc7f2c772fd0f2587098a0793fb3f18394` |
| `Coordination` | `5a98bc8481709b569166807f6cd8df844d967ecd` |
| PR #137 head | `400b05fc196badbc473d77c95d5341b6069433db` |
| PR #137 base ref / base SHA в metadata | `main` / `a31262264c97db5b0fa04ea3b80563a5a239b660` |
| PR state | OPEN / NOT MERGED |
| Compare live main → PR head | diverged; ahead 12 / behind 2; merge base `a31262264c97db5b0fa04ea3b80563a5a239b660` |

PR head совпадает с обязательным SHA из задания. PR diff относительно текущего live main содержит четыре файла: `.github/workflows/ci.yml`, `.github/workflows/ui-audit.yml`, `web/e2e/shell.check.mjs`, `web/styles/globals.css`. Изменения workflow остаются отдельным scope и не получают разрешения этим отчётом.

### Workflow files и blob SHA

| Файл | Live main blob SHA | PR branch blob SHA |
|---|---|---|
| [ci.yml — main](https://github.com/avsuglobov/Var3-Qwen/blob/main/.github/workflows/ci.yml) | `66e44c2902603fc4797d27a686f850ac3ff90f24` | [PR branch](https://github.com/avsuglobov/Var3-Qwen/blob/design/UI-002-skip-link-focus/.github/workflows/ci.yml) — `f1ce7de96cc34c09755fb0e47a1e054d66c2a4a1` |
| [ui-audit.yml — main](https://github.com/avsuglobov/Var3-Qwen/blob/main/.github/workflows/ui-audit.yml) | `86081471ce22eb13ac4d3561335e612781693fc3` | [PR branch](https://github.com/avsuglobov/Var3-Qwen/blob/design/UI-002-skip-link-focus/.github/workflows/ui-audit.yml) — `c5a4ad0e2b13238ecc6ba98344f37019eb6e3eac` |

Workflow blob SHA выше относятся к содержимому, полученному для указанных refs. Live branch HEAD и PR metadata проверены отдельно.

## 3. Фактическая схема workflow

### 3.1 `.github/workflows/ci.yml` в PR

События:

- `push` на все ветки: `branches: ['**']`;
- `pull_request` в `main`.

Jobs:

1. `quality-and-tests` — typecheck, lint, Vitest, color checks, AI eval dry-run и production build.
2. `w4-entitlement-projection` — PostgreSQL 16/17 matrix.
3. `security-e2e` — установка Node/npm dependencies, Playwright Chromium, production build, fail-closed TAC keyring check, создание временного keyring, затем Shell E2E (только для design branch), R4, R4b, R5, очистка keyring.

В проверенном файле эти jobs объявлены в одном workflow и не имеют меж-job `needs`. Следовательно, quality, entitlement matrix и security job оркестрируются как независимые jobs. Проблема находится **внутри** `security-e2e`, а не в меж-job dependency.

Внутри `security-e2e`:
- Shell step имеет условие для `design/*` branch и запускает `npm run e2e:shell`.
- Shell step не имеет `continue-on-error`.
- R4/R4b/R5 не имеют специального `if`, `always()` или `continue-on-error`.
- Очистка TAC keyring имеет `if: always()`.

Таким образом, при Shell failure стандартное условие выполнения последующих шагов не выполняется; cleanup выполняется благодаря собственному `always()`.

### 3.2 `.github/workflows/ui-audit.yml` в PR

События workflow:
- `pull_request` в `main`;
- `workflow_dispatch`.

События `push` нет. Добавленный PR step Shell E2E имеет условие `if: github.event_name == 'push'`. Для всех объявленных событий условие ложно. Поэтому этот step недостижим при текущей конфигурации workflow и не является способом обеспечить Shell acceptance для PR.

Не рекомендуется добавлять `push` trigger в UI audit только ради этого теста: это расширило бы назначение workflow и создало дополнительный запуск/стоимость без необходимости.

### 3.3 Фактическая последовательность в run 52108240422

[CI pull_request run 52108240422](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422), exact head SHA `400b05fc...`.

Job `e2e-безопасность (R4 / R4b / R5)`, job ID `161124956306`:

| Step | Итог |
|---|---|
| npm ci | SUCCESS |
| Playwright Chromium install | SUCCESS |
| Production build | SUCCESS |
| Fail-closed unavailable TAC keyring guard | SUCCESS |
| Provision ephemeral TAC keyring | SUCCESS |
| UI-002 Shell E2E | **FAILURE** |
| Security R4 | **SKIPPED** |
| Security R4b | **SKIPPED** |
| Security R5 | **SKIPPED** |
| TAC keyring cleanup (`if: always()`) | SUCCESS |

Это подтверждает прямую причинно-следственную связь: Shell step failure → default skip следующих security steps. R4/R4b/R5 в этом run не провалились — они не запускались.

Дополнительные runs на exact SHA:
- [CI push 52108234358](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108234358) — FAILURE.
- [W-0.1 Migrations PG16/PG17 52108240403](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240403) — SUCCESS.
- [UI audit 52108240437](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240437) — SUCCESS.

Наличие успешных иных jobs/workflows не превращает пропущенные R4/R4b/R5 в PASS.

## 4. Required checks и branch protection

Проверены доступные GitHub branch/rulesets endpoints:

- Branch API для `main` возвращает `protected=false`; встроенный объект показывает `protection.enabled=false`, `required_status_checks.enforcement_level=off`, пустые `contexts` и `checks`.
- Rulesets endpoint возвращает пустой массив `[]`.
- Прямой endpoint `/branches/main/protection` вернул `403 Resource not accessible by integration`.

**Вывод с ограничением:** доступные данные не показывают настроенных required status checks или активного ruleset для main. Полную конфигурацию branch protection прочитать не удалось из-за 403. Нельзя утверждать, что проверены все организационные/репозиторные правила, недоступные этой интеграции.

Важное следствие: текущие R4/R4b/R5 не подтверждены как технически обязательные required checks на branch protection. Сам workflow запускает их, но branch protection enforcement не подтверждён. Настройка/изменение required checks запрещены текущим заданием и требуют отдельного решения владельца.

## 5. Варианты orchestration

### Вариант A — отдельный Shell E2E job (рекомендуется)

Затрагивается:
- `.github/workflows/ci.yml`: убрать Shell E2E из `security-e2e`; добавить отдельный job, например `ui-002-shell-e2e`.
- `.github/workflows/ui-audit.yml`: удалить недостижимый Shell step либо оставить отдельной cleanup-задачей только по решению владельца; не добавлять push event ради Shell.
- Не менять тесты, product code, R4/R4b/R5 commands или их assertions.

События:
- Оставить CI `pull_request: branches: [main]` для PR acceptance.
- Для экономии не расширять push trigger на все ветки; сохранить исходный `push: branches: [main]`, если владелец не утвердит отдельную потребность запускать полный CI на каждом branch push.
- Новый Shell job запускается в PR для `design/*` head branch (при необходимости отдельное условие для main push должно быть явно согласовано).

Гарантия независимости:
- Shell и security — разные jobs без `needs` друг от друга.
- Shell failure завершает только Shell job.
- Security job не зависит от Shell outcome и выполняет R4/R4b/R5 по своей обычной последовательности.
- Не добавлять `continue-on-error` к security steps и не использовать `if: always()` для маскировки их failure.
- Ошибка R4/R4b/R5 по-прежнему приводит к failure security job; последующие security steps могут быть skipped по обычному fail-fast поведению после предыдущего security failure.

Результаты:
- Shell E2E имеет отдельный job/check со своим PASS/FAIL.
- Security job/check отдельно отражает R4/R4b/R5.
- Общий workflow остаётся failed, если любой из этих jobs failed.

Fail-closed:
- Shell failure не блокирует старт security job.
- Security setup failure, TAC keyring guard failure или security test failure не превращаются в PASS.
- TAC keyring создаётся с прежними ограничениями и очищается через `if: always()` в том job, где он нужен.
- Не вводить `continue-on-error` на security job или тестах.

Actions usage:
- Выше текущей стоимости: отдельный runner повторит checkout, Node/npm setup, `npm ci`, Playwright browser/system dependencies, production build и необходимую безопасную test-key provisioning. Jobs могут исполняться параллельно, что повышает суммарные runner-minutes, но сокращает wall-clock ожидание.
- Возврат push trigger к main-only предотвращает дополнительный полный CI на каждом push в feature branch; PR trigger остаётся механизмом проверки pull request.
- Не переносить сборку через общий artifact ради экономии без отдельного анализа целостности и происхождения артефакта.

Риски:
- Повторная подготовка окружения и дополнительная стоимость.
- Возможное расхождение setup между Shell и Security jobs, если один job обновят, а другой нет; нужны одинаковые версии Node/Playwright/build env и отдельные acceptance checks.
- Увеличение числа check contexts; не настраивать их как required без owner approval.

### Вариант B — продолжить тот же job, но агрегировать результат в конце

Затрагивается:
- Только `.github/workflows/ci.yml` внутри `security-e2e`.
- Shell step получает `id` и `continue-on-error: true`.
- R4/R4b/R5 остаются обычными обязательными шагами без `continue-on-error` и без ослабляющего `if`.
- После cleanup добавить итоговый gate step с `if: always()`, который проверяет `steps.<shell-id>.outcome` и outcomes всех security steps и завершает job ненулевым кодом при любом outcome, отличном от `success`. Gate должен отдельно вывести в Step Summary результат Shell и каждого security набора.
- Не менять сами команды тестов и пороги.

События:
- Используется существующий CI workflow и те же события.
- Никакой новый workflow trigger не нужен.

Гарантия независимости:
- `continue-on-error` только на Shell step позволяет выполнить следующие R4/R4b/R5 после Shell failure.
- Итоговый gate возвращает общий job в FAILURE, если Shell завершился неуспешно или любой security step не завершился успешно.
- Нельзя ограничиваться одним `continue-on-error`: без итогового gate Shell failure будет замаскирован и job может стать зелёным.
- Нельзя ставить `continue-on-error` на R4/R4b/R5.

Результаты:
- Shell outcome доступен через step `outcome` и отражается в финальном Step Summary.
- Отдельного job/check для Shell не будет; будет один общий CI security job/check с детализированными шагами.

Fail-closed:
- Итоговый gate должен трактовать `failure`, `cancelled`, `skipped` и отсутствующий outcome как неуспешное состояние для каждого обязательного шага.
- R4/R4b/R5 не должны получить условия, позволяющие им игнорировать предыдущий security failure.
- Cleanup остаётся `if: always()`; gate выполняется после cleanup и также использует `if: always()`.
- Нужно отдельно проверить поведение при отмене job/runner timeout: никакая orchestration-схема не может гарантировать выполнение шагов после фактического прекращения runner.

Actions usage:
- Почти без дополнительного расхода runner-minutes: используется уже подготовленный job и одна дополнительная итоговая проверка.
- Сохраняет текущую стоимость подготовки браузера и build.
- Не решает возможную избыточную стоимость широкого push trigger.

Риски:
- Более сложная логика агрегирования outcomes.
- В интерфейсе GitHub Shell step с `continue-on-error` может выглядеть как tolerated/neutral, а не как самостоятельный failed check; итоговый failure будет на уровне общего job.
- Ошибка в итоговом gate способна случайно замаскировать Shell или security failure. Поэтому необходимы тестовые сценарии на каждый outcome и обязательная проверка summary.

## 6. Сравнение

| Критерий | A — отдельный job | B — continue + итоговый gate |
|---|---|---|
| Изменение workflow | Новый job + перенос Shell; cleanup unreachable step в ui-audit отдельно | Один job, step ID/continue-on-error/final gate |
| Независимость от Shell failure | Да, отдельные jobs без needs | Да, security steps продолжаются после Shell failure |
| Отдельный Shell check | **Да** | Нет, только step outcome/summary |
| Fail-closed при Shell failure | Shell job красный; общий workflow красный | Final gate обязан вернуть failure |
| Сохранение security failure | Security job отдельно fail при R4/R4b/R5 failure | Gate обязан проверять каждый security outcome |
| Actions usage | Выше: второй runner и повторный setup/build | Почти без прироста |
| Сложность сопровождения | Низкая/средняя; setup повторяется | Средняя/высокая; агрегатор outcomes |
| Риск случайно замаскировать failure | Низкий при независимых jobs | Выше: ошибка в итоговом gate |
| Прозрачность CI | **Наилучшая** | Один общий job, менее очевидный Shell status |

**Рекомендуемый вариант — A**, потому что владелец явно хочет отдельно получать результат Shell E2E и не связывать его с запуском security gates. Дополнительная стоимость является осознанной ценой за независимые статусы и проще проверяемую fail-closed схему. Если приоритетом станет минимальная стоимость Actions, вариант B допустим только с обязательным агрегирующим gate и проверкой outcomes.

## 7. Acceptance checks для будущей реализации

Реализацию следует принимать только после выполнения следующих проверок на точном SHA будущего PR:

1. **Shell failure / Security independent:** искусственно или через контролируемый тестовый сценарий получить Shell E2E failure; убедиться, что R4, R4b и R5 всё равно стартовали и завершились своими фактическими результатами.
2. **Security failure remains failure:** отдельно подтвердить, что failure R4, R4b или R5 приводит к failed security job/workflow; ни один security failure не может стать PASS из-за orchestration.
3. **Shell result remains visible:** при Shell failure отдельный Shell job/check (вариант A) должен быть FAILURE; при Shell success — SUCCESS.
4. **No false green:** общий workflow не может быть SUCCESS, если Shell job или security job failed.
5. **TAC lifecycle:** fail-closed guard остаётся активным; ephemeral keyring provision и cleanup выполняются; cleanup работает после success/failure/cancelled, насколько runner остаётся исполняемым.
6. **Event coverage:** проверить PR из `design/*`, PR из другой допустимой ветки и push в main; подтвердить ожидаемые triggers. Для branch push отдельно проверить согласованную политику, не допуская непреднамеренного дублирования PR CI.
7. **No hidden dependencies:** проверить job graph; Shell job не должен быть в `needs` security job, а security job не должен зависеть от Shell job.
8. **Required checks:** если владелец решит сделать checks обязательными, отдельно проверить точные check names, их стабильность при PR/push и отсутствие возможности обойти gate. Это отдельное изменение branch protection/rulesets и не входит в эту реализацию автоматически.
9. **Exact-SHA evidence:** сохранить run URLs, commit SHA, job IDs, step conclusions и summary. Старые PASS не переносить на новый SHA.

## 8. Риски и запрещённые обходы

- Не применять `continue-on-error` к R4/R4b/R5.
- Не использовать `if: always()` на самих security tests как замену правильной изоляции без явного анализа security failure semantics.
- Не делать security job условным по результату Shell job.
- Не добавлять `needs: shell-e2e` для security job.
- Не делать общий workflow зелёным при Shell/security failure.
- Не менять тесты, assertions, thresholds, команды R4/R4b/R5 или TAC fail-closed guard.
- Не менять required checks/branch protection/rulesets в рамках этой задачи.
- Не добавлять push trigger в ui-audit только ради Shell E2E.
- Не считать наличие workflow job доказательством того, что он required check.

## 9. Действия, требующие отдельного разрешения владельца

1. Любое редактирование `.github/workflows/ci.yml` или `.github/workflows/ui-audit.yml`.
2. Выбор варианта A или B и согласование trigger policy (PR-only для feature branches либо CI на каждый branch push).
3. Изменение/добавление/переименование GitHub check contexts.
4. Настройка branch protection или repository rulesets, включая required status checks.
5. Изменение security workflow topology, TAC setup/cleanup или security test execution policy.
6. Любые изменения product code, E2E tests, test thresholds, backend/API/DB, merge/deployment.

## 10. Что выполнено и что не выполнялось

- Выполнен read-only просмотр live Coordination documents, PR metadata/diff, workflow files на live main и PR branch, exact-SHA workflow runs, job/step results, branch metadata и rulesets.
- Подтверждён live PR head `400b05fc...`, live main `bf9391cc...`, live Coordination `5a98bc84...`.
- Не редактировались workflow, tests, product code, PR metadata, branches, main, Coordination registers или branch protection.
- Не создавались ветки/PR; merge, rebase, deployment не выполнялись.
- Новые workflow runs не запускались.
- Данный документ — предложение по orchestration, не implementation и не owner approval.

## 11. Передача координатору

Просьба координатору:
1. Зарегистрировать этот handoff в `HANDOFF_REGISTER.md`.
2. Вынести владельцу выбор A/B и trigger policy.
3. Не менять PR #137 workflow до отдельного owner approval; PR остаётся OPEN / NOT MERGED.
4. При согласовании создать отдельную ограниченную задачу/разрешение на workflow-only implementation и acceptance. Не смешивать её с исправлением font-face, `/team` или command palette search.
