# NEXT_STEPS.md — что необходимо сделать дальше

Приоритеты к **финальной приёмке Block A** (в порядке зависимости). Ни один пункт не разрешает критических операций сам по себе; выдача операционного EXECUTE — только после полного закрытия цепочки A3 Phase 1 и независимой приёмки.

## P0 — исправления кода (до повторного независимого аудита)

1. **F-01 (MEDIUM):** добавить в routine серверную проверку table-level ACL (`app.actor_context_keys`, `ops.corrective_wave_journal`) — reject любого relacl-гранта не-владельцу. Регресс-тест: `GRANT SELECT ON app.actor_context_keys TO ofq1_runner` → routine обязана падать (сейчас проходит — GAP1).
2. **F-02 (MEDIUM):** добавить серверную перепроверку собственного ACL routine при вызове (PUBLIC без EXECUTE; посторонние гранты EXECUTE — отказ). Регресс-тест: `GRANT EXECUTE … TO PUBLIC` → отказ.
3. **F-04 (HIGH, Block C):** заменить `conn.info.ssl_in_use` (не существует в psycopg3) на поддерживаемый способ проверки TLS (например, `SHOW ssl`/`pg_stat_ssl`/parameter_status) + ловить неожиданные исключения в `main()`; добавить интеграционный тест с реальным TLS-кластером в CI-матрицу (сейчас CI зелёный при сломанном attestor — прямое доказательство «CI green ≠ works»).
4. **F-03 (LOW):** TAC-09 — обработка BOM-less UTF-16 (детект или reject). Регресс-тест на hex-секрет в UTF-16LE/BE без BOM.
5. **F-05 (LOW):** унифицировать `runner_version` SQL/CLI (сейчас 0.2.0/0.1.0) и проверять паритет в PB-49-тесте.

## P1 — Phase 1 (внешняя доверенная инфраструктура; обязательное условие для критических операций)

6. Выбрать и развернуть реальный внешний append-only/WORM audit-провайдер (отдельный trust domain, retention/recovery), реализовать адаптер с authenticated durable ACK + idempotency + signed receipt.
7. Развернуть независимо контролируемую execution hold service (target/global HOLD, authenticated release, durable history) — вне привилегий БД-runner.
8. Спроектировать и threat-model серверную композицию permit/audit/hold: routine должна серверно проверять подписанный одноразовый permit + живой hold-state + внешние ACK до мутации (сейчас проверяет только БД-границу).
9. Интегрированные adversarial-тесты Phase 1: lost-ACK, провайдер-фейловер, out-of-order/tampered ACK, expiry/replay, dual-control release, uncertain-COMMIT recovery.

## P2 — приёмка/репетиция

10. Реальная репетиция на Ubuntu Server владельца (VM, systemd, рестарты, TLS-PG 16/17, негативные сценарии S1–S17 из этой репетиции; S1 должен дать STOP «operational OFQ-1 execution is disabled» после исправления F-04). Runbook — `UBUNTU_INSTALL_REHEARSAL.md` §5.
11. Свежий независимый security review точного итогового HEAD (включая SECURITY DEFINER/роль-граф/доверительную цепочку) с явным ACCEPT и закрытыми HIGH/CRITICAL.
12. Решение владельца по глобальным критериям выхода (PR121_REMEDIATION_AND_ACCEPTANCE_PLAN §3): только после этого — вопрос слияния PR #121 и отдельных приёмок A1–A4; до этого PR остаётся открытым, EXECUTE не выдаётся, критические операции DISABLED.

## Что НЕ требуется для продолжения обычной SaaS-разработки

Ничто из P1/P2 не блокирует обычную разработку (two-mode delivery policy): tenant isolation, RBAC, API, подписки, AI usage, очереди, extension foundations — под штатными контролами и без зависимости от критического провайдера (подтверждено аудитом кода и документов).

## Контрольные даты/факты для следующего аудитора

- Аудированный HEAD: `1606c1a6be579c6e60f3e91779725f021dd2fdb0`; base `21fa8378…`; CI 22/22 success (2026-12-21 ~10:28 UTC).
- Все GRANT EXECUTE в этом аудите — только disposable, отозваны с доказательствами (RVK1–4).
- Ключевой индикатор прогресса: закрытие F-01/F-02 (runtime ACL-дрейф) и F-04 (attestor TLS) должны появиться в диффе следующего HEAD вместе с регрессионными тестами; после этого повторить adversarial-набор из `scripts/adversarial_db_suite.py`.
