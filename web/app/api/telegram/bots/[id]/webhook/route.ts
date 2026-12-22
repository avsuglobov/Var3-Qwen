import { randomUUID } from "node:crypto";
import { ApiError } from "@/lib/api/types";
import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { maskSecret, readTelegramBlock, writeTelegramBlock } from "@/lib/server/secrets";
import { currentWorkspaceOrDefault } from "@/lib/server/workspaces";
import { logAudit } from "@/lib/server/audit-log";
import { tgDeleteWebhook, tgSetWebhook } from "@/lib/server/telegram/api";

/**
 * Управление webhook-транспортом бота (Волна 4, Шаг 14): POST /api/telegram/bots/[id]/webhook
 * { action: "set" | "delete", url? } — только админ. set: url обязателен и обязан быть https
 * (требование Telegram Bot API; для локальной разработки без HTTPS остаётся long polling —
 * fallback не убран); при первом включении генерируется секрет tgwh-…, вызывается
 * setWebhook (secret_token, allowed_updates с callback_query, drop_pending_updates —
 * «с новых сообщений»), у бота сохраняются webhookUrl/webhookSecret/webhookSetAt. delete:
 * deleteWebhook у Bot API, поля очищаются — бот возвращается к long polling. Секрет в ответах
 * не отдаётся (только маска), в журнал аудита секрет не попадает. Ошибка Bot API — честный
 * 503 (unavailable), поля бота не меняются (сохраняется только то, что подтверждено Telegram).
 */

type Ctx = { params: Promise<{ id: string }> };

/** Бот для клиента: токен и секрет вебхука заменены масками. */
function maskedBot(bot: { id: string; name: string; token: string; botUsername?: string; webhookUrl?: string; webhookSecret?: string; webhookSetAt?: number }) {
  const { token, webhookSecret, ...rest } = bot;
  return {
    ...rest,
    tokenMask: maskSecret(token),
    ...(webhookSecret ? { webhookSecretMask: maskSecret(webhookSecret) } : {})
  };
}

/** Новый секрет вебхука: уходит в setWebhook (secret_token) и проверяется во входящем маршруте. */
function newWebhookSecret(): string {
  return `tgwh-${randomUUID().replaceAll("-", "").slice(0, 24)}`;
}

export async function POST(req: Request, ctx: Ctx) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    const body = (await readJsonBody(req)) as { action?: unknown; url?: unknown };
    if (body.action !== "set" && body.action !== "delete") {
      throw new ApiError("validation", "Поле action должно быть «set» или «delete»");
    }
    const block = readTelegramBlock();
    const index = block?.bots.findIndex((b) => b.id === id) ?? -1;
    if (!block || index < 0 || !block.bots[index]) throw new ApiError("not_found", `Бот ${id} не найден`);
    const bot = block.bots[index]!;

    if (body.action === "delete") {
      await tgDeleteWebhook(bot.token);
      // webhookSecret сохраняется — повторная установка переиспользует его (кнопка «Снять»
      // затем «Установить» не меняет секрет на стороне Telegram).
      const cleared = { ...bot };
      delete cleared.webhookUrl;
      delete cleared.webhookSetAt;
      writeTelegramBlock({ ...block, bots: block.bots.map((b) => (b.id === id ? cleared : b)) });
      logAudit({ action: "messenger.update", targetType: "telegram-bot", targetId: id, summary: `Снят webhook бота Telegram «${bot.name}» — возврат к long polling`, req });
      return Response.json({ ok: true, mode: "long-polling", bot: maskedBot(cleared) });
    }

    // action === "set"
    const url = typeof body.url === "string" ? body.url.trim() : "";
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      throw new ApiError("validation", "Некорректный URL вебхука — ожидается полный адрес https://…/api/hook/telegram/<workspaceId>/<botId>");
    }
    if (parsedUrl.protocol !== "https:") {
      // Честное требование Telegram: setWebhook принимает только https. Локально без HTTPS — long polling.
      throw new ApiError("validation", "Telegram принимает вебхуки только по https — для локальной разработки без HTTPS остаётся long polling");
    }
    if (!parsedUrl.pathname.includes("/api/hook/telegram/")) {
      throw new ApiError("validation", "URL вебхука должен вести на входящий маршрут приложения: /api/hook/telegram/<workspaceId>/<botId>");
    }
    const webhookSecret = bot.webhookSecret ?? newWebhookSecret();
    await tgSetWebhook(bot.token, url, webhookSecret);
    const updated = { ...bot, webhookUrl: url, webhookSecret, webhookSetAt: Date.now() };
    writeTelegramBlock({ ...block, bots: block.bots.map((b) => (b.id === id ? updated : b)) });
    logAudit({ action: "messenger.update", targetType: "telegram-bot", targetId: id, summary: `Установлен webhook бота Telegram «${bot.name}» (${url})`, req });
    return Response.json({ ok: true, mode: "webhook", hookPath: `/api/hook/telegram/${currentWorkspaceOrDefault()}/${id}`, bot: maskedBot(updated) });
  } catch (e) {
    return errorResponse(e);
  }
}
