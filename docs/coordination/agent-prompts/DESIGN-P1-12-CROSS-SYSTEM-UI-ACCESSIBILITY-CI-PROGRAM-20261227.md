# DESIGN — пункты 1–12: сквозная программа UI, UX, Accessibility, Browser E2E и CI governance

**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Роль:** DESIGN — UI/UX, Accessibility, Browser Testing and CI Coordination  
**Рабочая ветка результатов:** `Coordination`  
**Объём:** 12 блоков, 144 обязательных этапа  
**Главный объект текущего цикла:** PR #137 / UI-002 и связанная UI/Shell/CI инфраструктура  
**Результат:** один актуальный evidence handoff в `docs/coordination/handoffs/inbox/`, обновление существующего remediation ledger без лишних архивов.

## Цель

Выполнить пункты 1–12 программы DESIGN как единую проверяемую работу: live baseline; PR forensics и scope governance; UI-002 acceptance; accessibility; responsive/theming/motion; Shell E2E root causes; deterministic fixtures; независимая CI orchestration; security/UI check separation; branch governance and release readiness; patch packages; итоговый owner handoff. Не повторять старые планы: сначала определить, что реально изменилось после последних handoffs, затем закрывать только актуальные gaps.

## Известный контекст — перепроверить на live refs

Последний подробный DESIGN handoff описывал PR #137 как OPEN / NOT MERGED, head `400b05fc196badbc473d77c95d5341b6069433db`, base main `bf9391cc7f2c772fd0f2587098a0793fb3f18394`, 12 commits, 4 files, +188/-10, diverged 12 ahead / 2 behind. Исторически на этом head UI-002 browser matrix показал 48/48 assertions pass, но broad Shell suite имел три независимых failure: Cyrillic font loaded-state test, /team Beta badge expectation, search fixture dependency. В том же CI Shell failure приводил к skipped R4/R4b/R5; UI Audit push-only step был недостижим при отсутствии push trigger; feature push мог дублировать PR run. Эти сведения — только baseline history, не current truth. Перепроверь актуальные PR metadata, SHA, jobs и logs.

## Обязательные материалы

- `docs/coordination/agent-prompts/DESIGN-REMEDIATION-PROGRAM-120-STAGES-20261227.md`
- `docs/coordination/agent-prompts/DESIGN-PR137-UI-CI-PATCH-PACKAGE-20261227.md`
- `docs/coordination/handoffs/inbox/DESIGN-PR137-EXECUTION-READY-PLAN-20261227.md`
- Все более новые DESIGN handoffs и owner decisions в Coordination.
- Live PR #137, PR #136 если затрагивает зависимости, workflow files, Actions runs/jobs/logs/artifacts, branch protection/rulesets evidence.
- UI/owner/architecture docs и актуальные package scripts/test configs.

## Полномочия и ограничения

Разрешены read-only аудит, UI/UX/accessibility review, test/CI design, root-cause analysis, exact patch proposals и документация в Coordination. **Без отдельного письменного approval владельца запрещены:** изменения product/UI source, tests, package scripts, workflows, branches, PR metadata/diff, rulesets/settings, запуск/перезапуск CI, merge, close и deploy. Не переписывать историю, не force-push, не удалять commits, не ослаблять assertions, не скрывать skipped jobs, не использовать blind `always()`, не подменять отсутствие job зелёным статусом. Каждый факт маркировать exact SHA, run/job, file:line и evidence. NOT RUN / UNKNOWN / BLOCKED не равно PASS. Не расширять UI-002 до общего redesign.

## 144 обязательных этапа

### Блок 1 — Live baseline и forensic integrity

Этап 001: получить live `main` SHA, `Coordination` HEAD и время проверки.  
Этап 002: получить live PR #137 state, draft, mergeable, head/base branch и SHA.  
Этап 003: получить актуальный PR diff, changed files, additions/deletions и merge-base.  
Этап 004: получить commit list PR #137 и классифицировать каждый commit по содержимому.  
Этап 005: проверить PR #136 и связанные изменения, если они влияют на UI/CI baseline.  
Этап 006: проверить все новые DESIGN handoffs после предыдущего execution-ready plan.  
Этап 007: сверить старые handoffs с текущими refs и пометить stale statements.  
Этап 008: получить Actions runs строго для текущего PR head SHA и текущего main.  
Этап 009: получить job-level conclusions, skipped steps, annotations и raw logs.  
Этап 010: проверить доступность screenshots, traces, browser reports и artifact retention.  
Этап 011: зафиксировать branch protection/rulesets доступность и ограничения чтения.  
Этап 012: создать forensic ledger с полями status, evidence, SHA, blocker, next action.

### Блок 2 — PR scope, history и UI-002 contract

Этап 013: классифицировать каждый changed file как UI-002, Shell E2E, CI, unrelated или mixed.  
Этап 014: построить commit-to-file-to-scope provenance map.  
Этап 015: установить, какие commits содержат полезную работу, которую нельзя потерять при cleanup.  
Этап 016: определить, является ли текущий PR diff уже очищенным или содержит посторонние изменения.  
Этап 017: проверить соответствие PR title/body фактическому diff и current head.  
Этап 018: проверить наличие конфликтов и актуальность merge-base без изменения ветки.  
Этап 019: определить минимальный целевой UI-002 file scope на основании реального design intent.  
Этап 020: проверить, не попали ли backend, API, auth, DB, routing или CI changes в UI-002 scope.  
Этап 021: проверить, что UI-002 не смешан с UI-003, Shell maintenance и unrelated redesign.  
Этап 022: сформулировать UI-002 user-visible behavior и accessibility contract.  
Этап 023: проверить skip-link markup, accessible name и target semantics.  
Этап 024: проверить initial hidden/offscreen state и keyboard-focus reveal state.  
Этап 025: проверить target `main#main` existence, uniqueness и focusability.  
Этап 026: подготовить preservation plan для существующей PR history без rebase/reset/force-push.

### Блок 3 — UI-002 keyboard acceptance

Этап 027: проверить первый Tab после загрузки страницы и точную последовательность focus.  
Этап 028: проверить, что skip link появляется при keyboard focus и не мешает pointer users.  
Этап 029: проверить Shift+Tab reverse navigation и возврат focus.  
Этап 030: проверить Enter activation и переход к main content.  
Этап 031: проверить фактическое перемещение DOM focus на target, а не только scroll.  
Этап 032: проверить повторный Tab после activation и отсутствие focus trap.  
Этап 033: проверить поведение после route navigation и page reload.  
Этап 034: проверить focus visibility при sticky header и overlays.  
Этап 035: проверить computed style, outline/box-shadow, толщину и контраст focus ring.  
Этап 036: проверить, что focus indicator не обрезается overflow/clip containers.  
Этап 037: проверить отсутствие duplicate IDs и invalid anchor targets.  
Этап 038: проверить automated assertions against current source and current browser config.  
Этап 039: сравнить текущую матрицу с историческими 48/48 assertions и объяснить расхождения.  
Этап 040: определить exact acceptance threshold и обязательные evidence artifacts.

### Блок 4 — Accessibility, semantics и assistive technology

Этап 041: проверить landmarks: header, navigation, main, complementary и footer.  
Этап 042: проверить heading hierarchy и отсутствие пропущенных уровней без причины.  
Этап 043: проверить accessible names для интерактивных controls.  
Этап 044: проверить keyboard operability всех элементов UI-002 path.  
Этап 045: проверить visible focus для links, buttons, inputs и custom controls в scope.  
Этап 046: проверить contrast текста, focus indicators и interactive states.  
Этап 047: проверить zoom 200% и reflow без потери основного функционала.  
Этап 048: проверить текстовые альтернативы и decorative image semantics в затронутом UI.  
Этап 049: проверить aria usage на корректность и отсутствие redundant roles.  
Этап 050: определить screen-reader smoke path для NVDA/VoiceOver только если доступна среда.  
Этап 051: записать ожидаемые announcements и фактически услышанные результаты отдельно.  
Этап 052: подготовить manual keyboard checklist и reviewer sign-off template.

### Блок 5 — Responsive, themes, motion и browser coverage

Этап 053: проверить viewport 375×800, 768×900 и 1440×900 либо обосновать актуальную матрицу.  
Этап 054: проверить промежуточные breakpoints и отсутствие горизонтального overflow.  
Этап 055: проверить light theme focus visibility.  
Этап 056: проверить dark theme focus visibility.  
Этап 057: проверить high-contrast/forced-colors поведение, если поддерживается target browsers.  
Этап 058: проверить prefers-reduced-motion reduce и no-preference.  
Этап 059: убедиться, что reduced motion не отключает focus visibility или functional transition.  
Этап 060: проверить browser projects из актуального Playwright config.  
Этап 061: не приписывать coverage браузерам, которые не запускались.  
Этап 062: отделить browser automation evidence от manual review и screenshots.  
Этап 063: проверить test matrix reproducibility и стабильность размеров viewport.  
Этап 064: оформить coverage gaps и ограничения окружения.

### Блок 6 — Shell E2E root cause: font, /team, search

Этап 065: получить raw logs трёх Shell failures на exact current SHA.  
Этап 066: сопоставить каждую ошибку с test source line, runtime route и fixture.  
Этап 067: для font test проверить фактическую загрузку Cyrillic glyph subset.  
Этап 068: проверить, что sample string содержит кириллические символы соответствующего subset.  
Этап 069: проверить `document.fonts.check`, computed font family/weight/style и load state.  
Этап 070: проверить font asset network response и unicode-range selection.  
Этап 071: классифицировать font issue как test-method defect или доказанный product defect.  
Этап 072: для /team получить источник BETA_SECTION_IDS и текущий feature registry.  
Этап 073: сопоставить /team product contract, unit tests и e2e expectation.  
Этап 074: установить, ожидается ли отсутствие Beta badge по текущему product config.  
Этап 075: запретить добавление badge исключительно ради прохождения устаревшего теста.  
Этап 076: для search проверить чистое CI состояние, индекс, seed и test-created data.  
Этап 077: установить, создаёт ли тест собственный уникальный search fixture до поиска.  
Этап 078: спроектировать deterministic fixture, уникальный ключ и явную готовность индекса.  
Этап 079: спроектировать cleanup fixture даже при timeout/assertion failure.  
Этап 080: добавить в proposal проверки empty-index state и отсутствие demo seed dependency.

### Блок 7 — Test architecture, isolation и reliability

Этап 081: инвентаризировать e2e scripts и их фактические package.json entrypoints.  
Этап 082: определить изолированный UI-002 test script без запуска всего legacy Shell suite.  
Этап 083: определить точный перенос UI-002 assertions из shell suite без потери coverage.  
Этап 084: составить map всех unrelated Shell assertions, которые обязаны остаться.  
Этап 085: проверить browser context isolation между тестами.  
Этап 086: проверить test data isolation и отсутствие зависимости от локальных/demo records.  
Этап 087: проверить deterministic waits вместо arbitrary sleeps.  
Этап 088: проверить timeout budgets и retry policy без маскировки нестабильности.  
Этап 089: проверить cleanup при обычном завершении, assertion failure и browser crash.  
Этап 090: проверить отсутствие cross-test state leakage и shared mutable fixtures.  
Этап 091: проверить screenshot/trace naming convention с commit SHA и test name.  
Этап 092: подготовить test architecture proposal с exact files, commands и acceptance criteria.

### Блок 8 — CI workflow inventory и trigger topology

Этап 093: инвентаризировать все workflow YAML, reusable workflows и composite actions.  
Этап 094: построить trigger matrix для pull_request, push, workflow_dispatch и path filters.  
Этап 095: проверить, запускается ли UI Audit на событиях, для которых в нём есть gated steps.  
Этап 096: проверить исторический push-only step и наличие соответствующего push trigger.  
Этап 097: определить duplicate feature push + PR runs и стоимость/побочные эффекты.  
Этап 098: проверить path filters на риск пропустить UI или security relevant changes.  
Этап 099: проверить workflow permissions и least privilege для GITHUB_TOKEN.  
Этап 100: проверить actions pinning, third-party actions и supply-chain risks.  
Этап 101: проверить concurrency groups, cancel-in-progress и race conditions.  
Этап 102: проверить npm cache keys, lockfile consistency и deterministic install.  
Этап 103: определить стабильные job/check names для branch protection.  
Этап 104: подготовить trigger truth table и точный workflow patch proposal.

### Блок 9 — Независимость Security CI и UI CI

Этап 105: восстановить текущий job dependency DAG и step ordering.  
Этап 106: доказать, может ли Shell E2E failure пропускать Security R4/R4b/R5.  
Этап 107: спроектировать независимый security-e2e job.  
Этап 108: спроектировать отдельный ui-shell-e2e job.  
Этап 109: спроектировать отдельный ui-002-e2e job.  
Этап 110: отделить quality-and-tests и PostgreSQL matrix jobs от UI-only failures.  
Этап 111: определить точные needs dependencies без ненужной success coupling.  
Этап 112: описать поведение при failed, skipped, cancelled, timed out и missing prerequisite.  
Этап 113: не использовать blind `always()`; доказать semantics каждого condition.  
Этап 114: обеспечить fail-closed при checkout/setup/provisioning failure.  
Этап 115: обеспечить Security job не может стать green при отсутствии обязательных suites.  
Этап 116: смоделировать Shell fail / Security pass и Security fail / Shell pass.  
Этап 117: смоделировать missing job, cancellation, runner failure и artifact upload failure.  
Этап 118: подготовить независимую acceptance matrix для UI и Security check conclusions.

### Блок 10 — Branch governance, required checks и release readiness

Этап 119: получить доступные branch protection и rulesets сведения для base branch.  
Этап 120: отметить endpoint permission gaps и не трактовать недоступность как отсутствие правил.  
Этап 121: установить список реально обязательных status checks, если он доступен.  
Этап 122: проверить, не остаются ли required checks pending/green при отсутствии job.  
Этап 123: проверить merge queue, stale approval и dismiss stale review policies, если доступны.  
Этап 124: подготовить owner/admin checklist для включения стабильных required checks.  
Этап 125: определить, какие checks advisory, а какие должны блокировать merge.  
Этап 126: подготовить release gate: exact head SHA, all required jobs executed, no unexplained skips.  
Этап 127: определить evidence retention для browser traces, screenshots, logs и test reports.  
Этап 128: проверить отсутствие secrets/PII в artifacts и CI output.  
Этап 129: подготовить rollback/triage playbook для workflow regressions.  
Этап 130: сформировать exact-head merge readiness verdict без выполнения merge.

### Блок 11 — Patch packages и staged delivery design

Этап 131: разделить предложения на W0 forensic, W1 UI-002 extraction, W2 CI independence.  
Этап 132: разделить Shell fixes на W3-A font, W3-B /team, W3-C search.  
Этап 133: выделить W4 trigger topology и W5 branch governance как самостоятельные пакеты.  
Этап 134: для каждого пакета перечислить exact files, symbols, expected diff и non-goals.  
Этап 135: для каждого пакета определить unit/e2e/CI acceptance и artifacts.  
Этап 136: для каждого пакета определить rollback path и failure stop conditions.  
Этап 137: указать порядок зависимостей и безопасный parallelism без конфликтующих writers.  
Этап 138: проверить, что UI-002 PR не содержит CI architecture changes после предполагаемой очистки.  
Этап 139: подготовить draft PR body, но только из verified final facts и без изменения PR.  
Этап 140: перечислить owner approvals по каждому типу изменения отдельно.

### Блок 12 — Final evidence handoff и owner decisions

Этап 141: свести статусы всех этапов 001–140 и не оставлять неразмеченных пунктов.  
Этап 142: подготовить executive summary: verified, failed, skipped, not run, blocked.  
Этап 143: подготовить exact-SHA PR forensic snapshot и changed-file scope verdict.  
Этап 144: подготовить итоговый handoff с evidence links, residual risks, patch packages и owner approval gates.

## Формат handoff

Сохрани один актуальный документ в `docs/coordination/handoffs/inbox/` с:
- baseline refs и timestamp;
- таблицей этапов 001–144: status, evidence, exact SHA, blocker, next action;
- PR scope/provenance map;
- UI-002 automated/manual accessibility evidence;
- browser/theme/viewport/reduced-motion coverage;
- трёх Shell root-cause dossiers;
- test isolation и fixture design;
- CI trigger matrix, dependency DAG и failure propagation truth table;
- branch governance / required checks evidence;
- staged patch packages, acceptance, rollback;
- owner approvals и final merge readiness verdict.

## Definition of Done

Работа завершена только при полном ledger 001–144, актуальных refs, воспроизводимых доказательствах и точных patch proposals. Исторические результаты не выдавать за текущие. Если CI не запускался, так и написать. Если screen reader/manual review недоступны, оставить NOT RUN. PR #137 не менять, ветки не переписывать, CI не запускать, merge/deploy не выполнять без отдельного письменного owner approval.
