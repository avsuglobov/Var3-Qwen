import { ApiError } from "@/lib/api/types";
import { mailCategory, type TgMessage } from "@/lib/schemas";
import { tgAi, tgAiFlagOrThrow, type TgAiAction, type TgAiTone } from "@/lib/server/telegram/ai";
import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse, getServerStore, readJsonBody } from "@/lib/server/store";

/**
 * AI-функции Telegram-сообщения (этап 22): POST /api/telegram/[id]/ai { action: "summary" |
 * "classify" | "draft", tone? } — саммари, классификация, черновик ответа. manager и выше.
 * Выключенный фиче-флаг — честная ошибка (функция не вызывается). Классификация после
 * успешного вызова сохраняется в записи сообщения (category + честный categorySource).
 * Волна 1 (Шаг 2): сообщение, назначенное AI-сотруднику (маршрутизацией или вручную),
 * обрабатывается от его роли и инструкции.
 */

type Ctx = { params: Promise<{ id: string }> };

const ACTIONS: TgAiAction[] = ["summary", "classify", "draft"];
const TONES: TgAiTone[] = ["деловой", "дружелюбный", "короткий"];

export async function POST(req: Request, ctx: Ctx) {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    const body = (await readJsonBody(req)) as { action?: unknown; tone?: unknown };
    const action = body.action;
    if (typeof action !== "string" || !ACTIONS.includes(action as TgAiAction)) {
      throw new ApiError("validation", `Поле action должно быть одним из: ${ACTIONS.join(", ")}`);
    }
    const tone = body.tone;
    if (tone !== undefined && tone !== null && (typeof tone !== "string" || !TONES.includes(tone as TgAiTone))) {
      throw new ApiError("validation", `Поле tone должно быть одним из: ${TONES.join(", ")}`);
    }
    tgAiFlagOrThrow(action as TgAiAction);
    const msg = await getServerStore().api.tgMessages.get(id);
    if (!msg) throw new ApiError("not_found", `Сообщение ${id} не найдено`);
    // Волна 1 (Шаг 2): сообщение назначено AI-сотруднику (маршрутизацией или вручную) —
    // AI-функции работают от его роли и инструкции.
    const agent = msg.agentId ? await getServerStore().api.agents.get(msg.agentId) : null;
    const result = await tgAi(action as TgAiAction, msg, (tone as TgAiTone | null) ?? null, agent ? { agent: { name: agent.name, instruction: agent.instruction } } : {});
    if (action === "classify") {
      const category = (mailCategory.options as readonly string[]).includes(result.text) ? (result.text as TgMessage["category"]) : "другое";
      await getServerStore().api.tgMessages.update(id, { category, categorySource: result.source });
    }
    return Response.json(result);
  } catch (e) {
    return errorResponse(e);
  }
}
