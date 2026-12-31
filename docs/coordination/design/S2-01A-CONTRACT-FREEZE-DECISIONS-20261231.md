# S2-01A — Contract Freeze: пакет решений D-01…D-10

**Дата:** 2026-12-31  
**Статус:** PROPOSAL READY — OWNER APPROVAL REQUIRED  
**Документационная ветка:** `Coordination`  
**Исходный HEAD Coordination:** `3a1b8986e7b42aa451b38c2d263b6d078c9235fb`  
**Основание:** S2-00 Storage Inventory и S2-01 Design Proposal  
**Область:** физический контракт Transactional Core / Operation Receipts / Durable Outbox; не реализация.

> **Важно:** все D-01…D-10 имеют статус `PROPOSED`, а не `APPROVED`. Этот документ фиксирует технические рекомендации для решения владельца. Он не разрешает код, DDL, миграции, тесты, CI, deployment или изменение БД.

## 1. Executive summary

Рекомендуется строить новый транзакционный command path поверх PostgreSQL, не превращая существующий синхронный StorageDriver/write-behind API в транзакционный интерфейс. Для одной бизнес-команды доменная мутация, receipt, audit record и outbox event должны фиксироваться атомарно. Внешняя доставка выполняется только после commit и имеет at-least-once семантику с устойчивой downstream idempotency.

Ключевые рекомендуемые решения:

| Решение | Рекомендация | Статус |
|---|---|---|
| D-01 Migration authority | Один исполняемый владелец схемы — application `pg-migrations.ts`; TXCore migrations не запускать параллельно | PROPOSED |
| D-02 Tenant fencing | Tenant fence, затем Workspace fence; generation и lifecycle проверять под DB locks в той же транзакции | PROPOSED |
| D-03 Receipts | Уникальный scope Tenant + command namespace + idempotency key; версионированный canonical request hash | PROPOSED |
| D-04 Outbox | Immutable versioned event, атомарно с mutation/receipt/audit; ordering только по явно заданному aggregate | PROPOSED |
| D-05 Lease | DB-clock lease + случайный token + монотонная generation; все ack/renew/retry fenced | PROPOSED |
| D-06 Retry/DLQ | Durable exponential backoff с full jitter, bounded Retry-After и явным dead-letter/replay | PROPOSED |
| D-07 Unknown COMMIT | Не повторять вслепую; сохранить тот же operation identity и оставаться UNKNOWN, пока авторитетный исход не доказан | PROPOSED |
| D-08 Topology | Multi-process с самого начала; PostgreSQL — источник очереди и ownership; bounded pools | PROPOSED |
| D-09 Rollout | Expand-first, command-by-command allowlist; rollback через pause/forward-fix, не удаление backlog | PROPOSED |
| D-10 Provider/Inbox | Outbound at-least-once + provider idempotency/reconciliation; Inbox — отдельный scope и approval | PROPOSED |

## 2. Принципы и границы

1. PostgreSQL — source of truth для транзакционного бизнес-состояния.
2. Commit-before-success: подтверждённый успех команды возвращается только после подтверждённого COMMIT.
3. Domain mutation + operation receipt + audit + outbox — одна транзакция, если относятся к одной операции.
4. Outbox worker видит только committed события; сетевой вызов не выполняется внутри бизнес-транзакции.
5. Tenant/Workspace ownership и актуальная generation проверяются на стороне PostgreSQL в транзакции записи.
6. Повтор доставки ожидаем; exactly-once внешний эффект не обещается без гарантий провайдера.
7. Unknown COMMIT не равен rollback и не разрешается чтением с потенциально отстающей реплики.
8. Локальные Maps, Promise queues, таймеры и graceful shutdown не являются durable механизмом.
9. Все очереди, транзакции, retries, locks, payloads и worker concurrency ограничены.
10. Derived projections остаются rebuildable и не становятся источником истины.

## 3. Решения D-01…D-10

### D-01. Migration authority и TXCore bundle

**Проблема.** S2-00 обнаружил application migration runner в `web/lib/server/storage/pg-migrations.ts` (schema version 7) и отдельный набор `infra/txcore/migrations/TC-0101…TC-0108`/W-4. Совместное владение без единого порядка создаёт риск разъезда schema history, повторного DDL и несовместимого rollback.

**Рекомендация.** На первом rollout назначить `pg-migrations.ts` единственным исполняемым application-schema migration authority. TXCore bundle временно считать неактивным источником DDL: провести file-by-file inventory/checksum/overlap review и перенести необходимые изменения под единый runner либо оставить bundle архивным/генерируемым, но не исполнять вторым мигратором. Runtime DB role отделить от migration role; runtime не получает CREATE/ALTER/DROP.

**Альтернативы.**
- Отдельный TXCore runner — допустим только после формального разделения schema ownership, таблиц, порядка запуска и совместимости; сейчас это увеличивает число authority.
- Два runner с advisory lock — не рекомендуется: общий lock не устраняет различия version ledger, rollback и ownership.

**Последствия/критерии.** Один version ledger и checksum; повторный запуск идемпотентен; drift блокирует startup; два app instances одновременно не выполняют конфликтующие DDL; runtime role не может менять схему; PG16 и PG17 проверяются на пустой и существующей БД.

**Требуется утвердить:** единого владельца, судьбу TC-0101…TC-0108/W-4, минимальные DB roles и правило, что любые будущие миграции идут только через выбранный authority.

Статус: **PROPOSED**.

### D-02. Tenant/Workspace ownership и fencing

**Проблема.** Проверка tenant context в ALS, cache или отдельном preflight SELECT допускает TOCTOU и stale worker. Не все сущности обязаны быть Workspace-owned.

**Рекомендация.**
- Утвердить явную ownership matrix: каждая сущность Tenant-owned или Workspace-owned; Workspace принадлежит ровно одному Tenant.
- Для Workspace-owned строк хранить `tenant_id` и `workspace_id`; согласованность пары обеспечить составным FK/constraints.
- В транзакции записи сначала блокировать authoritative Tenant control row, затем Workspace control row (если применимо), всегда в одном глобальном порядке.
- Проверять lifecycle status и ожидаемую generation после получения блокировок и до любой мутации.
- Suspension/revocation увеличивает generation и сериализуется с командами тем же lock protocol.
- Любой worker сохраняет tenant/workspace identity и fence generation в durable claim; ack/retry/mutation требуют совпадения актуального fencing tuple.
- Не полагаться на один лишь RLS или app context: defense-in-depth, отдельное решение по RLS/roles.

**Альтернативы.** Workspace-only fence недостаточен для Tenant-wide suspension. Проверка только в приложении недостаточна. Универсальный lock всех Tenant rows для каждой операции безопаснее, но может создать contention; оптимизация допустима после тестов, не меняя логический порядок.

**Последствия/критерии.** TEN-01…TEN-07 и конкурентные suspend-vs-command тесты; stale generation не может писать или ack; составные FK блокируют cross-tenant association; все прямые SQL/worker paths используют тот же contract.

**Требуется утвердить:** canonical control entities/tables, lifecycle states, ownership matrix, generation semantics, lock modes/order, RLS policy и перечень обходных/maintenance ролей.

Статус: **PROPOSED**.

### D-03. Operation Receipts и canonical request hash

**Проблема.** Durable idempotency должна переживать рестарт, конкурентные повторы и неопределённый ответ клиенту.

**Рекомендация.**
- Уникальный ключ: `(tenant_id, command_namespace, idempotency_key)`; если одна команда имеет самостоятельные scope IDs, включить scope type/id в namespace contract, не полагаясь на client-provided tenant.
- Сервер генерирует или проверяет ключ; tenant identity берётся из авторизованного server context.
- Хранить `request_hash_version` и hash канонического семантического payload. Исключить transport-only поля; правила нормализации типов, null/missing, Unicode, чисел и вложенных объектов версионировать.
- Одинаковый key + одинаковый hash возвращает неизменный сохранённый результат/status; тот же key + другой hash даёт deterministic conflict.
- Конкурирующие reservation разрешаются уникальным constraint и транзакционным протоколом; одна бизнес-мутация может commit-иться.
- Receipt и mutation/outbox/audit commit-ятся вместе. Незавершённый receipt не должен становиться видимым как committed success.
- Сохранять минимальный безопасный result/reference; секреты и лишние персональные данные в receipt не дублировать.
- Retention должна превышать максимальное окно client retry, provider retry и reconciliation; удаление ключей — только после утверждённого срока и политики tombstone/expiry.

**Альтернативы.** Глобальный ключ без Tenant scope запрещён. Hash сырого HTTP body нестабилен к порядку ключей/transport metadata. Короткий TTL без tombstone создаёт риск повторной бизнес-операции.

**Последствия/критерии.** REC-01…REC-07, включая ≥50 конкурентных повторов; одна мутация/receipt/event set; hash mismatch conflict; изоляция Tenant A/B; deterministic canonicalization vectors.

**Требуется утвердить:** namespace/scope, формат и версию canonicalization, статусы receipt, result retention/privacy, TTL и поведение после expiry.

Статус: **PROPOSED**.

### D-04. Outbox schema, event identity и ordering

**Проблема.** Outbox должен сохранять committed intent, не допуская публикации до commit, потери при рестарте или ложной гарантии глобального порядка.

**Рекомендация.**
- Каждое событие имеет стабильный immutable event ID, Tenant ID, event type, schema version, aggregate identity/sequence (если требуется), payload, created-at DB timestamp и durable delivery state.
- Событие вставляется в той же транзакции, что и domain mutation, receipt и audit.
- Payload версионируется и содержит только минимально необходимое; credentials/секреты не помещаются в payload.
- Порядок гарантируется только внутри явно выбранного aggregate. Для такого aggregate sequence выделяется/проверяется транзакционно; следующий event не доставляется раньше предыдущего, если это часть доменного контракта.
- Не обещать глобальный commit order через sequence/ID: sequence allocation не доказывает commit order.
- Claim выбирает только committed, due, eligible events. Индексы строятся под Tenant/status/next_attempt и claim order; индексы/DDL — предмет отдельного физического дизайна.
- Retention delivered/dead-letter rows определяется аудитом и операционными требованиями; удаление backlog не является rollback.

**Альтернативы.** Глобальная строгая сериализация всех событий создаёт bottleneck и не требуется без доменного основания. Внешний enqueue после commit создаёт dual-write gap и запрещён.

**Последствия/критерии.** ATOM-01…ATOM-04, OUT-01, ROLL-04; ошибка на любом шаге до commit откатывает весь business unit; worker не видит uncommitted row; aggregate ordering тестируется при нескольких workers.

**Требуется утвердить:** event taxonomy, обязательные поля, payload policy/versioning, aggregate keys, ordering scope и retention.

Статус: **PROPOSED**.

### D-05. Lease, claim и fencing generation

**Проблема.** Lease без fencing допускает поздний ack старого worker после того, как событие уже перехвачено другим worker.

**Рекомендация.**
- Claim выполняется короткой транзакцией с row locking и `FOR UPDATE SKIP LOCKED`; внешняя сеть вызывается после commit claim.
- Lease expiry рассчитывается по DB clock, не по часам worker.
- Каждое успешное claim увеличивает монотонную lease generation и выдаёт новый непредсказуемый lease token; durable owner идентифицирует worker instance.
- Renew, ack, retry, dead-letter и reconciliation update используют compare-and-set по event ID + owner + token + generation + допустимому lease state/expiry; устаревший claim обновляет 0 строк.
- Renewal допускается только до истечения lease; позднее продление не воскрешает потерянное владение.
- Максимальная длительность внешнего вызова, heartbeat, lease duration и shutdown grace ограничены и согласованы.
- Tenant suspension policy: немедленно запрещает новые claims; для уже leased event worker обязан повторно проверить fence перед необратимым эффектом, если provider contract позволяет; иначе event переводится в hold/reconciliation, а политика компенсации определяется отдельно. Нельзя обещать отменить уже принятый провайдером эффект.

**Альтернативы.** Session advisory lock не подходит как durable lease и ненадёжен при PgBouncer transaction pooling. Только owner ID без generation не защищает от ABA/stale owner.

**Последствия/критерии.** OUT-01…OUT-08, RUNTIME-03/04; worker crash -> reclaim; A late ack after B reclaim -> rejected; DB clock isolates host skew; suspension test validates defined policy.

**Требуется утвердить:** lease/heartbeat/max duration, worker identity, renewal rules, stale-state handling и поведение для in-flight provider call при suspension.

Статус: **PROPOSED**.

### D-06. Retry, backoff, dead-letter и replay

**Проблема.** Retry должен переживать рестарт, ограничивать нагрузку и не повторять необратимые эффекты без проверки исхода.

**Рекомендация.**
- Хранить attempts, next_attempt_at, last safe error class, terminal reason и историю replay/audit в PostgreSQL.
- Для transient failures — exponential backoff с full jitter и верхним пределом; вычислять schedule детерминированно по event/attempt для тестирования.
- Уважать валидный Retry-After в заданных пределах; не позволять провайдеру назначить неограниченную задержку.
- Permanent errors (invalid payload, revoked permission, unsupported schema) переводить в terminal/dead-letter, а не retry бесконечно.
- Ограничить max attempts, event age, concurrency, per-Tenant rate и общий backlog; backpressure должен быть явным.
- Dead-letter не удаляет событие. Replay — отдельное audited действие с actor/reason, повторной Tenant authorization/fence и явной политикой event identity; replay не должен стирать предыдущую историю.
- Ошибки и состояния должны быть наблюдаемы без утечки payload/секретов.

**Альтернативы.** Линейный retry (как текущий legacy queue) не обеспечивает приемлемого backoff. Бесконечные retries создают hot loop и скрывают permanent failures.

**Последствия/критерии.** RET-01…RET-06; restart сохраняет next_attempt; 429 honors bounded Retry-After; DLQ retained/alerted; replay auditable and fenced.

**Требуется утвердить:** max attempts, backoff base/cap, max event age, Retry-After bounds, DLQ retention, alert SLO и replay roles.

Статус: **PROPOSED**.

### D-07. Unknown COMMIT, reconciliation и failover RPO

**Проблема.** Потеря соединения во время COMMIT не доказывает commit или rollback. Простое отсутствие receipt в SELECT не доказывает rollback, если исходная транзакция ещё выполняется, чтение идёт с lagging replica или failover потерял подтверждённые записи.

**Рекомендация.**
1. До отправки команды создать стабильный operation/idempotency key и использовать его при всех повторах; никогда не генерировать новый ключ для разрешения unknown outcome.
2. При потере подтверждения вернуть вызывающему слою состояние `OUTCOME_UNKNOWN`, не committed success и не обычную ошибку, подразумевающую безопасный повтор.
3. Запретить blind retry и конкурирующую новую мутацию до разрешения исхода. Повтор с тем же key допустим только через receipt protocol, который безопасно сериализует конкурентов с оригинальной транзакцией.
4. Reconciliation выполняется только на авторитетном writable primary/утверждённом failover leader, после того как исходная backend transaction гарантированно завершена или доказано, что она больше не может commit-иться.
5. Найденный committed receipt возвращает сохранённый результат. Отсутствие receipt может быть признано доказательством non-commit только после доказанного завершения исходной транзакции и при consistency/failover guarantees, исключающих потерю committed receipt.
6. Если состояние backend/primary/failover не позволяет доказать исход, операция остаётся `UNKNOWN`/manual hold; не fabricating success, не blind retry.
7. Для команд с требованием durability после подтверждённого commit требуется явно выбранная replication/failover policy. При asynchronous replication возможна потеря подтверждённого commit при failover; такой режим не может одновременно обещать нулевой RPO.
8. Не использовать PostgreSQL internal status files/catalog internals как application API. Prepared transactions не считать готовым решением без доказанного протокола, operational ownership и тестов.

**Альтернативы.** Немедленно считать receipt absence rollback — небезопасно. Чтение с replica — небезопасно. Автоматический повтор с новым ключом — создаёт duplicate business effect.

**Последствия/критерии.** COM-01…COM-06 и RECNC-01…RECNC-04; fault injection отдельно для loss-before-COMMIT, commit-then-drop-ack, rollback-then-drop-ack, in-flight original backend и failover. Тест должен доказать, что UNKNOWN сохраняется до надёжного исхода.

**Требуется утвердить:** поддерживаемую HA/failover модель, допустимый RPO, источник authoritative reconciliation, таймауты/escalation, поведение при неразрешимом unknown и обязательность synchronous replication для соответствующих команд.

Статус: **PROPOSED**.

### D-08. Multi-process topology и connection pools

**Проблема.** Process-local queue/Maps не обеспечивают координацию между репликами и не восстанавливаются после crash.

**Рекомендация.**
- С самого начала считать несколько web processes и несколько worker processes штатной конфигурацией.
- PostgreSQL хранит события, lease, retry schedule и ownership; worker coordination не зависит от in-memory singleton.
- Выделить отдельные бюджеты соединений для web commands, workers, migrations и operator/reconciliation; сумма worst-case pool × replicas должна оставаться ниже DB connection budget с резервом.
- Ограничить worker concurrency и claim batch; применять bounded acquire timeout/backpressure.
- Использовать transaction-scoped locks/context; не полагаться на session affinity при PgBouncer transaction pooling.
- Migration role не использовать в runtime. DB role и grants — least privilege.
- Зафиксировать deployment topology и поведение при rolling restart; worker shutdown прекращает новые claims, завершает ограниченную работу или оставляет lease истечь.

**Альтернативы.** Один worker process допустим как стартовый deployment choice, но не как correctness assumption. Process-local mutex не является межпроцессным lock.

**Последствия/критерии.** RUNTIME-01…RUNTIME-05, MIG-01/03; тесты минимум с 3 app processes и 3 workers; pool exhaustion ограничен и наблюдаем; PgBouncer mode явно проверен, если используется.

**Требуется утвердить:** число replicas, worker topology, PgBouncer mode, DB connection budget, per-role grants и ресурсные лимиты.

Статус: **PROPOSED**.

### D-09. Rollout, allowlist и rollback

**Проблема.** Одновременный cutover всех команд или удаление backlog при rollback создаёт риск потери событий и двойной записи.

**Рекомендация.**
- Expand-first: добавить совместимую схему и наблюдаемость до включения новых command paths.
- Включать только одну вертикаль/command namespace за раз через явный server-side allowlist.
- Worker delivery сначала запускается в disabled/shadow/diagnostic mode без внешнего эффекта; затем ограниченная активация для выбранного Tenant/scope после тестов.
- Старый и новый paths не должны dual-write одну бизнес-операцию без отдельного доказанного reconciliation protocol.
- Rollback приложения не удаляет receipts/outbox и не откатывает committed intent. При проблеме — pause claims/delivery, сохранить backlog, исправить forward либо использовать документированную совместимую версию.
- Новая версия отказывается принимать команду, если schema version/contract несовместим; запрещён fallback транзакционной команды на file/SQLite/write-behind.
- Backfill, если понадобится, должен быть resumable, idempotent, checksum/reconciliation checked и отдельным scope.

**Альтернативы.** Big-bang migration и destructive rollback запрещены. Автоматический replay в legacy path без idempotency proof запрещён.

**Последствия/критерии.** ROLL-01…ROLL-06; старый app работает только в поддержанном compatibility envelope; worker pause/resume не теряет backlog; mixed-version matrix зафиксирована.

**Требуется утвердить:** first vertical, allowlist criteria, owner on-call, pause/rollback authority, mixed-version window и условия расширения rollout.

Статус: **PROPOSED**.

### D-10. Provider idempotency и Inbox boundary

**Проблема.** После timeout внешний provider мог выполнить эффект, хотя приложение не получило ответ. Локальная транзакция не может атомарно включить удалённую систему.

**Рекомендация.**
- Передавать стабильный outbox event ID как provider idempotency key, если provider поддерживает такую семантику; scope и retention ключа должны покрывать весь retry/reconciliation window.
- Adapter описывает idempotency support, lookup/reconciliation API, retryable/permanent errors, Retry-After, timeout, rate limits и evidence reference.
- После timeout/reset без доказанного результата выставлять `DELIVERY_UNKNOWN`/reconciliation pending. Не повторять необратимый запрос без того же idempotency key или provider proof.
- Если provider не поддерживает idempotency и не позволяет lookup, документировать duplicate-effect risk; необратимые действия требуют manual hold/approval или другого provider contract.
- Внешняя доставка остаётся at-least-once. Exactly-once — только в пределах доказуемой границы idempotency, не сквозное обещание.
- Inbox/webhook deduplication — отдельная capability: unique provider + integration/Tenant scope + provider event ID; signature verification и server-side Tenant mapping; inbox receipt + domain handling атомарны. Ack provider — после durable acceptance. Не включать Inbox в первый outbound Outbox slice без отдельного approval.

**Альтернативы.** Payload hash вместо provider event ID может склеить разные легитимные события. Tenant ID из webhook payload не является доверенной идентичностью. Без provider dedupe нельзя обещать exactly-once effect.

**Последствия/критерии.** RECNC-01…RECNC-04; provider accepted + client timeout; provider lookup delivered/not-found/unknown; повтор использует тот же key; webhook duplicate и cross-tenant mapping проверяются в отдельной Inbox suite.

**Требуется утвердить:** список первых providers, гарантию и retention их idempotency keys, manual reconciliation policy и включение/отсрочку Inbox.

Статус: **PROPOSED**.

## 4. Взаимозависимости и конфликты

| Зависимость | Почему важна | Порядок |
|---|---|---|
| D-01 ↔ D-08 | Migration/runtime roles и pool topology определяют startup/DDL access | Утвердить совместно |
| D-02 ↔ D-03 | Receipt uniqueness и command scope зависят от Tenant ownership | D-02 до финализации D-03 |
| D-02 ↔ D-05 | Lease fencing должен учитывать Tenant generation/suspension | Совместный контракт |
| D-03 ↔ D-07 | Receipt — средство reconciliation, но отсутствие строки не доказывает rollback до resolution | D-03 + D-07 совместно |
| D-04 ↔ D-05 ↔ D-06 | Claim, lease и retry используют общие durable states/indexes | Утвердить единую state machine |
| D-04 ↔ D-10 | Event identity передаётся provider как idempotency key | D-04 до provider contract |
| D-07 ↔ D-08 | Failover topology и replication mode определяют authoritative reconciliation/RPO | Утвердить совместно |
| D-09 ↔ все | Rollback не может отменить уже committed receipts/events | После D-01…D-08 |
| Inbox ↔ D-10 | Inbound identity/ack — отдельный контракт, не побочный эффект outbound Outbox | Отдельный scope |

**Блокирующие решения для физического DDL:** D-01, D-02, D-03, D-04, D-05, D-07 и D-08. D-06/D-09/D-10 могут иметь defaults, но до реализации соответствующего worker/provider scope также требуют утверждения.

## 5. Предлагаемая целевая state model

Это логические состояния, не утверждённые enum/DDL:

- Outbox: `PENDING` → `LEASED` → `DELIVERED`; transient failure → `RETRY_SCHEDULED`; permanent/exhausted → `DEAD_LETTER`; ambiguous provider result → `RECONCILIATION_PENDING`; Tenant policy hold → `SUSPENDED_HOLD`.
- Lease ownership: `owner + token + generation + expires_at`; только текущий tuple может менять durable outcome.
- Receipt: committed result/status immutable for same key/hash; hash mismatch → conflict; caller-side outcome may be unknown until reconciliation. Do not expose uncommitted intermediate receipt as success.
- Provider outcome: `ACCEPTED/DELIVERED`, `DEFINITIVELY_NOT_ACCEPTED`, `UNKNOWN`; adapter must not map timeout to failure by assumption.

Переходы, допустимые повторные операции и terminal states должны быть формально описаны до DDL и покрыты transition tests.

## 6. Обновлённая acceptance contract

S2-01 proposal содержит 64 сценария MIG/TEN/REC/ATOM/OUT/RET/RECNC/COM/RUNTIME/ROLL. Рекомендация — сохранить весь набор и сделать следующее обязательным:

- Все P0 — PASS на реальных PostgreSQL 16 и 17; P1 — PASS до broad rollout.
- Tenant/fencing, receipt, outbox atomicity и lease semantics не мокируются.
- Concurrency runs используют независимые connections/processes; фиксируют topology и seed.
- Crash tests включают SIGKILL/process termination между claim, provider call и ack.
- COMMIT tests различают connection loss до commit, commit без ack, rollback без ack, исходную in-flight backend transaction и failover с конкретным RPO.
- Provider adapter mocks допустимы только для контролируемого ответа/timeout; provider гарантия должна быть подтверждена отдельно.
- CI/CORE Hosted evidence относится только к точному implementation HEAD и соответствующему deployed artifact; старые прогоны не переносятся.
- Никакой обязательный PG suite не может молча skip из-за отсутствия PostgreSQL.
- Build PASS не заменяет integration/fault-injection acceptance.

Дополнительные критерии для включения в test plan:
1. D-01: migration ledger/checksum drift и runtime DDL denial.
2. D-02: suspend-vs-command и stale worker fence race.
3. D-03: canonicalization vectors и retention boundary.
4. D-04: aggregate ordering без ложного global order.
5. D-05: stale token/generation не может ack/renew.
6. D-06: deterministic jitter bounds, DLQ replay audit.
7. D-07: исходная backend transaction in-flight; failover loss vs sync replication guarantee.
8. D-08: pool exhaustion/backpressure при нескольких репликах.
9. D-09: pause/resume и mixed-version rollout без потери backlog.
10. D-10: provider idempotency expiry и provider-without-dedupe manual hold.

## 7. Предлагаемый Implementation Scope после утверждения

Рекомендуемый порядок — узкие вертикальные этапы, не один большой PR:

| Slice | Область | Deliverable / exit gate |
|---|---|---|
| S2-01B | Schema foundation | Один migration authority, roles, fence/receipt/outbox schema; PG16/17 migration tests; command path ещё выключен |
| S2-01C | Transaction Manager vertical slice | Одна выбранная команда: Tenant fence + receipt + mutation + audit + outbox; REC/ATOM/TEN P0 PASS |
| S2-01D | Worker state machine | Durable claim/lease/renew/fence/ack/retry/DLQ; OUT/RET P0 PASS |
| S2-01E | Provider delivery/reconciliation | Один выбранный provider, idempotency adapter, unknown outcome/manual hold; RECNC/COM P0 PASS |
| S2-01F | Multi-process/rollout | Bounded pools, deployment topology, allowlist, pause/rollback, telemetry/runbooks; RUNTIME/ROLL P0 PASS |
| S2-01G | Expansion | Дополнительные commands, Inbox, projections/rebuild, legacy retirement — отдельные approvals |

**Первый вертикальный срез** следует выбрать из одной бизнес-команды с чётким Tenant ownership и контролируемым внешним эффектом; не начинать с платежей/необратимых действий, пока D-07/D-10 не доказаны.

Для каждого slice отдельное разрешение должно назвать: target branch/ref, команды/таблицы в scope, migration owner, DDL permission, test/CI permission, PG environments, hosted deployment permission и rollback authority.

## 8. Решения, требующие утверждения владельцем

Все строки ниже ждут явного решения. Рекомендации документа не являются согласием владельца.

| ID | Предлагаемый default | Что утвердить |
|---|---|---|
| D-01 | `pg-migrations.ts` — единственный migration runner; TXCore bundle не запускается параллельно | Authority, disposition TXCore DDL, DB roles |
| D-02 | Tenant fence → Workspace fence, DB generation check in-transaction | Control rows, lifecycle, ownership matrix, lock order, RLS |
| D-03 | Tenant + command namespace + key; versioned canonical hash | Scope, hash algorithm/canonicalization, receipt states, retention |
| D-04 | Immutable versioned event, aggregate ordering only where required | Event schema/taxonomy, aggregate keys, retention |
| D-05 | DB-clock lease + token + monotonic generation | Lease/heartbeat/max duration, suspension behavior |
| D-06 | Durable exponential full jitter, bounded Retry-After, DLQ | Budgets/caps, retention, alert SLO, replay authority |
| D-07 | UNKNOWN until authoritative reconciliation; no blind retry | HA/failover, RPO, reconciliation authority, manual escalation |
| D-08 | Multi-process workers, PostgreSQL coordination, bounded pools | Replica counts, PgBouncer mode, connection budgets/roles |
| D-09 | Expand-first, per-command allowlist, pause not purge | Rollout owner, allowlist, mixed-version window, rollback authority |
| D-10 | At-least-once + provider idempotency; Inbox separate slice | Initial providers, key retention, manual hold, Inbox scope |

Отдельные архитектурные вопросы остаются за пределами этих десяти решений и не считаются автоматически закрытыми: RLS details/DB role hardening; backup/PITR/restore drills and RPO/RTO; encryption/key custody; privacy/legal retention; blob atomicity/GC/object storage; search projection checkpoint/rebuild; operator/support access; complete entity ownership matrix; legacy snapshot retirement.

## 9. Статус и следующий gate

- S2-00: inventory COMPLETE для зафиксированного source set; contract freeze PARTIAL.
- S2-01: design proposal PUBLISHED.
- S2-01A: этот пакет рекомендаций подготовлен; **D-01…D-10 PROPOSED, OWNER APPROVAL PENDING**.
- S2-01B и последующие slices: NOT AUTHORIZED до явного утверждения решений и отдельного implementation scope.
- AUDIT-008/009: OPEN.
- Customer-data admission: NO-GO до отдельного решения и соответствующего evidence.
- Внешний аудит: отложен владельцем; этим документом не инициируется.

**Критерий завершения S2-01A:** владелец явно утвердил/отклонил/отложил каждое D-01…D-10; решения отражены в документе; затем подготовлен отдельный точный scope S2-01B. До этого код, DDL, миграции, тесты, CI и базы данных не меняются.
