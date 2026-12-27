# backend-results — 2026-12-26-run-002

**База:** main @ 338685f · **Среда:** Node 24.23.0, Next 15, PG 16.4 (portable), file/sqlite/postgres драйверы.

## 1. Инструментальные проверки

| Проверка | Статус | Факт |
|---|---|---|
| `npx tsc --noEmit` | PASS | 0 ошибок |
| `npx vitest run` (без PG) | FAIL | 1476 passed / 4 failed / 49 skipped (1529); файлы: hooks.test.ts (2 — публичные маршруты на file), tac-keys.test.ts (2 — нужен PG), tenant-authorization-guard.test.ts (1 — ALS guardV1) |
| `npx vitest run` tac-keys + tenant-lifecycle + saas-commercial (живой PG) | PASS | 14 + 3 + 3 теста |
| `npx next build` | PASS | 60+ dynamic routes; middleware 35.4 kB |
| `next start` без TAC | FAIL (ожидаемо, fail-closed) | exit(1) — AUDIT-002 |
| `next start` с TAC на file | PASS | Ready 624 мс |
| `next start` с TAC на postgres | PASS | production guard потребовал настоящий пароль БД (trust-пользователь заблокирован) — честный fail-closed |

## 2. Серверный слой — карта

- **Ядро данных:** snapshot-движок `lib/api/local-adapter.ts` поверх `StorageDriver` (file / sqlite / postgres). Мультитенантность — суффикс ключа `@@ws:<id>` + в PG — колонка workspace_id. **Дефект AUDIT-008/009: ALS-контекст теряется между guard и обработчиком → все данные в default.**
- **Авторизация (W-3.1):** сессии в secrets.json (AES-GCM), пароли scrypt; `guardApi` — durable SQL-резолвер (tenant/membership/workspace, active-only, epoch-консистентность); платформенный оператор — отдельный грант; строгий guard для lifecycle-мутаций. Runtime-подтверждено: 401 без сессии, 403 без workspace, 403 hostile switch, 503 при недоступности резолвера.
- **TAC (транзакционные ключи):** keyring 0600/nlink=1/hex-валидация; обязательность блокирует старт без env (документации нет — AUDIT-002).
- **Планировщики (instrumentation.ts):** авто-синхронизация, mail/telegram poller, due-checker, календарь, отчёты, outbound, workflows, бэкапы, дайджесты — стартуют при `next start`; в среде аудита без внешних систем — пассивны (корректно).
- **SaaS-слой (`lib/server/saas/`, 1939 строк):** контракты entitlements/subscription/billing/ai-credits/product-blocks + runtime-модули commercial-runtime/quota-runtime/ai-credit-runtime. Интеграционные тесты (живой PG) — PASS: план-версии без явных значений и отдельного owner-approval не публикуются; версии иммутабельны; выдача owner-approval без активного оператора — отказ; entitlement-поиск без активной подписки — отказ.
- **Изоляция секретов:** secrets.json вне снимка данных; экспорт не содержит секретов (run-001 финальные пробы; в текущем проге повторно не снималось — NOT RUN).

## 3. Фоновые задачи и очереди

- Внутрипроцессные планировщики (unref-таймеры) — идемпотентный старт, graceful shutdown (`installStorageFlushOnShutdown`) — код-ревью PASS; runtime без внешних систем — NOT RUN.
- Автоматизации (workflows) — юнит-тесты PASS; runtime-проверка test-run — NOT RUN.

## 4. Конкурентность и идемпотентность

- bootstrap — сериализация цепочкой промисов (код PASS; гонка не воспроизводима в одном процессе).
- регистрация Tenant — pg_advisory_xact_lock + FOR SHARE; «ровно одна активация при конкурентности» — интеграционный тест PASS (живой PG).
- идемпотентность webhook — по телу; таймауты/повторы — на отправителе (документировано).

## 5. Обработка ошибок

Единый `ApiError` → HTTP по error-catalog (`lib/api/error-catalog.ts`), юнит-тест каталога PASS; 503 при инициализации PG; 429 с Retry-After; 403/401 — консистентные сообщения (runtime-пробы подтверждают).

## 6. Вывод по Backend

Инструментально зрелый слой (типы, тесты, сборка, fail-closed гейты) с **двумя runtime-дефектами класса изоляции данных (AUDIT-008 Critical, AUDIT-009 High)** и двумя дефектами эксплуатируемости non-PostgreSQL контуров (AUDIT-010/011). Юнит-покрытие имитирует вызов маршрутов вне Next-обвязки, что скрывает ALS-пробой — требуется e2e-изоляционный контур на реальном сервере.
