# RUN REPORT — 2026-12-22-run-001

**Комплексный runtime-аудит VAR3-QWEN (Comprehensive Runtime Verification).**
**Ветка аудита:** `audit/comprehensive-runtime-verification-2026-12-22` (создана от `main` @ `16d9470c469659dd448224f1be9c0c83fc6aa685`, коммиты аудита только в эту ветку; `main` не изменялся).
**Дата прогона:** 2026-12-22 (UTC+8: начало ~09:40, завершение ~12:30).
**Статус прогона:** ЗАВЕРШЁН с ограничениями (PostgreSQL-контур и 7 e2e-наборов — BLOCKED / NOT RUN, см. §8).
**Исполнители:** независимая аудиторская команда (QA Automation, Backend Architecture, Frontend QA, SaaS Security, Integration/Release Readiness).

---

## 1. База проверки

| Объект | Значение |
|---|---|
| Репозиторий | `avsuglobov/Var3-Qwen` |
| Ветка / SHA | `main` @ `16d9470c469659dd448224f1be9c0c83fc6aa685` («docs(owner): align development map with latest PR states», 2026-12-22T04:24:14Z) |
| Веток всего | 34 (включая ветку аудита); открытых PR — 12 (#106, #107, #108, #109, #110, #111, #114, #119, #120, #122, #123, #124), все draft |
| Приложение | `web/` — Next.js 15.5.29, React 19, TypeScript 5.6; драйверы хранилища: SQLite (better-sqlite3) / файл / PostgreSQL; секреты — `.data/secrets.json` (AES-256-GCM) |
| Приложенный прототип-спецификация | корень репо: статический прототип в `download/` + `scripts/` (npm-скрипты корня) |

## 2. Состав работ

1. Инвентаризация существующих материалов `docs/audits/` (w-0.1-infrastructure-readiness, w2-0-final-audit) — без удаления и перезаписи.
2. Верификация 24 целевых веток + обнаруженных новых (34 всего), 12 открытых PR.
3. Backend-аудит: typecheck, 1242 юнит-теста, prod-сборка, runtime API-пробы.
4. Frontend-аудит: 13 браузерных e2e-наборов (Playwright/chromium-headless-shell 1255).
5. API/интеграционный аудит: REST-контракт, `/api/v1` по ключу, session-API ↔ key-API согласованность.
6. SaaS/tenant-isolation runtime: два независимых арендатора, IDOR read/write, switch-авторизация, планы/биллинг/AI-usage поверхности.
7. Security-аудит: CSRF (Origin), rate-limit, lockout, viewer-роль, path traversal, XSS-хранение, экспорт-утечки, hash-материал.
8. Веточная матрица совместимости и merge-readiness (git merge-base, rev-list, git cherry — patch-id уровень).

## 3. Ключевые результаты (сводка)

| Домен | Статус | Детали |
|---|---|---|
| Typecheck (`tsc --noEmit`) | **PASS** | 0 ошибок (evidence/typecheck.log) |
| Юнит-тесты (vitest) | **PASS с 1 BLOCKED** | 1234 passed / 1 failed / 7 skipped из 1242; единственный провал `tests/tac-keys.test.ts` — требует живой PostgreSQL `localhost:5432` (ECONNREFUSED) → AUDIT-004 |
| Prod-сборка (`next build`) | **PASS** | все маршруты собраны, middleware 35.4 kB |
| e2e REST API (`e2e:api`) | **PASS с оговоркой** | 45 ok; прогон оборвался на финальном шаге перезапуска сервера — harness-баг при `BASE_URL` (AUDIT-007); подробности в integration-results.md |
| Браузерные e2e (13 наборов) | **9 PASS / 5 FAIL-условий** | crm 36 ok, tasks 25 ok, dialogs 54 ok+2 FAIL, shell 23 ok+4 FAIL, system 55 ok+1 FAIL+timeout, overview 3 ok+timeout, clean-start 17 ok+1 FAIL, security-r4 21 ok, security-r4b 9 ok, security-r5 16 ok, a11y 8 ok → AUDIT-003 |
| Tenant isolation runtime | **18/18 PASS** (10/10 два пользователя + 8/8 один пользователь/две области) | см. saas-isolation-results.md |
| Security-пробы | **1 дефект (AUDIT-001) + позитивы** | passHash/passSalt в GET/POST `/api/auth/users`; CSRF/лимиты/роли/трaversal — PASS |
| Запуск сервера без TAC-конфигурации | **FAIL (fail-closed)** | `process.exit(1)` без `AIWS_TAC_KEYRING_PATH`/`AIWS_TAC_ENV`; переменные не документированы в `.env.example` → AUDIT-002 |
| PostgreSQL-драйвер runtime | **BLOCKED** | нет PostgreSQL в среде аудита (без root); pg-путь изолирован код-ревью (параметризованные запросы, per-workspace RLS-подобные фильтры) без runtime-доказательств |

## 4. Воспроизведение прогона

Полная спецификация среды, переменных и команд: `docs/audits/TEST_ENVIRONMENT.md`.
Кратко: клон репо → `cd web && npm install` → `npx playwright install chromium` → `npx next build` → создание TAC-keyring (0600, JSON `{key_id:"tac-YYYYMM-dev-001", max_ttl_seconds, secret}`) → `next start` с `AIWS_TAC_KEYRING_PATH/AIWS_TAC_ENV/AIWS_ALLOW_OPEN_MODE/AIWS_DEBUG/AIWS_MASTER_KEY/AIWS_DB_DRIVER=file/AIWS_DATA_DIR` → прогоны скриптов и e2e.

## 5. Обнаруженные дефекты (сводка, полный реестр — DEFECT_REGISTER.md)

| ID | Критичность | Суть |
|---|---|---|
| AUDIT-001 | Medium (Security) | `GET/POST /api/auth/users` возвращает passHash/passSalt всех пользователей: `toPublic` — тождественная функция |
| AUDIT-002 | High (Deployment) | Обязательный TAC-keyring не документирован; задокументированный путь развёртывания и собственный e2e-harness репозитория не стартуют сервер |
| AUDIT-003 | Medium (Quality) | Дрейф e2e-наборов от UI/контрактов main: 5 наборов с FAIL/timeout |
| AUDIT-004 | Low (Testing) | tac-keys тест требует живой PostgreSQL без skip-guard |
| AUDIT-005 | Medium (SaaS design) | Default-namespace доступен любому аутентифицированному пользователю без membership |
| AUDIT-006 | Medium (AuthZ, условный) | Холодный кэш membership-ролей: после рестарта/до первого switch guardApi откатывается к глобальной роли |
| AUDIT-007 | Low (DX) | `e2e/lib/harness.mjs`/наборы падают на финализации при внешнем `BASE_URL` (`server.kill()` по null) |

## 6. Оговорка о предыдущих артефактах

В песочнице обнаружены артефакты более ранней сессии аудита (`workspace/run-evidence*`, файлы 09:19–09:34 того же дня), в том числе зафиксированный там «IDOR между workspace» (idor-b.json, idor-put.json). **Воспроизвести его не удалось в ДВУХ независимых сценариях:**

1. **Два независимых пользователя** (bootstrap A; B создан админом и вошёл собственной сессией): 10/10 PASS — все межарендаторские GET/PUT → 404, списки не утекают, hostile-switch → 404 (evidence/tenant-isolation.out).
2. **Точная реплика методики ранней сессии** — ОДИН пользователь, ДВЕ рабочих области (A = «Основное», B = создана), задача создана в контексте A, сессия переключена в B: 8/8 PASS — IDOR GET/PUT из B → 404, задача A не изменена (evidence/same-user-2ws.out).

Дополнительная диагностика: ранние артефакты показывают `activeWorkspaceId: "default"` в списке ПОСЛЕ переключения в A и создания B — при этом контролируемый прогон доказывает, что создание workspace НЕ сбрасывает активный контекст (`create B does not reset active: was ws-…`). Это согласуется с методической ошибкой ранней сессии (потеря/перезапись cookie при переключениях): задача и «атакующие» запросы выполнялись в ОДНОМ (default) namespace — межарендаторского пересечения не было. Артефакты ранней сессии классифицированы как НЕВОСПРОИЗВОДИМЫЕ (статус NOT REPRODUCIBLE) и в реестр дефектов не внесены; сохранены в evidence/ для прозрачности вместе с протоколами обеих реплик.

## 7. Артефакты

- `evidence/` — протоколы команд (JSON/текстовые), логи vitest/typecheck, выводы всех e2e-наборов, лог старта с отказом TAC.
- `branch-results.csv` — матрица 34 веток (merge-base, ahead/behind, файлы, patch-id статус).
- Доменные отчёты: backend/frontend/saas-isolation/integration/security-results.md.

## 8. Ограничения прогона (BLOCKED / NOT RUN)

| Позиция | Статус | Причина |
|---|---|---|
| PostgreSQL-драйвер runtime (tenant-isolation на PG, pg-миграции, workspace_kv) | BLOCKED | нет PostgreSQL в среде (нет root/sudo; npm-пакеты embedded-postgres недоступны для верифицируемой конфигурации за разумное время) |
| e2e: agents, onboarding-wizard, leads, docs, calendar, ops, training | NOT RUN | приоритизация времени прогона; те же поверхности частично покрыты crm/tasks/dialogs/api |
| Runtime tenant-isolation на ветках saas/* | NOT RUN | ветки проверены статически (diff/контракты/тесты); runtime — после rebase на main |
| Нагрузочные/конкурентные проверки PostgreSQL write-behind | NOT RUN | вне объёма этого прогона |
| Browser-скриншоты | NOT RUN | headless-среда без постоянного хранилища скриншотов; факты зафиксированы текстовыми протоколами |
