# DEFECT_REGISTER — единый реестр дефектов аудита Var3-Qwen

**Ведётся с:** 2026-12-22 · **Правило:** ID постоянны и переиспользуются; повторно обнаруженная проблема НЕ получает новый ID. Классификация: Critical / High / Medium / Low / Informational. Статусы: OPEN / CONFIRMED / FIXED / WONT-FIX / NOT REPRODUCIBLE.

Исторические регистры (`docs/audits/w2-0-final-audit/FINDINGS_REGISTER.md` — F-01…F-09) сохраняются как есть; их ID в этот реестр не переносятся (другая шкала, другой охват).

---

## AUDIT-001 — Medium — Security — раскрытие хэш-материала пользователей через API

- **Статус:** CONFIRMED (runtime, 2026-12-22-run-001)
- **Где:** `web/app/api/auth/users/route.ts:8` — `const toPublic = (u: { id; login; role; createdAt }): PublicUser => u;`
- **Суть:** `toPublic` — тождественная функция (только расширяет тип, не отрезает поля). GET `/api/auth/users` возвращает всех пользователей с `passHash` + `passSalt`; POST возвращает созданного пользователя с `passHash`/`passSalt`. При включённой 2FA в записи пользователя есть `backupCodes` (scrypt-хэши резервных кодов) — они попадут в тот же ответ.
- **Доказательство:** `runs/2026-12-22-run-001/evidence/security-probes-final.out` (`fields_of_first_user: ["id","login","passHash","passSalt","role","createdAt"]`, `leaks_passHash: true`); `evidence/tenant-isolation.out` (`create_user_B` → тело с passHash/passSalt); минимальная repro-проба (GET-текст с passHash).
- **Влияние:** admin-только маршрут, поэтому прямой эскалации нет, но выгрузка хэш+соли даёт офлайн-брутфорс слабых паролей вне сервера и нарушает принцип минимального раскрытия. Соль хранится рядом с хэшем — защита снижается до стоимости scrypt.
- **Рекомендация:** реализовать `toPublic` как явный маппинг `{id, login, role, createdAt}` (или `{...u, passHash: undefined, passSalt: undefined, backupCodes: undefined}`), добавить юнит-тест «ответ не содержит passHash».
- **Впервые обнаружено:** 2026-12-22-run-001.

## AUDIT-002 — High — Deployment/Operations — обязательный TAC-keyring не задокументирован; задокументированный путь запуска и собственный e2e-harness не работают

- **Статус:** CONFIRMED (runtime, 2026-12-22-run-001)
- **Где:** `web/instrumentation.ts:12-27` + `web/lib/server/tac/keys.ts` (`loadTacKeyringFromEnvironment`); `web/e2e/lib/harness.mjs:30` (spawn без TAC-переменных); `.env.production.example`, `web/.env.example` — **нет ни слова** про `AIWS_TAC_KEYRING_PATH`/`AIWS_TAC_ENV` (grep — 0 вхождений).
- **Суть:** W-2.1.1c сделал TAC-keyring обязательным: без `AIWS_TAC_KEYRING_PATH` + `AIWS_TAC_ENV` сервер завершает старт `process.exit(1)` (fail-closed, без фолбэка). При этом: (а) примеры конфигурации переменных не содержат; (б) ВСЕ собственные e2e-наборы репозитория (через harness) поднимают сервер без TAC → в окружении с этой сборкой ни один harness-набор не может стартовать сервер сам (waitReady → «сервер не поднялся»); (в) деплой по документированному примеру невозможен.
- **Доказательство:** `runs/2026-12-22-run-001/evidence/server-startup-tac-rejection.log`; воспроизведено и в harness-стиле spawn (EXITED=1, ECONNREFUSED).
- **Влияние:** CI/локальная разработка/e2e-контур ломаются молча (stdio: ignore скрывает причину); новые контрибьюторы не смогут запустить приложение по документации.
- **Рекомендация:** задокументировать TAC-переменные в обоих `.env.example` (формат keyring, права 0600, `tac-YYYYMM-<env>-NNN`); в `DEPLOY.md` добавить шаг генерации keyring; harness — задавать TAC-переменные для локальных прогонов (или параметр для e2e вне транзакционного ядра — решение за владельцем).
- **Впервые обнаружено:** 2026-12-22-run-001.

## AUDIT-003 — Medium — Quality/Process — дрейф e2e-наборов от UI и контрактов main

- **Статус:** CONFIRMED (runtime, 2026-12-22-run-001)
- **Где:** `web/e2e/overview.check.mjs` (локатор `[data-kpi="Лиды за период"]`), `web/e2e/shell.check.mjs` (skip-link, фокус-кольцо, сабсет шрифта, вкладка /team, локатор ⌘K-результатов), `web/e2e/dialogs.check.mjs` (контраст WCAG AA; payload «Ответ ИИ»), `web/e2e/clean-start.check.mjs` (payload/текст 503), `web/e2e/system.check.mjs` (отступы диалога ключей).
- **Суть:** 5 из 12 запущенных наборов падают против актуального main: часть — устаревшие локаторы/ожидания после волны UI-фиксов (PR #107–#111, #119), часть — изменившийся контракт (`/api/ai/reply` теперь 503 `ai_not_configured` с новым сообщением при валидном payload — поведение продукта корректно). При этом shell-набор фиксирует и РЕАЛЬНЫЕ a11y-регрессии main: первый Tab не даёт «Перейти к содержимому», фокус-кольцо не акцентное (rgb(26,26,23)), сабсет AppSerif без кириллического диапазона, контраст ниже AA в dialogs.
- **Доказательство:** `runs/2026-12-22-run-001/evidence/e2e-{overview,shell,dialogs,clean-start,system}.out`; runtime-проба AI: `ai/reply scope=boss → 503 ai_not_configured`.
- **Влияние:** e2e-контур перестаёт быть gate — «красные» наборы приучают игнорировать падения; реальные a11y-регрессии тонут в шуме.
- **Рекомендация:** синхронизировать наборы с текущими контрактами; отделить (и исправить) реальные a11y-дефекты; включить e2e в обязательный CI.
- **Впервые обнаружено:** 2026-12-22-run-001.

## AUDIT-004 — Low — Testing — tac-keys юнит-тест требует живой PostgreSQL без skip-guard

- **Статус:** CONFIRMED (runtime, 2026-12-22-run-001)
- **Где:** `web/tests/tac-keys.test.ts` («W-2.1.1c PostgreSQL HMAC byte-parity»).
- **Суть:** тест подключается к `localhost:5432`; без СУБД падает `ECONNREFUSED` (1 failed из 1242). Skip-логики по отсутствию `DATABASE_URL` нет.
- **Доказательство:** `runs/2026-12-22-run-001/evidence/vitest-full.log`.
- **Рекомендация:** `describe.skipIf(!process.env.DATABASE_URL)` или явная метка интеграционного теста.
- **Впервые обнаружено:** 2026-12-22-run-001.

## AUDIT-005 — Medium — SaaS design — default-namespace доступен любому аутентифицированному пользователю без membership

- **Статус:** CONFIRMED (runtime, 2026-12-22-run-001)
- **Где:** `web/app/api/auth/login/route.ts` (login не вызывает `ensureUserWorkspace` и не назначает workspace); `web/lib/server/auth.ts:436` (`enterWorkspaceContext(ctx.workspaceId ?? DEFAULT_WORKSPACE_ID)`).
- **Суть:** пользователь, созданный администратором, но не добавленный ни в один workspace, после входа попадает в default-контекст и получает доступ (чтение — любая роль, запись — manager/admin) к данным «режима совместимости» (наследие одной компании) и реестрам публичных маршрутов в `workspace_kv` default.
- **Доказательство:** `runs/2026-12-22-run-001/evidence/tenant-isolation.out` (`B_workspaces_list: workspaces: []`, `activeWorkspaceId: "default"`; viewer GET в default-контексте → 200).
- **Влияние:** в мультиарендном production — потенциальное межарендаторское чтение/запись, если default используется как рабочий арендатор; как минимум — нарушение модели «данные только своего workspace».
- **Рекомендация:** fail-closed для default-контекста при пустом membership (403) либо жёсткий запрет записи; документировать default как системный namespace.
- **Впервые обнаружено:** 2026-12-22-run-001.

## AUDIT-006 — Medium — AuthZ (условный) — холодный кэш membership-ролей откатывается к глобальной роли

- **Статус:** CONFIRMED (код + частично runtime: login кэш не греет; полный restart-сценарий — NOT RUN)
- **Где:** `web/lib/server/workspaces/index.ts:180-187` (`memberCache`, `membershipRoleCached`); `web/lib/server/auth.ts:394-436` (`apiContextOf`, `guardApi`).
- **Суть:** роль в workspace берётся из синхронного in-process кэша; при отсутствии записи — глобальная роль учётной записи. После рестарта процесса кэш пуст; сессии живут в secrets.json дольше процесса. Направление эскалации: глобальный admin + membership viewer в чужом workspace → после рестарта действует как admin этого workspace. Login/bootstrap/switch кэш греют, но login НЕ греет (маршрут login не обращается к реестру).
- **Доказательство:** код (см. выше); `evidence/tenant-isolation.out` (`B_login` → последующий список пуст, роль из кэша недоступна).
- **Рекомендация:** при промахе кэша для именованных workspace — асинхронная проверка membership (fail-closed), или warm-up в `sessionContextOf`.
- **Впервые обнаружено:** 2026-12-22-run-001.

## AUDIT-007 — Low — DX/Test harness — падение финализации при внешнем BASE_URL

- **Статус:** CONFIRMED (runtime, 2026-12-22-run-001)
- **Где:** `web/e2e/api.check.mjs:138` (`server.kill()` по null) и аналогичные финализаторы; `web/e2e/lib/harness.mjs:22` (`startServer()` возвращает null при `BASE_URL`).
- **Суть:** при запуске наборов против внешнего сервера (`BASE_URL=…`) прогон завершается TypeError «Cannot read properties of null (reading 'kill')» — все проверки выполнены, но exit-код/финальная строка ломаются.
- **Доказательство:** `runs/2026-12-22-run-001/evidence/e2e-api.out` (45 ok, затем TypeError).
- **Рекомендация:** `server?.kill()`.
- **Впервые обнаружено:** 2026-12-22-run-001.

---

## Сводка

| Критичность | Кол-во | ID |
|---|---|---|
| Critical | 0 | — |
| High | 1 | AUDIT-002 |
| Medium | 4 | AUDIT-001, AUDIT-003, AUDIT-005, AUDIT-006 |
| Low | 2 | AUDIT-004, AUDIT-007 |
| Informational | 0 | — |

**Не внесены в реестр (проверены и сняты):** switch с пустым workspaceId → 200/null (осознанный выход в default); хранение XSS-payload в API без санитизации (React-экранирование на рендере, `dangerouslySetInnerHTML` не используется); «IDOR» из артефактов ранней сессии (не воспроизведён НИ В ОДНОМ из двух сценариев — см. RUN_REPORT §6, статус NOT REPRODUCIBLE).
