import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureMasterKeyPolicy, masterKeySource, resetMasterKeyCache, resetMasterKeyPolicyWarnings } from "@/lib/server/crypto";
import {
  credentialsOf,
  decryptSecretsText,
  isEncryptedEnvelope,
  listWsSecretsIds,
  migrateSecretsFiles,
  readAuthBlock,
  saveCredentials,
  secretsPath,
  wsSecretsPath,
  writeAuthBlock
} from "@/lib/server/secrets";
import { runWithWorkspace } from "@/lib/server/workspaces/context";
import { createWorkspace } from "@/lib/server/workspaces";
import { getServerStore } from "@/lib/server/store";
import { GET as exportGet } from "@/app/api/data/export/route";
import { GET as backupsGet, POST as backupsPost } from "@/app/api/backups/route";
import { POST as wsBackupsPost } from "@/app/api/backups/workspace/route";
import { POST as bootstrapRoute } from "@/app/api/auth/bootstrap/route";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { POST as usersCreateRoute } from "@/app/api/auth/users/route";
import { POST as wsCreateRoute } from "@/app/api/workspaces/route";
import { POST as wsSwitchRoute } from "@/app/api/workspaces/switch/route";

/* Промпт 1.1, Шаг 2/3 — шифрование файлов секретов и изоляция копий. Проверяются:
   конверт {encrypted:true,v:1,iv,tag,data} на диске для secrets.json и secrets-ws/<id>.json,
   автомиграция открытых/legacy файлов, понятная ошибка при чужом AIWS_MASTER_KEY,
   политика запуска (AIWS_REQUIRE_MASTER_KEY / предупреждение production) и то, что
   экспорт/копия workspace A не содержит ни записей, ни секретов workspace B.
   Обработчики те же, что вызываются `next start`. */

const KEY_A = "aa".repeat(32); // валидный hex-64 мастер-ключ
const KEY_B = "bb".repeat(32); // другой валидный ключ (чужой для файла, зашифрованного KEY_A)

const tenantTestState = vi.hoisted(() => ({
  approvedWorkspaces: new Set<string>(["ws-legacy-test"]),
  tenantAdminUserId: null as string | null,
  operatorUserId: null as string | null
}));
vi.mock("@/lib/server/tenant-context-store", () => ({
  resolveRuntimeTenantRequestContext: vi.fn(async (userId: string, workspaceId: string) => {
    if (userId !== tenantTestState.tenantAdminUserId || !tenantTestState.approvedWorkspaces.has(workspaceId)) return null;
    return {
      userId,
      tenantId: "00000000-0000-4000-8000-000000000006",
      workspaceId,
      tenantRole: "tenant_admin",
      workspaceRole: "admin"
    };
  }),
  hasRuntimePlatformOperatorGrant: vi.fn(async (userId: string) => userId === tenantTestState.operatorUserId)
}));

let dir = "";
let prevNodeEnv: string | undefined;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-secrets-")) + "/data";
  process.env.AIWS_DATA_DIR = dir;
  process.env.AIWS_DB_DRIVER = "file";
  delete process.env.AIWS_MASTER_KEY;
  delete process.env.AIWS_REQUIRE_MASTER_KEY;
  delete process.env.AIWS_ALLOW_MASTER_KEY_FILE;
  delete process.env.AIWS_ALLOW_OPEN_MODE;
  delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
  resetMasterKeyCache();
  tenantTestState.approvedWorkspaces.clear();
  tenantTestState.approvedWorkspaces.add("ws-legacy-test");
  tenantTestState.tenantAdminUserId = null;
  tenantTestState.operatorUserId = null;
  prevNodeEnv = process.env.NODE_ENV;
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  delete process.env.AIWS_DATA_DIR;
  delete process.env.AIWS_DB_DRIVER;
  delete process.env.AIWS_MASTER_KEY;
  delete process.env.AIWS_REQUIRE_MASTER_KEY;
  delete process.env.AIWS_ALLOW_MASTER_KEY_FILE;
  delete process.env.AIWS_ALLOW_OPEN_MODE;
  // NODE_ENV в типизации Next.js readonly — меняем только через приведение (восстанавливаем в afterEach).
  const envCast = process.env as unknown as Record<string, string | undefined>;
  if (prevNodeEnv === undefined) delete envCast.NODE_ENV;
  else envCast.NODE_ENV = prevNodeEnv;
  vi.restoreAllMocks();
  resetMasterKeyCache();
});

const post = (url: string, body: unknown, cookie?: string): Request =>
  new Request("http://localhost" + url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body)
  });
const get = (url: string, cookie?: string): Request =>
  new Request("http://localhost" + url, cookie ? { headers: { cookie } } : undefined);
const cookieOf = (res: Response): string => {
  const cookie = (res.headers.get("set-cookie") ?? "").split(";")[0];
  const token = cookie.startsWith("aiws_session=") ? cookie.slice("aiws_session=".length) : "";
  const auth = readAuthBlock();
  if (auth && token) {
    const userId = auth.sessions.find((session) => session.token === token)?.userId ?? null;
    if (auth.users[0]?.id && userId === auth.users[0].id) {
      tenantTestState.tenantAdminUserId = userId;
      tenantTestState.operatorUserId = userId; // explicit test-only platform-operator grant
    }
    writeAuthBlock({
      ...auth,
      sessions: auth.sessions.map((session) =>
        session.token === token ? { ...session, workspaceId: "ws-legacy-test" } : session
      )
    });
  }
  return cookie;
};

/** Ручная запись сырного текста файла секретов (имитация установки до Шага 2/3). */
const writeRawSecrets = (target: string, text: string): void => {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text, { mode: 0o600 });
};

const authBlock = () => ({
  users: [
    {
      id: "u-admin",
      login: "admin",
      passHash: "0123456789abcdef0123456789abcdef",
      passSalt: "saltsaltsalt",
      role: "admin" as const,
      createdAt: 1
    }
  ],
  sessions: [],
  fails: [],
  apiKeys: [],
  audit: []
});

/* ------------------------------------------------------------ конверт на диске */

describe("шифрование файлов секретов (конверт {encrypted,v:1,iv,tag,data})", () => {
  it("secrets.json пишется конвертом: заголовок, IV 12 байт, тег 16 байт; чтение возвращает блок как был", () => {
    process.env.AIWS_MASTER_KEY = KEY_A;
    const block = authBlock();
    writeAuthBlock(block);
    const raw = fs.readFileSync(secretsPath(), "utf8");
    expect(isEncryptedEnvelope(raw)).toBe(true);
    const envelope = JSON.parse(raw) as { encrypted: boolean; v: number; iv: string; tag: string; data: string };
    expect(envelope.encrypted).toBe(true);
    expect(envelope.v).toBe(1);
    expect(Buffer.from(envelope.iv, "base64")).toHaveLength(12); // случайный 12-байтный IV на каждую запись
    expect(Buffer.from(envelope.tag, "base64")).toHaveLength(16); // тег аутентичности GCM
    expect(raw).not.toContain("admin"); // открытого текста на диске нет
    const read = readAuthBlock();
    expect(read?.users).toHaveLength(1);
    expect(read?.users[0]?.login).toBe("admin");
  });

  it("каждая запись — новый случайный IV: два файла с одинаковым содержимым дают разные конверты", () => {
    process.env.AIWS_MASTER_KEY = KEY_A;
    writeAuthBlock(authBlock());
    const first = fs.readFileSync(secretsPath(), "utf8");
    writeAuthBlock(authBlock());
    const second = fs.readFileSync(secretsPath(), "utf8");
    expect(first).not.toBe(second);
    expect(JSON.parse(first).iv).not.toBe(JSON.parse(second).iv);
  });

  it("секреты workspace — отдельный файл .data/secrets-ws/<id>.json в том же конверте, изолированы от default", () => {
    process.env.AIWS_MASTER_KEY = KEY_A;
    runWithWorkspace("ws-a", () => saveCredentials("int-tg", { token: "SECRET-WS-A" }));
    const wsFile = wsSecretsPath("ws-a");
    expect(fs.existsSync(wsFile)).toBe(true);
    const raw = fs.readFileSync(wsFile, "utf8");
    expect(isEncryptedEnvelope(raw)).toBe(true);
    expect(raw).not.toContain("SECRET-WS-A"); // шифротекст, не открытый токен
    // В контексте арендатора ключи видны; вне контекста (default) — нет.
    expect(runWithWorkspace("ws-a", () => credentialsOf("int-tg"))?.fields.token).toBe("SECRET-WS-A");
    expect(credentialsOf("int-tg")).toBeNull();
    // В общем secrets.json (если он вообще существует) токен арендатора не появился.
    expect(fs.existsSync(secretsPath()) ? fs.readFileSync(secretsPath(), "utf8") : "").not.toContain("SECRET-WS-A");
  });

  it("migrateSecretsFiles перечисляет и шифрует и общий файл, и все файлы арендаторов", () => {
    process.env.AIWS_MASTER_KEY = KEY_A;
    // Открытый общий файл (установка до Шага 2/3) + открытый файл арендатора.
    fs.mkdirSync(path.join(dir, "secrets-ws"), { recursive: true });
    const plain = JSON.stringify({ version: 1, credentials: { "int-x": { fields: { k: "v" }, updatedAt: 1 } } });
    writeRawSecrets(secretsPath(), plain);
    writeRawSecrets(wsSecretsPath("ws-m"), plain);

    const migrated = migrateSecretsFiles();
    expect(migrated).toHaveLength(2);
    for (const file of migrated) expect(isEncryptedEnvelope(fs.readFileSync(file, "utf8"))).toBe(true);
    // Содержимое preserved: ключи читаются как были.
    expect(credentialsOf("int-x")?.fields.k).toBe("v");
    expect(runWithWorkspace("ws-m", () => credentialsOf("int-x"))?.fields.k).toBe("v");
    // Повторная миграция — no-op.
    expect(migrateSecretsFiles()).toHaveLength(0);
  });

  it("автомиграция при первой записи: открытый secrets.json перезаписывается конвертом без вызова migrateSecretsFiles", () => {
    process.env.AIWS_MASTER_KEY = KEY_A;
    writeRawSecrets(secretsPath(), JSON.stringify({ version: 1, credentials: {} }));
    expect(isEncryptedEnvelope(fs.readFileSync(secretsPath(), "utf8"))).toBe(false);
    writeAuthBlock(authBlock()); // первая же запись
    expect(isEncryptedEnvelope(fs.readFileSync(secretsPath(), "utf8"))).toBe(true);
    expect(readAuthBlock()?.users[0]?.login).toBe("admin");
  });

  it("legacy-строка enc:v1:… читается и мигрируется в конверт", async () => {
    process.env.AIWS_MASTER_KEY = KEY_A;
    const { encryptValue } = await import("@/lib/server/crypto");
    writeRawSecrets(secretsPath(), encryptValue(JSON.stringify({ version: 1, credentials: {} })));
    expect(credentialsOf("anything")).toBeNull(); // читается без ошибок
    const [migrated] = migrateSecretsFiles();
    expect(migrated).toBe(secretsPath());
    expect(isEncryptedEnvelope(fs.readFileSync(secretsPath(), "utf8"))).toBe(true);
  });
});

/* ------------------------------------------------------------ ключ и политика */

describe("мастер-ключ: чужой ключ и политика запуска", () => {
  it("чужой AIWS_MASTER_KEY — понятная ошибка, а не молчаливая «пустота»", () => {
    process.env.AIWS_MASTER_KEY = KEY_A;
    writeAuthBlock(authBlock());
    const raw = fs.readFileSync(secretsPath(), "utf8");
    process.env.AIWS_MASTER_KEY = KEY_B;
    resetMasterKeyCache();
    expect(() => readAuthBlock()).toThrow(/мастер-ключ не подходит/);
    expect(() => decryptSecretsText(raw)).toThrow(/AIWS_MASTER_KEY/);
  });

  it("AIWS_REQUIRE_MASTER_KEY=1 без ключа блокирует политику и запись секретов", () => {
    delete process.env.AIWS_MASTER_KEY; // ключа нет и master.key в свежем каталоге не создан
    process.env.AIWS_REQUIRE_MASTER_KEY = "1";
    expect(() => ensureMasterKeyPolicy()).toThrow(/AIWS_REQUIRE_MASTER_KEY=1/);
    expect(() => writeAuthBlock(authBlock())).toThrow(/AIWS_REQUIRE_MASTER_KEY=1/);
    expect(fs.existsSync(secretsPath())).toBe(false); // открытым текстом не записано
  });

  it("Этап 2: production без AIWS_MASTER_KEY и без master.key блокирует запуск (fail-closed)", () => {
    delete process.env.AIWS_MASTER_KEY;
    delete process.env.AIWS_ALLOW_MASTER_KEY_FILE;
    (process.env as unknown as { NODE_ENV: string }).NODE_ENV = "production";
    expect(() => ensureMasterKeyPolicy()).toThrow(/fail-closed/);
    // И запись секретов тоже блокируется — молча создавать файловый ключ запрещено.
    expect(() => writeAuthBlock(authBlock())).toThrow(/fail-closed/);
    expect(fs.existsSync(secretsPath())).toBe(false);
    // Автоматически созданный master.key не появился.
    expect(fs.existsSync(path.join(dir, "master.key"))).toBe(false);
  });

  it("Этап 2: production с существующим файловым master.key продолжает работать (совместимость)", () => {
    delete process.env.AIWS_MASTER_KEY;
    delete process.env.AIWS_ALLOW_MASTER_KEY_FILE;
    (process.env as unknown as { NODE_ENV: string }).NODE_ENV = "production";
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "master.key"), Buffer.alloc(32, 7), { mode: 0o600 });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(() => ensureMasterKeyPolicy()).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(1); // однократное предупреждение, старт не блокируется
    expect(String(warn.mock.calls[0]?.[0])).toContain("master.key");
    // Запись секретов работает с файловым ключом — доступ к ранее зашифрованным данным сохранён.
    expect(() => writeAuthBlock(authBlock())).not.toThrow();
    expect(() => readAuthBlock()).not.toThrow();
    // Ротация не выполнялась: файл ключа не перезаписан.
    expect(fs.readFileSync(path.join(dir, "master.key")).every((b) => b === 7)).toBe(true);
    warn.mockRestore();
  });

  it("Этап 2: AIWS_ALLOW_MASTER_KEY_FILE=1 — явный opt-in на файловый ключ в production", () => {
    delete process.env.AIWS_MASTER_KEY;
    (process.env as unknown as { NODE_ENV: string }).NODE_ENV = "production";
    process.env.AIWS_ALLOW_MASTER_KEY_FILE = "1";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // Файла нет: политика проходит (opt-in), ключ создаётся только при обращении к секретам.
    expect(() => ensureMasterKeyPolicy()).not.toThrow();
    expect(fs.existsSync(path.join(dir, "master.key"))).toBe(false);
    expect(() => writeAuthBlock(authBlock())).not.toThrow();
    expect(fs.existsSync(path.join(dir, "master.key"))).toBe(true);
    // Опция «0» opt-in НЕ включает: поведение как без флага (блокировка).
    process.env.AIWS_ALLOW_MASTER_KEY_FILE = "0";
    fs.rmSync(path.join(dir, "master.key"), { force: true });
    resetMasterKeyCache();
    expect(() => ensureMasterKeyPolicy()).toThrow(/fail-closed/);
    warn.mockRestore();
  });

  it("заданный AIWS_MASTER_KEY в hex и base64 проходит проверку молча", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    process.env.AIWS_MASTER_KEY = KEY_A;
    expect(() => ensureMasterKeyPolicy()).not.toThrow();
    expect(warn).not.toHaveBeenCalled();
    process.env.AIWS_MASTER_KEY = Buffer.from("bb".repeat(32), "hex").toString("base64"); // те же 32 байта в base64
    expect(() => ensureMasterKeyPolicy()).not.toThrow();
    expect(() => writeAuthBlock(authBlock())).not.toThrow();
    warn.mockRestore();
  });

  it("Доппроверка §2: AIWS_MASTER_KEY задан, но НЕ 32 байта — fail-fast на старте, а не при первой записи", () => {
    (process.env as unknown as { NODE_ENV: string }).NODE_ENV = "production";
    process.env.AIWS_MASTER_KEY = "abc"; // не hex-64 и не 32 байта base64
    resetMasterKeyCache();
    expect(() => ensureMasterKeyPolicy()).toThrow(/32 байта/);
    // и запись секретов блокируется той же ошибкой (согласованность старта и записи)
    expect(() => writeAuthBlock(authBlock())).toThrow(/32 байта/);
    expect(fs.existsSync(secretsPath())).toBe(false);
  });

  it("Доппроверка §2: приоритет env над файлом — оба источника есть, предупреждения нет", () => {
    (process.env as unknown as { NODE_ENV: string }).NODE_ENV = "production";
    resetMasterKeyPolicyWarnings();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "master.key"), Buffer.alloc(32, 7), { mode: 0o600 });
    process.env.AIWS_MASTER_KEY = KEY_A;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(() => ensureMasterKeyPolicy()).not.toThrow();
    expect(warn).not.toHaveBeenCalled(); // env приоритетен — предупреждение о файловом ключе не нужно
    expect(masterKeySource()).toBe("env");
    warn.mockRestore();
  });

  it("Доппроверка §2: данные, зашифрованные файловым ключом, доступны после рестарта политики; шифротекст НЕ перезаписывается (авто-ротации нет)", () => {
    // Вне production: создаётся файловый ключ, пишем секрет интеграции.
    saveCredentials("int-avito", { token: "top-secret-value" });
    const envelopeBefore = fs.readFileSync(secretsPath(), "utf8");
    expect(isEncryptedEnvelope(envelopeBefore)).toBe(true);
    // «Рестарт» в production: env не задан, файл на месте — политика проходит с предупреждением.
    delete process.env.AIWS_MASTER_KEY;
    delete process.env.AIWS_ALLOW_MASTER_KEY_FILE;
    (process.env as unknown as { NODE_ENV: string }).NODE_ENV = "production";
    resetMasterKeyCache();
    resetMasterKeyPolicyWarnings();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(() => ensureMasterKeyPolicy()).not.toThrow();
    expect(masterKeySource()).toBe("file");
    // Чтение без записи: шифротекст на диске побайтово тот же (никакой автоматической ротации/переписи).
    expect(fs.readFileSync(secretsPath(), "utf8")).toBe(envelopeBefore);
    // Данные доступны через те же обработчики, что и при первом шифровании.
    expect(credentialsOf("int-avito")?.fields.token).toBe("top-secret-value");
    warn.mockRestore();
  });
});

/* ------------------------------------------------------------ изоляция экспорта и бэкапов */

describe("изоляция воркспейсов: экспорт и копии без чужих данных и секретов", () => {
  it("экспорт workspace A содержит только данные A и никогда — секреты или данные B; системный бэкап — только для суперадмина", async () => {
    process.env.AIWS_MASTER_KEY = KEY_A;
    const store = getServerStore();

    // Пользователи: глобальный админ + «арендатор» с глобальной ролью manager.
    const boot = await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "Password123", password2: "Password123" }));
    expect(boot.status).toBe(200);
    const admin = cookieOf(boot);
    const created = await usersCreateRoute(post("/api/auth/users", { login: "tenant1", password: "Password123", password2: "Password123", role: "manager" }, admin));
    expect(created.status).toBe(201);
    const tenantId = ((await created.json()) as { id: string }).id;
    const tenantLogin = await loginRoute(post("/api/auth/login", { login: "tenant1", password: "Password123" }));
    const tenant = cookieOf(tenantLogin);

    // Workspace A создаёт админ (переключение сессии), workspace B — арендатор (админ B, глобально manager).
    const wsA = ((await (await wsCreateRoute(post("/api/workspaces", { name: "Компания А" }, admin))).json()) as { workspace: { id: string } }).workspace;
    tenantTestState.approvedWorkspaces.add(wsA.id);
    const switched = await wsSwitchRoute(post("/api/workspaces/switch", { workspaceId: wsA.id }, admin));
    expect(switched.status).toBe(200);
    const wsB = await createWorkspace("Компания Б", { userId: tenantId, role: "admin" });
    tenantTestState.approvedWorkspaces.add(wsB.id);

    // Данные: лид в каждом workspace.
    await runWithWorkspace(wsA.id, () =>
      store.api.leads.create({ id: "LA-1", name: "Лид компании А", channel: "email", stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: 1000, events: [] })
    );
    await runWithWorkspace(wsB.id, () =>
      store.api.leads.create({ id: "LB-1", name: "Лид компании Б", channel: "email", stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: 2000, events: [] })
    );
    // Секреты: свой токен Telegram в каждом workspace.
    runWithWorkspace(wsA.id, () => saveCredentials("int-tg", { token: "SECRET-A-12345" }));
    runWithWorkspace(wsB.id, () => saveCredentials("int-tg", { token: "SECRET-B-67890" }));

    // Экспорт workspace A: данные A есть, данных B и каких-либо секретов нет.
    const exp = await exportGet(get("/api/data/export", admin));
    expect(exp.status).toBe(200);
    expect(exp.headers.get("cache-control")).toContain("no-store");
    const text = await exp.text();
    expect(text).toContain("Лид компании А");
    expect(text).not.toContain("Лид компании Б");
    expect(text).not.toContain("SECRET-A-12345");
    expect(text).not.toContain("SECRET-B-67890");
    expect(text).not.toContain("secrets-ws");

    // Экспорт недоступен не-админу (глобальный manager без membership в активном workspace).
    expect((await exportGet(get("/api/data/export", tenant))).status).toBe(403);

    // Копия workspace A: снимок A, без блока secrets и без секретов B.
    const wsBackup = await wsBackupsPost(post("/api/backups/workspace", {}, admin));
    expect(wsBackup.status).toBe(201);
    const wsFile = ((await wsBackup.json()) as { file: string }).file;
    const wsPayload = JSON.parse(fs.readFileSync(path.join(dir, "backups", "ws", wsA.id, wsFile), "utf8")) as {
      scope: string; workspaceId: string; snapshot: string; secrets?: unknown;
    };
    expect(wsPayload.scope).toBe("workspace");
    expect(wsPayload.workspaceId).toBe(wsA.id);
    expect(wsPayload.snapshot).toContain("Лид компании А");
    expect(wsPayload.snapshot).not.toContain("Лид компании Б");
    expect(wsPayload.secrets).toBeUndefined();
    expect(JSON.stringify(wsPayload)).not.toContain("SECRET-A-12345");

    // Системный бэкап для админа арендатора — 403 (он не системный суперадмин).
    expect((await backupsPost(post("/api/backups", {}, tenant))).status).toBe(403);
    expect((await backupsGet(get("/api/backups", tenant))).status).toBe(403);

    // Системный бэкап суперадмина: шифротекст секретов обоих workspace, без открытых токенов.
    const sys = await backupsPost(post("/api/backups", {}, admin));
    expect(sys.status).toBe(201);
    const sysFile = ((await sys.json()) as { file: string }).file;
    const sysPayload = JSON.parse(fs.readFileSync(path.join(dir, "backups", sysFile), "utf8")) as {
      scope: string; secrets: string | null; secretsWs: Record<string, string>;
    };
    expect(sysPayload.scope).toBe("system");
    expect(Object.keys(sysPayload.secretsWs).sort()).toEqual([wsA.id, wsB.id].sort());
    expect(isEncryptedEnvelope(sysPayload.secretsWs[wsA.id])).toBe(true); // файл секретов A — шифротекст
    expect(sysPayload.secretsWs[wsA.id]).not.toContain("SECRET-A-12345");
    expect(sysPayload.secretsWs[wsB.id]).not.toContain("SECRET-B-67890");
    expect(listWsSecretsIds().sort()).toEqual([wsA.id, wsB.id].sort());
  });
});
