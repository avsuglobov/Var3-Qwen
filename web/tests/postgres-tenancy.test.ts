import { mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Api } from "@/lib/api/types";
import type { ServerStore } from "@/lib/server/store";
import type { createWorkspace } from "@/lib/server/workspaces";
import type { runWithWorkspace } from "@/lib/server/workspaces/context";
import { createSession, createUser, guardPlatformOperatorApi, guardTenantApi } from "@/lib/server/auth";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";
import { generateApiKey, guardV1, hashApiKey } from "@/lib/server/api-keys";
import { resolveImportRowRecovery } from "@/lib/server/saas/product-blocks-contract";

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
 *  4. Реальная персистентность (дефекты smoke-теста Промпта 3.2, Этап 3) — сущности
 *     (воркспейс, AI-сотрудник, статья БЗ с «тарифов», лид, задача, счёт, default-профиль)
 *     переживают имитацию перезапуска Node.js: пул закрывается, синглтоны процесса
 *     сбрасываются, состояние читается из PostgreSQL заново; поиск «тарифы» находит статью;
 *     payTokenOf (registerPublicRoute → workspace_kv default) не отклоняется FK.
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
if (process.env.AIWS_PG_LIVE_REQUIRED === "1" && !pgReady) {
  throw new Error("AIWS_PG_LIVE_REQUIRED=1, but the PostgreSQL test database is unavailable");
}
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

  it("adds positive Tenant and membership generation epochs to the control-plane schema", async () => {
    const pg = store.driver as unknown as { query(s: string): Promise<{ rows: { table_name: string; column_name: string; column_default: string | null }[] }> };
    const result = await pg.query(
      "SELECT table_name, column_name, column_default " +
      "FROM information_schema.columns " +
      "WHERE table_schema = current_schema() " +
      "AND ((table_name = 'saas_tenants' AND column_name = 'generation_epoch') " +
      "OR (table_name = 'saas_tenant_memberships' AND column_name = 'scope_generation_epoch'))"
    );
    expect(result.rows.map((row) => row.table_name + "." + row.column_name).sort()).toEqual([
      "saas_tenant_memberships.scope_generation_epoch",
      "saas_tenants.generation_epoch"
    ]);
    expect(result.rows.every((row) => row.column_default !== null)).toBe(true);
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

  it("4. реальная персистентность (имитация перезапуска процесса): сущности читаются из PostgreSQL, поиск и billing работают", async () => {
    const ws = await makeWs!("Персист Прод", { userId: "user-p", role: "admin" });

    // Default-контекст (режим совместимости): раньше записи без строки default в workspaces
    // отклонялись FK и молча терялись (дефект smoke-теста №1).
    await api().companyProfile.update({ name: "Дефолт Персист", about: "описание default", audience: "" });

    // Данные арендатора: AI-сотрудник, статья БЗ со словом «тарифов» (документ с вложением),
    // лид в CRM на новом этапе, задача, счёт.
    await runWs!(ws.id, async () => {
      await api().agents.create({
        id: "AG-9001",
        name: "Менеджер Анна Персист",
        role: "support",
        status: "idle",
        monogram: "МА",
        summary: "Проверка персистентности",
        instruction: "Отвечать вежливо",
        funnelId: "fn-sales",
        channels: ["site"],
        knowledge: ["тарифы компании"],
        knowledgeScope: "selected",
        knowledgeSourceIds: ["ks-1"],
        funnel: [],
        approvals: [{ action: "Скидка больше 10%", mode: "approve", note: "" }]
      });
      await api().documents.create({
        id: "DOC-9001",
        type: "offer",
        number: "КП-9001",
        client: "ООО Тарифов",
        status: "pending",
        approver: "admin",
        amount: 9500,
        attachment: {
          name: "kb-article-tarify.txt",
          size: 40,
          mime: "text/plain",
          data: Buffer.from("Статья базы знаний об изменении тарифов", "utf8").toString("base64")
        }
      });
      await api().leads.create({
        id: "LD-9003",
        name: "Лид Персист",
        channel: "site",
        stageId: "qualified",
        funnelId: "fn-sales",
        agentId: "ag-sales",
        value: 2500,
        events: [],
        phone: "+7 900 000-00-00"
      });
      await api().tasks.create({ id: "TSK-9001", title: "Подготовить КП по тарифу Бизнес", done: false, priority: "med" });
      await api().invoices.create({ id: "inv-9001", number: "INV-9001", amountRub: 9500, purpose: "персистентность", status: "sent", createdAt: "2026-12-10 10:00", history: [] });
    });

    await flush();
    // Перестройка поискового индекса — debounce 150 мс после записи снимка.
    await new Promise((resolve) => setTimeout(resolve, 400));
    await flush(); // flush бросает ошибку, если какие-то записи не сохранились (ошибки не глотаются)

    // --- имитация перезапуска Node.js: пул закрывается, синглтоны процесса сбрасываются.
    await (store.driver as unknown as { close(): Promise<void> }).close();
    const g = globalThis as unknown as { __aiwsServerStore?: unknown; __aiwsPgDriver?: unknown; __aiwsSearchTimer?: Map<string, NodeJS.Timeout>; __aiwsSearchPending?: Map<string, string> };
    for (const t of g.__aiwsSearchTimer?.values() ?? []) clearTimeout(t);
    delete g.__aiwsServerStore;
    delete g.__aiwsPgDriver;
    delete g.__aiwsSearchTimer;
    delete g.__aiwsSearchPending;

    // Новый «процесс»: свежие стор и драйвер, состояние целиком загружается из PostgreSQL.
    const fresh = (await import("@/lib/server/store")).getServerStore();
    await (fresh.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    // Переключаем общую фикстуру на новый store: последующие тесты и flush()
    // не должны обращаться к уже закрытому пулу предыдущего «процесса».
    store = fresh;
    const api2 = (): Api => store.api;

    // Default-контекст: профиль компании пережил перезапуск.
    await expect(api2().companyProfile.get()).resolves.toMatchObject({ name: "Дефолт Персист" });

    await runWs!(ws.id, async () => {
      // Все сущности арендатора читаются из PostgreSQL.
      await expect(api2().agents.get("AG-9001")).resolves.toMatchObject({ name: "Менеджер Анна Персист" });
      const doc = await api2().documents.get("DOC-9001");
      expect(doc?.attachment?.name).toBe("kb-article-tarify.txt");
      await expect(api2().leads.get("LD-9003")).resolves.toMatchObject({ name: "Лид Персист", stageId: "qualified" });
      await expect(api2().tasks.get("TSK-9001")).resolves.toMatchObject({ title: "Подготовить КП по тарифу Бизнес" });
      const invoices = await api2().invoices.list();
      expect(invoices.map((i) => i.id)).toContain("inv-9001");

      // Public resource access is intentionally gated by an approved, active Tenant mapping.
      // Seed only this isolated integration-test fixture; no runtime or production mapping is created.
      const pg = fresh.driver as unknown as { query(s: string, v?: unknown[]): Promise<unknown> };
      const testTenantId = "00000000-0000-4000-8000-000000000031";
      await pg.query(
        "INSERT INTO saas_tenants (id, name, status) VALUES ($1, $2, 'active') ON CONFLICT (id) DO NOTHING",
        [testTenantId, "Public route integration test"]
      );
      await pg.query(
        "INSERT INTO saas_tenant_workspaces (workspace_id, tenant_id, mapping_state, approved_at, approved_by) VALUES ($1, $2, 'approved', now(), $3) ON CONFLICT (workspace_id) DO UPDATE SET tenant_id = EXCLUDED.tenant_id, mapping_state = 'approved', approved_at = now(), approved_by = EXCLUDED.approved_by",
        [ws.id, testTenantId, "integration-test"]
      );

      // Defect #2: payTokenOf writes its route mapping to the global default namespace,
      // but resolution must return only the Workspace with an approved active Tenant mapping.
      const { payTokenOf } = await import("@/lib/server/billing");
      const token = await payTokenOf("inv-9001");
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      const { publicRouteWorkspace } = await import("@/lib/server/workspaces");
      await expect(publicRouteWorkspace("pay", token!)).resolves.toBe(ws.id);

      // Do not leak the explicit approved test mapping into the following no-auto-assignment test.
      await pg.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id = $1 AND tenant_id = $2", [ws.id, testTenantId]);
      await pg.query("DELETE FROM saas_tenants WHERE id = $1", [testTenantId]);
    });

    // Дефект №3: поиск «тарифы» находит статью («тарифов») из search_docs PostgreSQL —
    // строго в рамках активного workspace.
    const hits = (await runWs!(ws.id, () => fresh.driverSearch()!.query("тарифы", { limit: 50 }))) as { refId: string }[];
    expect(hits.some((h) => h.refId === "DOC-9001")).toBe(true);
    const pg = fresh.driver as unknown as { query(s: string, v?: unknown[]): Promise<{ rows: { workspace_id: string }[] }> };
    const rows = await pg.query("SELECT workspace_id FROM search_docs WHERE ref_id = 'DOC-9001'");
    expect(rows.rows[0]?.workspace_id).toBe(ws.id);
    await (fresh.driver as unknown as { flush(): Promise<void> }).flush();
  });

  it("5. W-3.1 additive Tenant control-plane schema exists without auto-assigning legacy Workspaces", async () => {
    // Earlier reliability tests may close and replace the singleton's PostgreSQL pool.
    // Resolve the active store at assertion time rather than reusing the beforeAll handle.
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const tables = await pg.query(
      "SELECT to_regclass('public.saas_tenants') AS tenants, " +
      "to_regclass('public.saas_tenant_workspaces') AS tenant_workspaces, " +
      "to_regclass('public.saas_tenant_memberships') AS memberships, " +
      "to_regclass('public.saas_platform_operator_grants') AS operators, " +
      "to_regclass('public.saas_control_plane_audit') AS audit"
    );
    expect(tables.rows[0]).toMatchObject({
      tenants: "saas_tenants",
      tenant_workspaces: "saas_tenant_workspaces",
      memberships: "saas_tenant_memberships",
      operators: "saas_platform_operator_grants",
      audit: "saas_control_plane_audit"
    });
    const assignments = await pg.query("SELECT workspace_id FROM saas_tenant_workspaces");
    expect(assignments.rows).toEqual([]);
  });

  it("6. control-plane transaction commits all statements and rolls back on failure", async () => {
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    const pg = activeStore.driver as unknown as {
      transaction<T>(work: (client: { query(sql: string, values?: unknown[]): Promise<unknown> }) => Promise<T>): Promise<T>;
      query(sql: string, values?: unknown[]): Promise<{ rows: { value: string }[] }>;
    };
    const committedKey = `w3-1-transaction-commit-${Date.now()}`;
    const rolledBackKey = `w3-1-transaction-rollback-${Date.now()}`;

    await pg.transaction(async (client) => {
      await client.query(
        "INSERT INTO pg_schema_meta (key, value) VALUES ($1, 'committed')",
        [committedKey]
      );
    });
    await expect(pg.query("SELECT value FROM pg_schema_meta WHERE key = $1", [committedKey]))
      .resolves.toMatchObject({ rows: [{ value: "committed" }] });

    await expect(pg.transaction(async (client) => {
      await client.query(
        "INSERT INTO pg_schema_meta (key, value) VALUES ($1, 'must-rollback')",
        [rolledBackKey]
      );
      throw new Error("intentional rollback probe");
    })).rejects.toThrow("intentional rollback probe");

    await expect(pg.query("SELECT value FROM pg_schema_meta WHERE key = $1", [rolledBackKey]))
      .resolves.toMatchObject({ rows: [] });

    await pg.query("DELETE FROM pg_schema_meta WHERE key IN ($1, $2)", [committedKey, rolledBackKey]);
  });

  it("W-3.1 live PostgreSQL Tenant resolver and Workspace discovery enforce mapping, lifecycle, and membership", async () => {
    const ws = await makeWs!("W-3.1 Tenant Admin discovery", { userId: "legacy-workspace-owner", role: "admin" });
    const tenantId = "00000000-0000-4000-8000-000000000031";
    const adminId = "w3-live-tenant-admin";
    const memberId = "w3-live-tenant-member";
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };

    await pg.query(
      "INSERT INTO saas_tenants (id, name, status) VALUES ($1, $2, 'active') ON CONFLICT (id) DO UPDATE SET status = 'active'",
      [tenantId, "W-3.1 live resolver integration"]
    );
    await pg.query(
      "INSERT INTO saas_tenant_workspaces (workspace_id, tenant_id, mapping_state, approved_at, approved_by) VALUES ($1, $2, 'approved', now(), $3) ON CONFLICT (workspace_id) DO UPDATE SET tenant_id = EXCLUDED.tenant_id, mapping_state = 'approved', approved_at = now(), approved_by = EXCLUDED.approved_by",
      [ws.id, tenantId, "integration-test"]
    );
    await pg.query(
      "INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'tenant_admin', 'active'), ($1, $3, 'member', 'active') ON CONFLICT (tenant_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = 'active'",
      [tenantId, adminId, memberId]
    );
    const { addMember } = await import("@/lib/server/workspaces");
    await addMember(ws.id, memberId, "viewer");

    const { listRuntimeTenantWorkspaces, resolveRuntimeTenantRequestContext } =
      await import("@/lib/server/tenant-context-store");
    const { resolveMappedTenantWorkspace } = await import("@/lib/server/workspaces");

    await expect(resolveMappedTenantWorkspace("default")).resolves.toBeNull();
    await expect(resolveMappedTenantWorkspace(ws.id)).resolves.toBe(ws.id);

    // Tenant Admin has no legacy Workspace membership but sees every approved mapped Workspace.
    await expect(listRuntimeTenantWorkspaces(adminId)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: ws.id })])
    );
    await expect(resolveRuntimeTenantRequestContext(adminId, ws.id)).resolves.toMatchObject({
      userId: adminId,
      tenantId,
      workspaceId: ws.id,
      tenantRole: "tenant_admin",
      workspaceRole: "admin"
    });

    // An ordinary Tenant member must also have Workspace membership; role comes from that row.
    await expect(resolveRuntimeTenantRequestContext(memberId, ws.id)).resolves.toMatchObject({
      tenantRole: "member",
      workspaceRole: "viewer"
    });
    await expect(listRuntimeTenantWorkspaces(memberId)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: ws.id })])
    );

    // Revocation and Tenant suspension take effect on the next resolver call.
    await pg.query(
      "UPDATE saas_tenant_memberships SET status = 'revoked', revoked_at = now() WHERE tenant_id = $1 AND user_id = $2",
      [tenantId, memberId]
    );
    await expect(resolveRuntimeTenantRequestContext(memberId, ws.id)).resolves.toBeNull();
    await pg.query("UPDATE saas_tenants SET status = 'suspended' WHERE id = $1", [tenantId]);
    await expect(resolveRuntimeTenantRequestContext(adminId, ws.id)).resolves.toBeNull();
    await expect(listRuntimeTenantWorkspaces(adminId)).resolves.toEqual([]);
    await expect(resolveMappedTenantWorkspace(ws.id)).resolves.toBeNull();

    await pg.query("DELETE FROM saas_tenant_memberships WHERE tenant_id = $1", [tenantId]);
    await pg.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id = $1", [ws.id]);
    await pg.query("DELETE FROM saas_tenants WHERE id = $1", [tenantId]);
  });


  it("W-3.1 live control-plane services commit lifecycle, mapping, membership, and audit atomically", async () => {
    const ws = await makeWs!("W-3.1 control-plane service integration", {
      userId: "legacy-control-plane-owner",
      role: "admin"
    });
    const suffix = Date.now().toString();
    const operatorId = `w3-live-operator-${suffix}`;
    const adminId = `w3-live-admin-${suffix}`;
    const memberId = `w3-live-member-${suffix}`;
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const services = await import("@/lib/server/tenant-control-plane");
    const { resolveRuntimeTenantRequestContext } = await import("@/lib/server/tenant-context-store");
    const { resolveMappedTenantWorkspace } = await import("@/lib/server/workspaces");
    let tenantId = "";

    try {
      await pg.query(
        "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $1)",
        [operatorId]
      );

      const created = await services.createTenantWithAdmin({
        actorUserId: operatorId,
        name: "W-3.1 live service integration",
        adminUserId: adminId
      });
      tenantId = created.tenantId;

      const pending = await pg.query("SELECT status FROM saas_tenants WHERE id = $1", [tenantId]);
      expect(pending.rows[0]?.status).toBe("pending");
      await expect(resolveRuntimeTenantRequestContext(adminId, ws.id)).resolves.toBeNull();

      await services.changeTenantStatus({ actorUserId: operatorId, tenantId, status: "active" });
      await services.registerWorkspaceMapping({
        actorUserId: operatorId,
        tenantId,
        workspaceId: ws.id
      });
      const mapping = await pg.query(
        "SELECT mapping_state FROM saas_tenant_workspaces WHERE workspace_id = $1",
        [ws.id]
      );
      expect(mapping.rows[0]?.mapping_state).toBe("pending_review");
      await expect(resolveMappedTenantWorkspace(ws.id)).resolves.toBeNull();

      await services.approveWorkspaceMapping({
        actorUserId: operatorId,
        tenantId,
        workspaceId: ws.id,
        approvalReference: "W3-1-live-integration-owner-fixture"
      });
      await services.setTenantMembership({
        actorUserId: operatorId,
        tenantId,
        userId: memberId,
        role: "member",
        status: "active"
      });
      const { addMember } = await import("@/lib/server/workspaces");
      await addMember(ws.id, memberId, "viewer");

      await expect(resolveRuntimeTenantRequestContext(adminId, ws.id)).resolves.toMatchObject({
        tenantId,
        tenantRole: "tenant_admin",
        workspaceRole: "admin"
      });
      await expect(resolveRuntimeTenantRequestContext(memberId, ws.id)).resolves.toMatchObject({
        tenantId,
        tenantRole: "member",
        workspaceRole: "viewer"
      });
      await expect(resolveMappedTenantWorkspace(ws.id)).resolves.toBe(ws.id);

      await services.setTenantMembership({
        actorUserId: operatorId,
        tenantId,
        userId: memberId,
        role: "member",
        status: "revoked"
      });
      await expect(resolveRuntimeTenantRequestContext(memberId, ws.id)).resolves.toBeNull();
      const revoked = await pg.query(
        "SELECT status, version, revoked_at FROM saas_tenant_memberships WHERE tenant_id = $1 AND user_id = $2",
        [tenantId, memberId]
      );
      expect(revoked.rows[0]).toMatchObject({ status: "revoked" });
      expect(Number(revoked.rows[0]?.version)).toBe(2);
      expect(revoked.rows[0]?.revoked_at).toBeTruthy();

      await services.changeTenantStatus({ actorUserId: operatorId, tenantId, status: "suspended" });
      await expect(resolveRuntimeTenantRequestContext(adminId, ws.id)).resolves.toBeNull();
      await expect(resolveMappedTenantWorkspace(ws.id)).resolves.toBeNull();

      const audit = await pg.query(
        "SELECT action FROM saas_control_plane_audit WHERE tenant_id = $1 ORDER BY occurred_at, action",
        [tenantId]
      );
      const actions = audit.rows.map((row) => String(row.action));
      expect(actions).toEqual(expect.arrayContaining([
        "tenant.created",
        "tenant.status.active",
        "workspace.mapping.pending_review",
        "workspace.mapping.approved",
        "tenant.membership.active",
        "tenant.membership.revoked",
        "tenant.status.suspended"
      ]));
    } finally {
      if (tenantId) {
        await pg.query("DELETE FROM saas_control_plane_audit WHERE tenant_id = $1", [tenantId]);
        await pg.query("DELETE FROM saas_tenant_memberships WHERE tenant_id = $1", [tenantId]);
        await pg.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id = $1", [ws.id]);
        await pg.query("DELETE FROM saas_tenants WHERE id = $1", [tenantId]);
      }
      await pg.query("DELETE FROM saas_platform_operator_grants WHERE user_id = $1", [operatorId]);
    }
  });


  it("W-3.1 live PostgreSQL rolls back Tenant, initial Admin, and audit when audit insertion fails", async () => {
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const services = await import("@/lib/server/tenant-control-plane");
    const suffix = Date.now().toString();
    const operatorId = `w3-audit-failure-operator-${suffix}`;
    const adminId = `w3-audit-failure-admin-${suffix}`;
    const tenantName = `W3 audit rollback ${suffix}`;
    const triggerName = "w3_1_test_fail_tenant_created_audit";
    const functionName = "w3_1_test_fail_tenant_created_audit_fn";

    await pg.query(
      "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $1)",
      [operatorId]
    );

    try {
      await pg.query(`DROP TRIGGER IF EXISTS ${triggerName} ON saas_control_plane_audit`);
      await pg.query(`DROP FUNCTION IF EXISTS ${functionName}()`);
      await pg.query(`CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.action = 'tenant.created' THEN
            RAISE EXCEPTION 'injected audit failure';
          END IF;
          RETURN NEW;
        END;
      $$`);
      await pg.query(
        `CREATE TRIGGER ${triggerName} BEFORE INSERT ON saas_control_plane_audit
         FOR EACH ROW EXECUTE FUNCTION ${functionName}()`
      );

      await expect(services.createTenantWithAdmin({
        actorUserId: operatorId,
        name: tenantName,
        adminUserId: adminId
      })).rejects.toThrow("injected audit failure");

      const tenants = await pg.query(
        "SELECT id FROM saas_tenants WHERE name = $1",
        [tenantName]
      );
      const memberships = await pg.query(
        "SELECT tenant_id FROM saas_tenant_memberships WHERE user_id = $1",
        [adminId]
      );
      const audit = await pg.query(
        "SELECT id FROM saas_control_plane_audit WHERE actor_user_id = $1 AND action = 'tenant.created'",
        [operatorId]
      );
      expect(tenants.rows).toEqual([]);
      expect(memberships.rows).toEqual([]);
      expect(audit.rows).toEqual([]);
    } finally {
      await pg.query(`DROP TRIGGER IF EXISTS ${triggerName} ON saas_control_plane_audit`);
      await pg.query(`DROP FUNCTION IF EXISTS ${functionName}()`);
      await pg.query("DELETE FROM saas_platform_operator_grants WHERE user_id = $1", [operatorId]);
    }
  });

  it("W-3.1 live PostgreSQL denies cross-Tenant cookie/API-key access and separates operator authority", async () => {
    const wsA = await makeWs!("W-3.1 negative authorization Tenant A", {
      userId: "w3-negative-legacy-a",
      role: "admin"
    });
    const wsB = await makeWs!("W-3.1 negative authorization Tenant B", {
      userId: "w3-negative-legacy-b",
      role: "admin"
    });
    const tenantA = "00000000-0000-4000-8000-000000000041";
    const tenantB = "00000000-0000-4000-8000-000000000042";
    const suffix = Date.now().toString();
    const userA = `w3-negative-user-a-${suffix}`;
    const userB = `w3-negative-user-b-${suffix}`;
    let operatorUserId = "";
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const { resolveRuntimeTenantRequestContext } = await import("@/lib/server/tenant-context-store");
    const { resolveMappedTenantWorkspace, publicRouteWorkspace, registerPublicRoute } =
      await import("@/lib/server/workspaces");
    const publicRouteId = `w3-negative-public-${suffix}`;

    try {
      await pg.query(
        "INSERT INTO saas_tenants (id, name, status) VALUES ($1, 'W3 negative Tenant A', 'active'), ($2, 'W3 negative Tenant B', 'active')",
        [tenantA, tenantB]
      );
      await pg.query(
        "INSERT INTO saas_tenant_workspaces (workspace_id, tenant_id, mapping_state, approved_at, approved_by) VALUES ($1, $2, 'approved', now(), 'integration-test'), ($3, $4, 'approved', now(), 'integration-test')",
        [wsA.id, tenantA, wsB.id, tenantB]
      );
      await pg.query(
        "INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'tenant_admin', 'active'), ($3, $4, 'tenant_admin', 'active')",
        [tenantA, userA, tenantB, userB]
      );

      await expect(resolveRuntimeTenantRequestContext(userA, wsA.id)).resolves.toMatchObject({
        tenantId: tenantA,
        tenantRole: "tenant_admin"
      });
      await expect(resolveRuntimeTenantRequestContext(userB, wsB.id)).resolves.toMatchObject({
        tenantId: tenantB,
        tenantRole: "tenant_admin"
      });
      await expect(resolveRuntimeTenantRequestContext(userA, wsB.id)).resolves.toBeNull();
      await expect(resolveRuntimeTenantRequestContext(userB, wsA.id)).resolves.toBeNull();
      await expect(resolveRuntimeTenantRequestContext(userA, "default")).resolves.toBeNull();
      await registerPublicRoute("pay", publicRouteId, wsB.id);
      await expect(publicRouteWorkspace("pay", publicRouteId)).resolves.toBe(wsB.id);

      // Exercise the real cookie guard against PostgreSQL, not a mocked resolver.
      const created = createUser(
        { users: [], sessions: [], fails: [], apiKeys: [], audit: [] },
        `w3negative${suffix.slice(-8)}`,
        "Password12345",
        "admin"
      );
      writeAuthBlock(created.auth);
      operatorUserId = created.user.id;
      await pg.query(
        "INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'tenant_admin', 'active')",
        [tenantA, operatorUserId]
      );
      const cookieA = createSession(readAuthBlock()!, created.user.id, wsA.id);
      const cookieB = createSession(readAuthBlock()!, created.user.id, wsB.id);
      await expect(guardTenantApi(new Request("http://localhost/api/tenant-data", {
        headers: { cookie: `aiws_session=${cookieA}` }
      }))).resolves.toBeNull();
      const cookieDenied = await guardTenantApi(new Request("http://localhost/api/tenant-data", {
        headers: { cookie: `aiws_session=${cookieB}` }
      }));
      expect(cookieDenied?.status).toBe(403);

      // Exercise the real Workspace discovery and switch HTTP handlers against PostgreSQL.
      const { GET: workspaceDiscoveryGet } = await import("@/app/api/workspaces/route");
      const { POST: workspaceSwitchPost } = await import("@/app/api/workspaces/switch/route");
      const discovery = await workspaceDiscoveryGet(new Request("http://localhost/api/workspaces", {
        headers: { cookie: `aiws_session=${cookieA}` }
      }));
      expect(discovery.status).toBe(200);
      const discovered = await discovery.json() as { workspaces: Array<{ id: string }> };
      expect(discovered.workspaces.map((item) => item.id)).toEqual([wsA.id]);
      const switchDenied = await workspaceSwitchPost(new Request("http://localhost/api/workspaces/switch", {
        method: "POST",
        headers: { cookie: `aiws_session=${cookieA}`, "content-type": "application/json" },
        body: JSON.stringify({ workspaceId: wsB.id })
      }));
      expect(switchDenied.status).toBe(403);
      expect(readAuthBlock()?.sessions.find((session) => session.token === cookieA)?.workspaceId).toBe(wsA.id);

      // A correctly authenticated API key still cannot be rebound to another Tenant's Workspace.
      const rawKey = generateApiKey();
      const currentAuth = readAuthBlock()!;
      writeAuthBlock({
        ...currentAuth,
        apiKeys: [{
          id: "w3-negative-cross-tenant-key",
          name: "cross-tenant-negative-test",
          userId: created.user.id,
          keyHash: hashApiKey(rawKey),
          prefix: rawKey.slice(0, 9),
          createdAt: Date.now(),
          enabled: true,
          workspaceId: wsB.id
        }]
      });
      const keyDenied = await guardV1(new Request("http://localhost/api/v1/leads", {
        headers: { "x-api-key": rawKey }
      }), "/api/v1/leads");
      expect(keyDenied).toBeInstanceOf(Response);
      expect((keyDenied as Response).status).toBe(403);
      // The public V1 route wrapper must enforce the same durable Tenant boundary.
      const { GET: v1LeadsGet } = await import("@/app/api/v1/leads/route");
      const v1Denied = await v1LeadsGet(new Request("http://localhost/api/v1/leads", {
        headers: { "x-api-key": rawKey }
      }));
      expect(v1Denied.status).toBe(403);

      // Tenant Admin is not a platform operator; only the separate DB grant changes this.
      const operatorRequest = new Request("http://localhost/api/system/snapshots", {
        headers: { cookie: `aiws_session=${cookieA}` }
      });
      const operatorDenied = await guardPlatformOperatorApi(operatorRequest);
      expect(operatorDenied?.status).toBe(403);
      await pg.query(
        "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $1)",
        [created.user.id]
      );
      await expect(guardPlatformOperatorApi(operatorRequest)).resolves.toBeNull();
      // Revoking this user's Tenant membership must deny the already-issued cookie
      // on its next protected request, without revoking the separate operator grant.
      const controlPlaneServices = await import("@/lib/server/tenant-control-plane");
      await controlPlaneServices.setTenantMembership({
        actorUserId: operatorUserId,
        tenantId: tenantA,
        userId: operatorUserId,
        role: "tenant_admin",
        status: "revoked"
      });
      const revokedCookieDenied = await guardTenantApi(new Request("http://localhost/api/tenant-data", {
        headers: { cookie: `aiws_session=${cookieA}` }
      }));
      expect(revokedCookieDenied?.status).toBe(403);
      await expect(guardPlatformOperatorApi(operatorRequest)).resolves.toBeNull();

      // Suspended membership, pending mapping, and a closed Tenant all deny the next lookup.
      await pg.query(
        "UPDATE saas_tenant_memberships SET status = 'suspended' WHERE tenant_id = $1 AND user_id = $2",
        [tenantB, userB]
      );
      await expect(resolveRuntimeTenantRequestContext(userB, wsB.id)).resolves.toBeNull();
      await pg.query(
        "UPDATE saas_tenant_memberships SET status = 'active' WHERE tenant_id = $1 AND user_id = $2",
        [tenantB, userB]
      );
      await pg.query(
        "UPDATE saas_tenant_workspaces SET mapping_state = 'pending_review', approved_at = NULL, approved_by = NULL WHERE workspace_id = $1",
        [wsB.id]
      );
      await expect(resolveRuntimeTenantRequestContext(userB, wsB.id)).resolves.toBeNull();
      await expect(resolveMappedTenantWorkspace(wsB.id)).resolves.toBeNull();
      await expect(publicRouteWorkspace("pay", publicRouteId)).resolves.toBeNull();

      // Public webhook handler: a pending mapping is rejected before channel lookup.
      const { POST: messengerWebhookPost } = await import("@/app/api/hook/messenger/[workspaceId]/[channelId]/route");
      const webhookDenied = await messengerWebhookPost(new Request(`http://localhost/api/hook/messenger/${wsB.id}/missing-channel`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ event: "message" })
      }), { params: Promise.resolve({ workspaceId: wsB.id, channelId: "missing-channel" }) });
      expect(webhookDenied.status).toBe(404);
      const webhookBody = await webhookDenied.json() as { message?: string };
      expect(webhookBody.message).toContain("Workspace не привязан");

      // Public booking handler: pending and shared-default mappings cannot create data.
      const { POST: bookingPost } = await import("@/app/api/book/[slug]/route");
      const future = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
      const bookingDate = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, "0")}-${String(future.getDate()).padStart(2, "0")}`;
      const eventsBefore = await runWs!(wsB.id, () => api().calendarEvents.list());
      const leadsBefore = await runWs!(wsB.id, () => api().leads.list());
      const bookingDenied = await bookingPost(new Request(`http://localhost/api/book/${wsB.slug}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ date: bookingDate, time: "11:00", name: "Unapproved Tenant booking", contact: "tenant-test@example.com" })
      }), { params: Promise.resolve({ slug: wsB.slug }) });
      expect(bookingDenied.status).toBe(404);
      expect(await runWs!(wsB.id, () => api().calendarEvents.list())).toHaveLength(eventsBefore.length);
      expect(await runWs!(wsB.id, () => api().leads.list())).toHaveLength(leadsBefore.length);
      const defaultBookingDenied = await bookingPost(new Request("http://localhost/api/book/default", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ date: bookingDate, time: "12:00", name: "Default booking", contact: "tenant-test@example.com" })
      }), { params: Promise.resolve({ slug: "default" }) });
      expect(defaultBookingDenied.status).toBe(404);

      await pg.query(
        "UPDATE saas_tenant_workspaces SET mapping_state = 'approved', approved_at = now(), approved_by = 'integration-test' WHERE workspace_id = $1",
        [wsB.id]
      );
      await pg.query("UPDATE saas_tenants SET status = 'closed' WHERE id = $1", [tenantB]);
      await expect(resolveRuntimeTenantRequestContext(userB, wsB.id)).resolves.toBeNull();
      await expect(resolveMappedTenantWorkspace(wsB.id)).resolves.toBeNull();
    } finally {
      // Drain async Workspace snapshot writes before fixture teardown closes the PG pool.
      await flush();
      if (operatorUserId) {
        await pg.query("DELETE FROM saas_platform_operator_grants WHERE user_id = $1", [operatorUserId]);
      }
      await pg.query("DELETE FROM workspace_kv WHERE workspace_id = 'default' AND key = $1", [`aiws-route:pay:${publicRouteId}`]);
      await pg.query("DELETE FROM saas_control_plane_audit WHERE tenant_id IN ($1, $2)", [tenantA, tenantB]);
      await pg.query("DELETE FROM saas_tenant_memberships WHERE tenant_id IN ($1, $2)", [tenantA, tenantB]);
      await pg.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id IN ($1, $2)", [wsA.id, wsB.id]);
      await pg.query("DELETE FROM saas_tenants WHERE id IN ($1, $2)", [tenantA, tenantB]);
      await pg.query("DELETE FROM workspaces WHERE id IN ($1, $2)", [wsA.id, wsB.id]);
    }
  });


  it("W-3.1 live PostgreSQL rolls back lifecycle, mapping, approval, and membership mutations when their audit INSERT fails", async () => {
    const ws = await makeWs!("W3-1 audit rollback matrix", { userId: "w3-audit-matrix-legacy", role: "admin" });
    const wsToRegister = await makeWs!("W3-1 audit rollback mapping registration", { userId: "w3-audit-matrix-registration-legacy", role: "admin" });
    const suffix = Date.now().toString();
    const operatorId = `w3-audit-matrix-operator-${suffix}`;
    const tenantId = `00000000-0000-4000-8000-${suffix.slice(-12)}`;
    const adminId = `w3-audit-matrix-admin-${suffix}`;
    const memberId = `w3-audit-matrix-member-${suffix}`;
    const triggerName = "w3_1_test_fail_mutation_audit";
    const functionName = "w3_1_test_fail_mutation_audit_fn";
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const services = await import("@/lib/server/tenant-control-plane");

    try {
      await pg.query(
        "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $1)",
        [operatorId]
      );
      await pg.query("INSERT INTO saas_tenants (id, name, status) VALUES ($1, $2, 'active')", [tenantId, `W3 audit matrix ${suffix}`]);
      await pg.query(
        "INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'tenant_admin', 'active'), ($1, $3, 'member', 'active')",
        [tenantId, adminId, memberId]
      );
      await pg.query(
        "INSERT INTO saas_tenant_workspaces (workspace_id, tenant_id, mapping_state) VALUES ($1, $2, 'pending_review')",
        [ws.id, tenantId]
      );
      await pg.query(`DROP TRIGGER IF EXISTS ${triggerName} ON saas_control_plane_audit`);
      await pg.query(`DROP FUNCTION IF EXISTS ${functionName}()`);
      await pg.query(`CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.action IN (
            'tenant.status.suspended',
            'workspace.mapping.pending_review',
            'workspace.mapping.approved',
            'tenant.membership.revoked'
          ) THEN
            RAISE EXCEPTION 'injected mutation audit failure: %', NEW.action;
          END IF;
          RETURN NEW;
        END;
      $$`);
      await pg.query(
        `CREATE TRIGGER ${triggerName} BEFORE INSERT ON saas_control_plane_audit
         FOR EACH ROW EXECUTE FUNCTION ${functionName}()`
      );

      await expect(services.changeTenantStatus({ actorUserId: operatorId, tenantId, status: "suspended" }))
        .rejects.toThrow("injected mutation audit failure");
      const tenantAfter = await pg.query("SELECT status FROM saas_tenants WHERE id = $1", [tenantId]);
      expect(tenantAfter.rows[0]?.status).toBe("active");

      await expect(services.registerWorkspaceMapping({
        actorUserId: operatorId, tenantId, workspaceId: wsToRegister.id
      })).rejects.toThrow("injected mutation audit failure");
      const insertedMapping = await pg.query(
        "SELECT workspace_id FROM saas_tenant_workspaces WHERE workspace_id = $1", [wsToRegister.id]
      );
      expect(insertedMapping.rows).toEqual([]);

      await expect(services.approveWorkspaceMapping({
        actorUserId: operatorId, tenantId, workspaceId: ws.id, approvalReference: "W3-audit-matrix-test"
      })).rejects.toThrow("injected mutation audit failure");
      const mappingAfter = await pg.query(
        "SELECT mapping_state, approved_at, approved_by FROM saas_tenant_workspaces WHERE workspace_id = $1", [ws.id]
      );
      expect(mappingAfter.rows[0]).toMatchObject({ mapping_state: "pending_review", approved_at: null, approved_by: null });

      await expect(services.setTenantMembership({
        actorUserId: operatorId, tenantId, userId: memberId, role: "member", status: "revoked"
      })).rejects.toThrow("injected mutation audit failure");
      const membershipAfter = await pg.query(
        "SELECT status, version, revoked_at FROM saas_tenant_memberships WHERE tenant_id = $1 AND user_id = $2",
        [tenantId, memberId]
      );
      expect(membershipAfter.rows[0]?.status).toBe("active");
      expect(Number(membershipAfter.rows[0]?.version)).toBe(1);
      expect(membershipAfter.rows[0]?.revoked_at).toBeNull();
    } finally {
      await pg.query(`DROP TRIGGER IF EXISTS ${triggerName} ON saas_control_plane_audit`);
      await pg.query(`DROP FUNCTION IF EXISTS ${functionName}()`);
      await pg.query("DELETE FROM saas_control_plane_audit WHERE tenant_id = $1", [tenantId]);
      await pg.query("DELETE FROM saas_tenant_memberships WHERE tenant_id = $1", [tenantId]);
      await pg.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id = $1", [ws.id]);
      await pg.query("DELETE FROM saas_tenants WHERE id = $1", [tenantId]);
      await pg.query("DELETE FROM saas_platform_operator_grants WHERE user_id = $1", [operatorId]);
      await pg.query("DELETE FROM workspaces WHERE id IN ($1, $2)", [ws.id, wsToRegister.id]);
    }
  });


  it("recovers durable import rows across the CRM snapshot crash window without duplicate Leads", async () => {
    const suffix = randomUUID();
    const tenantId = randomUUID();
    const jobId = randomUUID();
    const ws = await makeWs!("Import recovery crash window", { userId: `import-recovery-${suffix}`, role: "admin" });
    const pg = store.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const sourceRows = [
      { name: "Crash after snapshot", channel: "site" },
      { name: "Crash before snapshot", channel: "site" }
    ];
    const sourceDigest = createHash("sha256").update(JSON.stringify(sourceRows)).digest("hex");
    const rowDigests = sourceRows.map(row => createHash("sha256").update(JSON.stringify(row)).digest("hex"));
    const leadIds = sourceRows.map((_, index) =>
      "imp-" + createHash("sha256").update(`${jobId}:${index}`).digest("hex").slice(0, 32)
    );

    try {
      await pg.query("INSERT INTO saas_tenants(id,name,status) VALUES($1,$2,'active')", [tenantId, `Import recovery ${suffix}`]);
      await pg.query(
        "INSERT INTO saas_tenant_workspaces(workspace_id,tenant_id,mapping_state,approved_at,approved_by) VALUES($1,$2,'approved',now(),'integration-test')",
        [ws.id, tenantId]
      );
      await pg.query(
        "INSERT INTO saas_import_jobs(id,tenant_id,source_format,target_workspace_id,status,row_count,mapping,source_digest,created_by) VALUES($1,$2,'json',$3,'running',2,'[]'::jsonb,$4,$5)",
        [jobId, tenantId, ws.id, sourceDigest, `import-recovery-${suffix}`]
      );
      await pg.query(
        "INSERT INTO saas_import_job_rows(tenant_id,import_job_id,row_number,source_row_digest,status,lead_id) VALUES($1,$2,1,$3,'processing',$4),($1,$2,2,$5,'processing',$6)",
        [tenantId, jobId, rowDigests[0], leadIds[0], rowDigests[1], leadIds[1]]
      );

      // Simulate process loss after CRM snapshot flush but before row outcome becomes "created".
      await runWs!(ws.id, async () => {
        await api().leads.create({
          id: leadIds[0], name: "Crash after snapshot", channel: "site",
          stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: null, events: []
        });
      });
      await flush();

      const persistedLead = await runWs!(ws.id, () => api().leads.get(leadIds[0]));
      expect(persistedLead).toMatchObject({ id: leadIds[0], name: "Crash after snapshot" });
      const beforeRecovery = await pg.query(
        "SELECT row_number,status,lead_id FROM saas_import_job_rows WHERE tenant_id=$1 AND import_job_id=$2 ORDER BY row_number",
        [tenantId, jobId]
      );
      expect(beforeRecovery.rows.map(row => row.status)).toEqual(["processing", "processing"]);

      // A new executor can acquire the job lock only after the previous session is gone.
      // Its recovery transition marks interrupted reservations failed, then provenance
      // distinguishes the flushed Lead from the row whose Lead was never written.
      await pg.query(
        "UPDATE saas_import_job_rows SET status='failed',error_code='execution_interrupted',completed_at=NULL WHERE tenant_id=$1 AND import_job_id=$2 AND status='processing'",
        [tenantId, jobId]
      );
      const recovered = beforeRecovery.rows.map((row, index) => resolveImportRowRecovery({
        storedStatus: "failed",
        storedSourceRowDigest: rowDigests[index],
        incomingSourceRowDigest: rowDigests[index],
        leadExists: index === 0,
        reservedLeadIdMatches: String(row.lead_id) === leadIds[index]
      }));
      expect(recovered).toEqual(["reconcile_created", "retry"]);

      await pg.query(
        "UPDATE saas_import_job_rows SET status='created',error_code=NULL,completed_at=now() WHERE tenant_id=$1 AND import_job_id=$2 AND row_number=1 AND status='failed' AND lead_id=$3",
        [tenantId, jobId, leadIds[0]]
      );
      await pg.query(
        "UPDATE saas_import_job_rows SET status='processing',attempt_count=attempt_count+1,error_code=NULL,completed_at=NULL WHERE tenant_id=$1 AND import_job_id=$2 AND row_number=2 AND status='failed'",
        [tenantId, jobId]
      );

      const afterRecovery = await pg.query(
        "SELECT row_number,status,lead_id,attempt_count FROM saas_import_job_rows WHERE tenant_id=$1 AND import_job_id=$2 ORDER BY row_number",
        [tenantId, jobId]
      );
      expect(afterRecovery.rows).toMatchObject([
        { row_number: 1, status: "created", lead_id: leadIds[0] },
        { row_number: 2, status: "processing", lead_id: leadIds[1], attempt_count: 2 }
      ]);
      const leadsAfterRecovery = await runWs!(ws.id, () => api().leads.list());
      expect(leadsAfterRecovery.filter(lead => lead.id === leadIds[0])).toHaveLength(1);
    } finally {
      // Snapshot drain failure must not prevent relational fixture cleanup.
      try {
        await flush();
      } finally {
        await pg.query("DELETE FROM saas_import_job_rows WHERE tenant_id=$1 AND import_job_id=$2", [tenantId, jobId]);
        await pg.query("DELETE FROM saas_import_jobs WHERE tenant_id=$1 AND id=$2", [tenantId, jobId]);
        await pg.query("DELETE FROM saas_tenant_workspaces WHERE tenant_id=$1 AND workspace_id=$2", [tenantId, ws.id]);
        await pg.query("DELETE FROM saas_tenants WHERE id=$1", [tenantId]);
        await pg.query("DELETE FROM workspace_kv WHERE workspace_id=$1", [ws.id]);
        await pg.query("DELETE FROM workspaces WHERE id=$1", [ws.id]);
      }
    }
  });


  it("executes CRM import through the HTTP route: contention, snapshot crash recovery, and completed replay", async () => {
    const suffix = randomUUID();
    const tenantId = randomUUID();
    const ws = await makeWs!("Runtime import route " + suffix, { userId: "runtime-import-" + suffix, role: "admin" });
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
      connect(): Promise<{ query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>; release(error?: Error | boolean): void }>;
    };
    const previousAuth = readAuthBlock();
    const created = createUser(
      { users: [], sessions: [], fails: [], apiKeys: [], audit: [] },
      "runtimeimport" + suffix.slice(-8),
      "Password12345",
      "admin"
    );
    writeAuthBlock(created.auth);
    const cookie = createSession(readAuthBlock()!, created.user.id, ws.id);
    const { POST: productBlockPost } = await import("@/app/api/saas/product-blocks/[block]/route");
    const request = (body: Record<string, unknown>) => productBlockPost(new Request("http://localhost/api/saas/product-blocks/onboarding", {
      method: "POST",
      headers: { cookie: "aiws_session=" + cookie, "content-type": "application/json" },
      body: JSON.stringify(body)
    }), { params: Promise.resolve({ block: "onboarding" }) });
    const records = [{
      name: "Runtime crash-window lead " + suffix,
      channel: "site",
      stageId: "new",
      funnelId: "fn-sales",
      agentId: "ag-sales"
    }];
    const digest = createHash("sha256").update(JSON.stringify(records)).digest("hex");
    const triggerName = "runtime_import_fail_created_" + suffix.replace(/-/g, "").slice(0, 12);
    const functionName = triggerName + "_fn";
    let jobId: string | null = null;
    let owner: Awaited<ReturnType<typeof pg.connect>> | null = null;
    let ownerUnlocked = false;

    try {
      await pg.query("INSERT INTO saas_tenants(id,name,status) VALUES($1,$2,'active')", [tenantId, "Runtime import " + suffix]);
      await pg.query(
        "INSERT INTO saas_tenant_workspaces(workspace_id,tenant_id,mapping_state,approved_at,approved_by) VALUES($1,$2,'approved',now(),'integration-test')",
        [ws.id, tenantId]
      );
      await pg.query(
        "INSERT INTO saas_tenant_memberships(tenant_id,user_id,role,status) VALUES($1,$2,'tenant_admin','active')",
        [tenantId, created.user.id]
      );

      const createdJob = await request({
        action: "create_import",
        sourceFormat: "json",
        targetWorkspaceId: ws.id,
        rows: records.length,
        sourceDigest: digest,
        mappings: [
          { sourceField: "name", targetField: "name", required: true },
          { sourceField: "channel", targetField: "channel", required: true },
          { sourceField: "stageId", targetField: "stageId", required: true },
          { sourceField: "funnelId", targetField: "funnelId", required: true },
          { sourceField: "agentId", targetField: "agentId", required: true }
        ]
      });
      expect(createdJob.status).toBe(201);
      jobId = String((await createdJob.json() as { id: string }).id);

      // Real HTTP handler must reject while another PostgreSQL session owns this job lock.
      owner = await pg.connect();
      const lockKey = "saas-import:" + tenantId + ":" + jobId;
      const lockResult = await owner.query("SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS acquired", [lockKey]);
      expect(lockResult.rows[0]?.acquired).toBe(true);
      const contested = await request({ action: "execute_import", importJobId: jobId, records });
      expect(contested.status).toBe(409);
      const unlocked = await owner.query("SELECT pg_advisory_unlock(hashtextextended($1, 0)) AS unlocked", [lockKey]);
      expect(unlocked.rows[0]?.unlocked).toBe(true);
      ownerUnlocked = true;
      owner.release();
      owner = null;

      // Inject a PostgreSQL failure only for the first processing -> created outcome.
      // The CRM Lead and its snapshot are written before that outcome update.
      await pg.query(`CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $runtime$
        BEGIN
          IF OLD.status='processing' AND NEW.status='created' THEN
            RAISE EXCEPTION 'injected import outcome failure';
          END IF;
          RETURN NEW;
        END;
      $runtimeimport { mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Api } from "@/lib/api/types";
import type { ServerStore } from "@/lib/server/store";
import type { createWorkspace } from "@/lib/server/workspaces";
import type { runWithWorkspace } from "@/lib/server/workspaces/context";
import { createSession, createUser, guardPlatformOperatorApi, guardTenantApi } from "@/lib/server/auth";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";
import { generateApiKey, guardV1, hashApiKey } from "@/lib/server/api-keys";
import { resolveImportRowRecovery } from "@/lib/server/saas/product-blocks-contract";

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
 *  4. Реальная персистентность (дефекты smoke-теста Промпта 3.2, Этап 3) — сущности
 *     (воркспейс, AI-сотрудник, статья БЗ с «тарифов», лид, задача, счёт, default-профиль)
 *     переживают имитацию перезапуска Node.js: пул закрывается, синглтоны процесса
 *     сбрасываются, состояние читается из PostgreSQL заново; поиск «тарифы» находит статью;
 *     payTokenOf (registerPublicRoute → workspace_kv default) не отклоняется FK.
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
if (process.env.AIWS_PG_LIVE_REQUIRED === "1" && !pgReady) {
  throw new Error("AIWS_PG_LIVE_REQUIRED=1, but the PostgreSQL test database is unavailable");
}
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

  it("adds positive Tenant and membership generation epochs to the control-plane schema", async () => {
    const pg = store.driver as unknown as { query(s: string): Promise<{ rows: { table_name: string; column_name: string; column_default: string | null }[] }> };
    const result = await pg.query(
      `SELECT table_name, column_name, column_default
         FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND ((table_name = 'saas_tenants' AND column_name = 'generation_epoch')
            OR (table_name = 'saas_tenant_memberships' AND column_name = 'scope_generation_epoch'))`
    );
    expect(result.rows.map((row) => row.table_name + "." + row.column_name).sort()).toEqual([
      "saas_tenant_memberships.scope_generation_epoch",
      "saas_tenants.generation_epoch"
    ]);
    expect(result.rows.every((row) => row.column_default !== null)).toBe(true);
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

  it("4. реальная персистентность (имитация перезапуска процесса): сущности читаются из PostgreSQL, поиск и billing работают", async () => {
    const ws = await makeWs!("Персист Прод", { userId: "user-p", role: "admin" });

    // Default-контекст (режим совместимости): раньше записи без строки default в workspaces
    // отклонялись FK и молча терялись (дефект smoke-теста №1).
    await api().companyProfile.update({ name: "Дефолт Персист", about: "описание default", audience: "" });

    // Данные арендатора: AI-сотрудник, статья БЗ со словом «тарифов» (документ с вложением),
    // лид в CRM на новом этапе, задача, счёт.
    await runWs!(ws.id, async () => {
      await api().agents.create({
        id: "AG-9001",
        name: "Менеджер Анна Персист",
        role: "support",
        status: "idle",
        monogram: "МА",
        summary: "Проверка персистентности",
        instruction: "Отвечать вежливо",
        funnelId: "fn-sales",
        channels: ["site"],
        knowledge: ["тарифы компании"],
        knowledgeScope: "selected",
        knowledgeSourceIds: ["ks-1"],
        funnel: [],
        approvals: [{ action: "Скидка больше 10%", mode: "approve", note: "" }]
      });
      await api().documents.create({
        id: "DOC-9001",
        type: "offer",
        number: "КП-9001",
        client: "ООО Тарифов",
        status: "pending",
        approver: "admin",
        amount: 9500,
        attachment: {
          name: "kb-article-tarify.txt",
          size: 40,
          mime: "text/plain",
          data: Buffer.from("Статья базы знаний об изменении тарифов", "utf8").toString("base64")
        }
      });
      await api().leads.create({
        id: "LD-9003",
        name: "Лид Персист",
        channel: "site",
        stageId: "qualified",
        funnelId: "fn-sales",
        agentId: "ag-sales",
        value: 2500,
        events: [],
        phone: "+7 900 000-00-00"
      });
      await api().tasks.create({ id: "TSK-9001", title: "Подготовить КП по тарифу Бизнес", done: false, priority: "med" });
      await api().invoices.create({ id: "inv-9001", number: "INV-9001", amountRub: 9500, purpose: "персистентность", status: "sent", createdAt: "2026-12-10 10:00", history: [] });
    });

    await flush();
    // Перестройка поискового индекса — debounce 150 мс после записи снимка.
    await new Promise((resolve) => setTimeout(resolve, 400));
    await flush(); // flush бросает ошибку, если какие-то записи не сохранились (ошибки не глотаются)

    // --- имитация перезапуска Node.js: пул закрывается, синглтоны процесса сбрасываются.
    await (store.driver as unknown as { close(): Promise<void> }).close();
    const g = globalThis as unknown as { __aiwsServerStore?: unknown; __aiwsPgDriver?: unknown; __aiwsSearchTimer?: Map<string, NodeJS.Timeout>; __aiwsSearchPending?: Map<string, string> };
    for (const t of g.__aiwsSearchTimer?.values() ?? []) clearTimeout(t);
    delete g.__aiwsServerStore;
    delete g.__aiwsPgDriver;
    delete g.__aiwsSearchTimer;
    delete g.__aiwsSearchPending;

    // Новый «процесс»: свежие стор и драйвер, состояние целиком загружается из PostgreSQL.
    const fresh = (await import("@/lib/server/store")).getServerStore();
    await (fresh.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    // Переключаем общую фикстуру на новый store: последующие тесты и flush()
    // не должны обращаться к уже закрытому пулу предыдущего «процесса».
    store = fresh;
    const api2 = (): Api => store.api;

    // Default-контекст: профиль компании пережил перезапуск.
    await expect(api2().companyProfile.get()).resolves.toMatchObject({ name: "Дефолт Персист" });

    await runWs!(ws.id, async () => {
      // Все сущности арендатора читаются из PostgreSQL.
      await expect(api2().agents.get("AG-9001")).resolves.toMatchObject({ name: "Менеджер Анна Персист" });
      const doc = await api2().documents.get("DOC-9001");
      expect(doc?.attachment?.name).toBe("kb-article-tarify.txt");
      await expect(api2().leads.get("LD-9003")).resolves.toMatchObject({ name: "Лид Персист", stageId: "qualified" });
      await expect(api2().tasks.get("TSK-9001")).resolves.toMatchObject({ title: "Подготовить КП по тарифу Бизнес" });
      const invoices = await api2().invoices.list();
      expect(invoices.map((i) => i.id)).toContain("inv-9001");

      // Public resource access is intentionally gated by an approved, active Tenant mapping.
      // Seed only this isolated integration-test fixture; no runtime or production mapping is created.
      const pg = fresh.driver as unknown as { query(s: string, v?: unknown[]): Promise<unknown> };
      const testTenantId = "00000000-0000-4000-8000-000000000031";
      await pg.query(
        "INSERT INTO saas_tenants (id, name, status) VALUES ($1, $2, 'active') ON CONFLICT (id) DO NOTHING",
        [testTenantId, "Public route integration test"]
      );
      await pg.query(
        "INSERT INTO saas_tenant_workspaces (workspace_id, tenant_id, mapping_state, approved_at, approved_by) VALUES ($1, $2, 'approved', now(), $3) ON CONFLICT (workspace_id) DO UPDATE SET tenant_id = EXCLUDED.tenant_id, mapping_state = 'approved', approved_at = now(), approved_by = EXCLUDED.approved_by",
        [ws.id, testTenantId, "integration-test"]
      );

      // Defect #2: payTokenOf writes its route mapping to the global default namespace,
      // but resolution must return only the Workspace with an approved active Tenant mapping.
      const { payTokenOf } = await import("@/lib/server/billing");
      const token = await payTokenOf("inv-9001");
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      const { publicRouteWorkspace } = await import("@/lib/server/workspaces");
      await expect(publicRouteWorkspace("pay", token!)).resolves.toBe(ws.id);

      // Do not leak the explicit approved test mapping into the following no-auto-assignment test.
      await pg.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id = $1 AND tenant_id = $2", [ws.id, testTenantId]);
      await pg.query("DELETE FROM saas_tenants WHERE id = $1", [testTenantId]);
    });

    // Дефект №3: поиск «тарифы» находит статью («тарифов») из search_docs PostgreSQL —
    // строго в рамках активного workspace.
    const hits = (await runWs!(ws.id, () => fresh.driverSearch()!.query("тарифы", { limit: 50 }))) as { refId: string }[];
    expect(hits.some((h) => h.refId === "DOC-9001")).toBe(true);
    const pg = fresh.driver as unknown as { query(s: string, v?: unknown[]): Promise<{ rows: { workspace_id: string }[] }> };
    const rows = await pg.query("SELECT workspace_id FROM search_docs WHERE ref_id = 'DOC-9001'");
    expect(rows.rows[0]?.workspace_id).toBe(ws.id);
    await (fresh.driver as unknown as { flush(): Promise<void> }).flush();
  });

  it("5. W-3.1 additive Tenant control-plane schema exists without auto-assigning legacy Workspaces", async () => {
    // Earlier reliability tests may close and replace the singleton's PostgreSQL pool.
    // Resolve the active store at assertion time rather than reusing the beforeAll handle.
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const tables = await pg.query(
      "SELECT to_regclass('public.saas_tenants') AS tenants, " +
      "to_regclass('public.saas_tenant_workspaces') AS tenant_workspaces, " +
      "to_regclass('public.saas_tenant_memberships') AS memberships, " +
      "to_regclass('public.saas_platform_operator_grants') AS operators, " +
      "to_regclass('public.saas_control_plane_audit') AS audit"
    );
    expect(tables.rows[0]).toMatchObject({
      tenants: "saas_tenants",
      tenant_workspaces: "saas_tenant_workspaces",
      memberships: "saas_tenant_memberships",
      operators: "saas_platform_operator_grants",
      audit: "saas_control_plane_audit"
    });
    const assignments = await pg.query("SELECT workspace_id FROM saas_tenant_workspaces");
    expect(assignments.rows).toEqual([]);
  });

  it("6. control-plane transaction commits all statements and rolls back on failure", async () => {
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    const pg = activeStore.driver as unknown as {
      transaction<T>(work: (client: { query(sql: string, values?: unknown[]): Promise<unknown> }) => Promise<T>): Promise<T>;
      query(sql: string, values?: unknown[]): Promise<{ rows: { value: string }[] }>;
    };
    const committedKey = `w3-1-transaction-commit-${Date.now()}`;
    const rolledBackKey = `w3-1-transaction-rollback-${Date.now()}`;

    await pg.transaction(async (client) => {
      await client.query(
        "INSERT INTO pg_schema_meta (key, value) VALUES ($1, 'committed')",
        [committedKey]
      );
    });
    await expect(pg.query("SELECT value FROM pg_schema_meta WHERE key = $1", [committedKey]))
      .resolves.toMatchObject({ rows: [{ value: "committed" }] });

    await expect(pg.transaction(async (client) => {
      await client.query(
        "INSERT INTO pg_schema_meta (key, value) VALUES ($1, 'must-rollback')",
        [rolledBackKey]
      );
      throw new Error("intentional rollback probe");
    })).rejects.toThrow("intentional rollback probe");

    await expect(pg.query("SELECT value FROM pg_schema_meta WHERE key = $1", [rolledBackKey]))
      .resolves.toMatchObject({ rows: [] });

    await pg.query("DELETE FROM pg_schema_meta WHERE key IN ($1, $2)", [committedKey, rolledBackKey]);
  });

  it("W-3.1 live PostgreSQL Tenant resolver and Workspace discovery enforce mapping, lifecycle, and membership", async () => {
    const ws = await makeWs!("W-3.1 Tenant Admin discovery", { userId: "legacy-workspace-owner", role: "admin" });
    const tenantId = "00000000-0000-4000-8000-000000000031";
    const adminId = "w3-live-tenant-admin";
    const memberId = "w3-live-tenant-member";
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };

    await pg.query(
      "INSERT INTO saas_tenants (id, name, status) VALUES ($1, $2, 'active') ON CONFLICT (id) DO UPDATE SET status = 'active'",
      [tenantId, "W-3.1 live resolver integration"]
    );
    await pg.query(
      "INSERT INTO saas_tenant_workspaces (workspace_id, tenant_id, mapping_state, approved_at, approved_by) VALUES ($1, $2, 'approved', now(), $3) ON CONFLICT (workspace_id) DO UPDATE SET tenant_id = EXCLUDED.tenant_id, mapping_state = 'approved', approved_at = now(), approved_by = EXCLUDED.approved_by",
      [ws.id, tenantId, "integration-test"]
    );
    await pg.query(
      "INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'tenant_admin', 'active'), ($1, $3, 'member', 'active') ON CONFLICT (tenant_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = 'active'",
      [tenantId, adminId, memberId]
    );
    const { addMember } = await import("@/lib/server/workspaces");
    await addMember(ws.id, memberId, "viewer");

    const { listRuntimeTenantWorkspaces, resolveRuntimeTenantRequestContext } =
      await import("@/lib/server/tenant-context-store");
    const { resolveMappedTenantWorkspace } = await import("@/lib/server/workspaces");

    await expect(resolveMappedTenantWorkspace("default")).resolves.toBeNull();
    await expect(resolveMappedTenantWorkspace(ws.id)).resolves.toBe(ws.id);

    // Tenant Admin has no legacy Workspace membership but sees every approved mapped Workspace.
    await expect(listRuntimeTenantWorkspaces(adminId)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: ws.id })])
    );
    await expect(resolveRuntimeTenantRequestContext(adminId, ws.id)).resolves.toMatchObject({
      userId: adminId,
      tenantId,
      workspaceId: ws.id,
      tenantRole: "tenant_admin",
      workspaceRole: "admin"
    });

    // An ordinary Tenant member must also have Workspace membership; role comes from that row.
    await expect(resolveRuntimeTenantRequestContext(memberId, ws.id)).resolves.toMatchObject({
      tenantRole: "member",
      workspaceRole: "viewer"
    });
    await expect(listRuntimeTenantWorkspaces(memberId)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: ws.id })])
    );

    // Revocation and Tenant suspension take effect on the next resolver call.
    await pg.query(
      "UPDATE saas_tenant_memberships SET status = 'revoked', revoked_at = now() WHERE tenant_id = $1 AND user_id = $2",
      [tenantId, memberId]
    );
    await expect(resolveRuntimeTenantRequestContext(memberId, ws.id)).resolves.toBeNull();
    await pg.query("UPDATE saas_tenants SET status = 'suspended' WHERE id = $1", [tenantId]);
    await expect(resolveRuntimeTenantRequestContext(adminId, ws.id)).resolves.toBeNull();
    await expect(listRuntimeTenantWorkspaces(adminId)).resolves.toEqual([]);
    await expect(resolveMappedTenantWorkspace(ws.id)).resolves.toBeNull();

    await pg.query("DELETE FROM saas_tenant_memberships WHERE tenant_id = $1", [tenantId]);
    await pg.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id = $1", [ws.id]);
    await pg.query("DELETE FROM saas_tenants WHERE id = $1", [tenantId]);
  });


  it("W-3.1 live control-plane services commit lifecycle, mapping, membership, and audit atomically", async () => {
    const ws = await makeWs!("W-3.1 control-plane service integration", {
      userId: "legacy-control-plane-owner",
      role: "admin"
    });
    const suffix = Date.now().toString();
    const operatorId = `w3-live-operator-${suffix}`;
    const adminId = `w3-live-admin-${suffix}`;
    const memberId = `w3-live-member-${suffix}`;
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const services = await import("@/lib/server/tenant-control-plane");
    const { resolveRuntimeTenantRequestContext } = await import("@/lib/server/tenant-context-store");
    const { resolveMappedTenantWorkspace } = await import("@/lib/server/workspaces");
    let tenantId = "";

    try {
      await pg.query(
        "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $1)",
        [operatorId]
      );

      const created = await services.createTenantWithAdmin({
        actorUserId: operatorId,
        name: "W-3.1 live service integration",
        adminUserId: adminId
      });
      tenantId = created.tenantId;

      const pending = await pg.query("SELECT status FROM saas_tenants WHERE id = $1", [tenantId]);
      expect(pending.rows[0]?.status).toBe("pending");
      await expect(resolveRuntimeTenantRequestContext(adminId, ws.id)).resolves.toBeNull();

      await services.changeTenantStatus({ actorUserId: operatorId, tenantId, status: "active" });
      await services.registerWorkspaceMapping({
        actorUserId: operatorId,
        tenantId,
        workspaceId: ws.id
      });
      const mapping = await pg.query(
        "SELECT mapping_state FROM saas_tenant_workspaces WHERE workspace_id = $1",
        [ws.id]
      );
      expect(mapping.rows[0]?.mapping_state).toBe("pending_review");
      await expect(resolveMappedTenantWorkspace(ws.id)).resolves.toBeNull();

      await services.approveWorkspaceMapping({
        actorUserId: operatorId,
        tenantId,
        workspaceId: ws.id,
        approvalReference: "W3-1-live-integration-owner-fixture"
      });
      await services.setTenantMembership({
        actorUserId: operatorId,
        tenantId,
        userId: memberId,
        role: "member",
        status: "active"
      });
      const { addMember } = await import("@/lib/server/workspaces");
      await addMember(ws.id, memberId, "viewer");

      await expect(resolveRuntimeTenantRequestContext(adminId, ws.id)).resolves.toMatchObject({
        tenantId,
        tenantRole: "tenant_admin",
        workspaceRole: "admin"
      });
      await expect(resolveRuntimeTenantRequestContext(memberId, ws.id)).resolves.toMatchObject({
        tenantId,
        tenantRole: "member",
        workspaceRole: "viewer"
      });
      await expect(resolveMappedTenantWorkspace(ws.id)).resolves.toBe(ws.id);

      await services.setTenantMembership({
        actorUserId: operatorId,
        tenantId,
        userId: memberId,
        role: "member",
        status: "revoked"
      });
      await expect(resolveRuntimeTenantRequestContext(memberId, ws.id)).resolves.toBeNull();
      const revoked = await pg.query(
        "SELECT status, version, revoked_at FROM saas_tenant_memberships WHERE tenant_id = $1 AND user_id = $2",
        [tenantId, memberId]
      );
      expect(revoked.rows[0]).toMatchObject({ status: "revoked" });
      expect(Number(revoked.rows[0]?.version)).toBe(2);
      expect(revoked.rows[0]?.revoked_at).toBeTruthy();

      await services.changeTenantStatus({ actorUserId: operatorId, tenantId, status: "suspended" });
      await expect(resolveRuntimeTenantRequestContext(adminId, ws.id)).resolves.toBeNull();
      await expect(resolveMappedTenantWorkspace(ws.id)).resolves.toBeNull();

      const audit = await pg.query(
        "SELECT action FROM saas_control_plane_audit WHERE tenant_id = $1 ORDER BY occurred_at, action",
        [tenantId]
      );
      const actions = audit.rows.map((row) => String(row.action));
      expect(actions).toEqual(expect.arrayContaining([
        "tenant.created",
        "tenant.status.active",
        "workspace.mapping.pending_review",
        "workspace.mapping.approved",
        "tenant.membership.active",
        "tenant.membership.revoked",
        "tenant.status.suspended"
      ]));
    } finally {
      if (tenantId) {
        await pg.query("DELETE FROM saas_control_plane_audit WHERE tenant_id = $1", [tenantId]);
        await pg.query("DELETE FROM saas_tenant_memberships WHERE tenant_id = $1", [tenantId]);
        await pg.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id = $1", [ws.id]);
        await pg.query("DELETE FROM saas_tenants WHERE id = $1", [tenantId]);
      }
      await pg.query("DELETE FROM saas_platform_operator_grants WHERE user_id = $1", [operatorId]);
    }
  });


  it("W-3.1 live PostgreSQL rolls back Tenant, initial Admin, and audit when audit insertion fails", async () => {
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const services = await import("@/lib/server/tenant-control-plane");
    const suffix = Date.now().toString();
    const operatorId = `w3-audit-failure-operator-${suffix}`;
    const adminId = `w3-audit-failure-admin-${suffix}`;
    const tenantName = `W3 audit rollback ${suffix}`;
    const triggerName = "w3_1_test_fail_tenant_created_audit";
    const functionName = "w3_1_test_fail_tenant_created_audit_fn";

    await pg.query(
      "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $1)",
      [operatorId]
    );

    try {
      await pg.query(`DROP TRIGGER IF EXISTS ${triggerName} ON saas_control_plane_audit`);
      await pg.query(`DROP FUNCTION IF EXISTS ${functionName}()`);
      await pg.query(`CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.action = 'tenant.created' THEN
            RAISE EXCEPTION 'injected audit failure';
          END IF;
          RETURN NEW;
        END;
      $$`);
      await pg.query(
        `CREATE TRIGGER ${triggerName} BEFORE INSERT ON saas_control_plane_audit
         FOR EACH ROW EXECUTE FUNCTION ${functionName}()`
      );

      await expect(services.createTenantWithAdmin({
        actorUserId: operatorId,
        name: tenantName,
        adminUserId: adminId
      })).rejects.toThrow("injected audit failure");

      const tenants = await pg.query(
        "SELECT id FROM saas_tenants WHERE name = $1",
        [tenantName]
      );
      const memberships = await pg.query(
        "SELECT tenant_id FROM saas_tenant_memberships WHERE user_id = $1",
        [adminId]
      );
      const audit = await pg.query(
        "SELECT id FROM saas_control_plane_audit WHERE actor_user_id = $1 AND action = 'tenant.created'",
        [operatorId]
      );
      expect(tenants.rows).toEqual([]);
      expect(memberships.rows).toEqual([]);
      expect(audit.rows).toEqual([]);
    } finally {
      await pg.query(`DROP TRIGGER IF EXISTS ${triggerName} ON saas_control_plane_audit`);
      await pg.query(`DROP FUNCTION IF EXISTS ${functionName}()`);
      await pg.query("DELETE FROM saas_platform_operator_grants WHERE user_id = $1", [operatorId]);
    }
  });

  it("W-3.1 live PostgreSQL denies cross-Tenant cookie/API-key access and separates operator authority", async () => {
    const wsA = await makeWs!("W-3.1 negative authorization Tenant A", {
      userId: "w3-negative-legacy-a",
      role: "admin"
    });
    const wsB = await makeWs!("W-3.1 negative authorization Tenant B", {
      userId: "w3-negative-legacy-b",
      role: "admin"
    });
    const tenantA = "00000000-0000-4000-8000-000000000041";
    const tenantB = "00000000-0000-4000-8000-000000000042";
    const suffix = Date.now().toString();
    const userA = `w3-negative-user-a-${suffix}`;
    const userB = `w3-negative-user-b-${suffix}`;
    let operatorUserId = "";
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const { resolveRuntimeTenantRequestContext } = await import("@/lib/server/tenant-context-store");
    const { resolveMappedTenantWorkspace, publicRouteWorkspace, registerPublicRoute } =
      await import("@/lib/server/workspaces");
    const publicRouteId = `w3-negative-public-${suffix}`;

    try {
      await pg.query(
        "INSERT INTO saas_tenants (id, name, status) VALUES ($1, 'W3 negative Tenant A', 'active'), ($2, 'W3 negative Tenant B', 'active')",
        [tenantA, tenantB]
      );
      await pg.query(
        "INSERT INTO saas_tenant_workspaces (workspace_id, tenant_id, mapping_state, approved_at, approved_by) VALUES ($1, $2, 'approved', now(), 'integration-test'), ($3, $4, 'approved', now(), 'integration-test')",
        [wsA.id, tenantA, wsB.id, tenantB]
      );
      await pg.query(
        "INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'tenant_admin', 'active'), ($3, $4, 'tenant_admin', 'active')",
        [tenantA, userA, tenantB, userB]
      );

      await expect(resolveRuntimeTenantRequestContext(userA, wsA.id)).resolves.toMatchObject({
        tenantId: tenantA,
        tenantRole: "tenant_admin"
      });
      await expect(resolveRuntimeTenantRequestContext(userB, wsB.id)).resolves.toMatchObject({
        tenantId: tenantB,
        tenantRole: "tenant_admin"
      });
      await expect(resolveRuntimeTenantRequestContext(userA, wsB.id)).resolves.toBeNull();
      await expect(resolveRuntimeTenantRequestContext(userB, wsA.id)).resolves.toBeNull();
      await expect(resolveRuntimeTenantRequestContext(userA, "default")).resolves.toBeNull();
      await registerPublicRoute("pay", publicRouteId, wsB.id);
      await expect(publicRouteWorkspace("pay", publicRouteId)).resolves.toBe(wsB.id);

      // Exercise the real cookie guard against PostgreSQL, not a mocked resolver.
      const created = createUser(
        { users: [], sessions: [], fails: [], apiKeys: [], audit: [] },
        `w3negative${suffix.slice(-8)}`,
        "Password12345",
        "admin"
      );
      writeAuthBlock(created.auth);
      operatorUserId = created.user.id;
      await pg.query(
        "INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'tenant_admin', 'active')",
        [tenantA, operatorUserId]
      );
      const cookieA = createSession(readAuthBlock()!, created.user.id, wsA.id);
      const cookieB = createSession(readAuthBlock()!, created.user.id, wsB.id);
      await expect(guardTenantApi(new Request("http://localhost/api/tenant-data", {
        headers: { cookie: `aiws_session=${cookieA}` }
      }))).resolves.toBeNull();
      const cookieDenied = await guardTenantApi(new Request("http://localhost/api/tenant-data", {
        headers: { cookie: `aiws_session=${cookieB}` }
      }));
      expect(cookieDenied?.status).toBe(403);

      // Exercise the real Workspace discovery and switch HTTP handlers against PostgreSQL.
      const { GET: workspaceDiscoveryGet } = await import("@/app/api/workspaces/route");
      const { POST: workspaceSwitchPost } = await import("@/app/api/workspaces/switch/route");
      const discovery = await workspaceDiscoveryGet(new Request("http://localhost/api/workspaces", {
        headers: { cookie: `aiws_session=${cookieA}` }
      }));
      expect(discovery.status).toBe(200);
      const discovered = await discovery.json() as { workspaces: Array<{ id: string }> };
      expect(discovered.workspaces.map((item) => item.id)).toEqual([wsA.id]);
      const switchDenied = await workspaceSwitchPost(new Request("http://localhost/api/workspaces/switch", {
        method: "POST",
        headers: { cookie: `aiws_session=${cookieA}`, "content-type": "application/json" },
        body: JSON.stringify({ workspaceId: wsB.id })
      }));
      expect(switchDenied.status).toBe(403);
      expect(readAuthBlock()?.sessions.find((session) => session.token === cookieA)?.workspaceId).toBe(wsA.id);

      // A correctly authenticated API key still cannot be rebound to another Tenant's Workspace.
      const rawKey = generateApiKey();
      const currentAuth = readAuthBlock()!;
      writeAuthBlock({
        ...currentAuth,
        apiKeys: [{
          id: "w3-negative-cross-tenant-key",
          name: "cross-tenant-negative-test",
          userId: created.user.id,
          keyHash: hashApiKey(rawKey),
          prefix: rawKey.slice(0, 9),
          createdAt: Date.now(),
          enabled: true,
          workspaceId: wsB.id
        }]
      });
      const keyDenied = await guardV1(new Request("http://localhost/api/v1/leads", {
        headers: { "x-api-key": rawKey }
      }), "/api/v1/leads");
      expect(keyDenied).toBeInstanceOf(Response);
      expect((keyDenied as Response).status).toBe(403);
      // The public V1 route wrapper must enforce the same durable Tenant boundary.
      const { GET: v1LeadsGet } = await import("@/app/api/v1/leads/route");
      const v1Denied = await v1LeadsGet(new Request("http://localhost/api/v1/leads", {
        headers: { "x-api-key": rawKey }
      }));
      expect(v1Denied.status).toBe(403);

      // Tenant Admin is not a platform operator; only the separate DB grant changes this.
      const operatorRequest = new Request("http://localhost/api/system/snapshots", {
        headers: { cookie: `aiws_session=${cookieA}` }
      });
      const operatorDenied = await guardPlatformOperatorApi(operatorRequest);
      expect(operatorDenied?.status).toBe(403);
      await pg.query(
        "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $1)",
        [created.user.id]
      );
      await expect(guardPlatformOperatorApi(operatorRequest)).resolves.toBeNull();
      // Revoking this user's Tenant membership must deny the already-issued cookie
      // on its next protected request, without revoking the separate operator grant.
      const controlPlaneServices = await import("@/lib/server/tenant-control-plane");
      await controlPlaneServices.setTenantMembership({
        actorUserId: operatorUserId,
        tenantId: tenantA,
        userId: operatorUserId,
        role: "tenant_admin",
        status: "revoked"
      });
      const revokedCookieDenied = await guardTenantApi(new Request("http://localhost/api/tenant-data", {
        headers: { cookie: `aiws_session=${cookieA}` }
      }));
      expect(revokedCookieDenied?.status).toBe(403);
      await expect(guardPlatformOperatorApi(operatorRequest)).resolves.toBeNull();

      // Suspended membership, pending mapping, and a closed Tenant all deny the next lookup.
      await pg.query(
        "UPDATE saas_tenant_memberships SET status = 'suspended' WHERE tenant_id = $1 AND user_id = $2",
        [tenantB, userB]
      );
      await expect(resolveRuntimeTenantRequestContext(userB, wsB.id)).resolves.toBeNull();
      await pg.query(
        "UPDATE saas_tenant_memberships SET status = 'active' WHERE tenant_id = $1 AND user_id = $2",
        [tenantB, userB]
      );
      await pg.query(
        "UPDATE saas_tenant_workspaces SET mapping_state = 'pending_review', approved_at = NULL, approved_by = NULL WHERE workspace_id = $1",
        [wsB.id]
      );
      await expect(resolveRuntimeTenantRequestContext(userB, wsB.id)).resolves.toBeNull();
      await expect(resolveMappedTenantWorkspace(wsB.id)).resolves.toBeNull();
      await expect(publicRouteWorkspace("pay", publicRouteId)).resolves.toBeNull();

      // Public webhook handler: a pending mapping is rejected before channel lookup.
      const { POST: messengerWebhookPost } = await import("@/app/api/hook/messenger/[workspaceId]/[channelId]/route");
      const webhookDenied = await messengerWebhookPost(new Request(`http://localhost/api/hook/messenger/${wsB.id}/missing-channel`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ event: "message" })
      }), { params: Promise.resolve({ workspaceId: wsB.id, channelId: "missing-channel" }) });
      expect(webhookDenied.status).toBe(404);
      const webhookBody = await webhookDenied.json() as { message?: string };
      expect(webhookBody.message).toContain("Workspace не привязан");

      // Public booking handler: pending and shared-default mappings cannot create data.
      const { POST: bookingPost } = await import("@/app/api/book/[slug]/route");
      const future = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
      const bookingDate = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, "0")}-${String(future.getDate()).padStart(2, "0")}`;
      const eventsBefore = await runWs!(wsB.id, () => api().calendarEvents.list());
      const leadsBefore = await runWs!(wsB.id, () => api().leads.list());
      const bookingDenied = await bookingPost(new Request(`http://localhost/api/book/${wsB.slug}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ date: bookingDate, time: "11:00", name: "Unapproved Tenant booking", contact: "tenant-test@example.com" })
      }), { params: Promise.resolve({ slug: wsB.slug }) });
      expect(bookingDenied.status).toBe(404);
      expect(await runWs!(wsB.id, () => api().calendarEvents.list())).toHaveLength(eventsBefore.length);
      expect(await runWs!(wsB.id, () => api().leads.list())).toHaveLength(leadsBefore.length);
      const defaultBookingDenied = await bookingPost(new Request("http://localhost/api/book/default", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ date: bookingDate, time: "12:00", name: "Default booking", contact: "tenant-test@example.com" })
      }), { params: Promise.resolve({ slug: "default" }) });
      expect(defaultBookingDenied.status).toBe(404);

      await pg.query(
        "UPDATE saas_tenant_workspaces SET mapping_state = 'approved', approved_at = now(), approved_by = 'integration-test' WHERE workspace_id = $1",
        [wsB.id]
      );
      await pg.query("UPDATE saas_tenants SET status = 'closed' WHERE id = $1", [tenantB]);
      await expect(resolveRuntimeTenantRequestContext(userB, wsB.id)).resolves.toBeNull();
      await expect(resolveMappedTenantWorkspace(wsB.id)).resolves.toBeNull();
    } finally {
      // Drain async Workspace snapshot writes before fixture teardown closes the PG pool.
      await flush();
      if (operatorUserId) {
        await pg.query("DELETE FROM saas_platform_operator_grants WHERE user_id = $1", [operatorUserId]);
      }
      await pg.query("DELETE FROM workspace_kv WHERE workspace_id = 'default' AND key = $1", [`aiws-route:pay:${publicRouteId}`]);
      await pg.query("DELETE FROM saas_control_plane_audit WHERE tenant_id IN ($1, $2)", [tenantA, tenantB]);
      await pg.query("DELETE FROM saas_tenant_memberships WHERE tenant_id IN ($1, $2)", [tenantA, tenantB]);
      await pg.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id IN ($1, $2)", [wsA.id, wsB.id]);
      await pg.query("DELETE FROM saas_tenants WHERE id IN ($1, $2)", [tenantA, tenantB]);
      await pg.query("DELETE FROM workspaces WHERE id IN ($1, $2)", [wsA.id, wsB.id]);
    }
  });


  it("W-3.1 live PostgreSQL rolls back lifecycle, mapping, approval, and membership mutations when their audit INSERT fails", async () => {
    const ws = await makeWs!("W3-1 audit rollback matrix", { userId: "w3-audit-matrix-legacy", role: "admin" });
    const wsToRegister = await makeWs!("W3-1 audit rollback mapping registration", { userId: "w3-audit-matrix-registration-legacy", role: "admin" });
    const suffix = Date.now().toString();
    const operatorId = `w3-audit-matrix-operator-${suffix}`;
    const tenantId = `00000000-0000-4000-8000-${suffix.slice(-12)}`;
    const adminId = `w3-audit-matrix-admin-${suffix}`;
    const memberId = `w3-audit-matrix-member-${suffix}`;
    const triggerName = "w3_1_test_fail_mutation_audit";
    const functionName = "w3_1_test_fail_mutation_audit_fn";
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const services = await import("@/lib/server/tenant-control-plane");

    try {
      await pg.query(
        "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $1)",
        [operatorId]
      );
      await pg.query("INSERT INTO saas_tenants (id, name, status) VALUES ($1, $2, 'active')", [tenantId, `W3 audit matrix ${suffix}`]);
      await pg.query(
        "INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'tenant_admin', 'active'), ($1, $3, 'member', 'active')",
        [tenantId, adminId, memberId]
      );
      await pg.query(
        "INSERT INTO saas_tenant_workspaces (workspace_id, tenant_id, mapping_state) VALUES ($1, $2, 'pending_review')",
        [ws.id, tenantId]
      );
      await pg.query(`DROP TRIGGER IF EXISTS ${triggerName} ON saas_control_plane_audit`);
      await pg.query(`DROP FUNCTION IF EXISTS ${functionName}()`);
      await pg.query(`CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.action IN (
            'tenant.status.suspended',
            'workspace.mapping.pending_review',
            'workspace.mapping.approved',
            'tenant.membership.revoked'
          ) THEN
            RAISE EXCEPTION 'injected mutation audit failure: %', NEW.action;
          END IF;
          RETURN NEW;
        END;
      $$`);
      await pg.query(
        `CREATE TRIGGER ${triggerName} BEFORE INSERT ON saas_control_plane_audit
         FOR EACH ROW EXECUTE FUNCTION ${functionName}()`
      );

      await expect(services.changeTenantStatus({ actorUserId: operatorId, tenantId, status: "suspended" }))
        .rejects.toThrow("injected mutation audit failure");
      const tenantAfter = await pg.query("SELECT status FROM saas_tenants WHERE id = $1", [tenantId]);
      expect(tenantAfter.rows[0]?.status).toBe("active");

      await expect(services.registerWorkspaceMapping({
        actorUserId: operatorId, tenantId, workspaceId: wsToRegister.id
      })).rejects.toThrow("injected mutation audit failure");
      const insertedMapping = await pg.query(
        "SELECT workspace_id FROM saas_tenant_workspaces WHERE workspace_id = $1", [wsToRegister.id]
      );
      expect(insertedMapping.rows).toEqual([]);

      await expect(services.approveWorkspaceMapping({
        actorUserId: operatorId, tenantId, workspaceId: ws.id, approvalReference: "W3-audit-matrix-test"
      })).rejects.toThrow("injected mutation audit failure");
      const mappingAfter = await pg.query(
        "SELECT mapping_state, approved_at, approved_by FROM saas_tenant_workspaces WHERE workspace_id = $1", [ws.id]
      );
      expect(mappingAfter.rows[0]).toMatchObject({ mapping_state: "pending_review", approved_at: null, approved_by: null });

      await expect(services.setTenantMembership({
        actorUserId: operatorId, tenantId, userId: memberId, role: "member", status: "revoked"
      })).rejects.toThrow("injected mutation audit failure");
      const membershipAfter = await pg.query(
        "SELECT status, version, revoked_at FROM saas_tenant_memberships WHERE tenant_id = $1 AND user_id = $2",
        [tenantId, memberId]
      );
      expect(membershipAfter.rows[0]?.status).toBe("active");
      expect(Number(membershipAfter.rows[0]?.version)).toBe(1);
      expect(membershipAfter.rows[0]?.revoked_at).toBeNull();
    } finally {
      await pg.query(`DROP TRIGGER IF EXISTS ${triggerName} ON saas_control_plane_audit`);
      await pg.query(`DROP FUNCTION IF EXISTS ${functionName}()`);
      await pg.query("DELETE FROM saas_control_plane_audit WHERE tenant_id = $1", [tenantId]);
      await pg.query("DELETE FROM saas_tenant_memberships WHERE tenant_id = $1", [tenantId]);
      await pg.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id = $1", [ws.id]);
      await pg.query("DELETE FROM saas_tenants WHERE id = $1", [tenantId]);
      await pg.query("DELETE FROM saas_platform_operator_grants WHERE user_id = $1", [operatorId]);
      await pg.query("DELETE FROM workspaces WHERE id IN ($1, $2)", [ws.id, wsToRegister.id]);
    }
  });


  it("recovers durable import rows across the CRM snapshot crash window without duplicate Leads", async () => {
    const suffix = randomUUID();
    const tenantId = randomUUID();
    const jobId = randomUUID();
    const ws = await makeWs!("Import recovery crash window", { userId: `import-recovery-${suffix}`, role: "admin" });
    const pg = store.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const sourceRows = [
      { name: "Crash after snapshot", channel: "site" },
      { name: "Crash before snapshot", channel: "site" }
    ];
    const sourceDigest = createHash("sha256").update(JSON.stringify(sourceRows)).digest("hex");
    const rowDigests = sourceRows.map(row => createHash("sha256").update(JSON.stringify(row)).digest("hex"));
    const leadIds = sourceRows.map((_, index) =>
      "imp-" + createHash("sha256").update(`${jobId}:${index}`).digest("hex").slice(0, 32)
    );

    try {
      await pg.query("INSERT INTO saas_tenants(id,name,status) VALUES($1,$2,'active')", [tenantId, `Import recovery ${suffix}`]);
      await pg.query(
        "INSERT INTO saas_tenant_workspaces(workspace_id,tenant_id,mapping_state,approved_at,approved_by) VALUES($1,$2,'approved',now(),'integration-test')",
        [ws.id, tenantId]
      );
      await pg.query(
        "INSERT INTO saas_import_jobs(id,tenant_id,source_format,target_workspace_id,status,row_count,mapping,source_digest,created_by) VALUES($1,$2,'json',$3,'running',2,'[]'::jsonb,$4,$5)",
        [jobId, tenantId, ws.id, sourceDigest, `import-recovery-${suffix}`]
      );
      await pg.query(
        "INSERT INTO saas_import_job_rows(tenant_id,import_job_id,row_number,source_row_digest,status,lead_id) VALUES($1,$2,1,$3,'processing',$4),($1,$2,2,$5,'processing',$6)",
        [tenantId, jobId, rowDigests[0], leadIds[0], rowDigests[1], leadIds[1]]
      );

      // Simulate process loss after CRM snapshot flush but before row outcome becomes "created".
      await runWs!(ws.id, async () => {
        await api().leads.create({
          id: leadIds[0], name: "Crash after snapshot", channel: "site",
          stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: null, events: []
        });
      });
      await flush();

      const persistedLead = await runWs!(ws.id, () => api().leads.get(leadIds[0]));
      expect(persistedLead).toMatchObject({ id: leadIds[0], name: "Crash after snapshot" });
      const beforeRecovery = await pg.query(
        "SELECT row_number,status,lead_id FROM saas_import_job_rows WHERE tenant_id=$1 AND import_job_id=$2 ORDER BY row_number",
        [tenantId, jobId]
      );
      expect(beforeRecovery.rows.map(row => row.status)).toEqual(["processing", "processing"]);

      // A new executor can acquire the job lock only after the previous session is gone.
      // Its recovery transition marks interrupted reservations failed, then provenance
      // distinguishes the flushed Lead from the row whose Lead was never written.
      await pg.query(
        "UPDATE saas_import_job_rows SET status='failed',error_code='execution_interrupted',completed_at=NULL WHERE tenant_id=$1 AND import_job_id=$2 AND status='processing'",
        [tenantId, jobId]
      );
      const recovered = beforeRecovery.rows.map((row, index) => resolveImportRowRecovery({
        storedStatus: "failed",
        storedSourceRowDigest: rowDigests[index],
        incomingSourceRowDigest: rowDigests[index],
        leadExists: index === 0,
        reservedLeadIdMatches: String(row.lead_id) === leadIds[index]
      }));
      expect(recovered).toEqual(["reconcile_created", "retry"]);

      await pg.query(
        "UPDATE saas_import_job_rows SET status='created',error_code=NULL,completed_at=now() WHERE tenant_id=$1 AND import_job_id=$2 AND row_number=1 AND status='failed' AND lead_id=$3",
        [tenantId, jobId, leadIds[0]]
      );
      await pg.query(
        "UPDATE saas_import_job_rows SET status='processing',attempt_count=attempt_count+1,error_code=NULL,completed_at=NULL WHERE tenant_id=$1 AND import_job_id=$2 AND row_number=2 AND status='failed'",
        [tenantId, jobId]
      );

      const afterRecovery = await pg.query(
        "SELECT row_number,status,lead_id,attempt_count FROM saas_import_job_rows WHERE tenant_id=$1 AND import_job_id=$2 ORDER BY row_number",
        [tenantId, jobId]
      );
      expect(afterRecovery.rows).toMatchObject([
        { row_number: 1, status: "created", lead_id: leadIds[0] },
        { row_number: 2, status: "processing", lead_id: leadIds[1], attempt_count: 2 }
      ]);
      const leadsAfterRecovery = await runWs!(ws.id, () => api().leads.list());
      expect(leadsAfterRecovery.filter(lead => lead.id === leadIds[0])).toHaveLength(1);
    } finally {
      // Snapshot drain failure must not prevent relational fixture cleanup.
      try {
        await flush();
      } finally {
        await pg.query("DELETE FROM saas_import_job_rows WHERE tenant_id=$1 AND import_job_id=$2", [tenantId, jobId]);
        await pg.query("DELETE FROM saas_import_jobs WHERE tenant_id=$1 AND id=$2", [tenantId, jobId]);
        await pg.query("DELETE FROM saas_tenant_workspaces WHERE tenant_id=$1 AND workspace_id=$2", [tenantId, ws.id]);
        await pg.query("DELETE FROM saas_tenants WHERE id=$1", [tenantId]);
        await pg.query("DELETE FROM workspace_kv WHERE workspace_id=$1", [ws.id]);
        await pg.query("DELETE FROM workspaces WHERE id=$1", [ws.id]);
      }
    }
  });


  it("executes CRM import through the HTTP route: contention, snapshot crash recovery, and completed replay", async () => {
    const suffix = randomUUID();
    const tenantId = randomUUID();
    const ws = await makeWs!("Runtime import route " + suffix, { userId: "runtime-import-" + suffix, role: "admin" });
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
      connect(): Promise<{ query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>; release(error?: Error | boolean): void }>;
    };
    const previousAuth = readAuthBlock();
    const created = createUser(
      { users: [], sessions: [], fails: [], apiKeys: [], audit: [] },
      "runtimeimport" + suffix.slice(-8),
      "Password12345",
      "admin"
    );
    writeAuthBlock(created.auth);
    const cookie = createSession(readAuthBlock()!, created.user.id, ws.id);
    const { POST: productBlockPost } = await import("@/app/api/saas/product-blocks/[block]/route");
    const request = (body: Record<string, unknown>) => productBlockPost(new Request("http://localhost/api/saas/product-blocks/onboarding", {
      method: "POST",
      headers: { cookie: "aiws_session=" + cookie, "content-type": "application/json" },
      body: JSON.stringify(body)
    }), { params: Promise.resolve({ block: "onboarding" }) });
    const records = [{
      name: "Runtime crash-window lead " + suffix,
      channel: "site",
      stageId: "new",
      funnelId: "fn-sales",
      agentId: "ag-sales"
    }];
    const digest = createHash("sha256").update(JSON.stringify(records)).digest("hex");
    const triggerName = "runtime_import_fail_created_" + suffix.replace(/-/g, "").slice(0, 12);
    const functionName = triggerName + "_fn";
    let jobId: string | null = null;
    let owner: Awaited<ReturnType<typeof pg.connect>> | null = null;
    let ownerUnlocked = false;

    try {
      await pg.query("INSERT INTO saas_tenants(id,name,status) VALUES($1,$2,'active')", [tenantId, "Runtime import " + suffix]);
      await pg.query(
        "INSERT INTO saas_tenant_workspaces(workspace_id,tenant_id,mapping_state,approved_at,approved_by) VALUES($1,$2,'approved',now(),'integration-test')",
        [ws.id, tenantId]
      );
      await pg.query(
        "INSERT INTO saas_tenant_memberships(tenant_id,user_id,role,status) VALUES($1,$2,'tenant_admin','active')",
        [tenantId, created.user.id]
      );

      const createdJob = await request({
        action: "create_import",
        sourceFormat: "json",
        targetWorkspaceId: ws.id,
        rows: records.length,
        sourceDigest: digest,
        mappings: [
          { sourceField: "name", targetField: "name", required: true },
          { sourceField: "channel", targetField: "channel", required: true },
          { sourceField: "stageId", targetField: "stageId", required: true },
          { sourceField: "funnelId", targetField: "funnelId", required: true },
          { sourceField: "agentId", targetField: "agentId", required: true }
        ]
      });
      expect(createdJob.status).toBe(201);
      jobId = String((await createdJob.json() as { id: string }).id);

      // Real HTTP handler must reject while another PostgreSQL session owns this job lock.
      owner = await pg.connect();
      const lockKey = "saas-import:" + tenantId + ":" + jobId;
      const lockResult = await owner.query("SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS acquired", [lockKey]);
      expect(lockResult.rows[0]?.acquired).toBe(true);
      const contested = await request({ action: "execute_import", importJobId: jobId, records });
      expect(contested.status).toBe(409);
      const unlocked = await owner.query("SELECT pg_advisory_unlock(hashtextextended($1, 0)) AS unlocked", [lockKey]);
      expect(unlocked.rows[0]?.unlocked).toBe(true);
      ownerUnlocked = true;
      owner.release();
      owner = null;

      // Inject a PostgreSQL failure only for the first processing -> created outcome.
      // The CRM Lead and its snapshot are written before that outcome update.
      await pg.query(`CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $runtime$
        BEGIN
          IF OLD.status = 'processing' AND NEW.status = 'created' THEN
            RAISE EXCEPTION 'injected import outcome failure';
          END IF;
          RETURN NEW;
        END;
      $runtimeimport { mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Api } from "@/lib/api/types";
import type { ServerStore } from "@/lib/server/store";
import type { createWorkspace } from "@/lib/server/workspaces";
import type { runWithWorkspace } from "@/lib/server/workspaces/context";
import { createSession, createUser, guardPlatformOperatorApi, guardTenantApi } from "@/lib/server/auth";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";
import { generateApiKey, guardV1, hashApiKey } from "@/lib/server/api-keys";
import { resolveImportRowRecovery } from "@/lib/server/saas/product-blocks-contract";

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
 *  4. Реальная персистентность (дефекты smoke-теста Промпта 3.2, Этап 3) — сущности
 *     (воркспейс, AI-сотрудник, статья БЗ с «тарифов», лид, задача, счёт, default-профиль)
 *     переживают имитацию перезапуска Node.js: пул закрывается, синглтоны процесса
 *     сбрасываются, состояние читается из PostgreSQL заново; поиск «тарифы» находит статью;
 *     payTokenOf (registerPublicRoute → workspace_kv default) не отклоняется FK.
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
if (process.env.AIWS_PG_LIVE_REQUIRED === "1" && !pgReady) {
  throw new Error("AIWS_PG_LIVE_REQUIRED=1, but the PostgreSQL test database is unavailable");
}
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

  it("adds positive Tenant and membership generation epochs to the control-plane schema", async () => {
    const pg = store.driver as unknown as { query(s: string): Promise<{ rows: { table_name: string; column_name: string; column_default: string | null }[] }> };
    const result = await pg.query(
      `SELECT table_name, column_name, column_default
         FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND ((table_name = 'saas_tenants' AND column_name = 'generation_epoch')
            OR (table_name = 'saas_tenant_memberships' AND column_name = 'scope_generation_epoch'))`
    );
    expect(result.rows.map((row) => row.table_name + "." + row.column_name).sort()).toEqual([
      "saas_tenant_memberships.scope_generation_epoch",
      "saas_tenants.generation_epoch"
    ]);
    expect(result.rows.every((row) => row.column_default !== null)).toBe(true);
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

  it("4. реальная персистентность (имитация перезапуска процесса): сущности читаются из PostgreSQL, поиск и billing работают", async () => {
    const ws = await makeWs!("Персист Прод", { userId: "user-p", role: "admin" });

    // Default-контекст (режим совместимости): раньше записи без строки default в workspaces
    // отклонялись FK и молча терялись (дефект smoke-теста №1).
    await api().companyProfile.update({ name: "Дефолт Персист", about: "описание default", audience: "" });

    // Данные арендатора: AI-сотрудник, статья БЗ со словом «тарифов» (документ с вложением),
    // лид в CRM на новом этапе, задача, счёт.
    await runWs!(ws.id, async () => {
      await api().agents.create({
        id: "AG-9001",
        name: "Менеджер Анна Персист",
        role: "support",
        status: "idle",
        monogram: "МА",
        summary: "Проверка персистентности",
        instruction: "Отвечать вежливо",
        funnelId: "fn-sales",
        channels: ["site"],
        knowledge: ["тарифы компании"],
        knowledgeScope: "selected",
        knowledgeSourceIds: ["ks-1"],
        funnel: [],
        approvals: [{ action: "Скидка больше 10%", mode: "approve", note: "" }]
      });
      await api().documents.create({
        id: "DOC-9001",
        type: "offer",
        number: "КП-9001",
        client: "ООО Тарифов",
        status: "pending",
        approver: "admin",
        amount: 9500,
        attachment: {
          name: "kb-article-tarify.txt",
          size: 40,
          mime: "text/plain",
          data: Buffer.from("Статья базы знаний об изменении тарифов", "utf8").toString("base64")
        }
      });
      await api().leads.create({
        id: "LD-9003",
        name: "Лид Персист",
        channel: "site",
        stageId: "qualified",
        funnelId: "fn-sales",
        agentId: "ag-sales",
        value: 2500,
        events: [],
        phone: "+7 900 000-00-00"
      });
      await api().tasks.create({ id: "TSK-9001", title: "Подготовить КП по тарифу Бизнес", done: false, priority: "med" });
      await api().invoices.create({ id: "inv-9001", number: "INV-9001", amountRub: 9500, purpose: "персистентность", status: "sent", createdAt: "2026-12-10 10:00", history: [] });
    });

    await flush();
    // Перестройка поискового индекса — debounce 150 мс после записи снимка.
    await new Promise((resolve) => setTimeout(resolve, 400));
    await flush(); // flush бросает ошибку, если какие-то записи не сохранились (ошибки не глотаются)

    // --- имитация перезапуска Node.js: пул закрывается, синглтоны процесса сбрасываются.
    await (store.driver as unknown as { close(): Promise<void> }).close();
    const g = globalThis as unknown as { __aiwsServerStore?: unknown; __aiwsPgDriver?: unknown; __aiwsSearchTimer?: Map<string, NodeJS.Timeout>; __aiwsSearchPending?: Map<string, string> };
    for (const t of g.__aiwsSearchTimer?.values() ?? []) clearTimeout(t);
    delete g.__aiwsServerStore;
    delete g.__aiwsPgDriver;
    delete g.__aiwsSearchTimer;
    delete g.__aiwsSearchPending;

    // Новый «процесс»: свежие стор и драйвер, состояние целиком загружается из PostgreSQL.
    const fresh = (await import("@/lib/server/store")).getServerStore();
    await (fresh.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    // Переключаем общую фикстуру на новый store: последующие тесты и flush()
    // не должны обращаться к уже закрытому пулу предыдущего «процесса».
    store = fresh;
    const api2 = (): Api => store.api;

    // Default-контекст: профиль компании пережил перезапуск.
    await expect(api2().companyProfile.get()).resolves.toMatchObject({ name: "Дефолт Персист" });

    await runWs!(ws.id, async () => {
      // Все сущности арендатора читаются из PostgreSQL.
      await expect(api2().agents.get("AG-9001")).resolves.toMatchObject({ name: "Менеджер Анна Персист" });
      const doc = await api2().documents.get("DOC-9001");
      expect(doc?.attachment?.name).toBe("kb-article-tarify.txt");
      await expect(api2().leads.get("LD-9003")).resolves.toMatchObject({ name: "Лид Персист", stageId: "qualified" });
      await expect(api2().tasks.get("TSK-9001")).resolves.toMatchObject({ title: "Подготовить КП по тарифу Бизнес" });
      const invoices = await api2().invoices.list();
      expect(invoices.map((i) => i.id)).toContain("inv-9001");

      // Public resource access is intentionally gated by an approved, active Tenant mapping.
      // Seed only this isolated integration-test fixture; no runtime or production mapping is created.
      const pg = fresh.driver as unknown as { query(s: string, v?: unknown[]): Promise<unknown> };
      const testTenantId = "00000000-0000-4000-8000-000000000031";
      await pg.query(
        "INSERT INTO saas_tenants (id, name, status) VALUES ($1, $2, 'active') ON CONFLICT (id) DO NOTHING",
        [testTenantId, "Public route integration test"]
      );
      await pg.query(
        "INSERT INTO saas_tenant_workspaces (workspace_id, tenant_id, mapping_state, approved_at, approved_by) VALUES ($1, $2, 'approved', now(), $3) ON CONFLICT (workspace_id) DO UPDATE SET tenant_id = EXCLUDED.tenant_id, mapping_state = 'approved', approved_at = now(), approved_by = EXCLUDED.approved_by",
        [ws.id, testTenantId, "integration-test"]
      );

      // Defect #2: payTokenOf writes its route mapping to the global default namespace,
      // but resolution must return only the Workspace with an approved active Tenant mapping.
      const { payTokenOf } = await import("@/lib/server/billing");
      const token = await payTokenOf("inv-9001");
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      const { publicRouteWorkspace } = await import("@/lib/server/workspaces");
      await expect(publicRouteWorkspace("pay", token!)).resolves.toBe(ws.id);

      // Do not leak the explicit approved test mapping into the following no-auto-assignment test.
      await pg.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id = $1 AND tenant_id = $2", [ws.id, testTenantId]);
      await pg.query("DELETE FROM saas_tenants WHERE id = $1", [testTenantId]);
    });

    // Дефект №3: поиск «тарифы» находит статью («тарифов») из search_docs PostgreSQL —
    // строго в рамках активного workspace.
    const hits = (await runWs!(ws.id, () => fresh.driverSearch()!.query("тарифы", { limit: 50 }))) as { refId: string }[];
    expect(hits.some((h) => h.refId === "DOC-9001")).toBe(true);
    const pg = fresh.driver as unknown as { query(s: string, v?: unknown[]): Promise<{ rows: { workspace_id: string }[] }> };
    const rows = await pg.query("SELECT workspace_id FROM search_docs WHERE ref_id = 'DOC-9001'");
    expect(rows.rows[0]?.workspace_id).toBe(ws.id);
    await (fresh.driver as unknown as { flush(): Promise<void> }).flush();
  });

  it("5. W-3.1 additive Tenant control-plane schema exists without auto-assigning legacy Workspaces", async () => {
    // Earlier reliability tests may close and replace the singleton's PostgreSQL pool.
    // Resolve the active store at assertion time rather than reusing the beforeAll handle.
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const tables = await pg.query(
      "SELECT to_regclass('public.saas_tenants') AS tenants, " +
      "to_regclass('public.saas_tenant_workspaces') AS tenant_workspaces, " +
      "to_regclass('public.saas_tenant_memberships') AS memberships, " +
      "to_regclass('public.saas_platform_operator_grants') AS operators, " +
      "to_regclass('public.saas_control_plane_audit') AS audit"
    );
    expect(tables.rows[0]).toMatchObject({
      tenants: "saas_tenants",
      tenant_workspaces: "saas_tenant_workspaces",
      memberships: "saas_tenant_memberships",
      operators: "saas_platform_operator_grants",
      audit: "saas_control_plane_audit"
    });
    const assignments = await pg.query("SELECT workspace_id FROM saas_tenant_workspaces");
    expect(assignments.rows).toEqual([]);
  });

  it("6. control-plane transaction commits all statements and rolls back on failure", async () => {
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    const pg = activeStore.driver as unknown as {
      transaction<T>(work: (client: { query(sql: string, values?: unknown[]): Promise<unknown> }) => Promise<T>): Promise<T>;
      query(sql: string, values?: unknown[]): Promise<{ rows: { value: string }[] }>;
    };
    const committedKey = `w3-1-transaction-commit-${Date.now()}`;
    const rolledBackKey = `w3-1-transaction-rollback-${Date.now()}`;

    await pg.transaction(async (client) => {
      await client.query(
        "INSERT INTO pg_schema_meta (key, value) VALUES ($1, 'committed')",
        [committedKey]
      );
    });
    await expect(pg.query("SELECT value FROM pg_schema_meta WHERE key = $1", [committedKey]))
      .resolves.toMatchObject({ rows: [{ value: "committed" }] });

    await expect(pg.transaction(async (client) => {
      await client.query(
        "INSERT INTO pg_schema_meta (key, value) VALUES ($1, 'must-rollback')",
        [rolledBackKey]
      );
      throw new Error("intentional rollback probe");
    })).rejects.toThrow("intentional rollback probe");

    await expect(pg.query("SELECT value FROM pg_schema_meta WHERE key = $1", [rolledBackKey]))
      .resolves.toMatchObject({ rows: [] });

    await pg.query("DELETE FROM pg_schema_meta WHERE key IN ($1, $2)", [committedKey, rolledBackKey]);
  });

  it("W-3.1 live PostgreSQL Tenant resolver and Workspace discovery enforce mapping, lifecycle, and membership", async () => {
    const ws = await makeWs!("W-3.1 Tenant Admin discovery", { userId: "legacy-workspace-owner", role: "admin" });
    const tenantId = "00000000-0000-4000-8000-000000000031";
    const adminId = "w3-live-tenant-admin";
    const memberId = "w3-live-tenant-member";
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };

    await pg.query(
      "INSERT INTO saas_tenants (id, name, status) VALUES ($1, $2, 'active') ON CONFLICT (id) DO UPDATE SET status = 'active'",
      [tenantId, "W-3.1 live resolver integration"]
    );
    await pg.query(
      "INSERT INTO saas_tenant_workspaces (workspace_id, tenant_id, mapping_state, approved_at, approved_by) VALUES ($1, $2, 'approved', now(), $3) ON CONFLICT (workspace_id) DO UPDATE SET tenant_id = EXCLUDED.tenant_id, mapping_state = 'approved', approved_at = now(), approved_by = EXCLUDED.approved_by",
      [ws.id, tenantId, "integration-test"]
    );
    await pg.query(
      "INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'tenant_admin', 'active'), ($1, $3, 'member', 'active') ON CONFLICT (tenant_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = 'active'",
      [tenantId, adminId, memberId]
    );
    const { addMember } = await import("@/lib/server/workspaces");
    await addMember(ws.id, memberId, "viewer");

    const { listRuntimeTenantWorkspaces, resolveRuntimeTenantRequestContext } =
      await import("@/lib/server/tenant-context-store");
    const { resolveMappedTenantWorkspace } = await import("@/lib/server/workspaces");

    await expect(resolveMappedTenantWorkspace("default")).resolves.toBeNull();
    await expect(resolveMappedTenantWorkspace(ws.id)).resolves.toBe(ws.id);

    // Tenant Admin has no legacy Workspace membership but sees every approved mapped Workspace.
    await expect(listRuntimeTenantWorkspaces(adminId)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: ws.id })])
    );
    await expect(resolveRuntimeTenantRequestContext(adminId, ws.id)).resolves.toMatchObject({
      userId: adminId,
      tenantId,
      workspaceId: ws.id,
      tenantRole: "tenant_admin",
      workspaceRole: "admin"
    });

    // An ordinary Tenant member must also have Workspace membership; role comes from that row.
    await expect(resolveRuntimeTenantRequestContext(memberId, ws.id)).resolves.toMatchObject({
      tenantRole: "member",
      workspaceRole: "viewer"
    });
    await expect(listRuntimeTenantWorkspaces(memberId)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: ws.id })])
    );

    // Revocation and Tenant suspension take effect on the next resolver call.
    await pg.query(
      "UPDATE saas_tenant_memberships SET status = 'revoked', revoked_at = now() WHERE tenant_id = $1 AND user_id = $2",
      [tenantId, memberId]
    );
    await expect(resolveRuntimeTenantRequestContext(memberId, ws.id)).resolves.toBeNull();
    await pg.query("UPDATE saas_tenants SET status = 'suspended' WHERE id = $1", [tenantId]);
    await expect(resolveRuntimeTenantRequestContext(adminId, ws.id)).resolves.toBeNull();
    await expect(listRuntimeTenantWorkspaces(adminId)).resolves.toEqual([]);
    await expect(resolveMappedTenantWorkspace(ws.id)).resolves.toBeNull();

    await pg.query("DELETE FROM saas_tenant_memberships WHERE tenant_id = $1", [tenantId]);
    await pg.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id = $1", [ws.id]);
    await pg.query("DELETE FROM saas_tenants WHERE id = $1", [tenantId]);
  });


  it("W-3.1 live control-plane services commit lifecycle, mapping, membership, and audit atomically", async () => {
    const ws = await makeWs!("W-3.1 control-plane service integration", {
      userId: "legacy-control-plane-owner",
      role: "admin"
    });
    const suffix = Date.now().toString();
    const operatorId = `w3-live-operator-${suffix}`;
    const adminId = `w3-live-admin-${suffix}`;
    const memberId = `w3-live-member-${suffix}`;
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const services = await import("@/lib/server/tenant-control-plane");
    const { resolveRuntimeTenantRequestContext } = await import("@/lib/server/tenant-context-store");
    const { resolveMappedTenantWorkspace } = await import("@/lib/server/workspaces");
    let tenantId = "";

    try {
      await pg.query(
        "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $1)",
        [operatorId]
      );

      const created = await services.createTenantWithAdmin({
        actorUserId: operatorId,
        name: "W-3.1 live service integration",
        adminUserId: adminId
      });
      tenantId = created.tenantId;

      const pending = await pg.query("SELECT status FROM saas_tenants WHERE id = $1", [tenantId]);
      expect(pending.rows[0]?.status).toBe("pending");
      await expect(resolveRuntimeTenantRequestContext(adminId, ws.id)).resolves.toBeNull();

      await services.changeTenantStatus({ actorUserId: operatorId, tenantId, status: "active" });
      await services.registerWorkspaceMapping({
        actorUserId: operatorId,
        tenantId,
        workspaceId: ws.id
      });
      const mapping = await pg.query(
        "SELECT mapping_state FROM saas_tenant_workspaces WHERE workspace_id = $1",
        [ws.id]
      );
      expect(mapping.rows[0]?.mapping_state).toBe("pending_review");
      await expect(resolveMappedTenantWorkspace(ws.id)).resolves.toBeNull();

      await services.approveWorkspaceMapping({
        actorUserId: operatorId,
        tenantId,
        workspaceId: ws.id,
        approvalReference: "W3-1-live-integration-owner-fixture"
      });
      await services.setTenantMembership({
        actorUserId: operatorId,
        tenantId,
        userId: memberId,
        role: "member",
        status: "active"
      });
      const { addMember } = await import("@/lib/server/workspaces");
      await addMember(ws.id, memberId, "viewer");

      await expect(resolveRuntimeTenantRequestContext(adminId, ws.id)).resolves.toMatchObject({
        tenantId,
        tenantRole: "tenant_admin",
        workspaceRole: "admin"
      });
      await expect(resolveRuntimeTenantRequestContext(memberId, ws.id)).resolves.toMatchObject({
        tenantId,
        tenantRole: "member",
        workspaceRole: "viewer"
      });
      await expect(resolveMappedTenantWorkspace(ws.id)).resolves.toBe(ws.id);

      await services.setTenantMembership({
        actorUserId: operatorId,
        tenantId,
        userId: memberId,
        role: "member",
        status: "revoked"
      });
      await expect(resolveRuntimeTenantRequestContext(memberId, ws.id)).resolves.toBeNull();
      const revoked = await pg.query(
        "SELECT status, version, revoked_at FROM saas_tenant_memberships WHERE tenant_id = $1 AND user_id = $2",
        [tenantId, memberId]
      );
      expect(revoked.rows[0]).toMatchObject({ status: "revoked" });
      expect(Number(revoked.rows[0]?.version)).toBe(2);
      expect(revoked.rows[0]?.revoked_at).toBeTruthy();

      await services.changeTenantStatus({ actorUserId: operatorId, tenantId, status: "suspended" });
      await expect(resolveRuntimeTenantRequestContext(adminId, ws.id)).resolves.toBeNull();
      await expect(resolveMappedTenantWorkspace(ws.id)).resolves.toBeNull();

      const audit = await pg.query(
        "SELECT action FROM saas_control_plane_audit WHERE tenant_id = $1 ORDER BY occurred_at, action",
        [tenantId]
      );
      const actions = audit.rows.map((row) => String(row.action));
      expect(actions).toEqual(expect.arrayContaining([
        "tenant.created",
        "tenant.status.active",
        "workspace.mapping.pending_review",
        "workspace.mapping.approved",
        "tenant.membership.active",
        "tenant.membership.revoked",
        "tenant.status.suspended"
      ]));
    } finally {
      if (tenantId) {
        await pg.query("DELETE FROM saas_control_plane_audit WHERE tenant_id = $1", [tenantId]);
        await pg.query("DELETE FROM saas_tenant_memberships WHERE tenant_id = $1", [tenantId]);
        await pg.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id = $1", [ws.id]);
        await pg.query("DELETE FROM saas_tenants WHERE id = $1", [tenantId]);
      }
      await pg.query("DELETE FROM saas_platform_operator_grants WHERE user_id = $1", [operatorId]);
    }
  });


  it("W-3.1 live PostgreSQL rolls back Tenant, initial Admin, and audit when audit insertion fails", async () => {
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const services = await import("@/lib/server/tenant-control-plane");
    const suffix = Date.now().toString();
    const operatorId = `w3-audit-failure-operator-${suffix}`;
    const adminId = `w3-audit-failure-admin-${suffix}`;
    const tenantName = `W3 audit rollback ${suffix}`;
    const triggerName = "w3_1_test_fail_tenant_created_audit";
    const functionName = "w3_1_test_fail_tenant_created_audit_fn";

    await pg.query(
      "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $1)",
      [operatorId]
    );

    try {
      await pg.query(`DROP TRIGGER IF EXISTS ${triggerName} ON saas_control_plane_audit`);
      await pg.query(`DROP FUNCTION IF EXISTS ${functionName}()`);
      await pg.query(`CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.action = 'tenant.created' THEN
            RAISE EXCEPTION 'injected audit failure';
          END IF;
          RETURN NEW;
        END;
      $$`);
      await pg.query(
        `CREATE TRIGGER ${triggerName} BEFORE INSERT ON saas_control_plane_audit
         FOR EACH ROW EXECUTE FUNCTION ${functionName}()`
      );

      await expect(services.createTenantWithAdmin({
        actorUserId: operatorId,
        name: tenantName,
        adminUserId: adminId
      })).rejects.toThrow("injected audit failure");

      const tenants = await pg.query(
        "SELECT id FROM saas_tenants WHERE name = $1",
        [tenantName]
      );
      const memberships = await pg.query(
        "SELECT tenant_id FROM saas_tenant_memberships WHERE user_id = $1",
        [adminId]
      );
      const audit = await pg.query(
        "SELECT id FROM saas_control_plane_audit WHERE actor_user_id = $1 AND action = 'tenant.created'",
        [operatorId]
      );
      expect(tenants.rows).toEqual([]);
      expect(memberships.rows).toEqual([]);
      expect(audit.rows).toEqual([]);
    } finally {
      await pg.query(`DROP TRIGGER IF EXISTS ${triggerName} ON saas_control_plane_audit`);
      await pg.query(`DROP FUNCTION IF EXISTS ${functionName}()`);
      await pg.query("DELETE FROM saas_platform_operator_grants WHERE user_id = $1", [operatorId]);
    }
  });

  it("W-3.1 live PostgreSQL denies cross-Tenant cookie/API-key access and separates operator authority", async () => {
    const wsA = await makeWs!("W-3.1 negative authorization Tenant A", {
      userId: "w3-negative-legacy-a",
      role: "admin"
    });
    const wsB = await makeWs!("W-3.1 negative authorization Tenant B", {
      userId: "w3-negative-legacy-b",
      role: "admin"
    });
    const tenantA = "00000000-0000-4000-8000-000000000041";
    const tenantB = "00000000-0000-4000-8000-000000000042";
    const suffix = Date.now().toString();
    const userA = `w3-negative-user-a-${suffix}`;
    const userB = `w3-negative-user-b-${suffix}`;
    let operatorUserId = "";
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const { resolveRuntimeTenantRequestContext } = await import("@/lib/server/tenant-context-store");
    const { resolveMappedTenantWorkspace, publicRouteWorkspace, registerPublicRoute } =
      await import("@/lib/server/workspaces");
    const publicRouteId = `w3-negative-public-${suffix}`;

    try {
      await pg.query(
        "INSERT INTO saas_tenants (id, name, status) VALUES ($1, 'W3 negative Tenant A', 'active'), ($2, 'W3 negative Tenant B', 'active')",
        [tenantA, tenantB]
      );
      await pg.query(
        "INSERT INTO saas_tenant_workspaces (workspace_id, tenant_id, mapping_state, approved_at, approved_by) VALUES ($1, $2, 'approved', now(), 'integration-test'), ($3, $4, 'approved', now(), 'integration-test')",
        [wsA.id, tenantA, wsB.id, tenantB]
      );
      await pg.query(
        "INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'tenant_admin', 'active'), ($3, $4, 'tenant_admin', 'active')",
        [tenantA, userA, tenantB, userB]
      );

      await expect(resolveRuntimeTenantRequestContext(userA, wsA.id)).resolves.toMatchObject({
        tenantId: tenantA,
        tenantRole: "tenant_admin"
      });
      await expect(resolveRuntimeTenantRequestContext(userB, wsB.id)).resolves.toMatchObject({
        tenantId: tenantB,
        tenantRole: "tenant_admin"
      });
      await expect(resolveRuntimeTenantRequestContext(userA, wsB.id)).resolves.toBeNull();
      await expect(resolveRuntimeTenantRequestContext(userB, wsA.id)).resolves.toBeNull();
      await expect(resolveRuntimeTenantRequestContext(userA, "default")).resolves.toBeNull();
      await registerPublicRoute("pay", publicRouteId, wsB.id);
      await expect(publicRouteWorkspace("pay", publicRouteId)).resolves.toBe(wsB.id);

      // Exercise the real cookie guard against PostgreSQL, not a mocked resolver.
      const created = createUser(
        { users: [], sessions: [], fails: [], apiKeys: [], audit: [] },
        `w3negative${suffix.slice(-8)}`,
        "Password12345",
        "admin"
      );
      writeAuthBlock(created.auth);
      operatorUserId = created.user.id;
      await pg.query(
        "INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'tenant_admin', 'active')",
        [tenantA, operatorUserId]
      );
      const cookieA = createSession(readAuthBlock()!, created.user.id, wsA.id);
      const cookieB = createSession(readAuthBlock()!, created.user.id, wsB.id);
      await expect(guardTenantApi(new Request("http://localhost/api/tenant-data", {
        headers: { cookie: `aiws_session=${cookieA}` }
      }))).resolves.toBeNull();
      const cookieDenied = await guardTenantApi(new Request("http://localhost/api/tenant-data", {
        headers: { cookie: `aiws_session=${cookieB}` }
      }));
      expect(cookieDenied?.status).toBe(403);

      // Exercise the real Workspace discovery and switch HTTP handlers against PostgreSQL.
      const { GET: workspaceDiscoveryGet } = await import("@/app/api/workspaces/route");
      const { POST: workspaceSwitchPost } = await import("@/app/api/workspaces/switch/route");
      const discovery = await workspaceDiscoveryGet(new Request("http://localhost/api/workspaces", {
        headers: { cookie: `aiws_session=${cookieA}` }
      }));
      expect(discovery.status).toBe(200);
      const discovered = await discovery.json() as { workspaces: Array<{ id: string }> };
      expect(discovered.workspaces.map((item) => item.id)).toEqual([wsA.id]);
      const switchDenied = await workspaceSwitchPost(new Request("http://localhost/api/workspaces/switch", {
        method: "POST",
        headers: { cookie: `aiws_session=${cookieA}`, "content-type": "application/json" },
        body: JSON.stringify({ workspaceId: wsB.id })
      }));
      expect(switchDenied.status).toBe(403);
      expect(readAuthBlock()?.sessions.find((session) => session.token === cookieA)?.workspaceId).toBe(wsA.id);

      // A correctly authenticated API key still cannot be rebound to another Tenant's Workspace.
      const rawKey = generateApiKey();
      const currentAuth = readAuthBlock()!;
      writeAuthBlock({
        ...currentAuth,
        apiKeys: [{
          id: "w3-negative-cross-tenant-key",
          name: "cross-tenant-negative-test",
          userId: created.user.id,
          keyHash: hashApiKey(rawKey),
          prefix: rawKey.slice(0, 9),
          createdAt: Date.now(),
          enabled: true,
          workspaceId: wsB.id
        }]
      });
      const keyDenied = await guardV1(new Request("http://localhost/api/v1/leads", {
        headers: { "x-api-key": rawKey }
      }), "/api/v1/leads");
      expect(keyDenied).toBeInstanceOf(Response);
      expect((keyDenied as Response).status).toBe(403);
      // The public V1 route wrapper must enforce the same durable Tenant boundary.
      const { GET: v1LeadsGet } = await import("@/app/api/v1/leads/route");
      const v1Denied = await v1LeadsGet(new Request("http://localhost/api/v1/leads", {
        headers: { "x-api-key": rawKey }
      }));
      expect(v1Denied.status).toBe(403);

      // Tenant Admin is not a platform operator; only the separate DB grant changes this.
      const operatorRequest = new Request("http://localhost/api/system/snapshots", {
        headers: { cookie: `aiws_session=${cookieA}` }
      });
      const operatorDenied = await guardPlatformOperatorApi(operatorRequest);
      expect(operatorDenied?.status).toBe(403);
      await pg.query(
        "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $1)",
        [created.user.id]
      );
      await expect(guardPlatformOperatorApi(operatorRequest)).resolves.toBeNull();
      // Revoking this user's Tenant membership must deny the already-issued cookie
      // on its next protected request, without revoking the separate operator grant.
      const controlPlaneServices = await import("@/lib/server/tenant-control-plane");
      await controlPlaneServices.setTenantMembership({
        actorUserId: operatorUserId,
        tenantId: tenantA,
        userId: operatorUserId,
        role: "tenant_admin",
        status: "revoked"
      });
      const revokedCookieDenied = await guardTenantApi(new Request("http://localhost/api/tenant-data", {
        headers: { cookie: `aiws_session=${cookieA}` }
      }));
      expect(revokedCookieDenied?.status).toBe(403);
      await expect(guardPlatformOperatorApi(operatorRequest)).resolves.toBeNull();

      // Suspended membership, pending mapping, and a closed Tenant all deny the next lookup.
      await pg.query(
        "UPDATE saas_tenant_memberships SET status = 'suspended' WHERE tenant_id = $1 AND user_id = $2",
        [tenantB, userB]
      );
      await expect(resolveRuntimeTenantRequestContext(userB, wsB.id)).resolves.toBeNull();
      await pg.query(
        "UPDATE saas_tenant_memberships SET status = 'active' WHERE tenant_id = $1 AND user_id = $2",
        [tenantB, userB]
      );
      await pg.query(
        "UPDATE saas_tenant_workspaces SET mapping_state = 'pending_review', approved_at = NULL, approved_by = NULL WHERE workspace_id = $1",
        [wsB.id]
      );
      await expect(resolveRuntimeTenantRequestContext(userB, wsB.id)).resolves.toBeNull();
      await expect(resolveMappedTenantWorkspace(wsB.id)).resolves.toBeNull();
      await expect(publicRouteWorkspace("pay", publicRouteId)).resolves.toBeNull();

      // Public webhook handler: a pending mapping is rejected before channel lookup.
      const { POST: messengerWebhookPost } = await import("@/app/api/hook/messenger/[workspaceId]/[channelId]/route");
      const webhookDenied = await messengerWebhookPost(new Request(`http://localhost/api/hook/messenger/${wsB.id}/missing-channel`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ event: "message" })
      }), { params: Promise.resolve({ workspaceId: wsB.id, channelId: "missing-channel" }) });
      expect(webhookDenied.status).toBe(404);
      const webhookBody = await webhookDenied.json() as { message?: string };
      expect(webhookBody.message).toContain("Workspace не привязан");

      // Public booking handler: pending and shared-default mappings cannot create data.
      const { POST: bookingPost } = await import("@/app/api/book/[slug]/route");
      const future = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
      const bookingDate = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, "0")}-${String(future.getDate()).padStart(2, "0")}`;
      const eventsBefore = await runWs!(wsB.id, () => api().calendarEvents.list());
      const leadsBefore = await runWs!(wsB.id, () => api().leads.list());
      const bookingDenied = await bookingPost(new Request(`http://localhost/api/book/${wsB.slug}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ date: bookingDate, time: "11:00", name: "Unapproved Tenant booking", contact: "tenant-test@example.com" })
      }), { params: Promise.resolve({ slug: wsB.slug }) });
      expect(bookingDenied.status).toBe(404);
      expect(await runWs!(wsB.id, () => api().calendarEvents.list())).toHaveLength(eventsBefore.length);
      expect(await runWs!(wsB.id, () => api().leads.list())).toHaveLength(leadsBefore.length);
      const defaultBookingDenied = await bookingPost(new Request("http://localhost/api/book/default", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ date: bookingDate, time: "12:00", name: "Default booking", contact: "tenant-test@example.com" })
      }), { params: Promise.resolve({ slug: "default" }) });
      expect(defaultBookingDenied.status).toBe(404);

      await pg.query(
        "UPDATE saas_tenant_workspaces SET mapping_state = 'approved', approved_at = now(), approved_by = 'integration-test' WHERE workspace_id = $1",
        [wsB.id]
      );
      await pg.query("UPDATE saas_tenants SET status = 'closed' WHERE id = $1", [tenantB]);
      await expect(resolveRuntimeTenantRequestContext(userB, wsB.id)).resolves.toBeNull();
      await expect(resolveMappedTenantWorkspace(wsB.id)).resolves.toBeNull();
    } finally {
      // Drain async Workspace snapshot writes before fixture teardown closes the PG pool.
      await flush();
      if (operatorUserId) {
        await pg.query("DELETE FROM saas_platform_operator_grants WHERE user_id = $1", [operatorUserId]);
      }
      await pg.query("DELETE FROM workspace_kv WHERE workspace_id = 'default' AND key = $1", [`aiws-route:pay:${publicRouteId}`]);
      await pg.query("DELETE FROM saas_control_plane_audit WHERE tenant_id IN ($1, $2)", [tenantA, tenantB]);
      await pg.query("DELETE FROM saas_tenant_memberships WHERE tenant_id IN ($1, $2)", [tenantA, tenantB]);
      await pg.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id IN ($1, $2)", [wsA.id, wsB.id]);
      await pg.query("DELETE FROM saas_tenants WHERE id IN ($1, $2)", [tenantA, tenantB]);
      await pg.query("DELETE FROM workspaces WHERE id IN ($1, $2)", [wsA.id, wsB.id]);
    }
  });


  it("W-3.1 live PostgreSQL rolls back lifecycle, mapping, approval, and membership mutations when their audit INSERT fails", async () => {
    const ws = await makeWs!("W3-1 audit rollback matrix", { userId: "w3-audit-matrix-legacy", role: "admin" });
    const wsToRegister = await makeWs!("W3-1 audit rollback mapping registration", { userId: "w3-audit-matrix-registration-legacy", role: "admin" });
    const suffix = Date.now().toString();
    const operatorId = `w3-audit-matrix-operator-${suffix}`;
    const tenantId = `00000000-0000-4000-8000-${suffix.slice(-12)}`;
    const adminId = `w3-audit-matrix-admin-${suffix}`;
    const memberId = `w3-audit-matrix-member-${suffix}`;
    const triggerName = "w3_1_test_fail_mutation_audit";
    const functionName = "w3_1_test_fail_mutation_audit_fn";
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const services = await import("@/lib/server/tenant-control-plane");

    try {
      await pg.query(
        "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $1)",
        [operatorId]
      );
      await pg.query("INSERT INTO saas_tenants (id, name, status) VALUES ($1, $2, 'active')", [tenantId, `W3 audit matrix ${suffix}`]);
      await pg.query(
        "INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'tenant_admin', 'active'), ($1, $3, 'member', 'active')",
        [tenantId, adminId, memberId]
      );
      await pg.query(
        "INSERT INTO saas_tenant_workspaces (workspace_id, tenant_id, mapping_state) VALUES ($1, $2, 'pending_review')",
        [ws.id, tenantId]
      );
      await pg.query(`DROP TRIGGER IF EXISTS ${triggerName} ON saas_control_plane_audit`);
      await pg.query(`DROP FUNCTION IF EXISTS ${functionName}()`);
      await pg.query(`CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.action IN (
            'tenant.status.suspended',
            'workspace.mapping.pending_review',
            'workspace.mapping.approved',
            'tenant.membership.revoked'
          ) THEN
            RAISE EXCEPTION 'injected mutation audit failure: %', NEW.action;
          END IF;
          RETURN NEW;
        END;
      $$`);
      await pg.query(
        `CREATE TRIGGER ${triggerName} BEFORE INSERT ON saas_control_plane_audit
         FOR EACH ROW EXECUTE FUNCTION ${functionName}()`
      );

      await expect(services.changeTenantStatus({ actorUserId: operatorId, tenantId, status: "suspended" }))
        .rejects.toThrow("injected mutation audit failure");
      const tenantAfter = await pg.query("SELECT status FROM saas_tenants WHERE id = $1", [tenantId]);
      expect(tenantAfter.rows[0]?.status).toBe("active");

      await expect(services.registerWorkspaceMapping({
        actorUserId: operatorId, tenantId, workspaceId: wsToRegister.id
      })).rejects.toThrow("injected mutation audit failure");
      const insertedMapping = await pg.query(
        "SELECT workspace_id FROM saas_tenant_workspaces WHERE workspace_id = $1", [wsToRegister.id]
      );
      expect(insertedMapping.rows).toEqual([]);

      await expect(services.approveWorkspaceMapping({
        actorUserId: operatorId, tenantId, workspaceId: ws.id, approvalReference: "W3-audit-matrix-test"
      })).rejects.toThrow("injected mutation audit failure");
      const mappingAfter = await pg.query(
        "SELECT mapping_state, approved_at, approved_by FROM saas_tenant_workspaces WHERE workspace_id = $1", [ws.id]
      );
      expect(mappingAfter.rows[0]).toMatchObject({ mapping_state: "pending_review", approved_at: null, approved_by: null });

      await expect(services.setTenantMembership({
        actorUserId: operatorId, tenantId, userId: memberId, role: "member", status: "revoked"
      })).rejects.toThrow("injected mutation audit failure");
      const membershipAfter = await pg.query(
        "SELECT status, version, revoked_at FROM saas_tenant_memberships WHERE tenant_id = $1 AND user_id = $2",
        [tenantId, memberId]
      );
      expect(membershipAfter.rows[0]?.status).toBe("active");
      expect(Number(membershipAfter.rows[0]?.version)).toBe(1);
      expect(membershipAfter.rows[0]?.revoked_at).toBeNull();
    } finally {
      await pg.query(`DROP TRIGGER IF EXISTS ${triggerName} ON saas_control_plane_audit`);
      await pg.query(`DROP FUNCTION IF EXISTS ${functionName}()`);
      await pg.query("DELETE FROM saas_control_plane_audit WHERE tenant_id = $1", [tenantId]);
      await pg.query("DELETE FROM saas_tenant_memberships WHERE tenant_id = $1", [tenantId]);
      await pg.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id = $1", [ws.id]);
      await pg.query("DELETE FROM saas_tenants WHERE id = $1", [tenantId]);
      await pg.query("DELETE FROM saas_platform_operator_grants WHERE user_id = $1", [operatorId]);
      await pg.query("DELETE FROM workspaces WHERE id IN ($1, $2)", [ws.id, wsToRegister.id]);
    }
  });


  it("recovers durable import rows across the CRM snapshot crash window without duplicate Leads", async () => {
    const suffix = randomUUID();
    const tenantId = randomUUID();
    const jobId = randomUUID();
    const ws = await makeWs!("Import recovery crash window", { userId: `import-recovery-${suffix}`, role: "admin" });
    const pg = store.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const sourceRows = [
      { name: "Crash after snapshot", channel: "site" },
      { name: "Crash before snapshot", channel: "site" }
    ];
    const sourceDigest = createHash("sha256").update(JSON.stringify(sourceRows)).digest("hex");
    const rowDigests = sourceRows.map(row => createHash("sha256").update(JSON.stringify(row)).digest("hex"));
    const leadIds = sourceRows.map((_, index) =>
      "imp-" + createHash("sha256").update(`${jobId}:${index}`).digest("hex").slice(0, 32)
    );

    try {
      await pg.query("INSERT INTO saas_tenants(id,name,status) VALUES($1,$2,'active')", [tenantId, `Import recovery ${suffix}`]);
      await pg.query(
        "INSERT INTO saas_tenant_workspaces(workspace_id,tenant_id,mapping_state,approved_at,approved_by) VALUES($1,$2,'approved',now(),'integration-test')",
        [ws.id, tenantId]
      );
      await pg.query(
        "INSERT INTO saas_import_jobs(id,tenant_id,source_format,target_workspace_id,status,row_count,mapping,source_digest,created_by) VALUES($1,$2,'json',$3,'running',2,'[]'::jsonb,$4,$5)",
        [jobId, tenantId, ws.id, sourceDigest, `import-recovery-${suffix}`]
      );
      await pg.query(
        "INSERT INTO saas_import_job_rows(tenant_id,import_job_id,row_number,source_row_digest,status,lead_id) VALUES($1,$2,1,$3,'processing',$4),($1,$2,2,$5,'processing',$6)",
        [tenantId, jobId, rowDigests[0], leadIds[0], rowDigests[1], leadIds[1]]
      );

      // Simulate process loss after CRM snapshot flush but before row outcome becomes "created".
      await runWs!(ws.id, async () => {
        await api().leads.create({
          id: leadIds[0], name: "Crash after snapshot", channel: "site",
          stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: null, events: []
        });
      });
      await flush();

      const persistedLead = await runWs!(ws.id, () => api().leads.get(leadIds[0]));
      expect(persistedLead).toMatchObject({ id: leadIds[0], name: "Crash after snapshot" });
      const beforeRecovery = await pg.query(
        "SELECT row_number,status,lead_id FROM saas_import_job_rows WHERE tenant_id=$1 AND import_job_id=$2 ORDER BY row_number",
        [tenantId, jobId]
      );
      expect(beforeRecovery.rows.map(row => row.status)).toEqual(["processing", "processing"]);

      // A new executor can acquire the job lock only after the previous session is gone.
      // Its recovery transition marks interrupted reservations failed, then provenance
      // distinguishes the flushed Lead from the row whose Lead was never written.
      await pg.query(
        "UPDATE saas_import_job_rows SET status='failed',error_code='execution_interrupted',completed_at=NULL WHERE tenant_id=$1 AND import_job_id=$2 AND status='processing'",
        [tenantId, jobId]
      );
      const recovered = beforeRecovery.rows.map((row, index) => resolveImportRowRecovery({
        storedStatus: "failed",
        storedSourceRowDigest: rowDigests[index],
        incomingSourceRowDigest: rowDigests[index],
        leadExists: index === 0,
        reservedLeadIdMatches: String(row.lead_id) === leadIds[index]
      }));
      expect(recovered).toEqual(["reconcile_created", "retry"]);

      await pg.query(
        "UPDATE saas_import_job_rows SET status='created',error_code=NULL,completed_at=now() WHERE tenant_id=$1 AND import_job_id=$2 AND row_number=1 AND status='failed' AND lead_id=$3",
        [tenantId, jobId, leadIds[0]]
      );
      await pg.query(
        "UPDATE saas_import_job_rows SET status='processing',attempt_count=attempt_count+1,error_code=NULL,completed_at=NULL WHERE tenant_id=$1 AND import_job_id=$2 AND row_number=2 AND status='failed'",
        [tenantId, jobId]
      );

      const afterRecovery = await pg.query(
        "SELECT row_number,status,lead_id,attempt_count FROM saas_import_job_rows WHERE tenant_id=$1 AND import_job_id=$2 ORDER BY row_number",
        [tenantId, jobId]
      );
      expect(afterRecovery.rows).toMatchObject([
        { row_number: 1, status: "created", lead_id: leadIds[0] },
        { row_number: 2, status: "processing", lead_id: leadIds[1], attempt_count: 2 }
      ]);
      const leadsAfterRecovery = await runWs!(ws.id, () => api().leads.list());
      expect(leadsAfterRecovery.filter(lead => lead.id === leadIds[0])).toHaveLength(1);
    } finally {
      // Snapshot drain failure must not prevent relational fixture cleanup.
      try {
        await flush();
      } finally {
        await pg.query("DELETE FROM saas_import_job_rows WHERE tenant_id=$1 AND import_job_id=$2", [tenantId, jobId]);
        await pg.query("DELETE FROM saas_import_jobs WHERE tenant_id=$1 AND id=$2", [tenantId, jobId]);
        await pg.query("DELETE FROM saas_tenant_workspaces WHERE tenant_id=$1 AND workspace_id=$2", [tenantId, ws.id]);
        await pg.query("DELETE FROM saas_tenants WHERE id=$1", [tenantId]);
        await pg.query("DELETE FROM workspace_kv WHERE workspace_id=$1", [ws.id]);
        await pg.query("DELETE FROM workspaces WHERE id=$1", [ws.id]);
      }
    }
  });


  it("executes CRM import through the HTTP route: contention, snapshot crash recovery, and completed replay", async () => {
    const suffix = randomUUID();
    const tenantId = randomUUID();
    const ws = await makeWs!("Runtime import route " + suffix, { userId: "runtime-import-" + suffix, role: "admin" });
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
      connect(): Promise<{ query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>; release(error?: Error | boolean): void }>;
    };
    const previousAuth = readAuthBlock();
    const created = createUser(
      { users: [], sessions: [], fails: [], apiKeys: [], audit: [] },
      "runtimeimport" + suffix.slice(-8),
      "Password12345",
      "admin"
    );
    writeAuthBlock(created.auth);
    const cookie = createSession(readAuthBlock()!, created.user.id, ws.id);
    const { POST: productBlockPost } = await import("@/app/api/saas/product-blocks/[block]/route");
    const request = (body: Record<string, unknown>) => productBlockPost(new Request("http://localhost/api/saas/product-blocks/onboarding", {
      method: "POST",
      headers: { cookie: "aiws_session=" + cookie, "content-type": "application/json" },
      body: JSON.stringify(body)
    }), { params: Promise.resolve({ block: "onboarding" }) });
    const records = [{
      name: "Runtime crash-window lead " + suffix,
      channel: "site",
      stageId: "new",
      funnelId: "fn-sales",
      agentId: "ag-sales"
    }];
    const digest = createHash("sha256").update(JSON.stringify(records)).digest("hex");
    const triggerName = "runtime_import_fail_created_" + suffix.replace(/-/g, "").slice(0, 12);
    const functionName = triggerName + "_fn";
    let jobId: string | null = null;
    let owner: Awaited<ReturnType<typeof pg.connect>> | null = null;
    let ownerUnlocked = false;

    try {
      await pg.query("INSERT INTO saas_tenants(id,name,status) VALUES($1,$2,'active')", [tenantId, "Runtime import " + suffix]);
      await pg.query(
        "INSERT INTO saas_tenant_workspaces(workspace_id,tenant_id,mapping_state,approved_at,approved_by) VALUES($1,$2,'approved',now(),'integration-test')",
        [ws.id, tenantId]
      );
      await pg.query(
        "INSERT INTO saas_tenant_memberships(tenant_id,user_id,role,status) VALUES($1,$2,'tenant_admin','active')",
        [tenantId, created.user.id]
      );

      const createdJob = await request({
        action: "create_import",
        sourceFormat: "json",
        targetWorkspaceId: ws.id,
        rows: records.length,
        sourceDigest: digest,
        mappings: [
          { sourceField: "name", targetField: "name", required: true },
          { sourceField: "channel", targetField: "channel", required: true },
          { sourceField: "stageId", targetField: "stageId", required: true },
          { sourceField: "funnelId", targetField: "funnelId", required: true },
          { sourceField: "agentId", targetField: "agentId", required: true }
        ]
      });
      expect(createdJob.status).toBe(201);
      jobId = String((await createdJob.json() as { id: string }).id);

      // Real HTTP handler must reject while another PostgreSQL session owns this job lock.
      owner = await pg.connect();
      const lockKey = "saas-import:" + tenantId + ":" + jobId;
      const lockResult = await owner.query("SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS acquired", [lockKey]);
      expect(lockResult.rows[0]?.acquired).toBe(true);
      const contested = await request({ action: "execute_import", importJobId: jobId, records });
      expect(contested.status).toBe(409);
      const unlocked = await owner.query("SELECT pg_advisory_unlock(hashtextextended($1, 0)) AS unlocked", [lockKey]);
      expect(unlocked.rows[0]?.unlocked).toBe(true);
      ownerUnlocked = true;
      owner.release();
      owner = null;

      // Inject a PostgreSQL failure only for the first processing -> created outcome.
      // The CRM Lead and its snapshot are written before that outcome update.
      await pg.query(`CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $runtime$
        BEGIN
          IF OLD.status='processing' AND NEW.status='created' THEN
            RAISE EXCEPTION 'injected import outcome failure';
          END IF;
          RETURN NEW;
        END;
      $runtimeimport { mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Api } from "@/lib/api/types";
import type { ServerStore } from "@/lib/server/store";
import type { createWorkspace } from "@/lib/server/workspaces";
import type { runWithWorkspace } from "@/lib/server/workspaces/context";
import { createSession, createUser, guardPlatformOperatorApi, guardTenantApi } from "@/lib/server/auth";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";
import { generateApiKey, guardV1, hashApiKey } from "@/lib/server/api-keys";
import { resolveImportRowRecovery } from "@/lib/server/saas/product-blocks-contract";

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
 *  4. Реальная персистентность (дефекты smoke-теста Промпта 3.2, Этап 3) — сущности
 *     (воркспейс, AI-сотрудник, статья БЗ с «тарифов», лид, задача, счёт, default-профиль)
 *     переживают имитацию перезапуска Node.js: пул закрывается, синглтоны процесса
 *     сбрасываются, состояние читается из PostgreSQL заново; поиск «тарифы» находит статью;
 *     payTokenOf (registerPublicRoute → workspace_kv default) не отклоняется FK.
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
if (process.env.AIWS_PG_LIVE_REQUIRED === "1" && !pgReady) {
  throw new Error("AIWS_PG_LIVE_REQUIRED=1, but the PostgreSQL test database is unavailable");
}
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

  it("adds positive Tenant and membership generation epochs to the control-plane schema", async () => {
    const pg = store.driver as unknown as { query(s: string): Promise<{ rows: { table_name: string; column_name: string; column_default: string | null }[] }> };
    const result = await pg.query(
      `SELECT table_name, column_name, column_default
         FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND ((table_name = 'saas_tenants' AND column_name = 'generation_epoch')
            OR (table_name = 'saas_tenant_memberships' AND column_name = 'scope_generation_epoch'))`
    );
    expect(result.rows.map((row) => row.table_name + "." + row.column_name).sort()).toEqual([
      "saas_tenant_memberships.scope_generation_epoch",
      "saas_tenants.generation_epoch"
    ]);
    expect(result.rows.every((row) => row.column_default !== null)).toBe(true);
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

  it("4. реальная персистентность (имитация перезапуска процесса): сущности читаются из PostgreSQL, поиск и billing работают", async () => {
    const ws = await makeWs!("Персист Прод", { userId: "user-p", role: "admin" });

    // Default-контекст (режим совместимости): раньше записи без строки default в workspaces
    // отклонялись FK и молча терялись (дефект smoke-теста №1).
    await api().companyProfile.update({ name: "Дефолт Персист", about: "описание default", audience: "" });

    // Данные арендатора: AI-сотрудник, статья БЗ со словом «тарифов» (документ с вложением),
    // лид в CRM на новом этапе, задача, счёт.
    await runWs!(ws.id, async () => {
      await api().agents.create({
        id: "AG-9001",
        name: "Менеджер Анна Персист",
        role: "support",
        status: "idle",
        monogram: "МА",
        summary: "Проверка персистентности",
        instruction: "Отвечать вежливо",
        funnelId: "fn-sales",
        channels: ["site"],
        knowledge: ["тарифы компании"],
        knowledgeScope: "selected",
        knowledgeSourceIds: ["ks-1"],
        funnel: [],
        approvals: [{ action: "Скидка больше 10%", mode: "approve", note: "" }]
      });
      await api().documents.create({
        id: "DOC-9001",
        type: "offer",
        number: "КП-9001",
        client: "ООО Тарифов",
        status: "pending",
        approver: "admin",
        amount: 9500,
        attachment: {
          name: "kb-article-tarify.txt",
          size: 40,
          mime: "text/plain",
          data: Buffer.from("Статья базы знаний об изменении тарифов", "utf8").toString("base64")
        }
      });
      await api().leads.create({
        id: "LD-9003",
        name: "Лид Персист",
        channel: "site",
        stageId: "qualified",
        funnelId: "fn-sales",
        agentId: "ag-sales",
        value: 2500,
        events: [],
        phone: "+7 900 000-00-00"
      });
      await api().tasks.create({ id: "TSK-9001", title: "Подготовить КП по тарифу Бизнес", done: false, priority: "med" });
      await api().invoices.create({ id: "inv-9001", number: "INV-9001", amountRub: 9500, purpose: "персистентность", status: "sent", createdAt: "2026-12-10 10:00", history: [] });
    });

    await flush();
    // Перестройка поискового индекса — debounce 150 мс после записи снимка.
    await new Promise((resolve) => setTimeout(resolve, 400));
    await flush(); // flush бросает ошибку, если какие-то записи не сохранились (ошибки не глотаются)

    // --- имитация перезапуска Node.js: пул закрывается, синглтоны процесса сбрасываются.
    await (store.driver as unknown as { close(): Promise<void> }).close();
    const g = globalThis as unknown as { __aiwsServerStore?: unknown; __aiwsPgDriver?: unknown; __aiwsSearchTimer?: Map<string, NodeJS.Timeout>; __aiwsSearchPending?: Map<string, string> };
    for (const t of g.__aiwsSearchTimer?.values() ?? []) clearTimeout(t);
    delete g.__aiwsServerStore;
    delete g.__aiwsPgDriver;
    delete g.__aiwsSearchTimer;
    delete g.__aiwsSearchPending;

    // Новый «процесс»: свежие стор и драйвер, состояние целиком загружается из PostgreSQL.
    const fresh = (await import("@/lib/server/store")).getServerStore();
    await (fresh.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    // Переключаем общую фикстуру на новый store: последующие тесты и flush()
    // не должны обращаться к уже закрытому пулу предыдущего «процесса».
    store = fresh;
    const api2 = (): Api => store.api;

    // Default-контекст: профиль компании пережил перезапуск.
    await expect(api2().companyProfile.get()).resolves.toMatchObject({ name: "Дефолт Персист" });

    await runWs!(ws.id, async () => {
      // Все сущности арендатора читаются из PostgreSQL.
      await expect(api2().agents.get("AG-9001")).resolves.toMatchObject({ name: "Менеджер Анна Персист" });
      const doc = await api2().documents.get("DOC-9001");
      expect(doc?.attachment?.name).toBe("kb-article-tarify.txt");
      await expect(api2().leads.get("LD-9003")).resolves.toMatchObject({ name: "Лид Персист", stageId: "qualified" });
      await expect(api2().tasks.get("TSK-9001")).resolves.toMatchObject({ title: "Подготовить КП по тарифу Бизнес" });
      const invoices = await api2().invoices.list();
      expect(invoices.map((i) => i.id)).toContain("inv-9001");

      // Public resource access is intentionally gated by an approved, active Tenant mapping.
      // Seed only this isolated integration-test fixture; no runtime or production mapping is created.
      const pg = fresh.driver as unknown as { query(s: string, v?: unknown[]): Promise<unknown> };
      const testTenantId = "00000000-0000-4000-8000-000000000031";
      await pg.query(
        "INSERT INTO saas_tenants (id, name, status) VALUES ($1, $2, 'active') ON CONFLICT (id) DO NOTHING",
        [testTenantId, "Public route integration test"]
      );
      await pg.query(
        "INSERT INTO saas_tenant_workspaces (workspace_id, tenant_id, mapping_state, approved_at, approved_by) VALUES ($1, $2, 'approved', now(), $3) ON CONFLICT (workspace_id) DO UPDATE SET tenant_id = EXCLUDED.tenant_id, mapping_state = 'approved', approved_at = now(), approved_by = EXCLUDED.approved_by",
        [ws.id, testTenantId, "integration-test"]
      );

      // Defect #2: payTokenOf writes its route mapping to the global default namespace,
      // but resolution must return only the Workspace with an approved active Tenant mapping.
      const { payTokenOf } = await import("@/lib/server/billing");
      const token = await payTokenOf("inv-9001");
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      const { publicRouteWorkspace } = await import("@/lib/server/workspaces");
      await expect(publicRouteWorkspace("pay", token!)).resolves.toBe(ws.id);

      // Do not leak the explicit approved test mapping into the following no-auto-assignment test.
      await pg.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id = $1 AND tenant_id = $2", [ws.id, testTenantId]);
      await pg.query("DELETE FROM saas_tenants WHERE id = $1", [testTenantId]);
    });

    // Дефект №3: поиск «тарифы» находит статью («тарифов») из search_docs PostgreSQL —
    // строго в рамках активного workspace.
    const hits = (await runWs!(ws.id, () => fresh.driverSearch()!.query("тарифы", { limit: 50 }))) as { refId: string }[];
    expect(hits.some((h) => h.refId === "DOC-9001")).toBe(true);
    const pg = fresh.driver as unknown as { query(s: string, v?: unknown[]): Promise<{ rows: { workspace_id: string }[] }> };
    const rows = await pg.query("SELECT workspace_id FROM search_docs WHERE ref_id = 'DOC-9001'");
    expect(rows.rows[0]?.workspace_id).toBe(ws.id);
    await (fresh.driver as unknown as { flush(): Promise<void> }).flush();
  });

  it("5. W-3.1 additive Tenant control-plane schema exists without auto-assigning legacy Workspaces", async () => {
    // Earlier reliability tests may close and replace the singleton's PostgreSQL pool.
    // Resolve the active store at assertion time rather than reusing the beforeAll handle.
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const tables = await pg.query(
      "SELECT to_regclass('public.saas_tenants') AS tenants, " +
      "to_regclass('public.saas_tenant_workspaces') AS tenant_workspaces, " +
      "to_regclass('public.saas_tenant_memberships') AS memberships, " +
      "to_regclass('public.saas_platform_operator_grants') AS operators, " +
      "to_regclass('public.saas_control_plane_audit') AS audit"
    );
    expect(tables.rows[0]).toMatchObject({
      tenants: "saas_tenants",
      tenant_workspaces: "saas_tenant_workspaces",
      memberships: "saas_tenant_memberships",
      operators: "saas_platform_operator_grants",
      audit: "saas_control_plane_audit"
    });
    const assignments = await pg.query("SELECT workspace_id FROM saas_tenant_workspaces");
    expect(assignments.rows).toEqual([]);
  });

  it("6. control-plane transaction commits all statements and rolls back on failure", async () => {
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    const pg = activeStore.driver as unknown as {
      transaction<T>(work: (client: { query(sql: string, values?: unknown[]): Promise<unknown> }) => Promise<T>): Promise<T>;
      query(sql: string, values?: unknown[]): Promise<{ rows: { value: string }[] }>;
    };
    const committedKey = `w3-1-transaction-commit-${Date.now()}`;
    const rolledBackKey = `w3-1-transaction-rollback-${Date.now()}`;

    await pg.transaction(async (client) => {
      await client.query(
        "INSERT INTO pg_schema_meta (key, value) VALUES ($1, 'committed')",
        [committedKey]
      );
    });
    await expect(pg.query("SELECT value FROM pg_schema_meta WHERE key = $1", [committedKey]))
      .resolves.toMatchObject({ rows: [{ value: "committed" }] });

    await expect(pg.transaction(async (client) => {
      await client.query(
        "INSERT INTO pg_schema_meta (key, value) VALUES ($1, 'must-rollback')",
        [rolledBackKey]
      );
      throw new Error("intentional rollback probe");
    })).rejects.toThrow("intentional rollback probe");

    await expect(pg.query("SELECT value FROM pg_schema_meta WHERE key = $1", [rolledBackKey]))
      .resolves.toMatchObject({ rows: [] });

    await pg.query("DELETE FROM pg_schema_meta WHERE key IN ($1, $2)", [committedKey, rolledBackKey]);
  });

  it("W-3.1 live PostgreSQL Tenant resolver and Workspace discovery enforce mapping, lifecycle, and membership", async () => {
    const ws = await makeWs!("W-3.1 Tenant Admin discovery", { userId: "legacy-workspace-owner", role: "admin" });
    const tenantId = "00000000-0000-4000-8000-000000000031";
    const adminId = "w3-live-tenant-admin";
    const memberId = "w3-live-tenant-member";
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };

    await pg.query(
      "INSERT INTO saas_tenants (id, name, status) VALUES ($1, $2, 'active') ON CONFLICT (id) DO UPDATE SET status = 'active'",
      [tenantId, "W-3.1 live resolver integration"]
    );
    await pg.query(
      "INSERT INTO saas_tenant_workspaces (workspace_id, tenant_id, mapping_state, approved_at, approved_by) VALUES ($1, $2, 'approved', now(), $3) ON CONFLICT (workspace_id) DO UPDATE SET tenant_id = EXCLUDED.tenant_id, mapping_state = 'approved', approved_at = now(), approved_by = EXCLUDED.approved_by",
      [ws.id, tenantId, "integration-test"]
    );
    await pg.query(
      "INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'tenant_admin', 'active'), ($1, $3, 'member', 'active') ON CONFLICT (tenant_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = 'active'",
      [tenantId, adminId, memberId]
    );
    const { addMember } = await import("@/lib/server/workspaces");
    await addMember(ws.id, memberId, "viewer");

    const { listRuntimeTenantWorkspaces, resolveRuntimeTenantRequestContext } =
      await import("@/lib/server/tenant-context-store");
    const { resolveMappedTenantWorkspace } = await import("@/lib/server/workspaces");

    await expect(resolveMappedTenantWorkspace("default")).resolves.toBeNull();
    await expect(resolveMappedTenantWorkspace(ws.id)).resolves.toBe(ws.id);

    // Tenant Admin has no legacy Workspace membership but sees every approved mapped Workspace.
    await expect(listRuntimeTenantWorkspaces(adminId)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: ws.id })])
    );
    await expect(resolveRuntimeTenantRequestContext(adminId, ws.id)).resolves.toMatchObject({
      userId: adminId,
      tenantId,
      workspaceId: ws.id,
      tenantRole: "tenant_admin",
      workspaceRole: "admin"
    });

    // An ordinary Tenant member must also have Workspace membership; role comes from that row.
    await expect(resolveRuntimeTenantRequestContext(memberId, ws.id)).resolves.toMatchObject({
      tenantRole: "member",
      workspaceRole: "viewer"
    });
    await expect(listRuntimeTenantWorkspaces(memberId)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: ws.id })])
    );

    // Revocation and Tenant suspension take effect on the next resolver call.
    await pg.query(
      "UPDATE saas_tenant_memberships SET status = 'revoked', revoked_at = now() WHERE tenant_id = $1 AND user_id = $2",
      [tenantId, memberId]
    );
    await expect(resolveRuntimeTenantRequestContext(memberId, ws.id)).resolves.toBeNull();
    await pg.query("UPDATE saas_tenants SET status = 'suspended' WHERE id = $1", [tenantId]);
    await expect(resolveRuntimeTenantRequestContext(adminId, ws.id)).resolves.toBeNull();
    await expect(listRuntimeTenantWorkspaces(adminId)).resolves.toEqual([]);
    await expect(resolveMappedTenantWorkspace(ws.id)).resolves.toBeNull();

    await pg.query("DELETE FROM saas_tenant_memberships WHERE tenant_id = $1", [tenantId]);
    await pg.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id = $1", [ws.id]);
    await pg.query("DELETE FROM saas_tenants WHERE id = $1", [tenantId]);
  });


  it("W-3.1 live control-plane services commit lifecycle, mapping, membership, and audit atomically", async () => {
    const ws = await makeWs!("W-3.1 control-plane service integration", {
      userId: "legacy-control-plane-owner",
      role: "admin"
    });
    const suffix = Date.now().toString();
    const operatorId = `w3-live-operator-${suffix}`;
    const adminId = `w3-live-admin-${suffix}`;
    const memberId = `w3-live-member-${suffix}`;
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const services = await import("@/lib/server/tenant-control-plane");
    const { resolveRuntimeTenantRequestContext } = await import("@/lib/server/tenant-context-store");
    const { resolveMappedTenantWorkspace } = await import("@/lib/server/workspaces");
    let tenantId = "";

    try {
      await pg.query(
        "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $1)",
        [operatorId]
      );

      const created = await services.createTenantWithAdmin({
        actorUserId: operatorId,
        name: "W-3.1 live service integration",
        adminUserId: adminId
      });
      tenantId = created.tenantId;

      const pending = await pg.query("SELECT status FROM saas_tenants WHERE id = $1", [tenantId]);
      expect(pending.rows[0]?.status).toBe("pending");
      await expect(resolveRuntimeTenantRequestContext(adminId, ws.id)).resolves.toBeNull();

      await services.changeTenantStatus({ actorUserId: operatorId, tenantId, status: "active" });
      await services.registerWorkspaceMapping({
        actorUserId: operatorId,
        tenantId,
        workspaceId: ws.id
      });
      const mapping = await pg.query(
        "SELECT mapping_state FROM saas_tenant_workspaces WHERE workspace_id = $1",
        [ws.id]
      );
      expect(mapping.rows[0]?.mapping_state).toBe("pending_review");
      await expect(resolveMappedTenantWorkspace(ws.id)).resolves.toBeNull();

      await services.approveWorkspaceMapping({
        actorUserId: operatorId,
        tenantId,
        workspaceId: ws.id,
        approvalReference: "W3-1-live-integration-owner-fixture"
      });
      await services.setTenantMembership({
        actorUserId: operatorId,
        tenantId,
        userId: memberId,
        role: "member",
        status: "active"
      });
      const { addMember } = await import("@/lib/server/workspaces");
      await addMember(ws.id, memberId, "viewer");

      await expect(resolveRuntimeTenantRequestContext(adminId, ws.id)).resolves.toMatchObject({
        tenantId,
        tenantRole: "tenant_admin",
        workspaceRole: "admin"
      });
      await expect(resolveRuntimeTenantRequestContext(memberId, ws.id)).resolves.toMatchObject({
        tenantId,
        tenantRole: "member",
        workspaceRole: "viewer"
      });
      await expect(resolveMappedTenantWorkspace(ws.id)).resolves.toBe(ws.id);

      await services.setTenantMembership({
        actorUserId: operatorId,
        tenantId,
        userId: memberId,
        role: "member",
        status: "revoked"
      });
      await expect(resolveRuntimeTenantRequestContext(memberId, ws.id)).resolves.toBeNull();
      const revoked = await pg.query(
        "SELECT status, version, revoked_at FROM saas_tenant_memberships WHERE tenant_id = $1 AND user_id = $2",
        [tenantId, memberId]
      );
      expect(revoked.rows[0]).toMatchObject({ status: "revoked" });
      expect(Number(revoked.rows[0]?.version)).toBe(2);
      expect(revoked.rows[0]?.revoked_at).toBeTruthy();

      await services.changeTenantStatus({ actorUserId: operatorId, tenantId, status: "suspended" });
      await expect(resolveRuntimeTenantRequestContext(adminId, ws.id)).resolves.toBeNull();
      await expect(resolveMappedTenantWorkspace(ws.id)).resolves.toBeNull();

      const audit = await pg.query(
        "SELECT action FROM saas_control_plane_audit WHERE tenant_id = $1 ORDER BY occurred_at, action",
        [tenantId]
      );
      const actions = audit.rows.map((row) => String(row.action));
      expect(actions).toEqual(expect.arrayContaining([
        "tenant.created",
        "tenant.status.active",
        "workspace.mapping.pending_review",
        "workspace.mapping.approved",
        "tenant.membership.active",
        "tenant.membership.revoked",
        "tenant.status.suspended"
      ]));
    } finally {
      if (tenantId) {
        await pg.query("DELETE FROM saas_control_plane_audit WHERE tenant_id = $1", [tenantId]);
        await pg.query("DELETE FROM saas_tenant_memberships WHERE tenant_id = $1", [tenantId]);
        await pg.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id = $1", [ws.id]);
        await pg.query("DELETE FROM saas_tenants WHERE id = $1", [tenantId]);
      }
      await pg.query("DELETE FROM saas_platform_operator_grants WHERE user_id = $1", [operatorId]);
    }
  });


  it("W-3.1 live PostgreSQL rolls back Tenant, initial Admin, and audit when audit insertion fails", async () => {
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const services = await import("@/lib/server/tenant-control-plane");
    const suffix = Date.now().toString();
    const operatorId = `w3-audit-failure-operator-${suffix}`;
    const adminId = `w3-audit-failure-admin-${suffix}`;
    const tenantName = `W3 audit rollback ${suffix}`;
    const triggerName = "w3_1_test_fail_tenant_created_audit";
    const functionName = "w3_1_test_fail_tenant_created_audit_fn";

    await pg.query(
      "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $1)",
      [operatorId]
    );

    try {
      await pg.query(`DROP TRIGGER IF EXISTS ${triggerName} ON saas_control_plane_audit`);
      await pg.query(`DROP FUNCTION IF EXISTS ${functionName}()`);
      await pg.query(`CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.action = 'tenant.created' THEN
            RAISE EXCEPTION 'injected audit failure';
          END IF;
          RETURN NEW;
        END;
      $$`);
      await pg.query(
        `CREATE TRIGGER ${triggerName} BEFORE INSERT ON saas_control_plane_audit
         FOR EACH ROW EXECUTE FUNCTION ${functionName}()`
      );

      await expect(services.createTenantWithAdmin({
        actorUserId: operatorId,
        name: tenantName,
        adminUserId: adminId
      })).rejects.toThrow("injected audit failure");

      const tenants = await pg.query(
        "SELECT id FROM saas_tenants WHERE name = $1",
        [tenantName]
      );
      const memberships = await pg.query(
        "SELECT tenant_id FROM saas_tenant_memberships WHERE user_id = $1",
        [adminId]
      );
      const audit = await pg.query(
        "SELECT id FROM saas_control_plane_audit WHERE actor_user_id = $1 AND action = 'tenant.created'",
        [operatorId]
      );
      expect(tenants.rows).toEqual([]);
      expect(memberships.rows).toEqual([]);
      expect(audit.rows).toEqual([]);
    } finally {
      await pg.query(`DROP TRIGGER IF EXISTS ${triggerName} ON saas_control_plane_audit`);
      await pg.query(`DROP FUNCTION IF EXISTS ${functionName}()`);
      await pg.query("DELETE FROM saas_platform_operator_grants WHERE user_id = $1", [operatorId]);
    }
  });

  it("W-3.1 live PostgreSQL denies cross-Tenant cookie/API-key access and separates operator authority", async () => {
    const wsA = await makeWs!("W-3.1 negative authorization Tenant A", {
      userId: "w3-negative-legacy-a",
      role: "admin"
    });
    const wsB = await makeWs!("W-3.1 negative authorization Tenant B", {
      userId: "w3-negative-legacy-b",
      role: "admin"
    });
    const tenantA = "00000000-0000-4000-8000-000000000041";
    const tenantB = "00000000-0000-4000-8000-000000000042";
    const suffix = Date.now().toString();
    const userA = `w3-negative-user-a-${suffix}`;
    const userB = `w3-negative-user-b-${suffix}`;
    let operatorUserId = "";
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const { resolveRuntimeTenantRequestContext } = await import("@/lib/server/tenant-context-store");
    const { resolveMappedTenantWorkspace, publicRouteWorkspace, registerPublicRoute } =
      await import("@/lib/server/workspaces");
    const publicRouteId = `w3-negative-public-${suffix}`;

    try {
      await pg.query(
        "INSERT INTO saas_tenants (id, name, status) VALUES ($1, 'W3 negative Tenant A', 'active'), ($2, 'W3 negative Tenant B', 'active')",
        [tenantA, tenantB]
      );
      await pg.query(
        "INSERT INTO saas_tenant_workspaces (workspace_id, tenant_id, mapping_state, approved_at, approved_by) VALUES ($1, $2, 'approved', now(), 'integration-test'), ($3, $4, 'approved', now(), 'integration-test')",
        [wsA.id, tenantA, wsB.id, tenantB]
      );
      await pg.query(
        "INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'tenant_admin', 'active'), ($3, $4, 'tenant_admin', 'active')",
        [tenantA, userA, tenantB, userB]
      );

      await expect(resolveRuntimeTenantRequestContext(userA, wsA.id)).resolves.toMatchObject({
        tenantId: tenantA,
        tenantRole: "tenant_admin"
      });
      await expect(resolveRuntimeTenantRequestContext(userB, wsB.id)).resolves.toMatchObject({
        tenantId: tenantB,
        tenantRole: "tenant_admin"
      });
      await expect(resolveRuntimeTenantRequestContext(userA, wsB.id)).resolves.toBeNull();
      await expect(resolveRuntimeTenantRequestContext(userB, wsA.id)).resolves.toBeNull();
      await expect(resolveRuntimeTenantRequestContext(userA, "default")).resolves.toBeNull();
      await registerPublicRoute("pay", publicRouteId, wsB.id);
      await expect(publicRouteWorkspace("pay", publicRouteId)).resolves.toBe(wsB.id);

      // Exercise the real cookie guard against PostgreSQL, not a mocked resolver.
      const created = createUser(
        { users: [], sessions: [], fails: [], apiKeys: [], audit: [] },
        `w3negative${suffix.slice(-8)}`,
        "Password12345",
        "admin"
      );
      writeAuthBlock(created.auth);
      operatorUserId = created.user.id;
      await pg.query(
        "INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'tenant_admin', 'active')",
        [tenantA, operatorUserId]
      );
      const cookieA = createSession(readAuthBlock()!, created.user.id, wsA.id);
      const cookieB = createSession(readAuthBlock()!, created.user.id, wsB.id);
      await expect(guardTenantApi(new Request("http://localhost/api/tenant-data", {
        headers: { cookie: `aiws_session=${cookieA}` }
      }))).resolves.toBeNull();
      const cookieDenied = await guardTenantApi(new Request("http://localhost/api/tenant-data", {
        headers: { cookie: `aiws_session=${cookieB}` }
      }));
      expect(cookieDenied?.status).toBe(403);

      // Exercise the real Workspace discovery and switch HTTP handlers against PostgreSQL.
      const { GET: workspaceDiscoveryGet } = await import("@/app/api/workspaces/route");
      const { POST: workspaceSwitchPost } = await import("@/app/api/workspaces/switch/route");
      const discovery = await workspaceDiscoveryGet(new Request("http://localhost/api/workspaces", {
        headers: { cookie: `aiws_session=${cookieA}` }
      }));
      expect(discovery.status).toBe(200);
      const discovered = await discovery.json() as { workspaces: Array<{ id: string }> };
      expect(discovered.workspaces.map((item) => item.id)).toEqual([wsA.id]);
      const switchDenied = await workspaceSwitchPost(new Request("http://localhost/api/workspaces/switch", {
        method: "POST",
        headers: { cookie: `aiws_session=${cookieA}`, "content-type": "application/json" },
        body: JSON.stringify({ workspaceId: wsB.id })
      }));
      expect(switchDenied.status).toBe(403);
      expect(readAuthBlock()?.sessions.find((session) => session.token === cookieA)?.workspaceId).toBe(wsA.id);

      // A correctly authenticated API key still cannot be rebound to another Tenant's Workspace.
      const rawKey = generateApiKey();
      const currentAuth = readAuthBlock()!;
      writeAuthBlock({
        ...currentAuth,
        apiKeys: [{
          id: "w3-negative-cross-tenant-key",
          name: "cross-tenant-negative-test",
          userId: created.user.id,
          keyHash: hashApiKey(rawKey),
          prefix: rawKey.slice(0, 9),
          createdAt: Date.now(),
          enabled: true,
          workspaceId: wsB.id
        }]
      });
      const keyDenied = await guardV1(new Request("http://localhost/api/v1/leads", {
        headers: { "x-api-key": rawKey }
      }), "/api/v1/leads");
      expect(keyDenied).toBeInstanceOf(Response);
      expect((keyDenied as Response).status).toBe(403);
      // The public V1 route wrapper must enforce the same durable Tenant boundary.
      const { GET: v1LeadsGet } = await import("@/app/api/v1/leads/route");
      const v1Denied = await v1LeadsGet(new Request("http://localhost/api/v1/leads", {
        headers: { "x-api-key": rawKey }
      }));
      expect(v1Denied.status).toBe(403);

      // Tenant Admin is not a platform operator; only the separate DB grant changes this.
      const operatorRequest = new Request("http://localhost/api/system/snapshots", {
        headers: { cookie: `aiws_session=${cookieA}` }
      });
      const operatorDenied = await guardPlatformOperatorApi(operatorRequest);
      expect(operatorDenied?.status).toBe(403);
      await pg.query(
        "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $1)",
        [created.user.id]
      );
      await expect(guardPlatformOperatorApi(operatorRequest)).resolves.toBeNull();
      // Revoking this user's Tenant membership must deny the already-issued cookie
      // on its next protected request, without revoking the separate operator grant.
      const controlPlaneServices = await import("@/lib/server/tenant-control-plane");
      await controlPlaneServices.setTenantMembership({
        actorUserId: operatorUserId,
        tenantId: tenantA,
        userId: operatorUserId,
        role: "tenant_admin",
        status: "revoked"
      });
      const revokedCookieDenied = await guardTenantApi(new Request("http://localhost/api/tenant-data", {
        headers: { cookie: `aiws_session=${cookieA}` }
      }));
      expect(revokedCookieDenied?.status).toBe(403);
      await expect(guardPlatformOperatorApi(operatorRequest)).resolves.toBeNull();

      // Suspended membership, pending mapping, and a closed Tenant all deny the next lookup.
      await pg.query(
        "UPDATE saas_tenant_memberships SET status = 'suspended' WHERE tenant_id = $1 AND user_id = $2",
        [tenantB, userB]
      );
      await expect(resolveRuntimeTenantRequestContext(userB, wsB.id)).resolves.toBeNull();
      await pg.query(
        "UPDATE saas_tenant_memberships SET status = 'active' WHERE tenant_id = $1 AND user_id = $2",
        [tenantB, userB]
      );
      await pg.query(
        "UPDATE saas_tenant_workspaces SET mapping_state = 'pending_review', approved_at = NULL, approved_by = NULL WHERE workspace_id = $1",
        [wsB.id]
      );
      await expect(resolveRuntimeTenantRequestContext(userB, wsB.id)).resolves.toBeNull();
      await expect(resolveMappedTenantWorkspace(wsB.id)).resolves.toBeNull();
      await expect(publicRouteWorkspace("pay", publicRouteId)).resolves.toBeNull();

      // Public webhook handler: a pending mapping is rejected before channel lookup.
      const { POST: messengerWebhookPost } = await import("@/app/api/hook/messenger/[workspaceId]/[channelId]/route");
      const webhookDenied = await messengerWebhookPost(new Request(`http://localhost/api/hook/messenger/${wsB.id}/missing-channel`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ event: "message" })
      }), { params: Promise.resolve({ workspaceId: wsB.id, channelId: "missing-channel" }) });
      expect(webhookDenied.status).toBe(404);
      const webhookBody = await webhookDenied.json() as { message?: string };
      expect(webhookBody.message).toContain("Workspace не привязан");

      // Public booking handler: pending and shared-default mappings cannot create data.
      const { POST: bookingPost } = await import("@/app/api/book/[slug]/route");
      const future = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
      const bookingDate = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, "0")}-${String(future.getDate()).padStart(2, "0")}`;
      const eventsBefore = await runWs!(wsB.id, () => api().calendarEvents.list());
      const leadsBefore = await runWs!(wsB.id, () => api().leads.list());
      const bookingDenied = await bookingPost(new Request(`http://localhost/api/book/${wsB.slug}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ date: bookingDate, time: "11:00", name: "Unapproved Tenant booking", contact: "tenant-test@example.com" })
      }), { params: Promise.resolve({ slug: wsB.slug }) });
      expect(bookingDenied.status).toBe(404);
      expect(await runWs!(wsB.id, () => api().calendarEvents.list())).toHaveLength(eventsBefore.length);
      expect(await runWs!(wsB.id, () => api().leads.list())).toHaveLength(leadsBefore.length);
      const defaultBookingDenied = await bookingPost(new Request("http://localhost/api/book/default", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ date: bookingDate, time: "12:00", name: "Default booking", contact: "tenant-test@example.com" })
      }), { params: Promise.resolve({ slug: "default" }) });
      expect(defaultBookingDenied.status).toBe(404);

      await pg.query(
        "UPDATE saas_tenant_workspaces SET mapping_state = 'approved', approved_at = now(), approved_by = 'integration-test' WHERE workspace_id = $1",
        [wsB.id]
      );
      await pg.query("UPDATE saas_tenants SET status = 'closed' WHERE id = $1", [tenantB]);
      await expect(resolveRuntimeTenantRequestContext(userB, wsB.id)).resolves.toBeNull();
      await expect(resolveMappedTenantWorkspace(wsB.id)).resolves.toBeNull();
    } finally {
      // Drain async Workspace snapshot writes before fixture teardown closes the PG pool.
      await flush();
      if (operatorUserId) {
        await pg.query("DELETE FROM saas_platform_operator_grants WHERE user_id = $1", [operatorUserId]);
      }
      await pg.query("DELETE FROM workspace_kv WHERE workspace_id = 'default' AND key = $1", [`aiws-route:pay:${publicRouteId}`]);
      await pg.query("DELETE FROM saas_control_plane_audit WHERE tenant_id IN ($1, $2)", [tenantA, tenantB]);
      await pg.query("DELETE FROM saas_tenant_memberships WHERE tenant_id IN ($1, $2)", [tenantA, tenantB]);
      await pg.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id IN ($1, $2)", [wsA.id, wsB.id]);
      await pg.query("DELETE FROM saas_tenants WHERE id IN ($1, $2)", [tenantA, tenantB]);
      await pg.query("DELETE FROM workspaces WHERE id IN ($1, $2)", [wsA.id, wsB.id]);
    }
  });


  it("W-3.1 live PostgreSQL rolls back lifecycle, mapping, approval, and membership mutations when their audit INSERT fails", async () => {
    const ws = await makeWs!("W3-1 audit rollback matrix", { userId: "w3-audit-matrix-legacy", role: "admin" });
    const wsToRegister = await makeWs!("W3-1 audit rollback mapping registration", { userId: "w3-audit-matrix-registration-legacy", role: "admin" });
    const suffix = Date.now().toString();
    const operatorId = `w3-audit-matrix-operator-${suffix}`;
    const tenantId = `00000000-0000-4000-8000-${suffix.slice(-12)}`;
    const adminId = `w3-audit-matrix-admin-${suffix}`;
    const memberId = `w3-audit-matrix-member-${suffix}`;
    const triggerName = "w3_1_test_fail_mutation_audit";
    const functionName = "w3_1_test_fail_mutation_audit_fn";
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const services = await import("@/lib/server/tenant-control-plane");

    try {
      await pg.query(
        "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $1)",
        [operatorId]
      );
      await pg.query("INSERT INTO saas_tenants (id, name, status) VALUES ($1, $2, 'active')", [tenantId, `W3 audit matrix ${suffix}`]);
      await pg.query(
        "INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'tenant_admin', 'active'), ($1, $3, 'member', 'active')",
        [tenantId, adminId, memberId]
      );
      await pg.query(
        "INSERT INTO saas_tenant_workspaces (workspace_id, tenant_id, mapping_state) VALUES ($1, $2, 'pending_review')",
        [ws.id, tenantId]
      );
      await pg.query(`DROP TRIGGER IF EXISTS ${triggerName} ON saas_control_plane_audit`);
      await pg.query(`DROP FUNCTION IF EXISTS ${functionName}()`);
      await pg.query(`CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.action IN (
            'tenant.status.suspended',
            'workspace.mapping.pending_review',
            'workspace.mapping.approved',
            'tenant.membership.revoked'
          ) THEN
            RAISE EXCEPTION 'injected mutation audit failure: %', NEW.action;
          END IF;
          RETURN NEW;
        END;
      $$`);
      await pg.query(
        `CREATE TRIGGER ${triggerName} BEFORE INSERT ON saas_control_plane_audit
         FOR EACH ROW EXECUTE FUNCTION ${functionName}()`
      );

      await expect(services.changeTenantStatus({ actorUserId: operatorId, tenantId, status: "suspended" }))
        .rejects.toThrow("injected mutation audit failure");
      const tenantAfter = await pg.query("SELECT status FROM saas_tenants WHERE id = $1", [tenantId]);
      expect(tenantAfter.rows[0]?.status).toBe("active");

      await expect(services.registerWorkspaceMapping({
        actorUserId: operatorId, tenantId, workspaceId: wsToRegister.id
      })).rejects.toThrow("injected mutation audit failure");
      const insertedMapping = await pg.query(
        "SELECT workspace_id FROM saas_tenant_workspaces WHERE workspace_id = $1", [wsToRegister.id]
      );
      expect(insertedMapping.rows).toEqual([]);

      await expect(services.approveWorkspaceMapping({
        actorUserId: operatorId, tenantId, workspaceId: ws.id, approvalReference: "W3-audit-matrix-test"
      })).rejects.toThrow("injected mutation audit failure");
      const mappingAfter = await pg.query(
        "SELECT mapping_state, approved_at, approved_by FROM saas_tenant_workspaces WHERE workspace_id = $1", [ws.id]
      );
      expect(mappingAfter.rows[0]).toMatchObject({ mapping_state: "pending_review", approved_at: null, approved_by: null });

      await expect(services.setTenantMembership({
        actorUserId: operatorId, tenantId, userId: memberId, role: "member", status: "revoked"
      })).rejects.toThrow("injected mutation audit failure");
      const membershipAfter = await pg.query(
        "SELECT status, version, revoked_at FROM saas_tenant_memberships WHERE tenant_id = $1 AND user_id = $2",
        [tenantId, memberId]
      );
      expect(membershipAfter.rows[0]?.status).toBe("active");
      expect(Number(membershipAfter.rows[0]?.version)).toBe(1);
      expect(membershipAfter.rows[0]?.revoked_at).toBeNull();
    } finally {
      await pg.query(`DROP TRIGGER IF EXISTS ${triggerName} ON saas_control_plane_audit`);
      await pg.query(`DROP FUNCTION IF EXISTS ${functionName}()`);
      await pg.query("DELETE FROM saas_control_plane_audit WHERE tenant_id = $1", [tenantId]);
      await pg.query("DELETE FROM saas_tenant_memberships WHERE tenant_id = $1", [tenantId]);
      await pg.query("DELETE FROM saas_tenant_workspaces WHERE workspace_id = $1", [ws.id]);
      await pg.query("DELETE FROM saas_tenants WHERE id = $1", [tenantId]);
      await pg.query("DELETE FROM saas_platform_operator_grants WHERE user_id = $1", [operatorId]);
      await pg.query("DELETE FROM workspaces WHERE id IN ($1, $2)", [ws.id, wsToRegister.id]);
    }
  });


  it("recovers durable import rows across the CRM snapshot crash window without duplicate Leads", async () => {
    const suffix = randomUUID();
    const tenantId = randomUUID();
    const jobId = randomUUID();
    const ws = await makeWs!("Import recovery crash window", { userId: `import-recovery-${suffix}`, role: "admin" });
    const pg = store.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    };
    const sourceRows = [
      { name: "Crash after snapshot", channel: "site" },
      { name: "Crash before snapshot", channel: "site" }
    ];
    const sourceDigest = createHash("sha256").update(JSON.stringify(sourceRows)).digest("hex");
    const rowDigests = sourceRows.map(row => createHash("sha256").update(JSON.stringify(row)).digest("hex"));
    const leadIds = sourceRows.map((_, index) =>
      "imp-" + createHash("sha256").update(`${jobId}:${index}`).digest("hex").slice(0, 32)
    );

    try {
      await pg.query("INSERT INTO saas_tenants(id,name,status) VALUES($1,$2,'active')", [tenantId, `Import recovery ${suffix}`]);
      await pg.query(
        "INSERT INTO saas_tenant_workspaces(workspace_id,tenant_id,mapping_state,approved_at,approved_by) VALUES($1,$2,'approved',now(),'integration-test')",
        [ws.id, tenantId]
      );
      await pg.query(
        "INSERT INTO saas_import_jobs(id,tenant_id,source_format,target_workspace_id,status,row_count,mapping,source_digest,created_by) VALUES($1,$2,'json',$3,'running',2,'[]'::jsonb,$4,$5)",
        [jobId, tenantId, ws.id, sourceDigest, `import-recovery-${suffix}`]
      );
      await pg.query(
        "INSERT INTO saas_import_job_rows(tenant_id,import_job_id,row_number,source_row_digest,status,lead_id) VALUES($1,$2,1,$3,'processing',$4),($1,$2,2,$5,'processing',$6)",
        [tenantId, jobId, rowDigests[0], leadIds[0], rowDigests[1], leadIds[1]]
      );

      // Simulate process loss after CRM snapshot flush but before row outcome becomes "created".
      await runWs!(ws.id, async () => {
        await api().leads.create({
          id: leadIds[0], name: "Crash after snapshot", channel: "site",
          stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: null, events: []
        });
      });
      await flush();

      const persistedLead = await runWs!(ws.id, () => api().leads.get(leadIds[0]));
      expect(persistedLead).toMatchObject({ id: leadIds[0], name: "Crash after snapshot" });
      const beforeRecovery = await pg.query(
        "SELECT row_number,status,lead_id FROM saas_import_job_rows WHERE tenant_id=$1 AND import_job_id=$2 ORDER BY row_number",
        [tenantId, jobId]
      );
      expect(beforeRecovery.rows.map(row => row.status)).toEqual(["processing", "processing"]);

      // A new executor can acquire the job lock only after the previous session is gone.
      // Its recovery transition marks interrupted reservations failed, then provenance
      // distinguishes the flushed Lead from the row whose Lead was never written.
      await pg.query(
        "UPDATE saas_import_job_rows SET status='failed',error_code='execution_interrupted',completed_at=NULL WHERE tenant_id=$1 AND import_job_id=$2 AND status='processing'",
        [tenantId, jobId]
      );
      const recovered = beforeRecovery.rows.map((row, index) => resolveImportRowRecovery({
        storedStatus: "failed",
        storedSourceRowDigest: rowDigests[index],
        incomingSourceRowDigest: rowDigests[index],
        leadExists: index === 0,
        reservedLeadIdMatches: String(row.lead_id) === leadIds[index]
      }));
      expect(recovered).toEqual(["reconcile_created", "retry"]);

      await pg.query(
        "UPDATE saas_import_job_rows SET status='created',error_code=NULL,completed_at=now() WHERE tenant_id=$1 AND import_job_id=$2 AND row_number=1 AND status='failed' AND lead_id=$3",
        [tenantId, jobId, leadIds[0]]
      );
      await pg.query(
        "UPDATE saas_import_job_rows SET status='processing',attempt_count=attempt_count+1,error_code=NULL,completed_at=NULL WHERE tenant_id=$1 AND import_job_id=$2 AND row_number=2 AND status='failed'",
        [tenantId, jobId]
      );

      const afterRecovery = await pg.query(
        "SELECT row_number,status,lead_id,attempt_count FROM saas_import_job_rows WHERE tenant_id=$1 AND import_job_id=$2 ORDER BY row_number",
        [tenantId, jobId]
      );
      expect(afterRecovery.rows).toMatchObject([
        { row_number: 1, status: "created", lead_id: leadIds[0] },
        { row_number: 2, status: "processing", lead_id: leadIds[1], attempt_count: 2 }
      ]);
      const leadsAfterRecovery = await runWs!(ws.id, () => api().leads.list());
      expect(leadsAfterRecovery.filter(lead => lead.id === leadIds[0])).toHaveLength(1);
    } finally {
      // Snapshot drain failure must not prevent relational fixture cleanup.
      try {
        await flush();
      } finally {
        await pg.query("DELETE FROM saas_import_job_rows WHERE tenant_id=$1 AND import_job_id=$2", [tenantId, jobId]);
        await pg.query("DELETE FROM saas_import_jobs WHERE tenant_id=$1 AND id=$2", [tenantId, jobId]);
        await pg.query("DELETE FROM saas_tenant_workspaces WHERE tenant_id=$1 AND workspace_id=$2", [tenantId, ws.id]);
        await pg.query("DELETE FROM saas_tenants WHERE id=$1", [tenantId]);
        await pg.query("DELETE FROM workspace_kv WHERE workspace_id=$1", [ws.id]);
        await pg.query("DELETE FROM workspaces WHERE id=$1", [ws.id]);
      }
    }
  });


  it("executes CRM import through the HTTP route: contention, snapshot crash recovery, and completed replay", async () => {
    const suffix = randomUUID();
    const tenantId = randomUUID();
    const ws = await makeWs!("Runtime import route " + suffix, { userId: "runtime-import-" + suffix, role: "admin" });
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    await (activeStore.driver as unknown as { whenReady(): Promise<void> }).whenReady();
    const pg = activeStore.driver as unknown as {
      query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
      connect(): Promise<{ query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>; release(error?: Error | boolean): void }>;
    };
    const previousAuth = readAuthBlock();
    const created = createUser(
      { users: [], sessions: [], fails: [], apiKeys: [], audit: [] },
      "runtimeimport" + suffix.slice(-8),
      "Password12345",
      "admin"
    );
    writeAuthBlock(created.auth);
    const cookie = createSession(readAuthBlock()!, created.user.id, ws.id);
    const { POST: productBlockPost } = await import("@/app/api/saas/product-blocks/[block]/route");
    const request = (body: Record<string, unknown>) => productBlockPost(new Request("http://localhost/api/saas/product-blocks/onboarding", {
      method: "POST",
      headers: { cookie: "aiws_session=" + cookie, "content-type": "application/json" },
      body: JSON.stringify(body)
    }), { params: Promise.resolve({ block: "onboarding" }) });
    const records = [{
      name: "Runtime crash-window lead " + suffix,
      channel: "site",
      stageId: "new",
      funnelId: "fn-sales",
      agentId: "ag-sales"
    }];
    const digest = createHash("sha256").update(JSON.stringify(records)).digest("hex");
    const triggerName = "runtime_import_fail_created_" + suffix.replace(/-/g, "").slice(0, 12);
    const functionName = triggerName + "_fn";
    let jobId: string | null = null;
    let owner: Awaited<ReturnType<typeof pg.connect>> | null = null;
    let ownerUnlocked = false;

    try {
      await pg.query("INSERT INTO saas_tenants(id,name,status) VALUES($1,$2,'active')", [tenantId, "Runtime import " + suffix]);
      await pg.query(
        "INSERT INTO saas_tenant_workspaces(workspace_id,tenant_id,mapping_state,approved_at,approved_by) VALUES($1,$2,'approved',now(),'integration-test')",
        [ws.id, tenantId]
      );
      await pg.query(
        "INSERT INTO saas_tenant_memberships(tenant_id,user_id,role,status) VALUES($1,$2,'tenant_admin','active')",
        [tenantId, created.user.id]
      );

      const createdJob = await request({
        action: "create_import",
        sourceFormat: "json",
        targetWorkspaceId: ws.id,
        rows: records.length,
        sourceDigest: digest,
        mappings: [
          { sourceField: "name", targetField: "name", required: true },
          { sourceField: "channel", targetField: "channel", required: true },
          { sourceField: "stageId", targetField: "stageId", required: true },
          { sourceField: "funnelId", targetField: "funnelId", required: true },
          { sourceField: "agentId", targetField: "agentId", required: true }
        ]
      });
      expect(createdJob.status).toBe(201);
      jobId = String((await createdJob.json() as { id: string }).id);

      // Real HTTP handler must reject while another PostgreSQL session owns this job lock.
      owner = await pg.connect();
      const lockKey = "saas-import:" + tenantId + ":" + jobId;
      const lockResult = await owner.query("SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS acquired", [lockKey]);
      expect(lockResult.rows[0]?.acquired).toBe(true);
      const contested = await request({ action: "execute_import", importJobId: jobId, records });
      expect(contested.status).toBe(409);
      const unlocked = await owner.query("SELECT pg_advisory_unlock(hashtextextended($1, 0)) AS unlocked", [lockKey]);
      expect(unlocked.rows[0]?.unlocked).toBe(true);
      ownerUnlocked = true;
      owner.release();
      owner = null;

      // Inject a PostgreSQL failure only for the first processing -> created outcome.
      // The CRM Lead and its snapshot are written before that outcome update.
);
      await pg.query(`CREATE TRIGGER ${triggerName} BEFORE UPDATE ON saas_import_job_rows
        FOR EACH ROW EXECUTE FUNCTION ${functionName}()`);

      const interrupted = await request({ action: "execute_import", importJobId: jobId, records });
      expect(interrupted.status).not.toBe(200);
      const failedRows = await pg.query(
        "SELECT status FROM saas_import_job_rows WHERE tenant_id=$1 AND import_job_id=$2 ORDER BY row_number",
        [tenantId, jobId]
      );
      expect(failedRows.rows).toMatchObject([{ status: "failed" }]);
      const leadId = "imp-" + createHash("sha256").update(jobId + ":0").digest("hex").slice(0, 32);
      const persistedLead = await runWs!(ws.id, () => api().leads.get(leadId));
      expect(persistedLead).toMatchObject({ id: leadId, name: records[0].name });

      await pg.query(`DROP TRIGGER IF EXISTS ${triggerName} ON saas_import_job_rows`);
      await pg.query(`DROP FUNCTION IF EXISTS ${functionName}()`);

      // A second real HTTP execution must reconcile the already-flushed Lead, not duplicate it.
      const recovered = await request({ action: "execute_import", importJobId: jobId, records });
      expect(recovered.status).toBe(200);
      const recoveredBody = await recovered.json() as { status: string; rowOutcomeSummary?: { created: number } };
      expect(recoveredBody.status).toBe("completed");
      expect(recoveredBody.rowOutcomeSummary?.created).toBe(1);
      const leadsAfterRecovery = await runWs!(ws.id, () => api().leads.list());
      expect(leadsAfterRecovery.filter(lead => lead.id === leadId)).toHaveLength(1);

      const replay = await request({ action: "execute_import", importJobId: jobId, records });
      expect(replay.status).toBe(200);
      expect(await replay.json()).toMatchObject({ replayed: true });

      const changedRecords = [{ ...records[0], name: "Changed replay payload" }];
      const changedReplay = await request({ action: "execute_import", importJobId: jobId, records: changedRecords });
      expect(changedReplay.status).toBe(409);
    } finally {
      if (owner) {
        if (!ownerUnlocked) owner.release(new Error("runtime import test aborted while owning advisory lock"));
        else owner.release();
      }
      await pg.query(`DROP TRIGGER IF EXISTS ${triggerName} ON saas_import_job_rows`);
      await pg.query(`DROP FUNCTION IF EXISTS ${functionName}()`);
      if (jobId) {
        await pg.query("DELETE FROM saas_import_job_rows WHERE tenant_id=$1 AND import_job_id=$2", [tenantId, jobId]);
        await pg.query("DELETE FROM saas_import_jobs WHERE tenant_id=$1 AND id=$2", [tenantId, jobId]);
      }
      await pg.query("DELETE FROM saas_tenant_memberships WHERE tenant_id=$1 AND user_id=$2", [tenantId, created.user.id]);
      await pg.query("DELETE FROM saas_tenant_workspaces WHERE tenant_id=$1 AND workspace_id=$2", [tenantId, ws.id]);
      await pg.query("DELETE FROM saas_tenants WHERE id=$1", [tenantId]);
      await flush();
      await pg.query("DELETE FROM workspace_kv WHERE workspace_id=$1", [ws.id]);
      await pg.query("DELETE FROM workspaces WHERE id=$1", [ws.id]);
      writeAuthBlock(previousAuth ?? { users: [], sessions: [], fails: [], apiKeys: [], audit: [] });
    }
  });

  it("keeps the active import advisory lock owned when a concurrent executor is rejected", async () => {
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    const pg = activeStore.driver as unknown as {
      connect(): Promise<{
        query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
        release(error?: Error | boolean): void;
      }>;
    };
    const key = `saas-import-contention-test:${Date.now()}:${Math.random()}`;
    const owner = await pg.connect();
    const contender = await pg.connect();
    let ownerUnlocked = false;
    let contenderReleased = false;
    try {
      const acquired = await owner.query("SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS acquired", [key]);
      expect(acquired.rows[0]?.acquired).toBe(true);

      const rejected = await contender.query("SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS acquired", [key]);
      expect(rejected.rows[0]?.acquired).toBe(false);
      // A rejected contender owns no lock and can safely return its session to the pool.
      contender.release();
      contenderReleased = true;
      const probe = await pg.connect();
      try {
        const stillOwned = await probe.query("SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS acquired", [key]);
        expect(stillOwned.rows[0]?.acquired).toBe(false);
      } finally {
        probe.release();
      }

      const unlocked = await owner.query("SELECT pg_advisory_unlock(hashtextextended($1, 0)) AS unlocked", [key]);
      expect(unlocked.rows[0]?.unlocked).toBe(true);
      ownerUnlocked = unlocked.rows[0]?.unlocked === true;
    } finally {
      if (!contenderReleased) contender.release();
      // If an assertion or query fails before explicit unlock, discard the lock-owning session.
      owner.release(ownerUnlocked ? undefined : new Error("test cleanup: advisory lock ownership uncertain"));
    }
  });

  it("discards a pooled backend when session advisory-lock release fails", async () => {
    const activeStore = (await import("@/lib/server/store")).getServerStore();
    const pg = activeStore.driver as unknown as {
      connect(): Promise<{
        query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
        release(error?: Error | boolean): void;
      }>;
    };
    const key = `saas-import-release-test:${Date.now()}:${Math.random()}`;
    const owner = await pg.connect();
    const acquired = await owner.query("SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS acquired", [key]);
    expect(acquired.rows[0]?.acquired).toBe(true);

    // A failed unlock must not return a still lock-owning session to the pool.
    owner.release(new Error("synthetic unlock failure"));

    let released = false;
    for (let attempt = 0; attempt < 40; attempt++) {
      const probe = await pg.connect();
      try {
        const result = await probe.query("SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS acquired", [key]);
        if (result.rows[0]?.acquired === true) {
          released = true;
          await probe.query("SELECT pg_advisory_unlock(hashtextextended($1, 0))", [key]);
          break;
        }
      } finally {
        probe.release();
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    expect(released).toBe(true);
  });

});
