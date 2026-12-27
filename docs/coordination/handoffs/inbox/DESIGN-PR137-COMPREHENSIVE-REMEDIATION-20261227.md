# DESIGN-PR137-COMPREHENSIVE-REMEDIATION-20261227

**Статус:** COMPREHENSIVE DIAGNOSTIC COMPLETE / REMEDIATION PROPOSAL / IMPLEMENTATION NOT AUTHORIZED  
**Дата live-проверки:** 2026-12-27  
**PR:** [#137](https://github.com/avsuglobov/Var3-Qwen/pull/137)  
**Ветка:** design/UI-002-skip-link-focus  
**Точный PR HEAD:** 400b05fc196badbc473d77c95d5341b6069433db  
**Live main HEAD:** bf9391cc7f2c772fd0f2587098a0793fb3f18394  
**Merge base PR/main:** a31262264c97db5b0fa04ea3b80563a5a239b660  
**Coordination HEAD до публикации:** 542ac6c4d8a9ff7f67882fbdb071fb2773ae87fa

---

## 1. Решение для владельца

Диагностика завершена. Три Shell E2E failures не являются тремя доказанными дефектами продукта:

1. **Шрифты:** тест требует, чтобы браузер уже загрузил кириллические лица всех трёх семейств, но не заставляет браузер использовать кириллицу в AppMono. Проверка AppMono использует латинское cv-1. Все три кириллических WOFF2-файла и CSS-описания существуют. Это дефект метода проверки; реальную потерю glyphs не доказали.
2. **/team:** маршрут и tab mapping реализованы. Проверка дополнительно требует badge «Бета», хотя BETA_SECTION_IDS пуст, а unit test ожидает isBetaSection("team") === false. Это устаревшее ожидание теста.
3. **Поиск:** тест ожидает результат «тариф» из demo seed, но чистый старт не загружает demo data автоматически. Shell E2E не создаёт поисковую запись и не загружает fixture. Пустой индекс закономерно возвращает пустой список. Это отсутствующая тестовая фикстура.

**UI-002 browser assertions прошли: 48/48** в обоих доступных CI runs на анализируемом HEAD. Общий e2e:shell завершился FAILURE из-за трёх проверок, которые не относятся к UI-002.

**CI orchestration defect подтверждён:** Shell E2E расположен обычным step внутри security-e2e непосредственно перед R4/R4b/R5. Shell FAILURE делает неявное success() ложным; все три security steps становятся SKIPPED. Cleanup с if: always() выполняется.

**Рекомендация:** не расширять UI-002 и не чинить продуктовые компоненты без новых доказательств. Оставить в UI-002 только skip-link CSS и узкую keyboard acceptance. Тест UI-002 запускать отдельно от общего Shell regression suite. CI changes вынести в отдельную инфраструктурную задачу/PR после отдельного owner approval. Общие Shell test debts исправлять отдельно.

Этот документ не разрешает реализацию, изменение PR, workflow, тестов, branch protection, merge или deployment.

## 2. Live состояние PR, веток и истории

### 2.1 PR metadata

Повторно полученная GitHub PR metadata:
- PR #137: OPEN, NOT MERGED;
- title: fix(ui-002): make skip link keyboard-visible and verify focus;
- source: design/UI-002-skip-link-focus;
- head SHA: 400b05fc196badbc473d77c95d5341b6069433db;
- target branch: main;
- mergeable=true, mergeable_state=unstable на момент чтения;
- 12 commits, 4 changed files, +188 / -10.

Live branch main:
- HEAD: bf9391cc7f2c772fd0f2587098a0793fb3f18394;
- PR compare с live main: diverged, PR ahead 12 / behind 2;
- merge base: a31262264c97db5b0fa04ea3b80563a5a239b660.

PR CI run 52108240422 checkout-ил synthetic merge commit:
- merge commit: 6fa042ac0016344626f285757ccc897bbfe706fd;
- parents: live main bf9391cc7f2c772fd0f2587098a0793fb3f18394 и PR head 400b05fc196badbc473d77c95d5341b6069433db.

Следовательно, PR CI run проверял merge PR HEAD с live main на момент run. Push run 52108234358 относится к тому же exact source HEAD. Merge base a312... — общий предок, а не текущий live main.

### 2.2 Изменённые файлы

Live GitHub changed-files API вернул ровно четыре файла:

| Файл | Статус | Изменения | Классификация |
|---|---|---:|---|
| .github/workflows/ci.yml | modified | +7 / -1 | CI infrastructure, не UI-002 |
| .github/workflows/ui-audit.yml | modified | +5 / 0 | CI infrastructure, не UI-002 |
| web/e2e/shell.check.mjs | modified | +174 / -7 | UI-002 keyboard acceptance добавлена в общий Shell regression script |
| web/styles/globals.css | modified | +2 / -2 | непосредственная реализация UI-002 |

Ссылки на фактический PR patch:
- [Все изменения PR #137](https://github.com/avsuglobov/Var3-Qwen/pull/137/files)
- [ci.yml в PR](https://github.com/avsuglobov/Var3-Qwen/blob/400b05fc196badbc473d77c95d5341b6069433db/.github/workflows/ci.yml)
- [ui-audit.yml в PR](https://github.com/avsuglobov/Var3-Qwen/blob/400b05fc196badbc473d77c95d5341b6069433db/.github/workflows/ui-audit.yml)
- [Shell E2E](https://github.com/avsuglobov/Var3-Qwen/blob/400b05fc196badbc473d77c95d5341b6069433db/web/e2e/shell.check.mjs)
- [CSS](https://github.com/avsuglobov/Var3-Qwen/blob/400b05fc196badbc473d77c95d5341b6069433db/web/styles/globals.css)

### 2.3 История 12 commits

| Короткий SHA | Commit message | Направление |
|---|---|---|
| 17149ad3 | fix(ui-002): reveal skip link for keyboard-visible focus | UI-002 |
| d412c88b | test(ui-002): assert visible skip link and main focus navigation | UI-002 |
| 0e71e004 | test(ui-002): cover forward and reverse visible keyboard focus | UI-002 |
| 71d79d21 | test(design): run UI-002 browser acceptance on work branch | CI/test integration |
| 11d889e3 | ci(design): keep UI audit workflow PR and manual triggers | CI infrastructure |
| 19f5bf05 | test(design): run UI-002 browser acceptance in CI | CI/test integration |
| 84173fc8 | fix(ci): provision TAC keyring before UI shell E2E | CI infrastructure |
| 49a0ebff | fix(ui-002): keep skip link outside clipped shell | UI-002 |
| 7350a85c | fix(ui-002): keep skip link focusable in viewport | UI-002 |
| 9555b9fa | fix(ui-002): hide skip link without clipping focus target | UI-002 |
| 03e84556 | test(ui-002): capture first-tab focus diagnostics | UI-002 diagnostics |
| 400b05fc | test(ui-002): isolate skip-link check from onboarding modal | UI-002 test isolation |

### 2.4 Устаревшие сведения в PR description

Текущий PR body содержит старый baseline:
- HEAD указан как 0e71e004..., хотя live HEAD — 400b05fc...;
- написано «3 commits ahead / 0 behind», хотя сейчас 12 ahead / 2 behind;
- написано «2 files changed», хотя live API возвращает 4;
- написано «No ... workflow changes», хотя два workflow файла реально изменены.

PR description не соответствует фактическому diff и должен быть приведён в соответствие при отдельном разрешении владельца. В рамках текущей задачи PR не редактировался.

## 3. Три Shell E2E failures — подробная диагностика

Оба доступных CI runs на exact HEAD воспроизвели одни и те же три failure:
- push: [52108234358](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108234358);
- pull_request: [52108240422](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422).

Оба лога показывают 48 успешных UI-002 assertions и три последующие ошибки общего Shell suite.

### 3.1 Кириллические шрифты

**Точное условие.** В web/e2e/shell.check.mjs:
- ожидается document.fonts.ready;
- собирается список document.fonts, отфильтрованный по status === "loaded";
- проверяется наличие unicode-range U+400-45F для AppSerif, AppSans, AppMono;
- отдельно проверяются AppSerif с русским sample и AppSans с русским sample, но для AppMono используется латинское cv-1.

**Что установлено по реализации.**
- web/styles/globals.css объявляет отдельные Latin/Cyrillic faces с одной family и непересекающимися unicode ranges для AppSerif, AppSans и AppMono.
- В web/public/fonts/ присутствуют все три кириллических assets: source-serif-4-cyrillic.woff2, inter-cyrillic.woff2, geist-mono-cyrillic.woff2.
- web/app/layout.tsx объясняет, что blanket preload всех font files намеренно отсутствует: браузер загружает только используемые подмножества.
- Проверка AppMono использует латинское cv-1; она не требует загрузки кириллического подмножества AppMono.
- Лог ошибки выводит только первые 160 символов faces.join(...), поэтому полный список загруженных faces восстановить нельзя. В логах нет доказательства 404 или повреждения font asset.

**Первопричина:** тест трактует «face объявлен/доступен» как «face уже загружен браузером», не вызывая явную загрузку кириллического sample для каждого семейства. Как минимум AppMono Cyrillic не востребован тестом до проверки. Это объясняет ложный FAIL без необходимости предполагать поломку продукта.

**Минимальное исправление теста:**
1. Явно вызвать document.fonts.load для каждого семейства с русским sample, например «АБВГ абвг Ёё №» и соответствующим весом.
2. Дождаться результата каждого load и document.fonts.ready.
3. Проверить FontFace.status, document.fonts.check на том же кириллическом sample, computed family целевого элемента и успешный HTTP response соответствующего локального WOFF2.
4. Проверить реальные glyphs/скриншот для heading, body и monospaced sample.
5. Если явная загрузка или визуальная проверка выявит ошибку response/рендеринга — только тогда исследовать CSS или font asset.

**Независимый PASS:** три family загружают Cyrillic sample по своим локальным файлам; запросы успешны; Ёё, №, upper/lower Cyrillic визуально не падают в системный fallback; Latin faces продолжают работать. Текущий evidence не доказывает product font regression.

### 3.2 Переход /team

**Точное условие.** Shell test проверяет единым boolean:
- URL содержит /agents?tab=team;
- h1 равен «AI-сотрудники»;
- присутствует [data-testid=page-beta].

В лог выводится только название проверки, а не значения каждого подусловия.

**Что установлено по реализации.**
- web/lib/nav-redirects.ts: /team → /agents?tab=team.
- legacy route /team вызывает legacyRedirect и выполняет redirect.
- web/app/(app)/agents/page.tsx разрешает tab id team; при tab=team рендерит TeamView.
- web/lib/wip.ts: BETA_SECTION_IDS = []; isBetaSection("team") возвращает false.
- web/components/layout/page-header.tsx: data-testid=page-beta появляется только если prop beta=true.
- web/tests/wip.test.ts проверяет, что isBetaSection("team") false.
- Существующий web/e2e/ops.check.mjs также содержит устаревшее ожидание beta badge для Team/Supply; это отдельный test debt.

**Первопричина:** Shell test требует badge, который актуальный WIP/Beta registry намеренно не выдаёт. Проверка смешивает три независимых утверждения в один boolean. По исходникам redirect mapping и tab selection согласованы; CI лог сам по себе не даёт независимых значений URL/h1/badge.

**Минимальное исправление теста:**
- Проверять URL /agents?tab=team;
- проверять заголовок «AI-сотрудники»;
- проверять активную вкладку [data-testid=section-tab][data-tab-id=team][aria-current=page];
- удалить ожидание page-beta из этой проверки;
- не менять BETA_SECTION_IDS и не возвращать badge только ради прохождения E2E.

**Независимый PASS:** переход со старого URL открывает вкладку «Цепочки» в разделе AI-сотрудников; активная вкладка соответствует team; badge не требуется, пока registry не утверждает обратное.

### 3.3 Поиск [data-testid^=search-result]

**Точное условие.** После ввода «тариф» Shell test ждёт до 8 секунд видимый [data-testid^=search-result]. Таймаут зафиксирован на строке 309 web/e2e/shell.check.mjs.

**Что установлено по реализации.**
- web/components/layout/command-palette.tsx после debounce 250 ms вызывает GET /api/search?q=...; результаты показываются только при hits.length > 0.
- web/app/api/search/route.ts возвращает результат search backend; пустой индекс даёт пустой массив.
- web/lib/server/search/index.ts индексирует фактические данные снимка (leads, dialogs, tasks, mails, documents, attachments), а не исходный seed-файл как таковой.
- web/lib/mock-data/seed.ts содержит записи с текстом о тарифах, но это данные demo mode.
- После этапа 31 «Чистый старт» demo seed не загружается автоматически; его включают явно через POST /api/data/demo или кнопку в настройках.
- web/e2e/shell.check.mjs запускает next start без изолированного test fixture setup, не вызывает POST /api/data/demo и не создаёт synthetic record перед поиском.
- В CI runner нет пользовательской локальной базы, поэтому новый SQLite store пустой. В таком окружении отсутствие результата — ожидаемое поведение.

**Первопричина:** проверка ожидает содержимое demo seed, но не создаёт тестовые данные. Это отсутствующая fixture/setup, а не доказанный дефект FTS или command palette.

**Минимальное исправление теста:**
1. Запускать Shell suite на отдельном disposable data directory/driver, а не на произвольной локальной базе.
2. Перед поисковой проверкой загрузить demo fixture через штатный test helper apiReset / POST /api/data/demo либо создать минимальную synthetic lead/document запись с «тариф».
3. Дождаться завершения записи и индексации; затем проверить API search result отдельно от UI selector.
4. Выполнить поиск в палитре и проверить тип/идентификатор ожидаемой synthetic записи.
5. В finally удалить/уничтожить disposable data directory; не сбрасывать shared/remote/staging/production DB.

**Независимый PASS:** fixture создана в disposable storage; GET /api/search?q=тариф возвращает ожидаемую запись; UI отображает её с data-testid; после очистки повторный запуск не зависит от предыдущего состояния.

### 3.4 Итог по трём ошибкам

| Ошибка | Первопричина | Минимальное решение | Что не делать |
|---|---|---|---|
| Кириллица | Browser lazy-load; AppMono проверяется латинским sample, Cyrillic face не запрашивается явно | Explicit font load для каждого Cyrillic sample, проверить response и glyphs | Не менять шрифтовые файлы/CSS без доказательства реального fallback |
| /team | Test требует снятый Beta badge | Проверять URL, heading, active tab отдельно; убрать badge expectation | Не возвращать Beta badge в продукт |
| Search | Нет fixture; demo seed не загружается автоматически | Disposable DB + synthetic/demo fixture + cleanup | Не автозаполнять product database demo data |

## 4. UI-002 scope и фактическая browser acceptance

### 4.1 Первоначально утверждённая задача

Owner decision OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md, section 5, разрешает DESIGN только UI-002:
- skip-link;
- видимость клавиатурного фокуса;
- сохранить существующий App Shell;
- не менять API/backend/DB;
- UI-003 оставить отдельной диагностикой;
- один task branch и один PR.

PR body первоначально описывает ту же узкую цель: skip-link visibility and keyboard focus visibility; main#main landmark и App Shell сохраняются.

### 4.2 Изменения, относящиеся к UI-002

web/styles/globals.css:
- прежнее состояние: absolute position за верхней границей, focus переводил top на 8px;
- текущее: fixed position в viewport, top: 8px, opacity: 0, pointer-events: none;
- :focus-visible переключает opacity на 1;
- App Shell markup и main#main не изменялись;
- общие focus ring tokens не менялись.

web/e2e/shell.check.mjs добавляет isolated fresh browser contexts:
- light/dark;
- 375×800, 768×900, 1440×900;
- reduced-motion no-preference/reduce;
- первый Tab, видимость и bounds skip-link, Enter к main, следующий Tab, Shift+Tab.

### 4.3 Что реально прошло

В обоих CI logs:
- 2 темы × 3 viewport × 2 reduced-motion = 12 browser contexts;
- 4 UI-002 assertions в каждом контексте;
- **48 PASS / 0 FAIL** по UI-002 assertions.

Это подтверждает выполнение автоматизированной Playwright matrix на exact HEAD. Но:
- общий Shell suite остаётся FAILURE из-за трёх последующих checks;
- ручной review клавиатурой человеком не выполнялся;
- screenshots/traces для визуального evidence в этих runs не были приложены;
- screen-reader smoke test не подтверждён.

Следовательно, UI-002 имеет сильное автоматизированное evidence, но PR нельзя объявить полностью принятым до завершения остальных согласованных acceptance items и coordinator review.

### 4.4 Что относится к другой работе

- Два workflow файла — CI infrastructure, не UI-002.
- Исправления общих font/search/team tests — test maintenance/UI regression, не skip-link.
- Возврат Beta badge, изменение search behavior, автоматическая загрузка demo seed или смена font stack не относятся к UI-002.

### 4.5 Рекомендация по содержимому PR

Оставить в UI-002 PR:
1. Минимальный skip-link CSS change.
2. Только относящиеся к UI-002 browser assertions.

Рекомендуется вынести эти assertions в отдельный узкий script/command, например e2e:ui-002, чтобы CI не запускал весь legacy Shell regression suite как обязательную проверку UI-002. Это test isolation, а не расширение продуктового scope.

Вынести в отдельную инфраструктурную задачу:
- изменения .github/workflows/ci.yml;
- изменения .github/workflows/ui-audit.yml;
- независимые CI jobs, triggers, required-check policy.

Оставить отдельным test-maintenance scope:
- корректировка font face test;
- корректировка /team expectation;
- deterministic search fixture setup;
- аналогичные устаревшие Beta assertions в ops.check.mjs.

Ни одно из этих изменений не сделано в рамках текущей диагностики.

## 5. Полный CI orchestration audit

### 5.1 Текущие triggers

.github/workflows/ci.yml:
~~~yaml
on:
  push:
    branches: ['**']
  pull_request:
    branches: [main]
~~~

Следствия:
- каждый push в feature/task branch запускает полный CI;
- обновление открытого PR запускает отдельный pull_request CI;
- один и тот же commit может создавать два полных CI runs;
- для exact HEAD 400b05fc это произошло: push run 52108234358 и PR run 52108240422.

.github/workflows/ui-audit.yml:
- pull_request в main с paths filter;
- workflow_dispatch с p1/full;
- push trigger отсутствует;
- paths filter включает app/components/i18n/nav/config/audit scripts/package/workflow file, но не включает web/styles/** и web/e2e/**;
- текущий PR всё равно вызвал workflow, поскольку изменил сам .github/workflows/ui-audit.yml;
- если workflow file change убрать из UI-002 PR, CSS-only изменение не совпадёт с текущим paths filter. Если визуальный UI audit должен запускаться на CSS changes, отдельно добавить web/styles/**.

### 5.2 Текущие CI jobs

ci.yml содержит:
1. quality-and-tests: PostgreSQL 16 service; TC-0201..TC-0205 validator; typecheck; lint; Vitest; color checks; eval dry-run; production build с PostgreSQL.
2. w4-entitlement-projection: matrix PostgreSQL 16/17, fail-fast: false.
3. security-e2e: checkout, Node, npm ci, Playwright Chromium, production build, fail-closed TAC keyring guard, ephemeral TAC keyring, Shell E2E, R4, R4b, R5, cleanup.

На уровне jobs нет needs; все три jobs независимы. Ошибка в Shell step не блокирует quality/W-4 jobs. Дефект находится внутри security job.

### 5.3 Текущая последовательность security job

~~~text
security-e2e
├── checkout
├── setup Node / npm ci
├── Playwright install
├── production build
├── fail-closed missing-keyring guard
├── create ephemeral TAC keyring
├── UI-002 Shell E2E ───────── FAILURE
├── Security R4 ───────────── SKIPPED
├── Security R4b ──────────── SKIPPED
├── Security R5 ───────────── SKIPPED
└── keyring cleanup
    └── if: always() ──────── SUCCESS
~~~

Причина: обычные steps R4/R4b/R5 не задают собственный if; GitHub Actions добавляет неявное success(). После Shell failure condition false. Cleanup с always() продолжает выполняться.

В job нет continue-on-error у Shell/security steps. Это правильно для fail-closed; исправлять defect через soft-fail нельзя.

### 5.4 Fail-closed TAC keyring

Текущая последовательность:
- сначала приложение запускается с недоступным keyring;
- job требует ожидаемый лог TAC keyring rejected, иначе step завершается failure;
- затем создаётся отдельный ephemeral test keyring в RUNNER_TEMP;
- каталог создаётся с mode 0700, файл — 0600, секрет генерируется случайно;
- env AIWS_TAC_KEYRING_PATH и AIWS_TAC_ENV=test передаются последующим steps через GITHUB_ENV;
- cleanup удаляет файл и каталог с if: always().

Это fail-closed setup; его нельзя удалять или ослаблять при переносе Shell step.

### 5.5 Cancellation, cleanup, artifacts, build и Playwright

- Cleanup в security job выполняется при обычном завершении/failure благодаря if: always().
- При hard termination, потере runner или жёстком timeout cleanup не гарантирован; ephemeral secrets должны оставаться короткоживущими.
- Не добавлять always() к security tests: cancellation не должна запускать security tests.
- CI security job собирает production build перед тестами; Playwright Chromium устанавливается отдельно в job.
- ui-audit.yml отдельно собирает приложение, устанавливает Playwright и использует PostgreSQL service; его P1/full audit artifacts загружаются через actions/upload-artifact.
- CI security job не загружает build artifacts; Shell test запускает next start из build output.
- TAC keyring не должен передаваться между jobs или загружаться как artifact.
- При разнесении jobs каждый job должен иметь собственные checkout, npm ci, Playwright install, build и ephemeral TAC keyring (если runtime требует). GITHUB_ENV и filesystem не разделяются между jobs.
- Build artifacts между UI и Security не нужны: каждый job повторяет build. Это проще и не переносит секретный keyring.
- Shell script не создаёт обязательных screenshots/traces для upload. Опциональный failure-only screenshot/trace artifact можно добавить отдельно, но без секретов и без keyring.

### 5.6 Недостижимый step в ui-audit

В ui-audit.yml есть:
~~~yaml
- name: UI-002 browser keyboard acceptance (Tab / Enter / Shift+Tab)
  if: github.event_name == 'push'
  run: npm run e2e:shell
~~~

У workflow нет push trigger. При PR event условие false; при workflow_dispatch тоже false. В run 52108240437 этот step имеет conclusion SKIPPED, хотя весь P1 UI-audit завершился SUCCESS.

Минимальное решение: удалить этот step из ui-audit.yml. Shell acceptance запускать только в отдельном CI job с реальным trigger.

### 5.7 Последние runs exact HEAD

| Workflow | Event | Run | Conclusion / результат |
|---|---|---:|---|
| CI | push | [52108234358](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108234358) | FAILURE; Shell FAIL; R4/R4b/R5 SKIPPED |
| CI | pull_request | [52108240422](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422) | FAILURE; Shell FAIL; R4/R4b/R5 SKIPPED |
| UI-аудит | pull_request | [52108240437](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240437) | SUCCESS; Shell push-only step SKIPPED |
| W-0.1 migrations PG16/PG17 | pull_request | [52108240403](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240403) | SUCCESS; оба PostgreSQL jobs PASS |

В обоих CI runs:
- quality-and-tests SUCCESS;
- W-4 projection PG16 SUCCESS;
- W-4 projection PG17 SUCCESS;
- security-e2e FAILURE;
- Shell E2E FAILURE;
- R4/R4b/R5 SKIPPED;
- TAC cleanup SUCCESS.

**Security acceptance на этом HEAD не выполнена.** Нельзя записывать R4/R4b/R5 как PASS только потому, что setup прошёл или другие jobs зелёные.

## 6. Предлагаемая CI-схема

### 6.1 Рекомендуемые jobs

Сохранить:
- quality-and-tests — без изменения назначения;
- w4-entitlement-projection — PostgreSQL 16/17, без изменения;
- security-e2e — только security setup, fail-closed TAC guard, собственный ephemeral keyring, R4/R4b/R5, cleanup.

Добавить:
- ui-shell-e2e — отдельный UI job, который запускается на PR из design/* (или на всех PR, если owner выберет универсальный required check).

**Ключевое требование:** между security-e2e и ui-shell-e2e нет needs, job-level conditions или expressions, зависящих от результата соседнего job.

### 6.2 Что запускает ui-shell-e2e

Предпочтительно запускать узкую UI-002 acceptance команду, например npm run e2e:ui-002, после выделения 48 UI-002 assertions в отдельный script.

Не запускать весь npm run e2e:shell как единственный UI-002 gate, пока в общем Shell suite остаются три независимых stale/test-fixture failures. Иначе результат UI-002 продолжит зависеть от поиска, beta registry и общей font inventory.

Если владелец отдельно требует полный Shell regression suite как required check, сначала исправить три test assumptions отдельным test-maintenance scope и доказать весь suite PASS. Не подменять эти failures успешным UI-002 check.

### 6.3 Рекомендуемые triggers

~~~yaml
on:
  push:
    branches: [main]
  pull_request:
    branches: [main]
~~~

Обоснование:
- push в main продолжает проверяться;
- PR и каждый PR update запускают CI;
- push в feature branch без открытого PR не запускает полный CI;
- удаляется дублирующий push run на каждое обновление открытого PR.

Если владелец хочет проверку feature branch до открытия PR, отдельно утвердить более узкий push pattern или ручной dispatch. Не запускать полный CI на всех ветках без измеримой необходимости.

### 6.4 Схема до и после

**Текущая:**
~~~text
CI (push all branches + pull_request main)
├── quality-and-tests ─────────────────────────── независимый job
├── w4-entitlement-projection [PG16, PG17] ────── независимые matrix jobs
└── security-e2e
    ├── setup / npm ci / Playwright / build
    ├── fail-closed TAC guard
    ├── ephemeral TAC keyring
    ├── Shell E2E ─────────────────────────────── FAILURE
    ├── R4 ───────────────────────────────────── SKIPPED
    ├── R4b ──────────────────────────────────── SKIPPED
    ├── R5 ───────────────────────────────────── SKIPPED
    └── cleanup [always] ─────────────────────── SUCCESS

UI-аудит (PR paths + workflow_dispatch)
└── push-only Shell step ─────────────────────── SKIPPED / unreachable
~~~

**Предлагаемая:**
~~~text
CI (push main + pull_request main)
├── quality-and-tests ─────────────────────────── независимый job
├── w4-entitlement-projection [PG16, PG17] ────── независимые matrix jobs
├── security-e2e
│   ├── setup / npm ci / Playwright / build
│   ├── fail-closed TAC guard
│   ├── собственный ephemeral TAC keyring
│   ├── R4 → R4b → R5
│   └── cleanup [always]
└── ui-shell-e2e [DESIGN PR или все PR — решение owner]
    ├── собственный setup / npm ci / Playwright / build
    ├── собственный ephemeral TAC keyring при необходимости
    ├── dedicated UI-002 browser acceptance
    └── cleanup [always]

security-e2e  <---- НЕТ needs / зависимости ---->  ui-shell-e2e

UI-аудит (PR paths + workflow_dispatch)
└── только audit phases и их собственные artifacts; без Shell step
~~~

### 6.5 R4/R4b/R5 sequence

В текущем workflow R4 → R4b → R5 — последовательные steps. Если R4 падает, R4b/R5 могут быть skipped по стандартному success(). Минимальная remediation не меняет эту семантику; она устраняет влияние UI Shell failure на старт security job.

Если владелец хочет, чтобы R4b и R5 выполнялись даже при failure предыдущего security suite, это отдельное изменение модели security acceptance с отдельным fail-closed дизайном. Не включать его незаметно в минимальный orchestration patch.

## 7. Минимальный diff proposal (НЕ применять)

### 7.1 .github/workflows/ci.yml

~~~diff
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
+    timeout-minutes: 20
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
+      # provision a separate ephemeral TAC test keyring if Next.js runtime requires it
+      - name: UI-002 keyboard browser acceptance
+        working-directory: web
+        run: npm run e2e:ui-002
+      # cleanup this job's own keyring with if: always()
~~~

Это illustrative diff, не готовый apply patch: setup/keyring shell blocks должны быть перенесены с проверкой на отдельном runner. Не копировать keyring между jobs.

### 7.2 .github/workflows/ui-audit.yml

Удалить недостижимый step:
~~~diff
-      - name: UI-002 browser keyboard acceptance (Tab / Enter / Shift+Tab)
-        if: github.event_name == 'push'
-        working-directory: web
-        run: npm run e2e:shell
~~~

Если CSS changes должны запускать визуальный UI audit, отдельно добавить web/styles/** в paths filter. Сейчас этот путь отсутствует; текущий PR попал под filter из-за изменения самого workflow файла.

### 7.3 Shell test maintenance proposal

Не применять сейчас. В отдельных test-only изменениях:
- font: explicit load Cyrillic samples for each face;
- /team: assert redirect + active tab, not Beta badge;
- search: isolated data dir + explicit fixture before search;
- общий Shell suite: ensure setup/teardown are deterministic.

Эти правки не должны менять product behavior или скрывать ошибки.

## 8. Required checks и защита main

### 8.1 Live repository-level evidence

Повторно получено:
- GET /repos/avsuglobov/Var3-Qwen/branches/main: protected=false;
- branch object показывает protection.enabled=false, required_status_checks.enforcement_level=off, contexts=[];
- repository rulesets endpoint: пустой массив [];
- прямой /branches/main/protection endpoint вернул HTTP 403 Resource not accessible by integration.

**Вывод:** доступные repository-level сведения не показывают включённую classic branch protection или repository rulesets. Organization-level rules, enterprise policies и иные административные ограничения исключить нельзя. Подробный protection endpoint недоступен интеграции.

Нельзя утверждать, что R4/R4b/R5 являются required checks: запуск step/job и обязательность check для merge — разные настройки.

### 8.2 Рекомендуемая политика checks

Для каждого PR в main:
- quality-and-tests;
- w4-entitlement-projection PG16;
- w4-entitlement-projection PG17;
- security-e2e — всегда запускается, fail-closed и должен быть required.

Для UI PR:
- ui-audit — только при соответствующих paths и с учётом исключения saas/* / architecture/*;
- ui-shell-e2e — отдельный UI check.

**Важный выбор владельца:** условный ui-shell-e2e только для design/* не является универсальным check для всех PR. Варианты:
1. Запускать UI Shell acceptance на каждом PR и делать его required globally.
2. Оставить запуск только для DESIGN PR и не объявлять его универсальным required check; определить отдельную governance-процедуру проверки DESIGN PR.
3. Создать отдельный always-running UI policy gate для всех PR, который fail-closed требует UI job на DESIGN source branches и не зависит от Security gate. Такой gate сам должен иметь негативные acceptance tests; не использовать общий aggregate check, способный вернуть SUCCESS при skipped/missing security acceptance.

Owner/admin должен выбрать точные check contexts после первого нового run. Не угадывать context name до появления реального job.

### 8.3 Критерий защиты от ложного зелёного

- failed/pending/missing required security check блокирует merge;
- security job не использует continue-on-error;
- ни один aggregate check не возвращает SUCCESS, если security job skipped/missing;
- Shell failure не изменяет conclusion Security;
- skipped UI job не должен считаться доказательством UI acceptance для DESIGN PR;
- проверка merge blocking проводится owner/admin controlled negative test.

## 9. Acceptance matrix после отдельной реализации

| ID | Проверка | PASS |
|---|---|---|
| A01 | YAML validation | Оба workflow валидны; нет ошибочных expressions |
| A02 | Push main | CI запускается |
| A03 | PR main | Все базовые CI jobs запускаются на PR update |
| A04 | Feature push без PR | CI не запускается при выбранной минимальной trigger policy |
| A05 | DESIGN PR | Отдельно видны Security и UI Shell conclusions |
| A06 | Job graph | Нет needs/условий, связывающих UI Shell и Security |
| A07 | Shell forced failure | UI job FAILURE, Security job всё равно стартует |
| A08 | Security run | R4/R4b/R5 реально выполняются и показывают собственные outcomes |
| A09 | Shell success | UI job SUCCESS; Security suite выполняется независимо |
| A10 | UI setup failure | UI FAILURE, Security продолжает выполнение |
| A11 | Security setup failure | Security FAILURE; R4/R4b/R5 не стартуют; UI продолжает выполнение |
| A12 | TAC fail-closed | Missing/invalid keyring не допускает нормальный запуск |
| A13 | Keyring isolation | Каждый job имеет отдельный ephemeral keyring; secrets не передаются artifact |
| A14 | Cleanup success/failure | Cleanup выполняется через always(), когда runner жив |
| A15 | Cancellation | Cancellation не запускает security tests; hard runner loss явно учитывается |
| A16 | Artifact policy | Нет keyring artifacts; диагностические artifacts только при необходимости и без секретов |
| A17 | Shell focused acceptance | UI-002 focused suite PASS; unrelated legacy shell checks не подменяют UI-002 |
| A18 | Font assertion | Каждый Cyrillic face явно загружен и glyph rendering подтверждён |
| A19 | Team route | URL, heading, active tab проверяются независимо; Beta badge не ожидается без registry entry |
| A20 | Search fixture | Disposable DB содержит явную запись; API и UI возвращают ожидаемый результат |
| A21 | UI-audit | PR paths/manual dispatch работают; push-only Shell step удалён; CSS path добавлен, если это утверждено |
| A22 | Required checks | Owner/admin подтвердил exact contexts и merge-blocking negative test |
| A23 | Actions usage | Сравнить run count и runner-minutes до/после на сопоставимом интервале |
| A24 | Current main | Все acceptance выполнены на актуальном main + точном PR head/synthetic merge SHA |

Ни один из этих новых acceptance tests в рамках read-only диагностики не запускался.

## 10. Риски и стоимость Actions

### 10.1 Фактическая длительность текущих runs

Сумма elapsed job durations (это не точный GitHub billing total):

| Run | Jobs elapsed, суммарно |
|---|---:|
| Push CI 52108234358 | около 7.90 job-min |
| PR CI 52108240422 | около 6.67 job-min |
| UI-audit 52108240437 | около 8.82 job-min |
| W-0.1 migrations PG16/PG17 52108240403 | около 1.62 job-min |

Для одного exact HEAD push + PR дали примерно 14.57 job-min CI elapsed. UI-audit и migrations — отдельные workflow runs. Реальный billed usage может отличаться из-за округления, OS multiplier и параллельного исполнения.

### 10.2 Ожидаемые изменения usage

- Возврат push trigger только на main устраняет отдельный полный push CI run на обновление открытого PR. На текущем наблюдаемом SHA это примерно 7.9 job-min elapsed, которые не понадобятся при такой event policy.
- Новый отдельный UI job повторяет checkout/npm ci/Playwright/build/keyring setup. Это добавит runner time на DESIGN PR.
- Если UI job выполняет только выделенный 48-assertion UI-002 script, его браузерная часть должна быть существенно короче общего Shell regression suite; точная длительность неизвестна до реализации.
- Если UI job продолжит запускать полный e2e:shell, setup/build будут повторяться, а три независимых failures останутся причиной FAILURE.
- UI-audit остаётся отдельным workflow (наблюдаемый P1 run около 8.82 job-min). Не запускать его на каждое push без отдельной потребности.

Точную экономию или итоговый billing до реализации вычислить нельзя.

## 11. Рекомендуемый порядок исправлений

1. **Scope decision:** подтвердить, что UI-002 PR должен содержать только skip-link CSS и узкую UI-002 browser acceptance. CI changes не являются частью owner-approved UI-002.
2. **UI-002 test isolation:** выделить focused e2e:ui-002 script; сохранить 48 checks и их matrix. Не запускать полный legacy Shell suite как UI-002-only acceptance.
3. **CI remediation task:** отдельно реализовать независимые security-e2e и ui-shell-e2e; удалить Shell step из security job и unreachable step из ui-audit.
4. **Trigger decision:** push main + PR main; отдельно решить, нужен ли pre-PR CI на feature branches.
5. **Shell test debt:** отдельными test-only правками исправить font loading assertion, Beta badge expectation и search fixture. Не менять соответствующий product behavior без доказательств.
6. **Controlled acceptance:** Shell forced failure/success, Security setup failure, fail-closed keyring, cleanup/cancellation, real R4/R4b/R5 outcomes.
7. **Branch protection:** owner/admin подтверждает protection/rulesets и exact required contexts; выполнить controlled negative merge-blocking test.
8. **PR review:** сверить точный HEAD с live main, проверить актуальное описание PR и все check conclusions; оставить OPEN до coordinator review и отдельного owner merge approval.

Не делать rebase/update PR branch, merge или deployment в рамках этой диагностики.

## 12. Итоговый remediation table

| Область | Первопричина | Минимальное решение | Проверка | Критерий PASS |
|---|---|---|---|---|
| Шрифты | Browser lazy-load; AppMono проверяется латинским sample, Cyrillic face не запрашивается явно | Explicit font load для каждого Cyrillic sample, проверить response и glyphs | Browser FontFaceSet + network + screenshot | Все три семейства рендерят Cyrillic без fallback |
| /team | Test требует снятый Beta badge | Проверять URL, heading, active tab отдельно; убрать badge expectation | Browser route assertion + unit registry | /agents?tab=team, активна Team tab |
| Поиск | Нет fixture; demo seed не загружается автоматически | Disposable DB + synthetic/demo fixture + cleanup | API search и UI palette | Ожидаемая запись появляется детерминированно |
| Shell E2E | Общий regression suite смешан с UI-002 acceptance | Выделить focused UI-002 script; broad suite отдельно | Run focused script и broad suite отдельно | UI-002 gate не зависит от unrelated tests |
| Security CI | Shell failure делает implicit success() false для R4/R4b/R5 | Независимые jobs, без needs между ними | Намеренно падающий Shell job | Security suites реально выполняются |
| Triggers | Push wildcard создаёт push + PR runs | Push main only, PR main | Push/PR event matrix | Нет дублирующего feature push run |
| UI-audit | Недостижимый push-only Shell step; styles отсутствуют в paths | Удалить Shell step; добавить styles path при owner approval | PR CSS-only + workflow_dispatch | Audit запускается по intended event/path |
| Required checks | main API сообщает protected=false, contexts off; rulesets пусты | Owner/admin policy + exact required contexts | Settings review + negative merge test | Missing/failed security check блокирует merge |

## 13. Что не проверено / ограничения доступа

- Детальные classic branch protection settings endpoint вернул 403; доступный branch object сообщает protected=false, а repository rulesets endpoint пуст. Organization/enterprise-level rules не исключены.
- Нельзя подтвердить required check contexts, пока owner/admin не прочитает все уровни GitHub rules.
- Нельзя подтвердить визуальную корректность font glyphs по одному только source/CI loaded-face inventory; нужна явная browser load и screenshot.
- Нельзя получить значения каждого подусловия /team composite assertion из текущего log; вывод о Beta badge подтверждён source code и registry, но отдельные runtime values не были залогированы.
- Точный HTTP response тела /api/search?q=тариф в CI не записывался. Причина empty fixture установлена по запуску shell harness, clean-start policy, default storage и отсутствию setup; API-level probe нужно добавить в acceptance.
- Новые independent jobs не запускались; YAML validation не выполнялась в read-only задаче.
- Новые Actions billed minutes не измерены; приведены elapsed job durations существующих runs.
- Manual keyboard review, screenshots/traces и screen-reader acceptance не выполнялись.
- PR #137 остаётся OPEN / NOT MERGED; no merge approval is implied.

## 14. Границы выполненной работы

Выполнено read-only:
- live PR metadata, changed files, commits, branch heads and compare;
- live workflow contents and triggers;
- exact-head push/PR workflow runs, job conclusions and job logs;
- UI-audit run and W-0.1 migration run;
- UI-002 source CSS/test and relevant route/font/search implementation;
- owner-approved UI-002 scope and current Coordination governance documents;
- branch protection/ruleset read endpoints.

Не выполнялось:
- изменения кода, тестов, workflows или package scripts;
- изменения PR #137 или его description;
- создание веток или PR;
- запуск/re-run/cancel CI;
- изменение branch protection/rulesets;
- merge/rebase/cherry-pick/deploy;
- изменения общих Coordination registers.

## 15. Финальный статус

**COMPREHENSIVE DIAGNOSTIC COMPLETE — IMPLEMENTATION NOT AUTHORIZED.**

Подтверждено:
- PR #137 OPEN / NOT MERGED; exact HEAD 400b05fc196badbc473d77c95d5341b6069433db;
- live main bf9391cc7f2c772fd0f2587098a0793fb3f18394;
- 12 commits, 4 changed files, branch diverged 12 ahead / 2 behind;
- 48/48 UI-002 browser assertions PASS в обоих CI runs;
- три общего Shell suite failures объясняются тестовой проверкой/фикстурой, а не доказанными UI product defects;
- R4/R4b/R5 были SKIPPED в обоих CI runs из-за Shell failure;
- ui-audit завершился SUCCESS, но push-only Shell step был SKIPPED;
- доступная branch metadata показывает main unprotected / required checks off, repository rulesets пусты; org/enterprise policies не подтверждены.

**Рекомендуемое инженерное решение:** сохранить UI-002 узким; выделить UI-002 browser acceptance отдельно; вынести CI orchestration в отдельную owner-approved инфраструктурную задачу с независимыми security-e2e и ui-shell-e2e; исправления трёх общих Shell assertions оформить как test-maintenance, не как product redesign.

Этот handoff — единый диагностический и remediation package, но не разрешение на реализацию или merge.
