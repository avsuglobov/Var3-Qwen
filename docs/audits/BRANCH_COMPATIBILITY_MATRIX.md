# BRANCH_COMPATIBILITY_MATRIX — матрица совместимости веток (2026-12-22)

**База сравнения:** `main` @ `16d9470c469659dd448224f1be9c0c83fc6aa685`. Метод: `git merge-base`, `git rev-list --left-right --count origin/main...origin/<branch>`, `git diff --name-only origin/main...origin/<branch>`, `git cherry origin/main origin/<branch>` (patch-id уровень: сколько фиксаций ветки ещё НЕ присутствует в main по содержанию). Машиночитаемая версия: `runs/2026-12-22-run-001/branch-results.csv`.

Условные обозначения: main* — коммитов только в main; br* — только в ветке; files — файлов в diff main...branch; patches — фиксаций ветки, отсутствующих в main (patch-id).

## A. UI / интеграция (11 веток)

| Ветка | merge-base | main* | br* | files | patches | Состояние |
|---|---|---|---|---|---|---|
| `main` | — | — | — | — | — | база 16d9470c |
| `integration/ui-fw-2026-12-20` (PR #119) | **16d9470c** | 0 | 36 | 43 | 34 | **актуальна main**, консолидирует UI-фиксы; основной кандидат на слияние UI-линии |
| `fix/ui-audit-harness-2026-12-21` (PR #120) | **16d9470c** | 0 | 123 | 46 | 118 | актуальна main; ремонт e2e-harness (аутентификация/axe-core) — перекрывает часть AUDIT-002/003; ТРЕБУЕТ runtime-верификации |
| `fix/ui-audit-server-lifecycle` | **16d9470c** | 0 | 13 | 9 | 13 | актуальна main; жизненный цикл audit-сервера |
| `ui/mobile-touch-polish` (PR #124, draft) | **16d9470c** | 0 | 13 | 9 | 13 | актуальна main; mobile touch targets |
| `ci/ui-only-design-branches` (PR #106) | 8cd31903 | 212 | 95 | 69 | 83 | устарела на 212 коммитов |
| `fix/ui-1-3-auth-dialogs-tasks` (PR #114) | a340aaa2 | 211 | 8 | 10 | 7 | устарела; фиксации НЕ в main |
| `fix/ui-crm-filter-empty-state` (PR #108) | 8cd31903 | 212 | 4 | 4 | 4 | устарела; НЕ в main |
| `fix/ui-dialog-filter-selection` (PR #111) | 8cd31903 | 212 | 39 | 18 | 39 | устарела; НЕ в main |
| `fix/ui-invoice-kpi-count` (PR #110) | 8cd31903 | 212 | 2 | 2 | 2 | устарела; НЕ в main |
| `fix/ui-kpi-workspace-switcher` (PR #107) | 8cd31903 | 212 | 8 | 4 | 6 | устарела; НЕ в main |
| `fix/ui-manager-conversation-kpi` (PR #109) | 8cd31903 | 212 | 3 | 3 | 3 | устарела; НЕ в main |
| `release/verified-ui-fixes-2026-12-20` | 8cd31903 | 212 | 1 | 15 | **0** | **все фиксации уже в main** (patch-id) — историческая ветка |

**Вывод по A:** содержательные UI-фиксы в main НЕ попали — они живут в открытых draft-PR; при этом актуальный консолидатор (PR #119) и harness-ремонт (PR #120) базируются на текущем main. Одиночные fix-ветки 2026-12-20 — кандидаты на архивацию после подтверждения покрытия PR #119.

## B. SaaS / арендаторы (3 ветки)

| Ветка | merge-base | main* | br* | files | patches | Состояние |
|---|---|---|---|---|---|---|
| `architecture/w2-1-1d-e-f06-f02-implementation` | **2d0ca54 = HEAD** | 49 | 0 | 0 | 0 | **полностью в main** |
| `saas/product-foundation` (PR #122, base=architecture-ветка) | bebc2743 | 76 | 14 | 7 | 14 | tenant-контракт: `requireTenantContext`, UUID-валидация, `web/lib/server/tenant/membership.ts`, 221 строка тестов; конфликтов файлов с main нет; runtime не проверялся |
| `saas/w3-1-tenant-control-plane` (PR #123, base=main@42dfb290) | 42dfb290 | 20 | 96 | 128 | 95 | tenant mapping analyzer + safety contract + 98 API-маршрутов; main ушёл на 20 коммитов вперёд; runtime не проверялся |

**Вывод по B:** направление согласуется с найденным в main (ALS-контекст, membership); PF-контракт закрывает статическую часть AUDIT-006 (UUID-валидация контекста). Порядок внедрения: PF (контракт) → W3.1 (control plane) с обязательным runtime-циклом изоляции на обоих драйверах.

## C. Backend / security / транзакционное ядро (10 веток)

| Ветка | merge-base | main* | br* | files | patches | Состояние |
|---|---|---|---|---|---|---|
| `implementation/w2-1-1b-provisioning-tool` | 6a390a94 | 215 | 0 | 0 | 0 | **полностью в main** |
| `implementation/w2-1-1b-provisioning-tooling` | 6a390a94 | 215 | 91 | 4 | 90 | устарела |
| `implementation/w2-1-1b-tool` | 6a390a94 | 215 | 43 | 4 | 42 | устарела |
| `implementation/w2-1-1c-tac-keyring-backend` | ac245aa8 | 214 | 29 | 7 | 28 | устарела; TAC-бэкенд в main присутствует (v1.5.1-контур) |
| `implementation/w2-1-1d-e-vps-f02-f06` | ac245aa8 | 214 | 39 | 15 | 30 | устарела |
| `audit/transactional-core-v1.3` | 13a13dcd | 635 | 1 | 11 | 1 | публикации аудита v1.3 |
| `audit/transactional-core-v1.4` | 13a13dcd | 635 | 2 | 26 | 2 | публикации v1.4 |
| `audit/transactional-core-v1.5` | **нет** | 918 | 1 | 0 | 1 | **несвязанная история** (orphan-root); 0 файлов diff |
| `audit/transactional-core-v1.5.1` | 13a13dcd | 635 | 3 | 53 | 3 | публикации v1.5.1 (REVIEW_FINDINGS, SECURITY_RLS_MATRIX, THREAT_MODEL, результаты 16/17) |
| `security/ofq1-f08-repeatable-read` | 9f166a5c | 216 | 2 | 2 | 2 | фикс snapshot-согласованности OFQ-1 preflight (repeatable-read) + тест |

## Дополнительные ветки (обнаружены при инвентаризации, вне исходного списка 24)

| Ветка | merge-base | main* | br* | files | patches | Категория |
|---|---|---|---|---|---|---|
| `audit/block-a-independent-security-audit-publication` | bebc2743 | 76 | 20 | 24 | 18 | публикация Block A аудита |
| `docs/ofq1-b08-3-provenance-reconciliation` | 6a390a94 | 215 | 4 | 4 | 4 | docs |
| `docs/ofq2-timeout-contract` | 6a390a94 | 215 | 5 | 3 | 5 | docs |
| `docs/w2-1-1b-d12-owner-authorization` | 6a390a94 | 215 | 1 | 1 | 1 | docs |
| `docs/w2-1-1b-od05-d11-spec` | 6a390a94 | 215 | 6 | 2 | 6 | docs |
| `docs/w2-doc01-reconciliation-2026-12-20` | 6a390a94 | 215 | 1 | 7 | 1 | docs |
| `hotfix/prefs-gc-p0` | 5de4dca6 | 646 | 1 | 2 | 1 | старый хотфикс (2026-12-14) |
| `audit/comprehensive-runtime-verification-2026-12-22` | 16d9470c | 0 | (растёт) | — | — | ветка текущего аудита |

## Открытые PR (12, все draft)

| PR | head → base | Актуальность head к base |
|---|---|---|
| #124 | ui/mobile-touch-polish → main | 0 позади — актуален |
| #123 | saas/w3-1-tenant-control-plane → main | 20 позади |
| #122 | saas/product-foundation → architecture/… | base полностью в main; к main — 76 позади |
| #120 | fix/ui-audit-harness-2026-12-21 → main | 0 позади — актуален |
| #119 | integration/ui-fw-2026-12-20 → main | 0 позади — актуален |
| #114, #111, #110, #109, #108, #107 | fix/ui-* → main | 211–212 позади |
| #106 | ci/ui-only-design-branches → main | 212 позади |

## Отметки по специальным требованиям задания

1. **`saas/product-foundation`** — проверен по фактической базовой архитектурной ветке (PR base = architecture/w2-1-1d-e-f06-f02-implementation; она полностью в main, поэтому совместимость оценена и к main).
2. **`saas/w3-1-tenant-control-plane`** — вопрос «Tenant Resolver в runtime-пути авторизации»: в ветке присутствуют `tenant-context.ts`, `tenant-control-plane.ts`, `tenant-context-store.ts`, правки `auth.ts`/`api-keys.ts`/`secrets.ts` и тесты `tenant-authorization-guard.test.ts` — интеграция заявлена; runtime-верификация НЕ выполнена (NOT ASSESSED).
3. **`integration/ui-fw-2026-12-20`** — сравнение с одиночными fix-ветками: консолидатор актуален main и содержит 34 фиксации, отсутствующие в main; одиночные ветки неактуальны (211–212 позади).

## Current branch-ref reconciliation — 2026-12-23

Эта матрица остаётся историческим patch-id сравнением относительно `main@16d9470c` на 2026-12-22; её численные ahead/behind нельзя использовать как текущие.

Текущая проверка GitHub branch refs вернула две активные ветки: `main` и `saas/w4-product-foundation`. PR #123 (`saas/w3-1-tenant-control-plane`) merged; PR #124 (`ui/mobile-touch-polish`) merged; PR #125 и #128 — docs-only merged; PR #126 — dependency merged. PR #119/#120/#122 закрыты без merge. Единственная открытая feature-ветка — PR #127 / `saas/w4-product-foundation`, HEAD `51502aac2ab541d8d9f42b04ea1a25584f87d319`, compare с main `d2580c7`: 267 ahead / 85 behind, diverged; checks queued на момент сверки.

Не переписывать исходные таблицы run-001: они документируют снимок 22 декабря. Текущий список активных refs см. `docs/owner/18-branches-register.md`; актуальные PR — `docs/owner/19-pull-requests-register.md`.
