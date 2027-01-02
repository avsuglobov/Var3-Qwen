import { FAIL_FLAG_KEY, LATENCY_KEY, STORAGE_KEY, createLocalApi } from "@/lib/api/local-adapter";
import { ApiError, type Api, type ApiErrorCode, type StorageLike } from "@/lib/api/types";
import { API_ERROR_HTTP_STATUS } from "@/lib/api/error-catalog";
import { collectDocs, parseDbSnapshot, type BlobText } from "@/lib/server/search";
import { attachmentTextOf } from "@/lib/server/ai/doc-text";
import { createStorageDriver, type StorageDriver } from "@/lib/server/storage";
import type { AuthoritativeStorage } from "@/lib/server/storage/authoritative";
import { DEFAULT_WORKSPACE_ID, currentWorkspaceId, runWithWorkspace, workspaceContext } from "@/lib/server/workspaces/context";

/**
 * Серверное хранилище (этап 4, этап 17): тот же движок, что и у адаптера localStorage (формат снимка
 * `aiws-db-v2`, Zod-валидация, демо-фикстуры), но состояние живёт на сервере, а не в браузере —
 * под движком снимка работает драйвер: SQLite (дефолт, `.data/db.sqlite3`), JSON-файл
 * (`.data/db.json`, остался для dev и e2e — `AIWS_DB_DRIVER=file`) или PostgreSQL
 * (`AIWS_DB_DRIVER=postgres` + `DATABASE_URL`, Промпт 1.1). Содержимое вложений вынесено
 * из снимка в blob-хранилище драйвера (файлы / таблица BLOB) — REST-контракт и клиент не меняются.
 * Клиент работает с хранилищем через REST-маршруты `app/api/*` и адаптер `lib/api/rest-adapter.ts`.
 *
 * Мультитенантность (Промпт 1.1, Этап 1): движок создаётся на workspace текущего запроса
 * (AsyncLocalStorage, lib/server/workspaces) — данные каждого workspace изолированы по
 * суффиксу ключа `@@ws:<id>` (PostgreSQL — workspace_kv по workspace_id). Default-workspace —
 * режим полной обратной совместимости (ключи прежние, контекст не обязателен).
 *
 * Для e2e и демонстрации настоящих сетевых состояний — `/api/debug`: серверная задержка ответов,
 * имитация недоступности (503) и «повреждение» хранилища (приложение восстанавливает демо-данные).
 */

export interface Faults {
  /** Все запросы к данным отвечают 503 (имитация недоступности сервиса). */
  fail: boolean;
  /** Серверная задержка каждого ответа, мс (0 — без задержки). */
  latencyMs: number;
}

export interface ServerStore {
  readonly api: Api;
  /** Драйвер хранения (пользовательские настройки lib/server/prefs.ts, вне движка снимка). */
  readonly driver: StorageDriver;
  /** Бэкенд полнотекстового поиска текущего драйвера (этап 26): null — нет поддержки. */
  driverSearch(): import("@/lib/server/search").SearchBackend | null;
  getFaults(): Faults;
  setFaults(patch: { fail?: boolean; latencyMs?: number }): Faults;
  /** Пишет в файл хранилища битый снимок и пересоздаёт движок: следующая загрузка отбросит битые коллекции. */
  corrupt(): void;
}

/** Известный битый снимок из проверок прототипа: не-массив вместо коллекции + запись с XSS-«id». */
const GARBAGE = JSON.stringify({ version: 1, LEADS: "oops", ONBOARDING: [{ id: 'x"><b id="pwn">', name: "x", done: true }] });

/**
 * Синхронизация поискового индекса (этап 26): после каждой записи снимка полный rebuild
 * через debounce 150 мс (быстрая серия мутаций — одна перестройка). Полная замена строк —
 * объём демо-данных мал; рассинхрон исключён конструкцией (индекс всегда собирается из
 * последнего снимка). Бэкенд берётся у драйвера: SQLite — FTS5, файл — линейный скан,
 * PostgreSQL — tsvector 'russian' + GIN строго в пределах workspace. Мультитенантность
 * (Промпт 1.1): таймер и pending-снимок — по workspace (ключ wsId); контекст workspace
 * в колбэке таймера восстанавливается через runWithWorkspace (ALS через setTimeout не проходит).
 */
function createSearchSync(driver: StorageDriver): (snapshotText: string, ws: string) => void {
  const globalSync = globalThis as unknown as { __aiwsSearchTimer?: Map<string, NodeJS.Timeout>; __aiwsSearchPending?: Map<string, string> };
  return (snapshotText: string, ws: string) => {
    const timers = (globalSync.__aiwsSearchTimer ??= new Map());
    const pending = (globalSync.__aiwsSearchPending ??= new Map());
    pending.set(ws, snapshotText);
    const prev = timers.get(ws);
    if (prev) clearTimeout(prev);
    const timer = setTimeout(() => {
      timers.delete(ws);
      // Контекст workspace восстанавливается: для default — вне контекста (режим совместимости).
      const restore = (): void => {
        try {
          const backend = driver.search(ws);
          if (!backend) return;
          const snapshot = parseDbSnapshot(pending.get(ws) ?? null);
          if (!snapshot) return;
          const blobText: BlobText = (blobId, name, mime) => {
            const bytes = driver.getBlob(blobId, ws);
            return bytes ? attachmentTextOf(name, mime, bytes) : null;
          };
          backend.replaceAll(collectDocs(snapshot, blobText));
        } catch (e) {
          const message = e instanceof Error ? e.message : "неизвестная ошибка";
          console.warn(`[search] перестройка индекса не удалась: ${message.slice(0, 200)}`);
        }
      };
      if (ws === DEFAULT_WORKSPACE_ID) restore();
      else runWithWorkspace(ws, restore);
    }, 150);
    timer.unref?.();
    timers.set(ws, timer);
  };
}

/** Флаги сбоя/задержки выдаются движку через те же ключи, что и в адаптере localStorage: guard() читает их из storage. */
function withFaults(storage: StorageLike, faults: Faults, searchSync: (snapshotText: string) => void): StorageLike {
  return {
    getItem: (k) => {
      if (k === FAIL_FLAG_KEY) return faults.fail ? "1" : null;
      if (k === LATENCY_KEY) return faults.latencyMs > 0 ? String(faults.latencyMs) : null;
      return storage.getItem(k);
    },
    setItem: (k, v) => {
      storage.setItem(k, v);
      if (k === STORAGE_KEY || k.startsWith(`${STORAGE_KEY}@@ws:`)) searchSync(v);
    },
    removeItem: (k) => storage.removeItem(k)
  };
}

/**
 * Пространство имён ключей workspace (Промпт 1.1): движок снимка не знает о мультитенантности —
 * он работает с теми же ключами; обёртка добавляет к каждому ключу суффикс `@@ws:<id>`.
 * Default-workspace идёт без суффикса — существующие установки (SQLite/file) продолжают
 * читать свои данные `aiws-db-v2` без миграции.
 */
function withWorkspaceNamespace(storage: StorageLike, ws: string): StorageLike {
  if (ws === DEFAULT_WORKSPACE_ID) return storage;
  const suffix = `@@ws:${ws}`;
  return {
    getItem: (k) => storage.getItem(k + suffix),
    setItem: (k, v) => storage.setItem(k + suffix, v),
    removeItem: (k) => storage.removeItem(k + suffix)
  };
}

function createStore(): ServerStore {
  const faults: Faults = { fail: false, latencyMs: 0 };
  const driver: StorageDriver = createStorageDriver();
  let engine: Api | null = null; // движок default-workspace (режим совместимости, ключи без суффикса)
  const engines = new Map<string, Api>(); // движки остальных workspace (ключи `@@ws:<id>`)
  const searchSync = createSearchSync(driver);
  const pgReady = (): boolean => {
    const pg = driver as Partial<{ isReady(): boolean }>;
    return !driver.name.startsWith("postgres") || pg.isReady?.() === true;
  };
  const apiOf = (ws: string): Api => {
    if (!pgReady()) {
      // Миграция/загрузка состояния PostgreSQL ещё идёт: честный 503 вместо частичных данных.
      throw new ApiError("unavailable", "Хранилище инициализируется — повторите запрос через несколько секунд");
    }
    if (ws === DEFAULT_WORKSPACE_ID) {
      if (!engine) engine = createLocalApi({ storage: withFaults(driver, faults, (t) => searchSync(t, ws)), latencyMs: 0 });
      return engine;
    }
    let e = engines.get(ws);
    if (!e) {
      e = createLocalApi({ storage: withFaults(withWorkspaceNamespace(driver, ws), faults, (t) => searchSync(t, ws)), latencyMs: 0 });
      engines.set(ws, e);
    }
    return e;
  };
  return {
    get api() {
      return apiOf(currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID);
    },
    driver,
    /**
     * Поисковый бэкенд текущего контекста: PostgreSQL — per-workspace (tsvector, 'russian',
     * GIN, workspace_id); file/sqlite — глобальный индекс default-workspace (у этих драйверов
     * поиск мультитенантным не является — для именованных workspace честно null).
     */
    driverSearch: () => {
      const ws = currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID;
      if (ws !== DEFAULT_WORKSPACE_ID && driver.name !== "postgres") return null;
      return driver.search(ws);
    },
    getFaults: () => ({ ...faults }),
    setFaults(patch) {
      if (patch.fail !== undefined) faults.fail = patch.fail;
      if (patch.latencyMs !== undefined) faults.latencyMs = Number.isFinite(patch.latencyMs) && patch.latencyMs > 0 ? patch.latencyMs : 0;
      return this.getFaults();
    },
    corrupt() {
      const ws = currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID;
      driver.writeGarbage(GARBAGE, ws);
      if (ws === DEFAULT_WORKSPACE_ID) engine = null;
      else engines.delete(ws); // движок workspace пересоздаётся: следующая загрузка разберёт битые данные
    }
  };
}

/** Синглтон через globalThis: dev-сервер пересоздаёт модуль при HMR, файл хранилища при этом общий. */
const globalStore = globalThis as unknown as { __aiwsServerStore?: ServerStore };

export function assertTenantStorageBoundary(
  driverName: StorageDriver["name"],
  context: ReturnType<typeof workspaceContext> = workspaceContext()
): void {
  if (context?.tenantId && driverName !== "postgres") {
    throw new ApiError("unavailable", "Tenant runtime requires PostgreSQL-backed workspace, blob and search isolation");
  }
}

export function getServerStore(): ServerStore {
  if (!globalStore.__aiwsServerStore) globalStore.__aiwsServerStore = createStore();
  const context = workspaceContext();
  // File/SQLite blobs and search indexes are physically global. Never allow a
  // Tenant-bound request/worker to reach them, including direct driver methods.
  assertTenantStorageBoundary(globalStore.__aiwsServerStore.driver.name, context);
  return globalStore.__aiwsServerStore;
}

/** Async PostgreSQL-only mutation boundary. New multi-process domains must use this API,
 *  not the legacy synchronous StorageLike snapshot contract. */
export function getAuthoritativeStorage(): AuthoritativeStorage {
  const driver = getServerStore().driver;
  if (!driver.authoritative) {
    throw new ApiError("unavailable", "DB-authoritative storage requires the PostgreSQL driver");
  }
  return driver.authoritative;
}

export const STATUS_BY_CODE: Record<ApiErrorCode, number> = API_ERROR_HTTP_STATUS;

/** Ошибки слоя данных → HTTP-ответ с телом {code, message[, detail]} (адаптер клиента разворачивает обратно в ApiError). */
export function errorResponse(e: unknown): Response {
  // Next.js can evaluate the same server module in separate route bundles. In that case
  // an ApiError created by a sibling bundle is not instanceof this bundle's ApiError.
  // Preserve the public error contract by validating the stable, serialized code shape.
  if (e && typeof e === "object") {
    const candidate = e as { code?: unknown; message?: unknown; detail?: unknown };
    if (typeof candidate.code === "string" &&
        Object.prototype.hasOwnProperty.call(STATUS_BY_CODE, candidate.code)) {
      const code = candidate.code as ApiErrorCode;
      return Response.json({
        code,
        message: typeof candidate.message === "string" ? candidate.message : "Ошибка API",
        ...(candidate.detail ? { detail: candidate.detail } : {})
      }, { status: STATUS_BY_CODE[code] });
    }
  }
  console.error("[api] внутренняя ошибка:", e);
  return Response.json({ code: "internal_error", message: "Внутренняя ошибка сервиса" }, { status: STATUS_BY_CODE.internal_error });
}

/** Тело запроса как JSON; битое тело — ApiError «validation» (маршруты не должны видеть SyntaxError). */
export async function readJsonBody(req: Request): Promise<unknown> {
  const text = await req.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError("validation", "Тело запроса не является корректным JSON");
  }
}
