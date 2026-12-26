# Известные риски и вопросы

## Актуальный реестр рисков — 2026-12-26 21:32 UTC+07

| ID | Приоритет | Текущий статус | Основание / бизнес-последствие |
|---|---:|---|---|
| R-STORAGE | P1 | Открыт | CORE review и SAAS_ARCHITECTURE_DECISIONS фиксируют process-local state/write-behind и отсутствие доказанной multi-instance durability; до решения Storage topology нельзя обещать надёжную работу нескольких экземпляров. |
| R-SESSION | P1 | Открыт | Не завершена cross-instance session visibility/expiry/revoke/rotation acceptance. |
| R-TENANT-MAP | P1 | Открыт | Реальная owner-approved Tenant→TC Tenant mapping и Data Owner package TC-0201..TC-0205 отсутствуют; legacy TEXT IDs не преобразуются автоматически в UUID. |
| R-TENANT-FENCE | P1 | Открыт | Нужна единая проверка Tenant status, membership, mapping и generation_epoch на всех protected routes/background paths. |
| R-AUTHZ | P1 | Открыт | Полная route × method × principal × scope × permission матрица и негативные cross-Tenant/cross-Workspace сценарии ещё не приняты. |
| R-UI-ACCEPT | P1 | Открыт | 53 сценария CORE+UI acceptance plan остаются NOT RUN; UI audit capture #51954920422 не является полным сквозным аудитом. |
| R-AI-BILLING | P1 | Открыт | W-4 contracts merged, но monetized AI provider integration, canonical accounting authority и live payment activation не подтверждены. |
| R-COORD-BASE | P1 | Блокирует запуск задач | Task branches на ddabd940 отстают от main на 4 docs-only commits; prompts требуют остановки при mismatch. Coordination baseline и branch matrix содержат устаревшие refs/HEAD. |
| R-GITHUB-GOV | P2 | Требует проверки | Все refs возвращают protected=false; rulesets endpoint пустой; branch-protection API 403. Эффективные required reviews/status checks не подтверждены. |
| R-SUPPORT | P2 | Ограничен | Support UI read-only; notificationDispatchEnabled=false, read/ack и реальная dispatch semantics не подтверждены. |

### Снятый технический blocker
Старая ошибка PL/pgSQL ambiguous column aggregate_sequence на W-4 HEAD a4c9abb больше не является текущей: финальный W-4 HEAD f841bed6 прошёл disposable PG16/PG17 acceptance (#51952256497/#51952256487), а merged main CI также прошёл. Исторический failure сохраняется ниже как история, но не отмечается как активный дефект.

Статусы выше не означают, что все риски подтверждены runtime-испытанием; это текущие блокеры/непроверенные ворота по GitHub и актуальным owner/architecture documents.


**Срез:** 2026-12-24 · main before owner-doc correction: 64b4c9a1bace31e784838973793bd8bfae08e39d · application-code snapshot: 5adcc7090e6a0f963cb397783fe535b463f42b52

> Реестр включает подтверждённые статусные пробелы и прежние статические находки. Это не утверждение, что каждый пункт — подтверждённая уязвимость. Старые AI-находки не перепроверены целиком на текущем HEAD.

## Подтверждённые статусные блокеры
| ID | Риск / пробел | Приоритет | Текущий статус | Что нужно для закрытия |
|---|---|---:|---|---|
| SAAS-01 | Tenant isolation не принята на полном request surface / operational migration | P1 | W-3.1 PR #123 merged; route guard inventory и ограниченные PG16/17 checks PASS; owner mapping и migration/cutover открыты | Owner-approved mapping, end-to-end live isolation по полному surface и operational acceptance |
| SAAS-02 | Workspace → Tenant mapping не утверждён/не доказан | P1 | PR #123 merged; analyzer остаётся read-only, реальная карта не создана и не утверждена | Сверка входных форматов, полный инвентарь, ручной review и owner-approved карта |
| SAAS-03 | Entitlements могут быть контрактом без runtime enforcement | P1 | Требует интеграционной проверки | Проверки на каждом защищённом API и write path |
| BILL-01 | AI usage reserve/settle и ledger не доказаны | P1 | Требует проверки | Атомарные транзакции, конкурентные тесты, идемпотентность |
| BILL-02 | Полный платёжный путь и подписки не подтверждены | P1 | Не подтверждено | Sandbox payment lifecycle и reconciliation |
| UI-01 | Полный UI-аудит не завершён | P1 | PR #119/#120 Draft; combined CI и screenshot acceptance не подтверждены | Надёжный harness, полный audit итогового integration SHA и ручная визуальная приёмка |
| OPS-01 | Собственный staging/production не принят | P1 | Не подтверждено | Реальная среда, rehearsal, rollback/restore и owner acceptance |
| OFQ-01 | Критические операции OFQ-1 не разрешены | Critical | DENY-BY-DEFAULT / DISABLED | Внешний WORM provider, независимый hold, review, операционная приёмка |
| F02-01 | Полная F-02 rehearsal acceptance не установлена | P1 для critical enablement | Ubuntu Server startup reported; full acceptance not established | Identity/TLS/live connection/anti-replay/restart/STOP на реальном host |

| SAAS-04 | Не все проверки PR #123 означают полную приёмку | P2 | На HEAD b7a5938: 26/27 check-runs success, 1 UI-аудит skipped; 1 296/1 296 tests и W-3.1 PG16/17 suite PASS | Отдельно закрыть owner mapping, полный request-surface, provisioning и operational acceptance; не считать skipped аудит PASS |
| UI-02 | Пересечение source UI PR и integration PR | P2 | #107–#111 остаются открытыми; часть изменений переносилась через #115–#117 в #119 | Сверить ancestry и diff; принять один согласованный набор |

## Риски AI-контура из прежнего статического аудита
| ID | Риск | Приоритет прежнего аудита | Статус |
|---|---|---:|---|
| AI-01 | Неатомарное резервирование AI-ресурсов | P1 | Требует повторной проверки |
| AI-02 | Неединый учёт платных AI-операций (LLM/STT/search) | P1 | Требует повторной проверки |
| AI-03 | Неполный коммерческий биллинг/активация тарифов | P1 | Полный путь не подтверждён |
| AI-04 | Доверие к передаваемой истории диалога | P1 | Требует повторной проверки |
| AI-05 | Неполное маскирование персональных данных | P2 | Требует повторной проверки |
| AI-06 | Неунифицированные тайм-ауты | P2 | Требует повторной проверки |
| AI-07 | Повторные операции и двойные расходы | P2 | Требует повторной проверки |
| AI-08 | SSRF через адрес провайдера | P2 | Требует повторной проверки |
| AI-09 | Потеря мультимодального содержимого | P2 | Требует повторной проверки |
| AI-10 | Неточность аналитики usage | P2 | Требует повторной проверки |

## Что не считать блокером обычного SaaS merge
PR #121 разделяет две дорожки:
- обычное SaaS-развитие может идти при соблюдении применимых CI, безопасности обычного кода и сохранении W-1/W-2.1.1c контрактов;
- включение критических OFQ-1 операций требует отдельного внешнего аудита, hold и операционной приёмки.

Отсутствие WORM provider и critical execution hold не является автоматическим запретом на обычную SaaS-разработку. Но критическое исполнение должно оставаться выключенным.

## Методика закрытия риска
Нужны точная версия кода; тесты именно на этом SHA; независимая проверка, если требуется; доказательство на целевой среде для эксплуатационных утверждений; явное решение владельца. «Есть код», «тест прошёл», «внешне принято» — разные статусы.

## Новые runtime-находки 2026-12-22 (PR #125, run-001)

Источник: `audit/comprehensive-runtime-verification-2026-12-22`, HEAD `c1d26c1c7993c800e7397af120ef21c2ad6a592e`; код не менялся, PR открыт и не слит.

| ID | Приоритет | Подтверждённый факт | Статус / критерий закрытия |
|---|---|---|---|
| AUDIT-001 | Medium | GET/POST `/api/auth/users` возвращает `passHash/passSalt`; при 2FA возможны `backupCodes`. | CONFIRMED; явный allowlist DTO + тест отсутствия секретных полей. |
| AUDIT-002 | High | TAC keyring обязателен для старта, но переменные отсутствуют в `.env.example`, а собственный e2e harness запускает сервер без них. | CONFIRMED; документация запуска + TAC env в harness + успешный чистый запуск. |
| AUDIT-003 | Medium | 5 браузерных наборов имеют FAIL/timeout; часть ожиданий устарела, часть фиксирует реальные a11y-дефекты. | CONFIRMED; сверить счётчики, обновить тесты и отдельно закрыть a11y. |
| AUDIT-004 | Low | `tac-keys.test.ts` падает без живого PostgreSQL (`ECONNREFUSED`). | CONFIRMED; разделить unit/integration или добавить корректный skip guard. |
| AUDIT-005 | Medium | Пользователь без membership после login попадает в default namespace и получает доступ к legacy-данным. | CONFIRMED; fail-closed для пустого membership или явно системный read-only default. |
| AUDIT-006 | Medium | При холодном membership-role cache код может использовать глобальную роль вместо роли membership. Полный restart-сценарий не выполнен. | CONFIRMED по коду, runtime частичный; fail-closed lookup/warm-up + restart-тест. |
| AUDIT-007 | Low | Внешний `BASE_URL` оставляет `server=null`, но финализатор вызывает `server.kill()`. | CONFIRMED; null-safe финализатор + повторный e2e прогон. |

### Дополнительный CI-сигнал, требующий исправления

UI-аудит run [#51073233102](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51073233102), SHA `54e889a00f2d5665875eb531f67e792455d01681`: job завершился success, хотя лог содержит `P1b: fail=1` (agents в среде B) и `P5: fail=1` (не получен 2FA secret). Это не новый ID из DEFECT_REGISTER, но подтверждённый разрыв между внутренними результатами и итоговым exit code. До исправления зелёный статус UI-аудита не доказывает прохождение всех фаз.

## Сверка рисков после обновления PR #123 — 2026-12-22

Между проверенной базой run-001 `main@16d9470c` и текущим `main@1cb332246507862bf211b7aee2ac3af96dfcc19a` влито 14 коммитов только в `docs/owner/`; код приложения не менялся. Поэтому runtime-находки run-001 по коду main не считаются закрытыми.

- **AUDIT-001 — исторический статус до merge PR #123.** В main после merge находится W-3.1 implementation; текущую исправленность AUDIT-001 нужно оценивать по фактическому DTO и регрессионным тестам на main, не по прежнему branch snapshot.
- **AUDIT-002 — остаётся CONFIRMED.** В PR #123 `web/instrumentation.ts`, `web/e2e/lib/harness.mjs`, `.env.production.example` и `web/.env.example` совпадают с main; TAC-keyring не описан в deployment env/harness. Эфемерный keyring в CI не устраняет пробел документации.
- **AUDIT-003 / AUDIT-007 — не закрыты.** UI audit run #51073233102 завершил job success, хотя лог содержит P1b fail=1 и P5 fail=1; для внешнего `BASE_URL` нужен отдельный regression-тест финализатора.
- **AUDIT-004 — не закрыт полностью.** На PR #123 CI тестовый контур с PostgreSQL прошёл, но это не доказывает переносимость теста без DB и не заменяет runtime tenant-isolation.
- **AUDIT-005 / AUDIT-006 — требуют runtime-проверки.** PR #123 добавляет Tenant context/control-plane и проверки membership, но на текущем HEAD нет доказательства поведения в PostgreSQL runtime и после рестарта процесса.
- **SAAS-04 — уточнён.** На `4a7511f0415f` 22/23 check-runs success, 1 skipped; UI-аудит skipped. Старые 9 failed tests относятся к предыдущему HEAD `5ebe59d631fc`, а не к текущему.


## Обновление рисков — 2026-12-22 15:18 UTC

### W-3.1: новое доказательство, но не полная приёмка

На PR #123 HEAD `b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8` подтверждены 1 296/1 296 тестов, 103/103 test files и W-3.1 live PostgreSQL integration 8/8 на PG16 и 8/8 на PG17 ([CI #51090405977](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51090405977), [PG run #51090406149](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51090406149)). Это было ограниченное branch-level доказательство до merge. PR #123 позднее merged; OAD-01 mapping, полный request surface, provisioning, migration/cutover и эксплуатационная приёмка остаются отдельными проверками.

### Независимый Block A audit package — ветка без PR

Ветка `audit/block-a-independent-security-audit-publication` (HEAD `5574cc9599af463fda2eb1f46435f65cf96c19e5`, 20 ahead / 91 behind main, 24 файла) содержит 7 findings F-01…F-07. Кодовая сверка с текущим main обнаружила последующие реализации, соответствующие F-01/F-02 (table-level ACL guards + regression probes), F-03 (BOM-less UTF-16 decoder + tests), F-04 (TLS через `pg_stat_ssl` + tests) и F-05 (runner version 0.2.0 в Python и SQL). Это code-level evidence, не самостоятельная повторная audit acceptance. F-06/F-07 остаются review items. В отчёте есть арифметическая несогласованность: F-03 и F-05 оба LOW, но summary указывает только один LOW. Отчёт и ветка не слиты в main.

### Исторический P0 blob-GC hotfix

Ветка `hotfix/prefs-gc-p0` не требует отдельного P0 исправления в main: соответствующий guard уже присутствует в `web/lib/server/storage/postgres.ts`, а regression suite — в `web/tests/postgres-blob-gc.test.ts`. Основание: PR [#60](https://github.com/avsuglobov/Var3-Qwen/pull/60), merge-side commit [744267c](https://github.com/avsuglobov/Var3-Qwen/commit/744267cc4244efc661af5025a15ccd9c607f6e01). Исходная ветка без PR стала содержательно избыточной; удаление/архивирование требует отдельного решения владельца.

## Пересмотр статусов после merge PR #123 — 2026-12-23

- **SAAS-01 уточнён:** W-3.1 Tenant Control Plane merged в main через PR #123. Снята формулировка «PR #123 Draft». Полная owner-approved Workspace→Tenant mapping, миграция и production/staging acceptance остаются открытыми.
- **SAAS-02 уточнён:** базовые Tenant resolver/control-plane и route guards находятся в main. Это не доказывает завершение всех operational paths, legacy mapping и Tenant-scoped Workspace provisioning; W-3.1 оставляет POST /api/workspaces fail-closed 409 до W-4.
- **SAAS-03 / BILL-01 / BILL-02:** PR #127 заявляет entitlements, subscription lifecycle, AI usage contracts и TX-1/TX-2, но остаётся Draft; его проверки queued. Эти возможности не считаются принятыми в main.
- **AUDIT findings:** PR #125 и #128 merged как документы аудитов. Публикация finding не является исправлением. Сверять каждую находку с текущим main и последующими merge отдельно; не сохранять старое утверждение «PR #123 не слит» как актуальное.
- **OFQ-01:** critical execution остаётся DENY-BY-DEFAULT / DISABLED.
- **TRIAL-01:** повторный Trial abuse protection описан в OAD-TCP-01 как будущая архитектура; реализация не подтверждена.

## Актуализация рисков и аудита — 2026-12-23 14:43 UTC
| Риск / пробел | Статус | Бизнес-последствие / доказательство |
|---|---|---|
| W-4 PR #127 diverged от main | Подтверждено | 314 ahead / 287 behind, 118 файлов; возможны конфликты и двойная приёмка. |
| CI W-4 на текущем HEAD | Не проверено | 14 runs action_required, 0 check-runs, job records отсутствуют. |
| Legacy Workspace → Tenant mapping | Открыто | W-3.1 resolver есть в main, но owner-approved mapping, sanitized export и migration/cutover не подтверждены. |
| Workspace provisioning | Открыто в main | POST /api/workspaces остаётся fail-closed (409) до атомарного Tenant provisioning; W-4 реализация в Draft branch. |
| TC/TAC/TM route adoption | Открыто | Нужны target rows, approved mappings, deployment TAC, migration и отдельный pool; business routes не переведены на TM. |
| AI credits / billing | Частично реализовано в W-4 branch | Raw LLM token usage Tenant-scoped, но токены не конвертируются в credits; STT/search, settlement, expiry и correction workflow не завершены. |
| Payment provider / charges / refunds | Не включено | Нет подтверждённого live provider, checkout, webhook, charge, refund или published plan values. |
| Product blocks 11–14 | Приняты как требования, не реализованы | Нет подтверждения полного assistant builder/KB, support SLA/incident operations, onboarding/migration package или legal/payment lifecycle. |
| SLA / retry / refunds / legal | Решение владельца требуется | Не заданы availability/SLA percentages, retry schedule/grace duration, universal refund rule и legal wording. |
| AUDIT-002 TAC keyring documentation | Открыто | DEPLOY.md не описывает AIWS_TAC_KEYRING_PATH / AIWS_TAC_ENV; .env.production.example содержит только AIWS_MASTER_KEY; web/.env.example не содержит TAC keyring variables. |
| AUDIT-003 / AUDIT-007 harness and e2e drift | Требует повторной проверки | PR #124 изменил UI/audit tooling, но полный повторный audit run на текущем main HEAD не найден. |
| F-06 / F-07 Block A | Открытые design-review items | Server-side target registry/identity authority и независимый challenge authority не подтверждены. |
| OFQ-1 critical execution / Phase 1 | DISABLED / BLOCKED | Нет внешнего WORM provider, independently controlled hold и server-side composition. |
| Ubuntu production rehearsal | Частично выполнено | PG16/PG17 disposable tests есть, но VM/systemd boot/restart и полный happy-path attestor не приняты. |
| Deployment documentation drift | Подтверждено | DEPLOY.md всё ещё описывает single-company / no-multitenancy deployment, что расходится с W-3.1 SaaS control-plane code. В этом обновлении файл не менялся. |

### Уточнение статусов старых audit findings
- **AUDIT-001:** code-level fix подтверждён в main — /api/auth/users использует explicit public DTO; чувствительные hash/salt/backup-code поля исключены.
- **AUDIT-004:** test now has skipIf(!databaseUrl); main CI запускает PostgreSQL service.
- **AUDIT-005/006:** PR #123 добавил durable Tenant resolver, fail-closed membership checks и запрет global-role fallback для Tenant data; это не заменяет owner mapping и operational cutover.
- **AUDIT-002:** остаётся открытым по deployment documentation; проверены DEPLOY.md, .env.production.example, web/.env.example.
- **AUDIT-003/007:** не объявлять закрытыми без свежего полного UI/e2e run на точном main SHA.
- **Block A F-01…F-05:** code-level follow-up находится в main; независимая повторная приёмка не подтверждена.

## Сверка аудиторских рисков с текущим main — 2026-12-23 15:11 UTC

### Code-level remediation, найденные в main

| Finding | Подтверждение в коде / SHA | Текущий вывод |
|---|---|---|
| AUDIT-001 — утечка passHash/passSalt | `web/app/api/auth/users/route.ts`: явный `PublicUser` DTO с полями id/login/role/createdAt; fix [5b08d1e](https://github.com/avsuglobov/Var3-Qwen/commit/5b08d1ea489ae9abf47ce77b1f01c67e4aca849b). | Code-level fix присутствует; исходный finding сохраняется как исторический, повторный независимый security review после fix не найден. |
| AUDIT-004 — tac-keys требует PostgreSQL | `web/tests/tac-keys.test.ts` использует `it.skipIf(!databaseUrl)`; файл добавлен в [21fa837](https://github.com/avsuglobov/Var3-Qwen/commit/21fa8378b85b70593cf24cef5025c9e8a008834c). | Skip guard присутствует; текущий main CI с PostgreSQL завершился успешно. Исторический сбой не переносить на текущий HEAD без повторного воспроизведения. |
| AUDIT-005/006 — default namespace и cold membership role | W-3.1 fixes [5b08d1e](https://github.com/avsuglobov/Var3-Qwen/commit/5b08d1ea489ae9abf47ce77b1f01c67e4aca849b), [38887b7](https://github.com/avsuglobov/Var3-Qwen/commit/38887b7a8d7efa74e44d916eacc2c25558efef5b), [5febef5](https://github.com/avsuglobov/Var3-Qwen/commit/5febef5b5cd81cac451269bf4f5156ce2b181487). | Code-level fail-closed / Tenant authorization fixes находятся в main; это не подтверждает production cutover и полную PostgreSQL эксплуатацию. |

### Block A — findings F-01…F-07

| Finding | Текущее подтверждение | Статус |
|---|---|---|
| F-01/F-02 — runtime ACL drift | `ofq1_corrective_routine_install.sql` проверяет собственный function ACL и table-level ACL защищённых таблиц; commits [694e8f2](https://github.com/avsuglobov/Var3-Qwen/commit/694e8f21335f56090d0ec27af119e26a461ee5ba), [72b33f3](https://github.com/avsuglobov/Var3-Qwen/commit/72b33f335da1dda5a16953ef786ba764752f3af5), regression tests [532e52b](https://github.com/avsuglobov/Var3-Qwen/commit/532e52b0cbf65723bf8cacdca5241202f1818139). | Code-level remediation в main; независимая повторная приёмка после fix не найдена. |
| F-03 — BOM-less UTF-16 | Decoder `_bomless_utf16_view` в `tac09_artifact_audit.py`; [80a8917](https://github.com/avsuglobov/Var3-Qwen/commit/80a89177c9c3a5c940e65cab3f0f2d9640841f7e). | Code-level remediation в main. |
| F-04/F-05 — TLS attestor / runner_version | `_require_postgresql_tls` использует `pg_stat_ssl`; SQL/Python version parity `0.2.0`; [9449520](https://github.com/avsuglobov/Var3-Qwen/commit/9449520fa594594c36ec3569b98238b0b377384f). | Code-level remediation в main; реальная Ubuntu VM/systemd happy-path rehearsal не подтверждена. |
| F-06 — server-side target identity registry | Routine валидирует формат `target_identity`, но не использует серверный registry как независимый источник authority. | Открытый design/architecture item. |
| F-07 — self-issued challenge | Attestor генерирует challenge локально и немедленно потребляет его в том же процессе. | Открытый design/architecture item; независимая challenge authority отсутствует. |

### Операционные и документационные риски

- AUDIT-002 остаётся открытым. `DEPLOY.md` внутренне противоречив: строка 9 говорит, что PostgreSQL/multi-instance вне объёма и один инстанс обслуживает одну компанию, тогда как строки 87 и 224 описывают PostgreSQL multi-tenant контур. При этом `DEPLOY.md`, `.env.production.example` и `web/.env.example` не документируют обязательные `AIWS_TAC_KEYRING_PATH` и `AIWS_TAC_ENV`.
- AUDIT-003/AUDIT-007 не закрывать по одному зелёному CI: текущий main run включает security E2E R4/R4b/R5, но не доказывает полный UI audit/harness regression suite после PR #124.
- Phase 1 OFQ-1 (внешний WORM provider, независимо контролируемый hold, серверная композиция permit/audit/hold) не подключена; critical EXECUTE остаётся disabled. Ubuntu VM/systemd rehearsal не подтверждена.
- В main CI [#51363837382](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51363837382) job прошёл, но лог `postgres-tenancy.test.ts` содержит `Cannot use a pool after calling end on the pool` в сценарии W-3.1 live PostgreSQL. Это warning/diagnostic, не failed check; требуется выяснить, не происходит ли фоновая запись после закрытия пула.
- В Block A `FINDINGS.md` и summary audit report расходятся по числу LOW findings; исторические audit-файлы не переписывать задним числом.

---

## Новые/обновлённые статусные риски — 2026-12-24 14:22 UTC

| ID | Риск / пробел | Приоритет | Подтверждённое состояние | Критерий закрытия |
|---|---|---:|---|---|
| W4-CI-01 | W-4 final HEAD не проходит обязательный CI | P1 | На `2bc2eb69`: CI run #51602458853 failed на Vitest all-suites; W-0.1 migration integration failed на PG16 и PG17 (#51602458826). Job logs API вернул 404; точный assertion неизвестен. | Получить полные логи, исправить первопричину, повторить CI и migration matrix на синхронизированном final HEAD. |
| W4-SYNC-01 | W-4 сильно разошлась с main | P1 | 513 ahead / 289 behind, 140 файлов; merge base `f3fb58b`. PR #127 остаётся Draft, 0 reviews/comments. | Sync/rebase, повторный compare, migration/schema review и полный final-head CI; затем отдельное owner review. |
| UI-01 | UI audit ещё не принят | P1 | UI-frontend 93 ahead / 0 behind, нет PR. Run #51603468604 выполняется; предыдущий #51596033374 failed на command-palette dialog timeout. | Успешный свежий full audit, просмотр artifacts/findings, ручные keyboard/screen-reader checks и owner acceptance. |
| UI-WF-01 | Пересечение UI и W-4 в workflow | P2 | Единственный общий path: `.github/workflows/ui-audit.yml`; UI добавляет TAC keyring/a11y E2E, W-4 меняет PR skip condition. | Проверить combined workflow diff и ручной dispatch/PR behavior до любого merge. |
| GOV-01 | Эффективная защита веток не подтверждена | P2 | Branch API возвращает `protected=false` для всех 3 refs; branch-protection endpoint недоступен (403), ruleset enforcement не проверено. | Проверить в GitHub Settings → Rules/Branches, что main защищена требуемыми review/status checks. |

Не трактовать 24 успешных W-4 check-runs как полный PASS: на текущем HEAD остаются два failed migration checks и отдельный failed CI workflow. Успешные TC/TX PG16/PG17 и provisioning checks подтверждают только их собственный scope.

---

## Корректировка branch distance — 2026-12-24 14:33 UTC

- W4-SYNC-01: current compare main@f1b78 — 513 ahead / 294 behind; после этой docs-only записи ожидаемо 513/295.
- UI-01: UI-frontend — 93 ahead / 5 behind; после этой docs-only записи ожидаемо 93/6. Run #51603468604: P1b in progress, Stage D не принят.
- Дополнительные behind commits — owner-documentation only; application code snapshot остаётся 5adcc709.

---

## Финальная сверка — 2026-12-24 14:36 UTC

- Main HEAD до этой owner-doc коррекции: 64b4c9a1bace31e784838973793bd8bfae08e39d; application-code snapshot: 5adcc7090e6a0f963cb397783fe535b463f42b52. Текущая корректировка создаёт ещё один docs-only commit; ожидаемый main history после неё — 1 469 commits.
- Branch compare относительно main@64b4: UI-frontend 93 ahead / 6 behind (45 files); W-4 513 ahead / 295 behind (140 files). После текущего docs-only commit expected: UI 93/7, W-4 513/296.
- UI audit #51603468604: full build и P1a success; сейчас выполняется P2; последующие фазы и keyboard/a11y E2E ещё pending.
- W-4: PR #127 Draft; CI Vitest failure #51602458853 и W-0.1 PG16/PG17 migrations failure #51602458826 остаются. 24/27 check-runs success, 2 failure, 1 skipped; logs API 404.
- Только owner-docs; код, тесты, workflow, инфраструктура, branches и PR не меняются.


---

## W-4 entitlement outbox — актуальный риск на 2026-12-25 14:55 UTC

| ID | Приоритет | Статус | Подтверждённый факт | Критерий закрытия |
|---|---|---|---|---|
| W4-ENT-01 | P1 | Open — exact-HEAD PG16/PG17 acceptance failed | На W-4 HEAD `a4c9abb` run [#51802685673](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685673) завершился failure в обеих matrix jobs: PG16 и PG17, 7/7 tests ERROR. Причина — `psycopg.errors.AmbiguousColumn: aggregate_sequence` в `transition_subscription`, запрос `SELECT status,aggregate_sequence,... FROM commercial.subscriptions`; имя совпадает с PL/pgSQL variable и column. Предыдущий SQL syntax defect на `19a1ff0` был исправлен, но текущая ошибка остаётся. | Устранить ambiguity; повторно выполнить оба outbox/projection PG16/PG17 jobs и полный CI на одном exact HEAD; все tests PASS. |

Другие проверки на том же HEAD завершились success: W-0.1 migrations #51802685756, TC/TX acceptance #51802685670, provisioning #51802685838/#51802685685 и Transactional Core security drift #51802685808. Это не закрывает W4-ENT-01.

Дополнительный UI gate: Stage B/C automated full audit прошёл, но отдельный Workspace unit-test run, физическое устройство, screen-reader review и backend lifecycle contract ещё не закрыты.

## Актуализация рисков — 2026-12-25 15:03 UTC

| ID | Приоритет | Статус | Подтверждённый факт | Критерий закрытия |
|---|---:|---|---|---|
| W4-ENT-01 | P1 | Open | На W-4 HEAD `a4c9abb` оба disposable outbox/projection jobs PG16/PG17 завершились failure: по 7 errors, `psycopg.errors.AmbiguousColumn: aggregate_sequence` в `transition_subscription`. [Run #51802685673](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685673). | Устранить SQL ambiguity; повторить оба PG matrix jobs и полный CI на одном exact HEAD. |
| W4-SYNC-01 | P1 | Open | W-4: 824 ahead / 301 behind main@201388, 179 файлов; PR #127 Draft, 0 reviews и 0 review comments. | Синхронизация, schema/diff review, полный exact-HEAD CI и отдельное owner approval. |
| UI-01 | P1 | Open | Full UI audit #51763294988 PASS на `5050e45`, но Workspace unit-test отдельно не запускался; device, VoiceOver/NVDA и backend lifecycle contract остаются открытыми. | Закрыть все четыре пункта и получить отдельную owner acceptance. |
| UI-WF-01 | P2 | Open | Единственный общий изменённый path UI/W-4 — `.github/workflows/ui-audit.yml`. | Совместный review и подтверждённое поведение dispatch/PR filters до merge. |
| DOC-W4-01 | P2 | Open | В W-4 tree `W4_IMPLEMENTATION_STATUS.md` говорит, что тесты после последних commits не запускались, а `W4_TC_ENTITLEMENT_OUTBOX_ACCEPTANCE_PLAN.md` остаётся design-only; фактический код и run #51802685673 уже существуют. | Отдельно синхронизировать документы самой W-4 ветки; этот owner-doc refresh не меняет W-4 branch. |
| GOV-01 | P2 | Requires verification | Branch refs показывают `protected=false`; rulesets endpoint пуст; branch-protection API вернул 403. | Проверить эффективные rules в GitHub Settings → Rules/Branches; пока не утверждать, что main защищена или не защищена. |

Не трактовать успешные W-4 TC/TX, migration, provisioning и security checks как закрытие W4-ENT-01: они проверяют другие части системы.
