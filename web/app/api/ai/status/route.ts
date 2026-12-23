import { guardTenantApi } from "@/lib/server/auth";
import { maskSecret, readAiBlock, readAiGatewayBlock, readSttBlock, readWebSearchBlock } from "@/lib/server/secrets";
import { piiScrubbingEnabled, readDayUsage } from "@/lib/server/ai/gateway";

/**
 * GET /api/ai/status — этап 16: настроен ли LLM-провайдер для AI-сотрудников.
 * Честность в интерфейсе («демо» против модели) строится по этому статусу;
 * ключ уходит в браузер только маской «••••последние 4» (maskSecret).
 * R5 (пункт 1.4): baseUrl не секрет — нужен экрану «ИИ-провайдера» для предзаполнения.
 * Промпт 2.1: дополнительно отдаёт мульти-провайдерный шлюз воркспейса (профили с масками
 * ключей, основной/резервный, лимиты) и расход за текущие сутки. Поля legacy-блока ai
 * сохранены — существующий UI и e2e не ломаются.
 * Волна 1 (Шаг 4): блок webSearch (провайдер, маска ключа, число результатов) — null, если не настроен.
 * Волна 5 (Шаг 18): блок stt (провайдер, маска ключа, baseUrl/model/folderId) — null, если не настроен.
 */
export async function GET(req: Request) {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  const ai = readAiBlock();
  const gw = readAiGatewayBlock();
  const ws = readWebSearchBlock();
  const usage = readDayUsage();
  return Response.json({
    configured: ai !== null || (gw !== null && gw.providers.length > 0),
    provider: ai?.provider ?? null,
    model: ai?.model ?? null,
    baseUrl: ai?.baseUrl ?? null,
    apiKeyMask: ai?.apiKey ? maskSecret(ai.apiKey) : null,
    // Промпт 2.1: шлюз воркспейса (маски ключей, тумблер ПДн, fallback, лимиты)
    gateway: gw
      ? {
          providers: gw.providers.map((p) => ({
            id: p.id,
            name: p.name,
            protocol: p.protocol,
            baseUrl: p.baseUrl ?? null,
            model: p.model ?? null,
            jurisdiction: p.jurisdiction,
            apiKeyMask: p.apiKey ? maskSecret(p.apiKey) : null,
            piiScrubbing: piiScrubbingEnabled(p)
          })),
          primaryId: gw.primaryId ?? gw.providers[0]?.id ?? null,
          fallbackId: gw.fallbackId ?? null,
          timeoutMs: gw.timeoutMs,
          maxRequestsPerDay: gw.maxRequestsPerDay,
          maxTokensPerDay: gw.maxTokensPerDay
        }
      : null,
    // Волна 1 (Шаг 4): веб-поиск воркспейса (провайдер, маска ключа, число результатов).
    webSearch: ws
      ? { provider: ws.provider, apiKeyMask: ws.apiKey ? maskSecret(ws.apiKey) : null, num: ws.num }
      : null,
    // Волна 5 (Шаг 18): STT-шлюз (провайдер, маска ключа, baseUrl/model/folderId) — null, если не настроен.
    stt: readSttBlock()
      ? {
          provider: readSttBlock()!.provider,
          apiKeyMask: maskSecret(readSttBlock()!.apiKey),
          baseUrl: readSttBlock()!.baseUrl ?? null,
          model: readSttBlock()!.model ?? null,
          folderId: readSttBlock()!.folderId ?? null
        }
      : null,
    usageToday: usage
  });
}
