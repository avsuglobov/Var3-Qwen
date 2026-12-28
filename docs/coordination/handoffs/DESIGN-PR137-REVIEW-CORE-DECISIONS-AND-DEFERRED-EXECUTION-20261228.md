# PR #137 — DESIGN review, recommendations and CORE decisions required

**Дата проверки:** 2026-12-28  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**PR:** [#137 — fix(ui-002): make skip link keyboard-visible and verify focus](https://github.com/avsuglobov/Var3-Qwen/pull/137)  
**Ветка:** `design/UI-002-skip-link-focus`  
**Проверенный HEAD:** `a38c296df54d87ca5875c4a78aeafc0d9b403a38`  
**Статус PR на момент проверки:** OPEN, не слит, base `main`.

## 1. Краткий вердикт

Работа DESIGN заметно продвинулась: на HEAD `a38c296df54d87ca5875c4a78aeafc0d9b403a38` отдельные Shell E2E, Operations E2E, security R4/R4b/R5, quality/typecheck/lint/Vitest/color checks/build и PostgreSQL 16/17 проверки прошли.

Однако полный UI E2E regression остаётся FAIL. Поэтому PR #137 **не принят и не готов к слиянию**. Два оставшихся блокера относятся к контрактам системной авторизации и публичного webhook/Tenant admission; DESIGN не должен самостоятельно менять эти backend/security-контракты.

**Решение по очередности:** до завершения генерального задания CORE со стороны Z.ai не запускать новую волну исправлений DESIGN и не выдавать параллельное задание CORE. Этот документ — зафиксированный план и handoff для последующего запуска, а не разрешение начать работы сейчас.

## 2. Проверенные GitHub доказательства

### PR и commit

- PR #137: https://github.com/avsuglobov/Var3-Qwen/pull/137
- Head SHA: `a38c296df54d87ca5875c4a78aeafc0d9b403a38`
- PR открыт, не слит; ветка и base соответствуют ожидаемым.
- В метаданных PR указано 19 изменённых файлов, 56 коммитов. Это шире исходного UI-002 diff из описания PR; перед финальной приёмкой необходимо проверить актуальный diff и объяснить накопившиеся изменения/их принадлежность.
- Описание PR содержит устаревшие baseline/head сведения и старую отметку, что dedicated shell acceptance не запускался. Необходимо обновить PR description по фактическим результатам после финального цикла.

### CI run с полным UI regression

Run: https://github.com/avsuglobov/Var3-Qwen/actions/runs/52234927309

На момент чтения jobs:

- UI Operations E2E — SUCCESS.
- Quality, tests (PostgreSQL), eval:ai, production build — SUCCESS.
- Security E2E R4/R4b/R5 — SUCCESS.
- PostgreSQL 16 entitlement — SUCCESS.
- PostgreSQL 17 entitlement — SUCCESS.
- UI Shell E2E — SUCCESS.
- Complete UI E2E regression suite (remaining suites) — FAILURE.
- Full UI Audit P1a-P5 + Accessibility / audit capture — IN_PROGRESS на момент чтения списка jobs; требуется проверить его окончательное состояние отдельно.

Упавший job: https://github.com/avsuglobov/Var3-Qwen/actions/runs/52234927309/job/161530953603

### Отдельный PR workflow

Run https://github.com/avsuglobov/Var3-Qwen/actions/runs/52234935914 завершился SUCCESS, но в нём проверялись только миграции и интеграционные тесты на PostgreSQL 16 и 17. Он **не заменяет** полный UI regression run и не снимает его FAIL.

## 3. Подтверждённые результаты и блокеры

### 3.1. Этап 18 — auth / создание viewer

По логу полного UI E2E:

**Успешно:**
- open/unlocked mode и PIN gate;
- изоляция cookie/сессий;
- migration screen без sidebar;
- отказ при неверном PIN;
- валидный PIN создаёт migration session;
- создание первого администратора отключает PIN и переводит систему в users mode;
- неверный пароль отклоняется;
- повторный вход администратора подтверждён сервером;
- обычная admin-сессия не получает системные reset и Tenant debug полномочия без соответствующего контекста/grant.

**Блокер:**
- создание `viewer1` получает HTTP 503 с сообщением о временной недоступности проверки полномочий Platform Operator.
- E2E явно фиксирует: `BLOCKED: viewer1 provisioning requires CORE-approved user-management permission / Platform Operator test identity`.
- Последующие Lead/Task seed и viewer read-only checks не выполнялись. Это не timeout и не основание увеличивать таймаут.

### 3.2. Этап 34 — публичный HTTP webhook

**Успешно:**
- UI создания webhook;
- секрет показывается один раз и далее маскируется;
- локальные уведомления и статусы;
- экспорт и приём тестового export payload;
- удаление webhook из UI.

**Блокер:**
- реальный HTTP receive: запрос без секрета вернул 404 вместо ожидаемого 401;
- запрос с валидным секретом вернул 404 вместо ожидаемого 200.

В проверенном job окружение использует `AIWS_DB_DRIVER=file`, изолированный `AIWS_DATA_DIR` и `AIWS_E2E_LOCAL_ONLY=1`. По ранее зафиксированному техническому анализу публичный route сначала разрешает webhook через Tenant/Workspace admission; file-backed fixture не доказывает существование durable active Tenant с mapped non-default Workspace. Нельзя обходить этот guard, подменять Tenant mapping или ослаблять проверку секрета ради зелёного теста.

## 4. Что DESIGN должен сделать после завершения Z.ai

Это будущая последовательность; до завершения CORE/Z.ai её не запускать.

1. Повторно проверить live PR #137, ветку, HEAD SHA и все изменения после текущего baseline.
2. Получить от CORE письменный handoff с утверждёнными контрактами и тестовыми предпосылками для обоих блокеров.
3. Проверить, что решения CORE реализованы и доступны в целевой ветке/интеграционной базе; не предполагать их наличие по одному сообщению.
4. Для этапа 18 использовать только утверждённый CORE способ получить допустимый контекст управления пользователями и тестовую идентичность. Не создавать фиктивные Platform Operator grants и не менять смысл ролей.
5. Восстановить полный сценарий viewer provisioning, затем Lead/Task fixtures и viewer read-only проверки; доказать, что downstream проверки действительно выполняются.
6. Для этапа 34 согласовать с CORE отдельный PostgreSQL-backed E2E fixture с durable active Tenant и mapped non-default Workspace, если именно такой fixture будет одобрен для тестового контура.
7. Проверить ожидаемые HTTP-коды 401/200 на настоящем публичном HTTP route; отдельно оставить проверки UI/local notification. Не считать локальные UI-события доказательством публичного HTTP receive.
8. Не менять auth, sessions, Platform Operator grants, Tenant/Workspace mapping, RBAC или webhook admission semantics в зоне DESIGN.
9. Не удалять assertions, не использовать skip/only/quarantine/continue-on-error, не увеличивать таймауты вместо устранения причины и не ослаблять пороги.
10. Повторить полный обязательный CI на итоговом SHA, включая UI Shell, Operations, Complete UI E2E regression, security, quality/build, PostgreSQL 16/17 и Full UI Audit + Accessibility. Проверить aggregate required gate.
11. Обновить PR description и отчёт фактическими SHA, run/job URLs и итоговыми результатами. Не заявлять PASS, если хотя бы один обязательный gate не прошёл.
12. При неразрешённом внешнем/архитектурном блокере остановиться на точном evidence-based handoff, не обходить защиту.

## 5. Решения и действия, которые требуются от CORE

CORE должен принять и документировать следующие решения после завершения текущего задания Z.ai.

### A. Auth / этап 18

1. **Контракт миграции и первого администратора:** зафиксировать поддерживаемые состояния migration PIN, setup-only session и обычной admin session; определить, какие действия разрешены до и после выбора Workspace.
2. **Пользовательское администрирование:** определить точный permission model для `/api/auth/users`: является ли это Platform Operator-only операцией, Tenant-admin операцией или поддерживается отдельный ограниченный путь; описать границы полномочий и ожидаемые HTTP-ответы.
3. **Platform Operator test identity:** определить, как тестовый контур законно получает отдельную тестовую идентичность/грант Platform Operator, кто/что её создаёт и как исключить её из обычной пользовательской admin-сессии. Не использовать production identity и не выдавать системные полномочия обычному admin.
4. **Workspace selection:** зафиксировать ожидаемый путь выбора/привязки Workspace после миграции и входа, а также поведение Tenant APIs до выбора Workspace.
5. **Viewer fixture:** определить безопасный, повторяемый способ создать viewer и связать его с допустимым Tenant/Workspace контекстом, не подменяя RBAC.
6. **Downstream fixture:** определить валидные Lead/Task test fixtures и ожидаемые read-only ограничения viewer.
7. **Reset/debug:** подтвердить отдельный permission contract для системных reset и Tenant debug; тест должен доказывать отсутствие этих полномочий у обычной admin-сессии.

### B. Webhook / этап 34

1. Подтвердить точный admission contract публичного webhook route: необходимые состояния Tenant, Workspace mapping, webhook ownership/status и порядок проверки секрета.
2. Решить, какой тестовый backend допускается для проверки публичного receive. Если file driver принципиально не может представить durable Tenant authorization, не имитировать её файловым fixture.
3. Если нужен PostgreSQL, утвердить изолированный ephemeral PostgreSQL CI fixture (версия/инициализация/миграции/seed/cleanup) и минимальные синтетические данные.
4. Утвердить тестовую идентичность и способ создать active Tenant с mapped non-default Workspace без production данных, реальных клиентов и live integrations.
5. Подтвердить ожидаемые статусы: отсутствие/невалидность секрета — 401 согласно контракту; валидный секрет и допустимый Tenant/Workspace — 200 согласно контракту. Если контракт намеренно иной, документировать решение и обновить acceptance criteria согласованно, не подгоняя тест под случайный 404.
6. Разделить доказательства: UI lifecycle/notifications, outbound export и inbound public HTTP receive — три самостоятельных набора проверок.

### C. Общие границы и интеграция

- CORE владеет auth/session, Platform Operator, RBAC, Tenant/Workspace, DB fixture и публичным webhook admission.
- DESIGN владеет UI и UI E2E в пределах согласованных контрактов.
- Любое изменение контракта должно сопровождаться тестами, документацией и handoff; нельзя «чинить» тест изменением ожиданий без архитектурного решения.
- Не подключать TM, не активировать SaaS routes и не применять TC-W4-001 без соответствующих отдельных approvals и утверждённых Tenant–Workspace mappings.
- Только synthetic data и изолированные GitHub-hosted CI runners; никаких production/customer данных, live платежей, реальных секретов или deploy.
- Не выполнять merge PR #137 до отдельной приёмки всех обязательных проверок.

## 6. Условие запуска после Z.ai

Новая работа по этому handoff начинается только после того, как Z.ai завершит генеральное задание CORE и предоставит:
- итоговый SHA и список затронутых PR/веток;
- отчёт о выполненных этапах и нерешённых блокерах;
- конкретные решения/изменения по auth, Workspace selection, Platform Operator/user management;
- конкретное решение/fixture по Tenant-backed public webhook E2E либо формально подтверждённый blocker;
- ссылки на GitHub Actions runs/jobs и результаты обязательных проверок.

После этого координатор повторно сверяет live состояние репозитория и только затем запускает следующий согласованный цикл DESIGN/CORE. Этот документ сам по себе не является разрешением на запуск, merge или изменение security semantics.

## 7. Итоговый статус на момент фиксации

- PR #137: OPEN, not merged.
- Проверенный HEAD: `a38c296df54d87ca5875c4a78aeafc0d9b403a38`.
- Full UI E2E regression: FAIL.
- Shell/Operations/security/quality/build/PG16/PG17: PASS в указанном run.
- Full UI Audit + Accessibility: IN_PROGRESS на момент чтения job list; финальный статус требуется перепроверить.
- Auth stage 18: CORE decision/fixture required.
- Public webhook stage 34: CORE-approved Tenant/Workspace + PostgreSQL fixture decision required.
- Next action: WAIT for Z.ai CORE completion; then revalidate live state before any new execution.
