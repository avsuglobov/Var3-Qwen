# OFQ-1 — Матрица тестирования и приёмки корректирующей SQL-волны

**Статус:** DRAFT / NOT RUN. Все тесты ниже — критерии будущей реализации; ни один прогон настоящим документом не заявляется.  
**Связанный документ:** [OFQ1_CORRECTIVE_SQL_WAVE_SPEC.md](OFQ1_CORRECTIVE_SQL_WAVE_SPEC.md).

| ID | Проверка | Ожидаемый результат | Среда | Блокирует приёмку |
|---|---|---|---|---|
| OFQ1-PRE-01 | Подтверждение топологии DB targets | Sanitized evidence: dev/test/staging/production mapped to separate DB targets; no environment mixing in one DB | read-only deployment/config audit | Да |
| OFQ1-PRE-02 | Каталоговая проверка существующего индекса | Отсутствие либо точное валидное определение; invalid/mismatch → STOP | PG16/17 | Да |
| OFQ1-PRE-03 | Инвентаризация активных строк | Список безопасных key_id/created_at; секреты не читаются | PG16/17 | Да |
| OFQ1-PRE-04 | Duplicate pre-check | count ≤ 1; count > 1 вызывает STOP без изменения данных | PG16/17 | Да |
| OFQ1-LOCK-01 | In-flight writer до lock | Wave ждёт в пределах настроенного bound либо fail-closed; pre-check не выполняется до получения lock | PG16/17 | Да |
| OFQ1-LOCK-02 | Concurrent INSERT во время окна | Запись блокируется до COMMIT; не может вклиниться между pre-check и DDL | PG16/17 | Да |
| OFQ1-LOCK-03 | Lock timeout / SQLSTATE 55P03 | Полный rollback, безопасный retry policy, никаких частичных изменений | PG16/17 | Да |
| OFQ1-DDL-01 | Успешное создание индекса | Точное имя, schema/table, UNIQUE, btree, ключ и predicate | PG16/17 | Да |
| OFQ1-DDL-02 | Duplicates обнаружены внутри заблокированной транзакции | ROLLBACK, индекс/журнал отсутствуют, исходные строки не изменены | PG16/17 | Да |
| OFQ1-DDL-03 | Принудительный отказ DDL | Полный rollback и диагностируемая причина | PG16/17 | Да |
| OFQ1-CAT-01 | Catalog validity | indisvalid/indisready/indislive = true; definition matches | PG16/17 | Да |
| OFQ1-CAT-02 | Invalid same-name artifact | Не считается успехом; wave останавливается, нет слепого IF NOT EXISTS/DROP/REINDEX | PG16/17 | Да |
| OFQ1-BHV-01 | First active key | Успешно | PG16/17 | Да |
| OFQ1-BHV-02 | Second active key via accepted adapter | 23505; no partial state | PG16/17 | Да |
| OFQ1-BHV-03 | Second active key via raw SQL | 23505 | PG16/17 | Да |
| OFQ1-BHV-04 | UPDATE disabled→active | 23505 при уже существующем активном ключе | PG16/17 | Да |
| OFQ1-BHV-05 | Concurrent provisioning pair | Ровно одна транзакция commit-ит активный ключ | PG16/17 | Да |
| OFQ1-BHV-06 | Retired/disabled predecessor | Не блокирует создание нового допустимого активного ключа | PG16/17 | Да |
| OFQ1-ROLE-01 | Runtime principal | Не имеет DDL/provisioning прав; чтение runtime работает | PG16/17 | Да |
| OFQ1-JRN-01 | Journal atomicity | DDL + отдельная corrective-wave journal row commit/rollback атомарны | PG16/17 | Да |
| OFQ1-JRN-03 | Runner allowlist and target verification | Arbitrary SQL rejected; only pinned OFQ wave IDs/checksums; target DB identity mismatch fails closed | PG16/17 | Да |
| OFQ1-JRN-04 | W-1 isolation | migrate.py, TC-0101…TC-0108 and migration.schema_migrations unchanged | static diff + PG16/17 | Да |
| OFQ1-JRN-02 | Existing W-1 journal unchanged | TC-0101…TC-0108 записи не изменены; OFQ-1 не добавлен в migration.schema_migrations | PG16/17 | Да |
| OFQ1-REC-01 | Crash/rollback before commit | Исходное состояние; нет индекса и application record | PG16/17 | Да |
| OFQ1-REC-02 | Crash after commit before post-check | Повторный запуск диагностирует валидный индекс и согласованный journal, без повторного DDL | PG16/17 | Да |
| OFQ1-REC-03 | Journal/catalog drift | STOP; no auto-repair | PG16/17 | Да |
| OFQ1-SEC-01 | Secret hygiene | 0 secrets/fingerprints/DSNs in SQL, argv, env, logs, artifacts | CI + PG16/17 | Да |
| OFQ1-REP-01 | Reproducibility | Clean checkout, pinned PG16/17, run IDs, safe logs, owned ephemeral clusters | CI | Да |

**Обязательное разделение evidence:** F06/F08 ранее опубликованные design-level эмпирические киты не заменяют эти acceptance tests будущей SQL-волны. Все строки выше сейчас NOT RUN. Для каждой реализации фиксировать точный commit SHA, версии PostgreSQL, job/run IDs, exit status, артефакты и отсутствие секретов.

## Запреты

- Не применять миграцию к staging/production.
- Не менять W-1 migration runner или журнал TC-0101…TC-0108.
- Не изменять принятый W-2.1.1a adapter/test suite.
- Не исправлять дубли автоматически.
- Не публиковать реальные секреты, fingerprints, DSN или закрытые operational records.
