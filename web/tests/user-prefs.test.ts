import fs from "node:fs";
import { mkdirSync, mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { DELETE as deletePrefRoute, GET as getPrefRoute, PUT as putPrefRoute } from "@/app/api/user-prefs/[key]/route";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { POST as bootstrapRoute } from "@/app/api/auth/bootstrap/route";
import { POST as usersCreateRoute } from "@/app/api/auth/users/route";
import { getServerStore } from "@/lib/server/store";
import { defaultNavLayout } from "@/lib/nav-layout";

/**
 * API пользовательских настроек (раунд 3): /api/user-prefs/nav-layout. Идентификатор
 * пользователя — только из сессии; без сессии 401; пользователь A не видит и не может
 * перезаписать раскладку B; невалидное тело 400; тело больше 16 КБ 413; повторный GET
 * возвращает сохранённое; удаление возвращает к значениям по умолчанию.
 */

const tempDirs: string[] = [];
afterAll(() => {
  for (const d of tempDirs) fs.rmSync(d, { recursive: true, force: true });
});

const ctx = (key: string) => ({ params: Promise.resolve({ key }) });
const req = (method: string, body?: unknown, cookie?: string): Request =>
  new Request("http://localhost/api/user-prefs/nav-layout", {
    method,
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
const reqText = (method: string, text: string, cookie?: string): Request =>
  new Request("http://localhost/api/user-prefs/nav-layout", { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: text });
const cookieOf = (res: Response): string => (res.headers.get("set-cookie") ?? "").split(";")[0];

/** layout с одним отличием: переименованная группа «Клиенты». */
const layoutA = (): unknown => ({
  version: 1,
  groups: [{ id: "clients", label: "Мои клиенты", items: [{ id: "leads", label: "Лиды" }, { id: "docs", label: "Документы" }] }]
});
const layoutB = (): unknown => ({
  version: 1,
  groups: [{ id: "work", label: "Работа", items: [{ id: "tasks", label: "Задачи" }, { id: "calendar", label: "Календарь" }] }]
});

/** Админ + менеджер (вторая учётная запись); возвращает куки обоих входов. */
async function seedUsers(): Promise<{ admin: string; other: string }> {
  const boot = await bootstrapRoute(req("POST", { login: "admin", password: "Password123", password2: "Password123" }));
  expect(boot.status).toBe(200);
  const create = await usersCreateRoute(req("POST", { login: "manager1", password: "Password123", password2: "Password123", role: "manager" }, cookieOf(boot)));
  expect(create.status).toBe(201);
  const login = await loginRoute(req("POST", { login: "manager1", password: "Password123" }));
  expect(login.status).toBe(200);
  return { admin: cookieOf(boot), other: cookieOf(login) };
}

describe("user-prefs API (раунд 3)", () => {
  let cookies: { admin: string; other: string };

  beforeEach(async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "aiws-user-prefs-"));
    tempDirs.push(dir);
    process.env.AIWS_DATA_DIR = dir;
    delete process.env.AIWS_DB_DRIVER; // sqlite — дефолт
    mkdirSync(dir, { recursive: true });
    delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
    getServerStore().setFaults({ fail: false, latencyMs: 0 });
    cookies = await seedUsers();
  });

  it("без сессии — 401 на GET, PUT и DELETE (идентификатор только из сессии)", async () => {
    expect((await getPrefRoute(req("GET"), ctx("nav-layout"))).status).toBe(401);
    expect((await putPrefRoute(reqText("PUT", JSON.stringify(layoutA())), ctx("nav-layout"))).status).toBe(401);
    expect((await deletePrefRoute(req("DELETE"), ctx("nav-layout"))).status).toBe(401);
  });

  it("пользователь A сохраняет раскладку, пользователь B её не видит и не может перезаписать чужую", async () => {
    const put = await putPrefRoute(reqText("PUT", JSON.stringify(layoutA()), cookies.admin), ctx("nav-layout"));
    expect(put.status).toBe(200);
    const saved = (await put.json()) as { value: { groups: { label: string }[] }; updatedAt: string };
    expect(saved.value.groups[0]!.label).toBe("Мои клиенты");
    expect(saved.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/); // updated_at ставит сервер

    // B видит пусто, сохраняет своё; A по-прежнему видит своё
    const getB1 = await getPrefRoute(req("GET", undefined, cookies.other), ctx("nav-layout"));
    expect(((await getB1.json()) as { value: unknown }).value).toBeNull();
    expect((await putPrefRoute(reqText("PUT", JSON.stringify(layoutB()), cookies.other), ctx("nav-layout"))).status).toBe(200);
    const getB2 = await getPrefRoute(req("GET", undefined, cookies.other), ctx("nav-layout"));
    expect(((await getB2.json()) as { value: { groups: { label: string }[] } }).value.groups[0]!.label).toBe("Работа");
    const getA = await getPrefRoute(req("GET", undefined, cookies.admin), ctx("nav-layout"));
    expect(((await getA.json()) as { value: { groups: { label: string }[] } }).value.groups[0]!.label).toBe("Мои клиенты");
  });

  it("невалидное тело — 400 (та же zod-схема, что у клиента); неизвестная версия схемы тоже", async () => {
    expect((await putPrefRoute(reqText("PUT", JSON.stringify({ version: 2, groups: [] }), cookies.admin), ctx("nav-layout"))).status).toBe(400);
    expect((await putPrefRoute(reqText("PUT", JSON.stringify({ version: 1, groups: "oops" }), cookies.admin), ctx("nav-layout"))).status).toBe(400);
    expect((await putPrefRoute(reqText("PUT", "не JSON", cookies.admin), ctx("nav-layout"))).status).toBe(400);
  });

  it("тело больше 16 КБ — 413", async () => {
    const big = {
      version: 1,
      groups: Array.from({ length: 20 }, (_, i) => ({
        id: `g${i}`,
        label: "пад".repeat(20),
        items: Array.from({ length: 40 }, (_, j) => ({ id: `i-${i}-${j}`, label: "з".repeat(120) }))
      }))
    };
    expect(JSON.stringify(big).length).toBeGreaterThan(16 * 1024);
    expect((await putPrefRoute(reqText("PUT", JSON.stringify(big), cookies.admin), ctx("nav-layout"))).status).toBe(413);
  });

  it("повторный GET возвращает то, что сохранено; удаление возвращает значения по умолчанию", async () => {
    await putPrefRoute(reqText("PUT", JSON.stringify(layoutA()), cookies.admin), ctx("nav-layout"));
    const get1 = await getPrefRoute(req("GET", undefined, cookies.admin), ctx("nav-layout"));
    expect(get1.status).toBe(200);
    const first = (await get1.json()) as { value: unknown };
    const get2 = await getPrefRoute(req("GET", undefined, cookies.admin), ctx("nav-layout"));
    expect((await get2.json()) as unknown).toEqual(first);
    expect(first.value).toEqual(layoutA());

    expect((await deletePrefRoute(req("DELETE", undefined, cookies.admin), ctx("nav-layout"))).status).toBe(200);
    const after = await getPrefRoute(req("GET", undefined, cookies.admin), ctx("nav-layout"));
    expect(((await after.json()) as { value: unknown }).value).toBeNull(); // клиент отдаст defaultNavLayout()
    expect(defaultNavLayout().version).toBe(1);
  });

  it("неизвестный ключ настройки — 404", async () => {
    expect((await getPrefRoute(req("GET", undefined, cookies.admin), ctx("theme"))).status).toBe(404);
  });

  it("USER_PREFS входит в экспорт и восстанавливается импортом", async () => {
    await putPrefRoute(reqText("PUT", JSON.stringify(layoutA()), cookies.admin), ctx("nav-layout"));
    const { exportSnapshotWithPrefs, importSnapshotWithPrefs } = await import("@/lib/server/prefs");
    const snapshot = JSON.parse(await exportSnapshotWithPrefs()) as { USER_PREFS: unknown[] };
    expect(snapshot.USER_PREFS.length).toBe(1);
    // заменяем настройки другим снимком (чужой userId не должен попасть в записи админа)
    const replaced = { ...snapshot, USER_PREFS: [{ userId: "someone-else", key: "nav-layout", value: layoutB(), updatedAt: "2026-01-01T00:00:00Z" }] };
    const { acceptedPrefs } = await importSnapshotWithPrefs(JSON.stringify(replaced));
    expect(acceptedPrefs).toBe(1);
    const getA = await getPrefRoute(req("GET", undefined, cookies.admin), ctx("nav-layout"));
    expect(((await getA.json()) as { value: unknown }).value).toBeNull(); // чужая запись — не моя
    const getOther = await getPrefRoute(req("GET", undefined, cookies.other), ctx("nav-layout"));
    expect(((await getOther.json()) as { value: unknown }).value).toBeNull(); // и не моего соседа
  });
});
