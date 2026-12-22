# 00. Текущее состояние Var3-Qwen

**Срез GitHub:** 2026-12-22 15:18 UTC  
**main HEAD на момент GitHub-инвентаризации:** `d15d4d1d60ebcb79684f1700aeab9b624e6aa179`  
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
| W-3.1 Tenant mapping / runtime control plane | PR #123 Draft, head `b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8`, base main | 222 ahead / 35 behind, 170 файлов; 1 296/1 296 tests PASS; W-3.1 live PG suite 8/8 на PG16 и 8/8 на PG17; 26/27 check-runs success, UI audit skipped. Owner mapping, полный request-surface acceptance и provisioning остаются открытыми. |
| SaaS Product Foundation | PR #122 Draft, не в main; base — ветка PR #121 | Нет реального PG/TAC/TM provider, API/workers/webhooks wiring и operational Tenant authorization. |
| UI integration | PR #119 Draft | Требуются полный combined CI и screenshot audit; есть пересечения с исходными UI PR. |
| UI audit harness | PR #120 Draft | Требуются полный аудит и проверка итогового findings.md. |
| Другие UI PR | #106–#111 и #114 остаются открытыми | Нужно сверить дубли и изменения, уже перенесённые в integration branch. |
| Тарифы и биллинг | Не приняты как единая цепочка | Нужны runtime entitlements, атомарный usage ledger, reserve/settle, подписки и платёжная сверка. |
| Эксплуатация | Не подтверждена | CI и AI-agent sandbox не заменяют постоянный staging и rehearsal. |
| OFQ-1 critical execution | DISABLED | Нужны внешний WORM provider, независимый hold, review и операционная приёмка. |

## Проверки PR #123 на текущем HEAD

Текущий HEAD: `b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8` (2026-12-22 15:03:56 UTC). PR #123 открыт как Draft; 222 ahead / 35 behind относительно `main`, 170 файлов.

- CI run [#51090405977](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51090405977): 103 test files passed; **1 296/1 296 tests PASS**; typecheck, lint, check:colors, eval:ai dry-run и production build PASS.
- Security e2e R4/R4b/R5 — PASS.
- W-3.1 live Tenant integration: [PR run #51090406149](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51090406149) и [push run #51090392857](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51090392857): по 8/8 тестов PASS на PostgreSQL 16 и 8/8 на PostgreSQL 17.
- На HEAD: 27 check-runs — 26 success, 1 skipped (UI-аудит). Migration/provisioning и OFQ-1 checks в этом наборе завершились success.
- CI не означает принятие PR: он Draft и не слит; OAD-01 mapping не утверждён владельцем, полный request-surface review, безопасный Workspace provisioning и staging/operational acceptance остаются открытыми.
- Последний main commit [d15d4d1d60ebcb79684f1700aeab9b624e6aa179](https://github.com/avsuglobov/Var3-Qwen/commit/d15d4d1d60ebcb79684f1700aeab9b624e6aa179) — только owner-документация; последний code-bearing merge — PR #121.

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

- Полная инвентаризация: 34 ветки (страница 1 = 34, страница 2 пуста), 125 PR (страницы 1–2; страница 3 пуста), 932 коммита `main` (страницы 1–10; страница 11 пуста). Глобальная Actions лента просмотрена частично: первая страница 100 из 9 477 запусков; дополнительно проверены checks текущих основных открытых PR HEAD.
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


## Дополнение к срезу — 2026-12-22 15:18 UTC

- Main HEAD: [d15d4d1d60ebcb79684f1700aeab9b624e6aa179](https://github.com/avsuglobov/Var3-Qwen/commit/d15d4d1d60ebcb79684f1700aeab9b624e6aa179); это owner-docs commit, приложение не менялось. Последний code-bearing merge остаётся PR #121.
- PR #123 HEAD [b7a5938](https://github.com/avsuglobov/Var3-Qwen/commit/b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8): 1 296/1 296 tests PASS; W-3.1 live PostgreSQL suite 8/8 на PG16 и 8/8 на PG17; 26/27 check-runs success, UI audit skipped. PR остаётся Draft, 222 ahead / 35 behind, 170 файлов.
- Проверка PR #123 не закрывает owner-approved OAD-01 mapping, полный request-surface authorization, Tenant-scoped provisioning, rollback/migration rehearsal и operational acceptance.
- Ветка `audit/block-a-independent-security-audit-publication` без PR содержит 24 audit-файла и 7 findings; summary severity расходится с фактическим списком. В main обнаружены code-level fixes для F-01…F-05, но повторная независимая приёмка не подтверждена.
- P0 blob-GC исправление уже находится в main через PR #60 / commit [744267c](https://github.com/avsuglobov/Var3-Qwen/commit/744267cc4244efc661af5025a15ccd9c607f6e01); исходная hotfix-ветка без PR содержательно избыточна, удалять её без решения владельца нельзя.


## Проверка owner-doc commit — 2026-12-22

Коммит [264af713](https://github.com/avsuglobov/Var3-Qwen/commit/264af7138f33b9caa3c914ad4825505cbc55c1fc) содержит только 14 файлов `docs/owner/`. Его main CI [#51097749919](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51097749919) завершился success: 96 test files, 1 242/1 242 tests; typecheck, lint, check:colors, eval:ai dry-run, production build и security e2e R4/R4b/R5 PASS. Эти 1 242 теста относятся к main; branch-only W-3.1 tests PR #123 дают 1 296/1 296.
