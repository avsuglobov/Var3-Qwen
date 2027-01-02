# Карта GitHub-разработки Var3-Qwen

## Актуальная карта разработки — 2026-12-26 21:32 UTC+07

- main HEAD на момент среза: bdf5fdc2; code tree после CORE+UI merge: ee76655f.
- 8 refs: main, Coordination, две подготовленные task branches, четыре archive refs.
- 133 PR: 118 merged, 15 closed-unmerged, 0 open.
- CORE/W-4 PR #127 и UI PR #131/#132 находятся в ancestry main.
- PR #130 закрыт без merge; часть его UI-файлов совпадает с main, часть имеет более позднюю версию. PR #133 закрыт как duplicate, tree diff к main на момент merge — 0 файлов.

### Mermaid — текущая карта задач, веток и PR

```mermaid
flowchart TD
  MAIN["main · code tree ee76655<br/>HEAD bdf5fdc2"]
  W4["CORE / W-4"]
  P127["PR #127 · merged"]
  UI["UI-frontend"]
  P131["PR #131 · merged"]
  P132["PR #132 · merged"]
  ACCEPT["CORE+UI acceptance<br/>53 scenarios NOT RUN"]
  COORD["Coordination · 628cf0d6<br/>124 ahead / 1128 behind"]
  STOR["core/STORAGE-001<br/>ddabd940 · 0 ahead / 4 behind"]
  DESIGN["design/UI-BASELINE-001<br/>ddabd940 · 0 ahead / 4 behind"]
  ARCH["4 archive refs<br/>historical snapshots"]
  P133["PR #133 · closed duplicate"]
  P130["PR #130 · closed unmerged<br/>partial file overlap"]

  W4 --> P127 --> MAIN
  UI --> P131 --> P132 --> MAIN
  MAIN --> ACCEPT
  COORD --> STOR
  COORD --> DESIGN
  ARCH -. preserves history .-> COORD
  P133 -. duplicate tree .-> MAIN
  P130 -. partial overlap / no direct merge .-> UI
```

Точные branch heads, compare counts и последние commit metadata — в 18-branches-register.md. Полная PR history — в 19-pull-requests-register.md. Исторические ветки не считать активными только по наличию refs; archive refs сохранены для provenance и не удалялись.


**Срез GitHub:** 2026-12-25 15:03 UTC.
**Кодовый срез:** main @ 5adcc7090e6a0f963cb397783fe535b463f42b52; main HEAD до owner-doc refresh — 201388c8d53bd9ba0e5a4826bf51112e8d43d46d.
**Структура:** 3 refs; 129 PR (115 merged / 13 closed-unmerged / 1 open Draft); 1 474 main commits; W-4 824/301; UI 129/12.

## Актуальная карта — 2026-12-25 15:03 UTC

| Направление | Ветка / PR | HEAD / compare | Статус |
|---|---|---|---|
| Принятый фундамент | `main`; последний feature merge PR #124 | `201388c8`; code snapshot `5adcc709` | В main нет нового application-code merge после `5adcc709`; current CI #51803675949 success, 2/2 jobs. |
| SaaS Product Foundation | `saas/w4-product-foundation` / [PR #127](https://github.com/avsuglobov/Var3-Qwen/pull/127) | `a4c9abb`; 824 ahead / 301 behind; 179 files | Draft, не merged. Source outbox/relay/TC projection присутствуют в ветке; PG16/17 acceptance failed из-за ambiguous `aggregate_sequence`. |
| UI | `UI-frontend`; открытого PR нет; PR #129 merged только в эту ветку | `c0e5abf`; 129 ahead / 12 behind; 58 files | Full audit #51763294988 PASS на `5050e45`; Stage B/C не закрыты до unit-test, device/screen-reader и backend lifecycle contract. |

### Ключевые связи и ворота
```mermaid
flowchart TD
  MAIN["main @ 201388c8<br/>code snapshot 5adcc709"]
  W4["W-4 @ a4c9abb<br/>824 ahead / 301 behind"]
  P127["PR #127 · Draft"]
  PG["Disposable outbox / TC projection<br/>PG16 + PG17 failed"]
  FIX["Fix aggregate_sequence ambiguity"]
  UI["UI-frontend @ c0e5abf<br/>129 ahead / 12 behind"]
  UIRUN["UI audit #51763294988 · PASS<br/>code SHA 5050e45"]
  UIGATE["Stage B/C gates remain open"]
  SHARED["Shared workflow<br/>ui-audit.yml"]
  MAIN --> W4 --> P127 --> PG --> FIX
  UI --> UIRUN --> UIGATE
  W4 -.-> SHARED
  UI -.-> SHARED
```

Дублирующих текущих refs не обнаружено. 13 closed-unmerged PR source refs отсутствуют в текущем списке веток; они не считаются активными ветками.

## Историческая карта — 2026-12-25 14:47 UTC

| Направление | Ветка / PR | Текущий статус |
|---|---|---|
| Принятый фундамент | main; PR #121/#123/#124 merged | Кодовая основа в main; последняя code-bearing точка 5adcc7090e6a0f963cb397783fe535b463f42b52. Critical OFQ-1 execution остаётся disabled. |
| SaaS Product Foundation | `saas/w4-product-foundation` / [PR #127](https://github.com/avsuglobov/Var3-Qwen/pull/127) | Draft, 823 commits, 823 ahead / 297 behind; 179 files (+20 547 / −81). Disposable outbox/projection slice реализован в ветке; PG16/17 acceptance текущего HEAD выполняется. |
| UI | `UI-frontend` | 129 ahead / 8 behind, 58 files (+1 885 / −239), PR отсутствует. Full audit #51763294988 PASS на 5050e45; Stage B/C ещё имеют отдельные критерии закрытия. |
| PR #129 | merged into UI-frontend | TAC test key correction вошла только в UI branch, не в main. |
| Общий workflow | `.github/workflows/ui-audit.yml` | Единственный подтверждённый общий изменённый путь W-4/UI; нужен совместный review перед merge. |

### Mermaid — текущая карта задач, веток, PR и контрольных ворот

```mermaid
flowchart TD
  MAIN["main · ec7b16fe<br/>code snapshot 5adcc709"]
  W4["W-4 · 1a5572f<br/>823 ahead / 297 behind"]
  P127["PR #127 · Draft"]
  OUTBOX["Source outbox + relay + TC projection<br/>PG16/PG17 retest in progress"]
  PREVFAIL["Previous SHA 19a1ff0<br/>SQL syntax failure; fix commits applied"]
  UI["UI-frontend · c0e5abf<br/>129 ahead / 8 behind"]
  UIRUN["UI full audit #51763294988<br/>SUCCESS on 5050e45"]
  UIBLOCK["Stage B/C still open<br/>unit test + device/screen reader + backend lifecycle contract"]
  SHARED["Shared path<br/>.github/workflows/ui-audit.yml"]
  MAIN --> W4 --> P127 --> OUTBOX
  OUTBOX -. "historical failure fixed; retest" .-> PREVFAIL
  UI --> UIRUN --> UIBLOCK
  W4 -.-> SHARED
  UI -.-> SHARED
```

**Текущие ворота:** W-4 — дождаться PG16/PG17 outbox/projection acceptance и полного CI на exact HEAD; затем отдельный review. UI — отдельно выполнить Workspace selection unit test, физическую mobile проверку, screen-reader review и закрыть backend lifecycle contract. Реальная Tenant mapping и OAD-05 не снимаются этой disposable реализацией.

**Полнота:** refs 3/3 (pages 1–2); PR 129/129 (pages 1–3); main commits 1 470 (pages 1–15, page16 empty; pages 1–14 retained from previous full index); W-4 delta 310 (pages 1–4 to previous HEAD); UI delta 36 (page 1). Global Actions 100/19 840 — partial; exact SHA workflows checked.

## Историческая сводка направлений — 2026-12-24

| Направление | Ветка / PR | Фактический статус |
|---|---|---|
| Принятый TAC / OFQ-1 фундамент | architecture / PR #121 | Слито в main; critical execution остаётся disabled. |
| SaaS Product Foundation | `saas/product-foundation` / #122 | Draft; base — architecture-ветка; 14 ahead / 91 behind main, 14/27 относительно текущего base; 7 файлов; check-runs на HEAD не найдены. |
| W-3.1 Tenant mapping / control plane | PR #123 merged | Tenant Control Plane в main; mapping/migration/cutover требуют отдельного owner approval. |
| UI integration | `integration/ui-fw-2026-12-20` / #119 | Draft; 36 ahead / 14 behind; PR files API сообщает 108 файлов, compare endpoint — 43; 23/23 check-runs success. |
| UI audit harness | `fix/ui-audit-harness-2026-12-21` / #120 | Draft; 123 ahead / 14 behind; 46 файлов; 23/23 check-runs success; зависимая ветка #119 (87 ahead / 0 behind, 5 дополнительных файлов). |
| Mobile touch polish | `ui/mobile-touch-polish` / #124 | Draft; 17 ahead / 14 behind; 12 файлов; 1 check-run success, но UI-аудит #51073233102 имеет внутренние P1b/P5 FAIL. |
| Runtime audit publication | `audit/comprehensive-runtime-verification-2026-12-22` / #125 | Open, не Draft; 15 ahead / 0 behind; 69 docs/audits-файлов; 10/10 CI success; не слито. |
| UI одиночные фиксы | PR #106–#114 | Большинство веток отстаёт на 211–212 коммитов и пересекается с #119/#120. |
| Старые W-2 / OFQ / docs ветки | `implementation/*`, `audit/*`, `docs/*`, `hotfix/*` | Разный остаточный diff; часть ancestry в main, часть требует owner-review; не удалять автоматически. |

## Mermaid — текущая цепочка задач, веток и PR

```mermaid
flowchart TD
  M["main · 1cb332 · кодовая база после PR #121"]
  A["W-2.1.1d/e + F-06 / PR #121"]
  PF["SaaS Product Foundation · branch"]
  P122["PR #122 · Draft · base=architecture"]
  W3["W-3.1 Tenant mapping / control plane · b7a5938"]
  P123["PR #123 · merged · f3fb58b"]
  UI["UI integration · 542e090"]
  P119["PR #119 · Draft"]
  H["UI audit harness · d4fcb03"]
  P120["PR #120 · Draft"]
  MOB["Mobile touch polish · 54e889a"]
  P124["PR #124 · Draft"]
  AUD["Runtime audit docs · c1d26c1"]
  P125["PR #125 · open · docs-only"]
  OLD["UI source fixes #106–#114"]
  M --> A --> P122
  PF --> P122
  M --> P123
  W3 --> P123
  M --> P119
  UI --> P119
  UI --> H --> P120
  M --> P124
  MOB --> P124
  M --> P125
  AUD --> P125
  OLD -. "пересечения файлов / устаревшие базы" .-> P119
  P119 -. "общая история / зависимая ветка" .-> P120
  P119 -. "3 общих файла" .-> P124
  P122 -. "2 общих файла: context.ts + tenant-context.test" .-> P123
```

## Важные факты связей

- PR #121 merged; его source branch является предком main (0 ahead, 49 behind).
- PR #122 базируется на ветке PR #121, но эта base уже отстаёт от main; PR #122 нужно отдельно перебазировать/перенацелить и прогнать проверки.
- PR #123 текущий SHA `b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8`; compare относительно snapshot main d15 показывает 222/35. На этом SHA 1 296/1 296 тестов PASS; ограниченная W-3.1 live PG suite 8/8 на PG16 и 8/8 на PG17. Полная request-surface isolation, owner mapping и provisioning acceptance остаются открытыми.
- PR #119 и #120 имеют 43 общих файла по PR files API; сравнение веток показывает, что #120 содержит историю #119 и отличается от неё ещё 5 файлами по compare. Это зависимая UI-цепочка.
- PR #124 пересекается с #119/#120 по `integrations-view.tsx`, `audit-phases.mjs`, `audit-screens.mjs`; отдельная ветка `fix/ui-audit-server-lifecycle` имеет 9 общих файлов с #124.
- PR #122 и #123 изменяют одни и те же `workspaces/context.ts` и `tenant-context.test.ts`; это параллельные версии Tenant foundation.
- PR #125 содержит только `docs/audits/`; 34/34 check-runs success не устраняют дефекты в коде main и не означают принятие отчёта.

## Ограничения

Корневой `README.md` отсутствует. Глобальная Actions pagination (9 448 runs) полностью не просмотрена: проверена первая страница (100 runs) и checks по основным открытым PR HEAD. Ветки с остаточным diff не архивировать/удалять без отдельного решения владельца.

## Уточнение W-3.1 branch status

PR #123 merged в main. Mapping analyzer остаётся read-only; owner-approved OAD-01 mapping отсутствует, а full live PostgreSQL end-to-end Tenant isolation, atomic provisioning и operational acceptance остаются отдельными воротами. В branch findings document есть устаревшее утверждение о legacy `GET /api/workspaces`; текущий route source использует `listRuntimeTenantWorkspaces()`, а POST закрыт кодом 409 до атомарного provisioning.


## Обновление карты — 2026-12-22 15:18 UTC

- Текущий main: [d15d4d1d60ebcb79684f1700aeab9b624e6aa179](https://github.com/avsuglobov/Var3-Qwen/commit/d15d4d1d60ebcb79684f1700aeab9b624e6aa179), owner-docs only; code baseline остаётся merge PR #121 `3f4d61ff3d411c2f163a88211fca5518a972e948`.
- PR #123: merged (`f3fb58b`); финальная suite 1,306 tests, PG16 11/11, PG17 11/11; owner mapping/cutover не приняты.
- PR #122: 14 ahead / 27 behind относительно текущего base branch `architecture/w2-1-1d-e-f06-f02-implementation`; относительно main — 14/91. Требует решения по base/rebase, но автоматический rebase не выполнять.
- `audit/block-a-independent-security-audit-publication`: 20/91, 24 файла, без PR; отдельный исторический audit package, требует owner review.
- `hotfix/prefs-gc-p0`: 1/661, 2 файла, без PR; основная защита уже в main через PR #60, ветка избыточна, но не удалять без разрешения.

### Mermaid — текущая карта задач и контрольных ворот

```mermaid
graph TD
  MAIN["main · owner docs d15d4d1"]
  CODE["Принятый code baseline · PR #121 / 3f4d61f"]
  W31["W-3.1 Tenant runtime"]
  P123["PR #123 · merged · f3fb58b"]
  P122["PR #122 · Draft · SaaS foundation"]
  MAP["OAD-01 mapping · owner approval pending"]
  PG["Live PostgreSQL 16/17 · 8/8 + 8/8 PASS"]
  PROV["Tenant-scoped provisioning · pending"]
  BILL["Entitlements / usage / billing · planned"]
  UI["UI integration #119 → harness #120"]
  UIM["UI polish #124 · internal P1b/P5 FAIL"]
  AUD["Run-001 findings · PR #125 docs-only"]
  BA["Block A audit · branch without PR"]
  HOT["P0 blob-GC branch · superseded by PR #60"]
  MAIN --> CODE
  CODE --> W31
  W31 --> P123
  P123 --> PG
  P123 --> MAP
  MAP --> PROV
  PROV --> BILL
  P122 -. "overlaps membership/context" .-> P123
  UI --> UIM
  AUD -. "findings, not code fixes" .-> MAIN
  BA -. "historical findings; review required" .-> CODE
  HOT -. "same fix already in main" .-> MAIN
```

## Срез после merge W-3.1 — 2026-12-23

## Актуализация GitHub — 2026-12-23

Проверенный текущий `main`: `d2580c7e8571705529320790cddd51af0bb97d23`. Последний code-bearing merge — PR [#124](https://github.com/avsuglobov/Var3-Qwen/pull/124), merge SHA `a16b573fa54942d387df4723622cce32c74b9a39`. До него в main вошёл W-3.1 через PR [#123](https://github.com/avsuglobov/Var3-Qwen/pull/123), merge SHA `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`.

**PR #123 больше не Draft и не branch-only:** GitHub подтверждает `merged=true`, base `main`, merged_at `2026-12-22T23:00:29Z`. В main вошли 174 файла, включая Tenant Control Plane, server-side Tenant resolver/context, route guard integration, additive PostgreSQL schema, mapping analyzer и 120-route inventory. На финальном PR HEAD `7c539d87ad69a2cc865088ad16c9697868563e87` PR body фиксирует Main CI: 104 test files / 1,306 tests passed; W-3.1 PostgreSQL: 11/11 на PG16 и 11/11 на PG17; обязательные workflows прошли. UI audit был skipped и не считается PASS.

**Ограничение:** merge W-3.1 не равен полной миграции существующих Workspace в Tenant и не означает production/staging acceptance. Owner-approved Workspace→Tenant mapping отсутствует; PR #123 прямо оставляет Workspace creation fail-closed с HTTP 409 до atomic Tenant-scoped provisioning. Не объявлять весь SaaS runtime или коммерческий цикл готовым.

Текущие PR:
- [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127) — единственный открытый PR, Draft, ветка `saas/w4-product-foundation`, HEAD `51502aac2ab541d8d9f42b04ea1a25584f87d319`; checks на момент среза queued, UI audit skipped. Ветка относительно main: 267 ahead / 85 behind, compare status diverged. Не слито и не принято.
- [#122](https://github.com/avsuglobov/Var3-Qwen/pull/122), [#119](https://github.com/avsuglobov/Var3-Qwen/pull/119), [#120](https://github.com/avsuglobov/Var3-Qwen/pull/120) и другие прежние открытые UI/saas PR закрыты без merge; их нельзя считать принятыми.
- [#124](https://github.com/avsuglobov/Var3-Qwen/pull/124) merged: мобильные touch targets, wrapping, UI audit tooling fixes.
- [#125](https://github.com/avsuglobov/Var3-Qwen/pull/125) merged docs-only: runtime audit run-001; findings остаются аудитными находками, merge публикации не означает их исправления.
- [#126](https://github.com/avsuglobov/Var3-Qwen/pull/126) merged: dependency update parse5/jsdom.
- [#128](https://github.com/avsuglobov/Var3-Qwen/pull/128) merged docs-only: Block A independent security audit publication; F-01…F-05 имеют последующие code-level follow-up, F-06/F-07 остаются review items по содержанию аудита.

**Ветки:** текущий поиск GitHub branch refs вернул две активные ветки: `main` и `saas/w4-product-foundation`. Предыдущая матрица 34 веток от 2026-12-22 остаётся историческим срезом; закрытые/слитые/удалённые refs не следует показывать как активные. PR-ветки, у которых PR закрыт без merge, также не являются текущей работой.

**Счётчик PR:** на 2026-12-23 GitHub search вернул 100 последних PR; с учётом последовательной нумерации до #128 и ранее проверенного полного среза это 128 PR в истории. Изменения после среза: #123/#124/#125/#126/#128 merged; #127 единственный open; #122/#119/#120 и прежние незавершённые UI PR закрыты без merge. Суммарная арифметика: 114 merged, 1 open, 13 closed-unmerged. Исторический run-001 и его 34-branch matrix не переписывают задним числом.

### Обновлённая цепочка
```mermaid
flowchart TD
 M["main · d2580c7"]
 W3["W-3.1 Tenant Control Plane · PR #123 merged"]
 UI["Mobile touch polish · PR #124 merged"]
 AUD["Audit publications · PR #125/#128 merged (docs only)"]
 DEP["Dependency update · PR #126 merged"]
 W4["W-4 SaaS Product Foundation · PR #127 Draft"]
 M --> W3 --> UI
 M --> AUD
 M --> DEP
 M --> W4
```

PR #127 — единственная активная рабочая ветка по результату branch-ref search. Она diverged относительно main: 267 commits ahead / 85 behind; это требует отдельного review, а не предположения о готовности merge. Состав PR включает runtime provisioning, entitlements, subscription/AI usage contracts, TX-1/TX-2 и отдельный PG16/PG17 workflow. Проверки на зафиксированном HEAD при сверке находились в queued.

## Полная актуализация GitHub-карты — 2026-12-23 14:43 UTC

| Ref | HEAD | Последний commit | Назначение / статус |
|---|---|---|---|
| main | [`c1e347913a17b48c5da1f6cdd247adc2bacd6e01`](https://github.com/avsuglobov/Var3-Qwen/commit/c1e347913a17b48c5da1f6cdd247adc2bacd6e01) | 2026-12-23 11:41:25Z · Alexey Suglobov · docs(owner): record approved decisions for blocks 6-10 | Интегрированная ветка; последний commit docs-only. |
| saas/w4-product-foundation | [`ed567d1ae9e0f9bdc4b13363643ecee22ec21599`](https://github.com/avsuglobov/Var3-Qwen/commit/ed567d1ae9e0f9bdc4b13363643ecee22ec21599) | 2026-12-23 14:01:57Z · avsuglobov · ci: reduce duplicate and unrelated checks | Единственная активная feature-ветка; PR #127 Draft; 314 ahead / 287 behind. |

- Всего 128 PR: 114 merged, 13 closed-unmerged, 1 open Draft.
- Последние merges: #123 W-3.1 (f3fb58b), #124 UI touch polish (a16b573), #125 run-001 audit docs (4bc84e9), #126 dependency update (60ac907), #128 Block A audit docs (6ed3394).
- #127 — единственный open PR; source saas/w4-product-foundation → main; 0 reviews / 0 inline threads; 14 current-head Actions runs action_required, 0 check-runs.
- #122 (SaaS product foundation) закрыт без merge; тот же широкий домен, но точное дублирование с #127 не утверждается без отдельного tree/patch comparison.
- 13 closed-unmerged PRs: #105–#111 (кроме #112 merged), #113, #114, #118, #119, #120, #122. Source refs не присутствуют в текущем branch list; deletion status отдельно не доказан.

### PR #127 — состав ветки и unique commits
- 314 unique commits от merge base [f3fb58b](https://github.com/avsuglobov/Var3-Qwen/commit/f3fb58b90bc5a513e9cfc896a6511fcfeb835f51) до HEAD ed567d1; compare: 314 ahead / 287 behind; 118 файлов, +9 286 / −42.
- Изменения: 13 workflows, 32 infra/txcore, 25 web/lib, 3 web/app, 21 tests, 17 wave docs, 4 owner docs, 2 scripts, DEPLOY.md.
- Серии: W-4.2 Tenant provisioning; W-4.3 entitlements; W-4.4 billing/AI usage; W-4.6.1 TC/TM runtime; W-4.7 activation; W-4.8 greenfield lifecycle; W-4.9 plan/subscription; W-4.10 owner approval; W-4.11 quota; W-4.12 AI-credit; W-4.13 RBAC/ABAC; W-4.14 route gate; W-4.16 raw LLM usage.

### Ключевые branch-only SHA
| SHA | Серия |
|---|---|
| [1109d441](https://github.com/avsuglobov/Var3-Qwen/commit/1109d44158d777c004ffe87322851e23f641250e) | W-4.11–W-4.14 foundations |
| [37ecbd9](https://github.com/avsuglobov/Var3-Qwen/commit/37ecbd9c65d7e5b0a7e7351d6c78b36fd88af16e) | AI-credit runtime |
| [ff08cdb](https://github.com/avsuglobov/Var3-Qwen/commit/ff08cdbf304e7794254ae18187d3432d165c6e71) | append-only AI provider usage |
| [4d427d3](https://github.com/avsuglobov/Var3-Qwen/commit/4d427d3f6ef93993c8b5dfc1ee3039e6873b28e8) | Tenant-scoped usage runtime |
| [2964b9f](https://github.com/avsuglobov/Var3-Qwen/commit/2964b9f7deef694418eb6500a200336b5ef06f8c) | LLM gateway raw usage persistence |
| [1259ce1](https://github.com/avsuglobov/Var3-Qwen/commit/1259ce136b640005a6a4392de201cea3e87e8a3f) | W-4.16 contract tests |
| [ed567d1](https://github.com/avsuglobov/Var3-Qwen/commit/ed567d1ae9e0f9bdc4b13363643ecee22ec21599) | current branch HEAD |

```mermaid
flowchart TD
  MAIN["main · c1e347"]
  P121["PR #121 · W-2.1.1d/e · merged"]
  P123["PR #123 · W-3.1 Tenant Control Plane · merged"]
  C123["merge f3fb58b"]
  P124["PR #124 · UI mobile touch polish · merged"]
  P125["PR #125 · run-001 audit docs · merged"]
  P126["PR #126 · parse5/jsdom · merged"]
  P128["PR #128 · Block A audit docs · merged"]
  W4["W-4 SaaS Product Foundation"]
  BR["saas/w4-product-foundation · ed567d1"]
  P127["PR #127 · open Draft · unaccepted"]
  MAIN --> P121 --> P123 --> C123
  C123 --> W4 --> BR --> P127
  MAIN --> P124
  MAIN --> P125
  MAIN --> P126
  MAIN --> P128
```

Полнота: branches/PR/main commits pagination завершена; global Actions 100/13 577 (partial); tags/releases недоступны; historical branch matrix 34 refs остаётся исторической.

## Полная актуализация GitHub-карты — 2026-12-23 15:11 UTC

- `main` HEAD [`76c1aa8`](https://github.com/avsuglobov/Var3-Qwen/commit/76c1aa8fb32c2fddf9bd27727b106bdbe5bd4265), последний commit — owner-docs only. Последний merge с application code — PR #124 (`a16b573`); PR #126 — dependency-only.
- Текущие refs: `main` и `saas/w4-product-foundation`; branch API pages 1–2: 2 + 0. Историческая матрица 34 веток остаётся исторической.
- PR history: 128 (114 merged / 13 closed-unmerged / 1 open Draft). Единственный open PR — [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127).
- W-4 HEAD [`ed567d1`](https://github.com/avsuglobov/Var3-Qwen/commit/ed567d1ae9e0f9bdc4b13363643ecee22ec21599), 314 unique commits, 314 ahead / 288 behind, merge base `f3fb58b`, 118 files (+9 286 / −42). В сравнении изменений от общего base пересекаются 4 owner-doc пути `25–28`; их blob SHA идентичны. Другие 114 путей не входят в main-side diff после base.
- W-4 HEAD CI: 14 runs `action_required`, 0 check-runs. Предыдущий SHA `8ab9888` имел 15 runs (14 success, 1 skipped), включая PG16/PG17 [#51345864715](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51345864715); шесть последующих commits не проверены этим прогоном.
- Main CI [#51363837382](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51363837382) на `76c1aa8`: 104 test files / 1 306 tests PASS, typecheck/lint/color checks, AI eval dry-run, production build, security E2E R4/R4b/R5 PASS.
- PR #123 W-3.1 merged; #124 UI touch polish merged; #125 and #128 audit publications docs-only; #126 dependency update merged. PR #127 remains unaccepted.

### Mermaid — актуальная карта задач, веток, PR и проверок

```mermaid
flowchart TD
  MAIN["main · 76c1aa8"]
  MAINCI["Main CI #51363837382 · success"]
  P123["PR #123 · W-3.1 · merged"]
  W3["Tenant Control Plane · f3fb58b"]
  P124["PR #124 · UI touch polish · merged"]
  P125["PR #125 · run-001 audit docs · merged"]
  P126["PR #126 · dependencies · merged"]
  P128["PR #128 · Block A audit docs · merged"]
  BASE["W-4 merge base · f3fb58b"]
  W4["W-4 SaaS Product Foundation"]
  BR["saas/w4-product-foundation · ed567d1"]
  P127["PR #127 · Draft / open"]
  OLD["W-4 PG16/17 success · 8ab9888"]
  BLOCKED["Current HEAD · 14 action_required / 0 checks"]
  MAIN --> MAINCI
  MAIN --> P123 --> W3
  MAIN --> P124
  MAIN --> P125
  MAIN --> P126
  MAIN --> P128
  BASE --> W4 --> BR --> P127
  OLD -. "older tested SHA; 6 commits behind" .-> BR
  BR --> BLOCKED
```

Полнота: branch/PR/main-commit pagination завершена; W-4 unique commits подтверждены branch-history scan до merge base. PR commits endpoint вернул 250 записей, поэтому его собственная выдача неполна. Global Actions feed просмотрен частично (100/13 578); releases API вернул 0 записей, tags endpoint заблокирован 400. Корневой README.md отсутствует.

---

## Карта текущих направлений — 2026-12-24 14:22 UTC

| Направление | Ветка / PR | Фактическое положение |
|---|---|---|
| Принятый W-3.1 Tenant Control Plane | PR #123 → main | Merged; owner mapping, migration/cutover и production acceptance не подтверждены. |
| W-4 SaaS Product Foundation | `saas/w4-product-foundation` / #127 | Draft; 513 ahead / 289 behind; 140 файлов; два блокирующих результата: Vitest CI и W-0.1 PG16/17 migrations. |
| UI / accessibility remediation | `UI-frontend` | 93 ahead / 0 behind; нет открытого PR; run #51603468604 выполняется. |
| UI TAC key-ID correction | PR #129 | Merged только в `UI-frontend`; не в main. |
| Коммерческая эксплуатация | main + W-4 branch | Нет доказательства live payment activation, production cutover или эксплуатационной приёмки. |

```mermaid
flowchart TD
  MAIN["main · 5adcc709 · 1 462 commits"]
  W4["saas/w4-product-foundation · 2bc2eb69 · 513 ahead / 289 behind"]
  P127["PR #127 · Draft"]
  W4FAIL["Vitest CI + W-0.1 PG16/PG17 migrations failed"]
  UI["UI-frontend · eac08a8 · 93 ahead / 0 behind"]
  P129["PR #129 · merged into UI-frontend"]
  UIRUN["UI audit #51603468604 · in progress"]
  OVERLAP["Shared path: .github/workflows/ui-audit.yml"]
  MAIN --> W4 --> P127 --> W4FAIL
  P129 --> UI --> UIRUN
  UI -. "one shared workflow file" .-> OVERLAP
  W4 -. "one shared workflow file" .-> OVERLAP
```

Полнота: branch refs 3/3, PRs 129/129, main commits 1 462/1 462. Global Actions feed 100/16 050 (partial); exact SHA runs checked for all three current refs.

---

## Post-refresh branch map — 2026-12-24 14:33 UTC

- main before refresh: f1b78d5; code snapshot: 5adcc70; final docs-only commit adds one main commit.
- W-4: 2bc2eb6, 513 ahead / 294 behind pre-refresh, 295 behind after; PR #127 Draft; 140 files.
- UI-frontend: eac08a8, 93 ahead / 5 behind pre-refresh, 6 behind after; no open PR; PR #129 merged only to this branch.
- UI audit #51603468604: P1b in progress; build/P1a success.
- W-4 check-run result: 24 success / 2 failure / 1 skipped; CI Vitest and W-0.1 PG16/17 migration workflows failed.

---

## Финальная сверка — 2026-12-24 14:36 UTC

- Main HEAD до этой owner-doc коррекции: 64b4c9a1bace31e784838973793bd8bfae08e39d; application-code snapshot: 5adcc7090e6a0f963cb397783fe535b463f42b52. Текущая корректировка создаёт ещё один docs-only commit; ожидаемый main history после неё — 1 469 commits.
- Branch compare относительно main@64b4: UI-frontend 93 ahead / 6 behind (45 files); W-4 513 ahead / 295 behind (140 files). После текущего docs-only commit expected: UI 93/7, W-4 513/296.
- UI audit #51603468604: full build и P1a success; сейчас выполняется P2; последующие фазы и keyboard/a11y E2E ещё pending.
- W-4: PR #127 Draft; CI Vitest failure #51602458853 и W-0.1 PG16/PG17 migrations failure #51602458826 остаются. 24/27 check-runs success, 2 failure, 1 skipped; logs API 404.
- Только owner-docs; код, тесты, workflow, инфраструктура, branches и PR не меняются.


## Execution map refresh — 2027-01-02

The active dependency chain is now: CORE Tenant Lifecycle resolver/schema/projection acceptance → poller → webhook → UI/API, with SECURITY async tenant isolation and OX-0004 acceptance running in parallel; DESIGN accessibility/system-E2E remediation is a separate required gate. OPS storage/DR, AI PLATFORM gateway/RAG and COMMERCIAL tariff/ledger workstreams have assigned branches and issues but no substantive branch-specific commits yet. Do not schedule downstream cutover or launch work until the preceding exact-SHA gates pass and owner decisions are recorded. Current live SHAs and CI links are in [00-project-status.md](00-project-status.md).


## Проверка карты разработки — 2027-01-02 11:40 UTC+07

Текущая рабочая цепочка: CORE HEAD `dcea957` W-4 FAIL PG16/PG17 (#53249023366) → исправление и повторная exact-SHA acceptance → завершение DB resolver/schema evolution/TC projections и owner-approved bindings → poller → webhook → UI/API. DESIGN full UI audit #53248452116 ещё выполняется на PG16/PG17. SECURITY HEAD `d4e6dd8` имеет PASS CI/W-4/W-3.1/UI static/drift; UI audit #53248406581 выполняется, PR #180 открыт. OPS/AI PLATFORM/COMMERCIAL без уникальных commits и task CI. Main `3ed1bcd` CI #53248865414 PASS. См. 00-project-status.md для точных refs.
