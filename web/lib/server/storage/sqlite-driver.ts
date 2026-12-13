import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { extractBlobs, hydrateBlobs } from "./attachments";
import { collectDocs, createFtsBackend, ftsSchema, parseDbSnapshot, type BlobText } from "@/lib/server/search";
import { attachmentTextOf } from "@/lib/server/ai/doc-text";
import { STORAGE_KEY } from "@/lib/api/local-adapter";
import type { StorageDriver } from "./types";

/**
 * SQLite-драйвер (этап 17, дефолт): better-sqlite3, база `.data/db.sqlite3`.
 * Таблицы: `kv` — строка снимка под ключом `aiws-db-v2` (движок снимка не меняется),
 * `blobs` — содержимое вложений (BLOB, адресация sha256). Существующий `.data/db.json`
 * импортируется при первом запуске, если база ещё пуста (миграция без потери данных);
 * старый файл остаётся рядом как резервная копия.
 *
 * Ограничение — один инстанс процесса на каталог данных (планировщик in-process, см. этап 14):
 * запись снимка целиком идемпотентна, внешние блокировки не нужны. Postgres имеет смысл
 * только при мультиинстанс-развёртывании — в объём этапа не входит.
 */
export function createSqliteDriver(dataDir: string): StorageDriver {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new Database(path.join(dataDir, "db.sqlite3"));
  db.pragma("journal_mode = WAL");
  db.exec(
    "CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);" +
      "CREATE TABLE IF NOT EXISTS blobs (id TEXT PRIMARY KEY, bytes BLOB NOT NULL);" +
      ftsSchema()
  );
  // Поиск (этап 26): FTS5-таблица в той же базе; бэкенд создаётся здесь,
  // стартовая перестройка — ниже, по сохранённому снимку.
  const fts = createFtsBackend(db);

  const getStmt = db.prepare<[string], { value: string }>("SELECT value FROM kv WHERE key = ?");
  const putStmt = db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
  const delStmt = db.prepare("DELETE FROM kv WHERE key = ?");
  const blobPutStmt = db.prepare("INSERT INTO blobs (id, bytes) VALUES (?, ?) ON CONFLICT(id) DO NOTHING");
  const blobGetStmt = db.prepare<[string], { bytes: Buffer }>("SELECT bytes FROM blobs WHERE id = ?");
  const blobDelStmt = db.prepare("DELETE FROM blobs WHERE id = ?");
  const blobIdsStmt = db.prepare<[], { id: string }>("SELECT id FROM blobs");
  const putBlob = (id: string, bytes: Buffer): void => void blobPutStmt.run(id, bytes);
  const getBlob = (id: string): Buffer | null => blobGetStmt.get(id)?.bytes ?? null;

  // Текст вложений для индекса (этап 26): байты из blob-хранилища драйвера, текстовые — содержимое.
  const blobText: BlobText = (blobId, name, mime) => {
    const bytes = getBlob(blobId);
    return bytes ? attachmentTextOf(name, mime, bytes) : null;
  };

  // Стартовая перестройка индекса поиска по сохранённому снимку; после каждой записи
  // индекс синхронизирует store (lib/server/store.ts, debounce).
  {
    const stored = getStmt.get(STORAGE_KEY);
    const snapshot = parseDbSnapshot(stored ? hydrateBlobs(stored.value, getBlob) : null);
    if (snapshot) fts.replaceAll(collectDocs(snapshot, blobText));
  }

  const gc = (refs: Set<string>): void => {
    // Мультитенантность (Промпт 1.1): blobs — общая таблица всех workspace (ключи с `@@ws:`).
    // Сборка мусора по одному снимку удалила бы вложения других workspace — при наличии
    // именованных workspace GC приостанавливается (Postgres-драйвер собирает мусор строго per-workspace).
    if (db.prepare<[], { n: number }>("SELECT COUNT(*) AS n FROM kv WHERE key LIKE '%@@ws:%'").get()!.n > 0) return;
    for (const { id } of blobIdsStmt.all()) if (!refs.has(id)) blobDelStmt.run(id);
  };
  const isEmpty = (): boolean => db.prepare<[], { n: number }>("SELECT COUNT(*) AS n FROM kv").get()!.n === 0;

  // Миграция JSON → SQLite: legacy db.json переносится при первом запуске — сразу с выносом
  // вложений в blobs (base64 в сохранённом снимке не остаётся). Файл остаётся как резервная копия.
  const legacy = path.join(dataDir, "db.json");
  if (isEmpty() && fs.existsSync(legacy)) {
    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(legacy, "utf8"));
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed as Record<string, string>))
          if (typeof v === "string") putStmt.run(k, extractBlobs(v, putBlob).snapshot);
      }
    } catch (e) {
      console.error("[storage] миграция db.json не удалась (файл оставлен как есть):", e);
    }
  }

  return {
    name: "sqlite",
    getItem: (k) => {
      const row = getStmt.get(k);
      return row ? hydrateBlobs(row.value, getBlob) : null;
    },
    setItem: (k, v) => {
      const { snapshot, refs } = extractBlobs(v, putBlob);
      putStmt.run(k, snapshot);
      gc(refs);
    },
    removeItem: (k) => void delStmt.run(k),
    keys: (prefix) => db.prepare<[string], { key: string }>("SELECT key FROM kv WHERE key LIKE ?").all(prefix + "%").map((r) => r.key),
    getBlob,
    writeGarbage(garbage) {
      putStmt.run(STORAGE_KEY, garbage);
    },
    search: () => fts,
    /**
     * R4B (пункт 1.5): физический бэкап базы через better-sqlite3 db.backup — консистентная
     * копия SQLite-файла (включая WAL-состояние) без остановки приложения.
     */
    backup: (destPath) => db.backup(destPath).then(() => true),
    // Этап 2: интерфейс допускает void | Promise<void>; SQLite закрывается синхронно —
    // явный void-блок, чтобы результат db.close() не трактовался как значение.
    close: (): void => {
      db.close();
    }
  };
}
