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


---

## CORE continuation checkpoint — 2026-12-26 13:47 +07:00

### Exact source and branch boundaries

- CORE implementation fixes are on `saas/w4-product-foundation`; see the commit chain and PR #127 current head for the exact checkpoint.
- UI branch was re-read at `34e0a25b4e7de496d6bf1dd1fc48d7df2a495181`. Its delta since the prior UI checkpoint adds Support ticket creation and its compatibility report; no CORE or Coordination changes were made by UI.
- Coordination was re-read at its current branch HEAD before this continuation. It remains read-only.
- PR #127 remains Open / Draft / Unmerged. No merge, Ready transition, rebase or branch merge was performed.

### CI failures diagnosed and CORE-owned corrections committed

The failed CORE CI on `c44ac969a505eb558407c3cf705ef9c9a8791043` had three CORE test failures:
1. REST adapter test expected HTTP 500 fallback `unavailable`, contradicting the shared catalog's HTTP 500 → `internal_error` and HTTP 503 → `unavailable`.
2. Route guard inventory expected 126 routes although the additive authenticated route inventory contains 127.
3. `GET /api/workspaces` route test mock omitted the newly used `resolveRuntimeTenantLifecycle` export.

Corrections:
- `2b57beac15c78cacec4dc2bb11cd63c537181383` — align CORE REST adapter test with HTTP 500 catalog.
- `567eea7115c01d0520eededa6a7508352431aa1f` — update route inventory count while retaining per-route guard assertions.
- `81f6b944b2140ce1458c93f7bd30075cea7dd927` — complete lifecycle route mock with the projection dependency.

No production error mapping or authorization boundary was weakened.

### Additional security correction — SaaS AI CRM tasks

Source review for UI-CORE-006 found a fail-open condition: CRM task denial depended on `crmPermissions.length`. With an empty array, CRM-class tasks could continue. The guard now unconditionally denies `crm_analysis`, `crm_enrichment`, `company_analytics`, and `workflow_automation` immediately after loading the active assistant, before knowledge-source/blob reads or AI provider execution.

- Implementation commit: `be47ef9f048db20e443fff264037e72795bc244f`
- Test commit: `1de0c6d3d66e94e2502bb2ced3aaa387e40d3e13`
- Tests cover all four task types, empty/populated permission references, member/admin context, and early denial before knowledge loading.
- This is fail-closed; CRM functionality remains disabled pending a durable Tenant-scoped grant registry and operation-level authorization adapter.

### Additional additive API projection — assistant capabilities

`GET /api/saas/product-blocks/ai` now adds server-derived action capabilities:
- top-level `canCreateAssistant: true`;
- per assistant `canCreateVersion` for Tenant Admin or owner;
- `canPublish` and `canDisable` for Tenant Admin only.

The query reads owner identity server-side, computes capabilities and removes the raw owner identifier before serializing the DTO. Mutation endpoints retain independent server-side authorization.

- Route implementation: `14f7c06323a5e004fba0242d6607c1a2779801d1`
- Initial test expectation alignment: `7c842076e94e1850cfdb693fb78881730ec47fe0`
- Capability projection tests: `3086b0dd5dbf419bd827261238bbb868e3e9252a`
- UI handoff: `docs/coordination/handoffs/inbox/CORE-UI-009.md`

### Provider scope remains an open architecture blocker

The current AI gateway's `readAiGatewayBlock()` reads `readCredentials()`; for named Workspaces, this resolves `.data/secrets-ws/<workspaceId>.json`. This is Workspace-scoped configuration, not a proven Tenant-scoped provider catalog. No Tenant provider registry, secret lifecycle or safe provider projection was implemented in this continuation.

UI must not present Workspace provider profiles as Tenant SaaS configuration or expose provider selection based on that assumption. A Tenant-scoped source and lifecycle require a separate CORE design/implementation before the SaaS assistant editor can safely expose provider/model controls.

### UI static acceptance evidence

UI W-4 static acceptance run `51911370589` on UI SHA `34e0a25b4e7de496d6bf1dd1fc48d7df2a495181` failed only the full-suite test asserting HTTP 500 → `unavailable`; TypeScript, ESLint, focused Workspace selection tests, color checks and production build passed. The UI test remains unmodified on the UI branch; CORE handoff `CORE-UI-008` requests the test-only expectation correction to `internal_error`.

### Latest CORE CI state at report writing

The new CORE run set was queued on the updated PR head; no PASS is claimed until the jobs complete on that exact SHA. UI-аудит remains skipped by workflow design and is not UI acceptance evidence.

### Handoffs

- `CORE-UI-008`: UI test expectation for HTTP 500 fallback.
- `CORE-UI-009`: assistant action capability projection; provider-scope boundary; CRM tasks remain forbidden.

No authenticated UI fixture execution is claimed. Owner approval remains limited to local disposable PostgreSQL `aiws_audit`; no CI/shared/remote/staging/production use is authorized.


---

## CI follow-up — 2026-12-26

### Failure at CORE SHA `857578d72bfda69f6b2211c3416e9ab791bf858f`

The failed main CI and both TC/TX PostgreSQL 16/17 acceptance jobs shared one Vitest failure:

`tests/saas-product-blocks-ai-route.test.ts` → `preserves the full Tenant-scoped assistant-version projection for Tenant Admin`.

The test searched for the old SQL prefix `SELECT id,code,display_name`, while the additive assistant-capability projection correctly changed the internal query to `SELECT id,owner_user_id,code,display_name`. The assertion then operated on an undefined query match. This was a stale test selector, not a runtime route or PostgreSQL defect.

Correction committed:
- `05e4017ecc28c6d655f88b6545302bb8858095d5` — update the test selector to the current query prefix.
- No production code, authorization rule, API DTO, or security check was weakened.

Evidence before correction:
- Main CI: 1,494 passed, 1 failed, 30 skipped.
- TC/TX PG16 and PG17 acceptance: both failed on the same single Vitest test; database acceptance setup and the other focused tests passed.
- W-4 entitlement projection PG16/PG17: PASS.
- E2E security: PASS.
- Other independent OFQ-1 / TAC / provisioning / migration / security-drift jobs: PASS.

### Fresh verification

New CI runs are queued on exact CORE SHA `05e4017ecc28c6d655f88b6545302bb8858095d5`:
- PR CI run `51914104387`;
- TC/TX PG16/PG17 run `51914104241` (PR) and `51914100263` (push);
- remaining required workflow matrix is also queued.

No PASS is claimed until these exact-SHA runs complete. UI-audit workflow is skipped by design and is not UI acceptance evidence.


---

## CORE continuation checkpoint — Support contract response (2026-12-26)

### Verification refs and CI

- CORE branch HEAD at start of this checkpoint: `2a776d55fec968feab70f985b6fa3dd6c2af9c83`.
- UI branch HEAD: `2fab3638d8f013dec925efb09dd33de1e609ff4f`.
- Coordination branch was re-read at HEAD `5375266de72ba65680b47da26b6d0b4b6f46ed5b`; read-only.
- CORE PR #127 remains Open / Draft / Unmerged. No Ready transition, merge, main change, UI change or Coordination change.
- CORE CI run `51914141347`: success; CORE W-4 TC/TX PG16/PG17 run `51914141289`: success.
- UI W-4 static acceptance run `51914589002`: success on exact UI HEAD above. This is static acceptance, not authenticated UI fixture acceptance.

### UI-CORE-007 response / CORE-UI-010

Created `docs/coordination/handoffs/inbox/CORE-UI-010.md` to provide the verified Support contract and limits.

Confirmed:
- Support GET is Tenant-context guarded; Tenant Admin sees Tenant tickets, member sees own requester tickets; incident and incident update reads are limited to public-visible incidents.
- Notification subscriptions and in-app notification rows are scoped to current Tenant/user recipient.
- Only in-app subscription channel is accepted. Subscription/toggle responses explicitly report `dispatchEnabled:false`.
- Ticket lifecycle events (create/status/comment/assignment/priority/first-response) are persisted but do not trigger notification delivery.
- Public incident updates have a narrow Platform Operator-only transactional fanout to opted-in in-app recipients for `incident.updated`. This is not a general dispatcher and does not provide email/webhook delivery.
- No notification read/ack endpoint or read state exists. Stored `status='sent'` is not a read receipt.
- SLA uses elapsed-time calculation only when no business calendar is configured. A configured business calendar yields deferred calculation; no business-hours result is asserted.
- `escalationRoles` is an informational projection for Tenant Admin, not assignment or a dispatched escalation.

Sources: `web/app/api/saas/product-blocks/[block]/route.ts`, `web/lib/server/saas/product-blocks-contract.ts`, `web/lib/server/storage/pg-migrations.ts`, Platform Support incident routes and focused Support tests. No runtime or schema change was required for this contract clarification.

### Remaining CORE work

A durable notification outbox/dispatcher, delivery retries/idempotency, read/ack model, and business-calendar SLA engine remain separate CORE design/implementation tasks. They require explicit design review and must not be enabled as live dispatch or production migrations under the current permissions.
