# UI-FRONTEND — первичная синхронизация с Coordination и CORE

**Дата проверки:** 2026-12-26  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Рабочая ветка:** `UI-frontend`  
**Проверенные HEAD:**
- UI-FRONTEND: `7a297a4c86716bef9a3bacc99c4aa0ece28be10c`
- CORE: `f52d74bc3d7ed088dbb74e17dba83722e16c8915`
- Coordination: `dd4c49ebcfb3a7869e89c9afda7afd543b2e4646`

## 1. Итог

Первичная синхронизация выполнена. Новая разработка и изменения frontend-компонентов не начинались. Изменён только этот отчёт.

Рабочие ветки остаются раздельными. CORE PR #127 — Draft/open/unmerged. Считать новые CORE API доступными в main, production или общей среде нельзя.

## 2. Coordination: прочитанные документы

Ветка `Coordination`, HEAD `dd4c49ebcfb3a7869e89c9afda7afd543b2e4646`.

Прочитаны:
- `docs/coordination/README.md` — blob SHA `e52bbd77bf10604659d088f334742d5e5d872344`
- `docs/coordination/WORKSTREAMS.md` — `8421ab68c33680d67a1320267fd56b9b2d5c3d91`
- `docs/coordination/INTEGRATION_CONTRACTS.md` — `b599253193f3ea24d9ead6d65fb9099689536a26`
- `docs/coordination/HANDOFF_REGISTER.md` — `db03a03e0d00027bfaa10d2615643c04864e0739`
- `docs/coordination/DECISIONS.md` — `c572bfa9723a31c0f27fe02addd8f645258bc2d1`
- `docs/coordination/BLOCKERS.md` — `3df361d939a80f0d2f80432dbaa24cc4f139c855`
- `docs/coordination/INTEGRATION_STATUS.md` — `b386a98ff6428e2f7b3a91fbefabb469442efc46`
- `docs/coordination/BASELINE.md` — `33836c0b1f6a4c65515b47f927ac9caacf3cc14e`
- `docs/coordination/HANDOFF_TEMPLATE.md` — `32e3947b84127ec4e372c0ad15c4e82798c5e936`

Папка `docs/coordination/handoffs/inbox/` не найдена в Coordination и UI-frontend (GitHub 404). Новые отдельные handoff-файлы CORE → UI в ней отсутствуют.

## 3. Состояние пяти запросов UI → CORE

Все пять записей в Coordination остаются в статусе «Предложена»; подтверждения принятия или закрытия CORE не обнаружено.

| ID | Запрос | Фактический результат сверки |
|---|---|---|
| UI-CORE-001 | Tenant/Workspace lifecycle projection | Не реализовано в GET /api/workspaces: возвращаются только workspaces, activeWorkspaceId, defaultWorkspaceId. |
| UI-CORE-002 | Operator-authorized список pending Tenants | В просмотренной структуре есть POST /api/platform/tenants/{tenantId}/activate, но не найден GET/list для обнаружения pending Tenants. |
| UI-CORE-003 | ApiErrorCode, HTTP mapping, retry semantics | Требует согласования: CORE и UI имеют разные типы ApiErrorCode; новые endpoint-specific ошибки также не сведены в единый контракт. |
| UI-CORE-004 | Безопасный authenticated UI audit fixture | Не решено. Существующий небезопасный fixture-путь не запускать; синтетические Tenant/Workspace/User и обход авторизации запрещены. |
| UI-CORE-005 | Порядок UI-интеграции при незлитых ветках | Не решено. Согласованный integration target и санкционированный тестовый путь не определены. |

В исходном документе UI `docs/audits/UI_W4_CORE_REQUESTS_20261226.md` заголовок всё ещё указывает старую ветку `ui/w4-core-f52d74b`, хотя документ теперь находится в `UI-frontend`. Это устаревшие метаданные происхождения, а не текущая рабочая ветка. Сам документ помечает reviewed CORE SHA как `f52d74bc3d7ed088dbb74e17dba83722e16c8915`, что совпадает с текущим CORE HEAD.

Внутри документа запросы названы CORE-UI-01…05, тогда как Coordination зарегистрировал их как UI-CORE-001…005. Содержание соответствует один-к-одному; для дальнейшего общения использовать ID из Coordination: UI-CORE-001…005.

## 4. CORE → UI: найденные передачи и handoff-материалы

Проверены PR #127, комментарии PR, документы W-4.17 и текущие API-маршруты.

Найденные явные передачи:
1. Комментарий PR #127 от 2026-12-23: изменение контракта `POST /api/tenants/register`.
2. Комментарий PR #127 от 2026-12-23: новый контракт `POST /api/platform/tenants/{tenantId}/activate`.
3. `docs/waves/w-4-saas-product-foundation/W4_17_RUNTIME_API_BLOCKS_11_14.md`: явная пометка [ДЛЯ РОЛИ UI] для tenant-scoped GET просмотра результатов импорта:
   `GET /api/saas/product-blocks/onboarding?importJobId=<uuid>&afterRow=<row>&limit=<1..200>`.

Дополнительные UI-значимые контракты и изменения описаны в `docs/audits/UI_W4_HANDOFF_REGISTER.md` на UI-ветке и в W-4.17:
- optional `task` для AI reply schema;
- Support: ticket/SLA projection и recipient-scoped `inAppNotifications`;
- Onboarding: CSV/XLSX upload с исходными байтами, Base64, SHA-256, существующим importJobId и durable row outcomes;
- Commercial: опубликованные legal/commercial документы и role-scoped acceptance;
- AI: assistants, knowledgeSources и assistantVersions с ограниченными проекциями по роли;
- URL/sync knowledge ingestion, email/webhook dispatch, часть SLA automation, provider execution и monetized AI accounting остаются выключенными/deferred.

Не все пункты являются отдельными handoff-файлами или согласованными для production контрактами. Они должны рассматриваться как branch-level contract evidence и backlog до согласования интеграционной цели.

## 5. Проверенные API и доступность

### Workspace / Tenant lifecycle

На CORE HEAD `f52d74b…` найдены:

| Метод и путь | Что подтверждено кодом | Ограничение для UI |
|---|---|---|
| GET `/api/workspaces` | Возвращает `workspaces`, `activeWorkspaceId`, `defaultWorkspaceId`; discovery использует durable Tenant membership и approved mappings. | Нет lifecycle state/capabilities. Пустой список нельзя отличить от legacy/default, pending Tenant или active Tenant без Workspace. |
| POST `/api/workspaces/switch` | Проверяет session и server-side Tenant context/membership; обновляет активный Workspace в сессии. | Нельзя считать client ID доказательством доступа. |
| POST `/api/workspaces` | Tenant Admin guard; Tenant берётся из серверного контекста; создание и аудит выполняются сервером. | Нужен активный Tenant context и серверное право. |
| POST `/api/tenants/register` | Verified session; принимает только name; создаёт pending Tenant; ответ содержит `nextAction: platform_approval_required`. | Не означает автоматическую активацию. |
| POST `/api/tenants/first-workspace` | Session-only flow; принимает name; сервер сам определяет Tenant/User и требует active Tenant Admin; при успехе переключает сессию. | Нельзя отправлять Tenant ID/role/approval claims от клиента. |
| POST `/api/platform/tenants/{tenantId}/activate` | Строгая независимая Platform Operator авторизация; принимает пустой объект; активирует конкретный pending Tenant. | Без списка pending Tenants интерфейс очереди оператора не построить. |

В просмотренной папке `web/app/api/platform/tenants` найден маршрут только для `[tenantId]`; GET-список pending Tenants не обнаружен.

### SaaS product blocks 11–14

На CORE HEAD найден динамический маршрут `GET /api/saas/product-blocks/[block]`, защищённый Tenant API guard. Tenant/user/workspace/role берутся из серверного request context, а не из JSON запроса.

Подтверждённые в коде read projections:
- AI: `assistants`, `knowledgeSources`, `assistantVersions` с ролевыми ограничениями;
- Support: tickets, public incidents/status components, subscriptions и recipient-scoped in-app notifications;
- Onboarding: tenant-scoped onboarding/import data и пагинированные row outcomes;
- Commercial: опубликованные/effective legal и commercial terms projections.

Это код в CORE-ветке. PR #127 не слит в main; доступность этих маршрутов в общей или production-среде не подтверждена. В UI-ветке просмотренные `web/lib/api/hooks.ts` и `web/lib/api/types.ts` не содержат потребителя `/api/saas/product-blocks`. Полный checkout-wide поиск всех возможных прямых вызовов здесь не заявляется.

### Противоречие ApiErrorCode

На CORE HEAD `web/lib/api/types.ts` экспортирует:
`validation | not_found | duplicate | forbidden | conflict | unavailable | invalid_import | rate_limit`.

В UI-frontend на текущем HEAD `web/lib/api/types.ts` экспортирует:
`validation | not_found | duplicate | unavailable | invalid_import | rate_limit`.

Следовательно, UI-тип не содержит `forbidden` и `conflict`, присутствующих в CORE. Дополнительно SaaS routes возвращают endpoint-specific коды вроде `tenant_context_required`, `validation_error`, `authentication_required`, `platform_operator_required`, `tenant_not_pending`, `active_tenant_admin_required` и др. Их нельзя самовольно добавлять в общий union или приравнивать к нему без решения CORE. Это усиливает необходимость UI-CORE-003.

## 6. Состояние PR и CI

- PR #127: open, Draft, unmerged; head `f52d74bc3d7ed088dbb74e17dba83722e16c8915`; base `main`.
- CORE CI run `51889283448` на точном CORE HEAD: completed / success. В комментарии CORE на том же HEAD также заявлены зелёные non-UI проверки; UI audit был skipped by design, а не passed.
- UI static acceptance run `51900858568` на точном UI HEAD `7a297a4c86716bef9a3bacc99c4aa0ece28be10c`: completed / success. Успешны npm ci, TypeScript, ESLint, полный Vitest, focused Workspace selection tests, color-token checks и production build.
- UI workflow явно оставляет manual/authenticated SaaS checks outstanding. Responsive screenshots, authenticated Tenant E2E, физическое устройство и VoiceOver/NVDA не подтверждены этим запуском.
- Commit status API для обоих HEAD вернул пустой набор статусов; фактический результат Actions проверен отдельно по run ID выше.

Ссылки:
- PR #127: https://github.com/avsuglobov/Var3-Qwen/pull/127
- CORE CI: https://github.com/avsuglobov/Var3-Qwen/actions/runs/51889283448
- UI static acceptance: https://github.com/avsuglobov/Var3-Qwen/actions/runs/51900858568

## 7. Divergence и интеграционные ограничения

GitHub compare CORE `saas/w4-product-foundation` → UI `UI-frontend`:
- status: diverged;
- UI ahead by 424 commits;
- UI behind by 834 commits;
- merge base: `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`.

Это не основание для merge/rebase. Ветки не объединять. Слияние PR, изменение PR #127, main, backend и Coordination не выполнялись.

## 8. Блокировки

1. **UI-CORE-001:** серверная lifecycle/capability projection для Tenant/Workspace.
2. **UI-CORE-002:** авторизованный Platform Operator endpoint для поиска/списка pending Tenants.
3. **UI-CORE-003:** единый согласованный ApiErrorCode, HTTP mapping, endpoint-specific errors и retry semantics; дополнительно синхронизировать тип UI.
4. **UI-CORE-004:** санкционированный authenticated test identity/fixture без прямого SQL создания фиктивных Tenant/Workspace/User и без auth bypass.
5. **UI-CORE-005:** решение о допустимом integration target и тестировании до merge в main.
6. Нет входящей handoff inbox папки/отдельных CORE→UI handoff файлов в Coordination.
7. SaaS product-block API есть в CORE branch, но не подтверждён как доступный в main/shared runtime.
8. Ветки сильно разошлись; merge/rebase не допускается без отдельного решения владельца.

## 9. Независимые UI-задачи

Можно планировать независимо от новых CORE изменений, не выдавая это за интеграцию:
- продолжать UI polish для уже существующего Workspace selector: состояния loading/error/selection/stale и доступность;
- проверять responsive/layout и клавиатурную доступность существующих UI-компонентов без фиктивной SaaS-идентичности;
- проектировать типы/компоненты для import outcomes, Support notifications, AI projection и Commercial read-only screens на основании branch-level контрактов, но не включать их в доступные пользователю функции до решения об integration target;
- подготовить тесты pure UI state/formatting для подтверждённых DTO без fake Tenant/User и без production-path mocks;
- поддерживать UI audit register и список открытых CORE зависимостей.

Не запускать текущий audit fixture path, который напрямую создаёт тестовые SaaS identity rows. Не подменять реальные API mock-логикой в production path.

## 10. Изменения в этой задаче

На момент создания отчёта:
- frontend-компоненты не менялись;
- backend/API/DB/SQL/auth не менялись;
- Coordination не менялся;
- PR #127 и другие PR не менялись;
- в UI-frontend добавляется только этот отчёт.

## 11. Решение для владельца

Нужно определить согласованный integration target и подтвердить, разрешено ли UI разрабатывать и тестировать против CORE branch до merge PR #127. До такого решения новые SaaS API следует считать branch-level contracts, а не интегрированными/доступными в общей среде.

**Статус первичной синхронизации:** выполнена; новая разработка не начата; UI/CORE интеграция не подтверждена.
