import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.AIWS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-booking-"));

import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/types";
import type { CalendarEvent } from "@/lib/schemas";
import { resetRateLimits } from "@/lib/rate-limit";
import {
  bookingApprovalMode,
  bookingDates,
  busyIntervalsOf,
  executeBooking,
  freeSlotsForDate,
  freeSlotsSummary,
  parseBookingDirective,
  stripBookingDirectives
} from "@/lib/server/booking";
import { getServerStore } from "@/lib/server/store";
import { createWorkspace, workspaceBySlug } from "@/lib/server/workspaces";
import { enterWorkspaceContext, runWithWorkspace } from "@/lib/server/workspaces/context";
import { GET as bookGet, POST as bookPost } from "@/app/api/book/[slug]/route";
import { POST as bookExecutePost } from "@/app/api/book/execute/route";

/**
 * Волна 2, Шаг 7: онлайн-запись клиента на встречу. Расчёт свободных окон из занятых событий
 * «Календаря» (окно 10:00–19:00, час), создание брони (событие + лид CRM), публичный API
 * /api/book/<workspaceSlug> (слоты + бронь, лимит по IP), разрешение workspace по slug и
 * изоляция арендаторов, инструмент bookSlot AI-сотрудника (директива в ответе, approvalRule
 * «Онлайн-запись») и подтверждение брони менеджером (POST /api/book/execute).
 */

vi.mock("@/lib/server/workspaces", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/workspaces")>();
  return {
    ...actual,
    resolveMappedTenantWorkspace: async (workspaceId: string) =>
      workspaceId !== "default" && /^[A-Za-z0-9-]{1,64}$/.test(workspaceId) ? workspaceId : null,
    resolveMappedTenantIdentity: async (workspaceId: string) =>
      workspaceId !== "default" && /^[A-Za-z0-9-]{1,64}$/.test(workspaceId) ? { workspaceId, tenantId: "" } : null
  };
});

const TODAY = futureDate(0, new Date());
const TOMORROW = futureDate(1, new Date());
let bookingWorkspace: Awaited<ReturnType<typeof createWorkspace>>;

function futureDate(offset: number, base: Date): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
  const p = (n: number): string => (n < 10 ? "0" + n : String(n));
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const event = (over: Partial<CalendarEvent> & Pick<CalendarEvent, "date" | "time">): CalendarEvent => ({
  id: `ev-${Math.random().toString(36).slice(2, 8)}`,
  title: "Занято",
  duration: "1 ч",
  type: "meeting",
  ...over
});

beforeEach(async () => {
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  await getServerStore().api.data.reset(); // пустой снимок: слоты считаются только из созданных событий
  resetRateLimits();
  bookingWorkspace = await createWorkspace("Public booking fixture");
  enterWorkspaceContext(bookingWorkspace.id);
});

describe("волна 2, шаг 7: расчёт свободных окон", () => {
  it("пустой календарь — окно 10:00–19:00 с шагом час (последний старт 18:00)", () => {
    const slots = freeSlotsForDate(TOMORROW, []);
    expect(slots[0]).toBe("10:00");
    expect(slots.at(-1)).toBe("18:00");
    expect(slots).toHaveLength(9);
  });

  it("занятые события вычитаются; длительность разбирается («45 мин», «2 ч», без поля — час)", () => {
    const events = [event({ date: TOMORROW, time: "10:00", duration: "45 мин" }), event({ date: TOMORROW, time: "14:00", duration: "2 ч" })];
    const slots = freeSlotsForDate(TOMORROW, events);
    expect(slots).not.toContain("10:00"); // пересечение с 10:00–10:45
    expect(slots).not.toContain("14:00");
    expect(slots).not.toContain("15:00"); // 14:00–16:00
    expect(slots).toContain("11:00");
    expect(slots).toContain("16:00");
    expect(busyIntervalsOf(events, TOMORROW)).toEqual([
      { from: 600, to: 645 },
      { from: 840, to: 960 }
    ]);
    const noDuration = freeSlotsForDate(TOMORROW, [event({ date: TOMORROW, time: "12:00", duration: null })]);
    expect(noDuration).not.toContain("12:00");
    expect(noDuration).toContain("13:00"); // без длительности считаем часом — блокирован только старт 12:00
  });

  it("сегодня прошедшее время недоступно (минимум час вперёд); другой день не задет", () => {
    const now = new Date();
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 11, 30);
    const today = freeSlotsForDate(TODAY, [], at);
    expect(today[0]).toBe("13:00"); // 12:00 уже ближе часа — недоступен
    expect(freeSlotsForDate(TODAY, [], new Date(now.getFullYear(), now.getMonth(), now.getDate(), 5, 0))[0]).toBe("10:00");
    expect(freeSlotsForDate(TOMORROW, [], at)[0]).toBe("10:00");
    // Целый день занят — слотов нет.
    expect(freeSlotsForDate(TOMORROW, [event({ date: TOMORROW, time: "00:00", duration: "24 ч" })])).toEqual([]);
  });

  it("сводка для промпта перечисляет только дни со слотами; даты записи — 14 дней вперёд", () => {
    const events = [event({ date: TOMORROW, time: "10:00" })];
    const summary = freeSlotsSummary(events, new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate(), 8, 0));
    expect(summary).toContain(`${TOMORROW}: 11:00`);
    expect(summary.split("\n")).toHaveLength(14);
    expect(bookingDates(new Date())).toHaveLength(14);
  });
});

describe("волна 2, шаг 7: бронь executeBooking (событие + лид)", () => {
  it("создаёт событие «Встреча: имя» и лид канала site; занятый слот — честная ошибка 409", async () => {
    const result = await runWithWorkspace(bookingWorkspace.id, () => executeBooking({ date: TOMORROW, time: "11:00", name: "Иван Петров", contact: "+7 999 123-45-67" }));
    expect(result.leadCreated).toBe(true);
    const events = await runWithWorkspace(bookingWorkspace.id, () => getServerStore().api.calendarEvents.list());
    const ev = events.find((e) => e.id === result.event.id);
    expect(ev?.title).toBe("Встреча: Иван Петров");
    expect(ev?.type).toBe("meeting");
    expect(ev?.duration).toBe("60 мин");
    expect(ev?.assignee).toBe("+7 999 123-45-67");
    const lead = await runWithWorkspace(bookingWorkspace.id, () => getServerStore().api.leads.get(result.leadId));
    expect(lead?.channel).toBe("site");
    expect((lead?.note ?? "").includes("11:00")).toBe(true);

    await expect(runWithWorkspace(bookingWorkspace.id, () => executeBooking({ date: TOMORROW, time: "11:00", name: "Другой", contact: "mail@x.ru" }))).rejects.toMatchObject({ code: "duplicate", message: expect.stringContaining("занят") });
    await expect(runWithWorkspace(bookingWorkspace.id, () => executeBooking({ date: TOMORROW, time: "09:00", name: "Иван", contact: "mail@x.ru" }))).rejects.toBeInstanceOf(ApiError);
    await expect(runWithWorkspace(bookingWorkspace.id, () => executeBooking({ date: "2026-02-30", time: "11:00", name: "Иван", contact: "mail@x.ru" }))).rejects.toBeInstanceOf(ApiError);
    await expect(executeBooking({ date: TOMORROW, time: "11:00", name: "", contact: "mail@x.ru" })).rejects.toBeInstanceOf(ApiError);
  });

  it("с leadId — лид дополняется событием ленты, новый не создаётся; удалённый лид — фолбэк на создание", async () => {
    const first = await executeBooking({ date: TOMORROW, time: "10:00", name: "Иван", contact: "+7 999 000-00-00" });
    const leadBefore = await getServerStore().api.leads.get(first.leadId);
    const eventsBefore = leadBefore?.events.length ?? 0;

    const second = await executeBooking({ date: TOMORROW, time: "12:00", name: "Иван", contact: "+7 999 000-00-00", leadId: first.leadId });
    expect(second.leadCreated).toBe(false);
    expect(second.leadId).toBe(first.leadId);
    const leadAfter = await getServerStore().api.leads.get(first.leadId);
    expect(leadAfter?.events.length).toBe(eventsBefore + 1);
    expect((leadAfter?.events.at(-1)?.text ?? "").includes("12:00")).toBe(true);

    const third = await executeBooking({ date: TOMORROW, time: "13:00", name: "Иван", contact: "+7 999 000-00-00", leadId: "LD-gone" });
    expect(third.leadCreated).toBe(true);
    expect(third.leadId).not.toBe(first.leadId);
  });

  // Регрессия PR #65 (CI run 49976298900): ID вида ev-<мс base36><3 цифры> имели лишь 900
  // вариантов на миллисекунду — две брони в одну мс (37% пар в замере) совпадали ID с
  // вероятностью 1/900, и вторая получала ложный duplicate («Запись ev-mxr2d4zu450 уже
  // существует»). Замораживаем и мс, и Math.random — точные условия сбоя: брони обязаны
  // проходить, ID обязаны различаться (случайность теперь из crypto.randomUUID).
  it("брони в одну и ту же миллисекунду — уникальные ID, ложного duplicate нет", async () => {
    const realNow = Date.now;
    const realRandom = Math.random;
    Date.now = () => 1797481986186; // мс из ID упавшей записи CI: ev-mxr2d4zu450
    Math.random = () => 0.389; // floor(0.389*900+100) = 450 — суффикс из упавшей записи
    try {
      const first = await executeBooking({ date: TOMORROW, time: "10:00", name: "Иван", contact: "+7 999 000-00-00" });
      const second = await executeBooking({ date: TOMORROW, time: "12:00", name: "Иван", contact: "+7 999 000-00-00", leadId: first.leadId });
      expect(second.leadCreated).toBe(false);
      expect(second.leadId).toBe(first.leadId);
      expect(second.event.id).not.toBe(first.event.id);
      const third = await executeBooking({ date: TOMORROW, time: "13:00", name: "Иван", contact: "+7 999 000-00-00", leadId: "LD-gone" });
      expect(third.leadCreated).toBe(true);
      expect(third.leadId).not.toBe(first.leadId);
      expect(third.event.id).not.toBe(second.event.id);
    } finally {
      Date.now = realNow;
      Math.random = realRandom;
    }
  });
});

describe("волна 2, шаг 7: инструмент bookSlot (директива в ответе ИИ)", () => {
  const directive = "[BookSlot: " + TOMORROW + " 14:00 | Иван Сидоров | ivan@mail.ru]";
  it("директива разбирается и вычищается из текста ответа", () => {
    const text = `Отлично, бронирую. ${directive}`;
    expect(parseBookingDirective(text)).toEqual({ date: TOMORROW, time: "14:00", name: "Иван Сидоров", contact: "ivan@mail.ru" });
    expect(stripBookingDirectives(text)).toBe("Отлично, бронирую.");
    expect(parseBookingDirective("нет директивы")).toBeNull();
    expect(parseBookingDirective("[BookSlot: невалид]")).toBeNull();
  });

  it("bookingApprovalMode: правило «Онлайн-запись» или дефолт approve", () => {
    expect(bookingApprovalMode({ approvals: [{ action: "Онлайн-запись", mode: "auto", note: "" }] })).toBe("auto");
    expect(bookingApprovalMode({ approvals: [] })).toBe("approve");
    expect(bookingApprovalMode(null)).toBe("approve");
  });
});

describe("волна 2, шаг 7: публичный API /api/book/<slug>", () => {
  it("GET возвращает дни со слотами; POST создаёт бронь; занятый слот — 409", async () => {
    expect((await bookGet(new Request("http://x/api/book/default"), { params: Promise.resolve({ slug: "default" }) })).status).toBe(404);
    const res = await bookGet(new Request("http://x/api/book/" + bookingWorkspace.slug), { params: Promise.resolve({ slug: bookingWorkspace.slug }) });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { workspace: string | null; dates: Array<{ date: string; slots: string[] }> };
    expect(body.workspace).toBe(bookingWorkspace.name);
    expect(body.dates).toHaveLength(14);
    expect(body.dates[0]?.date).toBe(TODAY);
    // Слоты проверяем на завтра — «сегодня» зависит от текущего времени (прошедшие окна недоступны).
    expect(body.dates.find((d) => d.date === TOMORROW)?.slots).toContain("10:00");

    const created = await bookPost(
      new Request("http://x/api/book/" + bookingWorkspace.slug, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ date: TOMORROW, time: "10:00", name: "Мария", contact: "maria@mail.ru" }) }),
      { params: Promise.resolve({ slug: bookingWorkspace.slug }) }
    );
    expect(created.status).toBe(200);
    const createdBody = (await created.json()) as { ok: boolean; date: string; time: string };
    expect(createdBody).toMatchObject({ ok: true, date: TOMORROW, time: "10:00" });

    const events = await runWithWorkspace(bookingWorkspace.id, () => getServerStore().api.calendarEvents.list());
    expect(events.some((e) => e.title === "Встреча: Мария")).toBe(true);
    expect((await runWithWorkspace(bookingWorkspace.id, () => getServerStore().api.leads.list())).some((l) => l.name === "Мария")).toBe(true);

    const busy = await bookPost(
      new Request("http://x/api/book/" + bookingWorkspace.slug, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ date: TOMORROW, time: "10:00", name: "Пётр", contact: "petr@mail.ru" }) }),
      { params: Promise.resolve({ slug: bookingWorkspace.slug }) }
    );
    expect(busy.status).toBe(409);
    // После брони слот исчез из списка свободных.
    const after = (await (await bookGet(new Request("http://x/api/book/" + bookingWorkspace.slug), { params: Promise.resolve({ slug: bookingWorkspace.slug }) })).json()) as { dates: Array<{ date: string; slots: string[] }> };
    expect(after.dates.find((d) => d.date === TOMORROW)?.slots).not.toContain("10:00");
  });

  it("неизвестный slug — 404; именованный workspace: бронь попадает в его данные", async () => {
    expect((await bookGet(new Request("http://x/api/book/no-such-ws"), { params: Promise.resolve({ slug: "no-such-ws" }) })).status).toBe(404);
    expect((await bookPost(new Request("http://x/api/book/no-such-ws", { method: "POST", body: "{}", headers: { "content-type": "application/json" } }), { params: Promise.resolve({ slug: "no-such-ws" }) })).status).toBe(404);

    const ws = await createWorkspace("Компания Записи");
    await expect(workspaceBySlug(ws.slug)).resolves.toMatchObject({ id: ws.id });
    expect(await workspaceBySlug("default")).toBeNull();

    const created = await bookPost(
      new Request(`http://x/api/book/${ws.slug}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ date: TOMORROW, time: "15:00", name: "Клиент WS", contact: "+7 999 111-11-11" }) }),
      { params: Promise.resolve({ slug: ws.slug }) }
    );
    expect(created.status).toBe(200);
    const wsEvents = await runWithWorkspace(ws.id, () => getServerStore().api.calendarEvents.list());
    expect(wsEvents.some((e) => e.title === "Встреча: Клиент WS")).toBe(true);
    const defaultEvents = await getServerStore().api.calendarEvents.list();
    expect(defaultEvents.some((e) => e.title === "Встреча: Клиент WS")).toBe(false);
    const slots = await runWithWorkspace(ws.id, () => getServerStore().api.calendarEvents.list());
    expect(slots.some((e) => e.date === TOMORROW && e.time === "15:00")).toBe(true);
  });

  it("лимит частоты: 21-я заявка с одного IP за минуту — 429", async () => {
    let last = 0;
    for (let i = 0; i < 21; i++) {
      last = (await bookPost(new Request("http://x/api/book/" + bookingWorkspace.slug, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }), { params: Promise.resolve({ slug: bookingWorkspace.slug }) })).status;
    }
    expect(last).toBe(429);
    resetRateLimits();
    expect((await bookGet(new Request("http://x/api/book/default"), { params: Promise.resolve({ slug: bookingWorkspace.slug }) })).status).toBe(200);
  });
});

describe("волна 2, шаг 7: подтверждение брони менеджером (/api/book/execute)", () => {
  it("создаёт бронь по данным директивы; занятый слот — 409; некорректное тело — 400", async () => {
    const res = await bookExecutePost(
      new Request("http://x/api/book/execute", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ date: TOMORROW, time: "16:00", name: "Иван Сидоров", contact: "ivan@mail.ru" }) })
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; leadId: string };
    expect(body.ok).toBe(true);
    const lead = await getServerStore().api.leads.get(body.leadId);
    expect(lead?.name).toBe("Иван Сидоров");

    const busy = await bookExecutePost(
      new Request("http://x/api/book/execute", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ date: TOMORROW, time: "16:00", name: "Второй", contact: "second@mail.ru" }) })
    );
    expect(busy.status).toBe(409);
    const bad = await bookExecutePost(
      new Request("http://x/api/book/execute", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ date: "завтра", time: "16:00", name: "Иван", contact: "ivan@mail.ru" }) })
    );
    expect(bad.status).toBe(400);
  });
});

describe("W-3.1 public booking Tenant boundary", () => {
  it("rejects the shared default Workspace for public booking creation", async () => {
    const response = await bookPost(
      new Request("http://x/api/book/default", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ date: TOMORROW, time: "11:00", name: "Default tenant", contact: "default@example.com" })
      }),
      { params: Promise.resolve({ slug: "default" }) }
    );
    expect(response.status).toBe(404);
  });
});
