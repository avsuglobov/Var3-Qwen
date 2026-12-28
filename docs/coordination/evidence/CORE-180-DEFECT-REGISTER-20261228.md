# CORE 180-этапная миссия — реестр дефектов (stage R.172)

**Дата:** 2026-12-28. **База:** `183c4713…` + PR #162 merge `c3a9ff16`. Каждый подтверждённый дефект миссии: root cause, воспроизводимость, поверхности, исправление, регрессионный тест, повторное подтверждение.

## 1. Закрытые в этой миссии

### D-1 (High, CI-coverage): hosted-acceptance не выполнялся на целевой CORE-ветке
- **Root cause:** `core-hosted-e2e.yml` триггеры: push только `core/CORE-GHA-E2E-20261228`, PR только в `main` — после переноса интеграции в `core/P0-tenant-isolation-preparation` workflow перестал срабатывать на целевой ветке.
- **Воспроизводимость:** перечисление триггеров файла на `183c4713` (строки on.push/on.pull_request); история Actions: на целевой ветке после PR #161 выполнялся только `ci.yml`.
- **Поверхности:** обязательная приёмка (AST, Tenant PG16/17, quality+REST E2E, required-gate) на точном SHA целевой ветки.
- **Исправление:** подготовлен патч (триггеры push+PR целевой ветки; новая обязательная job; gate) — `docs/coordination/evidence/CORE-180-WORKFLOW-PATCH-AND-BLOCKER-20261228.md`.
- **Регрессионный тест:** сам `required-gate` (требует success всех job) + счётчик маршрутов в tenant-route-guard-inventory.
- **Повторное подтверждение:** ⛔ BLOCKED внешне — GitHub App без `workflows:write` не может применить патч (403 reproducer в evidence-документе). Минимальный шаг владельца: выдать право или применить патч.

### D-2 (High, test-coverage): отсутствие real-HTTP двухтенантной приёмки
- **Root cause:** существующие приёмки: vitest — вызов обработчиков in-process; e2e:api — открытый режим без Tenant; R4/R4b/R5 — security без двух Tenant. Требование задания §5 («реальные HTTP runtime paths + PG16/17») не покрывалось ничем.
- **Воспроизводимость:** инвентарь e2e/ и tests/ на `183c4713` — нет набора с двумя Tenant через TCP (grep X-Workspace/двухтенантные сценарии — пусто).
- **Поверхности:** пробой изоляции типа AUDIT-008 оставался бы невидимым для всех существующих наборов.
- **Исправление:** PR #162 — `web/e2e/tenant-http.check.mjs` + `e2e:tenant-http`: production `next start`, синтетические Tenant A/B (пользователи, workspaces, memberships, mappings, v1-ключи, auth-блок), матрица: вход/switch, cross-tenant CRUD 404, подмена body/query/header/switch, v1-ключи (A/B/default/unbound/rebound), вебхуки (списки изолированы; публичный приём 401/404), отзыв членства → 403 (stale), 12 параллельных A/B (нет утечки async-контекста), рестарт процесса (persistence + изоляция), SQL физическое размещение (workspace_kv/search_docs per workspace_id; sentinel-лиды не в default-пуле — ядро AUDIT-008).
- **Регрессионный тест:** он сам и есть (35+ проверок, JSON-отчёт — артефакт).
- **Повторное подтверждение:** локальный smoke невозможен (нет PG в песочнице агента — по §4.5 всё выполняется на hosted runners); прогон в CI — ⛔ через D-1 (workflow-патч). Синтаксис/линт/typecheck зелёные; прогон на CI раннере невозможен до патча.

### D-3 (Medium, test-coverage): нет регрессионного теста ветки «v1-ключ привязан к default → 403»
- **Root cause:** guardV1 fail-closed ветка (api-keys.ts:113-118) существовала после PR #161, но не имела прямого теста (postgres-tenancy проверял только позитив+B-ключи).
- **Воспроизводимость:** инвентарь тестов на `183c4713`.
- **Исправление/регрессионный тест:** PR #162 — `tests/api-v1.test.ts` новый тест: ключ без привязки → 403; `workspaceId=default` → 403; валидная привязка → 200 (self-check). Пройден локально (7/7) и в CI PR #162 (run 52227696559) и post-merge #2097.

## 2. Проверенные на baseline и подтверждённые как уже закрытые (до миссии, PR #161)

### D-4 (Critical): AUDIT-008 — runtime-пробой межтенантной изоляции (исторический SHA main `a3126226`)
- **Перепроверка кода на `183c4713`:** guardApi ставит ALS до первого await (`enterWorkspaceContext`, auth.ts:439) и мержит durable-результат мутацией того же store (`updateWorkspaceContext`:461) — паттерн, семантически корректный для Node/Next: синхронный префикс guard'а исполняется в execution-контексте caller'а, поэтому оба продолжения (guard после await и обработчик маршрута после `await guardApi`) наследуют store. Старый дефектный паттерн (enterWith ПОСЛЕ await внутри guard'а) мутировал только continuation guard'а, не достигая обработчика — соответствовал описанию аудитора. `withTenantWorkspace`/`withV1` выполняют обработчики целиком в `runWithWorkspace`.
- **Runtime-доказательства на `183c4713`:** postgres-tenancy (W-3.1 negative): подмена cookie чужого workspace → 403; switch-атака → 403; cross-tenant v1 → 403; default-sentinel невидим B-ключу; физическое placement SQL. CI 52222293940 (4/4) на точном SHA.
- **Статус:** CLOSED на кодовом+интеграционном уровне; прямые adversarial HTTP-доказательства — D-2 (прогон ⛔ D-1). Вердикт: не переносится на «production ready» (§4.10).

### D-5 (High): AUDIT-009 — v1 данные в default-пуле
- **Перепроверка:** guardV1 требует явный `workspaceId` ключа, default → 403; withV1 — `runWithWorkspace(wsId)`; собственный юнит-тест guardV1 входит в CI (api-v1.test.ts); новый регрессионный тест D-3.
- **Статус:** CLOSED аналогично D-4.

### D-6 (известный PG17-флейк `postgres-tenancy.test.ts:409`)
- **Перепроверка кода:** фиксированный setTimeout(400) заменён deadline-poll (50мс шаги, flush на каждой итерации, до 5с) — коммиты r20; описан координаторской коррекцией. CI миссии включает полный прогон postgres-tenancy (quality-and-tests job на PG16) — зелёный на всех SHAs миссии.
- **Статус:** CLOSED (миссия не ослабляла тест).

## 3. Зафиксированные, не исправляемые без решения владельца (не угадывать — §4.9)

| ID | Кратко | Доказательство | Требуемое решение |
|---|---|---|---|
| D-7 | Quota-wiring: `assertTenantResourceQuota` не подключён к маршрутам приглашения/лидов | код-инвентарь: вызовов из HTTP-маршрутов нет; только тесты | продуктовое утверждение механики подключения (аудит run-003: «за владельцем») |
| D-8 | AI credits: нет expiry-sweeper/period-reset job; `evaluateAiSettlement` не вызывается из `settleAiUsage` | `saas/ai-credit-runtime.ts` | BL-011: OAD-03/OQ-03-1/OAD-08/OAD-10 |
| D-9 | saas_* без RLS (изоляция app-level) | pg-migrations.ts vs txcore TC-0108 | TC-W4-001/BL-010 boundary (runtime DDL не авторизован) |
| D-10 | AST-аудит описательный (не фейлится на guard-нарушения) | `scripts/core-tenant-ast-audit.mjs` — exit-коды только по компиляции | усиление AST-гейта — опция для владельца |

## 4. Правило реестра
Ни один дефект не закрыт «зелёным CI» автоматически; AUDIT-008/009 имеют отдельные adversarial-доказательства (D-4/D-5 + D-2), CI-покрытие — D-1/D-3. Не ослаблен ни один assertion; skip/only/quarantine/continue-on-error не вводились (grep-проверка миссии по изменённым файлам).
