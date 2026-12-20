# W2_TEST_ACCEPTANCE_MATRIX — Тестовая матрица приёмки W-2

**Статус:** проект матрицы подэтапа W-2.0 (без исполнения). Точные тест-ID и сценарии — из утверждённой спецификации (Implementation Spec v1.0.1 §7/§8; Testing and Acceptance Plan §3/§4/§7/§8; OAD-04 §12 T-04-01…15; эталон v1.5.1 `run_tests.py` — дословные описания ACT/SPOOF). **Смысл тестов не меняется без отдельного решения владельца.**
**Правила исполнения:** реальный PostgreSQL 16 **и** 17 (не mock-замена); строгий expected==actual; fail-closed; failed/skipped/flaky не скрываются и не объявляются успешными; секреты в CI отсутствуют (staging-прогоны — после закрытия D-11).

---

## 1. Обязательные группы волны W-2 (гейт по TESTING §7, стр. 116)

**W-2: ACT/SPOOF (L1-регресс 264); TAC-01…TAC-10; TM-01…TM-12; IMPL-SEC-01…04; IMPL-TX-09…11; IMPL-OPS-05, 08.**

Разбивка L1-матрицы 264 (эталон v1.5.1, `TEST_TRACEABILITY_MATRIX.md` строки 9–34; подтверждено статическим подсчётом `run_tests.py`: 253 явных + 11 генерируемых IMM-циклом + 1 contingency = 264):

| Группа L1 | Кол-во | Группа L1 | Кол-во |
|---|---|---|---|
| BASE-01…06 | 6 | UNX-01…10 | 10 |
| RLS-01…45 + RLS-NULL-01…04 | 49 | LR-01…17 | 17 |
| OP-01…10 | 10 | SD/ROLE/GRANT/MIGRATION | 20 |
| SCOPE-01…11 | 11 | TM-01…25 | 25 |
| **SPOOF-01…07** | 7 | TM-UNKNOWN/RECOVERY/FENCE | 5 |
| **ACT-01…18** | 18 | OUTBOX+IDEMPOTENCY | 4 |
| SGR-01…15 | 15 | FK-01…16 + DELETE-01…14 | 30 |
| IMM-00…13 | 14 | REPEAT-01…03 | 3 |
| SM-01…06 | 6 | OWN-01…14 | 14 |

Групп `TX-*`, `POOL-*`, `SEC-*` как префиксов в эталоне **не существует** (транзакционные проверки — TM-*/TM-UNKNOWN/TM-RECOVERY/TM-FENCE/IDEMPOTENCY/OUTBOX/UNX; гигиена пула — ACT-12/13 + IMPL-SEC-04/T-04-09). L1 264/264 — уже принятая база W-1; в W-2.4 пере-прогоняется после каждой затрагивающей изменения (L1 повторно после КАЖДОЙ миграции, затрагивающей RLS/гранты — PD §23).

---

## 2. ACT-01…18 (дословно из `run_tests.py`:1669–1753; ожидания — точно как в эталоне)

| ID | Сценарий | Ожидание |
|---|---|---|
| ACT-01 | forged signature rejected | err 42501 |
| ACT-02 | nonce replay rejected | err 42501 |
| ACT-03 | expired context rejected (until −5 c) | err 42501 |
| ACT-04 | context beyond max TTL rejected (+3600 c) | err 42501 |
| ACT-05 | unknown signing key rejected (key_id='no-such-key') | err 42501 |
| ACT-06 | set_config GUC spoof has NO effect on visibility | (n_before, n_before) |
| ACT-07 | runtime cannot mint a context for another user (no secret) | err 42501 |
| ACT-08 | viewer cannot escalate via GUC spoof (visibility unchanged) | (v1, v1) |
| ACT-09 | invited (not activated) member sees no tenant data | 0 строк |
| ACT-10 | suspended membership loses access immediately (durable re-check) | 0 строк |
| ACT-11 | multi-tenant user: context tenant pins visibility | (exp_ta, exp_tb) |
| ACT-12 | session isolation: another session has no context | (None,) |
| ACT-13 | clear: fn_actor_session_clear drops the context (fail closed) | 0 строк |
| ACT-14 | signing key table is invisible to runtime | err 42501 |
| ACT-15 | runtime cannot INSERT session rows directly | err 42501 |
| ACT-16 | fn_operator_establish refused without trusted binding (app login) | err 42501 |
| ACT-17 | operator without grant sees nothing even with context | 0 строк |
| ACT-18 | operator context + approved tenant-wide grant opens the tenant | полное число строк tenant |

Соответствие обязательному перечню задания §6 (TAC): неверная подпись = ACT-01; истёкший контекст = ACT-03; повторное использование nonce = ACT-02; подмена Tenant = ACT-11/TAC-06; подмена Workspace = TAC-06; подмена пользователя = ACT-07; подмена роли = ACT-08 (роль в токене отсутствует — эскалация через GUC инертна); чужой ключ окружения = TAC-07/TAC-08; отсутствие ключа = TAC-01; ротация ключей = T-04-11; отзыв ключа = T-04-12/ACT-05.

## 3. SPOOF-01…07 (дословно из `run_tests.py`:848–880)

| ID | Сценарий | Ожидание |
|---|---|---|
| SPOOF-01 | spoofed app.operator_id does not widen RLS scope (still op1's grants) | 3 |
| SPOOF-02 | spoofed app.operator_id ignored: issuer stays trusted binding | OP2 |
| SPOOF-03 | issuer recorded from trusted identity (GUC matches) | OP2 |
| SPOOF-04 | revoked binding: lifecycle fn refused (no trusted identity) | err 42501 |
| SPOOF-05 | binding restored: lifecycle fn works again | ("ok",(True,)) |
| SPOOF-06 | beneficiary (op3) cannot approve own grant | err 23514 |
| SPOOF-07 | operator cannot SET ROLE into aiws_grant_admin | err 42501 |

## 4. TAC-01…TAC-10 (новые наборы v1.0.1 §8.2; гейт W-2, staging, после OAD-04)

| ID | Сценарий | Ожидание |
|---|---|---|
| TAC-01 | SELECT секрета под app_login | отказ (ACT-14/LR-12) |
| TAC-02 | INSERT/UPDATE actor_context_keys из приложения | отказ |
| TAC-03 | токен после истечения until | 42501 / 0 строк |
| TAC-04 | повторный establish с тем же nonce | отказ (ACT-02) |
| TAC-05 | подмена actor_id | отказ до БД + алерт |
| TAC-06 | TAC чужого tenant/workspace (валидная подпись) | 0 строк/отказ (RLS-03/04) |
| TAC-07 | retired/несуществующий key_id | отказ (ACT-05) |
| TAC-08 | два key_id в окне дренажа | детерминизм по key_id |
| TAC-09 | сканирование логов/CI/журнала/дампов | 0 вхождений секрета |
| TAC-10 | until > now()+120 c | отказ |

## 5. TM-01…TM-12 (новые наборы v1.0.1 §8.3; гейт W-2 — юниты, W-4 — pilot)

| ID | Сценарий | Ожидание |
|---|---|---|
| TM-01 | claim / attempt_count +1 | ровно +1 |
| TM-02 | reconciliation → failed | статус failed + audit |
| TM-03 | reconciliation → expired | статус expired + audit |
| TM-04 | атомарный re-arm failed→registered | атомарно, attempt_count сохраняется |
| TM-05 | expired→committed, эффект ×1 | ровно один эффект |
| TM-06 | два параллельных retry | один executing |
| TM-07 | другой hash | 409 |
| TM-08 | attempt_count=10 | 410 |
| TM-09 | запрещённые переходы | 23514 |
| TM-10 | fencing quarantine | 0 записей со старой generation |
| TM-11 | Unknown COMMIT → один эффект | receipt существует/отсутствует по правилам §5.4 |
| TM-12 | committed иммутабелен | 23514 по каждому полю |

Примечание: L1-группа v1.5.1 «TM-01…25» — другая серия (прогоняется в составе L1 264); для избежания коллизии в CI-именах использовать квалификаторы `TM-L1-*` / `TM-IMPL-*` (решение D-09).

## 6. IMPL-группы волны W-2 (Testing §3–§4; Security Plan §2)

| ID | Сценарий | Ожидание |
|---|---|---|
| IMPL-SEC-01 | попытка `pool.query('UPDATE app.…')` вне tx/workers | lint/CI блокирует; в рантайме — RLS-отказ без TAC |
| IMPL-SEC-02 | TAC не кэшируется между запросами | каждый запрос — новый токен/nonce |
| IMPL-SEC-03 | 42501 не ретраится (2 разных nonce в логах) | alarm на рост |
| IMPL-SEC-04 | запрос A (tenant A) → release → запрос B (tenant B) на том же соединении | B видит только tenant B (clear отработал) |
| IMPL-TX-09 | reconciliation по правилам + audit | статусы/аудит соответствуют §5.3 |
| IMPL-TX-10 | reconciliation vs executor | FOR UPDATE сериализует; двойного эффекта нет |
| IMPL-TX-11 | fencing quarantine | новые TX-2 не стартуют после commit quarantine |
| IMPL-OPS-05 | Failover / рестарт PG | TX-протокол корректно классифицирует; TAC пере-establish |
| IMPL-OPS-08 | Пул соединений | нет утечек; clear-on-return; R-14-impl |

## 7. T-04-01…15 (OAD-04 §12 — секрет TAC; часть входит в W-2.1/W-2.2)

| ID | Сценарий | Ожидание |
|---|---|---|
| T-04-01 | провижининг ключа по runbook | строка ключа + delivery; журнал без секрета |
| T-04-02 | SELECT secret под app_login | отказ |
| T-04-03 | запрос без токена | 0 строк |
| T-04-04 | поддельная подпись | 42501 |
| T-04-05 | повтор nonce | 42501 |
| T-04-06 | … (позитивные establish-проверки) | по OAD-04 §12 |
| T-04-07 | unknown/retired key_id | отказ |
| T-04-08 | подмена GUC app.actor_id без TAC | инертны; 0 строк |
| T-04-09 | гигиена пула (clear-on-return) | контекст снят |
| T-04-10 | … (TTL-границы) | по OAD-04 §12 |
| T-04-11 | плановая ротация (6 шагов) | оба ключа в окне; детерминизм |
| T-04-12 | аварийная ротация (компрометация) | retired немедленно; окно 42501 |
| T-04-13 | сканирование артефактов | 0 вхождений секрета |
| T-04-14 | провижининг/ротация из runtime-сессии | пути нет (deny-all) |
| T-04-15 | прямой INSERT в actor_sessions из runtime | отказ (ACT-15) |

## 8. Сценарии пула из задания W-2 §6 (обязательные; отображение)

| Сценарий задания | Покрытие | Примечание |
|---|---|---|
| Повторное использование соединения | IMPL-SEC-04 (A→release→B) | + ACT-12/13 |
| Rollback с последующим новым запросом | TM-08 (L1: known ROLLBACK → registered) + IMPL-SEC-04 | статус registered, контекст снят clear |
| Исключение до установки контекста | TM-группа юнитов tx/tm.ts | ROLLBACK; nonce не потреблён (INSERT откатился) |
| Исключение после установки контекста | TM-группа юнитов + ACT-13 | ROLLBACK; clear-on-return обязателен |
| Отмена запроса (statement timeout) | IMPL-OPS-05/08; deployment timeouts из `TRANSACTIONAL_CORE_IMPLEMENTATION_SPEC.md` v1.0.1 §3.3 | 5s/2s/30s |
| Таймаут | lock_timeout 2 s → 409 busy | TM-группа |
| Аварийное завершение транзакции | UNX-01…10 (L1) + TM-11 | Unknown COMMIT-протокол |

## 9. Матрица соответствия подэтапам и средам

| Подэтап | Тесты | Среда |
|---|---|---|
| W-2.1 | T-04-01…03, 07, 11, 12, 13, 14 (провижининг/ротация/гигиена); юниты ключей | локальные эфемерные PG (без журнала); staging — только после D-11 и отдельного разрешения |
| W-2.2 | ACT-01…18, SPOOF-01…07 (L1 на БД с провижененным ключом), TAC-01…10, IMPL-SEC-02…04 + IMPL-TAC-06…08, T-04-04…06, 08…10, 15 | staging PG 16 и 17 (пароли LOGIN-ролей установлены — предусловие) |
| W-2.3 | TM-01…12 (юниты), IMPL-SEC-01/04, IMPL-TX-09…11, IMPL-OPS-08, reconciliation-стабильность 24 ч | staging PG 16 и 17 |
| W-2.4 | L1 264/264 пере-прогон, drift-check без изменений, CI-гейты W-2 (PG16/17), совместимость с W-1 (W1-suite пере-используется) | CI + staging |
| W-2.5 | Полная матрица: все группы §2–§8; конкурентные транзакции; pool hygiene; ротация TAC (T-04-11/12 на staging); rollback/отказоустойчивость; негативные | staging PG 16 и 17; итоговый отчёт приёмки |

## 10. Критерии PASS/FAIL (без исключений)

- **PASS** = строгое совпадение expected==actual на реальном PostgreSQL; артефакт прогона (run_id, версии, полный лог) приложен; все обязательные джобы CI присутствуют и зелёные.
- **FAIL** = любое расхождение, skipped, flaky, отмена джоба, mock-замена реального PG, отсутствие шага/маркера (для CI — grep-маркеры вида `ALL NEGATIVE DRIFT TESTS PASSED`), скрытие отказа. Тест не объявляется успешным, если реально не выполнялся.
- Отрицательные тесты **обязательны** (спуфинг/релей/TTL/ротация/отсутствие секрета): отсутствующий негативный тест = незакрытый критерий.
- PG 16 **и** PG 17 — оба обязательны (в эталоне 16.16/17.12; CI — PGDG 16/17).
- L1-прогон обязателен повторно после любых изменений, затрагивающих RLS/гранты; RLS не ослабляется ради прохождения.
- Значения TTL в harness эталона (ключ max_ttl 1800 / TAC_TTL 600) — тестовые; прод-ключ ≤300 с, стартовое 120 с (R-16 — учесть при переносе фикстур).

## 11. Ограничения честности (зафиксировано в W-2.0)

1. Построчные определения ACT-01…18/SPOOF-01…07 приведены из `run_tests.py` эталонной ветки (проверено чтением строк 848–880 и 1669–1753); полные expected/actual прогона v1.5.1 — в `results_16/17_run1-3.json` эталонной ветки (доступны для сверки).
2. Нормализация test-ID: IMPL-SEC-01…04 определены в TESTING_AND_ACCEPTANCE_PLAN §3; IMPL-TAC-06…08 определены в SECURITY_IMPLEMENTATION_PLAN §2.2 как pool-hygiene. Обозначение IMPL-TAC/SEC-01…04 не является каноническим; новые ID не вводятся.
3. Сценарий «использование контекста после завершения транзакции» в утверждённом контракте = контекст соединения с TTL + clear-on-return (не transaction-local GUC — см. D-05); соответствующие тесты — ACT-12/13 и IMPL-SEC-04.

## Evidence classification supplement — 2026-12-20

Verified baseline: `6a390a94ff57a718a5faf9b680ecd3dec37bbc4a`.

Classify evidence separately: **IMPLEMENTED AND MERGED**, **SPECIFICATION ONLY**, **TESTED IN ISOLATED CI**, **NOT RUN / NOT VERIFIED**, **BLOCKED BY OWNER DECISION**, and **OPERATIONALLY VERIFIED**. Operational verification requires evidence from an explicitly authorized operational environment; CI cannot satisfy this category. Do not combine PR #69 W-2.1.1a adapter acceptance with OFQ-1 PR #80–#102 helper increments or mark W-2.2/W-2.3 runtime scenarios PASS based solely on helper unit tests. SKIPPED, NOT RUN and BLOCKED are never PASS.
