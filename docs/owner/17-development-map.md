# Карта GitHub-разработки Var3-Qwen

**Срез GitHub:** 2026-12-22, последний проверенный API-снимок около 14:30 UTC.  
**База приложения:** `main @ 16d9470c469659dd448224f1be9c0c83fc6aa685`.  
**Последний code-bearing merge:** PR #121, `3f4d61ff3d411c2f163a88211fca5518a972e948`.  
**Полнота:** 34 ветки; 125 PR (13 open, 109 merged, 3 closed-unmerged); 918 коммитов main. Branch/PR/commit pagination завершена. Глобальная лента Actions просмотрена частично; checks основных открытых PR проверены отдельно.

## Сводка направлений

| Направление | Ветка / PR | Фактический статус |
|---|---|---|
| Принятый TAC / OFQ-1 фундамент | architecture / PR #121 | Слито в main; critical execution остаётся disabled. |
| SaaS Product Foundation | `saas/product-foundation` / #122 | Draft; base — старая architecture-ветка; 14 ahead / 76 behind; CI runs на HEAD не найдены. |
| W-3.1 Tenant mapping | `saas/w3-1-tenant-control-plane` / #123 | Draft; HEAD `5ebe59d631fc`; 219 ahead / 20 behind; 169 файлов; CI: 9 unit failures. |
| UI integration | `integration/ui-fw-2026-12-20` / #119 | Draft; 36 ahead / 0 behind; PR files API сообщает 108 файлов, compare endpoint — 43 (расхождение API требует проверки); 12/12 checks success. |
| UI audit harness | `fix/ui-audit-harness-2026-12-21` / #120 | Draft; 123 ahead / 0 behind; 46 файлов; 12/12 checks success; ветка содержит историю #119. |
| Mobile touch polish | `ui/mobile-touch-polish` / #124 | Draft; 17 ahead / 0 behind; 12 файлов; PR checks action_required; ручной audit run имеет внутренние FAIL. |
| Runtime audit publication | `audit/comprehensive-runtime-verification-2026-12-22` / #125 | Open, не Draft; 15 ahead / 0 behind; 69 docs/audits-файлов; 10/10 CI success; не слито. |
| UI одиночные фиксы | PR #106–#114 | Большинство веток отстаёт на 211–212 коммитов и пересекается с #119/#120. |
| Старые W-2 / OFQ / docs ветки | `implementation/*`, `audit/*`, `docs/*`, `hotfix/*` | Разный остаточный diff; часть ancestry в main, часть требует owner-review; не удалять автоматически. |

## Mermaid — текущая цепочка задач, веток и PR

```mermaid
flowchart TD
  M["main · 16d9470 · кодовая база после PR #121"]
  A["W-2.1.1d/e + F-06 / PR #121"]
  PF["SaaS Product Foundation · branch"]
  P122["PR #122 · Draft · base=architecture"]
  W3["W-3.1 Tenant mapping · 5ebe59d"]
  P123["PR #123 · Draft · 219 ahead / 20 behind"]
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
- PR #123 быстро менял HEAD: предыдущие SHA уже устарели. На текущем `5ebe59d631fc` compare показывает 219/20; 9 из 1 295 тестов всё ещё падают в двух файлах.
- PR #119 и #120 имеют 43 общих файла по PR files API; сравнение веток показывает, что #120 содержит историю #119 и отличается от неё ещё 5 файлами по compare. Это зависимая UI-цепочка.
- PR #124 пересекается с #119/#120 по `integrations-view.tsx`, `audit-phases.mjs`, `audit-screens.mjs`; отдельная ветка `fix/ui-audit-server-lifecycle` имеет 9 общих файлов с #124.
- PR #122 и #123 изменяют одни и те же `workspaces/context.ts` и `tenant-context.test.ts`; это параллельные версии Tenant foundation.
- PR #125 содержит только `docs/audits/`; его 10/10 зелёных checks не устраняют дефекты в коде main.

## Ограничения

Корневой `README.md` отсутствует. Глобальная Actions pagination (9 374 runs) полностью не просмотрена: проверены первая страница и runs по основным PR HEAD. Ветки с остаточным diff не архивировать/удалять без отдельного решения владельца.
