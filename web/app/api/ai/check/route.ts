import { randomUUID } from "node:crypto";
import { ApiError } from "@/lib/api/types";
import { guardTenantApi } from "@/lib/server/auth";
import { createAiProvider } from "@/lib/server/ai/provider";
import { readAiBlock } from "@/lib/server/secrets";
import { errorResponse } from "@/lib/server/store";
import { appendRun } from "@/lib/server/runs";
import { CHANNEL_STATUS_IDS } from "@/lib/server/channel-status";

/**
 * POST /api/ai/check (R5, пункт 1.4) — «Проверить связь» на экране «ИИ-провайдера»
 * в «Интеграциях» (только admin). Реальный минимальный вызов LLM («ping») через фабрику
 * lib/server/ai/provider.ts: провайдер собирается из блока ai secrets.json на каждый вызов,
 * поэтому проверка идёт с текущей конфигурацией — перезапуск приложения не нужен.
 * Успех — { ok: true, provider, model, detail }; ошибка — { ok: false, message } с понятной
 * причиной (нет ключа, HTTP-статус провайдера, сетевая недоступность), HTTP 200: проверка
 * выполнена, её результат — «ошибка», а не сбой маршрута.
 * R6 (блок A): результат проверки (и успех, и ошибка) пишется в журнал прогонов под id
 * int-ai (CHANNEL_STATUS_IDS.ai) — честное состояние пилюли «Состояния» в сайдбаре считается
 * из этого журнала через getIntegrationStatus. У канала нет фонового трафика, поэтому журнал —
 * единственный честный источник состояния.
 */
export async function POST(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  const started = Date.now();
  const appendCheckRun = (ok: boolean, detail: string): void => {
    try {
      appendRun({
        id: randomUUID().slice(0, 40),
        integrationId: CHANNEL_STATUS_IDS.ai,
        action: "check",
        ok,
        detail: detail.slice(0, 500),
        status: null,
        latencyMs: Date.now() - started,
        at: started,
        trigger: "manual"
      });
    } catch {
      // Журнал — операционная история: сбой записи не ломает ответ проверки связи.
    }
  };
  try {
    const ai = readAiBlock();
    if (!ai) {
      const message = "ИИ-провайдер не настроен — заполните провайдера и ключ";
      appendCheckRun(false, message);
      return Response.json({ ok: false, message });
    }
    const provider = createAiProvider(ai);
    const reply = await provider.complete([{ role: "user", content: "ping" }]);
    const detail = `Связь OK — ответ модели получен (${reply.length} симв.)`;
    appendCheckRun(true, detail);
    return Response.json({
      ok: true,
      provider: provider.name,
      model: provider.model,
      detail
    });
  } catch (e) {
    const message = e instanceof ApiError ? e.message : e instanceof Error ? e.message.slice(0, 300) : "неизвестная ошибка";
    appendCheckRun(false, message);
    if (e instanceof ApiError) return Response.json({ ok: false, message: e.message });
    return errorResponse(e);
  }
}
