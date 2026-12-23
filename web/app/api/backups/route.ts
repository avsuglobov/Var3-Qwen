import { guardPlatformOperatorApi } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/store";
import { backupIntervalMs, backupLastError, createBackup, lastBackupTime, listBackups, startBackupTicker } from "@/lib/server/backups";

/**
 * Полные СИСТЕМНЫЕ резервные копии (этап 29 → Промпт 1.1, Шаг 2/3): GET — список копий и
 * состояние расписания; POST — копия сейчас. Доступ — ТОЛЬКО системный суперадмин
 * (guardPlatformOperatorApi: админ default-workspace / legacy-глобальный админ; админ арендатора
 * получает 403). Копия содержит снимок default-данных, дамп БД (данные всех компаний),
 * зашифрованный secrets.json и зашифрованные файлы секретов всех workspace
 * (.data/secrets-ws/<id>.json — шифротекст копируется как есть, см. lib/server/backups.ts).
 * Копия данных ОДНОГО workspace без секретов — POST /api/backups/workspace.
 */

/** GET /api/backups — список системных копий + состояние расписания (системный суперадмин). */
export async function GET(req: Request) {
  const denied = await guardPlatformOperatorApi(req);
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

/** POST /api/backups — создать системную копию сейчас (системный суперадмин). */
export async function POST(req: Request) {
  const denied = await guardPlatformOperatorApi(req);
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
