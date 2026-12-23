# Карта GitHub-разработки Var3-Qwen

**Срез GitHub:** 2026-12-22, последний проверенный API-снимок около 15:18 UTC.  
**База приложения:** `main @ d15d4d1d60ebcb79684f1700aeab9b624e6aa179`.  
**Последний code-bearing merge:** PR #121, `3f4d61ff3d411c2f163a88211fca5518a972e948`.  
**Полнота:** 34 ветки; 125 PR (13 open: 12 Draft, 1 ready; 109 merged, 3 closed-unmerged); 932 коммита main. Branch/PR/commit pagination завершена. Глобальная Actions лента просмотрена частично (100/9 477); checks текущих основных открытых PR проверены отдельно.

## Сводка направлений

| Направление | Ветка / PR | Фактический статус |
|---|---|---|
| Принятый TAC / OFQ-1 фундамент | architecture / PR #121 | Слито в main; critical execution остаётся disabled. |
| SaaS Product Foundation | `saas/product-foundation` / #122 | Draft; base — architecture-ветка; 14 ahead / 91 behind main, 14/27 относительно текущего base; 7 файлов; check-runs на HEAD не найдены. |
| W-3.1 Tenant mapping / control plane | `saas/w3-1-tenant-control-plane` / #123 | Draft; HEAD `b7a5938dce8c`; 222 ahead / 35 behind; 170 файлов; 1 296/1 296 PASS; W-3.1 live PG16/17 8/8 на каждой версии; 26/27 checks success, UI audit skipped; owner mapping/full-surface/provisioning pending. |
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
  P123["PR #123 · Draft · 222 ahead / 35 behind"]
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

PR #123 уже содержит runtime resolver/control-plane и изменения request authorization; на текущем HEAD `b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8` CI зелёный, включая ограниченную live PG16/17 suite. Однако branch не слит, mapping analyzer остаётся read-only, owner-approved OAD-01 mapping отсутствует, а full live PostgreSQL end-to-end Tenant isolation и provisioning acceptance не подтверждены. В branch findings document есть устаревшее утверждение о legacy `GET /api/workspaces`; текущий route source использует `listRuntimeTenantWorkspaces()`, а POST закрыт кодом 409 до атомарного provisioning.


## Обновление карты — 2026-12-22 15:18 UTC

- Текущий main: [d15d4d1d60ebcb79684f1700aeab9b624e6aa179](https://github.com/avsuglobov/Var3-Qwen/commit/d15d4d1d60ebcb79684f1700aeab9b624e6aa179), owner-docs only; code baseline остаётся merge PR #121 `3f4d61ff3d411c2f163a88211fca5518a972e948`.
- PR #123: [b7a5938](https://github.com/avsuglobov/Var3-Qwen/commit/b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8) — ограниченная live PG16/17 suite PASS; Draft, не принят.
- PR #122: 14 ahead / 27 behind относительно текущего base branch `architecture/w2-1-1d-e-f06-f02-implementation`; относительно main — 14/91. Требует решения по base/rebase, но автоматический rebase не выполнять.
- `audit/block-a-independent-security-audit-publication`: 20/91, 24 файла, без PR; отдельный исторический audit package, требует owner review.
- `hotfix/prefs-gc-p0`: 1/661, 2 файла, без PR; основная защита уже в main через PR #60, ветка избыточна, но не удалять без разрешения.

### Mermaid — текущая карта задач и контрольных ворот

```mermaid
graph TD
  MAIN["main · owner docs d15d4d1"]
  CODE["Принятый code baseline · PR #121 / 3f4d61f"]
  W31["W-3.1 Tenant runtime"]
  P123["PR #123 · Draft · b7a5938"]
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
