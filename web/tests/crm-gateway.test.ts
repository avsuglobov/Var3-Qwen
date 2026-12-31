import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.AIWS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-crm-"));

import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildCrmNote, checkCrmConnection, CRM_TIMEOUT_MS, crmTitleOf, syncToCrm, type CrmConfig, type CrmSyncInput } from "@/lib/crm";
import { syncToCrmForEntity } from "@/lib/server/crm-triggers";
import { executeBooking } from "@/lib/server/booking";
import { writeCredentials, readCredentials } from "@/lib/server/secrets";
import { createWorkspace } from "@/lib/server/workspaces";
import { runWithWorkspace } from "@/lib/server/workspaces/context";
import { getServerStore } from "@/lib/server/store";
import { DELETE as crmConfigDelete, GET as crmConfigGet, PUT as crmConfigPut } from "@/app/api/crm/config/route";

/**
 * Волна 5, Шаг 19: интеграция с AmoCRM и Bitrix24 (CRM-шлюз lib/crm).
 *  — bitrix24: contact.add → deal.add / lead.add → timeline.comment.add (вебхук, токен в URL);
 *  — amocrm: POST /api/v4/leads/complex (сделка + контакт + тег «AI Workspace») и
 *    POST /api/v4/leads/<id>/notes (примечание с диалогом);
 *  — формат: «Заявка из AI Workspace (<Канал>)», контакт = имя + телефон/email;
 *  — таймаут 8 с; дедупликация: повторный триггер — примечание, без дубля;
 *  — триггеры: executeBooking (bookSlot), закрытие диалога, ручная кнопка; режим срабатывания;
 *  — изоляция workspaceId: конфиг в secrets-ws, crmSync и crm-status — файлы воркспейса.
 */

const BITRIX: CrmConfig = { provider: "bitrix24", triggerMode: "on_lead_or_booking", webhookUrl: "https://org.bitrix24.ru/rest/1/webhookcode", pipelineId: "2", statusId: "NEW" };
const AMO: CrmConfig = { provider: "amocrm", triggerMode: "on_lead_or_booking", domain: "https://test.amocrm.ru", accessToken: "long-lived-token" };

const BASE_INPUT: CrmSyncInput = {
  contactName: "Клиент Иванов",
  channel: "Telegram",
  phone: "+7 999 123-45-67",
  email: "client@example.com",
  messages: [
    { from: "client", text: "Здравствуйте, хочу записаться" },
    { from: "ai", text: "Конечно, на завтра 15:00?" },
    { from: "client", text: "Да, спасибо" }
  ],
  booking: { date: "2026-12-15", time: "15:00" },
  dialogUrl: "https://aiws.example/dialogs?conversation=conv-1"
};

const json = (body: unknown, method = "PUT"): Request =>
  new Request("http://x/api/crm/config", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** Сборный fetch: маршрутизация по URL — REST Bitrix24 и API v4 amoCRM; calls — список URL. */
function routerFetch(routes: Array<{ match: RegExp; reply: (url: string, req: Request) => Response | Promise<Response> }>): typeof fetch & { calls: string[] } {
  const calls: string[] = [];
  const impl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = init !== undefined ? new Request(input, init) : new Request(input);
    const url = String(input);
    calls.push(url);
    const route = routes.find((r) => r.match.test(url));
    if (!route) return new Response("unrouted", { status: 500 });
    return route.reply(url, req);
  });
  (impl as unknown as { calls: string[] }).calls = calls;
  return impl as unknown as typeof fetch & { calls: string[] };
}

beforeEach(async () => {
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  await getServerStore().api.data.reset();
  writeCredentials({ version: 1, credentials: {} }); // открытый режим: guardApi пропускает
  fs.rmSync(path.join(process.env.AIWS_DATA_DIR!, "crm-status"), { recursive: true, force: true });
  vi.unstubAllGlobals();
});

describe("волна 5, шаг 19: CRUD конфигурации CRM", () => {
  it("удаляет конфигурацию CRM только из активного Workspace и повторный DELETE идемпотентен", async () => {
    const { crmConfigGet, crmConfigDelete } = await import("@/app/api/crm/config/route");
    writeCredentials({ version: 1, credentials: {}, crm: BITRIX } as never);
    const before = await crmConfigGet(new Request("http://x/api/crm/config"));
    expect((await before.json()).crm.webhookUrlMask).not.toContain("webhookcode");
    const removed = await crmConfigDelete(new Request("http://x/api/crm/config", { method: "DELETE" }));
    expect(removed.status).toBe(200);
    expect(await removed.json()).toEqual({ configured: false, crm: null });
    const after = await crmConfigGet(new Request("http://x/api/crm/config"));
    expect((await after.json()).crm).toBeNull();
    const repeated = await crmConfigDelete(new Request("http://x/api/crm/config", { method: "DELETE" }));
    expect(repeated.status).toBe(200);
    expect(await repeated.json()).toEqual({ configured: false, crm: null });
  });
});

describe("волна 5, шаг 19: драйвер Bitrix24", () => {
  it("создание: contact.add → deal.add (воронка/стадия) → timeline.comment.add; формат заголовка и ссылка", async () => {
    const fetchImpl = routerFetch([
      { match: /crm\.contact\.add/, reply: () => Response.json({ result: 77 }) },
      { match: /crm\.deal\.add/, reply: (_u, req) => req.json().then((b: { fields: Record<string, unknown> }) => { expect(b.fields["TITLE"]).toBe("Заявка из AI Workspace (Telegram)"); expect(b.fields["CONTACT_ID"]).toBe("77"); expect(b.fields["CATEGORY_ID"]).toBe("2"); return Response.json({ result: 900 }); }) },
      { match: /crm\.timeline\.comment\.add/, reply: (_u, req) => req.json().then((b: { fields: Record<string, unknown> }) => { expect(b.fields["ENTITY_TYPE"]).toBe("deal"); expect(String(b.fields["COMMENT"])).toContain("Онлайн-запись (bookSlot): 2026-12-15 15:00"); expect(String(b.fields["COMMENT"])).toContain("Диалог в AI Workspace: https://aiws.example/dialogs"); return Response.json({ result: 1 }); }) }
    ]);
    const outcome = await syncToCrm(BASE_INPUT, BITRIX, { fetchImpl });
    expect(outcome.ok).toBe(true);
    expect(outcome.created).toBe(true);
    expect(outcome.externalId).toBe("d900");
    expect(outcome.externalUrl).toBe("https://org.bitrix24.ru/crm/deal/details/900/");
    expect(fetchImpl.calls.some((u) => u.includes("crm.contact.add"))).toBe(true);
    expect(crmTitleOf("Сайт")).toBe("Заявка из AI Workspace (Сайт)");
  });

  it("без воронки — crm.lead.add; телефон/email в контакте", async () => {
    let contact: Record<string, unknown> = {};
    const fetchImpl = routerFetch([
      { match: /crm\.contact\.add/, reply: (_u, req) => req.json().then((b: { fields: Record<string, unknown> }) => { contact = b.fields; return Response.json({ result: 80 }); }) },
      { match: /crm\.lead\.add/, reply: () => Response.json({ result: 950 }) },
      { match: /crm\.timeline\.comment\.add/, reply: () => Response.json({ result: 1 }) }
    ]);
    const outcome = await syncToCrm(BASE_INPUT, { ...BITRIX, pipelineId: undefined, statusId: undefined }, { fetchImpl });
    expect(outcome.externalId).toBe("950");
    expect(contact["PHONE"]).toEqual([{ VALUE: "+7 999 123-45-67", VALUE_TYPE: "WORK" }]);
    expect(contact["EMAIL"]).toEqual([{ VALUE: "client@example.com", VALUE_TYPE: "WORK" }]);
    expect(fetchImpl.calls.some((u) => u.includes("crm.lead.add"))).toBe(true);
  });

  it("дедупликация: повторный триггер — только примечание в таймлайн, дубль не создаётся", async () => {
    const fetchImpl = routerFetch([{ match: /crm\.timeline\.comment\.add/, reply: () => Response.json({ result: 1 }) }]);
    const outcome = await syncToCrm({ ...BASE_INPUT, existing: { externalId: "d900", provider: "bitrix24" } }, BITRIX, { fetchImpl });
    expect(outcome.ok).toBe(true);
    expect(outcome.created).toBe(false);
    expect(fetchImpl.calls).toHaveLength(1);
    expect(fetchImpl.calls[0]).toContain("crm.timeline.comment.add");
  });

  it("HTTP-сбой CRM — честный ApiError (триггер не ломает основной сценарий)", async () => {
    const fetchImpl = routerFetch([{ match: /crm\.contact\.add/, reply: () => new Response("boom", { status: 503 }) }]);
    await expect(syncToCrm(BASE_INPUT, BITRIX, { fetchImpl })).rejects.toMatchObject({ code: "unavailable" });
  });

  it("проверка подключения: rest/profile возвращает имя пользователя", async () => {
    const fetchImpl = routerFetch([{ match: /\/profile$/, reply: () => Response.json({ result: { NAME: "Интегратор" } }) }]);
    const result = await checkCrmConnection(BITRIX, { fetchImpl });
    expect(result.ok).toBe(true);
    expect(result.detail).toContain("Интегратор");
  });
});

describe("волна 5, шаг 19: драйвер amoCRM", () => {
  it("leads/complex: сделка + контакт (телефон/email) + тег «AI Workspace»; notes с саммари и ссылкой", async () => {
    let leadBody: Record<string, unknown> = {};
    let noteText = "";
    const fetchImpl = routerFetch([
      {
        match: /leads\/complex/,
        reply: (_u, req) =>
          req.json().then((b: Array<Record<string, unknown>>) => {
            leadBody = b[0]!;
            return Response.json([{ id: 501 }]);
          })
      },
      { match: /leads\/501\/notes/, reply: (_u, req) => req.json().then((b: Array<{ text: string }>) => { noteText = b[0]!.text; return Response.json({}); }) }
    ]);
    const outcome = await syncToCrm(BASE_INPUT, AMO, { fetchImpl });
    expect(outcome.ok).toBe(true);
    expect(outcome.created).toBe(true);
    expect(outcome.externalId).toBe("501");
    expect(outcome.externalUrl).toBe("https://test.amocrm.ru/leads/detail/501");
    const embedded = leadBody["_embedded"] as { contacts?: Array<Record<string, unknown>>; tags?: Array<{ name?: string }> };
    expect((embedded.tags ?? [])[0]?.name).toBe("AI Workspace");
    expect((embedded.contacts ?? [])[0]?.["name"]).toBe("Клиент Иванов");
    expect(noteText).toContain("Онлайн-запись (bookSlot): 2026-12-15 15:00");
    expect(noteText).toContain("https://aiws.example/dialogs?conversation=conv-1");
    expect(buildCrmNote(BASE_INPUT)).toContain("Клиент: Здравствуйте, хочу записаться");
  });

  it("дедупликация: повторный триггер — только POST notes, leads/complex не вызывается", async () => {
    const fetchImpl = routerFetch([{ match: /leads\/501\/notes/, reply: () => Response.json({}) }]);
    const outcome = await syncToCrm({ ...BASE_INPUT, existing: { externalId: "501", provider: "amocrm" } }, AMO, { fetchImpl });
    expect(outcome.created).toBe(false);
    expect(fetchImpl.calls).toHaveLength(1);
    expect(fetchImpl.calls[0]).toContain("/notes");
  });

  it("без токена (и без OAuth-интеграции) — честная validation; таймаут шлюза 8 с", async () => {
    const fetchImpl = routerFetch([]);
    await expect(syncToCrm(BASE_INPUT, { ...AMO, accessToken: undefined }, { fetchImpl })).rejects.toMatchObject({ code: "validation" });
    expect(CRM_TIMEOUT_MS).toBe(8000);
  });

  it("проверка подключения: /api/v4/accounts/current; HTTP-ошибка — ok=false и статус ошибки воркспейса", async () => {
    const ok = routerFetch([{ match: /accounts\/current/, reply: () => Response.json({ name: "Тестовая компания" }) }]);
    const good = await checkCrmConnection(AMO, { fetchImpl: ok });
    expect(good.ok).toBe(true);
    expect(good.detail).toContain("Тестовая компания");
    const bad = routerFetch([{ match: /accounts\/current/, reply: () => new Response("denied", { status: 401 }) }]);
    const fail = await checkCrmConnection(AMO, { fetchImpl: bad });
    expect(fail.ok).toBe(false);
    const status = JSON.parse(fs.readFileSync(path.join(process.env.AIWS_DATA_DIR!, "crm-status", "default.json"), "utf8")) as { lastError?: string };
    expect(status.lastError).toContain("401");
  });
});

describe("волна 5, шаг 19: триггеры и идемпотентность на сущностях", () => {
  it("ручная «Отправить в CRM» по диалогу: crmSync с externalCrmLeadId/Url пишется на диалог и лид", async () => {
    writeCredentials({ version: 1, credentials: {}, crm: { provider: "bitrix24", triggerMode: "manual", webhookUrl: BITRIX.webhookUrl, pipelineId: "2" } } as never);
    const store = getServerStore().api;
    const lead = await store.leads.create({ id: "LD-CRM-1", name: "Клиент Иванов", channel: "telegram", stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: null, lastActivity: "12:00", note: "заметка", events: [] });
    const conversation = await store.conversations.create({
      id: "conv-crm-1",
      contactName: "Клиент Иванов",
      channel: "telegram",
      agentId: "ag-sales",
      mode: "ai",
      status: "В работе",
      lastPreview: "привет",
      lastTime: "12:00",
      messages: [{ from: "client", text: "Хочу записаться на встречу", date: "2026-12-12" }],
      context: { who: "Клиент Иванов", channel: "Telegram", history: "", nextStep: "", files: 0 },
      leadId: lead.id
    });
    const fetchImpl = routerFetch([
      { match: /crm\.contact\.add/, reply: () => Response.json({ result: 71 }) },
      { match: /crm\.deal\.add/, reply: () => Response.json({ result: 910 }) },
      { match: /crm\.timeline\.comment\.add/, reply: () => Response.json({ result: 1 }) }
    ]);
    const result = await syncToCrmForEntity({ conversationId: conversation.id, manual: true, origin: "https://aiws.example", fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result.ok).toBe(true);
    const updatedConv = await store.conversations.get(conversation.id);
    expect(updatedConv?.crmSync?.externalId).toBe("d910");
    expect(updatedConv?.crmSync?.externalUrl).toContain("/crm/deal/details/910/");
    expect(updatedConv?.crmSync?.status).toBe("synced");
    const updatedLead = await store.leads.get(lead.id);
    expect(updatedLead?.crmSync?.externalId).toBe("d910");
  });

  it("повторный триггер по диалогу с crmSync — примечание без дубля (дедуп по externalCrmLeadId)", async () => {
    writeCredentials({ version: 1, credentials: {}, crm: { provider: "bitrix24", triggerMode: "manual", webhookUrl: BITRIX.webhookUrl, pipelineId: "2" } } as never);
    const store = getServerStore().api;
    const lead = await store.leads.create({ id: "LD-CRM-2", name: "Повтор", channel: "site", stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: null, lastActivity: "12:00", note: "", events: [] });
    const conversation = await store.conversations.create({
      id: "conv-crm-2",
      contactName: "Повтор",
      channel: "site",
      agentId: "ag-sales",
      mode: "ai",
      status: "Обработано",
      lastPreview: "x",
      lastTime: "12:00",
      messages: [{ from: "client", text: "новое сообщение после первой синхронизации", date: "2026-12-12" }],
      context: { who: "Повтор", channel: "Сайт", history: "", nextStep: "", files: 0 },
      leadId: lead.id
    });
    await store.conversations.update(conversation.id, { crmSync: { provider: "bitrix24", externalId: "d900", externalUrl: "https://org.bitrix24.ru/crm/deal/details/900/", syncedAt: Date.now(), status: "synced", error: null } });
    const fetchImpl = routerFetch([{ match: /crm\.timeline\.comment\.add/, reply: () => Response.json({ result: 2 }) }]);
    const result = await syncToCrmForEntity({ conversationId: conversation.id, manual: true, origin: "https://aiws.example", fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result.ok).toBe(true);
    expect(result.outcome?.created).toBe(false);
    expect(fetchImpl.calls).toHaveLength(1);
    expect(fetchImpl.calls[0]).toContain("crm.timeline.comment.add");
    expect(fetchImpl.calls.some((u) => u.includes("crm.deal.add"))).toBe(false);
  });

  it("режим manual блокирует авто-триггер закрытия; on_conversation_close разрешает", async () => {
    writeCredentials({ version: 1, credentials: {}, crm: { provider: "bitrix24", triggerMode: "manual", webhookUrl: BITRIX.webhookUrl, pipelineId: "2" } } as never);
    const store = getServerStore().api;
    const conversation = await store.conversations.create({
      id: "conv-crm-3",
      contactName: "Режим",
      channel: "site",
      agentId: "ag-sales",
      mode: "ai",
      status: "Обработано",
      lastPreview: "x",
      lastTime: "12:00",
      messages: [{ from: "client", text: "привет", date: "2026-12-12" }],
      context: { who: "Режим", channel: "Сайт", history: "", nextStep: "", files: 0 }
    });
    const fetchImpl = routerFetch([{ match: /crm/, reply: () => Response.json({ result: 1 }) }]);
    const blocked = await syncToCrmForEntity({ conversationId: conversation.id, trigger: "close", origin: "https://aiws.example", fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(blocked.ok).toBe(false);
    expect(blocked.skipped).toBeTruthy();
    expect(fetchImpl.calls).toHaveLength(0);
    // Режим on_conversation_close: тот же авто-триггер срабатывает
    writeCredentials({ version: 1, credentials: {}, crm: { provider: "bitrix24", triggerMode: "on_conversation_close", webhookUrl: BITRIX.webhookUrl, pipelineId: "2" } } as never);
    const allowed = await syncToCrmForEntity({ conversationId: conversation.id, trigger: "close", origin: "https://aiws.example", fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(allowed.ok).toBe(true);
    expect(fetchImpl.calls.length).toBeGreaterThan(0);
  });
});

describe("волна 5, шаг 19: триггер bookSlot", () => {
  it("executeBooking: после успешной записи CRM вызывается (контакт и слот в примечании), crmSync на лиде", async () => {
    writeCredentials({ version: 1, credentials: {}, crm: { provider: "bitrix24", triggerMode: "on_lead_or_booking", webhookUrl: BITRIX.webhookUrl, pipelineId: "2" } } as never);
    const store = getServerStore().api;
    let noteText = "";
    const fetchImpl = routerFetch([
      { match: /crm\.contact\.add/, reply: () => Response.json({ result: 88 }) },
      { match: /crm\.deal\.add/, reply: () => Response.json({ result: 990 }) },
      { match: /crm\.timeline\.comment\.add/, reply: (_u, req) => req.json().then((b: { fields: { COMMENT: string } }) => { noteText = b.fields.COMMENT; return Response.json({ result: 3 }); }) }
    ]);
    vi.stubGlobal("fetch", fetchImpl);
    const booking = await executeBooking({ date: "2026-12-15", time: "15:00", name: "Клиент Записи", contact: "+7 999 000-11-22", leadId: null, agentId: "ag-sales" });
    expect(booking.leadId).toBeTruthy();
    await vi.waitFor(() => expect(fetchImpl.calls.some((u) => u.includes("crm.timeline.comment.add"))).toBe(true), { timeout: 3000, interval: 50 });
    expect(noteText).toContain("Онлайн-запись (bookSlot): 2026-12-15 15:00");
    const lead = await store.leads.get(booking.leadId!);
    expect(lead?.crmSync?.externalId).toBe("d990");
    expect(lead?.crmSync?.status).toBe("synced");
  });

  it("сбой CRM при bookSlot не ломает запись: бронь создана, событие crm.sync.failed записано", async () => {
    writeCredentials({ version: 1, credentials: {}, crm: { provider: "bitrix24", triggerMode: "on_lead_or_booking", webhookUrl: BITRIX.webhookUrl, pipelineId: "2" } } as never);
    const store = getServerStore().api;
    const fetchImpl = routerFetch([{ match: /crm/, reply: () => new Response("down", { status: 502 }) }]);
    vi.stubGlobal("fetch", fetchImpl);
    const booking = await executeBooking({ date: "2026-12-15", time: "16:00", name: "Клиент Сбоя", contact: "client@example.com", leadId: null, agentId: "ag-sales" });
    expect(booking.leadId).toBeTruthy();
    await vi.waitFor(async () => {
      const events = await store.notifications.list();
      expect(events.some((n) => (n as { type?: string }).type === "crm.sync.failed")).toBe(true);
    }, { timeout: 3000, interval: 50 });
    const lead = await store.leads.get(booking.leadId!);
    expect(lead?.crmSync?.status).toBe("error");
  });
});

describe("волна 5, шаг 19: изоляция workspaceId и маршрут конфига", () => {
  it("конфиг в secrets-ws/<id>.json; crmSync и crm-status — файлы воркспейса", async () => {
    const ws = await createWorkspace("Компания CRM");
    await runWithWorkspace(ws.id, async () => {
      const res = await crmConfigPut(json({ crm: { provider: "amocrm", triggerMode: "manual", domain: "https://ws.amocrm.ru", accessToken: "very-secret-token" } }));
      expect(res.status).toBe(200);
      const body = (await res.json()) as { crm: { accessTokenMask: string } };
      expect(body.crm.accessTokenMask).not.toContain("very-secret-token"); // в браузер только маска
      expect(readCredentials().crm?.accessToken).toBe("very-secret-token"); // файл арендатора читается в его контексте
    });
    expect(readCredentials().crm?.accessToken).toBeUndefined(); // вне контекста воркспейса блока нет
    // Синхронизация в контексте воркспейса: crm-status файл воркспейса, default не затронут
    const fetchImpl = routerFetch([
      { match: /leads\/complex/, reply: () => Response.json([{ id: 700 }]) },
      { match: /notes/, reply: () => Response.json({}) }
    ]);
    await runWithWorkspace(ws.id, async () => {
      const store = getServerStore().api;
      const conversation = await store.conversations.create({
        id: "conv-ws-crm",
        contactName: "Клиент WS",
        channel: "site",
        agentId: "ag-sales",
        mode: "ai",
        status: "В работе",
        lastPreview: "x",
        lastTime: "12:00",
        messages: [{ from: "client", text: "вопрос из воркспейса", date: "2026-12-12" }],
        context: { who: "Клиент WS", channel: "Сайт", history: "", nextStep: "", files: 0 }
      });
      const result = await syncToCrmForEntity({ conversationId: conversation.id, manual: true, origin: null, fetchImpl: fetchImpl as unknown as typeof fetch });
      expect(result.ok).toBe(true);
      expect(result.outcome?.externalId).toBe("700");
    });
    expect(fs.existsSync(path.join(process.env.AIWS_DATA_DIR!, "crm-status", `${ws.id}.json`))).toBe(true);
    expect(fs.existsSync(path.join(process.env.AIWS_DATA_DIR!, "crm-status", "default.json"))).toBe(false);
  });

  it("PUT /api/crm/config: валидация провайдера и требований (bitrix24 без вебхука — 400)", async () => {
    const bad = await crmConfigPut(json({ crm: { provider: "salesforce" } }));
    expect(bad.status).toBe(400);
    const missing = await crmConfigPut(json({ crm: { provider: "bitrix24" } }));
    expect(missing.status).toBe(400);
    const ok = await crmConfigPut(json({ crm: { provider: "bitrix24", webhookUrl: "https://org.bitrix24.ru/rest/1/code", triggerMode: "on_conversation_close" } }));
    expect(ok.status).toBe(200);
    const saved = (await ok.json()) as { crm: { triggerMode: string; webhookUrlMask: string } };
    expect(saved.crm.triggerMode).toBe("on_conversation_close");
    expect(saved.crm.webhookUrlMask).toBeTruthy();
  });
});
