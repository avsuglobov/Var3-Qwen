# S2-01B-R1 — Исправление отчёта Schema Foundation Implementation Scope

**Исполнитель:** AI CORE  
**Тип работы:** только анализ и документация  
**Исходный документ:** [S2-01B Schema Foundation Implementation Scope](../design/S2-01B-SCHEMA-FOUNDATION-IMPLEMENTATION-SCOPE-20261231.md)  
**Базовое архитектурное решение:** S2-01A Contract Freeze Decisions  
**Цель:** устранить замечания ревью до передачи Schema Foundation на отдельное решение о реализации.

## 1. Обязательные исправления

### R1 — Identity bridge для пользователей

В отчёте описан W-3 ↔ TC bridge для Tenant/Workspace, но не определён User identity bridge. В текущем W-3 `user_id` имеет тип TEXT, а TC actor/user identity использует UUID; совпадение UUID в тестовых данных не доказывает production mapping.

AI CORE должен:
- проследить фактические источники идентичности и все пути создания/изменения/удаления пользователей и membership в W-3 и TC;
- предложить явную таблицу/контракт отображения W-3 user ID → TC user UUID, включая уникальность, FK, состояние mapping, аудит, lifecycle и запрет угадывания по login/email/name;
- определить поведение для не-UUID, orphan, duplicate, disabled/revoked и unmapped identities;
- показать, как membership/revocation и смена статуса отражаются на проверках TAC и не допускают сохранения устаревших полномочий;
- указать, какие части возможны атомарно в одной БД, а какие требуют отдельного протокола.

Не копировать пароли, password hashes, salts, MFA secrets или иные credentials из W-3 в TC без отдельного обоснования и решения владельца.

### R2 — Совместимость и миграция Outbox state machine

Отчёт предлагает новые состояния `leased`, `retry_scheduled`, `dead_letter`, `reconciliation_pending`, `suspended_hold`, тогда как текущая TC reference schema использует `pending`, `delivering`, `delivered`, `failed`, `dead`; существующий runtime `tm.ts` вставляет только базовые поля.

AI CORE должен:
- составить точную таблицу соответствия старых и новых состояний и допустимых переходов;
- определить expand-first миграцию CHECK constraints/columns/defaults и поведение старых и новых бинарников при смешанных версиях;
- объяснить, как мигрировать уже существующие строки в каждом состоянии, включая активную lease, неизвестный результат provider delivery и исчерпанные попытки;
- не приравнивать `failed` к `dead_letter` или `delivering` к `leased` без доказательства эквивалентности;
- зафиксировать, какие значения/переходы нужны для совместимости существующего `tm.ts`, и какие изменения относятся только к будущему worker slice;
- добавить rollback/pause semantics без удаления или потери backlog.

### R3 — Полная гарантия синхронизации Tenant/Workspace lifecycle

Bridge описан как механизм синхронизации W-3 и TC fences, но не определены все писатели и гарантия, что изменение не обойдёт синхронизацию.

AI CORE должен:
- перечислить все фактические пути изменения Tenant status/generation, Workspace mapping/status/generation и membership/revocation в W-3 и TC;
- для каждого пути указать механизм синхронизации: одна транзакция/trigger, transactional outbox + consumer, либо иной доказуемый механизм;
- описать порядок блокировок и защиту от deadlock, гонок, повторной доставки и reorder;
- определить fail-closed поведение при рассинхронизации, недоступности consumer и неизвестном результате COMMIT;
- определить измеримую максимальную staleness window, если синхронизация не атомарна; если безопасную границу задать нельзя — запретить TC command admission до reconciliation;
- описать bootstrap/backfill, непрерывную проверку соответствия и recovery после сбоя;
- доказать, что все каналы изменения закрыты, включая административные/операторские и фоновые процессы, а не только обычные API routes.

### R4 — Явный контракт User/Tenant/Workspace identity и membership

Добавить единую матрицу canonical authority: какая система является источником истины для User, Tenant, Workspace, Tenant membership, Workspace membership, lifecycle status и generation. Указать типы ID, FK/уникальность, допустимые преобразования и границы доверия. Не считать равенство UUID достаточным доказательством принадлежности или авторизации.

## 2. Требуемые артефакты

Обновить исходный S2-01B документ на ветке `Coordination` (не создавать параллельный отчёт без необходимости), добавив:
1. отдельный раздел “Review corrections R1–R4” с решениями и обоснованием;
2. обновлённые таблицы схемы/constraints/indexes и file-by-file plan;
3. миграционные последовательности expand → backfill/reconcile → validate → contract, включая mixed-version matrix и rollback;
4. PG16/PG17 acceptance/fault matrix для каждого R1–R4;
5. список остаточных OPEN решений с owner, требуемым решением и блокирующим последствием;
6. короткий changelog и точные исходные SHA, на которых основан анализ.

Если доказательств для конкретного механизма нет, пометить его **OPEN / BLOCKER**, не выдавать предположение за существующую гарантию.

## 3. Проверки и evidence

До анализа заново получить и записать актуальные SHA:
- `main`;
- `Coordination`;
- целевой CORE branch `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`.

Проверить реальные исходники, миграции, workflow и тесты по всем затронутым путям. Для каждого существенного утверждения привести путь файла и конкретный символ/DDL/test либо точный диапазон строк. Не опираться на старые SHA, тестовые UUID как production evidence или только на комментарии в SQL.

Acceptance:
- все четыре пункта R1–R4 закрыты доказательствами либо явно оставлены OPEN/BLOCKER с объяснением;
- старые/новые Outbox states и mixed-version поведение не противоречат существующему runtime;
- перечислены все lifecycle writers и механизм их синхронизации;
- есть тесты на stale mapping, revoke, duplicate/reordered sync, crash/unknown COMMIT и legacy outbox rows;
- PG16 и PG17 рассмотрены отдельно;
- отчёт повторно прочитан после публикации, diff ограничен документацией.

## 4. Жёсткие границы

- Работать только в существующей ветке `Coordination`.
- Не менять `main`, CORE branch, Issue #174 или другие ветки.
- Не менять source code, DDL, migrations, tests, workflows, runtime flags, DB или deployment.
- Не создавать ветки и PR.
- Не запускать миграции и не заявлять, что тесты пройдены: это scope correction, а не реализация.
- Не расширять Inbox, billing/AI ledger, provider worker или business-domain scope.
- Не считать это задание разрешением на реализацию. После исправленного отчёта требуется отдельное решение владельца.

## 5. Итоговый ответ

В комментарии/ответе сообщить:
- commit SHA и ссылку на обновлённый документ;
- краткий статус R1–R4: CLOSED WITH EVIDENCE или OPEN/BLOCKER;
- какие доказательства/тестовые сценарии добавлены в план;
- подтверждение, что изменялась только документация в `Coordination`.
