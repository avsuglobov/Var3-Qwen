/**
 * Шифрование secrets.json (R4B, пункт 1.5): AES-256-GCM — roundtrip encrypt→decrypt, формат
 * enc:v1: с четырьмя частями, идемпотентность decryptValue на не-enc строках, чужой ключ →
 * понятная ошибка; сквозной кейс writeCredentials → на диске «enc:v1:…» → readCredentials
 * возвращает исходные данные; при заданном AIWS_MASTER_KEY используется он (master.key не
 * создаётся). Ключ — env или файл master.key 0600 (кэш модуля сбрасывается между кейсами).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ENC_PREFIX, decryptValue, encryptValue, masterKeyPath, resetMasterKeyCache } from "@/lib/server/crypto";
import { isEncryptedEnvelope } from "@/lib/server/secrets";
import { readCredentials, writeCredentials } from "@/lib/server/secrets";
import type { CredentialsFile } from "@/lib/integrations/types";

let dir = "";
const KEY_A = "aa".repeat(32); // 32 байта hex
const KEY_B = "bb".repeat(32);

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-crypto-"));
  process.env.AIWS_DATA_DIR = dir;
  delete process.env.AIWS_MASTER_KEY;
  resetMasterKeyCache();
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  delete process.env.AIWS_DATA_DIR;
  delete process.env.AIWS_MASTER_KEY;
  resetMasterKeyCache();
});

describe("encryptValue / decryptValue", () => {
  it("roundtrip: шифрование → расшифровка возвращает исходный текст", () => {
    process.env.AIWS_MASTER_KEY = KEY_A;
    resetMasterKeyCache();
    const plain = JSON.stringify({ version: 1, credentials: {}, auth: { secret: "секрет-с-кириллицей 🤖" } });
    expect(decryptValue(encryptValue(plain))).toBe(plain);
  });

  it("формат enc:v1: — 4 части (v1, iv, tag, ciphertext), каждый раз новый iv", () => {
    process.env.AIWS_MASTER_KEY = KEY_A;
    resetMasterKeyCache();
    const enc = encryptValue("текст");
    expect(enc.startsWith(ENC_PREFIX)).toBe(true);
    // Формат enc:v1:<iv>:<tag>:<ciphertext> — после префикса три base64-части
    const parts = enc.slice(ENC_PREFIX.length).split(":");
    expect(parts).toHaveLength(3);
    expect(enc.split(":")).toHaveLength(5); // enc, v1, iv, tag, ciphertext
    for (const part of parts) expect(part).toMatch(/^[A-Za-z0-9+/=]+$/);
    expect(decryptValue(enc)).toBe("текст");
    // IV случайный — шифротексты одного текста различаются
    expect(encryptValue("текст")).not.toBe(enc);
  });

  it("decryptValue идемпотентен: не-enc строка возвращается как есть", () => {
    process.env.AIWS_MASTER_KEY = KEY_A;
    resetMasterKeyCache();
    expect(decryptValue('{"version":1}')).toBe('{"version":1}');
    expect(decryptValue("")).toBe("");
    expect(decryptValue("enc:v2:broken")).toBe("enc:v2:broken"); // другой префикс — не наш формат
  });

  it("чужой ключ → понятная ошибка (не мусор вместо данных)", async () => {
    process.env.AIWS_MASTER_KEY = KEY_A;
    resetMasterKeyCache();
    const enc = encryptValue("секрет");
    process.env.AIWS_MASTER_KEY = KEY_B;
    resetMasterKeyCache();
    await expect(() => decryptValue(enc)).toThrow(/мастер-ключ не подходит/);
  });

  it("ключ из env приоритетен; без env ключ создаётся в master.key с правами 0600", async () => {
    // Без env: файл создаётся при первом обращении
    const keyPath = masterKeyPath();
    expect(fs.existsSync(keyPath)).toBe(false);
    const enc = encryptValue("данные");
    expect(fs.existsSync(keyPath)).toBe(true);
    expect(fs.statSync(keyPath).mode & 0o777).toBe(0o600);
    expect(decryptValue(enc)).toBe("данные");
    // Env задан: файл master.key не создаётся, расшифровка им и шифруется
    const fresh = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-crypto-env-"));
    try {
      process.env.AIWS_DATA_DIR = fresh;
      process.env.AIWS_MASTER_KEY = KEY_A;
      resetMasterKeyCache();
      expect(fs.existsSync(masterKeyPath())).toBe(false);
      expect(decryptValue(encryptValue("по ключу из env"))).toBe("по ключу из env");
      expect(fs.existsSync(masterKeyPath())).toBe(false);
    } finally {
      fs.rmSync(fresh, { recursive: true, force: true });
    }
  });
});

describe("сквозной кейс: secrets.json шифруется целиком", () => {
  const sample: CredentialsFile = {
    version: 1,
    credentials: { "int-api": { fields: { apiKey: "ключ-интеграции-123" }, updatedAt: 1 } },
    auth: {
      users: [{ id: "u1", login: "admin", passHash: "h".repeat(32), passSalt: "s".repeat(16), role: "admin", createdAt: 1 }],
      sessions: [],
      fails: [],
      apiKeys: [],
      audit: []
    }
  };

  it("writeCredentials → на диске enc:v1:… → readCredentials возвращает исходные данные", () => {
    process.env.AIWS_MASTER_KEY = KEY_A;
    resetMasterKeyCache();
    writeCredentials(sample);
    const onDisk = fs.readFileSync(path.join(dir, "secrets.json"), "utf8");
    expect(isEncryptedEnvelope(onDisk)).toBe(true); // конверт {encrypted:true,v:1,iv,tag,data}
    expect(onDisk).not.toContain("ключ-интеграции-123"); // открытых ключей на диске нет
    expect(readCredentials()).toEqual(sample);
  });

  it("плоский JSON (установки до миграции) читается как раньше", () => {
    fs.writeFileSync(path.join(dir, "secrets.json"), JSON.stringify(sample), { mode: 0o600 });
    expect(readCredentials()).toEqual(sample);
    // Следующая запись мигрирует файл на шифрование
    writeCredentials(sample);
    expect(isEncryptedEnvelope(fs.readFileSync(path.join(dir, "secrets.json"), "utf8"))).toBe(true);
  });
});
