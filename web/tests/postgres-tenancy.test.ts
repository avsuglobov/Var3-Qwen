import { mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Api } from "@/lib/api/types";
import type { ServerStore } from "@/lib/server/store";
import type { createWorkspace } from "@/lib/server/workspaces";
import type { runWithWorkspace } from "@/lib/server/workspaces/context";

/**
 * Промпт 1.1 (Этап 1, Шаг 1/3) — PostgreSQL и мультитенантность: тесты требуют живого
 * PostgreSQL. База берётся из TEST_DATABASE_URL (или DATABASE_URL); переменной нет или
 * сервер недоступен — suite честно пропускается (npm run check продолжает работать
 * на file/sqlite-драйверах). Локально: docker compose up postgres, TEST_DATABASE_URL=
 * postgresql://aiws:aiws@localhost:5432/aiws
 *
 * Проверяются три сценария из задания:
 *  1. Изоляция арендаторов — пользователь workspace B читает/меняет/удаляет лид, диалог и
 *     настройки workspace A → 404 (not_found), данные B не видят данные A.
 *  2. Конкурентные записи в одном workspace — одновременно 20 сообщений (диалоги) и
 *     обновления лида → все записи сохранены, потерь нет (мутации снимка атомарны в такте
 *     event loop, write-behind очередь драйвера сохраняет полноту и порядок).
 *  3. Полнотекстовый поиск на русском — запрос «тарифы» находит документ с «тарифов»
 *     (tsvector, конфиг 'russian', GIN) СТРОГО в своём workspace и не видит документы
 *     другого арендатора.
 */

const TEST_URL = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? "";

/** Проверка доступности PostgreSQL без import("pg") (динамический импорт внутри module-runner может зависнуть): TCP-подключение к хосту/порту из строки подключения. */
function pgAlive(url: string): Promise<boolean> {
  if (!url) return Promise.resolve(false);
  return new Promise((resolve) => {
    let target: URL;
    try {
      target = new URL(url);
    } catch {
      resolve(false);
      return;
    }
    const socket = new net.Socket();
    const done = (ok: boolean): void => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(2000);
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
    socket.connect(Number(target.port || 5432), target.hostname || "127.0.0.1");
  });
}

const pgReady = await pgAlive(TEST_URL);
const suite = describe.skipIf(!pgReady);

if (pgReady) {
  // Переменные окружения ДО первых динамических импортов серверных модулей
  // (драйвер выбирается при первом getServerStore()).
  process.env.AIWS_DB_DRIVER = "postgres";
  process.env.DATABASE_URL = TEST_URL;
  const dataDir = mkdtempSync(path.join(os.tmpdir(), "aiws-pg-tenancy-"));
  process.env.AIWS_DATA_DIR = dataDir;
  afterAll(() => rmSync(dataDir, { recursive: true, force: true }));
}

suite("PostgreSQL и мультитенантность (Промпт 1.1)", () => {
  let store: ServerStore;
  let api: () => Api;
  let runWs: (typeof runWithWorkspace) | null = null;
  let makeWs: typeof createWorkspace | null = null;

  beforeAll(async () => {
    const storeModule = await import("@/lib/server/store");
    store = storeModule.getServerStore();
    // Драйвер postgres: миграция схемы и загрузка состояния — до любых обращений к данным.
    await (store.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    // Чистый прогон: тестовая база опустошается (стартовые данные прошлых прогонов не влияют на счётчики).
    await (store.driver as unknown as { query(s: string): Promise<unknown> }).query(
      "TRUNCATE search_docs, workspace_kv, blobs, messages, leads, events, conversations, workspace_members, workspaces CASCADE"
    );
    api = (): Api => store.api;
    const wsModule = await import("@/lib/server/workspaces");
    const ctxModule = await import("@/lib/server/workspaces/context");
    makeWs = wsModule.createWorkspace;
    runWs = ctxModule.runWithWorkspace;
  });

  /** Дождаться очереди персистентности, чтобы проверки шли по факту записи в базу. */
  const flush = async (): Promise<void> => {
    await (store.driver as unknown as { flush(): Promise<void> }).flush();
  };

  it("1. изоляция арендаторов: B не читает/не меняет/не удаляет данные A (404), настройки раздельны", async () => {
    const wsA = await makeWs!("Альфа Тест", { userId: "user-a", role: "admin" });
    const wsB = await makeWs!("Бета Тест", { userId: "user-b", role: "admin" });

    // Данные workspace A: лид, диалог, настройки профиля.
    const leadA = await runWs!(wsA.id, () =>
      api().leads.create({
        id: "LD-9001",
        name: "Лид Альфы",
        channel: "site",
        stageId: "new",
        funnelId: "fn-sales",
        agentId: "ag-sales",
        value: 1000,
        events: [{ t: "12:00", actor: "ai", text: "Создан в тесте изоляции" }]
      })
    );
    const convA = await runWs!(wsA.id, () =>
      api().conversations.create({
        id: "CNV-9001",
        contactName: "Контакт Альфы",
        channel: "site",
        agentId: "ag-sales",
        mode: "ai",
        messages: [{ from: "client", text: "Сообщение арендатора Альфа" }],
        context: { who: "Клиент", channel: "site", history: "", nextStep: "", files: 0 }
      })
    );
    await runWs!(wsA.id, () => api().companyProfile.update({ name: "Альфа-профиль", about: "данные A", audience: "" }));

    // Пользователь workspace B обращается к записям A — ожидается 404 (not_found) и пустые чтения.
    await runWs!(wsB.id, async () => {
      await expect(api().leads.get(leadA.id)).resolves.toBeUndefined();
      await expect(api().leads.update(leadA.id, { name: "взлом" })).rejects.toMatchObject({ code: "not_found" });
      await expect(api().leads.remove(leadA.id)).rejects.toMatchObject({ code: "not_found" });
      await expect(api().conversations.get(convA.id)).resolves.toBeUndefined();
      await expect(api().conversations.remove(convA.id)).rejects.toMatchObject({ code: "not_found" });
      const profileB = await api().companyProfile.get();
      expect(profileB.name).not.toBe("Альфа-профиль");
    });

    // У A данные на месте — действия B ничего не изменили.
    await runWs!(wsA.id, async () => {
      await expect(api().leads.get(leadA.id)).resolves.toMatchObject({ name: "Лид Альфы" });
      await expect(api().conversations.get(convA.id)).resolves.toMatchObject({ contactName: "Контакт Альфы" });
      await expect(api().companyProfile.get()).resolves.toMatchObject({ name: "Альфа-профиль" });
    });

    // Списки тоже раздельны: в B нет ни лида, ни диалога A.
    await runWs!(wsB.id, async () => {
      expect((await api().leads.list()).map((l) => l.id)).not.toContain(leadA.id);
      expect((await api().conversations.list()).map((c) => c.id)).not.toContain(convA.id);
    });

    await flush();
    // Физическая изоляция в PostgreSQL: снимки A и B — разные строки workspace_kv (workspace_id).
    const pg = store.driver as unknown as { query(s: string, v?: unknown[]): Promise<{ rows: { workspace_id: string; key: string }[] }> };
    const rows = await pg.query("SELECT workspace_id, key FROM workspace_kv WHERE key LIKE 'aiws-db-v2@@ws:%'");
    const wsIds = new Set(rows.rows.map((r) => r.workspace_id));
    expect(wsIds.has(wsA.id)).toBe(true);
    expect(wsIds.has(wsB.id)).toBe(true);
    await flush();
  });

  it("2. конкурентные записи в одном workspace: 20 сообщений и правки лида одновременно — без потерь", async () => {
    const ws = await makeWs!("Параллель Тест", { userId: "user-c", role: "admin" });

    await runWs!(ws.id, async () => {
      const lead = await api().leads.create({
        id: "LD-9002",
        name: "Лид конкурентности",
        channel: "site",
        stageId: "new",
        funnelId: "fn-sales",
        agentId: "ag-sales",
        value: null,
        events: []
      });

      // Одновременно: 20 диалогов с сообщением + 10 смен статуса/значения лида.
      const ops = [
        ...Array.from({ length: 20 }, (_, i) =>
          api().conversations.create({
            id: `CNV-91${String(i).padStart(3, "0")}`,
            contactName: `Параллельный контакт ${i}`,
            channel: "site",
            agentId: "ag-sales",
            mode: "ai",
            messages: [{ from: "client", text: `Параллельное сообщение ${i}` }],
            context: { who: "Клиент", channel: "site", history: "", nextStep: "", files: 0 }
          })
        ),
        ...Array.from({ length: 10 }, (_, i) => api().leads.update(lead.id, { stageId: i % 2 === 0 ? "qualified" : "new", value: i }))
      ];
      await Promise.all(ops);

      const convs = await api().conversations.list();
      const texts = convs.map((c) => c.messages.map((m) => m.text).join("|"));
      for (let i = 0; i < 20; i += 1) expect(texts.some((t) => t.includes(`Параллельное сообщение ${i}`))).toBe(true);
      const leadAfter = await api().leads.get(lead.id);
      expect(leadAfter).toMatchObject({ name: "Лид конкурентности" });
      expect(leadAfter!.value).not.toBeNull();
    });

    await flush();
    // Персистентность: после flush в PostgreSQL сохранён снимок со всеми 20 диалогами.
    const pg = store.driver as unknown as { query(s: string, v?: unknown[]): Promise<{ rows: { value: string }[] }> };
    const rows = await pg.query("SELECT value #>> '{}' AS value FROM workspace_kv WHERE key = $1", [`aiws-db-v2@@ws:${ws.id}`]);
    expect(rows.rows).toHaveLength(1);
    const snapshot = JSON.parse(rows.rows[0].value) as { CONVERSATIONS: { id: string; messages: { text: string }[] }[] };
    const parallel = snapshot.CONVERSATIONS.filter((c) => c.id.startsWith("CNV-91"));
    expect(parallel).toHaveLength(20);
    expect(parallel.filter((c) => c.messages.length === 1)).toHaveLength(20);
    await flush();
  });

  it("3. русский поиск: «тарифы» находит «тарифов» в своём workspace, чужие документы не видны", async () => {
    const wsA = await makeWs!("Поиск Альфа", { userId: "user-a", role: "admin" });
    const wsB = await makeWs!("Поиск Бета", { userId: "user-b", role: "admin" });

    await runWs!(wsA.id, () =>
      api().conversations.create({
        id: "CNV-9200",
        contactName: "Клиент Альфы",
        channel: "site",
        agentId: "ag-sales",
        mode: "ai",
        messages: [{ from: "ai", text: "Отправил клиенту список тарифов и условия скидок" }],
        context: { who: "Клиент", channel: "site", history: "", nextStep: "", files: 0 }
      })
    );
    await runWs!(wsB.id, () =>
      api().conversations.create({
        id: "CNV-9300",
        contactName: "Клиент Беты",
        channel: "site",
        agentId: "ag-sales",
        mode: "ai",
        messages: [{ from: "ai", text: "Обсудили график запуска проекта" }],
        context: { who: "Клиент", channel: "site", history: "", nextStep: "", files: 0 }
      })
    );

    // Перестройка индекса — debounce 150 мс после записи снимка; flush очереди драйвера — после.
    await new Promise((resolve) => setTimeout(resolve, 400));
    await (store.driver as unknown as { flush(): Promise<void> }).flush();

    // В A запрос «тарифы» находит диалог с «тарифов» (морфология tsvector 'russian' + GIN).
    const hitsA = (await runWs!(wsA.id, () => store.driverSearch()!.query("тарифы", { limit: 50 }))) as { refId: string }[];
    expect(hitsA.some((h) => h.refId === "CNV-9200")).toBe(true);
    expect(hitsA.some((h) => h.refId === "CNV-9300")).toBe(false);

    // В B тот же запрос не видит документы Альфы.
    const hitsB = (await runWs!(wsB.id, () => store.driverSearch()!.query("тарифы", { limit: 50 }))) as { refId: string }[];
    expect(hitsB.some((h) => h.refId === "CNV-9200")).toBe(false);

    // Физическая проверка: индекс в PostgreSQL размечен workspace_id обоих арендаторов.
    const pg = store.driver as unknown as { query(s: string): Promise<{ rows: { workspace_id: string; ref_id: string }[] }> };
    const rows = await pg.query("SELECT workspace_id, ref_id FROM search_docs WHERE ref_id IN ('CNV-9200', 'CNV-9300')");
    expect(rows.rows).toHaveLength(2);
    expect(new Set(rows.rows.map((r) => r.workspace_id)).size).toBe(2);
    await flush();
  });
});
