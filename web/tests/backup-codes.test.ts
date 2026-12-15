/**
 * Резервные коды 2FA (R4B, пункт 1.3): выпуск 10 кодов формата xxxxx-xxxxx, уникальность,
 * одноразовость verifyBackupCode (совпадение → true и гашение; повтор и чужой код → false),
 * saveBackupCodes хранит только хэши (открытый код в secrets.json не попадает) и вход по
 * резервному коду через POST /api/auth/login — код «сгорает», ответ помечается usedBackupCode.
 * Примечание: алфавит кодов — верхний регистр (часть A, lib/server/auth.ts), поэтому формат
 * проверяется регэкспом /^[A-Z2-9]{5}-[A-Z2-9]{5}$/; ввод принимается в любом регистре.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as bootstrapRoute } from "@/app/api/auth/bootstrap/route";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { POST as totpRoute } from "@/app/api/auth/totp/route";
import { BACKUP_CODES_COUNT, generateBackupCodes, saveBackupCodes, verifyBackupCode } from "@/lib/server/backup-codes";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";
import { totpAt } from "@/lib/server/totp";
import type { UserAccount } from "@/lib/integrations/types";

let dataDir = "";
beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-bakcodes-"));
  process.env.AIWS_DATA_DIR = dataDir;
  process.env.AIWS_REQUIRE_SETUP_CODE = "0";
});
afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
  delete process.env.AIWS_DATA_DIR;
  delete process.env.AIWS_REQUIRE_SETUP_CODE;
});

const post = (url: string, body: unknown, headers: Record<string, string> = {}): Request =>
  new Request("http://localhost" + url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const cookieOf = (res: Response): string => (res.headers.get("set-cookie") ?? "").split(";")[0];

/** Пользователь в auth-блоке (для сверок без HTTP-маршрутов); хэши/соли — по правилам схемы. */
function seedUser(): UserAccount {
  const user: UserAccount = { id: "u1", login: "admin", role: "admin", passSalt: "a".repeat(16), passHash: "b".repeat(32), createdAt: 1 };
  writeAuthBlock({ users: [user], sessions: [], fails: [], apiKeys: [], audit: [] });
  return user;
}

describe("выпуск резервных кодов", () => {
  it("generateBackupCodes: ровно 10 кодов формата xxxxx-xxxxx, без похожих символов, все уникальны", () => {
    const codes = generateBackupCodes();
    expect(codes).toHaveLength(BACKUP_CODES_COUNT);
    expect(new Set(codes).size).toBe(BACKUP_CODES_COUNT);
    for (const code of codes) {
      expect(code).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
      expect(code).not.toMatch(/[ILO01]/); // похожие символы исключены из алфавита
    }
    // Каждая генерация — новый случайный набор
    expect(generateBackupCodes().some((c) => !codes.includes(c))).toBe(true);
  });
});

describe("verifyBackupCode и saveBackupCodes", () => {
  it("верный код принимается один раз: повтор — false, чужой код — false", async () => {
    const [code, other] = generateBackupCodes(2);
    const user = seedUser();
    // saveBackupCodes пишет в auth-блок только хэши — открытый код в secrets.json не попадает
    const entries = saveBackupCodes(user, [code, other]);
    expect(readAuthBlock()!.users[0].backupCodes).toHaveLength(2);
    const onDisk = fs.readFileSync(path.join(dataDir, "secrets.json"), "utf8");
    expect(onDisk).not.toContain(code);
    expect(onDisk).not.toContain(other);
    expect(entries.every((e) => !e.hash.includes(code))).toBe(true);

    // Регистр, дефисы и пробелы в вводе не мешают сверке
    expect(verifyBackupCode(readAuthBlock()!.users[0], ` ${code.toLowerCase()}-`)).toBe(true);
    // Код погашен: повторно — false, в secrets.json остался с признаком used
    const after = readAuthBlock()!.users[0];
    expect(after.backupCodes?.find((c) => c.used)).toBeTruthy();
    expect(verifyBackupCode(after, code)).toBe(false);
    expect(verifyBackupCode(after, "ZZZZZ-ZZZZZ")).toBe(false);
    // Второй код из выпуска ещё жив
    expect(verifyBackupCode(after, other)).toBe(true);
  });
});

describe("вход по резервному коду через маршрут входа", () => {
  it("резервный код открывает сессию с пометкой usedBackupCode и «сгорает»; второй раз — 401", async () => {
    const boot = await bootstrapRoute(post("/api/auth/bootstrap", { login: "admin", password: "Password123", password2: "Password123" }));
    expect(boot.status).toBe(200);
    const cookie = cookieOf(boot);
    const setup = await totpRoute(post("/api/auth/totp", { action: "setup" }, { cookie }));
    const { secret } = (await setup.json()) as { secret: string };
    const enable = await totpRoute(post("/api/auth/totp", { action: "enable", code: totpAt(secret, Date.now()) }, { cookie }));
    expect(enable.status).toBe(200);
    const { codes } = (await enable.json()) as { codes: string[] };
    expect(codes).toHaveLength(BACKUP_CODES_COUNT);

    const byBackup = await loginRoute(post("/api/auth/login", { login: "admin", password: "Password123", code: codes[0] }, { "x-forwarded-for": "10.0.0.1" }));
    expect(byBackup.status).toBe(200);
    expect(((await byBackup.json()) as { usedBackupCode?: boolean }).usedBackupCode).toBe(true);
    const again = await loginRoute(post("/api/auth/login", { login: "admin", password: "Password123", code: codes[0] }, { "x-forwarded-for": "10.0.0.1" }));
    expect(again.status).toBe(401); // код «сгорел»
    const fresh = await loginRoute(post("/api/auth/login", { login: "admin", password: "Password123", code: codes[1] }, { "x-forwarded-for": "10.0.0.1" }));
    expect(fresh.status).toBe(200);
    expect(((await fresh.json()) as { usedBackupCode?: boolean }).usedBackupCode).toBe(true);
  });
});
