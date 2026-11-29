/**
 * Календарный канал (этап 24): CalDAV-клиент (парсер ICS — unfold, DATE/DATE-TIME/Z/floating,
 * REPORT calendar-data из 207-ответа, PUT с Basic auth), runCalendarSync (push наших PUT,
 * pull апсерт ext-caldav-<uid>, lastSync/lastError), reminderTickSafe (окно 24 ч, дедуп 20 ч),
 * маршруты /api/calendar/* и серверный /api/calendar/ics — файл валидируется строгим
 * валидатором этапа 3. Вся сеть — инъекция fetch, реальных соединений нет.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildVEvent, caldavPut, caldavPull, parseIcsDateTime, parseIcsEvents, type CaldavConfig } from "@/lib/server/calendar/caldav";
import { runCalendarSync } from "@/lib/server/calendar/sync";
import { reminderTickSafe } from "@/lib/server/calendar/reminders";
import { readCalendarBlock, writeCalendarBlock } from "@/lib/server/secrets";
import { getServerStore } from "@/lib/server/store";
import { validateICS } from "@/lib/ics/validate";
import { GET as icsGet } from "@/app/api/calendar/ics/route";
import { GET as accountsGet, POST as accountsPost } from "@/app/api/calendar/accounts/route";
import { PUT as accountPut, DELETE as accountDelete } from "@/app/api/calendar/accounts/[id]/route";
import { POST as syncPost } from "@/app/api/calendar/sync/route";

const CFG: CaldavConfig = { url: "https://cloud.test/calendars/ai/work/", user: "robot", pass: "s3cret" };

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

function fakeFetch(handler: (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Response | Promise<Response>): typeof fetch {
  return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const res = await handler(String(url), { method: init?.method, headers: init?.headers as Record<string, string>, body: typeof init?.body === "string" ? init.body : undefined });
    return res;
  }) as unknown as typeof fetch;
}

const XML_VEVENT = (uid: string, summary: string, dtstart: string, dtend?: string): string =>
  `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:${uid}\r\nSUMMARY:${summary}\r\nDTSTART:${dtstart}\r\n${dtend ? `DTEND:${dtend}\r\n` : ""}END:VEVENT\r\nEND:VCALENDAR`;

const XML_207 = (ics: string): Response =>
  new Response(
    `<?xml version="1.0" encoding="utf-8"?>\n<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">\n<d:response><d:href>/cal/1.ics</d:href><d:propstat><d:prop><c:calendar-data>${ics.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</c:calendar-data></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>\n</d:multistatus>`,
    { status: 207 }
  );

/* -------------------------------------------------------------- ICS-парсер */

describe("CalDAV-клиент: парсер ICS (этап 24)", () => {
  it("parseIcsDateTime: UTC (Z) → локальная дата сервера, floating → как есть, YYYYMMDD → весь день (time null), TZID → null", () => {
    const utc = parseIcsDateTime("20261116T100000Z");
    expect(utc?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(utc?.time).toMatch(/^\d{2}:\d{2}$/);
    expect(parseIcsDateTime("20261116T100000")).toEqual({ date: "2026-11-16", time: "10:00" });
    expect(parseIcsDateTime("20261116")).toEqual({ date: "2026-11-16", time: null });
    expect(parseIcsDateTime("TZID=Europe/Moscow:20261116T100000")).toBeNull();
    expect(parseIcsDateTime("мусор")).toBeNull();
  });

  it("parseIcsEvents: unfold сложенных строк, русский текст с эскейпом, событие без UID или даты пропускается", () => {
    const text = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "UID:cal-1@test",
      "SUMMARY:Звонок с клиентом: подготовка\\, план",
      "DTSTART:20261116T100000Z",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:cal-2@test",
      "SUMMARY:Длинное имя которое точно больше",
      "  семидесяти пяти октетов и потому сложено на две строки",
      "DTSTART;VALUE=DATE:20261120",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "SUMMARY:Без UID — пропущено",
      "DTSTART:20261116T100000Z",
      "END:VEVENT",
      "END:VCALENDAR"
    ].join("\r\n");
    const events = parseIcsEvents(text);
    expect(events).toHaveLength(2);
    expect(events[0].uid).toBe("cal-1@test");
    expect(events[0].summary).toBe("Звонок с клиентом: подготовка, план");
    expect(events[1].date).toBe("2026-11-20");
    expect(events[1].time).toBeNull();
    expect(events[1].summary).toContain("сложено на две строки");
  });

  it("caldavPull: REPORT на URL с Basic auth, calendar-data вынута из 207-ответа и разобрана", async () => {
    const seen: Array<{ url: string; method?: string; auth?: string }> = [];
    const fetchImpl = fakeFetch((url, init) => {
      seen.push({ url, method: init?.method, auth: init?.headers?.authorization });
      return XML_207(XML_VEVENT("rem-1", "Встреча по проекту", "20261201T140000Z"));
    });
    const events = await caldavPull(CFG, fetchImpl);
    expect(events).toEqual([{ uid: "rem-1", summary: "Встреча по проекту", date: expect.any(String), time: expect.any(String), description: null }]);
    expect(seen[0].method).toBe("REPORT");
    expect(seen[0].auth).toBe(`Basic ${Buffer.from("robot:s3cret").toString("base64")}`);
    expect(seen[0].url).toBe(CFG.url);
  });

  it("caldavPut: PUT на url/uid.ics с text/calendar; 403 → понятная ошибка", async () => {
    const seen: Array<{ url: string; body?: string; contentType?: string }> = [];
    const fetchImpl = fakeFetch((url, init) => {
      seen.push({ url, body: init?.body, contentType: init?.headers?.["content-type"] });
      return new Response(null, { status: 201 });
    });
    await caldavPut(CFG, "aiws-EV-1@aiworkspace", "BEGIN:VCALENDAR…", fetchImpl);
    expect(seen[0].url).toBe(`${CFG.url}aiws-EV-1@aiworkspace.ics`);
    expect(seen[0].contentType).toContain("text/calendar");
    expect(seen[0].body).toContain("BEGIN:VCALENDAR");
    const deny = fakeFetch(() => new Response(null, { status: 403 }));
    await expect(caldavPut(CFG, "x", "y", deny)).rejects.toThrow("HTTP 403");
  });

  it("buildVEvent: UID, DTSTAMP/DTSTART в UTC, SUMMARY с эскейпом запятых", () => {
    const v = buildVEvent("aiws-EV-2@aiworkspace", "Встреча, план; детали", "2026-12-01", "14:30", null, new Date(Date.UTC(2026, 10, 20, 10, 0, 0)));
    expect(v).toContain("UID:aiws-EV-2@aiworkspace");
    expect(v).toMatch(/DTSTAMP:20261120T100000Z/);
    expect(v).toMatch(/DTSTART:\d{8}T\d{6}Z/);
    expect(v).toContain("SUMMARY:Встреча\\, план\\; детали");
  });
});

/* ------------------------------------------------------------ runCalendarSync */

describe("runCalendarSync (этап 24)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-caldav-"));
  let accountId = "";

  beforeEach(async () => {
    process.env.AIWS_DATA_DIR = dir;
    process.env.AIWS_DB_DRIVER = "file";
    delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
    getServerStore().setFaults({ fail: false, latencyMs: 0 });
    await getServerStore().api.data.reset();
    // reset восстанавливает демо-снимок — для счётчиков push/pull нужна пустая коллекция
    const store = getServerStore();
    for (const e of await store.api.calendarEvents.list()) await store.api.calendarEvents.remove(e.id);
    writeCalendarBlock({ accounts: [{ id: "cd-test", name: "Тестовый", url: CFG.url, user: CFG.user, pass: CFG.pass, autoSync: true }], syncIntervalSec: 1800 });
    accountId = "cd-test";
    await store.api.calendarEvents.create({ id: "EV-local", title: "Наше событие", date: "2026-12-05", time: "11:00", duration: null, type: "meeting", assignee: null });
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("push наших событий PUT-ом, pull внешних — апсерт ext-caldav-<uid>; совпавшее — skipped; lastSync сохранён", async () => {
    const puts: string[] = [];
    const fetchImpl = fakeFetch((url, init) => {
      if (init?.method === "PUT") {
        puts.push(String(url));
        return new Response(null, { status: 201 });
      }
      return XML_207(
        XML_VEVENT("remote-a", "Внешняя встреча", "20261210T090000Z") +
          XML_VEVENT("remote-b", "Совпадающее событие", "20261205T110000Z")
      );
    });
    // Совпадающее событие: наше хранилище уже имеет ext-caldav-remote-b с теми же данными
    await getServerStore().api.calendarEvents.create({ id: "ext-caldav-remote-b", title: "Совпадающее событие", date: "2026-12-05", time: "11:00", duration: null, type: "meeting", assignee: null });
    const res = await runCalendarSync({ id: accountId, name: "Тестовый", url: CFG.url, user: CFG.user, pass: CFG.pass, autoSync: true }, fetchImpl);
    expect(res.pushed).toBe(1); // только EV-local, ext-caldav-* обратно не пушатся
    expect(puts[0]).toContain("aiws-EV-local@aiworkspace.ics");
    expect(res.pulled).toBe(1); // remote-a новьё
    expect(res.updated).toBe(0);
    expect(res.skipped).toBe(1); // remote-b совпал
    const events = await getServerStore().api.calendarEvents.list();
    const remote = events.find((e) => e.id === "ext-caldav-remote-a");
    expect(remote?.title).toBe("Внешняя встреча");
    expect(remote?.type).toBe("meeting");
    expect(readCalendarBlock()?.lastSync?.[accountId]?.pushed).toBe(1);
    expect(readCalendarBlock()?.lastError?.[accountId]).toBeUndefined();
  });

  it("недоступный сервер — lastError с понятной причиной, ошибка пробрасывается вызывающему", async () => {
    const fetchImpl = fakeFetch(() => new Response(null, { status: 500 }));
    await expect(runCalendarSync({ id: accountId, name: "x", url: CFG.url, user: CFG.user, pass: CFG.pass, autoSync: true }, fetchImpl)).rejects.toThrow("HTTP 500");
    expect(readCalendarBlock()?.lastError?.[accountId]?.message ?? "").toContain("недоступен");
  });
});

/* ------------------------------------------------------------ reminders */

describe("reminderTickSafe (этап 24)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-rem-"));
  const NOW = new Date(Date.parse("2026-12-01T12:00:00Z"));

  beforeEach(async () => {
    process.env.AIWS_DATA_DIR = dir;
    process.env.AIWS_DB_DRIVER = "file";
    delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
    getServerStore().setFaults({ fail: false, latencyMs: 0 });
    await getServerStore().api.data.reset();
    // демо-события из снимка не должны попадать в окно напоминаний
    const store = getServerStore();
    for (const e of await store.api.calendarEvents.list()) await store.api.calendarEvents.remove(e.id);
    writeCalendarBlock({ accounts: [], syncIntervalSec: 1800 });
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("событие в ближайшие 24 ч — event.reminder в колокольчик; повторный тик дедупится; все-day — «весь день»", async () => {
    await getServerStore().api.calendarEvents.create({ id: "EV-rem1", title: "Демо-звонок", date: "2026-12-02", time: "11:00", duration: null, type: "call", assignee: null });
    await getServerStore().api.calendarEvents.create({ id: "EV-rem2", title: "Отчёт", date: "2026-12-02", time: null, duration: null, type: "deadline", assignee: null });
    const first = await reminderTickSafe(NOW);
    expect(first).toBe(2);
    const items = await getServerStore().api.notifications.list();
    const rem = items.find((n) => n.type === "event.reminder" && n.text.includes("Демо-звонок"));
    expect(rem?.text).toContain("02.12.2026 11:00");
    expect(items.some((n) => n.type === "event.reminder" && n.text.includes("весь день"))).toBe(true);
    expect(await reminderTickSafe(new Date(NOW.getTime() + 3_600_000))).toBe(0);
    // через 21 ч all-day событие (09:00) уже наступило — честный пропуск, напоминает только 11:00
    expect(await reminderTickSafe(new Date(NOW.getTime() + 21 * 3_600_000))).toBe(1);
    expect(readCalendarBlock()?.remindersNotified?.["EV-rem1"]).toBeTypeOf("number");
  });

  it("событие дальше 24 ч, в прошлом и без даты — тишина", async () => {
    await getServerStore().api.calendarEvents.create({ id: "EV-far", title: "Далеко", date: "2027-01-15", time: "10:00", duration: null, type: "meeting", assignee: null });
    await getServerStore().api.calendarEvents.create({ id: "EV-past", title: "В прошлом", date: "2026-11-01", time: "10:00", duration: null, type: "meeting", assignee: null });
    await getServerStore().api.calendarEvents.create({ id: "EV-nodate", title: "Без даты", date: null, time: null, duration: null, type: "meeting", assignee: null });
    expect(await reminderTickSafe(NOW)).toBe(0);
    expect((await getServerStore().api.notifications.list()).filter((n) => n.type === "event.reminder")).toHaveLength(0);
  });
});

/* ------------------------------------------------------------ маршруты + ics */

describe("маршруты /api/calendar/* и серверный /api/calendar/ics (этап 24)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-cal-api-"));
  let accId = "";

  beforeEach(async () => {
    process.env.AIWS_DATA_DIR = dir;
    process.env.AIWS_DB_DRIVER = "file";
    delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
    getServerStore().setFaults({ fail: false, latencyMs: 0 });
    await getServerStore().api.data.reset();
    // демо-события и демо-задачи (их дедлайны попадают в экспорт) не должны влиять на файл
    const store = getServerStore();
    for (const e of await store.api.calendarEvents.list()) await store.api.calendarEvents.remove(e.id);
    for (const t of await store.api.tasks.list()) await store.api.tasks.remove(t.id);
    writeCalendarBlock({ accounts: [], syncIntervalSec: 1800 });
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("POST /api/calendar/accounts — создание с маской пароля (пароль не возвращается); максимум 3", async () => {
    const res = await accountsPost(new Request("http://x/api/calendar/accounts", { method: "POST", body: JSON.stringify({ name: "Рабочий", url: "https://cloud.test/cal/", user: "robot", pass: "very-secret-pass", autoSync: true }) }));
    const body = (await res.json()) as { ok: boolean; account: { passMask: string; pass?: string } };
    expect(body.ok).toBe(true);
    expect(body.account.passMask.startsWith("••••")).toBe(true);
    expect(body.account.pass).toBeUndefined();
    accId = (await accountsGet(new Request("http://x/api/calendar/accounts")).then((r) => r.json() as Promise<{ accounts: Array<{ id: string }> }>)).accounts[0].id;
    const block = readCalendarBlock();
    expect(block?.accounts[0]?.pass).toBe("very-secret-pass"); // полный пароль только на сервере
    for (let i = 0; i < 3; i++) {
      await accountsPost(new Request("http://x/api/calendar/accounts", { method: "POST", body: JSON.stringify({ name: `Ещё ${i}`, url: "https://cloud.test/c/", user: "u", pass: "p" }) }));
    }
    const overflow = await accountsPost(new Request("http://x/api/calendar/accounts", { method: "POST", body: JSON.stringify({ name: "Четвёртый", url: "https://cloud.test/c/", user: "u", pass: "p" }) }));
    expect(overflow.status).toBe(400);
  });

  it("POST с плохим URL — честная 400; PUT правит, пустой pass сохраняет старый; DELETE удаляет", async () => {
    const bad = await accountsPost(new Request("http://x/api/calendar/accounts", { method: "POST", body: JSON.stringify({ name: "x", url: "ftp://нет", user: "u", pass: "p" }) }));
    expect(bad.status).toBe(400);
    const ok = await accountsPost(new Request("http://x/api/calendar/accounts", { method: "POST", body: JSON.stringify({ name: "Акк", url: "https://cloud.test/cal/", user: "robot", pass: "keep-me" }) }));
    accId = (await accountsGet(new Request("http://x/api/calendar/accounts")).then((r) => r.json() as Promise<{ accounts: Array<{ id: string }> }>)).accounts[0].id;
    expect(ok.status).toBe(201);
    const upd = await accountPut(new Request(`http://x/api/calendar/accounts/${accId}`, { method: "PUT", body: JSON.stringify({ name: "Новое имя", pass: "" }) }), { params: Promise.resolve({ id: accId }) });
    expect(upd.status).toBe(200);
    const block = readCalendarBlock();
    expect(block?.accounts[0]?.name).toBe("Новое имя");
    expect(block?.accounts[0]?.pass).toBe("keep-me");
    const del = await accountDelete(new Request(`http://x/api/calendar/accounts/${accId}`, { method: "DELETE" }), { params: Promise.resolve({ id: accId }) });
    expect(del.status).toBe(204);
    expect(readCalendarBlock()?.accounts).toHaveLength(0);
  });

  it("POST /api/calendar/sync probe к недоступному серверу — ok:false + lastError; sync без аккаунта — 404", async () => {
    const acc = await accountsPost(new Request("http://x/api/calendar/accounts", { method: "POST", body: JSON.stringify({ name: "Тест", url: "https://nowhere.invalid/cal/", user: "u", pass: "p" }) }));
    accId = (await accountsGet(new Request("http://x/api/calendar/accounts")).then((r) => r.json() as Promise<{ accounts: Array<{ id: string }> }>)).accounts[0].id;
    expect(acc.status).toBe(201);
    //Probe пойдёт в реальную сеть на .invalid — RFC: домен не резолвится; но в тестовой среде сети нет — fetch упадёт или вернёт ошибку. Честно мокаем глобальный fetch.
    const origFetch = globalThis.fetch;
    globalThis.fetch = fakeFetch(() => new Response(null, { status: 500 })) as typeof fetch;
    try {
      const probe = await syncPost(new Request("http://x/api/calendar/sync", { method: "POST", body: JSON.stringify({ id: accId, probe: true }) }));
      const probeBody = (await probe.json()) as { ok: boolean; message: string };
      expect(probeBody.ok).toBe(false);
      expect(probeBody.message).toContain("не установлено");
      const missing = await syncPost(new Request("http://x/api/calendar/sync", { method: "POST", body: JSON.stringify({ id: "cd-нет" }) }));
      expect(missing.status).toBe(404);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it("GET /api/calendar/ics — события + дедлайны задач одним VCALENDAR, строгий валидатор этапа 3 зелёный", async () => {
    const store = getServerStore();
    await store.api.calendarEvents.create({ id: "EV-ics1", title: "Демо-звонок клиенту", date: "2026-12-05", time: "11:00", duration: "45 мин", type: "call", assignee: "AI-Продажи" });
    await store.api.tasks.create({ id: "tk-ics", title: "Подготовить отчёт", done: false, priority: "high", due: "2026-12-10", assignee: null, tag: null });
    await store.api.tasks.create({ id: "tk-ics-done", title: "Сделанная задача", done: true, priority: "med", due: "2026-12-11", assignee: null, tag: null });
    const res = await icsGet(new Request("http://x/api/calendar/ics"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/calendar");
    const text = await res.text();
    console.warn("ICS-события:", (await getServerStore().api.calendarEvents.list()).map((e) => e.id).join(","));
    const errors = validateICS(text, { expectedCount: 2, expectedTitles: ["Демо-звонок клиенту", "Дедлайн: Подготовить отчёт"] });
    expect(errors).toEqual([]);
    expect(text).toContain("SUMMARY:Дедлайн: Подготовить отчёт");
    expect(text).not.toContain("Сделанная задача");
  });
});
