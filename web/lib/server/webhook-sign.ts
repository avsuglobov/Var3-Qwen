import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * HMAC-SHA256 подпись исходящих вебхуков (Волна 6, Шаг 22 — этап 37): каждая доставка
 * (шина событий — lib/server/events/bus.ts, выгрузка лидов — lib/server/outbound.ts)
 * добавляет к POST заголовки X-AIWS-Timestamp (unix-мс) и X-AIWS-Signature
 * «sha256=<hmac_hex>» от строки `${timestamp}.${rawBody}` с ключом-секретом приёмника.
 * Приёмник проверяет: HMAC(секрет, `${timestamp}.${body}`) === подпись и свежесть timestamp
 * (своя политика окна, обычно ±5 минут) — защита от подделки и replay. Секрет хранится
 * в зашифрованных secrets-ws/<id>.json (AES-256-GCM), в браузер уходит только маской.
 */

/** Подпись тела: hex-HMAC от «timestamp.rawBody» ключом secret. */
export function webhookHmacOf(secret: string, rawBody: string, timestamp: number): string {
  return createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
}

/**
 * Заголовки подписи для исходящего POST: { "X-AIWS-Timestamp": "<мс>", "X-AIWS-Signature":
 * "sha256=<hex>" }. Пустой секрет — {} (заголовки не добавляются, доставка как прежде).
 */
export function webhookSignatureHeaders(secret: string | undefined, rawBody: string, timestamp = Date.now()): Record<string, string> {
  if (!secret) return {};
  return {
    "X-AIWS-Timestamp": String(timestamp),
    "X-AIWS-Signature": `sha256=${webhookHmacOf(secret, rawBody, timestamp)}`
  };
}

/**
 * Проверка подписи приёмником (timing-safe; используется в юнит-тестах и как эталон
 * документированного формата): ожидается заголовок «sha256=<hex>» и timestamp из заголовка.
 */
export function verifyWebhookSignature(secret: string, rawBody: string, timestamp: string | undefined, signatureHeader: string | undefined): boolean {
  if (!timestamp || !signatureHeader) return false;
  const match = /^sha256=([0-9a-f]{64})$/i.exec(signatureHeader.trim());
  if (!match) return false;
  const expected = webhookHmacOf(secret, rawBody, Number(timestamp));
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(match[1].toLowerCase(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}
