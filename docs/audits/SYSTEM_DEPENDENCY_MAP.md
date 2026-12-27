# SYSTEM_DEPENDENCY_MAP — Var3-Qwen (main @ 338685f, аудит 2026-12-26)

## 1. Внешние зависимости приложения (web/package.json)

| Зависимость | Версия | Роль | Риск |
|---|---|---|---|
| next | ^15.0.0 | фреймворк (App Router, middleware) | источник ALS-поведения (см. AUDIT-008) |
| react / react-dom | ^19.0.0 | UI | — |
| better-sqlite3 | ^12.11.1 | sqlite-драйвер (нативный) | сборка; в SaaS-контуре не жизнеспособен (AUDIT-011) |
| pg | ^8.23.1 | postgres-драйвер | — |
| zod | ^4.6.7 | валидация | — |
| z-ai-web-dev-sdk | ^0.0.18 | AI-провайдер (LLM/VLM/ASR/TTS) | внешний сервис; отсутствие провайдера → 503 ai_not_configured |
| @tanstack/react-query, zustand | 5.x | клиентское состояние | — |
| Radix UI, lucide, cmdk, dnd-kit, recharts, jspdf, tailwind | — | UI-стек | jspdf/recharts — тяжёлые клиентские острова |
| msw, playwright, vitest, eslint | dev | тест-стек | playwright chromium-headless-shell 1255 в среде аудита |

npm-аудит уязвимостей (npm audit) в этом прогоне — **NOT RUN** (рекомендация включить в CI).

## 2. Внутренние зависимости — слои (упрощённо)

```text
app/(pages) ──▶ components/* ──▶ lib/api (rest-adapter) ─▶ REST /api/* ─▶ route.ts
route.ts ─▶ guardApi/guardV1 ─▶ lib/server/auth ─▶ secrets (AES-GCM) ─▶ lib/server/workspaces/context (ALS)
        └─▶ tenant-context-store ─▶ store.driver.query (postgres)        ▲
route.ts ─▶ store.ts (getServerStore) ─▶ local-adapter (snapshot) ─▶ storage driver (file/sqlite/pg)
                                   └─▶ currentWorkspaceId() из ALS ────┘  ⚠ AUDIT-008: обрыв этой связи в Next-runtime
ai routes ─▶ ai/gateway ─▶ z-ai-web-dev-sdk / production-guard (503 в prod без провайдера)
billing ─▶ yookassa (внешний платёжный провайдер)
integrations (amocrm/vk/avito/telegram/mail/caldav) ─▶ внешние API + secrets + events bus
scheduler-ы (instrumentation) ─▶ poller-ы ─▶ те же store/integration слои
```

## 3. Критические пути

1. **Путь данных (ядро):** route → guard → ALS → store → driver → БД. **Единственная точка, где в текущем main теряется tenant-граница данных.**
2. **Путь публичных маршрутов:** token → route-registry (workspace_kv default) → resolvePublicRouteTenantWorkspace → runWithWorkspace → обработка. Работает (pg).
3. **Путь SaaS control-plane:** HTTP → регистрация/активация/провижининг (транзакции + advisory locks) → сессия+workspace. Работает.

## 4. Инфраструктурные зависимости

- **nginx (deploy/nginx):** TLS-терминация, заголовки безопасности (XFO/nosniff/HSTS/CSP), проксирование к next.
- **PostgreSQL 16/17:** production-БД; миграции самоприменяются при старте драйвера.
- **TAC-keyring (файл 0600):** обязателен для старта; выдаётся `provision_tac_tool.py` (infra/txcore) — вне web-репертуара команд; переменные не документированы (AUDIT-002).
- **Docker/compose (prod):** app + db + nginx; `.env.production.example` (без TAC — AUDIT-002).
- **CI (21 workflows):** ci.yml (ядровые проверки), w01/w1/w2/w3/w4-*, ofq1-*, txcore-security-drift, ui-audit, ui-w4-acceptance — CI main зелёный (run 51954945832 для merge HEAD ee76655, зафиксировано в README docs/audits).

## 5. Циклические зависимости

Не обнаружено на уровне модулей (импортная дисциплина: server→lib односторонняя; scripted-reply запрещён к импорту вне тестов ESLint-правилом — положительная практика).

## 6. Единые точки отказа (SPOF)

- Один процесс (`планировщики in-process`; документировано «один инстанс на каталог данных»).
- Один мастер-ключ (AIWS_MASTER_KEY) — шифрование секретов; потеря = потеря всех секретов (бэкап ключа документирован в DEPLOY.md частично).
- z-ai-web-dev-sdk как единственный AI-провайдер (503 при недоступности — честный отказ).
- Внешние интеграции — пассивные fallback-и не наблюдаются (NOT RUN).
