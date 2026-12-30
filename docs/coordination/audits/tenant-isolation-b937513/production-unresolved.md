# Production unresolved calls (60)

Source: AST artifact from workflow run [#52697274530](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52697274530), commit `b93751331bd12a7b7e32db38946447afdaf5383e`. Rows preserve original unresolved-edge order filtered to production files. The full expression may be truncated by the AST producer; `import` means the recorded AST node is the `ImportKeyword`, not a missing module.

Category legend: 1 dynamic import; 2 callback/DI; 3 framework/library; 4 TypeScript symbol-resolution limitation; 5 IIFE/closure; 6 ambiguous; 7 real unresolved project call; 8 unclassified.

Impact: YES = tenant-sensitive path or external side effect; INDIRECT = store/search internals; NO = presentation/PDF-only. These labels indicate review relevance, not a confirmed vulnerability.

| # | Callsite | Caller / expression | Category | Tenant impact |
|---:|---|---|---:|---|
| 1 | `lib/server/search/index.ts:279` | `replaceAll` — `d.transaction(() => { … })` | 3 | INDIRECT |
| 2 | `lib/server/storage/postgres.ts:213` | `init` — `(async () => { … })` | 5 | YES |
| 3 | `lib/server/ai/provider.ts:59` | `defaultSdkFactory` — `import` | 1 | YES |
| 4 | `lib/stt/index.ts:93` | `transcribeWhisper` — `(deps.fetchImpl ?? fetch)` | 2 | YES |
| 5 | `lib/stt/index.ts:112` | `transcribeYandex` — `(deps.fetchImpl ?? fetch)` | 2 | YES |
| 6 | `lib/crm/index.ts:134` | `crmFetch` — `(deps.fetchImpl ?? fetch)` | 2 | YES |
| 7 | `lib/server/vk/api.ts:43` | `vkApiCall` — `(fetchImpl ?? fetch)` | 2 | YES |
| 8 | `lib/server/vk/api.ts:127` | `vkDownloadFile` — `(fetchImpl ?? fetch)` | 2 | YES |
| 9 | `lib/server/avito/api.ts:44` | `avitoRequestToken` — `(fetchImpl ?? fetch)` | 2 | YES |
| 10 | `lib/server/avito/api.ts:104` | `avitoApiCall` — `(deps.fetchImpl ?? fetch)` | 2 | YES |
| 11 | `lib/server/avito/api.ts:183` | `avitoDownloadFile` — `(fetchImpl ?? fetch)` | 2 | YES |
| 12 | `lib/server/backups.ts:104` | `createBackup` — `import` | 1 | YES |
| 13 | `instrumentation.ts:16` | `register` — `import` | 1 | YES |
| 14 | `instrumentation.ts:30` | `register` — `import` | 1 | YES |
| 15 | `instrumentation.ts:34` | `register` — `import` | 1 | YES |
| 16 | `instrumentation.ts:42` | `register` — `import` | 1 | YES |
| 17 | `instrumentation.ts:45` | `register` — `import` | 1 | YES |
| 18 | `instrumentation.ts:51` | `register` — `import` | 1 | YES |
| 19 | `instrumentation.ts:53` | `register` — `import` | 1 | YES |
| 20 | `instrumentation.ts:55` | `register` — `import` | 1 | YES |
| 21 | `instrumentation.ts:57` | `register` — `import` | 1 | YES |
| 22 | `instrumentation.ts:59` | `register` — `import` | 1 | YES |
| 23 | `instrumentation.ts:61` | `register` — `import` | 1 | YES |
| 24 | `instrumentation.ts:63` | `register` — `import` | 1 | YES |
| 25 | `instrumentation.ts:66` | `register` — `import` | 1 | YES |
| 26 | `instrumentation.ts:68` | `register` — `import` | 1 | YES |
| 27 | `instrumentation.ts:70` | `register` — `import` | 1 | YES |
| 28 | `instrumentation.ts:73` | `register` — `import` | 1 | YES |
| 29 | `instrumentation.ts:77` | `register` — `import` | 1 | YES |
| 30 | `lib/server/api-keys.ts:122` | `guardV1` — `import` | 1 | YES |
| 31 | `lib/server/billing.ts:109` | `payTokenOf` — `import` | 1 | YES |
| 32 | `lib/server/billing.ts:136` | `invoiceByPayToken` — `import` | 1 | YES |
| 33 | `app/api/billing/claim/route.ts:44` | `POST` — `import` | 1 | YES |
| 34 | `app/api/billing/invoices/route.ts:18` | `GET` — `import` | 1 | YES |
| 35 | `app/api/billing/invoices/route.ts:42` | `POST` — `import` | 1 | YES |
| 36 | `app/api/billing/invoices/[id]/route.ts:21` | `PATCH` — `import` | 1 | YES |
| 37 | `lib/server/billing/yookassa.ts:71` | `apiError` — immediate parser closure `() => { … }` | 5 | INDIRECT |
| 38 | `app/api/health/route.ts:48` | `GET` — `import` | 1 | YES |
| 39 | `app/api/hook/payments/[workspaceId]/route.ts:98` | `handlePaymentsWebhook` — `import` | 1 | YES |
| 40 | `lib/server/mail/ai.ts:100` | `mailAi` — `(deps.providerFactory ?? createAiProvider)` | 2 | YES |
| 41 | `app/api/pay/[token]/start/route.ts:70` | `start` — `import` | 1 | YES |
| 42 | `app/api/saas/product-blocks/[block]/route.ts:50` | `getBlock` — inline role-projection IIFE | 5 | YES |
| 43 | `lib/server/telegram/ai.ts:108` | `tgAi` — `(deps.providerFactory ?? createAiProvider)` | 2 | YES |
| 44 | `app/api/workspaces/route.ts:31` | `GET` — `import` | 1 | YES |
| 45 | `app/api/workspaces/switch/route.ts:31` | `POST` — `import` | 1 | YES |
| 46 | `lib/pdf/documents.ts:55` | `generateDocPdf` — `import` | 1 | NO |
| 47 | `lib/pdf/documents.ts:55` | `generateDocPdf` — second `import` call at same line | 1 | NO |
| 48 | `lib/pdf/certificate.ts:37` | `generateCertificatePdf` — `import` | 1 | NO |
| 49 | `lib/pdf/certificate.ts:37` | `generateCertificatePdf` — second `import` call at same line | 1 | NO |
| 50 | `lib/stores/ui-store.tsx:35` | `createUiStore` — `createStore<UiState>()` | 3 | NO |
| 51 | `lib/hooks/use-nav-layout.tsx:135` | anonymous async IIFE | 5 | NO |
| 52 | `components/dialogs/conversations-view.tsx:183` | `ConversationsView` — inline lead-link IIFE | 5 | NO |
| 53 | `components/dialogs/conversations-view.tsx:213` | `ConversationsView` — second inline lead-link IIFE | 5 | NO |
| 54 | `components/overview/activity-card.tsx:11` | anonymous — `import` | 1 | NO |
| 55 | `components/system/security-settings-tab.tsx:79` | anonymous — `onFilter(setAction)` | 2 | NO |
| 56 | `components/system/security-settings-tab.tsx:94` | anonymous — `onFilter(setActor)` | 2 | NO |
| 57 | `components/system/security-settings-tab.tsx:111` | anonymous — `onFilter(setFrom)` | 2 | NO |
| 58 | `components/system/security-settings-tab.tsx:123` | anonymous — `onFilter(setTo)` | 2 | NO |
| 59 | `components/training/quiz-dialog.tsx:87` | `download` — `import` | 1 | NO |
| 60 | `components/training/training-view.tsx:48` | `downloadCert` — `import` | 1 | NO |

Review result: 38 dynamic imports, 14 injected callbacks, 6 IIFEs/closures, 2 framework/library calls. No confirmed missing project target among these 60 after source inspection. This is not a claim that the call graph is complete: dynamic import target strings are omitted by the AST record and must be read from source.
