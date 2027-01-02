import type { StorageLike } from "@/lib/api/types";

/**
 * Драйвер хранения (этап 17): backend под движком снимка `createLocalApi`.
 * Движок видит только `StorageLike` (одна JSON-строка снимка под ключом `aiws-db-v2`) —
 * физический носитель (файл или SQLite) ему неизвестен, REST-контракт `collections/*` и клиент не меняются.
 *
 * Вложения сообщений (этап 6) выносятся из снимка в blob-хранилище драйвера: в сохранённом снимке
 * вместо base64 остаётся ссылка `blob:<sha256>`, а наружу (getItem → API) — снова честный base64.
 */
import type { SearchBackend } from "@/lib/server/search";
import type { AuthoritativeStorage } from "./authoritative";

export interface StorageDriver extends StorageLike {
  /** Present only for PostgreSQL; async DB-authoritative mutation API (legacy sync StorageLike remains compatibility mode). */
  readonly authoritative?: AuthoritativeStorage;
  readonly name: "file" | "sqlite" | "postgres";
  /**
   * Бэкенд полнотекстового поиска (этап 26): SQLite-драйвер — FTS5-таблица в той же базе,
   * файловый — линейный скан в памяти. Синхронизацию индекса выполняет store (после записи
   * снимка), драйвер только даёт к нему доступ; null — драйвер без поиска.
   */
  search(workspaceId?: string): SearchBackend | null;
  /** Содержимое вложения по идентификатору sha256 (сырые байты, без base64-обёртки) — null, если нет.
   *  workspaceId передаётся явно для фоновых/отложенных операций, не зависящих от ALS. */
  getBlob(id: string, workspaceId?: string): Buffer | null;
  /** Единая точка диагностики (e2e `/api/debug` corrupt): внутрь пишется битый снимок, движок восстановит демо-данные. */
  writeGarbage(garbage: string, workspaceId?: string): void;
  /** Список ключей с префиксом (пользовательские настройки, lib/server/prefs.ts: `aiws-pref:*`). */
  keys(prefix: string): string[];
  /**
   * R4B (пункт 1.5): физическая копия носителя в destPath (SQLite — db.backup, консистентный
   * онлайн-бэкап). null-опционально: драйверы без физической копии (файловый) метод не
   * реализуют — бэкап JSON-снимка продолжает работать.
   */
  backup?(destPath: string): Promise<boolean>;
  /**
   * Освобождение ресурсов (закрыть соединение SQLite). Этап 2: драйвер может вернуть
   * Promise (PostgreSQL дожидается очереди персистентности перед pool.end()) — синхронные
   * драйверы возвращают void, вызывающий код совместим с обоими вариантами.
   */
  close(): void | Promise<void>;
}
