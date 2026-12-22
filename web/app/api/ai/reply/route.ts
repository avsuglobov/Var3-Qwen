import { guardTenantApi } from "@/lib/server/auth";
import { emitEvent } from "@/lib/server/events/bus";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { aiReply, aiReplyRequestSchema } from "@/lib/server/ai/reply";

/**
 * POST /api/ai/reply — ответ AI-сотрудника (этап 16). Единственная точка вызова LLM:
 * провайдер собирается на сервере из блока ai файла .data/secrets.json, ключ в браузер
 * не уходит. Без настроенного провайдера — честная ошибка (в продакшене, Промпт 2.2:
 * 503 ai_not_configured + handoff «Требует человека»; scripted-заглушка запрещена).
 * Маршрут защищён PIN-сессией наравне с остальными /api/* (этап 15).
 * Этап 23: успешный ответ публикует ai.reply.ready в шину (колокольчик; тумблер bell).
 */
export async function POST(req: Request) {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  try {
    const parsed = aiReplyRequestSchema.safeParse(await readJsonBody(req));
    if (!parsed.success) {
      return Response.json(
        { code: "validation", message: "Ожидается { scope: «dialog»|«test»|«boss», message, agentId?, history? }" },
        { status: 400 }
      );
    }
    const reply = await aiReply(parsed.data);
    void emitEvent("ai.reply.ready", {
      text: `Ответ AI готов${reply.source === "llm" ? ` (${reply.provider ?? "LLM"})` : " (демо-ответ, не LLM)"}`
    });
    return Response.json(reply);
  } catch (e) {
    return errorResponse(e);
  }
}
