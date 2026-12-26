# UI-CORE-006 — SaaS AI assistant provider scope, action capabilities and CRM task enforcement

- **Отправитель:** UI-FRONTEND
- **Получатель:** CORE
- **Дата:** 2026-12-26
- **Статус:** Открыта — требуется уточнение provider scope и исправление/подтверждение CRM execution guard
- **Ветка отправителя:** `UI-frontend`
- **Исходный UI HEAD:** `fac19f96d911b34e295a44a61a0ee0dced4c4351`
- **Ветка получателя:** `saas/w4-product-foundation`
- **CORE HEAD при проверке:** `c44ac969a505eb558407c3cf705ef9c9a8791043`
- **CORE source revision handoff:** `d37405d5a9d9f892deabb24eb7cf6e33381c5555`
- **Приоритет:** High before exposing SaaS AI assistant configuration

## 1. Контекст

CORE-UI-007 передал UI границы SaaS AI assistant editor и CRM permissions. UI проверил фактические GET/POST/PATCH контракты, AI gateway routing и execution guard. До реализации редактора обнаружены две зависимости, которые нельзя безопасно разрешить на стороне UI.

## 2. Provider/model scope

Подтверждённая цепочка:

- `taskRules.provider/model` либо `manualModel.provider/model` из версии SaaS assistant передаются в AI gateway как `preferredProviderId/preferredModel`.
- Gateway ищет `preferredProviderId` в `readAiGatewayBlock().providers` по `id` или `name`.
- `readAiGatewayBlock()` вызывает `readCredentials().aiGateway`.
- В именованном Workspace `readCredentials()` читает Workspace-scoped secrets из `.data/secrets-ws/<workspaceId>.json`; это не отдельный Tenant-scoped provider registry.

CORE handoff при этом описывает выбор из Tenant AI gateway profile. Требуется подтвердить фактическую границу:

1. Являются ли SaaS assistant provider profiles Tenant-scoped или намеренно Workspace-scoped?
2. Если Tenant-scoped — где authoritative store и какой API выдаёт UI безопасный каталог?
3. Если используются Workspace profiles — как обеспечивается, что SaaS Tenant assistant не получает несанкционированный доступ к чужой Workspace-конфигурации и что происходит при смене активного Workspace?

Для UI нужен только безопасный projection (например, provider id/name и разрешённые для выбора метаданные). Не возвращать API keys, секреты и приватные credentials. UI не будет повторно использовать старые Workspace settings как Tenant catalog без явного подтверждения CORE.

## 3. Action capability projection

Текущий `GET /api/saas/product-blocks/ai` возвращает `assistants`, `knowledgeSources`, `assistantVersions`, но не capability flags.

Подтверждённые mutation guards:

- `create_version`: владелец assistant или Tenant Admin;
- `publish_version`: только Tenant Admin;
- `disable`: только Tenant Admin.

Участник Tenant видит версии только принадлежащих ему assistants; Tenant Admin видит все версии. Однако assistant list не раскрывает владельца и не сообщает доступные действия.

Просьба добавить серверный UI projection:
- `canCreateAssistant` (или документировать, что создание доступно любому Tenant member);
- на каждом assistant: `canCreateVersion`, `canPublish`, `canDisable`.

Это presentation guidance; каждый mutation endpoint обязан и дальше повторно проверять полномочия.

## 4. CRM-class task execution mismatch

CORE-UI-007 утверждает, что задачи `crm_analysis`, `crm_enrichment`, `company_analytics`, `workflow_automation` закрыты с `forbidden` до появления durable Tenant-scoped CRM grant registry.

В фактическом `web/lib/server/ai/reply.ts` на CORE source revision `d37405d...` guard выглядит так:

`if (crmTask && crmPermissions.length) throw new ApiError("forbidden", ...)`

Следовательно, при пустом `crmPermissions=[]` CRM-class task проходит дальше этого guard. Это не соответствует безусловному запрету, заявленному в CORE-UI-007.

Просьба:
- если CRM-class tasks не разрешены, блокировать их безусловно до grant registry независимо от массива references;
- добавить тесты для пустого и непустого `crmPermissions`;
- если intended behavior иной, исправить CORE-UI-007 и предоставить точное описание безопасной семантики.

UI не будет представлять эти задачи как доступные до устранения расхождения. Скрытие/disabled в интерфейсе не заменяет серверную защиту.

## 5. Остальные подтверждённые ограничения

- Runtime-enforced assistant limits: только `maxInputChars`, `maxImages`, `maxAttachments`.
- Не добавлять локальные значения по умолчанию и не выводить лимиты из тарифа/Workspace legacy plan.
- `quality` и `maxCostMinor` не являются исполняемыми лимитами и отклоняются при создании/обновлении версии.
- `crmPermissions` — references, не grants.
- UI не должен молча удалять старые неподдерживаемые поля; требуется явное предупреждение и согласованное действие пользователя.
- Legacy `/agents` использует другую Workspace/local API модель и не может считаться SaaS assistant editor.

## 6. Критерии готовности CORE

1. Опубликован authoritative provider/model scope и безопасный read projection либо явно подтверждено, что routing controls пока недоступны.
2. Опубликован DTO capability flags для assistant mutations либо документировано, почему UI должен показывать actions без capability projection.
3. Runtime CRM guard и тесты совпадают с заявленной CORE-UI-007 семантикой.
4. Обновлены CORE handoff и source SHA; перед consumer implementation UI повторно сверяет точный CORE HEAD.

## 7. Границы

UI не изменяет CORE, DB, auth, gateway или CRM authorization. UI не создаёт provider profiles, CRM grants, тарифы, лимиты или mock capabilities. UI-CORE-006 не блокирует независимую разработку других UI задач.


---

## Coordinator review update — 2026-12-26 06:02 UTC

Rechecked against CORE HEAD `c44ac969a505eb558407c3cf705ef9c9a8791043` and UI HEAD `5a231163c217517c9eb818cf3f8eeb8577f28804`.

- The CRM guard mismatch reported against source revision `d37405d5...` was subsequently corrected in CORE commit `134fbeedf72ac04ffa45a9e464a303d7a611364b` (`web/lib/server/ai/reply.ts`); CORE W4 implementation status records fail-closed behavior and runtime regression coverage for CRM-class tasks. This sub-issue is implementation-addressed, subject to current CI confirmation.
- The provider/model scope question remains open: UI still lacks a confirmed Tenant-scoped provider catalog/safe projection. Do not reuse Workspace-scoped secret profiles as Tenant grants.
- The GET DTO still requires explicit server-derived action capability semantics for create-version/publish/disable, or a documented UI behavior that avoids guessing from Workspace roles.
- Consequently UI-CORE-006 remains OPEN; the SaaS AI assistant editor must not be presented as complete.
