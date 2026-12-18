# W2_1_1B_FILE_MANIFEST — Перечень файлов W-2.1.1b (проект по правилу D-12)

**Подэтап:** W-2.1.1b.0 — read-only аудит и подготовка ТЗ (задание владельца от 2026-12-18).
**Дата:** 2026-12-18. **База:** `main` @ `41f5893c03afe2e3531c42f178352eb512270b50`.
**Ветка публикации:** `audit/w2-1-1b-readiness` (от той же базы; только новые .md).
**Статус:** ПРОЕКТ ПЕРЕЧНЯ. Ни один файл W-2.1.1b не создан; реализация не начата и не разрешена (B-04). Перечень — предложение объёма commit'ов для согласования владельцем по правилу D-12 (список файлов до commit); изменения сверх списка — только с явного разрешения.
**Связанные документы:** [W2_1_1B_0_READINESS_AUDIT.md](W2_1_1B_0_READINESS_AUDIT.md) · [W2_1_1B_0_OD_ANALYSIS.md](W2_1_1B_0_OD_ANALYSIS.md) · [W2_1_1B_IMPLEMENTATION_SPEC.md](W2_1_1B_IMPLEMENTATION_SPEC.md) · [W2_1_1B_TEST_ACCEPTANCE_MATRIX.md](W2_1_1B_TEST_ACCEPTANCE_MATRIX.md) · нормативная база: `W2_1_0_IMPLEMENTATION_PLAN.md` §0 P-4/§1 (подэтап b)/§3 DoR п.4, `W2_1_0_OPEN_DECISIONS.md`, `W2_1_1A_PROVISIONING_ADAPTER.md`, `W2_1_1A_CORRECTION_REPORT.md`.

---

## 1. Файлы, создаваемые в W-2.1.1b (4)

| # | Путь | Назначение | Ключевое содержимое | Оценка объёма |
|---|---|---|---|---|
| 1 | `infra/txcore/provision_tac_tool.py` | Инструментарий provisioning/delivery principal'ов (ТЗ §3–§7): однопроцессный конвейер генерация → in-process INSERT (adapter) → атомарная запись keyring 0600 | CLI (режимы provision/`--dry-run`/`--validate`, стабы `--rotate`/`--revoke`, опции `--env/--key-id/--max-ttl/--dsn/--keyring-path/--operator`); стадии `tool-*`; pre-flight с probe каталога; генерация 32 Б CSPRNG; enabled-pre-guard (F-14); in-process import `provision_tac_key` (`provision`, `validate_key_id`, `ProvisionError`, константы — без изменения файла adapter'а); delivery tmp 0600 + `os.replace` + fsync; post-checks (parse/права/uid); протокол safe-metadata в stdout (без секрета и fingerprint); best-effort обнуление буферов; классы отказов FC-01…FC-11; коды 0/1/2 | ~350–450 строк (сопоставимо с `provision_tac_key.py`, 17429 Б) |
| 2 | `infra/txcore/provision_tac_tool_tests.py` | Тестовый сьют матрицы `W2_1_1B_TEST_ACCEPTANCE_MATRIX.md` (PB-01…PB-20) на локальных эфемерных БД PG16/17 | Юнит-проверки на временных каталогах (формат/права/атомарная замена/probe); интеграционные циклы против эфемерного кластера (полный provision → T-04-01); негативные сценарии FC-05/06/07/08/09/10 (остановленный кластер, RO-каталог, исчезающая цель, подмена прав); гигиена: перехват stdout/stderr, HYG-скан артефактов прогона (64-hex, кроме пинов); сверка `migration.schema_migrations` до/после; preflight run-маркера и путей по образцу `provision_tac_key_tests.py` (R-02-паттерн: манифест, owned-маркеры, guarded teardown) | ~700–900 строк (по образцу `provision_tac_key_tests.py`, 43291 Б) |
| 3 | `infra/txcore/run-provision-tool-matrix.sh` | Драйвер матрицы прогона W-2.1.1b | По образцу принятого `run-provision-matrix.sh` (W-2.1.1a): уникальный run-root (`mktemp -d`, 0700), run-манифест, owned-маркеры, 5-ступенчатый guarded delete (доказательство владения перед удалением), trap EXIT/INT/TERM, socket-only кластеры PG16/PG17, `--selftest-guard`; hard-coded кандидаты путей окружения (`/home/z/pgroot/…` и т.п.) переносятся как есть, без «чистки» (F-04 аудита); переменные `TX_PROV_PGBIN16/17` | ~400–500 строк (по образцу `run-provision-matrix.sh`, 18213 Б) |
| 4 | `.github/workflows/w2-1-1b-provision-tool-matrix.yml` | CI-обвязка W-2.1.1b | job'ы: guard-static (отдельный файл проверок — без правки принятого guard-сьюта W-2.1.1a), матрица PG16/PG17 (драйвер №3), guard-db; HYG-скан артефактов каждого job'а; триггеры: `pull_request` → `main`, **`push` → `main` (paths: `infra/txcore/**` — закрывает пробел F-03 аудита: пост-merge покрытие специфицированной матрицей)**, `push` → `implementation/**`, `workflow_dispatch` | ~150–200 строк (по образцу `w2-1-1a-provision-matrix.yml`) |

Имена файлов предварительны (как для adapter'а в `W2_1_0_IMPLEMENTATION_PLAN.md` §1a: «имя может уточняться»); окончательные имена фиксируются при выдаче разрешения на W-2.1.1b вместе с утверждением настоящего перечня (DoR п.4: scope файлов согласован до commit).

## 2. Защищённые файлы (в W-2.1.1b НЕ изменяются)

| Путь | Основание |
|---|---|
| `infra/txcore/provision_tac_key.py` | Принятая реализация W-2.1.1a (PR #69); используется in-process import без правок |
| `infra/txcore/provision_tac_key_tests.py` | Принятый сьют W-2.1.1a (PT-01…PT-17+PT-08b) |
| `infra/txcore/provision_guard_tests.py` | Принятый guard-сьют W-2.1.1a (GT-01…GT-11, HYG) |
| `infra/txcore/run-provision-matrix.sh` | Принятый драйвер W-2.1.1a; новый драйвер — отдельный файл (§1 №3) |
| `.github/workflows/w2-1-1a-provision-matrix.yml` | Принятый workflow W-2.1.1a (косметика F-05 — отдельной правкой только с разрешения) |
| `infra/txcore/migrate.py` | Фазовый раннер W-1; sha256-пин `e8ee56dfb833666b7eda27850b0addacc46a801fccfaebfad78779fbc2185430` (PT-14); разделение механизмов DESIGN §4.A |
| `infra/txcore/migrations/` (TC-0101…TC-0108) | SQL-контракт v1.5.1 (F-12: ревизия — только новая корректирующая волна); файл `TC-0301-*.sql` не создаётся |
| `infra/txcore/drift_check.py`, `verify_schema.py`, `verify_reference_slices.py`, `w1_suite.py`, `run-*-matrix.sh` (остальные) | Инфраструктура W-1/W-0.1 вне объёма b |
| `docker-compose.prod.yml` | Вне базового объёма W-2.1.1b (R-06 аудита); правка — отдельный шаг после OD-05 и отдельного разрешения (Q-05-5) |
| `web/lib/server/tac/keys.ts` (будущий) | Создаётся в W-2.1.1c, не в b |
| `W2_1_0_*.md`, `W2_1_1A_*.md` | Принятая нормативная база; правки статусов OD — только по правилу `DECISION-LOG.md` §3 (ср. F-01/F-02) |

## 3. Файлы последующих подэтапов (НЕ в W-2.1.1b)

| Подэтап | Файлы | Условие старта |
|---|---|---|
| W-2.1.1c | `web/lib/server/tac/keys.ts` + юнит-тесты загрузки keyring (PS-04…PS-07: fail-closed старт, поврежённый файл, окно ротации) | приёмка b владельцем |
| W-2.1.1d | расширение инструментария `--rotate`/`--revoke` (исполняемые, 6 шагов OAD-04 §7, дренаж ≤120 c, `retired_at`), runbook W-2.1.1 (шаги, контрольные точки, протокол) | приёмка c; OD-03 (форма протоколов); OD-06 (break-glass) |
| W-2.1.1e | TAC-09-сканер артефактов (расширение HYG-модели), форма runbook-протокола, итоговый отчёт W-2.1.1 | приёмка d; OD-02 (хранилище протоколов) |
| compose-интеграция (доставка в контейнер) | правка `docker-compose.prod.yml` / раскладка staging-хоста | OD-05 решён + отдельное разрешение (R-06; Q-05-5) |

## 4. Ветка и PR W-2.1.1b (предложение по D-12)

- **Ветка реализации:** `implementation/w2-1-1b-provisioning-tooling` от актуального `main` на момент разрешения (практика W-2.1.1a — ветка от свежего `main`, а не от исторических SHA; `W2_1_0_IMPLEMENTATION_PLAN.md` §0 P-4/D-12). Имя волны `implementation/w-2-tac-transaction-manager` из плана W-2.1.0 заменено в практике на подэтаповые ветки (`implementation/w2-1-1a-…` — принято PR #69); окончательное имя фиксирует владелец при разрешении.
- **Объём commit'ов:** строго файлы §1 (4 файла); порядок — инструмент → сьют → драйвер → workflow (каждый файл — логическая единица, сообщения в стиле `feat(w2-1.1b): …`).
- **PR:** в `main`, с перечнем изменённых файлов и результатами PB-01…PB-20 с артефактами до merge (AC-08); merge — только по отдельному решению владельца (как PR #69: приёмка ≠ merge-разрешение).
- **CI-обязательства:** все job'ы нового workflow зелёные на merge-ref; HYG-скан = 0; регрессионные workflow (W-1, CI, drift-check) зелёные.

## 5. Чек-лист владельца перед стартом W-2.1.1b

| # | Действие | Документ-основа |
|---|---|---|
| 1 | Ответить на вопросы OD-03 (Q-03-1…Q-03-7), OD-04 (Q-04-1…Q-04-5), OD-05 (Q-05-1…Q-05-6) | `W2_1_1B_0_OD_ANALYSIS.md` §1.5/§2.4/§3.5 |
| 2 | Утвердить или откорректировать проект ТЗ (вкл. 11 классов отказов FC-01…FC-11) | `W2_1_1B_IMPLEMENTATION_SPEC.md` |
| 3 | Утвердить или откорректировать проект тестовой матрицы PB-01…PB-20 | `W2_1_1B_TEST_ACCEPTANCE_MATRIX.md` |
| 4 | Утвердить перечень файлов §1 и защищённый список §2 (scope по D-12) | настоящий документ |
| 5 | Выдать отдельное разрешение на начало W-2.1.1b с фиксацией даты и SHA базы (гейт D-12; B-04) | `W2_1_1B_0_READINESS_AUDIT.md` §10 |

До выполнения п.1–5 реализация W-2.1.1b не начинается; комплект остаётся проектной позицией для решения владельца.
