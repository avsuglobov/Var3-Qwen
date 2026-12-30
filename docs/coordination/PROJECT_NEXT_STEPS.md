# Var3-Qwen — план дальнейших работ после объединения CORE + UI

> **Coordinator refresh — 2026-12-28:** historical 2026-12-26 baseline below is superseded for current refs. `main` is now `e626c4845b54188b74ac89c91877cdb758bfb21a` (PR #165 merged). PR #164 was merged into CORE integration branch at `1bc6d24a30537ae308f4d61e83e52c72bbafac58`; hosted E2E [run 52246874705](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52246874705) and CI [run 52246874732](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52246874732) both PASS, including real-HTTP Tenant acceptance PG16/17, AST/call graph, required gate and R4/R4b/R5. Evidence artifacts are present. PR #137 remains open; exact head/diff and dedicated browser acceptance still need fresh review. Next coordinator actions: (1) verify current PR #137 exact HEAD, scope and dedicated browser acceptance; (2) reconcile fresh CORE handoff and audit findings against the merged `main` SHA; (3) obtain/verify approved `TC-0201…TC-0205` mappings and role crosswalk; (4) verify actual consumers of `GET /api/saas/product-blocks/ai`; (5) retain NO-GO for customer data / production until all independent gates and owner approvals pass. PR #164 is no longer a pending action.


**Срез:** 2026-12-26. **main:** `0be84292106b04046bd8529abe0de197321bc96d`. **Coordination до обновления:** `30ba387290e92d6a162eaa73cd2fc8ea2df003db`. **Полная SaaS-готовность:** NO-GO / не подтверждена.

## 1. Текущая позиция
- CORE (PR #127) и UI (PR #132) объединены в main. Старые refs `saas/w4-product-foundation` и `UI-frontend` отсутствуют; CORE/UI — роли, не действующие постоянные ветки.
- CI для main SHA `0be84292106b04046bd8529abe0de197321bc96d`: [run 51958690704](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51958690704) завершился success; 4/4 jobs PASS: quality/typecheck/lint/Vitest/AI dry-run/production build; security E2E R4/R4b/R5; entitlement projection PostgreSQL 16; entitlement projection PostgreSQL 17. Это не заменяет runtime/browser/SaaS acceptance.
- Статические проверки отдельных потоков и CI не равны combined authenticated browser acceptance или production readiness.
- `docs/audits/CORE_UI_ACCEPTANCE_PLAN_20261226.md` — план APP/AUTH/FLOW/TEN/LIFE/PLAN/AI/SEC/REL; фактические сценарии нового объединённого main не подтверждены run-report. Стартовые статусы NOT RUN.
- Owner status docs содержат исторические срезы и устаревшие имена веток; не переписывать историю, но использовать live refs и этот документ для текущей координации.

## 2. Порядок работ

### G0 — post-merge baseline — PASS
CI run 51958690704 завершился success на exact SHA `0be84292106b04046bd8529abe0de197321bc96d`; все 4 jobs PASS. Если main HEAD изменится — G0 повторить на новом SHA. CI PASS не закрывает runtime acceptance.

### P0-E — Storage topology/durability (первый архитектурный gate)
Подготовить ADR и owner choices: PostgreSQL как source of truth; durable commit-before-success; optimistic concurrency/versioning; object storage provider/region/encryption/ownership; transactional outbox/workers; PostgreSQL FTS; migration/release job и раздельные DB roles; backup/PITR/restore; data region и 152-ФЗ. Не выдумывать RPO/RTO, retention, capacity, provider или SLA.
Acceptance: два независимых процесса/pools; read-after-write; отсутствие lost updates; crash/restart; idempotent replay; blob ownership/GC; durable search rebuild; migration compatibility; backup/PITR restore; Tenant/Workspace isolation. Выход — ADR с вариантами, рисками и вопросами владельцу; только после owner decision отдельная инженерная задача.

### P0-D — Shared API contracts (параллельно)
Canonical DTO, error body/status, 409/conflict, idempotency/replay, retry, pagination, capability projection и consumer tests. Проверять реальные consumers на точных SHA. Перепроверить применимость CORE-UI-008/009 и UI-CORE-007 после merge; не считать старые handoffs автоматически активными.

### P0-A — Shared Auth/Session
Спроектировать и проверить cross-instance visibility, expiry, logout/revoke, rotation, concurrent sessions и failure behavior.

### P0-B — Tenant/Workspace fencing
Route/mutation inventory; единый Tenant status + membership + mapping + generation_epoch invariant на protected request, switch, API-key, provisioning и async paths. Negative tests: stale/future epoch, revocation, race/replay.

### P0-C — Authorization
Матрица route × method × principal × Tenant/Workspace scope × permission; cross-Tenant/cross-Workspace tests для member/admin/owner/platform operator и own/team/org. Server-side checks обязательны; UI visibility не является авторизацией.

### P0-UI — Authenticated acceptance
После стабильных P0 contracts и одобренной test identity: authenticated browser journeys, Workspace selection/switch, role-aware shell, mobile/responsive, keyboard/screen-reader/VoiceOver/NVDA/device review. Не запускать старую destructive UI fixture.

### P1 — SaaS vertical journeys
По одному срезу после нужных P0 gates: (1) Tenant registration/activation/first Workspace + membership; (2) Platform Operator; (3) Support delivery/read-ack/SLA/escalation только если реально реализовано; (4) SaaS Import/recovery; (5) SaaS AI: Tenant-scoped provider catalog, metering/reconciliation, credit conversion/settlement/expiry/unknown outcomes; (6) CRM grants/scope; (7) plans/subscriptions/quotas/payment lifecycle после утверждённой коммерческой модели.

## 3. Внешние и owner approvals
- TC-0201..TC-0205: реальный sanitized owner-approved Data Owner package и подтверждённые Tenant/Workspace/role mappings; синтетический validator не заменяет пакет.
- TC-W4-001/TAC/TM: shared DDL, migration, provisioning и route admission запрещены до signed digest/change ticket, baseline/backup/restore, DBA/Security approval, dedicated runtime role/DSN/TAC key и отдельной execution authorization.
- OAD-05 и commercial/AI decisions — письменные решения владельца/уполномоченных лиц.
- Production/staging, live payments, provider switch, OFQ-1 critical execution — только отдельное разрешение; по умолчанию DISABLED/DENY.

## 4. Сейчас запрещено
Не сливать Coordination в main; не rebasing/merge ради выравнивания счётчиков; не создавать постоянные старые CORE/UI refs без решения; не делать массовый cherry-pick; не запускать destructive UI fixture; не выполнять shared/staging/production DDL, route cutover, TM/TAC provisioning, live billing/payment/provider activation; не заявлять SaaS-ready по одному CI.

## 5. Формат каждой задачи
Уникальный ID, owner, role, source/target SHA, dependencies, blockers, scope/out-of-scope, acceptance criteria, test environment, evidence и safety/rollback notes. Сначала handoff/review, затем task branch от актуального main по явному заданию, затем отчёт и приёмка. Не смешивать аналитические документы и продуктовую реализацию.

## 6. Ближайшее решение
Сначала G0: получить окончательный CI на post-merge main. Параллельно подготовить P0-E Storage ADR и P0-D API contract inventory. Не начинать широкую реализацию SaaS до закрытия архитектурных и security gates.


## Модель параллельной работы CORE и DESIGN — утверждённая рекомендация 2026-12-26

Постоянные долгоживущие ветки CORE/UI больше не используются. `main` — общий продуктовый trunk. Для каждой ограниченной задачи агент создаёт отдельную короткоживущую ветку от проверенного live main: `core/<TASK-ID>-<slug>`, `design/<TASK-ID>-<slug>`, при необходимости `qa/<TASK-ID>-<slug>` или `security/<TASK-ID>-<slug>`. Один handoff/Task ID — одна ветка — один PR.

CORE и DESIGN могут работать параллельно, если scope не пересекается. До начала зависимых работ в Coordination фиксируются API/DTO/UX boundary, владельцы общих файлов и acceptance criteria. Общие файлы (AGENTS.md, shared types/DTO, schema/migrations, workflows, package/lockfiles, auth/session, design tokens) в каждый момент имеют одного назначенного редактора. Не создавать два PR, независимо переписывающих один общий файл.

Интеграция небольшими порциями: PR готовится рано, проверяется на актуальном main, проходит review и CI, затем вливается. После merge обычная task branch удаляется; PR/commit history остаётся в GitHub. Архивировать только значимые исходные audit snapshots/evidence. Coordination не merge/rebase в main.



## Текущая параллельная подготовительная волна

- CORE / STORAGE-001: core/STORAGE-001 — архитектурное исследование Storage, без изменения приложения. Prompt: PROMPT_CORE_STORAGE_001.md.
- DESIGN / UI-BASELINE-001: design/UI-BASELINE-001 — аудит UI и backlog, без изменения приложения. Prompt: PROMPT_DESIGN_UI_BASELINE_001.md.
- Общая модель ролей: AI_TEAM_MODEL.md.
- Governance: GITHUB_GOVERNANCE_PLAN.md.
- Обе ветки созданы от main@ddabd94066119565cd0fd932e4d9d0387c6c32a9; исполнители обязаны повторно сверить live refs перед началом.


## Актуализация после утверждения Master Development Roadmap — 2026-12-26

Главным планом последовательности платформенной разработки является [MASTER_DEVELOPMENT_ROADMAP.md](MASTER_DEVELOPMENT_ROADMAP.md). Этот файл сохраняет более ранние детальные next-step заметки и исторические SHA; при расхождении целевой последовательности, gates или текущих refs руководствоваться live Coordination, обязательным gate и Master Development Roadmap. Не переносить исторические статусы автоматически.

Текущая волна: CORE / STORAGE-001 и DESIGN / UI-BASELINE-001 — только анализ и архитектурные handoffs. Их task branches fast-forward обновлены до актуального на момент синхронизации main SHA `338685f285629ebe1a45ffdf2e6877d0f839a65e`. До начала работы каждый агент повторно проверяет live HEAD и выполняет `AGENT_MANDATORY_GATE.md`. Изменения продуктового кода, тестов, CI, конфигурации и инфраструктуры не входят в эти задания.


---

## Фактический результат STORAGE/UI review wave — 2026-12-26

### Сохранённые и принятые аналитические deliverables

Четыре handoff сохранены в `docs/coordination/handoffs/inbox/` ветки Coordination:
- `CORE-STORAGE-001.md` — аудит write-behind, process-local mirrors, blob/search/backup рисков.
- `DESIGN-UI-BASELINE-001.md` — исходная карта UI и SaaS пробелов.
- `CORE-STORAGE-002.md` — data map, Storage ADR proposal, реализационная декомпозиция.
- `DESIGN-UI-SCENARIO-MAP-001.md` — актуальная карта SaaS journeys, API consumers и UI dependencies.

Owner decisions записаны в `decisions/OWNER-STORAGE-DECISIONS-001.md`; Storage ADR baseline — `architecture/ADR-STORAGE-002.md`. Подробный статус и источники — в `HANDOFF_REGISTER.md`.

### Текущая очередность

1. **Закрыть документальный baseline:** эти четыре handoff приняты как анализ; это не runtime acceptance.
2. **P0-E / Storage:** следующий инженерный пакет — только после отдельного owner approval. Начинать с S2-00 inventory/contract freeze, затем отдельный S2-01 durable async mutation contract. Не объединять все STORAGE slices в одну большую задачу.
3. **P0-A/B/C/D:** параллельно согласовать Auth/Session, Tenant/Workspace fencing, Authorization и API/error/idempotency contracts с UI consumer map.
4. **UI:** не начинать широкую SaaS реализацию до подтверждения durable writes, auth/session, tenant fencing и authorization. Первый согласованный vertical slice определить после точных API contracts и test identity approvals.
5. **DR/RF:** вынести открытые owner choices по RPO/RTO, retention, RF providers, object storage, downtime и key custody отдельным decision brief с вариантами/стоимостью; числовые параметры не придумывать.

### Границы текущего статуса

- Никакой продуктовый код, тесты, workflow, migrations, runtime config или infrastructure не изменялись в этой review wave.
- CI, browser E2E, PostgreSQL runtime tests, backup/restore drills и RF deployment checks этой документальной волной не выполнялись.
- `main` не изменялся; Coordination — только документация и реестры.
- Реализация Storage/UI и production readiness остаются NOT ACCEPTED / NO-GO до соответствующих gates.

## Live repository audit refresh — 2026-12-26 22:56 +07:00

## Next steps after live repository audit

1. Keep main@338685f285629ebe1a45ffdf2e6877d0f839a65e as sole product baseline; do not recreate saas/w4-product-foundation or UI-frontend.
2. QA and SECURITY roles independently review Storage, Auth/Session, Tenant fencing, authorization and current UI journeys. QA is a role in AI_TEAM_MODEL, not a permanent branch.
3. CORE prepares a bounded Storage implementation task only after separate owner authorization; first slice must prove commit-before-success and commit-failure/crash/restart/read-after-write.
4. CORE/UI freeze API error/status/idempotency contract against current main and refresh consumer mapping.
5. Prepare authenticated browser acceptance only after approved test identities and safe disposable environment are confirmed; the 53 scenarios remain NOT RUN.
6. Resolve signed TC-0201..TC-0205 mappings and separately review TC-W4-001/TAC/TM gates.
7. Present costed RF/economy-DR options before owner decisions on RPO/RTO, retention, downtime and key custody.

No implementation, migration, route admission, deployment, merge or archive deletion is authorized by this audit. See REPOSITORY_AUDIT_20261226.md.
## Актуализация 2026-12-27 — после CORE P0 и DESIGN UI baseline

**Проверенные в отчётах refs:** main `a31262264c97db5b0fa04ea3b80563a5a239b660`; Coordination на старте отчётов `77555eeabf2ffe37362ead18cc56d00c02ea43e7`; PR #136 открыт, не слит. Перед каждым новым этапом проверить live HEAD заново.

### Статус и порядок
1. **CORE P0 preparation (без кода):** завершить полный реестр Tenant context / guard / Store / default consumers, детальную безопасную ALS границу, системный default access model, отдельную миграционную стратегию и HTTP+PostgreSQL acceptance matrix. Текущий отчёт подтвердил системную причину AUDIT-008/009, но окончательная декомпозиция ещё ожидается.
2. **DESIGN UI preparation (без кода):** уточнить UI-002 skip-link/focus ring и UI-003 кириллица/контраст с точными файлами и browser acceptance. Перед реализацией проверить актуальность инвентаризации относительно main@a3126226.
3. **Coordinator review:** сопоставить окончательный CORE handoff и DESIGN preparation handoff, зависимости и scope; обновить реестры и предложить владельцу небольшие implementation tasks.
4. **Owner authorization:** не начинать изменения кода, тестов, CI или создание task branches до отдельного одобрения владельцем конкретного этапа.
5. **Implementation/acceptance:** короткоживущие task branches от проверенного live main; один Task ID — один scope — один PR. Никакого merge в main без отдельного одобрения владельца.

### P0 security gate
AUDIT-008/009 остаются Critical/NO-GO. Требуется исправление общего Tenant/Workspace context boundary и fail-closed поведения, а не frontend filtering и не точечная правка одного endpoint. Системный default для публичного системного реестра отделить от пользовательских данных. Все Store consumers/API v1 проверить. Реальная HTTP + PostgreSQL проверка обязана доказать отказ cross-tenant CRUD/list/search/notifications/API v1, отказ spoofed/no-context и физическое разделение данных. Default data migration — отдельный план и отдельное разрешение; не запускать автоматически.

### UI ограничения
- App Shell сохраняем; переписывание legacy UI не планируется без доказанной необходимости.
- UI-001 E2E drift/API expectation updates не выполнять до подтверждения контрактов CORE.
- UI-002 и UI-003 можно рассматривать как независимые frontend-only slices после точной декомпозиции.
- UI-004 Workspace race и UI-005 AuthGate зависят от согласованных CORE auth/context contracts.
- Не начинать Tenant onboarding, membership, SaaS Import, SaaS AI, тарифы/квоты и коммерческую воронку до соответствующих API/security gates.

### Запреты
PR #136 не сливать без отдельного owner review/approval. Не выполнять миграцию default данных, изменения main, route admission, production/staging DDL, deployment, payments/provider activation или другие gated actions без отдельного письменного разрешения.


---

## Live refresh — ветки и следующий шаг — 2026-12-27

**Канонический реестр refs:** [LIVE_BRANCH_REGISTRY.md](LIVE_BRANCH_REGISTRY.md); он приоритетнее старых срезов в этом документе.

Live refs на момент обновления: `main@a31262264c97db5b0fa04ea3b80563a5a239b660`; `Coordination@e759dc085a93b7b710638bb30d0bf28c76cdc1f6`. Ни `saas/w4-product-foundation`, ни `design/UI-BASELINE-001`, ни `UI-frontend` не существуют. CORE/DESIGN preparation branches совпадают с main и не содержат самостоятельных implementation commits. Поэтому сейчас нет активных implementation task branches.

### Текущая очередь
1. CORE: завершить подробную P0 Tenant/Workspace isolation decomposition (без кода), затем передать координатору handoff с точными файлами, route/store inventory, рисками, предлагаемыми implementation slices и HTTP+PostgreSQL acceptance criteria.
2. DESIGN: передать точный UI-002/UI-003 handoff с файлами, reproduction steps и keyboard/browser + typography/contrast acceptance; не менять код/тесты без approval.
3. Coordinator: сверить оба handoff с live main и контрактами, обновить blockers/decisions/contracts/registers и сформировать ограниченные задачи владельцу на approval.
4. Owner: отдельно утвердить каждую implementation task и создание соответствующей task branch от live main.

### Обновление CI / аудита
На `main@a3126226` последний commit message сообщает, что исправление L1 matrix reference tag обеспечило 264/264 сценария на PostgreSQL 16 и PostgreSQL 17. Ранее неуспешные L1 jobs на аудиторской ветке PR #136 относятся к её собственному snapshot и не должны трактоваться как актуальный результат main. PR #136 остаётся OPEN / NOT MERGED и содержит важное независимое evidence: AUDIT-008 Critical и AUDIT-009 High подтверждены; не сливать без owner review.

**Ключевой security gate не изменился:** AUDIT-008/009 остаются подтверждёнными дефектами по runtime-аудиту; SaaS customer launch — NO-GO до системного исправления и независимой HTTP + PostgreSQL acceptance. Успешный L1 CI не закрывает Tenant isolation.


---

## Owner-approved execution order — 2026-12-27

**Current live baseline at approval:** `main@a31262264c97db5b0fa04ea3b80563a5a239b660`; `Coordination` before this update `326a9cef08c94f048e2d317f769d1aabdb216f1a`. Always re-check live refs before acting.

1. **CORE:** read-only P0-TI-00 only: prove production Next.js ALS request-boundary behavior, investigate module identity/duplication, prepare AST-backed exhaustive Store consumer inventory, define P0-TI-01..07 evidence/acceptance. No code/tests/CI/config/DB/SQL/DDL/infra changes, no task branch/PR, no tests or migrations.
2. **DESIGN:** owner approved only UI-002 (skip-link and keyboard focus visibility). One task branch `design/UI-002-skip-link-focus` from exact live `main` SHA if free; minimal scope, preserve App Shell, run relevant browser acceptance, open one PR to main; no merge/deploy. If branch exists or preflight mismatch, stop.
3. **UI-003:** diagnostic-only; no implementation branch or code changes.
4. **PostgreSQL:** CORE may prepare a written disposable fixture plan only. No DB creation/connection, SQL/DDL, fixtures or test execution until separate owner approval.
5. **Release gate:** AUDIT-008/009 remain critical and SaaS customer-data admission remains NO-GO until independent HTTP + PostgreSQL acceptance passes on exact SHA.

Full scope, prompts and acceptance requirements: [OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md](OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md).


---

## Next steps — live review after agent handoffs (2026-12-27)

1. **DESIGN / UI-002:** complete the dedicated `cd web && npm run build && npm run e2e:shell` acceptance against PR #137 exact head `0e71e0043be5fb44dbb783eb56d782a3016d8570`; attach screenshots/traces and manual Tab / Shift+Tab / Enter evidence. Keep PR open and unmerged.
2. **CORE / P0-TI-00:** request an owner decision for two separately bounded read-only activities: (a) isolated production Next runtime ALS identity diagnostic; (b) static TypeScript AST import/call-graph inventory. No DB fixture execution is included in this request.
3. After the above evidence, coordinator re-reviews P0-TI-00 and UI-002, updates acceptance status and proposes next bounded task(s) to owner.
4. Keep PR #136 open for owner audit review; do not merge it.
5. Keep AUDIT-008/009 and SaaS customer-data admission at NO-GO until systemic fix and independent real HTTP + PostgreSQL acceptance pass on an exact SHA.

No implementation, merge, migration, fixture, route admission or deployment is authorized by this status update.


---

## Актуализация единого launch-readiness реестра — 2026-12-27 (приоритет над старыми срезами выше)

Единый реестр двух аудитов, внешней AI Launch Readiness Roadmap, owner decisions и зависимостей: [SAAS_LAUNCH_READINESS_REGISTER.md](SAAS_LAUNCH_READINESS_REGISTER.md). Это living document; координатор обновляет его по handoff/PR/CI evidence. Не создавать параллельные dated copies.

### Live refs, перепроверенные при актуализации
- `main`: `bf9391cc7f2c772fd0f2587098a0793fb3f18394`.
- `Coordination` до документального обновления: `9cadf9454e012a55f7c8c96baa3171fb6f302bec`.
- PR #136: OPEN / NOT MERGED, audit-only.
- PR #137: OPEN / NOT MERGED; текущий HEAD `400b05fc196badbc473d77c95d5341b6069433db`.
- Compare `a3126226...` → `bf9391cc...`: только два audit archive файла добавлены; продуктовый код не изменён. Исторический source evidence относится к тому же product-code tree, но свежая runtime-проверка всё равно обязательна.

### Фактическое состояние ближайших задач
1. **CORE / P0-TI-00 — BLOCKED / PARTIAL.** Последний handoff подтверждает: AST TypeScript Program/TypeChecker не запускался; RT-ALS-01 не запускался; PostgreSQL fixture только paper plan. Причины: нет exact checkout/compiler/Next runtime в среде; DB/test execution запрещены текущим owner decision. CORE остаётся только в read-only scope; runtime/DB acceptance требует отдельного разрешения владельца.
2. **DESIGN / UI-002 — IMPLEMENTED IN PR, browser acceptance BLOCKED.** Последний browser retry handoff относится к старому PR HEAD `0e71e004...`; PR #137 теперь на `400b05fc...`. Старый CI/browser evidence не переносить на новый HEAD. DESIGN должен повторить preflight и browser acceptance на текущем PR HEAD; если среда недоступна — BLOCKED/NOT RUN. Не merge/deploy.
3. **UI-003 — diagnostic only.** Без реализации до отдельного решения владельца.
4. **AUDIT-008/009 — OPEN / NO-GO.** Никакого допуска реальных клиентских данных до независимого HTTP + PostgreSQL acceptance на точном SHA.

### Обязательная последовательность
- Сначала завершить разрешённые ограниченные CORE P0-TI-00 и DESIGN UI-002 acceptance; не начинать широкие фазы внешней roadmap автоматически.
- После handoffs координатор сверяет evidence и формирует отдельное предложение владельцу на следующий bounded scope/permissions.
- Любые code fixes, test/CI changes, DB connection/fixture, migrations, route admission, payments, merge и deployment — только после отдельного явного разрешения владельца.

---
## Branch-aware next actions — 2026-12-30

Этот блок заменяет прежнюю очередь, привязанную к PR #137 и старым CORE/DESIGN refs. Единственный актуальный список веток и точных SHA — LIVE_BRANCH_REGISTRY.md.

1. **DESIGN / PR #168:** продолжить исправления только в существующей ветке design/DESIGN-FINDING2-WS-PAY-20261229. Текущий exact HEAD 3a5be3849607860af8c29e39262b302dd33a329f: migrations PASS, CORE hosted FAILURE, CI e2e:shell FAILURE (AppSerif Cyrillic, skip-link, focus-ring color, /team redirect, Ctrl+K timeout); CORE hosted FAILURE из-за отсутствующего web/scripts/provision-postgres-test.mjs (Tenant/TXCORE skipped). UI-002 12/12 passed, evidence 24 files uploaded. UI audit run 52667794995 остаётся IN_PROGRESS. Сначала устранить реальные причины failure, затем повторить required checks на новом exact HEAD; проверить UI-002 artifacts и ручную accessibility приёмку.
2. **CORE / PR #172:** единственная активная ветка core/CORE-FIX-POSTGRES-PROVISIONING-20261230. На exact HEAD d7923f07efae9d34ff782cc299849800274b5af9 все пять проверенных workflow SUCCESS. Не создавать параллельный PR; дальнейшая работа только по новому конкретному заданию.
3. **PR #167 и #171:** закрыты без merge после переноса изменений в #168 и #172. Их исходные refs отсутствуют в live branch inventory.
4. **main:** текущий SHA c15ca8b6ab5675f7aba7fd9c8c42bfd10a545c48; не менять и не выполнять merge без отдельного разрешения.
5. DESIGN branch diverged от main (33 ahead / 33 behind); автоматический merge/rebase main не выполнять.

Статусы workflow привязаны к SHA и run IDs из LIVE_BRANCH_REGISTRY.md; перед действием повторно проверить live GitHub.

---

## Coordinator refresh — 2026-12-30 after PR #168 merge

Проверено через GitHub API непосредственно перед этим обновлением.

- Product baseline: `main@b93751331bd12a7b7e32db38946447afdaf5383e`. Это обычный merge commit PR #168; его первый parent — предыдущий main `116d888c95e53fb7ef787f8c6164c96ab69cba71`, второй parent — DESIGN head `6c6fe0835319742e2d840636efbeec4d4c44089f`.
- PR #168 `fix(design): consolidate workspace, billing and UI-002 accessibility`: CLOSED / MERGED; merge commit `b93751331bd12a7b7e32db38946447afdaf5383e`.
- PR #172 `CORE: restore fail-closed PostgreSQL provisioning on PG16/17`: CLOSED / MERGED; merge commit `2b4f353168c288c4a045cbc4c2119d3a9000ec23`.
- PR #167 and #171: CLOSED / NOT MERGED; their changes were consolidated into #168 and #172 respectively. Do not reopen or use their source refs as active work targets.
- Branch search returned no refs matching `design/DESIGN-FINDING2-WS-PAY-20261229` or `core/CORE-FIX-POSTGRES-PROVISIONING-20261230`. Treat both merged task branches as deleted/absent; their merged code and history remain in main. Do not recreate them.
- `Coordination` remains present and is the only target for coordination-document updates. No product files or main ref were modified by this documentation refresh.
- Exact pre-merge DESIGN HEAD `6c6fe083...`: CI run #52693437338 SUCCESS (16/16 jobs, including required PostgreSQL PG16/PG17 suites); UI audit run #52693437386 SUCCESS (PG16 and PG17). The UI audit reports still contain accessibility follow-up observations (PG16: 31 critical / 16 important snapshots; PG17: 31 critical / 15 important snapshots); workflow success is not a zero-findings claim.
- Post-merge push workflows on `b937513...` were observed IN_PROGRESS at verification time: CI run #52697274406 and CORE hosted end-to-end run #52697274530. Do not mark post-merge runs PASS until they complete and are checked.
- Active follow-up is documentation/status tracking only. Before any new implementation, re-read live branch inventory, current main and Coordination SHAs, open PRs, and exact-head workflow evidence. No new task branch or PR is authorized by this refresh.


---

### Актуальная очередь после post-merge проверки

1. Передать внешний prompt на независимый Tenant isolation evidence review; дождаться отчёта с классификацией 220 unresolved calls и coverage Store/worker/API v1.
2. Координатор принимает/отклоняет evidence; только после этого пересмотреть AUDIT-008/009 и customer-data admission. До отдельного owner decision — NO-GO.
3. Начать Storage S2-00 inventory/contract freeze; затем S2-01 durable async mutation contract, каждый отдельным scope/approval.
4. Параллельно закрывать authenticated UI journeys, accessibility follow-up, TC-0201…TC-0205/Data Owner mappings, TAC/TM approvals.
5. Затем production readiness: backup/PITR restore drill, DR, monitoring, incident response, RPO/RTO, retention, object storage/key custody, legal/privacy.

Не использовать устаревшие next actions, привязанные к PR #168/#172 или старым HEADs: оба PR merged, их task branches отсутствуют.


---

## Актуальный срез координатора — 2026-12-30 (supersedes all earlier operational snapshots)

**Проверено через GitHub API.** Product baseline: `main@b93751331bd12a7b7e32db38946447afdaf5383e`. Ветка `Coordination` — единственная разрешённая цель для этих документальных обновлений. Live branch inventory содержит только `main` и `Coordination`; открытых PR нет. PR #168 и #172 merged; PR #167 и #171 закрыты без merge, их исходные task refs отсутствуют. Не пересоздавать ветки и PR.

### Подтверждённое post-merge evidence на exact main SHA

- CI run [#52697274406](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52697274406): completed / success; обязательные PostgreSQL suites и quality/build jobs прошли, включая TXCORE PG16/PG17, SaaS schema/foundation/commercial runtime, Tenant lifecycle, SaaS AI credit runtime и migrations.
- CORE hosted E2E run [#52697274530](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52697274530): completed / success. Real-HTTP Tenant acceptance выполнен на PostgreSQL 16 и 17; оба job SUCCESS, каждый подтвердил **72 checks / 0 failures**. Проверены tenant/session/API-key boundaries, fail-closed при недоступности membership DB, cross-tenant direct-ID denial, operator grant boundaries и recovery/restart сценарии. Evidence artifacts: PG16 `18218516915`, PG17 `18218062706`.
- AST Compiler API audit job завершился SUCCESS, но это означает успешное выполнение сканера, а не полное доказательство coverage: в результате остаются **220 unresolved calls**. Метрики сканирования: 610 source files, 3,276 imports, 44,740 calls, 362 Store callsites, 416 Store factory calls, 180 route roots, 53 routes reach Store. Требуется независимая классификация unresolved calls и проверка Store/worker/API v1 coverage.
- UI audit до merge завершился SUCCESS на PG16/PG17, но отчёты содержат accessibility follow-up findings (PG16: 31 critical / 16 important snapshots; PG17: 31 critical / 15 important snapshots). Не трактовать workflow SUCCESS как нулевые findings или завершённую ручную accessibility приёмку.

### Текущие решения и очередь

1. **Tenant isolation evidence — PENDING INDEPENDENT EXTERNAL REVIEW.** Внешний ИИ проверяет точный main SHA, AST artifact, real-HTTP PG16/PG17 artifacts и полноту coverage. Он должен классифицировать 220 unresolved calls, выявить пробелы Store/worker/API v1, отделить доказанное от предположений и выдать PASS / PARTIAL / FAIL / BLOCKED с конкретными ссылками. До принятия отчёта координатором AUDIT-008/009 не закрывать.
2. **Customer-data admission — NO-GO pending independent review and owner decision.** Успешные real-HTTP тесты — сильное evidence, но не автоматическое разрешение на реальные клиентские данные.
3. **Storage:** следующий архитектурно-инженерный пакет после review — S2-00 inventory / contract freeze; затем отдельный S2-01 durable async mutation contract. Не объединять этапы и не начинать реализацию без отдельного owner approval.
4. **Other readiness:** отдельно продолжить authenticated UI journey acceptance, accessibility follow-up, Data Owner mappings TC-0201…TC-0205 and TAC/TM approvals, backup/PITR restore, DR, monitoring, incident response, RPO/RTO, retention, object storage/key custody и legal/privacy review.
5. Не менять `main`, не создавать task branches/PR, не выполнять DB/production actions и не менять route admission без отдельного явного разрешения владельца.



## Independent Tenant isolation review — 2026-12-30 (supersedes earlier review status)

External review result: **PARTIAL**. Real-HTTP Tenant acceptance remains PASS (72/72 on PG16 and PG17), but AUDIT-008/009 remain OPEN and customer-data admission remains NO-GO.

The AST artifact is now downloaded and available to the coordinator: workflow run #52697274530, artifact `core-ast-b93751331bd12a7b7e32db38946447afdaf5383e`, artifact ID `18218926717`, 921,148 bytes. It contains summary, call/import graphs, route-store reachability, source inventory, Store callsites and Store factories. Summary: 610 source files, 3,276 imports, 0 unresolved imports, 44,740 calls, 220 unresolved calls, 362 Store callsites, 416 Store factory calls, 180 route roots, 53 routes reaching Store; diagnostics=0.

Initial coordinator triage: 160/220 unresolved edges originate in tests and 60/220 in non-test source. Non-test edges include production modules/routes adjacent to tenant-sensitive boundaries, including `lib/server/api-keys.ts`, `lib/server/search/index.ts`, `lib/server/storage/postgres.ts`, AI provider/mail/Telegram paths, workspace routes/switch, payment webhook and SaaS product-block route. This is preliminary file-level triage, not a completed semantic classification; do not dismiss unresolved edges wholesale.

External review flags remaining acceptance gaps for workers/schedulers, AI knowledge isolation, CRM triggers, outbound event consumers, public routes, API-level cross-tenant search and non-Postgres driver fallback. These are unverified paths, not proven vulnerabilities.

### Updated next actions
1. Coordinator/engineering: classify all 60 non-test unresolved edges first, then remaining 160 test edges; link each to source/callsite and record whether tenant-sensitive, dynamically imported, callback/injected dependency, framework/library or analyzer limitation.
2. Add adversarial acceptance for worker context switching, AI knowledge isolation, CRM trigger boundaries and outbound event delivery; include public routes and API search where relevant.
3. Reassess AUDIT-008/009 only after evidence is attached and independently reviewed. Customer-data admission remains NO-GO until explicit owner decision.


## Tenant isolation remediation branch — 2026-12-30

- **Work branch:** `core/CORE-TENANT-ISOLATION-REGRESSION-20261230` (created directly from `main` at `b93751331bd12a7b7e32db38946447afdaf5383e`; initial branch HEAD verified at that SHA).
- **GitHub task:** [Issue #174 — Tenant isolation regression suite for F-01/F-02/F-03](https://github.com/avsuglobov/Var3-Qwen/issues/174).
- **Scope:** fix confirmed findings F-01 (worker lifecycle fence), F-02 (File/SQLite storage boundary / fail-closed Tenant runtime), and F-03 (public Widget AI usage attribution), with mandatory production-level regression tests. Also add adversarial coverage for public routes, API search, asynchronous outbound delivery, CRM/STT boundaries, and concurrent/restarted worker execution where supported by the real harness.
- **Required evidence:** deterministic tests against production code and PostgreSQL/HTTP boundaries; run relevant unit/type/lint checks and PG16/PG17 acceptance; record exact commit SHA, CI run URLs, test results, and remaining gaps. No mock may bypass the authorization boundary.
- **Guardrails:** work only in the named branch; no additional branch/PR, no force-push, no merge, and no changes to `main`. Do not mark AUDIT-008/009 resolved and do not lift customer-data admission NO-GO until fixes and independent evidence are reviewed.
- **Execution status:** task published in Issue #174 and GitHub Copilot was explicitly pinged; implementation/CI completion is **not yet verified**. Branch was still at its base SHA when last checked.
