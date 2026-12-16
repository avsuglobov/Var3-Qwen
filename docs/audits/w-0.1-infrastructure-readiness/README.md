# W-0.1 — Infrastructure Readiness для Var3-Qwen: итог и статус

Статус: **READY** (агентский вердикт; приёмка — за пользователем и независимой проверкой).
Дата: 2026-12-16. Ветка: `infra/w-0.1-readiness` (база: `main` @ `d37d067`).

## Результат в одной таблице

| Этап | Результат | Документ / доказательство |
|------|-----------|---------------------------|
| W-0.1.1 Инвентаризация | 12 компонентов, риски R-1..R-15 | `ENVIRONMENT_INVENTORY.md` |
| W-0.1.2 Staging PostgreSQL 16/17 | два изолированных контура; миграции и подключение: 12/12 тестов на каждой версии | `POSTGRES_16_17_MATRIX.md`, `infra/staging/` |
| W-0.1.3 L1 Test Matrix | **264/264 PASS на PG 16.16.0 и 264/264 на PG 17.12.0** (по 3 прогона, итого 1584/1584, 0 FAIL, 0 SKIP); SHA256 эталона 26/26 OK | `L1_TEST_RESULTS.md`, `artifacts/` |
| W-0.1.4 WAL/PITR | физический base backup + WAL-архив + непрерывность + PITR на отдельном экземпляре — ALL PASS | `PITR_DESIGN.md`, `RESTORE_DRILL_REPORT.md` |
| W-0.1.5 Restore Drill | RPO = 0 с, RTO 188–721 мс (synthetic); amcheck clean; логический drill PASS | `RESTORE_DRILL_REPORT.md`, `artifacts/pitr-drill-log.txt` |
| W-0.1.6 Мониторинг | 9 SQL-проверок + fail-closed runner; прогон на обоих контурах: OK | `MONITORING.md`, `infra/monitoring/` |
| W-0.1.7 CI | 3 workflow (матрица PG16/17): L1-матрица, миграции+интеграция, backup/PITR — fail-closed | `.github/workflows/w01-*.yml` |

## Ключевые ограничения (честно)

1. В песочнице нет Docker — staging выполнен нативно (Zonky 16.16.0 / Debian 17.12);
   Docker-конфигурации приложены и валидируются в CI на service-контейнерах (R-5).
2. PITR-drill исполнен на PG 17.12 (полный contrib); тот же скрипт в CI исполняется
   на PG 16 и 17 (R-7).
3. RTO-измерения соответствуют синтетическому объёму; для прод-объёма — линейная
   оценка в `RESTORE_DRILL_REPORT.md` §7 (R-13).
4. Прод-миграции/конфигурация не выполнялись (запрещены спецификацией W-0.1) —
   внедрение PITR в прод по `PITR_DESIGN.md` §5 требует отдельного разрешения.

## Навигация

- `ENVIRONMENT_INVENTORY.md` — что существует/работает/отсутствует, риски.
- `POSTGRES_16_17_MATRIX.md` — staging-контуры и проверка приложения на 16/17.
- `L1_TEST_RESULTS.md` — 6 прогонов эталонной матрицы v1.5.1 с run_id и checksums.
- `PITR_DESIGN.md` — архитектура резервирования и план внедрения в прод.
- `RESTORE_DRILL_REPORT.md` — контрольные записи, PITR по времени, RPO/RTO.
- `MONITORING.md` — проверки состояния PostgreSQL и интеграция.
- `RISKS_AND_LIMITATIONS.md` — закрытые/остающиеся риски, ограничения.
- `ACCEPTANCE_MATRIX.md` — 24 критерия приёмки со статусами.
- `artifacts/` — JSON-результаты, логи, evidence мониторинга, `SHA256SUMS.txt`.
- `SHA256SUMS.txt` — checksums всех файлов аудита (артефакты отдельно — `artifacts/SHA256SUMS.txt`).

## Воспроизведение (кратко)

```bash
# L1-матрица на GitHub Actions: workflow "W-0.1 L1 Matrix (264 x PG16/PG17)"
# локально (нужны PG16/17 кластеры + python3 psycopg):
bash infra/txcore/run-l1-matrix.sh 16
bash infra/txcore/run-l1-matrix.sh 17

# PITR drill (нужен PostgreSQL + contrib):
PITR_PG_BIN=/usr/lib/postgresql/16/bin bash infra/backup/pitr-staging.sh

# мониторинг:
bash infra/monitoring/pg-health-check.sh 127.0.0.1 5432 <user> <db>
```
