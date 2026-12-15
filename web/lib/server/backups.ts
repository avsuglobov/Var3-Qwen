import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { exportSnapshotWithPrefs, importSnapshotWithPrefs } from "@/lib/server/prefs";
import { listWsSecretsIds, secretsPath, wsSecretsPath } from "@/lib/server/secrets";
import { runWithWorkspace, runWithoutWorkspace } from "@/lib/server/workspaces/context";

/**
 * Резервные копии (этап 29 → Промпт 1.1, Шаг 2/3): два уровня изоляции.
 *
 * СИСТЕМНЫЙ бэкап (createBackup, .data/backups/, только системный суперадмин —
 * guardSystemApi в маршрутах): снимок default-данных (вне workspace-контекста), общий
 * secrets.json и зашифрованные файлы секретов ВСЕХ арендаторов .data/secrets-ws/<id>.json
 * (идут на диске уже шифротекстом и копируются как есть) + физическая копия БД (R4B) —
 * дамп содержит данные всех компаний. Расписание — тикер раз в минуту: ≥24 ч с последней
 * копии; максимум 5 копий (ротация). ВАЖНО: копия содержит шифротекст секретов, но НЕ
 * master.key — храните его отдельно (AIWS_MASTER_KEY); без него восстановить ключи нельзя.
 *
 * ВОРКСПЕЙС-копия (createWorkspaceBackup, .data/backups/ws/<workspaceId>/, admin этого
 * workspace — /api/backups/workspace): ТОЛЬКО снимок данных текущего workspaceId. Файлы
 * секретов (secrets.json, secrets-ws/*) и данные других компаний в копию не попадают никогда.
 *
 * Восстановление (POST /api/backups/restore) прогоняет снимок через api.data.importJSON —
 * валидные коллекции заменяются, битые отбрасываются; секреты восстановлением не трогаются.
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
 * Создать СИСТЕМНУЮ копию: снимок default-данных из store (вне workspace-контекста —
 * работает для любого драйвера) + secrets.json + зашифрованные секреты всех workspace + 
 * физическая копия БД (дамп данных всех компаний). Возвращает имя JSON-копии.
 */
export async function createBackup(reason: "schedule" | "manual"): Promise<string | null> {
  let snapshot: string;
  try {
    snapshot = await runWithoutWorkspace(() => exportSnapshotWithPrefs()); // default + USER_PREFS, вне арендаторов
  } catch {
    return null; // store недоступен — копировать нечего
  }
  fs.mkdirSync(backupsDir(), { recursive: true });
  // Секреты на диске уже зашифрованы (конверт {encrypted:true,v:1} — secrets.ts) — копируем как есть.
  const secretsWs: Record<string, string> = {};
  for (const id of listWsSecretsIds()) {
    try {
      secretsWs[id] = fs.readFileSync(wsSecretsPath(id), "utf8");
    } catch {
      /* файл исчез между листингом и чтением — пропускаем */
    }
  }
  const payload = {
    version: 1,
    scope: "system" as const,
    reason,
    time: Date.now(),
    snapshot,
    secrets: fs.existsSync(secretsPath()) ? fs.readFileSync(secretsPath(), "utf8") : null,
    secretsWs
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

/* ----------------------------------------------------- воркспейс-копии (Шаг 2/3) */

function wsBackupsDir(workspaceId: string): string {
  return path.join(dataDir(), "backups", "ws", workspaceId);
}

/** Список воркспейс-копий текущего арендатора: имя, время, размер. Новые сверху. */
export function listWorkspaceBackups(workspaceId: string): { file: string; time: number; sizeBytes: number }[] {
  const dir = wsBackupsDir(workspaceId);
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

/**
 * Копия ОДНОГО workspace (Промпт 1.1, Шаг 2/3): снимок данных текущего workspaceId
 * (exportSnapshotWithPrefs под runWithWorkspace) — и ничего больше. Файлы секретов
 * (.data/secrets.json, .data/secrets-ws/*) и данные других компаний в копию не попадают
 * никогда по построению: секреты живут вне снимка, контекст ограничивает выборку арендатором.
 */
export async function createWorkspaceBackup(workspaceId: string, reason: "manual" = "manual"): Promise<string> {
  const snapshot = await runWithWorkspace(workspaceId, () => exportSnapshotWithPrefs());
  const dir = wsBackupsDir(workspaceId);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `backup-${Date.now()}-${randomUUID().slice(0, 6)}.json`);
  const payload = { version: 1, scope: "workspace" as const, workspaceId, reason, time: Date.now(), snapshot };
  fs.writeFileSync(file, JSON.stringify(payload), { mode: 0o600 });
  // Ротация: те же BACKUP_KEEP копий, каталог каждого арендатора независимо.
  const all = listWorkspaceBackups(workspaceId);
  for (const old of all.slice(BACKUP_KEEP)) fs.rmSync(path.join(dir, old.file), { force: true });
  return path.basename(file);
}
