# CORE — 180-этапная миссия «техническая готовность коммерческого SaaS»: baseline

**Дата:** 2026-12-28
**Репозиторий:** `avsuglobov/Var3-Qwen`
**Роль:** CORE — Architecture, Security, Database, Billing, Entitlements, API, AI Runtime and Operations
**Задание:** `docs/coordination/agent-prompts/CORE-COMMERCIAL-SAAS-TECHNICAL-READINESS-AND-FULL-TESTING-180-STAGES-20261228.md` (ветка `Coordination`, commit `a52ef108`)
**Целевая рабочая ветка:** `core/P0-tenant-isolation-preparation`

## 1. Live-refs, зафиксированные перед работой (stage 2–4)

| Реф | SHA | Время проверки | Проверено напрямую |
|---|---|---|---|
| `core/P0-tenant-isolation-preparation` | `183c471348242412a2cc4e7b6b0aa481be29f7e3` | 2026-12-28 (сессия миссии) | GitHub API + git fetch |
| `main` | `bf9391cc7f2c772fd0f2587098a0793fb3f18394` | там же | GitHub API + git fetch |
| `Coordination` | `a52ef108c0939b047d048e758efdc7eaa08909b2` | там же | GitHub API + git fetch |

- HEAD целевой ветки совпадает с заявленным baseline (merge PR #161); расхождений нет.
- **PR #161** — state `merged` (2026-12-28T04:11:34Z), merged into `core/P0-tenant-isolation-preparation`, merge commit `183c4713` (подтверждено GitHub API: `merged: true`, `base.ref = core/P0-tenant-isolation-preparation`). Изменения: 13 файлов, +1194/−116 — вебхуки Tenant, `guardV1`/`withV1`, `postgres-tenancy.test.ts`, AST-аудит `scripts/core-tenant-ast-audit.mjs`, workflow `core-hosted-e2e.yml`.
- **Post-merge CI run 52222293940** на точном SHA `183c4713…`: `success`, **4/4 jobs** (W-4 entitlement PG17 ✓, PG16 ✓, «Качество, тесты (PostgreSQL), eval:ai, prod-сборка» ✓, e2e-безопасность R4/R4b/R5 ✓). Проверено по GitHub Actions API, а не по заявлению handoff.
- Прочие прогоны на целевой ветке: 52209062366 (`845098c`, success), 52085663422/52085457174 (2026-12-27, success) — исторические, на других SHA, PASS не переносится.

## 2. Состояние смежных PR (stage 5–6)

| PR | Состояние | Вывод |
|---|---|---|
| #161 | merged → `core/P0-tenant-isolation-preparation` | интеграция подтверждена, post-merge CI зелёный на merge SHA |
| #158 | closed, unmerged, draft; base `main` | старые результаты не заменяют проверку текущего SHA |
| #136 | open; audit PR; base `main` @ `a3126226` | внешний audit evidence на историческом SHA; AUDIT-008 (Critical) и AUDIT-009 (High) обязательны к перепроверке на текущем runtime |

## 3. Выводы baseline-анализа (stages 1–9)

Прочитаны как история (не как live state): CORE-END-TO-END-AST-TENANT-SECURITY-REMEDIATION-HANDOFF-20261228 (BLOCKED, ничего не выполнил), COORDINATOR-CORE-LIVE-REVALIDATION-AND-CORRECTION-BASELINE-20261228 (корректива: PG17-флейк теста персистентности), CORE-GITHUB-NATIVE-VERIFICATION-HANDOFF-20261228 (BLOCKED, read-only), прежний 120-этапный промпт, BLOCKERS.md (BL-010/TC-W4-001, BL-011 и др.), AGENT_MANDATORY_GATE.md.

Требования владельца, действующие для миссии (из §3 задания): РФ/СНГ, shared SaaS infrastructure с изоляцией, подписка организации + AI consumption, тарифные уровни кастомизации, Starter ≤ 3 пользователей, CRM-квота на организацию, `plan_quotas`/API volume + rate limits/storage volume + per-file, AI credits с периодическим сбросом и истечением остатка, `data_region` (РФ, расширяемо), RBAC/ABAC atomic permissions, YooKassa — платежи Tenant своим клиентам, без заявлений о 152-ФЗ/54-ФЗ.

### Ключевые технические факты текущего кода (перепроверены чтением на `183c4713`)

- **AUDIT-008 (root cause закрыт в коде, требует runtime-доказательства):** `guardApi` теперь ставит ALS-контекст ДО первого await (`enterWorkspaceContext`, `web/lib/server/auth.ts:439`) и мержит durable-результат мутацией того же store (`updateWorkspaceContext`, :461); `withTenantWorkspace` выполняет обработчик целиком в `runWithWorkspace`. Стек персистентности в `postgres-tenancy.test.ts` (W-3.1 negative, строки 745+) покрывает подделку cookie/switch/v1-ключей **вызовом обработчиков в процессе**, но НЕ через реальный HTTP.
- **AUDIT-009:** `guardV1` отклоняет ключи без привязки к Workspace и с `workspaceId=default` (`web/lib/server/api-keys.ts:113-118`); `withV1` оборачивает обработчик в `runWithWorkspace` привязанного Workspace. Регрессионного юнит-теста на ветку «default-привязка → 403» не было.
- **CI coverage gap (подтверждён):** workflow `core-hosted-e2e.yml` (AST-аудит + Tenant acceptance PG16/17 + full quality + REST E2E + required gate) срабатывал только на push в `core/CORE-GHA-E2E-20261228` и PR в `main` — т.е. самый сильный обязательный acceptance **не выполнялся на целевой CORE-ветке** после переноса интеграции в неё. Это прямое расхождение с §5 задания («Все обязательные CI jobs должны завершиться SUCCESS на точном финальном SHA»).
- **Real-HTTP gap (подтверждён):** ни один существующий набор не проверяет межтенантную изоляцию двух Tenant A/B через настоящий HTTP runtime (`next start`, TCP, cookie/v1-ключи) на PG16/17. Задание §5 требует именно это. e2e:api — открытый режим без Tenant; R4/R4b/R5 — безопасность, но не двухтенантная изоляция.
- **Квоты/entitlement (библиотека без проводки):** `assertTenantResourceQuota` (пользователи/CRM на уровне организации) существует и покрыт тестами, но не подключён к HTTP-маршрутам — вывод аудита run-003 «entitlement-гейты не подключены к data-маршрутам, решения за владельцем» остаётся в силе. Не подключаю самовольно (§4.9 задания): фиксируется как gap/owner-decision.
- **Двойной контроль-плейн:** `app.*` (txcore) и `saas_*` (web) + `commercial.*` (W-4) — архитектурный факт, документируется в architecture map, не «исправляется» без решения владельца.

## 4. Полномочия и границы (stage 10)

Разрешено заданием: изменение кода/миграций/тестов/workflows в CORE scope, commits и PR в `core/P0-tenant-isolation-preparation`, одна временная source-ветка от актуального target. Запрещено: любые изменения `main`, `Coordination`, production deployment, реальные платежи/клиентские данные, SaaS routes, TM, secrets/environments/rulesets, TC-W4-001. Среда исполнения всех проверок — только GitHub Actions hosted runners. **Коллизия задания:** §6.R.171 требует обновить handoff в `Coordination`, но §4.2 запрещает агенту менять `Coordination` — применяется прямой запрет (сильнее); handoff/evidence сохраняются в CORE-ветке в `docs/coordination/evidence/` и `docs/coordination/handoffs/inbox/` (конвенция, использованная PR #161 на этой же ветке).

## 5. Планируемые инжиниринг-изменения первого цикла (stage B–D, N, O, P)

1. `web/e2e/tenant-http.check.mjs` — новый real-HTTP двухтенантный acceptance (синтетические Tenant A/B на живом PG, прод-сборка `next start`): вход/switch, cross-tenant CRUD 404, подмена body/query/header/switch, v1-ключи (привязка/default/чужая/отсутствие), вебхуки, отзыв членства, параллельные A/B, перезапуск процесса, SQL-проверка физического размещения. Закрывает требование «реальные HTTP runtime paths + PG16/17» и даёт прямые adversarial-доказательства для AUDIT-008/009.
2. `.github/workflows/core-hosted-e2e.yml` — триггеры на push в `core/P0-tenant-isolation-preparation` и PR в неё; новая job `http-tenant-acceptance` (matrix PG16/17, прод-сборка, отчёт-артефакт `tenant-http-pg*.json`); `required-gate` включает её как обязательную.
3. `web/tests/api-v1.test.ts` — регрессионный тест: v1-ключ без привязки и с `workspaceId=default` → 403 (регрессия AUDIT-009).
4. `web/package.json` — npm-скрипт `e2e:tenant-http`.

## 6. Известные риски/блокеры на старте

- TC-W4-001 (BL-010) — DDL/TAC runtime provisioning не авторизованы: НЕ применяется; disposable W4-расширения в CI остаются acceptance-only.
- BL-011 — AI credits коммерческая готовность требует решений владельца (OAD-03/OQ-03-1/OAD-08/OAD-10).
- Отсутствие wiring `assertTenantResourceQuota` в маршруты — gap уровня реализации, требует продуктового решения владельца; зафиксирован, не самовольничается.
- Требование «единый fail-closed контракт» выполнено на уровне guardApi (503 при недоступности resolver, 403 при отсутствии членства/привязки, 401 без сессии) — перепроверяется runtime-набором.

## 7. Начальное состояние рабочей ветки

Временная source-ветка создана от точного `183c4713…` без локальных коммитов сверх перечисленных изменений. Локальная pre-flight-проверка (вне GitHub Actions, только как smoke): `npm run typecheck` — 0 ошибок; `npm run lint` — 0 предупреждений; `tests/api-v1.test.ts` — 7/7; YAML workflow валиден. Все обязательные прогоны выполняются в GitHub Actions — см. итоговые отчёты миссии.
