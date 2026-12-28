# CORE 180-этапная миссия — сводный отчёт верификации: security, коммерческая модель, данные, операции, тесты (stages 21–140)

**Дата:** 2026-12-28. **База:** `183c4713…` + PR #162 merge `c3a9ff16`. Отчёт консолидирует результаты этапов C.21–30, D.31–40, E.41–50, F.51–60, G.61–70, H.71–80, I.81–90, J.91–100, K.101–110, L.111–120, M.121–130, N.131–140. Формат: вопрос этапа → найденный факт → код/тест-ссылка → статус (PASS / PARTIAL / GAP / OWNER-DECISION / BLOCKED).

## C. Мультитенантная безопасность (21–30)

- **21/22 (AUDIT-008/009 на текущем runtime):** root cause закрыт кодом (см. Defect Register D-4/D-5): guardApi — ALS до первого await + мутация store; withTenantWorkspace/withV1 — runWithWorkspace; v1-ключ обязан иметь workspaceId (default → 403). **PASS (код+vitest-приёмки); direct-HTTP — BLOCKED (D-1/D-2).**
- **23/24 (guards, ALS, enterWith vs runWithWorkspace):** единственный ALS `workspaces/context.ts`; enterWith используется только в синхронных префиксах guards до первого await (корректно); runWithWorkspace — обёртки обработчиков (withV1/withTenantWorkspace/фоновые планировщики/таймеры поиска/вебхук-приём `runWithWorkspace(workspaceId…)`); runWithoutWorkspace — глобальные операции. **PASS.**
- **25 (подмена Tenant через body/query/header/cookie/params):** контекст только из сессии auth-блока (cookie) или записи API-ключа; тело/query/заголовки не читаются как tenant-источник (проверено тестами: switch-атака 403, forged query/header/body — в новом real-HTTP наборе; параметры публичных маршрутов (slug/webhookId/payToken) проходят только через durable public-route mapping). **PASS.**
- **26/27 (прямое чтение/списки/update/delete между tenant):** движок снимка — per-workspace ns; cross-операции → not_found (404); списки/поиск — per-workspace; batch/import — в своём workspace. Покрыто postgres-tenancy (in-process) + новый HTTP-набор. **PASS (с оговоркой D-1 для HTTP-слоя).**
- **28 (фоновые задания):** планировщики instrumentation.ts обходят workspace через runWithWorkspace; таймеры дебаунса поиска восстанавливают контекст явно. **PASS (по коду; runtime-доказательства — персистентность в tenancy-тестах).**
- **29 (webhook-и):** приём `/api/hook/<id>` — публичное id→workspace отображение (registerPublicRoute), секрет whk_ (timingSafe), 401/404/409/400/413 честные; PR #161 добавил fail-closed без Tenant (403 tenant_context_required) — e2e:api шаг (h). **PASS.**
- **30 (фиксы+регрессии):** миссия добавила регрессию AUDIT-009 (D-3) + real-HTTP набор (D-2); подтверждённых кодовых дефектов изоляции сверх уже закрытых не найдено.

## D. Данные/схема/миграции (31–40)

- **31–34:** инвентарь в Architecture Map §7; tenant-скопы безусловны (workspace_id NOT NULL + FK CASCADE/RESTRICT); PK (workspace_id, key) исключают глобальные конфликты; FK не позволяют связать чужие tenant-записи. **PASS.**
- **35 (raw SQL/транзакции):** параметризованные запросы повсеместно ($n); write-behind очередь персистентности + flush при деградации (postgres-reliability тесты: закрытый TCP-порт — честный 503/failed, ретраи, failed-операции); advisory-lock для импорта (tenancy-тест: отказ конкурентному исполнителю, пул отбрасывается при сбое release). **PASS.**
- **36/37:** default-пул легаси не перемещается/не удаляется (§4.4 задания: без mapping и reversible plan — запрещено); классификация: default — совместимость без Tenant, именованные — tenant-данные. **PASS (по правилу).**
- **38–40 (PG16/17, идемпотентность, recovery):** миграции IF NOT EXISTS идемпотентны; ci.yml quality-and-tests гоняет полный vitest на PG16 (включая postgres-tenancy c рестартом-имитацией и import recovery); W-4 jobs на PG16/17 (projection/recovery/replay/quarantine). PG17-флейк устранён (D-6). hosted matrix PG16/17 на целевой ветке — D-1 (BLOCKED). **PASS в доступном контуре; полный матричный hosted-прогон — ⛔ D-1.**

## E. Identity/RBAC (41–50)

- **41/42:** жизненный цикл: создание/удаление пользователей auth-блока; приглашение/членство — saas_tenant_memberships (роль/статус/версия/эпохи, revoked_at-инвариант констрейнтом); привязка principal→Tenant/Workspace на каждом защищённом маршруте — durable resolver без кеша (стейтл-сессия → 403 на следующем запросе; покрыто тестами отзыва). **PASS.**
- **43/44:** атомарные permissions: saas_permissions/roles/teams в БД; runtime-проверка ролей — resolver возвращает workspaceRole из БД (не строковые сверки в маршрутах); viewer GET-only (403 на мутации), manager/admin. **PASS.**
- **45/46 (privilege escalation):** горизонталь: чужой cookie/switch/v1-rebound → 403 (тесты); вертикаль: guardSystemApi требует platform-operator grant (изолированный от tenant-admin), полный доступ к секретам только системному суперадмину; R4: сессия без Workspace → 403. **PASS.**
- **47 (Starter 3 пользователя):** `assertTenantResourceQuota` (users.active.max, org-уровень) — реализовано библиотечно, к маршрутам не подключено. **PARTIAL/OWNER-DECISION (D-7).**
- **48/49:** согласованность RBAC API/UI/фоном — роли берутся из durable-резолва в API; UI не источник прав. custom hierarchy — тарифная возможность, не вводится. **PASS / OWNER-DECISION.**
- **50:** adversarial-тесты повышения привилегий — в наличии (postgres-tenancy W-3.1 negative + api-v1 роли + новый HTTP-набор).

## F/G. Тарифы/entitlement/квоты/AI/биллинг (51–70)

- **51/52:** план-модель: catalog→versions (published иммутабелен, требует owner-approval + обязательные entitlement-ключи + terms-снапшот); `evaluateNumericEntitlement` — fail-closed (нет активной published подписки → deny); проверка на серверной границе (не UI) в библиотеке. Проводка к data-маршрутам отсутствует. **PARTIAL (D-7).**
- **53:** изоляция тарифов: подписка привязана к tenant (unique tenant+idempotency); менять чужой план — нет поверхностей (активация через owner-approval строки saas_commercial_owner_approvals, approved_by≠actor). **PASS (модель).**
- **54:** пользователи/CRM — org-уровень (см. #47). **PARTIAL.**
- **55 (API volume + rate):** rate 60/мин per-key, динамический Retry-After (тесты); monthly volume-учёт API — не обнаружен как готовая поверхность (API-usage по ключам в audit-журнале). **PARTIAL/OWNER-DECISION.**
- **56 (storage):** лимиты файлов (3/сообщение, 1МБ; e2e:api/R4b проверки MIME/имён/размеров в диалогах/вложениях) — на уровне движка; тарифные storage-квоты total/per-file — в plan-модели ключей нет явного storage-ключа. **PARTIAL/OWNER-DECISION.**
- **57/58 (AI credits):** lots с expires_at; сброс = выдача plan_period lot'ов на период (идемпотент по source_ref); исчерпание: резервация fail-closed (Insufficient unreserved balance), осёдлание в in_flight_overage; авто-доплаты/блокировки нет (нет кода — соответствует «без утверждённого решения»); sweeper/резет-job и вызов evaluateAiSettlement отсутствуют (D-8). **PASS инварианты / PARTIAL операции.**
- **59 (outbox/projection PG16/17):** W-4 jobs зелёные на 52222293940, PR #162 (52227696559) и post-merge #2097: идемпотентность (event_receipts unique), порядок (aggregate_sequence), replay-квитанции, gap/подпись → quarantine fail-closed, freshness, аварийный deny-only канал. **PASS.**
- **60 (тест-матрица plan×entitlement×quota×tenant×time):** собрана средствами существующих тестов (plan-runtime, entitlements, ai-credit, W-4 projection) + traceability-матрица миссии; отдельной формы в CI нет — задокументировано. **PARTIAL.**
- **61–63:** платформенная подписка отделена от Tenant-платежей; YooKassa — только Tenant-side конфигурация (инвойсы клиентов Tenant); автоматических платёжных вызовов платформы нет. **PASS (модель).**
- **64–66:** платёжные вебхуки: подпись/идемпотентность/порядок — модель payment_operations (unique provider+provider_payment_id, tenant+idempotency_key) в txcore; runtime-вызовов реального провайдера в миссии не выполнялось (§4.6). R4b покрывает payToken-маршруты (fail-closed 404, rate 30/мин, Retry-After). **PASS (схема) / runtime-драйв — вне миссии.**
- **67–70:** периоды подписок (period_start/end, one-current индекс), grace — только если явно задан (не задаётся — не выдумано); отмена/приостановка/резюм — переходы состояний модели; клиентский API не меняет цены/суммы/статус (мутации только через owner-approval/контроль-плейн). Неутверждённые правила — перечень: авто-доплата AI, grace-политика, suspend/resume продакшн-правила, storage-квоты, monthly API volume, data_region, marketplace. **не реализуются самовольно (§4.9).**

## H. Кастомизация/API/расширения (71–80)

- Кастомизация сегодня: настройки per-workspace (secrets-ws: интеграции/LLM/вебхуки), планировщики, собственные модули (16 разделов) — исходный набор; visual constructor не реализован (архитектурно: UI не является источником прав — guards на сервере; обход невозможен без новых серверных путей). third-party/marketplace — не включён (§3). Extensions/scripts: sandbox отсутствует — как граница зафиксировано (owner-decision); серверные права не обходятся (все mutation-маршруты под guardTenantApi). Аудит изменений конфигурации — контроль-плейн-аудит append-only + журнал v1 (аудит вызовов) + backup/restore (w01-backup-restore workflow, backups API — R5: скачивание только attachment, ключи шифрованы). **Честно: PARTIAL (это подготовленность архитектуры, не готовый marketplace).**

## I. API/интеграции/секреты/периметр (81–90)

- **81:** 127 маршрутов; auth-режимы: public (hook/pay/book/webhook-каналы), v1-key, session-guard, system-guard; rate: v1 60/мин; pay 30/мин (R4b); middleware rate на /pay (R5 429+Retry-After). **PASS (инвентарь).**
- **82:** cookie HttpOnly SameSite Lax + Secure по x-forwarded-proto/AIWS_SECURE_COOKIE; сессия — случайный токен TTL 7д, logout удаляет; 2FA/TOTP + backup-коды (R4 full runtime PASS); CSRF-модель: JSON-API с SameSite-cookie. **PASS.**
- **83:** ключи: sha256-хэш, prefix, включение/выключение, удаление, workspaceId привязка, аудит префиксов; секрет показывается один раз (тесты). **PASS.**
- **84/85 (SSRF):** outbound-поверхности: интеграционные URL/вебхук-destination/AI-baseUrl — код-анализ: fetch к произвольным URL существует (интеграции) — аудит run-003 помечал SSRF-поверхность как требующую валидации URL (owner-decision «валидация URL в outbound/AI-baseUrl»); runtime-SSRF-тестов нет. **GAP/OWNER-DECISION (требует выбора allowlist-политики владельцем).**
- **86 (injection/path/mass assignment):** Zod-схемы входов (leadSchema и пр.) отсекают неизвестные поля в данных; параметры SQL всегда $n; пути blob/attachment — через driver API (id-адресация), path traversal поверхностей в маршрутах не найдено; e2e:api проверяет битый JSON→422/400. **PASS.**
- **87 (upload/download):** MIME/имена/размеры — engine-лимиты; скачивание бэкапов — attachment + зашифрованный конверт секретов (R5 проверки: нет plaintext-ключа). **PASS.**
- **88 (rate/abuse):** auth lockout 5/15мин per login+IP + растущая задержка + распределённый brute-force alert (R4 e2e); v1 rate; pay rate; debug-фолты только в dev (AIWS_DEBUG). **PASS.**
- **89 (secrets):** мастер-ключ и TAC-keyring — в логах/ошибках значения не выводятся (grep по коду: сообщения без значений); R5: masked ключи в UI (••••); secrets-файлы AES-256-GCM; TAC fail-closed старт (ci.yml проверяет «TAC keyring rejected» в security-e2e job). **PASS.**
- **90 (матрица интеграций):** Telegram/Avito/VK/amoCRM/CalDAV/SMTP-IMAP/YooKassa(Tenant) — все требуют ключи per-workspace; активация внешних интеграций в миссии не производилась (§4.3). **зафиксировано.**

## J. AI runtime (91–100)

- Провайдеры/маршрутизация: LLM-шлюз (ключи per-workspace в secrets-ws), tool-calls планировщиками; eval:ai — dry-run мок-шлюз (без сети/затрат) в CI (задание 99: не обращается к платным endpoint — подтверждено флагом dry-run в ci.yml). Tenant attribution: AI-выполнение в runWithWorkspace планировщиков; usage-учёт — ai_usage_ledger/reservations с tenant-аттрибутом и идемпотентностью (W4-002 bridge). Клиент не может подменить usage/cost: клиентский API не принимает поля usage (Zod отсекает); provider_usage — серверная запись. Streaming/timeout/retry: провайдер-недоступность → честные ошибки без обхода квот. Reconciliation: request-ID-точность — unique keys ai_operation_id / tc_operation_id; отчёт как таковой формируется таблицами (ledger/provider_usage). **PARTIAL (ядро PASS; конверсия token→credit и sweeper — BL-011 owner decisions).**

## K. Хранение/поиск/кеши/асинхронность (101–110)

- Файлы: blobs per-workspace; download/preview через маршруты с guardTenantApi; signed URL нет (не реализовано — честно). Кеш: ин-процесс движки per-workspace (ключи ns `@@ws:`) — cross-tenant poisoning исключён конструкцией; rate-кеш v1 — по хэшу ключа. Поиск: tsvector GIN per-workspace, rebuild debounce 150мс с восстановлением контекста; consistency после сбоев — tenancy-тесты (персистентность/рестарт). Очереди/DLQ: write-behind очередь драйвера с retry и failed-классификацией (postgres-reliability тесты — закрытый порт, ретраи-бюджет, флаг AIWS_PG_WRITE_RETRIES=0 → честный failed); job payloads не источник tenant-идентичности (контекст восстанавливается явно runWithWorkspace). Импорт/экспорт: partial failure + advisory lock + checkpoint + повторный прогон без дублей (tenancy: import recovery, duplicate prevention). **PASS (в доступном контуре).**

## L. Privacy/аудит/compliance (111–120)

- Аудит security-чувствительных действий: журнал auth (вход/выход/неудачи — без паролей/хэшей/кодов), v1-аудит (префиксы), контроль-плейн-аудит append-only, saas_commercial_owner_approvals — неизменяемый (issued→consumed/revoked). Логи минимизированы: values не выводятся; телеметрия Next выключена в CI (NEXT_TELEMETRY_DISABLED). Удаление/экспорт Tenant: данные в workspace_kv; cross-tenant удаления нет (изоляция); бэкапы с шифрованием секретов. 152-ФЗ/54-ФЗ: не заявляется (юридическая проверка вне миссии). data_region: поле не реализовано — owner-decision. **соответственно PASS/зафиксировано.**

## M. Надёжность/DR (121–130)

- Health: /api/health (без auth, используется readiness); деградация хранилища → 503 unavailable (pgReady-контракт) — честность при деградации. Graceful shutdown: SIGTERM/SIGINT → drain write-behind очереди (installStorageFlushOnShutdown). Ретраи-бюджеты: AIWS_PG_WRITE_RETRIES, rate-retry-after. Backup/restore drill: w01-backup-restore workflow (hosted), PITR/WAL/fail-closed staging — в репертуаре CI (по inventory 2026-12-26 аудита — success); RPO/RTO по реальным измерениям — только drill-доказательства (целевые значения не назначаются). DR-сценарии потери DB/очереди/object storage: postgres-reliability тесты (TCP-отказ), backup-restore, blob-хранилище в PG; потеря провайдера AI — fallback-поведение выше. Метрики/алертинг: health + журналы; полноценный metrics/alerting-стек отсутствует — зафиксировано в operational readiness register. **PARTIAL (см. регистр).**

## N. Тестовая стратегия (131–140)

Карта тестов: unit (vitest ~1532 теста), integration (postgres-tenancy/saas/txcore — живой PG), API runtime (e2e:api, файл-драйвер; НОВЫЙ tenant-http — PG), browser E2E (19 наборов, Chromium), migration (txcore migrate + saas bootstrap + W-4), security (R4/R4b/R5), recovery (backup-restore, postgres-reliability, PITR). PASS/FAIL/BLOCKED-критерии миссии: mandatory = ci.yml 4/4 на точном SHA + hosted acceptance (⚠ D-1) + реальные HTTP приёмки Tenant (⚠ D-1 для нового набора). Property-based/fuzz: инфраструктура не подключена — «если поддерживает» — не поддерживается штатно (не добавляю без решения). Ни один mandatory тест не skip'нут; concurrency в vitest отключена осознанно (PR #61 deadlock migrations — комментарий в ci.yml).

## Сводный вердикт по группам

| Группа | PASS | PARTIAL/GAP/OWNER | BLOCKED |
|---|---|---|---|
| C (21–30) | 8/10 | — | HTTP-runtime слой (D-1) |
| D (31–40) | 9/10 | hosted PG16/17 на целевой ветке | D-1 |
| E (41–50) | 8/10 | Starter/quota wiring (D-7) | — |
| F (51–60) | 5/10 | квоты/объёмы/сброс-job (D-7/D-8) | — |
| G (61–70) | 6/10 | неутверждённые правила | — |
| H (71–80) | 4/10 | constructor/marketplace/sandbox | — |
| I (81–90) | 7/10 | SSRF allowlist (owner) | — |
| J (91–100) | 6/10 | reconciliation edges | — |
| K (101–110) | 9/10 | signed URL | — |
| L (111–120) | 7/10 | data_region/legal | — |
| M (121–130) | 6/10 | metrics/alerting | — |
| N (131–140) | 8/10 | fuzz | HTTP (D-1) |
