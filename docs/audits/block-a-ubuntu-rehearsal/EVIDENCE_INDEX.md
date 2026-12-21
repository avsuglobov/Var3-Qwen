# EVIDENCE_INDEX.md — перечень логов, результатов и доказательств

Каталог результатов: `audit-results/block-a-ubuntu-rehearsal/`.
Аудируемый HEAD: `1606c1a6be579c6e60f3e91779725f021dd2fdb0` (PR #121).
Все логи воспроизводимы; секретов, паролей, приватных ключей и персональных данных не содержат (ключи синтетические, кластеры одноразовые, уничтожены после прогонов).

## 1. Логи (evidence/)

| Файл | Что содержит | Как воспроизвести |
|---|---|---|
| `log-full-matrix-pg16-pg17-run2.txt` (38 KB) | **Финальный** полный прогон W-2.1.1b provisioning tool matrix на реальных PG16.16+PG17.12: миграции TC-0101..0108, W-2.1.1c Node signer, rotation/revoke 15+15, **OFQ-1 bootstrap contract 25+25**, PB-наборы, HYG-скан; итог ALL TESTS PASSED | `cd infra/txcore && bash run-provision-tool-matrix.sh <outdir>` при доступных PG16/17 (бинарники PGDG; путь поиска см. run-provision-matrix.sh: `/home/z/pgroot/usr/lib/postgresql/<ver>/bin`) |
| `log-full-matrix-pg16-pg17.txt` (38 KB) | Первый прогон той же матрицы: 2 FAIL только из-за отсутствия npm-пакета `pg` в песочнице (среда; после `npm install pg` всё зелёно) — оставлен как честная фиксация | как выше |
| `log-static-guard-selftest.txt` | Selftest-гварды без PG: cleanup-guard (все hostile-кейсы отказаны), provision tool selftest, bootstrap static guards («must not grant runner EXECUTE»), TAC-09 selftest+13 unittest | `bash infra/txcore/run-provision-tool-matrix.sh --selftest-guard` |
| `log-preflight-pg16-pg17.txt` | OFQ-1 read-only preflight на disposable PG16/17 (10+10 ok) | `bash scripts/run_preflight_matrix.sh` |
| `log-phase0-python-suites.txt` | 114 тестов Phase 0: trust contracts 44, execution gate 13, audit cursor 9, provider recovery 7, found-ack orchestration 6, cursor recovery 5, found-ack recovery 6, index validator 4, reconciliation 15, attestor offline 5 (preflight без DSN помечен ошибкой — ожидаемая для оффлайн-запуска guard-реакция) | `cd infra/txcore && python3 -B <suite>.py` |
| `log-adversarial-db-pg16-pg17.txt` | **Собственный adversarial-набор БД**: CAT1-2, DEN1-6, IDX1-3, JRN1, ADV1-12, GAP1-2, RVK1-4 на PG16+PG17 (28+28 PASS, все временные GRANT/REVOKE доказаны) | `python3 scripts/adversarial_db_suite.py` |
| `log-contract-adversarial.txt` | Контрактные пробы permit/nonce/hold/ACK: AP-1..9, GATE-1..8, ACK-1..6 (24 PASS) | `python3 scripts/contract_adversarial.py` |
| `log-tac09-adversarial.txt` | TAC-09 пробы: 12 подтверждений + 3 наблюдения (BOM-less UTF-16 bypass) | `python3 scripts/tac09_adversarial.py` |
| `log-attestor-rehearsal.txt` | Репетиция attestor: 17 сценариев (S1–S17), синтетический CA/TLS-PG16, userns-root; 13 STOP exit=2, 4 падения F-04; challenge-база; доказательство отсутствия мутаций | `bash scripts/attestor_rehearsal.sh` |
| `log-cli-failclosed-and-checksum.txt` | CLI `ofq1_corrective_wave.py`: STOP exit=2 | `python3 infra/txcore/ofq1_corrective_wave.py` |
| `log-ddl-checksum-parity.txt` | sha256(DDL) Python == SQL-константа `7bc86359…` | см. скрипт в логе |
| `log-systemd-and-drift-notes.txt` | `systemd-analyze verify` unit (exit 0), `systemctl is-system-running`=offline, заметки по drift-тестам | команды в логе |

## 2. Скрипты репетиции (scripts/, сохранены для повторяемости)

| Скрипт | Назначение |
|---|---|
| `scripts/adversarial_db_suite.py` | Собственный adversarial-набор на disposable PG16/PG17 (создаёт кластеры, ставит verbatim-бутстрап, гоняет атаки, отзывает права, уничтожает всё) |
| `scripts/run_preflight_matrix.sh` | Disposable TCP-127.0.0.1 PG16/17 для preflight-тестов (реплика CI-сервиса) |
| `scripts/attestor_rehearsal.sh` | Полная репетиция attestor: синтетическая PKI, TLS-PG, 17 сценариев, финальная инвентаризация |
| `scripts/contract_adversarial.py` | Permit/nonce/hold/ACK adversarial пробы |
| `scripts/tac09_adversarial.py` | TAC-09 adversarial пробы |

## 3. Внешние доказательства (GitHub, зафиксированы в момент аудита)

- PR #121: OPEN, head `1606c1a6…`, base `21fa8378…`, 132 коммита (GitHub API, 2026-12-21 ~09:55 UTC).
- CI на HEAD `1606c1a6`: **22 check run, все completed/success** (фиксация ~10:28 UTC; при старте аудита — 21 queued, что по правилам PR не считается PASS). Включает: phase0-contracts, found-ack-*, OFQ-1 preflight PG16/17, Ephemeral suite PG16/17, Provisioning acceptance PG16/17, Negative guard matrix GT-01..GT-10, Drift-check v1.5.1 PG16/17, TAC-09 scanner safety, PB-49 parity, Static guards + delivery selftests, Regression W-2.1.1a, Качество/тесты CI, e2e-безопасность.
- Список веток (28 шт.), включая аудит-ветки `audit/transactional-core-v1.3…v1.5.1` и `security/ofq1-f08-repeatable-read`.
- Клон в песочнице: `git rev-parse HEAD` = `1606c1a6be579c6e60f3e91779725f021dd2fdb0`; merge-base с main = `21fa8378b85b70593cf24cef5025c9e8a008834c`.

## 4. Одноразовость и очистка

- Все disposable-БД помечены и удалены (`DROP DATABASE … WITH (FORCE)`, `DROP ROLE`), кластеры остановлены (`pg_ctl stop -m immediate`), run-root-каталоги удалены/очищены.
- Временный `GRANT EXECUTE` — только внутри disposable-БД; каждый отозван; доказательства отзыва в `log-adversarial-db…` (RVK1–4) и в логе матрицы.
- В песочнице не осталось работающих PostgreSQL-процессов тестовых кластеров (проверено завершением скриптов).
