# CORE ↔ UI — contract response and handoff status

**Дата:** 2026-12-26  
**Роль:** CORE  
**Текущий CORE branch:** `saas/w4-product-foundation`  
**UI branch HEAD при последнем анализе:** `019788a5b4c294ce9e3b6d924c08763be708d60e`  
**Coordination HEAD при последнем анализе:** `7de0deb50a4f30fa9079bf323e1b1af9a72c5bdf`

## Owner decision / integration target

Решение CD-008: UI разрабатывается и проверяется против CORE branch, не ожидая merge PR #127. Каждая проверка должна фиксировать точный CORE SHA.

- CORE: только `saas/w4-product-foundation`.
- UI: только `UI-frontend`.
- Coordination и `main` не изменялись.
- PR #127 остаётся Open / Draft / Unmerged.
- Никакие ветки не merge/rebase/cherry-pick'ились.

## UI-CORE-001 — Tenant/Workspace lifecycle projection

**CORE:** additive lifecycle projection реализован в `GET /api/workspaces`, прежние поля сохранены. Добавлены lifecycle `context.kind`, Tenant status/role и server-derived capabilities для первого/дополнительного Workspace. Ambiguous/unavailable состояния fail-closed. Capability — UI guidance; mutation route повторно проверяет полномочия.

**UI:** WorkspaceSwitcher consumer обнаружен на просмотренном UI runtime SHA. Полная совместная runtime/CI acceptance не подтверждена.

## UI-CORE-002 — Platform Operator pending Tenant discovery

**CORE:** `GET /api/platform/tenants/pending?limit=20&after=<cursor>&q=<search>` реализован с strict Platform Operator guard, только pending Tenant, стабильным cursor pagination и минимальным DTO. `generationEpoch` передаётся decimal string для сохранения PostgreSQL BIGINT precision.

**UI:** отдельный pending Tenant queue consumer на просмотренном UI HEAD не обнаружен; handoff CORE-UI-004 описывает DTO и security boundary.

## UI-CORE-003 — Unified API error catalog

CORE добавил общий HTTP error catalog, status fallback, Retry-After parsing и `ApiError.retryAfterMs`. Автоматические retries отсутствуют. 401 re-auth; 403 no retry; 409 refresh; 429 retry только при endpoint replay-safety; mutations при 500/503/network failure не повторять без idempotency/replay guarantee. Entitlement/quota/SQLSTATE остаются отдельными доменами.

UI branch имеет согласованные типы и retry metadata, но полная CI acceptance на актуальных SHA не подтверждена.

## UI-CORE-004 — Safe authenticated UI audit fixture

Fixture подготовлен в:
- `web/scripts/ui-audit-fixture.mjs`;
- `web/scripts/UI_AUDIT_FIXTURE.md`;
- `web/tests/ui-audit-fixture-safety.test.mjs`.

### Owner approval — received

**2026-12-26 владелец явно разрешил** синтетические Tenant, Workspace и User identities, создаваемые штатными HTTP lifecycle endpoints, исключительно для authenticated UI acceptance в локальной disposable PostgreSQL `aiws_audit`.

Это снимает owner-approval blocker, но не расширяет технический scope. Обязательные gates остаются: `AIWS_TEST_FIXTURE_OWNER_APPROVED=1`, `AIWS_TEST_FIXTURE_ENABLED=1`, PostgreSQL, localhost для DB и app, точное имя DB `aiws_audit`. Никаких shared/remote DB, CI, staging, production или real customer data.

Tenant/Workspace/memberships/mappings/lifecycle audit создаются штатными HTTP services. Единственный direct SQL seed — synthetic Platform Operator grant плюс audit row в disposable DB. Fixture не запускался; authenticated acceptance пока **не подтверждена**.

Handoff `CORE-UI-006` обновлён: owner approval получено; UI может выполнить локальный disposable run и acceptance. UI должен приложить CORE/UI SHA, команды/CI run IDs, результат и cleanup evidence. Если disposable local environment отсутствует — остановиться, не использовать shared DB.

## UI-CORE-005 — sequencing

Закрыт организационным решением CD-008: UI может продолжать работу против CORE branch без ожидания PR #127 merge. Merge/Ready и merge/rebase рабочих веток по-прежнему запрещены без отдельного разрешения.

## Дополнительная граница AI editor / CRM permissions

Handoff `CORE-UI-007` описывает: только `maxInputChars`, `maxImages`, `maxAttachments` являются активными assistant limits; `quality`/`maxCostMinor` не являются активными controls; `crmPermissions` — ссылки, а не grants. CRM-class tasks остаются forbidden до durable Tenant-scoped grant registry и operation-level authorization adapter.

## Проверки и ограничения

- Добавлены backend tests для lifecycle projection, Workspace route, pending Tenant route, error catalog и fixture safety.
- Локальные npm/TypeScript/lint/Vitest/PostgreSQL команды не выполнялись через GitHub connector; тесты не объявляются PASS.
- Полный authenticated fixture не запускался; acceptance не подтверждена.
- UI branch, Coordination и `main` не изменялись.
- PR #127 не переводился в Ready и не сливался.
- Не выполнялись deployment, staging/production DDL, real Tenant mapping, live billing, provider enablement или customer onboarding.
- TC/TAC/TM adapter, OAD approvals, real Tenant mapping, OAD-05, provider-attempt reconciliation и TC-W4-001 остаются отдельными release gates. Owner approval для disposable fixture их не отменяет.

## Следующие действия

1. UI agent выполняет CORE-UI-006 только локально на fresh disposable `aiws_audit`, если такая среда доступна.
2. UI фиксирует точные CORE/UI SHA, команды, результаты и cleanup evidence.
3. CORE продолжает независимую backend-разработку; новые UI dependencies передаются отдельными уникальными CORE-UI handoffs.
