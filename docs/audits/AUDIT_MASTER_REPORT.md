# AUDIT_MASTER_REPORT — сводная оценка Var3-Qwen

**Актуально на:** 2026-12-22 (run-001) · **База:** `main` @ `16d9470c` · **Ветка аудита:** `audit/comprehensive-runtime-verification-2026-12-22` · **PR:** в main, без слияния.
**Обновляется каждым прогоном; предыдущие версии не редактируются — факты конкретного прогона в `runs/<дата>-run-<NN>/`.**

---

## 1. Резюме для руководителя

Ядро приложения (Next.js 15 + React 19 + SQLite/file/PostgreSQL, мультитенантность на ALS + namespace-суффиксы) — **инженерно зрелое**: typecheck 0 ошибок, 1234/1242 юнит-теста зелёные, prod-сборка проходит, runtime-изоляция арендаторов подтверждена 18/18 runtime-проверками (10/10 два независимых пользователя + 8/8 реплика методики ранней сессии) на file-драйвере, security-механика (CSRF-Origin, rate-limits, lockout, scrypt, AES-256-GCM секреты, параметризованный SQL) подтверждена runtime-пробами.

Критические блокеры НЕ кодовые, а контурные: **(1)** обязательный TAC-keyring не задокументирован — задокументированный путь деплоя и собственный e2e-harness репозитория не поднимают сервер (AUDIT-002, High); **(2)** e2e-контур дрейфовал от UI/контрактов и перестал быть gate (AUDIT-003); **(3)** раскрытие хэш-материала пользователей через `/api/auth/users` (AUDIT-001); **(4)** два проектных риска мультиарендности — default-namespace для пользователей без membership (AUDIT-005) и холодный кэш membership-ролей (AUDIT-006).

SaaS-фундамент (арендаторы, membership, планы-поле, AI-usage метрики, биллинг-заготовка) работает; тарифные гейты и marketplace — отсутствуют. Содержательные ветки (UI-фиксы, SaaS product foundation, tenant control plane) НЕ слиты в main и ждут rebase/слияния — patch-id уровень подтверждает отсутствие их фиксаций в main.

## 2. Объект и объём проверки

- Репозиторий `avsuglobov/Var3-Qwen` @ `main` `16d9470c` (2026-12-22T04:24Z).
- 34 ветки (24 из задания + 10 обнаруженных), 12 открытых draft-PR.
- Приложение `web/` (Next.js/React/TS) + `infra/txcore` (SQL/Python транзакционное ядро) + документация `docs/`.
- Домены: Backend, Frontend, API/Интеграция, SaaS/Изоляция арендаторов, Security.

## 3. Методика и независимость

Статический анализ (код-ревью, git merge-base/rev-list/cherry) + runtime-испытания в изолированной среде (прод-сборка `next start`, реальные HTTP-пробы с протоколами, Playwright-наборы) + собственные сценарии аудита (tenant-isolation, same-user-2ws, security-probes, final-probes, v1-проба). Аудитор не изменял код приложения, тесты, CI/CD, Docker, инфраструктуру, миграции и механизмы авторизации; правки — только в `docs/audits/` на ветке аудита; слияния не выполнялись. Боевые данные/секреты не использовались.

## 4. Сводка статусов по доменам

| Домен | Проверено | PASS | FAIL/условия | BLOCKED | NOT RUN | Детали |
|---|---|---|---|---|---|---|
| Backend | typecheck, 1242 юнита, build, runtime API, код-ревью | typecheck/build/1234 тестов/45 API-ok | tac-keys тест (1) | pg-контур | планировщики внешних систем | `runs/…/backend-results.md` |
| Frontend | 12 браузерных e2e + a11y | crm/tasks/security-r4/r4b/r5/a11y (9 наборов) | shell/dialogs/overview/clean-start/system | — | agents/onboarding-wizard/leads/docs/calendar/ops/training | `runs/…/frontend-results.md` |
| API/Интеграция | REST-контракт, v1, session↔key API | 45 ok, v1 полный цикл, данные едины | harness-финализация (AUDIT-007) | — | внешние webhook-системы | `runs/…/integration-results.md` |
| SaaS/Изоляция | runtime 18 проверок (2 сценария) + SaaS-поверхности | **18/18** | AUDIT-005/006 (проектные) | pg-изоляция | изоляция на ветках saas/* | `runs/…/saas-isolation-results.md` |
| Security | 16 runtime-проб + код-ревью 8 подсистем | 13/16 | AUDIT-001 (hash), XSS-хранение (принято с оговоркой) | webhook-подпись runtime | нагрузка | `runs/…/security-results.md` |

## 5. Ключевые доказательства (индекс)

- `runs/2026-12-22-run-001/evidence/`: typecheck.log, vitest-full.log (1234/1/7), tenant-isolation.out (10 вердиктов + тела), same-user-2ws.out (8 вердиктов, реплика методики ранней сессии), security-probes-final.out (hash-раскрытие, 429), final-probes.out (viewer 403, экспорт чист), v1-probe2.out (ключ: 201/200/401/аудит), e2e-*.out (12 наборов), server-startup-tac-rejection.log.
- Машиночитаемая матрица веток: `runs/2026-12-22-run-001/branch-results.csv`.

## 6. Реестр дефектов (сводка)

| ID | Критичность | Кратко | Статус |
|---|---|---|---|
| AUDIT-002 | **High** | TAC-keyring не задокументирован; деплой по документации и e2e-harness не стартуют | CONFIRMED |
| AUDIT-001 | Medium | `/api/auth/users` раскрывает passHash/passSalt (toPublic — identity) | CONFIRMED |
| AUDIT-003 | Medium | Дрейф 5 e2e-наборов от UI/контрактов + реальные a11y-регрессии в шуме | CONFIRMED |
| AUDIT-005 | Medium | default-namespace доступен пользователю без membership | CONFIRMED |
| AUDIT-006 | Medium | Холодный кэш membership-ролей → откат к глобальной роли | CONFIRMED (код+частично runtime) |
| AUDIT-004 | Low | tac-keys тест требует живой PG без skip-guard | CONFIRMED |
| AUDIT-007 | Low | harness: `server.kill()` по null при внешнем BASE_URL | CONFIRMED |

Полные формулировки, доказательства и рекомендации — `DEFECT_REGISTER.md`.

## 7. Веточная картина (сводка; детали в BRANCH_COMPATIBILITY_MATRIX.md)

- **Уже в main** (patch-id 0): `architecture/w2-1-1d-e-f06-f02-implementation`, `implementation/w2-1-1b-provisioning-tool`, `release/verified-ui-fixes-2026-12-20`.
- **Актуальны main** (merge-base = 16d9470c): `integration/ui-fw-2026-12-20` (34 фиксации вне main — UI-консолидатор), `fix/ui-audit-harness-2026-12-21` (118 — ремонт e2e), `fix/ui-audit-server-lifecycle` (13), `ui/mobile-touch-polish` (13).
- **Устарели** (211–215 позади, фиксации вне main): все одиночные `fix/ui-*`, `ci/ui-only-design-branches`, `implementation/w2-1-1b-*` (кроме merged), `docs/*`, `implementation/w2-1-1c/1d-e`.
- **SaaS-линия:** `saas/product-foundation` (76 позади main, 7 файлов, конфликтов нет — tenant-контракт), `saas/w3-1-tenant-control-plane` (20 позади, 128 файлов — control plane + tenant resolver в auth-пути).
- **Публикации аудита:** transactional-core v1.3/v1.4/v1.5/v1.5.1, Block A security package — на ветках, вне main; v1.5 — несвязанная git-история.
- **Security:** `security/ofq1-f08-repeatable-read` — 2 файла (repeatable-read snapshot preflight).

## 8. Готовность к слиянию (сводка; детали в MERGE_READINESS.md)

READY (уже в main): 3 ветки. READY WITH CONDITIONS: 12 (UI-консолидатор и harness-ремонт — первые кандидаты; saas/product-foundation — после runtime-изоляции и rebase PR на main; docs/audit-публикации — решением владельца). NOT READY: 12 (устаревшие fix/implementation/ci + saas/w3-1 до rebase+runtime). BLOCKED: 1 (transactional-core-v1.5, несвязанная история). NOT ASSESSED: 1 (hotfix/prefs-gc-p0). **Слияния аудитом не выполнялись.**

## 9. Готовность SaaS-архитектуры (ответ на вопрос 1)

**Частичная готовность фундамента; коммерческий SaaS НЕ готов.** Реализовано и подтверждено: мультитенантность (workspace-реестр, membership с ролями, ALS-контекст, namespace-изоляция file/sqlite/postgres-схема), публичные маршруты (webhook/pay/apikey/widget/rate → workspace), AI-usage счётчики (requests/prompt/completion/totalTokens), аналитика AI, биллинг-заготовка (invoices, plan:"free"). Отсутствует: тарифные гейты/лимиты по плану, marketplace/расширения-поверхности, биллинг-провайдер, план-менеджмент API. Ветка product-foundation задаёт строгий tenant-контракт (UUID, fail-closed) — правильная следующая ступень.

## 10. Изоляция арендаторов (ответ на вопрос 2)

**Runtime-доказано для file/sqlite-пути в ДВУХ независимых сценариях (10/10 + 8/8 = 18/18 PASS):** (1) два независимых пользователя — IDOR-чтение/запись межарендаторски → 404, списки не утекают, hostile-switch → 404, CSRF/лимиты/роли работают; (2) реплика методики ранней сессии — один пользователь, две области, IDOR из второй области → 404, данные первой не изменены (закрывает вопрос о «межworkspace IDOR» из артефактов ранней сессии — NOT REPRODUCIBLE). **PostgreSQL-путь — BLOCKED** (нет СУБД в среде аудита): код-ревью подтверждает пер-арендаторские фильтры и per-workspace поиск, но runtime-доказательств нет. Два проектных риска (AUDIT-005 default-namespace, AUDIT-006 холодный кэш) требуют устранения до коммерческого SaaS. Заявление «изоляция доказана» может опираться на run-001 только для file/sqlite; для production-пути PostgreSQL нужен повторный прогон с живой СУБД.

## 11. Ключевые проблемы безопасности (ответ на вопрос 3)

1. **AUDIT-002 (High)** — недокументированный обязательный TAC-keyring: деплой/CI/e2e не стартуют (fail-closed в безопасную сторону, но блокирует эксплуатацию).
2. **AUDIT-001 (Medium)** — раскрытие scrypt-хэшей/солей всех пользователей администраторскому API (офлайн-брутфорс слабых паролей).
3. **AUDIT-005/006 (Medium)** — границы арендаторов при default-контексте и после рестартов процесса.
4. Позитив: CSRF-Origin, lockout+rate-limit, fail-closed 503 в production без конфигурации, AES-256-GCM секреты с AAD, параметризованный SQL, TAC-гейт запуска, one-time API-ключи с аудитом.

## 12. Интегрируемость веток (ответ на вопрос 4)

**Можно интегрировать сейчас (после условий):** PR #119 (UI-консолидатор, актуален main), PR #120 (e2e-harness ремонт — разблокирует контур), `fix/ui-audit-server-lifecycle`, `ui/mobile-touch-polish`, `security/ofq1-f08-repeatable-read`, docs/audit-публикации, `saas/product-foundation` (после runtime-изоляции). **Нельзя без переработки:** `saas/w3-1-tenant-control-plane` (rebase + runtime), устаревшие fix/implementation/ci-ветки (211–215 позади), `audit/transactional-core-v1.5` (несвязанная история). **Уже интегрированы:** architecture/w2-1-1d-e, w2-1-1b-provisioning-tool, release/verified-ui-fixes.

## 13. Сравнение: интеграционная UI-ветка vs одиночные фиксы (ответ на вопрос 5)

`integration/ui-fw-2026-12-20` (PR #119) актуален main и содержит 34 фиксации вне main — именно сюда «стеклась» UI-линия. Одиночные fix-ветки (PR #107–#111, #114) устарели на 211–212 коммитов; их фиксации НЕ присутствуют в main, но покрыты (по составу файлов) консолидатором. Рациональный путь: merge PR #119 → верификация → архивация одиночных веток. Локатор-дрейф e2e (AUDIT-003) означает, что «покрытие» нужно подтвердить прогоном наборов, а не только списком файлов.

## 14. Последующие работы (ответ на вопрос 6)

1. AUDIT-002: документировать TAC (+.env примеры, DEPLOY.md) и/или дать e2e-режим без keyring — разблокирует контур.
2. AUDIT-001: `toPublic` → явный маппинг + юнит-тест «без passHash».
3. AUDIT-007/003: починка harness (optional-chaining, TAC-переменные) и синхронизация наборов; отдельный список a11y-регрессий.
4. AUDIT-005/006: fail-closed default-контекст + warm-up membership-кэша.
5. PostgreSQL-цикл изоляции (повтор run-001 на живой СУБД 16/17).
6. Merge-цепочка: PR #120 → PR #119 → runtime → PR #122 (rebase на main) → PR #123 (rebase) → txcore/ofq1 с живой PG.
7. Архивация покрытых/устаревших веток; решение по orphan-ветке v1.5 и hotfix/prefs-gc-p0.
8. Планы/тарифы: гейты по плану (limit-эндпоинты), биллинг-провайдер — до commercial SaaS.

## 15. Критерии готовности (когда следующая итерация аудита даст «зелёный свет»)

- Все наборы e2e зелёные в CI (включая TAC-конфигурацию) и включены в обязательные проверки.
- 0 дефектов Medium+ в DEFECT_REGISTER в статусе OPEN/CONFIRMED.
- Полный runtime-цикл изоляции (2 пользователя, IDOR, switch, search, export) на файле/SQLite **и** PostgreSQL.
- Документация деплоя воспроизводима с чистой машины по DEPLOY.md + .env.example.
- Веточная линия: main содержит консолидированные UI-фиксы и SaaS-контракт; устаревшие ветки заархивированы.

## 16. Ограничения текущей оценки

- PostgreSQL-контур: BLOCKED (среда без root/СУБД) — все pg-выводы статические.
- 7 e2e-наборов NOT RUN; внешние интеграции NOT RUN; нагрузка NOT RUN.
- Скриншот-фиксация заменена текстовыми протоколами (headless-среда).
- Артефакты ранней сессии 2026-12-22 (IDOR) — NOT REPRODUCIBLE (дважды), в реестр не внесены (RUN_REPORT §6).

## 17. Подписи и целостность

- Прогон: 2026-12-22-run-001, исполнен в изолированной песочнице, все команды/exit-коды в evidence/.
- Контроль целостности при переносе: `sha256sum` по evidence/ зафиксирован в `runs/2026-12-22-run-001/SHA256SUMS.txt`.
- Следующий прогон: новый каталог `runs/YYYY-MM-DD-run-NNN/`, обновление только сводных файлов этого отчёта (версия сверху).
