# 00. Текущее состояние Var3-Qwen

**Срез GitHub:** 2026-12-22 UTC  
**main HEAD перед этой актуализацией owner-документации:** `8e29db2b68970f83e62b279464165eda4d99c014`  
**Последний подтверждённый code-bearing merge:** PR #121, `3f4d61ff3d411c2f163a88211fca5518a972e948`.  
**Инвентаризация:** 31 ветка · 123 PR · 11 открытых PR · 109 merged · 3 закрыты без merge.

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

## Главная оценка

**Продуктовая основа существует; безопасный инфраструктурный фундамент продвинут; SaaS-переход, коммерческий биллинг и эксплуатационная готовность ещё не приняты.**

Для полного обзора:
- [21 — Общая сущность платформы](21-platform-essence.md)
- [22 — Что сделано и принято](22-accepted-work.md)
- [23 — Что не принято или в работе](23-in-progress-and-unaccepted.md)
- [24 — Планы, сложности и наложения](24-roadmap-overlaps.md)
- [Карта разработки](17-development-map.md)
- [Риски и блокеры](12-known-risks-and-issues.md)
