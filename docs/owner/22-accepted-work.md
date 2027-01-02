# 22. Что уже сделано и принято

## Принятый в main кодовый срез — 2026-12-26 21:32 UTC+07

### Реализовано и слито
| Направление | Доказательство | Статус |
|---|---|---|
| W-4 SaaS Product Foundation | PR #127 merged, source head f841bed6, merge ede4e0c3 | Реализовано в main; merged |
| W-4 disposable TC/TX/outbox acceptance | #51952256497 и #51952256487, PG16/PG17 | Проверено в ограниченной disposable test scope |
| CORE merge CI | #51954522331 | 4/4 PASS |
| Provisioning matrix | #51954522318 | 5/5 PASS |
| UI integration | PR #131/#132, merge ffb2d348/ee76655f | UI код находится в main |
| Combined main CI | #51954945832 на ee76655f | 4/4 PASS |
| Current main CI | #51961370129 на bdf5fdc2 | 4/4 PASS |

### Статусы приёмки — различать
- **Реализовано:** соответствующий код присутствует в main.
- **Протестировано:** конкретные GitHub workflow jobs прошли на указанном SHA.
- **Слито:** PR merged и merge commit находится в ancestry main.
- **Принято владельцем:** только решения/объёмы, явно подтверждённые владельцем; merge сам по себе не означает принятия всех продуктовых требований.
- **Эксплуатационно принято:** production/shared-environment deployment, migrations, monitoring, backup/restore и operational acceptance не подтверждены.

### Что нельзя объявлять принятым
Полная CORE+UI acceptance plan содержит 53 NOT RUN сценария; Tenant mapping, production cutover, live payments, unified metered AI billing и multi-instance Storage durability не получили эксплуатационной приёмки.


## Сверка приёмки — 2026-12-25 15:03 UTC

Новых application-code merges в main после `5adcc709` не обнаружено. Main commits до `201388c8` после этой точки — только owner-documentation. Поэтому новых принятых продуктовых функций в этом срезе не добавлено.

W-4 outbox/relay/TC projection остаются branch-only и не принимаются: PR #127 Draft, PG16/PG17 acceptance failed на `a4c9abb`. UI full audit PASS на `5050e45` подтверждает автоматические UI проверки, но не merge, owner acceptance или operational acceptance; отдельные Stage B/C gates остаются открытыми.

**Срез:** 2026-12-25 15:03 UTC · application-code snapshot: 5adcc7090e6a0f963cb397783fe535b463f42b52 · main before owner-doc refresh: 201388c8d53bd9ba0e5a4826bf51112e8d43d46d
**Кодовый срез:** `main @ 5adcc7090e6a0f963cb397783fe535b463f42b52` (owner-docs only).
**Последний feature merge:** PR #124; PR #126 — dependency-only; W-3.1 PR #123 merged ранее.

Документ фиксирует результаты, которые уже находятся в `main`, либо явно приняты как отдельный документ/контракт. Наличие открытого PR или отдельной ветки сюда не относится.

## 1. Принятые продуктовые и архитектурные результаты

| Направление | Что сделано | Основание и границы |
|---|---|---|
| Базовые рабочие модули | В main исторически объединены CRM, диалоги, задачи, календарь, документы, аналитика и связанные рабочие сценарии. | История merged PR ранних этапов. Это не означает, что каждый сценарий прошёл новый полный аудит на текущем SHA. |
| AI и интеграции | В main исторически объединены AI-сотрудники, LLM-интеграции, каналы и интеграционные механизмы. | История merged PR; актуальную полноту каждого провайдера и тарификацию нужно проверять отдельно. |
| API и роли | В main ранее объединены API, базовые роли и серверные механизмы доступа. | Это legacy-функциональность, не доказательство готовой Tenant authorization модели. |
| W-0.1 Infrastructure Readiness | В main объединён блок инфраструктурной готовности и связанные проверки. | PR #61 и #62. Отдельные sandbox/CI PASS не равны приёмке собственного staging-сервера. |
| Transactional Core / безопасность | Объединены миграции и последовательные security/OFQ-1 контракты, включая fail-closed TAC keyring и provisioning tooling. | В частности PR #64, #69, #95–#104. Наличие схем и контрактов не доказывает, что все они подключены к runtime. |
| UI / accessibility | В main объединён проверенный UI/accessibility блок. | PR #112 merged. Более поздняя крупная UI-интеграция #119 остаётся Draft. |
| W-2.1.1d/e, F-06, F-02 gates | Блок объединён в main. | PR #121 merged 2026-12-21; на merge SHA зафиксировано 7/7 успешных checks. Это приёмка данного блока, не всей SaaS-платформы. |

## 2. Последняя подтверждённая приёмка

**PR #121** — W-2.1.1d/e + F-06 + F-02 gates:
- состояние: merged в `main`;
- code-bearing merge SHA: `3f4d61ff3d411c2f163a88211fca5518a972e948`;
- GitHub Actions на этом SHA: 7/7 checks success;
- последующие изменения owner-документации не меняли код приложения.

Принятый результат включает предусмотренные блоком gates и ограничения. Он **не разрешает критическое исполнение OFQ-1**.

## 3. Что не следует ошибочно записывать в принятые результаты

- PR #122 — Draft, не принят и не слит.
- PR #123 — merged; W-3.1 принят в main в пределах реализации и CI evidence. Полная миграция и operational acceptance остаются отдельными воротами.
- PR #119/#120 — Draft, не приняты.
- PR #115–#117 объединены в интеграционную ветку через PR #119, но это не означает их попадание в `main`.
- Синтетические policy tests не являются доказательством реальной межtenant-изоляции.
- Миграционные SQL-файлы не доказывают, что миграции применены к живой базе.
- Успешный CI не доказывает коммерческую готовность, эксплуатационную приёмку или production readiness.

## 4. Карта принятых результатов

```mermaid
flowchart TB
 MAIN["main"]
 MAIN --> APP["Базовые продуктовые модули"]
 MAIN --> SEC["Transactional Core и security-контракты"]
 MAIN --> INFRA["W-0.1: инфраструктурные проверки"]
 MAIN --> UI["PR #112: проверенный UI/accessibility блок"]
 MAIN --> W2["PR #121: W-2.1.1d/e + F-06 + F-02 gates"]
 W2 --> CHECK["7/7 checks success на merge SHA"]
 W2 --> LIMIT["OFQ-1 critical execution остаётся DISABLED"]
```

## 5. Сверка 2026-12-22

- После PR #121 новых code-bearing merges в main не обнаружено; 14 коммитов от `16d9470` до `1cb3322` меняют только `docs/owner/`.
- PR #125 содержит audit reports и evidence в отдельной ветке, но открыт и не слит; его findings не являются исправлениями.
- Историческое состояние до 2026-12-23: PR #123 ещё не был слит. Впоследствии PR #123 merged; PR #122 закрыт без merge. Owner-approved mapping и cutover остаются отдельными ограничениями.
- PR #124 и UI-аудит run #51073233102 не приняты: check-run success не отменяет внутренние P1b/P5 FAIL.

## 6. Правило признания результата принятым

Для каждого направления отдельно фиксировать:
1. commit/PR действительно объединён в `main`;
2. проверки относятся к точному SHA;
3. нет незакрытых критических ограничений;
4. если нужна внешняя или эксплуатационная приёмка — она проведена и имеет доказательство;
5. владелец принял результат там, где это предусмотрено процессом.

Связанные документы: [Текущий статус](00-project-status.md), [История аудитов](14-audit-history.md), [Реестр PR](19-pull-requests-register.md).

## Дополнение к приёмке — 2026-12-22

Исторический срез до merge PR #123: main не содержал W-3.1, а ветка была Draft. Это утверждение superseded merge PR #123; owner mapping и operational acceptance по-прежнему отдельные ворота.


## Дополнение к статусу принятия — 2026-12-22 15:18 UTC

Историческая branch-level проверка PR #123 на HEAD `b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8`: 1 296/1 296 tests, PG16/17 8/8. Позднее PR merged с расширенным финальным набором 1,306 tests и PG16/17 11/11; это не закрывает owner mapping, provisioning и cutover.

Исправление P0 blob-GC уже является частью main через PR #60, merge-side commit `744267cc4244efc661af5025a15ccd9c607f6e01`; оно не относится к новому PR #123.

## Дополнение к принятым результатам — 2026-12-23

### W-3.1 Tenant Control Plane — PR #123 merged
- Merge: `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`.
- В main вошли 174 файла: additive Tenant schema, PostgreSQL Tenant resolver/context, control-plane operations, API route guards, mapping analyzer, route-to-guard matrix и tests.
- На финальном PR HEAD: Main CI 104 test files / 1,306 tests PASS; W-3.1 PG16 11/11 и PG17 11/11; обязательные workflows success. UI audit skipped — не PASS.
- Приёмка относится к merged W-3.1 implementation и CI scope, но не к owner-approved legacy mapping, production migration, staging cutover или полной SaaS readiness.
- Workspace creation остаётся fail-closed 409 до atomic Tenant-scoped provisioning; это одна из задач W-4.

### Дополнительные merges
- PR #124 merged: mobile touch targets, responsive text wrapping и UI audit tooling corrections.
- PR #126 merged: parse5/jsdom dependency update.
- PR #125 и #128 merged как публикации документации аудитов; их merge не означает, что все findings исправлены.

### Что остаётся непринятым
- PR #127 W-4 — Draft, не слит; его CI на HEAD `51502aac` был queued на момент сверки.
- Полная owner-approved Tenant mapping, миграция и production/staging acceptance не установлены.
- Коммерческий платёжный путь не включён; тарифы не публикуются с неподтверждёнными значениями.

## Актуализация принятого состояния — 2026-12-23 14:43 UTC
- Main HEAD c1e347913a17b48c5da1f6cdd247adc2bacd6e01 — owner-docs only; последний code-bearing merge — PR #124 / a16b573.
- PR #123 W-3.1 merged: f3fb58b. Приёмка — только merged implementation и её CI scope; owner-approved legacy mapping, production migration/cutover и полная commercial SaaS readiness не заявляются.
- PR #124 merged UI mobile touch targets/text wrapping; PR #126 merged dependency update.
- PR #121 merged W-2.1.1d/e + OFQ-1 gates; 7/7 checks success на merge SHA.
- PR #125/#128 merged как docs-only audit publications; сами публикации не закрывают audit findings.
- [Run #51323424037](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51323424037) на c1e347913a17b48c5da1f6cdd247adc2bacd6e01: 104 test files, 1 306/1 306 tests PASS; typecheck, lint, color checks, AI eval dry-run, production build и security E2E R4/R4b/R5 — PASS.
- Это не доказывает production readiness, коммерческую готовность, payment provider integration или эксплуатационную приёмку.
- PR #127 W-4 остаётся Draft; current head ed567d1 не имеет успешного CI/check-runs. Старые W-4.8/W-4.9/W-4.10 PG16/PG17 runs не подтверждают W-4.11–W-4.14/W-4.16 на текущем HEAD.
- Решения владельца блоков 11–14 приняты как требования, но кодовая реализация не подтверждена.

## Актуализация принятого состояния — 2026-12-23 15:11 UTC

- Текущий `main` HEAD [`76c1aa8`](https://github.com/avsuglobov/Var3-Qwen/commit/76c1aa8fb32c2fddf9bd27727b106bdbe5bd4265) — commit только owner-документации. После последнего merge с application code PR #124 нового app-code merge не было; PR #126 — dependency-only update.
- Main CI [#51363837382](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51363837382) на HEAD `76c1aa8` завершился success: 104 test files, 1 306/1 306 tests, typecheck, lint, color checks, AI eval dry-run (18 cases), production build и security E2E R4/R4b/R5 — PASS.
- В логе `postgres-tenancy.test.ts` присутствует `Cannot use a pool after calling end on the pool`; test/job завершились успешно. Это не failed check и не основание объявлять дефект подтверждённым, но сообщение требует отдельного анализа.
- PR #123 W-3.1 остаётся принятым на уровне merged implementation и заявленного CI/PG16/PG17 scope. Owner-approved legacy mapping, migration/cutover и production operational acceptance по-прежнему не подтверждены.
- PR #127 W-4 не является принятым результатом: Draft, не merged. Успешный W-4 run [#51345864715](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51345864715) относится к SHA `8ab9888`, а не к current HEAD `ed567d1`; шесть последующих commits не покрыты им. На current HEAD 14 runs `action_required`, 0 check-runs.
- Зелёный CI подтверждает только свой технический scope и не означает коммерческую готовность, payment integration, production deployment или эксплуатационную приёмку.

---

## Сверка принятого состояния — 2026-12-24 14:22 UTC

- main HEAD [`5adcc709`](https://github.com/avsuglobov/Var3-Qwen/commit/5adcc7090e6a0f963cb397783fe535b463f42b52) содержит только owner-documentation update относительно предыдущего HEAD; application code не менялся.
- Main CI [#51368084112](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51368084112) завершился success: оба job (quality/tests/PostgreSQL/eval/prod build и security E2E R4/R4b/R5) success. Точный тестовый счётчик в доступном run summary не раскрыт; поэтому он здесь не заявляется.
- Последний feature merge в main — PR #124; PR #126 был dependency-only, #125/#128 — docs-only.
- PR #129 merged только в `UI-frontend`; его TAC key-ID correction не входит в main и не записывается как принятая функциональность.
- W-4 PR #127 остаётся Draft и не относится к принятым результатам; успешные отдельные PG16/17 checks не отменяют failed Vitest CI и failed W-0.1 migration matrix.
- Ни один из новых branch-only UI/W-4 commits не считается слитым или принятым в main.

---

## Итоговая граница принятия — 2026-12-24 14:33 UTC

- Последний application-code snapshot main: 5adcc709; последующие пять commits и этот refresh — owner-doc only.
- Main CI #51368084112 остаётся evidence для code snapshot 5adcc709 (2/2 jobs success), не для W-4/UI branch-only code.
- W-4 #127 не принят; UI-frontend не имеет PR в main; PR #129 merged только в UI-frontend.

---

## Финальная сверка — 2026-12-24 14:36 UTC

- Main HEAD до этой owner-doc коррекции: 64b4c9a1bace31e784838973793bd8bfae08e39d; application-code snapshot: 5adcc7090e6a0f963cb397783fe535b463f42b52. Текущая корректировка создаёт ещё один docs-only commit; ожидаемый main history после неё — 1 469 commits.
- Branch compare относительно main@64b4: UI-frontend 93 ahead / 6 behind (45 files); W-4 513 ahead / 295 behind (140 files). После текущего docs-only commit expected: UI 93/7, W-4 513/296.
- UI audit #51603468604: full build и P1a success; сейчас выполняется P2; последующие фазы и keyboard/a11y E2E ещё pending.
- W-4: PR #127 Draft; CI Vitest failure #51602458853 и W-0.1 PG16/PG17 migrations failure #51602458826 остаются. 24/27 check-runs success, 2 failure, 1 skipped; logs API 404.
- Только owner-docs; код, тесты, workflow, инфраструктура, branches и PR не меняются.


## Accepted versus branch-only — 2027-01-02 11:29 UTC+07

The main application baseline remains separate from ongoing work in CORE, DESIGN and SECURITY. Previous successful PG16/PG17 checks for CORE W5/resolver/encrypted-vault work and previous SECURITY OX-0004 checks are valid only for their cited exact SHAs; they do not prove the latest branch heads are accepted. Latest CORE W-4 is queued, DESIGN has no exact-HEAD full UI audit, and SECURITY exact-HEAD OX-0004 checks remain pending. These items must stay in the in-progress register until the latest SHA passes required checks and the approved integration/review path completes.

No OPS, AI PLATFORM or COMMERCIAL deliverable has been evidenced on its assigned branch. No production cutover, real payment activation or customer-data admission is accepted.


## Current acceptance boundary — 2027-01-02 11:40 UTC+07

В main на текущем HEAD `3ed1bcd36d3619601c1dc8b5a90883aa2021eff7` подтверждён CI PASS #53248865414; этот commit содержит owner-doc refresh, а не новую SaaS feature integration. CORE W5 latest code remains branch-only and its latest W-4 #53249023366 failed on PG16/PG17. DESIGN latest audit and SECURITY latest UI audit are still running; SECURITY technical CI/W-4/W-3.1/static/drift checks passed on its exact HEAD. PR #180 remains open/unmerged. Поэтому не расширять список accepted-in-main за счёт новых веточных изменений. Customer-data admission and production activation remain NO-GO.
