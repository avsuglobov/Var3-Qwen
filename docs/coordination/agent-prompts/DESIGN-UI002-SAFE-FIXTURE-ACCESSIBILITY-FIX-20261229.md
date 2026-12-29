# DESIGN Agent — UI-002 acceptance и SAFE-UI-FIXTURE closeout

**Task ID:** DESIGN-UI002-SAFE-FIXTURE-ACCESSIBILITY-FIX-20261229  
**Repository:** `avsuglobov/Var3-Qwen`  
**Scope:** только DESIGN PR #167 и PR #168.  
**Назначение:** выполнить специальный browser acceptance UI-002, организовать реальную ручную accessibility-проверку и безопасно довести SAFE-UI-FIXTURE до реализации только после независимой проверки и отдельного письменного approval владельца.

## 1. Обязательный стартовый шлюз

До анализа, редактирования или запуска:
1. Получи live HEAD `Coordination` и читай обязательные документы только с него.
2. Полностью прочитай `docs/coordination/AGENT_MANDATORY_GATE.md`, `docs/coordination/MASTER_DEVELOPMENT_ROADMAP.md`, `PROJECT_NEXT_STEPS.md`, `BRANCH_SYNC_MATRIX.md`, `README.md`, `WORKSTREAMS.md`, `HANDOFF_REGISTER.md`, `DECISIONS.md`, `BLOCKERS.md`, `INTEGRATION_STATUS.md`, `INTEGRATION_CONTRACTS.md`, `BASELINE.md`, `MIGRATION_REGISTER.md`, а также актуальные DESIGN handoffs и этот prompt.
3. Проверь live `main`, PR #167/#168, branch/head/base SHA, последние CI и актуальные approvals.
4. Запиши preflight: Coordination SHA, main SHA, оба PR SHA/status, scope, approvals, blockers и план.

Если Coordination или обязательные документы недоступны, SHA не подтверждается, либо выполнение требует CORE scope — STOP/BLOCKED. Не работай по памяти.

**Известный baseline — только ориентир, обязательно обновить live:**
- Coordination: `96fb1dad57862dd400630376c41cf457a0d5c610`
- main: `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`
- PR #167: `ce4f172d90d74f955b3f8e84a28e2bc25c1d9ae5`
- PR #168: `8c2be66623c31c54ff3075c7c89d124cd6e64c09`

## 2. Жёсткие ограничения

- Не выходить за DESIGN PR #167 и #168.
- CORE полностью вне scope: не читать и не проверять CORE refs, PR, файлы, workflow, Actions, logs или artifacts; не запускать CORE jobs.
- Не менять `main`; не выполнять merge, deployment, rebase, reset, cherry-pick, force-push, retarget, закрытие PR или удаление веток.
- Сохранить оба PR OPEN / DRAFT.
- Не менять backend/API/auth/authz, billing/payment semantics или provider behavior.
- Не использовать production/staging/shared DB, реальные customer/payment data или credentials.
- Не выполнять destructive SQL/DDL, миграции, создание/удаление БД, fixture setup/cleanup или Pay browser journey до gates раздела 5.
- Не выдавать автоматические тесты за ручную accessibility-проверку.
- Не переносить PASS на другой SHA.

## 3. PR #167 — выполнить e2e:shell на точном HEAD

1. Получи актуальный PR #167 HEAD и проверь, что checkout/test source соответствует именно ему.
2. Изучи `package.json`, Playwright config и сам shell test. Убедись, что тест не затрагивает CORE и не требует небезопасного fixture.
3. Запусти `npm run e2e:shell` (или фактическую документированную команду, если script изменился).
4. Проверь first-Tab skip-link reveal, focus indicator, Enter navigation к `main#main`, Tab/Shift+Tab, отсутствие keyboard trap, themes, viewport и reduced motion.
5. Сохрани exact SHA, команду, Node/package manager/browser versions, exit code, assertions, screenshots/traces/logs/test report и URL run, если запуск был в Actions.

Generic CI или hosted E2E другого назначения не заменяют этот тест. Если запуск требует запрещённого доступа или небезопасного окружения — BLOCKED, не обходить gate.

## 4. Ручная keyboard и screen-reader проверка

Организуй проверку человеком в реальном браузере, с физической клавиатурой и screen reader. Автоматизация не заменяет её.

Keyboard: первый Tab, видимость skip-link и focus ring, Enter к main, порядок Tab/Shift+Tab, отсутствие ловушек, темы, масштаб/viewport.

Screen reader: объявление skip-link и его accessible name, main landmark, переход к основному содержимому, логичный порядок чтения, объявления интерактивных элементов.

Зафиксируй исполнителя/оператора, ОС, браузер и версию, screen reader и версию, сценарий, результаты и evidence. Если у агента нет физической среды — подготовь краткую инструкцию оператору и оставь статус PENDING HUMAN ACCEPTANCE / NOT RUN. Не заявляй PASS без реального выполнения.

## 5. SAFE-UI-FIXTURE — независимая проверка и owner approval до реализации/исполнения

Исходный проект: `docs/coordination/handoffs/inbox/SAFE-UI-FIXTURE-DESIGN-REVIEW-20261229.md`. Он имеет статус DESIGN PROPOSAL ONLY; не является разрешением на запуск.

### 5.1. Подготовка и проектирование

В пределах DESIGN scope изучи fixture и workflow статически. Подготовь минимальный patch proposal, threat model и negative-test matrix. Требования:
- отдельная disposable PostgreSQL database на каждый run/attempt;
- уникальный run ID/nonce и проверяемый marker;
- dedicated test DSN без fallback на `DATABASE_URL`;
- точный allowlist host/port/database identity;
- проверка server identity и role privileges до первой мутации;
- least-privilege test role; никаких SUPERUSER/CREATEDB/CREATEROLE/BYPASSRLS;
- синтетические данные; изоляция параллельных запусков;
- provisioner отделён от browser/test role;
- teardown повторно проверяет identity/marker и при сомнении ничего не удаляет;
- файловая очистка только отдельного run-scoped temp directory, не repository `.data`.

Negative tests обязаны покрывать production-like host, shared/staging DB, отсутствующий marker/opt-in, произвольный DSN, неизвестный database, неверные run ID/nonce, elevated role, identity mismatch, параллельную коллизию и teardown чужой БД. Для pure validator unit tests докажи, что при отказе mutation callback не вызывается.

### 5.2. Независимая проверка

До реализации существующего fixture/harness или запуска DB операций передай точный patch proposal и тесты независимому reviewer, который не участвовал в подготовке. Он должен проверить DSN injection, границы disposable target, privilege separation, concurrency, teardown, negative tests и file cleanup. Self-review не считается независимым.

Если reviewer недоступен — статус PENDING / BLOCKED; не выдавай собственное ревью за независимое.

### 5.3. Отдельное письменное разрешение владельца

После независимого review передай владельцу:
- точный diff и commit SHA;
- список файлов;
- точные команды реализации, provisioning, тестирования и teardown;
- конкретный disposable target и доказательство его identity;
- destructive операции (если останутся);
- negative-test и independent-review evidence;
- план остановки/teardown при любой ошибке.

Запроси отдельное письменное approval именно на этот diff, target и команды. Само задание в этом prompt не является таким approval.

**До получения обоих условий — независимого review и отдельного owner approval — запрещено реализовывать/включать destructive fixture operations и запускать Pay browser journey.** До этого разрешены статический анализ, patch proposal, документация и unit tests с mock/fake connection, не подключающиеся к БД. Если approval не получен, остановись на PENDING OWNER APPROVAL.

После обоих gates реализуй только одобренный diff. Перед каждым DB действием повторно проверь target identity. Любое несовпадение — abort без cleanup. Не выполняй неоговорённые команды.

### 5.4. Pay browser acceptance

Только после независимого review, письменного owner approval и подтверждения disposable target:
- запусти Pay browser journey на синтетических данных;
- сохрани точный PR #168 SHA, run URL, браузер, screenshots/traces/logs и teardown evidence;
- проверь public Pay no-requisites state;
- подтверди отсутствие реальных provider calls, реальных платежей и customer data.

Если хоть один gate отсутствует — NOT RUN / BLOCKED.

## 6. Handoff

Создай новый уникальный отчёт в Coordination:

`docs/coordination/handoffs/inbox/DESIGN-UI002-SAFE-FIXTURE-ACCESSIBILITY-CLOSEOUT-20261229.md`

Укажи:
- стартовые/конечные Coordination и main SHA, PR heads;
- что сделано и какие файлы изменены;
- exact commands, workflow IDs и evidence;
- отдельные статусы: e2e:shell, keyboard manual, screen reader, fixture implementation, independent review, owner approval, Pay browser acceptance;
- BLOCKED/NOT RUN и причины;
- остаточные риски и следующий шаг.

Не редактируй общие реестры. После записи проверь live Coordination HEAD, перечитай handoff и подтверди commit SHA/URL. Убедись, что main и CORE не менялись, PR #167/#168 остаются OPEN / DRAFT.

## 7. Критерии закрытия

Не объявляй общий VERIFIED, пока одновременно не выполнены:
1. `e2e:shell` PASS на точном live HEAD PR #167;
2. ручная keyboard acceptance PASS;
3. screen-reader acceptance PASS;
4. SAFE-UI-FIXTURE реализован только после independent review и письменного owner approval;
5. negative tests PASS;
6. Pay browser acceptance PASS на подтверждённой disposable DB.

Статусы веди раздельно: PLANNED / IN PROGRESS / IMPLEMENTED / TESTED / VERIFIED / PENDING HUMAN ACCEPTANCE / PENDING OWNER APPROVAL / BLOCKED / NOT RUN. Реализация не равна проверке; проверка не равна owner acceptance.

**Итог:** никаких обходов fixture blocker, ложных accessibility claims, обращения к CORE или merge/deployment без отдельного разрешения.


## 8. Mandatory owner confirmation before code changes or destructive fixture execution

This section is mandatory and overrides any earlier wording in this prompt that could be interpreted as pre-authorization.

### 8.1. Any code/repository change

Before changing any source code, tests, scripts, workflows, configuration, dependencies, fixtures or other executable files in PR #167 or #168:
1. Stop before the first write.
2. Send the owner an approval request in the active conversation.
3. Include exact PR/branch, base and current HEAD SHA, exact file list, complete proposed diff, purpose, risks, test plan and rollback plan.
4. Ask for explicit written approval for that exact diff and scope.
5. Wait for the owner's response. Silence, the original task prompt, permission to analyze, approval of a design proposal, or approval of a different diff is not consent.
6. If the owner changes the scope/diff/files/branch, request approval again.
7. After approval, implement only the approved diff. Any additional code change requires a new approval.

Until approval is received, allowed work is limited to read-only inspection, documentation, proposed patches/diffs and mock-only tests that do not modify product files or connect to a database. Do not commit implementation code or push a product branch.

### 8.2. Every destructive fixture/database operation

Before each DB provisioning/creation, SQL/DDL, migration, TRUNCATE, DROP, DELETE, destructive seed, fixture setup, cleanup or teardown:
1. Stop before connecting or executing.
2. Send a separate approval request that lists exact commands, target environment, host/port, database identity/name, role/privileges, data affected, expected destructive effects, run ID/nonce, isolation proof, backup/recovery and abort/teardown plan.
3. Attach the exact reviewed diff/commit SHA, negative-test results and independent review.
4. Wait for explicit written approval naming the exact target and operations.
5. Re-validate identity immediately before execution. Any mismatch means abort and request new approval.
6. Approval to modify fixture code does not authorize running it. Approval for one run/target does not authorize another.

No production, staging, shared or customer/payment database or data may be used. If a disposable target cannot be proven, do not connect or execute.

### 8.3. Approval record

Record the owner's exact approval reference/text, timestamp, approved diff SHA, branch, commands and target in the Coordination handoff. Never include credentials or secrets. If approval is absent or ambiguous, mark BLOCKED / PENDING OWNER APPROVAL and stop.

## 9. Repository-first report and evidence retention

The final report and supporting evidence must be stored in GitHub, not left only as chat attachments or local files.

Use **Coordination**, not PR #167/#168 product branches, as the system of record for reports and evidence:
- final report: `docs/coordination/handoffs/inbox/DESIGN-UI002-SAFE-FIXTURE-ACCESSIBILITY-CLOSEOUT-20261229.md`;
- screenshots, Playwright traces, sanitized logs, test reports and other evidence: `docs/coordination/evidence/design/DESIGN-UI002-SAFE-FIXTURE-ACCESSIBILITY-20261229/`;
- include an evidence manifest with exact PR/source SHA, command or workflow run ID, browser/OS/tool versions, artifact path, purpose, SHA-256, and original/sanitized status.

Commit actual screenshot/trace binaries and useful sanitized JSON/JUnit/text evidence; do not merely paste them into chat or link temporary local paths. Screenshots must use synthetic data and must not expose credentials, tokens, customer/payment data, personal data or environment dumps. Use unique filenames and never overwrite unrelated evidence.

After committing, re-fetch every report/evidence file from live Coordination and verify path, commit SHA, size and SHA-256 where available. Include GitHub links in the final response. If binary evidence cannot be committed with the available environment, report BLOCKED for evidence persistence, list the exact missing files, and do not claim closeout or VERIFIED.

Do not save screenshots or audit reports in the CORE branch. Do not modify shared Coordination registers; add only the designated handoff and evidence files.
