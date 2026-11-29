import fs from "node:fs";
import path from "node:path";

/**
 * GET /api/health — признак живости процесса (этап 8): не касается хранилища,
 * отвечает всегда 200. Используется для проверки развёртывания и как цель
 * webhook-адаптера в e2e (реальная сеть не нужна). Этап 29: метрики эксплуатации —
 * uptime и память процесса, размер файлов .data (снимок, секреты, копии) через stat,
 * факт расписания бэкапов. Никаких секретов и содержимого данных — только числа.
 */
export async function GET() {
  const mem = process.memoryUsage();
  const dir = process.env.AIWS_DATA_DIR ?? path.join(process.cwd(), ".data");
  const statBytes = (f: string): number | null => {
    try {
      const st = fs.statSync(path.join(dir, f));
      return st.size;
    } catch {
      return null;
    }
  };
  let backupsCount = 0;
  let backupsBytes = 0;
  let lastBackupTime: number | null = null;
  try {
    const bdir = path.join(dir, "backups");
    if (fs.existsSync(bdir)) {
      const files = fs.readdirSync(bdir).filter((f) => f.startsWith("backup-") && f.endsWith(".json"));
      backupsCount = files.length;
      for (const f of files) {
        const st = fs.statSync(path.join(bdir, f));
        backupsBytes += st.size;
        if (lastBackupTime === null || st.mtimeMs > lastBackupTime) lastBackupTime = st.mtimeMs;
      }
    }
  } catch {
    // каталог копий недоступен — метрика просто не заполнена
  }
  return Response.json({
    ok: true,
    uptimeSec: Math.floor(process.uptime()),
    memory: { rssBytes: mem.rss, heapUsedBytes: mem.heapUsed },
    data: {
      dbBytes: statBytes("db.json"),
      secretsBytes: statBytes("secrets.json"),
      backupsCount,
      backupsBytes,
      lastBackupTime
    }
  });
}
