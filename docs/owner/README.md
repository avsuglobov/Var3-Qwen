# Актуальный срез owner-документации — 2027-01-02 11:29 UTC+07

> Текущий статус проекта и проверенные SHA/CI: [00-project-status.md](00-project-status.md). Исторические разделы ниже сохраняются как история и не должны трактоваться как live status.

**Ключевое:** main `ef17be03` / CI #53157980508 SUCCESS; CORE, DESIGN и SECURITY продолжают работу в отдельных ветках; OPS, AI PLATFORM и COMMERCIAL пока не имеют отдельных branch commits. SaaS readiness остаётся NO-GO, customer-data admission NO-GO. Новые изменения рабочих веток не считаются принятыми в main до merge и отдельной приёмки.



## Сверка рабочих веток — 2027-01-02 11:29 UTC+07

Срез проверен по GitHub refs и Actions; он описывает состояние веток, а не приёмку в main.

- `main`: `ef17be03440a1e130f2007f1e1ec95adef84ca3d`; CI [#53157980508](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53157980508) — SUCCESS на точном SHA. Последний main-коммит — revert misplaced CORE acceptance report; новых feature merge в main этим срезом не подтверждено.
- CORE: `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`, HEAD `204f1f885463b9581e15a1c759603930e3a6b725`. W-4 [#53248390898](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248390898) — QUEUED на текущем HEAD; предыдущий SHA `c63ece3d` run [#53248280305](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248280305) — FAILURE. Не объявлять новый HEAD принятым до точного PG16/PG17 результата.
- DESIGN: `design/DESIGN-ACCESSIBILITY-FOLLOWUP-20261230`, HEAD `c17c9f59a91aff2d704e9498b5766a220b5f4adc`. Последний найденный UI audit [#53238975163](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53238975163) — FAILURE на более раннем SHA `a3a0ebf`; для текущего HEAD подтверждения нет. Touch-target, responsive clipping и ручные NVDA/VoiceOver критерии остаются открытыми.
- SECURITY: `security/ASYNC-TENANT-ISOLATION-20270101`, HEAD `d4e6dd8e1180fe3405cbe97efbc843bde514a8eb`. На предыдущем SHA `11c84b4d` запущены CI [#53248345979](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248345979), W-4 [#53248346036](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248346036), W-3.1 [#53248345969](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248345969), UI audit [#53248345974](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248345974), UI W-4 [#53248345977](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248345977) и drift [#53248345984](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248345984) — IN_PROGRESS; exact-HEAD acceptance для `d4e6dd8` не подтверждена. PR #180 остаётся open/unmerged. AUDIT-008/009 не закрыты.
- OPS `ops/SAAS-OPS-DR-20261231`, AI PLATFORM `ai-platform/SAAS-AI-PLATFORM-20261231`, COMMERCIAL `commercial/SAAS-COMMERCIAL-20261231`: каждый HEAD всё ещё `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab`; branch-specific commits и task CI не обнаружены — NOT STARTED / NOT EVIDENCED.
- Coordination HEAD `f188cb09ffff70db613ea347d9fcdbdc0b606978`; в Coordination уже зафиксирован последующий CORE W5/vault provider прогресс, но более свежие branch HEAD и результаты выше supersede старые строки сводного отчёта. См. [операционный журнал Coordination](https://github.com/avsuglobov/Var3-Qwen/blob/Coordination/docs/coordination/SAAS-WORKSTREAM-STATUS-20261231.md).

**Граница:** реализация и зелёные проверки в рабочих ветках не означают, что изменения находятся в main. Не выполнялись merge, production cutover, реальные платежи или customer-data admission; customer-data admission остаётся NO-GO.

---

# Var3-Qwen — База знаний владельца

## Актуальный срез GitHub — 2026-12-26 21:32 UTC+07

**Срез для анализа:** main@bdf5fdc2afd3c554e8fd3e76794aa12bb4533753 (последний коммит 14:29:39 UTC). Кодовый merge snapshot: ee76655f26b7341cdd842bf4647c7ae0e1d43263. Сравнение этих SHA: 14 коммитов и 41 файл, только AGENTS.md и docs/**; изменений приложения и workflow после code snapshot не обнаружено.

- **Ветки:** 8 refs — main, Coordination, 2 подготовленные task branches и 4 archive refs.
- **PR:** 133 всего; 118 merged, 15 closed без merge, 0 open.
- **CORE/UI:** W-4 PR #127 merged в ede4e0c3; UI интегрирован через PR #131/#132, финальный merge snapshot ee76655. PR #129 теперь находится в ancestry main через UI merge.
- **Открытая приёмка:** программа CORE+UI содержит 53 сценария; все 53 пока NOT RUN. CI PASS не заменяет эту приёмку.
- **История main:** полный commit index обновлён до 2607 commits на parent SHA 37bd349c; страницы API 1–27 просмотрены, page 28 пустая.
- **Новые задачи:** core/STORAGE-001 и design/UI-BASELINE-001 созданы на одном SHA ddabd940; обе ветки 4 коммита позади main, без собственных коммитов, PR и Actions. Их prompts требуют остановиться при несовпадении base SHA.
- **Полная SaaS-готовность:** NO-GO / не подтверждена. Нет owner-approved Tenant→TC mapping, production migration/cutover, live payment/AI provider activation и полного authenticated runtime acceptance.

Полная карта веток — [18-branches-register.md](18-branches-register.md), PR — [19-pull-requests-register.md](19-pull-requests-register.md), история коммитов — [20-commit-history-index.md](20-commit-history-index.md). Срезы ниже сохраняются как история; этот блок является текущей точкой сверки.


## Актуальный GitHub-срез — 2026-12-26 21:23 UTC+07

- **main:** HEAD [ddabd940](https://github.com/avsuglobov/Var3-Qwen/commit/ddabd94066119565cd0fd932e4d9d0387c6c32a9). Это обновление корневого AGENTS.md с правилами Coordination/task-branch workflow; application code не менялся. Последний интеграционный code tree — [ee76655](https://github.com/avsuglobov/Var3-Qwen/commit/ee76655f26b7341cdd842bf4647c7ae0e1d43263).
- **CORE + UI:** PR [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127) и [#132](https://github.com/avsuglobov/Var3-Qwen/pull/132) merged в main; PR #131 также имеет merged ancestry через merge chain. W-4 и UI больше не являются отдельными текущими feature refs.
- **Ветки:** 8 refs — main, активная Coordination, 4 archive refs и 2 integration refs, являющиеся точными копиями archive refs. Состояние и сравнения — [18-branches-register.md](./18-branches-register.md).
- **PR:** 133 всего — 118 merged, 15 closed без merge, 0 open. Реестр — [19-pull-requests-register.md](./19-pull-requests-register.md).
- **Коммиты:** main содержит 2 601 достижимый commit; REST pagination проверена: pages 1–26 по 100, page 27 — 1, page 28 — 0. Индекс строк пока неполон на 174 SHA; это явно отражено в [20-commit-history-index.md](./20-commit-history-index.md).
- **CI:** точный main HEAD ddabd940 — [run #51959933992](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51959933992), SUCCESS 4/4 jobs. В Vitest: 1 499 passed, 30 skipped; workspace-selection.test.ts — 4/4 passed. Пропущенные integration suites перечислены в [09-testing-and-quality.md](./09-testing-and-quality.md).
- **Коммерческая готовность:** NO-GO. В main уже есть W-4 CORE и UI-код, но не приняты multi-instance Storage, shared Auth/Session, полный Tenant generation fencing, authorization matrix, end-to-end authenticated UI и production billing.
- **Coordination:** live HEAD [bc10f4fb](https://github.com/avsuglobov/Var3-Qwen/commit/bc10f4fb18006623e318d898e2b0976779468320), 118 ahead / 1 124 behind main, 33 files только в docs/coordination/, PR отсутствует. Обязательный gate: [AGENT_MANDATORY_GATE.md](../coordination/AGENT_MANDATORY_GATE.md). Внутренний BRANCH_SYNC_MATRIX отстаёт от live Coordination HEAD на 3 commits; ориентир — GitHub refs/compare.

Подробные документы: [21 — сущность платформы](./21-platform-essence.md), [22 — принятая работа](./22-accepted-work.md), [23 — незавершённое](./23-in-progress-and-unaccepted.md), [24 — roadmap и наложения](./24-roadmap-overlaps.md), [25 — тарифы](./25-tariff-capabilities-matrix.md), [26 — AI usage](./26-ai-capabilities-and-usage.md), [SAAS_ARCHITECTURE_DECISIONS.md](./SAAS_ARCHITECTURE_DECISIONS.md).

Все предыдущие срезы ниже этой записи — исторические контрольные точки. Не считать их текущим состоянием без повторной проверки GitHub.


## Актуальный GitHub-срез — 2026-12-25 15:03 UTC

- **main:** HEAD до документационного refresh [`201388c8d53b`](https://github.com/avsuglobov/Var3-Qwen/commit/201388c8d53bd9ba0e5a4826bf51112e8d43d46d); последний application-code snapshot — [`5adcc7090e6a`](https://github.com/avsuglobov/Var3-Qwen/commit/5adcc7090e6a0f963cb397783fe535b463f42b52). Все 12 коммитов между ними — изменения только в `docs/owner/`; нового application-code merge после PR #124 не обнаружено.
- **Ветки:** 3 refs — `main`, `UI-frontend`, `saas/w4-product-foundation`.
- **PR:** 129 всего — 115 merged, 13 closed без merge, 1 open Draft (#127). Единственный открытый PR — [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127), source `saas/w4-product-foundation` → `main`, HEAD [`a4c9abbcbac3`](https://github.com/avsuglobov/Var3-Qwen/commit/a4c9abbcbac3b25bcd198031878b73340dbca3c7), 824 commits, 179 files, 0 reviews и 0 review comments; не merged.
- **W-4:** compare с main@201388c8 — 824 ahead / 301 behind, 179 файлов. Source outbox, relay и TC inbox/projection реализованы только в этой ветке. На точном HEAD PG16 и PG17 outbox/projection acceptance завершились failure: `aggregate_sequence` неоднозначен в `transition_subscription`. Другие основные W-4 проверки в этом прогоне прошли.
- **UI:** HEAD [`c0e5abf29968`](https://github.com/avsuglobov/Var3-Qwen/commit/c0e5abf2996894235d1e145e2b958d709ec8fc66), 129 ahead / 12 behind, 58 файлов; открытого PR нет. Полный UI-аудит [#51763294988](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51763294988) — success на code SHA `5050e45`; Stage B/C всё ещё не закрыты из-за отдельного Workspace unit-test run, ручной проверки устройства/screen reader и backend lifecycle contract.
- **Пересечения:** UI и W-4 меняют один общий путь — `.github/workflows/ui-audit.yml`; других совпадающих файлов в compare diff не найдено. Дублирующих текущих branch refs не обнаружено.
- **История:** main — 1 474 коммита на snapshot `201388c8`; полный API inventory: pages 1–14 по 100, page 15 — 74, page 16 — 0. Прежний индекс содержал 941 строку main history; 533 отсутствовавшие строки добавлены в `20-commit-history-index.md`. W-4 unique commits — 824; UI unique commits — 129.
- **Actions:** глобальный feed — 100 из 19 859 runs (частичный охват); exact HEAD runs для main, W-4 и UI проверены отдельно. На main@201388c8 CI [#51803675949](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51803675949) — success, 2/2 jobs.
- **Branch protection:** refs API показывает `protected=false`; repository rulesets endpoint вернул пустой список, а branch-protection endpoint — 403. Эффективные обязательные правила защиты main остаются неподтверждёнными.
- **Срез compare зафиксирован до документационного refresh.** Этот refresh создаёт четыре docs-only commits (включая commit-index backfill и change-history record); ожидаемый итоговый behind count — UI 16, W-4 305. Application-code diff не изменится.

**Актуализация:** 2026-12-25 15:03 UTC
**Кодовый срез GitHub:** main @ 5adcc7090e6a0f963cb397783fe535b463f42b52 (последний application-code snapshot). Main HEAD до owner-doc refresh: 201388c8d53bd9ba0e5a4826bf51112e8d43d46d.
**Последний merge с application code:** PR #124. PR #126 — dependency-only; #125/#128 — docs-only; #129 merged только в UI-frontend.
**Текущая структура на baseline main@201388c8:** 3 refs · 129 PR (115 merged / 13 closed-unmerged / 1 open Draft) · 1 474 main commits. W-4 #127: 824 ahead / 301 behind; UI-frontend: 129 ahead / 12 behind.
**Индекс коммитов:** 1 474 main commits на baseline; 824 unique W-4 commits и 129 unique UI-frontend commits. Полная история main перепроверена и дополнена 533 ранее отсутствовавшими строками.

Корневой `README.md` в репозитории на момент проверки отсутствует (GitHub 404); существующий `docs/owner/README.md` обновлён. Новый корневой README не создавался.

Единая база знаний владельца: сущность продукта, текущий статус, принятые результаты, незавершённые работы, архитектура, риски, история и развитие. Основные документы обновляются на месте; историю изменений хранит Git.

## Главный обзор платформы

- [21 — Общая сущность платформы](21-platform-essence.md): назначение, бизнес-модель, основные компоненты и целевая архитектура.
- [22 — Что сделано и принято](22-accepted-work.md): результаты в main и основания приёмки.
- [23 — Что не принято или в работе](23-in-progress-and-unaccepted.md): открытые PR, незавершённые проверки и системные пробелы.
- [24 — Планы, сложности и наложения](24-roadmap-overlaps.md): последовательность этапов, зависимости, конфликты и пересечения работ.

## Основные документы

- [Текущее состояние](00-project-status.md)
- [Паспорт](00-project-passport.md)
- [Руководство владельца](01-owner-manual.md)
- [Бизнес-модель](02-business-model.md)
- [Архитектура](03-platform-architecture.md)
- [AI-система](04-ai-system.md)
- [Клиенты и изоляция](05-tenants-and-isolation.md)
- [Тарифы и биллинг](06-tariffs-and-billing.md)
- [Безопасность](07-security.md)
- [Тестирование и качество](09-testing-and-quality.md)
- [Инфраструктура и эксплуатация](10-infrastructure-and-operations.md)
- [Дорожная карта](11-roadmap.md)
- [Риски и блокеры](12-known-risks-and-issues.md)
- [Журнал решений](13-decisions-register.md)
- [История аудитов](14-audit-history.md)
- [История изменений owner-документации](16-change-history.md)

## Карта GitHub-разработки

- [17 — Карта разработки](17-development-map.md)
- [18 — Реестр веток (2 текущих refs)](18-branches-register.md)
- [19 — Реестр PR (128)](19-pull-requests-register.md)
- [20 — Индекс коммитов main (1 460)](20-commit-history-index.md)

## Правило достоверности

Каждое утверждение о реализации должно иметь дату и основание: код/commit, тест, эксплуатационное наблюдение или решение владельца. Планируемое не выдавать за реализованное. При расхождении документа, кода и тестов фиксировать противоречие.

## Статусы

- **Подтверждено** — есть проверяемое основание.
- **Реализовано** — функциональность найдена в коде.
- **Проверено** — пройдены относящиеся к ней проверки.
- **Запланировано** — решение принято, реализация не подтверждена.
- **В работе** — выполняется.
- **Требует проверки** — доказательств недостаточно.
- **Историческое** — ранее было актуально, но не описывает текущее состояние.
- **Принято владельцем** — владелец явно согласовал результат.

Срезы и SHA в реестрах относятся к датам, указанным внутри документов. Перед выводами о текущем состоянии сверяйте GitHub и точный HEAD.


## Обновление GitHub-среза — 2026-12-22 15:18 UTC

- `main` теперь на owner-docs commit [d15d4d1d60ebcb79684f1700aeab9b624e6aa179](https://github.com/avsuglobov/Var3-Qwen/commit/d15d4d1d60ebcb79684f1700aeab9b624e6aa179); кодовая база приложения не менялась, последний code-bearing merge остаётся PR #121.
- PR #123 на pre-merge snapshot [b7a5938](https://github.com/avsuglobov/Var3-Qwen/commit/b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8) имел 1 296/1 296 тестов PASS и PG16/17 8/8; позднее PR merged с финальным CI 1,306 tests и PG16/17 11/11.
- Глобальная лента Actions просмотрена частично (100 из 9 477); текущие 13 открытых PR проверены по HEAD отдельно.
- Добавлены факты по независимому Block A audit branch и подтверждено, что P0 blob-GC исправление уже находится в main через PR #60.


### Проверка документационного коммита

Owner-doc refresh [264af713](https://github.com/avsuglobov/Var3-Qwen/commit/264af7138f33b9caa3c914ad4825505cbc55c1fc) прошёл CI [#51097749919](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51097749919): 96 test files, 1 242/1 242 tests, typecheck/lint/check:colors/eval:ai dry-run/production build и security e2e R4/R4b/R5 — PASS. Это CI main, не branch-only 1 296 tests PR #123.

## Актуальный GitHub-срез — 2026-12-23

- Проверенный main HEAD: `d2580c7e8571705529320790cddd51af0bb97d23`.
- Последний code-bearing merge: [PR #124](https://github.com/avsuglobov/Var3-Qwen/pull/124), `a16b573fa54942d387df4723622cce32c74b9a39`.
- W-3.1 PR [#123](https://github.com/avsuglobov/Var3-Qwen/pull/123) merged; не обозначать как Draft.
- Единственный открытый PR: [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127), Draft; W-4, проверки на момент сверки queued.
- Последние merged PR: #123 W-3.1, #124 UI touch polish, #125 audit publication (docs-only), #126 dependency update, #128 Block A audit publication (docs-only).
- GitHub branch refs: `main`, `saas/w4-product-foundation`. Старый реестр 34 веток — исторический snapshot 2026-12-22.
- Политика Free и архитектура trial abuse: [06 — Тарифы и биллинг](06-tariffs-and-billing.md), [OAD-TCP-01](../architecture/tenant-control-plane/OAD-TCP-01-TRIAL-ELIGIBILITY-AND-ABUSE-PROTECTION.md).
- Подробности и границы доказательств — [00 — Текущее состояние](00-project-status.md), [17 — Карта разработки](17-development-map.md), [18 — Реестр веток](18-branches-register.md), [19 — Реестр PR](19-pull-requests-register.md).

## Актуальный GitHub-срез — 2026-12-23 14:43 UTC
- main HEAD: [c1e347913a17b48c5da1f6cdd247adc2bacd6e01](https://github.com/avsuglobov/Var3-Qwen/commit/c1e347913a17b48c5da1f6cdd247adc2bacd6e01); последний code-bearing merge — [PR #124](https://github.com/avsuglobov/Var3-Qwen/pull/124), merge [a16b573fa54942d387df4723622cce32c74b9a39](https://github.com/avsuglobov/Var3-Qwen/commit/a16b573fa54942d387df4723622cce32c74b9a39).
- Ветки: 2 refs (main, saas/w4-product-foundation). Единственный open PR — [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127), Draft; HEAD [ed567d1](https://github.com/avsuglobov/Var3-Qwen/commit/ed567d1ae9e0f9bdc4b13363643ecee22ec21599), 314 ahead / 287 behind, 118 файлов.
- PR: 128 всего — 114 merged, 13 closed-unmerged, 1 open. Полный snapshot находится в [19](19-pull-requests-register.md).
- Коммиты main: 1 460; полная пагинация завершена. В [20](20-commit-history-index.md) добавляются 525 SHA, отсутствовавших в предыдущем индексе.
- Main CI: 104 test files, 1 306/1 306 tests PASS; typecheck, lint, color checks, AI eval dry-run, production build и security E2E PASS.
- Последний HEAD PR #127 не проверен: 14 Actions runs action_required, 0 check-runs, job records не возвращены. Ранее успешный W-4 run относится к более старому SHA 6212a1f.
- Глобальная Actions лента просмотрена частично (100/13 577). Tags/releases не удалось перечислить через доступный endpoint; отсутствие релизов не утверждается.
- Корневой README.md по-прежнему отсутствует (404); новый корневой файл не создавался.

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

---

## Актуальный GitHub-срез — 2026-12-24 14:22 UTC

- main HEAD: [`5adcc7090e6a`](https://github.com/avsuglobov/Var3-Qwen/commit/5adcc7090e6a0f963cb397783fe535b463f42b52), commit от 2026-12-23 15:24:03 UTC: `docs(owner): refresh daily GitHub map and W-4 acceptance status`. Сравнение с предыдущим HEAD `76c1aa8`: +1 commit, 14 файлов только в `docs/owner/`; application code не менялся.
- Текущие refs: 3 — `main`, `UI-frontend`, `saas/w4-product-foundation`. Pagination: branches page 1 = 3, page 2 = 0.
- PR history: 129 — 115 merged, 13 closed-unmerged, 1 open Draft (#127). Pagination: 100 + 29 + 0; полный список PR получен.
- История `main`: 1 462 commits; pages 1–14 = 100 каждая, page 15 = 62, page 16 = 0. Полная пагинация завершена.
- Последний feature merge в `main`: PR #124. PR #126 — dependency-only; #125/#128 — docs-only. PR #129 merged в `UI-frontend`, не в `main`.
- W-4: [ветка `saas/w4-product-foundation`](https://github.com/avsuglobov/Var3-Qwen/commit/2bc2eb69dc62d69cb8d3b2b5f196f6e1d4e30d53), HEAD `2bc2eb69dc62`; PR [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127) остаётся Draft. Compare с main: 513 ahead / 289 behind, merge base `f3fb58b`, 140 файлов (+12 408 / −79). С предыдущего HEAD `ed567d1`: +199 commits, 35 файлов (+3 185 / −100).
- UI: [ветка `UI-frontend`](https://github.com/avsuglobov/Var3-Qwen/commit/eac08a8a04a2209248495518a96da3bfdb32df5e), 93 ahead / 0 behind, 45 файлов (+1 015 / −145); открытого PR нет. PR [#129](https://github.com/avsuglobov/Var3-Qwen/pull/129) merged в эту ветку. Полный UI-аудит [#51603468604](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51603468604) на текущем HEAD находится в работе.
- Main CI [#51368084112](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51368084112) — success, 2/2 jobs. Это проверка текущего docs-only HEAD, а не новая приёмка продуктовой функции.
- W-4 current HEAD: 27 check-runs — 24 success, 2 failure, 1 skipped. Workflow CI [#51602458853](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51602458853) failed на Vitest step; W-0.1 PG16/PG17 migration run [#51602458826](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51602458826) failed на обеих версиях. W-4 TC/TX PG16/PG17, provisioning и отдельные security/provisioning checks прошли.
- Логи двух failed job недоступны через GitHub job-logs API (404); точная причина падения тестов не установлена. Нельзя объявлять дефект исправленным или приписывать конкретную причину без логов.
- Между UI и W-4 найден один общий изменённый путь: `.github/workflows/ui-audit.yml`. UI добавляет ephemeral TAC keyring и a11y E2E; W-4 меняет условие пропуска UI audit для `saas/*` и `architecture/*` PR. Изменения находятся в разных участках файла, но при объединении требуют совместной проверки.
- Полнота: branches, PRs и main commit history — pagination завершена; W-4 delta (199) и UI unique history (93) проверены до соответствующих base SHA. Global Actions feed: просмотрена только первая страница 100 из 16 050 runs; вместо полного feed отдельно проверены точные HEAD/ветки main, W-4 и UI. Branch API показывает `protected=false` для refs; чтение branch protection endpoint вернуло 403, поэтому наличие rulesets не подтверждено.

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

## Исторический GitHub-срез — 2026-12-25 14:47 UTC

- **main:** HEAD до этой документационной записи — [`ec7b16fe4279`](https://github.com/avsuglobov/Var3-Qwen/commit/ec7b16fe427918af5132f6d383c6225189e7034f); application-code snapshot — [`5adcc7090e6a`](https://github.com/avsuglobov/Var3-Qwen/commit/5adcc7090e6a0f963cb397783fe535b463f42b52). Нового application-code merge в main после этого snapshot не обнаружено.
- **Ветки:** 3 refs — `main`, `UI-frontend`, `saas/w4-product-foundation`.
- **PR:** 129 всего — 115 merged, 13 closed-unmerged, 1 open Draft (#127). Единственный открытый PR — [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127), source `saas/w4-product-foundation` → `main`, HEAD [`1a5572f74666`](https://github.com/avsuglobov/Var3-Qwen/commit/1a5572f74666cae3d30a5e4643820c30c3c22e42), 823 commits, 179 files (+20 547 / −81). 0 formal reviews, 0 review threads, 11 conversation comments.
- **W-4:** HEAD [`1a5572f74666`](https://github.com/avsuglobov/Var3-Qwen/commit/1a5572f74666cae3d30a5e4643820c30c3c22e42), 823 ahead / 297 behind main@ec7b16fe. Source outbox, relay library, TC inbox/projection и synthetic PG16/PG17 acceptance находятся только в ветке. Current CI [#51801747354](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51801747354) выполняется; оба outbox/projection matrix jobs запущены. Предыдущий run [#51797582920](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51797582920) на старом SHA `19a1ff0` завершился failure из-за SQL syntax error; исправления внесены до текущего HEAD, повторная проверка не завершена.
- **UI:** HEAD [`c0e5abf29968`](https://github.com/avsuglobov/Var3-Qwen/commit/c0e5abf2996894235d1e145e2b958d709ec8fc66), 129 ahead / 8 behind main, 58 files (+1 885 / −239), открытого PR нет. Full UI audit [#51763294988](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51763294988) — success на code SHA `5050e45`; Stage B/C остаются неполностью закрытыми из-за отдельного Workspace unit-test run, ручного device/screen-reader review и backend lifecycle contract.
- **Пересечения:** между W-4 и UI подтверждён один общий изменённый путь — `.github/workflows/ui-audit.yml`. Дублирующих текущих branch refs не обнаружено.
- **Полнота:** branches — page 1: 3, page 2: 0; PR — 100 + 29 + 0; main commits — ранее полностью индексированные pages 1–14 по 100, page 15: 70, page 16: 0 (1 470 на baseline); W-4 delta — 310 commits, pages 1–4; UI delta — 36 commits, page 1. Global Actions feed: первые 100 из 19 840 (частичный охват); exact current HEAD runs проверены отдельно.
- **Неопределённость:** GitHub branch API показывает `protected=false`; доступ к branch rulesets/protection не подтверждён.
- **Полномочия:** обновлена только аналитическая документация `docs/owner/`; код, тесты, workflow, конфигурация, инфраструктура, ветки и PR не изменялись.


## Актуальные архитектурные решения SaaS

- [SAAS_ARCHITECTURE_DECISIONS.md](./SAAS_ARCHITECTURE_DECISIONS.md) — сводные решения и рекомендации по Storage, Auth/Session, Tenant/Workspace, Authorization, API contracts, UI acceptance, последовательности P0 и открытым вопросам владельца.


## Проверка актуальности — 2027-01-02 11:29 UTC+07

Owner-doc refresh завершён на main HEAD `1a0498c11fdb442c20fea8e95ac043c87f0fdeaa`. Exact-HEAD CI [#53248711322](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248711322) ожидает выполнения; не считать документационную актуализацию CI-verified до его завершения. См. [текущий статус](00-project-status.md), [реестр веток](18-branches-register.md), [реестр незавершённых работ](23-in-progress-and-unaccepted.md).


## Последняя проверка источников — 2027-01-02 11:40 UTC+07

Сверяй текущие статусы только по разделу [актуальной контрольной точки](00-project-status.md), который supersedes исторические таблицы ниже. На момент проверки main `3ed1bcd`, CI #53248865414 SUCCESS; CORE `dcea957` W-4 #53249023366 FAILED на PG16/PG17; DESIGN UI audit #53248452116 и SECURITY UI audit #53248406581 IN_PROGRESS. SECURITY CI/W-4/W-3.1/UI static/drift PASS на точном HEAD `d4e6dd8`. OPS/AI PLATFORM/COMMERCIAL не имеют task-specific commits/runs. PR inventory: 174 total / 131 merged / 42 closed-unmerged / 1 open (#180).

В папке 32 файла: 30 numbered markdown files (00–28, включая два файла с префиксом 00) плюс README и SAAS_ARCHITECTURE_DECISIONS. Исторические и продуктовые документы не обязаны иметь одинаковую дату статуса; требования/решения нельзя интерпретировать как факт реализации.
