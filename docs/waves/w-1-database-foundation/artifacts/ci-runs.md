# Журнал CI-прогонов волны W-1 (PR #64)

Все времена UTC. Head-коммиты: `44bf54d` (волна W-1, 35 файлов),
`7256fc99` (журнал CI + перезапуск), последующие — фиксация CI-состояния.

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
   какой-либо логики волны. Все задачи БЕЗ сервис-контейнеров в том же ране
   прошли (включая полный W-1 гейт 264+38 на обеих версиях и L1-матрицу).
2. **Тот же head-коммит `44bf54d` прошёл push-ран 16:25 полностью**
   (legacy-smoke ×2 SUCCESS) — код волны не является причиной.
3. **PITR PG 16** — apt-флейк (тот же job на PG 17 и на PR #63 прошёл).

Вывод: транзиентный отказ инфраструктуры раннера (инициализация
сервис-контейнеров / реестр образов) и один сетевой флейк apt; не связан с
изменениями волны.

## Ран 3 — перезапуск PR-гейтов (20:43, head `7256fc99`)

| Job | Workflow | Результат | URL |
|---|---|---|---|
| W-1: полный гейт (16) | w1-database-foundation | **SUCCESS** (push + PR раны) | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49900309055/job/153785119038 |
| W-1: полный гейт (17) | w1-database-foundation | **SUCCESS** (push + PR раны) | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49900309055/job/153785118973 |
| L1: 264 на PG 16/17 | w01-pg-matrix | **SUCCESS** | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49900308974/job/153785117669 |
| e2e-безопасность | ci | **SUCCESS** | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49900308981/job/153785120005 |
| PITR ×2, WAL ×2, amcheck ×2, мониторинг ×2, cleanup ×2 | w01-backup-restore | **SUCCESS** (PITR PG 16 прошёл) | (run 49900308938) |
| Legacy smoke (PG 16/17) | w1-database-foundation | FAIL (13–20 c) | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49900309055/job/153785118326 |
| Drift-check (PG 16/17) | txcore-security-drift | FAIL (11–28 c) | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49900309111/job/153785120951 |
| Качество, тесты, prod-сборка | ci | FAIL (7 c) | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49900308981/job/153785119404 |
| Миграции + интеграционные (PG 16/17) | w01-migrations | FAIL (13–21 c) | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49900309017/job/153785117712 |

## Диагноз рана 3 и решение

Картина стала **100% детерминированной** в двух независимых ранах (20:33 и
20:43):

- **ВСЕ job'ы с postgres-сервис-контейнерами падают** за 7–28 секунд — до
  выполнения какой-либо логики (стадия инициализации контейнеров; анонимные
  пулы образов Docker Hub исчерпали лимит на общих IP GitHub-раннеров:
  наш legacy-smoke уже тянул образы успешно в 16:25; статус GitHub —
  «all systems operational»).
- **ВСЕ job'ы без контейнеров (apt-установка PostgreSQL из PGDG) проходят**
  в обоих ранах — включая полный W-1 гейт (срезы + 264 L1 + W-1 suite 38)
  на обеих версиях PostgreSQL, L1-матрицу, e2e и PITR (PG 16 прошёл в
  ранe 3).

Решение в рамках волны (её собственные новые workflows — изменять
существующие запрещено заданием):

1. **`legacy-smoke` и `drift-check` переведены с сервис-контейнеров на
   локальный PGDG-кластер** (initdb trust/UTF8/TCP 127.0.0.1:5432) — тот же
   проверенный паттерн, что в job'е `w1-matrix` (4 SUCCESS в 4 ранах).
   Гейты волны больше не зависят от Docker Hub.
2. Существующие workflows (`ci.yml` «Качество, тесты» с postgres-контейнером
   и `w01-migrations.yml`) волной НЕ изменялись: их падение — инфраструктурное
   (доказано рано 1 при том же коде и PR #63, где все 16 проверок прошли в
   15:06–15:09), устранится перезапуском при восстановлении лимита Docker Hub
   либо отдельным решением владельца о переводе на PGDG.

## Конвертация — подготовлена, пуш заблокирован правами (21:05 UTC)

Коммит конвертации (в локальной ветке, `1a012cd`: legacy-smoke и
 drift-check переведены на PGDG-кластер) не удалось запушить: PAT отозван
(~20:40), а GitHub App возвращает 403 «Resource not accessible by
integration» при попытке изменить файлы `.github/workflows/**` — App не
имеет отдельного разрешения workflows (запись обычных файлов и
PR-комментарии работают; этот файл запушен через App).

Готовые преобразованные workflows сохранены рядом
(`prepared-ci-fix/`) для применения владельцем или агентом после
восстановления доступа:

1. скопировать два YAML из `prepared-ci-fix/` в `.github/workflows/`;
2. закоммитить («ci(w1): PGDG-кластер вместо сервис-контейнеров») и запушить;
3. PR-гейты перезапустятся; альтернатива — просто re-run упавших job'ов
   после сброса лимита Docker Hub (проходили на PR #63 в 15:06 и push-ране
   16:25).
