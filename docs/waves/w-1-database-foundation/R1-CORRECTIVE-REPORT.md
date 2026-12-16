# R1-CORRECTIVE-REPORT — коррективный раунд W-1 (PR #64)

**Дата:** 2026-12-17 (фактические UTC-метки событий: 2026-12-16T20:57–23:28)
**Раунд:** R1 — устранение замечаний независимого ревью перед приёмкой волны W-1
**Ветка:** `implementation/w-1-database-foundation`; head после R1 — `b485bad`
(до R1 — `240a78b`; волна W-1: `e1c7d3d…240a78b`, 9 коммитов; R1 добавил 10)
**PR:** #64 — open, **merge не выполнялся и не выполняется** (только владелец)
**Ограничения раунда (соблюдены):** архитектура Transactional Core не
пересматривалась; scope W-1 не расширялся; файлы `.github/workflows/**`
не изменялись (у GitHub App нет разрешения Workflows — 403 «Resource not
accessible by integration»; см. Часть A).

---

## 0. Сводка применения — честный статус

| Объект R1 | Статус | Коммиты |
|---|---|---|
| `infra/txcore/drift_check.py` — новая модель безопасности | **применено** | `f8c422e`, `782f1b3` |
| `infra/txcore/drift_check_negative_tests.py` — 7 обязательных + 2 гигиенических негативных теста | **применено**; 9/9 PASS ×2 | `782f1b3` |
| `infra/txcore/w1_suite.py` — drift-проверки (W1-22\*) на новой модели | **применено**; 38/38 ×2 | `e514192` |
| `infra/txcore/run-w1-matrix.sh` — гейт с изолированным reference-кластером (127.0.0.1:5433) | **применено** | `782f1b3` |
| Документация R1 (DRIFT-CHECK.md, README, ACCEPTANCE-MATRIX, WAVE-APPLICATION) | **применено** | `9056b8a`, `f7e22ad`, `59351a9`, `b485bad` |
| R1-версии двух workflow волны + точный патч (`artifacts/prepared-ci-fix/r1/`) | **подготовлено, НЕ применено** к `.github/workflows/` — 403 прав App | `cf1e47a`, `bbd3439`, `4e299e2` |
| Артефакты локальных доказательств `artifacts/pg{16,17}/r1-*` | **применено** | `b485bad` |

---

## Часть A — CI: устранение зависимости от Docker Hub rate-limit

**Диагноз (раны 20:33 и 20:43 UTC 2026-12-16, head `44bf54d`/`7256fc99`,
журнал `artifacts/ci-runs.md`):** в обоих ранах детерминированно падали
ВСЕ job'ы с postgres-сервис-контейнерами (7 шт., 7–28 с, до выполнения
какой-либо логики волны) — исчерпание анонимного лимита Docker Hub на
общих IP GitHub-раннеров. Все job'ы без контейнеров (apt-установка
PostgreSQL из PGDG) в тех же ранах — зелёные. Тот же head `44bf54d`
полностью прошёл push-ран 16:25 — код волны не причина.

**Решение (R1):** собственные job'ы волны переведены с сервис-контейнеров
на локальный PGDG-кластер (initdb trust/UTF8/TCP 127.0.0.1:5432 —
проверенный паттерн job'а `w1-matrix`, 4×SUCCESS в 4 ранах):

1. `w1-database-foundation.yml` — R1-версия: w1-matrix без изменений +
   legacy-smoke на PGDG-кластере;
2. `txcore-security-drift.yml` — R1-версия: PGDG-кластер вместо
   сервис-контейнера + **изолированный reference-кластер (127.0.0.1:5433)**
   для новой модели безопасности drift-check + шаг 7 негативных тестов +
   **production-секрет `TX_DRIFT_TARGET_DSN` удалён из CI**
   (production-проверка — только ручной runbook владельца, DRIFT-CHECK.md).

Семантика проверок не ослаблена: все существующие шаги сохранены,
добавлены только reference-кластер, негативные тесты и удаление
production-секрета. Триггеры не менялись (`pull_request: branches: [main]`,
cron пн 04:00 UTC — байтово проверено, см. Часть C).

**Статус применения — заблокирован правами, НЕ кодом.** Попытка применить
файлы к `.github/workflows/` через агента завершилась 403 «Resource not
accessible by integration» (запись обычных файлов репозитория при этом
работает: весь R1-код запушен в ветку PR). Обходных путей не
предпринималось. Готовы к применению 1:1 (три варианта — A: выдать право
Workflows: read and write; B: `git apply` патча владельцем; C: правка через
веб-интерфейс): `artifacts/prepared-ci-fix/r1/` — `README.md` (инструкция),
`r1-workflows.patch` (точный diff), `txcore-security-drift.yml`,
`w1-database-foundation.yml`. Исходные (2026-12-16) версии конверсии
сохранены рядом как аудиторское доказательство и не удалены.

**Текущее состояние инфраструктуры (раны head `b485bad`, 23:25 UTC):**
лимит Docker Hub восстановился — контейнерные job'ы legacy-smoke ×2 и
миграции ×2 прошли SUCCESS. Класс риска rate-limit устранён конверсией
окончательно; оставшиеся 2 падения drift-check — контрактные, не
инфраструктурные (см. ниже).

---

## Часть B — drift-check: модель безопасности R1 (запрошено ревью)

### B.1 Строгое DSN-разделение target/reference

- **TARGET** DSN используется строго READ-ONLY: сессия открывается с
  `default_transaction_read_only=on`; проверка НИКОГДА не создаёт, не
  изменяет и не удаляет НИЧЕГО на кластере цели — ни БД, ни роль, ни объект.
  Принципалу цели не нужны CREATEDB, SUPERUSER, BYPASSRLS.
- **REFERENCE** строится ТОЛЬКО на отдельном изолированном кластере
  (разделение проверяется по `pg_control_system().system_identifier` ДО
  любых операций; совпадение кластеров — отказ). Служебная эталонная БД
  получает уникальное имя `w1drift_ref_<ts>_<rand>` и ownership-маркер
  `app.w1_drift_ref_token` (pg_db_role_setting); удаляется в конце только
  после повторной сверки маркера. Альтернатива: `--reference-dsn` — сравнение
  с уже подготовленной эталонной БД (обязательно на ДРУГОМ кластере).

### B.2 Удалённые опасные операции (по замечанию ревью)

| Удалено | Вместо этого |
|---|---|
| `DROP DATABASE … WITH (FORCE)` на кластере цели | эталон строится в reference-кластере; цель read-only |
| фиксированное имя эталонной БД `w1_drift_reference` | уникальное имя `w1drift_ref_<ts>_<rand>` + ownership-маркер |
| автоматический DROP БД без подтверждения владения | чужая/немаркированная БД — отказ (fail-closed), не удаление |
| требование CREATEDB (а тем более SUPERUSER/BYPASSRLS) на target | никаких требований повышения привилегий на target; CREATEDB нужен только админ-DSN reference-кластера |

### B.3 Fail-closed и гигиена кредов

- Production-like target (не-loopback хост в DSN) — **FAIL CLOSED до
  подключения** и до любых других операций; разблокировка только явным
  `--allow-remote-target` (owner runbook mode; проверка и тогда остаётся
  read-only на цели).
- Креды не попадают в stdout/stderr/report/JSON: DSN не выводится, тексты
  ошибок редacted (подтверждено NEG-DRIFT-07 и повторным прогоном
  негативного контроля).

### B.4 Детекция не сужена (всё сохранено)

owners / GRANT-REVOKE инвентаризация / RLS ENABLE+FORCE / политики /
функции (включая SECURITY DEFINER и search_path) / триггеры / append-only
поверхности / PUBLIC-гигиена / ключевые параметры ролей / SPEC §3.3.
Критический drift не маскируется предупреждением; проверка ничего не
ремонтирует (ремедиация security SQL — решение runbook).

### B.5 Негативные тесты (7 обязательных + 2 гигиенических)

`infra/txcore/drift_check_negative_tests.py`, результат **9/9 PASS ×2**
(локально PG 16.16 и 17.12; артефакты `artifacts/pg{16,17}/r1-negtests-*.txt`):

| Тест | Сценарий |
|---|---|
| NEG-DRIFT-01 | target и reference на одном кластере → FAIL CLOSED (system_identifier), эталонная БД не создана |
| NEG-DRIFT-02 | production-like target DSN → FAIL CLOSED до подключения (без сети); reference-кластер не тронут |
| NEG-DRIFT-02b | reference-кластер не изменился (нет сетевых обращений и операций) |
| NEG-DRIFT-03 | существующая эталонная БД без ownership-маркера → отказ (not owned), БД НЕ удалена |
| NEG-DRIFT-04 | эталонная БД с корректным маркером → безопасное пересоздание ТОЛЬКО в изолированном reference-кластере; чужая БД (bystander) не тронута; прогон завершился PASS |
| NEG-DRIFT-05 | недостаточно прав на target (CONNECT отозван) → диагностический FAIL CLOSED; состояние кластера неизменно, попыток повышения привилегий нет |
| NEG-DRIFT-06 | недоступный target (закрытый порт) → диагностический FAIL CLOSED; reference-кластер не тронут |
| NEG-DRIFT-07 | пароль из DSN отсутствует во всех stdout/stderr/json/report всех сценариев |
| NEG-DRIFT-HYGIENE | после прогона не осталось w1drift-эталонов и w1neg-объектов на обоих кластерах |

### B.6 Локальные доказательства (артефакты `artifacts/pg{16,17}/r1-*`)

- drift self-check **PASS ×2**; snapshot-хэши воспроизводимы:
  PG16 `39f0dae18e965af00f7b6ae5c4cb6deb1d4afa8a70b292cc4a1b5a678b6572e7`,
  PG17 `8a7a8c337f28327982855cbfad4c4f74d52874704a203a9a144f5159c1f3b746`;
- негативный контроль ×2 (`r1-drift-negcontrol-*.txt`);
- slice-verify 7/7 + 26/26 checksums эталона ×2 (`r1-slice-verify-*.txt`,
  `r1-ref-checksums-*.txt`);
- негативные тесты 9/9 ×2 (`r1-negtests-*.txt`).

---

## Часть C — аудит `branches: ain]` (раздел аудита)

### C.1 Вердикт

**Значение `branches: ain]` НИКОГДА не существовало в workflow-файлах.**
Все 7 файлов `.github/workflows/*.yml` байтово содержат корректный
`branches: [main]`. Литеральная строка `ain]` встречалась только в ТЕКСТЕ
документов W-1 (первое упоминание — коммит `44bf54d`) как ошибочная запись,
порождённая артефактом отображения терминала. Триггеры корректны,
обязательные проверки не пропускаются.

### C.2 Метод и механизм

- Проверка: od-дампы байтов после каждого `branches:` + совпадение
  sha1-блобов с GitHub API (R1, 2026-12-17); при подготовке этого отчёта
  перепроверено целочисленным дампом байтов (`32,91,109,97,105,110,93` =
  «[space][main]») по всем 7 файлам и обеим r1-копиям.
- Механизм: санирайзер вывода инструментов поглощает двухсимвольную
  последовательность `[m` из `[main]` как ANSI-подобную в ряде контекстов —
  значение фильтра отображается как `ain]`. Артефакт **воспроизведён
  повторно 2026-12-17** при генерации этого отчёта (python-вывод значения
  `[main]` отобразился как `ain]`) — механизм подтверждён и задокументирован.
- Исправления текста: `f7e22ad` (односимвольный транскрипционный дефект в
  DRIFT-CHECK.md), `59351a9` (WAVE-APPLICATION.md, ACCEPTANCE-MATRIX.md).
- Файлы workflow не менялись и не требуют изменений.

### C.3 Таблица аудита

| Workflow | Текущий фильтр (в файле, байтово) | Должный фильтр | Затронутые проверки | Риск |
|---|---|---|---|---|
| `ci.yml` | push: `branches: [main]`; pull_request: `branches: [main]` | без изменений | e2e-безопасность; «Качество, тесты, prod-сборка» | нет — триггеры корректны |
| `txcore-security-drift.yml` | schedule: cron `0 4 * * 1`; pull_request: `branches: [main]` + paths `infra/txcore/**`, сам файл; workflow_dispatch | без изменений | drift-check self-check + негативный контроль | для триггеров — нет; содержимое требует R1-обновления (Часть A): сейчас вызывает drift_check.py со старым CLI-контрактом |
| `ui-audit.yml` | pull_request: `branches: [main]` + paths `web/**`; workflow_dispatch (p1/full) | без изменений | UI-аудит | нет |
| `w01-backup-restore.yml` | pull_request: `branches: [main]`; push: `branches: [infra/**, audit/**]`; workflow_dispatch | без изменений | PITR, WAL-parser, amcheck, мониторинг, cleanup | нет |
| `w01-migrations.yml` | pull_request: `branches: [main]`; push: `branches: [infra/**, audit/**]`; workflow_dispatch | без изменений | миграции + интеграционные | нет |
| `w01-pg-matrix.yml` | pull_request: `branches: [main]`; push: `branches: [infra/**, audit/**]`; workflow_dispatch | без изменений | L1: 264 сценария ×2 | нет |
| `w1-database-foundation.yml` | pull_request: `branches: [main]`; push: `branches: [implementation/**]`; workflow_dispatch | без изменений | W-1 полный гейт ×2; legacy-smoke ×2 | для триггеров — нет; содержимое — R1-версия готова (Часть A) |

### C.4 Обязательные проверки не пропускались

PR-раны запускаются на PR в main (все pull_request-workflows; раны
20:33/21:05 в `ci-runs.md`, раны 23:25 на head `b485bad` — см. п.14
отчёта). Единственные падения — drift-check ×2 — связаны не с фильтрами,
а с необновлённым содержимым workflow (Часть A).

---

## 15-пунктовый отчёт R1

1. **main SHA:** `b1dfd3bc5431e779a940dc438a419409eb2093f2` — в R1 не менялся
   (база PR #64, от W-0.2/PR #63).
2. **PR #64 до R1:** head `240a78b` (волна W-1: `e1c7d3d…240a78b`, 9 коммитов,
   включая сохранение prepared-ci-fix 2026-12-16).
3. **PR #64 после R1:** head `b485bad` — 10 R1-коммитов: `f8c422e`
   (drift_check.py security model), `782f1b3` (negative tests, gate driver),
   `e514192` (w1_suite на новой модели), `9056b8a`/`f7e22ad`/`59351a9`
   (документация R1), `cf1e47a`/`bbd3439`/`4e299e2` (R1-патч и копии
   workflow), `b485bad` (артефакты r1-\*, честные формулировки). Всего в PR
   19 коммитов, 56 файлов, +14698.
4. **PR #64 состояние:** open, не слит; merge — отдельное решение владельца
   (протокол R1: агент не мержит).
5. **Замечания ревью закрыты:** (A) CI/Docker Hub — конверсия готова,
   применение заблокировано правами App (Часть A); (B) безопасность
   drift-check — применена полностью (Часть B); (C) `branches: ain]` — аудит
   завершён: дефект в файлах не существует (Часть C).
6. **A, применённое:** гейт `run-w1-matrix.sh` с изолированным
   reference-кластером (127.0.0.1:5433) — применяется в локальных и CI
   прогонах волны.
7. **A, подготовленное:** R1-версии обоих workflow + точный патч +
   инструкция (`artifacts/prepared-ci-fix/r1/`); применение к
   `.github/workflows/` — 403 GitHub App (нет разрешения Workflows);
   варианты A/B/C для владельца — `r1/README.md`.
8. **B, модель:** target строго read-only; reference только в изолированном
   кластере (`system_identifier` проверяется до операций; уникальное имя
   `w1drift_ref_<ts>_<rand>`; ownership-маркер `app.w1_drift_ref_token`).
9. **B, удалённое:** `DROP DATABASE … WITH (FORCE)` на цели; фиксированное
   имя `w1_drift_reference`; неподтверждённые автодропы; требования
   CREATEDB/SUPERUSER/BYPASSRLS к target (таблица B.2).
10. **B, fail-closed:** production-like DSN — отказ до подключения (без
    явного `--allow-remote-target`); DSN/креды не попадают в выводы и
    отчёты (NEG-DRIFT-02/07).
11. **B, детекция не сужена:** owners / GRANT-REVOKE / RLS ENABLE+FORCE /
    политики / функции (SECURITY DEFINER, search_path) / триггеры /
    append-only / PUBLIC-гигиена / параметры ролей / SPEC §3.3 (раздел B.4).
12. **B, негативные тесты:** 7 обязательных (NEG-DRIFT-01…07) + 2
    гигиенических (02b, HYGIENE) = **9/9 PASS ×2** (PG16/PG17, артефакты
    `r1-negtests-*.txt`).
13. **B, локальные доказательства:** drift self-check PASS ×2 (snapshot
    sha256 воспроизводимы: `39f0dae1…` / `8a7a8c33…`); негативный контроль
    ×2; slice-verify 7/7 + 26/26 checksums ×2 — `artifacts/pg{16,17}/r1-*`.
14. **CI на head `b485bad` (раны 23:25 UTC 2026-12-16):** 26 check runs —
    24 SUCCESS (полный W-1 гейт ×2 — runs 49931285733, 49931294168; L1 264
    ×2 — 49931294088; legacy-smoke ×2; миграции ×2 — 49931294154; качество и
    e2e — 49931294070; PITR/WAL/amcheck/мониторинг — 49931294245), 2
    FAILURE — `Drift-check v1.5.1` PG16/17 (run 49931294188). Падение
    детерминированное и контрактное: неизменённый workflow вызывает
    `drift_check.py --build-reference` без обязательного теперь
    `--reference-admin-dsn` — пройдёт после применения R1-патча (Часть A);
    до применения re-run бессмыслен.
15. **Merge НЕ выполнен; агент останавливается (STOP)** и ждёт указаний
    владельца. Единственное блокирующее действие владельца — применить
    R1-версии workflow (A/B/C, `r1/README.md`); после этого PR-гейты
    `Transactional Core security drift-check` перезапустятся автоматически
    (paths `infra/txcore/**` затронуты) и, по ожиданию, пройдут: локально
    та же связка (новый drift_check.py + reference-кластер 5433) — PASS ×2.

---

## Действия, требуемые от владельца

1. **Применить R1-версии workflow** — один из вариантов A/B/C
   (`artifacts/prepared-ci-fix/r1/README.md`):
   - A: выдать интеграции право **Workflows: read and write** и попросить
     агента повторить применение;
   - B: `git apply` патча владельцем (`r1-workflows.patch`);
   - C: вставить содержимое копий через веб-интерфейс.
2. Дождаться перезапуска drift-гейтов на PR #64 (автоматически; ожидание —
   PASS по результатам локальных прогонов той же связки).
3. Решение о **merge PR #64** — за владельцем, после зелёных гейтов.
