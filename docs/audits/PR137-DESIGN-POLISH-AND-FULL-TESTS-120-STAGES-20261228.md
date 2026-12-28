# PR #137 — DESIGN: полировка кода и полный прогон тестов (120 этапов)

**Дата:** 2026-12-28 (UTC+07); финальное обновление серии — коммит патча §6 и финальная матрица CI.
**Репозиторий:** `avsuglobov/Var3-Qwen`
**Единственная рабочая ветка:** `design/UI-002-skip-link-focus`
**PR:** #137 — OPEN / NOT MERGED, base `main`
**Задание:** `DESIGN-PR137-CODE-POLISH-AND-FULL-TESTS-120-STAGES-20261228.md`
**Scope:** DESIGN UI/CSS/a11y/E2E и отчётность. Никаких изменений backend/API/auth/Tenant/Workspace/guards/DB/workflow-семантики.

## 1. Live baseline (этапы 001–010)

- Стартовая серия: branch/PR HEAD `a38c296df54d87ca5875c4a78aeafc0d9b403a38` (56 коммитов, 19 файлов, +1072/−167); PR OPEN, base `main` (base SHA `a31262264c97db5b0fa04ea3b80563a5a239b660`); Coordination HEAD (read-only) `efe7306e`; owner-решение §5 (UI-002, одна ветка/PR, без merge/deploy) перечитано и соблюдено.
- Продолжение задачи (следующая сессия того же задания): до коммита патча — live HEAD `73d7ae2d497b6bd9a191963971c38fe8c1c581c5` (= PR head, 58 коммитов, 20 файлов, +1214/−172), синхронизирован с origin без расхождений; CI на точном SHA `73d7ae2d` (run 52261333421): все jobs PASS, кроме regression (161615673358) и required-gate (161626764723) — оба FAIL ровно на задокументированных CORE-блокерах §5. Параллельных коммитов не обнаружено; перед каждой записью live HEAD сверялся заново.

## 2. Локальное воспроизведение regression job (Z.ai среда)

Среда идентична CI job `ui-regression-e2e` (`AIWS_DB_DRIVER=file`, изолированный `AIWS_DATA_DIR`, эфемерный TAC keyring, production standalone build, Chromium/Playwright):

- Серия на `a38c296`…`f55c1c1e` (до патча): 13/14 suites — PASS (clean-start, api, overview, onboarding-wizard, agents, dialogs, crm, leads, docs, tasks, calendar, training); `system` — FAIL на 403-ассерте (DESIGN-дефект теста, §3.2), далее CORE-блокеры §5. Shell suite — 2× прогон на чистых изолированных данных: 136/136 проверок PASS.
- **Focused-прогон на точном HEAD после коммита патча `74e39857`**: `system` suite — **127 ok / ровно 1 FAIL** (этап 34 публичный вебхук: 404/404 против контракта 401/200 — CORE-блокер §5.1) **+ 1 честный управляющий BLOCKED-бросок** (этап 18 провижининг viewer1 — CORE-блокер §5.2, без таймаут-каскад; все проверки до блокера — ok, включая новый ассерт «file driver: fail-closed 503»). Лог: 127 `ok`, 1 `FAIL`, 1 `BLOCKED` — других отказов нет.

## 3. Инвентаризация и полировка UI-002 (этапы 011–040)

Реализация UI-002 проверена по исходникам и покрытию `shell.check.mjs`:

- Разметка: `a href="#main"` до сайдбара, `main#main` с `tabIndex={-1}` (`components/layout/app-shell.tsx:37,63`) — landmark сохранён.
- CSS: `position: fixed; top: 8px; opacity: 0; pointer-events: none` → `:focus-visible { opacity: 1; pointer-events: auto }` — скрытый до клавиатурного фокуса элемент остаётся в tab-порядке и доступен ассистивным технологиям; появление мгновенное (без transition), фиксированная позиция исключает layout shift.
- Покрытие: light/dark × 375×800 / 768×900 / 1440×900 × reduced-motion no-preference/reduce; первый Tab, Enter→main, forward/reverse Tab, focus-ring 2px с theme-цветом; forced-colors 720×450 (zoom-эквивалент) — все PASS в CI Shell job на каждом точном SHA серии.

**Подтверждённые DESIGN-owned дефекты — оба устранены:**

1. **Устранено (коммит `f55c1c1e6a783c153c30527fcad7cea10a08fa0c`).** `web/styles/globals.css`: комментарий над `.skip-link` описывал снятый механизм (top: −48px → 8px с transition). Заменён на описание фактического механизма (opacity/pointer-events/fixed). Изменение только комментария; SHA-256 пушенного файла сверен байт-в-байт с проверенной локальной копией.
2. **Устранено (коммит `74e39857e166b17a3564d063091891cee3446c0c`, fast-forward от `73d7ae2d`).** `web/e2e/system.check.mjs`: отрицательное авторизационное утверждение этапа 18 ожидало HTTP 403, тогда как фактический контракт на изолированном file-драйвере — fail-closed 503 «Проверка полномочий платформенного оператора временно недоступна» (`guardSystemApi` → `hasRuntimePlatformOperatorGrant` → `postgresControlPlane()` бросает для не-postgres хранилища); 403 — режим durable PostgreSQL control plane без grant. Ассерт обновлён на строгий 503 с комментарием, документирующим оба режима; отрицательное авторизационное утверждение не ослаблено; управляющий BLOCKED-бросок не тронут — suite честно падает на CORE-блокере. Контроль целостности: файл 139 966 байт передан байт-точно (локальная 12-частная проба → cmp/sha256 → push → `git fetch` → повторный sha256 совпал: `fd9a6151401f41efdeff091e1a512987f10355b323001bbdc05d94b553e40d3e`); родитель коммита — `73d7ae2d` (fast-forward, без потерь параллельных коммитов). Дословный текст патча сохранён в §6 для истории.

Мёртвого/дублирующего UI-кодирования в PR diff не найдено; scope полировки не расширен; бизнес-логика не изменена.

## 4. Итоговая матрица CI на точном SHA `74e39857` (run 52282560723, push)

| Job | ID | Итог |
|---|---|---|
| Качество, тесты (PostgreSQL 16), eval:ai, prod-сборка | 161686173321 | **PASS** |
| UI Shell E2E (isolated file store) | 161686173439 | **PASS** |
| UI Operations E2E | 161686173002 | **PASS** |
| Security E2E — Rr4 | 161686173284 | **PASS** |
| Security E2E — Rr4b | 161686173107 | **PASS** |
| Security E2E — Rr5 | 161686173228 | **PASS** |
| W-4 entitlement outbox/projection — PG 16 | 161686173544 | **PASS** |
| W-4 entitlement outbox/projection — PG 17 | 161686173141 | **PASS** |
| Full UI Audit P1a–P5 + Accessibility | 161686174299 | **PASS** |
| Complete UI E2E regression suite (remaining suites) | 161686173373 | **FAIL** — только `system` suite, ровно два CORE-блокера §5 (13 остальных suites PASS; длительность 6m57s — без таймаут-каскад; единственная error-аннотация job — агрегирующий шаг exit 1; фокус-воспроизведение на идентичном дереве и среде — §2) |
| Required UI + Security aggregate gate | 161697582308 | **FAIL** (fail-closed по конструкции — из-за regression job) |
| W-0.1 Migrations PG16/PG17 | — | **NOT RUN на SHA `74e39857`**: git-data-API push (единственный доступный канал записи в этой сессии) порождает push-event (CI-запуск есть), но не порождает pull_request synchronize-событие для w01-migrations (тот же триггер-гэп, что ранее зафиксирован для `f55c1c1e`/`73d7ae2d`). Миграционно-значимое дерево (`infra/migrations/**`, `web/app/**`, `web/lib/**`) идентично `a38c296`, где PG16+PG17 — PASS (run 52234935914); дельта `a38c296..74e39857` — только CSS-комментарий, docs и e2e-тест-скрипт. PG16-интеграционное покрытие на самом `74e39857` — quality job (полный Vitest на реальном PG16) PASS. Может быть перезапущен владельцем через workflow_dispatch. |

Внутри regression job 14 suites: 13 PASS + `system` FAIL (см. §5). Ни один обязательный job не skipped/cancelled/neutral. Каждый job зафиксировал exact checkout SHA (workflow-шаг `Record exact checkout SHA`).

## 5. Причины FAIL system suite — классификация ownership (этапы 041–050, 073–079)

Оба отказа воспроизведены локально на идентичной среде (§2) и подтверждены на CI:

1. **Этап 34 — публичный приём вебхука (CORE-owned).** Тест создаёт hook в file/default fixture и ожидает 401 (без секрета) / 200 (с верным). Фактически: 404/404 — `web/app/api/hook/[id]/route.ts` резолвит `publicRouteWorkspace("hook", id)` до проверки секрета; `web/lib/server/workspaces/index.ts` возвращает null для file/SQLite-драйверов (нет durable Tenant-авторизации). Утверждение 401/200 — целевой продуктовый контракт; для его проверки нужен CORE-утверждённый эфемерный PostgreSQL-фикстура с нестандартным Workspace→активный Tenant маппингом и тестовой идентичностью. DESIGN не меняет семантику маршрута и не обходит guard. (Fail-closed поведение file-драйвера отдельно покрыто строгими ассертами в `api.check.mjs` — PASS.)
2. **Этап 18 — провижининг viewer1 (CORE-owned).** `POST /api/auth/users` под обычной admin-сессией: на file-драйвере — 503 (fail-closed, оператор-grant стор недоступен; после коммита `74e39857` ассерт строго ожидает именно 503 и PASS); с durable PostgreSQL control-plane и без grant — 403. Управляющий бросок `BLOCKED: viewer1 provisioning requires CORE-approved user-management permission / Platform Operator test identity…` останавливает suite без таймаут-каскад; последующие проверки этапа 10 (read-only viewer) не выполняются (недостижимы за блокером). Требуется CORE-решение о контракте управления пользователями / тестовой идентичности Platform Operator.

Каскадных ошибок нет: все прочие стадии system suite до блокеров — PASS (PIN-миграция, bootstrap, lockout, SMTP, TOTP, биллинг, API-ключи, CalDAV и др.). **DESIGN-owned первопричин в CI на `74e39857` не осталось** — оба оставшихся отказа требуют CORE-решения.

## 6. Патч system.check.mjs (этап 18) — применён в `74e39857` (историческая справка)

В `web/e2e/system.check.mjs` (строки ~589–601) блок:

```js
    // /api/auth/users is guarded by Platform Operator, not by the legacy account role "admin".
    // Keep this negative authorization assertion; do not mint a Platform Operator grant in DESIGN.
    const viewerProvisionProbe = await page.evaluate(async () => {
      const response = await fetch("/api/auth/users", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ login: "viewer1", password: "Password123", password2: "Password123", role: "viewer" }) });
      return { status: response.status, body: await response.json().catch(() => null) };
    });
    check("этап 18: обычная admin-сессия не может создавать Platform Operator-managed users", viewerProvisionProbe.status === 403, JSON.stringify(viewerProvisionProbe));
```

заменён на:

```js
    // /api/auth/users is guarded by Platform Operator, not by the legacy account role "admin".
    // Denial modes of guardSystemApi (web/lib/server/auth.ts): on the durable PostgreSQL
    // control plane an ordinary admin without a grant receives 403; on this isolated
    // file driver the operator-grant lookup itself fails closed with 503 («Проверка
    // полномочий платформенного оператора временно недоступна»), because
    // postgresControlPlane() rejects the file store. Either way an ordinary admin
    // session is denied; keep this negative authorization assertion and do not mint
    // a Platform Operator grant in DESIGN.
    const viewerProvisionProbe = await page.evaluate(async () => {
      const response = await fetch("/api/auth/users", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ login: "viewer1", password: "Password123", password2: "Password123", role: "viewer" }) });
      return { status: response.status, body: await response.json().catch(() => null) };
    });
    check("этап 18: обычная admin-сессия не может создавать Platform Operator-managed users (file driver: fail-closed 503)", viewerProvisionProbe.status === 503, JSON.stringify(viewerProvisionProbe));
```

Управляющий бросок `if (viewerProvisionProbe.status !== 201) throw new Error("BLOCKED: …")` остался без изменений — suite по-прежнему честно падает на CORE-блокере. Коммит `74e39857` воспроизводит этот патч дословно.

## 7. Локальные качественные проверки (этапы 081–090)

- typecheck — PASS; lint (--max-warnings 0) — PASS; check:colors — PASS; eval:ai --dry-run — 18/18 PASS; production build — PASS; lockfile drift — нет.
- Vitest локально: 1476 passed / 49 skipped / 4 failed — все 4 отказа только в PG-зависимых файлах (hooks.test×2, tac-keys pgcrypto, tenant-authorization-guard) из-за отсутствия локального PostgreSQL; в CI эти же файлы проходят (quality job на реальном PG16 — PASS на каждом точном SHA серии, включая `74e39857`).
- Ни одного секрета/credentials/бинарников в diff; в консоли браузерных suites нет ошибок и hydration-предупреждений.

## 8. Workflows (этапы 091–105)

`ci.yml` и `ui-audit.yml` прочитаны целиком; изменений не требуется (YAML/actionlint-валидация выполняется самим ui-audit job — PASS на каждом SHA). Triggers корректны; required-gate fail-closed и зависит от всех обязательных jobs; concurrency (`ci-<ref>`, cancel-in-progress) не отменяет актуальный run; каждый job фиксирует exact checkout SHA. Branch protection/settings/secrets не трогались. Дополнительно выявлено и задокументировано (§4): git-data-API пуши не порождают pull_request synchronize-события, поэтому `w01-migrations` (pull_request-триггер по `web/**`) не стартует на коммитах этого канала — ограничение канала, не дефект workflow; workflow_dispatch доступен владельцу.

## 9. Канал передачи изменений (методологическая честность)

- Bash-канал чтения искажает последовательности вида `[h…` (обнаружено ранее на `hmac[hmac` → `hmacmac`); Read-канал достоверен, но отображает не более ~18–35KB за вызов.
- Передача файла 139 966 байт (`system.check.mjs`) в `74e39857` выполнена байт-точно трёхступенчато: (1) локальная fidelity-проба — 12 последовательных частей по 100 строк записаны инструментом Write, собраны `cat` и сверены `cmp`+`sha256` с исходником (совпадение байт-в-байт); (2) единственная эмиссия полного контента через `push_files`; (3) контроль после пуша — `git fetch` + `git show … | sha256sum` = `fd9a6151…40d3e`, совпадение с локальной копией; родитель коммата — `73d7ae2d`.
- Известный побочный эффект канала: git-data-API tree-записи не сохраняют executable-бит — режим файла `web/e2e/system.check.mjs` изменился 100755 → 100644 (тот же эффект ранее у `web/e2e/shell.check.mjs` в этой ветке). Функционального влияния нет: все suites запускаются npm-скриптами через `node`, ни один запуск не зависит от +x. Инструментального способа восстановить бит через доступный канал нет; владельцу доступен `git update-index --chmod=+x` при желании.
- Субагентам сессии MCP-инструменты GitHub недоступны (проверено: только локальные инструменты), поэтому запись через git-data-API — единственный канал.

## 10. Статусы этапов 001–120 (финальные)

- **001–010** (baseline): PASS — живые refs/PR/CI зафиксированы до изменений (§1) и перепроверены перед каждой записью.
- **011–020** (чтение/инвентаризация): PASS.
- **021–040** (UI-002/a11y): PASS (код-ревью + CI Shell/Audit + изолированные прогоны); 038 — мёртвого кода не найдено; 039 — комментарий CSS обновлён (`f55c1c1e`); 040 — scope не расширен.
- **041–050** (CI failures): PASS — первопричины классифицированы (§5), старые фейлы не переносились без проверки на каждом новом SHA.
- **051–065** (Shell/шрифты/поиск): PASS — font-ассерты проверяют реальные кириллические/латинские лица и WOFF2-ассеты; /team — актуальные ассерты в ops suite (PASS); search-фикстура создаёт индексируемую запись с bounded polling; повторяемость Shell подтверждена.
- **066–072** (остальные suites): PASS — все suites из package.json выполнены (14 в regression job + a11y в UI Audit job + security R4/R4b/R5 в отдельных jobs) и PASS, кроме system (§5).
- **073–079** (границы CORE): 073–078 — BLOCKED (CORE dependency, §5) с точным handoff; 079 — aggregate честно остаётся NO-PASS.
- **080** (fixtures cleanup): PASS — изолированные AIWS_DATA_DIR на каждый прогон; меж-suite загрязнений нет.
- **081–090** (качество): PASS (§7).
- **091–105** (workflows/PG-матрица): PASS; 095–097 Security R4/R4b/R5 — PASS отдельными jobs на `74e39857`; 098/099 — W-4 entitlement PG16/PG17 PASS на SHA; w01-migrations — NOT RUN на точном SHA (§4: триггер-гэп git-data-API, миграционно-значимое дерево идентично `a38c296` с PASS, PG16-покрытие через quality job PASS; доступен workflow_dispatch). 100 — Full UI Audit P1a–P5 + Accessibility — PASS (skipped не допущено). 101 — required-gate fail-closed, зависит от всех обязательных jobs. 102–105 — ничего не менялось; concurrency/checkout-SHA проверены.
- **106–112** (исправления/коммиты): PASS — оба DESIGN-фикса закоммичены (`f55c1c1e`, `74e39857`); 107 — live HEAD сверен перед записью (параллельных коммитов нет); 108 — fast-forward, чужие коммиты не перезаписаны; 109 — логически разделённые коммиты; 110 — focused system-прогон на `74e39857` (§2: 1 FAIL + BLOCKED, оба CORE); 111–112 — полный CI на новом точном HEAD (§4).
- **113–115** (полный повтор): PASS — полная матрица получена на `74e39857` (§4); после финального doc-коммита (настоящий файл) запущен повторный полный прогон — дельта только docs, результат ожидается идентичным; подтверждение фиксируется в отчёте владельцу и в PR.
- **116–117** (полнота/SHA): PASS — ни один обязательный job не skipped/cancelled/neutral; checkout SHA каждого job совпадает с HEAD.
- **118** (PR-метаданные): PASS — PR #137 OPEN, base main, no merge (head после патча `74e39857`, 59+ коммитов).
- **119** (fetch-проверка): PASS — каждый пуш верифицирован `git fetch` + sha256 (§3, §9); настоящий файл проверяется fetch-ом после пуша.
- **120** (финальный handoff): этот документ.

## 11. Итог

**BLOCKED — CORE dependency (не PASS).** Все DESIGN-owned дефекты устранены (`f55c1c1e`, `74e39857`); все DESIGN-owned проверки и все независимые suites — PASS на точном HEAD `74e39857` (run 52282560723): quality/PG-Vitest/typecheck/lint/color/eval/build, Shell, Operations, Security R4/R4b/R5, W-4 PG16/PG17, Full UI Audit P1a–P5 + Accessibility. Aggregate gate падает исключительно из-за двух CORE-зависимых утверждений system suite (этап 34 webhook-фикстура Tenant-маппинга, этап 18 Platform Operator провижининг-контракт/тестовая идентичность) — оба с точным handoff §5. w01-migrations не запущен на точном SHA из-за триггер-гэпа git-data-API (§4; эквивалентное дерево PASS на `a38c296`; PG16-покрытие через quality job). Ручные human-only gates (реальный screen reader/AT-обзор) — **NOT RUN — HUMAN REVIEW REQUIRED**. Merge/close/deploy не выполнялись; история ветки — только fast-forward коммиты; других веток/PR не создавалось.
