> **LEGACY CONTRACT (A-format / superseded for new exports).** The canonical v1 package selected by the Product Owner is documented at [contracts/tc0201_0205_v1/README.md](contracts/tc0201_0205_v1/README.md). Do not use this historical CSV layout for new sanitized exports; no implicit conversion is supported.

# TC-0201–TC-0205 — проверяемый пакет подготовки данных

**Статус:** подготовка и preflight-контракт. Не является миграцией и не содержит команд записи. Staging/production не подключались и не изменялись.

## Последовательность

| ID | Назначение | Условие |
|---|---|---|
| TC-0201 | Реестр Tenant и привязка legacy Workspace → Tenant | Только owner-approved карта. Группировка по юридическому лицу, владению данными и ответственности за доступ. default и неоднозначные записи остаются в карантине. |
| TC-0202 | Глобальные users | Уникальная карта идентичности. Конфликт одинакового login с разными credential records — STOP. Пароли/хэши/соли не включать в CSV; credentials переносятся отдельно защищённым каналом. MFA/TOTP остаётся в существующем vault (OAD-06). |
| TC-0203 | Tenant и Workspace memberships | Только после TC-0201/0202; роли не выводятся из количества лидов/платежей/активности. Отсутствующий Tenant/User и cross-tenant membership — STOP. |
| TC-0204 | Каталог планов и версий | OAD-03 задаёт форму тарифов; коммерческие цены/лимиты должны быть подтверждены владельцем. Публикация неподтверждённых тарифов запрещена. |
| TC-0205 | Начальная подписка | По одной активной подписке на Tenant на опубликованную версию free; только после одобрения seed TC-0204 и карты TC-0201. |

## Форматы CSV

UTF-8, заголовок обязателен, разделитель запятая, идентификаторы — строки.

- tc0201_tenant_map.csv: legacy_workspace_id,tenant_group_key,tenant_slug,tenant_name,decision,evidence_ref,approved_by,approval_ref
- tc0202_user_map.csv: legacy_user_id,target_user_id,login,email,decision,evidence_ref,approved_by,approval_ref
- tc0203_memberships.csv: legacy_workspace_id,legacy_user_id,tenant_group_key,tenant_role,workspace_role,decision,evidence_ref,approved_by,approval_ref
- tc0204_plan_catalog.csv: plan_code,plan_name,version,status,entitlements_json,owner_decision_ref
- tc0205_subscription_seed.csv: tenant_group_key,plan_code,plan_version,period_start,period_end,owner_decision_ref

Для mapping-файлов decision должен быть approved; approved_by, approval_ref, evidence_ref обязательны. Для исключённых записей допускается quarantine, но они не попадут в эффективный набор. Для default решение approved запрещено.

## Стоп-условия

1. Уникальность legacy workspace и target user; отсутствие пустых ключей и повторных конфликтующих решений.
2. Нет default в утверждённой карте; нет неутверждённых записей в effective dataset.
3. Каждая membership ссылается на существующие TC-0201 и TC-0202 записи; workspace входит в тот же Tenant.
4. Login case-insensitive unique; credential conflicts не разрешаются эвристикой.
5. Все версии плана проходят JSON parse, имеют неотрицательные целочисленные entitlement значения и owner_decision_ref.
6. На каждый Tenant ровно одна активная seed-подписка на опубликованную версию плана; даты корректны.
7. SQL preflight выполняет только SELECT в READ ONLY транзакции.

## Текущая блокировка входных данных

Нет разрешённого sanitized legacy export и owner-approved mapping dataset. Поэтому реальные CSV и финальные checksum/count reconciliation пока сформировать нельзя. Это BLOCKED INPUT, а не повод создавать синтетические tenant/workspace связи. После получения артефактов: validator → список конфликтов → owner sign-off → подготовка DML миграций. Применение миграций требует отдельного разрешения.
