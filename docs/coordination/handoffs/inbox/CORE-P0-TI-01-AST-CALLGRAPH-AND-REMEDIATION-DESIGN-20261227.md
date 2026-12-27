# CORE — P0 Tenant Isolation: AST call graph и remediation design

**Task ID:** CORE-P0-TI-01  
**Дата:** 2026-12-27  
**Роль:** CORE — Architecture, Security, Database, Storage, API and System Changes  
**Статус:** **BLOCKED — AST НЕ ВЫПОЛНЕН; remediation design подготовлен на основании ранее подтверждённых source-review фактов**  
**Целевой baseline:** `main@bf9391cc7f2c772fd0f2587098a0793fb3f18394`  
**Live Coordination HEAD до публикации:** `4246515ecd0ed62d0564ac011277d287a150e101`

## 1. Итог для владельца

Запрошенный AST-аудит не завершён. В текущей среде нет checkout репозитория и нет средства выделить удалённый runner/Codespace или выполнить произвольную команду в GitHub Actions. Поэтому не созданы TypeScript Program и TypeChecker, не получены AST callsites, не построен полный call graph.

При этом доступные предыдущие source-review материалы указывают на два приоритетных риска:
1. Cookie-session boundary (AUDIT-008): контекст Workspace устанавливается через `enterWorkspaceContext` внутри guard, после чего guard ожидает durable Tenant resolver и возвращает управление route handler. Полное исполнение Promise handler внутри единого `runWithWorkspace(validatedWorkspaceId, ...)` ранее не было доказано.
2. API v1 boundary (AUDIT-009): `guardV1` валидирует key-bound Workspace и устанавливает ALS context до возврата в `withV1`; затем wrapper ожидает handler. Полное выполнение handler и всех nested async consumers внутри explicit Workspace scope ранее не было доказано.

В Store facade ранее наблюдался fallback к `DEFAULT_WORKSPACE_ID`, если Workspace context отсутствует; также доступен raw driver, обходящий scoped facade. Это не доказывает, что каждый конкретный caller уязвим, но создаёт критическую поверхность, которую необходимо классифицировать по всем callsites.

**Вердикт:** AST **BLOCKED**; Tenant Isolation **NOT VERIFIED**; SaaS data admission **NO-GO**.

## 2. Baseline и проверка среды

Live refs проверены непосредственно перед подготовкой этого handoff:

| Ref | SHA | Статус |
|---|---|---|
| `main` | `bf9391cc7f2c772fd0f2587098a0793fb3f18394` | Совпадает с обязательным baseline |
| `Coordination` до публикации | `4246515ecd0ed62d0564ac011277d287a150e101` | Проверен |

Среда:
- `pwd` → `/`
- Node.js → `v22.16.0`
- npm → `10.9.2`
- Git → `2.47.3`
- `git rev-parse --show-toplevel` → `fatal: not a git repository`
- `getent hosts github.com` → адрес не получен
- Checkout Var3-Qwen в доступной файловой системе не найден.

По предыдущей проверке lockfile на обязательном baseline закрепляет TypeScript `5.9.3`; ранее обнаруженный глобальный TypeScript `5.8.3` не является допустимой заменой. В этом запуске `npm ci` не выполнялся: отсутствуют checkout и доступ к registry.

GitHub integration предоставляет чтение репозитория, файлов, деревьев, commits и Actions run/job/log/artifact metadata, а также публикацию файлов. Она не предоставляет удалённый shell, Codespaces, runner allocation, clone transport, package installation или workflow dispatch. Повторный запуск существующего workflow не позволяет внедрить требуемый scanner и не является заменой управляемого запуска.

## 3. Доказательство выполнения AST

| Требование | Фактический результат |
|---|---|
| Detached checkout точного SHA | NOT CREATED |
| `git rev-parse HEAD` в checkout | NOT RUN |
| `git status --porcelain` в checkout | NOT RUN |
| `npm ci` | NOT RUN |
| TypeScript 5.9.3 загружен из lockfile | NO |
| TypeScript Program | NOT CREATED |
| TypeChecker | NOT CREATED / NOT USED |
| Файлы, реально разобранные Compiler API | 0 |
| AST Store callsites | UNKNOWN / NOT MEASURED |
| Caller/callee symbols | UNKNOWN / NOT MEASURED |
| Route → service → Store graph | NOT BUILT |
| Worker/timer/callback graph | NOT BUILT |
| Resolved/unresolved AST edges | UNKNOWN / NOT MEASURED |
| Machine-readable AST manifests | NOT GENERATED |

Ноль разобранных файлов означает отсутствие запуска AST, а не отсутствие Store callsites. Исторические grep/manual inventory counts не являются AST-метриками и не переносятся в этот отчёт как результат.

## 4. Исходные доказательства и ограничения

Прочитаны:
- текущий CORE prompt `CORE-P0-TI-01-AST-CALLGRAPH-AND-REMEDIATION-DESIGN-20261227.md`;
- предыдущий handoff `CORE-P0-TI-00-AST-AND-ISOLATION-RESULT-20261227.md`;
- `docs/audits/AUDIT_MASTER_REPORT.md`;
- `docs/audits/DEFECT_REGISTER.md`;
- `docs/audits/TEST_ENVIRONMENT.md`;
- текущие Coordination mandatory gate и roadmap.

Предыдущие CORE source-review handoffs содержат следующие цепочки (не AST, повторно не трассировались в runtime):
- Cookie: `guardApi → enterWorkspaceContext → awaited durable Tenant resolver → updateWorkspaceContext → route handler → nested service → Store`.
- API v1: `withV1 → guardV1 → durable Tenant resolver → enterWorkspaceContext → awaited handler → Store`.
- Public booking: slug → approved Tenant mapping → `runWithWorkspace(mappedWorkspaceId)` → booking Store.
- Workflow scheduler: named Workspace jobs используют `runWithWorkspace`; empty-registry/default compatibility path ранее отмечен как потенциально context-free.
- Search sync: named Workspace restore использует scope; default compatibility restore ранее отмечен как context-free.
- Tenant resolver: control-plane lookup использует raw `getServerStore().driver` до установки Tenant request scope.

Исторический run-003, пересказанный в предыдущих handoffs, сообщал о межтенантных read/update/delete и попадании A/B/v1 записей в `workspace_kv(default, aiws-db-v2)`. Это историческое свидетельство, не воспроизведение на текущем runtime. Старый run-001 относился к file-driver и иному baseline; PostgreSQL Block A rehearsal — другой контур. Ни один из них не закрывает AUDIT-008/009 для текущего PostgreSQL production path.

## 5. Remediation design — предлагаемый порядок

Это архитектурный план для последующей реализации после завершения AST inventory и отдельного approval. Он не является разрешением менять продуктовый код.

### TI-01. Canonical awaited request boundary

**Цель:** весь Promise handler, включая nested services и все awaited операции, исполняется внутри одного явного Workspace scope.

Предлагаемый контракт:
- guard/authentication возвращает immutable validated context (Tenant ID, Workspace ID, membership/grant epoch, actor, auth source);
- boundary выполняет `runWithWorkspace(validatedWorkspaceId, () => handler(context))` и возвращает/ожидает полный Promise handler внутри scope;
- не использовать `enterWith` как неявный механизм передачи контекста через границу guard → caller;
- не доверять Workspace ID из произвольного request payload;
- проверять Tenant active state, membership, mapping и epoch до входа в business handler.

Применить к cookie-session и API v1 только после полного AST перечня потребителей. Проверить все parallel Promise, callbacks, dynamic imports и error paths.

### TI-02. Fail-closed Tenant Store boundary

**Цель:** Tenant business data не может молча попадать в default namespace.

Предлагаемая модель:
- Tenant repositories получают validated scope и завершаются контролируемой ошибкой, если scope отсутствует/устарел/невалиден;
- убрать implicit `DEFAULT_WORKSPACE_ID` fallback именно на Tenant business Store/search/blob paths;
- не блокировать blanket-правилом легитимные системные операции;
- явно разделить Tenant business repository и системные capabilities;
- ошибки не должны содержать секреты, токены, SQL credentials или PII.

Перед изменением Store классифицировать каждый callsite. Нельзя просто удалить fallback до инвентаризации legitimate system callers и существующих default данных.

### TI-03. API v1

**Цель:** ключ и handler связаны с одним валидированным Workspace на всю async цепочку.

- Валидация key hash/active/revoked/expiry, owner, explicit Workspace binding и durable Tenant mapping выполняется до handler.
- Handler запускается только внутри canonical awaited boundary.
- Проверить все регистрации `withV1`, включая leads/tasks/notifications/search и косвенные сервисы.
- Key A не может выбрать Workspace B через payload/query/header.
- Ошибки missing/disabled/revoked/expired key и invalid mapping должны завершаться до доступа к Store.

### TI-04. Разделение control plane и Tenant data plane

**Цель:** сохранить необходимые системные операции, не открывая обход tenant fence.

Разделить узкие capabilities:
- Tenant resolver / membership / grants — control-plane repository;
- provisioning / lifecycle — отдельный service capability с проверенным actor и транзакцией;
- global Workspace registry — отдельный registry capability с ограниченным keyspace;
- Tenant business data — только scoped repository;
- raw DB driver — не экспортировать широким общим API; разрешать только конкретным инфраструктурным модулям, каждый caller документировать.

### TI-05. Public routes и async consumers

Для public booking/webhooks/payment callbacks:
- проверить подпись/token, active state и однозначную approved Tenant↔Workspace mapping;
- только затем установить Workspace scope;
- не разрешать default namespace как fallback при отсутствии mapping.

Для schedulers/queues/workers/timers/retries:
- каждый job несёт явный Workspace identity, полученную из доверенного registry;
- на каждую попытку/retry scope устанавливается заново;
- не переносить ALS Store/context между независимыми job executions;
- пустой registry/default compatibility tick не должен читать/изменять Tenant business data;
- неизвестный Workspace или stale epoch — fail closed и безопасный dead-letter/операторский сигнал.

### TI-06. Default namespace compatibility и миграция

До миграции:
1. Получить AST callsite inventory и классификацию default namespace consumers.
2. Read-only определить типы/объём записей в default и их происхождение; не выполнять SQL в рамках текущего задания.
3. Разделить системные metadata keys и legacy business records.
4. Подготовить dry-run mapping каждой legacy записи к Tenant/Workspace; неоднозначные записи отправить на ручное разрешение.
5. Согласовать backup, transactional migration, audit trail и rollback отдельно.
6. Не удалять/перемещать default данные автоматически и не считать default namespace Tenant.

### TI-07. Observability, concurrency и rollback

- Структурированные события: request/job correlation ID, hashed/opaque Tenant and Workspace identifiers, scope source, epoch decision, denial reason code.
- Не логировать API keys, session cookies, bearer tokens, raw SQL secrets или PII.
- Метрики: missing scope, stale epoch, default-fallback attempt, invalid mapping, cross-tenant denial, worker scope mismatch.
- Concurrency: interleave A/B на await barriers, nested Promise.all, rejection/cancellation, retries и callback scheduling.
- Rollback: feature-gated enforcement; безопасный возврат только к совместимой версии, которая не открывает Tenant business fallback; план миграции отдельно. Rollback не должен отключать авторизацию или разрешать неявный default tenant.

## 6. Обязательные выходы будущего AST-прогона

На контролируемом checkout scanner должен:
1. Создать Program по реальному `web/tsconfig.json` и project graph; использовать TypeChecker именно TypeScript 5.9.3 из lockfile.
2. Разрешить aliases, re-exports, namespace/default imports и доступные статические dynamic imports.
3. Инвентаризировать Store facade, search facade, raw DB/driver/SQL, context, Tenant resolver, guards/wrappers, route handlers, server actions, timers, workers, queue callbacks и retries.
4. Для каждого callsite вывести file:line:column, caller/callee symbols, operation, import/call chain, entrypoint, context setup, await boundaries, explicit scope, fallback, classification, confidence и unresolved reason.
5. Сформировать JSON/CSV manifests вне tracked product tree; приложить сводные counts и компактный callsite index в handoff.
6. Отдельно перечислить unresolved edges, indirect calls, callback registrations, reflection/dynamic patterns и runtime-only edges.

Не фиксировать неполные метрики как ноль. Отчёт должен позволять повторить сканирование на том же SHA.

## 7. Runtime acceptance matrix — план, не запускать

Ниже — минимальный набор отдельных проверок после AST и отдельного owner approval. Никакие fixtures/DB/SQL здесь не создавались.

| Сценарий | Setup | Ожидаемый результат | Проверяемое физическое состояние |
|---|---|---|---|
| Cookie A → A CRUD/list/search | Synthetic Tenant A, Workspace A, session A | Allow | Только namespace A |
| Cookie A → B read/update/delete | Session A, объект B | Deny; B unchanged | Нет чтения/изменения B |
| Cookie B → A lists/notifications | Session B | Нет данных A | Результат только B |
| Cookie A/B concurrency | Два запроса, await barriers | Нет context crossover | Каждая запись в своём namespace |
| Missing Workspace context | Tenant Store call без scope | Fail closed | Никакой записи в default |
| Stale membership/epoch | Старый grant epoch | Deny до Store | Данные не изменены |
| API key A → A | Active key A | Allow | Namespace A |
| API key A → B | Key A + попытка выбрать B | Deny | Namespace B не затронут |
| Disabled/revoked/expired key | Synthetic key состояния | Deny до handler | Нет Store side effects |
| Invalid Tenant↔Workspace mapping | Неоднозначная/отозванная mapping | Deny | Нет default fallback |
| Public booking/webhook | Валидная подпись и approved mapping | Только mapped Workspace | Namespace mapped Workspace |
| Invalid public token/mapping | Invalid/revoked token или mapping | Deny | Нет business Store access |
| Worker A/B + retry | Два Workspace jobs, повтор A | Каждый job изолирован | Namespace по job identity |
| Empty registry scheduler | Пустой registry | Нет Tenant business access | Default не содержит tenant writes |
| Control-plane resolver | Системный lookup без ALS | Разрешён только explicit system API | Только control-plane tables |
| Exception/cancel cleanup | Ошибка внутри scoped handler | Scope не протекает в следующий запрос | Следующий запрос изолирован |
| PostgreSQL physical placement | Disposable PG, synthetic A/B | Полная матрица PASS | Строки/ключи в ожидаемом namespace |

Для каждого будущего сценария evidence bundle должен включать exact SHA/build identity, sanitized HTTP response, server trace/correlation ID, namespace assertions, test output и cleanup confirmation. Cleanup только в disposable DB после отдельного approval.

## 8. Что требуется для разблокировки

Минимальный путь:
- контролируемый runner с checkout GitHub и доступом к npm registry; либо
- проверенный offline Git bundle exact baseline плюс полный npm offline cache с TypeScript 5.9.3 и всеми lockfile dependencies.

Команды в runner (не выполнялись здесь):
```bash
git clone https://github.com/avsuglobov/Var3-Qwen.git
cd Var3-Qwen
git checkout --detach bf9391cc7f2c772fd0f2587098a0793fb3f18394
git rev-parse HEAD
git status --porcelain
node --version
npm --version
cd web
npm ci
node -e "const ts=require('typescript'); console.log(ts.version); if(ts.version!=='5.9.3') process.exit(1)"
```

Далее создать временный scanner вне tracked source, выполнить AST inventory и сохранить JSON/CSV manifests как артефакты аудита. Нельзя подменять AST grep-поиском или глобальным TypeScript другой версии.

## 9. Scope и запреты

В этом запуске:
- product source/tests/config/workflows не изменялись;
- build/tests/HTTP/browser/runtime не запускались;
- SQL/DDL/migrations/DB/fixtures не создавались и не запускались;
- ветки и PR не создавались;
- merge/rebase/cherry-pick/deploy не выполнялись;
- main не изменялся;
- общие Coordination registers не редактировались.

Разрешён только этот уникальный handoff в Coordination. Runtime/DB acceptance остаётся отдельным approval gate.

## 10. Финальный verdict

| Поле | Результат |
|---|---|
| AST | **AST BLOCKED** |
| TypeScript Program / TypeChecker | **NOT CREATED / NOT USED** |
| Store callsite register | **UNKNOWN / NOT MEASURED** |
| Call graph | **NOT BUILT** |
| AUDIT-008 | **Historical source-review risk remains OPEN; current runtime NOT RUN** |
| AUDIT-009 | **Historical source-review risk remains OPEN; current runtime NOT RUN** |
| Tenant Isolation | **NOT VERIFIED** |
| SaaS data admission | **NO-GO** |

**Следующий шаг:** предоставить CORE контролируемый runner или offline bundle + npm cache, чтобы выполнить AST на exact baseline. После получения AST evidence можно утвердить минимальные remediation packages TI-01…TI-07; runtime и PostgreSQL acceptance проводить отдельно после письменного approval владельца.
