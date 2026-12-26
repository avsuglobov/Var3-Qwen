# UNIFIED INTEGRATION PLAN — CORE + UI

**Дата:** 2026-12-26  
**Статус:** ANALYTICAL BASELINE / NO-GO FOR TRANSFER  
**Назначение:** единая карта подготовки интеграции CORE и UI на основании двух декомпозиций и двух независимых cross-review.

## 1. Итоговое решение

Обе декомпозиции принимаются как верхнеуровневые карты с замечаниями:

- CORE cross-review UI: **ACCEPT WITH GAPS**.
- UI cross-review CORE: **ACCEPT WITH GAPS**.
- Перенос пакетов и массовое объединение веток: **NO-GO**.
- Production admission: **NO-GO**.

Это не отказ от архитектуры и не требование переписывать обе ветки. Основные технические пакеты определены правильно, но перед переносом их необходимо разложить на независимо проверяемые slices и закрыть фундаментальные блокеры.

## 2. Зафиксированные источники и SHA

| Источник | Зафиксированный SHA | Назначение |
|---|---|---|
| main | `2f3c312d6f779d6f13e76c212ec8cbb24e721d2f` | базовый снимок |
| UI-frontend | `a424e2173cd90da873e426a7138dd3c6534d2456` | UI code snapshot |
| CORE code baseline | `d9167b182e7834b15c46ec067194581534ce6164` | CORE исходники, проверенные в декомпозиции |
| CORE decomposition report | `fb77223a456086d5a4fbdd1543d0460416862f21` | commit аналитического отчёта |
| Coordination UI decomposition | `bc61cbf99ba898cfed184c62166c00c1a4783f67` | commit UI-декомпозиции |
| CORE cross-review | `f55dbf8de3cef6a2f3e2877ceeee92f05de73f64` | CORE проверка UI |
| UI cross-review | `9d224e8bc4b4e2bdaafc36d4c10972aa97605455` | UI проверка CORE |

CORE report commit добавил аналитический документ поверх CORE code baseline; его нельзя выдавать за новый проверенный продуктовый SHA. При следующем этапе refs необходимо перепроверить.

Документы:
- [CORE P0 decomposition](https://github.com/avsuglobov/Var3-Qwen/blob/saas/w4-product-foundation/docs/coordination/handoffs/inbox/CORE-P0-PACKAGE-DECOMPOSITION-RESULT.md)
- [UI P0 decomposition](https://github.com/avsuglobov/Var3-Qwen/blob/Coordination/docs/coordination/handoffs/inbox/UI-P0-PACKAGE-DECOMPOSITION-RESULT.md)
- [CORE cross-review](https://github.com/avsuglobov/Var3-Qwen/blob/saas/w4-product-foundation/docs/coordination/handoffs/inbox/CORE-CROSS-REVIEW-UI-P0-RESULT.md)
- [UI cross-review](https://github.com/avsuglobov/Var3-Qwen/blob/Coordination/docs/coordination/handoffs/inbox/UI-CROSS-REVIEW-CORE-P0-RESULT.md)

## 3. Согласованная карта пакетов

CORE parent packages сохраняются как технические слои. Внутри них вводятся отдельные acceptance slices, чтобы не переносить несколько пользовательских сценариев одним неделимым блоком.

| ID | Пакет / slice | Владелец границы | Зависимости | Статус |
|---|---|---|---|---|
| P0-E | Storage topology и durable data guarantees | CORE | решение владельца о deployment topology | BLOCKER |
| P0-D | Shared API contract baseline | Совместно: CORE producer, UI consumer reviewer | параллельно с P0-E | OPEN |
| P0-A | Account identity и shared session authority | CORE; UI принимает browser lifecycle | P0-E и решение об auth authority | BLOCKER |
| P0-B1 | Tenant registration | CORE lifecycle; UI onboarding | P0-A, P0-D | UI consumer отсутствует |
| P0-B2 | Platform approval / activation | CORE control plane; UI Platform Operator | P0-A, P0-B1, P0-C | UI страница есть, навигация/приёмка неполны |
| P0-B3 | First Workspace provisioning | CORE lifecycle; UI Workspace selector | P0-B1/B2, P0-C | отдельная приёмка |
| P0-B4 | Workspace discovery и switching | CORE context; UI selector/shell | P0-A, P0-B3, P0-C | отдельная приёмка |
| P0-C | Server authorization | CORE | P0-A, P0-B; route matrix и negative tests | BLOCKER |
| UI-SHELL | SaaS shell, navigation, responsive/a11y | UI | принятые P0-D/A/B/C контракты | OPEN |
| UI-MEMBERSHIP | Tenant membership administration | CORE contract + UI consumer | P0-A/B/C/D | UI consumer/полный контракт не подтверждены |
| UI-SUPPORT | Support intake/read, admin actions, notification preferences | CORE product block + UI | P0-A/B/C/D; разделить действия по permissions | PARTIAL |
| UI-IMPORT | SaaS Import | CORE onboarding block + новый UI consumer | P0-A/B/C/D, durable job contract | UI consumer отсутствует |
| UI-AI | SaaS AI product block | CORE AI block + новый UI consumer | P0-A/B/C/D; отдельный AI accounting track | UI consumer отсутствует |
| LEGACY | Legacy CRM/Leads/AI/Import compatibility | CORE + UI по существующим legacy контрактам | отдельная совместимость | НЕ ПЕРЕИМЕНОВЫВАТЬ В SaaS |

## 4. Зависимости и рекомендуемый порядок

1. **P0-E — Storage topology decision.** Владелец утверждает целевую топологию. CORE описывает и доказывает требуемые гарантии конкурентной работы, восстановления и согласованности.
2. **P0-D — API contracts.** Идёт параллельно с архитектурным решением Storage: route → method → request/response DTO → UI call-site → errors/status → idempotency/replay.
3. **P0-A — Account identity/session.** Зафиксировать shared authority, cookie/session lifecycle и отзыв сессии между экземплярами; принять реальный authenticated browser flow.
4. **P0-B — Tenant lifecycle slices.** Отдельно registration, approval/activation, first Workspace и discovery/switching.
5. **P0-C — Authorization.** Принять полную route-to-principal/scope/permission/method matrix и runtime negative acceptance. Не смешивать account role, Tenant role, Workspace role и Platform Operator grant.
6. **UI-SHELL.** Подключить навигацию и оболочку к принятым серверным контрактам; отдельно принять Support и Platform Operator entry/navigation.
7. **Product consumers.** По одному принимать Support, SaaS Import, SaaS AI и Tenant membership administration.
8. **Paired acceptance.** Проверить конкретную пару CORE/UI SHA, затем выбрать один небольшой transfer slice. Это не разрешает массовый перенос.

UI может заранее анализировать и проектировать визуальные состояния независимо, но нельзя объявлять такой UI интегрированным или обходить незакрытые серверные гарантии.

## 5. Блокеры и обязательные gates

### B-01 — Storage / multi-instance
Текущая реализация содержит process-local mirror/write-behind и документированное ограничение одного процесса приложения на базу. Multi-instance consistency не доказана. До переноса требуется решение topology и проверяемые гарантии конкурентных записей, invalidation/version fencing, crash/restart recovery, blob/search consistency, migration и backup/restore.

### B-02 — Generation fencing
Проверка epoch отсутствует в отдельных Tenant request/provisioning paths. Требуется единый server-side инвариант на каждом защищённом request и mutation path. Проверить stale/future epoch, revocation и activation race. Это подтверждённое расхождение реализации, но не заявление о воспроизведённом exploit.

### B-03 — Authorization
Нет завершённой матрицы route → HTTP method → principal → Tenant/Workspace scope → permission → guard/service recheck → ожидаемый отказ. Нужны runtime negative tests для cross-Tenant, cross-Workspace, forged identifiers/roles, revoked membership и независимого Platform Operator grant.

### B-04 — Auth/session authority
Auth/session authority хранится в `.data/secrets.json`; общая видимость и отзыв между экземплярами не доказаны. Требуется утверждённая shared session authority и browser acceptance: login, reload/restore, TOTP при применимости, expiry/401, logout, revocation.

### B-05 — UI product consumers
Отсутствуют полноценные UI consumers для Tenant registration, SaaS Import и SaaS AI. Tenant membership administration также не подтверждён как самостоятельный SaaS UI/API lifecycle. Legacy onboarding, Leads import и Agents UI не считать заменой этим сценариям.

### B-06 — Product navigation and acceptance
Support и Platform Operator страницы существуют, но навигация и полноценная приёмка не завершены. Support следует разделить на intake/read, privileged actions и notification preferences. Для Platform Operator принять отдельное решение по shell/navigation и прямому URL.

### B-07 — API contract behavior
Нужна полная route-to-DTO-to-call-site матрица. Отдельно решить неизвестный HTTP 409 fallback, политику при несовпадении `body.code` и HTTP status, Retry-After и endpoint-specific idempotency/replay/ambiguous response.

### B-08 — UI quality gates
Нет authenticated browser acceptance на согласованной паре SHA, полноценной responsive/visual проверки и доказательств keyboard/focus и VoiceOver/NVDA acceptance.

### B-09 — Safe test fixture
Нынешний UI fixture с прямым SQL и `TRUNCATE ... CASCADE` не разрешён к запуску. Узкое разрешение на synthetic identities относится только к локальной disposable `aiws_audit` через штатные HTTP lifecycle endpoints и обязательные safety gates. Оно не распространяется на текущий destructive fixture, CI/shared/staging/production.

## 6. Уточнение по общим файлам

| Файл / область | Владелец |
|---|---|
| `web/lib/api/types.ts` | Совместный контракт; CORE steward/producer, UI consumer reviewer |
| `web/lib/api/error-catalog.ts` | CORE — серверная семантика; UI — проверка consumer fallback |
| `web/lib/server/store.ts`, auth, Tenant services, guards, SQL/migrations | Только CORE |
| `web/lib/api/rest-adapter.ts`, workspace selection, WorkspaceSwitcher, AppShell, nav | UI |
| `.github/workflows/ui-audit.yml` и fixture harness | Совместная операционная граница: CORE отвечает за DB/identity/safety, UI — за browser сценарии/artifacts |
| `AGENTS.md` | Владелец продукта / Координатор |

**Важное уточнение:** blob SHA `types.ts` и `error-catalog.ts` в CORE/UI различаются, но UI cross-review сообщает, что содержимое семантически совпадает (комментарии/перевод строки). Не объявлять это доказанным DTO drift. Реальные контрактные вопросы перечислены в B-07.

## 7. Минимальная карточка переносимого пакета

Ни один пакет не считается готовым к переносу без заполнения всех пунктов:

- точный CORE code SHA и UI code SHA;
- commit SHA исходных аналитических отчётов;
- точные файлы и границы пакета;
- API route + HTTP method;
- request/response DTO, поля, nullability, enum и pagination;
- конкретный UI call-site/consumer;
- principal, Tenant/Workspace scope и permission authority;
- error/status, retry, idempotency, replay и ambiguous-response behavior;
- CORE route/service tests и UI component/consumer tests;
- authenticated browser tests, если задействованы identity/context;
- responsive, keyboard, screen-reader и visual evidence;
- CI run URL и точный SHA, на котором он выполнен;
- владелец, критерии rollback/recovery и явное решение Координатора/владельца о конкретном transfer slice.

CI PASS на старом SHA не является доказательством приёмки нового SHA. Static tests, PostgreSQL integration, security negative tests, authenticated browser E2E и visual/accessibility acceptance — разные классы доказательств.

## 8. Решения владельца продукта

До соответствующих transfer gates необходимо получить явные решения:

1. Целевая deployment topology: один процесс на БД или multi-instance/multi-host.
2. Canonical shared auth/session authority и правила миграции/отката.
3. Generation epoch invariant и fail-closed поведение.
4. Legacy/default Workspace mode и пользовательский путь первого Workspace.
5. Platform Operator grant/revoke, break-glass и отдельная навигация.
6. Канонический источник миграций и карта соответствия двух migration authorities.
7. Утверждение route-specific TM/TAC/OAD approvals; не подключать их глобально по умолчанию.
8. Политика неизвестного 409 и несовпадения body.code/status.
9. Tenant membership lifecycle: invite, role change, revoke, owner transfer.
10. Границы Support actions и уведомлений.
11. Граница SaaS AI product UI и AI usage/credits accounting — это разные пакеты.

Не подставлять числовые квоты, коммерческие значения или неутверждённые продуктовые правила.

## 9. Условия перехода от NO-GO к выборочному переносу

Перенос можно рассматривать только после того, как:

- закрыты B-01…B-04 и для каждого есть проверяемые доказательства;
- P0-D contract inventory принят CORE и UI;
- каждый выбранный slice имеет отдельную карточку и acceptance criteria;
- безопасный тестовый механизм письменно согласован и соответствует среде;
- выполнена paired acceptance на точной паре CORE/UI SHA;
- владелец/Координатор явно одобрил именно этот slice.

Первый перенос должен быть узким, обратимым и не затрагивать остальные пакеты. Массовое объединение веток не является рекомендуемой стратегией.

## 10. Границы этого документа

Это аналитическая координационная карта, а не техническое задание на реализацию. Она не разрешает изменение продуктового кода, тестов, workflow, SQL, миграций или инфраструктуры и не разрешает merge/rebase/cherry-pick.

Следующий шаг — сверить эту карту с владельцами CORE/UI и получить решения по блокерам; после этого подготовить отдельные transfer cards для одного выбранного пакета.
