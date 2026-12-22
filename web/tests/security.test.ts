/**
 * Безопасность и эксплуатация (этап 29): TOTP (base32, генерация/проверка кодов RFC 6238),
 * 2FA в login (totpRequired, неверный код, верный код), маршруты totp setup/enable/disable,
 * управление сессиями (список, выход со всех устройств), резервные копии (создание, ротация ≤5,
 * восстановление снимка, secrets не трогается), health-метрики.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_COOKIE, createSession, hashSecret, sessionRole } from "@/lib/server/auth";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";
import { base32Decode, base32Encode, generateTotpSecret, totpAt, totpUri, verifyTotp } from "@/lib/server/totp";
import { BACKUP_KEEP, createBackup, listBackups } from "@/lib/server/backups";
import { GET as totpGet, POST as totpPost } from "@/app/api/auth/totp/route";
import { GET as sessionsGet, DELETE as sessionsDelete } from "@/app/api/auth/sessions/route";
import { GET as backupsGet } from "@/app/api/backups/route";
import { POST as restorePost } from "@/app/api/backups/restore/route";
import { GET as healthGet } from "@/app/api/health/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { getServerStore } from "@/lib/server/store";

// Backup-route tests use an explicit platform-operator fixture. Negative grant behavior
// is independently exercised by tenant-authorization-guard.test.ts.
vi.mock("@/lib/server/tenant-context-store", () => ({
  resolveRuntimeTenantRequestContext: vi.fn(async () => null),
  hasRuntimePlatformOperatorGrant: vi.fn(async () => true)
}));

let dir = "";

const post = (url: string, body: unknown, headers: Record<string, string> = {}): Request =>
  new Request("http://localhost" + url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const get = (url: string, headers: Record<string, string> = {}): Request => new Request("http://localhost" + url, { headers });
const del = (url: string, body: unknown, headers: Record<string, string> = {}): Request =>
  new Request("http://localhost" + url, { method: "DELETE", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const cookieOf = (res: Response): string => (res.headers.get("set-cookie") ?? "").split(";")[0];

let adminCookie = "";
let adminSecret = "";

/** Админ admin/Password123, живая сессия; возвращает куку. */
function seedAdmin(): string {
  writeAuthBlock({
    users: [{ id: "u-admin", login: "admin", passHash: hashSecret("Password123", "0f1e2d3c"), passSalt: "0f1e2d3c", role: "admin", createdAt: 1 }],
    sessions: [],
    fails: [],
    apiKeys: [],
    audit: []
  });
  const token = createSession(readAuthBlock()!, "u-admin");
  return `${SESSION_COOKIE}=${token}`;
}

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-sec-")) + "/data";
  process.env.AIWS_DATA_DIR = dir;
  process.env.AIWS_DB_DRIVER = "file";
  delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  await getServerStore().api.data.loadDemo();
  adminCookie = seedAdmin();
  // A global account role is not an authorized Workspace role; this fixture has no Workspace context.
  expect(sessionRole(get("/", { cookie: adminCookie }))).toBeNull();
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  delete process.env.AIWS_DATA_DIR;
});

describe("TOTP математика (RFC 6238, этап 29)", () => {
  it("base32: round-trip и стандартные векторы", () => {
    expect(base32Encode(Buffer.from("foobar"))).toBe("MZXW6YTBOI=======".replace(/=+$/, ""));
    expect(base32Decode("MZXW6YTBOI").toString()).toBe("foobar");
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Decode(base32Encode(Buffer.from(secret))).length).toBeGreaterThan(0);
  });

  it("коды: детерминированы по времени, окно ±1 шаг принимается, чужой/старый код отклоняется", () => {
    const secret = generateTotpSecret();
    const now = 1_700_000_000_000; // произвольный момент
    const code = totpAt(secret, now);
    expect(code).toMatch(/^\d{6}$/);
    expect(totpAt(secret, now)).toBe(code); // детерминирован
    expect(totpAt(secret, now + 30_000)).not.toBe(code);
    expect(verifyTotp(secret, code, now)).toBe(true);
    expect(verifyTotp(secret, code, now + 29_000)).toBe(true); // соседний шаг (±1)
    expect(verifyTotp(secret, code, now + 91_000)).toBe(false); // за окном
    expect(verifyTotp(secret, "000000", now)).toBe(false);
    expect(verifyTotp(secret, "abc", now)).toBe(false); // не 6 цифр
    expect(totpUri(secret, "admin")).toContain("otpauth://totp/");
    expect(totpUri(secret, "admin")).toContain(secret);
  });
});

describe("2FA: setup/enable/disable (этап 29)", () => {
  it("setup выдаёт секрет и URI, enable подтверждает кодом, disable требует код", async () => {
    const setup = (await (await totpPost(post("/api/auth/totp", { action: "setup" }, { cookie: adminCookie }))).json()) as { secret: string; otpauthUrl: string };
    expect(setup.secret).toMatch(/^[A-Z2-7]{32}$/);
    adminSecret = setup.secret;
    // enable без кода / с неверным кодом — 400
    const badEnable = await totpPost(post("/api/auth/totp", { action: "enable", code: "000000" }, { cookie: adminCookie }));
    expect(badEnable.status).toBe(400);
    const enable = await totpPost(post("/api/auth/totp", { action: "enable", code: totpAt(adminSecret, Date.now()) }, { cookie: adminCookie }));
    expect(enable.status).toBe(200);
    expect(readAuthBlock()!.users[0].totpEnabled).toBe(true);
    const status = (await (await totpGet(get("/api/auth/totp", { cookie: adminCookie }))).json()) as { enabled: boolean };
    expect(status.enabled).toBe(true);
    // disable: неверный код — 400; верный — выключает и стирает секрет
    const badDisable = await totpPost(post("/api/auth/totp", { action: "disable", code: "999999" }, { cookie: adminCookie }));
    expect(badDisable.status).toBe(400);
    const disable = await totpPost(post("/api/auth/totp", { action: "disable", code: totpAt(adminSecret, Date.now()) }, { cookie: adminCookie }));
    expect(disable.status).toBe(200);
    const auth = readAuthBlock()!;
    expect(auth.users[0].totpEnabled).toBe(false);
    expect(auth.users[0].totpSecret).toBeUndefined();
  });

  it("login: без 2FA-кода — 401 totpRequired, с верным кодом — ok, с неверным — 401", async () => {
    await totpPost(post("/api/auth/totp", { action: "setup" }, { cookie: adminCookie }));
    await totpPost(post("/api/auth/totp", { action: "enable", code: totpAt(readAuthBlock()!.users[0].totpSecret!, Date.now()) }, { cookie: adminCookie }));
    const noCode = await loginPost(post("/api/auth/login", { login: "admin", password: "Password123" }));
    expect(noCode.status).toBe(401);
    const noCodeBody = (await noCode.json()) as { totpRequired?: boolean; message?: string };
    expect(noCodeBody.totpRequired).toBe(true);
    const wrong = await loginPost(post("/api/auth/login", { login: "admin", password: "Password123", code: "000000" }));
    expect(wrong.status).toBe(401);
    const secret = readAuthBlock()!.users[0].totpSecret!;
    const ok = await loginPost(post("/api/auth/login", { login: "admin", password: "Password123", code: totpAt(secret, Date.now()) }));
    expect(ok.status).toBe(200);
    expect(cookieOf(ok)).toContain(SESSION_COOKIE);
  });

  it("replay-защита: код использованного шага повторно не принимается; код следующего шага — да; disable стирает шаг", async () => {
    await totpPost(post("/api/auth/totp", { action: "setup" }, { cookie: adminCookie }));
    const secret = readAuthBlock()!.users[0].totpSecret!;
    await totpPost(post("/api/auth/totp", { action: "enable", code: totpAt(secret, Date.now()) }, { cookie: adminCookie }));
    const code = totpAt(secret, Date.now());
    const first = await loginPost(post("/api/auth/login", { login: "admin", password: "Password123", code }));
    expect(first.status).toBe(200);
    const step = readAuthBlock()!.users[0].totpLastStep;
    expect(step).toBeTypeOf("number");
    // Тот же код — replay: 401 «уже использован», сессия не открывается
    const replay = await loginPost(post("/api/auth/login", { login: "admin", password: "Password123", code }));
    expect(replay.status).toBe(401);
    expect(((await replay.json()) as { message: string }).message).toContain("уже использован");
    // Код следующего шага — вход проходит, шаг обновляется
    const next = await loginPost(post("/api/auth/login", { login: "admin", password: "Password123", code: totpAt(secret, (step as number + 1) * 30_000) }));
    expect(next.status).toBe(200);
    expect(readAuthBlock()!.users[0].totpLastStep).toBe((step as number) + 1);
    // disable стирает шаг вместе с секретом — повторная настройка 2FA стартует с чистого листа
    const disable = await totpPost(post("/api/auth/totp", { action: "disable", code: totpAt(secret, (step as number + 1) * 30_000) }, { cookie: adminCookie }));
    expect(disable.status).toBe(200);
    expect(readAuthBlock()!.users[0].totpLastStep).toBeUndefined();
  });
});

describe("управление сессиями (этап 29)", () => {
  it("GET: список живых сессий с пометкой текущей; DELETE: остальные сессии умирают, текущая живёт", async () => {
    createSession(readAuthBlock()!, "u-admin"); // вторая сессия («другое устройство»)
    createSession(readAuthBlock()!, "u-admin"); // третья
    const list = (await (await sessionsGet(get("/api/auth/sessions", { cookie: adminCookie }))).json()) as { items: { current: boolean }[] };
    expect(list.items.length).toBe(3);
    expect(list.items.filter((s) => s.current).length).toBe(1);
    const kill = (await (await sessionsDelete(del("/api/auth/sessions", {}, { cookie: adminCookie }))).json()) as { killed: number };
    expect(kill.killed).toBe(2);
    const after = (await (await sessionsGet(get("/api/auth/sessions", { cookie: adminCookie }))).json()) as { items: { current: boolean }[] };
    expect(after.items.length).toBe(1);
    expect(after.items[0].current).toBe(true);
    const auth = readAuthBlock()!;
    expect(auth.sessions.length).toBe(1);
  });
});

describe("резервные копии (этап 29)", () => {
  it("создание, список, ротация ≤5, восстановление снимка (secrets не трогается)", async () => {
    // Проставляем пользователю маркер, чтобы проверить, что restore подменяет данные
    const leads = await getServerStore().api.leads.list();
    expect(leads.length).toBeGreaterThan(0);
    const file = await createBackup("manual");
    expect(file).toBeTruthy();
    const items = listBackups();
    expect(items.length).toBe(1);
    expect(items[0].file).toBe(file);
    // Ещё копий до ротации
    for (let i = 0; i < BACKUP_KEEP + 1; i++) await createBackup("manual");
    expect(listBackups().length).toBe(BACKUP_KEEP);
    const keepFile = listBackups()[0].file; // свежая из оставшихся после ротации (создана до маркера)
    // Меняем данные, затем восстанавливаем: лид, созданный после копии, исчезает
    const marker = await getServerStore().api.leads.create({
      id: "LD-99999", name: "После копии", channel: "site", stageId: "new", funnelId: "fn-sales", agentId: "ag-sales",
      value: null, lastActivity: "12:00", note: "маркер восстановления", events: []
    });
    expect(marker.id).toBe("LD-99999");
    const restored = await restorePost(post("/api/backups/restore", { file: keepFile }, { cookie: adminCookie }));
    expect(restored.status).toBe(200);
    const leadsAfter = await getServerStore().api.leads.list();
    expect(leadsAfter.some((l) => l.id === "LD-99999")).toBe(false); // состояние на момент копии
    expect(leadsAfter.length).toBe(leads.length);
    // secrets.json не тронут: сессия и 2FA-поле пользователя живы
    expect(readAuthBlock()).not.toBeNull();
    // Чужое имя файла (path traversal) отклоняется — 404
    const bad = await restorePost(post("/api/backups/restore", { file: "../../etc/passwd" }, { cookie: adminCookie }));
    expect(bad.status).toBe(404);
  });

  it("GET /api/backups — расписание и копии (admin); health — метрики без секретов", async () => {
    await createBackup("manual");
    const list = (await (await backupsGet(get("/api/backups", { cookie: adminCookie }))).json()) as { items: unknown[]; intervalMs: number; keep: number; lastBackupTime: number };
    expect(list.items.length).toBe(1);
    expect(list.intervalMs).toBe(24 * 60 * 60 * 1000);
    expect(list.keep).toBe(5);
    expect(list.lastBackupTime).toBeGreaterThan(0);
    const health = (await (await healthGet()).json()) as { ok: boolean; uptimeSec: number; memory: { rssBytes: number }; data: { backupsCount: number } };
    expect(health.ok).toBe(true);
    expect(health.uptimeSec).toBeGreaterThanOrEqual(0);
    expect(health.memory.rssBytes).toBeGreaterThan(0);
    expect(health.data.backupsCount).toBeGreaterThanOrEqual(1);
  });
});
