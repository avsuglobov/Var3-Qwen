# DATA-MODEL — сводка моделей данных комплекта W-0.2

**Статус:** рабочий документ комплекта W-0.2 (сводка; не заменяет эталон `txcore_schema.sql`). Физическая модель целевого контура фиксирована контрактом v1.5.1 и НЕ пересматривается; этот документ сводит сущности, на которые ссылаются решения OAD-01…OAD-04, и фиксирует, что комплект НИЧЕГО не добавляет к контракту.
**База:** эталон v1.5.1 @ `7c1d93207b11e5e12555ec23d61a007701f9e8df` (`txcore_schema.sql`, `txcore_security.sql`); `main` @ `5b4d402d29e8c815b27240997676b286c3c34208`.
**Связанные:** `OAD-01-TENANT-MAPPING.md`, `OAD-02-SESSIONS-API-KEYS.md`, `OAD-03-TARIFFS-MONETIZATION.md`, `OAD-04-TAC-SECRET-PROVISIONING.md`; POSTGRES_MIGRATION_PLAN v1.0.1 (TC-0102…TC-0107, TC-0201…TC-0205, TC-0301).

---

## 1. Общие принципы (наследуются от контракта v1.5.1)

- Схема `app`, владелец `aiws_migrator` (NOLOGIN); состав таблиц — 62 (BASE-01 контракта), группы A…J [PD §3.1]; полный состав — `txcore_schema.sql`.
- Ownership-triple: workspace-scoped потомок → `(tenant_id, workspace_id, parent_id)`, родители имеют `UNIQUE (tenant_id, workspace_id, id)`; tenant-scoped — `(tenant_id, parent_id)`; составные FK; append-only леджеры — RESTRICT [PD §6.1].
- FORCE ROW LEVEL SECURITY на всех таблицах; одна permissive-политика `tenant_workspace_app` для `aiws_app`; контекст только через TAC.
- Типы: `uuid` (gen_random_uuid), `timestamptz`, `xid8`, `numeric(12,2)`, `bytea(32)` (request_hash), `jsonb` только для конфигураций.
- Правило: любое изменение состава таблиц/колонок/грантов — событие уровня новой корректирующей ревизии v1.0.x + REPEAT-верификация, НИКОГДА не волна.

## 2. Контрактные сущности v1.5.1, на которые опираются решения

### 2.1. Группа A — identity/tenancy (TC-0102)

| Таблица | Ключевые ограничения | Кто использует |
|---|---|---|
| `users` | UK `users_login_lower_uk`; pass_hash/pass_salt (scrypt, переносится как есть); status; totp_enabled | OAD-01 (TC-0202), OAD-02 (вход/сессии), OAD-03 (users.active.max) |
| `tenants` | slug UK | OAD-01 (карта), OAD-03 (подписки) |
| `tenant_memberships` | PK (tenant_id, user_id); role ∈ tenant_admin/manager/viewer; status | OAD-01 (TC-0203), OAD-02 (инвалидация), OAD-03 (users.active.max — активные) |
| `workspaces` | `UNIQUE (id, tenant_id)` (Workspace принадлежит ровно одному Tenant) | OAD-01, OAD-02 (привязка ключей), OAD-03 (workspaces.max) |
| `workspace_memberships` | PK (workspace_id, user_id); FK `ws_members_tenant_member_fk (tenant_id, user_id)` → tenant_memberships (workspace-членство без tenant-членства невозможно) | OAD-01 (TC-0203), OAD-02 |
| `tenant_control`, `workspace_control` | generation ≥ 1; status active/degraded/unknown/quarantined/recovering | fencing (все решения, шаг 7 TX-2) |
| `operator_accounts` | `db_principal ↔ session_user` | OAD-02 §8, OAD-04 §5 (операторский контур) |
| `support_grants` | issued→approved→revoked; scoped, срок, reason 4–1000; dual control | OAD-02 §8 |
| `analytics_grants`, `recovery_log` | BI-гейт; журнал восстановления | fencing/recovery (все решения) |

### 2.2. Группа B — transactional core (TC-0103)

`operations` (статусы registered/executing/committed/failed/expired; UK (tenant, namespace, key) partial; attempt_count — только claim), `operation_receipts` (append-only; committed_xid), `transactional_inbox` (UK (tenant_id, source, external_event_id)), `transactional_outbox`, `audit_events` (append-only). Используются всеми решениями: каждая мутация — TX-2 по протоколу SPEC §5.2.

### 2.3. Группа D — billing/AI (TC-0105)

| Таблица | Ключевые ограничения | Кто использует |
|---|---|---|
| `plans` / `plan_versions` | UK (plan_id, version); status draft/published/retired; entitlements jsonb | OAD-03 §4 (каталог, TC-0204 seed) |
| `subscriptions` | FK plan_version RESTRICT; **partial UK (tenant_id) WHERE status IN ('active','pending_change')** — одна активная на Tenant; CHECK `period_end > period_start` | OAD-03 §5 (TC-0205 init) |
| `usage_reservations` | UK ai_operation_id; status reserved/settled/released/expired; tokens_reserved/settled; expires_at | OAD-03 §7 (S-07) |
| `ai_usage_ledger` | append-only (триггер); direction charge\|correction; UK (ai_operation_id, direction, source_operation_id); user_id с проверкой membership (OWN-11…14) | OAD-03 §7 (S-08, TC-0502) |
| `invoices` | UK pay_token; UK (workspace_id, number); CHECK `status='paid' ⟺ paid_at IS NOT NULL`; amount > 0 | OAD-03 §6 (TC-0501) |
| `invoice_status_history` | append-only | OAD-03 §6 |
| `payment_operations` | UK (provider, provider_payment_id); UK (tenant_id, idempotency_key); FK (tenant_id, workspace_id, invoice_id) → invoices RESTRICT; FK inbox_event_id → transactional_inbox SET NULL | OAD-03 §6 (S-03…S-05) |

### 2.4. Группа J — TAC (TC-0103/TC-0301)

| Таблица | Ключевые ограничения | Кто использует |
|---|---|---|
| `actor_context_keys` | key_id PK; secret bytea ≥ 32; max_ttl_seconds (≤ 300; старт 120); enabled; retired_at; **deny-all для runtime-ролей** (ACT-14, LR-12) | OAD-04 (провижининг/ротация) |
| `actor_context_nonces` | одноразовые nonce (PK) | OAD-04 §2 (ACT-02) |
| `actor_sessions` | привязка `(backend_pid, pg_postmaster_start_time())`; RLS `actor_sessions_self` | OAD-04 §2/§10 |

## 3. Предлагаемые сущности фазы B (OAD-02) — ЭСКИЗ, не контракт

Вводятся ТОЛЬКО отдельным design review + миграцией по образцу TC-0302 (после W-9; триггеры — OQ-02-1); в базовый план волн НЕ входят; в W-0.2 таблицы не создаются. Физическая модель ниже — требования к design review, не DDL.

### 3.1. `app.auth_sessions`

| Поле | Тип/правило |
|---|---|
| session_id | uuid PK |
| user_id | FK users (владелец) |
| tenant_id / workspace_id | активный контекст; FK составные; смена — команда `identity.session.switch` |
| token_hash | sha256 токена; plaintext НЕ хранится |
| created_at / expires_at / last_used_at | TTL 7 дней; потолок жизни 30 дней с перевыпуском |
| revoked_at / revoked_by | терминальный отзыв |
| ip/ua | по правилу приватности (OQ-02-3: как есть или хэш) |

RLS-принцип: пользователь видит только свои сессии (самообслуживание logout); инвалидация при `user.removed` — в TX-2 того же события; операции — команды TX-2 `identity.session.*` с audit + outbox.

### 3.2. `app.api_keys`

| Поле | Тип/правило |
|---|---|
| key_id | uuid PK; секретная часть `aiws2_<32 hex CSPRNG>` — в БД только sha256-хэш + префикс (9 знаков) |
| tenant_id / workspace_id / user_id | привязка; `workspace_id NULL` = ключ уровня Tenant; НЕ пересекает границу Tenant |
| scopes | jsonb `domain:action`; `"*"` = все разрешения ролей владельца; эффективные права = scopes ∩ текущая роль владельца (пересчёт на вызов) |
| expires_at | обязательный; дефолт 180 дней, потолок 365 |
| rotated_from | ссылка на старый key_id; окно двойной активности ≤ 7 дней |
| revoked_at / revoked_by / revoked_reason | терминальный отзыв |
| last_used_at | детекция компрометации (аномалии использования) |

RLS-принцип: владелец/tenant_admin видят ключи своего Tenant (без plaintext); команды TX-2 `identity.apikey.*`; кросс-границы закрыты контекстом TAC из привязки ключа + RLS membership (защита вглубь).

## 4. Служебные карты миграций (схема `migration`, вне `app`)

Вводятся TC-0201/TC-0202; исключение из правила «новых таблиц нет» — схема `migration` санкционирована планом миграций (PMP TC-0201).

| Карта | Поля | Назначение |
|---|---|---|
| `migration.legacy_workspace_map` | legacy_ws_id PK, tenant_id, workspace_id, is_compat, mapped_at | судьба каждого legacy-workspace; workspace_id/tenant_id — стабильные uuid (OAD-01 §4; OAD-04 §14) |
| `migration.legacy_tenant_map` | legacy_key PK, tenant_id, tenant_kind (company\|compat\|default-legacy) | вход reconciliation (OAD-01 §9) |
| `migration.legacy_user_map` | legacy_id PK, new_id uuid UNIQUE | перенос пользователей (OAD-01; OAD-02 compat-режим ключей) |

## 5. Чего комплект НЕ вводит (осознанные решения)

| Не вводится | Почему | Где |
|---|---|---|
| Таблицы MFA (`user_mfa_factors` и пр.) | TOTP/backup-коды остаются в AES-256-GCM vault — переходный вариант реестра v1.0.1 | OAD-02 §4.5 (OAD-06) |
| Per-tenant overrides лимитов | будущего дизайна | OAD-03 §2 (OAD-21) |
| Таблицы продуктового фундамента (модули/конструктор/marketplace) | отдельный design review | SPEC §11; OAD-21 |
| `tenant_api_keys`/`extension manifests` | требования SPEC §11.3 без физической модели | SPEC §11.3; эскиз — OAD-02 §3.2 |
| Какие-либо изменения группы J | deny-all контракт не пересматривается | OAD-04 §2 |

## 6. ER-диаграммы

### 6.1. Identity/Tenancy

```mermaid
erDiagram
    USERS ||--o{ TENANT_MEMBERSHIPS : "user_id"
    TENANTS ||--o{ TENANT_MEMBERSHIPS : "tenant_id"
    TENANTS ||--o{ WORKSPACES : "UNIQUE (id, tenant_id)"
    TENANT_MEMBERSHIPS ||--o{ WORKSPACE_MEMBERSHIPS : "(tenant_id,user_id) FK"
    WORKSPACES ||--o{ WORKSPACE_MEMBERSHIPS : "workspace_id"
    TENANTS ||--o{ SUBSCRIPTIONS : "partial UK active"
    TENANTS ||--o{ API_KEYS : "фаза B"
    WORKSPACES ||--o{ API_KEYS : "workspace_id NULL=tenant-wide"
    USERS ||--o{ AUTH_SESSIONS : "фаза B"
```

### 6.2. Billing/AI

```mermaid
erDiagram
    PLANS ||--o{ PLAN_VERSIONS : "UK (plan_id, version)"
    PLAN_VERSIONS ||--o{ SUBSCRIPTIONS : "FK RESTRICT"
    TENANTS ||--o{ SUBSCRIPTIONS : "partial UK active"
    SUBSCRIPTIONS ||--o{ USAGE_RESERVATIONS : "квота периода"
    SUBSCRIPTIONS ||--o{ AI_USAGE_LEDGER : "L = ai.period_tokens"
    WORKSPACES ||--o{ INVOICES : "UK (workspace_id, number)"
    INVOICES ||--o{ INVOICE_STATUS_HISTORY : "append-only"
    INVOICES ||--o{ PAYMENT_OPERATIONS : "составной FK RESTRICT"
```

### 6.3. TAC

```mermaid
erDiagram
    ACTOR_CONTEXT_KEYS ||--o{ ACTOR_SESSIONS : "key_id выбирает ключ"
    ACTOR_CONTEXT_KEYS ||--o{ ACTOR_CONTEXT_NONCES : "nonce одноразовый"
    USERS ||--o{ ACTOR_SESSIONS : "actor_id"
```

## 7. Правило неизменности контракта

Комплект W-0.2 не изменяет ни одной строки `txcore_schema.sql`/`txcore_security.sql`. Единственные допустимые расширения в базовом плане волн — санкционированные дизайн-документом v1.5.1: системная политика `operations` (TC-0302, гейт OAD-05, PD §5.B) и схема журнала `migration` (вне `app`). Всё остальное (включая фазу B OAD-02 и будущие entitlement-ключи OAD-21) — отдельные design review с REPEAT-верификацией и обновлением матрицы 264.