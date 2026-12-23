import { ApiError } from "@/lib/api/types";
import { telegramBotSchema } from "@/lib/integrations/types";
import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { maskSecret, readTelegramBlock, writeTelegramBlock } from "@/lib/server/secrets";
import { logAudit } from "@/lib/server/audit-log";

/**
 * Один бот Telegram-канала (этап 22). PUT — правка (админ; пустое поле token — «оставить
 * сохранённый токен», форма не требует перепечатывать секрет); DELETE — удаление вместе
 * с курсором и lastError. Токен в ответах — только маска.
 */

type Ctx = { params: Promise<{ id: string }> };

/** Бот для клиента: токен и секрет вебхука заменены маской (Волна 4, Шаг 14); webhookUrl — не секрет, остаётся. */
function maskedBot(bot: { id: string; name: string; token: string; botUsername?: string; webhookUrl?: string; webhookSecret?: string; webhookSetAt?: number }) {
  const { token, webhookSecret, ...rest } = bot;
  return {
    ...rest,
    tokenMask: maskSecret(token),
    ...(webhookSecret ? { webhookSecretMask: maskSecret(webhookSecret) } : {})
  };
}

function findBot(id: string) {
  const block = readTelegramBlock();
  const bot = block?.bots.find((b) => b.id === id);
  if (!block || !bot) throw new ApiError("not_found", `Бот ${id} не найден`);
  return { block, bot };
}

/** PUT /api/telegram/bots/[id] — правка бота (админ). */
export async function PUT(req: Request, ctx: Ctx) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    const { block, bot } = findBot(id);
    const body = (await readJsonBody(req)) as Record<string, unknown>;
    const str = (key: string, fallback: string, max = 200): string => {
      const raw = body[key];
      if (raw === undefined || raw === null || (typeof raw === "string" && raw.trim().length === 0)) return fallback;
      if (typeof raw !== "string") throw new ApiError("validation", `Поле «${key}» должно быть строкой`);
      if (raw.trim().length > max) throw new ApiError("validation", `Поле «${key}» длиннее ${max} знаков`);
      return raw.trim();
    };
    // Пустой token = оставить сохранённый (как у паролей почты этапа 21).
    const tokenRaw = body["token"];
    const token = typeof tokenRaw === "string" && tokenRaw.trim().length > 0 ? tokenRaw.trim() : bot.token;
    const botUsernameRaw = body["botUsername"];
    const botUsername = typeof botUsernameRaw === "string" && botUsernameRaw.trim().length > 0 ? botUsernameRaw.trim() : bot.botUsername;
    const parsed = telegramBotSchema.safeParse({
      ...bot,
      name: str("name", bot.name, 120),
      token,
      ...(botUsername ? { botUsername } : {})
    });
    if (!parsed.success) throw new ApiError("validation", `Некорректные данные бота: ${parsed.error.issues[0]?.message ?? "проверьте поля"}`);
    writeTelegramBlock({ ...block, bots: block.bots.map((b) => (b.id === id ? parsed.data : b)) });
    // Волна 3 (Шаг 10): правка бота — событие аудита (токен в журнал не попадает, только признак замены).
    logAudit({
      action: "messenger.update",
      targetType: "telegram-bot",
      targetId: id,
      summary: `Бот Telegram «${parsed.data.name}» изменён${typeof tokenRaw === "string" && tokenRaw.trim() ? " (токен заменён)" : ""}`,
      req
    });
    return Response.json({ ok: true, bot: maskedBot(parsed.data) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** DELETE /api/telegram/bots/[id] — удаление бота (админ), курсор и lastError уходят вместе с ним. */
export async function DELETE(req: Request, ctx: Ctx) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    const { block, bot } = findBot(id);
    const cursors = Object.fromEntries(Object.entries(block.cursors ?? {}).filter(([key]) => key !== id));
    const lastError = Object.fromEntries(Object.entries(block.lastError ?? {}).filter(([key]) => key !== id));
    writeTelegramBlock({ ...block, bots: block.bots.filter((b) => b.id !== id), cursors, lastError });
    // Волна 3 (Шаг 10): удаление бота — событие аудита.
    logAudit({ action: "messenger.update", targetType: "telegram-bot", targetId: id, summary: `Удалён бот Telegram «${bot.name}»`, req });
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
