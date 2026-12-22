import { ApiError } from "@/lib/api/types";
import { telegramAiFlagsSchema } from "@/lib/integrations/types";
import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { readTelegramBlock, writeTelegramBlock } from "@/lib/server/secrets";

/**
 * Настройки Telegram-канала (этап 22, админ): интервал фонового опроса (5–600 с, дефолт 10 с),
 * фиче-флаги AI-функций (решение пользователя: все три включены, каждую можно выключить),
 * транспорт. Волна 4 (Шаг 14): webhook задаётся на уровне бота (кнопка «Установить вебхук»,
 * POST /api/telegram/bots/<id>/webhook, входящий маршрут /api/hook/telegram/<workspaceId>/<botId>);
 * здесь принимается только long-polling (fallback для локальной разработки без HTTPS).
 */

export async function GET(req: Request) {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  const block = readTelegramBlock();
  return Response.json({
    pollIntervalSec: block?.pollIntervalSec ?? 10,
    transport: block?.transport ?? "long-polling",
    aiFlags: block?.aiFlags ?? { summary: true, classify: true, draft: true }
  });
}

export async function PUT(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as Record<string, unknown>;
    const block = readTelegramBlock();
    const next: import("@/lib/integrations/types").TelegramBlock = block ?? { bots: [], pollIntervalSec: 10, transport: "long-polling" };

    if (body["pollIntervalSec"] !== undefined) {
      const n = typeof body["pollIntervalSec"] === "number" ? body["pollIntervalSec"] : Number(body["pollIntervalSec"]);
      if (!Number.isInteger(n) || n < 5 || n > 600) throw new ApiError("validation", "Интервал опроса — целое число секунд от 5 до 600");
      next.pollIntervalSec = n;
    }
    if (body["aiFlags"] !== undefined) {
      const parsed = telegramAiFlagsSchema.safeParse(body["aiFlags"]);
      if (!parsed.success) throw new ApiError("validation", "Флаги AI: булевы поля summary, classify, draft");
      next.aiFlags = parsed.data;
    }
    if (body["transport"] !== undefined) {
      // Волна 4 (Шаг 14): webhook задаётся на уровне каждого бота (кнопка «Установить вебхук»,
      // POST /api/telegram/bots/<id>/webhook); поле transport в блоке осталось для совместимости.
      if (body["transport"] !== "long-polling") {
        throw new ApiError("validation", "Транспорт задаётся на боте: long polling — по умолчанию, webhook — кнопкой «Установить вебхук» у бота");
      }
      next.transport = "long-polling";
    }
    writeTelegramBlock(next);
    return Response.json({ ok: true, pollIntervalSec: next.pollIntervalSec, transport: next.transport, aiFlags: next.aiFlags ?? { summary: true, classify: true, draft: true } });
  } catch (e) {
    return errorResponse(e);
  }
}
