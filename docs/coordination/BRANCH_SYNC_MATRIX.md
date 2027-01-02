# Branch Sync Matrix — источники истины

**Дата:** 2026-12-26. Текущие refs сверены через GitHub API.

| Ref | HEAD на срезе | Назначение | Режим |
|---|---|---|---|
| `main` | `0be84292106b04046bd8529abe0de197321bc96d` | Основной продукт, CORE + UI merged | Источник истины кода |
| `Coordination` | `23562dcbabbb0b137f36e11a386e33b0951ab3b2` | Handoffs, decisions, blockers, contracts, roadmap | Активный центр координации |
| `archive/2026-12-26/coordination-source` | `e2c5a24f6c5e54f2e7b4a6f22ce55343bfca5bf8` | Исторический снимок Coordination | Неизменяемый архив |
| `archive/2026-12-26/integration-ui-core-merge-source` | `27a7210f42397b0d29d92ed78e9a5103bfa56350` | История UI/CORE integration | Архив |
| `archive/2026-12-26/core-main-audit-source` | `0d06ef1e6c79b725e0e8ded41eb3a3cf325826c3` | CORE + main audit | Архив evidence |
| `archive/2026-12-26/ui-core-main-audit-source` | `19a36be19eea41dc69907a88a489a5eed1ef8906` | UI + CORE + main audit | Архив evidence |
| `integration/core-main-check-20261226` | `0d06ef1e6c79b725e0e8ded41eb3a3cf325826c3` | Временный CORE + main audit | Не рабочая ветка |
| `integration/ui-core-main-check-20261226` | `19a36be19eea41dc69907a88a489a5eed1ef8906` | Временный UI + CORE + main audit | Не рабочая ветка |

Сравнение main...Coordination: diverged; Coordination ahead 113 / behind 1123; merge base `749a4048ad5149a409767a757aa6336c1cc1f78d`. Это ожидаемое разделение ролей. Не сливать и не перебазировать ради выравнивания счётчиков. Старые refs `saas/w4-product-foundation` и `UI-frontend` отсутствуют; CORE/UI — роли, не активные постоянные ветки.

## Источники истины
1. Код/runtime: live main SHA и task branches от него.
2. Задания, handoffs, решения, blockers, контракты, приоритеты: live Coordination.
3. История: archive refs, не использовать для новой работы.
4. Проверки: exact commit SHA + workflow run/job/evidence; пересказ не заменяет логи.
5. Продуктовые решения: только явное подтверждение владельца; рекомендации маркировать отдельно.

## Синхронизация
Не копировать весь main в Coordination. Переносить только подтверждённые факты, SHA, решения, handoffs и ссылки на evidence. Не сливать Coordination в main. При каждом изменении main проверять, затронуты ли контракты/acceptance, и обновлять этот snapshot. Любую новую task branch создавать от проверенного main и регистрировать в Coordination. Архивы immutable. Перед задачей проверять только refs, реально относящиеся к её scope, но обязательно live main и Coordination.


## Проверка обязательности на уровне GitHub

На 2026-12-26 GitHub API показал: branch protection для `main` и `Coordination` не включён; required status checks не настроены. Поэтому `AGENT_MANDATORY_GATE.md` — обязательное процессное правило владельца и обязательная часть каждого prompt, но пока не технический барьер GitHub. Для технического enforcement требуется отдельная настройка repository rules/required checks и проверка прав/совместимости; в рамках текущей задачи настройки не менялись.



**Техническая оговорка о снимке:** строка таблицы фиксирует refs до последнего обновления этого файла: Coordination `23562dcbabbb0b137f36e11a386e33b0951ab3b2`, ahead 113 / behind 1123. Последнее обновление матрицы само добавило один документационный commit `7d96af0ae8fe7a9d1a163404956f7bc95c03a889`; поэтому после него Coordination стала ahead 114 / behind 1123. При следующем изменении ветки снимок следует обновить повторной проверкой GitHub.


## Обновление модели разработки и live refs — 2026-12-26

Текущая продуктовая ветка после обновления общих инструкций: `main@ddabd94066119565cd0fd932e4d9d0387c6c32a9`. В ней обновлён корневой `AGENTS.md`: удалены указания работать в старых постоянных refs `saas/w4-product-foundation` и `UI-frontend`; введена модель короткоживущих task branches от main.

Coordination на момент этой сверки: `21b7e390734c95e83a37102d76eebf118bb7a1ec`. Compare `main...Coordination`: diverged, Coordination ahead 115 / behind 1124, merge base `749a4048ad5149a409767a757aa6336c1cc1f78d`. Это отдельные назначения веток, не задача на merge.



## Актуализация после добавления Master Development Roadmap — 2026-12-26

Live refs перед этой записью:
- `main`: `338685f285629ebe1a45ffdf2e6877d0f839a65e`.
- `Coordination`: `628cf0d6331b44a3685c029e9adeff40fa4f6ccc` перед серией документационных обновлений.
- `core/STORAGE-001` и `design/UI-BASELINE-001`: fast-forward с `ddabd94066119565cd0fd932e4d9d0387c6c32a9` на main SHA выше; до fast-forward обе ветки отставали на 6 коммитов и не имели собственных коммитов.
- Две дублирующие ветки `integration/core-main-check-20261226` и `integration/ui-core-main-check-20261226` удалены владельцем через GitHub UI; текущий branch inventory больше их не содержит.
- Четыре archive refs остаются; их уникальные материалы не считать автоматически перенесёнными.

Главный план этапов и gates: `MASTER_DEVELOPMENT_ROADMAP.md`. Исторические строки таблицы выше не являются live-инвентарём; перед задачей всегда получать свежие branch HEAD. Task branches обновлены fast-forward, без force и с expected SHA.

## Live repository audit refresh — 2026-12-26 22:56 +07:00

Live GitHub inventory: main@338685f285629ebe1a45ffdf2e6877d0f839a65e; Coordination@adfd1e0c4623375494888b9dcd0ca8fcb979438d before this audit commit; four archive refs only: coordination-source e2c5a24f6c5e54f2e7b4a6f22ce55343bfca5bf8, core-main-audit-source 0d06ef1e6c79b725e0e8ded41eb3a3cf325826c3, integration-ui-core-merge-source 27a7210f42397b0d29d92ed78e9a5103bfa56350, ui-core-main-audit-source 19a36be19eea41dc69907a88a489a5eed1ef8906.

saas/w4-product-foundation, UI-frontend and completed Storage/UI task branches are absent. PR #127/#132 merged; #130/#133 closed unmerged; no open PR. main...Coordination at audit start: diverged, ahead 143 / behind 1130, merge base 749a4048ad5149a409767a757aa6336c1cc1f78d. Do not merge/rebase. Main CI 51963329356 on exact main SHA passed 4/4. Four archive refs are intentional historical evidence.

Branch listing reports protected=false; repository rulesets list is empty; detailed branch-protection endpoint returned 403. Full evidence: REPOSITORY_AUDIT_20261226.md.
---

## Live refs refresh — 2026-12-27

Проверено через GitHub API непосредственно перед этим обновлением:

| Ref | Live HEAD | Назначение |
|---|---|---|
| `main` | `a31262264c97db5b0fa04ea3b80563a5a239b660` | Единственная продуктовая база |
| `Coordination` | `77555eeabf2ffe37362ead18cc56d00c02ea43e7` на момент начала этой серии обновлений | Координационные документы и handoffs |

PR #136: OPEN / NOT MERGED; audit branch `audit/full-project-main-audit-2026-12-26`, head SHA `8127d799c07514acc0fac86b9ddf433fc116a1ef` по последней переданной live-проверке; не сливать без owner review/approval. Перед дальнейшей работой обновить live PR/branch SHA.

Отчёты CORE и DESIGN от 2026-12-27 проверяли main@a3126226 и Coordination@77555ee. Это refs их анализа. В ходе последующего документального обновления Coordination HEAD продвинут несколькими commits; текущий live HEAD проверять через GitHub перед каждой задачей.

Исторические строки выше сохранены. Не использовать их как live-инвентарь. Coordination не merge/rebase в main. Новый продуктовый task branch — только от проверенного live main и после отдельного owner approval.


---

## Канонический live inventory — 2026-12-27

Оперативный реестр всех refs, текущих SHA, отсутствующих имен, PR и правил назначения task branches вынесен в [LIVE_BRANCH_REGISTRY.md](LIVE_BRANCH_REGISTRY.md). Он заменяет все более ранние branch inventory snapshots выше. Исторические записи сохранены для аудита, но **не использовать их как текущие данные**.

Live snapshot при обновлении: `main@a31262264c97db5b0fa04ea3b80563a5a239b660`; `Coordination@e759dc085a93b7b710638bb30d0bf28c76cdc1f6`; CORE preparation `core/P0-tenant-isolation-preparation@a31262264c97db5b0fa04ea3b80563a5a239b660`; DESIGN preparation `design/UI-002-003-preparation@a31262264c97db5b0fa04ea3b80563a5a239b660`; audit `audit/full-project-main-audit-2026-12-26@8127d799c07514acc0fac86b9ddf433fc116a1ef`; PR #136 OPEN / NOT MERGED. Постоянные refs `saas/w4-product-foundation`, `design/UI-BASELINE-001`, `UI-frontend` отсутствуют. Перед следующей задачей получить новый live inventory.


## Уточнение после синхронизации регламентов — 2026-12-27

В текущей серии документов Coordination обновлены README, обязательный gate, стартовый prompt, WORKSTREAMS, AI_TEAM_MODEL, handoff register, текущая очередь и исторические prompts STORAGE-001/UI-BASELINE-001. Точный HEAD Coordination закономерно меняется каждым документационным commit; не фиксировать его как неизменную константу — получать live перед задачей. Канонический inventory refs и правила target branch — `LIVE_BRANCH_REGISTRY.md`.


---

## Owner decision refresh — 2026-12-27

Актуальный оперативный реестр веток — `LIVE_BRANCH_REGISTRY.md`. Эта таблица ниже дополняет исторический снимок и не должна использоваться вместо live API проверки.

| Ref | Verified HEAD at decision | Current status |
|---|---|---|
| `main` | `a31262264c97db5b0fa04ea3b80563a5a239b660` | Product baseline |
| `Coordination` | `326a9cef08c94f048e2d317f769d1aabdb216f1a` before this documentation update | Coordination docs only; live HEAD changes with each docs commit |
| `core/P0-tenant-isolation-preparation` | `a31262264c97db5b0fa04ea3b80563a5a239b660` | Preparation only; CORE P0-TI-00 read-only |
| `design/UI-002-003-preparation` | `a31262264c97db5b0fa04ea3b80563a5a239b660` | Preparation only; do not implement here |
| `design/UI-002-skip-link-focus` | NOT CREATED | Owner-approved for UI-002 only; create from exact live main SHA after preflight and only if name is free |
| `audit/full-project-main-audit-2026-12-26` | `8127d799c07514acc0fac86b9ddf433fc116a1ef` | Audit evidence for PR #136; read-only |

CORE must not create an implementation branch. DESIGN may create exactly one UI-002 task branch and one PR; no merge or deployment. PostgreSQL fixture is plan-only until separate owner approval. AUDIT-008/009 remain NO-GO for SaaS customer-data admission.

See [owner decision and agent prompts](OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md).


## Live DESIGN branch sync — 2026-12-29 13:12 +07:00

Exact live refs (GitHub API):
| Ref / PR | Verified HEAD / state | Scope and sync status |
|---|---|---|
| `main` | `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` | Product baseline; unchanged |
| `Coordination` | `fbbed5b588e105e9f5af905b8c23ff3d8b22a101` before this docs commit | Docs-only updates in this commit |
| `design/UI-002-skip-link-focus` / #137 | `d38407f3c8e03b5cfd3fcddfd318354b06c1244b`; PR CLOSED, NOT MERGED | Superseded contaminated branch; preserve history, read-only |
| `design/UI-002-clean-replacement-20261229` / #167 | `ce4f172d90d74f955b3f8e84a28e2bc25c1d9ae5`; PR OPEN / DRAFT | Clean UI-002 replacement, 2 files. CI + CORE E2E + migrations PASS. Dedicated shell browser acceptance and human review NOT RUN. |
| `design/DESIGN-FINDING2-WS-PAY-20261229` / #168 | `8c2be66623c31c54ff3075c7c89d124cd6e64c09`; PR OPEN / DRAFT | WorkspaceSwitcher + Pay setup state, 5 files. CI + UI audit + CORE E2E + migrations PASS. PG16/17 public UI browser journey BLOCKED by SAFE-UI-FIXTURE; human review NOT RUN. |
| `core/CORE-GHA-E2E-20261228` | `b9bb3fc4bb4977f8d129eb7f128c6593da64ade8` | Owner instruction: CORE untouched; ref recorded from inventory only. |

PR #137 was closed unmerged only after confirming #167 is based directly on live main and contains the clean 2-file UI-002 diff. No merge, rebase, force-push, branch deletion, retargeting or product-code writes were performed. Do not treat successful CI/CORE workflows as a substitute for the outstanding DESIGN browser/manual acceptance gates.


---

## Coordinator live refresh — 2026-12-29 19:26 +07:00

This entry supersedes the stale CORE branch rows in the historical 2026-12-29 snapshot above. Live refs checked:
- `main@3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`.
- `Coordination@0bd62a4013031a7caa782e149cce88b87fd96261` before this documentation commit.
- `core/CORE-AUDIT-008-009-REMEDIATION-20261229` exists; last verified HEAD `b9bb3fc4bb4977f8d129eb7f128c6593da64ade8`; compare: 6 ahead / 0 behind main. Recheck exact branch HEAD at task start.
- `core/CORE-GHA-E2E-20261228` is deleted/absent; do not restore.
- Open PRs #167/#168 are DESIGN drafts; #136 is the audit PR. No CORE remediation PR found.

**CORE F-001 work order (owner-confirmed 2026-12-29):** continue immediately without waiting for independent AUDIT-008/009. The existing CORE branch is proposal-only: read-only analysis and a complete textual F-001 proposed diff. No file edits, commits, pushes, PRs, tests, builds, scripts, workflows, DB connections, SQL/DDL or infrastructure actions. F-001 only; exclude SAFE-UI-FIXTURE and F-002–F-005. Do not rewrite the six existing commits or include unrelated pre-existing branch changes in the F-001 proposal. Independent audit is not a prerequisite for proposal preparation, but AUDIT-008/009 remain open and customer-data admission remains NO-GO. Implementation requires a separate owner approval after review of the complete diff.

---
## Authoritative live sync snapshot — 2026-12-30

Нижеприведённая таблица заменяет все более ранние branch snapshots в этом файле. Исторические записи сохранены для аудита; использовать их как текущий inventory запрещено.

| Ref / PR | Exact HEAD / state | Compare with main | Назначение / действие |
|---|---|---|---|
| main | c15ca8b6ab5675f7aba7fd9c8c42bfd10a545c48 | base | Продуктовая база; не менять |
| Coordination | 96bf262b1e5f6b474997606c056de84bc14a6df6 до этой записи | docs-only | Координационные документы |
| CORE #172 core/CORE-FIX-POSTGRES-PROVISIONING-20261230 | d7923f07efae9d34ff782cc299849800274b5af9; OPEN / DRAFT | 17 ahead / 0 behind; merge base = main | Единственная активная CORE ветка |
| DESIGN #168 design/DESIGN-FINDING2-WS-PAY-20261229 | 3a5be3849607860af8c29e39262b302dd33a329f; OPEN / DRAFT | 33 ahead / 33 behind; merge base 3efbb84e6bdbc16fe462bb6733f855d74e3f23a3 | Единственная активная DESIGN ветка; diverged |
| PR #167 | CLOSED / NOT MERGED | — | UI-002 changes consolidated into #168; source branch absent from current branch inventory |
| PR #171 | CLOSED / NOT MERGED | — | Real-HTTP Tenant changes consolidated into #172; source branch absent from current branch inventory |

Live branch inventory contains four refs only: main, Coordination, CORE #172 branch and DESIGN #168 branch. Не использовать отсутствующие source branches #167/#171 как targets.

### Exact-head CI

- CORE #172 at d7923f07...: UI audit, W-4 PG16/17, W-0.1 migrations PG16/17, CI and CORE hosted — all SUCCESS (runs 52664388725, 52664388791, 52664388708, 52664388759, 52664388691).
- DESIGN #168 at 3a5be384...: migrations SUCCESS (52667794886); CORE hosted FAILURE (52667794954) because web/scripts/provision-postgres-test.mjs is absent from this branch (Tenant/TXCORE suites skipped); CI 52667794899 FAILURE because shell regression checks failed (AppSerif Cyrillic, skip-link, focus-ring color, /team redirect, Ctrl+K search timeout). All 12 UI-002 matrix cases passed and 24 screenshot/trace files were uploaded. UI audit 52667794995 remains IN_PROGRESS. UI-002 artifact still requires post-run verification.

Do not infer merge readiness from compare mergeability alone. DESIGN is 33 commits behind main; no automatic sync/rebase/merge is authorized. See LIVE_BRANCH_REGISTRY.md for the canonical operational registry.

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

### Current sync disposition

No active product task branches or open PRs remain. Both merged task branches (#168/#172) are absent; no sync/rebase action is pending. The only refs are main and Coordination. Any new implementation requires a new owner-approved task and fresh branch preflight; this update authorizes none.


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


## Current ten-branch synchronization snapshot — 2027-01-02 14:15 UTC+07

This matrix contains historical synchronization snapshots above. For current refs, use [REPOSITORY-BRANCH-STATUS-20270102.md](reports/REPOSITORY-BRANCH-STATUS-20270102.md), which enumerates all ten live repository branches and exact workflow evidence. Current integration gates: CORE regression W-4 success is on ancestor SHA, not current HEAD; CORE P0-E only partial PG17 restore evidence; DESIGN exact-HEAD browser audit failure on PG16/17; SECURITY partial exact-HEAD pass with CI/W-4/UI pending; OPS/AI PLATFORM/COMMERCIAL and old SECURITY have no workstream-specific commits. Main CI passes. No branch sync, merge, or rebase was performed.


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
