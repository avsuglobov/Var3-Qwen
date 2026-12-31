# S2-01 — Transactional Outbox и Operation Receipts: design proposal

**Дата:** 2026-12-31  
**Статус:** DESIGN PROPOSAL — OWNER APPROVAL REQUIRED / NOT IMPLEMENTATION AUTHORIZATION  
**Исходная точка:** S2-00 commit `e053e10a894452291ddb26f6158f995041fe7b9d`  
**S2-00 inventory:** [S2-00-STORAGE-INVENTORY-20261231.md](../evidence/S2-00-STORAGE-INVENTORY-20261231.md)  
**Архитектурное направление:** [TRANSACTIONAL_CORE_ARCHITECTURE_DECISION.md](../../architecture/TRANSACTIONAL_CORE_ARCHITECTURE_DECISION.md)  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Область:** проектирование Transactional Core persistence boundary, durable operation receipts, transactional outbox, worker recovery и Tenant fencing.

> **Граница полномочий.** Документ предлагает физический дизайн и acceptance contract. Он не утверждает DDL, миграции, API, код, тесты, workflow, runtime rollout или production deployment. До отдельного письменного решения владельца implementation scope остаётся NOT AUTHORIZED. Issue #174 не расширяется: его область — Tenant isolation regression suite F-01/F-02/F-03. `main` не является целью изменений данного этапа.

---

## 1. Резюме и предлагаемое решение

Предлагается внедрять Transactional Outbox и Operation Receipts как отдельный Transactional Core write path, не пытаясь превратить текущий синхронный `StorageDriver`/write-behind snapshot API в транзакционный API.

Ключевые предложения:

1. **Одна migration authority:** на первом rollout использовать `web/lib/server/storage/pg-migrations.ts` как единственный исполняемый application-schema migration runner. TXCore migration bundle не запускается параллельно; его DDL требуется инвентаризировать и либо перенести под единого владельца, либо оставить неактивным до отдельного решения.
2. **Единая транзакционная граница:** domain mutation + receipt + audit + outbox event — один PostgreSQL transaction. Внешний network I/O выполняется только после commit.
3. **Tenant fence в БД:** authoritative Tenant lifecycle/fence row и, где применимо, Workspace fence row блокируются и проверяются в той же транзакции, что и изменение. Проверка только в ALS, cache или отдельном preflight SELECT недостаточна.
4. **Durable idempotency:** уникальность `(tenant_id, command_scope, idempotency_key)`; hash канонического request payload с версией алгоритма; тот же key/hash возвращает сохранённый результат, другой hash — deterministic conflict.
5. **Outbox claim через короткие транзакции:** `FOR UPDATE SKIP LOCKED`, DB-clock lease, уникальный lease token и монотонный lease generation. Renewal, ack и retry принимаются только для текущего fencing tuple.
6. **At-least-once delivery:** доставка может повторяться. Стабильный event ID передаётся downstream как idempotency key; ровно-однократный внешний эффект не обещается без поддержки получателя.
7. **Ambiguous COMMIT — отдельный протокол:** отсутствие подтверждения от драйвера не означает rollback. Никакого автоматического повторного выполнения команды до reconciliation.
8. **Multi-process с самого начала:** очередь и ownership находятся в PostgreSQL, а не в локальных Maps/таймерах; worker processes могут конкурировать безопасно при общей БД.
9. **Пошаговый rollout:** сначала схема и read-only diagnostics, затем command path, затем worker delivery в shadow/disabled mode, затем ограниченная активация по allowlist; legacy snapshot остаётся compatibility boundary, но не источником истины для новых транзакционных команд.

### 1.1 Целевая транзакция команды

```text
BEGIN
  lock and validate Tenant fence
  lock and validate Workspace fence (if command is workspace-scoped)
  reserve/check idempotency receipt
  validate business invariants
  apply domain mutation
  persist audit record
  persist outbox event(s)
  finalize receipt with immutable response/result reference
COMMIT
  only after confirmed COMMIT: return success
  worker may now claim committed outbox rows
```

Receipt и outbox не должны создаваться отдельным последующим enqueue. Внешний provider не вызывается внутри этой транзакции.

---

## 2. Baseline и compatibility constraints

S2-00 фиксирует следующие факты текущего Storage:

- `StorageDriver` сохраняет синхронный `StorageLike` API; PostgreSQL persistence работает через process-local write-behind queue.
- `postgres.ts` содержит process-local KV/blob/search mirrors, локальную Promise chain, ограниченные retries и sticky failure list.
- `setItem` обновляет memory mirror и enqueue-ит запись; его синхронный return не является подтверждением PostgreSQL commit.
- Graceful shutdown flush не покрывает crash/SIGKILL/host loss и не восстанавливает очередь после рестарта.
- Runtime singleton и текущая queue ordering не доказывают consistency при нескольких процессах.
- `PG_SCHEMA_VERSION = 7`; `pg-migrations.ts` запускает application migrations с transaction advisory lock.
- `infra/txcore/migrations/TC-0101…TC-0108` и W-4 extensions имеют отдельную историю и не могут автоматически считаться тем же владельцем схемы.
- Физические receipt/outbox/inbox tables и ambiguous-COMMIT protocol в текущем контракте не зафиксированы.

**Следствие:** новый command path должен быть отдельным async API/Transaction Manager, который получает реальный PostgreSQL client и требует commit-before-success. Он не должен маскироваться под синхронный `setItem`, а существующий snapshot API нельзя объявлять durable transactional API задним числом.

Совместимость по переходу:
- Legacy snapshot продолжает работать по своему существующему контракту до отдельного cutover решения.
- Новые критичные команды не должны одновременно писать одно и то же business state через legacy snapshot и Transactional Core.
- Для каждой сущности до миграции фиксируется owner: legacy snapshot, Transactional Core или derived projection. Dual-write без журнала согласования запрещён.
- Cache/search/blob projections могут обновляться после commit и восстанавливаться из source of truth; они не участвуют в подтверждении business success, если конкретный command contract не говорит обратное.
- File/SQLite режимы не становятся fallback для SaaS Tenant transactional commands; fail closed.

---

## 3. Открытые решения и рекомендации

Каждый раздел ниже — предлагаемое решение, требующее owner approval. Никакой пункт не считается утверждённым только из-за публикации этого документа.

### D-01. Migration authority и schema ownership

**Варианты**
- A. `pg-migrations.ts` остаётся единственным migration runner; новые таблицы добавляются в его версионируемую цепочку.
- B. TXCore migrations становятся единственным владельцем всей application schema; текущий runner постепенно выводится из эксплуатации.
- C. Два независимых migration runner с разделёнными namespaces/таблицами и ручным sequencing.
- D. Внешний deployment migration job, общий для обоих наборов DDL.

**Рекомендация: A как переходный вариант.** Текущий runtime уже вызывает `migratePostgres` через `pg-migrations.ts`; это минимизирует риск появления двух конкурирующих startup migrators. До первой реализации нужно провести overlap diff для TC-0101…TC-0108/W-4 и доказать, что не возникнет повторного создания, несовместимого ALTER или расхождения version ledger. В долгосрочной перспективе допустим переход к единому deployment migrator, но это отдельный ADR/этап.

**Целостность и Tenant isolation:** одна сериализованная schema history исключает разный порядок создания constraints/indexes на разных репликах. Миграции выполняются привилегированной migration role, runtime role не получает DDL. Наличие advisory migration lock само по себе не защищает runtime writes.

**Совместимость Storage:** schema version 7 повышается вперёд; существующие таблицы и snapshot API не переопределяются. Никакого destructive rename/drop в первом rollout.

**Миграция / rollback / эксплуатация:** expand-only migrations; backfill отдельно и идемпотентно; rollback приложения — на предыдущий код, но не на destructive reverse DDL. Для отката schema change — только заранее проверенная обратимая миграция или restore/PITR. Два migrator не должны одновременно иметь право применять одну и ту же версию.

**Тесты / acceptance:** параллельный startup нескольких app instances; один migration application, остальные ждут/проверяют version; повторный запуск идемпотентен; migration role может DDL, runtime role не может; проверка checksum/version drift; PG16 и PG17.

**Owner decision required:** подтвердить A либо выбрать B/D и назначить владельца объединения TXCore DDL.

### D-02. Tenant fencing, ownership и порядок блокировок

**Варианты**
- A. Проверка Tenant/Workspace в приложении перед транзакцией.
- B. PostgreSQL control-row lock + generation/epoch check внутри каждой write-транзакции.
- C. Только RLS policies.
- D. Advisory locks по Tenant/Workspace.
- E. Комбинация B + RLS как defense-in-depth.

**Рекомендация: B; E — целевая дополнительная защита после отдельного RLS/role design.** Fence должен опираться на canonical authoritative lifecycle row, а не на второй несогласованный кэш. Для workspace-scoped command блокировать сначала Tenant control row, затем Workspace control row. Проверить active/approved status и ожидаемые поколения в том же transaction, что и mutation. Для tenant-only command Workspace fence не добавлять искусственно.

**Предлагаемая модель:** Tenant имеет монотонный `tenant_generation` и lifecycle status; Workspace имеет `workspace_generation`, принадлежность Tenant и lifecycle status. Command context несёт tenant_id, optional workspace_id и expected generation(s), полученные из доверенного server-side context. Идентификаторы от клиента не являются доказательством membership/authorization. Tenant status transition и fence increment выполняются транзакционно.

**Глобальный lock order (обязателен для всех writers):**
1. Tenant fence row (по возрастанию tenant_id при multi-tenant system operation; обычная команда — один Tenant).
2. Workspace fence row (по возрастанию workspace_id).
3. Receipt unique key / receipt row.
4. Domain aggregate rows (тип таблицы, затем primary key в стабильном порядке).
5. Audit/outbox rows (вставка, без обратного захвата domain locks).

Любая операция, которой требуется несколько строк одного уровня, сортирует ключи. Нельзя брать domain lock и затем Tenant fence. Control-plane lifecycle transition использует тот же порядок. Deadlock/serialization retry разрешён только при безопасном повторном выполнении всей транзакции с тем же idempotency key.

**Целостность и Tenant isolation:** старый worker с устаревшим generation получает fence rejection даже если его локальный cache говорит active. FK/unique keys должны включать tenant_id там, где это возможно, например composite FK для tenant-owned parent-child. RLS не заменяет authorization и explicit tenant predicate.

**Совместимость Storage:** текущая workspace ALS остаётся transport/context helper, но не источником истины. Legacy snapshot path не получает гарантию fence, пока не мигрирован на этот transaction boundary.

**Миграция / rollback / эксплуатация:** сначала backfill fence rows из авторитетного Tenant/Workspace registry с проверкой дубликатов и orphan rows; затем enforce NOT NULL/FK/unique constraints; только после проверки всех writers включать mandatory fence. Rollback — отключение нового command path/feature flag, но не возврат к незащищённой записи для уже переведённых сущностей. Fence generation не уменьшается при rollback.

**Тесты / acceptance:** stale generation, Tenant suspended между discovery и execution, workspace reassignment race, concurrent Tenant lifecycle transition vs mutation, forged tenant_id, cross-tenant FK attempt, cross-tenant read/receipt/claim, deadlock injection; PG16/17.

**Owner decision required:** определить canonical control-plane table(s), ownership matrix tenant-only/workspace-owned entities, lifecycle states, epoch authority и подтвердить lock order.

### D-03. Operation receipts и request hash

**Варианты**
- A. Idempotency только в памяти или cache.
- B. Durable receipt в той же транзакции, что mutation/audit/outbox.
- C. Отдельная durable idempotency service/database.
- D. Только unique business constraint без сохранения результата команды.

**Рекомендация: B.** Это единственный вариант из перечисленных, который связывает повтор команды с атомарным business result и outbox intent в одном PostgreSQL commit.

**Предлагаемые логические поля receipt:**
- `tenant_id`, optional `workspace_id`, `command_scope`, `idempotency_key`;
- `request_hash`, `hash_algorithm_version`;
- `operation_id` (UUID), `status`, `result_schema_version`;
- `result_json` или immutable result reference;
- `created_at`, `completed_at`, `expires_at`/retention metadata;
- correlation/trace IDs без секретов.
Уникальность: `(tenant_id, command_scope, idempotency_key)`. Workspace не должен позволять повтору обойти Tenant-level uniqueness; если scope действительно Workspace-specific, он явно входит в command_scope contract.

**Hash canonicalization:** canonical JSON (рекомендовано RFC 8785/JCS либо эквивалентная строго версионированная реализация) после schema validation и normalization. В hash входят semantic command name/version, normalized payload, tenant/workspace scope и прочие параметры, меняющие бизнес-результат. Не входят transport-only поля: trace ID, retry counter, timestamps доставки, порядок ключей объекта. Секреты не логируются; если payload содержит secret, hash считается по canonical bytes в памяти, не по редактированному log payload. Смена canonicalization требует новой hash version и периода совместимости.

**Протокол повтора:** попытка вставить receipt с тем же unique key сериализуется unique index. Если существующий receipt имеет тот же hash и terminal success — вернуть сохранённый результат; тот же hash + явно terminal business rejection — вернуть сохранённый rejection, если contract разрешает кешировать отказ. Другой hash — deterministic `IDEMPOTENCY_KEY_REUSED` conflict. Не возвращать receipt из другого Tenant даже по совпавшему ключу.

**Concurrency:** receipt и mutation создаются в одной транзакции. Незавершённый receipt не должен быть видим как committed state. При конкурентных одинаковых запросах unique constraint обеспечивает сериализацию; проигравшая транзакция после ожидания читает committed receipt и сравнивает hash. Для длительных операций command transaction должна быть короткой; provider I/O вынесен в outbox.

**Retention:** owner должен утвердить retention по классу данных/юридическим требованиям. Рекомендация — не удалять idempotency key раньше максимального клиентского retry/replay window плюс operational safety margin. Для финансовых/необратимых команд — долговременный tombstone key/hash даже после удаления response body. Retention не должен приводить к повторному side effect из-за слишком раннего удаления receipt.

**Целостность / Tenant isolation:** composite FK к Tenant/Workspace; уникальный ключ обязательно включает Tenant. В receipt не сохранять избыточные персональные данные; result payload versioned и минимизирован.

**Совместимость Storage:** legacy snapshot writes не могут получать durable idempotency без перевода конкретной команды на Transaction Manager. Не использовать snapshot JSON hash как замену semantic command hash.

**Миграция / rollback / эксплуатация:** начать с новой таблицы, без backfill старых команд. Cutover команд — по одной; при rollback оставить receipts как immutable evidence, а команду не возвращать в старый path, если старый path способен повторить side effect. Cleanup — bounded batches, индекс по expires_at и только после согласования retention.

**Тесты / acceptance:** same key/same hash serial replay returns byte/semantic-equivalent result; same key/different hash conflict; 50 concurrent duplicates create exactly one mutation and one outbox event; same key in Tenant A/B isolated; hash vectors across runtimes; key expiry/retention behavior; crash before/after commit.

**Owner decision required:** command scope definition, hash spec/version, status model, cached rejection policy, retention, response storage/privacy.

### D-04. Outbox schema, event identity, ordering

**Варианты**
- A. Process-local queue + enqueue after commit.
- B. Durable PostgreSQL outbox inserted in business transaction.
- C. Publish to external broker before DB commit.
- D. Dual write DB + broker with compensating retry.

**Рекомендация: B.** Вариант A теряет события при crash; C/D допускают рассогласование между бизнес commit и публикацией.

**Предлагаемая логическая модель outbox event:**
- `event_id` UUID (стабильный downstream idempotency key);
- `tenant_id`, optional `workspace_id`;
- `aggregate_type`, `aggregate_id`, `aggregate_version` или `aggregate_sequence`;
- `event_type`, `event_schema_version`, `payload` (минимально необходимые данные);
- `occurred_at`, `available_at`, `created_at`;
- `status` (pending/leased/delivered/dead_letter/cancelled — точная enum/check model требует решения);
- `attempt_count`, `last_error_class`, `last_error_at`;
- lease fields: `lease_owner`, `lease_token`, `lease_generation`, `lease_until`;
- `delivered_at`, `provider_receipt` (safe/minimal reference only).
Уникальность event identity должна быть стабильной в рамках domain event creation; не полагаться на sequence из PostgreSQL как на доказательство commit order.

**Event ordering:** default — порядок не гарантируется глобально. Для aggregate, которому требуется порядок, выдавать aggregate sequence транзакционно под lock aggregate/fence row и не claim-ить event N+1, пока более ранний event этого aggregate не terminally delivered/explicitly skipped by approved policy. Dead-letter earlier event блокирует aggregate stream и создаёт alert; нельзя молча пропускать событие.

**Payload/versioning:** immutable event envelope, schema version required, producer contract test. Не класть credentials, access tokens, полный snapshot Tenant или секреты в payload. Ссылки на данные должны быть scoped and re-authorized при delivery.

**Целостность / Tenant isolation:** Tenant ID хранится явно; FK и индексы начинаются с tenant_id; worker query всегда tenant-aware даже если worker технически global. Любой operator replay требует audit и ограниченного scope.

**Совместимость Storage:** event создаётся только Transaction Manager. Legacy write-behind queue не может служить outbox и не должен публиковать события из memory mirror.

**Миграция / rollback / эксплуатация:** expand-only schema; начать с одного event type; event schema evolution additive; incompatible change — новая версия. Rollback consumer — pause/disable, сохранить события; не удалять unpublished rows. Retention delivered/dead-letter требует owner policy и архив/метрики.

**Тесты / acceptance:** atomicity mutation+receipt+audit+event; rollback убирает все четыре; no event before commit; event version compatibility; aggregate sequence under concurrency; cross-tenant payload isolation.

**Owner decision required:** event taxonomy, payload contract, aggregate ordering guarantees, event retention, cancellation semantics.

### D-05. Lease claim, renewal и fencing

**Варианты**
- A. Advisory lock удерживается на всё время delivery.
- B. Lease row с owner + expires_at.
- C. Lease token + monotonic generation + expiry, все state transitions fenced.
- D. Broker consumer group ownership.

**Рекомендация: C.** Вариант B без token/generation допускает stale worker ack после того, как lease уже перехвачен. Advisory lock на время внешнего I/O привязывает delivery к соединению и плохо переносит долгие сетевые вызовы и pooler topology.

**Предлагаемый протокол**
1. Claim — короткая транзакция: выбрать eligible rows по `available_at <= clock_timestamp()`, status pending/expired lease, `ORDER BY available_at, created_at, event_id`, `FOR UPDATE SKIP LOCKED`; установить owner, новый случайный lease_token, увеличить lease_generation, lease_until; commit.
2. Delivery — вне DB transaction, с timeout и provider idempotency key = event_id. Никаких row locks во время network I/O.
3. Renewal — короткий UPDATE только при совпадении `event_id + lease_owner + lease_token + lease_generation` и `lease_until > clock_timestamp()`; продление ограничено максимальным total delivery duration и heartbeat policy.
4. Ack — UPDATE delivered только при том же tuple и неистёкшем lease. Нулевое число строк = stale worker, он не имеет права переписывать состояние.
5. Retry — только при том же tuple; записать next available_at, increment attempt_count, очистить lease. При lease loss старый worker не меняет row.
6. Reclaim — новый worker может claim-ить expired lease и получает новый token/generation.

**Важное ограничение:** lease fencing защищает состояние PostgreSQL от stale worker, но не отменяет уже начатый внешний HTTP side effect. Поэтому внешняя exactly-once гарантия невозможна только средствами lease; downstream idempotency по event_id обязательна. Если provider не поддерживает idempotency/query, unknown outcome требует reconciliation/manual hold.

**Clock:** использовать PostgreSQL `clock_timestamp()` для lease comparisons, не process clock. Длительность lease, heartbeat, максимальное число renewals и request timeout должны быть конфигурируемы с верхними пределами.

**Целостность / Tenant isolation:** claim и renew/ack/retry имеют tenant predicate или проверку разрешённого worker scope; stale generation не может ack. Worker context строится из claimed row, не из ambient ALS. Tenant suspension/revocation policy должна определять, можно ли завершать уже committed delivery или переводить её в hold.

**Совместимость Storage:** это отдельный worker path на PostgreSQL pool; не использовать существующую process-local queue.

**Миграция / rollback / эксплуатация:** workers выключены feature flag до готовности; pause workers сохраняет backlog. Rollback worker binary безопасен при backward-compatible state machine. Изменять lease schema только expand-first; не сбрасывать активные lease вручную без incident procedure.

**Тесты / acceptance:** 10+ конкурентных workers не claim-ят один event одновременно; expiry/reclaim; stale ack/renew/retry rejected; crash after claim; crash during delivery; slow provider + renewal; process clock skew; PG16/17.

**Owner decision required:** lease duration, heartbeat interval, max delivery time, worker identity, suspension policy, provider idempotency contract.

### D-06. Retry/backoff, dead-letter и reconciliation

**Варианты**
- A. Immediate retry / fixed delay.
- B. Linear delay.
- C. Exponential backoff with full jitter and cap.
- D. Provider-specified Retry-After only.
- E. Combination C + bounded Retry-After override.

**Рекомендация: E.** Базовый schedule: `min(cap, base * 2^(attempt-1))` с full jitter; provider Retry-After принимается, если валиден, но ограничивается owner-approved max delay. Ошибки делятся на permanent, transient, rate-limited, auth/configuration и unknown outcome. Не retry-ить validation/permission/schema errors бесконечно.

**Dead-letter:** после max attempts либо permanent failure — terminal dead_letter, сохранить immutable event/payload/hash, attempts, safe error metadata и correlation IDs. Dead-letter не удаляется автоматически и не означает, что business operation откатилась. Replay — отдельная audited operator action, с проверкой Tenant status, event schema, provider credentials и downstream idempotency. Replay либо повторяет тот же event_id (предпочтительно, если receiver idempotency retention достаточен), либо создаёт explicit replay envelope, связанный с original_event_id; owner должен выбрать семантику.

**Reconciliation:**
- DB state vs provider state через provider lookup by idempotency key/request ID, если доступно.
- Delivered-but-unacked/unknown outcome переводится в reconciliation_pending, не в blind retry.
- Manual reconciliation требует reason, actor, evidence reference и audit record.
- Метрики: pending age, lease expirations, attempt histogram, dead-letter count/age, unknown outcome count, provider latency/error classes, oldest aggregate blocker.
- Alert на backlog SLO breach, repeated auth/config failure и unknown outcome.

**Целостность / Tenant isolation:** reconciliation/replay строго tenant-scoped; operator override не является обходом без аудита. Ошибки не содержат секретов/полных payload.

**Совместимость Storage:** текущий linear retry процесса не переносится как durable schedule; новый schedule хранится в PostgreSQL и переживает restart.

**Миграция / rollback / эксплуатация:** сначала ограниченный retry budget и low rate; dead-letter сохраняет событие; rollback — pause, а не purge. Retention/archival отдельно от delivery status.

**Тесты / acceptance:** transient/permanent/rate-limit classification; jitter bounds (injectable deterministic RNG/clock); max attempts; Retry-After; dead-letter and audited replay; provider accepted then client timeout; reconciliation confirms delivered/not delivered/unknown.

**Owner decision required:** retry budgets, caps, SLOs, dead-letter retention, replay identity semantics, provider-specific reconciliation support.

### D-07. Ambiguous COMMIT и recovery protocol

**Варианты**
- A. На connection error при COMMIT считать rollback и повторить.
- B. Считать success при timeout и вернуть success.
- C. Отметить outcome unknown, reconcile durable receipt по primary DB, не повторять до доказательства.
- D. Использовать prepared transactions/2PC для всех команд.

**Рекомендация: C; D не использовать в первом этапе.** PostgreSQL commit acknowledgement может потеряться после того, как сервер зафиксировал транзакцию. Поэтому transport error не классифицирует outcome.

**Протокол**
1. Каждая команда имеет caller-supplied или заранее созданный stable idempotency key и operation_id; receipt + mutation + audit + outbox фиксируются атомарно.
2. Если клиент теряет connection во время COMMIT, ответ команды — `OUTCOME_UNKNOWN`, не success и не definite failure.
3. Клиент/dispatcher повторно обращается с тем же idempotency key. Новый execution не начинается, пока reconciliation не разрешил исход.
4. Reconciler подключается к authoritative writable primary (не read replica), читает receipt с тем же tenant/scope/key и сравнивает request_hash.
5. Если receipt существует — вернуть его committed result. Если hash отличается — conflict. Если receipt отсутствует, отсутствие не объявляется rollback, пока исходная серверная транзакция ещё может быть in-flight или primary/failover не завершил recovery.
6. После доказанного завершения backend/transaction и подтверждения актуального primary можно классифицировать отсутствие receipt как not committed и разрешить один повтор с тем же ключом. Если доказательства нет — сохранить unknown/manual hold; не исполнять команду повторно.
7. Failover policy должна учитывать synchronous_commit/synchronous replication/RPO. Если acknowledged commit может быть потерян при promotion согласно конфигурации, receipt lookup после failover не даёт достаточного доказательства; это требует отдельного RPO decision.

**Почему не prepared transactions:** 2PC требует external coordinator, durable prepared transaction monitoring и operational procedures для orphan prepared transactions; повышает сложность recovery и блокировки. Не принимать без отдельного ADR и проверенного recovery drill.

**Целостность / Tenant isolation:** receipt lookup включает Tenant и command scope; нельзя искать только по глобальному ключу. Unknown status не должен позволять оператору или retry path обойти fence.

**Совместимость Storage:** legacy setItem/flush semantics не обеспечивают ambiguous COMMIT resolution и не могут использоваться для критичных command outcomes.

**Миграция / rollback / эксплуатация:** обязательны connection termination fault injection, primary failover drills в disposable environment, backup/PITR и explicit RPO. Rollback приложения не должен превращать unknown operation в повторный side effect.

**Тесты / acceptance:** kill TCP after COMMIT request but before client acknowledgement; server commit confirmed vs server rollback; backend still running/in-flight; primary promotion; replica lag trap; receipt found/hash mismatch/receipt absent-but-not-yet-provable; duplicate retry after reconciliation; assert no second domain mutation/outbox event.

**Owner decision required:** primary/failover topology, synchronous_commit/replication RPO, acceptable unknown hold duration, authoritative reconciliation evidence, manual escalation.

### D-08. Multi-process runtime и pool budget

**Варианты**
- A. Один app process на DB (текущее допущение).
- B. Несколько web processes + несколько worker processes, координация через PostgreSQL.
- C. Внешний broker и отдельный worker service.
- D. Один выделенный scheduler/worker leader через advisory lock.

**Рекомендация: B для первого production-capable design; C — позже по нагрузке.** PostgreSQL outbox — durable coordination layer; нет необходимости вводить broker до измерения throughput. Каждый процесс может claim-ить через SKIP LOCKED; correctness не зависит от in-memory singleton.

**Pool budget:** owner должен утвердить max web replicas, worker replicas, per-process pool max, migration pool, admin/reconciliation connections и резерв для failover. Суммарный максимум должен укладываться в DB max_connections с headroom для администрирования. Текущий pool max=10 на процесс не масштабируется автоматически: 10 × N процессов может исчерпать connection budget. Использовать bounded pools, acquire timeout, queue backpressure; не открывать транзакции на время provider I/O.

**Pooler:** transaction pooling может быть совместим с короткими transaction-scoped row locks и SQL state, но не полагаться на session-level advisory locks, session temp tables или session affinity без подтверждения режима. Migration runner — отдельное контролируемое соединение/роль.

**Целостность / Tenant isolation:** каждый worker task имеет immutable Tenant/Workspace scope из строки event и повторно проверяет fence перед side effect согласно policy. Нельзя переносить ALS контекст между concurrent jobs.

**Совместимость Storage:** существующий singleton и process-local mirrors остаются legacy механизмом; Transactional Core не предполагает общего process memory.

**Миграция / rollback / эксплуатация:** сначала один worker replica в staging, затем multi-worker concurrency. Worker pause не останавливает web commands; backlog растёт, но не теряется. Обязательно capacity plan, DB saturation alerts и graceful shutdown.

**Тесты / acceptance:** несколько web processes и workers, конкурентный claim, restart/kill, connection pool exhaustion, acquire timeout, PgBouncer transaction pooling (если используется), DB restart; PG16/17.

**Owner decision required:** topology, pooler mode, max connections, per-role DB grants, worker deployment model, resource budgets.

### D-09. Rollout, compatibility и rollback

**Варианты**
- A. Big-bang migration и одномоментный cutover.
- B. Expand → verify → per-command cutover → contract later.
- C. Dual-write legacy + Transactional Core.
- D. Shadow-write/compare without business effect, затем cutover.

**Рекомендация: B с ограниченным D для безопасных read-only comparison.** Dual-write бизнес-операций не использовать без отдельного transactional bridge, потому что две независимые commit границы создают split-brain.

**Этапы rollout:**
1. Contract freeze и owner approval: entity ownership matrix, DDL, migration authority, RPO, retention, worker policy.
2. Schema expand: receipt/outbox/fence/audit constraints и indexes; no destructive changes.
3. Backfill reference/fence rows и validate; новые таблицы пусты до включения command path.
4. Transaction Manager vertical slice для одной non-critical command; mutation+receipt+audit+outbox atomic.
5. Fault injection и PG16/17 acceptance; runtime role/least privilege.
6. Worker disabled/shadow claim diagnostics; затем test provider/sandbox delivery.
7. Tenant allowlist cutover; мониторинг; rollback switch only for not-yet-cutover commands.
8. По отдельному решению расширить command coverage и затем планировать legacy snapshot retirement.

**Rollback:** pause workers; stop new Transactional Core command admission; drain or preserve committed outbox; retain receipts/fence rows; route only not-yet-cutover commands to legacy path. Для уже переведённой команды нельзя автоматически возвращаться в legacy path, если это создаёт повтор или потерю durable idempotency. DB schema rollback destructive не входит в обычный app rollback. Recovery — forward fix или PITR по утверждённому runbook.

**Совместимость Storage:** текущий snapshot остаётся доступным только для не мигрированных данных/команд. Нужна сущностная матрица источника истины; единая сущность не может одновременно иметь два authoritative writers.

**Риски:** schema drift, dual-write divergence, stale workers, event schema incompatibility, backlog growth, provider idempotency retention expiry, connection starvation, incorrect ownership mapping, backfill misclassification.

**Тесты / acceptance:** old app + expanded schema compatibility; new app + old schema must fail closed; mixed version rollout; pause/resume workers; rollback after committed event; migration restart; backfill idempotency; no dual-writer for same entity.

**Owner decision required:** command cutover list, rollout allowlist, rollback policy, support window for mixed versions, legacy retirement criteria.

### D-10. Inbox, delivery adapter и downstream idempotency (зависимость)

S2-00 включает Inbox как отдельное открытое решение. Полноценная inbox implementation не входит в минимальный S2-01 vertical slice, но входящие webhook должны быть спроектированы совместимо.

**Варианты:** provider event ID dedupe; payload hash dedupe; отдельный inbox row + handler transaction; broker-level dedupe.

**Рекомендация:** durable inbox keyed by `(tenant_id, provider_id, provider_event_id)`, сохранять raw payload только по минимальной retention policy; inbox status + domain mutation + receipt/outbox атомарны. Ack provider только после commit. Signature verification выполняется до обработки, tenant mapping — server-side, не из произвольного payload. Это отдельный scope/approval.

Для outbound provider adapter contract: stable event_id idempotency key, timeout budget, retry classification, Retry-After, lookup/reconciliation capability, provider idempotency retention. Provider without idempotency support is a documented at-least-once risk; irreversible actions require manual reconciliation or a provider with dedupe capability.

---

## 4. PostgreSQL 16/17 compatibility assessment

**Предварительный вывод:** рекомендуемый дизайн использует базовые возможности PostgreSQL, доступные в обеих целевых версиях: transactional DML, unique constraints, foreign keys, `INSERT ... ON CONFLICT`, row-level locks, `SELECT ... FOR UPDATE SKIP LOCKED`, transaction-scoped advisory locks (только для migration coordination), JSONB и обычные индексы. Proposal не требует PG17-only SQL/API.

| Capability | PG16 | PG17 | Design use / restriction |
|---|---|---|---|
| `FOR UPDATE SKIP LOCKED` | Да | Да | Queue-like claim; не использовать как general-purpose consistent read |
| Row locks / `FOR UPDATE` | Да | Да | Tenant/Workspace fences, aggregate serialization |
| `ON CONFLICT` + unique constraints | Да | Да | Receipt idempotency and concurrent reservation |
| Transaction-scoped advisory locks | Да | Да | Migration serialization only; never session locks held across work |
| JSONB | Да | Да | Versioned receipt result/event payload, not substitute for relational keys |
| `clock_timestamp()` | Да | Да | DB-clock lease comparison |
| Partial/compound indexes, FK/check constraints | Да | Да | Tenant-scoped uniqueness and claim paths |

Ограничения:
- Не использовать `SKIP LOCKED` как гарантию строгого порядка; ordering реализуется отдельным aggregate sequence guard.
- Не полагаться на sequence value как на commit order или доказательство отсутствия пропущенных событий.
- Не полагаться на session advisory locks при PgBouncer transaction pooling.
- Не использовать PostgreSQL internal transaction status files/catalog internals как application API.
- Не заявлять, что SELECT отсутствующего receipt после сетевой ошибки сам по себе доказывает rollback.
- Реальный PG16/17 test matrix обязателен: SQL syntax compatibility не заменяет concurrency, crash, failover и permission testing.

Ссылки на официальную документацию: [PG16 SELECT locking clause](https://www.postgresql.org/docs/16/sql-select.html), [PG17 SELECT locking clause](https://www.postgresql.org/docs/17/sql-select.html), [PG16 explicit locking](https://www.postgresql.org/docs/16/explicit-locking.html), [PG17 explicit locking](https://www.postgresql.org/docs/17/explicit-locking.html), [PG16 transaction isolation](https://www.postgresql.org/docs/16/transaction-iso.html), [PG17 application-level consistency](https://www.postgresql.org/docs/17/applevel-consistency.html).

---

## 5. Acceptance matrix — integration и fault injection

Матрица является целевым контрактом для отдельного implementation scope. Каждый обязательный сценарий выполняется на PostgreSQL 16 и PostgreSQL 17 с реальным сервером, реальными транзакциями и production SQL path; моки допустимы только для внешнего provider adapter и контролируемого fault injection, но не для Tenant boundary/DB semantics.

**Обозначения:** P0 = release blocker; P1 = required before broad rollout; P2 = operational hardening. Для каждого теста сохранять PG major/minor, commit SHA, schema version, test ID, seed, worker topology и полный итоговый summary без секретов.

| ID | Приоритет | Сценарий / injection | Проверяемый результат / acceptance |
|---|---:|---|---|
| MIG-01 | P0 | Два+ app instances одновременно стартуют на пустой БД | Одна согласованная schema version; нет duplicate DDL/race; остальные ждут/валидируют |
| MIG-02 | P0 | Повторный запуск мигратора после успешной миграции | Идемпотентно; checksum/version drift обнаруживается и блокирует startup |
| MIG-03 | P0 | Runtime DB role пытается CREATE/ALTER/DROP | Отказ; migration role отдельно имеет минимально необходимые DDL grants |
| MIG-04 | P0 | Прервать migration между expand steps | Повторный запуск безопасен; частичная schema не допускает command admission |
| TEN-01 | P0 | Tenant A command с active matching fence | Успех; mutation, receipt, audit, outbox commit атомарно |
| TEN-02 | P0 | Tenant suspended до начала команды | Fail closed; нет mutation/receipt-success/outbox |
| TEN-03 | P0 | Suspend/increment generation конкурентно с command | Сериализованный outcome; stale generation не пишет после lifecycle transition |
| TEN-04 | P0 | Workspace принадлежит Tenant A, context Tenant B | Отказ; ни чтения/изменения/receipt/outbox cross-tenant |
| TEN-05 | P0 | Подменить tenant_id/workspace_id в request payload | Server-side context wins; отказ либо canonical authorized target only |
| TEN-06 | P0 | Устаревший worker generation после Tenant revoke | Stale worker не может ack/retry/mutate protected state |
| TEN-07 | P0 | Cross-tenant FK/unique key collision attempt | Constraint/authorization prevents cross-tenant association; no data leak |
| REC-01 | P0 | Одна команда с key K/hash H | Один domain mutation + один receipt + один audit + ожидаемое число outbox events |
| REC-02 | P0 | Повтор K/H последовательно | Возвращён сохранённый результат; никаких новых side effects |
| REC-03 | P0 | Повтор K/H параллельно (≥50 clients) | Exactly one committed mutation/receipt/event set; все победившие retries видят один результат |
| REC-04 | P0 | Повтор K/H2, H2 ≠ H | Deterministic conflict; original receipt/result неизменен |
| REC-05 | P0 | Один key в Tenant A и Tenant B | Независимые scopes; ни один Tenant не видит receipt другого |
| REC-06 | P0 | Hash canonicalization: порядок JSON keys/transport metadata | Semantic-equivalent requests совпадают; semantic changes дают другой hash; version vectors стабильны |
| REC-07 | P1 | Retention expiry / tombstone policy | До срока повтор безопасен; после срока поведение соответствует утверждённой policy, нет silent duplicate |
| ATOM-01 | P0 | Ошибка после domain mutation, до receipt/outbox | Rollback всех изменений; частичного commit нет |
| ATOM-02 | P0 | Ошибка после receipt, до audit/outbox | Rollback всего transaction |
| ATOM-03 | P0 | Ошибка при outbox insert | Domain mutation/receipt/audit rollback |
| ATOM-04 | P0 | Commit success, затем worker poll | Event виден только после commit |
| OUT-01 | P0 | 10+ workers claim один backlog | Один действующий lease per event; нет одновременных active claims |
| OUT-02 | P0 | Worker crash сразу после claim | Lease истекает; другой worker reclaim-ит событие |
| OUT-03 | P0 | Worker A lease истёк, B reclaim; A поздно ack | A stale ack rejected; только B может обновить state |
| OUT-04 | P0 | Lease renewal до expiry | Продление только при совпадении owner/token/generation |
| OUT-05 | P0 | Renewal после expiry или после reclaim | 0 rows updated / stale lease result; ownership не восстанавливается |
| OUT-06 | P0 | Process clock skew ±5 min | Lease semantics остаётся корректной благодаря DB clock |
| OUT-07 | P1 | Long provider call + heartbeat renewal | Нет двойного claim в пределах валидного lease; bounded max duration соблюдён |
| OUT-08 | P0 | Tenant suspended while event pending/leased | Поведение соответствует утверждённой suspension policy; нет несанкционированного delivery |
| RET-01 | P0 | Transient network/5xx/connection reset | Durable retry schedule; process restart не теряет next_attempt |
| RET-02 | P0 | Permanent validation/permission error | No infinite retry; terminal/dead-letter с safe error class |
| RET-03 | P1 | HTTP 429 + Retry-After | Delay honors validated bounded Retry-After |
| RET-04 | P1 | Exponential backoff + jitter | Delay находится в configured bounds; deterministic test clock/RNG |
| RET-05 | P0 | Max attempts reached | Dead-letter retained; alert/metric; no silent delete |
| RET-06 | P1 | Audited dead-letter replay | Actor/reason logged; Tenant scope revalidated; event identity policy enforced |
| RECNC-01 | P0 | Provider accepted request, client times out before response | State unknown/reconciliation_pending; blind duplicate not sent |
| RECNC-02 | P0 | Provider lookup says delivered | Mark delivered under current lease; evidence reference stored |
| RECNC-03 | P0 | Provider lookup says absent/not accepted | Retry only under defined proof and same idempotency key |
| RECNC-04 | P0 | Provider cannot resolve outcome | Manual hold/alert; no false delivered/no unbounded retry |
| COM-01 | P0 | Connection cut before COMMIT reaches server | No committed mutation/receipt/outbox; retry allowed only after resolution |
| COM-02 | P0 | Server commits; drop acknowledgement packet | Caller sees OUTCOME_UNKNOWN; receipt reconciliation returns committed result; no duplicate mutation |
| COM-03 | P0 | Server rolls back; drop acknowledgement | Caller sees OUTCOME_UNKNOWN first; after backend resolution receipt absence proves non-commit; same key retry succeeds once |
| COM-04 | P0 | Keep original backend/transaction in-flight while reconciliation reads | Absence is not prematurely treated as rollback; command remains unknown |
| COM-05 | P0 | Reconcile against lagging replica | Replica is rejected as authority; only writable primary/approved failover authority used |
| COM-06 | P0 | Failover during/after commit with configured RPO | Outcome follows documented replication guarantees; no unsupported durability claim |
| RUNTIME-01 | P0 | 3+ web processes + 3+ workers | Correctness independent of process-local singleton; no duplicate claims |
| RUNTIME-02 | P1 | Pool exhaustion / connection acquire timeout | Bounded failure/backpressure; no unbounded in-memory queue or lost command |
| RUNTIME-03 | P1 | Graceful shutdown with leased work | Stop claiming; finish bounded work or let lease expire; no false ack |
| RUNTIME-04 | P1 | SIGKILL/OOM/host termination | Recovery after lease expiry; receipts/outbox survive |
| RUNTIME-05 | P1 | PgBouncer transaction pooling (if deployed) | No reliance on session affinity/session advisory locks |
| ROLL-01 | P0 | Old app against expanded schema | Continues supported legacy path; no accidental reads/writes of new tables |
| ROLL-02 | P0 | New app with missing/incompatible schema | Fail closed; no fallback to file/SQLite or write-behind for transactional command |
| ROLL-03 | P0 | Worker pause/resume during backlog | No event loss; restart resumes durable schedule |
| ROLL-04 | P0 | Rollback after committed outbox event | Event/receipt retained; no dual-write or duplicate legacy command |
| ROLL-05 | P1 | Backfill restart after partial batch | Idempotent continuation; counts/checksums reconcile |
| ROLL-06 | P0 | Mixed app versions during rolling deployment | Explicit compatibility matrix; unsupported version refuses command admission |

### 5.1 Global acceptance gates

Implementation не может быть принят, пока одновременно не выполнено:

- Все P0 tests PASS на PG16 и PG17; P1 tests PASS до broad rollout.
- Никакого cross-tenant receipt, event claim, delivery, FK association или result disclosure.
- Atomicity: domain mutation + receipt + audit + outbox либо все committed, либо ни одно.
- Same idempotency key никогда не создаёт вторую бизнес-операцию.
- Stale lease owner не может менять durable delivery state.
- Unknown commit/provider outcome никогда не превращается в blind retry или fabricated success.
- Restart/SIGKILL не теряет committed events и receipt.
- CI runs привязаны к exact new implementation HEAD; hosted E2E подтверждает соответствующий deployed artifact/HEAD. Старые CI/Hosted результаты не переносятся на новый SHA.
- Нет регрессий в существующих Tenant isolation tests; внешняя Tenant audit остаётся отдельной.
- Runbook, metrics, alert thresholds, retention и restore/recovery drill утверждены.

---

## 6. План реализации после owner approval

| Этап | Scope | Deliverables | Exit criteria |
|---|---|---|---|
| S2-01A | Contract freeze | Owner decisions D-01…D-10; entity ownership matrix; provider contract; RPO/retention/topology | Signed/recorded decision; implementation scope explicitly approved |
| S2-01B | Schema foundation | Single migration authority; fence/receipt/outbox schema; indexes/FK/checks; runtime/migrator roles | PG16/17 migration tests; no code path enabled |
| S2-01C | Transaction Manager vertical slice | One command with fence + receipt + mutation + audit + outbox atomicity | REC/ATOM/TEN P0 PASS; commit-before-success |
| S2-01D | Worker state machine | Claim/renew/fence/ack/retry/dead-letter | OUT/RET P0 PASS with multi-worker fault injection |
| S2-01E | Delivery and reconciliation | Provider adapter, idempotency, unknown outcomes, reconciliation/manual hold | RECNC/COM P0 PASS in sandbox and disposable PG16/17 |
| S2-01F | Multi-process and rollout | pool budgets, worker deployment, allowlist, dashboards, runbooks, rollback | RUNTIME/ROLL P0 PASS; hosted exact HEAD evidence |
| S2-01G | Expansion | Additional command types, inbox, projection checkpoint/rebuild, legacy retirement plan | Separate scoped approvals per capability |

**Implementation scope approval must name:** allowed branch/ref, exact command/entity scope, migration owner, DDL permission, test/CI permission, PG environments, whether hosted deployment is allowed, and rollback authority. A general request to “implement S2-01” is not a substitute for approving unresolved choices.

---

## 7. Decisions requiring explicit owner approval

| Decision | Proposal default | Owner must approve |
|---|---|---|
| D-01 Migration authority | `pg-migrations.ts` single owner initially | Authority, TXCore DDL disposition, runtime/migrator roles |
| D-02 Tenant fence | Canonical Tenant row then Workspace row; generation check in transaction | Source tables, lifecycle states, ownership matrix, lock order |
| D-03 Receipt/hash | Tenant+command+key unique; versioned canonical JSON hash | Key scope, hash spec, status, retention, response privacy |
| D-04 Outbox | Immutable versioned event, aggregate ordering only where required | Event taxonomy, payload, sequence, retention |
| D-05 Lease | owner+token+generation+DB-clock expiry | Lease/heartbeat/max duration and suspension semantics |
| D-06 Retry/DLQ | Exponential full jitter + bounded Retry-After; durable DLQ | Budgets, caps, alert SLO, replay identity |
| D-07 Ambiguous COMMIT | Unknown until primary reconciliation proves outcome | RPO/failover authority, in-flight resolution, escalation |
| D-08 Runtime | Multi-process workers claim via PostgreSQL; bounded pools | Replica counts, PgBouncer mode, pool budget, roles |
| D-09 Rollout | Expand-first, per-command cutover, pause not purge | Allowlist, mixed-version support, rollback authority |
| D-10 Inbox/provider | Inbox separate slice; downstream idempotency required | Provider guarantees, webhook dedupe/retention, inbox scope |

Дополнительно требуют отдельного решения и не считаются закрытыми этим proposal: RLS policy/role model; backup/PITR/RPO/RTO; encryption/key custody; legal retention/privacy; blob atomicity/GC/object storage; search projection checkpoint/rebuild; operator/support permissions; tenant-only vs workspace-owned entity matrix; legacy snapshot retirement.

---

## 8. Scope, evidence и release guardrails

- Исходная точка — S2-00 commit `e053e10a894452291ddb26f6158f995041fe7b9d`; фактический Storage baseline и ограничения берутся из его inventory.
- `main` не изменяется данным design task.
- Issue #174 остаётся только Tenant isolation regression scope; Outbox/Storage work в него не добавляется.
- Не изменяются application code, SQL migrations, tests, CI/workflows, deployment или database contents.
- Публикация этого proposal не является approval на implementation.
- PG16/17 compatibility здесь — design review по документированным возможностям; реальные PG16/17 integration/fault-injection runs ещё не выполнялись и остаются acceptance gate.
- Внешний аудит не проводится в рамках этой работы.
- **AUDIT-008 = OPEN; AUDIT-009 = OPEN; customer-data admission = NO-GO** до отдельного решения владельца и соответствующей проверки.

## 9. Источники

1. S2-00 inventory at `e053e10a894452291ddb26f6158f995041fe7b9d`.
2. `docs/architecture/TRANSACTIONAL_CORE_ARCHITECTURE_DECISION.md` — target invariants and unresolved physical design.
3. `web/lib/server/storage/types.ts`, `index.ts`, `postgres.ts`, `pg-migrations.ts`, `store.ts`, `shutdown.ts` at S2-00 source baseline.
4. PostgreSQL 16/17 official docs linked in §4.

**Итоговый статус:** DESIGN PROPOSAL PUBLISHED; OWNER DECISIONS PENDING; IMPLEMENTATION NOT AUTHORIZED / NOT STARTED.
