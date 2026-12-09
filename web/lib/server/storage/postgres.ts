import { Pool } from "pg";
import { extractBlobs, hydrateBlobs } from "./attachments";
import { queryTokens, type SearchBackend, type SearchDoc, type SearchHit } from "@/lib/server/search";
import { STORAGE_KEY } from "@/lib/api/local-adapter";
import { currentWorkspaceId, DEFAULT_WORKSPACE_ID } from "@/lib/server/workspaces/context";
import { migratePostgres } from "./pg-migrations";
import type { StorageDriver } from "./types";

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
  /** Дождаться завершения очереди персистентности (тесты и асинхронный поиск). */
  flush(): Promise<void>;
  /** Готовность драйвера: миграция выполнена, состояние загружено. */
  isReady(): boolean;
  whenReady(): Promise<void>;
  /** SQL-запрос к базе (реестр workspace, разделение маршрутов — lib/server/workspaces). */
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
}

function createPostgresDriver(url: string): StorageDriver & PostgresDriverExtra {
  const pool = new Pool({ connectionString: url, max: 10 });
  pool.on("error", (e) => console.warn("[storage:pg] ошибка пула:", e.message));

  /* ---------------------------------------------------------- зеркало состояния */

  const kv = new Map<string, KvMirror>(); // workspaceId → key → JSON-строка
  const blobs = new Map<string, Map<string, Buffer>>(); // workspaceId → sha256 → байты
  const docs = new Map<string, SearchDoc[]>(); // workspaceId → поисковые документы

  const wsMirror = (m: Map<string, KvMirror>): KvMirror => {
    const ws = currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID;
    let inner = m.get(ws);
    if (!inner) {
      inner = new Map();
      m.set(ws, inner);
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

  const enqueue = (op: PendingOp): void => {
    queue.push(op);
    if (!started) {
      started = true;
      // Порядок операций очереди — порядок записей в зеркале: каждый op выполняется после предыдущего.
      void Promise.resolve().then(drain);
    }
  };

  const drain = async (): Promise<void> => {
    started = false;
    while (queue.length > 0) {
      const op = queue.shift()!;
      chain = chain.then(() => op.run()).catch((e: unknown) => {
        const message = e instanceof Error ? e.message : "неизвестная ошибка";
        console.warn(`[storage:pg] запись не сохранена (${op.label}): ${message.slice(0, 300)}`);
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
        await migratePostgres(pool);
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

  void init();

  const flushKv = (ws: string, key: string): PendingOp["run"] => {
    const value = wsMirror(kv).get(key); // читаем на момент исполнения очереди
    return async () => {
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

  const putBlob = (id: string, bytes: Buffer): void => {
    const ws = currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID;
    let inner = blobs.get(ws);
    if (!inner) {
      inner = new Map();
      blobs.set(ws, inner);
    }
    inner.set(id, bytes);
    enqueue({
      label: `blob ${ws}/${id}`,
      run: async () => {
        await pool.query(
          "INSERT INTO blobs (workspace_id, id, bytes) VALUES ($1, $2, $3) ON CONFLICT (workspace_id, id) DO NOTHING",
          [ws, id, bytes]
        );
      }
    });
  };

  const getBlob = (id: string): Buffer | null => {
    const ws = currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID;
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

  const createPgSearchBackend = (): SearchBackend => ({
    kind: "postgres-tsv",
    replaceAll(next: readonly SearchDoc[]) {
      const ws = wsOf();
      docs.set(ws, [...next]);
      enqueue({
        label: `search ${ws}`,
        run: async () => {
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
      await init();
      await drain();
      const ws = wsOf();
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

  /* ---------------------------------------------------------- драйвер */

  const driver: StorageDriver & PostgresDriverExtra = {
    name: "postgres",
    getItem: (k) => {
      const raw = wsMirror(kv).get(k);
      return raw === null || raw === undefined ? null : hydrateBlobs(raw, getBlob);
    },
    setItem: (k, v) => {
      const ws = wsOf();
      const { snapshot, refs } = extractBlobs(v, putBlob);
      wsMirror(kv).set(k, snapshot);
      gcBlobs(ws, refs);
      enqueue({ label: `kv ${ws}/${k}`, run: flushKv(ws, k) });
    },
    removeItem: (k) => {
      const ws = wsOf();
      wsMirror(kv).delete(k);
      enqueue({ label: `kv del ${ws}/${k}`, run: flushKv(ws, k) });
    },
    keys: (prefix) => [...wsMirror(kv).keys()].filter((k) => k.startsWith(prefix)),
    getBlob,
    writeGarbage(garbage) {
      const ws = wsOf();
      wsMirror(kv).set(STORAGE_KEY, garbage);
      enqueue({ label: `kv garbage ${ws}`, run: flushKv(ws, STORAGE_KEY) });
    },
    search: () => createPgSearchBackend(),
    async flush() {
      await init();
      await drain();
    },
    isReady: () => readyDone,
    whenReady: () => init(),
    query: (text, values) => pool.query(text, values as never[]),
    close: () => void pool.end()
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
