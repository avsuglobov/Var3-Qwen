# Тестирование и качество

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
