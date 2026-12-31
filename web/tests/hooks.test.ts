import fs from "node:fs";
import { mkdirSync, mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { enterWorkspaceContext } from "@/lib/server/workspaces/context";
import { GET as listHooks, POST as createHookRoute } from "@/app/api/hooks/route";
import { DELETE as deleteHookRoute, GET as getHook, PATCH as patchHook } from "@/app/api/hooks/[id]/route";
import { POST as receiveHook } from "@/app/api/hook/[id]/route";
import { getServerStore } from "@/lib/server/store";
import { hookById, hookSecretMatches, MAX_HOOKS, readHooksBlock } from "@/lib/server/hooks";

vi.mock("@/lib/server/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/auth")>();
  return {
    ...actual,
    withTenantWorkspace: async (
      _req: Request,
      _required: "admin" | "manager" | undefined,
      handler: (context: import("@/lib/server/tenant-context").TenantRequestContext) => unknown
    ) => handler({
      userId: "test-tenant-user",
      workspaceId: "ws-hooks-test",
      tenantId: "tenant-test",
      tenantRole: "tenant_admin",
      workspaceRole: "admin"
    } as import("@/lib/server/tenant-context").TenantRequestContext),
    withRequiredTenantWorkspace: async (
      _req: Request,
      _required: "admin" | "manager" | undefined,
      handler: (context: import("@/lib/server/tenant-context").TenantRequestContext) => unknown
    ) => handler({
      userId: "test-tenant-user",
      workspaceId: "ws-hooks-test",
      tenantId: "tenant-test",
      tenantRole: "tenant_admin",
      workspaceRole: "admin"
    } as import("@/lib/server/tenant-context").TenantRequestContext)
  };
});

vi.mock("@/lib/server/workspaces", async (importOriginal) => {
  const { withApprovedPublicRouteFixture } = await import("./helpers/public-route-tenant-fixture");
  return withApprovedPublicRouteFixture(importOriginal);
});

/**
 * Входящие вебхуки (этап 34): создание с одноразовым секретом, маска в списках, публичный
 * приём POST /api/hook/<id> (404 неизвестный, 409 выключен, 401 неверный/нет секрета,
 * 400 не-JSON, 413 велико, 200 → событие hook.received в колокольчик), статусы в блоке hooks.
 */

const tempDirs: string[] = [];
afterAll(() => {
  for (const d of tempDirs) fs.rmSync(d, { recursive: true, force: true });
});

const req = (method: string, body?: unknown, headers?: Record<string, string>): Request =>
  new Request("http://localhost/api/hooks", {
    method,
    headers: { "content-type": "application/json", ...headers },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
const rawReq = (method: string, text: string, headers?: Record<string, string>): Request =>
  new Request("http://localhost/api/hooks", { method, headers: { ...headers }, body: text });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

describe("входящие вебхуки (этап 34)", () => {
  beforeEach(async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "aiws-hooks-"));
    tempDirs.push(dir);
    process.env.AIWS_DATA_DIR = dir;
    delete process.env.AIWS_DB_DRIVER;
    mkdirSync(dir, { recursive: true });
    delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
    getServerStore().setFaults({ fail: false, latencyMs: 0 });
    enterWorkspaceContext("ws-hooks-test");
  });

  it("создание: 201, секрет только в ответе; списки — только маска", async () => {
    const created = await createHookRoute(req("POST", { name: "Заявки с лендинга" }));
    expect(created.status).toBe(201);
    const hook = (await created.json()) as { id: string; secret: string; enabled?: boolean };
    expect(hook.id).toMatch(/^hook-/);
    expect(hook.secret).toMatch(/^whk_[0-9a-f]{32}$/);
    expect(hook.enabled).toBe(true);

    const list = (await (await listHooks(req("GET"))).json()) as { hooks: Array<{ secret?: string; secretMasked: string }> };
    expect(list.hooks).toHaveLength(1);
    expect(list.hooks[0].secret).toBeUndefined();
    expect(list.hooks[0].secretMasked).toBe(`••••${hook.secret.slice(-4)}`);

    const card = (await (await getHook(req("GET"), ctx(hook.id))).json()) as { secret?: string; secretMasked: string };
    expect(card.secret).toBeUndefined();
    expect(card.secretMasked.startsWith("••••")).toBe(true);
  });

  it("пустое имя — 400; неизвестный id — 404", async () => {
    expect((await createHookRoute(req("POST", { name: "  " }))).status).toBe(400);
    expect((await createHookRoute(req("POST", {}))).status).toBe(400);
    expect((await getHook(req("GET"), ctx("hook-nope"))).status).toBe(404);
  });

  it("лимит: MAX_HOOKS созданий успешны, следующий — 409", async () => {
    for (let i = 0; i < MAX_HOOKS; i++) {
      expect((await createHookRoute(req("POST", { name: `Хук ${i}` }))).status).toBe(201);
    }
    expect((await createHookRoute(req("POST", { name: "Лишний" }))).status).toBe(409);
    expect(readHooksBlock().hooks).toHaveLength(MAX_HOOKS);
  });

  it("приём: секрет обязателен (401), верный — 200 и событие hook.received в колокольчике", async () => {
    const hook = (await (await createHookRoute(req("POST", { name: "Лендинг" }))).json()) as { id: string; secret: string };
    expect((await receiveHook(rawReq("POST", "{}"), ctx(hook.id))).status).toBe(401);
    expect((await receiveHook(rawReq("POST", "{}", { "x-webhook-secret": "whk_wrong00000000000000000000" }), ctx(hook.id))).status).toBe(401);
    // верный секрет через Bearer — тоже работает
    expect((await receiveHook(rawReq("POST", "{}", { authorization: `Bearer ${hook.secret}` }), ctx(hook.id))).status).toBe(200);
    const ok = await receiveHook(rawReq("POST", '{"name":"Клиент из формы","from":"Лендинг"}', { "x-webhook-secret": hook.secret }), ctx(hook.id));
    expect(ok.status).toBe(200);
    const notes = await getServerStore().api.notifications.list();
    const received = notes.filter((n) => n.type === "hook.received");
    expect(received.length).toBe(2);
    expect(received[0].text).toContain("«Лендинг» получен");
    const stored = hookById(hook.id);
    expect(stored?.lastStatus).toBe(200);
    expect(stored?.lastReceivedAt).toBeGreaterThan(0);
  });

  it("приём: не-JSON — 400, большое тело — 413, выключенный — 409, неизвестный — 404", async () => {
    const hook = (await (await createHookRoute(req("POST", { name: "Х" }))).json()) as { id: string; secret: string };
    const h = { "x-webhook-secret": hook.secret };
    expect((await receiveHook(rawReq("POST", "не json", h), ctx(hook.id))).status).toBe(400);
    expect((await receiveHook(rawReq("POST", '"' + "x".repeat(300_000) + '"', h), ctx(hook.id))).status).toBe(413);
    expect((await receiveHook(rawReq("POST", "{}", h), ctx("hook-нет"))).status).toBe(404);
    const patched = await patchHook(req("PATCH", { enabled: false }), ctx(hook.id));
    expect(patched.status).toBe(200);
    expect((await receiveHook(rawReq("POST", "{}", h), ctx(hook.id))).status).toBe(409);
    const stored = hookById(hook.id);
    expect(stored?.lastStatus).toBe(409);
    expect(stored?.lastError?.message).toContain("выключен");
  });

  it("секрет сравнивается постоянно (timingSafe) и патч имени работает; удаление — 404 после", async () => {
    const hook = (await (await createHookRoute(req("POST", { name: "А" }))).json()) as { id: string; secret: string };
    expect(hookSecretMatches(hook.secret, hook.secret)).toBe(true);
    expect(hookSecretMatches("whk_совсем-другой", hook.secret)).toBe(false);
    const patched = (await (await patchHook(req("PATCH", { name: "Б" }), ctx(hook.id))).json()) as { name: string };
    expect(patched.name).toBe("Б");
    expect((await patchHook(req("PATCH", { enabled: "да" }), ctx(hook.id))).status).toBe(400);
    expect((await deleteHookRoute(req("DELETE"), ctx(hook.id))).status).toBe(200);
    expect((await getHook(req("GET"), ctx(hook.id))).status).toBe(404);
    expect((await deleteHookRoute(req("DELETE"), ctx(hook.id))).status).toBe(404);
  });
});
