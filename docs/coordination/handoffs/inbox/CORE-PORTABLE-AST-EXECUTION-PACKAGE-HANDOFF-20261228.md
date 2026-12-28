# CORE — Portable AST execution package: evidence handoff

**Task ID:** CORE-PORTABLE-AST-EXECUTION-PACKAGE-20261228  
**Дата:** 2026-12-28  
**Роль:** CORE — Architecture, Security, Database, Storage, API and System Changes  
**Статус:** **PACKAGE PREPARED / AST EXECUTION NO-GO**  
**Prompt blob:** 24c5417504fea5f9096fd4bf2c3d3c5d4f48abcd  
**Coordination start/pre-write SHA:** 395e40e51d268ed9f7955bfde6b8772de1d96767  
**Product baseline:** main@bf9391cc7f2c772fd0f2587098a0793fb3f18394  
**Main tree SHA:** 5585c9596f51597b047af49802cb4f1acf141cc6  
**Handoff path:** docs/coordination/handoffs/inbox/CORE-PORTABLE-AST-EXECUTION-PACKAGE-HANDOFF-20261228.md

## 1. Итог

Подготовлен переносимый пакет read-only AST исполнения. Получен полный recursive Git tree exact main SHA: 2100 entries, без truncation. Сформирован полный path/blob manifest всех 698 файлов с расширениями .ts/.tsx/.js/.jsx/.mjs/.cjs.

Это **не выполненный AST-аудит**: GitHub metadata не является исполняемым checkout. Нет подтверждённого runner, локального exact-SHA source snapshot и integrity-verified offline dependency cache. Повторные попытки clone/npm install не предпринимались: предыдущий readiness handoff уже доказал, что в текущем контейнере DNS GitHub/npm недоступен и TypeScript 5.9.3 отсутствует.

TypeScript Program/TypeChecker не создавались; AST scanner не запускался; callsites/call graph/reachability UNKNOWN / NOT MEASURED. Глобальный TypeScript 5.8.3 не использовался вместо pinned 5.9.3.

| Статус этапов | Количество |
|---|---:|
| PASS | 101 |
| PARTIAL | 7 |
| BLOCKED | 2 |
| **Всего** | **110** |

**AUDIT-008 OPEN / CRITICAL. AUDIT-009 OPEN / HIGH. Tenant Isolation NOT VERIFIED. SaaS customer-data admission NO-GO.**

## 2. Start gate и доказанные refs

| Объект | Значение |
|---|---|
| Coordination start | 395e40e51d268ed9f7955bfde6b8772de1d96767 |
| Coordination before publication | 395e40e51d268ed9f7955bfde6b8772de1d96767 |
| main start/current | bf9391cc7f2c772fd0f2587098a0793fb3f18394 |
| main tree | 5585c9596f51597b047af49802cb4f1acf141cc6 |
| source commit date | 2026-12-27T09:19:14Z |
| recursive tree | 2100, truncated=false |
| prompt blob | 24c5417504fea5f9096fd4bf2c3d3c5d4f48abcd |
| previous readiness handoff blob | d92e42e986e8620d91e8909980e4348eee1d7db5 |

Доступные refs: Coordination, audit/full-project-main-audit-2026-12-26, core/P0-tenant-isolation-preparation, design/UI-002-skip-link-focus, main. Новые ветки не создавались.

### Прочитанные mandatory docs с live Coordination@395e40e51d268ed9f7955bfde6b8772de1d96767

| Документ | Blob SHA |
|---|---|
| AGENT_MANDATORY_GATE.md | b872bab3afa06cd98193555fa3cc21599ae778cf |
| MASTER_DEVELOPMENT_ROADMAP.md | 07490c7f373b12f9021ab99d5d389ea7eb81a845 |
| PROJECT_NEXT_STEPS.md | 3661096a031ef309b88303cceba26a06a5e96f0d |
| BRANCH_SYNC_MATRIX.md | bb64a35041ebb278cea7a687556058e6c580c8ab |
| README.md | efc7d6bdc4f572eede2808bb7cf7091e5fdfb46b |
| WORKSTREAMS.md | 294f17cb7b775e3d938d1079ecd2a42350ca9e98 |
| HANDOFF_REGISTER.md | 78fd7bc2f366f5806e193e97273568646eb1623b |
| DECISIONS.md | 0ec2344c34755d4c8fd7952c2bf99245de6f00d1 |
| BLOCKERS.md | a5912143ea934888ac9e4b86e909d4c7edf513e2 |
| INTEGRATION_STATUS.md | 81e75496a808d006586e9d6875e143a868517157 |
| INTEGRATION_CONTRACTS.md | d18032a601bc5f2fd1def2a5584c1a6041c9842f |
| BASELINE.md | d022e9409d62d259be23de9c45bb560fc536ad00 |
| MIGRATION_REGISTER.md | e7f91efe1697e9531f0a249035c8a7a0e671e007 |
| LIVE_BRANCH_REGISTRY.md | ccaa47bea74867ea12f7b82ed2153289efd19ba9 |
| OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md | 262fd664edf0d0fc346ae27ee79ff131abf50932 |

Прочитаны также текущий prompt (24c5417504fea5f9096fd4bf2c3d3c5d4f48abcd), предыдущий environment-readiness handoff (d92e42e986e8620d91e8909980e4348eee1d7db5), исходный CORE-READONLY-AST-MAIN-APPROVAL prompt (blob 74907b0e7b35374678640e8cebbf0dbff4ff8617) и его handoff (blob d58ffe369279860d7d3704180fed6d7cdfde75c5).

Применимые ограничения: main — единственная продуктовая база; разрешена read-only P0-TI-00 проработка и один уникальный handoff. Запрещены product code, tests, package files/lockfiles, CI/workflows, SQL/DB/DDL/migrations/fixtures, infrastructure, settings, branches/PRs, merge/rebase/deploy. Shared registers редактирует координатор. Runner/Codespace создавать нельзя. Нового owner approval или предоставленного runner в прочитанных источниках не найдено; молчание не считается approval.

## 3. Environment delta

Доступно: GitHub branch/commit metadata, recursive tree, file/blob fetch. Недоступно: исполняемый checkout, TypeScript 5.9.3 package bytes, полный dependency cache, Program/TypeChecker runtime.

Предыдущая фактическая проверка среды: cwd /, Git worktree отсутствует; Node 22.16.0, npm 10.9.2, Git 2.47.3; глобальный TypeScript 5.8.3; DNS GitHub/npm не разрешается; TypeScript 5.9.3 в npm cache отсутствует. Это evidence предыдущего handoff, не новая проверка. Бесполезные повторные сетевые попытки не запускались.

Environment delta: новый полный Git tree metadata и manifest paths/blob IDs. Исполняемая среда не улучшилась. **AST GO/NO-GO: NO-GO.**

## 4. Exact source manifest

### Snapshot

- Commit: bf9391cc7f2c772fd0f2587098a0793fb3f18394
- Tree: 5585c9596f51597b047af49802cb4f1acf141cc6
- Git tree entries: 2100; truncated=false
- JS/TS-family entries: 698
- API route candidates: 127 under web/app/api/**/route.*
- Tracked tsconfig count: 1
- Generated path candidates: 0 in this extension/path scan
- Vendor/node_modules path candidates: 0 in this scan

### Provisional path classification

| Class | Count | Правило |
|---|---:|---|
| WEB_PRODUCTION_CANDIDATE | 487 | web/**, кроме путей, похожих на tests/fixtures |
| TEST_FIXTURE_AUDIT | 177 | test/tests/__tests__/e2e/fixture paths, *.test.*, *.spec.*, *.check.* |
| AUXILIARY_TOOLING | 34 | JS/TS-family outside web not classified as tests |
| **Total** | **698** | Весь extension-based inventory |

Классификация только по path/suffix; она не является TypeChecker classification и не доказывает runtime reachability. 127 route paths — inventory candidates, не подтверждение полного списка framework entrypoints. Path heuristic worker names даёт 1 совпадение(й); это не exhaustive worker inventory.

### Critical sample

| Path | Blob SHA |
|---|---|
| web/lib/server/auth.ts | d8a338365a9c86802b139f45c5f5344325196411 |
| web/lib/server/api-keys.ts | 28ad62d9e9205c4fa86416b50a6992d716bf0136 |
| web/lib/server/store.ts | 5ea7b16a8a321bf9f3c0404da5ef8bd3ab1fa16c |
| web/lib/server/tenant-context-store.ts | fd4a03b734b98baff7b197f433f8cdab1044c977 |
| web/lib/server/workspaces/context.ts | d856f8a371e9a6a015b1a79efc7bc3c4e2d34307 |
| web/lib/server/workflows/scheduler.ts | e7ab9ada46d74f9f5e87a6e59e1788d2249f4c38 |
| web/middleware.ts | 99d0ee0fa51e3f639d8e5b53e0db433a0339791d |

### Full path/blob manifest

Git blob SHA is an object ID, not a raw-file SHA-256. Source bytes were not materialized, so raw SHA-256 remains NOT COMPUTED. Runner must calculate it after checkout.

| Path | Git blob SHA | Bytes | Class | API route | Worker path |
|---|---|---:|---|---|---|
| docs/audits/runs/2026-12-22-run-001/evidence/final-probes.check.mjs | 42ed02738c330b822ab1c2d6f2f08415d567e766 | 4259 | TEST_FIXTURE_AUDIT | no | no |
| docs/audits/runs/2026-12-22-run-001/evidence/same-user-2ws.check.mjs | a7645a16cb4d28c0ed2f7f838d01598d39f5acf5 | 5457 | TEST_FIXTURE_AUDIT | no | no |
| docs/audits/runs/2026-12-22-run-001/evidence/security-probes.check.mjs | cf8f944ba133dae14b01fa6e2b0d0e1667daa7cf | 6542 | TEST_FIXTURE_AUDIT | no | no |
| docs/audits/runs/2026-12-22-run-001/evidence/tenant-isolation.check.mjs | c6cb1d44e68429d61414862107aca86c5aca26fa | 8703 | TEST_FIXTURE_AUDIT | no | no |
| scripts/contrast_check.js | 2814b3f892ad9b06f80a02aa01e3f7961080e466 | 5700 | AUXILIARY_TOOLING | no | no |
| scripts/dom_check.js | 954f022f8a4d84522bd8d516b7d857aa670b917c | 5987 | AUXILIARY_TOOLING | no | no |
| scripts/guide_shot7.mjs | aef3709bd1a741e2072bc754e6ec75ec32ad98f6 | 2063 | AUXILIARY_TOOLING | no | no |
| scripts/guide_shots.mjs | dea24b3c3214f96d2dc06685a4100ec0cf060884 | 6906 | AUXILIARY_TOOLING | no | no |
| scripts/ics_check.js | 116ae39785464889a8951198347b4605fc5c1875 | 4713 | AUXILIARY_TOOLING | no | no |
| scripts/io_check.js | 55b5124cdb56b5bfa7db68b45ed240384eeafa41 | 6181 | AUXILIARY_TOOLING | no | no |
| scripts/jsdom_harness.js | 611d30b5b0065d59c3dd42eed6b94db5d649323f | 2044 | AUXILIARY_TOOLING | no | no |
| scripts/lib/ics_validate.js | c82bfc8dcf55d0cd1136ec427b2cb58e8185d6b0 | 4284 | AUXILIARY_TOOLING | no | no |
| scripts/lib/offline_fonts.js | 7c881431b2e50b8bc5198958a000567d3fa41972 | 596 | AUXILIARY_TOOLING | no | no |
| scripts/lib/xlsx_build.js | c1edae4c6975e3fa071c43ae4ad4f4df4072c3d9 | 4381 | AUXILIARY_TOOLING | no | no |
| scripts/mobile_check.js | 2ff03c90622899e52000a1513746ede0663e7c40 | 6176 | AUXILIARY_TOOLING | no | no |
| scripts/pdf_check.js | 03a421cc2c7ab21883b799159fb3a7eae462d2ab | 4637 | AUXILIARY_TOOLING | no | no |
| scripts/regress_buttons.js | 1407f1bb1d2845cab61e69b58914dcf5c09fb8de | 13310 | AUXILIARY_TOOLING | no | no |
| scripts/regress_data.js | f2ad8fa8217382ef8f4c1cbc8cd8bfe9248e533b | 6136 | AUXILIARY_TOOLING | no | no |
| scripts/regress_docs.js | 51a8ade9af95f4d5b992cc88067694372458552f | 4836 | AUXILIARY_TOOLING | no | no |
| scripts/regress_ics.js | b1c288eabd1de657e2761477e4db1875e33c339f | 8380 | AUXILIARY_TOOLING | no | no |
| scripts/regress_import.js | 152f16d83543cf2b612c5758725a682f33102c36 | 13122 | AUXILIARY_TOOLING | no | no |
| scripts/regress_learn.js | 5674dc2ae14b18bd227bcf6c1cb69e3dc4292795 | 15314 | AUXILIARY_TOOLING | no | no |
| scripts/regress_render.js | cf5e34eae2f1634876fbc66edc654ed48902f694 | 11116 | AUXILIARY_TOOLING | no | no |
| scripts/regress_rest.js | dc5b5fcec02b4d90dbc9197d1d90241c563447e2 | 14405 | AUXILIARY_TOOLING | no | no |
| scripts/render_check.js | 5acd0f0654b097b4a93947e4764726f30919e936 | 4604 | AUXILIARY_TOOLING | no | no |
| scripts/v2_check.js | ed99d5289e1f34c68a34d6465cc7fe4cf025b7f2 | 10055 | AUXILIARY_TOOLING | no | no |
| skills/ASR/scripts/asr.ts | 5a39a391f614f3024d1bd15f7522ea28a3990d2e | 650 | AUXILIARY_TOOLING | no | no |
| skills/LLM/scripts/chat.ts | 046fd5946e2528793c1ee1d9554fdc1b5e925043 | 758 | AUXILIARY_TOOLING | no | no |
| skills/TTS/tts.ts | 14f6de78aaacb40c755ae544f63b4591708c668e | 656 | AUXILIARY_TOOLING | no | no |
| skills/VLM/scripts/vlm.ts | 5a9a88f756274cd81c15919983abbdfad23d1ddc | 1431 | AUXILIARY_TOOLING | no | no |
| skills/image-edit/scripts/image-edit.ts | cafa2a45e3a77124825e0a1581c97fb2d66f5f22 | 1158 | AUXILIARY_TOOLING | no | no |
| skills/image-generation/scripts/image-generation.ts | 7596f320f3c0fa72e6bcfe4e5d703deb88d14eee | 813 | AUXILIARY_TOOLING | no | no |
| skills/pdf/scripts/cover_validate.js | e43d1a0b056410c141e84bda44abaf5869c6a991 | 22896 | AUXILIARY_TOOLING | no | no |
| skills/pdf/scripts/html2pdf-next.js | 75ccfa3163982280d5bc9d1babbae59bdc34d712 | 34318 | AUXILIARY_TOOLING | no | no |
| skills/pdf/scripts/html2poster.js | 6c7b6776267e7b29bf2c1baad3775cf7b499750c | 8950 | AUXILIARY_TOOLING | no | no |
| skills/pptx/batch_html2pptx.js | 007d0db09bceef01490bda8da4ed6d4ed1a1ed86 | 7781 | AUXILIARY_TOOLING | no | no |
| skills/pptx/html2pptx1.js | 67c16720a01f17493b8a366e0357c2fece1e53d7 | 261326 | AUXILIARY_TOOLING | no | no |
| skills/video-understand/scripts/video-understand.ts | 9df6aa320ccb3712718a02dc6a0ab70b002436d1 | 1047 | AUXILIARY_TOOLING | no | no |
| web/app/(app)/agents/[id]/page.tsx | f4fc43ef46cbfc13e59c82b8a0fab9103aac71f5 | 508 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/(app)/agents/page.tsx | d9d80828d2e413edb28d115bc0b8879b1009e4d8 | 1862 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/(app)/analytics/page.tsx | 065306fc20bdf2bf99ce5b0991f1d8c82e238834 | 389 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/(app)/calendar/page.tsx | 53e7c9f81e3886eb2909ad7039993a9ca49bb8fb | 1061 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/(app)/crm/page.tsx | 3656f2ae5231dd8792595d4d52b45c2c8b5c4843 | 2024 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/(app)/dialogs/page.tsx | 831b58ee90c592d123d4a7cc5dcfefac084c7c87 | 766 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/(app)/docs/page.tsx | 0bdb083b2c42973108c3f228d6b05d559b567229 | 1066 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/(app)/help/page.tsx | a1b72c65d658a0f0524ceb143e182cfff4eb219e | 407 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/(app)/integrations/page.tsx | 8c2b5082a0fece5f2eee4da23b5895df65ec3895 | 1042 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/(app)/layout.tsx | 946411afd1fe35e0155fe37d4230e9be35aa2dbd | 647 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/(app)/leads/page.tsx | fbcbb5507137bdf157aa57bc9604799bf3c4e1bc | 1073 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/(app)/overview/page.tsx | 12d1f28f11126df07cd4083e20c61b95cf627948 | 229 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/(app)/platform/tenants/page.tsx | 720be63007fadfdaf7108098fe3e665fe2463db3 | 469 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/(app)/settings/connections/page.tsx | 7b707c89c4fa53f80cb06b9c2476b5451a14ac8e | 689 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/(app)/settings/integrations/page.tsx | b1f9e0e537fe18ff1361abda400d9ab9c9fa2ef2 | 675 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/(app)/settings/page.tsx | 020cf2c7904af0308b767a41fb8c3a59ff086a54 | 1708 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/(app)/storage/page.tsx | c3725f56a2c55f26e0e2e6a3acb31543786a43b8 | 370 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/(app)/supply/page.tsx | 5af83f6dfcead0bd494204d3d1b86693333b8a2a | 359 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/(app)/support/page.tsx | 9a2c748c4c3220873ec9cc8319e5ce31b2780663 | 341 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/(app)/tasks/page.tsx | 990fbfcdd2ac1b4fbeb684f50e604903301515e5 | 1737 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/(app)/team/page.tsx | 33d8b0f8e5360464a0f1186ba7b4753b1877d22b | 1058 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/(app)/training/page.tsx | 4df13ea3887c3a0a962291064b976fdfb840cf85 | 364 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/api/ai/check/route.ts | 454936224778b60cd98a9a309b9556a4bc9da3d1 | 3568 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/ai/config/route.ts | 9f93c19a5faf11b0e3845a2b43204031449ddbd0 | 15908 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/ai/doc-summary/route.ts | 287f9543e03e2a9d3384cadc42b9af0efdcc1b76 | 3210 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/ai/reply/route.ts | 8280a14ea7cefe8e2bb559f9779830e1033eb87c | 1779 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/ai/status/route.ts | b2bf1aa7f342a644785bc8731b75be2a1a3f8f5c | 3572 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/ai/teach/route.ts | 479cf10bd1ad37b114c2542e5e4ef0796963963d | 3640 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/ai/traces/route.ts | f40a9b651fb85a1e8f6c97fa18b945e25b66565d | 1344 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/ai/transcribe/route.ts | 3df480f3689107d1f4a0a769e60ec1100b1f4674 | 3705 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/analytics/ai/route.ts | 689dac0156f00c7ea37a93f8fcf1072c29d311a8 | 1672 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/analytics/csat/route.ts | c7d6a438fdf3f081d3abd31f58053f98e6f2d42a | 1126 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/api-keys/[id]/route.ts | 1a1430934409e6107e41df67c8b001b75f88832a | 2735 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/api-keys/audit/route.ts | 10da8b3dcff1cbce2b57fc2aaa8fefb6e927d4fc | 843 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/api-keys/route.ts | 9f873893b0d02edc555976610222328d12c00a8a | 4703 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/audit-log/export/route.ts | 4f21fc99212c4228065e7c74936b413be894f124 | 1560 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/audit-log/route.ts | c24d8f717801906a34b115c8e5b6c86579529d57 | 2639 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/auth/bootstrap/route.ts | f1709725fba08b242e7acec29da15a94970d646d | 5779 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/auth/login/route.ts | 22a57b22c39a9206f231a4c98bbd000c124e0f18 | 11007 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/auth/logout/route.ts | 0ae8d2323402167537deb284fd5482f6a9fc2a1a | 1034 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/auth/profile/route.ts | 12c16e09dbe5ed138a526ba967b0f0f365960603 | 7312 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/auth/sessions/route.ts | 25349e1e5dcfc60c44ba33a97fba88192225cd9f | 2556 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/auth/status/route.ts | ef94655425bae0cca045464457ae14dff0b5eed1 | 2177 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/auth/totp/route.ts | 09c6de901a2b1af031c3dd9a941eb6cd0285d7db | 6348 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/auth/users/[id]/route.ts | f28d8d9a3675c62e5f890277e8903fbe7b86de66 | 4869 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/auth/users/route.ts | bd68aec59b96cc0fe12f97c378c00dc10675d212 | 2454 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/avito/config/route.ts | fa2e5a3e5bd0c46b263f10480839e3d9229f580f | 5138 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/avito/test/route.ts | 125974ebfa0dceef63e809e8b96b1d3dd5ccbf6e | 4668 | TEST_FIXTURE_AUDIT | yes | no |
| web/app/api/backups/download/route.ts | fe0d4fab8d707bfabf76e39750b9e3dcb040a8e1 | 1829 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/backups/restore/route.ts | 9c639f8bfd5024824dfb8dd5de89b83275930982 | 1690 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/backups/route.ts | d7a0c85fd741d8965b788fd734464dfbb9b5354c | 2338 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/backups/workspace/route.ts | 2cd549f0f3be9771cec46e76c0cf4cd84219ca98 | 2333 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/billing/claim/route.ts | 266c47b527d2e23b256e7b5ac74f72f7336f8c36 | 4194 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/billing/invoices/[id]/qr/route.ts | c691f7691c963915329c03813cabe1fd226bfee1 | 2226 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/billing/invoices/[id]/route.ts | e63b32aaca801b0deb842b3039f31797970a47ee | 2084 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/billing/invoices/route.ts | 5a7d3156239c44155063f4ce829ec16b99509259 | 3539 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/billing/payments/route.ts | 4178199076462eeb3d39c435816e49c197c6c3a6 | 5231 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/billing/payments/test/route.ts | 629515d302fbef300f967037564adb5c6985e022 | 1834 | TEST_FIXTURE_AUDIT | yes | no |
| web/app/api/billing/settings/route.ts | 47fbbf03eba80737355b59da1387d3a0e22f648c | 2463 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/billing/usage/route.ts | 347c2d6b595b46f9f324de5e992f6fafe5de6ec4 | 2039 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/book/[slug]/route.ts | f869f7f0a3b43f2e738e6512a9674da51a60c408 | 4033 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/book/execute/route.ts | b5f6951e904a447a292047b97fb8cace036834d0 | 2098 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/calendar/accounts/[id]/route.ts | 43758bee75805616b48347d6c25c55db43575b63 | 3985 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/calendar/accounts/route.ts | 41b9a8f9fa6ce07dfe83989727401b7f1c8e9b42 | 3962 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/calendar/ics/route.ts | b25db244fb035f3d04e0ec7331c585fcfe5b3448 | 2156 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/calendar/sync/route.ts | ead3546752ae26d118c0beec9eebe87f479c080c | 4066 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/collections/[collection]/[id]/complete/route.ts | cadb3ade4be5d44c6238242db1da2fedb977d6cc | 1037 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/collections/[collection]/[id]/route.ts | acea14833ad891dc0a5dd4ada45e245fd3a936de | 6339 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/collections/[collection]/batch/route.ts | 3b363cfd03165c9f69c0c3c586ebbe0a4de382f8 | 1143 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/collections/[collection]/route.ts | a4ea89ed38c4cc4f3c1167af0c7d47a6c9556684 | 2544 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/company-profile/route.ts | 94cc04d05a7aac0caac666a27d3124921acb3c48 | 955 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/conversations/[id]/notes/route.ts | 3dc317d2b9b8a3599dae2f857e9402344564778a | 3903 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/crm/config/route.ts | 065dc584fe38eb1c3ee6050ebc75945128517d6b | 5714 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/crm/sync/route.ts | e0fa88e264d969ce0d44924bc2c625e83cb3bb82 | 2945 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/crm/test/route.ts | 60077f6a11d551590f47ae184a27f8bb320fcb49 | 1264 | TEST_FIXTURE_AUDIT | yes | no |
| web/app/api/csat/resend/route.ts | 7b2b569cdaa755bd71edef4cab00963de66d4cb0 | 2566 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/data/demo/route.ts | dd1fb9b5ef843bbccd61cf0d219ec6dbcd69d549 | 572 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/data/export/route.ts | ec36484d1f0eb0b9f72a758a0b2e380730016c77 | 1362 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/data/import/route.ts | 4eda816b774161266743e1ea68c78aaf9d00db99 | 692 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/data/reset/route.ts | f4528ae8822b773e05bea06738e8d691b0bb593f | 540 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/debug/route.ts | cc426b5ebf5e720a7d08ab3edfd0295ffb0ea38e | 1915 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/events/route.ts | a9415b5cd88c1caf6b3b6279e53e922c36872d0e | 7383 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/export/[collection]/route.ts | 6da2115b67fdd8b873deeef0960ee899e7903030 | 3121 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/health/route.ts | 60f9468f3db58036d59f92959b7cc7fc52c82b0c | 3361 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/hook/[id]/route.ts | 522c38e43a302a5b9a34d58ef715903fc244d1f8 | 6170 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/hook/messenger/[workspaceId]/[channelId]/route.ts | b3beb04aaea6fb5d0da7f4eb9f73fef6c4117854 | 4293 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/hook/payments/[workspaceId]/route.ts | 9c7fd6f90d7bc57c561685000b342182ce35152b | 7795 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/hook/telegram/[workspaceId]/[botId]/route.ts | af4aec454c93f25ade894839f8e08526ebbcabbb | 5402 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/hooks/[id]/route.ts | 2aa7dd698463b73a1d186693bbf6144a8c199aa2 | 3883 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/hooks/route.ts | a0fe112b4a6cb02c40f09edd7f430f5cafe087d8 | 3002 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/integrations/amocrm/authorize/route.ts | fc39dd3a510608e2ae1176aa471cdb5d8f6591e1 | 522 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/integrations/amocrm/callback/route.ts | 0eae511a1ab3f5d352b1e18252aee74fd1a332d9 | 1780 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/integrations/auto-sync/route.ts | d05fe1db07cea638612bd41dfac522f934b067de | 2594 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/integrations/check/route.ts | dcd8936c43519211043476904ad9d16c8041548d | 1324 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/integrations/credentials/route.ts | cfb78c751304f22c0e573ae19b362a4333a53eab | 4919 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/integrations/runs/route.ts | 9a974da2f64fccd04b9983c07867c7c2cf756a2a | 1437 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/integrations/sync/route.ts | 285e35e4c9e3bb074207996e9dbc347cfcce87ad | 1004 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/mail/[id]/ai/route.ts | 0ccba78cce902b62317f27de68ec3b5feb727f1f | 2942 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/mail/[id]/reply/route.ts | 1f04080fffe6601c6435926afbc92b9b160c5caa | 2304 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/mail/accounts/[id]/route.ts | 17c8526b1a1833bf123a9e040b9a40d250a8110a | 5055 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/mail/accounts/[id]/test/route.ts | 373cd7358ad5db61240cb9f6466152baa1e96786 | 2723 | TEST_FIXTURE_AUDIT | yes | no |
| web/app/api/mail/accounts/route.ts | 85a4f0ea2b82251c6960529bcd41083582290eff | 5416 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/mail/poll/route.ts | 46c9d32427ac5df1493572a4943a899c41740c07 | 871 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/mail/settings/route.ts | 8b6fd3bb9d07625cc467ff7ea0e5ef95c35c9cb8 | 1609 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/messenger/config/route.ts | e89171f7b2bedbe5a5101c0a6619fec377a58374 | 5663 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/messenger/conversations/[id]/reply/route.ts | dcf4d6ca37a84fc0311ebcd437420ca6527d3b7f | 11897 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/notifications/digest/route.ts | a01c73f0da6955f17063cc46e673e3ab524c627e | 1344 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/notifications/route.ts | 0c3ae085dc7d6ddf84c99b698d57b31428534822 | 3976 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/notifications/smtp/route.ts | d913cab08a4fc216e1e527e55d0d2dd75ff39b47 | 3142 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/notifications/test/route.ts | e78bdf0ecb9d817e071bc37427e623f284700c40 | 2332 | TEST_FIXTURE_AUDIT | yes | no |
| web/app/api/onboarding/knowledge/route.ts | 203999e9f64254fe39e463e43cd1166d08631a8e | 5496 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/outbound/route.ts | c3c43afdca2ec770ae6be8e3cecd0f1dcf26cdba | 4263 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/pay/[token]/start/route.ts | 608cd12963dcfc282e758659d7e7fb902c71b459 | 5736 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/platform/support/incidents/[incidentId]/route.ts | 660eed9c089e2d17a98b91d3d6bf7285e61a830e | 4520 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/platform/support/incidents/route.ts | 117572b40af658b457e9dcfcff80b33349328197 | 4213 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/platform/tenants/[tenantId]/activate/route.ts | b7c953c59e0f25802f980c40bae13379e511f5dc | 2537 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/platform/tenants/pending/route.ts | 6c323f8c2d1c4fe85702be067172e8f53764f3d8 | 1615 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/rate/[token]/route.ts | 747750867847281a84de83851e579c59c91a39a6 | 4019 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/reference/[name]/route.ts | a9da35e979a837ea3371ed09b2537bf26b66d26f | 1530 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/reports/settings/route.ts | c4a742328851689661e813e56b3d196bfec91b68 | 2524 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/routing/rules/route.ts | 428979ebad2c7545cd2eab8b1a5a953d03579b98 | 2720 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/saas/product-blocks/[block]/route.ts | a11c64ecd9c6087fc6791c3b3777383f318a7feb | 94146 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/search/route.ts | ff333384d4f22328e7007cb96fff90c728ffdf7b | 2181 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/telegram/[id]/ai/route.ts | ddbb65a3c92452a36885958d27c0462f0c4dadd0 | 3155 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/telegram/[id]/reply/route.ts | a0bffd3014a5585c058d3b10a70bac7e7c3b65bc | 3303 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/telegram/bots/[id]/route.ts | 091ad239ca0500d78b89418f9629b3ae610ced27 | 4972 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/telegram/bots/[id]/test/route.ts | 14232c055b4ff938232f20053a0ac99aff0c42cc | 1941 | TEST_FIXTURE_AUDIT | yes | no |
| web/app/api/telegram/bots/[id]/webhook/route.ts | 0f04a080be7dbc02c67e26a3f26c275ae8b74e75 | 5703 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/telegram/bots/route.ts | dda03cfdaf8b3211ec23ad2e08c1d8d14f5f05fb | 4373 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/telegram/poll/route.ts | e344c9ddb3382813daf27fe553bbc6ade212ce11 | 654 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/telegram/settings/route.ts | 131f30dc933e8bb5252263e8b3d125b68083ebca | 3349 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/tenants/first-workspace/route.ts | 16587c283b3830bbc9c3e3aff97b5e7f2cf37565 | 2936 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/tenants/register/route.ts | be9848e5f76d62e055d852277a94289df7e005c2 | 2017 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/user-prefs/[key]/route.ts | 5a207335438ca7e445944710ba616c3285212ab9 | 4516 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/v1/leads/route.ts | 3518d3054bb472f866c7f104f4d44621b71f7cdb | 2578 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/v1/notifications/route.ts | d805a7db9f283b654bdee6953ee538388b4cc512 | 603 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/v1/tasks/route.ts | e9187e6745f388f5ac540af3c22f37f974226ae6 | 1776 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/vk/config/route.ts | 6117484b3241ce96b84f8c1552460da3fd751523 | 4622 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/vk/test/route.ts | e37576b218f797fbc4dd93d9d0f787dfbece521c | 1798 | TEST_FIXTURE_AUDIT | yes | no |
| web/app/api/webhooks/avito/[workspaceId]/[token]/route.ts | 5b74450d06d60b87b939123b586c682c3425f495 | 6793 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/webhooks/avito/[workspaceId]/route.ts | 3a7318beb5e400e42742038eaa8c29f300e33c24 | 1931 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/webhooks/vk/[workspaceId]/route.ts | 15947ee3ebf034fd17fc3a5c8c3758775cefc0c2 | 6115 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/widget/[token]/config/route.ts | d27ccc42899fb0dc17f57678ede8d9f9e96ccd5d | 1681 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/widget/[token]/messages/route.ts | 8a6dad732cd5453a076409dfd6b410f3cf860999 | 6962 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/widget/[token]/rate/route.ts | 3be60a58b3d872bd08a8300128033f9e6e6e14a4 | 3334 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/widget/config/route.ts | 02a6867af3ec0d4642085c1efa3264a28f2cf366 | 5127 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/workflows/test-run/route.ts | 583aa8a56c68e8f6fb4f40f2cd23b4dd891cb03d | 3345 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/workspaces/route.ts | ace4f9f08417dae86cb58d7a7c4021cc33323cf2 | 3330 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/api/workspaces/switch/route.ts | 858007e5b5c5a70f302e4f9066bfb446683ae277 | 4180 | WEB_PRODUCTION_CANDIDATE | yes | no |
| web/app/book/[slug]/page.tsx | bb24a31634da9b94d69874dce8e77efe4d2a6c1c | 1750 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/layout.tsx | ba5fe13d92fc666f4773aec480bd8c002d068d27 | 2008 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/not-found.tsx | 5e8048c64befd2e606f37655916804f0086dac55 | 563 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/page.tsx | f316e637c6427ba7f91255383c1381b5843f706b | 156 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/pay/[id]/claim-button.tsx | 2edbac6423ebff2309d104863dd0463154abb47b | 2635 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/pay/[id]/copy-card.tsx | 3208ce03a54e45f9df4f07d4efe829a3bbf84a25 | 1633 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/pay/[id]/page.tsx | 820f22494604502ff62a4715c87d9359b0081df4 | 9281 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/pay/[id]/pay-online-button.tsx | d3149e0fe21a31085b1568ce06f7ad6bc0cc950a | 2743 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/rate/[token]/page.tsx | 9dfa614c3b040f1ae0401bad83863c897b23dbb0 | 1497 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/app/widget/[token]/page.tsx | d6d67b1080cb995e5014a6f507d807b2dfd8b3ce | 2520 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/agents/agent-approvals-card.tsx | 628221c2d41e1fd097228778cb862313a5beea0b | 2463 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/agents/agent-card.tsx | 551c72ae7dbdce416cc7ec964cf2bfd3cc70324b | 2605 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/agents/agent-channels-card.tsx | e261fba41b0a29e8ed72f581f1c4d6fcb784a23a | 11375 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/agents/agent-detail-view.tsx | 0a2f42a962daa6c363f0263ef07183c5185e9e32 | 5407 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/agents/agent-funnel-card.tsx | ab8c8080dcdf8913060c70e599ef3e0a00e9224d | 2133 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/agents/agent-instruction-card.tsx | bfe658afce70ddb8b2ef42c860726d96aa93f533 | 3428 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/agents/agent-knowledge-card.tsx | ff55a159a1bda9ee099ad4bbb9e8f13c4f1b7bff | 12503 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/agents/agent-status.tsx | 276b05b8de3d71031598d8c8beb7c2499707dc5f | 801 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/agents/agent-test-chat-card.tsx | ac20bab659e9b573463073f22ae8e5de725fe97f | 10578 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/agents/agent-wizard.tsx | dff5d22858163b7fca3139722025ddb943eaef87 | 12073 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/agents/agents-view.tsx | aeafacc05ec714e5f5b639d1502d921e9c90d0fb | 3140 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/agents/ai-traces-card.tsx | 2e57a23d584c45471edf7491a83421ad43f55e90 | 5172 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/agents/channel-icon.tsx | e7641612dcae12dab2bf1ab431802bd2dc67b166 | 1360 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/analytics/ai-effectiveness.tsx | 9ff37783efcca55abb69b1b754b28e60e349bb5d | 9038 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/analytics/analytics-view.tsx | fb42ca47840c66ddaf46199c87a545e5f5f024a5 | 31779 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/analytics/percent-with-sample.tsx | 863988c3d4fe60ae8d2a7744310f941ded614d54 | 3994 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/booking/booking-view.tsx | 31371ce7fda1e0ecb8a79979e66f74ed4177e7e4 | 10345 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/calendar/calendar-view.tsx | 928766cad87202a37cbb8ea41ed141f107a883a8 | 10345 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/charts/activity-chart.tsx | 45124c08f34f2bb7851418f7df16da58cedc0c8b | 3655 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/crm/crm-journal.tsx | 80daa693756644fbc83303b6566f22d281153913 | 12146 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/crm/crm-kanban.tsx | bb82a1d4e2972eed6a2dd24020222584806088c4 | 6214 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/crm/crm-table.tsx | 968af64cf60dc0b2bf58450211905df4dfed47c8 | 5042 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/crm/crm-view.tsx | 20a686bc0583430b13d37cf836c4590c6815f716 | 16529 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/crm/lead-delete-dialog.tsx | 99fe3096688beca41bd9da695c3e092966ddf337 | 2046 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/crm/new-lead-dialog.tsx | 8e788aadbfb05ccf9d41cf1c3a9bb58a79299ec5 | 6391 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/dialogs/chat-context-card.tsx | 3bb3ddb1a681438f36c884b8266cd27c5de0e47e | 13375 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/dialogs/chat-thread.tsx | 9784074a4f8e6ba32c477107ef43df8e4133f4aa | 31426 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/dialogs/conversations-view.tsx | 2b6a69c2ad69b89516860d8dd5b81b099e9817d1 | 21583 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/dialogs/mail-detail.tsx | 34392abceba6cad3ad133e20c2ad7054af05b867 | 11916 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/dialogs/mail-view.tsx | 4ed55add859f7ae90b5577864a68a0c5bb81b1f1 | 12112 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/dialogs/telegram-detail.tsx | 3593ed505882eb3c8338eb6aa865b289d3c0bd25 | 16035 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/dialogs/telegram-view.tsx | 049e772e514618473211b4d8f92a2f4b3cbc1465 | 12540 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/documents/create-document-dialog.tsx | aa34ee1673a04dde7cbf23ad70cbe5a8e4eb187c | 8919 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/documents/documents-view.tsx | e623a2ae265dd5408aa44ab0934842f775653d3b | 15390 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/layout/app-shell.tsx | e1d1c98c461539e09bd85e1f34f3a2a06f1d304c | 4724 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/layout/brand.tsx | 698a629b522563b10f547bb7d80ca10699896d10 | 1222 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/layout/channel-status.tsx | fac56a0c12f5b83de0ccece480cd0e2beccb5de3 | 7994 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/layout/command-palette.tsx | 0caf80771c3ac924c3aa4e1bdc5f791f652d0bce | 7721 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/layout/local-clock.tsx | e35831362461dadd97de24694c4e10cef62a0be0 | 3517 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/layout/mobile-tabbar.tsx | 8263028e05296e21684a4b61bdd7edc048016480 | 3375 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/layout/notification-bell.tsx | 538420ba740e2ad2a5006f3386dc7426d24f58b6 | 9830 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/layout/page-header.tsx | 4be2b84e4864182a3f1bbed12e1d4e819a94da8b | 1781 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/layout/page-placeholder.tsx | c7e2ed276c5aac7b638dd120996819ee7562ea16 | 1187 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/layout/profile-menu.tsx | 77f090a2f21d9260478f3cd08dbea86465cec4c6 | 6075 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/layout/section-tabs.tsx | 22c4090f83f40bb406be73c0e45cb9631a65c30f | 2491 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/layout/sidebar-bottom.tsx | a1de71b75452550f4b95932bb8a471cacce7a878 | 4597 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/layout/sidebar-create.tsx | 1fbe0543815656de1a62256dd0ed87a331a6eef9 | 3584 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/layout/sidebar-nav-editor.tsx | fb43d42ef48b2d5391693e4d522986c97054cec3 | 22836 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/layout/sidebar-nav.tsx | 0e9fed119cf38fadab8b58f8b774da9b293bc12e | 11418 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/layout/sidebar.tsx | aba4371cb6920994e00e3c35255e0a035db94feb | 1370 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/layout/topbar.tsx | 2bdcb380739af0eed4e7984e02e15f83ad975ed2 | 4568 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/layout/workspace-switcher.tsx | 113e5844af61a72968068ba35210a79666d8615d | 15545 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/leads/import-card.tsx | 1054e2202145e09479db274de5fc9a99a87c8e7e | 11681 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/leads/leads-view.tsx | bcd8d500380ae04113eed4653b7afb9344418bf4 | 7003 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/leads/reactivation-card.tsx | 988740867bf346935516063045d3789c8e911e71 | 2997 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/onboarding/onboarding-wizard.tsx | fad3c9a3d4c249ebd68709fe755d50676cd27915 | 41758 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/overview/activity-card.tsx | aedfe7648a0af4d6873f3967f4d90371dd86d42d | 4046 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/overview/attention-block.tsx | 064b3b3e64321454eb2616f1cbb7c81e46c38d5e | 4255 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/overview/funnel-card.tsx | 49f84d616e19db095a09d0ae1544f800b79b3141 | 4814 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/overview/journal-card.tsx | 8a8c61b48ee2773071efeed23ac5da373044639f | 2636 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/overview/kpi-card.tsx | 9c9f6391b72b0f4a32d9ae5f60318e9a9a378aaf | 944 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/overview/kpi-section.tsx | 3c47f11bae5398d101cb8d57b9a0041846f76348 | 2506 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/overview/onboarding-card.tsx | 155b6d2811e39df9af5850beb8bd43b700f2cf25 | 3879 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/overview/overview-view.tsx | b51e06dacc3a9521b61ab8fdcd1a69491ec013e4 | 3569 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/overview/sources-card.tsx | 8ab743695b67c67b1246d364f41b69d796b27e43 | 3558 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/overview/tasks-card.tsx | 6b7401e080fe11e48346597b472e3589a72d336d | 3125 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/platform/pending-tenants-view.tsx | c7284cba3876f3c4c2ae7f1211bf199eca1f5efc | 18063 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/providers.tsx | 1f9f14b7401e21e8e01307f2dd7ffd84d6633d00 | 641 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/storage/material-test-dialog.tsx | a9d3e3b3793c172d4331fd35043b418587adc936 | 5464 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/storage/storage-view.tsx | 0a137d7a9144d9555bde05da333556f0f7f0113f | 11214 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/supply/supply-view.tsx | 7463df59b442df808dc41a035ac3981bba1bc5ee | 6411 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/support/support-view.tsx | 1274cefe2baeb7b533cfd6b3bb82f6cf78627b77 | 31366 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/ai-gateway-card.tsx | 0dec9042846570928681a127c64cf38b00a15db5 | 23451 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/ai-provider-card.tsx | de08745120ec1f3140650a4a6438836a87517eb3 | 8540 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/api-settings-tab.tsx | 55c41d94812b66a1521128244cc53983763f7a16 | 9673 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/auth-gate.tsx | c4dd7cf63a8865d553d091cf91e8584575ae7870 | 13248 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/avito-card.tsx | a7d9747d81c713f362bef9b7622b83997e44c5e3 | 12601 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/billing-settings-tab.tsx | b96a261e29a896b629fcec04c1e0d2c69f82ebd5 | 22392 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/credentials-dialog.tsx | 0f8c79a44b604168b5928b0a31f31d4bba5f9675 | 9120 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/crm-card.tsx | a4175814042c11b562b4fdf11f88bef996afed58 | 14537 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/help-view.tsx | eb51fa1a7eacc2a5f9456293089beef84ecace52 | 14001 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/hooks-settings-tab.tsx | 7550f0336afedf36f92582f1b1546be91ce8ce87 | 14587 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/integrations-view.tsx | 9d6840dddc16f3559042fefe8b297547f16c7fa9 | 40132 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/local-tunnel-hint.tsx | 40d1a1b4a168476400388aa567acba9de709e9fe | 2191 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/mail-settings-tab.tsx | ece9a7f43fba114338cbee34c5749257947839d3 | 13809 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/messenger-card.tsx | e7594a7cb72817b8f24a4834497927024770c2bd | 12529 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/no-access.tsx | b7c77833369b8a6b40e0fc4650507a0f7c7c6c51 | 1348 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/security-settings-tab.tsx | 5aea296ec65e81cff9820682d0053b11fdabe050 | 26519 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/settings-view.tsx | f1bc8fbd613b86b5f89d812ff6c9bf5311f6c7fd | 74609 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/stt-card.tsx | 6eee4ea7eb241d58efb2e76bccb5426988a5abbd | 10690 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/telegram-settings-tab.tsx | 3651a0c85faaad2bdfdeddc4d89bf01b8904a086 | 16139 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/usage-dashboard.tsx | e9d1a91548aae1d2b0dbfe64186e23e583df8884 | 10701 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/vk-card.tsx | 79ab43516cbe880be66303f815716a8ec2c4f537 | 12984 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/web-search-card.tsx | b2c3f15e55d09518cc99e6f4144613a830952bdd | 8604 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/widget-card.tsx | ea57f7098271f38752d0ae699f889a1a1908c194 | 11292 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/system/workflows-settings-tab.tsx | 68215a645a35c396a26f116d22ab7644a0dad1f6 | 15989 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/tasks/create-task-dialog.tsx | 2b46341f4da20416c23e4b44866e45b800d556d7 | 6215 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/tasks/task-board.tsx | e2819e01868cfe1af43c4cf045d756a02046def1 | 5438 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/tasks/task-list.tsx | 18e9f29ae390663b5c6b77a3c1756802612fa518 | 5566 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/tasks/tasks-view.tsx | 6dab3fa14c21f1629129bcd606bdd726f0ddf6e0 | 9361 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/team/team-view.tsx | 9897588fdab48b86f62b9703e79d190ea8f5553e | 4641 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/theme/theme-provider.tsx | 0ac1fcde862905ea1ee5f8af2350b8ff59eaa572 | 775 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/training/create-course-dialog.tsx | 18aa50b4828a00bfaaf2e099d328c61040baa47a | 10037 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/training/quiz-dialog.tsx | 58764fff086e133b8c720800bd85c3fa1d9ad5f5 | 10681 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/training/training-view.tsx | e4b0a9fa8dcf928bc81bd1c4ce9bd28a7a9df372 | 10081 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/ui/badge.tsx | 4fed8e1738d6798778139d173d0442e3a140e1c0 | 822 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/ui/button.tsx | 0c6268a1dcebeae62e709c7a0fa8b0725b9bebb3 | 1554 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/ui/card.tsx | 61375329d27f29b62986aeb3aaa06b3268e5cf97 | 1542 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/ui/command.tsx | 107eb58c7f6b9f4eaa7953b9c0eb3ead0690ef83 | 2519 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/ui/dialog.tsx | fa7c7c7069c6aa77a70bc8277561d8ab661d1327 | 6927 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/ui/dropdown-menu.tsx | 94a691d755b45127de66c732c19af6af1b01104a | 2724 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/ui/sheet.tsx | 4ade1f254c34282c451da6141515719446148ec1 | 1193 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/ui/skeleton.tsx | aa270b0d25580914cc21e02d46f98c33d96efc29 | 332 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/ui/state.tsx | a6809246793231904d24d264c5c5179115ccc1a1 | 1506 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/ui/switch.tsx | 8d55abfc5ed825d006906ba9a7f3a2fbb8f4be1f | 1781 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/widget/rate-form.tsx | 074ab15483ebe29987bbba9919ec71a57a723f4f | 6493 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/components/widget/widget-chat.tsx | 0b57228d7534e43057576626b652989d7f7a2afd | 17674 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/e2e/a11y.check.mjs | 64843fb12cb50640fd746db05257d8a8e10fc54c | 27069 | TEST_FIXTURE_AUDIT | no | no |
| web/e2e/agents.check.mjs | 3fba02f69420b1ef86f03bdaeca4e30ee4a82c95 | 21016 | TEST_FIXTURE_AUDIT | no | no |
| web/e2e/api.check.mjs | 60c32ed9b86e06bdd6a68f48baa66b6caf18b43c | 14988 | TEST_FIXTURE_AUDIT | no | no |
| web/e2e/calendar.check.mjs | 2093fa4f4b08a8cc6ca4fd9aa1db6bc8dba3f007 | 16983 | TEST_FIXTURE_AUDIT | no | no |
| web/e2e/clean-start.check.mjs | 237cf373e4ef581f2c17edeca9424bb2b2b59b8e | 8932 | TEST_FIXTURE_AUDIT | no | no |
| web/e2e/crm.check.mjs | 79391fe310deebc01ee65cdb47f7adba0c74c4c8 | 22436 | TEST_FIXTURE_AUDIT | no | no |
| web/e2e/dialogs.check.mjs | 9d2995de6b53f65a19848a8ec1665ff93044fce0 | 40871 | TEST_FIXTURE_AUDIT | no | no |
| web/e2e/documents.check.mjs | 997e517932baf662de884efe916b410d20769dcd | 18015 | TEST_FIXTURE_AUDIT | no | no |
| web/e2e/leads.check.mjs | 8ee1a16d1860a797579eba2404f15b07a3b13cea | 17912 | TEST_FIXTURE_AUDIT | no | no |
| web/e2e/lib/audit-fixture.mjs | 3bc133986979ceb786a7b6e554c807bc0a10041f | 5954 | TEST_FIXTURE_AUDIT | no | no |
| web/e2e/lib/contrast-probe.mjs | 74128dc60356cef58f399581b9ae535dcd02ccaa | 2534 | TEST_FIXTURE_AUDIT | no | no |
| web/e2e/lib/harness.mjs | 704d5a22505c4e4420583944c68f3fbd386eafc3 | 8494 | TEST_FIXTURE_AUDIT | no | no |
| web/e2e/onboarding-wizard.check.mjs | 2850cd1c423d30054b9b2d9682d92b75446b876d | 12365 | TEST_FIXTURE_AUDIT | no | no |
| web/e2e/ops.check.mjs | 752f7c640fed7ab5553e05bbc3fc2f71138961d5 | 28034 | TEST_FIXTURE_AUDIT | no | no |
| web/e2e/overview.check.mjs | 9f86baae3e6f49a2bf6103e8defc6707e75fbdf1 | 31674 | TEST_FIXTURE_AUDIT | no | no |
| web/e2e/security-r4.check.mjs | 9327369805ccb062bf8df7655dd06133ff20814c | 10931 | TEST_FIXTURE_AUDIT | no | no |
| web/e2e/security-r4b.check.mjs | 279768697b2cff20d8d84d96e0b45ebf5458d7e6 | 6276 | TEST_FIXTURE_AUDIT | no | no |
| web/e2e/security-r5.check.mjs | 03f470caaeb6068095e153e70b58b276e9424e20 | 11593 | TEST_FIXTURE_AUDIT | no | no |
| web/e2e/shell.check.mjs | 915abe01d7fe45b279822b76e734640d8289b1be | 46931 | TEST_FIXTURE_AUDIT | no | no |
| web/e2e/system.check.mjs | 90e878dcf5b7c157854aaef482b418dc87ec3641 | 138648 | TEST_FIXTURE_AUDIT | no | no |
| web/e2e/tasks.check.mjs | c2cfa8ee41d4bd186f40944319c39b5a08d3aee5 | 15454 | TEST_FIXTURE_AUDIT | no | no |
| web/e2e/training.check.mjs | e8eacb8306d0ba5a7592ba0233469ad8524ff2dd | 20061 | TEST_FIXTURE_AUDIT | no | no |
| web/eslint.config.mjs | 0c7f344a1e3a32c354c7fc6dff2f364aa1eac21b | 1580 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/instrumentation.ts | 3aba14406fe7a08034a39e366e08b5a30f07a1ef | 5942 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/agent-templates.ts | bce1e40c2240bbec563aa7dae1a392ff268025b6 | 8520 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/ai-client.ts | 903333403e8e9b01405ebeb3f0509ce18bf1f731 | 2854 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/api/error-catalog.ts | b7cb2f9be0ee7436f5fdf0900f6dd7b41e90fb5e | 1944 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/api/hooks.ts | fde1a9e374a83107e8abd8ddb9e073cef19944d4 | 80277 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/api/index.ts | 62ff58207434ea4ad30b62f7f138c64e262d2889 | 1733 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/api/local-adapter.ts | 928629e82d0550605933f23da31c528c9afadfee | 19942 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/api/rest-adapter.ts | 166ac3656ed8458d68107fb29d8af3fd6047c533 | 7980 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/api/routing-hooks.ts | 6c26e7938918be49bee117c4db24078fc6aca71f | 3237 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/api/teach-hooks.ts | 30fe3d275980271ddbd8bba9eec00dc2d40aaa49 | 2196 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/api/types.ts | fe4767aa321cc0bb024e69045b40c8556104cba9 | 6339 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/clock.ts | 582dcb33ea4682f4aec722a84946a192606c13fe | 1604 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/config.ts | 1d0ce18d92872e8821f3163f37ac7e999f2e23e6 | 979 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/constants.ts | 6e41b341611a1b1b96081551d99f169001dccd88 | 1454 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/crm/index.ts | 722843d0c88de0cac2df7ac5c892fb4ce277b7b1 | 19055 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/hooks/use-nav-indicators.ts | b2309a9bb71d0d741b91ba4f8c4183f601a97f40 | 3271 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/hooks/use-nav-layout.tsx | 786a17876498f68ae379b50c60176375de7779df | 9918 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/hooks/use-reduced-motion.ts | 85e2bc41f297338d9bf66142bb43671330b86576 | 568 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/i18n/ru.ts | 88111042dd506f1cacea29e133e635bc4cce458f | 4385 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/ics/validate.ts | 32db8fe0e27bc12f5a75e7426e6691d8bf5b3076 | 4942 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/importer/base.ts | c772e8226cfa743b9c6a41ce9bf1b77bfdc83928 | 1324 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/importer/csv.ts | 702495b8ff5133553ca2ac90065f0cce91e7a360 | 2232 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/importer/index.ts | 5224e744be26a193da8c8949f19d1b39a59d23c8 | 5572 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/importer/server-csv.ts | 509a7e3fdeed91460dfc6d517ae7d8e3e5c26199 | 1604 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/importer/server-xlsx.ts | 8ea664b314f6f1476ccb5b8d4466d59a39939949 | 1468 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/importer/xlsx.ts | 2c55e2639fa0882eb840f9fe6a01f498915c0ed2 | 7862 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/importer/xml.ts | 9ceb7bcd448c0196dd98a07908df4b9ff3b41d23 | 5964 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/integrations/adapters.ts | 5ecdd88f50e2a4813a8be180646cdf11174c5bd0 | 19498 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/integrations/import-map.ts | c9b49117661f9ff842eda5dc77f77653a4822c4b | 4901 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/integrations/managed.ts | dfee26f157f94d2672bf5a7a241674a82ca94c28 | 3180 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/integrations/types.ts | ff2cc3891a5755f522e1040c51746b2777d0d6fe | 75389 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/integrations/view-groups.ts | a7dc5907bcfc2ab90ebe523e6d852a1912b085b7 | 6359 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/local-pref.ts | 50ba7dee166029f360b6dc050dd1b40de175e4e1 | 2048 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/mock-data/reference.ts | adfb2a0201776f24af956be01627e2f7d9e791ad | 10449 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/mock-data/seed.ts | fe636f4613818ecb940711d495a8735bc14d8fb2 | 24636 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/nav-layout.ts | 3ea83ecae9f334c6d394771bd17a8fa63dbf3ccb | 9184 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/nav-redirects.ts | 7eb80351885ca564664f5be880b7f0279aeb0214 | 3350 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/nav.ts | 3a3713c41fd4de0ba82306ffc8d00c89dc8f09c6 | 5368 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/onboarding-wizard.ts | 5880320657e33076a566f8b982eb185e3203ac5a | 6808 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/pdf/certificate.ts | 91c17acdd770a8e50ba0b7e5cd001be340c87498 | 3491 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/pdf/documents.ts | 1dfc65af67a47e2a0aa9dff574a7157b9a91c0aa | 6945 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/pdf/pdf-font.ts | bccb73c68a23b9e1a51f5e48aceef8c260ac4c89 | 1100715 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/pdf/print.ts | 0e6eeed0a5d281993117a48b427f4c2c610bc953 | 1299 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/rate-limit.ts | 0b28faba08d25f08af759b1b14439bd7b25bab87 | 2612 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/schemas/index.ts | 1067df51cca00750555c6d870c68b8aeab7e563f | 35138 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/scripted-reply.ts | 5cc3c6d9567db98b632841860ee98f1ce89d4d42 | 2935 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/selectors/agents.ts | 222f98a51a6a2a5dc49c95cce45c037e5880b212 | 5909 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/selectors/ai-analytics.ts | 7fab3ee752654650f6963814a2b96f773158888f | 14565 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/selectors/analytics.ts | 68117851f4a1e2959c65be73d277b6db61f5e68e | 5495 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/selectors/calendar.ts | 65a1bf65130e2d18a2d56990fa6771bf9abad25f | 9127 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/selectors/crm.ts | a99bfb26f7b8ac1a717250856eedc4c6f3590b30 | 14282 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/selectors/csat.ts | 778af153dadae109354eb244b408b2e450ca2547 | 5302 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/selectors/dialogs.ts | a0541c8186fc76636d554598568ed68b81154357 | 4042 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/selectors/documents.ts | 5f70396a10474e2230edec2eda13e44c744fb3a9 | 6986 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/selectors/leads.ts | 8918e610626ec2ed01c36fdfc2019b6444947ef0 | 6094 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/selectors/nav-indicators.ts | 9fe0f909a481fe030ff4b4b46a88cc9c1f7d47e2 | 15638 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/selectors/overview.ts | e0db1239d7436796baabaea6fd7caf3c5ab2a321 | 6078 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/selectors/sales.ts | 10fb5c5014cfca782b8286c0c0e2320be8d2151f | 6379 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/selectors/storage.ts | 58c5ae494bef1eb3bb5a36070e8b893d9ba05c1b | 1484 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/selectors/system.ts | f23b4f9cabe0a221504246d45e9913ffc4e47300 | 10378 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/selectors/tasks.ts | 1df9f5a64b17eba20eedf916d798abcd3b88a28d | 4873 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/selectors/training.ts | f7cfc9ae699b07b3bbc623ea5fa62e6987003aad | 7643 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/selectors/unified-inbox.ts | 8d0f4bd4a4d31ad2d27c3366224e8de64a3e2971 | 10473 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/selectors/workflows.ts | 06f1c4f455528dade952bb57796c3ed4b8146564 | 2610 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/ai/doc-text.ts | 7e7ce54ebef5fb93f1290635698956085311ca58 | 5890 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/ai/gateway.ts | 20b83dae2458742619aff17933efe88f8c4e35ae | 28292 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/ai/knowledge.ts | c6e7bc6b8d9450097500d8ac2e5868e27bab9f54 | 6218 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/ai/production-guard.ts | 7ce798fe163bf048ba8b147b468b5ee2abf375d6 | 3676 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/ai/provider.ts | d3ff5fefae208add8abf7835f1ecaaf29b1b799f | 20085 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/ai/reply.ts | dc565ed081e487368221c790b6f993c310e01d10 | 38396 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/ai/training.ts | 8e04b5fcad3d3d1a057f71faee3434af3e932829 | 794 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/ai/web-search.ts | 74749294e2adea2c6dedd0023d41318de9be2122 | 8365 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/api-keys.ts | 28ad62d9e9205c4fa86416b50a6992d716bf0136 | 10151 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/audit-log.ts | 96ad02586400e0b7c381a7632256b13c831fe1d5 | 12611 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/auth.ts | d8a338365a9c86802b139f45c5f5344325196411 | 34678 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/auto-sync.ts | 9d19261dd7f18ff0b6923f5ce2c5fb68feee8bcf | 5077 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/avito/api.ts | a8e448b077841f6b67ccfe47f7effc03a16b9fd6 | 12426 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/avito/handle.ts | 5b3885626f169ab0fd9797e8334d5568e6987366 | 24284 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/avito/webhook-token.ts | 48fe278e7d6899cd5e64d8719e139b9964b42f3e | 4919 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/backup-codes.ts | 07102b087dfecfed62edbd4b07d77dc661655b4b | 4437 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/backups.ts | 60c21c9619c432194cfd7b9dada2f93d3cae959d | 11888 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/billing.ts | 7770ca77e3997ab181fa5605a12f732c3a1a1a79 | 6738 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/billing/qrcode.ts | d45fd7887d0c1b174451080be46ba21071ea4a44 | 18823 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/billing/settings.ts | 018548361334a7270ee7c27f67ad9d521953d5af | 1559 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/billing/usage.ts | d9025e0d74c4975b1b47b920900f9388f5fe1b1d | 12812 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/billing/yookassa.ts | ce05405685303dea1891a48cff1fbba3cf739c91 | 8254 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/booking.ts | 99ee0dde1219ecfa0c1605d1c979217b419fffc1 | 13162 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/bootstrap-guard.ts | c73532256846e1f7e052476c2e1b0a825166a920 | 1708 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/calendar/caldav.ts | f1e865d1de37a39f612da974cf84639d17bd53a2 | 10961 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/calendar/poller.ts | 35bafa18cc9d05eab7761b9bbd0dfb81b8a192d1 | 2038 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/calendar/reminders.ts | a63ddfacfad375b3f8040ef9d6e242f279edfce0 | 4483 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/calendar/sync.ts | 81ddbe154e97e6dceb61bac1b94e8c82f9db9dd1 | 5404 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/channel-status.ts | d4d0be3a77a3c2c3234ee78195b8006db6d76d0a | 6900 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/channels/types.ts | 7e94d7b43113be3b2ef8ebd839259cfcb35ed01e | 1903 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/crm-triggers.ts | 06d4f672a094443b7b951417823d4e5af979c6b8 | 10169 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/crypto.ts | c96cbe06bd07e7ea3376ff870ac6b8e7837e634f | 12831 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/csat.ts | 508caecfba68e716e7a7244546e303a655ff6b39 | 24423 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/events/bus.ts | f0e837757a8a6f471f82fb498af0863d65b51837 | 14869 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/events/due-checker.ts | 67b376cb7473d90aa91940cb082c3f42c1b0a124 | 5388 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/export/columns.ts | 676db59fbdf00ed90f20b66578a9624664419f51 | 4936 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/export/crc32.ts | 7479515e42cf7b6356b78942cc927378aa914fe3 | 828 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/export/csv.ts | a64e94331c421d4c4385f00e3404b8bd93bba713 | 2881 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/export/xlsx.ts | ee81caa3d798d74aeef986a132e1c4f8a273512d | 7365 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/hooks.ts | b46165b7bb0db3cca3313fb0b791fa283824b1fd | 6910 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/integrations.ts | b6fe859fb2a2dced4727ac4f0aaf62d0babe4f12 | 15734 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/mail/ai.ts | 00e67454d5ea8b5681b895c8606b99d59d259df9 | 9275 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/mail/channel.ts | 65f7bed4d284ab8bed42c6369349cfbdd9aea3d1 | 3053 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/mail/imap.ts | 428d4542f656aee58ade2fb44565f9ffd297ca2a | 11397 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/mail/ingest.ts | 6019520c5785ac69f976c72f5759f325f8006650 | 12336 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/mail/mime.ts | df095ab241d773ebacd01f8a9d357788645c5759 | 8466 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/mail/poller.ts | ef8441df982edac00364c380314665ef43eb2fe5 | 2516 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/messenger.ts | 115280a204f9d91f2c4ef2579e263439df280ec7 | 27823 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/notes.ts | aa84cf4d0776bd134da2511428047f6afb571375 | 777 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/notify/digest.ts | 3a8ec28d8b7ee6522888f51923e053e4f610fa07 | 10483 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/notify/index.ts | bcbfca05ff72975e642e178866d90f6e0e35fa2b | 4565 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/notify/smtp.ts | 26c4c6516bc1d9a77d32e943bb897473c280aa64 | 7545 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/oauth-amocrm.ts | c9c11b9cee92bf4e9dbd51c38bbbfc8459973d14 | 5868 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/outbound.ts | 5600214c6af0b80977ea16f5f0eeb7aecd7968ee | 5238 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/prefs.ts | 4d6c00ab6b08b22edcf17d004146223ecfa287d2 | 5873 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/production-config.ts | 34a248057bfbcd0c4bcd10f8862f5edef30d2bd8 | 3307 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/reports/report.ts | b501fa22d3d4af2fa5d721e26ed2bb875dce831f | 5805 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/routes.ts | 080e9c7536e57a0068ee1e87878dd88766760ea9 | 2352 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/routing.ts | a27c7026bb8b1ee59df358975e1eb87e67875752 | 5744 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/runs.ts | 82485c8c7c7d79d479e181c4a33714118b7d78ae | 1760 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/saas/ai-credit-contract.ts | cdc149454462b6f917716a6bdabe560c295d6fdd | 5764 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/saas/ai-credit-runtime.ts | 605e313e9a40e0fe6faadae339f597c7da6bebd9 | 18671 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/saas/ai-provider-usage-runtime.ts | e7ed5a0bc5dc3537071f05bc3a65cbb7f04b0403 | 4775 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/saas/billing-contract.ts | 3b4d3a83432f6ef004239d413e9374a69cebd9df | 3224 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/saas/commercial-runtime.ts | 7b95198bfc03c7fd9224a3d036c74e1027b1e73c | 29845 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/saas/entitlements.ts | 2d6fe99e70200e8bfb6eb75b0671d18993344641 | 4082 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/saas/permissions.ts | e9c171e243e3a34708c5d60f7c0ed0002c4ffd1f | 1450 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/saas/product-blocks-contract.ts | 9282a948f0d88d3594ead09aae29163eab82402c | 20182 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/saas/quota-runtime.ts | 09d828bc3ce44313a522c49b418e3bc8ce018650 | 6485 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/saas/route-integration-gate.ts | d53c508b8a5b58a2b8b139b83062657a43a558c6 | 766 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/saas/subscription-contract.ts | 85856519ab41a5a481be457f146dbc63bee8a2a3 | 1425 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/search/index.ts | c39e0b71323a9c270885c05c08acc8ad6796f6f6 | 16403 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/secrets.ts | bd64f275e8bd00c8e085faa0e2aadacd254abab9 | 34480 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/setup-token.ts | 0881d32c79f0c1e304c12f39c2590cfe2b39a208 | 4991 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/storage/attachments.ts | be7000aa37a2209fc0b3458622e2419f8a3c83d3 | 5824 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/storage/file-driver.ts | 36424f5308fd55762e188cc4f966fb68bf79cd10 | 4572 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/storage/index.ts | 2464d2533859b50194daa3e411ca92beefe5c338 | 1464 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/storage/pg-migrations.ts | 049b92785bfb51384ad6cdc0a996e04a8b4e568d | 73979 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/storage/postgres.ts | ff71b65d031b811bc6fd0fa22b68a64bc9f73457 | 26126 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/storage/shutdown.ts | f4305dca5da0afa4ccb78e73641fd41614246458 | 3188 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/storage/sqlite-driver.ts | d9d6c0314efcc9f7ffc6251a9188c027dc678600 | 6735 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/storage/types.ts | f56e48f2731361185b935cb94a37d43ef40b7b88 | 2974 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/store.ts | 5ea7b16a8a321bf9f3c0404da5ef8bd3ab1fa16c | 12443 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/tac/canonical.ts | 460112cbf24b784fad88ff90e1c53ba5deaedccc | 1471 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/tac/issuer.ts | 2f8722815b8ffb2527508e60887ed96e4d857eb9 | 1876 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/tac/keys.ts | 3a4337b503c40b499456f6494a4fd4ce6b2aa76e | 6344 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/tac/pool-hygiene.ts | 578fc75502cd1ef26052bfaacb7b1fccbb32bed7 | 595 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/telegram/ai.ts | 416e787195e0795bbdf79d289e51065d4166c8b1 | 10001 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/telegram/api.ts | a18c0527988feaeef8837f9a7f1a66207238cf22 | 10595 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/telegram/channel.ts | b82331bda1fe2da06c0a84ae99899748a28eb2d6 | 10399 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/telegram/handle.ts | 216fd0c0d9fb1df3d30d3ecf3475f40449d93de6 | 23111 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/telegram/ingest.ts | 6ece7f9510f32e33ea67c008dabc4c2a2f408152 | 6438 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/telegram/outbound.ts | fd6dcc20ffd91834869b22283f9c8e68092bc808 | 4346 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/telegram/poller.ts | 9969880d16be79278a8b8a832a333f4633c0a7fd | 2569 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/tenant-activation.ts | 227ec5b18199abc82ce817af58768e7802d0aec5 | 4460 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/tenant-context-store.ts | fd4a03b734b98baff7b197f433f8cdab1044c977 | 10554 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/tenant-context.ts | ca7f2d391646ae7d5e2efe0102a5950596791bbb | 3329 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/tenant-control-plane.ts | f833468665549a381153964f369ee07eef27bc7f | 13240 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/tenant-first-workspace.ts | 4aa8b8d158896a4973c878de1109993062b3d76a | 4271 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/tenant-registration.ts | 2f198a4da0f918750ddf99c50999a67a847e6668 | 4271 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/totp.ts | 51629e376b80592e32cea9ae76767c575958106e | 4778 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/tx/context.ts | e2ea1015ce860d837187d0710639e80dd6089b94 | 3214 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/tx/errors.ts | 87cb9302f23317834ca07246715b1acdd5ddb9da | 885 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/tx/pool.ts | 7084aa0b62014895e411464a64f8e2c520eed18d | 5817 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/tx/tm.ts | df1c8d3b00cdcac5071e212fb9fa9f3194ba8d9e | 11185 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/vk/api.ts | 9ecdaf254a9c6d94b940b617c5651abdf4be0e96 | 9403 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/vk/handle.ts | bbd1aea05fedc7fee9326b77ca1960967d7514a0 | 30692 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/webhook-sign.ts | dc01b04f60f1ea46cbd92ae7170163d06d959809 | 2629 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/widget.ts | a2781e6a81e5ad447185d62c84e70447c91b0b4b | 18000 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/workflows/index.ts | 457f9a69b9fe13e7231312b6cda4501110463376 | 9041 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/workflows/scheduler.ts | e7ab9ada46d74f9f5e87a6e59e1788d2249f4c38 | 3514 | WEB_PRODUCTION_CANDIDATE | no | yes |
| web/lib/server/workspaces/context.ts | d856f8a371e9a6a015b1a79efc7bc3c4e2d34307 | 5471 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/server/workspaces/index.ts | 2900aa5950febffd85cf27cac404b9066e630875 | 18841 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/stores/ui-store.tsx | befb850532455503455f5dfe5f9908c9766a9fa6 | 3249 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/stt/index.ts | e97486e43862bd2755949bd8b50d64ac51b4d087 | 12313 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/types.ts | f5296e8fc5c3345a987cf8a1c57d2cdbfad79037 | 1819 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/utils.ts | b500fb167fdaa78785feb0ff03b51f8a182a44ae | 177 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/wip.ts | e8916c8db67f141ded84701132f7b504d4685413 | 9484 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/lib/workspace-selection.ts | b00042332416c7ba9675ab8097ac6142e4684307 | 850 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/middleware.ts | 99d0ee0fa51e3f639d8e5b53e0db433a0339791d | 9750 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/next.config.ts | 8424b9060d6007a2006d90356e0396d11c9f8c88 | 1288 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/postcss.config.mjs | d062fcdae9dd9b353832f04e63a83de020ec4fbe | 83 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/public/widget.js | c163b2b5d0248a039de2d0b96da7417d3f4f12db | 3595 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/ai-naming.mjs | 647e717ed1c03b45a52b2be1db0424972cf54f4d | 1172 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/audit-geometry.mjs | 85eed448e4df47fe96d9d4b3f4eec1114002a0e4 | 7850 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/audit-phases.mjs | 18b09a7df97e681cfe226a9c07a522633ab823b3 | 52234 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/audit-screens.mjs | 7e56b583bbcbce56389317846bbaa7cdde855170 | 28334 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/check-fonts.mjs | d3047ff5cbab4da4d9978daa1187705281bbfdfe | 3878 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/check-hardcoded-colors.mjs | 8b4599590e6999f803b697577ebe84ae0e47dd7d | 5705 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/demo-naming.mjs | 1a7b059cf192d1a3800236374b918627fd51462d | 1252 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/eval-ai.mjs | 4968836366060a5fefeae99d3c0e364f72381768 | 27118 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/gen-seed.mjs | 3a68d23577740dd1e9115613c6f20b32f6c13a6c | 9254 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/grant-platform-operator.mjs | 90232dea5e460d07a6da1ff5a0ebbc1f1183f2f8 | 5463 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/issue-commercial-owner-approval.mjs | 5f44b7ebe430ab3723bb8ba1f977a7ce6aea537a | 6048 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/probe-beta.mjs | c222928b147bf9a977cbe6de81bdadabe945ea89 | 2203 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/probe-billing-overflow.mjs | 6f258ec26900ca4e351cd8c3be36f6b0938d5339 | 4924 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/probe-helpers.mjs | 1d14c39e9b7d1bac867bdb2182d3c03a12a8172d | 66 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/probe-overflow2.mjs | 0fdfa7a97c045be1b115e735152b6f658d762f7c | 3724 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/probe-settings.mjs | 5b6fb64735fc7e05bcbe5606a2ac575b35c1d563 | 1705 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/reset-admin-password.mjs | 32a14ebd72e82215b82124735398a2dce4594e00 | 11458 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/shot-pay.mjs | 373033e87ce515add989151f2a950d31d65e8bac | 2586 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/shot-stage10.mjs | 7aef62b74a08cb1a3af52509258d9c7a201aa33f | 4026 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/shot-stage11.mjs | 4d5d215ac9cd719341b9c15de75b0e4e9b6f478f | 5628 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/shot-stage12.mjs | dac8a2ad750a734cc2a5dc2fb53224cca428a74a | 8418 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/shot-stage13.mjs | c479f877f6138574e4a7be12942454bd4971102a | 8328 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/tac-establish.integration.mjs | 28a4d6d1cc390e87b35c081833acbe27ddecda0b | 3487 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/tenant-mapping-analyzer.mjs | ed108c0f2840374e588533629be4b88e9ab45e31 | 16016 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/ui-audit-fixture.mjs | ea14dc7e6b0ba1d92053af8cd9d26bf72b411a06 | 7568 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/verify-events-bus.mjs | c215618458874c17bb95236b252d465d27c88fe3 | 1993 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/verify-integrations-tabs.mjs | adc259b88b927a6a7c350c27cd5332284ba721bd | 6502 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/scripts/verify-review.mjs | 567cc208114b4f53eccdbab85b12013d933b824e | 6455 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/styles/print-form.ts | 9d6284c8b9f5636f4935d584cad374afbf1296f7 | 4772 | WEB_PRODUCTION_CANDIDATE | no | no |
| web/tests/agent-knowledge.test.ts | 7e1fcd40c0d76e194b15a347061e0f5624c920dd | 12608 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/agent-routing.test.ts | 380406b04147e2a43e65243818b6c840e4df7f39 | 18213 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/agent-templates.test.ts | 9d4e38caf9b610f7033e57d886b6aef8efa943d5 | 5579 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/agent-training.test.ts | 3bea535d4101e74626fe4b65dd8ac84fa18baf6c | 8039 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/agent-web-search.test.ts | 5fad88e2d54642f1e96943568cf15e1b7f532078 | 15708 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/agents.test.ts | bc9fe78251226cdddf8a71a15ae9d8e5cfd7b493 | 8790 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/ai-assistant-execution-security.test.ts | 28ae9a17dbe315989849cc94fc18528189702631 | 17816 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/ai-production.test.ts | aed8f3ea52c70bab5df574fb3db85eeb73b4b802 | 28459 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/ai-reply-security.test.ts | d9373a48377863805adc8c66f49b8790adc5bef8 | 482 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/ai.test.ts | 54085217495e5c11bd3c0699ddd2976945af6c02 | 13344 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/analytics-ai.test.ts | 32aaa0c0d53ec0af90a514006b0c0023f6d9690d | 16031 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/analytics.test.ts | 359cd2af28b76b8de4a7f7be39bf5b6f16bfceab | 6833 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/api-error-catalog.test.ts | 12959377b6408694e9592a4a4a074a8c4cd39853 | 2022 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/api-routes.test.ts | fdd6907172fc3bca160a6ec2b9747bbf93d3491f | 15287 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/api-v1.test.ts | db1cb02fb3c7a9ff2e40e44a28cc0fbdadb6b707 | 13468 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/api.test.ts | 65392fab06be912aa00b64ab178ab807996dd65e | 8749 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/audit-log.test.ts | 946a579598f912ab97737eb35a2f0e6d1356963e | 18629 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/auth.test.ts | 335781c6a1267135ffb56487761edf264df6cfa4 | 22483 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/auto-sync.test.ts | 4c8e8a39b9a7f2cf6a8dcab9c41799ef44071966 | 6188 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/avito-channel.test.ts | ab60bdb533196da30147a0c6f96542517a0a0711 | 31303 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/avito-webhook-auth.test.ts | fcda519e6ee30869336dcd7ac2c5b6934acbaa28 | 18985 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/backup-codes.test.ts | 98f44c2c2fcb3ebd000a21409eb666e73f2cc725 | 6560 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/backup-drill.test.ts | 7fe311658c8a096aeb23e5b0f6666f01bfa06683 | 6135 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/billing-usage.test.ts | f9847f93e8a4bb429b110961134f95feb603f982 | 11004 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/billing.test.ts | d0eefa596bfd4781dd98795d172c3186902889a8 | 15220 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/booking.test.ts | 638242ca0946946007979658bcb9a27cb60ca474 | 18948 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/caldav.test.ts | d5e1e4696e28512f6877689721e099ebbedc67b4 | 21044 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/calendar.test.ts | 6766d9c958dbdb7ebc7fefd8513dc26095679f9e | 10803 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/clean-start.test.ts | b1293102092773b776caad2894e63524fa537021 | 5823 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/clock-config-store.test.ts | e0042a25558e5323a0086ac3d5143fe137ac062a | 3776 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/crm-gateway.test.ts | c1624215582c1c3b38a3502f41ad3b72b9c168e0 | 23152 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/crm.test.ts | 8ba0a01de05392c1788ef1f1a6491c2052473555 | 12267 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/crypto.test.ts | 7f7eda30f6aa0ff4168943462152f4099ca5810c | 6430 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/csat.test.ts | eea361dac2eff692442a54262f90e9d576e06d28 | 25075 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/dialogs.test.ts | 472dd3c8787198a012fe7b1b9458c1cfc1927600 | 5906 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/documents.test.ts | f35d51ffbfb187eb38a1f346c80e26490f9530fa | 7518 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/events.test.ts | c30d336afb8a9ec3622330abb491a90391b1e854 | 20769 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/export.test.ts | 52aafe679407744d90e5e92dd2809a0807e09a54 | 15814 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/helpers.ts | 4c127eb0dd6c4986c13ff57614d54a65a4002ff9 | 2678 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/helpers/platform-operator-grants.ts | f28f248bded39d34ee1e6b270dcb7962a4ee3f56 | 672 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/helpers/public-route-tenant-fixture.ts | 8804341902291726e34ab1d920ced67875921c8e | 2391 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/honesty-r4.test.ts | 68048cf60364123a3ba02c83ebdee64a8f41e6cf | 11679 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/hooks.test.ts | f54158d3b4dd1f479a1f5bd7c27cf5d3c4c35cde | 7541 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/importer.test.ts | 5ecd4f38686263dad7b4f88bedbdaf3bb5202569 | 10142 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/integrations-view-groups.test.ts | 6974668749ad616016dfaba7eb9ad4f6b37de98a | 5671 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/integrations.test.ts | fe831f26e6bf23b414eac5f0ca628d9b5263a121 | 36868 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/leads.test.ts | 253874eb4f854b4bc51b6b32be0c9ab8390cfa6b | 5549 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/lib/xlsx-build.mjs | e19ab1756f3408d5b3ab00125a1a8059aa662ad0 | 4346 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/local-pref.test.ts | 072187cfd88f69ff4782e9f1314658f57b18643c | 4260 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/mail.test.ts | 70187fa6b3de5080414c261b1fa447e40903d00a | 21001 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/messenger-adapter.test.ts | 4f4822adf60b3b6c020bb25de1f1cc966dcf1422 | 24862 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/mock-dates.test.ts | c7189a6e7a8a6c9a5ffa4cbf5f295fcd964db716 | 2270 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/multimodal-attachments.test.ts | c71de037fa5804d7bc31930f87051a8f1a6b4662 | 20338 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/multimodal.test.ts | 71a88449930873f489560e8f9b0adb2f59005fab | 8691 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/nav-layout.test.ts | ac6998b4d1e364f15f4f4d2317fcb544f25c8137 | 10427 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/nav-redirects.test.ts | 5f05f483c1b2bc7d0462b665c2a335b42409581e | 3312 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/nav.test.ts | f566d804ca5f9a7c6708ab572a49ba9578564cc7 | 3328 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/notes-digest.test.ts | ca09401aeeb55977dd4a1d982ec95be1ba486b02 | 17380 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/notifications.test.ts | 5e810b41516aa714b9b277e4821eef23a5d6640f | 15282 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/onboarding-wizard.test.ts | 8a19e368d51b9873111fc77449a7d8ecf5d3d322 | 12947 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/ops-api.test.ts | 407cee109ab80b75fe196fb69312615443eed2d7 | 5573 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/outbound.test.ts | b9ef85c1f6020b358b0349206817545fde436761 | 7338 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/overview-selectors.test.ts | 7fd6caa8dd1ea651e7fa3f7ef33839cec838194c | 3797 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/pay-token.test.ts | 9d713d4c522b91daf7c36b91d6664d0667b002e2 | 3895 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/platform-operator-grants.test.ts | 9bb26ffc5286dcf8c2a6b6b58b8ba0f65908b7c7 | 885 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/platform-pending-tenants.route.test.ts | 9725c65cb7c407598a8d22d697e6711f5d752003 | 2328 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/platform-support-incidents-api.test.ts | 32ed456460100e8b302da145a0e5a7ef9aab7ca3 | 5402 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/postgres-blob-gc.test.ts | af581dfbdd07efaa40745adbc3b2d3b4a9d56e31 | 21240 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/postgres-migrations-concurrency.test.ts | 2bca71bac54299a0a66855ad18f00eb0e24a9198 | 3535 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/postgres-reliability.test.ts | dff293337882566d2aba820fad356ffaaa3a1afe | 13005 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/postgres-tenancy.test.ts | dcbe4eb890998a30f59a2397317c7a92eb46e6b8 | 73435 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/production-config.test.ts | 8555b427eb5bebe7af13507998dc3dd68be859c2 | 6084 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/profile-and-billing.test.ts | f19a3e7ed166ef3a66399b71f47552c97d2a79f2 | 33298 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/prompt-defense.test.ts | 9cb41744222e347a65e9a1f9aee8fe7296bb7d1b | 15915 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/qrcode.test.ts | 0d9c507595c4a9d061e9abf0ab021d65614a72b9 | 3215 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/r5-block1.test.ts | 7bb7395cb936a342133a8068bfd3d016a14b3c15 | 8732 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/r5-block4.test.ts | 61c12b299c21117b56333d57343b271906efef11 | 3047 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/r6-block1.test.ts | 1068047338cc1d8e71d68dd098bad5328d7aebd2 | 17478 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/r6-block2.test.ts | 6f4937afbad881f585db0b3c828610b28dd38867 | 5923 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/r6-block3.test.ts | 1530e65b4ca960d0fa6f46d41da3b2c3b781f0b4 | 6381 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/r6-block4.test.ts | e2177da1c593e6b20e50cb11f0d28630eadf7051 | 6155 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/rate-limit-hardening.test.ts | 9503bd123fcd8d65334dbf5ce6df148c478157d6 | 4867 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/rate-limit.test.ts | d7e385998545f1fd443db0aad60e0a534543412e | 2406 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/rest-adapter.test.ts | 2083343c3451861592217fcae61838c49a201252 | 8370 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/saas-ai-credit-runtime-postgres.integration.test.ts | 17fa82ea8725065ba67cf220d2b11b5e915a58da | 12306 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/saas-ai-credit-runtime.test.ts | 2bc462b56b0a989afc9f4a336ccb287843303b34 | 14846 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/saas-ai-provider-usage-runtime.test.ts | 6d19a975d90ce10efb3ae0d29dadde2fd80f4d13 | 4274 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/saas-billing-contract.test.ts | 3e7055c4540648999f96db7778b6917863a86407 | 1288 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/saas-commercial-runtime-postgres.integration.test.ts | 75dcc8a46eb3a198389c00d4968eb0232718aa6f | 16897 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/saas-entitlements.test.ts | dfe2a9445c1f8e986f6f4f0cb62e56dedf9c740c | 2524 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/saas-foundation-contracts.test.ts | 694f1540e231b098d7cfeb5fdf8d8c7c3acd7bc7 | 9839 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/saas-foundation-postgres.integration.test.ts | 060aa5241fce59569d53a2562c53f3e1824bb1d1 | 21352 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/saas-product-blocks-ai-route.test.ts | 0e18e16312c1afa3d51d5e27b0b65774581ba855 | 5450 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/saas-product-blocks-commercial-route.test.ts | 682ab5c47fd75a4c82a6c9137531d9846135f92f | 12660 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/saas-product-blocks-contract.test.ts | c1e3e5f4cea4fee2ba399a582e62b19cf8fddf3c | 11514 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/saas-product-blocks-onboarding-route.test.ts | 91fea72e7537e8af9e031d93abd8b19b9946c7f4 | 4602 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/saas-product-blocks-support-route.test.ts | 4c9680995a2c3e4a3de30d877000d023ebb5bb0b | 3969 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/saas-subscription-contract.test.ts | 7bd2b266e6b49d0c37c978a62a577d71174e171b | 1895 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/schemas.test.ts | 249979f0391079c865092eda356f115e8b3c18de | 10037 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/search.test.ts | 1e0455daa54fcaab687a90507027acf60517fded | 14475 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/secrets-crypto.test.ts | 016eb53c95a318d03bdcb47e2393a214d89f9fab | 25508 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/security-fail-closed.test.ts | 011466febd530a8195e030813afcfc02d14fbe32 | 12647 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/security-r4a.test.ts | b4a3962645d2f9f680f8b697198e5dff3348ad7b | 12811 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/security.test.ts | cd66ac9a000e642b4f3da13df94ef0493bf01dd9 | 14364 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/storage-drivers.test.ts | 3b8ee09b128490793d048c70765339150d99b976 | 9525 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/stt.test.ts | d3a5d9f09df0b98a8414302e2297e39c9884226b | 22610 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/system.test.ts | e2314e796b822897234121ad8994c72c40df34b3 | 12036 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tac-canonical.test.ts | d74b475bae3d9a8bd016415d01e341ce384df18c | 1865 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tac-expiry-clock-skew.test.ts | 845e78410c02c412f9860a2209b2591efd16d5b5 | 771 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tac-keys.test.ts | 1e4f1f4295c15f808746cf8c665a48cb3bb5dc08 | 8604 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tac-pool-hygiene.test.ts | c61b1455f235af3152856901022fbd2a1eeeeafd | 993 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tac-sql-byte-contract.test.ts | caedb116a91149c0fdf68cd9aa8dba09f97312c5 | 1436 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tasks.test.ts | 2e3d9c5e49236ee282031ef4a51028d6bb87140a | 3858 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/telegram-production.test.ts | 04c47d0393c77949e2eed64251d2ef98d47355e8 | 30546 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/telegram.test.ts | 5ed15bb240c7e9079287527f263bf6e4142fb458 | 29848 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tenant-activation.test.ts | 2154db9b590533460e72613a146a9fdff60b1443 | 6075 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tenant-authorization-guard.test.ts | e3be6606504c8a82767235bebc7efd3385376b5c | 7208 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tenant-context.test.ts | 5b083e5e6ef32fb2771c8a9d795402930099b718 | 3907 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tenant-control-plane.test.ts | a8cb29d922c1074a3c997e9548c2f06b136ce171 | 7774 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tenant-first-workspace-route.test.ts | 0e6af4321749e1c85fbb4db88ac9eafe6a0f18c1 | 5282 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tenant-first-workspace.test.ts | 6a43d8eee6de8b8d7c40f9ab9f2fb26a869a3ea9 | 3757 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tenant-lifecycle-postgres.integration.test.ts | f90970f204d2031fba2f9f98f1d892255883370c | 13256 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tenant-lifecycle-projection.test.ts | 7f3c57bd31611edcda2c4023d2fbdd75f4db34f1 | 6933 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tenant-mapping-analyzer.test.ts | 47f7b523d9032fd9ae445727343a8b36bb892bea | 6361 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tenant-registration.test.ts | 6f0db05aa8953017cd2f0de315dd75ee217b5fb1 | 3208 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tenant-route-guard-inventory.test.ts | 5480887fb05c04daaf98c1a26067cc7d89b6a193 | 9970 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tenant-workspace-discovery.test.ts | b8f58e1589ae8be4ffc872aa8e165ffa4bcb44cd | 2222 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tenant-workspaces-route.test.ts | f8dab4571c15cb260b59dff21b6d077ac723eae5 | 2145 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tokens.test.ts | 6c7aab3e0bb242fb31714025c7961f05d321eb71 | 12308 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/training.test.ts | fd643dcd83f2642941d27d5dfbcfd24eccc89a93 | 10189 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tx-context.test.ts | 2b7daf9a88a632b8218cde5574d45b594a956249 | 2396 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/tx-pool-gate.test.ts | 900af02eca888ba822f6e23a79598c7fb2525953 | 1172 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/txcore-postgres.integration.test.ts | 0d22242e00bd6a56483347cc495183b706374e1d | 42314 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/ui-audit-fixture-safety.test.mjs | 8031d2a6cf5eb7df902e76f9d0044b3ac74b6b72 | 3396 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/unified-inbox.test.ts | bd262a6da14190a9680ca06e35b6e16d5060595a | 7322 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/user-prefs.test.ts | 326356172d5e47b3fedd97ebb5d28b338afde875 | 9429 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/vk-channel.test.ts | 95794af1468d4f2ae262d6c47fecd51f42ce3e82 | 28752 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/web-widget.test.ts | 5ad0f8c8164654ff0b8f1fa9c94e3ae45bf989ad | 17670 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/webhook-signature.test.ts | c0205ce0c19c49699b7ce06573687c530bb1f05f | 7671 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/wip.test.ts | 01929c3f84e31d74d4e79d3a09bab3519204ac4d | 4666 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/workflows.test.ts | 0afa21438cad00ee71456d439ab053702a5efeca | 13740 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/workspace-context.test.ts | 501e483ae691187e7e1b639d6eba19f2c4e34945 | 1988 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/workspace-selection.test.ts | 263b059281fd0651e365338193e5552e1bb2012f | 1113 | TEST_FIXTURE_AUDIT | no | no |
| web/tests/workspaces-lifecycle.route.test.ts | d9b48ad9fad6dde936e8ebc4942ced9b02c7a12a | 2562 | TEST_FIXTURE_AUDIT | no | no |
| web/vitest.config.ts | 03b92e2eeb8e47ddddf0fb6871f1be0f3d466521 | 628 | WEB_PRODUCTION_CANDIDATE | no | no |

## 5. Toolchain and integrity

| File | Blob SHA | Bytes |
|---|---|---:|
| web/package.json | c8b4a167832eb2997523bd6a143d839339e34546 | 3896 |
| web/package-lock.json | 201b2c324c2e2ae476bfd38f3905624b8c9c5303 | 343415 |
| web/tsconfig.json | b146f9d66207f03c0c7f4715ecd97fc28747456c | 642 |

Confirmed:
- Node engine in web/package.json: >=22.12
- TypeScript declaration: ^5.6.0
- Lockfile version: 3
- Resolved TypeScript: 5.9.3
- Tarball: https://registry.npmjs.org/typescript/-/typescript-5.9.3.tgz
- Integrity: sha512-jl1vZzPDinLr9eUt3J/t7V6FgNEw9QjvBPdysz9KfQDD41fQrC2Y4vKQdiaUpFT4bXlb1RHhLpp8wtm6M5TgSw==
- TypeScript package Node engine: >=14.17

Required compiler is exactly 5.9.3. Global 5.8.3 is not a substitute.

Only tracked tsconfig: web/tsconfig.json, blob b146f9d66207f03c0c7f4715ecd97fc28747456c. Options: target ES2022; strict=true; noEmit=true; module=esnext; moduleResolution=bundler; resolveJsonModule=true; isolatedModules=true; jsx=preserve; incremental=true; Next plugin; alias @/* -> ./*. Include next-env.d.ts, **/*.ts, **/*.tsx, .next/types/**/*.ts; exclude node_modules and e2e. No tracked web/next-env.d.ts or web/.next/types/** found. Do not run build to generate them.

Runner integrity checklist:
1. HEAD equals bf9391cc7f2c772fd0f2587098a0793fb3f18394; HEAD tree equals 5585c9596f51597b047af49802cb4f1acf141cc6.
2. Clean checkout; source read-only; git status --porcelain empty.
3. Verify every path/blob against manifest and calculate raw SHA-256 after materialization.
4. Verify archive/bundle SHA-256 separately from Git object IDs.
5. Verify package-lock blob 201b2c324c2e2ae476bfd38f3905624b8c9c5303, TypeScript 5.9.3 and lockfile integrity.
6. Verify complete offline dependency cache; no network fallback or lifecycle scripts.
7. Node >=22.12; record exact runtime.
8. Keep scanner/dependencies/output outside source tree; before/after hashes identical.
9. No secrets, DB URLs, customer data or production connections.

## 6. Portable AST pipeline

Suggested ephemeral layout:

    /runner/source       # exact SHA, read-only
    /runner/dependencies # lockfile-matched offline dependency cache
    /runner/scanner      # external temporary scanner
    /runner/output       # CSV/JSON/report/SHA256SUMS
    /runner/evidence     # command/version logs, no source copy

Compiler sequence:
1. Load verified TypeScript package; assert ts.version === 5.9.3.
2. ts.readConfigFile(web/tsconfig.json).
3. ts.parseJsonConfigFileContent; enumerate references/extends.
4. ts.createProgram(rootNames, options).
5. program.getTypeChecker().
6. ts.getPreEmitDiagnostics(program), classify config/syntax/semantic/module-resolution.
7. Traverse all relevant source files; report included/excluded files and reasons. Do not silently drop web/tests/** if tsconfig includes them.
8. Resolve imports, exports, aliases, barrels and symbols with TypeChecker.
9. Extract direct Store getter/method and raw DB/driver callsites.
10. Build interprocedural graph: wrappers, helpers, DI, callbacks, promises, dynamic imports, timers/workers.
11. Preserve every unresolved edge and reason; unresolved != absent.
12. Trace route → guard/auth → Tenant/Workspace validation → awaited handler/service → Store/driver → namespace/filter.
13. Trace each worker/job/retry with validated Tenant envelope and fresh context.
14. Detect missing-context/default fallbacks, privileged control-plane bypass and raw-driver escape.
15. Emit machine-readable results outside checkout; no source content or secrets in exports.

### Required artifacts/schema

| Artifact | Required fields |
|---|---|
| source-inventory.csv | path, blob_sha, raw_sha256, project, category, included, exclusion_reason, diagnostics |
| store-callsites.csv | callsite_id, path, line, column, caller_symbol, callee_symbol, call_kind, context_kind, tenant_predicate |
| raw-driver-callsites.csv | path, line, caller_symbol, driver_symbol, SQL_kind, tenant_filter, capability, confidence |
| call-edges.json | from_symbol, to_symbol, edge_kind, resolution, source_path, line, unresolved_reason |
| entrypoint-reachability.json | entrypoint, route_kind, auth_guard, tenant_source, workspace_source, context_scope, reachable_store_calls |
| worker-coverage.csv | worker_entry, trigger, tenant_envelope, context_init, retry_scope, reachable_store_calls |
| default-fallbacks.csv | path, line, fallback_symbol, trigger_condition, tenant_reachable, classification |
| diagnostics.json | config, compiler_version, program_count, roots, parsed_files, diagnostics, unresolved_imports |
| coverage.json | candidate_counts, parsed_counts, excluded_counts, route_coverage, worker_coverage, unresolved_edges, residual_gaps |
| summary.md | exact SHA/tree, toolchain, methodology, counts, findings, limitations, stop reasons |
| SHA256SUMS | hashes of exported artifacts |

Each finding requires exact main/tree SHA, path/blob/raw hash, line/column, symbol, resolved/unresolved call chain, entrypoint trust class, Tenant/Workspace source and validation, ALS lifecycle, Store namespace/predicate, confidence, reviewer disposition and artifact hash.

## 7. Tenant boundary and coverage model

Route-to-service-to-store matrix records route/method, auth mechanism, Tenant/Workspace source, membership/role/generation checks, awaited scope, nested calls, Store/driver access, namespace/predicate and deny cases (missing/stale/revoked/mismatched/spoofed).

Worker-to-service-to-store matrix records trigger/envelope, Tenant/Workspace revalidation, context per job/retry, empty/default legacy behavior, callbacks/transactions, raw driver and Store reachability, idempotency and failure handling.

ALS/module identity checks include all resolved imports, alias-vs-relative paths, barrels, dynamic imports, constructor sites and module identity. TypeChecker evidence does not prove production bundle singleton identity; that requires separate runtime/build approval. AST alone cannot prove runtime async propagation.

Coverage gate: every source candidate classified; every Store call has owner or unresolved status; every route/worker traced or residual gap documented; dynamic dispatch/callback/DI edges listed; all default fallbacks/raw driver calls dispositioned; counts reconcile; independent second run deterministic. Any unresolved high-risk Tenant→Store edge blocks completeness.

## 8. Runner resource package

Mandatory:
- Existing owner-controlled ephemeral Linux runner; do not create one in this task.
- Read-only Git bundle/archive exact commit bf9391cc7f2c772fd0f2587098a0793fb3f18394, tree 5585c9596f51597b047af49802cb4f1acf141cc6.
- Offline dependency cache for complete web lockfile, including TypeScript 5.9.3 and integrity metadata.
- Node >=22.12.
- Node execution with network disabled after provisioning.
- Read-only source mount; scratch output outside checkout.
- No secrets, DB credentials, production endpoints, customer data or shared developer home.

Optional: extra CPU/RAM/disk, read-only Git mirror, pre-mounted package cache and allowlisted artifact channel. **Minimum CPU/RAM/disk UNKNOWN**; no measured workload exists, so do not invent sizing.

Network: provisioning may use only read-only public GitHub/npm if offline package unavailable; analysis phase network disabled. Permissions: read-only Contents/Metadata only if token unavoidable. No Actions write, admin, secrets, Contents write, DB, production or deployment scope.

Retention proposal: destroy runner, attached disks, package cache and temporary source no later than 24 hours after successful artifact export; this is a proposal, not existing policy. Owner may approve a bounded extension for independent review. Export only allowlisted metadata/callsite references/diagnostics/hashes, not source content. Destroy immediately on isolation breach, secret exposure, unexpected egress or source mutation.

## 9. Execution runbook and stop conditions

Preflight: verify runner isolation/expiry; no secrets/data; source archive checksum; detached HEAD/tree; clean/read-only source; all paths/blob IDs; raw SHA-256; offline dependencies; TypeScript version/integrity; Node version; tsconfig/generated types; output outside checkout; before-scan hashes.

Run: execute external scanner; retain command/stdout/stderr/exit code/time; reconcile Program roots/parsed files and manifest; reconcile callsite counts; review unresolved symbols/imports/dynamic/callback/DI; manually review representative cookie route, API v1, public resource, worker, Store, raw driver and fallback; confirm line references; second clean run; compare normalized outputs; verify source unchanged; export allowlisted artifacts + SHA256SUMS.

Stop immediately on SHA/blob mismatch, wrong TS version/integrity, missing dependencies invalidating completeness, mutable source, source write, credentials/customer data/DB access, unexpected network, source/secret leakage, scanner failure or unresolved critical path preventing safe conclusion.

SaaS admission still requires separately approved systemic fix and independent HTTP + PostgreSQL acceptance proving cross-tenant CRUD/list/search/notifications/API v1 denial and physical separation on exact SHA. AST success alone is not release acceptance.

## 10. Owner request: resource, access, approval

**Resource:** provide access to one existing owner-controlled ephemeral Linux runner with detached read-only source snapshot exact main@bf9391cc7f2c772fd0f2587098a0793fb3f18394, full offline dependency cache matching web/package-lock.json, Node >=22.12, TypeScript 5.9.3, source read-only, output scratch external, network disabled during analysis. CORE is not asking to create a runner/Codespace.

**Access:** identify runner operator, temporary session mechanism, artifact export channel and confirmation source remains owner-controlled. If token required, short-lived read-only Contents/Metadata only.

**Approval:** existing read-only AST approval applies to this exact main SHA. Separate approval remains required for build/tests/CI/workflows, Next or HTTP runtime, PostgreSQL/SQL/DDL/fixtures/migrations, infrastructure/settings, branches/PRs, merge/deploy.

Questions that change runner design:
1. Is an owner-controlled ephemeral Linux runner already available, and where?
2. Can owner provide exact-SHA Git bundle/archive and full offline cache, or must provisioning fetch from public GitHub/npm?
3. Must source remain entirely in owner's infrastructure, with only metadata outputs exported?
4. Is 24-hour post-export destruction acceptable, or is a bounded independent-review extension required?

No CPU/RAM/disk decision required until pilot measures actual resource use.

## 11. Findings and residual risk

| Finding | Status |
|---|---|
| AUDIT-008 cookie-session Tenant boundary | OPEN / CRITICAL / NOT VERIFIED |
| AUDIT-009 API v1 Tenant boundary | OPEN / HIGH / NOT VERIFIED |
| Store default fallback inventory | UNKNOWN / NOT MEASURED |
| Raw Store/driver callsites | UNKNOWN / NOT MEASURED |
| Full route/service/worker graph | NOT RUN |
| Production ALS module identity | NOT PROVEN |
| Tenant Isolation | NOT VERIFIED |
| SaaS customer-data admission | **NO-GO** |

Historical run-003 is evidence on an earlier source baseline, not a fresh runtime run on main@bf9391cc7f2c772fd0f2587098a0793fb3f18394. Current result is metadata manifest only.

## 12. Evidence index

| ID | Object | SHA | Purpose |
|---|---|---|---|
| E-001 | main commit | bf9391cc7f2c772fd0f2587098a0793fb3f18394 | Source baseline |
| E-002 | main tree | 5585c9596f51597b047af49802cb4f1acf141cc6 | Full path/blob manifest |
| E-003 | portable prompt | 24c5417504fea5f9096fd4bf2c3d3c5d4f48abcd | 110-stage scope |
| E-004 | mandatory gate | b872bab3afa06cd98193555fa3cc21599ae778cf | Scope restrictions |
| E-005 | web/package.json | c8b4a167832eb2997523bd6a143d839339e34546 | Node/TS declaration |
| E-006 | web/package-lock.json | 201b2c324c2e2ae476bfd38f3905624b8c9c5303 | Pinned compiler/integrity |
| E-007 | web/tsconfig.json | b146f9d66207f03c0c7f4715ecd97fc28747456c | Compiler config |
| E-008 | prior readiness handoff | d92e42e986e8620d91e8909980e4348eee1d7db5 | Environment blocker evidence |
| E-009 | web/lib/server/auth.ts | d8a338365a9c86802b139f45c5f5344325196411 | Source-review anchor |
| E-010 | web/lib/server/api-keys.ts | 28ad62d9e9205c4fa86416b50a6992d716bf0136 | Source-review anchor |
| E-011 | web/lib/server/store.ts | 5ea7b16a8a321bf9f3c0404da5ef8bd3ab1fa16c | Source-review anchor |
| E-012 | web/lib/server/workspaces/context.ts | d856f8a371e9a6a015b1a79efc7bc3c4e2d34307 | Source-review anchor |

Sample manifest record:
    {"path":"web/lib/server/store.ts","git_blob_sha":"5ea7b16a8a321bf9f3c0404da5ef8bd3ab1fa16c","bytes":12443,"class":"WEB_PRODUCTION_CANDIDATE","raw_sha256":"NOT COMPUTED — bytes not materialized"}

Sample unresolved edge:
    {"from_symbol":"UNKNOWN","to_symbol":"UNKNOWN","resolution":"NOT RUN","reason":"TypeScript Program/TypeChecker unavailable"}

## 13. Scope and changes

Only this unique handoff is created. No product code, tests, package files/lockfiles, CI/workflows, SQL/DB/DDL/migrations/fixtures, infrastructure/settings, branches/PRs, shared registers or deployments changed. No build/test/runtime/DB command or workflow was run. No runner was created.

## 14. Full 110-stage ledger

The prompt has a heading mismatch: first it says 100 stages, then adds 101–110 and states 110. This ledger follows all numbered items 001–110.

| № | Этап | Статус | Evidence |
|---|---|---|---|
| 001 | Прочитай AGENT_MANDATORY_GATE.md полностью и зафиксируй применимые запреты. | **PASS** | §2 |
| 002 | Прочитай MASTER_DEVELOPMENT_ROADMAP.md и PROJECT_NEXT_STEPS.md полностью. | **PASS** | §2 |
| 003 | Прочитай BRANCH_SYNC_MATRIX.md, README.md и WORKSTREAMS.md. | **PASS** | §2 |
| 004 | Прочитай HANDOFF_REGISTER.md, DECISIONS.md, BLOCKERS.md и INTEGRATION_STATUS.md. | **PASS** | §2 |
| 005 | Прочитай INTEGRATION_CONTRACTS.md, BASELINE.md и MIGRATION_REGISTER.md. | **PASS** | §2 |
| 006 | Прочитай CORE-AST-EXECUTION-ENVIRONMENT-READINESS-HANDOFF-20261228.md. | **PASS** | §2 |
| 007 | Прочитай исходный CORE-READONLY-AST-MAIN-APPROVAL-20261228.md и его handoff, если он зарегистрирован. | **PASS** | §2 |
| 008 | Проверь live HEAD Coordination и сохрани SHA в журнале. | **PASS** | §2 |
| 009 | Проверь live HEAD main и подтверди точный target SHA. | **PASS** | §2 |
| 010 | Проверь, не появилось ли отдельное owner approval или runner resource; не выводи approval из молчания. | **PASS** | §2 |
| 011 | Составь перечень доступных read-only источников: GitHub API, file fetch, tree, commit metadata. | **PASS** | §3 |
| 012 | Проверь наличие уже предоставленного isolated runner по документам и доступным ресурсам. | **BLOCKED** | §3 |
| 013 | Не создавай runner, Codespace, workflow, branch или CI run. | **PASS** | §3 |
| 014 | Не пытайся повторно устанавливать пакеты через недоступную сеть. | **PASS** | §3 |
| 015 | Не подменяй TypeScript 5.9.3 глобальной или иной версией. | **PASS** | §3 |
| 016 | Зафиксируй, доступен ли exact main snapshot как полный tree и blobs. | **PASS** | §3 |
| 017 | Зафиксируй, доступны ли lockfile и package manifests на exact SHA. | **PASS** | §3 |
| 018 | Сверь заявленную версию TypeScript с lockfile, не меняя файлы. | **PASS** | §3 |
| 019 | Проверь, есть ли dependency cache с доказуемой целостностью. | **PARTIAL** | §3 |
| 020 | Прими решение GO/NO-GO для AST execution только по фактам среды. | **BLOCKED** | §3 |
| 021 | Зафиксируй main SHA, tree SHA и время получения snapshot. | **PASS** | §4 |
| 022 | Подготовь manifest всех исходных TypeScript/JavaScript файлов-кандидатов. | **PASS** | §4 |
| 023 | Отдели production source от tests, fixtures, generated и vendor. | **PASS** | §4 |
| 024 | Отметь файлы API routes и route handlers. | **PASS** | §4 |
| 025 | Отметь service, repository и Store modules. | **PARTIAL** | §4 |
| 026 | Отметь worker, queue, scheduled и background entrypoints. | **PARTIAL** | §4 |
| 027 | Отметь middleware, auth, tenant context и AsyncLocalStorage modules. | **PARTIAL** | §4 |
| 028 | Отметь DB clients, transaction wrappers и raw driver modules. | **PARTIAL** | §4 |
| 029 | Отметь package boundaries и tsconfig project references. | **PASS** | §4 |
| 030 | Укажи для каждого manifest entry точный path и доступный blob/commit reference. | **PASS** | §4 |
| 031 | Определи минимальный read-only checkout layout для exact main SHA. | **PASS** | §5 |
| 032 | Определи способ подтвердить отсутствие незаявленных локальных изменений. | **PASS** | §5 |
| 033 | Определи обязательную проверку SHA-256 каждого полученного source artifact. | **PASS** | §5 |
| 034 | Определи проверку integrity dependency cache без сетевого fallback. | **PASS** | §5 |
| 035 | Определи lockfile-resolved TypeScript package identity и версию. | **PASS** | §5 |
| 036 | Определи node runtime version только по подтвержденным repository constraints. | **PASS** | §5 |
| 037 | Определи минимальный набор compiler options, читаемый из реальных tsconfig. | **PASS** | §5 |
| 038 | Определи порядок загрузки project references без изменения конфигурации. | **PASS** | §5 |
| 039 | Определи output directory вне checkout или полностью ephemeral. | **PASS** | §5 |
| 040 | Определи запрет записи результатов в product tree. | **PASS** | §5 |
| 041 | Опиши TypeScript Compiler API Program creation для точного проекта. | **PASS** | §6 |
| 042 | Опиши TypeChecker acquisition и диагностическую проверку Program. | **PASS** | §6 |
| 043 | Опиши сбор AST всех production source files без исключения релевантных директорий. | **PASS** | §6 |
| 044 | Опиши разрешение import/export и alias symbols. | **PASS** | §6 |
| 045 | Опиши извлечение direct callsites к Store methods. | **PASS** | §6 |
| 046 | Опиши извлечение indirect calls через wrappers и helper functions. | **PASS** | §6 |
| 047 | Опиши межмодульный call graph и правила unresolved edge. | **PASS** | §6 |
| 048 | Опиши динамические imports и lazy-loaded entrypoints. | **PASS** | §6 |
| 049 | Опиши callback, event handler и dependency injection call paths. | **PASS** | §6 |
| 050 | Опиши маркировку неполного графа и запрет заявлять полноту при unresolved edges. | **PASS** | §6 |
| 051 | Определи, как фиксировать вход Tenant identity на HTTP route boundary. | **PASS** | §7 |
| 052 | Определи, как фиксировать Workspace identity и его связь с Tenant. | **PASS** | §7 |
| 053 | Определи, как прослеживать ALS/context initialization и propagation. | **PASS** | §7 |
| 054 | Определи, как выявлять duplicate module instances и import-path aliases. | **PASS** | §7 |
| 055 | Определи, как фиксировать context loss на async boundaries. | **PASS** | §7 |
| 056 | Определи, как классифицировать Store calls с explicit tenant predicate. | **PASS** | §7 |
| 057 | Определи, как классифицировать calls с ambient context dependency. | **PASS** | §7 |
| 058 | Определи, как обнаруживать raw SQL/driver access вне tenant-aware Store. | **PASS** | §7 |
| 059 | Определи, как обнаруживать background jobs без validated tenant envelope. | **PASS** | §7 |
| 060 | Определи доказательства для каждого положительного и отрицательного вывода. | **PASS** | §7 |
| 061 | Сформируй coverage matrix route-to-service-to-store. | **PASS** | §8 |
| 062 | Сформируй coverage matrix worker-to-service-to-store. | **PASS** | §8 |
| 063 | Сопоставь каждый найденный Store callsite с owning module. | **PASS** | §8 |
| 064 | Отдельно перечисли unreachable или orphaned production modules. | **PASS** | §8 |
| 065 | Отдельно перечисли unresolved symbols, dynamic dispatch и reflection gaps. | **PASS** | §8 |
| 066 | Определи критерий 100% inventory coverage либо точный residual gap. | **PASS** | §8 |
| 067 | Определи критерий воспроизводимости второго независимого запуска. | **PASS** | §8 |
| 068 | Определи критерий стабильности результатов при одинаковых inputs. | **PASS** | §8 |
| 069 | Определи формат machine-readable CSV/JSON artifacts без записи в репозиторий. | **PASS** | §8 |
| 070 | Определи формат human-readable evidence report с line-level references. | **PASS** | §8 |
| 071 | Составь минимальный список ресурсов для одноразового изолированного runner. | **PASS** | §9 |
| 072 | Раздели обязательные ресурсы и удобные, но необязательные ресурсы. | **PASS** | §9 |
| 073 | Укажи необходимость read-only GitHub snapshot или offline Git bundle. | **PASS** | §9 |
| 074 | Укажи необходимость exact dependency cache и integrity metadata. | **PASS** | §9 |
| 075 | Укажи необходимость Node runtime, соответствующего repository constraints. | **PASS** | §9 |
| 076 | Укажи необходимость pinned TypeScript 5.9.3 и способ его проверки. | **PASS** | §9 |
| 077 | Укажи минимальные CPU/RAM/disk только если можешь обосновать; иначе пометь UNKNOWN. | **PARTIAL** | §9 |
| 078 | Укажи network policy: без production endpoints и без произвольного egress. | **PASS** | §9 |
| 079 | Укажи permissions: read-only repository, no secrets, no DB credentials. | **PASS** | §9 |
| 080 | Укажи, какие действия координатор сможет выполнить сам после предоставления ресурса. | **PASS** | §9 |
| 081 | Сформируй последовательность preflight до запуска AST. | **PASS** | §10 |
| 082 | Сформируй контрольный список snapshot integrity. | **PASS** | §10 |
| 083 | Сформируй контрольный список toolchain integrity. | **PASS** | §10 |
| 084 | Сформируй контрольный список compiler diagnostics. | **PASS** | §10 |
| 085 | Сформируй контрольный список call graph completeness. | **PASS** | §10 |
| 086 | Сформируй контрольный список tenant boundary evidence. | **PASS** | §10 |
| 087 | Сформируй контрольный список raw driver and worker coverage. | **PASS** | §10 |
| 088 | Сформируй критерии немедленной остановки при mismatch SHA. | **PASS** | §10 |
| 089 | Сформируй критерии немедленной остановки при недостающих dependencies. | **PASS** | §10 |
| 090 | Сформируй итоговый gate, который не допускает SaaS admission без независимого acceptance. | **PASS** | §10 |
| 091 | Сверь все выводы с AUDIT-008 и AUDIT-009, не закрывая их без доказательств. | **PASS** | §11 |
| 092 | Подтверди статус Tenant Isolation как NOT VERIFIED, если AST не выполнен. | **PASS** | §11 |
| 093 | Подтверди SaaS customer-data admission NO-GO до независимого HTTP и PostgreSQL acceptance. | **PASS** | §11 |
| 094 | Создай handoff только в Coordination по точному пути, указанному в задании. | **PASS** | §11 |
| 095 | Включи snapshot SHA, Coordination SHA, источники и ограничения. | **PASS** | §11 |
| 096 | Включи resource specification и воспроизводимый AST runbook. | **PASS** | §11 |
| 097 | Включи manifest schema и sample rows только на основе реально найденных файлов. | **PASS** | §11 |
| 098 | Для каждого из 110 этапов укажи PASS/PARTIAL/BLOCKED/NOT APPLICABLE и доказательство. | **PASS** | §11 |
| 099 | Проверь, что этапы пронумерованы ровно 001–110 и нет пропусков. | **PASS** | §11 |
| 100 | Проверь полный текст handoff и остановись без продуктовых изменений. | **PASS** | §11 |
| 101 | Составь перечень конкретных вопросов владельцу, ответы на которые действительно меняют runner specification. | **PASS** | §12–§14 |
| 102 | Раздели запрос на ресурс, доступ и approval; не смешивай их в одно расплывчатое требование. | **PASS** | §12–§14 |
| 103 | Укажи минимальный безопасный срок хранения временного runner и критерий его уничтожения. | **PASS** | §12–§14 |
| 104 | Определи, какие артефакты аудита можно вынести из runner без передачи исходного кода третьим лицам. | **PARTIAL** | §12–§14 |
| 105 | Определи процедуру повторного запуска после обновления main SHA без переиспользования устаревшего manifest. | **PASS** | §12–§14 |
| 106 | Сформируй контрольный список независимой проверки полученных AST результатов вторым исполнителем. | **PASS** | §12–§14 |
| 107 | Определи формат регистрации false positives и false negatives в callsite inventory. | **PASS** | §12–§14 |
| 108 | Определи процедуру ручной adjudication unresolved dynamic call edges. | **PASS** | §12–§14 |
| 109 | Сформируй шаблон итогового evidence index с указанием SHA, path, line range и artifact hash. | **PASS** | §12–§14 |
| 110 | Сформулируй краткое owner decision request: какой именно изолированный ресурс требуется предоставить и какие действия остаются запрещёнными. | **PASS** | §12–§14 |

## 15. Final decision

**Portable package: PREPARED. AST execution: NO-GO / NOT RUN.** The exact-source path/blob manifest, toolchain integrity requirements, AST pipeline, evidence schema, coverage model, resource request and runbook are documented.

**Tenant Isolation NOT VERIFIED. AUDIT-008/009 OPEN. SaaS customer-data admission NO-GO.**

Owner action: provide an existing owner-controlled ephemeral runner and exact offline source/dependency package. Product, test, CI, DB, SQL, infrastructure, branch/PR, runtime and deployment actions remain prohibited absent separate approval.
