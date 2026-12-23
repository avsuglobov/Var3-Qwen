# История изменений базы знаний владельца

## 2026-12-22 — расширение owner-обзора платформы
- Добавлены четыре тематических документа: общая сущность платформы; принятые результаты; незавершённые и непринятые работы; планы, сложности и наложения.
- В документы встроены Mermaid-схемы архитектуры, статуса и зависимостей.
- Обновлены текущий статус, дорожная карта и реестр рисков с учётом PR #123 W-3.1.
- Обновлён полный GitHub-срез: 34 ветки, 125 PR, 13 открытых (12 Draft, 1 не Draft), 109 merged и 3 закрытых без merge; 918 коммитов main.
- Обновлены HEAD PR #123/#124/#125, сравнения веток и наложения #119/#120/#124/#123; PR #123 на новом SHA всё ещё имеет 9 упавших тестов.
- Отдельно отмечены несогласованность счётчиков browser e2e в run-001 и зелёный exit code UI-аудита при внутренних FAIL.
- Добавлены факты run-001 (AUDIT-001…007) и UI-аудита PR #124; результаты отделены от кода и не объявлены приёмкой.
- Эти изменения относятся только к owner-документации; исходный код приложения, тесты, workflow и инфраструктура не менялись.


## 2026-12-21 — актуализация статуса и GitHub-инвентаризации
- Обновлены текущий статус, дорожная карта, риски и история аудитов.
- Зафиксировано слияние PR #121 и 7/7 успешных checks на code-bearing SHA `3f4d61ff3d411c2f163a88211fca5518a972e948`.
- Разделены обычное SaaS-развитие и отдельные ворота critical OFQ-1 enablement.
- Уточнено, что Ubuntu Server startup reported не равен полной F-02 rehearsal acceptance.
- Обновлены карта разработки, реестр веток, реестр PR и индекс коммитов main.
- Инвентаризация: 31 веток, 122 PR (10 open, 109 merged, 3 closed unmerged), 897 коммитов в main.
- Owner-docs commits: `9032171e14add7e55201af3e56cfc6ab053f068d`, `cd83f1b52ce38a7bbeed46cbe2cec877989c3618`, `68b88f5887082d32a934c2efff6aca49f334548c`.

## 21.12.2026 — первоначальное наполнение
- Создана структура `docs/owner/`.
- Добавлены паспорт проекта, руководство владельца и тематические документы.
- Зафиксированы бизнес-принципы и результаты прежнего статического AI-аудита с пометкой о необходимости повторной проверки.
- Добавлены реестры веток, PR, коммитов и карта разработки.

## Правило ведения
Не создавать датированные копии документов без причины. Обновлять тематические документы на месте; историю изменений кода и документов хранит Git. Каждая статусная запись должна иметь дату, SHA и источник.

## 2026-12-22 — повторная GitHub-сверка и обновление карты

- Текущий main HEAD: `1cb332246507862bf211b7aee2ac3af96dfcc19a`. Между прежним срезом `16d9470c469659dd448224f1be9c0c83fc6aa685` и текущим HEAD — 14 коммитов только в `docs/owner/`; code-bearing merge остаётся PR #121 (`3f4d61ff3d411c2f163a88211fca5518a972e948`).
- Полная инвентаризация: 34 ветки, 125 PR (13 открытых: 12 Draft и 1 ready; 109 merged; 3 closed-unmerged), 932 коммита main. Пагинация branches/PR/commits завершена; глобальные Actions просмотрены частично.
- Исторический pre-merge snapshot PR #123: HEAD `4a7511f0415fb107a365f0f9b608e27db26c17a0`, 220/34, 169 файлов; CI 1 295/1 295 PASS, 22/23 checks success, 1 skipped. Позднее PR merged; актуальная приёмка записана ниже.
- PR #125: docs/audits-only, 69 файлов, 15/14, 34/34 check-runs success; 7 audit findings опубликованы в открытой ветке, не слиты.
- PR #124: job UI audit success не соответствует внутренним результатам P1b/P5 (оба FAIL). #119/#120: 23/23 checks success; #120 зависит от #119.
- Основания: [main HEAD](https://github.com/avsuglobov/Var3-Qwen/commit/1cb332246507862bf211b7aee2ac3af96dfcc19a), [PR #123](https://github.com/avsuglobov/Var3-Qwen/pull/123), [CI #51086315122](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51086315122), [PR #125](https://github.com/avsuglobov/Var3-Qwen/pull/125).


## 2026-12-22 15:18 UTC — ежедневная сверка GitHub и owner-документации

- Main на входе: `d15d4d1d60ebcb79684f1700aeab9b624e6aa179` (owner-docs only); последний code-bearing merge — PR #121, `3f4d61ff3d411c2f163a88211fca5518a972e948`.
- Обновлены факты PR #123 до HEAD `b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8`: 1 296/1 296 тестов; W-3.1 live PG16/17 8/8 на каждой версии; 26/27 check-runs success, 1 skipped.
- Проверены 34 ветки, 125 PR, 933 коммита main; global Actions: 100/9 477 (частичный просмотр). 33 рабочие ветки сравнены с main; у `audit/transactional-core-v1.5` нет общего ancestor.
- Уточнено, что Block A audit package находится в ветке без PR; в main видны последующие code-level fixes для F-01…F-05, F-06/F-07 требуют review, а severity summary содержит несоответствие.
- Уточнено, что P0 blob-GC исправление уже в main через PR #60 / commit `744267cc4244efc661af5025a15ccd9c607f6e01`; отдельная hotfix-ветка содержательно устарела.
- Изменения только в аналитической документации `docs/owner/`; исходный код, тесты, workflow, инфраструктура и ветки/PR не изменялись.
- Основания: [PR #123](https://github.com/avsuglobov/Var3-Qwen/pull/123), [CI #51090405977](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51090405977), [W-3.1 PG #51090406149](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51090406149), [main CI #51091585014](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51091585014), [PR #60](https://github.com/avsuglobov/Var3-Qwen/pull/60), [Block A audit branch](https://github.com/avsuglobov/Var3-Qwen/tree/audit/block-a-independent-security-audit-publication).


## 2026-12-22 15:38 UTC — подтверждение owner-doc commit

- Owner-doc refresh commit [264af713](https://github.com/avsuglobov/Var3-Qwen/commit/264af7138f33b9caa3c914ad4825505cbc55c1fc) содержит только 14 аналитических файлов `docs/owner/`; application code, tests, workflows и infrastructure не менялись.
- Main CI [#51097749919](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51097749919) — success: 96 test files, 1 242/1 242 tests, typecheck/lint/check:colors/eval:ai dry-run/production build и e2e security R4/R4b/R5 PASS.
- Предупреждение Vitest о ESM syntax в `vitest.config.ts` осталось non-blocking; job завершился success.

## 2026-12-23 — исправление GitHub-статуса после merge PR #123…#128

- Исправлено прежнее утверждение, что PR #123 остаётся Draft: GitHub подтверждает merge PR #123 в main, SHA `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`.
- W-3.1 принят в main в пределах merged implementation и проверок финального HEAD: 1,306 tests; PG16 11/11 и PG17 11/11; UI audit skipped.
- PR #124 merged UI mobile touch polish (`a16b573fa54942d387df4723622cce32c74b9a39`), PR #125 merged docs-only audit publication, PR #126 merged dependency update, PR #128 merged docs-only Block A audit publication.
- PR #127 W-4 — единственный открытый Draft; HEAD `51502aac2ab541d8d9f42b04ea1a25584f87d319`, checks queued, compare main: 267 ahead / 85 behind.
- Текущий main HEAD на момент документального обновления: `d2580c7e8571705529320790cddd51af0bb97d23`.
- GitHub branch search вернул активные refs `main` и `saas/w4-product-foundation`; старый список 34 веток сохранён как исторический снимок.
- Добавлено архитектурное решение OAD-TCP-01 о Trial eligibility / abuse protection; это спецификация, не реализация.

## 2026-12-23 — фиксация продуктовой модели тарифов и кастомизации

- Владелец согласовал назначение всех пяти тарифов: Free, Starter, Pro, Business и Enterprise.
- Зафиксирован Starter как полноценный рабочий тариф для самозанятых, ИП и очень малого бизнеса; лимит — 3 пользователя всего, включая владельца.
- Согласованы продуктовые роли Pro (профессионалы и небольшие команды), Business (небольшие и средние компании) и Enterprise (крупные организации со сложными требованиями).
- Согласованы четыре уровня кастомизации: базовые настройки; визуальный конструктор; API/интеграции/расширения; скрипты/индивидуальные модули/корпоративные настройки.
- Согласовано тарифное распределение: API начинается с Pro; Pro включает визуальный конструктор, автоматизацию, API, интеграции и базовые собственные расширения; Business добавляет скрипты и собственные расширения с ограниченной поддержкой индивидуальных модулей; Enterprise предоставляет индивидуальные модули и максимальную кастомизацию.
- Создана матрица тарифов и возможностей (docs/owner/25-tariff-capabilities-matrix.md); обновлён документ тарифов и биллинга и реестр решений.
- Цены, AI-квоты/overage, количественные лимиты (кроме 3 пользователей Starter), точные составы модулей и реализация не утверждались.
- Изменения выполнены только в аналитической документации docs/owner/; продуктовый код, тесты, workflow, конфигурация приложения и инфраструктура не менялись.
