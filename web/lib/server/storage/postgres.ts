import { Pool, type PoolClient } from "pg";
import { extractBlobs, hydrateBlobs } from "./attachments";
import { queryTokens, type SearchBackend, type SearchDoc, type SearchHit } from "@/lib/server/search";
import { STORAGE_KEY } from "@/lib/api/local-adapter";
import { currentWorkspaceId, DEFAULT_WORKSPACE_ID, workspaceContext } from "@/lib/server/workspaces/context";
import { migratePostgres, ensureWorkspaceRow } from "./pg-migrations";
import { migrateAuthoritativeStorage } from "./authoritative-migrations";
import { assertPgSafeHarness } from "./pg-safe-harness";
import type { StorageDriver } from "./types";
import { createAuthoritativeStorage, type AuthoritativeStorage } from "./authoritative";

/**
 * PostgreSQL-драйвер (Промпт 1.1 — Этап 1, Шаг 1/3): включается парой переменных
 * AIWS_DB_DRIVER=postgres + DATABASE_URL (см. docker-compose.yml и .env.example).
 *
 * Схема — storage/pg-migrations.ts: workspaces, workspace_members, conversations,
 * messages, leads, events, blobs (BYTEA), workspace_kv (JSONB) — все «тяжёлые» таблицы
 * с workspace_id → workspaces ON DELETE CASCADE и составными индексами; поиск —
 * search_docs (tsvector, конфиг 'russian', GIN) строго в пределах workspace.
 *
 * Контракт StorageDriver синхронный (движок снимка читает/пишет хранилище без await),
 * а клиент pg асинхронный, поэтому драйвер устроен как write-behind кэш: состояние
 * процесса (kv-строки, blobs, поисковые документы) — в памяти, каждая запись сразу
 * ставится в очередь персистентности и уходит в PostgreSQL (сериально, в порядке записи).
 * На старте выполняется миграция схемы и загрузка сохранённого состояния; до готовности
 * store отвечает 503 «unavailable» (см. store.ts) — частичной записи нет: ни один запрос
 * движка не выполняется до окончания загрузки. Один процесс-инстанс на базу — как у
 * SQLite-драйвера; запись снимка целиком идемпотентна (последний записавший выигрывает),
 * последовательность flush на каждый ключ соблюдается очередью.
 *
 * Арендаторы: все операции — по workspace текущего контекста (AsyncLocalStorage,
 * workspaces/context.ts; нет контекста — «default»). Blobs и поисковые документы
 * изолированы по workspace_id, сборка мусора blobs — только в пределах workspace.
 */

/** Строка kv в памяти: ключ → исходная JSON-строка (как у файлового драйвера). */
type KvMirror = Map<string, string>;

interface PostgresDriverExtra {
  /** DB-authoritative async boundary for multi-process mutations; legacy sync snapshot API remains compatibility-only. */
  authoritative: AuthoritativeStorage;
  /** Дождаться завершения очереди персистентности (тесты и асинхронный поиск). */
  flush(): Promise<void>;
  /** Готовность драйвера: миграция выполнена, состояние загружено. */
  isReady(): boolean;
  whenReady(): Promise<void>;
  /** Borrow a client from the same server pool for the Transaction Manager. */
  connect(): Promise<PoolClient>;
  /** SQL-запрос к базе (реестр workspace, разделение маршрутов — lib/server/workspaces). */
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
  /** Выполняет связанные control-plane изменения и аудит на одном соединении/в одной транзакции. */
  transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T>;
  /** Гарантирует строку workspace (guard FK для прямых SQL-записей реестра — routes/members). */
  ensureWorkspace(ws: string): Promise<void>;
  /** Этап 2: телеметрия очереди записи — {pending, failed, retries, lastFailedLabel, lastRetryLabel}. */
  writeHealth(): PostgresWriteHealth;
}

/** Телеметрия записи (этап 2): без секретов и значений записей — только счётчики и метки операций. */
export interface PostgresWriteHealth {
  /** Операций, ожидающих записи прямо сейчас. */
  pending: number;
  /** Операций, не сохранившихся в последнем drain (после исчерпания ретраев). */
  failed: number;
  /** Всего повторных попыток с момента создания драйвера. */
  retries: number;
  /** Метка последней несохранившейся операции (например «kv default/aiws-db-v2»). */
  lastFailedLabel: string | null;
  /** Метка последней операции, потребовавшей повтора. */
  lastRetryLabel: string | null;
}

/* --------------------------------- этап 2: классификация ошибок записи -------------------------------- */

/** Коды PostgreSQL, при которых повтор имеет смысл: разрывы соединения, serialization failure/deadlock,
 *  перегрузка подключений, «сервер не принимает соединения». Ошибки конфигурации (3D000/28000/42P01…),
 *  ограничений и некорректных данных (23505/23503/22P02…) НЕ повторяются — бессмысленные
 *  ретраи только затягивают сбой. */
const RETRYABLE_PG_CODES = new Set([
  "08000", "08001", "08003", "08006", "08007", "08P01",
  "40001", "40P01",
  "53300", "57P03"
]);

/** Временная ли ошибка (стоит ли повторять): код PostgreSQL или признак разрыва соединения.
 *  Экспортируется для юнит-тестов классификации (postgres-reliability). */
export function isRetryableWriteError(e: unknown): boolean {
  const err = e as { code?: string; message?: string } | null;
  if (!err) return false;
  if (err.code && RETRYABLE_PG_CODES.has(err.code)) return true;
  // ALTER DATABASE ... ALLOW_CONNECTIONS false produces 55000 while the database
  // is deliberately unavailable. Retry only this precise server-side condition;
  // other 55000 errors are not necessarily transient.
  if (err.code === "55000" && /database .+ is not currently accepting connections/i.test(err.message ?? "")) {
    return true;
  }
  return /ECONNRESET|ECONNREFUSED|EPIPE|ETIMEDOUT|Connection terminated|connection closed|timeout exceeded/i.test(err.message ?? "");
}

function createPostgresDriver(url: string): StorageDriver & PostgresDriverExtra {
  if (process.env.AIWS_PG_MULTI_PROCESS === "1") {
    throw new Error("CORE P0-E: multi-process PostgreSQL is blocked while legacy synchronous snapshot mutations remain active; migrate those domains to driver.authoritative first");
  }
  const pool = new Pool({ connectionString: url, max: 10 });
  pool.on("error", (e) => console.warn("[storage:pg] ошибка пула:", e.message));

  /* ---------------------------------------------------------- зеркало состояния */

  const kv = new Map<string, KvMirror>(); // workspaceId → key → JSON-строка
  const blobs = new Map<string, Map<string, Buffer>>(); // workspaceId → sha256 → байты
  const docs = new Map<string, SearchDoc[]>(); // workspaceId → поисковые документы

  /** Зеркало kv конкретного workspace — БЕЗ чтения ALS: workspaceId передаётся явно.
   *  Фоновые операции очереди (flush по таймеру/микротаску) не имеют контекста запроса,
   *  поэтому читать workspaceId внутри них из AsyncLocalStorage нельзя (дефект smoke-теста №1,
   *  «остаточный риск»): ws фиксируется в момент постановки в очередь. */
  const mirrorFor = (ws: string): KvMirror => {
    let inner = kv.get(ws);
    if (!inner) {
      inner = new Map();
      kv.set(ws, inner);
    }
    return inner;
  };

  /* ---------------------------------------------------------- очередь записи */

  interface PendingOp {
    run: () => Promise<void>;
    label: string;
  }
  const queue: PendingOp[] = [];
  let chain: Promise<void> = Promise.resolve();
  let started = false;
  /** Метки операций, не сохранившихся в последнем drain (flush() поверх этого бросает ошибку). */
  const failures: string[] = [];
  /** Этап 2: счётчики повторных попыток и метки последних проблемных операций (writeHealth). */
  let retryCount = 0;
  let lastRetryLabel: string | null = null;
  let lastFailedLabel: string | null = null;

  const enqueue = (op: PendingOp): void => {
    queue.push(op);
    if (!started) {
      started = true;
      // Порядок операций очереди — порядок записей в зеркале: каждый op выполняется после предыдущего.
      // Ошибка drain логируется полностью, но не роняет процесс (очередь — фоновой писатель).
      void Promise.resolve().then(() => drain()).catch((e: unknown) => {
        console.error("[storage:pg] очередь персистентности аварийно завершена:", e);
      });
    }
  };

  /** Полный лог причины ошибки записи (дефект №1: молчаливые потери данных): message,
   *  код/ограничение/детали PostgreSQL и стек — без усечения причины до одного сообщения. */
  const logWriteError = (label: string, e: unknown): void => {
    const err = e as { message?: string; stack?: string; code?: string; detail?: string; constraint?: string; hint?: string; routine?: string; table?: string; column?: string; schema?: string };
    const pg = [err.code && `code=${err.code}`, err.constraint && `constraint=${err.constraint}`, err.table && `table=${err.table}`, err.column && `column=${err.column}`, err.schema && `schema=${err.schema}`, err.routine && `routine=${err.routine}`, err.detail && `detail=${err.detail}`, err.hint && `hint=${err.hint}`]
      .filter(Boolean)
      .join(" ");
    console.error(`[storage:pg] запись не сохранена (${label}): ${err.message ?? "неизвестная ошибка"}${pg ? ` [${pg}]` : ""}\n${err.stack ?? ""}`);
  };

  /* -------------------------------- этап 2: ретраи и классификация ошибок ------------------------------- */

  /** Лимит повторов (AIWS_PG_WRITE_RETRIES, по умолчанию 3; 0 — без повторов; потолок 10 — бесконечных ретраев нет). */
  const retryLimit = (): number => {
    const raw = Number(process.env.AIWS_PG_WRITE_RETRIES ?? 3);
    return Number.isFinite(raw) ? Math.min(Math.max(Math.floor(raw), 0), 10) : 3;
  };
  /** База паузы повтора (AIWS_PG_WRITE_RETRY_DELAY_MS, по умолчанию 750; пауза — база × номер попытки). */
  const retryDelayMs = (): number => {
    const raw = Number(process.env.AIWS_PG_WRITE_RETRY_DELAY_MS ?? 750);
    return Number.isFinite(raw) ? Math.max(0, raw) : 750;
  };

  const logRetry = (label: string, attempt: number, e: unknown): void => {
    const err = e as { message?: string; code?: string };
    console.warn(`[storage:pg] временная ошибка записи (${label}), попытка ${attempt}: ${err.message ?? "неизвестная ошибка"}${err.code ? ` [code=${err.code}]` : ""} — повтор запланирован`);
  };

  /** Выполнение операции с ограниченными повторами для ВРЕМЕННЫХ ошибок (этап 2).
   *  Операции идемпотентны (INSERT … ON CONFLICT / DELETE), поэтому повтор не создаёт дублей. */
  const runWithRetries = async (op: PendingOp): Promise<void> => {
    const attempts = 1 + retryLimit();
    for (let attempt = 1; ; attempt += 1) {
      try {
        await op.run();
        return;
      } catch (e) {
        // Исчерпание попыток или не-временная ошибка — бросаем сразу, счётчик ретраев не растёт.
        if (attempt >= attempts || !isRetryableWriteError(e)) throw e;
        retryCount += 1; // считаем только ФАКТИЧЕСКИ выполняемые повторы
        lastRetryLabel = op.label;
        logRetry(op.label, attempt, e);
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs() * attempt));
      }
    }
  };

  const drain = async (): Promise<void> => {
    started = false;
    // Keep failed writes sticky until process restart. A background drain may fail
    // before an explicit flush(); clearing this list on the next empty drain would
    // falsely certify a CRM snapshot as durable after its write was already lost.
    while (queue.length > 0) {
      const op = queue.shift()!;
      chain = chain
        .then(() => runWithRetries(op))
        .catch((e: unknown) => {
          failures.push(op.label);
          lastFailedLabel = op.label;
          logWriteError(op.label, e);
        });
    }
    await chain;
  };

  /* ---------------------------------------------------------- загрузка и миграция */

  let ready: Promise<void> | null = null;
  let readyDone = false;

  const init = (): Promise<void> => {
    if (!ready) {
      ready = (async () => {
        const safeHarness = process.env.AIWS_PG_SAFE_HARNESS_REQUIRED === "1" &&
          (url === process.env.TEST_DATABASE_URL || url === process.env.DATABASE_URL);
        const migrationUrl = safeHarness ? process.env.AIWS_PG_MIGRATION_URL : url;
        if (safeHarness && !migrationUrl) {
          throw new Error("PostgreSQL safe harness requires a separate AIWS_PG_MIGRATION_URL");
        }
        const migrationPool = new Pool({ connectionString: migrationUrl ?? url, max: 1 });
        try {
          if (safeHarness) {
            const suite = process.env.PG_HARNESS_SUITE ?? "";
            await assertPgSafeHarness(pool, url, suite, "runtime");
            await assertPgSafeHarness(migrationPool, migrationUrl!, suite, "migrator");
          }
          await migratePostgres(migrationPool);
          await migrateAuthoritativeStorage(migrationPool);
          if (safeHarness) {
            const runtimeUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? url;
            const runtimeRole = decodeURIComponent(new URL(runtimeUrl).username);
            const quotedRuntimeRole = '"' + runtimeRole.replace(/"/g, '""') + '"';
            await migrationPool.query(
              "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO " + quotedRuntimeRole
            );
            await migrationPool.query(
              "GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO " + quotedRuntimeRole
            );
            await migrationPool.query(
              "GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.saas_control_plane_audit TO " + quotedRuntimeRole
            );
            const auditPermission = await pool.query(
              "SELECT has_table_privilege(current_user, 'public.saas_control_plane_audit', 'INSERT') AS can_insert"
            );
            if (auditPermission.rows[0]?.can_insert !== true) {
              throw new Error("PostgreSQL safe harness: runtime role lacks INSERT on saas_control_plane_audit after migration grants");
            }
          }
        } finally {
          await migrationPool.end();
        }
        // Загрузка сохранённого состояния: kv, blobs (в зеркале держим только id→bytes как есть).
        const wsRows = await pool.query<{ workspace_id: string; key: string; value: unknown }>(
          "SELECT workspace_id, key, value FROM workspace_kv"
        );
        for (const r of wsRows.rows) {
          let inner = kv.get(r.workspace_id);
          if (!inner) {
            inner = new Map();
            kv.set(r.workspace_id, inner);
          }
          inner.set(r.key, typeof r.value === "string" ? r.value : JSON.stringify(r.value ?? null));
        }
        const blobRows = await pool.query<{ workspace_id: string; id: string; bytes: Buffer }>(
          "SELECT workspace_id, id, bytes FROM blobs"
        );
        for (const r of blobRows.rows) {
          let inner = blobs.get(r.workspace_id);
          if (!inner) {
            inner = new Map();
            blobs.set(r.workspace_id, inner);
          }
          inner.set(r.id, r.bytes);
        }
        readyDone = true;
      })();
    }
    return ready;
  };

  // Этап 2: отказ стартовой загрузки (БД недоступна при старте) — честный лог, а не unhandled
  // rejection; store.ts продолжает отвечать 503 «unavailable» до готовности (whenReady бросает).
  void init().catch((e: unknown) => {
    console.error(
      "[storage:pg] стартовая загрузка PostgreSQL не выполнена (запросы данных отвечают 503 до готовности):",
      e instanceof Error ? e.message : e
    );
  });

  /** Оп записи kv-строки: workspaceId и значение фиксируются ЯВНО в момент постановки в
   *  очередь (через переданное зеркало, без чтения ALS внутри отложенного run) — flush по
   *  таймеру выполняется вне контекста запроса. Перед записью — guard строки workspace:
   *  FK workspace_kv → workspaces отклонял записи, если строки нет (дефект smoke-теста №1). */
  const flushKv = (ws: string, key: string, mirror: KvMirror): PendingOp["run"] => {
    const value = mirror.get(key); // значение на момент постановки в очередь
    return async () => {
      await ensureWorkspaceRow(pool, ws);
      if (value === undefined) {
        await pool.query("DELETE FROM workspace_kv WHERE workspace_id = $1 AND key = $2", [ws, key]);
        return;
      }
      // Снимок — JSON-строка целиком; в JSONB хранится как скаляр-строка (круговой переход точный).
      await pool.query(
        "INSERT INTO workspace_kv (workspace_id, key, value, updated_at) VALUES ($1, $2, to_jsonb($3::text), now())" +
          " ON CONFLICT (workspace_id, key) DO UPDATE SET value = excluded.value, updated_at = now()",
        [ws, key, value]
      );
    };
  };

  /* ---------------------------------------------------------- blobs и сборка мусора */

  const putBlob = (id: string, bytes: Buffer, workspaceId?: string): void => {
    const ws = workspaceId ?? wsOf();
    let inner = blobs.get(ws);
    if (!inner) {
      inner = new Map();
      blobs.set(ws, inner);
    }
    inner.set(id, bytes);
    enqueue({
      label: `blob ${ws}/${id}`,
      run: async () => {
        await ensureWorkspaceRow(pool, ws);
        await pool.query(
          "INSERT INTO blobs (workspace_id, id, bytes) VALUES ($1, $2, $3) ON CONFLICT (workspace_id, id) DO NOTHING",
          [ws, id, bytes]
        );
      }
    });
  };

  const getBlob = (id: string, workspaceId?: string): Buffer | null => {
    const ws = workspaceId ?? currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID;
    return blobs.get(ws)?.get(id) ?? null;
  };

  /** Сборка мусора blobs workspace: остаются только вложения, на которые ссылается последний снимок. */
  const gcBlobs = (ws: string, refs: Set<string>): void => {
    const inner = blobs.get(ws);
    if (!inner) return;
    for (const id of [...inner.keys()]) {
      if (refs.has(id)) continue;
      inner.delete(id);
      enqueue({
        label: `blob gc ${ws}/${id}`,
        run: async () => {
          await pool.query("DELETE FROM blobs WHERE workspace_id = $1 AND id = $2", [ws, id]);
        }
      });
    }
  };

  /* ---------------------------------------------------------- поисковый бэкенд */

  const wsOf = (): string => currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID;
  /** A Tenant-bound request may never select a different Workspace through driver arguments or retained handles. */
  const assertWorkspaceScope = (targetWorkspaceId: string): void => {
    const context = workspaceContext();
    if (context?.tenantId && context.workspaceId !== targetWorkspaceId) {
      throw new Error("PostgreSQL Tenant workspace boundary violation");
    }
  };
  /** Workspace suffix is part of the Store namespace and remains authoritative even if
   *  this driver executes in a different async bundle/context. Keep the suffix in the key
   *  for compatibility, but persist the row under the matching workspace_id column. */
  const workspaceFromStorageKey = (key: string): string => {
    const match = /@@ws:([A-Za-z0-9-]{1,64})$/.exec(key);
    return match?.[1] ?? wsOf();
  };

  const createPgSearchBackend = (workspaceId?: string): SearchBackend => {
    // Capture the Workspace at backend creation. Debounced/background search work must not
    // infer tenant identity from a possibly different AsyncLocalStorage module instance.
    const scopedWorkspaceId = workspaceId ?? wsOf();
    assertWorkspaceScope(scopedWorkspaceId);
    return ({
    kind: "postgres-tsv",
    replaceAll(next: readonly SearchDoc[]) {
      const ws = scopedWorkspaceId;
      assertWorkspaceScope(ws);
      docs.set(ws, [...next]);
      enqueue({
        label: `search ${ws}`,
        run: async () => {
          // дефект smoke-теста №3: индекс не наполнялся — FK search_docs → workspaces
          // отклонял вставки при отсутствии строки workspace; guard перед перестройкой.
          await ensureWorkspaceRow(pool, ws);
          await pool.query("DELETE FROM search_docs WHERE workspace_id = $1", [ws]);
          const rows = docs.get(ws) ?? [];
          for (const d of rows) {
            await pool.query(
              "INSERT INTO search_docs (workspace_id, key, type, ref_id, title, body, section, type_label)" +
                " VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (workspace_id, key) DO NOTHING",
              [ws, d.key, d.type, d.refId, d.title, d.body, d.section, d.typeLabel]
            );
          }
        }
      });
    },
    // Асинхронный запрос (интерфейс допускает Promise): сначала очередь персистентности,
    // затем tsquery('russian') по GIN-индексу строго в пределах workspace.
    async query(q, opts) {
      assertWorkspaceScope(scopedWorkspaceId);
      await init();
      await drain();
      const ws = scopedWorkspaceId;
      const tokens = queryTokens(q);
      if (tokens.length === 0) return [];
      // Префиксный поиск по лексемам: «тарифы» находит «тарифов» (морфология 'russian').
      const tsquery = tokens.map((t) => `${t}:*`).join(" & ");
      const params: unknown[] = [ws, tsquery, opts.limit];
      const typeFilter = opts.type ? " AND type = $4" : "";
      if (opts.type) params.push(opts.type);
      const rows = await pool.query<{ type: string; ref_id: string; title: string; snippet: string; section: string; type_label: string }>(
        "SELECT type, ref_id, title," +
          " ts_headline('russian', body, to_tsquery('russian', $2), 'StartSel=[[, StopSel=]], MaxWords=24, MinWords=12') AS snippet," +
          " section, type_label" +
          " FROM search_docs WHERE workspace_id = $1 AND tsv @@ to_tsquery('russian', $2)" +
          typeFilter +
          " ORDER BY ts_rank(tsv, to_tsquery('russian', $2)) LIMIT $3",
        params
      );
      return rows.rows
        .map((r) => ({
          type: r.type as SearchHit["type"],
          refId: r.ref_id,
          title: r.title,
          snippet: r.snippet,
          section: r.section,
          typeLabel: r.type_label
        }))
        .filter((r) => typeof r.refId === "string");
    }
    });
  };

  /* ---------------------------------------------------------- драйвер */

  const driver: StorageDriver & PostgresDriverExtra = {
    name: "postgres",
    authoritative: createAuthoritativeStorage(pool, init, assertWorkspaceScope),
    getItem: (k) => {
      const workspaceId = workspaceFromStorageKey(k);
      assertWorkspaceScope(workspaceId);
      const raw = mirrorFor(workspaceId).get(k);
      return raw === null || raw === undefined ? null : hydrateBlobs(raw, (id) => getBlob(id, workspaceId));
    },
    setItem: (k, v) => {
      const ws = workspaceFromStorageKey(k);
      assertWorkspaceScope(ws);
      const mirror = mirrorFor(ws); // namespace key carries explicit Workspace identity
      const { snapshot, refs } = extractBlobs(v, (id, bytes) => putBlob(id, bytes, ws));
      mirror.set(k, snapshot);
      // Run blob GC only when writing a workspace snapshot; preference keys carry no blob refs.
      if (k === STORAGE_KEY || k.startsWith(`${STORAGE_KEY}@@ws:`)) gcBlobs(ws, refs);
      enqueue({ label: `kv ${ws}/${k}`, run: flushKv(ws, k, mirror) });
    },
    removeItem: (k) => {
      const ws = workspaceFromStorageKey(k);
      assertWorkspaceScope(ws);
      mirrorFor(ws).delete(k);
      enqueue({ label: `kv del ${ws}/${k}`, run: flushKv(ws, k, mirrorFor(ws)) });
    },
    keys: (prefix) => {
      const ws = wsOf();
      assertWorkspaceScope(ws);
      return [...mirrorFor(ws).keys()].filter((k) => k.startsWith(prefix));
    },
    getBlob: (id, workspaceId) => {
      const ws = workspaceId ?? wsOf();
      assertWorkspaceScope(ws);
      return getBlob(id, ws);
    },
    writeGarbage(garbage, workspaceId) {
      const ws = workspaceId ?? wsOf();
      assertWorkspaceScope(ws);
      const key = ws === DEFAULT_WORKSPACE_ID ? STORAGE_KEY : `${STORAGE_KEY}@@ws:${ws}`;
      const mirror = mirrorFor(ws);
      mirror.set(key, garbage);
      enqueue({ label: `kv garbage ${ws}`, run: flushKv(ws, key, mirror) });
    },
    search: (workspaceId) => createPgSearchBackend(workspaceId),
    async flush() {
      await init();
      await drain();
      // Ошибки записи не глотаются молча: flush (тесты, асинхронный поиск, маршруты с
      // явным ожиданием) узнаёт о несохранённых операциях и пробрасывает причину наверх.
      if (failures.length > 0) {
        throw new Error(`PostgreSQL: не сохранено записей — ${failures.length} (${[...new Set(failures)].slice(0, 5).join("; ")})`);
      }
    },
    isReady: () => readyDone,
    whenReady: () => init(),
    connect: () => pool.connect(),
    query: (text, values) => pool.query(text, values as never[]),
    async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
      // Не начинать control-plane транзакцию поверх незавершённых write-behind записей:
      // иначе связанные legacy-изменения могли бы обогнать аудит или наоборот.
      await init();
      await drain();
      if (failures.length > 0) {
        throw new Error(`PostgreSQL: transaction blocked by ${failures.length} failed persistence operation(s)`);
      }
      const client = await pool.connect();
      let started = false;
      try {
        await client.query("BEGIN");
        started = true;
        const result = await work(client);
        await client.query("COMMIT");
        started = false;
        return result;
      } catch (error) {
        if (started) {
          try {
            await client.query("ROLLBACK");
          } catch {
            // Preserve the original transaction error.
          }
        }
        throw error;
      } finally {
        client.release();
      }
    },
    ensureWorkspace: (ws) => ensureWorkspaceRow(pool, ws),
    // Этап 2: телеметрия очереди записи для /api/health (failed > 0 — сигнал «данные могли не сохраниться»).
    writeHealth: () => ({
      pending: queue.length,
      failed: failures.length,
      retries: retryCount,
      lastFailedLabel,
      lastRetryLabel
    }),
    // Этап 2: завершение дожидается очереди персистентности (в пределах ретраев), логирует
    // несохранившееся и только затем закрывает пул соединений — сессии и сообщения не теряются
    // из-за мгновенного pool.end() поверх непустой очереди.
    close: async (): Promise<void> => {
      try {
        await drain();
        if (failures.length > 0) {
          console.error(`[storage:pg] close: не сохранено записей — ${failures.length} (${[...new Set(failures)].slice(0, 5).join("; ")})`);
        }
      } catch (e) {
        logWriteError("close", e);
      }
      await pool.end();
    }
  };
  return driver;
}

/** Кэш пула на процесс: несколько вызовов createStorageDriver (dev-HMR) не плодят соединения. */
const globalPg = globalThis as unknown as { __aiwsPgDriver?: StorageDriver & PostgresDriverExtra };

export function createPostgresDriverSingleton(url: string): StorageDriver & PostgresDriverExtra {
  if (!globalPg.__aiwsPgDriver) globalPg.__aiwsPgDriver = createPostgresDriver(url);
  return globalPg.__aiwsPgDriver;
}

/** Реэкспорт parseDbSnapshot для зеркального использования store.ts не нужен — см. search/index.ts. */
export type { SearchHit };
