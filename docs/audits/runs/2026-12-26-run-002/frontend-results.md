# frontend-results — 2026-12-26-run-002

**База:** main @ 338685f · **Метод:** 19 e2e-наборов репозитория (Playwright chromium-headless-shell 1255) на file-драйвере в открытом режиме (как задумано наборами), TAC-переменные предоставлены аудитором (AUDIT-002: сами наборы их не задают).

## 1. Полный перечень интерфейсных модулей (инвентаризация `web/app/(app)`)

overview, crm, leads, tasks, calendar, dialogs, docs, agents (+карточка), training, team, analytics, integrations, storage, supply, support, platform/tenants, settings (+connections, integrations), help; плюс публичные поверхности: pay/[id], rate/[token], widget/[token], book/[slug]; корневая страница (вход/онбординг).

## 2. Результаты наборов

**PASS (9):** crm (36), tasks (25), leads (32), calendar (28), training (38), onboarding-wizard (21), security-r4 (22), security-r4b (9), security-r5 (16).

**FAIL (8):**
- api (REST-контракт; 42 ok / 4 fail) — публичные вебхуки 404 на file-драйвере (AUDIT-010; сами проверки контракта корректны).
- overview — устаревший локатор `[data-kpi="Лиды за период"]` (AUDIT-003, продолжение run-001).
- dialogs (54 ok / 3 fail) — **контраст WCAG AA ниже нормы** (light 3.35: rgb(26,26,23) на rgb(255,255,255); dark 4.42) — реальная a11y-регрессия; плюс контракт «Ответ ИИ»/vision без провайдера.
- agents (34 ok) — timeout waitForFunction на тексте «в разработке» (изменившийся контракт AI-ответа).
- documents (19 ok) — timeout на «в разработке» (AI-саммари).
- ops (35 ok / 2 fail) — бейдж «Бета» отсутствует в заголовках (дрейф UI vs lib/wip.ts).
- system (55 ok / 1 fail) — отступы диалога ключей 0px.
- shell (23 ok / 4 fail) — **реальные a11y-дефекты**: первый Tab не даёт «Перейти к содержимому»; фокус-кольцо rgb(26,26,23) solid 2px (не акцент); шрифт AppSerif без кириллического диапазона (U+400-45F); вкладка /team — несоответствие редиректа.
- clean-start (17 ok / 1 fail) — текст 503 ai_not_configured (контракт).

**BLOCKED (1):** a11y — «UI a11y audit requires its isolated PostgreSQL service (AIWS_DB_DRIVER=postgres)» — набор не запускается без собственного PG-сервиса; в среде аудита PG поднят, но набор рассчитан на свой lifecycle — оставлен BLOCKED с указанием причины.

## 3. Оценка состояния Frontend

- Ядро 16 разделов UI стабильно: crm/tasks/leads/calendar/training — зелёные, включая адаптивность (375/768/1280/1440/1920), обе темы, отсутствие внешних запросов и ошибок консоли.
- A11y-долг сохраняется с run-001: контраст dialogs, skip-link, фокус-кольцо, кириллический face шрифта — не исправлены (AUDIT-003 продолжение; отдельной регистрации подлежат как «a11y-регрессии main»).
- Дрейф контрактов AI (без провайдера) и маркеров «Бета» — наборам требуется актуализация (AUDIT-003).
- Публичные страницы оплаты/виджета/оценки не покрыты e2e-наборами репозитория в текущем прогоне (NOT RUN в браузере; API-поверхность частично покрыта security-r5).

## 4. Скриншоты

Headless-среда аудита: скриншот-фиксация не выполнялась (текстовые протоколы в evidence/e2e-*.out). Для a11y-верификации рекомендован повтор в среде с графикой.
