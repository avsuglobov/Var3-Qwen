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
