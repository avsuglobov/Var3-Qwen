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
