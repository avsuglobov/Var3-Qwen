# 00. Текущее состояние Var3-Qwen

**Срез GitHub:** 2026-12-22 UTC  
**main HEAD на момент GitHub-инвентаризации:** `16d9470c469659dd448224f1be9c0c83fc6aa685`  
**Последний подтверждённый code-bearing merge:** PR #121, `3f4d61ff3d411c2f163a88211fca5518a972e948`.  
**Инвентаризация:** 34 ветки · 125 PR · 13 открытых PR (12 Draft, 1 не Draft) · 109 merged · 3 закрыты без merge.

## Краткий вывод

Var3-Qwen имеет работающую историческую продуктовую основу и значительный принятый инфраструктурно-безопасностный фундамент, но **коммерческая SaaS-готовность пока не подтверждена**. Главный незакрытый переход — от legacy Workspace к реальной Tenant-модели с утверждённой картой, работающей серверной авторизацией, тарифными правами и единым биллингом.

После PR #121 последующие изменения в `main` были owner-документацией. Они не меняли исходный код приложения. Последний подтверждённый code-bearing merge остаётся PR #121.

## Принятый фундамент

- PR #121 merged в `main` 2026-12-21.
- На merge SHA `3f4d61ff3d411c2f163a88211fca5518a972e948` зафиксировано 7/7 успешных checks.
- Блок включает W-2.1.1d/e, F-06 и F-02 gates.
- Критическое исполнение OFQ-1 остаётся DENY-BY-DEFAULT / DISABLED; внешние ворота critical enablement не закрыты.
- Ранее в main также объединены W-0.1, Transactional Core, security-контракты, TAC provisioning/keyring tooling и базовые UI/accessibility изменения. Подробно: [что сделано и принято](22-accepted-work.md).

## Текущие рабочие потоки

| Направление | Состояние на 2026-12-22 | Главный пробел |
|---|---|---|
| W-3.1 Tenant mapping analyzer | PR #123 Draft, head `7814dbd6d940e858ab635abfb4df0cdbfac36a69`, base main | Read-only analyzer; входные форматы требуют сверки; реальная карта не создана и не утверждена. |
| SaaS Product Foundation | PR #122 Draft, не в main; base — ветка PR #121 | Нет реального PG/TAC/TM provider, API/workers/webhooks wiring и operational Tenant authorization. |
| UI integration | PR #119 Draft | Требуются полный combined CI и screenshot audit; есть пересечения с исходными UI PR. |
| UI audit harness | PR #120 Draft | Требуются полный аудит и проверка итогового findings.md. |
| Другие UI PR | #106–#111 и #114 остаются открытыми | Нужно сверить дубли и изменения, уже перенесённые в integration branch. |
| Тарифы и биллинг | Не приняты как единая цепочка | Нужны runtime entitlements, атомарный usage ledger, reserve/settle, подписки и платёжная сверка. |
| Эксплуатация | Не подтверждена | CI и AI-agent sandbox не заменяют постоянный staging и rehearsal. |
| OFQ-1 critical execution | DISABLED | Нужны внешний WORM provider, независимый hold, review и операционная приёмка. |

## Особое замечание по PR #123 и CI

Для head SHA PR #123 GitHub показывает 21 check run: часть завершилась успешно, часть ещё выполнялась, три проверки отображались как failure. При этом названия части запусков относятся к W-2.1.1/OFQ-1 и общим миграциям, а не однозначно к W-3.1 analyzer. Поэтому этот набор нельзя считать чистой приёмкой PR #123: требуется сверить привязку workflow и обязательные checks именно этого PR.

## Следующие контрольные ворота

1. Сверить входной формат W-3.1 analyzer с реальными legacy export.
2. Получить безопасный и полный инвентарь Workspace; отдельно разобрать default workspace и противоречивые случаи.
3. Получить явное owner approval для версионированной карты Workspace → Tenant.
4. Завершить необходимые TAC + Transaction Manager provider contracts и реальную проверку membership.
5. Только после карты и provider — выполнять миграционный и runtime переход Tenant.
6. Доказать изоляцию на реальном PostgreSQL 16/17 пути.
7. Подключать тарифные entitlements, AI usage reserve/settle, подписки и платежи.
8. Завершить полный UI audit и отдельную staging rehearsal.

## Границы тестовой среды

- GitHub Actions `ubuntu-latest` — временные CI runners.
- PostgreSQL 16/17 в CI — эфемерные кластеры/БД.
- Ubuntu-песочница AI-агента — отдельная среда проверок.
- Собственный постоянный staging-сервер — отдельная среда; его приёмка не подтверждена.
- Production readiness не подтверждена.

## Новые подтверждённые факты текущего среза

- Полная инвентаризация: 34 ветки (страницы API 1–2), 125 PR (страницы 1–2), 918 коммитов `main` (страницы 1–10; 11–12 пусты). Глобальная лента Actions просмотрена только на первой странице из 9 374 запусков; дополнительно проверены runs по HEAD основных открытых PR.
- Последний code-bearing merge по-прежнему PR #121, SHA `3f4d61ff3d411c2f163a88211fca5518a972e948`. Текущий `main` @ `16d9470c469659dd448224f1be9c0c83fc6aa685` — owner-docs commit; новых изменений приложения в `main` после PR #121 не обнаружено.
- PR #125 (`audit/comprehensive-runtime-verification-2026-12-22`) — открытый, не Draft, 69 файлов только в `docs/audits/`, 15 ahead / 0 behind, CI 10/10 success. Он содержит 7 подтверждённых runtime-находок (1 High, 4 Medium, 2 Low), но ещё не слит.
- Runtime-аудит PR #125 на `main@16d9470`: typecheck и production build PASS; Vitest 1 234 passed / 1 failed / 7 skipped; 18/18 Workspace-isolation сценариев PASS на file-драйвере; PostgreSQL runtime BLOCKED; 7 e2e-наборов NOT RUN. Сводка браузерных наборов внутренне противоречива по числу наборов — требуется сверка.
- PR #123 (Draft) активно меняется; актуальный на момент среза HEAD `5ebe59d631fcbc69d073c394e1fdd15a244aafcd`, compare `main`: 219 ahead / 20 behind / 169 файлов. На этом SHA 1 CI job failed: 1 286 passed / 9 failed из 1 295; typecheck/lint PASS, production build и часть проверок пропущены после падения Vitest.
- PR #124 (Draft) — 17 ahead / 0 behind / 12 файлов. Его 12 PR-checks имеют conclusion `action_required`, не PASS. Отдельный UI-аудит run [#51073233102](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51073233102) завершил job с `success`, но внутри зафиксированы `P1b fail=1` и `P5 fail=1`; артефакт опубликован.
- PR #122 остаётся Draft и направлен в ветку PR #121, а не в `main`; 14 ahead / 76 behind / 7 файлов, запусков CI на его HEAD не найдено.
- PR #119/#120 имеют по 12/12 успешных checks, но остаются Draft. Ветка #120 содержит ветку #119 в истории; это зависимая UI-цепочка, а не два независимых пакета.
## Главная оценка

**Продуктовая основа существует; безопасный инфраструктурный фундамент продвинут; SaaS-переход, коммерческий биллинг и эксплуатационная готовность ещё не приняты.**

Для полного обзора:
- [21 — Общая сущность платформы](21-platform-essence.md)
- [22 — Что сделано и принято](22-accepted-work.md)
- [23 — Что не принято или в работе](23-in-progress-and-unaccepted.md)
- [24 — Планы, сложности и наложения](24-roadmap-overlaps.md)
- [Карта разработки](17-development-map.md)
- [Риски и блокеры](12-known-risks-and-issues.md)
