# R1-версии workflow волны W-1 — применение заблокировано правами, патч готов

**Статус (R1, 2026-12-17):** попытка применить эти файлы к реальным
`.github/workflows/` через агента завершилась ошибкой
**403 «Resource not accessible by integration»** — GitHub App интеграция
не имеет разрешения **Workflows** (запись обычных файлов репозитория при
этом работает: весь R1-код — drift_check.py, негативные тесты, драйвер,
w1_suite.py — запушен в ветку PR #64). Обходных путей не предпринималось.

## Что здесь

| Файл | Назначение |
|---|---|
| `w1-database-foundation.yml` | R1-версия: w1-matrix без изменений + **legacy-smoke переведён с postgres-сервис-контейнеров на локальный PGDG-кластер** (initdb trust/UTF8/TCP 127.0.0.1:5432, паттерн w1-matrix) — устраняет зависимость гейта волны от Docker Hub |
| `txcore-security-drift.yml` | R1-версия: PGDG-кластер вместо сервис-контейнера + **изолированный reference-кластер (127.0.0.1:5433)** для новой модели безопасности drift-check + шаг 7 негативных тестов + production-секрет `TX_DRIFT_TARGET_DSN` удалён из CI (production — ручной runbook, DRIFT-CHECK.md) |
| `r1-workflows.patch` | точный diff (git apply) между текущими файлами ветки и R1-версиями |

Семантика проверок не ослаблена: все существующие шаги сохранены,
добавлены только reference-кластер, негативные тесты и удаление
production-секрета. Триггеры не менялись (`pull_request: branches: [main]`,
cron пн 04:00 UTC — байтово проверено: дефекта `branches: ain]` не
существует, см. R1-отчёт).

## Почему это важно применить

Без обновления workflow drift-джобы CI на PR #64 падают: старый workflow
вызывает `drift_check.py --build-reference` без обязательного теперь
`--reference-admin-dsn` (новая модель безопасности запрещает строить
эталон в кластере цели — см. `drift_check.py` и DRIFT-CHECK.md). L1-гейт
(`w01-pg-matrix`) и полный гейт волны `w1-matrix` работают на новой кодовой
базе без изменений workflow.

## Как применить (владелец)

**Вариант A — выдать право и попросить агента:**
GitHub → Settings → Applications → [GitHub App интеграция] →
Repository permissions → **Workflows: Read and write**; после этого агент
может применить патч сам (повторный запрос).

**Вариант B — применить вручную (git):**
```bash
git checkout implementation/w-1-database-foundation
git pull
git apply docs/waves/w-1-database-foundation/artifacts/prepared-ci-fix/r1/r1-workflows.patch
# или скопировать оба YAML из r1/ в .github/workflows/ поверх текущих
git add .github/workflows
git commit -m "ci(w1): PGDG-кластеры вместо сервис-контейнеров + R1-модель drift-check"
git push
```

**Вариант C — через веб-интерфейс:** открыть каждый файл в
`.github/workflows/` на ветке PR #64, вставить содержимое соответствующей
копии из этого каталога, закоммитить.

После применения PR-гейты `Transactional Core security drift-check`
перезапустятся автоматически (paths: `infra/txcore/**` затронуты).
