import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as statusRoute } from "@/app/api/auth/status/route";
import { GET as usersGetRoute } from "@/app/api/auth/users/route";
import { POST as bootstrapRoute } from "@/app/api/auth/bootstrap/route";
import { GET as healthRoute } from "@/app/api/health/route";
import { authNotConfiguredResponse, guardApi, guardSystemApi, openModeAllowed, sessionRole } from "@/lib/server/auth";
import { readAuthBlock } from "@/lib/server/secrets";
import { ensureSetupCode, readSetupCode } from "@/lib/server/setup-token";

/* Этап 2 (fail-closed) — авторизация: в production отсутствие блока auth больше НЕ открывает
   бизнес-API (честный 503 вместо открытого режима); открытый режим — явный opt-in
   (AIWS_ALLOW_OPEN_MODE=1, только для демо/e2e); свежая установка в production показывает
   режим «setup» (bootstrap первого администратора), а уже настроенная система флагом
   не ослабляется (без сессии — 401 даже при AIWS_ALLOW_OPEN_MODE=1). Обработчики те же,
   что вызываются `next start`. */

const TEST_KEY = "ab".repeat(32);

let dataDir = "";
let prevNodeEnv: string | undefined;

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-fail-closed-"));
  process.env.AIWS_DATA_DIR = dataDir;
  prevNodeEnv = process.env.NODE_ENV;
});

afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
  delete process.env.AIWS_DATA_DIR;
  delete process.env.AIWS_MASTER_KEY;
  delete process.env.AIWS_ALLOW_OPEN_MODE;
  delete process.env.AIWS_REQUIRE_SETUP_CODE;
  const envCast = process.env as unknown as Record<string, string | undefined>;
  if (prevNodeEnv === undefined) delete envCast.NODE_ENV;
  else envCast.NODE_ENV = prevNodeEnv;
});

const setProduction = (): void => {
  (process.env as unknown as { NODE_ENV: string }).NODE_ENV = "production";
};

const get = (url: string, cookie?: string): Request =>
  new Request("http://localhost" + url, cookie ? { headers: { cookie } } : undefined);
const post = (url: string, body: unknown): Request =>
  new Request("http://localhost" + url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("открытый режим: только явный opt-in", () => {
  it("вне production открытый режим разрешён по умолчанию, флаг-«0» его запрещает", () => {
    expect(openModeAllowed()).toBe(true); // NODE_ENV=test
    process.env.AIWS_ALLOW_OPEN_MODE = "0";
    expect(openModeAllowed()).toBe(false);
    process.env.AIWS_ALLOW_OPEN_MODE = "1";
    expect(openModeAllowed()).toBe(true);
  });

  it("в production открытый режим выключен и включается ТОЛЬКО явным AIWS_ALLOW_OPEN_MODE=1", () => {
    setProduction();
    expect(openModeAllowed()).toBe(false);
    expect(openModeAllowed(), "мусорное значение флага не включает открытый режим").toBe(false);
    process.env.AIWS_ALLOW_OPEN_MODE = "1";
    expect(openModeAllowed()).toBe(true);
  });

  it("guardApi в production без блока auth отвечает 503 (fail-closed), а не пропускает запрос", async () => {
    setProduction(); // auth-блока нет: свежий каталог данных
    const req = get("/api/leads");
    const res = await guardApi(req);
    expect(res).not.toBeNull();
    expect(res!.status).toBe(503);
    const body = (await (res! as Response).json()) as { message: string };
    expect(body.message).toContain("Авторизация не настроена");
  });

  it("guardSystemApi в production без блока auth также 503; sessionRole не выдаёт админа", async () => {
    setProduction();
    const res = await guardSystemApi(get("/api/backups"));
    expect(res).not.toBeNull();
    expect(res!.status).toBe(503);
    expect(sessionRole(get("/overview"))).toBeNull(); // отсутствие auth-блока больше не даёт роль admin
  });

  it("с явным AIWS_ALLOW_OPEN_MODE=1 и без блока auth guard пропускает (контролируемый демо/e2e-режим)", async () => {
    setProduction();
    process.env.AIWS_ALLOW_OPEN_MODE = "1";
    expect(await guardApi(get("/api/leads"))).toBeNull();
    expect(await guardSystemApi(get("/api/backups"))).toBeNull();
    expect(sessionRole(get("/overview"))).toBe("admin");
  });
});

describe("статус входа и bootstrap в production", () => {
  it("production без auth-блока: mode «setup», unlocked:false — открытого приложения нет", async () => {
    setProduction();
    process.env.AIWS_MASTER_KEY = TEST_KEY; // bootstrap создаёт auth-блок (шифрование секретов)
    const res = await statusRoute(get("/api/auth/status"));
    const body = (await res.json()) as { mode: string; unlocked: boolean };
    expect(body.mode).toBe("setup");
    expect(body.unlocked).toBe(false);
  });

  it("вне production без auth-блока: mode «open» (демо/e2e), как и прежде", async () => {
    const res = await statusRoute(get("/api/auth/status"));
    const body = (await res.json()) as { mode: string; unlocked: boolean };
    expect(body.mode).toBe("open");
    expect(body.unlocked).toBe(true);
  });

  it("business API в production без настройки: честный 503 (не 200 и не 401 «открытого» доступа)", async () => {
    setProduction();
    const res = await usersGetRoute(get("/api/auth/users"));
    expect(res.status).toBe(503);
  });

  it("bootstrap в production требует одноразовый код установки: без кода — 400, с кодом — первый администратор создан", async () => {
    setProduction();
    process.env.AIWS_MASTER_KEY = TEST_KEY;
    ensureSetupCode(); // генерация при старте (instrumentation.register) — тот же вызов
    const code = readSetupCode();
    expect(code).toBeTruthy();
    const denied = await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "passw0rd123", password2: "passw0rd123" }));
    expect(denied.status).toBe(400); // без кода настройки — отказ
    const ok = await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "passw0rd123", password2: "passw0rd123", setupCode: code }));
    expect(ok.status).toBe(200);
    // После bootstrap: mode «users», код одноразовый (файл удалён), auth-блок создан.
    const status = (await (await statusRoute(get("/api/auth/status"))).json()) as { mode: string };
    expect(status.mode).toBe("users");
    expect(readSetupCode()).toBeNull();
    expect(readAuthBlock()?.users).toHaveLength(1);
  });

  it("уже настроенная система не ослабляется флагом: без сессии — 401 даже при AIWS_ALLOW_OPEN_MODE=1", async () => {
    setProduction();
    process.env.AIWS_MASTER_KEY = TEST_KEY;
    process.env.AIWS_REQUIRE_SETUP_CODE = "0"; // тест без кода установки (сам контекст — юнит-тест)
    const ok = await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "passw0rd123", password2: "passw0rd123" }));
    expect(ok.status).toBe(200);
    process.env.AIWS_ALLOW_OPEN_MODE = "1"; // флаг демо-режима задан ПОСЛЕ настройки
    const res = await usersGetRoute(get("/api/auth/users"));
    expect(res.status).toBe(401); // флаг не открывает настроенную систему: нужен вход
  });
});

/* Доппроверка Подэтапа 1 (§3): bootstrap — повторный запрос, конкурентные запросы,
   «setup» нельзя включить повторно обычным запросом. */
describe("bootstrap: повторный и конкурентный (доппроверка §3)", () => {
  it("повторный bootstrap отклонён (409): второй первого администратора не создаёт; setup повторно не включается", async () => {
    setProduction();
    process.env.AIWS_MASTER_KEY = TEST_KEY;
    process.env.AIWS_REQUIRE_SETUP_CODE = "0";
    const first = await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "passw0rd123", password2: "passw0rd123" }));
    expect(first.status).toBe(200);
    // Повторный запрос — даже «как первый»: пользователи уже есть, честный отказ.
    const again = await bootstrapRoute(post("/api/auth/bootstrap", { login: "root", password: "other-pass-456", password2: "other-pass-456" }));
    expect(again.status).toBe(409);
    const againBody = (await again.json()) as { message?: string };
    expect(againBody.message).toContain("уже созданы");
    // Повторно включить «setup» обычным запросом нельзя: режим остаётся «users».
    const status = (await (await statusRoute(get("/api/auth/status"))).json()) as { mode: string };
    expect(status.mode).toBe("users");
    expect(readAuthBlock()?.users).toHaveLength(1);
  });

  it("конкурентные bootstrap-запросы: ровно один 200, остальные 409 — второй администратор не создаётся", async () => {
    setProduction();
    process.env.AIWS_MASTER_KEY = TEST_KEY;
    process.env.AIWS_REQUIRE_SETUP_CODE = "0";
    const req = (): Request => post("/api/auth/bootstrap", { login: "admin", password: "passw0rd123", password2: "passw0rd123" });
    const results = await Promise.all([bootstrapRoute(req()), bootstrapRoute(req()), bootstrapRoute(req())]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409, 409]); // один победитель, остальные честно отклонены
    expect(readAuthBlock()?.users).toHaveLength(1);
    const status = (await (await statusRoute(get("/api/auth/status"))).json()) as { mode: string };
    expect(status.mode).toBe("users");
  });

  it("конкурентный bootstrap с ОДНИМ кодом установки: код потреблён один раз, дубля нет", async () => {
    setProduction();
    process.env.AIWS_MASTER_KEY = TEST_KEY;
    ensureSetupCode();
    const code = readSetupCode();
    expect(code).toBeTruthy();
    const req = (): Request => post("/api/auth/bootstrap", { login: "admin", password: "passw0rd123", password2: "passw0rd123", setupCode: code });
    const results = await Promise.all([bootstrapRoute(req()), bootstrapRoute(req())]);
    const okCount = results.filter((r) => r.status === 200).length;
    expect(okCount).toBe(1); // один победитель
    expect(results.some((r) => r.status === 409)).toBe(true); // второй — «уже созданы»
    expect(readSetupCode()).toBeNull(); // код погашен
    expect(readAuthBlock()?.users).toHaveLength(1);
  });
});

describe("health-check (этап 2)", () => {
  it("отдаёт masterKeySource без значения ключа и не раскрывает секреты", async () => {
    setProduction();
    process.env.AIWS_MASTER_KEY = TEST_KEY;
    const res = await healthRoute();
    expect(res.status).toBe(200);
    const raw = JSON.stringify((await res.json()) as unknown);
    expect(raw).toContain("env"); // категория источника
    expect(raw).not.toContain(TEST_KEY); // само значение ключа наружу не попадает
    expect(raw).not.toContain("AIWS_MASTER_KEY=");
  });
});

describe("authNotConfiguredResponse (контракт честного отказа)", () => {
  it("возвращает 503 с пояснением о первичной настройке", async () => {
    const res = authNotConfiguredResponse();
    expect(res.status).toBe(503);
    const body = (await res.json()) as { message: string };
    expect(body.message).toContain("bootstrap");
  });
});
