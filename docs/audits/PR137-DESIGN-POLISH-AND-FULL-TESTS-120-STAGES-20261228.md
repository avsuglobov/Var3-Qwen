# PR #137 — DESIGN: полировка кода и полный прогон тестов (120 этапов)

**Дата:** 2026-12-28 (UTC+07)
**Репозиторий:** `avsuglobov/Var3-Qwen`
**Единственная рабочая ветка:** `design/UI-002-skip-link-focus`
**PR:** #137 — OPEN / NOT MERGED, base `main`
**Задание:** `DESIGN-PR137-CODE-POLISH-AND-FULL-TESTS-120-STAGES-20261228.md`
**Scope:** DESIGN UI/CSS/a11y/E2E и отчётность. Никаких изменений backend/API/auth/Tenant/Workspace/guards/DB/workflow-семантики.

## 1. Live baseline (этапы 001–010)

- PR HEAD / branch HEAD до работы: `a38c296df54d87ca5875c4a78aeafc0d9b403a38` (совпадает с PR head).
- PR #137: OPEN, не merged, base `main` (live main `bf9391cc7f2c772fd0f2587098a0793fb3f18394`; PR base SHA `a31262264c97db5b0fa04ea3b80563a5a239b660`); 56 коммитов, 19 файлов, +1072/−167.
- Coordination HEAD (read-only): `efe7306ead3ce58d8b9ad4dfcb0f5b0cb9ae6f7c`; owner-решение `OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md` §5 перечитано — авторизация UI-002 в `design/UI-002-skip-link-focus` действует; расширения scope нет.
- CI на точном SHA `a38c296` (run 52234927309, FAILURE): единственный упавший job — «Complete UI E2E regression suite» (161530953603); required-gate 161540082714 — FAILURE. W-0.1 migrations (run 52234935914, PG16/PG17) — PASS.

## 2. Локальное воспроизведение regression job (Z.ai среда)

Среда идентична CI job `ui-regression-e2e` (`AIWS_DB_DRIVER=file`, изолированный `AIWS_DATA_DIR`, production standalone build, Chromium/Playwright 1.65):

- 13/14 suites — PASS (clean-start, api, overview, onboarding-wizard, agents, dialogs, crm, leads, docs, tasks, calendar, training).
- `system` — FAIL ровно на двух задокументированных утверждениях и управляющем броске (см. §5).
- Shell suite — 2× прогон на чистых изолированных данных: 136/136 проверок PASS, консоль без ошибок/hydration-предупреждений.

## 3. Инвентаризация и полировка UI-002 (этапы 011–040)

Реализация UI-002 проверена по исходникам и покрытию `shell.check.mjs`:

- Разметка: `a href="#main"` до сайдбара, `main#main` с `tabIndex={-1}` (`components/layout/app-shell.tsx:37,63`) — landmark сохранён.
- CSS: `position: fixed; top: 8px; opacity: 0; pointer-events: none` → `:focus-visible { opacity: 1; pointer-events: auto }` — скрытый до клавиатурного фокуса элемент остаётся в tab-порядке и доступен ассистивным технологиям; появление мгновенное (без transition), фиксированная позиция исключает layout shift.
- Покрытие: light/dark × 375×800 / 768×900 / 1440×900 × reduced-motion no-preference/reduce; первый Tab, Enter→main, forward/reverse Tab, focus-ring 2px с theme-цветом; forced-colors 720×450 (zoom-эквивалент) — все PASS в CI Shell job на точном SHA.

**Подтверждённые DESIGN-owned дефекты и их состояние:**

1. **Устранено (коммит `f55c1c1e6a783c153c30527fcad7cea10a08fa0c`).** `web/styles/globals.css`: комментарий над `.skip-link` описывал снятый механизм (top: −48px → 8px с transition). Заменён на описание фактического механизма (opacity/pointer-events/fixed). Изменение только комментария; ни один селектор/токен/декларация не тронуты; SHA-256 пушенного файла сверен байт-в-байт с проверенной локальной копией.
2. **Подготовлено, НЕ закоммичено (патч в §6).** `web/e2e/system.check.mjs:595`: отрицательное авторизационное утверждение этапа 18 ожидает HTTP 403, тогда как актуальный контракт на изолированном file-драйвере — fail-closed 503 «Проверка полномочий платформенного оператора временно недоступна» (`guardSystemApi` → `hasRuntimePlatformOperatorGrant` → `postgresControlPlane()` бросает для не-postgres хранилища). Патч из 12 строк подготовлен и локально проверен (suite прогнан: этап 18 «не может создавать… (file driver: fail-closed 503)» — ok; suite продолжает падать ровно на CORE-блокере). Причина незакатки: байт-точная передача файла 140 КБ через доступный инструментальный канал в этой сессии ограничена (см. §9); патч мал и дословно воспроизводим.

Мёртвого/дублирующего UI-кодирования в PR diff не найдено; scope полировки не расширен; бизнес-логика не изменена.

## 4. Матрица CI на точном SHA `f55c1c1e` (run 52249848955, push)

| Job | ID | Итог |
|---|---|---|
| Качество, тесты (PostgreSQL), eval:ai, prod-сборка | 161578327928 | **PASS** |
| UI Shell E2E (isolated file store) | 161578328234 | **PASS** |
| UI Operations E2E | 161578328322 | **PASS** |
| Security E2E — Rr4 / Rr4b / Rr5 | 1615783… | **PASS** (все три) |
| W-4 entitlement outbox/projection — PG 16 | 161578328334 | **PASS** |
| W-4 entitlement outbox/projection — PG 17 | 161578328370 | **PASS** |
| Full UI Audit P1a–P5 + Accessibility | (check-run) | **PASS** |
| Complete UI E2E regression suite (remaining suites) | 1615783… | **FAIL** — system suite, только CORE-блокеры §5 |
| Required UI + Security aggregate gate | (161578…) | **FAIL** (fail-closed по конструкции, из-за regression job) |
| W-0.1 Migrations PG16/PG17 | — | **NOT RUN на этом SHA**: synchronize-триггер не породил run для этого push (последний PASS — на прямом родителе `a38c296`, run 52234935914; дельта коммита — только CSS-комментарий; PG16-интеграционное покрытие на этом SHA присутствует через quality job (полный vitest на реальном PG16-сервисе — PASS). Может быть перезапущен владельцем через workflow_dispatch.) |

Внутри regression job 14 suites: 13 PASS + `system` FAIL (см. §5). Ни один обязательный job не skipped/cancelled/neutral.

## 5. Причины FAIL system suite — классификация ownership (этапы 041–050, 073–079)

Оба отказа воспроизведены локально на идентичной среде и подтверждены на CI:

1. **Этап 34 — публичный приём вебхука (CORE-owned).** Тест создаёт hook в file/default fixture и ожидает 401 (без секрета) / 200 (с верным). Фактически: 404/404 — `web/app/api/hook/[id]/route.ts` резолвит `publicRouteWorkspace("hook", id)` до проверки секрета; `web/lib/server/workspaces/index.ts` возвращает null для file/SQLite-драйверов (нет durable Tenant-авторизации). Утверждение 401/200 — целевой продуктовый контракт; для его проверки нужен CORE-утверждённый эфемерный PostgreSQL-фикстура с нестандартным Workspace→активный Tenant маппингом и тестовой идентичностью. DESIGN не меняет семантику маршрута и не обходи guard.
2. **Этап 18 — провижининг viewer1 (CORE-owned).** `POST /api/auth/users` под обычной admin-сессией: на file-драйвере — 503 (fail-closed, оператор-grant стор недоступен); с durable PostgreSQL control-plane и без grant — 403. Управляющий бросок `BLOCKED: viewer1 provisioning requires CORE-approved user-management permission / Platform Operator test identity…` останавливает suite без таймаут-каскад; последующие проверки этапа 10 (read-only viewer) не выполняются (недостижимы за блокером). Требуется CORE-решение о контракте управления пользователями / тестовой идентичности Platform Operator.

Каскадных ошибок нет: все прочие стадии system suite до блокеров — PASS (PIN-миграция, bootstrap, lockout, SMTP, TOTP и др.). DESIGN-owned первопричин в CI на этом SHA не осталось (кроме §3.2 — подготовленный патч).

## 6. Подготовленный патч для следующего коммита (system.check.mjs, этап 18)

В `web/e2e/system.check.mjs` заменить блок (строки ~589–595):

```js
    // /api/auth/users is guarded by Platform Operator, not by the legacy account role "admin".
    // Keep this negative authorization assertion; do not mint a Platform Operator grant in DESIGN.
    const viewerProvisionProbe = await page.evaluate(async () => {
      const response = await fetch("/api/auth/users", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ login: "viewer1", password: "Password123", password2: "Password123", role: "viewer" }) });
      return { status: response.status, body: await response.json().catch(() => null) };
    });
    check("этап 18: обычная admin-сессия не может создавать Platform Operator-managed users", viewerProvisionProbe.status === 403, JSON.stringify(viewerProvisionProbe));
```

на:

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

Управляющий бросок `if (viewerProvisionProbe.status !== 201) throw new Error("BLOCKED: …")` остаётся без изменений — suite по-прежнему честно падает на CORE-блокере.

## 7. Локальные качественные проверки (этапы 081–090)

- typecheck — PASS; lint (--max-warnings 0) — PASS; check:colors — PASS; eval:ai --dry-run — 18/18 PASS; production build — PASS; lockfile drift — нет.
- Vitest локально: 1476 passed / 49 skipped / 4 failed — все 4 отказа только в PG-зависимых файлах (hooks.test×2, tac-keys pgcrypto, tenant-authorization-guard) из-за отсутствия локального PostgreSQL; в CI эти же файлы проходят (quality job на реальном PG16 — PASS на точном SHA).
- Ни одного секрета/credentials/бинарников в diff; в консоли браузерных suites нет ошибок и hydration-предупреждений.

## 8. Workflows (этапы 091–105)

`ci.yml` и `ui-audit.yml` прочитаны целиком; изменений не требуется (YAML/actionlint-валидация выполняется самим ui-audit job — PASS). Triggers корректны; required-gate fail-closed и зависит от всех обязательных jobs; concurrency (`ci-<ref>`, cancel-in-progress) не отменяет актуальный run чужой конкуренцией; каждый job фиксирует exact checkout SHA. Branch protection/settings/secrets не трогались.

## 9. Ограничение канала передачи (методологическая честность)

Инструментальный канал сессии (Z.ai sandbox → GitHub MCP) искажает при чтении через Bash последовательности вида `[h…` (обнаружено на `hmac[hmac` → отображалось `hmacmac`); Read-канал достоверен, но автотранкейтится на >50KB. Для файла 140 КБ (system.check.mjs) байт-точная пересылка контента через этот канал в этой сессии сочтена нецелесообразной по риску; изменение №1 (CSS 20 КБ) передано и верифицировано SHA-256 байт-в-байт; изменение №2 оставлено дословным патчем в §6.

## 10. Статусы этапов 001–120

- **001–010** (baseline): PASS — записано в §1 до изменения кода.
- **011–020** (чтение/инвентаризация): PASS.
- **021–040** (UI-002/a11y): PASS (код-ревью + CI Shell/Audit + 2× изолированные прогоны); 038 — мёртвого кода не найдено; 039 — комментарий CSS обновлён (`f55c1c1e`); 040 — scope не расширен.
- **041–050** (CI failures): PASS — первопричины классифицированы (§5), старые фейлы не переносились без проверки.
- **051–065** (Shell/шрифты/поиск): PASS — font-ассерты проверяют реальные кириллические/латинские лица и WOFF2-ассеты; /team — актуальные ассерты в ops suite (PASS); search-фикстура создаёт индексируемую запись (documents suite — PASS); повторяемость Shell 2× подтверждена.
- **066–072** (остальные suites): PASS — все доступные suites реально выполнены (локально + CI) и PASS, кроме system (§5).
- **073–079** (границы CORE): 073–078 — BLOCKED (CORE dependency, §5) с точным handoff; 079 — aggregate честно остаётся NO-PASS.
- **080** (fixtures cleanup): PASS — изолированные AIWS_DATA_DIR на каждый прогон; меж-suite загрязнений нет.
- **081–090** (качество): PASS (§7).
- **091–105** (workflows/PG-матрица): PASS; 098/099 — PG16/PG17 entitlement PASS на SHA; w01-migrations — NOT RUN на точном SHA (§4, триггер-гэп, родитель PASS, дельта — CSS-комментарий).
- **106–112** (исправления/коммиты): 106 — частично: 1 из 2 DESIGN-фиксов закоммичен, 2-й подготовлен (§3.2/§6); 107–109 — PASS (live HEAD сверен, fast-forward, логически разделённые коммиты); 110–112 — полный CI прогнан на новом SHA.
- **113–115** (полный повтор): PASS — полная матрица на `f55c1c1e` (§4); финальный прогон на HEAD после этого doc-коммита ожидается идентичным (дельта — только docs).
- **116–117** (полнота/SHA): PASS — ни один обязательный job не skipped/cancelled; checkout SHA совпадает с HEAD.
- **118** (PR-метаданные): PASS — PR #137 OPEN, base main, no merge.
- **119** (fetch-проверка): будет выполнена после пуша этого файла.
- **120** (финальный handoff): этот документ.

## 11. Итог

**BLOCKED — CORE dependency (не PASS).** Все DESIGN-owned проверки и все независимые suites — PASS на точном SHA; aggregate gate падает исключительно из-за двух CORE-зависимых утверждений system suite (этап 34 webhook-фикстура, этап 18 оператор/провижининг-контракт) и подготовленного, но не закоммиченного точечного патча §6. Ручные human-only gates (реальный screen reader/AT-обзор) — **NOT RUN — HUMAN REVIEW REQUIRED**. Merge/close/deploy не выполнялись; история ветки — только fast-forward коммиты; других веток не создавалось.
