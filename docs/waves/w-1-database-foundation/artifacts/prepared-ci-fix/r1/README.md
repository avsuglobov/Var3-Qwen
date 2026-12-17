# R1-версии workflow волны W-1 — инструкция по применению владельцем (обновлена в R2)

**Статус: APPLIED — VERIFIED IN CI (2026-12-17).** Содержимое обеих R1-копий применено к настоящим `.github/workflows/` в commit `474480e444435a3db5f101de1b2de4486e5b296c` ветки PR #64. Все 26 check runs на этом HEAD завершились SUCCESS; drift-check и обязательные негативные тесты выполнены на PG16/PG17. Этот каталог сохранён как аудиторская копия исходного патча; повторно применять его не нужно.

**Проверка патча в R2 (против фактического head ветки `f04b741`):**
`git apply --check` — OK; патч меняет ровно два целевых workflow
(`txcore-security-drift.yml`: 91 вставок / 45 удалений;
`w1-database-foundation.yml`: 44 / 19); результат применения побайтово
идентичен копиям из этого каталога (git blob-хэши `892864c0…` и
`274285ad…` совпадают с GitHub API; index-строки патча
`72c7e0a..892864c` и `b301ddc..274285a` соответствуют фактическим
блобам head). Новая версия патча не требуется: R2 меняет только `docs/**`
и `.github/workflows/` не трогает, патч остаётся применимым.

## Что здесь

| Файл | Назначение |
|---|---|
| `w1-database-foundation.yml` | R1-версия: w1-matrix без изменений + **legacy-smoke переведён с postgres-сервис-контейнеров на локальный PGDG-кластер** (initdb trust/UTF8/TCP 127.0.0.1:5432, паттерн w1-matrix) — устраняет зависимость гейта волны от Docker Hub |
| `txcore-security-drift.yml` | R1-версия: PGDG-кластер вместо сервис-контейнера + **изолированный reference-кластер (127.0.0.1:5433)** для модели безопасности drift-check + обязательный шаг 7 негативных тестов + production-секрет `TX_DRIFT_TARGET_DSN` удалён из CI (production — ручной runbook, DRIFT-CHECK.md) |
| `r1-workflows.patch` | точный diff (git apply) между текущими файлами ветки и R1-версиями |

Семантика проверок не ослаблена: все существующие шаги сохранены, добавлены
только reference-кластер, негативные тесты и удаление production-секрета.
Триггеры не менялись (`pull_request: branches: [main]`, cron пн 04:00 UTC —
байтово проверено: дефекта `branches: ain]` не существует, см. R1-отчёт).

## Почему это важно применить

Без обновления workflow drift-джобы CI на PR #64 падают: старый workflow
вызывает `drift_check.py --build-reference` без обязательного теперь
`--reference-admin-dsn` (новая модель безопасности запрещает строить
эталон в кластере цели — см. `drift_check.py` и DRIFT-CHECK.md). Актуальное
состояние: run `49933094881` — оба job (PG16/PG17) FAILURE, статус
BLOCKED — WAITING FOR OWNER ACTION / CI. L1-гейт (`w01-pg-matrix`) и
полный гейт волны `w1-matrix` работают на новой кодовой базе без
изменений workflow.

---

## 1. Какие именно два файла нужно изменить

| Настоящий файл (изменяется) | Источник — готовая R1-копия (не трогается) |
|---|---|
| `.github/workflows/w1-database-foundation.yml` | `docs/waves/w-1-database-foundation/artifacts/prepared-ci-fix/r1/w1-database-foundation.yml` |
| `.github/workflows/txcore-security-drift.yml` | `docs/waves/w-1-database-foundation/artifacts/prepared-ci-fix/r1/txcore-security-drift.yml` |

Другие 5 workflow (`ci.yml`, `ui-audit.yml`, `w01-*.yml`) не затрагиваются
ни патчем, ни копиями.

## 2. Способ A — git (точный патч)

```bash
git fetch origin
git checkout implementation/w-1-database-foundation
git pull --ff-only

# зафиксировать исходное состояние ветки:
git rev-parse HEAD

# сухая проверка применимости (ничего не меняет):
git apply --check docs/waves/w-1-database-foundation/artifacts/prepared-ci-fix/r1/r1-workflows.patch \
  && echo "PATCH APPLIES CLEANLY"

# сводка будущего diff ДО коммита (ровно два файла):
git apply --stat docs/waves/w-1-database-foundation/artifacts/prepared-ci-fix/r1/r1-workflows.patch

# применить и проверить:
git apply docs/waves/w-1-database-foundation/artifacts/prepared-ci-fix/r1/r1-workflows.patch
git status --porcelain
# ожидается ровно две строки:
#  M .github/workflows/txcore-security-drift.yml
#  M .github/workflows/w1-database-foundation.yml
git diff --stat          # только эти два workflow-файла

git add .github/workflows/txcore-security-drift.yml .github/workflows/w1-database-foundation.yml
git commit -m "ci(w1): apply R1 workflows — PGDG clusters + isolated reference + negative tests"
git push origin implementation/w-1-database-foundation
```

## 3. Способ B — веб-интерфейс GitHub (без git)

1. Открыть на ветке `implementation/w-1-database-foundation` файл
   `.github/workflows/txcore-security-drift.yml` (например, через PR #64 →
   Files changed → путь к файлу → кнопка просмотра блоба → переключить
   ветку), нажать «карандаш» (edit).
2. Удалить всё содержимое, вставить целиком содержимое источника
   `artifacts/prepared-ci-fix/r1/txcore-security-drift.yml` (кнопка Raw на
   файле-копии — скопировать полностью).
3. «Commit changes» → Commit directly to the `implementation/w-1-database-foundation`
   branch.
4. Повторить для `.github/workflows/w1-database-foundation.yml` с
   источником `artifacts/prepared-ci-fix/r1/w1-database-foundation.yml`.

## 4. Как проверить итоговый коммит и remote HEAD

```bash
git log -1 --stat    # коммит применения: ровно два файла, оба в .github/workflows/
git ls-remote origin implementation/w-1-database-foundation
# выведенный SHA должен совпасть с git rev-parse HEAD локальной ветки
```
В UI: PR #64 → «N commits» — верхний коммит = коммит применения;
«Files changed» коммита должен содержать только два workflow-файла
(относительно предыдущего head).

## 5. Какие CI-запуски должны появиться после push

На коммите применения (новый HEAD) запустятся:

| Workflow | Джобы | Почему запустится |
|---|---|---|
| `W-1 Database Foundation (PG16/PG17)` | w1-matrix (16), w1-matrix (17), legacy-smoke (16), legacy-smoke (17) | push `implementation/**` + pull_request `main` (два ран-события) |
| `Transactional Core security drift-check` | Drift-check v1.5.1 (PG 16), Drift-check v1.5.1 (PG 17) | pull_request paths включает `.github/workflows/txcore-security-drift.yml` |
| `w01-pg-matrix` | L1: 264 ×2 | pull_request `main` |
| `w01-migrations` | Миграции + интеграционные ×2 | pull_request `main` |
| `ci` | «Качество, тесты…», e2e-безопасность | pull_request `main` |
| `w01-backup-restore` | PITR ×2, WAL-parser ×2, pg_amcheck ×2, fail-closed мониторинг ×2, cleanup ×2 | pull_request `main` |

`ui-audit` НЕ запустится (paths `web/**` не затронуты) — это ожидаемо.

## 6. Как определить, что оба drift-check job действительно выполнились на новом HEAD

1. Открыть Actions → «Transactional Core security drift-check» → рун на
   коммите применения (SHA = новый HEAD, НЕ `f04b741`).
2. В руне обязаны присутствовать ОБЕ матричные ноги: «Drift-check v1.5.1
   (self-check + негативный контроль, PG 16)» и «… PG 17» — статус
   completed / success (не skipped, не cancelled, не absent).
3. В логах каждой ноги обязаны быть шаги и маркеры R1-версии:
   - «Установка PostgreSQL … (PGDG, с contrib)»;
   - «TARGET-кластер (… TCP 127.0.0.1:5432)» и «Изолированный
     REFERENCE-кластер (… 127.0.0.1:5433)»;
   - Self-check: `security drift-check: PASS — 0 contract difference(s), 0 SPEC §3.3 difference(s)`;
   - Негативный контроль: `OK: внесённый drift обнаружен с категоризированной диагностикой (exit 1)`;
   - **`ALL NEGATIVE DRIFT TESTS PASSED`** — обязательный шаг 7 негативных
     тестов (job падает, если строки нет: grep-enforced);
   - артефакт `drift-report-pg16` / `drift-report-pg17` содержит
     `drift-report.json`, `drift-report.txt` и `drift-negative-tests.txt`.
4. В workflow `W-1 Database Foundation (PG16/PG17)`: в w1-matrix итоговая
   строка `W-1 matrix on PostgreSQL 16: L1 264/264 + W-1 suite 38/38 — ALL
   GREEN` (и для 17); legacy-smoke ×2 — success.
5. Если какой-либо обязательный job отсутствует, skipped, cancelled или
   failed — CI НЕ считается успешным (зелёный статус не объявляется).

## 7. Итог применения (2026-12-17)

Патч применён одним commit `474480e` к двум целевым workflow. На точном HEAD прошли оба drift-check job (PG16/PG17), включая `ALL NEGATIVE DRIFT TESTS PASSED`; все 26 check runs PR успешны. Подробности: `../ACCEPTANCE-MATRIX.md` и `../R2-COMPLETION-REPORT.md`. Повторное применение не требуется. Решение о merge остаётся за владельцем.

---

### Приложение: статус R1/R2 (для аудита)

- R1: применение патча агентом заблокировано 403 «Resource not accessible
  by integration» (GitHub App без права Workflows); обходных путей не
  предпринималось; запись обычных файлов репозитория работала (весь R1-код
  запушен в ветку PR #64).
- R2: патч перепроверен локально против head `f04b741` — `git apply
  --check` OK; `--numstat`: только два целевых файла (91/45 и 44/19);
  после применения `cmp` показал побайтовое равенство с копиями; blob-хэши
  `892864c0…` / `274285ad…` совпали с GitHub API. Триггеры, matrix PG
  16/17, изоляция кластеров 5432/5433, отсутствие production-credentials
  и неизменность обязательных гейтов проверены — см.
  `R2-COMPLETION-REPORT.md`, раздел 6.


> Исторические разделы ниже описывают подготовку патча и инструкции, актуальные до 2026-12-17. Они не означают, что патч сейчас не применён.
