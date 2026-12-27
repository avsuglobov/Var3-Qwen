# DESIGN — PR #137: подготовить точный безопасный план очистки UI-002 и независимого Security CI

**Роль:** DESIGN — UI/UX, Accessibility, Browser Testing and CI Coordination  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**PR:** #137 — `design/UI-002-skip-link-focus`  
**Целевая база:** live `main`; перед анализом получить текущие SHA main и PR HEAD  
**Публикация результата:** ветка `Coordination`  
**Тип задания:** read-only анализ + implementation-ready plan; изменения не разрешены.

## 1. Прочитать и сверить исходные материалы

Обязательно изучи:
- `docs/coordination/handoffs/inbox/DESIGN-PR137-CLEAN-SPLIT-AND-CI-PLAN-20261227.md`
- `docs/coordination/handoffs/inbox/DESIGN-PR137-FINAL-OWNER-DECISION-PACKAGE-20261227.md`
- `docs/coordination/handoffs/inbox/DESIGN-PR137-COMPREHENSIVE-REMEDIATION-20261227.md`
- live PR #137, его commits, changed files, checks, review threads и актуальные workflow файлы.

Старые SHA/количество commits/files/checks не считать актуальными без live-проверки. Зафиксируй PR head SHA, base SHA, merge-base/status, ahead/behind, commits, changed files и все workflow runs на exact HEAD.

Исходные известные наблюдения требуют повторной проверки:
- 48/48 UI-002 browser assertions были PASS в двух запусках исходного PR HEAD;
- три Shell E2E failures имели признаки проблем тестовой методики/fixture, а не доказанных product defects;
- Shell E2E failure в job перед Security R4/R4b/R5 приводил к SKIPPED security suites через implicit success();
- UI Audit workflow имел недостижимый push-gated step при отсутствии push trigger;
- CI на feature push и PR мог запускаться дублирующе;
- PR description была устаревшей.

Не предполагай, что эти детали сохранились на текущем HEAD: проверь.

## 2. Главная цель

Подготовить конкретный, проверяемый и минимальный план, как:
1. сохранить доказанную работу UI-002;
2. очистить PR #137 от посторонних workflow/CI изменений;
3. обеспечить независимое выполнение UI Shell и Security suites;
4. не допустить ложного PASS, SKIPPED или missing Security check;
5. закрыть три Shell test failures корректировкой тестов/fixtures, не меняя продукт без доказательства;
6. сделать PR description и handoff точными относительно live diff.

## 3. PR #137 forensic review

Проверь live:
- все commits и changed files;
- каждый diff hunk и его связь с UI-002;
- какие изменения принадлежат UI-002, какие относятся к CI, Shell maintenance или иным задачам;
- какие commits можно логически отнести к UI-002;
- где есть смешанные commits и риск потери доказанной работы;
- конфликтность с актуальным main;
- review threads и существующие замечания;
- checks и job-level conclusions на exact HEAD.

Подготовь таблицу каждого изменённого файла:
`path | purpose | UI-002 relevance | keep/move/drop recommendation | risk | proof`.

Не делай rebase, cherry-pick, reset, force-push или коммиты.

## 4. UI-002 acceptance

Установи точный контракт UI-002:
- skip link visibility/focus behavior;
- keyboard-only navigation;
- focus indicator, contrast and focus order;
- reduced motion;
- light/dark theme;
- viewport coverage;
- route/layout coverage;
- browser engines/devices, если реально проверялись.

Отдели:
- automated assertions;
- screenshots/traces;
- manual keyboard review;
- screen-reader smoke test.

Не называй 48/48 доказательством ручной accessibility проверки. Определи, какие именно проверки должны быть отдельным стабильным script/job, и предложи минимальные файлы/команды. Не изменяй существующие assertions и не ослабляй критерии.

## 5. Три Shell E2E failures

Для каждого failure восстанови фактическую причину по test code, fixtures, app behavior и CI logs:
1. Font/Cyrillic: доказать, что тест действительно загружает/проверяет кириллический glyph subset, а не только наличие font assets или Latin sample.
2. Beta/team: сверить ожидание badge с registry/feature flag и действительным product contract; не добавлять badge ради теста.
3. Search: установить, создаёт ли тест собственную запись в чистом окружении; если нет, предложить disposable fixture, гарантированную очистку и negative empty-state assertion.

Для каждого:
`observed failure | root cause confidence | product defect? | test/fixture correction | acceptance | regression risk`.

Не менять продуктовые компоненты без доказанного дефекта и отдельного approval.

## 6. Независимая архитектура CI

Спроектируй минимальную архитектуру с отдельными jobs:
- `quality-and-tests`;
- PostgreSQL projection/migration matrix PG16/PG17, где применимо;
- `security-e2e`;
- `ui-shell-e2e`;
- UI Audit отдельно с корректными triggers/paths и понятным advisory/required статусом.

Обязательные свойства:
- UI Shell failure не должен пропускать Security suites;
- Security setup/keyring failure должен fail closed и не запускать suites без prerequisites;
- после успешного Security setup failure одной suite не должен пропускать последующие обязательные security suites, но итоговый Security job обязан завершиться FAILURE;
- не применять `continue-on-error`, soft-fail, `always()` как безусловный запуск security tests или агрегирование успеха при missing/skipped checks;
- keyring/secret не передавать между jobs, не сохранять в cache/artifacts;
- cleanup best-effort при завершении job;
- jobs должны быть логически независимыми, чтобы отказ UI не влиял на Security и наоборот.

Для каждого job укажи:
`purpose | prerequisites | steps | condition semantics | artifacts | failure semantics | required-check recommendation`.

Проверь точную семантику GitHub Actions expressions. Отдельно объясни, как обеспечить последовательное выполнение R4/R4b/R5 после предыдущего suite failure, сохраняя обязательную зависимость от успешного setup/keyring provisioning.

## 7. Workflow triggers и branch governance

Проверь актуальные `ci.yml`, `ui-audit.yml`, `w01-migrations.yml`, path filters и job names.

Предложи trigger policy с учётом:
- PR в main;
- push в main;
- feature push без PR;
- workflow_dispatch;
- paths filters;
- required checks, которые должны присутствовать на каждом PR.

Проверь live branch protection/rulesets и явно укажи недоступные endpoints/ограничения. Не утверждай, что защита отсутствует, если часть policy недоступна.

Подготовь список рекомендуемых required check contexts, но не включай их и не меняй настройки. Укажи риск динамических/skipped required jobs и как избежать отсутствующих checks.

## 8. Implementation-ready plan

Разбей на независимые волны:
- W1: изоляция UI-002 и чистка PR scope;
- W2: независимый Security CI;
- W3: Shell E2E test/fixture maintenance;
- W4: workflow triggers/UI Audit correctness;
- W5: required checks, governance и merge readiness.

Для каждой волны:
`exact files | exact proposed edits (описательно) | dependencies | acceptance criteria | CI evidence | rollback | owner approval required`.

Укажи, какие изменения можно выполнить отдельными узкими PR, чтобы не смешивать UI-002, Security CI и Shell maintenance. Предложи предпочтительный способ сохранить PR #137 или создать новый — обоснуй по live commit graph и минимизации риска. Самостоятельно решение не принимай.

## 9. Запреты

Без отдельного письменного approval владельца запрещено:
- менять `.github/workflows/**`, тесты, package scripts, UI или product code;
- менять PR title/body, commits, branches, base/head;
- запускать, перезапускать или отменять CI;
- создавать branches/commits/PR;
- менять required checks, branch protection или rulesets;
- merge/close/deploy.

Разрешено: read-only GitHub review, workflow/log/source inspection и публикация handoff в `Coordination`.

## 10. Handoff

Создай или обнови:

`docs/coordination/handoffs/inbox/DESIGN-PR137-EXECUTION-READY-PLAN-20261227.md`

В начале укажи live SHA main/PR HEAD, PR state, exact diff statistics и status **PLAN COMPLETE** либо **BLOCKED**. В конце — отдельные решения, требующие owner approval; однозначный verdict по UI-002, Shell E2E, Security CI и PR #137 merge readiness.

В handoff должны быть ссылки на live PR, exact workflow runs, файлы и предыдущие DESIGN handoffs. Не дублируй длинные старые отчёты — ссылайся на них и фиксируй только новые проверки/решения.

Никаких изменений product/CI/PR/branch settings не выполнять.
