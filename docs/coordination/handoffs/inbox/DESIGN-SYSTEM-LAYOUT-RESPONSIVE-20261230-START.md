# DESIGN-SYSTEM-LAYOUT-RESPONSIVE-20261230 — стартовая сверка и журнал реализации

**Статус:** IN PROGRESS  
**Роль:** DESIGN / UI frontend  
**Task ID:** DESIGN-SYSTEM-LAYOUT-RESPONSIVE-20261230  
**Рабочая ветка кода:** `design/DESIGN-ACCESSIBILITY-FOLLOWUP-20261230`  
**Разрешение:** явное указание пользователя в текущем задании продолжить в существующей ветке; не создавать ветки/PR, не менять main, не делать force-push/rebase/merge. В LIVE_BRANCH_REGISTRY текущий snapshot не перечисляет эту ветку; live GitHub ref существует и проверен. Это расхождение зафиксировано, registry не редактируется агентом.

## 1. Стартовые refs и состояние

- Coordination HEAD: `e5db349c23c07e72ecc686275111f1d40e9200eb`.
- main HEAD: `b93751331bd12a7b7e32db38946447afdaf5383e`.
- DESIGN branch HEAD: `07bf766e7daddb0ab946ef1dc07289c2f63e1640`.
- Compare branch → main: 22 ahead / 0 behind; merge base = main HEAD.
- Issue #175: OPEN — https://github.com/avsuglobov/Var3-Qwen/issues/175.
- Open PRs: none.
- Task prompt SHA: `2062331ef41a257cca73d3ad50fde9038ff676ad`.
- исходный UI audit run #52749927574 проверен на SHA `8392bd186038e411004c781d9c0818b31210eece`.
- Исходные PG16/PG17 artifacts: #18240738616 / #18242240571.
- CI exact current HEAD: run #52761546540 — SUCCESS, 16/16 jobs.
- AI Visual Audit push/unit run #52761546634 — Python regression job SUCCESS; artifact-processing job SKIPPED как ожидается для push event. Это не полный UI audit.

## 2. Прочитанные обязательные документы Coordination

На live Coordination HEAD прочитаны: `AGENT_MANDATORY_GATE.md`, `AGENT_START_PROMPT.md`, `MASTER_DEVELOPMENT_ROADMAP.md`, `PROJECT_NEXT_STEPS.md`, `BRANCH_SYNC_MATRIX.md`, `README.md`, `WORKSTREAMS.md`, `HANDOFF_REGISTER.md`, `DECISIONS.md`, `BLOCKERS.md`, `INTEGRATION_STATUS.md`, `INTEGRATION_CONTRACTS.md`, `BASELINE.md`, `MIGRATION_REGISTER.md`, `LIVE_BRANCH_REGISTRY.md`, назначенный prompt и handoff по AI Visual Audit Pipeline. Корневой `AGENTS.md` на рабочей ветке также прочитан.

Применимые решения/границы:
- сохранять App Shell и существующие legacy-модули; не делать полный rewrite;
- DESIGN owns frontend presentation/interaction; не менять API/backend/DB/auth/permissions/Tenant/Workspace security;
- не запускать destructive/shared/production fixtures, миграции или data actions;
- старые CI PASS не переносятся на новый SHA;
- общий UI audit требует exact-SHA проверки PG16/PG17; успешный audit workflow не равен нулю findings;
- handoff публикуется отдельным файлом в inbox; сводные Coordination реестры не редактируются.

## 3. Изучение PG16/PG17 artifacts

Оба архива скачаны и распакованы. В каждом: 408 manifest rows, 198 Light/Dark screenshot pairs, 12 unpaired manifest groups, findings.md, coverage.md, manifest.csv, PDF index, JSON checkpoints и screenshot-pairs ZIP. Coverage files совпадают побайтно. Состав viewport: 360, 390, 430, 1024, 1440; обе темы представлены.

Сопоставление screenshot-pairs: 198 одинаковых имён; 163 пары PNG побайтно идентичны, 35 отличаются. Изменения в manifest PG16/PG17 сосредоточены в динамических временных метках, generated public-payment URLs и сетевых наблюдениях тестовых окружений; это само по себе не доказывает UI-дефект.

Автоматические категории:
- PG16: 18 critical / 14 important / 363 minor snapshots.
- PG17: 18 critical / 15 important / 363 minor snapshots.
- Axe findings присутствуют в 12 overlay captures и содержат только `landmark-one-main` / `page-has-heading-one`; все помечены `axe_overlay_structural_only=true`. На 18 маршрутах × 2 темы исходный axe scan не зарегистрировал нарушений.
- `overflow` пустой во всех строках; `overflow_diagnostics=[]` во всех строках.
- 401/403/429/404/503 встречаются в ожидаемых role/lockout/not-found/unauthorized/environment scenarios; без доказательства ошибки продукта они не являются дефектами.
- 44px heuristic, 11px text и visually-hidden inputs не классифицируются как WCAG defects без контекстной проверки.
- Artifact bundle содержит findings/coverage/manifest/PDF/state и screenshot pairs, но не содержит Playwright trace files. Логи jobs доступны; browser traces в исходном запуске не обнаружены.

## 4. Первичная классификация и воспроизводимые кандидаты

1. **Подтверждённый UX-дефект — profile menu anchor:** screenshot `shell/035-menu-profile` показывает открытое меню у нижнего края sidebar, хотя в Topbar есть отдельный avatar trigger справа сверху. Источник: `SidebarBottom` также монтирует `ProfileMenu` и audit scenario открывает его через `nav-avatar-menu`. Требуется оставить единый профильный вход в topbar и сохранить видимую статическую identity в sidebar; проверить keyboard focus/Escape/return.
2. **Подтверждённый responsive UX-дефект — mobile search:** на 390px topbar search trigger остаётся длинной текстовой кнопкой и обрезает placeholder. Требуется compact icon button <480px, открывающий ту же command palette.
3. **Подтверждённый navigation state defect по коду:** mobile tabbar подсвечивает только четыре фиксированных маршрута; кнопка «Меню» никогда не получает active state на /agents, /settings, /integrations и других маршрутах burger menu.
4. **Требует реализации/проверки:** command palette позиционируется по центру viewport (общий DialogContent top:50%); prompt требует top-third placement. SectionTabs использует horizontal overflow, но не обеспечивает explicit no-wrap/scroll active tab into view. Это candidate issues, не WCAG violations.
5. **Не подтверждено:** глобальный overflow, palette/token regression, 403 presentation, tables, Workspace empty placeholder, KPI/card alignment, typography, sticky modal footer. До правок нужен inventory/consumer evidence и не следует менять поведение без подтверждения.

## 5. План работ и разрешённые границы

1. App Shell/navigation: profile trigger placement, mobile compact search, command palette top-third, active mobile Menu route; расширить browser regression checks.
2. Tabs: no-wrap, scroll container-only active-tab visibility; tests.
3. Inventory common Layout/KPI/card/table/empty/error/dialog consumers; править только подтверждённые общие проблемы, добавляя точечные unit/browser tests.
4. Обновить UI audit push trigger только для этой существующей ветки (не ослабляя gates), чтобы следующий push мог запустить full mode на PG16/PG17. В доступных GitHub tools нет workflow_dispatch action; push-triggered workflow is the safe supported launch path.
5. После каждого логического этапа — commit только в указанную DESIGN ветку. После последнего commit проверить все jobs, logs, screenshots/artifacts на точном SHA; классифицировать failures как product/test/fixture/environment.

**Запреты:** не менять palette/brand/theme-token values, business logic, API/routes/auth/permissions, Tenant/Workspace security, storage, DB, migrations, production data; не ослаблять tests/CI. No PR, no merge, no rebase, no force push, no main writes.

## 6. Стартовый статус

- Artifact inventory / PG16↔PG17 comparison: **IMPLEMENTED / REVIEWED** (read-only).
- Defect classification: **IN PROGRESS**.
- Code changes: **NOT STARTED**.
- Local tests/build/browser: **NOT RUN** (no local checkout; no local Playwright/DB runner).
- GitHub CI/audit launch: existing exact-head CI evidence above; new SHA runs pending implementation.
- Owner acceptance / manual screen-reader-device review: **NOT RUN**.

## 7. Реализация — промежуточный stage log (2026-12-30)

### Stage 1 — App Shell / mobile navigation

Commit: `b4864947bd8ab614d868ab29539839158cddd489`

Изменены:
- `web/components/layout/sidebar-bottom.tsx` — sidebar сохраняет статическую identity, дублирующий ProfileMenu удалён;
- `web/components/layout/topbar.tsx` — единый профильный trigger остаётся в правом верхнем углу; на viewport <480px длинный search trigger заменён компактной кнопкой;
- `web/components/layout/command-palette.tsx` — палитра размещается в верхней трети, по центру, ширина на мобильном почти во весь viewport;
- `web/components/layout/mobile-tabbar.tsx` + `web/lib/mobile-tabbar.ts` — «Меню» получает active state на всех остальных маршрутах;
- `web/e2e/shell.check.mjs`, `web/e2e/a11y.check.mjs`, `web/scripts/audit-phases.mjs` — selectors и browser regressions обновлены для topbar profile anchor, mobile search/focus и burger routes;
- `web/tests/mobile-tabbar.test.ts` — 14 route-prefix cases.

### Stage 2 — SectionTabs / UI audit launch

Commit: `c0248674a84d8d4c910604b871b70f9b40db394f`

Изменены:
- `web/components/layout/section-tabs.tsx` + `web/lib/section-tabs.ts` — no-wrap, собственная горизонтальная область, active tab auto-visible без прокрутки документа;
- `web/tests/section-tabs.test.ts` — 3 unit cases для границ прокрутки;
- `web/e2e/a11y.check.mjs` — browser check для deep-link CRM Docs tab на мобильном;
- `.github/workflows/ui-audit.yml` — существующая DESIGN-ветка добавлена в push trigger, полный mode остаётся default; workflow gates не ослаблялись.

### Exact-head GitHub Actions

- CI run [#52768776739](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52768776739), SHA `c0248674...`: IN_PROGRESS на момент этой записи; 16 jobs. Завершившиеся jobs: TXCORE PG16, W-4 PG16/PG17, tac-keys, SaaS AI credit runtime, postgres-tenancy, saas-foundation, blob-GC, reliability, tenant-lifecycle, schema-bootstrap — SUCCESS. Остальные jobs ещё выполняются.
- Full UI audit [#52768776738](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52768776738), SHA `c0248674...`: IN_PROGRESS; matrix PG16/PG17, оба jobs стартовали в full mode.
- Ручной `workflow_dispatch` action отсутствует в доступном GitHub integration; full audit запущен через разрешённый push trigger без изменения тестовых gates.
- Локальные unit/browser/build проверки не запускались: нет локального checkout и Playwright/PostgreSQL runtime. Результаты CI ожидаются; не переносить старые PASS на новый SHA.

### Инварианты после stage 2

- main остаётся `b93751331bd12a7b7e32db38946447afdaf5383e`; кодовые изменения только в DESIGN branch.
- Compare DESIGN HEAD → main: 24 ahead / 0 behind.
- Open PRs: none; Issue #175 остаётся OPEN.
- Цветовые палитры, brand colors, Light/Dark theme-token values, API/routes/auth/security/backend/DB не изменялись.

## 8. Stage 3 — unified EmptyState / 403 (2026-12-30)

Commit: `b22d2bdb301caab5e58183e4b4734460b16cbe8c`

Изменены:
- `web/components/ui/state.tsx` — единый `EmptyState` с вариантами `empty`, `no-results`, `section-empty`, `error`, `forbidden`; `ErrorState` использует общий error variant и сохраняет `role=alert`. Обычные пустые состояния не превращены в live regions; forbidden получает `role=status`.
- `web/components/system/no-access.tsx` — viewer 403 presentation теперь центрированный status с иконкой, описанием и безопасным 44px переходом в /overview; server guard/auth не менялись.
- `conversations-view.tsx`, `agent-knowledge-card.tsx`, `agents-view.tsx`, `task-list.tsx` — явно размечены no-results и section-empty сценарии.
- `web/tests/state.test.ts` — 7 SSR/unit assertions на различие вариантов, roles, details/action и retry.
- `web/e2e/system.check.mjs` — viewer direct-URL browser assertions для центрирования, иконки, variant/status role и safe return link; тест обновлён, но этот standalone system.check ещё не запускался отдельной job.

### Результаты CI / audit

- CI run #52768776739, SHA `c0248674...`: **SUCCESS, 16/16 jobs**. Включая PG16/PG17 TXCORE, W-4, tac-keys, postgres-migrations-concurrency, SaaS AI/commercial runtime, postgres-tenancy, SaaS foundation, blob-GC, reliability, tenant-lifecycle, schema-bootstrap, typecheck, lint, полный Vitest, color checks, eval:ai dry-run, production build и R4/R4b/R5 security E2E.
- UI audit run #52768776738, SHA `c0248674...`: full PG16/PG17 jobs ещё выполняются на момент записи.
- CI run #52769971256, SHA `b22d2bdb...`: QUEUED; 16 jobs.
- UI audit run #52769971233, SHA `b22d2bdb...`: QUEUED; PG16/PG17 full jobs.
- Exact-head links: https://github.com/avsuglobov/Var3-Qwen/actions/runs/52768776739 ; https://github.com/avsuglobov/Var3-Qwen/actions/runs/52768776738 ; https://github.com/avsuglobov/Var3-Qwen/actions/runs/52769971256 ; https://github.com/avsuglobov/Var3-Qwen/actions/runs/52769971233 .

## 9. Дополнительная инвентаризация общих UI примитивов

- Grid/KPI: `KpiCard` уже общий; `KpiSection` использует 2×2 на mobile и 4-col на xl, `min-w-0`, responsive gaps; значения null отличены от 0. Исходные PG16/17 кадры не показывают подтверждённого выравнивающего дефекта.
- Tables: `CrmTable` уже использует явную горизонтальную scroll region с клавиатурным доступом; на 390px видна частичная ширина колонок, но содержимое доступно в горизонтальном контейнере. Произвольный stacked conversion без семантической карты колонок не вводился.
- Modals: shared `DialogContent` задаёт max-height/flex/overflow-hidden; `DialogBody` — единственная scroll area; `DialogFooter` — shrink-0 и остаётся видимым. Не найден подтверждённый screenshot/behavior defect, требующий изменения общего каркаса.
- Typography: шкала содержит контекстные 12–13px metadata и меньшие плотные labels; массовое увеличение не выполнялось, так как audit не доказал контрастное/WCAG нарушение.
- Workspace: `WorkspaceSwitcher` и `resolveWorkspaceSelection` уже разделяют legacy default, pending Tenant, active Tenant без Workspace, selection-required, stale и unavailable states на основе серверного projection/capabilities. Не добавлен новый page-wide guard/placeholder без отдельного browser доказательства и контракта, чтобы не смешать compatibility/default и Tenant lifecycle и не изменить security boundaries.

**Остаток:** подтвердить final exact-SHA CI/audit; изучить все PG16/PG17 screenshots, traces/logs/artifacts после новых прогонов; отдельно запустить standalone `system.check.mjs` (в текущей CI матрице его нет) или явно оставить NOT RUN; оценить общий Workspace page-level placeholder с CORE/Coordination без изменения API/security; ручной screen-reader review не выполнен.

## 10. Stage 5 — correction of audit role fixtures (2026-12-30)

Commit: `8ca44a124add7fe16381d88dc3917274dcb6abfc`

В результате чтения API guards и fixture lifecycle уточнена классификация исходных сетевых сигналов:

- **401 `/api/collections/onboarding` в admin/A:** test-fixture bootstrap noise. `adminSession` сначала открывает route до входа; `newPage` уже собирает network errors, поэтому ожидаемый 401 от auth gate переносился в screenshot manifest после последующего успешного входа. Продуктовый guard остаётся fail-closed. В audit harness после успешной аутентификации и выбора Workspace очищается только накопленный pre-auth network buffer; post-auth ошибки продолжают собираться.
- **403 `/api/collections/conversations` в manager/viewer/A:** test-fixture defect. `POST /api/auth/users` создаёт только глобальную учётную запись; исходный fixture не добавлял `saas_tenant_memberships` и `workspace_members`, а `loginAs` не выбирал approved Workspace. `guardApi` корректно возвращал 403 при отсутствии active Workspace / durable Tenant membership. Исправление только в audit fixture: обе durable membership edges создаются в per-run disposable PG DB; каждый role session выбирает approved Workspace через штатные `GET /api/workspaces` + `POST /api/workspaces/switch`; fixture asserts ровно admin+manager+viewer. API/auth guards не менялись и не ослаблялись.
- **403 viewer → integrations/settings:** expected authorization behavior; UI показывает общий forbidden-state с безопасным возвратом.
- **404 no-such-page:** intentional not-found probe.
- **429 login:** intentional lockout/rate-limit probe.
- **503 mocked service / failed debug request:** intentional fault-injection scenario.
- **503 workspace discovery / 503 DB:** environment/setup signals only when job logs show isolated DB/bootstrap unavailable; not silently reclassified.

Проверка кода подтверждает: `/api/workspaces` возвращает Tenant-bounded memberships, `/api/workspaces/switch` использует durable resolver, `guardApi` отказывает без активного Workspace или Tenant membership. Поэтому корректный путь — исправить disposable test fixture, а не изменять продуктовую авторизацию.

### Current exact-head run queue

- DESIGN HEAD: `8ca44a124add7fe16381d88dc3917274dcb6abfc`.
- Compare: 27 ahead / 0 behind; main остаётся `b93751331bd12a7b7e32db38946447afdaf5383e`; open PRs: none.
- CI run #52771539443 — QUEUED на exact SHA `8ca44a...`.
- Предыдущий CI run #52770448889 — SUCCESS, 16/16 jobs на `38bbc76f...`; он предшествует fixture correction.
- UI audit run #52770448911 — IN_PROGRESS на `38bbc76f...`; в нём уже добавлен standalone `npm run e2e:system` на PG16 job с изолированным ephemeral file driver, но он предшествует role-fixture correction.
- На момент записи push event для UI audit на `8ca44a...` ещё не появился в runs list; ожидается очередь после текущего concurrency run. Если он не стартует, нужно явно зафиксировать и запустить через поддерживаемый workflow trigger; не считать старый run точным SHA.

## 11. Остатки и текущий вердикт

- App Shell/profile/menu, mobile search, mobile route active state, SectionTabs, EmptyState variants и forbidden view реализованы.
- Grid/KPI, CRM table scroller и DialogBody/Footer уже имели рабочие responsive/scroll contracts; без подтверждённых дефектов не переписывались.
- Workspace lifecycle уже различает compatibility, Tenant pending, active-without-Workspace, selection-required, stale/unavailable. Новый page-level guard/placeholder не вводился: требуется отдельный contract review с CORE, чтобы не подменить server-derived lifecycle и не изменить Tenant isolation.
- Standalone `system.check` включён в full UI audit только на PG16 (тест не зависит от PostgreSQL); локальный запуск недоступен.
- Финальный PASS пока **NOT PASS / PENDING** до завершения exact-SHA CI + PG16/PG17 full UI audit, анализа screenshots/artifacts/logs и подтверждения новых role-fixture результатов.

## 12. Stage 6 — CI timeout correction and final exact-head reruns

Commit: `f0d6e628d778c44330a640c75d75c8b71f5ddff9`.

На CI exact SHA `8ca44a...`:
- typecheck SUCCESS;
- lint SUCCESS;
- Vitest: 138 files passed, 1 failed, 9 skipped; 1,540 tests passed, 52 skipped.
- Единственный failure — `tests/visual-audit.test.mjs`: Vitest default timeout 5s, тогда как test выполняет `pip install pillow numpy` и Python regression suite; pip setup завершился на 5.2s, несмотря на собственный `spawnSync timeout: 120000`. Это test-harness timeout mismatch, не product failure и не assertion failure.
- Исправлено только execution budget теста: timeout Vitest увеличен до 150s; все Python assertions, inventory/archive-safety/compare/opt-in guards и spawn timeouts сохранены. Никакие тесты не удалялись и не ослаблялись.

Новые exact-head runs на `f0d6e628...`:
- CI #52772034005 — QUEUED.
- UI audit #52772034300 — IN_PROGRESS (PG16 + PG17 full matrix).
- AI Visual Audit #52772033995 — IN_PROGRESS (отдельный pipeline; не подменяет UI audit).
Предыдущий CI #52771539443 завершился FAILURE только из-за указанного timeout. Предыдущий UI audit #52771539300 на `8ca44a...` остаётся диагностическим запуском до последнего test-harness commit.

Финальный DESIGN SHA на данный момент: `f0d6e628d778c44330a640c75d75c8b71f5ddff9`. Финальный verdict остаётся **NOT PASS / PENDING** до завершения всех новых jobs и анализа full UI audit artifacts.


## 13. Stage 7 — mobile touch targets / metadata typography

Commit: `793daf728f46403a5428030f07fa905b03c794b2`.

Изменения:
- `Button`: default/sm/icon controls now have 44px minimum height (and width for icon buttons) below 640px; desktop sizes remain unchanged.
- `DropdownMenuItem` / `DropdownMenuRadioItem`: 44px mobile rows, compact desktop rows retained.
- `SidebarNav` primary and nested items: 44px mobile targets, existing 34/28px desktop density retained.
- `ProfileMenu` topbar trigger: 44×44 mobile target; dropdown rows inherit 44px.
- `WorkspaceSwitcher`: «Компания» and compatibility metadata raised from 11/10px to 12px; loading and lifecycle status rows use mobile min-height.
- `globals.css`: skip-link target 44px; mobile inputs/selects/comboboxes and checkbox/radio labels use existing `--control-touch-target` token; no token value changed.
- `a11y.check.mjs`: browser assertions for skip link, task create/input/select, drawer nav, Workspace metadata, profile menu, section tabs, secure checkbox labels and mail text input at 390px.

The 44px requirement is scoped to touch-sized viewports; desktop density and all palette/brand/theme-token values are preserved.

### Exact-head reruns after stage 7

- DESIGN HEAD: `793daf728f46403a5428030f07fa905b03c794b2`.
- Compare: 29 ahead / 0 behind; main remains `b93751331bd12a7b7e32db38946447afdaf5383e`; open PRs: none.
- UI audit #52774327788 — QUEUED on exact SHA `793daf...`.
- CI #52774327923 — QUEUED on exact SHA `793daf...`.
- Previous UI audit runs #52771539300 (`8ca44a...`) and #52772034300 (`f0d6...`) are still running; final exact-SHA result must come from #52774327788.
- Previous CI run #52772034005 (`f0d6...`) is still running; final exact-SHA result must come from #52774327923.

## 14. Stage 8 — auth-bootstrap console-noise isolation

Commit: `9ec4c51fbb5b3b153c91828632474de2a5a7687b`.

Intermediate artifact review from UI audit run #52771539300:
- PG16 P1a artifact `18249918113`; PG16 P1b `18250457419`.
- PG17 P1a artifact `18250167428`; PG17 P1b `18250098477`.
- Both PG16 and PG17 jobs completed P1a and P1b checkpoints successfully; P2 was still running when inspected.
- PG16 P1a manifest contained 136 rows. The first admin screenshot retained 31 browser-console resource errors (401/403) from the deliberate unauthenticated auth-gate bootstrap; the structured `failed` network list was already empty after `adminSession`. Subsequent screenshots had no such console entries. This isolated the remaining false positive to the console listener's pre-login window.
- Stage 8 marks the expected login/bootstrap interval in the audit harness and suppresses only browser resource-error console messages containing 401/403 during that interval. Other console warnings/errors remain collected; unauthenticated 401/403 probes outside a login bootstrap remain visible. This does not suppress post-login API failures or change auth guards.
- The P1a manifest also confirmed the 11px Workspace label and sub-44px mobile/desktop targets; stage 7 now addresses those on touch viewports while preserving desktop density.

### Exact-head stage 8 reruns

- DESIGN HEAD: `9ec4c51fbb5b3b153c91828632474de2a5a7687b`.
- Compare: 30 ahead / 0 behind; main remains `b93751331bd12a7b7e32db38946447afdaf5383e`; open PRs: none.
- CI #52774872961 — QUEUED on exact SHA.
- UI audit #52774872600 — QUEUED on exact SHA, full PG16/PG17 matrix.
- Previous UI audit runs #52771539300 (`8ca44a...`), #52772034300 (`f0d6...`) and #52774327788 (`793daf...`) are diagnostic/intermediate only; final PASS must use #52774872600.
- Local tests remain NOT RUN because no checkout/runtime; exact-head CI and UI audit are the validation sources.

## 15. Stage 9 — precise regex correction for auth-bootstrap filtering

Commit: `71fc7fe8c6098586b39fc49faea0d1dc26d3ed12`.

Review of the committed source showed the previous console filter had an over-escaped word-boundary expression and therefore would not match Chromium's literal resource-error text. Corrected the predicate to the exact stable prefix plus status token: `/Failed to load resource:.*(?:401|403)/`. Verified the committed source at exact SHA. No other console messages are filtered, and filtering remains active only while `authBootstrap` is true.

### Final exact-head validation queue

- DESIGN HEAD: `71fc7fe8c6098586b39fc49faea0d1dc26d3ed12`.
- Compare: 31 ahead / 0 behind; main remains `b93751331bd12a7b7e32db38946447afdaf5383e`; open PRs: none.
- CI #52775219559 — QUEUED on exact SHA.
- UI audit #52775219692 — QUEUED on exact SHA, full PG16/PG17 matrix.
- The previous exact-head runs on `9ec4...` and `793daf...` are intermediate diagnostics; only #52775219692 is final evidence for the UI changes and audit fixture.
- Final verdict remains **NOT PASS / PENDING** until both final workflows complete and all PG16/PG17 checkpoints, jobs, screenshots, traces, manifests and artifacts are reviewed.

## 16. Stage 10 — eliminate unauthorized integration-run requests from viewer UI

Commit: `9e8ba8e9371503b1d4cba12a8e2d3e542f023ab2`.

P4 artifact review from run #52771539300 found a remaining **product UI issue**:
- The API correctly denied viewer access to `GET /api/integrations/runs` (403), but `useNavIndicators` fetched that manager/admin-only journal unconditionally from the shared App Shell. Consequently viewer Overview, dialogs, Settings and Integrations attempts produced repeated 403s even though the user was not authorized to see the integration journal.
- This is not a security bypass: the API guard correctly denied access. It is an unnecessary client request / role-aware UI defect, not an expected 403 to leave in the UI.

Fix:
- Added pure `canReadIntegrationRuns` selector: only admin, manager and explicit open/demo mode are eligible.
- `useNavIndicators` now waits for successful auth status and disables the query for viewer/unresolved auth.
- CRM, Integrations and Help live-status consumers now use the same role gate; viewer does not mount the Help integration status widget.
- No API route, permission guard, role matrix or Tenant/Workspace security code was weakened.
- Audit harness tracks post-bootstrap requests to `/api/integrations/runs`; P4 now asserts that viewer App Shell makes zero such requests.
- Added unit regression coverage for admin/manager/viewer/open/unresolved role cases.

### Exact-head stage 10 validation

- DESIGN HEAD: `9e8ba8e9371503b1d4cba12a8e2d3e542f023ab2`.
- Compare: 32 ahead / 0 behind; main remains `b93751331bd12a7b7e32db38946447afdaf5383e`; open PRs: none.
- CI #52776662471 — QUEUED on exact SHA.
- UI audit #52776662439 — QUEUED on exact SHA, full PG16/PG17 matrix.
- CI #52775219559 on `71fc7fe8...` completed SUCCESS; 16 jobs are being inspected in final evidence collection. It predates the viewer query-gate commit.
- UI audit #52775219692 on `71fc7fe8...` remains IN_PROGRESS and predates the viewer query-gate commit.
- P4 role screenshot evidence from #52771539300 is diagnostic; final role-access result must be verified by #52776662439.


## 17. Stage 10 CI evidence and ongoing UI audit

CI #52776662471 completed **SUCCESS**, exact DESIGN SHA `9e8ba8e9371503b1d4cba12a8e2d3e542f023ab2`:
- 16/16 jobs SUCCESS.
- Quality job: npm ci, synthetic validator acceptance, typecheck, lint, all Vitest suites, color-token check, AI eval dry-run and production build — SUCCESS.
- Security E2E R4/R4b/R5 — SUCCESS.
- All PostgreSQL 16/17 isolation, tenancy, lifecycle, migrations, blob-GC, TAC-key, commercial-runtime, AI-credit, reliability and schema-bootstrap jobs — SUCCESS.

UI audit #52776662439 on the same SHA is still **IN_PROGRESS**:
- Both PG16 and PG17 runners initialized isolated disposable databases and passed ownership/safety-guard checks.
- Production build in both matrix jobs — SUCCESS.
- PG17 and PG16 full P1a capture are in progress; P1a/P1b checkpoints have not yet completed on this exact SHA.
- Earlier stage 9 UI audit #52775219692 completed P1a/P1b checkpoints on both database majors; its PG16 P1a manifest had 136 rows and zero console/network errors after stage 8's auth-bootstrap filtering. It was still in P2 at last inspection.
- Stage 10 P4 will verify the viewer no-request assertion for `/api/integrations/runs`; this remains the key product regression to confirm.

**Verdict:** CI PASS at SHA `9e8ba8e...`; full task remains **NOT PASS / PENDING** until UI audit #52776662439 completes on PG16 and PG17 and every phase, screenshot, trace, manifest, job log and artifact is reviewed.

## 18. Stage 11 — responsive matrix at intermediate and wide widths

Commit: `47197a54402cbf826dd15bf73f1f3a10e79a250e`.

Extended `a11y.check.mjs` with a browser matrix at 768px, 1024px and 1920px for Overview/KPI, CRM Docs/Tabs, Tasks/forms and Settings/forms, in both emulated light and dark color schemes. Each route asserts a main landmark and no page-level horizontal overflow. Existing mobile 390px checks and desktop 1440px checks remain; the full screenshot audit continues to produce Light/Dark pairs at 390px and 1440px.

- DESIGN HEAD: `47197a54402cbf826dd15bf73f1f3a10e79a250e`.
- Compare: 33 ahead / 0 behind; main remains `b93751331bd12a7b7e32db38946447afdaf5383e`; open PRs: none.
- CI #52777980476 — QUEUED on exact SHA.
- UI audit #52777980428 — IN_PROGRESS on exact SHA, full PG16/PG17 matrix.
- CI #52776662471 on `9e8ba8e...` completed SUCCESS (16/16 jobs); it predates only this responsive-test extension.
- UI audit #52776662439 on `9e8ba8e...` remains IN_PROGRESS; it predates the additional intermediate-width browser matrix.
- Final verdict remains **NOT PASS / PENDING** until #52777980428 completes both database majors and the responsive assertions, P4 role gate, P5, a11y scan, visual reports and artifacts are reviewed.

## 19. Baseline PG16/PG17 artifact review and classification

Re-downloaded and inspected the original UI audit artifacts from run #52749927574 (source commit `8392bd186038e411004c781d9c0818b31210eece`):
- PG16 artifact `18240738616`; PG17 artifact `18242240571`.
- Both manifests contain 408 successful screenshots and identical coverage manifests; 198 Light/Dark pairs were identified by the original review. Each manifest spans 16 sections, admin/manager/viewer roles, environments A/B/C/D and viewports d360/d390/d430/d1024/d1440.
- Per manifest: 210 Light / 198 Dark; roles admin 388, manager 10, viewer 10; environments A 284, B 112, C 5, D 7.
- Original findings report: 18 critical snapshots and 14 important snapshots. PG16/PG17 coverage hashes match; findings hashes differ due environment-dependent request details, not missing screenshot coverage.
- The `tap_under44` heuristic appears in 398 rows, but the report itself cautions that 44px is a comfort target, not a universal WCAG AA failure. It includes desktop compact controls; stage 7 raises mobile targets while preserving desktop density.
- The repeated 11px `Компания` metadata was a genuine typography issue and is now 12px.
- The `Обзор` truncation signal is not confirmed by the rendered overview screenshot (label is visibly complete); treat as a geometry heuristic pending DOM-level proof, not a product defect.
- The overlay axe signals are page-structure rules (`landmark-one-main`, `page-has-heading-one`) while a dropdown is open; they are not component-level WCAG failures. The 1×1 Docs upload input is visually hidden and associated with its visible label; not a defect.
- Expected fault-injection/environment cases: 429 login lockout, 404 not-found probe, 503 mock backend and failed workspace-switch in environment C, unavailable workspace during environment D. These are not product regressions.
- Confirmed fixture defects: manager/viewer lacked tenant/workspace memberships, causing 403 collection reads; stage 5 provisions valid memberships and active workspace.
- Confirmed audit-harness noise: unauthenticated auth-gate 401/403 resource errors leaked into the first authenticated screenshot; stages 8–9 filter only these pre-login resource messages while preserving post-auth errors and unauthenticated probes.
- Confirmed product UI defect: viewer's shared App Shell requested the manager/admin-only `/api/integrations/runs` endpoint; stage 10 gates all known consumers by resolved role and adds a P4 zero-request assertion. API authorization remains unchanged.

### Stage 11 CI and UI audit status

- DESIGN HEAD: `47197a54402cbf826dd15bf73f1f3a10e79a250e`.
- CI #52777980476 completed **SUCCESS**, 16/16 jobs, exact SHA. Quality, security E2E and every PG16/PG17 job passed.
- UI audit #52777980428 is still **IN_PROGRESS** on the exact SHA; both PG16/PG17 P1a captures are running after successful setup/build/safety-guard steps.
- The a11y browser suite now adds 768/1024/1920 checks in both emulated color schemes for Overview, CRM Docs/Tabs, Tasks and Settings, in addition to the existing 390/1440 checks and Light/Dark screenshot pairs.
- Full task verdict remains **NOT PASS / PENDING** until the exact-SHA UI audit finishes and the artifacts, traces, per-phase logs, a11y checks and role request assertions are reviewed.

## 20. Stage 11 UI-audit failure classification and test-harness correction

Run #52777980428 completed with both PostgreSQL matrix jobs failed only in the keyboard/dialog/menu/mobile accessibility step:
- PG16 job `163359274782`; PG17 job `163359275303`.
- On both majors, build and P1a/P1b/P2/P3/P4/P5 completed successfully. P1a/P1b/P2/P3/P4/P5 checkpoint artifacts were uploaded.
- Both failures had the same Playwright strict-mode error: `page.locator("header")` matched both the sticky App Shell topbar and the Overview section header. The mobile header geometry assertion was intended to inspect the App Shell topbar, so this is a **test selector ambiguity**, not a product layout defect.
- The mobile tabbar and safe-area assertions immediately before it passed on both PG16/PG17. The later viewer-role/system browser regression step was skipped because the preceding accessibility step failed.
- Corrected the selector to `header.sticky` in commit `2fff6c16f2969f0d70085d576ff0ac8f0fd0cb32`.

Exact-head reruns:
- CI #52789056694 — queued on `2fff6c16...`.
- UI audit #52789056679 — in progress on `2fff6c16...`.
- The new audit must be checked for both majors through P5, keyboard/a11y, viewer/system regression, artifacts and post-processing. Previous run failures remain recorded; they are not retroactively called passes.

Current verdict: **NOT PASS / VALIDATION IN PROGRESS**. The confirmed failure cause is a test-harness selector ambiguity and has been fixed in source; exact-head CI/UI rerun results are pending.
