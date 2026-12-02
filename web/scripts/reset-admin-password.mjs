#!/usr/bin/env node
/* reset-admin-password.mjs — восстановление доступа (R4A): смена пароля пользователя напрямую
   в .data/secrets.json, без HTTP-маршрутов. Запуск: npm run admin:reset -- <логин> [--reset-2fa]
   Новый пароль запрашивается в терминале скрытым вводом (эхо подавлено) с подтверждением;
   пароль и его хэш никогда не печатаются. Все сессии пользователя отзываются; при флаге
   --reset-2fa сбрасывается 2FA (TOTP-секрет, шаг и резервные коды). Формат auth-блока
   повторяет lib/server/secrets.ts: scrypt-хэш 32 байта, соль 16 байт hex, атомарная запись 0600. */
import { randomBytes, scryptSync } from "node:crypto";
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

let file;
try {
  file = JSON.parse(fs.readFileSync(secretsPath, "utf8"));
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
  delete user.totpSecret;
  delete user.totpEnabled;
  delete user.totpLastStep;
  delete user.backupCodes;
}

// Атомарная запись с правами 0600, как writeAuthBlock в lib/server/secrets.ts.
const tmp = `${secretsPath}.tmp`;
fs.writeFileSync(tmp, JSON.stringify(file), { mode: 0o600 });
fs.renameSync(tmp, secretsPath);
try { fs.chmodSync(secretsPath, 0o600); } catch { /* режим уже 0600 */ }

console.log(`Готово: пароль пользователя «${user.login}» изменён, его сессии отозваны (${reset2fa ? "2FA сброшена" : "2FA не тронута"}). Войдите с новым паролем.`);
