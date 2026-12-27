# AUDIT_HISTORY — история аудитов Var3-Qwen

Хронология независимых аудитов и публикаций. Существующие материалы сохранены без изменений; новые записи добавляются сверху.

---

## 2026-12-26 — Full Project Audit of main (run-002)

- **Инициатива:** владелец (техзадание «VAR3-QWEN — INDEPENDENT FULL PROJECT AUDIT OF MAIN»).
- **Команда:** независимый аудит (Principal Architect / Backend / Frontend / Database Architect / QA Automation / API-Integration / SaaS Security / DevOps-Reliability).
- **База:** `main` @ `338685f` (2026-12-26T14:46:36Z); ветка аудита: `audit/full-project-main-audit-2026-12-26`; PR в main — без слияния.
- **Охват:** полная инвентаризация и архитектурная карта; typecheck/1529 юнит-тестов/prod-build; **впервые — живой PostgreSQL 16.4 в среде аудита** (portable); полная HTTP-цепочка tenant lifecycle (register→activate→first-workspace→switch); tenant isolation A/B с IDOR; v1 API; публичные вебхуки; CSRF/rate/cookie; 19 e2e-наборов; интеграционные W-4-тесты на живой СУБД.
- **Результаты:** 12 дефектов в реестре: **AUDIT-008 Critical (runtime-пробой межтенантной изоляции данных — общий default-пул, cross-tenant CRUD доказан)**; High: 009 (v1 данные в default), 010 (публичные маршруты 404 на file/sqlite), 011 (авторизованный режим file/sqlite — тупик), 002 (TAC не документирован — повторно); Medium: 003 (дрейф e2e, расширен), 012 (нет публичного signup); Low: 004 (повторно). **FIXED на текущем SHA: 001, 005, 006, 007.** e2e: 9 PASS / 8 FAIL / 1 BLOCKED. SaaS readiness: NOT READY.
- **Артефакты:** `runs/2026-12-26-run-002/` (RUN_REPORT, 7 доменных отчётов, component-results.csv, 34 evidence-файла, SHA256SUMS) + новые сводные документы: PROJECT_ARCHITECTURE_MAP, PROJECT_COMPONENT_INVENTORY, SYSTEM_DEPENDENCY_MAP, SECURITY_REPORT, SAAS_READINESS_REPORT, DATABASE_AUDIT, API_AUDIT, FRONTEND_AUDIT, BACKEND_AUDIT, INTEGRATION_AUDIT; актуализированы DEFECT_REGISTER, AUDIT_MASTER_REPORT, TEST_ENVIRONMENT, MERGE_READINESS, README.
- **Примечание:** юнит-контур (вызов маршрутов вне Next-обвязки) не выявил AUDIT-008 — пробой виден только на реальном сервере с реальными двумя тенантами; обоснование обязательности e2e-изоляции в CI.


## 2026-12-22 — Comprehensive Runtime Verification (run-001)

- **Инициатива:** владелец (техзадание «VAR3-QWEN — COMPREHENSIVE RUNTIME AUDIT, EVIDENCE PRESERVATION AND GITHUB AUDIT REGISTRY»).
- **Команда:** независимый аудит (QA Automation / Backend Architecture / Frontend QA / SaaS Security / Integration & Release Readiness).
- **База:** `main` @ `16d9470c`; ветка аудита: `audit/comprehensive-runtime-verification-2026-12-22`; PR в main — без слияния.
- **Охват:** 34 ветки, 12 открытых PR; backend (typecheck/1242 юнит-теста/prod-build/runtime API); frontend (12 браузерных e2e); REST + /api/v1 интеграция; tenant-isolation runtime (2 пользователя, IDOR, switch); security (CSRF/лимиты/роли/traversal/экспорт/секреты); TAC-гейт запуска.
- **Результаты:** 7 дефектов (AUDIT-001…007: 1 High, 4 Medium, 2 Low); tenant-isolation 10/10 PASS на file-драйвере; 9/12 e2e PASS; PostgreSQL-контур BLOCKED (нет СУБД в среде).
- **Артефакты:** этот каталог (`README.md`, `AUDIT_MASTER_REPORT.md`, `AUDIT_HISTORY.md`, `BRANCH_COMPATIBILITY_MATRIX.md`, `DEFECT_REGISTER.md`, `MERGE_READINESS.md`, `TEST_ENVIRONMENT.md`) + `runs/2026-12-22-run-001/` (RUN_REPORT, доменные отчёты, branch-results.csv, evidence/).
- **Примечание:** артефакты более ранней сессии того же дня (`workspace/run-evidence*`, 09:19–09:34, сервер с неизвестной конфигурацией) — сохранены в evidence/ прогона; зафиксированный там межарендаторский IDOR НЕ воспроизведён контролируемым прогоном (статус NOT REPRODUCIBLE, см. RUN_REPORT §6).

## 2026-12-15…2026-12-21 — публикации на ветках (вне main)

- `audit/transactional-core-v1.3` (2026-12-15): ревизия v1.3 — 11 файлов.
- `audit/transactional-core-v1.4` (2026-12-15): ревизия v1.4 — 26 файлов.
- `audit/transactional-core-v1.5` (2026-12-15): несвязанная git-история (orphan root) — 0 файлов diff.
- `audit/transactional-core-v1.5.1` (2026-12-15): полная публикация v1.5.1 — 53 файла (REVIEW_FINDINGS, SECURITY_CONTRACT, SECURITY_RLS_MATRIX, THREAT_MODEL, TEST_TRACEABILITY, результаты PG16/17 ×3 прогона).
- `audit/block-a-independent-security-audit-publication` (2026-12-21): Block A независимый security-пакет — 24 файла; 18 фиксаций вне main.

## 2026-12-17 — W-2.0 final audit (в main)

- Каталог: `docs/audits/w2-0-final-audit/` (FINAL_AUDIT_REPORT, FINDINGS_REGISTER F-01…F-09, SECURITY_REVIEW, TEST_EVIDENCE, REQUIREMENTS_TRACEABILITY, OPEN_QUESTIONS, AUDIT_CHANGELOG).
- Объект: `review/w2-0-close-documents` @ `25dad022`; итог: 0 Critical/High/Medium, 1 Low (F-02), 7 Informational.
- **Статус:** закрыт; регистр F-01…F-09 действует исторически.

## 2026-12-1x — W-0.1 Infrastructure readiness (в main)

- Каталог: `docs/audits/w-0.1-infrastructure-readiness/` (ACCEPTANCE_MATRIX, ENVIRONMENT_INVENTORY, L1_TEST_RESULTS, MONITORING, PITR_DESIGN, POSTGRES_16_17_MATRIX, RESTORE_DRILL_REPORT, RISKS_AND_LIMITATIONS, SHA256SUMS, artifacts/).
- **Статус:** закрыт; материалы сохранены.
