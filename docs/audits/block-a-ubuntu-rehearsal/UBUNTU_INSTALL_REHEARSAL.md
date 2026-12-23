# UBUNTU_INSTALL_REHEARSAL.md — фактическая репетиция установки компонентов Var3-Qwen

**Дата:** 2026-12-21. **Среда:** см. `UBUNTU_SERVER_ENVIRONMENT.md` (Linux-контейнер Debian 13; VM Ubuntu недоступна — честная фиксация). Все данные синтетические; реальных секретов нет.

Изученные компоненты: `infra/txcore/ofq1_local_attestor.py`, `infra/txcore/systemd/var3-ofq1-attestor.service`, `infra/txcore/examples/ofq1-target-registry.example.json`, `infra/txcore/ofq1_corrective_wave.py` (+ связанные документы).

## 1. Runbook репетиции (воспроизводимая последовательность; фактически выполненная в песочнице)

Скрипт-репетиция: `/home/z/my-project/scripts/attestor_rehearsal.sh` (сохранён; повторяем). Шаги:

1. **Изолированный каталог** `/tmp/attestor-rh` (`0700` на подкаталоги etc/lib/pg/sock).
2. **Синтетическая PKI**: CA (openssl, `basicConstraints=CA:TRUE`), серверный сертификат `CN=localhost, SAN=DNS:localhost`, ключи 0600.
3. **Disposable PostgreSQL 16 + TLS** (initdb, `listen_addresses='127.0.0.1'`, `ssl=on`, cert/key, порт — ОС-выделенный; БД `var3_dev`).
4. **Синтетическая конфигурация attestor** (все файлы 0600, каталог 0700):
   - реестр `ofq1-targets.json` (schema `var3-ofq1-target-registry/v1`, target `local-dev`, environment `dev`, database/login_role/server_address/tls_server_name/dsn_file — по образцу `examples/ofq1-target-registry.example.json`);
   - DSN-файл: `postgresql://postgres@localhost:PORT/var3_dev?sslmode=verify-full&sslrootcert=<ca>`;
   - ключ attestor: 32 случайных байта;
   - инкарнация: 64-hex;
   - sqlite-состояние в lib/.
5. **Запуск**: `unshare -r python3 infra/txcore/ofq1_local_attestor.py --target local-dev --config … --state … --key … --incarnation …` (userns-root, т.к. код требует euid=0; задокументировано, что это не настоящий root/VM).
6. **Негативные сценарии** S2–S17 (полный список — ADVERSARIAL_TEST_RESULTS.md §4).
7. **Разбор**: остановка кластера (`pg_ctl stop -m immediate`), инвентаризация состояния, проверка отсутствия мутаций в БД.

## 2. Что подтверждено практически (по пунктам ТЗ B3)

| Пункт ТЗ | Статус | Факт |
|---|---|---|
| 1. Отдельный пользователь | PARTIAL | Реальный отдельный системный пользователь не создавался (нет root/VM); исполнение под userns-root; непривилегированный `z` — для кластеров PG. Attestor по дизайну — root-oneshot |
| 2. Зависимости | DONE | Python 3.12.16, psycopg 3.3.10, openssl; серверные PG-бинарники PGDG в user-space (без root) |
| 3. Права на конфигурацию и секреты | DONE (проверены кодом) | Реестр/DSN/ключ/инкарнация 0600; каталоги 0700; проверено: 0644-ключ → STOP; group-writable CA → STOP; group-writable state-каталог → STOP (все три проверки сработали фактически) |
| 4. Запуск systemd unit | **BLOCKED** | systemd-менеджер отсутствует; `systemd-analyze verify` — unit валиден |
| 5. Restart policy | STATIC | Unit: `Type=oneshot` (рестарт не предполагается) — анализ; runtime-проверка BLOCKED |
| 6. Sandbox-ограничения | STATIC/VALIDATED | `NoNewPrivileges`, `PrivateTmp`, `ProtectSystem=strict`, `ProtectHome`, `UMask=0077`, `ReadWritePaths=/var/lib/var3-qwen`, `ReadOnlyPaths=/etc/var3-qwen /etc/machine-id` — валидная комбинация; с `User=root` (дизайн root-oneshot). Замечание: `ProtectSystem=strict` + `ReadWritePaths=/var/lib/var3-qwen` покрывает только state; конфиг в `/etc/var3-qwen` только для чтения — согласовано |
| 7. Журналирование | PARTIAL | stdout/stderr → STOP-сообщения (фиксированы); journald недоступен (нет systemd) |
| 8. Проверка здоровья | DONE | Все 17 исходов известны (13 STOP exit=2; 4 падения F-04); процесс не зависает |
| 9. Graceful shutdown | PARTIAL | Прерывания сигналом/обрывом не оставляют частичных состояний (R-9/R-10); чистого останова-сервиса нет (oneshot) |
| 10. Поведение после перезагрузки сервера | **BLOCKED** | нет VM/systemd |

## 3. Существенные факты репетиции

1. **Fail-closed подтверждён эмпирически**: ни в одном из 17 сценариев не возникло разрешающего поведения; БД не изменена (0 пользовательских таблиц).
2. **Обнаружен дефект F-04 (HIGH)**: `conn.info.ssl_in_use` не существует в psycopg3 → AttributeError на рабочем TLS-пути (exit 1, traceback). Attestor в текущем виде не доходит до своего финального STOP «operational OFQ-1 execution is disabled». CI не ловит (offline-тесты без TLS). Это подтверждает собственный вывод проекта: attestor — unaccepted implementation candidate; при этом задача Block C1 «fix psycopg TLS inspection using the supported connection API» ещё не выполнена.
3. Challenge-механика one-use подтверждена (4 записи, все consumed); самовыдача challenge — известное ограничение (F-07).
4. CLI `ofq1_corrective_wave.py` — fail-closed (STOP, exit 2, «no database was opened») — проверено фактом.

## 4. Что НЕ делалось (и не могло)

- Не было развертывания на реальный Ubuntu Server владельца (недоступен из песочницы).
- Не регистрировались реальные production/staging targets; не использовались рабочие credentials; DDL на реальных базах не выполнялся; PR #121 не сливался.
- systemd unit не запускался, не включался в boot, рестарты сервера не проверялись.

## 5. Рекомендуемый порядок реальной Ubuntu-репетиции (когда появится VM/хост; для переноса в будущий runbook)

1. Ubuntu Server LTS, отдельная VM, изолированная сеть (без публичных портов), PostgreSQL 16/17 из PGDG.
2. `useradd --system …` для attestor не подходит (код требует root) — запускать как root-oneshot строго по unit-файлу; пересмотреть дизайн после Block C.
3. Установить файлы: `/opt/var3-qwen/infra/txcore/…` (код), `/etc/var3-qwen/ofq1-targets.json`, DSN-файлы, ключ (32 байта), инкарнацию — 0600/root.
4. `systemd-analyze verify` → `systemctl enable --now var3-ofq1-attestor.service` → проверить `systemctl status`, journalctl, повторные запуски, рестарт VM.
5. Негативные сценарии S2–S17 из этой репетиции повторить на реальном хосте; S1 ожидаемо должен завершаться STOP «operational OFQ-1 execution is disabled» (после исправления F-04).
