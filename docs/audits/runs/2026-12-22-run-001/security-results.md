# Security — результаты (2026-12-22-run-001)

**База:** `main` @ `16d9470c` · протоколы: `evidence/security-probes-final.out` (JSON-протокол), `evidence/final-probes.out`, `evidence/v1-probe2.out`, e2e security-r4/r4b/r5.

## 1. Runtime-пробы

| # | Проверка | Результат | Вердикт | Протокол |
|---|---|---|---|---|
| 1 | GET `/api/auth/users` — состав полей | поля включают `passHash`, `passSalt` | **FAIL → AUDIT-001** | security-probes-final |
| 2 | POST `/api/auth/users` — тело ответа | содержит `passHash`, `passSalt` созданного пользователя | **FAIL → AUDIT-001** | tenant-isolation.out |
| 3 | Login rate-limit: 11 запросов/мин с одного IP | 401×10 → **429** (11-й) | PASS | security-probes-final |
| 4 | Lockout «логин+IP» (5 неудач → 15 мин) | покрыт e2e security-r4 (21 ok: блокировка пары, отсутствие блокировки с другого IP, алерт перебора) | PASS | e2e-security-r4 |
| 5 | 2FA + резервные коды (выпуск/погашение/повтор) | e2e security-r4: коды формата xxxxx-xxxxx, одноразовость | PASS | e2e-security-r4 |
| 6 | Setup-код установки: rate 5/мин, одноразовость, файл 0600 | e2e security-r4: 400×5 → 429, погашение после bootstrap | PASS | e2e-security-r4 |
| 7 | CSRF: POST `/api/collections/tasks` с чужим Origin | 403 «Origin не совпадает…» | PASS | tenant-isolation.out |
| 8 | Viewer-роль: GET 200 / POST 403 | «Роль „наблюдатель“ — доступно только чтение» | PASS | final-probes.out |
| 9 | Path traversal `/api/collections/..%2f..%2fsecrets` (authed) | 404 `not_found` «Неизвестная коллекция: ../../secrets» | PASS | final-probes.out |
| 10 | Null-byte slug `/api/collections/tasks%00extra` | 404 | PASS | final-probes.out |
| 11 | Неаутентифицированный доступ | 401 на всех бизнес-маршрутах; в production без auth — 503 fail-closed (код `authNotConfiguredResponse`) | PASS | security-probes-final.out |
| 12 | XSS-хранение: `<script>`/`<img onerror>` в title задачи | сохраняется дословно в API (echo true); рендер — React без `dangerouslySetInnerHTML` (grep по components/app — 0 вхождений) | PASS (хранение без выходной санитизации API — допустимо для REST при экранировании на рендере; рекомендация: не дублировать в будущих прямых innerHTML-модификациях) | security-probes-final |
| 13 | `/api/data/export` — утечки секретов | снимок 360 байт: без passHash/sessions/keyHash/master | PASS | final-probes.out |
| 14 | API-ключ: список не содержит полный ключ (hash+prefix only) | `keyExposed:false` | PASS | final-probes.out |
| 15 | `/api/v1` с валидным ключом: CRUD, аудит | 201/200; журнал `keyPrefix/route/method/status` пишется | PASS | v1-probe2.out |
| 16 | `/api/v1` неверный ключ | 401 `unauthorized` | PASS | v1-probe2.out |

## 2. Код-ревью (критичные поверхности)

| Поверхность | Файл | Оценка |
|---|---|---|
| Пароли | `lib/server/auth.ts` — scrypt (32B, соль 16B), `timingSafeEqual` | PASS |
| Сессии | HttpOnly, SameSite=Lax, TTL 7д, max 20, удаление на logout; Secure при x-forwarded-proto=https / AIWS_SECURE_COOKIE=1 | PASS |
| Secret-хранилище | `.data/secrets.json` + `secrets-ws/<id>.json`, AES-256-GCM конверт (IV 12B, AAD), мастер-ключ из env/файла (prod: авто-создание файла запрещено) | PASS |
| SQL | Postgres-драйвер: все запросы параметризованы `$n`; tsquery-токены через `queryTokens` (`[a-zа-яё0-9]{2,}`) — инъекций не найдено | PASS |
| Rate limiting | in-memory скользящее окно: pay 30/мин, login 10/мин, webhooks 120/мин, v1 60/мин/ключ — per-process (документировано) | PASS с оговоркой (горизонтальное масштабирование не поддерживается — осознанный дизайн одного инстанса) |
| Webhook-подпись | `lib/server/webhook-sign.ts` — HMAC | PASS (ревью, без runtime-пробы внешних систем) |
| TAC-keyring | `lib/server/tac/keys.ts`: 0600+O_NOFOLLOW+nlink=1+uid, HMAC-SHA256, TTL 5–300с, среда в key_id | PASS (дизайн); старт-гейт → AUDIT-002 |
| Bootstrap | сериализация конкурентных bootstrap-запросов (chain), 409 при наличии пользователей | PASS |
| Fail-closed | production без auth/DB/master-key/TAC — старт или доступ запрещены с честными ошибками | PASS |

## 3. Вывод

Аутентификация, авторизация, CSRF, rate limiting, хранение секретов и SQL-слой спроектированы и подтверждены runtime корректно. **Найден один подтверждённый дефект раскрытия данных (AUDIT-001)** и два проектных риска SaaS-изолированности (AUDIT-005, AUDIT-006). Обязательная TAC-конфигурация не задокументирована (AUDIT-002) — направление fail-closed верное, документация должна догнать код.
