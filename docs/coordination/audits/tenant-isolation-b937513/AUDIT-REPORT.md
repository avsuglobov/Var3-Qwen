# CORE — Tenant Isolation и AST Call Graph audit

**Режим:** READ-ONLY / AUDIT ONLY. Исходники, тесты, workflow и конфигурация не изменялись.

**Анализируемый commit:** `b93751331bd12a7b7e32db38946447afdaf5383e`

**Исходный workflow:** [CORE hosted end-to-end #52697274530](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52697274530) — `push`, `completed/success`, `head_sha` точно совпадает с заданным commit.

## 1. Executive summary

Аудит подтверждает существенные механизмы Tenant/Workspace boundary в PostgreSQL: запросная авторизация проверяет активный Tenant, approved Workspace mapping, active membership и generation epoch; данные KV, blobs и search_docs в PostgreSQL привязаны к workspace_id; публичные pay/book/rate/widget ресурсы разрешаются через registry mapping и active Tenant.

Однако **customer-data admission нельзя объявить безопасным**. Найдены три подтверждённых code-level isolation gaps/risks: (F-01) фоновые schedulers обходят глобальный список Workspaces без проверки Tenant status/mapping; (F-02) отсутствие ALS context в Store/secrets приводит к legacy `default` namespace вместо отказа; (F-03) file/sqlite blob stores общие для всех Workspace, хотя snapshot KV namespaced. Для F-02/F-03 эксплуатация через обычные tenant HTTP routes не доказана: PG Tenant guard закрывает file/sqlite и отсутствие активного Workspace, но сами нижние слои не являются fail-closed.

AST: все 220 вызовов классифицированы: 60 production + 160 tests. Среди non-import production edges не осталось неизвестных project calls; 4 вызова `onFilter` вручную связаны с локальным generic helper. Все 38 production dynamic imports отнесены к категории 1, но их точные import specifiers не сохранены в AST artifact и не были индивидуально подтверждены — это отдельное ограничение provenance, а не повод объявлять их безопасными. 133 dynamic imports, 56 callback/DI, 21 framework/library, 4 TypeScript symbol-resolution limitations, 6 IIFE/closure. Это классификация, не доказательство безопасности всех путей.

## 2. Commit и provenance исходных данных

- Workflow run metadata: `head_sha = b93751331bd12a7b7e32db38946447afdaf5383e`, status `completed`, conclusion `success`, workflow `CORE hosted end-to-end`.
- Artifact `core-ast-b93751331bd12a7b7e32db38946447afdaf5383e` (artifact ID `18218926717`, 921,148 bytes) скачан через GitHub Actions API и распакован локально. В нём все 8 исходных файлов: `call-graph.json`, `import-graph.json`, `route-store-reachability.json`, `source-inventory.json`, `store-callsites.json`, `store-factories.json`, `compiler-diagnostics.json`, `summary.json`.
- `summary.json`: `sourceCommit` совпадает с целевым SHA; TypeScript 5.9.3; tsconfig `tsconfig.json`; 610 source files; 0 compiler diagnostics; 3,276 imports / 0 unresolved static imports; 44,740 calls / 220 unresolved; 362 store data callsites; 416 store factory calls; 180 API route roots; 53 routes reach store.
- Проверка исходного commit через GitHub commit API подтверждает merge PR #168; источник анализа не заменялся HEAD ветки или опубликованной сводкой.

### Acceptance artifacts — независимо перепроверены

| PostgreSQL | Checks | Passed | Failed | Результат |
|---|---:|---:|---:|---|
| PG16 | 72 | 72 | 0 | all ok |
| PG17 | 72 | 72 | 0 | all ok |

Артефакты: [PG16 #18218516915](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52697274530/artifacts/18218516915), [PG17 #18218062706](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52697274530/artifacts/18218062706). Каждый JSON содержит 72 `ok=true`, `failed=0`. Набор подтверждает session/workspace boundary, cross-tenant CRUD, spoofed workspaceId/query/header, v1 API key binding, webhook auth, revocation, concurrent A/B requests, restart persistence, workspace_kv и search_docs partition. Он не включает pay/book/rate/widget, API-level search result, AI retrieval, CRM/STT или scheduler lifecycle scenarios.

## 3. Статистика и полная классификация 220 unresolved calls

| Категория | Всего | Production | Tests |
|---|---:|---:|---:|
| 1. Dynamic import / dynamic dispatch | 133 | 38 | 95 |
| 2. Callback или dependency injection | 56 | 10 | 46 |
| 3. Framework/library call | 21 | 2 | 19 |
| 4. TypeScript symbol-resolution limitation | 4 | 4 | 0 |
| 5. IIFE / anonymous function / closure | 6 | 6 | 0 |
| 6. Неоднозначная связь между символами | 0 | 0 | 0 |
| 7. Реальный unresolved project call | 0 | 0 | 0 |
| 8. Не классифицировано | 0 | 0 | 0 |

Суммы проверяются: production = 60; tests = 160; всего = 220. Полная запись каждого edge (population, caller file/line/name, expression, category, tenant impact, confidence) находится в `unresolved-220.json`; rationale и дополнительное требуемое доказательство заданы для каждой категории в том же JSON. Отдельная production-60 таблица приведена ниже в отчёте.

### Интерпретация категорий

- **1 Dynamic import (133):** AST скрипт собирает `ImportDeclaration`/`ExportDeclaration` в import graph, но dynamic `import()` является CallExpression; в unresolved edge сохраняется только callee `import`, без literal specifier. Это ожидаемая слепая зона графа, не автоматический дефект модуля. Для полного графа требуется сохранять import argument и строить отдельные dynamic-import edges.
- **2 Callback/DI (56):** fetch/provider factories и тестовые `runWs`/`makeWs`/optional provider callbacks. Цель определяется runtime injection. Проверять нужно источник callback и контекст его вызова.
- **3 Framework/library (21):** Vitest `describe/it` gating/parameterization, native `.map`, Zustand `createStore`, better-sqlite3 `transaction`. Не являются неизвестными бизнес-функциями.
- **4 TypeScript symbol resolution (4):** `onFilter(setAction|setActor|setFrom|setTo)` в `components/system/security-settings-tab.tsx`; исходник содержит локальный generic helper `onFilter`, который вручную связывается с этими callsites. Это дефект полноты symbol-linking анализатора, не пропущенная функция приложения.
- **5 IIFE/closure (6):** анонимные closure/IIFE в PostgreSQL init, Yookassa error parsing, SaaS assistant projection и UI компонентах. Тела closure анализируются отдельно; имя wrapper отсутствует закономерно.
- **6/7/8 (0):** после ручной проверки нет оставшихся неоднозначных связей, неизвестных project calls или не классифицированных записей. Это не отменяет рисков вне call graph (страницы, timers, external async effects).

### AST методологические ограничения

`scripts/core-tenant-ast-audit.mjs` строит статические вызовы через `checker.getSymbolAtLocation(expr)` и BFS только по resolved `targetId`. Он не строит ребро для dynamic import, callback invocation без символа, runtime registration, timer callbacks или внешнего HTTP delivery. `routeRoots` ограничены `app/api/**/route.*`; Server Components (`app/**/page.tsx`) и `instrumentation.ts` scheduler roots не включены как route roots. `route-store-reachability` содержит 129 ссылок на unresolved calls из reachable functions, но только 19 уникальных production callsites; повторения возникают из-за общего reachable code у разных routes. Следовательно 53/180 route-to-store reachability нельзя использовать как доказательство полноты.

## 4. Production unresolved calls — все 60

В таблице ниже перечислены все production edges. `tenant impact` — потенциальная релевантность к tenant boundary, не утверждение о дефекте. Для dynamic import AST не сохраняет аргумент, поэтому точный модульный specifier требует просмотра строки исходника (ссылка ведёт на точную строку).

| ID | File:line | Caller | Expression | Category | Tenant impact |
|---|---|---|---|---|---|
| U001 | [`lib/server/search/index.ts:279`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/search/index.ts#L279) | `replaceAll` | `d.transaction(() => { clearStmt.run(); for (const doc of docs) insStm…` | 3 | HIGH — request/storage/worker/credential boundary |
| U002 | [`lib/server/storage/postgres.ts:213`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/storage/postgres.ts#L213) | `init` | `(async () => { const safeHarness = process.env.AIWS_PG_SAFE_HARNESS_R…` | 5 | HIGH — request/storage/worker/credential boundary |
| U003 | [`lib/server/ai/provider.ts:59`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/ai/provider.ts#L59) | `defaultSdkFactory` | `import` | 1 | MEDIUM — external provider or tenant data path; context must be inherited |
| U004 | [`lib/stt/index.ts:93`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/stt/index.ts#L93) | `transcribeWhisper` | `(deps.fetchImpl ?? fetch)` | 2 | MEDIUM — external provider or tenant data path; context must be inherited |
| U005 | [`lib/stt/index.ts:112`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/stt/index.ts#L112) | `transcribeYandex` | `(deps.fetchImpl ?? fetch)` | 2 | MEDIUM — external provider or tenant data path; context must be inherited |
| U006 | [`lib/crm/index.ts:134`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/crm/index.ts#L134) | `crmFetch` | `(deps.fetchImpl ?? fetch)` | 2 | MEDIUM — external provider or tenant data path; context must be inherited |
| U007 | [`lib/server/vk/api.ts:43`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/vk/api.ts#L43) | `vkApiCall` | `(fetchImpl ?? fetch)` | 2 | MEDIUM — external provider or tenant data path; context must be inherited |
| U008 | [`lib/server/vk/api.ts:127`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/vk/api.ts#L127) | `vkDownloadFile` | `(fetchImpl ?? fetch)` | 2 | MEDIUM — external provider or tenant data path; context must be inherited |
| U009 | [`lib/server/avito/api.ts:44`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/avito/api.ts#L44) | `avitoRequestToken` | `(fetchImpl ?? fetch)` | 2 | MEDIUM — external provider or tenant data path; context must be inherited |
| U010 | [`lib/server/avito/api.ts:104`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/avito/api.ts#L104) | `avitoApiCall` | `(deps.fetchImpl ?? fetch)` | 2 | MEDIUM — external provider or tenant data path; context must be inherited |
| U011 | [`lib/server/avito/api.ts:183`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/avito/api.ts#L183) | `avitoDownloadFile` | `(fetchImpl ?? fetch)` | 2 | MEDIUM — external provider or tenant data path; context must be inherited |
| U012 | [`lib/server/backups.ts:104`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/backups.ts#L104) | `createBackup` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U013 | [`instrumentation.ts:16`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/instrumentation.ts#L16) | `register` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U014 | [`instrumentation.ts:30`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/instrumentation.ts#L30) | `register` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U015 | [`instrumentation.ts:34`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/instrumentation.ts#L34) | `register` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U016 | [`instrumentation.ts:42`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/instrumentation.ts#L42) | `register` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U017 | [`instrumentation.ts:45`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/instrumentation.ts#L45) | `register` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U018 | [`instrumentation.ts:51`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/instrumentation.ts#L51) | `register` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U019 | [`instrumentation.ts:53`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/instrumentation.ts#L53) | `register` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U020 | [`instrumentation.ts:55`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/instrumentation.ts#L55) | `register` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U021 | [`instrumentation.ts:57`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/instrumentation.ts#L57) | `register` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U022 | [`instrumentation.ts:59`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/instrumentation.ts#L59) | `register` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U023 | [`instrumentation.ts:61`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/instrumentation.ts#L61) | `register` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U024 | [`instrumentation.ts:63`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/instrumentation.ts#L63) | `register` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U025 | [`instrumentation.ts:66`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/instrumentation.ts#L66) | `register` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U026 | [`instrumentation.ts:68`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/instrumentation.ts#L68) | `register` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U027 | [`instrumentation.ts:70`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/instrumentation.ts#L70) | `register` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U028 | [`instrumentation.ts:73`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/instrumentation.ts#L73) | `register` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U029 | [`instrumentation.ts:77`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/instrumentation.ts#L77) | `register` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U030 | [`lib/server/api-keys.ts:122`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/api-keys.ts#L122) | `guardV1` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U031 | [`lib/server/billing.ts:109`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/billing.ts#L109) | `payTokenOf` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U032 | [`lib/server/billing.ts:136`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/billing.ts#L136) | `invoiceByPayToken` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U033 | [`app/api/billing/claim/route.ts:44`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/app/api/billing/claim/route.ts#L44) | `POST` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U034 | [`app/api/billing/invoices/route.ts:18`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/app/api/billing/invoices/route.ts#L18) | `GET` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U035 | [`app/api/billing/invoices/route.ts:42`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/app/api/billing/invoices/route.ts#L42) | `POST` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U036 | [`app/api/billing/invoices/[id]/route.ts:21`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/app/api/billing/invoices/[id]/route.ts#L21) | `PATCH` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U037 | [`lib/server/billing/yookassa.ts:71`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/billing/yookassa.ts#L71) | `apiError` | `(() => { try { const parsed = JSON.parse(body) as { description?: str…` | 5 | HIGH — request/storage/worker/credential boundary |
| U038 | [`app/api/health/route.ts:48`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/app/api/health/route.ts#L48) | `GET` | `import` | 1 | NONE — health-only route |
| U039 | [`app/api/hook/payments/[workspaceId]/route.ts:98`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/app/api/hook/payments/[workspaceId]/route.ts#L98) | `handlePaymentsWebhook` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U040 | [`lib/server/mail/ai.ts:100`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/mail/ai.ts#L100) | `mailAi` | `(deps.providerFactory ?? createAiProvider)` | 2 | MEDIUM — external provider or tenant data path; context must be inherited |
| U041 | [`app/api/pay/[token]/start/route.ts:70`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/app/api/pay/[token]/start/route.ts#L70) | `start` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U042 | [`app/api/saas/product-blocks/[block]/route.ts:50`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/app/api/saas/product-blocks/[block]/route.ts#L50) | `getBlock` | `(() => { const projection = assistantVersionReadProjection(c.tenantRo…` | 5 | HIGH — request/storage/worker/credential boundary |
| U043 | [`lib/server/telegram/ai.ts:108`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/telegram/ai.ts#L108) | `tgAi` | `(deps.providerFactory ?? createAiProvider)` | 2 | MEDIUM — external provider or tenant data path; context must be inherited |
| U044 | [`app/api/workspaces/route.ts:31`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/app/api/workspaces/route.ts#L31) | `GET` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U045 | [`app/api/workspaces/switch/route.ts:31`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/app/api/workspaces/switch/route.ts#L31) | `POST` | `import` | 1 | HIGH — request/storage/worker/credential boundary |
| U046 | [`lib/pdf/documents.ts:55`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/pdf/documents.ts#L55) | `generateDocPdf` | `import` | 1 | MEDIUM — external provider or tenant data path; context must be inherited |
| U047 | [`lib/pdf/documents.ts:55`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/pdf/documents.ts#L55) | `generateDocPdf` | `import` | 1 | MEDIUM — external provider or tenant data path; context must be inherited |
| U048 | [`lib/pdf/certificate.ts:37`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/pdf/certificate.ts#L37) | `generateCertificatePdf` | `import` | 1 | MEDIUM — external provider or tenant data path; context must be inherited |
| U049 | [`lib/pdf/certificate.ts:37`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/pdf/certificate.ts#L37) | `generateCertificatePdf` | `import` | 1 | MEDIUM — external provider or tenant data path; context must be inherited |
| U065 | [`lib/stores/ui-store.tsx:35`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/stores/ui-store.tsx#L35) | `createUiStore` | `createStore<UiState>()` | 3 | LOW/NONE — UI or non-data path |
| U211 | [`lib/hooks/use-nav-layout.tsx:135`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/hooks/use-nav-layout.tsx#L135) | `<anonymous>` | `(async () => { const res = await syncNavOnMount(io(), uid, cached); u…` | 5 | LOW/NONE — UI or non-data path |
| U212 | [`components/dialogs/conversations-view.tsx:183`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/components/dialogs/conversations-view.tsx#L183) | `ConversationsView` | `(() => { const lead = (leads.data ?? []).find((l) => l.name === selec…` | 5 | LOW/NONE — UI or non-data path |
| U213 | [`components/dialogs/conversations-view.tsx:213`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/components/dialogs/conversations-view.tsx#L213) | `ConversationsView` | `(() => { const lead = (leads.data ?? []).find((l) => l.name === selec…` | 5 | LOW/NONE — UI or non-data path |
| U214 | [`components/overview/activity-card.tsx:11`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/components/overview/activity-card.tsx#L11) | `<anonymous>` | `import` | 1 | LOW/NONE — UI or non-data path |
| U215 | [`components/system/security-settings-tab.tsx:79`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/components/system/security-settings-tab.tsx#L79) | `<anonymous>` | `onFilter(setAction)` | 4 | LOW/NONE — UI or non-data path |
| U216 | [`components/system/security-settings-tab.tsx:94`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/components/system/security-settings-tab.tsx#L94) | `<anonymous>` | `onFilter(setActor)` | 4 | LOW/NONE — UI or non-data path |
| U217 | [`components/system/security-settings-tab.tsx:111`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/components/system/security-settings-tab.tsx#L111) | `<anonymous>` | `onFilter(setFrom)` | 4 | LOW/NONE — UI or non-data path |
| U218 | [`components/system/security-settings-tab.tsx:123`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/components/system/security-settings-tab.tsx#L123) | `<anonymous>` | `onFilter(setTo)` | 4 | LOW/NONE — UI or non-data path |
| U219 | [`components/training/quiz-dialog.tsx:87`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/components/training/quiz-dialog.tsx#L87) | `download` | `import` | 1 | LOW/NONE — UI or non-data path |
| U220 | [`components/training/training-view.tsx:48`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/components/training/training-view.tsx#L48) | `downloadCert` | `import` | 1 | LOW/NONE — UI or non-data path |

### Вывод по production 60

Среди non-import production callsites не найдено неизвестных project function calls: fetch/provider DI — 10; библиотечные calls — 2; IIFE/closure — 6; локальный `onFilter` symbol-resolution — 4. Отдельно 38 production dynamic imports классифицированы по форме, но их literal specifiers не сохранены в artifact и не были поштучно сверены — статус проверки точных targets остаётся NOT CONFIRMED. Ни один unresolved edge сам по себе не подтверждает межтенантную утечку. Главные найденные риски F-01…F-03 находятся в архитектурных путях, которые call graph не моделирует как полноценные Tenant edges.

## 5. Tenant isolation — проверенные границы и доказательства

### 5.1 Request authorization

`guardApi` требует живую сессию и выбранный Workspace, устанавливает ALS до первого await, затем получает `resolveRuntimeTenantRequestContext`. При сбое PG возвращается 503; отсутствие активного membership/approved mapping — 403. `resolveTenantRequestContext` проверяет `t.status=active`, `tw.mapping_state=approved`, `tm.status=active`, совпадение `scope_generation_epoch=generation_epoch`; member требует workspace_members role, Tenant Admin действует в пределах mapped Workspaces своего Tenant. Positive/negative process cache отсутствует. Источники: `web/lib/server/auth.ts`, `web/lib/server/tenant-context.ts`, `web/lib/server/tenant-context-store.ts`; тесты `tenant-context.test.ts`, `workspace-context.test.ts`.

### 5.2 ALS и переключение Workspace

`runWithWorkspace` наследует Tenant authorization только для того же Workspace и того же principal; смена Workspace сбрасывает principal/role/Tenant identity; смена principal сбрасывает Tenant identity. `workspace-context.test.ts` проверяет nested same workspace, switch A→B, principal change и concurrent async A/B. Это хорошее доказательство ALS isolation. Не найден тест `runTickAcrossWorkspaces` с последовательным A reject → B success, поэтому scheduler loop context recovery остаётся NOT COVERED на интеграционном уровне.

### 5.3 PostgreSQL Store, blobs и search

KV снимки адресуются workspace_id и суффиксом `@@ws:<id>`; Postgres `getItem/setItem` извлекает Workspace из key suffix. PostgreSQL blobs сохраняются и читаются в Map/таблице по Workspace ID; SQL таблица `blobs` содержит workspace_id. Search backend захватывает Workspace ID при создании, rebuild удаляет/вставляет только `search_docs WHERE workspace_id=$1`, query также использует `WHERE workspace_id=$1`. `store.driverSearch()` возвращает `null` для именованного Workspace на file/sqlite вместо использования общего индекса.

### 5.4 Secrets

`secrets.ts` хранит именованные Workspace secrets отдельно в `.data/secrets-ws/<workspaceId>.json`; auth остаётся глобальным. Default/нет ALS context выбирает общий `.data/secrets.json` (F-02).

### 5.5 AI / knowledge retrieval

Legacy agent knowledge читает `getServerStore().api.reference.knowledgeSources()` из текущего Workspace snapshot; это контекстная изоляция. SaaS assistant path требует PostgreSQL transaction, выбирает assistant по `tenant_id=$1`, sources по tenant_id, documents по tenant_id + approved Workspace mapping, проверяет source access, ограничивает member documents текущим Workspace, а blobs читает внутри `runWithWorkspace(workspaceId)` с проверкой SHA-256. CRM-class assistant tasks в данном path запрещены, пока Tenant-scoped CRM authorization не реализована. Источники: `web/lib/server/ai/reply.ts`, `web/lib/server/ai/knowledge.ts`, `web/app/api/ai/reply/route.ts`. Cross-tenant live acceptance для AI knowledge/doc substitution отсутствует. В просмотренном path retrieval — извлечение текста индексированных документов и lexical rank; отдельное tenant-safe embeddings/vector retrieval не доказано.

### 5.6 Public routes

`publicRouteWorkspace(kind, routeId)` находит token→Workspace mapping в global registry, затем требует active Tenant + approved mapping; file/sqlite не принимаются. `/pay` использует `invoiceByPayToken`, который сам разрешает mapping и читает invoice внутри `runWithWorkspace`; `/book` разрешает публичный slug через approved mapping и выполняет API в контексте; `/rate` и `/widget` аналогично разрешают token и устанавливают контекст. `default` и unknown mappings fail-closed. Токен — bearer credential; `/book` slug — публичный locator, а не секрет. Unit tests используют `withApprovedPublicRouteFixture`/mock для части mapping-проверок, поэтому они не доказывают реальную PostgreSQL mapping boundary.

### 5.7 CRM и STT

CRM triggers читают данные через `getServerStore().api` текущего Workspace и `readCrmConfig`; secrets path tenant-specific. STT reads workspace STT credentials, checks size/duration, writes per-workspace quota/traces; `/api/ai/transcribe` проходит `guardTenantApi` и records provider usage. Но отсутствуют live A/B tests, доказывающие разные provider credentials/destinations, quota/traces и revocation semantics для CRM/STT.

### 5.8 Event bus и outbound

`emitEvent` читает Events block и записывает notification через текущий Store; `deliverWebhooks` запускается fire-and-forget с URLs/secret из current Workspace Events block. `sendOutboundExport` читает лиды и outbound block из current Workspace; scheduler запускает его через `runTickAcrossWorkspaces`. Node ALS должен сохраняться через async continuation, но multi-tenant delivery test отсутствует. `deliverWebhooks` явно не имеет retry (комментарий — retries вне этапа); это reliability limitation, не доказательство cross-tenant leak.

## 6. Непокрытые зоны и конкретные сценарии риска

| Зона | Статус | Не проверенный сценарий |
|---|---|---|
| Scheduler lifecycle | CONFIRMED F-01 | suspended Tenant / pending mapping Workspace всё ещё попадает в global `listWorkspaces()` и scheduler tick; возможны auto-sync, outbound delivery, mail/Telegram polling, workflow rules и уведомления. |
| Sequential worker context | NOT COVERED | A tick throws/rejects, следующий B tick должен видеть только B ALS/secrets/store; одновременно проверять no inherited tenant role. |
| Event bus/outbound | NOT COVERED | A event webhook delivery while B tick starts; assert payload, destination, webhookLastError and notification stay within A; failure retry/replay. |
| AI knowledge | NOT COVERED | A assistantId/sourceId/document/blob ref submitted under B; member vs tenant_admin multi-workspace; source disabled/revoked during execution; retrieval metadata. |
| Embeddings/vector | NOT COVERED | No end-to-end tenant-filter proof for vector index or embeddings retrieval; reviewed path is lexical/indexed text, vector path not established. |
| Public pay/book/rate/widget | NOT COVERED at live PG | Cross-tenant token/slug, stale token after Tenant suspension, pending/unapproved mapping, mapping rebind, replay, no-store/referrer and API page/API consistency. |
| Search API | NOT COVERED | A/B sentinel queries against live `/api/search`; prove result count/metadata/type filter and async index rebuild do not leak. |
| CRM/STT | NOT COVERED | A/B credentials, endpoint URL, provider request payload, per-tenant usage/quota/traces, concurrent calls and membership revocation. |
| file/sqlite blobs | CONFIRMED F-03; exploitability conditional | Inject known `blob:<sha256>` reference from Workspace A into B snapshot; prove no bytes hydrate in B. |
| Missing ALS context | CONFIRMED F-02; API exploit not proven | Direct Store/secrets consumer with no context must reject rather than access default/global namespace; inventory all non-route call paths. |

## 7. Рекомендации по acceptance tests

1. **Scheduler Tenant gate (P0):** заменить global `activeWorkspaceIds()` на список Workspaces из active Tenant + approved mappings; before each tick re-check Tenant status/mapping. PG test: active A runs; suspended/pending/unmapped B does not run; revoke between ticks stops B. Test auto-sync and outbound external fetch mocks.
2. **ALS sequential worker (P0):** two tenants, sequential ticks A throws asynchronously then B; assert `workspaceContext`, `getServerStore().api`, `readCredentials`, webhook URL, quota/traces all point to B; no A identity inherited.
3. **Store fail-closed (P0):** with auth enabled, missing/invalid Workspace context must throw/503 rather than use default namespace; isolate explicitly named `runWithoutWorkspace` global registry operations behind separate interface. Add tests for store.api and secrets access. Preserve explicit legacy mode only behind documented policy.
4. **file/sqlite blob isolation (P1):** namespace blobs by Workspace ID in both drivers and pass workspaceId to `putBlob/getBlob/hydrateBlobs`; reject malformed or foreign blob refs. Add test A uploads known content, B snapshot references A hash, B must not hydrate. Or declare these drivers single-workspace-only and fail closed for multi-workspace.
5. **Public-route PostgreSQL acceptance (P1):** actual PG mapping for pay/book/rate/widget; test valid A token/slug, B token access, wrong token kind, mapping pending, Tenant suspended/closed, token rebind, invalid/default and replay; test both page render and API handler. Do not rely only on `withApprovedPublicRouteFixture`.
6. **Search API acceptance (P1):** live PG create A/B sentinels, call `/api/search` as A and B, test result ids/titles/snippets/section/type, query/header/body workspace spoof, empty result, index debounce, restart/rebuild.
7. **AI retrieval acceptance (P1):** actual `/api/ai/reply` A/B; foreign assistant UUID/source UUID/document storage_ref/embedding id; Tenant Admin vs member workspace scope; disabled/revoked source; verify trace sourceIds and usage attribution.
8. **CRM/STT acceptance (P1):** distinct A/B credentials and fetch stubs; assert no credential, URL, payload, usage counters, traces or quota crosses; test provider error and in-flight membership revocation.
9. **Event delivery acceptance (P1):** A/B event bus and outbound export under concurrent/sequential ALS; assert configured destinations, webhook signing keys, notifications, error records, payload. Specify retry/no-retry and idempotency semantics.
10. **AST generator improvements:** record dynamic import specifiers; resolve callback assignments and property signatures; link local declarations (`onFilter`); include Next server page roots and instrumentation/timer roots; output execution/skip evidence for test-framework skipIf calls; preserve source commit/blob SHA validation.

## 8. Подтверждённые дефекты и проблемы

### F-01 — Scheduler обходится без Tenant lifecycle gate

**Status: CONFIRMED. Severity: HIGH (tenant lifecycle / external processing).** `activeWorkspaceIds()` получает все `listWorkspaces()` и возвращает все id; `listWorkspaces()` читает глобальную таблицу `workspaces` или все WS keys. `runTickAcrossWorkspaces()` запускает tick для каждого id. Ни active Tenant status, ни approved mapping, ни membership не проверяются. `instrumentation.ts` запускает auto-sync, mail, Telegram, due, calendar, reports, outbound, workflow, backup, digest schedulers. Поэтому suspended/pending/unmapped Workspace может продолжать внешние side effects, даже если request guard блокирует пользователя. Это не доказанная утечка A→B, но обход Tenant suspension/admission policy. Источники: [`workspaces/index.ts`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/workspaces/index.ts#L285-L315), [`instrumentation.ts`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/instrumentation.ts#L1-L90), [`auto-sync.ts`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/auto-sync.ts), [`outbound.ts`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/outbound.ts).

### F-02 — Store/secrets no-context path falls back to default/global

**Status: CONFIRMED behavior; external exploit NOT CONFIRMED. Severity: MEDIUM.** `getServerStore().api` uses `currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID`; `withWorkspaceNamespace` deliberately leaves default keys unsuffixed. `secrets.ts` chooses shared `secrets.json` when no active workspace. This is explicit legacy compatibility, but violates a strict lower-layer fail-closed rule: a missed guard/context can reach default customer data/credentials instead of throwing. `guardApi` denies an authenticated session with no active Workspace (403) and Tenant APIs require PostgreSQL; thus ordinary guarded request exposure was not reproduced. The gap is in internal/page/worker call paths and must be fixed or tightly encapsulated. Sources: [`store.ts`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/store.ts#L105-L165), [`secrets.ts`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/secrets.ts#L95-L145), [`auth.ts`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/auth.ts#L300-L430).

### F-03 — file/sqlite blobs are global, not Workspace-scoped

**Status: CONFIRMED driver behavior; exploitability NOT CONFIRMED. Severity: MEDIUM (conditional on file/sqlite multi-workspace use).** `store.ts` namespaces only KV snapshot keys with `@@ws:<id>`. SQLite has `blobs(id PRIMARY KEY, bytes)` and `getBlob(id)`; file driver stores files by hash in one attachments directory and `getBlob(id)` ignores Workspace. `attachments.ts` preserves any `blob:<id>` reference and hydration calls `getBlob(blobRefId(data))` without owner check. A known foreign hash referenced in another Workspace snapshot can hydrate bytes in file/sqlite mode. Production Tenant guard requires PostgreSQL, whose blob storage is correctly keyed by `(workspace_id,id)`, so no ordinary PG tenant-route exploit is established. Either namespace blobs or disallow multi-workspace on file/sqlite. Sources: [`store.ts`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/store.ts#L105-L165), [`sqlite-driver.ts`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/storage/sqlite-driver.ts#L25-L110), [`file-driver.ts`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/storage/file-driver.ts), [`attachments.ts`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/storage/attachments.ts#L1-L105), [`postgres.ts`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/storage/postgres.ts#L325-L500).

### Reliability limitation — webhook delivery has no retry

**Status: CONFIRMED; not counted as Tenant isolation vulnerability.** `deliverWebhooks` uses `Promise.allSettled`, writes webhookLastError and explicitly documents retries as outside scope. Failed outbound delivery is observable but not retried. Define retry policy, idempotency key and per-Workspace queue before relying on delivery for critical events. Source: [`events/bus.ts`](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/events/bus.ts).

## 9. Остаточные риски и ограничения

- No local full repository checkout/test execution was performed; this was a read-only source/API/artifact audit. Source review used commit-pinned GitHub contents and the workflow artifact generated from that SHA.
- The AST tool does not store dynamic import specifiers in unresolved edges; 133 records are classified syntactically, but each import target still needs exact source argument review if a complete dynamic dependency graph is required.
- The 72/72 PG16 and PG17 tests establish only the named checks in their JSON artifacts. They do not prove all application entrypoints, Server Components, workers, public token paths, AI retrieval, CRM/STT, or embeddings.
- file/sqlite blob finding is a driver-level cross-workspace capability, but exploitability through the normal production Tenant HTTP surface is not proven because Tenant authorization is PostgreSQL-only.
- No evidence of a successful cross-tenant read/write via ordinary guarded PostgreSQL API was found in the reviewed acceptance artifacts or code paths. Absence of such evidence is not proof of no vulnerability.
- AUDIT-008 and AUDIT-009 were not closed or modified.

## 10. Итоговый вердикт

**NOT PASS / CUSTOMER-DATA ADMISSION NOT CLEARED.** Request-level PostgreSQL Tenant isolation has strong code and 72/72 PG16 + 72/72 PG17 evidence for tested CRUD/auth/key/webhook/revocation/concurrency/restart/search-index scenarios. But F-01, F-02 and F-03 are confirmed code-level gaps, and public routes, API-level search, AI retrieval/embeddings, CRM/STT and async event delivery remain NOT COVERED by live cross-tenant acceptance.

**Подтверждённых code-level isolation gaps:** 3 (F-01..F-03). **Доказанных обычных PostgreSQL HTTP cross-tenant data leaks:** 0 в доступных доказательствах; это не равнозначно отсутствию. **Unresolved calls классифицировано:** 220/220 (60 production, 160 tests).

## Файлы машинных результатов

- `unresolved-220.json.gz` — gzip-compressed JSON со всеми 220 edge records и классификацией; распаковать командой `gzip -d unresolved-220.json.gz`.
- Coverage matrix и PG16/PG17 acceptance evidence приведены в этом отчёте.
- Агрегированные числа и findings приведены в Executive summary и разделе 3.