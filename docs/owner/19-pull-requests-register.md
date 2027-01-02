---

## Актуальный реестр PR — 2026-12-25 15:03 UTC

**Всего:** 129 PR · **merged:** 115 · **closed без merge:** 13 · **open:** 1 (Draft #127). Pagination: page 1 = 100, page 2 = 29, page 3 = 0.

| PR | Заголовок / назначение | Source → target | Статус / итог |
|---|---|---|---|
| [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127) | W-4: SaaS Product Foundation implementation | `saas/w4-product-foundation` → `main` | Open · Draft; HEAD [`a4c9abbcbac3`](https://github.com/avsuglobov/Var3-Qwen/commit/a4c9abbcbac3b25bcd198031878b73340dbca3c7); base SHA `f3fb58b`; 824 commits; 179 files; 0 reviews / 0 review comments; not merged. PR API: mergeable=true, but Draft and CI has PG16/17 outbox failures. |
| [#129](https://github.com/avsuglobov/Var3-Qwen/pull/129) | Fix TAC key ID for UI accessibility audit | `fix/ui-a11y-tac-key-id` → `UI-frontend` | Merged into UI-frontend, not into main; merge SHA `cbeb33bc96c1`. Source ref is not among current refs. |
| [#128](https://github.com/avsuglobov/Var3-Qwen/pull/128) | Audit publication | source branch → `main` | Merged; docs-only. |
| [#126](https://github.com/avsuglobov/Var3-Qwen/pull/126) | Dependency update | source branch → `main` | Merged; dependency-only. |
| [#125](https://github.com/avsuglobov/Var3-Qwen/pull/125) | Audit report publication | source branch → `main` | Merged; docs-only. |
| [#124](https://github.com/avsuglobov/Var3-Qwen/pull/124) | Last feature merge into main | source branch → `main` | Merged; last confirmed application-code feature merge. |
| [#123](https://github.com/avsuglobov/Var3-Qwen/pull/123) | W-3.1 Tenant Control Plane | source branch → `main` | Merged; main foundation. |

13 PR closed without merge: #122, #120, #119, #118, #114, #113, #111, #110, #109, #108, #107, #106, #105. Their source refs are not present in the current branch list. Do not treat them as active branches or merged work.

**Important:** PR #127 has `merged_at=null`; any non-null test merge SHA field is not evidence of an actual merge. No PR was merged or closed during this review.

## Исторический реестр PR — 2026-12-24 14:22 UTC

**Всего:** 129 PR · **merged:** 115 · **closed без merge:** 13 · **open:** 1 (Draft #127). Pagination: page 1 = 100, page 2 = 29, page 3 = 0.

| PR | Заголовок / назначение | Source → target | Статус / итог |
|---|---|---|---|
| [#129](https://github.com/avsuglobov/Var3-Qwen/pull/129) | Fix TAC key ID for UI accessibility audit | `fix/ui-a11y-tac-key-id` → `UI-frontend` | Merged 2026-12-24 12:11:12Z; merge SHA [`cbeb33bc96c1`](https://github.com/avsuglobov/Var3-Qwen/commit/cbeb33bc96c1ede6a37af32a799c5cf326b8f9c6). Не попал в main. |
| [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127) | W-4: SaaS Product Foundation implementation | `saas/w4-product-foundation` → `main` | Open, Draft; HEAD `2bc2eb69dc62`; base SHA `f3fb58b`; 513 ahead / 289 behind; 140 files; 0 reviews / 0 inline comments. Не merged. |
| [#128](https://github.com/avsuglobov/Var3-Qwen/pull/128) | Audit publication | source branch → `main` | Merged; docs-only. |
| [#126](https://github.com/avsuglobov/Var3-Qwen/pull/126) | Dependency update | source branch → `main` | Merged; dependency-only. |
| [#125](https://github.com/avsuglobov/Var3-Qwen/pull/125) | Runtime audit publication | source branch → `main` | Merged; docs-only, не закрывает findings автоматически. |
| [#124](https://github.com/avsuglobov/Var3-Qwen/pull/124) | UI mobile touch polish | source branch → `main` | Merged; последний feature merge в main. |
| [#123](https://github.com/avsuglobov/Var3-Qwen/pull/123) | W-3.1 Tenant mapping / runtime control plane | source branch → `main` | Merged; mapping/cutover и operational acceptance остаются отдельными воротами. |

13 PR закрыты без merge: #122, #120, #119, #118, #114, #113, #111, #110, #109, #108, #107, #106, #105. Наличие `merge_commit_sha` у закрытого PR без `merged_at` не трактуется как merge.

UI-frontend не имеет открытого PR; PR #129 направлялся в `UI-frontend`, а не в `main`. Поэтому его исправление TAC key ID пока не является частью main.

type: github-pull-request-register
project: Var3-Qwen
snapshot_date: 2026-12-23
main_sha: d2580c7e8571705529320790cddd51af0bb97d23
pr_count: 128
tags: [var3-qwen, github, pull-requests]
---
# Реестр Pull Requests

## Актуальная сводка PR — 2026-12-26 21:32 UTC+07

Полный GitHub PR inventory: 133 PR; pages 1–2 содержат 100 + 33 записей, page 3 = 0. Состояния: 118 merged, 15 closed без merge, 0 open.

### Изменения после предыдущего среза

| PR | Заголовок / source → target | Автор / даты | Статус и результат |
|---|---|---|---|
| [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127) | W-4 SaaS Product Foundation / saas/w4-product-foundation → main | avsuglobov; создан 22.12, merged 26.12 13:29 UTC | Merged; head f841bed6, base f3fb58b, merge ede4e0c3. W-4 code вошёл в main. PR body всё ещё содержит устаревшее утверждение Draft/unmerged. |
| [#130](https://github.com/avsuglobov/Var3-Qwen/pull/130) | UI W-4 Workspace selection and mobile accessibility / ui/w4-core-f52d74b → saas/w4-product-foundation | avsuglobov; 26.12 | Closed без merge, Draft; head bab5a950, base f52d74bc, 13 ahead / 599 behind main, 9 files. Пять application files совпадают с main; mobile-tabbar и workspace-switcher в main имеют другие версии; workflow и audit report отличаются. Нет прямой ancestry/merge. |
| [#131](https://github.com/avsuglobov/Var3-Qwen/pull/131) | Merge UI frontend into main after CORE integration / UI-frontend → main | avsuglobov; 26.12 | GitHub API: merged; head b3af8182, base ede4e0c3, merge ffb2d348. PR body называет его duplicate и ссылается на #132 — текст PR противоречит merge metadata. |
| [#132](https://github.com/avsuglobov/Var3-Qwen/pull/132) | Merge UI frontend into CORE-integrated main / integration/ui-merge-20261226 → main | avsuglobov; 26.12 | Merged; head ffb2d348, base ede4e0c3, final merge ee76655. PR body фиксирует разрешение пяти конфликтующих файлов; final main CI #51954945832 SUCCESS 4/4. |
| [#133](https://github.com/avsuglobov/Var3-Qwen/pull/133) | Integrate UI frontend with CORE in main / integration/ui-core-merge-20261226 → main | avsuglobov; 26.12 | Closed без merge как duplicate; head 27a7210f, base ee76655, 1 ahead / 14 behind, 0 changed files против main tree. |

PR #129 был merged в UI-frontend 24.12; его commit cbeb33bc теперь является ancestor текущего main через UI merge. Поэтому его исправление TAC key ID вошло в main не напрямую через base main PR, а через последующую интеграцию UI-frontend.

### Прочие статусы
- 118 PR merged, включая #127, #131 и #132.
- 15 PR закрыты без merge, включая #130 и #133; остальные исторические закрытые PR сохранены в таблице ниже.
- Открытых PR нет. Отсутствие open PR не означает завершённую продуктовую приёмку.
- Удалённые/отсутствующие source refs не считать слитыми без ancestry/merge evidence; ветки не удалялись этим обзором.


Срез GitHub на 2026-12-23. Получено **128 PR**: открытых **1** (Draft #127), merged **114**, закрытых без merge **13**.

**Кодовый срез перед обновлением owner-документов:** `d2580c7e8571705529320790cddd51af0bb97d23`

| PR | Название | Направление (head → base) | Состояние | Head SHA | Merge SHA |
|---|---|---|---|---|---|
| [#125](https://github.com/avsuglobov/Var3-Qwen/pull/125) | Runtime audit run-001 | `audit/comprehensive-runtime-verification-2026-12-22` → `main` | merged (docs-only) | `c1d26c1c7993` | `4bc84e92f4c7` |
| [#124](https://github.com/avsuglobov/Var3-Qwen/pull/124) | UI mobile touch targets and text wrapping | `ui/mobile-touch-polish` → `main` | merged | `258d86697cc9` | `a16b573fa549` |
| [#123](https://github.com/avsuglobov/Var3-Qwen/pull/123) | W-3.1 Tenant Control Plane | `saas/w3-1-tenant-control-plane` → `main` | **merged** | `7c539d87ad69` | `f3fb58b90bc5` |
| [#122](https://github.com/avsuglobov/Var3-Qwen/pull/122) | SaaS product foundation: tenant isolation, modules, plans and billing | `saas/product-foundation` → `architecture/w2-1-1d-e-f06-f02-implementation` | open / draft | `9c2ac6510656` | — |
| [#121](https://github.com/avsuglobov/Var3-Qwen/pull/121) | W-2.1.1d/e + F-06: rotation, OFQ-1 corrective wave, F-02 gates | `architecture/w2-1-1d-e-f06-f02-implementation` → `main` | merged | `2d0ca5427baf` | `3f4d61ff3d41` |
| [#120](https://github.com/avsuglobov/Var3-Qwen/pull/120) | fix(ui-audit): repair auth and axe-core checks; document audit reliability | `fix/ui-audit-harness-2026-12-21` → `main` | open / draft | `d4fcb0387cb4` | `0b34321ab228` |
| [#119](https://github.com/avsuglobov/Var3-Qwen/pull/119) | FW: consolidate UI fixes for CRM, KPIs, workspace switching, Tasks and Dialogs | `integration/ui-fw-2026-12-20` → `main` | open / draft | `542e0900d22a` | `631efcc35f56` |
| [#118](https://github.com/avsuglobov/Var3-Qwen/pull/118) | FW integration: manager-owned conversation KPI | `fix/ui-manager-conversation-kpi` → `integration/ui-fw-2026-12-20` | closed / not merged | `395a748488b7` | — |
| [#117](https://github.com/avsuglobov/Var3-Qwen/pull/117) | FW integration: invoice KPI counts | `fix/ui-invoice-kpi-count` → `integration/ui-fw-2026-12-20` | merged | `bf7a7ecf8701` | `172695f011e8` |
| [#116](https://github.com/avsuglobov/Var3-Qwen/pull/116) | FW integration: CRM filtered empty states | `fix/ui-crm-filter-empty-state` → `integration/ui-fw-2026-12-20` | merged | `f7980988b3d6` | `5f2af0065111` |
| [#115](https://github.com/avsuglobov/Var3-Qwen/pull/115) | FW integration: Tasks, Dialogs and Viewer read-only UX | `fix/ui-dialog-filter-selection` → `integration/ui-fw-2026-12-20` | merged | `5ae25b90dce1` | `8441eb610f4d` |
| [#114](https://github.com/avsuglobov/Var3-Qwen/pull/114) | [Draft] UI-1–UI-3: права доступа, диалоги и задачи | `fix/ui-1-3-auth-dialogs-tasks` → `main` | open / draft | `2135fca9c772` | — |
| [#113](https://github.com/avsuglobov/Var3-Qwen/pull/113) | W-2.1.1d/e preparation: rotation, TAC-09 and self-hosted VPS F-02 design | `implementation/w2-1-1d-e-vps-f02-f06` → `implementation/w2-1-1c-tac-keyring-backend` | closed / not merged | `2c167675c874` | — |
| [#112](https://github.com/avsuglobov/Var3-Qwen/pull/112) | fix(ui): merge verified UI and accessibility improvements | `release/verified-ui-fixes-2026-12-20` → `main` | merged | `94fa97c3319c` | `a340aaa27aca` |
| [#111](https://github.com/avsuglobov/Var3-Qwen/pull/111) | Complete Tasks and Dialogs UI audit fixes | `fix/ui-dialog-filter-selection` → `main` | open / draft | `5ae25b90dce1` | — |
| [#110](https://github.com/avsuglobov/Var3-Qwen/pull/110) | Count only invoices in the overview invoice KPI | `fix/ui-invoice-kpi-count` → `main` | open / draft | `bf7a7ecf8701` | — |
| [#109](https://github.com/avsuglobov/Var3-Qwen/pull/109) | Make manager KPI reflect active human-owned conversations | `fix/ui-manager-conversation-kpi` → `main` | open / draft | `395a748488b7` | — |
| [#108](https://github.com/avsuglobov/Var3-Qwen/pull/108) | Clarify CRM table empty states | `fix/ui-crm-filter-empty-state` → `main` | open / draft | `f7980988b3d6` | — |
| [#107](https://github.com/avsuglobov/Var3-Qwen/pull/107) | Fix overview KPI and collapsed workspace switching | `fix/ui-kpi-workspace-switcher` → `main` | open / draft | `2917eaaa31a8` | — |
| [#106](https://github.com/avsuglobov/Var3-Qwen/pull/106) | [Draft] UI-only CI: consolidated design branch | `ci/ui-only-design-branches` → `main` | open / draft | `efc2fedffb55` | — |
| [#105](https://github.com/avsuglobov/Var3-Qwen/pull/105) | [Draft] UI polish: overview KPIs, shared tokens and mobile controls | `design/visual-polish-final` → `main` | closed / not merged | `0ca7371d5380` | — |
| [#104](https://github.com/avsuglobov/Var3-Qwen/pull/104) | W-2.1.1c: add fail-closed TAC keyring backend | `implementation/w2-1-1c-tac-keyring-backend` → `main` | merged | `2b9da3375691` | `21fa8378b85b` |
| [#103](https://github.com/avsuglobov/Var3-Qwen/pull/103) | W-2.1.1b: local TAC provisioning tooling | `implementation/w2-1-1b-provisioning-tooling` → `main` | merged | `ab270ba1735e` | `ac245aa8bc36` |
| [#102](https://github.com/avsuglobov/Var3-Qwen/pull/102) | fix(txcore): use a consistent snapshot for OFQ-1 preflight (F-08) | `security/ofq1-f08-repeatable-read` → `main` | merged | `426d2394e539` | `6a390a94ff57` |
| [#101](https://github.com/avsuglobov/Var3-Qwen/pull/101) | docs(txcore): define F-02 session-possession acceptance contract | `security/ofq1-f02-session-proof-spec` → `main` | merged | `70d6949c4e57` | `9f166a5cb014` |
| [#100](https://github.com/avsuglobov/Var3-Qwen/pull/100) | fix(txcore): allow bounded historical cursor verification during recovery (F-07) | `security/ofq1-f07-historical-cursor` → `main` | merged | `7b25b438ac2a` | `ba740ae329b3` |
| [#99](https://github.com/avsuglobov/Var3-Qwen/pull/99) | fix(txcore): require canonical IdP subject identifiers (F-05) | `security/ofq1-f05-principal-subject-ids` → `main` | merged | `a28a656c6870` | `3a6a2e19ef99` |
| [#98](https://github.com/avsuglobov/Var3-Qwen/pull/98) | fix(txcore): decode SQL_ASCII catalog text safely (F-08) | `security/ofq1-f08-sqlascii-preflight` → `main` | merged | `971e48ef08df` | `53286a5162e5` |
| [#97](https://github.com/avsuglobov/Var3-Qwen/pull/97) | fix(txcore): preserve audit attempt identity on reconnect (F-06) | `security/ofq1-f06-reconnect-audit-binding` → `main` | merged | `45f6dc5ec2d5` | `c6147afb075d` |
| [#96](https://github.com/avsuglobov/Var3-Qwen/pull/96) | fix(txcore): bind audit recovery proofs to fresh requests (F-03/F-04) | `security/ofq1-f03-f04-audit-proof` → `main` | merged | `5d05c5980388` | `eea0afe0594f` |
| [#95](https://github.com/avsuglobov/Var3-Qwen/pull/95) | fix(txcore): harden preflight catalog resolution (F-01) | `security/ofq1-f01-catalog-hardening` → `main` | merged | `9cfa77befea9` | `d99e82c15e61` |
| [#94](https://github.com/avsuglobov/Var3-Qwen/pull/94) | docs(security): add OFQ-1 external audit report template v4 | `security/ofq1-audit-report-template-v4` → `main` | merged | `d61551c39bdc` | `053022214243` |
| [#93](https://github.com/avsuglobov/Var3-Qwen/pull/93) | docs(security): add OFQ-1 external audit checklist v4 | `security/ofq1-audit-checklist-v4` → `main` | merged | `411260108561` | `e5ebeb2ce24c` |
| [#92](https://github.com/avsuglobov/Var3-Qwen/pull/92) | docs(security): refresh OFQ-1 independent audit baseline v4 | `security/ofq1-external-audit-assignment-v4` → `main` | merged | `e201acafe7ca` | `cc73b66f56bd` |
| [#91](https://github.com/avsuglobov/Var3-Qwen/pull/91) | docs(OFQ-1): define execution hold enforcement boundary | `security/ofq1-b08-2-10-hold-enforcement-boundary` → `main` | merged | `dac066d5fdce` | `2f6c90e51828` |
| [#90](https://github.com/avsuglobov/Var3-Qwen/pull/90) | OFQ-1 B-08.2.9: define external execution-hold contract | `security/ofq1-b08-2-9-execution-hold-contract` → `main` | merged | `2f77ce4e670d` | `699770779ab8` |
| [#89](https://github.com/avsuglobov/Var3-Qwen/pull/89) | OFQ-1 B-08.2.8: orchestrate FOUND ACK cursor recovery | `security/ofq1-b08-2-8-found-ack-cursor-orchestration` → `main` | merged | `03aa0522b422` | `3e1a1fdb7518` |
| [#88](https://github.com/avsuglobov/Var3-Qwen/pull/88) | OFQ-1 B-08.2.7: classify cursor after FOUND ACK | `security/ofq1-b08-2-7-found-ack-cursor-recovery` → `main` | merged | `f277d611f691` | `3026e40414d3` |
| [#87](https://github.com/avsuglobov/Var3-Qwen/pull/87) | OFQ-1 B-08.2.6: FOUND audit ACK retrieval and verification | `security/ofq1-b08-2-6-found-ack-recovery` → `main` | merged | `b8dc33af545f` | `87f634595062` |
| [#86](https://github.com/avsuglobov/Var3-Qwen/pull/86) | OFQ-1 B-08.2.5: signed audit provider recovery contract | `security/ofq1-b08-2-5-audit-provider-recovery` → `main` | merged | `054fd1ba2d2b` | `e9c72dcd79fe` |
| [#85](https://github.com/avsuglobov/Var3-Qwen/pull/85) | feat(security): reconcile uncertain OFQ-1 audit cursor advances | `security/ofq1-b08-2-4-cursor-advance-recovery` → `main` | merged | `55ed20cf5f40` | `2fffe5564b39` |
| [#84](https://github.com/avsuglobov/Var3-Qwen/pull/84) | feat(security): define authenticated OFQ-1 audit cursor contract | `security/ofq1-b08-2-3-authenticated-audit-cursor` → `main` | merged | `c2f28ae005a3` | `a5160c57a6f5` |
| [#83](https://github.com/avsuglobov/Var3-Qwen/pull/83) | feat(security): verify signed sequence-bound OFQ-1 audit acknowledgements | `security/ofq1-b08-2-2-signed-audit-ack` → `main` | merged | `2599be3888da` | `f8d0ec12be8d` |
| [#82](https://github.com/avsuglobov/Var3-Qwen/pull/82) | feat(security): bind OFQ-1 approvals to execution attempts | `security/ofq1-b08-2-1-approval-audit` → `main` | merged | `529a48160b92` | `b288dc33a5ed` |
| [#81](https://github.com/avsuglobov/Var3-Qwen/pull/81) | docs(security): close OFQ-1 B-08.2 trust contracts | `security/ofq1-b08-2-contract-closure` → `main` | merged | `ee6cc5ef0c83` | `bcb4da663825` |
| [#80](https://github.com/avsuglobov/Var3-Qwen/pull/80) | feat(txcore): begin OFQ-1 B-08 implementation with read-only preflight | `implementation/ofq1-b08-core` → `main` | merged | `a0aec0f3e437` | `3e3cacc8c1ef` |
| [#79](https://github.com/avsuglobov/Var3-Qwen/pull/79) | docs(security): prepare external OFQ-1 audit kit v3 | `docs/ofq1-external-audit-kit-v3` → `main` | merged | `fe7a563b8eb3` | `a9ee02e5f632` |
| [#78](https://github.com/avsuglobov/Var3-Qwen/pull/78) | docs(security): prepare OFQ-1 independent review package v2 | `docs/ofq1-independent-security-review-v2` → `main` | merged | `4220a91b875a` | `ce92c53cd53b` |
| [#77](https://github.com/avsuglobov/Var3-Qwen/pull/77) | OFQ-1: require pre-bootstrapped corrective journal | `fix/ofq1-f11-prebootstrap-journal` → `main` | merged | `5dd2e85d209a` | `093a2131baa5` |
| [#76](https://github.com/avsuglobov/Var3-Qwen/pull/76) | OFQ-1: define B-03 corrective runner trust model | `spec/ofq1-b03-runner-trust-model` → `main` | merged | `784c7d1dd06b` | `e062588b7834` |
| [#75](https://github.com/avsuglobov/Var3-Qwen/pull/75) | OFQ-1: define B-02 corrective journal atomicity and recovery | `spec/ofq1-b02-corrective-journal` → `main` | merged | `a8269ac5c187` | `a5d76c4e78b8` |
| [#74](https://github.com/avsuglobov/Var3-Qwen/pull/74) | OFQ-1: define B-01 target database topology before launch | `audit/ofq1-b01-topology-evidence` → `main` | merged | `79daf94a8b5a` | `8d5cbfb292bb` |
| [#73](https://github.com/avsuglobov/Var3-Qwen/pull/73) | OFQ-1: close corrective-wave design blockers | `spec/ofq1-blocker-closure` → `main` | merged | `5b4de81ac0bc` | `98fb2413f096` |
| [#72](https://github.com/avsuglobov/Var3-Qwen/pull/72) | OFQ-1: draft corrective SQL wave specification and acceptance plan | `spec/ofq1-corrective-sql-wave` → `main` | merged | `7fc539cc7c90` | `556f0b6c89c9` |
| [#71](https://github.com/avsuglobov/Var3-Qwen/pull/71) | W-2.1.1b: owner decision register for OD-03/04/05 and OFQ-1…4 | `owner/w2-1-1b-owner-decisions` → `main` | merged | `3f2b46c528b5` | `e8470daa0032` |
| [#70](https://github.com/avsuglobov/Var3-Qwen/pull/70) | W-2.1.1b.0: readiness audit, OD-03/04/05 analysis, draft spec/test-matrix/manifest (docs-only; NOT MERGED until owner review) | `audit/w2-1-1b-readiness` → `main` | merged | `72b0f2213e16` | `6a743a1d4f95` |
| [#69](https://github.com/avsuglobov/Var3-Qwen/pull/69) | W-2.1.1a: TAC provisioning adapter (TC-0301) — trusted separate operation, psycopg bind parameters, fail-closed | `implementation/w2-1-1a-tac-provisioning-adapter` → `main` | merged | `64b702a91f49` | `ea470ad2de3c` |
| [#68](https://github.com/avsuglobov/Var3-Qwen/pull/68) | W-2.1.0: record formal acceptance and W-2.1.1 gate | `close/w2-1-0-acceptance-record` → `main` | merged | `0faee24a8270` | `083ea2156c8c` |
| [#67](https://github.com/avsuglobov/Var3-Qwen/pull/67) | W-2.1.0: publish canonical TAC provisioning design and accept OD-08 | `close/w2-1-0-formal-acceptance` → `main` | merged | `caf7a400f8d0` | `1b0ae9e52c69` |
| [#66](https://github.com/avsuglobov/Var3-Qwen/pull/66) | docs(w2-0): finalize W-2.0 closeout and publish independent audit | `close/w2-0-final-acceptance` → `main` | merged | `3a5c4b3ac88a` | `75a850e5eddf` |
| [#65](https://github.com/avsuglobov/Var3-Qwen/pull/65) | docs(w-2.0): publish readiness documents and fix booking ID collision | `docs/w2-0-readiness-publication` → `main` | merged | `c82a09a530f5` | `86271a12aaa7` |
| [#64](https://github.com/avsuglobov/Var3-Qwen/pull/64) | feat(database): implement W-1 Database Foundation | `implementation/w-1-database-foundation` → `main` | merged | `d1ae33af6dd1` | `d75f0f07358d` |
| [#63](https://github.com/avsuglobov/Var3-Qwen/pull/63) | W-0.2: закрытие OAD-01…OAD-04 — комплект архитектурных решений v1.0 (docs-only, READY, merge не выполняется) | `architecture/w-0.2-oad-decisions` → `main` | merged | `6a80c0047ecd` | `b1dfd3bc5431` |
| [#62](https://github.com/avsuglobov/Var3-Qwen/pull/62) | ci(w01): подключить обязательные WAL, monitoring и cleanup gates | `fix/w01-required-ci-gates` → `main` | merged | `fe84bd3b290f` | `a7f2d29224fd` |
| [#61](https://github.com/avsuglobov/Var3-Qwen/pull/61) | W-0.1: Infrastructure Readiness — staging PG16/17, L1 264x2 PASS, PITR + Restore Drill, мониторинг, CI | `infra/w-0.1-readiness` → `main` | merged | `c05aa567ab57` | `a18e8f99d78f` |
| [#60](https://github.com/avsuglobov/Var3-Qwen/pull/60) | fix(storage): preserve blobs when writing user preferences | `hotfix/prefs-gc-p0-main-sync` → `main` | merged | `79def01b54a9` | `d37d06761627` |
| [#59](https://github.com/avsuglobov/Var3-Qwen/pull/59) | docs(architecture): add Transactional Core implementation specification v1.0.1 | `docs/transactional-core-implementation-v1.0.1-full` → `main` | merged | `8caac4a5ffd5` | `e7ee49d6c680` |
| [#58](https://github.com/avsuglobov/Var3-Qwen/pull/58) | docs: record Transactional Core architecture decision | `docs/transactional-core-architecture` → `main` | merged | `21e996898df1` | `13a13dcdd367` |
| [#57](https://github.com/avsuglobov/Var3-Qwen/pull/57) | docs: add centralized SaaS control plane architecture | `docs/saas-control-plane` → `main` | merged | `e3f205b93161` | `22bc3014ee36` |
| [#56](https://github.com/avsuglobov/Var3-Qwen/pull/56) | docs: add SaaS roadmap and PostgreSQL remediation plan | `docs/saas-roadmap` → `main` | merged | `875867ebe03f` | `58e1e7818be9` |
| [#55](https://github.com/avsuglobov/Var3-Qwen/pull/55) | fix(security): restore stage 2 security hardening | `etap2-restore` → `main` | merged | `c3db9eac74bc` | `5de4dca6ed19` |
| [#54](https://github.com/avsuglobov/Var3-Qwen/pull/54) | Bump minimatch from 11.0.9 to 11.0.12 in /web | `dependabot/npm_and_yarn/web/minimatch-11.0.12` → `main` | merged | `e7ec57d9427d` | `df0e372fab8a` |
| [#53](https://github.com/avsuglobov/Var3-Qwen/pull/53) | Bump cross-spawn from 7.0.6 to 7.1.2 in /web | `dependabot/npm_and_yarn/web/cross-spawn-7.1.2` → `main` | merged | `3c63a52d185e` | `fa72200e4cdf` |
| [#52](https://github.com/avsuglobov/Var3-Qwen/pull/52) | ci: обновить actions до версий на Node.js 24 (checkout v5, setup-node… | `ci/node24-actions` → `main` | merged | `67c7428244fc` | `3a83e0cf7a68` |
| [#51](https://github.com/avsuglobov/Var3-Qwen/pull/51) | Этап 34: выгрузка лидов наружу и входящие вебхуки | `feat/stage-34` → `main` | merged | `85253ef2a283` | `114e7242cb76` |
| [#50](https://github.com/avsuglobov/Var3-Qwen/pull/50) | Этап 33: аналитика на реальных диалогах — разбор и «Качество цепочки» без демо-выборки | `feat/stage-33` → `main` | merged | `0e73674b0c68` | `caa95d309008` |
| [#49](https://github.com/avsuglobov/Var3-Qwen/pull/49) | Дизайн-правки, раунд 3: цвет «Человека», один заголовок «Диалогов», м… | `feat/design-round-3` → `main` | merged | `63e44b3e526b` | `b161ba273e01` |
| [#48](https://github.com/avsuglobov/Var3-Qwen/pull/48) | Этап 32: инвентарь «В разработке» — единый реестр lib/wip.ts и карточ… | `feat/stage-32` → `main` | merged | `4436ca237549` | `e60d441c44a9` |
| [#47](https://github.com/avsuglobov/Var3-Qwen/pull/47) | Чистый старт (этап 31): демо-данные только по явному запросу, честные «В разработке» | `feat/clean-start` → `main` | merged | `c94e5a83bf81` | `4d2de5506e9a` |
| [#46](https://github.com/avsuglobov/Var3-Qwen/pull/46) | Дизайн-правки: accent-токен, кегль 12px, chart-human, PageHeader, подпись бренда | `fix/ui-design-5-edits` → `main` | merged | `ef6ce9e6b1e5` | `d64cd26a24cc` |
| [#45](https://github.com/avsuglobov/Var3-Qwen/pull/45) | Диагностика: 4 стабилизационных исправления (календарь/TZ, DnD CRM, маскирование amoCRM, e2e-календарь) | `fix/diag-4-stability` → `main` | merged | `1f9ad9889cf4` | `7a681d5634e1` |
| [#44](https://github.com/avsuglobov/Var3-Qwen/pull/44) | download/index.html — страница «проект сейчас» (этап 31, релиз 1.0.0) | `update/index-current-state` → `main` | merged | `bf1bd7398ab4` | `44b93860a272` |
| [#43](https://github.com/avsuglobov/Var3-Qwen/pull/43) | Стабилизация e2e-цепочки: favicon-404, зависание экрана входа, гонки переключателей | `fix/e2e-chain-flakes` → `main` | merged | `63b0b1234222` | `356703c88f53` |
| [#42](https://github.com/avsuglobov/Var3-Qwen/pull/42) | Этап 31: биллинг-заглушка — QR-счета и оплата переводом по карте | `feat/billing-qr` → `main` | merged | `fc92e12e7191` | `599513d260a2` |
| [#41](https://github.com/avsuglobov/Var3-Qwen/pull/41) | Харденинг после аудита + DR-репетиция восстановления (TOTP replay, webhook-обрезка, Retry-After) | `chore/hardening-31prep` → `main` | merged | `14a53c07bdd0` | `709614d9dd02` |
| [#40](https://github.com/avsuglobov/Var3-Qwen/pull/40) | ROADMAP: черновик этапов 31+ (amoCRM-чек-лист, биллинг, вебхуки) + фикс строки этапа 28 | `docs/roadmap-31plus` → `main` | merged | `6d8159ed5e47` | `1cf41997b906` |
| [#39](https://github.com/avsuglobov/Var3-Qwen/pull/39) | CHANGELOG v1.0.0 — первый релизный тег | `docs/changelog-v1` → `main` | merged | `babe09e66758` | `9c33fb9aedcf` |
| [#38](https://github.com/avsuglobov/Var3-Qwen/pull/38) | Аудит этапов 23–30: два исправления — CSV-инъекция формул и дубликаты вложений в FTS-индексе | `fix/audit-2330` → `main` | merged | `af1a69cb4b8a` | `0ee6d19b57b3` |
| [#37](https://github.com/avsuglobov/Var3-Qwen/pull/37) | Полировка после этапа 30: lint=0, DEPLOY.md, DEMO.md, перенос amoCRM/биллинга на этапы 31+ | `chore/polish` → `main` | merged | `3e45ec70d880` | `ce0584ffc7b2` |
| [#36](https://github.com/avsuglobov/Var3-Qwen/pull/36) | Этап 30: голос и мультимодальность — STT, vision-анализ изображений | `feat/stage-30` → `main` | merged | `a3defb1dbefe` | `60eaec25969d` |
| [#35](https://github.com/avsuglobov/Var3-Qwen/pull/35) | Этап 29: безопасность и эксплуатация — 2FA, сессии, бэкапы, health-метрики | `feat/stage-29` → `main` | merged | `fbe29a4cbb6a` | `6eb71a393172` |
| [#34](https://github.com/avsuglobov/Var3-Qwen/pull/34) | Этап 28: открытый API — ключи на пользователя, REST v1, rate limiting, аудит | `feat/stage-28` → `main` | merged | `de1cbf1d122a` | `f67eed6fdd3f` |
| [#33](https://github.com/avsuglobov/Var3-Qwen/pull/33) | Этап 27: автоматизации (workflow) — правила «триггер → условие → действие» на шине этапа 23 | `feat/stage-27` → `main` | merged | `992611e3423b` | `2ee85da0a5ba` |
| [#32](https://github.com/avsuglobov/Var3-Qwen/pull/32) | Этап 26: полнотекстовый поиск и документы — FTS5, палитра ⌘K, вложения с AI-саммари | `feat/stage-26` → `main` | merged | `99cd3c175dec` | `69d6ea93213e` |
| [#31](https://github.com/avsuglobov/Var3-Qwen/pull/31) | Этап 25: экспорт и отчёты — CSV/XLSX 4 выгрузок, периодические email-отчёты, воронка/конверсии/активность | `feat/stage-25` → `main` | merged | `fb992f1c77b6` | `fa45f810b2b4` |
| [#30](https://github.com/avsuglobov/Var3-Qwen/pull/30) | Этап 24: календарь и напоминания — CalDAV-синк, серверный /api/calendar/ics, event.reminder через шину | `feat/stage-24` → `main` | merged | `ca0de5db8679` | `b8417ef73344` |
| [#29](https://github.com/avsuglobov/Var3-Qwen/pull/29) | Этап 23: шина событий и центр уведомлений — emitEvent, task.due-планировщик, /api/events, панель колокольчика | `feat/stage-23` → `main` | merged | `352944489460` | `4c2e8537b3fd` |
| [#28](https://github.com/avsuglobov/Var3-Qwen/pull/28) | Этап 22: входящий Telegram-канал — Bot API без новых зависимостей | `feat/stage-22` → `main` | merged | `7d60629aab97` | `12b4b9ddb372` |
| [#27](https://github.com/avsuglobov/Var3-Qwen/pull/27) | Этап 21: входящий email-канал — IMAP/SMTP без новых зависимостей | `feat/stage-21` → `main` | merged | `32ddf9849829` | `b64cd9e84b3d` |
| [#26](https://github.com/avsuglobov/Var3-Qwen/pull/26) | Этап 20: SMTP-уведомления — события, тумблеры, ключи в secrets.json | `feat/stage-20` → `main` | merged | `af0f4432a3d4` | `31595dd5f77f` |
| [#25](https://github.com/avsuglobov/Var3-Qwen/pull/25) | Этап 19: деплой-контур — standalone, Docker, .env.example, выключаемая /api/debug | `feat/stage-19` → `main` | merged | `6f737cae68e4` | `d404a0c6d567` |
| [#24](https://github.com/avsuglobov/Var3-Qwen/pull/24) | Этап 18: аккаунты и роли — вход по логину/паролю, admin/manager/viewer, lockout | `feat/stage-18` → `main` | merged | `62be9ee79366` | `fd01a21f1afa` |
| [#23](https://github.com/avsuglobov/Var3-Qwen/pull/23) | Этап 17: SQLite-хранилище вместо JSON (кросс-срез, полный e2e) | `feat/stage-17` → `main` | merged | `04c21c91dc2c` | `1bff6006dc68` |
| [#22](https://github.com/avsuglobov/Var3-Qwen/pull/22) | Этап 16: LLM для AI-сотрудников и диалогов | `feat/stage-16` → `main` | merged | `11c1f8220df4` | `659d0f932f3a` |
| [#21](https://github.com/avsuglobov/Var3-Qwen/pull/21) | Этап 15: защита API — PIN-сессия на все /api/*, экран AuthGate, «Заблокировать» в Настройках | `feat/stage-15` → `main` | merged | `100ad977c8f4` | `e7d3569a8b73` |
| [#20](https://github.com/avsuglobov/Var3-Qwen/pull/20) | Этап 14: UI авто-синхронизации — тумблер в карточке, приписка «(авто)» в журнале, интервал 15 минут фиксирован | `feat/stage-14` → `main` | merged | `09b8c3e6e888` | `9468c8b68955` |
| [#19](https://github.com/avsuglobov/Var3-Qwen/pull/19) | Этап 13: авто-синхронизация — планировщик 15 минут, блокировка параллельных прогонов, журнал как у ручных | `feat/stage-13` → `main` | merged | `86961eafff5f` | `d9d20270ba5d` |
| [#18](https://github.com/avsuglobov/Var3-Qwen/pull/18) | Этап 12: глубина sync — курсор инкремента, фильтр по дате изменения, пагинация до 250 | `feat/stage-12` → `main` | merged | `b60e666dba02` | `f22754e050c1` |
| [#17](https://github.com/avsuglobov/Var3-Qwen/pull/17) | Этап 11: первичная выдача токена amoCRM по коду авторизации — кнопка «Войти через amoCRM» | `feat/stage-11` → `main` | merged | `39e910a95eba` | `b38fc8a7af7b` |
| [#16](https://github.com/avsuglobov/Var3-Qwen/pull/16) | Этап 10: OAuth-автообновление токена amoCRM — долгоживущий токен стал необязательным | `feat/stage-10` → `main` | merged | `a632600f65b4` | `fbe2358b311c` |
| [#15](https://github.com/avsuglobov/Var3-Qwen/pull/15) | Этап 9: обмен данными — синхронизация переносит лиды из внешних сервисов в снимок | `feat/stage-9` → `main` | merged | `e52b0107b590` | `78728ffe28ec` |
| [#14](https://github.com/avsuglobov/Var3-Qwen/pull/14) | Этап 8: слой внешних интеграций — реальные адаптеры, ключи на сервере, журнал прогонов | `feat/stage-8` → `main` | merged | `eddc78fffa0a` | `2848bc6d43d3` |
| [#13](https://github.com/avsuglobov/Var3-Qwen/pull/13) | Этап 7: закрыты оставшиеся «Скоро» — пересчёт аналитики, тесты из хранилища, смена тарифа, подключение интеграций | `feat/stage-7` → `main` | merged | `589ef65efa42` | `7dd85e8b4ca4` |
| [#12](https://github.com/avsuglobov/Var3-Qwen/pull/12) | Этап 6: закрытие «Скоро» — вложения в диалоге, создание курсов, статус синхронизации CRM | `feat/stage-6` → `main` | merged | `bb7a6b9105f7` | `681d7f8c8f38` |
| [#11](https://github.com/avsuglobov/Var3-Qwen/pull/11) | Этап 5: финальный a11y-аудит (axe-core, reduced-motion, хардкод-цвета) | `feat/stage-5-final-audit` → `main` | merged | `6801678a09d1` | `1f9873bd937a` |
| [#10](https://github.com/avsuglobov/Var3-Qwen/pull/10) | Этап 4: REST-бэкенд вместо localStorage-адаптера | `feat/stage-4-rest-backend` → `main` | merged | `ccb24133637b` | `4ed26508ed75` |
| [#9](https://github.com/avsuglobov/Var3-Qwen/pull/9) | Этап 3, финальная группа: Интеграции, Настройки, Помощь (этап 3 завершён) | `feat/stage-3-system` → `main` | merged | `45b335cc1748` | `d43caec586e5` |
| [#8](https://github.com/avsuglobov/Var3-Qwen/pull/8) | Этап 3, группа «Служебные разделы»: /storage, /team, /supply, /training (тесты и PDF-сертификаты), /analytics (5 файлов) | `feat/stage-3-ops` → `main` | merged | `fb4f2805bb02` | `95675b263b89` |
| [#7](https://github.com/avsuglobov/Var3-Qwen/pull/7) | Этап 3, группа «Календарь и задачи»: /calendar — сетка, ближайшие события, экспорт .ics (RFC 5545); /tasks — KPI, список, доска приоритетов на dnd-kit (18 файлов) | `feat/stage-3-calendar` → `main` | merged | `23d926724e29` | `34a37c4c2549` |
| [#6](https://github.com/avsuglobov/Var3-Qwen/pull/6) | Этап 3, группа «Документы и согласование»: /docs — очередь согласования, PDF на jsPDF и печать, «Документ» из CRM (19 файлов) | `feat/stage-3-documents` → `main` | merged | `974a3dca2d0b` | `ce0069e49457` |
| [#5](https://github.com/avsuglobov/Var3-Qwen/pull/5) | Этап 3, группа «Лиды и импорт»: /leads — импорт .xlsx/.csv без библиотек, сопоставление колонок, пакетное создание, шаблон CSV, реактивация (22 файла) | `feat/stage-3-leads-import` → `main` | merged | `7a6e1541b782` | `f7bd716cd219` |
| [#4](https://github.com/avsuglobov/Var3-Qwen/pull/4) | Этап 3, группа «CRM»: журнал с инспектором лида, канбан на dnd-kit, таблица, лиды (19 файлов) | `feat/stage-3-crm` → `main` | merged | `2ab059fab49c` | `d5fbc3f18506` |
| [#3](https://github.com/avsuglobov/Var3-Qwen/pull/3) | Этап 3, группа «Диалоги»: единый inbox — список, переписка с режимами… | `feat/stage-3-dialogs` → `main` | merged | `2ac97533b5b7` | `c8754d38d07a` |
| [#2](https://github.com/avsuglobov/Var3-Qwen/pull/2) | Feat/stage 3 agents | `feat/stage-3-agents` → `main` | merged | `2f464dc20789` | `76ee650bce01` |
| [#1](https://github.com/avsuglobov/Var3-Qwen/pull/1) | Feat/stage 3 ai employees | `feat/stage-3-ai-employees` → `main` | merged | `a21fcff9f851` | `e25d9b3ede59` |

## Текущие открытые PR и проверки (2026-12-22 15:18 UTC)

| PR | Head SHA | Compare main ahead/behind | Файлы PR | Checks на HEAD |
|---|---|---:|---:|---|
| #125 | `c1d26c1c7993` | 15 / 15 | 69 | 34/34 success; docs/audits only; не слито. |
| #124 | `54e889a00f2d` | 17 / 15 | 12 | 1/1 check-run success; UI audit run #51073233102 внутренне содержит P1b fail=1 и P5 fail=1. |
| #123 | `b7a5938dce8c` | 222 / 35 | 170 | 26/27 check-runs success, 1 skipped; 1 296/1 296 tests PASS; W-3.1 PG16/17 8/8 на каждой версии; PR Draft. |
| #122 | `9c2ac6510656` | 14 / 91 | 7 | 0 check-runs; base — architecture branch; compare с текущим base branch 14/27. |
| #120 | `d4fcb0387cb4` | 123 / 15 | 46 | 23/23 success; зависимая ветка #119, +5 файлов к её HEAD. |
| #119 | `542e0900d22a` | 36 / 15 | 108 PR API (43 compare) | 23/23 success; расхождение PR files API / compare сохраняется. |
| #114 | `2135fca9c772` | 8 / 226 | 10 | 37/37 success; база сильно устарела. |
| #111 | `5ae25b90dce1` | 39 / 227 | 18 | 37/37 success; overlap с #119/#120. |
| #110 | `bf7a7ecf8701` | 2 / 227 | 2 | 35/36 success, 1 failure (W-1 legacy check, run #50634070434). |
| #109 | `395a748488b7` | 3 / 227 | 3 | 37/37 success. |
| #108 | `f7980988b3d6` | 4 / 227 | 4 | 37/37 success. |
| #107 | `2917eaaa31a8` | 8 / 227 | 4 | 37/37 success. |
| #106 | `efc2fedffb55` | 95 / 227 | 69 | 40/40 success; stale/overlapping branch. |

## Проверки текущих HEAD и сравнение с main (2026-12-22 15:18 UTC)

| PR | HEAD | Ahead / behind | Checks / важная граница |
|---|---|---:|---|
| [#125](https://github.com/avsuglobov/Var3-Qwen/pull/125) | `c1d26c1c7993` | 15 / 15 · 69 файлов | 34/34 check-runs success; только `docs/audits/`; findings не исправляют код main. |
| [#124](https://github.com/avsuglobov/Var3-Qwen/pull/124) | `54e889a00f2d` | 17 / 15 · 12 файлов | 1/1 check-run success, но UI audit run #51073233102 содержит P1b fail=1 и P5 fail=1. |
| [#123](https://github.com/avsuglobov/Var3-Qwen/pull/123) | `b7a5938dce8c` | 222 / 35 · 170 файлов | 26/27 check-runs success, 1 skipped; 1 296/1 296 tests PASS; W-3.1 PG16/17 8/8 на каждой версии. |
| [#122](https://github.com/avsuglobov/Var3-Qwen/pull/122) | `9c2ac6510656` | 14 / 91 · 7 файлов | 0 check-runs; base architecture branch, compare target 14/27. |
| [#120](https://github.com/avsuglobov/Var3-Qwen/pull/120) | `d4fcb0387cb4` | 123 / 15 · 46 файлов | 23/23 check-runs success; дочерняя ветка #119. |
| [#119](https://github.com/avsuglobov/Var3-Qwen/pull/119) | `542e0900d22a` | 36 / 15 · 43 compare-файла | 23/23 check-runs success; PR files API сообщает 108 файлов — расхождение сохраняется. |
| [#114](https://github.com/avsuglobov/Var3-Qwen/pull/114) | `2135fca9c772` | 8 / 226 · 10 файлов | 37/37 check-runs success; stale base. |
| [#111](https://github.com/avsuglobov/Var3-Qwen/pull/111) | `5ae25b90dce1` | 39 / 227 · 18 файлов | 37/37 check-runs success; overlap с #119/#120. |
| [#110](https://github.com/avsuglobov/Var3-Qwen/pull/110) | `bf7a7ecf8701` | 2 / 227 · 2 файла | 35/36 check-runs success; 1 failure — W-1 legacy check. |
| [#109](https://github.com/avsuglobov/Var3-Qwen/pull/109) | `395a748488b7` | 3 / 227 · 3 файла | 37/37 check-runs success. |
| [#108](https://github.com/avsuglobov/Var3-Qwen/pull/108) | `f7980988b3d6` | 4 / 227 · 4 файла | 37/37 check-runs success. |
| [#107](https://github.com/avsuglobov/Var3-Qwen/pull/107) | `2917eaaa31a8` | 8 / 227 · 4 файла | 37/37 check-runs success. |
| [#106](https://github.com/avsuglobov/Var3-Qwen/pull/106) | `efc2fedffb55` | 95 / 227 · 69 файлов | 40/40 check-runs success; stale/overlapping branch. |

## Особые зависимости
- PR #121 merged в main 21.12.2026; старый текст его PR body со статусом open/unmerged устарел.
- PR #122 открыт как Draft и направлен в ветку PR #121, а не непосредственно в main.
- PR #119 — интеграционный UI PR; часть дочерних PR #115–#117 закрыта через merge в его head branch. Это не автоматически означает merge в main.
- Повторное использование одной head-ветки в разных PR не означает идентичность запросов.


## Сверка 15:18 UTC

Исторический срез на 2026-12-22: 125 PR — 13 open, 109 merged, 3 closed-unmerged. Последующая актуализация 2026-12-23: 128 PR, 1 open Draft (#127), 114 merged, 13 closed-unmerged.


**Граница актуальности compare:** текущие таблицы сравнения измерены относительно `main@d15d4d1` до owner-doc refresh commit `264af713`; после этого main получил один owner-docs commit, поэтому current behind для общих ancestor на +1 выше, ahead не меняется. Статусы PR и HEAD проверены отдельно.

## Актуализация реестра — 2026-12-23

**Текущий main:** `d2580c7e8571705529320790cddd51af0bb97d23`. **История PR:** до #128 включительно; 114 merged, 1 open, 13 closed-unmerged.

| PR | Ветка | Текущее состояние | Результат |
|---|---|---|---|
| [#128](https://github.com/avsuglobov/Var3-Qwen/pull/128) | `audit/block-a-independent-security-audit-publication` | Merged | Docs-only Block A audit package, merge `6ed339438deeb512b1c935c3a16f3c8db1fabc52` |
| [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127) | `saas/w4-product-foundation` | **Open / Draft** | Единственный открытый PR; HEAD `51502aac2ab541d8d9f42b04ea1a25584f87d319`; 267 ahead / 85 behind; checks queued |
| [#126](https://github.com/avsuglobov/Var3-Qwen/pull/126) | `dependabot/npm_and_yarn/multi-a003bfd5f7` | Merged | parse5/jsdom dependency update; merge `60ac90792c9ff71dc6c9d874ff1d1b2a7b57dbc4` |
| [#125](https://github.com/avsuglobov/Var3-Qwen/pull/125) | `audit/comprehensive-runtime-verification-2026-12-22` | Merged | Docs-only run-001 publication; merge `4bc84e92f4c72a056a9b78c0041b4544a31e956a` |
| [#124](https://github.com/avsuglobov/Var3-Qwen/pull/124) | `ui/mobile-touch-polish` | Merged | UI mobile touch/text wrapping + audit tooling; merge `a16b573fa54942d387df4723622cce32c74b9a39` |
| [#123](https://github.com/avsuglobov/Var3-Qwen/pull/123) | `saas/w3-1-tenant-control-plane` | **Merged** | W-3.1 Tenant Control Plane; merge `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51` |
| [#122](https://github.com/avsuglobov/Var3-Qwen/pull/122) | `saas/product-foundation` | Closed / unmerged | Не считать принятым |
| [#120](https://github.com/avsuglobov/Var3-Qwen/pull/120) | `fix/ui-audit-harness-2026-12-21` | Closed / unmerged | Не считать принятым |
| [#119](https://github.com/avsuglobov/Var3-Qwen/pull/119) | `integration/ui-fw-2026-12-20` | Closed / unmerged | Не считать принятым |

Историческая таблица выше сохраняет ранние PR. Состояния #123–#128 в этой актуализации имеют приоритет над snapshot 2026-12-22.

## Полная актуализация PR — 2026-12-23 14:43 UTC

Pagination: page 1 = 100 PR, page 2 = 28 PR, page 3 = 0. Всего 128 PR: 114 merged, 13 closed-unmerged, 1 open Draft.

### Полный реестр всех PR (1–128)
| PR | Заголовок | Source → target | Автор | Created UTC | Merged / closed UTC | Статус | Merge commit |
|---|---|---|---|---|---|---|---|
| [#1](https://github.com/avsuglobov/Var3-Qwen/pull/1) | Feat/stage 3 ai employees | `feat/stage-3-ai-employees` → `main` | avsuglobov | 2026-11-23 11:44Z | 2026-11-23 11:45Z | merged | [`e25d9b3ede59`](https://github.com/avsuglobov/Var3-Qwen/commit/e25d9b3ede594056cbe0c3c0729229b6f0d28455) |
| [#2](https://github.com/avsuglobov/Var3-Qwen/pull/2) | Feat/stage 3 agents | `feat/stage-3-agents` → `main` | avsuglobov | 2026-11-23 14:20Z | 2026-11-23 14:20Z | merged | [`76ee650bce01`](https://github.com/avsuglobov/Var3-Qwen/commit/76ee650bce018ec43660ae5febc5702f400d4fab) |
| [#3](https://github.com/avsuglobov/Var3-Qwen/pull/3) | Этап 3, группа «Диалоги»: единый inbox — список, переписка с режимами… | `feat/stage-3-dialogs` → `main` | avsuglobov | 2026-11-24 03:06Z | 2026-11-24 03:07Z | merged | [`c8754d38d07a`](https://github.com/avsuglobov/Var3-Qwen/commit/c8754d38d07a58ec599642af406846393bb944fc) |
| [#4](https://github.com/avsuglobov/Var3-Qwen/pull/4) | Этап 3, группа «CRM»: журнал с инспектором лида, канбан на dnd-kit, таблица, лиды (19 файлов) | `feat/stage-3-crm` → `main` | avsuglobov | 2026-11-24 05:43Z | 2026-11-24 05:47Z | merged | [`d5fbc3f18506`](https://github.com/avsuglobov/Var3-Qwen/commit/d5fbc3f18506a5055d6d2bcf9f69aaa4fd79bcae) |
| [#5](https://github.com/avsuglobov/Var3-Qwen/pull/5) | Этап 3, группа «Лиды и импорт»: /leads — импорт .xlsx/.csv без библиотек, сопоставление колонок, пакетное создание, шаблон CSV, реактивация (22 файла) | `feat/stage-3-leads-import` → `main` | avsuglobov | 2026-11-24 05:43Z | 2026-11-24 05:48Z | merged | [`f7bd716cd219`](https://github.com/avsuglobov/Var3-Qwen/commit/f7bd716cd21956026db3f1ea37fa60204d2f6316) |
| [#6](https://github.com/avsuglobov/Var3-Qwen/pull/6) | Этап 3, группа «Документы и согласование»: /docs — очередь согласования, PDF на jsPDF и печать, «Документ» из CRM (19 файлов) | `feat/stage-3-documents` → `main` | avsuglobov | 2026-11-24 06:22Z | 2026-11-24 06:24Z | merged | [`ce0069e49457`](https://github.com/avsuglobov/Var3-Qwen/commit/ce0069e49457dd0c56b16804c995a7f72499a02d) |
| [#7](https://github.com/avsuglobov/Var3-Qwen/pull/7) | Этап 3, группа «Календарь и задачи»: /calendar — сетка, ближайшие события, экспорт .ics (RFC 5545); /tasks — KPI, список, доска приоритетов на dnd-kit (18 файлов) | `feat/stage-3-calendar` → `main` | avsuglobov | 2026-11-24 06:55Z | 2026-11-24 06:57Z | merged | [`34a37c4c2549`](https://github.com/avsuglobov/Var3-Qwen/commit/34a37c4c254980451cfb7cd9e7fd348aa972cc74) |
| [#8](https://github.com/avsuglobov/Var3-Qwen/pull/8) | Этап 3, группа «Служебные разделы»: /storage, /team, /supply, /training (тесты и PDF-сертификаты), /analytics (5 файлов) | `feat/stage-3-ops` → `main` | avsuglobov | 2026-11-24 08:14Z | 2026-11-24 09:53Z | merged | [`95675b263b89`](https://github.com/avsuglobov/Var3-Qwen/commit/95675b263b894ab1800fb3e2f6433057c70fe464) |
| [#9](https://github.com/avsuglobov/Var3-Qwen/pull/9) | Этап 3, финальная группа: Интеграции, Настройки, Помощь (этап 3 завершён) | `feat/stage-3-system` → `main` | avsuglobov | 2026-11-24 10:30Z | 2026-11-24 10:32Z | merged | [`d43caec586e5`](https://github.com/avsuglobov/Var3-Qwen/commit/d43caec586e511a455b37985e0ddfdab4b8221e9) |
| [#10](https://github.com/avsuglobov/Var3-Qwen/pull/10) | Этап 4: REST-бэкенд вместо localStorage-адаптера | `feat/stage-4-rest-backend` → `main` | avsuglobov | 2026-11-24 12:34Z | 2026-11-24 12:40Z | merged | [`4ed26508ed75`](https://github.com/avsuglobov/Var3-Qwen/commit/4ed26508ed752297cc94caf1f5e2bfc299efa582) |
| [#11](https://github.com/avsuglobov/Var3-Qwen/pull/11) | Этап 5: финальный a11y-аудит (axe-core, reduced-motion, хардкод-цвета) | `feat/stage-5-final-audit` → `main` | avsuglobov | 2026-11-24 13:21Z | 2026-11-24 13:30Z | merged | [`1f9873bd937a`](https://github.com/avsuglobov/Var3-Qwen/commit/1f9873bd937afa1772b5a09e2626a2d0931c4ca7) |
| [#12](https://github.com/avsuglobov/Var3-Qwen/pull/12) | Этап 6: закрытие «Скоро» — вложения в диалоге, создание курсов, статус синхронизации CRM | `feat/stage-6` → `main` | avsuglobov | 2026-11-25 02:44Z | 2026-11-25 02:49Z | merged | [`681d7f8c8f38`](https://github.com/avsuglobov/Var3-Qwen/commit/681d7f8c8f38a4f19c8dc4106962343bdcf1ad7f) |
| [#13](https://github.com/avsuglobov/Var3-Qwen/pull/13) | Этап 7: закрыты оставшиеся «Скоро» — пересчёт аналитики, тесты из хранилища, смена тарифа, подключение интеграций | `feat/stage-7` → `main` | avsuglobov | 2026-11-25 03:32Z | 2026-11-25 04:24Z | merged | [`7dd85e8b4ca4`](https://github.com/avsuglobov/Var3-Qwen/commit/7dd85e8b4ca49b071b645892a79622a846954650) |
| [#14](https://github.com/avsuglobov/Var3-Qwen/pull/14) | Этап 8: слой внешних интеграций — реальные адаптеры, ключи на сервере, журнал прогонов | `feat/stage-8` → `main` | avsuglobov | 2026-11-25 05:02Z | 2026-11-25 05:15Z | merged | [`2848bc6d43d3`](https://github.com/avsuglobov/Var3-Qwen/commit/2848bc6d43d3e6c4473600540f2f470ae32840a1) |
| [#15](https://github.com/avsuglobov/Var3-Qwen/pull/15) | Этап 9: обмен данными — синхронизация переносит лиды из внешних сервисов в снимок | `feat/stage-9` → `main` | avsuglobov | 2026-11-25 05:43Z | 2026-11-25 05:44Z | merged | [`78728ffe28ec`](https://github.com/avsuglobov/Var3-Qwen/commit/78728ffe28ec2471b7e082a04715834e3513ee14) |
| [#16](https://github.com/avsuglobov/Var3-Qwen/pull/16) | Этап 10: OAuth-автообновление токена amoCRM — долгоживущий токен стал необязательным | `feat/stage-10` → `main` | avsuglobov | 2026-11-25 06:04Z | 2026-11-25 06:14Z | merged | [`fbe2358b311c`](https://github.com/avsuglobov/Var3-Qwen/commit/fbe2358b311cc7ed8497099359f30be217343281) |
| [#17](https://github.com/avsuglobov/Var3-Qwen/pull/17) | Этап 11: первичная выдача токена amoCRM по коду авторизации — кнопка «Войти через amoCRM» | `feat/stage-11` → `main` | avsuglobov | 2026-11-26 00:39Z | 2026-11-26 00:41Z | merged | [`b38fc8a7af7b`](https://github.com/avsuglobov/Var3-Qwen/commit/b38fc8a7af7baeea2cd9767f0f9948cb18b3358d) |
| [#18](https://github.com/avsuglobov/Var3-Qwen/pull/18) | Этап 12: глубина sync — курсор инкремента, фильтр по дате изменения, пагинация до 250 | `feat/stage-12` → `main` | avsuglobov | 2026-11-26 01:44Z | 2026-11-26 01:45Z | merged | [`f22754e050c1`](https://github.com/avsuglobov/Var3-Qwen/commit/f22754e050c1dbe15638e03cbfd3c4ef559b30b9) |
| [#19](https://github.com/avsuglobov/Var3-Qwen/pull/19) | Этап 13: авто-синхронизация — планировщик 15 минут, блокировка параллельных прогонов, журнал как у ручных | `feat/stage-13` → `main` | avsuglobov | 2026-11-26 02:14Z | 2026-11-26 02:16Z | merged | [`d9d20270ba5d`](https://github.com/avsuglobov/Var3-Qwen/commit/d9d20270ba5dae29f62b3f91639988430be66263) |
| [#20](https://github.com/avsuglobov/Var3-Qwen/pull/20) | Этап 14: UI авто-синхронизации — тумблер в карточке, приписка «(авто)» в журнале, интервал 15 минут фиксирован | `feat/stage-14` → `main` | avsuglobov | 2026-11-26 03:06Z | 2026-11-26 03:06Z | merged | [`9468c8b68955`](https://github.com/avsuglobov/Var3-Qwen/commit/9468c8b6895528a94f822fce20602584460d4e99) |
| [#21](https://github.com/avsuglobov/Var3-Qwen/pull/21) | Этап 15: защита API — PIN-сессия на все /api/*, экран AuthGate, «Заблокировать» в Настройках | `feat/stage-15` → `main` | avsuglobov | 2026-11-26 04:59Z | 2026-11-26 05:19Z | merged | [`e7d3569a8b73`](https://github.com/avsuglobov/Var3-Qwen/commit/e7d3569a8b73104896c4f242bc99068803eac698) |
| [#22](https://github.com/avsuglobov/Var3-Qwen/pull/22) | Этап 16: LLM для AI-сотрудников и диалогов | `feat/stage-16` → `main` | avsuglobov | 2026-11-27 05:15Z | 2026-11-27 05:23Z | merged | [`659d0f932f3a`](https://github.com/avsuglobov/Var3-Qwen/commit/659d0f932f3a8f14301eaf2b28a05f4acb21d365) |
| [#23](https://github.com/avsuglobov/Var3-Qwen/pull/23) | Этап 17: SQLite-хранилище вместо JSON (кросс-срез, полный e2e) | `feat/stage-17` → `main` | avsuglobov | 2026-11-27 06:08Z | 2026-11-27 06:09Z | merged | [`1bff6006dc68`](https://github.com/avsuglobov/Var3-Qwen/commit/1bff6006dc68121a9e55e0bb039e711fc9b99c1b) |
| [#24](https://github.com/avsuglobov/Var3-Qwen/pull/24) | Этап 18: аккаунты и роли — вход по логину/паролю, admin/manager/viewer, lockout | `feat/stage-18` → `main` | avsuglobov | 2026-11-28 05:26Z | 2026-11-28 05:26Z | merged | [`fd01a21f1afa`](https://github.com/avsuglobov/Var3-Qwen/commit/fd01a21f1afaed92baa324b42d8b2a05dae74b10) |
| [#25](https://github.com/avsuglobov/Var3-Qwen/pull/25) | Этап 19: деплой-контур — standalone, Docker, .env.example, выключаемая /api/debug | `feat/stage-19` → `main` | avsuglobov | 2026-11-28 05:38Z | 2026-11-28 05:38Z | merged | [`d404a0c6d567`](https://github.com/avsuglobov/Var3-Qwen/commit/d404a0c6d567d04d108e2f81f7ecac4fce8cf74f) |
| [#26](https://github.com/avsuglobov/Var3-Qwen/pull/26) | Этап 20: SMTP-уведомления — события, тумблеры, ключи в secrets.json | `feat/stage-20` → `main` | avsuglobov | 2026-11-28 06:27Z | 2026-11-28 06:27Z | merged | [`31595dd5f77f`](https://github.com/avsuglobov/Var3-Qwen/commit/31595dd5f77f30afa9128129aac2e7aa4dce9430) |
| [#27](https://github.com/avsuglobov/Var3-Qwen/pull/27) | Этап 21: входящий email-канал — IMAP/SMTP без новых зависимостей | `feat/stage-21` → `main` | avsuglobov | 2026-11-28 07:39Z | 2026-11-28 07:39Z | merged | [`b64cd9e84b3d`](https://github.com/avsuglobov/Var3-Qwen/commit/b64cd9e84b3d2edcc26813c93a79353dc578484b) |
| [#28](https://github.com/avsuglobov/Var3-Qwen/pull/28) | Этап 22: входящий Telegram-канал — Bot API без новых зависимостей | `feat/stage-22` → `main` | avsuglobov | 2026-11-29 02:11Z | 2026-11-29 02:12Z | merged | [`12b4b9ddb372`](https://github.com/avsuglobov/Var3-Qwen/commit/12b4b9ddb3727734b2171dbf701cf341dd1529ce) |
| [#29](https://github.com/avsuglobov/Var3-Qwen/pull/29) | Этап 23: шина событий и центр уведомлений — emitEvent, task.due-планировщик, /api/events, панель колокольчика | `feat/stage-23` → `main` | avsuglobov | 2026-11-29 02:50Z | 2026-11-29 02:51Z | merged | [`4c2e8537b3fd`](https://github.com/avsuglobov/Var3-Qwen/commit/4c2e8537b3fde560df297d9f0c23d0828716475e) |
| [#30](https://github.com/avsuglobov/Var3-Qwen/pull/30) | Этап 24: календарь и напоминания — CalDAV-синк, серверный /api/calendar/ics, event.reminder через шину | `feat/stage-24` → `main` | avsuglobov | 2026-11-29 05:20Z | 2026-11-29 05:26Z | merged | [`b8417ef73344`](https://github.com/avsuglobov/Var3-Qwen/commit/b8417ef73344aab282d36562205e29c5383428f3) |
| [#31](https://github.com/avsuglobov/Var3-Qwen/pull/31) | Этап 25: экспорт и отчёты — CSV/XLSX 4 выгрузок, периодические email-отчёты, воронка/конверсии/активность | `feat/stage-25` → `main` | avsuglobov | 2026-11-29 05:59Z | 2026-11-29 06:24Z | merged | [`fa45f810b2b4`](https://github.com/avsuglobov/Var3-Qwen/commit/fa45f810b2b4979a5b7e5353a16b8c41be3113d3) |
| [#32](https://github.com/avsuglobov/Var3-Qwen/pull/32) | Этап 26: полнотекстовый поиск и документы — FTS5, палитра ⌘K, вложения с AI-саммари | `feat/stage-26` → `main` | avsuglobov | 2026-11-29 07:43Z | 2026-11-29 07:48Z | merged | [`69d6ea93213e`](https://github.com/avsuglobov/Var3-Qwen/commit/69d6ea93213ecf0726b5887ba2c3a9b8ffb58913) |
| [#33](https://github.com/avsuglobov/Var3-Qwen/pull/33) | Этап 27: автоматизации (workflow) — правила «триггер → условие → действие» на шине этапа 23 | `feat/stage-27` → `main` | avsuglobov | 2026-11-29 08:37Z | 2026-11-29 08:37Z | merged | [`2ee85da0a5ba`](https://github.com/avsuglobov/Var3-Qwen/commit/2ee85da0a5ba0ed6b6c2d64ea90226a75dd07993) |
| [#34](https://github.com/avsuglobov/Var3-Qwen/pull/34) | Этап 28: открытый API — ключи на пользователя, REST v1, rate limiting, аудит | `feat/stage-28` → `main` | avsuglobov | 2026-11-29 11:08Z | 2026-11-29 11:31Z | merged | [`f67eed6fdd3f`](https://github.com/avsuglobov/Var3-Qwen/commit/f67eed6fdd3fe4c30da0b3dad7db67ede8b4889d) |
| [#35](https://github.com/avsuglobov/Var3-Qwen/pull/35) | Этап 29: безопасность и эксплуатация — 2FA, сессии, бэкапы, health-метрики | `feat/stage-29` → `main` | avsuglobov | 2026-11-29 12:08Z | 2026-11-29 12:14Z | merged | [`6eb71a393172`](https://github.com/avsuglobov/Var3-Qwen/commit/6eb71a3931724f313ba3873fede70e58f8200542) |
| [#36](https://github.com/avsuglobov/Var3-Qwen/pull/36) | Этап 30: голос и мультимодальность — STT, vision-анализ изображений | `feat/stage-30` → `main` | avsuglobov | 2026-11-29 12:44Z | 2026-11-29 12:45Z | merged | [`60eaec25969d`](https://github.com/avsuglobov/Var3-Qwen/commit/60eaec25969d23bf20529ceebdb7876cdf526ec1) |
| [#37](https://github.com/avsuglobov/Var3-Qwen/pull/37) | Полировка после этапа 30: lint=0, DEPLOY.md, DEMO.md, перенос amoCRM/биллинга на этапы 31+ | `chore/polish` → `main` | avsuglobov | 2026-11-30 02:30Z | 2026-11-30 02:34Z | merged | [`ce0584ffc7b2`](https://github.com/avsuglobov/Var3-Qwen/commit/ce0584ffc7b2be3e7231ba2f04031f1f7fccad16) |
| [#38](https://github.com/avsuglobov/Var3-Qwen/pull/38) | Аудит этапов 23–30: два исправления — CSV-инъекция формул и дубликаты вложений в FTS-индексе | `fix/audit-2330` → `main` | avsuglobov | 2026-11-30 02:55Z | 2026-11-30 02:56Z | merged | [`0ee6d19b57b3`](https://github.com/avsuglobov/Var3-Qwen/commit/0ee6d19b57b3fe53714f41ad289cea1043634468) |
| [#39](https://github.com/avsuglobov/Var3-Qwen/pull/39) | CHANGELOG v1.0.0 — первый релизный тег | `docs/changelog-v1` → `main` | avsuglobov | 2026-11-30 05:00Z | 2026-11-30 05:00Z | merged | [`9c33fb9aedcf`](https://github.com/avsuglobov/Var3-Qwen/commit/9c33fb9aedcf17865a28aa62d73186419fca352b) |
| [#40](https://github.com/avsuglobov/Var3-Qwen/pull/40) | ROADMAP: черновик этапов 31+ (amoCRM-чек-лист, биллинг, вебхуки) + фикс строки этапа 28 | `docs/roadmap-31plus` → `main` | avsuglobov | 2026-11-30 05:04Z | 2026-11-30 05:04Z | merged | [`1cf41997b906`](https://github.com/avsuglobov/Var3-Qwen/commit/1cf41997b906eab1c8ed39f0145f2f6c004b2aa0) |
| [#41](https://github.com/avsuglobov/Var3-Qwen/pull/41) | Харденинг после аудита + DR-репетиция восстановления (TOTP replay, webhook-обрезка, Retry-After) | `chore/hardening-31prep` → `main` | avsuglobov | 2026-11-30 05:36Z | 2026-11-30 05:36Z | merged | [`709614d9dd02`](https://github.com/avsuglobov/Var3-Qwen/commit/709614d9dd02d62bb44b70b85464778582ca28e8) |
| [#42](https://github.com/avsuglobov/Var3-Qwen/pull/42) | Этап 31: биллинг-заглушка — QR-счета и оплата переводом по карте | `feat/billing-qr` → `main` | avsuglobov | 2026-11-30 07:52Z | 2026-11-30 07:52Z | merged | [`599513d260a2`](https://github.com/avsuglobov/Var3-Qwen/commit/599513d260a253426dbf4daa65688c0e960d94a5) |
| [#43](https://github.com/avsuglobov/Var3-Qwen/pull/43) | Стабилизация e2e-цепочки: favicon-404, зависание экрана входа, гонки переключателей | `fix/e2e-chain-flakes` → `main` | avsuglobov | 2026-11-30 11:48Z | 2026-11-30 11:48Z | merged | [`356703c88f53`](https://github.com/avsuglobov/Var3-Qwen/commit/356703c88f53241753ec65f3467324723ad9fab4) |
| [#44](https://github.com/avsuglobov/Var3-Qwen/pull/44) | download/index.html — страница «проект сейчас» (этап 31, релиз 1.0.0) | `update/index-current-state` → `main` | avsuglobov | 2026-11-30 12:13Z | 2026-11-30 12:13Z | merged | [`44b93860a272`](https://github.com/avsuglobov/Var3-Qwen/commit/44b93860a2728f6dbd01de7512458f84360374b6) |
| [#45](https://github.com/avsuglobov/Var3-Qwen/pull/45) | Диагностика: 4 стабилизационных исправления (календарь/TZ, DnD CRM, маскирование amoCRM, e2e-календарь) | `fix/diag-4-stability` → `main` | avsuglobov | 2026-12-01 00:37Z | 2026-12-01 00:38Z | merged | [`7a681d5634e1`](https://github.com/avsuglobov/Var3-Qwen/commit/7a681d5634e1558548feaac086681f51b76d58dd) |
| [#46](https://github.com/avsuglobov/Var3-Qwen/pull/46) | Дизайн-правки: accent-токен, кегль 12px, chart-human, PageHeader, подпись бренда | `fix/ui-design-5-edits` → `main` | avsuglobov | 2026-12-01 01:09Z | 2026-12-01 02:10Z | merged | [`d64cd26a24cc`](https://github.com/avsuglobov/Var3-Qwen/commit/d64cd26a24cc8e1d1544c77c8efd87281791776a) |
| [#47](https://github.com/avsuglobov/Var3-Qwen/pull/47) | Чистый старт (этап 31): демо-данные только по явному запросу, честные «В разработке» | `feat/clean-start` → `main` | avsuglobov | 2026-12-01 05:55Z | 2026-12-01 06:43Z | merged | [`4d2de5506e9a`](https://github.com/avsuglobov/Var3-Qwen/commit/4d2de5506e9a9318a965aa34e7c992b95448ca45) |
| [#48](https://github.com/avsuglobov/Var3-Qwen/pull/48) | Этап 32: инвентарь «В разработке» — единый реестр lib/wip.ts и карточ… | `feat/stage-32` → `main` | avsuglobov | 2026-12-01 07:21Z | 2026-12-01 07:21Z | merged | [`e60d441c44a9`](https://github.com/avsuglobov/Var3-Qwen/commit/e60d441c44a995e07b36885cda566bc697bcf804) |
| [#49](https://github.com/avsuglobov/Var3-Qwen/pull/49) | Дизайн-правки, раунд 3: цвет «Человека», один заголовок «Диалогов», м… | `feat/design-round-3` → `main` | avsuglobov | 2026-12-02 00:45Z | 2026-12-02 00:45Z | merged | [`b161ba273e01`](https://github.com/avsuglobov/Var3-Qwen/commit/b161ba273e01901cd06e87886c53936e9c950245) |
| [#50](https://github.com/avsuglobov/Var3-Qwen/pull/50) | Этап 33: аналитика на реальных диалогах — разбор и «Качество цепочки» без демо-выборки | `feat/stage-33` → `main` | avsuglobov | 2026-12-02 01:26Z | 2026-12-02 01:27Z | merged | [`caa95d309008`](https://github.com/avsuglobov/Var3-Qwen/commit/caa95d309008fb8286754c09dfeb0a6b797bbcfa) |
| [#51](https://github.com/avsuglobov/Var3-Qwen/pull/51) | Этап 34: выгрузка лидов наружу и входящие вебхуки | `feat/stage-34` → `main` | avsuglobov | 2026-12-02 02:04Z | 2026-12-02 02:04Z | merged | [`114e7242cb76`](https://github.com/avsuglobov/Var3-Qwen/commit/114e7242cb76c67357009458dc7b861696445523) |
| [#52](https://github.com/avsuglobov/Var3-Qwen/pull/52) | ci: обновить actions до версий на Node.js 24 (checkout v5, setup-node… | `ci/node24-actions` → `main` | avsuglobov | 2026-12-11 02:10Z | 2026-12-11 02:18Z | merged | [`3a83e0cf7a68`](https://github.com/avsuglobov/Var3-Qwen/commit/3a83e0cf7a683d94d9ced7d5b7168bee6d788420) |
| [#53](https://github.com/avsuglobov/Var3-Qwen/pull/53) | Bump cross-spawn from 7.0.6 to 7.1.2 in /web | `dependabot/npm_and_yarn/web/cross-spawn-7.1.2` → `main` | dependabot[bot] | 2026-12-11 07:48Z | 2026-12-11 07:56Z | merged | [`fa72200e4cdf`](https://github.com/avsuglobov/Var3-Qwen/commit/fa72200e4cdf09072b2dcd43f5029b6e38a1b0da) |
| [#54](https://github.com/avsuglobov/Var3-Qwen/pull/54) | Bump minimatch from 11.0.9 to 11.0.12 in /web | `dependabot/npm_and_yarn/web/minimatch-11.0.12` → `main` | dependabot[bot] | 2026-12-11 07:48Z | 2026-12-11 07:57Z | merged | [`df0e372fab8a`](https://github.com/avsuglobov/Var3-Qwen/commit/df0e372fab8af2a52c66fe4d28900af2d4c8991c) |
| [#55](https://github.com/avsuglobov/Var3-Qwen/pull/55) | fix(security): restore stage 2 security hardening | `etap2-restore` → `main` | avsuglobov | 2026-12-13 07:00Z | 2026-12-14 05:14Z | merged | [`5de4dca6ed19`](https://github.com/avsuglobov/Var3-Qwen/commit/5de4dca6ed197980dca7d23d52d6f69cd09d65c0) |
| [#56](https://github.com/avsuglobov/Var3-Qwen/pull/56) | docs: add SaaS roadmap and PostgreSQL remediation plan | `docs/saas-roadmap` → `main` | avsuglobov | 2026-12-14 11:36Z | 2026-12-14 11:36Z | merged | [`58e1e7818be9`](https://github.com/avsuglobov/Var3-Qwen/commit/58e1e7818be9294310ae5302f575c5b77651a600) |
| [#57](https://github.com/avsuglobov/Var3-Qwen/pull/57) | docs: add centralized SaaS control plane architecture | `docs/saas-control-plane` → `main` | avsuglobov | 2026-12-14 14:20Z | 2026-12-14 14:20Z | merged | [`22bc3014ee36`](https://github.com/avsuglobov/Var3-Qwen/commit/22bc3014ee36d78a9e53edb1b1ccb65d2598e359) |
| [#58](https://github.com/avsuglobov/Var3-Qwen/pull/58) | docs: record Transactional Core architecture decision | `docs/transactional-core-architecture` → `main` | avsuglobov | 2026-12-15 05:38Z | 2026-12-15 05:38Z | merged | [`13a13dcdd367`](https://github.com/avsuglobov/Var3-Qwen/commit/13a13dcdd36749b759a915612a3653843f0005db) |
| [#59](https://github.com/avsuglobov/Var3-Qwen/pull/59) | docs(architecture): add Transactional Core implementation specification v1.0.1 | `docs/transactional-core-implementation-v1.0.1-full` → `main` | avsuglobov | 2026-12-15 16:52Z | 2026-12-15 16:57Z | merged | [`e7ee49d6c680`](https://github.com/avsuglobov/Var3-Qwen/commit/e7ee49d6c680de197eb8842ac1df27c7cd5673ae) |
| [#60](https://github.com/avsuglobov/Var3-Qwen/pull/60) | fix(storage): preserve blobs when writing user preferences | `hotfix/prefs-gc-p0-main-sync` → `main` | avsuglobov | 2026-12-16 04:40Z | 2026-12-16 04:55Z | merged | [`d37d06761627`](https://github.com/avsuglobov/Var3-Qwen/commit/d37d067616273879e5852e7a036be2ad80f657bc) |
| [#61](https://github.com/avsuglobov/Var3-Qwen/pull/61) | W-0.1: Infrastructure Readiness — staging PG16/17, L1 264x2 PASS, PITR + Restore Drill, мониторинг, CI | `infra/w-0.1-readiness` → `main` | avsuglobov | 2026-12-16 05:59Z | 2026-12-16 13:33Z | merged | [`a18e8f99d78f`](https://github.com/avsuglobov/Var3-Qwen/commit/a18e8f99d78fe76021c34205e7a9c71180e4fd61) |
| [#62](https://github.com/avsuglobov/Var3-Qwen/pull/62) | ci(w01): подключить обязательные WAL, monitoring и cleanup gates | `fix/w01-required-ci-gates` → `main` | avsuglobov | 2026-12-16 13:35Z | 2026-12-16 13:55Z | merged | [`a7f2d29224fd`](https://github.com/avsuglobov/Var3-Qwen/commit/a7f2d29224fd290f41643e27cada8fd6430ef6c0) |
| [#63](https://github.com/avsuglobov/Var3-Qwen/pull/63) | W-0.2: закрытие OAD-01…OAD-04 — комплект архитектурных решений v1.0 (docs-only, READY, merge не выполняется) | `architecture/w-0.2-oad-decisions` → `main` | avsuglobov | 2026-12-16 15:06Z | 2026-12-16 15:10Z | merged | [`b1dfd3bc5431`](https://github.com/avsuglobov/Var3-Qwen/commit/b1dfd3bc5431e779a940dc438a419409eb2093f2) |
| [#64](https://github.com/avsuglobov/Var3-Qwen/pull/64) | feat(database): implement W-1 Database Foundation | `implementation/w-1-database-foundation` → `main` | avsuglobov | 2026-12-16 20:33Z | 2026-12-17 00:27Z | merged | [`d75f0f07358d`](https://github.com/avsuglobov/Var3-Qwen/commit/d75f0f07358d8d17023f119b717233171718dca0) |
| [#65](https://github.com/avsuglobov/Var3-Qwen/pull/65) | docs(w-2.0): publish readiness documents and fix booking ID collision | `docs/w2-0-readiness-publication` → `main` | avsuglobov | 2026-12-17 02:47Z | 2026-12-17 05:31Z | merged | [`86271a12aaa7`](https://github.com/avsuglobov/Var3-Qwen/commit/86271a12aaa756fb73ef56079bdacb4966baee31) |
| [#66](https://github.com/avsuglobov/Var3-Qwen/pull/66) | docs(w2-0): finalize W-2.0 closeout and publish independent audit | `close/w2-0-final-acceptance` → `main` | avsuglobov | 2026-12-17 07:34Z | 2026-12-17 07:38Z | merged | [`75a850e5eddf`](https://github.com/avsuglobov/Var3-Qwen/commit/75a850e5eddf1c6587073c01b4001ff35e26f349) |
| [#67](https://github.com/avsuglobov/Var3-Qwen/pull/67) | W-2.1.0: publish canonical TAC provisioning design and accept OD-08 | `close/w2-1-0-formal-acceptance` → `main` | avsuglobov | 2026-12-17 11:37Z | 2026-12-17 11:41Z | merged | [`1b0ae9e52c69`](https://github.com/avsuglobov/Var3-Qwen/commit/1b0ae9e52c691c5c8f3e4e6ff1369d5c79b1656a) |
| [#68](https://github.com/avsuglobov/Var3-Qwen/pull/68) | W-2.1.0: record formal acceptance and W-2.1.1 gate | `close/w2-1-0-acceptance-record` → `main` | avsuglobov | 2026-12-17 11:45Z | 2026-12-17 11:48Z | merged | [`083ea2156c8c`](https://github.com/avsuglobov/Var3-Qwen/commit/083ea2156c8c471203fb444644dd2baa01823dee) |
| [#69](https://github.com/avsuglobov/Var3-Qwen/pull/69) | W-2.1.1a: TAC provisioning adapter (TC-0301) — trusted separate operation, psycopg bind parameters, fail-closed | `implementation/w2-1-1a-tac-provisioning-adapter` → `main` | avsuglobov | 2026-12-17 12:42Z | 2026-12-17 15:58Z | merged | [`ea470ad2de3c`](https://github.com/avsuglobov/Var3-Qwen/commit/ea470ad2de3cb564f76adacae588fde49da0fd66) |
| [#70](https://github.com/avsuglobov/Var3-Qwen/pull/70) | W-2.1.1b.0: readiness audit, OD-03/04/05 analysis, draft spec/test-matrix/manifest (docs-only; NOT MERGED until owner review) | `audit/w2-1-1b-readiness` → `main` | avsuglobov | 2026-12-18 02:48Z | 2026-12-18 10:59Z | merged | [`6a743a1d4f95`](https://github.com/avsuglobov/Var3-Qwen/commit/6a743a1d4f9548231b57ed8520ae458a25ba4e00) |
| [#71](https://github.com/avsuglobov/Var3-Qwen/pull/71) | W-2.1.1b: owner decision register for OD-03/04/05 and OFQ-1…4 | `owner/w2-1-1b-owner-decisions` → `main` | avsuglobov | 2026-12-18 11:06Z | 2026-12-18 11:40Z | merged | [`e8470daa0032`](https://github.com/avsuglobov/Var3-Qwen/commit/e8470daa00325ff82365370bc473980beb8f49d2) |
| [#72](https://github.com/avsuglobov/Var3-Qwen/pull/72) | OFQ-1: draft corrective SQL wave specification and acceptance plan | `spec/ofq1-corrective-sql-wave` → `main` | avsuglobov | 2026-12-18 11:41Z | 2026-12-18 12:12Z | merged | [`556f0b6c89c9`](https://github.com/avsuglobov/Var3-Qwen/commit/556f0b6c89c93b4c2a26240fd35ddbe462ee3d0b) |
| [#73](https://github.com/avsuglobov/Var3-Qwen/pull/73) | OFQ-1: close corrective-wave design blockers | `spec/ofq1-blocker-closure` → `main` | avsuglobov | 2026-12-18 12:18Z | 2026-12-18 12:29Z | merged | [`98fb2413f096`](https://github.com/avsuglobov/Var3-Qwen/commit/98fb2413f096ef47c1e5515f6bdc04fcf1126771) |
| [#74](https://github.com/avsuglobov/Var3-Qwen/pull/74) | OFQ-1: define B-01 target database topology before launch | `audit/ofq1-b01-topology-evidence` → `main` | avsuglobov | 2026-12-18 12:45Z | 2026-12-18 13:04Z | merged | [`8d5cbfb292bb`](https://github.com/avsuglobov/Var3-Qwen/commit/8d5cbfb292bb32ed6359e20f7db082c2c87350d6) |
| [#75](https://github.com/avsuglobov/Var3-Qwen/pull/75) | OFQ-1: define B-02 corrective journal atomicity and recovery | `spec/ofq1-b02-corrective-journal` → `main` | avsuglobov | 2026-12-18 13:05Z | 2026-12-18 13:17Z | merged | [`a5d76c4e78b8`](https://github.com/avsuglobov/Var3-Qwen/commit/a5d76c4e78b829cea2566eae3828acf0085c1305) |
| [#76](https://github.com/avsuglobov/Var3-Qwen/pull/76) | OFQ-1: define B-03 corrective runner trust model | `spec/ofq1-b03-runner-trust-model` → `main` | avsuglobov | 2026-12-18 13:19Z | 2026-12-19 06:01Z | merged | [`e062588b7834`](https://github.com/avsuglobov/Var3-Qwen/commit/e062588b783453c4c063611a611637e2362419c9) |
| [#77](https://github.com/avsuglobov/Var3-Qwen/pull/77) | OFQ-1: require pre-bootstrapped corrective journal | `fix/ofq1-f11-prebootstrap-journal` → `main` | avsuglobov | 2026-12-18 14:25Z | 2026-12-19 06:01Z | merged | [`093a2131baa5`](https://github.com/avsuglobov/Var3-Qwen/commit/093a2131baa5d5cb25e0da57461222afef48021f) |
| [#78](https://github.com/avsuglobov/Var3-Qwen/pull/78) | docs(security): prepare OFQ-1 independent review package v2 | `docs/ofq1-independent-security-review-v2` → `main` | avsuglobov | 2026-12-18 14:44Z | 2026-12-19 06:01Z | merged | [`ce92c53cd53b`](https://github.com/avsuglobov/Var3-Qwen/commit/ce92c53cd53bfbee1cd58dc212b05710a77d0dd0) |
| [#79](https://github.com/avsuglobov/Var3-Qwen/pull/79) | docs(security): prepare external OFQ-1 audit kit v3 | `docs/ofq1-external-audit-kit-v3` → `main` | avsuglobov | 2026-12-18 15:03Z | 2026-12-19 06:01Z | merged | [`a9ee02e5f632`](https://github.com/avsuglobov/Var3-Qwen/commit/a9ee02e5f632e8b85e125d8d548c02243514af9b) |
| [#80](https://github.com/avsuglobov/Var3-Qwen/pull/80) | feat(txcore): begin OFQ-1 B-08 implementation with read-only preflight | `implementation/ofq1-b08-core` → `main` | avsuglobov | 2026-12-18 15:08Z | 2026-12-19 06:17Z | merged | [`3e3cacc8c1ef`](https://github.com/avsuglobov/Var3-Qwen/commit/3e3cacc8c1ef8e633d62bc896cc653bd592224c4) |
| [#81](https://github.com/avsuglobov/Var3-Qwen/pull/81) | docs(security): close OFQ-1 B-08.2 trust contracts | `security/ofq1-b08-2-contract-closure` → `main` | avsuglobov | 2026-12-19 06:25Z | 2026-12-19 06:52Z | merged | [`bcb4da663825`](https://github.com/avsuglobov/Var3-Qwen/commit/bcb4da663825de4631408a2320a4e44ff16df8b1) |
| [#82](https://github.com/avsuglobov/Var3-Qwen/pull/82) | feat(security): bind OFQ-1 approvals to execution attempts | `security/ofq1-b08-2-1-approval-audit` → `main` | avsuglobov | 2026-12-19 06:31Z | 2026-12-19 06:52Z | merged | [`b288dc33a5ed`](https://github.com/avsuglobov/Var3-Qwen/commit/b288dc33a5ed8c0f8668eba1df96136a5d33ae12) |
| [#83](https://github.com/avsuglobov/Var3-Qwen/pull/83) | feat(security): verify signed sequence-bound OFQ-1 audit acknowledgements | `security/ofq1-b08-2-2-signed-audit-ack` → `main` | avsuglobov | 2026-12-19 06:54Z | 2026-12-19 07:19Z | merged | [`f8d0ec12be8d`](https://github.com/avsuglobov/Var3-Qwen/commit/f8d0ec12be8d460913d5171e9aa7437576a2aca6) |
| [#84](https://github.com/avsuglobov/Var3-Qwen/pull/84) | feat(security): define authenticated OFQ-1 audit cursor contract | `security/ofq1-b08-2-3-authenticated-audit-cursor` → `main` | avsuglobov | 2026-12-19 07:22Z | 2026-12-19 07:31Z | merged | [`a5160c57a6f5`](https://github.com/avsuglobov/Var3-Qwen/commit/a5160c57a6f59eb1e3d8a50da31483b18dd6bdd6) |
| [#85](https://github.com/avsuglobov/Var3-Qwen/pull/85) | feat(security): reconcile uncertain OFQ-1 audit cursor advances | `security/ofq1-b08-2-4-cursor-advance-recovery` → `main` | avsuglobov | 2026-12-19 07:32Z | 2026-12-19 07:46Z | merged | [`2fffe5564b39`](https://github.com/avsuglobov/Var3-Qwen/commit/2fffe5564b39b2eeb148da701cd5091c87c8aaf2) |
| [#86](https://github.com/avsuglobov/Var3-Qwen/pull/86) | OFQ-1 B-08.2.5: signed audit provider recovery contract | `security/ofq1-b08-2-5-audit-provider-recovery` → `main` | avsuglobov | 2026-12-19 07:58Z | 2026-12-19 08:01Z | merged | [`e9c72dcd79fe`](https://github.com/avsuglobov/Var3-Qwen/commit/e9c72dcd79fe860cbe4730ffa5c17827390349ac) |
| [#87](https://github.com/avsuglobov/Var3-Qwen/pull/87) | OFQ-1 B-08.2.6: FOUND audit ACK retrieval and verification | `security/ofq1-b08-2-6-found-ack-recovery` → `main` | avsuglobov | 2026-12-19 08:03Z | 2026-12-19 08:07Z | merged | [`87f634595062`](https://github.com/avsuglobov/Var3-Qwen/commit/87f6345950628a6bddc6e9b43616fca0781c227e) |
| [#88](https://github.com/avsuglobov/Var3-Qwen/pull/88) | OFQ-1 B-08.2.7: classify cursor after FOUND ACK | `security/ofq1-b08-2-7-found-ack-cursor-recovery` → `main` | avsuglobov | 2026-12-19 10:43Z | 2026-12-19 10:51Z | merged | [`3026e40414d3`](https://github.com/avsuglobov/Var3-Qwen/commit/3026e40414d30e7fd5a7050c6b3bb53abc507c5c) |
| [#89](https://github.com/avsuglobov/Var3-Qwen/pull/89) | OFQ-1 B-08.2.8: orchestrate FOUND ACK cursor recovery | `security/ofq1-b08-2-8-found-ack-cursor-orchestration` → `main` | avsuglobov | 2026-12-19 10:51Z | 2026-12-19 11:07Z | merged | [`3e1a1fdb7518`](https://github.com/avsuglobov/Var3-Qwen/commit/3e1a1fdb751875d8379543ef66f5a6a524badf63) |
| [#90](https://github.com/avsuglobov/Var3-Qwen/pull/90) | OFQ-1 B-08.2.9: define external execution-hold contract | `security/ofq1-b08-2-9-execution-hold-contract` → `main` | avsuglobov | 2026-12-19 11:08Z | 2026-12-19 11:12Z | merged | [`699770779ab8`](https://github.com/avsuglobov/Var3-Qwen/commit/699770779ab8bff92a923aad0c24d1d6856cfd56) |
| [#91](https://github.com/avsuglobov/Var3-Qwen/pull/91) | docs(OFQ-1): define execution hold enforcement boundary | `security/ofq1-b08-2-10-hold-enforcement-boundary` → `main` | avsuglobov | 2026-12-19 11:12Z | 2026-12-19 11:12Z | merged | [`2f6c90e51828`](https://github.com/avsuglobov/Var3-Qwen/commit/2f6c90e518281557ab94266bda596eee6d353602) |
| [#92](https://github.com/avsuglobov/Var3-Qwen/pull/92) | docs(security): refresh OFQ-1 independent audit baseline v4 | `security/ofq1-external-audit-assignment-v4` → `main` | avsuglobov | 2026-12-19 11:13Z | 2026-12-19 11:27Z | merged | [`cc73b66f56bd`](https://github.com/avsuglobov/Var3-Qwen/commit/cc73b66f56bdf7e4401b5a67f8271883b4559f77) |
| [#93](https://github.com/avsuglobov/Var3-Qwen/pull/93) | docs(security): add OFQ-1 external audit checklist v4 | `security/ofq1-audit-checklist-v4` → `main` | avsuglobov | 2026-12-19 11:28Z | 2026-12-19 11:32Z | merged | [`e5ebeb2ce24c`](https://github.com/avsuglobov/Var3-Qwen/commit/e5ebeb2ce24c347d768fad4cfaf3638822d1beb7) |
| [#94](https://github.com/avsuglobov/Var3-Qwen/pull/94) | docs(security): add OFQ-1 external audit report template v4 | `security/ofq1-audit-report-template-v4` → `main` | avsuglobov | 2026-12-19 11:34Z | 2026-12-19 11:48Z | merged | [`053022214243`](https://github.com/avsuglobov/Var3-Qwen/commit/053022214243fe942e934b8b727e6b14b3a06682) |
| [#95](https://github.com/avsuglobov/Var3-Qwen/pull/95) | fix(txcore): harden preflight catalog resolution (F-01) | `security/ofq1-f01-catalog-hardening` → `main` | avsuglobov | 2026-12-19 12:09Z | 2026-12-19 12:15Z | merged | [`d99e82c15e61`](https://github.com/avsuglobov/Var3-Qwen/commit/d99e82c15e61a21c0c02c2efae8f27bee95c0daa) |
| [#96](https://github.com/avsuglobov/Var3-Qwen/pull/96) | fix(txcore): bind audit recovery proofs to fresh requests (F-03/F-04) | `security/ofq1-f03-f04-audit-proof` → `main` | avsuglobov | 2026-12-19 12:14Z | 2026-12-19 12:43Z | merged | [`eea0afe0594f`](https://github.com/avsuglobov/Var3-Qwen/commit/eea0afe0594fd5ddf93e4d911dbfc2f29eabd167) |
| [#97](https://github.com/avsuglobov/Var3-Qwen/pull/97) | fix(txcore): preserve audit attempt identity on reconnect (F-06) | `security/ofq1-f06-reconnect-audit-binding` → `main` | avsuglobov | 2026-12-19 12:15Z | 2026-12-19 12:25Z | merged | [`c6147afb075d`](https://github.com/avsuglobov/Var3-Qwen/commit/c6147afb075da9704df2c0c1dd817a249a94059a) |
| [#98](https://github.com/avsuglobov/Var3-Qwen/pull/98) | fix(txcore): decode SQL_ASCII catalog text safely (F-08) | `security/ofq1-f08-sqlascii-preflight` → `main` | avsuglobov | 2026-12-19 12:17Z | 2026-12-19 12:43Z | merged | [`53286a5162e5`](https://github.com/avsuglobov/Var3-Qwen/commit/53286a5162e53173afadc196f0be2eadd51b616a) |
| [#99](https://github.com/avsuglobov/Var3-Qwen/pull/99) | fix(txcore): require canonical IdP subject identifiers (F-05) | `security/ofq1-f05-principal-subject-ids` → `main` | avsuglobov | 2026-12-19 12:18Z | 2026-12-19 12:43Z | merged | [`3a6a2e19ef99`](https://github.com/avsuglobov/Var3-Qwen/commit/3a6a2e19ef99dc276877c7cd8cce830ff3dfd32e) |
| [#100](https://github.com/avsuglobov/Var3-Qwen/pull/100) | fix(txcore): allow bounded historical cursor verification during recovery (F-07) | `security/ofq1-f07-historical-cursor` → `main` | avsuglobov | 2026-12-19 12:20Z | 2026-12-19 12:43Z | merged | [`ba740ae329b3`](https://github.com/avsuglobov/Var3-Qwen/commit/ba740ae329b3ffd5a2b7bf8428b335865fcb719a) |
| [#101](https://github.com/avsuglobov/Var3-Qwen/pull/101) | docs(txcore): define F-02 session-possession acceptance contract | `security/ofq1-f02-session-proof-spec` → `main` | avsuglobov | 2026-12-19 12:21Z | 2026-12-19 12:43Z | merged | [`9f166a5cb014`](https://github.com/avsuglobov/Var3-Qwen/commit/9f166a5cb014a7ecef437528a5f12fb4e525778c) |
| [#102](https://github.com/avsuglobov/Var3-Qwen/pull/102) | fix(txcore): use a consistent snapshot for OFQ-1 preflight (F-08) | `security/ofq1-f08-repeatable-read` → `main` | avsuglobov | 2026-12-19 12:44Z | 2026-12-19 12:54Z | merged | [`6a390a94ff57`](https://github.com/avsuglobov/Var3-Qwen/commit/6a390a94ff57a718a5faf9b680ecd3dec37bbc4a) |
| [#103](https://github.com/avsuglobov/Var3-Qwen/pull/103) | W-2.1.1b: local TAC provisioning tooling | `implementation/w2-1-1b-provisioning-tooling` → `main` | avsuglobov | 2026-12-20 03:43Z | 2026-12-20 09:20Z | merged | [`ac245aa8bc36`](https://github.com/avsuglobov/Var3-Qwen/commit/ac245aa8bc3619b06df78eec196c53d9e2892161) |
| [#104](https://github.com/avsuglobov/Var3-Qwen/pull/104) | W-2.1.1c: add fail-closed TAC keyring backend | `implementation/w2-1-1c-tac-keyring-backend` → `main` | avsuglobov | 2026-12-20 09:24Z | 2026-12-21 02:15Z | merged | [`21fa8378b85b`](https://github.com/avsuglobov/Var3-Qwen/commit/21fa8378b85b70593cf24cef5025c9e8a008834c) |
| [#105](https://github.com/avsuglobov/Var3-Qwen/pull/105) | [Draft] UI polish: overview KPIs, shared tokens and mobile controls | `design/visual-polish-final` → `main` | avsuglobov | 2026-12-20 09:45Z | closed 2026-12-20 10:01Z | closed / unmerged | — |
| [#106](https://github.com/avsuglobov/Var3-Qwen/pull/106) | [Draft] UI-only CI: consolidated design branch | `ci/ui-only-design-branches` → `main` | avsuglobov | 2026-12-20 11:38Z | closed 2026-12-23 00:34Z | closed / unmerged | — |
| [#107](https://github.com/avsuglobov/Var3-Qwen/pull/107) | Fix overview KPI and collapsed workspace switching | `fix/ui-kpi-workspace-switcher` → `main` | avsuglobov | 2026-12-20 13:24Z | closed 2026-12-23 00:34Z | closed / unmerged | — |
| [#108](https://github.com/avsuglobov/Var3-Qwen/pull/108) | Clarify CRM table empty states | `fix/ui-crm-filter-empty-state` → `main` | avsuglobov | 2026-12-20 13:41Z | closed 2026-12-23 00:34Z | closed / unmerged | — |
| [#109](https://github.com/avsuglobov/Var3-Qwen/pull/109) | Make manager KPI reflect active human-owned conversations | `fix/ui-manager-conversation-kpi` → `main` | avsuglobov | 2026-12-20 13:52Z | closed 2026-12-23 00:34Z | closed / unmerged | — |
| [#110](https://github.com/avsuglobov/Var3-Qwen/pull/110) | Count only invoices in the overview invoice KPI | `fix/ui-invoice-kpi-count` → `main` | avsuglobov | 2026-12-20 13:55Z | closed 2026-12-23 00:34Z | closed / unmerged | — |
| [#111](https://github.com/avsuglobov/Var3-Qwen/pull/111) | Complete Tasks and Dialogs UI audit fixes | `fix/ui-dialog-filter-selection` → `main` | avsuglobov | 2026-12-20 14:12Z | closed 2026-12-23 00:34Z | closed / unmerged | — |
| [#112](https://github.com/avsuglobov/Var3-Qwen/pull/112) | fix(ui): merge verified UI and accessibility improvements | `release/verified-ui-fixes-2026-12-20` → `main` | avsuglobov | 2026-12-20 14:19Z | 2026-12-20 14:19Z | merged | [`a340aaa27aca`](https://github.com/avsuglobov/Var3-Qwen/commit/a340aaa27acab0b1d763afba4f922597b268f887) |
| [#113](https://github.com/avsuglobov/Var3-Qwen/pull/113) | W-2.1.1d/e preparation: rotation, TAC-09 and self-hosted VPS F-02 design | `implementation/w2-1-1d-e-vps-f02-f06` → `implementation/w2-1-1c-tac-keyring-backend` | avsuglobov | 2026-12-20 14:27Z | closed 2026-12-21 02:22Z | closed / unmerged | — |
| [#114](https://github.com/avsuglobov/Var3-Qwen/pull/114) | [Draft] UI-1–UI-3: права доступа, диалоги и задачи | `fix/ui-1-3-auth-dialogs-tasks` → `main` | avsuglobov | 2026-12-20 15:05Z | closed 2026-12-23 00:34Z | closed / unmerged | — |
| [#115](https://github.com/avsuglobov/Var3-Qwen/pull/115) | FW integration: Tasks, Dialogs and Viewer read-only UX | `fix/ui-dialog-filter-selection` → `integration/ui-fw-2026-12-20` | avsuglobov | 2026-12-20 15:09Z | 2026-12-20 15:09Z | merged | [`8441eb610f4d`](https://github.com/avsuglobov/Var3-Qwen/commit/8441eb610f4d44294cb58585a187d9e9bb823752) |
| [#116](https://github.com/avsuglobov/Var3-Qwen/pull/116) | FW integration: CRM filtered empty states | `fix/ui-crm-filter-empty-state` → `integration/ui-fw-2026-12-20` | avsuglobov | 2026-12-20 15:09Z | 2026-12-20 15:09Z | merged | [`5f2af0065111`](https://github.com/avsuglobov/Var3-Qwen/commit/5f2af006511130819f10975ff7b8cbf3942abcba) |
| [#117](https://github.com/avsuglobov/Var3-Qwen/pull/117) | FW integration: invoice KPI counts | `fix/ui-invoice-kpi-count` → `integration/ui-fw-2026-12-20` | avsuglobov | 2026-12-20 15:09Z | 2026-12-20 15:10Z | merged | [`172695f011e8`](https://github.com/avsuglobov/Var3-Qwen/commit/172695f011e86be5150ea20bea565bc3cbbaac5c) |
| [#118](https://github.com/avsuglobov/Var3-Qwen/pull/118) | FW integration: manager-owned conversation KPI | `fix/ui-manager-conversation-kpi` → `integration/ui-fw-2026-12-20` | avsuglobov | 2026-12-20 15:10Z | closed 2026-12-20 15:11Z | closed / unmerged | — |
| [#119](https://github.com/avsuglobov/Var3-Qwen/pull/119) | FW: consolidate UI fixes for CRM, KPIs, workspace switching, Tasks and Dialogs | `integration/ui-fw-2026-12-20` → `main` | avsuglobov | 2026-12-20 15:11Z | closed 2026-12-23 00:42Z | closed / unmerged | — |
| [#120](https://github.com/avsuglobov/Var3-Qwen/pull/120) | fix(ui-audit): repair auth and axe-core checks; document audit reliability | `fix/ui-audit-harness-2026-12-21` → `main` | avsuglobov | 2026-12-21 02:17Z | closed 2026-12-23 00:42Z | closed / unmerged | — |
| [#121](https://github.com/avsuglobov/Var3-Qwen/pull/121) | W-2.1.1d/e + F-06: rotation, OFQ-1 corrective wave, F-02 gates | `architecture/w2-1-1d-e-f06-f02-implementation` → `main` | avsuglobov | 2026-12-21 02:22Z | 2026-12-21 14:26Z | merged | [`3f4d61ff3d41`](https://github.com/avsuglobov/Var3-Qwen/commit/3f4d61ff3d411c2f163a88211fca5518a972e948) |
| [#122](https://github.com/avsuglobov/Var3-Qwen/pull/122) | SaaS product foundation: tenant isolation, modules, plans and billing | `saas/product-foundation` → `architecture/w2-1-1d-e-f06-f02-implementation` | avsuglobov | 2026-12-21 11:42Z | closed 2026-12-23 00:34Z | closed / unmerged | — |
| [#123](https://github.com/avsuglobov/Var3-Qwen/pull/123) | W-3.1: tenant mapping analyzer and safety contract | `saas/w3-1-tenant-control-plane` → `main` | avsuglobov | 2026-12-21 15:05Z | 2026-12-22 23:00Z | merged | [`f3fb58b90bc5`](https://github.com/avsuglobov/Var3-Qwen/commit/f3fb58b90bc5a513e9cfc896a6511fcfeb835f51) |
| [#124](https://github.com/avsuglobov/Var3-Qwen/pull/124) | [Draft] UI mobile touch targets and text wrapping | `ui/mobile-touch-polish` → `main` | avsuglobov | 2026-12-22 06:06Z | 2026-12-23 10:00Z | merged | [`a16b573fa549`](https://github.com/avsuglobov/Var3-Qwen/commit/a16b573fa54942d387df4723622cce32c74b9a39) |
| [#125](https://github.com/avsuglobov/Var3-Qwen/pull/125) | [AUDIT] Comprehensive runtime verification run-001 — 34 ветки, 12 PR, 7 дефектов AUDIT-001..007 (не сливать до ревью) | `audit/comprehensive-runtime-verification-2026-12-22` → `main` | avsuglobov | 2026-12-22 11:15Z | 2026-12-23 01:21Z | merged | [`4bc84e92f4c7`](https://github.com/avsuglobov/Var3-Qwen/commit/4bc84e92f4c72a056a9b78c0041b4544a31e956a) |
| [#126](https://github.com/avsuglobov/Var3-Qwen/pull/126) | build(deps): bump parse5 and jsdom | `dependabot/npm_and_yarn/multi-a003bfd5f7` → `main` | dependabot[bot] | 2026-12-22 23:02Z | 2026-12-22 23:39Z | merged | [`60ac90792c9f`](https://github.com/avsuglobov/Var3-Qwen/commit/60ac90792c9ff71dc6c9d874ff1d1b2a7b57dbc4) |
| [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127) | W-4: SaaS Product Foundation implementation | `saas/w4-product-foundation` → `main` | avsuglobov | 2026-12-22 23:22Z | — | open / Draft | — |
| [#128](https://github.com/avsuglobov/Var3-Qwen/pull/128) | Audit/block a independent security audit publication | `audit/block-a-independent-security-audit-publication` → `main` | avsuglobov | 2026-12-23 01:07Z | 2026-12-23 01:18Z | merged | [`6ed339438dee`](https://github.com/avsuglobov/Var3-Qwen/commit/6ed339438deeb512b1c935c3a16f3c8db1fabc52) |

### Последние PR и их роль
| PR | Результат | Текущее значение |
|---|---|---|
| [#121](https://github.com/avsuglobov/Var3-Qwen/pull/121) | W-2.1.1d/e + F-06/F-02 gates; merged 3f4d61f; 161 commits / 33 files; 7/7 checks success | В main; OFQ-1 critical EXECUTE остаётся disabled. |
| [#123](https://github.com/avsuglobov/Var3-Qwen/pull/123) | W-3.1 Tenant Control Plane; merged f3fb58b; 237 commits / 174 files | В main; owner mapping и operational cutover не закрыты. |
| [#124](https://github.com/avsuglobov/Var3-Qwen/pull/124) | UI mobile touch targets/text wrapping; merged a16b573; 44 commits / 21 files | Последний code-bearing merge. |
| [#125](https://github.com/avsuglobov/Var3-Qwen/pull/125) | Run-001 audit docs; merged 4bc84e9; 15 commits / 69 files | Docs-only; findings не равны исправлениям. |
| [#126](https://github.com/avsuglobov/Var3-Qwen/pull/126) | parse5/jsdom dependency update; merged 60ac907; 1 commit / 2 files | Dependency change, merged before #124. |
| [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127) | W-4 SaaS Product Foundation; open Draft; 314 ahead / 287 behind; 118 files | Единственный открытый PR; current HEAD ed567d1; не принят. |
| [#128](https://github.com/avsuglobov/Var3-Qwen/pull/128) | Block A independent audit docs; merged 6ed3394; 20 commits / 24 files | Docs-only; F-01…F-07 имеют раздельные статусы по текущему коду. |

### Проверки PR #127 на текущем HEAD
- HEAD [ed567d1ae9e0f9bdc4b13363643ecee22ec21599](https://github.com/avsuglobov/Var3-Qwen/commit/ed567d1ae9e0f9bdc4b13363643ecee22ec21599); updated 2026-12-23 14:02:00Z.
- PR open / Draft; source saas/w4-product-foundation → main; merge commit отсутствует.
- Submitted reviews: 0; inline review threads: 0.
- 14 Actions workflow runs на этом SHA завершены с action_required; check-runs = 0; jobs не возвращены. Старый run на SHA 6212a1f не покрывает W-4.11–W-4.14 и W-4.16.
- Gates: sync/review, final-head CI, PG16/PG17, route/TM mapping, operational owner approval.

### Закрытые без merge PR
[#105](https://github.com/avsuglobov/Var3-Qwen/pull/105), [#106](https://github.com/avsuglobov/Var3-Qwen/pull/106), [#107](https://github.com/avsuglobov/Var3-Qwen/pull/107), [#108](https://github.com/avsuglobov/Var3-Qwen/pull/108), [#109](https://github.com/avsuglobov/Var3-Qwen/pull/109), [#110](https://github.com/avsuglobov/Var3-Qwen/pull/110), [#111](https://github.com/avsuglobov/Var3-Qwen/pull/111), [#113](https://github.com/avsuglobov/Var3-Qwen/pull/113), [#114](https://github.com/avsuglobov/Var3-Qwen/pull/114), [#118](https://github.com/avsuglobov/Var3-Qwen/pull/118), [#119](https://github.com/avsuglobov/Var3-Qwen/pull/119), [#120](https://github.com/avsuglobov/Var3-Qwen/pull/120), [#122](https://github.com/avsuglobov/Var3-Qwen/pull/122). Удаление/архивация source refs не выполнялись и требуют отдельного решения владельца.

## Полная актуализация PR — 2026-12-23 15:11 UTC

- Pull Requests API pagination: page 1 = 100, page 2 = 28, page 3 = 0. Всего 128 PR: 114 merged, 13 closed-unmerged, 1 open Draft. Между срезами 14:43 и 15:11 UTC статусы PR не изменились.
- Единственный открытый PR — [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127), `saas/w4-product-foundation` → `main`, автор avsuglobov, Draft, открыт 2026-12-22 23:22Z, последний update 2026-12-23 14:02Z. Current head `ed567d1`; 314 commits, 118 files, +9 286 / −42; merge base `f3fb58b`; compare 314 ahead / 288 behind. `merged_at` и реальный merge commit отсутствуют.
- Reviews API: 0 submitted reviews; inline comments API: 0. На HEAD `ed567d1` — 14 workflow runs `action_required`, 0 check-runs; job records не возвращены. Это не PASS и не queued test result.
- Более ранний SHA `8ab9888` имеет 15 workflow runs (14 success / 1 skipped); W-4 PostgreSQL 16/17 acceptance run [#51345864715](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51345864715) — success. После него в ветку вошли шесть commits: `6abe24c` (schema version 2), `b6e0e96` (W-4.16 boundary docs), `e27d830` (workflow label), `26aaf79` (verification matrix), `c1ff622` (PostgreSQL assertion SQL fix), `ed567d1` (workflow path filters). Они не покрыты успешным run на `8ab9888`.
- `pulls/127/commits` вернул 250 records (100 + 100 + 50; страницы 4–5 пусты), хотя PR metadata и compare подтверждают 314 commits. Полный branch history pagination до merge base `f3fb58b` выявил 314 unique commits; branch-history scan использован для полного числа и индекса.
- Последние merged PR остаются: #123 W-3.1; #124 UI touch polish; #125 run-001 audit docs (docs-only); #126 parse5/jsdom dependency update; #128 Block A audit docs (docs-only). Последний merge с application code — #124; #126 меняет зависимости, но не SaaS runtime.
- Закрытые без merge PR: #105–#111, #113, #114, #118, #119, #120, #122. Их source refs не присутствуют в текущем branch-ref list; deletion/archival status отдельно не доказан.
- Не выполнять merge, close, rebase или branch cleanup без отдельного решения владельца.

---

## PR #127 compare correction — 2026-12-24 14:33 UTC

PR #127 remains Draft/open, head 2bc2eb69, base main at recorded base SHA f3fb58b, no reviews or inline comments. Current compare against main@f1b78d5 is 513 ahead / 294 behind with 140 files; after this docs-only main commit, branch distance is expected to be 513/295. UI-frontend has no open PR; PR #129 is merged into UI-frontend, not main.

---

## Финальная сверка — 2026-12-24 14:36 UTC

- Main HEAD до этой owner-doc коррекции: 64b4c9a1bace31e784838973793bd8bfae08e39d; application-code snapshot: 5adcc7090e6a0f963cb397783fe535b463f42b52. Текущая корректировка создаёт ещё один docs-only commit; ожидаемый main history после неё — 1 469 commits.
- Branch compare относительно main@64b4: UI-frontend 93 ahead / 6 behind (45 files); W-4 513 ahead / 295 behind (140 files). После текущего docs-only commit expected: UI 93/7, W-4 513/296.
- UI audit #51603468604: full build и P1a success; сейчас выполняется P2; последующие фазы и keyboard/a11y E2E ещё pending.
- W-4: PR #127 Draft; CI Vitest failure #51602458853 и W-0.1 PG16/PG17 migrations failure #51602458826 остаются. 24/27 check-runs success, 2 failure, 1 skipped; logs API 404.
- Только owner-docs; код, тесты, workflow, инфраструктура, branches и PR не меняются.


---

## Актуальный PR-срез — 2026-12-25 14:47 UTC

### Сводка
- Всего PR: **129**.
- Merged: **115**.
- Closed без merge: **13**.
- Open: **1**, это Draft PR #127.
- Pagination: page 1 — 100; page 2 — 29; page 3 — 0. Полный PR inventory получен.

### Единственный открытый PR

| Поле | Значение |
|---|---|
| PR | [#127 — W-4: SaaS Product Foundation implementation](https://github.com/avsuglobov/Var3-Qwen/pull/127) |
| Source → target | `saas/w4-product-foundation` → `main` |
| Автор | `avsuglobov` |
| Создан | 2026-12-22T23:22:24Z |
| Обновлён | 2026-12-25T14:44:55Z |
| Статус | Open · Draft |
| HEAD | [`1a5572f74666`](https://github.com/avsuglobov/Var3-Qwen/commit/1a5572f74666cae3d30a5e4643820c30c3c22e42) |
| Base | `main`; recorded base SHA `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51` |
| Commits / files | 823 commits; 179 files (+20 547 / −81) |
| Reviews | 0 formal reviews; 0 review threads |
| Conversation comments | 11 |
| Merge | `merged_at=null`; в main не слит |

PR #127 содержит W-4 SaaS foundation и новый disposable source outbox → relay → TC entitlement projection slice. Текущая PG16/PG17 acceptance для outbox/projection выполняется в CI #51801747354. Предыдущий run #51797582920 на старом SHA `19a1ff0` выявил SQL syntax failure; четыре последующих fix commits вошли в текущий HEAD. Не считать текущий run успешным до завершения обеих matrix jobs.

### Значимые закрытые/слитые PR
- [#124](https://github.com/avsuglobov/Var3-Qwen/pull/124) — последний feature merge в main.
- [#126](https://github.com/avsuglobov/Var3-Qwen/pull/126) — dependency-only.
- [#125](https://github.com/avsuglobov/Var3-Qwen/pull/125) и [#128](https://github.com/avsuglobov/Var3-Qwen/pull/128) — docs-only.
- [#129](https://github.com/avsuglobov/Var3-Qwen/pull/129) — merged в `UI-frontend`, не в `main`.
- 13 закрытых без merge остаются историческими; отсутствие их source branch в текущих refs не является основанием для автоматического удаления.

Новых PR и новых merge transitions с предыдущего среза не обнаружено; изменился HEAD открытого PR #127.


## Live PR checkpoint — 2027-01-02 11:29 UTC+07

- SECURITY PR [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180) remains OPEN / UNMERGED; exact latest branch HEAD `d4e6dd8e1180fe3405cbe97efbc843bde514a8eb` still requires completed OX-0004 acceptance and review.
- CORE and DESIGN changes referenced in the current owner status are branch-only; this snapshot does not establish a merged PR for them.
- This is a focused active-workstream update, not a complete PR inventory recount. No PR was merged, closed or retargeted.


## Проверка полного PR inventory — 2027-01-02 11:40 UTC+07

GitHub API pagination проверена: page 1 = 100 PR, page 2 = 74 PR, page 3 не запрашивалась, поскольку page 2 вернула оставшиеся записи. Итого **174 PR: 131 merged, 42 closed-unmerged, 1 open**. Единственный открытый PR — [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180), `security/ASYNC-TENANT-ISOLATION-20270101` → `main`, source HEAD `d4e6dd8e1180fe3405cbe97efbc843bde514a8eb`; он OPEN / UNMERGED. Старые сводные числа 129/133 PR в исторических разделах ниже не являются текущим inventory и superseded этой записью.
