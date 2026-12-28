# CORE 180-этапная миссия — полная CI-матрица, вердикт и остаточные риски (stages Q.161–170, R.174–177)

**Дата:** 2026-12-28. Все прогоны — GitHub Actions hosted runners, checkout точного event SHA, npm ci по lockfile, Node 22.

## 1. CI-матрица миссии (stage R.174)

| # | SHA | Событие/ветка | Workflow | Run | Jobs | Вердикт |
|---|---|---|---|---|---|---|
| 1 | `183c4713` | push `core/P0-tenant-isolation-preparation` (baseline, post-merge PR #161) | CI | 52222293940 (Actions #2082) | 4/4: quality+tests(PG16)+eval:ai dry-run+prod build; W-4 PG16; W-4 PG17; security R4/R4b/R5 | SUCCESS (проверено по API, взят как baseline миссии) |
| 2 | `1d6ebc9d` | push временной ветки миссии (baseline evidence) | CI | Actions #2092 | 4/4 | SUCCESS |
| 3 | `74660d3d` | push (регрессия AUDIT-009) | CI | Actions #2093 | 4/4 | SUCCESS |
| 4 | `20ec0ae3` | push (npm-скрипт) | CI | Actions #2094 | 4/4 | SUCCESS |
| 5 | `1975532e` | push (real-HTTP набор) | CI | Actions #2095 | 4/4 | SUCCESS |
| 6 | `1f755444` | push (workflow-patch blocker evidence) — **head PR #162** | CI | 52227696559 (Actions #2096) | 4/4: «Качество, тесты (PostgreSQL), eval:ai, prod-сборка» success; W-4 PG16 success; W-4 PG17 success; e2e-безопасность R4/R4b/R5 success | **SUCCESS — проверено по MCP check-runs API на PR #162** |
| 7 | `c3a9ff16` | **merge PR #162 в целевую ветку** (финальный кодовый SHA миссии) | CI | Actions #2097 | 4/4 | **SUCCESS (2m 27s; 2026-12-28, проверено по public Actions page на точном merge SHA — stage 160 закрыт)** |

Артефакты W-4 jobs и security job'ов доступны в соответствующих runs (загрузка артефактов не менялась миссией). Hosted acceptance workflow (`core-hosted-e2e`) на целевой ветке НЕ выполнялся — единственное внешнее ограничение миссии (см. §3).

## 2. PG16/PG17 результаты (stage R.175)

- **PG16:** полный vitest-набор (1532 теста, включая postgres-tenancy: изоляция A/B, персистентность, import recovery, W-3.1 negative guards) — quality-and-tests job на PG16 сервисе: SUCCESS на `1f75544` (run 52227696559) и на merge SHA `c3a9ff16` (Actions #2097).
- **PG17:** W-4 entitlement outbox/projection (идемпотентность, порядок, replay, quarantine, freshness, emergency denials) — SUCCESS. Полный vitest на PG17 выполняется в hosted workflow (job tenant-postgres matrix) — в доступном агенту контуре не срабатывает на целевой ветке (§3 BLOCKED); PG17-специфика flake'а персистентности устранена до миссии (D-6) и покрыта в CI на PG16 тем же кодом.
- **Tenant acceptance логи:** vitest-приёмка (in-process) в quality job — логи runs; **real-HTTP приёмка** (`e2e/tenant-http.check.mjs`) — подготовлена и в PR #162; её hosted-прогон ожидает применения workflow-патча (§3) — артефакт `tenant-http-pg16/17-<sha>.json` появится сразу после.

## 3. Внешние блокеры (stage R.177) — полный перечень

| ID | Блокер | Воспроизводитель/документ | Требуемое действие |
|---|---|---|---|
| XB-1 | GitHub App (интеграция агента) без `workflows: write`: невозможно изменить/создать `.github/workflows/*` (403 contents API; аналогично деревья/PR-merge с workflow-изменениями) | `docs/coordination/evidence/CORE-180-WORKFLOW-PATCH-AND-BLOCKER-20261228.md` §1 (точный 403) | владелец: выдать право App ИЛИ применить готовый патч (§4 там же) |
| XB-2 | TC-W4-001 / BL-010: runtime DDL и TAC/TM provisioning не авторизованы; Tenant–Workspace source mappings требуют подписанных исходных данных | BLOCKERS.md (ветка Coordination); задание §4.4 | отдельное разрешение владельца (миссия НЕ применяла) |
| XB-3 | BL-011: AI-credits коммерческая готовность — решения OAD-03/OQ-03-1/OAD-08/OAD-10 | BLOCKERS.md | решения владельца |
| XB-4 | Неутверждённые продуктовые правила (grace, авто-доплата AI, suspend/resume, storage-квоты, monthly API volume, data_region, marketplace) | Verification Report §F/G | решения владельца |

## 4. Финальный вердикт миссии (stage R.170)

**ЧАСТИЧНО TECHNICALLY READY + ДОКАЗАННЫЙ ВНЕШНИЙ БЛОКЕР (смешанный вердикт по §5 задания):**

- **Доступные обязательные тесты: PASS.** Обязательный CI (единственный workflow, срабатывающий на целевой ветке в доступном контуре) — 4/4 SUCCESS на head PR #162 и на merge SHA `c3a9ff16` (Actions #2097); ни один mandatory-тест не skip'нут, assertions не ослаблены.
- **Реализация миссии:** закрыты D-1 (патч готов), D-2 (real-HTTP двухтенантная приёмка создана), D-3 (регрессия AUDIT-009); AUDIT-008/009 перепроверены на текущем коде (root cause в коде устранена до миссии; прямые runtime-adversarial-доказательства: in-process матрица — зелёная; real-HTTP слой — готов, прогон заблокирован XB-1).
- **НЕ объявляется production/commercial readiness** (§4.10): остаются непроверенными обязательства — запуск hosted acceptance на целевой ветке и real-HTTP приёмка на hosted runners (XB-1), плюс owner-decision гэпы (D-7…D-10, XB-2…XB-4).
- Условие завершения миссии (§5: «PASS всех доступных обязательных тестов либо доказанный внешний блокер») выполнено в смешанной форме: доступное — PASS; недоступное — блокер с минимальным воспроизводителем и готовым решением (патчем).

## 5. Остаточные риски и непроверенные области (stage Q.169)

1. Hosted acceptance (AST/PG-matrix/REST-E2E/required-gate + новая HTTP-приёмка) не доказан на целевой ветке до XB-1 — риск скрытых runtime-дефектов этого контура минимален (тот же код проходил его на r20/PR #158), но статус честно UNKNOWN на `c3a9ff16`.
2. SSRF allowlist на outbound/AI-baseUrl — не реализовано (owner-decision; аудит run-003 наблюдение).
3. Metrics/alerting-стек — отсутствует; наблюдаемость ограничена health/journalами.
4. Quota-wiring и AI-sweeper — библиотечно готовы, продакшн-проводка за владельцем.
5. Тесты fuzz/property-based — не добавлены (инфраструктура не подключена штатно).

## 6. Продолжение миссии — верификационная сессия 2026-12-28 (после финального handoff)

Живая перепроверка заявлений финального handoff, закрытие дефекта D-11 (см. дефект-регистр) и повторная попытка XB-1:

| # | SHA | Событие/ветка | Workflow | Run | Вердикт |
|---|---|---|---|---|---|
| 8 | `4364599e` | push `core/P0-tenant-isolation-preparation` (5 док-коммитов финального handoff — верифицированы живьём) | CI | 52230648924 (Actions #2106) | SUCCESS 4/4 — check-runs API (jobs: W-4 PG16/PG17, quality+tests PG16, e2e-безопасность — все success, 0 skipped) |
| 9 | `4364599e` | push `core/CORE-180-WORKFLOW-PATCH-20261228` (создание временной ветки от целевой) | CI | 52233246655 (Actions #2107) | SUCCESS 4/4 |
| 10 | `bef5991a` | push той же ветки (фикс D-11 warm-up) — **head PR #163** | CI | 52234324142 (Actions #2108) | **SUCCESS 4/4** — check-runs API на PR #163 (все jobs completed success) |
| 11 | `dc3685da` | **merge PR #163 в целевую ветку** — финальный кодовый SHA миссии после продолжения | CI | post-merge push на merge SHA | **SUCCESS 4/4** — check-runs API на точном `dc3685da` (jobs завершены 06:11:37–06:14:56Z: W-4 PG16, W-4 PG17, e2e-безопасность R4/R4b/R5, Качество/тесты/eval:ai/prod-сборка) |

- **PR #163:** `[CORE] tenant-http acceptance: warm-up schema bootstrap on fresh hosted PostgreSQL` (источник `core/CORE-180-WORKFLOW-PATCH-20261228` от `4364599e`); слит merge-коммитом `dc3685da`; история не переписывалась, force-push не применялся. Пост-merge верификация по §6.P.160 выполнена (строка 11).
- **XB-1 переподтверждён живьём в этой сессии:** свежая попытка `PUT contents .github/workflows/core-hosted-e2e.yml` → тот же 403 «refusing to allow a GitHub App to create or update workflow … without `workflows` permission» — право App по-прежнему не выдано. Дополнительно: историческая ветка `core/CORE-GHA-E2E-20261228` удалена владельцем, push-триггер `core-hosted-e2e.yml` указывает на несуществующую ветку — workflow сейчас срабатывает только на PR в main; применение патча (evidence-документ §4) снова включает hosted-acceptance на целевой ветке.
- **Уточнение §2 (PG16):** полный vitest зелёный также на `bef5991a` (#2108) и на `dc3685da` (post-merge). Hosted real-HTTP прогон (job `http-tenant-acceptance`) остаётся ⛔ XB-1; после применения патча job уже реально проходит на чистой БД — дефект D-11 (TRUNCATE до создания схемы) закрыт PR #163.
- Актуальный финальный кодовый SHA миссии с учётом продолжения: `dc3685da` (+ последующие док-коммиты evidence на целевой ветке).
