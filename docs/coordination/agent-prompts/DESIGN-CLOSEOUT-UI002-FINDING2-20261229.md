# DESIGN Agent — единая задача: UI-002 acceptance, безопасный Pay fixture и независимый review PR #167/#168

**Task ID:** DESIGN-CLOSEOUT-UI002-FINDING2-20261229  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Исполнитель:** один DESIGN AI agent; независимый review должен быть выполнен другим агентом/человеком и явно отделён от self-review.  
**Приоритет:** следующий DESIGN closeout.  
**Режим:** ограниченная проверка, тестовая инженерия и подготовка evidence; никаких merge/deploy.

## Обязательный стартовый шлюз

До любого анализа, планирования, редактирования или запуска проверок прочитай `MASTER_DEVELOPMENT_ROADMAP.md` и выполни `docs/coordination/AGENT_MANDATORY_GATE.md` в ветке `Coordination` целиком. Не начинай задачу до фиксации стартовой сверки и проверки blocker/approval. Если документ недоступен или требование невыполнимо — остановись со статусом BLOCKED.

Дополнительно полностью прочитай актуальные live Coordination документы: `LIVE_BRANCH_REGISTRY.md`, `BRANCH_SYNC_MATRIX.md`, `PROJECT_NEXT_STEPS.md`, `BLOCKERS.md`, `DECISIONS.md`, `WORKSTREAMS.md`, `HANDOFF_REGISTER.md`, `INTEGRATION_STATUS.md`, `INTEGRATION_CONTRACTS.md`, `BASELINE.md`, `MIGRATION_REGISTER.md`, назначенные owner decisions и последние DESIGN/CORE handoffs, относящиеся к этим PR. Проверяй refs через GitHub API, не полагайся на SHA из этого prompt.

## Стартовый snapshot (историческая точка, не разрешение перезаписать refs)

Последняя синхронизация координатора зафиксировала:
- `main@3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`
- `design/UI-002-clean-replacement-20261229@ce4f172d90d74f955b3f8e84a28e2bc25c1d9ae5`, PR #167 OPEN / DRAFT.
- `design/DESIGN-FINDING2-WS-PAY-20261229@8c2be66623c31c54ff3075c7c89d124cd6e64c09`, PR #168 OPEN / DRAFT.
- Старый `design/UI-002-skip-link-focus@d38407f3c8e03b5cfd3fcddfd318354b06c1244b`, PR #137 CLOSED / NOT MERGED; только read-only history.
- CORE ref был записан как `core/CORE-GHA-E2E-20261228@b9bb3fc4bb4977f8d129eb7f128c6593da64ade8`. **CORE не является target этой задачи. Не открывать его PR/файлы/Actions и не менять ветку, код, workflows или handoffs CORE.** Если обязательный документ требует посмотреть CORE evidence, используй только уже опубликованные handoffs как контекст и сообщи координатору о конфликте с этим запретом.

Если live refs отличаются, составь новый preflight и оцени влияние. Не обновляй автоматически базу, не делай rebase/merge и не меняй refs.

## Единая цель

Закрыть DESIGN acceptance gaps для двух действующих PR и подготовить независимую оценку:
1. выполнить dedicated UI-002 browser acceptance для PR #167;
2. разработать и доказать безопасный disposable UI fixture для публичного Pay browser journey PR #168, не запуская опасную fixture setup;
3. получить независимый review обоих PR на точных текущих SHA, с итоговой рекомендацией по каждому.

Все три workstreams входят в одну задачу и один итоговый handoff. Не создавать дополнительные продуктовые PR ради отчётности.

## Workstream A — UI-002 browser acceptance / PR #167

Цель: проверить только skip-link/focus visibility на exact live PR #167 head.

1. Проверить changed files и diff; подтвердить, что PR остаётся строго UI-002 и не получил новых workflow/backend/payment/WorkspaceSwitcher изменений.
2. Запустить существующий dedicated `cd web && npm run build && npm run e2e:shell` или актуальную documented equivalent команду, предварительно сверив scripts.
3. Зафиксировать точный commit SHA, версии Node/browser, команды, exit codes, test counts, screenshots/traces и artifact URLs.
4. Проверить first-Tab reveal, focus-visible ring, activation Enter, focus target `main#main`, forward/reverse Tab, light/dark, mobile/tablet/desktop, reduced motion — только те матрицы, которые реально поддерживаются тестом.
5. Если тест не запускается из-за среды, пометить BLOCKED/NOT RUN с конкретной причиной; не заменять его общим CI или security E2E.
6. Подготовить краткий manual keyboard acceptance script для Tab / Shift+Tab / Enter. Не заявлять, что ручная проверка выполнена агентом, если не было реального human-operated browser.
7. Проверить accessibility tree/axe автоматикой, если уже есть подходящая безопасная команда; автоматический результат не равен NVDA/VoiceOver/device acceptance.
8. Не менять UI-002 реализацию без воспроизводимого дефекта. Если требуется изменение кода, остановиться и передать координатору точный diff proposal; не расширять scope молча.

Acceptance: отдельный exact-head report с PASS/FAIL/BLOCKED/NOT RUN, артефактами и ограничениями. Даже при полном automated PASS ручная проверка остаётся отдельной.

## Workstream B — безопасный UI fixture и Pay browser acceptance / PR #168

Цель: устранить blocker SAFE-UI-FIXTURE проектированием безопасного изолированного fixture; не выполнять destructive setup в этой задаче.

1. Проверить актуальный Pay UI и существующие тестовые helpers на exact PR #168 head. Не менять backend/API/auth/DB schema/migrations/payment-provider behavior.
2. Исследовать все setup/cleanup SQL и shell entrypoints, в особенности `TRUNCATE ... CASCADE`, `TEST_DATABASE_URL`, `DATABASE_URL`, hostname/dbname checks, privileges и возможность подключения к shared DB.
3. До любого запуска потенциально destructive fixture-кода доказать fail-closed safety: независимая проверка disposable database identity, разрешённый локальный/CI service endpoint, allowlist test DB, отсутствие production/shared credentials, отдельная тестовая роль с минимальными правами и запрет на выполнение против произвольного DSN.
4. Если существующий harness допускает произвольный DSN, считать fixture UNSAFE. Не запускать его даже на предполагаемой CI DB, пока guard не проверен read-only и не получено отдельное письменное owner approval.
5. Подготовить safe fixture design: disposable PostgreSQL 16/17 service per job, synthetic Tenant/payment rows, deterministic synthetic token, isolated schema/database lifecycle, least-privilege role, unique run identity, cleanup only inside verified disposable target, automatic teardown.
6. Предложить тесты негативных конфигураций: production-like hostname, shared DB name, missing identity marker, arbitrary external DSN, missing allowlist, elevated role, cleanup against non-disposable target. Ожидаемый результат — отказ до первого destructive SQL statement.
7. Не использовать реальные payment tokens, customer data, provider calls, outbound email/webhooks, production/staging/shared DB.
8. Не выполнять `TRUNCATE`, `DROP`, `DELETE`, migrations или destructive fixture setup в рамках этого задания.
9. До запуска PG16/PG17 Pay browser acceptance получить отдельное явное owner approval на конкретную реализацию fixture и команды. Текущее разрешение на DESIGN scope само по себе не является разрешением на destructive fixture execution.
10. Если для безопасной реализации требуется правка тестового harness, представить координатору минимальный patch proposal и threat model. Не изменять код PR #168 без отдельного согласования координатора и проверки owner scope.
11. После отдельного approval провести реальный HTTP/browser journey на PG16 и PG17: no-requisites, valid synthetic token, invalid/expired token, claim/status behavior, clean browser context, no false claim that money was transferred. Не выдумывать несуществующие API states.
12. Секреты и synthetic token redacted из логов, screenshots, traces, filenames и handoff.

Acceptance для этого задания: безопасный fixture design + threat model + негативная матрица + explicit BLOCKED status для destructive/browser acceptance до отдельного approval. Не объявлять SAFE-UI-FIXTURE снятым только по наличию документа.

## Workstream C — независимый review PR #167 и #168

1. Получить независимого reviewer, который не делал соответствующую реализацию. Если отдельного reviewer нет — статус BLOCKED; self-review не выдавать за независимый.
2. Reviewer проверяет exact live head/base SHA, changed-file list, patch, owner scope, test evidence, security/privacy risks, accessibility gaps и отсутствие workflow/CORE contamination.
3. PR #167: проверить skip-link CSS behavior, тестовую полноту, focus target, возможные keyboard regressions и строгость scope.
4. PR #168: проверить WorkspaceSwitcher mount/permissions contract, Pay no-requisites decision logic, отсутствие изменения payment semantics, backend/auth/DB, корректность unit tests и shell guards.
5. Проверить, что CI/UI audit/CORE hosted E2E/migrations evidence относится к exact head SHA; старые run results не переносить.
6. Reviewer фиксирует findings с severity, файл/строка, воспроизведение, required action и disposition. Неразрешённые high/critical findings блокируют acceptance.
7. Reviewer отдельно отмечает manual screen-reader/device acceptance как NOT RUN, если он её не проводил.
8. Не нажимать merge, не снимать draft и не менять base/head refs. Решение о merge остаётся владельцу.

## Ограничения на все workstreams

- Работать только в двух DESIGN PR и разрешённой документационной handoff-передаче; старую ветку PR #137 держать read-only.
- Не менять `main`, CORE branch/PR/workflows/Actions, другие audit branches и shared product refs.
- Не делать merge, rebase, reset, cherry-pick, force-push, retarget, close PR, delete branches или deployment.
- Не редактировать workflow YAML, required-check names, triggers, permissions, aggregate gates.
- Не ослаблять тесты/axe/assertions ради green CI.
- Не использовать production/staging/shared DB, реальные credentials, payment tokens или customer data.
- Перед каждым push повторно получить live target branch HEAD; при неожиданном движении остановиться.
- Любое новое scope/owner decision оформлять как proposal, не исполнять самостоятельно.
- Handoff в `docs/coordination/handoffs/inbox/` — отдельным новым файлом, после live Coordination HEAD check; не перезаписывать реестры координатора.

## Deliverables

Один итоговый handoff:
`docs/coordination/handoffs/inbox/DESIGN-CLOSEOUT-UI002-FINDING2-20261229.md`

В нём обязательно:
- preflight timestamp, live Coordination/main/PR refs and exact SHAs;
- Workstream A exact-head commands, result, artifacts and manual acceptance status;
- Workstream B fixture threat model, setup/cleanup analysis, negative safety matrix, safe proposed design and explicit approval dependency;
- Workstream C independent reviewer identity/role, exact SHA reviewed, findings and disposition;
- per-PR verdict: PASS / FAIL / BLOCKED / NOT RUN, without blended status;
- list of code changes (expected none unless separately approved), commits, Actions run IDs and artifact links;
- unresolved blockers, owner decisions required, next action;
- explicit statement: CORE untouched; main unchanged; no merge/deployment.

## Final status rule

Task may be called VERIFIED only when:
- #167 dedicated browser acceptance is run on its exact live head and passes;
- #168 safe fixture is independently reviewed and separately approved before any destructive execution; until then Pay PG browser acceptance remains BLOCKED;
- both PRs receive independent reviews with no unresolved critical/high findings.

Do not claim both PRs fully accepted if human keyboard/screen-reader checks or Pay browser acceptance remain NOT RUN/BLOCKED. No merge is authorized by this task.
