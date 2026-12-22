# 00. Текущее состояние Var3-Qwen

**Срез GitHub:** 2026-12-22 UTC  
**main HEAD на момент GitHub-инвентаризации:** `1cb332246507862bf211b7aee2ac3af96dfcc19a`  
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
| W-3.1 Tenant mapping / runtime control plane | PR #123 Draft, head `4a7511f0415fb107a365f0f9b608e27db26c17a`, base main | 220 ahead / 34 behind, 169 файлов; ветка содержит PostgreSQL Tenant resolver, control-plane, guard/API-key/public-token integration и read-only analyzer; 1 295/1 295 tests PASS; owner mapping и full PG runtime acceptance не приняты. |
| SaaS Product Foundation | PR #122 Draft, не в main; base — ветка PR #121 | Нет реального PG/TAC/TM provider, API/workers/webhooks wiring и operational Tenant authorization. |
| UI integration | PR #119 Draft | Требуются полный combined CI и screenshot audit; есть пересечения с исходными UI PR. |
| UI audit harness | PR #120 Draft | Требуются полный аудит и проверка итогового findings.md. |
| Другие UI PR | #106–#111 и #114 остаются открытыми | Нужно сверить дубли и изменения, уже перенесённые в integration branch. |
| Тарифы и биллинг | Не приняты как единая цепочка | Нужны runtime entitlements, атомарный usage ledger, reserve/settle, подписки и платёжная сверка. |
| Эксплуатация | Не подтверждена | CI и AI-agent sandbox не заменяют постоянный staging и rehearsal. |
| OFQ-1 critical execution | DISABLED | Нужны внешний WORM provider, независимый hold, review и операционная приёмка. |

## Проверки PR #123 на текущем HEAD

Текущий HEAD: `4a7511f0415fb107a365f0f9b608e27db26c17a` (commit от 2026-12-22 14:45:36 UTC). Сравнение с актуальным main: 220 ahead / 34 behind, 169 файлов. PR остаётся Draft.

- На SHA `4a7511f0415fb107a365f0f9b608e27db26c17a`: 23 check-runs — 22 success, 1 skipped; 12 workflow runs — 11 success, 1 skipped.
- CI run [#51086315122](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51086315122): 103 test files passed; **1 295/1 295 tests PASS**; typecheck, lint, check:colors, eval:ai dry-run (18 кейсов) и production build PASS.
- E2E security R4/R4b/R5 — PASS. Специализированные migration/provisioning checks PG16/PG17 — PASS.
- UI-аудит run [#51086315296](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51086315296) — SKIPPED, не PASS. Поэтому успешный CI не означает прохождение UI-аудита или Tenant runtime acceptance.
- Исторический HEAD `5ebe59d631fcbc69d073c394e1fdd15a244aafcd` имел 1 286 passed / 9 failed; это уже не текущий HEAD.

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

- Полная инвентаризация: 34 ветки (страница 1 = 34, страница 2 пуста), 125 PR (страницы 1–2; страница 3 пуста), 932 коммита `main` (страницы 1–10; страница 11 пуста). Глобальная Actions лента просмотрена частично: первая страница 100 из 9 448 запусков; дополнительно проверены checks текущих основных открытых PR HEAD.
- Последний code-bearing merge по-прежнему PR #121, SHA `3f4d61ff3d411c2f163a88211fca5518a972e948`. Между `16d9470c469659dd448224f1be9c0c83fc6aa685` и текущим `main` @ `1cb332246507862bf211b7aee2ac3af96dfcc19a` — 14 коммитов только в `docs/owner/`; compare подтверждает отсутствие изменений приложения после PR #121.
- PR #125 (`audit/comprehensive-runtime-verification-2026-12-22`) — открытый, не Draft, 69 файлов только в `docs/audits/`, 15 ahead / 14 behind относительно текущего main, 34/34 check-runs success. Он содержит 7 runtime-находок (1 High, 4 Medium, 2 Low), но не меняет код и не слит.
- Runtime-аудит PR #125 на `main@16d9470`: typecheck и production build PASS; Vitest 1 234 passed / 1 failed / 7 skipped; 18/18 Workspace-isolation сценариев PASS на file-драйвере; PostgreSQL runtime BLOCKED; 7 e2e-наборов NOT RUN. Сводка браузерных наборов внутренне противоречива по числу наборов — требуется сверка.
- PR #123 (Draft): текущий HEAD `4a7511f0415fb107a365f0f9b608e27db26c17a`, compare с main 220 ahead / 34 behind / 169 файлов. Ветка содержит runtime Tenant resolver/control-plane, guard/public-resource/API-key changes и read-only analyzer. На текущем SHA 1 295/1 295 tests PASS; typecheck/lint/check:colors/eval:ai dry-run/build PASS; 22/23 check-runs success, один UI-аудит skipped. Предыдущий HEAD `5ebe59d631fc` с 9 ошибками — историческая точка.
- PR #124 (Draft) — 17 ahead / 14 behind / 12 файлов; на текущем HEAD найден 1 check-run success. UI-аудит run [#51073233102](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51073233102) завершил job с `success`, но внутри зафиксированы `P1b fail=1` и `P5 fail=1`; зелёный job не отражает внутренние FAIL.
- PR #122 остаётся Draft и направлен в architecture-ветку PR #121, а не в `main`; 14 ahead / 90 behind / 7 файлов, check-runs на его HEAD не найдены.
- PR #119/#120 имеют по 23/23 успешных check-runs, но остаются Draft. #120 — зависимая ветка #119: compare #119 → #120 показывает 87 ahead / 0 behind и только 5 дополнительных файлов. У #119 сохраняется расхождение: PR files API 108, compare main...branch 43 файла.
## Главная оценка

**Продуктовая основа существует; безопасный инфраструктурный фундамент продвинут; SaaS-переход, коммерческий биллинг и эксплуатационная готовность ещё не приняты.**

Для полного обзора:
- [21 — Общая сущность платформы](21-platform-essence.md)
- [22 — Что сделано и принято](22-accepted-work.md)
- [23 — Что не принято или в работе](23-in-progress-and-unaccepted.md)
- [24 — Планы, сложности и наложения](24-roadmap-overlaps.md)
- [Карта разработки](17-development-map.md)
- [Риски и блокеры](12-known-risks-and-issues.md)

## Дополнение к срезу — 2026-12-22 14:55 UTC

- В PR #123 текущий source branch уже содержит явный DTO для `/api/auth/users`, durable Tenant resolver, fail-closed public resource mapping и Tenant control-plane; это кандидатные исправления AUDIT-001/005/006, но они не попали в main.
- Ветка PR #123 всё ещё не имеет owner-approved OAD-01 mapping, full live PostgreSQL Tenant isolation acceptance, staging migration или production cutover.
- В `saas/w3-1-tenant-control-plane` текущий `GET /api/workspaces` использует `listRuntimeTenantWorkspaces()`, а `POST` временно возвращает 409 до атомарного provisioning. Это branch-only поведение.
- PR #124 пересекается с #119/#120 по трём файлам; с `fix/ui-audit-server-lifecycle` — по 9 файлам. Ни одну ветку не архивировать без решения владельца.
