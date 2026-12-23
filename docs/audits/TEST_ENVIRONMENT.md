# TEST_ENVIRONMENT — воспроизводимая среда аудита (2026-12-22-run-001)

## 1. Базовые компоненты (фактические версии прогона)

| Компонент | Версия | Примечание |
|---|---|---|
| ОС песочницы | Linux x64 (uid 1001, без root) | sudo недоступен |
| Node.js | v24.23.0 | engines приложения: >=22.12 |
| npm | 11.21.3 | registry доступен |
| git | 2.x | полный клон всех веток |
| Playwright браузер | chromium-headless-shell **1255** (Chrome Headless Shell 159.0.8154.6) | ставится `npx playwright install chromium` в `web/` |
| Docker / PostgreSQL | отсутствуют | root для apt недоступен → pg-контур BLOCKED |

## 2. Подготовка

```bash
git clone https://github.com/avsuglobov/Var3-Qwen.git && cd Var3-Qwen/web
npm install                # ~440 пакетов; нативный better-sqlite3 собирается
npx playwright install chromium
npx tsc --noEmit           # PASS, 0 ошибок
npx vitest run             # 1234 passed / 1 failed (tac-keys, нужен PG) / 7 skipped
npx next build             # PASS
```

## 3. TAC-keyring (ОБЯЗАТЕЛЬНО для `next start`/`next dev` — см. AUDIT-002)

```bash
# /tmp/tac-keyring.json — права строго 0600, владелец = процесс, обычный файл, не симлинк
cat > /tmp/tac-keyring.json <<'EOF'
[{"key_id":"tac-202612-dev-001","max_ttl_seconds":120,"secret":"<64+ байт hex>"}]
EOF
chmod 600 /tmp/tac-keyring.json
```

Формат: JSON-массив 1–2 записей `{key_id, max_ttl_seconds, secret}`; `key_id` = `tac-YYYYMM-<dev|test|staging|production>-<NN>` (месяц 1–12); secret — hex 32–512 байт; TTL 5–300 с. Файл: 0600, uid процесса, nlink=1, ≤64 КиБ.

## 4. Запуск сервера (проверенный набор переменных)

```bash
rm -rf /tmp/aiws-data && mkdir -p /tmp/aiws-data
AIWS_TAC_KEYRING_PATH=/tmp/tac-keyring.json \
AIWS_TAC_ENV=dev \
AIWS_ALLOW_OPEN_MODE=1 \
AIWS_DEBUG=1 \
AIWS_REQUIRE_SETUP_CODE=0 \
AIWS_MASTER_KEY=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa \
AIWS_DB_DRIVER=file \
AIWS_DATA_DIR=/tmp/aiws-data \
NEXT_TELEMETRY_DISABLED=1 \
node node_modules/next/dist/bin/next start -p 3210
```

- Без первых двух переменных сервер завершается `process.exit(1)` (evidence/server-startup-tac-rejection.log).
- `AIWS_ALLOW_OPEN_MODE=1` — открытый режим (только для e2e/демо; в production запрещён). Для сессионных проверок используйте `POST /api/auth/bootstrap {login, password, password2}` (bootstrap работает только до первого пользователя).
- `AIWS_MASTER_KEY` — hex-64 (32 байта). В production: env или существующий master.key (автосоздание файла в prod запрещено).
- Драйверы: `AIWS_DB_DRIVER=file` (dev/e2e) | sqlite (дефолт, `.data/db.sqlite3`) | `postgres` + `DATABASE_URL` (BLOCKED в среде аудита).

## 5. Прогоны аудита (сценарии run-001)

```bash
# e2e-наборы (harness сам поднимает next start; TAC-переменные должны быть в env!)
export AIWS_TAC_KEYRING_PATH=/tmp/tac-keyring.json AIWS_TAC_ENV=dev
export AIWS_MASTER_KEY=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
rm -rf /tmp/e2e-crm && mkdir -p /tmp/e2e-crm
AIWS_REQUIRE_SETUP_CODE=0 AIWS_ALLOW_OPEN_MODE=1 AIWS_DEBUG=1 \
AIWS_DB_DRIVER=file AIWS_DATA_DIR=/tmp/e2e-crm PORT=3241 node e2e/crm.check.mjs

# против уже запущенного сервера (учтите AUDIT-007 — обрыв финализатора):
BASE_URL=http://127.0.0.1:3210 node e2e/api.check.mjs
```

Скрипты аудита run-001 (сохранены в `runs/2026-12-22-run-001/evidence/`):
- `tenant-isolation.check.mjs` — два пользователя, IDOR read/write, switch-авторизация, CSRF, unauth
- `same-user-2ws.check.mjs` — реплика методики ранней сессии: один пользователь, две области, IDOR из второй
- `security-probes.check.mjs` — hash-раскрытие, rate-limit, XSS-хранение, traversal, billing/AI-usage
- `final-probes.check.mjs` — API-key lifecycle, export-утечки, viewer-роль
- v1-проба — см. `evidence/v1-probe2.out` (inline-скрипт в протоколе)

## 6. Известные ловушки среды

1. **Bootstrap-поля:** `{login, password, password2}` (НЕ passwordConfirmation); POST-лид требует `channel` И `stageId` (справочник `/api/reference/channels`, stage `new`/`work`/`qual`); POST `/api/api-keys` требует `name` (полный ключ в поле `secret` ответа, ОДИН раз).
2. **`/api/debug`** отвечает 404 без `AIWS_DEBUG=1` (этап 19) — наборы, проверяющие панель сбоев, требуют флаг.
3. **`next start` + `output: standalone`** — предупреждение Next (рекомендует `.next/standalone/server.js`); для аудита достаточно `next start`, для точного prod-контура — standalone-сервер.
4. **`switch` с `workspaceId: undefined`** = осознанный выход в default-режим (200, `activeWorkspaceId: null`), а не ошибка.
5. **AI reply** без провайдера: валидный payload (`scope:"boss"` или `scope:"test"` с `agentId`) → 503 `ai_not_configured`; payload без обязательных полей → 400 (это не «сбой»).
6. Порт/данные: каждый набор требует СВЕЖИЙ `AIWS_DATA_DIR` и свободный порт (осиротевшие next-server держат 3101 — `waitPortFree` ждёт 30 циклов).
7. Память: tsc/vitest на машине 4 ГБ — запускать поочерёдно, убивать осиротевшие next-server (`pkill -f next-server`) перед typecheck.

## 7. Ограничения воспроизводимости

- PostgreSQL-контур (миграции, workspace_kv, pg-поиск, write-behind) воспроизводится только на машине с PostgreSQL 16/17 — в среде run-001 недоступен.
- Внешние интеграции (mail/telegram/vk/avito/amocrm) — требуются тестовые учётные записи; в run-001 исключены (запрет боевых данных).
