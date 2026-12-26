# 00. Текущее состояние Var3-Qwen

## Актуальный статус — 2026-12-26 21:32 UTC+07

### Контрольная точка GitHub
- main HEAD: [bdf5fdc2](https://github.com/avsuglobov/Var3-Qwen/commit/bdf5fdc2afd3c554e8fd3e76794aa12bb4533753), 2026-12-26 14:29:39 UTC.
- Последний code-bearing merge snapshot: [ee76655f](https://github.com/avsuglobov/Var3-Qwen/commit/ee76655f26b7341cdd842bf4647c7ae0e1d43263). 14 коммитов после него затрагивают только AGENTS.md и документацию; продуктовый код и workflow не менялись.
- CORE/W-4 PR #127 merged в [ede4e0c3](https://github.com/avsuglobov/Var3-Qwen/commit/ede4e0c3b94e6537c05a5d12a4dc8b570dbf3b91).
- UI интегрирован merge commits [ffb2d348](https://github.com/avsuglobov/Var3-Qwen/commit/ffb2d348753db28ca8579a693c7abb2318c13f9c) и [ee76655f](https://github.com/avsuglobov/Var3-Qwen/commit/ee76655f26b7341cdd842bf4647c7ae0e1d43263).
- PR inventory: 133 (118 merged / 15 closed-unmerged / 0 open); branch refs: 8.

### Подтверждённое после интеграции
- Main CI [#51961370129](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51961370129) на точном SHA bdf5fdc2: 4/4 jobs SUCCESS — quality/tests + production build, security E2E R4/R4b/R5, entitlement projection PG16 и PG17.
- Merge CI [#51954945832](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51954945832) на ee76655f: 4/4 SUCCESS.
- W-4 disposable TC/TX и outbox/projection проверки на финальном pre-merge SHA f841bed6: [#51952256497](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51952256497) и [#51952256487](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51952256487) SUCCESS; PG16/PG17 прошли. Прежняя ошибка aggregate_sequence на старом SHA больше не является текущим blocker.

### Что ещё не принято
- Полная CORE+UI программа [CORE_UI_ACCEPTANCE_PLAN_20261226.md](../audits/CORE_UI_ACCEPTANCE_PLAN_20261226.md): 53 сценария, все NOT RUN; authenticated browser, cross-Tenant, Tenant lifecycle, tariff/AI usage и recovery acceptance не выполнены.
- Storage topology/durability, cross-instance auth/session, Tenant/Workspace fencing, полный API contract matrix и role-based authorization остаются следующими архитектурными/приёмочными воротами.
- Реальная карта Tenant→TC Tenant и Data Owner package TC-0201..TC-0205 не получены/не приняты; TC-W4-001/shared DDL, route cutover, production deployment и live payment/AI provider activation не выполнялись.
- Support UI остаётся read-only: notification dispatch выключен; read/ack contract не подтверждён.

### Новая параллельная волна
- Coordination@628cf0d6 — активный центр координации.
- core/STORAGE-001 и design/UI-BASELINE-001 — подготовлены на ddabd940, 0 ahead / 4 behind текущего main, без commits/PR/Actions.
- Их prompts требуют остановки при mismatch SHA; сначала координатор должен актуализировать Coordination baseline/branch matrix и выдать согласованную базу. Кодовые ветки не менять автоматически.

**Коммерческая готовность:** NO-GO / не подтверждена. Исторические статусы ниже не переписываются; этот срез их supersedes.


## Актуальный срез — 2026-12-26 21:23 UTC+07

**Главный вывод:** CORE W-4 и UI уже находятся в main, а не в отдельных незлитых ветках. Текущий кодовый интеграционный tree — ee76655; HEAD ddabd940 меняет только корневой AGENTS.md. Main CI на точном HEAD прошёл 4/4 jobs. При этом полная SaaS-эксплуатационная готовность остаётся **NO-GO**.

| Область | Текущее подтверждённое состояние |
|---|---|
| main | HEAD [ddabd940](https://github.com/avsuglobov/Var3-Qwen/commit/ddabd94066119565cd0fd932e4d9d0387c6c32a9); последний code-bearing integration merge [ee76655](https://github.com/avsuglobov/Var3-Qwen/commit/ee76655f26b7341cdd842bf4647c7ae0e1d43263) |
| CORE / W-4 | PR #127 merged через [ede4e0c3](https://github.com/avsuglobov/Var3-Qwen/commit/ede4e0c3b94e6537c05a5d12a4dc8b570dbf3b91); outbox/projection PG16/17 прошли на финальном W-4 HEAD и текущем main |
| UI | PR #131/#132 merged; final main tree ee76655; Workspace lifecycle UI и unit tests в main |
| Branches | 8 refs: main, Coordination, 4 archive, 2 integration duplicate refs |
| PRs | 133: 118 merged / 15 closed-unmerged / 0 open |
| Main commits | 2 601 достижимый SHA; полная REST pagination 1–27, page 28 пустая |
| Commit index | 1 474 main rows + 953 ранее branch-only rows; 174 текущих main-reachable SHA ещё не индексированы отдельными строками |
| CI | [#51959933992](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51959933992) — SUCCESS 4/4 на ddabd940 |
| Coordination | [bc10f4fb](https://github.com/avsuglobov/Var3-Qwen/commit/bc10f4fb18006623e318d898e2b0976779468320), 118 ahead / 1 124 behind, docs-only, без PR |

### Принято в main, но не принято эксплуатационно

- W-4 source outbox → relay → TC inbox/projection, subscription/entitlement foundation, AI credits/usage contracts и product-block API.
- UI Workspace discovery/switch/create/first-workspace, Platform Operator pending/activation и Support read/intake.
- workspace-selection.test.ts: 4 tests passed; synthetic TC-0201..TC-0205 validator: 7 tests passed.

### P0 блокеры полной SaaS-готовности

1. **Storage:** PostgreSQL driver всё ещё использует process-local mirrors и write-behind; multi-instance authoritative storage не доказан.
2. **Auth/Session:** account sessions хранятся в .data/secrets.json; shared session authority между экземплярами не доказана.
3. **Tenant fencing:** resolveTenantRequestContext() в web/lib/server/tenant-context.ts не сравнивает tm.scope_generation_epoch с t.generation_epoch, хотя Workspace lifecycle projection это проверяет.
4. **Authorization:** полная матрица route × method × principal × scope × permission не принята.
5. **API contracts:** error envelope, 409 semantics и idempotency/replay не унифицированы.
6. **UI acceptance:** полный authenticated UI/CORE сценарный план не выполнен; физическое устройство и VoiceOver/NVDA не проверены.

Внешние ворота: owner-approved Tenant→TC mapping, реальный пакет Data Owner TC-0201..TC-0205, отдельное разрешение TC-W4-001, OAD-05 service identity/signer/transport и approved non-synthetic test identity. До их закрытия нет route cutover, shared-environment migration или live billing.


**Срез GitHub:** 2026-12-25 15:03 UTC
**main HEAD до owner-doc refresh:** 201388c8d53bd9ba0e5a4826bf51112e8d43d46d; application-code snapshot — 5adcc7090e6a0f963cb397783fe535b463f42b52.
**Последний merge с application code:** PR #124; #126 dependency-only; #125/#128 docs-only; #129 merged только в UI-frontend.
**Текущая структура на baseline main@201388c8:** 3 refs · 129 PR (115 merged / 13 closed-unmerged / 1 open Draft) · 1 474 main commits · W-4 824/301 · UI 129/12.

## Текущий срез — 2026-12-25 15:03 UTC

**Главный вывод:** в main нет нового application-code merge после `5adcc709`; 12 последующих main commits до `201388c8` затрагивают только owner-документацию. Коммерческая SaaS-готовность не подтверждена.

| Направление | Фактическое состояние |
|---|---|
| main | `201388c8`; кодовый срез `5adcc709`; CI #51803675949 success, 2/2 jobs |
| W-4 / PR #127 | `a4c9abb`; Draft, 824 ahead / 301 behind, 179 files; outbox/projection PG16 и PG17 failed |
| UI-frontend | `c0e5abf`; 129 ahead / 12 behind, 58 files; PR отсутствует; полный UI audit #51763294988 success на `5050e45` |
| PR inventory | 129 всего: 115 merged, 13 closed без merge, 1 open Draft |
| Main history | 1 474 коммита; полная пагинация 1–15, page 16 пустая |

**W-4 blocker:** в обеих disposable PostgreSQL версиях тесты получают `psycopg.errors.AmbiguousColumn`: `aggregate_sequence` конфликтует между выходной переменной PL/pgSQL и колонкой `commercial.subscriptions` в `transition_subscription`. По 7 test errors на PG16 и PG17. Остальные quality/security, TC/TX, W-0.1 migration и provisioning checks на этом HEAD прошли.

**UI acceptance:** полный автоматический аудит прошёл, но Stage B/C не закрывать: отдельный Workspace selection unit-test не запускался; физическое устройство и VoiceOver/NVDA не проверены; backend lifecycle contract для Tenant без Workspace остаётся открытым.

**Полномочия и среда:** никакие изменения кода, production/staging DDL, миграции, route cutover или live payment activation не выполнялись. W-4 outbox/projection — только disposable reference/acceptance slice в незлитой ветке.

## Краткий вывод

Var3-Qwen имеет работающую историческую продуктовую основу и значительный принятый инфраструктурно-безопасностный фундамент, но **коммерческая SaaS-готовность пока не подтверждена**. Главный незакрытый переход — от legacy Workspace к реальной Tenant-модели с утверждённой картой, работающей серверной авторизацией, тарифными правами и единым биллингом.

Исторический вывод на 2026-12-22: после PR #121 в main были только owner-документы. Этот вывод заменён последующими merge PR #123 и #124 (см. актуализацию 2026-12-23).

## Принятый фундамент

- PR #121 merged в `main` 2026-12-21.
- На merge SHA `3f4d61ff3d411c2f163a88211fca5518a972e948` зафиксировано 7/7 успешных checks.
- Блок включает W-2.1.1d/e, F-06 и F-02 gates.
- Критическое исполнение OFQ-1 остаётся DENY-BY-DEFAULT / DISABLED; внешние ворота critical enablement не закрыты.
- Ранее в main также объединены W-0.1, Transactional Core, security-контракты, TAC provisioning/keyring tooling и базовые UI/accessibility изменения. Подробно: [что сделано и принято](22-accepted-work.md).

## Исторический срез рабочих потоков — 2026-12-22

| Направление | Состояние на 2026-12-22 | Главный пробел |
|---|---|---|
| W-3.1 Tenant mapping / runtime control plane | PR #123 merged в main | 1,306 tests PASS; PG16 11/11, PG17 11/11; owner mapping и migration/cutover остаются открытыми. |
| SaaS Product Foundation | PR #122 Draft, не в main; base — ветка PR #121 | Нет реального PG/TAC/TM provider, API/workers/webhooks wiring и operational Tenant authorization. |
| UI integration | PR #119 Draft | Требуются полный combined CI и screenshot audit; есть пересечения с исходными UI PR. |
| UI audit harness | PR #120 Draft | Требуются полный аудит и проверка итогового findings.md. |
| Другие UI PR | #106–#111 и #114 остаются открытыми | Нужно сверить дубли и изменения, уже перенесённые в integration branch. |
| Тарифы и биллинг | Не приняты как единая цепочка | Нужны runtime entitlements, атомарный usage ledger, reserve/settle, подписки и платёжная сверка. |
| Эксплуатация | Не подтверждена | CI и AI-agent sandbox не заменяют постоянный staging и rehearsal. |
| OFQ-1 critical execution | DISABLED | Нужны внешний WORM provider, независимый hold, review и операционная приёмка. |

## Проверки PR #123 на текущем HEAD

Исторический срез PR #123 до merge: HEAD `b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8` (2026-12-22); на тот момент PR был Draft. Текущее состояние — merged, см. актуализацию ниже.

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
- PR #123 HEAD [b7a5938](https://github.com/avsuglobov/Var3-Qwen/commit/b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8): 1 296/1 296 tests PASS; W-3.1 live PostgreSQL suite 8/8 на PG16 и 8/8 на PG17; 26/27 check-runs success, UI audit skipped. На тот момент PR был Draft, 222 ahead / 35 behind, 170 файлов; позднее PR merged.
- Проверка PR #123 не закрывает owner-approved OAD-01 mapping, полный request-surface authorization, Tenant-scoped provisioning, rollback/migration rehearsal и operational acceptance.
- Ветка `audit/block-a-independent-security-audit-publication` без PR содержит 24 audit-файла и 7 findings; summary severity расходится с фактическим списком. В main обнаружены code-level fixes для F-01…F-05, но повторная независимая приёмка не подтверждена.
- P0 blob-GC исправление уже находится в main через PR #60 / commit [744267c](https://github.com/avsuglobov/Var3-Qwen/commit/744267cc4244efc661af5025a15ccd9c607f6e01); исходная hotfix-ветка без PR содержательно избыточна, удалять её без решения владельца нельзя.


## Проверка owner-doc commit — 2026-12-22

Коммит [264af713](https://github.com/avsuglobov/Var3-Qwen/commit/264af7138f33b9caa3c914ad4825505cbc55c1fc) содержит только 14 файлов `docs/owner/`. Его main CI [#51097749919](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51097749919) завершился success: 96 test files, 1 242/1 242 tests; typecheck, lint, check:colors, eval:ai dry-run, production build и security e2e R4/R4b/R5 PASS. Эти 1 242 теста относятся к main; branch-only W-3.1 tests PR #123 дают 1 296/1 296.

## Исправление статуса и актуальный срез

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

### Текущий вывод
W-3.1 Tenant Control Plane принят в main на уровне merge и CI/PG16/PG17 suite. Следующая незакрытая реализационная линия — W-4 / SaaS Product Foundation в PR #127. Она содержит atomic Tenant-scoped Workspace provisioning, fail-closed entitlements, subscription/AI usage contracts и TX-1/TX-2, но пока Draft, проверки queued и production readiness не подтверждена.

W-3.1 merge не закрывает owner-approved mapping, operational migration/cutover и полную коммерческую приёмку. Обычное SaaS-развитие и критическое OFQ-1 execution остаются разными воротами; critical execution по-прежнему disabled.

## Текущий срез GitHub и фактическое состояние — 2026-12-23 14:43 UTC
- Main HEAD [c1e347913a17b48c5da1f6cdd247adc2bacd6e01](https://github.com/avsuglobov/Var3-Qwen/commit/c1e347913a17b48c5da1f6cdd247adc2bacd6e01); последний commit owner-docs, меняет только docs/owner/06-tariffs-and-billing.md.
- С последнего code-bearing merge PR #124 до текущего HEAD GitHub compare показывает 203 коммита и 28 файлов; все перечисленные файлы — документация.
- Последний code-bearing merge — [PR #124](https://github.com/avsuglobov/Var3-Qwen/pull/124), 21 файл, 44 коммита, merge [a16b573](https://github.com/avsuglobov/Var3-Qwen/commit/a16b573fa54942d387df4723622cce32c74b9a39).
- W-3.1 merged через [PR #123](https://github.com/avsuglobov/Var3-Qwen/pull/123), merge [f3fb58b](https://github.com/avsuglobov/Var3-Qwen/commit/f3fb58b90bc5a513e9cfc896a6511fcfeb835f51). Это не утверждённая карта legacy Workspace → Tenant и не production cutover.
- PR #126 — dependency update; #125 и #128 — docs-only audit publications.
- W-4 / [PR #127](https://github.com/avsuglobov/Var3-Qwen/pull/127): Draft; branch saas/w4-product-foundation; HEAD [ed567d1](https://github.com/avsuglobov/Var3-Qwen/commit/ed567d1ae9e0f9bdc4b13363643ecee22ec21599); 314 ahead / 287 behind; 118 файлов (+9 286 / −42); merge base f3fb58b.
- На текущем W-4 HEAD: 14 Actions runs action_required, 0 check-runs, jobs не возвращены. Ранее успешный PG16/PG17 run #51327800275 относится к SHA 6212a1f и не покрывает позднейшие W-4.11–W-4.14 / W-4.16 изменения.
- Main CI [#51323424037](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51323424037): 104 test files, 1 306/1 306 tests PASS; typecheck, lint, color checks, eval:ai dry-run, production build и security E2E R4/R4b/R5 PASS.
- В test log есть "Cannot use a pool after calling end on the pool" и deprecation warnings; job прошёл, строку стоит отслеживать.
- Реализовано в main: W-2 security/Transactional Core и W-3.1 Tenant Control Plane. Не завершены owner-approved mapping, atomic Workspace provisioning, full TC/TAC/TM route adoption, payment lifecycle.
- W-4 branch содержит Tenant registration/activation, plan/subscription runtime, quota, AI-credit, RBAC/ABAC, route gates и raw LLM usage. Это branch-only до merge и проверки точного HEAD.
- Raw provider tokens не равны AI credits; token-to-credit conversion, rounding, STT/search units и settlement rules не утверждены.
- Решения владельца по блокам 11–14 приняты как требования, не как доказательство реализации.

### Полнота GitHub-охвата
- Branches: page 1 = 2 refs; page 2 = 0.
- PR: pages 1–2 = 128; page 3 = 0.
- Main commits: pages 1–14 = 100 каждая, page 15 = 60, page 16 = 0; всего 1 460.
- Actions: глобально просмотрена только page 1 (100 из 13 577); точные SHA main и PR #127 проверены отдельно.
- Tags/releases: endpoint недоступен через GitHub connector, web-страницы tags/releases также не открылись; их отсутствие не утверждается.
- Корневой README.md отсутствует (GitHub 404); DEPLOY.md и env examples требуют отдельной синхронизации, но в этой операции не менялись.

## Срез GitHub — 2026-12-23 15:11 UTC

- Текущий `main`: [`76c1aa8fb32c2fddf9bd27727b106bdbe5bd4265`](https://github.com/avsuglobov/Var3-Qwen/commit/76c1aa8fb32c2fddf9bd27727b106bdbe5bd4265), commit `docs(owner): refresh full GitHub map and W-4 status (2026-12-23)`, автор Alexey Suglobov, `2026-12-23T15:04:36Z`. Это owner-документация; application code не менялся. Последний merge с application code остаётся PR #124 (`a16b573`); PR #126 — dependency-only update.
- Branch refs: 2 (`main`, `saas/w4-product-foundation`), page 1 = 2, page 2 = 0. Историческая матрица 34 веток от 2026-12-22 не является текущим списком refs.
- PR: 128; страницы 1–3 = 100 + 28 + 0. Статусы: 114 merged, 13 closed-unmerged, 1 open Draft (#127). Состояния PR с предыдущего среза 14:43 UTC не изменились.
- Коммиты `main`: 1 461; страницы 1–14 = 100 каждая, page 15 = 61, page 16 = 0. W-4 branch-only history: 314 unique commits; merge base `f3fb58b` найден на позиции 314 в последовательной истории ветки.
- Единственная рабочая ветка: [`saas/w4-product-foundation`](https://github.com/avsuglobov/Var3-Qwen/tree/saas/w4-product-foundation), HEAD [`ed567d1`](https://github.com/avsuglobov/Var3-Qwen/commit/ed567d1ae9e0f9bdc4b13363643ecee22ec21599), PR [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127), Draft. Compare с main: 314 ahead / 288 behind, merge base `f3fb58b`, 118 файлов (+9 286 / −42). Сравнение изменений обеих веток от merge base выявило 4 общих пути (`docs/owner/25–28`); blob SHA у всех четырёх одинаковы. Остальные 114 путей W-4 не затронуты изменениями main после merge base.
- На HEAD `ed567d1`: 14 Actions runs `action_required`, 0 check-runs; job records не возвращены. На предыдущем SHA [`8ab9888`](https://github.com/avsuglobov/Var3-Qwen/commit/8ab98887aef398bbae308de8d9199d00cd644c8a) завершились 15 workflow runs: 14 success, 1 skipped; W-4 PG16/PG17 run [#51345864715](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51345864715) — success. После `8ab9888` в HEAD вошли шесть commits, включая schema version 2, исправление SQL assertion и workflow path filters; они не покрыты тем успешным прогоном.
- Main CI [#51363837382](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51363837382) на HEAD `76c1aa8` — success: 104 test files, 1 306/1 306 tests, typecheck, lint, color checks, AI eval dry-run (18 cases), production build и security E2E R4/R4b/R5 — PASS. В логе `postgres-tenancy.test.ts` есть сообщение `Cannot use a pool after calling end on the pool`; тест и job завершились успешно, причину сообщения следует отдельно проверить.
- Global Actions feed: просмотрена только первая страница, 100 из 13 578 runs; exact-SHA runs для main и W-4 проверены отдельно. Releases API: 0 записей на страницах 1–2. Tags endpoint вернул 400, поэтому tag inventory неполон. Корневой `README.md` отсутствует (404); `docs/owner/README.md` существует.
- Изменялись только аналитические материалы `docs/owner`; код, тесты, workflow, application config, infrastructure, branches и PR не изменялись.


## Фактическое состояние продукта на текущем main

- W-3.1 Tenant Control Plane находится в main; merge и CI подтверждены. Owner-approved legacy Workspace→Tenant mapping, миграция данных и production/staging cutover не подтверждены.
- W-4 / PR #127 остаётся Draft и не входит в main. Ветка содержит Tenant provisioning, versioned plan/subscription, quotas, AI-credit, RBAC/ABAC, route gate и append-only raw LLM usage. Это branch-only implementation, не принятая функциональность продукта.
- Коммерческий платёжный путь, payment provider, checkout/charge/refund, полная тарификация AI usage и production activation не подтверждены.
- Решения владельца по блокам 11–14 являются требованиями; SLA, retry/grace, универсальная refund policy, legal wording и коммерческие цены остаются открытыми.

---

## Актуальное состояние — 2026-12-24 14:22 UTC

### Main и принятый продукт
- main HEAD [`5adcc709`](https://github.com/avsuglobov/Var3-Qwen/commit/5adcc7090e6a0f963cb397783fe535b463f42b52) — owner-docs only; application code не менялся с предыдущего среза. Последний feature merge — PR #124; W-3.1 PR #123 остаётся в main в пределах ранее принятого scope.
- Main CI [#51368084112](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51368084112) — success, оба jobs завершились успешно. Это не доказывает коммерческую готовность или эксплуатационную приёмку.
- Tenant mapping/cutover, полная тарификация AI, платёжный lifecycle, staging/production rehearsal и critical OFQ-1 enablement не подтверждены.

### Текущие рабочие ветки
- W-4 PR #127 — Draft, 513 ahead / 289 behind, 140 файлов. На HEAD 2bc2eb: 24/27 check-runs success, 2 failure, 1 skipped; CI Vitest и W-0.1 migrations PG16/PG17 не прошли. Точные ошибки не установлены: job logs API вернул 404.
- UI-frontend — 93 ahead / 0 behind, 45 файлов, открытого PR нет. PR #129 merged только в эту ветку. Полный audit run #51603468604 выполняется; до его завершения UI Stage D не принимать.
- Между UI и W-4 один общий путь `.github/workflows/ui-audit.yml`; изменение условий workflow и добавление a11y/keyring steps требуют совместного review перед объединением.

### Полнота инвентаризации
- Branches: 3 refs, pages 1–2 завершены.
- PRs: 129, pages 1–3 завершены.
- Main commits: 1 462, pages 1–16 завершены.
- W-4: 513 unique commits; 199 добавлены после предыдущего HEAD ed567d1. UI: 93 unique commits от main.
- Actions global feed: только 100 из 16 050; точные HEAD/branch runs проверены отдельно. Branch protection endpoint вернул 403; правила защиты не подтверждены.

---

## Уточнение HEAD и branch compare — 2026-12-24 14:33 UTC

- Последний main HEAD перед этой документационной актуализацией: [f1b78d514e4d](https://github.com/avsuglobov/Var3-Qwen/commit/f1b78d514e4dfeca0d773323e132ec3fac57f129), commit docs(owner): record UI audit progress follow-up от 2026-12-24 14:31:38Z. После code snapshot [5adcc7090e6a](https://github.com/avsuglobov/Var3-Qwen/commit/5adcc7090e6a0f963cb397783fe535b463f42b52) в main добавлено 5 commits только в docs/owner; application code не менялся.
- Main history: 1 467 commits до этой записи; эта актуализация добавляет ещё один docs-only commit, итого 1 468. Pagination: pages 1–14 = 100 каждая, page 15 = 67 до этой записи (68 после), page 16 = 0.
- Сравнение веток относительно main@f1b78: UI-frontend 93 ahead / 5 behind, 45 files (+1 015 / −145); W-4 513 ahead / 294 behind, 140 files (+12 408 / −79). После текущего docs-only commit ожидаемое отставание станет 6 и 295 соответственно; кодовые diff не меняются.
- PR: 129 (115 merged / 13 closed-unmerged / 1 open Draft #127). Branch refs: 3.
- UI audit #51603468604: full build и P1a + checkpoint success; P1b in progress; P2–P5 и keyboard/a11y E2E pending.
- W-4 current checks не изменились: CI Vitest failure #51602458853; W-0.1 PG16/PG17 migration failure #51602458826; 24/27 check-runs success, 2 failure, 1 skipped. Job logs API 404, root cause неизвестен.
- Полнота: branches 3/3, PRs 129/129, main commits 1 467/1 467 до этой записи; global Actions feed 100/16 050 (partial); exact current branch/head runs проверены.

---

## Финальная сверка — 2026-12-24 14:36 UTC

- Main HEAD до этой owner-doc коррекции: 64b4c9a1bace31e784838973793bd8bfae08e39d; application-code snapshot: 5adcc7090e6a0f963cb397783fe535b463f42b52. Текущая корректировка создаёт ещё один docs-only commit; ожидаемый main history после неё — 1 469 commits.
- Branch compare относительно main@64b4: UI-frontend 93 ahead / 6 behind (45 files); W-4 513 ahead / 295 behind (140 files). После текущего docs-only commit expected: UI 93/7, W-4 513/296.
- UI audit #51603468604: full build и P1a success; сейчас выполняется P2; последующие фазы и keyboard/a11y E2E ещё pending.
- W-4: PR #127 Draft; CI Vitest failure #51602458853 и W-0.1 PG16/PG17 migrations failure #51602458826 остаются. 24/27 check-runs success, 2 failure, 1 skipped; logs API 404.
- Только owner-docs; код, тесты, workflow, инфраструктура, branches и PR не меняются.


---

## Актуальный срез — 2026-12-25 14:47 UTC

### Главный вывод
В main не появилось новых продуктовых функций после application-code snapshot `5adcc7090e6a0f963cb397783fe535b463f42b52`. W-4 продвинулась и теперь содержит disposable vertical slice для commercial source outbox → relay → TC entitlement projection, но текущая PG16/PG17 acceptance на новом HEAD ещё выполняется. Коммерческая SaaS-готовность, реальные Tenant mappings и production activation не подтверждены.

### Текущие ветки и PR
| Направление | HEAD | Сравнение с main@ec7b16fe | Статус |
|---|---|---:|---|
| `main` | `ec7b16fe4279` | 0/0 | Последний application-code snapshot `5adcc7090e6a`; дальнейшая история — owner docs |
| W-4 | [`1a5572f74666`](https://github.com/avsuglobov/Var3-Qwen/commit/1a5572f74666cae3d30a5e4643820c30c3c22e42) | 823 ahead / 297 behind | PR #127 Draft, не слит |
| UI | [`c0e5abf29968`](https://github.com/avsuglobov/Var3-Qwen/commit/c0e5abf2996894235d1e145e2b958d709ec8fc66) | 129 ahead / 8 behind | PR отсутствует, не слита |

### W-4: source outbox → TC projection
В `saas/w4-product-foundation` добавлены source subscription transition/audit/immutable signed outbox, delivery lease и freshness watermark; TC inbox/receipt/checkpoint/projection, FORCE RLS, quarantine и emergency deny-only; relay library с TC commit до source acknowledgement; synthetic integration suite на двух disposable DB.
Это reference/acceptance vertical slice, не production worker и не включённый billing control.

Предыдущий run [#51797582920](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51797582920) на SHA `19a1ff0` завершился failure: PG16 и PG17 получили syntax error near `OR` в `001_commercial_outbox.sql:307`, тесты не стартовали (0 tests). Затем внесены fixes в commits `9bfa2f0`, `6608c5e`, `65358b0`, `1a5572f`. На текущем HEAD `1a5572f74666` run [#51801747354](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51801747354) выполняется; outbox/projection PG16/PG17 jobs запущены, PASS пока не подтверждён.

На текущем HEAD также выполняются W-4 TC/TX acceptance [#51801747370](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51801747370) и W-0.1 migrations [#51801747384](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51801747384). Provisioning matrix [#51801747338](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51801747338) и [#51801747409](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51801747409) ещё queued. Ряд OFQ-1/TAC/security contract checks завершился success.

### UI-frontend
Full UI audit [#51763294988](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51763294988) завершился success на SHA `5050e45`: production build, P1a–P5, axe WCAG 2.1 A/AA — 0 зарегистрированных нарушений на 18 маршрутах × 2 темы, keyboard/dialog/menu/mobile accessibility E2E — PASS. Текущий UI HEAD отличается от audit SHA шестью документационными коммитами, без новых UI code files. Stage B/C всё ещё не закрыты полностью: отдельный Workspace selection unit-test run не подтверждён, физическое устройство и VoiceOver/NVDA не проверялись, backend lifecycle contract для Tenant без Workspace остаётся блокером.

### Владелец и коммерческие ворота
Владелец принял operational baseline entitlement projection: source commit → TC revocation apply ≤60s; положительная projection freshness ≤60s от authenticated source confirmation; fail-closed на gap/conflict/expiry/uncertainty; отдельный deny-only emergency revocation; at-least-once delivery с durable retry до TC commit acknowledgement. Это принятое требование, не подтверждение реализации.
Реальная карта commercial Tenant → TC Tenant не утверждена; в acceptance используются только синтетические UUID и ключи. OAD-05 остаётся отдельным открытым вопросом. Нет разрешения на shared/staging/production DDL, route cutover, live payments или provider activation.

### Полнота и ограничения
Branches 3/3; PRs 129/129; main history 1 470 на baseline; W-4 delta 310 commits; UI delta 36 commits. Global Actions feed 100/19 840 — partial; точные runs текущих HEAD проверены отдельно. Branch protection endpoint/rulesets не подтверждены.


---

## Актуализация: CORE + main и UI readiness — 2026-12-26

### CORE + main — техническая приёмка завершена

- Временная интеграционная ветка: `integration/core-main-check-20261226`.
- Проверенный кодовый SHA: `2ab040e19c00d0cd6b7db60e6f014055264003cb`.
- Текущий HEAD ветки после документационного отчёта: `0d06ef1e6c79b725e0e8ded41eb3a3cf325826c3`; это прямой потомок tested SHA, добавивший только документацию приёмки.
- На tested SHA успешно завершились основной CI, TC/TX acceptance на PostgreSQL 16/17, W-0.1 migrations/integration на PG16/PG17 и W-3.1 Tenant integration на PG16/PG17.
- В основном CI успешно завершились TypeScript, ESLint, полный Vitest, production build, entitlement projection PG16/17 и security E2E R4/R4b/R5.
- Все 10 проверенных jobs завершились success. Проверка привязана к exact SHA, а не только к имени ветки.
- Ссылки: [основной CI](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51918705501), [TC/TX PG16/17](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51918705508), [миграции PG16/17](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51918705548), [W-3.1 PG16/17](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51918705539).
- Вывод: CORE + main технически приняты на временной ветке. Это не production acceptance и не перенос в main.

### UI-frontend — отдельная проверка ветки

- UI HEAD: `a424e2173cd90da873e426a7138dd3c6534d2456`.
- UI W-4 static acceptance [run 51915488002](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51915488002) завершился success: TypeScript, ESLint, полный Vitest, focused Workspace selection tests, color-token checks и production build — PASS.
- Это подтверждает статическую/модульную приёмку UI на его собственном HEAD, но не интеграционную работу UI против временного объединения CORE + main.
- В workflow явно зафиксировано, что authenticated Tenant E2E, responsive/device review и VoiceOver/NVDA не выполнялись; причина — отсутствие утверждённого и проверенного тестового аккаунта/fixture в этом запуске.
- PR #127 остаётся Open / Draft / Unmerged. Его HEAD и постоянные рабочие ветки не изменены.

### Совместимость UI с проверенным CORE + main

- Сравнение текущего временного интеграционного HEAD `0d06ef1e6c79b725e0e8ded41eb3a3cf325826c3` с UI HEAD `a424e2173cd90da873e426a7138dd3c6534d2456` показывает diverged history: UI — 186 commits ahead и 935 behind относительно временного интеграционного HEAD; общий merge base — `5adcc7090e6a0f963cb397783fe535b463f42b52`.
- Это сравнение не является результатом merge simulation и не доказывает отсутствие конфликтов или runtime-несовместимости. В diff есть пересечения в Workspace selector, API types/adapters, app shell, dialogs, styles, E2E и UI audit harness.
- UI имеет документированные branch-level проверки контрактов CORE, но часть этих записей относится к более ранним CORE SHA. Они не заменяют проверку на текущем tested CORE + main SHA.
- Следующий обязательный gate: отдельная временная интеграционная сборка UI поверх tested CORE + main tree, без изменения постоянных веток и без переноса в main; затем UI CI и разрешённые runtime checks на точном интеграционном SHA.
- Authenticated Tenant E2E допускается только после явного подтверждения разрешённой тестовой identity/fixture. Не создавать тестовые Tenant/Workspace/User и не обходить авторизацию без отдельного разрешения владельца.

### Решение по переносу в main

**НЕ ПЕРЕНОСИТЬ UI или временное объединение в main на этом этапе.**

Причина: CORE + main прошли техническую приёмку, UI отдельно прошёл static acceptance, но combined UI + CORE + main acceptance ещё не выполнена. До неё main остаётся неизменённым по application code. Постоянные ветки CORE и UI сохраняются.


### Дополнительная source-level сверка UI ↔ CORE — 2026-12-26

На текущих HEAD `UI-frontend@a424e217` и `integration/core-main-check-20261226@0d06ef1e` проверены следующие пары:

- Workspace selector ↔ `GET /api/workspaces`: UI использует серверный `context.kind` и `capabilities`; названия lifecycle-состояний и capability-поля совпадают с CORE projection.
- Первое Workspace ↔ `POST /api/tenants/first-workspace`: UI отправляет только `{ name }`; CORE самостоятельно проверяет сессию и Tenant Admin, создаёт Workspace и переключает серверную сессию.
- API error contract: `ApiErrorCode` в UI и CORE совпадает по полному набору кодов; UI error catalog и CORE HTTP status map проверены на соответствие.
- Platform Operator queue: UI GET использует `/api/platform/tenants/pending` и безопасную пагинацию; CORE защищает endpoint отдельным `guardStrictPlatformOperatorApi`.
- Tenant activation: UI POST использует `/api/platform/tenants/{tenantId}/activate` с пустым объектом; CORE требует тот же формат, строгую Platform Operator авторизацию и возвращает `ok: true` с активным Tenant.

**Результат:** перечисленные контракты согласованы на уровне исходных типов/маршрутов. Это не заменяет combined runtime acceptance. Не проверены таким способом все UI endpoints, Support delivery/read-ack/SLA, все import recovery сценарии, браузерные потоки и реальные авторизационные сессии.
