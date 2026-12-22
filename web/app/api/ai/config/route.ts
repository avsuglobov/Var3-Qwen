import { guardTenantApi } from "@/lib/server/auth";
import { maskSecret, readAiBlock, readAiGatewayBlock, readCredentials, readSttBlock, readWebSearchBlock, writeAiGatewayBlock, writeCredentials, writeSttBlock, writeWebSearchBlock } from "@/lib/server/secrets";
import { logAudit } from "@/lib/server/audit-log";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { piiScrubbingEnabled } from "@/lib/server/ai/gateway";
import { aiGatewaySchema, sttBlockSchema, webSearchBlockSchema } from "@/lib/integrations/types";

/**
 * PUT /api/ai/config (R5, пункт 1.4; Промпт 2.1) — настройка LLM из экрана «ИИ-провайдер»
 * в «Интеграциях» (только admin). Три формата тела:
 *  — legacy (этап 16): { provider: "zai"|"openai", baseUrl?, model?, apiKey? } — одиночный
 *    блок ai, поведение сохранено полностью (существующие UI и e2e не ломаются);
 *  — шлюз воркспейса (Промпт 2.1): { gateway: { providers: [...], primaryId?, fallbackId?,
 *    timeoutMs?, maxRequestsPerDay?, maxTokensPerDay? } } — профили любых провайдеров
 *    (протоколы openai-compatible / anthropic / yandex-gpt / zai);
 *  — Волна 1 (Шаг 4): { webSearch: { provider: "serper"|"tavily"|"duckduckgo", apiKey?, num? } }
 *    — поисковый провайдер для тумблера «Искать в интернете» у сотрудников. Ключи хранятся строго в
 *    зашифрованных секретах воркспейса (.data/secrets-ws/<workspaceId>.json); пустой/отсутствующий
 *    apiKey профиля сохраняет прежний ключ этого профиля (в интерфейсе — маска + «Заменить»).
 * Чтение — каждый раз с диска, изменения действуют сразу, без перезапуска приложения.
 */

/** Строка (trim + ограничение длины); undefined — пусто или не строка. */
function str(v: unknown, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  return s ? s.slice(0, max) : undefined;
}

/** Целое число в диапазоне; undefined — не подходит (используется дефолт схемы). */
function num(v: unknown, min: number, max: number): number | undefined {
  if (typeof v !== "number" || !Number.isFinite(v) || !Number.isInteger(v) || v < min || v > max) return undefined;
  return v;
}

/** Отправляемое в браузер представление шлюза: ключи — только масками. */
function gatewayView() {
  const gw = readAiGatewayBlock();
  if (!gw) return null;
  return {
    providers: gw.providers.map((p) => ({
      id: p.id,
      name: p.name,
      protocol: p.protocol,
      baseUrl: p.baseUrl ?? null,
      model: p.model ?? null,
      jurisdiction: p.jurisdiction,
      apiKeyMask: p.apiKey ? maskSecret(p.apiKey) : null,
      piiScrubbing: piiScrubbingEnabled(p),
      piiScrubbingExplicit: p.piiScrubbing ?? null,
      visionSupport: p.visionSupport ?? false,
      yandexFolderId: p.yandexFolderId ?? null
    })),
    primaryId: gw.primaryId ?? gw.providers[0]?.id ?? null,
    fallbackId: gw.fallbackId ?? null,
    timeoutMs: gw.timeoutMs,
    maxRequestsPerDay: gw.maxRequestsPerDay,
    maxTokensPerDay: gw.maxTokensPerDay
  };
}

/** Отправляемое в браузер представление блока веб-поиска: ключ — только маской. */
function webSearchView() {
  const ws = readWebSearchBlock();
  if (!ws) return null;
  return {
    provider: ws.provider,
    apiKeyMask: ws.apiKey ? maskSecret(ws.apiKey) : null,
    num: ws.num
  };
}

/** Отправляемое в браузер представление блока STT (Волна 5, Шаг 18): ключ — только маской. */
function sttView() {
  const stt = readSttBlock();
  if (!stt) return null;
  return {
    provider: stt.provider,
    apiKeyMask: maskSecret(stt.apiKey),
    baseUrl: stt.baseUrl ?? null,
    model: stt.model ?? null,
    folderId: stt.folderId ?? null
  };
}

export async function PUT(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as {
      provider?: unknown;
      baseUrl?: unknown;
      model?: unknown;
      apiKey?: unknown;
      gateway?: unknown;
      webSearch?: unknown;
      stt?: unknown;
    };

    /* --- Волна 5 (Шаг 18): блок STT-шлюза воркспейса (распознавание голосовых). --- */
    if (body.stt !== undefined) {
      const raw = (body.stt ?? {}) as { provider?: unknown; apiKey?: unknown; baseUrl?: unknown; model?: unknown; folderId?: unknown };
      const provider = raw.provider;
      if (provider !== "whisper" && provider !== "yandex") {
        return Response.json({ code: "validation", message: "stt.provider: один из whisper | yandex" }, { status: 400 });
      }
      const previous = readSttBlock();
      // Пустой apiKey сохраняет прежний ключ (маска + «Заменить» в UI), как у шлюза LLM.
      const apiKey = str(raw.apiKey, 500) ?? previous?.apiKey;
      if (!apiKey) {
        return Response.json({ code: "validation", message: "Для STT нужен API-ключ провайдера" }, { status: 400 });
      }
      if (provider === "yandex" && !str(raw.folderId, 200) && !previous?.folderId) {
        return Response.json({ code: "validation", message: "Для Yandex SpeechKit нужен Folder ID облака" }, { status: 400 });
      }
      const parsed = sttBlockSchema.safeParse({
        provider,
        apiKey,
        ...(str(raw.baseUrl, 500) ? { baseUrl: str(raw.baseUrl, 500) } : {}),
        ...(str(raw.model, 120) ? { model: str(raw.model, 120) } : {}),
        ...(str(raw.folderId, 200) ? { folderId: str(raw.folderId, 200) } : {})
      });
      if (!parsed.success) {
        return Response.json({ code: "validation", message: "stt: конфигурация не прошла валидацию (ключ, адрес, модель, folderId)" }, { status: 400 });
      }
      writeSttBlock(parsed.data);
      // Волна 3 (Шаг 10): изменение ключей интеграций — событие аудита (значения ключей в описание не попадают).
      logAudit({
        action: "integration.keys.update",
        targetType: "stt",
        targetId: parsed.data.provider,
        summary: `STT-шлюз сохранён: провайдер ${parsed.data.provider}${parsed.data.baseUrl ? ` (${parsed.data.baseUrl})` : ""}, ключ обновлён/подтверждён`,
        req
      });
      return Response.json({ configured: true, stt: sttView() });
    }

    /* --- Волна 1 (Шаг 4): блок веб-поиска воркспейса. --- */
    if (body.webSearch !== undefined) {
      const raw = (body.webSearch ?? {}) as { provider?: unknown; apiKey?: unknown; num?: unknown };
      const provider = raw.provider;
      if (provider !== "serper" && provider !== "tavily" && provider !== "duckduckgo") {
        return Response.json({ code: "validation", message: "webSearch.provider: один из serper | tavily | duckduckgo" }, { status: 400 });
      }
      const previous = readWebSearchBlock();
      // Пустой apiKey сохраняет прежний ключ провайдера (маска + «Заменить» в UI).
      const apiKey = str(raw.apiKey, 500) ?? previous?.apiKey;
      if (provider !== "duckduckgo" && !apiKey) {
        return Response.json({ code: "validation", message: `Для «${provider}» нужен API-ключ (duckduckgo работает без ключа)` }, { status: 400 });
      }
      // Честная валидация num: задан и невалиден — 400, а не тихий дефолт.
      const parsedNum = num(raw.num, 3, 10);
      if (raw.num !== undefined && parsedNum === undefined) {
        return Response.json({ code: "validation", message: "webSearch.num: целое число от 3 до 10" }, { status: 400 });
      }
      const parsed = webSearchBlockSchema.safeParse({
        provider,
        ...(apiKey ? { apiKey } : {}),
        ...(parsedNum !== undefined ? { num: parsedNum } : {})
      });
      if (!parsed.success) {
        return Response.json({ code: "validation", message: "webSearch: конфигурация не прошла валидацию (ключ, число результатов 3–10)" }, { status: 400 });
      }
      writeWebSearchBlock(parsed.data);
      return Response.json({ configured: true, webSearch: webSearchView() });
    }

    /* --- Промпт 2.1: мульти-провайдерный шлюз воркспейса. --- */
    if (body.gateway !== undefined) {
      const raw = (body.gateway ?? {}) as {
        providers?: unknown;
        primaryId?: unknown;
        fallbackId?: unknown;
        timeoutMs?: unknown;
        maxRequestsPerDay?: unknown;
        maxTokensPerDay?: unknown;
      };
      const previous = readAiGatewayBlock();
      if (!Array.isArray(raw.providers) || raw.providers.length === 0) {
        return Response.json({ code: "validation", message: "gateway.providers: нужен непустой список провайдеров" }, { status: 400 });
      }
      const usedIds = new Set<string>();
      const providers = [];
      for (let i = 0; i < Math.min(raw.providers.length, 20); i++) {
        const p = (raw.providers[i] ?? {}) as Record<string, unknown>;
        const name = str(p.name, 120);
        const protocol = p.protocol;
        if (!name) return Response.json({ code: "validation", message: `Провайдер №${i + 1}: укажите название профиля` }, { status: 400 });
        if (protocol !== "openai-compatible" && protocol !== "anthropic" && protocol !== "yandex-gpt" && protocol !== "zai") {
          return Response.json({ code: "validation", message: `«${name}»: неизвестный протокол API` }, { status: 400 });
        }
        const baseUrl = str(p.baseUrl, 500);
        if (!baseUrl && protocol !== "zai") {
          return Response.json({ code: "validation", message: `«${name}»: укажите Base URL эндпоинта` }, { status: 400 });
        }
        // Пустой/отсутствующий apiKey → прежний ключ этого профиля (маска + «Заменить» в UI).
        const prevProfile = previous?.providers.find((x) => (typeof p.id === "string" ? x.id === p.id : false) || x.name === name);
        const apiKey = str(p.apiKey, 2000) ?? prevProfile?.apiKey;
        let id = str(p.id, 60);
        if (!id || usedIds.has(id)) id = `pv-${Date.now().toString(36)}-${i}`;
        while (usedIds.has(id)) id += "x";
        usedIds.add(id);
        const jurisdiction = p.jurisdiction;
        providers.push({
          id,
          name,
          protocol,
          ...(baseUrl ? { baseUrl } : {}),
          ...(apiKey ? { apiKey } : {}),
          ...(str(p.model, 120) ? { model: str(p.model, 120) } : {}),
          ...(jurisdiction === "ru" || jurisdiction === "cn" || jurisdiction === "us-eu" || jurisdiction === "local" ? { jurisdiction } : {}),
          ...(typeof p.piiScrubbing === "boolean" ? { piiScrubbing: p.piiScrubbing } : {}),
          ...(typeof p.visionSupport === "boolean" ? { visionSupport: p.visionSupport } : {}),
          ...(str(p.yandexFolderId, 120) ? { yandexFolderId: str(p.yandexFolderId, 120) } : {})
        });
      }
      const ids = providers.map((p) => p.id);
      const primaryId = typeof raw.primaryId === "string" && ids.includes(raw.primaryId) ? raw.primaryId : undefined;
      const fallbackId = typeof raw.fallbackId === "string" && ids.includes(raw.fallbackId) && raw.fallbackId !== primaryId ? raw.fallbackId : undefined;
      const parsed = aiGatewaySchema.safeParse({
        providers,
        ...(primaryId ? { primaryId } : {}),
        ...(fallbackId ? { fallbackId } : {}),
        ...(num(raw.timeoutMs, 1000, 120_000) !== undefined ? { timeoutMs: raw.timeoutMs } : {}),
        ...(num(raw.maxRequestsPerDay, 1, 1_000_000) !== undefined ? { maxRequestsPerDay: raw.maxRequestsPerDay } : {}),
        ...(num(raw.maxTokensPerDay, 1000, 100_000_000) !== undefined ? { maxTokensPerDay: raw.maxTokensPerDay } : {})
      });
      if (!parsed.success) {
        return Response.json({ code: "validation", message: "gateway: конфигурация не прошла валидацию (проверьте поля профилей и лимиты)" }, { status: 400 });
      }
      writeAiGatewayBlock(parsed.data);
      // Волна 3 (Шаг 10): изменение LLM-провайдеров — событие аудита (API-ключи в описание не попадают).
      logAudit({
        action: "llm.provider.update",
        targetType: "llm-gateway",
        targetId: primaryId ?? null,
        summary: `Шлюз LLM сохранён: провайдеры ${parsed.data.providers.map((p) => `«${p.name}» (${p.protocol})`).join(", ")}${primaryId ? `; основной: ${primaryId}` : ""}`,
        req
      });
      return Response.json({ configured: true, gateway: gatewayView() });
    }

    /* --- Legacy-путь (этап 16): одиночный блок ai. --- */
    const provider = body.provider === "zai" || body.provider === "openai" ? body.provider : null;
    if (!provider) {
      return Response.json({ code: "validation", message: "provider должен быть «zai» или «openai»" }, { status: 400 });
    }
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
    // Волна 3 (Шаг 10): изменение legacy-провайдера — событие аудита (ключ в описание не попадает).
    logAudit({ action: "llm.provider.update", targetType: "llm-gateway", targetId: provider, summary: `LLM-провайдер сохранён: ${provider}${model ? ` (модель: ${model})` : ""}${newKey ? "; ключ заменён" : ""}`, req });
    const saved = readAiBlock();
    return Response.json({
      configured: true,
      provider: saved?.provider ?? provider,
      model: saved?.model ?? model ?? null,
      apiKeyMask: saved?.apiKey ? maskSecret(saved.apiKey) : null,
      gateway: gatewayView()
    });
  } catch (e) {
    return errorResponse(e);
  }
}
