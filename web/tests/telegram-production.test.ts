/**
 * Волна 4, Шаг 14 — Telegram-канал боевого уровня: webhook-транспорт
 * (/api/hook/telegram/<workspaceId>/<botId>, проверка X-Telegram-Bot-Api-Secret-Token через
 * timing-safe сравнение, изоляция workspace по пути), мгновенный CSAT через callback_query
 * (кнопки csat:<token>:<score>, answerCallbackQuery, снятие inline-клавиатуры, обработка и в
 * поллере, и в вебхуке), вложения Telegram в пайплайн aiReply (фото — Vision image_url,
 * PDF/TXT — <untrusted_attachment>) и правило согласования «Ответ клиенту» (auto — ответ
 * сразу уходит клиенту, approve — черновик с кнопкой «Одобрить и отправить» в «Диалогах»).
 * Вся сеть — подставной fetch; провайдер ИИ — providerFactory (без сети и затрат).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tgOutboundReset } from "@/lib/server/telegram/outbound";
import { telegramPollTick } from "@/lib/server/telegram/ingest";
import { writeCredentials, readTelegramBlock } from "@/lib/server/secrets";
import { getServerStore } from "@/lib/server/store";
import { runWithWorkspace } from "@/lib/server/workspaces/context";
import { listCsatRequests, createTelegramCsatRequest, handleCsatCallbackQuery, parseCsatCallbackData } from "@/lib/server/csat";
import type { TelegramBlock } from "@/lib/integrations/types";
import { POST as hookPost } from "@/app/api/hook/telegram/[workspaceId]/[botId]/route";
import { POST as webhookManagePost } from "@/app/api/telegram/bots/[id]/webhook/route";
import { GET as botsGet } from "@/app/api/telegram/bots/route";
import { POST as tgReplyRoute } from "@/app/api/telegram/[id]/reply/route";

/** fetchImpl по сценарию: маршрут → ответ (JSON, Response или бросок сети). */
function fetchOf(script: Record<string, unknown | (() => unknown)>) {
  return vi.fn(async (url: string | URL | Request): Promise<Response> => {
    const p = String(url).replace(/^.*\/bot[^/]+\//, "").replace(/^.*\/file\/bot[^/]+\//, "");
    const entry = script[p];
    if (typeof entry === "function") {
      const out = (entry as () => unknown)();
      if (out instanceof Response) return out;
      return new Response(JSON.stringify({ ok: true, result: out }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (entry === undefined) return new Response(JSON.stringify({ ok: false, error_code: 404, description: `Not Found: ${p}` }), { status: 200, headers: { "content-type": "application/json" } });
    return new Response(JSON.stringify({ ok: true, result: entry }), { status: 200, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
}

vi.mock("@/lib/server/workspaces", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/workspaces")>();
  return { ...actual, resolveMappedTenantWorkspace: async (id: string) => id !== "default" && /^[A-Za-z0-9-]{1,64}$/.test(id) ? id : null, resolveMappedTenantIdentity: async (id: string) => id !== "default" && /^[A-Za-z0-9-]{1,64}$/.test(id) ? { workspaceId: id, tenantId: "" } : null };
});

const WEBHOOK_WS = "ws-telegram-test";
const TOKEN = "123456:TEST-TOKEN";
const SECRET = "tgwh-testsecret1234567890";

function tgBlock(): TelegramBlock {
  return {
    bots: [{ id: "bot1", name: "Бот продаж", token: TOKEN, webhookSecret: SECRET }],
    pollIntervalSec: 10,
    transport: "long-polling"
  };
}

let dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-tgp-"));
let seq = 0;

async function freshState(tg?: TelegramBlock, opts: { gateway?: boolean } = {}): Promise<void> {
  seq += 1;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), `aiws-tgp-${seq}-`));
  process.env.AIWS_DATA_DIR = dir;
  writeCredentials({
    version: 1,
    credentials: {},
    ...(tg ? { telegram: tg } : {}),
    ...(opts.gateway === false
      ? {}
      : {
          aiGateway: {
            providers: [{ id: "p1", name: "Тестовый провайдер", protocol: "openai-compatible", baseUrl: "https://llm-stub.test/v1", apiKey: "test-key", model: "stub-model", jurisdiction: "local" as const, visionSupport: true }],
            primaryId: "p1",
            timeoutMs: 30_000,
            maxRequestsPerDay: 500,
            maxTokensPerDay: 500_000
          }
        })
  });
  tgOutboundReset();
  await getServerStore().api.data.reset();
  await runWithWorkspace(WEBHOOK_WS, async () => {
    await getServerStore().api.data.reset();
    if (tg) writeCredentials({
      version: 1,
      credentials: {},
      telegram: tg,
      ...(opts.gateway === false ? {} : {
        aiGateway: {
          providers: [{ id: "p1", name: "Тестовый провайдер", protocol: "openai-compatible", baseUrl: "https://llm-stub.test/v1", apiKey: "test-key", model: "stub-model", jurisdiction: "local" as const, visionSupport: true }],
          primaryId: "p1", timeoutMs: 30_000, maxRequestsPerDay: 500, maxTokensPerDay: 500_000
        }
      })
    });
  });
}

const hookPostAt = (workspaceId: string, botId: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> =>
  hookPost(
    new Request(`http://x/api/hook/telegram/${workspaceId}/${botId}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }),
    { params: Promise.resolve({ workspaceId, botId }) }
  );

const webhookManage = (id: string, body: unknown): Promise<Response> =>
  runWithWorkspace(WEBHOOK_WS, () => webhookManagePost(new Request(`http://x/api/telegram/bots/${id}/webhook`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), {
    params: Promise.resolve({ id })
  }));

/**
 * Глобальный fetch-стаб для сценариев через webhook-маршрут (маршрут не принимает fetchImpl):
 * Telegram Bot API (getFile, sendMessage, answerCallbackQuery, editMessageReplyMarkup),
 * скачивание файлов Telegram и HTTP-эндпоинт openai-compatible провайдера (llm-stub.test),
 * тело которого записывается для проверок мультимодальности.
 */
function globalScriptFetch(opts: { onLlm?: (body: Record<string, unknown>) => void; llmText?: string; files?: Record<string, Buffer>; throwOn?: string[] } = {}) {
  return vi.fn(async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const u = String(url);
    if (opts.throwOn?.some((p) => u.includes(p))) throw new Error(`запрещённый вызов: ${u}`);
    if (u.includes("llm-stub.test")) {
      opts.onLlm?.(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      return new Response(JSON.stringify({ choices: [{ message: { content: opts.llmText ?? "Ответ ИИ." } }] }), { headers: { "content-type": "application/json" } });
    }
    if (u.includes("/getFile")) {
      const body = JSON.parse(String((init as RequestInit | undefined)?.body ?? "{}")) as { file_id?: string };
      const path2 = body.file_id === "f2" ? "docs/brief.txt" : "photos/p1.jpg";
      return new Response(JSON.stringify({ ok: true, result: { file_id: body.file_id ?? "f1", file_path: path2, file_size: 500 } }), { headers: { "content-type": "application/json" } });
    }
    if (u.includes("/sendMessage")) return new Response(JSON.stringify({ ok: true, result: { message_id: 33 } }), { headers: { "content-type": "application/json" } });
    if (u.includes("/answerCallbackQuery") || u.includes("/editMessageReplyMarkup")) return new Response(JSON.stringify({ ok: true, result: true }), { headers: { "content-type": "application/json" } });
    if (u.includes("/photos/p1.jpg")) return new Response(new Uint8Array(Buffer.from("fake-image-bytes")));
    if (u.includes("/brief.txt")) return new Response(new Uint8Array(Buffer.from("Тариф Старт — 10 000 ₽/мес. Тариф Бизнес — 25 000 ₽/мес.")));
    for (const [name, bytes] of Object.entries(opts.files ?? {})) {
      if (u.includes(`/${name}`)) return new Response(new Uint8Array(bytes));
    }
    return new Response(JSON.stringify({ ok: true, result: true }), { headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
}

beforeEach(async () => {
  await freshState(tgBlock());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("webhook-транспорт: /api/hook/telegram/<workspaceId>/<botId>", () => {
  it("неизвестный бот — 404; некорректный workspace — 404", async () => {
    const r1 = await hookPostAt(WEBHOOK_WS, "nope", { update_id: 1 });
    expect(r1.status).toBe(404);
    const r2 = await hookPostAt("default/../evil", "bot1", { update_id: 1 });
    expect(r2.status).toBe(404);
  });

  it("секрет: без заголовка или неверный — 401; верный — 200 и сообщение записано", async () => {
    const body = {
      update_id: 100,
      message: { message_id: 11, date: 1_766_000_000, chat: { id: 555, type: "private" }, from: { id: 555, first_name: "Иван", username: "ivan" }, text: "Здравствуйте, интересуют тарифы" }
    };
    const noSecret = await hookPostAt(WEBHOOK_WS, "bot1", body);
    expect(noSecret.status).toBe(401);
    const badSecret = await hookPostAt(WEBHOOK_WS, "bot1", body, { "x-telegram-bot-api-secret-token": "wrong-secret" });
    expect(badSecret.status).toBe(401);
    const ok = await hookPostAt(WEBHOOK_WS, "bot1", body, { "x-telegram-bot-api-secret-token": SECRET });
    expect(ok.status).toBe(200);
    const json = (await ok.json()) as { ok: boolean; ingested: boolean };
    expect(json.ok).toBe(true);
    expect(json.ingested).toBe(true);
    const messages = await runWithWorkspace(WEBHOOK_WS, () => getServerStore().api.tgMessages.list());
    expect(messages).toHaveLength(1);
    expect(messages[0]?.text).toBe("Здравствуйте, интересуют тарифы");
    const leads = await runWithWorkspace(WEBHOOK_WS, () => getServerStore().api.leads.list());
    expect(leads).toHaveLength(1);
    expect(leads[0]?.channel).toBe("telegram");
  });

  it("не-JSON и апдейт без update_id — 400 (Telegram ретраит не-200, честные коды)", async () => {
    const r1 = await hookPost(new Request("http://x/api/hook/telegram/" + WEBHOOK_WS + "/bot1", { method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": SECRET }, body: "not json" }), { params: Promise.resolve({ workspaceId: WEBHOOK_WS, botId: "bot1" }) });
    expect(r1.status).toBe(400);
    const r2 = await hookPostAt(WEBHOOK_WS, "bot1", { message: {} }, { "x-telegram-bot-api-secret-token": SECRET });
    expect(r2.status).toBe(400);
  });

  it("изоляция арендаторов: сообщение вебхука ws-2 не видно в default и наоборот", async () => {
    // Бот с тем же секретом в workspace ws-2 (секреты воркспейса — отдельные файлы).
    await runWithWorkspace("ws-2", async () => {
      await getServerStore().api.data.reset();
      writeCredentials({ version: 1, credentials: {}, telegram: tgBlock() });
    });
    const body = {
      update_id: 200,
      message: { message_id: 22, date: 1_766_000_000, chat: { id: 777, type: "private" }, from: { id: 777, first_name: "Анна" }, text: "Сообщение из ws-2" }
    };
    const ok = await hookPostAt("ws-2", "bot1", body, { "x-telegram-bot-api-secret-token": SECRET });
    expect(ok.status).toBe(200);
    // В ws-2 сообщение на месте, в default — пусто.
    await runWithWorkspace("ws-2", async () => {
      const messages = await runWithWorkspace("ws-2", () => getServerStore().api.tgMessages.list());
      expect(messages).toHaveLength(1);
      expect(messages[0]?.text).toBe("Сообщение из ws-2");
    });
    const defMessages = await getServerStore().api.tgMessages.list();
    expect(defMessages).toHaveLength(0);
  });
});

describe("мгновенный CSAT через callback_query", () => {
  it("кнопки заявки — callback_data csat:<token>:<score> (1–5), parseCsatCallbackData разбирает", async () => {
    const fetchImpl = fetchOf({ sendMessage: { message_id: 42 } });
    const request = await createTelegramCsatRequest({ id: "tg-cb1", botId: "bot1", chatId: "555", from: "Клиент" }, "https://app.example.com", { fetchImpl: fetchImpl as typeof fetch });
    expect(request).toBeTruthy();
    const sendCall = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0]!;
    const markup = (JSON.parse((sendCall[1] as RequestInit).body as string) as { reply_markup: { inline_keyboard: Array<Array<{ text: string; callback_data: string }>> } }).reply_markup;
    expect(markup.inline_keyboard[0]).toHaveLength(5);
    expect(markup.inline_keyboard[0][0]).toEqual({ text: "1 ★", callback_data: `csat:${request!.token}:1` });
    expect(markup.inline_keyboard[0][4]).toEqual({ text: "5 ★", callback_data: `csat:${request!.token}:5` });
    expect(parseCsatCallbackData(`csat:${request!.token}:4`)).toEqual({ token: request!.token, score: 4 });
    expect(parseCsatCallbackData(`csat:${request!.token}:9`)).toBeNull();
    expect(parseCsatCallbackData("other:x:3")).toBeNull();
  });

  it("нажатие кнопки: оценка сохраняется напрямую, answerCallbackQuery и снятие клавиатуры вызываются", async () => {
    const request = await createTelegramCsatRequest({ id: "tg-cb2", botId: "bot1", chatId: "555", from: "Клиент" }, "https://app.example.com", { fetchImpl: fetchOf({ sendMessage: { message_id: 7 } }) as typeof fetch });
    const calls: string[] = [];
    const fetchImpl = fetchOf({
      answerCallbackQuery: () => {
        calls.push("answerCallbackQuery");
        return true;
      },
      editMessageReplyMarkup: () => {
        calls.push("editMessageReplyMarkup");
        return true;
      }
    });
    const result = await handleCsatCallbackQuery({ id: "bot1", name: "Бот продаж", token: TOKEN }, { id: "cbq-1", data: `csat:${request!.token}:5`, message: { message_id: 7, chat: { id: 555 } } }, { fetchImpl: fetchImpl as typeof fetch });
    expect(result).toEqual({ handled: true, score: 5 });
    expect(calls).toEqual(["answerCallbackQuery", "editMessageReplyMarkup"]);
    const stored = listCsatRequests().find((r) => r.token === request!.token);
    expect(stored?.score).toBe(5);
    expect(stored?.ratedAt).toBeGreaterThan(0);
    const answerBody = JSON.parse(((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0]![1] as RequestInit).body as string) as Record<string, unknown>;
    expect(String(answerBody["text"])).toContain("Спасибо за оценку");
  });

  it("повторное нажатие — оценка не перезаписывается, клиент получает честный ответ", async () => {
    const request = await createTelegramCsatRequest({ id: "tg-cb3", botId: "bot1", chatId: "555", from: "Клиент" }, "https://app.example.com", { fetchImpl: fetchOf({ sendMessage: { message_id: 8 } }) as typeof fetch });
    const fetchImpl = fetchOf({ answerCallbackQuery: true, editMessageReplyMarkup: true });
    await handleCsatCallbackQuery({ id: "bot1", name: "Бот продаж", token: TOKEN }, { id: "cbq-2", data: `csat:${request!.token}:3` }, { fetchImpl: fetchImpl as typeof fetch });
    const again = await handleCsatCallbackQuery({ id: "bot1", name: "Бот продаж", token: TOKEN }, { id: "cbq-3", data: `csat:${request!.token}:5` }, { fetchImpl: fetchImpl as typeof fetch });
    expect(again.handled).toBe(false);
    expect(again.reason).toContain("уже принята");
    const stored = listCsatRequests().find((r) => r.token === request!.token);
    expect(stored?.score).toBe(3); // первая оценка сохранена
  });

  it("поллер обрабатывает callback_query из getUpdates тем же кодом", async () => {
    const request = await createTelegramCsatRequest({ id: "tg-cb4", botId: "bot1", chatId: "555", from: "Клиент" }, "https://app.example.com", { fetchImpl: fetchOf({ sendMessage: { message_id: 9 } }) as typeof fetch });
    // Первый тик ставит курсор; второй несёт callback_query.
    await telegramPollTick({ fetchImpl: fetchOf({ getUpdates: [] }) as typeof fetch });
    const fetchImpl = fetchOf({ getUpdates: [{ update_id: 10, callback_query: { id: "cbq-9", data: `csat:${request!.token}:4`, message: { message_id: 9, chat: { id: 555 } } } }], answerCallbackQuery: true, editMessageReplyMarkup: true });
    await telegramPollTick({ fetchImpl: fetchImpl as typeof fetch });
    const stored = listCsatRequests().find((r) => r.token === request!.token);
    expect(stored?.score).toBe(4);
    const paths = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[0]).replace(/^.*\/bot[^/]+\//, ""));
    expect(paths).toContain("answerCallbackQuery");
    expect(paths).toContain("editMessageReplyMarkup");
  });
});

describe("вложения Telegram → aiReply и правило согласования «Ответ клиенту»", () => {
  const AGENT_BASE = {
    id: "ag-sales",
    name: "Продажи",
    role: "sales" as const,
    status: "idle" as const,
    monogram: "П",
    summary: "",
    instruction: "Отвечай по-русски, коротко.",
    funnelId: null,
    channels: [],
    knowledge: [],
    funnel: [],
    approvals: [{ action: "Ответ клиенту", mode: "auto" as const, note: "" }],
    knowledgeScope: "all" as const,
    knowledgeSourceIds: []
  };

  beforeEach(async () => {
    // Webhook runs inside WEBHOOK_WS, so its agent fixture must live in that same Workspace.
    await runWithWorkspace(WEBHOOK_WS, () => getServerStore().api.agents.create({ ...AGENT_BASE }));
  });

  it("auto: сообщение с фото и TXT — в провайдер уходят image_url и <untrusted_attachment>, ответ уходит клиенту sendMessage", async () => {
    const llmBodies: Array<Record<string, unknown>> = [];
    const fetchStub = globalScriptFetch({ onLlm: (b) => llmBodies.push(b), llmText: "Вот наш ответ по вашему вопросу." });
    vi.stubGlobal("fetch", fetchStub);
    const txt = Buffer.from("Тариф Старт — 10 000 ₽/мес. Тариф Бизнес — 25 000 ₽/мес.").toString("base64");
    const body = {
      update_id: 300,
      message: {
        message_id: 33,
        date: 1_766_000_000,
        chat: { id: 555, type: "private" },
        from: { id: 555, first_name: "Иван", username: "ivan" },
        text: "Посмотрите фото и прейскурант",
        photo: [{ file_id: "f1", file_size: 500, width: 800, height: 600 }],
        document: { file_id: "f2", file_name: "brief.txt", file_size: txt.length, mime_type: "text/plain" }
      }
    };
    const ok = await hookPostAt(WEBHOOK_WS, "bot1", body, { "x-telegram-bot-api-secret-token": SECRET });
    expect(ok.status).toBe(200);
    const json = (await ok.json()) as { aiReply?: { mode: string; sent: boolean } };
    expect(json.aiReply?.mode).toBe("auto");
    expect(json.aiReply?.sent).toBe(true);
    // Провайдер получил мультимодальную реплику: текст + image_url, и блок <untrusted_attachment>.
    expect(llmBodies).toHaveLength(1);
    const messages = llmBodies[0]!["messages"] as Array<{ role: string; content: string | Array<{ type: string; text?: string; image_url?: { url: string } }> }>;
    const system = messages.find((m) => m.role === "system")!.content as string;
    expect(system).toContain('<untrusted_attachment name="brief.txt">');
    expect(system).toContain("Тариф Старт");
    const user = messages[messages.length - 1]!;
    expect(Array.isArray(user.content)).toBe(true);
    expect((user.content as Array<{ type: string; image_url?: { url: string } }>).some((p) => p.type === "image_url" && (p.image_url?.url ?? "").startsWith("data:image/jpeg;base64,"))).toBe(true);
    // Ответ ушёл клиенту через sendMessage.
    const sendPaths = (fetchStub as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[0]));
    expect(sendPaths.filter((p) => p.includes("/sendMessage")).length).toBe(1);
  });

  it("approve (нет правила «Ответ клиенту» — дефолт): черновик сохраняется, sendMessage не вызывается; «Одобрить и отправить» отправляет текст черновика", async () => {
    await runWithWorkspace(WEBHOOK_WS, () => getServerStore().api.agents.update("ag-sales", { approvals: [] })); // дефолт approve
    const fetchStub = globalScriptFetch({ llmText: "Черновик ответа ИИ клиенту." });
    vi.stubGlobal("fetch", fetchStub);
    const body = {
      update_id: 400,
      message: { message_id: 44, date: 1_766_000_000, chat: { id: 555, type: "private" }, from: { id: 555, first_name: "Иван" }, text: "Нужен счёт на оплату" }
    };
    const ok = await hookPostAt(WEBHOOK_WS, "bot1", body, { "x-telegram-bot-api-secret-token": SECRET });
    expect(ok.status).toBe(200);
    const json = (await ok.json()) as { aiReply?: { mode: string; draft: boolean; sent: boolean } };
    expect(json.aiReply?.mode).toBe("approve");
    expect(json.aiReply?.draft).toBe(true);
    expect(json.aiReply?.sent).toBe(false);
    const messages = await runWithWorkspace(WEBHOOK_WS, () => getServerStore().api.tgMessages.list());
    expect(messages[0]?.aiDraft).toBe("Черновик ответа ИИ клиенту.");
    // До одобрения клиенту ничего не уходит.
    const sendBefore = (fetchStub as unknown as ReturnType<typeof vi.fn>).mock.calls.filter((c) => String(c[0]).includes("/sendMessage"));
    expect(sendBefore).toHaveLength(0);
    // Одобрение из «Диалогов»: POST /api/telegram/<id>/reply { approve: true } — sendMessage и снятие черновика.
    const approve = await runWithWorkspace(WEBHOOK_WS, () => tgReplyRoute(
      new Request("http://x/api/telegram/x/reply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ approve: true }) }),
      { params: Promise.resolve({ id: messages[0]!.id }) }
    ));
    expect(approve.status).toBe(200);
    const after = await runWithWorkspace(WEBHOOK_WS, () => getServerStore().api.tgMessages.get(messages[0]!.id));
    expect(after?.aiDraft ?? null).toBeNull();
    const sendAfter = (fetchStub as unknown as ReturnType<typeof vi.fn>).mock.calls.filter((c) => String(c[0]).includes("/sendMessage"));
    expect(sendAfter).toHaveLength(1);
  });

  it("сбой провайдера ИИ — честный handoff: авто-ответ не выдумывается, sendMessage не вызывается", async () => {
    const fetchStub = vi.fn(async (url: string | URL | Request): Promise<Response> => {
      const u = String(url);
      if (u.includes("llm-stub.test")) return new Response("internal error", { status: 500 });
      return new Response(JSON.stringify({ ok: true, result: true }), { headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    vi.stubGlobal("fetch", fetchStub);
    const ok = await hookPostAt(
      WEBHOOK_WS,
      "bot1",
      { update_id: 450, message: { message_id: 46, date: 1_766_000_000, chat: { id: 555, type: "private" }, from: { id: 555, first_name: "Иван" }, text: "вопрос" } },
      { "x-telegram-bot-api-secret-token": SECRET }
    );
    expect(ok.status).toBe(200);
    const json = (await ok.json()) as { aiReply?: { sent: boolean; error?: string } };
    expect(json.aiReply?.sent).toBe(false);
    expect(json.aiReply?.error).toBeTruthy();
    const sendPaths = (fetchStub as unknown as ReturnType<typeof vi.fn>).mock.calls.filter((c) => String(c[0]).includes("/sendMessage"));
    expect(sendPaths).toHaveLength(0);
  });

  it("шлюз ИИ не настроен — авто-ответа нет (честно: ответ не выдумывается), сообщение всё равно записано", async () => {
    await freshState(tgBlock(), { gateway: false });
    const ok = await hookPostAt(
      WEBHOOK_WS,
      "bot1",
      { update_id: 500, message: { message_id: 55, date: 1_766_000_000, chat: { id: 555, type: "private" }, from: { id: 555, first_name: "Иван" }, text: "вопрос без ИИ" } },
      { "x-telegram-bot-api-secret-token": SECRET }
    );
    expect(ok.status).toBe(200);
    const json = (await ok.json()) as { ingested: boolean; aiReply?: unknown };
    expect(json.ingested).toBe(true);
    expect(json.aiReply).toBeUndefined();
    expect(await runWithWorkspace(WEBHOOK_WS, () => getServerStore().api.tgMessages.list())).toHaveLength(1);
  });
});

describe("управление webhook бота: setWebhook / deleteWebhook", () => {
  it("set: https-URL — setWebhook вызывается с секретом, поля сохраняются; секрет в ответах не светится", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true, result: true }), { headers: { "content-type": "application/json" } }))
    );
    const r = await webhookManage("bot1", { action: "set", url: "https://app.example.com/api/hook/telegram/ws-telegram-test/bot1" });
    expect(r.status).toBe(200);
    const json = (await r.json()) as { ok: boolean; mode: string; hookPath: string; bot: { webhookUrl?: string; webhookSecretMask?: string; webhookSecret?: string } };
    expect(json.mode).toBe("webhook");
    expect(json.hookPath).toBe("/api/hook/telegram/ws-telegram-test/bot1");
    expect(json.bot.webhookUrl).toBe("https://app.example.com/api/hook/telegram/ws-telegram-test/bot1");
    expect(json.bot.webhookSecret).toBeUndefined();
    expect(json.bot.webhookSecretMask).toBeTruthy();
    const stored = runWithWorkspace(WEBHOOK_WS, () => readTelegramBlock())?.bots[0];
    expect(stored?.webhookUrl).toBe("https://app.example.com/api/hook/telegram/ws-telegram-test/bot1");
    expect(stored?.webhookSecret?.startsWith("tgwh-")).toBe(true);
    expect(stored?.webhookSetAt).toBeGreaterThan(0);
    // GET списка ботов тоже не отдаёт секрет.
    const list = await runWithWorkspace(WEBHOOK_WS, () => botsGet(new Request("http://x/api/telegram/bots")));
    const bots = (await list.json()) as { bots: Array<Record<string, unknown>> };
    expect(bots.bots[0]!["webhookSecret"]).toBeUndefined();
    expect(bots.bots[0]!["webhookUrl"]).toBe("https://app.example.com/api/hook/telegram/ws-telegram-test/bot1");
  });

  it("set: http-URL и не-маршрутный URL — честная validation-ошибка, поля бота не меняются", async () => {
    const r1 = await webhookManage("bot1", { action: "set", url: "http://app.example.com/api/hook/telegram/ws-telegram-test/bot1" });
    expect(r1.status).toBe(400);
    const r2 = await webhookManage("bot1", { action: "set", url: "https://app.example.com/other" });
    expect(r2.status).toBe(400);
    const r3 = await webhookManage("bot1", { action: "set" });
    expect(r3.status).toBe(400);
    expect(runWithWorkspace(WEBHOOK_WS, () => readTelegramBlock())?.bots[0]?.webhookUrl).toBeUndefined();
  });

  it("delete: deleteWebhook у Bot API, webhookUrl сбрасывается — возврат к long polling (секрет сохраняется для переиспользования)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true, result: true }), { headers: { "content-type": "application/json" } }))
    );
    await webhookManage("bot1", { action: "set", url: "https://app.example.com/api/hook/telegram/ws-telegram-test/bot1" });
    const r = await webhookManage("bot1", { action: "delete" });
    expect(r.status).toBe(200);
    const json = (await r.json()) as { mode: string };
    expect(json.mode).toBe("long-polling");
    const stored = runWithWorkspace(WEBHOOK_WS, () => readTelegramBlock())?.bots[0];
    expect(stored?.webhookUrl).toBeUndefined();
    expect(stored?.webhookSetAt).toBeUndefined();
    expect(stored?.webhookSecret).toBe(SECRET); // секрет стабилен — переиспользуется при повторной установке
  });

  it("ошибка Bot API при установке — честный 503 (unavailable), поле webhookUrl не сохраняется", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: false, error_code: 400, description: "Bad Request: webhook URL is not https" }), { headers: { "content-type": "application/json" } }))
    );
    const r = await webhookManage("bot1", { action: "set", url: "https://app.example.com/api/hook/telegram/ws-telegram-test/bot1" });
    expect(r.status).toBe(503);
    expect(runWithWorkspace(WEBHOOK_WS, () => readTelegramBlock())?.bots[0]?.webhookUrl).toBeUndefined();
  });

  it("секрет стабилен: повторная установка не меняет webhookSecret", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true, result: true }), { headers: { "content-type": "application/json" } }))
    );
    await webhookManage("bot1", { action: "set", url: "https://app.example.com/api/hook/telegram/ws-telegram-test/bot1" });
    const secret1 = runWithWorkspace(WEBHOOK_WS, () => readTelegramBlock())?.bots[0]?.webhookSecret;
    await webhookManage("bot1", { action: "delete" });
    await webhookManage("bot1", { action: "set", url: "https://app.example.com/api/hook/telegram/ws-telegram-test/bot1" });
    expect(runWithWorkspace(WEBHOOK_WS, () => readTelegramBlock())?.bots[0]?.webhookSecret).toBe(secret1);
  });
});
