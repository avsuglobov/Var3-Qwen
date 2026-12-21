# Карта разработки Var3-Qwen

**Срез:** 2026-12-21  
**Текущий main HEAD:** `68b88f5887082d32a934c2efff6aca49f334548c` (последние коммиты — только owner-документация)  
**Последний code-bearing SHA:** `3f4d61ff3d411c2f163a88211fca5518a972e948`  
**Ветки:** 31 · **PR:** 122 · **Открытые PR:** 10

## Сводка потоков
| Поток | Ветки / PR | Текущее состояние |
|---|---|---|
| TAC / Transaction Manager / OFQ-1 | `architecture/w2-1-1d-e-f06-f02-implementation`, PR #121 | PR #121 merged. Critical execution остаётся disabled; внешние gates открыты. |
| SaaS foundation | `saas/product-foundation`, PR #122 | Draft; base — ветка PR #121, не main; нет реального PG/TAC/TM provider и интеграционных тестов. |
| UI audit harness | `fix/ui-audit-harness-2026-12-21`, PR #120 | Draft; UI audit на последнем снимке in_progress. |
| UI integration | `integration/ui-fw-2026-12-20`, PR #119 | Draft; UI audit на последнем снимке failure. |
| UI-1…UI-3 | `fix/ui-1-3-auth-dialogs-tasks`, PR #114 | Draft. |
| CRM / KPI / Dialogs / workspace | PR #107–#111 и интеграционные PR #115–#118 | Несколько запросов открыты; часть интеграций закрыта в интеграционную ветку, не обязательно в main. |
| Исторические security/audit ветки | `audit/*`, `security/*`, `implementation/*` | Наличие ветки не означает актуальность или merge; требуется ancestry/diff review. |
| SaaS W3.1 tenant control plane | `saas/w3-1-tenant-control-plane` | HEAD совпадает с code-bearing main на момент снимка; отдельного PR с этой head-веткой нет. |

## Ключевая цепочка PR
```mermaid
flowchart TD
 M["main · 68b88f58"]
 A["architecture / W-2.1.1d-e"]
 P121["PR #121 · merged"]
 S["saas / product-foundation"]
 P122["PR #122 · Draft"]
 M --- P121
 A --> P121
 A --> P122
 S --> P122
 UI["UI workstream"]
 P119["PR #119 · Draft · UI audit failed"]
 P120["PR #120 · Draft · UI audit running"]
 P114["PR #114 · Draft"]
 M --> P119
 M --> P120
 M --> P114
 UI -.-> P119
 UI -.-> P120
 UI -.-> P114
```

## Как читать связи
- Ветка head является исходной веткой PR; base — целевая ветка.
- PR #122 направлен в ветку PR #121, а не main.
- PR #121 уже merged; его текущий GitHub state важнее исторического текста в PR body.
- PR #119 — интеграционная ветка; PR #115–#117 сливались в неё. Это не доказывает, что все изменения уже в main.
- Несколько PR могут использовать одну head-ветку, но разные base.
- Ветки без PR или с HEAD=main нельзя автоматически удалять или считать завершёнными.

## Следующая аналитическая инвентаризация
Сравнить рабочие ветки с main по merge-base, ahead/behind, уникальным коммитам и файловому diff; затем построить фактический граф ancestry «branch → PR → merge commit → main». Текущий реестр показывает имена и HEAD SHA, но не доказывает уникальность содержимого.
