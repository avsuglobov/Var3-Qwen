import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { exportSnapshotWithPrefs, importSnapshotWithPrefs } from "@/lib/server/prefs";

/**
 * Резервные копии (этап 29): снимок данных (api.data.exportJSON — работает и для файлового,
 * и для БД-драйвера) + secrets.json (ключи и auth — права 0600, вне снимка и экспорта) в
 * .data/backups/. Расписание — тикер раз в минуту: если с последней копии прошло ≥24 ч,
 * создаётся новая; максимум 5 копий, старые удаляются (ротация). Формат копии — {version, time,
 * snapshot, secrets} одним JSON-файлом. R4B (пункт 1.5): рядом с JSON-копией создаётся и
 * физический бэкап БД db-backup-<ts>.sqlite (better-sqlite3 db.backup — консистентный
 * онлайн-бэкап; драйвер без поддержки, например файловый, — пропускается молча).
 * ВАЖНО: копия содержит зашифрованный secrets.json, но НЕ содержит master.key — храните
 * master.key отдельно (AIWS_MASTER_KEY); без него восстановить ключи интеграций нельзя.
 * Восстановление (POST /api/backups/restore) прогоняет снимок через api.data.importJSON —
 * валидные коллекции заменяются, битые отбрасываются; secrets.json восстановлением
 * не трогается (текущая сессия и ключи интеграций остаются живыми), копия секретов лежит
 * в файле для ручного восстановления при потере.
 */

const BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const BACKUP_KEEP = 5;

function dataDir(): string {
  return process.env.AIWS_DATA_DIR ?? path.join(process.cwd(), ".data");
}

function backupsDir(): string {
  return path.join(dataDir(), "backups");
}

/** Список копий: имя файла, время создания, размер. Новые сверху. */
export function listBackups(): { file: string; time: number; sizeBytes: number }[] {
  const dir = backupsDir();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.startsWith("backup-") && f.endsWith(".json"))
    .map((f) => {
      const st = fs.statSync(path.join(dir, f));
      return { file: f, time: st.mtimeMs, sizeBytes: st.size };
    })
    .sort((a, b) => b.time - a.time);
}

/** Список физических копий БД (R4B): db-backup-<ts>.sqlite, новые сверху. */
function listDbBackups(): { file: string; time: number }[] {
  const dir = backupsDir();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.startsWith("db-backup-") && f.endsWith(".sqlite"))
    .map((f) => ({ file: f, time: fs.statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.time - a.time);
}

function backupFilePath(): string {
  // Уникальный суффикс: копии в одну миллисекунду не перезаписывают друг друга
  return path.join(backupsDir(), `backup-${Date.now()}-${randomUUID().slice(0, 6)}.json`);
}

/**
 * Создать копию: снимок данных из store (работает для любого драйвера) + secrets.json
 * (в копии он зашифрован, но master.key в копию НЕ попадает — хранить отдельно, см. шапку
 * модуля) + физический бэкап БД для SQLite-драйвера (R4B). Возвращает имя JSON-копии.
 */
export async function createBackup(reason: "schedule" | "manual"): Promise<string | null> {
  let snapshot: string;
  try {
    snapshot = await exportSnapshotWithPrefs(); // снимок + USER_PREFS: раскладка меню переживает восстановление
  } catch {
    return null; // store недоступен — копировать нечего
  }
  fs.mkdirSync(backupsDir(), { recursive: true });
  const secretsPath = path.join(dataDir(), "secrets.json");
  const payload = {
    version: 1,
    reason,
    time: Date.now(),
    snapshot,
    secrets: fs.existsSync(secretsPath) ? fs.readFileSync(secretsPath, "utf8") : null
  };
  const file = backupFilePath();
  fs.writeFileSync(file, JSON.stringify(payload), { mode: 0o600 });
  // R4B: физическая копия БД рядом с JSON-снимком. Драйвер без метода backup (файловый,
  // e2e-режимы) — пропуск; сбой не мешает JSON-копии, но помечается в логе.
  try {
    const { getServerStore } = await import("@/lib/server/store");
    const driver = getServerStore().driver;
    if (typeof driver.backup === "function") {
      const ok = await driver.backup(path.join(backupsDir(), `db-backup-${Date.now()}.sqlite`));
      if (!ok) console.warn("[backups] физическая копия БД не создана (драйвер вернул отказ)");
    }
  } catch (e) {
    console.warn("[backups] физическая копия БД не создана:", e instanceof Error ? e.message.slice(0, 200) : e);
  }
  // Ротация: оставляем последние BACKUP_KEEP копий (JSON и физические — независимо)
  const all = listBackups();
  for (const old of all.slice(BACKUP_KEEP)) fs.rmSync(path.join(backupsDir(), old.file), { force: true });
  for (const old of listDbBackups().slice(BACKUP_KEEP)) fs.rmSync(path.join(backupsDir(), old.file), { force: true });
  return path.basename(file);
}

/** Восстановить снимок из копии через importJSON. Секреты не трогаются. */
export async function restoreBackup(file: string): Promise<boolean> {
  const safe = path.basename(file);
  const p = path.join(backupsDir(), safe);
  if (!fs.existsSync(p)) return false;
  const parsed = JSON.parse(fs.readFileSync(p, "utf8")) as { snapshot?: string };
  if (typeof parsed.snapshot !== "string") return false;
  const { result } = await importSnapshotWithPrefs(parsed.snapshot);
  return result.imported.length > 0;
}

/**
 * Полная копия для скачивания (R5, пункт 1.5): свежая копия «manual» (снимок данных + БД +
 * зашифрованный secrets.json одним JSON-файлом); master.key в копию не попадает — файл
 * secrets.json на диске хранится шифротекстом «enc:v1:…», в копию идёт как есть. Возвращает
 * имя и полный путь файла; null — снимок недоступен.
 */
export async function createFullCopyForDownload(): Promise<{ file: string; path: string } | null> {
  const name = await createBackup("manual");
  if (!name) return null;
  return { file: name, path: path.join(backupsDir(), name) };
}

/** Момент последней копии (для тикера и UI); 0 — копий ещё не было. */
export function lastBackupTime(): number {
  const all = listBackups();
  return all.length > 0 ? all[0].time : 0;
}

const globalTick = globalThis as unknown as { __aiwsBackupTimer?: NodeJS.Timeout; __aiwsBackupLastError?: string };

/**
 * Тикер расписания бэкапов (раз в минуту): ≥24 ч с последней копии — создать; сбой не останавливает
 * таймер, последняя ошибка видна в UI. Идемпотентен: повторный вызов не плодит таймеры.
 */
export function startBackupTicker(): void {
  if (globalTick.__aiwsBackupTimer) return;
  globalTick.__aiwsBackupTimer = setInterval(() => {
    try {
      const last = lastBackupTime();
      if (Date.now() - last < BACKUP_INTERVAL_MS) return;
      void createBackup("schedule").then((file) => {
        if (file) globalTick.__aiwsBackupLastError = undefined;
      }).catch((e: unknown) => {
        globalTick.__aiwsBackupLastError = e instanceof Error ? e.message.slice(0, 200) : "неизвестная ошибка";
      });
    } catch (e) {
      globalTick.__aiwsBackupLastError = e instanceof Error ? e.message.slice(0, 200) : "неизвестная ошибка";
      console.warn("[backups] копия по расписанию не создана:", globalTick.__aiwsBackupLastError);
    }
  }, 60_000);
  globalTick.__aiwsBackupTimer.unref?.();
}

export function backupLastError(): string | undefined {
  return globalTick.__aiwsBackupLastError;
}

export function backupIntervalMs(): number {
  return BACKUP_INTERVAL_MS;
}
