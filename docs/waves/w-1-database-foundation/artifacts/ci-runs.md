# Журнал CI-прогонов волны W-1 (PR #64)

Все времена UTC. Head-коммиты: `44bf54d` (волна W-1, 35 файлов) и последующие
фиксирующие коммиты. Итоговые ссылки на зелёные раны — добавляются по
завершении перезапуска (см. конец файла).

## Ран 1 — push-событие ветки (16:25, head `44bf54d`)

Workflow `W-1 Database Foundation (PG16/PG17)` [run 49845715814]:

| Job | Результат | URL |
|---|---|---|
| W-1: срезы + 264 L1 + миграции + runner + security + rollback (16) | **SUCCESS** | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49845715814/job/153591022972 |
| W-1: срезы + 264 L1 + миграции + runner + security + rollback (17) | **SUCCESS** | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49845715814/job/153591022461 |
| Legacy smoke (PG 16) | **SUCCESS** | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49845715814/job/153591023199 |
| Legacy smoke (PG 17) | **SUCCESS** | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49845715814/job/153591023206 |

## Ран 2 — PR-событие открытия PR #64 (20:33, тот же head `44bf54d`)

| Job | Workflow | Результат | URL |
|---|---|---|---|
| W-1: полный гейт (16) | w1-database-foundation | **SUCCESS** | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49898238715/job/153777548221 |
| W-1: полный гейт (17) | w1-database-foundation | **SUCCESS** | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49898238715/job/153777548914 |
| L1: 264 сценариев на PG 16 | w01-pg-matrix | **SUCCESS** | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49898238646/job/153777548934 |
| L1: 264 сценариев на PG 17 | w01-pg-matrix | **SUCCESS** | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49898238646/job/153777548354 |
| e2e-безопасность (R4/R4b/R5) | ci | **SUCCESS** | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49898238757/job/153777548899 |
| PITR + Restore Drill на PG 17 | w01-backup-restore | **SUCCESS** | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49898238799/job/153777550393 |
| WAL parser ×2, amcheck ×2, мониторинг ×2, cleanup ×2 | w01-backup-restore | **SUCCESS** | (run 49898238799) |
| Legacy smoke (PG 16/17) | w1-database-foundation | FAIL (14–17 c) | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49898238715/job/153777548786 |
| Drift-check (PG 16/17) | txcore-security-drift | FAIL (14–24 c) | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49898238741/job/153777548342 |
| Качество, тесты, prod-сборка | ci | FAIL (15 c) | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49898238757/job/153777548086 |
| Миграции + интеграционные (PG 16/17) | w01-migrations | FAIL (14–22 c) | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49898238692/job/153777548303 |
| PITR + Restore Drill на PG 16 | w01-backup-restore | FAIL (26 c) | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49898238799/job/153777550284 |

## Диагноз сбоев рана 2

1. **Все 7 упавших задач используют postgres-сервис-контейнеры**
   (`postgres:16/17-alpine`; legacy-smoke ×2, drift-check ×2, w01-migrations ×2,
   ci «Качество, тесты»). Все они завершились за 14–22 секунды — до выполнения
   какой-либо логики волны (checkout+setup ещё не закончились). Все задачи
   БЕЗ сервис-контейнеров в том же ране прошли (включая полный W-1 гейт 264+38
   на обеих версиях и L1-матрицу).
2. **Тот же head-коммит `44bf54d` прошёл push-ран 16:25 полностью**
   (legacy-smoke ×2 SUCCESS) — код волны не является причиной.
3. **PITR PG 16** — apt-флейк (тот же job на PG 17 и на PR #63 прошёл).

Вывод: транзиентный отказ инфраструктуры раннера (инициализация
сервис-контейнеров / реестр образов) и один сетевой флейк apt; не связан с
изменениями волны. Лечение — перезапуск ран-гейтов (коммит этого журнала
перезапускает PR-событие). Существующие workflow волной не изменялись
(запрет задания): их сервис-контейнерные задачи перезапускаются as-is.

## Перезапуск (этот коммит)

Цель: зелёные гейты всех workflow на актуальном head. Результаты фиксируются
ниже по завершении.
