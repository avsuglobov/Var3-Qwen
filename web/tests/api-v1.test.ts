/**
 * Открытый API (этап 28): управление ключами (создание — секрет один раз, хранится хэш),
 * guardV1 (нет ключа / неверный / выключенный / роли), rate limiting 60/мин, журнал аудита,
 * маршруты /api/v1/leads, /api/v1/tasks, /api/v1/notifications на живом store.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";
import { resolveRuntimeTenantRequestContext } from "@/lib/server/tenant-context-store";
import { SESSION_COOKIE, createSession, sessionRole } from "@/lib/server/auth";
import { V1_RATE_LIMIT } from "@/lib/selectors/system";
import { hashApiKey } from "@/lib/server/api-keys";
import { GET as keysList, POST as keysCreate } from "@/app/api/api-keys/route";
import { PATCH as keysPatch, DELETE as keysDelete } from "@/app/api/api-keys/[id]/route";
import { GET as auditGet } from "@/app/api/api-keys/audit/route";
import { GET as leadsGet, POST as leadsPost } from "@/app/api/v1/leads/route";
import { GET as tasksGet, POST as tasksPost } from "@/app/api/v1/tasks/route";
import { GET as notificationsGet } from "@/app/api/v1/notifications/route";
import { getServerStore } from "@/lib/server/store";
import { enterWorkspaceContext } from "@/lib/server/workspaces/context";

const V1_TEST_WORKSPACE = "ws-v1-test";
const V1_TEST_TENANT = "";

// This suite tests API-key and route behavior against an explicit deterministic Tenant fixture.
// Durable PostgreSQL resolution is covered separately by tenant-context and migration tests.
vi.mock("@/lib/server/tenant-context-store", () => ({
  resolveRuntimeTenantRequestContext: vi.fn(async (userId: string, workspaceId: string) => {
    if (workspaceId !== "ws-v1-test" || userId === "u-outsider") return null;
    return {
      userId,
      tenantId: V1_TEST_TENANT,
      workspaceId,
      tenantRole: userId === "u-admin" ? "tenant_admin" : "member",
      workspaceRole: userId === "u-viewer" ? "viewer" : "admin",
      scopeGenerationEpoch: 1
    };
  }),
  hasRuntimePlatformOperatorGrant: vi.fn(async () => false)
}));

let dir = "";

const post = (url: string, body: unknown, headers: Record<string, string> = {}): Request =>
  new Request("http://localhost" + url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const get = (url: string, headers: Record<string, string> = {}): Request => new Request("http://localhost" + url, { headers });
const patchReq = (url: string, body: unknown, headers: Record<string, string> = {}): Request =>
  new Request("http://localhost" + url, { method: "PATCH", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const del = (url: string, headers: Record<string, string> = {}): Request => new Request("http://localhost" + url, { method: "DELETE", headers });

/** Пользователи: admin (id u-admin) и viewer (u-viewer) — по ним создаются ключи. */
function seedUsers(): void {
  writeAuthBlock({
    users: [
      { id: "u-admin", login: "admin", passHash: "h".repeat(16), passSalt: "s".repeat(8), role: "admin", createdAt: 1 },
      { id: "u-viewer", login: "observer", passHash: "h".repeat(16), passSalt: "s".repeat(8), role: "viewer", createdAt: 1 },
      { id: "u-outsider", login: "outsider", passHash: "h".repeat(16), passSalt: "s".repeat(8), role: "admin", createdAt: 1 }
    ],
    sessions: [],
    fails: [],
    apiKeys: [],
    audit: []
  });
}

let adminCookie = "";

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-v1-")) + "/data";
  process.env.AIWS_DATA_DIR = dir;
  process.env.AIWS_DB_DRIVER = "file";
  delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
  delete (globalThis as unknown as { __aiwsV1Rate?: Map<string, number[]> }).__aiwsV1Rate;
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  enterWorkspaceContext(V1_TEST_WORKSPACE, { userId: "u-admin", role: "admin", tenantId: V1_TEST_TENANT, tenantRole: "tenant_admin" });
  await getServerStore().api.data.loadDemo();
  seedUsers();
  const token = createSession(readAuthBlock()!, "u-admin", V1_TEST_WORKSPACE);
  adminCookie = `${SESSION_COOKIE}=${token}`;
  expect(sessionRole(get("/", { cookie: adminCookie }))).toBe("admin");
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  delete process.env.AIWS_DATA_DIR;
  delete (globalThis as unknown as { __aiwsV1Rate?: Map<string, number[]> }).__aiwsV1Rate;
  enterWorkspaceContext("default", { userId: null, role: null });
});

/** Создание ключа через маршрут от имени админа; возвращает секрет и запись в ответе. */
async function createKey(name: string, headers: Record<string, string>): Promise<{ secret: string; id: string; prefix: string }> {
  const res = await keysCreate(post("/api/api-keys", { name }, headers));
  expect(res.status).toBe(201);
  const body = (await res.json()) as { secret: string; key: { id: string; prefix: string } };
  return { secret: body.secret, id: body.key.id, prefix: body.key.prefix };
}

describe("управление API-ключами (этап 28)", () => {
  it("создание: секрет возвращается один раз, в хранилище — только sha256-хэш и префикс", async () => {
    const { secret, id, prefix } = await createKey("Интеграция 1С", { cookie: adminCookie });
    expect(secret).toMatch(/^aiws_[0-9a-f]{32}$/);
    expect(prefix).toBe(secret.slice(0, 9));
    const auth = readAuthBlock()!;
    const entry = auth.apiKeys.find((k) => k.id === id);
    expect(entry?.keyHash).toBe(hashApiKey(secret));
    expect(entry?.keyHash).not.toContain(secret);
    expect(JSON.stringify(auth)).not.toContain(secret); // секрет нигде в secrets.json не хранится
    // Список не раскрывает ключ
    const list = (await (await keysList(get("/api/api-keys", { cookie: adminCookie }))).json()) as { items: { prefix: string; ownerLogin: string }[] };
    expect(list.items[0].prefix).toBe(prefix);
    expect(list.items[0].ownerLogin).toBe("admin");
    expect(JSON.stringify(list)).not.toContain(secret);
  });

  it("список скрывает ключи владельцев без активного membership в выбранном Workspace", async () => {
    const own = await createKey("собственный ключ", { cookie: adminCookie });
    const auth = readAuthBlock()!;
    const outsiderSecret = "aiws_" + "a".repeat(32);
    const orphanSecret = "aiws_" + "b".repeat(32);
    writeAuthBlock({
      ...auth,
      apiKeys: [
        ...auth.apiKeys,
        { id: "ak-outsider", name: "foreign owner", userId: "u-outsider", keyHash: hashApiKey(outsiderSecret), prefix: outsiderSecret.slice(0, 9), createdAt: 2, enabled: true, workspaceId: V1_TEST_WORKSPACE },
        { id: "ak-orphan", name: "missing owner", userId: "u-missing", keyHash: hashApiKey(orphanSecret), prefix: orphanSecret.slice(0, 9), createdAt: 3, enabled: true, workspaceId: V1_TEST_WORKSPACE }
      ]
    });
    const response = await keysList(get("/api/api-keys", { cookie: adminCookie }));
    const body = await response.json() as { items: { id: string; ownerLogin: string }[] };
    expect(response.status).toBe(200);
    expect(body.items.map((item) => item.id)).toEqual([own.id]);
    expect(JSON.stringify(body)).not.toContain("outsider");
  });

  it("fails closed with 503 when API-key owner membership resolution is unavailable", async () => {
    await createKey("собственный ключ", { cookie: adminCookie });
    const auth = readAuthBlock()!;
    const outsiderSecret = "aiws_" + "c".repeat(32);
    writeAuthBlock({
      ...auth,
      apiKeys: [
        ...auth.apiKeys,
        { id: "ak-outsider-unavailable", name: "foreign owner", userId: "u-outsider", keyHash: hashApiKey(outsiderSecret), prefix: outsiderSecret.slice(0, 9), createdAt: 4, enabled: true, workspaceId: V1_TEST_WORKSPACE }
      ]
    });
    const context = {
      userId: "u-admin",
      tenantId: V1_TEST_TENANT,
      workspaceId: V1_TEST_WORKSPACE,
      tenantRole: "tenant_admin" as const,
      workspaceRole: "admin" as const,
      scopeGenerationEpoch: 1
    };
    const resolver = vi.mocked(resolveRuntimeTenantRequestContext);
    resolver.mockResolvedValueOnce(context);
    resolver.mockResolvedValueOnce(context);
    resolver.mockRejectedValueOnce(new Error("membership database unavailable"));
    const response = await keysList(get("/api/api-keys", { cookie: adminCookie }));
    expect(response.status).toBe(503);
  });

  it("валидация: без имени — 400; 11-й ключ — 400; PATCH включает/выключает; DELETE стирает хэш", async () => {
    const noName = await keysCreate(post("/api/api-keys", { name: "" }, { cookie: adminCookie }));
    expect(noName.status).toBe(400);
    for (let i = 0; i < 10; i++) await createKey(`ключ ${i}`, { cookie: adminCookie });
    const over = await keysCreate(post("/api/api-keys", { name: "лишний" }, { cookie: adminCookie }));
    expect(over.status).toBe(400);
    const first = (readAuthBlock()!.apiKeys)[0];
    const off = await keysPatch(patchReq(`/api/api-keys/${first.id}`, { enabled: false }, { cookie: adminCookie }), { params: Promise.resolve({ id: first.id }) });
    expect(off.status).toBe(200);
    expect(readAuthBlock()!.apiKeys.find((k) => k.id === first.id)?.enabled).toBe(false);
    const delRes = await keysDelete(del(`/api/api-keys/${first.id}`, { cookie: adminCookie }), { params: Promise.resolve({ id: first.id }) });
    expect(delRes.status).toBe(200);
    expect(readAuthBlock()!.apiKeys.some((k) => k.id === first.id)).toBe(false);
    const bad = await keysPatch(patchReq("/api/api-keys/ak-nope", { enabled: false }, { cookie: adminCookie }), { params: Promise.resolve({ id: "ak-nope" }) });
    expect(bad.status).toBe(404);
  });
});

describe("guardV1: ключ → роль (этап 28)", () => {
  it("нет ключа/неверный/выключенный — 401; валидный — доступ по роли владельца", async () => {
    const noKey = await leadsGet(get("/api/v1/leads"));
    expect(noKey.status).toBe(401);
    const badKey = await leadsGet(get("/api/v1/leads", { "x-api-key": "aiws_ffffffffffffffffffffffffffffffff" }));
    expect(badKey.status).toBe(401);
    const adminKey = await createKey("ключ админа", { cookie: adminCookie });
    const ok = await leadsGet(get("/api/v1/leads", { "x-api-key": adminKey.secret }));
    expect(ok.status).toBe(200);
    // Ключ наблюдателя: GET — можно, POST — 403
    const viewerKey = await createKey("ключ наблюдателя", { cookie: adminCookie }); // владелец — админ-сессия
    expect(viewerKey.secret).toBeTruthy();
    // Переключим владельца на viewer напрямую в блоке: админ создаёт для себя; проверка ролей — через правку userId
    const auth = readAuthBlock()!;
    writeAuthBlock({ ...auth, apiKeys: auth.apiKeys.map((k) => (k.id === viewerKey.id ? { ...k, userId: "u-viewer" } : k)) });
    const viewerGet = await leadsGet(get("/api/v1/leads", { "x-api-key": viewerKey.secret }));
    expect(viewerGet.status).toBe(200);
    const viewerPost = await leadsPost(post("/api/v1/leads", { name: "Лид через API" }, { "x-api-key": viewerKey.secret }));
    expect(viewerPost.status).toBe(403);
    // Выключенный ключ — 401
    await keysPatch(patchReq(`/api/api-keys/${viewerKey.id}`, { enabled: false }, { cookie: adminCookie }), { params: Promise.resolve({ id: viewerKey.id }) });
    const disabled = await leadsGet(get("/api/v1/leads", { "x-api-key": viewerKey.secret }));
    expect(disabled.status).toBe(401);
  });

  it("ключ без привязки к Workspace и ключ с workspaceId=default — 403 (регрессия AUDIT-009)", async () => {
    // AUDIT-009 fail-closed: v1-ключ обязан быть явно привязан к Workspace Tenant.
    // Отсутствие привязки или общий default-пул не должны открывать данные — иначе
    // вызовы v1 попадают в совместимый default-namespace (корневая причина AUDIT-009).
    const bound = await createKey("ключ с проверкой привязки", { cookie: adminCookie });
    const auth = readAuthBlock()!;
    writeAuthBlock({ ...auth, apiKeys: auth.apiKeys.map((k) => (k.id === bound.id ? { ...k, workspaceId: undefined } : k)) });
    const noBinding = await leadsGet(get("/api/v1/leads", { "x-api-key": bound.secret }));
    expect(noBinding.status).toBe(403);
    const auth2 = readAuthBlock()!;
    writeAuthBlock({ ...auth2, apiKeys: auth2.apiKeys.map((k) => (k.id === bound.id ? { ...k, workspaceId: "default" } : k)) });
    const defaultBinding = await leadsGet(get("/api/v1/leads", { "x-api-key": bound.secret }));
    expect(defaultBinding.status).toBe(403);
    // Контроль самого себя: валидная привязка к ws-v1-test — доступ есть (отказ выше не поломка ключа).
    const auth3 = readAuthBlock()!;
    writeAuthBlock({ ...auth3, apiKeys: auth3.apiKeys.map((k) => (k.id === bound.id ? { ...k, workspaceId: V1_TEST_WORKSPACE } : k)) });
    const validBinding = await leadsGet(get("/api/v1/leads", { "x-api-key": bound.secret }));
    expect(validBinding.status).toBe(200);
  });
});

describe("маршруты /api/v1 на живом store (этап 28)", () => {
  it("leads: GET список, POST создаёт LD-N с note «открытый API»; tasks и notifications", async () => {
    const key = await createKey("рабочий ключ", { cookie: adminCookie });
    const h = { "x-api-key": key.secret };
    const before = (await (await leadsGet(get("/api/v1/leads", h))).json()) as { items: { id: string }[] };
    expect(before.items.length).toBeGreaterThan(0);
    // Сквозная нумерация: следующий после максимального LD-NNNN в хранилище (в сиде есть пропуски)
    let maxNum = 0;
    for (const lead of before.items) {
      const m = /^LD-(\d+)$/.exec(lead.id);
      if (m) maxNum = Math.max(maxNum, Number(m[1]));
    }
    const created = (await (await leadsPost(post("/api/v1/leads", { name: "Внешний лид", channel: "site", value: 15000 }, h))).json()) as { id: string; name: string; note: string; channel: string };
    expect(created.id).toBe(`LD-${String(maxNum + 1).padStart(4, "0")}`);
    expect(created.note).toContain("открытый API");
    expect(created.channel).toBe("site");
    const noName = await leadsPost(post("/api/v1/leads", {}, h));
    expect(noName.status).toBe(400);
    const tasks = (await (await tasksGet(get("/api/v1/tasks", h))).json()) as { items: unknown[] };
    const task = (await (await tasksPost(post("/api/v1/tasks", { title: "Задача из API", priority: "high", due: "2026-12-01", assignee: "Менеджер" }, h))).json()) as { id: string; tag: string; priority: string };
    expect(task.tag).toBe("api");
    expect(task.priority).toBe("high");
    expect(tasks.items.length).toBeGreaterThan(0);
    const notifications = await notificationsGet(get("/api/v1/notifications", h));
    expect(notifications.status).toBe(200);
    const audit = (await (await auditGet(get("/api/api-keys/audit", { cookie: adminCookie }))).json()) as { items: { route: string; status: number }[] };
    expect(audit.items.some((a) => a.route === "/api/v1/leads" && a.status === 201)).toBe(true);
    expect(audit.items.some((a) => a.route === "/api/v1/tasks" && a.status === 200)).toBe(true);
  });

  it("Transaction Core gate requires an explicit Idempotency-Key on public V1 lead create", async () => {
    const key = await createKey("TC CRM idempotency", { cookie: adminCookie });
    const previous = process.env.AIWS_TXCORE_CRM_LEADS_ENABLED;
    process.env.AIWS_TXCORE_CRM_LEADS_ENABLED = "true";
    try {
      const missing = await leadsPost(post("/api/v1/leads", { name: "TC gated lead" }, { "x-api-key": key.secret }));
      expect(missing.status).toBe(400);
      const body = await missing.json() as { code?: string; error?: string };
      expect(JSON.stringify(body)).toMatch(/Idempotency-Key/);
    } finally {
      if (previous === undefined) delete process.env.AIWS_TXCORE_CRM_LEADS_ENABLED;
      else process.env.AIWS_TXCORE_CRM_LEADS_ENABLED = previous;
    }
  });

  it("rate limiting: 61-й запрос ключа за минуту — 429 с Retry-After; отказ 429 в аудите", async () => {
    const key = await createKey("лимитируемый", { cookie: adminCookie });
    const h = { "x-api-key": key.secret };
    let last = 200;
    for (let i = 0; i <= V1_RATE_LIMIT; i++) {
      last = (await notificationsGet(get("/api/v1/notifications", h))).status;
      if (last === 429) break;
    }
    expect(last).toBe(429);
    const audit = (await (await auditGet(get("/api/api-keys/audit", { cookie: adminCookie }))).json()) as { items: { status: number }[] };
    expect(audit.items.some((a) => a.status === 429)).toBe(true);
  });

  it("Retry-After динамический: время до освобождения старейшего слота окна, а не константа 60", async () => {
    const key = await createKey("динамичный", { cookie: adminCookie });
    const keyHash = hashApiKey(key.secret);
    const g = globalThis as unknown as { __aiwsV1Rate?: Map<string, number[]> };
    const map = (g.__aiwsV1Rate ??= new Map<string, number[]>());
    const now = Date.now();
    // окно заполнено 60 запросами, старейший ~30 сек назад → Retry-After ≈ 30, не 60
    map.set(keyHash, Array.from({ length: V1_RATE_LIMIT }, (_, i) => now - 30_000 + i));
    const res = await notificationsGet(get("/api/v1/notifications", { "x-api-key": key.secret }));
    expect(res.status).toBe(429);
    const retryAfter = Number(res.headers.get("retry-after"));
    expect(retryAfter).toBeGreaterThanOrEqual(28);
    expect(retryAfter).toBeLessThanOrEqual(31);
  });
});
