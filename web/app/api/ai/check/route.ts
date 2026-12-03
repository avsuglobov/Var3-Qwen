import { ApiError } from "@/lib/api/types";
import { guardApi } from "@/lib/server/auth";
import { createAiProvider } from "@/lib/server/ai/provider";
import { readAiBlock } from "@/lib/server/secrets";
import { errorResponse } from "@/lib/server/store";

/**
 * POST /api/ai/check (R5, пункт 1.4) — «Проверить связь» на экране «ИИ-провайдера»
 * в «Интеграциях» (только admin). Реальный минимальный вызов LLM («ping») через фабрику
 * lib/server/ai/provider.ts: провайдер собирается из блока ai secrets.json на каждый вызов,
 * поэтому проверка идёт с текущей конфигурацией — перезапуск приложения не нужен.
 * Успех — { ok: true, provider, model, detail }; ошибка — { ok: false, message } с понятной
 * причиной (нет ключа, HTTP-статус провайдера, сетевая недоступность), HTTP 200: проверка
 * выполнена, её результат — «ошибка», а не сбой маршрута.
 */
export async function POST(req: Request) {
  const denied = guardApi(req, "admin");
  if (denied) return denied;
  try {
    const ai = readAiBlock();
    if (!ai) {
      return Response.json({ ok: false, message: "ИИ-провайдер не настроен — заполните провайдера и ключ" });
    }
    const provider = createAiProvider(ai);
    const reply = await provider.complete([{ role: "user", content: "ping" }]);
    return Response.json({
      ok: true,
      provider: provider.name,
      model: provider.model,
      detail: `Связь OK — ответ модели получен (${reply.length} симв.)`
    });
  } catch (e) {
    if (e instanceof ApiError) return Response.json({ ok: false, message: e.message });
    return errorResponse(e);
  }
}
