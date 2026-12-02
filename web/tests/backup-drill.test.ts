/**
 * DR-репетиция восстановления из резервной копии (проверка плана DEPLOY.md): рабочий каталог
 * с данными → копия createBackup → потеря db.json → чистый store → restoreBackup → паритет
 * коллекций с моментом копии. Репетиция идёт через те же функции, что и продуктовые
 * маршруты /api/backups (сами маршруты покрыты в security.test.ts), и проверяет то, что
 * юнит-тесты по отдельности не проверяют: полный цикл «потеря → восстановление → данные те же».
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createBackup, lastBackupTime, listBackups, restoreBackup } from "@/lib/server/backups";
import { getServerStore } from "@/lib/server/store";
import { nextLeadId, nowTime } from "@/lib/selectors/crm";

let dir = "";

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-drill-")) + "/data";
  process.env.AIWS_DATA_DIR = dir;
  process.env.AIWS_DB_DRIVER = "file";
  delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  await getServerStore().api.data.loadDemo();
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  delete process.env.AIWS_DATA_DIR;
});

describe("DR-репетиция: потеря данных → восстановление из копии", () => {
  it("копия → удаление db.json → восстановление в чистый store → паритет коллекций", async () => {
    const store = getServerStore();
    // 1) Рабочие данные: демо-сид + реальные правки оператора
    const leads = await store.api.leads.list();
    await store.api.leads.create({
      id: nextLeadId(leads),
      name: "DR Клиент (репетиция)",
      channel: "email",
      stageId: "new",
      funnelId: "fn-sales",
      agentId: "ag-sales",
      value: 120000,
      lastActivity: nowTime(),
      note: "Создан в репетиции восстановления",
      events: [{ t: nowTime(), actor: "human", text: "Репетиция DR: лид до потери данных" }]
    });
    const tasks = await store.api.tasks.list();
    await store.api.tasks.create({ id: `TK-${tasks.length + 1000}`, title: "Репетиция DR", done: false, priority: "med", due: null, assignee: null, tag: "drill" });
    const before = JSON.parse(await store.api.data.exportJSON()) as Record<string, unknown>;
    expect(before.LEADS).not.toEqual([]);

    // 2) Копия через createBackup (та же функция, что POST /api/backups)
    const file = await createBackup("manual");
    expect(file).toBeTruthy();
    expect(listBackups().some((b) => b.file === file)).toBe(true);
    expect(lastBackupTime()).toBeGreaterThan(0);
    const backupRaw = fs.readFileSync(path.join(dir, "backups", file!), "utf8");
    const backup = JSON.parse(backupRaw) as { version: number; snapshot: string; secrets: string | null };
    expect(backup.version).toBe(1);
    const backupSnapshot = JSON.parse(backup.snapshot) as Record<string, unknown>;
    const prefs = backupSnapshot.USER_PREFS as unknown[]; // раунд 3: настройки едут в копии отдельной секцией
    expect(Array.isArray(prefs)).toBe(true);
    delete backupSnapshot.USER_PREFS;
    expect(backupSnapshot).toEqual(before); // в копии — ровно момент до потери
    expect(JSON.parse(backupRaw).secrets !== undefined).toBe(true); // секреты в копии (или null, если их нет)

    // 3) Потеря данных: db.json удаляется (в реальности — диск/сбой). По конструкции движка
    // (этап 31: отсутствующий файл → чистый старт) приложение стартует на пустой базе —
    // пользовательские правки потеряны, восстановить их может только копия.
    fs.rmSync(path.join(dir, "db.json"), { force: true });
    delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
    const lost = JSON.parse(await getServerStore().api.data.exportJSON()) as Record<string, unknown[]>;
    expect(lost.LEADS).toEqual([]); // чистый старт без демо-данных (этап 31)
    expect((lost.TASKS as unknown[]).some((t) => (t as { title: string }).title === "Репетиция DR")).toBe(false);

    // 4) Восстановление (та же функция, что POST /api/backups/restore)
    expect(await restoreBackup(file!)).toBe(true);
    const restored = JSON.parse(await getServerStore().api.data.exportJSON()) as Record<string, unknown>;

    // 5) Паритет: все коллекции вернулись, включая правки оператора
    expect(restored).toEqual(before);
    const leadsBack = (restored.LEADS as { name: string }[]).map((l) => l.name);
    expect(leadsBack).toContain("DR Клиент (репетиция)");
    expect((restored.TASKS as { title: string }[]).some((t) => t.title === "Репетиция DR")).toBe(true);

    // 6) Битая копия: restoreBackup бросает SyntaxError (маршрут превращает его в 400
    // «Файл копии повреждён»), данные при этом не затронуты
    const broken = path.join(dir, "backups", "backup-broken.json");
    fs.writeFileSync(broken, "{не-json");
    await expect(restoreBackup("backup-broken.json")).rejects.toBeInstanceOf(SyntaxError);
    expect(JSON.parse(await getServerStore().api.data.exportJSON())).toEqual(before);
  });
});
