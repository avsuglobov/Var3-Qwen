# REQUIREMENTS_TRACEABILITY — матрица трассируемости аудита W-2.0

**Дата:** 2026-12-17. Каждая строка: требование (направление аудита) → источник требования → выполненная проверка → результат.

## A. Архитектурная согласованность

| # | Требование | Источник | Проверка | Результат |
|---|---|---|---|---|
| A-1 | Соответствие Transactional Core Implementation Spec v1.0.1 | комплект v1.0.1 | чтение SPEC §3/§4/§5; сверка заявлений W-2 документов с §4.1–4.5, §5.1–5.8, §12 | ✓ соответствие |
| A-2 | Согласованность OAD-01…04 (реестр ↔ журнал ↔ шапки ↔ README) | D-01 (W-2.0-CLOSE) | grep-сверка статусов «УТВЕРЖДЕНО (PR #63, b1dfd3b)» во всех 4 source-of-truth | ✓ синхронизированы |
| A-3 | Правомерность синхронизации статусов | DECISION-LOG.md (правило) | GitHub API: PR #63 merged=true, merged_by=avsuglobov, 2026-12-16, 11 файлов комплекта (+1690) | ✓ правило «утверждение = merge PR W-0.2» выполнено |
| A-4 | DECISION-LOG: записи D-OAD-01…04 согласованы с телами OAD | комплект W-0.2 | сопоставление полей «Статус/Класс/Гейт» | ✓ |
| A-5 | Непротиворечивость W-1 ↔ W-2 | WAVE-APPLICATION.md, W2_READINESS_REPORT §8 | сверка зависимости «W-1 ПРИНЯТА (PR #64, 26/26 checks)» с API | ✓ |
| A-6 | Нет смешения W-2/W-3 | ROADMAP W-2, W2-доки | проверка scope: tx/, tac/, TC-0301; W-3 — «Не начата (запрещено)» | ✓ |
| A-7 | Границы TAC/TM корректны | SPEC §4/§5, W2_IMPLEMENTATION_DESIGN | сопоставление модулей и протоколов | ✓ |
| A-8 | Нет несанкционированных архитектурных изменений | diff main→review | покоммитный разбор 24 коммитов (16 файлов, docs-only); тела OAD-записей не менялись | ✓ |
| A-9 | Контракт v1.5.1 неизменен | SHA256SUMS.txt эталона | sha256: TC-0108 = эталонный txcore_security.sql (`de0bb23d…`); срезы TC-0102…07 = 212 операторов эталонного txcore_schema.sql (множество идентично) | ✓ |

## B. TAC и безопасность

| # | Требование | Проверка | Результат |
|---|---|---|---|
| B-1 | Actor context connection-bound (не transaction-local GUC) | чтение TC-0108: actor_sessions(backend_pid, server_start); fn_session_context фильтр по backend_pid+server_start+expires | ✓ |
| B-2 | TX-2: establish внутри транзакции; clear при возврате соединения | SPEC §4.1/§5.2, OAD-04 §9, SQL fn_actor_session_clear (DELETE по backend_pid) | ✓ (проект) / SQL готов |
| B-3 | GUC не является аутентификацией | SQL-контракт: решений по GUC нет; ACT-06/08 — инертность; THREAT_MODEL v1.5.1 вектор 5 | ✓ |
| B-4 | HMAC-SHA256 + nonce + TTL + fail-closed | разбор fn_actor_establish (public.hmac; unique_violation→42501; max_ttl_seconds; неизвестный ключ→42501) | ✓ |
| B-5 | `actor_context_keys`: runtime не читает секрет из БД | OAD-04 (инвариант P0-2); в web/ ссылок на actor_context_keys нет | ✓ |
| B-6 | SECURITY DEFINER/INVOKER и guard-функции — точные счётчики | программный разбор SQL: 16 SD + 5 SI (fn_session_*) у rls_helper; 11 guard у migrator (9 явных + 2 неявных); 32 всего; эталонный SECURITY_CONTRACT:86 подтверждает INVOKER fn_session_* | ✓ D-06 верен |
| B-7 | Роли и границы runtime | SPEC §3; 6 NOLOGIN + 8 LOGIN; BYPASSRLS только у rls_helper; матрица исполнения, EXECUTE отозван у PUBLIC | ✓ |
| B-8 | Изоляция секретов сред (D-02) | W2_OPEN_DECISIONS D-02 (принято 2026-12-17): раздельные значения/keyring на dev/test/staging/prod; prod недоступен разработчикам/CI/staging | ✓ (решение зафиксировано; реализация — W-2.1) |
| B-9 | Provisioning/delivery/rotation/revoke спроектированы | OAD-04 §6–§8 (runbook, дренаж, retired_at) | ✓ (дизайн); не выполнялись — верно для W-2.0 |

## C. Transaction Manager

| # | Требование | Проверка | Результат |
|---|---|---|
| C-1 | TM отсутствует (проектная фаза) | ls web/lib/server: нет tx/, tac/; grep fn_actor_establish/actor_context_keys в web/ — пусто | ✓ |
| C-2 | Дизайн следует SPEC §5 (TX-1/TX-2, state machine, reconciliation, Unknown COMMIT, fencing, таймауты) | сопоставление W2_IMPLEMENTATION_DESIGN | ✓ |
| C-3 | План W-2.1…W-2.5 с критериями входа/выхода | чтение W2_IMPLEMENTATION_PLAN | ✓ |
| C-4 | Рабочая ветка — от актуального main (D-12) | сверка текста D-12 после правки | ✓ | 
| C-5 | Ошибки/rollback/idempotency описаны | тестовая матрица TM-групп (Rollback→registered; исключение до/после establish; таймауты; UNX-01…10) | ✓ |

## D. Тесты и критерии приёмки

| # | Требование | Проверка | Результат |
|---|---|---|---|
| D-1 | Канонические test-ID | IMPL-SEC-01…04 — TAP §3 (стр. 43–46); IMPL-TAC-06…08 — SECURITY_PLAN §2.2/SEC-POOL; ACT-01…18, SPOOF-01…07 — TAP §7 базовые группы | ✓ |
| D-2 | TM-L1/TM-IMPL квалификация | W2_TEST_ACCEPTANCE_MATRIX: примечание о квалификаторах (D-09) | ✓ |
| D-3 | ACT-06/07/08 семантика | эталон run_tests.py: ACT-06 «GUC spoof NO effect», ACT-07 «runtime cannot mint (no secret)», ACT-08 «viewer cannot escalate» | ✓ новое разделение точно |
| D-4 | CI-доказательства проверены независимо | GitHub API check-runs: PR #64 — 26/26 success; PR #65 — 20/20 success (L1:264 PG16/17 в числе) | ✓ |
| D-5 | Негативные/безопасностные сценарии покрыты матрицей | чтение W2_TEST_ACCEPTANCE_MATRIX (spoof/replay/TTL/pool leak/двойные операции) | ✓ |
| D-6 | Заявления исполнителя отделены от проверяемого | см. TEST_EVIDENCE.md; F-09 — локальные прогоны | ✓ (оговорка зафиксирована) |

## E. Секреты и окружения

| # | Требование | Проверка | Результат |
|---|---|---|---|
| E-1 | Секреты не в Git | сканирование репозитория по паттернам; совпадения — только фейковые значения в tests/* | ✓ |
| E-2 | Секреты не в CI | grep `secrets.` по .github/workflows/* — ноль обращений | ✓ CI без секретов |
| E-3 | .env-примеры без значений | .env.production.example: AIWS_MASTER_KEY/POSTGRES_PASSWORD/BACKUP_ENCRYPTION_KEY — пустые, блокировка пустых | ✓ |
| E-4 | Нет TAC-секрета в env-примерах | web/.env.example — переменных TAC нет | ✓ |
| E-5 | D-11: staging-условия | сверка формулировки «не блокирует W-2.1.0/W-2.1.1-локально; блокирует W-2.2+» с MIGRATION-RUNBOOK (пароли LOGIN) | ✓ |
| E-6 | Provisioning не выполнялся | TC-0301 не существует; реальных ключей нет | ✓ |

## F. Документация и трассируемость

| # | Требование | Проверка | Результат |
|---|---|---|---|
| F-1 | SHA-ссылки валидны | 7 исторических SHA проверены по git-истории (см. FINAL_AUDIT_REPORT §2) | ✓ все существуют и означают заявленное |
| F-2 | Состав PR #65 соответствует §14 | merge-diff: 8 файлов (6 доков + booking.ts + booking.test.ts), +1016/−2 | ✓ |
| F-3 | Даты корректны | b1dfd3b = 2026-12-16 22:10 +0700; 86271a1 = 2026-12-17 05:31Z; d75f0f0 = 2026-12-17 00:27Z | ✓ (см. F-08: 1 с) |
| F-4 | Историческая/актуальная база разведены | все 6 документов W-2 + OAD-шапки | ✓ |
| F-5 | N-1…N-3 честно раскрыты | полнотекстовый поиск + git log --grep | ✓ (см. F-03) |
| F-6 | Кодовые ссылки точны | usage.ts:124–127 (PLAN_LIMITS); postgres.ts:24–26/86/190–194/442–448; auth.ts:423–425; package.json:56 (pg ^8.23.1) | ✓ все выборочно сверены |
| F-7 | ROADMAP W-2 = 12 пунктов, стр. 40–52 | чтение IMPLEMENTATION_ROADMAP.md | ✓ |
| F-8 | THREAT_MODEL: 14 векторов | чтение эталонного THREAT_MODEL.md | ✓ |

**Итог по всем 38 строкам: PASS с замечаниями F-01…F-09 (см. FINDINGS_REGISTER).**
