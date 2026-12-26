# Исходный снимок веток для Coordination

**Дата:** 2026-12-26  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Ветка Coordination создана от:** `main`  
**main HEAD, использованный в compare:** `749a4048ad5149a409767a757aa6336c1cc1f78d`

## Сравнение рабочих веток

| Ветка | Compare status | Ahead | Behind | Merge base |
|---|---|---:|---:|---|
| `saas/w4-product-foundation` | diverged | 834 | 305 | `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51` |
| `UI-frontend` | diverged | 135 | 16 | `5adcc7090e6a0f963cb397783fe535b463f42b52` |

## Дополнительные обнаруженные материалы

В UI branch:
- `docs/audits/UI_W4_HANDOFF_REGISTER.md` — подробный UI backlog и W-4 handoff register; в нём указан W-4 source SHA `069971fa10d5e88c1a91da507392b8e124b48069` на review date 2026-12-25.
- `docs/audits/UI_W4_CORE_REQUESTS_20261226.md` — пять запросов UI → CORE; в заголовке указан reviewed CORE HEAD `f52d74bc3d7ed088dbb74e17dba83722e16c8915`.
- `docs/audits/UI_W4_FRONTEND_AUDIT_20261226.md` и `UI_W4_FRONTEND_AUDIT_CORE_BASE_20261226.md` — материалы UI-аудита, требующие чтения при актуализации.

## Ограничения baseline

1. Compare-ответ предоставил main HEAD, merge base и ahead/behind, но не отдельный head SHA каждой ветки. Поэтому точные текущие HEAD CORE и UI должны быть подтверждены агентами или отдельным чтением branch refs.
2. `f52d74...` — SHA, указанный UI-автором как reviewed CORE HEAD в запросе от 2026-12-26; не считать его текущим HEAD без повторной проверки.
3. Статус PR #127 и workflow runs необходимо перепроверять на точном текущем SHA.
4. Данные в этом файле — исторический baseline на момент создания Coordination, не динамическая панель.

## Обязательное обновление

При каждом полном обновлении Coordination добавлять дату проверки и точные HEAD SHA. Не переписывать baseline задним числом; актуальное состояние вести в `INTEGRATION_STATUS.md`.


---

## Контрольный снимок 2026-12-26 — обновление refs и compare

Этот раздел дополняет, но не переписывает исторический baseline выше.

| Ветка | HEAD SHA на контрольном снимке |
|---|---|
| main | `749a4048ad5149a409767a757aa6336c1cc1f78d` |
| saas/w4-product-foundation | `5dfb398007b6c45c5b42d846f332e6e38922540d` |
| UI-frontend | `e2e263af4186d91f24e5f63e0313a8580fefc252` |
| Coordination (до обновления) | `e77522f4a7cb607f224728f38be72f48ef97005c` |

Сравнение с main:
- CORE: diverged, 849 ahead / 305 behind, 190 файлов, merge base `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`.
- UI: diverged, 145 ahead / 16 behind, 69 файлов, merge base `5adcc7090e6a0f963cb397783fe535b463f42b52`.

Сравнение CORE → UI: diverged, UI 434 ahead / 849 behind, 202 файла, merge base `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`.

Во время проверки refs продолжали двигаться; при следующем запуске обязательно перечитать refs. Все ahead/behind — количество коммитов, не процент выполнения.


---

## Baseline update — 2026-12-26 06:02 UTC

Этот снимок дополняет исторический baseline выше и не переписывает его.

| Ветка | HEAD |
|---|---|
| main | `749a4048ad5149a409767a757aa6336c1cc1f78d` |
| saas/w4-product-foundation | `c44ac969a505eb558407c3cf705ef9c9a8791043` |
| UI-frontend | `5a231163c217517c9eb818cf3f8eeb8577f28804` |

| Compare | Status | Ahead | Behind | Merge base | Files |
|---|---|---:|---:|---|---:|
| main → CORE | diverged | 896 | 305 | `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51` | 199 |
| main → UI | diverged | 164 | 16 | `5adcc7090e6a0f963cb397783fe535b463f42b52` | 71 |
| CORE → UI | diverged | UI 453 | UI behind 896 | `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51` | 204 |

Ahead/behind — Git commit counts, не проценты готовности. CORE и UI имеют разошедшуюся историю. Не использовать compare как разрешение на merge/rebase.

 
### Последний UI ref update — 2026-12-26 06:24 UTC

UI HEAD продвинулся до `c2ffc0660d3de4baea1a48d04f02826030de33d7` (Support consumer labels/refinement). CORE остаётся `c44ac969a505eb558407c3cf705ef9c9a8791043`; main остаётся `749a4048ad5149a409767a757aa6336c1cc1f78d`. UI acceptance run `51908818047` queued на этом UI SHA.

 
### Финальный контроль refs — 2026-12-26 06:25 UTC

| Ветка | HEAD |
|---|---|
| main | `749a4048ad5149a409767a757aa6336c1cc1f78d` |
| saas/w4-product-foundation | `c44ac969a505eb558407c3cf705ef9c9a8791043` |
| UI-frontend | `42788d9e7eafd40ee3819941500047dbf5260341` |

Последний compare:
- main→CORE: 896 ahead / 305 behind, 199 файлов;
- main→UI: 173 ahead / 16 behind, 74 файла;
- CORE→UI: UI 462 ahead / 896 behind, 207 файлов.
Merge bases остаются соответственно `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`, `5adcc7090e6a0f963cb397783fe535b463f42b52` и `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`.
