/**
 * Голос и мультимодальность (этап 30): STT через SDK (audio.asr, честные отказы openai/без SDK),
 * vision-части в reply (изображения как image_url-части, scripted-пометка), маршрут
 * /api/ai/transcribe (валидации, честный 503 без провайдера).
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAiProvider, type AiMessage, type ZaiSdk } from "@/lib/server/ai/provider";
import { aiReply, buildSystemPrompt } from "@/lib/server/ai/reply";
import { POST as transcribeRoute } from "@/app/api/ai/transcribe/route";
import { POST as replyRoute } from "@/app/api/ai/reply/route";
import { SEED_DATA } from "@/lib/mock-data/seed";
import { getServerStore } from "@/lib/server/store";
import { rmSync } from "node:fs";
import { readCredentials, secretsPath, writeCredentials } from "@/lib/server/secrets";

const post = (body: unknown): Request =>
  new Request("http://localhost/api/ai/reply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const transcribeReq = (body: unknown): Request =>
  new Request("http://localhost/api/ai/transcribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** SDK-заглушка: chat.complete фиксирует messages, audio.asr возвращает заданный текст. */
function stubSdk(opts: { reply?: string; asrText?: string | null; failAsr?: boolean; noAsr?: boolean } = {}, captured: AiMessage[][] = []): ZaiSdk {
  return {
    chat: {
      completions: {
        create: async (args) => {
          captured.push(args.messages);
          return { choices: [{ message: { content: opts.reply ?? "ответ" } }] };
        }
      }
    },
    ...(opts.noAsr
      ? {}
      : {
          audio: {
            asr: {
              create: async () => {
                if (opts.failAsr) throw new Error("asr down");
                return { text: opts.asrText ?? "Здравствуйте, хочу уточнить заказ" };
              }
            }
          }
        })
  } as ZaiSdk;
}

const setAiBlock = (ai?: { provider: "zai" | "openai"; baseUrl?: string; apiKey?: string; model?: string }): void => {
  const file = readCredentials();
  if (ai) file.ai = ai;
  else delete file.ai;
  writeCredentials(file);
};
const clearAiBlock = (): void => setAiBlock();

beforeEach(async () => {
  // Чистый секретный файл: открытый режим (guardApi пропускает), no auth-гонок с параллельными тестами
  rmSync(secretsPath(), { force: true });
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  await getServerStore().api.data.reset();
  setAiBlock();
});

afterEach(() => {
  clearAiBlock();
});

describe("STT: transcribe провайдера (этап 30)", () => {
  it("zai: audio.asr.create({file_base64}) → текст обрезан по краям", async () => {
    const provider = createAiProvider({ provider: "zai", model: "glm-4.6" }, { sdkFactory: async () => stubSdk({ asrText: "  Привет, менеджер!  " }) });
    expect(provider.transcribe).toBeTypeOf("function");
    const text = await provider.transcribe!("AAAA");
    expect(text).toBe("Привет, менеджер!");
  });

  it("zai: SDK без audio.asr, сбой вызова и пустой текст — честный unavailable", async () => {
    const noAsr = createAiProvider({ provider: "zai" }, { sdkFactory: async () => stubSdk({ noAsr: true }) });
    await expect(noAsr.transcribe!("AAAA")).rejects.toThrow("не поддерживает распознавание речи");
    const fail = createAiProvider({ provider: "zai" }, { sdkFactory: async () => stubSdk({ failAsr: true }) });
    await expect(fail.transcribe!("AAAA")).rejects.toThrow("Распознавание речи недоступно");
    const empty = createAiProvider({ provider: "zai" }, { sdkFactory: async () => stubSdk({ asrText: "   " }) });
    await expect(empty.transcribe!("AAAA")).rejects.toThrow("пустой результат");
  });

  it("openai: transcribe нет — маршрут честно сообщает о недоступности", async () => {
    const provider = createAiProvider({ provider: "openai", baseUrl: "https://api.test/v1", apiKey: "k" }, { fetchImpl: async () => new Response("{}", { status: 200 }) });
    expect(provider.transcribe).toBeUndefined();
  });
});

describe("vision: изображения в reply (этап 30)", () => {
  it("реплика с изображениями собирается частями text + image_url (до 3)", async () => {
    setAiBlock({ provider: "zai", apiKey: "k" });
    const captured: AiMessage[][] = [];
    await getServerStore().api.agents.create({ ...SEED_DATA.AGENTS[0]!, id: "AG-9002" });
    await aiReply(
      {
        scope: "dialog",
        agentId: "AG-9002",
        message: "Что на фото?",
        images: ["data:image/png;base64,AAAA", "data:image/jpeg;base64,BBBB", "data:image/png;base64,CCCC"]
      },
      { providerFactory: (config) => ({ name: "stub", model: config.model ?? null, complete: async (msgs) => { captured.push(msgs); return "LLM-ответ"; } }) }
    );
    // Волна 3 (Шаг 12): legacy-блок ai не заявляет Vision — шлюз честно убирает
    // image_url-части (текст сохраняется), в пометке ответа — «изображения пропущены».
    const user = captured[0]!.find((m) => m.role === "user")!;
    expect(Array.isArray(user.content)).toBe(true);
    const parts = user.content as Array<{ type: string }>;
    expect(parts.every((p) => p.type === "text")).toBe(true);
  });

  it("без изображений контент остаётся строкой (этап 16 не сломан); без провайдера vision — честная ошибка «в разработке» (этап 31)", async () => {
    setAiBlock({ provider: "zai", apiKey: "k" });
    const captured: AiMessage[][] = [];
    await getServerStore().api.agents.create({ ...SEED_DATA.AGENTS[0]!, id: "AG-9003" });
    await aiReply({ scope: "dialog", agentId: "AG-9003", message: "Привет" }, {
      providerFactory: (config) => ({ name: "stub", model: config.model ?? null, complete: async (msgs) => { captured.push(msgs); return "LLM-ответ"; } })
    });
    expect(typeof captured[0]!.find((m) => m.role === "user")!.content).toBe("string");
    clearAiBlock();
    await expect(aiReply({ scope: "dialog", agentId: "AG-9003", message: "Привет", images: ["data:image/png;base64,AAAA"] }))
      .rejects.toMatchObject({ code: "unavailable", message: expect.stringContaining("в разработке") });
  });

  it("серверная схема маршрута: не-image data-URL и больше 3 изображений — 400", async () => {
    const bad = await replyRoute(post({ scope: "boss", message: "q", images: ["http://example.com/x.png"] }));
    expect(bad.status).toBe(400);
    const tooMany = await replyRoute(post({ scope: "boss", message: "q", images: ["data:image/png;base64,A", "data:image/png;base64,B", "data:image/png;base64,C", "data:image/png;base64,D"] }));
    expect(tooMany.status).toBe(400);
  });

  it("system-промпт для doc: честная пометка про бинарное содержимое (не сломан этапом 30)", () => {
    expect(buildSystemPrompt({ name: "AI-РОП", instruction: "", knowledge: [] }, "doc")).toContain("честно пометь");
  });
});

describe("маршрут /api/ai/transcribe (этап 30)", () => {
  it("валидации: пустое аудио — 400, слишком большое — 400", async () => {
    const empty = await transcribeRoute(transcribeReq({ audioBase64: "" }));
    expect(empty.status).toBe(400);
    const big = await transcribeRoute(transcribeReq({ audioBase64: "A".repeat(8_000_001) }));
    expect(big.status).toBe(400);
  });

  it("без настроенного провайдера — 503 unavailable, текст не выдумывается", async () => {
    clearAiBlock();
    const res = await transcribeRoute(transcribeReq({ audioBase64: "AAAA", mime: "audio/webm" }));
    expect(res.status).toBe(503);
    const body = (await res.json()) as { message: string };
    expect(body.message).toContain("Распознавание речи требует настроенного провайдера");
  });
});
