# Тестирование и качество

## Актуальный GitHub verification snapshot — 2026-12-26 21:32 UTC+07

| SHA / область | Проверка | Результат |
|---|---|---|
| main bdf5fdc2 | [CI #51961370129](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51961370129) | SUCCESS, 4/4 jobs: quality/tests + production build; security E2E R4/R4b/R5; entitlement projection PG16; entitlement projection PG17 |
| merged code tree ee76655f | [CI #51954945832](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51954945832) | SUCCESS, 4/4 jobs на финальном CORE+UI merge SHA |
| W-4 final pre-merge f841bed6 | [#51952256497](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51952256497), [#51952256487](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51952256487) | SUCCESS; TC/TX, outbox/projection и PG16/PG17 matrix |
| CORE merge | [#51954522331](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51954522331) | SUCCESS, 4/4 |
| Provisioning | [#51954522318](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51954522318) | SUCCESS, 5/5 |
| UI integration PR | [#51954920509](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51954920509) | SUCCESS, 4/4 |
| UI audit capture | [#51954920422](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51954920422) | SUCCESS только для P1 audit capture; post-processing полного прогона skipped. Не считать полным UI audit. |

### Сквозная приёмка
docs/audits/CORE_UI_ACCEPTANCE_PLAN_20261226.md содержит 53 сценария APP/AUTH/FLOW/TEN/LIFE/PLAN/AI/SEC/REL. Все 53 строки матрицы имеют статус NOT RUN. Следовательно, нет доказательства полного authenticated browser journey, межtenant isolation через UI/API, полного Tenant lifecycle, tariff/AI metering или crash/recovery acceptance.

Точные test counts для текущего run #51961370129 в полученных job summaries не раскрыты; не переносить сюда числа из более раннего SHA. Глобальный Actions feed не инвентаризирован полностью; проверены точные relevant runs выше.

Task branches core/STORAGE-001 и design/UI-BASELINE-001 не имеют собственных workflow runs.


## GitHub verification snapshot — 2026-12-26 21:23 UTC+07

| SHA / область | Проверка | Результат |
|---|---|---|
| main ddabd940 | [CI #51959933992](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51959933992) | SUCCESS, 4/4 jobs: quality/tests, W-4 entitlement projection PG16, PG17, security E2E R4/R4b/R5 |
| main quality job | job [160650653339](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51959933992/job/160650653339) | 134 test files passed / 5 skipped; 1 499 tests passed / 30 skipped |
| Workspace selection | тот же quality job | tests/workspace-selection.test.ts: 4/4 passed |
| TC-0201..TC-0205 validator | тот же quality job | 7 synthetic validator tests passed; это не подтверждение получения/приёмки реального Data Owner package |
| CORE/W-4 pre-merge | [#51952256497](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51952256497), [#51952256487](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51952256487) | disposable outbox/projection и TC/TX checks PG16/PG17 — SUCCESS |
| CORE merge | [#51954522331](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51954522331), [#51954522318](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51954522318) | merge CI 4/4; provisioning matrix 5/5 |
| UI integration | [#51954920509](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51954920509), [#51954945832](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51954945832) | integration CI 4/4; final main merge CI 4/4 |
| UI P1 audit | [#51954920422](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51954920422) | P1 audit capture SUCCESS; это не полный p1a–p5 UI audit |

### Пропущенные тесты

В main quality job пропущено 30 tests в 5 integration suites:
- txcore-postgres.integration.test.ts — 15;
- saas-foundation-postgres.integration.test.ts — 8;
- saas-commercial-runtime-postgres.integration.test.ts — 3;
- tenant-lifecycle-postgres.integration.test.ts — 3;
- saas-ai-credit-runtime-postgres.integration.test.ts — 1.

Отдельные W-4 outbox/projection PG16/17 jobs прошли, но это не превращает все пропущенные suites в PASS.

### Что остаётся NOT RUN / не доказано

- Полный UI audit p1a–p5 на точном merged main SHA.
- Combined authenticated APP/AUTH/FLOW/TEN/LIFE/PLAN/AI/SEC/REL acceptance из CORE_UI_ACCEPTANCE_PLAN_20261226.md.
- Физическое мобильное устройство, VoiceOver/NVDA и ручная визуальная приёмка.
- Multi-process Storage/Session, crash/restart и конкурентная durability acceptance.
- Реальные Tenant→TC mapping и production/shared-environment migration.

Global Actions feed целиком не инвентаризировался; проверены точные relevant HEAD/merge runs. CI PASS не равен commercial или operational acceptance.


## Виды проверок
- функциональные — отдельные функции работают правильно;
- интеграционные — компоненты правильно взаимодействуют;
- безопасность — нельзя обойти права или получить чужие данные;
- нагрузочные — система выдерживает ожидаемое число запросов;
- биллинговые — лимиты и суммы рассчитаны корректно;
- регрессионные — новые изменения не сломали старые функции.

## Правила отчёта
Фиксировать commit SHA, окружение, команды/сценарии, число успешных и проваленных тестов, пропуски, ошибки и артефакты CI.

## Что не считать доказательством
Успешная сборка не доказывает корректность биллинга. Mock-тест не доказывает работу с реальным провайдером. Успешный CI не заменяет нагрузочные и эксплуатационные испытания.

## Приёмка
Критерии задаются до реализации. Проваленные или пропущенные критические проверки нельзя скрывать за общим статусом «успешно».


---

## GitHub verification snapshot — 2026-12-25 14:55 UTC

| Направление | SHA | Проверка | Результат |
|---|---|---|---|
| main | `ec7b16fe` | [CI #51606619849](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51606619849) | SUCCESS на docs-only HEAD; application-code snapshot остаётся `5adcc709` |
| W-4 | `a4c9abb` | [CI #51802685673](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685673) | FAILURE: outbox/projection PG16 и PG17 — 7/7 tests ERROR; quality tests и security E2E SUCCESS |
| W-4 | `a4c9abb` | [W-0.1 migrations #51802685756](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685756) | SUCCESS, PG16/PG17 |
| W-4 | `a4c9abb` | [TC/TX acceptance #51802685670](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685670) | SUCCESS, PG16/PG17 |
| W-4 | `a4c9abb` | [Provisioning tool matrix #51802685838](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685838) | SUCCESS, PG16/PG17 |
| W-4 | `a4c9abb` | [Provisioning adapter matrix #51802685685](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685685) | SUCCESS, PG16/PG17 |
| W-4 | `a4c9abb` | [Transactional Core security drift #51802685808](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685808) | SUCCESS |
| UI-frontend | code SHA `5050e45` | [Full UI audit #51763294988](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51763294988) | SUCCESS: build, P1a–P5, axe WCAG 2.1 A/AA — 0 findings on 18 routes × 2 themes; keyboard/dialog/menu/mobile accessibility E2E PASS |

### Исторические причины failure
- SHA `19a1ff0`: SQL syntax error near `OR` at line 307; 0 tests ran.
- SHA `a4c9abb`: `psycopg.errors.AmbiguousColumn: aggregate_sequence`; `transition_subscription` query `SELECT status,aggregate_sequence,... FROM commercial.subscriptions`; 7 tests ERROR на PG16 и 7 на PG17.
- Исправление должно быть проверено на exact HEAD; прошлые зелёные W-0.1/TC-TX/provisioning checks не заменяют failed outbox suite.

### Границы доказательств
- UI audit PASS не закрывает отдельный Workspace selection unit test, физическое устройство, screen reader или backend lifecycle contract.
- Global Actions feed: 100 из 19 840 runs; это partial. Exact current HEAD workflows проверены отдельно.

## GitHub verification snapshot — 2026-12-25 15:03 UTC

| Направление | Exact SHA | Проверка | Результат |
|---|---|---|---|
| main | `201388c8d53b` | [CI #51803675949](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51803675949) | SUCCESS, 2/2 jobs: typecheck, lint, Vitest, color checks, AI eval dry-run, production build и security E2E. Это проверка текущего кода, но не новая продуктовая приёмка: application-code snapshot остаётся `5adcc709`. |
| W-4 | `a4c9abbcbac3` | [CI #51802685673](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685673) | FAILURE: outbox/projection PG16 и PG17 — по 7 errors; `AmbiguousColumn aggregate_sequence` в `transition_subscription`. Quality tests/production build и security E2E — SUCCESS. |
| W-4 | `a4c9abbcbac3` | [W-0.1 migrations #51802685756](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685756) | SUCCESS, PG16/PG17. |
| W-4 | `a4c9abbcbac3` | [TC/TX acceptance #51802685670](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685670) | SUCCESS, PG16/PG17. |
| W-4 | `a4c9abbcbac3` | [Provisioning tool matrix #51802685838](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685838), [adapter matrix #51802685685](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685685) | SUCCESS, PG16/PG17. |
| W-4 | `a4c9abbcbac3` | [Security drift #51802685808](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685808), OFQ-1/TAC contract runs | SUCCESS. |
| UI-frontend | `5050e45eab03` | [Full UI audit #51763294988](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51763294988) | SUCCESS: P1a–P5 и keyboard/dialog/menu/mobile accessibility E2E. Это не закрывает отдельный Workspace unit-test, физическое устройство, screen reader и backend lifecycle contract. |

На W-4 exact HEAD проверено 15 workflow runs: 13 success, 1 failure, 1 skipped. На UI-frontend просмотрено 11 branch runs; последний полный аудит успешен. Глобальный Actions feed: 100 из 19 859 runs — частичная выборка, поэтому он не называется полным реестром.


## Exact-HEAD test evidence — 2027-01-02 11:29 UTC+07

- Main parent application baseline `ef17be03`: CI #53157980508 SUCCESS. The subsequent owner-doc commits triggered new CI runs; the latest observed run on intermediate SHA `1a0498c` was pending/in progress and a later run on `4812ddc` was cancelled after another docs push. No PASS is claimed for the final owner-doc HEAD `985ee265` until its own CI result is available.
- CORE current HEAD `204f1f8`: W-4 #53248390898 queued; previous `c63ece3` W-4 #53248280305 failed.
- DESIGN current HEAD `c17c9f5`: no exact-HEAD UI audit; latest found audit #53238975163 failed on an older SHA.
- SECURITY current HEAD `d4e6dd8`: latest workflow batch was on previous SHA `11c84b4` and remained in progress at last observation; exact-HEAD acceptance not confirmed.

Test results must be tied to the exact commit SHA. A green run on a parent commit, an older branch head, a queued workflow or a workflow cancelled by a newer push is not a PASS for the current HEAD.


## Live exact-SHA verification — 2027-01-02 11:40 UTC+07

- Main `3ed1bcd36d3619601c1dc8b5a90883aa2021eff7`: CI [#53248865414](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248865414) SUCCESS.
- CORE `dcea9577ec2d49d3982f1b6910582364ce10efc0`: W-4 [#53249023366](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53249023366) FAILURE, both PG16 and PG17; failing step is the integrated TAC/TX/RLS/W-3/W-5 test execution.
- DESIGN `c17c9f59a91aff2d704e9498b5766a220b5f4adc`: full UI audit [#53248452116](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248452116) IN_PROGRESS on PG16 and PG17.
- SECURITY `d4e6dd8e1180fe3405cbe97efbc843bde514a8eb`: CI #53248406625, W-4 #53248406571, W-3.1 #53248406621, UI W-4 #53248406578 and drift #53248406565 SUCCESS; UI audit #53248406581 IN_PROGRESS.
- OPS, AI PLATFORM, COMMERCIAL: no task-specific Actions runs found.

The main CI pass validates the owner-doc commit only; it does not convert branch-only work into main or prove SaaS/production readiness. All results are bound to the exact SHA listed above.
