# Реестр веток и архивных источников Var3-Qwen

**Дата среза:** 2026-12-26  
**Исходный main:** `0b79b7e63f831a34152f79d762a2dc9b1ae06e2f`

## Действующие и исходные ветки на момент инвентаризации

| Ветка | HEAD SHA | Состояние относительно main | Решение по сохранению |
|---|---|---|---|
| `main` | `0b79b7e63f831a34152f79d762a2dc9b1ae06e2f` | Основная версия | Сохранить как единственный основной поток |
| `Coordination` | `e2c5a24f6c5e54f2e7b4a6f22ce55343bfca5bf8` | 94 коммита впереди, 1116 позади; содержит 28 уникальных документов в `docs/coordination/` | Снимок документов перенесён; полный commit сохранён отдельной archive-веткой |
| `saas/w4-product-foundation` | `f841bed67d8d268f294b85cfe34212922339ff32` | История CORE уже предшествует main; 503 коммита позади | История достижима из main через merge; не удалять до отдельной финальной проверки |
| `UI-frontend` | `b3af8182774b78b69a516df03fcaea29de15320e` | История UI уже предшествует main; 945 коммитов позади | История достижима из main через merge; не удалять до отдельной финальной проверки |
| `integration/ui-merge-20261226` | `ffb2d348753db28ca8579a693c7abb2318c13f9c` | На 3 коммита позади main, новых коммитов нет | История достижима из main; кандидат на удаление после финальной проверки |
| `integration/ui-core-merge-20261226` | `27a7210f42397b0d29d92ed78e9a5103bfa56350` | 1 коммит впереди, 2 позади main; diff не показал изменённых файлов | Сохранён отдельной archive-веткой; проверить PR #133 и уникальный commit перед удалением исходной ветки |

## Архивные refs, созданные для сохранения исходных commit graph

| Архивная ветка | Точный сохранённый SHA | Назначение |
|---|---|---|
| `archive/2026-12-26/coordination-source` | `e2c5a24f6c5e54f2e7b4a6f22ce55343bfca5bf8` | Полная история Coordination |
| `archive/2026-12-26/integration-ui-core-merge-source` | `27a7210f42397b0d29d92ed78e9a5103bfa56350` | Точный снимок интеграционной ветки, связанной с PR #133 |
| `archive/2026-12-26/core-main-audit-source` | `0d06ef1e6c79b725e0e8ded41eb3a3cf325826c3` | Исходный commit временного CORE+main аудита |
| `archive/2026-12-26/ui-core-main-audit-source` | `19a36be19eea41dc69907a88a489a5eed1ef8906` | Исходный commit временного UI+CORE+main аудита |

## Отдельно сохранённые аудиторские документы

| Документ в архиве | Исходный ref/SHA |
|---|---|
| `archive/audit-source/CORE_MAIN_TEMP_INTEGRATION_REPORT.md` | `0d06ef1e6c79b725e0e8ded41eb3a3cf325826c3` |
| `archive/audit-source/OAD-TCP-01-TRIAL-ELIGIBILITY-AND-ABUSE-PROTECTION.md` | `0d06ef1e6c79b725e0e8ded41eb3a3cf325826c3` |
| `archive/audit-source/UI_CORE_MAIN_TEMP_INTEGRATION_REPORT_2026-12-26.md` | `19a36be19eea41dc69907a88a489a5eed1ef8906` |

## Ограничения

- Ветки `integration/core-main-check-20261226` и `integration/ui-core-main-check-20261226` не присутствовали в ответе GitHub branches API на момент среза. Их commit SHA доступны и сохранены архивными refs; считать их действующими исходными ветками нельзя.
- Архивные refs сохраняют точные commit graphs, но не делают старые отчёты актуальными.
- Никакая исходная ветка не удалялась в рамках этой процедуры.
- Никакие product code, tests, workflows, runtime config или infrastructure files не менялись.
