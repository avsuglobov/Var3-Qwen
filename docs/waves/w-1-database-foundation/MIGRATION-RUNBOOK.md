# MIGRATION-RUNBOOK — применение TC-0101…TC-0108 (волна W-1)

Процедура применения фазы 01 «Database Foundation» к целевой БД. Применение —
только через административный deploy-принципал (суперпользователь `postgres`,
документированное исключение LOGIN-контракта v1.5.1 §1c) и только после
отдельного разрешения владельца. Runtime-роли DDL выполнить не могут
(MIGRATION-01…05).

## 1. Предусловия (все обязательны; любой FAIL — стоп)

1. Целевая БД: PostgreSQL 16.x или 17.x, `server_encoding=UTF8`,
   `max_prepared_transactions = 0`, расширение `pgcrypto` доступно
   (проверяется самой TC-0101, fail-closed; параметры сервера раннер НЕ
   меняет — любое изменение серверной конфигурации согласовывается с
   администратором БД отдельно).
2. Существующая legacy-схема `public` не затрагивается: приложение продолжает
   работать в `public`, новая схема `app` создаётся рядом. Пересечений имён
   между схемами нет.
3. Единственный допускаемый привилегированный LOGIN — кластерный
   bootstrap-принципал `postgres`. Любая другая привилегированная LOGIN-роль
   прерывает TC-0108 (fail-closed, LR-15).
4. Клон ветки `implementation/w-1-database-foundation`; целостность срезов
   проверена: `python3 infra/txcore/verify_reference_slices.py` (OK по всем
   TC-0102…TC-0108 против ветки аудита @ `7c1d932`).
5. Снимок/бэкап целевой БД снят ДО применения (см. ROLLBACK-RUNBOOK §1) и
   восстановление проверено.
6. **Пароли LOGIN-ролей** — см. §5: согласование с администратором БД
   выполнено ДО применения к любой общей среде (staging/production).

## 2. Применение

```bash
# 0) (опционально) показать, что будет применено
python3 infra/txcore/migrate.py --dsn "postgresql://postgres@HOST:PORT/DB" --list

# 1) применить TC-0101…TC-0108 строго по порядку (раннер сам гарантирует)
python3 infra/txcore/migrate.py --dsn "postgresql://postgres@HOST:PORT/DB"
```

Ожидаемый вывод (сокращённо):

```
journal: 0 applied, 8 pending (of 8)
applying TC-0101 «migration-ledger-env» (sha256 f36449f7088e643c…)
  NOTICE:  TC-0101: role aiws_app does not exist yet — SPEC §3.3 timeout checks DEFERRED to TC-0108 (recorded by the migration runner)
applied  TC-0101 in … ms
… (TC-0102 … TC-0107) …
applying TC-0108 «security-layer» (sha256 de0bb23d80fe72ba…)
  SPEC §3.3: aiws_app timeouts applied at TC-0108 (deferred from TC-0101 — role did not exist at TC-0101)
applied  TC-0108 in … ms
done: 8/8 migrations applied and journal-verified
advisory lock released
```

Свойства раннера (контракт W-1 §5): строгая последовательность TC-0101…TC-0108;
журнал `migration.schema_migrations (id, name, checksum sha256, applied_at,
applied_by, duration_ms)` пишется В ТОЙ ЖЕ ТРАНЗАКЦИИ, что и DDL миграции
(частично применённая миграция не может числиться применённой); checksum
каждой применённой миграции сверяется с файлом (расхождение — немедленный
стоп); применённые с совпадающим checksum пропускаются (идемпотентный
повтор); каждая миграция выполняется атомарно в одной транзакции;
`lock_timeout=5s` + ограниченные повторные попытки (блокировки/дедлоки);
advisory-lock (ключ `730517342021`) сериализует конкурентные раннеры;
fail-closed при неизвестном состоянии журнала (неизвестные ID, пропуски,
нарушение порядка); нетранзакционные операции (CREATE INDEX CONCURRENTLY,
ALTER SYSTEM, CREATE/DROP DATABASE, VACUUM, CLUSTER, REINDEX CONCURRENTLY,
REFRESH MATERIALIZED VIEW CONCURRENTLY) отклоняются предсканом — миграции
фазы 01 их не содержат и не требуют.

## 3. Верификация после применения (все обязательны)

```bash
# 3.1) журнал: ровно 8 строк в порядке TC-0101…TC-0108
psql … -c "SELECT id, name, left(checksum,16) AS checksum, applied_at, applied_by, duration_ms FROM migration.schema_migrations ORDER BY id"

# 3.2) состав: 59 таблиц, все с RLS ENABLE+FORCE, 64 индекса среза и пр.
psql … -c "SELECT count(*) FROM pg_tables WHERE schemaname='app'"                       -- 59
psql … -c "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='app' AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity"  -- 59

# 3.3) каталожная эквивалентность эталону v1.5.1 (строит эталонную БД в этом
#      же кластере и сравнивает 13 секций каталога; см. DRIFT-CHECK.md)
python3 infra/txcore/drift_check.py --target "postgresql://postgres@HOST:PORT/DB" --build-reference
# ожидается: security drift-check: PASS — 0 contract difference(s), 0 SPEC §3.3 difference(s)

# 3.4) таймауты SPEC §3.3 для aiws_app (5s/2s/30s)
psql … -c "SELECT setconfig FROM pg_db_role_setting s JOIN pg_roles r ON r.oid=s.setrole WHERE r.rolname='aiws_app'"

# 3.5) полная L1-матрица v1.5.1 на целевой среде (264, TX_ONLY по версии) —
#      при приёмке волны (см. ACCEPTANCE-MATRIX.md; CI делает это на PR)
```

## 4. Что НЕ делает W-1

Не переключает приложение на схему `app`; не переносит данные; не создаёт
Tenant'ов/Workspace'ы; не провижинит TAC-ключ (TC-0301, W-2); не включает
Transaction Manager; не меняет `public`; не применяет TC-0109 (OAD-18);
не меняет параметры сервера.

## 5. Пароли LOGIN-ролей (БЛОКИРУЮЩЕЕ УСЛОВИЕ)

TC-0108 создаёт восемь LOGIN-ролей контракта (`app_login`, `op_login`,
`op2_login`, `op3_login`, `ro_login`, `bi_login`, `ga_login`, `ga2_login`)
БЕЗ паролей — это осознанная особенность тестовой среды контракта v1.5.1
(§1c.6). Для общих сред (staging/production):

1. Администратор БД задаёт уникальный пароль каждой роли по защищённому
   каналу (`ALTER ROLE … PASSWORD …`); пароли не попадают в SQL-файлы,
   репозиторий, CI-логи и артефакты; единый пароль для всех ролей запрещён.
2. До установки паролей применение W-1 к общим средам НЕ выполняется —
   готовность не имитируется. Повторное применение TC-0108 НЕ сбрасывает
   пароли (контракт нормализует только атрибуты/членства/ACL, не credentials).
3. Хранение/ротация credentials — зона администратора БД/владельца
   (рекомендация v1.5.1 MIGRATION_REQUIREMENTS §2b).

## 6. Известные особенности

- TC-0102…TC-0107 — дословные срезы `txcore_schema.sql` (порядок внутри срезов
  сохранён); единственное отличие от порядка эталонного файла — группа J
  (TAC-хранилище, последняя секция эталона) входит в TC-0103: она не зависит
  от групп C…G и наоборот; итоговое каталожное состояние доказуемо идентично
  (W1-03, sha256 снапшота совпадает с эталонным на PG16 и PG17).
- Группа J-таблиц (`actor_context_keys`, `actor_context_nonces`,
  `actor_sessions`) после TC-0108 недоступна runtime-ролям: deny-all RLS +
  отсутствие грантов; доступ только из SECURITY DEFINER-функций.
- `recovery_log` и `lead_events` НЕ считаются append-only (без TC-0109/OAD-18):
  фактическая защита — GRANT (recovery_log) и RLS (lead_events).
- Повторное применение TC-0108 (или `txcore_security.sql` целиком) безопасно:
  снапшот детерминирован, 0 drift (REPEAT-01…03; W1-05b/05c/22d).
