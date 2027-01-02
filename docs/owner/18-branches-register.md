---

---

## Текущие refs — 2026-12-25 15:03 UTC

Compare выполнен относительно `main@201388c8d53bd9ba0e5a4826bf51112e8d43d46d`. Этот owner-doc refresh создаёт четыре docs-only commits суммарно; после него ожидаемый behind count — UI 16 и W-4 305. Application-code diff не меняется.

| Ветка | HEAD / последний commit | PR / base | Ahead / behind main | Compare diff | Состояние |
|---|---|---|---:|---:|---|
| `main` | [`201388c8d53b`](https://github.com/avsuglobov/Var3-Qwen/commit/201388c8d53bd9ba0e5a4826bf51112e8d43d46d) · 2026-12-25T15:00:41Z · Alexey Suglobov · `docs(owner): record accepted entitlement baseline and current W-4 blocker (2026-12-25)` | default branch | 0 / 0 | — | Main; последние 12 commits после code snapshot `5adcc709` — только owner docs. |
| `UI-frontend` | [`c0e5abf29968`](https://github.com/avsuglobov/Var3-Qwen/commit/c0e5abf2996894235d1e145e2b958d709ec8fc66) · 2026-12-25T10:10:56Z · Alexey Suglobov · `docs(ui): record latest W-4 review for Stage B/C closure` | нет открытого PR; PR #129 merged в эту ветку | 129 / 12 | 58 files (+1 885 / −239) | Активная UI-линия, не слита в main. Full audit #51763294988 PASS на `5050e45`; Stage B/C acceptance неполная. |
| `saas/w4-product-foundation` | [`a4c9abbcbac3`](https://github.com/avsuglobov/Var3-Qwen/commit/a4c9abbcbac3b25bcd198031878b73340dbca3c7) · 2026-12-25T14:52:27Z · Alexey Suglobov · `fix(entitlements): qualify subscription head generation column` | PR #127 Draft → main; PR base SHA `f3fb58b` | 824 / 301 | 179 files; compare API +12 767 / −66 | Активная W-4 линия; outbox/projection PG16/17 failed на точном HEAD. PR API показывает +20 547 / −81 при тех же 179 files/824 commits — расхождение статистики, требует отдельной сверки. |

### Полнота и governance
- Branch API: page 1 = 3 refs, page 2 = 0; все текущие refs перечислены.
- PR #127 — единственная открытая ветка с PR; UI-frontend — активная ветка без PR.
- Единственный общий изменённый путь W-4/UI: `.github/workflows/ui-audit.yml`; других пересечений compare diff нет.
- Дублирующих текущих веток не найдено. 13 closed-unmerged PR source refs отсутствуют среди текущих refs.
- Branch API возвращает `protected=false` для всех refs; rulesets endpoint — пустой список; branch-protection endpoint — 403. Эффективная защита main остаётся неизвестной.

## Исторические refs — 2026-12-25 14:47 UTC

Сравнение выполнено относительно `main@ec7b16fe427918af5132f6d383c6225189e7034f`; последующий owner-doc refresh добавит docs-only commits и увеличит behind count, не меняя application-code diff.

| Ветка | HEAD / последний commit | PR / base | Ahead / behind main | Compare diff | Состояние |
|---|---|---|---:|---:|---|
| `main` | [`ec7b16fe4279`](https://github.com/avsuglobov/Var3-Qwen/commit/ec7b16fe427918af5132f6d383c6225189e7034f) · 2026-12-24T14:39:27Z · Alexey Suglobov · `docs(owner): fix current main row in branch register` | default branch | 0 / 0 | — | Main; последний application-code snapshot — `5adcc7090e6a`. |
| `UI-frontend` | [`c0e5abf29968`](https://github.com/avsuglobov/Var3-Qwen/commit/c0e5abf2996894235d1e145e2b958d709ec8fc66) · 2026-12-25T10:10:56Z · Alexey Suglobov · `docs(ui): record latest W-4 review for Stage B/C closure` | нет открытого PR; PR #129 merged в эту ветку | 129 / 8 | 58 файлов (+1 885 / −239) | Активная UI-линия, не слита в main. Full audit #51763294988 PASS на 5050e45; Stage B/C acceptance ещё не завершена. |
| `saas/w4-product-foundation` | [`1a5572f74666`](https://github.com/avsuglobov/Var3-Qwen/commit/1a5572f74666cae3d30a5e4643820c30c3c22e42) · 2026-12-25T14:44:45Z · Alexey Suglobov · `fix(entitlements): repair source outbox validation and remove duplicate tail` | PR #127 Draft → main; base SHA `f3fb58b` | 823 / 297 | 179 файлов (+20 547 / −81) | Активная W-4 линия. Current CI #51801747354 выполняется; outbox/projection PG16/17 jobs запущены. |

### Сопоставление и выводы
- Текущих refs ровно 3; новых/удалённых refs относительно предыдущего среза не обнаружено.
- W-4 добавила 310 commits после прежнего HEAD `2bc2eb69`; compare old HEAD → current HEAD: 310 ahead / 0 behind. Ветка существенно diverged от main (823/297).
- UI добавила 36 commits после прежнего HEAD `eac08a8a`; compare old HEAD → current HEAD: 36 ahead / 0 behind.
- Текущие refs не дублируют друг друга по назначению. Общий изменённый путь W-4/UI — только `.github/workflows/ui-audit.yml`.
- Закрытые PR source branches в текущих refs отсутствуют; автоматических рекомендаций на удаление нет. Архивирование/удаление требует отдельного owner approval.
- Branch API показывает `protected=false`; rulesets/branch protection полностью не подтверждены.

## Исторический срез refs — 2026-12-24 14:22 UTC

| Ветка | HEAD / последний commit | PR / base | Ahead / behind main | Compare diff | Состояние |
|---|---|---|---:|---:|---|
| `main` | [`64b4c9a1bace`](https://github.com/avsuglobov/Var3-Qwen/commit/64b4c9a1bace31e784838973793bd8bfae08e39d) · 2026-12-24 14:36:16Z · Alexey Suglobov · docs(owner): reconcile branch map with current main and audit progress | default branch | 0 / 0 | — | Main HEAD at the pre-row-fix snapshot; this follow-up is documentation-only. |
| `UI-frontend` | [`eac08a8a04a2`](https://github.com/avsuglobov/Var3-Qwen/commit/eac08a8a04a2209248495518a96da3bfdb32df5e) · 2026-12-24 14:16:42Z · Alexey Suglobov · `Document command palette E2E timeout isolation` | нет открытого PR; PR #129 merged в эту ветку | 93 / 6 | 45 файлов (+1 015 / −145) | Активная отдельная UI-линия; full audit run #51603468604 в работе. Не слита в main. |
| `saas/w4-product-foundation` | [`2bc2eb69dc62`](https://github.com/avsuglobov/Var3-Qwen/commit/2bc2eb69dc62d69cb8d3b2b5f196f6e1d4e30d53) · 2026-12-24 14:14:47Z · Alexey Suglobov · `docs(storage): document sticky failed write state` | PR #127 Draft → main | 513 / 295 | 140 файлов (+12 408 / −79) | Активная W-4 линия; сильно разошлась с main, CI не полностью зелёный. Не слита и не принята. |

Branch API pagination: page 1 = 3 refs, page 2 = 0. GitHub API returned `protected=false` for all three refs; branch-protection read returned 403, so ruleset enforcement remains unverified. Historical 34-branch inventory below is retained as a historical snapshot, not as the current ref list.

type: github-branch-register
project: Var3-Qwen
snapshot_date: 2026-12-24
main_sha: 64b4c9a1bace31e784838973793bd8bfae08e39d
branch_count: 3
tags: [var3-qwen, github, branches]
---
# Реестр веток разработки

## Текущие refs — 2026-12-26 21:32 UTC+07

Compare выполнен относительно main@bdf5fdc2afd3c554e8fd3e76794aa12bb4533753. Ahead/behind — Git commit counts, не проценты готовности.

| Ветка | HEAD / последний commit (UTC) | PR / base | Ahead / behind | Compare files | Состояние |
|---|---|---|---:|---:|---|
| main | [bdf5fdc2](https://github.com/avsuglobov/Var3-Qwen/commit/bdf5fdc2afd3c554e8fd3e76794aa12bb4533753) · 14:29:39 · Alexey · docs(owner): refresh SaaS roadmap gates after integration | default | 0 / 0 | — | Источник истины; code tree ee76655f |
| Coordination | [628cf0d6](https://github.com/avsuglobov/Var3-Qwen/commit/628cf0d6331b44a3685c029e9adeff40fa4f6ccc) · 14:24:31 · Alexey · register initial parallel CORE and DESIGN wave | PR отсутствует | 124 / 1128 | 37 | Активная координационная ветка; только docs/coordination |
| archive/2026-12-26/coordination-source | [e2c5a24f](https://github.com/avsuglobov/Var3-Qwen/commit/e2c5a24f6c5e54f2e7b4a6f22ce55343bfca5bf8) · 13:18:42 · Alexey · align status with comprehensive reviews | PR отсутствует | 94 / 1128 | 28 | Архивный снимок; текущая Coordination на 30 commits впереди |
| archive/2026-12-26/core-main-audit-source | [0d06ef1e](https://github.com/avsuglobov/Var3-Qwen/commit/0d06ef1e6c79b725e0e8ded41eb3a3cf325826c3) · 08:03:21 · Alexey · record final CORE plus main acceptance | PR отсутствует | 6 / 215 | 147 | Архив evidence; изменения в основном docs/audits, architecture и workflow |
| archive/2026-12-26/integration-ui-core-merge-source | [27a7210f](https://github.com/avsuglobov/Var3-Qwen/commit/27a7210f42397b0d29d92ed78e9a5103bfa56350) · 13:34:01 · Alexey · Merge UI frontend into latest CORE-integrated main | PR #133 закрыт без merge | 1 / 14 | 0 | Архивный duplicate merge commit; tree совпадал с main@ee76655 |
| archive/2026-12-26/ui-core-main-audit-source | [19a36be1](https://github.com/avsuglobov/Var3-Qwen/commit/19a36be19eea41dc69907a88a489a5eed1ef8906) · 10:58:34 · Alexey · record UI CORE main integration conflicts | PR отсутствует | 7 / 215 | 148 | Архив evidence; на 1 commit и 1 audit report впереди core-main-audit-source |
| core/STORAGE-001 | [ddabd940](https://github.com/avsuglobov/Var3-Qwen/commit/ddabd94066119565cd0fd932e4d9d0387c6c32a9) · 14:17:06 · Alexey · replace legacy CORE/UI branch instructions with task-branch workflow | PR отсутствует; prompt base ddabd940 | 0 / 4 | 0 | Подготовлена, собственных commits/CI нет; стартовый gate требует обновить base |
| design/UI-BASELINE-001 | [ddabd940](https://github.com/avsuglobov/Var3-Qwen/commit/ddabd94066119565cd0fd932e4d9d0387c6c32a9) · 14:17:06 · Alexey · replace legacy CORE/UI branch instructions with task-branch workflow | PR отсутствует; prompt base ddabd940 | 0 / 4 | 0 | Подготовлена, собственных commits/CI нет; стартовый gate требует обновить base |

### Сопоставление веток и архивов
- Coordination и archive/coordination-source имеют общий merge base 749a4048; current Coordination на 30 commits впереди archive snapshot.
- archive/ui-core-main-audit-source — прямое продолжение archive/core-main-audit-source на один commit; добавлен один отдельный integration report.
- archive/integration-ui-core-merge-source имеет 0 file diff относительно main tree ee76655, но сохраняет отдельный merge commit и provenance.
- core/STORAGE-001 и design/UI-BASELINE-001 — две независимые task refs с одинаковым начальным SHA; пока это пустые ветки, не дубли готовой реализации.
- Старые refs saas/w4-product-foundation и UI-frontend отсутствуют после merge; их exact HEAD сохранены в PR #127/#131 metadata.

### Полнота и governance
Branch API: page 1 = 8 refs, page 2 = 0 — полный охват. Все refs возвращают protected=false. Rulesets API вернул пустой список; branch-protection endpoint — 403, поэтому эффективные required reviews/checks остаются UNKNOWN. Архивирование/удаление refs не выполнялось.


Срез GitHub на 2026-12-22 около 15:18 UTC. API pagination: branches page 1 = 34, page 2 = 0. Для каждой ветки проверены HEAD и последний commit; для сравнения использован GitHub compare с `main@d15d4d1d60ebcb79684f1700aeab9b624e6aa179`. Ahead/behind — число коммитов относительно актуального main; файлы — compare summary, если не оговорено отдельно.

| Ветка | HEAD SHA | Последний commit (UTC, автор) | Сообщение последнего commit | PR / base | Ahead / behind | Файлы | Оценка состояния |
|---|---|---|---|---|---:|---:|---|
| `architecture/w2-1-1d-e-f06-f02-implementation` | `2d0ca5427bafed3ed695c8e05a3b646f0f581762` | 2026-12-21 14:19:25 · avsuglobov | docs(status): record F-02 evidence boundary and D1 deferral | #121 merged / main | 0 / 64 | 0 | Предок main; historical branch PR #121. |
| `audit/block-a-independent-security-audit-publication` | `5574cc9599af463fda2eb1f46435f65cf96c19e5` | 2026-12-21 12:44:26 · avsuglobov | docs(audit): publish complete Block A independent audit package | Нет PR / сравнение с main | 20 / 91 | 24 | Нет PR; 24 audit-файла, 7 findings; summary severity несогласован; F-01…F-05 имеют code-level follow-up в main, F-06/F-07 требуют review. |
| `audit/comprehensive-runtime-verification-2026-12-22` | `c1d26c1c7993c800e7397af120ef21c2ad6a592e` | 2026-12-22 11:14:07 · avsuglobov | audit(run-001): SHA256SUMS extended to cover early-session artifacts (54 evidence files + branch-results.csv) | #125 open, ready / main | 15 / 15 | 69 | Только docs/audits; 7 findings; 34/34 check-runs success; не слито. |
| `audit/transactional-core-v1.3` | `b1f5494495f59f96f150f8c5defd061aafae6f32` | 2026-12-15 10:02:28 · Z User | docs(audit): publish Transactional Core v1.3 verification artifacts | Нет PR / сравнение с main | 1 / 650 | 11 | Историческая версия audit artifacts. |
| `audit/transactional-core-v1.4` | `0f3a74a68953b288882bb8e1cb73fdd6bbaf8025` | 2026-12-15 11:04:52 · Z User | docs(audit): publish Transactional Core v1.4 review artifacts | Нет PR / сравнение с main | 2 / 650 | 26 | Историческая версия audit artifacts. |
| `audit/transactional-core-v1.5` | `bbc7ed4b685a411579b7ea1a2e011acc6ec0cf13` | 2026-12-15 13:00:34 · audit-runner | docs(audit): publish Transactional Core v1.5 review artifacts | Нет PR / сравнение с main | N/A | N/A | Нет общего ancestor с main; compare не подтверждает ancestry. |
| `audit/transactional-core-v1.5.1` | `7c1d93207b11e5e12555ec23d61a007701f9e8df` | 2026-12-15 14:12:49 · audit-runner | docs(audit): publish Transactional Core v1.5.1 review artifacts | Нет PR / сравнение с main | 3 / 650 | 53 | Более поздняя audit-версия; сопоставить с v1.3/v1.4 перед архивированием. |
| `ci/ui-only-design-branches` | `efc2fedffb55667de9f0f804c7295c9b9ea69e96` | 2026-12-20 12:58:28 · avsuglobov | test(ui): verify notification panel before screenshot | #106 open Draft / main | 95 / 227 | 69 | Сильно отстаёт; пересекается с #119/#120/#124. |
| `docs/ofq1-b08-3-provenance-reconciliation` | `44edfa1e337925967d3d93bb55591d442b5cc1af` | 2026-12-20 03:33:57 · avsuglobov | docs(txcore): record B-08.3 security gate provenance | Нет PR / сравнение с main | 4 / 230 | 4 | Docs-only ветка без PR. |
| `docs/ofq2-timeout-contract` | `b21d4928f760e0cc4cc578f5e1f614ebaea7fc33` | 2026-12-20 06:13:32 · avsuglobov | docs(txcore): mark historical owner decision snapshot | Нет PR / сравнение с main | 5 / 230 | 3 | Docs-only ветка без PR. |
| `docs/w2-1-1b-d12-owner-authorization` | `b16b826e57a0c71b8f6c23b0eb785eb29dc580b4` | 2026-12-20 06:08:06 · avsuglobov | docs(w2): record D-12 owner authorization | Нет PR / сравнение с main | 1 / 230 | 1 | Docs-only ветка без PR. |
| `docs/w2-1-1b-od05-d11-spec` | `7cbca1bf6a58e3c4c8bef585e095e7c33c840d34` | 2026-12-20 06:05:05 · avsuglobov | docs(w2): make D-11 a read-only credential readiness gate | Нет PR / сравнение с main | 6 / 230 | 2 | Docs-only ветка без PR. |
| `docs/w2-doc01-reconciliation-2026-12-20` | `1f567a12fc2dc7c3a8f934a79a980b44e8ec57ab` | 2026-12-20 04:14:41 · avsuglobov | docs(w2): reconcile implementation status and evidence | Нет PR / сравнение с main | 1 / 230 | 7 | Docs-only ветка без PR. |
| `fix/ui-1-3-auth-dialogs-tasks` | `2135fca9c7720e90ac79cf78ed1f03e5926b51ca` | 2026-12-20 15:09:09 · avsuglobov | fix(ui): finalize UI-1–UI-3 with mail and Telegram read-only details | #114 open Draft / main | 8 / 226 | 10 | Отстаёт; 10 общих файлов с #119/#120/#111. |
| `fix/ui-audit-harness-2026-12-21` | `d4fcb0387cb472466baf7ccda5ee2ecfa83897d1` | 2026-12-22 06:00:44 · avsuglobov | merge(ui): synchronize audit harness with consolidated UI branch | #120 open Draft / main | 123 / 15 | 46 | #120 Draft; 23/23 check-runs success; dependent on #119 (87 ahead / 0 behind, 5 additional files). |
| `fix/ui-audit-server-lifecycle` | `8b69028fdb9a93931ecc8e9ada757de3b3d00776` | 2026-12-22 07:45:02 · avsuglobov | fix(ui-audit): isolate server lifecycle state per process | Нет PR / сравнение с main | 13 / 15 | 9 | Без PR; 9 common files with #124; branch pair diverged 5 ahead / 1 behind. |
| `fix/ui-crm-filter-empty-state` | `f7980988b3d62566c993ff27195c279bc84de913` | 2026-12-20 13:41:20 · avsuglobov | test: cover CRM table empty states | #108 open Draft / main; #116 merged / integration | 4 / 227 | 4 | Источник #116 в integration; #108 остаётся открытым к main. |
| `fix/ui-dialog-filter-selection` | `5ae25b90dce1b01d18090e565d622c48e88f5b7b` | 2026-12-20 14:41:25 · avsuglobov | test(ui): cover inbox load and mutation error feedback | #111 open Draft / main; #115 merged / integration | 39 / 227 | 18 | Source PR #115 уже в integration; #111 пересекается с #119. |
| `fix/ui-invoice-kpi-count` | `bf7a7ecf87010ce344fda206f583c3bf4e0852ba` | 2026-12-20 13:55:34 · avsuglobov | test: distinguish invoices from other documents | #110 open Draft / main; #117 merged / integration | 2 / 227 | 2 | Source PR #117 уже в integration; #110 остаётся открытым. |
| `fix/ui-kpi-workspace-switcher` | `2917eaaa31a84dabeb20005b65ba238ae9e1263a` | 2026-12-20 13:24:18 · avsuglobov | test: correct regression test formatting | #107 open Draft / main | 8 / 227 | 4 | Отстаёт; пересекается с #119/#120. |
| `fix/ui-manager-conversation-kpi` | `395a748488b717af104011a578621eeccdab13ed` | 2026-12-20 13:52:21 · avsuglobov | test: verify manager conversation KPI semantics | #109 open Draft / main; #118 closed-unmerged / integration | 3 / 227 | 3 | #118 закрыт без merge; #109 остаётся открытым к main. |
| `hotfix/prefs-gc-p0` | `dc168b9b0255b020d36e9c147f31068227ea0cb2` | 2026-12-14 10:14:36 · Z User | fix(storage): prevent prefs writes from deleting workspace blobs | Нет PR / сравнение с main | 1 / 661 | 2 | Нет PR; логика уже в main через PR #60 / 744267c; ветка содержательно избыточна, архивирование только после owner approval. |
| `implementation/w2-1-1b-provisioning-tool` | `6a390a94ff57a718a5faf9b680ecd3dec37bbc4a` | 2026-12-19 12:54:52 · avsuglobov | fix(txcore): use a consistent snapshot for OFQ-1 preflight (F-08) (#102) | Нет PR / сравнение с main | 0 / 230 | 0 | История уже предок main; отдельного diff нет. |
| `implementation/w2-1-1b-provisioning-tooling` | `ab270ba1735e3728f6414e221631a5ba9e847c3d` | 2026-12-20 09:14:19 · avsuglobov | Avoid bytecode cache artifacts in PB-17 hygiene run | #103 merged / main | 91 / 230 | 4 | PR #103 merged, но branch имеет остаточные уникальные коммиты; не считать полностью слитой. |
| `implementation/w2-1-1b-tool` | `630ade5ca1dcdfd5121eae8ef88176c0ed441a88` | 2026-12-20 09:15:31 · avsuglobov | Test fail-closed CLI exit-code contract | Нет PR / сравнение с main | 43 / 230 | 4 | Параллельная implementation-ветка без PR. |
| `implementation/w2-1-1c-tac-keyring-backend` | `2b9da3375691c68cb41139eb338f8ec6b0e2ad03` | 2026-12-20 13:03:16 · avsuglobov | Fix Node integration assertion to ignore diagnostic on success | #104 merged / main | 29 / 229 | 7 | PR #104 merged, но branch сохраняет diff относительно main. |
| `implementation/w2-1-1d-e-vps-f02-f06` | `2c167675c874d3db74412177c97063a45744e10c` | 2026-12-20 14:29:37 · avsuglobov | ci(W-2.1.1e): add TAC-09 static acceptance workflow | #113 closed-unmerged / implementation/w2-1-1c-tac-keyring-backend | 39 / 229 | 15 | Закрыта без merge; вероятно частично заменена #121, но уникальный diff не снят с повестки. |
| `integration/ui-fw-2026-12-20` | `542e0900d22a33d84ca7b3de2dfdb0fd50599556` | 2026-12-22 05:28:26 · avsuglobov | fix(a11y): use theme-aware critical text in settings | #119 open Draft / main | 36 / 15 | 43 | #119 Draft; 23/23 check-runs success; PR API 108 files vs compare 43; overlaps with #120/#124/#123. |
| `main` | `d15d4d1d60ebcb79684f1700aeab9b624e6aa179` | 2026-12-22 15:09:07 · avsuglobov | docs(owner): refresh repository map and W-3.1 status (2026-12-22) | — | 0 / 0 | 0 | Основная ветка; последний commit — owner-документация; code-bearing baseline остаётся PR #121. |
| `release/verified-ui-fixes-2026-12-20` | `94fa97c3319cc1edd78f9248415170c43c731d3c` | 2026-12-20 14:19:16 · avsuglobov | fix(ui): apply verified UI and accessibility fixes | #112 merged / main | 1 / 227 | 15 | Audit branch matrix сообщает 0 patch-id вне main; ancestry не совпадает, проверить перед архивированием. |
| `saas/product-foundation` | `9c2ac65106566e9870cf37aa849643e9155adb47` | 2026-12-21 11:59:55 · avsuglobov | test(saas): tighten typed membership adapter fixtures | #122 open Draft / architecture branch | 14 / 91 | 7 | #122 Draft; 14/91 относительно main, 14/27 относительно текущего base branch; 0 check-runs на HEAD. |
| `saas/w3-1-tenant-control-plane` | `7c539d87ad69a2cc865088ad16c9697868563e87` | 2026-12-22 · avsuglobov | W-3.1 final remediation | #123 merged / main | historical | — | **Merged в main**; branch — historical source, не активная ветка. |
| `security/ofq1-f08-repeatable-read` | `426d2394e539a075c4d184cbadcdd27eb3a38acb` | 2026-12-19 12:44:00 · avsuglobov | test(txcore): assert consistent OFQ-1 preflight snapshot | #102 merged / main | 2 / 231 | 2 | PR merged, но compare оставляет residual diff; проверить patch-id до архивации. |
| `ui/mobile-touch-polish` | `54e889a00f2d5665875eb531f67e792455d01681` | 2026-12-22 13:42:52 · avsuglobov | Fix audit P1a server lifecycle | #124 open Draft / main | 17 / 15 | 12 | #124 Draft; 1 check-run success, but UI audit run #51073233102 has internal P1b/P5 FAIL. |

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


## Срез 2026-12-22 15:18 UTC — уточнения

- Все 33 рабочие ветки сравнены с `main@d15d4d1d60ebcb79684f1700aeab9b624e6aa179`; `audit/transactional-core-v1.5` не имеет общего ancestor, поэтому ahead/behind неприменимы.
Исторический snapshot PR #123 до merge: HEAD `b7a5938dce8c`, 222/35, 170 файлов, PG16/17 8/8; позднее ветка merged в main через `f3fb58b` и больше не является активным ref.
- PR #122: compare с текущим target branch `architecture/w2-1-1d-e-f06-f02-implementation` — 14 ahead / 27 behind; относительно main — 14/91. Base divergence требует решения, не автоматического rebase.
- `hotfix/prefs-gc-p0` содержательно superseded: guard и тест присутствуют в main через PR #60. Не удалять без отдельного согласования.
- `audit/block-a-independent-security-audit-publication` — отдельная ветка без PR; аудит исторический, severity summary требует сверки.


**Граница актуальности compare:** таблица ahead/behind измерена относительно `main@d15d4d1` до публикации owner-doc refresh commit `264af713`. После этого main получил один owner-docs commit; для веток с общим ancestor текущий behind на один больше, ahead не изменился. Само приложение не менялось.

## Текущие активные refs — проверка 2026-12-23

**Текущая проверка branch refs:** GitHub branch search вернул 2 refs, следующая страница пуста.

| Активная ветка | HEAD / статус | Назначение |
|---|---|---|
| `main` | `d2580c7e8571705529320790cddd51af0bb97d23` | Основная интегрированная ветка |
| `saas/w4-product-foundation` | `51502aac2ab541d8d9f42b04ea1a25584f87d319` | Единственная активная feature-ветка, PR #127 Draft |

### Как читать историческую матрицу выше
Таблица 34 веток выше относится к snapshot 2026-12-22 и не является текущим списком активных refs. После этого:
- `saas/w3-1-tenant-control-plane` вошла в main через PR #123;
- `ui/mobile-touch-polish` вошла в main через PR #124;
- audit branches #125 и #128 опубликованы в main как docs-only;
- PR #126 dependency update вошёл в main;
- PR #119/#120/#122 и ряд UI PR закрыты без merge;
- в активных refs остались только main и ветка W-4, видимые GitHub branch search.

Не считать закрытые PR source branches активными. Не удалять и не архивировать ветки самостоятельно: текущий реестр описывает только обнаруженные refs; история их PR остаётся в документе 19.

## Текущий полный refs snapshot — 2026-12-23 14:43 UTC

Branch API pagination: page 1 = 2 refs, page 2 = 0. Текущих веток ровно две.

| Branch | HEAD SHA | Последний commit | PR / base | Ahead / behind main | Изменения |
|---|---|---|---|---:|---|
| main | [`c1e347913a17b48c5da1f6cdd247adc2bacd6e01`](https://github.com/avsuglobov/Var3-Qwen/commit/c1e347913a17b48c5da1f6cdd247adc2bacd6e01) | 2026-12-23 11:41:25Z · Alexey Suglobov · docs(owner): record approved decisions for blocks 6-10 | — | 0 / 0 | Интегрированная ветка; последний commit owner docs. |
| saas/w4-product-foundation | [`ed567d1ae9e0f9bdc4b13363643ecee22ec21599`](https://github.com/avsuglobov/Var3-Qwen/commit/ed567d1ae9e0f9bdc4b13363643ecee22ec21599) | 2026-12-23 14:01:57Z · avsuglobov · ci: reduce duplicate and unrelated checks | [PR #127](https://github.com/avsuglobov/Var3-Qwen/pull/127), base main | **314 / 287** | 314 unique commits; 118 файлов (+9 286 / −42); W-4 SaaS foundation. |

- Compare status: diverged; merge base f3fb58b90bc5a513e9cfc896a6511fcfeb835f51 (merge PR #123).
- Файловые области: 13 workflows; 32 infra/txcore; 25 web/lib; 3 web/app; 21 tests; 17 docs/waves; 4 docs/owner; 2 scripts; DEPLOY.md.
- PR #127: 0 submitted reviews, 0 inline threads; на HEAD ed567d1 — 14 Actions runs action_required, 0 check-runs, jobs отсутствуют.
- Ранее успешный W-4 PG16/PG17 run [51327800275](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51327800275) относится к SHA 6212a1f, не к текущему HEAD.
- Предыдущий snapshot 2026-12-22 содержал 34 ветки. Сейчас GitHub branch API показывает только main и saas/w4-product-foundation.
- Остальные исторические source refs не присутствуют в текущем branch list. API branch list не предоставляет историю удаления; не маркировать refs удалёнными/архивированными без отдельного доказательства.
- Закрытые без merge PR source branches также отсутствуют в текущих refs. Их PR-история сохранена в документе 19.
- Не удалять, не архивировать и не переименовывать ветки; branch mutations не выполнялись.

## Текущий полный refs snapshot — 2026-12-23 15:11 UTC

Branch API pagination: page 1 = 2 refs, page 2 = 0. Активны ровно две ветки.

| Branch | HEAD SHA | Последний commit | PR / base | Ahead / behind main | Изменения / статус |
|---|---|---|---|---:|---|
| `main` | [`76c1aa8fb32c2fddf9bd27727b106bdbe5bd4265`](https://github.com/avsuglobov/Var3-Qwen/commit/76c1aa8fb32c2fddf9bd27727b106bdbe5) | 2026-12-23 15:04:36Z · Alexey Suglobov · `docs(owner): refresh full GitHub map and W-4 status (2026-12-23)` | — | 0 / 0 | 15 owner-doc files, +1 093 / −12; application code не менялся. |
| `saas/w4-product-foundation` | [`ed567d1ae9e0f9bdc4b13363643ecee22ec21599`](https://github.com/avsuglobov/Var3-Qwen/commit/ed567d1ae9e0f9bdc4b13363643ecee22ec21599) | 2026-12-23 14:01:57Z · avsuglobov · `ci: reduce duplicate and unrelated checks` | [PR #127](https://github.com/avsuglobov/Var3-Qwen/pull/127), base `main` | **314 / 288** | 314 unique commits; 118 files, +9 286 / −42; Draft, не принято. |

- Merge base W-4: `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51` (PR #123 merge). Сравнение main-side diff (288 commits / 141 paths) и W-4-side diff (314 commits / 118 paths) выявило 4 общих owner-doc пути `docs/owner/25–28`; blob SHA у всех четырёх одинаковы. Остальные 114 путей W-4 не затронуты main-side diff после base.
- На W-4 HEAD: 14 Actions runs `action_required`, 0 check-runs. Более ранний run [#51345864715](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51345864715) успешен на SHA `8ab9888`, но шесть commits после него не покрыты.
- PR #127: 0 submitted reviews, 0 inline review comments; branch refs не менялись. Удаление/архивация refs не выполнялись и не предлагаются без отдельного согласования владельца.
- Историческая матрица 34 веток от 2026-12-22 сохранена без переписывания; текущий API не предоставляет достаточных доказательств, чтобы маркировать отсутствующие refs как удалённые или архивированные.

---

## Current compare correction — 2026-12-24 14:33 UTC

Compare recalculated against main@f1b78d5 after five owner-doc-only commits since code snapshot 5adcc70:
- UI-frontend: 93 ahead / 6 behind; 45 files (+1 015 / −145).
- saas/w4-product-foundation: 513 ahead / 295 behind; 140 files (+12 408 / −79).
- This refresh adds one further docs-only commit to main, so resulting behind counts are UI 6 and W-4 295. No application-code diff changes.

---

## Финальная сверка — 2026-12-24 14:36 UTC

- Main HEAD до этой owner-doc коррекции: 64b4c9a1bace31e784838973793bd8bfae08e39d; application-code snapshot: 5adcc7090e6a0f963cb397783fe535b463f42b52. Текущая корректировка создаёт ещё один docs-only commit; ожидаемый main history после неё — 1 469 commits.
- Branch compare относительно main@64b4: UI-frontend 93 ahead / 6 behind (45 files); W-4 513 ahead / 295 behind (140 files). После текущего docs-only commit expected: UI 93/7, W-4 513/296.
- UI audit #51603468604: full build и P1a success; сейчас выполняется P2; последующие фазы и keyboard/a11y E2E ещё pending.
- W-4: PR #127 Draft; CI Vitest failure #51602458853 и W-0.1 PG16/PG17 migrations failure #51602458826 остаются. 24/27 check-runs success, 2 failure, 1 skipped; logs API 404.
- Только owner-docs; код, тесты, workflow, инфраструктура, branches и PR не меняются.

## Branch-register row correction

The main row above records the parent snapshot 64b4c9a1. This row cleanup is an additional docs-only commit. At the parent snapshot, branch compare was UI 93 ahead / 7 behind and W-4 513 ahead / 296 behind; after this row-fix commit, expected behind counts are UI 8 and W-4 297. Application code and branch content are unchanged.


## Live branch snapshot — 2027-01-02 11:29 UTC+07

| Branch | HEAD | Статус |
|---|---|---|
| main | `2c1ec969a965b5f766035fec32965d43c4d212b0` | Owner-docs refresh; CI #53248634748 queued. Previous main SHA `ef17be03` CI #53157980508 success. |
| Coordination | `f188cb09ffff70db613ea347d9fcdbdc0b606978` | Current coordination record. |
| CORE | `204f1f885463b9581e15a1c759603930e3a6b725` | W-4 #53248390898 queued. |
| DESIGN | `c17c9f59a91aff2d704e9498b5766a220b5f4adc` | Exact-HEAD UI audit not evidenced; last found audit failed on older SHA. |
| SECURITY | `d4e6dd8e1180fe3405cbe97efbc843bde514a8eb` | OX-0004 exact-HEAD acceptance pending; PR #180 open/unmerged. |
| OPS | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | No unique commits. |
| AI PLATFORM | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | No unique commits. |
| COMMERCIAL | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | No unique commits. |

This focused register covers the active SaaS workstreams, not every repository ref. Branch existence alone is not progress evidence.


## Current branch refs — 2027-01-02 11:40 UTC+07

| Branch | HEAD | Latest evidence |
|---|---|---|
| main | `3ed1bcd36d3619601c1dc8b5a90883aa2021eff7` | CI #53248865414 SUCCESS. |
| Coordination | `f188cb09ffff70db613ea347d9fcdbdc0b606978` | Does not yet include CORE latest commit dcea957. |
| CORE | `dcea9577ec2d49d3982f1b6910582364ce10efc0` | W-4 #53249023366 FAILURE PG16/PG17. |
| DESIGN | `c17c9f59a91aff2d704e9498b5766a220b5f4adc` | UI audit #53248452116 IN_PROGRESS PG16/PG17. |
| SECURITY | `d4e6dd8e1180fe3405cbe97efbc843bde514a8eb` | CI/W-4/W-3.1/UI static/drift PASS; UI audit #53248406581 IN_PROGRESS; PR #180 open. |
| OPS | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | No unique commit or task CI. |
| AI PLATFORM | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | No unique commit or task CI. |
| COMMERCIAL | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | No unique commit or task CI. |

This is the focused SaaS workstream register, not a complete list of every repository ref.


## Полный live inventory всех веток репозитория — 2027-01-02 14:15 UTC+07

GitHub API показывает **10 существующих веток**. Подробный operational status и workflow refs опубликованы в Coordination: [REPOSITORY-BRANCH-STATUS-20270102.md](https://github.com/avsuglobov/Var3-Qwen/blob/Coordination/docs/coordination/reports/REPOSITORY-BRANCH-STATUS-20270102.md).

| Branch | Current HEAD | Status |
|---|---|---|
| `main` | `d731f1cff1c597350751ece6891f969d2112bab6` | CI #53249467893 SUCCESS. |
| `Coordination` | `a38b974c4dab4e50cd9e7fc84b09d7b1fc07b6af` | Active documentation branch. |
| `core/CORE-TENANT-ISOLATION-REGRESSION-20261230` | `4ab931fc6f4f6d59e5df76726de11a4133c30837` | W-4 #53263059896 PG16/PG17 PASS on ancestor SHA `1afedb3`, not exact HEAD. |
| `core/P0-E-DURABLE-STORAGE-20270102` | `04688b473ba8376a8694585d22a9191aaa6a5a78` | PG17 PITR/restore PASS; PG16 and remaining tests queued; older authoritative-storage run has PG17 Typecheck failure. |
| `design/DESIGN-ACCESSIBILITY-FOLLOWUP-20261230` | `335905d136c288843765eb3617506ac216579d7b` | Exact-HEAD UI audit FAILED on PG16/PG17 browser regressions. |
| `security/ASYNC-TENANT-ISOLATION-20270101` | `d00b6f8b290ef5f79444260fc71179f85fdcd81c` | Preflight/staging/drift/W-3.1 PG17 PASS; CI/W-4/UI checks pending/running; PR #180 open. |
| `ops/SAAS-OPS-DR-20261231` | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | NOT STARTED / no task-specific commit or CI. |
| `ai-platform/SAAS-AI-PLATFORM-20261231` | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | NOT STARTED / no task-specific commit or CI. |
| `commercial/SAAS-COMMERCIAL-20261231` | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | NOT STARTED / no task-specific commit or CI. |
| `security/SAAS-SECURITY-20261231` | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | STALE / superseded by active async SECURITY branch. |

Only open PR: #180 (SECURITY → main), not merged. Open workstream issues: #174–#179. Main CI PASS is not equivalent to workstream acceptance. Customer-data admission and SaaS launch remain NO-GO.
