# 23. Что не принято или находится в работе

## Актуальные незавершённые работы — 2026-12-26 21:32 UTC+07

### CORE — STORAGE-001
- Branch: core/STORAGE-001, HEAD ddabd940, 0 ahead / 4 behind main@bdf5fdc2, 0 unique commits, 0 changed files, PR отсутствует, Actions отсутствуют.
- Цель по prompt: read-only Storage architecture review и handoff; не реализация.
- Gate: prompt base SHA ddabd940 не совпадает с live main bdf5fdc2; prompt требует остановиться при mismatch. Координатор должен обновить base/branch instructions перед стартом.

### DESIGN — UI-BASELINE-001
- Branch: design/UI-BASELINE-001, тот же HEAD ddabd940, 0 ahead / 4 behind main, 0 unique commits, 0 changed files, PR/Actions отсутствуют.
- Цель: read-only UI baseline review и backlog, не реализация.
- Тот же base mismatch и обязательный stop gate.

### Coordination
- Current HEAD 628cf0d6, 124 ahead / 1128 behind main, 37 changed files, PR отсутствует. Это отдельный coordination stream, не кандидат на merge.
- В просмотренных Coordination README, BRANCH_SYNC_MATRIX, INTEGRATION_STATUS и PROJECT_NEXT_STEPS остались старые main SHA/refs (saas/w4-product-foundation, UI-frontend, временные integration refs), которых уже нет среди live branches. Общие документы Coordination в этом owner-only обзоре не менялись.
- Пока coordinator не обновит live branch matrix/handoff и task base, параллельные агенты должны оставаться BLOCKED, а не начинать работу по устаревшим refs.

### CORE+UI acceptance
- docs/audits/CORE_UI_ACCEPTANCE_PLAN_20261226.md: 53 сценария, все NOT RUN.
- P0-E Storage, P0-D API contracts, P0-A session/auth, P0-B Tenant fencing, P0-C authorization и P0-UI authenticated journeys остаются открытыми.
- Реальная Tenant→TC mapping, Data Owner package, TC-W4-001 shared migration, production cutover, live payment/AI provider activation не приняты.

### PR и исторические ветки
- Открытых PR нет. PR #127/#131/#132 merged; #130 и #133 closed-unmerged.
- Четыре archive refs сохранены для provenance. Никаких branch deletion/archive действий не выполнялось.


## Актуальные незавершённые работы — 2026-12-25 15:03 UTC

### W-4 — PR #127 / source outbox → relay → TC projection
- **Статус:** Open · Draft · not merged. Branch `saas/w4-product-foundation`, HEAD `a4c9abbcbac3`, base `main`, PR base SHA `f3fb58b`; 824 unique commits, 179 files; compare 824 ahead / 301 behind.
- **Что уже есть в ветке:** `infra/entitlements/001_commercial_outbox.sql` (source subscriptions, immutable signed outbox, delivery lease, freshness watermark, bounded functions); `002_tc_entitlement_projection.sql` (TC inbox/receipt, checkpoint, projection, FORCE RLS, quarantine, emergency deny-only); `relay.py` (TC commit before source acknowledgement, at-least-once/idempotent replay); `test_entitlement_projection.py` (two disposable databases, synthetic Tenant UUIDs and test HMAC keys).
- **Текущий blocker:** [CI #51802685673](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685673) — PG16 job [160149310687](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685673/job/160149310687) and PG17 job [160149310514](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685673/job/160149310514) both fail with 7 test errors. Root cause: `psycopg.errors.AmbiguousColumn: aggregate_sequence` in `commercial.transition_subscription`, where unqualified `aggregate_sequence` conflicts with the PL/pgSQL output variable.
- **Что прошло на том же HEAD:** W-0.1 migrations PG16/17 #51802685756; TC/TX acceptance PG16/17 #51802685670; provisioning tool/adapter matrices #51802685838/#51802685685; security drift #51802685808; OFQ-1/TAC contract checks; general quality tests and security E2E inside CI #51802685673.
- **Не принято:** PR #127 Draft, 0 reviews/comments; нет owner-approved production Tenant → TC Tenant mapping, OAD-05 service identity, signer/transport operations или approved shared-environment migration plan. Никакого production/staging DDL или route cutover.
- **Документальная несогласованность внутри W-4:** `W4_IMPLEMENTATION_STATUS.md` утверждает, что после последних commits тесты не запускались; `W4_TC_ENTITLEMENT_OUTBOX_ACCEPTANCE_PLAN.md` всё ещё помечает работу как design-only. Текущий код и workflow evidence уже существуют. Сами документы W-4 не изменялись в этом owner-only refresh.

### UI-frontend — Stage B/C
- **Статус:** active branch, HEAD `c0e5abf29968`, 129 ahead / 12 behind, 58 files; open PR отсутствует.
- **Подтверждено:** full UI audit [#51763294988](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51763294988) PASS на code SHA `5050e45`; P1a–P5 и keyboard/dialog/menu/mobile accessibility E2E прошли.
- **Не принято:** отдельный Workspace selection unit-test не запускался; физическое устройство и VoiceOver/NVDA не проверены; backend lifecycle contract для Tenant без Workspace остаётся открытым. Stage B/C нельзя считать полностью закрытыми.
- **Связь с W-4:** W-4 freshness check не выявил нового frontend response contract для UI; не подключать UI к коммерческому AI accounting, пока нужные backend contracts не доступны в main/разрешённом integration target.

**Срез:** 2026-12-25 15:03 UTC · application-code snapshot: 5adcc7090e6a0f963cb397783fe535b463f42b52 · main before owner-doc refresh: 201388c8d53bd9ba0e5a4826bf51112e8d43d46d
**Кодовый срез:** `main @ 5adcc7090e6a0f963cb397783fe535b463f42b52` (owner-docs only).
**Открытые PR на текущем срезе:** 1 из 129 — Draft #127.

Статус «в работе» означает наличие открытого PR/ветки или выполняемых проверок. Он не равен принятию.

## Исторический статус SaaS Product Foundation — PR #122 (2026-12-23)

**Статус:** Draft, открыт, не слит в main.  
**Ветка:** `saas/product-foundation`  
**Head:** `9c2ac65106566e9870cf37aa849643e9155adb47`  
**Base:** `architecture/w2-1-1d-e-f06-f02-implementation`, а не `main`.

В PR есть:
- PF-0 read-only baseline inventory;
- строгий Tenant context carrier;
- граница policy callback для проверки членства;
- синтетические отрицательные policy tests;
- описание контракта адаптера.

Не подтверждено:
- реальный PostgreSQL/TAC/Transaction Manager provider;
- подключение Tenant authorization к API routes, workers и webhooks;
- реальный runtime путь проверки членства;
- локальные Vitest/typecheck/lint/build и PostgreSQL tests на последнем описанном HEAD;
- утверждённая карта Workspace → Tenant.

В описании PR прямо указано, что legacy `auth.ts` продолжает устанавливать `tenantId=null`. Поэтому PR #122 нельзя считать работающей Tenant authorization.

## 2. W-3.1 Tenant mapping и runtime control plane — PR #123 (merged; исторический раздел)

**Head:** `b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8`  
**Статус на дату исторического среза:** Draft. **Текущий статус:** merged в main 2026-12-22 (`f3fb58b`).

Ветка включает:
- read-only Workspace → Tenant mapping analyzer и контракт OAD-01;
- PostgreSQL Tenant resolver, который требует active Tenant, approved mapping и active membership; Tenant Admin ограничен mapped Workspaces;
- Tenant context store, async `guardApi()` integration, fail-closed public resource-token paths и Workspace switching;
- транзакционные control-plane primitives для Tenant lifecycle, Workspace mapping и membership с audit-записями в той же транзакции;
- platform-operator grant gate для control-plane mutations;
- Workspace-scoped API-key listing/update/delete и self-owned key creation;
- explicit public DTO для `/api/auth/users`;
- тесты resolver/guard/control-plane/API-key/public-token и transaction adapter.

**Проверки текущего HEAD:** 27 check-runs — 26 success, 1 skipped (UI-аудит). CI run [#51090405977](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51090405977): 103 test files passed, 1 296/1 296 tests PASS; typecheck, lint, check:colors, eval:ai dry-run и production build PASS. Security e2e R4/R4b/R5 PASS. W-3.1 live PostgreSQL suite [#51090406149](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51090406149): 8/8 PASS на PG16 и 8/8 PASS на PG17.

**Остаётся до принятия:** owner-approved OAD-01 mapping; live PostgreSQL end-to-end Tenant isolation и mutation+audit rollback на полном request surface; проверка альтернативных auth/API-key/public paths; Tenant-scoped Workspace provisioning (POST пока возвращает 409); operational migration rehearsal и owner/operations acceptance. Сервисные tests с mock resolver и успешный CI не доказывают production/staging cutover.

Ветка PR #123 содержит candidate fix AUDIT-001/005/006, но на main эти находки остаются подтверждёнными до merge и отдельной проверки. См. [W3_1_RUNTIME_INTEGRATION_FINDINGS.md](https://github.com/avsuglobov/Var3-Qwen/blob/saas/w3-1-tenant-control-plane/docs/waves/w-3-identity-tenancy/W3_1_RUNTIME_INTEGRATION_FINDINGS.md).

## 3. UI — PR #119 и #120

| PR | Статус | Содержание | Что остаётся |
|---|---|---|---|
| #119 | Draft, открыт | Интеграция UI-исправлений CRM, KPI, workspace switcher, Tasks и Dialogs. | Полный combined CI и screenshot audit ещё требуются. |
| #120 | Draft, открыт | Исправления UI audit harness: ожидание формы входа, надёжность axe-core, синхронизация завершения процессов. | Полный аудит и проверка итогового findings.md; PR остаётся Draft. |

В PR #119 указано, что #108, #110 и #111 переносились в интеграционную ветку через отдельные интеграционные PR, а пересечения #107/#109 согласовывались вручную. При этом исходные PR остаются открытыми. Это создаёт риск повторной или расходящейся приёмки.

## 4. Другие открытые UI PR

На срез 2026-12-22 открыты также:
- #114 — UI-1…UI-3: права доступа, диалоги и задачи;
- #107–#111 — отдельные исправления CRM, KPI, Tasks и Dialogs;
- #106 — UI-only CI;
- #119/#120 — интеграция и audit harness.

Открытый PR не обязательно содержит уникальную работу: часть задач уже переносилась в интеграционную ветку. До merge нужно сверять diff, ancestry и фактический состав изменений, а не только заголовки.

## 5. Не принятые системные направления

| Направление | Текущий статус | Что нужно для принятия |
|---|---|---|
| Workspace → Tenant mapping | Не утверждён | Read-only анализ корректных источников, разбор конфликтов, решение владельца и версия утверждённой карты. |
| Tenant authorization | Не принято | Реальный provider, согласованные транзакционные границы и негативные тесты на реальном пути. |
| Тарифные entitlements | Не доказано runtime enforcement | Проверки серверных операций и запрет обхода через API/фоновые процессы. |
| AI usage / billing | Не принято как единая коммерческая цепочка | Атомарные reserve/settle, ledger, идемпотентность, единый учёт и платёжный lifecycle. |
| Полный UI acceptance | Не принят | Успешный полный audit на итоговом интеграционном SHA и ручная визуальная приёмка. |
| Собственный staging | Не подтверждён | Развёртывание и rehearsal на постоянной целевой среде. |
| OFQ-1 critical execution | Запрещён к включению | Внешний WORM provider, независимый execution hold, independent review и полная операционная приёмка. |

## 6. Визуальная сводка

```mermaid
flowchart TD
 A["SaaS foundation"] --> B["PR #122 · Draft"]
 A --> C["W-3.1 mapping analyzer"]
 C --> D["PR #123 · merged"]
 E["UI"] --> F["PR #119 · Draft"]
 E --> G["PR #120 · Draft"]
 E --> H["PR #106–#118 · пересекающиеся задачи"]
 I["Биллинг / тарифы"] --> J["Требует реализации и интеграционной приёмки"]
 K["Staging / operations"] --> L["Не подтверждено"]
 M["OFQ-1 critical execution"] --> N["DISABLED до внешних ворот"]
```

## 7. Состояние открытых PR и checks на текущих HEAD (2026-12-22)

| PR | Текущее состояние | Ahead / behind main | CI / evidence |
|---|---|---:|---|
| #125 | Open, ready; 69 файлов только в docs/audits. | 15 / 15 | 34/34 check-runs success; docs-only, 7 findings; не слито. |
| #124 | Draft; 12 файлов. | 17 / 15 | 1/1 check-run success; manual UI run #51073233102 содержит P1b fail=1 и P5 fail=1. |
| #123 | Draft; 170 файлов; head `b7a5938dce8c`. | 222 / 35 | 1 296/1 296 tests PASS; 26/27 check-runs success, 1 skipped; W-3.1 PG16/17 8/8 на каждой версии. |
| #122 | Draft; base — architecture branch, не main; 7 файлов. | 14 / 91 | 0 check-runs на HEAD; compare с текущим target branch 14/27; требуется owner base decision. |
| #120 | Draft; 46 файлов. | 123 / 15 | 23/23 check-runs success; branch включает историю #119. |
| #119 | Draft; 108 файлов по PR files API. | 36 / 15 | 23/23 check-runs success; compare API показывает 43 файла против 108 в PR files API — расхождение. |
| #114 | Draft; 10 файлов. | 8 / 226 | 37/37 success, но сильно устаревшая база. |
| #111 | Draft; 18 файлов. | 39 / 227 | 37/37 success; пересечение с #119/#120. |
| #110 | Draft; 2 файла. | 2 / 227 | 35 success, 1 failure. |
| #109 | Draft; 3 файла. | 3 / 227 | 37/37 success. |
| #108 | Draft; 4 файла. | 4 / 227 | 37/37 success. |
| #107 | Draft; 4 файла. | 8 / 227 | 37/37 success. |
| #106 | Draft; 69 файлов. | 95 / 227 | 40/40 success; устаревшая UI-only ветка. |

## 8. Правило статуса

Не объединять в один зелёный статус:
- код присутствует;
- unit tests прошли;
- интеграционные проверки прошли;
- PR принят и слит;
- эксплуатационная приёмка проведена;
- владелец принял результат.

Каждый уровень фиксируется отдельно.


## Дополнение к W-3.1 — 2026-12-22 15:18 UTC

После обновления до HEAD `b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8` ранее отмеченный PG runtime BLOCKED снят только для ограниченной W-3.1 suite: 8/8 тестов на PG16 и 8/8 на PG17 прошли. На дату этого исторического среза PR #123 оставался Draft; впоследствии он merged. Не закрыты owner-approved OAD-01 mapping, полный набор request-surface isolation/authorization, проверка альтернативных auth paths, атомарное provisioning, rollback/migration rehearsal и operational acceptance.

## Исправление статуса — 2026-12-23

PR #123 W-3.1 **merged** и больше не относится к текущим незавершённым PR. Его реализация и CI evidence описаны в документе 22.

### Единственная открытая ветка разработки: W-4 / PR #127
- Ветка: `saas/w4-product-foundation`.
- HEAD: `51502aac2ab541d8d9f42b04ea1a25584f87d319`.
- PR: open / Draft; base main.
- Compare: 267 ahead / 85 behind; diverged.
- Проверки на момент текущей сверки: queued; UI audit skipped.
- Объём по PR description: atomic Tenant-scoped Workspace provisioning; fail-closed plan entitlements; subscription lifecycle and billing/AI usage contracts; TAC/TX-1/TX-2; PostgreSQL PG16/PG17 acceptance; read-only owner data preflight.
- Не включены staging/production DDL, credentials, migration/cutover, live payments или critical OFQ-1 execution.

### Закрытые без merge
PR #122 (saas/product-foundation), #119 (UI integration), #120 (UI audit harness) закрыты без merge. Они не являются действующими потоками и не должны отображаться как Draft/open.

### Остающиеся контрольные вопросы
- Owner-approved Workspace→Tenant mapping и legacy data review.
- W-4 CI и PostgreSQL acceptance на окончательном HEAD.
- Разрыв между merged W-3.1 schema и runtime activation/provisioning до W-4 acceptance.
- Staging/production operational readiness.
- Отдельная тарифная матрица и коммерческие решения.

## Актуальный статус незавершённых работ — 2026-12-23 14:43 UTC

### W-4 / PR #127 — единственная активная feature-ветка
- PR [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127), Draft, source saas/w4-product-foundation → main.
- Current HEAD [ed567d1ae9e0f9bdc4b13363643ecee22ec21599](https://github.com/avsuglobov/Var3-Qwen/commit/ed567d1ae9e0f9bdc4b13363643ecee22ec21599), 2026-12-23 14:01:57Z; latest message ci: reduce duplicate and unrelated checks.
- Compare: 314 ahead / 287 behind, merge base f3fb58b, 118 files (+9 286 / −42).
- Review submissions: 0; inline review threads: 0.
- Latest head Actions: 14 runs action_required; check-runs 0; jobs не возвращены. Выполнение проверок не подтверждено.
- Старый W-4 PG16/PG17 success run #51327800275 относится к SHA 6212a1f; после него добавлены W-4.11–W-4.14 и W-4.16 commits.

### Что реализовано только в ветке, но не принято
- W-4.8: greenfield Tenant lifecycle registration/activation/first Workspace provisioning — ранее принят на PG16/PG17 disposable acceptance, не production.
- W-4.9: versioned plan catalog/subscription runtime; explicit owner approval, immutable versions, pending activation, fail-closed entitlements.
- W-4.10: one-time commercial owner approval evidence, immutable terms snapshot and separate issuer/approver.
- W-4.11: quota arithmetic/transaction helper and Tenant-scoped integration registry; not wired into every legacy resource creation route.
- W-4.12: AI credit lots/ledger/reservations and per-user/category limits; no conversion rates or purchase pricing; settlement/expiry/correction incomplete.
- W-4.13: Tenant-scoped RBAC/ABAC tables and evaluator; no seeded roles/grants, existing W-3 authorization remains authoritative until approved crosswalk and route adoption.
- W-4.14: fail-closed TM route-integration gate; no SaaS business route is wired to Transaction Manager.
- W-4.16: Tenant-scoped append-only raw LLM usage persistence; token-to-credit conversion, STT/search metering, streaming interruption and correction workflow remain incomplete.
- No payment provider, checkout, charge, webhook, refund, plan publication, staging/production DDL, credential or deployment was activated.

### Принятые владельцем требования, ещё не реализованные
Блоки 11–14: AI model routing/assistant builder/knowledge base; support/SLA/status/incidents; onboarding/templates/migration/demo/training; legal/payment documents and failed-payment/refund/cancellation/export lifecycle. Точные коммерческие параметры остаются открытыми; см. [13 — Реестр решений](13-decisions-register.md).

## Актуальный статус незавершённых работ — 2026-12-23 15:11 UTC

### W-4 / PR #127 — единственная активная feature-ветка
- PR [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127), Draft, source `saas/w4-product-foundation` → `main`; current HEAD [`ed567d1`](https://github.com/avsuglobov/Var3-Qwen/commit/ed567d1ae9e0f9bdc4b13363643ecee22ec21599), последний commit 2026-12-23 14:01:57Z.
- Compare: 314 ahead / 288 behind, merge base `f3fb58b`, 118 files (+9 286 / −42). Четыре общих owner-doc paths `25–28` имеют одинаковый blob SHA; другие 114 W-4 paths не затронуты main-side diff после merge base.
- Reviews = 0, inline review comments = 0. На current HEAD: 14 Actions runs `action_required`, 0 check-runs; jobs не вернулись. Это не PASS и не completed test result.
- Более ранний SHA `8ab9888` прошёл 15 workflow runs (14 success / 1 skipped), включая W-4 PostgreSQL 16/17 acceptance [#51345864715](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51345864715). После него добавлены шесть commits: schema version 2 (`6abe24c`), W-4.16 boundary docs (`b6e0e96`), workflow label (`e27d830`), verification matrix (`26aaf79`), PostgreSQL assertion SQL fix (`c1ff622`), workflow path filters (`ed567d1`). Эти изменения не проверены тем успешным run.

### Что реализовано только в ветке, но не принято
- W-4.8: Greenfield Tenant lifecycle registration/activation/first Workspace provisioning; ранее проходил disposable PG16/PG17 acceptance, но не production acceptance.
- W-4.9/W-4.10: versioned plan/subscription runtime и one-time owner approval evidence; commercial publication и реальные платежи не активированы.
- W-4.11/W-4.12: quota arithmetic, AI-credit lots/ledger/reservations и per-user/category limits; conversion rates, prices, settlement/expiry/correction workflow не завершены.
- W-4.13/W-4.14: Tenant-scoped RBAC/ABAC foundations и fail-closed Transaction Manager route gate; crosswalk/route adoption для всех legacy routes не подтверждены.
- W-4.16: Tenant-scoped append-only raw LLM usage persistence; token-to-credit conversion, STT/search metering, streaming interruption и correction workflow остаются неполными.
- Нет payment provider, checkout, charge, webhook, refund, plan publication, staging/production DDL, credentials или deployment activation.

### Следующие критерии принятия
1. Синхронизировать W-4 с актуальным main и повторно проверить patch/diff, migration order и все общие файлы.
2. Получить CI и PG16/PG17 acceptance на окончательном HEAD после schema version 2 и SQL assertion fix.
3. Проверить route-by-route Tenant authorization, TC/TAC/TM boundary, idempotency и AI usage accounting.
4. Закрыть owner mapping, operational rehearsal и отдельные commercial/legal decisions.

---

## W-4 / PR #127 — актуальный статус 2026-12-24 14:22 UTC

- Branch HEAD [`2bc2eb69dc62`](https://github.com/avsuglobov/Var3-Qwen/commit/2bc2eb69dc62d69cb8d3b2b5f196f6e1d4e30d53); PR [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127) open Draft, 0 reviews, 0 inline comments.
- Compare with main: 513 ahead / 289 behind, merge base `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`, 140 files (+12 408 / −79). С предыдущего HEAD `ed567d1` ветка добавила 199 commits и изменила 35 файлов (+3 185 / −100).
- 27 check-runs: 24 success, 2 failure, 1 skipped. Отдельно workflow CI [#51602458853](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51602458853) завершился failure на Vitest all-suites step. W-0.1 migrations [#51602458826](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51602458826) failed на PG16 и PG17. Job logs API вернул 404; точный assertion/error неизвестен.
- На том же HEAD успешны W-4 TC/TX PostgreSQL acceptance PG16/PG17 [#51602458856](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51602458856), provisioning matrix [#51602458779](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51602458779), TAC-09 [#51602458847](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51602458847) и ряд OFQ-1/security contract checks. UI-аудит workflow пропущен на SaaS PR branch.
- Код и контракты W-4 остаются branch-only. PR description указывает: TC migrations не входят в стандартный app startup; TC-W4-001 требует отдельного migration approval; legacy TEXT IDs не преобразуются автоматически в UUID; SaaS routes не переключены на Transaction Manager; production/staging DDL, credentials, deployment, live payments и OFQ-1 critical execution не выполнялись.

### Последние изменения W-4
- Storage: сохранение failed-write health после drain + regression test; commit chain `2c6c10a` → `5aecfdb` → `2bc2eb6`.
- CRM import: read-only snapshot reconciliation, deterministic Lead IDs и сверка unreserved/rejected rows; commits `7885615`, `ec24087`, `90859eb`, `cfc6f7f`, `9c90b83`, `b4100b4`.
- Это изменения ветки, не принятые в main.

## UI-frontend — актуальный статус 2026-12-24 14:22 UTC

- HEAD [`eac08a8a04a2`](https://github.com/avsuglobov/Var3-Qwen/commit/eac08a8a04a2209248495518a96da3bfdb32df5e), 93 commits ahead / 0 behind main, 45 files (+1 015 / −145). Последний commit документирует изоляцию timeout для command-palette E2E.
- PR [#129](https://github.com/avsuglobov/Var3-Qwen/pull/129) merged в `UI-frontend` 2026-12-24 12:11:12Z; TAC key ID изменён с `-a11y-1` на `-test-1`, чтобы совпадать с `AIWS_TAC_ENV=test`. В main изменения не вошли.
- Последний UI audit [#51603468604](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51603468604) на текущем HEAD — in progress; full build и P1a + checkpoint завершились success; P2 выполняется, P2–P5 и keyboard/a11y E2E ещё pending.
- Предыдущий run [#51596033374](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51596033374) failed на timeout ожидания `[role="dialog"]` после `Ctrl+K`. Коммит `7c591948` разделил проверку открытия палитры через видимый trigger и отдельную проверку shortcut. Новый run ещё не дал результата.
- UI branch не имеет открытого PR и не слита в main. Не считать audit завершённым до результата текущего run и проверки артефактов/ручных keyboard-screen-reader сценариев.

## Исторические и закрытые направления
- PR #122 закрыт без merge и не является текущим активным SaaS foundation PR; актуальная линия — PR #127.
- PR #129 merged в UI-frontend, но это не означает попадание изменений в main.
- Из 13 закрытых без merge PR текущие refs не содержат большинство их source branches; их нельзя считать активными или автоматически удалять без отдельного анализа истории.

---

## Текущая дистанция от main — 2026-12-24 14:33 UTC

- W-4: 513 ahead / 294 behind относительно main@f1b78; после docs-only refresh — 513/295. PR #127 Draft, CI Vitest и PG16/17 migration failures не разобраны.
- UI: 93 ahead / 5 behind относительно main@f1b78; после refresh — 93/6. PR отсутствует. UI audit #51603468604: build и P1a success, P1b in progress, остальные фазы pending.

---

## Финальная сверка — 2026-12-24 14:36 UTC

- Main HEAD до этой owner-doc коррекции: 64b4c9a1bace31e784838973793bd8bfae08e39d; application-code snapshot: 5adcc7090e6a0f963cb397783fe535b463f42b52. Текущая корректировка создаёт ещё один docs-only commit; ожидаемый main history после неё — 1 469 commits.
- Branch compare относительно main@64b4: UI-frontend 93 ahead / 6 behind (45 files); W-4 513 ahead / 295 behind (140 files). После текущего docs-only commit expected: UI 93/7, W-4 513/296.
- UI audit #51603468604: full build и P1a success; сейчас выполняется P2; последующие фазы и keyboard/a11y E2E ещё pending.
- W-4: PR #127 Draft; CI Vitest failure #51602458853 и W-0.1 PG16/PG17 migrations failure #51602458826 остаются. 24/27 check-runs success, 2 failure, 1 skipped; logs API 404.
- Только owner-docs; код, тесты, workflow, инфраструктура, branches и PR не меняются.


---

## W-4 entitlement outbox/projection — актуальный статус 2026-12-25 14:55 UTC

**Ветка:** `saas/w4-product-foundation`; **PR:** [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127), Open · Draft · base `main`; **HEAD:** [`a4c9abbcbac3`](https://github.com/avsuglobov/Var3-Qwen/commit/a4c9abbcbac3b25bcd198031878b73340dbca3c7); **Compare:** 824 ahead / 298 behind main@fd9146fe; 179 files (+20 547 / −81). С прежнего HEAD `2bc2eb69dc62` добавлен 311 commits.

### Что реализовано только в ветке
- Source: `infra/entitlements/001_commercial_outbox.sql` — subscription transition, audit и immutable signed outbox в одной транзакции, delivery lease, monotonic freshness watermark, relay claim/ack/fail/quarantine.
- TC: `infra/entitlements/002_tc_entitlement_projection.sql` — inbox/receipt, per-subscription checkpoint, entitlement projection, FORCE RLS, quarantine, audit/outbox и emergency deny-only.
- Relay: `infra/entitlements/relay.py` — TC apply commit до source acknowledgement; at-least-once replay возвращает durable receipt.
- Tests: `infra/entitlements/test_entitlement_projection.py` — synthetic UUID/key fixtures, две отдельные disposable DB, source rollback/atomicity, immutable journal, signature/replay/sequence/freshness/emergency deny/relay crash/privilege cases.

Это disposable reference/acceptance slice, не production worker, не включённый runtime entitlement control и не AI provider/billing integration.

### Текущие проверки
- Исторический run [#51797582920](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51797582920) на SHA `19a1ff0`: PG16 и PG17 failed на syntax error near `OR` в `001_commercial_outbox.sql:307`; suite не стартовала, 0 tests. Это исправлено последующими commits.
- На промежуточном SHA `1a5572f` run [#51801747354](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51801747354) повторно упал в PG16/PG17: семь тестов завершились ERROR из-за неоднозначного `aggregate_sequence` в `transition_subscription`.
- На текущем HEAD [`a4c9abbcbac3`](https://github.com/avsuglobov/Var3-Qwen/commit/a4c9abbcbac3b25bcd198031878b73340dbca3c7) run [#51802685673](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685673) снова завершился failure: PG16 и PG17 — 7/7 тестов ERROR, `psycopg.errors.AmbiguousColumn: column reference "aggregate_sequence" is ambiguous`. SQL query `SELECT status,aggregate_sequence,... FROM commercial.subscriptions`; конфликт между PL/pgSQL variable и column. Commit `a4c9abb` квалифицировал generation column, но не снял неоднозначность aggregate_sequence.
- В том же CI run quality tests/production build и security E2E завершились success; общий workflow failure вызван двумя outbox/projection jobs.
- На current HEAD W-0.1 migrations [#51802685756](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685756), TC/TX acceptance [#51802685670](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685670), provisioning tool matrix [#51802685838](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685838), provisioning adapter matrix [#51802685685](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685685), security drift-check [#51802685808](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685808) — success. OFQ-1/TAC contract checks — success.

### Блокеры и критерии принятия
1. Исправить неоднозначность `aggregate_sequence` в source transition function.
2. Успешная disposable acceptance на PG16 и PG17 на одном exact HEAD.
3. Полный CI на exact HEAD без failures.
4. Подтверждённые synthetic negative cases, replay/recovery и privilege/RLS assertions.
5. Owner-approved commercial Tenant → TC Tenant mapping; до этого никакого реального Tenant context.
6. OAD-05 service identity, emergency signer/transport и freshness operational procedure.
7. Отдельный approved migration plan и explicit authorization до shared environment.
8. Только после этих ворот — отдельный route integration design; никакого production cutover по факту наличия disposable SQL.

### Несоответствие документов внутри W-4 branch
На текущем W-4 tree `W4_IMPLEMENTATION_STATUS.md` всё ещё говорит, что тесты после последних commits не запускались, а `W4_TC_ENTITLEMENT_OUTBOX_ACCEPTANCE_PLAN.md` помечает работу как design-only. Эти записи устарели относительно добавленного кода и текущих workflow runs. Они не исправлялись в этом owner-doc update, поскольку область автоматического изменения ограничена `docs/owner/`; требуется отдельная синхронизация документации самой W-4 ветки.


## Live workstream state — 2027-01-02 11:29 UTC+07

| Stream | HEAD / evidence | Remaining acceptance |
|---|---|---|
| CORE | `204f1f885463b9581e15a1c759603930e3a6b725`; W-4 #53248390898 queued; previous c63ece3 run #53248280305 failed. | Exact-HEAD PG16/17, DB-backed resolver/vault/RLS negative integration, projection backfill; consumer cutover remains blocked. |
| DESIGN | `c17c9f59a91aff2d704e9498b5766a220b5f4adc`; last known UI audit #53238975163 failed on older SHA. | Full audit exact HEAD; touch-target, responsive clipping, system E2E and manual NVDA/VoiceOver evidence. |
| SECURITY | `d4e6dd8e1180fe3405cbe97efbc843bde514a8eb`; latest batch #53248345979/#53248346036/#53248345969/#53248345974/#53248345977/#53248345984 was running on previous SHA. | Exact-HEAD OX-0004 PG16/17 and full CI; AUDIT-008/009 remain open; PR #180 unmerged. |
| OPS | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab`; no unique commit/run. | Storage inventory, multi-instance proof, isolated backup/PITR/restore, measured RPO/RTO, retention/residency decisions. |
| AI PLATFORM | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab`; no unique commit/run. | Tenant-safe gateway/RAG, agent policy/approval, reliability and usage-ledger PoC/tests. |
| COMMERCIAL | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab`; no unique commit/run. | Tariffs/entitlements, AI credits ledger, subscription lifecycle and SaaS/YooKassa boundary. |

Main owner-doc refresh commit: `2c1ec969a965b5f766035fec32965d43c4d212b0`; exact-HEAD CI #53248634748 is queued. Main CI #53157980508 on parent `ef17be03` passed. No claim is made that the new docs-only HEAD has already passed CI.

Customer-data admission, SaaS launch and production activation remain NO-GO.


## Live unaccepted work — 2027-01-02 11:40 UTC+07

| Stream | Current state | Acceptance still missing |
|---|---|---|
| CORE | HEAD `dcea9577ec2d49d3982f1b6910582364ce10efc0`; W-4 #53249023366 FAILED PG16/PG17. | Root-cause/remediation, new exact-HEAD W-4 PASS; DB-backed resolver/schema evolution, TC projection backfill and owner-approved bindings before cutover. |
| DESIGN | HEAD `c17c9f59a91aff2d704e9498b5766a220b5f4adc`; full UI audit #53248452116 IN_PROGRESS PG16/PG17. | Review full artifacts; fix remaining touch targets/clipping/system E2E and obtain manual accessibility evidence. |
| SECURITY | HEAD `d4e6dd8e1180fe3405cbe97efbc843bde514a8eb`; CI/W-4/W-3.1/UI static/drift PASS; UI audit #53248406581 IN_PROGRESS. | Finish UI audit; verify async/cross-tenant evidence; AUDIT-008/009 remain open. PR #180 OPEN/UNMERGED. |
| OPS | Shared baseline `bcc0b1d`; no task CI. | Storage/multi-instance/backup/PITR/restore/DR and measured RPO/RTO evidence. |
| AI PLATFORM | Shared baseline `bcc0b1d`; no task CI. | Tenant-safe gateway/RAG/agent policy/reliability/usage PoC. |
| COMMERCIAL | Shared baseline `bcc0b1d`; no task CI. | Tariffs/entitlements/AI ledger/subscription lifecycle evidence. |

Main `3ed1bcd` CI #53248865414 SUCCESS. Coordination HEAD `f188cb0` does not yet include CORE `dcea957`; update the handoff so the coordinator and owner register agree. SaaS launch and customer-data admission remain NO-GO.
