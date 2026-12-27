# DESIGN-PR137-FINAL-OWNER-DECISION-PACKAGE-20261227

**Статус:** FINAL TECHNICAL RECOMMENDATION / OWNER APPROVAL REQUIRED / NO IMPLEMENTATION AUTHORIZED  
**Дата live-сверки:** 2026-12-27  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**PR:** [#137](https://github.com/avsuglobov/Var3-Qwen/pull/137)  
**Live PR HEAD:** `400b05fc196badbc473d77c95d5341b6069433db`  
**Live main HEAD:** `bf9391cc7f2c772fd0f2587098a0793fb3f18394`  
**PR merge base:** `a31262264c97db5b0fa04ea3b80563a5a239b660`  
**Coordination HEAD перед публикацией:** `e97be29a8708bbe1222c7480e31315d51c7ec653`  
**Предыдущий диагностический handoff:** [DESIGN-PR137-COMPREHENSIVE-REMEDIATION-20261227.md](DESIGN-PR137-COMPREHENSIVE-REMEDIATION-20261227.md)

---

## 1. Однозначное решение владельцу

### Рекомендация

**Не принимать и не сливать PR #137 в текущем виде. Сохранить UI-002 результат, отделить от него CI orchestration и общий Shell test debt.**

Это не означает отклонить сам UI-002. На текущем HEAD автоматические UI-002 проверки дали **48/48 PASS** в двух CI runs. Но полный CI job завершился FAILURE: общий Shell E2E step завершился ошибкой, а R4/R4b/R5 после него были пропущены.

PR содержит четыре файла, из которых только CSS и часть E2E-кода относятся к UI-002. Два workflow-файла — самостоятельное изменение инфраструктуры. Текущий PR description уже не соответствует фактическому diff и истории.

### Решение по каждому слою

| Слой | Решение | Обоснование |
|---|---|---|
| Skip-link CSS | Сохранить в UI-002 | Прямое изменение UI-002; 48/48 browser assertions PASS |
| UI-002 keyboard acceptance | Сохранить, но изолировать в отдельную команду/скрипт | Сейчас тест встроен в общий Shell regression script |
| Font regression check | Не включать в UI-002; отдельный test-maintenance defect | Тест не инициирует загрузку кириллического AppMono subset |
| /team navigation | Не включать в UI-002; отдельный test-maintenance defect | Проверка требует Beta badge вопреки актуальному registry |
| Search fixture | Не включать в UI-002; отдельный test-fixture defect | Тест не создаёт индексируемые данные на чистом store |
| CI workflow changes | Вынести из PR #137 в отдельную инфраструктурную задачу | Изменяют triggers и последовательность security checks |
| R4/R4b/R5 | Не считать прошедшими | В обоих latest CI runs все три шага SKIPPED |

**Запрещённый shortcut:** не менять CSS, шрифты, маршрутизацию, WIP/Beta registry или поиск ради прохождения старых тестов без нового воспроизводимого доказательства дефекта продукта.

---

## 2. Live состояние и фактический diff

### 2.1 PR и refs

Повторная GitHub live-проверка подтвердила:

- PR #137: OPEN, NOT MERGED.
- Source: `design/UI-002-skip-link-focus`.
- Source HEAD: `400b05fc196badbc473d77c95d5341b6069433db`.
- Target: `main`.
- Live `main` HEAD: `bf9391cc7f2c772fd0f2587098a0793fb3f18394`.
- Compare: `diverged`, PR ahead by 12 commits / behind by 2.
- Merge base: `a31262264c97db5b0fa04ea3b80563a5a239b660`.
- PR: 12 commits, 4 changed files, +188 / -10.
- PR metadata сообщала mergeable=true, mergeable_state=unstable на момент чтения.

Сравнение выполнено именно от live main SHA к live PR HEAD, а не от старого baseline из PR description.

### 2.2 Четыре изменённых файла

| Файл | Изменения | Классификация |
|---|---:|---|
| `.github/workflows/ci.yml` | +7 / -1 | CI infrastructure |
| `.github/workflows/ui-audit.yml` | +5 / 0 | CI infrastructure |
| `web/e2e/shell.check.mjs` | +174 / -7 | Смешанный файл: UI-002 assertions + общий Shell regression suite |
| `web/styles/globals.css` | +2 / -2 | Непосредственная реализация UI-002 |

Полный diff: https://github.com/avsuglobov/Var3-Qwen/pull/137/files

### 2.3 История

Все 12 commits live PR:

1. `17149ad3` — fix(ui-002): reveal skip link for keyboard-visible focus
2. `d412c88b` — test(ui-002): assert visible skip link and main focus navigation
3. `0e71e004` — test(ui-002): cover forward and reverse visible keyboard focus
4. `71d79d21` — test(design): run UI-002 browser acceptance on work branch
5. `11d889e3` — ci(design): keep UI audit workflow PR and manual triggers
6. `19f5bf05` — test(design): run UI-002 browser acceptance in CI
7. `84173fc8` — fix(ci): provision TAC keyring before UI shell E2E
8. `49a0ebff` — fix(ui-002): keep skip link outside clipped shell
9. `7350a85c` — fix(ui-002): keep skip link focusable in viewport
10. `9555b9fa` — fix(ui-002): hide skip link without clipping focus target
11. `03e84556` — test(ui-002): capture first-tab focus diagnostics
12. `400b05fc` — test(ui-002): isolate skip-link check from onboarding modal

История уже содержит отдельные UI-002 и CI-коммиты. Это позволяет сохранить происхождение проверенной работы: не удалять PR и не переписывать историю до решения владельца. Технически чистое разделение следует делать только после разрешения владельца и на основе актуального main; точный способ переноса коммитов/изменений должен быть подтверждён перед операцией, поскольку PR отстал от main на два коммита.

### 2.4 PR description устарел

Описание PR всё ещё указывает:

- старый HEAD `0e71e004...`;
- 3 commits ahead / 0 behind;
- 2 изменённых файла;
- отсутствие workflow changes;
- прежнее состояние browser acceptance.

Live состояние: HEAD `400b05fc...`, 12 ahead / 2 behind, 4 файла; workflow changes присутствуют. Описание нужно обновить только после отдельного owner approval и после выбора судьбы PR.

---

## 3. UI-002: точный минимальный состав и критерии

### 3.1 Что является UI-002

UI-002 — доступная клавиатурная навигация через skip-link:

1. При первой клавише Tab skip-link получает фокус.
2. Когда фокус на ссылке, она действительно видима: ненулевая геометрия, находится внутри viewport, opacity/visibility не скрывают её.
3. Ссылка имеет ожидаемый target `#main`.
4. Enter активирует ссылку и переводит фокус к существующему `main#main`.
5. Следующие Tab и Shift+Tab продолжают нормальную последовательность фокуса.
6. Видимый focus indicator различим и использует существующие focus tokens.
7. Поведение проверяется в light и dark theme.
8. Viewports: 375×800, 768×900, 1440×900.
9. Reduced motion: `no-preference` и `reduce`.
10. App Shell и landmark `main#main` сохраняются; backend/API/DB не меняются.

### 3.2 Текущий автоматический результат

На exact HEAD `400b05fc...`:

- 2 темы × 3 viewport × 2 reduced-motion настройки = 12 контекстов.
- 4 keyboard assertions на контекст.
- Итого 48 assertions.
- **48/48 PASS** в push CI run и PR CI run.

Runs:
- [CI push 52108234358](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108234358)
- [CI pull_request 52108240422](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422)

Важно: это PASS только для UI-002 assertions. Это не PASS всего `e2e:shell` и не PASS всего CI job.

### 3.3 Рекомендуемый минимальный состав

Сохранить:

- точную CSS-реализацию skip-link в `web/styles/globals.css`;
- UI-002 assertions, извлечённые в отдельный тестовый файл, например `web/e2e/ui-002.check.mjs`;
- отдельную npm-команду, например `e2e:ui-002`, которая запускает только этот тест.

Почему нужна изоляция: текущий UI-002 код находится внутри `web/e2e/shell.check.mjs`. Запуск `npm run e2e:shell` продолжает выполнять широкий набор старых Shell assertions, которые не относятся к UI-002 и сейчас падают. Новый UI CI job не должен зависеть от прохождения общего Shell regression suite.

Никаких изменений App Shell markup, API, backend, DB, auth, шрифтов, маршрутов, поиска или onboarding product behavior для UI-002 не требуется по имеющимся доказательствам.

### 3.4 UI-002 acceptance criteria

| Проверка | PASS означает |
|---|---|
| First Tab | Первый Tab фокусирует skip-link |
| Visible state | Ссылка видна, не прозрачна, имеет реальные bounds и находится в viewport |
| Focus indicator | Видимый focus indicator присутствует; не ломает существующие theme tokens |
| Target | href указывает на `#main`; landmark `main#main` существует |
| Enter | Enter переводит навигацию/фокус на main landmark |
| Forward Tab | Следующий Tab переводит фокус на следующий доступный элемент |
| Reverse Tab | Shift+Tab возвращает фокус согласно DOM/focus order |
| Light/dark | Все проверки проходят в обеих темах |
| Responsive | Все проверки проходят на 375, 768 и 1440 px |
| Reduced motion | Все проверки проходят при обоих режимах |
| Regression | App Shell и main landmark не изменены/не сломаны |
| Evidence | Playwright report/log; screenshots или trace для failure; manual keyboard review |

Ручная проверка Tab / Shift+Tab / Enter, скриншоты/trace и screen-reader smoke test в доступном evidence не подтверждены. Их нельзя помечать как выполненные.

---

## 4. Общие Shell failures: подтверждённые причины

### 4.1 Кириллические шрифты

**Установлено:** CSS и все три Cyrillic WOFF2 assets существуют. Проверка AppMono использует латинский sample `cv-1`, поэтому не заставляет браузер загрузить кириллический subset AppMono. Проверка фильтрует уже загруженные FontFace после `document.fonts.ready`, а не инициирует загрузку всех нужных glyph ranges.

**Вывод:** текущий failure доказывает некорректность метода тестирования, но не доказывает дефект font asset или fallback в продукте.

**Отдельная работа:** тест должен вызвать `document.fonts.load` для каждого семейства с кириллическим sample, проверить status/check, HTTP responses, computed font-family и реальные glyphs. CSS/assets менять только при воспроизводимом визуальном дефекте или ошибке загрузки.

### 4.2 /team navigation

**Установлено:** `/team` направляется на `/agents?tab=team`; Agents page поддерживает tab team. При этом `BETA_SECTION_IDS=[]`, `isBetaSection("team") === false`, и существующий unit test подтверждает false. Shell test требует `data-testid=page-beta`, который не должен присутствовать при таком registry.

**Вывод:** устаревшее ожидание теста, а не доказанная ошибка маршрута.

**Отдельная работа:** проверить URL, заголовок и активную вкладку team. Не возвращать Beta badge ради E2E.

### 4.3 Search fixture

**Установлено:** search UI запрашивает реальный индекс. Чистый Shell start не загружает demo seed автоматически и тест не создаёт fixture с текстом «тариф». Пустой индекс закономерно не возвращает результат.

**Вывод:** отсутствует детерминированная тестовая фикстура; это не доказывает дефект search backend.

**Отдельная работа:** использовать только отдельное disposable test data directory/store, создать synthetic record или явно загрузить demo fixture, дождаться индексации, проверить API и UI, затем очистить disposable store. Не запускать reset/seed на shared, remote, staging или production DB.

Эти три исправления — самостоятельная test-maintenance задача. Не блокировать ими узкий UI-002 результат, но и не объявлять общий Shell suite зелёным.

---

## 5. Полный CI orchestration review

### 5.1 Текущая структура jobs

Текущий workflow `.github/workflows/ci.yml` содержит независимые верхнеуровневые jobs:

1. `quality-and-tests`;
2. `w4-entitlement-projection` (PostgreSQL 16/17 matrix);
3. `security-e2e`.

У этих jobs нет `needs` друг на друга. Поэтому на уровне jobs quality/projection не зависят от security job.

Проблема находится внутри `security-e2e`: после build и подготовки TAC keyring стоит UI Shell E2E step, а затем R4, R4b, R5.

### 5.2 Подтверждённая причина пропуска security suites

Обычные GitHub Actions steps по умолчанию используют success-зависимость (implicit `success()`). Если UI Shell step завершается FAILURE, следующие R4/R4b/R5 не запускаются и получают SKIPPED.

Именно это произошло на live run 52108240422:

| Step | Результат |
|---|---|
| Production build | PASS |
| Fail-closed missing-keyring guard | PASS |
| Provision ephemeral TAC keyring | PASS |
| UI Shell E2E | FAILURE |
| Security R4 | SKIPPED |
| Security R4b | SKIPPED |
| Security R5 | SKIPPED |
| TAC keyring cleanup (`if: always()`) | PASS |

**Это подтверждённый orchestration defect.** UI Shell failure напрямую блокирует запуск security suites. Не исправлять это добавлением `always()` к R4/R4b/R5: security suites должны оставаться fail-closed и зависеть от успешной подготовки собственного окружения. Правильное решение — независимые jobs.

### 5.3 TAC keyring lifecycle

Текущий security job:

- сначала проверяет fail-closed поведение при отсутствующем keyring;
- создаёт эфемерный каталог в `RUNNER_TEMP` с mode 0700;
- создаёт случайный тестовый secret, файл с mode 0600;
- передаёт путь и `AIWS_TAC_ENV=test` через `GITHUB_ENV` только внутри этого job;
- удаляет keyring в cleanup step с `if: always()`.

Cleanup прошёл в обоих latest CI runs. При hard termination или потере runner выполнение cleanup не гарантируется; это остаточный риск платформы, а не причина ослаблять security checks.

### 5.4 UI audit workflow

В `.github/workflows/ui-audit.yml`:

- triggers: `pull_request` с paths filter и `workflow_dispatch`;
- push trigger не объявлен;
- UI-002 step имеет условие `github.event_name == 'push'`, следовательно, в этом workflow он недостижим при текущих triggers;
- в paths filter отсутствуют `web/styles/**` и `web/e2e/**`; CSS-only или E2E-only изменение может не запустить audit workflow;
- latest PR run 52108240437 успешен, но UI-002 step в нём SKIPPED; это не UI-002 acceptance PASS.

Нужно удалить unreachable step и отдельно решить, какие UI paths должны запускать аудит. Эти изменения не относятся к UI-002 product diff.

### 5.5 Build, Playwright, artifacts

Текущий security job устанавливает Node dependencies, Playwright Chromium, выполняет production build и затем запускает тесты на собранном приложении. Этот порядок необходим, так как E2E поднимает `next start`.

UI audit job также ставит Playwright и выполняет production build для p1/full режимов; его собственные findings/checkpoint artifacts загружаются в GitHub Actions artifacts.

В security CI artifacts с browser traces/screenshots для текущего Shell failure не опубликованы как отдельный диагностический пакет. Keyring и секреты не должны попадать в artifacts или передаваться между jobs.

### 5.6 Timeout и cancellation

Текущие job timeouts: quality 30 минут, projection 20 минут, security 40 минут, UI audit 90 минут. Для независимого UI job установить отдельный разумный timeout после измерения его собственного runtime. Не использовать timeout как способ скрыть медленные/падающие проверки. Cleanup должен выполняться через `if: always()`, насколько runner остаётся доступен; cancellation/hard termination остаётся отдельным негативным acceptance case.

---

## 6. Целевая минимальная CI architecture

**Обязательное свойство:** никакой UI Shell failure не может пропустить R4/R4b/R5; никакой security setup failure не должен скрывать результат независимого UI job.

| Job | Ответственность | Зависимости |
|---|---|---|
| `quality-and-tests` | typecheck, lint, Vitest, color checks, AI dry-run, production build | Независим |
| `w4-entitlement-projection` | disposable PostgreSQL 16 и 17 matrix | Независим |
| `security-e2e` | checkout/setup, npm ci, Playwright, production build, fail-closed TAC guard, собственный ephemeral keyring, R4/R4b/R5, cleanup | Независим от UI |
| `ui-shell-e2e` | checkout/setup, npm ci, Playwright, production build, отдельный UI-002 acceptance, cleanup своего окружения | Независим от security |

### 6.1 Security job

- Удалить из него запуск Shell/UI-002.
- Оставить fail-closed guard.
- Оставить собственный ephemeral TAC keyring.
- Запускать R4 → R4b → R5 обычными fail-fast steps.
- Cleanup keyring — `if: always()`.
- Не превращать security suite в soft-fail и не допускать успех job при пропуске security suite.

### 6.2 UI Shell job

- Отдельный checkout и установка зависимостей.
- Отдельная установка Playwright Chromium.
- Отдельный production build.
- Запуск только изолированной UI-002 команды, а не всего `e2e:shell`.
- Если Next.js runtime требует TAC keyring для старта, UI job создаёт свой отдельный эфемерный тестовый keyring с собственным cleanup.
- Не использовать секрет/файл keyring из security job. Jobs не разделяют файловую систему и `GITHUB_ENV`; artifacts для передачи ключей запрещены.
- Если изолированный UI test докажет, что keyring не нужен, не создавать его без необходимости. Это проверяется в будущей реализации на disposable CI runner.

### 6.3 Triggers — варианты и последствия

| Trigger | Что запускает | Последствие |
|---|---|---|
| `push: branches: [main]` | CI после обновления main | Проверяет интегрированное состояние; не запускает полный CI на каждом feature push |
| `pull_request: branches: [main]` | CI для PR в main | Основной pre-merge gate; PR run проверяет proposed merge с актуальным base |
| Feature branch push без PR | Ничего при схеме выше | Экономит runner minutes, но до открытия PR нет автоматического CI |
| Feature branch push при `branches: ['**']` | Полный push CI | Даёт раннюю обратную связь, но дублирует PR run после открытия PR |
| `workflow_dispatch` | Ручной запуск выбранного workflow | Полезен для диагностики; не должен подменять обязательный PR check или позволять обходить required gate |

**Рекомендация:** для основного CI — push только в main + pull_request в main. Feature push без PR не запускает полный CI. Если нужен pre-PR контроль, рассмотреть отдельный ручной запуск или узкий workflow после отдельного решения владельца.

В текущем PR на одном и том же HEAD запущены оба CI: push 52108234358 и pull_request 52108240422. Это дублирующая пара запусков. Переключение trigger изменит привычное поведение feature branches; это должно быть явным owner decision.

### 6.4 UI audit triggers

Оставить PR path filter и ручной dispatch. После owner approval добавить необходимые UI paths (как минимум CSS/styles и E2E paths, если эти изменения должны запускать audit). Удалить недостижимый push-only step. Не смешивать UI audit phases с обязательным UI-002 acceptance gate.

---

## 7. Последние CI runs и checks

### 7.1 Latest exact HEAD runs

| Workflow run | Event | Итог | Ссылка |
|---|---|---|---|
| CI | push | FAILURE | [52108234358](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108234358) |
| CI | pull_request | FAILURE | [52108240422](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422) |
| UI audit | pull_request | SUCCESS; UI-002 step SKIPPED | [52108240437](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240437) |
| W-0.1 migrations PG16/PG17 | pull_request | SUCCESS, both jobs | [52108240403](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240403) |

### 7.2 CI jobs

В обоих CI runs:

- quality-and-tests — SUCCESS;
- W-4 projection PostgreSQL 16 — SUCCESS;
- W-4 projection PostgreSQL 17 — SUCCESS;
- security-e2e — FAILURE;
- внутри security-e2e UI Shell — FAILURE;
- R4, R4b, R5 — SKIPPED;
- TAC cleanup — SUCCESS.

### 7.3 Required checks / branch protection

Live branch metadata сообщает `main.protected=false`. Repository rulesets endpoint вернул пустой список. Прямой endpoint branch protection вернул HTTP 403 (Resource not accessible by integration).

Поэтому подтверждено только следующее: доступная интеграции GitHub metadata не показывает включённую classic branch protection и repository rulesets. Нельзя исключить organization/enterprise rules или policy, недоступную текущей интеграции. Нельзя заявлять, что R4/R4b/R5 сейчас являются required checks.

**До принятия PR владелец/admin должен подтвердить эффективную защиту main и фактические required check contexts.**

---

## 8. Таблица условий принятия PR

| Проверка | Текущее состояние | Требуемый результат |
|---|---|---|
| UI-002 browser acceptance | 48/48 PASS в двух runs exact HEAD | PASS на итоговом PR HEAD, отдельный изолированный job |
| Shell regression | FAILURE из-за трёх unrelated test issues | PASS после отдельных корректировок тестов/fixtures либо отдельный явно принятый test-debt status; не маскировать |
| Security R4 | SKIPPED в двух CI runs | Реально выполнен и PASS |
| Security R4b | SKIPPED в двух CI runs | Реально выполнен и PASS |
| Security R5 | SKIPPED в двух CI runs | Реально выполнен и PASS |
| PG16/PG17 W-4 projection | Оба PASS | Оба PASS на итоговом PR HEAD |
| W-0.1 migrations PG16/PG17 | Оба PASS | Оба PASS на итоговом PR HEAD |
| Quality/typecheck/lint/Vitest/build | PASS | PASS на итоговом PR HEAD |
| Branch protection | branch metadata protected=false; rulesets []; full protection endpoint 403 | Подтверждённая владельцем/admin политика |
| PR description | Устарело | Совпадает с итоговым diff, SHA, runs и scope |
| Scope | UI + broad E2E + CI changes | UI-002 отделён от CI infra и test maintenance |
| Manual keyboard review | Не подтверждён | Выполнен и записан |
| Screenshots/trace | Нет подтверждённого UI-002 evidence bundle | Artifact для acceptance/failure |
| Coordinator review | Не подтверждён | Записан |

**PR нельзя считать готовым к merge, пока R4/R4b/R5 не будут действительно выполнены и PASS на итоговом commit.** Нельзя засчитывать SKIPPED как PASS или компенсировать их успешным quality job.

---

## 9. Branch protection: требуемая политика

До merge владелец/admin должен настроить и проверить:

1. Require pull request before merging.
2. Require status checks to pass before merging.
3. Required checks должны включать quality-and-tests, PG16 и PG17 projection checks, security-e2e и UI-002 acceptance check (после определения стабильных check contexts).
4. Required checks должны приходить от ожидаемого GitHub Actions workflow/source, без неоднозначных одинаковых имён.
5. Require branches to be up to date — решение владельца; при включении PR должен быть повторно проверен против актуального main.
6. Block force pushes и branch deletion для main.
7. Require conversation resolution / review approvals — установить по owner policy.
8. Проверить negative case: намеренно failed required check блокирует merge; missing/skipped required check не считается успешным.
9. Подтвердить organization/enterprise rules, если они действуют поверх repository settings.

Не создавать aggregate gate, который может выдать success, если security job отсутствует или skipped.

---

## 10. CI acceptance matrix для будущей реализации

| Сценарий | Ожидаемое поведение |
|---|---|
| Push в main | Стартуют quality, PG16/17 и security; UI acceptance запускается по утверждённой политике |
| PR в main | Все обязательные jobs стартуют независимо |
| Push в feature без PR | Не стартует основной CI при рекомендованном trigger policy |
| PR feature branch | PR CI стартует и проверяет proposed merge |
| UI-002 acceptance FAIL | UI job FAILURE; security job всё равно выполняет R4/R4b/R5 |
| Security setup/build/keyring FAIL | Security job FAILURE; UI job всё равно выполняет UI-002 |
| Security R4 FAIL | R4b/R5 могут быть skipped в рамках fail-fast security sequence; job FAILURE; required check блокирует merge |
| Security R4 PASS, R4b FAIL | R5 может быть skipped; job FAILURE; required check блокирует merge |
| Все R4/R4b/R5 PASS | Security job SUCCESS |
| Keyring отсутствует | Fail-closed guard должен завершить security job FAILURE до security tests |
| Keyring создан | Только внутри своего job; корректные права каталога/файла |
| Keyring cleanup | Удаляется через always cleanup при доступном runner |
| UI job требует keyring | Создаёт собственный ephemeral keyring; не получает ключ из security job |
| UI job не требует keyring | Не создавать его без необходимости |
| Artifact upload | Только отчёты/trace/screenshots; никаких keyring/secret values |
| Cancellation | Проверить cleanup при cancel; не обещать cleanup при hard runner loss |
| UI audit PR paths | Изменение CSS/styles и E2E path запускает audit, если это утверждено |
| UI audit workflow_dispatch | Ручной p1/full режим работает отдельно от required PR gate |
| Required check missing/skipped | Merge запрещён |
| Required check failure | Merge запрещён |
| Negative merge-blocking test | Подтвердить фактическую блокировку merge |
| PR обновлён относительно main | Повторить все required checks на новом exact HEAD |

---

## 11. Минимальный diff-план и сохранение истории

### Вариант A — рекомендуемый

Сохранить текущую ветку/PR как источник истории и проверенного результата до решения владельца. После отдельного approval:

1. Выделить CSS change UI-002.
2. Извлечь уже проверенные 48 UI-002 assertions в самостоятельный test file/command.
3. Сохранить исходные UI-002 commits и ссылки на run IDs в PR description/handoff.
4. Убрать из UI-002 PR изменения `.github/workflows/ci.yml` и `.github/workflows/ui-audit.yml`.
5. Обновить PR description: точный diff, HEAD, base, test scope и реальные результаты.
6. Проверить итоговый UI-only PR против актуального main.
7. Прогнать UI-002 acceptance отдельно и полный required CI, включая R4/R4b/R5.

Историю сохранять через ссылку на исходный PR и commit SHAs; не удалять ветку и не переписывать исходные commits до того, как новый проверенный результат будет зафиксирован. Не создавать дополнительные PR/ветки без отдельного согласования.

### Вариант B — оставить PR #137 как есть, но исправить в нём всё

Не рекомендую. Это сохранит смешанный scope, вынудит исправлять общие Shell tests и CI infra в одном PR и затруднит установление причины каждого изменения. Кроме того, UI Shell failure продолжит блокировать security, пока orchestration не будет перестроен.

### Вариант C — закрыть PR и начать заново

Не рекомендую как первый шаг. Это создаёт лишний PR и риск потерять удобную связь с проверенными commits. Рассматривать только если владелец решит отказаться от текущей истории или технически чистое выделение из неё окажется небезопасным.

---

## 12. Отдельный перечень инфраструктурных изменений

Требуют отдельной задачи и отдельного owner approval:

1. Независимый job `ui-shell-e2e`.
2. Удаление UI Shell step из `security-e2e`.
3. Сохранение R4/R4b/R5 как security-only последовательности с fail-closed behavior.
4. Собственный ephemeral TAC keyring в каждом job, где он реально нужен; никакой передачи ключей/artifacts между jobs.
5. Trigger policy: main push + PR main; решение о feature push/manual dispatch.
6. Удаление недостижимого push-only UI step из `ui-audit.yml`.
7. Уточнение UI audit paths, включая styles и E2E.
8. Artifact policy для UI browser reports/traces/screenshots без секретов.
9. Required check contexts и branch protection.
10. Timeout/cancellation acceptance.

Общие Shell test-maintenance изменения (fonts, /team, search fixture) — отдельная задача, не часть UI-002 и не обязательно часть CI orchestration PR.

---

## 13. Порядок работ после разрешения владельца

1. Владелец принимает решения из раздела 14.
2. Повторно проверить live main, Coordination, PR и точные refs непосредственно перед началом.
3. Утвердить точный scope и способ сохранить историю UI-002.
4. Выполнить только согласованное выделение UI-002; не менять main и не merge.
5. Отдельно реализовать CI architecture на короткоживущей ветке от актуального main, если владелец разрешит branch creation.
6. Отдельно исправить три Shell test issues, если владелец разрешит эту работу.
7. Запустить CI только после явного разрешения на запуск; записать exact SHA каждого run.
8. Проверить независимость UI и Security jobs принудительными негативными сценариями.
9. Подтвердить required check policy и negative merge-blocking test с владельцем/admin.
10. Повторно проверить PR diff и описание, получить review/approval.
11. Merge/deployment — только отдельное разрешение владельца.

Никакие шаги из этого списка не выполнялись в рамках текущего read-only поручения, кроме чтения GitHub и публикации документации в Coordination.

---

## 14. Решения, которые должен принять владелец

Нужны следующие явные approvals:

1. **UI-002 scope:** одобрить узкий состав: CSS + отдельная keyboard acceptance, без workflow и общих Shell checks.
2. **PR disposition:** разрешить выделить UI-002 из PR #137 с сохранением ссылок на commits/runs; либо выбрать иной способ сохранить историю.
3. **CI infrastructure:** разрешить отдельную реализацию независимых `security-e2e` и `ui-shell-e2e` jobs.
4. **Trigger policy:** одобрить main push + PR main без полного CI на каждый feature push либо выбрать иной режим.
5. **Shell test debt:** отдельно разрешить корректировку font check, /team assertion и deterministic search fixture.
6. **UI audit:** разрешить удаление unreachable step и изменение paths filter.
7. **Branch protection:** поручить владельцу/admin подтвердить и настроить required checks, reviews и merge blocking.
8. **Execution:** отдельно разрешить создание task branch, запуск новых CI runs и, позднее, merge. Ни одно из этих действий не подразумевается данным handoff.

---

## 15. Источники live evidence

- PR #137: https://github.com/avsuglobov/Var3-Qwen/pull/137
- PR files/diff: https://github.com/avsuglobov/Var3-Qwen/pull/137/files
- PR commits: https://github.com/avsuglobov/Var3-Qwen/pull/137/commits
- Latest push CI: https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108234358
- Latest PR CI: https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422
- Latest UI audit: https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240437
- Latest PG16/PG17 migrations: https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240403
- Previous comprehensive diagnostic: https://github.com/avsuglobov/Var3-Qwen/blob/Coordination/docs/coordination/handoffs/inbox/DESIGN-PR137-COMPREHENSIVE-REMEDIATION-20261227.md

**Итог:** UI-002 имеет положительное автоматическое подтверждение 48/48, но PR #137 в текущем составе не готов к принятию. Сохранить UI-002, изолировать его acceptance, отделить CI orchestration, отдельно исправить test debt и обеспечить реальное выполнение R4/R4b/R5. До owner approvals не менять код, тесты, workflow, PR, ветки или branch protection; не запускать CI, не выполнять merge/deploy.
