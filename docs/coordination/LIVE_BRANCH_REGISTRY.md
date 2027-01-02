# LIVE BRANCH REGISTRY — единственный актуальный реестр веток

**Последняя сверка:** 2026-12-27 через GitHub API. См. нижний раздел «Owner decision refresh» для актуального среза; HEAD Coordination всегда перечитывается live.
**Репозиторий:** `avsuglobov/Var3-Qwen`.
**Правило:** этот файл — единственный оперативный источник названий, назначения и состояния refs. Исторические таблицы и старые handoffs не переопределяют его. Перед каждой задачей обязательно повторно проверить live refs и SHA; SHA в этом файле — снимок, а не вечная константа.

## 1. Основные refs

| Ref | Live HEAD на момент проверки | Назначение | Можно ли выполнять работу |
|---|---|---|---|
| `main` | `a31262264c97db5b0fa04ea3b80563a5a239b660` | Единственная продуктовая база и источник кода | Только после отдельного owner approval; прямые изменения запрещены |
| `Coordination` | **Всегда проверять live HEAD через GitHub**; базовый HEAD до этой серии обновлений: `e759dc085a93b7b710638bb30d0bf28c76cdc1f6` | Организационные документы, handoffs, планы, решения, blockers | Да, только координатор и только документы `docs/coordination/**`; HEAD меняется при каждом документальном commit |

## 2. Существующие рабочие/подготовительные refs

| Ref | Live HEAD | Фактический статус | Правило |
|---|---|---|---|
| `core/P0-tenant-isolation-preparation` | `a31262264c97db5b0fa04ea3b80563a5a239b660` | Временная подготовительная ветка CORE; совпадает с main, собственных коммитов нет | Не считать активной implementation branch; дальнейшую работу начинать только по новому конкретному заданию |
| `design/UI-002-003-preparation` | `a31262264c97db5b0fa04ea3b80563a5a239b660` | Временная подготовительная ветка DESIGN; совпадает с main, собственных коммитов нет | Не считать активной implementation branch; дальнейшую работу начинать только по новому конкретному заданию |

**Важно:** на момент проверки нет отдельной действующей implementation task branch ни у CORE, ни у DESIGN. Подготовительные refs выше — технические заготовки, а не разрешение продолжать реализацию.

## 3. Аудит и исторические refs

| Ref | Live HEAD | Назначение | Режим |
|---|---|---|---|
| `audit/full-project-main-audit-2026-12-26` | `8127d799c07514acc0fac86b9ddf433fc116a1ef` | Аудиторский snapshot для PR #136 | Только review/evidence; не рабочая ветка CORE/DESIGN |
| `archive/2026-12-26/core-main-audit-source` | `0d06ef1e6c79b725e0e8ded41eb3a3cf325826c3` | Исторические audit evidence | Read-only |
| `archive/2026-12-26/ui-core-main-audit-source` | `19a36be19eea41dc69907a88a489a5eed1ef8906` | Исторические audit evidence | Read-only |

## 4. Отсутствующие/устаревшие имена — запрещено использовать как target

- `saas/w4-product-foundation` — отсутствует в live branch inventory.
- `design/UI-BASELINE-001` — отсутствует в live branch inventory.
- `UI-frontend` — устаревшее имя, отсутствует.
- `core/STORAGE-001`, `design/UI-BASELINE-001` как прежние task branches — не подтверждены как существующие refs на текущем inventory; не ссылаться на них как на активные.

Упоминания этих веток в старых документах/handoffs — исторический контекст, не указание для checkout или записи.

## 5. PR и ограничения

- Единственный открытый PR на момент проверки: [#136 — независимый аудит](https://github.com/avsuglobov/Var3-Qwen/pull/136), base `main`, head `audit/full-project-main-audit-2026-12-26` @ `8127d799c07514acc0fac86b9ddf433fc116a1ef`.
- PR #136 — OPEN / NOT MERGED; не сливать без отдельного owner review и approval.
- Branch inventory сообщает `protected=false` для перечисленных refs; branch protection для `main` и `Coordination` выключен, required checks не настроены на момент проверки. Markdown gate — процессное правило, не техническая блокировка.

## 6. Правила назначения веток CORE и DESIGN

1. CORE и DESIGN — роли/зоны ответственности, а не постоянные ветки.
2. Для новой задачи владелец отдельно подтверждает Task ID, scope и разрешение на создание task branch.
3. После approval координатор/уполномоченный агент создаёт короткоживущую ветку от **проверенного live main SHA**:
   - CORE: `core/<TASK-ID>-<slug>`
   - DESIGN: `design/<TASK-ID>-<slug>`
4. Один Task ID = одна ограниченная задача = одна task branch = один PR.
5. Имя, base SHA, HEAD SHA, владелец, scope, approval, PR и статус немедленно регистрируются в этом файле и `BRANCH_SYNC_MATRIX.md`.
6. Агент не создаёт ветку самовольно и не начинает implementation по подготовительному handoff без отдельного owner approval.
7. Не использовать ветку другого потока и не менять чужие refs.

## 7. Preflight каждого агента

Перед любой работой агент обязан:
- открыть этот файл в live `Coordination` и проверить SHA самой ветки Coordination;
- получить актуальный GitHub branch inventory и проверить exact HEAD `main`, свою task branch, связанные refs и PR;
- убедиться, что целевая ветка существует и совпадает с явно выданным заданием;
- прочитать `AGENT_MANDATORY_GATE.md`, roadmap, next steps, blockers, decisions, contracts и назначенные handoffs;
- записать стартовые SHA и approvals в отчёт;
- при любом расхождении, отсутствующей ветке или неясном разрешении остановиться со статусом BLOCKED и запросить координатора/владельца.

**Запрещено:** угадывать ветку по старому prompt, создавать отсутствующие постоянные ветки, продолжать в preparation/archive/audit refs как будто это implementation branch, изменять `main`, merge/rebase, мигрировать данные или выполнять deployment без отдельного разрешения.

## 8. Ссылки

- [GitHub branches](https://github.com/avsuglobov/Var3-Qwen/branches)
- [Coordination](https://github.com/avsuglobov/Var3-Qwen/tree/Coordination/docs/coordination)
- [AGENT_MANDATORY_GATE.md](AGENT_MANDATORY_GATE.md)
- [BRANCH_SYNC_MATRIX.md](BRANCH_SYNC_MATRIX.md)
- [PROJECT_NEXT_STEPS.md](PROJECT_NEXT_STEPS.md)


## 9. Owner decision refresh — 2026-12-27

Этот срез дополняет и переопределяет устаревающие значения SHA выше; перед каждым действием всё равно требуется live API check.

| Ref | Проверенный HEAD | Статус / разрешение |
|---|---|---|
| `main` | `a31262264c97db5b0fa04ea3b80563a5a239b660` | Product baseline; неизменён |
| `Coordination` до публикации owner decision | `326a9cef08c94f048e2d317f769d1aabdb216f1a` | Далее обновлена только документация `docs/coordination/**`; всегда запросить live HEAD |
| `core/P0-tenant-isolation-preparation` | `a31262264c97db5b0fa04ea3b80563a5a239b660` | Preparation only; CORE не имеет разрешения на implementation branch |
| `design/UI-002-003-preparation` | `a31262264c97db5b0fa04ea3b80563a5a239b660` | Preparation only; не использовать для UI-002 реализации |
| `audit/full-project-main-audit-2026-12-26` | `8127d799c07514acc0fac86b9ddf433fc116a1ef` | Audit evidence; PR #136 OPEN / NOT MERGED |

**Новые разрешённые действия:**
- CORE: только read-only P0-TI-00 и письменный план disposable PostgreSQL fixture. Не создавать ветку, не менять код/тесты/CI/config, не подключаться к БД, не запускать SQL/DDL/тесты/миграции.
- DESIGN: только UI-002; разрешена одна новая ветка `design/UI-002-skip-link-focus` от exact live `main` SHA (только если имя свободно) и один PR в `main`. UI-003 — только диагностика. Merge/deploy не разрешены.
- SaaS customer-data admission: NO-GO до независимого HTTP + PostgreSQL acceptance для AUDIT-008/009.

Полные условия и prompts: [OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md](OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md).


## 10. Coordinator refresh — 2026-12-27 after agent handoffs

Live API verification:
- `main` = `a31262264c97db5b0fa04ea3b80563a5a239b660` (unchanged).
- `Coordination` before this documentation refresh = `4a1bbee0a58e3e6f36286e2269552330a2a4d37b`.
- `design/UI-002-skip-link-focus` = `0e71e0043be5fb44dbb783eb56d782a3016d8570`, based on exact main SHA, ahead 3 / behind 0.
- `core/P0-tenant-isolation-preparation` and `design/UI-002-003-preparation` remain preparation refs at main SHA.
- PR #137 OPEN / NOT MERGED; PR #136 OPEN / NOT MERGED.

New DESIGN task branch is registered for review only. Scope: `web/styles/globals.css` and `web/e2e/shell.check.mjs`; no UI-003, backend, API, DB or App Shell markup changes. CI and PG16/17 workflow PASS; dedicated shell browser acceptance and manual keyboard review NOT RUN. Do not merge.

CORE has delivered `handoffs/inbox/CORE-P0-TI-00-READONLY-ANALYSIS-20261227.md`. It is PARTIAL / BLOCKED: fresh production runtime identity trace, full AST Store-consumer graph and ALS module identity proof remain NOT RUN. No implementation branch/PR was created or authorized.

The SaaS customer-data admission gate remains NO-GO. No merge, DB fixture, migration or deployment is authorized.


## 11. ChatGPT coordinator refresh — 2026-12-27

Live inventory immediately before this documentation commit:
- `main@a31262264c97db5b0fa04ea3b80563a5a239b660`.
- `Coordination@0f6fc060bbd9a7e245dd424e12492538195893c5` (this commit's parent).
- `design/UI-002-skip-link-focus@0e71e0043be5fb44dbb783eb56d782a3016d8570`.
- `audit/full-project-main-audit-2026-12-26@8127d799c07514acc0fac86b9ddf433fc116a1ef`.
- `core/P0-tenant-isolation-preparation@a31262264c97db5b0fa04ea3b80563a5a239b660`.
- `design/UI-002-003-preparation@a31262264c97db5b0fa04ea3b80563a5a239b660`.
- `archive/2026-12-26/core-main-audit-source@0d06ef1e6c79b725e0e8ded41eb3a3cf325826c3`.
- `archive/2026-12-26/ui-core-main-audit-source@19a36be19eea41dc69907a88a489a5eed1ef8906`.

Open PRs:
- [#136 audit](https://github.com/avsuglobov/Var3-Qwen/pull/136): OPEN / NOT MERGED; head `8127d799c07514acc0fac86b9ddf433fc116a1ef`.
- [#137 UI-002](https://github.com/avsuglobov/Var3-Qwen/pull/137): OPEN / NOT MERGED; head `0e71e0043be5fb44dbb783eb56d782a3016d8570`.

Exact-SHA workflow evidence:
- main `a3126226`: CI run `52049558970` success; W-2.1.1b provisioning PG16/17 run `52049558942` success.
- PR #137 head: CI `52080000725` success; migrations PG16/17 `52080000694` success; dedicated shell browser acceptance NOT RUN.
- PR #136 audit snapshot: L1 PG16/17 run `52072525346` failed on missing legacy remote ref `audit/transactional-core-v1.5.1`; this branch contains the pre-fix script.

Governance:
- Branch API returned `protected=false` for listed refs; rulesets collection returned `[]`.
- Branch-protection detail endpoint returned 403 to the connected integration, so no additional policy detail was available.
- No technical enforcement of the mandatory Markdown gate is evidenced. Owner should configure branch protection/rulesets for `main` and `Coordination`.

PR #137 remains awaiting dedicated browser evidence and coordinator acceptance. CORE P0-TI-00/AST-STORE-01 remains PARTIAL / BLOCKED; AUDIT-008/009 remain NO-GO. See the coordinator review handoff for exact limitations and evidence.


## 12. DESIGN live refresh — 2026-12-29 13:12 +07:00

Live GitHub API inventory verified immediately before this update:
- `main@3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` — unchanged product baseline.
- `Coordination@fbbed5b588e105e9f5af905b8c23ff3d8b22a101` before this docs-only refresh.
- `design/UI-002-skip-link-focus@d38407f3c8e03b5cfd3fcddfd318354b06c1244b` — historical contaminated UI-002 branch; PR #137 closed unmerged as superseded. Preserve branch/history read-only; do not delete or rewrite.
- `design/UI-002-clean-replacement-20261229@ce4f172d90d74f955b3f8e84a28e2bc25c1d9ae5` — clean UI-002 replacement, PR #167 OPEN / DRAFT; exactly 2 files, base main, no workflow/payment/WorkspaceSwitcher changes. CI, CORE hosted E2E and migrations exact-head PASS. Dedicated e2e:shell browser and human keyboard/screen-reader review NOT RUN; keep draft.
- `design/DESIGN-FINDING2-WS-PAY-20261229@8c2be66623c31c54ff3075c7c89d124cd6e64c09` — WorkspaceSwitcher + public payment no-requisites task, PR #168 OPEN / DRAFT; 5 files, 2 commits, base main. CI, UI audit, CORE hosted E2E, PG16/17 migrations exact-head PASS. Public UI PG16/17 browser acceptance BLOCKED by SAFE-UI-FIXTURE; destructive fixture setup is prohibited pending safe redesign and explicit approval. Human accessibility review NOT RUN.
- `core/CORE-GHA-E2E-20261228@b9bb3fc4bb4977f8d129eb7f128c6593da64ade8` — listed for visibility only; coordinator did not inspect, update, or otherwise touch CORE branch or PRs per owner instruction.

PR state:
- #137 CLOSED / NOT MERGED — superseded by clean replacement #167; original branch preserved read-only.
- #167 OPEN / DRAFT — UI-002 clean replacement.
- #168 OPEN / DRAFT — separate FINDING-2 WorkspaceSwitcher + Pay task.

No product branch was merged, rebased, force-pushed, deleted, or retargeted. `main` unchanged. CORE untouched. Exact workflow run IDs and acceptance limits are recorded in the PR descriptions.


## 13. Coordinator live refresh — 2026-12-29 19:26 +07:00

This section supersedes stale CORE branch entries and the 2026-12-27 authorization snapshot above. Live GitHub checks for this refresh:
- `main@3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`.
- `Coordination@0bd62a4013031a7caa782e149cce88b87fd96261` immediately before this documentation refresh.
- `core/CORE-AUDIT-008-009-REMEDIATION-20261229` exists; latest previously verified HEAD is `b9bb3fc4bb4977f8d129eb7f128c6593da64ade8`. Compare against live `main`: 6 commits ahead / 0 behind, merge base is `main`. Recheck exact HEAD before agent work.
- `core/CORE-GHA-E2E-20261228` is absent from live branch inventory; owner deleted it. Never recreate or use it.
- Open PRs #167 and #168 are DESIGN drafts; #136 is the audit PR. No open PR for the CORE remediation branch was found.

### Current CORE authorization — owner confirmation 2026-12-29

The owner superseded the previous requirement to wait for independent AUDIT-008/009 before continuing the F-001 workstream. CORE is authorized on the existing remediation branch for **F-001 read-only source analysis and a complete textual proposed unified diff only**.

This authorization does NOT permit:
- editing product files, tests, CI, scripts, manifests or configuration;
- commits, pushes, branch/ref changes or PR creation/update;
- test/build/script/workflow execution or PostgreSQL connections/SQL/DDL;
- touching SAFE-UI-FIXTURE or F-002–F-005.

The existing branch is six commits ahead of main and contains pre-existing changes. Do not rewrite, reset, cherry-pick, rebase or add commits to it. Isolate the F-001 proposal from unrelated existing branch changes. The deleted `core/CORE-GHA-E2E-20261228` must remain deleted.

Independent AUDIT-008/009 is no longer a prerequisite to prepare this F-001 proposal. This does not close AUDIT-008/009, authorize customer data, or grant implementation/merge/deployment permission. F-001 implementation requires a separate owner decision after review of the complete proposed diff.

---
## 14. Authoritative live branch refresh — 2026-12-30

Проверено через GitHub API: branch inventory, PR metadata, compare refs и workflow runs. Этот раздел supersedes все более ранние оперативные таблицы и статусы выше. Исторические snapshots не удаляются.

### Live branch inventory

| Ref | Exact HEAD | Состояние / назначение |
|---|---|---|
| main | c15ca8b6ab5675f7aba7fd9c8c42bfd10a545c48 | Единственная продуктовая база; прямые изменения не выполнялись |
| Coordination | 96bf262b1e5f6b474997606c056de84bc14a6df6 до этой документационной серии | Только координационная документация |
| core/CORE-FIX-POSTGRES-PROVISIONING-20261230 | d7923f07efae9d34ff782cc299849800274b5af9 | Единственная активная CORE ветка; PR #172 |
| design/DESIGN-FINDING2-WS-PAY-20261229 | 3a5be3849607860af8c29e39262b302dd33a329f | Единственная активная DESIGN ветка; PR #168 |

GitHub branch listing на момент проверки содержит эти четыре refs. Старые источники design/UI-002-clean-replacement-20261229 (#167) и core/CORE-REAL-HTTP-TENANT-ACCEPTANCE-20261229 (#171) в текущем inventory отсутствуют. Их PR закрыты без merge; соответствующие изменения перенесены в активные ветки #168 и #172. Не считать старые branch refs действующими targets.

### PR inventory

| PR | Branch | Состояние | Результат |
|---|---|---|---|
| #168 | design/DESIGN-FINDING2-WS-PAY-20261229 | OPEN / DRAFT; mergeable=true | Единственный активный DESIGN PR |
| #172 | core/CORE-FIX-POSTGRES-PROVISIONING-20261230 | OPEN / DRAFT; mergeable=true | Единственный активный CORE PR |
| #167 | design/UI-002-clean-replacement-20261229 | CLOSED / NOT MERGED | Изменения интегрированы в #168; branch ref отсутствует в live inventory |
| #171 | core/CORE-REAL-HTTP-TENANT-ACCEPTANCE-20261229 | CLOSED / NOT MERGED | Изменения интегрированы в #172; branch ref отсутствует в live inventory |

### Compare with current main

| Active branch | Ahead | Behind | Merge base | Interpretation |
|---|---:|---:|---|---|
| CORE #172 | 17 | 0 | c15ca8b6ab5675f7aba7fd9c8c42bfd10a545c48 | Чисто впереди main |
| DESIGN #168 | 33 | 33 | 3efbb84e6bdbc16fe462bb6733f855d74e3f23a3 | Diverged; перед будущим merge потребуется отдельное решение о синхронизации и повторная проверка |

Не выполнять merge/rebase веток или синхронизацию с main без отдельного поручения. Не менять draft state, не удалять ветки и не закрывать активные PR без разрешения владельца.

### Exact-head validation snapshot

CORE #172 — d7923f07efae9d34ff782cc299849800274b5af9:
- UI audit run 52664388725 — SUCCESS.
- W-4 TC/TX PostgreSQL PG16/PG17 run 52664388791 — SUCCESS.
- W-0.1 migrations PG16/PG17 run 52664388708 — SUCCESS.
- CI run 52664388759 — SUCCESS.
- CORE hosted end-to-end run 52664388691 — SUCCESS.
- По этому exact HEAD все пять перечисленных workflow завершены успешно. Это не разрешение на merge или deployment.

DESIGN #168 — 3a5be3849607860af8c29e39262b302dd33a329f:
- W-0.1 migrations PG16/PG17 run 52667794886 — SUCCESS.
- CORE hosted run 52667794954 — FAILURE: PG16/PG17 provisioning step не нашёл web/scripts/provision-postgres-test.mjs; Tenant acceptance и TXCORE integration фактически SKIPPED, required CORE gate — failure. TypeScript AST и typecheck/build jobs — success.
- CI run 52667794899 — COMPLETED / FAILURE: e2e:shell упал на проверках кириллического AppSerif, skip-link/Tab, focus-ring color, /team redirect и Ctrl+K search timeout. Новая UI-002 матрица (12 сценариев) прошла. Typecheck/lint/build и PostgreSQL isolation jobs — SUCCESS; security R4/R4b/R5 suites были skipped после shell failure.
- UI audit run 52667794995 — IN_PROGRESS на момент снимка.
- UI-002 browser artifact/screenshots/traces не объявлять проверенными, пока CI не завершён и артефакт не проверен.
- Human screen-reader/device review остаётся отдельной ручной приёмкой.

Статусы относятся только к указанным SHA и run IDs. Повторно проверить runs перед следующим решением. Ни один статус старого HEAD не переносить на новый HEAD.

### Safety / ownership

- Рабочие изменения продолжаются только в существующих ветках PR #168 и #172.
- Новые ветки и PR не создавать.
- main не изменять и не сливать PR без отдельного разрешения.
- Не force-push, не переписывать историю и не выполнять deployment.
- Перед работой заново сверять live refs и exact HEAD.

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

### Registry override

| Ref | Exact HEAD / state | Operational status |
|---|---|---|
| `main` | `b93751331bd12a7b7e32db38946447afdaf5383e` | Product baseline; read-only for coordinator |
| `Coordination` | `cc6534a26a0fed77713aac0ce3353f0e3c9c3418` before this update series | Coordination docs only |

All prior branch and PR tables in this file are historical. The only live refs are main and Coordination. No open PRs. #168/#172 merged; #167/#171 closed unmerged; their source branches are absent. Do not recreate them.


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

The previously inaccessible AST artifact is now downloaded and available to the coordinator: workflow run #52697274530, artifact `core-ast-b93751331bd12a7b7e32db38946447afdaf5383e`, artifact ID `18218926717`, 921,148 bytes. Archive contains summary, call/import graphs, route-store reachability, source inventory, Store callsites and Store factories. Summary confirms 610 source files, 3,276 imports, 0 unresolved imports, 44,740 calls, 220 unresolved calls, 362 Store callsites, 416 Store factory calls, 180 route roots and 53 routes reaching Store; diagnostics=0.

Initial coordinator triage of the artifact: 160/220 unresolved edges originate in tests and 60/220 in non-test source. Non-test unresolved edges include tenant-sensitive or adjacent production modules/routes (among others: `lib/server/api-keys.ts`, `lib/server/search/index.ts`, `lib/server/storage/postgres.ts`, AI provider/mail/Telegram paths, workspace routes/switch, payment webhook and SaaS product-block route). Therefore unresolved edges cannot be dismissed wholesale as test-only or third-party. This is a preliminary file-level triage, not a completed semantic classification.

External review also flags unaccepted coverage for workers/schedulers, AI knowledge isolation, CRM triggers, outbound event consumers, public routes, API-level cross-tenant search and non-Postgres driver fallback. These are targeted follow-ups, not established vulnerabilities. Keep AUDIT-008/009 OPEN until all unresolved production edges and the listed indirect paths are reviewed and evidenced.


## Tenant isolation remediation branch — 2026-12-30

- **Work branch:** `core/CORE-TENANT-ISOLATION-REGRESSION-20261230` (created directly from `main` at `b93751331bd12a7b7e32db38946447afdaf5383e`; initial branch HEAD verified at that SHA).
- **GitHub task:** [Issue #174 — Tenant isolation regression suite for F-01/F-02/F-03](https://github.com/avsuglobov/Var3-Qwen/issues/174).
- **Scope:** fix confirmed findings F-01 (worker lifecycle fence), F-02 (File/SQLite storage boundary / fail-closed Tenant runtime), and F-03 (public Widget AI usage attribution), with mandatory production-level regression tests. Also add adversarial coverage for public routes, API search, asynchronous outbound delivery, CRM/STT boundaries, and concurrent/restarted worker execution where supported by the real harness.
- **Required evidence:** deterministic tests against production code and PostgreSQL/HTTP boundaries; run relevant unit/type/lint checks and PG16/PG17 acceptance; record exact commit SHA, CI run URLs, test results, and remaining gaps. No mock may bypass the authorization boundary.
- **Guardrails:** work only in the named branch; no additional branch/PR, no force-push, no merge, and no changes to `main`. Do not mark AUDIT-008/009 resolved and do not lift customer-data admission NO-GO until fixes and independent evidence are reviewed.
- **Execution status:** task published in Issue #174 and GitHub Copilot was explicitly pinged; implementation/CI completion is **not yet verified**. Branch was still at its base SHA when last checked.


## Live repository inventory refresh — 2027-01-02 14:15 UTC+07

The complete current ten-ref table is maintained in [REPOSITORY-BRANCH-STATUS-20270102.md](reports/REPOSITORY-BRANCH-STATUS-20270102.md). It supersedes the older static tables above. Current refs:

| Ref | Live HEAD | Status |
|---|---|---|
| `main` | `d731f1cff1c597350751ece6891f969d2112bab6` | CI PASS #53249467893. |
| `Coordination` | `a38b974c4dab4e50cd9e7fc84b09d7b1fc07b6af` | Active documentation/coordinator branch; this refresh adds the full branch report. |
| `core/CORE-TENANT-ISOLATION-REGRESSION-20261230` | `4ab931fc6f4f6d59e5df76726de11a4133c30837` | W-4 PASS #53263059896 is on ancestor `1afedb3`, not exact HEAD; rerun required. |
| `core/P0-E-DURABLE-STORAGE-20270102` | `04688b473ba8376a8694585d22a9191aaa6a5a78` | PG17 PITR/restore PASS #53264560911; PG16 and remaining checks queued; authoritative-storage run on older SHA had PG17 Typecheck failure. |
| `design/DESIGN-ACCESSIBILITY-FOLLOWUP-20261230` | `335905d136c288843765eb3617506ac216579d7b` | UI audit #53260591517 FAILED browser regressions on PG16/PG17. |
| `security/ASYNC-TENANT-ISOLATION-20270101` | `d00b6f8b290ef5f79444260fc71179f85fdcd81c` | Preflight/staging/drift/W-3.1 PG17 PASS; CI/W-4/UI checks queued or running; PR #180 open. |
| `ops/SAAS-OPS-DR-20261231` | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | No workstream commit or task CI. |
| `ai-platform/SAAS-AI-PLATFORM-20261231` | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | No workstream commit or task CI. |
| `commercial/SAAS-COMMERCIAL-20261231` | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | No workstream commit or task CI. |
| `security/SAAS-SECURITY-20261231` | `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab` | Stale/superseded; active work is on async-tenant-isolation branch. |

Only open PR: #180, active SECURITY → main, OPEN/UNMERGED. All six workstream issues #174–#179 remain open. No merge/deployment/production operation was performed.


## Live SECURITY branch checkpoint — 2027-01-02 19:59 +07

This entry supersedes earlier SECURITY PR #180 snapshots in this copy of the registry/matrix. Active branch: `security/ASYNC-TENANT-ISOLATION-20270101`; exact HEAD `f8726fb56abd3e4b9f55116669ef14c81d1cc3be`; PR [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180) OPEN / UNMERGED (mergeable=true). Exact-HEAD W-4 PG16/PG17, W-3.1, security drift, staging bundle and deployment preflight are SUCCESS. CI is QUEUED; UI audit, W-1 PG16/PG17, UI W-4 static and CORE hosted E2E are IN PROGRESS. See [SECURITY-BRANCH-RECONCILIATION-20270102.md](reports/SECURITY-BRANCH-RECONCILIATION-20270102.md) and PR #180 for the live evidence. Do not mark the branch fully accepted or merge-ready while required runs are incomplete. No merge or production action is authorized.


## Follow-up after branch-local documentation commits — 2027-01-02 20:02 +07

The active SECURITY branch received documentation-only commits to publish this cross-branch status. Current PR #180 head is now `0ed665c60023ff4534bd4c18221f2b7dcda9f2bb`; GitHub confirms PR OPEN / UNMERGED / mergeable=true. Commit `0ed665c...` changes only `docs/coordination/reports/SECURITY-BRANCH-RECONCILIATION-20270102.md`; no application, SQL, migration, test or workflow code changed in that documentation commit.

The preceding code-validation SHA is `f8726fb56abd3e4b9f55116669ef14c81d1cc3be`. W-4 PG16/PG17, W-3.1, drift-check, staging and deployment preflight succeeded on that code SHA. Those results are not exact-HEAD evidence for the later documentation-only commit.

New exact-HEAD runs for `0ed665c60023ff4534bd4c18221f2b7dcda9f2bb` are queued/pending at publication: CI #53301285741; CORE hosted E2E #53301285686; UI audit #53301285678; W-4 PG16/PG17 #53301285689; W-3.1 #53301285693; SECURITY staging #53301285687; deployment preflight #53301285706; W-1 PG16/PG17 #53301285722; security drift #53301285679; UI W-4 static #53301285654. No current-HEAD PASS is claimed. PR #180 remains **NOT READY TO MERGE** pending completion of required exact-HEAD checks and formal security review.


## Latest workflow poll — 2027-01-02 20:05 +07

PR #180 remains OPEN / UNMERGED / mergeable=true at exact HEAD `0ed665c60023ff4534bd4c18221f2b7dcda9f2bb`. Latest poll of workflows for this exact SHA:
- SUCCESS: W-4 TC/TX PostgreSQL acceptance PG16/PG17 #53301285689.
- SUCCESS: W-3.1 Tenant control-plane PostgreSQL integration #53301285693.
- SUCCESS: SECURITY staging bundle #53301285687.
- SUCCESS: SECURITY deployment preflight #53301285706.
- SUCCESS: Transactional Core security drift-check #53301285679.
- IN PROGRESS: W-1 Database Foundation PG16/PG17 #53301285722; UI W-4 static #53301285654; UI audit #53301285678.
- QUEUED: CI #53301285741; CORE hosted E2E #53301285686.

These are now exact-current-HEAD results. Do not mark the PR fully accepted: required CI and CORE hosted E2E are still queued, UI/W-1 jobs remain in progress, and formal security review is still required. Merge gate remains **NOT READY TO MERGE**.
