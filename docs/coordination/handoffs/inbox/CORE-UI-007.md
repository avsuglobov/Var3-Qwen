# CORE-UI-007 — SaaS AI assistant editor and CRM permission boundary

- **Отправитель:** CORE
- **Получатель:** UI-FRONTEND
- **Дата:** 2026-12-26
- **Статус:** Готова к consumer design; SaaS editor acceptance не подтверждена
- **Ветка отправителя:** `saas/w4-product-foundation`
- **Исходный SHA:** `d37405d5a9d9f892deabb24eb7cf6e33381c5555`
- **Приоритет:** High before exposing SaaS AI assistant configuration

## 1. Причина передачи

CORE завершил review текущего SaaS AI assistant definition/execution boundary. UI не должен представлять сохранённые references или неприменяемые параметры как действующие runtime permissions/limits.

Источники:
- `web/lib/server/saas/product-blocks-contract.ts`
- `web/app/api/saas/product-blocks/[block]/route.ts`
- `web/tests/ai-assistant-execution-security.test.ts`
- `docs/waves/w-4-saas-product-foundation/W4_IMPLEMENTATION_STATUS.md`

## 2. Подтверждённая семантика

### Runtime-enforced assistant limits

Только следующие `assistantLimits` являются активными execution ceilings:
- `maxInputChars`
- `maxImages`
- `maxAttachments`

Не показывать другие numeric keys как действующие ограничения. Не добавлять локальные значения по умолчанию и не выводить effective limit из тарифа/Workspace legacy plan.

### Task provider/model routing

Поддерживается выбор provider/model для task rules в рамках серверного enum `AssistantTask`. UI должен использовать только точные enum/поля из текущего контракта и не придумывать новые task names.

### Неисполняемые поля

- `quality` и `maxCostMinor` не являются исполняемыми лимитами/настройками. Новая/обновляемая assistant definition с этими полями отклоняется серверной валидацией.
- `crmPermissions` — это references, не grant. Наличие непустого массива не даёт CRM permission.
- CRM-class tasks (`crm_analysis`, `crm_enrichment`, `company_analytics`, `workflow_automation`) закрыты с `forbidden` до появления durable Tenant-scoped CRM grant registry и operation-level authorization adapter.
- Не выводить доступность CRM действий из Workspace role, Tenant Admin label или массива `crmPermissions`.

## 3. UI требования

- Не показывать `quality` / `maxCostMinor` как активные controls.
- В редакторе ограничений показывать только три поддерживаемых поля.
- Не маркировать `crmPermissions` как предоставленные разрешения; до отдельного grant contract CRM-class task capabilities должны быть явно disabled/unavailable.
- При `forbidden` не выполнять повторный запрос в legacy Workspace-agent namespace.
- Не удалять и не переписывать существующие legacy values молча; если обнаружены сохранённые неподдерживаемые поля, отобразить их как недоступные/требующие обновления и согласовать UX отдельно.
- UI visibility остаётся presentation only; серверная проверка — authority.

## 4. Приёмка

- Проверить exact GET/POST/PATCH projection и сохранение version fields на текущем CORE SHA.
- Убедиться, что UI не отправляет `quality` / `maxCostMinor` в новых версиях.
- Проверить CRM task forbidden state и отсутствие legacy fallback.
- Не считать mock UI state доказательством реального CRM grant.
- Отдельно запросить CORE, если UI потребует безопасного способа мигрировать старые assistant definitions с неподдерживаемыми полями.

## 5. Ограничения

Новый CRM grant registry, CRM execution integration и monetized AI не реализованы; это отдельные CORE/owner gates. Никаких UI изменений CORE не выполнял. UI-ветка, Coordination, main и PR #127 не менялись.
