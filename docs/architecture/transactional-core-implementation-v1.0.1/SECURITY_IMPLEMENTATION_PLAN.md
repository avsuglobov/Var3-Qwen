# SECURITY_IMPLEMENTATION_PLAN — Var3-Qwen Transactional Core Implementation v1.0.1

**Статус:** проектный документ (редакция v1.0.1: §2.3 унифицирован с SPEC §4.2 — P0-2; TTL гармонизирован — C-4). Security-контракт v1.5.1 (`txcore_security.sql`, SECURITY_CONTRACT.md, SECURITY_RLS_MATRIX.md, THREAT_MODEL.md) применяется as-is и не пересматривается; этот документ определяет его внедрение в приложение и эксплуатацию.
**База:** main @ `13a13dcdd36749b759a915612a3653843f0005db`; текущая модель безопасности — cookie-сессии в файлах secrets (F-04), RLS отсутствует, единый принципал БД.

---

## 1. Целевая модель (кратко; эталон — v1.5.1)

- **Роли:** 6 функциональных NOLOGIN (`aiws_migrator`, `aiws_app`, `aiws_readonly`, `aiws_operator`, `aiws_rls_helper` с BYPASSRLS, `aiws_grant_admin`) + 8 LOGIN по контракту §1b/§1c (нормализация атрибутов/членств/прямых ACL при каждом применении security SQL; fail-closed на неизвестную привилегированную LOGIN).
- **RLS:** ENABLE+FORCE на всех 62 таблицах; одна permissive-политика `tenant_workspace_app` для `aiws_app` (tenant AND workspace по durable memberships через `fn_session_*`/`fn_actor_is_*`); оператор — `operator_grant_read/write` по `fn_support_grant_allows`; `migrator_full USING(true)`; отсутствие/истечение контекста = 0 строк (fail closed).
- **TAC:** контекст только через `fn_actor_establish` (HMAC-SHA256, nonce, TTL); GUC инертны. Оператор — `fn_operator_establish` по привязке `operator_accounts.db_principal ↔ session_user`.
- **Функции `aiws_rls_helper`:** 21 функция контекста (16 `SECURITY DEFINER` + 5 `SECURITY INVOKER`), `SET search_path = app, pg_temp`, ноль dynamic SQL, EXECUTE отозван у PUBLIC, точечная матрица исполнения. Ещё 11 guard-функций принадлежат `aiws_migrator`; всего в схеме `app` — 32 функции.

## 2. Внедрение в backend (обязательства приложения)

### 2.1. Выпуск TAC (tac/issuer.ts)
1. Аутентификация пользователя существующим механизмом (cookie-сессия / API-ключ) — до выпуска токена.
2. Backend проверяет по СВОИМ данным соответствие actor/tenant/workspace аутентифицированной сессии; PostgreSQL дополнительно проверит подпись и durable memberships (MIGRATION_REQUIREMENTS §3.2).
3. Подпись: HMAC-SHA256 над `key_id|nonce|<unix-epoch until>|actor|tenant|workspace|scope`, hex, побайтово идентично `fn_actor_establish` (воспроизведение канонизации — юнит-тест на фикстурах v1.5.1 ACT-набора).
4. TTL токена: 120 c (≤ max_ttl ключа 120 c; контрактный потолок max_ttl_seconds = 300, рекомендуется 60–120 — MR §2.2). Nonce: 128-bit CSPRNG, один на запрос, не переиспользуется.
5. Ошибки establish (42501) — не ретраить с тем же nonce; логировать как security-событие (мониторинг: рост 42501 — алерт).
6. Запрещено: кэширование токенов между запросами; выпуск токена без аутентификации; логирование nonce+подписи в паре.

### 2.2. Гигиена пула (tac/pool-hygiene.ts)
- Обёртка пула: при возврате соединения — `SELECT app.fn_actor_session_clear()` в том же соединении (эквивалент DISCARD для контекста; RESET в v1.5.1 ничего не значит).
- Транзакционный режим PgBouncer (если вводится, OAD-20): server_reset_query не полагаться; контроль остатков GUC `app.*` тестом R-14-impl.
- Рестарт PostgreSQL инвалидирует все контексты автоматически (привязка к `pg_postmaster_start_time()`); приложение обрабатывает отказ 42501 повторным establish на новом соединении.

### 2.3. Единая модель получения секрета TAC (унифицировано v1.0.1, P0-2; тождественно SPEC §4.2 = TC-0301 = OAD-04)
- **Источник:** секрет создаётся и мастерится во внешнем защищённом источнике — KMS/secret-manager либо эквивалентный защищённый механизм. Вариант «просто env» безопасным НЕ считается: env допустим только как доставка защищённого deployment-секрета (файл 0600 сервис-аккаунта или инъекция оркестратора) при выполнении гигиены ниже.
- **Провижининг:** доверенный provisioning/deployment-процесс (deploy-принципал; НЕ Next.js runtime) выполняет INSERT строки ключа в `app.actor_context_keys` (контрактное требование: `fn_actor_establish` проверяет HMAC на стороне БД — schema группа J, MR §2.1) и доставляет секрет процессу backend в память (TC-0301). Backend (`tac/keys.ts`) НИКОГДА не читает секрет из БД; в приложении нет административных DB-сессий; провижининг и ротация ключей из runtime недоступны.
- **Runtime-изоляция:** runtime-login'ы не имеют SELECT на `actor_context_keys` (ACT-14, LR-12); SUPERUSER/BYPASSRLS/CREATEROLE у runtime-ролей отсутствуют; таблицы группы J — deny-all для runtime (политик нет).
- **Ротация (MR §2.3):** новый секрет в KMS → provisioning INSERT новой строки `key_id` (enabled) → деплой секрета в backend → дренаж старых контекстов (≤ max_ttl 120 c) → старая строка `retired_at` (без удаления; nonce-история сохраняется); периодичность ≥ 90 дней и немедленно при подозрении компрометации. Ротация не создаёт двусмысленности: `key_id` в payload выбирает ключ; retired/unknown — отказ (ACT-05).
- **Аварийная ротация/восстановление (runbook):** (1) генерация нового секрета в KMS; (2) provisioning новой строки ключа; (3) деплой секрета (rolling restart); (4) подтверждение отсутствия отказов establish; (5) retired старого ключа; (6) audit-запись каждого шага. При подозрении компрометации старого секрета — retired НЕМЕДЛЕННО, до деплоя нового (окно отказов 42501 допустимо, ожидаемо в мониторинге).
- **Гигиена deployment-секрета:** секрет обязан отсутствовать в логах приложения (stdout/stderr), core-дамперах (отключены/отфильтрованы), crash-репортах, диагностических endpoint'ах (вывод env/секретов запрещён; диагностика — за операторской аутентификацией), pg_dump-выгрузках, репозитории и CI-логах.
- **Целевая асимметричная схема** (Ed25519/RSA, приватный ключ только в KMS, в БД — публичный) — OAD-04; перевод — отдельная миграция с обновлением ACT-тестов; до перевода HMAC-секрет в БД защищён deny-all грантами (осознанное контрактное ограничение, THREAT_MODEL §4).

### 2.4. Операторский контур
- Отдельный пул (LOGIN `op_login`/`op2_login`/`op3_login`); привязки `operator_accounts.db_principal` управляются только DB-админом/migrator.
- Доступ к клиентским данным — только через `support_grants` (issue → approve (dual control) → revoke; FOR UPDATE против гонок; аудит `support_grant.*`).
- Поддержка обязана: scope read/read_write, reason 4–1000, срок; истёкший/отозванный — 0 строк.
- Консоль поддержки (новый UI/CLI [NEW]) не требует TAC: контекст через `fn_operator_establish`; ВСЕ обращения аудируются.

## 3. Прикладные security-требования поверх контракта

1. **Единая точка мутаций:** SQL-мутации только из `tx/` и `workers/` (lint-правило, CI) — закрывает риск случайного обхода RLS-контекста прямым SQL без TAC.
2. **Секреты приложения:** `AIWS_MASTER_KEY`/KMS — вне репозитория; существующий AES-256-GCM vault (`web/lib/server/secrets.ts`) сохраняется для интеграционных credentials (plaintext в БД не появляется — колонок нет).
3. **Держание principle of least privilege в CI:** CI-стенды используют отдельные LOGIN (не production-принципалы); тестовые персоны — только allowlist (`evil_login` включён в тестовый контур v1.5.1).
4. **Мониторинг security-событий (минимум):** 42501 от `fn_actor_establish`; отказы RLS (0 строк при живом контексте — счётчик); `support_grant.issued/approved/revoked` в audit; drift-применения security SQL (расписание); `pg_prepared_xacts > 0`.
5. **Периодическое применение security SQL:** по расписанию (cron deploy-канала) не реже 1 раза/сутки — drift-контроль LOGIN-ролей (MIGRATION_REQUIREMENTS §2b.4); любое применение логируется.
6. **Проверки перед каждым production-включением волны:** чек-лист MIGRATION_REQUIREMENTS §7 (SHA256 комплекта, 264/264 на чистых БД, REPEAT без drift, секрет в KMS, allowlist логинов = персонал, мониторинг активен, NOT FIXED/NOT VERIFIED приняты владельцем).

## 4. План security-тестирования (Этап 4 ТЗ; полные сценарии — TESTING_AND_ACCEPTANCE_PLAN.md §3)

Все тесты — обязательные гейты волн; выполняются на staging (PG 16 и 17) после каждой миграции, затрагивающей RLS/гранты (PD §23-требование REPEAT-верификации).

| ID группы | Проверки | Источник | Волна-гейт |
|---|---|---|---|
| SEC-SCHEMA | Установка схемы повторно; частичный отказ; счётчики FK/CHECK/триггеры | BASE-01…06 + [NEW] partial-failure | W-1 |
| SEC-RLS-ISO | RLS-изоляция tenant/workspace (45 сценариев), cross-tenant DML | RLS-01…45 | W-1, W-3 |
| SEC-RLS-NULL | tenant-wide строки (workspace_id IS NULL) | RLS-NULL-01…04 | W-1 |
| SEC-SPOOF | Подмена GUC/идентичности | SPOOF-01…07, ACT-06/08 (GUC-инертность); ACT-07 — отдельная проверка, что runtime не может выпустить контекст без секрета | W-2 |
| SEC-TAC | Поддельная подпись, replay nonce, expired/over-TTL, неизвестный ключ, отсутствие секрета у runtime, изоляция сессий, clear, прямой INSERT в actor_sessions | ACT-01…18 | W-2 |
| SEC-POOL | Утечка контекста между транзакциями пула (вкл. PgBouncer при вводе) | R-14-impl + [NEW] IMPL-TAC-06…08 | W-2 (PgBouncer — OAD-20) |
| SEC-SGR | Lifecycle support grant: выдача/подтверждение/отзыв/истечение/двойной контроль/гонка | SGR-01…15 | W-1, W-3 |
| SEC-OP-SEP | Разделение привилегий операторов; INSERT/DELETE запрещены; grants/operator_accounts read-only | OP-01…10, SCOPE-01…11, GRANT-01…07 | W-1 |
| SEC-ROLE-DRIFT | Дрейф атрибутов/членств/прямых ACL/REPLICATION (реальный отказ); SET ROLE-матрица; fail-closed | LR-01…17, ROLE-01…05, REPEAT-01…03 | W-1 (плюс расписание) |
| SEC-SD | SECURITY DEFINER: search_path, pg_temp shadow, EXECUTE-матрица | SD-01…03, GRANT-06 | W-1 |
| SEC-FORCE | FORCE RLS; `row_security=off` не обходится; owner под политиками | RLS-42/43, MIGRATION-01…05 | W-1 |
| SEC-MIGROLE | Миграции только migrator; runtime DDL запрещён; backfill под migrator_full | MIGRATION-01…05 | W-1 |
| SEC-APP | Уровень приложения: lint-правило SQL-мутаций; TAC не кэшируется; флаги не открывают legacy-запись после freeze | [NEW] IMPL-SEC-01…05 | W-2+ |
| SEC-PUB | Публичные маршруты: токены (pay/rate/widget/hook/avito) не раскрывают данные чужих workspace; booking — OAD-09 | [NEW] IMPL-SEC-06…08 | W-6 |

Каждый тест: ID · требование · сценарий · ожидаемый результат · PASS/FAIL · волна обязательности — таблицы в `TESTING_AND_ACCEPTANCE_PLAN.md`.

## 5. Остаточные риски (честно; наследуются от v1.5.1 THREAT_MODEL §4)

1. Компромисс backend-процесса = валидные TAC-токены (смягчения: KMS, TTL ≤ 300 c, nonce, аудит; полное закрытие — auth-proxy, OAD-19).
2. Симметричный HMAC: секрет в БД под deny-all грантами — контрактное требование проверки подписи `fn_actor_establish` (цель — асимметрия: приватный ключ только в KMS, OAD-04); источник и доставка секрета — строго по единой модели §2.3.
3. PID-reuse в пределах TTL — дисциплина пула (clear-on-return).
4. Сетевые аномалии ниже протокольного уровня — вне контракта (UNX-граница).
5. Нагрузка per-row RLS и PgBouncer — NOT VERIFIED (IMPL-OPS-07, OAD-20).
6. Компромисс DB-админа, управляющего привязками/allowlist, — вне модели (граница доверия).

## 6. Порядок внедрения security-слоя по волнам

| Волна | Что внедряется | Гейт |
|---|---|---|
| W-1 | TC-0102…TC-0108 + полный прогон 264-матрицы + REPEAT + LR | 264/264 × PG16/17; drift-контроль включён в расписание |
| W-2 | tac/issuer + pool-hygiene; SEC-TAC/SEC-POOL на staging | ACT-набор + IMPL-TAC зелёные |
| W-3 | operator_accounts/bindings провижининг; консоль поддержки; SEC-SGR живой прогон | SGR-набор на реальных операторах staging |
| W-5…W-9 | SEC-APP (lint, флаги), SEC-PUB (токены маршрутов) | IMPL-SEC зелёные |
| Каждая миграция RLS/грантов | повторный REPEAT + SEC-RLS-ISO выборка | 0 drift |
