# CORE CROSS-REVIEW — UI P0 PACKAGE DECOMPOSITION

**Дата:** 2026-12-26  
**Роль:** CORE — Architecture, Security, DB and System Changes  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Тип:** независимая read-only cross-review  
**Рекомендация:** **ACCEPT WITH GAPS**  
**Готовность к переносу:** **NO-GO** — отчёт UI можно принять как качественную frontend-декомпозицию с обязательными дополнениями; ни один вывод не разрешает перенос или route admission.

---

## 1. Проверенные refs и источники

### 1.1. Актуальные branch HEAD на момент проверки

Проверено повторным чтением Git refs, 2026-12-26:

| Ref | Фактический HEAD | Назначение |
|---|---|---|
| `main` | `2f3c312d6f779d6f13e76c212ec8cbb24e721d2f` | baseline |
| `UI-frontend` | `a424e2173cd90da873e426a7138dd3c6534d2456` | UI source |
| `saas/w4-product-foundation` | `fb77223a456086d5a4fbdd1543d0460416862f21` | текущая CORE working branch |
| `Coordination` | `bc61cbf99ba898cfed184c62166c00c1a4783f67` | coordination и UI report |

### 1.2. Отчёты и исходные code snapshots

| Документ / код | Ref | Проверка |
|---|---|---|
| UI decomposition | Coordination `bc61cbf99ba898cfed184c62166c00c1a4783f67`, `docs/coordination/handoffs/inbox/UI-P0-PACKAGE-DECOMPOSITION-RESULT.md` | файл присутствует; blob `6abc60e7b0a0ae9d02c38f1eef629e926b1f38eb` |
| CORE decomposition | CORE `fb77223a456086d5a4fbdd1543d0460416862f21`, `docs/coordination/handoffs/inbox/CORE-P0-PACKAGE-DECOMPOSITION-RESULT.md` | файл присутствует; blob `8c5fa5daeeaac526c64acca25c5bdd608653345b` |
| UI source snapshot | `a424e2173cd90da873e426a7138dd3c6534d2456` | совпадает с текущим UI HEAD |
| CORE code snapshot | `d9167b182e7834b15c46ec067194581534ce6164` | исходный code SHA, использованный обоими decomposition reports |
| CORE current HEAD | `fb77223a456086d5a4fbdd1543d0460416862f21` | содержит decomposition/review documentation; product-code snapshot для этой проверки остаётся `d9167b…` |

CORE report подтверждает, что переход от code snapshot `d9167b…` к более поздним documentation commits не менял продуктовый код. В этой cross-review я не приписываю UI/CORE code snapshot более поздние изменения, если они не присутствуют в указанных refs.

### 1.3. Coordination governance

Повторно прочитаны на текущем Coordination HEAD:
- `docs/coordination/README.md`
- `WORKSTREAMS.md`
- `INTEGRATION_CONTRACTS.md`
- `HANDOFF_REGISTER.md`
- `DECISIONS.md`
- `BLOCKERS.md`
- `INTEGRATION_STATUS.md`
- `BASELINE.md`

Подтверждены правила: CORE и UI меняют только свои рабочие ветки; shared contracts согласуются до изменения; Coordination не является веткой разработки приложения; Draft PR и branch-level CI не означают production readiness; merge/rebase/cherry-pick и route admission требуют отдельного решения владельца.

**Замечание о свежести Coordination metadata:** в исторических appended sections `INTEGRATION_CONTRACTS.md`, `HANDOFF_REGISTER.md`, `BLOCKERS.md`, `INTEGRATION_STATUS.md` и `BASELINE.md` ещё встречаются более ранние refs main `749a4048…`, CORE `857578d…`, UI `c87ed736…`. Они не совпадают с текущими Git refs, приведёнными в таблице 1.1. Для этой проверки приоритет имеют повторно прочитанные refs; старые значения следует считать историческим снимком, а не текущим HEAD.

---

## 2. Краткое резюме для владельца

UI-декомпозиция в целом технически зрелая: она отделяет legacy UI от SaaS consumers, не считает client-side visibility границей безопасности, корректно выделяет generation-epoch discrepancy, описывает divergent shared API contracts и различает static CI от authenticated browser acceptance.

**Подтверждаю как корректные основные выводы UI:**
1. UI P0-01…P0-05 — это frontend-пакеты и потребители, а не замена серверной реализации.
2. Authenticated account/session не равны Tenant membership и Workspace context.
3. Workspace selector потребляет серверную lifecycle projection; capability flags — только подсказка UI, не разрешение на mutation.
4. Tenant Admin/member и Platform Operator должны проверяться сервером независимо.
5. Основной resolver `resolveTenantRequestContext()` не проверяет равенство `scope_generation_epoch` и `generation_epoch`; UI не может исправить это на клиенте.
6. Legacy `/agents` не является SaaS AI editor; legacy Leads import не является SaaS Import UI.
7. В проверенном UI snapshot не найден consumer Tenant registration, SaaS Import или `GET /api/saas/product-blocks/ai`.
8. UI static CI PASS и CORE PostgreSQL CI PASS не являются authenticated UI acceptance и не доказывают production admission.
9. Текущий audit fixture из UI source tree опасен для произвольного запуска: он выполняет `TRUNCATE … CASCADE`, удаляет `.data` и создаёт SaaS identities/mappings прямым SQL.

**Главный пробел UI-карты:** в ней нет отдельной явной зависимости от CORE P0-E Storage и обязательного решения по multi-instance topology. Это не означает, что UI обязан владеть Storage-кодом. Но общий migration map не может безопасно подключать Auth, Tenant и tenant-scoped consumers, пока Storage topology и session authority остаются неразрешёнными.

**Рекомендация:** принять UI decomposition с дополнениями (ACCEPT WITH GAPS). Общий перенос — NO-GO до закрытия storage topology, generation fencing, shared API contract и authenticated acceptance gates.

---

## 3. Таблица замечаний к UI-декомпозиции

Серьёзность:
- **BLOCKER** — не позволяет безопасно переносить/включать зависимый пакет.
- **HIGH** — существенный security/architecture/contract gap, требующий решения до acceptance.
- **MEDIUM** — неполная карта, sequencing или критерии; исправить до фиксации единого migration register.
- **LOW** — уточнение доказательств/терминологии, не блокирует само по себе.

| ID | Пакет | Замечание | Доказательство | Серьёзность | Требуемое решение |
|---|---|---|---|---|---|
| XR-01 | Общая P0-карта / Storage | UI не выделил CORE Storage как отдельную P0-зависимость и не сделал topology decision явным gate перед Auth/Tenant. Storage встречается только косвенно в импортном upload boundary и в CI caveat. | CORE: `web/lib/server/storage/postgres.ts` описывает process-local mirror/write-behind и one-process-per-database; `web/lib/server/store.ts` — process-local singleton; CORE report §§7–8, строки 483–600, 610–623. UI report §§4–6, P0-01…05 и P1-10. | **BLOCKER** | Добавить в общий migration map cross-cutting CORE P0-E Storage gate. Зафиксировать deployment topology. До доказательства multi-process consistency не объявлять storage/auth/Tenant package готовыми для multi-instance SaaS. Storage остаётся CORE-owned, не UI package. |
| XR-02 | Tenant / Workspace; Authorization | UI обнаружил отсутствие epoch predicate в `resolveTenantRequestContext()`, но не отметил второй mutation path: `provisionTenantWorkspace()` также повторно проверяет Tenant Admin membership без `scope_generation_epoch = generation_epoch`. | CORE `web/lib/server/tenant-context.ts`: SQL resolver joins active Tenant, active membership и approved mapping, но не сравнивает epoch; вызывается через `resolveRuntimeTenantRequestContext()` и guards/switch path. CORE `web/lib/server/tenant-control-plane.ts`: `provisionTenantWorkspace()`; CORE report §4, строка 240. Контраст: `tenant-first-workspace.ts` включает epoch predicate. | **BLOCKER** | Единый authoritative resolver/permission predicate для всех request и mutation paths. Добавить negative tests для stale/future epoch, revocation, activation/suspension race и дополнительного Workspace provisioning. Не считать UI acceptance возможным до закрытия. |
| XR-03 | Auth / Session | UI правильно требует различать account session и Tenant membership, но недостаточно явно отражает фактическую session authority: users/sessions хранятся в `.data/secrets.json`, а не в shared DB/session service. Это связано с Storage topology и multi-instance revocation. | CORE `web/lib/server/auth.ts` использует `readAuthBlock/writeAuthBlock`; `web/lib/server/secrets.ts` хранит auth block в file-backed secrets. CORE report §3, строки 86–180. UI report P0-02, строки 132–179. | **HIGH** | Дополнить Auth card: persistence source, instance visibility, expiry/revocation consistency, file migration/rollback, CSRF/origin policy. Связать readiness с XR-01 и доказать revocation на каждом app instance. |
| XR-04 | Authorization | UI указывает, что каждая mutation должна быть повторно авторизована сервером, и просит permission matrix, но пока не требует полной route × method × principal × Tenant/Workspace scope × permission матрицы как обязательного transfer artifact. | CORE guards в `web/lib/server/auth.ts`; Tenant resolver в `tenant-context.ts`; service recheck в `tenant-control-plane.ts` и `tenant-first-workspace.ts`; `web/tests/tenant-route-guard-inventory.test.ts` — статическая классификация handlers, не runtime proof. CORE report §5 и blockers. | **HIGH** | Добавить матрицу для каждого API method/mutation: anonymous/account, Workspace role, Tenant role, Platform Operator grant, scope, transaction/service recheck и negative test. Отдельно доказать, что account role `admin/manager/viewer`, Tenant role `tenant_admin/member`, Workspace role и Platform Operator grant не наследуются друг от друга. |
| XR-05 | Shared API / Error boundary | UI правильно фиксирует divergent `types.ts` и `error-catalog.ts`, но общий пакет ещё не имеет одного утверждённого canonical contract. Fallback HTTP 409 → `duplicate` способен неверно классифицировать неизвестный конфликт; известный body code сохраняется даже при потенциальном status mismatch. | UI/CORE blobs: `web/lib/api/types.ts` UI `2411e22f…`, CORE `fe4767aa…`; `error-catalog.ts` UI `4a202003…`, CORE `b7cb2f9…`; `rest-adapter.ts` одинаковый blob `166ac365…`. CORE `error-catalog.ts`: `409: "duplicate"`; CORE report §6. | **HIGH** | Contract-first diff; согласовать canonical ApiErrorCode, body envelope, HTTP mapping, mismatch handling, Retry-After и endpoint-specific idempotency/replay. Не выбирать UI или CORE blob автоматически. |
| XR-06 | Authenticated UI fixture / CI | Формулировка UI «fixture policy не допускает synthetic identities» слишком широкая и не соответствует действующему owner approval. Разрешена узкая локальная disposable fixture с synthetic Tenant/Workspace/User через HTTP lifecycle endpoints, только в локальной PostgreSQL `aiws_audit` при всех safety gates. Однако UI fixture `web/e2e/lib/audit-fixture.mjs` — не эта разрешённая реализация: она делает прямой SQL seed Tenant/mapping/membership/operator grant, выполняет `TRUNCATE … CASCADE` и удаляет `.data`. | Coordination `handoffs/inbox/CORE-UI-006.md`, blob `7c7b3062…`: owner approval; gates `AIWS_TEST_FIXTURE_OWNER_APPROVED=1`, `AIWS_TEST_FIXTURE_ENABLED=1`, `AIWS_DB_DRIVER=postgres`, localhost app/DB, DB name ровно `aiws_audit`; lifecycle через HTTP, прямой SQL только для Operator grant + audit. UI `web/e2e/lib/audit-fixture.mjs`: direct SQL + truncate + `rmSync(.data)`. | **BLOCKER** | Исправить формулировку: synthetic identities разрешены только в узком локальном scope. Не запускать текущий UI fixture. Для acceptance использовать одобренную CORE fixture из `web/scripts/ui-audit-fixture.mjs` после проверки наличия/совместимости в точных ветках и обязательных gates; destructive UI fixture — redesign отдельно. |
| XR-07 | SaaS Shell / Authorization | UI верно отмечает отсутствие Support/Platform в NAV_GROUPS и отсутствие browser role-isolation acceptance. Но P0-05 не должен трактовать shell route visibility как authorization; privileged routes должны иметь серверные guards независимо от навигации. | UI report P0-04/P0-05; `web/app/(app)/platform/tenants/page.tsx`, `web/components/platform/pending-tenants-view.tsx`; CORE `guardStrictPlatformOperatorApi` и pending/activation route tests. UI shell/a11y route list исключает Support и Platform. | **HIGH** | Сохранить owner decision о размещении privileged navigation отдельно; включить прямой URL, 401/403 и mutation denial browser tests. Наличие/отсутствие ссылки не является security control. |
| XR-08 | P0 sequencing | Порядок UI API → Auth → Tenant → Authorization → Shell логичен для frontend consumer development, но не отражает CORE архитектурную prerequisite: Storage topology — первый architecture gate; Auth зависит от выбранной topology. | CORE report §8, строки 665–672: P0-E Storage decision → P0-A Auth → P0-B Tenant → P0-C Authorization; P0-D API contracts можно разрабатывать параллельно. | **HIGH** | Разделить «порядок разработки UI» и «порядок допуска к переносу»: Storage decision first; API contract work parallel; затем Auth, Tenant/Workspace, Authorization, Shell. |
| XR-09 | DTO / Workspace consumer | UI корректно перечисляет поля, которые реально читает selector, но следует разделять поля потребителя и полный ответ API: CORE discovery service формирует workspace `id/name/slug/plan/createdAt`, тогда как selector selection model использует `id/name`. | UI `web/lib/workspace-selection.ts`, `workspace-switcher.tsx`; CORE `web/lib/server/tenant-context-store.ts:listRuntimeTenantWorkspaces`; `GET /api/workspaces`. | **MEDIUM** | В общей contract card отдельно записать response schema и consumer-used fields; не объявлять неиспользуемые поля UI dependency. Добавить schema contract test. |
| XR-10 | CI / Acceptance | UI отчёт в целом различает static CI, authenticated browser acceptance и production admission. Нужно сохранить это различие в общем migration register и не называть P0 «проверенным» только по Vitest/PG CI. | UI static run `51915488002` PASS на UI SHA; CORE TC/TX run `51943963388` PASS на CORE SHA; UI audit run `51943971694` SKIPPED. UI report §3. | **HIGH** | Для каждого package status отдельно хранить implemented / static-tested / route-tested / authenticated-browser-accepted / visually-a11y-accepted / integrated / production-admitted. Current evidence не проходит последние стадии. |
| XR-11 | SaaS AI / Accounting | UI правильно не выдаёт legacy `/agents` за SaaS AI consumer и не утверждает, что AI accounting UX готов. В общей карте нужно прямо сохранить CORE distinction: provider usage capture ≠ credit debit/settlement. | CORE `web/lib/server/saas/ai-provider-usage-runtime.ts`; CORE report §1 и dependency matrix: usage capture не является credit debit/settlement. UI P1-11. | **MEDIUM** | SaaS AI UI оставить P1/DEFER до provider catalog, secret lifecycle, action permissions и owner-approved AI credit ledger/conversion/overage contract. Не включать AI accounting в обязательный P0 implementation. |
| XR-12 | Provenance / Coordination | UI report корректно указывает UI/main/CORE code SHAs, но его Coordination source SHA `47957220…` уже не является текущим Coordination HEAD, где размещён сам отчёт. | UI report §2; текущая Coordination ref `bc61cbf99ba898cfed184c62166c00c1a4783f67`. | **LOW** | В следующих отчётах явно различать Coordination snapshot, использованный при анализе, и commit, в котором опубликован отчёт. Не менять задним числом исторический отчёт. |

---

## 4. Подтверждённые совпадения UI и CORE

| Область | Совпадение | Вывод |
|---|---|---|
| Auth / Session | UI распознаёт legacy auth gate и необходимость отдельной SaaS session acceptance; CORE подтверждает file-backed auth/session authority. | Верно по направлению; UI card требует дополнить persistence и multi-instance details. |
| Tenant / Workspace | UI перечисляет GET workspaces, switch, first Workspace и additional Workspace; lifecycle enum и capabilities совпадают с CORE projection. | Потребитель найден и правильно классифицирован как implemented, но не authenticated-accepted. |
| Generation epoch | UI обнаружил отсутствие сравнения epoch в `resolveTenantRequestContext()`. | Подтверждённый кодовый gap, не доказанный exploit. |
| Authorization | UI говорит, что capability flags — presentation guidance, а mutation должна re-authorize server-side. | Полностью соответствует CORE принципу. Требуется route-level matrix/evidence. |
| Platform Operator | UI отделяет pending Tenant queue/activation от обычного Tenant Admin/member доступа. | Правильная граница; strict grant должен оставаться независимым. |
| Shared API | UI нашёл divergence типов/error catalog и одинаковый `rest-adapter.ts`. | Blob evidence совпадает с CORE decomposition. |
| Legacy / SaaS | `/agents` и Leads batch импорт правильно классифицированы как legacy consumers; SaaS AI/Import routes не представлены как готовые UI. | Подтверждается проверенными UI entry points. |
| Tenant registration | UI сообщает об отсутствии registration page/consumer и отдельно описывает CORE POST route. | Подтверждается просмотренным UI source tree. |
| Acceptance | UI static CI PASS не назван authenticated acceptance; UI audit skipped не назван PASS. | Корректная классификация доказательств. |
| Audit fixture | UI обнаружил direct SQL/truncate path и запретил его запуск. | Вывод по текущему fixture верен; blanket wording о запрете всех synthetic identities нужно сузить согласно XR-06. |

---

## 5. Пропущенные или недостаточно выраженные CORE-зависимости

1. **Storage / deployment topology.** CORE P0-E отсутствует как явный cross-cutting gate UI P0 map. До выбора topology нельзя подтвердить multi-instance safety ни для storage write-behind, ни для file-backed sessions.
2. **Shared session authority.** Auth users/sessions находятся в secrets file. Нужны общая видимость session state, cross-instance revocation/expiry и migration plan.
3. **Generation fencing во всех путях.** Помимо request resolver, проверить additional Workspace provisioning service. Projection-level epoch check не заменяет request/mutation authorization.
4. **DB transaction/race semantics.** Для activation, first/additional Workspace, membership revocation и mapping изменения нужны negative/race tests; успешная PG lifecycle suite не покрывает автоматически все stale/future epoch сценарии.
5. **Migration authority.** App startup `web/lib/server/storage/pg-migrations.ts` и TXCore `infra/txcore/migrations/TC-0101…TC-0108` — отдельные миграционные области. UI не обязан их реализовывать, но общий transfer plan должен исключить смешение и несанкционированное применение.
6. **Route-level permissions.** Нужна полная матрица методов/операций, principal и scope, включая Platform Operator, Tenant Admin/member и Workspace admin/manager/viewer.
7. **Durable async infrastructure.** Process-local search debounce/write queue не являются durable outbox/worker. Это downstream infrastructure dependency для фоновых SaaS процессов, не обязательная UI P0 feature.
8. **AI commercial accounting.** Provider usage capture не означает списание credits или settlement. Это downstream gate для monetized SaaS AI UX, не повод искусственно расширять P0.
9. **External Data Owner / OAD-05.** TM/TAC и реальные identity mappings не являются blanket prerequisite для каждого Greenfield P0 route; они остаются route-specific gates для imported/mapped identities и соответствующих TXCore paths.

---

## 6. Границы P0 и P1 — рекомендуемая интеграционная карта

### P0 — обязательные foundation gates

| Пакет | Владелец | Статус по cross-review | Условие перехода |
|---|---|---|---|
| P0-E Storage topology/runtime | CORE | BLOCKED | Решение one-process vs multi-instance; при multi-instance — устранить/заменить process-local snapshot write-behind и доказать runtime consistency, recovery и backup. |
| P0-D Shared API / DTO / errors | CORE producer + UI consumer reviewer | CONTRACT ALIGNMENT | Один canonical DTO/error spec, contract tests, status mismatch и retry/idempotency semantics. Можно анализировать параллельно с Storage. |
| P0-A Auth / Session | CORE | REWORK | Shared identity/session authority, revocation consistency, CSRF/origin/cookie/proxy policy, legacy migration plan. |
| P0-B Tenant / Workspace | CORE | BLOCKED | Единственный epoch invariant для request и mutation paths, lifecycle/race tests, approved mapping boundary. |
| P0-C Authorization | CORE | BLOCKED | Route/action matrix, separate principal/role scopes, runtime negative tests и service-level checks. |
| P0-UI Shell / consumers | UI | AFTER CORE GATES | Authenticated route behavior, stale-context handling, direct URL guards, mobile/a11y acceptance. |

### P1 — продуктовые consumers

- Platform Operator queue: consumer уже существует; подключать после Auth/Authorization acceptance, strict grant и browser role-isolation.
- Tenant registration: UI consumer не найден; отдельное решение продукта о self-service flow и pending state.
- Support: ticket intake/read существует частично; delivery/read-ack/SLA/admin lifecycle — отдельные контракты.
- CRM/Leads: сохранять legacy baseline, пока не принято решение о Tenant-vs-Workspace data scope.
- SaaS Import: consumer не найден; требуется upload/job/row outcome/replay contract.
- SaaS AI: consumer не найден; `/agents` остаётся legacy. Provider catalog/secret lifecycle/action authorization и AI credits contract — отдельные gates.
- Tenant organization settings/membership administration: consumer не найден; нужен отдельный membership CRUD/invite/role/scope contract.
- AI accounting, durable worker/outbox и Data Owner import/mapping не включать в P0 UI shell; сохранять как отдельные downstream/server packages.

---

## 7. Общие файлы и ownership

| Файл | Текущая граница | Решение по ownership |
|---|---|---|
| `web/lib/api/types.ts` | Shared CORE ↔ UI public DTO/type contract; blobs различаются | CORE — producer/steward server DTO; UI — consumer reviewer. Один canonical spec и согласованный change owner на каждую правку. |
| `web/lib/api/error-catalog.ts` | Shared public error code/status contract; blobs различаются | CORE — canonical server code/status semantics; UI — client fallback/retry/UX consumer review. |
| `web/lib/api/rest-adapter.ts` | UI client transport boundary; blobs совпадают | UI owns client adapter behavior; CORE reviews envelope compatibility. |
| `web/lib/server/store.ts` | Server storage/runtime | Только CORE. UI не переносит свою копию и не редактирует server store. |
| `web/lib/server/storage/**` | PostgreSQL drivers, migrations, blobs, search | Только CORE. |
| `web/lib/server/auth.ts`, `tenant-context.ts`, `tenant-context-store.ts` | Server identity, Tenant resolver, guards/projection | Только CORE. |
| `web/lib/server/workspaces/context.ts` | Backend request context / AsyncLocalStorage | Только CORE; UI consumes response behavior, не переносит server helper. |
| `web/lib/workspace-selection.ts` | Client selection state | UI-owned; зависит от принятого server DTO. |
| `web/components/layout/workspace-switcher.tsx` | UI consumer | UI-owned; capability flags не заменяют server authorization. |
| `AGENTS.md` | Shared governance; divergent branch versions | Canonical root policy определяет владелец/Coordinator. Ни CORE, ни UI не перезаписывает копию другой стороны. |
| `.github/workflows/ui-audit.yml` | Shared CI artifact; branch versions differ | Совместный review: CORE отвечает за DB/identity/safety gates, UI — за browser phases/scenarios; workflow changes только после явного согласования. |
| `web/e2e/lib/audit-fixture.mjs` и audit scripts | Joint test boundary | Текущий destructive fixture не использовать; redesign/замена отдельной задачей. |

**Важно:** одинаковый blob `rest-adapter.ts` не делает согласованными разные `types.ts` и `error-catalog.ts`. И наоборот, согласование DTO не даёт UI права менять CORE server store или auth guards.

---

## 8. Отдельные блокеры

| ID | Блокер | Зависимые пакеты | Что закроет |
|---|---|---|---|
| B-01 | Storage topology и multi-instance consistency не приняты | Storage, Auth, Tenant, все SaaS data consumers | Owner topology decision + runtime multi-process write/read/recovery tests; либо явное ограничение topology и соответствующее deployment enforcement. |
| B-02 | Epoch fencing отсутствует в основном request resolver и additional Workspace provisioning path | Tenant, Workspace, Authorization | Единый resolver/service predicate + stale/future epoch, revocation и race tests. |
| B-03 | Auth/session file-backed, shared revocation не доказана | Auth, Tenant, Authorization | Shared session design и cross-instance acceptance. |
| B-04 | Shared API types/error catalog divergent | Все UI API consumers | Contract diff, canonical spec, paired tests и consumer review. |
| B-05 | Нет полной runtime route-to-principal/scope permission matrix | Authorization, Shell, Platform, Tenant consumers | Полная матрица и negative runtime tests по каждому mutation route. |
| B-06 | Текущий UI audit fixture разрушителен и не соответствует разрешённой fixture модели | Authenticated UI acceptance | Не запускать; перейти на owner-approved lifecycle HTTP fixture при выполнении всех local-only gates либо подготовить отдельный безопасный redesign. |
| B-07 | Authenticated browser, visual, responsive и screen-reader acceptance не подтверждены | Все UI P0 | Exact-SHA browser acceptance на разрешённых identities, route matrix, mobile/keyboard/VoiceOver/NVDA evidence. |
| B-08 | Production route admission и external mapping approvals отсутствуют | Production rollout / route-specific TXCore paths | Отдельные owner approvals, OAD-05/identity crosswalk и route-specific admission; CI PASS не заменяет эти решения. |

---

## 9. CI и фактический уровень доказательств

| Проверка | Run | SHA | Статус | Что подтверждает / чего не подтверждает |
|---|---|---|---|---|
| UI W-4 static acceptance | [51915488002](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51915488002) | UI `a424e217…` | PASS | TypeScript, lint, Vitest, focused Workspace selection, color checks, build. Не authenticated UI E2E и не visual/device acceptance. |
| CORE W-4 TC/TX PG16/PG17 | [51943963388](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943963388) | CORE `d9167b…` | PASS | Disposable PG lifecycle/TC/TX/RLS suites. Не multi-instance runtime consistency и не authenticated browser acceptance. |
| CORE main CI | [51943971561](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943971561) | CORE `d9167b…` | PASS | Typecheck, lint, Vitest, build, security E2E и указанные PG jobs. Не production admission. |
| CORE W-0.1 migration PG16/PG17 | [51943971576](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943971576) | CORE `d9167b…` | PASS | Конкретные migration tests на ephemeral PG16/17. Не разрешение на staging/production migrations. |
| UI audit companion | [51943971694](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943971694) | CORE `d9167b…` | SKIPPED | Не считать PASS или authenticated acceptance. |

Статусы нельзя смешивать:
- **CI PASS** — конкретные job steps прошли на конкретном SHA.
- **Authenticated UI acceptance** — реальные browser flows с разрешённой тестовой identity и проверкой серверных ролей.
- **Production admission** — отдельное owner/architecture/security решение с выполненными external gates.

Ни один из перечисленных CI runs не доказывает все три уровня одновременно. В рамках cross-review новые тесты, workflow, browser E2E и fixtures не запускались.

---

## 10. Tenant registration, SaaS Import и SaaS AI consumer

Проверка UI source tree `UI-frontend@a424e217…` подтверждает формулировки UI report:

| Функция | Наличие UI consumer | Фактическое положение |
|---|---|---|
| Tenant registration | **Не найден** | CORE route `POST /api/tenants/register` существует; UI form/page/consumer в просмотренном UI snapshot не найден. Legacy onboarding wizard — onboarding AI assistant, не Tenant registration. |
| SaaS Import | **Не найден** | UI `import-card.tsx` использует legacy client-side parse/mapping и `POST /api/collections/leads/batch`; SaaS onboarding/import job consumer не найден. |
| SaaS AI | **Не найден** | `/agents` использует legacy `/api/collections/agents` и `/api/ai/*`; consumer `GET /api/saas/product-blocks/ai` не найден. |
| Tenant membership administration | **Не подтверждён** | Legacy `/api/auth/users*` и Team UI не равны Tenant membership invite/role/revocation/ownership UI. |

Это вывод по указанному UI branch snapshot и просмотренным entry points, а не утверждение о невозможности существования иных незамеченных consumer paths.

---

## 11. Предлагаемая очередность интеграции

1. **P0-E Storage topology decision (CORE, first architecture gate).** Утвердить topology и допустимую consistency model. Если SaaS должен поддерживать несколько app instances, закрыть process-local mirror/write-behind и доказать межпроцессную согласованность. Если временно допускается один process per DB, это должно быть явным deployment constraint, а не неявным комментарием в коде.
2. **P0-D Shared API contract (CORE producer + UI review, параллельно).** Свести `types.ts` и `error-catalog.ts`, согласовать DTO/error/retry/idempotency semantics.
3. **P0-A Auth/Session (CORE).** Увязать session authority с принятой Storage topology; подтвердить shared identity, revocation, expiry, CSRF/origin/cookie policy.
4. **P0-B Tenant/Workspace (CORE).** Закрыть epoch predicate на request, switch и provisioning paths; подтвердить lifecycle DTO и race behavior.
5. **P0-C Authorization (CORE).** Route/action matrix, independent Platform Operator grant, Tenant/Workspace scopes и negative runtime tests.
6. **P0-UI Auth + Workspace + role-aware states (UI).** Подключать только к точному согласованному CORE SHA; провести authenticated browser acceptance на разрешённой fixture.
7. **P0-UI SaaS Shell/navigation (UI).** После серверных gates, включая direct URL denial, Support/Platform navigation decisions, mobile/a11y.
8. **P1 consumers.** Platform Operator queue, Support, Tenant registration, SaaS Import, SaaS AI, Tenant organization settings — каждый по собственному API/permission/acceptance gate.

Это порядок интеграционного допуска, а не запрет параллельно готовить UI или contract docs.

---

## 12. Условия принятия UI-декомпозиции

UI decomposition можно считать **ACCEPT WITH GAPS**, если в единой карте Coordinator зафиксирует все следующие уточнения:

- [ ] Добавлен CORE P0-E Storage как cross-cutting prerequisite, хотя Storage code остаётся вне UI ownership.
- [ ] Auth card дополнена file-backed session source и multi-instance revocation gate.
- [ ] Tenant/Workspace card включает epoch enforcement не только в request resolver, но и в provisioning mutation path.
- [ ] Authorization card требует route × method × principal × scope × permission matrix и runtime negative tests.
- [ ] Shared API contract содержит один canonical DTO/error mapping и endpoint-specific retry/idempotency.
- [ ] Fixture wording уточнён: local synthetic identities разрешены только в точном CORE-UI-006 scope; текущий UI destructive fixture не запускается.
- [ ] CI, authenticated browser acceptance, visual/a11y acceptance, integrated status и production admission остаются отдельными статусами.
- [ ] P0 order разделяет Storage architecture gate и параллельную contract-first работу.
- [ ] P1 registration/import/AI/member-governance consumers остаются явно отсутствующими, пока не реализованы и не приняты.

**До закрытия B-01…B-07 перенос P0 пакетов в целевую интеграционную ветку не рекомендуется.** B-08 остаётся отдельным production/route-admission gate.

---

## 13. Owner / Coordinator decisions

1. Подтверждается ли multi-instance/multi-host topology как обязательная цель первой SaaS поставки? Если да, текущий PostgreSQL snapshot write-behind требует redesign до переноса.
2. Если временно допускается one-process-per-database, кто и где обеспечит deployment enforcement, failover и запрет второго writer process?
3. Подтверждается ли единый epoch invariant `scope_generation_epoch = generation_epoch` для каждого authenticated Tenant request и mutation?
4. Кто утверждает canonical `types.ts` / `error-catalog.ts` contract после CORE producer и UI consumer review?
5. Должен ли P0-E Storage быть отдельной строкой общего migration register до Auth/Session?
6. Подтверждается ли использование именно CORE-UI-006 fixture, а не текущего UI `audit-fixture.mjs`, для локальной authenticated acceptance в `aiws_audit`?
7. Кто принимает route-level authorization matrix и определяет scope ролей account/Tenant/Workspace/Platform Operator?
8. Какой owner-approved статус будет считаться достаточным для P0 UI acceptance отдельно от CI PASS и production admission?

---

## 14. Ограничения выполненной проверки

**Выполнено:** повторно установлены HEAD и расположение документов; прочитаны UI и CORE P0 reports; повторно прочитаны Coordination governance/status docs; проверены ключевые server resolver, lifecycle projection, auth/session source, workspace routes, storage driver, UI Workspace consumer/selection и audit fixture; сверены CI run links/status claims.

**Не выполнялось:** product code/test/workflow/config/SQL/migration/infra edits; запуск тестов, workflow, browser E2E или fixture; изменение трёх inventory registers; merge/rebase/cherry-pick; создание веток; изменение main/UI/Coordination; согласование выводов с UI agent.

**Единственное разрешённое изменение:** добавление этого аналитического отчёта в CORE branch `saas/w4-product-foundation`.

---

## 15. Итоговый вердикт

**UI decomposition: ACCEPT WITH GAPS.** Карта хорошо отражает frontend scope, consumer presence/absence, legacy-vs-SaaS boundaries и основные security dependencies. Это не blanket acceptance всех контрактов и не подтверждение готовности пакетов.

**Transfer readiness: NO-GO.** Основные блокеры остаются на CORE side: Storage topology/multi-instance consistency, generation fencing в request и mutation paths, shared session authority, route-level authorization matrix и shared API contract alignment. Authenticated UI acceptance ещё не выполнена; текущий UI audit fixture запускать нельзя.

**Не начинать реализацию, перенос, merge, route admission или production operations на основании этого отчёта.**
