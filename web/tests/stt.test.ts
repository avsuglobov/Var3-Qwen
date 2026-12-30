import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.AIWS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-stt-"));

import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkSttLimits, maskPiiForLlm, transcribeAudio, STT_MAX_BYTES, type SttConfig } from "@/lib/stt";
import { writeCredentials, readCredentials } from "@/lib/server/secrets";
import { createWorkspace } from "@/lib/server/workspaces";
import { runWithWorkspace } from "@/lib/server/workspaces/context";
import { getServerStore } from "@/lib/server/store";
import { handleTelegramUpdate, prepareTelegramIngestCtx, telegramSecretMatches } from "@/lib/server/telegram/handle";
import { handleMessengerUpdates, parseMessengerUpdates } from "@/lib/server/messenger";
import { PUT as aiConfigPut } from "@/app/api/ai/config/route";
import type { TelegramBot } from "@/lib/integrations/types";
import type { MessengerChannel } from "@/lib/integrations/types";

/**
 * Волна 5, Шаг 18: распознавание голосовых сообщений (STT).
 *  — драйверы whisper (OpenAI-совместимый, кастомный baseUrl — Groq/локальный сервер) и
 *    yandex SpeechKit (base64-контент, Api-Key + folderId) — на моках fetch, без сети;
 *  — лимиты 120 с / 5 МБ проверяются ДО скачивания и до вызова провайдера;
 *  — maskPiiForLlm (152-ФЗ): телефоны/email распознанного текста маскируются перед LLM;
 *  — квоты воркспейса (sttRequests за сутки) и шаг stt в трассе (ai-traces);
 *  — изоляция workspaceId: конфиг и квоты/трейсы живут в secrets-ws/<id>.json и файлах воркспейса;
 *  — Telegram voice/audio: «🎤 [Голосовое]: …» в инбоксе, вежливый отказ при превышении,
 *    идемпотентность по дедупу (ретрай вебхука не распознаёт повторно);
 *  — адаптер мессенджеров: voiceMessage/audioMessage Green-API → STT, дедуп по message-id.
 */

const WHISPER: SttConfig = { provider: "whisper", apiKey: "sk-test" };
const YANDEX: SttConfig = { provider: "yandex", apiKey: "aq-test", folderId: "fld-1" };

const json = (body: unknown, method = "PUT"): Request =>
  new Request("http://x/api/ai/config", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** Сборный fetch: маршрутизация по URL — Telegram Bot API, STT-эндпоинты, медиа провайдеров. */
function routerFetch(routes: Array<{ match: RegExp; reply: (url: string, req: Request) => Response | Promise<Response> }>): typeof fetch {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = init !== undefined ? new Request(input, init) : new Request(input);
    const url = String(input);
    const route = routes.find((r) => r.match.test(url));
    if (!route) return new Response("unrouted", { status: 500 });
    return route.reply(url, req);
  }) as unknown as typeof fetch;
}

const AUDIO_BYTES = Buffer.from("RIFF....fake-opus-audio");

beforeEach(async () => {
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  await getServerStore().api.data.reset();
  writeCredentials({ version: 1, credentials: {} }); // открытый режим: guardApi пропускает
  // Квоты и трейсы ИИ — файлы вне снимка, чистятся между тестами (как журнал аудита)
  for (const dir of ["ai-usage", "ai-traces"]) {
    fs.rmSync(path.join(process.env.AIWS_DATA_DIR!, dir), { recursive: true, force: true });
  }
});

describe("волна 5, шаг 18: лимиты и maskPii", () => {
  it("лимиты: 121 с и >5 МБ — отказ ДО скачивания; ровно 120 с / 5 МБ — пропуск", () => {
    expect(checkSttLimits(121, null).ok).toBe(false);
    expect(checkSttLimits(120, null).ok).toBe(true);
    expect(checkSttLimits(null, STT_MAX_BYTES + 1).ok).toBe(false);
    expect(checkSttLimits(null, STT_MAX_BYTES).ok).toBe(true);
    expect(checkSttLimits(null, null).ok).toBe(true); // метаданных нет — решение по размеру буфера
    expect(checkSttLimits(130, null).reason).toContain("120");
  });

  it("maskPiiForLlm (152-ФЗ): телефон РФ и email → плейсхолдеры", () => {
    const masked = maskPiiForLlm("Позвоните на +7 999 123-45-67 или напишите на client@example.com");
    expect(masked).toContain("[ТЕЛЕФОН_1]");
    expect(masked).toContain("[EMAIL_1]");
    expect(masked).not.toContain("9991234567");
    expect(masked).not.toContain("client@example.com");
  });
});

describe("волна 5, шаг 18: драйверы STT", () => {
  it("whisper: POST на /v1/audio/transcriptions (кастомный baseUrl, Bearer, модель по умолчанию)", async () => {
    let calledUrl = "";
    let auth = "";
    const fetchImpl = routerFetch([
      {
        match: /\/v1\/audio\/transcriptions/,
        reply: (url, req) => {
          calledUrl = url;
          auth = req.headers.get("authorization") ?? "";
          return Response.json({ text: "Хочу заказать услугу" });
        }
      }
    ]);
    const result = await transcribeAudio(AUDIO_BYTES, "audio/ogg", { ...WHISPER, baseUrl: "https://api.groq.com" }, { fetchImpl });
    expect(calledUrl).toBe("https://api.groq.com/v1/audio/transcriptions");
    expect(auth).toBe("Bearer sk-test");
    expect(result.text).toBe("Хочу заказать услугу");
    expect(result.provider).toBe("whisper:whisper-1");
    // Квота воркспейса: sttRequests за сутки учтён
    const usage = JSON.parse(fs.readFileSync(path.join(process.env.AIWS_DATA_DIR!, "ai-usage", "default.json"), "utf8")) as { sttRequests?: number };
    expect(usage.sttRequests).toBe(1);
    // Трейс шага stt
    const traces = JSON.parse(fs.readFileSync(path.join(process.env.AIWS_DATA_DIR!, "ai-traces", "default.json"), "utf8")) as Array<{ step?: string; provider: string; status: string }>;
    expect(traces.some((t) => t.step === "stt" && t.provider === "whisper:whisper-1" && t.status === "success")).toBe(true);
  });

  it("whisper: кастомная модель; HTTP-ошибка провайдера — честный ApiError и трейс error без квоты", async () => {
    const fetchImpl = routerFetch([
      { match: /transcriptions/, reply: () => new Response("boom", { status: 502 }) }
    ]);
    await expect(transcribeAudio(AUDIO_BYTES, "audio/ogg", { ...WHISPER, model: "whisper-large-v3" }, { fetchImpl })).rejects.toMatchObject({ code: "unavailable" });
    expect(fs.existsSync(path.join(process.env.AIWS_DATA_DIR!, "ai-usage", "default.json"))).toBe(false); // ошибка — счётчик не пишется
    const traces = JSON.parse(fs.readFileSync(path.join(process.env.AIWS_DATA_DIR!, "ai-traces", "default.json"), "utf8")) as Array<{ step?: string; status: string }>;
    expect(traces.some((t) => t.step === "stt" && t.status === "error")).toBe(true);
  });

  it("yandex: SpeechKit REST — Api-Key, base64-контент, folderId; без folderId — честная validation", async () => {
    let body = "";
    const fetchImpl = routerFetch([
      {
        match: /stt\.api\.cloud\.yandex\.net/,
        reply: (_url, req) => {
          body = req.headers.get("authorization") ?? "";
          return req
            .json()
            .then((b: { audio?: { content?: string }; folderId?: string }) => {
              expect(b.folderId).toBe("fld-1");
              expect(Buffer.from(b.audio?.content ?? "", "base64").toString()).toBe("RIFF....fake-opus-audio");
              return Response.json({ result: "Здравствуйте, у меня вопрос" });
            });
        }
      }
    ]);
    const result = await transcribeAudio(AUDIO_BYTES, "audio/ogg", YANDEX, { fetchImpl });
    expect(body).toBe("Api-Key aq-test");
    expect(result.text).toBe("Здравствуйте, у меня вопрос");
    expect(result.provider).toBe("yandex-speechkit");
    await expect(transcribeAudio(AUDIO_BYTES, "audio/ogg", { provider: "yandex", apiKey: "aq-test" }, { fetchImpl })).rejects.toMatchObject({ code: "validation" });
  });

  it("лимиты в transcribeAudio: длительность/размер сверх лимитов — validation, провайдер не вызывался", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    await expect(transcribeAudio(AUDIO_BYTES, "audio/ogg", WHISPER, { fetchImpl: fetchMock as unknown as typeof fetch }, { durationSec: 121 })).rejects.toMatchObject({ code: "validation" });
    await expect(transcribeAudio(Buffer.alloc(STT_MAX_BYTES + 10), "audio/ogg", WHISPER, { fetchImpl: fetchMock as unknown as typeof fetch })).rejects.toMatchObject({ code: "validation" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("волна 5, шаг 18: изоляция workspaceId", () => {
  it("Tenant STT fails closed before provider, quota or trace when mapping is not active", async () => {
    const ws = await createWorkspace("Компания STT без активного Tenant mapping");
    const fetchMock = vi.fn(async () => Response.json({ text: "must not be called" }));
    await expect(runWithWorkspace(ws.id, () => transcribeAudio(
      AUDIO_BYTES, "audio/ogg", WHISPER, { fetchImpl: fetchMock as unknown as typeof fetch }
    ), {
      userId: null, role: null, tenantId: "tenant-stt-unmapped", actorType: "system_worker"
    })).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(process.env.AIWS_DATA_DIR!, "ai-usage", `${ws.id}.json`))).toBe(false);
    expect(fs.existsSync(path.join(process.env.AIWS_DATA_DIR!, "ai-traces", `${ws.id}.json`))).toBe(false);
  });

  it("конфиг STT в secrets-ws/<id>.json; квоты и трейс — файлы воркспейса", async () => {
    const ws = await createWorkspace("Компания STT");
    await runWithWorkspace(ws.id, async () => {
      const res = await aiConfigPut(json({ stt: { provider: "whisper", apiKey: "sk-ws-secret" } }));
      expect(res.status).toBe(200);
      const body = (await res.json()) as { stt: { apiKeyMask: string } };
      expect(body.stt.apiKeyMask).not.toContain("sk-ws-secret"); // в браузер только маска
    });
    // Ключ воркспейса — в его файле секретов (не в общем secrets.json) и читается только в его контексте
    expect(readCredentials().stt?.apiKey).toBeUndefined();
    await runWithWorkspace(ws.id, async () => {
      expect(readCredentials().stt?.apiKey).toBe("sk-ws-secret");
    });
    // Квота/трейс транскрибации в контексте воркспейса пишутся в файл этого воркспейса
    const fetchImpl = routerFetch([{ match: /transcriptions/, reply: () => Response.json({ text: "вопрос из воркспейса" }) }]);
    await runWithWorkspace(ws.id, async () => {
      await transcribeAudio(AUDIO_BYTES, "audio/ogg", WHISPER, { fetchImpl });
      const usage = JSON.parse(fs.readFileSync(path.join(process.env.AIWS_DATA_DIR!, "ai-usage", `${ws.id}.json`), "utf8")) as { sttRequests?: number };
      expect(usage.sttRequests).toBe(1);
      const traces = JSON.parse(fs.readFileSync(path.join(process.env.AIWS_DATA_DIR!, "ai-traces", `${ws.id}.json`), "utf8")) as Array<{ step?: string }>;
      expect(traces.some((t) => t.step === "stt")).toBe(true);
      // И общий воркспейс не затронут
      expect(fs.existsSync(path.join(process.env.AIWS_DATA_DIR!, "ai-usage", "default.json"))).toBe(false);
    });
  });
});

/* ------------------------------------------------------------------- Telegram */

const BOT: TelegramBot = { id: "bot-1", name: "Бот продаж", token: "123:TEST-TOKEN" } as TelegramBot;

function voiceUpdate(duration: number, fileId = "file-voice-1"): unknown {
  return {
    update_id: 101,
    message: {
      message_id: 11,
      date: Math.floor(Date.now() / 1000),
      from: { id: 555, is_bot: false, first_name: "Клиент" },
      chat: { id: 555, type: "private" },
      voice: { file_id: fileId, file_size: AUDIO_BYTES.length, mime_type: "audio/ogg", duration }
    }
  };
}

describe("волна 5, шаг 18: Telegram voice/audio", () => {
  it("voice: скачивание через getFile, STT, «🎤 [Голосовое]: …» в инбоксе; автолид видит текст", async () => {
    writeCredentials({ version: 1, credentials: {}, stt: { provider: "whisper", apiKey: "sk-test" } } as never);
    const calls: string[] = [];
    const fetchImpl = routerFetch([
      { match: /getFile/, reply: () => Response.json({ ok: true, result: { file_id: "file-voice-1", file_path: "voice/file_1.oga", file_size: AUDIO_BYTES.length } }) },
      { match: /file\/bot/, reply: () => new Response(new Uint8Array(AUDIO_BYTES), { status: 200 }) },
      { match: /transcriptions/, reply: (url) => (calls.push(url), Response.json({ text: "Мой номер +7 999 123-45-67, перезвоните" })) },
      { match: /sendMessage/, reply: () => Response.json({ ok: true, result: { message_id: 1 } }) }
    ]);
    const ctx = await prepareTelegramIngestCtx();
    const outcome = await handleTelegramUpdate(BOT, voiceUpdate(30) as never, ctx, { fetchImpl });
    expect(outcome.ingested?.text).toContain("🎤 [Голосовое]:");
    expect(outcome.ingested?.text).toContain("перезвоните");
    // Полный текст в хранилище (оператор читает как есть), маскировка — только перед LLM
    const stored = (await getServerStore().api.tgMessages.get(outcome.ingested!.id)) as { text: string | null };
    expect(stored.text).toContain("+7 999 123-45-67");
    expect(calls.some((u) => u.includes("transcriptions"))).toBe(true);
  });

  it("voice длиннее 120 с: файл не скачивается и STT не вызывается; клиенту — вежливый отказ; в инбоксе честная пометка", async () => {
    writeCredentials({ version: 1, credentials: {}, stt: { provider: "whisper", apiKey: "sk-test" } } as never);
    const sttCalls: string[] = [];
    const sendCalls: string[] = [];
    const fetchImpl = routerFetch([
      { match: /getFile/, reply: () => (sttCalls.push("getFile"), Response.json({ result: { file_id: "f", file_path: "v.oga" } })) },
      { match: /file\/bot/, reply: () => new Response(new Uint8Array(AUDIO_BYTES), { status: 200 }) },
      { match: /transcriptions/, reply: (url) => (sttCalls.push(url), Response.json({ text: "x" })) },
      { match: /sendMessage/, reply: (url) => (sendCalls.push(url), Response.json({ ok: true, result: { message_id: 2 } })) }
    ]);
    const ctx = await prepareTelegramIngestCtx();
    const outcome = await handleTelegramUpdate(BOT, voiceUpdate(150) as never, ctx, { fetchImpl });
    expect(outcome.ingested?.text).toContain("🎤 [Голосовое]: не распознано");
    expect(sttCalls).toHaveLength(0); // STT не вызывался: лимит проверен до скачивания по метаданным
    expect(sendCalls.length).toBe(1); // вежливый отказ уходит клиенту
  });

  it("идемпотентность: ретрай вебхука (тот же chatId:messageId) не вызывает STT повторно", async () => {
    writeCredentials({ version: 1, credentials: {}, stt: { provider: "whisper", apiKey: "sk-test" } } as never);
    let sttCount = 0;
    const fetchImpl = routerFetch([
      { match: /getFile/, reply: () => Response.json({ ok: true, result: { file_id: "fv", file_path: "voice/f.oga", file_size: AUDIO_BYTES.length } }) },
      { match: /file\/bot/, reply: () => new Response(new Uint8Array(AUDIO_BYTES), { status: 200 }) },
      { match: /transcriptions/, reply: () => (sttCount += 1, Response.json({ text: "одно распознавание" })) },
      { match: /sendMessage/, reply: () => Response.json({ ok: true, result: { message_id: 3 } }) }
    ]);
    const ctx = await prepareTelegramIngestCtx();
    const first = await handleTelegramUpdate(BOT, voiceUpdate(20) as never, ctx, { fetchImpl });
    const second = await handleTelegramUpdate(BOT, voiceUpdate(20) as never, ctx, { fetchImpl });
    expect(first.ingested).not.toBeNull();
    expect(second.ingested).toBeNull(); // дедуп по chatId:messageId
    expect(sttCount).toBe(1); // распознавание — ровно одно
    const items = await getServerStore().api.tgMessages.list();
    expect(items).toHaveLength(1);
  });

  it("STT не настроен: честная пометка в инбоксе, провайдер не вызывался", async () => {
    const sttCalls: string[] = [];
    const fetchImpl = routerFetch([
      { match: /getFile/, reply: () => Response.json({ ok: true, result: { file_id: "fv", file_path: "voice/f.oga", file_size: AUDIO_BYTES.length } }) },
      { match: /file\/bot/, reply: () => new Response(new Uint8Array(AUDIO_BYTES), { status: 200 }) },
      { match: /transcriptions/, reply: (url) => (sttCalls.push(url), Response.json({ text: "x" })) },
      { match: /sendMessage/, reply: () => Response.json({ ok: true, result: { message_id: 4 } }) }
    ]);
    const ctx = await prepareTelegramIngestCtx();
    const outcome = await handleTelegramUpdate(BOT, voiceUpdate(15) as never, ctx, { fetchImpl });
    expect(outcome.ingested?.text).toContain("распознавание не настроено");
    expect(sttCalls).toHaveLength(0);
  });

  it("секрет вебхука сравнивается timing-safe (регрессия Шага 14)", () => {
    expect(telegramSecretMatches("secret-abc", "secret-abc")).toBe(true);
    expect(telegramSecretMatches("wrong", "secret-abc")).toBe(false);
    expect(telegramSecretMatches(null, "secret-abc")).toBe(false);
  });
});

/* ------------------------------------------------- адаптер мессенджеров */

const MESSENGER_CHANNEL: MessengerChannel = {
  id: "ms-green",
  name: "WhatsApp поддержка",
  provider: "green-api",
  apiKey: "green-api-key-123",
  channelId: "instance-1",
  webhookSecret: "hook-secret-12345",
  createdAt: Date.now()
} as MessengerChannel;

function greenApiVoice(messageId: string, url: string): unknown {
  return {
    typeWebhook: "incomingMessageReceived",
    idMessage: messageId,
    senderData: { chatId: "79991234567@c.us", senderName: "Клиент WA" },
    messageData: { typeMessage: "voiceMessage", url }
  };
}

describe("волна 5, шаг 18: адаптер мессенджеров (voice/audio)", () => {
  it("Green-API voiceMessage → скачивание (10 с) → STT → сообщение «🎤 [Голосовое]: …» в диалоге", async () => {
    writeCredentials({ version: 1, credentials: {}, stt: { provider: "whisper", apiKey: "sk-test" }, messenger: { channels: [MESSENGER_CHANNEL], dedup: {} } } as never);
    const updates = parseMessengerUpdates("green-api", greenApiVoice("mid-1", "https://media.green-api.example/voice.ogg"));
    expect(updates).toHaveLength(1);
    expect(updates[0]!.audioUrl).toBe("https://media.green-api.example/voice.ogg");
    const fetchImpl = routerFetch([
      { match: /media\.green-api/, reply: () => new Response(new Uint8Array(AUDIO_BYTES), { status: 200, headers: { "content-type": "audio/ogg" } }) },
      { match: /transcriptions/, reply: () => Response.json({ text: "Привет, интересует доставка" }) }
    ]);
    const result = await handleMessengerUpdates(MESSENGER_CHANNEL, updates, fetchImpl);
    expect(result.accepted).toBe(1);
    const conversations = await getServerStore().api.conversations.list();
    expect(conversations[0]?.messages[0]?.text).toContain("🎤 [Голосовое]: Привет, интересует доставка");
  });

  it("дедуп: ретрай вебхука с тем же messageId не скачивает и не распознаёт повторно", async () => {
    writeCredentials({ version: 1, credentials: {}, stt: { provider: "whisper", apiKey: "sk-test" }, messenger: { channels: [MESSENGER_CHANNEL], dedup: {} } } as never);
    let sttCount = 0;
    const fetchImpl = routerFetch([
      { match: /media\.green-api/, reply: () => new Response(new Uint8Array(AUDIO_BYTES), { status: 200 }) },
      { match: /transcriptions/, reply: () => (sttCount += 1, Response.json({ text: "один прогон" })) }
    ]);
    const updates = parseMessengerUpdates("green-api", greenApiVoice("mid-2", "https://media.green-api.example/voice2.ogg"));
    await handleMessengerUpdates(MESSENGER_CHANNEL, updates, fetchImpl);
    await handleMessengerUpdates(MESSENGER_CHANNEL, updates, fetchImpl);
    expect(sttCount).toBe(1);
    const conversations = await getServerStore().api.conversations.list();
    expect(conversations[0]?.messages).toHaveLength(1);
  });

  it("аудио больше 5 МБ (по content-length): тело не читается в транскрибацию, честная пометка", async () => {
    writeCredentials({ version: 1, credentials: {}, stt: { provider: "whisper", apiKey: "sk-test" }, messenger: { channels: [MESSENGER_CHANNEL], dedup: {} } } as never);
    let sttCount = 0;
    const fetchImpl = routerFetch([
      { match: /media\.green-api/, reply: () => new Response("x".repeat(1024), { status: 200, headers: { "content-length": String(STT_MAX_BYTES + 100) } }) },
      { match: /transcriptions/, reply: () => (sttCount += 1, Response.json({ text: "x" })) }
    ]);
    const updates = parseMessengerUpdates("green-api", greenApiVoice("mid-3", "https://media.green-api.example/big.ogg"));
    const result = await handleMessengerUpdates(MESSENGER_CHANNEL, updates, fetchImpl);
    expect(result.accepted).toBe(1);
    expect(sttCount).toBe(0); // превышение поймано по content-length до чтения тела и до STT
    const conversations = await getServerStore().api.conversations.list();
    expect(conversations[0]?.messages[0]?.text).toContain("не распознано");
  });

  it("Wazzup24: content-URI с аудио-расширением трактуется как голосовое; текст — как текст", () => {
    const audio = parseMessengerUpdates("wazzup24", [{ chatId: "whatsapp/7999/chat", messageId: "w1", content: "https://media.wazzup.example/file.ogg" }]);
    expect(audio[0]?.audioUrl).toBe("https://media.wazzup.example/file.ogg");
    const text = parseMessengerUpdates("wazzup24", [{ chatId: "whatsapp/7999/chat", messageId: "w2", content: "просто текст" }]);
    expect(text[0]?.text).toBe("просто текст");
    expect(text[0]?.audioUrl).toBeUndefined();
  });
});
