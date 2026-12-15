# DEPLOY_CHECKLIST — перед выкладкой AI Workspace на боевой сервер

Дата: 2026-12-09 · Версия: v1.0.0 · Этап 3 (Промпты 3.1–3.2). Полные инструкции — `DEPLOY.md`, Recap — `PROJECT_RECAP.md §8`. Боевой контур: `docker-compose.prod.yml` (PostgreSQL + app + nginx), `deploy/` — конфиги Nginx и скрипты бэкапа.

## 1. Подготовка

- [ ] VPS: Ubuntu 22.04+, 2 vCPU / 4 ГБ / 20 ГБ, Docker + Docker Compose v2, пользователь без root, открыты 80/443.
- [ ] HTTPS-домен направлен на сервер (для OAuth-redirect amoCRM обязателен HTTPS).
- [ ] Свежая копия кода: `git pull`, рабочее дерево чистое, тег/коммит зафиксирован.

## 2. Сборка и проверка перед выкладкой

- [ ] `docker compose -f docker-compose.prod.yml config` — синтаксис OK.
- [ ] `bash -n deploy/scripts/*.sh` — синтаксис скриптов OK.
- [ ] Локально перед коммитом: `cd web && npm run check` (typecheck 0, lint 0, unit, цвета) и `npm run build` — успешны.
- [ ] CI-пайплайн (GitHub Actions, `ci.yml` + `ui-audit.yml`) зелёный на этом коммите.

## 3. Конфигурация и запуск

- [ ] `.env` создан из `.env.production.example`, права `chmod 600`; заполнены `AIWS_MASTER_KEY` (`openssl rand -hex 32`), `POSTGRES_PASSWORD` (не дефолт!), ключи бэкапа/алертов.
- [ ] `docker compose -f docker-compose.prod.yml up -d` — статус: db healthy → app healthy → nginx running.
- [ ] Переменные контура: `AIWS_DB_DRIVER=postgres`, `AIWS_REQUIRE_MASTER_KEY=1` (старт без ключа блокирован), `AIWS_SECURE_COOKIE=1`, `AIWS_DEBUG=` пусто (`/api/debug` отвечает 404).
- [ ] Порт БД наружу не проброшен (`docker compose -f docker-compose.prod.yml ps` — у db нет портов); app доступен только внутри docker-сети.
- [ ] `GET http://<host>:80/api/health` через nginx — 200.

## 4. TLS (Nginx + Certbot, `deploy/nginx/`)

- [ ] HTTP-фаза работает: `deploy/nginx/aiws.conf` смонтирован, `/.well-known/acme-challenge/` отвечает.
- [ ] Сертификат выпущен: `certbot certonly --webroot -w volumes/certbot/www -d <домен>`.
- [ ] Активирован SSL-конфиг: `sed "s/__DOMAIN__/<домен>/g" deploy/nginx/aiws-ssl.conf.template` → монтирование вместо aiws.conf, `nginx -t` и reload.
- [ ] http → https редирект; в ответе HSTS, `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy, CSP; `client_max_body_size 15M` (загрузка файла >15M → 413).
- [ ] Cron продления: `certbot renew --webroot -w volumes/certbot/www --quiet` + reload nginx.

## 5. Первичная настройка приложения

- [ ] Код установки из лога/`.data/setup-token` — создан первый администратор (пароль от 10 знаков с цифрой).
- [ ] Включена 2FA администратора; резервные коды сохранены в менеджере паролей.
- [ ] Созданы учётки manager/viewer (принцип наименьших прав); PIN-хэш отсутствует (bootstrap выполнен).
- [ ] Настроены и протестированы: ИИ-провайдер (Интеграции → ИИ-провайдер, «Проверить связь»), почта IMAP/SMTP, Telegram-бот, SMTP-уведомления.
- [ ] Демо-данные в проде НЕ загружены (чистый старт); демо — только на стенде.

## 6. Безопасность

- [ ] Cookie сессии имеет флаг `Secure` (за HTTPS — по `x-forwarded-proto`, плюс `AIWS_SECURE_COOKIE=1` в compose).
- [ ] Реальные IP доходят до приложения (rate-limit/lockout работают по клиенту, не по IP nginx): проверка — lockout с двух разных IP.
- [ ] `volumes/app-data` (secrets.json, secrets-ws/, setup-token) — права 600/700, вне веб-корня, не в git.
- [ ] Rate-limit оплаты: 31-й запрос за минуту на `/pay/*` → 429 + Retry-After.
- [ ] Lockout: 5 неверных паролей → блокировка пары «логин+IP» на 15 минут.
- [ ] Viewer-учётка: POST на любую коллекцию → 403; `/api/debug` → 404.
- [ ] `AIWS_MASTER_KEY` сохранён в менеджере секретов (НЕ на сервере в единственном экземпляре).

## 7. Бэкапы, восстановление, мониторинг

- [ ] Cron `deploy/scripts/backup.sh` (nightly, 02:30) — архив `aiws-backup-*.tar.gz.enc` появляется в `AIWS_BACKUP_DIR`, в логе «Самопроверка архива: yes».
- [ ] `BACKUP_ENCRYPTION_KEY` задан (архив зашифрован); оффсайт: `RCLONE_REMOTE` — копия уходит в S3 (Яндекс Object Storage / Selectel S3 / AWS S3).
- [ ] Проверка восстановления: `./deploy/scripts/restore.sh <архив> --check` — OK; полный тест `restore.sh` на стенде — данные и вход админа восстановлены.
- [ ] Retention: копий старше 14 дней нет (`AIWS_BACKUP_RETENTION_DAYS`).
- [ ] Cron `deploy/scripts/healthcheck-alert.sh` (`*/2 * * * *`) с `ALERT_TG_BOT_TOKEN`/`ALERT_TG_CHAT_ID`: при остановке app Telegram-алерт пришёл один раз, после старта — «сервис восстановился».
- [ ] Внутренние копии приложения работают (суперадмин: Настройки → Безопасность, nightly-копия в `.data/backups`).
- [ ] ВАЖНО: `AIWS_MASTER_KEY` не входит в бэкапы — проверено, что есть отдельное хранилище ключа.

## 8. После выкладки

- [ ] `GET /api/health` — ok; вход админа с 2FA — ok; тестовое письмо/Telegram-сообщение дошло и попало в «Диалоги».
- [ ] Тестовый счёт: публичная ссылка `/pay/<token>` открывается с телефона, QR работает.
- [ ] Журнал прогонов интеграций: «Работает» в течение 24 ч.
- [ ] План отката: предыдущий тег + архив `aiws-backup-*.tar.gz.enc` + `restore.sh` проверены.
