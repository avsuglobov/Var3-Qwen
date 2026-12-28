# CORE — ФИНАЛЬНЫЙ HANDOFF 180-этапной миссии «техническая готовность коммерческого SaaS и полный переход к тестированию» (2026-12-28)

**Репозиторий:** `avsuglobov/Var3-Qwen`. **Целевая ветка:** `core/P0-tenant-isolation-preparation`.
**Финальный кодовый SHA миссии:** `c3a9ff162c1626465feb91f17a740828306b4803` — merge PR #162 (источник: единственная временная ветка `core/CORE-180-STAGE-MISSION-20261228`, созданная от `183c4713`, история не переписывалась, force-push не применялся).
**Актуальный SHA после сессии продолжения:** `dc3685da` (merge PR #163) + последующие evidence-коммиты — см. раздел «Продолжение миссии» в конце документа.
**Задание:** `docs/coordination/agent-prompts/CORE-COMMERCIAL-SAAS-TECHNICAL-READINESS-AND-FULL-TESTING-180-STAGES-20261228.md` (ветка `Coordination`, SHA `a52ef108`).
**Примечание о месте handoff:** задание (§6.R.171) требует сохранить handoff в `Coordination`, но §4.2 запрещает агенту изменять ветку `Coordination` — применён прямой запрет; handoff и evidence сохранены в CORE-ветке (конвенция PR #161). Владелец/координатор может перенести статус в `Coordination` при ревью.

## Что реализовано (коммиты миссии, все в merge `c3a9ff16`)

1. `web/e2e/tenant-http.check.mjs` (+ `e2e:tenant-http` в package.json) — **новая обязательная real-HTTP двухтенантная приёмка**: production `next start` на живом PostgreSQL, синтетические Tenant A/B (пользователи, workspaces, memberships, approved mappings, v1-ключи, TAC-keyring, auth-блок): вход/switch; cross-tenant CRUD → 404 + целостность данных A; подмена tenant через body/query/header/switch-атаку; v1-ключи (привязка A/B, default → 403, без привязки → 403, чужая → 403 — AUDIT-009 матрица); вебхуки (создание, изолированные списки, публичный приём 401/404); отзыв членства по SQL → 403 stale-session; 12 параллельных A/B-запросов (отсутствие утечки async-контекста); перезапуск процесса (персистентность + изоляция); SQL-проверка физического размещения (`workspace_kv`/`search_docs` per workspace_id; sentinel-лиды не в default-пуле — ядро AUDIT-008). JSON-отчёт для артефакта.
2. `web/tests/api-v1.test.ts` — **регрессионный тест AUDIT-009**: v1-ключ без привязки к Workspace и с `workspaceId=default` → 403; валидная привязка → 200.
3. Evidence-пакет в `docs/coordination/evidence/`: baseline, workflow-патч+блокер, architecture map, requirement traceability matrix, defect register, verification report, CI-matrix+verdict; настоящий handoff — в `docs/coordination/handoffs/inbox/`.
4. Подготовлен (но не применён из-за XB-1) патч `core-hosted-e2e.yml`: триггеры на целевую CORE-ветку, новая обязательная job `http-tenant-acceptance` (PG16/17, prod-build + `npm run e2e:tenant-http`, артефакт-отчёт), расширение `required-gate`.

## Что подтверждено тестами (точные SHA и runs)

- **PR #162 head `1f755444`:** run 52227696559 — **4/4 SUCCESS** (Качество/тесты PG16/eval:ai dry-run/prod-build; W-4 PG16; W-4 PG17; e2e-безопасность R4/R4b/R5) — проверено через API check-runs.
- Промежуточные коммиты миссии: CI Actions #2092–#2096 — все SUCCESS (public Actions page).
- **Merge SHA `c3a9ff16`:** CI Actions **#2097 — SUCCESS (2m 27s), 4/4 jobs, на точном merge SHA** — stage 160 (post-merge проверка) закрыт; подтверждено по public Actions page 2026-12-28.
- Baseline (до миссии): run 52222293940 на `183c4713` — 4/4 SUCCESS (перепроверено агентом напрямую, не перенесено со старых SHA).
- AUDIT-008/009 на текущем коде: root cause устранена в коде (guardApi — ALS до первого await + мутация store; withV1/withTenantWorkspace — runWithWorkspace; v1 default-привязка → 403); in-process adversarial-матрица (postgres-tenancy W-3.1 negative) — зелёная в CI; новая HTTP-матрица — в коде миссии, hosted-прогон — см. блокеры.

## Что осталось заблокированным (внешние блокеры, каждый с воспроизводителем)

- **XB-1 (главный):** GitHub App без права `workflows: write` → 403 на изменение `.github/workflows/core-hosted-e2e.yml`. Готовый патч: `docs/coordination/evidence/CORE-180-WORKFLOW-PATCH-AND-BLOCKER-20261228.md` (два варианта применения). До применения не выполняются на целевой ветке: hosted acceptance (AST/PG-matrix/REST-E2E/required-gate) и новый real-HTTP прогон (артефакт `tenant-http-pg16/17-<sha>.json`).
- XB-2: TC-W4-001/BL-010 boundary (runtime DDL/TAC-TM provisioning, Tenant–Workspace mappings) — не применялись.
- XB-3: BL-011 AI-credits решения (OAD-03/OQ-03-1/OAD-08/OAD-10).
- XB-4: неутверждённые правила (grace, авто-доплата, suspend/resume, storage-квоты, monthly API volume, data_region, marketplace) — не реализовывались.

## Вердикт

**TECHNICALLY READY FOR PRE-PRODUCTION TESTING — УСЛОВНО:** все доступные обязательные тесты PASS (4/4 на точных SHA миссии); для полного закрытия §5-критерия остаётся ЕДИНСТВЕННЫЙ внешний шаг — применение workflow-патча владельцем (XB-1) и прогон hosted acceptance + real-HTTP приёмки на точном финальном SHA. Коммерческая/production readiness НЕ объявляется (§4.10). Детальный вердикт и риски: `CORE-180-CI-MATRIX-AND-VERDICT-20261228.md`.

## Следующий тестовый пакет (stage R.178 — test-entry plan)

1. **Владелец применяет патч** XB-1 (Settings → Applications → выдать `workflows: write` App; или ручное применение diff из evidence-документа).
2. Push (или re-run) на `core/P0-tenant-isolation-preparation` → ожидание: workflow «CORE hosted end-to-end» — jobs ast-audit, tenant-postgres (PG16, PG17), full-quality, **http-tenant-acceptance (PG16, PG17)**, required-gate — все SUCCESS; артефакты: `core-ast-<sha>`, `tenant-vitest-pg16/17-<sha>.xml`, `tenant-http-pg16/17-<sha>.json` (все `checks: ok`).
3. При провале http-tenant-acceptance — читать JSON-отчёт артефакта (поле `failures`/`fatal`) и лог job'а; чинить по reproducer'у (набор самодостаточен: фикстуры создаёт сам, включая схему — фаза разогрева D-11; порт 3141, БД disposable).
4. Затем — следующий этап (pre-production): TC-W4-001 mapping-аппрувалы (XB-2), AI-credits политики (XB-3), SSRF allowlist и metrics/alerting — по решениям владельца.

## Короткая команда (stage 180)

**Готово:** real-HTTP двухтенантная приёмка (код+скрипт, включая самобутстрап схемы) и регрессия AUDIT-009 — в целевой ветке; все доступные обязательные CI — 4/4 SUCCESS на точных SHA; полный evidence-пакет миссии (8 документов) в репозитории; workflow-патч подготовлен.
**Не готово:** применение workflow-патча и прогон hosted acceptance + real-HTTP приёмки на hosted runners (XB-1 — внешний блокер, два варианта устранения за владельцем); owner-decision гэпы D-7…D-10/XB-2…XB-4.
**Тесты выполнены:** CI 4/4 (baseline `183c4713` #52222293940; PR #162 `1f755444` #52227696559; merge `c3a9ff16` Actions #2097; промежуточные #2092–#2096) — все SUCCESS; vitest-матрица изоляции in-process зелёная; регрессия AUDIT-009 зелёная.
**Следующий тестовый пакет:** «CORE hosted end-to-end» на целевой ветке после применения патча XB-1 → http-tenant-acceptance PG16/17 (артефакт tenant-http-pg*.json со всеми checks: ok).

---

## Продолжение миссии — верификационная сессия 2026-12-28 (после этого handoff)

1. **Живая перепроверка всех ключевых заявлений:** финальный кодовый SHA на момент старта сессии — `4364599e` (5 док-коммитов handoff/evidence поверх `c3a9ff16`): CI run 52230648924 (Actions #2106) — **4/4 SUCCESS**, перепроверено напрямую через check-runs API (ни один job не skipped). Состояния PR подтверждены: #161 merged в целевую ветку; #158 closed-unmerged (draft); #136 открытый audit PR; #162 merged (Actions #2096/#2097 перепроверены).
2. **Найден и закрыт латентный дефект D-11 (PR #163):** реальная HTTP приёмка упала бы на чистой БД нового job'а — фаза 0 делала `TRUNCATE` до создания схемы, а схему (базовые + saas_* таблицы) создаёт приложение при первом старте postgres-драйвера (`web/lib/server/storage/pg-migrations.ts`). Фикс: фаза −1 «разогрев» — старт production-сервера, опрос каталога PG (`to_regclass`) до появления таблиц, стоп, затем фикстуры. Источник: временная ветка `core/CORE-180-WORKFLOW-PATCH-20261228` от `4364599e`; **merge `dc3685da`**; CI: head `bef5991a` (Actions #2108, 4/4) и post-merge на точном `dc3685da` (**4/4 SUCCESS**, jobs завершены 06:11:37–06:14:56Z) — stage 160 закрыт и для PR #163.
3. **XB-1 переподтверждён живьём:** свежая попытка PUT contents workflow-файла этой сессией — идентичный 403 «…without `workflows` permission»; право App не выдано. Дополнительно: историческая ветка-триггер `core/CORE-GHA-E2E-20261228` удалена владельцем — push-триггер `core-hosted-e2e.yml` указывает на несуществующую ветку (workflow срабатывает только на PR в main). Применение патча из evidence-документа (§4 там) — по-прежнему единственный шаг владельца; после него job `http-tenant-acceptance` уже реально проходит на чистой БД (D-11 закрыт).
4. **Evidence обновлены:** CI-матрица §6 (runs #2106–#2108 + post-merge `dc3685da`), дефект-регистр D-11, блокер-документ §8. Актуальный кодовый SHA миссии: `dc3685da` (+ evidence-коммиты поверх).
5. Вердикт не изменился: **TECHNICALLY READY FOR PRE-PRODUCTION TESTING — УСЛОВНО** (XB-1 — единственный оставшийся внешний шаг для полного закрытия §5).
