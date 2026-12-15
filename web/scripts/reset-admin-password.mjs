#!/usr/bin/env node
/* reset-admin-password.mjs — восстановление доступа (R4A): смена пароля пользователя напрямую
   в .data/secrets.json, без HTTP-маршрутов. Запуск: npm run admin:reset -- <логин> [--reset-2fa]
   Новый пароль запрашивается в терминале скрытым вводом (эхо подавлено) с подтверждением;
   пароль и его хэш никогда не печатаются. Все сессии пользователя отзываются; при флаге
   --reset-2fa сбрасывается TOTP-секрет и выпускается НОВЫЙ набор из 10 резервных кодов:
   они печатаются в терминал ОДИН раз (по одному на строку), в secrets.json остаются только
   scrypt-хэши — до повторного включения TOTP вход возможен по паролю и резервному коду.
   Формат auth-блока повторяет lib/server/secrets.ts: scrypt-хэш 32 байта, соль 16 байт hex,
   атомарная запись 0600. Если secrets.json зашифрован (пункт 1.5, строка «enc:v1:…»), скрипт
   расшифровывает его ключом AIWS_MASTER_KEY или файлом <dataDir>/master.key и зашифровывает
   обратно; без ключа — понятная ошибка. Логика шифрования дублирует lib/server/crypto.ts. */
import { randomBytes, scryptSync, createCipheriv, createDecipheriv } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";

const dataDir = process.env.AIWS_DATA_DIR || path.join(process.cwd(), ".data");
const secretsPath = path.join(dataDir, "secrets.json");

const args = process.argv.slice(2);
const login = args.find((a) => !a.startsWith("--"));
const reset2fa = args.includes("--reset-2fa");

if (!login) {
  console.error("Использование: npm run admin:reset -- <логин> [--reset-2fa]");
  process.exit(1);
}

if (!fs.existsSync(secretsPath)) {
  console.error(`Файл ${secretsPath} не найден — учётные записи ещё не созданы (bootstrap не выполнен).`);
  process.exit(1);
}

/* ---------- шифрование secrets.json (пункт 1.5) — дубликат lib/server/crypto.ts для .mjs */
const ENC_PREFIX = "enc:v1:";

/** Ключ AES-256: AIWS_MASTER_KEY (hex или base64, 32 байта) либо файл <dataDir>/master.key. */
function loadMasterKey() {
  const env = process.env.AIWS_MASTER_KEY;
  if (env && env.trim()) {
    const raw = env.trim();
    const buf = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
    if (buf.length !== 32) throw new Error("AIWS_MASTER_KEY задан, но это не 32 байта (hex-64 или base64)");
    return buf;
  }
  const keyPath = path.join(dataDir, "master.key");
  if (!fs.existsSync(keyPath)) return null; // ключа нет — файл должен быть открытым текстом
  return fs.readFileSync(keyPath);
}

function decryptFile(text) {
  const key = loadMasterKey();
  if (!key) {
    console.error("Файл secrets.json зашифрован, но ключ недоступен — задайте AIWS_MASTER_KEY (или положите <dataDir>/master.key).");
    process.exit(1);
  }
  // После префикса "enc:v1:" идут три base64-части: iv, тег аутентичности, данные.
  const [iv, tag, data] = text.slice(ENC_PREFIX.length).split(":");
  if (!iv || !tag || !data) {
    console.error("Файл secrets.json имеет неизвестный формат шифротекста.");
    process.exit(1);
  }
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

function encryptFile(plain, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${ENC_PREFIX}${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${data.toString("base64")}`;
}

const rawFile = fs.readFileSync(secretsPath, "utf8");
const wasEncrypted = rawFile.startsWith(ENC_PREFIX);
let masterKey = null;
if (wasEncrypted) {
  masterKey = loadMasterKey();
  if (!masterKey) {
    console.error("Файл secrets.json зашифрован, но ключ недоступен — задайте AIWS_MASTER_KEY (или положите <dataDir>/master.key).");
    process.exit(1);
  }
}

let file;
try {
  file = JSON.parse(wasEncrypted ? decryptFile(rawFile) : rawFile);
} catch (e) {
  console.error("Файл secrets.json повреждён:", e.message);
  process.exit(1);
}
const auth = file?.auth;
if (!auth || !Array.isArray(auth.users)) {
  console.error("В secrets.json нет блока auth с пользователями.");
  process.exit(1);
}
const user = auth.users.find((u) => u.login.toLowerCase() === login.toLowerCase());
if (!user) {
  console.error(`Пользователь «${login}» не найден. Есть: ${auth.users.map((u) => u.login).join(", ") || "—"}`);
  process.exit(1);
}

/** Скрытый ввод: raw-режим терминала, эхо подавлено; Backspace работает, Ctrl+C — выход. */
function askHidden(question) {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) {
      // Конвейер/неинтерактивный запуск: сырой режим недоступен — читаем строку как есть.
      const rl = readline.createInterface({ input: stdin, output: process.stderr, terminal: false });
      process.stderr.write(question);
      rl.once("line", (line) => resolve(line));
      rl.once("close", () => reject(new Error("ввод прерван")));
      return;
    }
    process.stderr.write(question);
    const chars = [];
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    const cleanup = () => {
      stdin.setRawMode(wasRaw);
      stdin.pause();
      stdin.removeListener("data", onData);
    };
    const onData = (buf) => {
      const s = buf.toString("utf8");
      if (s === "\r" || s === "\n") {
        cleanup();
        process.stderr.write("\n");
        resolve(chars.join(""));
      } else if (s === "\u0003") {
        cleanup();
        process.stderr.write("\nПрервано.\n");
        process.exit(1);
      } else if (s === "\u007f" || s === "\b") {
        chars.pop();
      } else if (s >= " ") {
        chars.push(s);
      }
    };
    stdin.on("data", onData);
  });
}

const PASSWORD_MIN = 10;
function validatePassword(p) {
  if (p.length < PASSWORD_MIN) return `Пароль должен быть не короче ${PASSWORD_MIN} знаков`;
  if (!/\d/.test(p)) return "Пароль должен содержать хотя бы одну цифру";
  if (p.length > 100) return "Пароль слишком длинный (максимум 100 знаков)";
  return null;
}

let password;
let password2;
try {
  password = await askHidden("Новый пароль (скрытый ввод, от 10 знаков и хотя бы одна цифра): ");
  password2 = await askHidden("Повторите новый пароль: ");
} catch {
  console.error("Ввод прерван — пароль не изменён.");
  process.exit(1);
}

const problem = validatePassword(password);
if (problem) {
  console.error(problem + " Пароль не изменён.");
  process.exit(1);
}
if (password !== password2) {
  console.error("Пароль и подтверждение не совпадают. Пароль не изменён.");
  process.exit(1);
}

// Тот же формат, что lib/server/auth.ts: scryptSync(secret, salt, 32).toString("hex"), соль 16 байт hex.
const salt = randomBytes(16).toString("hex");
user.passHash = scryptSync(password, salt, 32).toString("hex");
user.passSalt = salt;

// Все сессии пользователя отзываются: старые куки больше не открывают API.
auth.sessions = (auth.sessions ?? []).filter((s) => s.userId !== user.id);

// Счётчики неудач входа этого логина гасятся, чтобы блокировка не мешала новому входу.
auth.fails = (auth.fails ?? []).filter((f) => f.login !== user.login);
if (Array.isArray(auth.loginTrace)) auth.loginTrace = auth.loginTrace.filter((t) => t.login !== user.login);

if (reset2fa) {
  const had2fa = !!user.totpSecret || !!user.totpEnabled;
  delete user.totpSecret;
  delete user.totpLastStep;
  if (had2fa) {
    // Пункт 1.3: при --reset-2fa выпускается НОВЫЙ набор из 10 резервных кодов — печатаются
    // в терминал один раз, в secrets.json остаются только scrypt-хэши. Формат кодов и хэшей
    // соответствует lib/server/auth.ts (BACKUP_ALPHABET без похожих символов, scrypt 32 байта).
    const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    const chunk = (bytes) => Array.from({ length: 5 }, (_, k) => ALPHABET[bytes[k] % ALPHABET.length]).join("");
    user.totpEnabled = true;
    const codes = [];
    const entries = [];
    for (let i = 0; i < 10; i += 1) {
      const bytes = randomBytes(10);
      const code = `${chunk(bytes.subarray(0, 5))}-${chunk(bytes.subarray(5, 10))}`;
      codes.push(code);
      const salt = randomBytes(16).toString("hex");
      entries.push({ hash: scryptSync(code.replace("-", ""), salt, 32).toString("hex"), salt, used: false, createdAt: Date.now() });
    }
    user.backupCodes = entries;
    console.log("\nНовые резервные коды 2FA (запишите их сейчас — коды больше не будут показаны):");
    for (const c of codes) console.log(c);
    console.log("");
  } else {
    delete user.totpEnabled;
    delete user.backupCodes;
  }
}

// Атомарная запись с правами 0600, как writeCredentials в lib/server/secrets.ts.
// Зашифрованный файл шифруется обратно тем же ключом (пункт 1.5); открытый текст остаётся
// открытым — ключ создаёт приложение при первой записи через lib/server/crypto.ts.
const outText = wasEncrypted ? encryptFile(JSON.stringify(file), masterKey) : JSON.stringify(file);
const tmp = `${secretsPath}.tmp`;
fs.writeFileSync(tmp, outText, { mode: 0o600 });
fs.renameSync(tmp, secretsPath);
try { fs.chmodSync(secretsPath, 0o600); } catch { /* режим уже 0600 */ }

console.log(`Готово: пароль пользователя «${user.login}» изменён, его сессии отозваны (${reset2fa ? "2FA сброшена" : "2FA не тронута"}). Войдите с новым паролем.`);
