import { randomUUID } from "node:crypto";
import { ApiError } from "@/lib/api/types";
import { telegramBotSchema } from "@/lib/integrations/types";
import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { maskSecret, readTelegramBlock, writeTelegramBlock } from "@/lib/server/secrets";
import { logAudit } from "@/lib/server/audit-log";

/**
 * Боты Telegram-канала (этап 22). GET — список с маской токена (токен никогда не покидает
 * сервер). POST — создание бота (только админ: токен Bot API — секрет уровня интеграционных
 * ключей), максимум 3 бота на проект (решение пользователя этапа 22).
 */

function strField(body: Record<string, unknown>, key: string, max: number, required: boolean): string | undefined {
  const raw = body[key];
  if (raw === undefined || raw === null || (typeof raw === "string" && raw.trim().length === 0)) {
    if (required) throw new ApiError("validation", `Не заполнено поле «${key}»`);
    return undefined;
  }
  if (typeof raw !== "string") throw new ApiError("validation", `Поле «${key}» должно быть строкой`);
  const value = raw.trim();
  if (value.length > max) throw new ApiError("validation", `Поле «${key}» длиннее ${max} знаков`);
  return value;
}

/** Бот для клиента: токен и секрет вебхука заменены маской (Волна 4, Шаг 14); webhookUrl — не секрет, остаётся. */
function maskedBot(bot: { id: string; name: string; token: string; botUsername?: string; webhookUrl?: string; webhookSecret?: string; webhookSetAt?: number }) {
  const { token, webhookSecret, ...rest } = bot;
  return {
    ...rest,
    tokenMask: maskSecret(token),
    ...(webhookSecret ? { webhookSecretMask: maskSecret(webhookSecret) } : {})
  };
}

/** GET /api/telegram/bots — список ботов (маски), настройки опроса, флаги AI и последняя ошибка. */
export async function GET(req: Request) {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  const block = readTelegramBlock();
  return Response.json({
    bots: (block?.bots ?? []).map(maskedBot),
    pollIntervalSec: block?.pollIntervalSec ?? 10,
    transport: block?.transport ?? "long-polling",
    aiFlags: block?.aiFlags ?? { summary: true, classify: true, draft: true },
    lastError: block?.lastError ?? {}
  });
}

/** POST /api/telegram/bots — добавление бота (админ); токен — на сервер, имя — свободное. */
export async function POST(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as Record<string, unknown>;
    const name = strField(body, "name", 120, true);
    const token = strField(body, "token", 200, true);
    const botUsername = strField(body, "botUsername", 120, false);
    const parsed = telegramBotSchema.safeParse({
      id: `tgbot-${randomUUID().replaceAll("-", "").slice(0, 8)}`,
      name: name ?? "",
      token: token ?? "",
      ...(botUsername ? { botUsername } : {})
    });
    if (!parsed.success) throw new ApiError("validation", `Некорректные данные бота: ${parsed.error.issues[0]?.message ?? "проверьте поля"}`);
    const bot = parsed.data;
    const block = readTelegramBlock();
    if ((block?.bots.length ?? 0) >= 3) throw new ApiError("validation", "Максимум 3 бота (решение этапа 22)");
    const base = block ?? { bots: [], pollIntervalSec: 10, transport: "long-polling" as const };
    writeTelegramBlock({ ...base, bots: [...base.bots, bot] });
    // Волна 3 (Шаг 10): добавление бота Telegram — событие аудита; токен в журнал не попадает.
    logAudit({ action: "messenger.update", targetType: "telegram-bot", targetId: bot.id, summary: `Добавлен бот Telegram «${bot.name}»`, req });
    return Response.json({ ok: true, bot: maskedBot(bot) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
