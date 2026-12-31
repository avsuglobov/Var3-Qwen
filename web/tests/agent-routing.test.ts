import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.AIWS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-routing-"));

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { enterWorkspaceContext } from "@/lib/server/workspaces/context";
import { SNAPSHOT_VERSION } from "@/lib/api/local-adapter";
import { SEED_DATA } from "@/lib/mock-data/seed";
import type { RoutingBlock, RoutingRule, TelegramBlock } from "@/lib/integrations/types";
import type { WorkflowRule } from "@/lib/schemas";
import { resolveRouting, fallbackAgentId } from "@/lib/server/routing";
import { readRoutingBlock, writeCredentials, writeMailBlock, writeRoutingBlock } from "@/lib/server/secrets";
import { getServerStore } from "@/lib/server/store";
import { telegramPollTick } from "@/lib/server/telegram/ingest";
import { mailPollTick } from "@/lib/server/mail/ingest";
import { executeRule } from "@/lib/server/workflows";
import { GET as routingGet, PUT as routingPut } from "@/app/api/routing/rules/route";
import { POST as createHookRoute } from "@/app/api/hooks/route";
import { POST as hookPost } from "@/app/api/hook/[id]/route";

vi.mock("@/lib/server/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/auth")>();
  return {
    ...actual,
    withTenantWorkspace: async (
      _req: Request,
      _required: "admin" | "manager" | undefined,
      handler: (context: import("@/lib/server/tenant-context").TenantRequestContext) => unknown
    ) => handler({
      userId: "test-tenant-user",
      workspaceId: "ws-routing-test",
      tenantId: "tenant-test",
      tenantRole: "tenant_admin",
      workspaceRole: "admin"
    } as import("@/lib/server/tenant-context").TenantRequestContext),
    withRequiredTenantWorkspace: async (
      _req: Request,
      _required: "admin" | "manager" | undefined,
      handler: (context: import("@/lib/server/tenant-context").TenantRequestContext) => unknown
    ) => handler({
      userId: "test-tenant-user",
      workspaceId: "ws-routing-test",
      tenantId: "tenant-test",
      tenantRole: "tenant_admin",
      workspaceRole: "admin"
    } as import("@/lib/server/tenant-context").TenantRequestContext)
  };
});

vi.mock("@/lib/server/workspaces", async (importOriginal) => {
  const { withApprovedPublicRouteFixture } = await import("./helpers/public-route-tenant-fixture");
  return withApprovedPublicRouteFixture(importOriginal);
});

/**
 * Волна 1, Шаг 2: маршрутизация входящих обращений на AI-сотрудников. resolveRouting —
 * единый маршрутизатор (правила канала/чата/аккаунта/отправителя/вебхука + ключевые слова →
 * agentId, фолбэк — агент по умолчанию → ag-sales/первый); интеграция в telegramPollTick,
 * mailPollTick, POST /api/hook/<id> и действие createLead движка автоматизаций.
 * Сеть не используется: fetchImpl/socket-заглушки, как в тестах telegram/mail (этапы 21–22).
 */

beforeEach(async () => {
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  enterWorkspaceContext("ws-routing-test");
  await getServerStore().api.data.reset();
  await getServerStore().api.data.importJSON(JSON.stringify({ version: SNAPSHOT_VERSION, ...SEED_DATA }));
  writeRoutingBlock({ rules: [] });
  vi.restoreAllMocks();
});

const AGENTS = SEED_DATA.AGENTS.map((a) => ({ id: a.id }));
const rule = (over: Partial<RoutingRule> & Pick<RoutingRule, "channel" | "agentId">): RoutingRule => ({
  id: `rr-${Math.random().toString(36).slice(2, 8)}`,
  keywords: [],
  ...over
});

describe("волна 1, шаг 2: маршрутизатор resolveRouting", () => {
  const block = (rules: RoutingRule[], defaultAgentId?: string): RoutingBlock => ({ rules, ...(defaultAgentId ? { defaultAgentId } : {}) });

  it("правило по каналу и ключевым словам (подстрока, без регистра); уточнение chatId/fromAddress учитывается", () => {
    const rules = [
      rule({ channel: "telegram", chatId: "777", keywords: ["Тариф"], agentId: "ag-sales" }),
      rule({ channel: "email", fromAddress: "client@example.com", agentId: "ag-support" })
    ];
    writeRoutingBlock(block(rules));
    const telegram = resolveRouting({ channel: "telegram", text: "Какие ТАРИФЫ для команды?", meta: { botId: "bot1", chatId: "777" } }, AGENTS);
    expect(telegram).toEqual({ agentId: "ag-sales", ruleId: rules[0]!.id });
    // другой чат — правило не совпало, фолбэк
    const other = resolveRouting({ channel: "telegram", text: "Какие тарифы?", meta: { botId: "bot1", chatId: "999" } }, AGENTS);
    expect(other.ruleId).toBeNull();
    const email = resolveRouting({ channel: "email", text: "Здравствуйте", meta: { accountId: "acc1", fromAddress: "Client@Example.com" } }, AGENTS);
    expect(email.agentId).toBe("ag-support");
  });

  it("первое совпавшее правило выигрывает; правило с удалённым агентом пропускается", () => {
    writeRoutingBlock(block([
      rule({ channel: "telegram", keywords: ["возврат"], agentId: "ag-gone" }),
      rule({ channel: "telegram", keywords: ["возврат"], agentId: "ag-support" }),
      rule({ channel: "telegram", agentId: "ag-rop" })
    ]));
    const d = resolveRouting({ channel: "telegram", text: "Хочу возврат", meta: {} }, AGENTS);
    expect(d.agentId).toBe("ag-support");
    // без ключевых слов (второе не сработало по словам, третье — широкое) ловит ag-rop
    const wide = resolveRouting({ channel: "telegram", text: "Привет", meta: {} }, AGENTS);
    expect(wide.agentId).toBe("ag-rop");
  });

  it("фолбэки: defaultAgentId → ag-sales → первый агент; пустой список агентов — честный литерал", () => {
    expect(fallbackAgentId(AGENTS, block([], "ag-supply"))).toBe("ag-supply");
    expect(fallbackAgentId(AGENTS, block([], "ag-gone"))).toBe("ag-sales");
    expect(fallbackAgentId([{ id: "ag-x" }], block([]))).toBe("ag-x");
    expect(fallbackAgentId([], null)).toBe("ag-sales");
    writeRoutingBlock(block([], "ag-hr"));
    expect(resolveRouting({ channel: "hook", text: "{}", meta: {} }, AGENTS).agentId).toBe("ag-hr");
    writeRoutingBlock({ rules: [] });
    expect(resolveRouting({ channel: "hook", text: "{}", meta: {} }, AGENTS).agentId).toBe("ag-sales");
  });

  it("block-инъекция: resolveRouting не читает секреты, если блок передан явно", () => {
    writeRoutingBlock(block([rule({ channel: "email", agentId: "ag-support" })]));
    const injected = resolveRouting({ channel: "email", text: "", meta: {} }, AGENTS, { block: block([rule({ channel: "email", agentId: "ag-rop" })]) });
    expect(injected.agentId).toBe("ag-rop");
  });
});

/* ----------------------------------------------- telegram-пайплайн (как в tests/telegram.test.ts) */

const TOKEN = "123456:TEST-TOKEN";
function fetchOf(script: Record<string, unknown>) {
  return vi.fn(async (url: string | URL | Request): Promise<Response> => {
    const path = String(url).replace(/^.*\/bot[^/]+\//, "");
    const entry = script[path];
    return new Response(JSON.stringify({ ok: true, result: entry ?? null }), { status: 200, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
}
function tgBlock(): TelegramBlock {
  return { bots: [{ id: "bot1", name: "Бот продаж", token: TOKEN }], pollIntervalSec: 10, transport: "long-polling" };
}
function updateOf(updateId: number, opts: { chatId?: number; text?: string; username?: string; firstName?: string } = {}) {
  const msg = {
    message_id: updateId,
    date: 1_766_000_000 + updateId,
    chat: { id: opts.chatId ?? 555, type: "private" },
    from: { id: opts.chatId ?? 555, is_bot: false, first_name: opts.firstName ?? "Иван", username: opts.username }
  };
  return { update_id: updateId, message: { ...msg, ...(opts.text !== undefined ? { text: opts.text } : {}) } };
}

describe("волна 1, шаг 2: маршрутизация в telegram-пайплайне", () => {
  beforeEach(() => {
    writeCredentials({ version: 1, credentials: {}, telegram: tgBlock() });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("правило chatId+ключевое слово назначает сотрудника: запись сообщения, автолид и payload события", async () => {
    writeRoutingBlock({ rules: [rule({ id: "rr-tg1", channel: "telegram", chatId: "777", keywords: ["цены"], agentId: "ag-support" })], defaultAgentId: "ag-rop" });
    // первый тик ставит курсор (история не заливается), второй приносит два сообщения
    await telegramPollTick({ fetchImpl: fetchOf({ getUpdates: [updateOf(10)] }) });
    const busModule = await import("@/lib/server/events/bus");
    const events: Array<{ code: string; payload: Record<string, unknown> }> = [];
    const spy = vi.spyOn(busModule, "emitEvent").mockImplementation((async (code: string, opts?: { payload?: Record<string, unknown> }) => {
      events.push({ code, payload: (opts?.payload ?? {}) as Record<string, unknown> });
      return 1;
    }) as unknown as typeof busModule.emitEvent);
    const result = await telegramPollTick({ fetchImpl: fetchOf({ getUpdates: [updateOf(11, { chatId: 777, text: "какие цены?" }), updateOf(12, { chatId: 888, text: "привет" })] }) });
    spy.mockRestore();
    expect(result.leadsCreated).toBe(2);
    const store = getServerStore().api;
    const messages = await store.tgMessages.list();
    // сообщение из чата 777 с ключевым словом → ag-support; из чата 888 → фолбэк ag-rop
    expect(messages.find((m) => m.chatId === "777")?.agentId).toBe("ag-support");
    expect(messages.find((m) => m.chatId === "888")?.agentId).toBe("ag-rop");
    const leads = await store.leads.list();
    expect(leads.find((l) => l.telegramChatId === "777")?.agentId).toBe("ag-support");
    expect(leads.find((l) => l.telegramChatId === "888")?.agentId).toBe("ag-rop");
    const received = events.find((e) => e.code === "telegram.received" && e.payload["chatId"] === "777");
    expect(received?.payload["routedAgentId"]).toBe("ag-support");
  });
});

/* ----------------------------------------------- mail-пайплайн (emailFetchIncoming — заглушка) */

vi.mock("@/lib/server/mail/channel", () => ({ emailFetchIncoming: vi.fn() }));
import { emailFetchIncoming } from "@/lib/server/mail/channel";

describe("волна 1, шаг 2: маршрутизация в mail-пайплайне", () => {
  beforeEach(() => {
    const account = {
      id: "acc1",
      name: "Продажи",
      imapHost: "imap.test", imapPort: 993, imapSecure: true,
      smtpHost: "smtp.test", smtpPort: 465, smtpSecure: true,
      user: "sales@test", pass: "secret", from: "sales@test",
      folders: ["INBOX"]
    };
    writeCredentials({ version: 1, credentials: {} });
    writeMailBlock({ accounts: [account], pollIntervalSec: 60, cursors: { "acc1:INBOX": { uid: 100 } } });
    vi.mocked(emailFetchIncoming).mockReset();
  });

  it("правило fromAddress назначает сотрудника письму, автолиду и payload события", async () => {
    (emailFetchIncoming as Mock).mockResolvedValue({
      cursor: 102,
      messages: [
        { externalId: "mid-1", from: "vip@client.com", fromName: null, subject: "Запрос", date: 1_766_000_000, text: "нужен коммерческий счёт", attachments: [], meta: { accountId: "acc1", folder: "INBOX", uid: 101, to: "sales@test" } },
        { externalId: "mid-2", from: "other@x.io", fromName: null, subject: "Привет", date: 1_766_000_001, text: "просто привет", attachments: [], meta: { accountId: "acc1", folder: "INBOX", uid: 102, to: "sales@test" } }
      ]
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const busModule = await import("@/lib/server/events/bus");
    const events: Array<{ code: string; payload: Record<string, unknown> }> = [];
    const spy = vi.spyOn(busModule, "emitEvent").mockImplementation((async (code: string, opts?: { payload?: Record<string, unknown> }) => {
      events.push({ code, payload: (opts?.payload ?? {}) as Record<string, unknown> });
      return 1;
    }) as unknown as typeof busModule.emitEvent);
    writeRoutingBlock({ rules: [rule({ id: "rr-m1", channel: "email", fromAddress: "vip@client.com", agentId: "ag-rop" })], defaultAgentId: "ag-support" });
    const result = await mailPollTick({});
    spy.mockRestore();
    warn.mockRestore();
    expect(result.leadsCreated).toBe(2);
    const store = getServerStore().api;
    const emails = await store.emails.list();
    expect(emails.find((e) => e.messageId === "mid-1")?.agentId).toBe("ag-rop");
    expect(emails.find((e) => e.messageId === "mid-2")?.agentId).toBe("ag-support");
    const leads = await store.leads.list();
    expect(leads.find((l) => l.email === "vip@client.com")?.agentId).toBe("ag-rop");
    expect(events.find((e) => e.code === "email.received" && e.payload["from"] === "vip@client.com")?.payload["routedAgentId"]).toBe("ag-rop");
  });
});

/* ----------------------------------------------- вебхуки и действие createLead автоматизаций */

const wfRule = (over: Partial<WorkflowRule> = {}): WorkflowRule => ({
  id: "wf-1",
  name: "Правило маршрутизации",
  enabled: true,
  trigger: "hook.received",
  condition: null,
  action: "createLead",
  actionParam: "site",
  runs: [],
  ...over
});

describe("волна 1, шаг 2: вебхук и createLead автоматизаций", () => {
  it("executeRule: routedAgentId из payload назначает сотрудника лиду", async () => {
    const created = await executeRule(wfRule(), { routedAgentId: "ag-support", hook: "лендинг" });
    expect(created).toContain("создан лид");
    const lead = (await getServerStore().api.leads.list()).find((l) => l.note?.includes("маршрутизации") || l.note?.includes("Правило маршрутизации"));
    expect(lead?.agentId).toBe("ag-support");
  });

  it("executeRule без routedAgentId: лид уходит агенту по умолчанию блока маршрутизации", async () => {
    writeRoutingBlock({ rules: [], defaultAgentId: "ag-supply" });
    await executeRule(wfRule(), { hook: "лендинг" });
    const leads = (await getServerStore().api.leads.list()).filter((l) => l.note?.includes("Правило маршрутизации"));
    expect(leads).toHaveLength(1);
    expect(leads[0]?.agentId).toBe("ag-supply");
  });

  it("POST /api/hook/<id>: правило по hookId назначает сотрудника в payload события (лид создаётся правилом)", async () => {
    const store = getServerStore().api;
    await store.workflows.create(wfRule({ id: "wf-hook", trigger: "hook.received", actionParam: "site" }));
    writeRoutingBlock({ rules: [rule({ id: "rr-h1", channel: "hook", hookId: "", keywords: ["заявка"], agentId: "ag-rop" })], defaultAgentId: "ag-support" });
    const created = await createHookRoute(new Request("http://x/api/hooks", { method: "POST", body: JSON.stringify({ name: "Лендинг" }) }));
    const hook = (await created.json()) as { id: string; secret: string };
    // Первая заявка попадает под правило по ключевому слову, вторая — фолбэк.
    await hookPost(new Request(`http://x/api/hook/${hook.id}`, { method: "POST", headers: { "x-webhook-secret": hook.secret }, body: JSON.stringify({ from: " site lead", bodyJson: "Новая заявка с лендинга" }) }), { params: Promise.resolve({ id: hook.id }) });
    await new Promise((r) => setTimeout(r, 50));
    expect((await store.leads.list()).some((l) => l.agentId === "ag-rop")).toBe(true);
    await hookPost(new Request(`http://x/api/hook/${hook.id}`, { method: "POST", headers: { "x-webhook-secret": hook.secret }, body: JSON.stringify({ from: "другое обращение" }) }), { params: Promise.resolve({ id: hook.id }) });
    await new Promise((r) => setTimeout(r, 50));
    const leads = await store.leads.list();
    expect(leads.some((l) => l.agentId === "ag-support")).toBe(true);
    writeRoutingBlock({ rules: [] });
  });
});

/* ----------------------------------------------- API /api/routing/rules */

describe("волна 1, шаг 2: API /api/routing/rules", () => {
  it("GET: без блока — пустой список; PUT сохраняет валидный блок (читается обратно)", async () => {
    const empty = (await (await routingGet(new Request("http://x/api/routing/rules"))).json()) as RoutingBlock;
    expect(empty.rules).toEqual([]);
    const ok = await routingPut(new Request("http://x/api/routing/rules", { method: "PUT", body: JSON.stringify({ rules: [rule({ id: "rr-a", channel: "telegram", agentId: "ag-sales", keywords: ["тариф"] })], defaultAgentId: "ag-support" }) }));
    expect(ok.status).toBe(200);
    const saved = readRoutingBlock();
    expect(saved?.rules).toHaveLength(1);
    expect(saved?.rules[0]?.keywords).toEqual(["тариф"]);
    expect(saved?.defaultAgentId).toBe("ag-support");
    writeRoutingBlock({ rules: [] });
  });

  it("PUT: некорректные блоки — честная 400 (неизвестный агент, дубликат id, неизвестный дефолт, битая схема), прежний блок не меняется", async () => {
    const sentinel = rule({ id: "rr-keep", channel: "email", agentId: "ag-support", keywords: ["keep"] });
    writeRoutingBlock({ rules: [sentinel] });
    const put = (body: unknown): Promise<Response> => routingPut(new Request("http://x/api/routing/rules", { method: "PUT", body: JSON.stringify(body) }));
    expect((await put({ rules: [rule({ channel: "telegram", agentId: "ag-gone" })] })).status).toBe(400);
    expect((await put({ rules: [rule({ id: "dup", channel: "telegram", agentId: "ag-sales" }), rule({ id: "dup", channel: "email", agentId: "ag-sales" })] })).status).toBe(400);
    expect((await put({ rules: [], defaultAgentId: "ag-gone" })).status).toBe(400);
    expect((await put({ rules: [{ channel: "telegram", agentId: "ag-sales" }] })).status).toBe(400); // нет id
    // После отказов прежний блок остался без изменений (без полузаписанных состояний).
    expect(readRoutingBlock()?.rules).toEqual([sentinel]);
    writeRoutingBlock({ rules: [] });
  });
});
