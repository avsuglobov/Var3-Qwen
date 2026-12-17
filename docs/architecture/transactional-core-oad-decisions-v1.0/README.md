# Transactional Core — OAD Decisions W-0.2 (комплект архитектурных решений v1.0)

**Статус:** комплект **УТВЕРЖДЁН (Accepted) владельцем** — merge PR #63 от 2026-12-16 (`b1dfd3b`; https://github.com/avsuglobov/Var3-Qwen/pull/63) по правилу `DECISION-LOG.md` (утверждение = merge PR W-0.2). Реализация не начата. Синхронизация статусов комплекта — 2026-12-17 (D-01, W-2.0-CLOSE); повторное утверждение не требуется.
**Задание:** W-0.2 — закрыть через чистый архитектурный анализ четыре Blocker-решения реестра v1.0.1 (OAD-01…OAD-04) без изменения кода, SQL-контракта и артефактов аудита v1.5.1.
**База проверки:** `main` @ `5b4d402d29e8c815b27240997676b286c3c34208`; эталон v1.5.1 @ `7c1d93207b11e5e12555ec23d61a007701f9e8df`; PR #62 слит (`a7f2d29`, 2026-12-16).

---

## 1. Состав комплекта (11 документов)

| # | Документ | Назначение |
|---|---|---|
| 1 | `README.md` | этот файл — контекст, предпроверки, порядок чтения |
| 2 | `OAD-01-TENANT-MAPPING.md` | миграция Workspace → Tenant: карта, правила R-M01…R-M10, конфликт-политика C-01…C-06, судьба default (D-01…D-04), reconciliation |
| 3 | `OAD-02-SESSIONS-API-KEYS.md` | единая модель сессий/API-ключей: двухфазный дизайн (фаза A V1-расширенный до W-9; фаза B — таблицы + design review) |
| 4 | `OAD-03-TARIFFS-MONETIZATION.md` | тарифы/монетизация (РФ/СНГ): подписка + metered AI, каталог v1, entitlement-ключи, prepay/ЮKassa |
| 5 | `OAD-04-TAC-SECRET-PROVISIONING.md` | единая модель секрета TAC: границы доверия, провижининг/ротация, гигиена |
| 6 | `CROSS-OAD-CONSISTENCY.md` | сквозной инвариант идентичности, TTL-границы, матрица зависимостей, fail-closed, аудит-реестр, проверка пар решений |
| 7 | `DATA-MODEL.md` | сводка контрактных сущностей (группы A/B/D/J), эскиз фазы B, карты миграций; правило неизменности контракта |
| 8 | `TRANSACTION-BOUNDARIES.md` | каталог границ TB-D10…D14 (идентичность), TB-M01…M07 (миграции), TB-T03…T08 (биллинг/AI) |
| 9 | `SECURITY-REQUIREMENTS.md` | 20 security-требований решений (SR-01…SR-20), матрица хранения данных, мониторинг, 152-ФЗ |
| 10 | `ACCEPTANCE-CRITERIA.md` | сводные AC четырёх решений, кросс-OAD проверки XC-01…XC-12, привязка к гейтам волн, готовность комплекта |
| 11 | `DECISION-LOG.md` | записи D-OAD-01…04 (контекст/решение/альтернативы/последствия), что НЕ решено, правило изменений |

## 2. Предпроверки (выполнены до анализа)

| # | Предпроверка | Результат |
|---|---|---|
| 1 | текущий SHA `main` | `5b4d402d29e8c815b27240997676b286c3c34208` («docs(w01): finalize infrastructure readiness acceptance matrix»); ветка W-0.2 построена ровно от него |
| 2 | PR #62 слит | да: `merged=true`, merge-коммит `a7f2d29` на main (2026-12-16T13:55:42Z); W-0.1 закрыта |
| 3 | spec v1.0.1 верифицирован по main | 16 файлов на месте (SPEC @ `d4381409`, реестр OAD @ `83699d99`, PMP @ `baa04b4a`, SECURITY_PLAN @ `c5ef8cf9`, BILLING @ `450ae0df`, ROADMAP @ `6120deac`, TESTING @ `a1c57f85`, CORRECTION_CHANGELOG @ `39a143f8` и др.); изучены полностью: SPEC, реестр, PMP, ROADMAP, SECURITY_PLAN, BILLING, TESTING |
| 4 | физический дизайн v1.5.1 изучен | ветка `audit/transactional-core-v1.5.1` @ `7c1d93207b…`: `docs/audits/transactional-core-v1.5.1/` — 27 артефактов (физдизайн, `txcore_schema.sql`, `txcore_security.sql`, `run_tests.py` — 264 теста, 6 чистых прогонов PG16.16/17.12 = 1584 PASS, SECURITY_CONTRACT, SECURITY_RLS_MATRIX, THREAT_MODEL, MIGRATION_REQUIREMENTS); контракт применяется as-is, не пересматривается |
| 5 | полнотекстовый поиск OAD-01…04 | все упоминания найдены и учтены: реестр (21 OAD), SPEC §4/§5/§7/§11, PMP (TC-0101…TC-0802, Pre/Post-условия), ROADMAP (гейты W-0…W-10, правило готовности P1-4), TBC (39 путей записи), TRACEABILITY (R-25/R-26), CORRECTION_CHANGELOG (P0-1/P0-2/P0-3/P1-4…P1-7/ПР-11), TESTING (M/TAC/TM/RB/PROD-группы) |
| 6 | осмотр кода (read-only, для совместимости) | `PLAN_LIMITS` — free/pro дневные лимиты (`web/lib/server/billing/usage.ts`); workspace создаётся с `plan:'free'` и никогда не меняет план (`web/lib/server/workspaces/index.ts`) → pro недостижим; auth-блок secrets.json (сессии TTL 7 д, ключи sha256+префикс, rate 60/мин); runtime-код не менялся с аудита v1.0.1 (PR #61/#62 затрагивали только `infra/`, `.github/`, `docs/`) |

## 3. Ключевые решения (кратко; полные записи — DECISION-LOG)

- **OAD-01:** утверждённая карта workspace→tenant по результату read-only анализа (группировка только при ≥ 2 независимых сигналах); compat-tenants для неоднозначных; правила R-M/C-01…C-06; default по D-01…D-03; ручная reconciliation `tenants.identify`. Вход W-3 = утверждённая карта.
- **OAD-02:** двухфазная модель. Фаза A (до W-9): хранение не меняется, БД — источник истины ролей (memberCache удалён), инвалидация S-10 через outbox+sweep, ключи ≤ текущих ролей владельца. Фаза B (после W-9, design review): `auth_sessions`/`api_keys` в БД. Интерфейс guard-а одинаков в фазах.
- **OAD-03:** подписка + metered AI (вариант V2), два уровня (free/pro), каталог versioned, entitlement-ключи v1, prepay/ЮKassa, 54-ФЗ через фискализацию, fail-closed entitlement. Цены — решение владельца (OQ-03-1, до TC-0204).
- **OAD-04:** единая модель P0-2 сохранена; уточнение D-OAD-04-rev1 (2026-12-17) фиксирует TC-0301 как отдельную provisioning-операцию через доверенный adapter, а не schema migration через `migrate.py`. Журнал `migration.schema_migrations` остаётся фазовым журналом W-1; runtime изолирован. Реализация adapter'а — W-2.1.1 по отдельному разрешению владельца.

## 4. Порядок чтения ревьюеру

1. `README.md` (этот файл) → 2. `DECISION-LOG.md` (суть решений в таблицах) → 3. `OAD-04` (ближайший гейт W-2) → 4. `OAD-01` → 5. `OAD-02` → 6. `OAD-03` → 7. `CROSS-OAD-CONSISTENCY.md` (инварианты и проверка пар) → 8. `DATA-MODEL.md`, `TRANSACTION-BOUNDARIES.md`, `SECURITY-REQUIREMENTS.md` → 9. `ACCEPTANCE-CRITERIA.md` (порядок проверки и гейты).

## 5. Утверждение и разблокировка волн

- **Утверждение:** merge PR владельцем (все четыре решения) либо письменные решения по каждому OAD отдельно (комментарий ревью — допустимая форма).
- **Разблокировка:** W-2 (OAD-04), W-3 (OAD-01 + OAD-02 + OAD-03-каталог + OAD-06-переходный), W-8 (правила монетизации OAD-03 + отдельные решения OAD-08/OAD-10).
- **Блокирующие открытые вопросы:** OQ-01-2 и OQ-01-4 (до TC-0201), OQ-03-1 цены (до TC-0204). Остальные 15 — после утверждения архитектуры (CROSS §9).
- После merge рекомендуется follow-up коммит в реестре v1.0.1 (пометка Approved, ссылки на комплект) — вне этого PR. Выполнено: 2026-12-17 (D-01, W-2.0-CLOSE).

## 6. Соблюдённые ограничения задания

- Изменены ТОЛЬКО документы в `docs/architecture/transactional-core-oad-decisions-v1.0/` (11 файлов); код, SQL, схема БД, API, бизнес-логика, тесты, CI, инфраструктура не тронуты.
- Артефакты аудита v1.5.1 (ветка `audit/transactional-core-v1.5.1`) не изменены.
- Реестр v1.0.1 и история не переписаны; CORRECTION_CHANGELOG не изменён.
- Реализация (волны, миграции, код) не начата; merge не выполнен — решение за владельцем.
- Новых production-таблиц/миграций не вводится: фаза B OAD-02 и будущие ключи — отдельные design review (DATA-MODEL §5/§7).

## 7. Глоссарий (кратко)

| Термин | Значение |
|---|---|
| TAC | Trusted Actor Context — подписанный контекст актора (HMAC-SHA256, nonce, TTL ≤ 300 c), единственный способ установить контекст в БД |
| TX-1 / TX-2 | двухтранзакционный протокол TM: регистрация намерения (≤ 1 s) и исполнение с fencing/audit/outbox/receipt (5 s) |
| compat-tenant | временный Tenant для legacy-workspace с неустановленной/неоднозначной принадлежностью (единственное определение — SPEC §7.2 + OAD-01) |
| entitlement | ключ-значение версии плана (`ai.period_tokens`, `workspaces.max`, …); проверяется в TX-2 шаг 8 |
| support_grant | временный scoped доступ оператора к клиентским данным (issued → approved (dual control) → revoke) |
| TB-D/M/T | границы транзакций: D — идентичность, M — миграции, T — вертикали (см. TRANSACTION-BOUNDARIES) |
| OQ | открытый вопрос владельца (не архитектурное решение) |
| W-x | волна реализации (ROADMAP v1.0.1); правило готовности: волна не начинается без закрытых Blocker/Important её гейта |