import { createHmac, randomBytes } from "node:crypto";
import { APP_NAME } from "@/lib/config";

/**
 * TOTP (RFC 6238) без внешних пакетов (этап 29): HMAC-SHA1 по base32-секрету, окно 30 секунд,
 * допуск ±1 шаг (часы сервера и телефона могут расходиться). Секрет генерируется как 20 байт
 * entropy → base32 (32 символа). Секрет хранится в auth-блоке secrets.json (вне снимка и
 * экспорта) — как парольные хэши: секрет нужен для генерации кодов, восстановимому виду.
 */

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** base32-кодирование (RFC 4648, без паддинга) — стандарт для TOTP-секретов. */
export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

/** base32-декодирование; неверные символы отбрасываются (приложение-аутентификатор копирует секрет как есть). */
export function base32Decode(s: string): Buffer {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of s.toUpperCase()) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** Новый TOTP-секрет: 20 байт entropy (160 бит, рекомендация RFC 4226). */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

/** otpauth:// URI для ручного ввода в аутентификатор (Google Authenticator, 1Password и т.п.). */
export function totpUri(secret: string, login: string): string {
  /** issuer и метка аккаунта — из APP_NAME (правило проекта: название не хардкодится вне lib/config.ts). */
  const issuer = encodeURIComponent(APP_NAME);
  return `otpauth://totp/${encodeURIComponent(APP_NAME + ":" + login)}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

/** Шестизначный код для момента времени (мс); step 30 сек. */
export function totpAt(secret: string, timeMs: number): string {
  const counter = Math.floor(timeMs / 30_000);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 2 ** 32), 0);
  buf.writeUInt32BE(counter % 2 ** 32, 4);
  const hmac = createHmac("sha1", base32Decode(secret)).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 15;
  const bin = ((hmac[offset] & 127) << 24) | (hmac[offset + 1] << 16) | (hmac[offset + 2] << 8) | hmac[offset + 3];
  return String(bin % 1_000_000).padStart(6, "0");
}

/** Проверка кода: текущий шаг ±1 (окно ±30 сек). Сравнение строк с постоянным временем не критично — код живёт 30 сек. */
export function verifyTotp(secret: string, code: string, timeMs = Date.now()): boolean {
  return totpStepOf(secret, code, timeMs) !== null;
}

/**
 * Шаг (номер 30-секундного окна), которому соответствует код, или null — код не из окна ±1.
 * Возвращает канонический шаг самого кода: совпадение при обходе окна всегда приходится на один
 * и тот же шаг (независимо от того, насколько текущее время ушло вперёд/назад в пределах ±1),
 * поэтому значение стабильно и годится для replay-защиты входа: использованный шаг запоминается
 * (totpLastStep пользователя) и код этого или более старого шага повторно не принимается.
 */
export function totpStepOf(secret: string, code: string, timeMs = Date.now()): number | null {
  const clean = (code ?? "").replace(/\D/g, "");
  if (clean.length !== 6) return null;
  const base = Math.floor(timeMs / 30_000);
  for (const drift of [-1, 0, 1]) {
    if (totpAt(secret, (base + drift) * 30_000) === clean) return base + drift;
  }
  return null;
}
