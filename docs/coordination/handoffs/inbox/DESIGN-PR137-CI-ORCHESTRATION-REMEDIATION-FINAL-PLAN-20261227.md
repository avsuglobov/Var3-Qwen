# DESIGN-PR137-CI-ORCHESTRATION-REMEDIATION-FINAL-PLAN-20261227

**Статус:** FINAL PLAN / READ-ONLY ANALYSIS / NOT AUTHORIZATION TO IMPLEMENT  
**Дата проверки:** 2026-12-27  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**PR:** [#137](https://github.com/avsuglobov/Var3-Qwen/pull/137)  
**Анализируемая ветка:** `design/UI-002-skip-link-focus`  
**Точный анализируемый HEAD:** `400b05fc196badbc473d77c95d5341b6069433db`  
**Live main HEAD:** `bf9391cc7f2c772fd0f2587098a0793fb3f18394`  
**Live Coordination HEAD до публикации этого документа:** `81053e81772e70eb19fa1cdb0d955ec290d4914e`

## 1. Вывод

Подтверждён дефект orchestration: UI-002 Shell E2E и security R4/R4b/R5 выполняются последовательными steps одного job `security-e2e`. Shell step завершается FAILURE, после чего GitHub Actions применяет к обычным последующим steps неявное условие `success()`; R4, R4b и R5 получают SKIPPED. Cleanup с `if: always()` выполняется.

**Минимальное исправление:** оставить security setup и R4/R4b/R5 в job `security-e2e`; перенести Shell E2E в самостоятельный job `ui-shell-e2e`. Между ними не должно быть `needs`, условий по результату другого job или общего обязательного артефакта. Каждый job самостоятельно готовит окружение и собственный эфемерный TAC test keyring, если он нужен запускаемому Next.js.

Предлагаемая архитектура не меняет UI-002 продуктовый scope и не ослабляет security checks.

## 2. Live state и точность анализа

### 2.1 PR и refs

Повторно полученная live metadata:
- PR #137: OPEN, NOT MERGED, base branch `main`;
- live PR head branch: `design/UI-002-skip-link-focus`;
- live PR head SHA: `400b05fc196badbc473d77c95d5341b6069433db`;
- PR base SHA в metadata: `a31262264c97db5b0fa04ea3b80563a5a239b660`;
- PR metadata сообщает mergeable=true на момент чтения;
- live `main`: `bf9391cc7f2c772fd0f2587098a0793fb3f18394`.

Compare PR HEAD с live main:
- статус: diverged;
- PR branch ahead: 12 commits;
- PR branch behind: 2 commits;
- merge base: `a31262264c97db5b0fa04ea3b80563a5a239b660`.

PR branch не синхронизировать в рамках этой задачи. Ремедиация CI должна оформляться отдельно от UI-002 PR; если реализация будет отдельно разрешена, её task branch должна исходить из проверенного на тот момент live `main`.

### 2.2 Текущие workflow files на точном PR HEAD

| Файл | Blob SHA на PR HEAD |
|---|---|
| `.github/workflows/ci.yml` | `f1ce7de96cc34c09755fb0e47a1e054d66c2a4a1` |
| `.github/workflows/ui-audit.yml` | `c5a4ad0e2b13238ecc6ba98344f37019eb6e3eac` |
| `web/package.json` | `c8b4a167832eb2997523bd6a143d839339e34546` |
| `web/e2e/shell.check.mjs` | `dc585d99997f35d2a0855b9d091e3b65da1178d5` |

### 2.3 Последние доступные CI runs на точном HEAD

| Event | Workflow | Run | Conclusion |
|---|---|---:|---|
| pull_request | CI | [52108240422](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422) | FAILURE |
| pull_request | W-0.1 Migrations PG16/PG17 | [52108240403](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240403) | SUCCESS |
| pull_request | UI-аудит | [52108240437](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240437) | SUCCESS |
| push | CI | [52108234358](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108234358) | FAILURE |

Для CI PR run `52108240422` перечитаны jobs и steps. В job `e2e-безопасность (R4 / R4b / R5)` фактическая последовательность:
1. checkout — SUCCESS;
2. setup-node — SUCCESS;
3. npm ci — SUCCESS;
4. Playwright Chromium install — SUCCESS;
5. production build — SUCCESS;
6. fail-closed запуск с отсутствующим TAC keyring — SUCCESS;
7. provision эфемерного TAC test keyring — SUCCESS;
8. UI-002 Shell E2E — FAILURE;
9. Security R4 — SKIPPED;
10. Security R4b — SKIPPED;
11. Security R5 — SKIPPED;
12. TAC keyring cleanup (`if: always()`) — SUCCESS.

Остальные jobs этого CI run завершились успешно: `quality-and-tests` и обе matrix jobs W-4 projection (PostgreSQL 16 и 17). Это не делает общий CI успешным и не означает, что security suites были выполнены.

## 3. Текущая CI-схема

### 3.1 Jobs workflow `ci.yml`

Workflow содержит три верхнеуровневых job:
- `quality-and-tests`;
- `w4-entitlement-projection` с matrix PostgreSQL 16/17 и `fail-fast: false`;
- `security-e2e`.

Между этими jobs нет `needs`: на уровне jobs они независимы. Дефект находится **внутри** `security-e2e`, где Shell E2E поставлен перед R4/R4b/R5.

Текущие triggers:
```yaml
on:
  push:
    branches: ['**']
  pull_request:
    branches: [main]
```

Push trigger запускает CI на всех ветках. При открытом PR push в feature branch может создавать отдельный push run наряду с PR run.

### 3.2 Текущая схема выполнения

```text
CI workflow
├── quality-and-tests ─────────────────────────── независимый job
├── w4-entitlement-projection [PG16, PG17] ────── независимые matrix jobs
└── security-e2e
    ├── checkout / Node / npm ci / Playwright / build
    ├── fail-closed TAC keyring guard
    ├── provision ephemeral TAC test keyring
    ├── UI-002 Shell E2E ─────────────────────── FAILURE
    ├── Security R4 ──────────────────────────── SKIPPED
    ├── Security R4b ─────────────────────────── SKIPPED
    ├── Security R5 ──────────────────────────── SKIPPED
    └── keyring cleanup [if: always()] ───────── SUCCESS
```

Причина пропуска security suites — не меж-job dependency, а неявное `success()` для обычных steps после упавшего Shell step.

### 3.3 Workflow `ui-audit.yml`

У него определены только:
- `pull_request` в `main` с paths filter;
- `workflow_dispatch` с режимами `p1` и `full`.

Push trigger отсутствует. При этом внутри job есть Shell step с условием:
```yaml
if: github.event_name == 'push'
```

При существующих triggers этот step недостижим. Изменение самого `ui-audit.yml` может попасть под PR paths filter, но не превращает PR event в push event. Shell acceptance следует выполнять только в отдельном CI job; недостижимый блок из UI-audit удалить, сохранив остальные triggers, paths, audit phases и artifact handling.

## 4. Предлагаемая минимальная CI-схема

### 4.1 Точный список jobs

Сохранить существующие jobs без изменения назначения:
1. `quality-and-tests` — без изменения;
2. `w4-entitlement-projection` — без изменения matrix PostgreSQL 16/17;
3. `security-e2e` — оставить только security setup, fail-closed guard, TAC test keyring, R4, R4b, R5 и cleanup;
4. `ui-shell-e2e` — новый независимый job для UI-002 Shell E2E.

### 4.2 Предлагаемые triggers

```yaml
on:
  push:
    branches: [main]
  pull_request:
    branches: [main]
```

Обоснование:
- push в `main` продолжает запускать CI;
- PR в `main` и обновления PR продолжают запускать CI;
- push в feature branch без PR не запускает CI автоматически;
- удаляется лишний полный push run для feature branches, в том числе когда PR уже открыт.

Это осознанный компромисс: если владельцу нужен CI до открытия PR, следует отдельно утвердить более узкий branch pattern или ручной запуск. Не возвращать все ветки через `['**']` без отдельного решения.

### 4.3 Job `security-e2e`

Оставить в job:
- checkout, Node 22, npm ci;
- Playwright Chromium с системными зависимостями;
- production build;
- fail-closed проверку отсутствующего/недоступного TAC keyring;
- создание собственного эфемерного TAC test keyring;
- R4 → R4b → R5;
- cleanup с `if: always()`.

Не добавлять `continue-on-error`, `always()` или условие, которое позволит security job считаться успешным при провале security setup/tests. Не связывать его с conclusion UI job.

**Семантика внутри security suite:** R4/R4b/R5 остаются последовательными обычными steps. Если R4 завершается failure, R4b/R5 также могут быть skipped по стандартному `success()`. Это отдельное решение о модели security suite, не часть минимального исправления исходного дефекта. Владелец должен подтвердить сохранение этой последовательности либо отдельно заказать независимый запуск каждого suite.

### 4.4 Job `ui-shell-e2e`

Новый независимый job:
- условие запуска: PR event и source branch начинается с `design/`;
- собственные checkout, Node 22, npm ci, Playwright Chromium с системными зависимостями и production build;
- собственный эфемерный TAC test keyring, если он требуется runtime приложения;
- запуск `npm run e2e:shell`;
- собственный cleanup keyring с `if: always()`.

Важно: `web/e2e/shell.check.mjs` поднимает `next start` через child process и наследует `process.env`. В текущей схеме он выполняется после provision keyring внутри security job. После разделения jobs filesystem и `GITHUB_ENV` между jobs не разделяются. Поэтому UI job должен подготовить свой keyring независимо; он не может использовать путь или env security job.

Ключ генерируется эфемерно на runner, с ограниченными правами каталога/файла, не копируется из production и не передаётся между jobs. Fail-closed проверка security job остаётся в security job; Shell job не должен менять или обходить её.

### 4.5 Независимость, артефакты и cancellation

- Между `security-e2e` и `ui-shell-e2e` не должно быть `needs` ни в одну сторону.
- Не использовать job-level `if`, который смотрит на результат другого job.
- Каждый job самостоятельно устанавливает зависимости, browser runtime, выполняет build и готовит свой keyring.
- Передавать build output или keyring через upload/download artifacts не требуется: каждый job повторяет build, а keyring генерируется локально на своём runner. Это снижает риск случайного переноса секретного материала и устраняет artifact dependency.
- Если будущая реализация решит передавать несекретные диагностические материалы, это должно быть отдельным обоснованным решением; keyring и его секреты артефактами не передавать.
- Cleanup с `if: always()` оставить в каждом job для его собственного keyring.
- При обычной отмене workflow cleanup получает возможность выполниться, если runner продолжает работу. При hard termination, потере runner или жёстком timeout cleanup не гарантируется.
- Не использовать `always()` для запуска security tests после отмены. Отмена не должна превращаться в SUCCESS.

### 4.6 Предлагаемая схема

```text
CI workflow (push main / pull_request main)
├── quality-and-tests ─────────────────────────── независимый job
├── w4-entitlement-projection [PG16, PG17] ────── независимые matrix jobs
├── security-e2e
│   ├── checkout / Node / npm ci / Playwright / build
│   ├── fail-closed TAC keyring guard
│   ├── собственный ephemeral TAC test keyring
│   ├── Security R4 → R4b → R5
│   └── cleanup [if: always()]
└── ui-shell-e2e [только pull_request из design/*]
    ├── checkout / Node / npm ci / Playwright / build
    ├── собственный ephemeral TAC test keyring при необходимости
    ├── npm run e2e:shell
    └── cleanup [if: always()]

security-e2e  <---- НЕТ needs / dependency ---->  ui-shell-e2e
```

## 5. Таблица изменений по файлам

| Файл | Текущая проблема | Предлагаемое изменение | Риск | Критерий приёмки |
|---|---|---|---|---|
| `.github/workflows/ci.yml` — triggers | `push: ['**']` запускает CI на всех ветках и может дублировать PR run | Ограничить push веткой `main`; сохранить PR в `main` | Feature push до PR не получает автоматический CI | Push main и PR main запускают CI; feature push без PR — нет |
| `ci.yml` — `security-e2e` | Shell failure блокирует R4/R4b/R5 через implicit `success()` | Удалить из job только Shell step; оставить security setup, fail-closed guard, keyring, R4/R4b/R5 и cleanup | Собственная ошибка security setup корректно оставит security suites skipped и job красным | Намеренный Shell failure не влияет на запуск и реальные outcomes R4/R4b/R5 |
| `ci.yml` — новый `ui-shell-e2e` | Нет отдельного job для Shell acceptance | Добавить job для PR из `design/*` с собственным setup, browser, build, keyring и `npm run e2e:shell` | Повтор setup/build увеличит Actions minutes; нужно подтвердить runtime keyring | Shell получает отдельный PASS/FAIL; UI failure не мешает security |
| `ci.yml` — job graph | UI и Security смешаны на уровне steps | Не добавлять `needs` или conditions, связывающие эти jobs | Последующее изменение может вернуть зависимость | Статическая проверка graph подтверждает независимость |
| `ci.yml` — cleanup / keyring | Сейчас keyring существует только в security job | Сохранить security cleanup; создать и удалять отдельный UI keyring внутри UI job | При аварийном завершении runner cleanup не гарантируется | Оба job используют разные ephemeral keyring; cleanup проверен после success/failure/cancellation |
| `.github/workflows/ui-audit.yml` | Push-only Shell step при отсутствии push trigger | Удалить только недостижимый Shell step; не менять audit phases и artifacts | Можно случайно задеть самостоятельный UI audit | PR и workflow_dispatch audit сохраняют текущую семантику; Shell job находится только в CI |

## 6. Пример diff (иллюстрация, НЕ применять)

Это ориентир для будущей реализации, не полный patch. Действующие setup-команды нужно переносить без изменения смысла. Diff не применялся.

```diff
 on:
   push:
-    branches: ['**']
+    branches: [main]
   pull_request:
     branches: [main]

 jobs:
   security-e2e:
     steps:
       # checkout / Node / npm ci / Playwright / build
       # fail-closed TAC guard / own ephemeral TAC keyring
-      - name: UI-002 browser keyboard acceptance (Tab / Enter / Shift+Tab)
-        if: startsWith(github.head_ref, 'design/') || startsWith(github.ref, 'refs/heads/design/')
-        working-directory: web
-        run: npm run e2e:shell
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
+      # provision a separate ephemeral TAC test keyring when runtime requires it
+      - name: Shell browser acceptance
+        working-directory: web
+        run: npm run e2e:shell
+      # cleanup this job's own keyring with if: always()
```

Отдельное изменение `.github/workflows/ui-audit.yml` — удалить только этот недостижимый step:
```yaml
- name: UI-002 browser keyboard acceptance (Tab / Enter / Shift+Tab)
  if: github.event_name == 'push'
  working-directory: web
  run: npm run e2e:shell
```

**Ссылка на этот текстовый diff после публикации:** раздел [«Пример diff»](#6-пример-diff-иллюстрация-не-применять) в данном handoff.

## 7. Required checks и branch protection

Повторно прочитаны доступные repository-level сведения:
- live endpoint ветки `main` сообщает `protected=false`, `protection.enabled=false`, required status checks выключены и contexts пусты;
- repository rulesets endpoint вернул пустой список `[]`;
- запрос деталей `/branches/main/protection` вернул HTTP 403 `Resource not accessible by integration`.

Что можно заключить:
- доступные сведения не показывают включённую classic branch protection или repository-level rulesets;
- endpoint деталей защиты недоступен текущей интеграции;
- organization-level rulesets, enterprise policies и иные настройки вне доступных прав не исключены;
- нет оснований утверждать, что R4/R4b/R5 сейчас настроены как required checks. Запуск step внутри workflow и обязательность check для merge — разные вещи.

Рекомендации owner/admin после отдельного решения:
1. Проверить organization/enterprise rules и настроить защиту `main`.
2. После первого run новой схемы выбрать фактические check contexts; не угадывать их заранее.
3. Минимально рассмотреть обязательные `security-e2e` и `quality-and-tests`; отдельно решить судьбу W-4 matrix checks.
4. Решить policy для Shell:
   - если Shell required на каждом PR, job должен выполняться на каждом PR;
   - если Shell нужен только для `design/*`, обычный единый required check на target branch сам по себе не выражает правило «required только для DESIGN source branch». Нужен отдельный согласованный governance/check механизм или запуск Shell на всех PR.
5. Требовать актуальные успешные checks на текущем HEAD; failed, pending, skipped или missing required security check не должны давать возможность merge.
6. Не вводить aggregate check, который сообщает SUCCESS при skipped/missing security job.

Настройки branch protection/rulesets в рамках этого анализа не менялись.

## 8. Критерии успешного независимого выполнения

### Структура и triggers
1. YAML обоих workflow синтаксически валиден.
2. Push в `main` запускает CI; PR в `main` запускает CI.
3. Push в feature branch без PR не запускает CI при утверждённой trigger policy.
4. PR из `design/*` показывает отдельные jobs `security-e2e` и `ui-shell-e2e`.
5. Между этими jobs нет `needs`, job-level conditions или expressions, зависящих от результата соседнего job.
6. UI-audit PR и workflow_dispatch сохраняют текущие audit phases; Shell step в UI-audit отсутствует.

### Независимость и fail-closed
7. Controlled test: Shell job намеренно завершается FAILURE; security job всё равно стартует, а R4/R4b/R5 действительно выполняются и имеют реальные outcomes.
8. Controlled test: Shell SUCCESS; security suite выполняется полностью.
9. UI setup failure (npm ci, Playwright, build или keyring) делает UI job FAILURE, но security job продолжает выполняться.
10. Security setup failure (npm ci, Playwright, build, fail-closed TAC guard или keyring provision) делает security job FAILURE; security tests не стартуют, UI job продолжает выполняться.
11. R4/R4b/R5 не используют `continue-on-error`; failure не маскируется. Зафиксировать ожидаемое поведение последовательных suites при failure предыдущего.
12. Ни один job не переводит failure другого job в success; missing/skipped security gate не маскируется агрегатором.

### Keyring, cleanup, cancellation и artifacts
13. Keyring каждого job уникален, ephemeral, имеет ограниченные права доступа и не является production secret.
14. UI Shell harness действительно получает собственный keyring через унаследованное окружение child process, если приложение требует его для старта.
15. Cleanup проверен после success, failure и cancellation, когда runner продолжает выполнение.
16. При hard termination/lost runner явно признаётся невозможность гарантировать cleanup; тестовые ключи не должны быть долговременными.
17. Отмена workflow не запускает security tests через `always()`; conclusion не подменяется SUCCESS.
18. Keyring не публикуется как artifact и не передаётся между jobs; повторный build не требует передачи build artifact.

### Required checks и Actions usage
19. В PR независимо видны Security и UI Shell conclusions.
20. Owner/admin подтверждает protection/ruleset и exact required contexts; негативный тест доказывает блокировку merge при failed/pending/skipped/missing обязательном security check.
21. Политика required для UI Shell соответствует фактическому scope `design/*` либо всем PR.
22. Сравнить число runs и Actions minutes до/после на сопоставимом интервале.

Ни один из этих acceptance tests в рамках read-only анализа не запускался.

## 9. Риски и owner decisions

Риски:
- повторный npm ci, установка Chromium и production build в UI job увеличат Actions usage на DESIGN PR;
- keyring UI job должен быть независимым; нельзя полагаться на env/filesystem security job;
- feature push до открытия PR не будет автоматически проверяться при минимальной trigger policy;
- conditional Shell job для `design/*` не становится автоматически универсальным required check на `main`;
- cleanup не гарантируется при жёстком завершении runner;
- последовательная семантика R4/R4b/R5 сохраняет возможность SKIPPED для более поздних suite после раннего failure.

Требуются решения владельца:
1. Утвердить два независимых jobs.
2. Утвердить push только на `main` и PR на `main`.
3. Утвердить Shell только для `design/*` или для всех PR.
4. Подтвердить сохранение последовательности R4 → R4b → R5 либо отдельно заказать изменение семантики security suite.
5. Утвердить удаление недостижимого Shell step из UI-audit.
6. Назначить owner/admin для защиты `main` и required checks.
7. Утвердить дополнительный Actions usage.
8. Отдельно решить, нужен ли автоматический CI на feature push до PR.
9. Отдельно разрешить будущую bounded implementation task и controlled acceptance с намеренно падающим Shell job.

## 10. Что невозможно подтвердить в рамках доступа и ограничений

- Детальные настройки classic branch protection недоступны из-за HTTP 403.
- Нельзя исключить organization-level или enterprise-level policies.
- Точные required check contexts после будущего workflow изменения неизвестны до первого реального run.
- Реальное поведение независимого UI keyring не проверялось запуском Shell job в отдельном runner; требуется controlled preflight в отдельной разрешённой реализации.
- Точные Actions minutes и экономия от изменения trigger не рассчитаны.
- Acceptance matrix, YAML validation, CI rerun и намеренное Shell failure не выполнялись, поскольку запуск CI запрещён.
- Нельзя утверждать, что предложенная схема уже реализована или прошла тесты.

## 11. Границы выполненной работы

Выполнено только read-only:
- live PR metadata/head/base;
- live branch refs и compare относительно main;
- содержимое workflow на точном PR HEAD;
- последние доступные workflow runs на exact HEAD и job/step conclusions;
- package scripts и Shell harness contract;
- обязательные Coordination governance docs и предыдущий handoff;
- доступные branch/ruleset endpoints.

Не выполнялось:
- изменения workflows, кода, тестов или конфигурации;
- изменения PR #137, его описания, refs или base;
- создание веток или PR;
- запуск, rerun или cancellation CI;
- изменение branch protection/rulesets;
- merge, rebase, deployment;
- изменение общих Coordination registers.

## 12. Итоговый статус

**FINAL PLAN READY — IMPLEMENTATION NOT AUTHORIZED.**

Точный анализируемый продуктовый SHA: `400b05fc196badbc473d77c95d5341b6069433db`. Live main на момент анализа: `bf9391cc7f2c772fd0f2587098a0793fb3f18394`. PR #137 остаётся OPEN / NOT MERGED и diverged от live main (12 ahead / 2 behind).

Рекомендуемое минимальное решение — независимые `security-e2e` и `ui-shell-e2e`, независимые ephemeral keyrings, push только на main плюс PR в main, удаление недостижимого Shell step из UI-audit. Не расширять UI-002 scope.

Этот handoff **не является разрешением на реализацию**. Для изменений требуется отдельное явное решение владельца.
