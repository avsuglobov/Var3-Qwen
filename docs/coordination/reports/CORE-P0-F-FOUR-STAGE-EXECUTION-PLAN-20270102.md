# CORE P0-F — план завершения миграции legacy persistence (этапы 1–4)

**Дата:** 2027-01-02  
**Интеграционная ветка:** `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`  
**Рабочая ветка:** `core/P0-F-LEGACY-CUTOVER-20270102`  
**Связанный execution baseline:** [CORE-P0-F-LEGACY-CUTOVER-EXECUTION-20270102](../../audits/CORE-P0-F-LEGACY-CUTOVER-EXECUTION-20270102.md)

## Цель и неизменяемые ограничения

Полностью перевести application persistence с legacy snapshot/write-behind путей на Transactional Core. Все мутации проходят через `executeCommand()`, выделенный `AIWS_TXCORE_DATABASE_URL`, серверный Tenant/Workspace context, TAC, RLS, idempotency, transactional audit/outbox и durable receipt. P0-E storage primitives сами по себе не являются разрешением обходить этот boundary.

Не допускаются: переключение без route-level acceptance, доверие Tenant/Workspace из request body, отключение RLS/TAC, ослабление fail-closed guard, destructive backfill без сверки/rollback, удаление legacy до подтверждённого нулевого write traffic, staging/prod операции без доступной и явно настроенной среды.

## Этап 1 — Migration framework и executable inventory

**Результат:** воспроизводимый реестр всех API routes, server actions и workers; классификация read/mutation/mixed/direct SQL-or-file mutation; привязка к домену, владельцу и целевому CommandSpec; машинно проверяемые blockers и acceptance status.

Работы:
1. Просканировать весь `web/app/api/**/route.ts`, server actions и scheduled/webhook/queue workers.
2. Найти прямые обращения к snapshot store, StorageLike, SQL, файловой системе, legacy search/blob и write-behind.
3. Для каждого handler зафиксировать HTTP methods, operation class, persistence evidence и требуемый TX command namespace.
4. Создать CI-проверку drift: новый route/worker не может остаться вне реестра.
5. Добавить route-level acceptance contract: payload validation, server-derived identity, permission, idempotency/hash conflict, audit/outbox, receipt, replay/conflict/busy, cross-tenant negative tests, REST/e2e regression.
6. Не маркировать endpoint migrated без ссылок на тесты и evidence.

**Gate 1:** реестр генерируется детерминированно; coverage=100% для обнаруживаемых routes/actions/workers; каждый кандидат имеет домен, методы, operation class и явный migration/evidence status; потерянные или неразмеченные кандидаты приводят к non-zero exit. Записи без прямого persistence-сигнала остаются review blockers и не считаются migrated. CI должен подтвердить scanner, fixture tests и генерацию артефакта.

## Этап 2 — Domain-by-domain command cutover

**Результат:** все бизнес-мутации переведены на CommandSpec + `executeCommand()`, reads — на tenant-fenced read adapters.

Порядок вертикалей:
1. CRM: leads, contacts, companies, deals и связанные активности.
2. Conversations/messages/channels: inbox/outbox, delivery workers, webhook boundaries.
3. Calendar/bookings/tasks/workflows: конкурентные изменения, leases и worker idempotency.
4. Documents/approvals/courses/knowledge: ownership, versions, ACL и blob references.
5. Preferences/company settings/data administration: import/export/reset строго tenant-scoped.
6. Integrations/billing: provider callbacks, idempotent ledger entries, projections; никаких фиктивных финансовых записей.

Для каждой вертикали: inventory → CommandSpec → schema/queries → server context → tests → data parity → staged reader/writer switch → evidence. Сохранять внешние REST contracts.

**Gate 2:** ни одна мутация вертикали не обходит Transaction Core; replay/conflict/busy и cross-tenant/RLS отрицательные тесты PASS; старый путь остаётся только как контролируемый rollback/read fallback.

## Этап 3 — Data backfill, parity и reader cutover

**Результат:** attachments и search authoritative, все readers согласованы, legacy write traffic равен нулю.

Работы:
1. TC-0409 attachments: инвентаризация всех blob refs; идемпотентный backfill; SHA-256; byte length/content-type; owner-reference parity; orphan report; dual-read comparison; grace-period GC.
2. TC-0701 search: полный source event backfill; deterministic projection; checkpoint + canonical checksum; replay-safe outbox consumer; lag/dead-letter мониторинг; reader shadow compare; переключение readers.
3. Проверить counts, canonical hashes, ownership, tenant/workspace fences и referential integrity; расхождения блокируют cutover.
4. Наблюдать rollback window, фиксировать zero legacy writes и возможность возврата readers без потери committed writes.
5. Архивировать snapshots как read-only evidence согласно TC-0410.

**Gate 3:** 100% ожидаемых ссылок/документов учтено; checksum и ownership parity PASS; search checkpoint завершён и checksum совпадает; все readers переключены; legacy writes=0 в течение утверждённого observation window; rollback drill PASS.

## Этап 4 — Legacy retirement и full acceptance

**Результат:** legacy snapshot engine, process-local mirrors, write-behind queues и устаревшие blob/search paths удалены; multi-process режим разрешён только после полного доказательства.

Работы:
1. TC-0801/0802 retirement по утверждённым migration gates; удалить legacy только после Gate 3.
2. Удалить/закрыть `createLocalApi`, `StorageLike`, snapshot mutation/import paths, process-local search rebuilds и KV/blob mirrors, не оставляя скрытых fallback writes.
3. Полная tenant isolation/W-4/TX-Core регрессия, все API/e2e и worker/webhook тесты.
4. PostgreSQL 16 и 17 acceptance, multi-process concurrency/idempotency/restart tests.
5. Backup/WAL/PITR, offsite retention и restore drill; измерить RPO/RTO.
6. Только после всех PASS снять fail-closed запрет для multi-process; deployment остаётся отдельным согласованным действием.

**Gate 4:** CI PASS на точном merge candidate SHA; PG16/17 PASS; multi-process PASS; restore drill PASS; zero legacy references/writes; security review PASS. До этого `AIWS_PG_MULTI_PROCESS=1` остаётся запрещённым.

## Управление исполнением

- Этапы выполняются строго по порядку 1 → 2 → 3 → 4, без перескакивания gates.
- Внутри этапа вертикали идут последовательно; параллелить можно только независимые read-only исследования и тесты.
- Каждая единица работы фиксируется отдельным commit/PR в рабочей ветке; интеграция — только в каноническую CORE ветку после проверки.
- PR #184 остаётся Draft до появления проверяемых результатов; этот план не является подтверждением завершения этапов.
- Отсутствие staging DB/credentials не блокирует framework и локальные тесты, но блокирует реальные backfill, PG16/17 runtime acceptance и restore drill.
- Не создавать реальные principals, secrets, tenant identities или финансовые ledger entries без provisioned environment и approved crosswalk.

## Текущий статус

| Этап | Статус на момент фиксации |
|---|---|
| 1. Migration framework/inventory | **Discovery gate PASS: 100% file-discovery coverage; 128 API routes, 0 server-action files, 9 worker candidates; registry tests + full inventory CI PASS on `01663453575b5bde5f9dedd25b6fc6cc33d77318`. 50 candidates carry legacy-path evidence; 87 remain without direct persistence evidence and are explicit review blockers, not silently accepted as migrated.** |
| 2. Domain command cutover | **В работе: добавлены TC command specs для CRM leads create/update/archive и unit fixtures; route/read-adapter cutover ещё не включён и не принят.** |
| 3. Backfill and reader cutover | Заблокирован отсутствием завершённых domain commands и staging data |
| 4. Retirement/full acceptance | Заблокирован Gate 2/3 и отсутствием staging runtime |



## Execution update — 2027-01-02

### Stage 1

- Registry CI: [run 53268220058](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53268220058) — SUCCESS on exact SHA `1359a9fc62befb905eacc3c59428a89f975dd5ec`.
- The isolated registry fixture test passed; full inventory JSON/Markdown artifact was uploaded as `txcore-route-registry`.
- Repository tree contains 128 API `route.ts` handlers; scanner traverses the complete `web/` source tree and records detected API routes, `use server` action files and likely worker candidates. The 128 figure is route-file discovery coverage, not semantic proof that every side-effect path has been classified.
- CI was extended to run web typecheck and CRM command tests. The first run failed at the broad TypeScript check before CRM tests; the next run is configured to run CRM tests regardless and preserve the registry artifact. This broad typecheck failure is not yet attributed to the new CRM module.

### Stage 2 — CRM vertical (in progress)

- Added `web/lib/server/tx/commands/crm-leads.ts`: create, update and non-destructive archive command specifications using workspace-scoped TC UUIDs, `app.leads`, `app.contacts`, `app.lead_events`, audit and outbox within TX-2.
- Legacy source lead IDs are retained as `data.legacy_id`; DB row IDs remain UUIDs. Channel translation preserves source channel separately. Contact identity conflicts matching multiple contacts fail closed; archive marks a tombstone instead of deleting the row.
- Added `web/tests/txcore-crm-leads.test.ts` for command-spec behavior.
- These are command primitives, not yet an application cutover. Generic collection routes still use the legacy repository, TC reads/legacy projection are not yet wired, and runtime requires the owner-provisioned TAC keyring, identity crosswalk, dedicated DB pool and explicit runtime enablement. Do not enable the CRM mutation flag until the corresponding tenant-fenced read adapter and end-to-end acceptance are in place.

**Current gate:** Stage 1 registry generation/fixture checks PASS; broad web typecheck and CRM command tests pending final CI evidence. Stage 2 remains IN PROGRESS; no CRM route is claimed migrated.


### Final registry discovery evidence — 2027-01-02

- CI run [53269209063](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53269209063) — SUCCESS on exact head `01663453575b5bde5f9dedd25b6fc6cc33d77318`.
- Scanner fixture test PASS; registry artifact generated and uploaded.
- Coverage summary: 128 API route handlers; 0 `use server` action files; 9 worker candidates; 137 total records; route discovery coverage 100%.
- Domain totals: analytics 4; communications 41; content 5; CRM 7; identity/tenancy 22; operations 8; platform 14; shared collections 4; system 32.
- Persistence evidence: 50 legacy-path candidates; 87 records have no direct persistence token in the handler and remain explicit review blockers. This does not imply they are safe or migrated; indirect helper behavior must be resolved during route-by-route domain cutover.
- CRM command vertical: web typecheck PASS and focused command tests PASS in the same CI job. The batch command adds atomic multi-row create under one idempotent TX-2 operation.


### CRM route wiring (gated, not enabled)

- Added a TC-fenced Lead reader that establishes a fresh user TAC, reads only the authorized Tenant/Workspace under RLS, and accepts only versioned legacy Lead projections.
- Added feature-gated TC handlers for collection Lead GET/POST/PUT/DELETE and batch import. The flag is `AIWS_TXCORE_CRM_LEADS_ENABLED`; it is false unless explicitly configured. The runtime additionally requires `AIWS_TXCORE_RUNTIME_ENABLED=true`, `AIWS_TXCORE_DATABASE_URL`, `AIWS_TXCORE_TAC_KEY_ID`, and a securely loaded TAC keyring.
- All mutating requests require a caller-supplied `Idempotency-Key`. No server-generated key is substituted.
- The legacy route path remains default. Do not enable the flag until staging confirms the W-3→TC UUID crosswalk, W5 schema, user TAC, legacy projection parity for every visible Lead, and end-to-end replay/conflict/busy/cross-tenant tests. `/api/v1/leads` GET/POST is also gated to the TC reader/command path; the gate remains OFF until runtime and parity acceptance.


### CRM REST idempotency and CI confirmation

- The REST adapter now attaches a fresh UUID `Idempotency-Key` to collection create/update/delete and batch-create requests; tests assert the header is present. The key is generated at mutation invocation and is not reused across separate user actions.
- The gated TC path covers collection GET/POST/PUT/DELETE plus batch import. `GET /api/v1/leads` remains a separate legacy surface; CRM cutover is therefore not yet complete.
- CI [run 53269942742](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53269942742) — SUCCESS on exact SHA `b3d498ec2d918f1b1fbaed1dcfc5c3471b5146d8`: registry fixture test, 100% discovery/artifact generation, web TypeScript check, and 5 focused CRM command tests all PASS.
- The feature flag remains OFF. Runtime database, TAC keyring/key ID, W-3 crosswalk, staging data parity, and end-to-end route acceptance are not provisioned/verified in this task.


### CRM consistency hardening

- Source Lead IDs are serialized with a workspace-scoped PostgreSQL transaction advisory lock before duplicate detection, preventing concurrent requests with different idempotency keys from creating duplicate source IDs.
- Lead events remain inside the validated versioned legacy projection for now. No generic `app.lead_events` INSERT policy is widened; normalized event-table writes require a separately reviewed user-scoped RLS function/policy.
- Legacy agent IDs are preserved only in the projection; no string-to-UUID cast or guessed agent mapping is performed. Approved W-3/W5 agent mapping remains a prerequisite for normalized assignment.


### CRM V1 surface and idempotency CI PASS

- Public `/api/v1/leads` GET/POST now shares the same feature gate. It uses the trusted Tenant authorization retained by `withV1`, re-resolves the W-3 identity crosswalk, and enters the same TC reader/command boundary; it does not infer context from request fields.
- V1 create requires `Idempotency-Key` and derives the source-facing Lead ID deterministically from that key; request defaults are deterministic so a retry does not change the command payload hash.
- REST collection create/update/delete and batch import all send UUID idempotency keys; focused tests now cover those headers.
- CI [run 53270467475](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53270467475) — SUCCESS on exact SHA `5f7be3ff6a44c04216acf704c309b9ea79db9a15`: registry discovery, web typecheck, 5 CRM command tests, and 16 REST adapter tests PASS.
- The TC CRM gate remains OFF. Runtime, TAC credentials/keyring, approved W-3 crosswalk, projection parity, PG16/17 staging, replay/conflict/busy and cross-tenant E2E acceptance are still required before enabling it.

## Stage 2 CRM — hardening implementation update (2027-01-02)

The CRM lead vertical has been hardened beyond the initial gated wiring:

- Contact synchronization updates normalized app.contacts fields on Lead changes, supports Telegram chat identity through the TC-W5-004 data contract, and rejects ambiguous contact matches.
- Source agentId is resolved only through the approved app.w3_tc_agent_mappings crosswalk. Added additive migration infra/txcore/w5/TC-W5-006-user-agent-identity-resolver.sql and user-TAC-bound app.fn_w3_tc_agent_identity_resolve; source Tenant, Workspace and generation are carried from the re-resolved W-3 authorization. No display-name, UUID-shape or config-based guessing.
- Lead events remain in the complete versioned legacy projection and are also appended to app.lead_events through the narrowly scoped user-TAC helper app.fn_append_user_lead_events. Updates append only a new suffix; existing event history is not deleted.
- Public V1 POST remains fail-closed behind AIWS_TXCORE_CRM_LEADS_ENABLED, requires Idempotency-Key, derives a stable source ID from the key and relies on TX-1/TX-2 request-hash conflict/replay semantics. Corrected legacy numeric Lead ID parsing.
- Added command tests, V1 missing-key regression, and a PG integration case for real app_login TAC, approved synthetic agent crosswalk, normalized contact updates, versioned projection, append-only events, replay, payload conflict, concurrent duplicate source IDs, audit/outbox and cross-Tenant RLS.
- W-4 PostgreSQL workflow now runs both PG16 and PG17 for PRs targeting the canonical CORE branch and applies W5-006 before the integration suite.

**Validation status:** typecheck has passed on an intermediate candidate; a CRM unit test failure was found and corrected. The current exact branch head is awaiting the complete P0-F and PG16/PG17 workflow results. No CRM ACCEPTED claim is made until those runs pass.

**Remaining external acceptance gates:** owner-approved real W-3→TC Tenant/Workspace/user/agent mappings and target memberships; provisioned dedicated TC runtime DSN, TAC key ID/keyring and runtime flags in staging; real staging data parity and end-to-end route acceptance. AIWS_TXCORE_CRM_LEADS_ENABLED remains OFF. Synthetic CI fixtures prove the TAC/RLS protocol, not approval of any real customer identity mapping.

## Stage 2 CRM — final technical acceptance (2027-01-02)

**CRM command and database acceptance: ACCEPTED at code/CI scope.**

- Exact tested code SHA: b556e467ed118d232ec61ea0cf19467480ac78a7.
- P0-F registry/typecheck/focused suite: [run 53302074773](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53302074773) — SUCCESS; TypeScript check passed; 3 test files / 31 tests passed (CRM commands, REST adapter and public V1 route).
- PostgreSQL/TAC acceptance: [run 53302074765](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53302074765) — SUCCESS on PostgreSQL 16 and PostgreSQL 17. Both jobs applied TC-W5-006 and ran the integration suite as app_login; 23/23 integration tests passed on each major.
- CRM-specific PG assertions passed on both majors: approved agent crosswalk under user TAC; normalized contact update; versioned legacy projection; append-only event rows; replay of identical request; conflict on changed payload; concurrent source-ID creation serializes to one Lead; audit/outbox; stale crosswalk generation rejection; cross-Tenant RLS isolation.

**Live staging/cutover status: BLOCKED, not ACCEPTED.** The CI used disposable synthetic Tenant/Workspace/user and synthetic explicitly approved agent mappings. It does not create owner approval for real mappings or prove production data parity. Real W-3→TC mappings/memberships, staging AIWS_TXCORE_DATABASE_URL, TAC key ID/keyring, runtime provisioning and end-to-end staging parity remain external gates. AIWS_TXCORE_CRM_LEADS_ENABLED remains OFF. No production deployment or merge was performed.
