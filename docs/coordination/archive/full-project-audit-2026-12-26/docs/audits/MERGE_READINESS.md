# MERGE_READINESS — решения о готовности к слиянию

> **Актуализация 2026-12-27 (run-003, main @ a3126226 — SHA актуален и на момент публикации, 2026-12-27T06:27Z; промежуточный возврат к 338685f2 не влиял: web/ идентичен):**
> - **Текущий `main` как продукт-релиз: NOT READY — переподтверждено run-003** — критический дефект AUDIT-008 переподтверждён полной матрицей 12 сценариев на актуальном SHA (cross-tenant read 200 / overwrite 200 / delete 204; все данные в `workspace_kv(default,'aiws-db-v2')`) + High-дефекты 009/010/011/002. Техническая целостность репозитория (сборка/типы/CI) — в порядке; блокирующим является runtime-состояние мультитенантного контура.
> - **PR #136 (аудит, ветка `audit/full-project-main-audit-2026-12-26`, дополнен run-003): READY** — изменения только в `docs/audits/`; история прогонов не перезаписывается (run-002 не искажён; корректива e2e-статистики вынесена отдельным документом run-003); код/тесты/CI/инфраструктура не затронуты. Merge — решение владельца.
> - Актуализация 2026-12-26 (run-002) ниже — историческая (её позиция «PR аудита READY» подтверждена run-003).

> **Актуализация 2026-12-26 (run-002, main @ 338685f):**
> - **Текущий `main` как продукт-релиз: NOT READY** — критический дефект AUDIT-008 (runtime-пробой межтенантной изоляции данных) + High-дефекты 009/010/011/002. Техническая целостность репозитория (сборка/типы/CI) — в порядке; блокирующим является именно runtime-состояние мультитенантного контура.
> - **Открытых PR в main нет** (последние слияния: #131/#132 UI→CORE-main 2026-12-26, #127 W-4, #125 публикация run-001). Прежние READY WITH CONDITIONS-ветки из таблицы 2026-12-22 интегрированы либо заархивированы (archive/2026-12-26/*); таблица ниже сохранена как исторический срез run-001.
> - **PR настоящего аудита (ветка `audit/full-project-main-audit-2026-12-26`): READY** — материалы только в `docs/audits/`, история не перезаписывается, код/тесты/инфраструктура не затронуты; merge — решение владельца.
> - Техническая готовность main ≠ готовность отдельной ветки: не оцениваемых сейчас содержательных веток нет.

# Исторический срез run-001 (2026-12-22)

Шкала: **READY** (можно сливать) · **READY WITH CONDITIONS** (можно после выполнения условий) · **NOT READY** (сливать нельзя сейчас) · **BLOCKED** (проверка невозможна) · **NOT ASSESSED** (не оценивалось в run-001). Слияние НЕ выполняет аудитор: решения и merge — за владельцем.

## Итоговая таблица

| Ветка / PR | Вердикт | Обоснование и условия |
|---|---|---|
| `integration/ui-fw-2026-12-20` (PR #119) | **READY WITH CONDITIONS** | актуален main (0 позади); 34 фиксации UI-починок вне main. Условия: (1) прогнать e2e-наборы против ветки (после ремонта harness — AUDIT-002/003); (2) подтвердить, что одиночные fix-ветки полностью покрыты консолидатором; (3) a11y-проверки |
| `fix/ui-audit-harness-2026-12-21` (PR #120) | **READY WITH CONDITIONS** | актуален main; чинит harness (auth/axe-core). Условия: runtime-прогон всех наборов на ветке; убедиться в совместимости с TAC-гейтом (AUDIT-002) |
| `fix/ui-audit-server-lifecycle` | **READY WITH CONDITIONS** | актуален main; 13 фиксаций; перекрытие с PR #120 проверить (файлы audit-сервера) |
| `ui/mobile-touch-polish` (PR #124, draft) | **READY WITH CONDITIONS** | актуален main; 9 файлов; условие — мобильные e2e/вьюпорт-проверки (в run-001 NOT RUN) |
| `security/ofq1-f08-repeatable-read` | **READY WITH CONDITIONS** | 2 файла (infra/txcore + тест); условие — прогон txcore-тестов с живой PostgreSQL (в run-001 BLOCKED) |
| `saas/product-foundation` (PR #122) | **READY WITH CONDITIONS** | tenant-контракт корректен и закрывает статическую часть AUDIT-006; конфликтов файлов нет; тесты включены. Условия: (1) runtime-цикл изоляции (скрипт run-001) на ветке; (2) решение владельца о базе (PR base=architecture-ветка, но она уже в main — перебазировать PR на main); (3) миграционный план для существующих сессий (tenantId в ALS) |
| `saas/w3-1-tenant-control-plane` (PR #123, historical) | **MERGED** (see current reconciliation below) | 128 файлов / 95 фиксаций, main ушёл на 20 коммитов; runtime-верификация не выполнялась; конфликт с эволюцией auth/api-keys/secrets в main не оценён. Условия перехода в READY: rebase на текущий main + полный runtime-аудит изоляции + авторизация tenant-resolver во всех 98 маршрутах |
| `audit/transactional-core-v1.3` | **READY WITH CONDITIONS** | только документация/артефакты аудита; условие — решение владельца о публикации (v1.5.1 новее) |
| `audit/transactional-core-v1.4` | **READY WITH CONDITIONS** | как выше; предпочтительна консолидация в v1.5.1 |
| `audit/transactional-core-v1.5` | **BLOCKED** | несвязанная git-история (orphan root) — слияние обычным merge невозможно; требуется решение: rebase-перенос или импорт файлов |
| `audit/transactional-core-v1.5.1` | **READY WITH CONDITIONS** | 53 файла публикаций аудита (без кода); условие — решение владельца о публикации + SHA256SUMS-проверка при переносе |
| `audit/block-a-independent-security-audit-publication` | **READY WITH CONDITIONS** | 24 файла публикаций; 18 фиксаций вне main; docs-only |
| `docs/ofq1-b08-3-provenance-reconciliation` | **READY WITH CONDITIONS** | docs-only (4 файла); прогон через PR-ревью владельца |
| `docs/ofq2-timeout-contract` | **READY WITH CONDITIONS** | docs-only (3 файла) |
| `docs/w2-1-1b-d12-owner-authorization` | **READY WITH CONDITIONS** | docs-only (1 файл) |
| `docs/w2-1-1b-od05-d11-spec` | **READY WITH CONDITIONS** | docs-only (2 файла) |
| `docs/w2-doc01-reconciliation-2026-12-20` | **READY WITH CONDITIONS** | docs-only (7 файлов) |
| `hotfix/prefs-gc-p0` | **NOT ASSESSED** | 646 коммитов позади; нужно проверить, не утрачен ли фикс (prefs GC) в main — отдельная мини-задача |
| `architecture/w2-1-1d-e-f06-f02-implementation` | **READY (уже в main)** | 0 фиксаций вне main; ветку можно архивировать |
| `implementation/w2-1-1b-provisioning-tool` | **READY (уже в main)** | 0 фиксаций вне main |
| `implementation/w2-1-1b-provisioning-tooling` | **NOT READY (устарела)** | 90 фиксаций вне main, 215 позади; сверить с содержимым main — вероятно, работа переосуществлена в main иначе |
| `implementation/w2-1-1b-tool` | **NOT READY (устарела)** | 42 фиксации вне main, 215 позади; аналогично |
| `implementation/w2-1-1c-tac-keyring-backend` | **NOT READY (устарела)** | 28 фиксаций вне main; TAC-бэкенд в main уже присутствует в актуальной форме (instrumentation/keys.ts); ветка — историческая |
| `implementation/w2-1-1d-e-vps-f02-f06` | **NOT READY (устарела)** | 30 фиксаций вне main, 214 позади |
| `ci/ui-only-design-branches` (PR #106) | **NOT READY (устарела)** | 212 позади, 83 фиксации вне main; перекрывается PR #119/#106-концепцией; решить: ребейз или архив |
| `fix/ui-1-3-auth-dialogs-tasks` (PR #114) | **NOT READY (устарела)** | 211 позади; 7 фиксаций вне main; проверить покрытие PR #119, затем архив |
| `fix/ui-crm-filter-empty-state` (PR #108) | **NOT READY (устарела)** | 4 фиксации вне main; покрытие PR #119 |
| `fix/ui-dialog-filter-selection` (PR #111) | **NOT READY (устарела)** | 39 фиксаций вне main; покрытие PR #119 |
| `fix/ui-invoice-kpi-count` (PR #110) | **NOT READY (устарела)** | 2 фиксации вне main; покрытие PR #119 |
| `fix/ui-kpi-workspace-switcher` (PR #107) | **NOT READY (устарела)** | 6 фиксаций вне main; покрытие PR #119 |
| `fix/ui-manager-conversation-kpi` (PR #109) | **NOT READY (устарела)** | 3 фиксации вне main; покрытие PR #119 |
| `release/verified-ui-fixes-2026-12-20` | **READY (уже в main)** | 0 фиксаций вне main (patch-id) — архивировать |
| `main` | **READY WITH CONDITIONS как релизная база** | ядро стабильно (typecheck/build/1234 юнитов/ядро e2e), НО: AUDIT-001…007 не устранены; e2e-контур требует ремонта; до устранения AUDIT-002 деплой по документации невозможен |

## Рекомендуемый порядок действий владельцу

1. Устранить AUDIT-002 (документация TAC + harness) и AUDIT-007 — разблокирует e2e-контур.
2. Смержить PR #120 (harness) → прогнать полный e2e-контур в CI.
3. Устранить AUDIT-001 (toPublic) + юнит-тест.
4. Смержить PR #119 (UI-консолидатор) после e2e; заархивировать покрытые одиночные fix-ветки.
5. Реализовать AUDIT-005/006 (fail-closed default-контекст, warm-up membership-кэша) или принять осознанный риск документированно.
6. PR #122: перебазировать на main, runtime-изоляция, merge; затем PR #123 после его rebase.
7. txcore/security/ofq1 — прогнать на живой PostgreSQL, merge.
8. Docs-публикации (audit/transactional-core-*, audit/block-a, docs/*) — консолидированная публикация одним решением владельца.

## Current merge-state reconciliation — 2026-12-23

Run-001 merge-readiness является историческим вердиктом для snapshot 2026-12-22. Фактические последующие GitHub outcomes:
- PR #123 W-3.1 — **MERGED** в main (`f3fb58b`); прежний NOT READY больше не является текущим статусом PR. Это не отменяет открытые эксплуатационные/owner-mapping gaps.
- PR #124 mobile touch polish — **MERGED** (`a16b573`).
- PR #125 runtime audit publication — **MERGED docs-only** (`4bc84e9`); findings не исправлены самим фактом публикации.
- PR #126 parse5/jsdom — **MERGED** (`60ac907`).
- PR #128 Block A audit publication — **MERGED docs-only** (`6ed3394`).
- PR #119/#120/#122 — закрыты без merge.
- PR #127 W-4 — единственный открытый Draft; 267 ahead / 85 behind main, checks queued; текущая merge readiness не подтверждена.

Эти исходы заменяют текущую трактовку статусов соответствующих PR, но не переписывают исторические результаты run-001.
