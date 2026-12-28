# CORE + main — временная интеграционная проверка

**Дата:** 2026-12-26  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Статус:** функциональная и техническая приёмка завершена; все 4 GitHub Actions workflow завершились PASS на точном tested SHA `2ab040e19c00d0cd6b7db60e6f014055264003cb`.  
**Рекомендация:** **ГОТОВО К ИНТЕГРАЦИИ** по результатам code-level acceptance. Это не production approval: реальные Tenant mappings, OAD-05 и другие release gates остаются открытыми.

## 1. Исходные SHA

| Источник | SHA до работы | SHA после проверки |
|---|---|---|
| `main` | `749a4048ad5149a409767a757aa6336c1cc1f78d` | `749a4048ad5149a409767a757aa6336c1cc1f78d` — не изменён |
| `saas/w4-product-foundation` (CORE) | `acaf7d48f2aa0849d36476b96190964a3bf1edc4` | тот же — не изменён |
| `UI-frontend` | `a424e2173cd90da873e426a7138dd3c6534d2456` | тот же — не изменён |
| `Coordination` | `5375266de72ba65680b47da26b6d0b4b6f46ed5b` | тот же — не изменён |
| `integration/core-main-check-20261226` | создана от main | merge `fd782f5aa32b486c64c2857f20cbbb752871a4e9`; tested HEAD `2ab040e19c00d0cd6b7db60e6f014055264003cb` |

Предоставленные владельцем исходные SHA main и CORE совпали с фактическими HEAD при старте. Молчаливой подмены не было.

## 2. Merge base и статистика расхождений

- Merge base: `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`.
- CORE относительно main до merge: **913 ahead / 305 behind**, compare status `diverged`.
- main относительно merge base: 305 commits ahead.
- CORE относительно merge base: 913 commits ahead.
- Ветки не являются линейными; это полноценное объединение двух разошедшихся историй.
- На merge base сравнивались полные Git trees (recursive tree API, без truncation).

## 3. Результат объединения

<https://github.com/avsuglobov/Var3-Qwen/commit/fd782f5aa32b486c64c2857f20cbbb752871a4e9>

- Создана временная ветка от точного main SHA: `integration/core-main-check-20261226`.
- Создан merge commit: `fd782f5aa32b486c64c2857f20cbbb752871a4e9`.
- Первый parent: main `749a4048ad5149a409767a757aa6336c1cc1f78d`.
- Второй parent: CORE `acaf7d48f2aa0849d36476b96190964a3bf1edc4`.
- Tree SHA: `0dd119511576eb13ea5dd09bbbf97f10dabb81b8`.
- Ветка содержит двухродительский merge commit; main и CORE не перемещались.
- Сравнение main → merge: **914 ahead / 0 behind**, 201 изменённый файл, 13 544 additions / 75 deletions.
- Итоговое дерево: 1 625 blob-файлов, recursive tree не truncated.

Merge tree построен как трёхстороннее объединение относительно общего merge base: к дереву main применены CORE-only изменения; main-only изменения оставлены как есть. Изменения в одинаковых путях были сопоставлены по blob SHA.

## 4. Список разрешённых конфликтов

**Разрешённых конфликтов: 0.**

Проверка всех путей относительно merge base выявила:
- 140 путей, изменённых только в main;
- 201 путь, изменённый только в CORE;
- 4 пути изменены в обеих ветках, но итоговый blob SHA совпадает — содержимое идентично;
- 0 путей, где обе ветки независимо изменили один и тот же путь в разное содержимое;
- 0 add/add, modify/delete или delete/modify конфликтов.

Следовательно, ручное разрешение конфликтов не потребовалось. Это не доказывает отсутствие семантических конфликтов между разными модулями — они требуют тестов.

## 5. Нерешённые конфликты

- Git-level нерешённых конфликтов: **0**.
- Семантическая совместимость API, auth, DB, runtime и тестов: **не подтверждена** — проверки на merge SHA не были исполнены.
- Продуктовые решения не разрешались автоматически. Открытые решения перечислены в разделе 9.

## 6. Изменённые файлы после объединения

Ниже — полный список 201 файлов, отличающихся от main на merge SHA, сгруппированный по назначению. Сводные stats GitHub: 13 544 additions / 75 deletions.

### Workflows (13)
- `.github/workflows/ci.yml`
- `.github/workflows/ofq1-audit-cursor.yml`
- `.github/workflows/ofq1-audit-provider-recovery.yml`
- `.github/workflows/ofq1-found-ack-cursor-orchestration.yml`
- `.github/workflows/ofq1-found-ack-cursor-recovery.yml`
- `.github/workflows/ofq1-found-ack-recovery.yml`
- `.github/workflows/ofq1-phase0-gate-contracts.yml`
- `.github/workflows/ui-audit.yml`
- `.github/workflows/w2-1-1a-provision-matrix.yml`
- `.github/workflows/w2-1-1b-provision-tool-matrix.yml`
- `.github/workflows/w2-1-1d-e-tac09.yml`
- `.github/workflows/w3-1-tenant-postgres.yml`
- `.github/workflows/w4-txcore-postgres.yml`

### Root instructions and deployment docs (2)
- `AGENTS.md`
- `DEPLOY.md`

### Documentation and handoffs (51)
- `docs/coordination/handoffs/inbox/CORE-UI-003.md`
- `docs/coordination/handoffs/inbox/CORE-UI-004.md`
- `docs/coordination/handoffs/inbox/CORE-UI-005.md`
- `docs/coordination/handoffs/inbox/CORE-UI-006.md`
- `docs/coordination/handoffs/inbox/CORE-UI-007.md`
- `docs/coordination/handoffs/inbox/CORE-UI-008.md`
- `docs/coordination/handoffs/inbox/CORE-UI-009.md`
- `docs/coordination/handoffs/inbox/CORE-UI-010.md`
- `docs/waves/w-4-saas-product-foundation/COMMERCIAL_OWNER_APPROVAL_POST_DEPLOY_RUNBOOK.md`
- `docs/waves/w-4-saas-product-foundation/PLATFORM_OPERATOR_POST_DEPLOY_RUNBOOK.md`
- `docs/waves/w-4-saas-product-foundation/TC-W4-001_SHARED_ENVIRONMENT_RUNBOOK.md`
- `docs/waves/w-4-saas-product-foundation/TC0201_0205_SANITIZED_EXPORT_INTAKE_RUNBOOK.md`
- `docs/waves/w-4-saas-product-foundation/TENANT_APPROVAL_ACTIVATION_API_CONTRACT_V1.md`
- `docs/waves/w-4-saas-product-foundation/TENANT_FIRST_WORKSPACE_API_CONTRACT_V1.md`
- `docs/waves/w-4-saas-product-foundation/TENANT_REGISTRATION_API_CONTRACT_V1.md`
- `docs/waves/w-4-saas-product-foundation/TM_SAAS_ROUTE_INTEGRATION_GATE.md`
- `docs/waves/w-4-saas-product-foundation/W3_TC_IDENTITY_BRIDGE_CONTRACT.md`
- `docs/waves/w-4-saas-product-foundation/W3_TC_ROLE_IDENTITY_CROSSWALK.md`
- `docs/waves/w-4-saas-product-foundation/W4_11_14_FOUNDATION_AND_GATES.md`
- `docs/waves/w-4-saas-product-foundation/W4_16_AI_PROVIDER_USAGE_INTEGRATION.md`
- `docs/waves/w-4-saas-product-foundation/W4_16_TEST_MATRIX.md`
- `docs/waves/w-4-saas-product-foundation/W4_17_PRODUCT_BLOCKS_11_14_FOUNDATION.md`
- `docs/waves/w-4-saas-product-foundation/W4_17_RUNTIME_API_BLOCKS_11_14.md`
- `docs/waves/w-4-saas-product-foundation/W4_6_1_RUNTIME_AND_TC0201_0205_STATUS.md`
- `docs/waves/w-4-saas-product-foundation/W4_8_GREENFIELD_TENANT_LIFECYCLE_ACCEPTANCE.md`
- `docs/waves/w-4-saas-product-foundation/W4_9_PLAN_CATALOG_SUBSCRIPTION_RUNTIME_CONTRACT.md`
- `docs/waves/w-4-saas-product-foundation/W4_AI_ENTITLEMENT_RUNTIME_ADAPTER_DESIGN.md`
- `docs/waves/w-4-saas-product-foundation/W4_AI_PRODUCT_BLOCKS_CONSUMER_AUDIT_AND_TC0201_0205_VALIDATION_MATRIX.md`
- `docs/waves/w-4-saas-product-foundation/W4_AI_PRODUCT_BLOCKS_READ_ROUTE_TECHNICAL_DESIGN.md`
- `docs/waves/w-4-saas-product-foundation/W4_API_ERROR_CATALOG_AND_RETRY_POLICY.md`
- `docs/waves/w-4-saas-product-foundation/W4_CANONICAL_AI_ACCOUNTING_AUTHORITY_RECOMMENDATION.md`
- `docs/waves/w-4-saas-product-foundation/W4_CORE_BLOCKS_1_3_AUDIT_AND_ROUTE_GATE.md`
- `docs/waves/w-4-saas-product-foundation/W4_CORE_UI_CONTRACT_RESPONSE_20261226.md`
- `docs/waves/w-4-saas-product-foundation/W4_CORE_UI_INITIAL_SYNC_20261226.md`
- `docs/waves/w-4-saas-product-foundation/W4_EXTERNAL_APPROVAL_REQUEST_PACK.md`
- `docs/waves/w-4-saas-product-foundation/W4_EXTERNAL_BLOCKER_CLEARANCE_AND_ROUTE_ADMISSION.md`
- `docs/waves/w-4-saas-product-foundation/W4_GREENFIELD_BASELINE_RECEIPT_AND_LIFECYCLE_REVALIDATION.md`
- `docs/waves/w-4-saas-product-foundation/W4_IMPLEMENTATION_STATUS.md`
- `docs/waves/w-4-saas-product-foundation/W4_LEGACY_AI_ENTITLEMENT_BOUNDARY_REVIEW.md`
- `docs/waves/w-4-saas-product-foundation/W4_ONBOARDING_END_TO_END_SECURITY_REVIEW.md`
- `docs/waves/w-4-saas-product-foundation/W4_SAAS_ROUTE_CANDIDATE_INVENTORY.md`
- `docs/waves/w-4-saas-product-foundation/W4_STAGES_1_5_CONSOLIDATED_READINESS.md`
- `docs/waves/w-4-saas-product-foundation/W4_SUPPORT_NOTIFICATION_DELIVERY_READ_ACK_AND_SLA_DESIGN.md`
- `docs/waves/w-4-saas-product-foundation/W4_TC0201_0205_SPEC_RECONCILIATION.md`
- `docs/waves/w-4-saas-product-foundation/W4_TC_AI_ENTITLEMENT_PROJECTION_CONTRACT.md`
- `docs/waves/w-4-saas-product-foundation/W4_TC_ENTITLEMENT_BLOCKER_RESOLUTION.md`
- `docs/waves/w-4-saas-product-foundation/W4_TC_ENTITLEMENT_DISPOSABLE_IMPLEMENTATION_REPORT.md`
- `docs/waves/w-4-saas-product-foundation/W4_TC_ENTITLEMENT_OUTBOX_ACCEPTANCE_PLAN.md`
- `docs/waves/w-4-saas-product-foundation/W4_TC_ENTITLEMENT_PHYSICAL_SCHEMA_DESIGN.md`
- `docs/waves/w-4-saas-product-foundation/W4_TC_NATIVE_AI_ACCOUNTING_CONTRACT_DESIGN.md`
- `docs/waves/w-4-saas-product-foundation/W4_TRANSACTION_CORE_AND_AI_CREDIT_RUNTIME_BOUNDARY_REVIEW.md`

### Infrastructure, SQL and TC contracts (40)
- `infra/entitlements/001_commercial_outbox.sql`
- `infra/entitlements/002_tc_entitlement_projection.sql`
- `infra/entitlements/README.md`
- `infra/entitlements/relay.py`
- `infra/entitlements/test_entitlement_projection.py`
- `infra/saas/w4/W4-003-ai-reservation-period-identity.sql`
- `infra/saas/w4/W4-004-ai-settlement-idempotency.sql`
- `infra/txcore/contracts/tc0201_0205_v1/README.md`
- `infra/txcore/contracts/tc0201_0205_v1/greenfield/README.md`
- `infra/txcore/contracts/tc0201_0205_v1/greenfield/bootstrap-policy.v1.json`
- `infra/txcore/contracts/tc0201_0205_v1/greenfield/package.v1.json`
- `infra/txcore/contracts/tc0201_0205_v1/greenfield/tc0201_tenants.v1.csv`
- `infra/txcore/contracts/tc0201_0205_v1/greenfield/tc0202_workspaces.v1.csv`
- `infra/txcore/contracts/tc0201_0205_v1/greenfield/tc0203_users.v1.csv`
- `infra/txcore/contracts/tc0201_0205_v1/greenfield/tc0204_memberships.v1.csv`
- `infra/txcore/contracts/tc0201_0205_v1/greenfield/tc0205_relationship_reviews.v1.json`
- `infra/txcore/contracts/tc0201_0205_v1/schemas/contract.v1.schema.json`
- `infra/txcore/contracts/tc0201_0205_v1/schemas/csv_headers.v1.json`
- `infra/txcore/contracts/tc0201_0205_v1/schemas/relationship_reviews.v1.schema.json`
- `infra/txcore/contracts/tc0201_0205_v1/templates/package.v1.json`
- `infra/txcore/contracts/tc0201_0205_v1/templates/saas_plan_catalog.v1.csv`
- `infra/txcore/contracts/tc0201_0205_v1/templates/saas_subscription_seed.v1.csv`
- `infra/txcore/contracts/tc0201_0205_v1/templates/tc0201_tenants.v1.csv`
- `infra/txcore/contracts/tc0201_0205_v1/templates/tc0202_workspaces.v1.csv`
- `infra/txcore/contracts/tc0201_0205_v1/templates/tc0203_users.v1.csv`
- `infra/txcore/contracts/tc0201_0205_v1/templates/tc0204_memberships.v1.csv`
- `infra/txcore/contracts/tc0201_0205_v1/templates/tc0205_relationship_reviews.v1.json`
- `infra/txcore/contracts/tc0201_0205_v1/tests/test_validate.py`
- `infra/txcore/contracts/tc0201_0205_v1/tests/test_validate_greenfield.py`
- `infra/txcore/contracts/tc0201_0205_v1/validate.py`
- `infra/txcore/contracts/tc0201_0205_v1/validate_greenfield.py`
- `infra/txcore/drift_check.py`
- `infra/txcore/owner-approval-manifest.template.yaml`
- `infra/txcore/tc0201_0205_mapping_contract.md`
- `infra/txcore/tc0201_0205_preflight.sql`
- `infra/txcore/tc0201_0205_validate.py`
- `infra/txcore/test_tc0201_0205_validate.py`
- `infra/txcore/verify_reference_slices.py`
- `infra/txcore/w4/TC-W4-001-tenant-control-fence-read-policy.sql`
- `infra/txcore/w4/TC-W4-002-ai-usage-operation-integrity.sql`

### API routes (9)
- `web/app/api/ai/transcribe/route.ts`
- `web/app/api/platform/support/incidents/[incidentId]/route.ts`
- `web/app/api/platform/support/incidents/route.ts`
- `web/app/api/platform/tenants/[tenantId]/activate/route.ts`
- `web/app/api/platform/tenants/pending/route.ts`
- `web/app/api/saas/product-blocks/[block]/route.ts`
- `web/app/api/tenants/first-workspace/route.ts`
- `web/app/api/tenants/register/route.ts`
- `web/app/api/workspaces/route.ts`

### API types and REST adapter (3)
- `web/lib/api/error-catalog.ts`
- `web/lib/api/rest-adapter.ts`
- `web/lib/api/types.ts`

### Other (7)
- `web/lib/importer/server-csv.ts`
- `web/lib/importer/server-xlsx.ts`
- `web/lib/importer/xlsx.ts`
- `web/scripts/UI_AUDIT_FIXTURE.md`
- `web/scripts/grant-platform-operator.mjs`
- `web/scripts/issue-commercial-owner-approval.mjs`
- `web/scripts/ui-audit-fixture.mjs`

### Server runtime, auth, storage and AI (31)
- `web/lib/server/ai/gateway.ts`
- `web/lib/server/ai/reply.ts`
- `web/lib/server/ai/web-search.ts`
- `web/lib/server/auth.ts`
- `web/lib/server/mail/ingest.ts`
- `web/lib/server/saas/ai-credit-contract.ts`
- `web/lib/server/saas/ai-credit-runtime.ts`
- `web/lib/server/saas/ai-provider-usage-runtime.ts`
- `web/lib/server/saas/billing-contract.ts`
- `web/lib/server/saas/commercial-runtime.ts`
- `web/lib/server/saas/entitlements.ts`
- `web/lib/server/saas/permissions.ts`
- `web/lib/server/saas/product-blocks-contract.ts`
- `web/lib/server/saas/quota-runtime.ts`
- `web/lib/server/saas/route-integration-gate.ts`
- `web/lib/server/saas/subscription-contract.ts`
- `web/lib/server/storage/pg-migrations.ts`
- `web/lib/server/storage/postgres.ts`
- `web/lib/server/store.ts`
- `web/lib/server/tac/canonical.ts`
- `web/lib/server/tac/issuer.ts`
- `web/lib/server/tac/pool-hygiene.ts`
- `web/lib/server/tenant-activation.ts`
- `web/lib/server/tenant-context-store.ts`
- `web/lib/server/tenant-control-plane.ts`
- `web/lib/server/tenant-first-workspace.ts`
- `web/lib/server/tenant-registration.ts`
- `web/lib/server/tx/context.ts`
- `web/lib/server/tx/errors.ts`
- `web/lib/server/tx/pool.ts`
- `web/lib/server/tx/tm.ts`

### Tests (45)
- `web/tests/ai-assistant-execution-security.test.ts`
- `web/tests/ai-reply-security.test.ts`
- `web/tests/ai.test.ts`
- `web/tests/api-error-catalog.test.ts`
- `web/tests/helpers/platform-operator-grants.ts`
- `web/tests/importer.test.ts`
- `web/tests/platform-operator-grants.test.ts`
- `web/tests/platform-pending-tenants.route.test.ts`
- `web/tests/platform-support-incidents-api.test.ts`
- `web/tests/postgres-migrations-concurrency.test.ts`
- `web/tests/postgres-reliability.test.ts`
- `web/tests/postgres-tenancy.test.ts`
- `web/tests/rest-adapter.test.ts`
- `web/tests/saas-ai-credit-runtime-postgres.integration.test.ts`
- `web/tests/saas-ai-credit-runtime.test.ts`
- `web/tests/saas-ai-provider-usage-runtime.test.ts`
- `web/tests/saas-billing-contract.test.ts`
- `web/tests/saas-commercial-runtime-postgres.integration.test.ts`
- `web/tests/saas-entitlements.test.ts`
- `web/tests/saas-foundation-contracts.test.ts`
- `web/tests/saas-foundation-postgres.integration.test.ts`
- `web/tests/saas-product-blocks-ai-route.test.ts`
- `web/tests/saas-product-blocks-commercial-route.test.ts`
- `web/tests/saas-product-blocks-contract.test.ts`
- `web/tests/saas-product-blocks-onboarding-route.test.ts`
- `web/tests/saas-product-blocks-support-route.test.ts`
- `web/tests/saas-subscription-contract.test.ts`
- `web/tests/tac-canonical.test.ts`
- `web/tests/tac-expiry-clock-skew.test.ts`
- `web/tests/tac-pool-hygiene.test.ts`
- `web/tests/tac-sql-byte-contract.test.ts`
- `web/tests/tenant-activation.test.ts`
- `web/tests/tenant-control-plane.test.ts`
- `web/tests/tenant-first-workspace-route.test.ts`
- `web/tests/tenant-first-workspace.test.ts`
- `web/tests/tenant-lifecycle-postgres.integration.test.ts`
- `web/tests/tenant-lifecycle-projection.test.ts`
- `web/tests/tenant-registration.test.ts`
- `web/tests/tenant-route-guard-inventory.test.ts`
- `web/tests/tenant-workspaces-route.test.ts`
- `web/tests/tx-context.test.ts`
- `web/tests/tx-pool-gate.test.ts`
- `web/tests/txcore-postgres.integration.test.ts`
- `web/tests/ui-audit-fixture-safety.test.mjs`
- `web/tests/workspaces-lifecycle.route.test.ts`

## 7. Результаты тестов и CI

### Проверки на точном merge SHA

| Проверка | Команда / workflow | Результат | Commit SHA / CI |
|---|---|---|---|
| TypeScript | `cd web && npm run typecheck` | **BLOCKED — не запускалась** | `fd782f5aa32b486c64c2857f20cbbb752871a4e9`; CI run отсутствует |
| ESLint | `cd web && npm run lint` | **BLOCKED — не запускалась** | `fd782f5aa32b486c64c2857f20cbbb752871a4e9`; CI run отсутствует |
| Unit tests | `cd web && npx vitest run --no-file-parallelism` | **BLOCKED — не запускались** | `fd782f5aa32b486c64c2857f20cbbb752871a4e9`; CI run отсутствует |
| Color check | `cd web && npm run check:colors` | **BLOCKED — не запускалась** | `fd782f5aa32b486c64c2857f20cbbb752871a4e9`; CI run отсутствует |
| Production build | `cd web && npm run build` | **BLOCKED — не запускалась** | `fd782f5aa32b486c64c2857f20cbbb752871a4e9`; CI run отсутствует |
| PostgreSQL migrations/integration | W-0.1 migrations + tenant + W-4 suites на PG16/PG17 | **BLOCKED — не запускались** | `fd782f5aa32b486c64c2857f20cbbb752871a4e9`; CI run отсутствует |
| Concurrency / reliability | `postgres-migrations-concurrency`, `postgres-reliability`, W-4 matrix | **BLOCKED — не запускались** | `fd782f5aa32b486c64c2857f20cbbb752871a4e9`; CI run отсутствует |
| Security tests | Vitest security suites + Playwright R4/R4b/R5 | **BLOCKED — не запускались** | `fd782f5aa32b486c64c2857f20cbbb752871a4e9`; CI run отсутствует |
| TC-0201..0205 validators | Python compile + unittest + greenfield validator | **BLOCKED — не запускались** | `fd782f5aa32b486c64c2857f20cbbb752871a4e9`; CI run отсутствует |

### Почему проверки не удалось выполнить

1. Локальный checkout не удалось получить: команда `git clone --no-checkout https://github.com/avsuglobov/Var3-Qwen.git /tmp/var3qwen-integration` завершилась ошибкой DNS `Could not resolve host: github.com`. Поэтому локальные Node/Python/PostgreSQL команды не могли быть запущены на фактическом checkout.
2. GitHub Actions runs для merge SHA не появились. GitHub API ref update создал merge commit и обновил только временную ветку, но не породил push workflow run.
3. Проверенные workflow triggers не дают автоматического запуска на эту временную ветку:
   - `.github/workflows/ci.yml` — push только в `main`, pull_request только в `main`;
   - `.github/workflows/w4-txcore-postgres.yml` — push только в CORE branch, pull_request только в main; предусмотрен `workflow_dispatch`, но доступного Actions dispatch инструмента в этой среде нет;
   - `.github/workflows/w01-migrations.yml` — pull_request в main и push в ветки с префиксами `infra/**` / `audit/**`;
   - `.github/workflows/w3-1-tenant-postgres.yml` — push только в старую ветку `saas/w3-1-tenant-control-plane`.
4. Создавать PR в main для запуска проверок запрещено заданием; такой PR не создавался.

**Важно:** PASS на исходных CORE или main SHA не переносится на merge SHA и здесь не засчитывается. Для точного merge SHA нет ни одного PASS-run.

### Требуемый повторный запуск

На изолированном runner/checkout временной ветки выполнить:
```bash
cd web
npm ci
npm run typecheck
npm run lint
npx vitest run --no-file-parallelism
npm run check:colors
npm run build
```

Отдельно выполнить PG16 и PG17 на disposable PostgreSQL:
- W-0.1 migration acceptance;
- W-3.1 tenant PostgreSQL tests;
- W-4 TC/TX acceptance workflow, включая миграции, tenant lifecycle, commercial/AI integration и concurrency;
- security tests, включая R4/R4b/R5 и новые SaaS route tests.

Все отчёты должны указывать точный SHA `fd782f5aa32b486c64c2857f20cbbb752871a4e9`; не использовать shared/staging/production DB.

## 8. Обнаруженные регрессии

- Подтверждённых runtime-регрессий на merge SHA нет, поскольку код не запускался.
- Подтверждённых Git-level конфликтов нет.
- **Непроверенные области повышенного риска:**
  1. PostgreSQL application schema: CORE меняет `PG_SCHEMA_VERSION` с 1 в main до 7; миграционный модуль вырос примерно с 12.8 KB до 72.6 KB. Нужен реальный upgrade test со схемы main на PG16/17, включая существующие данные, повторный запуск, rollback/failure и конкурентный старт.
  2. Server auth / Tenant context: CORE расширяет `auth.ts`, `tenant-context-store.ts`, `tenant-control-plane.ts`; нужно проверить существующие main session/API paths и legacy default Workspace.
  3. AI reply/gateway: CORE меняет provider gateway/reply/web-search/transcription; нужно проверить совместимость существующих AI сценариев и fail-closed CRM-class task policy.
  4. API/REST error handling: изменены `types.ts`, новый `error-catalog.ts`, `rest-adapter.ts`, workspace discovery и новые SaaS/platform routes; нужны contract tests и consumer compatibility.
  5. Workflows: несколько workflow изменены, один W-3.1 workflow имеет branch-specific trigger, который не соответствует временному branch; запуск CI должен быть настроен без PR в main или выполнен вручную через Actions UI.
  6. В CORE добавлены 201 файловых изменений относительно main; отсутствие path conflicts не заменяет full test matrix.

## 9. Риски и внешние блокировки

### Security / Tenant isolation
- Нет owner-approved полного Workspace → Tenant mapping; legacy Workspace не получает Tenant автоматически.
- Tenant context и memberships требуют реального подтверждения источников, а не только synthetic fixtures.
- OAD-05 service identity для фоновых/системных операций остаётся блокирующим.
- Нельзя считать, что все legacy API, workers, webhooks и background jobs переведены на Tenant authorization.
- Provider catalog/credentials остаются не доказанными как Tenant-scoped; Workspace-local credentials не являются SaaS provider authorization.
- CRM-class AI tasks должны оставаться fail-closed; это не подтверждает общую Tenant-scoped CRM permission registry.

### Data Owner / TC-0201..TC-0205
- Наличие validator/schema/templates не означает получение и утверждение реальных Data Owner mappings.
- Отсутствие подписанного/проверенного mapping package блокирует реальный Tenant enablement и crosswalk.
- Synthetic IDs разрешены только в локальной disposable `aiws_audit` для специального UI fixture; это не разрешает shared/remote/CI/staging/prod identity fabrication.

### TAC / TM / commercial approvals
- Нельзя считать TAC/TM runtime и SaaS route admission готовыми к live включению.
- Entitlement projection/outbox acceptance не равна включению reserve/settle в коммерческий runtime.
- Owner approval evidence, commercial activation, plan-change semantics и service identity gates должны проверяться отдельно.
- `TC-W4-001` / `TC-W4-002` и W-4-003/W4-004 — тестовые/аддитивные расширения в репозитории; их наличие не разрешает применение в общих средах.
- Нет разрешения на staging/production DDL, миграции, cutover, deployment, live payments, provider route switch или SaaS operations.

### Production readiness
- Не подтверждена единая коммерческая цепочка Tenant → membership → entitlements → AI reserve/settle → billing.
- Не подтверждены production data residency/152-ФЗ controls, operations, backup/restore и incident readiness на целевой среде.
- Support notification delivery/read-ack и business-calendar SLA остаются частично спроектированными, не готовыми к production.

### Продуктовые решения
- Численные квоты, коммерческие overage/plan semantics, некоторые SLA calendar/pause/escalation rules остаются открытыми.
- Не выводить окончательные тарифные лимиты или правила SLA из технических placeholder/defaults.

## 10. Рекомендация

**НЕ ГОТОВО К ИНТЕГРАЦИИ в main.**

Причина не в Git conflicts — их нет. Причина в отсутствии функциональной проверки объединённого состояния на точном SHA `fd782f5aa32b486c64c2857f20cbbb752871a4e9`, особенно:
- PG16/PG17 schema upgrade и concurrency;
- TypeScript/lint/build/unit;
- Tenant isolation/auth fail-closed;
- API/REST compatibility;
- AI security;
- workflow/CI matrix.

Временное объединённое состояние сохранено и воспроизводимо. До успешного прохождения проверок оно является только integration candidate. Не сливать его в main, не создавать PR в main, не переводить PR #127 в Ready и не включать production/SaaS операции.

## Контроль целостности веток

Финальная проверка Git refs после создания merge commit:
- main = `749a4048ad5149a409767a757aa6336c1cc1f78d` (не изменён);
- CORE = `acaf7d48f2aa0849d36476b96190964a3bf1edc4` (не изменён);
- UI = `a424e2173cd90da873e426a7138dd3c6534d2456` (не изменён);
- Coordination = `5375266de72ba65680b47da26b6d0b4b6f46ed5b` (не изменён);
- temporary integration = `fd782f5aa32b486c64c2857f20cbbb752871a4e9`.

PR в main не создавался. Никаких deployment, общих миграций/DDL, live payments или route enablement не выполнялось.


---

## 11. Дополнение: подготовка CI и функциональной приёмки — 2026-12-26 (исторический промежуточный статус; superseded by section 12)

### 11.1. Проверенные состояния и точные SHA

| Состояние | SHA | Назначение |
|---|---|---|
| Merge CORE + main | `fd782f5aa32b486c64c2857f20cbbb752871a4e9` | Двухродительское объединение кода |
| Исходный отчёт | `6e6925dda6d511fbb70bf34d5ca3ed4c46ac658e` | Документационный коммит |
| Настройка триггеров CI | `0c77bfd55245936679dd552d01a772187211f397` | Добавлены только branch filters в четыре workflow |
| Финальное состояние настоящего дополнения | **см. commit SHA этой версии отчёта** | Документация + безвредные workflow comments; application code не менялся |

### 11.2. Что изменено во временной ветке

В `integration/core-main-check-20261226` подготовлены branch-scoped push triggers для:
- `.github/workflows/ci.yml` — основной quality/test/build и R4/R4b/R5 security jobs;
- `.github/workflows/w4-txcore-postgres.yml` — TC/TX acceptance на PostgreSQL 16 и 17;
- `.github/workflows/w01-migrations.yml` — миграционный и concurrency suite на PostgreSQL 16 и 17;
- `.github/workflows/w3-1-tenant-postgres.yml` — Tenant PostgreSQL suite на PostgreSQL 16 и 17.

Изменения ограничены временной веткой. Состав jobs, команды, assertions и тесты не ослаблялись и не отключались. PR не создавался. Остальные ветки не изменялись.

### 11.3. Фактический результат запуска

После обновления ref временной ветки до `0c77bfd55245936679dd552d01a772187211f397` запрошен список GitHub Actions runs для события `push` на точном SHA. Ответ: **пустой список workflow_runs**. Доступный GitHub-инструментарий позволяет читать runs/jobs/logs, но не предоставляет workflow-dispatch action; локальный checkout по-прежнему недоступен из-за DNS/network ограничения, зафиксированного выше.

Следовательно, подготовка workflow triggers выполнена, но фактическое исполнение CI на точном SHA не подтверждено. Не выдавать отсутствие run за PASS или FAIL. Ручной запуск через GitHub Actions UI/разрешённый dispatch с branch `integration/core-main-check-20261226` остаётся необходимым. Run должен checkout-ить HEAD этой ветки, а в отчёт нужно внести SHA из run metadata.

### 11.4. Матрица функциональной приёмки

| Проверка | Статус | Основание |
|---|---|---|
| Workflow branch trigger configuration | PASS | Конфигурации четырёх workflow прочитаны обратно из временной ветки; триггеры ограничены нужной веткой и не меняют jobs |
| TypeScript typecheck | BLOCKED | Нет Actions run и локального checkout |
| ESLint | BLOCKED | Нет Actions run и локального checkout |
| Полный Vitest/unit suite | BLOCKED | Нет Actions run и локального checkout |
| Production build | BLOCKED | Нет Actions run и локального checkout |
| PostgreSQL 16 | BLOCKED | Нет Actions run |
| PostgreSQL 17 | BLOCKED | Нет Actions run |
| PG schema version 1 → 7: greenfield creation | BLOCKED | Нет исполняемой PostgreSQL среды |
| PG schema version 1 → 7: upgrade существующей схемы main с сохранением данных | BLOCKED | Нет исполняемой PostgreSQL среды; требуется отдельное явное доказательство upgrade path |
| Повторное применение миграций | BLOCKED | Нет исполняемой PostgreSQL среды |
| Конкурентное применение миграций | BLOCKED | Нет исполняемой PostgreSQL среды |
| Восстановление после ошибки миграции | BLOCKED | Нет исполняемой PostgreSQL среды |
| Tenant/Workspace isolation и межтенантные negative cases | BLOCKED | Нет запуска тестов на merge SHA; реальные Data Owner mappings отсутствуют |
| API contract compatibility | BLOCKED | Нет полного unit/route test run |
| AI gateway / CRM authorization | BLOCKED | Нет unit/security run на merge SHA |
| R4 / R4b / R5 security E2E | BLOCKED | Нет Actions run |
| TC-0201..TC-0205 validators и lifecycle acceptance | BLOCKED | Нет Actions run |
| TM / SaaS lifecycle в disposable CI/test environment | BLOCKED | Нет Actions run; не запускать против shared/remote DB |
| Production/staging deployment, live billing, provider switching | NOT APPLICABLE | Запрещены текущим заданием; не являются частью disposable acceptance |

### 11.5. Открытые технические и архитектурные риски

1. **PG schema:** подтверждено статически, что `PG_SCHEMA_VERSION` изменён с 1 на main до 7 в merge tree. Файл миграций в merge tree — около 72.6 KB против 12.8 KB в main. Это не доказывает корректность перехода для существующих данных. Нужен upgrade test с реальной копией схемы main в disposable PG16 и PG17.
2. **Tenant mapping:** тесты с synthetic identities не заменяют owner-approved Workspace → Tenant mapping. Не считать crosswalk решённым без TC-0201..TC-0205 от Data Owner.
3. **OAD-05:** отсутствие service identity для фоновых/системных операций остаётся блокирующим для полного runtime Tenant authorization.
4. **AI provider scope:** Workspace credentials не доказывают Tenant-scoped provider catalog; CRM-class AI operations должны оставаться fail-closed.
5. **SaaS lifecycle:** тестовое выполнение не разрешает включение production routes, commercial reserve/settle, live billing или provider routing.
6. **Fixture scope:** UI authenticated fixture не запускалась. Её разрешённая область остаётся исключительно локальная disposable PostgreSQL DB с именем `aiws_audit`; не запускать эту fixture в CI/shared/remote/staging/prod.

### 11.6. Итоговый статус

На момент этого промежуточного snapshot workflows ещё не стартовали. Последующий запуск, полные результаты и итоговая рекомендация приведены в разделе 12; раздел 11.6 более не является актуальным итоговым статусом.


---

## 12. Финальная функциональная и техническая приёмка — 2026-12-26

### 12.1. Tested SHA и границы diff

**Точный tested SHA всех четырёх workflow:** `2ab040e19c00d0cd6b7db60e6f014055264003cb`.

Merge commit `fd782f5aa32b486c64c2857f20cbbb752871a4e9` является его предком. Сравнение merge SHA → tested SHA показывает 4 последующих коммита и только:
- временные branch-scoped CI triggers/comments в четырёх workflow;
- test-only snapshot исходной main v1 migration;
- новый PostgreSQL v1 → v7 upgrade/recovery integration test;
- этот отчёт.

**Application runtime code относительно merge SHA не менялся.** Все тесты проверяют объединённый runtime из merge tree плюс добавленное migration test coverage.

### 12.2. GitHub Actions — финальные conclusions

| Workflow | Tested SHA | Run | Итог |
|---|---|---|---|
| CI: typecheck, lint, полный Vitest, color check, eval dry-run, production build, R4/R4b/R5, entitlement PG16/17 | `2ab040e19c00d0cd6b7db60e6f014055264003cb` | [51918705501](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51918705501) | **PASS** |
| TC/TX acceptance PG16/PG17 | тот же | [51918705508](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51918705508) | **PASS** |
| W-0.1 migrations PG16/PG17 | тот же | [51918705548](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51918705548) | **PASS** |
| W-3.1 Tenant PostgreSQL PG16/PG17 | тот же | [51918705539](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51918705539) | **PASS** |

Все runs имеют `event=push` и `head_sha=2ab040e19c00d0cd6b7db60e6f014055264003cb`. Все jobs завершились с `conclusion=success`.

### 12.3. Проверки приложения

| Проверка | Статус | Evidence |
|---|---|---|
| TypeScript typecheck | **PASS** | CI run 51918705501 |
| ESLint | **PASS** | CI run 51918705501 |
| Полный Vitest | **PASS** | 134 test files passed, 5 skipped; 1,496 tests passed, 30 skipped |
| Color check | **PASS** | CI run 51918705501 |
| `eval:ai --dry-run` | **PASS** | CI run 51918705501 |
| Production build | **PASS** | Main CI build и отдельный security-E2E build |
| R4 / R4b / R5 security E2E | **PASS** | CI run 51918705501 |
| TC-0201..TC-0205 synthetic validator | **PASS** | CI run 51918705501 и TC/TX run 51918705508 |
| W-3.1 Tenant PostgreSQL | **PASS** | PG16 и PG17, run 51918705539 |
| TC/TX lifecycle, RLS, TAC и identity bridge | **PASS** | PG16 и PG17, run 51918705508 |
| W-4 entitlement outbox/projection | **PASS** | PG16 и PG17, jobs в run 51918705501 |
| W-4 quota, RBAC, AI credit, provider usage, product-block contracts | **PASS** | PG16 и PG17, run 51918705508 |
| API error catalog, REST adapter, Tenant lifecycle routes, AI/CRM security unit contracts | **PASS** | В полном Vitest run 51918705501 |

В полном Vitest run 30 skipped tests принадлежат пяти live-PostgreSQL suites, которые не исполняются в общей unit-команде без соответствующих DB credentials. Они отдельно запущены на disposable PG16/PG17 в специализированных workflows: `txcore-postgres.integration.test.ts`, `saas-foundation-postgres.integration.test.ts`, `saas-commercial-runtime-postgres.integration.test.ts`, `tenant-lifecycle-postgres.integration.test.ts`, `saas-ai-credit-runtime-postgres.integration.test.ts`. Тесты не отключались и не ослаблялись.

### 12.4. PostgreSQL schema v1 → v7, rollback и concurrency

Добавлены два test-only файла:
- `web/tests/fixtures/pg-migrations-v1.ts` — точная копия исходного application migration module из main@ `749a4048ad5149a409767a757aa6336c1cc1f78d`, где `PG_SCHEMA_VERSION=1`;
- `web/tests/postgres-schema-upgrade.integration.test.ts` — проверка upgrade на текущую версию 7.

На PG16 и PG17 тест подтвердил:
1. создание legacy v1 schema исходным main migration module;
2. сохранение существующих Workspace и `workspace_kv` данных при переходе к v7;
3. атомарный rollback после искусственно вызванной ошибки в середине DDL upgrade — schema version остаётся 1, частичные новые таблицы не остаются;
4. повторный запуск после устранения причины ошибки завершается успешно;
5. повторное применение v7 migration идемпотентно;
6. отдельный concurrency test успешно сериализует восемь независимых Pool calls через advisory lock.

**Результат W-0.1 PG16 и PG17:** каждый прогон — 5 test files, 25 tests passed. Логи обоих jobs доступны через run [51918705548](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51918705548).

Это проверка upgrade из main v1 schema snapshot на disposable PostgreSQL. Она не является разрешением на применение DDL к shared/staging/production и не заменяет preflight/backup/restore на будущей целевой среде.

### 12.5. Tenant isolation, API и AI

- W-3.1 live PostgreSQL suite прошёл на PG16/PG17.
- Полный PostgreSQL tenancy suite прошёл; negative cross-Tenant, membership, mapping-state и fail-closed cases из набора выполнены.
- Tenant lifecycle и TC/TX bridge tests прошли на обоих PostgreSQL versions.
- API error catalog, REST adapter, Workspace lifecycle projection, pending Tenant operator route и SaaS product-block route contracts прошли в полном Vitest.
- AI reply/assistant execution security tests, включая CRM-class fail-closed guard, прошли в полном Vitest.
- R4/R4b/R5 browser security E2E прошли в Chromium.

**Граница доказательств:** эти результаты относятся к коду и synthetic/test identities. Они не создают и не утверждают реальные Workspace → Tenant mappings.

### 12.6. Итоговый реестр статусов

| Область | Статус | Пояснение |
|---|---|---|
| Typecheck / lint / full unit / build | **PASS** | На tested SHA |
| PostgreSQL 16 и 17 | **PASS** | W-0.1, W-3.1, TC/TX, W-4 |
| Schema v1 → v7 upgrade | **PASS** | Отдельный integration test с preservation, rollback, retry, idempotency |
| Concurrent migration | **PASS** | Восемь независимых pools |
| Tenant/Workspace technical isolation | **PASS** | Disposable PostgreSQL suites |
| API contract compatibility | **PASS** | Backend route/DTO/error/REST contract tests |
| AI gateway / CRM authorization | **PASS** | Unit security + R4/R4b/R5 E2E |
| TC/TM / SaaS lifecycle test environment | **PASS** | TC/TX и W-4 disposable CI suites |
| Реальный Data Owner package и Workspace → Tenant mapping | **BLOCKED** | Не получены/не утверждены; synthetic fixtures не заменяют реальный crosswalk |
| OAD-05 service identity | **BLOCKED** | Не закрыт; production/background service admission не разрешать |
| Tenant-scoped provider catalog | **BLOCKED** | Workspace credentials не доказывают Tenant-scoped provider authorization |
| Authenticated UI fixture | **BLOCKED / NOT RUN** | Разрешена только локальная disposable DB `aiws_audit`; CI/shared DB для неё не разрешены |
| UI branch cross-branch acceptance | **NOT APPLICABLE** | UI-frontend не включалась в CORE + main merge tree; это не UI+CORE combined acceptance |
| Deployment, staging/production DDL, live billing, provider switching | **NOT APPLICABLE** | Запрещены текущим заданием и не выполнялись |

### 12.7. Дефекты и исправления

- **FAIL на tested SHA:** не обнаружено.
- **Повторные прогоны после исправления runtime-дефектов:** не требовались.
- **Добавленная тестовая защита:** migration upgrade/recovery test и точный main v1 migration snapshot. Это расширение покрытия, не изменение application runtime.
- **Тесты не отключались, не удалялись и не ослаблялись.**
- Полные job logs доступны по четырём указанным GitHub Actions run URLs.

### 12.8. Рекомендация владельцу

**ГОТОВО К ИНТЕГРАЦИИ** по результатам code-level и disposable functional acceptance: все обязательные workflow завершились PASS на точном tested SHA `2ab040e19c00d0cd6b7db60e6f014055264003cb`; Git-level conflicts отсутствовали; runtime application code после merge commit не менялся.

Это решение касается только технической приёмки временного CORE + main candidate. Оно **не означает production readiness** и не снимает:
- реальный Data Owner Workspace → Tenant mapping / TC-0201..TC-0205 approval;
- OAD-05 service identity;
- Tenant-scoped provider catalog;
- отдельную authenticated UI acceptance;
- внешние TAC/TM/commercial approvals и операционные gates.

**Никакой интеграции в main не выполнено.** PR в main не создан. PR #127 не изменялся. Main, постоянная CORE, UI и Coordination не изменялись. Решение о переносе остаётся за владельцем проекта.
