import { z } from "zod";
import { ApiError } from "@/lib/api/types";
import { messengerBlockSchema, messengerChannelSchema, messengerProviderSchema } from "@/lib/integrations/types";
import { guardTenantApi } from "@/lib/server/auth";
import { readMessengerBlock, writeMessengerBlock } from "@/lib/server/secrets";
import { channelView, newMessengerChannelId, newMessengerWebhookSecret } from "@/lib/server/messenger";
import { logAudit } from "@/lib/server/audit-log";
import { DEFAULT_WORKSPACE_ID, currentWorkspaceId } from "@/lib/server/workspaces/context";
import { errorResponse, readJsonBody } from "@/lib/server/store";

/**
 * Конфигурация агрегаторов мессенджеров (Волна 2, Шаг 6) — карточка «Мессенджеры (WhatsApp/VK/Max)»
 * на «Интеграциях»: GET — список каналов (ключи и ID каналов масками), PUT — сохранение блока
 * целиком (только админ): добавление/правка каналов с выбором провайдера (Wazzup24 / Green-API /
 * Salebot), API-ключом и ID канала; секрет вебхука генерируется на сервере и показывается один
 * раз. Хранение — блок messenger в зашифрованных секретах воркспейса
 * .data/secrets-ws/<workspaceId>.json (изоляция арендаторов).
 */

const channelInputSchema = z.object({
  id: z.string().min(1).max(60).optional(),
  name: z.string().min(1).max(120),
  provider: messengerProviderSchema,
  /** Пусто (у существующего канала) — оставить прежний ключ/ID; у нового обязательно. */
  apiKey: z.string().max(300).optional(),
  channelId: z.string().max(120).optional(),
  /** Пересоздание секрета вебхука (показывается один раз в ответе). */
  regenerateSecret: z.boolean().optional(),
  enabled: z.boolean().optional()
});

const putSchema = z.object({
  channels: z.array(channelInputSchema).max(10).default([])
});

export async function GET(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  const block = readMessengerBlock();
  return Response.json({
    workspaceId: currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID,
    channels: (block?.channels ?? []).map(channelView)
  });
}

export async function PUT(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const body = putSchema.safeParse(await readJsonBody(req));
    if (!body.success) {
      throw new ApiError("validation", `Некорректные настройки мессенджеров: ${body.error.issues[0]?.message ?? "проверьте поля"}`);
    }
    const existing = readMessengerBlock()?.channels ?? [];
    const ids = new Set<string>();
    const channels = body.data.channels.map((input) => {
      let id = input.id;
      if (id && ids.has(id)) throw new ApiError("validation", `Дубликат id канала: ${id}`);
      if (!id) id = newMessengerChannelId();
      ids.add(id);
      const prev = existing.find((c) => c.id === id);
      const apiKey = input.apiKey?.trim() || prev?.apiKey;
      const channelIdValue = input.channelId?.trim() || prev?.channelId;
      if (!apiKey || apiKey.length < 4) throw new ApiError("validation", `Канал «${input.name}»: задайте API-ключ агрегатора`);
      if (!channelIdValue) throw new ApiError("validation", `Канал «${input.name}»: задайте ID канала/инстанса агрегатора`);
      const secret = input.regenerateSecret || !prev ? newMessengerWebhookSecret() : prev.webhookSecret;
      const parsed = messengerChannelSchema.parse({
        id,
        name: input.name.trim(),
        provider: input.provider,
        apiKey,
        channelId: channelIdValue,
        webhookSecret: secret,
        enabled: input.enabled ?? prev?.enabled ?? true,
        createdAt: prev?.createdAt ?? Date.now(),
        ...(prev?.lastError ? { lastError: prev.lastError } : {}),
        ...(prev?.lastOkAt ? { lastOkAt: prev.lastOkAt } : {})
      });
      return parsed;
    });
    writeMessengerBlock(messengerBlockSchema.parse({ channels }));
    // Волна 3 (Шаг 10): изменение каналов мессенджеров — событие аудита; API-ключи и секреты
    // вебхуков в описание не попадают (только провайдер, имя и признак новой записи).
    const added = channels.filter((c) => !existing.some((e) => e.id === c.id));
    logAudit({
      action: "messenger.update",
      targetType: "messenger",
      targetId: null,
      summary: `Каналы мессенджеров сохранены (${channels.length}); добавлены: ${added.map((c) => `«${c.name}» (${c.provider})`).join(", ") || "нет"}`,
      req
    });
    // Новые секреты в ответе (показываются один раз): только у каналов, где он создан/пересоздан.
    const secrets = channels
      .filter((c, i) => Boolean(body.data.channels[i]?.regenerateSecret) || !existing.some((e) => e.id === c.id))
      .map((c) => ({ id: c.id, webhookSecret: c.webhookSecret }));
    return Response.json({ ok: true, channels: channels.map(channelView), secrets });
  } catch (e) {
    return errorResponse(e);
  }
}
