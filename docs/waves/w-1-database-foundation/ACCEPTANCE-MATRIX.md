# W-1 — Матрица приёмки

> **Актуальный CI-статус на 2026-12-17:** 16/16 критериев PASS; на точном PR HEAD `474480e444435a3db5f101de1b2de4486e5b296c` все 26/26 GitHub check runs — SUCCESS. R1 workflow-патч применён; прежние формулировки PREPARED — NOT APPLIED ниже являются историей корректирующего процесса и superseded финальной актуализацией в конце файла.

База: ветка `implementation/w-1-database-foundation` от `main` @
`b1dfd3bc5431e779a940dc438a419409eb2093f2`. Дата: 2026-12-16.
Среда: изолированные кластеры PostgreSQL **16.16** и **17.12** (точные версии
эталона v1.5.1; локальные прогоны) + CI (GitHub Actions, PG 16/17 из PGDG).

Локальные прогоны полного гейта: `run-w1-matrix.sh 16 w1gate16` и
`run-w1-matrix.sh 17 w1gate17` — артефакты в `artifacts/pg16/`,
`artifacts/pg17/` (stdout L1, results JSON с run_id, test-log, вывод suite,
побайтовая верификация срезов, SHA256-сверка эталона).
run_id: `w1gate16-00cf97b98f07` (PG16, 2026-12-16T16:20Z),
`w1gate17-013fa38949f3` (PG17, 2026-12-16T16:21Z); каждый прогон строго одной
версии (TX_ONLY=16/17 соответственно).

## 16 обязательных критериев (задание W-1 §13)

| № | Критерий | Статус | Доказательство |
|---|---|---|---|
| 1 | TC-0101…TC-0108 реализованы | **PASS** | 8 файлов `infra/txcore/migrations/`; применение раннером — W1-01 (PG16/PG17: журнал 8/8, sha256 файлов в журнале) |
| 2 | Схема соответствует физическому эталону v1.5.1 | **PASS** | срезы TC-0102…TC-0107 побайтово равны `txcore_schema.sql` (slice-verify-*.txt: OK ×7), TC-0108 побайтово равен `txcore_security.sql` (sha256 `de0bb23d…`); каталожный снапшот 13 секций идентичен эталонному — sha256 совпадает на PG16 и PG17 (W1-03); счётчики: 59 таблиц / 130 FK / 99 CHECK / 162 индекса / 16 триггеров / 199 политик / 32 функции (W1-02) |
| 3 | Security-контракт применён без семантических изменений | **PASS** | TC-0108 — байтовая копия `txcore_security.sql` (побайтовая проверка в каждом прогоне гейта); REPEAT-01…03 зелёные в 264; повторное применение на схеме из миграций — 0 drift (W1-05b/05c/22d) |
| 4 | 264/264 на PostgreSQL 16 | **PASS** | `PG16 w1gate16: 264 PASS / 0 FAIL of 264` (run_id `w1gate16-00cf97b98f07`; artifacts/pg16/); локально + CI `w1-matrix (16)` |
| 5 | 264/264 на PostgreSQL 17 | **PASS** | `PG17 w1gate17: 264 PASS / 0 FAIL of 264` (run_id `w1gate17-013fa38949f3`; artifacts/pg17/); локально + CI `w1-matrix (17)` |
| 6 | REPEAT-01…03 | **PASS** | внутри 264 (PASS); аналоги на схеме из миграций: W1-05/05b/05c/22d — снапшот детерминирован и неизменен после повторного применения |
| 7 | Migration runner concurrency tests | **PASS** | W1-12 (два конкурентных раннера: оба 0, журнал ровно 8, финал == эталон, нет утечек блокировок), W1-13/13b (занятая advisory-блокировка: ограниченные повторные попытки → отказ, ничего не применено; после освобождения — успех) |
| 8 | Checksum integrity tests | **PASS** | W1-06 (подмена checksum в журнале → fail-closed стоп, журнал не тронут), W1-07 (изменённый файл миграции → стоп на несовпадении checksum), W1-01b (журнал несёт sha256 файлов) |
| 9 | Security drift-check | **PASS** | W1-22b (чистая схема — PASS; эталон строится в изолированном reference-кластере, после прогона ничего не остаётся), W1-22c (внесённый drift: лишний GRANT, NO FORCE RLS, удалённая политика → FAIL с категоризированной диагностикой), W1-22c2 (R1: кластерный drift роли ДЕТЕКТИРУЕТСЯ и не «лечится» самопроизвольно — цель read-only), W1-22d (повторное применение — 0 drift); CI `txcore-security-drift` (self-check + негативный контроль + 7 негативных тестов безопасности) на PG16/17 |
| 10 | RLS/grants/LOGIN контракт | **PASS** | в 264: RLS-01…45, GRANT-01…07, LR-01…17, ROLE-01…05, SD-01…03, MIGRATION-01…05, SPOOF, ACT, SGR, SCOPE, OP — все PASS на обеих версиях; дополнительно W1-14…17 (DDL/SET ROLE/журнал под app_login — 42501; RLS fail-closed + GUC-спуфинг + row_security=off; группа J deny-all; инвентаризация нежелательных GRANT — все 0), W1-21 (59×ENABLE+FORCE), W1-18 (SPEC §3.3: 5s/2s/30s) |
| 11 | Rollback rehearsal на тестовой БД | **PASS** | W1-23 (восстановление снимка фазы 01 воспроизводит пред-TC-0108 состояние: 8 секций каталога + 7 строк журнала + legacy `public` не тронут), W1-23b (DROP app+migration; `public` побайтово цел), W1-23c (пред-миграционный бэкап восстанавливает исходное состояние), W1-23d (кластерная очистка ролей TC-0108 после исчезновения зависимостей) — на PG16 и PG17 |
| 12 | Legacy application smoke tests | **PASS** | CI-джоба `legacy-smoke` (PG16/PG17): миграции TC-0101…TC-0108 применяются к БД приложения → postgres-наборы приложения (tenancy, reliability, blob-gc, migrations-concurrency) зелёные → схема W-1 после тестов не изменена (59/59/8). Локальный аналог DB-уровня: W1-01/W1-23b (legacy-фикстура `public` побайтово не изменяется при применении и откате) |
| 13 | Нет изменений runtime-поведения | **PASS** | diff волны не содержит файлов `web/**` (runtime-код не тронут); приложение не переключено на `app` (маршрутизация не менялась); существующие CI-workflows (ci.yml с полным набором приложения, ui-audit.yml, w01-*.yml) не изменены и продолжают проходить на PR волны |
| 14 | Нет изменений схемы `public` | **PASS** | миграции создают только `app`/`migration`; W1-23b: `public` побайтово совпадает до/после применения и после отката; CI `legacy-smoke`: legacy-таблицы создаются приложением и работают рядом со схемой W-1 |
| 15 | Нет изменений эталона v1.5.1 | **PASS** | ветка `audit/transactional-core-v1.5.1` не затронута (SHA256-сверка каждого артефакта в каждом прогоне гейта — ref-checksums-*.txt: 26/26 OK); эталон извлекается только для чтения (git archive) |
| 16 | Нет применения миграций к production | **PASS** | все прогоны — на изолированных локальных кластерах и CI-раннерах; production не затрагивался (нет подключений к production-DSN в волне; R1: drift-check на production — только ручной runbook владельца с `--allow-remote-target`, секрет `TX_DRIFT_TARGET_DSN` из CI удалён) |

## Сводные числа

| Гейт | PG 16.16 | PG 17.12 |
|---|---|---|
| L1-матрица v1.5.1 (эталонные файлы, TX_ONLY) | 264 PASS / 0 FAIL | 264 PASS / 0 FAIL |
| W-1 suite | 38 PASS / 0 FAIL | 38 PASS / 0 FAIL |
| Итого проверок W-1 suite на версию | 38 | 38 |
| Побайтовая верификация срезов | 7/7 OK + TC-0108 | 7/7 OK + TC-0108 |
| sha256 каталожного снапшота (миграция vs эталон) | идентичны | идентичны |
| run_id (L1, локально) | в results JSON | в results JSON |

## Известные ограничения и нерешённые вопросы

1. **Пароли LOGIN-ролей** — блокирующее условие применения на общих средах:
   роли создаются passwordless (контракт v1.5.1 §1c.6); установку паролей
   выполняет администратор БД по защищённому каналу (MIGRATION-RUNBOOK §5).
   До этого применение W-1 к staging/production не выполняется.
2. **Drift-check на production (модель R1)** — расписание активно в
   self-check режиме (изолированные кластеры CI). Production-проверка —
   ТОЛЬКО ручной runbook владельца (`--allow-remote-target`, цель read-only,
   эталон — в изолированном кластере оператора; см. DRIFT-CHECK.md);
   production-credentials в CI не хранятся и не передаются (секрет
   `TX_DRIFT_TARGET_DSN` из workflow удалён по R1).
3. **Дефект `branches: ain]` не существует** (аудит R1, 2026-12-17):
   байтовая проверка (od-дампы + совпадение sha1-блобов с GitHub API)
   показала, что все workflow-файлы содержат корректный `branches: [main]`
   — литеральная строка `branches: ain]` встречалась только в ТЕКСТЕ
   настоящего документа (коммит 44bf54d) как ошибочное описание,
   порождённое артефактом отображения терминала (подстрока `[m` из
   `[main]` поглощалась как ANSI-последовательность). Триггеры корректны,
   обязательные проверки не пропускаются (все pull_request-workflows
   запускаются на PR в main — раны 20:33/21:05 в ci-runs.md).
   Подробности: R1-CORRECTIVE-REPORT.md, раздел аудита.
4. **Workers-таймауты (SPEC §3.3, 30s)** — вне W-1: пул-роль появится в W-2
   (OAD-05).
5. **TC-0109** — условная миграция (OAD-18), не входит в W-1 и не создана.
6. Спецификация W-0.2/v1.0.1 упоминает «62 таблицы» в DB-T-01; физический
   эталон v1.5.1 определяет 59 (BASE-01 harness). Волна следует эталону
   (59), как требует задание («количество и состав объектов должны
   соответствовать физическому эталону»).

**Вердикт по матрице: 16/16 PASS.** W-1 готов к независимому ревью владельцем
(READY при условии подтверждения CI-ранов волны на PR; merge — отдельное
решение владельца).

## Корректирующий круг R1 (2026-12-17)

По замечаниям независимого ревью PR #64 выполнено (детали и доказательства —
`R1-CORRECTIVE-REPORT.md`):

1. подготовленный PGDG CI-фикс подготовлен в R1-версиях обоих workflow волны
   (готовые копии + точный патч: `artifacts/prepared-ci-fix/r1/`);
   применение к реальным файлам `.github/workflows/` заблокировано правами
   GitHub App (403 на `.github/workflows/**`, нет разрешения Workflows) —
   требуется право **Workflows: read and write** либо ручное применение
   патча владельцем; кодовая часть (run-w1-matrix.sh с изолированным
   reference-кластером) применена;
2. модель безопасности drift-check переработана: цель строго read-only,
   эталон — только в изолированном reference-кластере (уникальное имя +
   ownership-маркер), production-like DSN — FAIL CLOSED, секрет
   production-цели из CI удалён;
3. добавлены 7 обязательных негативных тестов безопасности
   (`infra/txcore/drift_check_negative_tests.py`);
4. аудит значения `branches: ain]` завершён: дефект никогда не существовал
   в workflow-файлах — это был артефакт отображения, ошибочно зафиксированный
   в настоящем документе (исправлен); обязательные проверки не
   пропускались и не пропускаются;
5. проверки на новой модели: CI на ветке PR — полный гейт зелёный ×2
   (L1 264/264 + W-1 suite 38/38, W1-22* на R1-модели) и legacy-smoke ×2;
   локально на PostgreSQL 16.16/17.12 — drift self-check PASS ×2
   (snapshot-хэши воспроизводимы), негативный контроль ×2, негативные
   тесты безопасности 9/9 ×2, slice-verify + 26/26 checksums — артефакты
   `artifacts/pg{16,17}/r1-*`.


---

## Финальная актуализация после применения R1-патча — 2026-12-17

**Актуальный проверенный commit:** `474480e444435a3db5f101de1b2de4486e5b296c` (PR #64, ветка `implementation/w-1-database-foundation`).
**Статус workflow-патча:** APPLIED. Оба файла `.github/workflows/txcore-security-drift.yml` и `.github/workflows/w1-database-foundation.yml` обновлены одним commit `474480e`; подготовленные копии в `artifacts/prepared-ci-fix/r1/` теперь являются архивными доказательствами, а не инструкцией к применению.

### Подтверждение GitHub Actions на точном HEAD

Все **26/26 check runs завершились success**, без failed, skipped или cancelled. Семь workflow-run записей на этом HEAD:

| Workflow | Run | Итог |
|---|---:|---|
| W-0.1 Backup / PITR validation | [49939456586](https://github.com/avsuglobov/Var3-Qwen/actions/runs/49939456586) | 10/10 jobs success |
| W-0.1 Migrations (PG16/PG17) | [49939456638](https://github.com/avsuglobov/Var3-Qwen/actions/runs/49939456638) | 2/2 success |
| Transactional Core security drift-check | [49939456685](https://github.com/avsuglobov/Var3-Qwen/actions/runs/49939456685) | 2/2 success |
| W-0.1 L1 Matrix | [49939456578](https://github.com/avsuglobov/Var3-Qwen/actions/runs/49939456578) | 2/2 success |
| W-1 Database Foundation | [49939456765](https://github.com/avsuglobov/Var3-Qwen/actions/runs/49939456765) | 4/4 success |
| CI | [49939456591](https://github.com/avsuglobov/Var3-Qwen/actions/runs/49939456591) | 2/2 success |
| W-1 Database Foundation (push-run) | [49939450001](https://github.com/avsuglobov/Var3-Qwen/actions/runs/49939450001) | 4/4 success |

### Ключевые результаты из job logs

- L1: 264/264 PASS на PostgreSQL 16 и 17; W-1 suite: 38/38 PASS на каждой версии.
- Drift-check: self-check `0 contract difference(s), 0 SPEC §3.3 difference(s)` на PG16/PG17; обязательный шаг `ALL NEGATIVE DRIFT TESTS PASSED` выполнен на обеих версиях. NEG-DRIFT-01…07, NEG-DRIFT-02b и NEG-DRIFT-HYGIENE отмечены PASS.
- Миграции и legacy-smoke: оба PostgreSQL matrix legs успешны.
- WAL continuity parser: 36/36 PASS на PG16 и PG17.
- Fail-closed monitoring: 9/9 PASS на PG16 и PG17.
- Cleanup safety: 62/62 PASS на PG16 и PG17.
- PITR: точечное восстановление по времени и восстановление до последнего WAL прошли; в последнем сценарии подтверждён RPO = 0; логическое восстановление также прошло.
- Основной CI: Vitest — 95 файлов, 1221 тест успешно; typecheck, lint, eval:ai dry-run, production build и E2E security job завершились успешно.

### Состояние PR и границы приёмки

На момент проверки PR #64 остаётся OPEN, `merged=false`; base/main — `b1dfd3bc5431e779a940dc438a419409eb2093f2`. Main не менялся. PR содержит 24 commits, 58 файлов, +15407/−0. Runtime `web/**` не изменялся; TC-0109 не входит в волну; production-миграции не выполнялись.

**CI verdict: PASS.** Эта актуализация заменяет все более ранние в этом документе формулировки PREPARED — NOT APPLIED / BLOCKED и прогнозы о падении drift-check. Исторические сведения о блокировке R1/R2 оставлены только как история последовательности исправлений.

**W-1 готов к формальной приёмке владельцем.** Этот документ сам по себе не выполняет merge и не означает применение миграций к staging/production. Условия эксплуатации LOGIN-ролей и ручной production drift-check остаются обязательными и описаны в `MIGRATION-RUNBOOK.md` и `DRIFT-CHECK.md`.