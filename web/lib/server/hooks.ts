import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { HooksBlock, InboundHook, OutboundBlock } from "@/lib/integrations/types";
import { notifyErrorSchema } from "@/lib/integrations/types";
import { readCredentials, writeCredentials } from "@/lib/server/secrets";

/**
 * Входящие вебхуки (этап 34): endpoint POST /api/hook/<id> для сторонних систем → шина
 * событий этапа 23 (код hook.received) → правила автоматизаций этапа 27. Защита — отдельный
 * секрет на endpoint (прецедент API-ключей этапа 28): сравнение timingSafeEqual, в браузер
 * секрет уходит один раз при создании и дальше только маской maskSecret(). Блок hooks в
 * secrets.json — вне снимка, экспорта данных и клиента (как все ключи).
 */

export const MAX_HOOKS = 10;
/** Лимит тела входящего вебхука: больше — 413 (честный отказ, не тихая обрезка). */
export const MAX_HOOK_BODY_BYTES = 262_144;

/** Формат id: hook-<8 hex>; секрет: whk_<32 hex> — префиксы для различения в логах. */
export function generateHookId(): string {
  return `hook-${randomBytes(4).toString("hex")}`;
}

export function generateHookSecret(): string {
  return `whk_${randomBytes(16).toString("hex")}`;
}

export function hookSecretHash(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

/** Постоянное сравнение секрета из запроса с сохранённым (без утечки по времени). */
export function hookSecretMatches(requestSecret: string, storedSecret: string): boolean {
  const a = hookSecretHash(requestSecret);
  const b = hookSecretHash(storedSecret);
  return a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

/** Блок входящих вебхуков; блока нет — пустой список. */
export function readHooksBlock(): HooksBlock {
  return readCredentials().hooks ?? { hooks: [] };
}

export function writeHooksBlock(block: HooksBlock): void {
  writeCredentials({ ...readCredentials(), hooks: block });
}

/** Список без секретов — для GET /api/hooks (в браузер уходит только маска). */
export function hooksSafeList(): Array<Omit<InboundHook, "secret"> & { secretMasked: string }> {
  return readHooksBlock().hooks.map(({ secret, ...rest }) => ({ ...rest, secretMasked: maskHookSecret(secret) }));
}

export function maskHookSecret(secret: string): string {
  return `••••${secret.slice(-4)}`;
}

export function hookById(id: string): InboundHook | undefined {
  return readHooksBlock().hooks.find((h) => h.id === id);
}

/** Создаёт вебхук и возвращает его с полным секретом (показывается один раз). */
export function createHook(name: string): InboundHook {
  const block = readHooksBlock();
  if (block.hooks.length >= MAX_HOOKS) {
    throw new Error(`Больше ${MAX_HOOKS} вебхуков создать нельзя — удалите ненужный`);
  }
  const hook: InboundHook = {
    id: generateHookId(),
    name,
    secret: generateHookSecret(),
    enabled: true,
    createdAt: Date.now()
  };
  writeHooksBlock({ hooks: [...block.hooks, hook] });
  return hook;
}

export function updateHook(id: string, patch: Partial<Pick<InboundHook, "name" | "enabled">>): InboundHook | undefined {
  const block = readHooksBlock();
  const idx = block.hooks.findIndex((h) => h.id === id);
  if (idx === -1) return undefined;
  const next = { ...block.hooks[idx], ...patch };
  block.hooks[idx] = next;
  writeHooksBlock(block);
  return next;
}

export function deleteHook(id: string): boolean {
  const block = readHooksBlock();
  const hooks = block.hooks.filter((h) => h.id !== id);
  if (hooks.length === block.hooks.length) return false;
  writeHooksBlock({ hooks });
  return true;
}

/** Записывает итог последнего запроса (200/4xx) — сбой записи не роняет ответ endpoint. */
export function touchHook(id: string, status: number, error?: string): void {
  try {
    const block = readHooksBlock();
    const idx = block.hooks.findIndex((h) => h.id === id);
    if (idx === -1) return;
    const entry: InboundHook = { ...block.hooks[idx], lastReceivedAt: Date.now(), lastStatus: status };
    if (error) {
      entry.lastError = { message: error.slice(0, 300), at: Date.now() };
    } else {
      delete entry.lastError;
    }
    block.hooks[idx] = entry;
    writeHooksBlock(block);
  } catch (e) {
    console.warn(`[hooks] статус не записан: ${e instanceof Error ? e.message : "неизвестная ошибка"}`);
  }
}

/** Плоские скаляры тела вебхука — поля условий правил этапа 27 (name/from — как у каналов). */
export function hookPayloadFields(body: Record<string, unknown>): Record<string, string | boolean | number | undefined | null> {
  const payload: Record<string, string | boolean | number | undefined | null> = {
    bodyJson: JSON.stringify(body).slice(0, 2000)
  };
  for (const [k, v] of Object.entries(body)) {
    if (v === null || v === undefined) continue;
    const t = typeof v;
    if (t === "string" || t === "boolean" || t === "number") payload[k] = v as string | boolean | number;
  }
  return payload;
}

/* ---------------------------------------------------------------- Выгрузка лидов наружу (этап 34) */

/** Блок выгрузки; блока нет — приёмник не настроен. */
export function readOutboundBlock(): OutboundBlock | null {
  return readCredentials().outbound ?? null;
}

export function writeOutboundBlock(block: OutboundBlock): void {
  writeCredentials({ ...readCredentials(), outbound: block });
}

/** Вычитывает блок и обновляет статус последней выгрузки (успех или честная ошибка). */
export function saveOutboundResult(id: "success", sentAt: number, count: number): void;
export function saveOutboundResult(id: "error", message: string): void;
export function saveOutboundResult(id: "success" | "error", a: number | string, b?: number): void {
  const block = readOutboundBlock();
  if (!block) return;
  if (id === "success") {
    writeOutboundBlock({ ...block, lastSentAt: a as number, lastCount: b ?? 0, lastError: undefined });
  } else {
    writeOutboundBlock({ ...block, lastError: notifyErrorSchema.parse({ message: String(a).slice(0, 300), at: Date.now() }) });
  }
}
