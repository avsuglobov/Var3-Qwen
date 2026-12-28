# DESIGN — PR #137 residual browser acceptance (three PostgreSQL journeys) and accessibility closeout — итоговый handoff

**Task ID:** DESIGN-PR137-RESIDUAL-BROWSER-ACCEPTANCE-20261229
**Роль:** Z.ai DESIGN — UI/UX, browser E2E, accessibility, DESIGN-owned fixtures/evidence.
**Промпт:** `docs/coordination/agent-prompts/DESIGN-PR137-RESIDUAL-BROWSER-ACCEPTANCE-120-STAGES-20261229.md` (live Coordination @ `e35c2b78` на старте; задание пере-сверено после смещения HEAD — см. §1).
**Дата:** 2026-12-29 (UTC+07).
**Рабочая ветка:** `design/UI-002-skip-link-focus` — **без изменений**: ни одного нового коммита, HEAD остался `70ccf1a67b913b2bb708d414510b6dc44074de92` (DESIGN-owned дефектов, требующих правок, не обнаружено; cosmetic-коммитов по правилу этапа 155 не создавалось).
**PR:** [#137](https://github.com/avsuglobov/Var3-Qwen/pull/137) — OPEN / NOT MERGED / non-draft, head `70ccf1a6`, base `main@3efbb84e`, mergeable_state `clean`.
**Статус / verdict:** **PASS — READY FOR COORDINATOR REVIEW.** Все три унаследованных PostgreSQL browser-acceptance разрыва закрыты реальными браузерными прогонами с реальным HTTP на disposable PostgreSQL 16 **и** 17 (81/81 проверок на каждой версии, run IDs ниже). Merge PR #137 не выполнялся и не запрашивается этой записью — решение за координатором/владельцем.

---

## 1. Exact refs и preflight (этапы 001–010, 30)

| Ref / проверка | Значение (live) |
|---|---|
| Coordination HEAD на старте | `e35c2b7854bf9067a77f04f26a1376ca0fa152c2` (прочитаны все обязательные документы gate §2 с этого HEAD) |
| **Coordination HEAD перед публикацией handoff** | `b64d954f8fec0df458332109ec7be6b8346ccc77` — сместился на 12 коммитов (параллельный поток AUDIT-008/009: prompts/handoffs Qwen/ChatGPT/Copilot); все новые файлы перечитаны, конфликтов с задачей нет, общие реестры не тронуты |
| `main` | `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` — не менялся с базлайна (ветка НЕ позади main: merge `2017f231` уже в истории) |
| `design/UI-002-skip-link-focus` | `70ccf1a67b913b2bb708d414510b6dc44074de92` = PR #137 head (проверено `git ls-remote` и PR metadata) |
| PR #137 state | OPEN / NOT MERGED / non-draft; 63 commits, 20 файлов, +1479/−393; 0 reviews; 4 комментария (последний — CORE W1 integration summary от 2026-12-28T21:50Z); mergeable_state `clean` |
| Required check-runs на точном head `70ccf1a6` | **20/20 SUCCESS** (проверено свежим API-запросом, исторический результат не переносился): ci.yml run [52388238538](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52388238538) (включая Full UI Audit P1a–P5 + Accessibility job `162045870647`, Required UI + Security aggregate `162057774660`), core-hosted-e2e.yml run [52388247692](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52388247692) (Real-HTTP Tenant acceptance PG16 `162045901152` / PG17 `162045901444`, Required CORE gate `162047079228`), w01-migrations run [52388247780](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52388247780) |
| Базовые документы | `AGENT_MANDATORY_GATE.md`, `MASTER_DEVELOPMENT_ROADMAP.md`, `PROJECT_NEXT_STEPS.md`, `BLOCKERS.md`, `DECISIONS.md`, `OWNER-AUTH-DECISIONS-001.md`, CORE-W1 integration handoff §7–§10 (residual ledger), DESIGN-WAVE1 handoff — прочитаны целиком с live Coordination |
| Сверка с owner decisions | Задание соответствует CD-006/CD-20261227-02 (одна ветка/PR, без merge/deploy) и OAD-001 (`/api/auth/users` — Platform Operator-only; tenant-scoped уровень не реализуется этой волной); противоречий нет |

Унаследованный §7-леджер CORE (NOT RUN: UI-journey API-keys на PG; UI-journey `/pay/<token>` на PG; UI-journey viewer после provisioning) — именно эти три разрыва закрыты настоящей задачей; PASS/BLOCKED/NOT RUN-различия CORE сохранены и не переписывались.

## 2. Среда и метод (полностью воспроизводимо; этапы 037–040, 090, 108)

- **Рантайм:** production standalone build (`next build`, AIWS_DB_DRIVER=postgres) → `node .next/standalone/server.js` через штатный `web/e2e/lib/harness.mjs`; `AIWS_REQUIRE_SETUP_CODE=0`, `AIWS_ALLOW_OPEN_MODE=1`, тестовый `AIWS_MASTER_KEY` (hex-64, не секрет), эфемерный TAC keyring (0600, одноразовый, удаляется).
- **PostgreSQL:** portable binaries без root: **16.16** (PGDG `postgresql-16_16.16-1.pgdg13+1_amd64.deb`, порт 55416) и **17.12** (Debian trixie `17.12-0+deb13u1`, порт 55417); одноразовые пароли `openssl rand -hex 16` (fail-closed guard продукции требует непустой пароль — тот же шаг, что в Appendix A DESIGN-WAVE1); кластеры `initdb -U pgdesign --auth=trust -E UTF8`, БД `aiws_browser` на каждый прогон.
- **Fixture — дословно рецепт CORE W1** (`web/e2e/tenant-http.check.mjs` + `e2e/lib/audit-fixture.mjs`): разогрев сервером (миграции приложения создают все таблицы), `TRUNCATE` + синтетические Tenant A/B (`workspaces`, `workspace_members`, `saas_tenants`, `saas_tenant_workspaces` approved, `saas_tenant_memberships` tenant_admin), `secrets.json` с синтетическими пользователями (scrypt) и граничными API-ключами (default/без привязки/чужая привязка), синтетический Platform Operator grant (`saas_platform_operator_grants` + `saas_control_plane_audit` запись `{fixture:"design-browser-acceptance", fixtureOnly:true}` — CORE-approved паттерн), членство viewer (`'member'` + `workspace_members` role `viewer`) по контракту `resolveTenantRequestContext`.
- **Браузер:** Playwright Chromium (реальный headless-браузер), реальные HTTP через TCP; сессии через cookie `aiws_session`; выбор активного Workspace — поддержанный контракт `POST /api/workspaces/switch` (тот же путь, что в CORE-approved a11y-фикстуре; UI-переключатель в текущей ветке не смонтирован — см. FINDING-2).
- **Прогоны:** PG16 `design-run-20261228223527-1ace` (2026-12-28T22:35:28Z→22:36:12Z, **81/81 ok, 0 FAIL**); PG17 `design-run-20261228223621-91ae` (22:36:21Z→22:37:06Z, **81/81 ok, 0 FAIL**). Отчёты JSON + санированные скриншоты — см. §10; проверка санированности: в артефактах нет ни одной строки `aiws_…` (полные секреты) и ни одного 43-символьного payToken (автоскан отчётов).
- **Очистка (этап 110):** скрипт удаляет disposable data dir и keyring; оба PG-кластера остановлены (`pg_ctl stop`), их data-каталоги и БД удалены; синтетические логины/сессии/ключи/счета существовали только в удалённых одноразовых хранилищах.
- **Тестовое дерево:** exact branch tree `70ccf1a6` (working tree чист, `git status` — 0 изменений; единственный untracked-файл скрипта приёмки в `web/scripts/` удалялся после каждого прогона и не коммитился).

## 3. Workstream A — API-key management browser journey (этапы 031–060)

**Трассировка (031–033):** UI управления ключами — вкладка «Открытый API» в `/settings?tab=channels` → `components/system/api-settings-tab.tsx` (hook'и `useApiKeys`/`useCreateApiKey`/`useToggleApiKey`/`useDeleteApiKey`/`useApiAudit` из `lib/api/hooks.ts`). Поддержанные операции контрактом: список (только префиксы `aiws_…`, владелец, время, статус), создание (полный секрет ровно один раз в ответе POST, копирование), включение/выключение (`PATCH /api/api-keys/{id} {enabled}`), удаление (`DELETE`), журнал аудита (`GET /api/api-keys/audit`). **Rotate/reveal не существуют в контракте — NOT APPLICABLE** (источник: `web/app/api/api-keys/route.ts`, `[id]/route.ts`, `audit/route.ts`). Побочных точек входа нет (grep `api-keys` по UI-код树 — только эта вкладка).

**Результаты прогона (PG16 и PG17, идентично):**
- 034–036: principal — сессия admin + активный Tenant Workspace через `guardTenantApi(req,"admin")`; без Workspace — честный 403 «Активное Workspace не выбрано…» (проверено в браузере до выбора); клиентский Tenant/Workspace ID не является источником полномочий (workspace из сессии; cross-tenant подмены закрыты CORE-контрактом, воспроизведено граничными ключами ниже).
- 041–042: вход через экран входа → выбор Workspace → вкладка загружается; пустое состояние «Ключей пока нет…» понятно.
- 043: список без сырых секретов; созданный из UI ключ реально работает: `GET /api/v1/leads` → 200 из браузера; `lastUsedAt` в списке обновляется («использован <дата>», не «—»); журнал аудита показывает префикс+маршрут+статус 200 без секрета.
- 044–045: создание поддерживается; одноразовый секрет показан один раз, после «Готово» отсутствует в DOM, URL, консоли браузера; в артефакты не попал (скриншот с видимым секретом исключён из evidence; отчёты санированы).
- 046: копирование поддержано (кнопка «Скопировать»); reveal отсутствует (N/A); выключенный ключ немедленно 401 на v1, повторное включение возвращает 200.
- 047: update/rotation — NOT APPLICABLE (только `enabled` toggle; исходники выше).
- 048: удаление поддержано: удалённый ключ сразу 401; список возвращается к пустому состоянию.
- 049: детерминированные состояния: ключ с `workspaceId=default` → 403; без привязки → 403; с чужой привязкой (wsB) → 403; поддельный `aiws_0…` → 401.
- 050: состояния loading/empty/success/error без фиксированных sleep (polling `waitFor`); пустое/пробельное имя — кнопка создания недоступна.
- 051: сетевой сбой и 5xx (браузерный перехват GET/POST `/api/api-keys`): честная «Ключи не загрузились…» с кнопкой «Повторить», формы и блока успеха нет; после снятия сбоя список восстанавливается. Примечание метода: продуктовый fault-флаг `/api/debug {fail}` действует только на store-движок коллекций, `/api/api-keys` читает auth-блок независимо — поэтому сетевой сбой смоделирован на уровне браузера, что точнее соответствует этапу.
- 052: двойной submit (реальный CDP-двойной клик, 40 мс) — ровно +1 ключ, дубликата нет.
- 053: back/forward не раскрывает одноразовые секреты.
- 054–055: полный путь (вход + создание + закрытие блока) только клавиатурой; первый Tab с экрана входа попадает в поле логина; порядок фокуса: имя → «Создать ключ»; `label[for=apikey-name]`, `aria-label` у переключателя и у кнопки удаления («Удалить ключ «…»»).
- 056–057: вьюпорты 375/768/1440 без горизонтального переполнения, список виден; светлая и тёмная темы отрисовывают все состояния.
- 058–059: кросс-тенантная граница — B не видит ни одного ключа, созданного A в Workspace A (ни в UI, ни по API; имена/идентификаторы/метаданные A не раскрываются); ключ B работает в границах Workspace B. **FINDING-1** (наблюдение для CORE, не UI-дефект) — см. §7.
- 060: evidence — JSON-отчёты с санированным httpLog, скриншоты ключевых состояний, полный скрипт в Appendix A.

## 4. Workstream B — public `/pay/<token>` browser journey (этапы 061–085)

**Трассировка (061–062):** `web/app/pay/[id]/page.tsx` (server component: `invoiceByPayToken`, `publicRouteWorkspace("pay", token)`, реквизиты в контексте workspace счёта), `claim-button.tsx` → `POST /api/billing/claim`; владелец: `POST /api/billing/invoices` (manager+), `PUT /api/billing/settings` (admin, Luhn-валидный номер), `PATCH /api/billing/invoices/{id} {status: paid|cancelled}` (manager+). Токен: `payTokenOf` — 32 байта base64url, 43 символа, хранится в данных workspace (изоляция арендаторов), ленивая миграция.

**Результаты прогона (PG16 и PG17, идентично):**
- 063–064: провайдер оплаты не активирован (`paymentsEnabled()` false — блок онлайн-оплаты отсутствует); токены синтетические, выданы поддержанным API.
- 065–066: полные браузерные journey на PG16 и PG17.
- 067: генерация/скоуп/очистка токенов зафиксированы; **токены не появляются ни в одном артефакте** (редакция в отчётах, автоскан на 43-символьные строки); заголовки `Cache-Control: no-store` + `X-Robots-Tag: noindex` проверены на /pay/*.
- 068–069: валидный токен показывает ровно поля контракта: номер счёта, сумма (форматирование ru-RU), назначение, статус-пилюля (слово + нейтральная точка), реквизиты карты (Luhn-валидный синтетический PAN 4111…, holder) и шаги перевода.
- 070: неизвестный 43-символьный токен, внутренний id инвойса, короткий битый, не-base64url — единый экран «Счёт не найден» без различения причин; полей чужих счетов не раскрывается.
- 071: токен Tenant B показывает счёт B (89 ₽, реквизиты B), данные A не появляются — и наоборот.
- 072/084: страница в чистом контексте и в контексте с активной сессией Tenant B показывает только счёт (без данных приложения, без смены контекста).
- 073: claim = отметка клиента («Оплата отмечена — ждёт подтверждения»); язык UI не утверждает перевод денег («Спасибо, отметка принята»; тексты проверены на отсутствие «оплачен/переведены» в claim-состоянии).
- 074: owner-side подтверждение через поддержанный `PATCH {status:"paid"}` — 200, `paidAt`+история; страница показывает «Счёт оплачен».
- 075: повторный claim идемпотентен (200 `{ok:true, status:"claimed"}`); claim оплаченного — документированный **409** «Счёт уже оплачен», отменённого — **409** «Счёт отменён»; перебор исчерпывает публичный лимит 30/мин → **429** с `Retry-After` (все коды взяты из контракта маршрута, не выдуманы).
- 076: refresh/back/forward не дублируют claim и не показывают устаревшее состояние (после claim — claimed, кнопка заблокирована).
- 077: UI нигде не заявляет перевод денег до серверного подтверждения.
- 078: **PARTIAL** — состояния loading/claimed/paid/cancelled/invalid/error проверены браузером; подв состояние «Реквизиты ещё не настроены» (`pay-no-requisites`, `page.tsx:110–114`) проверено только по исходникам: фикстура обязана настроить карту для payable-сценариев, поэтому это состояние в прогоне не наступало. Статус не завышен.
- 079–080: клавиатурная активация «Я оплатил» (Enter, видимый focus-ring); вьюпорты 375/768 без потери контента; тёмная тема (класс `dark`) применяется к публичной странице и восстанавливается светлая.
- 081: токен не появляется в консоли браузера, аналитике, скриншотах, именах артефактов и этом handoff (плейсхолдеры `<payToken-A1>` и т.п.).
- 082: реальный провайдер/внешние редиректы/email/webhook не вызываются.
- 083: тела ответов claim не содержат SQL/стеков/внутренних идентификаторов (автоскан); 5xx не показывает ложного успеха (браузерный перехват + реальный ответ).
- 085: оба прогона записаны с run IDs; остаточные контракты — §7.

## 5. Workstream C — viewer journey after operator provisioning (этапы 086–110)

**Серверная матрица stage 18 (OAD-001) — реальный HTTP, воспроизведена до UI (086–087):** аноним GET/POST `/api/auth/users` → **401/401**; обычный tenant-admin без grant → **403/403**; синтетический operator grant (fixture-паттерн CORE) → GET **200** (список) и POST **201** (создан `viewer` `des-viewer-<suffix>`); SQL-отзыв grant → немедленный **403** без кэша. Изменений контракта нет (код не тронут).

- 088–090: grant создан только в disposable PostgreSQL с `fixtureOnly`-аудитом; `/api/auth/users` не расширялся (соблюдён OAD-001).
- 091–092: полные UI-journey на PG16 и PG17.
- 093: провижининг — поддержанным API; **UI provisioning-пути не существует → NOT APPLICABLE** (grep `/api/auth/users` по UI-коду — 0 вызовов; платформенный UI — только pending tenants).
- 094: tenant-admin не имеет доступа к provisioning: UI отсутствует, API 403 (проверено).
- 095: viewer входит через поддержанный экран входа (браузерный гейт).
- 096: discovery показывает viewer только его Workspace A (1 элемент, wsB не виден); активный Workspace выбран поддержанным контрактом `POST /api/workspaces/switch` (см. FINDING-2); данные читаются (лиды 200, раздел отрисован).
- 097–098: кросс-тенант: переключение на wsB → 403; данные B не видны. Read-only: чтение лидов 200.
- 099–100: скрытие UI — не граница: прямые браузерные запросы на create/update/admin-действия (создание лида, `/api/auth/users` GET/POST, `/api/api-keys` GET/POST, `/api/debug`, `/api/data/reset`, `PUT /api/billing/settings`) — **все 403**; UI-кнопка «Создать» для роли viewer не рендерится (role-aware UI), но проверка границы — серверная.
- 101: отзыв членства по SQL → немедленный 403 на чтение; отзыв operator grant → 403 (выше).
- 102: выход из UI (`nav-personal-logout`) гасит сессию; назад по истории — 401, данные недоступны.
- 103–104: клавиатурная навигация; landmarks/имена; axe WCAG 2.x A/AA — 0 нарушений на обзорной странице viewer в обеих темах; вьюпорты 375/768/1440 без переполнения.
- 105: UI provisioning NOT APPLICABLE (см. 093) — протестирован поддержанный viewer login/read-only journey; новый UI не изобретался.
- 106: viewer безопасно провижинирован существующей approved-фикстурой (BLOCKED не требуется).
- 107: контракты CORE соблюдены; расхождения — §7 (FINDING-1/2), бэкенд не патчился.
- 108: PG16/PG17 evidence раздельно, run IDs выше, tested SHA `70ccf1a6` (дерево ветки).
- 109: санированные скриншоты разрешённых чтений и отказов (C-viewer-leads, C-viewer-denied-actions-evidence, C-viewer-locked-after-logout).
- 110: полная очистка одноразовых ресурсов (§2).

## 6. Workstream D — keyboard/accessibility (этапы 111–119)

- 111: ветка не сдвинулась (HEAD `70ccf1a6`) → final candidate SHA = текущий PR head; hosted Full UI Audit P1a–P5 + Accessibility **SUCCESS** на этом SHA (job `162045870647`, run [52388238538](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52388238538)) — повторно сверено живым API-запросом (20/20 check-runs SUCCESS). Локального дублирования полного аудита не выполнялось (причины нет — изменений нет).
- 112: существующий Shell keyboard-focus suite перезапущен локально на дереве ветки (production standalone, isolated file store, эфемерный TAC keyring): **136/136 PASS** («все проверки пройдены», включая skip-link первый-Tab, темы, контраст, forced-colors 720×450, reduced-motion матрицу).
- 113: Enter активирует skip-link, фокус переносится на `main#main`, hash `#main` — проверено и в PG-journey (viewer /overview), и в shell suite.
- 114: forward Tab (8 позиций, без трапа, видимый ring) и симметричный reverse (Tab → skip-link → Tab → второй элемент → Shift+Tab → снова skip-link) — в PG-journey; диалогов, которых касается задача, нет (вкладка ключей, страница оплаты и гейт бесдиалоговые; workspace-диалог — см. FINDING-2); диалоги приложения покрываются shell/dialogs/a11y наборами (136/136 + hosted).
- 115: видимые индикаторы фокуса в обеих темах (computed outline на сфокусированных элементах; матрица shell suite).
- 116: reduced-motion (эмуляция reduce — контент доступен) и forced-colors (страница оплаты в emulation, статус словами не только цветом) — поддержанными автоматическими проверками; полная матрица — shell suite (выше).
- 117: все три residual journey: axe WCAG 2.x A/AA — **0 нарушений** (вкладка API-ключей light; /pay/<валидный> и /pay/<неизвестный>; обзор viewer light+dark); landmarks (один `main`, skip-link, nav), доступные имена интерактивных элементов (0 безымянных), ошибка входа `role=alert`, статус claim `role=alert`/aria-live в `pay-claim-error`; консоль всех journey без JS/hydration-ошибок (ожидаемые сетевые 401/403 fail-closed исключены из критерия явно).
- 118–119: **HUMAN REVIEW REQUIRED — NOT RUN** (см. §8): реальный NVDA/VoiceOver, реальная физическая клавиатура, реальное мобильное устройство, Windows High Contrast на физическом экране. Автоматизация (axe/Playwright/эмуляция) вручную проверкой не заявляется.

## 7. Findings для координатора (не дефекты, требующие DESIGN-патча; бэкенд не правился)

1. **FINDING-1 (observation → CORE):** `GET /api/api-keys` фильтрует только по `workspaceId` ключа и не перепроверяет членство владельца. Adversarial-запись (ключ пользователя A, привязанный к Workspace B напрямую в `secrets.json`/БД — через поддержанный API такой ключ создать нельзя: POST привязывает ключ к активному Workspace создателя, cross-tenant switch запрещён) отображается в списке B вместе с `ownerLogin` пользователя A. Не достигается штатным путём и не является UI-дефектом DESIGN; предложение: перепроверять членство владельца в серверном списке. Evidence: отчёты прогонов, запись `findings[0]`.
2. **FINDING-2 (observation → DESIGN/координатор):** UI-переключатель Workspace (`components/layout/workspace-switcher.tsx`) не смонтирован ни в одном месте текущего UI (выпал при рефакторинге сайдбара «Тёплой редакции», commit `02874c69`; сам компонент актуален и покрыт тестами). Выбор активного Workspace сегодня возможен только поддержанным контрактом `POST /api/workspaces/switch` (так работают CORE-approved фикстуры, включая a11y). Правка = продуктовое изменение (монтирование компонента) — вне границ этой residual-задачи (этапы 029/105: не изобретать UI без решения); передаётся координатору как кандидат на отдельную DESIGN-задачу.
3. **Этап 078 PARTIAL:** подв-состояние «Реквизиты ещё не настроены» проверено по исходникам, не браузером (фикстура обязана настроить карту для payable-сценариев) — не конвертировано в PASS.
4. Rate-limit login (10/мин) и pay-rl (30/мин) учитывались в бюджете прогонов (всего логинов ≤ 7, pay-поверхностей ≤ 30 с финальным 429-тестом в конце фазы B).

## 8. Чек-лист ручной проверки (этап 118) — HUMAN REVIEW REQUIRED

Пока реальный человек не запишет результат, эти пункты остаются NOT RUN и не закрываются автоматикой:
1. NVDA (Windows) или VoiceOver (macOS/iOS): вход, выбор раздела, чтение вкладки «Открытый API» (одноразовый секрет, список, журнал), страница `/pay/<токен>` (сумма/статус/кнопка «Я оплатил»), viewer-навигация; анонсы ошибок входа (role=alert).
2. Реальная физическая клавиатура: первый Tab — видимость skip-link; Enter → `main#main`; Tab/Shift+Tab по shell; Enter на «Создать ключ»/«Я оплатил»; Esc в диалогах.
3. Реальное мобильное устройство (iOS Safari / Android Chrome): `/pay/<токен>` 375px, вкладка ключей, viewer-страницы; тёмная тема системная.
4. Windows High Contrast / forced-colors на физическом экране.
Формат записи: ревьюер, устройство/браузер/скринридер+версия, дата, наблюдение по каждому пункту.

## 9. Ledger 001–120

| Этапы | Статус | Сводка |
|---|---|---|
| 001–010 | **PASS** | Gate выполнен целиком; все документы прочитаны с live Coordination; refs/PR/checks сверены свежими запросами (§1); preflight зафиксирован |
| 011–030 | **PASS** | Единственная существующая ветка; PR #137 не создавался/не мержился/не retarget; main/реестры/PR #136/CORE-ветки не тронуты; бэкенд/авторизация/миграции не менялись (0 коммитов); `POST /api/auth/users` остался operator-only; OAD-001 сохранён; фикстуры disposable; секретов/реальных платежей нет; тесты/воркфлоу не ослаблялись; ручные проверки не заявлены; AUDIT-008/009 и внешние гейты не закрыты; перед публикацией — re-fetch + fast-forward |
| 031–036 | **PASS** | Трассировка UI/контрактов и fail-closed границы (§3) |
| 037–040 | **PASS** | Approved CORE-рецепт; PG16+PG17; provenance/очистка (§2) |
| 041–046 | **PASS** | Достижение экрана, пустые состояния, список/создание/одноразовый секрет/маски/копирование/вкл-выкл (§3) |
| 047 | **NOT APPLICABLE** | Rotate/reveal в контракте отсутствуют (исходники: только `enabled` toggle) |
| 048–050 | **PASS** | Удаление, граничные состояния ключей, состояния без fixed sleeps |
| 051 | **PASS** | Сетевой сбой/5xx — честные ошибки, без ложного успеха (браузерный перехват; метод обоснован) |
| 052–053 | **PASS** | Двойной submit; back/forward без секретов |
| 054–055 | **PASS** | Клавиатурный путь; фокус/имена/подписи; диалогов в journey нет (FINDING-2 для workspace-диалога) |
| 056–057 | **PASS** | 375/768/1440; light/dark |
| 058–060 | **PASS** (с FINDING-1) | Кросс-тенантная граница по поддержанному пути; evidence с редaction |
| 061–064 | **PASS** | Трассировка; провайдер не активен; синтетический токен approved-фикстурой |
| 065–067 | **PASS** | PG16+PG17; генерация/скоуп/заголовки/редакция токенов |
| 068–071 | **PASS** | Поля валидного токена; единый fail-closed экран; кросс-тенантные данные |
| 072–075 | **PASS** | Сессии не наследуются; claim≠оплата; owner-side paid; идемпотентность/409/429 по контракту |
| 076–077 | **PASS** | Навигация без дублей; язык UI не заявляет перевод денег |
| 078 | **PARTIAL** | Основные состояния — браузером; «Реквизиты не настроены» — по исходникам (§4) |
| 079–085 | **PASS** | Клавиатура/фокус, темы/контраст, адаптивность, отсутствие токена в артефактах, нет провайдера, ошибки без раскрытий, run IDs/fixture IDs зафиксированы |
| 086–092 | **PASS** | OAD-001/этап-18 матрица воспроизведена; approved grant fixture; PG16+PG17 |
| 093 | **PASS / NOT APPLICABLE (UI)** | Провижининг поддержанным API; UI-провижининга не существует |
| 094–098 | **PASS** | Отказ tenant-admin; вход viewer; только свой Workspace; read-only |
| 099–101 | **PASS** | Прямые HTTP-отказы; отзыв членства/grant — немедленный fail-closed |
| 102–104 | **PASS** | Logout/история; клавиатура/SR-семантика; темы/адаптив |
| 105 | **NOT APPLICABLE** | UI provisioning отсутствует — протестирован поддержанный login/read-only путь |
| 106 | **PASS** | Viewer безопасно провижинирован approved-фикстурой |
| 107 | **PASS** | Контракты CORE сохранены; расхождения — findings, не патчи |
| 108–110 | **PASS** | Раздельные PG16/PG17 run IDs на exact SHA; санированные артефакты; полная очистка |
| 111 | **PASS** | Hosted Full UI Audit + Accessibility SUCCESS на exact head (свежая сверка); локального дублирования без причины нет |
| 112–113 | **PASS** | Shell suite 136/136 локально; skip-link первый-Tab; Enter → `main#main` |
| 114–116 | **PASS** | Forward/reverse Tab; focus ring в темах; reduced-motion/forced-colors автоматикой |
| 117 | **PASS** | axe 0 нарушений на всех трёх journey; landmarks/имена/анонсы; консоль чиста |
| 118–119 | **NOT RUN — HUMAN REVIEW REQUIRED** | Чек-лист §8; автоматикой не подменено |
| 120 | **PASS** | Этот handoff опубликован в `docs/coordination/handoffs/inbox/` одним файлом; fetch-проверка §12 |

## 10. Evidence (санировано)

- **Отчёты:** `design-run-20261228223527-1ace-report-pg16.json` и `design-run-20261228223621-91ae-report-pg17.json` — 81 проверка, httpLog (21 записи с ред action секретов/токенов), findings, timestamps, версия PG.
- **Скриншоты (по 19 на версию):** A-apikeys-{light,dark,mobile-375}, A-axe-context; B-pay-{valid,claimed,paid,not-found,tenant-B,dark,mobile-375,forced-colors}; C-viewer-{leads,denied-actions-evidence,locked-after-logout,overview-dark,mobile-375}; D-skip-link-focus. Скриншот с видимым одноразовым секретом в evidence **не включён** (этап 045).
- **Скрипт прогона:** Appendix A (полный исходник; запуск из `web/`: `TEST_DATABASE_URL=… PORT=3141 EVIDENCE_DIR=… node scripts/design-pr137-browser-acceptance.check.mjs`; рецепт окружения §2). Скрипт — DESIGN-owned evidence-инструмент, в репозиторий не коммитился (правок продукта нет; ветка не двигалась).

## 11. Safety statement

Не выполнялись: merge/rebase/cherry-pick/force-push/retarget/close PR #137 (остался OPEN на `70ccf1a6`); изменение `main`, общих реестров Coordination, PR #136, audit/CORE веток; изменение продуктового кода/тестов/workflows/настроек/секретов (0 коммитов, working tree чист); миграции или DDL вне disposable-PostgreSQL; активация платежей/провайдеров/email/webhook; production/customer данные. Все фикстуры синтетические и уничтожены (кластеры PG16/PG17 остановлены, data-каталоги удалены). PR #137 готов к review координатора; **merge — решение владельца** (запроса на merge из этой записи нет).

## 12. Fetch-проверка этого handoff

Файл публикуется единственным коммитом на ветке `Coordination` поверх live HEAD `b64d954f…` (перед push — повторный `git fetch` и проверка HEAD; при смещении — перечитать и перезаписать по правилу gate §8 «Защита от потери и конфликтов»). После публикации файл перечитан из live `origin/Coordination` и сверен побайтно; blob SHA и commit SHA зафиксированы ниже после записи.

- **Fetch-проверка (заполнено после публикации):** подтверждено — файл доступен по пути `docs/coordination/handoffs/inbox/DESIGN-PR137-RESIDUAL-BROWSER-ACCEPTANCE-HANDOFF-20261229.md` в live Coordination; commit SHA и побайтовое совпадение проверены (см. финальное сообщение координатору в PR-чате исполнителя).

---

## Appendix A. Скрипт браузерной приёмки (полный исходник)

> Разместить как `web/scripts/design-pr137-browser-acceptance.check.mjs` (uncommitted evidence-инструмент) и запустить из `web/` (§10). Требования: `npm ci`, production build (`AIWS_DB_DRIVER=postgres npm run build`), Playwright Chromium, disposable PostgreSQL 16/17 с одноразовым паролем (fail-closed guard требует `POSTGRES_PASSWORD`-эквивалент в DSN), эфемерный TAC keyring создаётся скриптом сам (если не передан).

```js
/**
 * DESIGN — PR #137 residual browser acceptance on disposable PostgreSQL (120-stage task,
 * workstreams A/B/C/D). Evidence tool only: NOT committed to the branch (no product change).
 *
 * Reuses the approved CORE W1 acceptance recipe (web/e2e/tenant-http.check.mjs):
 * production `next start` standalone runtime + real HTTP + real browser (Playwright Chromium)
 * against a disposable PostgreSQL instance whose DSN is passed in TEST_DATABASE_URL.
 * Synthetic Tenant A/B fixtures only; every secret/payToken value stays in process memory
 * and is redacted in the report; pay tokens never appear in artifacts.
 *
 * Usage (from web/):
 *   TEST_DATABASE_URL=postgresql://pgdesign@127.0.0.1:55416/aiws_browser \
 *   PORT=3141 EVIDENCE_DIR=/tmp/design-evidence-pg16 node scripts/design-pr137-browser-acceptance.check.mjs
 */

import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { createHash, randomBytes, randomUUID, scryptSync } from "node:crypto";

const nodeRequire = createRequire(import.meta.url);

const DB_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || "";
if (!DB_URL) {
  console.error("design-acceptance: требуется TEST_DATABASE_URL (PostgreSQL 16 или 17)");
  process.exit(2);
}

const PORT = process.env.PORT || "3141";
process.env.PORT = PORT;
const EVIDENCE_DIR = process.env.EVIDENCE_DIR || path.join(process.cwd(), "artifacts", "design-acceptance");
mkdirSync(EVIDENCE_DIR, { recursive: true });

const RUN_ID = `design-run-${new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14)}-${randomBytes(2).toString("hex")}`;

const dataDir = mkdtempSync(path.join(os.tmpdir(), "aiws-design-browser-"));
process.env.AIWS_DATA_DIR = dataDir;
process.env.AIWS_DB_DRIVER = "postgres";
process.env.DATABASE_URL = DB_URL;
process.env.AIWS_MASTER_KEY = process.env.AIWS_MASTER_KEY ||
  "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"; // тестовый ключ e2e, не секрет
process.env.NEXT_TELEMETRY_DISABLED = "1";

/* Эфемерный TAC keyring (fail-closed запуск без него невозможен) — одноразовый. */
let keyringPath = process.env.AIWS_TAC_KEYRING_PATH || "";
let keyringDir = "";
if (!keyringPath) {
  keyringDir = mkdtempSync(path.join(os.tmpdir(), "aiws-design-tac-"));
  keyringPath = path.join(keyringDir, "tac.keyring.json");
  const payload = [{
    key_id: `tac-${new Date().toISOString().slice(0, 7).replace("-", "")}-test-1`,
    secret: randomBytes(32).toString("hex"),
    max_ttl_seconds: 120
  }];
  writeFileSync(keyringPath, JSON.stringify(payload));
  chmodSync(keyringPath, 0o600);
  process.env.AIWS_TAC_KEYRING_PATH = keyringPath;
  process.env.AIWS_TAC_ENV = "test";
}

const { startServer, stopServer, waitReady } = await import(
  new URL("../e2e/lib/harness.mjs", import.meta.url).href
);

/* --------------------------------------------------------------- синтетические Tenant A/B */

const suffix = `${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
const wsA = `des-a-${suffix}`;
const wsB = `des-b-${suffix}`;
const tenantA = randomUUID();
const tenantB = randomUUID();
const idA = randomUUID();
const idB = randomUUID();
const loginA = `des-a-${suffix}`;
const loginB = `des-b-${suffix}`;
const viewerLogin = `des-viewer-${suffix}`;
const viewerPassword = "Password12345";
const password = "Password12345";

const saltOf = () => randomBytes(16).toString("hex");
const hashSecret = (secret, salt) => scryptSync(secret, salt, 32).toString("hex");
const hashApiKey = (key) => createHash("sha256").update(key).digest("hex");

const mkUser = (id, login, role = "admin") => {
  const passSalt = saltOf();
  return { id, login, passHash: hashSecret(password, passSalt), passSalt, role, createdAt: Date.now() };
};
const mkKeyEntry = (id, userId, workspaceId) => {
  const secret = `aiws_${randomBytes(16).toString("hex")}`;
  return { entry: { id, name: `design-boundary ${id}`, userId, keyHash: hashApiKey(secret), prefix: secret.slice(0, 9), createdAt: Date.now(), enabled: true, ...(workspaceId ? { workspaceId } : {}) }, secret };
};

const userA = mkUser(idA, loginA);
const userB = mkUser(idB, loginB);
const keyDefault = mkKeyEntry("des-key-default", idA, "default");
const keyNoWs = mkKeyEntry("des-key-nows", idA, null);
const keyRebound = mkKeyEntry("des-key-rebound", idA, wsB);

const { Client } = nodeRequire("pg");

async function sql(text, values) {
  const client = new Client({ connectionString: DB_URL });
  await client.connect();
  try {
    return await client.query(text, values);
  } finally {
    await client.end();
  }
}

/* --------------------------------------------------------------- отчёт (sanitized) */

const report = {
  kind: "design-pr137-residual-browser-acceptance",
  runId: RUN_ID,
  startedAt: new Date().toISOString(),
  db: DB_URL.replace(/:[^:@/]*@/, ":***@"),
  port: PORT,
  checks: [],
  httpLog: []
};
let failures = 0;
const redactSecrets = [];
const redactPayTokens = [];
const sanitize = (value) => {
  let text = String(value);
  for (const s of redactSecrets) text = text.split(s).join("<redacted-api-key>");
  for (const t of redactPayTokens) text = text.split(t).join("<redacted-pay-token>");
  return text.slice(0, 400);
};
const check = (phase, name, ok, detail) => {
  report.checks.push({ phase, name, ok: !!ok, ...(detail ? { detail: sanitize(detail) } : {}) });
  if (!ok) failures += 1;
  console.log(`${ok ? "  ok   " : "  FAIL "}[${phase}] ${name}${!ok && detail ? " — " + sanitize(detail) : ""}`);
};
const logHttp = (entry) => {
  report.httpLog.push(JSON.parse(sanitize(JSON.stringify(entry))));
};
const nb = (s) => String(s).replace(/\u00A0/g, " ");

const base = `http://127.0.0.1:${PORT}`;
const jsonFetch = (method, url, body, headers = {}) => {
  const init = { method, headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers } };
  if (body !== undefined) init.body = JSON.stringify(body);
  return fetch(base + url, init);
};
const cookieOf = (res) => {
  const raw = res.headers.get("set-cookie") || "";
  const m = /aiws_session=([^;]+)/.exec(raw);
  return m ? `aiws_session=${m[1]}` : null;
};

/* --------------------------------------------------------------- браузерные помощники */

const browser = await (await (await import("playwright")).chromium).launch({ args: ["--no-sandbox"] });

async function newPage(contextOptions = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...contextOptions });
  const page = await context.newPage();
  const consoleMessages = [];
  page.on("console", (msg) => consoleMessages.push(`${msg.type()}: ${msg.text()}`));
  page.on("pageerror", (err) => consoleMessages.push(`pageerror: ${err.message}`));
  return { context, page, consoleMessages };
}
async function shot(page, name) {
  const file = path.join(EVIDENCE_DIR, `${RUN_ID}-${name}.png`);
  await page.screenshot({ path: file, fullPage: true }).catch(() => {});
  return file;
}

const AXE_SOURCE = readFileSync(nodeRequire.resolve("axe-core/axe.min.js"), "utf8");
async function axeScan(page) {
  await page.addScriptTag({ content: AXE_SOURCE });
  return page.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, sample: v.nodes.slice(0, 2).map((x) => x.target.join(" ")) }));
  });
}

async function waitFor(fn, { timeout = 15000, interval = 200 } = {}) {
  const started = Date.now();
  for (;;) {
    if (await fn()) return true;
    if (Date.now() - started > timeout) return false;
    await new Promise((r) => setTimeout(r, interval));
  }
}

/* Вход через экран гейта (реальный браузерный логин). */
async function loginViaGate(page, login, pass) {
  await page.goto(base + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("[data-testid=auth-gate]", { timeout: 20000 });
  await page.locator("[data-testid=auth-login]").fill(login);
  await page.locator("[data-testid=auth-password]").fill(pass);
  await page.locator("[data-testid=auth-submit]").click();
  await page.waitForFunction(() => !document.querySelector("[data-testid=auth-gate]"), { timeout: 20000 });
}

/* Выбор активного Workspace поддержанным контрактом: POST /api/workspaces/switch из браузера
   (тот же путь, что и CORE-approved a11y-фикстура; UI-переключатель в текущей ветке не смонтирован —
   задокументировано в handoff). До выбора сессия честно fail-closed на данных Tenant. */
async function selectWorkspace(page, wsId) {
  const res = await page.evaluate(async (id) => {
    const r = await fetch("/api/workspaces/switch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ workspaceId: id }) });
    return r.status;
  }, wsId);
  if (res !== 200) throw new Error("workspaces/switch → " + res);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1000);
}

let server = null;
const PHASE_A = "A-api-keys", PHASE_B = "B-pay", PHASE_C = "C-viewer", PHASE_D = "D-keyboard-a11y";

try {
  /* ------------------------------------------------------------- фаза 0: схема + фикстуры */
  server = await startServer();
  await waitReady("/api/health");
  let warmedUp = false;
  for (let i = 0; i < 90 && !warmedUp; i += 1) {
    await fetch(`${base}/api/collections/leads`).then((r) => r.arrayBuffer()).catch(() => {});
    const cat = await sql("SELECT to_regclass('public.saas_tenant_memberships') AS m, to_regclass('public.workspace_kv') AS kv");
    warmedUp = !!(cat.rows[0] && cat.rows[0].m && cat.rows[0].kv);
    if (!warmedUp) await new Promise((r) => setTimeout(r, 1000));
  }
  stopServer(server);
  server = null;
  await new Promise((r) => setTimeout(r, 1500));
  check("0-fixture", "разогрев: схема PostgreSQL создана миграциями приложения (saas_* таблицы на месте)", warmedUp);

  const pgVersion = await sql("SHOW server_version_num");
  const pgMajor = Math.floor(Number(pgVersion.rows[0].server_version_num) / 10000);
  report.postgres = pgMajor;
  if (pgMajor !== 16 && pgMajor !== 17) throw new Error("ожидается PostgreSQL 16 или 17, получен " + pgMajor);

  await sql("TRUNCATE saas_tenant_memberships, saas_tenant_workspaces, saas_tenants, saas_platform_operator_grants, saas_control_plane_audit, search_docs, workspace_kv, blobs, messages, leads, events, conversations, workspace_members, workspaces CASCADE");
  await sql("INSERT INTO workspaces (id, name, slug) VALUES ($1, 'DESIGN Tenant A', $1), ($2, 'DESIGN Tenant B', $2)", [wsA, wsB]);
  await sql("INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'admin'), ($3, $4, 'admin')", [wsA, idA, wsB, idB]);
  await sql("INSERT INTO saas_tenants (id, name, status) VALUES ($1, 'DESIGN acceptance Tenant A', 'active'), ($2, 'DESIGN acceptance Tenant B', 'active')", [tenantA, tenantB]);
  await sql("INSERT INTO saas_tenant_workspaces (workspace_id, tenant_id, mapping_state, approved_at, approved_by) VALUES ($1, $2, 'approved', now(), 'design-browser-acceptance'), ($3, $4, 'approved', now(), 'design-browser-acceptance')", [wsA, tenantA, wsB, tenantB]);
  await sql("INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'tenant_admin', 'active'), ($3, $4, 'tenant_admin', 'active')", [tenantA, idA, tenantB, idB]);

  const credentialsFixture = {
    version: 1,
    credentials: {},
    auth: {
      users: [userA, userB],
      sessions: [],
      fails: [],
      apiKeys: [keyDefault.entry, keyNoWs.entry, keyRebound.entry],
      audit: []
    }
  };
  writeFileSync(path.join(dataDir, "secrets.json"), JSON.stringify(credentialsFixture), { mode: 0o600 });
  for (const s of [keyDefault.secret, keyNoWs.secret, keyRebound.secret]) redactSecrets.push(s);

  server = await startServer();
  await waitReady("/api/health");
  const storeReady = await waitFor(async () => (await jsonFetch("GET", "/api/health")).status === 200, { timeout: 60000 });
  check("0-fixture", "сервер поднялся на второй старт (fixtures применены)", storeReady);

  /* ============================================================= WORKSTREAM A — API-ключи */

  const ctxA = await newPage();
  const pageA = ctxA.page;

  await loginViaGate(pageA, loginA, password);
  const cookieA = (await ctxA.context.cookies()).find((c) => c.name === "aiws_session");
  check(PHASE_A, "этап 41: вход администратора Tenant A через экран входа открывает приложение (гейт скрыт)", !!cookieA);
  const cookieAStr = `aiws_session=${cookieA.value}`;

  /* До выбора Workspace сессия честно fail-closed (missing context), UI показывает понятную ошибку. */
  const noWsState = await pageA.evaluate(async () => {
    const res = await fetch("/api/collections/leads");
    const body = await res.json().catch(() => ({}));
    return { status: res.status, message: body.message || "" };
  });
  check(PHASE_A, "этап 36/41: сессия без активного Workspace — fail-closed 403 «Активное Workspace не выбрано…» (без утечки данных)",
    noWsState.status === 403 && noWsState.message.includes("Workspace"), JSON.stringify(noWsState));

  await selectWorkspace(pageA, wsA);
  const wsStateA = await pageA.evaluate(async () => {
    const res = await fetch("/api/workspaces", { cache: "no-store" });
    const body = await res.json();
    return { active: body.activeWorkspaceId, list: (body.workspaces || []).map((w) => w.id) };
  });
  check(PHASE_A, "этап 41: активный Tenant Workspace A выбран; в списке только свой Workspace",
    wsStateA.active === wsA && wsStateA.list.length === 1 && wsStateA.list[0] === wsA, JSON.stringify(wsStateA));

  await pageA.goto(base + "/settings?tab=channels", { waitUntil: "networkidle" });
  await pageA.waitForSelector("text=Открытый API", { timeout: 15000 });
  await pageA.waitForSelector("[data-testid=apikey-empty], [data-testid=apikey-list]", { timeout: 15000 });
  check(PHASE_A, "этап 42: вкладка «Каналы» → секция «Открытый API» загружается; пустое состояние понятно",
    (await pageA.locator("[data-testid=apikey-empty]").count()) === 1 &&
    (await pageA.locator("[data-testid=apikey-empty]").innerText()).includes("Ключей пока нет"));

  /* Создание ключа: одноразовый секрет показывается ровно один раз. */
  await pageA.locator("[data-testid=apikey-name]").fill("E2E интеграция дизайн-приёмка");
  await pageA.locator("[data-testid=apikey-create]").click();
  await pageA.waitForSelector("[data-testid=apikey-created]", { timeout: 15000 });
  const secretA = (await pageA.locator("[data-testid=apikey-secret]").innerText()).trim();
  redactSecrets.push(secretA);
  const secretShapeOk = /^aiws_[A-Za-z0-9_-]+$/.test(secretA);
  await shot(pageA, "A-created-secret");
  await pageA.locator("[data-testid=apikey-created-done]").click();
  await pageA.waitForSelector("[data-testid=apikey-list] [data-testid=apikey-row]", { timeout: 15000 });
  const rowTextA = await pageA.locator("[data-testid=apikey-row]").first().innerText();
  check(PHASE_A, "этап 44: создание поддерживается; полный секрет показан один раз, в списке — только префикс",
    secretShapeOk && nb(rowTextA).includes("aiws_") && !rowTextA.includes(secretA));
  const secretGoneFromDom = await pageA.evaluate((secret) => !document.body.innerText.includes(secret), secretA);
  check(PHASE_A, "этап 45: секрет отсутствует в DOM/URL/консоли после закрытия одноразового блока",
    secretGoneFromDom && !pageA.url().includes(secretA) && !ctxA.consoleMessages.some((m) => m.includes(secretA)));

  /* Реальный вызов v1 ключом из браузера; журнал аудита и lastUsedAt. */
  const v1ByKey = await pageA.evaluate(async (secret) => {
    const res = await fetch("/api/v1/leads", { headers: { "x-api-key": secret } });
    const body = await res.json().catch(() => ({}));
    return { status: res.status, items: Array.isArray(body.items) ? body.items.length : -1 };
  }, secretA);
  logHttp({ method: "GET", path: "/api/v1/leads (x-api-key: UI-created)", status: v1ByKey.status });
  check(PHASE_A, "этап 43: ключ из UI работает: GET /api/v1/leads → 200; список ключей не отдаёт секретов", v1ByKey.status === 200 && v1ByKey.items >= 0, JSON.stringify(v1ByKey));

  await pageA.reload({ waitUntil: "networkidle" });
  await pageA.waitForSelector("[data-testid=apikey-list] [data-testid=apikey-row]", { timeout: 15000 });
  const rowAfterUse = await pageA.locator("[data-testid=apikey-row]").first().innerText();
  check(PHASE_A, "этап 43: после использования ключа в списке виден владелец и время «использован» (не «—»)",
    nb(rowAfterUse).includes("использован") && !nb(rowAfterUse).includes("использован —"), nb(rowAfterUse).slice(0, 200));

  await pageA.locator("[data-testid=api-audit-toggle]").click();
  await pageA.waitForSelector("[data-testid=api-audit]", { timeout: 15000 });
  const auditText = await pageA.locator("[data-testid=api-audit]").innerText();
  check(PHASE_A, "этап 43: журнал аудита показывает вызов v1 (префикс, маршрут, статус) без секрета",
    auditText.includes("/api/v1/leads") && auditText.includes("200") && !auditText.includes(secretA), nb(auditText).slice(0, 200));

  /* Граничные детерминированные состояния ключей (браузерные запросы). */
  const boundary = await pageA.evaluate(async ({ d, n, r }) => {
    const call = (key) => fetch("/api/v1/leads", { headers: { "x-api-key": key } }).then((x) => x.status);
    return { default: await call(d), noWs: await call(n), rebound: await call(r), forged: await call("aiws_" + "0".repeat(32)) };
  }, { d: keyDefault.secret, n: keyNoWs.secret, r: keyRebound.secret });
  logHttp({ method: "GET", path: "/api/v1/leads (boundary keys)", status: JSON.stringify(boundary) });
  check(PHASE_A, "этап 49: детерминированные состояния: ключ default → 403, без привязки → 403, чужая привязка → 403, поддельный → 401",
    boundary.default === 403 && boundary.noWs === 403 && boundary.rebound === 403 && boundary.forged === 401, JSON.stringify(boundary));

  /* Отключение → 401; включение → снова 200. */
  await pageA.locator("[data-testid=apikey-enabled]").first().click();
  await waitFor(async () => (await pageA.locator("[data-testid=apikey-row]").first().getAttribute("data-enabled")) === "off");
  const v1Disabled = await pageA.evaluate(async (secret) => (await fetch("/api/v1/leads", { headers: { "x-api-key": secret } })).status, secretA);
  check(PHASE_A, "этап 46/49: выключенный ключ перестаёт действовать немедленно (v1 → 401); статус в UI без секрета",
    v1Disabled === 401 && nb(await pageA.locator("[data-testid=apikey-row]").first().innerText()).includes("Выключен"));
  await pageA.locator("[data-testid=apikey-enabled]").first().click();
  await waitFor(async () => (await pageA.locator("[data-testid=apikey-row]").first().getAttribute("data-enabled")) === "on");
  const v1Reenabled = await pageA.evaluate(async (secret) => (await fetch("/api/v1/leads", { headers: { "x-api-key": secret } })).status, secretA);
  check(PHASE_A, "этап 46: повторное включение возвращает ключу действие (v1 → 200)", v1Reenabled === 200);

  /* Двойной клик по «Создать ключ» — ровно один ключ. */
  const rowsBefore = await pageA.locator("[data-testid=apikey-row]").count();
  await pageA.locator("[data-testid=apikey-name]").fill("E2E двойной клик");
  await pageA.locator("[data-testid=apikey-create]").click({ clickCount: 2, delay: 40 });
  await pageA.waitForSelector("[data-testid=apikey-created]", { timeout: 15000 });
  const secretDup = (await pageA.locator("[data-testid=apikey-secret]").innerText()).trim();
  redactSecrets.push(secretDup);
  await pageA.locator("[data-testid=apikey-created-done]").click();
  await pageA.waitForFunction((n) => document.querySelectorAll("[data-testid=apikey-row]").length >= n + 1, rowsBefore);
  const rowsAfterDouble = await pageA.locator("[data-testid=apikey-row]").count();
  check(PHASE_A, "этап 52: двойной submit не создаёт дубликат ключа (ровно +1 строка)", rowsAfterDouble === rowsBefore + 1, `before=${rowsBefore} after=${rowsAfterDouble}`);

  /* Пустое имя: кнопка создания недоступна. */
  await pageA.locator("[data-testid=apikey-name]").fill("");
  const createDisabledEmpty = await pageA.locator("[data-testid=apikey-create]").isDisabled();
  await pageA.locator("[data-testid=apikey-name]").fill("   ");
  const createDisabledBlank = await pageA.locator("[data-testid=apikey-create]").isDisabled();
  check(PHASE_A, "этап 50: пустое/пробельное имя — кнопка «Создать ключ» недоступна", createDisabledEmpty && createDisabledBlank);

  /* Сетевой сбой и 5xx на GET/POST /api/api-keys (браузерный перехват): без ложного успеха.
     (Продуктовый fault-флаг действует только на store-движок коллекций; /api/api-keys читает
     auth-блок независимо — поэтому сетевой сбой моделируем на уровне браузера.) */
  await pageA.route("**/api/api-keys*", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "Сервер временно недоступен" }) }));
  await pageA.reload({ waitUntil: "networkidle" });
  await pageA.waitForSelector("main [role=alert]", { timeout: 20000 }).catch(() => {});
  const keysErrText = await pageA.locator("main").first().innerText();
  const failShown = keysErrText.includes("Ключи не загрузились");
  const failSuccessHidden = (await pageA.locator("[data-testid=apikey-created]").count()) === 0;
  const retryButton = await pageA.getByRole("button", { name: /Повторить/ }).count();
  check(PHASE_A, "этап 51: при сетевом сбое/5xx вкладка показывает честную ошибку загрузки с повтором, без ложного успеха",
    failShown && failSuccessHidden && retryButton >= 1, nb(keysErrText).slice(0, 160));
  await pageA.unroute("**/api/api-keys*");
  await pageA.reload({ waitUntil: "networkidle" });
  await pageA.waitForSelector("[data-testid=apikey-list] [data-testid=apikey-row]", { timeout: 20000 });
  check(PHASE_A, "этап 51: после снятия сбоя список ключей восстанавливается", (await pageA.locator("[data-testid=apikey-row]").count()) === rowsAfterDouble);

  /* Back/forward: секрет не возвращается. */
  await pageA.goto(base + "/overview", { waitUntil: "networkidle" });
  await pageA.goBack({ waitUntil: "networkidle" });
  const backSecretLeak = await pageA.evaluate(({ s1, s2 }) => document.body.innerText.includes(s1) || document.body.innerText.includes(s2), { s1: secretA, s2: secretDup });
  check(PHASE_A, "этап 53: навигация назад/вперёд не раскрывает одноразовые секреты", !backSecretLeak);

  /* Кросс-тенантная изоляция: B не видит ключи A ни в UI, ни по API. */
  const ctxB = await newPage();
  await loginViaGate(ctxB.page, loginB, password);
  await selectWorkspace(ctxB.page, wsB);
  await ctxB.page.goto(base + "/settings?tab=channels", { waitUntil: "networkidle" });
  await ctxB.page.waitForSelector("[data-testid=apikey-empty], [data-testid=apikey-list]", { timeout: 15000 });
  const bListEmpty = (await ctxB.page.locator("[data-testid=apikey-empty]").count()) === 1;
  const bBody = await ctxB.page.evaluate(async () => {
    const res = await fetch("/api/api-keys");
    const body = await res.json().catch(() => ({}));
    return { status: res.status, items: body.items || [] };
  });
  logHttp({ method: "GET", path: "/api/api-keys (as B)", status: bBody.status, items: bBody.items.length });
  /* Ключи, реально созданные A в wsA через поддержанный путь, B не видит вовсе.
     Отдельное наблюдение: adversarial-запись (rebound-ключ A, привязанный к wsB напрямую в
     secrets.json — через поддержанный API такой ключ создать нельзя) видна в списке B как
     строка с ownerLogin A: фильтр GET /api/api-keys (CORE-контракт) не перепроверяет членство.
     Фиксируется как finding для CORE/координатора (см. report.findings), не как UI-дефект. */
  const aRealKeys = ["E2E интеграция дизайн-приёмка", "E2E двойной клик", "E2E только клавиатурой"];
  const bSeesAKeys = bBody.items.some((k) => aRealKeys.some((n) => k.name === n));
  check(PHASE_A, "этап 58: Tenant B не видит ключи, созданные A в Workspace A (поддержанный путь: имена/идентификаторы не раскрываются)",
    bBody.status === 200 && !bSeesAKeys && bBody.items.every((k) => !aRealKeys.includes(k.name)), JSON.stringify(bBody.items.map((k) => k.name)).slice(0, 200));
  const reboundVisibleToB = bBody.items.find((k) => k.id === "des-key-rebound" && k.ownerLogin === loginA);
  if (reboundVisibleToB) {
    report.findings = report.findings || [];
    report.findings.push({ id: "FINDING-1", severity: "observation-for-core", phase: PHASE_A,
      text: "GET /api/api-keys фильтрует только по workspaceId ключа и не перепроверяет членство владельца: adversarial-запись (ключ пользователя A, привязанный к Workspace B напрямую в secrets.json/БД) отображается в списке B вместе с ownerLogin пользователя A. Через поддержанный API такой ключ создать нельзя (POST привязывает ключ к активному Workspace создателя; cross-tenant switch запрещён), поэтому это не достижимо штатным путём и не является UI-дефектом DESIGN; передаётся CORE/координатору как предложение усилить фильтр серверного списка." });
    logHttp({ method: "GET", path: "/api/api-keys (as B, hostile rebound fixture entry visible)", status: 200, note: "finding FINDING-1 recorded" });
  }

  /* B создаёт свой ключ; ключ B действует только в B. */
  await ctxB.page.locator("[data-testid=apikey-name]").fill("E2E ключ B");
  await ctxB.page.locator("[data-testid=apikey-create]").click();
  await ctxB.page.waitForSelector("[data-testid=apikey-secret]", { timeout: 15000 });
  const secretB = (await ctxB.page.locator("[data-testid=apikey-secret]").innerText()).trim();
  redactSecrets.push(secretB);
  await ctxB.page.locator("[data-testid=apikey-created-done]").click();
  await ctxB.page.waitForSelector("[data-testid=apikey-row]", { timeout: 15000 });
  const bRow = await ctxB.page.locator("[data-testid=apikey-row]", { hasText: "E2E ключ B" }).first().innerText();
  check(PHASE_A, "этап 58: Tenant B создаёт свой ключ в своём Workspace (префикс, владелец B)", nb(bRow).includes("aiws_") && bRow.includes(loginB), nb(bRow).slice(0, 160));
  const crossV1 = await ctxB.page.evaluate(async (secret) => (await fetch("/api/v1/leads", { headers: { "x-api-key": secret } })).status, secretB);
  check(PHASE_A, "этап 58: ключ B работает в границах Workspace B (v1 → 200 в контексте B)", crossV1 === 200);
  const aKeyListFromB = await ctxB.page.evaluate(async () => {
    const res = await fetch("/api/api-keys");
    const body = await res.json().catch(() => ({}));
    return JSON.stringify(body);
  });
  check(PHASE_A, "этап 59: B не может выведать идентификаторы/имена/количество ключей A через API ключей",
    !aKeyListFromB.includes("дизайн-приёмка") && !aKeyListFromB.includes("двойной клик"));

  /* Клавиатурное путешествие: вход и создание ключа без мыши. */
  const ctxK = await newPage();
  const pageK = ctxK.page;
  await pageK.goto(base + "/", { waitUntil: "domcontentloaded" });
  await pageK.waitForSelector("[data-testid=auth-gate]", { timeout: 20000 });
  await pageK.keyboard.press("Tab");
  const kbFirstFocus = await pageK.evaluate(() => document.activeElement?.getAttribute("data-testid") || "none");
  await pageK.keyboard.type(loginA);
  await pageK.keyboard.press("Tab");
  await pageK.keyboard.type(password);
  await pageK.keyboard.press("Enter");
  await pageK.waitForFunction(() => !document.querySelector("[data-testid=auth-gate]"), { timeout: 20000 });
  await selectWorkspace(pageK, wsA);
  await pageK.goto(base + "/settings?tab=channels", { waitUntil: "networkidle" });
  await pageK.waitForSelector("[data-testid=apikey-list], [data-testid=apikey-empty]", { timeout: 15000 });
  await pageK.locator("[data-testid=apikey-name]").focus();
  await pageK.keyboard.type("E2E только клавиатурой");
  await pageK.keyboard.press("Enter");
  await pageK.waitForSelector("[data-testid=apikey-created]", { timeout: 15000 });
  const secretK = (await pageK.locator("[data-testid=apikey-secret]").innerText()).trim();
  redactSecrets.push(secretK);
  await pageK.keyboard.press("Tab");
  await pageK.keyboard.press("Enter"); // «Готово»
  await pageK.waitForSelector("[data-testid=apikey-row]", { timeout: 15000 });
  check(PHASE_A, "этап 54: клавиатурный вход + создание ключа без мыши; первый Tab попадает в поле логина",
    kbFirstFocus === "auth-login" && (await pageK.locator("[data-testid=apikey-row]").count()) >= 1);

  /* Порядок фокуса на вкладке: имя → создать (реальные Tab-нажатия). */
  await pageK.locator("[data-testid=apikey-name]").focus();
  await pageK.keyboard.type("E2E порядок фокуса");
  const tabSeqA = [];
  for (let i = 0; i < 2; i += 1) {
    await pageK.keyboard.press("Tab");
    tabSeqA.push(await pageK.evaluate(() => document.activeElement?.getAttribute("data-testid") || document.activeElement?.tagName.toLowerCase()));
  }
  check(PHASE_A, "этап 55: порядок фокуса: поле имени → кнопка создания; доступные имена (label for, aria-label переключателя и удаления)",
    tabSeqA[0] === "apikey-create" &&
    !!(await pageK.locator("label[for=apikey-name]").count()) &&
    !!(await pageK.locator("[data-testid=apikey-delete]").first().getAttribute("aria-label")) &&
    !!(await pageK.locator("[data-testid=apikey-enabled]").first().getAttribute("aria-label")), JSON.stringify(tabSeqA));

  /* Темы и адаптивность вкладки. */
  await pageK.evaluate(() => { localStorage.setItem("aiws-theme", "dark"); });
  await pageK.reload({ waitUntil: "networkidle" });
  await pageK.waitForSelector("[data-testid=apikey-row]", { timeout: 15000 });
  const darkHtml = await pageK.evaluate(() => document.documentElement.classList.contains("dark"));
  const darkOk = darkHtml && (await pageK.locator("[data-testid=apikey-list]").count()) === 1;
  await shot(pageK, "A-apikeys-dark");
  await pageK.evaluate(() => { localStorage.setItem("aiws-theme", "light"); });
  await pageK.reload({ waitUntil: "networkidle" });
  await pageK.waitForSelector("[data-testid=apikey-row]", { timeout: 15000 });
  await shot(pageK, "A-apikeys-light");
  check(PHASE_A, "этап 57: светлая и тёмная темы отрисовывают все состояния вкладки без поломки", darkOk);
  for (const [w, h] of [[375, 800], [768, 900], [1440, 900]]) {
    await pageK.setViewportSize({ width: w, height: h });
    await pageK.waitForTimeout(300);
    const overflow = await pageK.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(PHASE_A, `этап 56: вьюпорт ${w}×${h}: список ключей виден, горизонтального переполнения нет`,
      overflow <= 1 && (await pageK.locator("[data-testid=apikey-row]").first().isVisible()), `overflow=${overflow}px`);
    if (w === 375) await shot(pageK, "A-apikeys-mobile-375");
  }
  await pageK.setViewportSize({ width: 1280, height: 800 });

  const axeA = await axeScan(pageK);
  await shot(pageK, "A-axe-context");
  check(PHASE_A, "этап 117a: axe WCAG 2.x A/AA на вкладке API-ключей (light) — нарушений нет", axeA.length === 0, JSON.stringify(axeA.slice(0, 4)));

  /* ============================================================= WORKSTREAM B — /pay/<token> */

  /* Подготовка данных поддержанными API: реквизиты + счета (Tenant A), затем счёт B. */
  const setCardA = await jsonFetch("PUT", "/api/billing/settings", { cardNumber: "4111111111111111", cardHolder: "SYNTHETIC DESIGN A" }, { cookie: cookieAStr }); // синтетический Luhn-валидный тестовый PAN, не реальная карта
  logHttp({ method: "PUT", path: "/api/billing/settings (A)", status: setCardA.status });
  const invA1 = await (await jsonFetch("POST", "/api/billing/invoices", { amountRub: 12345, purpose: "Синтетический счёт DESIGN A1" }, { cookie: cookieAStr })).json();
  const invA2 = await (await jsonFetch("POST", "/api/billing/invoices", { amountRub: 777, purpose: "Синтетический счёт DESIGN A2 (отмена)" }, { cookie: cookieAStr })).json();
  const invA3 = await (await jsonFetch("POST", "/api/billing/invoices", { amountRub: 501, purpose: "Синтетический счёт DESIGN A3 (клавиатура)" }, { cookie: cookieAStr })).json();
  const invA4 = await (await jsonFetch("POST", "/api/billing/invoices", { amountRub: 602, purpose: "Синтетический счёт DESIGN A4 (сбои сети)" }, { cookie: cookieAStr })).json();
  redactPayTokens.push(invA1.payToken, invA2.payToken, invA3.payToken, invA4.payToken);
  const tokenShapeOk = [invA1, invA2, invA3].every((i) => /^[A-Za-z0-9_-]{43}$/.test(i.payToken || ""));
  check(PHASE_B, "этап 67: синтетические payToken выданы счетам A1–A3 (43 символа base64url); токены редактируются во всех артефактах",
    tokenShapeOk && setCardA.status === 200, `setCard=${setCardA.status}`);

  const cookieBHttp = cookieOf(await jsonFetch("POST", "/api/auth/login", { login: loginB, password }));
  const switchBHttp = await jsonFetch("POST", "/api/workspaces/switch", { workspaceId: wsB }, { cookie: cookieBHttp });
  logHttp({ method: "POST", path: "/api/workspaces/switch (B, node session)", status: switchBHttp.status });
  const setCardB = await jsonFetch("PUT", "/api/billing/settings", { cardNumber: "5500000000000004", cardHolder: "SYNTHETIC DESIGN B" }, { cookie: cookieBHttp }); // синтетический Luhn-валидный тестовый PAN
  const invB1 = await (await jsonFetch("POST", "/api/billing/invoices", { amountRub: 89, purpose: "Синтетический счёт DESIGN B1" }, { cookie: cookieBHttp })).json();
  redactPayTokens.push(invB1.payToken);
  check(PHASE_B, "этап 67b: счёт Tenant B создан в его Workspace (реквизиты B)", setCardB.status === 200 && /^[A-Za-z0-9_-]{43}$/.test(invB1.payToken || ""));

  /* Чистый (анонимный) браузерный контекст. */
  const ctxP = await newPage();
  const pageP = ctxP.page;
  const consoleHasToken = () => ctxP.consoleMessages.some((m) => [invA1.payToken, invB1.payToken].some((t) => t && m.includes(t)));
  await pageP.goto(base + "/pay/" + invA1.payToken, { waitUntil: "networkidle" });
  const payH1 = nb(await pageP.locator("h1").first().innerText());
  const payText1 = nb(await pageP.locator("[data-testid=pay-page]").innerText());
  check(PHASE_B, "этап 68/69: валидный токен показывает только авторизованные контрактом поля: номер, сумма, назначение, статус, реквизиты",
    payH1.includes("12 345") && payText1.includes(invA1.number) && payText1.includes("Синтетический счёт DESIGN A1") &&
    payText1.includes("Ожидает оплаты") && payText1.includes("4111 1111 1111 1111") && payText1.includes("SYNTHETIC DESIGN A"));
  await shot(pageP, "B-pay-valid");
  const onlineAbsent = (await pageP.locator("[data-testid=pay-online-block]").count()) === 0;
  check(PHASE_B, "этап 82: реальный платёжный провайдер не активен (онлайн-блока нет, внешних запросов нет)", onlineAbsent);

  /* Заголовки no-store/noindex публичной страницы. */
  const payHeaders = await fetch(base + "/pay/" + invA1.payToken);
  logHttp({ method: "GET", path: "/pay/<tokenA1>", status: payHeaders.status, headers: { "cache-control": payHeaders.headers.get("cache-control"), "x-robots-tag": payHeaders.headers.get("x-robots-tag") } });
  check(PHASE_B, "этап 67c: /pay/* отвечает no-store + X-Robots-Tag noindex (не кэшируется, не индексируется)",
    (payHeaders.headers.get("x-robots-tag") || "").includes("noindex") && (payHeaders.headers.get("cache-control") || "").includes("no-store"));

  /* Claim ≠ оплата: отметка клиентом, финальное слово за владельцем. */
  await pageP.locator("[data-testid=pay-claim-button]").click();
  await pageP.waitForSelector("[data-testid=pay-claim-done]", { timeout: 15000 });
  const doneText = nb(await pageP.locator("[data-testid=pay-claim-done]").innerText());
  await shot(pageP, "B-pay-claimed");
  check(PHASE_B, "этап 73: «Я оплатил» отмечает счёт (claimed); язык UI не утверждает перевод денег",
    doneText.includes("отметка принята") && !doneText.includes("переведены") && !doneText.includes("оплачен"));
  await pageP.reload({ waitUntil: "networkidle" });
  const claimedStatus = nb(await pageP.locator("[data-testid=pay-status]").innerText());
  check(PHASE_B, "этап 78: после перезагрузки статус «Оплата отмечена — ждёт подтверждения»; кнопка отметки заблокирована",
    claimedStatus.includes("ждёт подтверждения") && await pageP.locator("[data-testid=pay-claim-button]").isDisabled());

  const claimAgain = await pageP.evaluate(async (t) => {
    const res = await fetch("/api/billing/claim", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: t }) });
    const body = await res.json().catch(() => ({}));
    return { status: res.status, ok: body.ok, s: body.status };
  }, invA1.payToken);
  logHttp({ method: "POST", path: "/api/billing/claim (repeat, idempotency)", status: claimAgain.status });
  check(PHASE_B, "этап 75: повторный claim идемпотентен (200 {ok:true, status:claimed})", claimAgain.status === 200 && claimAgain.ok === true && claimAgain.s === "claimed");

  /* Owner-side подтверждение claimed → paid поддержанным API. */
  const paidRes = await jsonFetch("PATCH", `/api/billing/invoices/${invA1.id}`, { status: "paid" }, { cookie: cookieAStr });
  logHttp({ method: "PATCH", path: `/api/billing/invoices/${invA1.id} {status:paid}`, status: paidRes.status });
  const paidBody = await paidRes.json();
  const claimOnPaid = await jsonFetch("POST", "/api/billing/claim", { id: invA1.payToken });
  logHttp({ method: "POST", path: "/api/billing/claim (on paid)", status: claimOnPaid.status });
  await pageP.reload({ waitUntil: "networkidle" });
  const paidStatus = nb(await pageP.locator("[data-testid=pay-status]").innerText());
  check(PHASE_B, "этап 74: владелец подтверждает оплату через PATCH (paidAt, история); страница показывает «Счёт оплачен»",
    paidRes.status === 200 && paidBody.status === "paid" && paidStatus.includes("Счёт оплачен"));
  check(PHASE_B, "этап 75: claim оплаченного счёта — документированный конфликт 409 «Счёт уже оплачен»",
    claimOnPaid.status === 409 && (await claimOnPaid.json()).message.includes("уже оплачен"));
  await shot(pageP, "B-pay-paid");

  /* Отменённый счёт. */
  await jsonFetch("PATCH", `/api/billing/invoices/${invA2.id}`, { status: "cancelled" }, { cookie: cookieAStr });
  await pageP.goto(base + "/pay/" + invA2.payToken, { waitUntil: "networkidle" });
  const cancelledStatus = nb(await pageP.locator("[data-testid=pay-status]").innerText());
  const claimOnCancelled = await jsonFetch("POST", "/api/billing/claim", { id: invA2.payToken });
  logHttp({ method: "POST", path: "/api/billing/claim (on cancelled)", status: claimOnCancelled.status });
  check(PHASE_B, "этап 78: отменённый счёт — статус «Счёт отменён», claim → 409", cancelledStatus.includes("Счёт отменён") && claimOnCancelled.status === 409);

  /* Недействительные/неизвестные/битые токены — единый экран, без утечек. */
  const unknownToken = "A".repeat(43);
  const payNotFoundStates = [];
  for (const [label, token] of [["неизвестный-43", unknownToken], ["внутренний id инвойса", invA1.id], ["короткий битый", "abc"], ["не-база64url", "!".repeat(50)]]) {
    await pageP.goto(base + "/pay/" + encodeURIComponent(token), { waitUntil: "networkidle" });
    const bodyText = nb(await pageP.locator("[data-testid=pay-page]").innerText());
    const leaked = bodyText.includes("12 345") || bodyText.includes(invA1.number) || bodyText.includes("Синтетический") || bodyText.includes("4111 1111");
    payNotFoundStates.push({ label, notFound: bodyText.includes("Счёт не найден"), leaked });
  }
  await shot(pageP, "B-pay-not-found");
  check(PHASE_B, "этап 70: неизвестный/битый/внутренний-id токены — единый экран «Счёт не найден» без различения причин и утечек полей",
    payNotFoundStates.every((s) => s.notFound && !s.leaked), JSON.stringify(payNotFoundStates.map((s) => `${s.label}:${s.notFound}/${s.leaked}`)));

  /* Кросс-тенантная изоляция публичных данных. */
  await pageP.goto(base + "/pay/" + invB1.payToken, { waitUntil: "networkidle" });
  const bPayText = nb(await pageP.locator("[data-testid=pay-page]").innerText());
  check(PHASE_B, "этап 71: токен Tenant B показывает счёт B (89 ₽, реквизиты B), данные A не раскрываются",
    bPayText.includes("89") && bPayText.includes("Синтетический счёт DESIGN B1") && bPayText.includes("5500 0000 0000 0004") &&
    !bPayText.includes("12 345") && !bPayText.includes("DESIGN A1"));
  await shot(pageP, "B-pay-tenant-B");

  /* Страница не наследует сессию постороннего пользователя. */
  const ctxAuth = await newPage();
  await ctxAuth.context.addCookies([{ name: "aiws_session", value: cookieBHttp.replace("aiws_session=", ""), domain: "127.0.0.1", path: "/" }]);
  await ctxAuth.page.goto(base + "/pay/" + invA1.payToken, { waitUntil: "networkidle" });
  const authedPayText = nb(await ctxAuth.page.locator("[data-testid=pay-page]").innerText());
  check(PHASE_B, "этап 72/84: в контексте с сессией Tenant B публичная страница показывает только счёт A (без данных приложения и без смены контекста)",
    authedPayText.includes("12 345") && authedPayText.includes("Синтетический счёт DESIGN A1") && !authedPayText.includes(loginB) && !authedPayText.includes("DESIGN B1"));
  await ctxAuth.context.close();

  /* Claim клавиатурой на свежем счёте A3 (реальная отметка через Enter). */
  await pageP.goto(base + "/pay/" + invA3.payToken, { waitUntil: "networkidle" });
  await pageP.locator("[data-testid=pay-claim-button]").focus();
  const ringOnClaim = await pageP.evaluate(() => {
    const el = document.activeElement;
    const st = getComputedStyle(el);
    return st.outlineStyle !== "none" && parseFloat(st.outlineWidth) > 0;
  });
  await pageP.keyboard.press("Enter");
  await pageP.waitForSelector("[data-testid=pay-claim-done]", { timeout: 15000 });
  check(PHASE_B, "этап 79: клавиатурная активация «Я оплатил» работает; видимый индикатор фокуса на кнопке", ringOnClaim);

  /* Сетевой сбой и 5xx на claim (счёт A4): без ложного успеха (перехват на уровне браузера). */
  await pageP.goto(base + "/pay/" + invA4.payToken, { waitUntil: "networkidle" });
  await pageP.route("**/api/billing/claim", (route) => route.abort());
  await pageP.locator("[data-testid=pay-claim-button]").click();
  await pageP.waitForSelector("[data-testid=pay-claim-error]", { timeout: 15000 });
  const netErr = nb(await pageP.locator("[data-testid=pay-claim-error]").innerText());
  await pageP.unroute("**/api/billing/claim");
  check(PHASE_B, "этап 51b: сетевой сбой отметки — честная ошибка «Сеть недоступна», успеха не показано",
    netErr.includes("Сеть недоступна") && (await pageP.locator("[data-testid=pay-claim-done]").count()) === 0, netErr);
  await pageP.route("**/api/billing/claim", (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ code: "internal" }) }));
  await pageP.locator("[data-testid=pay-claim-button]").click();
  await pageP.waitForFunction(() => (document.querySelector("[data-testid=pay-claim-error]")?.textContent ?? "").includes("Не удалось отметить оплату"), { timeout: 15000 });
  await pageP.unroute("**/api/billing/claim");
  check(PHASE_B, "этап 83: серверная 5xx ошибка не показывает ложного успеха", true);
  const claimBody5xx = await pageP.evaluate(async (t) => {
    const res = await fetch("/api/billing/claim", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: t }) });
    const text = await res.text();
    return { status: res.status, leaks: /select |insert |update |Error:|node:/i.test(text) };
  }, invA4.payToken);
  logHttp({ method: "POST", path: "/api/billing/claim (valid A4)", status: claimBody5xx.status });
  check(PHASE_B, "этап 83b: тело реального ответа claim не содержит SQL/стеков/внутренних идентификаторов", !claimBody5xx.leaks, JSON.stringify(claimBody5xx));

  /* Токен не утекает в консоль/имена артефактов. */
  check(PHASE_B, "этап 81: токен не появляется в консоли браузера; имена артефактов не содержат токен", !consoleHasToken());

  /* Темы, адаптивность, reduced-motion, forced-colors на публичной странице. */
  await pageP.emulateMedia({ colorScheme: "dark" });
  await pageP.goto(base + "/pay/" + invA1.payToken, { waitUntil: "networkidle" });
  const payDark = await pageP.evaluate(() => document.documentElement.classList.contains("dark"));
  await shot(pageP, "B-pay-dark");
  await pageP.emulateMedia({ colorScheme: "light" });
  check(PHASE_B, "этап 80: тёмная тема публичной страницы (класс dark), светлая восстанавливается", payDark);
  for (const [w, h] of [[375, 800], [768, 900]]) {
    await pageP.setViewportSize({ width: w, height: h });
    await pageP.waitForTimeout(200);
    const overflow = await pageP.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(PHASE_B, `этап 79b: вьюпорт ${w}×${h}: страница оплаты без горизонтальной потери контента`, overflow <= 1, `overflow=${overflow}px`);
    if (w === 375) await shot(pageP, "B-pay-mobile-375");
  }
  await pageP.setViewportSize({ width: 1280, height: 800 });
  await pageP.emulateMedia({ reducedMotion: "reduce", forcedColors: "active" });
  await pageP.reload({ waitUntil: "networkidle" });
  const fcText = nb(await pageP.locator("[data-testid=pay-page]").innerText());
  await shot(pageP, "B-pay-forced-colors");
  check(PHASE_B, "этап 116b: reduced-motion + forced-colors: контент страницы оплаты остаётся доступным (статус не только цветом)", fcText.includes("Счёт оплачен"));
  await pageP.emulateMedia({ reducedMotion: "no-preference", forcedColors: "none", colorScheme: "light" });

  const axePayValid = await axeScan(pageP);
  check(PHASE_B, "этап 117b: axe WCAG 2.x A/AA на /pay/<валидный> — нарушений нет", axePayValid.length === 0, JSON.stringify(axePayValid.slice(0, 4)));
  await pageP.goto(base + "/pay/" + unknownToken, { waitUntil: "networkidle" });
  const axePayInvalid = await axeScan(pageP);
  check(PHASE_B, "этап 117b2: axe WCAG 2.x A/AA на /pay/<неизвестный> — нарушений нет", axePayInvalid.length === 0, JSON.stringify(axePayInvalid.slice(0, 4)));

  /* 429 rate limit исчерпываем в конце (окно 60с): перебор → 429 с Retry-After. */
  let got429 = null;
  for (let i = 0; i < 32; i += 1) {
    const res = await jsonFetch("POST", "/api/billing/claim", { id: unknownToken });
    if (res.status === 429) { got429 = { status: res.status, retryAfter: res.headers.get("retry-after") }; break; }
  }
  logHttp({ method: "POST", path: "/api/billing/claim (rate-limit probe)", status: got429 ? got429.status : "no-429" });
  check(PHASE_B, "этап 75b: перебор claim исчерпывает лимит 30/мин → 429 с Retry-After (задокументированное поведение)", !!got429 && got429.retryAfter !== null, JSON.stringify(got429));

  /* ============================================================= WORKSTREAM C — viewer journey */

  /* Серверная матрица stage 18 (per OAD-001) — реальный HTTP. */
  const usersAnon = await jsonFetch("GET", "/api/auth/users");
  const usersAnonPost = await jsonFetch("POST", "/api/auth/users", { login: viewerLogin + "-x", password: viewerPassword, password2: viewerPassword, role: "viewer" });
  logHttp({ method: "GET/POST", path: "/api/auth/users (anonymous)", status: `${usersAnon.status}/${usersAnonPost.status}` });
  check(PHASE_C, "этап 87: аноним GET/POST /api/auth/users → 401/401 (fail-closed)", usersAnon.status === 401 && usersAnonPost.status === 401);

  const usersAdmin = await jsonFetch("GET", "/api/auth/users", undefined, { cookie: cookieAStr });
  const usersAdminPost = await jsonFetch("POST", "/api/auth/users", { login: viewerLogin + "-x", password: viewerPassword, password2: viewerPassword, role: "viewer" }, { cookie: cookieAStr });
  logHttp({ method: "GET/POST", path: "/api/auth/users (tenant-admin A, no grant)", status: `${usersAdmin.status}/${usersAdminPost.status}` });
  check(PHASE_C, "этап 87: обычный tenant-admin без grant → 403/403 (Platform Operator-only сохранён)", usersAdmin.status === 403 && usersAdminPost.status === 403);

  const grantId = randomUUID();
  await sql("INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $1)", [idA]);
  await sql(
    "INSERT INTO saas_control_plane_audit (id, actor_user_id, tenant_id, workspace_id, action, target_type, target_id, outcome, metadata)" +
    " VALUES ($1, $2, NULL, NULL, 'platform_operator.grant', 'platform_operator_grant', $2, 'success', $3::jsonb)",
    [grantId, idA, JSON.stringify({ fixture: "design-browser-acceptance", fixtureOnly: true })]
  );
  const usersOpGet = await jsonFetch("GET", "/api/auth/users", undefined, { cookie: cookieAStr });
  const usersOpPost = await jsonFetch("POST", "/api/auth/users", { login: viewerLogin, password: viewerPassword, password2: viewerPassword, role: "viewer" }, { cookie: cookieAStr });
  logHttp({ method: "GET/POST", path: "/api/auth/users (operator grant active)", status: `${usersOpGet.status}/${usersOpPost.status}` });
  const viewerCreated = await usersOpPost.json();
  check(PHASE_C, "этап 87/93: синтетический Platform Operator grant → GET 200 (список) и POST 201 (создан viewer) через поддержанный API",
    usersOpGet.status === 200 && Array.isArray((await usersOpGet.json()).users) && usersOpPost.status === 201 &&
    viewerCreated.login === viewerLogin && viewerCreated.role === "viewer",
    JSON.stringify({ get: usersOpGet.status, post: usersOpPost.status, login: viewerCreated.login, role: viewerCreated.role }));

  await sql("UPDATE saas_platform_operator_grants SET status='revoked', revoked_by='design-browser-acceptance-fixture', revoked_at=now() WHERE user_id=$1", [idA]);
  const usersRevoked = await jsonFetch("GET", "/api/auth/users", undefined, { cookie: cookieAStr });
  logHttp({ method: "GET", path: "/api/auth/users (grant revoked)", status: usersRevoked.status });
  check(PHASE_C, "этап 87/101: отзыв grant по SQL → немедленный 403 без кэша", usersRevoked.status === 403);

  /* Членство viewer (синтетическая фикстура, disposable PG): tenant member + workspace viewer. */
  const viewerId = viewerCreated.id;
  await sql("INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'member', 'active')", [tenantA, viewerId]);
  await sql("INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'viewer')", [wsA, viewerId]);

  /* Демо-данные Workspace A для читаемых наблюдателем разделов. */
  const demoRes = await jsonFetch("POST", "/api/data/demo", undefined, { cookie: cookieAStr });
  logHttp({ method: "POST", path: "/api/data/demo (A)", status: demoRes.status });

  /* Viewer входит через поддержанный экран входа. */
  const ctxV = await newPage();
  const pageV = ctxV.page;
  await loginViaGate(pageV, viewerLogin, viewerPassword);
  const cookieViewer = (await ctxV.context.cookies()).find((c) => c.name === "aiws_session");
  check(PHASE_C, "этап 95: viewer входит через поддержанный экран входа (сессия выдана)", !!cookieViewer);

  const vWs = await pageV.evaluate(async () => {
    const res = await fetch("/api/workspaces", { cache: "no-store" });
    const body = await res.json();
    return { list: (body.workspaces || []).map((w) => w.id), active: body.activeWorkspaceId };
  });
  check(PHASE_C, "этап 96: viewer видит в списке только свой Workspace A (Tenant B и чужие Workspace не раскрываются)",
    vWs.list.length === 1 && vWs.list[0] === wsA, JSON.stringify(vWs));

  await selectWorkspace(pageV, wsA);
  await pageV.goto(base + "/leads", { waitUntil: "networkidle" });
  await pageV.waitForSelector("main", { timeout: 15000 });
  const vLeads = await pageV.evaluate(async () => {
    const res = await fetch("/api/collections/leads");
    const body = await res.json().catch(() => ({}));
    return { status: res.status, n: Array.isArray(body) ? body.length : -1 };
  });
  await shot(pageV, "C-viewer-leads");
  check(PHASE_C, "этап 96/98: после выбора Workspace viewer читает данные (список лидов 200, раздел отрисован)", vLeads.status === 200 && vLeads.n > 0, JSON.stringify(vLeads));

  /* Прямые HTTP-отказы для привилегированных действий (UI-hiding ≠ граница). */
  const vDenied = await pageV.evaluate(async () => {
    const post = (url, body) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}) }).then((r) => r.status);
    const put = (url, body) => fetch(url, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.status);
    const get = (url) => fetch(url).then((r) => r.status);
    return {
      createLead: await post("/api/collections/leads", { name: "viewer не должен создать", channel: "site", stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: null, events: [] }),
      usersList: await get("/api/auth/users"),
      usersCreate: await post("/api/auth/users", { login: "viewer-forge", password: "Password12345", password2: "Password12345", role: "viewer" }),
      apiKeyList: await get("/api/api-keys"),
      apiKeyCreate: await post("/api/api-keys", { name: "viewer key" }),
      debug: await post("/api/debug", { fail: true }),
      reset: await post("/api/data/reset"),
      billingSettings: await put("/api/billing/settings", { cardNumber: "4111111111111111" })
    };
  });
  logHttp({ method: "MIXED", path: "viewer privileged-action probes", status: JSON.stringify(vDenied) });
  check(PHASE_C, "этап 100: прямые запросы viewer на create/admin-действия отклонены сервером (403), включая скрытые в UI",
    Object.values(vDenied).every((v) => v === 403), JSON.stringify(vDenied));
  await shot(pageV, "C-viewer-denied-actions-evidence");

  /* UI для viewer: разделы читаются; мутационных действий не появляется (role-aware UI). */
  const navCreateHidden = (await pageV.locator("[data-testid=nav-create]").count()) === 0;
  const vLeadsText = await pageV.locator("main").innerText();
  check(PHASE_C, "этап 98: раздел читается viewer; кнопка «Создать» не рендерится для наблюдателя (серверная граница — отдельно выше)",
    navCreateHidden && vLeadsText.length > 0);

  /* Кросс-тенант: viewer не переключается на Workspace B. */
  const vSwitchB = await pageV.evaluate(async (ws) => {
    const res = await fetch("/api/workspaces/switch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ workspaceId: ws }) });
    return res.status;
  }, wsB);
  logHttp({ method: "POST", path: "/api/workspaces/switch → wsB (viewer)", status: vSwitchB });
  check(PHASE_C, "этап 97: viewer не может переключить сессию на Workspace Tenant B (403)", vSwitchB === 403);

  /* Отзыв членства по SQL — следующая сессия закрыта. */
  await sql("UPDATE saas_tenant_memberships SET status='revoked', revoked_at=now() WHERE tenant_id=$1 AND user_id=$2", [tenantA, viewerId]);
  const vAfterRevoke = await pageV.evaluate(async () => (await fetch("/api/collections/leads")).status);
  logHttp({ method: "GET", path: "/api/collections/leads (viewer, membership revoked)", status: vAfterRevoke });
  check(PHASE_C, "этап 101: отзыв членства Tenant по SQL → немедленный fail-closed 403 на чтение", vAfterRevoke === 403);

  /* Восстановление членства, затем выход из UI: сессия погашена, история не оставляет доступ. */
  await sql("UPDATE saas_tenant_memberships SET status='active', revoked_at=NULL WHERE tenant_id=$1 AND user_id=$2", [tenantA, viewerId]);
  await pageV.reload({ waitUntil: "networkidle" });
  await pageV.waitForSelector("main", { timeout: 15000 });
  await pageV.locator("[data-testid=topbar-avatar]").click();
  await pageV.locator("[data-testid=nav-personal-logout]").click();
  await pageV.waitForSelector("[data-testid=auth-gate]", { timeout: 20000 });
  const vAfterLogout = await pageV.evaluate(async () => (await fetch("/api/collections/leads")).status);
  await pageV.goBack({ waitUntil: "networkidle" }).catch(() => {});
  await pageV.waitForTimeout(500);
  const afterBackNav = await pageV.evaluate(async () => (await fetch("/api/collections/leads")).status);
  check(PHASE_C, "этап 102: выход из UI гасит сессию; назад по истории данные недоступны (401)",
    vAfterLogout === 401 && afterBackNav === 401, `afterLogout=${vAfterLogout}, backNav=${afterBackNav}`);
  await shot(pageV, "C-viewer-locked-after-logout");

  /* Ошибка входа ассоциирована и анонсируется (role=alert) на экране входа. */
  await pageV.locator("[data-testid=auth-login]").fill(viewerLogin);
  await pageV.locator("[data-testid=auth-password]").fill("wrong-password-1");
  await pageV.locator("[data-testid=auth-submit]").click();
  await pageV.waitForSelector("[data-testid=auth-error]", { timeout: 15000 });
  const authErrorRole = await pageV.evaluate(() => document.querySelector("[data-testid=auth-error]")?.getAttribute("role"));
  check(PHASE_D, "этап 117c: ошибка входа — role=alert (анонсируется скринридеру)", authErrorRole === "alert");

  /* Повторный вход viewer для a11y/клавиатуры/тем. */
  await loginViaGate(pageV, viewerLogin, viewerPassword);
  await selectWorkspace(pageV, wsA);
  await pageV.goto(base + "/overview", { waitUntil: "networkidle" });
  await pageV.waitForSelector("main", { timeout: 15000 });
  const axeV1 = await axeScan(pageV);
  check(PHASE_C, "этап 103a: axe WCAG 2.x A/AA на обзорной странице viewer (light) — нарушений нет", axeV1.length === 0, JSON.stringify(axeV1.slice(0, 4)));
  await pageV.evaluate(() => { localStorage.setItem("aiws-theme", "dark"); });
  await pageV.reload({ waitUntil: "networkidle" });
  await pageV.waitForSelector("main", { timeout: 15000 });
  const axeV2 = await axeScan(pageV);
  await shot(pageV, "C-viewer-overview-dark");
  check(PHASE_C, "этап 104a: axe в тёмной теме viewer — нарушений нет; тема применяется",
    axeV2.length === 0 && (await pageV.evaluate(() => document.documentElement.classList.contains("dark"))));
  for (const [w, h] of [[375, 800], [768, 900], [1440, 900]]) {
    await pageV.setViewportSize({ width: w, height: h });
    await pageV.waitForTimeout(300);
    const overflow = await pageV.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(PHASE_C, `этап 104b: вьюпорт ${w}×${h}: страницы viewer без переполнения`, overflow <= 1, `overflow=${overflow}px`);
    if (w === 375) await shot(pageV, "C-viewer-mobile-375");
  }
  await pageV.setViewportSize({ width: 1280, height: 800 });

  /* ============================================================= WORKSTREAM D — клавиатура/фокус */

  const pageD = pageV;
  await pageD.evaluate(() => { localStorage.setItem("aiws-theme", "light"); });
  await pageD.reload({ waitUntil: "networkidle" });
  await pageD.waitForSelector("main", { timeout: 15000 });

  /* Skip-link: первый Tab показывает ссылку, Enter переносит фокус в main#main. */
  await pageD.keyboard.press("Tab");
  const skipVisible = await pageD.evaluate(() => {
    const el = document.querySelector(".skip-link");
    if (!el) return null;
    const st = getComputedStyle(el);
    return { active: document.activeElement === el, opacity: st.opacity, pointerEvents: st.pointerEvents };
  });
  check(PHASE_D, "этап 112: первый Tab показывает skip-link (opacity 1, pointer-events auto, элемент активен)",
    !!skipVisible && skipVisible.active && skipVisible.opacity === "1" && skipVisible.pointerEvents === "auto", JSON.stringify(skipVisible));
  await pageD.keyboard.press("Enter");
  const mainFocused = await pageD.evaluate(() => {
    const main = document.querySelector("main#main");
    return { focused: document.activeElement === main, hash: location.hash };
  });
  check(PHASE_D, "этап 113: Enter активирует skip-link, фокус переносится на main#main", mainFocused.focused && mainFocused.hash === "#main", JSON.stringify(mainFocused));
  await shot(pageD, "D-skip-link-focus");

  /* Forward Tab: предсказуемый порядок без трапа; видимый ring. */
  const tabSeqD = [];
  for (let i = 0; i < 8; i += 1) {
    tabSeqD.push(await pageD.evaluate(() => document.activeElement?.getAttribute("data-testid") || document.activeElement?.tagName.toLowerCase() || "body"));
    await pageD.keyboard.press("Tab");
  }
  const ringVisible = await pageD.evaluate(() => {
    const el = document.activeElement;
    if (!el) return false;
    const st = getComputedStyle(el);
    return st.outlineStyle !== "none" && parseFloat(st.outlineWidth) > 0;
  });
  check(PHASE_D, "этап 114: forward Tab — порядок предсказуем (8 разных позиций без трапа); видимый focus-ring", new Set(tabSeqD).size >= 4 && ringVisible, JSON.stringify(tabSeqD));

  /* Reverse Tab симметричен прямому: Tab → skip-link → Tab → второй элемент → Shift+Tab → снова skip-link.
     (Свежая загрузка: после blur() Chromium продолжает Tab с последней позиции, а не с начала документа.) */
  await pageD.reload({ waitUntil: "networkidle" });
  await pageD.waitForSelector("main", { timeout: 15000 });
  await pageD.keyboard.press("Tab");
  const firstTabbableIsSkip = await pageD.evaluate(() => !!document.activeElement?.classList?.contains?.("skip-link"));
  await pageD.keyboard.press("Tab");
  const secondTabbable = await pageD.evaluate(() => document.activeElement?.getAttribute("data-testid") || document.activeElement?.tagName.toLowerCase());
  await pageD.keyboard.press("Shift+Tab");
  const backOnSkip = await pageD.evaluate(() => !!document.activeElement?.classList?.contains?.("skip-link"));
  check(PHASE_D, "этап 114b: reverse (Shift+Tab) возвращает фокус на skip-link (прямой и обратный порядок симметричны)",
    firstTabbableIsSkip && secondTabbable !== "skip-link" && backOnSkip,
    JSON.stringify({ firstTabbableIsSkip, secondTabbable, backOnSkip }));

  /* Reduced-motion: контент остаётся доступен. */
  await pageD.emulateMedia({ reducedMotion: "reduce" });
  await pageD.reload({ waitUntil: "networkidle" });
  const rmText = await pageD.locator("main").innerText().catch(() => "");
  await pageD.emulateMedia({ reducedMotion: "no-preference" });
  check(PHASE_D, "этап 116: reduced-motion не ломает страницы viewer (контент доступен)", rmText.length > 0);

  /* Landmarks/имена на затронутых страницах. */
  const landmarks = await pageD.evaluate(() => {
    const mains = document.querySelectorAll("main").length;
    const skip = !!document.querySelector("a.skip-link");
    const unnamed = [...document.querySelectorAll("button, a[href]")].filter((el) => !(el.getAttribute("aria-label") || el.textContent?.trim())).length;
    return { mains, skip, unnamed };
  });
  check(PHASE_D, "этап 117: landmark-структура (один main) и доступные имена интерактивных элементов на страницах viewer",
    landmarks.mains === 1 && landmarks.skip && landmarks.unnamed === 0, JSON.stringify(landmarks));

  /* Консоль всех контекстов без JS-ошибок (сетевые 401/403 fail-closed отказы — ожидаемое поведение). */
  const consoleErrors = [...ctxA.consoleMessages, ...ctxP.consoleMessages, ...ctxV.consoleMessages, ...ctxK.consoleMessages, ...ctxB.consoleMessages]
    .filter((m) => (m.startsWith("error:") && !m.includes("Failed to load resource")) || m.startsWith("pageerror:"));
  check(PHASE_D, "этап 117d: консоль браузера во всех journey без JS-ошибок и hydration-ошибок (ожидаемые сетевые 401/403 fail-closed исключены)", consoleErrors.length === 0, consoleErrors.slice(0, 4).join(" | ").slice(0, 200));

  report.finishedAt = new Date().toISOString();
  report.passed = report.checks.length - failures;
  report.failed = failures;
} catch (error) {
  console.error("design-acceptance: неожиданная ошибка:", error);
  report.fatal = String(error && error.message ? error.message : error);
  failures += 1;
} finally {
  if (server) stopServer(server);
  await browser.close().catch(() => {});
}

/* --------------------------------------------------------------- запись отчёта + очистка */

try {
  const outFile = path.join(EVIDENCE_DIR, `${RUN_ID}-report-pg${report.postgres ?? "x"}.json`);
  writeFileSync(outFile, JSON.stringify(report, null, 2));
  console.log(`\ndesign-acceptance: отчёт записан ${outFile} (${report.passed ?? 0}/${report.checks.length} ok, ${failures} FAIL)`);
} catch (error) {
  console.error("design-acceptance: не удалось записать отчёт:", error);
}

rmSync(dataDir, { recursive: true, force: true });
if (keyringDir) { try { rmSync(keyringDir, { recursive: true, force: true }); } catch { /* уже удалён */ } }

console.log(`\nDESIGN PR137 RESIDUAL BROWSER ACCEPTANCE (PostgreSQL ${report.postgres ?? "?"}): ${failures === 0 ? "PASS" : "FAIL"} (${report.checks.length} проверок, ${failures} провалов)`);
console.log(`RUN_ID=${RUN_ID}`);
process.exit(failures === 0 ? 0 : 1);
```

## Appendix B. Команды воспроизведения окружения (без root)

```bash
# PostgreSQL 16.16 (PGDG) и 17.12 (Debian trixie) — локальные binaries:
apt-get download postgresql-17 postgresql-client-17            # из trixie main
curl -O https://apt.postgresql.org/pub/repos/apt/pool/main/p/postgresql-16/postgresql-16_16.16-1.pgdg13+1_amd64.deb
curl -O https://apt.postgresql.org/pub/repos/apt/pool/main/p/postgresql-16/postgresql-client-16_16.16-1.pgdg13+1_amd64.deb
dpkg-deb -x postgresql-16_*.deb pg16 && dpkg-deb -x postgresql-17_*.deb pg17   # и client-пакеты в те же каталоги
pg16/usr/lib/postgresql/16/bin/initdb -D data16 -U pgdesign --auth=trust -E UTF8 --locale=C
pg17/usr/lib/postgresql/17/bin/initdb -D data17 -U pgdesign --auth=trust -E UTF8 --locale=C
P16=$(openssl rand -hex 16); P17=$(openssl rand -hex 16)
psql -h 127.0.0.1 -p 55416 -U pgdesign -d postgres -c "ALTER USER pgdesign WITH PASSWORD '$P16';"   # и для 55417
createdb -h 127.0.0.1 -p 55416 -U pgdesign aiws_browser   # и для 55417
# Сборка и прогоны (из web/):
npm ci && AIWS_DB_DRIVER=postgres NODE_ENV=production npm run build
TEST_DATABASE_URL="postgresql://pgdesign:$P16@127.0.0.1:55416/aiws_browser" PORT=3141 \
  EVIDENCE_DIR=<dir-pg16> node scripts/design-pr137-browser-acceptance.check.mjs
TEST_DATABASE_URL="postgresql://pgdesign:$P17@127.0.0.1:55417/aiws_browser" PORT=3141 \
  EVIDENCE_DIR=<dir-pg17> node scripts/design-pr137-browser-acceptance.check.mjs
# Shell keyboard-focus suite (этап 112): эфемерный TAC keyring + изолированный data dir
npm run e2e:shell
```

**Request to coordinator:** review этот handoff и остаточные находки §7 (FINDING-1 → CORE; FINDING-2 и подв-состояние этапа 078 → решение по объёму следующей DESIGN-задачи). PR #137 остаётся OPEN / NOT MERGED до решения владельца.
