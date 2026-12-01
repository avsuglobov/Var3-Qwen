import { guardApi } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/store";
import { backupIntervalMs, backupLastError, createBackup, lastBackupTime, listBackups, startBackupTicker } from "@/lib/server/backups";

/**
 * Резервные копии (этап 29): GET — список копий и состояние расписания (admin); POST — копия
 * сейчас (admin). Расписание: копия раз в 24 ч, максимум 5 (ротация), тикер стартует при первом
 * запросе. Копия содержит снимок db.json и secrets.json (ключи + auth, права 0600).
 */

/** GET /api/backups — список копий + состояние расписания. */
export async function GET(req: Request) {
  const denied = guardApi(req, "admin");
  if (denied) return denied;
  try {
    startBackupTicker();
    return Response.json({
      items: listBackups(),
      intervalMs: backupIntervalMs(),
      keep: 5,
      lastBackupTime: lastBackupTime(),
      lastError: backupLastError()
    });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/backups — создать копию сейчас. */
export async function POST(req: Request) {
  const denied = guardApi(req, "admin");
  if (denied) return denied;
  try {
    startBackupTicker();
    const file = await createBackup("manual");
    if (!file) return Response.json({ message: "Снимок ещё не создан — копировать нечего" }, { status: 400 });
    return Response.json({ ok: true, file }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
