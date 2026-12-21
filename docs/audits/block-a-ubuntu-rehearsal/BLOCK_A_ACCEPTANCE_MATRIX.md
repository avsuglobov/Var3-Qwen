# BLOCK_A_ACCEPTANCE_MATRIX.md — критерии приёмки и фактический статус

**HEAD:** `1606c1a6…` (PR #121). **Дата:** 2026-12-21. Обозначения: ✅ подтверждено фактическими runtime-тестами; 📝 подтверждено статическим анализом (код/документы/CI); ⛔ BLOCKED (внешнее условие); ✖ NOT RUN.

## A. Кодовые инварианты Model B (Block A)

| Критерий | Метод | Статус |
|---|---|---|
| `aiws_migrator` NOLOGIN, без членств, владелец TAC/routine/journal | runtime (каталоги + матрица + adversarial CAT1) | ✅ |
| Runner LOGIN NOINHERIT, не-суперпользователь, без членств | runtime (bootstrap-verify, ADV11) | ✅ |
| Runner: CONNECT + ops USAGE только; никаких табличных прав | runtime (has_table_privilege ×7; DEN2–DEN6) | ✅ |
| SECURITY DEFINER + `SET search_path=pg_catalog` + prosecdef/proconfig | runtime (CAT1) + 📝 | ✅ |
| Все объекты schema-qualified; dyn-SQL константен | 📝 + runtime ADV1 | ✅ |
| session_user/current_user строгая проверка | 📝 (код строк 114–117) + матрица | ✅ |
| EXECUTE отсутствует у PUBLIC/runner после установки | runtime (CAT2; installer verify) | ✅ |
| Временный EXECUTE только в disposable + отзыв с доказательством | runtime (RVK1–4; матрица) | ✅ |
| Атомарность DDL+журнал | runtime (23514-сценарий; ADV9) | ✅ |
| Идемпотентность и запрет повторного исполнения | runtime (ADV5/6/8, JRN1) | ✅ |
| Lock timeout 55P03 | runtime (ADV7) | ✅ |
| Индекс: uniqueness/validity/ready/live/nkeys/nattrs/name/predicate/am/opclass | runtime (IDX1–IDX3) + 📝 | ✅ |
| Column-level ACL drift | runtime (матрица; routine) | ✅ |
| Table-level relacl drift в рантайне routine | runtime-проба (GAP1) | ❌ **F-01 (MEDIUM)** — до финальной приёмки закрыть |
| Рантайм-перепроверка собственного ACL (PUBLIC EXECUTE) | runtime-проба (GAP2) | ❌ **F-02 (MEDIUM)** — до финальной приёмки закрыть |
| Server-side target identity против реестра | — | ⛔ Phase 1 (F-06) |
| CLI `ofq1_corrective_wave.py` fail-closed | runtime (exit 2) | ✅ |
| Host-proof путь заблокирован в `apply_wave` | 📝 + runtime (attestor S1 падает до этой точки из-за F-04; host-proof-ветка кода `raise WaveError` видна статически) | 📝 |
| Контрольная сумма DDL Python↔SQL | runtime (MATCH) | ✅ |

## B. A3 — доверенная цепочка (Phase 0/Phase 1)

| Критерий | Статус |
|---|---|
| Phase 0 контракты + deny-адаптеры + state machine | ✅ (114 тестов + 24 пробы) |
| Реальный внешний append-only/WORM провайдер | ⛔ **Phase 1 не реализована** (отсутствует — задокументировано как постоянное ограничение) |
| Независимо контролируемая production hold service | ⛔ отсутствует |
| Серверная композиция permit/audit/hold в routine | ⛔ отсутствует (routine проверяет только БД-границу) |
| Runner не может снять hold/mint permit | ✅ контракты (GATE-6; release-API нет) — production-сервис ⛔ |
| Испытания lost-ACK/фейловер/tampered ACK реального провайдера | ⛔ (нечего тестировать) |

## C. Тестирование/CI (Block A)

| Критерий | Статус |
|---|---|
| PG16/PG17 матрицы на точном HEAD | ✅ локально (314 PASS) + CI 22/22 success |
| Adversarial matrix DEF-04 | ✅ частично закр (56+24+12 проб; оставшиеся интегрированные сценарии — Phase 1) |
| Exact-head CI (не queued/skipped) | ✅ (22 completed success на `1606c1a6`) |
| Сокращение нерелевантных workflow не удалило проверки Block A | ✅ 📝 (триггеры `pull_request→main` сохранены у всех Block A-наборов; обрезаны только W-0.1 baseline по owned-paths; w2-1-1b расширен) |
| drift-check негативный контроль | ✅ в CI (PG16/17 success); ✖ локально NOT RUN |

## D. Ubuntu/репетиция (Block C-зона; внешние гейты)

| Критерий | Статус |
|---|---|
| Полноценная VM Ubuntu Server | ⛔ BLOCKED (нет гипервизора в песочнице) |
| systemd запуск unit / рестарты / перезагрузка | ⛔ BLOCKED (нет systemd); unit валиден (verify) 📝 |
| Attestor: fail-closed негативы | ✅ (13/17 чистых STOP) |
| Attestor: нормальный путь | ❌ **F-04 (HIGH)** — падение до финального gate |
| PostgreSQL Model B установка в песочнице | ✅ (полная реальная установка на 16/17) |
| Реальная репетиция на Ubuntu Server владельца | ⛔ NOT RUN (нет доступа) |
| Независимая приёмка F-02/C5/C6 | ⛔ ожидает |

## Итоговый статус Block A

- **Код-уровень Model B (A0/A2 + A1-БД-граница): РЕАЛИЗОВАН И ВЕРИФИЦИРОВАН** (с двумя MEDIUM-заметками F-01/F-02 к закрытию до финальной приёмки).
- **A3 Phase 0: реализован; Phase 1: BLOCKED** — внешняя доверенная инфраструктура не подключена → **критические операции остаются DENY; EXECUTE удерживается**. Это не позволяет объявить Block A «полностью принятым» в объёме разрешения критического исполнения — только «технически готовым к независимой приёмке с замечаниями».
- **A4 (внешняя приёмка: независимый обзор + реальная Ubuntu-репетиция): частично** — настоящий аудит выполнен здесь; реальная VM-репетиция владельца и внешний independent review следующим шагом.
- **Обычная SaaS-разработка: МОЖЕТ ПРОДОЛЖАТЬСЯ** (two-mode policy соблюдена; зависимости от критического провайдера нет — проверено аудитом кода и документов).
- **Слияние PR #121: НЕ РАЗРЕШЕНО** (глобальные критерии выхода не выполнены: Phase 1, независимый review, реальная Ubuntu-репетиция, решение владельца).
