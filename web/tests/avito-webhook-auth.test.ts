import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as avitoTokenWebhookPost } from "@/app/api/webhooks/avito/[workspaceId]/[token]/route";
import { POST as avitoWebhookPost } from "@/app/api/webhooks/avito/[workspaceId]/route";
import { POST as avitoTestPost } from "@/app/api/avito/test/route";
import { PUT as avitoConfigPut, GET as avitoConfigGet } from "@/app/api/avito/config/route";
import {
  avitoTokenMatches,
  avitoTokenSegmentValid,
  ensureAvitoWebhookToken,
  maskAvitoWebhookUrl,
  newAvitoWebhookToken
} from "@/lib/server/avito/webhook-token";
import { readCredentials, writeCredentials } from "@/lib/server/secrets";
import { createWorkspace } from "@/lib/server/workspaces";
import { currentWorkspaceId, runWithWorkspace } from "@/lib/server/workspaces/context";
import type { AvitoBlock } from "@/lib/integrations/types";

vi.mock("@/lib/server/workspaces", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/workspaces")>();
  return {
    ...actual,
    // Handler-only fixture: named Workspace IDs represent approved mappings.
    resolveMappedTenantWorkspace: async (workspaceId: string) =>
      workspaceId !== "default" && /^[A-Za-z0-9-]{1,64}$/.test(workspaceId) ? workspaceId : null,
    resolveMappedTenantIdentity: async (workspaceId: string) =>
      workspaceId !== "default" && /^[A-Za-z0-9-]{1,64}$/.test(workspaceId) ? { workspaceId, tenantId: "" } : null
  };
});

/* Этап 2 — защита входящего вебхука Avito: токен — обязательный сегмент URL
   POST /api/webhooks/avito/<workspaceId>/<token>; неверный/отсутствующий токен и блок
   без токена — честная 404 без деталей; токен чужого воркспейса не открывает данные;
   токен стабилен между правками конфигурации и не является отдельным полем в браузере
   (только в составе URL для админа). Значение Avito Messenger v3: провайдер НЕ присылает
   подпись/timestamp — защита от повторов строится на дедупе по ID и rate limit
   (задокументированное ограничение, не «выдуманная» поддержка подписи). */

const TOKEN = "ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12cd34ef56";

const AVITO: AvitoBlock = {
  clientId: "client-123",
  clientSecret: "top-secret-avito",
  userId: "1234567",
  webhookEnabled: false,
  webhookToken: TOKEN
} as unknown as AvitoBlock;

let dataDir = "";
let avitoWorkspaceId = "";

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-avito-auth-"));
  process.env.AIWS_DATA_DIR = dataDir;
  avitoWorkspaceId = (await createWorkspace("Avito webhook fixture")).id;
});

afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
  delete process.env.AIWS_DATA_DIR;
});

const hookPost = (body: unknown, workspaceId = avitoWorkspaceId, token = TOKEN): Promise<Response> =>
  avitoTokenWebhookPost(new Request(`http://x/api/webhooks/avito/${workspaceId}/${token}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), {
    params: Promise.resolve({ workspaceId, token })
  });

const chatPayload = { payload: { type: "chat", value: { id: "chat-1" } } };

describe("токен вебхука: генерация и сверка", () => {
  it("newAvitoWebhookToken — hex-48 (24 байта энтропии), уникален", () => {
    const t1 = newAvitoWebhookToken();
    const t2 = newAvitoWebhookToken();
    expect(t1).toMatch(/^[0-9a-f]{48}$/);
    expect(t2).toMatch(/^[0-9a-f]{48}$/);
    expect(t1).not.toBe(t2);
  });

  it("avitoTokenSegmentValid: hex 16–64 проходит, прочий мусор — нет", () => {
    expect(avitoTokenSegmentValid(TOKEN)).toBe(true);
    expect(avitoTokenSegmentValid("0123456789abcdef")).toBe(true); // короткая граница
    expect(avitoTokenSegmentValid("zzz")).toBe(false);
    expect(avitoTokenSegmentValid("../etc")).toBe(false);
    expect(avitoTokenSegmentValid("")).toBe(false);
    expect(avitoTokenSegmentValid(undefined)).toBe(false);
    expect(avitoTokenSegmentValid(null)).toBe(false);
  });

  it("avitoTokenMatches: верный токен — true, любой неверный — false (включая разной длины)", () => {
    expect(avitoTokenMatches(TOKEN, TOKEN)).toBe(true);
    expect(avitoTokenMatches("x", TOKEN)).toBe(false);
    expect(avitoTokenMatches(`${TOKEN}ff`, TOKEN)).toBe(false);
    expect(avitoTokenMatches("", TOKEN)).toBe(false);
    expect(avitoTokenMatches("f".repeat(48), TOKEN)).toBe(false);
  });

  it("ensureAvitoWebhookToken: валидный токен стабилен, отсутствующий — создаётся один раз", () => {
    expect(ensureAvitoWebhookToken(AVITO).webhookToken).toBe(TOKEN); // не меняется
    const without = { ...AVITO, webhookToken: undefined } as unknown as AvitoBlock;
    const one = ensureAvitoWebhookToken(without);
    expect(one.webhookToken).toMatch(/^[0-9a-f]{48}$/);
    const two = ensureAvitoWebhookToken(one);
    expect(two.webhookToken).toBe(one.webhookToken); // повторный вызов не пересоздаёт
  });
});

const writeAvitoCredentials = (value: Parameters<typeof writeCredentials>[0]): void => {
  const workspaceId = currentWorkspaceId() ?? avitoWorkspaceId;
  runWithWorkspace(workspaceId, () => writeCredentials(value));
};

describe("маршрут вебхука с токеном", () => {
  it("корректный токен: payload принят (type chat — молча ok:true)", async () => {
    writeAvitoCredentials({ version: 1, credentials: {}, avito: AVITO } as never);
    const res = await hookPost(chatPayload);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { ok: boolean }).ok).toBe(true);
  });

  it("неверный токен и сегмент не-hex — 404 без деталей; legacy-маршрут без токена — 404", async () => {
    writeAvitoCredentials({ version: 1, credentials: {}, avito: AVITO } as never);
    const wrong = await hookPost(chatPayload, avitoWorkspaceId, "f".repeat(48));
    expect(wrong.status).toBe(404);
    const body = (await wrong.json()) as { error?: string };
    expect(body.error).not.toContain(TOKEN); // детали не раскрываются
    const garbage = await hookPost(chatPayload, avitoWorkspaceId, "zzz");
    expect(garbage.status).toBe(404);
    const legacy = await avitoWebhookPost(new Request("http://x/api/webhooks/avito/default", { method: "POST", body: JSON.stringify(chatPayload) }), {
      params: Promise.resolve({ workspaceId: "default" })
    });
    expect(legacy.status).toBe(404);
    // Legacy 404 честно подсказывает переподписку (переходный период для действующих интеграций).
    const legacyBody = (await legacy.json()) as { error?: string };
    expect(legacyBody.error).toContain("переподписать");
  });

  it("блок без токена (установка не мигрировала) — 404, а не открытый приём", async () => {
    writeAvitoCredentials({ version: 1, credentials: {}, avito: { ...AVITO, webhookToken: undefined } } as never);
    expect((await hookPost(chatPayload)).status).toBe(404);
  });

  it("Avito не настроен — 404", async () => {
    writeAvitoCredentials({ version: 1, credentials: {} } as never);
    expect((await hookPost(chatPayload)).status).toBe(404);
  });

  it("токен чужого воркспейса не открывает данные этого workspace (изоляция арендаторов)", async () => {
    writeAvitoCredentials({ version: 1, credentials: {}, avito: AVITO } as never); // блок default
    const ws = await createWorkspace("Чужой-Авито");
    // В контексте ws создан СВОЙ блок со СВОИМ токеном.
    await runWithWorkspace(ws.id, async () => {
      writeAvitoCredentials({ version: 1, credentials: {}, avito: { ...AVITO, webhookToken: newAvitoWebhookToken() } } as never);
    });
    const foreign = await runWithWorkspace(ws.id, () => hookPost(chatPayload, ws.id, TOKEN));
    expect(foreign.status).toBe(404); // токен default не подходит в ws
    // POST в default с токеном ws — тоже 404 (сверка идёт с блоком этого workspace).
    const wsToken = await runWithWorkspace(ws.id, () => readCredentials().avito!.webhookToken!);
    expect(wsToken).toMatch(/^[0-9a-f]{48}$/);
    const foreignDefault = await hookPost(chatPayload, avitoWorkspaceId, wsToken);
    expect(foreignDefault.status).toBe(404);
    // Свой токен в своём workspace — работает.
    const own = await runWithWorkspace(ws.id, () => hookPost(chatPayload, ws.id, wsToken));
    expect(own.status).toBe(200);
  });

  it("некорректный payload и слишком большое тело — 400 и 413", async () => {
    writeAvitoCredentials({ version: 1, credentials: {}, avito: AVITO } as never);
    const bad = await hookPost({ junk: true });
    expect(bad.status).toBe(400);
    const big = new Request(`http://x/api/webhooks/avito/${avitoWorkspaceId}/${TOKEN}`, { method: "POST", body: "x".repeat(513 * 1024) });
    const res = await avitoTokenWebhookPost(big, { params: Promise.resolve({ workspaceId: avitoWorkspaceId, token: TOKEN }) });
    expect(res.status).toBe(413);
  });

  it("дедуп сохранён: повторное сообщение отвечает duplicate:true и не обрабатывается дважды", async () => {
    writeAvitoCredentials({ version: 1, credentials: {}, avito: { ...AVITO, seenMessages: ["msg-1"] } } as never);
    const res = await hookPost({ payload: { type: "message", value: { id: "msg-1", sender_id: "9001", text: "привет", chat_id: "777", created: Date.now() } } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; duplicate: boolean };
    expect(body.ok).toBe(true);
    expect(body.duplicate).toBe(true);
  });
});

describe("конфигурация и токен", () => {
  it("PUT /api/avito/config сохраняет токен между правками (URL стабилен); GET отдаёт URL с токеном админу", async () => {
    writeAvitoCredentials({ version: 1, credentials: {}, avito: AVITO } as never);
    const put = await runWithWorkspace(avitoWorkspaceId, () => avitoConfigPut(new Request("http://x/api/avito/config", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ avito: { clientId: "client-2", clientSecret: "secret-2", userId: "1234567" } }) })));
    expect(put.status).toBe(200);
    expect(runWithWorkspace(avitoWorkspaceId, () => readCredentials()).avito?.webhookToken).toBe(TOKEN); // правка конфигурации не меняет токен
    const view = (await (await runWithWorkspace(avitoWorkspaceId, () => avitoConfigGet(new Request("http://x/api/avito/config")))).json()) as { avito: { webhookUrl: string } };
    expect(view.avito.webhookUrl).toBe(`http://localhost:3000/api/webhooks/avito/${avitoWorkspaceId}/${TOKEN}`);
  });

  it("первое сохранение конфигурации генерирует токен (один раз), GET не отдаёт его отдельным полем", async () => {
    writeAvitoCredentials({ version: 1, credentials: {} } as never);
    const put = await runWithWorkspace(avitoWorkspaceId, () => avitoConfigPut(new Request("http://x/api/avito/config", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ avito: { clientId: "c1", clientSecret: "s1", userId: "1" } }) })));
    expect(put.status).toBe(200);
    const saved = runWithWorkspace(avitoWorkspaceId, () => readCredentials()).avito?.webhookToken;
    expect(saved).toMatch(/^[0-9a-f]{48}$/);
    const view = (await (await runWithWorkspace(avitoWorkspaceId, () => avitoConfigGet(new Request("http://x/api/avito/config")))).json()) as { avito: Record<string, unknown> };
    expect(view.avito.webhookUrl).toContain(String(saved));
    expect(view.avito).not.toHaveProperty("webhookToken"); // токен — не отдельное поле в браузере
  });
});

/* Аудит утечек (дополнительная проверка Подэтапа 1, §1): токен — секрет в пути URL,
   поэтому в ЛОГАХ, ДИАГНОСТИКЕ и сохраняемых lastError он не должен встречаться в
   открытом виде. Полный URL отдаётся только админу воркспейса в отдельном поле
   webhookUrl (нужен для подписки у провайдера) — это контракт, он не маскируется. */
describe("маскирование токена (аудит утечек)", () => {
  it("maskAvitoWebhookUrl: сегмент токена заменён на <token>, workspaceId сохранён", () => {
    expect(maskAvitoWebhookUrl(`http://x/api/webhooks/avito/default/${TOKEN}`)).toBe("http://x/api/webhooks/avito/default/<token>");
    expect(maskAvitoWebhookUrl(`https://aiws.example.com/api/webhooks/avito/ws-9/${TOKEN}`)).toBe("https://aiws.example.com/api/webhooks/avito/ws-9/<token>");
    // запрос с query и URL внутри диагностической строки маскируются тоже
    expect(maskAvitoWebhookUrl(`http://x/api/webhooks/avito/default/${TOKEN}?v=1`)).toBe("http://x/api/webhooks/avito/default/<token>?v=1");
    expect(maskAvitoWebhookUrl(`ошибка: вебхук ${`http://x/api/webhooks/avito/ws/${TOKEN}`} не принят`)).toBe("ошибка: вебхук http://x/api/webhooks/avito/ws/<token> не принят");
    // без токена и не-URL — без изменений
    expect(maskAvitoWebhookUrl("http://x/api/webhooks/avito/default")).toBe("http://x/api/webhooks/avito/default");
    expect(maskAvitoWebhookUrl("ошибка сети")).toBe("ошибка сети");
  });

  it("POST /api/avito/test успех: detail без токена, полный URL — только в поле webhookUrl", async () => {
    writeAvitoCredentials({ version: 1, credentials: {}, avito: AVITO } as never);
    const fetchMock = vi.fn<(input: string | URL, init?: RequestInit) => Promise<Response>>(async (input) => {
      const url = String(input);
      if (url.endsWith("/token")) return new Response(JSON.stringify({ access_token: "svc-token", expires_in: 3600 }), { status: 200 });
      return new Response(JSON.stringify({ ok: true }), { status: 200 }); // /messenger/v3/webhook
    });
    vi.stubGlobal("fetch", fetchMock);
    try {
      const res = await runWithWorkspace(avitoWorkspaceId, () => avitoTestPost(new Request("http://x/api/avito/test", { method: "POST" })));
      expect(res.status).toBe(200);
      const body = (await res.json()) as { ok: boolean; detail: string; webhookUrl: string };
      expect(body.ok).toBe(true);
      expect(body.detail).not.toContain(TOKEN); // диагностика без токена
      expect(body.detail).toContain("<token>");
      expect(body.webhookUrl).toContain(TOKEN); // контракт: полный URL — админу для подписки
      // регистрация у провайдера ушла именно С токеном (совместимость не сломана)
      const registerCall = fetchMock.mock.calls.find((c) => String(c[0]).includes("/messenger/v3/webhook"));
      expect(String(registerCall?.[0])).toContain("/messenger/v3/webhook");
      expect(JSON.stringify((registerCall?.[1] as { body?: unknown })?.body)).toContain(TOKEN);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("POST /api/avito/test сбой подписки: ответ Avito с эхо-URL не попадает в detail и lastError с токеном", async () => {
    writeAvitoCredentials({ version: 1, credentials: {}, avito: AVITO } as never);
    const echo = `invalid url http://x/api/webhooks/avito/${avitoWorkspaceId}/${TOKEN} rejected`;
    const fetchMock = vi.fn<(input: string | URL, init?: RequestInit) => Promise<Response>>(async (input) => {
      const url = String(input);
      if (url.endsWith("/token")) return new Response(JSON.stringify({ access_token: "svc-token", expires_in: 3600 }), { status: 200 });
      return new Response(echo, { status: 400 }); // вебхук не подписан, тело эхом возвращает URL
    });
    vi.stubGlobal("fetch", fetchMock);
    try {
      const res = await runWithWorkspace(avitoWorkspaceId, () => avitoTestPost(new Request("http://x/api/avito/test", { method: "POST" })));
      const body = (await res.json()) as { ok: boolean; detail: string };
      expect(body.ok).toBe(false);
      expect(body.detail).not.toContain(TOKEN); // эхо-URL Avito замаскирован
      expect(body.detail).toContain("<token>");
      const stored = runWithWorkspace(avitoWorkspaceId, () => readCredentials()).avito?.lastError ?? "";
      expect(stored).not.toContain(TOKEN); // сохранённый lastError тоже без токена
      expect(stored).toContain("<token>");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("консоль приложения не содержит токен ни на одном ответе вебхука (404/legacy/чат/дедуп)", async () => {
    const seen: string[] = [];
    const grab = (args: unknown[]) => seen.push(args.map((a) => String(a)).join(" "));
    const logSpy = vi.spyOn(console, "log").mockImplementation(grab);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(grab);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(grab);
    try {
      writeAvitoCredentials({ version: 1, credentials: {}, avito: { ...AVITO, seenMessages: ["msg-dup"] } } as never); // дедуп заранее — фоновой обработки и сети нет
      expect((await hookPost(chatPayload, avitoWorkspaceId, "f".repeat(48))).status).toBe(404); // неверный токен
      expect((await hookPost(chatPayload)).status).toBe(200); // чат — молча ok
      expect((await hookPost({ payload: { type: "message", value: { id: "msg-dup", sender_id: "1", text: "т", chat_id: "2", created: Date.now() } } })).status).toBe(200); // дедуп — без фоновой обработки
      expect(seen.join("\n")).not.toContain(TOKEN);
    } finally {
      logSpy.mockRestore();
      warnSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });
});
