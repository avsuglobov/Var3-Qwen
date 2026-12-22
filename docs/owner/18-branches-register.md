---
type: github-branch-register
project: Var3-Qwen
snapshot_date: 2026-12-22
main_sha: 1cb332246507862bf211b7aee2ac3af96dfcc19a
branch_count: 34
tags: [var3-qwen, github, branches]
---
# Реестр веток разработки

Срез GitHub на 2026-12-22 около 14:55 UTC. API pagination: branches page 1 = 34, page 2 = 0. Для каждой ветки проверены HEAD и последний commit; для сравнения использован GitHub compare с `main@1cb332246507862bf211b7aee2ac3af96dfcc19a`. Ahead/behind — число коммитов относительно актуального main; файлы — compare summary, если не оговорено отдельно.

| Ветка | HEAD SHA | Последний commit (UTC, автор) | Сообщение последнего commit | PR / base | Ahead / behind | Файлы | Оценка состояния |
|---|---|---|---|---|---:|---:|---|
| `architecture/w2-1-1d-e-f06-f02-implementation` | `2d0ca5427bafed3ed695c8e05a3b646f0f581762` | 2026-12-21 14:19:25 · avsuglobov | docs(status): record F-02 evidence boundary and D1 deferral | #121 merged / main | 0 / 63 | 0 | Предок main; historical branch PR #121. |
| `audit/block-a-independent-security-audit-publication` | `5574cc9599af463fda2eb1f46435f65cf96c19e5` | 2026-12-21 12:44:26 · avsuglobov | docs(audit): publish complete Block A independent audit package | Нет PR / сравнение с main | 20 / 90 | 24 | Независимый audit package без PR; owner review нужен. |
| `audit/comprehensive-runtime-verification-2026-12-22` | `c1d26c1c7993c800e7397af120ef21c2ad6a592e` | 2026-12-22 11:14:07 · avsuglobov | audit(run-001): SHA256SUMS extended to cover early-session artifacts (54 evidence files + branch-results.csv) | #125 open, ready / main | 15 / 14 | 69 | Только docs/audits; 7 findings; 34/34 check-runs success; не слито. |
| `audit/transactional-core-v1.3` | `b1f5494495f59f96f150f8c5defd061aafae6f32` | 2026-12-15 10:02:28 · Z User | docs(audit): publish Transactional Core v1.3 verification artifacts | Нет PR / сравнение с main | 1 / 649 | 11 | Историческая версия audit artifacts. |
| `audit/transactional-core-v1.4` | `0f3a74a68953b288882bb8e1cb73fdd6bbaf8025` | 2026-12-15 11:04:52 · Z User | docs(audit): publish Transactional Core v1.4 review artifacts | Нет PR / сравнение с main | 2 / 649 | 26 | Историческая версия audit artifacts. |
| `audit/transactional-core-v1.5` | `bbc7ed4b685a411579b7ea1a2e011acc6ec0cf13` | 2026-12-15 13:00:34 · audit-runner | docs(audit): publish Transactional Core v1.5 review artifacts | Нет PR / сравнение с main | N/A | N/A | Нет общего ancestor с main; compare не подтверждает ancestry. |
| `audit/transactional-core-v1.5.1` | `7c1d93207b11e5e12555ec23d61a007701f9e8df` | 2026-12-15 14:12:49 · audit-runner | docs(audit): publish Transactional Core v1.5.1 review artifacts | Нет PR / сравнение с main | 3 / 649 | 53 | Более поздняя audit-версия; сопоставить с v1.3/v1.4 перед архивированием. |
| `ci/ui-only-design-branches` | `efc2fedffb55667de9f0f804c7295c9b9ea69e96` | 2026-12-20 12:58:28 · avsuglobov | test(ui): verify notification panel before screenshot | #106 open Draft / main | 95 / 226 | 69 | Сильно отстаёт; пересекается с #119/#120/#124. |
| `docs/ofq1-b08-3-provenance-reconciliation` | `44edfa1e337925967d3d93bb55591d442b5cc1af` | 2026-12-20 03:33:57 · avsuglobov | docs(txcore): record B-08.3 security gate provenance | Нет PR / сравнение с main | 4 / 229 | 4 | Docs-only ветка без PR. |
| `docs/ofq2-timeout-contract` | `b21d4928f760e0cc4cc578f5e1f614ebaea7fc33` | 2026-12-20 06:13:32 · avsuglobov | docs(txcore): mark historical owner decision snapshot | Нет PR / сравнение с main | 5 / 229 | 3 | Docs-only ветка без PR. |
| `docs/w2-1-1b-d12-owner-authorization` | `b16b826e57a0c71b8f6c23b0eb785eb29dc580b4` | 2026-12-20 06:08:06 · avsuglobov | docs(w2): record D-12 owner authorization | Нет PR / сравнение с main | 1 / 229 | 1 | Docs-only ветка без PR. |
| `docs/w2-1-1b-od05-d11-spec` | `7cbca1bf6a58e3c4c8bef585e095e7c33c840d34` | 2026-12-20 06:05:05 · avsuglobov | docs(w2): make D-11 a read-only credential readiness gate | Нет PR / сравнение с main | 6 / 229 | 2 | Docs-only ветка без PR. |
| `docs/w2-doc01-reconciliation-2026-12-20` | `1f567a12fc2dc7c3a8f934a79a980b44e8ec57ab` | 2026-12-20 04:14:41 · avsuglobov | docs(w2): reconcile implementation status and evidence | Нет PR / сравнение с main | 1 / 229 | 7 | Docs-only ветка без PR. |
| `fix/ui-1-3-auth-dialogs-tasks` | `2135fca9c7720e90ac79cf78ed1f03e5926b51ca` | 2026-12-20 15:09:09 · avsuglobov | fix(ui): finalize UI-1–UI-3 with mail and Telegram read-only details | #114 open Draft / main | 8 / 225 | 10 | Отстаёт; 10 общих файлов с #119/#120/#111. |
| `fix/ui-audit-harness-2026-12-21` | `d4fcb0387cb472466baf7ccda5ee2ecfa83897d1` | 2026-12-22 06:00:44 · avsuglobov | merge(ui): synchronize audit harness with consolidated UI branch | #120 open Draft / main | 123 / 14 | 46 | #120 Draft; 23/23 check-runs success; dependent on #119 (87 ahead / 0 behind, 5 additional files). |
| `fix/ui-audit-server-lifecycle` | `8b69028fdb9a93931ecc8e9ada757de3b3d00776` | 2026-12-22 07:45:02 · avsuglobov | fix(ui-audit): isolate server lifecycle state per process | Нет PR / сравнение с main | 13 / 14 | 9 | Без PR; 9 common files with #124; branch pair diverged 5 ahead / 1 behind. |
| `fix/ui-crm-filter-empty-state` | `f7980988b3d62566c993ff27195c279bc84de913` | 2026-12-20 13:41:20 · avsuglobov | test: cover CRM table empty states | #108 open Draft / main; #116 merged / integration | 4 / 226 | 4 | Источник #116 в integration; #108 остаётся открытым к main. |
| `fix/ui-dialog-filter-selection` | `5ae25b90dce1b01d18090e565d622c48e88f5b7b` | 2026-12-20 14:41:25 · avsuglobov | test(ui): cover inbox load and mutation error feedback | #111 open Draft / main; #115 merged / integration | 39 / 226 | 18 | Source PR #115 уже в integration; #111 пересекается с #119. |
| `fix/ui-invoice-kpi-count` | `bf7a7ecf87010ce344fda206f583c3bf4e0852ba` | 2026-12-20 13:55:34 · avsuglobov | test: distinguish invoices from other documents | #110 open Draft / main; #117 merged / integration | 2 / 226 | 2 | Source PR #117 уже в integration; #110 остаётся открытым. |
| `fix/ui-kpi-workspace-switcher` | `2917eaaa31a84dabeb20005b65ba238ae9e1263a` | 2026-12-20 13:24:18 · avsuglobov | test: correct regression test formatting | #107 open Draft / main | 8 / 226 | 4 | Отстаёт; пересекается с #119/#120. |
| `fix/ui-manager-conversation-kpi` | `395a748488b717af104011a578621eeccdab13ed` | 2026-12-20 13:52:21 · avsuglobov | test: verify manager conversation KPI semantics | #109 open Draft / main; #118 closed-unmerged / integration | 3 / 226 | 3 | #118 закрыт без merge; #109 остаётся открытым к main. |
| `hotfix/prefs-gc-p0` | `dc168b9b0255b020d36e9c147f31068227ea0cb2` | 2026-12-14 10:14:36 · Z User | fix(storage): prevent prefs writes from deleting workspace blobs | Нет PR / сравнение с main | 1 / 660 | 2 | Очень старая; возможное пересечение с PR #60 не подтверждено patch-id. |
| `implementation/w2-1-1b-provisioning-tool` | `6a390a94ff57a718a5faf9b680ecd3dec37bbc4a` | 2026-12-19 12:54:52 · avsuglobov | fix(txcore): use a consistent snapshot for OFQ-1 preflight (F-08) (#102) | Нет PR / сравнение с main | 0 / 229 | 0 | История уже предок main; отдельного diff нет. |
| `implementation/w2-1-1b-provisioning-tooling` | `ab270ba1735e3728f6414e221631a5ba9e847c3d` | 2026-12-20 09:14:19 · avsuglobov | Avoid bytecode cache artifacts in PB-17 hygiene run | #103 merged / main | 91 / 229 | 4 | PR #103 merged, но branch имеет остаточные уникальные коммиты; не считать полностью слитой. |
| `implementation/w2-1-1b-tool` | `630ade5ca1dcdfd5121eae8ef88176c0ed441a88` | 2026-12-20 09:15:31 · avsuglobov | Test fail-closed CLI exit-code contract | Нет PR / сравнение с main | 43 / 229 | 4 | Параллельная implementation-ветка без PR. |
| `implementation/w2-1-1c-tac-keyring-backend` | `2b9da3375691c68cb41139eb338f8ec6b0e2ad03` | 2026-12-20 13:03:16 · avsuglobov | Fix Node integration assertion to ignore diagnostic on success | #104 merged / main | 29 / 228 | 7 | PR #104 merged, но branch сохраняет diff относительно main. |
| `implementation/w2-1-1d-e-vps-f02-f06` | `2c167675c874d3db74412177c97063a45744e10c` | 2026-12-20 14:29:37 · avsuglobov | ci(W-2.1.1e): add TAC-09 static acceptance workflow | #113 closed-unmerged / implementation/w2-1-1c-tac-keyring-backend | 39 / 228 | 15 | Закрыта без merge; вероятно частично заменена #121, но уникальный diff не снят с повестки. |
| `integration/ui-fw-2026-12-20` | `542e0900d22a33d84ca7b3de2dfdb0fd50599556` | 2026-12-22 05:28:26 · avsuglobov | fix(a11y): use theme-aware critical text in settings | #119 open Draft / main | 36 / 14 | 43 | #119 Draft; 23/23 check-runs success; PR API 108 files vs compare 43; overlaps with #120/#124/#123. |
| `main` | `1cb332246507862bf211b7aee2ac3af96dfcc19a` | 2026-12-22 14:45:46 · avsuglobov | docs(owner): refresh branch, PR and acceptance registers | — | 0 / 0 | 0 | Основная ветка; после PR #121 менялась только owner-документация. |
| `release/verified-ui-fixes-2026-12-20` | `94fa97c3319cc1edd78f9248415170c43c731d3c` | 2026-12-20 14:19:16 · avsuglobov | fix(ui): apply verified UI and accessibility fixes | #112 merged / main | 1 / 226 | 15 | Audit branch matrix сообщает 0 patch-id вне main; ancestry не совпадает, проверить перед архивированием. |
| `saas/product-foundation` | `9c2ac65106566e9870cf37aa849643e9155adb47` | 2026-12-21 11:59:55 · avsuglobov | test(saas): tighten typed membership adapter fixtures | #122 open Draft / architecture branch | 14 / 90 | 7 | #122 Draft; base architecture branch; 14/90; no check-runs on current HEAD. |
| `saas/w3-1-tenant-control-plane` | `4a7511f0415fb107a365f0f9b608e27db26c17a` | 2026-12-22 14:45:36 · avsuglobov | fix(ci): preserve channel tenant isolation in config tests | #123 open Draft / main | 220 / 34 | 169 | PR #123 Draft; Tenant resolver/control-plane/guard integration + read-only analyzer; CI 1 295/1 295 PASS; full PG runtime acceptance pending. |
| `security/ofq1-f08-repeatable-read` | `426d2394e539a075c4d184cbadcdd27eb3a38acb` | 2026-12-19 12:44:00 · avsuglobov | test(txcore): assert consistent OFQ-1 preflight snapshot | #102 merged / main | 2 / 230 | 2 | PR merged, но compare оставляет residual diff; проверить patch-id до архивации. |
| `ui/mobile-touch-polish` | `54e889a00f2d5665875eb531f67e792455d01681` | 2026-12-22 13:42:52 · avsuglobov | Fix audit P1a server lifecycle | #124 open Draft / main | 17 / 14 | 12 | #124 Draft; 1 check-run success, but UI audit run #51073233102 has internal P1b/P5 FAIL. |

## Итоги и решения по веткам

- Всего 34 ветки: 1 main и 33 рабочие.
- 3 новые относительно предыдущего реестра: `audit/comprehensive-runtime-verification-2026-12-22`, `fix/ui-audit-server-lifecycle`, `ui/mobile-touch-polish`.
- 14 рабочих веток не имеют PR; отсутствие PR не означает ненужность.
- Полностью предком main являются architecture (#121) и implementation/w2-1-1b-provisioning-tool; release/UI ветка имеет patch-id-equivalence по audit matrix, но не ancestry.
- Ветки #119/#120/#124 и source UI branches имеют существенные пересечения; ветки #122/#123 имеют общие Tenant-файлы.
- Не удалять и не архивировать ни одну ветку без отдельного согласования владельца.

## Ограничения

Для `audit/transactional-core-v1.5` общего ancestor нет, поэтому ahead/behind и diff нельзя трактовать как обычный compare. Для `integration/ui-fw-2026-12-20` GitHub PR files API сообщает 108 файлов, а compare endpoint — 43; расхождение сохранено, не сглажено. Наличие merged PR не означает, что весь текущий HEAD ветки попал в main.

## Дополнение к срезу 2026-12-22 около 14:55 UTC

- Все 33 рабочие ветки сравнены с `main@1cb332246507862bf211b7aee2ac3af96dfcc19a`; у `audit/transactional-core-v1.5` общего ancestor нет, поэтому ahead/behind неприменимы.
- PR #123: head `4a7511f0415fb107a365f0f9b608e27db26c17a`; предыдущие branch rows с `5ebe59d...` устарели. PR #125 остаётся docs-only; его проверки не означают принятие findings.
- PR #119/#120/#124/#123 имеют подтверждённые пересечения файлов; см. [реестр PR](19-pull-requests-register.md) и [карту наложений](24-roadmap-overlaps.md).
- Ни одна ветка не удалялась и не архивировалась; это требует отдельного решения владельца.
