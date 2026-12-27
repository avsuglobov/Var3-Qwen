# DESIGN-PR137-CI-ORCHESTRATION-REMEDIATION-PLAN-20261227

- Дата: 2026-12-27
- Репозиторий: `avsuglobov/Var3-Qwen`
- Задача: read-only remediation plan для CI orchestration PR #137
- PR: [#137](https://github.com/avsuglobov/Var3-Qwen/pull/137), OPEN / NOT MERGED
- Проверенный PR HEAD: `400b05fc196badbc473d77c95d5341b6069433db`
- PR base ref: `main`
- SHA base, записанный в PR metadata: `a31262264c97db5b0fa04ea3b80563a5a239b660`
- Live main HEAD на момент review: `bf9391cc7f2c772fd0f2587098a0793fb3f18394`
- Live Coordination HEAD до публикации этого handoff: `2692e4f518dbc4e758257d4bc330ad8a9af1fcbf`
- Merge base PR ↔ live main: `a31262264c97db5b0fa04ea3b80563a5a239b660`
- Compare PR branch ↔ live main: diverged, ahead 12 / behind 2
- Итог: **PARTIAL** — remediation plan подготовлен; execution и runtime acceptance не выполнялись.

## 1. Executive summary

Проблема подтверждена повторной live-проверкой PR и CI: в run [52108240422](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422) step Shell E2E завершился FAILURE, а следующие за ним security steps R4/R4b/R5 получили SKIPPED. Cleanup эфемерного TAC keyring завершился SUCCESS.

Минимальное предпочтительное решение — **разделить Shell E2E и security на два независимых jobs в `.github/workflows/ci.yml`**, не связывая их через `needs`:
- `security-e2e` сохраняет весь security setup, fail-closed TAC keyring guard, временный keyring, R4/R4b/R5 и cleanup; Shell step из него удаляется.
- `ui-shell-e2e` получает собственные checkout, Node/npm dependencies, Chromium/system dependencies, production build, отдельный временный test keyring и `npm run e2e:shell` с собственным cleanup.
- UI job условно запускается для PR из `design/*`, сохраняя исходный охват UI-002. Security job не зависит от UI job и не имеет условия, зависящего от результата UI.
- Trigger CI возвращается к `push: [main]` плюс `pull_request: [main]`.
- Недостижимый push-only Shell step удаляется из `ui-audit.yml`; Shell acceptance выполняется в CI отдельным job, не в workflow визуального аудита.

Security tests не получают `continue-on-error`; для них не используется `always()`. `always()` остаётся только на cleanup. При failure security prerequisites security tests не стартуют, а security job завершается FAILURE — это правильное fail-closed поведение. При Shell failure security job всё равно выполняется.

**Это предложение, а не разрешение на изменение.** PR #137 не следует расширять workflow-remediation изменениями: его scope — UI-002, а текущая ветка уже отстаёт от live main на два коммита. После owner approval remediation следует вести отдельной ограниченной задачей/веткой от актуального live main.

## 2. Live state: повторная проверка, не только предыдущий handoff

### 2.1 PR и SHA

GitHub PR API повторно подтвердил:
- PR #137: OPEN, NOT MERGED;
- head branch: `design/UI-002-skip-link-focus`;
- head SHA: `400b05fc196badbc473d77c95d5341b6069433db`;
- base branch: `main`;
- PR base SHA: `a31262264c97db5b0fa04ea3b80563a5a239b660`.

Live branch API подтвердил `main` HEAD `bf9391cc7f2c772fd0f2587098a0793fb3f18394`. Compare показывает:
- `status=diverged`;
- `ahead_by=12`;
- `behind_by=2`;
- merge base `a31262264c97db5b0fa04ea3b80563a5a239b660`.

Следствие: PR base SHA — это базовый commit PR, а не текущий HEAD `main`. Будущую реализацию нельзя строить на предположении, что PR branch уже синхронизирована с текущим main. Rebase/update branch не выполнялись и не предлагаются как действие этого review.

### 2.2 Проверенные workflow files

| Файл | PR branch blob SHA | Live main blob SHA | PR file |
|---|---|---|---|
| `.github/workflows/ci.yml` | `f1ce7de96cc34c09755fb0e47a1e054d66c2a4a1` | `66e44c2902603fc4797d27a686f850ac3ff90f24` | [PR branch](https://github.com/avsuglobov/Var3-Qwen/blob/design/UI-002-skip-link-focus/.github/workflows/ci.yml) |
| `.github/workflows/ui-audit.yml` | `c5a4ad0e2b13238ecc6ba98344f37019eb6e3eac` | `86081471ce22eb13ac4d3561335e612781693fc3` | [PR branch](https://github.com/avsuglobov/Var3-Qwen/blob/design/UI-002-skip-link-focus/.github/workflows/ui-audit.yml) |

Дополнительно прочитаны:
- `web/package.json` blob `c8b4a167832eb2997523bd6a143d839339e34546`;
- `web/e2e/shell.check.mjs` blob `dc585d99997f35d2a0855b9d091e3b65da1178d5`;
- предыдущий handoff `DESIGN-PR137-CI-WORKFLOW-ORCHESTRATION-REVIEW-20261227.md`;
- актуальные на момент review Coordination gate, branch registry, roadmap/next steps, blockers, decisions, handoff register, integration status/contracts, baseline и migration register.

### 2.3 Последние доступные runs на проверяемом PR HEAD

GitHub Actions API вернул для PR event:
- [52108240422 — CI](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422): FAILURE;
- [52108240403 — W-0.1 Migrations PG16/PG17](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240403): SUCCESS;
- [52108240437 — UI-аудит](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240437): SUCCESS.

Для push event:
- [52108234358 — CI](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108234358): FAILURE.

Других runs для этого exact commit SHA в доступном списке не было. Никакой CI run в рамках настоящего задания не запускался и не перезапускался.

### 2.4 Подтверждённая последовательность run 52108240422

Job `e2e-безопасность (R4 / R4b / R5)`, job ID `161124956306`:
1. checkout — SUCCESS;
2. setup-node — SUCCESS;
3. npm ci — SUCCESS;
4. Playwright Chromium install — SUCCESS;
5. production build — SUCCESS;
6. fail-closed missing TAC keyring guard — SUCCESS;
7. ephemeral TAC keyring provision — SUCCESS;
8. UI-002 Shell E2E — FAILURE;
9. R4 — SKIPPED;
10. R4b — SKIPPED;
11. R5 — SKIPPED;
12. TAC keyring cleanup (`if: always()`) — SUCCESS.

Остальные jobs этого CI run:
- quality / tests / PostgreSQL 16 — SUCCESS;
- W-4 projection PostgreSQL 17 — SUCCESS.

Причина подтверждена: обычный следующий GitHub Actions step без собственного status-check expression имеет implicit `success()`. После failure Shell step это условие false; R4/R4b/R5 поэтому пропускаются. Это не меж-job `needs` dependency: три текущих jobs не связаны через `needs`; дефект находится внутри последовательности steps job `security-e2e`.

## 3. Текущее поведение workflow

### 3.1 `.github/workflows/ci.yml`

Triggers в PR branch:
```yaml
on:
  push:
    branches: ['**']
  pull_request:
    branches: [main]
```

Live main по-прежнему содержит:
```yaml
on:
  push:
    branches: [main]
  pull_request:
    branches: [main]
```

Jobs:
- `quality-and-tests`;
- `w4-entitlement-projection` (matrix PostgreSQL 16/17, `fail-fast: false`);
- `security-e2e`.

На уровне jobs в текущем файле нет `needs`, job-level `if` или `continue-on-error` у `security-e2e`. Jobs запускаются независимо. Внутри `security-e2e` Shell E2E расположен после TAC keyring provision и перед R4/R4b/R5. Shell step имеет условие для `design/*`, но не имеет `continue-on-error`. R4/R4b/R5 не имеют собственного `if` и поэтому зависят от implicit `success()`. Cleanup имеет `if: always()`.

### 3.2 `.github/workflows/ui-audit.yml`

Текущие triggers:
- `pull_request` в `main`, ограниченный UI paths;
- `workflow_dispatch` с режимами `p1` / `full`;
- trigger `push` отсутствует.

Job-level condition пропускает PR source branches `saas/*` и `architecture/*`, остальные разрешает; для workflow_dispatch job разрешён.

Добавленный Shell step имеет:
```yaml
if: github.event_name == 'push'
```

При объявленных событиях он недостижим: `push` workflow не слушает. В PR event и workflow_dispatch condition false. PR #137 меняет сам workflow-файл и тем самым попадает в его paths filter, но это не превращает push-only step в достижимый.

## 4. Предлагаемая архитектура jobs

### 4.1 Job `security-e2e` — единственный владелец security gate

Сохранить в этом job:
1. checkout;
2. setup Node 22 и npm cache;
3. `npm ci`;
4. `npx playwright install --with-deps chromium`;
5. production build;
6. fail-closed проверку старта приложения с отсутствующим TAC keyring;
7. создание отдельного эфемерного test keyring с ограниченными правами;
8. `npm run e2e:security-r4`;
9. `npm run e2e:security-r4b`;
10. `npm run e2e:security-r5`;
11. cleanup keyring с `if: always()`.

Удалить из security job только Shell E2E step.

Условия:
- не добавлять `needs: ui-shell-e2e`;
- не добавлять `if: always()` на job или security test steps;
- не добавлять `continue-on-error`;
- не ослаблять fail-closed guard;
- setup/build/keyring failure должны остановить security test steps и дать job conclusion FAILURE;
- Shell job status не должен участвовать в expressions security job.

Security steps R4/R4b/R5 остаются последовательными. Поэтому failure R4 может по-прежнему пропустить R4b/R5 по default `success()`. Это отдельное поведение security suite, не причина исходного дефекта. Если владелец требует, чтобы R4b и R5 исполнялись даже после failure предыдущего security suite, это отдельное решение и отдельная модель orchestration; в данный минимальный план оно не включено.

### 4.2 Job `ui-shell-e2e` — отдельный результат UI acceptance

Создать новый job без `needs`:
1. checkout;
2. setup Node 22 / npm cache;
3. `npm ci`;
4. `npx playwright install --with-deps chromium`;
5. production build;
6. provision собственного эфемерного TAC test keyring, если текущий runtime contract приложения требует его для `next start`;
7. `npm run e2e:shell`;
8. cleanup собственного keyring с `if: always()`.

Почему keyring включён в план: текущий Shell harness сам запускает `next start`, наследуя `process.env`; сегодня Shell step выполняется в job уже после TAC keyring provisioning. При разделении jobs нельзя рассчитывать на environment/filesystem другого job. Значит UI job должен иметь собственную изолированную test-конфигурацию. Не копировать реальный production secret; использовать только новый ephemeral test keyring, создаваемый на runner. Если отдельная preflight проверка докажет, что Shell harness на exact SHA не требует TAC keyring, provisioning можно исключить из окончательного patch, но это должно быть доказано до реализации.

Рекомендуемое условие job сохраняет исходный scope:
```yaml
if: github.event_name == 'pull_request' && startsWith(github.head_ref, 'design/')
```
Push в feature branch не запускается из-за trigger policy; обновление открытого PR запускает `pull_request` workflow. При push в main UI Shell job не нужен.

У job должен быть собственный conclusion:
- Shell assertions все прошли — SUCCESS;
- Shell assertion, setup, browser install, build или test keyring provisioning завершились ошибкой — FAILURE;
- job не должен использовать `continue-on-error` или преобразовывать test failure в success.

### 4.3 Независимость и cancellation

При отсутствии `needs` GitHub запускает security и UI Shell jobs независимо. Failure UI job не отменяет и не пропускает security job. Failure security job также не должен отменять UI job.

При setup failure:
- failure в UI setup блокирует только UI Shell job; security job всё равно стартует и выполняется;
- failure в security setup блокирует R4/R4b/R5, security job становится FAILURE; UI Shell job всё равно выполняется;
- failure в одном job не переводится в SUCCESS другого job.

При отмене всего workflow:
- GitHub отменяет оба jobs; независимость не означает игнорирование явной отмены workflow;
- cleanup шаги с `if: always()` должны получить возможность выполниться и в обоих jobs;
- при принудительном завершении runner, потере runner или жёстком timeout cleanup не может быть гарантирован. Не обещать cleanup при аварийном уничтожении runner;
- не использовать `always()` для запуска security tests после отмены. Security steps остаются под обычным success condition.

### 4.4 Схема

```text
CI workflow (push main / pull_request main)
|
+-- quality-and-tests
|
+-- w4-entitlement-projection [PG16, PG17]
|
+-- security-e2e
|   +-- setup / npm ci / Playwright / build
|   +-- fail-closed TAC keyring guard
|   +-- provision ephemeral TAC test keyring
|   +-- R4 -> R4b -> R5
|   +-- cleanup (always)
|
+-- ui-shell-e2e [только pull_request из design/*]
    +-- setup / npm ci / Playwright / build
    +-- provision own ephemeral test keyring, если требуется
    +-- npm run e2e:shell
    +-- cleanup (always)
```

Между `security-e2e` и `ui-shell-e2e` нет dependency edge.

## 5. Точный remediation plan по файлам

| Файл / job / step | Сейчас | Предлагается | Причина | Риск | Acceptance |
|---|---|---|---|---|---|
| `.github/workflows/ci.yml` / `on.push` | Все branch pushes через `['**']` плюс PR в main | `push: [main]`; оставить `pull_request: [main]` | Не создавать полный дублирующий CI run на каждый feature branch push; PR update уже запускает pull_request | Push в branch до открытия PR не проверяется автоматически | Push feature branch без PR не запускает CI; открытый/обновлённый PR в main запускает CI; push main запускает CI |
| `ci.yml` / `security-e2e` | Shell E2E стоит перед R4/R4b/R5 | Удалить Shell step; оставить setup, fail-closed, keyring, R4/R4b/R5, cleanup | UI failure не должна подавлять security checks | При ошибке собственного security prerequisite job останется красным, а тесты будут skipped — ожидаемо fail-closed | Намеренно падающий Shell job не влияет на старт/результаты R4/R4b/R5 |
| `ci.yml` / новый `ui-shell-e2e` | Отдельного job нет | Добавить независимый job с собственными setup/deps/browser/build/runtime test env и `npm run e2e:shell` | Разделить UI acceptance и security gate, дать отдельные check conclusions | Повтор npm ci / browser install / build увеличит Actions minutes; нужно независимо provision test keyring | UI Shell PASS/FAIL отображается отдельно; failure не отменяет security; job выполняется для PR из design/* |
| `ci.yml` / job graph | Jobs верхнего уровня без `needs`; Shell и security steps смешаны внутри одного job | Два независимых jobs, без `needs` между ними и без expressions, читающих conclusion другого job | Независимость на уровне jobs | Позднее добавление `needs` может снова связать gate | Проверка YAML/job graph подтверждает отсутствие dependency |
| `ci.yml` / cleanup | TAC keyring cleanup в security job с `always()` | Сохранить; добавить свой cleanup в UI job при наличии отдельного keyring | Jobs не разделяют runner filesystem | При hard runner termination cleanup физически не гарантируется | Cleanup выполняется после success/failure/cancellation, когда runner продолжает исполнять шаги |
| `.github/workflows/ui-audit.yml` / Shell step | Push-only condition при отсутствии push trigger | Удалить недостижимый Shell step; Shell E2E находится в `ci.yml` / `ui-shell-e2e` | Не держать мёртвую ветку orchestration в workflow визуального аудита | Изменение workflow-файла само по себе требует отдельного review; не перепутать audit и E2E | PR и workflow_dispatch UI-audit сохраняют существующие фазы; Shell step отсутствует; Shell job выполняется только по CI policy |

## 6. Небольшой diff-пример (иллюстрация, НЕ патч)

Следующий фрагмент показывает только event policy и форму нового job. Это не полный YAML и не применялось. В реальном patch нужно перенести действующие setup-команды без изменения их смысла и добавить отдельный ephemeral test keyring.

```diff
 on:
   push:
-    branches: ['**']
+    branches: [main]
   pull_request:
     branches: [main]

 jobs:
   security-e2e:
     name: e2e-безопасность (R4 / R4b / R5)
+    # Shell E2E удалён из этого job.
+    # Никакой зависимости от ui-shell-e2e.
     steps:
       # checkout / Node / npm ci / Playwright / build
       # fail-closed TAC guard / ephemeral TAC keyring
       # R4 / R4b / R5
       # cleanup: if: always()

+  ui-shell-e2e:
+    name: UI Shell E2E
+    if: github.event_name == 'pull_request' && startsWith(github.head_ref, 'design/')
+    runs-on: ubuntu-latest
+    steps:
+      - uses: actions/checkout@v5
+      - uses: actions/setup-node@v5
+        with:
+          node-version: 22
+          cache: npm
+          cache-dependency-path: web/package-lock.json
+      - name: Dependencies
+        working-directory: web
+        run: npm ci
+      - name: Playwright Chromium
+        working-directory: web
+        run: npx playwright install --with-deps chromium
+      - name: Production build
+        working-directory: web
+        run: npm run build
+      # provision a separate ephemeral test keyring if required by next start
+      - name: Shell browser acceptance
+        working-directory: web
+        run: npm run e2e:shell
+      # cleanup the UI job's own keyring with if: always()
```

Для `ui-audit.yml` предлагается удалить только следующий недостижимый блок:
```yaml
- name: UI-002 browser keyboard acceptance (Tab / Enter / Shift+Tab)
  if: github.event_name == 'push'
  working-directory: web
  run: npm run e2e:shell
```
Другие triggers, paths, audit phases и checkpoint logic не менять в рамках этого remediation.

## 7. Trigger policy и Actions usage

Предпочтительная policy:
```yaml
push:
  branches: [main]
pull_request:
  branches: [main]
```

Обоснование:
- push в ветку с открытым PR в main обновляет PR и вызывает `pull_request` workflow;
- отдельный push-trigger для каждой feature branch создаёт дублирующий полный CI run, когда одновременно открыт PR;
- push в feature branch до открытия PR не будет автоматически проверен. Если владельцу нужна такая проверка, отдельно утвердить более узкий шаблон или ручной workflow dispatch, а не включать все ветки по умолчанию;
- не менять поведение tag events и не добавлять schedule / workflow_dispatch в CI без отдельного требования.

Оценка Actions usage:
- удаление all-branches push trigger уменьшит количество CI runs на feature branch commits, особенно при открытом PR;
- новый UI job повторяет npm ci, browser installation и build на DESIGN PR, поэтому minutes на один такой PR run вырастут;
- security job сохраняет текущий setup и tests, поэтому её стоимость не зависит от UI job;
- точные минуты нельзя рассчитать по имеющимся данным; после отдельной реализации сравнить Actions minutes/run и число runs за одинаковый период.

## 8. Required checks и защита main

### 8.1 Что реально удалось прочитать

Live GitHub API:
- `GET /repos/avsuglobov/Var3-Qwen/branches/main`: `protected=false`, commit `bf9391cc...`;
- `GET /repos/avsuglobov/Var3-Qwen/rulesets`: пустой список `[]`;
- `GET /repos/avsuglobov/Var3-Qwen/branches/main/protection`: HTTP 403 `Resource not accessible by integration`.

Вывод:
- доступные repository-level сведения не показывают включённую classic branch protection или repository rulesets для main;
- endpoint деталей branch protection недоступен интеграции;
- организационные rulesets / enterprise policy, которые не доступны через текущие права, этим ответом не исключаются;
- **R4/R4b/R5 нельзя называть настроенными required checks.** Workflow step execution и required check enforcement — разные механизмы.

### 8.2 Что владелец должен утвердить для main

Минимальная рекомендация для owner/admin:
1. Включить protection/ruleset для `main` (после проверки возможных org-level rules).
2. Сделать обязательным отдельный check `security-e2e` (точное имя/context выбрать из GitHub после принятого workflow run).
3. Сделать обязательным `quality-and-tests`.
4. Отдельно решить, обязателен ли `w4-entitlement-projection` и какие matrix contexts требуется требовать.
5. Определить policy UI Shell:
   - если Shell должен быть required на каждом PR, job должен исполняться на каждом PR, иначе условный skip для non-DESIGN PR не даёт универсального required gate;
   - если Shell нужен только для DESIGN PR, это ограничение нужно enforce-ить отдельно. Обычный единый branch protection check на target main не выражает правило «required только если source branch начинается с design/» само по себе. Нужен отдельный согласованный механизим (например, branch-specific governance/check policy) или запуск Shell на всех PR.
6. Включить требование актуального успешного check на текущий HEAD и запретить merge при failed/pending/missing required checks.
7. Зафиксировать точные required context names только после первого реального run новой схемы; не угадывать имена.

Не делать aggregate check, который возвращает SUCCESS, когда security job skipped/missing. Если владелец добавит aggregate workflow, он обязан fail-closed проверять, что все ожидаемые jobs имеют conclusion SUCCESS.

## 9. Acceptance criteria для отдельной реализации

Ни один из перечисленных тестов не выполнялся в этом read-only задании.

### A. Структура и triggers
1. Workflow YAML проходит синтаксическую проверку.
2. Для PR в main workflow запускается; для push в main workflow запускается.
3. Push в feature branch без PR не запускает CI при утверждённой минимальной policy.
4. Push/update PR из `design/*` создаёт два самостоятельных jobs: `security-e2e` и `ui-shell-e2e`.
5. Job graph не содержит `needs` между Shell и security; нет job/step expression, которая подавляет security из-за Shell outcome.
6. Shell job не исполняется в UI-audit workflow; UI-audit PR и workflow_dispatch сохраняют предусмотренные audit phases.

### B. Независимость и fail-closed
7. Controlled test: Shell намеренно завершается FAILURE; security job всё равно стартует, R4/R4b/R5 действительно исполняются и получают свои реальные outcomes.
8. Controlled test: Shell SUCCESS; security job выполняет полный набор.
9. UI setup failure (npm ci / Playwright / build / keyring) приводит к UI job FAILURE, но security job исполняется.
10. Security setup failure (npm ci / Playwright / build / fail-closed TAC guard / keyring provision) приводит к security job FAILURE; security tests не стартуют, UI job при этом выполняется.
11. R4/R4b/R5 не имеют `continue-on-error`; их failures не маскируются. Проверить и документировать ожидаемую последовательную семантику при failure одного security suite.
12. Ни один job не переводит failure другого job в success; отсутствие ожидаемого job/check не превращается в зелёный aggregate status.

### C. Cleanup и отмена
13. TAC keyring в каждом job уникален, ephemeral, имеет ограниченные filesystem permissions и не является production secret.
14. Cleanup запускается после success, failure и workflow cancellation, когда runner доступен для выполнения шага.
15. Cancellation workflow не запускает security tests через `always()`; итог cancelled не подменяется success.
16. При runner hard termination явно фиксируется, что cleanup не гарантирован; секреты не должны быть долговременными и должны иметь ограниченный тестовый срок жизни.

### D. Required checks и usage
17. В PR checks независимо видны security и UI Shell results.
18. Owner/admin подтверждает protection/ruleset на main и required contexts; негативный тест доказывает, что merge блокируется при failed, skipped/missing или pending обязательном security check.
19. Проверить, что required UI Shell policy соответствует реальному scope (все PR или только DESIGN PR); не допустить silent skip при требуемом gate.
20. Сравнить Actions run count/minutes до и после на сопоставимом интервале.

## 10. Owner decisions и действия, требующие отдельного разрешения

1. Утвердить архитектуру двух независимых jobs.
2. Утвердить возврат push trigger к `main` и сохранение PR trigger в `main`.
3. Утвердить запуск Shell job только для PR из `design/*` либо на всех PR.
4. Утвердить, что R4/R4b/R5 остаются последовательными (failure раннего suite может пропускать последующие), либо отдельно заказать независимый запуск каждого security suite.
5. Утвердить судьбу недостижимого Shell step в `ui-audit.yml` — рекомендуем удалить.
6. Утвердить required checks / ruleset и назначить owner/admin для настройки защиты `main`.
7. Отдельно разрешить новую bounded implementation task и отдельную task branch от live `main`. Не добавлять CI remediation в PR #137.
8. После реализации отдельно разрешить controlled acceptance matrix с намеренно падающим Shell job; это создаёт тестовый CI failure и должно быть согласовано.
9. Утвердить приемлемость дополнительного Actions usage из-за второго job.
10. Отдельно решить, требуется ли CI на feature branch push до создания PR; по умолчанию не расширять trigger.

## 11. Scope, что не выполнялось

Только read-only:
- PR metadata/diff, live workflow files, branch SHA, workflow run metadata/jobs;
- Coordination governance docs и предыдущий handoff;
- GitHub branch/ruleset read-only endpoints.

Не выполнялось:
- редактирование workflow, tests, CSS, product code или PR description;
- изменение PR #137, его refs или base;
- создание branch или PR;
- запуск, rerun или cancellation CI;
- изменение branch protection / rulesets;
- merge, rebase, deployment;
- редактирование общих Coordination registers.

## 12. Итоговый статус

**PARTIAL.**

Подтверждено:
- актуальный PR HEAD всё ещё `400b05fc...`;
- live main уже `bf9391cc...`, PR branch behind by 2;
- live workflow diff и triggers;
- точная причина Shell → R4/R4b/R5 SKIPPED на run `52108240422`;
- repository branch endpoint сообщает `protected=false`, rulesets endpoint возвращает `[]`, а branch protection details endpoint отвечает 403;
- подготовлен минимальный remediation plan, пример diff и acceptance matrix.

Ограничения:
- план не реализован и не проверен новым CI run;
- required check contexts не подтверждены как настроенные;
- organization-level policy не исключена;
- TAC keyring requirement для отдельного Shell job следует подтвердить controlled preflight перед реализацией, поскольку текущий Shell harness наследует environment job, где keyring уже provisioned.

Следующий шаг: owner review этого handoff и отдельное решение по scope/required checks. Этот документ **не является разрешением** на изменение workflow или PR #137.
