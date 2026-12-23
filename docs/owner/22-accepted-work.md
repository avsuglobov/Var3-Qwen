# 22. Что уже сделано и принято

**Срез:** 2026-12-23 UTC  
**Кодовый срез перед owner-doc refresh:** `d2580c7e8571705529320790cddd51af0bb97d23`  
**Последний code-bearing merge на момент актуализации:** `a16b573fa54942d387df4723622cce32c74b9a39` (PR #124); W-3.1 вошёл ранее через PR #123.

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
- PR #123 и #122 не слиты. PR #123 на HEAD `4a7511f0415f` имеет 1 295/1 295 тестов PASS и содержит Tenant resolver/control-plane code, но без owner-approved mapping, полного live-PG Tenant runtime acceptance и cutover это не принято. 18/18 Workspace тестов run-001 также не доказывают Tenant isolation на PostgreSQL.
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

Текущий main HEAD `1cb332246507862bf211b7aee2ac3af96dfcc19a` не содержит новых code-bearing изменений после PR #121. Все результаты PR #123, включая 1 295 успешных тестов и реализацию Tenant resolver/control-plane, остаются в Draft-ветке. Их нельзя переносить в «принято» до merge, live PostgreSQL isolation tests, owner-approved mapping и operational acceptance.


## Дополнение к статусу принятия — 2026-12-22 15:18 UTC

PR #123 HEAD `b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8` получил 1 296/1 296 тестов PASS и W-3.1 live PostgreSQL suite 8/8 на PG16 и 8/8 на PG17. Это статус «проверено на branch HEAD» для ограниченного набора сценариев, но не «слито», не «принято владельцем» и не «эксплуатационно принято»: PR Draft, OAD-01 mapping не утверждён, полный request surface/provisioning/cutover не принят.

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
