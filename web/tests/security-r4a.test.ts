import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as statusRoute } from "@/app/api/auth/status/route";
import { POST as bootstrapRoute } from "@/app/api/auth/bootstrap/route";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { POST as totpRoute } from "@/app/api/auth/totp/route";
import {
  BACKUP_ALPHABET,
  BACKUP_CODES_COUNT,
  clearFails,
  generateBackupCodes,
  ipOf,
  lockedUntilOf,
  loginDelayMsOf,
  newBackupCodeEntries,
  normalizeBackupCode,
  registerFail,
  takeBruteforceAlert,
  tryConsumeBackupCode,
  LOGIN_DELAY_MAX_MS
} from "@/lib/server/auth";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";
import { assertSetupCodeRate, resetSetupCodeRate } from "@/lib/server/bootstrap-guard";
import { bootstrapNeedsSetupCode, consumeSetupCode, ensureSetupCode, readSetupCode, setupCodeMatches } from "@/lib/server/setup-token";
import { totpAt } from "@/lib/server/totp";

/* R4A (раунд 4, блок 1): восстановление доступа, резервные коды 2FA, код установки первого
   администратора и блокировка входа по паре «логин + IP». Обработчики те же, что вызывает
   `next start`; файловые проверки — против временного .data. */

let dataDir: string;
beforeEach(() => {
  dataDir = mkdtempSync(path.join(os.tmpdir(), "aiws-r4a-"));
  process.env.AIWS_DATA_DIR = dataDir;
});
afterEach(() => {
  rmSync(dataDir, { recursive: true, force: true });
  delete process.env.AIWS_DATA_DIR;
  delete process.env.AIWS_REQUIRE_SETUP_CODE;
});

const post = (url: string, body: unknown, ip?: string, cookie?: string): Request =>
  new Request("http://localhost" + url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(ip ? { "x-forwarded-for": ip } : {}), ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body)
  });
const cookieOf = (res: Response): string => (res.headers.get("set-cookie") ?? "").split(";")[0];

describe("резервные коды 2FA (R4A)", () => {
  it("генерация: 10 кодов формата xxxxx-xxxxx, без похожих символов, все уникальны", () => {
    const codes = generateBackupCodes();
    expect(codes).toHaveLength(BACKUP_CODES_COUNT);
    expect(new Set(codes).size).toBe(BACKUP_CODES_COUNT);
    for (const code of codes) {
      expect(code).toMatch(/^[A-Z0-9]{5}-[A-Z0-9]{5}$/);
      for (const ch of code.replace("-", "")) expect(BACKUP_ALPHABET).toContain(ch);
    }
  });

  it("в secrets.json уходят только хэши с солью — открытый код там не сохраняется", () => {
    const codes = generateBackupCodes(3);
    const entries = newBackupCodeEntries(codes);
    for (const [i, entry] of entries.entries()) {
      expect(entry.hash).not.toContain(codes[i]);
      expect(entry.used).toBe(false);
      expect(entry.salt.length).toBeGreaterThan(8);
    }
    expect(new Set(entries.map((e) => e.hash)).size).toBe(3);
  });

  it("резервный код принимается один раз: второй раз гашеный код не работает", () => {
    const [code, other] = generateBackupCodes(2);
    const user = {
      id: "u1",
      login: "admin",
      role: "admin" as const,
      passSalt: "aa",
      passHash: "bb",
      createdAt: 1,
      backupCodes: newBackupCodeEntries([code, other])
    };
    const consumed = tryConsumeBackupCode(user, code.toLowerCase() + " ");
    expect(consumed).not.toBeNull();
    expect(consumed!.backupCodes?.find((c) => c.used)).toBeTruthy();
    expect(tryConsumeBackupCode(consumed!, code)).toBeNull(); // повторно — нет
    expect(tryConsumeBackupCode(user, other)).not.toBeNull(); // другой код ещё жив
    expect(tryConsumeBackupCode(user, "AAAAA-BBBBB")).toBeNull(); // чужой код — нет
  });

  it("вход по резервному коду открывает сессию, код гасится; второй раз — 401", async () => {
    process.env.AIWS_REQUIRE_SETUP_CODE = "0";
    const boot = await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "Password123", password2: "Password123" }));
    expect(boot.status).toBe(200);
    const cookie = cookieOf(boot);
    const setup = await totpRoute(post("/api/auth/totp", { action: "setup" }, undefined, cookie));
    const { secret } = (await setup.json()) as { secret: string };
    const enable = await totpRoute(post("/api/auth/totp", { action: "enable", code: totpAt(secret, Date.now()) }, undefined, cookie));
    expect(enable.status).toBe(200);
    const { codes } = (await enable.json()) as { codes: string[] };
    expect(codes).toHaveLength(BACKUP_CODES_COUNT);

    // Вход кодом из аутентификатора ещё работает, а резервным кодом — тоже:
    const byBackup = await loginRoute(post("/api/auth/login", { login: "admin", password: "Password123", code: codes[0] }, "10.0.0.1"));
    expect(byBackup.status).toBe(200);
    const again = await loginRoute(post("/api/auth/login", { login: "admin", password: "Password123", code: codes[0] }, "10.0.0.1"));
    expect(again.status).toBe(401); // погашен
    const fresh = await loginRoute(post("/api/auth/login", { login: "admin", password: "Password123", code: codes[1] }, "10.0.0.1"));
    expect(fresh.status).toBe(200); // другой код из того же выпуска работает
  });
});

describe("блокировка входа по паре «логин + IP» (R4A)", () => {
  it("5 неудач с одного IP блокируют пару; с другого адреса вход не заблокирован", () => {
    const auth = readAuthBlock() ?? { users: [], sessions: [], fails: [], apiKeys: [], audit: [] };
    let next = auth;
    for (let i = 0; i < 5; i += 1) next = registerFail(next, "admin", "203.0.113.7");
    expect(lockedUntilOf(next, "admin", "203.0.113.7")).not.toBeNull();
    expect(lockedUntilOf(next, "admin", "198.51.100.9")).toBeNull(); // чужой перебор не мешает
    expect(lockedUntilOf(next, "other", "203.0.113.7")).toBeNull(); // другой логин не задет
  });

  it("успех сбрасывает счётчики пары; растущая задержка по логину — 0.25 c × неудачи, максимум 2 c", () => {
    let auth = readAuthBlock() ?? { users: [], sessions: [], fails: [], apiKeys: [], audit: [] };
    auth = registerFail(registerFail(registerFail(auth, "admin", "10.1.1.1"), "admin", "10.1.1.1"), "admin", "10.1.1.1");
    expect(loginDelayMsOf(auth, "admin")).toBe(Math.min(LOGIN_DELAY_MAX_MS, 4 * 250));
    auth = clearFails(auth, "admin", "10.1.1.1");
    expect(loginDelayMsOf(auth, "admin")).toBe(250);
    const capped = registerFail(registerFail(auth, "ghost", "10.1.1.2"), "ghost", "10.1.1.2");
    expect(loginDelayMsOf({ ...capped, loginTrace: (capped.loginTrace ?? []).map((t) => ({ ...t, fails: 50 })) }, "ghost")).toBe(LOGIN_DELAY_MAX_MS);
  });

  it("перебор логина админа с ≥3 разных IP даёт алерт один раз за 15 минут; не-админ — никогда", () => {
    let auth = readAuthBlock() ?? { users: [], sessions: [], fails: [], apiKeys: [], audit: [] };
    const admin = { id: "u1", login: "admin", role: "admin" as const, passSalt: "aa", passHash: "bb", createdAt: 1 };
    const viewer = { ...admin, id: "u2", login: "vova", role: "viewer" as const };
    auth = { ...auth, users: [admin, viewer] };
    for (const ip of ["10.0.0.1", "10.0.0.2"]) auth = registerFail(auth, "admin", ip);
    expect(takeBruteforceAlert(auth, "admin").alert).toBe(false); // только 2 адреса
    auth = registerFail(auth, "admin", "10.0.0.3");
    const alerted = takeBruteforceAlert(auth, "admin");
    expect(alerted.alert).toBe(true);
    expect(takeBruteforceAlert(alerted.auth, "admin").alert).toBe(false); // троттлинг
    const vAuth = registerFail(registerFail(registerFail(auth, "vova", "10.0.0.1"), "vova", "10.0.0.2"), "vova", "10.0.0.3");
    expect(takeBruteforceAlert(vAuth, "vova").alert).toBe(false); // только админов
  });

  it("ipOf читает x-forwarded-for (первый адрес), затем x-real-ip, иначе «-»", () => {
    const mk = (headers: Record<string, string>): Request => new Request("http://localhost/", { headers });
    expect(ipOf(mk({ "x-forwarded-for": "203.0.113.5, 10.0.0.1" }))).toBe("203.0.113.5");
    expect(ipOf(mk({ "x-real-ip": "198.51.100.2" }))).toBe("198.51.100.2");
    expect(ipOf(mk({}))).toBe("-");
  });

  it("normalizeBackupCode: регистр и дефисы не мешают сверке", () => {
    expect(normalizeBackupCode("abcde-fghij ")).toBe("ABCDEFGHIJ");
    expect(normalizeBackupCode("a-b-c")).toBe("ABC");
  });
});

describe("код установки первого администратора (R4A)", () => {
  it("ensureSetupCode пишет .data/setup-token с правами 0600 и печатает код в консоль", () => {
    process.env.AIWS_REQUIRE_SETUP_CODE = "1";
    const log = console.log;
    let printed = "";
    console.log = (...args: unknown[]) => { printed = String(args[0]); };
    try {
      ensureSetupCode();
    } finally {
      console.log = log;
    }
    const file = path.join(dataDir, "setup-token");
    expect(existsSync(file)).toBe(true);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    const code = readSetupCode();
    expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(printed).toContain(code ?? "");
    // Повторный запуск не перезаписывает выданный код.
    ensureSetupCode();
    expect(readSetupCode()).toBe(code);
    // Constant-time сверка: верный подходит, неверный — нет.
    expect(setupCodeMatches(code ?? "", code ?? "")).toBe(true);
    expect(setupCodeMatches("AAAA-BBBB", code ?? "")).toBe(false);
    consumeSetupCode();
    expect(existsSync(file)).toBe(false);
  });

  it("bootstrap в production-режиме требует код: без него и с неверным — 400, с верным — 200 и файл удалён", async () => {
    process.env.AIWS_REQUIRE_SETUP_CODE = "1";
    ensureSetupCode();
    const code = readSetupCode()!;
    expect(bootstrapNeedsSetupCode()).toBe(true);
    const status = await statusRoute(new Request("http://localhost/api/auth/status"));
    expect(((await status.json()) as { setupCodeRequired?: boolean }).setupCodeRequired).toBe(true);

    resetSetupCodeRate();
    const without = await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "Password123", password2: "Password123" }));
    expect(without.status).toBe(400);
    const wrong = await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "Password123", password2: "Password123", setupCode: "AAAA-BBBB" }));
    expect(wrong.status).toBe(400);
    const ok = await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "Password123", password2: "Password123", setupCode: code }));
    expect(ok.status).toBe(200);
    expect(existsSync(path.join(dataDir, "setup-token"))).toBe(false); // одноразовый
    const after = await statusRoute(new Request("http://localhost/api/auth/status"));
    expect(((await after.json()) as { setupCodeRequired?: boolean }).setupCodeRequired).toBe(false);
  });

  it("PIN-миграция (ветка этапов 15–17) не требует код установки", async () => {
    process.env.AIWS_REQUIRE_SETUP_CODE = "1";
    writeAuthBlock({ users: [], sessions: [], fails: [], apiKeys: [], audit: [], pinSalt: "0123456789abcdef", pinHash: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef" });
    expect(bootstrapNeedsSetupCode()).toBe(false);
    expect(existsSync(path.join(dataDir, "setup-token"))).toBe(false); // ensure не выдаёт код
  });

  it("ограничение частоты: 6-я проверка кода в минуту — 429", () => {
    resetSetupCodeRate();
    for (let i = 0; i < 5; i += 1) expect(() => assertSetupCodeRate("9.9.9.9")).not.toThrow();
    expect(() => assertSetupCodeRate("9.9.9.9")).toThrow(/Слишком много попыток/);
    expect(() => assertSetupCodeRate("8.8.8.8")).not.toThrow(); // другой IP не задет
    resetSetupCodeRate();
  });
});
