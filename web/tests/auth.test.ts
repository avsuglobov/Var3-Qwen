import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as statusRoute } from "@/app/api/auth/status/route";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { POST as logoutRoute } from "@/app/api/auth/logout/route";
import { POST as workspaceSwitchRoute } from "@/app/api/workspaces/switch/route";
import { POST as bootstrapRoute } from "@/app/api/auth/bootstrap/route";
import { POST as apiKeyCreateRoute } from "@/app/api/api-keys/route";
import { GET as apiKeysListRoute } from "@/app/api/api-keys/route";
import { PATCH as apiKeyPatchRoute, DELETE as apiKeyDeleteRoute } from "@/app/api/api-keys/[id]/route";
import { GET as usersListRoute, POST as usersCreateRoute } from "@/app/api/auth/users/route";
import { PATCH as userPatchRoute, DELETE as userDeleteRoute } from "@/app/api/auth/users/[id]/route";
import { SESSION_COOKIE, SESSION_TTL_MS, createSession, guardApi, hashSecret, newSalt, validateLogin, validatePassword, verifySecret } from "@/lib/server/auth";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";
import { resolveRuntimeTenantRequestContext, hasRuntimePlatformOperatorGrant } from "@/lib/server/tenant-context-store";
import { enterWorkspaceContext, workspaceContext } from "@/lib/server/workspaces/context";

/** Legacy auth unit tests use a deterministic Tenant-store fixture; production uses PostgreSQL. */
vi.mock("@/lib/server/tenant-context-store", () => ({
  resolveRuntimeTenantRequestContext: vi.fn(async (userId: string, workspaceId: string) => {
    const { readAuthBlock } = await import("@/lib/server/secrets");
    const user = readAuthBlock()?.users.find((candidate) => candidate.id === userId);
    if (!user) return null;
    return {
      userId,
      tenantId: "",
      workspaceId,
      tenantRole: "tenant_admin",
      workspaceRole: user.role,
      scopeGenerationEpoch: 1
    };
  }),
  hasRuntimePlatformOperatorGrant: vi.fn(async () => false)
}));

/* Этап 18 — аккаунты и роли: вход по логину/паролю вместо общего PIN. Проверяются guard
   (без блока auth — открыт, без сессии — 401, viewer — 403 на запись, админ-группа — 403
   не-админам), bootstrap первого админа (валидация пароля, PIN-миграция, отключение PIN),
   login (задержка при ошибке, lockout 5/15), logout, лимит сессий и совместимость со
   старым secrets.json. Обработчики те же, что вызываются `next start`. */

let dataDir: string;
beforeEach(() => {
  dataDir = mkdtempSync(path.join(os.tmpdir(), "aiws-auth-"));
  process.env.AIWS_DATA_DIR = dataDir;
  vi.mocked(hasRuntimePlatformOperatorGrant).mockResolvedValue(false);
});
afterEach(() => {
  rmSync(dataDir, { recursive: true, force: true });
  delete process.env.AIWS_DATA_DIR;
  enterWorkspaceContext("default", { userId: null, role: null });
});

const post = (url: string, body: unknown, cookie?: string): Request =>
  new Request("http://localhost" + url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body)
  });
const patch = (url: string, body: unknown, cookie: string): Request =>
  new Request("http://localhost" + url, { method: "PATCH", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) });
const get = (url: string, cookie?: string): Request =>
  new Request("http://localhost" + url, cookie ? { headers: { cookie } } : undefined);
const cookieOf = (res: Response): string => {
  const cookie = (res.headers.get("set-cookie") ?? "").split(";")[0];
  const token = cookie.startsWith("aiws_session=") ? cookie.slice("aiws_session=".length) : "";
  const auth = readAuthBlock();
  // Explicit test-only Tenant fixture: legacy bootstrap/login sessions are assigned to a
  // synthetic client Workspace so these route tests exercise Tenant authorization, not default.
  if (auth && token) {
    writeAuthBlock({
      ...auth,
      sessions: auth.sessions.map((session) =>
        session.token === token ? { ...session, workspaceId: "ws-auth-test" } : session
      )
    });
  }
  return cookie;
};
const del = (url: string, cookie: string): Request =>
  new Request("http://localhost" + url, { method: "DELETE", headers: { cookie } });

/** Создаёт админа + пользователя с заданной ролью; возвращает куки обоих входов. */
async function seedUsers(): Promise<{ admin: string; other: string; otherId: string }> {
  // Global account provisioning is platform-operator-only; Tenant Admin is not sufficient.
  vi.mocked(hasRuntimePlatformOperatorGrant).mockResolvedValue(true);
  const boot = await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "Password123", password2: "Password123" }));
  expect(boot.status).toBe(200);
  const create = await usersCreateRoute(post("/api/auth/users", { login: "viewer1", password: "Password123", password2: "Password123", role: "viewer" }, cookieOf(boot)));
  expect(create.status).toBe(201);
  const created = (await create.json()) as { id: string };
  const otherLogin = await loginRoute(post("/api/auth/login", { login: "viewer1", password: "Password123" }));
  return { admin: cookieOf(boot), other: cookieOf(otherLogin), otherId: created.id };
}

describe("W-3.1 tenant isolation and role authority", () => {
  it("allows Tenant Admin to switch to an approved Tenant Workspace without a legacy workspace_members row", async () => {
    const boot = await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "Password123", password2: "Password123" }));
    const cookie = cookieOf(boot);
    const userId = readAuthBlock()!.users[0]!.id;
    vi.mocked(resolveRuntimeTenantRequestContext).mockResolvedValueOnce({
      userId,
      tenantId: "00000000-0000-4000-8000-000000000001",
      workspaceId: "ws-tenant-admin-only",
      tenantRole: "tenant_admin",
      workspaceRole: "admin",
      scopeGenerationEpoch: 1
    });
    const switched = await workspaceSwitchRoute(post("/api/workspaces/switch", { workspaceId: "ws-tenant-admin-only" }, cookie));
    expect(switched.status).toBe(200);
    expect((await switched.json()).activeWorkspaceId).toBe("ws-tenant-admin-only");
    expect(readAuthBlock()?.sessions.find((session) => session.token === cookie.split("=")[1])?.workspaceId).toBe("ws-tenant-admin-only");
  });

  it("denies a logged-in user with no explicit Workspace instead of entering default", async () => {
    const boot = await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "Password123", password2: "Password123" }));
    expect(boot.status).toBe(200);
    const auth = readAuthBlock()!;
    const token = createSession(auth, auth.users[0]!.id);
    const denied = await guardApi(get("/api/leads", `aiws_session=${token}`));
    expect(denied?.status).toBe(403);
  });

  it("uses the durable Tenant role after authorization even when the legacy membership cache is cold", async () => {
    const boot = await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "Password123", password2: "Password123" }));
    const cookie = cookieOf(boot);
    vi.mocked(resolveRuntimeTenantRequestContext).mockResolvedValueOnce({
      userId: readAuthBlock()!.users[0]!.id,
      tenantId: "00000000-0000-4000-8000-000000000001",
      workspaceId: "ws-auth-test",
      tenantRole: "member",
      workspaceRole: "viewer",
      scopeGenerationEpoch: 1
    });
    expect(await guardApi(get("/api/leads", cookie))).toBeNull();
    expect(workspaceContext()?.role).toBe("viewer");
  });

  it("denies global user administration to a Tenant Admin without an independent platform-operator grant", async () => {
    const boot = await bootstrapRoute(post("/api/auth/bootstrap", {
      login: "tenant-admin",
      password: "Password123",
      password2: "Password123"
    }));
    const cookie = cookieOf(boot);
    vi.mocked(hasRuntimePlatformOperatorGrant).mockResolvedValue(false);

    expect((await usersListRoute(get("/api/auth/users", cookie))).status).toBe(403);
    expect((await usersCreateRoute(post("/api/auth/users", {
      login: "cross-tenant-user",
      password: "Password123",
      password2: "Password123",
      role: "viewer"
    }, cookie))).status).toBe(403);
  });

  it("does not expose password hashes, salts, or backup-code hashes from user APIs", async () => {
    const { admin } = await seedUsers();
    const listed = await usersListRoute(get("/api/auth/users", admin));
    expect(listed.status).toBe(200);
    const listBody = await listed.json();
    expect(JSON.stringify(listBody)).not.toContain("passHash");
    expect(JSON.stringify(listBody)).not.toContain("passSalt");
    expect(JSON.stringify(listBody)).not.toContain("backupCodes");

    const created = await usersCreateRoute(post("/api/auth/users", {
      login: "safe-user",
      password: "Password123",
      password2: "Password123",
      role: "viewer"
    }, admin));
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody).toMatchObject({ login: "safe-user", role: "viewer" });
    expect(createdBody).not.toHaveProperty("passHash");
    expect(createdBody).not.toHaveProperty("passSalt");
    expect(createdBody).not.toHaveProperty("backupCodes");
  });
});

describe("защита API (этап 18)", () => {
  it("без блока auth guardApi пропускает запросы — открытый режим (демо и e2e)", async () => {
    expect(await guardApi(get("/api/leads"))).toBeNull();
  });

  it("bootstrap валидирует: пароль короче 10, без цифры, несовпадение подтверждения, плохой логин — 400", async () => {
    expect((await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "short1", password2: "short1" }))).status).toBe(400);
    expect((await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "onlylettersok", password2: "onlylettersok" }))).status).toBe(400);
    expect((await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "Password123", password2: "Other12345" }))).status).toBe(400);
    expect((await bootstrapRoute(post("/api/auth/bootstrap", { login: "ab", password: "Password123", password2: "Password123" }))).status).toBe(400);
  });

  it("bootstrap создаёт админа, гасит PIN-миграцию и ставит HttpOnly-куку; статус mode users", async () => {
    const res = await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "Password123", password2: "Password123" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain("HttpOnly");
    const cookie = cookieOf(res);
    const st = (await (await statusRoute(get("/api/auth/status", cookie))).json()) as { mode: string; unlocked: boolean; user: { login: string; role: string } | null };
    expect(st.mode).toBe("users");
    expect(st.unlocked).toBe(true);
    expect(st.user?.role).toBe("admin");
    expect(readAuthBlock()?.pinHash).toBeUndefined();
    const stNo = (await (await statusRoute(get("/api/auth/status"))).json()) as { unlocked: boolean; user: unknown };
    expect(stNo.unlocked).toBe(false);
    expect(stNo.user).toBeNull();
  });

  it("повторный bootstrap — 409; без сессии guardApi — 401 «Требуется вход»", async () => {
    await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "Password123", password2: "Password123" }));
    const again = await bootstrapRoute(post("/api/auth/bootstrap", { login: "root", password: "Password123", password2: "Password123" }));
    expect(again.status).toBe(409);
    const denied = await guardApi(get("/api/leads"));
    expect(denied?.status).toBe(401);
    expect(JSON.stringify(await denied?.json())).toContain("Требуется вход");
  });

  it("миграция: PIN-блок этапов 15–17 — PIN подтверждает сессию, но не выдаёт Tenant-доступ до bootstrap", async () => {
    const salt = newSalt();
    writeAuthBlock({ pinHash: hashSecret("1525", salt), pinSalt: salt, users: [], sessions: [], fails: [], apiKeys: [], audit: [] });
    let st = (await (await statusRoute(get("/api/auth/status"))).json()) as { mode: string };
    expect(st.mode).toBe("pin");
    expect((await guardApi(get("/api/leads")))?.status).toBe(401);
    const pinLogin = await loginRoute(post("/api/auth/login", { pin: "1525" }));
    expect(pinLogin.status).toBe(200);
    const pinCookie = cookieOf(pinLogin);
    expect((await guardApi(get("/api/leads", pinCookie)))?.status).toBe(403);
    const withoutPin = await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "Password123", password2: "Password123" }));
    expect(withoutPin.status).toBe(400);
    const boot = await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "Password123", password2: "Password123", pin: "1525" }, pinCookie));
    expect(boot.status).toBe(200);
    st = (await (await statusRoute(get("/api/auth/status"))).json()) as { mode: string };
    expect(st.mode).toBe("users");
    // PIN отключён: повторный вход по PIN невозможен, миграционная сессия погасла.
    expect((await loginRoute(post("/api/auth/login", { pin: "1525" }))).status).toBe(401);
    expect((await guardApi(get("/api/leads", pinCookie)))?.status).toBe(401);
    expect(await guardApi(get("/api/leads", cookieOf(boot)))).toBeNull();
  });

  it("неверный пароль — 401 с задержкой; 5 неудач — lockout на 15 минут, верный пароль тоже отклоняется", async () => {
    await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "Password123", password2: "Password123" }));
    const started = Date.now();
    const res = await loginRoute(post("/api/auth/login", { login: "admin", password: "Wrong999999" }));
    expect(res.status).toBe(401);
    expect(Date.now() - started).toBeGreaterThanOrEqual(200);
    expect(JSON.stringify(await res.json())).toContain("Неверный логин или пароль");
    let locked: Response | null = null;
    for (let i = 0; i < 4; i += 1) locked = await loginRoute(post("/api/auth/login", { login: "admin", password: "Wrong999999" }));
    expect(JSON.stringify(await locked?.json())).toContain("заблокирован");
    const evenCorrect = await loginRoute(post("/api/auth/login", { login: "admin", password: "Password123" }));
    expect(evenCorrect.status).toBe(401);
    expect(JSON.stringify(await evenCorrect.json())).toContain("заблокирован");
    // Неизвестный логин тоже копит неудачи — перебор логинов не бесплатен.
    const unknown = await loginRoute(post("/api/auth/login", { login: "ghost", password: "Whatever123" }));
    expect(unknown.status).toBe(401);
  });

  it("верный логин/пароль открывает API; logout закрывает и сбрасывает куку", async () => {
    await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "Password123", password2: "Password123" }));
    const login = await loginRoute(post("/api/auth/login", { login: "admin", password: "Password123" }));
    expect(login.status).toBe(200);
    const cookie = cookieOf(login);
    expect(await guardApi(get("/api/leads", cookie))).toBeNull();
    const out = await logoutRoute(post("/api/auth/logout", {}, cookie));
    expect(out.status).toBe(200);
    expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
    expect((await guardApi(get("/api/leads", cookie)))?.status).toBe(401);
    expect((await logoutRoute(post("/api/auth/logout", {}))).status).toBe(401);
  });

  it("viewer: GET открыт, запись — 403; админ-группа (reset) — 403 не-админам, админу доступна", async () => {
    const { admin, other } = await seedUsers();
    expect(await guardApi(get("/api/leads", other))).toBeNull();
    const write = await guardApi(post("/api/collections/leads", {}, other));
    expect(write?.status).toBe(403);
    expect(JSON.stringify(await write?.json())).toContain("только чтение");
    const adminOnly = await guardApi(post("/api/data/reset", {}, other), "admin");
    expect(adminOnly?.status).toBe(403);
    expect(await guardApi(post("/api/data/reset", {}, admin), "admin")).toBeNull();
    const managerWrite = await guardApi(post("/api/collections/leads", {}, admin));
    expect(managerWrite).toBeNull();
  });

  it("prevents a Tenant Admin from minting an API credential for another user", async () => {
    const { admin, otherId } = await seedUsers();
    const denied = await apiKeyCreateRoute(post("/api/api-keys", {
      name: "delegated-key",
      userId: otherId
    }, admin));
    expect(denied.status).toBe(403);
    expect(readAuthBlock()?.apiKeys).toHaveLength(0);

    const created = await apiKeyCreateRoute(post("/api/api-keys", {
      name: "self-key"
    }, admin));
    expect(created.status).toBe(201);
    const payload = await created.json() as { key: { userId: string; workspaceId: string }; secret: string };
    const adminId = readAuthBlock()!.users.find((user) => user.login === "admin")!.id;
    expect(payload.key.userId).toBe(adminId);
    expect(payload.key.workspaceId).toBe("ws-auth-test");
    expect(payload.secret).toMatch(/^aiws_[0-9a-f]{32}$/);
  });

  it("isolates API-key listing and mutation to the active Workspace", async () => {
    const { admin } = await seedUsers();
    const auth = readAuthBlock()!;
    const ownerId = auth.users.find((user) => user.login === "admin")!.id;
    writeAuthBlock({
      ...auth,
      apiKeys: [
        {
          id: "key-current-workspace",
          name: "current",
          userId: ownerId,
          keyHash: "a".repeat(64),
          prefix: "aiws_curr",
          createdAt: Date.now(),
          enabled: true,
          workspaceId: "ws-auth-test"
        },
        {
          id: "key-other-workspace",
          name: "other",
          userId: ownerId,
          keyHash: "b".repeat(64),
          prefix: "aiws_othr",
          createdAt: Date.now(),
          enabled: true,
          workspaceId: "ws-other-tenant"
        }
      ]
    });

    const listed = await apiKeysListRoute(get("/api/api-keys", admin));
    expect(listed.status).toBe(200);
    const payload = await listed.json() as { items: Array<{ id: string }> };
    expect(payload.items.map((item) => item.id)).toEqual(["key-current-workspace"]);

    const patchOther = await apiKeyPatchRoute(
      patch("/api/api-keys/key-other-workspace", { enabled: false }, admin),
      { params: Promise.resolve({ id: "key-other-workspace" }) }
    );
    expect(patchOther.status).toBe(404);

    const deleteOther = await apiKeyDeleteRoute(
      del("/api/api-keys/key-other-workspace", admin),
      { params: Promise.resolve({ id: "key-other-workspace" }) }
    );
    expect(deleteOther.status).toBe(404);
    expect(readAuthBlock()!.apiKeys.find((key) => key.id === "key-other-workspace")?.enabled).toBe(true);
  });

  it("PATCH роли гасит сессии пользователя; последнего админа нельзя удалить или понизить", async () => {
    const { admin, other, otherId } = await seedUsers();
    expect(await guardApi(get("/api/leads", other))).toBeNull();
    const adminId = readAuthBlock()!.users.find((u) => u.login === "admin")!.id;
    const demoteLast = await userPatchRoute(patch(`/api/auth/users/${adminId}`, { role: "manager" }, admin), { params: Promise.resolve({ id: adminId }) });
    expect(demoteLast.status).toBe(400);
    const delSelf = await userDeleteRoute(del(`/api/auth/users/${adminId}`, admin), { params: Promise.resolve({ id: adminId }) });
    expect(delSelf.status).toBe(400);
    const patchRole = await userPatchRoute(patch(`/api/auth/users/${otherId}`, { role: "manager" }, admin), { params: Promise.resolve({ id: otherId }) });
    expect(patchRole.status).toBe(200);
    // Сессии viewer1 погасли при смене роли.
    expect((await guardApi(get("/api/leads", other)))?.status).toBe(401);
    const delOther = await userDeleteRoute(del(`/api/auth/users/${otherId}`, admin), { params: Promise.resolve({ id: otherId }) });
    expect(delOther.status).toBe(200);
    expect(readAuthBlock()!.users.some((u) => u.id === otherId)).toBe(false);
  });

  it("истекшая сессия не открывает API; сессий не больше 20 (лишние вытесняются)", async () => {
    await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "Password123", password2: "Password123" }));
    const auth = readAuthBlock();
    expect(auth).not.toBeNull();
    writeAuthBlock({ ...auth!, sessions: [{ token: "a".repeat(32), userId: auth!.users[0].id, createdAt: Date.now() - SESSION_TTL_MS - 1 }] });
    expect((await guardApi(get("/api/leads", `${SESSION_COOKIE}=${"a".repeat(32)}`)))?.status).toBe(401);
    for (let i = 0; i < 25; i += 1) createSession(readAuthBlock()!, auth!.users[0].id);
    expect(readAuthBlock()!.sessions.length).toBe(20);
  });

  it("verifySecret сверяет хэш; валидация логина и пароля; старый secrets.json без блока auth читается", async () => {
    const salt = newSalt();
    expect(verifySecret("Password123", salt, hashSecret("Password123", salt))).toBe(true);
    expect(verifySecret("Other123456", salt, hashSecret("Password123", salt))).toBe(false);
    expect(validateLogin("ann.petrova")).toBe("ann.petrova");
    expect(() => validateLogin("ab")).toThrow();
    expect(validatePassword("Password123")).toBe("Password123");
    expect(() => validatePassword("nodigits-here")).toThrow();
    mkdirSync(dataDir, { recursive: true });
    writeFileSync(path.join(dataDir, "secrets.json"), JSON.stringify({ version: 1, credentials: {} }));
    expect(readAuthBlock()).toBeNull();
    expect(await guardApi(get("/api/leads"))).toBeNull();
  });
});
