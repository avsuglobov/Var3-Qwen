import { randomUUID } from "node:crypto";
import { ApiError } from "@/lib/api/types";
import { guardTenantApi } from "@/lib/server/auth";
import { readAiBlock } from "@/lib/server/secrets";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { createAiProvider } from "@/lib/server/ai/provider";
import { recordAiProviderUsage } from "@/lib/server/saas/ai-provider-usage-runtime";
import { assertTenantSideEffectAllowed } from "@/lib/server/tenant-side-effect-fence";

/**
 * STT голосовых сообщений (этап 30): POST {audioBase64, mime?} → {text}. Провайдер — z.ai
 * (audio.asr, ключ из блока ai в secrets.json); openai-совместимые провайдеры этапа 16
 * аудио-эндпоинта не имеют — честный unavailable. Лимит аудио — 6 МБ base64. Демо-режима
 * для распознавания речи нет: выдуманный текст был бы ложью, поэтому без провайдера —
 * честная ошибка unavailable.
 */

const MAX_AUDIO_BASE64 = 8_000_000;

/** POST /api/ai/transcribe {audioBase64, mime?} */
export async function POST(req: Request) {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as { audioBase64?: unknown; mime?: unknown };
    const audio = typeof body.audioBase64 === "string" ? body.audioBase64 : "";
    if (!audio) throw new ApiError("validation", "Не передано аудио для распознавания");
    if (audio.length > MAX_AUDIO_BASE64) {
      throw new ApiError("validation", "Аудио слишком большое — лимит распознавания 6 МБ");
    }
    const mime = typeof body.mime === "string" && body.mime ? body.mime : "audio/webm";
    void mime; // SDK принимает base64 без mime; поле оставлено для клиента и диагностики
    const config = readAiBlock();
    if (!config) {
      throw new ApiError("unavailable", "Распознавание речи требует настроенного провайдера z.ai (блок ai в secrets.json)");
    }
    const provider = createAiProvider(config);
    if (!provider.transcribe) {
      throw new ApiError("unavailable", `Провайдер ${provider.name} не поддерживает распознавание речи — настройте провайдер z.ai`);
    }
    const operationId = randomUUID();
    try {
      await assertTenantSideEffectAllowed();
      const text = await provider.transcribe(audio);
      try {
        await recordAiProviderUsage({
          operationId, category: "stt", provider: provider.name, model: provider.model ?? null,
          promptTokens: 0, completionTokens: 0, totalTokens: 0, fallbackUsed: false,
          usageUnit: "characters", usageAmount: text.length, outcome: "confirmed"
        });
      } catch (usageError) {
        console.error("[ai/transcribe] tenant usage persistence failed", usageError);
      }
      return Response.json({ ok: true, text });
    } catch (providerError) {
      if (!(providerError instanceof ApiError) || providerError.code !== "validation") {
        try {
          await recordAiProviderUsage({
          operationId, category: "stt", provider: provider.name, model: provider.model ?? null,
          promptTokens: 0, completionTokens: 0, totalTokens: 0, fallbackUsed: false,
          usageUnit: "characters", usageAmount: 0, outcome: "unknown"
          });
        } catch (usageError) {
          console.error("[ai/transcribe] ambiguous provider outcome could not be persisted", usageError);
        }
      }
      throw providerError;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
