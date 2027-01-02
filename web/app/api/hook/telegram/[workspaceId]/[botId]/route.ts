import { handleTelegramUpdate, prepareTelegramIngestCtx, telegramSecretMatches, telegramUpdateErrorText } from "@/lib/server/telegram/handle";
import type { TgUpdate } from "@/lib/server/telegram/api";
import { readTelegramBlock } from "@/lib/server/secrets";
import { runWithWorkspace } from "@/lib/server/workspaces/context";
import { resolveMappedTenantWorkspace } from "@/lib/server/workspaces";
import { readBoundedRequestText } from "@/lib/server/request-body";

type Ctx = { params: Promise<{ workspaceId: string; botId: string }> };

/**
 * Входящий webhook Telegram Bot API (Волна 4, Шаг 14):
 * POST /api/hook/telegram/<workspaceId>/<botId> — адрес передаётся в setWebhook кнопкой
 * «Установить вебхук» в Настройках → Telegram (боевой режим с HTTPS; long polling остаётся
 * fallback для локальной разработки). Защита — заголовок X-Telegram-Bot-Api-Secret-Token,
 * переданный Telegram при setWebhook (secret_token): сравнение timing-safe с webhookSecret
 * бота; 401 без/с неверным секретом, 404 бот/workspace неизвестны, 400 не-JSON, 413 тело
 * больше 512 КБ. workspaceId в пути задаёт контекст арендатора напрямую (обработка в
 * runWithWorkspace) — изоляция данных: инбокс, лиды и секреты читаются строго этого
 * workspace. Апдейты обрабатываются общим кодом с опросником (lib/server/telegram/handle.ts):
 * message → инбокс + автолид + маршрутизация + авто-ответ по правилу «Ответ клиенту»;
 * callback_query → мгновенная оценка CSAT (answerCallbackQuery, снятие кнопок).
 * Успешный ответ 200 { ok: true } — Telegram не ретраит; ошибки обработки честно логируются.
 */

const MAX_BODY_BYTES = 512 * 1024;
const SECRET_HEADER = "x-telegram-bot-api-secret-token";

export async function POST(req: Request, ctx: Ctx): Promise<Response> {
  const { workspaceId, botId } = await ctx.params;
  if (!/^(default|[A-Za-z0-9-]{1,64})$/.test(workspaceId) || !/^[A-Za-z0-9-]{1,60}$/.test(botId)) {
    return Response.json({ code: "not_found", message: "Некорректный workspace или бот в адресе вебхука" }, { status: 404 });
  }
  const mappedWorkspaceId = await resolveMappedTenantWorkspace(workspaceId);
  if (!mappedWorkspaceId) return Response.json({ code: "not_found", message: "Workspace не привязан к активной Tenant" }, { status: 404 });
  return runWithWorkspace(mappedWorkspaceId, () => handleTelegramWebhook(req, botId));
}

async function handleTelegramWebhook(req: Request, botId: string): Promise<Response> {
  try {
    const bot = readTelegramBlock()?.bots.find((b) => b.id === botId);
    if (!bot) {
      return Response.json({ code: "not_found", message: `Бот ${botId} не найден в блоке telegram воркспейса` }, { status: 404 });
    }
    const provided = (req.headers.get(SECRET_HEADER) ?? "").trim();
    if (!bot.webhookSecret || !telegramSecretMatches(provided, bot.webhookSecret)) {
      return Response.json({ code: "unauthorized", message: "Неверный или отсутствующий секрет вебхука (X-Telegram-Bot-Api-Secret-Token)" }, { status: 401 });
    }
    const body = await readBoundedRequestText(req, MAX_BODY_BYTES);
    if (!body.ok) {
      return Response.json(
        { code: body.reason === "too_large" ? "too_large" : "bad_json",
          message: body.reason === "too_large" ? "Тело больше 512 КБ" : "Тело не является корректным UTF-8" },
        { status: body.reason === "too_large" ? 413 : 400 }
      );
    }
    const raw = body.text;
    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      return Response.json({ code: "bad_json", message: "Тело не является корректным JSON" }, { status: 400 });
    }
    if (payload === null || typeof payload !== "object") {
      return Response.json({ code: "bad_json", message: "Тело не является объектом апдейта Bot API" }, { status: 400 });
    }
    const update = payload as TgUpdate;
    if (typeof (update as { update_id?: unknown }).update_id !== "number") {
      return Response.json({ code: "bad_json", message: "В апдейте нет числового update_id" }, { status: 400 });
    }
    const ctx = await prepareTelegramIngestCtx();
    const outcome = await handleTelegramUpdate(bot, update, ctx);
    return Response.json({ ok: true, ingested: outcome.ingested !== null, ...(outcome.aiReply ? { aiReply: outcome.aiReply } : {}), ...(outcome.csatScore ? { csatScore: outcome.csatScore } : {}) });
  } catch (e) {
    // Ошибка обработки не должна заставлять Telegram ретраить бесконечно: 200 с честной пометкой.
    console.warn(`[telegram-webhook] обработка апдейта не выполнена: ${telegramUpdateErrorText(e)}`);
    if (e instanceof Error && e.message.includes("не найден")) {
      return Response.json({ code: "not_found", message: e.message.slice(0, 200) }, { status: 404 });
    }
    return Response.json({ ok: false, code: "internal", message: "Ошибка обработки апдейта — детали в журнале сервера" }, { status: 200 });
  }
}
