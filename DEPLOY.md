# DEPLOY — запуск и эксплуатация AI Workspace (Var3-Qwen)

> Файл-источник правды по эксплуатации. План и статус работ — [ROADMAP.md](ROADMAP.md), история этапов — [MIGRATION.md](MIGRATION.md), подробности по коду — [web/README.md](web/README.md). Прод-контур: этапы 16–20 (#22–#26) и 29 (#35); демо-данные и сценарии показа — [DEMO.md](DEMO.md).

## 1. Требования

- **Node.js ≥ 22.12** (поле `engines`; vitest 5 / vite 8 на старых версиях не работают).
- Docker + Docker Compose — для контейнера (опционально, прод-контур этапа 19).
- Один инстанс процесса на каталог данных: планировщики (авто-синк этапа 13, дедлайн-чекер и напоминания этапов 23–24, workflow-тикер этапа 27, бэкапы этапа 29) работают in-process и рассчитаны на один процесс. Postgres и мульти-инстансность — вне объёма проекта; один инстанс обслуживает одну компанию.

## 2. Локальный запуск (dev)

```bash
cd web
npm ci
npm run dev        # http://localhost:3000
```

- Драйвер по умолчанию в dev — `file` (`.data/db.json`); для проверки прод-драйвера задайте `AIWS_DB_DRIVER=sqlite`.
- Панель сбоев `/api/debug` включается `AIWS_DEBUG=1` (в dev включена автоматически только в тестах/e2e — для dev-запуска задайте переменную, если нужна).
- Демо-данные вшиты в сборку (`lib/mock-data/seed.ts`, генерируются `npm run gen:seed` из прототипа). Этап 31 «Чистый старт»: свежая установка запускается на пустой базе; демо-данные загружаются только явной кнопкой Настройки → Данные → «Загрузить демо-данные» или `POST /api/data/demo` (admin, включают флаг `demoMode` в профиле). Полная очистка — «Очистить данные» или `POST /api/data/reset` (admin); демо-записи после неё не возвращаются автоматически.
- Пока блок `auth` не создан (первичная настройка), API открыт без входа — это совместимость с первичной установкой; сразу создайте первого администратора: Настройки → Роли → «Пользователи и вход» (`POST /api/auth/bootstrap`).

## 3. Прод-запуск без Docker

```bash
cd web
npm ci
npm run build
node .next/standalone/server.js   # PORT, HOSTNAME, AIWS_* — из окружения
```

Сборка — next standalone (`output: "standalone"`): сервер и трассировка зависимостей в `.next/standalone`, включая нативный better-sqlite3 (исключён из бандла через `serverExternalPackages` и копируется рядом в Dockerfile).

### 3.1. Fail-closed при старте (этап 2)

В production (`NODE_ENV=production`) старт блокируется честной ошибкой (значения секретов не выводятся), если:

1. `AIWS_DB_DRIVER=postgres`, а `DATABASE_URL` не задан, не парсится, или пароль БД пуст/совпадает с общеизвестным (`aiws`, `postgres`, `password`, `12345678`) — `assertProductionConfig` (`web/lib/server/production-config.ts`).
2. `AIWS_MASTER_KEY` не задан И файл `.data/master.key` отсутствует — автоматическое создание ключа в production запрещено (`web/lib/server/crypto.ts`). Существующий файловый ключ продолжает работать (однократное предупреждение, совместимость с ранее зашифрованными данными). Явный opt-in — `AIWS_ALLOW_MASTER_KEY_FILE=1` (не рекомендуется).
3. `AIWS_REQUIRE_MASTER_KEY=1` без `AIWS_MASTER_KEY` — блокировка в любом окружении.

Пока авторизация не настроена (блок auth отсутствует), бизнес-API в production отвечает **503** (fail-closed), гейт показывает экран первичной настройки; открытый режим включается ТОЛЬКО явным `AIWS_ALLOW_OPEN_MODE=1` (демо/e2e-стенды — в прод-контуре переменная не задаётся). Уже настроенная система флагом не ослабляется: доступ всегда по сессии.

## 4. Прод-запуск в Docker (рекомендуемый контур)

### 4.1. Боевой контур Промпта 3.2: `docker-compose.prod.yml` (репозиторий-корень)

Три сервиса в одной docker-сети, единственная точка входа — nginx:

- **db** — `postgres:16-alpine`: persistent volume `./volumes/pgdata`, healthcheck `pg_isready`, порт наружу **не пробрасывается** (доступ только из docker-сети).
- **app** — сборка `web/Dockerfile` (multi-stage standalone, не-root `aiws`): `NODE_ENV=production`, `AIWS_DB_DRIVER=postgres`, `AIWS_REQUIRE_MASTER_KEY=1` (старт блокирован без ключа), `AIWS_SECURE_COOKIE=1`, `AIWS_DEBUG=` пусто, healthcheck `GET /api/health`; порты наружу не публикует — nginx проксирует на `app:3000`.
- **nginx** — `nginx:alpine`, порты 80/443: проксирование на app (SSE/long-polling: `proxy_http_version 1.1`, `proxy_buffering off`, `proxy_read_timeout 300s`), проброс реальных IP (`X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto` — нужны rate-limit, lockout и Secure-cookie), заголовки безопасности (HSTS, X-Frame-Options: DENY, nosniff, Referrer-Policy, CSP), `client_max_body_size 15M`, webroot для Certbot.

Запуск на чистом VPS:

```bash
cp .env.production.example .env && chmod 600 .env
# заполните ОБЯЗАТЕЛЬНО: AIWS_MASTER_KEY (openssl rand -hex 32) и POSTGRES_PASSWORD
# (openssl rand -hex 16) — без пароля compose отклонит запуск (${POSTGRES_PASSWORD:?}),
# ключи бэкапа/алертов — по необходимости
docker compose -f docker-compose.prod.yml up -d
docker compose -f docker-compose.prod.yml ps   # db healthy → app healthy → nginx
```

Проверка синтаксиса без запуска: `docker compose -f docker-compose.prod.yml config`. Выпуск TLS-сертификата и включение HTTPS — §6; конфиги — `deploy/nginx/`, бэкапы — §7, алерты — `deploy/scripts/healthcheck-alert.sh`.

### 4.2. Упрощённый локальный контур `web/docker-compose.yml` (SQLite)

```bash
cd web
docker compose up -d --build
```

- Образ — multi-stage `web/Dockerfile` на `node:22-bookworm-slim` (glibc: у better-sqlite3 есть готовый биндинг; alpine/musl потребовал бы компиляции), non-root пользователь `aiws`, `chmod 700 /app/.data`, HEALTHCHECK в образе.
- Порт публикуется только на `127.0.0.1:3000`; наружу — обратный прокси (nginx) на 80/443.
- Всё изменяемое состояние — bind-mount `./.data:/app/.data`.
- Healthcheck контейнера — `GET /api/health` (30 с интервал, 3 попытки).

### 4.3. Переменные окружения

| Переменная | Значение по умолчанию | Назначение |
| --- | --- | --- |
| `PORT` | `3000` | Порт standalone-сервера |
| `HOSTNAME` | `0.0.0.0` | Адрес слушателя (в compose наружу публикуется только 127.0.0.1) |
| `AIWS_DATA_DIR` | `.data` | Каталог изменяемого состояния: база, `secrets.json`, копии, журнал интеграций |
| `AIWS_DB_DRIVER` | `sqlite` | Драйвер хранилища: `sqlite` — прод (этап 17), `file` — dev/e2e; `postgres` — мультитенантный контур (Промпт 1.1) + `DATABASE_URL` |
| `AIWS_MASTER_KEY` | пусто (файл `master.key`) | Мастер-ключ шифрования файлов секретов (AES-256-GCM): 32 байта hex-64/base64, генерация `openssl rand -hex 32`. Приоритетнее файла `.data/master.key`. Этап 2: production без ключа и без существующего файла не стартует (fail-closed) |
| `AIWS_REQUIRE_MASTER_KEY` | пусто | `1` — блокировать старт/запись секретов, если `AIWS_MASTER_KEY` не задан (рекомендуется в проде; задан в `docker-compose.prod.yml`) |
| `AIWS_ALLOW_MASTER_KEY_FILE` | пусто | Этап 2: `1` — явный opt-in на файловый ключ в production (НЕ рекомендуется: ключ на диске рядом с данными) |
| `AIWS_ALLOW_OPEN_MODE` | пусто | Этап 2 (fail-closed): `1` — разрешить открытый режим (без блока auth) в production — ТОЛЬКО для демо/e2e-стендов; в прод-контуре не задаётся. Уже настроенная система флагом не ослабляется |
| `AIWS_PG_WRITE_RETRIES` | `3` | Этап 2: число повторов при ВРЕМЕННЫХ ошибках записи PostgreSQL (соединение/deadlock/serialization); ошибки конфигурации и данных не повторяются; потолок 10 |
| `AIWS_PG_WRITE_RETRY_DELAY_MS` | `750` | Этап 2: база паузы повтора (пауза = база × номер попытки) |
| `AIWS_PG_SHUTDOWN_FLUSH_MS` | `8000` | Этап 2: таймаут ожидания очереди записи при SIGTERM/SIGINT до принудительного выхода |
| `AIWS_SECURE_COOKIE` | пусто | `1` — флаг `Secure` у cookie сессии безусловно (в прод-контуре задается в docker-compose.prod.yml; без флага флаг ставится по `x-forwarded-proto: https`) |
| `AIWS_DEBUG` | пусто (выключено) | `1` — включает панель сбоев `/api/debug` (dev/тесты/e2e); без флага маршруты отвечают 404 |
| `NEXT_TELEMETRY_DISABLED` | `1` | Телеметрия Next.js отключена |

Переменные прод-контура (файл `.env` рядом с `docker-compose.prod.yml`, шаблон — `.env.production.example`): `POSTGRES_USER/PASSWORD/DB` (собирают `DATABASE_URL`), `AIWS_MASTER_KEY`, ключи бэкапов `BACKUP_ENCRYPTION_KEY`, `AIWS_BACKUP_DIR`, `AIWS_BACKUP_RETENTION_DAYS`, `RCLONE_REMOTE`/`RCLONE_BUCKET`, алерты `ALERT_TG_BOT_TOKEN`/`ALERT_TG_CHAT_ID`/`HEALTH_URL`.

Значения секретов (ключи интеграций, SMTP, пароли IMAP/ботов) в env **не задаются** — они хранятся в зашифрованных файлах секретов и уходят в браузер только маской. Исключение — сам `AIWS_MASTER_KEY`: это ключ шифрования, а не секрет сервиса; храните его в менеджере секретов (Docker secrets, K8s Secret, systemd credentials). В `NODE_ENV=production` без `AIWS_MASTER_KEY` и без существующего `master.key` старт блокируется (см. §3.1); существующий файловый ключ продолжает работать с предупреждением. Значение ключа никогда не попадает в логи, ошибки и `/api/health` (только категория источника `masterKeySource: env|file|missing`).

### 4.4. Публичные маршруты (минимальный состав, этап 2)

| Маршрут | Защита | Назначение |
| --- | --- | --- |
| `GET /api/auth/status` | без сессии (открытый) | Состояние гейта: mode `open/setup/pin/users`, `setupCodeRequired`; значений секретов не отдаёт |
| `POST /api/auth/login` | rate limit 10/мин на IP (middleware), lockout 5/15 | Вход по логину/паролю (+2FA); аудит `auth.login` / `auth.login.failed` |
| `POST /api/auth/bootstrap` | rate limit 5/мин на IP, одноразовый код установки (R4A) | Создание первого администратора; работает только пока пользователей нет |
| `POST /api/auth/logout` | живая сессия | Выход; аудит `auth.logout` |
| `GET /api/health` | без сессии (открытый) | Живость процесса; только числа и категории (без секретов и содержимого данных) |
| `POST /api/webhooks/avito/<ws>/<token>` | токен в URL (192 бита, timing-safe), лимит тела 512 КБ, rate limit 120/мин | Входящий вебхук Avito Messenger v3 |
| `POST /api/webhooks/vk/<ws>`, `/api/hook/*`, `/api/webhooks/telegram/*`, `/api/webhooks/payments/*` | собственные секреты/подписи + rate limit | Вебхуки остальных каналов |
| `/api/v1/*` | API-ключи (этап 28) | Открытый REST |

Всё остальное (в т.ч. весь бизнес-API) — через `guardApi` (сессия + роли); в production без настроенной авторизации — честный 503 (fail-closed).

## 5. Секреты: шифрование на диске (`.data/secrets.json` и `.data/secrets-ws/<workspaceId>.json`)

Файл создаётся сервером в `AIWS_DATA_DIR`, валидируется схемами (`lib/integrations/types.ts`), в снимок `/api/data/export` и клиент **не входит**. В контексте именованного workspace (Промпт 1.1) workspace-блоки (`ai`, `mail`, `telegram`, `calendar`, `reports`, `events`, `notifications`, `credentials`) читаются и пишутся в файл арендатора `.data/secrets-ws/<workspaceId>.json` — у каждой компании свои ключи; `auth` (пользователи/сессии) остаётся в общем `secrets.json`. Блоки:

| Блок | Что хранит | Где настраивается |
| --- | --- | --- |
| `auth` | учётные записи (scrypt-хэши, роли), сессии, счётчики неудачных входов, 2FA-секреты (TOTP, этап 29), API-ключи (этап 28) и аудит | Настройки → Роли / Безопасность / Открытый API |
| `ai` | LLM-провайдер и ключ (`zai`/`openai`); блока нет — честный scripted-fallback с пометкой «не LLM» | карточка сотрудника → вкладка ИИ; этап 16 |
| `notifications` | ключи SMTP, тумблеры событий, `lastError` | Настройки → Уведомления (SMTP — admin) |
| `events` | webhook-приёмники (до 3 URL), дедуп-состояние task.due и напоминаний | Настройки → Уведомления → «Шина событий» |
| `mail` | аккаунты IMAP/SMTP почтовых каналов, курсоры опроса | Настройки → Интеграции → Почта (этап 21) |
| `telegram` | токен бота, AI-флаги, курсор long-poll | Настройки → Интеграции → Telegram (этап 22) |
| `calendar` | CalDAV-аккаунты, интервал синка, `lastSync`/`lastError` | Настройки → Календарь (этап 24) |
| `reports` | интервал периодических отчётов на email, `lastSentAt`/`lastError` | Аналитика → «Отчёт на email» (этап 25) |
| `credentials` | ключи интеграций (в т.ч. amoCRM), курсоры и авто-синк | Интеграции → карточка интеграции |

**Шифрование на диске (Промпт 1.1, Шаг 2/3).** Все файлы секретов — общий `secrets.json` и каждый `secrets-ws/<workspaceId>.json` — шифруются целиком AES-256-GCM (`node:crypto`): случайный 12-байтный IV на каждую запись, тег аутентичности, AAD-привязка к назначению. На диске — JSON-конверт с явным заголовком `{ "encrypted": true, "v": 1, "iv": "…", "tag": "…", "data": "…" }`, который не спутать с открытым JSON. Ключ — `AIWS_MASTER_KEY` (32 байта, hex-64 или base64; генерация `openssl rand -hex 32`) либо файл `.data/master.key`. Файлы в открытом виде или в legacy-строке `enc:v1:…` переводятся в конверт автоматически: при старте сервера и при первой же записи (`migrateSecretsFiles`). Чтение шифротекста с чужим ключом даёт понятную ошибку — секреты не «теряются» молча. При ротации ключа расшифруйте старым ключом и перезапишите новым (перезапуск с новым `AIWS_MASTER_KEY` + `migrateSecretsFiles`), либо задайте старый ключ на один прогон миграции.

Порядок первого включения: первый администратор (bootstrap) → блок `ai` для настоящих LLM-ответов → SMTP → каналы (почта/Telegram/CalDAV) → API-ключи и 2FA. Пустое поле пароля при сохранении в UI означает «не менять».

### 5.1. Политика мастер-ключа и настройки существующих установок (этап 2)

Приоритет источника ключа: env `AIWS_MASTER_KEY` → файл `.data/master.key`. Точная таблица поведения в production (`NODE_ENV=production`) для всех комбинаций — сверена с реализацией (`web/lib/server/crypto.ts`: `ensureMasterKeyPolicy` при старте и перед каждой записью секретов + `loadMasterKey` при шифровании):

| `AIWS_MASTER_KEY` | файл `master.key` | `AIWS_ALLOW_MASTER_KEY_FILE` | Поведение |
| --- | --- | --- | --- |
| задан (валидный, 32 байта) | есть | любое | Работа молча с env-ключом (рекомендуемый вариант), предупреждения нет. **Важно:** данные, зашифрованные файловым ключом, с env-ключом не читаются — честная ошибка «мастер-ключ не подходит», автопереключения нет (см. инструкцию ниже). |
| задан (валидный, 32 байта) | нет | любое | Работа молча с env-ключом. |
| задан невалидный (не 32 байта) | любой | любое | **Fail-fast на старте** (и в production, и вне production): понятная ошибка без вывода значения; запись секретов блокируется той же ошибкой — отката на открытый текст нет. |
| отсутствует | есть | отсутствует / `0` | Работа продолжается с файловым ключом + **однократное предупреждение** (совместимость: доступ к ранее зашифрованным данным сохранён; шифротекст на диске не перезаписывается, автоматической ротации нет). |
| отсутствует | есть | `1` | То же самое (флаг ничего не меняет — файл уже существует). |
| отсутствует | нет | `1` | Явный opt-in: файловый ключ создаётся при первом обращении к секретам (tmp+rename, 0600) с однократным предупреждением (НЕ рекомендуется — ключ на диске рядом с данными). |
| отсутствует | нет | отсутствует / `0` | **Запуск блокирован** (fail-closed); автоматическое создание ключа в production запрещено. |
| отсутствует | повреждён (не 32 байта) | любое | Честная ошибка «файл повреждён: ожидается 32 байта» — ключ не пересоздаётся молча. |

Вне production: файловый ключ создаётся автоматически, как раньше (dev/тесты); невалидный env-ключ блокируется fail-fast и там. `AIWS_REQUIRE_MASTER_KEY=1` — без env-ключа блокировка в ЛЮБОМ окружении (независимо от файла и opt-in). Разработка без ключа: при невозможности шифрования `secrets.json` пишется открытым текстом с громким предупреждением в лог — только вне production; явно заданный невалидный env-ключ такой откат исключает (fail-fast).

Инструкция для действующих установок (проверить и настроить ключ БЕЗ потери доступа к зашифрованным данным):

1. Проверьте текущий источник: `GET /api/health` → `masterKeySource` (`env` / `file` / `missing`) — значение ключа наружу не отдаётся.
2. Если `file` — ключ лежит в `.data/master.key` (права 0600). Рекомендуемый переход на env-ключ: скопируйте содержимое файла в менеджер секретов как `AIWS_MASTER_KEY` (hex-64) и перезапустите контур. Формат шифрования не меняется, ротация не выполняется, данные остаются доступными.
3. Если установка поднимается на новом каталоге данных (или файл ключа утрачен) — задайте `AIWS_MASTER_KEY` ДО старта (иначе старт заблокирован). Ключ, зашифровавший секреты, должен совпадать при каждом запуске: потеря ключа = недоступность сохранённых ключей интеграций (данные снимка не зашифрованы мастер-ключом и остаются читаемыми).
4. Ротация ключа (старый → новый) — только по плану владельца: расшифровка старым ключом → перезапись конвертов новым (перезапуск со старым ключом + миграция + перезапуск с новым). Автоматическая ротация не выполняется.

### 5.2. Действующие интеграции Avito: переподписка вебхука (этап 2)

Схема входящего вебхука Avito изменена: URL теперь содержит обязательный токен — `POST /api/webhooks/avito/<workspaceId>/<token>` (workspaceId не является секретом; токен — 192 бита энтропии, хранится в зашифрованном блоке avito). Avito Messenger v3 не присылает подписи/timestamp — защита от подделки строится на неперечислимом токене, от повторов — на дедупе по ID сообщения и rate limit; это честное ограничение провайдера.

Пошагово для каждой действующей интеграции (внешние действия выполняет владелец установки):

1. **Проверить состояние**: старый URL перестал обрабатывать события — Avito присылает payload на legacy-адрес, приложение отвечает 404 с подсказкой; новые сообщения перестают появляться в «Диалогах».
2. **Сформировать новый URL**: откройте «Интеграции → Авито (Мессенджер)» (admin). Карточка показывает полный URL вебхука с токеном; если блок ещё без токена — нажмите «Сохранить» (токен сгенерируется один раз) или сразу шаг 3 — токен создастся при подписке автоматически.
3. **Переподписать**: нажмите «Проверить подключение и подписать вебхук» — приложение получит OAuth-токен и зарегистрирует новый URL (с токеном) в Avito через `POST /messenger/v3/webhook`. Успех — `lastError` погашен, `webhookEnabled=true`.
4. **Проверить получение события**: отправьте тестовое сообщение в подключённый чат Авито — оно должно появиться в «Диалогах» (автолид и авто-ответ — по прежним правилам).
5. **Безопасное отключение старой схемы**: отдельно отключать ничего не нужно — legacy-маршрут отвечает 404 и не обрабатывает payload; при необходимости удалите старую подписку в кабинете Avito (профиль приложения → вебхук). Удалять legacy-маршрут из кода не планировалось: он оставлен для честного переходного периода.

До переподписки интеграции не будут получать события — учитывайте при обновлении действующих контуров.

## 6. Nginx и TLS (deploy/nginx/)

Два конфига — две фазы развёртывания:

- **`deploy/nginx/aiws.conf`** — HTTP-фаза: монтируется в контейнер nginx как `conf.d/default.conf` сразу (docker-compose.prod.yml). Проксирует на `app:3000`, отдает `/.well-known/acme-challenge/` из webroot, ставит заголовки безопасности.
- **`deploy/nginx/aiws-ssl.conf.template`** — HTTPS-фаза: шаблон с плейсхолдером `__DOMAIN__` (HSTS, TLS 1.2/1.3, редирект 80→443). Монтируется в контейнер вне `conf.d/`, чтобы не подхватиться до выпуска сертификата.

Выпуск сертификата (webroot-режим, certbot ставится на хосте):

```bash
sudo certbot certonly --webroot -w volumes/certbot/www -d aiws.example.com \
  --email admin@example.com --agree-tos --no-eff-email
# активация HTTPS-конфига:
sed "s/__DOMAIN__/aiws.example.com/g" deploy/nginx/aiws-ssl.conf.template > volumes/nginx-default.conf
sed -i 's|./deploy/nginx/aiws.conf:/etc/nginx/conf.d/default.conf:ro|./volumes/nginx-default.conf:/etc/nginx/conf.d/default.conf:ro|' docker-compose.prod.yml
docker compose -f docker-compose.prod.yml up -d nginx   # пересоздание контейнера nginx
```

Продление (cron на хосте, дважды в месяц): `certbot renew --webroot -w volumes/certbot/www --quiet` — после продления `docker compose -f docker-compose.prod.yml exec nginx nginx -s reload`. Проверка конфига: `docker compose -f docker-compose.prod.yml exec nginx nginx -t`.

Заголовки безопасности и проксирование: HSTS (`max-age=31536000; includeSubDomains`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, базовый CSP (Next.js inline-гидрация + QR/шрифты через `data:`), `client_max_body_size 15M`; для SSE/стриминга и long-polling — `proxy_http_version 1.1`, `proxy_buffering off`, `proxy_read_timeout 300s`.

## 7. Резервные копии (этап 29 → Промпт 1.1 → Промпт 3.2): три уровня

**Воркспейс-копия** — данные одной компании (доступ: admin этого workspace):

- `POST /api/backups/workspace` — копия сейчас: `.data/backups/ws/<workspaceId>/backup-<ts>-<uuid>.json` — ТОЛЬКО снимок данных текущего workspaceId. Файлы секретов (`secrets.json`, `secrets-ws/*`) и данные других компаний в копию **не попадают никогда** — по построению (секреты живут вне снимка, контекст арендатора ограничивает выборку).
- `GET /api/backups/workspace` — список копий арендатора. Ротация — ≤5 копий на workspace.
- Перенос/восстановление данных workspace: `GET /api/data/export` (admin workspace) — тот же снимок в формате прототипа, без секретов; импорт — `POST /api/data/import` (admin).

**Полный системный бэкап** — весь инстанс (доступ: только системный суперадмин — админ default-workspace или legacy-глобальный админ; админы арендаторов получают 403):

- Автоматически: раз в минуту тик проверяет, прошло ли ≥24 ч с последней копии; копия — `.data/backups/backup-<timestamp>-<uuid>.json` (снимок default-данных + дамп БД с данными всех компаний + зашифрованный `secrets.json` + зашифрованные `secrets-ws/*` как есть, права 0600), ротация — хранятся ≤5.
- Вручную: `POST /api/backups` (суперадмин); скачивание — `GET /api/backups/download` (суперадмин, `Cache-Control: no-store`).
- ВАЖНО: копия содержит **шифротекст** секретов, но НЕ содержит `master.key` — храните `AIWS_MASTER_KEY`/`master.key` отдельно; без него восстановить ключи интеграций нельзя.
- Восстановление: Настройки → Безопасность (подтверждение) или `POST /api/backups/restore {file}` (admin) — подменяет коллекции снимка текущего контекста; секреты восстановлением не трогаются (пользователи и ключи остаются). Имя файла передаётся через `path.basename` — traversal исключён.

### 7.1. Хостовые копии всего контура (Промпт 3.2): `deploy/scripts/backup.sh` и `restore.sh`

В дополнение к копиям уровня приложения — скрипты на хосте для полного бэкапа боевого контура (PostgreSQL + файлы секретов):

- **`backup.sh`** (cron, рекомендация — nightly): `pg_dump -Fc` из контейнера `db` + tar-архив `secrets.json`, `secrets-ws/` (уже зашифрованы AIWS_MASTER_KEY) и файловых вложений `attachments/` (`blobs/`); итоговый архив `aiws-backup-<host>-<timestamp>.tar.gz.enc` (AES-256-CBC + PBKDF2, ключ — `BACKUP_ENCRYPTION_KEY` из `.env`; без ключа — открытый архив + предупреждение), retention — удаляет копии старше 14 дней (`AIWS_BACKUP_RETENTION_DAYS`), опционально — оффсайт-копия в S3 через rclone (`RCLONE_REMOTE`/`RCLONE_BUCKET` — Яндекс Object Storage / Selectel S3 / AWS S3), самопроверка архива в конце прогона.
- **`restore.sh <архив> [--check|--force]`** — проверка (`--check`: расшифровка, tar-структура, сигнатура pg_dump — без изменений) и восстановление: пересоздание БД + `pg_restore`, файлы `.data` с сохранением текущих в `volumes/app-data.pre-restore-<ts>`, chown под uid контейнера, перезапуск app, пост-проверка `/api/health`.
- Cron (хост): `30 2 * * * cd /opt/aiws && ./deploy/scripts/backup.sh >> /var/log/aiws-backup.log 2>&1`; алерт по логу — `deploy/scripts/healthcheck-alert.sh` (§8).
- ВАЖНО: `AIWS_MASTER_KEY`/`master.key` в архив не попадают — без них секреты не расшифровываются; храните ключ отдельно. Полный чеклист — `docs/recap/DEPLOY_CHECKLIST.md`.

## 8. Состояние, обновление, мониторинг

- Состояние: боевой контур — PostgreSQL (`AIWS_DB_DRIVER=postgres` + `DATABASE_URL`, данные в `volumes/pgdata`, мультитенантная схема workspace_id поднимается при старте); локальные контуры — `.data/db.sqlite3` (+WAL) для драйвера sqlite или `.data/db.json` для file; parity драйверов покрыта юнит-тестами (`tests/api-routes.test.ts`).
- Обновление версии: `git pull` → `npm ci` → `npm run build` → перезапуск (в Docker — `docker compose up -d --build`). Снимки старых версий совместимы: недостающие коллекции дополняются пустыми массивами при загрузке (пример — WORKFLOWS этапа 27; с этапа 31 обновлённое приложение читает существующий снимок как есть).
- Мониторинг: `GET /api/health` — всегда 200 (свойство живости): uptime, память, размеры базы/secrets/копий, время последней копии. Секретов в ответе нет. Алертинг — `deploy/scripts/healthcheck-alert.sh` по cron (`*/2 * * * *`): N неудачных проверок подряд (`ALERT_THRESHOLD`, default 2) → один алерт в Telegram администратора (`ALERT_TG_BOT_TOKEN`/`ALERT_TG_CHAT_ID`), сообщение о восстановлении при возврате 200, state-файл защищает от повторного спама.
- Открытый API (этап 28): `GET/POST /api/v1/{leads,tasks,notifications}` с `X-API-Key` или `Bearer`; лимит 60 запросов/мин (429 + `Retry-After`), журнал аудита — Настройки → Открытый API.
- Логи планировщиков (авто-синк, дедлайны, workflow, бэкапы) — в журналах соответствующих разделов и в `lastError` блоках secrets; постоянные ошибки видны в UI соответствующей вкладки Настроек.

## 9. CI (GitHub Actions, Промпт 3.1 — Шаг 1/2, коммит 8dbdbb9 на main)

- **`.github/workflows/ci.yml`** — на каждый push/PR в `main`: job `quality-and-tests` (PostgreSQL 16 из `services:`, `npm ci`, `npm run check` с postgres-tenancy на реальной БД, `eval:ai --dry-run`, прод-сборка `AIWS_DB_DRIVER=postgres NODE_ENV=production`) + job `security-e2e` (Playwright Chromium: `e2e:security-r4`, `e2e:security-r4b`, `e2e:security-r5`).
- **`.github/workflows/ui-audit.yml`** — визуальный аудит: PR при изменении UI-файлов — быстрая фаза p1; `workflow_dispatch` (p1/full) и ночной cron — полный `audit:screens`; артефакты findings/coverage/manifest/audit-index.pdf, сводка в `$GITHUB_STEP_SUMMARY`.
- Перед PR локально: `cd web && npm run check && npm run eval:ai -- --dry-run && npm run build`.


## 11. SaaS Platform Operator — обязательный Post-Deploy шаг W-4

После развёртывания production PostgreSQL и применения утверждённых schema migrations, но **до включения операций Platform Tenant Approval**, владелец production-контура обязан вручную провести первичное утверждение и выдачу независимого Platform Operator grant.

- Миграции создают пустую таблицу `saas_platform_operator_grants`; активные гранты в миграции, seed-файлах и автоматическом bootstrap запрещены.
- Dev/test-проверки используют только явные in-memory fixtures и mock transaction/query adapters из `web/tests`. Эти фикстуры не подключаются к application runtime и не создают активные записи в БД.
- Для Post-Deploy используется только CLI [grant-platform-operator.mjs](web/scripts/grant-platform-operator.mjs), который атомарно вставляет grant и запись `platform_operator.grant` в `saas_control_plane_audit`.
- CLI требует двух разных лиц (approver и executor), отдельную ссылку на approval evidence, причину, точное имя целевой БД и двойное подтверждение production-операции. Существующая active/revoked запись не перезаписывается и не реактивируется.
- Полная процедура, preconditions, команда, read-only verification и recovery: [Platform Operator Post-Deploy runbook](docs/waves/w-4-saas-product-foundation/PLATFORM_OPERATOR_POST_DEPLOY_RUNBOOK.md).

**Checklist (обязателен, статус до фактического выполнения — NOT EXECUTED):**
1. [ ] Production PostgreSQL развернут; утверждённые schema migrations применены штатным deployment-процессом.
2. [ ] Backup и audit retention подтверждены владельцем БД.
3. [ ] Получено независимое owner approval с immutable approval reference.
4. [ ] Проверены recipient, approver и executor по зашифрованному глобальному auth block (`.data/secrets.json`); все три аккаунта активны, роли approver/executor разделены, ссылка на защищённое evidence передана CLI через `--identity-evidence-ref`.
5. [ ] CLI выполнен с точным `--expected-database` и явным production confirmation.
6. [ ] Read-only проверка подтвердила ровно одну active grant запись и соответствующее успешное событие `platform_operator.grant` в `saas_control_plane_audit`.
7. [ ] Проверены отказ 403 для аккаунта без grant и fail-closed 503 при недоступности control-plane store.
8. [ ] Post-Deploy evidence (approval reference, executor, target DB identity, CLI result, verification) сохранён в закрытом операционном реестре; секреты и connection strings не сохраняются.

Этот пункт не разрешает запуск миграций, deployment, выдачу credentials или выполнение операции сейчас. До отдельного Post-Deploy approval Platform Operator grant отсутствует, а Tenant activation остаётся недоступной по fail-closed правилу.
