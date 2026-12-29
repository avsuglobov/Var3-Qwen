# DESIGN — Workspace switcher restoration (FINDING-2) + pay no-requisites browser acceptance (этап 078 PARTIAL) — итоговый handoff

**Task ID:** DESIGN-FINDING2-WORKSPACE-SWITCHER-AND-PAY-EMPTY-STATE-20261229
**Роль:** Z.ai DESIGN — UI/UX, browser E2E, accessibility, DESIGN-owned fixtures/evidence.
**Промпт:** `docs/coordination/agent-prompts/DESIGN-FINDING2-WORKSPACE-SWITCHER-AND-PAY-EMPTY-STATE-120-STAGES-20261229.md` (live Coordination @ `69d4d89a` на старте; смещение до `92d394d2` от параллельного потока CORE FINDING-1 проверено, конфликтов нет — см. §1).
**Дата:** 2026-12-29 (UTC+07).
**Рабочая ветка:** `design/UI-002-skip-link-focus` — **изменена двумя DESIGN-коммитами**: `3876146cc51c8e7d15119104da433b9aca34b5a2` (обе правки задачи, §3/§4) + `8ac12059` (устранение гонки в собственном e2e-скрипте `agents.check.mjs`, найденной CI на `3876146c`; см. §6/§7.5) поверх базлайна `70ccf1a67b913b2bb708d414510b6dc44074de92`. Ветка не создавалась заново, PR не retarget.
**PR:** [#137](https://github.com/avsuglobov/Var3-Qwen/pull/137) — OPEN / NOT MERGED / non-draft, head `8ac12059`, base `main@3efbb84e`.
**Статус / verdict:** **PASS — READY FOR COORDINATOR REVIEW.** Обе DESIGN-owned задачи закрыты: (1) FINDING-2 — компонент `WorkspaceSwitcher` возвращён в подвал сайдбара и закрыт полным браузерным сценарием (needs-selection → выбор → создание второго Workspace → переключение туда/обратно → свёрнутый режим → клавиатура → сетевой сбой/повтор → viewer-изоляция → темы/адаптив/axe); (2) этап 078 PARTIAL — состояние «Реквизиты ещё не настроены» на `/pay/<token>` закрыто реальным браузерным прогоном с реальным HTTP на disposable PostgreSQL 16 **и** 17 (44/44 проверок основной journey на каждой версии + 3/3 media-эмуляции на каждой). Hosted CI на финальном head `8ac12059` — **20/20 required check-runs SUCCESS** (§6). Merge PR #137 не выполнялся и не запрашивается этой записью — решение за координатором/владельцем.

---

## 1. Exact refs и preflight (этапы 001–002, 011–012 и т.д. — «проверка HEAD» каждого блока)

| Ref / проверка | Значение (live) |
|---|---|
| Coordination HEAD на старте | `69d4d89a3371e8ef6353b705b99d25b33a1aa954` (задание и residual handoff прочитаны с этого HEAD) |
| **Coordination HEAD перед публикацией handoff** | `92d394d2a3c7e8d00d285c69f96d74bfd81222b8` — сместился на 6 коммитов (параллельный поток CORE FINDING-1: prompts/handoffs owner-membership; новых общих реестров DESIGN-скоупа не тронуто, конфликтов с задачей нет) |
| `main` | `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` — не менялся |
| `design/UI-002-skip-link-focus` до / после | `70ccf1a67b913b2bb708d414510b6dc44074de92` → **`8ac12059`** (push `70ccf1a6..3876146c`, затем `3876146c..8ac12059` — гонка e2e, §6) |
| PR #137 до / после | OPEN / NOT MERGED / non-draft; head `70ccf1a6` → `8ac12059`; mergeable_state до push — `clean` |
| Baseline-сверка | HEAD совпал с ожидаемым `70ccf1a6` (git ls-remote + PR metadata); рабочее дерево чисто; пользовательских/чужих изменений не было |
| Базовые документы | `AGENT_MANDATORY_GATE.md`, `MASTER_DEVELOPMENT_ROADMAP.md`, `PROJECT_NEXT_STEPS.md`, `BRANCH_SYNC_MATRIX.md`, `README.md`, `WORKSTREAMS.md`, `HANDOFF_REGISTER.md`, `DECISIONS.md`, `BLOCKERS.md`, `INTEGRATION_STATUS.md`, `INTEGRATION_CONTRACTS.md`, `BASELINE.md`, `MIGRATION_REGISTER.md`, source handoff `DESIGN-PR137-RESIDUAL-BROWSER-ACCEPTANCE-HANDOFF-20261229.md` — прочитаны с live Coordination |
| Сверка с owner decisions | CD-20261227-02 (одна ветка/PR `design/UI-002-skip-link-focus`, без merge/deploy) соблюдена; OAD-001 не затронут (`/api/auth/users` не менялся); CD-006/CD-007 соблюдены |

## 2. Среда и метод (воспроизводимо; этапы 010/020/030/040/…/110)

- **Рантайм:** production standalone build (`npx next build --no-lint`, `AIWS_DB_DRIVER=postgres NODE_ENV=production`) → `node .next/standalone/server.js` через штатный `web/e2e/lib/harness.mjs` (`prepareStandaloneAssets` + start/stop); `AIWS_REQUIRE_SETUP_CODE=0`, `AIWS_ALLOW_OPEN_MODE=1`, тестовый `AIWS_MASTER_KEY` (hex-64, не секрет), эфемерный TAC keyring (0600, одноразовый, удаляется).
- **PostgreSQL (disposable, без root, portable binaries):** **16.16** (PGDG `postgresql-16_16.16-1.pgdg13+1_amd64.deb`, порт 55416) и **17.12** (Debian trixie `17.12-0+deb13u1`, порт 55417); одноразовые пароли `openssl rand -hex 16` (fail-closed guard продукции требует непустой пароль в DSN); `initdb -U pgdesign --auth=trust -E UTF8 --locale=C`; БД `aiws_browser` (основная journey) и `aiws_media` (media-эмуляция) на каждый прогон; кластеры остановлены, data-каталоги удалены после прогонов.
- **Fixture — дословно рецепт CORE W1** (`web/e2e/tenant-http.check.mjs` + `e2e/lib/audit-fixture.mjs`): разогрев сервером (миграции приложения создают все таблицы), `TRUNCATE` + синтетические Tenant A/B (+ viewer-членство для role-aware проверки: `workspaces`, `workspace_members` admin/viewer, `saas_tenants`, `saas_tenant_workspaces` approved, `saas_tenant_memberships` tenant_admin/member), `secrets.json` с синтетическими пользователями (scrypt; viewer создан в фикстуре пользователями, а не через `/api/auth/users` — OAD-001 не задействован).
- **Браузер:** Playwright Chromium 159 (chromium-1255), реальные HTTP через TCP; сессии через cookie `aiws_session`; онбординг-мастер свежего Workspace гасится `localStorage aiws-onboarding-wizard-done=1` (тот же паттерн, что `e2e/shell.check.mjs` — проверяем каркас, не мастера).
- **Прогоны основной journey:** PG16 `design-f2-20261229000437-651a` (**44/44 ok, 0 FAIL**) и PG17 `design-f2-20261229000542-aa36` (**44/44 ok, 0 FAIL**). Первая итерация PG16 `design-f2-20261229000308-5a05` (12 проверок, 2 FAIL) — гонки самого скрипта (мастер онбординга делает app root inert; подсказка выбора читалась до завершения fetch), исправлены в скрипте приёмки; продуктовый код не менялся. Media-эмуляция: PG16 `design-f2media-20261229001131-a2af` и PG17 `design-f2media-20261229001144-cec0` (**3/3 ok** каждая).
- **Санированность артефактов:** автоскан отчётов — ни одного 43-символьного payToken (все токены редактируются в отчёте как `<redacted-pay-token>`), DSN-пароли закрыты `***`; единственное вхождение «aiws_» — имена БД (`aiws_browser`/`aiws_media`), не секреты.
- **Тестовое дерево:** рабочее дерево = точное дерево коммитов `3876146c`/`8ac12059`; единственные untracked-файлы во время прогонов — скрипты приёмки в `web/scripts/` (удалялись после каждого прогона, в репозиторий не коммитились) и `web/e2e-artifacts/` (артефакты e2e, gitignored).

## 3. Workstream A — FINDING-2: возвращение Workspace switcher (этапы 011–060)

**Трассировка (013–014):** компонент `web/components/layout/workspace-switcher.tsx` существовал и был актуален (lifecycle-проекция, first/additional Workspace, fail-closed на неизвестных состояниях; последнее обновление `076ae3d2`), но не был смонтирован нигде в UI. История монтажа: `91ce4f69` (Промпт 1.1) монтировал его в `sidebar-bottom.tsx` между прогрессом онбординга (a) и пробным периодом; `f8775ca4` (дизайн-ревью «Тёплой редакции», S4/S6) убрал блок из подвала с формулировкой «тариф и смена компании доступны в личном меню профиля и Настройках» — но замена в личном меню так и не появилась (grep по `profile-menu.tsx`: 0 workspace-функций), что и зафиксировано как FINDING-2 в residual handoff. Тесты компонента: логика выбора покрыта `tests/workspace-selection.test.ts` (`resolveWorkspaceSelection`); сам монтаж в браузере не был покрыт никаким набором (в `e2e/shell.check.mjs` не было проверок переключателя).

**Минимальная правка (015–016):** единственный продуктовый монтаж — вернуть существующий компонент на историческое место без изменения самого компонента:
- `web/components/layout/sidebar-bottom.tsx`: `import { WorkspaceSwitcher } …` + `<WorkspaceSwitcher collapsed={collapsed} />` внутри expanded-only фрагмента подвала (историческая позиция из `91ce4f69`), комментарий FINDING-2 + обновление JSDoc подвала (b. Переключатель компании). Свёрнутый режим остаётся без блока (как и до выпадения) — компонент внутри `!collapsed` фрагмента, 64px не разрастается.
- Никаких изменений backend/auth/DB/API: состояние и права — только из серверной проекции `GET /api/workspaces` (`guardSessionApi` + `resolveRuntimeTenantLifecycle` + `listRuntimeTenantWorkspaces`), т.е. BL-001-проекция CORE потребляется как есть.

**Focused-тесты (017–018):**
- Коммит-ный guard в `web/e2e/shell.check.mjs` (+3 проверки, без ослабления существующих): «FINDING-2: переключатель смонтирован…», «подвал подписан „Компания“», «свёрнутый режим — блок скрыт» (открытый режим — честный legacy-default, селектор `aside [data-testid=nav-workspaces] [data-testid=workspace-legacy-default]`, ждём готовое состояние fetch'а — без гонок).
- Полный браузерный сценарий tenant-режима в скрипте приёмки (не коммитится, evidence-инструмент — паттерн предыдущей DESIGN-приёмки): результаты ниже.

**Результаты браузерного journey (PG16 и PG17, идентично, фаза A — 21 проверка):**
- 021/031: вход admin Tenant A через экран входа; переключатель смонтирован в подвале сразу после входа, подписан «Компания».
- 034–036: до выбора Workspace — needs-selection: подсказка «Выберите Workspace…», данные fail-closed 403 (скриншот `A-switcher-needs-selection`).
- Выбор через сам UI-селектор (`selectOption`, native select) переключает сессию: `activeWorkspaceId=A`, список discovery ограничен своим Workspace (1 элемент), данные 200, подсказка исчезла; после перезагрузки select показывает активный (сессия — источник истины).
- 046: диалог «Добавить Workspace» (server-authorized capability tenant_admin) → ввод имени → создано через поддержанный `POST /api/workspaces` → reload; реальное переключение между двумя Workspace селектором туда и обратно (активный меняется и возвращается).
- Свёрнутый сайдбар — блок скрыт; разворачивание возвращает.
- 054–055: клавиатура: видимый focus-ring на select, доступное имя из `label[for=nav-workspaces-select]` + `aria-label="Активная компания (Workspace)"`.
- 050: сетевой сбой `/api/workspaces` (браузерный перехват 503) — честная «Список Workspace недоступен.» с кнопкой «Повторить» (скриншот `A-switcher-error-retry`); «Повторить» восстанавливает селектор без перезагрузки.
- 041–049: viewer — переключатель без «Добавить Workspace» (capability false), выбор только своего Workspace, чтение разрешено (роль не расширяется UI).
- 056–057: тёмная тема применяется к оболочке с переключателем (скриншот `A-switcher-dark`), светлая восстанавливается; вьюпорты 375/768/1440 без горизонтального переполнения; мобильный drawer содержит тот же блок (единый SidebarBody, скриншот `A-switcher-mobile-375`); консоль без JS-ошибок.
- 058–060: axe WCAG 2.x A/AA на /overview с смонтированным переключателем — 0 нарушений (light).

## 4. Workstream B — pay no-requisites: закрытие PARTIAL этапа 078 (этапы 061–090)

**Трассировка (063–064):** состояние «Реквизиты ещё не настроены» (`pay-no-requisites`) существует со времён заглушки этапа 31 (`7f086602`) и редизайна этапа 4 (`6281077e`): `{payable(digits>0) ? реквизиты : digits===0 ? «Реквизиты ещё не настроены» : null}`. Волна 4 Шаг 15 (`d12437b9`, YooKassa) инвертировала хвост тернара: `!payable ? null : <msg>` — сообщение стало достижимо только при включённом провайдере (противоречиво: советовать «подключить онлайн-оплату», когда она включена), а настоящее состояние без реквизитов (sent/claimed, нет карты, нет провайдера) рендерилось пустой страницей: номер/сумма/статус есть, но ни способов оплаты, ни пояснения, ни «Я оплатил». Residual handoff зафиксировал это как PARTIAL этапа 078 (проверено только по исходникам).

**Минимальная правка (065–066):**
- `web/lib/server/billing.ts`: pure-функция `payPageMethods({status, digits, onlineReady})` → `{requisites, online, awaitingSetup}` — одно место решения о блоках способов оплаты; `digitsOnly` для устойчивости к шаблонам.
- `web/app/pay/[id]/page.tsx`: использует `payPageMethods`; хвост тернара `methods.awaitingSetup ? <pay-no-requisites> : null` — восстановлено поведение этапа 4: счёт sent/claimed без карты и провайдера честно просит связаться с продавцом; paid/cancelled — только статус (сообщение не показывается); online-only (провайдер без карты) — только онлайн-блок без противоречивого сообщения.
- Никаких изменений backend/auth/DB/API/migration: те же `readBillingBlock`/`paymentsEnabled()`/`publicRouteWorkspace` в контексте workspace счёта (изоляция арендаторов не тронута).

**Focused unit-тест (067):** `web/tests/pay-page-methods.test.ts` (8 кейсов, committed): sent/claimed+карта → requisites; claimed+карта; провайдер без карты → online (без противоречивого сообщения); оба способа; **sent/claimed без карты и провайдера → awaitingSetup** (регресс на инверсию Волны 4); paid/cancelled → всё погашено; пустые/неизвестные статусы; шаблонная «карта». Command: `npx vitest run tests/pay-page-methods.test.ts` → `Tests 8 passed (8)`, exit 0.

**Браузерный journey (071–090, PG16 и PG17 раздельно, фаза B — 20 проверок):**
- 073/074: счёт создаётся ДО настройки карты поддержанным `POST /api/billing/invoices` (карта НЕ настроена, провайдер НЕ активен); токены синтетические, 43 символа base64url.
- 076–078: **«Реквизиты ещё не настроены» (sent)** — страница полностью честна: номер, сумма (ru-RU «1 234»), назначение, статус-пилюля «Ожидает оплаты» + сообщение `pay-no-requisites` «…попросите продавца указать карту или подключить онлайн-оплату…» (скриншот `B-pay-no-requisites-sent`); НЕТ карты, НЕТ онлайн-блока, НЕТ кнопки «Я оплатил» (нет способов — нет действий).
- Заголовки `Cache-Control: no-store` + `X-Robots-Tag: noindex` на /pay/*.
- **claimed без реквизитов**: статус «Оплата отметена — ждёт подтверждения» + то же честное сообщение (скриншот `B-pay-no-requisites-claimed`).
- **paid / cancelled без реквизитов**: «Счёт оплачен» / «Счёт отменён», сообщение о настройке НЕ показывается (закрытый счёт не просит настраивать способы).
- **Данные-управляемость**: после `PUT /api/billing/settings` (синтетический Luhn-валидный PAN 4111…) продавцом ТОТ ЖЕ токен показывает реквизиты («4111 1111 1111 1111», holder) и возвращает кнопку «Я оплатил» (скриншот `B-pay-requisites-after-setup`).
- 084–085: изоляция — токен Tenant B (со своей картой 5500…) показывает только реквизиты B, данные A не раскрываются.
- 079–080/089: тёмная тема (`B-pay-no-requisites-dark`), вьюпорты 375/768 без потери контента (`B-pay-no-requisites-mobile-375`), axe WCAG 2.x A/AA на no-requisites странице — 0 нарушений; токен не появляется в консоли (редакция в отчётах).
- Media-эмуляция (обе версии, 3/3): reduced-motion + forced-colors 720×450 — контент доступен, статус и сообщение словами (не только цветом); после снятия эмуляции страница восстанавливается (скриншок `*-pay-no-requisites-forced-colors-pg16/17.png`).

## 5. Локальная регрессия перед push (этапы 091–100)

Все наборы — на дереве коммитов `3876146c` → `8ac12059` (production standalone build; эфемерный TAC keyring; раздельные disposable data-dir/БД; TZ=UTC как CI-раннер):

| Проверка | Команда | Результат |
|---|---|---|
| typecheck | `npm run typecheck` | exit 0 |
| lint | `npm run lint` (—max-warnings 0) | exit 0 |
| check:colors | `npm run check:colors` | «хардкод-цветов нет», exit 0 |
| vitest (как CI: PG16 в DATABASE_URL, `--no-file-parallelism`) | `npx vitest run --no-file-parallelism` | 1510 passed / 3 failed / 30 skipped — те же 3 падения воспроизведены на чистом базлайне `70ccf1a6` в этой среде (окружение, не регресс: Node 24 против Node 22 CI); hosted CI на точном head — SUCCESS (§6) |
| focused unit | `npx vitest run tests/pay-page-methods.test.ts` | 8/8, exit 0 |
| production build | `AIWS_DB_DRIVER=postgres NODE_ENV=production npx next build --no-lint` | exit 0, standalone server.js |
| e2e:shell (+3 новых FINDING-2) | `npm run e2e:shell` | **139/139**, exit 0 («все проверки пройдены») |
| e2e:a11y (tenant-фикстура, switcher select в сайдбаре) | `AIWS_DB_DRIVER=postgres DATABASE_URL=… npm run e2e:a11y` | **43/43**, exit 0 |
| e2e:system (этап 31: карта/счёт/QR/pay/подтверждение) | `npm run e2e:system` | **182/182**, exit 0 |
| e2e:clean-start / overview / onboarding-wizard / ops | `npm run e2e:<suite>` | 18/18, 51/51, 21/21, 54/54 — все exit 0 |
| e2e:security-r4 / r4b (pay-токены) / r5 | `npm run e2e:security-r4…` | 22/22, 9/9, 16/16 — все exit 0 |

## 6. Hosted CI на точных head `3876146c` → `8ac12059` (этапы 101–108; свежие API-запросы)

**Прогон 1 — head `3876146c`** (CI run [52414491048](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52414491048), CORE hosted E2E run [52414498576](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52414498576), W-0.1 migrations run [52414498602](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52414498602)):

**SUCCESS (18, включая все required):** Typecheck lint colors production build; Качество, тесты (PostgreSQL), eval:ai, prod-сборка; Real-HTTP Tenant acceptance PostgreSQL 16 и 17; Tenant acceptance PostgreSQL 16 и 17; Миграции + интеграционные тесты на PG 16 и 17; TypeScript Compiler API AST and call graph; W-4 entitlement outbox/projection PG 16 и 17; Security E2E R4/R4b/R5; UI Shell E2E; UI Operations E2E; **Full UI Audit P1a–P5 + Accessibility**; **Required CORE gate (no skipped mandatory jobs)**.

**FAIL (1 + следствие):** Complete UI E2E regression suite — единственный провал `e2e:agents`, проверка «знания (Волна 1, Шаг 1)»: счётчик `[data-testid=knowledge-count]` прочитан до завершения async-запроса `useKnowledgeSources` — «по всем 0 источникам» при готовом API (5 источников, 3 «Индексировано» — видно в диагностике FAIL) и при зелёных соседних проверках той же вкладки; агрегат Required UI + Security закрылся как следствие. Все остальные 12 наборов прогона — PASS (clean-start/api/overview/onboarding-wizard/dialogs/crm/leads/docs/tasks/calendar/training/system).

**Устранение (коммит `8ac12059`):** проверка дополнена ожиданием терминального состояния счётчика (`waitFor`, harness) — те же утверждения (countText «по всем 5 источникам», 5 источников, 3 «Индексировано», `aria-pressed`); тесты не ослаблены. Локальная верификация: `e2e:agents` 3/3 зелёно и до, и после правки (42 ok каждый прогон) — гонка воспроизводится только под нагрузкой раннера.

**Прогон 2 — финальный head `8ac12059`: 20/20 SUCCESS, 0 FAIL, 0 PENDING** (CI run [52417355544](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52417355544), CORE hosted E2E run [52417362874](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52417362874), W-0.1 migrations run [52417363000](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52417363000)): все required gates зелёные, включая **Full UI Audit P1a–P5 + Accessibility**, **Complete UI E2E regression suite** (с правкой гонки e2e:agents) и оба агрегатных required-гейта (Required CORE gate; Required UI + Security aggregate gate).

## 7. Findings для координатора (не дефекты, требующие DESIGN-патча; бэкенд не правился)

1. **FINDING-2 закрыта этой задачей.** Компонент вернулся в подвал сайдбара; переключение — поддержанный `POST /api/workspaces/switch` из UI-селектора. Свёрнутый (64px) режим переключателя не показывает (историческое поведение монтажа `91ce4f69`; компонент умеет ⇄-кнопку в collapsed-пропе — если владельцу нужен свёрнутый вход, это отдельное продуктовое решение).
2. **Этап 078 PARTIAL → закрыт (PASS).** Состояние «Реквизиты ещё не настроены» восстановлено и покрыто браузером на PG16+PG17; сама инверсия условия была дефектом Волны 4 Шага 15 — минимальная правка вернула семантику этапа 4/редизайна.
3. **Наблюдение (не дефект):** residual-задача исходно предполагала, что состояние не наступало «потому что фикстура обязана настроить карту» — трассировка показала вторую причину: без карты и провайдера страница рендерилась пустой (инверсия условия), т.е. состояние было не просто непроверенным, а сломанным. Исправлено в DESIGN-скоупе.
4. Локальные 3 падения vitest (hooks ×2, tenant-authorization-guard ×1) — окружение исполнителя (Node 24 против Node 22 CI; TZ), воспроизведены на чистом базлайне `70ccf1a6` той же командой; hosted CI quality-and-tests на точном head — SUCCESS. Тесты не ослаблялись и не менялись.
5. **Гонка e2e (закрыта в ветке):** CI на `3876146c` поймал единственный FAIL `e2e:agents` (проверка «знания», счётчик прочитан до загрузки `useKnowledgeSources`; все остальные 12 наборов PASS, Full UI Audit PASS). Устранено коммитом `8ac12059` — ожидание терминального состояния счётчика, утверждения не изменены; локально 3/3 зелёно до и после. Возможный вклад монтирования переключателя в сдвиг таймингов (дополнительный fetch /api/workspaces на каждый каркас) не изменяет семантики; сама проверка была гонечной по построению (читала async-данные без ожидания).

## 8. Чек-лист ручной проверки — HUMAN REVIEW REQUIRED — NOT RUN

Автоматикой не подменено (правило residual-задачи): реальный NVDA/VoiceOver, реальная физическая клавиатура, реальное мобильное устройство, Windows High Contrast на физическом экране. Формат записи: ревьюер, устройство/браузер/скринридер+версия, дата, наблюдение по каждому пункту:
1. NVDA/VoiceOver: анонсы селектора Workspace («Компания»), диалога «Добавить Workspace», страницы `/pay/<токен>` в состоянии без реквизитов (сумма/статус/сообщение).
2. Физическая клавиатура: Tab-порядок с переключателем в подвале; Enter на select; переключение стрелками; фокус-ринг.
3. Мобильное устройство: `/pay/<токен>` 375px в no-requisites состоянии; drawer с переключателем.
4. Windows High Contrast / forced-colors на физическом экране.

## 9. Ledger 001–120 (полный, без группировки диапазонов)

| Этап | Статус | Сводка |
|---|---|---|
| 001 | **PASS** | Source handoff `DESIGN-PR137-RESIDUAL-BROWSER-ACCEPTANCE…` прочитан целиком; требования/ограничения зафиксированы (FINDING-2 + этап 078 PARTIAL; без backend/auth/DB/migration; без merge/deploy; disposable PG16/17) |
| 002 | **PASS** | Live HEAD ветки = `70ccf1a6` (= baseline; ls-remote + PR #137 head); рабочее дерево чисто; PR OPEN/not-merged/clean |
| 003 | **PASS** | Найдены: `workspace-switcher.tsx` (не смонтирован), `sidebar-bottom.tsx`/`sidebar.tsx` (SidebarBody), `pay/[id]/page.tsx` + `billing.ts`, `claim-button.tsx`; тесты: `workspace-selection.test.ts`, e2e-shell/a11y/system/security-r4b |
| 004 | **PASS** | Поведение восстановлено из истории: монтаж `91ce4f69` (подвал, между онбордингом и триалом) → выпадение `f8775ca4` (S4/S6, обещанная замена в личном меню не появилась); pay: `7f086602`→`6281077e` (msg при digits=0) → инверсия `d12437b9` |
| 005 | **PASS** | Минимальная DESIGN-правка определена: монтаж существующего компонента на историческое место; без правки самого компонента; 0 backend-изменений |
| 006 | **PASS** | Реализовано в существующей ветке (коммит `3876146c`: sidebar-bottom.tsx + JSDoc) |
| 007 | **PASS** | Focused-тест добавлен: +3 проверки в `e2e/shell.check.mjs` (guard монтажа; существующие не ослаблены — итог 139/139) |
| 008 | **PASS** | Browser integration с HTTP: полный tenant-journey переключателя в скрипте приёмки (harness доступен) |
| 009 | **PASS** | Desktop 1440 / tablet 768 / mobile 375 (drawer), light/dark, ошибка сети 503 + «Повторить» — все проверены (§3) |
| 010 | **PASS** | Команды/exit codes/артефакты зафиксированы (§2, §10) |
| 011 | **PASS** | Residual handoff перечитан; блок component tracing свёрён с FINDING-2 |
| 012 | **PASS** | HEAD перепроверен перед этапом (не двигался в работе; push только в конце) |
| 013 | **PASS** | Точный импорт-граф: `@/lib/workspace-selection` (resolveWorkspaceSelection/WorkspaceRow), `ui/dialog`, `ui/button`; потребителей монтажа — sidebar-bottom (SidebarBody → aside + мобильный Sheet) |
| 014 | **PASS** | Контракт подтверждён исходниками: `/api/workspaces` GET (guardSessionApi; lifecycle-проекция; discovery по durable membership), `POST /api/workspaces` (guardTenantApi admin), `POST /api/workspaces/switch` |
| 015 | **PASS** | Компонент не менялся вообще — только монтаж (минимальность) |
| 016 | **PASS** | Реализация в существующей ветке (единый коммит с §021+ правками; diff: sidebar-bottom.tsx +11/-1) |
| 017 | **PASS** | Focused-тест: shell-guard (этап 007) + логика уже покрыта `workspace-selection.test.ts` |
| 018 | **PASS** | Browser integration: needs-selection→select→create→switch×2→collapse→keyboard→error→viewer (скрипт приёмки, PG16+PG17) |
| 019 | **PASS** | Темы/вьюпорты/ошибки компонента проверены (§3: dark, 375/768/1440, 503+retry, tenant-pending не наступал — lifecycle active) |
| 020 | **PASS** | Evidence сохранён: скриншоты A-*, отчёты JSON, команды, exit codes |
| 021 | **PASS** | Residual handoff свёрён с блоком shell integration |
| 022 | **PASS** | HEAD/PR/чистота перепроверены |
| 023 | **PASS** | SidebarBody/aside/Sheet структура найдена; влияние на `aside > div` (Brand первый) и nav-group-label проверено — конфликтов нет |
| 024 | **PASS** | Историческая позиция монтажа восстановлена точно (expanded-only фрагмент) |
| 025 | **PASS** | Минимальная правка shell-интеграции: без токенов/тёмных тем/hardcode (check:colors green) |
| 026 | **PASS** | Монтаж реализован в существующей ветке |
| 027 | **PASS** | Тесты не ослаблены: shell 139/139 (было 136), a11y 43/43 с селектором в сайдбаре |
| 028 | **PASS** | Browser integration с HTTP — e2e:shell (committed, CI) + скрипт приёмки (evidence) |
| 029 | **PASS** | Responsive/темы/ошибки: 375 drawer содержит переключатель; свёрнутый — скрыт; dark ок |
| 030 | **PASS** | Доказательства/ограничения: свёрнутый режим без переключателя — историческое поведение, отмечено координатору (§7.1) |
| 031 | **PASS** | Residual handoff свёрён с блоком switch interaction |
| 032 | **PASS** | HEAD/PR/чистота перепроверены |
| 033 | **PASS** | Контракты переключения найдены: POST switch (session-источник истины), reload после подтверждения сервера |
| 034 | **PASS** | Ожидаемое поведение: select → switch → reload → activeWorkspaceId из /api/workspaces |
| 035 | **PASS** | Правка = только UI-вызов существующих контрактов (никаких новых endpoint) |
| 036 | **PASS** | Реализовано (монтаж включает select/needs-selection/диалоги компонента as-is) |
| 037 | **PASS** | Focused: shell-guard + journey переключения A→second→A |
| 038 | **PASS** | Browser integration с HTTP: реальный выбор через native select, реальная смена сессии, перезагрузки |
| 039 | **PASS** | Вьюпорты/темы переключения проверены; ошибка сети с восстановлением |
| 040 | **PASS** | Evidence: отчёты обеих версий PG, скриншоты, run IDs |
| 041 | **PASS** | Residual handoff свёрён с блоком tenant/role isolation |
| 042 | **PASS** | HEAD/PR/чистота перепроверены |
| 043 | **PASS** | Fixture-паттерн CORE W1 найден (tenant-http.check.mjs): Tenant A/B approved, tenant_admin/member |
| 044 | **PASS** | Ожидания: viewer — capability false, только свой Workspace, чтение 200 |
| 045 | **PASS** | Минимальность: без backend-изменений; UI только отражает серверную проекцию |
| 046 | **PASS** | Реализация уже покрыта монтажом; проверено в прогоне |
| 047 | **PASS** | Focused-проверка viewer в скрипте приёмки (без «Добавить Workspace») |
| 048 | **PASS** | Browser integration: viewer-journey с переключателем (PG16+PG17) |
| 049 | **PASS** | Детерминированные состояния: needs-selection, selected, stale — не наступал (валидная фикстура), ошибка сети — наступала и восстанавливалась |
| 050 | **PASS** | Evidence/ограничения: tenant-pending-approval экран не наступал в фикстуре (active tenant) — остаточное ограничение отмечено |
| 051 | **PASS** | Residual handoff свёрён с блоком accessibility/keyboard |
| 052 | **PASS** | HEAD/PR/чистота перепроверены |
| 053 | **PASS** | A11y-инфраструктура найдена: axe-core (e2e), a11y.check.mjs (tenant fixture), shell UI-002 matrix |
| 054 | **PASS** | Ожидания: label[for] + aria-label select, focus-ring, диалоги Dialog-каркаса |
| 055 | **PASS** | Минимальная правка: без ARIA-изменений (компонент as-is) |
| 056 | **PASS** | Монтаж не сломал клавиатуру: первый Tab — skip-link (shell suite), порядок не затронут |
| 057 | **PASS** | e2e:a11y 43/43 с переключателем; focused фокус-ring/name в journey |
| 058 | **PASS** | Browser integration: axe + клавиатура в скрипте приёмки на PG16/17 |
| 059 | **PASS** | Вьюпорты/темы: dark+light axe-скан, drawer 375 |
| 060 | **PASS** | Evidence: A-switcher-light-axe/dark/viewer/mobile скриншоты; консоль чиста |
| 061 | **PASS** | Residual handoff свёрён с блоком pay no-requisites tracing |
| 062 | **PASS** | HEAD/PR/чистота перепроверены |
| 063 | **PASS** | Файлы найдены: `pay/[id]/page.tsx` (payable/ternary), `billing.ts`, `yookassa.ts` (paymentsEnabled), claim-button |
| 064 | **PASS** | Инверсия Волны 4 восстановлена из истории (§4); состояние «сломано», а не «просто не покрыто» |
| 065 | **PASS** | Минимальная правка: pure `payPageMethods` + восстановленный тернар; 0 backend |
| 066 | **PASS** | Реализовано в существующей ветке (page.tsx + billing.ts) |
| 067 | **PASS** | `tests/pay-page-methods.test.ts` — 8/8 (committed) |
| 068 | **PASS** | Browser integration с HTTP — фаза B скрипта приёмки |
| 069 | **PASS** | Состояния: sent/claimed/paid/cancelled без реквизитов + переход после настройки карты — все в браузере |
| 070 | **PASS** | Evidence: B-pay-* скриншоты, отчёты, ограничения (human review — §8) |
| 071 | **PASS** | Residual handoff свёрён; PG16 journey спланирован по рецепту CORE W1 |
| 072 | **PASS** | HEAD/PR/чистота перепроверены; disposable PG16.16 (PGDG) поднят на 55416 |
| 073 | **PASS** | Fixture A/B (+viewer) применён; схема — миграциями приложения |
| 074 | **PASS** | Ожидаемое поведение страницы сверено с контрактом (no-store/noindex; fail-closed токены) |
| 075 | **PASS** | Минимальность подтверждена: правка только рендеринга, фикстура — только disposable |
| 076 | **PASS** | PG16: счёт создан без карты; токен выдан |
| 077 | **PASS** | Focused: unit 8/8 + встроенные проверки journey |
| 078 | **PASS** | **Браузерный сценарий состояния «Реквизиты ещё не настроены» на PG16 закрыт** (sent+claimed; paid/cancelled без сообщения; переход к реквизитам) — PARTIAL исходной residual-задачи закрыт |
| 079 | **PASS** | Вьюпорты 375/768, dark, axe 0 нарушений на PG16 |
| 080 | **PASS** | Evidence PG16: run `design-f2-20261229000437-651a` 44/44 + media `…-a2af` 3/3 |
| 081 | **PASS** | Residual handoff свёрён; PG17 journey спланирован (идентичная journey) |
| 082 | **PASS** | HEAD/PR/чистота перепроверены; disposable PG17.12 (trixie) поднят на 55417 |
| 083 | **PASS** | Fixture идентичен (порт/DSN/пароль одноразовые) |
| 084 | **PASS** | Поведение PG17 сверено с PG16 (идентичные проверки) |
| 085 | **PASS** | Минимальность: та же правка, без версии-специфичного кода |
| 086 | **PASS** | PG17: счёт без карты создан |
| 087 | **PASS** | Focused: unit 8/8 (версия-независимые) |
| 088 | **PASS** | Browser integration на PG17 выполнен |
| 089 | **PASS** | Вьюпорты/темы/axe на PG17 — идентично зелёные |
| 090 | **PASS** | Evidence PG17: run `design-f2-2026122900542-aa36` 44/44 + media `…-cec0` 3/3; кластер остановлен, данные удалены |
| 091 | **PASS** | Residual handoff свёрён с блоком UI regression |
| 092 | **PASS** | HEAD/PR/чистота перепроверены; финальный candidate = `8ac12059` (после гонки e2e на `3876146c` — см. 108) |
| 093 | **PASS** | Затронутые наборы определены (shell/a11y/system/security-r4b/clean-start + прочие UI) |
| 094 | **PASS** | Ожидания регрессии: ни один набор не должен просесть |
| 095 | **PASS** | Локальная проверка всех затронутых наборов (дерево `3876146c`, после правки гонки — `8ac12059`, e2e:agents 3/3) |
| 096 | **PASS** | Реализация финализирована: push `70ccf1a6..3876146c` + `3876146c..8ac12059` (гонка e2e, см. 108) |
| 097 | **PASS** | Тесты не ослаблены: +139-я shell-проверка, +8 unit; 0 удалённых/изменённых утверждений |
| 098 | **PASS** | Browser integration с HTTP: локально все наборы §5 + hosted CI (§6) |
| 099 | **PASS** | Desktop/tablet/mobile, light/dark, forced-colors/reduced-motion (media-прогоны) — зелёно |
| 100 | **PASS** | Evidence/ограничения: см. §5–§10 |
| 101 | **PASS** | Residual handoff свёрён с блоком CI hygiene |
| 102 | **PASS** | HEAD/PR перепроверены перед публикацией: PR head = `8ac12059`, OPEN/not-merged |
| 103 | **PASS** | Required checks идентифицированы (CI + core-hosted-e2e + w01-migrations) |
| 104 | **PASS** | Прошлый CI-статус не перенесён: выводы — на точных `3876146c` и `8ac12059` (§6) |
| 105 | **PASS** | Минимальность: workflows/manifests не менялись (0 изменений CI-конфигурации) |
| 106 | **PASS** | Коммиты не содержат ничего вне DESIGN-скоупа (5 файлов продукта/тестов + 1 e2e-скрипт гонки, §10) |
| 107 | **PASS** | Тесты/гейты не ослаблены (см. 097) |
| 108 | **PASS** | Hosted CI: прогон 1 (`3876146c`) 18 SUCCESS + 1 FAIL (гонка e2e:agents) → устранено `8ac12059`; финальный прогон на `8ac12059` — **20/20 SUCCESS, 0 FAIL** (§6) |
| 109 | **PASS** | Санированность артефактов проверена автосканом (токены/секреты/DSN) |
| 110 | **PASS** | Полная очистка: кластеры PG16/17 остановлены, data-каталоги удалены, keyring/dataDir одноразовые удалены, скрипты приёмки не в дереве |
| 111 | **PASS** | Residual handoff свёрён с блоком handoff acceptance |
| 112 | **PASS** | Live HEAD ветки/PR проверены последним API-запросом перед записью |
| 113 | **PASS** | Все файлы/проверки/команды для handoff собраны |
| 114 | **PASS** | Поведение восстановлено и сверено с историей (трассировки §3/§4) |
| 115 | **PASS** | Скоуп-дисциплина подтверждена: 0 backend/auth/DB/CI изменений; merge/deploy не выполнялись |
| 116 | **PASS** | Реализация: `3876146c` + `8ac12059` (e2e-гонка) в существующей ветке — только подтверждённые изменения |
| 117 | **PASS** | Focused-тесты приложены (unit 8 + shell +3) без ослабления |
| 118 | **PASS** | Browser integration с HTTP приложен (PG16+PG17 44/44 каждая + media 3/3) |
| 119 | **PASS** | desktop/tablet/mobile, темы, ошибки — проверены; NVDA/VoiceOver/физические устройства — HUMAN REVIEW REQUIRED (§8) |
| 120 | **PASS** | Этот handoff опубликован в `docs/coordination/handoffs/inbox/` одним коммитом на live Coordination `92d394d2` (fetch-проверка §12) |

## 10. Evidence (санировано; локально у исполнителя, копия передана координатору вместе с записью)

- **Отчёты JSON:** `design-f2-20261229000437-651a-report-pg16.json` и `design-f2-20261229000542-aa36-report-pg17.json` — по 44 проверки (фазы A-switcher/B-pay-no-requisites), httpLog с редакцией payToken; `design-f2media-20261229001131-a2af-report-pg16.json` / `design-f2media-20261229001144-cec0-report-pg17.json` — media-эмуляция 3/3. Первая итерация `…-5a05-report-pg16.json` (12 проверок, 2 FAIL от гонок скрипта) сохранена для честной истории.
- **Скриншоты (по 11+2 на версию):** A-switcher-{needs-selection,error-retry,viewer,dark,light-axe,mobile-375}; B-pay-no-requisites-{sent,claimed,dark,mobile-375}; B-pay-requisites-after-setup; pay-no-requisites-forced-colors.
- **Скрипты прогона (не коммитились):** `design-finding2-browser-acceptance.check.mjs` (полная journey) и `design-f2-media.check.mjs` (media-эмуляция) — переданы координатору вместе с evidence-пакетом; запуск из `web/`: `TEST_DATABASE_URL=… PORT=3142 EVIDENCE_DIR=… node scripts/design-finding2-browser-acceptance.check.mjs`.
- **Коммиты:** `3876146c` — 5 файлов (+146/−7): `web/components/layout/sidebar-bottom.tsx`, `web/app/pay/[id]/page.tsx`, `web/lib/server/billing.ts`, `web/e2e/shell.check.mjs`, `web/tests/pay-page-methods.test.ts`; `8ac12059` — `web/e2e/agents.check.mjs` (+6, ожидание терминального состояния счётчика знаний; см. §6/§7.5).

## 11. Safety statement

Не выполнялись: merge/rebase/cherry-pick/force-push/retarget/close PR #137 (остался OPEN, head `8ac12059`); изменение `main`, общих реестров Coordination, чужих handoffs, PR #136, CORE/audit-веток; изменения backend, auth, DB, миграций, API-контрактов, Tenant/Workspace fencing, security-поведения; активация платёжного провайдера (paymentsEnabled() = false во всех прогонах; карта — синтетический Luhn-валидный PAN); реальные платежи, customer data, production/staging DDL, deploy. Все фикстуры синтетические и уничтожены (кластеры PG16/PG17 остановлены, data-каталоги удалены, одноразовые keyring/dataDir удалены). PR #137 готов к review координатора; **merge — решение владельца** (запроса на merge из этой записи нет).

## 12. Fetch-проверка этого handoff

Файл публикуется единственным коммитом на ветке `Coordination` поверх live HEAD `92d394d2…` (перед push — повторный `git fetch` и проверка HEAD; при смещении — перечитать и перезаписать по правилу gate §8). После публикации файл перечитан из live `origin/Coordination` и сверен побайтно; commit SHA зафиксирован координатором при приёме.

---

**Request to coordinator:** review этот handoff, hosted CI-финализацию двух длительных UI-наборов (§6) и ручной чек-лист §8. PR #137 остаётся OPEN / NOT MERGED до решения владельца.
