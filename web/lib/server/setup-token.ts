import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { readAuthBlock } from "@/lib/server/secrets";

/**
 * Код установки (R4A): на свежей установке (в auth-блоке нет пользователей и нет PIN-ветки)
 * при старте сервера генерируется одноразовый код первого администратора. Он печатается в
 * консоль (в Docker виден через `docker compose logs app`) и хранится в файле .data/setup-token
 * с правами 0600. POST /api/auth/bootstrap требует код и после создания администратора удаляет
 * файл — код одноразовый. Обязателен при NODE_ENV=production; в dev — нет, но если файл
 * существует, код всё равно проверяется. Переменная AIWS_REQUIRE_SETUP_CODE=0|1 переопределяет
 * (0 — выключить проверку совсем, 1 — включить даже в dev). PIN-ветка миграции с установок
 * этапов 15–17 продолжает работать без кода установки.
 */

/** Алфавит кода — без похожих символов (I, L, O, 0, 1). */
const SETUP_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const SETUP_FILE = "setup-token";

export function setupCodePath(): string {
  return path.join(process.env.AIWS_DATA_DIR ?? path.join(process.cwd(), ".data"), SETUP_FILE);
}

/** Требование кода по окружению: AIWS_REQUIRE_SETUP_CODE переопределяет, по умолчанию — production. */
export function setupRequiredByEnv(): boolean {
  const v = process.env.AIWS_REQUIRE_SETUP_CODE;
  if (v === "0") return false;
  if (v === "1") return true;
  return process.env.NODE_ENV === "production";
}

export function setupCodeFileExists(): boolean {
  try {
    fs.accessSync(setupCodePath());
    return true;
  } catch {
    return false;
  }
}

/** Код установки из файла; null — файла нет. */
export function readSetupCode(): string | null {
  try {
    const raw = fs.readFileSync(setupCodePath(), "utf8").trim();
    return raw ? raw : null;
  } catch {
    return null;
  }
}

/** Удаляет файл кода — после успешного создания администратора (код одноразовый). */
export function consumeSetupCode(): void {
  try {
    fs.rmSync(setupCodePath(), { force: true });
  } catch {
    /* файла нет — нечего удалять */
  }
}

/**
 * Нужен ли код установки при bootstrap: включён по окружению или файл выдан, установка
 * свежая (пользователей нет) и это не PIN-миграция (этапы 15–17 — старая ветка без кода).
 */
export function bootstrapNeedsSetupCode(): boolean {
  if (setupRequiredByEnv() === false && !setupCodeFileExists()) return false;
  const auth = readAuthBlock();
  if (auth && (auth.users.length > 0 || auth.pinHash)) return false;
  return true;
}

/** Генерирует код формата xxxx-xxxx из алфавита без похожих символов. */
export function generateSetupCode(): string {
  const bytes = randomBytes(8);
  const chars = Array.from(bytes, (b) => SETUP_ALPHABET[b % SETUP_ALPHABET.length]);
  return `${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`;
}

/**
 * Стартовая точка (instrumentation): на свежей установке выдаёт код, пишет файл 0600 и
 * печатает код в консоль (только код — пароли и секреты сюда никогда не попадают).
 * Повторный запуск и не-свежая установка — ничего не делают.
 */
export function ensureSetupCode(): void {
  if (!setupRequiredByEnv()) return;
  const auth = readAuthBlock();
  if (auth && (auth.users.length > 0 || auth.pinHash)) return; // не свежая установка
  if (setupCodeFileExists()) return; // код уже выдан
  const code = generateSetupCode();
  fs.mkdirSync(path.dirname(setupCodePath()), { recursive: true });
  fs.writeFileSync(setupCodePath(), `${code}\n`, { mode: 0o600 });
  console.log("[setup] Код установки для создания первого администратора: " + code);
}

/** Constant-time сравнение кодов (длины выравниваются sha256-хэшем). */
export function setupCodeMatches(provided: string, expected: string): boolean {
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return a.equals(b);
}
