import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { AvitoBlock } from "@/lib/integrations/types";

/**
 * Токен входящего вебхука Avito (этап 2, §5 задания): workspaceId в URL не является
 * секретом (виден в UI, логах и подписке), поэтому вебхук защищается криптостойким
 * случайным токеном как обязательным сегментом URL:
 * POST /api/webhooks/avito/<workspaceId>/<token>.
 *
 * Токен — 24 случайных байта (randomBytes) в hex-48, хранится в зашифрованном блоке
 * avito секретов воркспейса (AES-256-GCM, secrets-ws/<id>.json). Создаётся один раз
 * и остаётся стабильным: URL, открытый в карточке, совпадает с URL, который подписывает
 * POST /api/avito/test. Avito Messenger v3 не подписывает вебхуки и не присылает
 * timestamp — защита от подделки строится на неперечислимом токене (192 бита энтропии),
 * защита от повторов — на дедупе по ID сообщения и rate limit middleware; это честное
 * ограничение возможностей провайдера, зафиксированное в коде и документации.
 * Значение токена не логируется и наружу отдаётся только админу воркспейса в составе
 * полного URL вебхука (карточка «Авито»).
 */

/** Длина сегмента валидного токена: hex, 16–64 знаков (48 для новых токенов). */
export function avitoTokenSegmentValid(segment: string | null | undefined): segment is string {
  return typeof segment === "string" && /^[0-9a-f]{16,64}$/.test(segment);
}

/** Новый токен вебхука: 24 случайных байта, hex-48 (192 бита энтропии, неперечислим). */
export function newAvitoWebhookToken(): string {
  return randomBytes(24).toString("hex");
}

/**
 * Маскировка токена в URL вебхука (этап 2, аудит утечек): для логов, диагностических
 * сообщений и сохраняемых lastError сегмент токена заменяется на «<token>» — URL остаётся
 * узнаваемым (workspaceId виден), но секрет в открытый текст не попадает. Полный URL
 * с токеном отдаётся ТОЛЬКО админу воркспейса в отдельном поле webhookUrl карточки
 * («Интеграции → Авито») — там он нужен для подписки у провайдера.
 */
export function maskAvitoWebhookUrl(url: string): string {
  return url.replace(/(\/api\/webhooks\/avito\/[^/\s?#]+\/)([0-9a-f]{16,64})(?=$|[?#\s/])/g, "$1<token>");
}

/**
 * Timing-safe сверка токена запроса с ожидаемым: обе стороны прогоняются через sha256 —
 * длины выравниваются, content_leak через время сравнения исключён (как у кода установки).
 */
export function avitoTokenMatches(provided: string, expected: string): boolean {
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * Гарантирует наличие стабильного токена в блоке: есть валидный — возвращается как есть
 * (URL не меняется между открытием карточки и подпиской); нет — генерируется один раз
 * и сохраняется вместе с блоком.
 */
export function ensureAvitoWebhookToken(block: AvitoBlock): AvitoBlock {
  if (avitoTokenSegmentValid(block.webhookToken)) return block;
  return { ...block, webhookToken: newAvitoWebhookToken() };
}

/**
 * Полный URL вебхука воркспейса: с токеном, если он есть в блоке (новая защищённая схема),
 * без токена — только для ещё не мигрировавших блоков (legacy URL вернёт 404 с подсказкой).
 */
export function avitoWebhookUrlOf(base: string, workspaceId: string, block: AvitoBlock | null): string {
  const root = `${base.replace(/\/+$/, "")}/api/webhooks/avito/${encodeURIComponent(workspaceId)}`;
  return avitoTokenSegmentValid(block?.webhookToken) ? `${root}/${block.webhookToken}` : root;
}
