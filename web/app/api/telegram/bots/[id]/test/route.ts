import { ApiError } from "@/lib/api/types";
import { guardTenantApi } from "@/lib/server/auth";
import { tgGetMe } from "@/lib/server/telegram/api";
import { errorResponse } from "@/lib/server/store";
import { readTelegramBlock, writeTelegramBlock } from "@/lib/server/secrets";

/**
 * «Проверить соединение» бота (этап 22, админ): getMe — проверка токена и @username.
 * Честный результат: сбой возвращается в ответе маршрута, а не маскируется успехом.
 * Успешная проверка сохраняет botUsername (отображается в Настройках).
 */

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    const block = readTelegramBlock();
    const bot = block?.bots.find((b) => b.id === id);
    if (!block || !bot) throw new ApiError("not_found", `Бот ${id} не найден`);
    try {
      const me = await tgGetMe(bot.token, {});
      const botUsername = me.username ?? bot.botUsername;
      if (botUsername && botUsername !== bot.botUsername) {
        writeTelegramBlock({ ...block, bots: block.bots.map((b) => (b.id === id ? { ...b, botUsername } : b)) });
      }
      return Response.json({
        ok: true,
        bot: { name: me.first_name ?? bot.name, username: me.username ?? null, id: me.id },
        message: `Токен действует — бот @${me.username ?? "(без username)"} отвечает`
      });
    } catch (e) {
      return Response.json({
        ok: false,
        bot: null,
        message: e instanceof Error ? e.message.slice(0, 300) : "неизвестная ошибка Telegram API"
      });
    }
  } catch (e) {
    return errorResponse(e);
  }
}
