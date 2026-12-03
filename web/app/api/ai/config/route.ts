import { guardApi } from "@/lib/server/auth";
import { maskSecret, readAiBlock, readCredentials, writeCredentials } from "@/lib/server/secrets";
import { errorResponse, readJsonBody } from "@/lib/server/store";

/**
 * PUT /api/ai/config (R5, пункт 1.4) — настройка LLM-провайдера из экрана «ИИ-провайдер»
 * в «Интеграциях» (только admin). Тело: { provider: "zai"|"openai", baseUrl?, model?, apiKey? }.
 * Пустой/отсутствующий apiKey сохраняет прежний ключ (в интерфейсе — маска + «Заменить»:
 * полное значение в браузер не возвращается, вводится только новый ключ). Блок ai лежит в
 * .data/secrets.json (шифрованном, R4B 1.5); чтение — каждый раз с диска, поэтому новая
 * конфигурация действует сразу, без перезапуска приложения (провайдер собирается на каждый
 * вызов /api/ai/*, см. lib/server/ai/provider.ts).
 */
export async function PUT(req: Request) {
  const denied = guardApi(req, "admin");
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as {
      provider?: unknown;
      baseUrl?: unknown;
      model?: unknown;
      apiKey?: unknown;
    };
    const provider = body.provider === "zai" || body.provider === "openai" ? body.provider : null;
    if (!provider) {
      return Response.json({ code: "validation", message: "provider должен быть «zai» или «openai»" }, { status: 400 });
    }
    const str = (v: unknown, max: number): string | undefined => {
      if (typeof v !== "string") return undefined;
      const s = v.trim();
      return s ? s.slice(0, max) : undefined;
    };
    const baseUrl = str(body.baseUrl, 500);
    const model = str(body.model, 120);
    const newKey = str(body.apiKey, 2000);
    const previous = readAiBlock();
    // openai без baseUrl не сможет отвечать — честная ошибка до сохранения (прежний baseUrl
    // сохраняется: переключили провайдер, не затерев адрес, — менять его обратно легко).
    const effectiveBaseUrl = baseUrl ?? (provider === "openai" && previous?.provider === "openai" ? previous.baseUrl : undefined);
    if (provider === "openai" && !effectiveBaseUrl) {
      return Response.json({ code: "validation", message: "Для провайдера «openai» нужен адрес API (baseUrl)" }, { status: 400 });
    }
    const apiKey = newKey ?? previous?.apiKey;
    const file = readCredentials();
    file.ai = {
      provider,
      ...(effectiveBaseUrl ? { baseUrl: effectiveBaseUrl } : {}),
      ...(model ? { model } : {}),
      ...(apiKey ? { apiKey } : {})
    };
    writeCredentials(file);
    const saved = readAiBlock();
    return Response.json({
      configured: true,
      provider: saved?.provider ?? provider,
      model: saved?.model ?? model ?? null,
      apiKeyMask: saved?.apiKey ? maskSecret(saved.apiKey) : null
    });
  } catch (e) {
    return errorResponse(e);
  }
}
