# DESIGN-PR137-CLEAN-SPLIT-AND-CI-PLAN-20261227

**Статус:** READ-ONLY DIAGNOSTIC + TECHNICAL PLAN / IMPLEMENTATION NOT AUTHORIZED  
**Дата live-проверки:** 2026-12-27  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**PR:** [#137](https://github.com/avsuglobov/Var3-Qwen/pull/137)  
**Live main HEAD:** `bf9391cc7f2c772fd0f2587098a0793fb3f18394`  
**Live PR branch HEAD:** `400b05fc196badbc473d77c95d5341b6069433db`  
**PR base object SHA returned by PR API:** `a31262264c97db5b0fa04ea3b80563a5a239b660`  
**Compare merge base (live main...PR head):** `a31262264c97db5b0fa04ea3b80563a5a239b660`  
**Coordination HEAD перед публикацией:** `a013c9351b2319291a7469504c3e69ee5e96703a`  
**Предыдущие handoffs:**  
- [Comprehensive remediation](DESIGN-PR137-COMPREHENSIVE-REMEDIATION-20261227.md)  
- [Final owner decision package](DESIGN-PR137-FINAL-OWNER-DECISION-PACKAGE-20261227.md)

---

## 1. Executive decision

### Рекомендуемое решение

**Стратегия B: оставить PR #137 и его существующую ветку как единственную историю UI-002, но после отдельного owner approval привести итоговый diff к узкому UI-002 scope. Не создавать второй PR и не закрывать текущий PR без необходимости.**

Это означает не «оставить PR как есть». После разрешения владельца предлагается:
- сохранить все 12 исходных commits и ссылки на два CI run, где UI-002 assertions прошли;
- учесть два новых коммита live main без rebase/force-push;
- добавить обычные, не переписывающие историю commits, которые удалят из итогового diff workflow changes и вынесут UI-002 browser test из общего Shell script;
- оставить в PR только UI-002 CSS, отдельный browser test, необходимый npm script и минимальное удаление перемещённого UI-002 блока из общего Shell script;
- повторить acceptance на итоговом exact HEAD.

**Ни одна из этих операций не выполнялась.** Текущая задача разрешает только read-only диагностику и отдельный handoff в Coordination.

### Почему

На exact PR HEAD `400b05fc...` оба CI лога содержат **48/48 PASS UI-002 assertions**. После этого общий Shell script завершается тремя независимыми legacy failures: fonts, /team, search fixture. Shell job находится внутри `security-e2e`; поэтому R4/R4b/R5 получают SKIPPED по стандартному implicit `success()` поведению GitHub Actions.

Это не даёт оснований:
- считать Security прошедшим;
- объявлять общий Shell regression PASS;
- менять продуктовые шрифты, Beta registry, навигацию или поиск ради старых ожиданий;
- принимать текущий смешанный diff.

### Подтверждённое / рекомендация / неизвестное

| Категория | Содержание |
|---|---|
| Подтверждённый факт | PR открыт; refs и diff повторно прочитаны live; 48 UI-002 assertions PASS в каждом из двух Shell logs; Shell suite FAIL; R4/R4b/R5 SKIPPED |
| Инженерная рекомендация | Сохранить текущий PR, очистить его итоговый diff additive commits, изолировать UI-002 job и отделить Security job |
| Неподтверждённое | Ручная keyboard review, screen-reader smoke, фактические billed runner minutes, эффективные org/enterprise rules |
| Требует owner approval | Любые изменения branch, tests, package scripts, workflows, PR metadata, triggers и branch protection |

---

## 2. Live refs и PR state

### 2.1 Текущие refs

Повторный live GitHub API read:

| Ref | Live SHA | Статус |
|---|---|---|
| `main` | `bf9391cc7f2c772fd0f2587098a0793fb3f18394` | Основная продуктовая база |
| `design/UI-002-skip-link-focus` | `400b05fc196badbc473d77c95d5341b6069433db` | Источник PR #137 |
| `Coordination` до публикации этого handoff | `a013c9351b2319291a7469504c3e69ee5e96703a` | Документация/handoffs |

PR #137:
- state: OPEN;
- merged: false;
- mergeable: true;
- mergeable_state: unstable;
- base ref: main;
- head ref: design/UI-002-skip-link-focus;
- 12 commits;
- 4 changed files;
- +188 / -10.

PR API object вернул `base.sha=a312622...`; отдельное live чтение branch `main` вернуло `bf9391...`. Поэтому для актуального compare использован именно live main branch SHA. Compare live main...PR head:
- status: diverged;
- ahead_by: 12;
- behind_by: 2;
- merge base: `a31262264c97db5b0fa04ea3b80563a5a239b660`.

### 2.2 Устаревший coordination snapshot

Текущий текст `LIVE_BRANCH_REGISTRY.md` содержит исторические значения main@a312622 и PR head@0e71e004. Они не совпадают с текущими live refs. Перед любыми будущими действиями нужно снова получать refs из GitHub API; этот handoff не обновляет общий реестр и не переопределяет его исторические записи.

Также `PROJECT_NEXT_STEPS.md` и прежние handoffs содержат более ранний статус browser acceptance NOT RUN. Он устарел относительно двух текущих run logs, где UI-002 assertions уже выполнены. Их результат не переносится на новый SHA автоматически.

---

## 3. Точный diff и commit history

### 3.1 Фактические changed files

Compare API для live main SHA и live PR HEAD вернул:

| Файл | Статус | Additions | Deletions | Смысл |
|---|---:|---:|---:|---|
| `.github/workflows/ci.yml` | modified | 7 | 1 | CI trigger + Shell step внутри Security job |
| `.github/workflows/ui-audit.yml` | modified | 5 | 0 | Добавлен недостижимый push-only Shell step |
| `web/e2e/shell.check.mjs` | modified | 174 | 7 | UI-002 matrix добавлена в общий Shell regression script |
| `web/styles/globals.css` | modified | 2 | 2 | Skip-link CSS |

Ссылки:
- [PR files](https://github.com/avsuglobov/Var3-Qwen/pull/137/files)
- [PR commits](https://github.com/avsuglobov/Var3-Qwen/pull/137/commits)
- [CI workflow на PR HEAD](https://github.com/avsuglobov/Var3-Qwen/blob/400b05fc196badbc473d77c95d5341b6069433db/.github/workflows/ci.yml)
- [UI Audit workflow на PR HEAD](https://github.com/avsuglobov/Var3-Qwen/blob/400b05fc196badbc473d77c95d5341b6069433db/.github/workflows/ui-audit.yml)
- [Shell test на PR HEAD](https://github.com/avsuglobov/Var3-Qwen/blob/400b05fc196badbc473d77c95d5341b6069433db/web/e2e/shell.check.mjs)
- [CSS на PR HEAD](https://github.com/avsuglobov/Var3-Qwen/blob/400b05fc196badbc473d77c95d5341b6069433db/web/styles/globals.css)

### 3.2 Все 12 commits

| № | SHA | Commit message | Классификация |
|---:|---|---|---|
| 1 | `17149ad3bcc5` | fix(ui-002): reveal skip link for keyboard-visible focus | UI-002 |
| 2 | `d412c88b71e5` | test(ui-002): assert visible skip link and main focus navigation | UI-002 |
| 3 | `0e71e0043be5` | test(ui-002): cover forward and reverse visible keyboard focus | UI-002 |
| 4 | `71d79d21690b` | test(design): run UI-002 browser acceptance on work branch | CI/test integration |
| 5 | `11d889e37487` | ci(design): keep UI audit workflow PR and manual triggers | CI infrastructure |
| 6 | `19f5bf0560b5` | test(design): run UI-002 browser acceptance in CI | CI/test integration |
| 7 | `84173fc8afff` | fix(ci): provision TAC keyring before UI shell E2E | CI infrastructure |
| 8 | `49a0ebffdde0` | fix(ui-002): keep skip link outside clipped shell | UI-002 |
| 9 | `7350a85c8494` | fix(ui-002): keep skip link focusable in viewport | UI-002 |
| 10 | `9555b9fafc0c` | fix(ui-002): hide skip link without clipping focus target | UI-002 |
| 11 | `03e845565e84` | test(ui-002): capture first-tab focus diagnostics | UI-002 diagnostics |
| 12 | `400b05fc196b` | test(ui-002): isolate skip-link check from onboarding modal | UI-002 test isolation |

История перемешана: workflow/test-integration commits находятся между UI commits. Поэтому нельзя механически переносить только первые три или только commits с `ui-002` в названии и считать это точным чистым diff. Нужна проверка конечного tree/diff после additive cleanup.

### 3.3 PR description устарел

Live PR body всё ещё говорит:
- base `a312622...`;
- head `0e71e004...`;
- 3 commits ahead / 0 behind;
- 2 files changed;
- workflow changes отсутствуют;
- dedicated browser acceptance NOT RUN.

Live факт: PR head `400b05fc...`, 12 ahead / 2 behind, 4 файла, workflow changes присутствуют, UI-002 assertions выполнены в обоих Shell logs. Описание необходимо переписать после будущего согласованного изменения diff, но сейчас PR не редактировался.

---

## 4. Рекомендуемая судьба PR #137: сравнение A/B/C

| Критерий | A. Оставить без изменений | B. Очистить тот же PR | C. Закрыть и создать новый |
|---|---|---|---|
| Безопасность | Низкая для merge: Security skipped, scope смешан | Высокая после чистого diff и повторной приёмки | Средняя/высокая при чистом новом base, но есть риск потерять контекст |
| Объём изменений | Сейчас ноль; позже всё равно потребуется разбор | Средний: sync main, восстановление workflows, перенос теста | Высокий: новый branch/PR, восстановление UI изменений и контекста |
| Риск конфликтов | Средний при дальнейшей синхронизации | Средний: main ahead на 2; решается merge и ручным diff review | Низкий/средний, так как новый branch от main, но повторная реконструкция |
| Воспроизводимость | Низкая: UI test смешан с broad Shell | Высокая: отдельный тест и отдельный job | Высокая после полного повторного запуска |
| Стоимость CI | Высокая при текущих push+PR triggers; повторы дают дубли | Средняя: один PR run + отдельный UI job; триггер можно нормализовать | Высокая на переходе: новый PR запускает новый набор checks |
| Сложность review | Высокая: UI + CI + Shell debt | Низкая/средняя: чистый UI scope, история сохранена | Средняя: новый PR чистый, но reviewer должен сверять происхождение |
| Влияние на сроки | Кажется коротким, но merge readiness не достигается | Среднее, без потери истории | Дольше из-за нового PR и повторного согласования |

### Выбор: B — очистить текущий PR #137

Почему не A: текущий PR нельзя принимать; Security R4/R4b/R5 не выполнены, workflow changes вне UI-002, description неверен.

Почему не C: новый PR не даёт технического преимущества перед очисткой существующей ветки, но создаёт дополнительный PR/branch и разрывает прямую историю. Branch governance в Coordination допускает один UI-002 task branch и один PR; текущие refs уже существуют. Не создавать вторую пару без отдельного решения владельца.

### Безопасная схема B после approval

1. Сохранить текущую ветку и все 12 commits как историю.
2. Перед началом повторно сверить exact live main, PR head и ветку.
3. Учесть текущий main в существующей task branch обычным merge main → task branch, если владелец отдельно разрешит sync. Не делать rebase и force-push.
4. После merge проверить каждый конфликт; не разрешать его массовой заменой файлов.
5. Добавить отдельный cleanup commit, возвращающий `.github/workflows/ci.yml` и `.github/workflows/ui-audit.yml` к актуальным версиям main. Не восстанавливать файлы из старого merge-base: на main есть два новых коммита.
6. Вынести UI-002 assertions в самостоятельный `web/e2e/ui-002.check.mjs`.
7. Удалить из `web/e2e/shell.check.mjs` только перемещённый UI-002 block; остальные Shell regression checks оставить без изменения.
8. Добавить отдельный `e2e:ui-002` script в `web/package.json`.
9. Проверить итоговый compare: workflow files больше не должны отличаться от main; UI CSS/test/script должны быть единственными содержательными изменениями.
10. Повторить все acceptance на итоговом HEAD и обновить PR description только после разрешения.

Так сохраняются исходные commits, исходный PR URL и исторические CI evidence. Старый 48/48 результат остаётся доказательством исходного HEAD, но итоговый очищенный HEAD обязан повторить acceptance.

---

## 5. Чистая спецификация UI-002

### 5.1 Функциональный scope

UI-002 — только keyboard-visible skip-link и переход к основному содержимому:

1. Первый Tab переводит фокус на skip-link.
2. При фокусе ссылка реально видима: `display`, `visibility`, `opacity`, bounding box и viewport корректны.
3. Видимый focus indicator присутствует, не обрезан и различим в light/dark.
4. `href="#main"`.
5. На странице существует ровно ожидаемый landmark `main#main`.
6. Enter активирует ссылку; URL hash становится `#main`, фокус перемещается на main landmark.
7. Следующий Tab переводит фокус на следующий доступный элемент; focus ring виден.
8. Shift+Tab продолжает последовательность фокуса корректно; focus ring виден.
9. Матрица: light/dark × 375×800, 768×900, 1440×900 × reduced-motion no-preference/reduce.
10. App Shell, навигация и main landmark не регрессируют.

Текущая матрица: 12 browser contexts × 4 assertions = 48 assertions. В логах каждого из двух запусков присутствуют ровно 48 успешных UI-002 строк.

### 5.2 Разрешённые файлы в узком UI-002 diff

| Файл | Допустимое изменение |
|---|---|
| `web/styles/globals.css` | Skip-link positioning/visibility и необходимый focus state |
| `web/e2e/ui-002.check.mjs` | Самостоятельная UI-002 browser acceptance |
| `web/package.json` | Отдельная команда `e2e:ui-002` |
| `web/e2e/shell.check.mjs` | Только удаление перемещённого UI-002 блока из общего Shell suite |

Последний файл остаётся в diff лишь как техническая операция изоляции теста. Другие Shell assertions не менять в W1.

### 5.3 Исключения из UI-002

Не включать:
- `.github/workflows/**`;
- font CSS/assets и общий font regression check;
- `/team` navigation и Beta/WIP registry;
- search API, search index и fixtures;
- onboarding product behavior;
- App Shell markup, если новый доказанный defect не требует отдельного approval;
- API/backend/DB/auth/tenant/workspace;
- UI-003, контрастные и другие unrelated accessibility tasks.

### 5.4 UI-002 acceptance

| Check | PASS |
|---|---|
| First Tab | `document.activeElement` — skip-link |
| Visible | ссылка не прозрачна/не скрыта, bounds положительные и полностью в viewport |
| Focus-visible | `:focus-visible` true; видимый ring ожидаемого токена |
| Target | `href="#main"`, `main#main` существует |
| Enter | hash `#main`, активный элемент — main |
| Forward Tab | следующий фокусируемый элемент видим и имеет ring |
| Shift+Tab | обратная последовательность корректна и ring видим |
| Theme | light + dark |
| Viewports | 375×800, 768×900, 1440×900 |
| Motion | no-preference + reduce |
| App Shell | нет регрессий landmark и основного каркаса |
| Evidence | отдельный job/report; failure trace/screenshot; exact SHA |

Дополнительно выполнить ручную Tab/Shift+Tab/Enter review. Screen-reader smoke test полезен как дополнительная проверка, но не подменяет перечисленные keyboard criteria. Ручные проверки на текущем HEAD не подтверждены.

---

## 6. Независимая CI job architecture

### 6.1 Целевая структура

Все четыре jobs находятся в одном CI workflow и не имеют взаимных `needs`:

| Job ID | Ответственность | Требуемая независимость |
|---|---|---|
| `quality-and-tests` | typecheck, lint, полный Vitest, color checks, AI dry-run, production build | Самостоятельный job |
| `w4-entitlement-projection` | PostgreSQL 16/17 matrix | `fail-fast: false`, отдельный service DB на каждый matrix job |
| `security-e2e` | security setup, fail-closed TAC guard, собственный keyring, R4/R4b/R5, cleanup | Не зависит от UI Shell |
| `ui-shell-e2e` | собственный setup/build/keyring при необходимости, только UI-002 acceptance, cleanup | Не зависит от Security |

Ни один job не должен быть условно отключён для обычного PR в main. Не добавлять `needs: security-e2e` в UI job и `needs: ui-shell-e2e` в Security job.

### 6.2 Что убрать из текущего Security job

Удалить из `security-e2e`:
- условный UI Shell step;
- запуск `npm run e2e:shell`.

Оставить:
- checkout/setup;
- npm ci;
- Playwright Chromium;
- production build;
- fail-closed missing-keyring guard;
- provision собственного ephemeral TAC keyring;
- R4/R4b/R5;
- always cleanup.

### 6.3 UI Shell job

Отдельный runner выполняет:
- checkout exact PR merge ref/commit, который проверяет GitHub Actions;
- Node 22 + npm ci;
- Playwright Chromium;
- production build;
- создание собственного тестового TAC keyring, если он необходим для `next start`;
- отдельную команду `npm run e2e:ui-002`;
- cleanup.

В текущем проекте есть прямые признаки необходимости keyring для browser job:
- Security workflow выполняет fail-closed startup check без keyring;
- UI Audit full mode создаёт отдельный `aiws-tac-a11y` keyring перед keyboard/a11y E2E.
Поэтому **планировать собственный keyring в UI Shell job как необходимый**, пока отдельный изолированный startup test не докажет обратное.

### 6.4 Почему не использовать artifacts для keyring

Каждый job — отдельный runner. Keyring должен создаваться на месте из случайного тестового секрета:
- каталог mode 0700;
- файл mode 0600;
- `AIWS_TAC_KEYRING_PATH` и `AIWS_TAC_ENV=test` заданы только в своём job;
- никакого artifact upload, cache, output или меж-job передачи ключа;
- cleanup удаляет файл и каталог через `if: always()`.

Artifacts допустимы только для Playwright report, trace, screenshot и текстовых диагностик без секретов.

### 6.5 Security fail-closed: правильная модель

Не добавлять просто `always()` к R4/R4b/R5.

Предлагаемая последовательность:

1. Setup шаги выполняются обычным default success path.
2. Fail-closed guard проверяет, что запуск с отсутствующим TAC keyring завершается ожидаемым отказом, а не запускает приложение.
3. Provision создаёт собственный ephemeral keyring.
4. Отдельный шаг `security_ready` выполняет финальную проверку обязательной подготовки (keyring существует, путь доступен, режимы прав корректны, тестовая среда задана).
5. Каждый из R4/R4b/R5 запускается с условием вида:
   `if: !cancelled() && steps.security_ready.outcome == 'success'`.
6. Условие не зависит от outcome предыдущего security test. Поэтому R4b и R5 всё равно запускаются, если R4 завершился FAIL, но окружение было подготовлено.
7. Если checkout/npm/Playwright/build/fail-closed guard/keyring/security_ready падает, `security_ready` не SUCCESS и ни одна security suite не запускается. Job остаётся FAILURE.
8. Cleanup keyring выполняется через `if: always()` при доступном runner.

Это не soft-fail: любой failed security suite оставляет job FAILURE. Если один security suite упал, последующие suites выполняются, но job не становится успешным. Если подготовка не удалась, suites остаются SKIPPED и job не может стать SUCCESS.

**Критический gate:** не использовать `continue-on-error`; не создавать aggregate check, который считает skipped/missing Security успешным.

### 6.6 Поведение при отказах

| Отказ | Security | UI Shell | Общий CI |
|---|---|---|---|
| UI browser assertion FAIL | R4/R4b/R5 всё равно запускаются | FAILURE | FAILURE |
| Security setup/build/keyring FAIL | Security FAILURE; suites skipped из-за отсутствия `security_ready` | Выполняется независимо | FAILURE |
| R4 FAIL при успешной подготовке | R4b и R5 всё равно выполняются; job FAILURE | Независим | FAILURE |
| R4b FAIL | R5 выполняется; job FAILURE | Независим | FAILURE |
| UI job setup FAIL | Security выполняет полный security sequence | UI FAILURE | FAILURE |
| Security suite FAIL | Security FAILURE | UI может PASS | FAILURE |
| Cancellation | Не обещать cleanup при hard runner loss; always cleanup при доступном runner | Аналогично | Cancelled/failed, не PASS |
| Missing Security job | Required Security check остаётся missing/pending/failed | UI может PASS | Merge запрещён политикой required check |

---

## 7. TAC keyring lifecycle

### 7.1 Security

Текущий workflow уже:
- проверяет fail-closed запуск с недоступным keyring;
- создаёт случайный тестовый secret;
- создаёт каталог 0700 и файл 0600;
- экспортирует переменные через GITHUB_ENV;
- удаляет keyring через `if: always()`.

В обоих live CI runs cleanup завершился SUCCESS.

### 7.2 UI Shell

Отдельный UI runner не может читать файл из Security runner. Если Next server требует TAC keyring, UI job создаёт свой собственный эфемерный keyring с теми же правилами доступа, но с другим случайным secret и отдельным каталогом. Не копировать файл, не использовать общий artifact и не кэшировать секрет.

### 7.3 Cancellation / timeout

Cleanup step должен иметь `if: always()`. Это обеспечивает попытку cleanup после обычного failure и cancellation, пока runner исполняет шаги. При hard termination, потере runner или инфраструктурном kill cleanup не гарантирован. Не заявлять абсолютную гарантию удаления при потере runner; секрет эфемерен и существует только в runner-local temp.

---

## 8. Shell test debt — три отдельные задачи

### 8.1 T1: Cyrillic font loading test

**Подтверждённый дефект теста:** проверка ждёт `document.fonts.ready`, затем ищет уже загруженные FontFace с unicode-range U+400-45F. Для AppMono она вызывает `document.fonts.check("12px AppMono", "cv-1")` — это латинский sample, который не инициирует загрузку кириллического face. Также текущая проверка `document.fonts.check` для AppMono использует только Latin text. Лог показывает FAIL aggregate check, но не 404 и не повреждение WOFF2.

**Факты продукта:** CSS содержит отдельные Latin/Cyrillic faces; три Cyrillic WOFF2 assets существуют; blanket preload сознательно не используется, чтобы не загружать ненужные subsets на каждой странице.

**Требуемое исправление теста:**
1. Для AppSerif, AppSans и AppMono явно вызвать `document.fonts.load` с кириллическим sample (например, «АБВГ абвг Ёё №») и точным весом/размером.
2. Дождаться результата каждого вызова и `document.fonts.ready`.
3. Проверить returned FontFace list и `FontFace.status === 'loaded'`; проверить `document.fonts.check` с тем же кириллическим sample.
4. Проверить успешные HTTP responses именно локальных WOFF2 запросов и отсутствие неожиданного 404/blocked response.
5. Проверить computed CSS font-family целевого элемента. Помнить: computed font-family возвращает CSS stack, а не гарантированное имя физически отрисовавшего glyph шрифта.
6. Проверить фактический рендер кириллических glyphs для заголовка, body и monospaced sample по browser screenshot/visual evidence; не считать один computed style доказательством отсутствия fallback.
7. Сохранить Latin subset checks отдельно.

**Acceptance:**
- все три семейства явно запрашивают кириллицу;
- все нужные FontFace загружены;
- WOFF2 HTTP responses успешны;
- `document.fonts.check` для кириллического sample проходит для каждого семейства;
- screenshot показывает корректные Cyrillic glyphs в трёх ролях;
- латиница не регрессирует;
- test output показывает конкретное семейство и sample при failure.

**Negative checks:**
- искусственный 404 одного Cyrillic WOFF2 должен давать понятный FAIL;
- удалённая/неподходящая unicode-range декларация должна давать FAIL;
- успешная загрузка AppSerif не должна маскировать отсутствие AppMono;
- отсутствие запроса к AppMono Cyrillic не может ошибочно считаться PASS.

**Не менять:** WOFF2 assets и CSS, пока воспроизводимый browser evidence не докажет продуктовый дефект.

### 8.2 T2: /team navigation assertion

**Подтверждено исходниками:**
- `/team` → `/agents?tab=team` в `web/lib/nav-redirects.ts`;
- текущий registry не помечает team как Beta;
- `BETA_SECTION_IDS=[]`;
- unit test ожидает `isBetaSection("team") === false`;
- shell assertion требует `[data-testid=page-beta]`, что противоречит актуальному registry.

**Исправить только ожидание теста:**
1. Открыть `/team`.
2. Дождаться URL `/agents?tab=team`.
3. Проверить heading `AI-сотрудники`.
4. Проверить активную вкладку Team: `[data-testid=section-tab][data-tab-id=team][aria-current=page]`.
5. Не требовать Beta badge.

**Acceptance:**
- URL соответствует redirect;
- heading соответствует странице;
- tab Team существует и активен;
- нет ложного требования Beta marker;
- остальные redirects не меняются.

**Negative checks:**
- неправильный redirect должен давать FAIL;
- неактивная вкладка Team должна давать FAIL;
- другой tab должен давать FAIL;
- отсутствие Beta badge не должно давать FAIL, пока registry не утверждает обратное.

**Не менять:** `web/lib/wip.ts`, Beta registry, route mapping и product UI.

### 8.3 T3: deterministic search fixture

**Подтверждено:**
- `GET /api/search` вызывает `getServerStore().driverSearch()`;
- при отсутствии backend возвращается пустой результат;
- search index обновляется после записи снимка с debounce 150 ms;
- clean-start E2E уже использует `AIWS_DB_DRIVER=file` и отдельный `AIWS_DATA_DIR`;
- текущий `shell.check.mjs` запускает сервер без собственного disposable data directory и не создаёт запись с текстом «тариф»;
- demo data загружаются явно через POST `/api/data/demo`, а не автоматически при clean start.

**Требуемый тест:**
1. Создать уникальный per-run temp data directory, например через поддерживаемые `AIWS_DB_DRIVER=file` + `AIWS_DATA_DIR`; конкретный путь формируется в runner temp и не переиспользуется.
2. Поднять Next server, направленный только на этот disposable store.
3. Создать synthetic record с уникальным токеном и нужным русским словом через поддерживаемый API/test fixture (не SQL и не shared DB).
4. Дождаться завершения search index debounce и проверить GET `/api/search?q=...`.
5. Проверить, что API вернул созданный synthetic record с ожидаемым типом.
6. Проверить UI command palette: результат виден, тип/snippet корректны, click открывает ожидаемый раздел и закрывает palette.
7. В finally остановить server и удалить только этот temp store.
8. Не запускать demo/reset на общей БД. Если используется POST `/api/data/demo`, endpoint вызывается только на disposable store.

**Acceptance:**
- изолированный store пуст до fixture;
- API до fixture не возвращает synthetic result;
- после записи результат появляется после индексации;
- API и UI возвращают один и тот же ожидаемый entity;
- click работает;
- cleanup удаляет только текущий disposable directory;
- повторный запуск с новым directory не видит данные прошлого запуска.

**Negative checks:**
- без fixture ожидается пустой результат, а не ложный PASS;
- неправильный data directory/неинициализированный driver даёт явную ошибку;
- до окончания debounce test не объявляет индекс готовым;
- после cleanup старый synthetic record недоступен;
- попытка направить fixture на запрещённый shared/staging/production target должна быть заблокирована конфигурацией теста.

**Не менять:** production search API/index logic, tenant/auth, общую DB и данные окружений.

---

## 9. Workflow triggers

### 9.1 Текущий CI trigger

На PR HEAD `.github/workflows/ci.yml`:

```yaml
on:
  push:
    branches: ['**']
  pull_request:
    branches: [main]
```

То есть CI запускается:
- на каждый push во все ветки;
- на PR в main;
- следовательно, после открытия PR один commit feature branch может запускать и push CI, и PR CI.

Workflow не содержит `workflow_dispatch`.

### 9.2 Рекомендуемая минимальная trigger policy

```yaml
on:
  push:
    branches: [main]
  pull_request:
    branches: [main]
```

Последствия:
- push в main запускает интеграционный CI после merge;
- pull_request в main запускает обязательный pre-merge CI;
- feature push без PR не запускает основной полный CI;
- после открытия PR проверки запускаются по pull_request;
- ручной workflow_dispatch можно добавить отдельно, но ручной запуск не заменяет required PR check.

### 9.3 Компромисс feature branches

Плюсы отказа от push-all-branches:
- устраняет дублирование полного CI для commit, который уже проверяется в PR;
- снижает runner usage;
- один источник pre-merge evidence — PR run.

Минусы:
- feature branch без открытого PR не получает автоматическую полную проверку;
- ошибка обнаруживается позже — при открытии/обновлении PR.

Если владельцу нужна проверка до PR, выбрать отдельный manual dispatch или узкий preflight workflow. Не возвращать полный push CI на все branches без оценки стоимости.

### 9.4 UI Audit paths и unreachable step

На PR HEAD `.github/workflows/ui-audit.yml`:
- triggers: pull_request в main с paths filter и workflow_dispatch;
- push trigger отсутствует;
- paths include app/components/nav/config/audit scripts/package files/workflow itself;
- paths не включают `web/styles/**` и `web/e2e/**`;
- в steps есть UI-002 Shell step с `if: github.event_name == 'push'`, который недостижим при объявленных triggers.

Live UI Audit PR run завершился SUCCESS, но этот UI-002 step получил SKIPPED. В режиме p1 keyboard/a11y full steps тоже ожидаемо SKIPPED, потому что они ограничены `AUDIT_MODE == 'full'`.

**Рекомендация:**
- удалить недостижимый push-only UI Shell step из UI Audit;
- добавить `web/styles/**` и `web/e2e/**` в paths, если эти изменения должны запускать UI audit;
- оставить UI Audit advisory workflow; не выдавать его SUCCESS за UI-002 acceptance;
- отдельный UI Shell job сделать единственным источником обязательного UI-002 check.

### 9.5 W-0.1 migrations trigger

`.github/workflows/w01-migrations.yml` запускается на PR в main при изменениях `web/**` или `infra/migrations/**`, а также на ограниченных infra/audit push и manual dispatch. Поэтому PR #137 запустил W-0.1 migrations на PG16/PG17 из-за web changes. Оба job PASS. Это отдельный workflow, не часть четырёх-job CI архитектуры; сохранить его trigger policy отдельно.

---

## 10. Runner cost analysis

### 10.1 Измеренные wall-clock durations

По GitHub workflow run metadata:

| Run | Event | Started | Updated/completed | Elapsed workflow time | Result |
|---|---|---|---|---:|---|
| [52108234358](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108234358) | push | 12:25:45Z | 12:29:20Z | 3m35s | FAILURE |
| [52108240422](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422) | pull_request | 12:25:48Z | 12:28:52Z | 3m04s | FAILURE |
| [52108240437](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240437) | pull_request | 12:25:48Z | 12:34:43Z | 8m55s | SUCCESS |
| [52108240403](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240403) | pull_request | 12:25:48Z | 12:26:47Z | 0m59s | SUCCESS |

Это elapsed workflow duration, не сумма runner/billed minutes. Интеграция в доступном job summary не вернула started_at/completed_at каждого job, поэтому точные billed minutes, OS multiplier и округление установить нельзя.

Push и PR CI runs стартовали с разницей 3 секунды и выполнялись почти одновременно. Это два отдельных workflow запуска и две группы runner jobs для одного commit. Они дублируют CI работу, хотя их wall-clock интервалы перекрываются.

UI Audit run создал один artifact `ui-audit-52108240437` размером 983,925 bytes; expiry указан на 2027-03-27.

### 10.2 Стоимость целевой архитектуры

- Security job уже сейчас выполняет npm ci, Playwright install и production build. Перенос R4/R4b/R5 в отдельный Security job сам по себе не должен добавлять второй Security setup — он остаётся в этом job.
- Новый независимый UI Shell job добавляет собственный checkout, npm ci, Playwright install, production build, keyring provisioning (если нужен) и browser execution.
- Между jobs нельзя безопасно передавать keyring. Build artifact можно было бы передавать, но тогда общий build job становится общей зависимостью; это усложняет failure isolation. В минимальном варианте jobs строят приложение независимо.
- Feature push trigger main CI убирает один полный duplicate workflow при обычном PR flow.
- UI Shell job повышает runner consumption на один setup/build/browser job на каждый PR, если check обязателен для всех PR.

**Итог по стоимости:** точную экономию или удорожание в billed minutes нельзя доказать текущими данными. Для обычного PR текущая схема запускает push CI + PR CI, а целевая — один PR CI, но с отдельным UI job. Вероятно, удаление дублирующего CI частично или полностью компенсирует добавленный UI runner; это гипотеза, проверить её можно только по нескольким будущим runs и GitHub billing/usage data.

Безопасные способы снизить затраты:
1. Убрать full CI push trigger на все feature branches.
2. Сохранить npm cache через setup-node и lockfile key.
3. Не запускать UI Audit full mode автоматически на каждый PR; оставить p1 PR + full manual.
4. Не запускать лишние повторные build шаги внутри одного job, если это не ломает изоляцию.
5. Не удалять security suites и не переводить их в soft-fail.
6. Не кэшировать ключи, DB state или секреты.

---

## 11. Required checks и branch protection

### 11.1 Live governance evidence

- Branch API для `main` сообщает `protected=false`.
- Repository rulesets endpoint `/repos/avsuglobov/Var3-Qwen/rulesets?includes_parents=true` вернул пустой список.
- Branch protection detail endpoint вернул HTTP 403 Resource not accessible by integration.

Следовательно, доступные сведения не показывают включённую classic protection или repository rulesets. Но endpoint 403 не позволяет исключить org/enterprise policy, недоступную текущей интеграции. Не утверждать, что effective branch protection полностью отсутствует.

### 11.2 Рекомендуемые required contexts

Для каждого PR в main:
- `quality-and-tests`;
- `w4-entitlement-projection` PG16;
- `w4-entitlement-projection` PG17;
- `security-e2e`;
- `ui-shell-e2e`.

Дополнительно:
- W-0.1 migrations PG16/PG17 — если owner policy требует этот gate для всех web/migration PR; текущий workflow запускает их на `web/**` и `infra/migrations/**`.
- UI Audit — оставить advisory, если владелец не решит сделать его required. Не путать p1 visual audit с UI-002 keyboard acceptance.

Точные GitHub check context names необходимо подтвердить по первому новому run после реализации. Не полагаться только на job ID: GitHub branch protection сопоставляет отображаемые check names/source.

### 11.3 Skipped/missing semantics

Для обязательной приёмки:
- required job должен реально стартовать;
- job conclusion SUCCESS;
- security suites должны реально выполниться;
- SKIPPED, missing, cancelled, neutral или отсутствие check не засчитываются как acceptance PASS;
- UI Shell check должен быть применим ко всем PR, если он глобально required; нельзя сделать required job только для `design/*` и ожидать, что все остальные PR смогут merge.

Не добавлять path/branch conditions, которые пропускают required job на некоторых PR.

### 11.4 Negative merge-blocking test

После настройки branch protection владелец/admin должен в отдельном тестовом PR:
1. подтвердить, что все обязательные contexts появляются;
2. намеренно получить FAILURE в Security job — merge должен блокироваться;
3. проверить, что UI Shell PASS не компенсирует Security FAILURE;
4. проверить отсутствие Security job/check — merge должен оставаться заблокированным;
5. проверить Security SKIPPED — merge должен оставаться заблокированным;
6. вернуть тестовый PR в безопасное состояние и не сливать его.

Не выполнять этот negative test на production release PR и не менять main protection без owner/admin approval.

---

## 12. CI acceptance matrix

| Сценарий | Ожидаемый результат |
|---|---|
| PR в main | Все четыре CI jobs стартуют независимо |
| Push в main | Все четыре CI jobs стартуют |
| Feature push без PR | Основной CI не запускается при рекомендуемом trigger policy |
| PR создан после feature push | PR CI стартует |
| UI Shell FAIL | Security выполняет R4/R4b/R5 |
| Security setup FAIL | Security FAILURE; UI Shell выполняется отдельно |
| Keyring guard FAIL | Security suites не стартуют; Security FAILURE |
| Keyring provision FAIL | `security_ready` отсутствует/не SUCCESS; Security suites не стартуют |
| R4 FAIL при успешном setup | R4b и R5 всё равно запускаются; job FAILURE |
| R4b FAIL | R5 запускается; job FAILURE |
| R5 FAIL | Security job FAILURE |
| Все R4/R4b/R5 PASS | Security job SUCCESS |
| UI Shell setup FAIL | UI job FAILURE; Security не зависит от него |
| UI-002 assertions | 48/48 PASS на точном итоговом SHA |
| Keyring isolation | Разные job-local keys, нет artifacts/cache передачи |
| Cleanup | `if: always()` выполняется при доступном runner |
| Artifact scan | Нет TAC keyring/secret в artifacts |
| Cancellation | cleanup best effort; hard runner loss не маскируется как PASS |
| Required check missing | Merge blocked |
| Required check skipped | Merge blocked по acceptance policy |
| Required check failure | Merge blocked |
| PR behind main | Sync разрешён только после owner approval; все checks повторяются на новом HEAD |
| UI Audit CSS-only PR | Paths filter запускает UI audit |
| UI Audit E2E-only PR | Paths filter запускает UI audit |
| UI Audit manual full | Full phases + keyring + a11y запускаются по dispatch |
| Shell search без fixture | Тест честно ожидает пустой результат; не объявляет PASS |
| Shell search с fixture | API и UI находят созданную запись, затем disposable store удалён |

---

## 13. Последовательность W1–W5

### W1 — UI-002 scope and PR cleanup

**Цель:** сделать итоговый PR diff только UI-002 и сохранить доказанную историю.

- Файлы: `web/styles/globals.css`, новый `web/e2e/ui-002.check.mjs`, `web/e2e/shell.check.mjs` (только перенос/удаление UI-002 блока), `web/package.json`; восстановить workflow files к актуальному main.
- Зависимости: owner approval; точная сверка main/PR; conflict review.
- Риск: конфликт из-за двух новых main commits; ошибка при переносе теста; неосознанное изменение Shell test.
- Acceptance: workflow files не входят в PR diff; отдельный npm script запускает ровно UI-002; 48 assertions PASS; diff не содержит API/backend/DB/auth/font/navigation/search changes; App Shell сохранён.
- Нельзя: rebase/force-push, массовая замена файлов, изменения продукта вне UI CSS, merge PR.
- Approval: отдельное разрешение на обновление существующей task branch и PR #137; это задание само такого разрешения не выдаёт.

### W2 — CI security independence

**Цель:** отделить Security и UI Shell jobs, исключить ложный PASS и пропуск security suites из-за UI failure.

- Файлы: `.github/workflows/ci.yml`; возможно отдельный UI test script/package script из W1.
- Зависимости: W1 test command contract; подтверждённая необходимость TAC keyring; acceptance matrix.
- Риск: неправильные job conditions; секрет попадает в artifact; Security становится soft-fail; check context меняется.
- Acceptance: 4 независимых jobs; UI fail не пропускает Security; Security setup fail не запускает suites; R4 failure не пропускает R4b/R5 при успешном setup; job остаётся FAILURE при любом security failure; keyring isolated и cleaned.
- Нельзя: `continue-on-error`, aggregate success при missing Security, передача keyring, изменение security test assertions.
- Approval: отдельное разрешение на workflow implementation и CI runs.

### W3 — Shell test maintenance

**Цель:** закрыть три unrelated Shell failures без изменения продукта без доказательств.

- Файлы: `web/e2e/shell.check.mjs` и новые test fixture/helper files при необходимости; продуктовые файлы только после отдельного defect proof.
- Зависимости: изолированное browser environment; disposable data directory; явный search fixture.
- Риск: false positive font test; загрязнение data store; изменение продуктового registry ради теста.
- Acceptance: T1/T2/T3 criteria из раздела 8; negative checks; test artifacts/logs.
- Нельзя: reset/seed shared/staging/production DB; изменение WOFF2/CSS, nav mapping/Beta registry, search API без доказанного дефекта.
- Approval: отдельное разрешение на test changes и, если нужно, локальную disposable fixture implementation.

### W4 — Workflow triggers and cost

**Цель:** устранить duplicate feature push + PR runs, поправить UI Audit paths и unreachable step.

- Файлы: `.github/workflows/ci.yml`, `.github/workflows/ui-audit.yml`.
- Зависимости: W2 independent jobs; выбранная owner trigger policy.
- Риск: потеря pre-PR feedback на feature branch; пропуск UI Audit из-за paths filter; неожиданные required contexts.
- Acceptance: main push + PR main работают; feature push no-PR не запускает основной CI; PR checks все запускаются; CSS/E2E paths запускают UI Audit; unreachable push step отсутствует; cost измерен на нескольких runs.
- Нельзя: убирать security jobs, добавлять soft-fail, скрывать required jobs за path filters.
- Approval: отдельное разрешение на trigger/workflow changes.

### W5 — Merge readiness

**Цель:** подтвердить все обязательные checks и реальную защиту main до merge.

- Файлы: при необходимости только документация/handoff; branch protection/rulesets — GitHub settings, не продуктовый diff.
- Зависимости: W1–W4; точный live main; review; owner/admin access.
- Риск: missing required check, skipped job, устаревший base, недостаточная защита main.
- Acceptance: required checks на exact PR SHA PASS; Security R4/R4b/R5 реально выполнены; PG16/PG17 PASS; UI-002 PASS; PR description точен; negative merge-blocking test PASS; owner/admin подтверждает effective rules.
- Нельзя: merge/deploy без отдельного решения; считать skipped PASS.
- Approval: отдельное разрешение владельца на merge после review.

---

## 14. Owner decisions required

1. Подтвердить стратегию B: оставить PR #137 и очистить его diff, а не создавать новый PR.
2. Отдельно разрешить merge текущего main в существующую task branch для безопасной синхронизации (без rebase/force-push).
3. Отдельно разрешить additive cleanup commits в существующей ветке, чтобы убрать workflow changes и вынести UI-002 test.
4. Подтвердить точный список допустимых файлов UI-002 из раздела 5.2.
5. Разрешить отдельную реализацию CI architecture W2.
6. Выбрать trigger policy: main push + PR main, без full CI на feature push без PR, либо альтернативу.
7. Разрешить Shell test maintenance W3.
8. Разрешить UI Audit paths/unreachable-step changes W4.
9. Подтвердить, обязательны ли W-0.1 PG16/PG17 migrations checks для каждого PR или только для web/migration changes.
10. Владелец/admin подтверждает effective branch protection, required contexts и negative merge-blocking test.
11. Отдельно разрешить запуск новых CI runs после implementation.
12. Merge/deployment остаются отдельным будущим разрешением.

---

## 15. Непроверенные вопросы и ограничения

- Ручная keyboard review на реальном браузере/устройстве и screen-reader smoke test не выполнены/не представлены.
- Dedicated isolated UI-002 CI job ещё не существует; 48/48 выполнены внутри общего Shell script.
- Нельзя переносить 48/48 PASS на будущий очищенный HEAD без повторного запуска.
- Точные billed runner minutes недоступны через полученные job summaries; приведены только wall-clock run durations.
- Organization/enterprise branch rules не исключены из-за 403 на protection detail endpoint.
- Нельзя подтвердить, какие exact contexts уже настроены как required; branch API сообщает protected=false, rulesets list пуст.
- Не проверялась эффективность branch-protection negative test — он требует owner/admin setup.
- UI Audit p1 workflow success не равен UI-002 acceptance.
- UI Audit full mode не запускался в latest run; a11y steps были skipped по ожидаемому условию p1 mode.
- Текущий PR mergeable=true — это GitHub mergeability metadata, а не разрешение на merge и не доказательство тестовой готовности.
- Branch inventory Coordination содержит устаревшие SHA; live API refs имеют приоритет для данного отчёта.

---

## 16. Live evidence

### Pull request / refs
- [PR #137](https://github.com/avsuglobov/Var3-Qwen/pull/137)
- [PR diff](https://github.com/avsuglobov/Var3-Qwen/pull/137/files)
- [PR commits](https://github.com/avsuglobov/Var3-Qwen/pull/137/commits)
- [Live main commit](https://github.com/avsuglobov/Var3-Qwen/commit/bf9391cc7f2c772fd0f2587098a0793fb3f18394)
- [Live PR HEAD commit](https://github.com/avsuglobov/Var3-Qwen/commit/400b05fc196badbc473d77c95d5341b6069433db)

### Exact HEAD workflows
- [CI push 52108234358](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108234358)
- [CI pull_request 52108240422](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422)
- [UI Audit 52108240437](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240437)
- [W-0.1 migrations PG16/PG17 52108240403](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240403)

### Source files reviewed
- `.github/workflows/ci.yml`
- `.github/workflows/ui-audit.yml`
- `.github/workflows/w01-migrations.yml`
- `web/e2e/shell.check.mjs`
- `web/e2e/lib/harness.mjs`
- `web/e2e/clean-start.check.mjs`
- `web/styles/globals.css`
- `web/lib/nav-redirects.ts`
- `web/lib/wip.ts`
- `web/tests/wip.test.ts`
- `web/app/api/search/route.ts`
- `web/lib/server/store.ts`
- `web/package.json`

---

## 17. Final conclusion

**PR #137 в текущем виде не готов к принятию. Рекомендуется стратегия B: сохранить существующий PR и все 12 commits, но после отдельного разрешения владельца очистить его итоговый diff до UI-002.**

Подтверждённые 48/48 UI-002 assertions сохраняют ценность как evidence исходного HEAD. Для очищенного PR нужен отдельный изолированный browser test/job и повторная проверка на новом exact SHA.

**Security CI необходимо разделить на независимые jobs.** Security suites должны быть gated явным успешным маркером подготовки Security окружения, а не общим success state предыдущего UI step. При этом R4/R4b/R5 должны продолжать выполняться после failure одной из security suites, если подготовка успешна; job всё равно завершается FAILURE.

Три legacy Shell проблемы закрывать отдельными test-maintenance задачами, не меняя продукт без доказательств. Triggers привести к main push + PR main после owner decision; UI Audit paths расширить отдельно. Required checks и защита main требуют owner/admin подтверждения.

**В рамках этого поручения не менялись code/tests/package scripts/workflows/branches/PR/protection; CI не запускался, не перезапускался и не отменялся; merge/deployment не выполнялись.**
